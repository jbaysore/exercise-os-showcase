import { asc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  goalPriorities,
  goalTargets,
  goals,
  type GoalKind,
  type GoalPriority,
  type GoalTarget,
} from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";
import { tierLabel } from "@/lib/goal-fields";

/** Rank for sorting: high first. Alphabetical order would put "low" above "medium". */
function priorityRank(priority: string) {
  const index = goalPriorities.indexOf(priority as GoalPriority);
  return index === -1 ? goalPriorities.indexOf("medium") : index;
}

/** Coerce arbitrary input (form values, legacy rows) to a valid priority. */
export function toGoalPriority(value: unknown): GoalPriority {
  return goalPriorities.includes(value as GoalPriority)
    ? (value as GoalPriority)
    : "medium";
}

export function listGoals(status?: string) {
  const db = getDb();
  const rows = db
    .select()
    .from(goals)
    .all()
    .sort(
      (a, b) =>
        priorityRank(a.priority) - priorityRank(b.priority) ||
        // Undated goals first, matching the previous SQL ordering.
        (a.endDate ?? "").localeCompare(b.endDate ?? ""),
    );
  return status ? rows.filter((g) => g.status === status) : rows;
}

export function getGoal(id: number) {
  const db = getDb();
  return db.select().from(goals).where(eq(goals.id, id)).get();
}

export function createGoal(input: {
  name: string;
  kind: GoalKind;
  status?: string;
  startDate?: string | null;
  endDate?: string | null;
  priority?: GoalPriority;
  fields?: Record<string, unknown>;
  notes?: string | null;
}) {
  const db = getDb();
  const row = db
    .insert(goals)
    .values({
      name: input.name.trim(),
      kind: input.kind,
      status: input.status ?? "active",
      startDate: input.startDate || null,
      endDate: input.endDate || null,
      priority: input.priority ?? "medium",
      fieldsJson: JSON.stringify(input.fields ?? {}),
      notes: input.notes?.trim() || null,
    })
    .returning()
    .get();
  recordAuditEvent({
    action: "goal.create",
    entityType: "goal",
    entityId: String(row.id),
    summary: `Created goal “${row.name}” (${row.kind})`,
  });
  return row;
}

export function updateGoal(
  id: number,
  input: Partial<{
    name: string;
    kind: GoalKind;
    status: string;
    startDate: string | null;
    endDate: string | null;
    priority: GoalPriority;
    fields: Record<string, unknown>;
    notes: string | null;
  }>,
) {
  const db = getDb();
  const patch: Record<string, unknown> = {
    updatedAt: sql`(datetime('now'))`,
  };
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.kind !== undefined) patch.kind = input.kind;
  if (input.status !== undefined) patch.status = input.status;
  if (input.startDate !== undefined) patch.startDate = input.startDate;
  if (input.endDate !== undefined) patch.endDate = input.endDate;
  if (input.priority !== undefined) patch.priority = input.priority;
  if (input.fields !== undefined) patch.fieldsJson = JSON.stringify(input.fields);
  if (input.notes !== undefined) patch.notes = input.notes;

  const row = db
    .update(goals)
    .set(patch)
    .where(eq(goals.id, id))
    .returning()
    .get();
  if (row) {
    recordAuditEvent({
      action: "goal.update",
      entityType: "goal",
      entityId: String(id),
      summary: `Updated goal “${row.name}”`,
    });
  }
  return row;
}

export function parseGoalFields(goal: { fieldsJson: string }) {
  try {
    const fields = JSON.parse(goal.fieldsJson) as Record<string, unknown>;
    // Body-comp goals used to bake the unit into the key ("targetWeightKg").
    // Read those as a kg-denominated target so the value keeps displaying.
    if (fields.targetWeightKg != null && fields.targetWeight == null) {
      fields.targetWeight = fields.targetWeightKg;
      fields.targetWeightUnit = "kg";
      delete fields.targetWeightKg;
    }
    return fields;
  } catch {
    return {};
  }
}

export function listGoalTargets(goalId: number): GoalTarget[] {
  return getDb()
    .select()
    .from(goalTargets)
    .where(eq(goalTargets.goalId, goalId))
    .orderBy(asc(goalTargets.tier))
    .all();
}

/** Targets for many goals at once, keyed by goal id, so lists avoid N+1 reads. */
export function goalTargetsByGoal(goalIds: number[]): Map<number, GoalTarget[]> {
  const grouped = new Map<number, GoalTarget[]>();
  if (!goalIds.length) return grouped;

  const rows = getDb()
    .select()
    .from(goalTargets)
    .where(inArray(goalTargets.goalId, goalIds))
    .orderBy(asc(goalTargets.tier))
    .all();

  for (const row of rows) {
    const list = grouped.get(row.goalId) ?? [];
    list.push(row);
    grouped.set(row.goalId, list);
  }
  return grouped;
}

/**
 * Replace a goal's targets with the given ordered list. Blank entries are
 * dropped, so an untouched optional row never creates an empty target, and
 * tiers are renumbered to stay contiguous from A.
 */
export function setGoalTargets(goalId: number, descriptions: string[]) {
  const db = getDb();
  const cleaned = descriptions
    .map((d) => d.trim())
    .filter((d) => d.length > 0);

  db.delete(goalTargets).where(eq(goalTargets.goalId, goalId)).run();
  if (cleaned.length) {
    db.insert(goalTargets)
      .values(
        cleaned.map((description, tier) => ({ goalId, tier, description })),
      )
      .run();
  }
  return cleaned.length;
}

/** Append one target after the current lowest tier. */
export function addGoalTarget(goalId: number, description: string) {
  const trimmed = description.trim();
  if (!trimmed) throw new Error("Target description is required");

  const existing = listGoalTargets(goalId);
  const row = getDb()
    .insert(goalTargets)
    .values({
      goalId,
      tier: existing.length ? existing[existing.length - 1].tier + 1 : 0,
      description: trimmed,
    })
    .returning()
    .get();

  recordAuditEvent({
    action: "goal.target_add",
    entityType: "goal",
    entityId: String(goalId),
    summary: `Added target ${tierLabel(row.tier)} “${row.description}”`,
  });
  return row;
}

/** Remove a target, renumbering the rest so tiers stay contiguous from A. */
export function removeGoalTarget(id: number) {
  const db = getDb();
  const row = db
    .delete(goalTargets)
    .where(eq(goalTargets.id, id))
    .returning()
    .get();
  if (!row) return null;

  const remaining = listGoalTargets(row.goalId);
  remaining.forEach((target, index) => {
    if (target.tier !== index) {
      db.update(goalTargets)
        .set({ tier: index })
        .where(eq(goalTargets.id, target.id))
        .run();
    }
  });

  recordAuditEvent({
    action: "goal.target_remove",
    entityType: "goal",
    entityId: String(row.goalId),
    summary: `Removed target “${row.description}”`,
  });
  return row;
}
