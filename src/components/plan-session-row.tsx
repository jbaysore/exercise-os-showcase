import Link from "next/link";
import {
  deletePlanSessionAction,
  duplicatePlanSessionAction,
  unlinkPlanWorkoutAction,
  placePlanSessionAction,
  unplacePlanSessionAction,
  updatePlanSessionAction,
  updatePlanSessionFromShorthandAction,
} from "@/lib/actions";
import { PrescriptionFields } from "@/components/prescription-fields";
import { RunSessionBuilder } from "@/components/run-session-builder";
import { PlanSessionDayPicker } from "@/components/plan-session-day-picker";
import { ShorthandInput } from "@/components/shorthand-input";
import { sessionCellText } from "@/lib/plan-block-grid";
import { PLAN_BULK_FORM_ID } from "@/components/plan-bulk-form";
import {
  CROSS_ACTIVITY_TYPE,
  REST_ACTIVITY_TYPE,
  crossModalitiesFor,
  logHrefForActivity,
  planActivityLabel,
  type PlanActivityOption,
} from "@/lib/plan-activity-types";
import {
  formatPrescriptionTargets,
  parsePrescription,
} from "@/lib/prescription";
import { planPhases } from "@/lib/plan-weeks";
import { sessionStatus, sessionStatusLabel } from "@/lib/adherence";
import { addDays, todayLocal } from "@/lib/daily-window";
import type { PlanSession } from "@/lib/db/schema";
import type { PaceZones } from "@/lib/pace-zones";

const PIN_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * One scheduled session, with its edit form folded into a `<details>` so the
 * list stays readable. Server-rendered throughout — every control is a form
 * post, so this needs no client JavaScript.
 */
export function PlanSessionRow({
  session,
  planId,
  activityOptions,
  linkedWorkoutId,
  checkResultId = null,
  editable = false,
  progressHref,
  variant = "list",
  paceZones = null,
}: {
  session: PlanSession;
  planId: number;
  activityOptions: PlanActivityOption[];
  linkedWorkoutId: number | null;
  checkResultId?: number | null;
  /** When true, show bulk checkbox and edit/delete forms (build page). */
  editable?: boolean;
  /** Where retests should send you to record a result. */
  progressHref?: string;
  /** Grid cells stay compact; Edit opens an overlay instead of a full row. */
  variant?: "list" | "cell";
  /** Resolves "@ MP" into a real pace from the plan's race goal. */
  paceZones?: PaceZones | null;
}) {
  const targets = parsePrescription(session.detailJson);
  const prescription = targets.prescription ?? "";
  const targetSummary = formatPrescriptionTargets(targets, paceZones);

  const isRetest = Boolean(session.progressCheckId);
  const logHref = logHrefForActivity(session.activityType, session.id);
  const status = sessionStatus(
    {
      scheduledDate: session.scheduledDate,
      weekStart: session.weekStart,
      progressCheckId: session.progressCheckId,
      activityType: session.activityType,
      linkedWorkoutId,
      checkResultId,
    },
    todayLocal(),
  );
  const statusLabel = sessionStatusLabel(status);
  const inputClass =
    "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-sm";

  const isCell = variant === "cell";
  const typeLabel = planActivityLabel(session.activityType, activityOptions);
  // Cells already sit under their day (or Anytime), so only done/missed matter.
  const showStatus =
    status !== "rest" &&
    (!isCell || (status !== "upcoming" && status !== "unplaced"));
  const typeStatus = showStatus ? `${typeLabel} · ${statusLabel}` : typeLabel;

  const bulkCheckbox = editable ? (
    <label
      data-bulk-select
      className="mr-2 inline-flex items-center gap-1.5 font-normal text-[var(--muted)]"
    >
      <input
        type="checkbox"
        name="sessionId"
        value={session.id}
        form={PLAN_BULK_FORM_ID}
      />
      <span className="sr-only">Select</span>
    </label>
  ) : null;

  const editorBody = editable ? (
            <div
              className={
                isCell
                  ? "absolute left-0 top-full z-20 mt-1 w-[min(22rem,calc(100vw-2rem))] panel p-3"
                  : undefined
              }
            >
            {!isRetest && session.activityType === "run" ? <div className="mb-2">
              <RunSessionBuilder planId={planId} weekStart={session.weekStart} session={session} zones={paceZones} label="Edit with form" />
            </div> : null}
            {isRetest ? null : (
              <form
                action={updatePlanSessionFromShorthandAction}
                className="section-rule panel space-y-2 p-3"
              >
                <input type="hidden" name="id" value={session.id} />
                <input type="hidden" name="planId" value={planId} />
                <ShorthandInput
                  key={`${session.title}|${session.detailJson}`}
                  name="shorthand"
                  label="Session · shorthand"
                  required
                  defaultValue={sessionCellText(session)}
                  fallbackType={session.activityType}
                  zones={paceZones}
                />
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className="btn btn-primary btn-sm">
                    Save
                  </button>
                  <button
                    type="submit"
                    formAction={duplicatePlanSessionAction}
                    formNoValidate
                    className="btn btn-ghost btn-sm"
                  >
                    Duplicate
                  </button>
                </div>
              </form>
            )}
            <details className={isRetest ? undefined : "mt-2"} open={isRetest}>
            <summary className="cursor-pointer text-xs text-[var(--muted)] hover:text-[var(--foreground)]">
              Full details
            </summary>
            <form
              action={updatePlanSessionAction}
              className="section-rule panel mt-2 grid gap-3 p-3 sm:grid-cols-2"
            >
              <input type="hidden" name="id" value={session.id} />
              <input type="hidden" name="planId" value={planId} />
              <label className="block text-xs">
                <span className="text-[var(--muted)]">Date · blank keeps it unplaced</span>
                <input
                  type="date"
                  name="scheduledDate"
                  defaultValue={session.scheduledDate ?? ""}
                  className={inputClass}
                />
              </label>
              {isRetest ? (
                <p className="self-end text-xs text-[var(--muted)]">
                  A retest measures its check — its type is fixed.
                </p>
              ) : (
                <label className="block text-xs">
                  <span className="text-[var(--muted)]">Activity type</span>
                  <select
                    name="activityType"
                    defaultValue={session.activityType}
                    className={inputClass}
                  >
                    {activityOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="block text-xs sm:col-span-2">
                <span className="text-[var(--muted)]">Title</span>
                <input
                  required
                  name="title"
                  defaultValue={session.title}
                  className={inputClass}
                />
              </label>
              <label className="block text-xs sm:col-span-2">
                <span className="text-[var(--muted)]">Phase</span>
                <input
                  name="phase"
                  list={`plan-phases-${session.id}`}
                  defaultValue={session.phase ?? ""}
                  className={inputClass}
                  placeholder="Base / Build / Peak / Deload"
                />
                <datalist id={`plan-phases-${session.id}`}>
                  {planPhases.map((phase) => (
                    <option key={phase} value={phase} />
                  ))}
                </datalist>
              </label>
              <label className="block text-xs sm:col-span-2">
                <span className="text-[var(--muted)]">Notes</span>
                <textarea
                  name="detail"
                  rows={3}
                  defaultValue={prescription}
                  className={inputClass}
                  placeholder="Optional — cues, intent, caveats"
                />
              </label>
              <div className="sm:col-span-2">
                <p className="mb-2 text-xs text-[var(--muted)]">
                  Structured targets (optional)
                </p>
                {/* Keyed on the stored detail so the editors reseed when the
                    saved targets actually change, and survive re-renders that
                    leave them untouched. */}
                <PrescriptionFields
                  key={session.detailJson}
                  defaults={targets}
                  activityType={session.activityType}
                />
              </div>
              <input type="hidden" name="notes" value={session.notes ?? ""} />
              <div className="flex items-center justify-between sm:col-span-2">
                <button type="submit" className="btn btn-primary btn-sm">
                  Save session
                </button>
              </div>
            </form>

            <form action={deletePlanSessionAction} className="mt-2">
              <input type="hidden" name="id" value={session.id} />
              <input type="hidden" name="planId" value={planId} />
              <button type="submit" className="btn btn-danger btn-sm">
                Delete this session
                {linkedWorkoutId ? " (the logged workout is kept)" : ""}
              </button>
            </form>
            </details>
            </div>
  ) : null;

  return (
    <li className={isCell ? "relative" : "px-4 py-3"}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className={isCell ? "text-xs font-medium" : "text-sm font-medium"}>
          {bulkCheckbox}
          {isCell && editable ? (
            <details className="relative inline">
              <summary className="inline cursor-pointer list-none hover:text-[var(--accent)]">
                {session.title}
                {session.phase ? (
                  <span className="ml-2 text-xs font-normal text-[var(--muted)]">
                    {session.phase}
                  </span>
                ) : null}
              </summary>
              {editorBody}
            </details>
          ) : isCell ? (
            <Link
              href={`/plans/sessions/${session.id}/compare`}
              className="hover:text-[var(--accent)]"
            >
              {session.title}
            </Link>
          ) : (
            <>
              {session.scheduledDate ?? "unplaced"} · {session.title}
            </>
          )}
          {!isCell && session.phase ? (
            <span className="ml-2 text-xs font-normal text-[var(--muted)]">
              {session.phase}
            </span>
          ) : null}
        </div>
        <span className="text-xs uppercase tracking-[0.14em] text-[var(--muted)]">
          {typeStatus}
        </span>
      </div>

      {targetSummary ? (
        <p
          className={
            isCell
              ? "mt-0.5 text-[0.7rem] text-[var(--muted)]"
              : "mt-2 text-sm text-[var(--muted)]"
          }
        >
          {targetSummary}
        </p>
      ) : null}
      {!isCell && prescription ? (
        <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--muted)]">
          {prescription}
        </p>
      ) : null}
      {!isCell && session.notes ? (
        <p className="mt-1 text-xs text-[var(--muted)]">{session.notes}</p>
      ) : null}

      <div className={`mt-2 flex flex-wrap items-center gap-2 ${isCell ? "text-[0.7rem]" : "mt-3 gap-3 text-xs"}`}>
        {isRetest ? (
          progressHref ? (
            <Link href={progressHref} className="text-action">
              Record this retest
            </Link>
          ) : (
            <span className="text-[var(--muted)]">
              Record this retest under Measurements.
            </span>
          )
        ) : isCell || session.activityType === REST_ACTIVITY_TYPE ? null : (
          <>
            <Link
              href={`/plans/sessions/${session.id}/compare`}
              className="text-action"
            >
              Planned vs actual
            </Link>
            {linkedWorkoutId ? (
              <>
                <Link href={`/workouts/${linkedWorkoutId}`} className="text-action">
                  Logged ✓
                </Link>
                <form action={unlinkPlanWorkoutAction} className="inline">
                  <input type="hidden" name="workoutId" value={linkedWorkoutId} />
                  <input type="hidden" name="planId" value={planId} />
                  <button type="submit" className="text-xs text-[var(--muted)] hover:text-[var(--foreground)]">
                    Unlink
                  </button>
                </form>
              </>
            ) : session.activityType === CROSS_ACTIVITY_TYPE ? (
              <span className="flex flex-wrap gap-x-2 text-[var(--muted)]">
                Log as
                {crossModalitiesFor(targets)
                  .map((type) => ({
                    type,
                    href: logHrefForActivity(type, session.id),
                  }))
                  .filter((row) => row.href)
                  .map((row) => (
                    <Link key={row.type} href={row.href!} className="text-action">
                      {planActivityLabel(row.type, activityOptions)}
                    </Link>
                  ))}
              </span>
            ) : logHref ? (
              <Link href={logHref} className="text-action">
                Log it
              </Link>
            ) : (
              <span className="text-[var(--muted)]">
                Log from Log activity — this type cannot link back yet
              </span>
            )}
          </>
        )}

        {editable && isCell ? (
          <PlanSessionDayPicker
            sessionId={session.id}
            planId={planId}
            weekStart={session.weekStart}
            scheduledDate={session.scheduledDate}
          />
        ) : null}
        {editable && !session.scheduledDate && !isCell ? (
          <form action={placePlanSessionAction} className="flex flex-wrap items-center gap-1">
            <input type="hidden" name="id" value={session.id} />
            <input type="hidden" name="planId" value={planId} />
            <span className="text-[var(--muted)]">Pin</span>
            {PIN_DAYS.map((label, index) => (
              <button
                key={label}
                type="submit"
                name="scheduledDate"
                value={addDays(session.weekStart, index)}
                className="btn btn-ghost btn-sm"
              >
                {label}
              </button>
            ))}
          </form>
        ) : null}
        {editable && session.scheduledDate && !isCell ? (
          <form action={unplacePlanSessionAction}>
            <input type="hidden" name="id" value={session.id} />
            <input type="hidden" name="planId" value={planId} />
            <button type="submit" className="btn btn-ghost btn-sm">
              Unplace
            </button>
          </form>
        ) : null}

        {editable && !isCell ? (
          <details className="w-full">
            <summary className="btn btn-ghost btn-sm mt-1 inline-flex cursor-pointer list-none">
              Edit
            </summary>
            {editorBody}
          </details>
        ) : null}
      </div>
    </li>
  );
}
