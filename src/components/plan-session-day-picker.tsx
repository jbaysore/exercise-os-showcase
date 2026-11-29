"use client";

import { setPlanSessionDayAction } from "@/lib/actions";
import { addDays } from "@/lib/daily-window";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** One select that moves a session to another day (or Anytime) as you pick. */
export function PlanSessionDayPicker({
  sessionId,
  planId,
  weekStart,
  scheduledDate,
}: {
  sessionId: number;
  planId: number;
  weekStart: string;
  scheduledDate: string | null;
}) {
  return (
    <form action={setPlanSessionDayAction}>
      <input type="hidden" name="id" value={sessionId} />
      <input type="hidden" name="planId" value={planId} />
      <select
        name="scheduledDate"
        defaultValue={scheduledDate ?? ""}
        aria-label="Move to day"
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="rounded-md border border-[var(--border)] bg-[var(--background)] px-1 py-0.5 text-[var(--muted)] hover:text-[var(--foreground)]"
      >
        {DAY_LABELS.map((label, index) => {
          const date = addDays(weekStart, index);
          return (
            <option key={date} value={date}>
              {date === scheduledDate ? label : `Move to ${label}`}
            </option>
          );
        })}
        <option value="">{scheduledDate ? "Move to Anytime" : "Anytime"}</option>
      </select>
    </form>
  );
}
