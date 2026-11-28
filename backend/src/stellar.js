// Every call to Stellar lives in this file. Horizon is spoken to over plain
// fetch (predictable JSON, joins included, and it runs unchanged on Node and on
// Cloudflare Workers); transactions are built and signed-checked with the SDK. Nothing here ever holds a secret key: Strata builds unsigned
// transactions and the payer's or merchant's own wallet signs them.

import {
  Account,
  TransactionBuilder,
  Operation,
  Asset,
  Memo,
  StrKey,
} from "@stellar/stellar-sdk";
import { HORIZON_URL, FRIENDBOT_URL, NETWORK_PASSPHRASE } from "./config.js";
import { HttpError, bad, horizonToStroops, fromStroops, STROOPS } from "./util.js";

// Max fee bid per operation. Stellar charges the going rate (100 stroops when
// the network is not congested), not the bid, so a generous ceiling costs
// nothing and keeps transactions from failing under surge pricing.
export const FEE_PER_OP = "10000";
const BASE_RESERVE = 5_000_000n; // 0.5 XLM

export const isAddress = (a) => typeof a === "string" && StrKey.isValidEd25519PublicKey(a);

async function horizonGet(path, { allow404 = false } = {}) {
  const res = await fetch(`${HORIZON_URL}${path}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 404 && allow404) return null;
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const err = new Error(`Horizon ${res.status} on ${path}: ${body.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

// ---- accounts ---------------------------------------------------------------

export async function getAccount(address) {
  return horizonGet(`/accounts/${address}`, { allow404: true });
}

// What an account holds and how much XLM it can actually spend: Stellar locks
// (2 + subentries + sponsoring - sponsored) * 0.5 XLM as a minimum balance.
export function summarizeAccount(acct) {
  if (!acct) return { exists: false, xlm: "0", spendable: "0", min_balance: "0", balances: [] };
  const native = acct.balances.find((b) => b.asset_type === "native");
  const balance = horizonToStroops(native?.balance ?? "0");
  const selling = horizonToStroops(native?.selling_liabilities ?? "0");
  const entries =
    2n +
    BigInt(acct.subentry_count ?? 0) +
    BigInt(acct.num_sponsoring ?? 0) -
    BigInt(acct.num_sponsored ?? 0);
  const minBalance = entries * BASE_RESERVE;
  let spendable = balance - minBalance - selling;
  if (spendable < 0n) spendable = 0n;
  return {
    exists: true,
    xlm: fromStroops(balance),
    spendable: fromStroops(spendable),
    spendable_stroops: spendable,
    min_balance: fromStroops(minBalance),
    sequence: acct.sequence,
    balances: acct.balances.map((b) => ({
      asset: b.asset_type === "native" ? "XLM" : `${b.asset_code}:${b.asset_issuer}`,
      balance: b.balance,
    })),
  };
}

export async function accountSummary(address) {
  return summarizeAccount(await getAccount(address));
}

export async function friendbot(address) {
  if (!isAddress(address)) throw bad("invalid_address", "Not a valid Stellar address");
  const res = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(address)}`, {
    signal: AbortSignal.timeout(30000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = String(body?.detail || body?.title || "");
    if (/already funded|createAccountAlreadyExist|op_already_exists/i.test(JSON.stringify(body))) {
      throw new HttpError(409, "already_funded", "This account already exists on testnet — Friendbot only funds new accounts.");
    }
    throw new HttpError(502, "friendbot_failed", `Friendbot could not fund the account${detail ? `: ${detail}` : ""}`);
  }
  return { hash: body.hash ?? body.id ?? null };
}

// ---- payments feed ------------------------------------------------------------

// One page of payment-like operations touching `address`, oldest first, with
// each operation's parent transaction embedded (that is where the memo lives).
export async function paymentsPage(address, cursor, limit = 200) {
  const qs = new URLSearchParams({ order: "asc", limit: String(limit), join: "transactions" });
  if (cursor) qs.set("cursor", cursor);
  const json = await horizonGet(`/accounts/${address}/payments?${qs}`, { allow404: true });
  return json ? json._embedded.records : null;
}

// The newest paging token for an account, so a merchant who signs up with an
// account that already has history starts clean instead of importing it all
// into the recovery queue.
export async function latestPagingToken(address) {
  const json = await horizonGet(`/accounts/${address}/payments?order=desc&limit=1`, { allow404: true });
  return json?._embedded?.records?.[0]?.paging_token ?? "";
}

// ---- building transactions ------------------------------------------------------

export function assetFromString(asset) {
  if (asset === "native" || asset === "XLM") return Asset.native();
  const [code, issuer] = String(asset).split(":");
  return new Asset(code, issuer);
}

export async function buildTransaction({ source, operations, memo, maxTime }) {
  const acct = await getAccount(source);
  if (!acct) throw bad("account_not_found", `Account ${source.slice(0, 4)}…${source.slice(-4)} does not exist on testnet yet`);
  const account = new Account(source, acct.sequence);
  const builder = new TransactionBuilder(account, {
    fee: FEE_PER_OP,
    networkPassphrase: NETWORK_PASSPHRASE,
    timebounds: { minTime: 0, maxTime },
  });
  for (const op of operations) builder.addOperation(op);
  if (memo) builder.addMemo(Memo.text(memo));
  return builder.build();
}

export function paymentOp({ destination, amountStroops, asset = "native" }) {
  return Operation.payment({ destination, asset: assetFromString(asset), amount: fromStroops(amountStroops) });
}

export function createAccountOp({ destination, amountStroops }) {
  return Operation.createAccount({ destination, startingBalance: fromStroops(amountStroops) });
}

export const MIN_CREATE_STROOPS = 1n * STROOPS;

export function parseEnvelope(xdr) {
  try {
    return TransactionBuilder.fromXDR(xdr, NETWORK_PASSPHRASE);
  } catch {
    throw bad("invalid_transaction", "That is not a valid Stellar transaction envelope");
  }
}

// Submit and translate Horizon's result codes into something a person can act on.
export async function submit(tx) {
  let res;
  let body = {};
  try {
    res = await fetch(`${HORIZON_URL}/transactions`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ tx: tx.toEnvelope().toXDR("base64") }).toString(),
      signal: AbortSignal.timeout(60000),
    });
    body = await res.json().catch(() => ({}));
  } catch (err) {
    if (err?.name === "TimeoutError") {
      throw new HttpError(504, "submit_timeout", "Stellar did not confirm the transaction in time. It may still land — check the explorer before retrying.");
    }
    throw new HttpError(502, "horizon_unreachable", `Could not reach Stellar: ${err?.message ?? err}`);
  }
  if (res.ok && body.successful !== false) return { hash: body.hash, ledger: body.ledger };
  const codes = body?.extras?.result_codes;
  if (codes) {
    const opCodes = codes.operations ?? [];
    throw new HttpError(422, "transaction_failed", explainResult(codes.transaction, opCodes), {
      result_codes: codes,
    });
  }
  if (res.status === 504) {
    throw new HttpError(504, "submit_timeout", "Stellar did not confirm the transaction in time. It may still land — check the explorer before retrying.");
  }
  throw new HttpError(502, "horizon_unreachable", `Stellar answered ${res.status}: ${body?.title || body?.detail || "unknown error"}`);
}

function explainResult(txCode, opCodes) {
  const op = opCodes.find((c) => c !== "op_success");
  const map = {
    op_underfunded: "The sending account does not have enough XLM for this payment plus its minimum balance.",
    op_no_destination: "The destination account does not exist on testnet yet. Send at least 1 XLM to create it.",
    op_no_trust: "The destination account does not trust this asset.",
    op_line_full: "The destination account cannot hold any more of this asset.",
    op_low_reserve: "The new account would start below Stellar's minimum balance (1 XLM).",
    op_already_exists: "That destination account already exists.",
    op_src_not_authorized: "The sending account is not authorised to send this asset.",
  };
  if (op && map[op]) return map[op];
  const txMap = {
    tx_bad_seq: "The transaction's sequence number is stale — another transaction from this account landed first. Prepare it again.",
    tx_too_late: "The transaction expired before it was submitted. Prepare it again.",
    tx_bad_auth: "The transaction is not signed by the right account.",
    tx_insufficient_balance: "The sending account cannot cover the network fee.",
    tx_insufficient_fee: "The network fee bid was too low.",
  };
  if (txMap[txCode]) return txMap[txCode];
  return `Stellar rejected the transaction (${[txCode, ...opCodes].filter(Boolean).join(", ")}).`;
}

// ---- network ------------------------------------------------------------------

let networkCache = { at: 0, value: null };

export async function networkStats() {
  if (networkCache.value && Date.now() - networkCache.at < 4000) return networkCache.value;
  const [ledgers, fees] = await Promise.all([
    horizonGet(`/ledgers?order=desc&limit=10`),
    horizonGet(`/fee_stats`).catch(() => null),
  ]);
  const recs = ledgers._embedded.records;
  const latest = recs[0];
  let avg = null;
  if (recs.length > 1) {
    const span = (Date.parse(recs[0].closed_at) - Date.parse(recs[recs.length - 1].closed_at)) / 1000;
    avg = Math.round((span / (recs.length - 1)) * 10) / 10;
  }
  const value = {
    network: "testnet",
    horizon: HORIZON_URL,
    latest_ledger: latest.sequence,
    closed_at: latest.closed_at,
    avg_close_seconds: avg,
    base_fee_stroops: Number(fees?.last_ledger_base_fee ?? latest.base_fee_in_stroops),
    capacity_usage: fees ? Number(fees.ledger_capacity_usage) : null,
    tx_last_ledger: latest.successful_transaction_count + latest.failed_transaction_count,
    ops_last_ledger: latest.operation_count,
    protocol_version: latest.protocol_version,
    recent_ledgers: recs.map((l) => ({
      sequence: l.sequence,
      closed_at: l.closed_at,
      tx_count: l.successful_transaction_count + l.failed_transaction_count,
      op_count: l.operation_count,
    })),
  };
  networkCache = { at: Date.now(), value };
  return value;
}

// SEP-7: a URI any SEP-7 wallet can open to pre-fill the exact payment.
export function sep7PayUri({ destination, amountStroops, memo, message }) {
  const params = new URLSearchParams({
    destination,
    amount: fromStroops(amountStroops),
    memo,
    memo_type: "MEMO_TEXT",
    network_passphrase: NETWORK_PASSPHRASE,
  });
  if (message) params.set("msg", message.slice(0, 300));
  return `web+stellar:pay?${params.toString().replace(/\+/g, "%20")}`;
}
