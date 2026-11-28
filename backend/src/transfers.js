// Money out: payouts, refunds and splits. Strata prepares an unsigned
// transaction from the merchant's own account; the merchant signs it in their
// wallet; Strata checks the signed envelope is byte-for-byte the transaction it
// prepared (same hash) and relays it. Strata can never move funds on its own.
//
// A split pays up to 10 recipients in ONE Stellar transaction — all of them
// are paid, or none are.

import { one, all, run, tx } from "./db.js";
import { emitEvent } from "./events.js";
import { LIMITS } from "./config.js";
import {
  HttpError, bad, conflict, notFound, newId, nowIso, toStroops, fromStroops, memoFits,
} from "./util.js";
import {
  isAddress, getAccount, summarizeAccount, buildTransaction, paymentOp, createAccountOp,
  parseEnvelope, submit, MIN_CREATE_STROOPS, FEE_PER_OP,
} from "./stellar.js";

const TRANSFER_TTL_SECONDS = 300;

export function serializeTransfer(t) {
  return {
    id: t.id,
    object: "transfer",
    kind: t.kind,
    status: t.status,
    recipients: JSON.parse(t.recipients),
    total: fromStroops(t.total),
    memo: t.memo,
    tx_hash: t.tx_hash,
    payment_id: t.payment_id,
    invoice_id: t.invoice_id,
    error: t.error || null,
    expires_at: t.expires_at,
    created_at: t.created_at,
    submitted_at: t.submitted_at,
  };
}

export async function prepareTransfer(merchant, input) {
  const kind = String(input.kind ?? "");
  if (!["payout", "refund", "split"].includes(kind)) throw bad("invalid_kind", "kind must be payout, refund or split");

  let recipients;
  let payment = null;
  let memo = String(input.memo ?? "").trim();

  if (kind === "refund") {
    payment = one(`SELECT * FROM payments WHERE id = ? AND merchant_id = ?`, String(input.payment_id ?? ""), merchant.id);
    if (!payment) throw notFound("payment");
    if (payment.state === "refunded") throw conflict("already_refunded", "This payment has already been refunded");
    const amount = input.amount ? toStroops(input.amount) : BigInt(payment.amount);
    if (amount > BigInt(payment.amount)) throw bad("invalid_amount", "A refund cannot be larger than the payment");
    recipients = [{ destination: payment.source, amount, asset: payment.asset }];
    if (!memo) {
      const inv = payment.invoice_id ? one(`SELECT number FROM invoices WHERE id = ?`, payment.invoice_id) : null;
      memo = inv ? `Refund ${inv.number}` : "Refund";
    }
  } else {
    const list = Array.isArray(input.recipients) ? input.recipients : [];
    if (kind === "payout" && list.length !== 1) throw bad("invalid_recipients", "A payout has exactly one recipient");
    if (kind === "split" && (list.length < 2 || list.length > LIMITS.maxSplitRecipients)) {
      throw bad("invalid_recipients", `A split has between 2 and ${LIMITS.maxSplitRecipients} recipients`);
    }
    recipients = list.map((r, i) => {
      const destination = String(r?.destination ?? "").trim();
      if (!isAddress(destination)) throw bad("invalid_address", `Recipient ${i + 1}: not a valid Stellar address`);
      return { destination, amount: toStroops(r?.amount, `Recipient ${i + 1} amount`), asset: "native" };
    });
  }

  if (memo && !memoFits(memo)) throw bad("invalid_memo", "A Stellar text memo is at most 28 bytes");
  for (const r of recipients) {
    if (r.destination === merchant.address) throw bad("invalid_address", "You cannot send to your own account");
  }
  const seen = new Set();
  for (const r of recipients) {
    if (seen.has(r.destination)) throw bad("duplicate_recipient", "Each recipient can appear only once in a split");
    seen.add(r.destination);
  }

  // Look every destination up on-chain: a native payment to an account that
  // does not exist yet must be a create_account (and at least 1 XLM).
  const accounts = await Promise.all(recipients.map((r) => getAccount(r.destination)));
  const ops = recipients.map((r, i) => {
    const exists = !!accounts[i];
    if (!exists && r.asset !== "native") {
      throw bad("no_destination", `Recipient ${r.destination.slice(0, 6)}… does not exist on testnet`);
    }
    if (!exists && r.amount < MIN_CREATE_STROOPS) {
      throw bad(
        "below_create_minimum",
        `${r.destination.slice(0, 6)}… is not on testnet yet. Send at least 1 XLM so the payment can create the account.`,
      );
    }
    r.creates_account = !exists;
    return exists
      ? paymentOp({ destination: r.destination, amountStroops: r.amount, asset: r.asset })
      : createAccountOp({ destination: r.destination, amountStroops: r.amount });
  });

  const nativeTotal = recipients.filter((r) => r.asset === "native").reduce((a, r) => a + r.amount, 0n);
  const fees = BigInt(FEE_PER_OP) * BigInt(ops.length);
  const mine = summarizeAccount(await getAccount(merchant.address));
  if (!mine.exists) throw bad("merchant_unfunded", "Your account does not exist on testnet yet. Fund it with Friendbot first.");
  if (nativeTotal + fees > mine.spendable_stroops) {
    throw bad(
      "insufficient_funds",
      `You can spend ${mine.spendable} XLM (the rest is Stellar's minimum balance); this needs ${fromStroops(nativeTotal + fees)} XLM including the fee ceiling.`,
    );
  }

  const maxTime = Math.floor(Date.now() / 1000) + TRANSFER_TTL_SECONDS;
  const txn = await buildTransaction({ source: merchant.address, operations: ops, memo, maxTime });
  const envelope = txn.toXDR();
  const total = recipients.reduce((a, r) => a + r.amount, 0n);
  const id = newId("tr");
  const stored = recipients.map((r) => ({
    destination: r.destination,
    amount: fromStroops(r.amount),
    asset: r.asset === "native" ? "XLM" : r.asset,
    creates_account: r.creates_account,
  }));
  run(
    `INSERT INTO transfers (id, merchant_id, kind, status, recipients, total, memo, envelope, payment_id, invoice_id, expires_at, created_at)
     VALUES (?, ?, ?, 'prepared', ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, merchant.id, kind, JSON.stringify(stored), total, memo, envelope,
    payment?.id ?? null, payment?.invoice_id ?? null, new Date(maxTime * 1000).toISOString(), nowIso(),
  );
  return { transfer: one(`SELECT * FROM transfers WHERE id = ?`, id), xdr: envelope };
}

export async function submitTransfer(merchant, transferId, signedXdr) {
  const t = one(`SELECT * FROM transfers WHERE id = ? AND merchant_id = ?`, transferId, merchant.id);
  if (!t) throw notFound("transfer");
  if (t.status !== "prepared") throw conflict("not_submittable", `This transfer is ${t.status}`);
  if (Date.parse(t.expires_at) < Date.now()) {
    run(`UPDATE transfers SET status = 'expired' WHERE id = ?`, t.id);
    throw conflict("transfer_expired", "This transfer expired before it was signed. Prepare it again.");
  }
  const signed = parseEnvelope(String(signedXdr ?? ""));
  const prepared = parseEnvelope(t.envelope);
  // Signatures are not part of the hash, so equal hashes mean the wallet
  // signed exactly what we prepared: same recipients, amounts, memo, sequence.
  if (signed.hash().toString("hex") !== prepared.hash().toString("hex")) {
    throw bad("envelope_mismatch", "The signed transaction is not the one Strata prepared");
  }
  if (signed.signatures.length === 0) throw bad("unsigned", "The transaction has no signature");

  run(`UPDATE transfers SET status = 'submitting', submitted_at = ? WHERE id = ?`, nowIso(), t.id);
  try {
    const { hash } = await submit(signed);
    return tx(() => {
      run(`UPDATE transfers SET status = 'succeeded', tx_hash = ?, error = '' WHERE id = ?`, hash, t.id);
      if (t.kind === "refund" && t.payment_id) {
        run(`UPDATE payments SET state = 'refunded', refund_transfer_id = ? WHERE id = ?`, t.id, t.payment_id);
      }
      const row = one(`SELECT * FROM transfers WHERE id = ?`, t.id);
      emitEvent(merchant.id, "transfer.succeeded", serializeTransfer(row), t.invoice_id);
      return row;
    });
  } catch (err) {
    const message = err instanceof HttpError ? err.message : String(err?.message ?? err);
    run(`UPDATE transfers SET status = 'failed', error = ? WHERE id = ?`, message, t.id);
    const row = one(`SELECT * FROM transfers WHERE id = ?`, t.id);
    emitEvent(merchant.id, "transfer.failed", serializeTransfer(row), t.invoice_id);
    throw err;
  }
}

export function listTransfers(merchantId, limit = 50) {
  return all(`SELECT * FROM transfers WHERE merchant_id = ? AND status <> 'prepared' ORDER BY created_at DESC LIMIT ?`, merchantId, limit);
}
