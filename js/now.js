// Home does one thing: Atlas says the next step and starts it, with help on tap. With no task
// yet, it asks for one. The box underneath takes anything you tell it.

import { $, announce, defineScreen } from './ui.js?v=30';
import { SESSION_MINUTES } from './timer.js?v=30';
import * as store from './store.js?v=30';
import { asClause, frozenSteps, smallerStep } from './steps.js?v=30';
import { position, progressOf } from './chain.js?v=30';
import { startFocus } from './focus.js?v=30';
import { forgetReply, reply } from './tell.js?v=30';
import { openHelp } from './lazy.js?v=30';
import { aiState } from './ai.js?v=30';
import { startOfDay } from './week.js?v=30';
import { dueLine } from './reminders.js?v=30';
import { sayTime } from './when.js?v=30';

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

// What Atlas says above the step. Short: it is a label with a voice, not a speech.
function says(task) {
  if (reply('now')) return reply('now');
  if (!task) return '';
  const late = Date.now() - Date.parse(task.remind_at);
  if (late >= 0 && late < 2 * 3_600_000) return 'Time. Start here.';
  if (store.waitsForLater(task)) return task.remind_at ? `Nothing until ${sayTime(task.remind_at)}.` : 'Nothing due today. Get ahead.';
  if (task.frozen_step) return atSmallest(task) ? 'Smallest move.' : 'Smaller.';
  if (store.finishedSince(startOfDay()).length) return 'Next one.';
  return new Date().getHours() < 11 ? 'Morning. Start here.' : 'Start here.';
}

function render() {
  const task = store.currentTask();
  $('card-filled').hidden = !task;
  $('card-empty').hidden = Boolean(task);
  $('start').hidden = !task;
  $('frozen').hidden = !task;
  $('help-now').hidden = !task || aiState() === 'none';
  const line = says(task);
  if ($('atlas-line').textContent !== line) $('atlas-line').textContent = line;
  if (!task) return;

  const step = store.stepOf(task);
  $('card-step').textContent = step;
  $('card-step').classList.toggle('long', step.length > 40);
  $('card-title').textContent = task.title;
  const due = dueLine(task);
  $('card-due').textContent = due;
  $('card-due').hidden = !due;
  $('card-for').hidden = step === task.title;       // no need to say the same thing twice
  // "Step 2 of 6" when the whole road is known, otherwise only once a step is behind you.
  const done = progressOf(task).done;
  $('card-count').textContent = position(task) || (done ? `Step ${done + 1}` : '');
  $('start').textContent = startLabel(task);
  $('frozen').textContent = atSmallest(task) ? 'Back to the full step' : 'Make it smaller';
}

export function setUpNow() {
  defineScreen('now', render);
  $('start').addEventListener('click', () => { forgetReply(); startFocus(store.currentTask()); });
  $('frozen').addEventListener('click', () => { forgetReply(); makeSmaller(store.currentTask()); render(); });
  $('help-now').addEventListener('click', () => { forgetReply(); openHelp(store.currentTask(), 'now'); });
}
