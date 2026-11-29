"use client";

import { copyWeekSessionsAction } from "@/lib/actions";

/** "Copy week N here" — the previous week's sessions, same weekdays. */
export function PlanWeekCopy({
  planId,
  fromWeekStart,
  fromWeekNumber,
  toWeekStart,
  existingCount,
}: {
  planId: number;
  fromWeekStart: string;
  fromWeekNumber: number;
  toWeekStart: string;
  /** Sessions already in this week; copies are added alongside them. */
  existingCount: number;
}) {
  return (
    <form
      action={copyWeekSessionsAction}
      onSubmit={(event) => {
        if (
          existingCount > 0 &&
          !window.confirm(
            `This week already has ${existingCount} session${existingCount === 1 ? "" : "s"}. Add week ${fromWeekNumber}'s sessions alongside them?`,
          )
        ) {
          event.preventDefault();
        }
      }}
    >
      <input type="hidden" name="planId" value={planId} />
      <input type="hidden" name="fromWeekStart" value={fromWeekStart} />
      <input type="hidden" name="toWeekStart" value={toWeekStart} />
      <button type="submit" className="btn btn-ghost btn-sm">
        Copy week {fromWeekNumber} here
      </button>
    </form>
  );
}
