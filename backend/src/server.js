import fs from "node:fs";
import path from "node:path";
import express from "express";
import cors from "cors";
import { BRAND, PORT, PUBLIC_APP_URL, ROOT, NETWORK_PASSPHRASE, HOME_DOMAIN } from "./config.js";
import { one, all, run, tx } from "./db.js";
import { h, HttpError, bad, notFound, conflict, nowIso, fromStroops, randomString, clampInt } from "./util.js";
import {
  buildChallenge, verifyChallenge, findOrCreateMerchant, issueSession, clearSession,
  requireMerchant, requireSession, createApiKey, serializeKey, SEP10_SERVER_ACCOUNT,
} from "./auth.js";
import {
  createInvoice, getInvoice, listInvoices, cancelInvoice, serializeInvoice, serializePayment,
  publicInvoice, attachPayment, dismissPayment, startExpiryWorker, createLink, serializeLink,
  openLinkCheckout, publicLink,
} from "./invoices.js";
import { emitEvent, serializeEvent, openStream, startWebhookWorker, retryDelivery } from "./events.js";
import { startPoller, syncMerchant, pollerHealth } from "./poller.js";
import { prepareTransfer, submitTransfer, serializeTransfer, listTransfers } from "./transfers.js";
import { buildCheckoutPayment, submitCheckoutPayment } from "./checkout.js";
import { accountSummary, friendbot, networkStats, isAddress } from "./stellar.js";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(cors({ origin: PUBLIC_APP_URL, credentials: true }));
app.use(express.json({ limit: "64kb" }));

// A small per-IP limiter for the public endpoints that cost a Horizon call.
const buckets = new Map();
function limit(perMinute) {
  return (req, res, next) => {
    const key = `${req.ip}:${req.route?.path ?? req.path}`;
    const now = Date.now();
    const b = buckets.get(key) ?? { n: 0, reset: now + 60000 };
    if (now > b.reset) Object.assign(b, { n: 0, reset: now + 60000 });
    b.n++;
    buckets.set(key, b);
    if (b.n > perMinute) return next(new HttpError(429, "rate_limited", "Too many requests — try again in a minute"));
    next();
  };
}

const v1 = express.Router();

// ---- health & public network ------------------------------------------------------------

v1.get("/health", (req, res) => {
  res.json({ ok: true, brand: BRAND, network: "testnet", poller: pollerHealth(), time: nowIso() });
});

v1.get("/public/network", h(async (req, res) => {
  res.json(await networkStats());
}));

v1.get("/public/stats", (req, res) => {
  const paid = one(`SELECT COUNT(*) AS n, COALESCE(SUM(received), 0) AS s FROM invoices WHERE status IN ('PAID','OVERPAID')`);
  const settled = one(`SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE state = 'matched' AND asset = 'native'`);
  res.json({
    merchants: one(`SELECT COUNT(*) AS n FROM merchants`).n,
    invoices_paid: paid.n,
    xlm_settled: fromStroops(settled.s),
    payments_seen: one(`SELECT COUNT(*) AS n FROM payments`).n,
  });
});

// accountSummary carries a BigInt for internal maths; never put that in JSON.
async function publicAccount(address) {
  const { spendable_stroops, ...a } = await accountSummary(address);
  return a;
}

v1.post("/public/friendbot", limit(6), h(async (req, res) => {
  const address = String(req.body?.address ?? "");
  const result = await friendbot(address);
  res.json({ ok: true, ...result, account: await publicAccount(address) });
}));

v1.get("/public/accounts/:address", limit(60), h(async (req, res) => {
  if (!isAddress(req.params.address)) throw bad("invalid_address", "Not a valid Stellar address");
  res.json(await publicAccount(req.params.address));
}));

// ---- SEP-10 wallet sign-in ----------------------------------------------------------------

v1.get("/auth/challenge", limit(30), (req, res) => {
  res.json(buildChallenge(String(req.query.account ?? "")));
});

v1.post("/auth/verify", limit(30), h(async (req, res) => {
  const address = verifyChallenge(String(req.body?.transaction ?? ""));
  const merchant = await findOrCreateMerchant(address);
  issueSession(res, merchant);
  res.json({ merchant: serializeMerchant(merchant) });
}));

v1.post("/auth/logout", (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

v1.get("/auth/info", (req, res) => {
  res.json({ home_domain: HOME_DOMAIN, server_account: SEP10_SERVER_ACCOUNT, network_passphrase: NETWORK_PASSPHRASE });
});

// ---- public checkout ------------------------------------------------------------------------

function invoiceByToken(token) {
  const inv = one(`SELECT * FROM invoices WHERE token = ?`, token);
  if (!inv) throw notFound("invoice");
  return inv;
}

v1.get("/public/invoices/:token", (req, res) => {
  res.json(publicInvoice(invoiceByToken(req.params.token)));
});

v1.get("/public/invoices/:token/events", (req, res) => {
  const inv = invoiceByToken(req.params.token);
  openStream(req, res, `i:${inv.id}`, { type: "snapshot", data: publicInvoice(inv) });
});

v1.post("/public/invoices/:token/build", limit(20), h(async (req, res) => {
  res.json(await buildCheckoutPayment(req.params.token, String(req.body?.payer ?? "")));
}));

v1.post("/public/invoices/:token/submit", limit(20), h(async (req, res) => {
  const { hash } = await submitCheckoutPayment(req.params.token, req.body?.signed_xdr);
  res.json({ hash, invoice: publicInvoice(invoiceByToken(req.params.token)) });
}));

// Buyer pasted a transaction hash: read the chain now instead of waiting.
v1.post("/public/invoices/:token/refresh", limit(20), h(async (req, res) => {
  const inv = invoiceByToken(req.params.token);
  await syncMerchant(inv.merchant_id);
  res.json(publicInvoice(invoiceByToken(req.params.token)));
}));

v1.get("/public/links/:slug", (req, res) => {
  res.json(publicLink(req.params.slug));
});

v1.post("/public/links/:slug/checkout", limit(20), (req, res) => {
  const inv = openLinkCheckout(req.params.slug, { amount: req.body?.amount });
  res.status(201).json({ token: inv.token, checkout_url: `${PUBLIC_APP_URL}/pay/${inv.token}` });
});

// ---- merchant API (session cookie or Bearer sk_test_ key) -----------------------------------

function serializeMerchant(m) {
  return {
    id: m.id,
    address: m.address,
    name: m.name,
    webhook_url: m.webhook_url || null,
    created_at: m.created_at,
  };
}

const merchant = express.Router();
merchant.use(requireMerchant);

merchant.get("/me", h(async (req, res) => {
  res.json({ merchant: serializeMerchant(req.merchant), auth: req.authVia });
}));

merchant.patch("/me", requireSession, (req, res) => {
  const name = req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 60) : req.merchant.name;
  let webhook = req.body?.webhook_url !== undefined ? String(req.body.webhook_url ?? "").trim() : req.merchant.webhook_url;
  if (webhook && !/^https?:\/\/[^\s]+$/i.test(webhook)) throw bad("invalid_webhook_url", "Webhook URL must start with http:// or https://");
  run(`UPDATE merchants SET name = ?, webhook_url = ? WHERE id = ?`, name, webhook, req.merchant.id);
  res.json({ merchant: serializeMerchant(one(`SELECT * FROM merchants WHERE id = ?`, req.merchant.id)) });
});

merchant.get("/balance", h(async (req, res) => {
  const a = await accountSummary(req.merchant.address);
  delete a.spendable_stroops;
  res.json({ address: req.merchant.address, ...a });
}));

merchant.post("/friendbot", requireSession, limit(6), h(async (req, res) => {
  const result = await friendbot(req.merchant.address);
  res.json({ ok: true, ...result });
}));

merchant.get("/overview", (req, res) => {
  const id = req.merchant.id;
  const days = clampInt(req.query.days, 7, 90, 30);
  const since = new Date(Date.now() - days * 86400_000);
  since.setUTCHours(0, 0, 0, 0);
  const sinceIso = since.toISOString();

  const byDay = new Map(
    all(
      `SELECT substr(ledger_at, 1, 10) AS day, SUM(amount) AS s, COUNT(*) AS n
       FROM payments WHERE merchant_id = ? AND state IN ('matched','refunded') AND asset = 'native' AND ledger_at >= ?
       GROUP BY day`,
      id, sinceIso,
    ).map((r) => [r.day, r]),
  );
  const series = [];
  for (let d = new Date(since); d <= new Date(); d = new Date(d.getTime() + 86400_000)) {
    const day = d.toISOString().slice(0, 10);
    const r = byDay.get(day);
    series.push({ day, volume: fromStroops(r?.s ?? 0), payments: r?.n ?? 0 });
  }
  const gross = one(
    `SELECT COALESCE(SUM(amount), 0) AS s, COUNT(*) AS n FROM payments
     WHERE merchant_id = ? AND state IN ('matched','refunded') AND asset = 'native' AND ledger_at >= ?`, id, sinceIso,
  );
  const refunded = one(
    `SELECT COALESCE(SUM(total), 0) AS s FROM transfers WHERE merchant_id = ? AND kind = 'refund' AND status = 'succeeded' AND created_at >= ?`, id, sinceIso,
  );
  const counts = Object.fromEntries(
    all(`SELECT status, COUNT(*) AS n FROM invoices WHERE merchant_id = ? GROUP BY status`, id).map((r) => [r.status, r.n]),
  );
  const openDue = one(
    `SELECT COALESCE(SUM(amount - received), 0) AS s FROM invoices WHERE merchant_id = ? AND status IN ('PENDING','PARTIAL')`, id,
  );
  const times = all(
    `SELECT (julianday(paid_at) - julianday(created_at)) * 86400 AS secs FROM invoices
     WHERE merchant_id = ? AND paid_at IS NOT NULL ORDER BY created_at DESC LIMIT 50`, id,
  ).map((r) => r.secs).sort((a, b) => a - b);
  const paidCount = (counts.PAID ?? 0) + (counts.OVERPAID ?? 0);
  const closedCount = paidCount + (counts.EXPIRED ?? 0) + (counts.UNDERPAID ?? 0);

  res.json({
    days,
    gross_volume: fromStroops(gross.s),
    payments: gross.n,
    refunded: fromStroops(refunded.s),
    net_volume: fromStroops(BigInt(gross.s) - BigInt(refunded.s)),
    open_amount_due: fromStroops(openDue.s),
    invoice_counts: counts,
    conversion: closedCount ? paidCount / closedCount : null,
    median_seconds_to_pay: times.length ? Math.round(times[Math.floor(times.length / 2)]) : null,
    unmatched: one(`SELECT COUNT(*) AS n FROM payments WHERE merchant_id = ? AND state = 'unmatched'`, id).n,
    series,
    recent_payments: all(`SELECT * FROM payments WHERE merchant_id = ? ORDER BY ledger_at DESC LIMIT 8`, id).map(serializePayment),
    recent_events: all(`SELECT * FROM events WHERE merchant_id = ? ORDER BY created_at DESC LIMIT 12`, id).map(serializeEvent),
  });
});

merchant.get("/events/stream", (req, res) => {
  openStream(req, res, `m:${req.merchant.id}`, { type: "hello", data: { merchant_id: req.merchant.id } });
});

// invoices
merchant.post("/invoices", (req, res) => {
  const { invoice, created } = createInvoice(req.merchant.id, req.body ?? {});
  res.status(created ? 201 : 200).json(serializeInvoice(invoice));
});

merchant.get("/invoices", (req, res) => {
  const { rows, has_more, counts } = listInvoices(req.merchant.id, req.query);
  res.json({ data: rows.map((r) => serializeInvoice(r, req.merchant)), has_more, counts });
});

merchant.get("/invoices/:id", (req, res) => {
  const inv = getInvoice(req.merchant.id, req.params.id);
  res.json({
    ...serializeInvoice(inv, req.merchant),
    payments: all(`SELECT * FROM payments WHERE invoice_id = ? OR hint_invoice_id = ? ORDER BY ledger_at`, inv.id, inv.id).map(serializePayment),
    events: all(`SELECT * FROM events WHERE invoice_id = ? ORDER BY created_at`, inv.id).map(serializeEvent),
    transfers: all(`SELECT * FROM transfers WHERE invoice_id = ? AND status <> 'prepared' ORDER BY created_at`, inv.id).map(serializeTransfer),
  });
});

merchant.post("/invoices/:id/cancel", (req, res) => {
  res.json(serializeInvoice(cancelInvoice(req.merchant.id, req.params.id), req.merchant));
});

// payments & recovery
merchant.get("/payments", (req, res) => {
  const where = [`merchant_id = ?`];
  const args = [req.merchant.id];
  const st = String(req.query.state ?? "");
  if (["matched", "unmatched", "dismissed", "refunded"].includes(st)) {
    where.push(`state = ?`);
    args.push(st);
  }
  const lim = clampInt(req.query.limit, 1, 200, 50);
  const off = clampInt(req.query.offset, 0, 1e9, 0);
  const rows = all(`SELECT * FROM payments WHERE ${where.join(" AND ")} ORDER BY ledger_at DESC LIMIT ? OFFSET ?`, ...args, lim + 1, off);
  const invoiceNumbers = Object.fromEntries(
    all(`SELECT id, number FROM invoices WHERE merchant_id = ?`, req.merchant.id).map((r) => [r.id, r.number]),
  );
  res.json({
    data: rows.slice(0, lim).map((p) => ({
      ...serializePayment(p),
      invoice_number: invoiceNumbers[p.invoice_id ?? p.hint_invoice_id] ?? null,
    })),
    has_more: rows.length > lim,
  });
});

merchant.post("/payments/:id/attach", (req, res) => {
  const { payment, invoice } = attachPayment(req.merchant.id, req.params.id, String(req.body?.invoice_id ?? ""));
  res.json({ payment: serializePayment(payment), invoice: serializeInvoice(invoice, req.merchant) });
});

merchant.post("/payments/:id/dismiss", (req, res) => {
  res.json({ payment: serializePayment(dismissPayment(req.merchant.id, req.params.id)) });
});

merchant.post("/sync", h(async (req, res) => {
  res.json(await syncMerchant(req.merchant.id));
}));

// transfers: prepare → wallet signs → submit
merchant.post("/transfers", h(async (req, res) => {
  const { transfer, xdr } = await prepareTransfer(req.merchant, req.body ?? {});
  res.status(201).json({ ...serializeTransfer(transfer), xdr, network_passphrase: NETWORK_PASSPHRASE });
}));

merchant.post("/transfers/:id/submit", h(async (req, res) => {
  const t = await submitTransfer(req.merchant, req.params.id, req.body?.signed_xdr);
  res.json(serializeTransfer(t));
}));

merchant.get("/transfers", (req, res) => {
  res.json({ data: listTransfers(req.merchant.id).map(serializeTransfer) });
});

// payment links
merchant.get("/links", (req, res) => {
  res.json({ data: all(`SELECT * FROM links WHERE merchant_id = ? ORDER BY created_at DESC`, req.merchant.id).map(serializeLink) });
});

merchant.post("/links", (req, res) => {
  res.status(201).json(serializeLink(createLink(req.merchant.id, req.body ?? {})));
});

merchant.patch("/links/:id", (req, res) => {
  const link = one(`SELECT * FROM links WHERE id = ? AND merchant_id = ?`, req.params.id, req.merchant.id);
  if (!link) throw notFound("payment link");
  if (req.body?.active !== undefined) run(`UPDATE links SET active = ? WHERE id = ?`, req.body.active ? 1 : 0, link.id);
  res.json(serializeLink(one(`SELECT * FROM links WHERE id = ?`, link.id)));
});

// API keys (dashboard session only)
merchant.get("/api-keys", requireSession, (req, res) => {
  res.json({ data: all(`SELECT * FROM api_keys WHERE merchant_id = ? ORDER BY created_at DESC`, req.merchant.id).map(serializeKey) });
});

merchant.post("/api-keys", requireSession, (req, res) => {
  res.status(201).json(createApiKey(req.merchant.id, req.body?.label));
});

merchant.delete("/api-keys/:id", requireSession, (req, res) => {
  const key = one(`SELECT * FROM api_keys WHERE id = ? AND merchant_id = ?`, req.params.id, req.merchant.id);
  if (!key) throw notFound("API key");
  if (!key.revoked_at) run(`UPDATE api_keys SET revoked_at = ? WHERE id = ?`, nowIso(), key.id);
  res.json(serializeKey(one(`SELECT * FROM api_keys WHERE id = ?`, key.id)));
});

// webhooks
merchant.get("/webhooks", requireSession, (req, res) => {
  const m = one(`SELECT * FROM merchants WHERE id = ?`, req.merchant.id);
  const deliveries = all(
    `SELECT d.*, e.type AS event_type FROM webhook_deliveries d JOIN events e ON e.id = d.event_id
     WHERE d.merchant_id = ? ORDER BY d.created_at DESC LIMIT 50`, req.merchant.id,
  );
  res.json({
    url: m.webhook_url || null,
    secret: m.webhook_secret,
    deliveries: deliveries.map((d) => ({
      id: d.id,
      event_id: d.event_id,
      event_type: d.event_type,
      url: d.url,
      status: d.status,
      attempts: d.attempts,
      last_status: d.last_status,
      last_error: d.last_error || null,
      next_attempt_at: d.next_attempt_at,
      created_at: d.created_at,
      delivered_at: d.delivered_at,
    })),
  });
});

merchant.post("/webhooks/rotate-secret", requireSession, (req, res) => {
  const secret = `whsec_${randomString(32)}`;
  run(`UPDATE merchants SET webhook_secret = ? WHERE id = ?`, secret, req.merchant.id);
  res.json({ secret });
});

merchant.post("/webhooks/test", requireSession, (req, res) => {
  const m = one(`SELECT * FROM merchants WHERE id = ?`, req.merchant.id);
  if (!m.webhook_url) throw bad("no_webhook_url", "Set a webhook URL first");
  const evt = tx(() => emitEvent(m.id, "webhook.test", { message: `Test event from ${BRAND}`, merchant_id: m.id }));
  res.json({ event_id: evt.id });
});

merchant.post("/webhooks/deliveries/:id/retry", requireSession, (req, res) => {
  if (!retryDelivery(req.merchant.id, req.params.id)) throw notFound("delivery");
  res.json({ ok: true });
});

// search across invoices and payments
merchant.get("/search", (req, res) => {
  const q = String(req.query.q ?? "").trim();
  if (q.length < 2) return res.json({ invoices: [], payments: [] });
  const like = `%${q}%`;
  res.json({
    invoices: all(
      `SELECT * FROM invoices WHERE merchant_id = ? AND (number LIKE ? OR reference LIKE ? OR memo LIKE ? OR description LIKE ? OR id = ?)
       ORDER BY created_at DESC LIMIT 6`, req.merchant.id, like, like, like, like, q,
    ).map((r) => serializeInvoice(r, req.merchant)),
    payments: all(
      `SELECT * FROM payments WHERE merchant_id = ? AND (tx_hash LIKE ? OR source LIKE ? OR memo LIKE ?) ORDER BY ledger_at DESC LIMIT 6`,
      req.merchant.id, like, like, like,
    ).map(serializePayment),
  });
});

v1.use(merchant);
app.use("/v1", v1);
app.use("/v1", (req, res) => res.status(404).json({ error: { code: "not_found", message: `No route ${req.method} ${req.path}` } }));

// Serve the built web app from the same origin when it exists (production).
const dist = path.resolve(ROOT, "../frontend/dist");
if (fs.existsSync(path.join(dist, "index.html"))) {
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  app.get("*", (req, res) => res.sendFile(path.join(dist, "index.html")));
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, ...(err.extra ?? {}) } });
  }
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: "invalid_json", message: "Request body is not valid JSON" } });
  }
  console.error(err);
  res.status(500).json({ error: { code: "internal", message: "Something went wrong on our side" } });
});

startPoller();
startExpiryWorker();
startWebhookWorker();

app.listen(PORT, () => {
  console.log(`${BRAND} API on http://localhost:${PORT}  ·  Stellar testnet  ·  app ${PUBLIC_APP_URL}`);
});
