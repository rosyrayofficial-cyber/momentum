// Home: a greeting, the one next step, and under it today’s plan.

import { $, announce, defineScreen, el, holdBack, note, openSheetId, refresh, screenName, show, whenBackOnHome } from './ui.js';
import { SESSION_MINUTES } from './timer.js';
import * as store from './store.js';
import { asClause, frozenSteps } from './steps.js';
import { openCapture } from './capture.js';
import { startFocus } from './focus.js';
import { askForStep } from './stepsheet.js';
import { showInstall } from './install.js';
import { reminderDue } from './habits.js';
import { syncInfo } from './sync.js';
import { syncStatus } from './core.js';
import { offerUndo } from './undo.js';
import { dayKey } from './days.js';
import { openSteps } from './breakdown.js';
import { progressOf, stepsOf } from './chain.js';
import { createMountain } from './mountain.js';

// Which "I'm frozen" step is showing. null means the normal card.
let frozen = null;      // { taskId, index }
let mountain = null;

const minutesText = (minutes) => `About ${minutes} min`;

const SMALL_WINS = 3;           // a gentle measure of a day: three sessions
const greetingFor = (hour) => (hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');

function renderHeader(task) {
  const now = new Date();
  const count = store.startsOn(dayKey(now));
  const wins = Math.min(count, SMALL_WINS);
  $('home-first').classList.toggle('first-run', !task);
  $('now-date').textContent = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  $('greeting').textContent = greetingFor(now.getHours());
  $('cheer').textContent = !task ? 'Less overwhelm. More momentum.'
    : count ? 'You’ve already begun today.' : 'One small step is enough today.';
  $('today').hidden = !task && !count;
  $('today-text').textContent = count ? `${wins} of ${SMALL_WINS} small wins today` : 'Your first small win is waiting';
  $('today-fill').style.strokeDashoffset = 1 - wins / SMALL_WINS;
  $('today-fill').style.opacity = wins ? 1 : 0;
  $('today-count').textContent = wins ? `${wins}/${SMALL_WINS}` : '';
  $('today').classList.toggle('none-yet', !wins);
}

// The first few tasks in order, each with its next step. Tapping one shows all its steps.
function renderPlan() {
  const tasks = store.openTasks().slice(0, 3);
  $('today-plan').hidden = tasks.length < 2;
  const rows = tasks.map((task, index) => {
    const row = el('li');
    const button = el('button', 'plan-row');
    button.type = 'button';
    const { open } = stepsOf(task);
    const words = el('span');
    words.append(
      el('span', 'plan-title', task.title),
      el('span', 'plan-step', `${store.stepOf(task).replace(/\.$/, '')} · about ${open.reduce((sum, step) => sum + step.minutes, 0)} min left`),
    );
    const arrow = el('span', 'plan-arrow', '›');
    arrow.setAttribute('aria-hidden', 'true');
    button.append(el('span', 'plan-number', String(index + 1)), words, arrow);
    button.addEventListener('click', () => openSteps(store.findTask(task.id)));
    row.append(button);
    return row;
  });
  const list = $('today-list');
  // Redrawn only when something changed, so a screen reader keeps its place.
  if (rows.length !== list.children.length || !rows.every((row, i) => row.isEqualNode(list.children[i]))) list.replaceChildren(...rows);
}

function render() {
  const task = store.currentTask();
  if (frozen && frozen.taskId !== task?.id) frozen = null;

  renderHeader(task);
  renderPlan();
  mountain.show(task ? { id: task.id, ...progressOf(task) } : { done: 0, total: 0 });
  $('card-filled').hidden = !task;
  $('card-empty').hidden = Boolean(task);
  const aside = store.parkedTasks().at(-1);
  $('resume-aside').hidden = !aside;
  if (aside) $('resume-aside').textContent = `Resume “${aside.title}”`;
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
  $('start').textContent = `Start focusing · ${length} min`;
  $('start').setAttribute('aria-label', `Start focusing, ${length}-minute timer`);
  if (!frozen && atSmallest(task)) $('frozen').textContent = 'Back to the full step';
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

const atSmallest = (task) => Boolean(task.frozen_step) && task.frozen_step === frozenSteps(task.title, store.usualStep(task)).at(-1);

function tapFrozen() {
  const task = store.currentTask();
  if (!frozen) {
    if (atSmallest(task)) {                            // nothing is smaller: the button leads back
      store.updateTask(task, { frozen_step: null });
      render();
      announce(`Back to: ${asClause(store.stepOf(task))}`);
      return;
    }
    // Already on a smaller step: carry on downwards from there.
    const at = frozenSteps(task.title, store.usualStep(task)).indexOf(task.frozen_step);
    frozen = { taskId: task.id, index: at < 0 ? 0 : at + 1 };
    store.updateTask(task, { frozen_count: task.frozen_count + 1 });
    holdBack();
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
  mountain = createMountain($('home-mountain'), 'hero');
  defineScreen('now', render);
  $('start').addEventListener('click', () => start());
  $('card-steps').addEventListener('click', () => openSteps(store.currentTask()));
  $('today').addEventListener('click', () => show('week'));
  $('coach-open').addEventListener('click', () => show('coach'));
  for (const example of document.querySelectorAll('[data-example]')) {
    example.addEventListener('click', () => openCapture({ title: example.textContent }));
  }
  $('two-minute').addEventListener('click', () => start(2));
  setInterval(look, LOOK_EVERY);
  $('add-first').addEventListener('click', () => openCapture());
  $('resume-aside').addEventListener('click', () => {
    store.makeCurrent(store.parkedTasks().at(-1));
    render();
    $('start').focus();
  });
  whenBackOnHome(() => {
    if (!frozen) return false;
    frozen = null;
    render();
    return true;
  });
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
