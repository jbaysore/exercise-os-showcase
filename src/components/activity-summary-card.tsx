import Link from "next/link";
import {
  formatActivityDistance,
  formatActivityDuration,
  type ActivitySummary,
} from "@/lib/activity-history";
import type { BuiltInWorkoutType, WorkoutType } from "@/lib/db/schema";

const TYPE_STYLES: Record<BuiltInWorkoutType, string> = {
  strength: "border-violet-400/40 bg-violet-400/10 text-violet-200",
  run: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  cycle: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  walk: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  swim: "border-cyan-400/40 bg-cyan-400/10 text-cyan-200",
  calisthenics: "border-fuchsia-400/40 bg-fuchsia-400/10 text-fuchsia-200",
  golf: "border-lime-400/40 bg-lime-400/10 text-lime-200",
  circuit: "border-orange-400/40 bg-orange-400/10 text-orange-200",
  mobility: "border-teal-400/40 bg-teal-400/10 text-teal-200",
  other: "border-slate-400/40 bg-slate-400/10 text-slate-200",
};

export function activityTypeStyle(type: WorkoutType) {
  return type.startsWith("custom:")
    ? "border-[var(--accent)]/40 bg-[var(--accent-muted)] text-[var(--foreground)]"
    : TYPE_STYLES[type as BuiltInWorkoutType];
}

function displayDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function ActivitySummaryCard({
  activity,
  href,
  detailed = false,
}: {
  activity: ActivitySummary;
  href: string;
  detailed?: boolean;
}) {
  const duration = formatActivityDuration(activity.durationSeconds);
  const distance = formatActivityDistance(activity);
  const title =
    activity.title &&
    activity.title.toLocaleLowerCase() !== activity.typeLabel.toLocaleLowerCase()
      ? activity.title
      : null;
  const metrics = [
    duration,
    distance,
    activity.location,
    activity.source !== "manual" ? activity.source : null,
    activity.planSessionId ? "planned" : null,
  ].filter(Boolean);

  return (
    <Link
      href={href}
      className="block rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--accent)]/60 hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded border px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.12em] ${activityTypeStyle(activity.type)}`}
            >
              {activity.typeLabel}
            </span>
            {title ? <h2 className="font-medium">{title}</h2> : null}
          </div>
          <p className="mt-2 font-mono text-xs text-[var(--muted)]">
            {displayDateTime(activity.startedAt)}
          </p>
        </div>
        <span className="text-xs font-medium text-[var(--accent)]">View activity</span>
      </div>

      {metrics.length ? (
        <p className="mt-3 text-sm text-[var(--foreground)]">
          {metrics.join(" · ")}
        </p>
      ) : null}

      {activity.exerciseNames.length ? (
        <p className="mt-2 text-sm text-[var(--muted)]">
          Exercises: {activity.exerciseNames.join(", ")}
        </p>
      ) : null}

      {detailed && activity.equipmentNames.length + (activity.shoeName ? 1 : 0) > 0 ? (
        <p className="mt-2 text-sm text-[var(--muted)]">
          Equipment: {[...activity.equipmentNames, activity.shoeName]
            .filter(Boolean)
            .join(", ")}
        </p>
      ) : null}

      {detailed && activity.notes ? (
        <p className="mt-3 whitespace-pre-wrap text-sm text-[var(--muted)]">
          {activity.notes}
        </p>
      ) : null}
    </Link>
  );
}
