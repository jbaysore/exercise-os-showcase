import { EnglishDraftCreator, EnglishDraftReview } from "@/components/english-draft";
import { listPendingDrafts } from "@/lib/nl-workout";
import { llmConfigured, settingsSnapshot } from "@/lib/llm-coach";

export const dynamic = "force-dynamic";

export default function EnglishImportPage() {
  const drafts = listPendingDrafts();
  const settings = settingsSnapshot();

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          English → structured
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">
          Describe a workout in plain English. Exercise OS proposes a structured
          draft; you review and edit before it becomes a real log. Nothing is
          saved as a workout until you commit.
        </p>
        <p className="mt-2 text-xs text-[var(--muted)]">
          Parsing:{" "}
          {llmConfigured()
            ? `LLM-assisted (${settings.llmProvider}), with the rule-based parser as fallback.`
            : "rule-based (set OPENAI_API_KEY or ANTHROPIC_API_KEY for LLM-assisted parsing)."}
        </p>
      </header>
      <EnglishDraftCreator />
      <section className="space-y-4">
        <h2 className="text-sm font-medium">Pending review</h2>
        {drafts.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No pending drafts.</p>
        ) : (
          drafts.map((d) => <EnglishDraftReview key={d.id} draft={d} />)
        )}
      </section>
    </div>
  );
}
