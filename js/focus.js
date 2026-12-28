// Focus: one step, a ring that empties as the time passes, and two ways out.

import { $, announce, closeSheet, defineScreen, el, needWords, note, openSheet, openSheetId, show, whenBackDuringFocus } from './ui.js';
import { createMountain } from './mountain.js';
import { celebrateStep, snapshot } from './completion.js';
import * as store from './store.js';
import { SESSION_MINUTES, endsAt, fractionLeft, leftText, msLeft } from './timer.js';
import { allowSleep, keepAwake } from './wakelock.js';
import { openClose, openFinish, timeRanOut } from './close.js';
import { signalEnd, signalStart } from './sound.js';
import { following, position, prepare, progressOf } from './chain.js';
import { clearCare, inCrisis, showCare } from './care.js';
import { dropUndo, offerUndo } from './undo.js';

// Said under the ring. A new one for each step.
const CHEERS = ['Just this one. The rest can wait.', 'Small is enough.', 'No rush. One thing at a time.', 'You’re already doing it.'];

let session = null;
let ticking = null;
let timeUp = false;
let mountain = null;
let climbDelay = 0;          // while the completion veil is up, the ribbon waits

export function startFocus(task, minutes = task.frozen_step ? 2 : store.prefs.get('minutes', SESSION_MINUTES)) {
  signalStart();          // first, while we're still inside the tap that allows sound
  dropUndo();
  resumeFocus(store.startSession(task, minutes));
  $('screen-focus').classList.add('flood');
  announce(`Session started. ${minutes} minutes.`);
}

// Also used when the app is reopened while a session is still running.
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

export function leaveFocus() {
  session = null;
  clearInterval(ticking);
  allowSleep();
}

function render() {
  if (!session) return;
  const task = store.findTask(session.task_id);
  const title = task?.title ?? '';
  $('step-done').hidden = !task;
  renderTrail(task);
  $('focus-cheer').textContent = CHEERS[doneCount() % CHEERS.length];
  $('focus-step').textContent = session.step;
  $('focus-lead').textContent = (task && position(task)) || 'Next step';
  $('focus-title').textContent = title === session.step ? '' : title;
  // A smaller step on its own can be a riddle: say what it leads to.
  const usual = task?.frozen_step === session.step ? store.usualStep(task) : '';
  $('focus-for').textContent = `For: ${usual}`;
  $('focus-for').hidden = !usual || usual === title;
  $('park-open').hidden = !store.prefs.get('thoughts', false);
  // Offered only while working on the task it belongs to.
  const want = store.prefs.get('bundle', false) ? store.findTask(session.task_id)?.want : null;
  $('focus-want').hidden = !want;
  $('focus-want').textContent = want ? `Yours for this one: ${want}` : '';
  if (task) mountain.show({ id: task.id, ...progressOf(task), delay: climbDelay, trail: true });
}

// The steps done in this session. Kept so reopening the app shows the same count.
function doneCount() {
  const trail = store.prefs.get('trail');
  return trail?.id === session.id ? trail.count : 0;
}
const setCount = (of, count) => store.prefs.set('trail', { id: of.id, count });

// Dots: filled for done, ringed for this one. One for each step when the number is known.
function renderTrail(task) {
  const count = doneCount();
  const words = el('span', 'visually-hidden', count === 1 ? '1 step done' : count ? `${count} steps done` : '');
  const known = /^Step (\d+) of (\d+)$/.exec((task && position(task)) || '');
  const [at, total] = known ? [Number(known[1]) - 1, Number(known[2])] : [count, count];
  const dots = total > 1 && total <= 12 ? total : Math.min(count, 8);
  $('trail').replaceChildren(words, ...Array.from({ length: dots }, (_, i) => el('i', i < at || dots !== total ? 'done' : i === at ? 'now' : '')));
}

let finding = false;

async function stepDone() {
  const mine = session;
  const task = store.findTask(mine?.task_id);
  if (!task || finding) return;
  finding = true;
  const button = $('step-done');
  const slow = setTimeout(() => { button.textContent = 'Finding the next step…'; }, 250);
  const next = await following(task);
  clearTimeout(slow);
  button.textContent = 'Done, next step';
  finding = false;
  if (session !== mine || openSheetId()) return;       // the session ended while we waited
  if (next.end) { openFinish(mine); return; }

  const [before, count] = [mine.step, doneCount()];
  const [was, ghost] = [progressOf(task).done, snapshot(document.querySelector('.focus-text'))];
  const outcome = mine.outcome;
  const undo = next.apply();
  store.updateSession(mine, { step: store.stepOf(task), outcome: 'progressed' });      // real work, however it ends
  setCount(mine, count + 1);
  climbDelay = 1000;
  render();
  climbDelay = 0;
  celebrateStep({ ...progressOf(task), was, ghost, at: document.querySelector('.focus-dial'), counted: Boolean(position(task)) });
  const heading = $('focus-step');
  heading.classList.remove('rise');
  void heading.offsetWidth;                            // starts the slide again
  heading.classList.add('rise');
  note('focus-note', '');
  announce(`Next step: ${heading.textContent}`);
  offerUndo('Step done.', 6, () => {
    undo();
    store.updateSession(mine, { step: before, outcome });
    setCount(mine, count);
  });
  prepare(task);
}

// Redraws from the clock. Missing a thousand ticks makes no difference.
function tick() {
  if (!session) return;
  const left = msLeft(session);
  $('ring-left').style.strokeDashoffset = (1 - fractionLeft(session)).toFixed(4);
  $('ring-left').style.opacity = left > 0 ? 1 : 0;
  $('focus-state').textContent = 'Timer ended';
  $('focus-state').hidden = left > 0;       // the countdown already says it is running
  const text = leftText(left);
  const line = $('focus-left');
  if (line.textContent !== text) {
    // "12 minutes left": the number stands large above its words.
    const [, number, words] = text.match(/^(\d+)( .*)$/) ?? [null, '', text];
    line.replaceChildren(el('span', 'dial-number', number), words);
  }

  if (left > 0) return;
  if (!timeUp) {
    timeUp = true;
    announce('Session done.');
    allowSleep();
    // No chime for a session that ran out long ago.
    if (Date.now() - endsAt(session) < 5 * 60_000) signalEnd();
  }
  // Someone saving a thought gets to finish typing first.
  if (openSheetId() === 'sheet-park') {
    if (!$('park-status').textContent) announce('Time’s up. Finish your thought.', 'park-status');
    return;
  }
  if (openSheetId() === 'sheet-close') timeRanOut();
  else openClose(session, { timeUp: true });
}

export function setUpFocus() {
  mountain = createMountain($('focus-art'), 'focus');
  defineScreen('focus', render);
  whenBackDuringFocus(() => openSheet('sheet-end'));

  $('done-for-now').addEventListener('click', () => openClose(session));
  $('step-done').addEventListener('click', stepDone);
  $('screen-focus').addEventListener('animationend', (event) => {
    if (event.animationName === 'flood') $('screen-focus').classList.remove('flood');
  });
  $('end-no').addEventListener('click', closeSheet);
  $('end-yes').addEventListener('click', () => openClose(session));

  $('park-open').addEventListener('click', () => {
    $('park-status').textContent = '';
    clearCare($('park-form'));
    openSheet('sheet-park', { focus: $('park-text') });
  });
  $('park-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const text = $('park-text').value.trim();
    if (!text) { needWords($('park-text')); return; }
    if (inCrisis(text)) { showCare($('park-form'), text); return; }
    store.parkThought(text, session);
    $('park-text').value = '';
    closeSheet();
    note('focus-note', 'Saved. Back to the task.');
  });

  // Coming back from the lock screen, a call or another app.
  const wake = () => {
    if (document.visibilityState !== 'visible' || !session) return;
    if (msLeft(session) > 0) keepAwake();
    tick();
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pageshow', wake);
}
