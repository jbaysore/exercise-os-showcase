import { addUnplacedPlanSessionAction } from "@/lib/actions";
import { addDays } from "@/lib/daily-window";
import type { PaceZones } from "@/lib/pace-zones";
import { ShorthandInput } from "@/components/shorthand-input";
import { RunSessionBuilder } from "@/components/run-session-builder";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Add several sessions to the week at once; one day goes faster from its cell. */
export function PlanWeekAddSlotForm({
  planId,
  weekStart,
  defaultActivityType,
  paceZones = null,
}: {
  planId: number;
  weekStart: string;
  defaultActivityType: string;
  paceZones?: PaceZones | null;
}) {
  return (
    <div className="space-y-3">
    <RunSessionBuilder planId={planId} weekStart={weekStart} zones={paceZones} />
    <form
      id="add-slot"
      action={addUnplacedPlanSessionAction}
      className="flex flex-wrap items-end gap-2"
    >
      <input type="hidden" name="planId" value={planId} />
      <input type="hidden" name="weekStart" value={weekStart} />
      <ShorthandInput
        name="shorthand"
        label="Add sessions · split several with ;"
        required
        placeholder="8 easy · 10 w/ 6 @ MP · WU 2, 6x800 @ 5K w/ 400 jog, CD 2 · XT 40 · Rest"
        fallbackType={defaultActivityType}
        zones={paceZones}
        className="min-w-[20rem] flex-1"
      />
      <label className="text-xs">
        <span className="text-[var(--muted)]">×</span>
        <input
          type="number"
          name="copies"
          min={1}
          max={7}
          defaultValue={1}
          aria-label="Copies"
          className="ml-1 w-14 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-sm"
        />
      </label>
      <fieldset className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <legend className="sr-only">Day</legend>
        <span className="text-[var(--muted)]">Day</span>
        <label className="inline-flex items-center gap-1">
          <input type="radio" name="scheduledDate" value="" defaultChecked />
          Unplaced
        </label>
        {DAY_LABELS.map((label, index) => {
          const date = addDays(weekStart, index);
          return (
            <label key={date} className="inline-flex items-center gap-1">
              <input type="radio" name="scheduledDate" value={date} />
              {label}
            </label>
          );
        })}
      </fieldset>
      <button type="submit" className="btn btn-ghost btn-sm">
        Add
      </button>
    </form>
    </div>
  );
}
