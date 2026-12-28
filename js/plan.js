// "When will you do the first step?" An if-then plan, asked after a task is saved.
// Skipping it, or closing the sheet, loses nothing.

import { $, closeSheet, needWords, openSheet, refresh } from './ui.js';
import { clearCare, inCrisis, showCare } from './care.js';
import * as store from './store.js';
import { planLine } from './core.js';

const FIELDS = {
  time: ['What time?', '9 in the morning'],
  after: ['After what?', 'breakfast'],
  place: ['Where?', 'the library'],
};

let task = null;
let kind = null;

export function askPlan(forTask) {
  if (!store.prefs.get('askPlan', false)) return;
  task = forTask;
  kind = null;
  $('plan-form').hidden = true;
  clearCare($('plan-form'));
  for (const button of document.querySelectorAll('[data-plan]')) button.setAttribute('aria-pressed', 'false');
  openSheet('sheet-plan');
}

export function setUpPlan() {
  for (const button of document.querySelectorAll('[data-plan]')) {
    button.addEventListener('click', () => {
      kind = button.dataset.plan;
      for (const other of document.querySelectorAll('[data-plan]')) other.setAttribute('aria-pressed', String(other === button));
      const [label, example] = FIELDS[kind];
      $('plan-label').textContent = label;
      $('plan-input').placeholder = `For example: ${example}`;
      $('plan-input').value = '';
      $('plan-form').hidden = false;
      $('plan-input').focus();
    });
  }
  $('plan-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const line = planLine(kind, $('plan-input').value);
    if (!line) { needWords($('plan-input')); return; }
    if (inCrisis($('plan-input').value)) { showCare($('plan-form'), $('plan-input').value); return; }
    store.updateTask(task, { if_then_plan: line });
    closeSheet();
    refresh();
  });
  $('plan-skip').addEventListener('click', closeSheet);
}
