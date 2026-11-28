import crypto from "node:crypto";

export class HttpError extends Error {
  constructor(status, code, message, extra = undefined) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const bad = (code, message, extra) => new HttpError(400, code, message, extra);
export const notFound = (what = "resource") => new HttpError(404, "not_found", `No such ${what}`);
export const conflict = (code, message) => new HttpError(409, code, message);

export const nowIso = () => new Date().toISOString();

// ---- identifiers -----------------------------------------------------------

const B62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
export function randomString(length) {
  let out = "";
  while (out.length < length) {
    for (const byte of crypto.randomBytes(length * 2)) {
      // 248 = 62 * 4: reject the tail so every character is equally likely.
      if (byte < 248 && out.length < length) out += B62[byte % 62];
    }
  }
  return out;
}

export const newId = (prefix, length = 14) => `${prefix}_${randomString(length)}`;

// Memo codes are typed by hand on some wallets, so the alphabet drops the
// characters people confuse (0/O, 1/I/L), leaving 31 symbols.
const MEMO_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function memoCode() {
  let s = "";
  while (s.length < 8) {
    for (const byte of crypto.randomBytes(16)) {
      // 248 = 31 * 8: reject the tail so every symbol is equally likely.
      if (byte < 248 && s.length < 8) s += MEMO_ALPHABET[byte % 31];
    }
  }
  return `ST-${s}`;
}

export const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");
export const hmacHex = (secret, s) => crypto.createHmac("sha256", secret).update(s).digest("hex");

export function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

// ---- amounts ---------------------------------------------------------------
// Every Stellar amount has exactly 7 decimal places. Money is held as integer
// stroops (BigInt in code, INTEGER in SQLite) and only becomes a decimal string
// at the API edge, so no float ever touches a balance.

export const STROOPS = 10_000_000n;

export function toStroops(input, field = "amount") {
  const s = String(input ?? "").trim();
  if (!/^\d{1,12}(\.\d{1,7})?$/.test(s)) {
    throw bad("invalid_amount", `${field} must be a positive number with at most 7 decimal places`);
  }
  const [whole, frac = ""] = s.split(".");
  const stroops = BigInt(whole) * STROOPS + BigInt((frac + "0000000").slice(0, 7));
  if (stroops <= 0n) throw bad("invalid_amount", `${field} must be greater than zero`);
  return stroops;
}

export function fromStroops(value) {
  const n = BigInt(value);
  const neg = n < 0n;
  const abs = neg ? -n : n;
  const whole = abs / STROOPS;
  const frac = (abs % STROOPS).toString().padStart(7, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}${frac ? "." + frac : ""}`;
}

// Horizon returns amounts as "12.3400000".
export const horizonToStroops = (s) => toStroopsLoose(s);
function toStroopsLoose(s) {
  const [whole, frac = ""] = String(s).split(".");
  return BigInt(whole) * STROOPS + BigInt((frac + "0000000").slice(0, 7));
}

export function memoFits(memo) {
  return Buffer.byteLength(memo, "utf8") <= 28;
}

// Express 4 does not catch rejected promises; this forwards them to the error handler.
export const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}
