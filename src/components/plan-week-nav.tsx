"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { earlierWeek, laterWeek } from "@/lib/plan-block";

/** Prev/next plus a week jumper. Arrows walk calendar order (earlier → later). */
export function PlanWeekNav({
  buildPath,
  weekNumber,
  weekCount,
  range,
  isAnchorWeek,
  isCurrent,
  outlined,
}: {
  buildPath: string;
  weekNumber: number;
  weekCount: number;
  range: string;
  isAnchorWeek: boolean;
  isCurrent: boolean;
  outlined: boolean;
}) {
  const router = useRouter();
  const href = (n: number) => `${buildPath}?week=${n}`;
  const prev = earlierWeek(weekNumber);
  const next = laterWeek(weekNumber, weekCount);

  return (
    <nav
      className="flex flex-wrap items-end justify-between gap-3"
      aria-label="Week"
    >
      <div className="flex items-center gap-2">
        {prev ? (
          <Link href={href(prev)} className="btn btn-ghost btn-sm">
            ←
          </Link>
        ) : (
          <span className="btn btn-ghost btn-sm pointer-events-none opacity-40">
            ←
          </span>
        )}
        <div>
          <p className="week-kicker">
            Week {weekNumber} of {weekCount}
            {isAnchorWeek ? " · final week" : ""}
            {isCurrent ? " · this week" : ""}
          </p>
          <p className="week-heading">{range}</p>
        </div>
        {next ? (
          <Link href={href(next)} className="btn btn-ghost btn-sm">
            →
          </Link>
        ) : (
          <span className="btn btn-ghost btn-sm pointer-events-none opacity-40">
            →
          </span>
        )}
      </div>
      <label className="text-xs text-[var(--muted)]">
        Jump
        <select
          name="week"
          value={String(weekNumber)}
          aria-label="Jump to week"
          onChange={(event) => {
            router.push(href(Number(event.target.value)));
          }}
          className="ml-2 rounded-md border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-sm text-[var(--foreground)]"
        >
          {Array.from({ length: weekCount }, (_, index) => {
            const n = index + 1;
            return (
              <option key={n} value={n}>
                Week {n}
                {outlined && n === weekCount ? " · end" : ""}
              </option>
            );
          })}
        </select>
      </label>
    </nav>
  );
}
