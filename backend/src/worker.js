// Cloudflare entry: `npm run cf:deploy`. One Worker, one URL.
//  - Static web app (frontend/dist) is served by Workers Assets.
//  - /v1/* goes to a single Durable Object, which runs the same Express app as
//    Node does, on the object's own SQLite. One object = one writer, so the
//    synchronous transactions in src/db.js keep their exact meaning.
//  - The poller, expiry sweep and webhook retries run from the object's alarm,
//    which re-arms itself: every 2s while an invoice is open, 20s when idle.
import crypto from "node:crypto";
import { DurableObject } from "cloudflare:workers";
import { handleAsNodeRequest } from "cloudflare:node";
import { Keypair } from "@stellar/stellar-sdk";
import { setSecrets } from "./config.js";
import { setDriver, schemaStatements, one } from "./db.js";
import { app, errorHandler } from "./app.js";
import { pollerTick } from "./poller.js";
import { expireDue } from "./invoices.js";
import { webhookTick } from "./events.js";

// The port is a routing key inside the isolate, not a network port.
const INTERNAL_PORT = 8080;
app.use(errorHandler);
app.listen(INTERNAL_PORT);

const OPEN_DELAY_MS = 2000;
const IDLE_DELAY_MS = 20000;
// Workers Free allows 50 outbound requests per invocation. One alarm tick
// spends at most 20 on Horizon reads plus 20 on webhook deliveries.
const MERCHANTS_PER_TICK = 20;

// node:sqlite-shaped statements over the Durable Object's SQL API.
function durableObjectDriver(storage) {
  const sql = storage.sql;
  // Amounts are BigInt stroops in code; every value fits in 2^53 (cap: 1e15).
  const bind = (args) => args.map((a) => (typeof a === "bigint" ? Number(a) : a === undefined ? null : a));
  return {
    prepare: (text) => ({
      get: (...args) => sql.exec(text, ...bind(args)).toArray()[0],
      all: (...args) => sql.exec(text, ...bind(args)).toArray(),
      run: (...args) => {
        const cursor = sql.exec(text, ...bind(args));
        cursor.toArray();
        return { changes: cursor.rowsWritten };
      },
    }),
    transaction: (fn) => storage.transactionSync(fn),
  };
}

// Server secrets live in the object's own storage, created on first boot.
function loadSecrets(sql) {
  sql.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)`);
  const get = (k) => sql.exec(`SELECT v FROM kv WHERE k = ?`, k).toArray()[0]?.v;
  const ensure = (k, make) => {
    let v = get(k);
    if (!v) {
      v = make();
      sql.exec(`INSERT INTO kv (k, v) VALUES (?, ?)`, k, v);
    }
    return v;
  };
  return {
    sessionSecret: ensure("sessionSecret", () => crypto.randomBytes(32).toString("hex")),
    sep10Seed: ensure("sep10Seed", () => Keypair.random().secret()),
  };
}

export class StrataApi extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    setDriver(durableObjectDriver(ctx.storage));
    for (const stmt of schemaStatements()) ctx.storage.sql.exec(stmt);
    setSecrets(loadSecrets(ctx.storage.sql));
    ctx.blockConcurrencyWhile(async () => {
      if ((await ctx.storage.getAlarm()) == null) await ctx.storage.setAlarm(Date.now() + 1000);
    });
  }

  async fetch(request) {
    const res = await handleAsNodeRequest(INTERNAL_PORT, request);
    // A write may have opened an invoice or queued a webhook: run soon.
    if (request.method !== "GET" && request.method !== "HEAD") await this.soon();
    return res;
  }

  async soon() {
    const at = await this.ctx.storage.getAlarm();
    if (at == null || at > Date.now() + 1500) await this.ctx.storage.setAlarm(Date.now() + 500);
  }

  async alarm() {
    try {
      expireDue();
      await Promise.allSettled([...pollerTick(MERCHANTS_PER_TICK), webhookTick()]);
    } catch (err) {
      console.error("background tick failed:", err);
    }
    await this.ctx.storage.setAlarm(Date.now() + this.nextDelay());
  }

  nextDelay() {
    const open = one(`SELECT EXISTS (SELECT 1 FROM invoices WHERE status IN ('PENDING','PARTIAL')) AS x`).x;
    let delay = open ? OPEN_DELAY_MS : IDLE_DELAY_MS;
    const next = one(`SELECT MIN(next_attempt_at) AS t FROM webhook_deliveries WHERE status IN ('pending','retrying')`).t;
    if (next) delay = Math.min(delay, Math.max(1000, Date.parse(next) - Date.now()));
    return delay;
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === "/v1" || pathname.startsWith("/v1/")) {
      // The rate limiter keys on the caller's IP; pass the real one, and only it.
      const headers = new Headers(request.headers);
      headers.set("X-Forwarded-For", request.headers.get("CF-Connecting-IP") ?? "0.0.0.0");
      const api = env.STRATA.get(env.STRATA.idFromName("strata"));
      return api.fetch(new Request(request, { headers }));
    }
    return env.ASSETS.fetch(request);
  },
};
