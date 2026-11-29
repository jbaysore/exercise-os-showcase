import Link from "next/link";

/** Build vs read-only schedule — shared by both plan routes. */
export function PlanModeSwitch({
  planId,
  current,
}: {
  planId: number;
  current: "build" | "schedule";
}) {
  return (
    <div className="segment-track">
      <Link
        href={`/plans/${planId}/build`}
        aria-current={current === "build" ? "page" : undefined}
        className={current === "build" ? "segment-active" : undefined}
      >
        Build
      </Link>
      <Link
        href={`/plans/${planId}`}
        aria-current={current === "schedule" ? "page" : undefined}
        className={current === "schedule" ? "segment-active" : undefined}
      >
        Schedule
      </Link>
    </div>
  );
}
