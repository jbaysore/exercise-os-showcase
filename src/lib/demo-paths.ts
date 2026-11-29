/**
 * Filesystem side of demo mode (Node runtime only — never imported by proxy.ts).
 *
 * The sandbox runs from the same checkout as production, so anything resolved
 * against `process.cwd()` would otherwise land in production's `data/`. That
 * matters most for `data/sync-secrets.json`: the one file that must never be
 * reachable from a guest-facing process.
 */

import fs from "node:fs";
import path from "node:path";
import { isDemoMode } from "@/lib/demo";

/** Mutable non-database state: sync secrets and provider inbox folders. */
export function dataDir(): string {
  const root = /* turbopackIgnore: true */ process.cwd();
  return isDemoMode()
    ? path.join(root, "demo", "data", "runtime")
    : path.join(root, "data");
}

/** Diagnostic logs. Sandbox chatter stays out of production's logs/. */
export function logsDir(): string {
  const root = /* turbopackIgnore: true */ process.cwd();
  return isDemoMode()
    ? path.join(root, "demo", "data", "logs")
    : path.join(root, "logs");
}

function samePath(a: string, b: string) {
  return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
}

/**
 * Fail closed when the demo process is pointed at production state.
 * Called from instrumentation before anything opens the database.
 */
export function assertDemoIsolation(databasePath: string): void {
  if (!isDemoMode()) return;
  const root = process.cwd();

  const forbiddenDbs = [
    path.join(root, "data", "praxis.sqlite"),
    path.join(root, "praxis.sqlite"),
  ];
  if (forbiddenDbs.some((p) => samePath(p, databasePath))) {
    throw new Error(
      `[demo] REFUSING to start: DATABASE_PATH resolves to the production database (${databasePath}).`,
    );
  }

  if (samePath(dataDir(), path.join(root, "data"))) {
    throw new Error(
      "[demo] REFUSING to start: the demo data directory resolves to production data/.",
    );
  }

  // A secrets file under the demo data dir would be a leftover, never a
  // credential source. Remove it rather than letting a provider go "ready".
  const straySecrets = path.join(dataDir(), "sync-secrets.json");
  if (fs.existsSync(straySecrets)) {
    fs.rmSync(straySecrets, { force: true });
  }
}
