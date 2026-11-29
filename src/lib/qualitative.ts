import { asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { qualitativeHistory } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";

export function listQualitativeHistory() {
  const db = getDb();
  return db
    .select()
    .from(qualitativeHistory)
    .orderBy(asc(qualitativeHistory.periodStart), desc(qualitativeHistory.id))
    .all();
}

export function createQualitativeEntry(input: {
  title: string;
  periodStart?: string | null;
  periodEnd?: string | null;
  sport?: string | null;
  seriousness?: string | null;
  body: string;
}) {
  const db = getDb();
  const row = db
    .insert(qualitativeHistory)
    .values({
      title: input.title.trim(),
      periodStart: input.periodStart?.trim() || null,
      periodEnd: input.periodEnd?.trim() || null,
      sport: input.sport?.trim() || null,
      seriousness: input.seriousness?.trim() || null,
      body: input.body.trim(),
    })
    .returning()
    .get();

  recordAuditEvent({
    action: "qualitative.create",
    entityType: "qualitative_history",
    entityId: String(row.id),
    summary: `Added qualitative history “${row.title}”`,
  });
  return row;
}

export function deleteQualitativeEntry(id: number) {
  const db = getDb();
  const row = db
    .delete(qualitativeHistory)
    .where(eq(qualitativeHistory.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "qualitative.delete",
      entityType: "qualitative_history",
      entityId: String(id),
      summary: `Deleted qualitative history “${row.title}”`,
    });
  }
  return row;
}

export function updateQualitativeEntry(
  id: number,
  input: Partial<{
    title: string;
    periodStart: string | null;
    periodEnd: string | null;
    sport: string | null;
    seriousness: string | null;
    body: string;
  }>,
) {
  const db = getDb();
  const patch: Record<string, unknown> = {
    updatedAt: sql`(datetime('now'))`,
  };
  if (input.title !== undefined) patch.title = input.title.trim();
  if (input.periodStart !== undefined) patch.periodStart = input.periodStart;
  if (input.periodEnd !== undefined) patch.periodEnd = input.periodEnd;
  if (input.sport !== undefined) patch.sport = input.sport;
  if (input.seriousness !== undefined) patch.seriousness = input.seriousness;
  if (input.body !== undefined) patch.body = input.body.trim();

  return db
    .update(qualitativeHistory)
    .set(patch)
    .where(eq(qualitativeHistory.id, id))
    .returning()
    .get();
}
