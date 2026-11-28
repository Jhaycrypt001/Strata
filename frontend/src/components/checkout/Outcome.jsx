import { TxLink } from "../ui.jsx";
import { dateTime, short, xlm } from "../../lib/format.js";
import { Icon, hasName, merchantLabel } from "./Shell.jsx";
import Notice from "./Notice.jsx";

export function Payments({ payments }) {
  if (!payments?.length) return null;
  return (
    <div className="w-full text-left">
      <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-mute">
        {payments.length === 1 ? "Payment" : `${payments.length} payments`}
      </p>
      <ul className="mt-2 divide-y divide-line overflow-hidden rounded-lg border border-line">
        {payments.map((p) => (
          <li key={p.tx_hash} className="flex items-center justify-between gap-3 bg-white px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-ink tabular">{xlm(p.amount)} XLM</p>
              <p className="mt-0.5 truncate text-[12px] text-mute">
                from <span className="font-mono" title={p.from}>{short(p.from, 4)}</span> · {dateTime(p.ledger_at)}
              </p>
            </div>
            <TxLink hash={p.tx_hash} className="shrink-0" />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PaidState({ inv }) {
  const who = merchantLabel(inv.merchant);
  const over = inv.status === "OVERPAID";
  return (
    <div className="flex flex-col items-center text-center">
      <svg viewBox="0 0 64 64" className="co-check-ring h-16 w-16" aria-hidden="true">
        <circle cx="32" cy="32" r="32" fill="#e7f7ef" />
        <circle cx="32" cy="32" r="22" fill="#0e9f6e" />
        <path className="co-check-path" d="M22.5 32.5l6.5 6.5 12.5-13" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="co-rise w-full">
        <h2 className="mt-5 text-[24px] font-semibold tracking-[-0.015em] text-ink">Payment complete</h2>
        <p className="mx-auto mt-2 max-w-[340px] text-[14.5px] leading-6 text-slate">
          <span className="font-semibold text-ink tabular">{xlm(inv.amount_received)} XLM</span> landed in{" "}
          {hasName(inv.merchant) ? `${who}'s` : "the merchant's"} Stellar account
          {inv.paid_at ? ` on ${dateTime(inv.paid_at)}` : ""}.
        </p>
        {over && (
          <Notice tone="info" title={`You sent ${xlm(inv.overpaid_by)} XLM more than the invoice`} className="mt-5 text-left">
            The invoice was for {xlm(inv.amount)} XLM. Ask {who} to refund the difference; they can send it back from their dashboard.
          </Notice>
        )}
        <div className="mt-7">
          <Payments payments={inv.payments} />
        </div>
        {inv.redirect_url && (
          <a href={inv.redirect_url} className="btn btn-primary mt-6 h-12 w-full rounded-lg text-[15.5px]">
            Return to {who} <span className="arrow">→</span>
          </a>
        )}
      </div>
    </div>
  );
}

const CLOSED = {
  EXPIRED: {
    icon: Icon.clock,
    title: "This invoice has expired",
    body: (who) => `It is no longer accepting payments. Ask ${who} for a new invoice if you still want to pay.`,
  },
  CANCELLED: {
    icon: Icon.ban,
    title: "This invoice was cancelled",
    body: (who) => `${who} cancelled it, so it can't be paid. If you already sent XLM to it, ask them for a refund.`,
  },
  UNDERPAID: {
    icon: Icon.half,
    title: "This invoice closed underpaid",
    body: (who) => `It expired before the full amount arrived. Contact ${who} about the balance or a refund.`,
  },
};

export function ClosedState({ inv, checking = false }) {
  const who = merchantLabel(inv.merchant);
  // The clock ran out but the server's expiry sweep hasn't closed it yet:
  // show it as expired while a last-second payment can still be found.
  const meta = CLOSED[inv.status] ?? CLOSED.EXPIRED;
  const got = Number(inv.amount_received) > 0;
  return (
    <div className="flex flex-col items-center text-center">
      <div className="grid h-14 w-14 place-items-center rounded-full bg-mist text-slate">{meta.icon}</div>
      <h2 className="mt-5 text-[22px] font-semibold tracking-[-0.01em] text-ink">{meta.title}</h2>
      <p className="mx-auto mt-2 max-w-[340px] text-[14.5px] leading-6 text-slate">{meta.body(who)}</p>
      {got && (
        <div className="mt-6 grid w-full grid-cols-2 divide-x divide-line overflow-hidden rounded-lg border border-line text-left">
          <div className="px-3.5 py-3">
            <p className="text-[12px] text-mute">Received</p>
            <p className="mt-0.5 text-[15px] font-semibold text-ink tabular">{xlm(inv.amount_received)} XLM</p>
          </div>
          <div className="px-3.5 py-3">
            <p className="text-[12px] text-mute">Invoice total</p>
            <p className="mt-0.5 text-[15px] font-semibold text-ink tabular">{xlm(inv.amount)} XLM</p>
          </div>
        </div>
      )}
      {got && (
        <div className="mt-6 w-full">
          <Payments payments={inv.payments} />
        </div>
      )}
      {checking && (
        <p className="mt-6 inline-flex items-center gap-2 text-[12.5px] text-mute">
          <span className="co-pulse" /> Checking the ledger for any last payment…
        </p>
      )}
    </div>
  );
}
