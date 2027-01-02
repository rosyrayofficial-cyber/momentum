// Days with progress and the gentle streak. A day counts after one done step, one finished task or
// a timer of five minutes. It ends at 03:00, so late nights count. Two rest days a week are
// forgiven, and nothing is ever said about a missed one.

import * as store from './store.js?v=50';
import { NIGHT, appDay, dayKey, daysAgo } from './days.js?v=50';

const RESTS = 2;                                  // a week, Monday to Sunday

const dayOf = (time) => appDay(Date.parse(time));
export const today = (now = Date.now()) => daysAgo(0, new Date(now - NIGHT));
export const monday = (date) => daysAgo((date.getDay() + 6) % 7, date);

// How much got done each day: one for each step ticked off, and one for a finished task that had
// none ticked that day.
export function doneByDay() {
  const count = new Map();
  const add = (day) => count.set(day, (count.get(day) ?? 0) + 1);
  const finished = store.finishedSince(0);
  for (const task of [...finished, ...store.openTasks(), ...store.parkedTasks()]) {
    const days = (task.substeps ?? []).filter((step) => step.done && step.done_at).map((step) => dayOf(step.done_at));
    days.forEach(add);
    if (task.status === 'done' && !days.includes(dayOf(task.field_times.status))) add(dayOf(task.field_times.status));
  }
  return count;
}

// Every day with progress, ever. Kept on the phone too, so deleting a task never takes a day away.
export function progressDays() {
  const kept = store.prefs.get('days', []);
  const days = new Set([...kept, ...doneByDay().keys()]);
  for (const session of store.endedSessions()) {
    if (session.actual_minutes >= 5) days.add(dayOf(session.started_at));
  }
  if (days.size !== kept.length) store.prefs.set('days', [...days]);
  return days;
}

// How many days with progress are in the run that ends today, and which days in it were rest days.
// Today only counts once something is done, and never breaks the run.
export function streak(days, now = Date.now()) {
  let date = today(now);
  let count = days.has(dayKey(date)) ? 1 : 0;
  const rested = new Set();
  let resting = [];
  const used = new Map();
  for (date = daysAgo(1, date); ; date = daysAgo(1, date)) {
    const day = dayKey(date);
    if (days.has(day)) {
      count += 1;
      for (const rest of resting) rested.add(rest);
      resting = [];
      continue;
    }
    const week = dayKey(monday(date));
    used.set(week, (used.get(week) ?? 0) + 1);
    if (used.get(week) > RESTS) return { count, rested };
    resting.push(day);
  }
}
