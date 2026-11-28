import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import "../styles/marketing.css";
import { BRAND, EXPLORER, NETWORK_LABEL } from "../lib/brand.js";
import SiteHeader from "../components/marketing/SiteHeader.jsx";
import SiteFooter from "../components/marketing/SiteFooter.jsx";
import GradientCanvas from "../components/marketing/GradientCanvas.jsx";
import HeroIllustration, { EXAMPLE, LiveDot } from "../components/marketing/HeroIllustration.jsx";
import CodeWindow from "../components/marketing/CodeWindow.jsx";
import Globe from "../components/marketing/Globe.jsx";
import useLiveNetwork, { DASH, ago, fmtInt, fmtSeconds, fmtStroopsAsXlm, fmtXlm } from "../components/marketing/useLiveNetwork.js";
import {
  CheckoutIcon,
  HoverArrow,
  InvoiceIcon,
  KeyIcon,
  LayersIcon,
  LinkIcon,
  RecoveryIcon,
  ShieldIcon,
  SplitIcon,
  WalletIcon,
  WebhookIcon,
} from "../components/marketing/icons.jsx";

const SKEW = Math.tan((12 * Math.PI) / 180);
const ENV = BRAND.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
const API = typeof window === "undefined" ? "http://localhost:4000" : window.location.origin;

export default function Landing() {
  useHashScroll();
  return (
    <div className="overflow-x-clip bg-white text-ink">
      <Hero />
      <Standards />
      <Products />
      <Developers />
      <HowItMoves />
      <Network />
      <GetStarted />
      <SiteFooter />
    </div>
  );
}

// /#products etc. from the header: scroll once the section exists.
function useHashScroll() {
  const { hash, key } = useLocation();
  useEffect(() => {
    if (!hash) return;
    const el = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!el) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
  }, [hash, key]);
}

/* ------------------------------------------------------------------------------ */
/* 1 · Hero                                                                        */
/* ------------------------------------------------------------------------------ */

function Hero() {
  const sectionRef = useRef(null);
  const colRef = useRef(null);
  const [geo, setGeo] = useState(null);

  // The gradient must sit behind the whole text column (colour-burn over white
  // is invisible). Its bottom edge rises by tan(12deg) per pixel to the right,
  // so its height is the column bottom plus that rise at the column's right edge.
  useLayoutEffect(() => {
    const sec = sectionRef.current;
    const col = colRef.current;
    if (!sec || !col) return;
    const measure = () => {
      const s = sec.getBoundingClientRect();
      const c = col.getBoundingClientRect();
      const x0 = c.left - s.left;
      const x1 = c.right - s.left;
      const y0 = c.top - s.top;
      const y1 = c.bottom - s.top;
      const h = Math.ceil(y1 + 44 + x1 * SKEW);
      setGeo((prev) => {
        if (prev && prev.h === h && prev.zone.x1 === x1 + 8 && prev.zone.y0 === y0 - 28) return prev;
        return { h, zone: { x0: x0 - 32, y0: y0 - 28, x1: x1 + 8, y1: y1 + 20 } };
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(col);
    ro.observe(sec);
    return () => ro.disconnect();
  }, []);

  return (
    <section ref={sectionRef} className="relative isolate" style={geo ? { minHeight: geo.h } : undefined}>
      <div className="mk-hero-bg" style={{ height: geo ? geo.h : "100%" }} aria-hidden="true">
        <GradientCanvas zone={geo?.zone} header={72} />
      </div>
      <SiteHeader variant="overlay" />

      <div className="mk-container relative pb-16 pt-28 sm:pt-32 lg:pb-20 lg:pt-[10.5rem]">
        <div className="grid grid-cols-1 gap-14 lg:grid-cols-[minmax(0,36rem)_1fr] lg:gap-6">
          <div ref={colRef} className="relative lg:self-start">
            <h1 className="mk-h1">Payments infrastructure for the Stellar network</h1>
            <p className="mk-hero-sub mt-6 sm:mt-7">
              {BRAND} is the layer your payments settle on. Non-custodial invoices, payment links and hosted
              checkout; refunds and payouts from your own wallet; signed webhooks the moment funds land.
              Settlement is final in about 5 seconds.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-2 gap-y-3">
              <Link to="/signin" className="group btn btn-dark px-[1.125rem] py-[0.625rem]">
                Start now
                <HoverArrow className="!ml-0.5" />
              </Link>
              <Link
                to="/docs"
                className="group inline-flex items-center rounded-full px-[1.125rem] py-[0.625rem] text-[0.9375rem] font-semibold text-ink transition-colors hover:bg-white/25"
              >
                Read the docs
                <HoverArrow />
              </Link>
            </div>
          </div>

          <div className="relative lg:mt-1">
            <HeroIllustration />
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------ */
/* 2 · Open standards                                                              */
/* ------------------------------------------------------------------------------ */

const STANDARDS = [
  { name: "Stellar", note: "Settlement network" },
  { name: "Horizon", note: "Ledger API" },
  { name: "Freighter", note: "Browser wallet" },
  { name: "SEP-7", note: "Payment URIs", mono: true },
  { name: "SEP-10", note: "Wallet sign-in", mono: true },
  { name: "Friendbot", note: "Testnet funding" },
  { name: "Stellar Expert", note: "Block explorer" },
];

function Standards() {
  return (
    <section className="mk-container relative pb-8 pt-4 sm:pb-12" aria-labelledby="standards-title">
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-line ring-1 ring-line sm:grid-cols-4">
        <div className="col-span-2 bg-white p-5 sm:col-span-1 sm:p-6">
          <h2 id="standards-title" className="text-[0.9375rem] font-semibold text-ink">
            Built on open standards
          </h2>
          <p className="mt-1.5 text-[0.8125rem] leading-5 text-slate">
            No proprietary rails. Every payment is a plain Stellar transaction you can verify yourself.
          </p>
        </div>
        {STANDARDS.map((s, i) => (
          <div
            key={s.name}
            className={`flex flex-col justify-center bg-white px-5 py-6 sm:px-6 ${i === STANDARDS.length - 1 ? "col-span-2 sm:col-span-1" : ""}`}
          >
            <span
              className={`text-[1.25rem] font-semibold leading-none tracking-[-0.025em] text-ink/80 sm:text-[1.375rem] ${
                s.mono ? "font-mono tracking-[-0.04em]" : ""
              }`}
            >
              {s.name}
            </span>
            <span className="mt-2 text-[0.75rem] text-mute">{s.note}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------ */
/* 3 · Products                                                                    */
/* ------------------------------------------------------------------------------ */

const STATES = [
  ["PENDING", "bg-[#eef2f7] text-slate"],
  ["PARTIAL", "bg-gold/15 text-[#9a5b00]"],
  ["PAID", "bg-ok/12 text-ok"],
  ["OVERPAID", "bg-brand/10 text-brand"],
  ["UNDERPAID", "bg-warn/12 text-warn"],
  ["EXPIRED", "bg-mute/15 text-[#5b6676]"],
  ["CANCELLED", "bg-bad/10 text-bad"],
];
const stateTone = Object.fromEntries(STATES);

function StateChip({ s }) {
  return (
    <span className={`inline-flex items-center rounded-md px-1.5 py-[3px] font-mono text-[0.6875rem] font-semibold tracking-[0.02em] ${stateTone[s]}`}>
      {s}
    </span>
  );
}

function Mono({ children, dark = false }) {
  return (
    <code
      className={`rounded-md px-1.5 py-[3px] font-mono text-[0.75rem] ${
        dark ? "bg-white/10 text-[#cfe0f5]" : "bg-[#eef2f7] text-ink"
      }`}
    >
      {children}
    </code>
  );
}

const PRODUCTS = [
  {
    Icon: InvoiceIcon,
    title: "Invoices",
    body: (
      <>
        Every invoice gets its own memo code, like <Mono>{EXAMPLE.memo}</Mono>. Payments are matched by memo and the
        invoice moves through seven states.
      </>
    ),
    extra: (
      <div className="mt-4 flex flex-wrap gap-1.5">
        {STATES.map(([s]) => (
          <StateChip key={s} s={s} />
        ))}
      </div>
    ),
  },
  {
    Icon: LinkIcon,
    title: "Payment links",
    body: "A shareable URL for a fixed or open amount. Each visit opens a fresh invoice, so every payer gets their own memo and their own receipt.",
  },
  {
    Icon: CheckoutIcon,
    title: "Hosted checkout",
    body: "A checkout page for every invoice: a SEP-7 QR for mobile wallets, Pay with Freighter in one click, and manual-send details for everything else. It updates live when the payment lands.",
  },
  {
    Icon: SplitIcon,
    title: "Refunds, payouts and splits",
    body: "Refund a payment, pay out to anyone, or split one payout across up to 10 recipients in a single atomic transaction, signed in your own wallet. All of it lands, or none of it does.",
  },
  {
    Icon: RecoveryIcon,
    title: "Recovery queue",
    body: "Payments with a missing or mistyped memo don't vanish. They wait in a queue where you attach them to the right invoice or refund them to the sender.",
  },
  {
    Icon: WebhookIcon,
    title: "Signed webhooks and API keys",
    body: (
      <>
        Every event is signed with HMAC-SHA256 and retried with backoff for up to seven attempts. Your server talks to
        the API with secret keys that start with <Mono>sk_test_</Mono>.
      </>
    ),
  },
];

function Products() {
  return (
    <section id="products" className="mk-guides isolate scroll-mt-4 pb-20 pt-16 sm:pb-28 sm:pt-24">
      <div className="mk-container">
        <div className="max-w-3xl">
          <p className="mk-eyebrow">One settlement layer</p>
          <h2 className="mk-h2 mt-3 text-ink">A fully integrated suite of payment tools</h2>
          <p className="mk-lead mt-5 max-w-2xl">
            Bill a customer, take the payment, match it, refund it or pay it onward, all on the Stellar ledger. Your
            dashboard and your server see the same events at the same moment.
          </p>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {PRODUCTS.map(({ Icon, title, body, extra }) => (
            <div key={title} className="pl-4">
              <Icon className="h-8 w-8" />
              <h3 className="mk-rule mt-5 text-[1rem] font-semibold text-ink">{title}</h3>
              <p className="mt-2 text-[0.9375rem] leading-[1.6] text-slate">{body}</p>
              {extra}
            </div>
          ))}
        </div>

        <NonCustodial />
      </div>
    </section>
  );
}

function NonCustodial() {
  return (
    <div className="mt-16 grid grid-cols-1 items-center gap-8 overflow-hidden rounded-2xl bg-mist p-6 ring-1 ring-line sm:p-8 lg:grid-cols-[1fr_auto] lg:gap-12 lg:p-10">
      <div className="flex gap-4">
        <ShieldIcon className="mt-0.5 h-8 w-8 shrink-0" />
        <div>
          <h3 className="text-[1.125rem] font-semibold tracking-[-0.01em] text-ink">Non-custodial by design</h3>
          <p className="mt-2 max-w-xl text-[0.9375rem] leading-[1.6] text-slate">
            {BRAND} never holds your funds or your keys. Customers pay straight into your wallet. Refunds and payouts are
            built by {BRAND} and signed by you in Freighter, so nothing moves without your signature.
          </p>
        </div>
      </div>

      <div className="flex min-w-0 items-center justify-center gap-2 sm:gap-3" aria-label="Customer wallet pays your wallet directly">
        <WalletChip label="Customer" sub="wallet" />
        <div className="relative flex min-w-[5rem] flex-1 flex-col items-center sm:min-w-[9rem]">
          <span className="font-mono text-[0.6875rem] font-semibold text-ink tabular">{EXAMPLE.amount} XLM</span>
          <span className="mt-1 block h-px w-full bg-[linear-gradient(90deg,#00c2a8,#1f5eff,#7a3cff)]" />
          <span className="mt-1 text-[0.625rem] text-mute">memo {EXAMPLE.memo}</span>
          <svg viewBox="0 0 8 10" className="absolute right-[-3px] top-[1.05rem] h-2.5 w-2 text-violet" aria-hidden="true">
            <path d="M0 0l8 5-8 5z" fill="currentColor" />
          </svg>
        </div>
        <WalletChip label="You" sub="your wallet" accent />
      </div>
    </div>
  );
}

function WalletChip({ label, sub, accent }) {
  return (
    <div className={`flex shrink-0 flex-col items-center rounded-xl bg-white px-3 py-2.5 ring-1 sm:px-4 ${accent ? "ring-brand/30" : "ring-line"}`}>
      <WalletIcon className="h-5 w-5" />
      <span className="mt-1 text-[0.75rem] font-semibold text-ink">{label}</span>
      <span className="text-[0.625rem] text-mute">{sub}</span>
    </div>
  );
}

/* ------------------------------------------------------------------------------ */
/* 4 · Developers                                                                  */
/* ------------------------------------------------------------------------------ */

const CODE_TABS = [
  {
    name: "create-invoice.js",
    lang: "js",
    code: `import express from "express";

const app = express();

app.post("/checkout", async (req, res) => {
  const response = await fetch("${API}/v1/invoices", {
    method: "POST",
    headers: {
      Authorization: \`Bearer \${process.env.${ENV}_SECRET_KEY}\`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: "25",
      description: "Order #1042",
      reference: "order_1042",
      expires_in_minutes: 60,
    }),
  });

  const invoice = await response.json();
  // invoice.status       → "PENDING"
  // invoice.memo         → "${EXAMPLE.memo}"
  // invoice.checkout_url → "${API}/pay/chk_…"
  res.redirect(303, invoice.checkout_url);
});
`,
  },
  {
    name: "curl",
    lang: "sh",
    code: `curl ${API}/v1/invoices \\
  -H "Authorization: Bearer sk_test_..." \\
  -H "Content-Type: application/json" \\
  -d '{"amount":"25","description":"Order #1042","reference":"order_1042","expires_in_minutes":60}'

# 201 Created
{
  "id": "inv_…",
  "number": "INV-0001",
  "status": "PENDING",
  "amount": "25",
  "memo": "${EXAMPLE.memo}",
  "destination": "G…",
  "checkout_url": "${API}/pay/chk_…",
  "sep7_uri": "web+stellar:pay?destination=G…&amount=25&memo=${EXAMPLE.memo}…",
  "expires_at": "…"
}
`,
  },
  {
    name: "verify-webhook.js",
    lang: "js",
    code: `import crypto from "node:crypto";
import express from "express";

const app = express();

// ${BRAND}-Signature: t=<unix>,v1=<hex hmac_sha256(secret, t + "." + rawBody)>
app.post("/webhooks", express.raw({ type: "application/json" }), (req, res) => {
  const header = req.get("${BRAND}-Signature") ?? "";
  const { t, v1 = "" } = Object.fromEntries(header.split(",").map((p) => p.split("=")));

  const expected = crypto
    .createHmac("sha256", process.env.${ENV}_WEBHOOK_SECRET)
    .update(\`\${t}.\${req.body}\`)
    .digest("hex");

  const fresh = Math.abs(Date.now() / 1000 - Number(t)) < 300;
  const valid = v1.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(v1), Buffer.from(expected));
  if (!fresh || !valid) return res.sendStatus(400);

  const event = JSON.parse(req.body);
  // invoice.paid · invoice.partially_paid · invoice.overpaid · invoice.underpaid
  // invoice.expired · invoice.cancelled · payment.unmatched · transfer.succeeded
  if (event.type === "invoice.paid") fulfil(event.data.reference);
  res.sendStatus(200);
});
`,
  },
];

function Developers() {
  return (
    <section className="mk-skew-pad relative isolate text-white" aria-labelledby="dev-title">
      <div className="mk-skew-band" aria-hidden="true" />
      <div className="mk-container relative">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:gap-14">
          <div>
            <p className="mk-eyebrow mk-eyebrow-dark">Designed for developers</p>
            <h2 id="dev-title" className="mk-h2 mt-3 text-white">
              One call to bill. One signed webhook when it settles.
            </h2>
            <p className="mt-5 text-[1.0625rem] leading-[1.65] text-[#adbdcc]">
              Create an invoice from your server and get back everything a customer needs to pay: a hosted checkout
              URL, a SEP-7 URI and a memo code. When the payment lands on the ledger, {BRAND} matches it and posts a
              signed event to your endpoint.
            </p>
            <Link
              to="/docs"
              className="group mt-8 inline-flex items-center rounded-full bg-[#00d4b4] px-[1.125rem] py-[0.625rem] text-[0.9375rem] font-semibold text-night transition-colors hover:bg-white"
            >
              Read the docs
              <HoverArrow />
            </Link>
          </div>

          <CodeWindow tabs={CODE_TABS} className="min-w-0" />
        </div>

        <div className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:mt-16 lg:max-w-[46rem]">
          <DevCard
            Icon={LayersIcon}
            title={`Use ${BRAND} with your stack`}
            body="Plain HTTPS and JSON. Anything that can make a request and check an HMAC can take payments: Node, Python, Go, PHP or a shell script."
            to="/docs"
            cta="Read the docs"
          />
          <DevCard
            Icon={KeyIcon}
            title="Wallet sign-in with SEP-10"
            body="Merchants sign in by signing a one-time challenge transaction in Freighter. No passwords to leak: the account is the wallet."
            to="/signin"
            cta="Sign in with a wallet"
          />
        </div>
      </div>
    </section>
  );
}

function DevCard({ Icon, title, body, to, cta }) {
  return (
    <Link to={to} className="group mk-dark-card block p-5 sm:p-6">
      <Icon className="h-7 w-7" />
      <h3 className="mt-4 text-[0.9375rem] font-semibold text-white">{title}</h3>
      <p className="mt-1.5 text-[0.875rem] leading-[1.6] text-[#adbdcc]">{body}</p>
      <span className="mt-3 inline-flex items-center text-[0.875rem] font-semibold text-[#00d4b4]">
        {cta}
        <HoverArrow />
      </span>
    </Link>
  );
}

/* ------------------------------------------------------------------------------ */
/* 5 · How a payment moves                                                         */
/* ------------------------------------------------------------------------------ */

const STEPS = [
  {
    n: "01",
    title: "Create",
    body: "Your server creates an invoice. It gets a memo code, a checkout URL and a SEP-7 URI.",
    chips: (
      <>
        <Mono>POST /v1/invoices</Mono>
        <StateChip s="PENDING" />
      </>
    ),
  },
  {
    n: "02",
    title: "Pay",
    body: "The customer scans the QR, clicks Pay with Freighter, or sends XLM by hand with the memo.",
    chips: <Mono>memo {EXAMPLE.memo}</Mono>,
  },
  {
    n: "03",
    title: "Match",
    body: `${BRAND} reads every payment into your wallet and matches it by memo: short, exact or over.`,
    chips: (
      <>
        <StateChip s="PARTIAL" />
        <StateChip s="PAID" />
        <StateChip s="OVERPAID" />
      </>
    ),
  },
  {
    n: "04",
    title: "Notify",
    body: "A signed event reaches your server and the dashboard and checkout page update live.",
    chips: (
      <>
        <Mono>invoice.paid</Mono>
        <Mono>200 OK</Mono>
      </>
    ),
  },
];

function HowItMoves() {
  return (
    <section className="mk-guides isolate pb-20 pt-6 sm:pb-28 sm:pt-10" aria-labelledby="how-title">
      <div className="mk-container">
        <div className="max-w-3xl">
          <p className="mk-eyebrow">How a payment moves</p>
          <h2 id="how-title" className="mk-h2 mt-3 text-ink">
            From invoice to settled in one ledger close
          </h2>
          <p className="mk-lead mt-5 max-w-2xl">
            {BRAND} sits between your app and the ledger. It never touches the money: it watches your wallet, matches
            what arrives and tells your server.
          </p>
        </div>

        <ol className="relative mt-14 grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
          <span
            className="absolute left-0 right-0 top-[1.1875rem] hidden h-px bg-[linear-gradient(90deg,#00c2a8,#1f5eff_50%,#7a3cff)] lg:block"
            aria-hidden="true"
          />
          {STEPS.map((s) => (
            <li key={s.n} className="relative">
              <span className="relative inline-flex h-10 w-10 items-center justify-center rounded-full bg-white font-mono text-[0.8125rem] font-semibold text-ink ring-1 ring-line shadow-[0_2px_6px_rgba(11,27,47,0.06)]">
                {s.n}
              </span>
              <h3 className="mt-5 text-[1rem] font-semibold text-ink">{s.title}</h3>
              <p className="mt-2 text-[0.9375rem] leading-[1.6] text-slate">{s.body}</p>
              <div className="mt-4 flex flex-wrap gap-1.5">{s.chips}</div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------ */
/* 6 · Network (live)                                                              */
/* ------------------------------------------------------------------------------ */

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function Network() {
  const { status, network: n, stats } = useLiveNetwork();
  const now = useNow();
  const rows = (n?.recent_ledgers ?? []).slice(0, 6);

  return (
    <section id="network" className="relative isolate scroll-mt-4 overflow-hidden bg-night text-white" aria-labelledby="network-title">
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(50%_60%_at_80%_40%,rgba(31,94,255,0.18),transparent_70%),radial-gradient(40%_50%_at_10%_100%,rgba(0,212,180,0.10),transparent_70%)]"
        aria-hidden="true"
      />
      <div className="mk-container py-20 sm:py-28">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:gap-10">
          <div>
            <p className="mk-eyebrow mk-eyebrow-dark inline-flex items-center gap-2">
              <LiveDot status={status} />
              {status === "live" ? `Live on ${NETWORK_LABEL}` : status === "loading" ? `Connecting to ${NETWORK_LABEL}…` : `${NETWORK_LABEL} · offline`}
            </p>
            <h2 id="network-title" className="mk-h2 mt-3 max-w-xl text-white">
              The layer your payments settle on
            </h2>
            <p className="mt-5 max-w-xl text-[1.0625rem] leading-[1.65] text-[#adbdcc]">
              Every {BRAND} payment is an ordinary Stellar transaction, final the moment its ledger closes. These numbers
              come straight from Horizon and refresh every five seconds.
            </p>

            <dl className="mt-12 grid max-w-xl grid-cols-2 gap-x-8 gap-y-10 pl-4">
              <Stat label="Latest ledger" value={n ? fmtInt(n.latest_ledger) : DASH} />
              <Stat label="Average close" value={n ? fmtSeconds(n.avg_close_seconds) : DASH} />
              <Stat label="Base fee" value={n ? fmtStroopsAsXlm(n.base_fee_stroops) : DASH} small />
              <Stat label="Txs in last ledger" value={n ? fmtInt(n.tx_last_ledger) : DASH} />
            </dl>

            <div className="mt-12 rounded-xl p-5 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.08)] sm:p-6">
              <p className="text-[0.8125rem] font-semibold text-white">Settled through {BRAND}</p>
              <dl className="mt-4 grid grid-cols-3 gap-4">
                <Total label="Invoices paid" value={stats ? fmtInt(stats.invoices_paid) : DASH} />
                <Total label="XLM settled" value={stats ? fmtXlm(stats.xlm_settled) : DASH} />
                <Total label="Merchants" value={stats ? fmtInt(stats.merchants) : DASH} />
              </dl>
            </div>
            {status === "offline" && (
              <p className="mt-4 text-[0.8125rem] text-[#8ea2bb]">
                The {BRAND} API isn&apos;t answering right now, so live numbers show “{DASH}”. Nothing here is estimated.
              </p>
            )}
          </div>

          <div className="relative mx-auto w-full max-w-[30rem]">
            <Globe pulseKey={n?.latest_ledger} className="opacity-95" />
            <LedgerTicker rows={rows} now={now} status={status} />
          </div>
        </div>
      </div>
    </section>
  );
}

function Stat({ label, value, small }) {
  return (
    <div className="mk-rule">
      <dt className="sr-only">{label}</dt>
      <dd className={`font-semibold leading-none tracking-[-0.02em] text-white tabular ${small ? "text-[1.375rem] sm:text-[1.5rem]" : "text-[1.75rem] sm:text-[2rem]"}`}>
        {value}
      </dd>
      <dd className="mt-2 text-[0.875rem] text-[#adbdcc]" aria-hidden="true">
        {label}
      </dd>
    </div>
  );
}

function Total({ label, value }) {
  return (
    <div className="min-w-0">
      <dt className="text-[0.75rem] text-[#8ea2bb]">{label}</dt>
      <dd className="mt-1 truncate text-[1.125rem] font-semibold text-white tabular">{value}</dd>
    </div>
  );
}

function LedgerTicker({ rows, now, status }) {
  return (
    <div className="relative -mt-14 rounded-xl bg-[#0d2240]/85 p-1.5 shadow-[0_30px_60px_-20px_rgba(0,0,0,0.6)] ring-1 ring-white/10 backdrop-blur sm:mx-6 lg:-mt-20">
      <div className="flex items-center justify-between px-3 pb-1.5 pt-2">
        <p className="text-[0.75rem] font-semibold text-white">Ledgers closing now</p>
        <a
          href={EXPLORER}
          target="_blank"
          rel="noreferrer"
          className="group inline-flex items-center text-[0.75rem] font-medium text-[#00d4b4] hover:text-white"
        >
          Stellar Expert
          <HoverArrow />
        </a>
      </div>
      {rows.length ? (
        <ul className="grid grid-cols-1">
          {rows.map((l, i) => (
            <li key={l.sequence} className={`mk-row-in rounded-lg ${i === 0 ? "bg-white/[0.05]" : ""}`}>
              <a
                href={`${EXPLORER}/ledger/${l.sequence}`}
                target="_blank"
                rel="noreferrer"
                className="grid grid-cols-[1fr_auto_auto] items-center gap-3 px-3 py-2 text-[0.8125rem] hover:bg-white/[0.04]"
              >
                <span className="font-mono text-white tabular">#{fmtInt(l.sequence)}</span>
                <span className="text-[#adbdcc] tabular">
                  {l.tx_count} tx · {l.op_count} ops
                </span>
                <span className="w-14 text-right text-[#7d8fa9] tabular">{ago(l.closed_at, now)}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-3 pb-3 pt-1 text-[0.8125rem] text-[#8ea2bb]">
          {status === "loading" ? "Waiting for the next ledger…" : `No ledger data: the ${BRAND} API is offline.`}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------------ */
/* 7 · Get started + pricing                                                       */
/* ------------------------------------------------------------------------------ */

function GetStarted() {
  return (
    <section className="mk-guides isolate py-20 sm:py-28" aria-labelledby="cta-title">
      <div className="mk-container grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] lg:gap-16">
        <div>
          <h2 id="cta-title" className="mk-h2 text-ink">
            Ready to get started?
          </h2>
          <p className="mk-lead mt-5 max-w-lg">
            Sign in with your Stellar wallet, fund it from Friendbot, and take your first testnet payment. No forms, no
            approval queue.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-2 gap-y-3">
            <Link to="/signin" className="group btn btn-dark px-[1.125rem] py-[0.625rem]">
              Start now
              <HoverArrow className="!ml-0.5" />
            </Link>
            <Link
              to="/docs"
              className="group inline-flex items-center rounded-full px-[1.125rem] py-[0.625rem] text-[0.9375rem] font-semibold text-brand transition-colors hover:text-ink"
            >
              Read the docs
              <HoverArrow />
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 sm:gap-10">
          <div id="pricing" className="scroll-mt-24 pl-4">
            <ShieldIcon className="h-8 w-8" />
            <h3 className="mk-rule mt-5 text-[1rem] font-semibold text-ink">Free on testnet</h3>
            <p className="mt-2 text-[0.9375rem] leading-[1.6] text-slate">
              You pay only the Stellar network fee — 100 stroops (0.00001 XLM) per operation. {BRAND} never holds your
              funds.
            </p>
            <Link to="/docs" className="group mt-3 inline-flex items-center text-[0.9375rem] font-semibold text-brand hover:text-ink">
              How fees work
              <HoverArrow />
            </Link>
          </div>
          <div className="pl-4">
            <LayersIcon className="h-8 w-8" />
            <h3 className="mk-rule mt-5 text-[1rem] font-semibold text-ink">Start your integration</h3>
            <p className="mt-2 text-[0.9375rem] leading-[1.6] text-slate">
              Create an invoice with one API call, send customers to the hosted checkout, and verify webhooks in a few
              lines of code.
            </p>
            <Link to="/docs" className="group mt-3 inline-flex items-center text-[0.9375rem] font-semibold text-brand hover:text-ink">
              Read the docs
              <HoverArrow />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
