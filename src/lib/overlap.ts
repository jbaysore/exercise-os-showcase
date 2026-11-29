import { and, eq, gte, lte } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { garminActivities, workouts } from "@/lib/db/schema";

/** Prefer an existing workout near this start time (e.g. calendar import). */
export function findOverlappingWorkout(startedAt: string, windowMinutes = 20) {
  const db = getDb();
  const center = Date.parse(startedAt);
  if (Number.isNaN(center)) return null;

  const from = new Date(center - windowMinutes * 60_000).toISOString();
  const to = new Date(center + windowMinutes * 60_000).toISOString();

  const existing = db
    .select()
    .from(workouts)
    .where(and(gte(workouts.startedAt, from), lte(workouts.startedAt, to)))
    .all();

  if (existing.length) return existing[0];

  const garmin = db
    .select()
    .from(garminActivities)
    .where(
      and(
        gte(garminActivities.startedAt, from),
        lte(garminActivities.startedAt, to),
      ),
    )
    .all();

  if (garmin[0]?.workoutId) {
    return db
      .select()
      .from(workouts)
      .where(eq(workouts.id, garmin[0].workoutId))
      .get();
  }

  return null;
}
