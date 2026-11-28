import { useEffect, useMemo, useState } from "react";
import { api, useApi } from "../lib/api.js";
import { xlm, ago, dateTime, short, INVOICE_STATUS, UNMATCHED_REASON } from "../lib/format.js";
import { BRAND } from "../lib/brand.js";
import { Badge, ErrorNote, Spinner, TxLink, Address, Empty, Modal, useToast } from "../components/ui.jsx";
import { useLive } from "./context.js";
import { PageHeader, Amount, RefundModal } from "./shared.jsx";
import { Icon } from "./icons.jsx";

// Payments that reached the merchant's account but could not be tied to an
// invoice with certainty. Strata never guesses: the merchant decides.
export default function Recovery() {
  const { data, error, loading, reload } = useApi("/payments?state=unmatched&limit=200");
  const [attach, setAttach] = useState(null);
  const [refund, setRefund] = useState(null);
  const [dismiss, setDismiss] = useState(null);
  useEffect(() => {
    document.title = `Recovery · ${BRAND}`;
  }, []);
  useLive(reload, ["payment.", "invoice.", "transfer."]);

  const rows = data?.data ?? [];

  return (
    <div>
      <PageHeader
        title="Recovery"
        sub="Payments that reached your account without a memo Strata could match with certainty. The money is already yours: apply it to the right invoice, send it back, or dismiss it."
      />

      <ErrorNote error={error} className="mb-3" />
      {loading && !data && <div className="py-16 text-center text-mute"><Spinner className="mx-auto" /></div>}

      {data && rows.length === 0 && (
        <div className="rounded-xl border border-line">
          <Empty
            icon={<Icon name="check" />}
            title="Nothing to review"
            body="Every payment to your account is matched to an invoice. If a customer forgets the memo or pays a closed invoice, it lands here instead of being guessed."
          />
        </div>
      )}

      {rows.length > 0 && (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
          {rows.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-4">
              <div className="w-[150px]">
                <div className="text-[16px]"><Amount value={p.amount} /></div>
                {p.asset !== "XLM" && <div className="text-[12px] font-semibold text-warn">{p.asset.split(":")[0]}, not XLM</div>}
                <div className="mt-0.5 text-[12px] text-mute" title={dateTime(p.ledger_at)}>{ago(p.ledger_at)}</div>
              </div>
              <div className="min-w-[220px] flex-1">
                <div className="flex items-center gap-2 text-[13.5px] font-semibold text-ink">
                  <span className="h-1.5 w-1.5 rounded-full bg-gold" />
                  {UNMATCHED_REASON[p.reason] ?? "Needs review"}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-slate">
                  <span>From <Address value={p.from} /></span>
                  <span>Memo <span className="font-mono text-ink">{p.memo || "none"}</span></span>
                  <TxLink hash={p.tx_hash} />
                </div>
                {p.invoice_number && (
                  <div className="mt-1.5 text-[12.5px] text-slate">
                    Memo belongs to <span className="font-semibold text-ink">{p.invoice_number}</span>
                  </div>
                )}
              </div>
              <div className="flex gap-2">
                {p.asset === "XLM" && (
                  <button className="btn btn-primary btn-sm" onClick={() => setAttach(p)}>Apply to invoice</button>
                )}
                <button className="btn btn-outline btn-sm" onClick={() => setRefund(p)}>Refund</button>
                <button className="btn btn-ghost btn-sm text-slate" onClick={() => setDismiss(p)}>Dismiss</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <AttachModal payment={attach} onClose={() => setAttach(null)} onDone={reload} />
      <RefundModal payment={refund} onClose={() => setRefund(null)} onDone={reload} />
      <DismissModal payment={dismiss} onClose={() => setDismiss(null)} onDone={reload} />
    </div>
  );
}

function AttachModal({ payment, onClose, onDone }) {
  const toast = useToast();
  const { data } = useApi(payment ? "/invoices?status=PENDING,PARTIAL,EXPIRED,UNDERPAID,PAID,OVERPAID&limit=100" : null);
  const [choice, setChoice] = useState(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    setChoice(payment?.hint_invoice_id ?? null);
    setQ("");
    setError(null);
  }, [payment]);

  const list = useMemo(() => {
    const all = data?.data ?? [];
    const s = q.trim().toLowerCase();
    const hits = s ? all.filter((i) => [i.number, i.memo, i.description, i.reference].some((v) => v?.toLowerCase().includes(s))) : all;
    // Open invoices first: that is almost always where a stray payment belongs.
    const rank = (i) => (i.id === payment?.hint_invoice_id ? 0 : ["PENDING", "PARTIAL"].includes(i.status) ? 1 : 2);
    return [...hits].sort((a, b) => rank(a) - rank(b));
  }, [data, q, payment]);

  if (!payment) return null;
  const chosen = data?.data.find((i) => i.id === choice);

  return (
    <Modal
      open
      onClose={onClose}
      width="max-w-xl"
      title={`Apply ${xlm(payment.amount)} XLM to an invoice`}
      footer={
        <>
          <button className="btn btn-outline btn-sm" onClick={onClose}>Cancel</button>
          <button
            className="btn btn-primary btn-sm"
            disabled={!choice || busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                const r = await api.post(`/payments/${payment.id}/attach`, { invoice_id: choice });
                toast(`Applied to ${r.invoice.number} · now ${INVOICE_STATUS[r.invoice.status].label.toLowerCase()}`);
                onClose();
                onDone();
              } catch (e) {
                setError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <Spinner className="h-3.5 w-3.5" />} Apply{chosen ? ` to ${chosen.number}` : ""}
          </button>
        </>
      }
    >
      <p className="mb-3 text-[13px] leading-5 text-slate">
        From {short(payment.from, 6)}, memo <span className="font-mono text-ink">{payment.memo || "none"}</span>. The invoice is credited exactly as if the memo had matched.
      </p>
      <input className="field mb-2 h-8 text-[13px]" placeholder="Filter by number, memo, description…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-[300px] overflow-y-auto rounded-lg border border-line">
        {!data && <div className="py-8 text-center text-mute"><Spinner className="mx-auto" /></div>}
        {data && list.length === 0 && <div className="py-8 text-center text-[13px] text-slate">No invoices to apply it to.</div>}
        {list.map((i) => (
          <label key={i.id} className={`flex cursor-pointer items-center gap-3 border-b border-[#eef1f5] px-3 py-2.5 last:border-b-0 ${choice === i.id ? "bg-[#f5f8ff]" : "hover:bg-mist"}`}>
            <input type="radio" name="inv" checked={choice === i.id} onChange={() => setChoice(i.id)} className="accent-[var(--color-brand)]" />
            <span className="w-[76px] text-[13px] font-semibold">{i.number}</span>
            <span className="w-[110px] tabular text-[13px]">{xlm(i.amount)} XLM</span>
            <Badge meta={INVOICE_STATUS[i.status]} />
            <span className="min-w-0 flex-1 truncate text-[12.5px] text-slate">{i.description || i.memo}</span>
            {i.id === payment.hint_invoice_id && <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-brand">Memo match</span>}
          </label>
        ))}
      </div>
      <ErrorNote error={error} className="mt-3" />
    </Modal>
  );
}

function DismissModal({ payment, onClose, onDone }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => setError(null), [payment]);
  if (!payment) return null;
  return (
    <Modal
      open
      onClose={onClose}
      title="Dismiss this payment?"
      footer={
        <>
          <button className="btn btn-outline btn-sm" onClick={onClose}>Keep in queue</button>
          <button
            className="btn btn-dark btn-sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api.post(`/payments/${payment.id}/dismiss`);
                toast("Payment dismissed");
                onClose();
                onDone();
              } catch (e) {
                setError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <Spinner className="h-3.5 w-3.5" />} Dismiss
          </button>
        </>
      }
    >
      <p className="text-[14px] leading-6 text-slate">
        You keep the {xlm(payment.amount)} XLM and it leaves the review queue without being applied to any invoice. Use this for transfers you expected, like a top-up from your own exchange account.
      </p>
      <ErrorNote error={error} className="mt-3" />
    </Modal>
  );
}
