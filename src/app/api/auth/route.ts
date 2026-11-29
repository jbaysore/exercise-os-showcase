import { NextResponse } from "next/server";
import { authEnabled, clientIpFromHeaders, verifyPassword } from "@/lib/auth";
import {
  createSessionToken,
  sessionCookieOptions,
  SESSION_COOKIE,
} from "@/lib/session";
import { recordAuditEvent } from "@/lib/audit";
import {
  clearLoginFailures,
  lockedForSeconds,
  recordLoginFailure,
  type ThrottleState,
} from "@/lib/login-guard";

/**
 * Failed attempts per client, in memory. Funnel makes this page reachable
 * from the internet, so repeated guesses get locked out for a while; a
 * restart clears it, which is fine for a single-user app.
 */
const failures: ThrottleState = new Map();

export async function POST(request: Request) {
  if (!authEnabled()) {
    return NextResponse.json({ ok: true, authDisabled: true });
  }

  const client = clientIpFromHeaders(request.headers);
  const now = Date.now();
  const wait = lockedForSeconds(failures, client, now);
  if (wait > 0) {
    return NextResponse.json(
      { error: "Too many attempts", retryAfterSeconds: wait },
      { status: 429, headers: { "Retry-After": String(wait) } },
    );
  }

  let password = "";
  try {
    const body = (await request.json()) as { password?: unknown };
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  if (!password || !verifyPassword(password)) {
    const attemptsLeft = recordLoginFailure(failures, client, now);
    recordAuditEvent({
      action: "auth.login_failed",
      entityType: "auth",
      entityId: "session",
      summary: "Failed login attempt",
      metadataJson: JSON.stringify({ client, attemptsLeft }),
    });
    return NextResponse.json(
      { error: "Invalid password", attemptsLeft },
      { status: 401 },
    );
  }

  clearLoginFailures(failures, client);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(
    SESSION_COOKIE,
    await createSessionToken(),
    sessionCookieOptions(),
  );
  recordAuditEvent({
    action: "auth.login",
    entityType: "auth",
    entityId: "session",
    summary: "Signed in",
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", {
    ...sessionCookieOptions(),
    maxAge: 0,
  });
  if (authEnabled()) {
    recordAuditEvent({
      action: "auth.logout",
      entityType: "auth",
      entityId: "session",
      summary: "Signed out",
    });
  }
  return response;
}
