/**
 * Login safety rules. Pure — the throttle keeps its state in a Map the caller
 * owns, and takes the clock as an argument, so both are testable.
 */

/** Failed attempts allowed per client within the window. */
export const MAX_LOGIN_FAILURES = 5;
/** Window and lockout length. */
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export type ThrottleEntry = { failures: number; firstFailureAt: number };
export type ThrottleState = Map<string, ThrottleEntry>;

function live(state: ThrottleState, key: string, now: number) {
  const entry = state.get(key);
  if (entry && now - entry.firstFailureAt >= LOGIN_WINDOW_MS) {
    state.delete(key);
    return undefined;
  }
  return entry;
}

/** Seconds until this client may try again, or 0 when it may try now. */
export function lockedForSeconds(state: ThrottleState, key: string, now: number) {
  const entry = live(state, key, now);
  if (!entry || entry.failures < MAX_LOGIN_FAILURES) return 0;
  return Math.ceil((entry.firstFailureAt + LOGIN_WINDOW_MS - now) / 1000);
}

/** Record a failed attempt; returns attempts left before lockout. */
export function recordLoginFailure(state: ThrottleState, key: string, now: number) {
  const entry = live(state, key, now) ?? { failures: 0, firstFailureAt: now };
  entry.failures += 1;
  state.set(key, entry);
  return Math.max(0, MAX_LOGIN_FAILURES - entry.failures);
}

export function clearLoginFailures(state: ThrottleState, key: string) {
  state.delete(key);
}

/**
 * Where to go after signing in. Only same-app paths: "/plans/3" is fine;
 * "//evil.example", "https://…", "/\\evil" and anything odd fall back to "/".
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw) return "/";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f\\]/.test(raw)) return "/";
  if (raw === "/login" || raw.startsWith("/login/") || raw.startsWith("/login?")) return "/";
  return raw;
}
