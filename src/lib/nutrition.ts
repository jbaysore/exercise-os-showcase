import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { nutritionEntries } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { averageOverWindow } from "@/lib/daily-window";

export type NutritionDay = {
  date: string;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fiberG: number | null;
  entryCount: number;
  sources: string[];
};

function sum(values: Array<number | null>) {
  const present = values.filter((v): v is number => v != null);
  if (!present.length) return null;
  return present.reduce((a, b) => a + b, 0);
}

/** Every logged day, newest first. */
function buildNutritionDays(): NutritionDay[] {
  const db = getDb();
  const rows = db.select().from(nutritionEntries).all();
  const byDate = new Map<string, typeof rows>();
  for (const r of rows) {
    const list = byDate.get(r.entryDate) ?? [];
    list.push(r);
    byDate.set(r.entryDate, list);
  }

  const days: NutritionDay[] = [...byDate.entries()].map(([date, entries]) => ({
    date,
    calories: sum(entries.map((e) => e.calories)),
    proteinG: sum(entries.map((e) => e.proteinG)),
    carbsG: sum(entries.map((e) => e.carbsG)),
    fatG: sum(entries.map((e) => e.fatG)),
    fiberG: sum(entries.map((e) => e.fiberG)),
    entryCount: entries.length,
    sources: [...new Set(entries.map((e) => e.source))],
  }));

  return days.sort((a, b) => b.date.localeCompare(a.date));
}

/** Aggregate raw nutrition_entries rows into one summary per day. */
export function listNutritionDays(limit = 30): NutritionDay[] {
  return buildNutritionDays().slice(0, limit);
}

export function getNutritionDay(date: string): NutritionDay | null {
  return buildNutritionDays().find((d) => d.date === date) ?? null;
}

export function listNutritionEntriesForDay(date: string) {
  const db = getDb();
  return db
    .select()
    .from(nutritionEntries)
    .where(eq(nutritionEntries.entryDate, date))
    .all();
}

/**
 * Average macros across the last N calendar days, counting only logged days.
 * Unlogged days shrink the sample rather than reaching further back.
 */
export function nutritionTrendSummary(windowDays = 14) {
  const days = buildNutritionDays();
  const calories = averageOverWindow(
    days,
    windowDays,
    (d) => d.date,
    (d) => d.calories,
  );
  const protein = averageOverWindow(
    days,
    windowDays,
    (d) => d.date,
    (d) => d.proteinG,
  );

  return {
    windowDays,
    daysWithData: calories?.daysWithData ?? 0,
    avgCalories: calories ? Math.round(calories.average) : null,
    avgProteinG: protein ? Math.round(protein.average) : null,
  };
}

export function createManualNutritionEntry(input: {
  entryDate: string;
  calories?: number | null;
  proteinG?: number | null;
  carbsG?: number | null;
  fatG?: number | null;
  fiberG?: number | null;
  notes?: string | null;
}) {
  const db = getDb();
  const row = db
    .insert(nutritionEntries)
    .values({
      source: "manual",
      entryDate: input.entryDate,
      externalId: `manual:${input.entryDate}:${Date.now()}`,
      calories: input.calories ?? null,
      proteinG: input.proteinG ?? null,
      carbsG: input.carbsG ?? null,
      fatG: input.fatG ?? null,
      fiberG: input.fiberG ?? null,
      notes: input.notes?.trim() || null,
      rawJson: "{}",
    })
    .returning()
    .get();
  recordAuditEvent({
    action: "nutrition.create",
    entityType: "nutrition_entry",
    entityId: String(row.id),
    summary: `Manual nutrition entry for ${row.entryDate}`,
  });
  return row;
}

export function deleteNutritionEntry(id: number) {
  const db = getDb();
  const row = db
    .delete(nutritionEntries)
    .where(eq(nutritionEntries.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "nutrition.delete",
      entityType: "nutrition_entry",
      entityId: String(id),
      summary: `Deleted nutrition entry for ${row.entryDate}`,
    });
  }
  return row;
}
