export const GARMIN_DIRECT_FILE_MAX_BYTES = 25 * 1024 * 1024;
export const GARMIN_ZIP_UPLOAD_MAX_BYTES = 100 * 1024 * 1024;
export const GARMIN_UPLOAD_HEADER_BYTES = 4 * 1024;

export type GarminUploadKind = "json" | "fit" | "zip";

export type GarminUploadPreflight =
  | { ok: true; kind: GarminUploadKind }
  | { ok: false; reason: string };

function fileExtension(name: string) {
  const match = /\.([^.\\/]+)$/.exec(name.trim());
  return match?.[1]?.toLowerCase() ?? "";
}

export function formatImportBytes(bytes: number) {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
  }
  if (bytes >= 1024) return `${Math.ceil(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

export function preflightGarminUpload(input: {
  name: string;
  size: number;
}): GarminUploadPreflight {
  if (!Number.isFinite(input.size) || input.size <= 0) {
    return { ok: false, reason: "The file is empty." };
  }

  const extension = fileExtension(input.name);
  if (extension !== "json" && extension !== "fit" && extension !== "zip") {
    return {
      ok: false,
      reason:
        "Unsupported file type. This importer accepts Garmin .json, .fit, and .zip files only.",
    };
  }

  const kind = extension as GarminUploadKind;
  const limit =
    kind === "zip"
      ? GARMIN_ZIP_UPLOAD_MAX_BYTES
      : GARMIN_DIRECT_FILE_MAX_BYTES;
  if (input.size > limit) {
    return {
      ok: false,
      reason: `The ${kind.toUpperCase()} file is ${formatImportBytes(input.size)}; the limit is ${formatImportBytes(limit)}.`,
    };
  }
  return { ok: true, kind };
}

function startsWith(bytes: Uint8Array, expected: number[]) {
  return expected.every((value, index) => bytes[index] === value);
}

export function inspectGarminUploadHeader(
  kind: GarminUploadKind,
  bytes: Uint8Array,
): GarminUploadPreflight {
  if (kind === "zip") {
    const isZip =
      startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
      startsWith(bytes, [0x50, 0x4b, 0x05, 0x06]) ||
      startsWith(bytes, [0x50, 0x4b, 0x07, 0x08]);
    return isZip
      ? { ok: true, kind }
      : {
          ok: false,
          reason:
            "The file has a .zip name but is not a readable ZIP archive.",
        };
  }

  if (kind === "fit") {
    const isFit =
      bytes.byteLength >= 12 &&
      bytes[8] === 0x2e &&
      bytes[9] === 0x46 &&
      bytes[10] === 0x49 &&
      bytes[11] === 0x54;
    return isFit
      ? { ok: true, kind }
      : {
          ok: false,
          reason:
            "The file has a .fit name but does not contain a Garmin FIT header.",
        };
  }

  let index = 0;
  if (startsWith(bytes, [0xef, 0xbb, 0xbf])) index = 3;
  while (
    index < bytes.length &&
    (bytes[index] === 0x20 ||
      bytes[index] === 0x09 ||
      bytes[index] === 0x0a ||
      bytes[index] === 0x0d)
  ) {
    index += 1;
  }
  const first = bytes[index];
  return first === 0x7b || first === 0x5b
    ? { ok: true, kind }
    : {
        ok: false,
        reason:
          "The file has a .json name but does not begin with a JSON object or list.",
      };
}

export function publicGarminImportFailure(
  kind: GarminUploadKind,
  caught: unknown,
) {
  const message = caught instanceof Error ? caught.message : "";
  if (/larger than|more than [\d,]+ JSON or FIT files|expands beyond/i.test(message)) {
    return message.replace(/^.*?:\s*/, "");
  }
  if (/does not contain any JSON or FIT files/i.test(message)) {
    return "The ZIP archive does not contain any supported JSON or FIT files.";
  }
  if (kind === "json") {
    if (
      caught instanceof SyntaxError ||
      /JSON|encoded data was not valid|UTF-?8/i.test(message)
    ) {
      return "The file is not valid UTF-8 JSON, so Exercise OS did not inspect or stage it.";
    }
    return "Exercise OS could not safely inspect this JSON file. No data was staged.";
  }
  if (kind === "fit") {
    if (/integrity check/i.test(message)) {
      return "The FIT file is damaged or incomplete and failed its integrity check.";
    }
    if (/supported FIT activity session/i.test(message)) {
      return "The FIT file is valid, but it does not contain a supported activity session.";
    }
    if (/not a valid FIT|decode|timestamp/i.test(message)) {
      return "Exercise OS could not safely decode this FIT file.";
    }
    return "Exercise OS could not safely inspect this FIT file. No data was staged.";
  }
  return "Exercise OS could not safely inspect this ZIP archive. It may be damaged or use an unsupported archive format.";
}
