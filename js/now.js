// Now: one card, one next step.

import { $, announce, defineScreen, note, refresh, show } from './ui.js';
import * as store from './store.js';
import { asClause, frozenSteps } from './steps.js';
import { openCapture } from './capture.js';
import { startFocus } from './focus.js';
import { askForStep } from './stepsheet.js';
import { showInstall } from './install.js';
import { hideReminder, reminderDue } from './habits.js';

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
  $('start').hidden = !task || Boolean(frozen);
  $('frozen-choice').hidden = !frozen;
  showInstall();
  $('reminder').hidden = !task || !reminderDue();
  if (!task) return;

  $('card-title').textContent = task.title;
  $('card-lead').textContent = 'Next step';
  $('card-next').hidden = false;

  if (frozen) {
    const steps = frozenSteps(task.title);
    const smallest = frozen.index >= steps.length;
    $('card-lead').textContent = smallest ? "That’s the smallest one. Try it now." : 'Try this instead:';
    $('card-step').textContent = steps[Math.min(frozen.index, steps.length - 1)];
    $('card-size').hidden = true;
    return;
  }

  const step = store.stepOf(task);
  $('card-step').textContent = step;
  $('card-next').hidden = step === task.title;       // no need to say the same thing twice
  const minutes = task.frozen_step ? 1 : task.size_estimate;
  $('card-size').hidden = !minutes;
  $('card-size').textContent = minutes ? minutesText(minutes) : '';
}

function tapFrozen() {
  const task = store.currentTask();
  if (!frozen) {
    frozen = { taskId: task.id, index: 0 };
    store.updateTask(task, { frozen_count: task.frozen_count + 1 });
  } else {
    // After "That's the smallest one", another tap starts again from the top.
    frozen.index = (frozen.index + 1) % (frozenSteps(task.title).length + 1);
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
  store.sendToBack(store.currentTask());
  render();
  note('card-note', 'Swapped. Nothing lost.');
}

export function setUpNow() {
  defineScreen('now', render);
  $('start').addEventListener('click', () => startFocus(store.currentTask()));
  $('add-first').addEventListener('click', () => openCapture());
  $('frozen').addEventListener('click', tapFrozen);
  $('frozen-use').addEventListener('click', useFrozenStep);
  $('frozen-own').addEventListener('click', () => {
    const task = store.currentTask();
    askForStep({
      heading: 'Your first step',
      onSave(step) {
        store.updateTask(task, { first_step: step, size_estimate: null, frozen_step: null });
        frozen = null;
        refresh();
      },
    });
  });
  $('not-this').addEventListener('click', notThisOne);
  $('open-settings').addEventListener('click', () => show('settings'));
  $('reminder-hide').addEventListener('click', () => { hideReminder(); render(); });
}
