export async function register() {
  // Only the Node server runtime — not the Edge middleware/proxy bundle.
  if (process.env.NEXT_RUNTIME === "edge") return;

  const { isDemoMode } = await import("@/lib/demo");

  if (isDemoMode()) {
    // Fail closed before anything opens a database or reads a secrets file.
    const { assertDemoIsolation } = await import("@/lib/demo-paths");
    const { resolveDbPath } = await import("@/lib/db");
    assertDemoIsolation(resolveDbPath());

    const { startDemoRuntime } = await import("@/lib/demo-runtime");
    startDemoRuntime();
    // The sandbox never talks to Garmin/Hevy/Cronometer, so the scheduled loop
    // is not started at all — not merely left without credentials.
    console.log("[demo] scheduled sync not started (sandbox demo mode)");
    return;
  }

  const { startScheduledSync } = await import("@/lib/scheduled-sync");
  startScheduledSync();
}
