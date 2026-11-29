import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { externalActivities } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { createRunWorkout, createStrengthWorkout } from "@/lib/workouts";
import { findOverlappingWorkout } from "@/lib/overlap";

export type CalendarLine = {
  date: string;
  title: string;
  activityType: "run" | "strength" | "other";
  detail: string;
  raw: string;
};

/**
 * Parse transcribed calendar lines.
 * Formats:
 *   2024-03-12 | easy 5 mi | felt good
 *   03/12/2024 - Back squat 5x5 @ 185
 *   2024-03-12 run 8k threshold
 */
export function parseCalendarTranscription(text: string): CalendarLine[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

  const out: CalendarLine[] = [];
  for (const raw of lines) {
    const m = raw.match(
      /^(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})\s*[|\-–—:]\s*(.+)$/i,
    );
    const m2 = raw.match(
      /^(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})\s+(.+)$/i,
    );
    const match = m || m2;
    if (!match) continue;

    const date = normalizeDate(match[1]);
    if (!date) continue;
    const rest = match[2].trim();
    const lower = rest.toLowerCase();
    let activityType: CalendarLine["activityType"] = "other";
    if (
      /\b(run|ran|jog|tempo|threshold|long run|miles?|mi\b|km\b)\b/.test(lower)
    ) {
      activityType = "run";
    } else if (
      /\b(squat|bench|deadlift|press|lift|gym|strength|sets?|reps?)\b/.test(
        lower,
      )
    ) {
      activityType = "strength";
    }

    const parts = rest.split(/\s*[|]\s*/);
    out.push({
      date,
      title: parts[0]?.slice(0, 120) || rest.slice(0, 120),
      activityType,
      detail: parts.slice(1).join(" | ") || rest,
      raw,
    });
  }
  return out;
}

function normalizeDate(raw: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (!m) return null;
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${year}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

export function importCalendarLines(lines: CalendarLine[]) {
  const db = getDb();
  let imported = 0;
  let skipped = 0;
  let duplicates = 0;
  let storedOnly = 0;

  for (const line of lines) {
    const externalId = `calendar:${line.date}:${hash(line.raw)}`;
    const existing = db
      .select()
      .from(externalActivities)
      .where(
        and(
          eq(externalActivities.source, "manual_calendar"),
          eq(externalActivities.externalId, externalId),
        ),
      )
      .get();
    if (existing) {
      duplicates++;
      continue;
    }

    const startedAt = `${line.date}T12:00:00`;
    let workoutId: number | null = null;
    let importStatus = "stored_only";

    const overlap = findOverlappingWorkout(startedAt, 12 * 60);
    if (overlap && line.activityType === "run") {
      workoutId = overlap.id;
      importStatus = "skipped_garmin_overlap";
      skipped++;
    } else if (line.activityType === "run") {
      const miles = parseMiles(line.detail + " " + line.title);
      const bundle = createRunWorkout({
        startedAt,
        notes: `Calendar transcription: ${line.raw}`,
        source: "manual_calendar",
        run: {
          distanceMiles: miles,
          runType: guessRunType(line.title + " " + line.detail),
          stoppages: [],
        },
      });
      workoutId = bundle?.workout.id ?? null;
      importStatus = "imported";
      imported++;
    } else if (line.activityType === "strength") {
      const bundle = createStrengthWorkout({
        startedAt,
        notes: `Calendar transcription: ${line.raw}`,
        source: "manual_calendar",
        exercises: [
          {
            name: line.title,
            setupNotes: line.detail,
            section: "main",
            sets: [{ setNumber: 1, reps: 0, weight: null, notes: "from calendar — edit for full detail" }],
          },
        ],
      });
      workoutId = bundle?.workout.id ?? null;
      importStatus = "imported";
      imported++;
    } else {
      storedOnly++;
    }

    db.insert(externalActivities)
      .values({
        source: "manual_calendar",
        externalId,
        name: line.title,
        activityType: line.activityType,
        startedAt,
        rawJson: JSON.stringify(line),
        workoutId,
        importStatus,
        notes: line.detail,
      })
      .run();
  }

  recordAuditEvent({
    action: "calendar.import",
    entityType: "external_activity",
    entityId: "batch",
    summary: `Calendar transcription: ${imported} imported, ${skipped} overlap skip, ${duplicates} dup, ${storedOnly} stored-only`,
  });

  return { imported, skipped, duplicates, storedOnly, total: lines.length };
}

function parseMiles(text: string) {
  const mi = text.match(/(\d+(?:\.\d+)?)\s*(?:mi|miles?)\b/i);
  if (mi) return Number(mi[1]);
  const km = text.match(/(\d+(?:\.\d+)?)\s*km\b/i);
  if (km) return Number(km[1]) * 0.621371;
  return null;
}

function guessRunType(text: string) {
  const t = text.toLowerCase();
  if (t.includes("threshold") || t.includes("tempo")) return "threshold";
  if (t.includes("long")) return "long";
  if (t.includes("interval") || t.includes("repeat")) return "interval";
  if (t.includes("race")) return "race";
  if (t.includes("easy")) return "easy";
  return "other";
}

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}
