import { Link } from "react-router-dom";
import Logo from "./Logo.jsx";
import { BRAND, EXPLORER, NETWORK_LABEL } from "../../lib/brand.js";

// Site footer, shared by marketing and docs pages. Tailwind utilities only.
// Every link goes somewhere real: an in-app route or a public Stellar tool.

const COLUMNS = [
  {
    title: "Products",
    links: [
      { label: "Invoices", to: "/#products" },
      { label: "Payment links", to: "/#products" },
      { label: "Hosted checkout", to: "/#products" },
      { label: "Refunds & payouts", to: "/#products" },
      { label: "Pricing", to: "/#pricing" },
    ],
  },
  {
    title: "Developers",
    links: [
      { label: "Documentation", to: "/docs" },
      { label: "Webhooks", to: "/docs" },
      { label: "API keys", to: "/dashboard" },
      { label: "Sign in with a wallet", to: "/signin" },
    ],
  },
  {
    title: "Network",
    links: [
      { label: "Live network", to: "/#network" },
      { label: "Stellar Expert", href: EXPLORER },
      { label: "Horizon testnet", href: "https://horizon-testnet.stellar.org" },
      { label: "Stellar Laboratory", href: "https://lab.stellar.org" },
      { label: "Freighter wallet", href: "https://www.freighter.app" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Sign in", to: "/signin" },
      { label: "Create account", to: "/signin" },
      { label: "Dashboard", to: "/dashboard" },
    ],
  },
];

export default function SiteFooter() {
  return (
    <footer className="border-t border-line bg-white text-ink">
      <div className="mx-auto w-full max-w-[1120px] px-5 py-14 sm:px-8 sm:py-16">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-[1.3fr_repeat(4,1fr)]">
          <div className="max-w-xs">
            <Link to="/" aria-label="Home" className="inline-block rounded-md">
              <Logo wordClassName="text-ink" />
            </Link>
            <p className="mt-4 text-sm leading-6 text-slate">
              The settlement layer for payments on Stellar. Non-custodial: funds move straight to the merchant&apos;s own wallet.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 md:col-span-4">
            {COLUMNS.map((col) => (
              <div key={col.title}>
                <h3 className="text-[0.8125rem] font-semibold text-ink">{col.title}</h3>
                <ul className="mt-3 space-y-2.5">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      {l.href ? (
                        <a href={l.href} target="_blank" rel="noreferrer" className="text-sm text-slate transition-colors hover:text-ink">
                          {l.label}
                        </a>
                      ) : (
                        <Link to={l.to} className="text-sm text-slate transition-colors hover:text-ink">
                          {l.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-line pt-6 text-[0.8125rem] text-mute sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {BRAND}. Runs on {NETWORK_LABEL} — test XLM has no monetary value.
          </p>
          <p className="inline-flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-teal" aria-hidden="true" />
            Non-custodial by design
          </p>
        </div>
      </div>
    </footer>
  );
}
