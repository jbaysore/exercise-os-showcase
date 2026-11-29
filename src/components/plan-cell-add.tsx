"use client";

import { useState } from "react";
import { addUnplacedPlanSessionAction } from "@/lib/actions";
import { ShorthandInput } from "@/components/shorthand-input";
import { RunSessionBuilder } from "@/components/run-session-builder";
import type { PaceZones } from "@/lib/pace-zones";

/** "+ Add" inside a day cell: type shorthand, Enter, and it lands on that day. */
export function PlanCellAdd({
  planId,
  weekStart,
  scheduledDate,
  fallbackType,
  zones = null,
}: {
  planId: number;
  weekStart: string;
  /** Blank adds to the week's Anytime pool. */
  scheduledDate: string;
  fallbackType: string;
  zones?: PaceZones | null;
}) {
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2 block text-xs text-[var(--muted)] hover:text-[var(--accent)]"
      >
        + Add
      </button>
    );
  }

  return (
    <div>
    <form
      action={async (formData) => {
        await addUnplacedPlanSessionAction(formData);
        setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
      className="mt-2 space-y-1"
    >
      <input type="hidden" name="planId" value={planId} />
      <input type="hidden" name="weekStart" value={weekStart} />
      <input type="hidden" name="scheduledDate" value={scheduledDate} />
      <ShorthandInput
        name="shorthand"
        required
        autoFocus
        placeholder="8 easy"
        fallbackType={fallbackType}
        zones={zones}
      />
      <div className="flex gap-1 text-[0.7rem]">
        <button type="submit" className="btn btn-primary btn-sm">
          Add
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="btn btn-ghost btn-sm"
        >
          Cancel
        </button>
      </div>
    </form>
    <RunSessionBuilder planId={planId} weekStart={weekStart} scheduledDate={scheduledDate} zones={zones}
      label="Use guided form" className="mt-1 text-xs text-[var(--accent)] hover:underline" />
    </div>
  );
}
