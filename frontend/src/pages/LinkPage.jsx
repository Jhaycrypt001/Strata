import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api, useApi } from "../lib/api.js";
import { xlm } from "../lib/format.js";
import { BRAND } from "../lib/brand.js";
import { Spinner } from "../components/ui.jsx";
import { CheckoutMessage, CheckoutShell, Icon, merchantLabel } from "../components/checkout/Shell.jsx";
import Notice from "../components/checkout/Notice.jsx";

const AMOUNT_RE = /^\d{1,12}(\.\d{1,7})?$/;
const MAX_XLM = 100_000_000;

// Same rules the API applies: up to 7 decimals (one stroop), above zero, at most 100M XLM.
function amountProblem(raw) {
  const v = raw.trim();
  if (!v) return "Enter an amount to pay.";
  if (/^\d*\.\d{8,}$/.test(v)) return "XLM has at most 7 decimal places.";
  if (!AMOUNT_RE.test(v)) return "Enter a number, like 25 or 12.5.";
  if (Number(v) <= 0) return "Enter an amount above zero.";
  if (Number(v) > MAX_XLM) return "The most one payment can be is 100,000,000 XLM.";
  return null;
}

export default function LinkPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { data: link, error, loading, reload } = useApi(`/public/links/${slug}`);
  const [amount, setAmount] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (link) document.title = `${link.title} · ${merchantLabel(link.merchant)} · ${BRAND}`;
  }, [link]);

  if (loading && !link) {
    return (
      <div className="grid min-h-screen place-items-center bg-white text-mute">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }
  if (!link) {
    if (error?.status === 404) {
      return (
        <CheckoutMessage
          icon={Icon.search}
          title="Payment link not found"
          body="This link doesn't match any payment page. Check the address, or ask the merchant for a new link."
        />
      );
    }
    return (
      <CheckoutMessage
        icon={Icon.offline}
        title="This page is unavailable"
        body={error?.message ?? "Something went wrong loading this payment link."}
        action={
          <button type="button" className="btn btn-outline rounded-lg" onClick={reload}>
            Try again
          </button>
        }
      />
    );
  }

  const fixed = link.amount != null;
  const inactive = !link.active || gone;
  const problem = fixed ? null : amountProblem(amount);
  const shown = fixed ? link.amount : !problem ? amount.trim() : null;

  async function go(e) {
    e.preventDefault();
    setTouched(true);
    setErr(null);
    if (problem) return;
    setBusy(true);
    try {
      const r = await api.post(`/public/links/${slug}/checkout`, fixed ? {} : { amount: amount.trim() });
      navigate(`/pay/${r.token}`);
    } catch (e2) {
      if (e2.status === 410 || e2.code === "link_inactive") setGone(true);
      else setErr(e2);
      setBusy(false);
    }
  }

  const summary = (
    <div>
      <p className="text-[15px] font-medium text-slate">{link.title}</p>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
        <span className={`text-[40px] font-semibold leading-[1.1] tracking-[-0.03em] tabular ${shown ? "text-ink" : "text-[#c3cad5]"}`}>
          {shown ? xlm(shown) : "0.00"}
        </span>
        <span className="text-[18px] font-semibold text-slate">XLM</span>
      </p>
      {!fixed && <p className="mt-1 text-[13.5px] text-slate">You choose the amount</p>}
      {link.description && <p className="mt-6 whitespace-pre-line text-[14.5px] leading-6 text-ink">{link.description}</p>}
      <dl className="mt-8 space-y-2.5 border-t border-line pt-4 text-[13.5px]">
        <div className="flex items-center justify-between gap-4">
          <dt className="text-slate">Paid to</dt>
          <dd className="truncate text-ink" title={link.merchant.address}>
            {merchantLabel(link.merchant)}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="text-slate">Network</dt>
          <dd className="text-ink">Stellar testnet · XLM</dd>
        </div>
      </dl>
    </div>
  );

  return (
    <CheckoutShell merchant={link.merchant} summary={summary}>
      {inactive ? (
        <div className="flex flex-col items-center py-6 text-center">
          <div className="grid h-14 w-14 place-items-center rounded-full bg-mist text-slate">{Icon.ban}</div>
          <h2 className="mt-5 text-[22px] font-semibold tracking-[-0.01em] text-ink">This link is no longer accepting payments</h2>
          <p className="mx-auto mt-2 max-w-[340px] text-[14.5px] leading-6 text-slate">
            {merchantLabel(link.merchant)} turned it off. Ask them for a new link or an invoice if you still want to pay.
          </p>
        </div>
      ) : (
        <form onSubmit={go} noValidate>
          <h2 className="text-[15px] font-semibold text-ink">{fixed ? "Your payment" : "How much would you like to pay?"}</h2>
          {fixed ? (
            <div className="mt-3 flex items-center justify-between rounded-lg border border-line px-3.5 py-3.5">
              <span className="text-[14px] text-slate">Amount</span>
              <span className="text-[15px] font-semibold text-ink tabular">{xlm(link.amount)} XLM</span>
            </div>
          ) : (
            <div className="mt-3">
              <label htmlFor="amount" className="label">
                Amount
              </label>
              <div className="relative">
                <input
                  id="amount"
                  inputMode="decimal"
                  autoComplete="off"
                  autoFocus
                  placeholder="0.00"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(",", "."))}
                  onBlur={() => amount && setTouched(true)}
                  aria-invalid={touched && !!problem}
                  aria-describedby="amount-help"
                  className={`field h-12 pr-14 text-[18px] font-semibold tabular ${touched && problem ? "border-bad!" : ""}`}
                />
                <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-[14px] font-semibold text-mute">XLM</span>
              </div>
              <p id="amount-help" className={`mt-2 text-[12.5px] ${touched && problem ? "text-bad" : "text-mute"}`}>
                {touched && problem ? problem : "Up to 7 decimal places."}
              </p>
            </div>
          )}

          {err && (
            <Notice tone="bad" className="mt-4">
              {err.message}
            </Notice>
          )}

          <button type="submit" disabled={busy} className="btn btn-primary mt-5 h-12 w-full rounded-lg text-[15.5px]">
            {busy ? (
              <>
                <Spinner className="h-4 w-4" /> Opening checkout…
              </>
            ) : (
              <>
                Continue to payment <span className="arrow">→</span>
              </>
            )}
          </button>
          <p className="mt-3 text-center text-[12.5px] leading-5 text-mute">
            Next you'll pay with Freighter, a QR code, or a manual transfer. The invoice stays open for 60 minutes.
          </p>
        </form>
      )}
    </CheckoutShell>
  );
}
