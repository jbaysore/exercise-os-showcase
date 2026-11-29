/** Only supported activity/calendar routes may be used by a detail-page back link. */
export function safeActivityReturnTo(value: string | string[] | undefined, fallback = "/workouts") {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u0020]/.test(value)) return fallback;
  try {
    const url = new URL(value, "http://praxis.local");
    if (url.origin !== "http://praxis.local") return fallback;
    if (url.pathname !== "/calendar" && url.pathname !== "/workouts" && !url.pathname.startsWith("/workouts/")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export function activityReturnLabel(returnTo: string) {
  return returnTo.split(/[?#]/)[0] === "/calendar" ? "← Calendar" : "← Activities";
}

export function withActivityReturnTo(target: string, returnTo: string) {
  const [path, hash] = target.split("#");
  return `${path}${path.includes("?") ? "&" : "?"}returnTo=${encodeURIComponent(returnTo)}${hash ? `#${hash}` : ""}`;
}
