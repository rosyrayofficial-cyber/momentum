// Capture: type one thing, save it, then agree on a small first step.

import { $, closeSheet, openSheet, refresh } from './ui.js';
import * as store from './store.js';
import { shrink } from './steps.js';
import { askForStep } from './stepsheet.js';

let fromThought = null;     // set when a parked thought is becoming a task

export function openCapture({ thought = null } = {}) {
  fromThought = thought;
  $('capture-title').value = thought?.text.slice(0, 120) ?? '';
  $('capture-shrink').checked = true;
  openSheet('sheet-capture', { focus: $('capture-title') });
}

function save(event) {
  event.preventDefault();
  const title = $('capture-title').value.trim();
  if (!title) { $('capture-title').focus(); return; }

  const task = store.addTask(title);
  if (fromThought) store.resolveThought(fromThought, 'task');
  fromThought = null;

  if (!$('capture-shrink').checked) {
    // Shrink is off, so the title itself is the step.
    closeSheet();
    refresh();
    return;
  }

  // Save the suggestion straight away. If the user closes the next sheet, nothing is lost.
  const suggestion = shrink(title);
  store.updateTask(task, { first_step: suggestion.step, size_estimate: suggestion.minutes });
  refresh();
  askForStep({
    heading: 'First step',
    suggestion: suggestion.step,
    onSave(step) {
      if (step !== suggestion.step) store.updateTask(task, { first_step: step, size_estimate: null });
      refresh();
    },
  });
}

export function setUpCapture() {
  $('capture-form').addEventListener('submit', save);
}
