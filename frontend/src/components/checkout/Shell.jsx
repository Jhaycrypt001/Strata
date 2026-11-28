import { Link } from "react-router-dom";
import Logo, { LogoMark } from "../marketing/Logo.jsx";
import { TestnetStrip } from "../ui.jsx";
import { short } from "../../lib/format.js";
import { BRAND } from "../../lib/brand.js";
import "./checkout.css";

// The API falls back to "Unnamed merchant" when a merchant never set a name;
// show their account instead, which is what the buyer can actually verify.
export const hasName = (m) => !!m?.name && m.name !== "Unnamed merchant";
export const merchantLabel = (m) => (hasName(m) ? m.name : short(m?.address ?? "", 4));

export function MerchantMark({ merchant, className = "h-8 w-8" }) {
  if (!hasName(merchant)) return <LogoMark className={`${className} rounded-[9px]`} />;
  return (
    <span
      aria-hidden="true"
      className={`${className} grid shrink-0 place-items-center rounded-[9px] bg-[linear-gradient(135deg,#00c2a8_0%,#1f5eff_55%,#7a3cff_100%)] text-[14px] font-semibold text-white shadow-[0_1px_2px_rgba(10,25,48,0.2)]`}
    >
      {merchant.name.trim()[0].toUpperCase()}
    </span>
  );
}

export function MerchantHeader({ merchant }) {
  return (
    <div className="flex items-center gap-2.5">
      <MerchantMark merchant={merchant} />
      <span className="truncate text-[15px] font-semibold text-ink" title={merchant?.address}>
        {merchantLabel(merchant)}
      </span>
      <span className="rounded-[4px] bg-[#ffd7a1] px-1.5 py-[3px] text-[10.5px] font-bold uppercase leading-none tracking-[0.06em] text-[#7a3e00]">
        Testnet
      </span>
    </div>
  );
}

export function PoweredBy({ merchant }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[12px] text-mute">
      <Link to="/" className="inline-flex items-center gap-1.5 hover:text-ink" aria-label={`Powered by ${BRAND}`}>
        <span>Powered by</span>
        <Logo markClassName="h-[15px] w-[15px]" wordClassName="text-[13px]! text-slate" className="gap-1!" />
      </Link>
      <span className="hidden h-3.5 w-px bg-line sm:block" />
      <span className="leading-4">
        Non-custodial: funds go straight to {hasName(merchant) ? `${merchant.name}'s` : "the merchant's"} Stellar account
      </span>
    </div>
  );
}

// Stripe-Checkout split: summary on the left, the action pane on the right
// (with the long soft shadow down its edge). Stacks on small screens.
export function CheckoutShell({ merchant, summary, children }) {
  return (
    <div className="flex min-h-screen flex-col bg-white text-ink">
      <TestnetStrip />
      <div className="flex flex-1 flex-col lg:flex-row">
        <section className="lg:flex lg:w-1/2 lg:justify-end">
          <div className="mx-auto flex w-full max-w-[480px] flex-col px-5 pb-6 pt-8 sm:px-8 lg:mx-0 lg:min-h-[calc(100vh-28px)] lg:px-14 lg:pb-10 lg:pt-[72px]">
            <MerchantHeader merchant={merchant} />
            <div className="mt-8 lg:mt-12">{summary}</div>
            <div className="mt-auto hidden pt-12 lg:block">
              <PoweredBy merchant={merchant} />
            </div>
          </div>
        </section>
        <section className="co-pane border-t border-line lg:flex lg:w-1/2 lg:justify-start lg:border-t-0">
          <div className="mx-auto w-full max-w-[480px] px-5 pb-10 pt-8 sm:px-8 lg:mx-0 lg:px-14 lg:pt-[72px]">
            {children}
            <div className="mt-10 border-t border-line pt-5 lg:hidden">
              <PoweredBy merchant={merchant} />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

// Full-page message for "not found" / unreachable states.
export function CheckoutMessage({ icon, title, body, action }) {
  return (
    <div className="flex min-h-screen flex-col bg-white text-ink">
      <TestnetStrip />
      <div className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <div className="mb-5 grid h-12 w-12 place-items-center rounded-full bg-mist text-slate">{icon}</div>
        <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{title}</h1>
        <p className="mt-2 max-w-[380px] text-[14.5px] leading-6 text-slate">{body}</p>
        {action && <div className="mt-6">{action}</div>}
      </div>
      <div className="flex justify-center pb-8">
        <Link to="/" className="inline-flex items-center gap-1.5 text-[12px] text-mute hover:text-ink">
          Powered by <Logo markClassName="h-[15px] w-[15px]" wordClassName="text-[13px]! text-slate" className="gap-1!" />
        </Link>
      </div>
    </div>
  );
}

export const Icon = {
  wallet: (
    <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="2.5" y="4.5" width="15" height="11.5" rx="2" />
      <path d="M2.5 7.5h15M13 11.25h1.5" strokeLinecap="round" />
    </svg>
  ),
  qr: (
    <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="3" y="3" width="5.5" height="5.5" rx="1" />
      <rect x="11.5" y="3" width="5.5" height="5.5" rx="1" />
      <rect x="3" y="11.5" width="5.5" height="5.5" rx="1" />
      <path d="M11.5 11.5h2v2M17 11.5v0M15.5 15h1.5v2M11.5 16v1" strokeLinecap="round" />
    </svg>
  ),
  manual: (
    <svg viewBox="0 0 20 20" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="6.5" y="6.5" width="10" height="10" rx="1.8" />
      <path d="M13.5 6.5V4.8a1.3 1.3 0 0 0-1.3-1.3H4.8a1.3 1.3 0 0 0-1.3 1.3v7.4a1.3 1.3 0 0 0 1.3 1.3h1.7" />
    </svg>
  ),
  clock: (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" strokeLinecap="round" />
    </svg>
  ),
  ban: (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="m6 6 12 12" />
    </svg>
  ),
  half: (
    <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" />
    </svg>
  ),
  search: (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" strokeLinecap="round" />
    </svg>
  ),
  offline: (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M4 9.5a12 12 0 0 1 16 0M7 13a7.5 7.5 0 0 1 10 0M10 16.5a3 3 0 0 1 4 0" strokeLinecap="round" />
      <path d="m4 4 16 16" strokeLinecap="round" />
    </svg>
  ),
};
