// One storage API for two runtimes. Under Node the driver is node:sqlite
// (src/boot-node.js); on Cloudflare it is the Durable Object's built-in SQLite
// (src/worker.js). Both are synchronous, so a function run inside tx() cannot
// interleave with other JS on either.

let driver = null;

export function setDriver(d) {
  driver = d;
  cache.clear();
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS merchants (
  id             TEXT PRIMARY KEY,
  address        TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL DEFAULT '',
  webhook_url    TEXT NOT NULL DEFAULT '',
  webhook_secret TEXT NOT NULL,
  invoice_seq    INTEGER NOT NULL DEFAULT 0,
  -- Horizon paging token of the last payment operation processed. Advanced in
  -- the same SQL transaction as the payment it covers, so a crash can neither
  -- skip nor double-count a payment.
  cursor         TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
  id           TEXT PRIMARY KEY,
  merchant_id  TEXT NOT NULL REFERENCES merchants(id),
  token        TEXT NOT NULL UNIQUE,
  number       TEXT NOT NULL,
  reference    TEXT NOT NULL DEFAULT '',
  description  TEXT NOT NULL DEFAULT '',
  memo         TEXT NOT NULL,
  amount       INTEGER NOT NULL,
  received     INTEGER NOT NULL DEFAULT 0,
  status       TEXT NOT NULL,
  link_id      TEXT,
  redirect_url TEXT NOT NULL DEFAULT '',
  expires_at   TEXT NOT NULL,
  paid_at      TEXT,
  closed_at    TEXT,
  created_at   TEXT NOT NULL,
  UNIQUE (merchant_id, memo)
);
-- reference is '' when absent (never NULL), so this partial index enforces
-- "one invoice per merchant reference" while ignoring invoices without one.
CREATE UNIQUE INDEX IF NOT EXISTS invoices_reference ON invoices(merchant_id, reference) WHERE reference <> '';
CREATE INDEX IF NOT EXISTS invoices_open ON invoices(status, expires_at);
CREATE INDEX IF NOT EXISTS invoices_by_merchant ON invoices(merchant_id, created_at);

CREATE TABLE IF NOT EXISTS payments (
  id                 TEXT PRIMARY KEY,         -- Horizon operation id: the dedupe key
  merchant_id        TEXT NOT NULL REFERENCES merchants(id),
  invoice_id         TEXT REFERENCES invoices(id),
  hint_invoice_id    TEXT,                     -- invoice the memo named, when it could not be applied
  tx_hash            TEXT NOT NULL,
  source             TEXT NOT NULL,
  amount             INTEGER NOT NULL,         -- stroops of the asset received
  asset              TEXT NOT NULL,            -- 'native' or CODE:ISSUER
  memo               TEXT NOT NULL DEFAULT '',
  memo_type          TEXT NOT NULL DEFAULT 'none',
  op_type            TEXT NOT NULL,
  state              TEXT NOT NULL,            -- matched | unmatched | dismissed | refunded
  reason             TEXT NOT NULL DEFAULT '', -- why it is unmatched
  refund_transfer_id TEXT,
  ledger_at          TEXT NOT NULL,
  seen_at            TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS payments_by_merchant ON payments(merchant_id, ledger_at);
CREATE INDEX IF NOT EXISTS payments_by_invoice ON payments(invoice_id);

CREATE TABLE IF NOT EXISTS transfers (
  id           TEXT PRIMARY KEY,
  merchant_id  TEXT NOT NULL REFERENCES merchants(id),
  kind         TEXT NOT NULL,                  -- payout | refund | split
  status       TEXT NOT NULL,                  -- prepared | submitting | succeeded | failed | expired
  recipients   TEXT NOT NULL,                  -- JSON [{destination, amount, asset, creates_account}]
  total        INTEGER NOT NULL,
  memo         TEXT NOT NULL DEFAULT '',
  tx_hash      TEXT,
  envelope     TEXT NOT NULL,                  -- the unsigned XDR we prepared
  payment_id   TEXT,
  invoice_id   TEXT,
  error        TEXT NOT NULL DEFAULT '',
  expires_at   TEXT NOT NULL,
  created_at   TEXT NOT NULL,
  submitted_at TEXT
);
CREATE INDEX IF NOT EXISTS transfers_by_merchant ON transfers(merchant_id, created_at);

CREATE TABLE IF NOT EXISTS links (
  id          TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  slug        TEXT NOT NULL UNIQUE,
  title       TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  amount      INTEGER,                         -- NULL: the buyer chooses
  active      INTEGER NOT NULL DEFAULT 1,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS api_keys (
  id           TEXT PRIMARY KEY,
  merchant_id  TEXT NOT NULL REFERENCES merchants(id),
  label        TEXT NOT NULL DEFAULT '',
  prefix       TEXT NOT NULL,
  hash         TEXT NOT NULL UNIQUE,
  created_at   TEXT NOT NULL,
  last_used_at TEXT,
  revoked_at   TEXT
);

CREATE TABLE IF NOT EXISTS events (
  id          TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id),
  invoice_id  TEXT,
  type        TEXT NOT NULL,
  data        TEXT NOT NULL,
  created_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_by_merchant ON events(merchant_id, created_at);
CREATE INDEX IF NOT EXISTS events_by_invoice ON events(invoice_id, created_at);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id              TEXT PRIMARY KEY,
  merchant_id     TEXT NOT NULL REFERENCES merchants(id),
  event_id        TEXT NOT NULL REFERENCES events(id),
  url             TEXT NOT NULL,
  status          TEXT NOT NULL,               -- pending | retrying | delivered | failed
  attempts        INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  last_status     INTEGER,
  last_error      TEXT NOT NULL DEFAULT '',
  created_at      TEXT NOT NULL,
  delivered_at    TEXT
);
CREATE INDEX IF NOT EXISTS deliveries_due ON webhook_deliveries(status, next_attempt_at);

CREATE TABLE IF NOT EXISTS used_challenges (
  hash       TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);
`;

// Statements of SCHEMA one at a time (no statement in it contains a ";").
export const schemaStatements = () => SCHEMA.split(";").map((s) => s.trim()).filter(Boolean);

// ---- transactions -----------------------------------------------------------
// Side effects that must only happen once the data is durable (SSE pushes) are
// registered with afterCommit() and run after the transaction commits.

let depth = 0;
let pending = [];

export function tx(fn) {
  if (depth > 0) return fn();
  depth++;
  let result;
  try {
    result = driver.transaction(fn);
  } catch (err) {
    depth--;
    pending = [];
    throw err;
  }
  depth--;
  const run = pending;
  pending = [];
  for (const f of run) {
    try {
      f();
    } catch (err) {
      console.error("afterCommit hook failed:", err);
    }
  }
  return result;
}

export function afterCommit(fn) {
  if (depth > 0) pending.push(fn);
  else fn();
}

const cache = new Map();
export function q(sql) {
  let stmt = cache.get(sql);
  if (!stmt) {
    stmt = driver.prepare(sql);
    cache.set(sql, stmt);
  }
  return stmt;
}

export const one = (sql, ...args) => q(sql).get(...args) ?? null;
export const all = (sql, ...args) => q(sql).all(...args);
export const run = (sql, ...args) => q(sql).run(...args);
