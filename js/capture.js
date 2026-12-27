// Capture: type one thing, save it, then agree on a small first step.
// The task is saved before the AI is asked, so nothing ever waits for it.

import { $, announce, closeSheet, openSheet, refresh } from './ui.js';
import * as store from './store.js';
import { shrink } from './steps.js';
import { askForStep } from './stepsheet.js';
import { aiState, suggest } from './ai.js';

let fromThought = null;     // set when a parked thought is becoming a task

function privacyLine() {
  const state = aiState();
  $('capture-ai').hidden = state === 'none' || !$('capture-shrink').checked;
  $('capture-ai').textContent = state === 'ready'
    ? 'The title is sent to Groq, an AI service, to suggest a step.'
    : 'You’ll get a standard step. Sign in for AI suggestions.';
}

export function openCapture({ thought = null } = {}) {
  fromThought = thought;
  $('capture-title').value = thought?.text.slice(0, 120) ?? '';
  $('capture-shrink').checked = true;
  privacyLine();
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

  // Save the stored step straight away. If the user closes the next sheet, nothing is lost.
  const standard = shrink(title);
  store.updateTask(task, { first_step: standard.step, size_estimate: standard.minutes });
  refresh();
  propose(task, standard);
}

function propose(task, standard, notes = '') {
  let suggestion = standard;
  const sheet = askForStep({
    heading: 'First step',
    suggestion: standard.step,
    onSave(step) {
      if (step !== suggestion.step) store.updateTask(task, { first_step: step, size_estimate: null });
      refresh();
    },
  });
  if (aiState() !== 'ready') return;

  sheet.say('Looking for a better step…');
  suggest(task.title, notes).then((answer) => {
    // Leave it alone if the user has moved on or started typing.
    if (!sheet.untouched()) return;
    if (answer.step) {
      suggestion = answer;
      store.updateTask(task, { first_step: answer.step, size_estimate: answer.minutes, cue: answer.cue ?? null });
      sheet.offer(answer.step, 'Suggested by AI. Change it if you like.');
      announce(`Suggested step: ${answer.step}`);
      refresh();
    } else if (answer.question && !notes) {
      sheet.ask(answer.question, (reply) => {
        const detail = `${answer.question} ${reply}`;
        store.updateTask(task, { notes: detail });
        propose(task, standard, detail);
      });
      announce(answer.question);
    } else {
      sheet.say('No AI suggestion this time. Here’s a standard step.');
    }
  });
}

export function setUpCapture() {
  $('capture-form').addEventListener('submit', save);
  $('capture-shrink').addEventListener('change', privacyLine);
}
