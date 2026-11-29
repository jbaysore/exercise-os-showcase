import fs from "node:fs";
import path from "node:path";
import type { SyncProvider } from "@/lib/db/schema";
import { dataDir } from "@/lib/demo-paths";

export type SyncSecrets = {
  garmin?: {
    email?: string;
    password?: string;
  };
  hevy?: {
    apiKey?: string;
  };
  cronometer?: {
    /** Optional bearer token if Cronometer API access is available */
    apiToken?: string;
  };
};

function secretsPath() {
  return path.join(dataDir(), "sync-secrets.json");
}

export function readSyncSecrets(): SyncSecrets {
  const p = secretsPath();
  if (!fs.existsSync(p)) return {};
  try {
    return JSON.parse(fs.readFileSync(p, "utf8")) as SyncSecrets;
  } catch {
    return {};
  }
}

export function writeSyncSecrets(next: SyncSecrets) {
  const p = secretsPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(next, null, 2), { mode: 0o600 });
}

export function mergeSyncSecrets(patch: SyncSecrets) {
  const current = readSyncSecrets();
  const next: SyncSecrets = { ...current };
  for (const key of Object.keys(patch) as Array<keyof SyncSecrets>) {
    next[key] = { ...(current[key] ?? {}), ...(patch[key] ?? {}) };
  }
  writeSyncSecrets(next);
  return next;
}

export function clearProviderSecrets(provider: SyncProvider) {
  const current = readSyncSecrets();
  delete current[provider];
  writeSyncSecrets(current);
}

export function inboxDir(provider: SyncProvider) {
  const dir = path.join(dataDir(), "inbox", provider);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function processedDir(provider: SyncProvider) {
  const dir = path.join(dataDir(), "inbox", provider, "processed");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function listInboxFiles(provider: SyncProvider) {
  const dir = inboxDir(provider);
  return fs
    .readdirSync(dir)
    .filter((name) => {
      const full = path.join(dir, name);
      return fs.statSync(full).isFile();
    })
    .map((name) => path.join(dir, name));
}

export function archiveInboxFile(provider: SyncProvider, filePath: string) {
  const base = path.basename(filePath);
  const dest = path.join(
    processedDir(provider),
    `${Date.now()}-${base}`,
  );
  fs.renameSync(filePath, dest);
  return dest;
}
