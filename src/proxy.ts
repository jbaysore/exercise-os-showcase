import { NextResponse, type NextRequest } from "next/server";
import { authEnabled } from "@/lib/auth";
import { demoCspFrameAncestorsHeader, isDemoMode } from "@/lib/demo";
import {
  createSessionToken,
  isLoggedInFromRequest,
  sessionCookieOptions,
  SESSION_COOKIE,
} from "@/lib/session";

const PUBLIC_PATHS = new Set(["/login", "/api/auth"]);

function noStore(response: NextResponse) {
  response.headers.set(
    "Cache-Control",
    "no-store, no-cache, must-revalidate, max-age=0",
  );
  return response;
}

/** Redirect within the app so basePath (/praxis) is preserved — never origin-root. */
function redirectInApp(request: NextRequest, pathname: string, next?: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  if (next) url.searchParams.set("next", next);
  return noStore(NextResponse.redirect(url));
}

/**
 * Demo responses are framed by a demo host, so `frame-ancestors` replaces the
 * default same-origin framing posture. No X-Frame-Options is ever sent here —
 * it has no origin list and would block the Hub iframe outright.
 */
function applyDemoHeaders(response: NextResponse) {
  response.headers.set(
    "Content-Security-Policy",
    demoCspFrameAncestorsHeader(),
  );
  response.headers.set("X-Praxis-Mode", "demo");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.delete("X-Frame-Options");
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname: demoPathname } = request.nextUrl;

  // Sandbox demo: cookieless guest access. A password gate plus a SameSite=lax
  // cookie cannot survive Hub's cross-site iframe, and there is nothing to
  // protect — the demo holds only seeded fiction and resets on boot. Isolation,
  // not authentication, is the safety model. Production behaviour below is
  // untouched when PRAXIS_DEMO is unset.
  if (isDemoMode()) {
    if (
      demoPathname.startsWith("/_next") ||
      demoPathname.startsWith("/favicon") ||
      demoPathname.includes(".")
    ) {
      return applyDemoHeaders(NextResponse.next());
    }
    if (demoPathname === "/login" || demoPathname.startsWith("/login/")) {
      return applyDemoHeaders(redirectInApp(request, "/"));
    }
    return applyDemoHeaders(noStore(NextResponse.next()));
  }

  if (!authEnabled()) {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  const isPublic = PUBLIC_PATHS.has(pathname) || pathname.startsWith("/login");
  // Home IP / loopback / tailnet bypass password; cookie covers everyone else.
  const isLoggedIn = await isLoggedInFromRequest(request);

  if (!isLoggedIn && !isPublic) {
    return redirectInApp(request, "/login", pathname);
  }

  if (isLoggedIn && pathname === "/login") {
    return redirectInApp(request, "/");
  }

  const response = noStore(NextResponse.next());
  // Only refresh the cookie for password sessions — whitelisted IPs need none.
  if (isLoggedIn && request.cookies.get(SESSION_COOKIE)?.value) {
    response.cookies.set(
      SESSION_COOKIE,
      await createSessionToken(),
      sessionCookieOptions(),
    );
  }
  return response;
}

export const config = {
  // "/" must be listed separately: the negative-lookahead pattern below is
  // compiled as a required path segment, so it never matches the bare root.
  // Without it the Today page skipped the password gate entirely and the demo
  // served its landing page without frame-ancestors.
  matcher: ["/", "/((?!_next/static|_next/image).*)"],
};
