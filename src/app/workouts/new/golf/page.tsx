import Link from "next/link";
import { GolfWorkoutForm } from "@/components/golf-workout-form";

export const dynamic = "force-dynamic";

function defaultStartedAt() {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours(),
  )}:${pad(now.getMinutes())}`;
}

export default function NewGolfWorkoutPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">
            Log activity
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Golf round</h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
            Enter the card hole by hole and the totals add themselves up as you
            go. Everything except the course and date is optional — a round with
            only strokes filled in is still a complete record.
          </p>
        </div>
        <Link href="/workouts" className="text-sm text-[var(--muted)] hover:text-[var(--foreground)]">
          Cancel
        </Link>
      </header>

      <GolfWorkoutForm defaultStartedAt={defaultStartedAt()} />
    </div>
  );
}
