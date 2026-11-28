import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation } from "react-router-dom";
import Logo from "./Logo.jsx";
import { HoverArrow } from "./icons.jsx";

// Site header, shared by marketing and docs pages. Tailwind utilities plus the
// index.css helpers only, so it works on any page without marketing.css.
//
//   variant="overlay"  transparent, white text, absolutely positioned over a
//                      hero (the page provides the backdrop)
//   variant="solid"    white bar with a bottom hairline, sticky at the top

export const NAV = [
  { label: "Products", to: "/#products" },
  { label: "Developers", to: "/docs" },
  { label: "Network", to: "/#network" },
  { label: "Pricing", to: "/#pricing" },
];

export default function SiteHeader({ variant = "solid" }) {
  const overlay = variant === "overlay";
  const [open, setOpen] = useState(false);
  const location = useLocation();

  // Close the sheet on navigation.
  useEffect(() => setOpen(false), [location.key]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const shell = overlay
    ? "absolute inset-x-0 top-0 z-30 text-white"
    : "sticky top-0 z-30 border-b border-line bg-white/90 text-ink backdrop-blur-md supports-[backdrop-filter]:bg-white/80";
  const navLink = overlay
    ? "rounded-md px-3 py-2 text-[0.9375rem] font-semibold text-white/90 transition-colors hover:text-white hover:bg-white/10"
    : "rounded-md px-3 py-2 text-[0.9375rem] font-semibold text-ink/80 transition-colors hover:text-ink hover:bg-mist";

  return (
    <header className={shell}>
      <div className="mx-auto flex h-[72px] w-full max-w-[1120px] items-center gap-6 px-5 sm:px-8">
        <Link to="/" className="shrink-0 rounded-md" aria-label="Home">
          <Logo wordClassName={overlay ? "text-white" : "text-ink"} />
        </Link>

        <nav className="hidden flex-1 items-center justify-center gap-1 md:flex" aria-label="Primary">
          {NAV.map((n) => (
            <Link key={n.label} to={n.to} className={navLink}>
              {n.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto hidden items-center gap-2 md:flex">
          <Link
            to="/signin"
            className={`group inline-flex items-center rounded-full px-3 py-2 text-[0.9375rem] font-semibold transition-colors ${
              overlay ? "text-white hover:bg-white/10" : "text-ink hover:text-brand"
            }`}
          >
            Sign in
            <HoverArrow />
          </Link>
          <Link
            to="/signin"
            className={`group inline-flex items-center rounded-full px-4 py-[0.4375rem] text-[0.9375rem] font-semibold transition-colors ${
              overlay ? "bg-white/20 text-white ring-1 ring-white/25 hover:bg-white/30" : "bg-ink text-white hover:bg-brand"
            }`}
          >
            Start now
            <HoverArrow />
          </Link>
        </div>

        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`ml-auto inline-flex h-10 w-10 items-center justify-center rounded-full md:hidden ${
            overlay ? "bg-white/15 text-white ring-1 ring-white/25" : "text-ink hover:bg-mist"
          }`}
          aria-label="Open menu"
          aria-expanded={open}
        >
          <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" aria-hidden="true">
            <path d="M3 6h14M3 10h14M3 14h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {/* Portalled to <body> so no ancestor stacking context can trap it. */}
      {open && createPortal(<MobileSheet onClose={() => setOpen(false)} />, document.body)}
    </header>
  );
}

function MobileSheet({ onClose }) {
  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
      <button type="button" className="absolute inset-0 h-full w-full bg-ink/30 backdrop-blur-[2px]" onClick={onClose} aria-label="Close menu" />
      <div className="relative mx-3 mt-3 overflow-hidden rounded-2xl bg-white text-ink shadow-[0_30px_60px_-12px_rgba(11,27,47,0.35),0_18px_36px_-18px_rgba(11,27,47,0.4)]">
        <div className="flex h-16 items-center justify-between border-b border-line px-5">
          <Link to="/" onClick={onClose} aria-label="Home">
            <Logo wordClassName="text-ink" />
          </Link>
          <button type="button" onClick={onClose} className="inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-mist" aria-label="Close menu">
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" aria-hidden="true">
              <path d="M5 5l10 10M15 5 5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <nav className="grid grid-cols-1 gap-0.5 p-3" aria-label="Mobile">
          {NAV.map((n) => (
            <Link
              key={n.label}
              to={n.to}
              onClick={onClose}
              className="group flex items-center justify-between rounded-xl px-3 py-3 text-[1.0625rem] font-semibold hover:bg-mist"
            >
              {n.label}
              <HoverArrow className="text-mute" />
            </Link>
          ))}
        </nav>
        <div className="grid grid-cols-2 gap-2 border-t border-line bg-mist p-4">
          <Link to="/signin" onClick={onClose} className="btn btn-outline">
            Sign in
          </Link>
          <Link to="/signin" onClick={onClose} className="btn btn-dark">
            Start now
          </Link>
        </div>
      </div>
    </div>
  );
}
