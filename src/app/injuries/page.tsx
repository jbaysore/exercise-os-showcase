import { FormWizard, type WizardStep } from "@/components/form-wizard";
import { HealthSubnav } from "@/components/health-subnav";
import { createInjuryAction, updateInjuryStatusAction } from "@/lib/actions";
import { injuryRiskByBodyPart, listInjuries } from "@/lib/injuries";
import {
  describeInjuryAge,
  MIN_RESIDUAL_SCORE,
  normalizeBodyPart,
  residualGuidance,
} from "@/lib/injury-risk";

export const dynamic = "force-dynamic";

const injurySteps: WizardStep[] = [
  {
    question: "What happened?",
    fields: [
      { name: "bodyPart", label: "Body part", placeholder: "Left knee", required: true },
      { name: "title", label: "Short title", placeholder: "Patellar irritation", required: true },
    ],
  },
  {
    question: "When did it start, and how severe is it?",
    fields: [
      { name: "severity", label: "Severity", type: "select", defaultValue: "moderate", options: [
        { value: "mild", label: "Mild" },
        { value: "moderate", label: "Moderate" },
        { value: "severe", label: "Severe" },
      ] },
      { name: "onsetDate", label: "Onset date", type: "date" },
    ],
  },
  {
    question: "What should training account for?",
    hint: "Exercise OS will use this as context, but will not change a plan automatically.",
    fields: [
      { name: "activityConstraints", label: "Activity constraints", placeholder: "Avoid downhill; limit deep squats" },
      { name: "notes", label: "Notes", type: "textarea" },
    ],
  },
];

export default function InjuriesPage() {
  const injuries = listInjuries();
  const riskByBodyPart = injuryRiskByBodyPart();

  return (
    <div className="space-y-8">
      <header className="page-header flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">Health</p>
          <h1>Injuries</h1>
          <p className="page-sub">
            Open constraints and residual risk inform suggestions without silently changing plans.
          </p>
        </div>
        <FormWizard triggerLabel="+ Log injury" title="Log an injury" steps={injurySteps} action={createInjuryAction} saveLabel="Log injury" />
      </header>

      <HealthSubnav />

      {injuries.length ? (
        <ul className="panel divide-y divide-[var(--border)]">
          {injuries.map((injury) => {
            const risk = riskByBodyPart.get(normalizeBodyPart(injury.bodyPart));
            const residual =
              injury.status === "resolved" &&
              risk &&
              !risk.hasOpenEpisode &&
              risk.score >= MIN_RESIDUAL_SCORE
                ? risk
                : null;
            const priorEpisodes = risk && injury.status !== "resolved"
              ? risk.episodes + risk.agedOutEpisodes
              : 0;
            return (
            <li key={injury.id} className="px-4 py-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{injury.title} <span className="text-[var(--muted)]">· {injury.bodyPart}</span></p>
                  <p className="mt-1 text-xs text-[var(--muted)]">{injury.status} · {injury.severity}{injury.onsetDate ? ` · onset ${injury.onsetDate}` : ""}{injury.resolvedDate ? ` · resolved ${injury.resolvedDate}` : ""}</p>
                  {injury.activityConstraints ? <p className="mt-2 text-sm text-[var(--muted)]">Constraints: {injury.activityConstraints}</p> : null}
                  {injury.notes ? <p className="mt-2 whitespace-pre-wrap text-sm text-[var(--muted)]">{injury.notes}</p> : null}
                  {residual ? (
                    <p className="mt-2 text-xs text-[var(--accent)]">
                      Re-aggravation risk: {residual.tier} ({Math.round(residual.score * 100)}/100) — {residual.episodes} episode{residual.episodes > 1 ? "s" : ""} at this site, {residual.peakSeverity} at worst, {describeInjuryAge(residual.monthsSinceLast)}. {residualGuidance(residual.tier)}
                    </p>
                  ) : null}
                  {priorEpisodes > 0 ? (
                    <p className="mt-2 text-xs text-[var(--muted)]">
                      {priorEpisodes} prior closed episode{priorEpisodes > 1 ? "s" : ""} at this site — recurrence raises the risk the coach assumes here.
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-col items-end gap-2">
                  {injury.status !== "recovering" && injury.status !== "resolved" ? (
                    <form action={updateInjuryStatusAction}>
                      <input type="hidden" name="id" value={injury.id} />
                      <input type="hidden" name="status" value="recovering" />
                      <button type="submit" className="btn btn-ghost btn-sm">Mark recovering</button>
                    </form>
                  ) : null}
                  {injury.status !== "resolved" ? (
                    <form action={updateInjuryStatusAction} className="flex flex-col items-end gap-1">
                      <input type="hidden" name="id" value={injury.id} />
                      <input type="hidden" name="status" value="resolved" />
                      <input
                        type="date"
                        name="resolvedDate"
                        aria-label="Date it resolved"
                        title="When it actually healed — re-aggravation risk decays from this date"
                        className="rounded-md border border-[var(--border)] bg-transparent px-2 py-1 text-xs text-[var(--muted)]"
                      />
                      <button type="submit" className="btn btn-ghost btn-sm">Mark resolved</button>
                    </form>
                  ) : (
                    <form action={updateInjuryStatusAction}>
                      <input type="hidden" name="id" value={injury.id} />
                      <input type="hidden" name="status" value="active" />
                      <button type="submit" className="btn btn-ghost btn-sm">Reopen</button>
                    </form>
                  )}
                </div>
              </div>
            </li>
            );
          })}
        </ul>
      ) : (
        <div className="panel border-dashed px-6 py-10 text-center text-sm text-[var(--muted)]">No injury history recorded.</div>
      )}
    </div>
  );
}
