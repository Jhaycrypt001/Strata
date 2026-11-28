import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Logo from "../components/marketing/Logo.jsx";
import { ErrorNote, Spinner, Address } from "../components/ui.jsx";
import { api } from "../lib/api.js";
import { connectWallet, hasFreighter, signXdr, walletNetwork, FREIGHTER_URL, WalletError } from "../lib/wallet.js";
import { BRAND } from "../lib/brand.js";
import { xlm } from "../lib/format.js";

// No password, no email. The merchant's Stellar wallet is the login: Strata
// sends a SEP-10 challenge transaction, Freighter signs it, Strata verifies the
// signature. The challenge is never submitted, so it costs nothing.
export default function SignIn() {
  const navigate = useNavigate();
  const [phase, setPhase] = useState("checking"); // checking | no-wallet | connect | ready
  const [address, setAddress] = useState(null);
  const [network, setNetwork] = useState(null);
  const [account, setAccount] = useState(null);
  const [busy, setBusy] = useState(null); // "connect" | "sign" | "fund"
  const [error, setError] = useState(null);

  useEffect(() => {
    document.title = `Sign in · ${BRAND}`;
    let live = true;
    (async () => {
      try {
        await api.get("/me");
        if (live) navigate("/dashboard", { replace: true });
        return;
      } catch {}
      const ok = await hasFreighter();
      if (live) setPhase(ok ? "connect" : "no-wallet");
    })();
    return () => {
      live = false;
    };
  }, [navigate]);

  async function loadAccount(addr) {
    try {
      setAccount(await api.get(`/public/accounts/${addr}`));
    } catch {
      setAccount(null);
    }
  }

  async function connect() {
    setError(null);
    setBusy("connect");
    try {
      const addr = await connectWallet();
      setAddress(addr);
      setNetwork(await walletNetwork());
      await loadAccount(addr);
      setPhase("ready");
    } catch (e) {
      if (e instanceof WalletError && e.code === "not_installed") setPhase("no-wallet");
      setError(e);
    } finally {
      setBusy(null);
    }
  }

  async function fund() {
    setError(null);
    setBusy("fund");
    try {
      const r = await api.post("/public/friendbot", { address });
      setAccount(r.account);
    } catch (e) {
      setError(e.code === "already_funded" ? null : e);
      await loadAccount(address);
    } finally {
      setBusy(null);
    }
  }

  async function signIn() {
    setError(null);
    setBusy("sign");
    try {
      setNetwork(await walletNetwork());
      const { transaction } = await api.get(`/auth/challenge?account=${address}`);
      const signed = await signXdr(transaction, address);
      await api.post("/auth/verify", { transaction: signed });
      navigate("/dashboard", { replace: true });
    } catch (e) {
      setError(e);
      setBusy(null);
    }
  }

  const wrongNet = network && !network.onTestnet;

  return (
    <div className="relative min-h-screen overflow-hidden bg-mist">
      <Strata />
      <div className="relative z-10 mx-auto flex min-h-screen max-w-[1080px] flex-col px-5 sm:px-8">
        <header className="flex h-20 items-center">
          <Link to="/" aria-label={`${BRAND} home`}>
            <Logo />
          </Link>
        </header>

        <main className="flex flex-1 items-start justify-center pt-[4vh] pb-24">
          <div className="w-full max-w-[460px]">
            <div className="rounded-[10px] bg-white px-7 py-9 shadow-[0_15px_35px_0_rgba(60,66,87,0.08),0_5px_15px_0_rgba(0,0,0,0.12)] sm:px-12 sm:py-11">
              <h1 className="text-[24px] font-semibold tracking-[-0.02em]">Sign in to your account</h1>
              <p className="mt-2 text-[14.5px] leading-6 text-slate">
                Your Stellar wallet is your login. You sign a one-time challenge: nothing is sent on-chain and no fee is paid.
              </p>

              <div className="mt-7">
                {phase === "checking" && (
                  <div className="flex items-center gap-2 py-3 text-[14px] text-slate">
                    <Spinner /> Looking for Freighter…
                  </div>
                )}

                {phase === "no-wallet" && (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-line bg-mist px-4 py-3.5 text-[14px] leading-6 text-slate">
                      {BRAND} signs you in with <b className="text-ink">Freighter</b>, the Stellar wallet extension. Install it, create or import an account, then switch its network to <b className="text-ink">Testnet</b>.
                    </div>
                    <a className="btn btn-primary w-full py-2.5" href={FREIGHTER_URL} target="_blank" rel="noreferrer">
                      Install Freighter <span className="arrow">→</span>
                    </a>
                    <button className="btn btn-outline w-full py-2.5" onClick={connect} disabled={busy === "connect"}>
                      {busy === "connect" ? <Spinner /> : null}
                      {busy === "connect" ? "Waiting for Freighter…" : "I already have Freighter, connect"}
                    </button>
                  </div>
                )}

                {phase === "connect" && (
                  <button className="btn btn-primary w-full py-2.5" onClick={connect} disabled={busy === "connect"}>
                    {busy === "connect" ? <Spinner /> : <FreighterGlyph />}
                    {busy === "connect" ? "Waiting for Freighter…" : "Connect Freighter"}
                  </button>
                )}

                {phase === "ready" && address && (
                  <div className="space-y-4">
                    <div className="rounded-lg border border-line px-4 py-3">
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-mute">Wallet</span>
                        <span className={`inline-flex items-center gap-1.5 text-[12px] font-semibold ${wrongNet ? "text-bad" : "text-ok"}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${wrongNet ? "bg-bad" : "bg-ok"}`} />
                          {wrongNet ? network.name || "Wrong network" : "Testnet"}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-3">
                        <Address value={address} n={6} className="text-[13.5px] text-ink" />
                        <span className="tabular text-[13px] text-slate">
                          {account?.exists ? `${xlm(account.xlm)} XLM` : account ? "Not on testnet yet" : ""}
                        </span>
                      </div>
                    </div>

                    {wrongNet && (
                      <ErrorNote error={`Freighter is on ${network.name || "another network"}. Open Freighter → Settings → Network → Testnet, then sign in.`} />
                    )}

                    {account && !account.exists && (
                      <div className="flex items-center justify-between gap-3 rounded-lg bg-[#eef3ff] px-4 py-3 text-[13.5px] leading-5 text-ink">
                        <span>This account doesn't exist on testnet yet. Fund it to receive payments.</span>
                        <button className="btn btn-dark btn-sm shrink-0" onClick={fund} disabled={!!busy}>
                          {busy === "fund" ? <Spinner className="h-3.5 w-3.5" /> : null}
                          Get test XLM
                        </button>
                      </div>
                    )}

                    <button className="btn btn-primary w-full py-2.5" onClick={signIn} disabled={!!busy}>
                      {busy === "sign" ? <Spinner /> : null}
                      {busy === "sign" ? "Approve in Freighter…" : "Sign in with Freighter"}
                    </button>
                    <button className="w-full text-center text-[13px] font-medium text-brand hover:text-ink" onClick={connect} disabled={!!busy}>
                      Use a different account
                    </button>
                  </div>
                )}

                <ErrorNote error={error} className="mt-4" />
              </div>
            </div>

            <ol className="mt-6 grid grid-cols-1 gap-3 px-1 text-[13.5px] leading-5 text-slate sm:grid-cols-3 sm:text-[12.5px]">
              {[
                ["Connect", "Freighter shares your public address. Never your key."],
                ["Sign", "You sign a SEP-10 challenge that's never submitted."],
                ["Get paid", "Payments settle straight to that account."],
              ].map(([t, d], i) => (
                <li key={t}>
                  <span className="font-semibold text-ink">
                    {i + 1}. {t}
                  </span>
                  <br />
                  {d}
                </li>
              ))}
            </ol>
          </div>
        </main>
      </div>
    </div>
  );
}

function FreighterGlyph() {
  return (
    <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <rect x="2.5" y="5" width="15" height="11" rx="2.5" />
      <path d="M2.5 8.5h15M13 12h1.5" strokeLinecap="round" />
    </svg>
  );
}

// The backdrop: long slanted bands stacked like rock strata, in the brand
// gradient, running off the bottom-left — the sign-in page's only ornament.
function Strata() {
  const bands = [
    { top: "64%", left: "-12%", w: "58%", c: "linear-gradient(90deg,#00c2a8,#1f5eff)", o: 0.95 },
    { top: "70.5%", left: "-6%", w: "46%", c: "#ffb636", o: 1, h: 7 },
    { top: "73%", left: "-16%", w: "70%", c: "linear-gradient(90deg,#1f5eff,#7a3cff)", o: 0.9 },
    { top: "81%", left: "-10%", w: "52%", c: "linear-gradient(90deg,#7a3cff,#1f5eff)", o: 0.35 },
    { top: "58%", left: "72%", w: "40%", c: "linear-gradient(90deg,#1f5eff,#00c2a8)", o: 0.16 },
  ];
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden origin-top-left sm:block" style={{ transform: "skewY(-12deg)" }}>
      {bands.map((b, i) => (
        <div key={i} className="absolute" style={{ top: b.top, left: b.left, width: b.w, height: b.h ?? 40, background: b.c, opacity: b.o }} />
      ))}
    </div>
  );
}
