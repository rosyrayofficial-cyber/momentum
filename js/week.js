// "Your week": the steps done this week, what got finished, and one true thing about how you work.
// Only good or neutral facts: nothing about what was missed, and no number that is zero.

import { $, closeSheet, defineScreen, el, note, openSheet, refresh, show } from './ui.js?v=31';
import * as store from './store.js?v=31';
import { mailtoFor } from './core.js?v=31';
import { appDay, dayKey, dayStart, daysAgo } from './days.js?v=31';
import { doneByDay, monday, progressDays, streak, today } from './streak.js?v=31';
import { offerReminders } from './reminders.js?v=31';
import { pushState } from './push.js?v=31';
import { sayTime } from './when.js?v=31';

const NS = 'http://www.w3.org/2000/svg';
const LOGGED = 30;                       // finished tasks listed
const make = (name, attributes, text) => {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text) node.textContent = text;
  return node;
};
const weekday = (date, style) => date.toLocaleDateString('en-GB', { weekday: style });
const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export function durationText(minutes) {
  const whole = Math.max(1, Math.round(minutes));
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (!hours) return `${rest} min`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

// Monday to Sunday, the week a date is in, counted back by whole weeks.
const weekOf = (back = 0) => {
  const start = monday(today());
  return Array.from({ length: 7 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i - back * 7, 12));
};
const sum = (counts, days) => days.reduce((all, date) => all + (counts.get(dayKey(date)) ?? 0), 0);

// One bar a day.
function chart(svg, days, values) {
  const top = Math.max(4, ...values);
  const nodes = days.flatMap((date, i) => {
    const tall = Math.round(78 * values[i] / top);
    const x = 8 + i * 40;
    const bar = make('rect', { x, y: 98 - Math.max(tall, 3), width: 24, height: Math.max(tall, 3), rx: Math.min(4, Math.max(tall, 3) / 2), class: tall ? '' : 'none' });
    const label = make('text', { x: x + 12, y: 114 }, weekday(date, 'narrow'));
    return tall ? [bar, label, make('text', { x: x + 12, y: 92 - tall }, String(values[i]))] : [bar, label];
  });
  svg.replaceChildren(...nodes);
  svg.setAttribute('aria-label', `Steps done each day this week: ${days.map((date, i) => `${weekday(date, 'long')} ${values[i]}`).join(', ')}.`);
}

function rangeText(days) {
  const short = (date) => date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  const [first] = days;
  const last = days.at(-1);
  return first.getMonth() === last.getMonth() ? `${first.getDate()}–${short(last)}` : `${short(first)} – ${short(last)}`;
}

// When most steps get done, said only once there is enough to go on.
function noticed() {
  if (progressDays().size < 14) return '';
  const since = dayStart() - 28 * 86_400_000;
  const times = [...store.openTasks(), ...store.parkedTasks(), ...store.finishedSince(since)]
    .flatMap((task) => task.substeps ?? [])
    .filter((step) => step.done && Date.parse(step.done_at) >= since)
    .map((step) => new Date(step.done_at).getHours());
  if (times.length < 20) return '';
  const parts = [['before 11:00', (hour) => hour >= 4 && hour < 11], ['between 11:00 and 17:00', (hour) => hour >= 11 && hour < 17], ['after 17:00', (hour) => hour >= 17 || hour < 4]];
  const most = parts.map(([words, fits]) => [words, times.filter(fits).length]).sort((a, b) => b[1] - a[1])[0];
  return most[1] * 2 >= times.length ? `Most of your steps happen ${most[0]}.` : '';
}

// One gap in a run can be filled in: there was something the day before, nothing yesterday.
const canRepair = (days) => store.prefs.get('streak', true) && days.has(dayKey(daysAgo(2, today()))) && !days.has(dayKey(daysAgo(1, today())))
  && store.prefs.get('repaired') !== dayKey(monday(today()));

export function renderWeek() {
  const days = weekOf();
  const counts = doneByDay();
  const values = days.map((date) => counts.get(dayKey(date)) ?? 0);
  const steps = sum(counts, days);
  const all = progressDays();
  const starts = days[0].setHours(3, 0, 0, 0);
  const finished = store.finishedSince(starts).length;
  const minutes = store.countedSessions()
    .filter((session) => Date.parse(session.started_at) >= starts)
    .reduce((total, session) => total + (session.actual_minutes ?? 0), 0);
  const before = sum(counts, weekOf(1));

  $('week-range').textContent = rangeText(days);
  const timed = minutes >= 1 && `${durationText(minutes)} on the timer`;
  $('week-big').textContent = steps ? `${plural(steps, 'step')} done` : timed || 'A fresh week';
  $('week-sub').textContent = [
    finished && plural(finished, 'task finished', 'tasks finished'),
    steps > 0 && timed,
    before && steps > before && `${plural(steps - before, 'more step', 'more steps')} than last week`,
  ].filter(Boolean).join(' · ');
  $('chart').toggleAttribute('hidden', !steps);
  if (steps) chart($('chart'), days, values);
  $('week-empty').hidden = steps > 0;

  const { count } = streak(all);
  const best = Math.max(count, store.prefs.get('best', 0));
  $('week-total').textContent = store.prefs.get('streak', true) && all.size > 1
    ? `${all.size} days with progress${best > 1 ? ` · best run ${best} days` : ''}` : '';
  $('yesterday').hidden = !canRepair(all);
  const fact = noticed();
  $('noticed').hidden = !fact;
  $('noticed-text').textContent = fact;
  $('monday-first').hidden = !store.openTasks().length;
  renderLog();
}

function repair() {
  const days = progressDays();
  if (!canRepair(days)) return;
  store.prefs.set('days', [...days, dayKey(daysAgo(1, today()))]);
  store.prefs.set('repaired', dayKey(monday(today())));
  renderWeek();
  note('week-note', 'Counted.');
}

// ---------- Monday's first thing ----------

function pickMonday() {
  const list = $('monday-list');
  list.replaceChildren(...store.openTasks().slice(0, 8).map((task) => {
    const button = el('button', 'secondary', task.title);
    button.type = 'button';
    button.addEventListener('click', () => {
      const start = monday(today());
      const at = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7, 9);
      store.updateTask(store.findTask(task.id), { remind_at: at.toISOString() });
      closeSheet();
      renderWeek();
      note('week-note', `${sayTime(at)}: ${task.title}.`);
      if (pushState() !== 'on') offerReminders();
    });
    return button;
  }));
  openSheet('sheet-monday');
}

// ---------- Finished ----------

function dayName(time) {
  const date = new Date(time);
  if (appDay(date.getTime()) === appDay()) return 'Today';
  if (appDay(date.getTime()) === dayKey(daysAgo(1, today()))) return 'Yesterday';
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

function figures(task) {
  const minutes = store.minutesOn(task.id);
  const steps = store.stepsTicked(task);
  return [minutes && durationText(minutes), steps && plural(steps, 'step'), store.draftOf(task.id) && 'draft kept'].filter(Boolean).join(' · ');
}

// Everything finished, newest first. A tap shows it, with what was written for it.
function renderLog() {
  const finished = store.finishedSince(0)
    .sort((a, b) => Date.parse(b.field_times.status) - Date.parse(a.field_times.status))
    .slice(0, LOGGED);
  $('log').hidden = !finished.length;
  $('log-list').replaceChildren(...finished.map((task) => {
    const item = el('li');
    const button = el('button', 'log-row');
    button.type = 'button';
    const words = el('span', 'words');
    words.append(el('span', 'what', task.title), el('span', 'meta', figures(task)));
    button.append(words, el('span', 'label', dayName(task.field_times.status)));
    button.addEventListener('click', () => openFinished(task.id));
    item.append(button);
    return item;
  }));
}

let shown = null;               // the finished task in the sheet

function openFinished(id) {
  const task = store.findTask(id);
  if (!task) return;
  shown = id;
  $('finished-heading').textContent = task.title;
  $('finished-when').textContent = [`Finished ${dayName(task.field_times.status).toLowerCase()}`, figures(task)].filter(Boolean).join(' · ');
  const draft = store.draftOf(id);
  $('finished-draft').hidden = !draft;
  $('finished-text').textContent = draft;
  $('finished-copy').textContent = 'Copy';
  const mail = mailtoFor(draft);
  $('finished-mail').hidden = !mail;
  if (mail) $('finished-mail').href = mail;
  $('finished-open').hidden = Boolean(task.repeat_rule);      // one that repeats has already come back
  openSheet('sheet-finished');
}

async function copyDraft() {
  try {
    await navigator.clipboard.writeText(store.draftOf(shown));
    $('finished-copy').textContent = 'Copied';
  } catch {
    getSelection().selectAllChildren($('finished-text'));
    $('finished-copy').textContent = 'Selected. Now copy it.';
  }
}

// Back on the list, with its last step still to do.
function reopen() {
  const task = store.findTask(shown);
  if (!task) return;
  const steps = task.substeps;
  const substeps = steps?.length && steps.every((step) => step.done)
    ? steps.map((step, i) => (i === steps.length - 1 ? { ...step, done: false } : step)) : steps;
  store.updateTask(task, { status: 'open', substeps });
  closeSheet();
  refresh();
  note('week-note', 'Back on your list.');
}

export function setUpWeek() {
  defineScreen('week', renderWeek);
  $('week-back').addEventListener('click', () => show('now'));
  $('yesterday').addEventListener('click', repair);
  $('monday-first').addEventListener('click', pickMonday);
  $('finished-copy').addEventListener('click', copyDraft);
  $('finished-open').addEventListener('click', reopen);
}
