// Sound and vibration. Both are off until the user turns them on, and everything they
// signal is also shown on screen, so nothing is lost without them.
// Only two sounds exist: one soft note at the start, two at the end.

import { prefs } from './store.js';

export const feedbackSettings = () => ({
  startSound: prefs.get('startSound', false),
  endSound: prefs.get('endSound', false),
  volume: prefs.get('volume', 0.3),
  vibrate: prefs.get('vibrate', false),
});

export const canVibrate = /Android/.test(navigator.userAgent) && 'vibrate' in navigator;

let audio = null;

// Phones only allow sound after a tap, so call this from inside one.
export function unlockSound() {
  const { startSound, endSound } = feedbackSettings();
  const Context = window.AudioContext ?? window.webkitAudioContext;
  if ((!startSound && !endSound) || !Context) return;
  try {
    // Mix with the user's music instead of stopping it.
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    audio ??= new Context();
    audio.resume().catch(() => {});
  } catch { /* no sound on this phone */ }
}

function tone(frequency, delay, length, volume) {
  const at = audio.currentTime + delay;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(Math.max(volume * 0.5, 0.0002), at + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(at);
  oscillator.stop(at + length);
}

export async function chime(kind) {
  const { volume } = feedbackSettings();
  if (!audio || volume <= 0) return;
  try {
    // A locked phone would hold the sound and play it at a random later moment, so skip it.
    await Promise.race([audio.resume(), new Promise((resolve) => setTimeout(resolve, 300))]);
    if (audio.state !== 'running') return;
    if (kind === 'start') tone(660, 0, 0.45, volume);
    else {
      tone(660, 0, 0.35, volume);
      tone(880, 0.28, 0.6, volume);
    }
  } catch { /* never let a sound break anything */ }
}

export function pulse() {
  if (canVibrate && feedbackSettings().vibrate) navigator.vibrate(40);
}

export function signalStart() {
  unlockSound();
  if (feedbackSettings().startSound) chime('start');
  pulse();
}

export function signalEnd() {
  if (feedbackSettings().endSound) chime('end');
  pulse();
}
