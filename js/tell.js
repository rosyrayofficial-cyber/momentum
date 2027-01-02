// The box under Home and Tasks: tell Atlas what needs doing by typing it, or tap the circle and
// say it. Typed words are added right there, and Atlas answers in one short line.

import { $, announce, refresh, screenName, show, whenLeft } from './ui.js?v=44';
import * as store from './store.js?v=44';
import { aiState, talk } from './ai.js?v=44';
import { answerFromList, asking, keepTask, listed, missed, questionIn, runCommand } from './capture.js?v=44';
import { readTasks, sayDay, sayTime } from './when.js?v=44';
import { restsUntilDue } from './core.js?v=44';
import { pushState } from './push.js?v=44';
import { offerReminders, openVoice } from './lazy.js?v=44';
import { careBox, inCrisis } from './care.js?v=44';
import { deletePending, dropUndo, offerUndo, renameUndo } from './undo.js?v=44';

const WHERE = { 'tell-now': 'now', 'tell-tasks': 'tasks' };
const FRESH = 60_000;           // Atlas's answer stays for a minute, or until you do something else
const READING = 600_000;        // a longer one is something to read: it waits for you
const LONG = 70;

let answer = null;              // { where, text, at }
let busy = false;

export const isAdvice = (text) => text.length > LONG;
export const reply = (where) => (answer && answer.where === where && Date.now() - answer.at < (isAdvice(answer.text) ? READING : FRESH) ? answer.text : '');
export const forgetReply = () => { answer = null; };
export const say = (where, text) => respond(where, text);

function respond(where, text) {
  answer = { where, text, at: Date.now() };
  refresh();
}

// Said when the plan lands after the list was written, so the changed step doesn't surprise.
function planArrived(where) {
  if (answer?.where === where) respond(where, 'Here’s the plan.');
  else refresh();
}

// The circle listens while the field is empty, and sends once there are words.
function paint(form) {
  const words = Boolean(form.querySelector('input').value.trim());
  form.querySelector('button use').setAttribute('href', words ? '#i-send' : '#i-mic');
  form.querySelector('button').setAttribute('aria-label', words ? 'Send' : 'Talk to Atlas');
}

const SLOW = Symbol();          // capture is never held up by the AI for longer than this
const PATIENCE = 5_000;          // after this the phone writes the list, and the AI's plan replaces it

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

// "I took…", "I can't…", "ik ben…": said about themselves, not plainly a job. No cheerful first step
// is shown for these until the AI has read them.
const ABOUT_SELF = /^(?!(?:i (?:need|must|should|have to|ought to|got to)|i['’]?ve got to|i (?:have )?gotta|ik moet)\b)(?:i|i['’]?m|ik)\b/i;

const danger = (answer) => answer.care || answer.tasks?.some((task) => inCrisis(task.title ?? ''));

// A question about your own list is answered from this phone. It is never a task.
function answerQuestion(form, ask) {
  const field = form.querySelector('input');
  let where = WHERE[form.id];
  const line = answerFromList(ask);
  field.value = '';
  paint(form);
  if (ask === 'list' && where === 'now') { show('tasks'); where = 'tasks'; }
  respond(where, line);
  announce(line);
  field.blur();
}

// A change to the list, made on the phone. False when the words were a task after all.
async function changed(form, text) {
  const done = await runCommand(text);
  if (!done) return false;
  const field = form.querySelector('input');
  if (!done.keep) { field.value = ''; paint(form); }
  respond(WHERE[form.id], done.line);
  announce(done.line);
  field.blur();
  return true;
}

async function send(form, text) {
  const where = WHERE[form.id];
  const field = form.querySelector('input');
  if (inCrisis(text)) { careBox($(`${where}-care`), text); field.blur(); return; }       // never a task, never sent
  if (await changed(form, text)) return;
  const question = questionIn(text);
  if (question) { answerQuestion(form, question); return; }

  busy = true;
  field.readOnly = true;
  // The words are safe before anything is asked: if the app closes now, they are added next time.
  store.prefs.set('pendingTell', text);
  let heard = null;
  let asked = null;
  if (aiState() === 'ready' && navigator.onLine) {
    respond(where, 'One moment.');
    asked = talk({ text: text.slice(0, 1000), speak: false });
    heard = await Promise.race([asked, new Promise((resolve) => { setTimeout(resolve, PATIENCE, SLOW); })]);
    // A question has nothing to write down meanwhile: wait for the answer.
    if (heard === SLOW && (asking(text) || ABOUT_SELF.test(text))) heard = await asked;
  }
  busy = false;
  field.readOnly = false;
  if (store.prefs.get('pendingTell') !== text) return;           // signed out or cleared meanwhile
  store.prefs.set('pendingTell', null);
  const late = heard === SLOW;
  // The AI may read danger in words the phone's own check missed.
  if (heard && !late && danger(heard)) { care(where, text); return; }
  if (heard && !late && heard.ask) { answerQuestion(form, heard.ask); return; }
  // A question the AI couldn't answer just now stays in the box. It is not a task.
  if (asking(text) && (!heard || heard.failed)) {
    const line = aiState() === 'ready' ? 'I couldn’t answer just now. Try again.' : 'Sign in and I can answer that.';
    respond(where, line);
    announce(line);
    return;
  }
  const tasks = listed(late ? null : heard, text);

  const hadTasks = Boolean(store.currentTask());
  let added = keepAll(tasks);
  let fresh = added.filter((entry) => !entry.again);
  let offered = null;            // the Undo for what was just added
  let said = '';
  let undone = false;
  if (late) {
    Promise.all([asked, import('./late.js?v=44')]).then(([answer, { upgrade }]) => {
      if (danger(answer)) { care(where, text, added); return; }
      if (undone) return;                           // taken back: the late plan must not return any of it
      const next = upgrade(added, answer, text);
      if (!next) {                                  // no plan after all: stop promising one
        const after = answer?.failed ? missed(answer) : !answer?.tasks?.length && answer?.reply ? ` ${answer.reply}` : '';
        if (said && reply(where) === said) respond(where, said.replace(' Writing the plan.', after));
        return;
      }
      added = next;
      fresh = added.filter((entry) => !entry.again);
      if (offered && fresh.length) renameUndo(offered, addedLabel(fresh.length));
      else if (offered) dropUndo(offered);
      if (added.length) { planArrived(where); return; }
      respond(where, answer.ask ? answerFromList(answer.ask) : answer.reply);
    });
  }
  if (!added.length) {
    // A general question gets its answer. Otherwise the words stay in the field.
    const answered = !late && heard?.reply && !heard.failed;
    if (answered) { field.value = ''; paint(form); }
    const line = answered ? heard.reply : 'No task in that. Tell me one thing.';
    respond(where, line);
    announce(line);
    return;
  }
  field.value = '';
  paint(form);
  const count = fresh.length;
  const timed = added.find((entry) => entry.at);
  const on = pushState() === 'on';
  const time = !timed ? '' : on ? `Reminder ${sayTime(timed.at)}.` : `Noted for ${sayTime(timed.at)}. Reminders are off.`;
  const got = count === 1 ? 'Got it.' : `Got ${count}.`;
  const more = count === 1 ? 'Added' : `Added ${count}`;
  const unread = ABOUT_SELF.test(text) && (!heard || heard.failed);
  // Something that only repeats on a later day isn't on Home yet: say when it will be.
  const resting = count && fresh.every(({ task }) => restsUntilDue(task)) ? sayDay(fresh[0].task.remind_at ?? fresh[0].task.deadline) : '';
  const line = (!count ? time || 'Already on your list.'
    : resting ? `Added for ${resting}.`
    : !hadTasks && !unread ? `${got} ${time || (count === 1 ? 'Start here.' : 'Start with this.')}`
      : time ? `${more}. ${time}` : `${more} to your list.`) + (count ? (late ? ' Writing the plan.' : missed(heard)) : '');
  // Saying a task again with another day or time changes it: that is said, and can be taken back.
  const again = count ? [] : added.filter((entry) => entry.before);
  const shown = !again.length ? line : time ? `Moved ${again[0].task.title}. ${time}` : `Updated ${again[0].task.title}.`;
  said = shown;
  respond(where, shown);
  announce(shown);
  if (again.length && !deletePending()) {
    offerUndo(`Changed: ${again[0].task.title}`, 10, () => {
      for (const { task, before } of again) store.updateTask(task, before);
      forgetReply();
    });
  }
  // A delete that can still be undone keeps its Undo: what was just added is easy to remove.
  if (count && !deletePending()) {
    offered = offerUndo(addedLabel(count), 10, () => {
      undone = true;
      for (const { task } of fresh) { store.deleteTask(task); store.purge(task.id); }
      forgetReply();
    });
  }
  if (where === screenName()) field.blur();
  if (timed && !on && where === screenName()) offerReminders();
}

const addedLabel = (count) => (count === 1 ? 'Added.' : `Added ${count}.`);

const keepAll = (tasks) => tasks.filter((task) => task.title?.trim()).map(keepTask);

// Words that were sent as the app closed are added now.
export function recoverTold() {
  const text = store.prefs.get('pendingTell');
  if (!text) return;
  store.prefs.set('pendingTell', null);
  if (!inCrisis(text) && !asking(text) && keepAll(readTasks(text)).length) refresh();
}

export function setUpTell() {
  // Atlas's answer belongs to the screen it was given on. Advice is still there on the way back.
  const leave = () => { if (answer && !isAdvice(answer.text)) forgetReply(); };
  whenLeft('now', leave);
  whenLeft('tasks', leave);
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
