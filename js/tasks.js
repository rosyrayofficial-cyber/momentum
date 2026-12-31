// Tasks: one row each, under Today, Later or No date. The circle ticks it off; the rest of the row
// opens it, to change its name or day, pick it, set a time or delete it.

import { $, announce, closeSheet, defineScreen, el, needWords, openSheet, refresh, show } from './ui.js?v=34';
import * as store from './store.js?v=34';
import { finishTask } from './celebration.js?v=34';
import { offerUndo } from './undo.js?v=34';
import { isAdvice, reply } from './tell.js?v=34';
import { dueLine, openReminders, openTimeSheet, reminderTime, remindersMissing } from './reminders.js?v=34';
import { dayKey as dateValue } from './when.js?v=34';
import { dayStart } from './days.js?v=34';
import { shrink } from './steps.js?v=34';

const GROUPS = ['Today', 'Later', 'No date'];
let editing = null;              // the task in the sheet

function groupOf(task, index) {
  const end = dayStart() + 86_400_000;
  const times = [task.remind_at, task.deadline].map(Date.parse).filter(Number.isFinite);
  if (index === 0 || times.some((time) => time < end)) return 'Today';
  return times.length ? 'Later' : 'No date';
}

// The row has moved or gone: stay near where the finger and the screen reader were.
function keepPlace(place, said) {
  if (document.querySelector('dialog[open]')) return;
  const list = $('open-list');
  const next = list.children[Math.min(place, list.children.length - 1)];
  (next?.querySelector('button') ?? $('screen-tasks').querySelector('h1')).focus({ preventScroll: true });
  announce(said);
}

const placeOf = (id) => [...$('open-list').children].findIndex((item) => item.dataset.task === id);

function tick(id) {
  const task = store.findTask(id);
  const place = placeOf(id);
  const said = `Mark done: ${task.title}`;
  finishTask(task, { then: () => { refresh(); keepPlace(place, said); } });
}

function row(task, index, heading) {
  const item = el('li', 'task');
  item.dataset.task = task.id;
  if (heading) item.append(el('h2', 'group', heading));
  const line = el('div', 'row-task');
  const done = el('button', 'tick');
  done.type = 'button';
  done.setAttribute('aria-label', `Mark done: ${task.title}`);
  done.append(el('i'));
  done.addEventListener('click', () => tick(task.id));
  const open = el('button', 'task-open');
  open.type = 'button';
  const words = el('span', 'words');
  if (index === 0) words.append(el('span', 'badge', 'On Home'));
  words.append(el('span', 'row-title', task.title));
  const step = store.stepOf(task);
  if (step !== task.title) words.append(el('span', 'row-step', `Next: ${step}`));
  const times = [dueLine(task), reminderTime(task)].filter(Boolean).join(' · ');
  if (times) words.append(el('span', 'row-due', times));
  open.append(words);
  open.addEventListener('click', () => openTask(task.id));
  line.append(done, open);
  item.append(line);
  return item;
}

function render() {
  // Tasks set aside in an earlier version come after the open ones.
  const all = [...store.openTasks(), ...store.parkedTasks()].map((task, index) => ({ task, index, group: groupOf(task, index) }));
  all.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));
  const rows = all.map(({ task, index, group }, i) => row(task, index, group !== all[i - 1]?.group ? group : ''));
  const list = $('open-list');
  // Syncing redraws often. Leave the list alone if nothing changed, so a screen reader
  // keeps its place.
  const same = rows.length === list.children.length && rows.every((each, i) => each.isEqualNode(list.children[i]));
  if (!same) list.replaceChildren(...rows);
  list.hidden = !rows.length;
  $('tasks-off').hidden = !remindersMissing(all.map(({ task }) => task));     // said once, not on every task
  $('open-empty').hidden = rows.length > 0;
  $('tasks-note').textContent = reply('tasks');
  $('tasks-note').classList.toggle('advice', isAdvice(reply('tasks')));
}

// ---------- One task ----------

function openTask(id) {
  const task = store.findTask(id);
  if (!task) return;
  editing = id;
  $('task-name').value = task.title;
  $('task-due').value = task.deadline ? dateValue(new Date(task.deadline)) : '';
  const step = store.stepOf(task);
  $('task-step').hidden = step === task.title;
  $('task-step').textContent = `Next: ${step}`;
  $('task-choose').hidden = store.currentTask() === task;
  $('task-time').textContent = reminderTime(task) ? 'Change time' : 'Remind me';
  openSheet('sheet-task');
}

function save(event) {
  event.preventDefault();
  const task = store.findTask(editing);
  const title = $('task-name').value.trim().slice(0, 120);
  if (!task) { closeSheet(); return; }
  if (!title) { needWords($('task-name')); return; }
  const changes = { title };
  // A step the phone made from the old name is made again from the new one.
  if (title !== task.title && !task.substeps?.length && task.first_step === shrink(task.title).step) {
    Object.assign(changes, { first_step: shrink(title).step, size_estimate: shrink(title).minutes });
  }
  const due = $('task-due').value;
  if (due !== (task.deadline ? dateValue(new Date(task.deadline)) : '')) {
    changes.deadline = due ? new Date(`${due}T23:59:00`).toISOString() : null;
  }
  store.updateTask(task, changes);
  closeSheet();
  refresh();
  announce('Saved.');
}

function choose() {
  const task = store.findTask(editing);
  closeSheet();
  if (!task) return;
  store.makeCurrent(task);
  show('now');
}

function remind() {
  const task = store.findTask(editing);
  if (task) openTimeSheet(task);
}

function remove() {
  const task = store.findTask(editing);
  closeSheet();
  if (!task) return;
  const place = placeOf(task.id);
  const said = `Delete: ${task.title}`;
  const undo = store.deleteTask(task);
  refresh();
  offerUndo('Deleted.', 10, undo, () => store.purge(task.id));
  keepPlace(place, said);
}

export function setUpTasks() {
  $('tasks-remind').addEventListener('click', openReminders);
  defineScreen('tasks', render);
  $('task-form').addEventListener('submit', save);
  $('task-choose').addEventListener('click', choose);
  $('task-time').addEventListener('click', remind);
  $('task-delete').addEventListener('click', remove);
}
