// What the Week screen and the streak are worked out from. Nothing here is stored:
// it is all counted again from the sessions each time.

import { dayKey, daysAgo } from './days.js';

const sessionDay = (session) => dayKey(new Date(session.started_at));
const movedOn = (session) => session.outcome === 'finished' || session.outcome === 'progressed';

// ---------- The last seven days ----------

export function lastSevenDays(sessions, now = new Date()) {
  return Array.from({ length: 7 }, (_, back) => {
    const date = daysAgo(back, now);
    return { date, count: sessions.filter((session) => sessionDay(session) === dayKey(date)).length };
  });
}

// ---------- Streak ----------

const monday = (date) => dayKey(daysAgo((date.getDay() + 6) % 7, date));

// Days with a session, counting back. One missed day a week is free.
export function streakOf(days, now = new Date()) {
  const forgiven = new Set();
  let count = 0;
  let back = days.has(dayKey(daysAgo(0, now))) ? 0 : 1;      // today isn't over yet
  for (;; back++) {
    const date = daysAgo(back, now);
    if (days.has(dayKey(date))) { count++; continue; }
    if (forgiven.has(monday(date))) return count;
    forgiven.add(monday(date));
  }
}

export const daysWithSessions = (sessions) => new Set(sessions.map(sessionDay));

// ---------- Badges: only your own firsts, and only once earned ----------

export const BADGES = [
  { id: 'first', name: 'First finished task', earned: (sessions) => sessions.some((s) => s.outcome === 'finished') },
  { id: 'ten', name: 'Ten sessions', earned: (sessions) => sessions.length >= 10 },
  { id: 'week', name: 'Seven days with a session', earned: (sessions) => daysWithSessions(sessions).size >= 7 },
];

// ---------- What seems to work for you ----------

export const ENOUGH = 10;       // sessions before anything is compared
const GROUP = 3;                // and at least this many on each side

const TIMES = { morning: 'In the morning', afternoon: 'In the afternoon', evening: 'In the evening', night: 'At night' };
const CONDITIONS = [
  { of: (s) => s.time_of_day, label: (key) => TIMES[key], others: 'At other times' },
  { of: (s) => (s.cue_used ? 'yes' : 'no'), label: (key) => (key === 'yes' ? 'With a plan' : 'Without a plan'), others: 'Otherwise' },
  { of: (s) => (s.sound_on ? 'yes' : 'no'), label: (key) => (key === 'yes' ? 'With sound' : 'Without sound'), others: 'Otherwise' },
];

// Plain counts from the person's own record. No claim about why.
export function whatWorks(sessions) {
  if (sessions.length < ENOUGH) return [];
  const lines = [];
  for (const condition of CONDITIONS) {
    const tally = (list) => ({ n: list.length, moved: list.filter(movedOn).length });
    const sides = [...new Set(sessions.map(condition.of))].filter((key) => condition.label(key)).map((key) => {
      const inside = tally(sessions.filter((s) => condition.of(s) === key));
      const outside = tally(sessions.filter((s) => condition.of(s) !== key));
      return { key, inside, outside, lead: inside.moved / inside.n - outside.moved / outside.n };
    }).filter((side) => side.inside.n >= GROUP && side.outside.n >= GROUP && side.lead > 0);
    const best = sides.sort((a, b) => b.lead - a.lead)[0];
    if (!best) continue;
    lines.push(`${condition.label(best.key)}: ${best.inside.moved} of ${best.inside.n} sessions moved a task on. `
      + `${condition.others}: ${best.outside.moved} of ${best.outside.n}.`);
  }
  return lines;
}
