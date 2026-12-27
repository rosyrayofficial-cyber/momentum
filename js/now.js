// Now: one card, one next step.

import { $, announce, defineScreen, note, openSheetId, refresh, screenName } from './ui.js';
import { SESSION_MINUTES } from './timer.js';
import * as store from './store.js';
import { asClause, frozenSteps } from './steps.js';
import { unlockSound } from './feedback.js';
import { openCapture } from './capture.js';
import { startFocus } from './focus.js';
import { askForStep } from './stepsheet.js';
import { showInstall } from './install.js';
import { reminderDue } from './habits.js';
import { syncInfo } from './sync.js';
import { syncStatus } from './core.js';
import { offerUndo } from './undo.js';

// Which "I'm frozen" step is showing. null means the normal card.
let frozen = null;      // { taskId, index }

const minutesText = (minutes) => `About ${minutes} min`;

function render() {
  const task = store.currentTask();
  if (frozen && frozen.taskId !== task?.id) frozen = null;

  $('now-date').textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  $('card-filled').hidden = !task;
  $('card-empty').hidden = Boolean(task);
  $('add-first').hidden = Boolean(task);
  $('card-quiet').hidden = !task;
  $('frozen').hidden = !store.prefs.get('frozenButton', true);
  offerTwoMinutes(task);
  $('start').hidden = !task || Boolean(frozen);
  $('frozen-choice').hidden = !frozen;
  showInstall();
  renderStatus();
  $('reminder').hidden = !task || !reminderDue();
  $('frozen').textContent = 'Make it smaller';
  $('not-this').hidden = store.openTasks().length < 2;
  if (!task) return;

  const length = store.prefs.get('minutes', SESSION_MINUTES);
  $('start-time').textContent = `${length}-minute timer`;
  $('start').setAttribute('aria-label', `Hold to start a ${length}-minute timer`);
  $('card-title').textContent = task.title;
  $('card-lead').textContent = 'Next step';
  $('card-next').hidden = false;

  if (frozen) {
    const steps = frozenSteps(task.title, store.usualStep(task));
    const smallest = frozen.index >= steps.length;
    $('card-lead').textContent = smallest ? "That’s the smallest one. Try it now." : 'Try this instead:';
    $('frozen').textContent = smallest ? 'Go back' : 'Smaller still';
    $('card-step').textContent = steps[Math.min(frozen.index, steps.length - 1)];
    $('card-size').hidden = true;
    $('card-plan').hidden = true;
    $('card-left').textContent = `For: ${store.usualStep(task)}`;
    $('card-left').hidden = false;
    $('card-step').scrollIntoView({ block: 'nearest' });
    return;
  }

  const step = store.stepOf(task);
  $('card-plan').hidden = !task.if_then_plan;
  $('card-plan').textContent = task.if_then_plan ? `When: ${task.if_then_plan}` : '';
  $('card-step').textContent = step;
  $('card-next').hidden = step === task.title;       // no need to say the same thing twice
  const sub = store.openSubstep(task);
  const minutes = task.frozen_step ? 1 : sub ? null : task.size_estimate;
  const after = sub ? task.substeps.filter((other) => !other.done).length - 1 : 0;
  // Coming back to a task shows where you got to.
  const last = (task.substeps ?? []).filter((other) => other.done).at(-1);
  $('card-left').hidden = !task.frozen_step && !after && !last;
  $('card-left').textContent = task.frozen_step ? `For: ${store.usualStep(task)}` : after === 1 ? 'Then 1 more step.' : after ? `Then ${after} more steps.` : last ? `Last done: ${last.text}` : '';
  $('card-size').hidden = !minutes;
  $('card-size').textContent = minutes ? minutesText(minutes) : '';
}

// After ten minutes of looking at the card without starting, a shorter way in is offered.
const LOOK_EVERY = 5000;
const LONG_ENOUGH = 10 * 60_000;
let looked = 0;               // time the card has been on screen since the last start
let lastLook = Date.now();

function offerTwoMinutes(task) {
  $('two-minute').hidden = !task || Boolean(frozen) || looked < LONG_ENOUGH || !store.prefs.get('twoMinute', true);
}

function look() {
  const now = Date.now();
  // A gap much longer than one look means the phone was asleep.
  const passed = Math.min(now - lastLook, 2 * LOOK_EVERY);
  lastLook = now;
  if (screenName() === 'focus') looked = 0;          // however the session was started
  if (document.visibilityState !== 'visible' || screenName() !== 'now' || openSheetId() || !store.currentTask()) return;
  looked += passed;
  offerTwoMinutes(store.currentTask());
}

function start(minutes) {
  looked = 0;
  startFocus(store.currentTask(), minutes);
}

// Holding starts the session, so a stray touch doesn't. A keyboard or screen reader starts
// it at once, and so does a second tap, for anyone who can't hold.
const HOLD = 600;

function holdToStart(button) {
  let timer = 0;
  let armedUntil = 0;
  let second = false;
  const letGo = () => { clearTimeout(timer); timer = 0; button.classList.remove('holding'); };
  button.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    second = Date.now() < armedUntil;
    if (second) return;
    button.classList.add('holding');
    timer = setTimeout(() => {
      letGo();
      // Sound may only be switched on from a touch ending, so do that when the finger lifts.
      addEventListener('pointerup', unlockSound, { once: true });
      start();
    }, HOLD);
  });
  button.addEventListener('pointerup', () => {
    if (!timer) return;
    letGo();
    armedUntil = Infinity;              // the message stays, so the offer does too
    $('start-time').textContent = 'Keep holding, or tap once more.';
  });
  button.addEventListener('pointercancel', letGo);
  button.addEventListener('pointerleave', letGo);
  button.addEventListener('contextmenu', (event) => event.preventDefault());
  button.addEventListener('click', (event) => {
    if (event.detail !== 0 && !second) return;
    armedUntil = 0;
    second = false;
    start();
  });
}

function tapFrozen() {
  const task = store.currentTask();
  if (!frozen) {
    // Already on a smaller step: carry on downwards from there.
    const ladder = frozenSteps(task.title, store.usualStep(task));
    const at = ladder.indexOf(task.frozen_step);
    frozen = { taskId: task.id, index: at < 0 ? 0 : Math.min(at + 1, ladder.length - 1) };
    store.updateTask(task, { frozen_count: task.frozen_count + 1 });
  } else {
    // After "That's the smallest one", another tap goes back to the usual step.
    if (++frozen.index > frozenSteps(task.title, store.usualStep(task)).length) frozen = null;
  }
  render();
  announce(`${$('card-lead').textContent} ${asClause($('card-step').textContent)}`);
}

function useFrozenStep() {
  const task = store.currentTask();
  store.updateTask(task, { frozen_step: $('card-step').textContent });
  frozen = null;
  render();
  $('start').focus();
}

function notThisOne() {
  frozen = null;
  if (store.openTasks().length < 2) {
    render();
    note('card-note', "This is the only card right now.");
    return;
  }
  const undo = store.sendToBack(store.currentTask());
  render();
  note('card-note', '');
  offerUndo('Swapped.', 5, undo);
  announce('Swapped.');
}

export function renderStatus() {
  $('sync-line').textContent = syncStatus(syncInfo());
}

export function setUpNow() {
  defineScreen('now', render);
  holdToStart($('start'));
  $('two-minute').addEventListener('click', () => start(2));
  setInterval(look, LOOK_EVERY);
  $('add-first').addEventListener('click', () => openCapture());
  $('frozen').addEventListener('click', tapFrozen);
  $('frozen-use').addEventListener('click', useFrozenStep);
  $('frozen-own').addEventListener('click', () => {
    const task = store.currentTask();
    askForStep({
      heading: 'Your first step',
      title: task.title,
      onSave(step) {
        store.setStep(task, step);
        frozen = null;
        refresh();
      },
    });
  });
  $('not-this').addEventListener('click', notThisOne);
  window.addEventListener('online', renderStatus);
  window.addEventListener('offline', renderStatus);
  setInterval(renderStatus, 20_000);         // "5 min ago" keeps counting
}
