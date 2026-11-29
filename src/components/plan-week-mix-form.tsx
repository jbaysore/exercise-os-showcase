"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { applyWeekMixAction } from "@/lib/actions";
import { ShorthandInput } from "@/components/shorthand-input";
import type { PaceZones } from "@/lib/pace-zones";

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2";

export function PlanWeekMixForm({
  planId,
  blockWeekCount,
  anchorDate,
  defaultActivityType,
  paceZones = null,
  embedded = false,
}: {
  planId: number;
  blockWeekCount: number;
  anchorDate: string;
  defaultActivityType: string;
  paceZones?: PaceZones | null;
  embedded?: boolean;
}) {
  const router = useRouter();
  const [target, setTarget] = useState<"all" | "range">("all");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  return (
    <details
      className={embedded ? "space-y-3" : "panel p-5"}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary
        className={`cursor-pointer ${embedded ? "week-heading text-lg" : "text-sm font-medium"}`}
      >
        Fill weeks
      </summary>
      {open ? (
        <>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Stamp unplaced types and notes onto other weeks. Pin weekdays in the
        grid. Empty weeks only, unless you replace.
      </p>
      <form
        className="mt-4 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setError(null);
          const fd = new FormData(event.currentTarget);
          fd.set("planId", String(planId));
          fd.set("anchorDate", anchorDate);
          startTransition(async () => {
            try {
              await applyWeekMixAction(fd);
              router.refresh();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Could not apply mix");
            }
          });
        }}
      >
        <ShorthandInput
          name="mixShorthand"
          label="Sessions for each week · one per line · start with Sat: to pin a weekday"
          multiline
          required
          placeholder={[
            "Easy 8",
            "LT 8 w/ 4 @ LT",
            "Rest",
            "ML 11",
            "Rec 5 + 6x100 strides",
            "Sat: Long 16",
          ].join("\n")}
          fallbackType={defaultActivityType}
          zones={paceZones}
        />

        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="text-sm text-[var(--muted)]">Apply to</legend>
          <label className="block text-sm sm:col-span-2">
            <select
              name="mixTarget"
              value={target}
              onChange={(e) =>
                setTarget(e.target.value as "all" | "range")
              }
              className={inputClass}
            >
              <option value="all">All empty weeks</option>
              <option value="range">Week range</option>
            </select>
          </label>
          {target === "range" ? (
            <>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">From week</span>
                <input
                  type="number"
                  name="mixFrom"
                  min={1}
                  max={blockWeekCount}
                  defaultValue={1}
                  className={inputClass}
                />
              </label>
              <label className="block text-sm">
                <span className="text-[var(--muted)]">To week</span>
                <input
                  type="number"
                  name="mixTo"
                  min={1}
                  max={blockWeekCount}
                  defaultValue={Math.max(1, blockWeekCount - 1)}
                  className={inputClass}
                />
              </label>
            </>
          ) : null}
        </fieldset>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="replace" value="1" />
          <span>Replace training already on those weeks</span>
        </label>
        <label className="block text-sm">
          <span className="text-[var(--muted)]">
            Also save as template · optional
          </span>
          <input
            name="saveAsTemplate"
            placeholder="Marathon base week"
            className={inputClass}
          />
        </label>

        {error ? (
          <p className="text-sm text-[var(--danger, #f87171)]">{error}</p>
        ) : null}

        <button type="submit" className="btn btn-primary" disabled={pending}>
          {pending ? "Applying…" : "Stamp mix onto weeks"}
        </button>
      </form>
        </>
      ) : null}
    </details>
  );
}
