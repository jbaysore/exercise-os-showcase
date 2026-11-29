import { desc } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { auditEvents, type NewAuditEvent } from "@/lib/db/schema";

export function recordAuditEvent(
  event: Omit<NewAuditEvent, "id" | "occurredAt"> & {
    occurredAt?: string;
  },
) {
  const db = getDb();
  const [row] = db
    .insert(auditEvents)
    .values({
      action: event.action,
      entityType: event.entityType ?? null,
      entityId: event.entityId ?? null,
      summary: event.summary,
      metadataJson: event.metadataJson ?? null,
      ...(event.occurredAt ? { occurredAt: event.occurredAt } : {}),
    })
    .returning()
    .all();
  return row;
}

export function listAuditEvents(limit = 50) {
  const db = getDb();
  return db
    .select()
    .from(auditEvents)
    .orderBy(desc(auditEvents.occurredAt), desc(auditEvents.id))
    .limit(limit)
    .all();
}
