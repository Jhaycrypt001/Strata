import { useSyncExternalStore } from "react";

// One shared poller for every live widget on the page, so the hero card, the
// network section and the globe never triple-poll the API. It runs only while
// something is subscribed and pauses while the tab is hidden.
//
// Nothing here is ever invented: until the API answers, values are null and
// the UI shows "—".

const POLL_MS = 5000;

let state = {
  status: "loading", // loading | live | offline
  network: null,
  stats: null,
  updatedAt: null,
};
const listeners = new Set();
let timer = null;
let inflight = null;

function set(patch) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

async function getJson(url, signal) {
  const res = await fetch(url, { signal, headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${url} → ${res.status}`);
  return res.json();
}

async function poll() {
  if (document.hidden) return;
  inflight?.abort();
  const ctrl = new AbortController();
  inflight = ctrl;
  const [network, stats] = await Promise.allSettled([
    getJson("/v1/public/network", ctrl.signal),
    getJson("/v1/public/stats", ctrl.signal),
  ]);
  if (ctrl.signal.aborted) return;
  const net = network.status === "fulfilled" && network.value && Number.isFinite(network.value.latest_ledger) ? network.value : null;
  const st = stats.status === "fulfilled" && stats.value ? stats.value : null;
  set({
    network: net ?? (state.status === "live" ? null : state.network),
    stats: st ?? state.stats,
    status: net ? "live" : "offline",
    updatedAt: net ? Date.now() : state.updatedAt,
  });
}

function onVisibility() {
  if (!document.hidden) poll();
}

function subscribe(listener) {
  listeners.add(listener);
  if (listeners.size === 1) {
    poll();
    timer = setInterval(poll, POLL_MS);
    document.addEventListener("visibilitychange", onVisibility);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      clearInterval(timer);
      timer = null;
      inflight?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    }
  };
}

const snapshot = () => state;

export default function useLiveNetwork() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

// ---- formatting helpers shared by the live widgets ---------------------------

export const DASH = "—";

export function fmtInt(n) {
  return Number.isFinite(n) ? n.toLocaleString("en-US") : DASH;
}

export function fmtSeconds(n) {
  return Number.isFinite(n) ? `${n.toFixed(1)}s` : DASH;
}

// 1 XLM = 10,000,000 stroops.
export function fmtStroopsAsXlm(stroops) {
  if (!Number.isFinite(stroops)) return DASH;
  const xlm = stroops / 1e7;
  return `${xlm.toFixed(7).replace(/0+$/, "").replace(/\.$/, "")} XLM`;
}

export function fmtXlm(value) {
  if (value == null || value === "") return DASH;
  const n = Number(value);
  if (!Number.isFinite(n)) return DASH;
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function ago(iso, now) {
  if (!iso) return DASH;
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  return `${m}m ago`;
}
