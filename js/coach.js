// Help that goes with being stuck or behind: a time to come back, a way out at the smallest step,
// a clean restart after days away, and a plan for a task that never got one.

import { $, closeSheet, el, note, openSheet, openSheetId, refresh, screenName, show } from './ui.js?v=50';
import * as store from './store.js?v=50';
import { badge, rememberIcon } from './icons.js?v=50';
import { aiState, talk } from './ai.js?v=50';
import { firstOf } from './capture.js?v=50';
import { makeSmaller } from './now.js?v=50';
import { startFocus, timerView } from './focus.js?v=50';
import { openHelp } from './lazy.js?v=50';
import { openTimeSheet } from './reminders.js?v=50';
import { say } from './tell.js?v=50';
import { pushState } from './push.js?v=50';
import { sayDay } from './when.js?v=50';
import { dayStart } from './days.js?v=50';
import { offerUndo } from './undo.js?v=50';

const DAY = 86_400_000;

// ---------- "When, then?" ----------

export function whenThen(task) {
  openTimeSheet(task, 'When, then?', (date) => {
    if (!date) return;
    const time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    say('now', `${pushState() === 'on' ? 'Back' : 'Noted for'} ${sayDay(date)} at ${time}.`);
  });
}

// ---------- Still stuck? ----------

let stuck = null;                       // the task the sheet is about

export function openStuck(task) {
  stuck = task.id;
  $('stuck-task').textContent = task.title;
  $('stuck-help').hidden = aiState() === 'none';
  openSheet('sheet-stuck');
}

const withStuck = (run) => () => {
  const task = store.findTask(stuck);
  closeSheet();
  if (task) run(task);
};

const WAYS = {
  'stuck-help': (task) => openHelp(task, 'now'),
  'stuck-want': (task) => { startFocus(task, 2); note('focus-note', 'Two minutes. Then stop if you like.'); },
  'stuck-today': whenThen,
  'stuck-drop': (task) => {
    const undo = store.deleteTask(task);
    refresh();
    offerUndo('Deleted.', 10, undo, () => store.purge(task.id));
  },
  'stuck-back': async (task) => { await makeSmaller(task); refresh(); },
};

// ---------- After days away ----------

const passed = (task) => !task.repeat_rule && Date.parse(task.deadline) < dayStart();

// Only due dates that have gone by. Reminders and repeats are left alone.
function clearDates() {
  const old = store.openTasks().filter(passed).map((task) => ({ task, deadline: task.deadline }));
  for (const { task } of old) store.updateTask(task, { deadline: null });
  closeSheet();
  refresh();
  offerUndo('Old dates cleared.', 10, () => {
    for (const { task, deadline } of old) store.updateTask(task, { deadline });
  });
}

// Shown once, on coming back after three days or more to a list full of dates that have gone by.
export function freshStart() {
  const last = store.prefs.get('seenAt');
  store.prefs.set('seenAt', Date.now());
  if (!last || Math.round((dayStart() - dayStart(last)) / DAY) < 3) return;
  if (screenName() !== 'now' || openSheetId() || timerView()) return;
  const open = store.openTasks();
  if (open.filter(passed).length < 3) return;
  $('fresh-list').replaceChildren(...open.slice(0, 3).map((task) => {
    const button = el('button');
    button.type = 'button';
    button.append(badge(task), el('span', 'words', task.title));
    button.addEventListener('click', () => { store.makeCurrent(task); closeSheet(); show('now'); });
    const item = el('li');
    item.append(button);
    return item;
  }));
  openSheet('sheet-fresh');
}

// ---------- A plan for a task that never got one ----------

// A task added without the AI (on the first visit, or while it couldn't be reached) is planned
// once, the same way a told task is. A minute's grace: a plan may already be on its way.
const asked = new Set();

export async function planIfNeeded(task) {
  if (!task || asked.has(task.id) || aiState() !== 'ready' || !navigator.onLine) return;
  if (task.substeps?.length || task.frozen_step || Date.now() - Date.parse(task.created_at) < 60_000) return;
  asked.add(task.id);
  if (store.prefs.get('planned', []).includes(task.id)) return;
  const answer = await talk({ text: task.title, speak: false });
  if (!Array.isArray(answer?.tasks)) return;                          // not answered: next time
  store.prefs.set('planned', [...store.prefs.get('planned', []), task.id].slice(-200));
  const [plan] = answer.tasks;
  const now = store.findTask(task.id);
  if (answer.tasks.length !== 1 || !plan.steps?.length || now?.status !== 'open') return;
  if (now.substeps?.length || now.frozen_step || timerView()) return;  // work has started: leave it
  rememberIcon(now.id, plan.icon);
  store.updateTask(now, firstOf({ ...plan, title: now.title }));
  refresh();
}

export function setUpCoach() {
  for (const [id, run] of Object.entries(WAYS)) $(id).addEventListener('click', withStuck(run));
  $('fresh-clear').addEventListener('click', clearDates);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') freshStart(); });
}
