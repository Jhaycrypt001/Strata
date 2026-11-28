// Node entry: `npm start`. Boots SQLite + secrets from data/, serves the API
// (and the built web app when frontend/dist exists), and runs the background
// workers on timers. The Cloudflare entry is src/worker.js.
import { ROOT } from "./boot-node.js";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { BRAND, PORT, PUBLIC_APP_URL } from "./config.js";
import { app, errorHandler } from "./app.js";
import { startPoller } from "./poller.js";
import { startExpiryWorker } from "./invoices.js";
import { startWebhookWorker } from "./events.js";

// Serve the built web app from the same origin when it exists (production).
const dist = path.resolve(ROOT, "../frontend/dist");
if (fs.existsSync(path.join(dist, "index.html"))) {
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  app.get("*", (req, res) => res.sendFile(path.join(dist, "index.html")));
}
app.use(errorHandler);

startPoller();
startExpiryWorker();
startWebhookWorker();

app.listen(PORT, () => {
  console.log(`${BRAND} API on http://localhost:${PORT}  ·  Stellar testnet  ·  app ${PUBLIC_APP_URL}`);
});
