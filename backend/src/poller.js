// The poller reads each merchant's payment feed from Horizon and records every
// incoming payment. Built on the assumption that it will crash mid-run and be
// handed garbage:
//  - the cursor advances in the same SQL transaction as the payment it covers;
//  - payments are keyed by Horizon operation id, so a replay is a no-op;
//  - one merchant failing backs off on its own and never stalls the others;
//  - merchants with open invoices are read every 3s, idle ones every 20s.

import { all, one, run, tx } from "./db.js";
import { paymentsPage } from "./stellar.js";
import { recordIncomingPayment } from "./invoices.js";
import { horizonToStroops } from "./util.js";

const OPEN_MS = 3000;
const IDLE_MS = 20000;
const MAX_PAGES_PER_RUN = 5;

const state = new Map(); // merchantId -> { last, failures, backoffUntil, running }
const lagSamples = [];

const PATH_TYPES = new Set(["path_payment_strict_receive", "path_payment_strict_send"]);

// Normalise a Horizon payment-like operation into what Strata records, or null
// if it is not money arriving at this merchant.
function toIncoming(address, r) {
  if (r.transaction_successful === false) return null;
  const isPayment = r.type === "payment" || PATH_TYPES.has(r.type);
  if (!isPayment || r.to !== address || r.from === address) return null;
  const t = r.transaction ?? {};
  return {
    id: r.id,
    tx_hash: r.transaction_hash,
    source: r.from,
    amount: horizonToStroops(r.amount), // for path payments: the amount delivered
    asset: r.asset_type === "native" ? "native" : `${r.asset_code}:${r.asset_issuer}`,
    memo: t.memo ?? "",
    memo_type: t.memo_type ?? "none",
    op_type: r.type,
    ledger_at: new Date(r.created_at).toISOString(),
  };
}

// A caller that needs a payment it just submitted to be read (checkout) must
// not get a no-op because a poll is already in flight: that poll may have read
// the feed before the payment landed. So concurrent callers share exactly one
// follow-up run that starts when the current one ends.
export function syncMerchant(merchantId) {
  const s = state.get(merchantId) ?? { last: 0, failures: 0, backoffUntil: 0, running: false, current: null, again: null };
  state.set(merchantId, s);
  if (s.running) {
    s.again ??= s.current.then(() => {
      s.again = null;
      return syncMerchant(merchantId);
    });
    return s.again;
  }
  s.running = true;
  s.current = runSync(merchantId, s);
  return s.current;
}

async function runSync(merchantId, s) {
  let processed = 0;
  try {
    for (let page = 0; page < MAX_PAGES_PER_RUN; page++) {
      const merchant = one(`SELECT * FROM merchants WHERE id = ?`, merchantId);
      if (!merchant) break;
      const records = await paymentsPage(merchant.address, merchant.cursor);
      if (!records || records.length === 0) break;
      for (const r of records) {
        tx(() => {
          const incoming = toIncoming(merchant.address, r);
          if (incoming) {
            const saved = recordIncomingPayment(merchant, incoming);
            if (saved) {
              processed++;
              lagSamples.push(Date.now() - Date.parse(incoming.ledger_at));
              if (lagSamples.length > 50) lagSamples.shift();
            }
          }
          run(`UPDATE merchants SET cursor = ? WHERE id = ?`, r.paging_token, merchant.id);
        });
      }
      if (records.length < 200) break;
    }
    s.failures = 0;
    s.backoffUntil = 0;
  } catch (err) {
    s.failures++;
    s.backoffUntil = Date.now() + Math.min(60000, 2000 * 2 ** Math.min(s.failures, 5));
    console.error(`poller: merchant ${merchantId} failed (${s.failures}x):`, err.message ?? err);
  } finally {
    s.last = Date.now();
    s.running = false;
  }
  return { processed };
}

// Start a sync for every merchant that is due, at most `max` of them (a host
// may cap outbound requests per tick); returns the runs it started. When
// capped, merchants with open invoices go first, then the longest-waiting.
export function pollerTick(max = Infinity) {
  const now = Date.now();
  const merchants = all(`
    SELECT m.id,
           EXISTS (SELECT 1 FROM invoices i WHERE i.merchant_id = m.id AND i.status IN ('PENDING','PARTIAL')) AS has_open
    FROM merchants m`);
  const due = merchants.filter((m) => {
    const s = state.get(m.id);
    const interval = m.has_open ? OPEN_MS : IDLE_MS;
    return !(s && (s.running || now < s.backoffUntil || now - s.last < interval));
  });
  if (due.length > max) {
    const last = (m) => state.get(m.id)?.last ?? 0;
    due.sort((a, b) => b.has_open - a.has_open || last(a) - last(b));
  }
  return due.slice(0, max).map((m) => syncMerchant(m.id));
}

export function startPoller() {
  setInterval(pollerTick, 1000).unref();
  pollerTick();
}

export function pollerHealth() {
  const sorted = [...lagSamples].sort((a, b) => a - b);
  return {
    merchants_tracked: state.size,
    merchants_backing_off: [...state.values()].filter((s) => s.backoffUntil > Date.now()).length,
    median_detection_ms: sorted.length ? sorted[Math.floor(sorted.length / 2)] : null,
  };
}
