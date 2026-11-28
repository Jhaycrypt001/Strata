// Runtime-neutral configuration. Nothing here touches the filesystem, so the
// same modules run under Node (src/server.js) and on Cloudflare (src/worker.js).
import { Networks } from "@stellar/stellar-sdk";

const env = (typeof process !== "undefined" && process.env) || {};

export const BRAND = "Strata";
export const PORT = Number(env.PORT || 4000);
export const HORIZON_URL = (env.HORIZON_URL || "https://horizon-testnet.stellar.org").replace(/\/$/, "");
export const FRIENDBOT_URL = "https://friendbot.stellar.org";
export const NETWORK_PASSPHRASE = Networks.TESTNET;
export const NETWORK_NAME = "testnet";

// Where buyers and merchants reach the web app. Used for checkout URLs and as
// the SEP-10 home domain, so a challenge signed for one deployment cannot be
// replayed against another.
export const PUBLIC_APP_URL = (env.PUBLIC_APP_URL || "http://localhost:5173").replace(/\/$/, "");
export const HOME_DOMAIN = env.HOME_DOMAIN || new URL(PUBLIC_APP_URL).host;
export const SECURE_COOKIES = PUBLIC_APP_URL.startsWith("https://");

// Two server secrets, created on first boot by the runtime that hosts the API
// (a file under data/ on Node, the Durable Object's own storage on Cloudflare):
//  - sessionSecret signs the session cookie (HMAC).
//  - sep10Seed signs SEP-10 sign-in challenges. It is an auth key only: it is
//    never funded, never holds money, and never needs to exist on-chain.
// Either can be supplied through the environment instead.
export const SECRETS = { sessionSecret: null, sep10Seed: null };

export function setSecrets(stored) {
  SECRETS.sessionSecret = env.SESSION_SECRET || stored.sessionSecret;
  SECRETS.sep10Seed = env.SEP10_SIGNING_SEED || stored.sep10Seed;
}

export const LIMITS = {
  invoiceMinutesDefault: 60,
  invoiceMinutesMin: 5,
  invoiceMinutesMax: 60 * 24 * 7,
  maxAmountStroops: 100_000_000n * 10_000_000n, // 100M XLM
  maxSplitRecipients: 10,
  maxActiveApiKeys: 10,
  memoBytes: 28,
};
