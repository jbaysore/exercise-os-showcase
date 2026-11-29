/**
 * Sandbox demo mode. Active only when PRAXIS_DEMO=1, which is set by the demo
 * launcher for both `next build` and `next start`. Production never sets it, so
 * every branch guarded by `isDemoMode()` is inert outside the sandbox process.
 *
 * The flag is read as a literal `process.env.PRAXIS_DEMO` so Next can inline it
 * into the Edge proxy bundle at build time — the Edge runtime has no live env.
 * Keep this module free of `node:` imports for the same reason; filesystem
 * helpers live in demo-paths.ts.
 *
 * Keep port / path / frame-ancestors aligned with demo/config.mjs.
 */

export function isDemoMode(): boolean {
  return process.env.PRAXIS_DEMO === "1";
}

/** Funnel mount and Next basePath for the demo build. */
export const DEMO_PATH_PREFIX =
  process.env.DEMO_PATH_PREFIX?.trim() || "/praxis-demo";

const FUNNEL_HOST =
  process.env.DEMO_FUNNEL_HOST?.trim() || "demo.example";

/** Origins allowed to iframe the demo (CSP frame-ancestors). */
export function demoFrameAncestors(): string[] {
  return [
    "'self'",
    `https://${FUNNEL_HOST}`,
    "http://127.0.0.1:3850",
    "http://localhost:3850",
  ];
}

export function demoCspFrameAncestorsHeader(): string {
  return `frame-ancestors ${demoFrameAncestors().join(" ")}`;
}

/**
 * Live outbound providers are off in the sandbox. The launcher also clears the
 * credentials and forces SYNC_SCHEDULE_ENABLED=false; this is the in-app stop
 * so a guest clicking "Sync now" can never open a socket to Garmin or Hevy.
 */
export function assertLiveIntegrationsDisabled(action: string): never | void {
  if (!isDemoMode()) return;
  throw new Error(
    `Demo sandbox: ${action} is disabled. Live provider connections are not available here.`,
  );
}
