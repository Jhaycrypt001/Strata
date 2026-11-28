import { useState } from "react";
import { copy } from "../../lib/format.js";

// A tiny, dependency-free highlighter for the three languages the docs use.
const RULES = {
  bash: [
    ["c", /#[^\n]*/y],
    ["s", /"(?:\\.|[^"\\])*"|'[^']*'/y],
    ["k", /\b(?:curl|export)\b/y],
    ["f", /(?<=\s)--?[a-zA-Z][\w-]*/y],
    ["v", /\$[A-Z_]+/y],
  ],
  js: [
    ["c", /\/\/[^\n]*/y],
    ["s", /`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/y],
    ["k", /\b(?:import|from|export|const|let|async|await|function|return|if|else|throw|new|try|catch|of|for|true|false|null)\b/y],
    ["n", /\b\d+(?:\.\d+)?\b/y],
    ["p", /\b[a-zA-Z_]\w*(?=\()/y],
  ],
  json: [
    ["p", /"(?:\\.|[^"\\])*"(?=\s*:)/y],
    ["s", /"(?:\\.|[^"\\])*"/y],
    ["n", /-?\b\d+(?:\.\d+)?\b/y],
    ["k", /\b(?:true|false|null)\b/y],
  ],
  text: [],
};

const COLOR = {
  c: "text-[#6b7f99] italic",
  s: "text-[#7fe0c6]",
  k: "text-[#c4a7ff]",
  f: "text-[#8fb6ff]",
  v: "text-[#ffcf7a]",
  n: "text-[#ffb67a]",
  p: "text-[#8fb6ff]",
};

function highlight(code, lang) {
  const rules = RULES[lang] ?? [];
  const out = [];
  let plain = "";
  let i = 0;
  outer: while (i < code.length) {
    for (const [cls, re] of rules) {
      re.lastIndex = i;
      const m = re.exec(code);
      if (m && m[0].length) {
        if (plain) out.push(plain), (plain = "");
        out.push(
          <span key={i} className={COLOR[cls]}>
            {m[0]}
          </span>,
        );
        i += m[0].length;
        continue outer;
      }
    }
    // Step over a whole word at once so keywords can't match mid-identifier.
    const w = /[A-Za-z0-9_$]+/y;
    w.lastIndex = i;
    const wm = w.exec(code);
    const step = wm ? wm[0].length : 1;
    plain += code.slice(i, i + step);
    i += step;
  }
  if (plain) out.push(plain);
  return out;
}

const METHOD_TONE = {
  GET: "text-[#7fe0c6]",
  POST: "text-[#8fb6ff]",
  PATCH: "text-[#ffcf7a]",
  DELETE: "text-[#ff9b9b]",
};

// A dark code panel. `tabs` = [{label, code, lang}], `title` optional, e.g. "POST /v1/invoices".
// Pass `active` + `onTab` to drive the tab from outside (a request panel and its
// response panel switching together).
export default function CodePanel({ title, tabs, className = "", active: controlled, onTab }) {
  const [own, setOwn] = useState(0);
  const active = controlled ?? own;
  const setActive = onTab ?? setOwn;
  const [done, setDone] = useState(false);
  const tab = tabs[Math.min(active, tabs.length - 1)];
  const [method, ...rest] = (title ?? "").split(" ");
  const isEndpoint = METHOD_TONE[method];

  return (
    <div className={`overflow-hidden rounded-xl bg-[#0d1f38] shadow-[0_18px_36px_-18px_rgba(10,25,48,0.55)] ring-1 ring-white/5 ${className}`}>
      <div className="flex items-center gap-3 border-b border-white/[0.07] bg-[#11264a] px-4">
        {title ? (
          <p className="min-w-0 truncate py-2.5 font-mono text-[12px] text-[#c9d6ea]">
            {isEndpoint ? (
              <>
                <span className={`font-semibold ${METHOD_TONE[method]}`}>{method}</span> {rest.join(" ")}
              </>
            ) : (
              title
            )}
          </p>
        ) : null}
        {tabs.length > 1 && (
          <div className={`flex items-center gap-1 ${title ? "ml-auto" : ""}`} role="tablist">
            {tabs.map((t, i) => (
              <button
                key={t.label}
                type="button"
                role="tab"
                aria-selected={i === active}
                onClick={() => setActive(i)}
                className={`rounded-md px-2 py-1 text-[12px] font-medium transition-colors ${
                  i === active ? "bg-white/10 text-white" : "text-[#8ea3c2] hover:text-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
        {tabs.length === 1 && !title && <p className="py-2.5 text-[12px] font-medium text-[#8ea3c2]">{tab.label}</p>}
        <button
          type="button"
          onClick={async () => {
            if (await copy(tab.code)) {
              setDone(true);
              setTimeout(() => setDone(false), 1400);
            }
          }}
          className={`${tabs.length > 1 && title ? "" : "ml-auto"} inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 text-[12px] font-medium text-[#8ea3c2] hover:bg-white/10 hover:text-white`}
          aria-label="Copy code"
        >
          {done ? (
            <>
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 text-[#7fe0c6]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="m3 8.5 3 3 7-7" />
              </svg>
              Copied
            </>
          ) : (
            <>
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
                <path d="M10.5 3.5v-1a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h1" />
              </svg>
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="max-h-[560px] overflow-auto px-4 py-3.5 font-mono text-[12.5px] leading-[1.7] text-[#dbe4f0]">
        <code>{highlight(tab.code, tab.lang ?? "text")}</code>
      </pre>
    </div>
  );
}
