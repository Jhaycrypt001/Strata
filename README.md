<div align="center">

<img src="docs/media/mark.svg" width="72" height="72" alt="Strata" />

# Strata

**Non-custodial payments infrastructure for the Stellar network.**

Invoices, payment links and hosted checkout that settle straight into the merchant's own Stellar account, plus refunds, payouts and atomic splits signed in the merchant's own wallet, and signed webhooks fired the moment the ledger closes.

![Network](https://img.shields.io/badge/network-Stellar%20testnet-1f5eff)
![Custody](https://img.shields.io/badge/custody-none-00c2a8)
![Auth](https://img.shields.io/badge/auth-SEP--10-7a3cff)
![Checkout](https://img.shields.io/badge/checkout-SEP--7%20%C2%B7%20Freighter-0b1b2f)
![Node](https://img.shields.io/badge/node-22%2B-339933)
![React](https://img.shields.io/badge/react-19-61dafb)
![E2E](https://img.shields.io/badge/e2e-61%2F61%20on%20live%20testnet-00a86b)

**Live:** [strata.heyarka.workers.dev](https://strata.heyarka.workers.dev) · Stellar testnet · sign in with [Freighter](https://www.freighter.app/) set to Testnet

<img src="docs/media/hero.webp" alt="Strata landing page" width="100%" />

</div>

---

## Contents

- [The problem](#the-problem)
- [What it does](#what-it-does)
- [The one idea](#the-one-idea)
- [Screens](#screens)
- [Architecture](#architecture)
  - [System overview](#system-overview)
  - [Component map](#component-map)
  - [Wallet sign-in (SEP-10)](#wallet-sign-in-sep-10)
  - [Money in: the checkout](#money-in-the-checkout)
  - [Money out: refunds, payouts, splits](#money-out-refunds-payouts-splits)
  - [Invoice state machine](#invoice-state-machine)
  - [The poller](#the-poller)
  - [Why the recovery queue exists](#why-the-recovery-queue-exists)
- [Integrate in three calls](#integrate-in-three-calls)
- [API surface](#api-surface)
- [Webhooks](#webhooks)
- [Repository layout](#repository-layout)
- [Running locally](#running-locally)
- [Deploy on Cloudflare](#deploy-on-cloudflare)
- [Configuration](#configuration)
- [Verified live](#verified-live)
- [Engineering conventions](#engineering-conventions)

---

## The problem

Accepting a payment on Stellar is easy. Running a business on those payments is hard:

- **Which payment belongs to which order?** A Stellar account is one address. Ten customers paying it at once look identical unless every payment is tied to an order.
- **What about wrong payments?** People forget the memo, pay the wrong amount, pay twice or pay after the deadline. A payment system that guesses will credit the wrong order.
- **How does my server find out?** A shop backend needs a signed and retried notification, not a person refreshing a block explorer.
- **How do I pay people back?** Refunds, supplier payouts and revenue splits all need building, signing and checking.
- **Who holds the money?** Most "crypto payment" gateways take custody. That makes them a bank, with a bank's risk.

## What it does

| | |
|---|---|
| **Invoices** | Each invoice owns a unique text memo (`ST-XXXXXXXX`). A payment carrying it is matched when its ledger closes. Seven states: pending, partially paid, paid, overpaid, underpaid, expired, cancelled. |
| **Hosted checkout** | A SEP-7 `web+stellar:pay` QR code for mobile wallets, one-click **Pay with Freighter**, manual-send details, and a live status that flips the moment the payment lands. |
| **Payment links** | One reusable URL, fixed price or customer-chosen amount. Each visit opens a fresh invoice. |
| **Recovery queue** | Payments with no memo, an unknown memo, the wrong asset or a closed invoice are never guessed. The merchant attaches them to an invoice, refunds them or dismisses them. |
| **Refunds, payouts, splits** | Strata builds the transaction, the merchant signs it in Freighter, and Strata checks the signed envelope hashes to exactly what it built before relaying it. A split pays 2–10 recipients in **one atomic transaction**. |
| **Developers** | Secret API keys (`sk_test_…`, stored hashed), HMAC-SHA256 signed webhooks retried with backoff, and a live event stream over SSE. |
| **Sign-in** | SEP-10. The wallet signs a challenge. There are no passwords and no email. |

## The one idea

> **Strata never touches the money. It only reads the chain and prepares transactions.**

Payments go buyer → merchant directly. Strata's server holds **no funded key at all**: its only key signs SEP-10 sign-in challenges, is never funded and never needs to exist on-chain. Every movement of money is either:

1. a buyer's payment that Strata **reads** from Horizon and matches by memo, or
2. a transaction Strata **prepares** that the merchant's own wallet signs, and that Strata refuses to relay unless its hash is byte-for-byte the one it prepared.

So a compromised Strata server can lie about status, but it cannot move a single stroop.

## Screens

All screenshots are of the real app against Stellar testnet, using a throwaway Friendbot-funded test merchant. The payments shown are real testnet transactions.

<table>
  <tr>
    <td width="50%"><img src="docs/media/overview.webp" alt="Dashboard overview" /><br/><sub><b>Home</b>: live balance, volume, open invoices, network health</sub></td>
    <td width="50%"><img src="docs/media/invoices.webp" alt="Invoices" /><br/><sub><b>Invoices</b>: every state, searchable by memo, reference or tx hash</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/payments.webp" alt="Payments" /><br/><sub><b>Payments</b>: every incoming operation the poller recorded</sub></td>
    <td><img src="docs/media/recovery.webp" alt="Recovery queue" /><br/><sub><b>Recovery</b>: unmatched payments, never guessed</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/transfers.webp" alt="Payouts and splits" /><br/><sub><b>Payouts &amp; splits</b>: up to 10 recipients, one atomic transaction</sub></td>
    <td><img src="docs/media/links.webp" alt="Payment links" /><br/><sub><b>Payment links</b>: reusable, fixed or open amount</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/developers.webp" alt="Developers" /><br/><sub><b>Developers</b>: API keys, webhook endpoint, signing secret, deliveries</sub></td>
    <td><img src="docs/media/settings.webp" alt="Settings" /><br/><sub><b>Settings</b>: settlement account, live network info</sub></td>
  </tr>
</table>

---

## Architecture

### System overview

```
                    ┌────────────────────────────────────────────────────────┐
                    │                    STELLAR TESTNET                      │
                    │                                                         │
   Buyer wallet ───▶│  payment  ──memo ST-7K3MQ9XA──▶  Merchant G… account     │
   (Freighter /     │                                    (funds land here,    │
    SEP-7 QR /      │                                     Strata never holds) │
    manual send)    └──────────────────────────┬─────────────────────────────┘
                                               │ Horizon REST
                                               │ /accounts/{G…}/payments?cursor=…
                                               ▼
   ┌───────────────────────────────────────────────────────────────────────────┐
   │                               STRATA API  (Node 22)                        │
   │                                                                           │
   │  poller ──▶ match by memo ──▶ invoice state machine ──▶ events            │
   │   cursor        │                                         │               │
   │   per merchant  └──▶ no match? ──▶ recovery queue          ├──▶ SSE stream │
   │                                                           └──▶ webhooks   │
   │  transfers: prepare unsigned XDR ──▶ verify signed hash ──▶ relay         │
   │  auth: SEP-10 challenge ──▶ HMAC session cookie / hashed sk_test_ keys    │
   │                                                                           │
   │                     node:sqlite  (WAL, synchronous tx)                    │
   └──────────────┬────────────────────────────────┬───────────────────────────┘
                  │ REST /v1 + SSE                 │ POST  Strata-Signature: t=…,v1=…
                  ▼                                ▼
   ┌───────────────────────────────┐   ┌───────────────────────────────┐
   │  Web app (React 19 + Vite)    │   │  Merchant's own server         │
   │  landing · docs · dashboard · │   │  verifies HMAC, fulfils order  │
   │  hosted checkout · links      │   └───────────────────────────────┘
   └───────────────────────────────┘
```

### Component map

```mermaid
flowchart LR
  subgraph Client["Browser"]
    LP["Landing + Docs"]
    DB["Dashboard"]
    CO["Hosted checkout /pay/:token"]
    FR["Freighter wallet"]
  end

  subgraph API["Strata API (Express, /v1)"]
    AUTH["auth.js<br/>SEP-10 + sessions + API keys"]
    INV["invoices.js<br/>state machine + links + recovery"]
    CHK["checkout.js<br/>build + relay buyer payment"]
    TRF["transfers.js<br/>prepare + hash check + submit"]
    POL["poller.js<br/>Horizon cursor per merchant"]
    EVT["events.js<br/>SSE + signed webhooks"]
    STL["stellar.js<br/>the only Stellar client"]
    SQL[("node:sqlite")]
  end

  subgraph Stellar["Stellar testnet"]
    HZ["Horizon"]
    FB["Friendbot"]
  end

  MS["Merchant server"]

  DB -- "REST + SSE" --> API
  CO -- "build / submit / SSE" --> CHK
  FR -- "signs XDR" --> CO
  FR -- "signs XDR" --> DB
  POL --> STL
  CHK --> STL
  TRF --> STL
  AUTH --> STL
  STL --> HZ
  STL --> FB
  POL --> INV
  INV --> EVT
  TRF --> EVT
  EVT -- "HMAC POST" --> MS
  AUTH & INV & TRF & POL & EVT --> SQL
```

Every call to Stellar lives in one file, `stellar.js`. Horizon is read over plain `fetch` (predictable JSON, `join=transactions` so the memo comes with each operation); transactions are built and submitted with `@stellar/stellar-sdk`. Nothing in that file ever holds a secret key.

### Wallet sign-in (SEP-10)

```mermaid
sequenceDiagram
  autonumber
  participant W as Freighter
  participant B as Browser
  participant S as Strata API
  B->>S: GET /v1/auth/challenge?account=G…
  S-->>B: challenge tx (signed by server SEP-10 key, 300 s window, home domain bound)
  B->>W: signTransaction(challenge)
  W-->>B: signed XDR
  B->>S: POST /v1/auth/verify with signed XDR
  S->>S: verify server sig + client sig, challenge single-use
  S->>S: find or create merchant, cursor at account's newest op
  S-->>B: Set-Cookie strata_session, HMAC-signed, 7 days
```

- The challenge is bound to the deployment's home domain, so a challenge signed for one Strata cannot be replayed against another.
- Each challenge works **once**.
- A new merchant's payment cursor starts at the account's **newest** operation, so years of old history are not dumped into the recovery queue.
- Dashboard-only actions (minting API keys, changing the webhook) require the wallet session, not just an API key, so a leaked key cannot mint more keys.

### Money in: the checkout

A buyer can pay three ways. All three are detected the **same** way: the poller reading the chain.

```
  ┌──────────────── hosted checkout /pay/:token ────────────────┐
  │                                                              │
  │  ① Pay with Freighter    ② Scan SEP-7 QR      ③ Send manually │
  │       │                       │                    │         │
  │       ▼                       │                    │         │
  │  POST …/build                 │                    │         │
  │  Strata builds the EXACT      │                    │         │
  │  payment: merchant acct,      │                    │         │
  │  amount due, invoice memo,    │                    │         │
  │  maxTime ≤ invoice deadline   │                    │         │
  │       │                       │                    │         │
  │  Freighter signs              │                    │         │
  │       │                       │                    │         │
  │  POST …/submit                │                    │         │
  │  relay refuses anything that  │                    │         │
  │  is not a payment to THIS     │                    │         │
  │  invoice (not an open relay)  │                    │         │
  └───────┼───────────────────────┼────────────────────┼─────────┘
          ▼                       ▼                    ▼
                    Stellar ledger closes (~5 s)
                               │
                    poller reads Horizon, matches memo
                               │
              invoice → PAID ──┴──▶ SSE flips checkout + dashboard
                               └──▶ webhook invoice.paid
```

After a Freighter submit, the API reads the chain immediately instead of waiting for the next poll, retrying a few times because Horizon can lag its own submit response. If a poll is already in flight, the caller joins **one** shared follow-up run, because the in-flight poll may have read the feed before the payment landed.

### Money out: refunds, payouts, splits

```
  Merchant (dashboard)               Strata API                         Stellar
  ────────────────────               ──────────                         ───────
  kind + recipients + memo ──▶ POST /v1/transfers
                               ├─ validate: G-address, ≠ own account,
                               │  no duplicates, memo ≤ 28 bytes,
                               │  refund ≤ original payment
                               ├─ look up EVERY destination ─────────▶ Horizon
                               │    exists?   → payment op
                               │    missing?  → create_account op (≥ 1 XLM)
                               ├─ check spendable balance (reserve-aware)
                               └─ build UNSIGNED tx, store its hash, TTL 300 s
           ◀── unsigned XDR ───┘
  Freighter signs
  signed XDR ────────────────▶ POST /v1/transfers/:id/submit
                               ├─ hash(signed) == stored hash ?   ✗ → envelope_mismatch
                               ├─ at least one signature ?        ✗ → unsigned
                               └─ relay ────────────────────────────▶ submit
                                                                        │
           ◀── transfer.succeeded / transfer.failed  (SSE + webhook) ───┘
```

Signatures are not part of a Stellar transaction hash, so **equal hashes mean the wallet signed exactly what Strata prepared**: same recipients, amounts, memo and sequence number. A split pays all of its recipients in one transaction: every recipient is paid, or none is.

### Invoice state machine

```mermaid
stateDiagram-v2
  [*] --> PENDING: create
  PENDING --> PARTIAL: paid under amount
  PENDING --> PAID: paid exactly
  PENDING --> OVERPAID: paid over amount
  PARTIAL --> PARTIAL: more, still under
  PARTIAL --> PAID: total reaches amount
  PARTIAL --> OVERPAID: total exceeds amount
  PAID --> OVERPAID: more arrives
  PENDING --> EXPIRED: deadline, nothing in
  PARTIAL --> UNDERPAID: deadline
  PENDING --> CANCELLED: merchant cancels
  EXPIRED --> PAID: in-time payment seen late
  UNDERPAID --> PAID: in-time payment seen late
  PAID --> [*]
  OVERPAID --> [*]
  UNDERPAID --> [*]
  EXPIRED --> [*]
  CANCELLED --> [*]
```

| State | Terminal | Meaning | Event |
|---|---|---|---|
| `PENDING` | no | Created, nothing received | `invoice.created` |
| `PARTIAL` | no | Some received, less than due | `invoice.partially_paid` (on every payment) |
| `PAID` | yes | Exactly the amount due | `invoice.paid` |
| `OVERPAID` | yes | More than due; `overpaid_by` says how much | `invoice.overpaid` (on every payment) |
| `UNDERPAID` | yes | Deadline passed with a partial amount | `invoice.underpaid` |
| `EXPIRED` | yes | Deadline passed with nothing received | `invoice.expired` |
| `CANCELLED` | yes | Cancelled by the merchant while still `PENDING` | `invoice.cancelled` |

**The ledger's close time is the clock.** A payment whose ledger closed before the deadline counts even if Strata only sees it after the expiry sweep already ran. The invoice then resolves to `UNDERPAID`, `PAID` or `OVERPAID`, so a slow poll never cheats a buyer who paid on time.

### The poller

The poller is written on the assumption that it will crash mid-run and be handed garbage.

1. A 1-second tick walks every merchant. Merchants with an open invoice (`PENDING` or `PARTIAL`) are read every **3 s**; idle ones every **20 s**.
2. For each merchant it reads `GET /accounts/{G…}/payments?cursor=…&join=transactions` from Horizon, 200 operations a page, at most 5 pages per run.
3. Each operation is normalised (`payment`, `create_account`, `path_payment_strict_receive`, `path_payment_strict_send`). Anything that is not money arriving at this merchant is skipped.
4. **The cursor advances in the same SQL transaction as the payment it covers.** A crash between the two is impossible, so no payment is skipped and none is counted twice.
5. Payments are keyed by **Horizon operation id** as the primary key, so a replay is a no-op.
6. A merchant whose Horizon read fails backs off on its own (exponential, capped at 60 s) and **never stalls the others**.
7. Side effects that must only happen once the data is durable (SSE pushes) are registered with `afterCommit()` and run after `COMMIT`. `node:sqlite` is synchronous, so nothing can interleave inside a transaction.

### Why the recovery queue exists

Matching by anything other than an exact memo means guessing, and a guessed match is how the wrong order gets shipped. So a payment that cannot be matched with certainty lands in the recovery queue with a reason:

| Reason | What happened |
|---|---|
| `no_memo` | Payment arrived with no memo |
| `unsupported_memo` | A memo type other than text (id, hash, return) |
| `unknown_memo` | A text memo that matches no invoice of this merchant |
| `wrong_asset` | Not native XLM |
| `invoice_cancelled` | The invoice was cancelled before the money arrived |
| `invoice_expired` | The payment's ledger closed after the invoice's deadline |

From the queue the merchant **attaches** the payment to an invoice (it then runs through the state machine like any payment), **refunds** it with one Freighter signature, or **dismisses** it. Each action emits `payment.attached` or `payment.dismissed`.

---

## Integrate in three calls

```bash
# 1. Create an invoice from your backend (idempotent on `reference`)
curl http://localhost:4000/v1/invoices \
  -H "Authorization: Bearer sk_test_…" \
  -H "Content-Type: application/json" \
  -d '{"amount":"25.50","description":"Order 1042","reference":"order_1042"}'
```

```jsonc
{
  "id": "inv_…",
  "object": "invoice",
  "status": "PENDING",
  "asset": "XLM",
  "amount": "25.5",
  "amount_due": "25.5",
  "memo": "ST-7K3MQ9XA",
  "destination": "GDKZ…NIMH",            // the merchant's own account
  "checkout_url": "http://localhost:5173/pay/…",
  "sep7_uri": "web+stellar:pay?destination=…&amount=25.5&memo=ST-7K3MQ9XA&memo_type=MEMO_TEXT&network_passphrase=…",
  "expires_at": "2026-11-28T16:00:00.000Z"
}
```

2. **Send the buyer to `checkout_url`**, or render `sep7_uri` as your own QR code, or show `destination` + `memo` + `amount_due`.
3. **Receive `invoice.paid` on your webhook**, verify `Strata-Signature`, fulfil the order.

Retrying a create with the same `reference` returns the original invoice instead of billing the customer twice. Amounts are **strings** in XLM with up to 7 decimals, never floats.

## API surface

All routes are under `/v1`. Merchant routes accept the session cookie or `Authorization: Bearer sk_test_…`; routes marked 🔒 require the wallet session, so a leaked API key cannot mint keys or redirect webhooks.

| Area | Method & path | Purpose |
|---|---|---|
| Auth | `GET /auth/challenge?account=G…` | SEP-10 challenge |
| | `POST /auth/verify` | Verify signed challenge, set session |
| | `POST /auth/logout` | Clear session |
| Invoices | `POST /invoices` | Create (idempotent on `reference`) |
| | `GET /invoices` · `GET /invoices/:id` | List (status, search, paging) · read with timeline |
| | `POST /invoices/:id/cancel` | Cancel a `PENDING` invoice |
| Payments | `GET /payments` | Every recorded incoming payment |
| | `POST /payments/:id/attach` · `/dismiss` | Resolve a recovery-queue item |
| | `POST /sync` | Read the chain now |
| Transfers | `POST /transfers` | Prepare refund, payout or split (unsigned XDR) |
| | `POST /transfers/:id/submit` | Hash-check the signed XDR and relay |
| | `GET /transfers` | History |
| Links | `GET /links` · `POST /links` · `PATCH /links/:id` | Reusable payment links |
| Developers | `GET /api-keys` 🔒 · `POST /api-keys` 🔒 · `DELETE /api-keys/:id` 🔒 | Max 10 active keys, stored hashed |
| | `GET /webhooks` 🔒 · `POST /webhooks/rotate-secret` 🔒 · `POST /webhooks/test` 🔒 | Endpoint, secret, deliveries |
| | `POST /webhooks/deliveries/:id/retry` 🔒 | Retry a delivery now |
| Account | `GET /me` · `PATCH /me` 🔒 · `GET /balance` · `GET /overview` · `POST /friendbot` 🔒 | Profile, balance, dashboard data, testnet funding |
| Live | `GET /events/stream` | SSE for the dashboard |
| | `GET /search?q=` | Invoices, memos, tx hashes |
| Public | `GET /public/invoices/:token` · `/events` | Buyer view of an invoice + its SSE |
| | `POST /public/invoices/:token/build` · `/submit` · `/refresh` | Pay with Freighter |
| | `GET /public/links/:slug` · `POST /public/links/:slug/checkout` | Open a link as a fresh invoice |
| | `GET /public/network` · `GET /public/stats` · `GET /health` | Live ledger, fees, platform stats |

## Webhooks

```
POST https://your-server.com/webhooks/strata
Content-Type: application/json
User-Agent: Strata-Webhooks/1.0
Strata-Event-Id: evt_…
Strata-Event-Type: invoice.paid
Strata-Signature: t=1764345600,v1=5b8f…e21c
```

```
v1 = hex( HMAC-SHA256( webhook_secret, "<t>.<raw request body>" ) )
```

- **Verify** by recomputing `v1` over the raw body and comparing in constant time. The timestamp is inside the signed bytes, so reject anything older than a few minutes to stop replays. Every retry is signed afresh with a new `t`.
- **Retries.** Any non-2xx response or timeout (8 s) is retried after 10 s, 30 s, 2 min, 10 min, 30 min and 2 h: **7 attempts over about 3 hours**, then marked `failed`. Any delivery can be retried by hand from the dashboard.
- **Events:** `invoice.created`, `invoice.partially_paid`, `invoice.paid`, `invoice.overpaid`, `invoice.underpaid`, `invoice.expired`, `invoice.cancelled`, `payment.unmatched`, `payment.attached`, `payment.dismissed`, `transfer.succeeded`, `transfer.failed`, `webhook.test`.

Events are the single source for three outputs: the invoice timeline in the dashboard, live SSE pushes to dashboards and checkout pages, and signed webhook deliveries.

---

## Repository layout

```
strata/
├── backend/                         Strata API — Node 22, Express, node:sqlite
│   ├── src/
│   │   ├── app.js                   routes: /v1 public + merchant (shared by both hosts)
│   │   ├── server.js                Node entry: static app + background timers
│   │   ├── boot-node.js             Node boot: node:sqlite file + secrets in data/
│   │   ├── worker.js                Cloudflare entry: Worker + Durable Object + alarm
│   │   ├── cf-shims/                two tiny Express-dependency shims for Workers
│   │   ├── config.js                env, network, limits
│   │   ├── db.js                    schema, driver-agnostic synchronous tx(), afterCommit()
│   │   ├── stellar.js               the ONLY Stellar client: Horizon reads, tx builders
│   │   ├── auth.js                  SEP-10 challenge/verify, HMAC session, API keys
│   │   ├── poller.js                per-merchant Horizon cursor, backoff, sync
│   │   ├── invoices.js              state machine, matching, recovery, expiry, links
│   │   ├── checkout.js              buyer build + relay (pay-this-invoice only)
│   │   ├── transfers.js             refunds, payouts, atomic splits, hash check
│   │   ├── events.js                event log, SSE fan-out, signed webhook worker
│   │   └── util.js                  ids, memo alphabet, BigInt stroop math
│   ├── scripts/e2e.js               end-to-end test against LIVE testnet
│   └── wrangler.jsonc               Cloudflare deploy config
├── frontend/                        React 19, Vite 6, Tailwind v4, react-router 7
│   └── src/
│       ├── pages/                   Landing, Docs, SignIn, Checkout, LinkPage
│       ├── dashboard/               Home, Invoices, InvoiceDetail, Payments, Recovery,
│       │                            Links, Transfers, Developers, Settings
│       ├── components/              marketing, docs, checkout, shared UI
│       └── lib/                     api client, Freighter wallet, formatting, brand
└── docs/media/                      README images
```

## Running locally

Requires **Node.js 22 or newer** (for `node:sqlite`) and the [Freighter](https://www.freighter.app/) extension switched to **Testnet**.

```bash
# API on http://localhost:4000
cd backend
npm install
npm start

# Web app on http://localhost:5173 (proxies /v1 to the API)
cd frontend
npm install --include=dev
npm run dev
```

Then:

1. Open http://localhost:5173 and **Sign in** with Freighter. A brand-new account can be funded with test XLM by Friendbot from inside the app.
2. **Create an invoice**, open its checkout link, and pay it from a second Freighter account (or scan the QR with a testnet mobile wallet).
3. Watch it turn **Paid** on the dashboard within seconds, then follow the transaction hash to [stellar.expert](https://stellar.expert/explorer/testnet).

> `npm install --include=dev` matters if your machine sets `NODE_ENV=production`; Vite and Tailwind are dev dependencies.

## Deploy on Cloudflare

The whole product runs on one Cloudflare Worker URL, on the free plan:

- **Workers Static Assets** serves the built web app.
- Every `/v1` request goes to a single **SQLite-backed Durable Object** that runs the same Express app as `npm start`, on the object's own SQLite. One object means one writer, so the synchronous transactions keep their exact meaning.
- The object's **alarm** drives the poller, invoice expiry and webhook retries: every 2 s while an invoice is open, every 20 s when idle, and right after any write.
- Server secrets are generated on first boot into the object's own storage.

```bash
cd backend
npm install --include=dev
npx wrangler login
# set PUBLIC_APP_URL in wrangler.jsonc to your workers.dev URL, then:
npm run cf:deploy        # builds frontend/dist, then deploys Worker + assets
```

`npm run cf:dev` runs the same build locally on http://localhost:8787, and the e2e suite runs against it with `STRATA_API=http://localhost:8787/v1 npm run e2e`.

## Configuration

Everything is optional. With nothing set, Strata runs against public testnet Horizon and generates its secrets on first boot into `backend/data/` (git-ignored).

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | API port |
| `PUBLIC_APP_URL` | `http://localhost:5173` | Base for checkout and link URLs; also the SEP-10 home domain |
| `HOME_DOMAIN` | host of `PUBLIC_APP_URL` | Override the SEP-10 home domain |
| `HORIZON_URL` | `https://horizon-testnet.stellar.org` | Horizon endpoint |
| `SESSION_SECRET` | generated | HMAC key for the session cookie |
| `SEP10_SIGNING_SEED` | generated | SEP-10 challenge key. Auth only: never funded, never on-chain |
| `DATA_DIR` / `DB_PATH` | `backend/data` | SQLite database location |
| `STRATA_API` | `http://localhost:4000/v1` | Target for `npm run e2e` |

Cookies are marked `Secure` automatically when `PUBLIC_APP_URL` is `https://`.

## Verified live

`npm run e2e` (with the API running) drives every money path through the public HTTP API against the **real Stellar testnet**, exactly as the web app does. It creates throwaway Friendbot-funded accounts (merchant, buyer and an unfunded recipient), then checks:

1. API health and throwaway Friendbot accounts
2. SEP-10 wallet sign-in
3. Settings, webhook endpoint, API keys
4. Invoice + hosted checkout signed by the buyer's wallet
5. Direct wallet payments with Strata out of the path: partial → overpaid
6. Recovery queue: payments with no memo or a wrong memo
7. Refund (merchant signs, Strata relays)
8. Payout, a **tampered envelope rejected**, and an atomic split that **creates a new account**
9. Payment links
10. Cancelled invoice
11. Signed webhooks received and HMAC-verified on a local listener
12. Dashboard reads
13. Sign out

Last run: **61 passed, 0 failed** on both hosts (Node, and the Cloudflare build under `wrangler dev`). Against the deployed site the webhook checks need a listener the cloud can reach (the suite's is on `localhost`); every other check passes there too.

## Engineering conventions

- **Money is BigInt stroops, never floats.** 1 XLM = 10⁷ stroops. Amounts cross the API as decimal strings and are parsed to `BigInt` at the edge.
- **Hash equality before relay.** No signed envelope is submitted unless it hashes to the transaction Strata prepared.
- **Non-custodial by construction.** The server holds no funded key; its only key signs sign-in challenges.
- **Never guess a match.** Anything ambiguous goes to the recovery queue with a machine-readable reason.
- **Idempotent everywhere it matters.** Payments by operation id, invoices by `reference`, cursor in the same transaction as the payment.
- **Memos humans can type.** `ST-` + 8 symbols from a 31-symbol alphabet with no `0/O` or `1/I/L` (well under Stellar's 28-byte text memo), unique per merchant.
- **Unbiased randomness.** IDs, memos and secrets use rejection sampling so every symbol is equally likely.
- **Reserve-aware balances.** Spendable = balance − (2 + subentries + sponsoring − sponsored) × 0.5 XLM − selling liabilities.
- **One Stellar client.** Every network call lives in `stellar.js`, so the network can be swapped in one file.

---

<div align="center">
<sub>Stellar <b>testnet</b> only. Test XLM has no monetary value.</sub>
</div>
