import Link from "next/link";
import { activityTypeStyle } from "@/components/activity-summary-card";
import { formatActivityDistance, formatActivityDuration } from "@/lib/activity-history";
import { calendarCells, calendarHref, shiftCalendarAnchor, type CalendarEntry, type CalendarPeriod, type CalendarRange } from "@/lib/calendar";
import { withActivityReturnTo } from "@/lib/activity-return";
import type { WorkoutType } from "@/lib/db/schema";
import { withBasePath } from "@/lib/base-path";
import { confirmPlanMatchAction, confirmPlanMatchesAction, dismissPlanMatchAction } from "@/lib/actions";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function dateLabel(date: string, options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, options);
}

const STATUS_STYLE: Record<CalendarEntry["status"], { card: string; label: string; text: string }> = {
  Completed: { card: "border-[var(--border)] border-l-[3px] border-l-[var(--accent)] bg-[var(--surface-raised)]", label: "✓ Done", text: "font-medium text-[var(--accent)]" },
  "Match?": { card: "border-dashed border-sky-400/60 bg-sky-400/5", label: "Match?", text: "font-medium text-sky-300" },
  Planned: { card: "border-dashed border-[var(--border-strong)] bg-transparent", label: "Planned", text: "text-[var(--muted)]" },
  Missed: { card: "border-dashed border-[var(--border)] bg-transparent opacity-60", label: "Missed", text: "text-[var(--danger)]" },
  "Completed elsewhere": { card: "border-[var(--border)] bg-transparent opacity-70", label: "Done another day", text: "text-[var(--muted)]" },
  Rest: { card: "border-[var(--border)] bg-transparent opacity-70", label: "Rest", text: "text-[var(--muted)]" },
};

function MatchActions({ entry }: { entry: CalendarEntry }) {
  const suggestion = entry.suggestion;
  if (!suggestion) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] px-4 py-3 text-xs">
      <span className="text-[var(--muted)]">Did this complete “{suggestion.sessionTitle}”?</span>
      <form action={confirmPlanMatchAction} className="flex items-center gap-2">
        <input type="hidden" name="workoutId" value={suggestion.workoutId} />
        <input type="hidden" name="sessionId" value={suggestion.sessionId} />
        {suggestion.kind === "same_week" ? (
          <label className="inline-flex items-center gap-1 text-[var(--muted)]">
            <input type="checkbox" name="pinToDay" value="1" defaultChecked /> pin to this day
          </label>
        ) : null}
        <button type="submit" className="btn btn-primary btn-sm">Link</button>
      </form>
      <form action={dismissPlanMatchAction}>
        <input type="hidden" name="workoutId" value={suggestion.workoutId} />
        <input type="hidden" name="sessionId" value={suggestion.sessionId} />
        <button type="submit" className="btn btn-ghost btn-sm">Not this</button>
      </form>
    </div>
  );
}

function CalendarItem({ entry, returnTo, detailed = false }: { entry: CalendarEntry; returnTo: string; detailed?: boolean }) {
  const style = STATUS_STYLE[entry.status];
  const done = entry.status === "Completed" || entry.status === "Match?";
  const typeStyle = done
    ? activityTypeStyle(entry.activityType as WorkoutType) ?? "border-[var(--border)] bg-[var(--background)] text-[var(--muted)]"
    : "border-[var(--border-strong)] bg-transparent text-[var(--muted)]";
  const actual = entry.activity
    ? [formatActivityDistance(entry.activity), formatActivityDuration(entry.activity.durationSeconds)].filter(Boolean).join(" · ")
    : null;
  const metrics = entry.activity ? actual : entry.summary;
  return (
    <article className={`min-w-0 rounded-[var(--radius)] border ${style.card}`}>
      <Link
        href={withActivityReturnTo(entry.target, returnTo)}
        className={`block rounded-[var(--radius)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${detailed ? "p-4" : "p-1.5"}`}
        title={[entry.typeLabel, entry.title, style.label, metrics, entry.planned ? `Planned: ${entry.planned}` : null, entry.context].filter(Boolean).join(" · ")}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`inline-block rounded border px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${typeStyle}`}>{entry.typeLabel}</span>
          <span className={`${style.text} ${detailed ? "text-xs" : "text-[9px]"}`}>{style.label}</span>
        </div>
        <p className={`mt-1 ${done ? "font-medium" : "text-[var(--muted)]"} ${detailed ? "text-base" : "truncate text-[11px]"}`}>{entry.title}</p>
        {metrics ? <p className={`mt-1 ${done ? "" : "text-[var(--muted)]"} ${detailed ? "text-sm" : "line-clamp-2 text-[10px]"}`}>{metrics}</p> : null}
        {detailed && entry.planned ? <p className="mt-1 text-xs text-[var(--muted)]">Planned: {entry.planned}</p> : null}
        {detailed && entry.context ? <p className="mt-2 text-xs text-[var(--muted)]">{entry.context}</p> : null}
        {detailed && entry.activity?.exerciseNames.length ? <p className="mt-2 text-sm text-[var(--muted)]">{entry.activity.exerciseNames.join(" · ")}</p> : null}
        {detailed && entry.notes ? <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--muted)]">{entry.notes}</p> : null}
        {detailed ? <p className="mt-3 text-xs text-[var(--accent)]">{entry.kind === "workout" ? "View activity →" : entry.activityType === "rest" ? "View plan →" : entry.activityType === "check" ? "View progress check →" : "View planned session →"}</p> : null}
      </Link>
      {detailed && entry.planTarget ? <Link href={withActivityReturnTo(entry.planTarget, returnTo)} className="text-action mx-4 mb-3 inline-block text-xs">Planned vs actual</Link> : null}
      {detailed ? <MatchActions entry={entry} /> : null}
    </article>
  );
}

export function TrainingCalendar({ period, anchor, range, today, entries, anytime }: {
  period: CalendarPeriod;
  anchor: string;
  range: CalendarRange;
  today: string;
  entries: CalendarEntry[];
  anytime: CalendarEntry[];
}) {
  const returnTo = calendarHref(period, anchor);
  const byDate = new Map<string, CalendarEntry[]>();
  for (const entry of entries) {
    if (!entry.date) continue;
    const day = byDate.get(entry.date) ?? [];
    day.push(entry);
    byDate.set(entry.date, day);
  }
  const byWeek = new Map<string, CalendarEntry[]>();
  for (const entry of anytime) {
    const week = byWeek.get(entry.weekStart) ?? [];
    week.push(entry);
    byWeek.set(entry.weekStart, week);
  }
  const suggestions = entries.flatMap((entry) => entry.suggestion ? [entry.suggestion] : []);
  const title = period === "month"
    ? dateLabel(anchor, { month: "long", year: "numeric" })
    : period === "week"
      ? `${dateLabel(range.from)} – ${dateLabel(range.to, { month: "short", day: "numeric", year: "numeric" })}`
      : dateLabel(anchor, { weekday: "long", month: "long", day: "numeric", year: "numeric" });

  return (
    <section className="min-w-0 space-y-4" aria-label="Activity calendar">
      <div className="toolbar flex-wrap justify-between">
        <nav aria-label="Calendar views" className="segment-track">
          {(["month", "week", "day"] as const).map((value) => (
            <Link key={value} href={calendarHref(value, anchor)} className={period === value ? "segment-active capitalize" : "capitalize"} aria-current={period === value ? "page" : undefined}>{value}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-1.5">
          <Link href={calendarHref(period, shiftCalendarAnchor(period, anchor, -1))} className="btn btn-ghost btn-sm" aria-label={`Previous ${period}`}>←</Link>
          <Link href={calendarHref(period, today)} className="btn btn-ghost btn-sm">Today</Link>
          <Link href={calendarHref(period, shiftCalendarAnchor(period, anchor, 1))} className="btn btn-ghost btn-sm" aria-label={`Next ${period}`}>→</Link>
        </div>
        <form action={withBasePath("/calendar")} className="flex min-w-0 flex-wrap items-center gap-2">
          <input type="hidden" name="period" value={period} />
          <label className="text-xs text-[var(--muted)]" htmlFor="calendar-date">Go to</label>
          <input id="calendar-date" type="date" name="anchor" defaultValue={anchor} key={anchor} required className="min-w-0 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-sm" />
          <button type="submit" className="btn btn-ghost btn-sm">Go</button>
        </form>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-medium tracking-tight">{title}</h2>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
          <span><span className="mr-1 inline-block h-3 w-3 rounded-sm border border-[var(--border)] border-l-[3px] border-l-[var(--accent)] bg-[var(--surface-raised)] align-middle" /><span className="text-[var(--accent)]">✓ Done</span></span>
          <span><span className="mr-1 inline-block h-3 w-3 rounded-sm border border-dashed border-[var(--border-strong)] align-middle" />Planned</span>
          <span className="text-[var(--danger)]">Missed</span>
          <span className="text-sky-300">Match? — needs linking</span>
        </p>
      </div>

      {suggestions.length && period !== "day" ? (
        <form action={confirmPlanMatchesAction} className="flex flex-wrap items-center gap-3 rounded-[var(--radius)] border border-dashed border-sky-400/60 bg-sky-400/5 px-3 py-2 text-sm">
          {suggestions.map((item) => <input key={item.workoutId} type="hidden" name="pair" value={`${item.workoutId}:${item.sessionId}`} />)}
          <span>
            {suggestions.length === 1 ? "1 logged workout looks like" : `${suggestions.length} logged workouts look like`} planned sessions this {period}.
            <span className="text-[var(--muted)]"> Review each in Day view, or link them all.</span>
          </span>
          <button type="submit" className="btn btn-primary btn-sm">Link {suggestions.length === 1 ? "match" : `all ${suggestions.length}`}</button>
        </form>
      ) : null}

      {period === "day" ? (
        <div className="space-y-3">
          {entries.map((entry) => <CalendarItem key={entry.key} entry={entry} returnTo={returnTo} detailed />)}
          {!entries.length ? <div className="panel border-dashed p-8 text-center text-sm text-[var(--muted)]">No dated activities on this day.</div> : null}
        </div>
      ) : (
        <div className="max-w-full overflow-x-auto rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]" role="region" aria-label={`${period === "month" ? "Month" : "Week"} calendar grid`} tabIndex={0}>
          <div className={period === "week" ? "min-w-[980px]" : "min-w-[760px]"}>
            <div className="grid grid-cols-7 border-b border-[var(--border)]">
              {WEEKDAYS.map((day) => <div key={day} className="p-2 text-center text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">{day}</div>)}
            </div>
            <div className="grid grid-cols-7">
              {calendarCells(range, period).map((date, index) => {
                if (!date) return <div key={`empty-${index}`} className="min-h-24 border-b border-r border-[var(--border)] bg-[var(--background)]/50" />;
                const day = byDate.get(date) ?? [];
                const visible = period === "month" ? day.slice(0, 3) : day;
                const dayHref = calendarHref("day", date);
                return (
                  <section key={date} aria-label={dateLabel(date, { weekday: "long", month: "long", day: "numeric" })} className={`min-w-0 border-b border-r border-[var(--border)] p-1.5 ${period === "week" ? "min-h-64" : "min-h-24"} ${date === today ? "bg-[var(--accent-muted)]" : ""}`}>
                    <Link href={dayHref} aria-label={`Open ${dateLabel(date, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}`} aria-current={date === today ? "date" : undefined} className={`mb-2 flex items-center justify-between rounded px-1 py-0.5 text-xs hover:bg-[var(--surface-hover)] ${date === today ? "font-semibold text-[var(--accent)]" : "text-[var(--muted)]"}`}>
                      <span>{period === "week" ? dateLabel(date) : Number(date.slice(8))}</span>
                      {day.length ? <span className="text-[10px]">{day.length}</span> : null}
                    </Link>
                    <div className="space-y-1.5">
                      {visible.map((entry) => <CalendarItem key={entry.key} entry={entry} returnTo={returnTo} />)}
                      {day.length > visible.length ? <Link href={dayHref} className="text-action block px-1 py-1 text-[11px]">+{day.length - visible.length} more</Link> : null}
                      {period === "week" && !day.length ? <p className="px-1 py-4 text-xs text-[var(--muted)]">No activities</p> : null}
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {byWeek.size ? (
        <section className="panel space-y-4 p-4" aria-label="Anytime sessions">
          <div>
            <h3 className="text-sm font-medium">Anytime</h3>
            <p className="mt-1 text-xs text-[var(--muted)]">Planned for the week, with no day assigned.</p>
          </div>
          {[...byWeek].map(([week, items]) => (
            <div key={week} className="space-y-2">
              <Link href={calendarHref("week", week)} className="text-action text-xs">Week of {dateLabel(week, { month: "short", day: "numeric", year: "numeric" })}</Link>
              <div className="card-grid gap-2">{items.map((entry) => <CalendarItem key={entry.key} entry={entry} returnTo={returnTo} detailed />)}</div>
            </div>
          ))}
        </section>
      ) : null}

      {!entries.length && !anytime.length && period !== "day" ? (
        <div className="panel border-dashed p-5 text-sm text-[var(--muted)]">No activities this {period}. <Link href="/workouts/new" className="text-action">Log an activity</Link> or <Link href="/plans" className="text-action">open a plan</Link> to schedule one.</div>
      ) : null}
    </section>
  );
}
