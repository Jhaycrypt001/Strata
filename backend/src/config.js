import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { Keypair, Networks } from "@stellar/stellar-sdk";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "..");
export const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

export const BRAND = "Strata";
export const PORT = Number(process.env.PORT || 4000);
export const HORIZON_URL = (process.env.HORIZON_URL || "https://horizon-testnet.stellar.org").replace(/\/$/, "");
export const FRIENDBOT_URL = "https://friendbot.stellar.org";
export const NETWORK_PASSPHRASE = Networks.TESTNET;
export const NETWORK_NAME = "testnet";

// Where buyers and merchants reach the web app. Used for checkout URLs and as
// the SEP-10 home domain, so a challenge signed for one deployment cannot be
// replayed against another.
export const PUBLIC_APP_URL = (process.env.PUBLIC_APP_URL || "http://localhost:5173").replace(/\/$/, "");
export const HOME_DOMAIN = process.env.HOME_DOMAIN || new URL(PUBLIC_APP_URL).host;
export const SECURE_COOKIES = PUBLIC_APP_URL.startsWith("https://");

// Two server secrets, created on first boot and kept in data/secrets.json:
//  - sessionSecret signs the session cookie (HMAC).
//  - sep10Seed signs SEP-10 sign-in challenges. It is an auth key only: it is
//    never funded, never holds money, and never needs to exist on-chain.
// Either can be supplied through the environment instead.
function loadSecrets() {
  const file = path.join(DATA_DIR, "secrets.json");
  let stored = {};
  try {
    stored = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    stored = {};
  }
  let changed = false;
  if (!stored.sessionSecret) {
    stored.sessionSecret = crypto.randomBytes(32).toString("hex");
    changed = true;
  }
  if (!stored.sep10Seed) {
    stored.sep10Seed = Keypair.random().secret();
    changed = true;
  }
  if (changed) fs.writeFileSync(file, JSON.stringify(stored, null, 2), { mode: 0o600 });
  return {
    sessionSecret: process.env.SESSION_SECRET || stored.sessionSecret,
    sep10Seed: process.env.SEP10_SIGNING_SEED || stored.sep10Seed,
  };
}

export const SECRETS = loadSecrets();

export const LIMITS = {
  invoiceMinutesDefault: 60,
  invoiceMinutesMin: 5,
  invoiceMinutesMax: 60 * 24 * 7,
  maxAmountStroops: 100_000_000n * 10_000_000n, // 100M XLM
  maxSplitRecipients: 10,
  maxActiveApiKeys: 10,
  memoBytes: 28,
};
