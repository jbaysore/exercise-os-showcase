import Link from "next/link";

export default function NotFound() {
  return (
    <section className="relative isolate flex min-h-[calc(100vh-9rem)] items-center justify-center overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-12 sm:px-10">
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-35"
        style={{
          backgroundImage:
            "linear-gradient(var(--border) 1px, transparent 1px), linear-gradient(90deg, var(--border) 1px, transparent 1px)",
          backgroundSize: "42px 42px",
          maskImage:
            "radial-gradient(circle at center, black 0%, transparent 72%)",
        }}
      />
      <div
        aria-hidden="true"
        className="absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent-muted)] blur-3xl sm:h-96 sm:w-96"
      />

      <div className="relative z-10 mx-auto w-full max-w-3xl text-center">
        <div className="relative mx-auto h-52 max-w-xl sm:h-64">
          <p className="absolute inset-0 flex items-center justify-center font-mono text-[9rem] font-medium leading-none tracking-[-0.12em] text-[var(--foreground)]/5 sm:text-[13rem]">
            404
          </p>
          <svg
            viewBox="0 0 620 250"
            className="absolute inset-0 h-full w-full"
            role="img"
            aria-label="A route ending before its destination"
          >
            <path
              d="M35 185 C110 185 106 72 194 72 S278 196 363 159 S431 61 520 94"
              fill="none"
              stroke="var(--border)"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray="8 11"
            />
            <path
              d="M35 185 C110 185 106 72 194 72 S278 196 363 159 S431 61 500 90"
              fill="none"
              stroke="var(--accent)"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <circle cx="35" cy="185" r="9" fill="var(--accent)" />
            <circle
              cx="194"
              cy="72"
              r="8"
              fill="var(--surface)"
              stroke="var(--accent)"
              strokeWidth="4"
            />
            <circle
              cx="363"
              cy="159"
              r="8"
              fill="var(--surface)"
              stroke="var(--accent)"
              strokeWidth="4"
            />
            <g className="animate-pulse">
              <circle
                cx="500"
                cy="90"
                r="18"
                fill="var(--accent-muted)"
              />
              <circle cx="500" cy="90" r="7" fill="var(--accent)" />
            </g>
            <path
              d="M528 78 L548 98 M548 78 L528 98"
              stroke="var(--muted)"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <p className="font-mono text-xs font-medium uppercase tracking-[0.22em] text-[var(--accent)]">
          Route not found · 404
        </p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
          This page isn&apos;t in the training plan.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-[var(--muted)] sm:text-base">
          The address may be outdated, mistyped, or linked to something that
          moved. Your local fitness data is untouched—only the route went
          missing.
        </p>

        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            href="/"
            className="rounded-md bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[#0b1220] transition-transform hover:-translate-y-0.5"
          >
            Return home
          </Link>
          <Link
            href="/workouts"
            className="rounded-md border border-[var(--border)] bg-[var(--background)] px-5 py-2.5 text-sm font-medium text-[var(--foreground)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--surface-hover)]"
          >
            Open workout history
          </Link>
        </div>

        <p className="mt-8 font-mono text-xs text-[var(--muted)]">
          praxis://route-resolution/failed-safely
        </p>
      </div>
    </section>
  );
}
