// "Help me with this": a chat that does one task with you. It asks one short question if something
// is missing, otherwise it writes the useful thing. Type, or talk hands-free around the circle.
// Under a draft: copy it, open it in the email app, or mark the task done.
// Each task keeps its chat on this phone until the task is done or deleted.

import { $, announce, defineScreen, el, feel, screenName, setParent, setTone, show, whenLeft } from './ui.js?v=50';
import * as store from './store.js?v=50';
import { mailtoFor } from './core.js?v=50';
import { aiState, helpWith } from './ai.js?v=50';
import { openAccount } from './account.js?v=50';
import { careBox, inCrisis } from './care.js?v=50';
import { quiet, say, speak, unlockVoice } from './sound.js?v=50';
import { base64, canRecord, listen } from './listen.js?v=50';
import { alsoUndo, finishTask } from './celebration.js?v=50';
import { keepTask } from './capture.js?v=50';
import { pushState } from './push.js?v=50';
import { sayTime } from './when.js?v=50';
import { allowSleep, keepAwake } from './wakelock.js?v=50';
import { askFirst } from './chain.js?v=50';
import { reopenTimer, timerView } from './focus.js?v=50';

const KEPT = 30;                  // messages kept for each task
const SENT = 12;                  // messages of the chat that go along with a new one

let taskId = null;
let cameFrom = 'now';
let finishOwn = null;             // the timer's own way of marking its task done
let talking = false;              // hands-free, around the circle
let state = 'rest';               // the circle: 'listening', 'thinking', 'speaking' or 'rest'
let live = null;                  // the microphone, while it listens
let turn = 0;                     // goes up when the talk is cut short
let opened = false;               // the first answer has been asked for
let drawn = '';                   // what the chat on screen was drawn from
const waiting = new Map();        // task id -> the typed message on its way, or null
const problems = new Map();       // task id -> why the last thing didn't work
const unsent = new Map();         // task id -> typed words that didn't get through

const spoken = () => store.prefs.get('spoken', true);
const level = (value) => $('help-orb').style.setProperty('--level', value.toFixed(2));
const chats = () => store.prefs.get('help', {});
const chatOf = (id) => chats()[id] ?? [];
const keep = (id, messages) => store.prefs.set('help', { ...chats(), [id]: [...chatOf(id), ...messages].slice(-KEPT) });
const trouble = (id, words) => (words ? problems.set(id, words) : problems.delete(id));

// ---------- The screen ----------

// Drafts that were copied or opened, by task: that task's message has probably been sent.
const taken = (id) => store.prefs.set('copied', [...new Set([...store.prefs.get('copied', []), id])].slice(-30));

async function copy(text, button) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // Some browsers won't copy for a page. The words are selected, ready to copy by hand.
    getSelection().selectAllChildren(button.previousElementSibling);
    button.textContent = 'Selected. Now copy it.';
    return;
  }
  button.textContent = 'Copied';
  announce('Copied.');
  setTimeout(() => { button.textContent = 'Copy'; }, 3000);
}

function bubble(message) {
  const item = el('li', message.from === 'you' ? 'you' : 'ai');
  if (message.text) item.append(el('p', 'said', message.text));
  if (message.draft) {
    const box = el('div', 'draft');
    const button = el('button', 'primary', 'Copy');
    button.type = 'button';
    const id = taskId;
    button.addEventListener('click', () => { taken(id); copy(message.draft, button); });
    box.append(el('p', 'draft-text', message.draft), button);
    const mail = mailtoFor(message.draft);
    if (mail) {
      const link = el('a', '', 'Open in email');
      link.href = mail;
      link.addEventListener('click', () => taken(id));
      box.append(link);
    }
    item.append(box);
  }
  return item;
}

// Shows the newest answer from its first line, however long the draft is.
function toNewest() {
  const scroll = $('help-scroll');
  if (talking) { scroll.scrollTop = 0; return; }          // the circle stays in sight
  scroll.scrollTop = scroll.scrollHeight;
  const newest = $('help-chat').querySelector('.latest');
  const above = newest ? newest.getBoundingClientRect().top - scroll.getBoundingClientRect().top : 0;
  if (above < 0) scroll.scrollTop += above;
}

function draw(messages, pending) {
  const from = JSON.stringify([taskId, talking, messages, pending]);
  if (from === drawn) return false;
  drawn = from;
  const items = messages.map(bubble);
  const latest = messages.map((message) => message.from).lastIndexOf('ai');
  items[latest]?.classList.add('latest');
  const box = items[latest]?.querySelector('.draft');
  if (box) {
    const task = store.findTask(taskId);
    const more = task && !askFirst(task);
    if (more) box.append(feel(tap('secondary', 'Done, next step', nextStep)));
    box.append(feel(tap(more ? 'link' : 'secondary', 'Mark task done', markDone)));
  }
  if (pending) {
    const item = el('li', 'ai');
    item.append(el('p', 'said', 'One moment…'));
    items.push(item);
  }
  $('help-chat').replaceChildren(...items);
  return true;
}

function paint() {
  const task = store.findTask(taskId);
  if (!task) return;
  const ready = aiState() === 'ready';
  const pending = waiting.has(taskId);
  const messages = [...chatOf(taskId), ...(waiting.get(taskId) ? [waiting.get(taskId)] : [])];
  const newest = [...messages].reverse().find((message) => message.from === 'ai');

  $('screen-help').dataset.view = talking ? 'talk' : 'chat';
  setTone(talking ? 'talk' : 'paper');
  // While an answer is on its way, a new turn would go nowhere.
  const now = talking && pending ? 'thinking' : state;
  if (talking && now !== 'rest') keepAwake('talk');
  else allowSleep('talk');
  $('help-heading').textContent = task.title;
  const step = store.stepOf(task);
  $('help-step').textContent = `Step: ${step}`;
  $('help-step').hidden = step === task.title;

  const circle = $('help-orb');
  circle.hidden = !talking;
  circle.classList.toggle('small', Boolean(newest?.draft));        // room for what it wrote
  circle.dataset.state = now;
  level(0);
  $('help-scroll').classList.toggle('centred', talking);
  $('help-status').hidden = !talking;
  $('help-status').textContent = { listening: 'Listening', thinking: 'One moment', speaking: 'Speaking', rest: 'Not listening' }[now];
  const moved = draw(messages, pending && !talking);

  $('help-note').textContent = problems.get(taskId) ?? '';
  $('help-signed-out').hidden = aiState() !== 'signed_out';
  $('help-form').hidden = talking || !ready;
  $('help-text').placeholder = newest?.draft ? 'Change it' : newest ? 'Your answer' : 'Message';
  $('help-mic').hidden = !canRecord();
  $('help-mic').disabled = pending;
  // At the daily limit there is nothing to try again: the note says when it comes back.
  $('help-retry').hidden = talking || !ready || pending || messages.length > 0 || (problems.get(taskId) ?? '').startsWith('That’s all');
  $('help-talk').hidden = !talking;
  $('help-turn').hidden = now === 'thinking';
  $('help-turn').disabled = false;
  $('help-turn').textContent = now === 'listening' ? 'I’m done talking' : now === 'speaking' ? 'Let me talk' : 'Talk';
  if (moved) toNewest();

  // It speaks first: a short question, or a first draft. Last, so nothing above is stale.
  if (ready && !opened && !pending && !messages.length && screenName() === 'help') {
    opened = true;
    ask();
  }
}

function markDone() {
  const task = store.findTask(taskId);
  if (!task || !['open', 'parked'].includes(task.status)) return;
  hush();
  talking = false;
  const draft = [...chatOf(task.id)].reverse().find((message) => message.draft)?.draft;
  const sent = draft && store.prefs.get('copied', []).includes(task.id) && isMessage(task.title, draft) && pushState() === 'on';
  if (!finishOwn?.()) {
    show(cameFrom === 'focus' ? 'now' : cameFrom);
    finishTask(task);
  }
  if (sent) offerCheckBack(task);
}

// The draft did this step: tick it where they came from, and the next one is waiting there.
function nextStep() {
  const task = store.findTask(taskId);
  if (!task || !['open', 'parked'].includes(task.status)) return;
  hush();
  talking = false;
  if (cameFrom === 'focus' && timerView()) { reopenTimer(); $('step-done').click(); return; }
  store.makeCurrent(task);
  show('now');
  $('done-home').click();
}

// ---------- After a message: look for the answer ----------

const TO_SOMEONE = /^(?:(?:e-?)?mail|message|text|send|reply|answer|write to|dm|whatsapp|ping|invite|ask|tell|follow up|contact|stuur|app|bericht|beantwoord|vraag)\b/i;
const GREETING = /^(?:hi|hey|hello|dear|beste|hoi|hallo)\b/im;
const isMessage = (title, draft) => Boolean(mailtoFor(draft)) || GREETING.test(draft) || TO_SOMEONE.test(title);

const inDays = (days) => { const date = new Date(); date.setDate(date.getDate() + days); date.setHours(9, 0, 0, 0); return date; };
const pad = (n) => String(n).padStart(2, '0');
const dayValue = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function tap(kind, words, run) {
  const button = el('button', kind, words);
  button.type = 'button';
  button.addEventListener('click', run);
  return button;
}

// On the finished card: bring it back when an answer should have come.
function offerCheckBack(task) {
  if (!$('celebrate').open) return;
  const box = el('div', 'after');
  const remind = (date) => {
    const kept = keepTask({ title: `Check for a reply: ${task.title}`, step: 'Look for their reply.', minutes: 2, at: date });
    if (!kept.again) alsoUndo(() => { store.deleteTask(kept.task); store.purge(kept.task.id); });
    const line = `Reminder ${sayTime(date)}.`;
    box.replaceChildren(el('p', 'after-title', line));
    announce(line);
  };
  const pick = () => {
    const day = el('input');
    day.type = 'date';
    day.min = dayValue(inDays(1));
    day.value = dayValue(inDays(7));
    day.setAttribute('aria-label', 'Day to remind me');
    const go = tap('secondary', 'Remind me then', () => {
      const date = new Date(`${day.value}T09:00`);
      if (date > Date.now()) remind(date);
      else day.focus();
    });
    box.replaceChildren(el('p', 'after-title', 'Which day?'), day, go, tap('link', 'No need', () => box.remove()));
    day.focus();
  };
  box.append(
    el('p', 'after-title', 'Sent it? Check back later.'),
    el('p', 'after-line', 'I’ll remind you to look for a reply. I can’t read your email.'),
    tap('secondary', 'Remind me in 3 days', () => remind(inDays(3))),
    tap('secondary', 'Pick another day', pick),
    tap('link', 'No need', () => box.remove()),
  );
  $('celebrate-continue').before(box);
}

// ---------- Sending ----------

// Words that sound like someone in danger: stop, and say where help is.
function worry(words) {
  hush();
  talking = false;
  paint();
  careBox($('help-care'), words);
  $('help-care').scrollIntoView({ block: 'nearest' });
}

// Sends one thing and keeps the answer, even if the screen is closed meanwhile.
// Gives the answer, or null when there is nothing new to show.
async function ask({ text = '', audio = '', type = '' } = {}) {
  const id = taskId;
  const task = store.findTask(id);
  if (!task || waiting.has(id)) return null;
  const history = chatOf(id).slice(-SENT).map((message) => ({
    from: message.from,
    text: [message.text, message.draft && `Draft:\n${message.draft}`].filter(Boolean).join('\n\n'),
  }));
  waiting.set(id, text ? { from: 'you', text } : null);
  trouble(id, '');
  unsent.delete(id);
  paint();
  announce('One moment.');

  const answer = await helpWith({
    title: task.title, step: store.stepOf(task), history,
    ...(text && { text }), ...(audio && { audio, type, speak: spoken() }),
  });
  waiting.delete(id);
  const here = screenName() === 'help' && taskId === id;
  const said = text || answer.heard || '';
  let result = null;

  if (answer.care || (audio && inCrisis(said))) {
    // Never kept. If they left meanwhile, the chat comes back to show where help is.
    if (!here) openHelp(task, screenName() === 'help' ? cameFrom : screenName(), null, false);
    worry(said);
    return null;
  }
  if (answer.failed) {
    const back = typeof answer.limit === 'string' ? `It’s back ${sayTime(answer.limit)}.` : 'It comes back tomorrow.';
    trouble(id, answer.limit ? `That’s all the help for today. ${back}` : 'That didn’t get through. Try again.');
    // The words go back in the box, unless something new is being typed there.
    const words = said;
    if (here && words && !$('help-text').value) $('help-text').value = words;
    else if (words) unsent.set(id, words);
  } else if (audio && !said) {
    trouble(id, 'I didn’t catch that. Say it again, or type it.');
  } else if (['open', 'parked'].includes(store.findTask(id)?.status)) {
    result = { reply: answer.reply ?? '', draft: answer.draft ?? null, audio: answer.audio };
    keep(id, [...(said ? [{ from: 'you', text: said }] : []), { from: 'ai', text: result.reply, draft: result.draft }]);
    if (here) announce(result.reply || 'Your draft is ready.');
  }
  if (here) paint();
  return result;
}

function submit(event) {
  event.preventDefault();
  const field = $('help-text');
  const text = field.value.trim();
  if (inCrisis(text)) { worry(text); return; }               // never sent, never kept
  if (!text) { field.focus(); return; }
  if (waiting.has(taskId)) {
    $('help-note').textContent = 'Still answering. Send it in a moment.';
    return;
  }
  // Words that failed while this was being typed come back now, ready to send.
  field.value = unsent.get(taskId) ?? '';
  $('help-care').hidden = true;
  ask({ text });
}

// ---------- Hands-free ----------

const TROUBLE = {
  denied: 'The microphone isn’t available. Type it instead.',
  broken: 'Recording didn’t work on this phone. Type it instead.',
  short: 'That was very short. Tap Talk and try again.',
  quiet: 'I didn’t hear anything. Tap Talk when you’re ready.',
};

// Stops listening and talking. An answer still on its way is kept, but not read out.
function hush() {
  turn++;
  live?.cancel();
  live = null;
  quiet();
  state = 'rest';
}

function startTurn() {
  hush();
  const mine = turn;
  unlockVoice();                  // inside the tap, so the answer may be played later
  talking = true;
  state = 'listening';
  trouble(taskId, '');
  $('help-care').hidden = true;
  paint();
  $('help-turn').disabled = true;
  live = listen({
    onReady: () => { $('help-turn').disabled = false; },
    onLevel: level,
    async onEnd(result) {
      live = null;
      if (mine !== turn) return;
      if (!result.blob) {
        state = 'rest';
        trouble(taskId, TROUBLE[result.why]);
        if (result.why === 'denied' || result.why === 'broken') talking = false;
        paint();
        return;
      }
      state = 'thinking';
      paint();
      const audio = await base64(result.blob);
      if (mine !== turn) return;
      const answer = await ask({ audio, type: result.blob.type.split(';')[0] });
      if (mine !== turn) return;
      // Nothing to answer with, or the phone was put away: stop here.
      if (!answer || document.visibilityState !== 'visible') { state = 'rest'; paint(); return; }
      if (spoken() && answer.reply) {
        state = 'speaking';
        paint();
        await (answer.audio ? say(answer.audio, level) : speak(answer.reply));
        if (mine !== turn) return;
      }
      startTurn();                // and listens again, until it is closed
    },
  });
}

// `greet` false opens the chat without asking the AI to speak first.
export function openHelp(task, from, finish = null, greet = true) {
  if (!task) return;
  hush();
  taskId = task.id;
  cameFrom = from;
  finishOwn = finish;
  setParent('help', from);
  talking = false;
  opened = !greet;
  drawn = '';
  $('help-text').value = unsent.get(taskId) ?? '';
  unsent.delete(taskId);
  $('help-care').hidden = true;
  show('help');
}

export function setUpHelp() {
  defineScreen('help', paint);
  whenLeft('help', () => { hush(); talking = false; allowSleep('talk'); });
  $('help-close').addEventListener('click', () => show(cameFrom));
  $('help-signin').addEventListener('click', openAccount);
  $('help-retry').addEventListener('click', () => ask());
  $('help-mic').addEventListener('click', startTurn);
  $('help-turn').addEventListener('click', () => { if (state === 'listening') live?.finish(); else startTurn(); });
  $('help-type').addEventListener('click', () => {
    hush();
    talking = false;
    paint();
    $('help-text').focus();
  });
  $('help-form').addEventListener('submit', submit);
  $('help-text').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    $('help-form').requestSubmit();
  });
  $('help-text').addEventListener('input', () => { $('help-care').hidden = true; });
  // Never leaves the microphone open behind your back.
  document.addEventListener('visibilitychange', () => {
    // An answer that is being written is left to arrive.
    if (document.visibilityState !== 'hidden' || screenName() !== 'help' || !talking || state === 'thinking') return;
    hush();
    paint();
  });
}
