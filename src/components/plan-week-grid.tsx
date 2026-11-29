import Link from "next/link";
import { addDays } from "@/lib/daily-window";
import { sessionStatus, sessionStatusLabel } from "@/lib/adherence";
import { PlanSessionRow } from "@/components/plan-session-row";
import { PlanCellAdd } from "@/components/plan-cell-add";
import {
  planActivityLabel,
  type PlanActivityOption,
} from "@/lib/plan-activity-types";
import type { PlanSession } from "@/lib/db/schema";
import type { PaceZones } from "@/lib/pace-zones";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

type GridSession = PlanSession & {
  linkedWorkoutId: number | null;
  checkResultId: number | null;
};

/** Seven columns for one Monday-start week. */
export function PlanWeekGrid({
  weekStart,
  sessions,
  activityOptions,
  today,
  selectable = false,
  planId,
  editable = false,
  progressHref,
  addFallbackType,
  paceZones = null,
}: {
  weekStart: string;
  sessions: GridSession[];
  activityOptions: PlanActivityOption[];
  today: string;
  selectable?: boolean;
  planId?: number;
  editable?: boolean;
  progressHref?: string;
  /** In the editor every cell gets "+ Add"; shorthand without a type uses this. */
  addFallbackType?: string;
  paceZones?: PaceZones | null;
}) {
  const unplaced = sessions.filter((s) => !s.scheduledDate);
  const days = DAY_LABELS.map((label, index) => {
    const date = addDays(weekStart, index);
    return {
      label,
      date,
      sessions: sessions.filter((s) => s.scheduledDate === date),
    };
  });
  const editInCell = Boolean(editable && planId != null);
  // In the editor, unplaced sessions sit in an Anytime column beside Sunday
  // as compact cells, so they read like any other session in the week.
  const anytimeColumn = editInCell && unplaced.length > 0;

  const cellAdd = (date: string) =>
    editInCell && addFallbackType ? (
      <PlanCellAdd
        planId={planId!}
        weekStart={weekStart}
        scheduledDate={date}
        fallbackType={addFallbackType}
        zones={paceZones}
      />
    ) : null;

  const renderCell = (session: GridSession) => {
    const { linkedWorkoutId, checkResultId, ...row } = session;
    return (
      <PlanSessionRow
        key={session.id}
        session={row}
        planId={planId!}
        activityOptions={activityOptions}
        linkedWorkoutId={linkedWorkoutId}
        checkResultId={checkResultId}
        editable
        progressHref={progressHref}
        variant="cell"
        paceZones={paceZones}
      />
    );
  };

  return (
    <div className="space-y-2">
      {unplaced.length && !editInCell ? (
        <div className="rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface)] p-3">
          <p className="week-kicker">Unplaced</p>
          <ul className="mt-2 space-y-2">
            {unplaced.map((session) => {
              const status = sessionStatus(session, today);
              return (
                <li key={session.id} className="text-sm">
                  <Link
                    href={`/plans/sessions/${session.id}/compare`}
                    className="font-medium text-[var(--foreground)] hover:text-[var(--accent)]"
                  >
                    {session.title}
                  </Link>
                  <span className="ml-1 text-[var(--muted)]">
                    {planActivityLabel(session.activityType, activityOptions)}
                    {status === "rest" ? "" : ` · ${sessionStatusLabel(status)}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <div className={`grid gap-2 ${anytimeColumn ? "sm:grid-cols-8" : "sm:grid-cols-7"}`}>
      {days.map((day) => (
        <div
          key={day.date}
          className="min-h-[6rem] overflow-visible rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-2"
        >
          <p className="week-kicker">{day.label}</p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">{day.date.slice(5)}</p>
          <ul className="mt-2 space-y-2">
            {day.sessions.map((session) => {
              if (editInCell) return renderCell(session);
              const status = sessionStatus(session, today);
              const body = (
                <span>
                  <Link
                    href={`/plans/sessions/${session.id}/compare`}
                    className="font-medium text-[var(--foreground)] hover:text-[var(--accent)]"
                  >
                    {session.title}
                  </Link>
                  <span className="block text-[var(--muted)]">
                    {planActivityLabel(session.activityType, activityOptions)} ·{" "}
                    {sessionStatusLabel(status)}
                  </span>
                </span>
              );
              return (
                <li key={session.id} className="text-xs">
                  {selectable ? (
                    <label className="flex items-start gap-1">
                      <input
                        type="checkbox"
                        name="sessionId"
                        value={session.id}
                        form="plan-bulk-form"
                        className="mt-0.5"
                      />
                      {body}
                    </label>
                  ) : (
                    body
                  )}
                </li>
              );
            })}
          </ul>
          {cellAdd(day.date)}
        </div>
      ))}
      {anytimeColumn ? (
        <div className="min-h-[6rem] overflow-visible rounded-[var(--radius)] border border-dashed border-[var(--border)] p-2">
          <p className="week-kicker">Anytime</p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">No day yet</p>
          <ul className="mt-2 space-y-2">{unplaced.map(renderCell)}</ul>
          {cellAdd("")}
        </div>
      ) : null}
      </div>
    </div>
  );
}
