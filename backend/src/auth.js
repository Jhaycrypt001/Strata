// Merchants sign in with their Stellar wallet (SEP-10). There are no
// passwords: the server hands out a challenge transaction, the wallet signs
// it, and a valid signature from the account's key proves ownership.
// Servers and scripts use API keys (Authorization: Bearer sk_test_...).

import { Keypair, WebAuth } from "@stellar/stellar-sdk";
import { SECRETS, HOME_DOMAIN, NETWORK_PASSPHRASE, SECURE_COOKIES } from "./config.js";
import { one, run, tx } from "./db.js";
import {
  HttpError, bad, newId, nowIso, randomString, sha256, hmacHex, safeEqual,
} from "./util.js";
import { isAddress, latestPagingToken } from "./stellar.js";

// Read lazily: the secrets are injected by the runtime after modules load.
let keypair = null;
function serverKeypair() {
  if (!keypair || keypair.secret() !== SECRETS.sep10Seed) keypair = Keypair.fromSecret(SECRETS.sep10Seed);
  return keypair;
}
export const sep10ServerAccount = () => serverKeypair().publicKey();

const SESSION_COOKIE = "strata_session";
const SESSION_DAYS = 7;
const CHALLENGE_SECONDS = 300;

export function buildChallenge(account) {
  if (!isAddress(account)) throw bad("invalid_address", "Not a valid Stellar address (G…)");
  const transaction = WebAuth.buildChallengeTx(
    serverKeypair(), account, HOME_DOMAIN, CHALLENGE_SECONDS, NETWORK_PASSPHRASE, HOME_DOMAIN,
  );
  return { transaction, network_passphrase: NETWORK_PASSPHRASE, server_account: sep10ServerAccount() };
}

export function verifyChallenge(signedXdr) {
  let parsed;
  try {
    parsed = WebAuth.readChallengeTx(signedXdr, sep10ServerAccount(), NETWORK_PASSPHRASE, HOME_DOMAIN, HOME_DOMAIN);
    WebAuth.verifyChallengeTxSigners(
      signedXdr, sep10ServerAccount(), NETWORK_PASSPHRASE, [parsed.clientAccountID], HOME_DOMAIN, HOME_DOMAIN,
    );
  } catch (err) {
    throw new HttpError(401, "invalid_challenge", `Sign-in challenge rejected: ${err.message}`);
  }
  // Each challenge works once.
  const hash = parsed.tx.hash().toString("hex");
  const expiresAt = new Date(Number(parsed.tx.timeBounds.maxTime) * 1000).toISOString();
  try {
    run(`INSERT INTO used_challenges (hash, expires_at) VALUES (?, ?)`, hash, expiresAt);
  } catch {
    throw new HttpError(401, "challenge_reused", "This sign-in challenge was already used. Start again.");
  }
  run(`DELETE FROM used_challenges WHERE expires_at < ?`, nowIso());
  return parsed.clientAccountID;
}

export async function findOrCreateMerchant(address) {
  const existing = one(`SELECT * FROM merchants WHERE address = ?`, address);
  if (existing) return existing;
  // Start the payment cursor at the account's newest operation so its past
  // history is not imported as unmatched payments.
  const cursor = await latestPagingToken(address).catch(() => "");
  return tx(() => {
    const again = one(`SELECT * FROM merchants WHERE address = ?`, address);
    if (again) return again;
    const id = newId("mch");
    run(
      `INSERT INTO merchants (id, address, name, webhook_secret, cursor, created_at) VALUES (?, ?, '', ?, ?, ?)`,
      id, address, `whsec_${randomString(32)}`, cursor, nowIso(),
    );
    return one(`SELECT * FROM merchants WHERE id = ?`, id);
  });
}

// ---- session cookie ----------------------------------------------------------------
// value = base64url(JSON{m, exp}) + "." + HMAC — stateless and tamper-evident.

export function issueSession(res, merchant) {
  const payload = Buffer.from(
    JSON.stringify({ m: merchant.id, exp: Date.now() + SESSION_DAYS * 86400_000 }),
  ).toString("base64url");
  const value = `${payload}.${hmacHex(SECRETS.sessionSecret, payload)}`;
  res.cookie(SESSION_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: SECURE_COOKIES,
    path: "/",
    maxAge: SESSION_DAYS * 86400_000,
  });
}

export function clearSession(res) {
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

function merchantFromCookie(req) {
  const raw = readCookie(req, SESSION_COOKIE);
  if (!raw) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig || !safeEqual(sig, hmacHex(SECRETS.sessionSecret, payload))) return null;
  try {
    const { m, exp } = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (!m || Date.now() > exp) return null;
    return one(`SELECT * FROM merchants WHERE id = ?`, m);
  } catch {
    return null;
  }
}

function merchantFromApiKey(req) {
  const auth = req.headers.authorization || "";
  const m = /^Bearer\s+(sk_test_[A-Za-z0-9]+)$/.exec(auth.trim());
  if (!m) return { tried: auth.length > 0, merchant: null };
  const key = one(`SELECT * FROM api_keys WHERE hash = ? AND revoked_at IS NULL`, sha256(m[1]));
  if (!key) return { tried: true, merchant: null };
  run(`UPDATE api_keys SET last_used_at = ? WHERE id = ?`, nowIso(), key.id);
  return { tried: true, merchant: one(`SELECT * FROM merchants WHERE id = ?`, key.merchant_id) };
}

export function requireMerchant(req, res, next) {
  const viaKey = merchantFromApiKey(req);
  if (viaKey.tried) {
    if (!viaKey.merchant) return next(new HttpError(401, "invalid_api_key", "API key is missing, malformed, or revoked"));
    req.merchant = viaKey.merchant;
    req.authVia = "api_key";
    return next();
  }
  const merchant = merchantFromCookie(req);
  if (!merchant) return next(new HttpError(401, "unauthenticated", "Sign in with your Stellar wallet, or send an API key"));
  req.merchant = merchant;
  req.authVia = "session";
  next();
}

// Dashboard-only actions (managing keys, changing the webhook) need the wallet
// session, not just an API key, so a leaked key cannot mint more keys.
export function requireSession(req, res, next) {
  if (req.authVia !== "session") {
    return next(new HttpError(403, "session_required", "This action needs a signed-in dashboard session"));
  }
  next();
}

// ---- API keys ----------------------------------------------------------------------

export function createApiKey(merchantId, label) {
  const active = one(`SELECT COUNT(*) AS n FROM api_keys WHERE merchant_id = ? AND revoked_at IS NULL`, merchantId).n;
  if (active >= 10) throw new HttpError(409, "too_many_keys", "You have 10 active keys. Revoke one first.");
  const secret = `sk_test_${randomString(32)}`;
  const id = newId("key");
  run(
    `INSERT INTO api_keys (id, merchant_id, label, prefix, hash, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    id, merchantId, String(label || "").slice(0, 60), secret.slice(0, 12), sha256(secret), nowIso(),
  );
  return { ...serializeKey(one(`SELECT * FROM api_keys WHERE id = ?`, id)), secret };
}

export const serializeKey = (k) => ({
  id: k.id,
  label: k.label,
  prefix: k.prefix,
  created_at: k.created_at,
  last_used_at: k.last_used_at,
  revoked_at: k.revoked_at,
});
