/**
 * When a price was read: the time for today, the date for an older one, so a
 * price from last week never looks like today's. Null when it is not known.
 */
export function priceDateLabel(
  iso: string | undefined,
  tag: string,
  now: Date = new Date()
): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  if (at.toDateString() === now.toDateString()) {
    return at.toLocaleTimeString(tag, { hour: "2-digit", minute: "2-digit" });
  }
  return at.toLocaleDateString(tag, {
    day: "numeric",
    month: "long",
    ...(at.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}
