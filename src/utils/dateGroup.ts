/** The heading an item sits under, by the calendar day it was last changed. */
export function dateGroup(timestamp: number, now = new Date()): string {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysAgo = (n: number) => new Date(midnight).setDate(midnight.getDate() - n);
  if (timestamp >= midnight.getTime()) return "Today";
  if (timestamp >= daysAgo(1)) return "Yesterday";
  if (timestamp >= daysAgo(7)) return "Last 7 days";
  const date = new Date(timestamp);
  return date.toLocaleDateString(undefined, {
    month: "long",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}
