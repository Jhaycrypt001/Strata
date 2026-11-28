import { CopyInline, QR } from "../ui.jsx";
import { xlm } from "../../lib/format.js";
import { BRAND } from "../../lib/brand.js";
import Notice from "./Notice.jsx";

// SEP-7: the URI carries destination, exact amount due, memo and the testnet
// passphrase, so a scanning wallet fills in everything.
export function QrPay({ inv }) {
  return (
    <div>
      <div className="flex flex-col items-center rounded-lg border border-line bg-white px-5 pb-5 pt-6">
        <div className="rounded-lg border border-line p-3 shadow-[0_1px_2px_rgba(11,27,47,0.05)]">
          <QR value={inv.sep7_uri} size={196} />
        </div>
        <p className="mt-4 text-center text-[13.5px] leading-5 text-slate">
          Scan with a Stellar wallet that reads SEP-7 payment codes, such as LOBSTR. It fills in{" "}
          <span className="font-semibold text-ink tabular">{xlm(inv.amount_due)} XLM</span>, the destination and the memo.
        </p>
      </div>
      <a href={inv.sep7_uri} className="btn btn-outline mt-4 h-11 w-full rounded-lg text-[14.5px]">
        <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M6.5 3.5h-3v9h9v-3M9 2.5h4.5V7M13.5 2.5 7 9" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Open in wallet
      </a>
      <p className="mt-2.5 text-center text-[12.5px] text-mute">Make sure your wallet is on Stellar testnet.</p>
    </div>
  );
}

export function ManualPay({ inv }) {
  return (
    <div>
      <p className="text-[14px] leading-6 text-slate">
        Send XLM on Stellar testnet from any wallet or exchange with these exact details.
      </p>
      <dl className="mt-4 divide-y divide-line overflow-hidden rounded-lg border border-line">
        <Field label="Send to" value={inv.destination} mono wrap />
        <Field label="Amount" value={inv.amount_due} display={`${xlm(inv.amount_due, { min: 0 })} XLM`} />
        <Field label="Memo (text)" value={inv.memo} mono strong />
      </dl>
      <Notice tone="warn" title="The memo is required" className="mt-4">
        Put <span className="font-mono font-semibold">{inv.memo}</span> in the memo field. Without it {BRAND} can't match your
        payment to this invoice automatically, and the merchant has to find it by hand.
      </Notice>
    </div>
  );
}

function Field({ label, value, display, mono = false, wrap = false, strong = false }) {
  return (
    <div className="flex items-start gap-3 bg-white px-3.5 py-3">
      <div className="min-w-0 flex-1">
        <dt className="text-[12px] font-medium leading-4 text-mute">{label}</dt>
        <dd
          className={`mt-1 text-[14px] leading-5 text-ink ${mono ? "font-mono text-[13px]" : "tabular font-semibold"} ${
            wrap ? "break-all" : "truncate"
          } ${strong ? "font-semibold tracking-[0.02em]" : ""}`}
        >
          {display ?? value}
        </dd>
      </div>
      <CopyInline value={value} className="mt-2.5 shrink-0" />
    </div>
  );
}
