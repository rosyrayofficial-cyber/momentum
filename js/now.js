// Home does one thing: it shows the next step and starts it, with help on tap. With no task
// yet, it asks for one. Underneath: the numbers for this step and for the week.

import { $, announce, defineScreen } from './ui.js?v=28';
import { SESSION_MINUTES } from './timer.js?v=28';
import * as store from './store.js?v=28';
import { asClause, frozenSteps, smallerStep } from './steps.js?v=28';
import { position, progressOf } from './chain.js?v=28';
import { openCapture } from './capture.js?v=28';
import { startFocus } from './focus.js?v=28';
import { openVoice } from './voice.js?v=28';
import { openHelp } from './help.js?v=28';
import { aiState } from './ai.js?v=28';
import { renderHomeWeek, startOfDay } from './week.js?v=28';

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
  $('help-now').hidden = !task || aiState() === 'none';
  $('card-figures').hidden = !task;
  renderHomeWeek();
  if (!task) return;

  const step = store.stepOf(task);
  $('card-lead').textContent = atSmallest(task) ? 'The smallest step' : task.frozen_step ? 'Smaller step' : 'Next step';
  $('figure-time').textContent = `${task.frozen_step ? 2 : store.prefs.get('minutes', SESSION_MINUTES)} min`;
  // "2 of 6" when the whole road is known, otherwise just which step this is.
  $('figure-step').textContent = position(task).replace('Step ', '') || progressOf(task).done + 1;
  const today = store.finishedSince(startOfDay()).length;
  $('figure-today').parentElement.hidden = !today;
  $('figure-today').textContent = today;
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
  $('help-now').addEventListener('click', () => openHelp(store.currentTask(), 'now'));
}
