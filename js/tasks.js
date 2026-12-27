// Tasks: a plain list. Tapping a task puts it on the card.

import { $, defineScreen, el, refresh, show } from './ui.js';
import * as store from './store.js';
import { openCapture } from './capture.js';

function action(label, about, onClick) {
  const button = el('button', 'quiet', label);
  button.type = 'button';
  button.setAttribute('aria-label', `${label}: ${about}`);
  button.addEventListener('click', () => { onClick(); refresh(); });
  return button;
}

function fillText(parent, title, step) {
  parent.append(el('span', 'row-title', title));
  if (step && step !== title) parent.append(el('span', 'row-step', `Next step: ${step}`));
  return parent;
}

// One outlined box per item: what it is on top, what you can do with it underneath.
function row(content, buttons, className) {
  const item = el('li', className);
  const bar = el('div', 'row-actions');
  bar.append(...buttons);
  item.append(content, bar);
  return item;
}

function openRow(task, index) {
  const onCard = index === 0;
  const choose = () => { store.makeCurrent(task); show('now'); };
  const main = el('button', 'row-main');
  main.type = 'button';
  if (onCard) main.append(el('span', 'row-badge', 'On your card now'));
  fillText(main, task.title, store.stepOf(task));
  main.addEventListener('click', choose);

  const buttons = [action('Set aside', task.title, () => store.parkTask(task))];
  if (!onCard) {
    const use = action('Do this one', task.title, () => {});
    use.addEventListener('click', choose);
    buttons.unshift(use);
  }
  return row(main, buttons, onCard ? 'current' : '');
}

const asideRow = (task) => row(
  fillText(el('div', 'row-text'), task.title, store.stepOf(task)),
  [action('Move to To do', task.title, () => store.reopenTask(task))],
);

const thoughtRow = (thought) => row(
  fillText(el('div', 'row-text'), thought.text),
  [
    action('Make it a task', thought.text, () => openCapture({ thought })),
    action('Delete', thought.text, () => store.resolveThought(thought, 'dropped')),
  ],
);

function render() {
  const lists = {
    open: store.openTasks().map(openRow),
    aside: store.parkedTasks().map(asideRow),
    thought: store.parkedThoughts().map(thoughtRow),
  };
  for (const [name, rows] of Object.entries(lists)) {
    $(`${name}-list`).replaceChildren(...rows);
    $(`${name}-empty`).hidden = rows.length > 0;
  }
}

export function setUpTasks() {
  defineScreen('tasks', render);
  $('add-task').addEventListener('click', () => openCapture());
}
