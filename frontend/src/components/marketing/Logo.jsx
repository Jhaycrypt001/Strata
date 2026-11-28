import { useId } from "react";
import { BRAND } from "../../lib/brand.js";

// The mark: three slanted layers stacked and offset like rock strata, in the
// teal → blue → violet gradient, with one thin gold accent layer between them.
export function LogoMark({ className = "h-7 w-7", tile = true }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#00c2a8" />
          <stop offset=".55" stopColor="#1f5eff" />
          <stop offset="1" stopColor="#7a3cff" />
        </linearGradient>
      </defs>
      {tile && <rect width="64" height="64" rx="14" fill="#0b1b2f" />}
      <path d="M20 14h30l-6 9H14z" fill={`url(#${id}-g)`} />
      <path d="M17 27.5h30l-1.6 2.4H15.4z" fill="#ffb636" />
      <path d="M20 34h30l-6 9H14z" fill={`url(#${id}-g)`} opacity=".8" />
      <path d="M23 47h24l-4 6H19z" fill={`url(#${id}-g)`} opacity=".55" />
    </svg>
  );
}

export default function Logo({ className = "", markClassName = "h-7 w-7", wordClassName = "" }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark className={markClassName} />
      <span className={`text-[1.3125rem] font-semibold leading-none tracking-[-0.035em] ${wordClassName}`}>
        {BRAND.toLowerCase()}
      </span>
    </span>
  );
}
