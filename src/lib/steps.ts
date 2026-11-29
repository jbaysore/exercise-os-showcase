import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { garminDailies, stepEntries } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { averageOverWindow } from "@/lib/daily-window";

export type DailySteps = {
  date: string;
  steps: number | null;
  source: "manual" | "garmin" | null;
};

/** Every recorded day, newest first (manual entries win over Garmin dailies). */
function buildDailySteps(): DailySteps[] {
  const db = getDb();
  const manual = db.select().from(stepEntries).all();
  const garmin = db.select().from(garminDailies).all();

  const byDate = new Map<string, DailySteps>();
  for (const g of garmin) {
    if (g.steps == null) continue;
    byDate.set(g.calendarDate, {
      date: g.calendarDate,
      steps: g.steps,
      source: "garmin",
    });
  }
  for (const m of manual) {
    byDate.set(m.entryDate, {
      date: m.entryDate,
      steps: m.steps,
      source: "manual",
    });
  }

  return [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** Daily steps view merging Garmin dailies with manual entries (manual wins on overlap). */
export function listDailySteps(limit = 30): DailySteps[] {
  return buildDailySteps().slice(0, limit);
}

/** Mean steps over the last N calendar days, counting only days with data. */
export function averageSteps(windowDays = 7) {
  const result = averageOverWindow(
    buildDailySteps(),
    windowDays,
    (d) => d.date,
    (d) => d.steps,
  );
  if (!result) return null;
  return { ...result, average: Math.round(result.average) };
}

export function latestSteps() {
  return listDailySteps(1)[0] ?? null;
}

export function createManualStepEntry(input: {
  entryDate: string;
  steps: number;
  notes?: string | null;
}) {
  const db = getDb();
  const existing = db
    .select()
    .from(stepEntries)
    .where(eq(stepEntries.entryDate, input.entryDate))
    .get();

  let row;
  if (existing) {
    row = db
      .update(stepEntries)
      .set({
        steps: input.steps,
        notes: input.notes?.trim() || null,
      })
      .where(eq(stepEntries.id, existing.id))
      .returning()
      .get();
  } else {
    row = db
      .insert(stepEntries)
      .values({
        entryDate: input.entryDate,
        steps: input.steps,
        notes: input.notes?.trim() || null,
      })
      .returning()
      .get();
  }

  recordAuditEvent({
    action: existing ? "steps.update" : "steps.create",
    entityType: "step_entry",
    entityId: input.entryDate,
    summary: `Logged ${input.steps.toLocaleString()} steps for ${input.entryDate}`,
  });
  return row;
}

export function deleteManualStepEntry(id: number) {
  const db = getDb();
  const row = db
    .delete(stepEntries)
    .where(eq(stepEntries.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "steps.delete",
      entityType: "step_entry",
      entityId: String(id),
      summary: `Removed manual step entry for ${row.entryDate}`,
    });
  }
  return row;
}
