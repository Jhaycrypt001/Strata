# Strata

Non-custodial payments infrastructure for the Stellar network. Merchants create invoices, payment links and hosted checkouts; customers pay with Freighter or any Stellar wallet; payments settle straight into the merchant's own account in about 5 seconds. Runs on **Stellar testnet**.

## What it does

- **Invoices**: each invoice gets a unique memo (`ST-XXXXXXXX`). A payment carrying that memo is matched automatically when the ledger closes. States: pending, partially paid, paid, overpaid, underpaid, expired, cancelled.
- **Hosted checkout**: a SEP-7 QR code for mobile wallets, one-click Pay with Freighter, manual-send details, and live status updates.
- **Payment links**: one reusable URL, fixed price or customer-chosen amount. Each visit opens a fresh invoice.
- **Recovery queue**: payments with a missing or wrong memo are never guessed. The merchant applies them to an invoice, refunds them or dismisses them.
- **Refunds, payouts and splits**: Strata builds the transaction, the merchant signs it in Freighter, and Strata checks that the signed transaction hashes to exactly what it built before submitting. A split pays 2–10 recipients in one atomic transaction.
- **Developers**: secret API keys (`sk_test_…`), HMAC-SHA256 signed webhooks (`Strata-Signature: t=…,v1=…`) retried with backoff, and a live event stream (SSE).
- **Sign-in**: SEP-10. You sign a challenge with your wallet; there is no password.

Strata never holds funds or keys. Every payment is a plain Stellar transaction you can verify on a block explorer.

## Stack

- **Backend**: Node.js 22+, Express, `node:sqlite`, `@stellar/stellar-sdk`, Horizon (testnet)
- **Frontend**: React 19, Vite 6, Tailwind CSS v4, react-router 7, Freighter API

## Run locally

Requires Node.js 22 or newer.

```bash
# API on http://localhost:4000
cd backend
npm install
npm start

# App on http://localhost:5173 (proxies /v1 to the API)
cd frontend
npm install --include=dev
npm run dev
```

Open http://localhost:5173. To test:

1. Install the [Freighter](https://www.freighter.app/) extension and switch it to **Testnet**.
2. Sign in. A new account can be funded with test XLM by Friendbot from inside the app.
3. Create an invoice, open its checkout and pay it from a second Freighter account.
4. The invoice turns **Paid** on the dashboard within seconds.

End-to-end test against live testnet: `cd backend && npm run e2e`

## Configuration (optional)

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | API port |
| `PUBLIC_APP_URL` | `http://localhost:5173` | Base for checkout and payment-link URLs |
| `HORIZON_URL` | testnet Horizon | Horizon endpoint |
| `SESSION_SECRET` | generated | Session cookie signing key |
| `SEP10_SIGNING_SEED` | generated | SEP-10 challenge signing key (auth only, never funded) |
| `DATA_DIR` / `DB_PATH` | `backend/data` | SQLite database location |

If no secrets are provided, they are generated on first run and stored in `backend/data/` (git-ignored).

> Testnet only. Test XLM has no monetary value.
