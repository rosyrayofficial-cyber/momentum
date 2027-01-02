// Home: the one next step, very large, with four things to do with it: Done, Help me, 5 minutes,
// Not now. Under that, today at a glance and the days in a row. With no task yet, it asks for one.
// The box at the bottom takes anything you tell it.

import { $, announce, calm, closeSheet, defineScreen, el, feel, icon, openSheetId, screenName, show } from './ui.js?v=48';
import { badge } from './icons.js?v=48';
import { clockText } from './timer.js?v=48';
import * as store from './store.js?v=48';
import { restsUntilDue } from './core.js?v=48';
import { asClause, frozenSteps, smallerStep } from './steps.js?v=48';
import { addOneMore, askFirst, following, position, prepare, progressOf, tickLast } from './chain.js?v=48';
import { minutesFor, reopenTimer, startFocus, stopTimerFor, timerView, whenTimerChanges } from './focus.js?v=48';
import { forgetReply, isAdvice, reply, say } from './tell.js?v=48';
import { celebrateStep, openHelp, openStuck, openTask, paintHomeWeek, planStep, whenThen } from './lazy.js?v=48';
import { aiState, smallerPiece } from './ai.js?v=48';
import { finishTask } from './celebration.js?v=48';
import { askFinished } from './finish.js?v=48';
import { deletePending, dropUndo, offerUndo } from './undo.js?v=48';
import { dueLine, sayDay, sayTime } from './when.js?v=48';
import { dayKey, dayStart, daysAgo } from './days.js?v=48';
import { doneByDay, monday, progressDays, streak, today } from './streak.js?v=48';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
// A day is about three things, plus whatever has to happen today.
export const atSmallest = (task) => Boolean(task.frozen_step) && task.frozen_step === frozenSteps(task.title, store.usualStep(task)).at(-1);

const PATIENCE = 4_000;
let shrinking = false;

// One tap makes the step smaller, and at the smallest, the same button leads back. The first time,
// the AI gives a smaller piece of the real work; after that, and without it, the phone does.
export async function makeSmaller(task) {
  if (shrinking) return;
  stopTimerFor(task);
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
  if (store.finishedSince(dayStart()).length >= store.ENOUGH && !store.mustToday(task)) return 'That’s today. Stop, or pull one forward.';
  const done = doneByDay().get(dayKey(today()));
  if (done) return `Next. ${done} ${done === 1 ? 'step' : 'steps'} done.`;
  return ['Today’s one', dueWords(task)].filter(Boolean).join(', ');
}

const dueWords = (task) => dueLine(task).replace(/(^|, )(Due|Every|Was)/g, (all, comma, word) => comma + word.toLowerCase());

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
  paintHomeWeek();
  paintStreak();
}

function paintStep(task, line) {
  const step = store.stepOf(task);
  $('card-step').textContent = step;
  $('card-step').classList.toggle('long', step.length > 40);
  $('card-title').textContent = task.title;
  $('card-about').hidden = step === task.title;       // no need to say the same thing twice
  // "Step 2 of 6" when the whole road is known, otherwise only once a step is behind you.
  const known = position(task);
  const { done, total } = progressOf(task);
  $('card-count').textContent = known || (done ? `Step ${done + 1}` : '');
  const guess = !task.frozen_step && store.openSubstep(task)?.minutes;
  $('card-guess').textContent = guess ? `about ${guess} min` : '';
  const due = dueLine(task);
  $('card-due').textContent = line.startsWith('Today’s one') ? '' : due;       // once is enough
  $('card-open').hidden = $('card-about').hidden && !$('card-due').textContent;
  $('card-icon').replaceChildren(badge(task, true));
  $('card-bar').hidden = !known;
  // One piece per step: filled when done, outlined for this one.
  if (known) $('card-bar').replaceChildren(...Array.from({ length: total }, (_, i) => el('i', i < done ? 'on' : i === done ? 'now' : '')));
  paintTimer(task);
  $('help-now').hidden = aiState() === 'none';
  $('later').hidden = store.openTasks().filter((other) => !restsUntilDue(other)).length < 2;
  $('frozen').textContent = atSmallest(task) ? 'Still stuck?' : 'Make it smaller';
  planStep(task);
}

// While a timer runs, its ring is on the button, with the time left. A tap brings it back.
function paintTimer(task) {
  const view = timerView();
  $('start').classList.toggle('timing', Boolean(view));
  if (!view) {
    $('start-label').textContent = `${minutesFor(task)} min`;
    $('start').setAttribute('aria-label', startLabel(task));
    return;
  }
  $('mini').style.strokeDashoffset = (1 - view.fraction).toFixed(4);
  const label = view.left > 0 ? clockText(view.left) : 'Time';
  if ($('start-label').textContent !== label) $('start-label').textContent = label;
  $('start').setAttribute('aria-label', view.left > 0 ? `Back to the timer, ${label} left${view.paused ? ', paused' : ''}` : 'Back to the timer. Time’s up.');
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
    : cleared ? 'Pick tomorrow’s first thing above, or stop here.' : 'Tell me above. I’ll give you one next step.';
  $('empty-lead').textContent = words;
  $('starters').hidden = cleared || Boolean(next);          // examples whenever there is nothing, never as more work
  const hour = new Date().getHours();
  $('hello').textContent = `Good ${hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'afternoon' : 'evening'}.`;
  $('hello').hidden = $('starters').hidden;
  if (!$('starters').hidden) paintStarters();
}

// The examples get the same pictures real tasks do.
function paintStarters() {
  for (const chip of document.querySelectorAll('[data-starter]')) {
    if (!chip.querySelector('.badge')) chip.prepend(badge({ title: chip.textContent }, true));
  }
}

// ---------- Today ----------

function clockToday(task) {
  const at = Date.parse(task.remind_at);
  return at > Date.now() ? new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
}

// Up today: what else is on. It is one row until asked for, so Home stays calm; unfolded, each is
// ticked off or opened right here.
let unfolded = false;

const fold = (to) => {
  unfolded = to;
  paintToday();
  $('today').querySelector(to ? '.fold' : '.more').focus({ preventScroll: true });
  if (to) $('today').scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });       // the list comes up to be read
};

function paintToday() {
  const current = store.currentTask();
  const others = store.openTasks().filter((task) => store.forToday(task) && task.id !== current?.id);
  const card = $('today');
  card.hidden = !others.length;
  card.classList.toggle('folded', !unfolded);
  if (card.hidden) return;
  // What has a time still to come today goes first, so it is never out of sight.
  const due = (task) => (clockToday(task) ? Date.parse(task.remind_at) : Infinity);
  others.sort((a, b) => due(a) - due(b) || 0);
  const done = store.finishedSince(dayStart()).length;
  if (!unfolded) {
    const more = el('button', 'more');
    more.type = 'button';
    more.setAttribute('aria-expanded', 'false');
    const faces = el('span', 'faces');
    faces.append(...others.slice(0, 3).map((task) => badge(task, true)));
    // A time still to come today is never out of sight.
    const at = clockToday(others[0]);
    more.append(faces, el('span', 'words', at ? `${at} ${others[0].title}` : `${others.length} more today`));      // the time first: a long name is cut at its end
    if (at && others.length > 1) more.append(el('span', 'tile-side', `+${others.length - 1}`));
    if (at) more.setAttribute('aria-label', `${others.length} more today. ${others[0].title} at ${at}`);
    more.append(icon('i-down'));
    more.addEventListener('click', () => fold(true));
    card.replaceChildren(more);
    return;
  }
  const head = el('div', 'tile-head');
  const title = el('h2', 'tile-title', 'Up today');
  const rest = current ? [current, ...others] : others;
  const goal = Math.min(done + rest.length, Math.max(store.ENOUGH, done + rest.filter(store.mustToday).length));
  if (done) title.append(el('span', 'tile-side', `${done} of ${Math.max(goal, done)} done`));
  const hide = el('button', 'quiet fold', 'Hide');
  hide.type = 'button';
  hide.setAttribute('aria-expanded', 'true');
  hide.addEventListener('click', () => fold(false));
  const all = el('button', 'small', 'See all');
  all.type = 'button';
  all.addEventListener('click', () => show('tasks'));
  head.append(title, hide, all);
  const list = el('ul', 'up-next');
  list.append(...others.slice(0, 3).map(upRow));
  card.replaceChildren(head, list);
}

function upRow(task) {
  const open = el('button', 'up-open');
  open.type = 'button';
  const words = el('span', 'words');
  words.append(el('span', 'row-title', task.title));
  const { done, total } = progressOf(task);
  const sub = [clockToday(task), dueLine(task), position(task) && `${total - done} ${total - done === 1 ? 'step' : 'steps'} left`]
    .filter(Boolean).join(', ').replace(/, (Due|Every|Was)/g, (all, word) => `, ${word.toLowerCase()}`);
  if (sub) words.append(el('span', 'sub', sub));
  open.append(badge(task), words);
  open.addEventListener('click', () => openTask(task.id));
  const tick = el('button', 'tick');
  tick.type = 'button';
  tick.setAttribute('aria-label', `Mark done: ${task.title}`);
  tick.append(el('i'));
  tick.addEventListener('click', () => {
    forgetReply();
    finishTask(task, { undoAlso: stopTimerFor(task, 'finished') });
  });
  const item = el('li');
  item.append(open, feel(tick));
  return item;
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
  stopTimerFor(task, 'progressed');
  if (task.frozen_step) say('now', 'You’re in. Now this one.');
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
  stopTimerFor(task);
  const undo = store.notNow(task);
  render();
  arrive();
  announce(`Now: ${store.currentTask().title}`);
  // An Undo for something deleted is not replaced: it is the one that matters.
  if (deletePending()) return;
  offerAbout(`Moved: ${task.title}`, undo);
  putOff = task.id;
  $('when-later').hidden = false;
}

let putOff = null;          // the task "When?" asks about

function startWith(words) {
  const field = $('tell-now-text');
  field.value = words;
  $('tell-now').requestSubmit();
}

export function setUpNow() {
  defineScreen('now', render);
  whenTimerChanges(() => { const task = store.currentTask(); if (task && screenName() === 'now') paintTimer(task); });
  $('card-open').addEventListener('click', () => openTask(store.currentTask().id));
  $('done-home').addEventListener('click', done);
  $('start').addEventListener('click', () => {
    forgetReply();
    // A timer is running, maybe on an earlier step: the ring always goes back to it.
    if (timerView()) reopenTimer();
    else startFocus(store.currentTask());
  });
  $('frozen').addEventListener('click', async () => {
    const task = store.currentTask();
    forgetReply();
    if (atSmallest(task)) { openStuck(task); return; }
    await makeSmaller(task);
    render();
  });
  $('when-later').addEventListener('click', () => { const task = store.findTask(putOff); if (task) whenThen(task); });
  $('help-now').addEventListener('click', () => { forgetReply(); openHelp(store.currentTask(), 'now'); });
  $('later').addEventListener('click', later);
  $('home-week').addEventListener('click', () => show('week'));
  $('streak').addEventListener('click', () => show('week'));
  for (const chip of document.querySelectorAll('[data-starter]')) chip.addEventListener('click', () => startWith(chip.textContent));
}
