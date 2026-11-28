// Node runtime: SQLite file + secrets file under data/. Imported first by
// src/server.js; the Cloudflare entry (src/worker.js) never loads this.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Keypair } from "@stellar/stellar-sdk";
import { setSecrets } from "./config.js";
import { setDriver, schemaStatements } from "./db.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "..");
export const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

// ---- secrets ----------------------------------------------------------------
const secretsFile = path.join(DATA_DIR, "secrets.json");
let stored = {};
try {
  stored = JSON.parse(fs.readFileSync(secretsFile, "utf8"));
} catch {
  stored = {};
}
if (!stored.sessionSecret || !stored.sep10Seed) {
  stored.sessionSecret ||= crypto.randomBytes(32).toString("hex");
  stored.sep10Seed ||= Keypair.random().secret();
  fs.writeFileSync(secretsFile, JSON.stringify(stored, null, 2), { mode: 0o600 });
}
setSecrets(stored);

// ---- database ---------------------------------------------------------------
const db = new DatabaseSync(process.env.DB_PATH || path.join(DATA_DIR, "strata.db"));
db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;`);
for (const stmt of schemaStatements()) db.exec(stmt);

setDriver({
  prepare: (sql) => db.prepare(sql),
  transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  },
});
