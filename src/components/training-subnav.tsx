"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const sections = [
  { href: "/calendar", label: "Calendar", paths: ["/calendar"] },
  { href: "/workouts", label: "Logbook", paths: ["/workouts"] },
] as const;

export function TrainingSubnav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Training sections" className="toolbar !gap-2 !py-1.5">
      <div className="segment-track">
        {sections.map((section) => {
          const active = section.paths.some(
            (path) => pathname === path || pathname.startsWith(`${path}/`),
          );
          return (
            <Link
              key={section.href}
              href={section.href}
              aria-current={active ? "page" : undefined}
              className={active ? "segment-active" : undefined}
            >
              {section.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
