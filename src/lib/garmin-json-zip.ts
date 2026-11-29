import { strFromU8, unzipSync } from "fflate";
import {
  GARMIN_JSON_MAX_FILE_BYTES,
  stageGarminJsonText,
} from "@/lib/garmin-json-inbox";
import { stageGarminFitBytes } from "@/lib/garmin-fit";
import {
  describeImportError,
  writeImportDiagnostic,
} from "@/lib/import-diagnostics";
import {
  GARMIN_UPLOAD_HEADER_BYTES,
  GARMIN_ZIP_UPLOAD_MAX_BYTES,
  inspectGarminUploadHeader,
  publicGarminImportFailure,
} from "@/lib/import-upload-guardrails";

export const GARMIN_ZIP_MAX_IMPORT_FILES = 5_000;
export const GARMIN_ZIP_MAX_EXPANDED_BYTES = 250 * 1024 * 1024;

export type GarminJsonStageBatchResult = {
  staged: number;
  duplicates: number;
  failed: number;
  ignored: number;
  errors: string[];
};

function cleanLeafName(value: string) {
  const normalized = value.replace(/\\/g, "/");
  return normalized.split("/").filter(Boolean).at(-1) ?? "unnamed.json";
}

function archiveLabel(value: string) {
  return cleanLeafName(value).replace(/\.zip$/i, "").slice(0, 100) || "archive";
}

function errorMessage(caught: unknown) {
  return caught instanceof Error ? caught.message : "failed";
}

export function stageGarminJsonZip(input: {
  originalName: string;
  bytes: Uint8Array;
  attemptId?: string;
}): GarminJsonStageBatchResult {
  if (input.bytes.byteLength > GARMIN_ZIP_UPLOAD_MAX_BYTES) {
    throw new Error(
      `${input.originalName} is larger than the 100 MB ZIP upload limit.`,
    );
  }
  const rejected: string[] = [];
  let importFileCount = 0;
  let ignored = 0;
  let expandedBytes = 0;

  let extracted: Record<string, Uint8Array>;
  try {
    extracted = unzipSync(input.bytes, {
      filter: (entry) => {
        const normalized = entry.name.replace(/\\/g, "/");
        const leaf = cleanLeafName(normalized);
        const isDirectory = normalized.endsWith("/");
        const isMetadata =
          normalized.startsWith("__MACOSX/") || leaf.startsWith("._");
        const isSupported =
          !isDirectory && !isMetadata && /\.(json|fit)$/i.test(leaf);

        if (!isSupported) {
          if (!isDirectory) ignored += 1;
          return false;
        }

        importFileCount += 1;
        if (importFileCount > GARMIN_ZIP_MAX_IMPORT_FILES) {
          throw new Error(
            `${input.originalName} contains more than ${GARMIN_ZIP_MAX_IMPORT_FILES.toLocaleString()} JSON or FIT files.`,
          );
        }

        if (entry.originalSize > GARMIN_JSON_MAX_FILE_BYTES) {
          rejected.push(`${leaf}: larger than the 100 MB per-file limit`);
          return false;
        }

        expandedBytes += entry.originalSize;
        if (expandedBytes > GARMIN_ZIP_MAX_EXPANDED_BYTES) {
          throw new Error(
            `${input.originalName} expands beyond the 250 MB archive limit.`,
          );
        }
        return true;
      },
    });
  } catch (caught) {
    throw new Error(
      `Could not inspect ${input.originalName}: ${errorMessage(caught)}`,
    );
  }

  if (importFileCount === 0) {
    throw new Error(
      `${input.originalName} does not contain any JSON or FIT files.`,
    );
  }

  const result: GarminJsonStageBatchResult = {
    staged: 0,
    duplicates: 0,
    failed: rejected.length,
    ignored,
    errors: rejected.slice(0, 20),
  };
  let omittedErrors = Math.max(0, rejected.length - result.errors.length);
  const source = archiveLabel(input.originalName);

  for (const [entryName, bytes] of Object.entries(extracted)) {
    const leaf = cleanLeafName(entryName);
    const kind = /\.fit$/i.test(leaf) ? "fit" : "json";
    const headerInspection = inspectGarminUploadHeader(
      kind,
      bytes.subarray(0, GARMIN_UPLOAD_HEADER_BYTES),
    );
    if (!headerInspection.ok) {
      result.failed += 1;
      writeImportDiagnostic("archive_entry_rejected", {
        attemptId: input.attemptId,
        importer: "garmin_file",
        archive: input.originalName.slice(0, 255),
        entry: leaf.slice(0, 255),
        format: kind,
        byteSize: bytes.byteLength,
        stage: "signature_preflight",
        reason: headerInspection.reason,
        headerHex: Buffer.from(bytes.subarray(0, 16)).toString("hex"),
      });
      if (result.errors.length < 20) {
        result.errors.push(`${leaf}: ${headerInspection.reason}`);
      } else {
        omittedErrors += 1;
      }
      continue;
    }
    try {
      const originalName = `${source} - ${leaf}`;
      const staged = kind === "fit"
        ? stageGarminFitBytes({ originalName, bytes, attemptId: input.attemptId })
        : stageGarminJsonText({
            originalName,
            text: strFromU8(bytes),
            sourceByteSize: bytes.byteLength,
            attemptId: input.attemptId,
          });
      if (staged.status === "duplicate") result.duplicates += 1;
      else result.staged += 1;
    } catch (caught) {
      result.failed += 1;
      const publicReason = publicGarminImportFailure(kind, caught);
      writeImportDiagnostic("archive_entry_failed_safely", {
        attemptId: input.attemptId,
        importer: "garmin_file",
        archive: input.originalName.slice(0, 255),
        entry: leaf.slice(0, 255),
        format: kind,
        byteSize: bytes.byteLength,
        publicReason,
        error: describeImportError(caught),
      });
      if (result.errors.length < 20) {
        result.errors.push(`${leaf}: ${publicReason}`);
      } else {
        omittedErrors += 1;
      }
    }
  }

  if (omittedErrors) {
    result.errors.push(
      `${omittedErrors.toLocaleString()} additional file error${omittedErrors === 1 ? "" : "s"} omitted.`,
    );
  }
  writeImportDiagnostic("archive_inspected", {
    attemptId: input.attemptId,
    importer: "garmin_file",
    archive: input.originalName.slice(0, 255),
    compressedByteSize: input.bytes.byteLength,
    expandedByteSize: expandedBytes,
    supportedEntryCount: importFileCount,
    ignoredEntryCount: ignored,
    result,
  });
  return result;
}
