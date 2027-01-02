// Keeps the screen on during focus and while talking. If the phone says no, the app carries on without it.

import { prefs } from './store.js?v=45';

let lock = null;
const wanting = new Set();   // 'timer', 'talk': the screen may sleep when neither needs it
let asking = false;     // only one request at a time, or the first lock is never released

export async function keepAwake(who = 'timer') {
  if (!prefs.get('keepAwake', true)) return;
  wanting.add(who);
  if (lock || asking || document.visibilityState !== 'visible') return;
  asking = true;
  try {
    const granted = await navigator.wakeLock.request('screen');
    if (!wanting.size) { granted.release(); return; }     // nothing needs it any more
    lock = granted;
    lock.addEventListener('release', () => { lock = null; });
  } catch {
    /* the screen may dim; the timer still runs from the clock */
  } finally {
    asking = false;
  }
}

export function allowSleep(who = 'timer') {
  wanting.delete(who);
  if (wanting.size) return;
  lock?.release().catch(() => {});
  lock = null;
}
