import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { api, useApi, useEventStream } from "../lib/api.js";
import { countdown, INVOICE_STATUS, xlm } from "../lib/format.js";
import { BRAND } from "../lib/brand.js";
import { Badge, Spinner } from "../components/ui.jsx";
import { CheckoutMessage, CheckoutShell, Icon, merchantLabel } from "../components/checkout/Shell.jsx";
import FreighterPay from "../components/checkout/FreighterPay.jsx";
import { ManualPay, QrPay } from "../components/checkout/OtherMethods.jsx";
import { ClosedState, PaidState } from "../components/checkout/Outcome.jsx";
import Notice from "../components/checkout/Notice.jsx";

const OPEN = ["PENDING", "PARTIAL"];
const METHODS = [
  { id: "freighter", label: "Freighter", icon: Icon.wallet },
  { id: "qr", label: "Scan QR", icon: Icon.qr },
  { id: "manual", label: "Send manually", icon: Icon.manual },
];

function useNow(active) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export default function Checkout() {
  const { token } = useParams();
  const [params, setParams] = useSearchParams();
  const { data: inv, error, loading, reload, setData } = useApi(`/public/invoices/${token}`);

  // Any change to this invoice arrives on its stream: the first event is a full
  // snapshot, later ones are lifecycle events, after which we re-read the invoice.
  useEventStream(`/v1/public/invoices/${token}/events`, (type, evt) => {
    if (type === "snapshot" && evt?.data?.token) setData(() => evt.data);
    else reload();
  });

  const open = !!inv && OPEN.includes(inv.status);
  const now = useNow(open);
  const timeUp = open && Date.parse(inv.expires_at) <= now;

  // When the clock runs out, keep re-reading until the server closes the
  // invoice (or a payment sent just before the deadline is credited).
  useEffect(() => {
    if (!timeUp) return;
    reload();
    const t = setInterval(reload, 4000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp]);

  useEffect(() => {
    if (inv) document.title = `Pay ${merchantLabel(inv.merchant)} · ${BRAND}`;
  }, [inv]);

  if (loading && !inv) {
    return (
      <div className="grid min-h-screen place-items-center bg-white text-mute">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }
  if (!inv) {
    if (error?.status === 404) {
      return (
        <CheckoutMessage
          icon={Icon.search}
          title="Invoice not found"
          body="This checkout link doesn't match any invoice. Check the link, or ask the merchant to send it again."
        />
      );
    }
    return (
      <CheckoutMessage
        icon={Icon.offline}
        title="Checkout is unavailable"
        body={error?.message ?? "Something went wrong loading this invoice."}
        action={
          <button type="button" className="btn btn-outline rounded-lg" onClick={reload}>
            Try again
          </button>
        }
      />
    );
  }

  const method = METHODS.some((m) => m.id === params.get("method")) ? params.get("method") : "freighter";
  const setMethod = (id) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (id === "freighter") next.delete("method");
        else next.set("method", id);
        return next;
      },
      { replace: true },
    );

  const paid = inv.status === "PAID" || inv.status === "OVERPAID";
  const payable = open && !timeUp;

  return (
    <CheckoutShell merchant={inv.merchant} summary={<Summary inv={inv} now={now} payable={payable} timeUp={timeUp} />}>
      {paid ? (
        <PaidState inv={inv} />
      ) : !payable ? (
        <ClosedState inv={timeUp ? { ...inv, status: inv.status === "PARTIAL" ? "UNDERPAID" : "EXPIRED" } : inv} checking={timeUp} />
      ) : (
        <PayPanel inv={inv} token={token} method={method} setMethod={setMethod} onInvoice={(next) => setData(() => next)} reload={reload} />
      )}
    </CheckoutShell>
  );
}

function Summary({ inv, now, payable, timeUp }) {
  const who = merchantLabel(inv.merchant);
  const paid = inv.status === "PAID" || inv.status === "OVERPAID";
  const partial = inv.status === "PARTIAL";
  const leftSec = Math.floor((Date.parse(inv.expires_at) - now) / 1000);
  const shownStatus = timeUp ? (partial ? "UNDERPAID" : "EXPIRED") : inv.status;
  const pct = Math.min(100, (Number(inv.amount_received) / Number(inv.amount)) * 100);

  return (
    <div>
      <p className="text-[15px] font-medium text-slate">{paid ? `Paid to ${who}` : `Pay ${who}`}</p>
      <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
        <span className="text-[40px] font-semibold leading-[1.1] tracking-[-0.03em] text-ink tabular">
          {xlm(payable ? inv.amount_due : paid ? inv.amount_received : inv.amount)}
        </span>
        <span className="text-[18px] font-semibold text-slate">XLM</span>
      </p>
      {payable && partial && <p className="mt-1 text-[13.5px] text-slate">left to pay of {xlm(inv.amount)} XLM</p>}

      {partial && payable && (
        <div className="mt-5">
          <div className="h-1.5 overflow-hidden rounded-full bg-[#eef1f5]">
            <div className="h-full rounded-full bg-[linear-gradient(90deg,#00c2a8,#1f5eff)]" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-2 flex justify-between text-[12.5px] text-slate tabular">
            <span>
              <span className="font-semibold text-ink">{xlm(inv.amount_received)}</span> received
            </span>
            <span>
              <span className="font-semibold text-ink">{xlm(inv.amount_due)}</span> remaining
            </span>
          </div>
        </div>
      )}

      <div className="mt-8 border-t border-line">
        <div className="flex items-start justify-between gap-4 py-4">
          <div className="min-w-0">
            <p className="text-[14px] font-medium leading-5 text-ink">{inv.description || `Invoice ${inv.number}`}</p>
            <p className="mt-0.5 font-mono text-[12px] text-mute">{inv.number}</p>
          </div>
          <p className="shrink-0 text-[14px] font-medium text-ink tabular">{xlm(inv.amount)} XLM</p>
        </div>
        <dl className="space-y-2.5 border-t border-line py-4 text-[13.5px]">
          {Number(inv.amount_received) > 0 && (
            <Row k="Received">
              <span className="tabular">{xlm(inv.amount_received)} XLM</span>
            </Row>
          )}
          <Row k="Status">
            <Badge meta={INVOICE_STATUS[shownStatus]} />
          </Row>
          {payable && (
            <Row k="Expires in">
              <span className={`font-medium tabular ${leftSec < 300 ? "text-warn" : "text-ink"}`}>{countdown(inv.expires_at, now)}</span>
            </Row>
          )}
        </dl>
        <div className="flex items-center justify-between border-t border-line pt-4 text-[14.5px] font-semibold text-ink">
          <span>{payable ? "Amount due" : paid ? "Total paid" : "Total"}</span>
          <span className="tabular">{xlm(payable ? inv.amount_due : paid ? inv.amount_received : inv.amount)} XLM</span>
        </div>
      </div>
    </div>
  );
}

function Row({ k, children }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-slate">{k}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  );
}

function PayPanel({ inv, token, method, setMethod, onInvoice, reload }) {
  const [checking, setChecking] = useState(false);
  const [checkNote, setCheckNote] = useState(null);

  async function alreadyPaid() {
    setChecking(true);
    setCheckNote(null);
    try {
      const next = await api.post(`/public/invoices/${token}/refresh`);
      onInvoice(next);
      if (OPEN.includes(next.status) && next.amount_received === inv.amount_received) {
        setCheckNote({
          tone: "info",
          text: `No payment with memo ${inv.memo} has reached ${merchantLabel(inv.merchant)} yet. Stellar confirms in about 5 seconds; this page updates the moment it lands.`,
        });
      }
    } catch (e) {
      setCheckNote({ tone: "bad", text: e.message });
    } finally {
      setChecking(false);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="inline-flex items-center gap-2 text-[13px] font-medium text-slate">
          <span className="co-pulse" />
          Waiting for payment
        </p>
        <p className="text-[12px] text-mute">Stellar testnet · XLM</p>
      </div>

      {inv.status === "PARTIAL" && (
        <Notice tone="info" title={`${xlm(inv.amount_received)} XLM received`} className="mt-4">
          Pay the remaining <span className="font-semibold tabular">{xlm(inv.amount_due)} XLM</span> to complete this invoice. Every method below is set to
          the remainder.
        </Notice>
      )}

      <h2 className="mt-6 text-[15px] font-semibold text-ink">Payment method</h2>
      <div role="tablist" aria-label="Payment method" className="mt-3 grid grid-cols-3 gap-2">
        {METHODS.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={method === m.id}
            aria-controls={`pm-${m.id}`}
            onClick={() => setMethod(m.id)}
            className="co-tab"
          >
            {m.icon}
            <span className="whitespace-nowrap">{m.label}</span>
          </button>
        ))}
      </div>

      <div id={`pm-${method}`} role="tabpanel" className="mt-5">
        {method === "freighter" && (
          <FreighterPay inv={inv} token={token} onInvoice={onInvoice} onReload={reload} onMethod={setMethod} />
        )}
        {method === "qr" && <QrPay inv={inv} />}
        {method === "manual" && <ManualPay inv={inv} />}
      </div>

      <div className="mt-6 border-t border-line pt-4">
        {checkNote && (
          <Notice tone={checkNote.tone} className="mb-3">
            {checkNote.text}
          </Notice>
        )}
        <button
          type="button"
          onClick={alreadyPaid}
          disabled={checking}
          className="inline-flex items-center gap-2 text-[13px] font-semibold text-brand hover:text-brand-deep disabled:opacity-60"
        >
          {checking && <Spinner className="h-3.5 w-3.5" />}
          {checking ? "Checking the ledger…" : "I've already paid"}
        </button>
      </div>
    </div>
  );
}
