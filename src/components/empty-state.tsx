export function EmptyState({
  title,
  body,
  phaseNote,
}: {
  title: string;
  body: string;
  phaseNote?: string;
}) {
  return (
    <section className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface)] px-6 py-10">
      <h2 className="text-lg font-semibold tracking-tight text-[var(--foreground)]">
        {title}
      </h2>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--muted)]">
        {body}
      </p>
      {phaseNote ? (
        <p className="mt-4 text-xs uppercase tracking-[0.14em] text-[var(--accent)]">
          {phaseNote}
        </p>
      ) : null}
    </section>
  );
}
