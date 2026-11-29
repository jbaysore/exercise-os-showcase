/** Format a stored mile value for display without changing stored precision. */
export function formatMiles(
  value: number | null | undefined,
  fallback = "—",
) {
  return value != null && Number.isFinite(value)
    ? `${value.toFixed(2)} mi`
    : fallback;
}
