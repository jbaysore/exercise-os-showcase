"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { outlinePlanBlockAction } from "@/lib/actions";
import { blockWeeks, MAX_BLOCK_WEEKS } from "@/lib/plan-block";

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2";

export function PlanOutlineForm({
  planId,
  goalEndDate,
  blockEndDate,
  blockWeekCount,
  embedded = false,
  hasRaceSession = false,
}: {
  planId: number;
  goalEndDate: string | null;
  blockEndDate: string | null;
  blockWeekCount: number | null;
  embedded?: boolean;
  hasRaceSession?: boolean;
}) {
  const showRaceCheckbox = !hasRaceSession;
  const router = useRouter();
  const previewId = useId();
  const [anchorDate, setAnchorDate] = useState(blockEndDate ?? goalEndDate ?? "");
  const [weekCount, setWeekCount] = useState(String(blockWeekCount ?? 18));
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  let preview = "";
  if (anchorDate && Number.isInteger(Number(weekCount))) {
    try {
      const weeks = blockWeeks(anchorDate, Number(weekCount));
      preview = `${weeks.length} weeks · ${weeks[0].weekStart} → ${weeks.at(-1)!.weekEnd}`;
    } catch {
      // Incomplete inputs have no date-range preview yet.
    }
  }

  return (
    <section className={embedded ? "space-y-3" : "panel p-5"}>
      <h2 className={embedded ? "week-heading text-lg" : "text-sm font-medium"}>
        Outline the block
      </h2>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Count Monday–Sunday weeks backward from the end date. Past weeks are
        allowed. The block can finish before the goal does.
        {blockWeekCount
          ? ` This plan is ${blockWeekCount} weeks.`
          : ""}
      </p>
      <form
        className="mt-4 space-y-3"
        onChange={() => { setError(null); setSaved(false); }}
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData(event.currentTarget);
          setError(null);
          setSaved(false);
          startTransition(async () => {
            try {
              const result = await outlinePlanBlockAction(formData);
              if (result.error) {
                setError(result.error);
                return;
              }
              setSaved(true);
              router.refresh();
            } catch {
              setError("Could not reach the server. Reload to check whether the outline saved, then try again.");
            }
          });
        }}
      >
        <input type="hidden" name="planId" value={planId} />
        <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Block end date</span>
            <input
              required
              type="date"
              name="anchorDate"
              value={anchorDate}
              onChange={(event) => setAnchorDate(event.target.value)}
              aria-describedby={previewId}
              className={inputClass}
            />
          </label>
          <label className="block text-sm">
            <span className="text-[var(--muted)]">Weeks</span>
            <input
              required
              type="number"
              name="weekCount"
              min={1}
              max={MAX_BLOCK_WEEKS}
              step={1}
              value={weekCount}
              onChange={(event) => setWeekCount(event.target.value)}
              aria-describedby={previewId}
              className={inputClass}
            />
          </label>
          <p id={previewId} aria-live="polite" className="text-sm text-[var(--muted)] sm:col-span-2">
            {preview || "Choose an end date and week count to preview the block."}
          </p>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input
              type="checkbox"
              name="setGoalEndDate"
              value="1"
            />
            <span>
              Also change the goal end date · optional
            </span>
          </label>
          {goalEndDate && anchorDate !== goalEndDate ? (
            <p className="text-sm text-[var(--muted)] sm:col-span-2">
              The goal stays on {goalEndDate} unless you select the checkbox above.
            </p>
          ) : null}
          {showRaceCheckbox ? (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                name="addRaceSession"
                value="1"
              />
              <span>Add a Race session on the block end date</span>
            </label>
          ) : null}
        </fieldset>
        {error ? <p role="alert" className="text-sm text-[var(--danger)]">{error}</p> : null}
        {saved ? <p role="status" className="text-sm text-[var(--muted)]">Outline saved.</p> : null}
        <div>
          <button type="submit" disabled={pending} className="btn btn-primary">
            {pending ? "Saving…" : blockWeekCount ? "Update outline" : "Create outline"}
          </button>
        </div>
      </form>
    </section>
  );
}
