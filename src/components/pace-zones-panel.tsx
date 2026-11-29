import { updatePaceZonesAction } from "@/lib/actions";
import {
  formatPaceBand,
  paceZoneKeys,
  paceZoneLabels,
  paceZonesFromGoalFields,
  type PaceZones,
} from "@/lib/pace-zones";

const inputClass =
  "mt-1 w-full rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-sm";

/**
 * The zones a plan's "@ MP" / "LT" / "5K" resolve against. Derived from the
 * race goal's target time; any zone can be pinned to your own number.
 */
export function PaceZonesPanel({
  planId,
  goalId,
  goalFields,
  zones,
}: {
  planId: number;
  goalId: number;
  goalFields: Record<string, unknown>;
  zones: PaceZones;
}) {
  const derived = paceZonesFromGoalFields({ ...goalFields, paceZones: undefined });
  const overrides =
    goalFields.paceZones && typeof goalFields.paceZones === "object"
      ? (goalFields.paceZones as Record<string, string>)
      : {};
  const targetTime =
    typeof goalFields.targetTime === "string" ? goalFields.targetTime : null;
  const mp = zones.mp ? formatPaceBand(zones.mp) : null;

  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-action">
        Paces{mp ? ` · MP ${mp}` : " · set a target time on the goal"}
      </summary>
      <form action={updatePaceZonesAction} className="mt-3 space-y-3">
        <input type="hidden" name="planId" value={planId} />
        <input type="hidden" name="goalId" value={goalId} />
        <p className="text-[var(--muted)]">
          {targetTime
            ? `Derived from the goal's ${targetTime} target. Override any zone with 8:00 or a 9:00-9:45 band.`
            : "No target time on the goal, so zones only resolve where you set them here."}
        </p>
        <div className="field-grid">
          {paceZoneKeys.map((key) => (
            <label key={key} className="block text-xs">
              <span className="text-[var(--muted)]">
                {paceZoneLabels[key]}
                {derived[key] ? ` · ${formatPaceBand(derived[key]!)}` : ""}
              </span>
              <input
                name={`zone_${key}`}
                defaultValue={overrides[key] ?? ""}
                placeholder={derived[key] ? "derived" : "—"}
                className={inputClass}
              />
            </label>
          ))}
        </div>
        <button type="submit" className="btn btn-ghost btn-sm">
          Save paces
        </button>
      </form>
    </details>
  );
}
