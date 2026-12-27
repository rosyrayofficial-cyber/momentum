// Keeps the screen on during focus. If the phone says no, the app carries on without it.

import { prefs } from './store.js';

let lock = null;
let wanted = false;
let asking = false;     // only one request at a time, or the first lock is never released

export async function keepAwake() {
  wanted = prefs.get('keepAwake', true);
  if (!wanted || lock || asking || document.visibilityState !== 'visible') return;
  asking = true;
  try {
    const granted = await navigator.wakeLock.request('screen');
    if (!wanted) { granted.release(); return; }     // the session ended while we were asking
    lock = granted;
    lock.addEventListener('release', () => { lock = null; });
  } catch {
    if (prefs.get('awakeHint') === null) prefs.set('awakeHint', 'show');
  } finally {
    asking = false;
  }
}

export function allowSleep() {
  wanted = false;
  lock?.release().catch(() => {});
  lock = null;
}
