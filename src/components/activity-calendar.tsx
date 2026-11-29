import Link from "next/link";
import { activityTypeStyle } from "@/components/activity-summary-card";
import {
  formatActivityDuration,
  type ActivitySummary,
} from "@/lib/activity-history";

export type ActivityCalendarPeriod = "week" | "month" | "year";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function parseDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isoDate(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function addDays(date: Date, amount: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

function addMonths(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1, 12);
}

function addYears(date: Date, amount: number) {
  return new Date(date.getFullYear() + amount, date.getMonth(), 1, 12);
}

function mondayOf(date: Date) {
  const day = (date.getDay() + 6) % 7;
  return addDays(date, -day);
}

function monthCells(year: number, month: number) {
  const first = new Date(year, month, 1, 12);
  const leading = (first.getDay() + 6) % 7;
  const total = new Date(year, month + 1, 0).getDate();
  const cells: Array<string | null> = Array.from({ length: leading }, () => null);
  for (let day = 1; day <= total; day += 1) {
    cells.push(isoDate(new Date(year, month, day, 12)));
  }
  while (cells.length % 7) cells.push(null);
  return cells;
}

function groupByDate(activities: ActivitySummary[]) {
  const grouped = new Map<string, ActivitySummary[]>();
  for (const activity of activities) {
    const day = grouped.get(activity.date) ?? [];
    day.push(activity);
    grouped.set(activity.date, day);
  }
  return grouped;
}

function dayDuration(activities: ActivitySummary[]) {
  const seconds = activities.reduce(
    (sum, activity) => sum + (activity.durationSeconds ?? 0),
    0,
  );
  return seconds ? formatActivityDuration(seconds) : null;
}

function displayDay(date: string, options?: Intl.DateTimeFormatOptions) {
  const parsed = parseDate(date);
  return parsed?.toLocaleDateString(
    undefined,
    options ?? { weekday: "short", month: "short", day: "numeric" },
  );
}

export function ActivityCalendar({
  activities,
  period,
  anchor,
  queryEntries,
}: {
  activities: ActivitySummary[];
  period: ActivityCalendarPeriod;
  anchor: string;
  queryEntries: Array<[string, string]>;
}) {
  const today = isoDate(new Date());
  const anchorDate = parseDate(anchor) ?? parseDate(today)!;
  const byDate = groupByDate(activities);

  function href(overrides: Record<string, string | null>) {
    const params = new URLSearchParams(queryEntries);
    for (const [key, value] of Object.entries(overrides)) {
      if (value == null) params.delete(key);
      else params.set(key, value);
    }
    params.delete("page");
    return `/workouts?${params.toString()}`;
  }

  const currentHref = href({ view: "calendar", period, anchor: isoDate(anchorDate) });
  const dayHref = (date: string) =>
    `/workouts/day/${date}?returnTo=${encodeURIComponent(currentHref)}`;
  const detailHref = (id: number) =>
    `/workouts/${id}?returnTo=${encodeURIComponent(currentHref)}`;
  const previous =
    period === "week"
      ? addDays(anchorDate, -7)
      : period === "month"
        ? addMonths(anchorDate, -1)
        : addYears(anchorDate, -1);
  const next =
    period === "week"
      ? addDays(anchorDate, 7)
      : period === "month"
        ? addMonths(anchorDate, 1)
        : addYears(anchorDate, 1);
  const weekStart = mondayOf(anchorDate);
  const weekEnd = addDays(weekStart, 6);
  const title =
    period === "week"
      ? `${displayDay(isoDate(weekStart), { month: "short", day: "numeric" })} – ${displayDay(isoDate(weekEnd), { month: "short", day: "numeric", year: "numeric" })}`
      : period === "month"
        ? anchorDate.toLocaleDateString(undefined, { month: "long", year: "numeric" })
        : String(anchorDate.getFullYear());

  return (
    <section className="@container space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-md border border-[var(--border)] p-1 text-sm">
          {(["week", "month", "year"] as const).map((value) => (
            <Link
              key={value}
              href={href({ period: value })}
              className={`rounded px-3 py-1.5 capitalize ${
                period === value
                  ? "bg-[var(--accent-muted)] text-[var(--foreground)]"
                  : "text-[var(--muted)] hover:text-[var(--foreground)]"
              }`}
            >
              {value}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={href({ anchor: isoDate(previous) })}
            className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm"
            aria-label={`Previous ${period}`}
          >
            ←
          </Link>
          <Link
            href={href({ anchor: today })}
            className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm"
          >
            Today
          </Link>
          <Link
            href={href({ anchor: isoDate(next) })}
            className="rounded-md border border-[var(--border)] px-3 py-1.5 text-sm"
            aria-label={`Next ${period}`}
          >
            →
          </Link>
        </div>
      </div>

      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>

      {period === "week" ? (
        <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
          <div className="grid min-w-[840px] grid-cols-7 divide-x divide-[var(--border)]">
            {Array.from({ length: 7 }, (_, index) => {
              const date = isoDate(addDays(weekStart, index));
              const day = byDate.get(date) ?? [];
              return (
                <section key={date} className={date === today ? "bg-[var(--accent-muted)]" : ""}>
                  <Link href={dayHref(date)} className="block border-b border-[var(--border)] p-3 hover:bg-[var(--surface-hover)]">
                    <span className="block text-xs uppercase tracking-[0.12em] text-[var(--muted)]">
                      {WEEKDAYS[index]}
                    </span>
                    <span className="mt-1 block text-lg font-semibold">{Number(date.slice(8))}</span>
                    <span className="text-xs text-[var(--muted)]">
                      {day.length} {day.length === 1 ? "activity" : "activities"}
                    </span>
                  </Link>
                  <div className="space-y-2 p-2">
                    {day.map((activity) => (
                      <Link
                        key={activity.id}
                        href={detailHref(activity.id)}
                        className="block rounded border border-[var(--border)] p-2 hover:bg-[var(--surface-hover)]"
                      >
                        <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${activityTypeStyle(activity.type)}`}>
                          {activity.typeLabel}
                        </span>
                        {activity.title ? (
                          <span className="mt-1 block truncate text-xs">{activity.title}</span>
                        ) : null}
                        {activity.durationSeconds ? (
                          <span className="mt-1 block text-[10px] text-[var(--muted)]">
                            {formatActivityDuration(activity.durationSeconds)}
                          </span>
                        ) : null}
                      </Link>
                    ))}
                    {day.length === 0 ? (
                      <p className="py-4 text-center text-xs text-[var(--muted)]">No activity</p>
                    ) : null}
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      ) : null}

      {period === "month" ? (
        <div className="overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface)]">
          <div className="grid min-w-[720px] grid-cols-7 border-b border-[var(--border)]">
            {WEEKDAYS.map((weekday) => (
              <div key={weekday} className="p-2 text-center text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">
                {weekday}
              </div>
            ))}
          </div>
          <div className="grid min-w-[720px] grid-cols-7">
            {monthCells(anchorDate.getFullYear(), anchorDate.getMonth()).map((date, index) => {
              if (!date) {
                return <div key={`empty-${index}`} className="min-h-28 border-b border-r border-[var(--border)] bg-[var(--background)]/30" />;
              }
              const day = byDate.get(date) ?? [];
              const duration = dayDuration(day);
              return (
                <div key={date} className={`min-h-28 border-b border-r border-[var(--border)] p-1.5 ${date === today ? "bg-[var(--accent-muted)]" : ""}`}>
                  <Link href={dayHref(date)} className="flex items-center justify-between rounded px-1 text-xs hover:bg-[var(--surface-hover)]">
                    <span className={date === today ? "font-semibold text-[var(--accent)]" : "text-[var(--muted)]"}>
                      {Number(date.slice(8))}
                    </span>
                    {day.length ? (
                      <span className="text-[10px] text-[var(--muted)]">
                        {day.length}{duration ? ` · ${duration}` : ""}
                      </span>
                    ) : null}
                  </Link>
                  <ul className="mt-1 space-y-1">
                    {day.slice(0, 4).map((activity) => (
                      <li key={activity.id}>
                        <Link href={detailHref(activity.id)} className={`block truncate rounded border px-1 py-0.5 text-[10px] hover:brightness-125 ${activityTypeStyle(activity.type)}`} title={activity.title ?? activity.typeLabel}>
                          {activity.typeLabel}{activity.title ? ` · ${activity.title}` : ""}
                        </Link>
                      </li>
                    ))}
                    {day.length > 4 ? (
                      <li><Link href={dayHref(date)} className="px-1 text-[10px] text-[var(--accent)]">+{day.length - 4} more</Link></li>
                    ) : null}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {period === "year" ? (
        // Container queries rather than viewport ones: how many months fit
        // depends on the content column, which the width setting can widen or
        // narrow at any screen size. Thresholds keep a day cell around 26px —
        // all 12 months on two rows needs roughly 90rem of column.
        <div className="grid gap-4 @md:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4 @min-[90rem]:grid-cols-6">
          {Array.from({ length: 12 }, (_, month) => (
            <section key={month} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3">
              <Link href={href({ period: "month", anchor: isoDate(new Date(anchorDate.getFullYear(), month, 1, 12)) })} className="font-medium hover:text-[var(--accent)]">
                {new Date(anchorDate.getFullYear(), month, 1, 12).toLocaleDateString(undefined, { month: "long" })}
              </Link>
              <div className="mt-3 grid grid-cols-7 gap-1">
                {WEEKDAYS.map((weekday) => (
                  <span key={weekday} className="text-center text-[9px] text-[var(--muted)]">{weekday.slice(0, 1)}</span>
                ))}
                {monthCells(anchorDate.getFullYear(), month).map((date, index) => {
                  if (!date) return <span key={`empty-${month}-${index}`} />;
                  const count = (byDate.get(date) ?? []).length;
                  const intensity = Math.min(72, 14 + count * 16);
                  return (
                    <Link
                      key={date}
                      href={dayHref(date)}
                      title={`${displayDay(date)} · ${count} ${count === 1 ? "activity" : "activities"}`}
                      className={`flex aspect-square items-center justify-center rounded text-[10px] hover:outline hover:outline-1 hover:outline-[var(--accent)] ${date === today ? "font-bold text-[var(--accent)]" : count ? "text-[var(--foreground)]" : "text-[var(--muted)]"}`}
                      style={count ? { backgroundColor: `color-mix(in srgb, var(--accent) ${intensity}%, transparent)` } : undefined}
                    >
                      {Number(date.slice(8))}
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : null}
    </section>
  );
}
