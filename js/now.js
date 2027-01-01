// Home: the one next step, very large, with four things to do with it: Done, Help me, 5 minutes,
// Not now. Under that, today at a glance and the days in a row. With no task yet, it asks for one.
// The box at the bottom takes anything you tell it.

import { $, announce, closeSheet, defineScreen, el, openSheetId, screenName, show } from './ui.js?v=38';
import { SESSION_MINUTES } from './timer.js?v=38';
import * as store from './store.js?v=38';
import { restsUntilDue } from './core.js?v=38';
import { asClause, frozenSteps, smallerStep } from './steps.js?v=38';
import { addOneMore, askFirst, following, position, prepare, progressOf, tickLast } from './chain.js?v=38';
import { startFocus } from './focus.js?v=38';
import { forgetReply, isAdvice, reply } from './tell.js?v=38';
import { openHelp } from './lazy.js?v=38';
import { aiState, smallerPiece } from './ai.js?v=38';
import { finishTask } from './celebration.js?v=38';
import { askFinished } from './finish.js?v=38';
import { celebrateStep } from './completion.js?v=38';
import { deletePending, dropUndo, offerUndo } from './undo.js?v=38';
import { dueLine } from './reminders.js?v=38';
import { sayDay, sayTime } from './when.js?v=38';
import { dayKey, dayStart, daysAgo } from './days.js?v=38';
import { doneByDay, monday, progressDays, streak, today } from './streak.js?v=38';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
// Tasks shown in the Today card: two on a phone like the iPhone 17e, three on a taller one.
const rowsThatFit = () => (window.innerHeight > 880 ? 3 : 2);

export const atSmallest = (task) => Boolean(task.frozen_step) && task.frozen_step === frozenSteps(task.title, store.usualStep(task)).at(-1);

const PATIENCE = 4_000;
let shrinking = false;

// One tap makes the step smaller, and at the smallest, the same button leads back. The first time,
// the AI gives a smaller piece of the real work; after that, and without it, the phone does.
export async function makeSmaller(task) {
  if (shrinking) return;
  if (atSmallest(task)) {
    store.updateTask(task, { frozen_step: null });
    announce(`Back to: ${asClause(store.stepOf(task))}`);
    return;
  }
  const from = store.stepOf(task);
  let next = '';
  if (!task.frozen_step && aiState() === 'ready') {
    shrinking = true;
    $('frozen').classList.add('busy');
    next = await Promise.race([smallerPiece(task.title, from), new Promise((resolve) => { setTimeout(resolve, PATIENCE, ''); })]);
    shrinking = false;
    $('frozen').classList.remove('busy');
    if (store.stepOf(task) !== from) return;                       // moved on while we waited
  }
  next ||= smallerStep(task.title, from, store.usualStep(task));
  store.updateTask(task, { frozen_step: next, frozen_count: task.frozen_count + 1 });
  announce(`Smaller step: ${asClause(next)}`);
}

const minutesFor = (task) => (task.frozen_step ? 2 : store.prefs.get('minutes', SESSION_MINUTES));
export const startLabel = (task) => `Start ${minutesFor(task)}-minute timer`;

// Nothing was done for three days or more, after something was.
function away() {
  const days = progressDays();
  return days.size > 0 && ![0, 1, 2].some((back) => days.has(dayKey(daysAgo(back, today()))));
}

// What Atlas says above the step. Short: it is a label with a voice, not a speech.
function says(task) {
  if (reply('now')) return reply('now');
  if (!task) return '';
  const late = Date.now() - Date.parse(task.remind_at);
  if (late >= 0 && late < 2 * 3_600_000) return 'Time. Start here.';
  if (store.waitsForLater(task)) return task.remind_at ? `Nothing until ${sayTime(task.remind_at)}.` : 'Nothing due today. Get ahead.';
  if (task.frozen_step) return atSmallest(task) ? 'Smallest move.' : 'Smaller.';
  if (away()) return 'Good to see you. Start with this one.';
  const done = doneByDay().get(dayKey(today()));
  if (done) return `Next · ${done} ${done === 1 ? 'step' : 'steps'} done`;
  return ['Today’s one', dueWords(task)].filter(Boolean).join(' · ');
}

const dueWords = (task) => dueLine(task).replace(/(^|· )(Due|Every|Was)/g, (all, dot, word) => dot + word.toLowerCase());

let stepUndo = null;       // { offer, task }: an Undo about the task on Home

const offerAbout = (label, restore) => {
  stepUndo = { offer: offerUndo(label, 6, restore), task: store.currentTask()?.id };
};

function render() {
  const task = store.currentTask();
  if (stepUndo && task?.id !== stepUndo.task) { dropUndo(stepUndo.offer); stepUndo = null; }
  $('card-filled').hidden = !task;
  $('card-empty').hidden = Boolean(task);
  const line = says(task);
  const said = $('atlas-line');
  if (said.textContent !== line) said.textContent = line;
  said.classList.toggle('reply', Boolean(reply('now')));
  said.classList.toggle('advice', isAdvice(reply('now')));
  if (task) paintStep(task, line);
  else paintEmpty();
  paintToday();
  paintStreak();
}

function paintStep(task, line) {
  const step = store.stepOf(task);
  $('card-step').textContent = step;
  $('card-step').classList.toggle('long', step.length > 40);
  $('card-title').textContent = task.title;
  $('card-about').hidden = step === task.title;       // no need to say the same thing twice
  // "step 2 of 6" when the whole road is known, otherwise only once a step is behind you.
  const known = position(task);
  const { done, total } = progressOf(task);
  const count = known || (done ? `Step ${done + 1}` : '');
  $('card-count').textContent = step === task.title ? count : count.toLowerCase();
  const due = dueLine(task);
  $('card-due').textContent = line.startsWith('Today’s one') ? '' : due;       // once is enough
  $('card-bar').hidden = !known;
  // One piece per step: filled when done, outlined for this one.
  if (known) $('card-bar').replaceChildren(...Array.from({ length: total }, (_, i) => el('i', i < done ? 'on' : i === done ? 'now' : '')));
  $('start-label').textContent = `${minutesFor(task)} min`;
  $('start').setAttribute('aria-label', startLabel(task));
  $('help-now').hidden = aiState() === 'none';
  $('later').hidden = store.openTasks().filter((other) => !restsUntilDue(other)).length < 2;
  $('frozen').textContent = atSmallest(task) ? 'Back to the full step' : 'Make it smaller';
}

function paintEmpty() {
  const fresh = !store.finishedSince(0).length && !progressDays().size;
  const cleared = !fresh && store.finishedSince(dayStart()).length > 0;
  $('empty-heading').textContent = fresh ? 'What’s the one thing?' : cleared ? 'All done for today.' : 'What needs doing?';
  // Something saved for a later day is not "nothing": Home says what comes next.
  const turn = (task) => Math.max(Date.parse(task.remind_at) || 0, Date.parse(task.deadline) || 0);
  const [next] = store.openTasks().filter((task) => restsUntilDue(task)).sort((a, b) => turn(a) - turn(b));
  if (next && !cleared) $('empty-heading').textContent = 'Nothing due today.';
  const words = next ? `Next: ${next.title}, ${sayDay(turn(next))}.`
    : cleared ? 'Pick tomorrow’s first thing below, or stop here.' : 'Tell me below. I’ll give you one next step.';
  $('empty-lead').textContent = words;
  $('starters').hidden = !fresh || Boolean(next);
}

// ---------- Today ----------

const forToday = (task) => {
  const end = dayStart() + 86_400_000;
  return !(Date.parse(task.remind_at) >= end) && !(task.repeat_rule && Date.parse(task.deadline) >= end);
};

function clockToday(task) {
  const at = Date.parse(task.remind_at);
  return at > Date.now() ? new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
}

const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${name}`);
  svg.append(use);
  return svg;
};

function paintToday() {
  const open = store.openTasks().filter(forToday);
  const done = store.finishedSince(dayStart()).length;
  const card = $('today');
  card.hidden = !open.length || open.length + done < 2;
  if (card.hidden) return;
  const head = el('span', 'tile-head');
  const side = el('span', 'tile-side', done ? `${done} of ${open.length + done} done` : `${open.length} tasks`);
  side.append(icon('i-next'));
  head.append(el('span', 'tile-title', 'Today'), side);
  const shown = rowsThatFit();
  // After the one on Home, what has a time still to come today goes first, so it is never out of sight.
  const due = (task) => (clockToday(task) ? Date.parse(task.remind_at) : Infinity);
  const [first, ...rest] = open;
  const order = first ? [first, ...rest.sort((a, b) => due(a) - due(b) || 0)] : [];
  const rows = order.slice(0, shown).map((task, i) => {
    const row = el('span', i ? 'today-row' : 'today-row on');
    row.append(el('span', 'radio'), el('span', 'name', task.title), el('span', 'when', i ? clockToday(task) || (i === 1 ? 'next' : '') : 'now'));
    return row;
  });
  if (open.length > shown) rows.push(el('span', 'tile-more', `+${open.length - shown} more`));
  card.replaceChildren(head, ...rows);
}

// ---------- Days in a row ----------

function paintStreak() {
  const days = progressDays();
  const { count, rested } = streak(days);
  if (count > store.prefs.get('best', 0)) store.prefs.set('best', count);
  const card = $('streak');
  card.hidden = !store.prefs.get('streak', true) || count < 2;
  if (card.hidden) return;
  $('streak-title').textContent = `${count} days in a row`;
  card.setAttribute('aria-label', `${count} days in a row. Your week`);
  const start = monday(today());
  $('week-dots').replaceChildren(...LETTERS.map((letter, i) => {
    const key = dayKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12));
    return el('i', days.has(key) ? 'on' : rested.has(key) ? 'rest' : '', letter);
  }));
}

// ---------- Done ----------

let finding = false;

// The new step slides in where the old one was.
function arrive() {
  const heading = $('card-step');
  heading.classList.remove('rise');
  void heading.offsetWidth;                            // starts the slide again
  heading.classList.add('rise');
}

function finishWithUndo(task, tick) {
  const untick = tick ? tickLast(task) : null;
  finishTask(task, { undoAlso: () => untick?.() });
}

// The step is done: the next one takes its place. A task with no plan left is asked about once.
async function done() {
  const task = store.currentTask();
  if (!task || finding) return;
  forgetReply();
  const step = store.stepOf(task);
  // One move and nothing more: done is done.
  if (step === task.title && !task.substeps?.length && !task.frozen_step) { finishWithUndo(task, false); return; }
  // With no road known, ask the person first: it is usually the end.
  if (askFirst(task)) {
    askFinished(task.title, (yes) => {
      if (yes) { finishWithUndo(task, true); return; }
      closeSheet();
      more(task);
    });
    return;
  }
  move(task);
}

// Ticks the step and puts the next one up.
async function move(task) {
  finding = true;
  $('done-home').classList.add('busy');
  const next = await following(task);
  finding = false;
  $('done-home').classList.remove('busy');
  if (screenName() !== 'now' || openSheetId() || store.currentTask()?.id !== task.id) return;      // moved on while we waited
  if (next.end) {
    askFinished(task.title, (yes) => {
      if (yes) { finishWithUndo(task, true); return; }
      closeSheet();
      const step = store.stepOf(task);
      const undo = addOneMore(task, 'Write down what’s left.');
      render();
      offerAbout(`Done: ${step}`, undo);
    });
    return;
  }
  const was = progressOf(task).done;
  const step = store.stepOf(task);
  settle(task, next.apply(), was, step);
}

// "There's more to do", when the plan had run out: Atlas suggests what comes next.
async function more(task) {
  finding = true;
  $('done-home').classList.add('busy');
  const next = await following(task);
  finding = false;
  $('done-home').classList.remove('busy');
  if (screenName() !== 'now' || openSheetId() || store.currentTask()?.id !== task.id) return;
  const was = progressOf(task).done;
  const step = store.stepOf(task);
  const undo = next.end ? addOneMore(task, 'Write down what’s left.') : next.apply();
  settle(task, undo, was, step);
}

function settle(task, undo, was, step) {
  render();
  arrive();
  announce(`Next step: ${store.stepOf(task)}`);
  offerAbout(`Done: ${step}`, undo);
  celebrateStep({ ...progressOf(task), was, at: $('done-home').querySelector('.dot'), counted: Boolean(position(task)), quiet: true });
  prepare(task);
}

// ---------- Not now ----------

function later() {
  const task = store.currentTask();
  if (!task) return;
  forgetReply();
  const undo = store.notNow(task);
  render();
  arrive();
  announce(`Now: ${store.currentTask().title}`);
  // An Undo for something deleted is not replaced: it is the one that matters.
  if (!deletePending()) offerAbout(`Moved: ${task.title}`, undo);
}

function startWith(words) {
  const field = $('tell-now-text');
  field.value = words;
  $('tell-now').requestSubmit();
}

export function setUpNow() {
  defineScreen('now', render);
  $('done-home').addEventListener('click', done);
  $('start').addEventListener('click', () => { forgetReply(); startFocus(store.currentTask()); });
  $('frozen').addEventListener('click', async () => { forgetReply(); await makeSmaller(store.currentTask()); render(); });
  $('help-now').addEventListener('click', () => { forgetReply(); openHelp(store.currentTask(), 'now'); });
  $('later').addEventListener('click', later);
  $('today').addEventListener('click', () => show('tasks'));
  $('streak').addEventListener('click', () => show('week'));
  $('open-week').addEventListener('click', () => show('week'));
  for (const chip of document.querySelectorAll('[data-starter]')) chip.addEventListener('click', () => startWith(chip.textContent));
}
