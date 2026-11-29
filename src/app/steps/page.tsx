import { createStepEntryAction } from "@/lib/actions";
import { averageSteps, listDailySteps } from "@/lib/steps";
import { HealthSubnav } from "@/components/health-subnav";
import { FormWizard } from "@/components/form-wizard";

export const dynamic = "force-dynamic";

export default function StepsPage() {
  const days = listDailySteps(30);
  const avg7 = averageSteps(7);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Steps / NEAT</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          Daily step counts merged from Garmin dailies and manual entries.
          Manual entries take priority over an imported Garmin value for the
          same date.
        </p>
        {avg7 != null ? (
          <p className="mt-2 text-sm">
            7-day average:{" "}
            <span className="font-mono text-[var(--accent)]">
              {avg7.average.toLocaleString()}
            </span>{" "}
            steps/day{" "}
            <span className="text-[var(--muted)]">
              · {avg7.daysWithData} of last {avg7.windowDays} days with data
            </span>
          </p>
        ) : null}
      </header>

      <HealthSubnav />

      <FormWizard
        triggerLabel="+ Log steps"
        title="Log steps"
        saveLabel="Log steps"
        action={createStepEntryAction}
        steps={[
          {
            question: "Which day is this for?",
            hint: "A manual entry replaces the imported Garmin value for that date.",
            fields: [
              {
                name: "entryDate",
                label: "Date",
                type: "date",
                required: true,
                defaultToday: true,
              },
            ],
          },
          {
            question: "How many steps?",
            hint: "Whole steps for the whole day.",
            fields: [
              {
                name: "steps",
                label: "Steps",
                type: "number",
                min: "0",
                required: true,
              },
            ],
          },
          {
            question: "Anything worth noting?",
            hint: "Travel day, watch left at home, and so on.",
            fields: [{ name: "notes", label: "Notes" }],
          },
        ]}
      />

      {days.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">
          No step data yet. Import Garmin dailies or log manually above.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
          {days.map((d) => {
            const barPct = Math.min(100, ((d.steps ?? 0) / 15000) * 100);
            return (
              <li key={d.date} className="px-4 py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium">{d.date}</p>
                  <p className="font-mono text-sm">
                    {d.steps?.toLocaleString() ?? "—"}
                    <span className="ml-2 text-xs text-[var(--muted)]">
                      {d.source}
                    </span>
                  </p>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--background)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)]"
                    style={{ width: `${barPct}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
