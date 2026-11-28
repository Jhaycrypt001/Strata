import { useEffect, useState } from "react";
import { api } from "../../lib/api.js";
import { connectWallet, currentAddress, hasFreighter, signXdr, FREIGHTER_URL } from "../../lib/wallet.js";
import { short, xlm } from "../../lib/format.js";
import { BRAND } from "../../lib/brand.js";
import { Spinner } from "../ui.jsx";
import Notice from "./Notice.jsx";
import { merchantLabel } from "./Shell.jsx";

const PHASE = {
  connecting: "Waiting for Freighter…",
  building: "Preparing payment…",
  signing: "Confirm in Freighter…",
  submitting: "Sending to Stellar…",
  funding: "Asking Friendbot…",
};

// Pay with Freighter: Strata builds the exact payment (amount, memo, destination),
// Freighter signs it, Strata submits it and returns the updated invoice.
export default function FreighterPay({ inv, token, onInvoice, onReload, onMethod }) {
  const [installed, setInstalled] = useState(null);
  const [payer, setPayer] = useState(null);
  const [phase, setPhase] = useState("idle");
  const [err, setErr] = useState(null);
  const [note, setNote] = useState(null);
  const busy = phase !== "idle";

  useEffect(() => {
    let live = true;
    hasFreighter().then(async (ok) => {
      if (!live) return;
      setInstalled(ok);
      // If this site is already allowed in Freighter, pick up its account without a prompt.
      if (ok) {
        const a = await currentAddress();
        if (live && a) setPayer(a);
      }
    });
    return () => {
      live = false;
    };
  }, []);

  async function connect() {
    setErr(null);
    setNote(null);
    setPhase("connecting");
    try {
      const a = await connectWallet();
      setPayer(a);
      setInstalled(true);
    } catch (e) {
      if (e.code === "not_installed") setInstalled(false);
      setErr(e);
    } finally {
      setPhase("idle");
    }
  }

  async function pay() {
    setErr(null);
    setNote(null);
    try {
      setPhase("building");
      const built = await api.post(`/public/invoices/${token}/build`, { payer });
      setPhase("signing");
      const signed = await signXdr(built.xdr, payer);
      setPhase("submitting");
      const r = await api.post(`/public/invoices/${token}/submit`, { signed_xdr: signed });
      onInvoice(r.invoice);
    } catch (e) {
      setErr(e);
      if (e.code === "invoice_closed" || e.code === "nothing_due") onReload();
    } finally {
      setPhase("idle");
    }
  }

  async function fund() {
    setErr(null);
    setPhase("funding");
    try {
      await api.post("/public/friendbot", { address: payer });
      setNote(`${short(payer, 4)} now holds 10,000 test XLM. You can pay.`);
    } catch (e) {
      if (e.code === "already_funded") setNote("This account is already funded. You can pay.");
      else setErr(e);
    } finally {
      setPhase("idle");
    }
  }

  async function check() {
    setErr(null);
    try {
      onInvoice(await api.post(`/public/invoices/${token}/refresh`));
    } catch (e) {
      setErr(e);
    }
  }

  const fix = err && fixFor(err, { inv, payer, connect, pay, fund, check, onMethod });

  return (
    <div>
      {payer ? (
        <div className="flex items-center gap-3 rounded-lg border border-line px-3.5 py-3">
          <FreighterGlyph />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] leading-4 text-mute">Paying from</p>
            <p className="truncate font-mono text-[13.5px] text-ink" title={payer}>
              {short(payer, 6)}
            </p>
          </div>
          <button
            type="button"
            onClick={connect}
            disabled={busy}
            title="Pick another account in Freighter, then click"
            className="text-[13px] font-semibold text-brand hover:text-brand-deep disabled:opacity-50"
          >
            Switch
          </button>
        </div>
      ) : (
        <p className="text-[14px] leading-6 text-slate">
          Connect Freighter and approve one payment of{" "}
          <span className="font-semibold text-ink tabular">{xlm(inv.amount_due)} XLM</span>. {BRAND} builds the
          transaction with the right memo; your wallet signs it. Your keys never leave Freighter.
        </p>
      )}

      {fix && (
        <Notice tone={fix.tone ?? "bad"} title={fix.title} actions={fix.actions} className="mt-4">
          {fix.body}
        </Notice>
      )}
      {note && !fix && (
        <Notice tone="ok" className="mt-4">
          {note}
        </Notice>
      )}

      <button
        type="button"
        onClick={payer ? pay : connect}
        disabled={busy}
        className="btn btn-primary mt-4 h-12 w-full rounded-lg text-[15.5px]"
      >
        {busy ? (
          <>
            <Spinner className="h-4 w-4" />
            {PHASE[phase]}
          </>
        ) : payer ? (
          <>
            Pay <span className="tabular">{xlm(inv.amount_due)}</span> XLM
          </>
        ) : (
          <>
            <FreighterGlyph small />
            Connect Freighter
          </>
        )}
      </button>

      {phase === "signing" && (
        <p className="mt-2.5 text-center text-[12.5px] text-mute">Freighter opened a window. Check the amount and memo, then approve.</p>
      )}
      {installed === false && !fix && (
        <p className="mt-3 text-center text-[12.5px] leading-5 text-mute">
          Freighter isn't detected in this browser.{" "}
          <a href={FREIGHTER_URL} target="_blank" rel="noreferrer" className="font-medium text-brand hover:underline">
            Install it
          </a>
          , or pay from any wallet with{" "}
          <button type="button" onClick={() => onMethod("qr")} className="font-medium text-brand hover:underline">
            Scan QR
          </button>
          .
        </p>
      )}
    </div>
  );
}

function fixFor(e, { inv, payer, connect, pay, fund, check, onMethod }) {
  const again = { label: "Try again", onClick: pay };
  const who = merchantLabel(inv.merchant);
  switch (e.code) {
    case "not_installed":
      return {
        tone: "warn",
        title: "Freighter isn't installed",
        body: "Add the Freighter extension, switch it to Testnet, then reload this page. Or pay from any Stellar wallet with the QR code.",
        actions: [
          { label: "Install Freighter", href: FREIGHTER_URL },
          { label: "Scan QR instead", onClick: () => onMethod("qr") },
        ],
      };
    case "denied":
      return {
        tone: "warn",
        title: "Freighter didn't connect",
        body: "Unlock Freighter and approve the connection request.",
        actions: [{ label: "Connect again", onClick: connect }],
      };
    case "wrong_network":
      return { tone: "warn", title: "Switch Freighter to Testnet", body: e.message, actions: [{ label: "I've switched, try again", onClick: pay }] };
    case "wrong_account":
      return {
        tone: "warn",
        title: "A different account is selected",
        body: e.message,
        actions: [{ label: "Use the selected account", onClick: connect }],
      };
    case "rejected":
      return { tone: "warn", title: "Payment declined", body: "You declined the request in Freighter. Nothing was sent.", actions: [again] };
    case "payer_is_merchant":
      return {
        tone: "warn",
        title: `That's ${who}'s own account`,
        body: "A merchant can't pay their own invoice. Pick another account in Freighter, then switch.",
        actions: [{ label: "Switch account", onClick: connect }],
      };
    case "payer_unfunded":
      return {
        tone: "info",
        title: "This account isn't on testnet yet",
        body: `${short(payer, 4)} has never been funded. Friendbot gives a new testnet account 10,000 test XLM for free.`,
        actions: [{ label: "Get 10,000 test XLM", onClick: fund, primary: true }],
      };
    case "insufficient_funds":
      return {
        title: "Not enough XLM in this account",
        body: `${e.message} Switch to a funded account in Freighter, or pay from another wallet with the QR code.`,
        actions: [
          { label: "Switch account", onClick: connect },
          { label: "Scan QR instead", onClick: () => onMethod("qr") },
        ],
      };
    case "invoice_closing":
      return {
        tone: "warn",
        title: "This invoice is about to expire",
        body: `It closes in a few seconds, too soon to land a payment safely. Ask ${who} for a new invoice.`,
      };
    case "invoice_closed":
    case "nothing_due":
      return { tone: "info", title: "This invoice is no longer open", body: e.message };
    case "merchant_unfunded":
      return {
        title: `${who} can't receive payments yet`,
        body: "The merchant's Stellar account isn't active on testnet, so a payment would fail. Nothing was sent.",
      };
    case "submit_timeout":
    case "horizon_unreachable":
      return {
        tone: "warn",
        title: "Waiting on the Stellar network",
        body: "The network hasn't confirmed this payment yet. If it lands, this page updates by itself.",
        actions: [{ label: "Check now", onClick: check }],
      };
    case "transaction_failed":
      return { title: "Stellar rejected the payment", body: e.message, actions: [again] };
    case "rate_limited":
      return { tone: "warn", title: "Too many attempts", body: "Wait a few seconds, then try again.", actions: [again] };
    default:
      return { title: "The payment didn't go through", body: e.message, actions: [again] };
  }
}

function FreighterGlyph({ small = false }) {
  if (small) {
    return (
      <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <rect x="2.5" y="4.5" width="15" height="11.5" rx="2" />
        <path d="M2.5 7.5h15M13 11.25h1.5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#eef3ff] text-brand" aria-hidden="true">
      <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect x="2.5" y="4.5" width="15" height="11.5" rx="2" />
        <path d="M2.5 7.5h15M13 11.25h1.5" strokeLinecap="round" />
      </svg>
    </span>
  );
}
