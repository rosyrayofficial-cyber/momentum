// The sheet that asks for one step. With a suggestion it offers "Use this" and
// "Write my own". Without one it is a single field and "Save".
// It can also show the AI's one clarifying question.

import { $, closeSheet, openSheet, openSheetId } from './ui.js';

const HINT = 'Something you can do right now, in a few words.';
let onSave = () => {};
let onAnswer = null;        // set while a question is showing
let turn = 0;

function fill({ label, value, save, other }) {
  $('step-label').textContent = label;
  $('step-input').value = value;
  $('step-save').textContent = save;
  $('step-other').hidden = !other;
}

export function askForStep({ heading, suggestion = '', onSave: callback, onDismiss }) {
  const mine = ++turn;
  let shown = suggestion;
  onSave = callback;
  onAnswer = null;
  $('step-heading').textContent = heading;
  fill({ label: suggestion ? 'Start with this, or change it.' : HINT, value: suggestion, save: suggestion ? 'Use this' : 'Save', other: Boolean(suggestion) });
  // With a suggestion, leave the keyboard closed: the usual answer is one tap.
  openSheet('sheet-step', { onDismiss, focus: suggestion ? undefined : $('step-input') });

  // For an answer that arrives later.
  return {
    untouched: () => mine === turn && openSheetId() === 'sheet-step'
      && $('step-input').value === shown && document.activeElement !== $('step-input'),
    say(label) { $('step-label').textContent = label; },
    offer(step, label) {
      shown = step;
      fill({ label, value: step, save: 'Use this', other: true });
    },
    ask(question, callback) {
      onAnswer = callback;
      fill({ label: question, value: '', save: 'Answer', other: true });
    },
  };
}

export function setUpStepSheet() {
  $('step-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const text = $('step-input').value.trim();
    if (!text) { $('step-input').focus(); return; }
    const answer = onAnswer;
    onAnswer = null;
    if (answer) { answer(text); return; }
    turn++;
    closeSheet();
    onSave(text);
  });
  $('step-other').addEventListener('click', () => {
    onAnswer = null;
    fill({ label: HINT, value: '', save: 'Save', other: false });
    $('step-input').focus();
  });
}
