import { join } from "node:path";
import { buildApp } from "./app.ts";
import { openDb } from "./db.ts";
import { APP_ROOT, loadUserRegistry } from "./models/registry.ts";

const port = Number(process.env.COPILOT_PORT ?? 4317);
const registry = loadUserRegistry();
const db = openDb(process.env.COPILOT_DB ?? join(APP_ROOT, "data/copilot.db"));
const app = buildApp({ db, registry, webRoot: join(APP_ROOT, "dist"), port, library: process.env.COPILOT_LIBRARY });

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.once(signal, () => {
    setTimeout(() => process.exit(0), 3_000).unref();
    void app.close().finally(() => process.exit(0));
  });
}

await app.listen({ host: "127.0.0.1", port });
console.log(`Copilot is running at http://127.0.0.1:${port}`);
