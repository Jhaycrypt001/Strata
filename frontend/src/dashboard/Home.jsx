import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, useApi } from "../lib/api.js";
import { xlm, xlmCompact, ago, short, EVENT_LABEL, PAYMENT_STATE } from "../lib/format.js";
import { Badge, ErrorNote, Spinner, TxLink, Address, Empty, useToast } from "../components/ui.jsx";
import { useMerchant, useLive } from "./context.js";
import { Amount, Section, Table, Row, Cell } from "./shared.jsx";
import { Icon } from "./icons.jsx";
import { BRAND } from "../lib/brand.js";

const RANGES = [7, 30, 90];

export default function Home() {
  const { merchant } = useMerchant();
  const [days, setDays] = useState(30);
  const { data, error, loading, reload } = useApi(`/overview?days=${days}`);
  useNow(30000);
  useEffect(() => {
    document.title = `Home · ${BRAND}`;
  }, []);

  // Any invoice, payment or transfer event changes the numbers: refetch quietly.
  const pending = useRef(null);
  useLive(() => {
    clearTimeout(pending.current);
    pending.current = setTimeout(reload, 250);
  });

  return (
    <div>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] font-bold tracking-[-0.02em]">{greeting()}{merchant.name ? `, ${merchant.name}` : ""}</h1>
          <p className="mt-1 text-[14px] text-slate">
            Ledger-confirmed activity for <span className="font-mono text-[13px]">{short(merchant.address, 5)}</span> on Stellar testnet.
          </p>
        </div>
        <SyncButton onDone={reload} />
      </div>

      <ErrorNote error={error} className="mb-5" />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="rounded-xl border border-line p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-[13px] font-semibold text-slate">Gross volume</div>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="tabular text-[28px] font-semibold tracking-[-0.02em]">{data ? xlm(data.gross_volume) : "—"}</span>
                <span className="text-[14px] font-medium text-mute">XLM</span>
              </div>
              <div className="mt-0.5 text-[12.5px] text-slate">
                {data ? `${data.payments} ${data.payments === 1 ? "payment" : "payments"} · last ${data.days} days` : " "}
              </div>
            </div>
            <div className="flex rounded-md border border-line p-0.5" role="group" aria-label="Date range">
              {RANGES.map((d) => (
                <button
                  key={d}
                  onClick={() => setDays(d)}
                  className={`rounded px-2.5 py-1 text-[12.5px] font-semibold ${days === d ? "bg-ink text-white" : "text-slate hover:text-ink"}`}
                >
                  {d}D
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4">
            {data ? <VolumeChart series={data.series} /> : <div className="flex h-[232px] items-center justify-center text-mute">{loading && <Spinner />}</div>}
          </div>
        </div>
        <BalanceCard />
      </div>

      <Section title="Your overview">
        {data ? (
          <div className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
            <Kpi label="Net volume" value={<Amount value={data.net_volume} />} sub={`${xlm(data.refunded)} XLM refunded`} />
            <Kpi label="Successful payments" value={<span className="tabular">{data.payments}</span>} sub="Matched to an invoice on-chain" />
            <Kpi
              label="Invoice conversion"
              value={<span className="tabular">{data.conversion == null ? "—" : `${Math.round(data.conversion * 100)}%`}</span>}
              sub={data.conversion == null ? "No closed invoices yet" : "Of closed invoices were paid"}
            />
            <Kpi label="Median time to pay" value={<span className="tabular">{duration(data.median_seconds_to_pay)}</span>} sub="Invoice created → paid on-chain" />
            <Kpi
              label="Open amount due"
              value={<Amount value={data.open_amount_due} />}
              sub={`${(data.invoice_counts.PENDING ?? 0) + (data.invoice_counts.PARTIAL ?? 0)} open invoices`}
              to="/dashboard/invoices?status=open"
            />
            <Kpi
              label="Needs review"
              value={<span className={`tabular ${data.unmatched ? "text-warn" : ""}`}>{data.unmatched}</span>}
              sub={data.unmatched ? "Payments without a certain match" : "Every payment is accounted for"}
              to="/dashboard/recovery"
            />
          </div>
        ) : (
          <div className="h-[200px] rounded-xl border border-line" />
        )}
      </Section>

      <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Section title="Recent payments" actions={<Link to="/dashboard/payments" className="text-[13px] font-semibold text-brand hover:text-ink">View all</Link>}>
          <RecentPayments rows={data?.recent_payments} />
        </Section>
        <Section title="Live activity" actions={<LiveDot />}>
          <Activity events={data?.recent_events} />
        </Section>
      </div>
    </div>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function duration(s) {
  if (s == null) return "—";
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${(s / 86400).toFixed(1)} days`;
}

// Re-render every `ms` so relative times ("2 minutes ago") stay true.
function useNow(ms) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

function SyncButton({ onDone }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn btn-outline btn-sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await api.post("/sync");
          toast(r.processed ? `Read ${r.processed} new ${r.processed === 1 ? "operation" : "operations"} from Horizon` : "Up to date with the ledger");
          onDone();
        } catch (e) {
          toast(e.message, "bad");
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <Spinner className="h-3.5 w-3.5" /> : <Icon name="recovery" className="h-3.5 w-3.5" />}
      Sync with ledger
    </button>
  );
}

function Kpi({ label, value, sub, to }) {
  const body = (
    <>
      <div className="text-[13px] font-semibold text-slate">{label}</div>
      <div className="mt-1.5 text-[22px] font-semibold tracking-[-0.01em]">{value}</div>
      <div className="mt-1 text-[12.5px] text-mute">{sub}</div>
    </>
  );
  return to ? (
    <Link to={to} className="group block bg-white px-5 py-4 hover:bg-[#fafbfd]">
      {body}
    </Link>
  ) : (
    <div className="bg-white px-5 py-4">{body}</div>
  );
}

function BalanceCard() {
  const { balance, reloadBalance } = useMerchant();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function fund() {
    setBusy(true);
    setError(null);
    try {
      await api.post("/friendbot");
      await reloadBalance();
      toast("Funded with 10,000 test XLM");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col rounded-xl border border-line bg-[#fbfcfe] p-5">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-slate">XLM balance</span>
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-ok">
          <span className="h-1.5 w-1.5 rounded-full bg-ok" /> Your wallet
        </span>
      </div>
      {!balance ? (
        <div className="py-8 text-mute"><Spinner /></div>
      ) : !balance.exists ? (
        <div className="mt-3 flex-1">
          <p className="text-[14px] leading-6 text-ink">Your account isn't on testnet yet. Fund it once to start receiving payments.</p>
          <button className="btn btn-primary btn-sm mt-4" onClick={fund} disabled={busy}>
            {busy && <Spinner className="h-3.5 w-3.5" />} Get test XLM from Friendbot
          </button>
          <ErrorNote error={error} className="mt-3" />
        </div>
      ) : (
        <>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="tabular text-[28px] font-semibold tracking-[-0.02em]">{xlm(balance.xlm)}</span>
            <span className="text-[14px] font-medium text-mute">XLM</span>
          </div>
          <dl className="mt-4 space-y-2 border-t border-line pt-4 text-[13px]">
            <div className="flex justify-between">
              <dt className="text-slate">Available to send</dt>
              <dd className="tabular font-semibold">{xlm(balance.spendable)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate">Held as Stellar reserve</dt>
              <dd className="tabular">{xlm(balance.min_balance)}</dd>
            </div>
          </dl>
          <div className="mt-5 flex gap-2">
            <Link to="/dashboard/transfers" className="btn btn-dark btn-sm">Send payout</Link>
            <Link to="/dashboard/links" className="btn btn-outline btn-sm">Payment link</Link>
          </div>
        </>
      )}
      <p className="mt-auto pt-5 text-[12px] leading-5 text-mute">
        Payments settle directly to this account. Strata never holds your funds.
      </p>
    </div>
  );
}

function RecentPayments({ rows }) {
  const navigate = useNavigate();
  if (!rows) return <div className="h-40" />;
  if (rows.length === 0) {
    return (
      <Empty
        icon={<Icon name="payments" />}
        title="No payments yet"
        body="Create an invoice and pay it from a second Freighter account: it shows up here within seconds of the ledger closing."
        action={<Link to="/dashboard/invoices?new=1" className="btn btn-primary btn-sm">Create invoice</Link>}
      />
    );
  }
  return (
    <Table head={["Amount", "Status", "Memo", "From", "Transaction", { label: "When", right: true }]}>
      {rows.map((p) => (
        <Row key={p.id} onClick={() => navigate(p.invoice_id ? `/dashboard/invoices/${p.invoice_id}` : p.state === "unmatched" ? "/dashboard/recovery" : "/dashboard/payments")}>
          <Cell><Amount value={p.amount} /></Cell>
          <Cell><Badge meta={PAYMENT_STATE[p.state]} /></Cell>
          <Cell mono muted>{p.memo || "—"}</Cell>
          <Cell><Address value={p.from} /></Cell>
          <Cell><TxLink hash={p.tx_hash} /></Cell>
          <Cell right muted>{ago(p.ledger_at)}</Cell>
        </Row>
      ))}
    </Table>
  );
}

function LiveDot() {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal opacity-60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-teal" />
      </span>
      Streaming
    </span>
  );
}

const TONE = {
  "invoice.paid": "bg-ok",
  "invoice.overpaid": "bg-ok",
  "invoice.partially_paid": "bg-gold",
  "invoice.underpaid": "bg-gold",
  "payment.unmatched": "bg-gold",
  "transfer.failed": "bg-bad",
  "transfer.succeeded": "bg-brand",
};

function eventDetail(e) {
  const d = e.data ?? {};
  if (e.type.startsWith("invoice.")) return `${d.number} · ${xlm(d.amount)} XLM`;
  if (e.type === "payment.unmatched") return `${xlm(d.amount)} XLM from ${short(d.from)}`;
  if (e.type === "payment.attached") return `Applied to ${d.number}`;
  if (e.type.startsWith("transfer.")) return `${d.kind === "split" ? "Split" : d.kind === "refund" ? "Refund" : "Payout"} · ${xlm(d.total)} XLM`;
  if (e.type === "webhook.test") return "Sent to your endpoint";
  return "";
}

function Activity({ events }) {
  const navigate = useNavigate();
  if (!events) return <div className="h-40" />;
  if (events.length === 0) {
    return <p className="py-8 text-center text-[13.5px] text-slate">Events appear here the moment they happen.</p>;
  }
  return (
    <ol className="relative">
      {events.map((e, i) => {
        const target = e.invoice_id ? `/dashboard/invoices/${e.invoice_id}` : e.type === "payment.unmatched" ? "/dashboard/recovery" : null;
        return (
          <li key={e.id} className="relative flex gap-3 pb-4">
            {i < events.length - 1 && <span className="absolute left-[4px] top-3 bottom-0 w-px bg-line" />}
            <span className={`relative mt-[5px] h-[9px] w-[9px] shrink-0 rounded-full ring-2 ring-white ${TONE[e.type] ?? "bg-[#c3ccd8]"}`} />
            <button
              disabled={!target}
              onClick={() => target && navigate(target)}
              className="min-w-0 flex-1 text-left disabled:cursor-default"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[13.5px] font-medium text-ink">{EVENT_LABEL[e.type] ?? e.type}</span>
                <span className="shrink-0 text-[11.5px] text-mute">{ago(e.created_at)}</span>
              </div>
              <div className="truncate text-[12.5px] text-slate">{eventDetail(e)}</div>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

// ---- gross volume chart ---------------------------------------------------------------
// One series (daily settled XLM), so no legend: the card title names it. 2px
// line, faint area, recessive grid, crosshair + tooltip on hover.

function niceStep(v) {
  const mag = 10 ** Math.floor(Math.log10(v));
  const r = v / mag;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * mag;
}

const dayLabel = (day) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });

function VolumeChart({ series }) {
  const wrap = useRef(null);
  const [w, setW] = useState(640);
  const [hover, setHover] = useState(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  const H = 232;
  const pad = { l: 2, r: 46, t: 10, b: 26 };
  const iw = w - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const vals = series.map((d) => Number(d.volume));
  const peak = Math.max(0, ...vals);
  const step = peak > 0 ? niceStep(peak / 3) : 10;
  const top = step * 3;
  const n = series.length;
  const x = (i) => pad.l + (n === 1 ? iw / 2 : (i * iw) / (n - 1));
  const y = (v) => pad.t + ih - (v / top) * ih;
  const line = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const area = `${line}L${x(n - 1).toFixed(1)},${pad.t + ih}L${x(0).toFixed(1)},${pad.t + ih}Z`;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 90))));
  const labels = [];
  for (let i = 0; i < n - 1; i += every) if (n - 1 - i >= every * 0.6) labels.push(i);
  labels.push(n - 1);
  const empty = peak === 0;

  function onMove(e) {
    const r = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - r.left;
    const i = Math.round(((mx - pad.l) / iw) * (n - 1));
    setHover(Math.min(n - 1, Math.max(0, i)));
  }

  const h = hover != null ? series[hover] : null;
  const tipLeft = hover != null ? Math.min(Math.max(x(hover), 70), w - 110) : 0;

  return (
    <div ref={wrap} className="relative select-none">
      <svg
        width={w}
        height={H}
        role="img"
        aria-label={`Daily gross volume in XLM over ${n} days, peak ${xlm(String(peak))} XLM`}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        className="block"
      >
        <defs>
          <linearGradient id="vol-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1f5eff" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#1f5eff" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3].map((k) => (
          <g key={k}>
            <line x1={pad.l} x2={pad.l + iw} y1={y(step * k)} y2={y(step * k)} stroke={k === 0 ? "#dfe4ea" : "#eef1f5"} strokeWidth="1" />
            <text x={w - 2} y={y(step * k) + 4} textAnchor="end" className="tabular" fontSize="11" fill="#8792a2">
              {xlmCompact(step * k)}
            </text>
          </g>
        ))}
        {labels.map((i) => (
          <text key={i} x={x(i)} y={H - 6} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} fontSize="11" fill="#8792a2">
            {dayLabel(series[i].day)}
          </text>
        ))}
        {!empty && <path d={area} fill="url(#vol-fill)" />}
        <path d={line} fill="none" stroke={empty ? "#c3ccd8" : "#1f5eff"} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {hover != null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="#8792a2" strokeWidth="1" strokeDasharray="3 3" />
            <circle cx={x(hover)} cy={y(vals[hover])} r="4.5" fill="#1f5eff" stroke="#fff" strokeWidth="2" />
          </g>
        )}
        <rect x={pad.l} y={pad.t} width={iw} height={ih} fill="transparent" />
      </svg>
      {empty && (
        <div className="pointer-events-none absolute inset-x-0 top-[38%] text-center text-[13px] text-mute">
          No settled payments in this period yet
        </div>
      )}
      {h && (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-line bg-white px-3 py-2 shadow-[0_8px_20px_rgba(10,25,48,0.12)]"
          style={{ left: tipLeft }}
        >
          <div className="text-[11.5px] font-semibold text-mute">{dayLabel(h.day)}</div>
          <div className="tabular text-[14px] font-semibold text-ink">{xlm(h.volume)} XLM</div>
          <div className="text-[12px] text-slate">{h.payments} {h.payments === 1 ? "payment" : "payments"}</div>
        </div>
      )}
    </div>
  );
}
