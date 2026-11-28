// Invoices and the payments that settle them.
//
// Payments go straight to the merchant's own Stellar account — Strata never
// holds funds. Each invoice owns a unique text memo; a payment is matched to
// an invoice by that memo. Anything that cannot be matched with certainty
// (no memo, unknown memo, wrong asset, invoice already closed) lands in the
// recovery queue instead of being guessed at.
//
//   PENDING ──pay<due──▶ PARTIAL ──pay=due──▶ PAID ──more──▶ OVERPAID
//      │  └──pay=due────────────────────────▶ PAID
//      │  └──pay>due────────────────────────▶ OVERPAID
//      ├── deadline, nothing in ──▶ EXPIRED
//      ├── merchant cancels ─────▶ CANCELLED
//   PARTIAL ── deadline ─────────▶ UNDERPAID
//
// The ledger's close time is the clock: a payment that closed before the
// deadline counts even if Strata only sees it after the expiry sweep ran.

import { one, all, run, tx } from "./db.js";
import { emitEvent } from "./events.js";
import { PUBLIC_APP_URL, LIMITS, BRAND } from "./config.js";
import {
  HttpError, bad, conflict, notFound, newId, nowIso, memoCode, randomString, toStroops, fromStroops, clampInt,
} from "./util.js";
import { sep7PayUri } from "./stellar.js";

export const OPEN = ["PENDING", "PARTIAL"];
export const STATUSES = ["PENDING", "PARTIAL", "PAID", "OVERPAID", "UNDERPAID", "EXPIRED", "CANCELLED"];

const merchantById = (id) => one(`SELECT * FROM merchants WHERE id = ?`, id);

// ---- shapes ----------------------------------------------------------------------

export function serializeInvoice(inv, merchant = merchantById(inv.merchant_id)) {
  const amount = BigInt(inv.amount);
  const received = BigInt(inv.received);
  const due = received >= amount ? 0n : amount - received;
  return {
    id: inv.id,
    object: "invoice",
    number: inv.number,
    reference: inv.reference,
    description: inv.description,
    status: inv.status,
    asset: "XLM",
    amount: fromStroops(amount),
    amount_received: fromStroops(received),
    amount_due: fromStroops(due),
    overpaid_by: received > amount ? fromStroops(received - amount) : "0",
    memo: inv.memo,
    memo_type: "text",
    destination: merchant.address,
    token: inv.token,
    checkout_url: `${PUBLIC_APP_URL}/pay/${inv.token}`,
    sep7_uri: OPEN.includes(inv.status)
      ? sep7PayUri({
          destination: merchant.address,
          amountStroops: due,
          memo: inv.memo,
          message: inv.description || `${merchant.name || BRAND} ${inv.number}`,
        })
      : null,
    link_id: inv.link_id,
    redirect_url: inv.redirect_url || null,
    expires_at: inv.expires_at,
    paid_at: inv.paid_at,
    closed_at: inv.closed_at,
    created_at: inv.created_at,
  };
}

export function serializePayment(p) {
  return {
    id: p.id,
    object: "payment",
    invoice_id: p.invoice_id,
    hint_invoice_id: p.hint_invoice_id,
    tx_hash: p.tx_hash,
    from: p.source,
    amount: fromStroops(p.amount),
    asset: p.asset === "native" ? "XLM" : p.asset,
    memo: p.memo,
    memo_type: p.memo_type,
    operation: p.op_type,
    state: p.state,
    reason: p.reason || null,
    refund_transfer_id: p.refund_transfer_id,
    ledger_at: p.ledger_at,
  };
}

// The buyer-facing view: nothing merchant-private (no reference, no ids).
export function publicInvoice(inv) {
  const merchant = merchantById(inv.merchant_id);
  const s = serializeInvoice(inv, merchant);
  const payments = all(
    `SELECT * FROM payments WHERE invoice_id = ? ORDER BY ledger_at`, inv.id,
  ).map((p) => ({ tx_hash: p.tx_hash, amount: fromStroops(p.amount), from: p.source, ledger_at: p.ledger_at }));
  return {
    token: s.token,
    number: s.number,
    description: s.description,
    status: s.status,
    asset: "XLM",
    amount: s.amount,
    amount_received: s.amount_received,
    amount_due: s.amount_due,
    overpaid_by: s.overpaid_by,
    memo: s.memo,
    destination: s.destination,
    sep7_uri: s.sep7_uri,
    redirect_url: s.redirect_url,
    expires_at: s.expires_at,
    paid_at: s.paid_at,
    created_at: s.created_at,
    merchant: { name: merchant.name || "Unnamed merchant", address: merchant.address },
    payments,
  };
}

// ---- create / read / cancel -----------------------------------------------------------

export function createInvoice(merchantId, input, { linkId = null } = {}) {
  const amount = toStroops(input.amount);
  if (amount > LIMITS.maxAmountStroops) throw bad("invalid_amount", "amount is above the 100,000,000 XLM limit");
  const description = String(input.description ?? "").trim().slice(0, 200);
  const reference = String(input.reference ?? "").trim().slice(0, 100);
  const redirectUrl = String(input.redirect_url ?? "").trim();
  if (redirectUrl && !/^https?:\/\//i.test(redirectUrl)) throw bad("invalid_redirect_url", "redirect_url must start with http:// or https://");
  const minutes = clampInt(
    input.expires_in_minutes ?? LIMITS.invoiceMinutesDefault,
    LIMITS.invoiceMinutesMin, LIMITS.invoiceMinutesMax, LIMITS.invoiceMinutesDefault,
  );

  return tx(() => {
    // Idempotent on reference: retrying a create with the same reference
    // returns the original invoice instead of billing the customer twice.
    if (reference) {
      const existing = one(`SELECT * FROM invoices WHERE merchant_id = ? AND reference = ?`, merchantId, reference);
      if (existing) {
        if (BigInt(existing.amount) !== amount) {
          throw conflict("reference_conflict", `Reference "${reference}" is already used by ${existing.number} for a different amount`);
        }
        return { invoice: existing, created: false };
      }
    }
    run(`UPDATE merchants SET invoice_seq = invoice_seq + 1 WHERE id = ?`, merchantId);
    const seq = one(`SELECT invoice_seq FROM merchants WHERE id = ?`, merchantId).invoice_seq;
    let memo = memoCode();
    while (one(`SELECT 1 AS x FROM invoices WHERE merchant_id = ? AND memo = ?`, merchantId, memo)) memo = memoCode();
    const now = new Date();
    const inv = {
      id: newId("inv"),
      token: `chk_${randomString(24)}`,
      number: `INV-${String(seq).padStart(4, "0")}`,
      expires_at: new Date(now.getTime() + minutes * 60_000).toISOString(),
      created_at: now.toISOString(),
    };
    run(
      `INSERT INTO invoices (id, merchant_id, token, number, reference, description, memo, amount, received, status, link_id, redirect_url, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 'PENDING', ?, ?, ?, ?)`,
      inv.id, merchantId, inv.token, inv.number, reference, description, memo, amount, linkId, redirectUrl, inv.expires_at, inv.created_at,
    );
    const row = one(`SELECT * FROM invoices WHERE id = ?`, inv.id);
    emitEvent(merchantId, "invoice.created", eventData(row), row.id);
    return { invoice: row, created: true };
  });
}

function eventData(inv) {
  const amount = BigInt(inv.amount);
  const received = BigInt(inv.received);
  return {
    invoice_id: inv.id,
    number: inv.number,
    reference: inv.reference || null,
    status: inv.status,
    amount: fromStroops(amount),
    amount_received: fromStroops(received),
    amount_due: fromStroops(received >= amount ? 0n : amount - received),
    overpaid_by: fromStroops(received > amount ? received - amount : 0n),
    memo: inv.memo,
  };
}

export function getInvoice(merchantId, id) {
  const inv = one(`SELECT * FROM invoices WHERE id = ? AND merchant_id = ?`, id, merchantId);
  if (!inv) throw notFound("invoice");
  return inv;
}

export function listInvoices(merchantId, { status, q, limit, offset }) {
  const where = [`merchant_id = ?`];
  const args = [merchantId];
  if (status && status !== "all") {
    const list = String(status).toUpperCase().split(",").filter((s) => STATUSES.includes(s));
    if (list.length) {
      where.push(`status IN (${list.map(() => "?").join(",")})`);
      args.push(...list);
    }
  }
  if (q) {
    where.push(`(number LIKE ? OR reference LIKE ? OR memo LIKE ? OR description LIKE ? OR id = ?)`);
    const like = `%${q}%`;
    args.push(like, like, like, like, q);
  }
  const lim = clampInt(limit, 1, 100, 25);
  const off = clampInt(offset, 0, 1e9, 0);
  const rows = all(
    `SELECT * FROM invoices WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    ...args, lim + 1, off,
  );
  const counts = Object.fromEntries(
    all(`SELECT status, COUNT(*) AS n FROM invoices WHERE merchant_id = ? GROUP BY status`, merchantId).map((r) => [r.status, r.n]),
  );
  return { rows: rows.slice(0, lim), has_more: rows.length > lim, counts };
}

export function cancelInvoice(merchantId, id) {
  return tx(() => {
    const inv = getInvoice(merchantId, id);
    if (inv.status !== "PENDING") {
      throw conflict("not_cancellable", `Only a PENDING invoice can be cancelled; this one is ${inv.status}`);
    }
    const now = nowIso();
    run(`UPDATE invoices SET status = 'CANCELLED', closed_at = ? WHERE id = ?`, now, inv.id);
    const row = one(`SELECT * FROM invoices WHERE id = ?`, inv.id);
    emitEvent(merchantId, "invoice.cancelled", eventData(row), row.id);
    return row;
  });
}

// ---- applying payments ------------------------------------------------------------------

function statusFor(amount, received) {
  if (received === 0n) return "PENDING";
  if (received < amount) return "PARTIAL";
  if (received === amount) return "PAID";
  return "OVERPAID";
}

// Add `delta` stroops to an invoice and move it through the state machine.
// An invoice already past its deadline (EXPIRED/UNDERPAID) that is credited
// with a payment made in time resolves to UNDERPAID, PAID or OVERPAID.
function credit(inv, delta, at) {
  const amount = BigInt(inv.amount);
  const received = BigInt(inv.received) + delta;
  const wasClosed = !OPEN.includes(inv.status) && inv.status !== "PAID" && inv.status !== "OVERPAID";
  let status = statusFor(amount, received);
  if (wasClosed && status === "PARTIAL") status = "UNDERPAID";
  const paidAt = inv.paid_at ?? (status === "PAID" || status === "OVERPAID" ? at : null);
  const closedAt = status === "PAID" || status === "OVERPAID" || status === "UNDERPAID" ? inv.closed_at ?? at : null;
  run(
    `UPDATE invoices SET received = ?, status = ?, paid_at = ?, closed_at = ? WHERE id = ?`,
    received, status, paidAt, closedAt, inv.id,
  );
  const row = one(`SELECT * FROM invoices WHERE id = ?`, inv.id);
  const type = {
    PARTIAL: "invoice.partially_paid",
    PAID: "invoice.paid",
    OVERPAID: "invoice.overpaid",
    UNDERPAID: "invoice.underpaid",
  }[row.status];
  // Transitions always fire; PARTIAL and OVERPAID also fire on every further
  // payment, because the amount received changed.
  const changed = row.status !== inv.status;
  if (type && (changed || row.status === "PARTIAL" || row.status === "OVERPAID")) {
    emitEvent(inv.merchant_id, type, eventData(row), row.id);
  }
  return row;
}

// Called by the poller for each incoming payment operation, inside the same
// SQL transaction that advances the merchant's cursor. Idempotent: the
// operation id is the primary key, so a replay changes nothing.
export function recordIncomingPayment(merchant, p) {
  const exists = one(`SELECT 1 AS x FROM payments WHERE id = ?`, p.id);
  if (exists) return null;

  const memo = p.memo_type === "text" ? String(p.memo ?? "").trim().toUpperCase() : "";
  const target = memo ? one(`SELECT * FROM invoices WHERE merchant_id = ? AND memo = ?`, merchant.id, memo) : null;

  let state = "unmatched";
  let reason = "";
  let invoiceId = null;
  let hint = target?.id ?? null;

  if (!memo) reason = p.memo_type === "none" ? "no_memo" : "unsupported_memo";
  else if (!target) reason = "unknown_memo";
  else if (p.asset !== "native") reason = "wrong_asset";
  else if (target.status === "CANCELLED") reason = "invoice_cancelled";
  else if ((target.status === "EXPIRED" || target.status === "UNDERPAID") && p.ledger_at > target.expires_at) {
    reason = "invoice_expired";
  } else {
    state = "matched";
    invoiceId = target.id;
    hint = null;
  }

  run(
    `INSERT INTO payments (id, merchant_id, invoice_id, hint_invoice_id, tx_hash, source, amount, asset, memo, memo_type, op_type, state, reason, ledger_at, seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    p.id, merchant.id, invoiceId, hint, p.tx_hash, p.source, p.amount, p.asset, p.memo ?? "", p.memo_type, p.op_type, state, reason, p.ledger_at, nowIso(),
  );
  const payment = one(`SELECT * FROM payments WHERE id = ?`, p.id);

  if (state === "matched") {
    credit(target, BigInt(p.amount), p.ledger_at);
  } else {
    emitEvent(merchant.id, "payment.unmatched", { ...serializePayment(payment) }, hint);
  }
  return payment;
}

// ---- recovery queue --------------------------------------------------------------------

export function attachPayment(merchantId, paymentId, invoiceId) {
  return tx(() => {
    const p = one(`SELECT * FROM payments WHERE id = ? AND merchant_id = ?`, paymentId, merchantId);
    if (!p) throw notFound("payment");
    if (p.state !== "unmatched") throw conflict("not_unmatched", `This payment is ${p.state}, not in the recovery queue`);
    if (p.asset !== "native") throw conflict("wrong_asset", "Only XLM payments can be applied to an invoice. Refund this one instead.");
    const inv = getInvoice(merchantId, invoiceId);
    if (inv.status === "CANCELLED") throw conflict("invoice_cancelled", "That invoice is cancelled. Refund the payment instead.");
    run(`UPDATE payments SET state = 'matched', invoice_id = ?, reason = '' WHERE id = ?`, inv.id, p.id);
    const updated = credit(inv, BigInt(p.amount), p.ledger_at);
    emitEvent(merchantId, "payment.attached", { payment_id: p.id, invoice_id: inv.id, number: inv.number }, inv.id);
    return { payment: one(`SELECT * FROM payments WHERE id = ?`, p.id), invoice: updated };
  });
}

export function dismissPayment(merchantId, paymentId) {
  return tx(() => {
    const p = one(`SELECT * FROM payments WHERE id = ? AND merchant_id = ?`, paymentId, merchantId);
    if (!p) throw notFound("payment");
    if (p.state !== "unmatched") throw conflict("not_unmatched", `This payment is ${p.state}, not in the recovery queue`);
    run(`UPDATE payments SET state = 'dismissed' WHERE id = ?`, p.id);
    emitEvent(merchantId, "payment.dismissed", { payment_id: p.id });
    return one(`SELECT * FROM payments WHERE id = ?`, p.id);
  });
}

// ---- expiry sweep ----------------------------------------------------------------------

export function expireDue() {
  const now = nowIso();
  const due = all(`SELECT * FROM invoices WHERE status IN ('PENDING', 'PARTIAL') AND expires_at <= ? LIMIT 200`, now);
  for (const inv of due) {
    tx(() => {
      const fresh = one(`SELECT * FROM invoices WHERE id = ?`, inv.id);
      if (!OPEN.includes(fresh.status)) return;
      const next = fresh.status === "PENDING" ? "EXPIRED" : "UNDERPAID";
      run(`UPDATE invoices SET status = ?, closed_at = ? WHERE id = ?`, next, now, fresh.id);
      const row = one(`SELECT * FROM invoices WHERE id = ?`, fresh.id);
      emitEvent(fresh.merchant_id, next === "EXPIRED" ? "invoice.expired" : "invoice.underpaid", eventData(row), row.id);
    });
  }
  return due.length;
}

export function startExpiryWorker() {
  setInterval(() => {
    try {
      expireDue();
    } catch (err) {
      console.error("expiry sweep failed:", err);
    }
  }, 5000).unref();
}

// ---- payment links ---------------------------------------------------------------------

export const serializeLink = (l) => ({
  id: l.id,
  object: "payment_link",
  slug: l.slug,
  url: `${PUBLIC_APP_URL}/l/${l.slug}`,
  title: l.title,
  description: l.description,
  amount: l.amount == null ? null : fromStroops(l.amount),
  active: !!l.active,
  created_at: l.created_at,
  invoices: one(`SELECT COUNT(*) AS n FROM invoices WHERE link_id = ?`, l.id).n,
  paid: one(`SELECT COUNT(*) AS n FROM invoices WHERE link_id = ? AND status IN ('PAID','OVERPAID')`, l.id).n,
  volume: fromStroops(one(`SELECT COALESCE(SUM(received), 0) AS s FROM invoices WHERE link_id = ?`, l.id).s),
});

export function createLink(merchantId, input) {
  const title = String(input.title ?? "").trim().slice(0, 80);
  if (!title) throw bad("invalid_title", "Give the link a title — buyers see it on the checkout page");
  const amount = input.amount === null || input.amount === undefined || input.amount === "" ? null : toStroops(input.amount);
  const description = String(input.description ?? "").trim().slice(0, 200);
  const id = newId("plink");
  const slug = randomString(10);
  run(
    `INSERT INTO links (id, merchant_id, slug, title, description, amount, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
    id, merchantId, slug, title, description, amount, nowIso(),
  );
  return one(`SELECT * FROM links WHERE id = ?`, id);
}

export function openLinkCheckout(slug, input) {
  const link = one(`SELECT * FROM links WHERE slug = ?`, slug);
  if (!link) throw notFound("payment link");
  if (!link.active) throw new HttpError(410, "link_inactive", "This payment link has been turned off by the merchant");
  const amount = link.amount != null ? fromStroops(link.amount) : input.amount;
  if (amount == null || amount === "") throw bad("amount_required", "Enter an amount to pay");
  const { invoice } = createInvoice(
    link.merchant_id,
    { amount, description: link.title, expires_in_minutes: 60 },
    { linkId: link.id },
  );
  return invoice;
}

export function publicLink(slug) {
  const link = one(`SELECT * FROM links WHERE slug = ?`, slug);
  if (!link) throw notFound("payment link");
  const merchant = merchantById(link.merchant_id);
  return {
    slug: link.slug,
    title: link.title,
    description: link.description,
    amount: link.amount == null ? null : fromStroops(link.amount),
    active: !!link.active,
    merchant: { name: merchant.name || "Unnamed merchant", address: merchant.address },
  };
}
