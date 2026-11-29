import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { logsDir } from "@/lib/demo-paths";

const IMPORT_LOG_FILE = "importer.jsonl";

export function createImportAttemptId() {
  return randomUUID();
}

export function describeImportError(caught: unknown) {
  if (!(caught instanceof Error)) {
    return { type: typeof caught, message: String(caught) };
  }
  return {
    name: caught.name,
    message: caught.message,
    stack: caught.stack,
    cause:
      caught.cause instanceof Error
        ? {
            name: caught.cause.name,
            message: caught.cause.message,
            stack: caught.cause.stack,
          }
        : caught.cause,
  };
}

export function writeImportDiagnostic(
  event: string,
  details: Record<string, unknown>,
) {
  try {
    const directory = logsDir();
    fs.mkdirSync(directory, { recursive: true });
    fs.appendFileSync(
      path.join(directory, IMPORT_LOG_FILE),
      `${JSON.stringify({
        timestamp: new Date().toISOString(),
        event,
        ...details,
      })}\n`,
      "utf8",
    );
  } catch {
    // Diagnostics must never be able to break or block an import.
  }
}
