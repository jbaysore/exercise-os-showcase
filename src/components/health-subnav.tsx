"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const healthSections = [
  { href: "/health", label: "Overview" },
  { href: "/steps", label: "Steps" },
  { href: "/heart-rate", label: "Heart rate" },
  { href: "/sleep", label: "Sleep" },
  { href: "/nutrition", label: "Nutrition" },
  { href: "/weigh-ins", label: "Weigh-ins" },
  { href: "/metrics", label: "Body metrics" },
  { href: "/injuries", label: "Injuries" },
] as const;

export function HealthSubnav() {
  const pathname = usePathname();

  return (
    <nav aria-label="Health sections" className="toolbar !gap-2 !py-1.5">
      <div className="segment-track overflow-x-auto">
        {healthSections.map((section) => {
          const active =
            pathname === section.href || pathname.startsWith(`${section.href}/`);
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
