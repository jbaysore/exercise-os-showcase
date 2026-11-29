import Link from "next/link";
import { HealthSubnav } from "@/components/health-subnav";
import { createWeighInAction, deleteWeighInAction } from "@/lib/actions";
import { listWeighIns, weighInTrend } from "@/lib/weigh-ins";
import { FormWizard } from "@/components/form-wizard";

export const dynamic = "force-dynamic";

export default function WeighInsPage() {
  const weighIns = listWeighIns(60);
  const trend = weighInTrend(14);
  const maxWeight = Math.max(1, ...trend.map((w) => w.weightLb ?? 0));
  const minWeight = trend.length
    ? Math.min(...trend.map((w) => w.weightLb ?? maxWeight))
    : 0;
  const range = Math.max(1, maxWeight - minWeight);

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Weigh-ins</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          Ongoing body-weight cadence — separate from{" "}
          <Link href="/metrics" className="text-[var(--accent)]">
            DEXA / lab snapshots
          </Link>
          . Log as often as you weigh in.
        </p>
      </header>

      <HealthSubnav />

      <FormWizard
        triggerLabel="+ Log weigh-in"
        title="Log weigh-in"
        saveLabel="Log weigh-in"
        action={createWeighInAction}
        steps={[
          {
            question: "When did you weigh in?",
            fields: [
              {
                name: "measuredAt",
                label: "Date",
                type: "date",
                required: true,
                defaultToday: true,
              },
            ],
          },
          {
            question: "What did you weigh?",
            fields: [
              {
                name: "weightLb",
                label: "Weight (lb)",
                type: "number",
                step: "0.1",
                min: "0",
                required: true,
              },
            ],
          },
          {
            question: "Any body fat reading?",
            hint: "Only if your scale reports it.",
            fields: [
              {
                name: "bodyFatPct",
                label: "Body fat %",
                type: "number",
                step: "0.1",
                min: "0",
              },
            ],
          },
          {
            question: "Anything worth noting?",
            fields: [{ name: "notes", label: "Notes" }],
          },
        ]}
      />

      {trend.length > 1 ? (
        <section className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4">
          <h2 className="text-sm font-medium">Trend (last {trend.length})</h2>
          <div className="mt-4 flex h-28 items-end gap-1">
            {trend.map((w) => {
              const h = w.weightLb != null
                ? 12 + ((w.weightLb - minWeight) / range) * 88
                : 4;
              return (
                <div
                  key={w.id}
                  title={`${w.measuredAt}: ${w.weightLb ?? "—"} lb`}
                  className="flex-1 rounded-t bg-[var(--accent)]/70"
                  style={{ height: `${h}%` }}
                />
              );
            })}
          </div>
          <div className="mt-2 flex justify-between text-[10px] text-[var(--muted)]">
            <span>{trend[0]?.measuredAt}</span>
            <span>{trend[trend.length - 1]?.measuredAt}</span>
          </div>
        </section>
      ) : null}

      <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        {weighIns.length === 0 ? (
          <li className="px-4 py-3 text-sm text-[var(--muted)]">
            No weigh-ins yet.
          </li>
        ) : (
          weighIns.map((w) => (
            <li
              key={w.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div>
                <p className="text-sm font-medium">
                  {w.weightLb} lb{" "}
                  <span className="text-[var(--muted)]">· {w.measuredAt}</span>
                </p>
                {w.bodyFatPct != null ? (
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {w.bodyFatPct}% BF
                  </p>
                ) : null}
              </div>
              <form action={deleteWeighInAction}>
                <input type="hidden" name="id" value={w.id} />
                <button type="submit" className="btn btn-danger btn-sm">
                  Delete
                </button>
              </form>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
