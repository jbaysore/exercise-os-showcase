import { HealthSubnav } from "@/components/health-subnav";
import {
  createSleepSessionAction,
  deleteSleepSessionAction,
} from "@/lib/actions";
import { averageSleepHours, listSleepSessions } from "@/lib/sleep";
import { FormWizard } from "@/components/form-wizard";

export const dynamic = "force-dynamic";

export default function SleepPage() {
  const sessions = listSleepSessions(30);
  const avg = averageSleepHours(7);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Sleep</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          Sleep sessions by night, including imported data and nights logged
          manually.
        </p>
        {avg != null ? (
          <p className="mt-2 text-sm">
            7-night average:{" "}
            <span className="font-mono text-[var(--accent)]">
              {avg.average.toFixed(1)}h
            </span>{" "}
            <span className="text-[var(--muted)]">
              · {avg.daysWithData} of last {avg.windowDays} nights with data
            </span>
          </p>
        ) : null}
      </header>

      <HealthSubnav />

      <FormWizard
        triggerLabel="+ Log sleep"
        title="Log sleep"
        saveLabel="Log sleep"
        action={createSleepSessionAction}
        steps={[
          {
            question: "Which night was this?",
            hint: "Use the date you woke up on.",
            fields: [
              {
                name: "nightOf",
                label: "Night of (wake date)",
                type: "date",
                required: true,
                defaultToday: true,
              },
            ],
          },
          {
            question: "How long did you sleep?",
            hint: "Hours is enough on its own; bedtime and wake time are extra detail.",
            fields: [
              {
                name: "durationHours",
                label: "Duration (hours)",
                type: "number",
                step: "0.1",
                min: "0",
              },
              {
                name: "startedAt",
                label: "Bedtime",
                type: "datetime-local",
              },
              {
                name: "endedAt",
                label: "Wake time",
                type: "datetime-local",
              },
            ],
          },
          {
            question: "How did it feel?",
            fields: [
              {
                name: "quality",
                label: "Quality",
                type: "select",
                options: [
                  { value: "", label: "Unspecified" },
                  { value: "poor", label: "Poor" },
                  { value: "fair", label: "Fair" },
                  { value: "good", label: "Good" },
                  { value: "excellent", label: "Excellent" },
                ],
              },
            ],
          },
          {
            question: "Anything worth noting?",
            fields: [{ name: "notes", label: "Notes", type: "textarea" }],
          },
        ]}
      />

      <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        {sessions.length === 0 ? (
          <li className="px-4 py-3 text-sm text-[var(--muted)]">
            No sleep sessions yet.
          </li>
        ) : (
          sessions.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div>
                <p className="text-sm font-medium">
                  {s.nightOf}{" "}
                  <span className="text-[var(--muted)]">· {s.source}</span>
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {s.durationSeconds != null
                    ? `${(s.durationSeconds / 3600).toFixed(1)}h`
                    : "—"}
                  {s.quality ? ` · ${s.quality}` : ""}
                </p>
              </div>
              {s.source === "manual" ? (
                <form action={deleteSleepSessionAction}>
                  <input type="hidden" name="id" value={s.id} />
                  <button type="submit" className="btn btn-danger btn-sm">
                    Delete
                  </button>
                </form>
              ) : null}
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
