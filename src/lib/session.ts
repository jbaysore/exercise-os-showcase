import { SignJWT, jwtVerify } from "jose";
import type { NextRequest } from "next/server";
import { authEnabled, isRequestTrusted } from "@/lib/auth";

export const SESSION_COOKIE = "praxis_session";

function getSecretKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    // Fall back only when auth is disabled so local desktop still works.
    if (!authEnabled()) {
      return new TextEncoder().encode(
        "praxis-local-dev-secret-not-for-remote-use!!",
      );
    }
    throw new Error(
      "SESSION_SECRET must be set to a string of at least 32 characters when AUTH_PASSWORD is set",
    );
  }
  return new TextEncoder().encode(secret);
}

function cookieSecure() {
  return process.env.COOKIE_SECURE === "true";
}

export function sessionIdleMinutes(): number {
  const raw = Number(process.env.SESSION_IDLE_MINUTES);
  return Number.isFinite(raw) && raw > 0 ? raw : 60;
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: "lax" as const,
    path: "/",
  };
}

export async function createSessionToken(): Promise<string> {
  return new SignJWT({ isLoggedIn: true })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${sessionIdleMinutes()}m`)
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string | undefined | null,
): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    return payload.isLoggedIn === true;
  } catch {
    return false;
  }
}

export async function isLoggedInFromRequest(
  request: NextRequest,
): Promise<boolean> {
  if (!authEnabled()) return true;
  if (isRequestTrusted(request)) return true;
  return verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
}
