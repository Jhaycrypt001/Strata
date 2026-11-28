import { useCallback, useEffect, useRef, useState } from "react";

// Every error from the Strata API has the shape {error: {code, message, ...}}.
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message ?? (status === 0 ? "Can't reach the Strata API" : `Request failed (${status})`));
    this.status = status;
    this.code = body?.error?.code ?? `http_${status}`;
    this.body = body;
  }
}

export async function api(path, { method = "GET", body, signal } = {}) {
  let res;
  try {
    res = await fetch(`/v1${path}`, {
      method,
      credentials: "same-origin",
      headers: body !== undefined ? { "content-type": "application/json" } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new ApiError(0, null);
  }
  let json = null;
  try {
    json = await res.json();
  } catch {}
  if (!res.ok) throw new ApiError(res.status, json);
  return json;
}

api.get = (path, opts) => api(path, opts);
api.post = (path, body = {}) => api(path, { method: "POST", body });
api.patch = (path, body = {}) => api(path, { method: "PATCH", body });
api.del = (path) => api(path, { method: "DELETE" });

// Load a resource; re-runs when `path` changes. `reload()` refetches without
// flashing the loading state, so live screens do not flicker.
export function useApi(path) {
  const [state, setState] = useState({ data: null, error: null, loading: !!path });
  const seq = useRef(0);
  const load = useCallback(
    async (quiet) => {
      if (!path) return;
      const n = ++seq.current;
      if (!quiet) setState((s) => ({ ...s, loading: true, error: null }));
      try {
        const data = await api.get(path);
        if (n === seq.current) setState({ data, error: null, loading: false });
      } catch (error) {
        if (n === seq.current) setState((s) => ({ data: quiet ? s.data : null, error, loading: false }));
      }
    },
    [path],
  );
  useEffect(() => {
    load(false);
  }, [load]);
  return { ...state, reload: () => load(true), setData: (fn) => setState((s) => ({ ...s, data: fn(s.data) })) };
}

// Subscribe to a Strata server-sent event stream. The handler gets
// (type, event) where event is {type, id?, created_at?, data}.
export function useEventStream(url, handler) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!url) return;
    const es = new EventSource(url, { withCredentials: true });
    const onAny = (e) => {
      let data = null;
      try {
        data = JSON.parse(e.data);
      } catch {}
      ref.current?.(e.type, data);
    };
    const types = [
      "snapshot", "hello", "invoice.created", "invoice.partially_paid", "invoice.paid", "invoice.overpaid",
      "invoice.underpaid", "invoice.expired", "invoice.cancelled", "payment.unmatched", "payment.attached",
      "payment.dismissed", "transfer.succeeded", "transfer.failed", "webhook.test", "webhook.delivery",
    ];
    for (const t of types) es.addEventListener(t, onAny);
    return () => es.close();
  }, [url]);
}
