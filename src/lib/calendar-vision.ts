/**
 * Reads a photo of a physical calendar with a vision model.
 *
 * This is the one part of Exercise OS that sends fitness data off the machine: the
 * image bytes go to Anthropic, the same provider already used for the English
 * importer and the LLM coach. Nothing is sent unless `ANTHROPIC_API_KEY` is
 * set, and the photo itself is never written to the database.
 *
 * The model is asked only to transcribe cells — never to interpret them. See
 * `calendar-photo.ts` for why the interpretation happens locally.
 */

import { writeImportDiagnostic } from "@/lib/import-diagnostics";
import { isDemoMode } from "@/lib/demo";
import {
  MAX_IMAGE_BYTES,
  SUPPORTED_IMAGE_TYPES,
  parseCalendarRead,
  type RawCalendarRead,
} from "@/lib/calendar-photo";

const DEFAULT_VISION_MODEL = "claude-opus-5";

/**
 * Thinking is on by default on this model and `max_tokens` caps thinking plus
 * response together, so this is sized for a full 31-day grid with headroom
 * rather than the response alone.
 */
const MAX_TOKENS = 16000;

const READ_SCHEMA = {
  type: "object",
  properties: {
    month: {
      anyOf: [{ type: "string" }, { type: "null" }],
      description: "Month the grid covers as YYYY-MM, or null if unreadable.",
    },
    notes: {
      anyOf: [{ type: "string" }, { type: "null" }],
      description: "Problems with the photo: glare, cropping, illegible areas.",
    },
    cells: {
      type: "array",
      description: "One entry per day square that has handwriting in it.",
      items: {
        type: "object",
        properties: {
          day: { type: "integer", description: "Day number printed in the square." },
          text: { type: "string", description: "Handwriting in the square, verbatim." },
          confidence: {
            type: "number",
            description: "0 to 1 — how legible this square was.",
          },
        },
        required: ["day", "text", "confidence"],
        additionalProperties: false,
      },
    },
  },
  required: ["month", "cells", "notes"],
  additionalProperties: false,
} as const;

const PROMPT = `This is a photo of a physical wall calendar where someone handwrites the workout they did each day.

Transcribe it. For every day square that has handwriting in it, report the day number and exactly what is written, verbatim — do not interpret, expand, correct spelling, or infer an activity that is not written. If a square says "gym + 3mi", report "gym + 3mi". Preserve abbreviations.

Skip empty squares entirely. Include squares that say things like "rest" or "off" — those are meaningful.

Also report the month the grid covers as YYYY-MM if the header is legible, otherwise null. Judge the year from the header; if only a month name is visible, still return null rather than guessing a year.

Set confidence per square: 1.0 for clearly legible handwriting, lower as it gets harder to read, and below 0.5 if you are genuinely unsure what a word says.`;

export function visionConfigured() {
  // Photo import is the only feature that costs money per use and the only one
  // that sends anything off the machine. Neither belongs in a public sandbox.
  if (isDemoMode()) return false;
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export type VisionReadResult =
  | { ok: true; read: RawCalendarRead; model: string }
  | { ok: false; error: string };

/**
 * Send one calendar image for transcription. Returns a structured failure
 * rather than throwing so the importer can show the user what went wrong.
 */
export async function readCalendarPhoto(input: {
  bytes: Buffer;
  mediaType: string;
  filename: string;
}): Promise<VisionReadResult> {
  if (isDemoMode()) {
    return {
      ok: false,
      error:
        "Demo sandbox: calendar photo reading is disabled — it is the one path that sends data off the machine.",
    };
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return { ok: false, error: "No ANTHROPIC_API_KEY is configured." };
  }
  if (!SUPPORTED_IMAGE_TYPES.includes(input.mediaType as (typeof SUPPORTED_IMAGE_TYPES)[number])) {
    return {
      ok: false,
      error: `Unsupported image type ${input.mediaType}. Use JPEG, PNG, GIF, or WebP.`,
    };
  }
  if (input.bytes.byteLength > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      error: `Image is ${(input.bytes.byteLength / 1024 / 1024).toFixed(1)}MB; the limit is ${MAX_IMAGE_BYTES / 1024 / 1024}MB.`,
    };
  }

  const model = process.env.ANTHROPIC_VISION_MODEL || DEFAULT_VISION_MODEL;
  const startedAt = Date.now();

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: MAX_TOKENS,
        output_config: {
          format: { type: "json_schema", schema: READ_SCHEMA },
        },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: input.mediaType,
                  data: input.bytes.toString("base64"),
                },
              },
              { type: "text", text: PROMPT },
            ],
          },
        ],
      }),
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      writeImportDiagnostic("calendar_photo.vision_error", {
        filename: input.filename,
        status: res.status,
        detail: detail.slice(0, 500),
      });
      return {
        ok: false,
        error: `Vision request failed (${res.status}). See logs/importer.jsonl for detail.`,
      };
    }

    const data = (await res.json()) as {
      stop_reason?: string;
      content?: Array<{ type: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };

    // A refusal is a successful HTTP 200 with empty or partial content, so it
    // has to be checked before reading any block.
    if (data.stop_reason === "refusal") {
      return {
        ok: false,
        error: "The model declined to process this image.",
      };
    }

    const text = data.content?.find((block) => block.type === "text")?.text ?? "";
    const read = parseCalendarRead(text);
    if (!read) {
      writeImportDiagnostic("calendar_photo.unparseable", {
        filename: input.filename,
        sample: text.slice(0, 300),
      });
      return { ok: false, error: "The model's reply could not be parsed." };
    }

    // Token counts are logged because this is the one importer that costs
    // money per use — without them there is no way to see what a read spent.
    writeImportDiagnostic("calendar_photo.read", {
      filename: input.filename,
      model,
      cells: read.cells.length,
      month: read.month,
      ms: Date.now() - startedAt,
      inputTokens: data.usage?.input_tokens ?? null,
      outputTokens: data.usage?.output_tokens ?? null,
    });

    return { ok: true, read, model };
  } catch (error) {
    writeImportDiagnostic("calendar_photo.exception", {
      filename: input.filename,
      message: error instanceof Error ? error.message : String(error),
    });
    return { ok: false, error: "Could not reach the vision model." };
  }
}
