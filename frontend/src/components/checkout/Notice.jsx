// A checkout notice with an optional fix. Tones: bad (red), warn (amber), info (blue), ok (green).
const TONE = {
  bad: "border-[#f8c9c9] bg-[#fdf2f2] text-[#9b1c1c]",
  warn: "border-[#f6dfb0] bg-[#fffaf0] text-[#7a3e00]",
  info: "border-[#cfdcff] bg-[#f3f6ff] text-[#1a3a8f]",
  ok: "border-[#bfe8d4] bg-[#effaf4] text-[#035c3d]",
};

const GLYPH = {
  bad: <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm-.75 3.5h1.5v4.25h-1.5V4.5Zm0 5.75h1.5v1.5h-1.5v-1.5Z" />,
  warn: <path d="M8.87 1.6a1 1 0 0 0-1.74 0L.6 13.1A1 1 0 0 0 1.47 14.6h13.06a1 1 0 0 0 .87-1.5L8.87 1.6ZM7.25 5.5h1.5v4h-1.5v-4Zm0 5.25h1.5v1.5h-1.5v-1.5Z" />,
  info: <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm.75 11h-1.5V7h1.5v5Zm0-6.25h-1.5v-1.5h1.5v1.5Z" />,
  ok: <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm-1 10.06L3.97 8.03l1.06-1.06L7 8.94l3.97-3.97 1.06 1.06L7 11.06Z" />,
};

export default function Notice({ tone = "bad", title, children, actions = [], className = "" }) {
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={`rounded-lg border px-3.5 py-3 text-[13px] leading-5 ${TONE[tone]} ${className}`}>
      <div className="flex gap-2.5">
        <svg viewBox="0 0 16 16" className="mt-[2px] h-4 w-4 shrink-0" fill="currentColor" aria-hidden="true">
          {GLYPH[tone]}
        </svg>
        <div className="min-w-0 flex-1">
          {title && <p className="font-semibold">{title}</p>}
          {children && <div className={title ? "mt-0.5 opacity-90" : ""}>{children}</div>}
          {actions.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {actions.map((a) =>
                a.href ? (
                  <a
                    key={a.label}
                    href={a.href}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md bg-ink px-2.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-brand"
                  >
                    {a.label}
                    <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                      <path d="M4.5 2.5h5v5M9.5 2.5 3 9" />
                    </svg>
                  </a>
                ) : (
                  <button
                    key={a.label}
                    type="button"
                    onClick={a.onClick}
                    disabled={a.disabled}
                    className={
                      a.primary
                        ? "inline-flex items-center gap-1.5 rounded-md bg-ink px-2.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-brand disabled:opacity-60"
                        : "inline-flex items-center gap-1.5 rounded-md border border-current/25 bg-white/70 px-2.5 py-1.5 text-[12.5px] font-semibold hover:bg-white disabled:opacity-60"
                    }
                  >
                    {a.label}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
