import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useApi } from "../lib/api.js";
import { dateTime, PAYMENT_STATE, UNMATCHED_REASON } from "../lib/format.js";
import { BRAND } from "../lib/brand.js";
import { Badge, ErrorNote, Spinner, TxLink, Address, Empty } from "../components/ui.jsx";
import { useLive } from "./context.js";
import { PageHeader, Tabs, Table, Row, Cell, Amount, Pager, RefundModal } from "./shared.jsx";
import { Icon } from "./icons.jsx";

const STATES = [
  { value: "all", label: "All" },
  { value: "matched", label: "Succeeded" },
  { value: "unmatched", label: "Needs review" },
  { value: "refunded", label: "Refunded" },
  { value: "dismissed", label: "Dismissed" },
];
const LIMIT = 25;

export default function Payments() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const state = STATES.find((s) => s.value === params.get("state"))?.value ?? "all";
  const [offset, setOffset] = useState(0);
  const [refund, setRefund] = useState(null);
  useEffect(() => {
    document.title = `Payments · ${BRAND}`;
  }, []);
  useEffect(() => setOffset(0), [state]);

  const qs = new URLSearchParams({ limit: String(LIMIT), offset: String(offset) });
  if (state !== "all") qs.set("state", state);
  const { data, error, loading, reload } = useApi(`/payments?${qs}`);
  useLive(reload, ["payment.", "invoice.", "transfer."]);

  return (
    <div>
      <PageHeader
        title="Payments"
        sub="Every payment that reached your account on-chain, read straight from Horizon. Nothing here can be edited: it is the ledger."
      >
        <Tabs
          value={state}
          onChange={(v) => setParams(v === "all" ? {} : { state: v })}
          items={STATES.map((s) => ({ value: s.value, label: s.label }))}
        />
      </PageHeader>

      <ErrorNote error={error} className="mb-3" />
      {loading && !data && <div className="py-16 text-center text-mute"><Spinner className="mx-auto" /></div>}

      {data && (
        <>
          <Table
            head={["Amount", "Status", "Invoice", "From", "Memo", "Transaction", "Date", ""]}
            empty={
              data.data.length === 0 && (
                <Empty
                  icon={<Icon name="payments" />}
                  title={state === "all" ? "No payments yet" : `No ${STATES.find((s) => s.value === state).label.toLowerCase()} payments`}
                  body={state === "all" ? "Payments to your account show up here seconds after the ledger closes." : null}
                />
              )
            }
          >
            {data.data.map((p) => (
              <Row key={p.id} onClick={p.invoice_id ? () => navigate(`/dashboard/invoices/${p.invoice_id}`) : undefined}>
                <Cell>
                  <Amount value={p.amount} />
                  {p.asset !== "XLM" && <span className="ml-1 text-[12px] text-warn">{p.asset.split(":")[0]}</span>}
                </Cell>
                <Cell>
                  <span title={p.reason ? UNMATCHED_REASON[p.reason] : undefined}><Badge meta={PAYMENT_STATE[p.state]} /></span>
                </Cell>
                <Cell className="font-medium">{p.invoice_number ?? <span className="text-mute">—</span>}</Cell>
                <Cell><Address value={p.from} /></Cell>
                <Cell mono muted>{p.memo || "—"}</Cell>
                <Cell><TxLink hash={p.tx_hash} /></Cell>
                <Cell muted>{dateTime(p.ledger_at)}</Cell>
                <Cell right>
                  {p.state === "matched" && p.asset === "XLM" && (
                    <button
                      className="text-[13px] font-semibold text-brand hover:text-ink"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRefund(p);
                      }}
                    >
                      Refund
                    </button>
                  )}
                  {p.state === "unmatched" && (
                    <Link to="/dashboard/recovery" onClick={(e) => e.stopPropagation()} className="text-[13px] font-semibold text-brand hover:text-ink">
                      Resolve
                    </Link>
                  )}
                </Cell>
              </Row>
            ))}
          </Table>
          <Pager offset={offset} limit={LIMIT} hasMore={data.has_more} shown={data.data.length} onChange={setOffset} />
        </>
      )}
      <RefundModal payment={refund} onClose={() => setRefund(null)} onDone={reload} />
    </div>
  );
}
