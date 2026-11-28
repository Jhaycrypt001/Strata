import { Fragment, useEffect, useState } from "react";
import { useApi } from "../lib/api.js";
import { xlm, dateTime, stroops, fromStroops, TRANSFER_STATUS } from "../lib/format.js";
import { BRAND } from "../lib/brand.js";
import { Badge, ErrorNote, Spinner, TxLink, Address, Empty } from "../components/ui.jsx";
import { useLive, useMerchant } from "./context.js";
import { PageHeader, Section, Table, Row, Cell, Amount, StepButton, useTransfer } from "./shared.jsx";
import { Icon } from "./icons.jsx";

const MAX_SPLIT = 10;
const FEE_PER_OP = 10_000n; // stroops; Strata's fee ceiling per operation (0.001 XLM)
const isAddress = (a) => /^G[A-Z2-7]{55}$/.test(a);
const bytes = (s) => new TextEncoder().encode(s).length;
const blank = () => ({ destination: "", amount: "" });

export default function Transfers() {
  const { merchant, balance } = useMerchant();
  const history = useApi("/transfers");
  const t = useTransfer();
  const [mode, setMode] = useState("payout");
  const [rows, setRows] = useState([blank()]);
  const [memo, setMemo] = useState("");
  const [evenTotal, setEvenTotal] = useState("");
  const [formError, setFormError] = useState(null);
  useEffect(() => {
    document.title = `Payouts & splits · ${BRAND}`;
  }, []);
  useLive(history.reload, ["transfer."]);

  function switchMode(m) {
    setMode(m);
    setFormError(null);
    t.reset();
    setRows((r) => (m === "payout" ? [r[0] ?? blank()] : r.length >= 2 ? r : [r[0] ?? blank(), blank()]));
  }
  const update = (i, k, v) => setRows((r) => r.map((row, j) => (j === i ? { ...row, [k]: k === "destination" ? v.trim() : v } : row)));

  function divideEvenly() {
    const total = stroops(evenTotal);
    if (total === null || total <= 0n) return setFormError("Enter the total you want to split, in XLM.");
    const n = BigInt(rows.length);
    const each = total / n;
    const rest = total - each * n;
    setRows((r) => r.map((row, i) => ({ ...row, amount: fromStroops(each + (i === 0 ? rest : 0n)) })));
    setFormError(null);
  }

  const amounts = rows.map((r) => stroops(r.amount));
  const total = amounts.reduce((a, s) => a + (s ?? 0n), 0n);
  const fee = FEE_PER_OP * BigInt(rows.length);
  const spendable = balance?.exists ? stroops(balance.spendable) : 0n;
  const over = balance && total + fee > spendable;
  const memoBytes = bytes(memo);

  async function send() {
    setFormError(null);
    for (const [i, r] of rows.entries()) {
      const who = rows.length > 1 ? `Recipient ${i + 1}: ` : "";
      if (!isAddress(r.destination)) return setFormError(`${who}enter a Stellar public key (G…, 56 characters).`);
      if (r.destination === merchant.address) return setFormError(`${who}that's your own account.`);
      if (amounts[i] === null || amounts[i] <= 0n) return setFormError(`${who}enter an amount in XLM (up to 7 decimals).`);
    }
    if (new Set(rows.map((r) => r.destination)).size !== rows.length) return setFormError("Each recipient can appear only once.");
    if (memoBytes > 28) return setFormError("A Stellar text memo is at most 28 bytes.");
    const body = {
      kind: mode,
      recipients: rows.map((r) => ({ destination: r.destination, amount: r.amount.replace(/,/g, "").trim() })),
    };
    if (memo.trim()) body.memo = memo.trim();
    const done = await t.run(body);
    if (done) history.reload();
  }

  function again() {
    t.reset();
    setRows(mode === "payout" ? [blank()] : [blank(), blank()]);
    setMemo("");
    setEvenTotal("");
  }

  return (
    <div>
      <PageHeader
        title="Payouts & splits"
        sub="Send XLM from your account. Strata builds the exact transaction, you approve it in Freighter, and Strata checks the signed copy is byte-for-byte what it built before relaying it."
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="rounded-xl border border-line">
          <div className="flex border-b border-line">
            {[
              ["payout", "Payout", "One recipient", "transfer"],
              ["split", "Split", `2–${MAX_SPLIT} recipients, one transaction`, "split"],
            ].map(([v, l, d, ic]) => (
              <button
                key={v}
                onClick={() => switchMode(v)}
                disabled={t.busy}
                className={`flex flex-1 items-center gap-3 px-5 py-3.5 text-left first:border-r first:border-line ${mode === v ? "bg-white shadow-[inset_0_-2px_0_var(--color-brand)]" : "bg-[#fbfcfe] text-slate hover:text-ink"}`}
              >
                <Icon name={ic} className={`h-4 w-4 ${mode === v ? "text-brand" : ""}`} />
                <span>
                  <span className="block text-[14px] font-semibold">{l}</span>
                  <span className="block text-[12px] text-slate">{d}</span>
                </span>
              </button>
            ))}
          </div>

          {t.step === "done" ? (
            <div className="px-6 py-10 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#e7f7ef] text-ok">
                <Icon name="check" className="h-5 w-5" />
              </div>
              <div className="mt-3 text-[18px] font-semibold">
                {xlm(t.result.total)} XLM sent to {t.result.recipients.length} {t.result.recipients.length === 1 ? "recipient" : "recipients"}
              </div>
              <div className="mt-1 flex items-center justify-center gap-2 text-[13px] text-slate">
                Confirmed on the ledger · <TxLink hash={t.result.tx_hash} />
              </div>
              <button className="btn btn-outline btn-sm mt-5" onClick={again}>Send another</button>
            </div>
          ) : (
            <div className="space-y-5 p-5">
              <div>
                <div className="mb-1.5 grid grid-cols-[minmax(0,1fr)_150px_28px] gap-2 text-[12.5px] font-semibold text-slate">
                  <span>Recipient address</span>
                  <span>Amount</span>
                  <span />
                </div>
                <div className="space-y-2">
                  {rows.map((r, i) => {
                    const badAddr = r.destination && !isAddress(r.destination);
                    const badAmt = r.amount && amounts[i] === null;
                    return (
                      <div key={i} className="grid grid-cols-[minmax(0,1fr)_150px_28px] items-center gap-2">
                        <input
                          className={`field font-mono text-[12.5px] ${badAddr ? "border-bad" : ""}`}
                          placeholder="G…"
                          spellCheck={false}
                          autoComplete="off"
                          value={r.destination}
                          disabled={t.busy}
                          onChange={(e) => update(i, "destination", e.target.value)}
                          aria-label={`Recipient ${i + 1} address`}
                        />
                        <div className="relative">
                          <input
                            className={`field tabular pr-11 ${badAmt ? "border-bad" : ""}`}
                            inputMode="decimal"
                            placeholder="0.00"
                            value={r.amount}
                            disabled={t.busy}
                            onChange={(e) => update(i, "amount", e.target.value)}
                            aria-label={`Recipient ${i + 1} amount`}
                          />
                          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] font-semibold text-mute">XLM</span>
                        </div>
                        {mode === "split" && rows.length > 2 ? (
                          <button
                            className="flex h-7 w-7 items-center justify-center rounded text-mute hover:bg-mist hover:text-bad"
                            onClick={() => setRows((x) => x.filter((_, j) => j !== i))}
                            aria-label={`Remove recipient ${i + 1}`}
                            disabled={t.busy}
                          >
                            ×
                          </button>
                        ) : (
                          <span />
                        )}
                      </div>
                    );
                  })}
                </div>
                {mode === "split" && (
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <button
                      className="text-[13px] font-semibold text-brand hover:text-ink disabled:text-mute"
                      disabled={rows.length >= MAX_SPLIT || t.busy}
                      onClick={() => setRows((r) => [...r, blank()])}
                    >
                      + Add recipient {rows.length >= MAX_SPLIT && `(max ${MAX_SPLIT})`}
                    </button>
                    <span className="h-4 w-px bg-line" />
                    <div className="flex items-center gap-2">
                      <input
                        className="field h-8 w-[120px] tabular text-[13px]"
                        inputMode="decimal"
                        placeholder="Total XLM"
                        value={evenTotal}
                        onChange={(e) => setEvenTotal(e.target.value)}
                        aria-label="Total to divide evenly"
                      />
                      <button className="btn btn-outline btn-sm" onClick={divideEvenly} disabled={t.busy}>Divide evenly</button>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-baseline justify-between">
                  <label className="label" htmlFor="tr-memo">Memo <span className="font-normal text-mute">· optional, visible on-chain</span></label>
                  <span className={`text-[12px] tabular ${memoBytes > 28 ? "font-semibold text-bad" : "text-mute"}`}>{memoBytes}/28 bytes</span>
                </div>
                <input id="tr-memo" className="field" placeholder={mode === "split" ? "Revenue share, November" : "Supplier invoice 118"} value={memo} disabled={t.busy} onChange={(e) => setMemo(e.target.value)} />
              </div>

              <div className="rounded-lg bg-mist px-4 py-3 text-[13px]">
                <div className="flex justify-between">
                  <span className="text-slate">Total to recipients</span>
                  <span className="tabular font-semibold">{xlm(fromStroops(total))} XLM</span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-slate">Network fee (at most)</span>
                  <span className="tabular">{xlm(fromStroops(fee), { min: 3 })} XLM</span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-slate">Available to send</span>
                  <span className={`tabular ${over ? "font-semibold text-bad" : ""}`}>{balance ? `${xlm(balance.spendable)} XLM` : "—"}</span>
                </div>
              </div>

              <ErrorNote error={formError || t.error} />
              {over && !formError && !t.error && (
                <ErrorNote error="That is more than you can spend: Stellar keeps a minimum balance on every account." />
              )}

              <div className="flex flex-wrap items-center gap-3">
                <StepButton step={t.step} idle={mode === "split" ? `Sign split for ${xlm(fromStroops(total))} XLM` : "Review & sign in Freighter"} onClick={send} disabled={over} />
                {t.step === "signing" && <span className="text-[12.5px] text-slate">Check the recipients and amounts in the Freighter window.</span>}
              </div>
            </div>
          )}
        </div>

        <aside className="space-y-4">
          <div className="rounded-xl border border-line bg-[#fbfcfe] p-5 text-[13px] leading-5 text-slate">
            <div className="mb-2 text-[13px] font-semibold text-ink">How it stays safe</div>
            <ol className="space-y-2.5">
              <li><b className="text-ink">1. Strata builds</b> the transaction from your account, looking up each recipient. New accounts get a create-account operation (1 XLM minimum).</li>
              <li><b className="text-ink">2. Freighter signs.</b> Your key never leaves the wallet. Strata cannot move funds on its own.</li>
              <li><b className="text-ink">3. Strata verifies</b> the signed transaction hashes to exactly what it built, then submits it. {mode === "split" && "A split is one transaction: every recipient is paid, or none are."}</li>
            </ol>
          </div>
        </aside>
      </div>

      <Section title="History">
        <History {...history} />
      </Section>
    </div>
  );
}

const KIND = { payout: "Payout", refund: "Refund", split: "Split" };

function History({ data, error, loading }) {
  const [open, setOpen] = useState(null);
  if (error) return <ErrorNote error={error} />;
  if (loading && !data) return <div className="py-10 text-center text-mute"><Spinner className="mx-auto" /></div>;
  if (!data) return null;
  if (data.data.length === 0) {
    return <Empty icon={<Icon name="transfer" />} title="Nothing sent yet" body="Payouts, splits and refunds you sign appear here with their transaction." />;
  }
  return (
    <Table head={["Amount", "Type", "Status", "To", "Memo", "Transaction", "Date"]}>
      {data.data.map((t) => (
        <Fragment key={t.id}>
          <Row onClick={t.recipients.length > 1 ? () => setOpen(open === t.id ? null : t.id) : undefined}>
            <Cell><Amount value={t.total} /></Cell>
            <Cell>{KIND[t.kind]}</Cell>
            <Cell>
              <span title={t.error || undefined}><Badge meta={TRANSFER_STATUS[t.status]} /></span>
            </Cell>
            <Cell>
              {t.recipients.length === 1 ? (
                <Address value={t.recipients[0].destination} />
              ) : (
                <span className="text-[13px] font-medium text-brand">{t.recipients.length} recipients {open === t.id ? "▴" : "▾"}</span>
              )}
            </Cell>
            <Cell muted className="max-w-[180px] truncate">{t.memo || "—"}</Cell>
            <Cell><TxLink hash={t.tx_hash} /></Cell>
            <Cell muted>{dateTime(t.submitted_at || t.created_at)}</Cell>
          </Row>
          {open === t.id && (
            <tr className="bg-[#fafbfd]">
              <td colSpan={7} className="px-0 py-2">
                <ul className="space-y-1 pl-6">
                  {t.recipients.map((r) => (
                    <li key={r.destination} className="flex items-center gap-4 text-[13px]">
                      <Address value={r.destination} n={6} />
                      <span className="tabular w-[130px] text-right">{xlm(r.amount)} XLM</span>
                      {r.creates_account && <span className="text-[11.5px] font-semibold text-teal">New account created</span>}
                    </li>
                  ))}
                </ul>
              </td>
            </tr>
          )}
          {t.status === "failed" && t.error && (
            <tr>
              <td colSpan={7} className="pb-2 text-[12px] text-bad">{t.error}</td>
            </tr>
          )}
        </Fragment>
      ))}
    </Table>
  );
}
