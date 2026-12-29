// Talking to Momentum: say what you need to get done, get a list and one calm answer. Signed in
// it is hands-free: it notices when you stop, answers aloud, and listens again until you close.
// Otherwise, or when the AI can't be reached, you type (or use the keyboard's own microphone).

import { $, announce, defineScreen, el, needWords, screenName, setParent, setTone, show, whenLeft } from './ui.js?v=28';
import * as store from './store.js?v=28';
import { aiState, talk } from './ai.js?v=28';
import { keepTask } from './capture.js?v=28';
import { startFocus } from './focus.js?v=28';
import { openAccount } from './account.js?v=28';
import { splitTasks } from './tasklist.js?v=28';
import { clearCare, inCrisis, showCare } from './care.js?v=28';
import { quiet, say, speak, unlockVoice } from './sound.js?v=28';
import { base64, canRecord, listen } from './listen.js?v=28';
import { allowSleep, keepAwake } from './wakelock.js?v=28';

let cameFrom = 'now';
let turn = 0;                     // goes up when the talk is cut short, so late answers are dropped
let live = null;                  // the microphone, while it listens
let made = [];                    // { task, again } added during this visit
let lastReply = null;             // { text, audio }
let mode = 'type';                // 'type' the form, 'talk' just the circle, 'list' what was made
let state = 'rest';               // the circle: 'listening', 'thinking', 'speaking' or 'rest'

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
  // Black with the circle while talking. A typed list on a phone that can't talk stays white.
  const dark = big || (list && canTalk());
  screen.dataset.mode = mode;
  setTone(dark ? 'night' : 'paper');
  // A locked phone would cut the talk off.
  if (state === 'rest') allowSleep('talk');
  else keepAwake('talk');

  const circle = $('voice-orb');
  circle.hidden = !dark;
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

function card({ task, again }) {
  const item = el('li', 'task');
  const words = el('div');
  words.append(el('p', 'row-title', task.title));
  const step = store.stepOf(task);
  if (again) words.append(el('p', 'row-step', 'Already on your list.'));
  else if (step !== task.title) words.append(el('p', 'row-step', `First: ${step}`));
  item.append(words);
  if (again) return item;
  const remove = el('button', '', 'Remove');
  remove.type = 'button';
  remove.setAttribute('aria-label', `Remove: ${task.title}`);
  remove.addEventListener('click', () => {
    store.deleteTask(task);
    store.purge(task.id);
    made = made.filter((entry) => entry.task.id !== task.id);
    item.remove();
    announce(`Removed: ${task.title}`);
    if (!made.length) {
      hush();
      toType('Your list is empty. Say or type a task.');
    } else $('voice-heading').focus();
  });
  item.append(remove);
  return item;
}

function toType(line) {
  view('type', made.length ? 'Anything else?' : 'What’s on your plate?', line
    ?? (canTalk() ? 'Say it however it comes out, or type it. I’ll turn it into a list.'
      : 'Type it, or tap the microphone on your keyboard and talk. I’ll turn it into a list.'));
  announce($('voice-line').textContent);
}

// ---------- Listening ----------

const TROUBLE = {
  denied: 'The microphone isn’t available. You can type it here instead.',
  broken: 'Recording didn’t work on this phone. You can type it here instead.',
  short: 'That was very short. Try again, or type it.',
};

// The turn ended with nothing to send.
function rest(why) {
  if (made.length) {
    if (TROUBLE[why]) $('voice-line').textContent = TROUBLE[why];
    circle('rest');
  } else if (why === 'quiet') view('talk', 'Ready when you are', 'I didn’t hear anything. Talk again, or type it.');
  else toType(TROUBLE[why]);
}

function startTurn() {
  hush();
  const mine = turn;
  unlockVoice();                  // inside the tap, so the answer may be played later
  if (made.length) view('list', 'Your list', lastReply?.text ?? 'Say what else you need to get done.', 'listening');
  else view('talk', 'I’m listening', 'Take your time. Say what you need to get done.', 'listening');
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
  // The words came through but not the list: make it here, so nothing said is lost.
  if (answer.failed && heard) {
    take({ tasks: splitTasks(heard).map((title) => ({ title })) }, heard);
    return;
  }
  if (answer.failed) {
    const line = answer.limit ? 'That’s all the talking for today. You can still type it.' : 'I couldn’t hear that well. You can type it here instead.';
    if (!made.length) { toType(line); return; }
    $('voice-line').textContent = line;
    circle('rest');
    announce(line);
    return;
  }
  take(answer, heard, true);
}

function summary(count, first) {
  return count === 1 ? 'I’ve written that down. We’ll start small.'
    : `I’ve written down ${count} things. We’ll start with ${first}. Just the first small step.`;
}

// Puts the tasks on the list, unless the words sound like someone in danger. After a spoken
// turn it listens again once the answer has been said.
async function take({ care, tasks = [], reply, audio }, heard, talked = false) {
  if (care || inCrisis(heard) || tasks.some((task) => inCrisis(task.title))) {
    hush();
    toType('');
    $('voice-text').value = '';
    showCare($('voice-form'), heard);
    return;
  }
  const added = tasks.filter((task) => task.title?.trim()).map((task) => keepTask(task.title.trim().slice(0, 120), task.step, task.minutes));
  if (!added.length && made.length) {          // "that's all": keep the list and stop listening
    view('list', 'Your list', 'Nothing new to add. Start when you’re ready.');
    announce($('voice-line').textContent);
    return;
  }
  if (!added.length) {
    toType('I didn’t catch a task. Tell me one thing you want done.');
    $('voice-text').value = heard;
    return;
  }
  for (const entry of added) if (!made.some((other) => other.task.id === entry.task.id)) made.push(entry);
  $('voice-list').replaceChildren(...made.map(card));
  $('voice-text').value = '';
  lastReply = { text: reply || summary(made.length, made[0].task.title), audio };
  view('list', 'Your list', lastReply.text);
  announce(lastReply.text);
  $('screen-voice').querySelector('.scroll').scrollTop = 0;
  $('voice-heading').focus({ preventScroll: true });
  const mine = turn;
  const seen = () => document.visibilityState === 'visible';
  if (spoken() && seen()) await hear();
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
  const text = $('voice-text').value.trim();
  if (!text) { needWords($('voice-text')); return; }
  if (inCrisis(text)) { showCare($('voice-form'), text); return; }      // never sent, never kept
  hush();
  const mine = turn;
  unlockVoice();
  document.activeElement?.blur();
  let answer = null;
  if (aiState() === 'ready') {
    waiting();
    answer = await talk({ text: text.slice(0, 600), speak: spoken() });
    if (mine !== turn) return;
  }
  if (!answer || answer.failed) answer = { tasks: splitTasks(text).map((title) => ({ title })) };
  take(answer, text);
}

// ---------- The screen ----------

export function openVoice(from) {
  cameFrom = from;
  setParent('voice', from);
  made = [];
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
}

export function setUpVoice() {
  defineScreen('voice', paint);
  whenLeft('voice', () => { hush(); allowSleep('talk'); });
  $('tab-talk').addEventListener('click', () => openVoice(screenName()));
  $('voice-close').addEventListener('click', () => show(cameFrom));
  $('voice-stop').addEventListener('click', () => live?.finish());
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
  // Never leaves the microphone open behind your back.
  document.addEventListener('visibilitychange', () => {
    // An answer that is being written is left to arrive.
    if (document.visibilityState !== 'hidden' || screenName() !== 'voice' || (state !== 'listening' && state !== 'speaking')) return;
    hush();
    if (made.length) circle('rest');
    else view('talk', 'Ready when you are', 'Talk again, or type it.');
  });
}
