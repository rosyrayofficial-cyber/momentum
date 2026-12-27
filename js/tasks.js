// Tasks: a plain list. Tapping a task puts it on the card.

import { $, announce, closeSheet, defineScreen, el, openSheet, refresh, show } from './ui.js';
import * as store from './store.js';
import { openCapture } from './capture.js';
import { offerUndo } from './undo.js';
import { openSubsteps } from './substeps.js';
import { openSteps } from './breakdown.js';

function action(label, about, onClick) {
  const button = el('button', 'quiet', label);
  button.type = 'button';
  button.setAttribute('aria-label', `${label}: ${about}`);
  button.addEventListener('click', () => {
    const list = button.closest('ul');
    const place = [...list.children].indexOf(button.closest('li'));
    onClick();
    refresh();
    // The row has moved or gone: stay near where the finger and the screen reader were.
    if (!list.isConnected || document.querySelector('dialog[open]') || button.isConnected) return;
    const next = list.children[Math.min(place, list.children.length - 1)];
    (next?.querySelector('button') ?? list.parentElement.querySelector('h2')).focus({ preventScroll: true });
    announce(`${label}: ${about}`);
  });
  return button;
}

function fillText(parent, title, step) {
  parent.append(el('span', 'row-title', title));
  if (step && step !== title) {
    const next = el('span', 'row-step');
    next.append(el('span', 'label', 'Next step '), step);
    parent.append(next);
  }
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

// The button a row is mostly there for.
const mainAction = (button) => { button.classList.add('main-action'); return button; };

function choose(task) {
  store.makeCurrent(store.findTask(task.id));
  show('now');
}

function deleteTask(task) {
  const undo = store.deleteTask(store.findTask(task.id));
  offerUndo('Deleted.', 10, undo, () => store.purge(task.id));
}

const remove = (task) => action('Delete', task.title, () => deleteTask(task));

// Everything else you can do with one task, behind its "More" button.
let menu = null;                 // the task the sheet is about

function openMenu(task) {
  menu = task;
  const steps = store.prefs.get('substeps', true);
  const treat = store.prefs.get('bundle', false);
  $('task-heading').textContent = task.title;
  $('task-edit').hidden = !steps && !treat;
  $('task-edit').textContent = steps && treat ? 'Edit steps and treat' : steps ? 'Edit the steps' : 'Add a treat';
  for (const button of $('sheet-task').querySelectorAll('.rows button')) {
    button.setAttribute('aria-label', `${button.textContent}: ${task.title}`);
  }
  openSheet('sheet-task');
}

// The row has moved or gone: land on the one that took its place.
function leave(change, said) {
  const rows = [...$('open-list').children];
  const place = rows.findIndex((row) => row.dataset.task === menu.id);
  closeSheet();
  change(store.findTask(menu.id));
  refresh();
  const next = $('open-list').children[Math.min(Math.max(place, 0), $('open-list').children.length - 1)];
  (next?.querySelector('button') ?? $('open-heading')).focus({ preventScroll: true });
  announce(said);
}

function openRow(task, index) {
  const onCard = index === 0;
  const main = el('button', 'row-main');
  main.type = 'button';
  if (onCard) main.append(el('span', 'row-badge', 'On your card now'));
  fillText(main, task.title, store.stepOf(task));
  main.addEventListener('click', () => choose(task));

  const first = mainAction(action(onCard ? 'See the steps' : 'Do this one', task.title, () => {}));
  first.addEventListener('click', () => (onCard ? openSteps(store.findTask(task.id)) : choose(task)));
  const more = action('More', task.title, () => {});
  more.addEventListener('click', () => openMenu(store.findTask(task.id)));
  const item = row(main, [first, more], onCard ? 'current' : '');
  item.dataset.task = task.id;
  return item;
}

function resumeRow(task) {
  const resume = mainAction(action('Resume', task.title, () => {}));
  resume.addEventListener('click', () => choose(task));
  return row(fillText(el('div', 'row-text'), task.title, store.stepOf(task)), [resume, remove(task)]);
}

const thoughtRow = (thought) => row(
  fillText(el('div', 'row-text'), thought.text),
  [
    mainAction(action('Make it a task', thought.text, () => openCapture({ thought }))),
    action('Delete', thought.text, () => {
      const undo = store.deleteThought(thought);
      offerUndo('Deleted.', 10, undo, () => store.purge(thought.id));
    }),
  ],
);

function render() {
  const lists = {
    open: store.openTasks().map(openRow),
    resume: store.parkedTasks().map(resumeRow),
    thought: store.parkedThoughts().map(thoughtRow),
  };
  for (const [name, rows] of Object.entries(lists)) {
    const list = $(`${name}-list`);
    // Syncing redraws often. Leave a list alone if nothing in it changed, so a screen
    // reader doesn't lose its place.
    const same = rows.length === list.children.length && rows.every((row, i) => row.isEqualNode(list.children[i]));
    if (!same) list.replaceChildren(...rows);
    if (name === 'resume') $('resume-section').hidden = !rows.length;    // only there when needed
    else $(`${name}-empty`).hidden = rows.length > 0;
  }
}

export function setUpTasks() {
  defineScreen('tasks', render);
  for (const heading of document.querySelectorAll('#screen-tasks h2')) heading.tabIndex = -1;
  $('add-task').addEventListener('click', () => openCapture());
  $('task-see').addEventListener('click', () => { closeSheet(); openSteps(store.findTask(menu.id)); });
  $('task-edit').addEventListener('click', () => openSubsteps(store.findTask(menu.id)));
  $('task-aside').addEventListener('click', () => leave((task) => store.parkTask(task), `Set aside: ${menu.title}`));
  $('task-delete').addEventListener('click', () => leave(deleteTask, 'Deleted.'));
}
