/** Format a stored timestamp for `<input type="datetime-local">`. */
export function toDatetimeLocalValue(value: string): string {
  if (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) &&
    !value.endsWith("Z") &&
    !/[+-]\d{2}:\d{2}$/.test(value)
  ) {
    return value.slice(0, 16);
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value.slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function splitDurationSeconds(total: number | null | undefined) {
  if (total == null) return { minutes: "", seconds: "" };
  return {
    minutes: String(Math.floor(total / 60)),
    seconds: String(total % 60),
  };
}
