import { NextResponse } from "next/server";
import { count } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { workouts } from "@/lib/db/schema";
import { isDemoMode } from "@/lib/demo";
import { demoRuntimeSnapshot, noteDemoRequest } from "@/lib/demo-runtime";

export const dynamic = "force-dynamic";

/**
 * Probe for a demo host: `<demoUrl>/api/demo/health`.
 * 200 + { status: "ok", mode: "demo" } when the sandbox is serving.
 * 404 outside demo mode so production never advertises a demo surface.
 */
export async function GET() {
  if (!isDemoMode()) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  noteDemoRequest();

  let seededWorkouts: number | null = null;
  try {
    seededWorkouts = getDb().select({ n: count() }).from(workouts).get()?.n ?? 0;
  } catch {
    // A database that will not open is worth reporting, not worth 500-ing on.
    seededWorkouts = null;
  }

  return NextResponse.json(
    {
      status: seededWorkouts === null ? "degraded" : "ok",
      mode: "demo",
      app: "praxis",
      seededWorkouts,
      ...demoRuntimeSnapshot(),
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
