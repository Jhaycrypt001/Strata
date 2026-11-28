import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, useApi } from "../lib/api.js";
import { xlm, ago, dateTime, stroops, INVOICE_STATUS, PAYMENT_STATE, TRANSFER_STATUS, EVENT_LABEL, UNMATCHED_REASON } from "../lib/format.js";
import { BRAND } from "../lib/brand.js";
import { Badge, ErrorNote, Spinner, TxLink, Address, CopyButton, CopyInline, QR, Modal, useToast } from "../components/ui.jsx";
import { useLive } from "./context.js";
import { Section, Table, Row, Cell, Amount, RefundModal } from "./shared.jsx";
import { Icon } from "./icons.jsx";

export default function InvoiceDetail() {
  const { id } = useParams();
  const { data: inv, error, reload } = useApi(`/invoices/${id}`);
  const [refund, setRefund] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  useLive(reload, ["invoice.", "payment.", "transfer."]);
  useEffect(() => {
    if (inv) document.title = `${inv.number} · ${BRAND}`;
  }, [inv]);

  if (error) {
    return (
      <div>
        <Crumb />
        <ErrorNote error={error.status === 404 ? "No invoice with that id on your account." : error} />
      </div>
    );
  }
  if (!inv) return <div className="py-24 text-center text-mute"><Spinner className="mx-auto h-5 w-5" /></div>;

  const open = ["PENDING", "PARTIAL"].includes(inv.status);
  const pct = progress(inv.amount_received, inv.amount);

  return (
    <div>
      <Crumb number={inv.number} />

      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-slate">Invoice {inv.number}</div>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="tabular text-[30px] font-bold tracking-[-0.02em]">
              {xlm(inv.amount)} <span className="text-[18px] font-semibold text-mute">XLM</span>
            </h1>
            <Badge meta={INVOICE_STATUS[inv.status]} className="text-[12.5px]" />
          </div>
          {inv.description && <p className="mt-1 text-[14.5px] text-slate">{inv.description}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <CopyButton value={inv.checkout_url} label="Copy checkout link" />
          <a className="btn btn-outline btn-sm" href={`/pay/${inv.token}`} target="_blank" rel="noreferrer">
            Open checkout <Icon name="external" className="h-3.5 w-3.5" />
          </a>
          {inv.status === "PENDING" && (
            <button className="btn btn-outline btn-sm text-bad" onClick={() => setCancelling(true)}>Cancel invoice</button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-px border-b border-line sm:grid-cols-4">
        <Fact label="Received" value={<Amount value={inv.amount_received} />} />
        <Fact
          label={inv.overpaid_by !== "0" ? "Overpaid by" : "Still due"}
          value={<Amount value={inv.overpaid_by !== "0" ? inv.overpaid_by : inv.amount_due} />}
        />
        <Fact
          label={inv.paid_at ? "Paid" : open ? "Expires" : inv.status === "CANCELLED" ? "Cancelled" : "Closed"}
          value={<span title={inv.paid_at || inv.closed_at || inv.expires_at}>{inv.paid_at ? dateTime(inv.paid_at) : open ? ago(inv.expires_at) : dateTime(inv.closed_at)}</span>}
        />
        <Fact label="Memo" value={<span className="inline-flex items-center gap-1 font-mono text-[15px]">{inv.memo}<CopyInline value={inv.memo} /></span>} />
      </div>
      {inv.amount_received !== "0" && (
        <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[#eef1f5]" aria-label={`${pct}% received`}>
          <div className={`h-full rounded-full ${pct >= 100 ? "bg-ok" : "bg-gold"}`} style={{ width: `${Math.min(100, pct)}%` }} />
        </div>
      )}

      <div className="grid grid-cols-1 gap-x-10 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div>
          <Section title="Details">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-[13.5px] sm:grid-cols-[170px_1fr]">
              <Dt>Pay to</Dt>
              <dd><Address value={inv.destination} n={8} /></dd>
              <Dt>Memo (text)</Dt>
              <dd className="font-mono text-[12.5px]">{inv.memo}</dd>
              <Dt>Asset</Dt>
              <dd>XLM (native)</dd>
              <Dt>Your reference</Dt>
              <dd>{inv.reference || <span className="text-mute">—</span>}</dd>
              <Dt>Created</Dt>
              <dd>{dateTime(inv.created_at)}</dd>
              <Dt>Expires</Dt>
              <dd>{dateTime(inv.expires_at)}</dd>
              {inv.link_id && (
                <>
                  <Dt>Source</Dt>
                  <dd><Link to="/dashboard/links" className="text-brand hover:underline">Payment link</Link></dd>
                </>
              )}
              {inv.redirect_url && (
                <>
                  <Dt>Redirect</Dt>
                  <dd className="truncate">{inv.redirect_url}</dd>
                </>
              )}
              <Dt>Invoice id</Dt>
              <dd className="flex items-center gap-1 font-mono text-[12.5px]">{inv.id}<CopyInline value={inv.id} /></dd>
            </dl>
          </Section>

          <Section title="Payments">
            {inv.payments.length === 0 ? (
              <p className="py-6 text-[13.5px] text-slate">
                {open ? "Waiting for a payment with memo " : "No payments arrived for this invoice."}
                {open && <span className="font-mono text-ink">{inv.memo}</span>}
                {open && ". It appears here within seconds of the ledger closing."}
              </p>
            ) : (
              <Table head={["Amount", "Status", "From", "Transaction", "Date", ""]}>
                {inv.payments.map((p) => (
                  <Row key={p.id}>
                    <Cell><Amount value={p.amount} /></Cell>
                    <Cell>
                      <Badge meta={PAYMENT_STATE[p.state]} />
                      {p.state === "unmatched" && p.reason && <span className="ml-2 text-[12px] text-slate">{UNMATCHED_REASON[p.reason]}</span>}
                    </Cell>
                    <Cell><Address value={p.from} /></Cell>
                    <Cell><TxLink hash={p.tx_hash} /></Cell>
                    <Cell muted>{dateTime(p.ledger_at)}</Cell>
                    <Cell right>
                      {p.state === "unmatched" ? (
                        <Link to="/dashboard/recovery" className="text-[13px] font-semibold text-brand hover:text-ink">Resolve</Link>
                      ) : p.state === "matched" ? (
                        <button className="text-[13px] font-semibold text-brand hover:text-ink" onClick={() => setRefund(p)}>Refund</button>
                      ) : null}
                    </Cell>
                  </Row>
                ))}
              </Table>
            )}
          </Section>

          {inv.transfers.length > 0 && (
            <Section title="Refunds">
              <Table head={["Amount", "Status", "To", "Transaction", "Date"]}>
                {inv.transfers.map((t) => (
                  <Row key={t.id}>
                    <Cell><Amount value={t.total} /></Cell>
                    <Cell><Badge meta={TRANSFER_STATUS[t.status]} /></Cell>
                    <Cell><Address value={t.recipients[0]?.destination} /></Cell>
                    <Cell><TxLink hash={t.tx_hash} /></Cell>
                    <Cell muted>{dateTime(t.submitted_at || t.created_at)}</Cell>
                  </Row>
                ))}
              </Table>
            </Section>
          )}

          <Section title="Timeline">
            <ol>
              {[...inv.events].reverse().map((e, i, all) => (
                <li key={e.id} className="relative flex gap-3 pb-5">
                  {i < all.length - 1 && <span className="absolute left-[5px] top-3.5 bottom-0 w-px bg-line" />}
                  <span className={`relative mt-[5px] h-[11px] w-[11px] shrink-0 rounded-full border-2 border-white ${dot(e.type)}`} />
                  <div>
                    <div className="text-[13.5px] font-medium">{EVENT_LABEL[e.type] ?? e.type}</div>
                    <div className="text-[12.5px] text-slate">
                      {dateTime(e.created_at)}
                      {e.type.startsWith("invoice.") && e.type !== "invoice.created" && e.data?.amount_received && ` · ${xlm(e.data.amount_received)} XLM received`}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </Section>
        </div>

        <aside className="lg:pt-9">
          {open && inv.sep7_uri ? (
            <div className="rounded-xl border border-line p-5 text-center">
              <div className="text-[13px] font-semibold text-slate">Scan to pay {xlm(inv.amount_due)} XLM</div>
              <div className="mt-4 flex justify-center">
                <QR value={inv.sep7_uri} size={196} />
              </div>
              <p className="mt-4 text-[12.5px] leading-5 text-slate">
                A SEP-7 payment request. Stellar wallets fill in the address, amount and memo.
              </p>
              <div className="mt-3 flex justify-center">
                <CopyButton value={inv.sep7_uri} label="Copy SEP-7 URI" />
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-line bg-[#fbfcfe] p-5 text-[13px] leading-5 text-slate">
              {inv.status === "PAID" || inv.status === "OVERPAID"
                ? "Paid in full. The funds are already in your account: there is nothing to withdraw."
                : inv.status === "CANCELLED"
                  ? "Cancelled. A payment that still arrives with this memo goes to Recovery instead of being applied."
                  : "Closed. Late payments with this memo land in Recovery, where you can apply or refund them."}
            </div>
          )}
        </aside>
      </div>

      <RefundModal payment={refund} onClose={() => setRefund(null)} onDone={reload} />
      <CancelModal open={cancelling} inv={inv} onClose={() => setCancelling(false)} onDone={reload} />
    </div>
  );
}

function progress(received, amount) {
  const r = stroops(received);
  const a = stroops(amount);
  if (!a) return 0;
  return Number((r * 1000n) / a) / 10;
}

const dot = (type) =>
  ({
    "invoice.paid": "bg-ok",
    "invoice.overpaid": "bg-ok",
    "invoice.partially_paid": "bg-gold",
    "invoice.underpaid": "bg-gold",
    "invoice.cancelled": "bg-[#97a3b4]",
    "invoice.expired": "bg-[#97a3b4]",
    "payment.unmatched": "bg-gold",
  })[type] ?? "bg-brand";

function Crumb({ number }) {
  return (
    <div className="mb-4 flex items-center gap-1.5 text-[13px]">
      <Link to="/dashboard/invoices" className="font-semibold text-brand hover:text-ink">Invoices</Link>
      {number && <><span className="text-mute">/</span><span className="text-slate">{number}</span></>}
    </div>
  );
}

function Fact({ label, value }) {
  return (
    <div className="py-4 pr-4 sm:border-r sm:border-line sm:pl-4 sm:first:pl-0 sm:last:border-r-0">
      <div className="text-[12.5px] font-semibold text-slate">{label}</div>
      <div className="mt-1 text-[15px]">{value}</div>
    </div>
  );
}

const Dt = ({ children }) => <dt className="text-slate">{children}</dt>;

function CancelModal({ open, inv, onClose, onDone }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Cancel ${inv.number}?`}
      footer={
        <>
          <button className="btn btn-outline btn-sm" onClick={onClose}>Keep it</button>
          <button
            className="btn btn-sm bg-bad text-white hover:bg-[#c81e1e]"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await api.post(`/invoices/${inv.id}/cancel`);
                toast(`${inv.number} cancelled`);
                onClose();
                onDone();
              } catch (e) {
                setError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <Spinner className="h-3.5 w-3.5" />} Cancel invoice
          </button>
        </>
      }
    >
      <p className="text-[14px] leading-6 text-slate">
        The checkout link stops accepting payments. If someone still pays to memo <span className="font-mono text-ink">{inv.memo}</span>, the payment goes to Recovery so you can refund it.
      </p>
      <ErrorNote error={error} className="mt-3" />
    </Modal>
  );
}
