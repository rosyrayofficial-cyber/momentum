// Talking to Momentum: say what you need to get done, get a list and one calm answer.
// Signed in, the recording is written down by an AI service. Otherwise, or when that
// fails, you type (or use the keyboard's own microphone) and the phone does the rest.

import { $, announce, defineScreen, el, needWords, screenName, setParent, show, whenLeft } from './ui.js?v=27';
import * as store from './store.js?v=27';
import { aiState, talk } from './ai.js?v=27';
import { keepTask } from './capture.js?v=27';
import { startFocus } from './focus.js?v=27';
import { openAccount } from './account.js?v=27';
import { splitTasks } from './tasklist.js?v=27';
import { clearCare, inCrisis, showCare } from './care.js?v=27';
import { quiet, recordingSound, say, speak, unlockVoice } from './sound.js?v=27';

const LONGEST = 90_000;           // one turn of talking
const SHORTEST = 600;             // less than this is a mis-tap

let cameFrom = 'now';
let turn = 0;                     // goes up when the screen is left, so late answers are dropped
let recorder = null;
let limit = null;
let made = [];                    // { task, again } added during this visit
let lastReply = null;             // { text, audio }

const canRecord = () => Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
// Talking needs the AI, so it needs an account and a connection.
const canTalk = () => aiState() === 'ready' && canRecord() && navigator.onLine;
const spoken = () => store.prefs.get('spoken', true);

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
    if (!made.length) toType('Your list is empty. Say or type a task.');
    else $('voice-heading').focus();
  });
  item.append(remove);
  return item;
}

function mode(name, heading, line) {
  $('screen-voice').dataset.mode = name;
  $('voice-heading').textContent = heading;
  $('voice-line').textContent = line;
  $('voice-art').toggleAttribute('hidden', name === 'list' || made.length > 0);
  $('voice-art').classList.toggle('listening', name === 'listening');
  $('voice-form').hidden = name !== 'type';
  $('voice-list').hidden = !made.length;
  $('voice-stop').hidden = name !== 'listening';
  $('voice-start').hidden = name !== 'list';
  $('voice-again').hidden = !(name === 'list' || (name === 'type' && canTalk()));
  $('voice-again').textContent = name === 'list' ? 'Say more' : 'Talk instead';
  $('voice-typed').hidden = name === 'type' || name === 'thinking';
  $('voice-replay').hidden = name !== 'list' || !lastReply;
  $('voice-signin').hidden = !(name === 'type' && aiState() === 'signed_out');
}

function toType(line) {
  mode('type', made.length ? 'Anything else?' : 'What’s on your plate?', line
    ?? (canTalk() ? 'Say it however it comes out, or type it. I’ll turn it into a list.'
      : 'Type it, or tap the microphone on your keyboard and talk. I’ll turn it into a list.'));
  announce($('voice-line').textContent);
}

// ---------- Recording ----------

function stopTracks() {
  recorder?.stream.getTracks().forEach((track) => track.stop());
  clearTimeout(limit);
  recordingSound(false);
}

async function listen() {
  const mine = ++turn;
  quiet();
  unlockVoice();                  // inside the tap, so the answer may be played later
  recordingSound(true);
  mode('listening', 'I’m listening', 'Take your time. Say what you need to get done.');
  $('voice-stop').disabled = true;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    recordingSound(false);
    if (mine === turn) toType('The microphone isn’t available. You can type it here instead.');
    return;
  }
  if (mine !== turn) {                                  // left while the phone was asking
    stream.getTracks().forEach((track) => track.stop());
    recordingSound(false);
    return;
  }
  const chunks = [];
  const startedAt = Date.now();
  try {
    recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32_000 });
    recorder.ondataavailable = (event) => chunks.push(event.data);
    recorder.onstop = () => {
      const type = recorder.mimeType || chunks[0]?.type || 'audio/mp4';
      stopTracks();
      recorder = null;
      if (mine !== turn) return;
      if (Date.now() - startedAt < SHORTEST) { toType('That was very short. Try again, or type it.'); return; }
      send(new Blob(chunks, { type }), mine);
    };
    recorder.start();
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    recorder = null;
    recordingSound(false);
    toType('Recording didn’t work on this phone. You can type it here instead.');
    return;
  }
  $('voice-stop').disabled = false;
  limit = setTimeout(stopListening, LONGEST);
}

function stopListening() {
  if (recorder?.state === 'recording') recorder.stop();
}

const base64 = (blob) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

// ---------- From words to a list ----------

async function send(blob, mine) {
  mode('thinking', 'One moment', 'Writing your list…');
  announce('Writing your list.');
  const answer = await talk({ audio: await base64(blob), type: blob.type.split(';')[0], speak: spoken() });
  if (mine !== turn) return;
  if (answer.failed) {
    toType(answer.limit ? 'That’s all the talking for today. You can still type it.' : 'I couldn’t hear that well. You can type it here instead.');
    return;
  }
  take(answer, answer.text ?? '');
}

function summary(count, first) {
  return count === 1 ? 'I’ve written that down. We’ll start small.'
    : `I’ve written down ${count} things. We’ll start with ${first}. Just the first small step.`;
}

// Puts the tasks on the list, unless the words sound like someone in danger.
function take({ care, tasks = [], reply, audio }, heard) {
  if (care || inCrisis(heard) || tasks.some((task) => inCrisis(task.title))) {
    toType('');
    $('voice-text').value = '';
    showCare($('voice-form'), heard);
    return;
  }
  const added = tasks.filter((task) => task.title?.trim()).map((task) => keepTask(task.title.trim().slice(0, 120), task.step, task.minutes));
  if (!added.length) {
    toType('I didn’t catch a task. Tell me one thing you want done.');
    $('voice-text').value = heard;
    return;
  }
  for (const entry of added) if (!made.some((other) => other.task.id === entry.task.id)) made.push(entry);
  $('voice-list').replaceChildren(...made.map(card));
  $('voice-text').value = '';
  lastReply = { text: reply || summary(made.length, made[0].task.title), audio };
  mode('list', 'Your list', lastReply.text);
  announce(lastReply.text);
  $('screen-voice').querySelector('.scroll').scrollTop = 0;
  $('voice-heading').focus({ preventScroll: true });
  if (spoken()) hear();
}

function hear() {
  if (!lastReply) return;
  if (lastReply.audio) say(lastReply.audio);
  else speak(lastReply.text);
}

async function typed(event) {
  event.preventDefault();
  const text = $('voice-text').value.trim();
  if (!text) { needWords($('voice-text')); return; }
  if (inCrisis(text)) { showCare($('voice-form'), text); return; }      // never sent, never kept
  const mine = ++turn;
  unlockVoice();
  document.activeElement?.blur();
  let answer = null;
  if (aiState() === 'ready') {
    mode('thinking', 'One moment', 'Writing your list…');
    answer = await talk({ text: text.slice(0, 600), speak: spoken() });
    if (mine !== turn) return;
  }
  if (!answer || answer.failed) answer = { tasks: splitTasks(text).map((title) => ({ title })) };
  take(answer, text);
}

// ---------- The screen ----------

function leave() {
  turn++;
  if (recorder?.state === 'recording') recorder.stop();
  stopTracks();
  quiet();
}

export function openVoice(from) {
  cameFrom = from;
  setParent('voice', from);
  made = [];
  lastReply = null;
  $('voice-list').replaceChildren();
  $('voice-text').value = '';
  clearCare($('voice-form'));
  show('voice');
  if (canTalk()) listen();
  else {
    toType();
    $('voice-text').focus({ preventScroll: true });       // inside the tap, so the keyboard opens
  }
}

export function setUpVoice() {
  // Nothing to redraw from the store: the screen holds its own turn.
  defineScreen('voice', () => {});
  whenLeft('voice', leave);
  $('voice-close').addEventListener('click', () => show(cameFrom));
  $('voice-stop').addEventListener('click', stopListening);
  $('voice-again').addEventListener('click', () => {
    clearCare($('voice-form'));
    if (canTalk()) listen();
    else { toType(); $('voice-text').focus(); }
  });
  $('voice-typed').addEventListener('click', () => {
    turn++;
    if (recorder?.state === 'recording') recorder.stop();
    quiet();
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
}
