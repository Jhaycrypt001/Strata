import { useEffect, useRef, useState } from "react";
import { api, useApi } from "../lib/api.js";
import { ago, dateTime } from "../lib/format.js";
import { BRAND } from "../lib/brand.js";
import { Badge, ErrorNote, Spinner, Empty, Modal, CopyButton, CopyInline, useToast } from "../components/ui.jsx";
import { useLive, useMerchant } from "./context.js";
import { PageHeader, Section, Table, Row, Cell } from "./shared.jsx";
import { Icon } from "./icons.jsx";

const DELIVERY = {
  delivered: { label: "Delivered", cls: "bg-[#e7f7ef] text-ok" },
  pending: { label: "Pending", cls: "bg-[#eef3ff] text-brand-deep" },
  retrying: { label: "Retrying", cls: "bg-[#fff6e5] text-warn" },
  failed: { label: "Failed", cls: "bg-[#fdecec] text-bad" },
};

export default function Developers() {
  useEffect(() => {
    document.title = `Developers · ${BRAND}`;
  }, []);
  return (
    <div>
      <PageHeader
        title="Developers"
        sub="Create invoices from your own backend and get a signed webhook the moment the ledger confirms a payment. Same API the dashboard uses."
      />
      <QuickStart />
      <ApiKeys />
      <Webhooks />
    </div>
  );
}

// ---- quick start ----------------------------------------------------------------------
function QuickStart() {
  const base = `${location.origin}/v1`;
  const curl = `curl ${base}/invoices \\
  -H "Authorization: Bearer sk_test_…" \\
  -H "Content-Type: application/json" \\
  -d '{"amount":"25.50","description":"Order 1042","reference":"order_1042"}'`;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="overflow-hidden rounded-xl bg-night">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
          <span className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#8ea4c8]">Create an invoice</span>
          <CopyButton value={curl} className="rounded-md px-2 py-1 text-[12px] font-semibold text-[#c9d6ee] hover:bg-white/10" />
        </div>
        <pre className="overflow-x-auto px-4 py-3.5 font-mono text-[12.5px] leading-[1.7] text-[#e6edf9]">
          <span className="text-[#7fd3c6]">curl</span> {base}/invoices \{"\n"}
          {"  "}-H <span className="text-[#ffc978]">"Authorization: Bearer sk_test_…"</span> \{"\n"}
          {"  "}-H <span className="text-[#ffc978]">"Content-Type: application/json"</span> \{"\n"}
          {"  "}-d <span className="text-[#ffc978]">{`'{"amount":"25.50","description":"Order 1042","reference":"order_1042"}'`}</span>
        </pre>
      </div>
      <div className="rounded-xl border border-line p-5 text-[13px] leading-5 text-slate">
        <div className="mb-2 font-semibold text-ink">What you get back</div>
        <p>
          An invoice with a <code className="font-mono text-[12px] text-ink">checkout_url</code> to send the customer and a unique{" "}
          <code className="font-mono text-[12px] text-ink">memo</code>. Retrying with the same <code className="font-mono text-[12px] text-ink">reference</code>{" "}
          returns the same invoice, so a network retry never bills twice.
        </p>
        <p className="mt-2">Amounts are strings in XLM with up to 7 decimals, never floats.</p>
      </div>
    </div>
  );
}

// ---- API keys -------------------------------------------------------------------------
function ApiKeys() {
  const { data, error, loading, reload } = useApi("/api-keys");
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState(null);
  const keys = data?.data ?? [];
  const active = keys.filter((k) => !k.revoked_at).length;

  return (
    <Section
      title="API keys"
      actions={
        <button className="btn btn-outline btn-sm" onClick={() => setCreating(true)} disabled={active >= 10}>
          <Icon name="plus" className="h-3.5 w-3.5" /> Create secret key
        </button>
      }
    >
      <ErrorNote error={error} className="mb-3" />
      {loading && !data && <div className="py-10 text-center text-mute"><Spinner className="mx-auto" /></div>}
      {data && (
        <Table
          head={["Name", "Key", "Created", "Last used", { label: "", right: true }]}
          empty={
            keys.length === 0 && (
              <Empty
                icon={<Icon name="key" />}
                title="No API keys yet"
                body="A secret key lets your server create invoices and read payments. Keys work on testnet only and can be revoked at any time."
              />
            )
          }
        >
          {keys.map((k) => (
            <Row key={k.id}>
              <Cell className={k.revoked_at ? "text-mute" : "font-medium"}>{k.label || "Untitled key"}</Cell>
              <Cell mono muted>
                <span className={k.revoked_at ? "line-through" : ""}>{k.prefix}••••••••</span>
              </Cell>
              <Cell muted>{dateTime(k.created_at)}</Cell>
              <Cell muted>{k.last_used_at ? <span title={dateTime(k.last_used_at)}>{ago(k.last_used_at)}</span> : "Never"}</Cell>
              <Cell right>
                {k.revoked_at ? (
                  <span className="text-[12.5px] text-mute">Revoked {ago(k.revoked_at)}</span>
                ) : (
                  <button className="text-[13px] font-semibold text-bad hover:text-ink" onClick={() => setRevoking(k)}>Revoke</button>
                )}
              </Cell>
            </Row>
          ))}
        </Table>
      )}
      <CreateKey open={creating} onClose={() => setCreating(false)} onCreated={reload} />
      <RevokeKey apiKey={revoking} onClose={() => setRevoking(null)} onDone={reload} />
    </Section>
  );
}

function CreateKey({ open, onClose, onCreated }) {
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [made, setMade] = useState(null);
  useEffect(() => {
    if (open) {
      setLabel("");
      setError(null);
      setMade(null);
    }
  }, [open]);

  async function submit(e) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setMade(await api.post("/api-keys", { label: label.trim() || "Server key" }));
      onCreated();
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
      title={made ? "Copy your secret key" : "Create secret key"}
      footer={
        made ? (
          <button className="btn btn-primary btn-sm" onClick={onClose}>I've stored it</button>
        ) : (
          <>
            <button className="btn btn-outline btn-sm" onClick={onClose}>Cancel</button>
            <button className="btn btn-primary btn-sm" onClick={submit} disabled={busy}>
              {busy && <Spinner className="h-3.5 w-3.5" />} Create key
            </button>
          </>
        )
      }
    >
      {made ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-lg border border-line bg-mist px-3 py-2.5">
            <code className="min-w-0 flex-1 break-all font-mono text-[12.5px] text-ink">{made.secret}</code>
            <CopyButton value={made.secret} />
          </div>
          <p className="rounded-lg bg-[#fff6e5] px-3 py-2.5 text-[13px] leading-5 text-[#7a4b00]">
            This is the only time the full key is shown. {BRAND} keeps a hash, not the key. Put it in your server's environment, never in browser code or a repository.
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="label" htmlFor="key-label">Name</label>
            <input id="key-label" className="field" maxLength={60} placeholder="Shop backend" value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <p className="text-[12.5px] leading-5 text-slate">
            The key can create and read invoices, payments, links and transfers for this account. It cannot move funds: every transfer still needs your Freighter signature.
          </p>
          <ErrorNote error={error} />
        </form>
      )}
    </Modal>
  );
}

function RevokeKey({ apiKey, onClose, onDone }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => setError(null), [apiKey]);
  if (!apiKey) return null;
  return (
    <Modal
      open
      onClose={onClose}
      title="Revoke this key?"
      footer={
        <>
          <button className="btn btn-outline btn-sm" onClick={onClose}>Keep key</button>
          <button
            className="btn btn-dark btn-sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api.del(`/api-keys/${apiKey.id}`);
                toast(`“${apiKey.label || apiKey.prefix}” revoked`);
                onClose();
                onDone();
              } catch (e) {
                setError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <Spinner className="h-3.5 w-3.5" />} Revoke key
          </button>
        </>
      }
    >
      <p className="text-[14px] leading-6 text-slate">
        Requests signed with <span className="font-mono text-ink">{apiKey.prefix}…</span> start failing with 401 immediately. This cannot be undone.
      </p>
      <ErrorNote error={error} className="mt-3" />
    </Modal>
  );
}

// ---- webhooks -------------------------------------------------------------------------
function Webhooks() {
  const { merchant, setMerchant } = useMerchant();
  const toast = useToast();
  const { data, error, loading, reload, setData } = useApi("/webhooks");
  const [url, setUrl] = useState(merchant.webhook_url ?? "");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);
  const [reveal, setReveal] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [testing, setTesting] = useState(false);
  useLive(reload, ["webhook."]);

  // While anything is queued, poll as well: the worker retries on a timer.
  const inFlight = data?.deliveries.some((d) => d.status === "pending" || d.status === "retrying");
  const reloadRef = useRef(reload);
  reloadRef.current = reload;
  useEffect(() => {
    if (!inFlight) return;
    const t = setInterval(() => reloadRef.current(), 4000);
    return () => clearInterval(t);
  }, [inFlight]);

  const saved = merchant.webhook_url ?? "";
  const dirty = url.trim() !== saved;

  async function save(e) {
    e?.preventDefault();
    setSaving(true);
    setSaveError(null);
    try {
      const r = await api.patch("/me", { webhook_url: url.trim() });
      setMerchant(r.merchant);
      setUrl(r.merchant.webhook_url ?? "");
      toast(r.merchant.webhook_url ? "Webhook endpoint saved" : "Webhook endpoint removed");
      reload();
    } catch (err) {
      setSaveError(err);
    } finally {
      setSaving(false);
    }
  }

  async function sendTest() {
    setTesting(true);
    try {
      await api.post("/webhooks/test");
      toast("Test event queued");
      reload();
    } catch (err) {
      toast(err.message, "bad");
    } finally {
      setTesting(false);
    }
  }

  async function retry(d) {
    try {
      await api.post(`/webhooks/deliveries/${d.id}/retry`);
      toast("Retrying now");
      reload();
    } catch (err) {
      toast(err.message, "bad");
    }
  }

  return (
    <Section
      title="Webhooks"
      actions={
        <button className="btn btn-outline btn-sm" onClick={sendTest} disabled={!saved || testing || dirty} title={!saved ? "Save an endpoint first" : undefined}>
          {testing ? <Spinner className="h-3.5 w-3.5" /> : <Icon name="bolt" className="h-3.5 w-3.5" />} Send test event
        </button>
      }
    >
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form onSubmit={save} className="rounded-xl border border-line p-5">
          <label className="label" htmlFor="wh-url">Endpoint URL</label>
          <div className="flex gap-2">
            <input
              id="wh-url"
              className="field font-mono text-[12.5px]"
              placeholder="https://your-server.com/webhooks/strata"
              spellCheck={false}
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-sm shrink-0" disabled={!dirty || saving}>
              {saving && <Spinner className="h-3.5 w-3.5" />} Save
            </button>
          </div>
          <ErrorNote error={saveError} className="mt-3" />
          <p className="mt-3 text-[12.5px] leading-5 text-slate">
            {BRAND} POSTs every event to this URL: <span className="font-mono text-ink">invoice.paid</span>, <span className="font-mono text-ink">invoice.partially_paid</span>,{" "}
            <span className="font-mono text-ink">payment.unmatched</span>, <span className="font-mono text-ink">transfer.succeeded</span> and more. Non-2xx responses are retried 6 times over about 3 hours.
          </p>
        </form>

        <div className="rounded-xl border border-line p-5">
          <div className="label">Signing secret</div>
          {data ? (
            <div className="flex items-center gap-2">
              <code className="field flex min-w-0 items-center truncate bg-mist font-mono text-[12.5px]">
                {reveal ? data.secret : `whsec_${"•".repeat(24)}`}
              </code>
              <button className="btn btn-outline btn-sm shrink-0" onClick={() => setReveal((r) => !r)}>{reveal ? "Hide" : "Reveal"}</button>
              <CopyInline value={data.secret} className="h-8 w-8 shrink-0 border border-line" />
            </div>
          ) : (
            <div className="h-9 animate-pulse rounded-lg bg-mist" />
          )}
          <p className="mt-3 text-[12.5px] leading-5 text-slate">
            Each request carries <span className="font-mono text-ink">Strata-Signature: t=…,v1=…</span>, an HMAC-SHA256 of <span className="font-mono text-ink">t.body</span> with this secret. Recompute it and reject old timestamps.
          </p>
          <button className="mt-3 text-[13px] font-semibold text-brand hover:text-ink" onClick={() => setRotating(true)}>Roll secret…</button>
        </div>
      </div>

      <div className="mt-6">
        <div className="mb-2 flex items-center gap-2 text-[13.5px] font-semibold">
          Recent deliveries
          {inFlight && <Spinner className="h-3.5 w-3.5 text-mute" />}
        </div>
        <ErrorNote error={error} className="mb-3" />
        {loading && !data && <div className="py-10 text-center text-mute"><Spinner className="mx-auto" /></div>}
        {data && (
          <Table
            head={["Event", "Status", "Response", "Attempts", "Endpoint", "Created", { label: "", right: true }]}
            empty={
              data.deliveries.length === 0 && (
                <Empty
                  icon={<Icon name="webhook" />}
                  title="No deliveries yet"
                  body={saved ? "Send a test event, or take a payment: every event is delivered here with its response." : "Add an endpoint above and every event will be delivered to it, signed."}
                />
              )
            }
          >
            {data.deliveries.map((d) => (
              <Row key={d.id}>
                <Cell mono>{d.event_type}</Cell>
                <Cell><Badge meta={DELIVERY[d.status]} /></Cell>
                <Cell muted className="max-w-[220px] truncate">
                  <span title={d.last_error || undefined}>
                    {d.last_status ? `HTTP ${d.last_status}` : d.last_error || "—"}
                    {d.status === "retrying" && d.next_attempt_at && <span className="text-mute"> · next {ago(d.next_attempt_at)}</span>}
                  </span>
                </Cell>
                <Cell className="tabular">{d.attempts}</Cell>
                <Cell muted mono className="max-w-[220px] truncate">{d.url.replace(/^https?:\/\//, "")}</Cell>
                <Cell muted>{dateTime(d.created_at)}</Cell>
                <Cell right>
                  {(d.status === "failed" || d.status === "retrying") && (
                    <button className="text-[13px] font-semibold text-brand hover:text-ink" onClick={() => retry(d)}>Retry now</button>
                  )}
                </Cell>
              </Row>
            ))}
          </Table>
        )}
      </div>

      <RollSecret
        open={rotating}
        onClose={() => setRotating(false)}
        onDone={(secret) => {
          setData((d) => (d ? { ...d, secret } : d));
          setReveal(true);
        }}
      />
    </Section>
  );
}

function RollSecret({ open, onClose, onDone }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => setError(null), [open]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Roll signing secret?"
      footer={
        <>
          <button className="btn btn-outline btn-sm" onClick={onClose}>Cancel</button>
          <button
            className="btn btn-dark btn-sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await api.post("/webhooks/rotate-secret");
                onDone(r.secret);
                toast("New signing secret is active");
                onClose();
              } catch (e) {
                setError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <Spinner className="h-3.5 w-3.5" />} Roll secret
          </button>
        </>
      }
    >
      <p className="text-[14px] leading-6 text-slate">
        The old secret stops working at once. Every delivery from now on, including retries, is signed with the new one. Update your server first.
      </p>
      <ErrorNote error={error} className="mt-3" />
    </Modal>
  );
}
