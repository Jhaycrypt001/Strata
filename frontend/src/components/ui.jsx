import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { copy, short } from "../lib/format.js";
import { explorerAccount, explorerTx } from "../lib/brand.js";

export function Badge({ meta, className = "" }) {
  if (!meta) return null;
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-[5px] px-1.5 py-[3px] text-[11.5px] font-semibold leading-none ${meta.cls} ${className}`}>
      {meta.label}
    </span>
  );
}

export function Spinner({ className = "" }) {
  // Always sized: an unsized SVG stretches to fill its container (className="mx-auto" alone
  // used to drop the default and paint a giant arc over the page while it loaded).
  const sized = /(^|\s)(h|size)-/.test(className) ? className : `h-4 w-4 ${className}`;
  return (
    <svg className={`animate-spin ${sized}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function ErrorNote({ error, className = "" }) {
  if (!error) return null;
  const message = typeof error === "string" ? error : error.message;
  return (
    <div role="alert" className={`flex gap-2 rounded-lg border border-[#f8c9c9] bg-[#fdf2f2] px-3 py-2.5 text-[13px] leading-5 text-[#9b1c1c] ${className}`}>
      <svg viewBox="0 0 16 16" className="mt-0.5 h-4 w-4 shrink-0" fill="currentColor" aria-hidden="true">
        <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm-.75 3.5h1.5v4.25h-1.5V4.5Zm0 5.75h1.5v1.5h-1.5v-1.5Z" />
      </svg>
      <span>{message}</span>
    </div>
  );
}

export function Empty({ title, body, action, icon }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      {icon && <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-mist text-mute">{icon}</div>}
      <p className="text-[15px] font-semibold text-ink">{title}</p>
      {body && <p className="mt-1 max-w-sm text-[13.5px] leading-5 text-slate">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function CopyButton({ value, label = "Copy", className = "btn btn-outline btn-sm" }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        if (await copy(value)) {
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        }
      }}
    >
      {done ? (
        <>
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-ok" fill="none" stroke="currentColor" strokeWidth="2"><path d="m3 8.5 3 3 7-7" /></svg>
          Copied
        </>
      ) : (
        label
      )}
    </button>
  );
}

// An inline copy icon for mono values (addresses, memos, hashes).
export function CopyInline({ value, className = "" }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      title="Copy"
      aria-label="Copy"
      className={`inline-flex h-6 w-6 items-center justify-center rounded text-mute hover:bg-mist hover:text-ink ${className}`}
      onClick={async (e) => {
        e.stopPropagation();
        if (await copy(value)) {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        }
      }}
    >
      {done ? (
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-ok" fill="none" stroke="currentColor" strokeWidth="2"><path d="m3 8.5 3 3 7-7" /></svg>
      ) : (
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" /><path d="M10.5 3.5v-1a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h1" /></svg>
      )}
    </button>
  );
}

export function Address({ value, n = 4, link = true, className = "" }) {
  if (!value) return <span className="text-mute">—</span>;
  return (
    <span className={`inline-flex items-center gap-0.5 font-mono text-[12.5px] ${className}`}>
      {link ? (
        <a href={explorerAccount(value)} target="_blank" rel="noreferrer" className="hover:text-brand hover:underline" title={value} onClick={(e) => e.stopPropagation()}>
          {short(value, n)}
        </a>
      ) : (
        <span title={value}>{short(value, n)}</span>
      )}
      <CopyInline value={value} />
    </span>
  );
}

export function TxLink({ hash, className = "" }) {
  if (!hash) return <span className="text-mute">—</span>;
  return (
    <a
      href={explorerTx(hash)}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={`inline-flex items-center gap-1 font-mono text-[12.5px] text-brand hover:underline ${className}`}
      title={hash}
    >
      {hash.slice(0, 8)}…{hash.slice(-4)}
      <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M4.5 2.5h5v5M9.5 2.5 3 9" /></svg>
    </a>
  );
}

export function QR({ value, size = 184, className = "" }) {
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let live = true;
    QRCode.toString(value, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0b1b2f", light: "#ffffff" } })
      .then((s) => live && setSvg(s))
      .catch(() => live && setSvg(""));
    return () => {
      live = false;
    };
  }, [value]);
  return <div className={className} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function Modal({ open, onClose, title, children, footer, width = "max-w-lg" }) {
  const panel = useRef(null);
  // Callers pass inline closures; keep the latest in a ref so the open effect
  // runs once per open (re-running it would steal focus while typing).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && closeRef.current?.();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const t = setTimeout(() => panel.current?.querySelector("input:not([type=checkbox]),select,textarea")?.focus(), 30);
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[rgba(10,25,48,0.42)] px-4 py-[8vh] backdrop-blur-[1px]" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={panel} role="dialog" aria-modal="true" aria-label={title} className={`w-full ${width} overflow-hidden rounded-xl bg-white shadow-[0_30px_60px_-12px_rgba(10,25,48,0.35),0_18px_36px_-18px_rgba(0,0,0,0.3)]`}>
        <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-mute hover:bg-mist hover:text-ink">
            <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="m4 4 8 8M12 4l-8 8" /></svg>
          </button>
        </div>
        <div className="px-5 py-5">{children}</div>
        {footer && <div className="flex items-center justify-end gap-2 border-t border-line bg-mist px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

// ---- toasts ----------------------------------------------------------------------------
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((message, tone = "ok") => {
    const id = Math.random().toString(36).slice(2);
    setItems((xs) => [...xs, { id, message, tone }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 4200);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2">
        {items.map((t) => (
          <div key={t.id} className="pointer-events-auto flex items-center gap-2 rounded-lg bg-ink px-4 py-2.5 text-[13.5px] font-medium text-white shadow-lg">
            <span className={`h-1.5 w-1.5 rounded-full ${t.tone === "bad" ? "bg-[#ff6b6b]" : t.tone === "warn" ? "bg-gold" : "bg-teal"}`} />
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// The amber strip every test-network screen carries (Stripe's "Test mode").
export function TestnetStrip({ className = "" }) {
  return (
    <div className={`flex h-7 items-center justify-center gap-2 bg-[#ffd7a1] text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#7a3e00] ${className}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-[#c25e00]" />
      Stellar testnet · test XLM has no real value
    </div>
  );
}
