// Home does one thing: it shows the next step and starts it. With no task yet,
// it asks for one.

import { $, announce, defineScreen } from './ui.js?v=26';
import { SESSION_MINUTES } from './timer.js?v=26';
import * as store from './store.js?v=26';
import { asClause, frozenSteps, smallerStep } from './steps.js?v=26';
import { position } from './chain.js?v=26';
import { openCapture } from './capture.js?v=26';
import { startFocus } from './focus.js?v=26';
import { openVoice } from './voice.js?v=26';

export const atSmallest = (task) => Boolean(task.frozen_step) && task.frozen_step === frozenSteps(task.title, store.usualStep(task)).at(-1);

// One tap makes the step smaller, and at the smallest, the same button leads back.
export function makeSmaller(task) {
  if (atSmallest(task)) {
    store.updateTask(task, { frozen_step: null });
    announce(`Back to: ${asClause(store.stepOf(task))}`);
    return;
  }
  const next = smallerStep(task.title, store.stepOf(task), store.usualStep(task));
  store.updateTask(task, { frozen_step: next, frozen_count: task.frozen_count + 1 });
  announce(`Smaller step: ${asClause(next)}`);
}

export const startLabel = (task) => `Start ${task.frozen_step ? 2 : store.prefs.get('minutes', SESSION_MINUTES)}-minute timer`;

function render() {
  const task = store.currentTask();
  $('card-filled').hidden = !task;
  $('card-empty').hidden = Boolean(task);
  $('start').hidden = !task;
  $('frozen').hidden = !task;
  $('say-first').hidden = Boolean(task);
  $('add-first').hidden = Boolean(task);
  if (!task) return;

  const step = store.stepOf(task);
  $('card-lead').textContent = atSmallest(task) ? 'The smallest step' : task.frozen_step ? 'Smaller step' : position(task) || 'Next step';
  $('card-step').textContent = step;
  $('card-step').classList.toggle('long', step.length > 40);
  $('card-title').textContent = task.title;
  $('card-for').hidden = step === task.title;       // no need to say the same thing twice
  $('start').textContent = startLabel(task);
  $('frozen').textContent = atSmallest(task) ? 'Back to the full step' : 'Make it smaller';
}

export function setUpNow() {
  defineScreen('now', render);
  $('start').addEventListener('click', () => startFocus(store.currentTask()));
  $('frozen').addEventListener('click', () => { makeSmaller(store.currentTask()); render(); });
  $('add-first').addEventListener('click', () => openCapture());
  $('say-first').addEventListener('click', () => openVoice('now'));
}
