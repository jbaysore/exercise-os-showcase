import Link from "next/link";

const links = [
  {
    href: "/imports/health",
    title: "Import Health",
    body: "Scan for known import corruption → review evidence → back up and repair selected issues.",
  },
  {
    href: "/imports/garmin-json",
    title: "Garmin JSON and FIT files",
    body: "Stage JSON, FIT, or ZIP batches → inspect → approve use or discard.",
  },
  {
    href: "/imports/garmin-csv",
    title: "Garmin activity CSV",
    body: "Connect Activities history export → workouts + needs-review queue.",
  },
  {
    href: "/imports/sleep",
    title: "Sleep JSON",
    body: "Garmin-style sleep JSON → nightly sleep sessions.",
  },
  {
    href: "/workouts/garmin",
    title: "Garmin live sync",
    body: "Connection status and recent Connect pulls (Settings → Sync now).",
  },
  {
    href: "/imports/hevy",
    title: "Hevy",
    body: "Strength workout JSON → detailed strength logs.",
  },
  {
    href: "/imports/cronometer",
    title: "Cronometer",
    body: "Nutrition CSV → daily calories/macros.",
  },
  {
    href: "/imports/photo",
    title: "Calendar photo",
    body: "Photograph a handwritten wall calendar; approve the entries it reads.",
  },
  {
    href: "/imports/calendar",
    title: "Calendar transcription",
    body: "Paste dated lines from an old exercise calendar.",
  },
  {
    href: "/imports/english",
    title: "English → structured",
    body: "Describe a workout; review the draft before it becomes a log.",
  },
];

export default function ImportsPage() {
  return (
    <div className="space-y-6">
      <header className="page-header">
        <h1>Data sources</h1>
        <p className="page-sub">
          Bring historical and external data in. Garmin is the activity source of
          truth.
        </p>
      </header>
      <div className="prose-grid gap-3">
        {links.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className="panel panel-raised p-5 hover:bg-[var(--surface-hover)]"
          >
            <h2 className="text-sm font-medium">{l.title}</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{l.body}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
