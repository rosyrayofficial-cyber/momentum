// The steps of one task, ticked off as they're done, and the thing you enjoy that goes
// with it. Both are opened from the task's row in Tasks.

import { $, announce, el, growField, openSheet, refresh } from './ui.js';
import * as store from './store.js';
import { offerUndo } from './undo.js';
import { checkTyped, hideStepCheck } from './stepcheck.js';
import { shrink } from './steps.js';
import { progressOf } from './chain.js';
import { celebrateStep, snapshot } from './completion.js';

const MOST = 30;          // steps for one task
let task = null;

function save(steps) {
  store.updateTask(task, { substeps: steps.length ? steps : null });
  if (steps.length || task.first_step !== store.FINISH_STEP) { store.afterTicking(task); return; }
  const standard = shrink(task.title);                    // no steps left at all: start over
  store.updateTask(task, { first_step: standard.step, size_estimate: standard.minutes });
}

function row(step, index) {
  const item = el('li');
  const label = el('label', 'switch-row');
  const box = el('input', 'tick');
  box.type = 'checkbox';
  box.checked = step.done;
  box.addEventListener('change', () => {
    const [was, ghost] = [progressOf(task).done, box.checked ? snapshot(item) : null];
    save(task.substeps.map((other, at) => (at === index ? { ...other, done: box.checked } : other)));
    refresh();
    list();
    $('substep-list').querySelectorAll('input')[index]?.focus();
    if (box.checked) celebrateStep({ ...progressOf(task), was, ghost });
  });
  label.append(box, el('span', step.done ? 'ticked' : '', step.text));
  const remove = el('button', 'quiet', 'Remove');
  remove.type = 'button';
  remove.setAttribute('aria-label', `Remove: ${step.text}`);
  remove.addEventListener('click', () => {
    const before = task.substeps;
    save(before.filter((_, at) => at !== index));
    offerUndo('Deleted.', 10, () => { save(before); list(); });
    refresh();
    list();
    announce('Deleted.');
  });
  item.append(label, remove);
  return item;
}

function list() {
  const steps = task.substeps ?? [];
  $('substep-list').replaceChildren(...steps.map(row));
  $('substep-form').hidden = steps.length >= MOST;
}

export function openSubsteps(forTask) {
  task = forTask;
  $('substeps-heading').textContent = task.title;
  $('substeps-part').hidden = !store.prefs.get('substeps', true);
  $('want-form').hidden = !store.prefs.get('bundle', false);
  $('substep-input').value = '';
  $('want-input').value = task.want ?? '';
  $('want-status').textContent = '';
  hideStepCheck($('substep-input'));
  list();
  openSheet('sheet-substeps');
  growField($('substep-input'));
}

export function setUpSubsteps() {
  $('substep-form').addEventListener('submit', (event) => {
    event.preventDefault();
    checkTyped($('substep-input'), task.title, (text) => {
      save([...(task.substeps ?? []), { text, done: false }]);
      $('substep-input').value = '';
      growField($('substep-input'));
      $('substep-input').focus();
      refresh();
      list();
      announce('Step added.');
    });
  });
  $('want-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const want = $('want-input').value.trim() || null;
    store.updateTask(task, { want });
    $('want-status').textContent = want ? 'Saved.' : 'Removed.';
  });
}
