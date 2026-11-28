import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Logo from "../marketing/Logo.jsx";
import CodePanel from "./CodePanel.jsx";

// ---- chrome ------------------------------------------------------------------------

export function DocsHeader({ onMenu, menuOpen }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/75">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-3 px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5" aria-label="Home">
          <Logo markClassName="h-6 w-6" wordClassName="text-[18px]!" />
        </Link>
        <span className="h-5 w-px bg-line" aria-hidden="true" />
        <Link to="/docs" className="text-[15px] font-semibold text-ink">
          Docs
        </Link>
        <span className="ml-1 hidden rounded-full bg-mist px-2 py-0.5 text-[11.5px] font-semibold text-slate ring-1 ring-line sm:inline">API v1</span>
        <nav className="ml-auto hidden items-center gap-1 text-[14px] font-medium md:flex">
          <Link to="/" className="rounded-md px-3 py-1.5 text-slate hover:text-ink">
            Home
          </Link>
          <Link to="/dashboard" className="rounded-md px-3 py-1.5 text-slate hover:text-ink">
            Dashboard
          </Link>
          <Link to="/signin" className="btn btn-dark btn-sm ml-2">
            Sign in <span className="arrow">→</span>
          </Link>
        </nav>
        <button
          type="button"
          onClick={onMenu}
          aria-expanded={menuOpen}
          aria-controls="docs-nav"
          className="ml-auto inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-[13.5px] font-medium text-ink lg:hidden md:ml-3"
        >
          <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
            {menuOpen ? <path d="m4 4 8 8M12 4l-8 8" /> : <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />}
          </svg>
          Contents
        </button>
      </div>
    </header>
  );
}

// Tracks which section is under the header as the reader scrolls.
export function useScrollSpy(ids, offset = 110) {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top - offset <= 0) current = id;
      }
      // At the very bottom, the last short sections can never reach the top.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = ids[ids.length - 1];
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ids, offset]);
  return active;
}

export function DocsNav({ groups, active, onNavigate }) {
  const parentOf = {};
  for (const g of groups) for (const it of g.items) for (const s of it.sub ?? []) parentOf[s.id] = it.id;
  const activeParent = parentOf[active] ?? active;
  return (
    <nav aria-label="API reference" className="space-y-7 text-[13.5px]">
      {groups.map((g) => (
        <div key={g.title}>
          <p className="px-2.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-mute">{g.title}</p>
          <ul className="mt-2 space-y-px">
            {g.items.map((it) => {
              const on = it.id === activeParent;
              return (
                <li key={it.id}>
                  <a
                    href={`#${it.id}`}
                    onClick={onNavigate}
                    aria-current={active === it.id ? "location" : undefined}
                    className={`block rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                      on ? "bg-[#eef3ff] text-brand" : "text-slate hover:bg-mist hover:text-ink"
                    }`}
                  >
                    {it.label}
                  </a>
                  {on && it.sub && (
                    <ul className="my-1 ml-2.5 space-y-px border-l border-line">
                      {it.sub.map((s) => (
                        <li key={s.id}>
                          <a
                            href={`#${s.id}`}
                            onClick={onNavigate}
                            aria-current={active === s.id ? "location" : undefined}
                            className={`-ml-px block border-l py-1 pl-3.5 pr-2 transition-colors ${
                              active === s.id ? "border-brand font-medium text-ink" : "border-transparent text-slate hover:text-ink"
                            }`}
                          >
                            {s.label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

// ---- content primitives -------------------------------------------------------------

const METHOD = {
  GET: "bg-[#e3f8f3] text-[#0a7d6b]",
  POST: "bg-[#e8efff] text-[#1446d1]",
  PATCH: "bg-[#fff4dc] text-[#9a5b00]",
  DELETE: "bg-[#fde8e8] text-[#b42318]",
};

export function Endpoint({ method, path, auth }) {
  return (
    <p className="mt-3 flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-2 rounded-md bg-mist px-2 py-1 font-mono text-[12.5px] text-ink ring-1 ring-line">
        <span className={`rounded px-1.5 py-px text-[11px] font-bold ${METHOD[method]}`}>{method}</span>
        {path}
      </span>
      {auth && <span className="text-[12px] font-medium text-mute">{auth}</span>}
    </p>
  );
}

// One reference block: prose on the left, a sticky code column on the right.
// `level` 2 = a top-level resource, 3 = an operation inside it.
export function Section({ id, title, level = 3, intro, code, children }) {
  const H = level === 2 ? "h2" : "h3";
  return (
    <section id={id} className={`scroll-mt-20 ${level === 2 ? "border-t border-line pt-12 first:border-t-0 first:pt-0" : "pt-12"}`}>
      <div className="grid grid-cols-1 gap-x-12 gap-y-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,500px)]">
        <div className="min-w-0 max-w-[640px]">
          <H className={level === 2 ? "text-[26px] font-semibold tracking-[-0.02em] text-ink" : "text-[19px] font-semibold tracking-[-0.01em] text-ink"}>
            <a href={`#${id}`} className="group">
              {title}
              <span className="ml-2 text-mute opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true">
                #
              </span>
            </a>
          </H>
          {intro}
          <div className="docs-prose">{children}</div>
        </div>
        {code && <div className="min-w-0 space-y-4 xl:sticky xl:top-20 xl:self-start">{code}</div>}
      </div>
    </section>
  );
}

export function Params({ title = "Parameters", items }) {
  return (
    <div className="mt-6">
      <p className="border-b border-line pb-2 text-[13px] font-semibold text-ink">{title}</p>
      <ul className="divide-y divide-line">
        {items.map((p) => (
          <li key={p.name} className="py-3.5">
            <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <code className="font-mono text-[13px] font-semibold text-ink">{p.name}</code>
              <span className="text-[12.5px] text-mute">{p.type}</span>
              {p.required && <span className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-warn">required</span>}
            </p>
            <div className="mt-1 text-[14px] leading-6 text-slate">{p.children}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Table({ head, rows, mono = 0 }) {
  return (
    <div className="mt-5 overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[420px] text-left text-[13.5px]">
        <thead className="bg-mist text-[12px] font-semibold uppercase tracking-[0.05em] text-mute">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3.5 py-2.5 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => (
            <tr key={i} className="align-top">
              {r.map((cell, j) => (
                <td key={j} className={`px-3.5 py-2.5 leading-6 ${j < mono ? "whitespace-nowrap font-mono text-[12.5px] text-ink" : "text-slate"}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Callout({ tone = "info", title, children }) {
  const t = {
    info: "border-[#cfdcff] bg-[#f4f7ff]",
    warn: "border-[#f6dfb0] bg-[#fffaf0]",
  }[tone];
  return (
    <div className={`mt-5 rounded-lg border px-4 py-3 text-[14px] leading-6 text-slate ${t}`}>
      {title && <p className="font-semibold text-ink">{title}</p>}
      <div className={title ? "mt-0.5" : ""}>{children}</div>
    </div>
  );
}

export const C = ({ children }) => (
  <code className="rounded bg-mist px-1 py-px font-mono text-[0.86em] text-ink ring-1 ring-line">{children}</code>
);

// Request + response pair, the common shape of the right-hand column.
export function Example({ title, request, response, status }) {
  return (
    <>
      {request && <CodePanel title={title} tabs={Array.isArray(request) ? request : [{ label: "curl", code: request, lang: "bash" }]} />}
      {response && <CodePanel title={status ? `Response · ${status}` : "Response"} tabs={[{ label: "json", code: response, lang: "json" }]} />}
    </>
  );
}

// Several request variants, each with its own real response; both panels switch together.
export function Variants({ title, variants }) {
  const [i, setI] = useState(0);
  const v = variants[i];
  return (
    <>
      <CodePanel title={title} active={i} onTab={setI} tabs={variants.map((x) => ({ label: x.label, code: x.request, lang: x.lang ?? "bash" }))} />
      <CodePanel title={`Response · ${v.status ?? 200}`} tabs={[{ label: "json", code: v.response, lang: "json" }]} />
    </>
  );
}

export { CodePanel };
