// Small helpers for "which day was that", always in the phone's own time zone.

export const dayKey = (date) => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

// Atlas's day ends at 03:00, so a late night still counts for the day it belongs to.
export const NIGHT = 3 * 3_600_000;
export const appDay = (now = Date.now()) => dayKey(new Date(now - NIGHT));
export function dayStart(now = Date.now()) {
  const date = new Date(now - NIGHT);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 3).getTime();
}

// The day a number of days before another. Noon avoids trouble when the clocks change.
export function daysAgo(count, from = new Date()) {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() - count, 12);
}
