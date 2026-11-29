import { asc, eq, sql } from "drizzle-orm";
import { recordAuditEvent } from "@/lib/audit";
import { getDb } from "@/lib/db";
import {
  customWorkoutTypes,
  workoutTypes,
  type CustomWorkoutType,
} from "@/lib/db/schema";
import {
  customWorkoutTypeKey,
  customWorkoutTypeSlug,
  isCustomWorkoutType,
} from "@/lib/workout-type-keys";

const MAX_NAME_LENGTH = 60;
const MAX_DESCRIPTION_LENGTH = 500;

export function slugifyWorkoutTypeName(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
}

export function listCustomWorkoutTypes(includeArchived = false) {
  const rows = getDb()
    .select()
    .from(customWorkoutTypes)
    .orderBy(asc(customWorkoutTypes.name))
    .all();
  return includeArchived ? rows : rows.filter((row) => !row.archived);
}

export function getCustomWorkoutTypeBySlug(slug: string) {
  return getDb()
    .select()
    .from(customWorkoutTypes)
    .where(eq(customWorkoutTypes.slug, slug))
    .get();
}

export function getCustomWorkoutType(type: CustomWorkoutType) {
  return getCustomWorkoutTypeBySlug(customWorkoutTypeSlug(type));
}

export function createCustomWorkoutType(input: {
  name: string;
  description?: string | null;
}) {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > MAX_NAME_LENGTH) {
    throw new Error(
      `Exercise type name must be 2–${MAX_NAME_LENGTH} characters.`,
    );
  }
  const slug = slugifyWorkoutTypeName(name);
  if (!slug) throw new Error("Exercise type name needs at least one letter or number.");
  if (
    workoutTypes.some(
      (type) => type.toLocaleLowerCase() === name.toLocaleLowerCase() || type === slug,
    )
  ) {
    throw new Error("That exercise type is already built into Exercise OS.");
  }
  const description = input.description?.trim() || null;
  if (description && description.length > MAX_DESCRIPTION_LENGTH) {
    throw new Error(
      `Description must be ${MAX_DESCRIPTION_LENGTH} characters or fewer.`,
    );
  }
  const db = getDb();
  const existing = db
    .select()
    .from(customWorkoutTypes)
    .where(eq(customWorkoutTypes.slug, slug))
    .get();
  if (existing) throw new Error("An exercise type with that name already exists.");

  const row = db
    .insert(customWorkoutTypes)
    .values({ slug, name, description })
    .returning()
    .get();
  recordAuditEvent({
    action: "workout_type.create",
    entityType: "custom_workout_type",
    entityId: slug,
    summary: `Created custom exercise type: ${name}`,
    metadataJson: JSON.stringify({
      workoutType: customWorkoutTypeKey(slug),
      description,
    }),
  });
  return row;
}

export function setCustomWorkoutTypeArchived(
  type: CustomWorkoutType,
  archived: boolean,
) {
  if (!isCustomWorkoutType(type)) throw new Error("Invalid custom exercise type.");
  const existing = getCustomWorkoutType(type);
  if (!existing) throw new Error("Custom exercise type not found.");
  getDb()
    .update(customWorkoutTypes)
    .set({ archived, updatedAt: sql`(datetime('now'))` })
    .where(eq(customWorkoutTypes.slug, existing.slug))
    .run();
  recordAuditEvent({
    action: archived ? "workout_type.archive" : "workout_type.restore",
    entityType: "custom_workout_type",
    entityId: existing.slug,
    summary: `${archived ? "Archived" : "Restored"} custom exercise type: ${existing.name}`,
  });
  return getCustomWorkoutType(type)!;
}

export function requireActiveCustomWorkoutType(value: string) {
  if (!isCustomWorkoutType(value)) throw new Error("Invalid custom exercise type.");
  const definition = getCustomWorkoutType(value);
  if (!definition || definition.archived) {
    throw new Error("That exercise type is not available for new logs.");
  }
  return { definition, type: value };
}
