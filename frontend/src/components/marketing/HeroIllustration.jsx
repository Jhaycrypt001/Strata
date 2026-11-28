import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { BRAND, NETWORK_LABEL } from "../../lib/brand.js";
import { LogoMark } from "./Logo.jsx";
import useLiveNetwork, { DASH, ago, fmtInt, fmtSeconds, fmtStroopsAsXlm, fmtXlm } from "./useLiveNetwork.js";

// Hero art: the hosted checkout on a phone (clearly an EXAMPLE) in front of a
// dashboard card that shows the real testnet, live.
//
// The example destination is a valid-checksum address that nobody holds a key
// for and that does not exist on testnet, so scanning the QR and paying fails
// safely instead of sending test XLM anywhere.

export const EXAMPLE = {
  merchant: "Lumen Roasters",
  initials: "LR",
  order: "Order #1042",
  amount: "25",
  memo: "ST-7K3MQ9XA",
  destination: "GDKZMQGVGGN47NTZ7ZWOCAJILBWWZVPBI4NYNNFPXGKJNQ7TZIFYNIMH",
};

export const EXAMPLE_SEP7 =
  "web+stellar:pay?" +
  new URLSearchParams({
    destination: EXAMPLE.destination,
    amount: EXAMPLE.amount,
    memo: EXAMPLE.memo,
    memo_type: "MEMO_TEXT",
    network_passphrase: "Test SDF Network ; September 2015",
    msg: EXAMPLE.order,
  })
    .toString()
    .replace(/\+/g, "%20");

const short = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;

function useQrSvg(text) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let live = true;
    QRCode.toString(text, {
      type: "svg",
      margin: 0,
      errorCorrectionLevel: "H",
      color: { dark: "#0b1b2f", light: "#0000" },
    })
      .then((s) => live && setSvg(s))
      .catch(() => live && setSvg(""));
    return () => {
      live = false;
    };
  }, [text]);
  return svg;
}

export function PhoneCheckout({ className = "" }) {
  const svg = useQrSvg(EXAMPLE_SEP7);
  return (
    <div className={`mk-phone ${className}`}>
      <div className="mk-phone-screen">
        <div className="flex items-center justify-between px-5 pt-4 text-[0.6875rem] font-semibold text-ink">
          <span className="tabular">9:41</span>
          <span className="inline-flex items-center gap-1" aria-hidden="true">
            <span className="h-[7px] w-[3px] rounded-[1px] bg-ink/80" />
            <span className="-ml-0.5 h-[9px] w-[3px] rounded-[1px] bg-ink/80" />
            <span className="-ml-0.5 h-[11px] w-[3px] rounded-[1px] bg-ink/80" />
            <span className="ml-1 h-[10px] w-[20px] rounded-[3px] border border-ink/70 p-[1.5px]">
              <span className="block h-full w-3/4 rounded-[1px] bg-ink/80" />
            </span>
          </span>
        </div>

        <div className="flex items-center justify-between px-4 pt-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[linear-gradient(135deg,#ffb636,#ff7a45)] text-[0.625rem] font-bold text-white">
              {EXAMPLE.initials}
            </span>
            <span className="text-[0.8125rem] font-semibold text-ink">{EXAMPLE.merchant}</span>
          </div>
          <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[0.5625rem] font-bold tracking-[0.08em] text-[#9a5b00] ring-1 ring-gold/40">
            EXAMPLE
          </span>
        </div>

        <div className="px-4 pt-4">
          <p className="text-[0.75rem] text-slate">{EXAMPLE.order}</p>
          <p className="mt-0.5 flex items-baseline gap-1.5 tabular">
            <span className="text-[1.875rem] font-semibold leading-none tracking-[-0.03em] text-ink">{EXAMPLE.amount}</span>
            <span className="text-[0.875rem] font-semibold text-slate">XLM</span>
          </p>
          <p className="mt-1 text-[0.6875rem] text-mute">Expires in 60 min · {NETWORK_LABEL}</p>
        </div>

        <div className="mx-4 mt-3 rounded-xl border border-line bg-white p-3 shadow-[0_1px_2px_rgba(11,27,47,0.05)]">
          <div className="relative mx-auto aspect-square w-[8.75rem]">
            <div className="h-full w-full [&>svg]:block [&>svg]:h-full [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
            <span className="absolute left-1/2 top-1/2 inline-flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-lg bg-white p-[3px]">
              <LogoMark className="h-full w-full" />
            </span>
          </div>
          <p className="mt-2 text-center text-[0.625rem] font-medium text-slate">Scan with a Stellar wallet (SEP-7)</p>
        </div>

        <dl className="mx-4 mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-[0.6875rem]">
          <dt className="text-mute">Memo</dt>
          <dd className="text-right font-mono font-medium text-ink">{EXAMPLE.memo}</dd>
          <dt className="text-mute">To</dt>
          <dd className="text-right font-mono text-ink">{short(EXAMPLE.destination)}</dd>
        </dl>

        <div className="mx-4 mt-3">
          <div className="flex h-9 items-center justify-center gap-2 rounded-lg bg-ink text-[0.75rem] font-semibold text-white">
            <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
              <rect x="1.5" y="3.5" width="13" height="10" rx="2" stroke="currentColor" strokeWidth="1.4" />
              <path d="M1.5 6.5h13" stroke="currentColor" strokeWidth="1.4" />
              <circle cx="11.5" cy="10" r="1" fill="currentColor" />
            </svg>
            Pay with Freighter
          </div>
          <p className="mt-2 text-center text-[0.625rem] text-slate">or send manually with the memo</p>
        </div>

        <div className="mt-auto flex items-center justify-center gap-1.5 border-t border-line py-2.5 text-[0.625rem] text-mute">
          Powered by
          <LogoMark className="h-3 w-3" />
          <span className="font-semibold tracking-[-0.02em] text-ink">{BRAND.toLowerCase()}</span>
          <span>· testnet</span>
        </div>
      </div>
    </div>
  );
}

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

const SIDEBAR = ["Home", "Invoices", "Payment links", "Payouts", "Recovery", "Webhooks", "Developers"];

export function LiveDashboardCard({ className = "" }) {
  const { status, network: n, stats } = useLiveNetwork();
  const now = useNow();
  const ledgers = n?.recent_ledgers ? [...n.recent_ledgers].reverse() : [];
  const max = Math.max(1, ...ledgers.map((l) => l.tx_count));

  return (
    <div className={`mk-dash ${className}`}>
      {/* Top bar on the same grid as the body, so the status sits clear of the
          phone that covers the sidebar column in the hero. */}
      <div className="grid h-11 grid-cols-[8.5rem_1fr] border-b border-line">
        <div className="flex items-center gap-2 border-r border-line px-3">
          <LogoMark className="h-5 w-5" />
          <span className="text-[0.8125rem] font-semibold tracking-[-0.02em] text-ink">{BRAND.toLowerCase()}</span>
        </div>
        <div className="flex min-w-0 items-center gap-3 px-4">
          <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[0.625rem] font-semibold text-[#9a5b00]">Testnet</span>
          <span className="inline-flex items-center gap-1.5 text-[0.6875rem] font-medium text-slate">
            <LiveDot status={status} />
            {status === "live" ? "Live from Horizon" : status === "loading" ? "Connecting…" : "Offline"}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-[8.5rem_1fr]">
        <nav className="border-r border-line bg-mist/60 px-2 py-3" aria-hidden="true">
          {SIDEBAR.map((s, i) => (
            <div
              key={s}
              className={`rounded-md px-2.5 py-1.5 text-[0.6875rem] font-medium ${i === 0 ? "bg-white text-brand shadow-[0_1px_2px_rgba(11,27,47,0.06)] ring-1 ring-line" : "text-slate"}`}
            >
              {s}
            </div>
          ))}
        </nav>

        <div className="@container min-w-0 p-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-[0.6875rem] font-medium text-slate">Latest ledger</p>
              <p className="mt-0.5 text-[1.5rem] font-semibold leading-none tracking-[-0.02em] text-ink tabular">
                {n ? `#${fmtInt(n.latest_ledger)}` : DASH}
              </p>
            </div>
            <p className="pb-0.5 text-[0.6875rem] text-mute tabular">{n ? `closed ${ago(n.closed_at, now)}` : ""}</p>
          </div>

          {/* A narrow card (xl screens below ~1400px) drops the third tile; the
              chart below already shows transactions per ledger. */}
          <div className="mt-3 grid grid-cols-2 gap-2 @[20rem]:grid-cols-3">
            <Tile label="Avg close" value={n ? fmtSeconds(n.avg_close_seconds) : DASH} />
            <Tile label="Base fee · XLM" value={n ? fmtStroopsAsXlm(n.base_fee_stroops).replace(/ XLM$/, "") : DASH} />
            <Tile label="Txs last ledger" value={n ? fmtInt(n.tx_last_ledger) : DASH} className="hidden @[20rem]:block" />
          </div>

          <div className="mt-3 rounded-lg border border-line p-3">
            <div className="flex items-center justify-between">
              <p className="text-[0.6875rem] font-medium text-ink">Transactions per ledger</p>
              <p className="text-[0.625rem] text-mute">last {ledgers.length || 10}</p>
            </div>
            <div className="mt-2 flex h-16 items-end gap-1.5">
              {ledgers.length
                ? ledgers.map((l) => (
                    <div key={l.sequence} className="flex h-full flex-1 items-end" title={`Ledger ${l.sequence}: ${l.tx_count} transactions`}>
                      <div
                        className="w-full rounded-[3px] bg-[linear-gradient(180deg,#1f5eff,#00c2a8)] transition-[height] duration-500"
                        style={{ height: `${Math.max(4, (l.tx_count / max) * 100)}%` }}
                      />
                    </div>
                  ))
                : (
                    <div className="flex h-full w-full items-center justify-center rounded-md bg-mist text-[0.625rem] text-mute">
                      {status === "loading" ? "Waiting for ledgers…" : "Network data unavailable"}
                    </div>
                  )}
            </div>
            {ledgers.length > 1 && (
              <div className="mt-1.5 flex justify-between text-[0.5625rem] text-mute tabular">
                <span>#{fmtInt(ledgers[0].sequence)}</span>
                <span>#{fmtInt(ledgers[ledgers.length - 1].sequence)}</span>
              </div>
            )}
          </div>

          <div className="mt-3 grid grid-cols-3 divide-x divide-line rounded-lg bg-mist/70 py-2">
            <Total label="Invoices paid" value={stats ? fmtInt(stats.invoices_paid) : DASH} />
            <Total label="XLM settled" value={stats ? fmtXlm(stats.xlm_settled) : DASH} />
            <Total label="Merchants" value={stats ? fmtInt(stats.merchants) : DASH} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function LiveDot({ status, className = "" }) {
  const tone = status === "live" ? "bg-ok" : status === "loading" ? "bg-gold" : "bg-mute";
  return (
    <span className={`relative inline-flex h-2 w-2 ${className}`} aria-hidden="true">
      {status === "live" && <span className="absolute inset-0 animate-ping rounded-full bg-ok/60 motion-reduce:hidden" />}
      <span className={`relative inline-flex h-2 w-2 rounded-full ${tone}`} />
    </span>
  );
}

function Tile({ label, value, className = "" }) {
  return (
    <div className={`rounded-lg border border-line px-2.5 py-2 ${className}`}>
      <p className="truncate text-[0.625rem] font-medium text-slate">{label}</p>
      <p className="mt-0.5 truncate text-[0.8125rem] font-semibold text-ink tabular">{value}</p>
    </div>
  );
}

function Total({ label, value }) {
  return (
    <div className="min-w-0 px-2.5">
      <p className="truncate text-[0.625rem] font-medium text-slate">{label}</p>
      <p className="mt-0.5 truncate text-[0.8125rem] font-semibold text-ink tabular">{value}</p>
    </div>
  );
}

export default function HeroIllustration() {
  return (
    <div className="relative">
      {/* xl+: phone in front of the live dashboard, whose sidebar column hides
          behind the phone; the card's width tracks the viewport so its right
          edge stays on the page */}
      <div className="relative hidden h-[35rem] xl:block">
        <LiveDashboardCard className="absolute left-[8.5rem] top-14 w-[clamp(25rem,calc(50vw-14.5rem),34rem)]" />
        <PhoneCheckout className="absolute left-0 top-0" />
      </div>
      {/* below xl the column is too narrow for both: the phone alone, centred */}
      <div className="flex justify-center xl:hidden">
        <PhoneCheckout />
      </div>
    </div>
  );
}
