// Tasks: one row each, under Today, Later or No date. The circle ticks it off; the rest of the row
// opens it, to change its name or day, pick it, set a time or delete it. Done shows what is finished.

import { stopTimerFor } from './focus.js?v=48';
import { $, announce, closeSheet, defineScreen, el, feel, icon, needWords, openSheet, refresh, show } from './ui.js?v=48';
import { badge } from './icons.js?v=48';
import { finishedTasks, openFinished } from './week.js?v=48';
import * as store from './store.js?v=48';
import { finishTask } from './celebration.js?v=48';
import { offerUndo } from './undo.js?v=48';
import { isAdvice, reply } from './tell.js?v=48';
import { dueLine, openReminders, openTimeSheet, reminderTime, remindersMissing } from './reminders.js?v=48';
import { dayKey as dateValue } from './when.js?v=48';
import { dayStart } from './days.js?v=48';
import { shrink } from './steps.js?v=48';

const GROUPS = ['Today', 'Later', 'No date'];
let opened = {};
let editing = null;              // the task in the sheet
let filter = 'open';             // or 'done'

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
  finishTask(task, { undoAlso: stopTimerFor(task, 'finished'), then: () => { refresh(); keepPlace(place, said); } });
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
  feel(done);
  const open = el('button', 'task-open');
  open.type = 'button';
  const words = el('span', 'words');
  if (index === 0) words.append(el('span', 'tag', 'On Home'));
  words.append(el('span', 'row-title', task.title));
  const step = store.stepOf(task);
  if (step !== task.title) words.append(el('span', 'row-step', `Next: ${step}`));
  const times = [dueLine(task), reminderTime(task)].filter(Boolean).join(', ');
  if (times) words.append(el('span', 'row-due', times));
  open.append(words, badge(task));
  open.addEventListener('click', () => openTask(task.id));
  line.append(done, open);
  item.append(line);
  return item;
}

// One finished task: a tap shows it, with what was written for it.
function doneRow(task) {
  const item = el('li', 'task');
  const open = el('button', 'task-open');
  open.type = 'button';
  const words = el('span', 'words');
  words.append(el('span', 'row-title', task.title));
  const mark = el('span', 'done-mark');
  mark.append(icon('i-check'));
  open.append(badge(task), words, mark);
  open.addEventListener('click', () => openFinished(task.id));
  item.append(open);
  return item;
}

function render() {
  const done = filter === 'done';
  $('task-filter').classList.toggle('second', done);
  for (const button of $('task-filter').querySelectorAll('button')) {
    const picked = button.dataset.list === filter;
    button.setAttribute('aria-pressed', String(picked));
    button.setAttribute('aria-selected', String(picked));
  }
  const finished = done ? finishedTasks() : [];
  $('done-list').replaceChildren(...finished.map(doneRow));
  $('done-list').hidden = !finished.length;
  $('done-empty').hidden = !done || finished.length > 0;
  // Tasks set aside in an earlier version come after the open ones.
  const all = [...store.openTasks(), ...store.parkedTasks()].map((task, index) => ({ task, index, group: groupOf(task, index) }));
  all.sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group));
  const rows = all.map(({ task, index, group }, i) => row(task, index, group !== all[i - 1]?.group ? group : ''));
  const list = $('open-list');
  // Syncing redraws often. Leave the list alone if nothing changed, so a screen reader
  // keeps its place.
  const same = rows.length === list.children.length && rows.every((each, i) => each.isEqualNode(list.children[i]));
  if (!same) list.replaceChildren(...rows);
  list.hidden = done || !rows.length;
  $('tasks-off').hidden = done || !remindersMissing(all.map(({ task }) => task));     // said once, not on every task
  $('open-empty').hidden = done || rows.length > 0;
  $('tasks-note').textContent = reply('tasks');
  $('tasks-note').classList.toggle('advice', isAdvice(reply('tasks')));
}

// ---------- One task ----------

export function openTask(id) {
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
  opened = { name: $('task-name').value, due: $('task-due').value };
  openSheet('sheet-task', { onDismiss: keepEdits });
}

// There is no Save button: what you changed is kept when the sheet closes. Only what you changed,
// so a newer copy from your other phone isn't written over.
function keepEdits() {
  const task = store.findTask(editing);
  if (!task) return;
  const changes = {};
  const title = $('task-name').value.trim().slice(0, 120);
  if (title && $('task-name').value !== opened.name && title !== task.title) {
    changes.title = title;
    // A step the phone made from the old name is made again from the new one.
    if (!task.substeps?.length && task.first_step === shrink(task.title).step) {
      Object.assign(changes, { first_step: shrink(title).step, size_estimate: shrink(title).minutes });
    }
  }
  const due = $('task-due').value;
  if (due !== opened.due) changes.deadline = due ? new Date(`${due}T23:59:00`).toISOString() : null;
  opened = { name: $('task-name').value, due };
  if (!Object.keys(changes).length) return;
  store.updateTask(task, changes);
  refresh();
  announce('Saved.');
}

function save(event) {
  event.preventDefault();          // Enter on the keyboard
  if (!$('task-name').value.trim()) { needWords($('task-name')); return; }
  keepEdits();
  closeSheet();
}

function choose() {
  keepEdits();
  const task = store.findTask(editing);
  closeSheet();
  if (!task) return;
  store.makeCurrent(task);
  show('now');
}

function remind() {
  keepEdits();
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
  for (const button of $('task-filter').querySelectorAll('button')) {
    button.addEventListener('click', () => { filter = button.dataset.list; render(); });
  }
  $('tasks-remind').addEventListener('click', openReminders);
  defineScreen('tasks', render);
  $('task-form').addEventListener('submit', save);
  $('task-choose').addEventListener('click', choose);
  $('task-time').addEventListener('click', remind);
  $('task-delete').addEventListener('click', remove);
}
