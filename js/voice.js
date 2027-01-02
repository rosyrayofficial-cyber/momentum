// Talking to Atlas: say what you need to get done, get a list and one calm answer. Signed in
// it is hands-free: it notices when you stop, answers aloud, and listens again until you close.
// Otherwise, or when the AI can't be reached, you type (or use the keyboard's own microphone).

import { $, announce, defineScreen, el, icon, needWords, screenName, setParent, setTone, show, whenLeft } from './ui.js?v=49';
import { badge } from './icons.js?v=49';
import * as store from './store.js?v=49';
import { aiState, sayAloud, talk } from './ai.js?v=49';
import { answerFromList, keepTask, listed, missed, questionIn, runCommand } from './capture.js?v=49';
import { startFocus } from './focus.js?v=49';
import { openAccount } from './account.js?v=49';
import { offerUndo } from './undo.js?v=49';
import { sayTime } from './when.js?v=49';
import { pushState } from './push.js?v=49';
import { dueLine, openReminders, reminderTime, saidTime } from './reminders.js?v=49';
import { clearCare, inCrisis, showCare } from './care.js?v=49';
import { quiet, say, speak, unlockVoice } from './sound.js?v=49';
import { translated } from './words.js?v=49';
import { base64, canRecord, listen } from './listen.js?v=49';
import { allowSleep, keepAwake } from './wakelock.js?v=49';

let cameFrom = 'now';
let turn = 0;                     // goes up when the talk is cut short, so late answers are dropped
let live = null;                  // the microphone, while it listens
let made = [];                    // { task, again } added during this visit
let gone = [];                    // { entry, at }: off the list, and back where it was if that is undone
let lastReply = null;             // { text, audio }
let mode = 'type';                // 'type' the form, 'talk' just the circle, 'list' what was made
let state = 'rest';               // the circle: 'listening', 'thinking', 'speaking' or 'rest'
let briefing = null;              // [heading, line] Atlas opens with when a message of his was tapped

// Talking needs the AI, so it needs an account and a connection.
const canTalk = () => aiState() === 'ready' && canRecord() && navigator.onLine;
const spoken = () => store.prefs.get('spoken', true);
const level = (value) => $('voice-orb').style.setProperty('--level', value.toFixed(2));

// Stops listening and talking. Anything still on its way is ignored.
function hush() {
  turn++;
  live?.cancel();
  live = null;
  quiet();
}

// Everything on the screen follows from the mode and what the circle is doing.
function paint() {
  const screen = $('screen-voice');
  const list = mode === 'list';
  const big = mode === 'talk';
  // The light is there while talking. A typed list on a phone that can't talk does without it.
  const lit = big || (list && canTalk());
  screen.dataset.mode = mode;
  setTone('talk');
  // A locked phone would cut the talk off.
  if (state === 'rest') allowSleep('talk');
  else keepAwake('talk');

  const circle = $('voice-orb');
  // With a list to read, the light moves up beside Close, out of the list's way.
  const top = screen.querySelector('.voice-top');
  if (list && circle.parentElement !== top) top.append(circle);
  else if (!list && circle.parentElement === top) $('voice-status').before(circle);
  circle.hidden = !lit;
  circle.classList.toggle('small', list);
  circle.dataset.state = state;
  level(0);
  $('voice-status').hidden = !list || state === 'rest';
  $('voice-status').textContent = { listening: 'Listening for more', thinking: 'One moment', speaking: 'Speaking' }[state] ?? '';

  $('voice-form').hidden = mode !== 'type';
  $('voice-list').hidden = !made.length;
  $('voice-stop').hidden = !(big && state === 'listening');
  $('voice-start').hidden = !list;
  $('voice-again').hidden = !(mode === 'type' ? canTalk() : list ? canTalk() && state !== 'thinking' : state === 'rest' || state === 'speaking');
  $('voice-again').textContent = mode === 'type' ? 'Talk instead'
    : state === 'listening' ? (list ? 'Stop listening' : 'I’m done talking') : state === 'speaking' ? 'Let me talk' : list ? 'Say more' : 'Talk';
  $('voice-typed').hidden = mode === 'type' || state === 'thinking';
  $('voice-replay').hidden = !(list && state === 'rest' && lastReply);
  $('voice-signin').hidden = !(mode === 'type' && aiState() === 'signed_out');
  // A time was set on a phone that won't get a message for it: one tap puts that right.
  $('voice-remind').hidden = !(list && state === 'rest' && !['on', 'none'].includes(pushState()) && made.some(({ task }) => reminderTime(task)));
}

function view(nextMode, heading, line, nextState = 'rest') {
  mode = nextMode;
  state = nextState;
  $('voice-heading').textContent = heading;
  $('voice-line').textContent = line;
  paint();
}

function circle(next) {
  state = next;
  paint();
}

function card({ task, again, shown }) {
  const item = el('li', 'task');
  item.dataset.id = task.id;
  const words = el('div');
  words.append(el('p', 'row-title', task.title));
  const due = dueLine(task);
  if (due) words.append(el('p', 'row-due', due));
  const step = store.stepOf(task);
  item.dataset.words = [task.title, due, step, reminderTime(task)].join('\n');     // what it says, whatever the language
  if (again) words.append(el('p', 'row-step', 'Already on your list.'));
  else if (step !== task.title) words.append(el('p', 'row-step', `First: ${step}`));
  const reminder = reminderTime(task);
  if (reminder) words.append(el('p', 'row-step', reminder));
  item.append(badge(task), words);
  if (again || shown) return item;           // it was there before: nothing here deletes it
  const remove = el('button', 'round bare');
  remove.type = 'button';
  remove.append(icon('i-close'));
  remove.setAttribute('aria-label', `Remove: ${task.title}`);
  remove.addEventListener('click', () => {
    const undo = store.deleteTask(task);
    offerUndo('Deleted.', 10, undo, () => store.purge(task.id));
    redraw();
    lastReply = null;                         // what was said may name what is gone
    $('voice-line').textContent = `Removed ${task.title}.`;
    announce(`Removed: ${task.title}`);
    if (!made.length) {
      hush();
      toType('Your list is empty.');
    } else $('voice-heading').focus();
  });
  item.append(remove);
  return item;
}

const listedIds = () => made.filter((entry) => !entry.shown).map(({ task }) => task.id);
const screenIds = () => made.map(({ task }) => task.id);

// Runs a command on the list. With nothing listed, what changed is shown, so it can be seen.
async function obey(words) {
  const done = await runCommand(words, listedIds(), screenIds());
  if (done && !made.length) {
    made = (done.changed ?? []).flatMap((id) => (store.findTask(id) ? [{ task: store.findTask(id), shown: true }] : []));
  }
  return done;
}

// A command may have changed or removed what is listed. Only what changed moves, and lights up.
function redraw() {
  const list = $('voice-list');
  const before = new Map([...list.children].map((item) => [item.dataset.id, item]));
  const open = (entry) => store.findTask(entry.task.id)?.status === 'open';
  for (const { entry, at } of gone.filter((one) => open(one.entry)).reverse()) made.splice(at, 0, entry);
  gone = gone.filter((one) => !open(one.entry));
  gone.push(...made.flatMap((entry, at) => (open(entry) ? [] : [{ entry, at }])));
  made = made.filter(open).map((entry) => ({ ...entry, task: store.findTask(entry.task.id) }));
  list.replaceChildren(...made.map((entry) => {
    const old = before.get(entry.task.id);
    const item = card(entry);
    if (old?.dataset.words === item.dataset.words) {
      old.className = 'task settled';
      return old;
    }
    if (old || entry.shown) item.classList.add('changed');
    return item;
  }));
}

function toType(line) {
  view('type', briefing?.[0] ?? (made.length ? 'Anything else?' : 'What needs doing?'), line ?? briefing?.[1]
    ?? (canTalk() ? 'Say it or type it. I’ll list it.' : 'Type it, or use your keyboard’s microphone. I’ll list it.'));
  announce($('voice-line').textContent);
}

// ---------- Listening ----------

const TROUBLE = {
  denied: 'The microphone isn’t available. You can type it here instead.',
  broken: 'Recording didn’t work on this phone. You can type it here instead.',
  short: 'Too short. Try again, or type it.',
};

// The turn ended with nothing to send.
function rest(why) {
  if (made.length) {
    if (TROUBLE[why]) $('voice-line').textContent = TROUBLE[why];
    circle('rest');
  } else if (why === 'quiet') view('talk', ...(briefing ?? ['Ready', 'Didn’t hear you. Try again, or type it.']));
  else toType(TROUBLE[why]);
}

function startTurn() {
  hush();
  const mine = turn;
  unlockVoice();                  // inside the tap, so the answer may be played later
  if (made.length) view('list', 'Your list', lastReply?.text ?? 'What else?', 'listening');
  else view('talk', ...(briefing ?? ['Go', 'Say what needs doing.']), 'listening');
  $('voice-stop').disabled = true;
  live = listen({
    onReady: () => { $('voice-stop').disabled = false; },
    onLevel: level,
    onEnd(result) {
      live = null;
      if (mine !== turn) return;
      if (result.blob) send(result.blob, mine);
      else rest(result.why);
    },
  });
}

// ---------- From words to a list ----------

function waiting() {
  if (made.length) view('list', 'Your list', 'Writing your list…', 'thinking');
  else view('talk', 'One moment', 'Writing your list…', 'thinking');
  announce('Writing your list.');
}

async function send(blob, mine) {
  briefing = null;                // they have answered
  waiting();
  const answer = await talk({ audio: await base64(blob), type: blob.type.split(';')[0], speak: spoken() });
  const heard = answer.text ?? '';
  if (answer.care || inCrisis(heard)) {
    // Where to get help is shown even if they left this screen while waiting.
    if (screenName() !== 'voice') {
      cameFrom = screenName();
      setParent('voice', cameFrom);
      show('voice');
    }
    take({ care: true }, heard);
    return;
  }
  if (mine !== turn) return;
  const done = heard && await obey(heard);
  if (mine !== turn) return;
  if (done?.finished) { show('now', { moveFocus: false }); return; }       // the finish screen leads on to the next one
  if (done) {
    redraw();
    const voice = spoken() ? await sayAloud(done.line) : null;
    if (mine === turn) await answerOnly(done.line, voice, true);
    return;
  }
  // The words came through but not the list: make it here, so nothing said is lost.
  if (answer.failed && heard) {
    const ask = questionIn(heard);
    take(ask ? { ask } : { tasks: listed(null, heard), limit: answer.limit, failed: true }, heard);
    return;
  }
  if (answer.failed) {
    const back = typeof answer.limit === 'string' ? `, back ${sayTime(answer.limit)}` : '';
    const line = answer.limit ? `No more talking today${back}. You can still type.` : 'Didn’t catch that. Type it here instead.';
    if (!made.length) { toType(line); return; }
    $('voice-line').textContent = line;
    circle('rest');
    announce(line);
    return;
  }
  take({ ...answer, tasks: listed(answer, heard) }, heard, true);
}

function summary(count, first) {
  return count === 1 ? 'Got it. Your first step is ready.' : `Got ${count}. Start with ${first}.`;
}

// Answers a question, about your list or in general, without adding anything.
async function answerOnly(line, audio, talked) {
  lastReply = { text: line, audio };
  if (made.length) view('list', 'Your list', line);
  else if (talked) view('talk', 'Atlas', line);
  else { toType(line); $('voice-text').value = ''; }
  announce(line);
  const mine = turn;
  const seen = () => document.visibilityState === 'visible';
  if (talked && spoken() && seen()) await hear();
  if (talked && mine === turn && seen() && screenName() === 'voice' && canTalk()) startTurn();
}

// Puts the tasks on the list, unless the words sound like someone in danger. After a spoken
// turn it listens again once the answer has been said.
async function take({ care, ask, tasks = [], reply, audio, limit, failed }, heard, talked = false) {
  if (care || inCrisis(heard) || tasks.some((task) => inCrisis(task.title))) {
    hush();
    toType('');
    $('voice-text').value = '';
    showCare($('voice-form'), heard);
    return;
  }
  if (ask) {
    const mine = turn;
    const line = answerFromList(ask);
    const voice = talked && spoken() ? await sayAloud(line) : null;
    if (mine === turn) await answerOnly(line, voice, talked);
    return;
  }
  if (!tasks.length && reply && !failed) { await answerOnly(reply, audio, talked); return; }
  const added = tasks.filter((task) => task.title?.trim()).map(keepTask);
  if (added.length) made = made.filter((entry) => !entry.shown);
  if (!added.length && made.length) {          // "that's all": keep the list and stop listening
    view('list', 'Your list', 'Nothing new. Start when ready.');
    announce($('voice-line').textContent);
    return;
  }
  if (!added.length) {
    toType('No task in that. Tell me one thing.');
    $('voice-text').value = heard;
    return;
  }
  for (const entry of added) if (!made.some((other) => other.task.id === entry.task.id)) made.push(entry);
  $('voice-list').replaceChildren(...made.map(card));
  $('voice-text').value = '';
  const timed = added.find((entry) => entry.at);
  const said = reply || `${summary(made.length, made[0].task.title)}${missed({ limit, failed })}`;
  lastReply = { text: !reply && timed ? `${said} ${saidTime(timed.at)}` : said, audio };
  view('list', 'Your list', lastReply.text);
  announce(lastReply.text);
  $('screen-voice').querySelector('.scroll').scrollTop = 0;
  $('voice-heading').focus({ preventScroll: true });
  const mine = turn;
  const seen = () => document.visibilityState === 'visible';
  if (talked && spoken() && seen()) await hear();
  if (talked && mine === turn && seen() && screenName() === 'voice' && canTalk()) startTurn();
}

async function hear() {
  if (!lastReply) return;
  const mine = turn;
  circle('speaking');
  if (lastReply.audio) await say(lastReply.audio, level);
  else await speak(lastReply.text);
  if (mine === turn && state === 'speaking') circle('rest');
}

async function typed(event) {
  event.preventDefault();
  briefing = null;
  const text = $('voice-text').value.trim();
  if (!text) { needWords($('voice-text')); return; }
  if (inCrisis(text)) { showCare($('voice-form'), text); return; }      // never sent, never kept
  const done = await obey(text);
  if (done?.finished) { hush(); show('now', { moveFocus: false }); return; }
  if (done) { hush(); redraw(); await answerOnly(done.line); return; }
  if (questionIn(text)) { hush(); take({ ask: questionIn(text) }, text); return; }
  hush();
  const mine = turn;
  unlockVoice();
  document.activeElement?.blur();
  let answer = null;
  if (aiState() === 'ready') {
    waiting();
    answer = await talk({ text: text.slice(0, 1000), speak: false });
    if (mine !== turn) return;
  }
  take({ ...answer, tasks: listed(answer, text) }, text);
}

// ---------- The screen ----------

const stop = (words) => (/[.?…\u0021]$/.test(words) ? words : `${words}.`);
const withTime = (task) => (Date.parse(task.remind_at) > Date.now()
  ? `${task.title} at ${new Date(task.remind_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : task.title);

// What Atlas says when his message is tapped: the task it was about, or else the one that is first
// now, its next step, and the next time today. Only what is on the list; null keeps the usual words.
function brief(id) {
  const named = store.findTask(id);
  const task = [named, store.currentTask()].find((each) => each?.status === 'open' && store.forToday(each));
  const over = named?.status === 'done' && named.title;
  if (!task) return over ? ['That one’s done.', 'Tell me what’s next.'] : null;
  const step = store.stepOf(task);
  const [later] = store.openTasks()
    .filter((other) => other.id !== task.id && store.forToday(other) && Date.parse(other.remind_at) > Date.now())
    .sort((a, b) => Date.parse(a.remind_at) - Date.parse(b.remind_at));
  const line = [stop(`${over ? 'Next: ' : ''}${withTime(task)}`), step !== task.title && stop(step), later && `Also today: ${stop(withTime(later))}`];
  // Sentence by sentence: the task's own name in the middle stays as the person wrote it.
  return [over ? 'That one’s done.' : 'Today.', line.filter(Boolean).map(translated).join(' ')];
}

export function openVoice(from, about) {
  if (screenName() === 'voice') {
    // Tapped again while already here: a list, a turn or typed words are left as they are.
    if (made.length || state !== 'rest' || $('voice-text').value.trim()) return;
    from = cameFrom;
  }
  briefing = about ? brief(about) : null;
  cameFrom = from;
  setParent('voice', from);
  made = [];
  gone = [];
  lastReply = null;
  mode = canTalk() ? 'talk' : 'type';
  state = 'rest';
  $('voice-list').replaceChildren();
  $('voice-text').value = '';
  clearCare($('voice-form'));
  show('voice');
  if (canTalk()) startTurn();
  else {
    toType();
    $('voice-text').focus({ preventScroll: true });       // inside the tap, so the keyboard opens
  }
  if (briefing) announce(briefing.join(' '));
}

export function setUpVoice() {
  defineScreen('voice', paint);
  whenLeft('voice', () => { hush(); allowSleep('talk'); });
  $('voice-close').addEventListener('click', () => show(cameFrom));
  // After undo.js has put it back: the list takes it in again.
  $('voice-undo').querySelector('button').addEventListener('click', () => {
    const empty = !made.length;
    redraw();
    if (empty && made.length) view('list', 'Your list', 'Back on your list.');
    else { $('voice-line').textContent = 'Back on your list.'; paint(); }
  });
  $('voice-stop').addEventListener('click', () => { unlockVoice(); live?.finish(); });   // a tap, so the answer can be heard
  $('voice-again').addEventListener('click', () => {
    clearCare($('voice-form'));
    if (state === 'listening') live?.finish();
    else if (canTalk()) startTurn();
    else { toType(); $('voice-text').focus(); }
  });
  $('voice-typed').addEventListener('click', () => {
    hush();
    toType();
    $('voice-text').focus();
  });
  $('voice-replay').addEventListener('click', () => { unlockVoice(); hear(); });
  $('voice-start').addEventListener('click', () => {
    const first = made[0]?.task;
    if (!first || screenName() !== 'voice') return;
    store.makeCurrent(first);
    startFocus(first);
  });
  $('voice-form').addEventListener('submit', typed);
  $('voice-text').addEventListener('input', () => clearCare($('voice-form')));
  $('voice-signin').addEventListener('click', () => { show('settings'); openAccount(); });
  $('voice-remind').addEventListener('click', () => { hush(); circle('rest'); openReminders(); });
  // Never leaves the microphone open behind your back.
  document.addEventListener('visibilitychange', () => {
    // An answer that is being written is left to arrive.
    if (document.visibilityState !== 'hidden' || screenName() !== 'voice' || (state !== 'listening' && state !== 'speaking')) return;
    hush();
    if (made.length) circle('rest');
    else view('talk', ...(briefing ?? ['Ready', 'Talk again, or type it.']));
  });
}
