import { listAuditEvents } from "@/lib/audit";

export const dynamic = "force-dynamic";

export default function HistoryPage() {
  const events = listAuditEvents(100);

  return (
    <div className="space-y-6">
      <header className="page-header">
        <h1>History</h1>
        <p className="page-sub">
          Append-only audit trail of workouts, goals, plans, imports, and other
          actions.
        </p>
      </header>

      {events.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No events yet.</p>
      ) : (
        <ul className="panel divide-y divide-[var(--border)]">
          {events.map((event) => (
            <li key={event.id} className="px-4 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-sm text-[var(--foreground)]">
                  {event.summary}
                </p>
                <p className="font-mono text-xs text-[var(--muted)]">
                  {event.occurredAt}
                </p>
              </div>
              <p className="mt-1 font-mono text-xs text-[var(--muted)]">
                {event.action}
                {event.entityType ? ` · ${event.entityType}` : ""}
                {event.entityId ? `/${event.entityId}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
