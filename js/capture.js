// Capture: type one thing, save it, then agree on a small first step.
// The task is saved before the AI is asked, so nothing ever waits for it.

import { $, closeSheet, needWords, note, openSheet, openSheetId, refresh, show } from './ui.js';
import * as store from './store.js';
import { shrink } from './steps.js';
import { askForStep } from './stepsheet.js';
import { aiState, suggest } from './ai.js';
import { askPlan } from './plan.js';
import { openSteps } from './breakdown.js';
import { careMessage, clearCare, inCrisis, showCare } from './care.js';

let fromThought = null;     // set when a parked thought is becoming a task

// The AI switch and its privacy line only mean something when signed in.
function privacyLine() {
  const ready = aiState() === 'ready';
  $('capture-ai-row').hidden = !ready;
  $('capture-ai').hidden = !ready || !$('capture-shrink').checked;
  $('capture-ai').textContent = 'The title, and any answer you give, goes to an AI service through Vercel.';
}

const LONGEST_WAIT = 4000;
let busy = false;

export function openCapture({ thought = null, title = '' } = {}) {
  fromThought = thought;
  // With nothing to put in it, whatever was half typed last time is still there.
  if (thought || title) $('capture-title').value = (thought?.text ?? title).slice(0, 120);
  $('capture-shrink').checked = true;
  clearCare($('capture-form'));
  privacyLine();
  openSheet('sheet-capture', { focus: $('capture-title') });
}

async function save(event) {
  event.preventDefault();
  if (busy) return;
  const title = $('capture-title').value.trim();
  if (!title) { needWords($('capture-title')); return; }
  if (inCrisis(title)) { showCare($('capture-form'), title); return; }       // never a task, never sent

  const same = [...store.openTasks(), ...store.parkedTasks()].find((task) => task.title.toLowerCase() === title.toLowerCase());
  const task = same ?? store.addTask(title);
  if (fromThought) store.resolveThought(fromThought, 'task');
  fromThought = null;
  $('capture-title').value = '';
  if (same) {
    store.makeCurrent(same);
    closeSheet();
    show('now');
    note('card-note', 'You already had this one. It’s here.');
    return;
  }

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
  if (aiState() !== 'ready') { done(task); return; }

  busy = true;
  $('capture-save').textContent = 'Finding your first step…';
  const late = new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT, {}));
  const answer = await Promise.race([suggest(title), late]);
  busy = false;
  $('capture-save').textContent = 'Show my first step';
  // The AI read danger in words the phone's own check missed: it isn't kept as a task.
  if (answer.care) {
    store.deleteTask(task);
    store.purge(task.id);
    refresh();
    if (openSheetId() !== 'sheet-capture') return;
    $('capture-title').value = title;
    showCare($('capture-form'), title);
    return;
  }
  if (answer.step) {
    store.updateTask(task, { first_step: answer.step, size_estimate: answer.minutes, cue: answer.cue ?? null });
  }
  // Closed while waiting: the card is updated, and nothing else pops up.
  if (openSheetId() !== 'sheet-capture') { refresh(); return; }
  if (answer.question) propose(task, standard, '', answer);
  else done(task);
}

// Straight on to the task's steps, with "Let's begin" under the thumb.
function done(task) {
  closeSheet();
  openSteps(task);
  askPlan(task);
}

// Only used when the AI needs one answer before it can suggest a step.
function propose(task, standard, notes = '', first = null) {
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
  if (!first) sheet.say('Looking for a better step…');
  (first ? Promise.resolve(first) : suggest(task.title, notes)).then((answer) => {
    if (!sheet.open()) return;
    if (answer.care) {
      sheet.say(careMessage(notes));
    } else if (answer.step) {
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
  $('capture-title').addEventListener('input', () => clearCare($('capture-form')));
  $('capture-shrink').addEventListener('change', privacyLine);
}
