// Amounts arrive from the API as exact decimal strings ("12.5", "0.0000001").
// Format them as strings so nothing is ever rounded through a float.
export function xlm(value, { min = 2, sign = false } = {}) {
  if (value === null || value === undefined || value === "") return "—";
  let s = String(value);
  const neg = s.startsWith("-");
  if (neg) s = s.slice(1);
  let [whole, frac = ""] = s.split(".");
  whole = whole.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  frac = frac.replace(/0+$/, "");
  if (frac.length < min) frac = frac.padEnd(min, "0");
  const prefix = neg ? "−" : sign ? "+" : "";
  return `${prefix}${whole}${frac ? "." + frac : ""}`;
}

// Compact for chart axes and tiles: 12,400 → 12.4K.
export function xlmCompact(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 1e6) return `${trim(n / 1e6)}M`;
  if (Math.abs(n) >= 1e3) return `${trim(n / 1e3)}K`;
  return trim(n);
}
const trim = (n) => (Math.round(n * 10) / 10).toString();

// Exact XLM arithmetic: 1 XLM = 10,000,000 stroops. Returns null for anything
// that is not a positive-or-zero amount with at most 7 decimals.
export function stroops(value) {
  const s = String(value ?? "").trim().replace(/,/g, "");
  if (!/^\d+(\.\d{1,7})?$/.test(s) && !/^\.\d{1,7}$/.test(s)) return null;
  const [w, f = ""] = s.split(".");
  return BigInt(w || "0") * 10_000_000n + BigInt(f.padEnd(7, "0"));
}
export function fromStroops(v) {
  const neg = v < 0n;
  const a = neg ? -v : v;
  const frac = String(a % 10_000_000n).padStart(7, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${a / 10_000_000n}${frac ? "." + frac : ""}`;
}

export const short = (addr, n = 4) => (addr ? `${addr.slice(0, n)}…${addr.slice(-n)}` : "");
export const shortHash = (h) => (h ? `${h.slice(0, 8)}…${h.slice(-6)}` : "");

const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
export function ago(iso) {
  if (!iso) return "";
  const s = Math.round((Date.parse(iso) - Date.now()) / 1000);
  const a = Math.abs(s);
  if (a < 45) return s <= 0 ? "just now" : "in a few seconds";
  if (a < 3600) return rtf.format(Math.round(s / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(s / 3600), "hour");
  if (a < 86400 * 30) return rtf.format(Math.round(s / 86400), "day");
  return dateOnly(iso);
}

export const dateTime = (iso) =>
  iso ? new Date(iso).toLocaleString("en", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
export const dateOnly = (iso) =>
  iso ? new Date(iso).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" }) : "—";

export function countdown(iso, now = Date.now()) {
  const s = Math.max(0, Math.floor((Date.parse(iso) - now) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}

// Invoice and payment states → label + badge colours (Stripe-style pills).
export const INVOICE_STATUS = {
  PENDING: { label: "Open", cls: "bg-[#eef3ff] text-brand-deep" },
  PARTIAL: { label: "Partially paid", cls: "bg-[#fff6e5] text-warn" },
  PAID: { label: "Paid", cls: "bg-[#e7f7ef] text-ok" },
  OVERPAID: { label: "Overpaid", cls: "bg-[#e7f7ef] text-ok" },
  UNDERPAID: { label: "Underpaid", cls: "bg-[#fff6e5] text-warn" },
  EXPIRED: { label: "Expired", cls: "bg-[#f1f3f6] text-slate" },
  CANCELLED: { label: "Cancelled", cls: "bg-[#f1f3f6] text-slate" },
};

export const PAYMENT_STATE = {
  matched: { label: "Succeeded", cls: "bg-[#e7f7ef] text-ok" },
  unmatched: { label: "Needs review", cls: "bg-[#fff6e5] text-warn" },
  dismissed: { label: "Dismissed", cls: "bg-[#f1f3f6] text-slate" },
  refunded: { label: "Refunded", cls: "bg-[#f1f3f6] text-slate" },
};

export const TRANSFER_STATUS = {
  succeeded: { label: "Sent", cls: "bg-[#e7f7ef] text-ok" },
  failed: { label: "Failed", cls: "bg-[#fdecec] text-bad" },
  submitting: { label: "Submitting", cls: "bg-[#eef3ff] text-brand-deep" },
  expired: { label: "Expired", cls: "bg-[#f1f3f6] text-slate" },
  prepared: { label: "Awaiting signature", cls: "bg-[#eef3ff] text-brand-deep" },
};

export const UNMATCHED_REASON = {
  no_memo: "Sent without a memo",
  unsupported_memo: "Memo type Strata does not read",
  unknown_memo: "Memo matches no invoice",
  wrong_asset: "Not paid in XLM",
  invoice_cancelled: "Invoice was cancelled",
  invoice_expired: "Arrived after the invoice expired",
};

export const EVENT_LABEL = {
  "invoice.created": "Invoice created",
  "invoice.partially_paid": "Partial payment received",
  "invoice.paid": "Invoice paid",
  "invoice.overpaid": "Invoice overpaid",
  "invoice.underpaid": "Closed underpaid",
  "invoice.expired": "Invoice expired",
  "invoice.cancelled": "Invoice cancelled",
  "payment.unmatched": "Payment needs review",
  "payment.attached": "Payment attached to invoice",
  "payment.dismissed": "Payment dismissed",
  "transfer.succeeded": "Transfer sent",
  "transfer.failed": "Transfer failed",
  "webhook.test": "Test webhook",
};

export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}
