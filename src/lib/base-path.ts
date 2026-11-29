/** Public URL prefix when Funnel-mounted (empty for local `npm run dev`). */
export function basePath(): string {
  const raw =
    process.env.NEXT_PUBLIC_PRAXIS_BASE_PATH?.trim() ||
    process.env.PRAXIS_BASE_PATH?.trim() ||
    "";
  if (!raw) return "";
  return raw.startsWith("/") ? raw.replace(/\/$/, "") : `/${raw.replace(/\/$/, "")}`;
}

/** Prefix an app path with basePath. Leaves absolute URLs untouched. */
export function withBasePath(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) return path;
  const base = basePath();
  return base ? `${base}${path}` : path;
}
