import { createContext, useContext, useEffect, useRef } from "react";

// The signed-in merchant + their live balance.
export const MerchantCtx = createContext(null);
export const useMerchant = () => useContext(MerchantCtx);

// One SSE connection per dashboard; screens subscribe to it to refresh.
export const LiveCtx = createContext({ subscribe: () => () => {} });

// Call `fn(type, event)` whenever a merchant event arrives. When `types` is
// given, only for those event types (prefix match: "invoice." matches all).
export function useLive(fn, types) {
  const live = useContext(LiveCtx);
  const ref = useRef(fn);
  ref.current = fn;
  const key = types ? types.join("|") : "";
  useEffect(
    () =>
      live.subscribe((type, evt) => {
        if (!key || key.split("|").some((t) => type === t || (t.endsWith(".") && type.startsWith(t)))) ref.current(type, evt);
      }),
    [live, key],
  );
}
