// Tasks: one card each, with what you can do with it written on buttons.

import { $, announce, defineScreen, el, refresh, show } from './ui.js?v=30';
import * as store from './store.js?v=30';
import { finishTask } from './celebration.js?v=30';
import { offerUndo } from './undo.js?v=30';
import { reply } from './tell.js?v=30';
import { dueLine, openTimeSheet, reminderLine } from './reminders.js?v=30';

function action(label, task, className, onClick) {
  const button = el('button', className, label);
  button.type = 'button';
  button.setAttribute('aria-label', `${label}: ${task.title}`);
  button.addEventListener('click', () => {
    const list = $('open-list');
    const place = [...list.children].indexOf(button.closest('li'));
    onClick(store.findTask(task.id));
    // The card has moved or gone: stay near where the finger and the screen reader were.
    if (document.querySelector('dialog[open]') || button.isConnected) return;
    const next = list.children[Math.min(place, list.children.length - 1)];
    (next?.querySelector('button') ?? $('screen-tasks').querySelector('h1')).focus({ preventScroll: true });
    announce(`${label}: ${task.title}`);
  });
  return button;
}

function choose(task) {
  store.makeCurrent(task);
  show('now');
}

function remove(task) {
  const undo = store.deleteTask(task);
  refresh();
  offerUndo('Deleted.', 10, undo, () => store.purge(task.id));
}

const done = (task) => finishTask(task, { then: refresh });

function card(task, index) {
  const item = el('li', 'task');
  item.dataset.task = task.id;
  if (index === 0) item.append(el('span', 'badge', 'On Home'));
  item.append(el('p', 'row-title', task.title));
  const due = dueLine(task);
  if (due) item.append(el('p', 'row-due', due));
  const step = store.stepOf(task);
  if (step !== task.title) item.append(el('p', 'row-step', `Next: ${step}`));
  const reminder = reminderLine(task);
  if (reminder) item.append(el('p', 'row-step', reminder));
  const bar = el('div', 'row-actions');
  if (index) bar.append(action('Do this one', task, 'primary', choose));
  const time = action(reminder ? 'Change time' : 'Remind me', task, '', openTimeSheet);
  time.dataset.remind = '';
  bar.append(action('Mark done', task, '', done), time, action('Delete', task, '', remove));
  item.append(bar);
  return item;
}

function render() {
  // Tasks set aside in an earlier version come after the open ones.
  const rows = [...store.openTasks(), ...store.parkedTasks()].map(card);
  const list = $('open-list');
  // Syncing redraws often. Leave the list alone if nothing changed, so a screen reader
  // keeps its place.
  const same = rows.length === list.children.length && rows.every((row, i) => row.isEqualNode(list.children[i]));
  if (!same) list.replaceChildren(...rows);
  list.hidden = !rows.length;
  $('open-empty').hidden = rows.length > 0;
  $('tasks-note').textContent = reply('tasks');
}

export function setUpTasks() {
  defineScreen('tasks', render);
}
