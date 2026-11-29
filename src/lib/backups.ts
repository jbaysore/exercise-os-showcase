import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import {
  closeDatabaseConnection,
  getDb,
  getSqliteConnection,
  resolveDbPath,
} from "@/lib/db";
import { recordAuditEvent } from "@/lib/audit";
import { auditEvents } from "@/lib/db/schema";
import { dataExportRequests, type DataExportRequest } from "@/lib/db/schema";

export function serializeCurrentDatabase() {
  getDb();
  return getSqliteConnection().serialize();
}

export function currentBackupFilename() {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace("T", "-")
    .replace(/\.\d{3}Z$/, "Z");
  return `praxis-${stamp}.sqlite`;
}

export function backupMeta() {
  return {
    path: resolveDbPath(),
    filename: currentBackupFilename(),
  };
}

export function createLocalSafetyBackup(label: "import-health") {
  const buffer = serializeCurrentDatabase();
  if (buffer.subarray(0, 16).toString("binary") !== "SQLite format 3\u0000") {
    throw new Error("Could not create a valid SQLite safety backup.");
  }

  const databasePath = resolveDbPath();
  const directory = path.join(
    /* turbopackIgnore: true */ path.dirname(databasePath),
    "backups",
  );
  fs.mkdirSync(directory, { recursive: true });
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace("T", "-")
    .replace(".", "-");
  const token = randomBytes(4).toString("hex");
  const filename = `praxis-before-${label}-${stamp}-${token}.sqlite`;
  const backupPath = path.join(/* turbopackIgnore: true */ directory, filename);
  fs.writeFileSync(backupPath, buffer, { flag: "wx" });

  return {
    path: backupPath,
    filename,
    byteSize: buffer.length,
  };
}

export function noteBackupDownloaded() {
  recordAuditEvent({
    action: "backup.download",
    entityType: "database",
    entityId: "praxis",
    summary: "Downloaded SQLite backup",
  });
}

function removeDatabaseSidecars(dbPath: string) {
  for (const sidecar of [`${dbPath}-wal`, `${dbPath}-shm`]) {
    if (fs.existsSync(sidecar)) fs.rmSync(sidecar);
  }
}

function preserveExportRequestLedger(
  restored: ReturnType<typeof getDb>,
  preservedRows: DataExportRequest[],
) {
  if (!preservedRows.length) return;
  const restoredRows = restored
    .select()
    .from(dataExportRequests)
    .orderBy(dataExportRequests.id)
    .all();
  const sharedLength = Math.min(restoredRows.length, preservedRows.length);
  for (let index = 0; index < sharedLength; index += 1) {
    if (
      restoredRows[index].requestId !== preservedRows[index].requestId ||
      restoredRows[index].recordHash !== preservedRows[index].recordHash
    ) {
      throw new Error(
        "Backup contains an incompatible protected export-request history.",
      );
    }
  }
  if (restoredRows.length < preservedRows.length) {
    restored
      .insert(dataExportRequests)
      .values(preservedRows.slice(restoredRows.length))
      .run();
  }
}

/**
 * Replace the live database with an uploaded SQLite backup buffer.
 * Creates a rollback file and restores it if integrity check fails.
 */
export function restoreDatabaseFromBuffer(buffer: Buffer) {
  if (buffer.length === 0) throw new Error("The backup file is empty.");
  if (buffer.subarray(0, 16).toString("binary") !== "SQLite format 3\u0000") {
    throw new Error("This is not a valid SQLite database backup.");
  }

  const dbPath = resolveDbPath();
  const directory = path.dirname(dbPath);
  fs.mkdirSync(directory, { recursive: true });
  const token = randomBytes(6).toString("hex");
  const candidatePath = path.join(
    /* turbopackIgnore: true */ directory,
    `.restore-candidate-${token}.sqlite`,
  );
  const rollbackPath = path.join(
    /* turbopackIgnore: true */ directory,
    `.restore-rollback-${token}.sqlite`,
  );
  let movedOriginal = false;

  try {
    // Snapshot current DB bytes before close (for safety audit path).
    let preBytes: Buffer | null = null;
    let preservedExportRequests: DataExportRequest[] = [];
    try {
      preBytes = serializeCurrentDatabase();
      preservedExportRequests = getDb()
        .select()
        .from(dataExportRequests)
        .orderBy(dataExportRequests.id)
        .all();
    } catch {
      preBytes = null;
      preservedExportRequests = [];
    }

    fs.writeFileSync(candidatePath, buffer, { flag: "wx" });
    closeDatabaseConnection();
    removeDatabaseSidecars(dbPath);

    if (fs.existsSync(dbPath)) {
      if (preBytes) {
        fs.writeFileSync(rollbackPath, preBytes);
      } else {
        fs.renameSync(dbPath, rollbackPath);
      }
      if (fs.existsSync(dbPath)) fs.rmSync(dbPath);
      movedOriginal = true;
    }

    fs.renameSync(candidatePath, dbPath);

    const restored = getDb();
    restored.select().from(auditEvents).limit(1).all();
    // Restoring an older backup may roll back ordinary data, but it must not
    // erase or rewrite the protected record of prior XLSX export requests.
    preserveExportRequestLedger(restored, preservedExportRequests);
    const integrity = getSqliteConnection().pragma("quick_check", {
      simple: true,
    });
    if (integrity !== "ok") {
      throw new Error(
        `Restored database failed integrity check: ${String(integrity)}`,
      );
    }

    if (movedOriginal && fs.existsSync(rollbackPath)) fs.rmSync(rollbackPath);

    recordAuditEvent({
      action: "backup.restore",
      entityType: "database",
      entityId: "praxis",
      summary: "Restored database from uploaded SQLite backup",
    });

    return { ok: true as const };
  } catch (error) {
    closeDatabaseConnection();
    removeDatabaseSidecars(dbPath);
    if (movedOriginal && fs.existsSync(rollbackPath)) {
      if (fs.existsSync(dbPath)) fs.rmSync(dbPath);
      fs.renameSync(rollbackPath, dbPath);
      getDb();
    }
    throw error;
  } finally {
    if (fs.existsSync(candidatePath)) fs.rmSync(candidatePath);
  }
}
