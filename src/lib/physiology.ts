import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { appPreferences } from "@/lib/db/schema";
import { recordAuditEvent } from "@/lib/audit";

export const MAX_HR_PREFERENCE_KEY = "physiology.maxHr";

/** User-owned true max HR — never Garmin's auto-adjusted value. */
export function getMaxHeartRate(): number | null {
  const row = getDb()
    .select({ value: appPreferences.value })
    .from(appPreferences)
    .where(eq(appPreferences.key, MAX_HR_PREFERENCE_KEY))
    .get();
  if (!row?.value?.trim()) return null;
  const n = Number(row.value);
  if (!Number.isFinite(n) || n < 100 || n > 250) return null;
  return Math.round(n);
}

export function setMaxHeartRate(maxHr: number | null) {
  const db = getDb();
  if (maxHr == null) {
    db.delete(appPreferences)
      .where(eq(appPreferences.key, MAX_HR_PREFERENCE_KEY))
      .run();
    recordAuditEvent({
      action: "preference.update",
      entityType: "app_preference",
      entityId: MAX_HR_PREFERENCE_KEY,
      summary: "Cleared max heart rate preference",
    });
    return null;
  }
  if (!Number.isFinite(maxHr) || maxHr < 100 || maxHr > 250) {
    throw new Error("Max heart rate must be between 100 and 250");
  }
  const value = String(Math.round(maxHr));
  db.insert(appPreferences)
    .values({
      key: MAX_HR_PREFERENCE_KEY,
      value,
      updatedAt: new Date().toISOString().replace("T", " ").slice(0, 19),
    })
    .onConflictDoUpdate({
      target: appPreferences.key,
      set: {
        value,
        updatedAt: new Date().toISOString().replace("T", " ").slice(0, 19),
      },
    })
    .run();
  recordAuditEvent({
    action: "preference.update",
    entityType: "app_preference",
    entityId: MAX_HR_PREFERENCE_KEY,
    summary: `Set max heart rate to ${value}`,
  });
  return Math.round(maxHr);
}
