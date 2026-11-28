// 16px line icons, 1.5 stroke — one consistent set for the dashboard.
const P = {
  home: <><path d="M2.5 7 8 2.5 13.5 7v6a.5.5 0 0 1-.5.5H9.5V10h-3v3.5H3a.5.5 0 0 1-.5-.5V7Z" /></>,
  invoice: <><path d="M4 1.5h5.5L12.5 4.5v9.5a.5.5 0 0 1-.5.5H4a.5.5 0 0 1-.5-.5V2a.5.5 0 0 1 .5-.5Z" /><path d="M9.5 1.5v3h3M6 8h4.5M6 10.5h4.5" /></>,
  payments: <><rect x="1.5" y="3.5" width="13" height="9" rx="1.5" /><path d="M1.5 6.5h13M4 10h2.5" /></>,
  recovery: <><path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9" /><path d="M2.5 2.5v3h3" /><path d="M8 5.5V8l1.8 1.2" /></>,
  link: <><path d="M6.8 9.2a2.7 2.7 0 0 0 3.8 0l2.2-2.2a2.7 2.7 0 0 0-3.8-3.8l-.9.9" /><path d="M9.2 6.8a2.7 2.7 0 0 0-3.8 0L3.2 9a2.7 2.7 0 0 0 3.8 3.8l.9-.9" /></>,
  transfer: <><path d="M2.5 5h10M10 2.5 12.5 5 10 7.5" /><path d="M13.5 11h-10M6 8.5 3.5 11 6 13.5" /></>,
  code: <><path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5M9 3 7 13" /></>,
  settings: <><circle cx="8" cy="8" r="2" /><path d="M8 1.5v1.8M8 12.7v1.8M14.5 8h-1.8M3.3 8H1.5M12.6 3.4l-1.3 1.3M4.7 11.3l-1.3 1.3M12.6 12.6l-1.3-1.3M4.7 4.7 3.4 3.4" /></>,
  search: <><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3 3" /></>,
  menu: <><path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" /></>,
  plus: <><path d="M8 3v10M3 8h10" /></>,
  external: <><path d="M6.5 3.5h-3v9h9v-3M9 2.5h4.5V7M13.5 2.5 7.5 8.5" /></>,
  check: <><path d="m3 8.5 3 3 7-7" /></>,
  wallet: <><rect x="1.5" y="3.5" width="13" height="10" rx="2" /><path d="M1.5 6.5h13M11 10h1" /></>,
  bolt: <><path d="M9 1.5 3.5 9h4L7 14.5 12.5 7h-4L9 1.5Z" /></>,
  key: <><circle cx="5" cy="11" r="2.5" /><path d="m6.8 9.2 6.2-6.2M11 5l1.5 1.5M9.5 6.5 11 8" /></>,
  webhook: <><circle cx="4" cy="11.5" r="1.8" /><circle cx="12" cy="11.5" r="1.8" /><circle cx="8" cy="4" r="1.8" /><path d="M5.8 11.5h4.4M7 5.6 4.9 9.8M9 5.6l2.1 4.2" /></>,
  inbox: <><path d="M1.5 9 3.5 3h9l2 6v4a.5.5 0 0 1-.5.5H2a.5.5 0 0 1-.5-.5V9Z" /><path d="M1.5 9h4l1 1.5h3l1-1.5h4" /></>,
  split: <><path d="M2 8h4.5M6.5 8 10 4.5h4M6.5 8 10 11.5h4M12 2.5l2 2-2 2M12 9.5l2 2-2 2" /></>,
};

export function Icon({ name, className = "h-4 w-4" }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[name]}
    </svg>
  );
}
