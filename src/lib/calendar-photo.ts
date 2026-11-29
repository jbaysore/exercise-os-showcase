/**
 * Turning a photo of a wall calendar into reviewable workout entries.
 *
 * The vision model does one job: read the grid and report what is written in
 * each day cell, verbatim. Everything downstream of that — resolving a day
 * number to a real date, splitting "gym + 3mi run" into two activities, and
 * mapping handwriting vocabulary onto Exercise OS workout types — happens here, in
 * plain deterministic code.
 *
 * That split is deliberate. Date arithmetic and type mapping are exactly the
 * things a model gets subtly wrong and a test can pin down, and keeping them
 * local means a misread cell produces a wrong *label* the user can see and
 * fix, never a wrong date silently attached to a real workout.
 */

import type { BuiltInWorkoutType } from "@/lib/db/schema";

/**
 * Upload limits live here rather than next to the vision call so the browser
 * can check them too — this module has no Node dependencies, and the module
 * that talks to the API does.
 */

/** Formats the Messages API accepts as image content blocks. */
export const SUPPORTED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
] as const;

/** Anthropic rejects images above ~5MB of base64 payload. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** One day cell as the model read it. */
export type RawCalendarCell = {
  /** Day of month as printed in the cell, 1–31. */
  day: number;
  /** What is handwritten in that cell, verbatim. */
  text: string;
  /** The model's own legibility estimate, 0–1. */
  confidence?: number;
};

export type RawCalendarRead = {
  /** Month the grid covers, as `YYYY-MM`, when the model could read it. */
  month: string | null;
  cells: RawCalendarCell[];
  /** Anything the model wants to flag — glare, cut-off edges, etc. */
  notes?: string | null;
};

export type SlateEntry = {
  /** Resolved calendar date, `YYYY-MM-DD`. */
  entryDate: string;
  /** The cell text this entry came from, unmodified. */
  rawText: string;
  /** The single activity this entry represents, as written. */
  activityText: string;
  workoutType: BuiltInWorkoutType;
  title: string;
  /** Extra context worth keeping — "home gym", distances, etc. */
  note: string | null;
  /** 0–1: how much of this entry Exercise OS is confident about. */
  confidence: number;
  /** True when the vocabulary didn't match anything known. */
  needsReview: boolean;
};

/**
 * Handwriting vocabulary → workout type. Longest phrases first so "home gym"
 * is matched before "gym" and can carry its own note.
 */
const VOCABULARY: Array<{
  patterns: string[];
  type: BuiltInWorkoutType;
  note?: string;
}> = [
  { patterns: ["home gym", "garage gym", "home lift"], type: "strength", note: "home gym" },
  { patterns: ["weight room", "gym", "lift", "lifting", "weights", "strength"], type: "strength" },
  { patterns: ["squat", "bench", "deadlift", "press day", "upper", "lower", "push day", "pull day"], type: "strength" },
  { patterns: ["treadmill"], type: "run", note: "treadmill" },
  { patterns: ["run", "ran", "jog", "tempo", "intervals", "long run", "5k", "10k", "half marathon", "marathon"], type: "run" },
  { patterns: ["swim", "swam", "pool", "laps"], type: "swim" },
  { patterns: ["bike", "biked", "cycle", "cycling", "ride", "spin", "peloton", "trainer"], type: "cycle" },
  { patterns: ["walk", "walked", "hike", "hiked", "steps"], type: "walk" },
  { patterns: ["yoga", "stretch", "mobility", "foam roll", "pt", "rehab"], type: "mobility" },
  { patterns: ["pushup", "push-up", "pullup", "pull-up", "calisthenic", "bodyweight", "dips"], type: "calisthenics" },
];

/** Cell contents that mean "no training", not "unrecognized training". */
const REST_WORDS = ["rest", "off", "rest day", "x", "-", "—", "none", "travel"];

/** Separators people use to cram two sessions into one square. */
const ACTIVITY_SPLIT = /\s*(?:\+|\/|&|,|;|\band\b|\bthen\b|\n)\s*/i;

const MAX_DAY = 31;

function normalizeText(text: string) {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/** Is this cell a rest marker rather than a workout? */
export function isRestCell(text: string) {
  const normalized = normalizeText(text).replace(/[.!]$/, "");
  if (!normalized) return true;
  return REST_WORDS.includes(normalized);
}

export type ActivityMatch = {
  type: BuiltInWorkoutType;
  note: string | null;
  matched: boolean;
};

/**
 * Map one written activity onto a workout type. Unmatched text still becomes
 * an entry — as `other`, flagged — because a cell Exercise OS can't read is
 * exactly the thing the user needs shown, not silently dropped.
 */
export function matchActivity(activityText: string): ActivityMatch {
  const normalized = normalizeText(activityText);
  for (const entry of VOCABULARY) {
    for (const pattern of entry.patterns) {
      if (normalized.includes(pattern)) {
        return { type: entry.type, note: entry.note ?? null, matched: true };
      }
    }
  }
  return { type: "other", note: null, matched: false };
}

/** `YYYY-MM` + day → `YYYY-MM-DD`, or null when the day isn't in that month. */
export function resolveEntryDate(month: string, day: number): string | null {
  if (!/^\d{4}-\d{2}$/.test(month)) return null;
  if (!Number.isInteger(day) || day < 1 || day > MAX_DAY) return null;
  const [year, monthIndex] = month.split("-").map(Number);
  if (monthIndex < 1 || monthIndex > 12) return null;
  const daysInMonth = new Date(year, monthIndex, 0).getDate();
  if (day > daysInMonth) return null;
  return `${month}-${String(day).padStart(2, "0")}`;
}

/** Title-case the activity for display without mangling distances like "3mi". */
function toTitle(activityText: string) {
  const trimmed = activityText.trim();
  if (!trimmed) return "Workout";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Build the reviewable slate from a model read.
 *
 * `monthOverride` wins over whatever the model thought the month was — the
 * user typing "this is July 2026" is better evidence than a model reading a
 * header at an angle, and it is the only way to import a photo whose header
 * is cut off.
 */
export function buildSlate(
  read: RawCalendarRead,
  options: { monthOverride?: string | null } = {},
): { entries: SlateEntry[]; skipped: Array<{ day: number; reason: string }> } {
  const month = options.monthOverride?.trim() || read.month;
  const entries: SlateEntry[] = [];
  const skipped: Array<{ day: number; reason: string }> = [];

  if (!month || !/^\d{4}-\d{2}$/.test(month)) {
    return {
      entries: [],
      skipped: read.cells.map((cell) => ({
        day: cell.day,
        reason: "No month could be determined for this photo",
      })),
    };
  }

  const seen = new Set<string>();
  for (const cell of read.cells) {
    const entryDate = resolveEntryDate(month, cell.day);
    if (!entryDate) {
      skipped.push({ day: cell.day, reason: "Day is not part of that month" });
      continue;
    }
    if (!cell.text?.trim()) continue;
    if (isRestCell(cell.text)) continue;

    const cellConfidence =
      typeof cell.confidence === "number" && cell.confidence >= 0 && cell.confidence <= 1
        ? cell.confidence
        : 0.6;

    for (const piece of cell.text.split(ACTIVITY_SPLIT)) {
      const activityText = piece.trim();
      if (!activityText || isRestCell(activityText)) continue;

      const match = matchActivity(activityText);
      // Same day, same activity twice is a re-read of one cell, not two sessions.
      const key = `${entryDate}::${normalizeText(activityText)}`;
      if (seen.has(key)) continue;
      seen.add(key);

      entries.push({
        entryDate,
        rawText: cell.text.trim(),
        activityText,
        workoutType: match.type,
        title: toTitle(activityText),
        note: match.note,
        // An unreadable word is a bigger problem than a slightly blurry one,
        // so an unmatched activity is capped well below the review threshold.
        confidence: match.matched
          ? cellConfidence
          : Math.min(cellConfidence, 0.35),
        needsReview: !match.matched || cellConfidence < 0.6,
      });
    }
  }

  entries.sort(
    (a, b) => a.entryDate.localeCompare(b.entryDate) || a.title.localeCompare(b.title),
  );
  return { entries, skipped };
}

/** Parse the model's JSON reply into a read, or null if it isn't usable. */
export function parseCalendarRead(text: string): RawCalendarRead | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const record = parsed as Record<string, unknown>;
  const rawCells = Array.isArray(record.cells) ? record.cells : null;
  if (!rawCells) return null;

  const cells: RawCalendarCell[] = [];
  for (const item of rawCells) {
    if (!item || typeof item !== "object") continue;
    const cell = item as Record<string, unknown>;
    const day = Number(cell.day);
    if (!Number.isInteger(day)) continue;
    const text = typeof cell.text === "string" ? cell.text : "";
    const confidence =
      typeof cell.confidence === "number" ? cell.confidence : undefined;
    cells.push({ day, text, confidence });
  }

  const month =
    typeof record.month === "string" && /^\d{4}-\d{2}$/.test(record.month)
      ? record.month
      : null;

  return {
    month,
    cells,
    notes: typeof record.notes === "string" ? record.notes : null,
  };
}
