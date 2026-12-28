// Adding a task by typing: one field, one button. The task is saved before the AI is
// asked for a better first step, so nothing ever waits on it.

import { $, announce, closeSheet, needWords, note, openSheet, openSheetId, refresh, show } from './ui.js?v=27';
import * as store from './store.js?v=27';
import { shrink } from './steps.js?v=27';
import { aiState, suggest } from './ai.js?v=27';
import { clearCare, inCrisis, showCare } from './care.js?v=27';

const LONGEST_WAIT = 4000;
let busy = false;

// Saves a task with its first step. The same words twice are one task.
export function keepTask(title, step = null, minutes = null) {
  const same = [...store.openTasks(), ...store.parkedTasks()].find((task) => task.title.toLowerCase() === title.toLowerCase());
  if (same) return { task: same, again: true };
  const first = step ? { step, minutes } : shrink(title);
  const task = store.addTask(title);
  store.updateTask(task, { first_step: first.step, size_estimate: first.minutes });
  return { task, again: false };
}

export function openCapture() {
  clearCare($('capture-form'));
  $('capture-ai').hidden = aiState() !== 'ready';
  openSheet('sheet-capture', { focus: $('capture-title') });
}

async function save(event) {
  event.preventDefault();
  if (busy) return;
  const title = $('capture-title').value.trim();
  if (!title) { needWords($('capture-title')); return; }
  if (inCrisis(title)) { showCare($('capture-form'), title); return; }       // never a task, never sent

  const { task, again } = keepTask(title);
  $('capture-title').value = '';
  if (again) {
    store.makeCurrent(task);
    closeSheet();
    show('now');
    note('card-note', 'You already had this one. It’s here.');
    return;
  }
  refresh();
  if (aiState() !== 'ready') { closeSheet(); announce('Added.'); return; }

  busy = true;
  $('capture-save').textContent = 'Finding your first step…';
  const late = new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT, {}));
  const answer = await Promise.race([suggest(title), late]);
  busy = false;
  $('capture-save').textContent = 'Add task';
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
  if (answer.step) store.updateTask(task, { first_step: answer.step, size_estimate: answer.minutes, cue: answer.cue ?? null });
  if (openSheetId() === 'sheet-capture') closeSheet();
  refresh();
  announce('Added.');
}

export function setUpCapture() {
  $('capture-form').addEventListener('submit', save);
  $('capture-title').addEventListener('input', () => clearCare($('capture-form')));
}
