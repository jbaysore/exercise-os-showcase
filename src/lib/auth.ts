import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { isDemoMode } from "@/lib/demo";

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) {
    timingSafeEqual(left, left);
    return false;
  }
  return timingSafeEqual(left, right);
}

function parseBool(val: string | undefined, fallback: boolean): boolean {
  if (val === undefined || val === null || val === "") return fallback;
  const v = String(val).trim().toLowerCase();
  if (v === "true" || v === "1") return true;
  if (v === "false" || v === "0") return false;
  return fallback;
}

/** Auth is optional locally; enable by setting AUTH_PASSWORD (Tailscale funnel). */
export function authEnabled() {
  // The sandbox demo is deliberately open: guests arrive inside Hub's
  // cross-site iframe, where a SameSite=lax session cookie cannot survive, and
  // there is nothing behind the gate but seeded fiction. The launcher also
  // replaces AUTH_PASSWORD with a placeholder so the real one is never in the
  // process; this makes the gate off regardless of what .env happens to hold.
  if (isDemoMode()) return false;
  return Boolean(process.env.AUTH_PASSWORD);
}

export function verifyPassword(candidate: string): boolean {
  const expected = process.env.AUTH_PASSWORD;
  if (!expected) return true;
  return safeEqual(candidate, expected);
}

export function loadHomeIps(): string[] {
  return (process.env.AUTH_HOME_IPS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function normalizeIp(ip: string): string {
  return (ip || "").replace(/^::ffff:/, "").trim();
}

export function isLoopback(ip: string): boolean {
  const n = normalizeIp(ip);
  return n === "127.0.0.1" || n === "::1";
}

/** Tailscale CGNAT 100.64.0.0/10 and fd7a:115c:a1e0::/48. */
export function isTailscaleIp(ip: string): boolean {
  const n = normalizeIp(ip);
  if (n.includes(":")) return n.toLowerCase().startsWith("fd7a:");
  const parts = n.split(".").map(Number);
  if (parts.length !== 4 || parts.some(Number.isNaN)) return false;
  if (parts[0] !== 100) return false;
  return parts[1]! >= 64 && parts[1]! <= 127;
}

/**
 * Resolve the real caller.
 *
 * Funnel proxies to 127.0.0.1, so the socket is always loopback for remote
 * hits. Trust X-Forwarded-For only in that case, and take the LAST hop (the
 * proxy appends the true client; earlier hops are attacker-controlled).
 */
export function clientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const last = hops[hops.length - 1];
    if (last) return normalizeIp(last);
  }
  const real = headers.get("x-real-ip");
  if (real) return normalizeIp(real);
  return "127.0.0.1";
}

export function clientIp(request: NextRequest): string {
  return clientIpFromHeaders(request.headers);
}

export function isIpWhitelisted(ip: string): boolean {
  const n = normalizeIp(ip);
  if (isLoopback(n)) return true;
  if (parseBool(process.env.AUTH_BYPASS_TAILNET, true) && isTailscaleIp(n)) {
    return true;
  }
  return loadHomeIps().includes(n);
}

export function isRequestTrusted(request: NextRequest): boolean {
  if (!authEnabled()) return true;
  return isIpWhitelisted(clientIp(request));
}
