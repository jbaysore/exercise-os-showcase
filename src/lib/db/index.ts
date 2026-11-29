import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  sqlite?: Database.Database;
  dbMigrated?: boolean;
};

export function resolveDbPath() {
  const configured = process.env.DATABASE_PATH ?? "data/praxis.sqlite";
  if (path.isAbsolute(configured)) {
    return configured;
  }
  return path.join(/* turbopackIgnore: true */ process.cwd(), configured);
}

function getSqlite() {
  if (globalForDb.sqlite) {
    return globalForDb.sqlite;
  }

  const dbPath = resolveDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const sqlite = new Database(dbPath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  // Staged imports can contain sensitive health/account data. Ensure SQLite
  // overwrites freed content when a staged payload is discarded.
  sqlite.pragma("secure_delete = ON");
  globalForDb.sqlite = sqlite;
  return sqlite;
}

export function getSqliteConnection() {
  return getSqlite();
}

/**
 * Close the singleton before replacing the database file (restore).
 */
export function closeDatabaseConnection() {
  const sqlite = globalForDb.sqlite;
  if (sqlite) {
    try {
      sqlite.pragma("wal_checkpoint(TRUNCATE)");
    } finally {
      sqlite.close();
    }
  }
  globalForDb.sqlite = undefined;
  globalForDb.dbMigrated = false;
}

function ensureMigrated(db: ReturnType<typeof drizzle<typeof schema>>) {
  if (globalForDb.dbMigrated) {
    return;
  }
  const migrationsFolder = path.join(
    /* turbopackIgnore: true */ process.cwd(),
    "drizzle",
  );
  if (fs.existsSync(migrationsFolder)) {
    migrate(db, { migrationsFolder });
  }
  globalForDb.dbMigrated = true;
}

export function getDb() {
  const sqlite = getSqlite();
  const db = drizzle(sqlite, { schema });
  ensureMigrated(db);
  return db;
}
