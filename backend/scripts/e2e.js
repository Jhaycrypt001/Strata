// End-to-end test against the REAL Stellar testnet and a running Strata API.
// It creates throwaway Friendbot-funded test accounts (merchant, buyer, and an
// unfunded recipient), then drives every money path through the public HTTP
// API exactly as the web app does: wallet sign-in, invoices, hosted checkout,
// direct memo payments, partial/overpaid, unmatched recovery, refunds, payouts,
// atomic splits that create accounts, payment links, cancel, webhooks, SSE.
//
//   npm run e2e            (API must be running on :4000)

import http from "node:http";
import crypto from "node:crypto";
import { Keypair, TransactionBuilder, Networks, Horizon, Operation, Asset, Memo } from "@stellar/stellar-sdk";

const API = process.env.STRATA_API ?? "http://localhost:4000/v1";
const HOOK_PORT = 4999;
const horizon = new Horizon.Server("https://horizon-testnet.stellar.org");

let passed = 0;
const failures = [];
function check(name, cond, detail) {
  if (cond) {
    passed++;
    console.log(`  \x1b[32m✓\x1b[0m ${name}`);
  } else {
    failures.push(name);
    console.log(`  \x1b[31m✗ ${name}\x1b[0m${detail !== undefined ? `  →  ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  }
}
const step = (t) => console.log(`\n\x1b[1m${t}\x1b[0m`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, { timeout = 45000, every = 1000 } = {}) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await sleep(every);
  }
  return last;
}

class Client {
  constructor() {
    this.cookie = null;
    this.key = null;
  }
  async call(method, path, body) {
    const headers = { "content-type": "application/json" };
    if (this.cookie) headers.cookie = this.cookie;
    if (this.key) headers.authorization = `Bearer ${this.key}`;
    const res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = res.headers.get("set-cookie");
    if (set) this.cookie = set.split(";")[0];
    let json = null;
    try {
      json = await res.json();
    } catch {}
    return { status: res.status, body: json };
  }
  get = (p) => this.call("GET", p);
  post = (p, b = {}) => this.call("POST", p, b);
  patch = (p, b) => this.call("PATCH", p, b);
  del = (p) => this.call("DELETE", p);
}

const sign = (xdr, kp) => {
  const t = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  t.sign(kp);
  return t.toXDR();
};

// A payment straight from a wallet to Horizon — Strata is not involved at all.
async function payDirect(from, to, amount, memo) {
  const acct = await horizon.loadAccount(from.publicKey());
  const b = new TransactionBuilder(acct, { fee: "10000", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: to, asset: Asset.native(), amount }))
    .setTimeout(120);
  if (memo !== undefined) b.addMemo(Memo.text(memo));
  const t = b.build();
  t.sign(from);
  const r = await horizon.submitTransaction(t);
  return r.hash;
}

// Listen to an SSE stream and remember every event that arrives.
function listen(url) {
  const events = [];
  const ctrl = new AbortController();
  (async () => {
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const type = /^event: (.+)$/m.exec(chunk)?.[1];
          if (type) events.push(type);
        }
      }
    } catch {}
  })();
  return { events, close: () => ctrl.abort() };
}

// Local webhook receiver that verifies every Strata-Signature.
const hooks = [];
let webhookSecret = null;
const hookServer = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const sig = String(req.headers["strata-signature"] ?? "");
    const t = /t=(\d+)/.exec(sig)?.[1];
    const v1 = /v1=([0-9a-f]+)/.exec(sig)?.[1];
    const expect = webhookSecret && t ? crypto.createHmac("sha256", webhookSecret).update(`${t}.${body}`).digest("hex") : "";
    hooks.push({ type: req.headers["strata-event-type"], valid: !!v1 && v1 === expect, fresh: Math.abs(Date.now() / 1000 - Number(t)) < 300 });
    res.writeHead(200).end("ok");
  });
});

async function main() {
  await new Promise((r) => hookServer.listen(HOOK_PORT, r));

  step("0. API health");
  const health = await new Client().get("/health");
  check("API is up on testnet", health.status === 200 && health.body.network === "testnet", health.body);

  step("1. Throwaway test accounts (Friendbot)");
  const M = Keypair.random(); // merchant
  const P = Keypair.random(); // buyer
  const R = Keypair.random(); // recipient that does not exist yet
  console.log(`  merchant ${M.publicKey()}\n  buyer    ${P.publicKey()}\n  new acct ${R.publicKey()}`);
  const pub = new Client();
  for (const kp of [M, P]) {
    const f = await pub.post("/public/friendbot", { address: kp.publicKey() });
    check(`friendbot funded ${kp.publicKey().slice(0, 6)}…`, f.status === 200 && Number(f.body.account.xlm) >= 9999, f.body);
  }

  step("2. Wallet sign-in (SEP-10)");
  const m = new Client();
  const ch = await m.get(`/auth/challenge?account=${M.publicKey()}`);
  check("challenge issued", ch.status === 200 && ch.body.transaction, ch.body);
  const signedChallenge = sign(ch.body.transaction, M);
  const v = await m.post("/auth/verify", { transaction: signedChallenge });
  check("signed challenge accepted, session cookie set", v.status === 200 && m.cookie?.startsWith("strata_session="), v.body);
  const me = await m.get("/me");
  check("/me is the merchant's own address", me.body?.merchant?.address === M.publicKey(), me.body);
  const replay = await new Client().post("/auth/verify", { transaction: signedChallenge });
  check("replayed challenge rejected", replay.status === 401, replay.body);
  const ch2 = await new Client().get(`/auth/challenge?account=${M.publicKey()}`);
  const forged = await new Client().post("/auth/verify", { transaction: sign(ch2.body.transaction, P) });
  check("challenge signed by the wrong wallet rejected", forged.status >= 400 && forged.status < 500, forged.body);

  step("3. Settings, webhooks, API keys");
  const patched = await m.patch("/me", { name: "Lagos Coffee Co", webhook_url: `http://localhost:${HOOK_PORT}/hook` });
  check("business name + webhook URL saved", patched.body?.merchant?.name === "Lagos Coffee Co", patched.body);
  const wh = await m.get("/webhooks");
  webhookSecret = wh.body.secret;
  check("webhook signing secret issued", /^whsec_/.test(webhookSecret ?? ""), wh.body);
  const key = await m.post("/api-keys", { label: "e2e server" });
  check("API key created and shown once", key.status === 201 && /^sk_test_/.test(key.body.secret), key.body);
  const k = new Client();
  k.key = key.body.secret;
  check("API key authenticates", (await k.get("/invoices")).status === 200);
  const keyOnKeys = await k.get("/api-keys");
  check("API key cannot manage API keys (session only)", keyOnKeys.status === 403, keyOnKeys.body);
  const badKey = new Client();
  badKey.key = "sk_test_nope";
  check("bad API key rejected", (await badKey.get("/invoices")).status === 401);

  step("4. Invoice + hosted checkout signed by the buyer's wallet");
  const a = await k.post("/invoices", { amount: "12.5", description: "Flat white x5", reference: "order-1001" });
  check("invoice created via API key", a.status === 201 && a.body.status === "PENDING" && /^ST-[A-Z0-9]{8}$/.test(a.body.memo), a.body);
  check("invoice has a SEP-7 pay URI", a.body.sep7_uri?.startsWith("web+stellar:pay?"), a.body.sep7_uri);
  const again = await k.post("/invoices", { amount: "12.5", description: "Flat white x5", reference: "order-1001" });
  check("same reference is idempotent", again.status === 200 && again.body.id === a.body.id, again.body);
  const clash = await k.post("/invoices", { amount: "13", reference: "order-1001" });
  check("same reference, different amount → 409", clash.status === 409, clash.body);

  const stream = listen(`${API}/public/invoices/${a.body.token}/events`);
  const pubInv = await pub.get(`/public/invoices/${a.body.token}`);
  check("public checkout shows the merchant", pubInv.body?.merchant?.name === "Lagos Coffee Co" && pubInv.body.amount_due === "12.5", pubInv.body);
  const self = await pub.post(`/public/invoices/${a.body.token}/build`, { payer: M.publicKey() });
  check("merchant cannot pay their own invoice", self.status === 400 && self.body.error.code === "payer_is_merchant", self.body);
  const built = await pub.post(`/public/invoices/${a.body.token}/build`, { payer: P.publicKey() });
  check("checkout built an unsigned payment", built.status === 200 && built.body.amount === "12.5", built.body);

  const sneaky = await (async () => {
    const acct = await horizon.loadAccount(P.publicKey());
    const t = new TransactionBuilder(acct, { fee: "10000", networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.payment({ destination: M.publicKey(), asset: Asset.native(), amount: "1" }))
      .addMemo(Memo.text("ST-NOTTHIS1")).setTimeout(60).build();
    t.sign(P);
    return pub.post(`/public/invoices/${a.body.token}/submit`, { signed_xdr: t.toXDR() });
  })();
  check("relay refuses a tx that is not for this invoice", sneaky.status === 400 && sneaky.body.error.code === "not_this_invoice", sneaky.body);

  const paid = await pub.post(`/public/invoices/${a.body.token}/submit`, { signed_xdr: sign(built.body.xdr, P) });
  check("buyer-signed payment landed on testnet", paid.status === 200 && /^[0-9a-f]{64}$/.test(paid.body.hash), paid.body);
  check("invoice is PAID immediately after submit", paid.body.invoice?.status === "PAID", paid.body.invoice?.status);
  const sse = await waitFor(() => stream.events.includes("invoice.paid"), { timeout: 10000, every: 250 });
  check("checkout page got invoice.paid over SSE", sse, stream.events);
  stream.close();

  step("5. Direct wallet payments (Strata not in the path): partial → overpaid");
  const b = await m.post("/invoices", { amount: "10", description: "Catering deposit" });
  await payDirect(P, M.publicKey(), "4", b.body.memo);
  const partial = await waitFor(async () => {
    const r = await m.get(`/invoices/${b.body.id}`);
    return r.body.status === "PARTIAL" ? r.body : null;
  });
  check("4 of 10 XLM → PARTIAL, 6 due", partial?.amount_due === "6", partial ?? "timed out");
  await payDirect(P, M.publicKey(), "7", b.body.memo);
  const over = await waitFor(async () => {
    const r = await m.get(`/invoices/${b.body.id}`);
    return r.body.status === "OVERPAID" ? r.body : null;
  });
  check("+7 XLM → OVERPAID by 1", over?.overpaid_by === "1", over ?? "timed out");

  const c = await m.post("/invoices", { amount: "1", description: "Lowercase memo" });
  await payDirect(P, M.publicKey(), "1", ` ${c.body.memo.toLowerCase()} `);
  const cPaid = await waitFor(async () => ((await m.get(`/invoices/${c.body.id}`)).body.status === "PAID" ? true : null));
  check("memo typed in lowercase with spaces still matches", cPaid, "timed out");

  step("6. Recovery queue: payments with no memo or a wrong memo");
  const noMemoHash = await payDirect(P, M.publicKey(), "2");
  const wrongMemoHash = await payDirect(P, M.publicKey(), "1", "ST-ZZZZZZZZ");
  const unmatched = await waitFor(async () => {
    const r = await m.get("/payments?state=unmatched");
    const byHash = Object.fromEntries(r.body.data.map((p) => [p.tx_hash, p]));
    return byHash[noMemoHash] && byHash[wrongMemoHash] ? byHash : null;
  });
  check("no-memo payment queued as unmatched (no_memo)", unmatched?.[noMemoHash]?.reason === "no_memo", unmatched?.[noMemoHash]);
  check("wrong-memo payment queued as unmatched (unknown_memo)", unmatched?.[wrongMemoHash]?.reason === "unknown_memo", unmatched?.[wrongMemoHash]);
  const d = await m.post("/invoices", { amount: "2", description: "Phone order, paid without memo" });
  const att = await m.post(`/payments/${unmatched[noMemoHash].id}/attach`, { invoice_id: d.body.id });
  check("attach unmatched payment → invoice PAID", att.body?.invoice?.status === "PAID" && att.body.payment.state === "matched", att.body);
  const dis = await m.post(`/payments/${unmatched[wrongMemoHash].id}/dismiss`);
  check("dismiss unmatched payment", dis.body?.payment?.state === "dismissed", dis.body);

  step("7. Refund (merchant signs, Strata relays)");
  const aDetail = await m.get(`/invoices/${a.body.id}`);
  const aPay = aDetail.body.payments.find((p) => p.state === "matched");
  const rp = await m.post("/transfers", { kind: "refund", payment_id: aPay.id });
  check("refund prepared back to the buyer", rp.status === 201 && rp.body.recipients[0].destination === P.publicKey() && rp.body.memo === `Refund ${a.body.number}`, rp.body);
  const rs = await m.post(`/transfers/${rp.body.id}/submit`, { signed_xdr: sign(rp.body.xdr, M) });
  check("refund succeeded on testnet", rs.body?.status === "succeeded" && rs.body.tx_hash, rs.body);
  const aAfter = await m.get(`/invoices/${a.body.id}`);
  check("payment marked refunded", aAfter.body.payments.some((p) => p.id === aPay.id && p.state === "refunded"), aAfter.body.payments);
  const twice = await m.post("/transfers", { kind: "refund", payment_id: aPay.id });
  check("double refund blocked", twice.status === 409, twice.body);

  step("8. Payout, tamper check, atomic split that creates an account");
  const po = await m.post("/transfers", { kind: "payout", recipients: [{ destination: P.publicKey(), amount: "3" }], memo: "Supplier Nov" });
  const tampered = await (async () => {
    const acct = await horizon.loadAccount(M.publicKey());
    const t = new TransactionBuilder(acct, { fee: "10000", networkPassphrase: Networks.TESTNET })
      .addOperation(Operation.payment({ destination: P.publicKey(), asset: Asset.native(), amount: "300" }))
      .addMemo(Memo.text("Supplier Nov")).setTimeout(60).build();
    t.sign(M);
    return m.post(`/transfers/${po.body.id}/submit`, { signed_xdr: t.toXDR() });
  })();
  check("signed tx that differs from the prepared one is refused", tampered.status === 400 && tampered.body.error.code === "envelope_mismatch", tampered.body);
  const pos = await m.post(`/transfers/${po.body.id}/submit`, { signed_xdr: sign(po.body.xdr, M) });
  check("payout succeeded", pos.body?.status === "succeeded", pos.body);

  const tooSmall = await m.post("/transfers", {
    kind: "split",
    recipients: [{ destination: P.publicKey(), amount: "1" }, { destination: R.publicKey(), amount: "0.5" }],
  });
  check("split to a brand-new account under 1 XLM refused", tooSmall.status === 400 && tooSmall.body.error.code === "below_create_minimum", tooSmall.body);
  const sp = await m.post("/transfers", {
    kind: "split",
    recipients: [{ destination: P.publicKey(), amount: "1.25" }, { destination: R.publicKey(), amount: "1.5" }],
    memo: "Rev share",
  });
  check("split prepared; new account flagged", sp.status === 201 && sp.body.recipients[1].creates_account === true, sp.body);
  const sps = await m.post(`/transfers/${sp.body.id}/submit`, { signed_xdr: sign(sp.body.xdr, M) });
  check("split succeeded in one transaction", sps.body?.status === "succeeded", sps.body);
  const rAcct = await pub.get(`/public/accounts/${R.publicKey()}`);
  check("split created the new account with 1.5 XLM", rAcct.body?.exists && rAcct.body.xlm === "1.5", rAcct.body);

  step("9. Payment links");
  const tip = await m.post("/links", { title: "Tip jar", description: "Thanks for coming!" });
  check("open-amount link created", tip.status === 201 && tip.body.amount === null && tip.body.url.includes("/l/"), tip.body);
  const fixed = await m.post("/links", { title: "Sticker pack", amount: "5" });
  const tipCheckout = await pub.post(`/public/links/${tip.body.slug}/checkout`, { amount: "3" });
  const tipInv = await pub.get(`/public/invoices/${tipCheckout.body.token}`);
  check("buyer chose 3 XLM on the tip jar", tipInv.body.amount === "3", tipInv.body);
  const fxCheckout = await pub.post(`/public/links/${fixed.body.slug}/checkout`, { amount: "0.01" });
  const fxInv = await pub.get(`/public/invoices/${fxCheckout.body.token}`);
  check("fixed-price link ignores a buyer-chosen amount", fxInv.body.amount === "5", fxInv.body);
  const fxBuilt = await pub.post(`/public/invoices/${fxCheckout.body.token}/build`, { payer: P.publicKey() });
  const fxPaid = await pub.post(`/public/invoices/${fxCheckout.body.token}/submit`, { signed_xdr: sign(fxBuilt.body.xdr, P) });
  check("link checkout paid", fxPaid.body?.invoice?.status === "PAID", fxPaid.body);
  const links = await m.get("/links");
  const fxRow = links.body.data.find((l) => l.id === fixed.body.id);
  check("link shows 1 paid, 5 XLM volume", fxRow?.paid === 1 && fxRow.volume === "5", fxRow);
  await m.patch(`/links/${fixed.body.id}`, { active: false });
  const gone = await pub.post(`/public/links/${fixed.body.slug}/checkout`, {});
  check("deactivated link stops taking payments", gone.status === 410, gone.body);

  step("10. Cancelled invoice");
  const e = await m.post("/invoices", { amount: "4", description: "Cancelled order" });
  const cancelled = await m.post(`/invoices/${e.body.id}/cancel`);
  check("invoice cancelled", cancelled.body.status === "CANCELLED", cancelled.body);
  const closed = await pub.post(`/public/invoices/${e.body.token}/build`, { payer: P.publicKey() });
  check("checkout refuses a cancelled invoice", closed.status === 409, closed.body);
  const lateHash = await payDirect(P, M.publicKey(), "4", e.body.memo);
  const late = await waitFor(async () => {
    const r = await m.get("/payments?state=unmatched");
    return r.body.data.find((p) => p.tx_hash === lateHash) ?? null;
  });
  check("payment to a cancelled invoice goes to recovery (invoice_cancelled)", late?.reason === "invoice_cancelled", late);

  step("11. Webhooks");
  await m.post("/webhooks/test");
  const delivered = await waitFor(() => (hooks.some((h) => h.type === "webhook.test") && hooks.some((h) => h.type === "invoice.paid") ? true : null), { timeout: 20000 });
  check("webhooks delivered (invoice.paid + webhook.test)", delivered, hooks.map((h) => h.type));
  check("every webhook carries a valid, fresh Strata-Signature", hooks.length > 0 && hooks.every((h) => h.valid && h.fresh), hooks);
  const dl = await m.get("/webhooks");
  check("delivery log shows delivered events", dl.body.deliveries.some((x) => x.status === "delivered" && x.last_status === 200), dl.body.deliveries.slice(0, 3));

  step("12. Dashboard reads");
  const ov = await m.get("/overview");
  check("overview: volume counted", Number(ov.body.gross_volume) > 0 && ov.body.series.length >= 30, { gross: ov.body.gross_volume, n: ov.body.series.length });
  check("overview: 1 payment still unmatched", ov.body.unmatched === 1, ov.body.unmatched);
  const bal = await m.get("/balance");
  check("live balance from Horizon", bal.body.exists && Number(bal.body.xlm) > 9000, bal.body);
  const s = await m.get(`/search?q=${encodeURIComponent(a.body.number)}`);
  check("search finds invoice by number", s.body.invoices.some((i) => i.id === a.body.id), s.body);
  const tr = await m.get("/transfers");
  check("transfers list has refund, payout, split", ["refund", "payout", "split"].every((kind) => tr.body.data.some((t) => t.kind === kind && t.status === "succeeded")), tr.body.data.map((t) => `${t.kind}:${t.status}`));
  const stats = await pub.get("/public/stats");
  check("public stats reflect real settlement", stats.body.invoices_paid >= 4 && Number(stats.body.xlm_settled) > 0, stats.body);

  step("13. Sign out");
  await m.post("/auth/logout");
  check("session gone after logout", (await m.get("/me")).status === 401);

  console.log(`\n${failures.length ? "\x1b[31m" : "\x1b[32m"}${passed} passed, ${failures.length} failed\x1b[0m`);
  if (failures.length) console.log("failed:\n  " + failures.join("\n  "));
  console.log(`\nmerchant on stellar.expert: https://stellar.expert/explorer/testnet/account/${M.publicKey()}`);
  hookServer.close();
  process.exit(failures.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  hookServer.close();
  process.exit(1);
});
