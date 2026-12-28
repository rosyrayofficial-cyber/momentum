// The sheet that asks for one step. With a suggestion it offers "Use this step" and
// "Write my own". Without one it is a single field and "Save".
//
// Anything the AI sends arrives in its own box above the field, with its own button, so
// nothing ever changes under a thumb that is about to tap.

import { $, announce, closeSheet, growField, openSheet, openSheetId } from './ui.js';
import { checkTyped, hideStepCheck } from './stepcheck.js';
import { inCrisis, showCare } from './care.js';

const HINT = 'Something you can do right now, in a few words.';
let onSave = () => {};
let onAnswer = null;        // set while the AI's question is being answered
let onOffer = () => {};
let turn = 0;
let taskTitle = '';

function fill({ label, value, save, other }) {
  hideStepCheck($('step-input'));
  $('step-label').textContent = label;
  $('step-input').value = value;
  $('step-save').textContent = save;
  $('step-other').hidden = !other;
  growField($('step-input'));
}

function box(label, text, button, onTap) {
  $('step-ai-label').textContent = label;
  $('step-ai-text').textContent = text;
  $('step-ai-use').textContent = button;
  onOffer = onTap;
  $('step-ai').hidden = false;
  $('step-status').textContent = '';
  announce(`${label}: ${text}`, 'step-live');
}

export function askForStep({ heading, title = '', suggestion = '', onSave: callback, onDismiss }) {
  const mine = ++turn;
  taskTitle = title;
  onSave = callback;
  onAnswer = null;
  $('step-heading').textContent = heading;
  $('step-ai').hidden = true;
  $('step-status').textContent = '';
  $('step-live').textContent = '';
  // With a suggestion, leave the keyboard closed: the usual answer is one tap.
  fill({ label: suggestion ? 'Start with this, or change it.' : HINT, value: suggestion, save: suggestion ? 'Use this step' : 'Save', other: Boolean(suggestion) });
  openSheet('sheet-step', { onDismiss, focus: suggestion ? undefined : $('step-input') });
  growField($('step-input'));      // again, now that it can be measured

  // For an answer that arrives later.
  return {
    open: () => mine === turn && openSheetId() === 'sheet-step',
    say(text) {
      $('step-status').textContent = text;
    },
    offer(step, onUse) {
      box('AI suggests', step, 'Use AI step', () => {
        turn++;
        closeSheet();
        onUse();
      });
    },
    ask(question, callback_) {
      box('AI asks', question, 'Answer it', () => {
        $('step-ai').hidden = true;
        onAnswer = callback_;
        fill({ label: question, value: '', save: 'Send answer', other: true });
        $('step-input').focus();
      });
    },
  };
}

export function setUpStepSheet() {
  $('step-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const text = $('step-input').value.trim();
    if (inCrisis(text)) { showCare($('step-form'), text); return; }
    const answer = onAnswer;
    if (answer) { onAnswer = null; answer(text); return; }
    checkTyped($('step-input'), taskTitle, (step) => {
      turn++;
      closeSheet();
      onSave(step);
    });
  });
  $('step-ai-use').addEventListener('click', () => onOffer());
  $('step-other').addEventListener('click', () => {
    onAnswer = null;
    fill({ label: HINT, value: '', save: 'Save', other: false });
    $('step-input').focus();
  });
}
