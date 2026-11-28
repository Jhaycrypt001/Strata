// Buyer side of the hosted checkout. "Pay with Freighter" asks Strata to build
// the exact payment (merchant account, amount due, the invoice's memo), the
// buyer's wallet signs it, and Strata relays it to Stellar. The relay refuses
// anything that is not a payment to this invoice, so it is not an open relay.
// Buyers can equally pay by scanning the SEP-7 QR or by sending manually —
// all three paths are detected the same way, by the poller reading the chain.

import { one } from "./db.js";
import { HttpError, bad, conflict, notFound, toStroops, fromStroops } from "./util.js";
import {
  isAddress, getAccount, summarizeAccount, buildTransaction, paymentOp, parseEnvelope, submit, FEE_PER_OP,
} from "./stellar.js";
import { OPEN } from "./invoices.js";
import { syncMerchant } from "./poller.js";
import { Asset } from "@stellar/stellar-sdk";

const PAY_WINDOW_SECONDS = 300;

function loadOpenInvoice(token) {
  const inv = one(`SELECT * FROM invoices WHERE token = ?`, token);
  if (!inv) throw notFound("invoice");
  if (!OPEN.includes(inv.status)) throw conflict("invoice_closed", `This invoice is ${inv.status.toLowerCase()} and cannot be paid`);
  if (Date.parse(inv.expires_at) <= Date.now()) throw conflict("invoice_closed", "This invoice has expired");
  const merchant = one(`SELECT * FROM merchants WHERE id = ?`, inv.merchant_id);
  return { inv, merchant };
}

export async function buildCheckoutPayment(token, payer) {
  const { inv, merchant } = loadOpenInvoice(token);
  if (!isAddress(payer)) throw bad("invalid_address", "Not a valid Stellar address");
  if (payer === merchant.address) {
    throw bad("payer_is_merchant", "This wallet is the merchant's own account. Switch Freighter to a different account to pay.");
  }
  const due = BigInt(inv.amount) - BigInt(inv.received);
  if (due <= 0n) throw conflict("nothing_due", "Nothing is left to pay on this invoice");

  const [payerAcct, merchantAcct] = await Promise.all([getAccount(payer), getAccount(merchant.address)]);
  if (!merchantAcct) throw new HttpError(409, "merchant_unfunded", "The merchant's account is not active on testnet yet");
  const mine = summarizeAccount(payerAcct);
  if (!mine.exists) {
    throw new HttpError(409, "payer_unfunded", "Your wallet's account does not exist on testnet yet. Fund it with Friendbot, then pay.");
  }
  if (due + BigInt(FEE_PER_OP) > mine.spendable_stroops) {
    throw new HttpError(409, "insufficient_funds", `Your wallet can spend ${mine.spendable} XLM; this invoice needs ${fromStroops(due)} XLM.`);
  }

  // The signed payment can never land after the invoice's deadline.
  const deadline = Math.floor(Date.parse(inv.expires_at) / 1000);
  const maxTime = Math.min(Math.floor(Date.now() / 1000) + PAY_WINDOW_SECONDS, deadline);
  if (maxTime - Math.floor(Date.now() / 1000) < 20) throw conflict("invoice_closing", "This invoice expires in a few seconds");

  const txn = await buildTransaction({
    source: payer,
    operations: [paymentOp({ destination: merchant.address, amountStroops: due })],
    memo: inv.memo,
    maxTime,
  });
  return { xdr: txn.toXDR(), amount: fromStroops(due), memo: inv.memo, destination: merchant.address };
}

export async function submitCheckoutPayment(token, signedXdr) {
  const { inv, merchant } = loadOpenInvoice(token);
  const txn = parseEnvelope(String(signedXdr ?? ""));
  const op = txn.operations[0];
  const ok =
    txn.operations.length === 1 &&
    op.type === "payment" &&
    op.destination === merchant.address &&
    op.asset.equals(Asset.native()) &&
    txn.memo.type === "text" &&
    String(txn.memo.value) === inv.memo &&
    toStroops(op.amount) > 0n;
  if (!ok) throw bad("not_this_invoice", "That transaction is not a payment for this invoice");
  if (txn.signatures.length === 0) throw bad("unsigned", "The transaction has no signature");

  const { hash } = await submit(txn);
  // Read the chain now rather than waiting for the next poll, so the checkout
  // flips to paid as soon as the ledger closes. Horizon can lag its own
  // submit response by a moment, so look a few times before giving up (the
  // poller would catch it on its next pass anyway).
  for (let i = 0; i < 5; i++) {
    await syncMerchant(merchant.id);
    if (one(`SELECT 1 AS x FROM payments WHERE tx_hash = ?`, hash)) break;
    await new Promise((r) => setTimeout(r, 700));
  }
  return { hash };
}
