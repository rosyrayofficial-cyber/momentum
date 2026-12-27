// Small helpers for "which day was that", always in the phone's own time zone.

export const dayKey = (date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

// The day a number of days before another. Noon avoids trouble when the clocks change.
export function daysAgo(count, from = new Date()) {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() - count, 12);
}
