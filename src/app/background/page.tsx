import { FormWizard, type WizardStep } from "@/components/form-wizard";
import { createQualitativeAction, deleteQualitativeAction } from "@/lib/actions";
import { listQualitativeHistory } from "@/lib/qualitative";

export const dynamic = "force-dynamic";

const backgroundSteps: WizardStep[] = [
  {
    question: "What experience should Exercise OS remember?",
    fields: [
      { name: "title", label: "Title", placeholder: "Middle school soccer — fall seasons", required: true },
      { name: "sport", label: "Sport or activity" },
    ],
  },
  {
    question: "When was it, and at what level?",
    fields: [
      { name: "periodStart", label: "Period start", placeholder: "2008 or 2008-08" },
      { name: "periodEnd", label: "Period end", placeholder: "2011" },
      { name: "seriousness", label: "Level", type: "select", defaultValue: "recreational", options: [
        { value: "casual", label: "Casual" },
        { value: "recreational", label: "Recreational" },
        { value: "competitive", label: "Competitive" },
        { value: "elite", label: "Elite" },
        { value: "unknown", label: "Unknown" },
      ] },
    ],
  },
  {
    question: "What context matters?",
    hint: "Include frequency, competition level, skills, or anything that affects present-day training.",
    fields: [
      { name: "body", label: "Description", type: "textarea", required: true },
    ],
  },
];

export default function BackgroundPage() {
  const entries = listQualitativeHistory();

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">Profile</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Athletic background</h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">Qualitative experience that matters even when precise workout logs do not exist.</p>
        </div>
        <FormWizard triggerLabel="+ Add experience" title="Add athletic experience" steps={backgroundSteps} action={createQualitativeAction} saveLabel="Add experience" />
      </header>

      {entries.length ? (
        <ul className="space-y-3">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-sm font-medium">{entry.title}</h2>
                  <p className="mt-1 text-xs text-[var(--muted)]">{[entry.periodStart, entry.periodEnd].filter(Boolean).join(" → ") || "No dates"}{entry.sport ? ` · ${entry.sport}` : ""}{entry.seriousness ? ` · ${entry.seriousness}` : ""}</p>
                </div>
                <form action={deleteQualitativeAction}><input type="hidden" name="id" value={entry.id} /><button type="submit" className="btn btn-danger btn-sm">Delete</button></form>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm text-[var(--muted)]">{entry.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-xl border border-dashed border-[var(--border)] px-6 py-10 text-center text-sm text-[var(--muted)]">No athletic background recorded yet.</div>
      )}
    </div>
  );
}
