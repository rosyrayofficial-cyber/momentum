// Insights: this week's focus, what got finished, and what seems to work.

import { $, defineScreen, el } from './ui.js';
import * as store from './store.js';
import { openCapture } from './capture.js';
import { dayKey } from './days.js';
import { BADGES, ENOUGH, daysWithSessions, lastSevenDays, streakOf, whatWorks } from './records.js';

const dayName = (date, back) => (back === 0 ? 'Today' : back === 1 ? 'Yesterday'
  : date.toLocaleDateString('en-GB', { weekday: 'long' }));
const sessionsText = (count) => (count === 0 ? 'No sessions' : count === 1 ? '1 session' : `${count} sessions`);

// Shown, and marked as an example, until there's a real week to show.
const EXAMPLE = { minutes: [10, 5, 0, 15, 5, 20, 10], sessions: 9, finished: 3, run: 4 };

function chart(days, minutes, example) {
  const svg = $('chart');
  const make = (name, attributes, text) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (text) node.textContent = text;
    return node;
  };
  const most = Math.max(10, ...minutes);
  const nodes = [make('line', { x1: 0, x2: 280, y1: 100.5, y2: 100.5 })];
  days.forEach(({ date }, i) => {
    const tall = Math.round(82 * minutes[i] / most);
    const x = 8 + i * 40;
    if (tall) nodes.push(make('rect', { x, y: 100 - tall, width: 24, height: tall, rx: 6, class: i === 6 ? 'today-bar' : '' }));
    if (minutes[i]) nodes.push(make('text', { x: x + 12, y: 94 - tall }, String(minutes[i])));
    nodes.push(make('text', { x: x + 12, y: 115 }, date.toLocaleDateString('en-GB', { weekday: 'short' })));
  });
  svg.replaceChildren(...nodes);
  const said = days.map(({ date }, i) => `${date.toLocaleDateString('en-GB', { weekday: 'long' })} ${minutes[i]}`).join(', ');
  svg.setAttribute('aria-label', `${example ? 'Example. ' : ''}Focus minutes, last seven days: ${said}.`);
}

function render() {
  const sessions = store.doneSessions();
  const example = sessions.length === 0;
  const week = lastSevenDays(sessions).map((day, back) => ({ ...day, back }));
  const inWeek = new Set(week.map((day) => dayKey(day.date)));
  const recent = sessions.filter((session) => inWeek.has(dayKey(new Date(session.started_at))));
  const oldestFirst = [...week].reverse();
  const minutes = example ? EXAMPLE.minutes : oldestFirst.map(({ date }) => Math.round(recent
    .filter((session) => dayKey(new Date(session.started_at)) === dayKey(date))
    .reduce((sum, session) => sum + (session.actual_minutes ?? 0), 0)));

  const asking = store.prefs.get('weekly', true) && new Date().getDay() === store.prefs.get('weeklyDay', 1);
  $('weekly').hidden = !asking;

  $('screen-week').classList.toggle('is-example', example);
  $('example-note').hidden = !example;
  const run = example ? EXAMPLE.run : streakOf(daysWithSessions(sessions));
  const active = week.filter((day) => day.count).length;
  const finished = new Set(sessions.filter((session) => session.outcome === 'finished').map((session) => session.task_id));
  $('stat-minutes').textContent = minutes.reduce((a, b) => a + b, 0);
  $('stat-sessions').textContent = example ? EXAMPLE.sessions : recent.length;
  $('stat-done').textContent = example ? EXAMPLE.finished : finished.size;
  // A run is shown once there is one. A broken run is never mentioned.
  $('stat-days').textContent = run > 1 ? run : active;
  $('stat-days-label').textContent = run > 1 ? 'days in a row' : active === 1 ? 'active day this week' : 'active days this week';
  chart(oldestFirst, minutes, example);

  // Only today and the days with something in them: a column of empty days reads as failure.
  $('day-list').replaceChildren(...week.filter((day) => day.count || !day.back).map(({ date, count, back }) => {
    const row = el('li', count ? '' : 'quiet-day');
    row.append(el('span', 'day-name', dayName(date, back)), el('span', 'day-count', sessionsText(count)));
    return row;
  }));

  const badges = BADGES.filter((badge) => store.prefs.get(`badge-${badge.id}`, true) && badge.earned(sessions));
  $('badge-section').hidden = !store.prefs.get('badges', true) || !badges.length;
  $('badge-list').replaceChildren(...badges.map((badge) => el('li', 'badge', badge.name)));

  $('review-section').hidden = !store.prefs.get('review', true);
  const lines = whatWorks(sessions);
  $('review-list').replaceChildren(...lines.map((line) => el('li', 'finding', line)));
  $('review-note').textContent = lines.length
    ? 'This is only your own record, and some of it may be chance.'
    : sessions.length < ENOUGH
      ? `There isn’t enough to compare yet. It takes ${ENOUGH} sessions.`
      : 'Nothing stands out so far.';
}

export function setUpWeek() {
  defineScreen('week', render);
  $('weekly-add').addEventListener('click', () => openCapture());
}
