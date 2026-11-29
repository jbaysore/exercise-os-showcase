/**
 * Storage and approval for photographed-calendar imports.
 *
 * Nothing here writes a workout on its own. A batch lands as `pending`
 * entries, the user approves the ones that are right, and only then does a
 * real workout appear in the logbook — same decisive-vote rule the coach and
 * the English importer follow.
 */

import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  calendarPhotoBatches,
  calendarPhotoEntries,
  type BuiltInWorkoutType,
  type WorkoutType,
} from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { workouts } from "@/lib/db/schema";
import {
  createCycleWorkout,
  createRunWorkout,
  createSoftWorkout,
  createStrengthWorkout,
  createSwimWorkout,
  createWalkWorkout,
} from "@/lib/workouts";
import type { SlateEntry } from "@/lib/calendar-photo";

/** Calendar entries carry no clock time, so they land at midday. */
const ENTRY_TIME = "T12:00:00";

/**
 * Is there already a workout of this type on this date?
 *
 * Deliberately keyed on date *and* type rather than a time window: a calendar
 * square records only the day, and a day legitimately holds several different
 * sessions. Matching on proximity alone would let a swim collide with the run
 * written in the same square, and re-importing a month would duplicate every
 * day that has more than one entry.
 */
function findSameDayWorkout(entryDate: string, type: WorkoutType) {
  const db = getDb();
  return db
    .select()
    .from(workouts)
    .where(
      and(
        eq(workouts.type, type),
        gte(workouts.startedAt, `${entryDate}T00:00:00`),
        lte(workouts.startedAt, `${entryDate}T23:59:59`),
      ),
    )
    .get();
}

export function createCalendarPhotoBatch(input: {
  filename: string;
  mediaType: string;
  byteSize: number;
  month: string | null;
  monthSource: "model" | "user";
  model: string | null;
  readNotes: string | null;
  entries: SlateEntry[];
}) {
  const db = getDb();
  const batch = db
    .insert(calendarPhotoBatches)
    .values({
      filename: input.filename,
      mediaType: input.mediaType,
      byteSize: input.byteSize,
      month: input.month,
      monthSource: input.monthSource,
      model: input.model,
      readNotes: input.readNotes,
      status: "pending",
    })
    .returning()
    .get();

  for (const entry of input.entries) {
    db.insert(calendarPhotoEntries)
      .values({
        batchId: batch.id,
        entryDate: entry.entryDate,
        rawText: entry.rawText,
        activityText: entry.activityText,
        workoutType: entry.workoutType,
        title: entry.title,
        note: entry.note,
        confidence: entry.confidence,
        needsReview: entry.needsReview,
        status: "pending",
      })
      .run();
  }

  recordAuditEvent({
    action: "calendar_photo.read",
    entityType: "calendar_photo_batch",
    entityId: String(batch.id),
    summary: `Read ${input.entries.length} entries from “${input.filename}”`,
    metadataJson: JSON.stringify({ month: input.month, model: input.model }),
  });

  return batch;
}

export function listCalendarPhotoBatches(status = "pending") {
  const db = getDb();
  return db
    .select()
    .from(calendarPhotoBatches)
    .where(eq(calendarPhotoBatches.status, status))
    .orderBy(desc(calendarPhotoBatches.id))
    .all();
}

export function listCalendarPhotoEntries(batchId: number) {
  const db = getDb();
  return db
    .select()
    .from(calendarPhotoEntries)
    .where(eq(calendarPhotoEntries.batchId, batchId))
    .orderBy(asc(calendarPhotoEntries.entryDate), asc(calendarPhotoEntries.id))
    .all();
}

export function updateCalendarPhotoEntry(
  id: number,
  patch: Partial<{
    entryDate: string;
    title: string;
    workoutType: string;
    note: string | null;
  }>,
) {
  const db = getDb();
  const values: Record<string, unknown> = { updatedAt: sql`(datetime('now'))` };
  if (patch.entryDate) values.entryDate = patch.entryDate;
  if (patch.title) values.title = patch.title.trim();
  if (patch.workoutType) values.workoutType = patch.workoutType;
  if (patch.note !== undefined) values.note = patch.note?.trim() || null;
  // An edited entry has been looked at, so it no longer needs flagging.
  values.needsReview = false;

  return db
    .update(calendarPhotoEntries)
    .set(values)
    .where(eq(calendarPhotoEntries.id, id))
    .returning()
    .get();
}

export function rejectCalendarPhotoEntry(id: number) {
  const db = getDb();
  return db
    .update(calendarPhotoEntries)
    .set({ status: "rejected", updatedAt: sql`(datetime('now'))` })
    .where(eq(calendarPhotoEntries.id, id))
    .returning()
    .get();
}

export type ApprovalResult = {
  created: number;
  skippedExisting: number;
  failed: number;
};

/**
 * Turn every still-pending entry in a batch into a real workout.
 *
 * An entry whose day already has a logged workout of the same type is skipped
 * rather than duplicated — a Garmin-synced run and the same run scribbled on
 * the wall are one session, and the synced one has the real data.
 */
export function approveCalendarPhotoBatch(batchId: number): ApprovalResult {
  const db = getDb();
  const entries = listCalendarPhotoEntries(batchId).filter(
    (entry) => entry.status === "pending",
  );

  let created = 0;
  let skippedExisting = 0;
  let failed = 0;

  for (const entry of entries) {
    const startedAt = `${entry.entryDate}${ENTRY_TIME}`;
    const existing = findSameDayWorkout(
      entry.entryDate,
      entry.workoutType as WorkoutType,
    );
    if (existing) {
      db.update(calendarPhotoEntries)
        .set({
          status: "rejected",
          workoutId: existing.id,
          updatedAt: sql`(datetime('now'))`,
        })
        .where(eq(calendarPhotoEntries.id, entry.id))
        .run();
      skippedExisting++;
      continue;
    }

    const notes = buildNotes(entry.rawText, entry.note);
    let workoutId: number | null = null;
    try {
      workoutId = createWorkoutForEntry({
        type: entry.workoutType as BuiltInWorkoutType,
        title: entry.title,
        startedAt,
        notes,
      });
    } catch {
      failed++;
      continue;
    }

    if (workoutId == null) {
      failed++;
      continue;
    }

    db.update(calendarPhotoEntries)
      .set({ status: "approved", workoutId, updatedAt: sql`(datetime('now'))` })
      .where(eq(calendarPhotoEntries.id, entry.id))
      .run();
    created++;
  }

  db.update(calendarPhotoBatches)
    .set({ status: "applied", updatedAt: sql`(datetime('now'))` })
    .where(eq(calendarPhotoBatches.id, batchId))
    .run();

  recordAuditEvent({
    action: "calendar_photo.apply",
    entityType: "calendar_photo_batch",
    entityId: String(batchId),
    summary: `Approved calendar photo batch #${batchId}: ${created} logged, ${skippedExisting} already present`,
  });

  return { created, skippedExisting, failed };
}

export function discardCalendarPhotoBatch(batchId: number) {
  const db = getDb();
  db.update(calendarPhotoEntries)
    .set({ status: "rejected", updatedAt: sql`(datetime('now'))` })
    .where(
      and(
        eq(calendarPhotoEntries.batchId, batchId),
        eq(calendarPhotoEntries.status, "pending"),
      ),
    )
    .run();
  const batch = db
    .update(calendarPhotoBatches)
    .set({ status: "discarded", updatedAt: sql`(datetime('now'))` })
    .where(eq(calendarPhotoBatches.id, batchId))
    .returning()
    .get();

  recordAuditEvent({
    action: "calendar_photo.discard",
    entityType: "calendar_photo_batch",
    entityId: String(batchId),
    summary: `Discarded calendar photo batch #${batchId}`,
  });
  return batch;
}

function buildNotes(rawText: string, note: string | null) {
  const bits = [`From calendar photo: “${rawText}”`];
  if (note) bits.push(note);
  return bits.join(" · ");
}


/**
 * A calendar square records *that* a session happened, not how it went — most
 * squares say no more than "gym" or "swim".
 *
 * So each workout is created with the right type, date, and the transcription
 * in its notes, and with no metrics at all: no distance, no duration, and for
 * strength an exercise carrying the written label but zero sets. Inventing a
 * placeholder set would put reps the user never did into their strength
 * history; an empty exercise says "this happened, details unrecorded", which
 * is the truth. Real numbers get filled in by editing the workout.
 */
function createWorkoutForEntry(input: {
  type: BuiltInWorkoutType;
  title: string;
  startedAt: string;
  notes: string;
}): number | null {
  const common = {
    startedAt: input.startedAt,
    notes: input.notes,
    source: "calendar_photo",
  };

  switch (input.type) {
    case "run":
      return createRunWorkout({ ...common, run: { stoppages: [] } })?.workout.id ?? null;
    case "cycle":
      return createCycleWorkout({ ...common, cycle: {} })?.workout.id ?? null;
    case "walk":
      return createWalkWorkout({ ...common, walk: {} })?.workout.id ?? null;
    case "swim":
      return createSwimWorkout({ ...common, swim: {} })?.workout.id ?? null;
    case "strength":
    case "calisthenics":
      return (
        createStrengthWorkout({
          ...common,
          type: input.type,
          exercises: [
            {
              name: input.title,
              section: "main",
              setupNotes: "From a calendar photo — sets not recorded.",
              sets: [],
            },
          ],
        })?.workout.id ?? null
      );
    case "mobility":
    case "other":
      return (
        createSoftWorkout({
          ...common,
          type: input.type,
          soft: { activityName: input.title, detail: {} },
        })?.workout.id ?? null
      );
    default:
      return null;
  }
}
