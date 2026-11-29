import Link from "next/link";

const destinations = [
  {
    href: "/imports",
    title: "Data sources",
    body: "Imports, connected services, and historical data.",
  },
  {
    href: "/background",
    title: "Athletic background",
    body: "The experience and context that shape your training.",
  },
  {
    href: "/history",
    title: "System history",
    body: "The audit trail for meaningful changes and actions.",
  },
  {
    href: "/settings",
    title: "Settings",
    body: "Appearance, sync, backup, export, and advanced options.",
  },
] as const;

export default function MorePage() {
  return (
    <div className="space-y-6">
      <header className="page-header">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-[var(--muted)]">Exercise OS</p>
        <h1>More</h1>
      </header>

      <div className="prose-grid gap-3">
        {destinations.map((item) => (
          <Link key={item.href} href={item.href} className="group panel panel-raised p-5 transition-colors hover:border-[var(--accent)]/50 hover:bg-[var(--surface-hover)]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-medium">{item.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">{item.body}</p>
              </div>
              <span className="text-[var(--accent)]">→</span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
