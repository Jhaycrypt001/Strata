// Events are the single source for three outputs: the invoice timeline in the
// dashboard, live SSE pushes to dashboards and checkout pages, and signed
// webhook deliveries to the merchant's server.

import { EventEmitter } from "node:events";
import { all, one, run, afterCommit, tx } from "./db.js";
import { newId, nowIso, hmacHex } from "./util.js";
import { BRAND } from "./config.js";

export const bus = new EventEmitter();
bus.setMaxListeners(0);

export function emitEvent(merchantId, type, data, invoiceId = null) {
  const evt = { id: newId("evt"), type, created_at: nowIso(), data };
  run(
    `INSERT INTO events (id, merchant_id, invoice_id, type, data, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    evt.id, merchantId, invoiceId, type, JSON.stringify(data), evt.created_at,
  );
  const merchant = one(`SELECT webhook_url FROM merchants WHERE id = ?`, merchantId);
  if (merchant?.webhook_url) {
    run(
      `INSERT INTO webhook_deliveries (id, merchant_id, event_id, url, status, attempts, next_attempt_at, created_at)
       VALUES (?, ?, ?, ?, 'pending', 0, ?, ?)`,
      newId("whd"), merchantId, evt.id, merchant.webhook_url, evt.created_at, evt.created_at,
    );
  }
  afterCommit(() => {
    bus.emit(`m:${merchantId}`, evt);
    if (invoiceId) bus.emit(`i:${invoiceId}`, evt);
  });
  return evt;
}

export const serializeEvent = (row) => ({
  id: row.id,
  type: row.type,
  invoice_id: row.invoice_id,
  created_at: row.created_at,
  data: JSON.parse(row.data),
});

// ---- SSE ------------------------------------------------------------------------

export function openStream(req, res, channel, initial) {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  res.write(`retry: 3000\n\n`);
  const send = (evt) => res.write(`event: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`);
  if (initial) send(initial);
  const listener = (evt) => send(evt);
  bus.on(channel, listener);
  const ping = setInterval(() => res.write(`: ping\n\n`), 20000);
  req.on("close", () => {
    clearInterval(ping);
    bus.off(channel, listener);
  });
}

// ---- webhooks ---------------------------------------------------------------------
// Strata-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>
// The timestamp is inside the signed bytes, so a receiver can reject replays
// older than a few minutes. Every retry is signed afresh with a new timestamp.

const BACKOFF_SECONDS = [10, 30, 120, 600, 1800, 7200];
const MAX_ATTEMPTS = BACKOFF_SECONDS.length + 1;

export function signPayload(secret, body, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${hmacHex(secret, `${t}.${body}`)}`;
}

async function deliver(delivery) {
  const evtRow = one(`SELECT * FROM events WHERE id = ?`, delivery.event_id);
  const merchant = one(`SELECT webhook_secret FROM merchants WHERE id = ?`, delivery.merchant_id);
  if (!evtRow || !merchant) {
    run(`UPDATE webhook_deliveries SET status = 'failed', last_error = 'event or merchant missing' WHERE id = ?`, delivery.id);
    return;
  }
  const body = JSON.stringify(serializeEvent(evtRow));
  const attempts = delivery.attempts + 1;
  let status = null;
  let error = "";
  try {
    const res = await fetch(delivery.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": `${BRAND}-Webhooks/1.0`,
        "Strata-Signature": signPayload(merchant.webhook_secret, body),
        "Strata-Event-Id": evtRow.id,
        "Strata-Event-Type": evtRow.type,
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    status = res.status;
    if (!res.ok) error = `HTTP ${res.status}`;
  } catch (err) {
    error = err?.name === "TimeoutError" ? "timed out after 8s" : String(err?.cause?.code || err?.message || err);
  }

  const now = nowIso();
  if (status && status >= 200 && status < 300) {
    run(
      `UPDATE webhook_deliveries SET status = 'delivered', attempts = ?, last_status = ?, last_error = '', delivered_at = ?, next_attempt_at = NULL WHERE id = ?`,
      attempts, status, now, delivery.id,
    );
  } else if (attempts >= MAX_ATTEMPTS) {
    run(
      `UPDATE webhook_deliveries SET status = 'failed', attempts = ?, last_status = ?, last_error = ?, next_attempt_at = NULL WHERE id = ?`,
      attempts, status, error, delivery.id,
    );
  } else {
    const next = new Date(Date.now() + BACKOFF_SECONDS[attempts - 1] * 1000).toISOString();
    run(
      `UPDATE webhook_deliveries SET status = 'retrying', attempts = ?, last_status = ?, last_error = ?, next_attempt_at = ? WHERE id = ?`,
      attempts, status, error, next, delivery.id,
    );
  }
  afterCommit(() => bus.emit(`m:${delivery.merchant_id}`, { type: "webhook.delivery", id: delivery.id, created_at: now, data: {} }));
}

const inFlight = new Set();

// Deliver every webhook that is due; resolves when this batch is done.
export async function webhookTick() {
  const due = all(
    `SELECT * FROM webhook_deliveries
     WHERE status IN ('pending', 'retrying') AND next_attempt_at <= ?
     ORDER BY next_attempt_at LIMIT 20`,
    nowIso(),
  );
  await Promise.all(
    due
      .filter((d) => !inFlight.has(d.id))
      .map(async (d) => {
        inFlight.add(d.id);
        try {
          await deliver(d);
        } catch (err) {
          console.error("webhook delivery crashed:", err);
        } finally {
          inFlight.delete(d.id);
        }
      }),
  );
}

export function startWebhookWorker() {
  setInterval(webhookTick, 2000).unref();
}

export function retryDelivery(merchantId, deliveryId) {
  return tx(() => {
    const d = one(`SELECT * FROM webhook_deliveries WHERE id = ? AND merchant_id = ?`, deliveryId, merchantId);
    if (!d) return null;
    run(`UPDATE webhook_deliveries SET status = 'pending', next_attempt_at = ? WHERE id = ?`, nowIso(), d.id);
    return d;
  });
}
