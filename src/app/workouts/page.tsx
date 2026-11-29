import Link from "next/link";
import { ActivityCalendar, type ActivityCalendarPeriod } from "@/components/activity-calendar";
import { ActivitySummaryCard } from "@/components/activity-summary-card";
import {
  filterActivitySummaries,
  listActivitySummaries,
  uniqueActivityOptions,
  type ActivityHistoryFilters,
  type ActivitySort,
} from "@/lib/activity-history";
import { workoutTypes, type WorkoutType } from "@/lib/db/schema";
import { listCustomWorkoutTypes } from "@/lib/custom-workout-types";
import { customWorkoutTypeKey } from "@/lib/workout-type-keys";
import { workoutTypeLabel } from "@/lib/workouts";
import { TrainingSubnav } from "@/components/training-subnav";

export const dynamic = "force-dynamic";

type SearchValue = string | string[] | undefined;
type ActivitySearchParams = Record<string, SearchValue>;

const PAGE_SIZES = ["10", "20", "50", "100", "all"] as const;
const SORTS: Array<{ value: ActivitySort; label: string }> = [
  { value: "date_desc", label: "Newest first" },
  { value: "date_asc", label: "Oldest first" },
  { value: "duration_desc", label: "Longest duration" },
  { value: "duration_asc", label: "Shortest duration" },
  { value: "distance_desc", label: "Longest distance" },
  { value: "distance_asc", label: "Shortest distance" },
];

function first(value: SearchValue) {
  return Array.isArray(value) ? value[0] : value;
}

function multiple(value: SearchValue) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function optionalNumber(value: SearchValue) {
  const parsed = Number(first(value));
  return Number.isFinite(parsed) && first(value)?.trim() ? parsed : null;
}

function toUrlParams(values: ActivitySearchParams) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (Array.isArray(value)) value.forEach((item) => params.append(key, item));
    else if (value != null && value !== "") params.set(key, value);
  }
  return params;
}

function activityHref(
  values: ActivitySearchParams,
  overrides: Record<string, string | string[] | null>,
) {
  const params = toUrlParams(values);
  for (const [key, value] of Object.entries(overrides)) {
    params.delete(key);
    if (Array.isArray(value)) value.forEach((item) => params.append(key, item));
    else if (value != null && value !== "") params.set(key, value);
  }
  const query = params.toString();
  return query ? `/workouts?${query}` : "/workouts";
}

function todayIso() {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function daysAgoIso(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function validTypes(value: SearchValue, allowedTypes: Set<string>) {
  return multiple(value).filter(
    (type): type is WorkoutType => allowedTypes.has(type),
  );
}

function inputClass() {
  return "rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm";
}

export default async function WorkoutsPage({
  searchParams,
}: {
  searchParams: Promise<ActivitySearchParams>;
}) {
  const params = await searchParams;
  // Calendar has its own workspace; the logbook opens on searchable history.
  const calendarRequested = first(params.view) === "calendar" ||
    (first(params.view) == null && (first(params.period) != null || first(params.anchor) != null));
  const view = calendarRequested ? "calendar" : "list";
  const periodValue = first(params.period);
  const period: ActivityCalendarPeriod =
    periodValue === "week" || periodValue === "year" ? periodValue : "month";
  const sortValue = first(params.sort);
  const sort = SORTS.some((item) => item.value === sortValue)
    ? (sortValue as ActivitySort)
    : "date_desc";
  const plannedValue = first(params.planned);
  const notesValue = first(params.notes);
  const customTypes = listCustomWorkoutTypes(true);
  const typeOptions: Array<{ type: WorkoutType; label: string }> = [
    ...workoutTypes.map((type) => ({ type, label: workoutTypeLabel(type) })),
    ...customTypes.map((definition) => ({
      type: customWorkoutTypeKey(definition.slug),
      label: definition.name,
    })),
  ];
  const allowedTypes = new Set(typeOptions.map((option) => option.type));
  const filters: ActivityHistoryFilters = {
    query: first(params.q),
    from: first(params.from),
    to: first(params.to),
    types: validTypes(params.type, allowedTypes),
    sources: multiple(params.source),
    planned:
      plannedValue === "planned" || plannedValue === "unplanned"
        ? plannedValue
        : "all",
    location: first(params.location),
    minDurationMinutes: optionalNumber(params.minDuration),
    maxDurationMinutes: optionalNumber(params.maxDuration),
    minDistanceMiles: optionalNumber(params.minDistance),
    maxDistanceMiles: optionalNumber(params.maxDistance),
    exercise: first(params.exercise),
    equipment: first(params.equipment),
    intensity: first(params.intensity),
    subtype: first(params.subtype),
    notes: notesValue === "with" || notesValue === "without" ? notesValue : "all",
    sort,
  };
  const allActivities = listActivitySummaries();
  const activities = filterActivitySummaries(allActivities, filters);
  const options = uniqueActivityOptions(allActivities);
  const limitValue = first(params.limit)?.toLocaleLowerCase();
  const limit = PAGE_SIZES.includes(limitValue as (typeof PAGE_SIZES)[number])
    ? (limitValue as (typeof PAGE_SIZES)[number])
    : "50";
  const requestedPage = Math.max(1, Math.floor(optionalNumber(params.page) ?? 1));
  const pageSize = limit === "all" ? Math.max(activities.length, 1) : Number(limit);
  const totalPages = Math.max(1, Math.ceil(activities.length / pageSize));
  const page = Math.min(requestedPage, totalPages);
  const pageActivities =
    limit === "all"
      ? activities
      : activities.slice((page - 1) * pageSize, page * pageSize);
  const rangeStart = activities.length ? (page - 1) * pageSize + 1 : 0;
  const rangeEnd = Math.min(page * pageSize, activities.length);
  const selectedTypes = new Set(filters.types);
  const selectedSources = new Set(filters.sources);
  const advancedActive = Boolean(
    filters.from ||
      filters.to ||
      filters.types?.length ||
      filters.sources?.length ||
      filters.planned !== "all" ||
      filters.location ||
      filters.minDurationMinutes != null ||
      filters.maxDurationMinutes != null ||
      filters.minDistanceMiles != null ||
      filters.maxDistanceMiles != null ||
      filters.exercise ||
      filters.equipment ||
      filters.intensity ||
      filters.subtype ||
      filters.notes !== "all",
  );
  const currentListHref = activityHref(params, {
    view: "list",
    page: String(page),
    limit,
  });
  const today = todayIso();

  return (
    <div className="space-y-6">
      <header className="page-header flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">Training</p>
          <h1>Logbook</h1>
          <p className="page-sub">Completed activities, searchable when you need the detail.</p>
        </div>
        <Link href="/workouts/new" className="btn btn-primary">+ Log activity</Link>
      </header>

      <TrainingSubnav />

      <div className="toolbar">
        <div className="segment-track">
          <Link href={activityHref(params, { view: "list", page: null })} aria-current={view === "list" ? "page" : undefined} className={view === "list" ? "segment-active" : undefined}>List</Link>
          <Link href={activityHref(params, { view: "calendar", period: periodValue ?? "month", page: null })} aria-current={view === "calendar" ? "page" : undefined} className={view === "calendar" ? "segment-active" : undefined}>Activity calendar</Link>
        </div>
        <Link href="/workouts/shoes" className="btn btn-ghost btn-sm">Shoes</Link>
        <Link href="/workouts/equipment" className="btn btn-ghost btn-sm">Equipment</Link>
        <Link href="/workouts/types" className="btn btn-ghost btn-sm">Exercise types</Link>
        <Link href="/workouts/garmin" className="btn btn-ghost btn-sm">Garmin</Link>
      </div>

      <form method="get" className="panel space-y-3 p-4">
        <input type="hidden" name="view" value={view} />
        {view === "calendar" ? <input type="hidden" name="period" value={period} /> : null}
        {view === "calendar" && first(params.anchor) ? <input type="hidden" name="anchor" value={first(params.anchor)} /> : null}
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="flex-1">
            <span className="sr-only">Search activities</span>
            <input name="q" defaultValue={filters.query} placeholder="Search activities, notes, locations, exercises, or equipment" className={`${inputClass()} w-full`} />
          </label>
          {view === "list" ? (
            <>
              <select name="sort" defaultValue={sort} aria-label="Sort activities" className={inputClass()}>
                {SORTS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
              <select name="limit" defaultValue={limit} aria-label="Activities per page" className={inputClass()}>
                {PAGE_SIZES.map((size) => <option key={size} value={size}>{size === "all" ? "All results" : `${size} per page`}</option>)}
              </select>
            </>
          ) : null}
          <button type="submit" className="btn btn-primary">Apply</button>
        </div>

        <details open={advancedActive}>
          <summary className="btn btn-ghost btn-sm inline-flex cursor-pointer list-none">
            Filters{advancedActive ? " · active" : ""}
          </summary>
          <div className="mt-4 space-y-5 border-t border-[var(--border)] pt-4">
            <div>
              <p className="mb-2 text-xs uppercase tracking-[0.12em] text-[var(--muted)]">Date</p>
              <div className="flex flex-wrap gap-2">
                <Link href={activityHref(params, { from: daysAgoIso(6), to: today, page: null })} className="btn btn-ghost btn-sm">Last 7 days</Link>
                <Link href={activityHref(params, { from: daysAgoIso(29), to: today, page: null })} className="btn btn-ghost btn-sm">Last 30 days</Link>
                <Link href={activityHref(params, { from: daysAgoIso(89), to: today, page: null })} className="btn btn-ghost btn-sm">Last 90 days</Link>
                <Link href={activityHref(params, { from: `${today.slice(0, 4)}-01-01`, to: today, page: null })} className="btn btn-ghost btn-sm">This year</Link>
                <Link href={activityHref(params, { from: null, to: null, page: null })} className="btn btn-ghost btn-sm">Any date</Link>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="text-xs text-[var(--muted)]">From<input type="date" name="from" defaultValue={filters.from} className={`${inputClass()} mt-1 w-full`} /></label>
                <label className="text-xs text-[var(--muted)]">To<input type="date" name="to" defaultValue={filters.to} className={`${inputClass()} mt-1 w-full`} /></label>
              </div>
            </div>

            <fieldset>
              <legend className="mb-2 text-xs uppercase tracking-[0.12em] text-[var(--muted)]">Workout types</legend>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {typeOptions.map((option) => (
                  <label key={option.type} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="type" value={option.type} defaultChecked={selectedTypes.has(option.type)} className="accent-[var(--accent)]" />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>

            {options.sources.length ? (
              <fieldset>
                <legend className="mb-2 text-xs uppercase tracking-[0.12em] text-[var(--muted)]">Sources</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-2">
                  {options.sources.map((source) => (
                    <label key={source} className="flex items-center gap-2 text-sm capitalize">
                      <input type="checkbox" name="source" value={source} defaultChecked={selectedSources.has(source)} className="accent-[var(--accent)]" />
                      {source}
                    </label>
                  ))}
                </div>
              </fieldset>
            ) : null}

            <div className="field-grid gap-3">
              <label className="text-xs text-[var(--muted)]">Plan status<select name="planned" defaultValue={filters.planned} className={`${inputClass()} mt-1 w-full`}><option value="all">Any</option><option value="planned">Planned</option><option value="unplanned">Unplanned</option></select></label>
              <label className="text-xs text-[var(--muted)]">Notes<select name="notes" defaultValue={filters.notes} className={`${inputClass()} mt-1 w-full`}><option value="all">Any</option><option value="with">Has notes</option><option value="without">No notes</option></select></label>
              <label className="text-xs text-[var(--muted)]">Location<input name="location" defaultValue={filters.location} list="activity-locations" className={`${inputClass()} mt-1 w-full`} /></label>
              <label className="text-xs text-[var(--muted)]">Minimum duration (minutes)<input type="number" min="0" step="1" name="minDuration" defaultValue={first(params.minDuration)} className={`${inputClass()} mt-1 w-full`} /></label>
              <label className="text-xs text-[var(--muted)]">Maximum duration (minutes)<input type="number" min="0" step="1" name="maxDuration" defaultValue={first(params.maxDuration)} className={`${inputClass()} mt-1 w-full`} /></label>
              <label className="text-xs text-[var(--muted)]">Minimum distance (miles)<input type="number" min="0" step="0.1" name="minDistance" defaultValue={first(params.minDistance)} className={`${inputClass()} mt-1 w-full`} /></label>
              <label className="text-xs text-[var(--muted)]">Maximum distance (miles)<input type="number" min="0" step="0.1" name="maxDistance" defaultValue={first(params.maxDistance)} className={`${inputClass()} mt-1 w-full`} /></label>
              <label className="text-xs text-[var(--muted)]">Exercise<input name="exercise" defaultValue={filters.exercise} list="activity-exercises" className={`${inputClass()} mt-1 w-full`} /></label>
              <label className="text-xs text-[var(--muted)]">Equipment or shoes<input name="equipment" defaultValue={filters.equipment} list="activity-equipment" className={`${inputClass()} mt-1 w-full`} /></label>
              <label className="text-xs text-[var(--muted)]">Intensity<select name="intensity" defaultValue={filters.intensity ?? ""} className={`${inputClass()} mt-1 w-full`}><option value="">Any</option>{options.intensities.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
              <label className="text-xs text-[var(--muted)]">Activity subtype<input name="subtype" defaultValue={filters.subtype} list="activity-subtypes" placeholder="Easy, trail, pool…" className={`${inputClass()} mt-1 w-full`} /></label>
            </div>

            <datalist id="activity-locations">{options.locations.map((value) => <option key={value} value={value} />)}</datalist>
            <datalist id="activity-exercises">{options.exercises.map((value) => <option key={value} value={value} />)}</datalist>
            <datalist id="activity-equipment">{options.equipment.map((value) => <option key={value} value={value} />)}</datalist>
            <datalist id="activity-subtypes">{options.subtypes.map((value) => <option key={value} value={value} />)}</datalist>
          </div>
        </details>
        <div className="flex items-center justify-between border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]">
          <span>{activities.length.toLocaleString()} of {allActivities.length.toLocaleString()} activities</span>
          <Link href={view === "calendar" ? "/workouts?period=month" : "/workouts?view=list"} className="text-action">Clear search and filters</Link>
        </div>
      </form>

      {view === "calendar" ? (
        <ActivityCalendar activities={activities} period={period} anchor={first(params.anchor) ?? today} queryEntries={[...toUrlParams(params).entries()]} />
      ) : activities.length === 0 ? (
        <div className="panel border-dashed p-8 text-center">
          <p className="text-sm text-[var(--muted)]">No completed activities match these filters.</p>
          <Link href="/workouts?view=list" className="btn btn-ghost btn-sm mt-3">Clear filters</Link>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between text-sm text-[var(--muted)]">
            <p>Showing {rangeStart.toLocaleString()}–{rangeEnd.toLocaleString()} of {activities.length.toLocaleString()}</p>
            {limit !== "all" ? <p>Page {page} of {totalPages}</p> : null}
          </div>
          <div className="space-y-3">
            {pageActivities.map((activity) => (
              <ActivitySummaryCard key={activity.id} activity={activity} href={`/workouts/${activity.id}?returnTo=${encodeURIComponent(currentListHref)}`} />
            ))}
          </div>
          {limit !== "all" && totalPages > 1 ? (
            <nav className="flex items-center justify-between gap-3" aria-label="Activity pages">
              {page > 1 ? <Link href={activityHref(params, { page: String(page - 1) })} className="btn btn-ghost">← Previous</Link> : <span />}
              {page < totalPages ? <Link href={activityHref(params, { page: String(page + 1) })} className="btn btn-ghost">Next →</Link> : <span />}
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
