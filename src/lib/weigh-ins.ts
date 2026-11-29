import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { weighIns } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";

export function listWeighIns(limit = 60) {
  const db = getDb();
  return db
    .select()
    .from(weighIns)
    .all()
    .sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))
    .slice(0, limit);
}

export function latestWeighIn() {
  return listWeighIns(1)[0] ?? null;
}

/** Simple trend: oldest → newest within the last N entries, for a sparkline. */
export function weighInTrend(count = 14) {
  return listWeighIns(count).slice().reverse();
}

export function createWeighIn(input: {
  measuredAt: string;
  weightLb: number;
  bodyFatPct?: number | null;
  source?: string;
  notes?: string | null;
}) {
  const db = getDb();
  const row = db
    .insert(weighIns)
    .values({
      measuredAt: input.measuredAt,
      weightLb: input.weightLb,
      bodyFatPct: input.bodyFatPct ?? null,
      source: input.source ?? "manual",
      notes: input.notes?.trim() || null,
    })
    .returning()
    .get();
  recordAuditEvent({
    action: "weigh_in.create",
    entityType: "weigh_in",
    entityId: String(row.id),
    summary: `Logged weigh-in ${row.weightLb} lb on ${row.measuredAt}`,
  });
  return row;
}

export function deleteWeighIn(id: number) {
  const db = getDb();
  const row = db
    .delete(weighIns)
    .where(eq(weighIns.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "weigh_in.delete",
      entityType: "weigh_in",
      entityId: String(id),
      summary: `Deleted weigh-in from ${row.measuredAt}`,
    });
  }
  return row;
}
