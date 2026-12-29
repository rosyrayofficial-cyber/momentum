// What got done: "This week" on Home, and on You the last 7 days and everything finished.
// Nothing is counted as zero, and a quiet week is never drawn as a row of empty bars.

import { $, el } from './ui.js?v=28';
import * as store from './store.js?v=28';
import { dayKey, daysAgo } from './days.js?v=28';

const NS = 'http://www.w3.org/2000/svg';
const LOGGED = 30;                       // finished tasks listed on You
const make = (name, attributes, text) => {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text) node.textContent = text;
  return node;
};
const weekday = (date, style) => date.toLocaleDateString('en-GB', { weekday: style });

export const startOfDay = (date = new Date()) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

export function durationText(minutes) {
  const whole = Math.max(1, Math.round(minutes));
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

// One bar a day. The small chart on Home has no numbers above its bars.
function chart(svg, days, minutes, { base, tall: most, numbers, least = 10, what = 'Minutes on the timer' }) {
  const top = Math.max(least, ...minutes);
  const nodes = days.flatMap((date, i) => {
    const tall = Math.round(most * minutes[i] / top);
    const x = 8 + i * 40;
    const bar = make('rect', { x, y: base - Math.max(tall, 3), width: 24, height: Math.max(tall, 3), rx: Math.min(4, Math.max(tall, 3) / 2), class: tall ? '' : 'none' });
    const label = make('text', { x: x + 12, y: base + 16 }, weekday(date, 'short'));
    return tall && numbers ? [bar, label, make('text', { x: x + 12, y: base - tall - 6 }, String(minutes[i]))] : [bar, label];
  });
  svg.replaceChildren(...nodes);
  svg.setAttribute('aria-label', `${what}, last seven days: ${days.map((date, i) => `${weekday(date, 'long')} ${minutes[i]}`).join(', ')}.`);
}

function lastSevenDays() {
  const days = [6, 5, 4, 3, 2, 1, 0].map((back) => daysAgo(back));
  const keys = days.map(dayKey);
  const sessions = store.countedSessions().filter((session) => keys.includes(dayKey(new Date(session.started_at))));
  const finished = store.finishedSince(startOfDay(days[0]));
  const minutes = keys.map((key) => Math.round(sessions
    .filter((session) => dayKey(new Date(session.started_at)) === key)
    .reduce((sum, session) => sum + (session.actual_minutes ?? 0), 0)));
  const active = new Set([
    ...sessions.map((session) => dayKey(new Date(session.started_at))),
    ...finished.map((task) => dayKey(new Date(task.field_times.status))),
  ]).size;
  return { days, minutes, finished, active, total: minutes.reduce((a, b) => a + b, 0) };
}

export function renderHomeWeek() {
  const { days, minutes, finished, total } = lastSevenDays();
  const done = finished.length && `${finished.length} done`;
  const time = total && durationText(total);
  $('home-week').textContent = done || time ? [done, time].filter(Boolean).join(' · ') : 'Starts with your first task.';
  // Home's bars are tasks finished, so finishing one shows, with or without the timer.
  const counts = days.map((date) => finished.filter((task) => dayKey(new Date(task.field_times.status)) === dayKey(date)).length);
  $('home-chart').toggleAttribute('hidden', !finished.length);
  chart($('home-chart'), days, counts, { base: 52, tall: 50, numbers: false, least: 3, what: 'Tasks finished' });
}

export function renderWeek() {
  const { days, minutes, finished, active, total } = lastSevenDays();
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
  chart($('chart'), days, minutes, { base: 98, tall: 78, numbers: true });
  $('week-empty').hidden = active > 0;
  renderLog();
}

function dayName(time) {
  const date = new Date(time);
  if (dayKey(date) === dayKey(new Date())) return 'Today';
  if (dayKey(date) === dayKey(daysAgo(1))) return 'Yesterday';
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

function figure(name, value) {
  const box = el('div');
  box.append(el('dt', '', name), el('dd', '', value));
  return box;
}

// Everything finished, newest first, with the time and the steps it took.
function renderLog() {
  const finished = store.finishedSince(0)
    .sort((a, b) => Date.parse(b.field_times.status) - Date.parse(a.field_times.status))
    .slice(0, LOGGED);
  $('log').hidden = !finished.length;
  $('log-list').replaceChildren(...finished.map((task) => {
    const item = el('li');
    item.append(el('p', 'label', dayName(task.field_times.status)), el('p', 'what', task.title));
    const minutes = store.minutesOn(task.id);
    const steps = store.stepsTicked(task);
    if (minutes || steps) {
      const figures = el('dl', 'figures');
      if (minutes) figures.append(figure('Time', durationText(minutes)));
      if (steps) figures.append(figure('Steps', String(steps)));
      item.append(figures);
    }
    return item;
  }));
}
