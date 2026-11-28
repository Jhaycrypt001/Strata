import { useMemo, useState } from "react";

// A small editor window: traffic lights, tabs, line numbers and a hand-rolled
// highlighter (sticky regexes, one pass per line). Good enough for the JS,
// shell and JSON on the landing page; not a general-purpose lexer.

const KEYWORDS = new Set([
  "const", "let", "var", "await", "async", "function", "return", "if", "else", "import", "from",
  "export", "new", "throw", "true", "false", "null", "of", "for", "typeof",
]);

const RULES = {
  js: [
    ["com", /\/\/[^\n]*/y],
    ["str", /`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/y],
    ["num", /\b\d+(?:\.\d+)?\b/y],
    ["word", /[A-Za-z_$][\w$]*/y],
    ["ws", /\s+/y],
    ["pun", /[^\sA-Za-z_$"'`\d/]+|\//y],
  ],
  sh: [
    ["com", /#[^\n]*/y],
    ["str", /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/y],
    ["flag", /(?<=\s|^)-{1,2}[A-Za-z][\w-]*/y],
    ["num", /\b\d+(?:\.\d+)?\b/y],
    ["word", /[A-Za-z_][\w./:-]*/y],
    ["ws", /\s+/y],
    ["pun", /[^\sA-Za-z_"'\d#-]+|-/y],
  ],
};

function tokenizeLine(line, lang) {
  const rules = RULES[lang] ?? RULES.js;
  const out = [];
  let i = 0;
  while (i < line.length) {
    let matched = false;
    for (const [type, re] of rules) {
      re.lastIndex = i;
      const m = re.exec(line);
      if (!m || m[0].length === 0) continue;
      let t = type;
      const text = m[0];
      if (type === "word") {
        const rest = line.slice(i + text.length);
        const prev = line.slice(0, i);
        if (lang === "sh") t = /^curl$/.test(text) ? "fn" : /^https?:/.test(text) ? "str" : "plain";
        else if (KEYWORDS.has(text)) t = "kw";
        else if (/^\s*\(/.test(rest)) t = "fn";
        else if (/\.\s*$/.test(prev)) t = "prop";
        else if (/^\s*:/.test(rest) && !/\?\s*$/.test(prev)) t = "prop";
        else if (/^[A-Z]/.test(text)) t = "type";
        else t = "plain";
      } else if (type === "str" && /^\s*:/.test(line.slice(i + text.length))) {
        t = "key";
      }
      out.push([t, text]);
      i += text.length;
      matched = true;
      break;
    }
    if (!matched) {
      out.push(["plain", line[i]]);
      i += 1;
    }
  }
  return out;
}

const TONE = {
  com: "text-[#6b7f99] italic",
  str: "text-[#7ee0c3]",
  key: "text-[#8ec5ff]",
  num: "text-[#ffc46b]",
  kw: "text-[#c4a1ff]",
  fn: "text-[#6fb3ff]",
  prop: "text-[#a9d1ff]",
  type: "text-[#ffd58a]",
  flag: "text-[#c4a1ff]",
  pun: "text-[#8a9bb3]",
  plain: "text-[#e6edf7]",
  ws: "",
};

export default function CodeWindow({ tabs, className = "" }) {
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);
  const tab = tabs[active];
  const lines = useMemo(() => tab.code.replace(/\n$/, "").split("\n").map((l) => tokenizeLine(l, tab.lang)), [tab]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(tab.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  }

  return (
    <div className={`overflow-hidden rounded-xl bg-[#0d2240] shadow-[0_50px_100px_-20px_rgba(3,10,24,0.6),0_30px_60px_-30px_rgba(0,0,0,0.6)] ring-1 ring-white/10 ${className}`}>
      <div className="flex items-center gap-3 border-b border-white/[0.07] bg-[#0b1d38] pl-2 pr-2 sm:pl-4">
        {/* On phones the lights and Copy give way so all three tabs stay visible. */}
        <div className="hidden shrink-0 gap-1.5 sm:flex" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
        </div>
        <div className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]" role="tablist">
          {tabs.map((t, i) => (
            <button
              key={t.name}
              type="button"
              role="tab"
              aria-selected={i === active}
              onClick={() => setActive(i)}
              className={`relative shrink-0 px-2 py-3 font-mono text-[0.75rem] transition-colors sm:px-3 ${
                i === active ? "text-white" : "text-[#7d8fa9] hover:text-[#c9d5e6]"
              }`}
            >
              {t.name}
              {i === active && <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-gradient-to-r from-[#00d4b4] via-[#1f5eff] to-[#7a3cff]" />}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={copy}
          className="hidden shrink-0 rounded-md px-2.5 py-1.5 text-[0.75rem] font-medium text-[#9fb0c8] transition-colors hover:bg-white/5 hover:text-white sm:block"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="overflow-x-auto">
        <pre className="min-w-max py-4 font-mono text-[0.8125rem] leading-[1.6] [font-variant-ligatures:none]" role="tabpanel">
          <code>
            {lines.map((toks, n) => (
              <div key={n} className="flex pr-6">
                <span className="w-11 shrink-0 select-none pr-4 text-right text-[#45607f] tabular">{n + 1}</span>
                <span className="whitespace-pre">
                  {toks.length === 0 ? " " : toks.map(([t, s], k) => (
                    <span key={k} className={TONE[t]}>
                      {s}
                    </span>
                  ))}
                </span>
              </div>
            ))}
          </code>
        </pre>
      </div>
    </div>
  );
}
