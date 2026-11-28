import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NavLink, Route, Routes, useNavigate, Link, Navigate } from "react-router-dom";
import { api, useEventStream } from "../lib/api.js";
import { INVOICE_STATUS, PAYMENT_STATE, xlm, short } from "../lib/format.js";
import { LogoMark } from "../components/marketing/Logo.jsx";
import { Badge, Spinner, TestnetStrip, ToastProvider, useToast } from "../components/ui.jsx";
import { LiveCtx, MerchantCtx, useLive, useMerchant } from "./context.js";
import { Icon } from "./icons.jsx";

const Home = lazy(() => import("./Home.jsx"));
const Invoices = lazy(() => import("./Invoices.jsx"));
const InvoiceDetail = lazy(() => import("./InvoiceDetail.jsx"));
const Payments = lazy(() => import("./Payments.jsx"));
const Recovery = lazy(() => import("./Recovery.jsx"));
const Links = lazy(() => import("./Links.jsx"));
const Transfers = lazy(() => import("./Transfers.jsx"));
const Developers = lazy(() => import("./Developers.jsx"));
const Settings = lazy(() => import("./Settings.jsx"));

export default function Dashboard() {
  return (
    <ToastProvider>
      <Gate />
    </ToastProvider>
  );
}

// Nothing renders until the session is confirmed; a missing session goes to
// the wallet sign-in.
function Gate() {
  const navigate = useNavigate();
  const [merchant, setMerchant] = useState(null);
  const [balance, setBalance] = useState(null);

  useEffect(() => {
    api.get("/me").then(
      (r) => setMerchant(r.merchant),
      () => navigate("/signin", { replace: true }),
    );
  }, [navigate]);

  const reloadBalance = useCallback(async () => {
    try {
      setBalance(await api.get("/balance"));
    } catch {}
  }, []);
  useEffect(() => {
    if (!merchant) return;
    reloadBalance();
    const t = setInterval(reloadBalance, 30000);
    return () => clearInterval(t);
  }, [merchant, reloadBalance]);

  const ctx = useMemo(() => ({ merchant, setMerchant, balance, reloadBalance }), [merchant, balance, reloadBalance]);

  if (!merchant) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white text-mute">
        <Spinner className="h-5 w-5" />
      </div>
    );
  }
  return (
    <MerchantCtx.Provider value={ctx}>
      <Live>
        <Shell />
      </Live>
    </MerchantCtx.Provider>
  );
}

// Fans the merchant's SSE stream out to every screen, and turns the events a
// merchant cares about into toasts.
function Live({ children }) {
  const subs = useRef(new Set());
  const toast = useToast();
  const value = useMemo(
    () => ({
      subscribe(fn) {
        subs.current.add(fn);
        return () => subs.current.delete(fn);
      },
    }),
    [],
  );
  useEventStream("/v1/events/stream", (type, evt) => {
    if (type === "hello") return;
    for (const fn of subs.current) fn(type, evt);
    const d = evt?.data ?? {};
    if (type === "invoice.paid") toast(`${d.number} paid · ${xlm(d.amount_received ?? d.amount)} XLM`);
    else if (type === "invoice.partially_paid") toast(`${d.number}: partial payment, ${xlm(d.amount_due)} XLM still due`, "warn");
    else if (type === "invoice.overpaid") toast(`${d.number} overpaid by ${xlm(d.overpaid_by)} XLM`, "warn");
    else if (type === "payment.unmatched") toast(`${xlm(d.amount)} XLM arrived without a matching memo`, "warn");
    else if (type === "transfer.failed") toast("A transfer failed", "bad");
  });
  return <LiveCtx.Provider value={value}>{children}</LiveCtx.Provider>;
}

const NAV = [
  { to: "/dashboard", label: "Home", icon: "home", end: true },
  { to: "/dashboard/invoices", label: "Invoices", icon: "invoice" },
  { to: "/dashboard/payments", label: "Payments", icon: "payments" },
  { to: "/dashboard/recovery", label: "Recovery", icon: "recovery", badge: "unmatched" },
  { to: "/dashboard/links", label: "Payment links", icon: "link" },
  { to: "/dashboard/transfers", label: "Payouts & splits", icon: "transfer" },
];
const NAV_2 = [
  { to: "/dashboard/developers", label: "Developers", icon: "code" },
  { to: "/dashboard/settings", label: "Settings", icon: "settings" },
];

function Shell() {
  const [unmatched, setUnmatched] = useState(0);
  const [menu, setMenu] = useState(false);
  const loadCount = useCallback(async () => {
    try {
      const r = await api.get("/payments?state=unmatched&limit=200");
      setUnmatched(r.data.length);
    } catch {}
  }, []);
  useEffect(() => {
    loadCount();
  }, [loadCount]);
  // Keep the Recovery badge in step with the chain.
  useLive(loadCount, ["payment."]);
  return (
    <div className="min-h-screen bg-white">
      <TestnetStrip className="sticky top-0 z-40" />
      <div className="flex">
        <aside
          className={`fixed top-7 bottom-0 left-0 z-30 w-[232px] shrink-0 border-r border-line bg-[#fbfcfe] transition-transform lg:sticky lg:bottom-auto lg:h-[calc(100vh-28px)] lg:translate-x-0 ${menu ? "translate-x-0" : "-translate-x-full"}`}
        >
          <Sidebar unmatched={unmatched} onNavigate={() => setMenu(false)} />
        </aside>
        {menu && <div className="fixed inset-0 z-20 bg-black/20 lg:hidden" onClick={() => setMenu(false)} />}
        <div className="min-w-0 flex-1">
          <Topbar onMenu={() => setMenu(true)} />
          <main className="mx-auto max-w-[1180px] px-5 pb-20 pt-6 sm:px-8">
            <Suspense fallback={<div className="py-24 text-center text-mute"><Spinner className="mx-auto h-5 w-5" /></div>}>
              <Routes>
                <Route index element={<Home />} />
                <Route path="invoices" element={<Invoices />} />
                <Route path="invoices/:id" element={<InvoiceDetail />} />
                <Route path="payments" element={<Payments />} />
                <Route path="recovery" element={<Recovery />} />
                <Route path="links" element={<Links />} />
                <Route path="transfers" element={<Transfers />} />
                <Route path="developers" element={<Developers />} />
                <Route path="settings" element={<Settings />} />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </Suspense>
          </main>
        </div>
      </div>
    </div>
  );
}

function Sidebar({ unmatched, onNavigate }) {
  const { merchant } = useMerchant();
  const navigate = useNavigate();
  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-4 pb-3">
        <Link to="/dashboard/settings" onClick={onNavigate} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-[#eef1f6]">
          <LogoMark className="h-7 w-7" />
          <div className="min-w-0">
            <div className="truncate text-[14px] font-semibold leading-5">{merchant.name || "Your business"}</div>
            <div className="truncate font-mono text-[11px] leading-4 text-mute">{short(merchant.address, 5)}</div>
          </div>
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-3">
        <ul className="space-y-0.5">
          {NAV.map((n) => (
            <NavItem key={n.to} {...n} count={n.badge ? unmatched : 0} onNavigate={onNavigate} />
          ))}
        </ul>
        <div className="mx-2 my-3 h-px bg-line" />
        <ul className="space-y-0.5">
          {NAV_2.map((n) => (
            <NavItem key={n.to} {...n} onNavigate={onNavigate} />
          ))}
        </ul>
      </nav>
      <div className="border-t border-line px-5 py-3.5 text-[12px] leading-5 text-mute">
        <a href="/docs" target="_blank" rel="noreferrer" className="block hover:text-ink">API docs ↗</a>
        <button
          className="hover:text-ink"
          onClick={async () => {
            await api.post("/auth/logout").catch(() => {});
            navigate("/signin", { replace: true });
          }}
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
function NavItem({ to, label, icon, end, count, onNavigate }) {
  return (
    <li>
      <NavLink
        to={to}
        end={end}
        onClick={onNavigate}
        className={({ isActive }) =>
          `flex items-center gap-2.5 rounded-md px-2.5 py-[7px] text-[14px] font-medium transition-colors ${
            isActive ? "bg-[#eaf0ff] text-brand-deep" : "text-[#3c4a5c] hover:bg-[#eef1f6] hover:text-ink"
          }`
        }
      >
        <Icon name={icon} className="h-4 w-4 shrink-0" />
        <span className="flex-1">{label}</span>
        {count > 0 && <span className="rounded-full bg-[#fff1d6] px-1.5 text-[11px] font-semibold leading-[18px] text-[#9a5b00]">{count}</span>}
      </NavLink>
    </li>
  );
}

function Topbar({ onMenu }) {
  return (
    <div className="sticky top-7 z-20 border-b border-line bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-[60px] max-w-[1180px] items-center gap-3 px-5 sm:px-8">
        <button className="rounded p-1.5 text-slate hover:bg-mist lg:hidden" onClick={onMenu} aria-label="Menu">
          <Icon name="menu" className="h-5 w-5" />
        </button>
        <Search />
        <NewMenu />
      </div>
    </div>
  );
}

function NewMenu() {
  const navigate = useNavigate();
  return (
    <div className="ml-auto flex items-center gap-2">
      <button className="btn btn-primary btn-sm hidden sm:inline-flex" onClick={() => navigate("/dashboard/invoices?new=1")}>
        <span className="text-[15px] leading-none">+</span> New invoice
      </button>
    </div>
  );
}

function Search() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [res, setRes] = useState(null);
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (q.trim().length < 2) {
      setRes(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        setRes(await api.get(`/search?q=${encodeURIComponent(q.trim())}`));
      } catch {}
    }, 180);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    const onDoc = (e) => !box.current?.contains(e.target) && setOpen(false);
    const onKey = (e) => {
      if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement?.tagName)) {
        e.preventDefault();
        box.current?.querySelector("input")?.focus();
      }
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  const go = (path) => {
    setOpen(false);
    setQ("");
    navigate(path);
  };
  const empty = res && res.invoices.length === 0 && res.payments.length === 0;
  return (
    <div ref={box} className="relative w-full max-w-[420px]">
      <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" />
      <input
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="Search invoices, memos, tx hashes…"
        className="h-9 w-full rounded-md border border-transparent bg-mist pl-9 pr-10 text-[13.5px] placeholder:text-mute focus:border-line focus:bg-white focus:outline-none"
      />
      <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-line bg-white px-1.5 font-mono text-[11px] text-mute">/</kbd>
      {open && res && (
        <div className="absolute left-0 right-0 top-11 z-30 overflow-hidden rounded-lg border border-line bg-white shadow-[0_15px_35px_rgba(60,66,87,0.12),0_5px_15px_rgba(0,0,0,0.08)]">
          {empty && <div className="px-4 py-5 text-center text-[13px] text-slate">No invoices or payments match “{q}”.</div>}
          {res.invoices.length > 0 && <div className="px-4 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-mute">Invoices</div>}
          {res.invoices.map((i) => (
            <button key={i.id} onClick={() => go(`/dashboard/invoices/${i.id}`)} className="flex w-full items-center gap-3 px-4 py-2 text-left text-[13.5px] hover:bg-mist">
              <span className="font-semibold tabular">{xlm(i.amount)} XLM</span>
              <Badge meta={INVOICE_STATUS[i.status]} />
              <span className="truncate text-slate">{i.number} · {i.description || i.memo}</span>
            </button>
          ))}
          {res.payments.length > 0 && <div className="px-4 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-mute">Payments</div>}
          {res.payments.map((p) => (
            <button
              key={p.id}
              onClick={() => go(p.invoice_id ? `/dashboard/invoices/${p.invoice_id}` : p.state === "unmatched" ? "/dashboard/recovery" : "/dashboard/payments")}
              className="flex w-full items-center gap-3 px-4 py-2 text-left text-[13.5px] hover:bg-mist"
            >
              <span className="font-semibold tabular">{xlm(p.amount)} XLM</span>
              <Badge meta={PAYMENT_STATE[p.state]} />
              <span className="truncate font-mono text-[12px] text-slate">{p.tx_hash.slice(0, 16)}…</span>
            </button>
          ))}
          <div className="h-2" />
        </div>
      )}
    </div>
  );
}
