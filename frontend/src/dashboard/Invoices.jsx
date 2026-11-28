import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, useApi } from "../lib/api.js";
import { xlm, ago, stroops, INVOICE_STATUS } from "../lib/format.js";
import { BRAND } from "../lib/brand.js";
import { Badge, ErrorNote, Modal, Spinner, Empty, useToast } from "../components/ui.jsx";
import { useLive } from "./context.js";
import { PageHeader, Tabs, Table, Row, Cell, Amount, Pager } from "./shared.jsx";
import { Icon } from "./icons.jsx";

const FILTERS = [
  { value: "all", label: "All", statuses: null },
  { value: "open", label: "Open", statuses: ["PENDING", "PARTIAL"] },
  { value: "paid", label: "Paid", statuses: ["PAID", "OVERPAID"] },
  { value: "unpaid", label: "Expired", statuses: ["EXPIRED", "UNDERPAID"] },
  { value: "cancelled", label: "Cancelled", statuses: ["CANCELLED"] },
];
const LIMIT = 25;

export default function Invoices() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filter = FILTERS.find((f) => f.value === params.get("status")) ?? FILTERS[0];
  const [q, setQ] = useState(params.get("q") ?? "");
  const [offset, setOffset] = useState(0);
  const creating = params.get("new") === "1";

  useEffect(() => {
    document.title = `Invoices · ${BRAND}`;
  }, []);

  // Debounce the search box into the URL so filters survive reloads and links.
  useEffect(() => {
    const t = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (q.trim()) next.set("q", q.trim());
      else next.delete("q");
      if (next.toString() !== params.toString()) setParams(next, { replace: true });
    }, 250);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => setOffset(0), [filter.value, params.get("q")]); // eslint-disable-line react-hooks/exhaustive-deps

  const qs = new URLSearchParams({ limit: String(LIMIT), offset: String(offset) });
  if (filter.statuses) qs.set("status", filter.statuses.join(","));
  if (params.get("q")) qs.set("q", params.get("q"));
  const { data, error, loading, reload } = useApi(`/invoices?${qs}`);
  useLive(reload, ["invoice.", "payment."]);

  const count = (f) => (f.statuses ? f.statuses.reduce((a, s) => a + (data?.counts?.[s] ?? 0), 0) : Object.values(data?.counts ?? {}).reduce((a, b) => a + b, 0));

  const setFilter = (value) => {
    const next = new URLSearchParams(params);
    if (value === "all") next.delete("status");
    else next.set("status", value);
    setParams(next);
  };
  const openCreate = (open) => {
    const next = new URLSearchParams(params);
    if (open) next.set("new", "1");
    else next.delete("new");
    setParams(next);
  };

  return (
    <div>
      <PageHeader
        title="Invoices"
        sub="Each invoice gets its own memo. A payment carrying that memo settles it automatically, the moment the ledger closes."
        actions={
          <button className="btn btn-primary btn-sm" onClick={() => openCreate(true)}>
            <Icon name="plus" className="h-3.5 w-3.5" /> Create invoice
          </button>
        }
      >
        <Tabs value={filter.value} onChange={setFilter} items={FILTERS.map((f) => ({ value: f.value, label: f.label, count: data ? count(f) : undefined }))} />
      </PageHeader>

      <div className="mb-3 flex items-center gap-3">
        <div className="relative w-full max-w-[320px]">
          <Icon name="search" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mute" />
          <input className="field h-8 pl-8 text-[13px]" placeholder="Number, memo, reference or description" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {loading && <Spinner className="h-4 w-4 text-mute" />}
      </div>

      <ErrorNote error={error} className="mb-3" />

      {data && (
        <>
          <Table
            head={["Amount", "Status", "Invoice", "Description", "Memo", "Received", { label: "Created", right: true }]}
            empty={
              data.data.length === 0 && (
                <Empty
                  icon={<Icon name="invoice" />}
                  title={params.get("q") ? "No invoices match that search" : filter.value === "all" ? "No invoices yet" : `No ${filter.label.toLowerCase()} invoices`}
                  body={filter.value === "all" && !params.get("q") ? "Create one, open its checkout page, and pay it from a second Freighter account." : null}
                  action={filter.value === "all" && !params.get("q") ? <button className="btn btn-primary btn-sm" onClick={() => openCreate(true)}>Create invoice</button> : null}
                />
              )
            }
          >
            {data.data.map((inv) => (
              <Row key={inv.id} onClick={() => navigate(`/dashboard/invoices/${inv.id}`)}>
                <Cell><Amount value={inv.amount} /></Cell>
                <Cell><Badge meta={INVOICE_STATUS[inv.status]} /></Cell>
                <Cell className="font-medium">{inv.number}</Cell>
                <Cell muted className="max-w-[260px] truncate">{inv.description || <span className="text-mute">—</span>}</Cell>
                <Cell mono muted>{inv.memo}</Cell>
                <Cell muted className="tabular">{inv.amount_received === "0" ? "—" : `${xlm(inv.amount_received)}`}</Cell>
                <Cell right muted>
                  {["PENDING", "PARTIAL"].includes(inv.status) ? <span title={inv.expires_at}>Expires {ago(inv.expires_at)}</span> : ago(inv.created_at)}
                </Cell>
              </Row>
            ))}
          </Table>
          <Pager offset={offset} limit={LIMIT} hasMore={data.has_more} shown={data.data.length} onChange={setOffset} />
        </>
      )}

      <CreateInvoice open={creating} onClose={() => openCreate(false)} />
    </div>
  );
}

const EXPIRY = [
  [15, "15 minutes"],
  [60, "1 hour"],
  [1440, "24 hours"],
  [10080, "7 days"],
];

function CreateInvoice({ open, onClose }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ amount: "", description: "", reference: "", expires: 60, redirect: "" });
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const amountRef = useRef(null);
  useEffect(() => {
    if (open) {
      setError(null);
      setForm({ amount: "", description: "", reference: "", expires: 60, redirect: "" });
      setMore(false);
    }
  }, [open]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const amountOk = (() => {
    const s = stroops(form.amount);
    return s !== null && s > 0n;
  })();

  async function submit(e) {
    e?.preventDefault();
    if (!amountOk) {
      setError("Enter an amount in XLM, up to 7 decimal places.");
      amountRef.current?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = { amount: form.amount.replace(/,/g, "").trim(), expires_in_minutes: Number(form.expires) };
      if (form.description.trim()) body.description = form.description.trim();
      if (form.reference.trim()) body.reference = form.reference.trim();
      if (form.redirect.trim()) body.redirect_url = form.redirect.trim();
      const inv = await api.post("/invoices", body);
      const existed = Date.now() - Date.parse(inv.created_at) > 5000;
      toast(existed ? `Reference already used, opened ${inv.number}` : `${inv.number} created`, existed ? "warn" : "ok");
      navigate(`/dashboard/invoices/${inv.id}`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create invoice"
      footer={
        <>
          <button className="btn btn-outline btn-sm" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary btn-sm" onClick={submit} disabled={busy}>
            {busy && <Spinner className="h-3.5 w-3.5" />} Create invoice
          </button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="inv-amount">Amount</label>
          <div className="relative">
            <input
              id="inv-amount"
              ref={amountRef}
              className="field tabular pr-14 text-[15px]"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={form.amount}
              onChange={set("amount")}
            />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-mute">XLM</span>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="inv-desc">Description <span className="font-normal text-mute">· shown to the payer</span></label>
          <input id="inv-desc" className="field" maxLength={200} placeholder="Logo design, 2 revisions" value={form.description} onChange={set("description")} />
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="inv-ref">Your reference <span className="font-normal text-mute">· optional</span></label>
            <input id="inv-ref" className="field" maxLength={100} placeholder="ORDER-1042" value={form.reference} onChange={set("reference")} />
          </div>
          <div>
            <label className="label" htmlFor="inv-exp">Payable for</label>
            <select id="inv-exp" className="field" value={form.expires} onChange={set("expires")}>
              {EXPIRY.map(([m, l]) => (
                <option key={m} value={m}>{l}</option>
              ))}
            </select>
          </div>
        </div>
        <p className="-mt-1 text-[12.5px] leading-5 text-slate">
          A reference makes creation idempotent: sending the same one again returns this invoice instead of billing twice.
        </p>
        {more ? (
          <div>
            <label className="label" htmlFor="inv-redirect">Redirect after payment</label>
            <input id="inv-redirect" className="field" placeholder="https://yourshop.com/thanks" value={form.redirect} onChange={set("redirect")} />
          </div>
        ) : (
          <button type="button" className="text-[13px] font-semibold text-brand hover:text-ink" onClick={() => setMore(true)}>
            + Redirect after payment
          </button>
        )}
        <ErrorNote error={error} />
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
