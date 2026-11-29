/**
 * Demo-process runtime: uptime/idle tracking and the periodic sandbox reset.
 *
 * Guests write real rows into the demo database. Rather than trying to make
 * every surface read-only, the sandbox is disposable: the process exits with
 * code 42 once it has been up long enough AND nobody is mid-session, and the
 * watchdog in demo/start-demo.ps1 deletes the database and reseeds it. Waiting
 * for an idle window means a reset never lands in the middle of a guest's click.
 *
 * Node runtime only — started from instrumentation.ts when PRAXIS_DEMO=1.
 */

export const RESET_EXIT_CODE = 42;

function envNumber(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw >= 0 ? raw : fallback;
}

export function resetAfterHours(): number {
  return envNumber("DEMO_RESET_HOURS", 6);
}

export function resetIdleSeconds(): number {
  return envNumber("DEMO_RESET_IDLE_SECONDS", 90);
}

const startedAt = Date.now();
let lastRequestAt = Date.now();

/** Called from the health route and the root layout — the two paths every hit crosses. */
export function noteDemoRequest() {
  lastRequestAt = Date.now();
}

export function demoRuntimeSnapshot() {
  return {
    startedAt: new Date(startedAt).toISOString(),
    lastRequestAt: new Date(lastRequestAt).toISOString(),
    uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
    idleSeconds: Math.floor((Date.now() - lastRequestAt) / 1000),
    resetAfterHours: resetAfterHours(),
    resetIdleSeconds: resetIdleSeconds(),
  };
}

export function startDemoRuntime(): void {
  const hours = resetAfterHours();
  if (!(hours > 0)) {
    console.log("[demo] periodic reset disabled (DEMO_RESET_HOURS=0)");
    return;
  }
  const idle = resetIdleSeconds();
  console.log(
    `[demo] periodic reset armed: after ${hours}h uptime once idle >= ${idle}s`,
  );

  const timer = setInterval(() => {
    const uptimeHours = (Date.now() - startedAt) / 3_600_000;
    const idleSeconds = (Date.now() - lastRequestAt) / 1000;
    if (uptimeHours >= hours && idleSeconds >= idle) {
      console.log(
        `[demo] scheduled reset after ${uptimeHours.toFixed(1)}h uptime — exiting ${RESET_EXIT_CODE} for a clean reseed`,
      );
      process.exit(RESET_EXIT_CODE);
    }
  }, 60_000);
  timer.unref?.();
}
