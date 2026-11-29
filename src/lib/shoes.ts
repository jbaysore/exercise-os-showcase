import { asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { runWorkouts, shoes } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";

export function listShoes(includeRetired = true) {
  const db = getDb();
  const rows = db.select().from(shoes).orderBy(asc(shoes.name)).all();
  return includeRetired ? rows : rows.filter((s) => !s.retired);
}

export function getShoe(id: number) {
  const db = getDb();
  return db.select().from(shoes).where(eq(shoes.id, id)).get();
}

export function shoeMileageMiles(shoeId: number) {
  const db = getDb();
  const shoe = getShoe(shoeId);
  if (!shoe) return 0;
  const row = db
    .select({
      total: sql<number>`coalesce(sum(${runWorkouts.distanceMiles}), 0)`,
    })
    .from(runWorkouts)
    .where(eq(runWorkouts.shoeId, shoeId))
    .get();
  return (shoe.initialMileageMiles ?? 0) + Number(row?.total ?? 0);
}

export function createShoe(input: {
  name: string;
  brand?: string;
  model?: string;
  insoleNotes?: string;
  initialMileageMiles?: number;
  notes?: string;
}) {
  const db = getDb();
  const row = db
    .insert(shoes)
    .values({
      name: input.name.trim(),
      brand: input.brand?.trim() || null,
      model: input.model?.trim() || null,
      insoleNotes: input.insoleNotes?.trim() || null,
      initialMileageMiles: input.initialMileageMiles ?? 0,
      notes: input.notes?.trim() || null,
    })
    .returning()
    .get();
  recordAuditEvent({
    action: "shoe.create",
    entityType: "shoe",
    entityId: String(row.id),
    summary: `Created shoe “${row.name}”`,
  });
  return row;
}

export function updateShoe(
  id: number,
  input: Partial<{
    name: string;
    brand: string | null;
    model: string | null;
    insoleNotes: string | null;
    initialMileageMiles: number;
    retired: boolean;
    notes: string | null;
  }>,
) {
  const db = getDb();
  const row = db
    .update(shoes)
    .set({
      ...input,
      updatedAt: sql`(datetime('now'))`,
    })
    .where(eq(shoes.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "shoe.update",
      entityType: "shoe",
      entityId: String(id),
      summary: `Updated shoe “${row.name}”`,
    });
  }
  return row;
}
