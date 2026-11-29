import {
  createProgressCheckAction,
  deleteCheckResultAction,
  deleteProgressCheckAction,
  recordCheckResultAction,
  scheduleRetestsAction,
  updateProgressCheckAction,
} from "@/lib/actions";
import Link from "next/link";
import { todayLocal } from "@/lib/daily-window";
import {
  formatDelta,
  formatValue,
  paceVerdict,
  schedulePercent,
} from "@/lib/progress";
import type {
  ProgressCheckWithResults,
  ScheduledRetest,
} from "@/lib/progress-checks";

type Props = {
  goalId: number;
  /** Goal window, used to say whether progress is keeping up with the calendar. */
  goalWindow: { startDate?: string | null; endDate?: string | null };
  checks: ProgressCheckWithResults[];
  /** Where the forms should land after submitting — the page hosting the panel. */
  returnTo: string;
  /**
   * Set on a plan page. Scheduling retests needs a plan to hang them on, so
   * the goal's own page lists what is coming without offering to add more.
   */
  planId?: number;
  retests?: ScheduledRetest[];
};

const verdictClass: Record<string, string> = {
  ahead: "text-[var(--accent)]",
  "on track": "text-[var(--muted)]",
  behind: "text-amber-400",
};

export function ProgressCheckPanel({
  goalId,
  goalWindow,
  checks,
  returnTo,
  planId,
  retests = [],
}: Props) {
  const today = todayLocal();
  const schedulePct = schedulePercent(goalWindow, today);
  const retestsByCheck = new Map<number, ScheduledRetest[]>();
  for (const retest of retests) {
    const list = retestsByCheck.get(retest.checkId) ?? [];
    list.push(retest);
    retestsByCheck.set(retest.checkId, list);
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-medium">Measurements</h2>
        <p className="text-sm text-[var(--muted)]">
          Repeatable tests for this goal — not a new kind of target.
        </p>
      </div>

      {checks.length ? (
        <ul className="space-y-4">
          {checks.map((check) => {
            const { summary } = check;
            const verdict = paceVerdict(summary.percentComplete, schedulePct);
            const outstanding = (retestsByCheck.get(check.id) ?? []).filter(
              (r) => r.resultId == null,
            );
            return (
              <li
                key={check.id}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">
                      {check.name}
                      {check.targetValue != null ? (
                        <span className="text-[var(--muted)]">
                          {" "}
                          · target {formatValue(check.targetValue, check.unit)}
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {check.direction === "lower"
                        ? "Lower is better"
                        : "Higher is better"}
                      {check.notes ? ` · ${check.notes}` : ""}
                    </p>
                  </div>
                  <form action={deleteProgressCheckAction}>
                    <input type="hidden" name="id" value={check.id} />
                    <input type="hidden" name="goalId" value={goalId} />
                    <input type="hidden" name="returnTo" value={returnTo} />
                    <button type="submit" className="btn btn-danger btn-sm">
                      Remove
                    </button>
                  </form>
                </div>

                {summary.latest && summary.baseline ? (
                  <div className="mt-3 space-y-2">
                    {summary.count > 1 ? (
                      <p className="text-sm">
                        <span className="text-[var(--muted)]">
                          {formatValue(summary.baseline.value, check.unit)} on{" "}
                          {summary.baseline.measuredOn} →{" "}
                        </span>
                        <span className="font-medium">
                          {formatValue(summary.latest.value, check.unit)}
                        </span>
                        {summary.changeFromBaseline != null ? (
                          <span
                            className={
                              summary.improved
                                ? "text-[var(--accent)]"
                                : "text-[var(--muted)]"
                            }
                          >
                            {" "}
                            ({formatDelta(summary.changeFromBaseline, check.unit)})
                          </span>
                        ) : null}
                      </p>
                    ) : (
                      <p className="text-sm">
                        <span className="text-[var(--muted)]">Baseline </span>
                        <span className="font-medium">
                          {formatValue(summary.baseline.value, check.unit)}
                        </span>
                        <span className="text-[var(--muted)]">
                          {` on ${summary.baseline.measuredOn}`}
                        </span>
                      </p>
                    )}

                    {summary.percentComplete != null ? (
                      <>
                        <div
                          className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]"
                          role="img"
                          aria-label={`${Math.round(summary.percentComplete)}% of the way from baseline to target`}
                        >
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{
                              width: `${Math.min(100, Math.max(0, summary.percentComplete))}%`,
                            }}
                          />
                        </div>
                        <p className="text-xs text-[var(--muted)]">
                          {summary.reachedTarget
                            ? "Target reached"
                            : `${Math.round(summary.percentComplete)}% of the way from baseline${
                                summary.remaining != null
                                  ? ` · ${formatValue(summary.remaining, check.unit)} to go`
                                  : ""
                              }`}
                          {verdict ? (
                            <span className={verdictClass[verdict]}>
                              {` · ${verdict}`}
                              {schedulePct != null
                                ? ` (${Math.round(schedulePct)}% through the goal window)`
                                : ""}
                            </span>
                          ) : null}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-[var(--muted)]">
                        {summary.count === 1
                          ? "Baseline recorded — retest to see movement."
                          : "Set a target value to track percent complete."}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="mt-3 text-sm text-[var(--muted)]">
                    No results yet — log the first test to set the baseline.
                  </p>
                )}

                <RetestBlock
                  checkId={check.id}
                  unit={check.unit}
                  goalId={goalId}
                  planId={planId}
                  returnTo={returnTo}
                  today={today}
                  goalEndDate={goalWindow.endDate ?? null}
                  retests={retestsByCheck.get(check.id) ?? []}
                />

                <form
                  action={recordCheckResultAction}
                  className="mt-4 flex flex-wrap items-end gap-2"
                >
                  <input type="hidden" name="checkId" value={check.id} />
                  <input type="hidden" name="goalId" value={goalId} />
                  <input type="hidden" name="returnTo" value={returnTo} />
                  <label className="text-xs">
                    <span className="text-[var(--muted)]">Date</span>
                    <input
                      required
                      type="date"
                      name="measuredOn"
                      defaultValue={today}
                      className="mt-1 block rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-sm"
                    />
                  </label>
                  <label className="text-xs">
                    <span className="text-[var(--muted)]">
                      Result{check.unit ? ` (${check.unit})` : ""}
                    </span>
                    <input
                      required
                      type="number"
                      step="any"
                      name="value"
                      className="mt-1 block w-24 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-sm"
                    />
                  </label>
                  <label className="min-w-40 flex-1 text-xs">
                    <span className="text-[var(--muted)]">Notes</span>
                    <input
                      name="notes"
                      placeholder="Form held, last 3 slow"
                      className="mt-1 block w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-sm"
                    />
                  </label>
                  <button type="submit" className="btn btn-primary btn-sm">
                    {summary.latest ? "Log another result" : "Log first result"}
                  </button>
                </form>
                {outstanding.length ? (
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    This is a free log — it does not close a scheduled retest.
                    Use Record this retest above to close one.
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Records another reading of this same measurement.
                  </p>
                )}

                {check.results.length ? (
                  <ul className="mt-3 space-y-1 border-t border-[var(--border)] pt-3 text-xs">
                    {[...check.results].reverse().map((result) => (
                      <li key={result.id} className="flex items-center gap-2">
                        <span className="w-24 shrink-0 text-[var(--muted)]">
                          {result.measuredOn}
                        </span>
                        <span className="w-20 shrink-0">
                          {formatValue(result.value, check.unit)}
                        </span>
                        <span className="flex-1 text-[var(--muted)]">
                          {result.notes ?? ""}
                        </span>
                        <form action={deleteCheckResultAction}>
                          <input type="hidden" name="id" value={result.id} />
                          <input type="hidden" name="goalId" value={goalId} />
                          <input
                            type="hidden"
                            name="returnTo"
                            value={returnTo}
                          />
                          <button
                            type="submit"
                            className="btn btn-ghost btn-sm"
                            aria-label="Remove result"
                          >
                            ×
                          </button>
                        </form>
                      </li>
                    ))}
                  </ul>
                ) : null}

                <details className="mt-3">
                  <summary className="btn btn-ghost btn-sm inline-flex cursor-pointer list-none">
                    Edit measurement
                  </summary>
                  <EditMeasurementForm
                    check={check}
                    goalId={goalId}
                    returnTo={returnTo}
                  />
                </details>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="panel border-dashed px-6 py-8">
          <p className="text-sm text-[var(--muted)]">
            Targets above are the outcomes. A measurement is the repeatable test
            that tracks them — a max set, a time trial, a weigh-in. Log the same
            test again as the plan runs; defining a new measurement starts a
            different test.
          </p>
        </div>
      )}

      {checks.length ? (
        <details className="section-rule">
          <summary className="btn btn-ghost btn-sm inline-flex cursor-pointer list-none">
            Define a new measurement
          </summary>
          <AddProgressCheckForm
            goalId={goalId}
            returnTo={returnTo}
            className="mt-3"
          />
        </details>
      ) : (
        <AddProgressCheckForm goalId={goalId} returnTo={returnTo} />
      )}
    </section>
  );
}

function AddProgressCheckForm({
  goalId,
  returnTo,
  className,
}: {
  goalId: number;
  returnTo: string;
  className?: string;
}) {
  return (
    <form
      action={createProgressCheckAction}
      className={[
        "grid gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <input type="hidden" name="goalId" value={goalId} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <div>
        <p className="text-sm font-medium">Define a new measurement</p>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Starts a different test — a new name, unit, and target. To record
          another reading of an existing test, use Log another result on that
          card.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="text-[var(--muted)]">What you measure</span>
          <input
            required
            name="name"
            placeholder="Max push-ups, one set"
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Unit</span>
          <input
            name="unit"
            placeholder="reps"
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Target value (optional)</span>
          <input
            name="targetValue"
            type="number"
            step="any"
            placeholder="30"
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Better means</span>
          <select
            name="direction"
            defaultValue="higher"
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          >
            <option value="higher">Higher (reps, weight, distance)</option>
            <option value="lower">Lower (times, body fat)</option>
          </select>
        </label>
      </div>
      <label className="block text-sm">
        <span className="text-[var(--muted)]">How you test it (optional)</span>
        <input
          name="notes"
          placeholder="Fresh, no warm-up sets, to failure"
          className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2"
        />
      </label>
      <button type="submit" className="btn btn-primary w-fit">
        Define measurement
      </button>
    </form>
  );
}

function EditMeasurementForm({
  check,
  goalId,
  returnTo,
}: {
  check: ProgressCheckWithResults;
  goalId: number;
  returnTo: string;
}) {
  return (
    <form
      action={updateProgressCheckAction}
      className="mt-3 grid gap-3 rounded-lg border border-[var(--border)] bg-[var(--background)] p-4"
    >
      <input type="hidden" name="id" value={check.id} />
      <input type="hidden" name="goalId" value={goalId} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Name</span>
          <input
            required
            name="name"
            defaultValue={check.name}
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Unit</span>
          <input
            name="unit"
            defaultValue={check.unit ?? ""}
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Target value</span>
          <input
            name="targetValue"
            type="number"
            step="any"
            defaultValue={check.targetValue ?? ""}
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
          />
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">Better means</span>
          <select
            name="direction"
            defaultValue={check.direction}
            className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
          >
            <option value="higher">Higher (reps, weight, distance)</option>
            <option value="lower">Lower (times, body fat)</option>
          </select>
        </label>
      </div>
      <label className="block text-sm">
        <span className="text-[var(--muted)]">How you test it</span>
        <input
          name="notes"
          defaultValue={check.notes ?? ""}
          className="mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
        />
      </label>
      <button type="submit" className="btn btn-primary w-fit">
        Save measurement
      </button>
    </form>
  );
}

/**
 * Scheduled retests for one check. A retest is done when a result points at
 * it, so logging from this row is what closes it — the date alone never does.
 */
function RetestBlock({
  checkId,
  unit,
  goalId,
  planId,
  returnTo,
  today,
  goalEndDate,
  retests,
}: {
  checkId: number;
  unit: string | null;
  goalId: number;
  planId?: number;
  returnTo: string;
  today: string;
  goalEndDate: string | null;
  retests: ScheduledRetest[];
}) {
  const outstanding = retests.filter((r) => r.resultId == null);
  const done = retests.filter((r) => r.resultId != null);
  if (!planId && !retests.length) return null;

  return (
    <div className="mt-4 border-t border-[var(--border)] pt-3">
      <p className="text-xs font-medium text-[var(--muted)]">Scheduled retests</p>

      {outstanding.length ? (
        <ul className="mt-2 space-y-2">
          {outstanding.map((retest) => {
            const overdue = retest.scheduledDate < today;
            return (
              <li
                key={retest.sessionId}
                className="rounded-md border border-[var(--accent)]/35 bg-[var(--accent-muted)] px-3 py-2"
              >
                <form
                  action={recordCheckResultAction}
                  className="flex flex-wrap items-center gap-2 text-xs"
                >
                  <input type="hidden" name="checkId" value={checkId} />
                  <input type="hidden" name="goalId" value={goalId} />
                  <input type="hidden" name="returnTo" value={returnTo} />
                  <input
                    type="hidden"
                    name="planSessionId"
                    value={retest.sessionId}
                  />
                  <input
                    type="hidden"
                    name="measuredOn"
                    value={retest.scheduledDate}
                  />
                  <span
                    className={
                      overdue
                        ? "w-24 shrink-0 text-amber-400"
                        : "w-24 shrink-0 text-[var(--muted)]"
                    }
                  >
                    {retest.scheduledDate}
                  </span>
                  <span className="text-[var(--muted)]">
                    {overdue ? "overdue" : "upcoming"}
                    {" · "}
                    <Link
                      href={`/plans/${retest.planId}`}
                      className="text-action"
                    >
                      {retest.planName}
                    </Link>
                  </span>
                  <input
                    required
                    type="number"
                    step="any"
                    name="value"
                    placeholder={unit ?? "result"}
                    className="w-24 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1"
                  />
                  <button type="submit" className="btn btn-primary btn-sm">
                    Record this retest
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
      ) : null}

      {done.length ? (
        <ul className="mt-2 space-y-1 text-xs text-[var(--muted)]">
          {done.map((retest) => (
            <li key={retest.sessionId}>
              {retest.scheduledDate} · done
              {retest.resultValue != null
                ? ` (${formatValue(retest.resultValue, unit)}${
                    retest.resultMeasuredOn &&
                    retest.resultMeasuredOn !== retest.scheduledDate
                      ? ` on ${retest.resultMeasuredOn}`
                      : ""
                  })`
                : ""}
            </li>
          ))}
        </ul>
      ) : null}

      {planId ? (
        <form
          action={scheduleRetestsAction}
          className="mt-2 flex flex-wrap items-end gap-2 text-xs"
        >
          <input type="hidden" name="checkId" value={checkId} />
          <input type="hidden" name="goalId" value={goalId} />
          <input type="hidden" name="planId" value={planId} />
          <input type="hidden" name="returnTo" value={returnTo} />
          <label>
            <span className="text-[var(--muted)]">First retest</span>
            <input
              required
              type="date"
              name="firstDate"
              defaultValue={today}
              className="mt-1 block rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1"
            />
          </label>
          <label>
            <span className="text-[var(--muted)]">Repeat every</span>
            <select
              name="everyWeeks"
              defaultValue=""
              className="mt-1 block rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1"
            >
              <option value="">once only</option>
              <option value="1">1 week</option>
              <option value="2">2 weeks</option>
              <option value="3">3 weeks</option>
              <option value="4">4 weeks</option>
              <option value="6">6 weeks</option>
            </select>
          </label>
          <label>
            <span className="text-[var(--muted)]">Until</span>
            <input
              type="date"
              name="until"
              defaultValue={goalEndDate ?? ""}
              className="mt-1 block rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1"
            />
          </label>
          <button type="submit" className="btn btn-primary btn-sm">
            Schedule
          </button>
        </form>
      ) : retests.length ? (
        <p className="mt-2 text-xs text-[var(--muted)]">
          Retests are scheduled from the plan that owns them.{" "}
          <Link href={`/plans/${retests[0].planId}/build`} className="text-action">
            Open plan build
          </Link>
        </p>
      ) : null}
    </div>
  );
}
