import { asc, desc, eq, like, sql } from "drizzle-orm";
import { tryAutoLinkWorkout } from "@/lib/plan-matching";
import { getDb } from "@/lib/db";
import {
  garminActivities,
  garminTypeMappings,
  type WorkoutType,
} from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import {
  createCycleWorkout,
  createRunWorkout,
  createSoftWorkout,
  createStrengthWorkout,
  createSwimWorkout,
  createWalkWorkout,
} from "@/lib/workouts";
import {
  fillRunScalarsIfEmpty,
  runDetailsFromGarminPayload,
  scalarsFromCsvFields,
} from "@/lib/garmin-run-enrichment";

/** Exact Connect “Activities” history export columns (display order). */
export const GARMIN_CSV_COLUMNS = [
  "Activity Type",
  "Date",
  "Favorite",
  "Title",
  "Distance",
  "Calories",
  "Time",
  "Avg HR",
  "Max HR",
  "Aerobic TE",
  "Avg Run Cadence",
  "Max Run Cadence",
  "Avg Pace",
  "Best Pace",
  "Total Ascent",
  "Total Descent",
  "Avg Stride Length",
  "Avg Vertical Ratio",
  "Avg Vertical Oscillation",
  "Avg Ground Contact Time",
  "Avg GAP",
  "Normalized Power® (NP®)",
  "Training Stress Score®",
  "Avg Power",
  "Max Power",
  "Steps",
  "Body Battery Drain",
  "Min Temp",
  "Decompression",
  "Best Lap Time",
  "Number of Laps",
  "Max Temp",
  "Moving Time",
  "Elapsed Time",
  "Min Elevation",
  "Max Elevation",
] as const;

export type GarminCsvColumn = (typeof GARMIN_CSV_COLUMNS)[number];

export type GarminCsvRow = Record<string, string>;

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells.map((c) => c.trim());
}

/** Strip BOM / trademark mojibake so “Normalized PowerÂ®” matches “Normalized Power®”. */
export function normalizeGarminCsvHeader(header: string) {
  return header
    .replace(/^\uFEFF/, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/Â/g, "")
    .replace(/®/gi, "")
    .replace(/\(NP\)/gi, "(NP)")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function isBlankCell(raw: string | undefined) {
  if (raw == null) return true;
  const t = raw.trim();
  return t === "" || t === "--" || t === "—" || t.toLowerCase() === "null";
}

function cell(row: GarminCsvRow, column: GarminCsvColumn): string {
  const want = normalizeGarminCsvHeader(column);
  for (const [key, value] of Object.entries(row)) {
    if (normalizeGarminCsvHeader(key) === want) {
      return isBlankCell(value) ? "" : value.trim();
    }
  }
  return "";
}

/** Parse Connect activities CSV into row objects keyed by original headers. */
export function parseGarminActivitiesCsv(text: string): GarminCsvRow[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0);
  if (lines.length < 2) {
    throw new Error("CSV needs a header row and at least one activity.");
  }

  const headers = splitCsvLine(lines[0]);
  const normalized = headers.map(normalizeGarminCsvHeader);
  const required = ["activity type", "date", "title"];
  for (const req of required) {
    if (!normalized.includes(req)) {
      throw new Error(
        `Missing required column “${req}”. Export Activities history from Garmin Connect.`,
      );
    }
  }

  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const row: GarminCsvRow = {};
    headers.forEach((h, i) => {
      row[h] = cells[i] ?? "";
    });
    return row;
  });
}

/** Ordered fields for display — every export column, then any extras. */
export function garminCsvFieldsForDisplay(
  rawJson: string,
): { label: string; value: string }[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return [{ label: "Raw", value: rawJson }];
  }
  if (!parsed || typeof parsed !== "object") {
    return [{ label: "Raw", value: rawJson }];
  }
  const obj = parsed as Record<string, unknown>;
  const csv =
    obj.csvFields && typeof obj.csvFields === "object"
      ? (obj.csvFields as Record<string, string>)
      : null;

  if (csv) {
    const seen = new Set<string>();
    const out: { label: string; value: string }[] = [];
    for (const label of GARMIN_CSV_COLUMNS) {
      const value = cell(csv, label);
      out.push({ label, value: value || "—" });
      seen.add(normalizeGarminCsvHeader(label));
    }
    for (const [label, value] of Object.entries(csv)) {
      if (seen.has(normalizeGarminCsvHeader(label))) continue;
      out.push({
        label,
        value: isBlankCell(value) ? "—" : String(value),
      });
    }
    return out;
  }

  return Object.entries(obj).map(([label, value]) => ({
    label,
    value:
      value == null
        ? "—"
        : typeof value === "string"
          ? value || "—"
          : JSON.stringify(value),
  }));
}

function parseDurationSeconds(raw: string): number | null {
  if (isBlankCell(raw)) return null;
  const parts = raw.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 3) {
    return Math.round(parts[0] * 3600 + parts[1] * 60 + parts[2]);
  }
  if (parts.length === 2) {
    return Math.round(parts[0] * 60 + parts[1]);
  }
  if (parts.length === 1) {
    return Math.round(parts[0]);
  }
  return null;
}

function parseNumber(raw: string): number | null {
  if (isBlankCell(raw)) return null;
  const cleaned = raw.replace(/,/g, "").replace(/[^\d.-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Connect US history export uses statute miles for Distance.
 * If the cell includes km/m, honor that; otherwise treat as miles.
 */
function distanceToMeters(raw: string): number | null {
  if (isBlankCell(raw)) return null;
  const lower = raw.toLowerCase();
  const n = parseNumber(raw);
  if (n == null) return null;
  if (lower.includes("km")) return n * 1000;
  if (/\bm\b/.test(lower) && !lower.includes("mi")) return n;
  if (lower.includes("mi")) return n * 1609.344;
  return n * 1609.344;
}

function metersToMiles(meters: number | null) {
  if (meters == null) return null;
  return meters / 1609.344;
}

/**
 * Swim distances in Connect exports are usually meters (or yards), not miles.
 * Values above ~30 without a unit suffix are treated as meters.
 */
function swimDistanceMeters(
  raw: string,
  fallbackMeters: number | null,
): number | null {
  if (isBlankCell(raw)) return fallbackMeters;
  const lower = raw.toLowerCase();
  const n = parseNumber(raw);
  if (n == null) return fallbackMeters;
  if (lower.includes("yd") || lower.includes("yard")) return n * 0.9144;
  if (lower.includes("km")) return n * 1000;
  if (lower.includes("mi")) return n * 1609.344;
  if (lower.includes("m") && !lower.includes("mi")) return n;
  if (n > 30) return n;
  return n * 1609.344;
}

/** Parse Connect Date column into local ISO-ish timestamp. */
export function parseGarminCsvDate(raw: string): string | null {
  if (isBlankCell(raw)) return null;
  const trimmed = raw.trim();

  const iso = trimmed.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  );
  if (iso) {
    const hh = (iso[4] ?? "00").padStart(2, "0");
    const mm = (iso[5] ?? "00").padStart(2, "0");
    const ss = (iso[6] ?? "00").padStart(2, "0");
    return `${iso[1]}-${iso[2]}-${iso[3]}T${hh}:${mm}:${ss}`;
  }

  const us = trimmed.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?/i,
  );
  if (us) {
    const year = us[3].length === 2 ? `20${us[3]}` : us[3];
    let hour = Number(us[4] ?? "0");
    const minute = (us[5] ?? "00").padStart(2, "0");
    const second = (us[6] ?? "00").padStart(2, "0");
    const ampm = (us[7] ?? "").toUpperCase();
    if (ampm === "PM" && hour < 12) hour += 12;
    if (ampm === "AM" && hour === 12) hour = 0;
    return `${year}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}T${String(hour).padStart(2, "0")}:${minute}:${second}`;
  }

  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  return null;
}

function csvActivityId(row: GarminCsvRow) {
  const date = cell(row, "Date");
  const title = cell(row, "Title");
  const time = cell(row, "Time");
  const type = cell(row, "Activity Type");
  const key = [date, title, time, type]
    .map((s) => s.toLowerCase().replace(/\s+/g, " ").trim())
    .join("|");
  return `csv:${key}`;
}

function isRunLike(typeKey: string) {
  const t = typeKey.toLowerCase();
  return (
    t.includes("run") ||
    t.includes("trail") ||
    t.includes("treadmill") ||
    t.includes("track")
  );
}

function isCycleLike(typeKey: string) {
  const t = typeKey.toLowerCase();
  return (
    t.includes("cycl") ||
    t.includes("bike") ||
    t.includes("biking") ||
    t.includes("gravel")
  );
}

function isWalkLike(typeKey: string) {
  const t = typeKey.toLowerCase();
  return t.includes("walk") || t.includes("hik");
}

function isMobilityLike(typeKey: string) {
  const t = typeKey.toLowerCase();
  return (
    t.includes("yoga") ||
    t.includes("pilates") ||
    t.includes("stretch") ||
    t.includes("mobility") ||
    t.includes("flexibility") ||
    t.includes("meditation") ||
    t.includes("breathwork")
  );
}

function isStrengthType(typeKey: string) {
  const t = typeKey.toLowerCase();
  return (
    t.includes("strength") ||
    t.includes("weight") ||
    t.includes("dumbbell") ||
    t.includes("barbell") ||
    t.includes("crossfit") ||
    t.includes("functional_strength") ||
    t === "gym" ||
    t.includes("calisthenics") ||
    t.includes("pull_up") ||
    t.includes("push_up")
  );
}

function isSwimLike(typeKey: string) {
  const t = typeKey.toLowerCase();
  return t.includes("swim") || t.includes("lap_swimming") || t.includes("open_water");
}

function isOtherSportLike(typeKey: string) {
  const t = typeKey.toLowerCase();
  if (isSwimLike(t)) return false;
  return (
    t.includes("ellip") ||
    t.includes("rower") ||
    t.includes("rowing") ||
    t.includes("stair") ||
    t.includes("cardio") ||
    t.includes("golf") ||
    t.includes("tennis") ||
    t.includes("basketball") ||
    t.includes("soccer") ||
    t.includes("football") ||
    t.includes("volleyball") ||
    t.includes("ski") ||
    t.includes("snowboard") ||
    t.includes("kayak") ||
    t.includes("paddle") ||
    t.includes("surf") ||
    t.includes("sail") ||
    t.includes("climb") ||
    t.includes("boxing") ||
    t.includes("martial") ||
    t.includes("hockey") ||
    t.includes("skate") ||
    t.includes("dance") ||
    t.includes("aerobics") ||
    t.includes("hiit") ||
    t.includes("floor_climbing") ||
    t.includes("indoor_climbing") ||
    t.includes("stand_up_paddleboarding")
  );
}

export type ResolvedGarminWorkoutType = WorkoutType;

export type GarminTypeDecision =
  | { status: "auto"; workoutType: ResolvedGarminWorkoutType; via: "heuristic" | "mapping" }
  | { status: "review"; suggested: ResolvedGarminWorkoutType; reason: "unknown_type" | "unmapped" };

export function getGarminTypeMapping(garminType: string) {
  const key = garminType.trim();
  if (!key) return null;
  return getDb()
    .select()
    .from(garminTypeMappings)
    .where(eq(garminTypeMappings.garminType, key))
    .get();
}

export function listGarminTypeMappings() {
  return getDb()
    .select()
    .from(garminTypeMappings)
    .orderBy(asc(garminTypeMappings.garminType))
    .all();
}

export function saveGarminTypeMapping(
  garminType: string,
  workoutType: WorkoutType,
) {
  const key = garminType.trim();
  if (!key) return;
  const db = getDb();
  const existing = getGarminTypeMapping(key);
  if (existing) {
    db.update(garminTypeMappings)
      .set({
        workoutType,
        updatedAt: sql`(datetime('now'))`,
      })
      .where(eq(garminTypeMappings.id, existing.id))
      .run();
  } else {
    db.insert(garminTypeMappings)
      .values({ garminType: key, workoutType })
      .run();
  }
}

export function deleteGarminTypeMapping(id: number) {
  const db = getDb();
  const row = db
    .select()
    .from(garminTypeMappings)
    .where(eq(garminTypeMappings.id, id))
    .get();
  if (!row) throw new Error("Mapping not found");
  db.delete(garminTypeMappings).where(eq(garminTypeMappings.id, id)).run();
  recordAuditEvent({
    action: "garmin.type_mapping_delete",
    entityType: "garmin_type_mapping",
    entityId: String(id),
    summary: `Deleted Garmin type mapping ${row.garminType} → ${row.workoutType}`,
  });
  return row;
}

/**
 * Decide whether a Garmin Activity Type can auto-become a workout,
 * or must wait in needs_review until the user picks a Exercise OS type.
 */
export function decideGarminActivityType(typeKey: string): GarminTypeDecision {
  const trimmed = typeKey.trim();
  const mapped = trimmed ? getGarminTypeMapping(trimmed) : null;
  if (mapped) {
    return {
      status: "auto",
      workoutType: mapped.workoutType,
      via: "mapping",
    };
  }

  if (!trimmed) {
    return { status: "review", suggested: "other", reason: "unknown_type" };
  }
  if (isCycleLike(trimmed)) {
    return { status: "auto", workoutType: "cycle", via: "heuristic" };
  }
  if (isWalkLike(trimmed)) {
    return { status: "auto", workoutType: "walk", via: "heuristic" };
  }
  if (isSwimLike(trimmed)) {
    return { status: "auto", workoutType: "swim", via: "heuristic" };
  }
  if (isRunLike(trimmed)) {
    return { status: "auto", workoutType: "run", via: "heuristic" };
  }
  if (isMobilityLike(trimmed)) {
    return { status: "auto", workoutType: "mobility", via: "heuristic" };
  }
  if (isStrengthType(trimmed)) {
    return { status: "auto", workoutType: "strength", via: "heuristic" };
  }
  if (isOtherSportLike(trimmed)) {
    return { status: "auto", workoutType: "other", via: "heuristic" };
  }

  return { status: "review", suggested: "other", reason: "unmapped" };
}

function buildCsvFields(row: GarminCsvRow): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const col of GARMIN_CSV_COLUMNS) {
    fields[col] = cell(row, col);
  }
  for (const [key, value] of Object.entries(row)) {
    const norm = normalizeGarminCsvHeader(key);
    if (GARMIN_CSV_COLUMNS.some((c) => normalizeGarminCsvHeader(c) === norm)) {
      continue;
    }
    fields[key] = isBlankCell(value) ? "" : value.trim();
  }
  return fields;
}

/** Normalize "2026-07-09T19:59:44" / "2026-07-09 19:59:44" → "2026-07-09 19:59". */
export function garminStartedAtMinuteKey(startedAt: string) {
  return startedAt.slice(0, 16).replace("T", " ");
}

function findExistingByTimeAndTitle(startedAt: string, title: string) {
  const db = getDb();
  const day = startedAt.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  // Live rows use a space; CSV often uses T — LIKE the calendar day, then compare minutes.
  const candidates = db
    .select()
    .from(garminActivities)
    .where(like(garminActivities.startedAt, `${day}%`))
    .all();
  const wantTitle = title.toLowerCase().trim();
  const wantMinute = garminStartedAtMinuteKey(startedAt);
  return (
    candidates.find((c) => {
      const cStart = c.startedAt ?? "";
      const sameMinute = garminStartedAtMinuteKey(cStart) === wantMinute;
      const sameTitle =
        (c.name ?? "").toLowerCase().trim() === wantTitle && wantTitle !== "";
      return sameMinute || (sameTitle && cStart.startsWith(day));
    }) ?? null
  );
}

/** Every CSV-created workout gets a chance to complete today's planned session. */
function createWorkoutFromDecision(input: Parameters<typeof createWorkoutFromDecisionInner>[0]) {
  const bundle = createWorkoutFromDecisionInner(input);
  tryAutoLinkWorkout(bundle?.workout.id);
  return bundle;
}

function createWorkoutFromDecisionInner(input: {
  workoutType: WorkoutType;
  typeKey: string;
  startedAt: string;
  title: string;
  garminActivityId: string;
  distanceMeters: number | null;
  durationSeconds: number | null;
  ascentFt: number | null;
  avgHr: number | null;
  avgPower: number | null;
  steps: number | null;
  csvFields: Record<string, string>;
}) {
  const notes = input.title
    ? `Imported from Garmin CSV: ${input.title}`
    : "Imported from Garmin CSV";
  const detail = {
    garminActivityType: input.typeKey,
    csvFields: input.csvFields,
  };

  switch (input.workoutType) {
    case "cycle":
      return createCycleWorkout({
        startedAt: input.startedAt,
        notes,
        source: "garmin",
        garminActivityId: input.garminActivityId,
        cycle: {
          distanceMiles: metersToMiles(input.distanceMeters),
          durationSeconds: input.durationSeconds,
          elevationFt: input.ascentFt,
          cycleType: input.typeKey || "garmin",
          avgHr: input.avgHr,
          avgPower: input.avgPower,
        },
      });
    case "walk":
      return createWalkWorkout({
        startedAt: input.startedAt,
        notes,
        source: "garmin",
        garminActivityId: input.garminActivityId,
        walk: {
          distanceMiles: metersToMiles(input.distanceMeters),
          durationSeconds: input.durationSeconds,
          steps: input.steps,
          terrain: input.typeKey || "garmin",
        },
      });
    case "run": {
      const tier1 = runDetailsFromGarminPayload(
        { csvFields: input.csvFields },
        {
          startedAt: input.startedAt,
          durationSeconds: input.durationSeconds,
        },
      );
      return createRunWorkout({
        startedAt: input.startedAt,
        notes,
        source: "garmin",
        garminActivityId: input.garminActivityId,
        run: {
          distanceMiles: metersToMiles(input.distanceMeters),
          durationSeconds: input.durationSeconds,
          runType: input.typeKey || "garmin",
          stoppages: [],
          stretching: null,
          ...tier1,
          // Prefer CSV ascent already in feet when present.
          elevationFt: input.ascentFt ?? tier1.elevationFt,
          avgHr: input.avgHr ?? tier1.avgHr,
        },
      });
    }
    case "swim": {
      const swimMeters =
        swimDistanceMeters(input.csvFields.Distance ?? "", input.distanceMeters) ??
        input.distanceMeters;
      const openWater = input.typeKey.toLowerCase().includes("open");
      return createSwimWorkout({
        startedAt: input.startedAt,
        notes,
        source: "garmin",
        garminActivityId: input.garminActivityId,
        swim: {
          distanceMeters: swimMeters,
          durationSeconds: input.durationSeconds,
          swimType: openWater ? "open_water" : "pool",
          avgHr: input.avgHr,
        },
      });
    }
    case "mobility":
    case "other":
      return createSoftWorkout({
        type: input.workoutType,
        startedAt: input.startedAt,
        notes,
        source: "garmin",
        garminActivityId: input.garminActivityId,
        soft: {
          activityName: input.title || input.typeKey || "Garmin activity",
          durationSeconds: input.durationSeconds,
          intensity: null,
          detail,
        },
      });
    case "strength":
    case "calisthenics":
      return createStrengthWorkout({
        type: input.workoutType,
        startedAt: input.startedAt,
        notes,
        source: "garmin",
        garminActivityId: input.garminActivityId,
        exercises: [
          {
            name: input.title || input.typeKey || "Garmin strength",
            setupNotes: "Imported from Garmin — expand sets if needed",
            section: "main",
            sets: [
              {
                setNumber: 1,
                reps: 1,
                weight: null,
                weightUnit: "lb",
                notes: "Placeholder set from Garmin CSV import",
              },
            ],
          },
        ],
      });
    default:
      return createSoftWorkout({
        type: "other",
        startedAt: input.startedAt,
        notes,
        source: "garmin",
        garminActivityId: input.garminActivityId,
        soft: {
          activityName: input.title || input.typeKey || "Garmin activity",
          durationSeconds: input.durationSeconds,
          intensity: null,
          detail,
        },
      });
  }
}

export function importGarminActivitiesCsv(text: string) {
  const rows = parseGarminActivitiesCsv(text);
  const db = getDb();
  let imported = 0;
  let needsReview = 0;
  let duplicates = 0;
  let enriched = 0;
  // No CSV row is skipped today; reported for a stable result shape.
  const skipped = 0;

  for (const row of rows) {
    const csvFields = buildCsvFields(row);
    const typeKey = csvFields["Activity Type"] || "";
    const title = csvFields.Title || typeKey || "Garmin activity";
    const startedAt = parseGarminCsvDate(csvFields.Date);
    const syntheticId = csvActivityId(row);
    const scalars = scalarsFromCsvFields(csvFields);

    const existingById = db
      .select()
      .from(garminActivities)
      .where(eq(garminActivities.garminActivityId, syntheticId))
      .get();
    if (existingById) {
      // Same CSV row re-imported: fill any missing Tier 1 fields on the linked run.
      if (fillRunScalarsIfEmpty(existingById.workoutId, scalars)) {
        enriched += 1;
      } else {
        duplicates += 1;
      }
      continue;
    }

    const distanceMeters = distanceToMeters(csvFields.Distance);
    const durationSeconds =
      parseDurationSeconds(csvFields.Time) ??
      parseDurationSeconds(csvFields["Moving Time"]) ??
      parseDurationSeconds(csvFields["Elapsed Time"]);
    const ascentFt = parseNumber(csvFields["Total Ascent"]);
    const avgHr = parseNumber(csvFields["Avg HR"]);
    const avgPower = parseNumber(csvFields["Avg Power"]);
    const steps = parseNumber(csvFields.Steps);

    if (!startedAt) {
      db.insert(garminActivities)
        .values({
          garminActivityId: syntheticId,
          name: title,
          activityType: typeKey || null,
          startedAt: null,
          distanceMeters,
          durationSeconds,
          rawJson: JSON.stringify({
            importSource: "csv_history",
            csvFields,
            rawDate: csvFields.Date,
          }),
          workoutId: null,
          reviewStatus: "needs_review",
          reviewReason: "bad_date",
        })
        .run();
      needsReview += 1;
      continue;
    }

    const overlap = findExistingByTimeAndTitle(startedAt, title);
    if (overlap) {
      let prev: Record<string, unknown> = {};
      try {
        prev = JSON.parse(overlap.rawJson) as Record<string, unknown>;
      } catch {
        prev = { previousRaw: overlap.rawJson };
      }
      db.update(garminActivities)
        .set({
          name: overlap.name || title,
          activityType: overlap.activityType || typeKey || null,
          distanceMeters: overlap.distanceMeters ?? distanceMeters,
          durationSeconds: overlap.durationSeconds ?? durationSeconds,
          rawJson: JSON.stringify({
            ...prev,
            importSource: prev.importSource ?? "live_or_json",
            csvFields,
            csvEnrichedAt: new Date().toISOString(),
          }),
        })
        .where(eq(garminActivities.id, overlap.id))
        .run();
      // Live/CSV duplicate of an existing activity — do not create a second workout.
      fillRunScalarsIfEmpty(overlap.workoutId, scalars);
      enriched += 1;
      continue;
    }

    const decision = decideGarminActivityType(typeKey);

    if (decision.status === "review") {
      db.insert(garminActivities)
        .values({
          garminActivityId: syntheticId,
          name: title,
          activityType: typeKey || null,
          startedAt,
          distanceMeters,
          durationSeconds,
          rawJson: JSON.stringify({
            importSource: "csv_history",
            csvFields,
            suggestedWorkoutType: decision.suggested,
          }),
          workoutId: null,
          reviewStatus: "needs_review",
          reviewReason: decision.reason,
        })
        .run();
      recordAuditEvent({
        action: "garmin.csv_needs_review",
        entityType: "garmin_activity",
        entityId: syntheticId,
        summary: `Queued Garmin CSV for review: ${title} (${typeKey || "no type"})`,
      });
      needsReview += 1;
      continue;
    }

    const bundle = createWorkoutFromDecision({
      workoutType: decision.workoutType,
      typeKey,
      startedAt,
      title,
      garminActivityId: syntheticId,
      distanceMeters,
      durationSeconds,
      ascentFt,
      avgHr,
      avgPower,
      steps,
      csvFields,
    });

    db.insert(garminActivities)
      .values({
        garminActivityId: syntheticId,
        name: title,
        activityType: typeKey || null,
        startedAt,
        distanceMeters,
        durationSeconds,
        rawJson: JSON.stringify({
          importSource: "csv_history",
          csvFields,
          mappedVia: decision.via,
          workoutType: decision.workoutType,
        }),
        workoutId: bundle?.workout.id ?? null,
        reviewStatus: "ok",
        reviewReason: null,
      })
      .run();

    recordAuditEvent({
      action: "garmin.csv_import",
      entityType: "garmin_activity",
      entityId: syntheticId,
      summary: `Imported Garmin CSV activity ${title} (${startedAt}) as ${decision.workoutType}`,
    });
    imported += 1;
  }

  recordAuditEvent({
    action: "garmin.csv_import_batch",
    entityType: "garmin_csv",
    entityId: String(Date.now()),
    summary: `Garmin CSV: ${imported} imported, ${needsReview} needs review, ${duplicates} duplicate, ${enriched} enriched, ${skipped} skipped`,
    metadataJson: JSON.stringify({
      imported,
      needsReview,
      duplicates,
      enriched,
      skipped,
      rows: rows.length,
    }),
  });

  return {
    imported,
    needsReview,
    duplicates,
    enriched,
    skipped,
    rows: rows.length,
  };
}

export function listGarminActivitiesNeedingReview(limit = 100) {
  return getDb()
    .select()
    .from(garminActivities)
    .where(eq(garminActivities.reviewStatus, "needs_review"))
    .orderBy(desc(garminActivities.startedAt), desc(garminActivities.id))
    .limit(limit)
    .all();
}

export function countGarminActivitiesNeedingReview() {
  const row = getDb()
    .select({ n: sql<number>`count(*)` })
    .from(garminActivities)
    .where(eq(garminActivities.reviewStatus, "needs_review"))
    .get();
  return Number(row?.n ?? 0);
}

function metricsFromActivity(activity: typeof garminActivities.$inferSelect) {
  let csvFields: Record<string, string> = {};
  try {
    const raw = JSON.parse(activity.rawJson) as {
      csvFields?: Record<string, string>;
    };
    csvFields = raw.csvFields ?? {};
  } catch {
    csvFields = {};
  }
  return {
    csvFields,
    distanceMeters: activity.distanceMeters,
    durationSeconds: activity.durationSeconds,
    ascentFt: parseNumber(csvFields["Total Ascent"] ?? ""),
    avgHr: parseNumber(csvFields["Avg HR"] ?? ""),
    avgPower: parseNumber(csvFields["Avg Power"] ?? ""),
    steps: parseNumber(csvFields.Steps ?? ""),
  };
}

export function resolveGarminActivityReview(input: {
  id: number;
  workoutType: WorkoutType;
  startedAt?: string | null;
  rememberMapping?: boolean;
}) {
  const db = getDb();
  const activity = getGarminActivity(input.id);
  if (!activity) throw new Error("Garmin activity not found");
  if (activity.reviewStatus !== "needs_review") {
    throw new Error("Activity is not awaiting review");
  }

  const startedAt = (input.startedAt?.trim() || activity.startedAt || "").trim();
  if (!startedAt) {
    throw new Error("Set a valid start date/time before accepting");
  }

  if (activity.workoutId != null) {
    throw new Error("Activity already has a linked workout");
  }

  const metrics = metricsFromActivity(activity);
  const typeKey = activity.activityType || "";
  const title = activity.name || typeKey || "Garmin activity";
  const bundle = createWorkoutFromDecision({
    workoutType: input.workoutType,
    typeKey,
    startedAt,
    title,
    garminActivityId: activity.garminActivityId,
    distanceMeters: metrics.distanceMeters,
    durationSeconds: metrics.durationSeconds,
    ascentFt: metrics.ascentFt,
    avgHr: metrics.avgHr,
    avgPower: metrics.avgPower,
    steps: metrics.steps,
    csvFields: metrics.csvFields,
  });

  if (!bundle) throw new Error("Could not create workout from review");

  if (input.rememberMapping && typeKey.trim()) {
    saveGarminTypeMapping(typeKey, input.workoutType);
  }

  let prev: Record<string, unknown> = {};
  try {
    prev = JSON.parse(activity.rawJson) as Record<string, unknown>;
  } catch {
    prev = {};
  }

  db.update(garminActivities)
    .set({
      startedAt,
      workoutId: bundle.workout.id,
      reviewStatus: "ok",
      reviewReason: null,
      rawJson: JSON.stringify({
        ...prev,
        reviewedAt: new Date().toISOString(),
        resolvedWorkoutType: input.workoutType,
        rememberMapping: Boolean(input.rememberMapping),
      }),
    })
    .where(eq(garminActivities.id, activity.id))
    .run();

  recordAuditEvent({
    action: "garmin.review_resolve",
    entityType: "garmin_activity",
    entityId: activity.garminActivityId,
    summary: `Resolved Garmin review #${activity.id} as ${input.workoutType}`,
  });

  return { activityId: activity.id, workoutId: bundle.workout.id };
}

export function dismissGarminActivityReview(id: number) {
  const db = getDb();
  const activity = getGarminActivity(id);
  if (!activity) throw new Error("Garmin activity not found");
  db.update(garminActivities)
    .set({
      reviewStatus: "dismissed",
      reviewReason: activity.reviewReason,
    })
    .where(eq(garminActivities.id, id))
    .run();
  recordAuditEvent({
    action: "garmin.review_dismiss",
    entityType: "garmin_activity",
    entityId: activity.garminActivityId,
    summary: `Dismissed Garmin review #${id}`,
  });
}

export function getGarminActivity(id: number) {
  return getDb()
    .select()
    .from(garminActivities)
    .where(eq(garminActivities.id, id))
    .get();
}

export function listGarminActivities(limit = 50) {
  return getDb()
    .select()
    .from(garminActivities)
    .orderBy(desc(garminActivities.startedAt))
    .limit(limit)
    .all();
}

export function countGarminActivities() {
  const row = getDb()
    .select({ n: sql<number>`count(*)` })
    .from(garminActivities)
    .get();
  return Number(row?.n ?? 0);
}
