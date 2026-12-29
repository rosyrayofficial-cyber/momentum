// The box under Home and Tasks: tell Atlas what needs doing by typing it, or tap the circle and
// say it. Typed words are added right there, and Atlas answers in one short line.

import { $, announce, refresh, screenName, show, whenLeft } from './ui.js?v=29';
import * as store from './store.js?v=29';
import { aiState, talk } from './ai.js?v=29';
import { keepTask, listed } from './capture.js?v=29';
import { readTasks, sayTime } from './when.js?v=29';
import { pushState } from './push.js?v=29';
import { offerReminders } from './reminders.js?v=29';
import { openVoice } from './voice.js?v=29';
import { careBox, inCrisis } from './care.js?v=29';
import { deletePending, offerUndo } from './undo.js?v=29';

const WHERE = { 'tell-now': 'now', 'tell-tasks': 'tasks' };
const FRESH = 60_000;           // Atlas's answer stays for a minute, or until you do something else

let answer = null;              // { where, text, at }
let busy = false;

export const reply = (where) => (answer && answer.where === where && Date.now() - answer.at < FRESH ? answer.text : '');
export const forgetReply = () => { answer = null; };

function respond(where, text) {
  answer = { where, text, at: Date.now() };
  refresh();
}

// The circle listens while the field is empty, and sends once there are words.
function paint(form) {
  const words = Boolean(form.querySelector('input').value.trim());
  form.querySelector('use').setAttribute('href', words ? '#i-send' : '#i-mic');
  form.querySelector('button').setAttribute('aria-label', words ? 'Send' : 'Talk to Atlas');
}

const SLOW = Symbol();          // capture is never held up by the AI for longer than this
const PATIENCE = 4_000;

// Someone may be in danger. Nothing is kept, and where to get help is shown, even if they have
// moved to another screen since.
function care(where, text, added = []) {
  for (const { task, again } of added) if (!again) { store.deleteTask(task); store.purge(task.id); }
  forgetReply();
  if (screenName() !== where) show(where);
  refresh();
  careBox($(`${where}-care`), text);
  document.activeElement?.blur();
}

const danger = (answer) => answer.care || answer.tasks?.some((task) => inCrisis(task.title ?? ''));

async function send(form, text) {
  const where = WHERE[form.id];
  const field = form.querySelector('input');
  if (inCrisis(text)) { careBox($(`${where}-care`), text); field.blur(); return; }       // never a task, never sent

  busy = true;
  field.readOnly = true;
  // The words are safe before anything is asked: if the app closes now, they are added next time.
  store.prefs.set('pendingTell', text);
  let heard = null;
  let asked = null;
  if (aiState() === 'ready' && navigator.onLine) {
    respond(where, 'One moment.');
    asked = talk({ text: text.slice(0, 600), speak: false });
    heard = await Promise.race([asked, new Promise((resolve) => { setTimeout(resolve, PATIENCE, SLOW); })]);
  }
  busy = false;
  field.readOnly = false;
  if (store.prefs.get('pendingTell') !== text) return;           // signed out or cleared meanwhile
  store.prefs.set('pendingTell', null);
  const late = heard === SLOW;
  // The AI may read danger in words the phone's own check missed.
  if (heard && !late && danger(heard)) { care(where, text); return; }
  const tasks = listed(late ? null : heard, text);

  const hadTasks = Boolean(store.currentTask());
  const added = keepAll(tasks);
  if (late) asked.then((answer) => { if (danger(answer)) care(where, text, added); });
  if (!added.length) { respond(where, 'No task in that. Tell me one thing.'); return; }      // the words stay in the field
  field.value = '';
  paint(form);
  const fresh = added.filter((entry) => !entry.again);
  const count = fresh.length;
  const timed = added.find((entry) => entry.at);
  const on = pushState() === 'on';
  const time = !timed ? '' : on ? `Reminder ${sayTime(timed.at)}.` : `Noted for ${sayTime(timed.at)}. Reminders are off.`;
  const got = count === 1 ? 'Got it.' : `Got ${count}.`;
  const more = count === 1 ? 'Added' : `Added ${count}`;
  const line = !count ? time || 'Already on your list.'
    : !hadTasks ? `${got} ${time || (count === 1 ? 'Start here.' : 'Start with this.')}`
      : time ? `${more}. ${time}` : `${more} to your list.`;
  respond(where, line);
  announce(line);
  // A delete that can still be undone keeps its Undo: what was just added is easy to remove.
  if (count && !deletePending()) {
    offerUndo(count === 1 ? 'Added.' : `Added ${count}.`, 10, () => {
      for (const { task } of fresh) { store.deleteTask(task); store.purge(task.id); }
      forgetReply();
    });
  }
  if (where === screenName()) field.blur();
  if (timed && !on && where === screenName()) offerReminders();
}

const keepAll = (tasks) => tasks.filter((task) => task.title?.trim())
  .map((task) => keepTask(task.title.trim().slice(0, 120), task.step, task.minutes, task.at));

// Words that were sent as the app closed are added now.
export function recoverTold() {
  const text = store.prefs.get('pendingTell');
  if (!text) return;
  store.prefs.set('pendingTell', null);
  const tasks = readTasks(text);
  if (!inCrisis(text) && keepAll(tasks).length) refresh();
}

export function setUpTell() {
  // Atlas's answer belongs to the screen it was given on.
  whenLeft('now', forgetReply);
  whenLeft('tasks', forgetReply);
  for (const form of document.querySelectorAll('form.tell')) {
    const field = form.querySelector('input');
    field.addEventListener('input', () => { $(`${WHERE[form.id]}-care`).hidden = true; paint(form); });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (busy) return;
      const text = field.value.trim();
      $(`${WHERE[form.id]}-care`).hidden = true;
      if (text) send(form, text);
      else openVoice(screenName());
    });
  }
}
