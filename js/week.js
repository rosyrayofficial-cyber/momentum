// "Last 7 days", at the top of Profile: what got done. Nothing is counted as zero,
// and a quiet week is never drawn as a row of empty bars.

import { $ } from './ui.js?v=26';
import * as store from './store.js?v=26';
import { dayKey, daysAgo } from './days.js?v=26';

const NS = 'http://www.w3.org/2000/svg';
const make = (name, attributes, text) => {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text) node.textContent = text;
  return node;
};
const weekday = (date, style) => date.toLocaleDateString('en-GB', { weekday: style });

function chart(days, minutes) {
  const most = Math.max(10, ...minutes);
  const nodes = days.flatMap((date, i) => {
    const tall = Math.round(78 * minutes[i] / most);
    const x = 8 + i * 40;
    const bar = make('rect', { x, y: 98 - Math.max(tall, 3), width: 24, height: Math.max(tall, 3), rx: Math.min(8, Math.max(tall, 3) / 2), class: tall ? '' : 'none' });
    const label = make('text', { x: x + 12, y: 114 }, weekday(date, 'short'));
    return tall ? [bar, label, make('text', { x: x + 12, y: 92 - tall }, String(minutes[i]))] : [bar, label];
  });
  $('chart').replaceChildren(...nodes);
  $('chart').setAttribute('aria-label', `Minutes on the timer, last seven days: ${days.map((date, i) => `${weekday(date, 'long')} ${minutes[i]}`).join(', ')}.`);
}

export function renderWeek() {
  const days = [6, 5, 4, 3, 2, 1, 0].map((back) => daysAgo(back));
  const keys = days.map(dayKey);
  const since = new Date(days[0].getFullYear(), days[0].getMonth(), days[0].getDate()).getTime();
  const sessions = store.countedSessions().filter((session) => keys.includes(dayKey(new Date(session.started_at))));
  const finished = store.finishedSince(since);
  const minutes = keys.map((key) => Math.round(sessions
    .filter((session) => dayKey(new Date(session.started_at)) === key)
    .reduce((sum, session) => sum + (session.actual_minutes ?? 0), 0)));
  const active = new Set([
    ...sessions.map((session) => dayKey(new Date(session.started_at))),
    ...finished.map((task) => dayKey(new Date(task.field_times.status))),
  ]).size;
  const total = minutes.reduce((a, b) => a + b, 0);

  const stat = (id, count, one, many) => {
    $(id).parentElement.hidden = !count;
    $(id).textContent = count;
    $(`${id}-label`).textContent = count === 1 ? one : many;
  };
  stat('stat-minutes', total, 'minute', 'minutes');
  stat('stat-done', finished.length, 'task finished', 'tasks finished');
  stat('stat-days', active, 'active day', 'active days');
  $('stats').hidden = !active;
  $('chart').toggleAttribute('hidden', !total);
  chart(days, minutes);
  $('week-empty').hidden = active > 0;
}
