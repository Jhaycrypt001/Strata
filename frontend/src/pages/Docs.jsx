import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BRAND } from "../lib/brand.js";
import { C, Callout, CodePanel, DocsHeader, DocsNav, Endpoint, Example, Params, Section, Table, Variants, useScrollSpy } from "../components/docs/DocsKit.jsx";
import * as S from "../components/docs/samples.js";
import "../components/docs/docs.css";

// ---- shared bits for the examples -------------------------------------------------------

const BASE = "http://localhost:4000/v1";
const KEY = `$${BRAND.toUpperCase()}_KEY`;
const SIG = `${BRAND}-Signature`;
const COOKIE = `${BRAND.toLowerCase()}_session`;
const j = (s) => JSON.parse(s);
const pretty = (o) => JSON.stringify(o, null, 2);

function curl(method, path, { body, query, auth = true } = {}) {
  const url = `${BASE}${path}`;
  let first = `curl ${url}`;
  if (method === "GET" && query) first = `curl -G ${url}`;
  else if (method === "POST" && !body) first = `curl -X POST ${url}`;
  else if (method === "PATCH" || method === "DELETE") first = `curl -X ${method} ${url}`;
  const lines = [first];
  if (auth) lines.push(`  -H "Authorization: Bearer ${KEY}"`);
  if (body) {
    lines.push(`  -H "Content-Type: application/json"`);
    lines.push(`  -d '${pretty(body).replace(/\n/g, "\n  ")}'`);
  }
  for (const q of query ?? []) lines.push(`  -d ${q}`);
  return lines.join(" \\\n");
}

const INV = j(S.invoice);
const PARTIAL = j(S.invoiceRetrieve);
const CANCELLED = j(S.invoiceCancel);
const ATTACH = j(S.attach);
const PAYOUT = j(S.payout);
const REFUND = j(S.refund);
const SPLIT = j(S.split);
const LINK = j(S.link);
const LINKS = j(S.linkList);
const OFF_LINK = LINKS.data.find((l) => !l.active);
const EVENT = j(S.webhookEvent);
const WH = j(S.webhookHeaders);

// ---- navigation -------------------------------------------------------------------------

const NAV = [
  {
    title: "Getting started",
    items: [
      { id: "introduction", label: "Introduction" },
      { id: "authentication", label: "Authentication", sub: [{ id: "wallet-sign-in", label: "Wallet sign-in (SEP-10)" }] },
      { id: "errors", label: "Errors" },
    ],
  },
  {
    title: "Taking payments",
    items: [
      {
        id: "invoices",
        label: "Invoices",
        sub: [
          { id: "create-invoice", label: "Create an invoice" },
          { id: "list-invoices", label: "List invoices" },
          { id: "retrieve-invoice", label: "Retrieve an invoice" },
          { id: "cancel-invoice", label: "Cancel an invoice" },
          { id: "invoice-lifecycle", label: "Status lifecycle" },
        ],
      },
      {
        id: "checkout",
        label: "Hosted checkout",
        sub: [
          { id: "sep7", label: "SEP-7 payment URI" },
          { id: "memo-matching", label: "Memo matching" },
          { id: "checkout-endpoints", label: "Public endpoints" },
        ],
      },
      {
        id: "payments",
        label: "Payments",
        sub: [
          { id: "list-payments", label: "List payments" },
          { id: "unmatched", label: "Recovery queue" },
          { id: "attach-payment", label: "Attach or dismiss" },
        ],
      },
      {
        id: "links",
        label: "Payment links",
        sub: [
          { id: "create-link", label: "Create a link" },
          { id: "list-links", label: "List links" },
          { id: "update-link", label: "Turn a link off" },
        ],
      },
    ],
  },
  {
    title: "Sending money",
    items: [
      {
        id: "transfers",
        label: "Transfers",
        sub: [
          { id: "create-transfer", label: "Prepare a transfer" },
          { id: "submit-transfer", label: "Sign and submit" },
          { id: "list-transfers", label: "List transfers" },
        ],
      },
    ],
  },
  {
    title: "Notifications",
    items: [
      {
        id: "webhooks",
        label: "Webhooks",
        sub: [
          { id: "event-types", label: "Event types" },
          { id: "verify-signatures", label: "Verify signatures" },
          { id: "retries", label: "Retries" },
          { id: "manage-webhooks", label: "Manage deliveries" },
        ],
      },
      { id: "event-stream", label: "Live event stream" },
    ],
  },
  { title: "More", items: [{ id: "more-endpoints", label: "Account & utilities" }] },
];

const IDS = NAV.flatMap((g) => g.items.flatMap((it) => [it.id, ...(it.sub ?? []).map((s) => s.id)]));

// ---- page -------------------------------------------------------------------------------

export default function Docs() {
  const [menu, setMenu] = useState(false);
  const ids = useMemo(() => IDS, []);
  const active = useScrollSpy(ids);

  useEffect(() => {
    document.title = `API reference · ${BRAND} Docs`;
  }, []);
  useEffect(() => {
    document.body.style.overflow = menu ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menu]);

  return (
    <div className="min-h-screen bg-white">
      <DocsHeader onMenu={() => setMenu((m) => !m)} menuOpen={menu} />

      {menu && (
        <div id="docs-nav" className="fixed inset-x-0 bottom-0 top-14 z-30 overflow-y-auto bg-white px-4 py-6 lg:hidden">
          <DocsNav groups={NAV} active={active} onNavigate={() => setMenu(false)} />
          <div className="mt-8 flex gap-2 border-t border-line pt-5 md:hidden">
            <Link to="/" className="btn btn-outline btn-sm">
              Home
            </Link>
            <Link to="/dashboard" className="btn btn-outline btn-sm">
              Dashboard
            </Link>
            <Link to="/signin" className="btn btn-dark btn-sm">
              Sign in
            </Link>
          </div>
        </div>
      )}

      <div className="mx-auto flex max-w-[1440px]">
        <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-[260px] shrink-0 overflow-y-auto border-r border-line px-4 py-8 lg:block">
          <DocsNav groups={NAV} active={active} />
        </aside>

        <main className="min-w-0 flex-1 px-4 pb-32 pt-10 sm:px-8 lg:px-12 xl:pt-14">
          <Intro />
          <Authentication />
          <Errors />
          <Invoices />
          <Checkout />
          <Payments />
          <Links />
          <Transfers />
          <Webhooks />
          <EventStream />
          <More />
          <footer className="mt-20 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6 text-[13px] text-mute">
            <p>
              {BRAND} API v1 · Stellar testnet · amounts in XLM
            </p>
            <p className="flex gap-4">
              <Link to="/" className="hover:text-ink">
                Home
              </Link>
              <Link to="/dashboard" className="hover:text-ink">
                Dashboard
              </Link>
              <Link to="/signin" className="hover:text-ink">
                Sign in
              </Link>
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}

// ---- sections ---------------------------------------------------------------------------

function Intro() {
  return (
    <Section
      id="introduction"
      level={2}
      title="API reference"
      intro={
        <p className="mt-3 text-[17px] leading-7 text-slate">
          The {BRAND} API takes XLM payments on Stellar: create invoices, send buyers to a hosted checkout, match every payment that lands in your
          account, and send money back out. It is a REST API with JSON request and response bodies.
        </p>
      }
      code={
        <>
          <CodePanel title="Base URL" tabs={[{ label: "url", code: BASE, lang: "text" }]} />
          <Example title="GET /v1/me" request={curl("GET", "/me")} response={S.me} />
        </>
      }
    >
      <ul>
        <li>
          <strong>Non-custodial.</strong> Buyers pay your Stellar account directly. {BRAND} never holds funds or keys; when you send money out, the
          API prepares a transaction and your own wallet signs it.
        </li>
        <li>
          <strong>Amounts are strings</strong> in XLM with up to 7 decimal places (one stroop), like <C>"12.5"</C>. Send them as strings too, never
          floats.
        </li>
        <li>
          <strong>Timestamps</strong> are ISO 8601 in UTC. IDs carry a prefix: <C>inv_</C>, <C>evt_</C>, <C>tr_</C>, <C>plink_</C>, <C>key_</C>,{" "}
          <C>mch_</C>. A payment's id is its Stellar operation id.
        </li>
        <li>
          <strong>Testnet only.</strong> Every account, payment and transaction lives on the Stellar test network (passphrase{" "}
          <C>Test SDF Network ; September 2015</C>). Test XLM is free from Friendbot.
        </li>
      </ul>
      <Callout title="Base URL">
        The examples call <C>{BASE}</C>, where the API listens when you run it locally. The base URL is wherever your {BRAND} API runs: swap in your
        own host and keep the <C>/v1</C> prefix.
      </Callout>
    </Section>
  );
}

function Authentication() {
  return (
    <>
      <Section
        id="authentication"
        level={2}
        title="Authentication"
        code={<Example title="Authenticated request" request={curl("GET", "/invoices", { query: ["limit=1"] })} />}
      >
        <p>
          Authenticate server-side requests with a secret API key sent as a bearer token. Keys look like <C>sk_test_</C> followed by 32 letters and
          digits. Create them in <strong>Dashboard → Developers</strong>; the full key is shown once, so store it right away. You can hold up to 10
          active keys and revoke any of them there; each key records when it was last used.
        </p>
        <p>
          Keep keys on your server. Anyone with a key can create invoices and prepare transfers for your account, though a transfer still needs your
          wallet's signature before it moves any money.
        </p>
        <Table
          head={["Code", "Status", "When"]}
          mono={1}
          rows={[
            ["invalid_api_key", "401", "The Authorization header is malformed, or the key is unknown or revoked."],
            ["unauthenticated", "401", "No key and no dashboard session."],
            ["session_required", "403", "The endpoint only accepts a dashboard session (see below)."],
          ]}
        />
      </Section>

      <Section
        id="wallet-sign-in"
        title="Wallet sign-in (SEP-10)"
        code={
          <>
            <Example title="GET /v1/auth/challenge" request={curl("GET", "/auth/challenge", { query: [`account=${INV.destination}`], auth: false })} response={S.challenge} />
            <CodePanel title="POST /v1/auth/verify · 200" tabs={[{ label: "json", code: S.verify, lang: "json" }]} />
          </>
        }
      >
        <p>The dashboard has no passwords. Merchants sign in with their Stellar wallet using SEP-10 web authentication:</p>
        <ol>
          <li>
            <C>GET /v1/auth/challenge?account=G…</C> returns a challenge transaction signed by the server. It is valid for 5 minutes.
          </li>
          <li>Sign it with the account's key. Freighter does this in the browser; the transaction is never submitted to the network.</li>
          <li>
            <C>POST /v1/auth/verify</C> with <C>{`{"transaction": "<signed XDR>"}`}</C> checks the signatures, sets an HttpOnly <C>{COOKIE}</C>{" "}
            cookie that lasts 7 days, and returns the merchant. <C>POST /v1/auth/logout</C> ends the session.
          </li>
        </ol>
        <p>
          <C>GET /v1/auth/info</C> returns the <C>home_domain</C>, <C>server_account</C> and <C>network_passphrase</C> a wallet needs to check the
          challenge.
        </p>
        <h4>Session-only endpoints</h4>
        <p>
          Endpoints that manage credentials accept only a dashboard session, never an API key: <C>PATCH /v1/me</C>, <C>POST /v1/friendbot</C>,
          everything under <C>/v1/api-keys</C>, and everything under <C>/v1/webhooks</C>. Called with a key they return{" "}
          <C>403 session_required</C>.
        </p>
      </Section>
    </>
  );
}

function Errors() {
  return (
    <Section
      id="errors"
      level={2}
      title="Errors"
      code={
        <Variants
          title="Error examples"
          variants={[
            { label: "Bad amount", request: curl("POST", "/invoices", { body: { amount: "1.123456789" } }), response: S.errAmount, status: 400 },
            { label: "No key", request: curl("GET", "/invoices", { auth: false }), response: S.errAuth, status: 401 },
            {
              label: "Bad split",
              request: curl("POST", "/transfers", { body: { kind: "split", recipients: [{ destination: SPLIT.recipients[0].destination, amount: "1" }] } }),
              response: S.errSplit,
              status: 400,
            },
          ]}
        />
      }
    >
      <p>
        Failures use conventional HTTP status codes and always return the same shape: an <C>error</C> object with a machine-readable <C>code</C> and
        a <C>message</C> written for people. Branch on the code; show the message. Some errors add fields, such as <C>result_codes</C> from Horizon
        when Stellar rejects a transaction.
      </p>
      <Table
        head={["Status", "Meaning"]}
        mono={1}
        rows={[
          ["400", "The request is invalid: a bad amount, address, memo or JSON body."],
          ["401 / 403", "Missing or wrong credentials, or an API key on a session-only endpoint."],
          ["404", "No such object, or it belongs to another merchant. Unknown routes return not_found too."],
          ["409", "The object is in the wrong state for this, like cancelling a paid invoice."],
          ["410", "The payment link has been turned off."],
          ["422", "Stellar rejected the transaction."],
          ["429", "Rate limited, per IP. Checkout's build, submit and refresh calls allow 20 requests a minute."],
          ["500 / 502 / 504", "Something failed on our side, Horizon was unreachable, or a submit timed out."],
        ]}
      />
      <h4>Common codes</h4>
      <Table
        head={["Code", "Status", "What to do"]}
        mono={1}
        rows={[
          ["invalid_amount", "400", "Send a positive string with at most 7 decimals, no more than 100,000,000 XLM."],
          ["invalid_json", "400", "The body is not valid JSON."],
          ["invalid_address", "400", "Not a valid Stellar public key (G…), or it is your own account."],
          ["invalid_memo", "400", "A Stellar text memo is at most 28 bytes."],
          ["reference_conflict", "409", "That reference already belongs to an invoice with a different amount."],
          ["not_cancellable", "409", "Only PENDING invoices can be cancelled."],
          ["insufficient_funds", "400", "Your account can't cover the transfer plus fees and its reserve."],
          ["transfer_expired", "409", "The prepared transfer was not submitted within 5 minutes. Prepare it again."],
          ["transaction_failed", "422", "Stellar rejected it. The message explains why; result_codes has the raw codes."],
          ["submit_timeout", "504", "Horizon didn't confirm in time. The transaction may still land; check before retrying."],
          ["rate_limited", "429", "Wait a minute and try again."],
        ]}
      />
    </Section>
  );
}

function Invoices() {
  return (
    <>
      <Section
        id="invoices"
        level={2}
        title="Invoices"
        code={<CodePanel title="The invoice object" tabs={[{ label: "json", code: S.invoice, lang: "json" }]} />}
      >
        <p>
          An invoice asks for an exact amount of XLM and carries a unique memo, <C>ST-</C> plus 8 characters. Send the buyer to its{" "}
          <C>checkout_url</C>, or build your own checkout from <C>destination</C>, <C>amount_due</C>, <C>memo</C> and <C>sep7_uri</C>. {BRAND} watches
          your account on the ledger and moves the invoice through its lifecycle as payments land, usually within a few seconds.
        </p>
        <Params
          title="Attributes"
          items={[
            { name: "status", type: "enum", children: <>One of the statuses in the <a href="#invoice-lifecycle">lifecycle</a>.</> },
            { name: "amount", type: "string", children: "What the invoice asks for, in XLM." },
            { name: "amount_received", type: "string", children: "Sum of every payment credited to it." },
            { name: "amount_due", type: "string", children: "What is still owed. Zero once paid." },
            { name: "overpaid_by", type: "string", children: "How much more than the amount arrived." },
            { name: "memo", type: "string", children: "The text memo the buyer must include. Matching ignores case." },
            { name: "destination", type: "string", children: "Your Stellar account; payments go straight to it." },
            { name: "token", type: "string", children: <>Public id used by the hosted checkout. Safe to share; it only reveals what the buyer sees.</> },
            { name: "checkout_url", type: "string", children: "The hosted payment page." },
            { name: "sep7_uri", type: "string | null", children: "A web+stellar:pay URI for wallets. Null once the invoice is closed." },
            { name: "expires_at", type: "timestamp", children: "When an unpaid invoice stops accepting payments." },
            { name: "paid_at / closed_at", type: "timestamp | null", children: "When it was paid, and when it reached a final status." },
          ]}
        />
      </Section>

      <Section
        id="create-invoice"
        title="Create an invoice"
        intro={<Endpoint method="POST" path="/v1/invoices" />}
        code={
          <Example
            title="POST /v1/invoices"
            request={curl("POST", "/invoices", {
              body: {
                amount: INV.amount,
                description: INV.description,
                reference: INV.reference,
                redirect_url: INV.redirect_url,
                expires_in_minutes: 120,
              },
            })}
            response={S.invoice}
            status={201}
          />
        }
      >
        <Params
          items={[
            { name: "amount", type: "string", required: true, children: "In XLM: above zero, up to 7 decimal places, at most 100,000,000." },
            { name: "description", type: "string", children: "Shown to the buyer on checkout. Up to 200 characters." },
            {
              name: "reference",
              type: "string",
              children: (
                <>
                  Your own id for this sale, like an order number (up to 100 characters). It makes the call idempotent: creating again with the same
                  reference returns the original invoice with <C>200</C> instead of a new one with <C>201</C>, so a retried request never bills twice.
                  The same reference with a different amount returns <C>409 reference_conflict</C>.
                </>
              ),
            },
            { name: "expires_in_minutes", type: "integer", children: "How long checkout stays open. Defaults to 60; clamped to between 5 and 10,080 (7 days)." },
            { name: "redirect_url", type: "string", children: <>Where the paid page's <strong>Return</strong> button sends the buyer. Must start with http:// or https://.</> },
          ]}
        />
      </Section>

      <Section
        id="list-invoices"
        title="List invoices"
        intro={<Endpoint method="GET" path="/v1/invoices" />}
        code={<Example title="GET /v1/invoices" request={curl("GET", "/invoices", { query: ["status=PENDING,PARTIAL", "limit=1"] })} response={S.invoiceList} />}
      >
        <p>
          Newest first. Returns <C>data</C>, <C>has_more</C>, and <C>counts</C>: how many of all your invoices are in each status, regardless of the
          filters.
        </p>
        <Params
          title="Query parameters"
          items={[
            {
              name: "status",
              type: "string",
              children: (
                <>
                  Comma-separated statuses, case-insensitive. <C>PENDING,PARTIAL</C> lists everything still open. Unknown values are ignored; omit it
                  or pass <C>all</C> for every invoice.
                </>
              ),
            },
            { name: "q", type: "string", children: "Matches number, reference, memo or description, or an exact id." },
            { name: "limit", type: "integer", children: "1 to 100. Defaults to 25." },
            { name: "offset", type: "integer", children: "How many to skip, for paging while has_more is true." },
          ]}
        />
      </Section>

      <Section
        id="retrieve-invoice"
        title="Retrieve an invoice"
        intro={<Endpoint method="GET" path="/v1/invoices/:id" />}
        code={<Example title={`GET /v1/invoices/${PARTIAL.id}`} request={curl("GET", `/invoices/${PARTIAL.id}`)} response={S.invoiceRetrieve} />}
      >
        <p>
          Returns the invoice plus its history: <C>payments</C> credited to it (and unmatched ones that pointed at it), <C>events</C> in order, and any{" "}
          <C>transfers</C> such as refunds. The example is a 40 XLM invoice that has received 15.
        </p>
      </Section>

      <Section
        id="cancel-invoice"
        title="Cancel an invoice"
        intro={<Endpoint method="POST" path="/v1/invoices/:id/cancel" />}
        code={<Example title={`POST /v1/invoices/${CANCELLED.id}/cancel`} request={curl("POST", `/invoices/${CANCELLED.id}/cancel`)} response={S.invoiceCancel} />}
      >
        <p>
          Only a <C>PENDING</C> invoice can be cancelled; anything else returns <C>409 not_cancellable</C>. Its checkout closes at once. A payment
          that still arrives with its memo goes to the <a href="#unmatched">recovery queue</a> as <C>invoice_cancelled</C>, ready to refund.
        </p>
      </Section>

      <Section id="invoice-lifecycle" title="Status lifecycle">
        <p>
          The ledger's close time is the clock. A payment that closed on the ledger before <C>expires_at</C> counts even if {BRAND} sees it a little
          later, and an invoice that was already closed resolves to <C>UNDERPAID</C>, <C>PAID</C> or <C>OVERPAID</C> when it arrives.
        </p>
        <Table
          head={["Status", "Open", "Meaning", "Next"]}
          mono={1}
          rows={[
            ["PENDING", "Yes", "Created, nothing received yet.", "PARTIAL, PAID, OVERPAID, EXPIRED, CANCELLED"],
            ["PARTIAL", "Yes", "Some XLM received; amount_due is what's left.", "PAID, OVERPAID, UNDERPAID"],
            ["PAID", "No", "Exactly the amount arrived.", "OVERPAID if more arrives"],
            ["OVERPAID", "No", "More than the amount arrived; see overpaid_by. Refund the difference with a transfer.", "Final"],
            ["EXPIRED", "No", "The deadline passed with nothing paid.", "Final"],
            ["UNDERPAID", "No", "The deadline passed while PARTIAL.", "Final"],
            ["CANCELLED", "No", "You cancelled it while PENDING.", "Final"],
          ]}
        />
      </Section>
    </>
  );
}

function Checkout() {
  const node = `// On your server, when the buyer clicks "Pay with XLM"
const r = await fetch("${BASE}/invoices", {
  method: "POST",
  headers: {
    Authorization: \`Bearer \${process.env.${KEY.slice(1)}}\`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    amount: "${INV.amount}",
    reference: "${INV.reference}",
    redirect_url: "${INV.redirect_url}",
  }),
});
const invoice = await r.json();

// Send the buyer to the hosted page
res.redirect(303, invoice.checkout_url);`;

  const sep7 = INV.sep7_uri.replace("?", "\n  ?").replace(/&/g, "\n  &");

  return (
    <>
      <Section
        id="checkout"
        level={2}
        title="Hosted checkout"
        code={<CodePanel title="Redirect to checkout" tabs={[{ label: "node", code: node, lang: "js" }]} />}
      >
        <p>
          Every invoice has a hosted payment page at its <C>checkout_url</C>. Buyers can pay three ways: connect Freighter and approve one
          transaction, scan a QR code with any SEP-7 wallet such as LOBSTR, or send the payment by hand with the memo. The page updates live while it
          is open and shows a receipt with links to the ledger when the invoice is paid.
        </p>
        <p>
          On a partial payment it asks for the remainder. When the invoice is paid and has a <C>redirect_url</C>, the buyer gets a button back to
          your site. Don't treat that redirect as proof of payment: confirm with a <a href="#webhooks">webhook</a> or by retrieving the invoice.
        </p>
      </Section>

      <Section id="sep7" title="SEP-7 payment URI" code={<CodePanel title="sep7_uri" tabs={[{ label: "uri", code: sep7, lang: "text" }]} />}>
        <p>
          <C>sep7_uri</C> is a <C>web+stellar:pay</C> request (SEP-7) with the destination, the amount due, the memo, the testnet passphrase and the
          description. Render it as a QR code or a link and a wallet opens with the payment filled in. It always asks for <C>amount_due</C>, so after a
          partial payment it asks for the rest. It is null once the invoice is closed.
        </p>
      </Section>

      <Section id="memo-matching" title="Memo matching">
        <p>
          {BRAND} reads every payment into your account from the ledger and matches it to an invoice by its memo. Only text memos count. The memo is
          trimmed and upper-cased first, so <C>{INV.memo.toLowerCase()}</C> matches <C>{INV.memo}</C>. Then:
        </p>
        <ul>
          <li>A match on an open invoice is credited, and the invoice moves to PARTIAL, PAID or OVERPAID.</li>
          <li>
            Anything else is kept as an <strong>unmatched</strong> payment with a reason, in the <a href="#unmatched">recovery queue</a>. Nothing is
            lost: you can attach it to an invoice or refund it.
          </li>
          <li>Each payment is recorded once, keyed by its operation id, so replays and restarts never double-credit.</li>
        </ul>
        <Callout tone="warn" title="The memo is the only link">
          Stellar payments to one account are told apart only by memo. A buyer who sends XLM without it pays you, but no invoice changes until you
          attach the payment yourself.
        </Callout>
      </Section>

      <Section id="checkout-endpoints" title="Public endpoints">
        <p>
          The hosted page runs on public endpoints keyed by the invoice's <C>token</C>. They need no key and expose only what the buyer sees: the
          merchant's name and address, the amounts, memo, status and payments.
        </p>
        <Table
          head={["Endpoint", "Does"]}
          mono={1}
          rows={[
            ["GET /v1/public/invoices/:token", "The buyer's view of the invoice."],
            ["GET /v1/public/invoices/:token/events", "Server-sent events: a snapshot first, then every change."],
            ["POST /v1/public/invoices/:token/build", <>Builds the payment for <C>{`{"payer": "G…"}`}</C> and returns unsigned XDR.</>],
            ["POST /v1/public/invoices/:token/submit", <>Submits <C>{`{"signed_xdr": "…"}`}</C> and returns the updated invoice.</>],
            ["POST /v1/public/invoices/:token/refresh", "Checks the ledger now (the \"I've already paid\" button)."],
          ]}
        />
      </Section>
    </>
  );
}

function Payments() {
  return (
    <>
      <Section
        id="payments"
        level={2}
        title="Payments"
        code={<CodePanel title="The payment object" tabs={[{ label: "json", code: pretty(ATTACH.payment), lang: "json" }]} />}
      >
        <p>
          A payment is one incoming Stellar payment operation into your account, seen on the ledger. Its <C>id</C> is the operation id and{" "}
          <C>tx_hash</C> is the transaction, so you can look up both on any explorer. <C>state</C> is one of:
        </p>
        <Table
          head={["State", "Meaning"]}
          mono={1}
          rows={[
            ["matched", "Credited to invoice_id."],
            ["unmatched", "In the recovery queue; reason says why."],
            ["dismissed", "You marked it as not belonging to an invoice."],
            ["refunded", "You sent it back; refund_transfer_id is the transfer."],
          ]}
        />
      </Section>

      <Section
        id="list-payments"
        title="List payments"
        intro={<Endpoint method="GET" path="/v1/payments" />}
        code={<Example title="GET /v1/payments" request={curl("GET", "/payments", { query: ["limit=5"] })} response={S.payments} />}
      >
        <p>
          Newest first, by ledger time. Each row adds <C>invoice_number</C> for its invoice, or for the invoice an unmatched payment pointed at.
        </p>
        <Params
          title="Query parameters"
          items={[
            { name: "state", type: "enum", children: "matched, unmatched, dismissed or refunded." },
            { name: "limit", type: "integer", children: "1 to 200. Defaults to 50." },
            { name: "offset", type: "integer", children: "How many to skip." },
          ]}
        />
      </Section>

      <Section id="unmatched" title="Recovery queue">
        <p>
          Payments {BRAND} can't credit automatically wait in the queue, listed by <C>GET /v1/payments?state=unmatched</C>. When the memo pointed at
          one of your invoices, <C>hint_invoice_id</C> names it.
        </p>
        <Table
          head={["Reason", "What happened"]}
          mono={1}
          rows={[
            ["no_memo", "The payment had no memo."],
            ["unsupported_memo", "It had an id, hash or return memo instead of text."],
            ["unknown_memo", "The memo doesn't match any of your invoices."],
            ["wrong_asset", "The memo matched, but the payment wasn't XLM."],
            ["invoice_cancelled", "The memo matched an invoice you cancelled."],
            ["invoice_expired", "The memo matched an invoice that had expired before the payment's ledger closed."],
          ]}
        />
      </Section>

      <Section
        id="attach-payment"
        title="Attach or dismiss"
        intro={
          <>
            <Endpoint method="POST" path="/v1/payments/:id/attach" />
            <Endpoint method="POST" path="/v1/payments/:id/dismiss" />
          </>
        }
        code={
          <Variants
            title="Recovery"
            variants={[
              {
                label: "Attach",
                request: curl("POST", `/payments/${ATTACH.payment.id}/attach`, { body: { invoice_id: ATTACH.invoice.id } }),
                response: S.attach,
              },
              {
                label: "Dismiss",
                request: curl("POST", "/payments/$PAYMENT_ID/dismiss"),
                response: pretty({ payment: { ...ATTACH.payment, invoice_id: null, state: "dismissed", reason: "no_memo" } }),
              },
            ]}
          />
        }
      >
        <p>
          <strong>Attach</strong> credits an unmatched payment to an invoice with <C>{`{"invoice_id": "inv_…"}`}</C>, exactly as if the memo had
          matched, and returns both. The example is a 3 XLM payment sent with no memo, attached to a 3 XLM invoice, which is now PAID. Only XLM
          payments can be attached (<C>wrong_asset</C>), never to a cancelled invoice (<C>invoice_cancelled</C>), and only from the queue (
          <C>not_unmatched</C>).
        </p>
        <p>
          <strong>Dismiss</strong> takes a payment out of the queue when it isn't for an invoice, like a transfer between your own wallets. To give
          the money back instead, <a href="#create-transfer">refund it</a>.
        </p>
      </Section>
    </>
  );
}

function Links() {
  return (
    <>
      <Section id="links" level={2} title="Payment links" code={<CodePanel title="The payment link object" tabs={[{ label: "json", code: S.link, lang: "json" }]} />}>
        <p>
          A payment link is a reusable page at its <C>url</C> for a fixed amount, or for any amount the buyer chooses. Each visit that continues to
          payment creates a fresh invoice, open for 60 minutes, with the link's title as its description, then sends the buyer to its checkout.{" "}
          <C>invoices</C>, <C>paid</C> and <C>volume</C> add up what the link has brought in.
        </p>
        <p>
          The page itself uses <C>GET /v1/public/links/:slug</C> and <C>POST /v1/public/links/:slug/checkout</C>, which takes an <C>amount</C> when
          the link has none and returns the new invoice's <C>token</C> and <C>checkout_url</C>.
        </p>
      </Section>

      <Section
        id="create-link"
        title="Create a link"
        intro={<Endpoint method="POST" path="/v1/links" />}
        code={
          <Example
            title="POST /v1/links"
            request={curl("POST", "/links", { body: { title: LINK.title, description: LINK.description, amount: LINK.amount } })}
            response={S.link}
            status={201}
          />
        }
      >
        <Params
          items={[
            { name: "title", type: "string", required: true, children: "What the buyer is paying for. Up to 80 characters." },
            { name: "description", type: "string", children: "Shown under the title. Up to 200 characters." },
            { name: "amount", type: "string | null", children: "A fixed price in XLM, or null to let the buyer enter the amount." },
          ]}
        />
      </Section>

      <Section
        id="list-links"
        title="List links"
        intro={<Endpoint method="GET" path="/v1/links" />}
        code={<Example title="GET /v1/links" request={curl("GET", "/links")} response={S.linkList} />}
      >
        <p>All your links, newest first, with their totals.</p>
      </Section>

      <Section
        id="update-link"
        title="Turn a link off"
        intro={<Endpoint method="PATCH" path="/v1/links/:id" />}
        code={<Example title={`PATCH /v1/links/${OFF_LINK.id}`} request={curl("PATCH", `/links/${OFF_LINK.id}`, { body: { active: false } })} response={pretty(OFF_LINK)} />}
      >
        <p>
          Set <C>active</C> to false and the page stops taking payments; its checkout returns <C>410 link_inactive</C>. Invoices it already created
          keep working until they close. Set it back to true to reopen it.
        </p>
      </Section>
    </>
  );
}

function Transfers() {
  const server = `const API = "${BASE}";
const headers = {
  Authorization: \`Bearer \${process.env.${KEY.slice(1)}}\`,
  "Content-Type": "application/json",
};

// 1. Prepare: the API builds an unsigned transaction from your account.
export async function prepareSplit() {
  const r = await fetch(\`\${API}/transfers\`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      kind: "split",
      recipients: [
        { destination: "${SPLIT.recipients[0].destination}", amount: "${SPLIT.recipients[0].amount}" },
        { destination: "${SPLIT.recipients[1].destination}", amount: "${SPLIT.recipients[1].amount}" },
      ],
      memo: "${SPLIT.memo}",
    }),
  });
  return r.json(); // { id, xdr, network_passphrase, expires_at, ... }
}

// 3. Submit what the wallet signed, before expires_at.
export async function submitTransfer(id, signedXdr) {
  const r = await fetch(\`\${API}/transfers/\${id}/submit\`, {
    method: "POST",
    headers,
    body: JSON.stringify({ signed_xdr: signedXdr }),
  });
  return r.json(); // { status: "succeeded", tx_hash, ... }
}`;

  const browser = `import { TransactionBuilder } from "@stellar/stellar-sdk";
import { getAddress, signTransaction } from "@stellar/freighter-api";

// 2. Read the transaction back, then sign it in Freighter.
export async function signTransfer(transfer) {
  const tx = TransactionBuilder.fromXDR(transfer.xdr, transfer.network_passphrase);
  for (const op of tx.operations) {
    // "payment" or "createAccount", with its destination and amount
    console.log(op.type, op.destination, op.amount ?? op.startingBalance);
  }

  const { address } = await getAddress();
  const { signedTxXdr, error } = await signTransaction(transfer.xdr, {
    networkPassphrase: transfer.network_passphrase,
    address,
  });
  if (error) throw new Error(error.message ?? "Signing was cancelled");
  return signedTxXdr;
}`;

  return (
    <>
      <Section
        id="transfers"
        level={2}
        title="Transfers"
        code={
          <CodePanel
            title="Prepare → sign → submit"
            tabs={[
              { label: "server.js", code: server, lang: "js" },
              { label: "browser.js", code: browser, lang: "js" },
            ]}
          />
        }
      >
        <p>
          Transfers send XLM out of your account. Because {BRAND} never holds your keys, every transfer takes three steps:
        </p>
        <ol>
          <li>
            <strong>Prepare.</strong> <C>POST /v1/transfers</C> checks the recipients and your balance and builds one unsigned transaction from your
            account. It returns the transfer with <C>status: "prepared"</C>, its <C>xdr</C>, and <C>expires_at</C>, 5 minutes away.
          </li>
          <li>
            <strong>Sign in your wallet.</strong> Sign the XDR with your account's key. In the browser that's Freighter; the API never sees the key.
          </li>
          <li>
            <strong>Submit.</strong> <C>POST /v1/transfers/:id/submit</C> with the signed XDR. {BRAND} checks it is exactly the transaction it
            prepared, sends it to Stellar, and returns <C>succeeded</C> with a <C>tx_hash</C>, or <C>failed</C> with the reason.
          </li>
        </ol>
        <p>
          The example keeps the secret key on your server for steps 1 and 3, and signs in the browser in step 2, after reading the operations back
          with <C>@stellar/stellar-sdk</C> so nothing is signed blind.
        </p>
      </Section>

      <Section
        id="create-transfer"
        title="Prepare a transfer"
        intro={<Endpoint method="POST" path="/v1/transfers" />}
        code={
          <Variants
            title="POST /v1/transfers"
            variants={[
              {
                label: "Split",
                request: curl("POST", "/transfers", {
                  body: { kind: "split", recipients: SPLIT.recipients.map((r) => ({ destination: r.destination, amount: r.amount })), memo: SPLIT.memo },
                }),
                response: S.split,
                status: 201,
              },
              {
                label: "Payout",
                request: curl("POST", "/transfers", {
                  body: { kind: "payout", recipients: [{ destination: PAYOUT.recipients[0].destination, amount: PAYOUT.recipients[0].amount }], memo: PAYOUT.memo },
                }),
                response: S.payout,
                status: 201,
              },
              {
                label: "Refund",
                request: curl("POST", "/transfers", { body: { kind: "refund", payment_id: REFUND.payment_id, amount: REFUND.total } }),
                response: S.refund,
                status: 201,
              },
            ]}
          />
        }
      >
        <p>All recipients are paid in one Stellar transaction, so a split is atomic: everyone is paid, or no one is.</p>
        <Params
          items={[
            {
              name: "kind",
              type: "enum",
              required: true,
              children: (
                <>
                  <C>payout</C> sends to one recipient. <C>split</C> sends to 2 to 10 recipients at once. <C>refund</C> sends an incoming payment back
                  to whoever sent it.
                </>
              ),
            },
            {
              name: "recipients",
              type: "array",
              children: (
                <>
                  For payout and split: <C>{`[{"destination": "G…", "amount": "6"}]`}</C>. Each destination once, never your own account. A
                  destination that doesn't exist on the network yet is created by the transfer (<C>creates_account: true</C>), which needs at least 1 XLM
                  (<C>below_create_minimum</C>).
                </>
              ),
            },
            {
              name: "payment_id",
              type: "string",
              children: "For refund: the incoming payment to send back. The destination and asset come from it. Each payment can be refunded once.",
            },
            {
              name: "amount",
              type: "string",
              children: "For refund: send back part of the payment. Defaults to all of it; can't be more than the payment.",
            },
            {
              name: "memo",
              type: "string",
              children: (
                <>
                  A text memo, at most 28 bytes. Refunds default to <C>Refund INV-0002</C> for the invoice they came from.
                </>
              ),
            },
          ]}
        />
        <p>
          The examples are real: the split pays a funded account and creates a new one with 2.5 XLM; the refund returns 5 of the 15 XLM paid toward
          INV-0002.
        </p>
      </Section>

      <Section
        id="submit-transfer"
        title="Sign and submit"
        intro={<Endpoint method="POST" path="/v1/transfers/:id/submit" />}
        code={
          <Example
            title={`POST /v1/transfers/${PAYOUT.id}/submit`}
            request={curl("POST", `/transfers/${PAYOUT.id}/submit`, { body: { signed_xdr: "$SIGNED_XDR" } }).replace(`"$SIGNED_XDR"`, `"'"$SIGNED_XDR"'"`)}
            response={S.payoutSubmitted}
          />
        }
      >
        <Params
          items={[{ name: "signed_xdr", type: "string", required: true, children: "The prepared xdr, signed by your account's key." }]}
        />
        <Table
          head={["Code", "Status", "When"]}
          mono={1}
          rows={[
            ["transfer_expired", "409", "More than 5 minutes passed since prepare. Prepare it again."],
            ["not_submittable", "409", "It was already submitted."],
            ["envelope_mismatch", "400", "The signed transaction isn't the one that was prepared."],
            ["unsigned", "400", "The XDR carries no signature."],
            ["transaction_failed", "422", "Stellar rejected it; the transfer is marked failed with the reason."],
          ]}
        />
        <p>
          A succeeded refund marks its payment <C>refunded</C>. Every result also fires <C>transfer.succeeded</C> or <C>transfer.failed</C>.
        </p>
      </Section>

      <Section
        id="list-transfers"
        title="List transfers"
        intro={<Endpoint method="GET" path="/v1/transfers" />}
        code={<Example title="GET /v1/transfers" request={curl("GET", "/transfers")} response={S.transfers} />}
      >
        <p>Submitted transfers, newest first. Prepared transfers that were never submitted are left out.</p>
      </Section>
    </>
  );
}

function Webhooks() {
  const delivery = `POST /your/webhook/endpoint HTTP/1.1
Content-Type: application/json
User-Agent: ${BRAND}-Webhooks/1.0
${SIG}: ${WH.signature}
${BRAND}-Event-Id: ${EVENT.id}
${BRAND}-Event-Type: ${EVENT.type}`;

  const verify = `import crypto from "node:crypto";
import express from "express";

const app = express();
const secret = process.env.${BRAND.toUpperCase()}_WEBHOOK_SECRET; // whsec_...

// Use the raw body: the signature covers the exact bytes sent.
app.post("/webhooks", express.raw({ type: "application/json" }), (req, res) => {
  const header = req.get("${SIG}") ?? "";
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=")));
  const expected = crypto
    .createHmac("sha256", secret)
    .update(\`\${parts.t}.\${req.body}\`)
    .digest("hex");

  const valid =
    typeof parts.v1 === "string" &&
    parts.v1.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(parts.v1), Buffer.from(expected));
  const fresh = Math.abs(Date.now() / 1000 - Number(parts.t)) < 300;
  if (!valid || !fresh) return res.status(400).send("Bad signature");

  const event = JSON.parse(req.body);
  if (event.type === "invoice.paid") {
    // Fulfil the order: event.data.reference is your order id.
  }
  res.sendStatus(200);
});`;

  return (
    <>
      <Section
        id="webhooks"
        level={2}
        title="Webhooks"
        code={
          <>
            <CodePanel title="Request headers" tabs={[{ label: "http", code: delivery, lang: "text" }]} />
            <CodePanel title="Request body" tabs={[{ label: "json", code: S.webhookEvent, lang: "json" }]} />
          </>
        }
      >
        <p>
          Set a webhook URL in <strong>Dashboard → Developers</strong> and {BRAND} POSTs every event on your account to it as JSON, signed with your
          webhook secret. The body is the event: its <C>id</C>, <C>type</C>, <C>invoice_id</C> when it concerns one, <C>created_at</C>, and{" "}
          <C>data</C>. Invoice events carry the invoice's id, number, reference, status, amounts and memo.
        </p>
        <p>
          Reply with any 2xx status within 8 seconds. Redirects are not followed. Deliveries are at least once, so the same event can arrive again;
          use <C>{BRAND}-Event-Id</C> to skip ones you've handled.
        </p>
      </Section>

      <Section id="event-types" title="Event types">
        <Table
          head={["Type", "Sent when"]}
          mono={1}
          rows={[
            ["invoice.created", "An invoice is created, by the API, the dashboard or a payment link."],
            ["invoice.partially_paid", "A payment leaves it PARTIAL. Sent again for each further partial payment."],
            ["invoice.paid", "It is paid in full."],
            ["invoice.overpaid", "More than the amount arrived. Sent again for each further payment."],
            ["invoice.underpaid", "It closed while PARTIAL."],
            ["invoice.expired", "It expired with nothing paid."],
            ["invoice.cancelled", "You cancelled it."],
            ["payment.unmatched", "A payment landed that couldn't be matched. data is the payment."],
            ["payment.attached", "You attached an unmatched payment to an invoice."],
            ["payment.dismissed", "You dismissed an unmatched payment."],
            ["transfer.succeeded", "A payout, refund or split landed on the ledger. data is the transfer."],
            ["transfer.failed", "Stellar rejected a submitted transfer."],
            ["webhook.test", "You sent a test from the dashboard."],
          ]}
        />
      </Section>

      <Section id="verify-signatures" title="Verify signatures" code={<CodePanel title="Verify in Node" tabs={[{ label: "express", code: verify, lang: "js" }]} />}>
        <p>
          Every delivery carries a <C>{SIG}</C> header: <C>t=</C> a Unix timestamp, and <C>v1=</C> a hex HMAC-SHA256 of <C>{"<t>.<raw body>"}</C>{" "}
          keyed with your webhook secret (<C>whsec_…</C>, under Dashboard → Developers).
        </p>
        <ol>
          <li>Split the header on commas, then each part on the first <C>=</C>.</li>
          <li>
            Compute the HMAC of the timestamp, a dot, and the raw request body. Don't re-serialize parsed JSON: any change in spacing breaks the
            signature.
          </li>
          <li>Compare with <C>v1</C> in constant time.</li>
          <li>Reject timestamps more than a few minutes old to stop replays. The timestamp is signed, so it can't be altered.</li>
        </ol>
        <p>The signature shown in the request headers above is real: it is the one for that body under the test merchant's secret.</p>
      </Section>

      <Section id="retries" title="Retries">
        <p>
          A delivery that times out or gets a non-2xx response is retried on this schedule, up to 7 attempts in all, then marked failed. Each retry is
          signed again with a fresh timestamp.
        </p>
        <Table
          head={["Attempt", "Sent"]}
          mono={1}
          rows={[
            ["1", "Right away"],
            ["2", "10 seconds after attempt 1"],
            ["3", "30 seconds after attempt 2"],
            ["4", "2 minutes after attempt 3"],
            ["5", "10 minutes after attempt 4"],
            ["6", "30 minutes after attempt 5"],
            ["7", "2 hours after attempt 6, the last try"],
          ]}
        />
      </Section>

      <Section id="manage-webhooks" title="Manage deliveries">
        <p>
          These endpoints back the Developers page and accept only a dashboard session. The webhook URL itself is set with <C>PATCH /v1/me</C> and{" "}
          <C>{`{"webhook_url": "https://…"}`}</C>.
        </p>
        <Table
          head={["Endpoint", "Does"]}
          mono={1}
          rows={[
            ["GET /v1/webhooks", "Your URL, secret, and the last 50 deliveries with status, attempts, last response and next attempt."],
            ["POST /v1/webhooks/rotate-secret", "Issues a new whsec_ secret. Deliveries are signed with it from then on."],
            ["POST /v1/webhooks/test", "Sends a webhook.test event. Needs a URL set (no_webhook_url)."],
            ["POST /v1/webhooks/deliveries/:id/retry", "Sends a delivery again now."],
          ]}
        />
        <p>
          A delivery is <C>pending</C>, <C>retrying</C>, <C>delivered</C> or <C>failed</C>.
        </p>
      </Section>
    </>
  );
}

function EventStream() {
  const stream = `const r = await fetch("${BASE}/events/stream", {
  headers: { Authorization: \`Bearer \${process.env.${KEY.slice(1)}}\` },
});
const decoder = new TextDecoder();
for await (const chunk of r.body) {
  // "event: invoice.paid\\ndata: {...}\\n\\n"
  process.stdout.write(decoder.decode(chunk, { stream: true }));
}`;
  return (
    <Section
      id="event-stream"
      level={2}
      title="Live event stream"
      intro={<Endpoint method="GET" path="/v1/events/stream" />}
      code={<CodePanel title="Stream in Node" tabs={[{ label: "node", code: stream, lang: "js" }]} />}
    >
      <p>
        The same events, pushed as server-sent events while the connection is open. This is what makes the dashboard update live. The first event is{" "}
        <C>hello</C>; then each event arrives with its type as the SSE event name and the full event as data. Comments keep the connection alive
        every 20 seconds, and the stream asks clients to reconnect after 3 seconds.
      </p>
      <p>
        A browser's <C>EventSource</C> can't send an Authorization header, so in the browser this works with a dashboard session; from a server, send
        your key. Unlike webhooks, a stream only sees events while it's connected, so use it for live screens and webhooks for anything you must not
        miss.
      </p>
    </Section>
  );
}

function More() {
  return (
    <Section
      id="more-endpoints"
      level={2}
      title="Account & utilities"
      code={<Example title="GET /v1/balance" request={curl("GET", "/balance")} response={S.balance} />}
    >
      <Table
        head={["Endpoint", "Returns"]}
        mono={1}
        rows={[
          ["GET /v1/me", "Your merchant (id, address, name, webhook_url) and how you authenticated: session or api_key."],
          ["PATCH /v1/me", "Updates name (up to 60 characters) and webhook_url. Session only."],
          ["GET /v1/balance", "Your account's XLM balance, what's spendable above the reserve, and every balance line."],
          ["GET /v1/overview?days=30", "Dashboard numbers for 7 to 90 days: volume, refunds, conversion, median time to pay, a daily series."],
          ["GET /v1/search?q=", "Up to 6 invoices and 6 payments matching q (2 characters or more): number, reference, memo, tx hash or sender."],
          ["POST /v1/sync", "Reads your account's latest payments from the ledger now instead of waiting for the poller."],
          ["POST /v1/friendbot", "Funds your account with 10,000 test XLM. Session only."],
          ["GET /v1/health", "API status, network and poller health. No auth."],
          ["GET /v1/public/network", "Live testnet status. No auth."],
          ["GET /v1/public/accounts/:address", "Whether an account exists and its XLM balance. No auth."],
        ]}
      />
    </Section>
  );
}
