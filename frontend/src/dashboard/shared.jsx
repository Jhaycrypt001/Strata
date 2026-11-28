import { useState } from "react";
import { api } from "../lib/api.js";
import { signXdr } from "../lib/wallet.js";
import { xlm, short } from "../lib/format.js";
import { ErrorNote, Modal, Spinner, TxLink, Address } from "../components/ui.jsx";
import { useMerchant } from "./context.js";

export function PageHeader({ title, sub, actions, children }) {
  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-bold tracking-[-0.02em] text-ink">{title}</h1>
          {sub && <p className="mt-1 max-w-2xl text-[14px] leading-5 text-slate">{sub}</p>}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

// Stripe-style filter pills with counts.
export function Tabs({ value, onChange, items }) {
  return (
    <div className="mt-5 flex flex-wrap gap-2">
      {items.map((t) => {
        const on = value === t.value;
        return (
          <button
            key={t.value}
            onClick={() => onChange(t.value)}
            className={`min-w-[112px] rounded-lg border px-3 py-2 text-left transition-colors ${
              on ? "border-brand bg-[#f5f8ff] shadow-[0_0_0_1px_var(--color-brand)]" : "border-line bg-white hover:border-[#c9d1dc]"
            }`}
          >
            <div className={`text-[12.5px] font-semibold ${on ? "text-brand-deep" : "text-slate"}`}>{t.label}</div>
            {t.count !== undefined && <div className="tabular mt-0.5 text-[17px] font-semibold text-ink">{t.count}</div>}
          </button>
        );
      })}
    </div>
  );
}

export function Table({ head, children, empty }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-[13.5px]">
        <thead>
          <tr className="border-b border-line">
            {head.map((h, i) => (
              <th
                key={i}
                className={`whitespace-nowrap px-3 py-2 text-left text-[11.5px] font-semibold uppercase tracking-[0.05em] text-mute first:pl-0 ${h.right ? "text-right" : ""}`}
              >
                {h.label ?? h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      {empty}
    </div>
  );
}

export function Row({ onClick, children }) {
  return (
    <tr onClick={onClick} className={`border-b border-[#eef1f5] ${onClick ? "cursor-pointer hover:bg-[#f7f9fc]" : ""}`}>
      {children}
    </tr>
  );
}

export function Cell({ children, right, mono, muted, className = "" }) {
  return (
    <td
      className={`whitespace-nowrap px-3 py-2.5 first:pl-0 ${right ? "text-right" : ""} ${mono ? "font-mono text-[12.5px]" : ""} ${muted ? "text-slate" : "text-ink"} ${className}`}
    >
      {children}
    </td>
  );
}

export function Amount({ value, strong = true }) {
  return (
    <span className={`tabular ${strong ? "font-semibold" : ""}`}>
      {xlm(value)} <span className="font-normal text-mute">XLM</span>
    </span>
  );
}

export function Section({ title, actions, children, className = "" }) {
  return (
    <section className={`mt-9 ${className}`}>
      <div className="mb-3 flex items-center justify-between border-b border-line pb-2.5">
        <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Pager({ offset, limit, hasMore, onChange, shown }) {
  if (offset === 0 && !hasMore) return null;
  return (
    <div className="mt-3 flex items-center justify-between text-[13px] text-slate">
      <span>
        {shown ? `${offset + 1}–${offset + shown}` : "0"} {hasMore ? "" : "· end"}
      </span>
      <div className="flex gap-2">
        <button className="btn btn-outline btn-sm" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>
          Previous
        </button>
        <button className="btn btn-outline btn-sm" disabled={!hasMore} onClick={() => onChange(offset + limit)}>
          Next
        </button>
      </div>
    </div>
  );
}

// Money out always runs the same three steps: Strata prepares the exact
// transaction, the merchant's Freighter signs it, Strata checks and relays it.
export function useTransfer() {
  const { merchant, reloadBalance } = useMerchant();
  const [step, setStep] = useState(null); // preparing | signing | submitting | done
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  async function run(body) {
    setError(null);
    setResult(null);
    try {
      setStep("preparing");
      const prepared = await api.post("/transfers", body);
      setStep("signing");
      const signed = await signXdr(prepared.xdr, merchant.address);
      setStep("submitting");
      const done = await api.post(`/transfers/${prepared.id}/submit`, { signed_xdr: signed });
      setResult(done);
      setStep("done");
      reloadBalance();
      return done;
    } catch (e) {
      setError(e);
      setStep(null);
      return null;
    }
  }
  const reset = () => {
    setStep(null);
    setError(null);
    setResult(null);
  };
  return { run, step, error, result, reset, busy: step && step !== "done" };
}

export const STEP_LABEL = {
  preparing: "Preparing transaction…",
  signing: "Approve in Freighter…",
  submitting: "Submitting to Stellar…",
};

export function StepButton({ step, idle, onClick, disabled, className = "btn btn-primary" }) {
  const busy = step && step !== "done";
  return (
    <button className={className} onClick={onClick} disabled={disabled || busy}>
      {busy && <Spinner className="h-3.5 w-3.5" />}
      {busy ? STEP_LABEL[step] : idle}
    </button>
  );
}

// Refund a payment back to whoever sent it. Used from invoices, payments and
// the recovery queue.
export function RefundModal({ payment, onClose, onDone }) {
  const t = useTransfer();
  const [partial, setPartial] = useState(false);
  const [amount, setAmount] = useState("");
  if (!payment) return null;
  const submit = async () => {
    const body = { kind: "refund", payment_id: payment.id };
    if (partial && amount) body.amount = amount;
    const done = await t.run(body);
    if (done) onDone?.(done);
  };
  return (
    <Modal
      open
      onClose={t.busy ? undefined : onClose}
      title={t.step === "done" ? "Refund sent" : "Refund payment"}
      footer={
        t.step === "done" ? (
          <button className="btn btn-primary btn-sm" onClick={onClose}>Done</button>
        ) : (
          <>
            <button className="btn btn-outline btn-sm" onClick={onClose} disabled={t.busy}>Cancel</button>
            <StepButton step={t.step} idle="Refund with Freighter" onClick={submit} className="btn btn-primary btn-sm" />
          </>
        )
      }
    >
      {t.step === "done" ? (
        <div className="space-y-3 text-[14px]">
          <p>
            <b className="tabular">{xlm(t.result.total)} XLM</b> went back to <Address value={payment.from} />.
          </p>
          <p className="flex items-center gap-2 text-slate">Transaction <TxLink hash={t.result.tx_hash} /></p>
        </div>
      ) : (
        <div className="space-y-4">
          <dl className="grid grid-cols-[120px_1fr] gap-y-2 text-[13.5px]">
            <dt className="text-slate">Original payment</dt>
            <dd className="tabular font-semibold">{xlm(payment.amount)} XLM</dd>
            <dt className="text-slate">Refund to</dt>
            <dd><Address value={payment.from} n={6} /></dd>
            <dt className="text-slate">From</dt>
            <dd className="text-slate">Your account, signed in Freighter</dd>
          </dl>
          <label className="flex items-center gap-2 text-[13.5px]">
            <input type="checkbox" checked={partial} onChange={(e) => setPartial(e.target.checked)} className="accent-[var(--color-brand)]" />
            Refund part of it
          </label>
          {partial && (
            <div>
              <label className="label" htmlFor="refund-amount">Amount (XLM)</label>
              <input id="refund-amount" className="field tabular" inputMode="decimal" placeholder={xlm(payment.amount, { min: 0 })} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
          )}
          <p className="text-[12.5px] leading-5 text-slate">
            A refund is a normal Stellar payment from your account to {short(payment.from)}. Fee: at most 0.001 XLM.
          </p>
          <ErrorNote error={t.error} />
        </div>
      )}
    </Modal>
  );
}
