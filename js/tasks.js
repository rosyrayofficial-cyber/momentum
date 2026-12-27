// Tasks: a plain list. Tapping a task puts it on the card.

import { $, defineScreen, el, refresh, show } from './ui.js';
import * as store from './store.js';
import { openCapture } from './capture.js';

function quietButton(label, about, onClick) {
  const button = el('button', 'quiet', label);
  button.type = 'button';
  button.setAttribute('aria-label', `${label}: ${about}`);
  button.addEventListener('click', () => { onClick(); refresh(); });
  return button;
}

function fillText(parent, title, step) {
  parent.append(el('span', 'row-title', title));
  if (step && step !== title) parent.append(el('span', 'row-step', step));
  return parent;
}

function openRow(task) {
  const row = el('li');
  const main = fillText(el('button', 'row-main'), task.title, store.stepOf(task));
  main.type = 'button';
  main.addEventListener('click', () => { store.makeCurrent(task); show('now'); });
  row.append(main, quietButton('Park', task.title, () => store.parkTask(task)));
  return row;
}

function parkedTaskRow(task) {
  const row = el('li');
  row.append(
    fillText(el('div', 'row-text'), task.title, store.stepOf(task)),
    quietButton('Bring back', task.title, () => store.reopenTask(task)),
  );
  return row;
}

function thoughtRow(thought) {
  const row = el('li');
  row.append(
    fillText(el('div', 'row-text'), thought.text),
    quietButton('Make a task', thought.text, () => openCapture({ thought })),
    quietButton('Drop', thought.text, () => store.resolveThought(thought, 'dropped')),
  );
  return row;
}

function render() {
  const open = store.openTasks().map(openRow);
  const parked = [...store.parkedThoughts().map(thoughtRow), ...store.parkedTasks().map(parkedTaskRow)];
  $('open-list').replaceChildren(...open);
  $('parked-list').replaceChildren(...parked);
  $('open-empty').hidden = open.length > 0;
  $('parked-empty').hidden = parked.length > 0;
}

export function setUpTasks() {
  defineScreen('tasks', render);
  $('add-task').addEventListener('click', () => openCapture());
}
