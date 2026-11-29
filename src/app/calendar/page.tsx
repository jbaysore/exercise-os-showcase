import Link from "next/link";
import { TrainingCalendar } from "@/components/training-calendar";
import { TrainingSubnav } from "@/components/training-subnav";
import { calendarSelection } from "@/lib/calendar";
import { getCalendarData } from "@/lib/calendar-data";
import { todayLocal } from "@/lib/daily-window";

export const dynamic = "force-dynamic";

type SearchValue = string | string[] | undefined;
const first = (value: SearchValue) => Array.isArray(value) ? value[0] : value;

export default async function CalendarPage({ searchParams }: {
  searchParams: Promise<{ period?: SearchValue; anchor?: SearchValue }>;
}) {
  const params = await searchParams;
  const today = todayLocal();
  const selection = calendarSelection(first(params.period), first(params.anchor), today);
  const range = { from: selection.from, to: selection.to };
  const data = getCalendarData(range, today);

  return (
    <div className="min-w-0 space-y-6">
      <header className="page-header flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">Training</p>
          <h1>Calendar</h1>
          <p className="page-sub">What’s planned and what you’ve done, together.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/plans" className="btn btn-ghost">Plans</Link>
          <Link href="/workouts/new" className="btn btn-primary">+ Log activity</Link>
        </div>
      </header>

      <TrainingSubnav />

      <TrainingCalendar period={selection.period} anchor={selection.anchor} range={range} today={today} {...data} />
    </div>
  );
}
