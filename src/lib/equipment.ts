import { asc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  cycleWorkouts,
  equipment,
  workoutEquipment,
  type EquipmentCategory,
} from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";

export function listEquipment(includeRetired = true) {
  const db = getDb();
  const rows = db.select().from(equipment).orderBy(asc(equipment.name)).all();
  return includeRetired ? rows : rows.filter((e) => !e.retired);
}

export function getEquipmentItem(id: number) {
  const db = getDb();
  return db.select().from(equipment).where(eq(equipment.id, id)).get();
}

/** Accumulated distance for bike-category equipment, from linked cycle workouts. */
export function equipmentUsageMiles(equipmentId: number) {
  const db = getDb();
  const item = getEquipmentItem(equipmentId);
  if (!item) return 0;
  const row = db
    .select({
      total: sql<number>`coalesce(sum(${cycleWorkouts.distanceMiles}), 0)`,
    })
    .from(workoutEquipment)
    .innerJoin(
      cycleWorkouts,
      eq(cycleWorkouts.workoutId, workoutEquipment.workoutId),
    )
    .where(eq(workoutEquipment.equipmentId, equipmentId))
    .get();
  return (item.initialMileageMiles ?? 0) + Number(row?.total ?? 0);
}

export function equipmentUsageCount(equipmentId: number) {
  const db = getDb();
  const rows = db
    .select()
    .from(workoutEquipment)
    .where(eq(workoutEquipment.equipmentId, equipmentId))
    .all();
  return rows.length;
}

export function createEquipment(input: {
  name: string;
  category?: EquipmentCategory;
  brand?: string;
  model?: string;
  initialMileageMiles?: number;
  notes?: string;
}) {
  const db = getDb();
  const row = db
    .insert(equipment)
    .values({
      name: input.name.trim(),
      category: input.category ?? "other",
      brand: input.brand?.trim() || null,
      model: input.model?.trim() || null,
      initialMileageMiles: input.initialMileageMiles ?? 0,
      notes: input.notes?.trim() || null,
    })
    .returning()
    .get();
  recordAuditEvent({
    action: "equipment.create",
    entityType: "equipment",
    entityId: String(row.id),
    summary: `Added equipment “${row.name}” (${row.category})`,
  });
  return row;
}

export function updateEquipment(
  id: number,
  input: Partial<{
    name: string;
    category: EquipmentCategory;
    brand: string | null;
    model: string | null;
    initialMileageMiles: number;
    retired: boolean;
    notes: string | null;
  }>,
) {
  const db = getDb();
  const row = db
    .update(equipment)
    .set({
      ...input,
      updatedAt: sql`(datetime('now'))`,
    })
    .where(eq(equipment.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "equipment.update",
      entityType: "equipment",
      entityId: String(id),
      summary: `Updated equipment “${row.name}”`,
    });
  }
  return row;
}

/** Replace the full set of equipment attached to a workout. */
export function syncWorkoutEquipment(workoutId: number, equipmentIds: number[]) {
  const db = getDb();
  db.delete(workoutEquipment)
    .where(eq(workoutEquipment.workoutId, workoutId))
    .run();
  const unique = [...new Set(equipmentIds)].filter((id) => Number.isFinite(id));
  for (const equipmentId of unique) {
    db.insert(workoutEquipment)
      .values({ workoutId, equipmentId })
      .run();
  }
}

export function listWorkoutEquipment(workoutId: number) {
  const db = getDb();
  const links = db
    .select()
    .from(workoutEquipment)
    .where(eq(workoutEquipment.workoutId, workoutId))
    .all();
  if (!links.length) return [];
  const ids = links.map((l) => l.equipmentId);
  return db.select().from(equipment).where(inArray(equipment.id, ids)).all();
}

export function equipmentCategoryLabel(category: EquipmentCategory) {
  switch (category) {
    case "bike":
      return "Bike";
    case "belt":
      return "Belt";
    case "gloves":
      return "Gloves";
    case "watch":
      return "Watch";
    case "band":
      return "Band";
    case "brace":
      return "Brace";
    default:
      return "Other";
  }
}
