import { NextResponse, type NextRequest } from "next/server";

/** In-app redirect that keeps Next basePath (/praxis) intact. */
export function redirectInApp(
  request: NextRequest,
  pathnameWithOptionalQuery: string,
) {
  const url = request.nextUrl.clone();
  const [pathname, query] = pathnameWithOptionalQuery.split("?");
  url.pathname = pathname || "/";
  url.search = query ? `?${query}` : "";
  return NextResponse.redirect(url);
}
