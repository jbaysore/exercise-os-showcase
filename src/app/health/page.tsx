import Link from "next/link";
import { averageSteps, latestSteps } from "@/lib/steps";
import { averageSleepHours, latestSleepSession } from "@/lib/sleep";
import { countHeartRateSamples, latestHeartRateDay } from "@/lib/heart-rate";
import { nutritionTrendSummary } from "@/lib/nutrition";
import { latestWeighIn } from "@/lib/weigh-ins";
import { latestBodyMetric } from "@/lib/body-metrics";
import { listInjuries } from "@/lib/injuries";

export const dynamic = "force-dynamic";

function HealthCard({
  href,
  label,
  value,
  detail,
}: {
  href: string;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <Link
      href={href}
      className="group block rounded-lg border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:bg-[var(--surface-hover)]"
    >
      <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
        {label}
      </p>
      <p className="mt-2 text-xl font-semibold">{value}</p>
      <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
        {detail}
      </p>
      <span className="mt-4 inline-block text-xs font-medium text-[var(--accent)]">
        View →
      </span>
    </Link>
  );
}

export default function HealthPage() {
  const steps = latestSteps();
  const stepsAverage = averageSteps(7);
  const sleep = latestSleepSession();
  const sleepAverage = averageSleepHours(7);
  const heartRate = latestHeartRateDay();
  const heartRateSamples = countHeartRateSamples();
  const nutrition = nutritionTrendSummary(14);
  const weighIn = latestWeighIn();
  const bodyMetric = latestBodyMetric();
  const openInjuries = listInjuries().filter((injury) => injury.status !== "resolved");

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Health</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--muted)]">
          Everyday wellness signals, nutrition, weight, and body measurements
          in one place. Completed workouts and training history remain under
          Activities.
        </p>
      </header>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-medium">Daily signals</h2>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Recent movement, recovery, and cardiovascular context.
          </p>
        </div>
        <div className="tile-grid gap-4">
          <HealthCard
            href="/steps"
            label="Steps"
            value={
              steps?.steps != null
                ? steps.steps.toLocaleString()
                : "No data yet"
            }
            detail={
              steps
                ? `${steps.date} · ${steps.source}${stepsAverage != null ? ` · 7-day avg ${stepsAverage.average.toLocaleString()} (${stepsAverage.daysWithData}/${stepsAverage.windowDays} days)` : ""}`
                : "Import Garmin dailies or add a manual entry."
            }
          />
          <HealthCard
            href="/heart-rate"
            label="Heart rate"
            value={heartRate ? `${heartRate.average} bpm avg` : "No data yet"}
            detail={
              heartRate
                ? `${heartRate.date} · ${heartRate.minimum}–${heartRate.maximum} bpm · ${heartRate.samples.toLocaleString()} samples`
                : `${heartRateSamples.toLocaleString()} intraday samples stored.`
            }
          />
          <HealthCard
            href="/sleep"
            label="Sleep"
            value={
              sleep?.durationSeconds != null
                ? `${(sleep.durationSeconds / 3600).toFixed(1)}h`
                : "No data yet"
            }
            detail={
              sleep
                ? `${sleep.nightOf} · ${sleep.source}${sleepAverage != null ? ` · 7-night avg ${sleepAverage.average.toFixed(1)}h (${sleepAverage.daysWithData}/${sleepAverage.windowDays} nights)` : ""}`
                : "Import Garmin sleep data or log a night manually."
            }
          />
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-medium">Training constraints</h2>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Issues that should inform suggestions without changing your plans automatically.
          </p>
        </div>
        <div className="tile-grid gap-4">
          <HealthCard
            href="/injuries"
            label="Injuries"
            value={openInjuries.length ? `${openInjuries.length} open` : "No open issues"}
            detail="Review injury history, status, and training constraints."
          />
        </div>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-medium">Nutrition and body</h2>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Intake trends, routine weigh-ins, and periodic clinical snapshots.
          </p>
        </div>
        <div className="tile-grid gap-4">
          <HealthCard
            href="/nutrition"
            label="Nutrition"
            value={
              nutrition.avgCalories != null
                ? `${nutrition.avgCalories.toLocaleString()} kcal avg`
                : "No data yet"
            }
            detail={
              nutrition.daysWithData
                ? `${nutrition.daysWithData} of last ${nutrition.windowDays} days logged${nutrition.avgProteinG != null ? ` · ${nutrition.avgProteinG}g protein avg` : ""}`
                : "Import Cronometer data or add a manual entry."
            }
          />
          <HealthCard
            href="/weigh-ins"
            label="Weigh-ins"
            value={
              weighIn?.weightLb != null ? `${weighIn.weightLb} lb` : "No data yet"
            }
            detail={
              weighIn
                ? `${weighIn.measuredAt}${weighIn.bodyFatPct != null ? ` · ${weighIn.bodyFatPct}% body fat` : ""}`
                : "Log routine body-weight measurements."
            }
          />
          <HealthCard
            href="/metrics"
            label="Body metrics"
            value={bodyMetric?.label ?? "No data yet"}
            detail={
              bodyMetric
                ? `${bodyMetric.measuredAt} · ${bodyMetric.source}`
                : "Store DEXA, lab, scale, and body-composition snapshots."
            }
          />
        </div>
      </section>
    </div>
  );
}
