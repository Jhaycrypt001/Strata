import { useEffect, useState } from "react";
import { api, useApi } from "../lib/api.js";
import { xlm, dateOnly, stroops } from "../lib/format.js";
import { BRAND } from "../lib/brand.js";
import { ErrorNote, Spinner, Empty, Modal, CopyButton, CopyInline, QR, useToast } from "../components/ui.jsx";
import { useLive } from "./context.js";
import { PageHeader, Table, Row, Cell, Amount } from "./shared.jsx";
import { Icon } from "./icons.jsx";

// A payment link is a reusable checkout: every visit mints a fresh invoice
// with its own memo, so each payer is matched separately.
export default function Links() {
  const { data, error, loading, reload, setData } = useApi("/links");
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState(null);
  const toast = useToast();
  useEffect(() => {
    document.title = `Payment links · ${BRAND}`;
  }, []);
  useLive(reload, ["invoice."]);

  async function toggle(link) {
    setData((d) => ({ data: d.data.map((l) => (l.id === link.id ? { ...l, active: !l.active } : l)) }));
    try {
      await api.patch(`/links/${link.id}`, { active: !link.active });
      toast(link.active ? `“${link.title}” turned off` : `“${link.title}” is live again`);
    } catch (e) {
      toast(e.message, "bad");
      reload();
    }
  }

  return (
    <div>
      <PageHeader
        title="Payment links"
        sub="One link, any number of payers. Each visit opens a fresh invoice with its own memo, so every payment is matched on its own."
        actions={
          <button className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>
            <Icon name="plus" className="h-3.5 w-3.5" /> New payment link
          </button>
        }
      />
      <ErrorNote error={error} className="mb-3" />
      {loading && !data && <div className="py-16 text-center text-mute"><Spinner className="mx-auto" /></div>}

      {data && (
        <Table
          head={["Link", "Price", "Checkouts", "Paid", "Collected", "Created", { label: "Active", right: true }]}
          empty={
            data.data.length === 0 && (
              <Empty
                icon={<Icon name="link" />}
                title="No payment links yet"
                body="Share one in a bio, an email or a QR code on a counter. Fixed price or let the customer choose."
                action={<button className="btn btn-primary btn-sm" onClick={() => setCreating(true)}>Create a link</button>}
              />
            )
          }
        >
          {data.data.map((l) => (
            <Row key={l.id}>
              <Cell className="max-w-[340px]">
                <div className={`truncate font-semibold ${l.active ? "" : "text-mute"}`}>{l.title}</div>
                <div className="flex items-center gap-1 font-mono text-[12px] text-slate">
                  <a href={`/l/${l.slug}`} target="_blank" rel="noreferrer" className="truncate hover:text-brand hover:underline">
                    {l.url.replace(/^https?:\/\//, "")}
                  </a>
                  <CopyInline value={l.url} />
                </div>
              </Cell>
              <Cell>{l.amount ? <Amount value={l.amount} /> : <span className="text-slate">Customer chooses</span>}</Cell>
              <Cell className="tabular">{l.invoices}</Cell>
              <Cell className="tabular">{l.paid}</Cell>
              <Cell><Amount value={l.volume} strong={false} /></Cell>
              <Cell muted>{dateOnly(l.created_at)}</Cell>
              <Cell right>
                <Switch on={l.active} onChange={() => toggle(l)} label={`${l.active ? "Turn off" : "Turn on"} ${l.title}`} />
              </Cell>
            </Row>
          ))}
        </Table>
      )}

      <CreateLink
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(l) => {
          setCreating(false);
          setCreated(l);
          reload();
        }}
      />
      <Modal
        open={!!created}
        onClose={() => setCreated(null)}
        title="Your link is live"
        footer={<button className="btn btn-primary btn-sm" onClick={() => setCreated(null)}>Done</button>}
      >
        {created && (
          <div className="flex flex-col items-center gap-4 text-center">
            <QR value={created.url} size={168} />
            <div>
              <div className="text-[15px] font-semibold">{created.title}</div>
              <div className="text-[13px] text-slate">{created.amount ? `${xlm(created.amount)} XLM` : "Customer enters the amount"}</div>
            </div>
            <div className="flex w-full items-center gap-2 rounded-lg border border-line bg-mist px-3 py-2">
              <span className="min-w-0 flex-1 truncate text-left font-mono text-[12.5px]">{created.url}</span>
              <CopyButton value={created.url} />
            </div>
            <a href={`/l/${created.slug}`} target="_blank" rel="noreferrer" className="text-[13px] font-semibold text-brand hover:text-ink">
              Open the checkout ↗
            </a>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Switch({ on, onChange, label }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${on ? "bg-brand" : "bg-[#cfd6df]"}`}
    >
      <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${on ? "translate-x-[18px]" : "translate-x-0.5"}`} />
    </button>
  );
}

function CreateLink({ open, onClose, onCreated }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [fixed, setFixed] = useState(true);
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (open) {
      setTitle("");
      setDescription("");
      setFixed(true);
      setAmount("");
      setError(null);
    }
  }, [open]);

  async function submit(e) {
    e?.preventDefault();
    if (!title.trim()) return setError("Give the link a title. Buyers see it on the checkout page.");
    if (fixed) {
      const s = stroops(amount);
      if (s === null || s <= 0n) return setError("Enter a price in XLM, or let the customer choose.");
    }
    setBusy(true);
    setError(null);
    try {
      const body = { title: title.trim(), description: description.trim() };
      if (fixed) body.amount = amount.replace(/,/g, "").trim();
      onCreated(await api.post("/links", body));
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
      title="New payment link"
      footer={
        <>
          <button className="btn btn-outline btn-sm" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary btn-sm" onClick={submit} disabled={busy}>
            {busy && <Spinner className="h-3.5 w-3.5" />} Create link
          </button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="label" htmlFor="ln-title">Title</label>
          <input id="ln-title" className="field" maxLength={80} placeholder="Coffee beans, 250 g" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="ln-desc">Description <span className="font-normal text-mute">· optional</span></label>
          <input id="ln-desc" className="field" maxLength={200} placeholder="Roasted this week in Lagos" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <fieldset>
          <legend className="label">Price</legend>
          <div className="grid grid-cols-2 gap-2">
            {[
              [true, "Fixed amount", "Same price for everyone"],
              [false, "Customer chooses", "Tips, donations, top-ups"],
            ].map(([v, t, d]) => (
              <button
                type="button"
                key={t}
                onClick={() => setFixed(v)}
                className={`rounded-lg border px-3 py-2.5 text-left ${fixed === v ? "border-brand shadow-[0_0_0_1px_var(--color-brand)]" : "border-line hover:border-[#c9d1dc]"}`}
              >
                <div className="text-[13.5px] font-semibold">{t}</div>
                <div className="text-[12px] text-slate">{d}</div>
              </button>
            ))}
          </div>
        </fieldset>
        {fixed && (
          <div>
            <label className="label" htmlFor="ln-amount">Amount</label>
            <div className="relative">
              <input id="ln-amount" className="field tabular pr-14" inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-mute">XLM</span>
            </div>
          </div>
        )}
        <ErrorNote error={error} />
        <button type="submit" className="hidden" />
      </form>
    </Modal>
  );
}
