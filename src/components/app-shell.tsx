"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  mobileNav,
  primaryNavGroups,
  type NavIcon,
  type NavItem,
} from "@/lib/nav";

function matchesPath(pathname: string, href: string) {
  return href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);
}

function isActive(pathname: string, item: NavItem) {
  if (item.excludePaths?.some((href) => matchesPath(pathname, href))) {
    return false;
  }
  return (
    matchesPath(pathname, item.href) ||
    (item.activePaths?.some((href) => matchesPath(pathname, href)) ?? false)
  );
}

function NavGlyph({
  icon,
  className = "h-4 w-4",
}: {
  icon: NavIcon;
  className?: string;
}) {
  const paths: Record<NavIcon, React.ReactNode> = {
    calendar: (
      <>
        <path d="M4 5h16v16H4zM8 3v4M16 3v4M4 10h16M8 14h2M14 14h2M8 17h2" />
      </>
    ),
    today: (
      <>
        <path d="M5 4h14v16H5z" />
        <path d="M8 2v4M16 2v4M5 9h14M9 14l2 2 4-4" />
      </>
    ),
    training: (
      <>
        <path d="M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12" />
      </>
    ),
    goals: (
      <>
        <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
        <path d="M4 22v-7" />
      </>
    ),
    plans: (
      <>
        <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
      </>
    ),
    log: (
      <>
        <path d="M12 5v14M5 12h14" />
      </>
    ),
    health: (
      <path d="M20.8 5.6a5.5 5.5 0 0 0-7.8 0L12 6.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 22l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z" />
    ),
    coach: (
      <>
        <path d="m12 3 1.4 4.1L17.5 8.5l-4.1 1.4L12 14l-1.4-4.1-4.1-1.4 4.1-1.4L12 3Z" />
        <path d="m19 15 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" />
        <path d="M5 14l.9 2.6L8.5 17.5l-2.6.9L5 21l-.9-2.6-2.6-.9 2.6-.9L5 14Z" />
      </>
    ),
    more: (
      <>
        <circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
        <circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" />
      </>
    ),
  };
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {paths[icon]}
    </svg>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const isLogin = pathname === "/login";

  if (isLogin) return <div className="min-h-screen">{children}</div>;

  return (
    <div className="flex min-h-screen">
      {/* --shell-top is 0 unless a bar is pinned above the shell (demo banner). */}
      <aside className="sticky top-[var(--shell-top)] hidden h-[calc(100vh-var(--shell-top))] w-48 shrink-0 flex-col overflow-y-auto border-r border-[var(--border)] bg-[var(--surface)] md:flex">
        <Link href="/" className="flex items-center gap-2.5 px-3 pb-4 pt-6">
          <span className="grid h-8 w-8 place-items-center rounded-[var(--radius)] bg-[var(--accent)] text-xs font-bold text-[#0b1220]">
            E
          </span>
          <span className="brand-wordmark">
            Exercise OS
          </span>
        </Link>

        <div className="px-2.5 pb-5">
          <Link href="/workouts/new" className="btn btn-primary w-full text-sm">
            <NavGlyph icon="log" className="h-4 w-4" />
            Log activity
          </Link>
        </div>

        <nav className="flex flex-1 flex-col px-2" aria-label="Primary">
          {primaryNavGroups.map((group, index) => (
            <div
              key={group.items.map((item) => item.href).join("-")}
              className={index === 0 ? "flex flex-col gap-0.5" : "mt-3 flex flex-col gap-0.5"}
            >
              {group.items.map((item) => {
                const active = isActive(pathname, item);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={[
                      "flex items-center gap-2.5 rounded-[var(--radius)] px-2.5 py-2 text-[0.8125rem] font-medium transition-colors",
                      active
                        ? "nav-rail-active"
                        : "text-[var(--muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]",
                    ].join(" ")}
                  >
                    <NavGlyph icon={item.icon} />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky so a long page keeps its top bar; --app-header-h tracks this
            height so sticky step headers can sit directly beneath it. The
            padding lets the bar's background cover the status-bar strip while
            its contents still sit below the notch. */}
        <header className="sticky top-[var(--shell-top)] z-30 flex h-[var(--app-header-h)] items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-3 pt-[var(--safe-top)] md:hidden">
          <Link href="/" className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-[var(--radius)] bg-[var(--accent)] text-[0.65rem] font-bold text-[#0b1220]">
              E
            </span>
            <span className="brand-wordmark text-base">Exercise OS</span>
          </Link>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
          >
            Menu
          </button>
        </header>

        {menuOpen ? (
          <div className="sticky top-[calc(var(--shell-top)+var(--app-header-h))] z-20 border-b border-[var(--border)] bg-[var(--surface)] p-2.5 md:hidden">
            <nav className="grid grid-cols-2 gap-1.5">
              {primaryNavGroups.flatMap((group) => group.items).map((item) => {
                const active = isActive(pathname, item);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={[
                      "btn btn-sm justify-start gap-2",
                      active ? "btn-primary" : "btn-ghost",
                    ].join(" ")}
                  >
                    <NavGlyph icon={item.icon} className="h-3.5 w-3.5" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        ) : null}

        {/* Bottom padding lives in .page-shell, which clears the fixed tab bar
            below. A Tailwind pb-* here would lose to it in the cascade. */}
        <main className="page-shell mx-auto w-full max-w-[var(--content-max)] flex-1">
          {children}
        </main>

        <nav
          className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border)] bg-[var(--surface)] pb-[env(safe-area-inset-bottom)] md:hidden"
          aria-label="Mobile"
        >
          <ul className="grid grid-cols-5">
            {mobileNav.map((item) => {
              const active = isActive(pathname, item);
              const isLog = item.icon === "log";
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={[
                      "flex flex-col items-center gap-0.5 px-1 py-2 text-[0.65rem] font-semibold",
                      active
                        ? "bg-[var(--accent-muted)] text-[var(--foreground)]"
                        : isLog
                          ? "text-[var(--accent)]"
                          : "text-[var(--muted)]",
                    ].join(" ")}
                  >
                    <NavGlyph
                      icon={item.icon}
                      className={isLog ? "h-5 w-5" : "h-4 w-4"}
                    />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}
