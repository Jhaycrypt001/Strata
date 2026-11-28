import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, useApi } from "../lib/api.js";
import { xlm, dateOnly } from "../lib/format.js";
import { BRAND, NETWORK_LABEL, explorerAccount } from "../lib/brand.js";
import { ErrorNote, Spinner, CopyButton, useToast } from "../components/ui.jsx";
import { useMerchant } from "./context.js";
import { PageHeader, Section } from "./shared.jsx";

export default function Settings() {
  const { merchant, setMerchant, balance, reloadBalance } = useMerchant();
  const net = useApi("/public/network");
  const toast = useToast();
  const navigate = useNavigate();
  const [name, setName] = useState(merchant.name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [funding, setFunding] = useState(false);
  useEffect(() => {
    document.title = `Settings · ${BRAND}`;
  }, []);

  async function saveName(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.patch("/me", { name: name.trim() });
      setMerchant(r.merchant);
      toast("Business name saved");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function fund() {
    setFunding(true);
    try {
      await api.post("/friendbot");
      await reloadBalance();
      toast("Funded with 10,000 test XLM");
    } catch (err) {
      toast(err.message, "bad");
    } finally {
      setFunding(false);
    }
  }

  const n = net.data;
  return (
    <div className="max-w-3xl">
      <PageHeader title="Settings" sub={`Your ${BRAND} account is your Stellar address. There is no password: you sign in by signing a challenge in Freighter.`} />

      <Section title="Business">
        <form onSubmit={saveName} className="max-w-md">
          <label className="label" htmlFor="biz-name">Business name</label>
          <div className="flex gap-2">
            <input id="biz-name" className="field" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ada's Coffee" />
            <button className="btn btn-primary btn-sm shrink-0" disabled={busy || name.trim() === (merchant.name ?? "")}>
              {busy && <Spinner className="h-3.5 w-3.5" />} Save
            </button>
          </div>
          <p className="mt-2 text-[12.5px] text-slate">Customers see this on every checkout page.</p>
          <ErrorNote error={error} className="mt-3" />
        </form>
      </Section>

      <Section title="Settlement account">
        <dl className="grid grid-cols-[170px_minmax(0,1fr)] gap-y-3 text-[13.5px]">
          <dt className="text-slate">Stellar address</dt>
          <dd className="flex min-w-0 flex-wrap items-center gap-2">
            <code className="break-all font-mono text-[12.5px]">{merchant.address}</code>
            <CopyButton value={merchant.address} />
            <a className="text-[13px] font-semibold text-brand hover:text-ink" href={explorerAccount(merchant.address)} target="_blank" rel="noreferrer">Explorer ↗</a>
          </dd>
          <dt className="text-slate">Balance</dt>
          <dd>
            {!balance ? (
              <Spinner />
            ) : balance.exists ? (
              <span className="tabular font-semibold">{xlm(balance.xlm)} XLM <span className="font-normal text-slate">· {xlm(balance.spendable)} available</span></span>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={fund} disabled={funding}>
                {funding && <Spinner className="h-3.5 w-3.5" />} Fund with Friendbot
              </button>
            )}
          </dd>
          <dt className="text-slate">Custody</dt>
          <dd className="text-slate">Non-custodial. Payments land in this account directly; {BRAND} never holds a key.</dd>
          <dt className="text-slate">Member since</dt>
          <dd>{dateOnly(merchant.created_at)}</dd>
        </dl>
      </Section>

      <Section title="Network">
        {net.error && <ErrorNote error={net.error} />}
        {!n && !net.error && <Spinner />}
        {n && (
          <dl className="grid grid-cols-[170px_minmax(0,1fr)] gap-y-3 text-[13.5px]">
            <dt className="text-slate">Network</dt>
            <dd className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-ok" />{NETWORK_LABEL}</dd>
            <dt className="text-slate">Latest ledger</dt>
            <dd className="tabular">#{Number(n.latest_ledger).toLocaleString()}</dd>
            <dt className="text-slate">Average close time</dt>
            <dd className="tabular">{n.avg_close_seconds ? `${Number(n.avg_close_seconds).toFixed(1)} s` : "—"}</dd>
            <dt className="text-slate">Base fee</dt>
            <dd className="tabular">{n.base_fee_stroops} stroops</dd>
            <dt className="text-slate">Protocol</dt>
            <dd className="tabular">{n.protocol_version ?? "—"}</dd>
            <dt className="text-slate">Horizon</dt>
            <dd className="break-all font-mono text-[12.5px]">{n.horizon}</dd>
          </dl>
        )}
      </Section>

      <Section title="Session">
        <button
          className="btn btn-outline btn-sm"
          onClick={async () => {
            await api.post("/auth/logout").catch(() => {});
            navigate("/signin", { replace: true });
          }}
        >
          Sign out
        </button>
      </Section>
    </div>
  );
}
