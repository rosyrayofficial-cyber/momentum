// The sheet that asks for one step. With a suggestion it offers "Use this" and
// "Write my own". Without one it is a single field and "Save".

import { $, closeSheet, openSheet } from './ui.js';

const HINT = 'Something you can do right now, in a few words.';
let onSave = () => {};

export function askForStep({ heading, suggestion = '', onSave: callback, onDismiss }) {
  onSave = callback;
  $('step-heading').textContent = heading;
  $('step-label').textContent = suggestion ? 'Start with this, or change it.' : HINT;
  $('step-input').value = suggestion;
  $('step-save').textContent = suggestion ? 'Use this' : 'Save';
  $('step-other').hidden = !suggestion;
  // With a suggestion, leave the keyboard closed: the usual answer is one tap.
  openSheet('sheet-step', { onDismiss, focus: suggestion ? undefined : $('step-input') });
}

export function setUpStepSheet() {
  $('step-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const step = $('step-input').value.trim();
    if (!step) { $('step-input').focus(); return; }
    closeSheet();
    onSave(step);
  });
  $('step-other').addEventListener('click', () => {
    $('step-label').textContent = HINT;
    $('step-input').value = '';
    $('step-save').textContent = 'Save';
    $('step-other').hidden = true;
    $('step-input').focus();
  });
}
