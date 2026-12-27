// Capture: type one thing, save it, then agree on a small first step.
// The task is saved before the AI is asked, so nothing ever waits for it.

import { $, closeSheet, openSheet, refresh } from './ui.js';
import * as store from './store.js';
import { shrink } from './steps.js';
import { askForStep } from './stepsheet.js';
import { aiState, suggest } from './ai.js';
import { askPlan } from './plan.js';

let fromThought = null;     // set when a parked thought is becoming a task

function privacyLine() {
  const state = aiState();
  $('capture-ai').hidden = state === 'none' || !$('capture-shrink').checked;
  $('capture-ai').textContent = state === 'ready'
    ? 'The title, and any answer you give, goes to an AI service through Vercel.'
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
    askPlan(task);
    return;
  }

  // Save the stored step straight away. If the user closes the next sheet, nothing is lost.
  const standard = shrink(title);
  store.updateTask(task, { first_step: standard.step, size_estimate: standard.minutes });
  refresh();
  propose(task, standard);
}

function propose(task, standard, notes = '') {
  const sheet = askForStep({
    heading: 'First step',
    title: task.title,
    suggestion: standard.step,
    onSave(step) {
      if (step !== standard.step) store.updateTask(task, { first_step: step, size_estimate: null });
      refresh();
      askPlan(task);
    },
  });
  if (aiState() !== 'ready') return;

  sheet.say('Looking for a better step…');
  suggest(task.title, notes).then((answer) => {
    if (!sheet.open()) return;
    if (answer.step) {
      sheet.offer(answer.step, () => {
        store.updateTask(task, { first_step: answer.step, size_estimate: answer.minutes, cue: answer.cue ?? null });
        refresh();
        askPlan(task);
      });
    } else if (answer.question && !notes) {
      sheet.ask(answer.question, (reply) => {
        const detail = `${answer.question} ${reply}`;
        store.updateTask(task, { notes: detail });
        propose(task, standard, detail);
      });
    } else {
      sheet.say('No AI suggestion this time. Here’s a standard step.');
    }
  });
}

export function setUpCapture() {
  $('capture-form').addEventListener('submit', save);
  $('capture-shrink').addEventListener('change', privacyLine);
}
