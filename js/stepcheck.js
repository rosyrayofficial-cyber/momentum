// Checks a step the user typed before it is saved. Too long or empty: says why.
// Vague: offers "Keep it anyway" and "Make it smaller".

import { el, growField } from './ui.js';
import { checkStep } from './core.js';
import { smallerStep } from './steps.js';
import { clearCare, inCrisis, showCare } from './care.js';

function boxFor(input) {
  let box = input.form.querySelector('.warn');
  if (box) return box;
  box = el('div', 'offer warn');
  const text = el('p', 'warn-text');
  text.setAttribute('role', 'status');
  const buttons = el('div', 'pair');
  for (const [name, label] of [['keep', 'Keep it anyway'], ['smaller', 'Make it smaller']]) {
    const button = el('button', 'secondary', label);
    button.type = 'button';
    button.dataset.warn = name;
    buttons.append(button);
  }
  box.append(text, buttons);
  input.after(box);
  input.addEventListener('input', () => { box.hidden = true; });
  return box;
}

export function hideStepCheck(input) {
  const box = input.form?.querySelector('.warn');
  if (box) box.hidden = true;
  if (input.form) clearCare(input.form);
}

export function checkTyped(input, title, onAccept) {
  const { step, error, warning } = checkStep(input.value);
  const box = boxFor(input);
  if (inCrisis(input.value)) { box.hidden = true; showCare(input.form, input.value); return; }
  if (!error && !warning) {
    box.hidden = true;
    onAccept(step);
    return;
  }
  box.hidden = false;
  box.querySelector('.warn-text').textContent = error ?? warning;
  box.querySelector('.pair').hidden = Boolean(error);
  if (error) { input.focus(); return; }
  box.querySelector('[data-warn="keep"]').onclick = () => { box.hidden = true; onAccept(step); };
  box.querySelector('[data-warn="smaller"]').onclick = () => {
    box.hidden = true;
    input.value = smallerStep(title, step);
    growField(input);
    input.focus();
  };
}
