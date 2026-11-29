import Link from "next/link";
import { HealthSubnav } from "@/components/health-subnav";
import {
  createBodyMetricAction,
  deleteBodyMetricAction,
} from "@/lib/actions";
import { listBodyMetrics } from "@/lib/body-metrics";
import { FormWizard } from "@/components/form-wizard";

export const dynamic = "force-dynamic";

export default function MetricsPage() {
  const metrics = listBodyMetrics();

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Metrics</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          Structured DEXA / lab / scale snapshots. These feed coach
          suggestions when a body-comp goal is active (or as optional
          context). For frequent weigh-ins, use{" "}
          <Link href="/weigh-ins" className="text-[var(--accent)]">
            Weigh-ins
          </Link>{" "}
          instead.
        </p>
      </header>

      <HealthSubnav />

      <FormWizard
        triggerLabel="+ Add snapshot"
        title="Add body metrics"
        saveLabel="Save metrics"
        action={createBodyMetricAction}
        steps={[
          {
            question: "What is this snapshot?",
            hint: "A short name you will recognise later.",
            fields: [
              {
                name: "label",
                label: "Label",
                placeholder: "DEXA Jan 2026",
                required: true,
              },
            ],
          },
          {
            question: "When was it measured?",
            fields: [
              {
                name: "measuredAt",
                label: "Measured date",
                type: "date",
                required: true,
                defaultToday: true,
              },
            ],
          },
          {
            question: "Where did it come from?",
            fields: [
              {
                name: "source",
                label: "Source",
                type: "select",
                defaultValue: "dexa",
                options: [
                  { value: "dexa", label: "DEXA" },
                  { value: "lab", label: "Lab" },
                  { value: "scale", label: "Scale" },
                  { value: "other", label: "Other" },
                ],
              },
            ],
          },
          {
            question: "Body composition",
            hint: "Fill in whatever the report gives you — all optional.",
            fields: [
              {
                name: "weightKg",
                label: "Weight (kg)",
                type: "number",
                step: "0.1",
                min: "0",
              },
              {
                name: "bodyFatPct",
                label: "Body fat %",
                type: "number",
                step: "0.1",
                min: "0",
              },
              {
                name: "leanMassKg",
                label: "Lean mass (kg)",
                type: "number",
                step: "0.1",
                min: "0",
              },
              {
                name: "boneDensity",
                label: "Bone density",
                type: "number",
                step: "0.001",
                min: "0",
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
        {metrics.map((m) => (
          <li
            key={m.id}
            className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
          >
            <div>
              <p className="text-sm font-medium">
                {m.label}{" "}
                <span className="text-[var(--muted)]">· {m.source}</span>
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {m.measuredAt}
                {m.weightKg != null ? ` · ${m.weightKg} kg` : ""}
                {m.bodyFatPct != null ? ` · ${m.bodyFatPct}% BF` : ""}
                {m.leanMassKg != null ? ` · lean ${m.leanMassKg} kg` : ""}
              </p>
            </div>
            <form action={deleteBodyMetricAction}>
              <input type="hidden" name="id" value={m.id} />
              <button type="submit" className="btn btn-danger btn-sm">
                Delete
              </button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
