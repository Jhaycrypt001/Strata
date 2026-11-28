import { useId } from "react";

// Product icons: 24px line glyphs stroked with the brand gradient, with a
// single gold accent where it helps the read. Each instance gets its own
// gradient id so several can share a page.

function Icon({ className = "h-7 w-7", children, accent }) {
  const id = useId().replace(/:/g, "");
  const stroke = `url(#${id}-s)`;
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-s`} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#00c2a8" />
          <stop offset=".5" stopColor="#1f5eff" />
          <stop offset="1" stopColor="#7a3cff" />
        </linearGradient>
      </defs>
      <g stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </g>
      {accent}
    </svg>
  );
}

export function InvoiceIcon(props) {
  return (
    <Icon {...props} accent={<circle cx="17.5" cy="17.5" r="2.6" fill="#ffb636" />}>
      <path d="M6 3h9l4 4v6" />
      <path d="M15 3v4h4" />
      <path d="M6 3v18h8" />
      <path d="M9 9h5M9 12.5h7M9 16h3" />
    </Icon>
  );
}

export function LinkIcon(props) {
  return (
    <Icon {...props} accent={<circle cx="12" cy="12" r="1.5" fill="#ffb636" />}>
      <path d="M10 14.5 8.4 16.1a3.3 3.3 0 0 1-4.7-4.7l3-3a3.3 3.3 0 0 1 4.7 0" />
      <path d="M14 9.5l1.6-1.6a3.3 3.3 0 0 1 4.7 4.7l-3 3a3.3 3.3 0 0 1-4.7 0" />
    </Icon>
  );
}

export function CheckoutIcon(props) {
  return (
    <Icon {...props} accent={<rect x="10" y="10" width="4" height="4" rx="1" fill="#ffb636" />}>
      <rect x="5" y="2.5" width="14" height="19" rx="3" />
      <path d="M8 6.5h3v3H8zM13 6.5h3v3h-3zM8 14.5h3v3H8z" />
      <path d="M14 15h2M14 17.5h2" />
    </Icon>
  );
}

export function SplitIcon(props) {
  return (
    <Icon {...props} accent={<circle cx="4.5" cy="12" r="2" fill="#ffb636" />}>
      <path d="M6.5 12h4c2.5 0 3.5-6 6-6h3" />
      <path d="M10.5 12h9" />
      <path d="M10.5 12c2.5 0 3.5 6 6 6h3" />
      <path d="M17.5 4l2 2-2 2M17.5 10l2 2-2 2M17.5 16l2 2-2 2" />
    </Icon>
  );
}

export function RecoveryIcon(props) {
  return (
    <Icon {...props} accent={<circle cx="12" cy="12" r="2" fill="#ffb636" />}>
      <path d="M4 12a8 8 0 1 0 2.4-5.7" />
      <path d="M4 3.5v4h4" />
      <path d="M12 7v1.5M12 15.5V17M7 12h1.5M15.5 12H17" />
    </Icon>
  );
}

export function WebhookIcon(props) {
  return (
    <Icon {...props} accent={<circle cx="18" cy="17" r="2.2" fill="#ffb636" />}>
      <path d="M9.5 8.5a3 3 0 1 1 4.6 2.5L11 16.5" />
      <path d="M6 17a3 3 0 1 1 2.7-4.3" />
      <path d="M8.7 17h7" />
      <path d="M13.5 11.5 16 16" />
    </Icon>
  );
}

export function KeyIcon(props) {
  return (
    <Icon {...props} accent={<circle cx="8" cy="15.5" r="1.4" fill="#ffb636" />}>
      <circle cx="8" cy="15.5" r="4.5" />
      <path d="M11.2 12.3 20 3.5" />
      <path d="M16.5 7l2.5 2.5M14.5 9l1.8 1.8" />
    </Icon>
  );
}

export function LayersIcon(props) {
  return (
    <Icon {...props} accent={<path d="M5 12.2h14" stroke="#ffb636" strokeWidth="1.6" strokeLinecap="round" />}>
      <path d="M6 4.5h14l-3 4H3z" />
      <path d="M6 15.5h14l-3 4H3z" />
    </Icon>
  );
}

export function WalletIcon(props) {
  return (
    <Icon {...props} accent={<circle cx="16.5" cy="13.5" r="1.6" fill="#ffb636" />}>
      <path d="M19 7V5.5A1.5 1.5 0 0 0 17.5 4H5a2 2 0 0 0 0 4" />
      <path d="M3 6v12a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-3" />
      <path d="M20 11h-4a2.5 2.5 0 0 0 0 5h4z" />
      <path d="M5 8h14a1 1 0 0 1 1 1v2" />
    </Icon>
  );
}

export function ShieldIcon(props) {
  return (
    <Icon {...props} accent={<path d="m9 12 2 2 4-4" stroke="#ffb636" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}>
      <path d="M12 3 5 6v5.5c0 4.2 3 7.6 7 9.5 4-1.9 7-5.3 7-9.5V6z" />
    </Icon>
  );
}

export function BoltIcon(props) {
  return (
    <Icon {...props}>
      <path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z" />
    </Icon>
  );
}

// Stripe-style hover arrow: a chevron that grows a shaft and nudges right when
// the nearest `.group` ancestor is hovered. Tailwind utilities only.
export function HoverArrow({ className = "" }) {
  return (
    <svg viewBox="0 0 10 10" className={`ml-1.5 inline-block h-2.5 w-2.5 shrink-0 overflow-visible ${className}`} fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M0 5h7" className="opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
        <path d="M1 1l4 4-4 4" className="transition-transform duration-150 group-hover:translate-x-[3px]" />
      </g>
    </svg>
  );
}

export function ChevronRight({ className = "h-3 w-3" }) {
  return (
    <svg viewBox="0 0 10 10" className={className} fill="none" aria-hidden="true">
      <path d="M3.5 1.5 7 5l-3.5 3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
