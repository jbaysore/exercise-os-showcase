import { desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { bodyMetrics } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";

export function listBodyMetrics(limit = 50) {
  const db = getDb();
  return db
    .select()
    .from(bodyMetrics)
    .orderBy(desc(bodyMetrics.measuredAt), desc(bodyMetrics.id))
    .limit(limit)
    .all();
}

export function latestBodyMetric() {
  return listBodyMetrics(1)[0] ?? null;
}

export function createBodyMetric(input: {
  measuredAt: string;
  source?: string;
  label: string;
  weightKg?: number | null;
  bodyFatPct?: number | null;
  leanMassKg?: number | null;
  boneDensity?: number | null;
  notes?: string | null;
  fields?: Record<string, unknown>;
}) {
  const db = getDb();
  const row = db
    .insert(bodyMetrics)
    .values({
      measuredAt: input.measuredAt,
      source: input.source ?? "manual",
      label: input.label.trim(),
      weightKg: input.weightKg ?? null,
      bodyFatPct: input.bodyFatPct ?? null,
      leanMassKg: input.leanMassKg ?? null,
      boneDensity: input.boneDensity ?? null,
      notes: input.notes?.trim() || null,
      fieldsJson: JSON.stringify(input.fields ?? {}),
    })
    .returning()
    .get();

  recordAuditEvent({
    action: "body_metric.create",
    entityType: "body_metric",
    entityId: String(row.id),
    summary: `Recorded body metrics “${row.label}”`,
  });
  return row;
}

export function deleteBodyMetric(id: number) {
  const db = getDb();
  const row = db
    .delete(bodyMetrics)
    .where(eq(bodyMetrics.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "body_metric.delete",
      entityType: "body_metric",
      entityId: String(id),
      summary: `Deleted body metrics “${row.label}”`,
    });
  }
  return row;
}
