// The timer: one step, a ring that empties as the time passes, and plain ways out.
// Nothing is asked when you stop.

import { $, announce, closeSheet, defineScreen, note, openSheetId, show, whenBackDuringFocus } from './ui.js?v=37';
import { celebrateStep, clearCelebration } from './completion.js?v=37';
import { finishTask } from './celebration.js?v=37';
import * as store from './store.js?v=37';
import { SESSION_MINUTES, endTime, endsAt, fractionLeft, leftText, minutesSpent, msLeft } from './timer.js?v=37';
import { allowSleep, keepAwake } from './wakelock.js?v=37';
import { pulse, signalEnd, signalStart, unlockSound } from './sound.js?v=37';
import { addOneMore, askFirst, following, position, prepare, progressOf, tickLast } from './chain.js?v=37';
import { dropUndo, offerUndo } from './undo.js?v=37';
import { openHelp } from './lazy.js?v=37';
import { aiState } from './ai.js?v=37';
import { askFinished } from './finish.js?v=37';

const MORE_MINUTES = 5;
const LONG_GONE = 60 * 60_000;       // noticed this late, nobody knows how long was spent

let session = null;
let ticking = null;
let timeUp = false;
let finding = false;

export function startFocus(task, minutes = task.frozen_step ? 2 : store.prefs.get('minutes', SESSION_MINUTES)) {
  signalStart();          // first, while we're still inside the tap that allows sound
  dropUndo();
  resumeFocus(store.startSession(task, minutes));
  announce(`Timer started. ${minutes} minutes.`);
}

// Also used when the app is reopened while a timer is still running.
export function resumeFocus(running) {
  session = running;
  timeUp = false;
  note('focus-note', '');
  show('focus');
  keepAwake();
  const task = store.findTask(running.task_id);
  if (task) prepare(task);
  clearInterval(ticking);
  ticking = setInterval(tick, 1000);
  tick();
}

// A timer left running and forgotten is closed quietly, with no guess at the time spent.
export function closeForgotten(running) {
  if (Date.now() - endsAt(running) < LONG_GONE) return false;
  store.updateSession(running, { ended_at: new Date(endsAt(running)).toISOString() });
  return true;
}

// Saves how it went and stops the clock.
function end(outcome = session.outcome) {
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
  $('step-done').hidden = $('task-done').hidden = !task;
  $('help-focus').hidden = !task || aiState() === 'none';
  $('keep-going').hidden = !timeUp;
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
  const button = $('step-done');
  const slow = setTimeout(() => { button.textContent = 'Finding the next step…'; }, 250);
  const next = await following(task);
  clearTimeout(slow);
  button.textContent = 'Done, next step';
  finding = false;
  if (session !== mine || openSheetId()) return;       // stopped while we waited
  if (next.end) {
    if (asked) moreToDo();
    else askFinished(task.title, (yes) => (yes ? taskDone(true) : moreToDo()));
    return;
  }
  const { step: before, outcome } = mine;
  const was = progressOf(task).done;
  const undo = next.apply();
  store.updateSession(mine, { step: store.stepOf(task), outcome: 'progressed' });      // real work, however it ends
  render();
  const heading = $('focus-step');
  heading.classList.remove('rise');
  void heading.offsetWidth;                            // starts the slide again
  heading.classList.add('rise');
  note('focus-note', '');
  announce(`Next step: ${heading.textContent}`);
  offerUndo(`Done: ${before}`, 6, () => {
    undo();
    store.updateSession(mine, { step: before, outcome });
  });
  // Last, so the ring starts from where the timer now is.
  celebrateStep({ ...progressOf(task), was, at: document.querySelector('.dial'), counted: Boolean(position(task)) });
  prepare(task);
}

// Redraws from the clock. Missing a thousand ticks makes no difference.
function tick() {
  if (!session) return;
  const left = msLeft(session);
  $('ring-left').style.strokeDashoffset = (1 - fractionLeft(session)).toFixed(4);
  $('ring-left').style.opacity = left > 0 ? 1 : 0;
  const text = leftText(left);
  const line = $('focus-left');
  if (line.textContent !== text) {
    // "12 minutes left": the number stands large above its words.
    const [, number, words] = text.match(/^(\d+)( .*)$/) ?? [null, '', text];
    const big = document.createElement('span');
    big.className = 'dial-number';
    big.textContent = number;
    line.replaceChildren(big, words);
  }

  if (left > 0) return;
  // Seen here, so no message about it. Left unsaid, the server sends one.
  if (!session.seen_end && document.visibilityState === 'visible') store.updateSession(session, { seen_end: true });
  if (timeUp) return;
  timeUp = true;
  announce('Time’s up.');
  allowSleep();
  // No chime for a timer that ran out long ago.
  if (Date.now() - endsAt(session) < 5 * 60_000) signalEnd();
  render();
}

function keepGoing() {
  // The same session with more time. Time spent away from the app isn't counted.
  const used = Math.floor(minutesSpent(session, endTime(session)));
  store.updateSession(session, {
    started_at: new Date(Date.now() - used * 60_000).toISOString(),
    planned_minutes: used + MORE_MINUTES,
    seen_end: false,
  });
  unlockSound();
  resumeFocus(session);
}

export function setUpFocus() {
  defineScreen('focus', render);
  whenBackDuringFocus(stop);
  $('step-done').addEventListener('click', stepDone);
  $('help-focus').addEventListener('click', () => openHelp(store.findTask(session?.task_id), 'focus', () => {
    if (!session) return false;              // the timer is over: the chat marks it done itself
    taskDone();
    return true;
  }));
  $('done-for-now').addEventListener('click', stop);
  $('task-done').addEventListener('click', () => taskDone());
  $('keep-going').addEventListener('click', keepGoing);

  // Coming back from the lock screen, a call or another app.
  const wake = () => {
    if (document.visibilityState !== 'visible' || !session) return;
    if (msLeft(session) > 0) keepAwake();
    tick();
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pageshow', wake);
}
