// Sound and vibration. Everything they signal is also shown on screen, so nothing is lost
// without them. The short sounds are real instruments (tools/chimes.py); the music is tools/sounds.py.

import { prefs } from './store.js?v=47';
import { translated } from './words.js?v=47';

export const soundSettings = () => ({
  // On unless someone had already switched the old start and end sounds off.
  effects: prefs.get('effects', !(prefs.get('startSound') === false && prefs.get('endSound') === false)),
  music: prefs.get('music', false),
  volume: prefs.get('volume', 0.6),
  vibrate: prefs.get('vibrate', true),
});

export const canVibrate = /Android/.test(navigator.userAgent) && 'vibrate' in navigator;

const EFFECTS = ['task_complete', 'focus_start', 'focus_complete', 'milestone', 'goal_complete', 'day_complete'];
const LOOP = 32;                       // seconds: the length of the ambient loop inside its file

let context = null;
let music = null;                      // 'loading', or the playing loop
const loaded = new Map();

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms, null));

function load(name) {
  if (!loaded.has(name)) {
    loaded.set(name, fetch(`public/sounds/${name}.mp3`)
      .then((answer) => answer.arrayBuffer())
      .then((data) => context.decodeAudioData(data))
      .catch(() => { loaded.delete(name); return null; }));
  }
  return loaded.get(name);
}

// Phones only allow sound after a tap, so call this from inside one.
export function unlockSound() {
  const { effects, music: wanted } = soundSettings();
  const Context = window.AudioContext ?? window.webkitAudioContext;
  if ((!effects && !wanted) || !Context) return;
  try {
    // Mix with the user's own music, and stay quiet when the phone is on silent.
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    context ??= new Context();
    context.resume().catch(() => {});
    if (effects) EFFECTS.forEach(load);
    if (wanted) startMusic();
  } catch { /* no sound on this phone */ }
}

export async function play(name, level = 1) {
  const { effects, volume } = soundSettings();
  if (!context || !effects || volume <= 0) return;
  try {
    // A locked phone would hold the sound and play it at a random later moment, so skip it.
    await Promise.race([context.resume(), wait(300)]);
    if (context.state !== 'running') return;
    const buffer = await Promise.race([load(name), wait(900)]);
    if (!buffer) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    gain.gain.value = volume * level;
    source.connect(gain).connect(context.destination);
    source.start();
  } catch { /* never let a sound break anything */ }
}

// The quiet loop of wind and chimes behind the app, when asked for.
function startMusic() {
  if (music || !context) return;
  music = 'loading';
  load('ambient').then((buffer) => {
    if (music !== 'loading') return;
    if (!buffer || !soundSettings().music) { music = null; return; }
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    // The file holds a second of the loop either side, so the join can't be heard.
    source.loopStart = 1;
    source.loopEnd = 1 + LOOP;
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.linearRampToValueAtTime(soundSettings().volume * 0.7, context.currentTime + 4);
    source.connect(gain).connect(context.destination);
    source.start(0, 1);
    music = { source, gain };
  });
}

function stopMusic() {
  const playing = music;
  music = null;
  if (!playing?.source) return;
  playing.gain.gain.cancelScheduledValues(context.currentTime);
  playing.gain.gain.setValueAtTime(playing.gain.gain.value, context.currentTime);
  playing.gain.gain.linearRampToValueAtTime(0, context.currentTime + 0.6);
  playing.source.stop(context.currentTime + 0.7);
}

// Call after the music switch or the volume changes.
export function updateMusic() {
  const { music: wanted, volume } = soundSettings();
  if (!wanted) { stopMusic(); return; }
  unlockSound();
  if (music?.gain) music.gain.gain.setTargetAtTime(volume * 0.7, context.currentTime, 0.2);
}

// The first tap unlocks sound, whatever it was for, and starts the music if that is on. So a
// session picked up again after closing the app still chimes.
export function setUpSound() {
  document.addEventListener('pointerup', unlockSound, { once: true, capture: true });
  document.addEventListener('visibilitychange', () => {
    if (!context || !music) return;
    if (document.visibilityState === 'hidden') context.suspend().catch(() => {});
    else context.resume().catch(() => {});
  });
}

// Android. A step is one short buzz, a finished task two, the end of the day three. An iPhone has no
// call for this: see feel() in ui.js.
const BUZZ = { step: 40, task: [50, 70, 110], day: [50, 70, 50, 70, 180] };
export function pulse(kind = 'step') {
  if (canVibrate && soundSettings().vibrate) navigator.vibrate(BUZZ[kind]);
}

export function signalStart() {
  unlockSound();
  play('focus_start');
  pulse();
}

export function signalEnd() {
  play('focus_complete');
  pulse();
}

// ---------- Atlas's voice ----------

let voiceSource = null;

// iPhones need the microphone and the speaker set up differently. Elsewhere this does nothing.
const session = (type) => { try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* leave it */ } };
export const recordingSound = (on) => session(on ? 'play-and-record' : 'ambient');

// The one sound context, made on first use. Phones only let it run after a tap.
export function audioContext() {
  const Context = window.AudioContext ?? window.webkitAudioContext;
  if (!Context) return null;
  try { context ??= new Context(); } catch { return null; }
  return context;
}

// Gives a function that says how loud the analyser hears it right now.
export function loudness(analyser) {
  const data = new Float32Array(analyser.fftSize);
  return () => {
    analyser.getFloatTimeDomainData(data);
    let sum = 0;
    for (const value of data) sum += value * value;
    return Math.sqrt(sum / data.length);
  };
}

// Call from inside a tap, so the answer can be played when it arrives.
let spokeInTap = false;
export function unlockVoice() {
  audioContext()?.resume().catch(() => {});
  // An iPhone only lets the page use its own voice later if it has done so once inside a tap.
  if (spokeInTap || !globalThis.speechSynthesis) return;
  spokeInTap = true;
  speechSynthesis.speak(new SpeechSynthesisUtterance(''));
}

let saying = 0;                  // goes up each time something new is said or cut off
let spokenOut = null;            // ends the wait for whatever is being said

function finished() {
  const done = spokenOut;
  spokenOut = null;
  done?.();
}

export function quiet() {
  saying++;
  if (voiceSource) {
    try { voiceSource.stop(); } catch { /* already over */ }
    voiceSource = null;
    session('ambient');
  }
  globalThis.speechSynthesis?.cancel();
  finished();
}

// Plays the spoken answer sent by the server, as base64. Done when it has been said, or cut off.
// `onLevel(0…1)` follows the voice while it plays.
export async function say(base64, onLevel) {
  quiet();
  if (!context) return;
  const mine = saying;
  let meter = null;
  try {
    session('playback');                   // asked for, so it is heard even on silent
    const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
    const buffer = await context.decodeAudioData(bytes.buffer);
    await Promise.race([context.resume(), wait(600)]);
    if (mine !== saying) return;
    const source = context.createBufferSource();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    source.buffer = buffer;
    source.connect(analyser).connect(context.destination);
    const level = loudness(analyser);
    if (onLevel) meter = setInterval(() => onLevel(Math.min(1, level() * 6)), 60);
    await new Promise((resolve) => {
      spokenOut = resolve;
      voiceSource = source;
      source.onended = () => {
        if (voiceSource === source) { voiceSource = null; session('ambient'); finished(); }
      };
      source.start();
      setTimeout(resolve, buffer.duration * 1000 + 1500);       // if the phone never says it ended
    });
  } catch { session('ambient'); }
  finally { clearInterval(meter); }
}

// The phone's own voice, a little slower than usual, for when there's no AI.
export function speak(text) {
  quiet();
  if (!globalThis.speechSynthesis) return Promise.resolve();
  const mine = saying;
  const words = new SpeechSynthesisUtterance(translated(text));
  words.lang = /\p{Script=Han}/u.test(words.text) ? 'zh-CN' : 'en-GB';
  words.rate = 0.92;
  return new Promise((resolve) => {
    spokenOut = resolve;
    const over = () => { if (mine === saying) finished(); resolve(); };
    words.onend = words.onerror = over;
    speechSynthesis.speak(words);
    setTimeout(over, 2000 + text.length * 90);
  });
}
