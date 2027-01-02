// The timer: one step, a ring that empties as the time passes, and plain ways out. It can be paused,
// or put away: it keeps running, with its ring on Home. Nothing is asked when you stop.

import { $, announce, closeSheet, defineScreen, el, note, openSheetId, screenName, show, whenBackDuringFocus } from './ui.js?v=43';
import { finishTask } from './celebration.js?v=43';
import { badge } from './icons.js?v=43';
import * as store from './store.js?v=43';
import { SESSION_MINUTES, clockText, endTime, endsAt, leftText, minutesSpent, msLeft } from './timer.js?v=43';
import { allowSleep, keepAwake } from './wakelock.js?v=43';
import { celebrateStep, clearCelebration, openHelp, pulse, signalEnd, signalStart, unlockSound } from './lazy.js?v=43';
import { addOneMore, askFirst, following, position, prepare, progressOf, tickLast } from './chain.js?v=43';
import { dropUndo, offerUndo } from './undo.js?v=43';
import { aiState } from './ai.js?v=43';
import { askFinished } from './finish.js?v=43';

const MORE_MINUTES = 5;
const LONG_GONE = 60 * 60_000;       // noticed this late, nobody knows how long was spent

let session = null;
let ticking = null;
let timeUp = false;
let finding = false;
let onChange = () => {};              // Home redraws its ring

// ---------- Paused ----------

// Kept on the phone: a paused timer stays paused if the app is closed.
const held = () => {
  const paused = store.prefs.get('paused');
  return session && paused?.id === session.id ? paused : null;
};
const leftNow = () => held()?.left ?? msLeft(session);

function pause() {
  if (msLeft(session) <= 0) return;
  store.prefs.set('paused', { id: session.id, left: msLeft(session) });
  store.updateSession(session, { seen_end: true });        // no message about a timer that stands still
  allowSleep();
}

// Time spent paused never counts: the start moves forward by as long as it stood still.
function carryOn() {
  const paused = held();
  if (!paused) return;
  const used = session.planned_minutes * 60_000 - paused.left;
  store.updateSession(session, { started_at: new Date(Date.now() - used).toISOString(), seen_end: false });
  store.prefs.set('paused', null);
}

// ---------- What Home shows ----------

// The ring is full at the start of each step, however long the whole sitting has been.
const share = (left) => {
  const ring = store.prefs.get('ring');
  return Math.min(1, left / ((ring?.id === session.id ? ring.minutes : session.planned_minutes) * 60_000));
};

export function timerView() {
  if (!session) return null;
  const left = leftNow();
  return { left, paused: Boolean(held()), fraction: share(left) };
}

// Atlas's own guess for a step it planned, otherwise five minutes. A length picked under You wins.
export function minutesFor(task) {
  if (task.frozen_step) return 2;
  const picked = store.prefs.get('minutes', 0);
  if (picked) return picked;
  const guess = store.openSubstep(task)?.minutes;
  return guess ? Math.min(25, Math.max(2, guess)) : SESSION_MINUTES;
}
export const whenTimerChanges = (callback) => { onChange = callback; };
export const reopenTimer = () => { if (session) resumeFocus(session); };

export function startFocus(task, minutes = minutesFor(task)) {
  // Already on this step: back to it, not a new one.
  if (session?.task_id === task.id && session.step === store.stepOf(task)) {
    resumeFocus(session);
    return;
  }
  signalStart();          // first, while we're still inside the tap that allows sound
  dropUndo();
  clearCelebration();     // a ring left from Home would lie over the timer
  if (session) finish();
  resumeFocus(store.startSession(task, minutes));
  announce(`Timer started. ${minutes} minutes.`);
}

// Also used when the app is reopened while a timer is still running.
export function resumeFocus(running) {
  if (session !== running) timeUp = false;
  session = running;
  note('focus-note', '');
  show('focus');
  keepAwake();
  const task = store.findTask(running.task_id);
  if (task) prepare(task);
  clearInterval(ticking);
  ticking = setInterval(tick, 500);
  render();
  tick();
}

// A timer left running and forgotten is closed quietly, with no guess at the time spent.
export function closeForgotten(running) {
  if (store.prefs.get('paused')?.id === running.id) return false;       // paused, not forgotten
  if (Date.now() - endsAt(running) < LONG_GONE) return false;
  store.updateSession(running, { ended_at: new Date(endsAt(running)).toISOString() });
  return true;
}

// Saves how it went and stops the clock.
function finish(outcome = session.outcome) {
  carryOn();
  const mine = session;
  const stopped = endTime(mine);
  store.updateSession(mine, {
    outcome,
    ended_at: new Date(stopped).toISOString(),
    actual_minutes: Date.now() - endsAt(mine) > LONG_GONE ? null : Math.round(minutesSpent(mine, stopped) * 10) / 10,
  });
  session = null;
  clearInterval(ticking);
  allowSleep();
  onChange();
  return mine;
}

// Done, Not now or a smaller step on Home: the timer for that task has had its turn.
// Returns what takes the ending back, for the things that can be undone.
export function stopTimerFor(task, outcome) {
  if (!session || !task || session.task_id !== task.id) return () => {};
  const mine = session, before = mine.outcome;
  finish(outcome);
  return () => store.updateSession(mine, { outcome: before });
}

function end(outcome = session.outcome) {
  const mine = finish(outcome);
  dropUndo();
  clearCelebration();
  const task = store.findTask(mine.task_id);
  // A smaller step stays on Home until something has been done with it.
  if (task?.frozen_step && (outcome === 'finished' || outcome === 'progressed')) store.updateTask(task, { frozen_step: null });
}

function stop() {
  if (!session) return;
  unlockSound();
  if (!timeUp) signalEnd();          // if the clock ran out, the end was already signalled
  closeSheet();
  end();
  show('now');
}

// The whole task is done, whether or not the steps are.
function taskDone(lastStep = false) {
  const mine = session;
  const task = store.findTask(mine?.task_id);
  if (!task) return;
  const outcome = mine.outcome;
  unlockSound();
  pulse();
  closeSheet();
  end('finished');
  show('now');
  const untick = lastStep ? tickLast(task) : null;
  finishTask(task, { undoAlso: () => { store.updateSession(mine, { outcome }); untick?.(); } });
}

function moreToDo() {
  const task = store.findTask(session?.task_id);
  if (!session) return;
  if (task) addOneMore(task, 'Write down what’s left.');
  closeSheet();
  end('progressed');
  show('now');
}

function render() {
  if (!session) return;
  const task = store.findTask(session.task_id);
  // Ticked off on another phone meanwhile: the clock has nothing left to time.
  if (task?.status === 'done') {
    closeSheet();
    end();
    show('now');
    note('card-note', 'That task was finished on your other phone.');
    return;
  }
  $('focus-lead').textContent = (task && position(task)) || 'Next step';
  $('focus-step').textContent = session.step;
  $('focus-step').classList.toggle('long', session.step.length > 40);
  $('focus-title').textContent = task?.title ?? '';
  $('focus-for').hidden = !task || task.title === session.step;
  $('step-done').hidden = !task;
  $('focus-icon').replaceChildren(...(task ? [badge(task, true)] : []));
  $('help-focus').hidden = !task || aiState() === 'none';
  $('keep-going').hidden = !timeUp;
  $('focus-end').hidden = !timeUp || !task;
}

async function stepDone() {
  const mine = session;
  const task = store.findTask(mine?.task_id);
  if (!task || finding) return;
  if (!askFirst(task)) { advance(mine, task); return; }
  askFinished(task.title, (yes) => {
    if (yes) { taskDone(true); return; }
    closeSheet();
    advance(mine, task, true);
  });
}

// Ticks the step and puts the next one on the timer. `asked`: they have just said there is more.
async function advance(mine, task, asked = false) {
  finding = true;
  const words = $('step-words');
  const slow = setTimeout(() => { words.textContent = 'Finding…'; }, 250);
  const next = await following(task);
  clearTimeout(slow);
  words.textContent = 'Done';
  finding = false;
  if (session !== mine || openSheetId()) return;       // stopped while we waited
  if (next.end) {
    if (asked) moreToDo();
    else askFinished(task.title, (yes) => (yes ? taskDone(true) : moreToDo()));
    return;
  }
  const { step: before, outcome } = mine;
  const was = progressOf(task).done;
  const warm = task.frozen_step;
  const undo = next.apply();
  const { started_at, planned_minutes } = mine;
  const ring = store.prefs.get('ring');
  store.updateSession(mine, { step: store.stepOf(task), outcome: 'progressed' });      // real work, however it ends
  carryOn();
  freshRing(minutesFor(task), Math.round);
  render();
  tick();
  if (screenName() !== 'focus') return;               // put away meanwhile
  const heading = $('focus-step');
  heading.classList.remove('rise');
  void heading.offsetWidth;                            // starts the slide again
  heading.classList.add('rise');
  note('focus-note', warm ? 'You’re in. Now this one.' : '');
  announce(`Next step: ${heading.textContent}`);
  offerUndo(`Done: ${before}`, 6, () => {
    undo();
    store.updateSession(mine, { step: before, outcome, started_at, planned_minutes });
    store.prefs.set('ring', ring);
    timeUp = false;
    tick();
  });
  // Last, so the ring starts from where the timer now is.
  celebrateStep({ ...progressOf(task), was, at: document.querySelector('.dial'), counted: Boolean(position(task)) });
  prepare(task);
}

// The time on the ring, and the same in words for a screen reader.
function paintDial(left) {
  const words = $('focus-words');
  const text = leftText(left);
  if (words.textContent !== text) words.textContent = text;
  const line = $('focus-left');
  const shown = left > 0 ? clockText(left) : text;
  if (line.textContent !== shown) line.replaceChildren(el('span', left > 0 ? 'dial-number' : 'dial-words', shown));
}

// Redraws from the clock. Missing a thousand ticks makes no difference.
function tick() {
  if (!session) return;
  const task = store.findTask(session.task_id);
  // Finished or deleted while it was put away.
  if (screenName() !== 'focus' && (!task || task.status === 'done')) { finish(); return; }
  const left = leftNow();
  $('ring-left').style.strokeDashoffset = (1 - share(left)).toFixed(4);
  $('ring-left').style.opacity = left > 0 ? 1 : 0;
  paintDial(left);
  $('pause-words').textContent = held() ? 'Resume' : 'Pause';
  $('pause-icon').setAttribute('href', held() ? '#i-play' : '#i-pause');
  $('pause-timer').hidden = left <= 0;
  onChange();

  if (left > 0) return;
  // Seen here, so no message about it. Left unsaid, the server sends one.
  if (!session.seen_end && document.visibilityState === 'visible') store.updateSession(session, { seen_end: true });
  if (timeUp) return;
  timeUp = true;
  announce('Time’s up.');
  allowSleep();
  // No chime for a timer that ran out long ago.
  if (Date.now() - endsAt(session) < 5 * 60_000) signalEnd();
  if (screenName() === 'focus') render();
  else note('card-note', 'Time’s up. Done?');
}

// The same sitting with more time on a full ring. Time spent away from the app isn't counted.
function freshRing(minutes, round = Math.floor) {
  const used = round(minutesSpent(session, endTime(session)));
  store.updateSession(session, {
    started_at: new Date(Date.now() - used * 60_000).toISOString(),
    planned_minutes: used + minutes,
    seen_end: false,
  });
  store.prefs.set('ring', { id: session.id, minutes });
  timeUp = false;
}

function keepGoing() {
  freshRing(MORE_MINUTES);
  unlockSound();
  resumeFocus(session);
}

// Put away: it keeps running, and its ring on Home brings it back.
function minimise() {
  allowSleep();
  show('now');
}

export function setUpFocus() {
  defineScreen('focus', render);
  whenBackDuringFocus(minimise);
  $('timer-min').addEventListener('click', minimise);
  $('pause-timer').addEventListener('click', () => {
    if (!session) return;
    if (held()) { carryOn(); keepAwake(); } else pause();
    tick();
  });
  $('step-done').addEventListener('click', stepDone);
  $('help-focus').addEventListener('click', () => openHelp(store.findTask(session?.task_id), 'focus', () => {
    if (!session) return false;              // the timer is over: the chat marks it done itself
    taskDone();
    return true;
  }));
  $('done-for-now').addEventListener('click', stop);
  $('keep-going').addEventListener('click', keepGoing);

  // Coming back from the lock screen, a call or another app.
  const wake = () => {
    if (document.visibilityState !== 'visible' || !session) return;
    if (screenName() === 'focus' && !held() && msLeft(session) > 0) keepAwake();
    tick();
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pageshow', wake);
}
