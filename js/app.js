// Starts the app: load what's on the phone, then show the card (or the running session).

import { note, refresh, screenName, setUpUi, show } from './ui.js';
import * as store from './store.js';
import { setUpNow } from './now.js';
import { resumeFocus, setUpFocus } from './focus.js';
import { setUpClose } from './close.js';
import { setUpCapture } from './capture.js';
import { setUpStepSheet } from './stepsheet.js';
import { setUpTasks } from './tasks.js';
import { setUpSettings } from './settings.js';
import { setUpInstall } from './install.js';
import { startSync } from './sync.js';
import { startReminders } from './habits.js';

const NOTE_ON_SCREEN = { now: 'card-note', focus: 'focus-note', settings: 'settings-note' };

setUpUi();
setUpInstall();
setUpNow();
setUpFocus();
setUpClose();
setUpCapture();
setUpStepSheet();
setUpTasks();
setUpSettings();

const cantSave = () => note(NOTE_ON_SCREEN[screenName()] ?? 'card-note', "Couldn’t save on this phone. Try again.");
store.whenSaveFails(cantSave);

try {
  await store.load();
} catch {
  setTimeout(cantSave);      // private browsing can block storage; the app still runs
}

const running = store.runningSession();
if (running) resumeFocus(running);
else show('now', { moveFocus: false });

let warned = false;
startSync({
  changed: refresh,
  state(state, waiting) {
    if (screenName() === 'settings') refresh();
    if (state === 'ok') warned = false;
    if (state === 'signed_out') note(NOTE_ON_SCREEN[screenName()] ?? 'card-note', 'You’ve been signed out. Sign in again in Settings.');
    // Said once each time the connection drops, and only if something is waiting.
    if ((state === 'offline' || state === 'error') && waiting && !warned) {
      warned = true;
      note(NOTE_ON_SCREEN[screenName()] ?? 'card-note', 'Couldn’t save. It’s on this phone and will sync when you’re online.');
    }
  },
});

// The date on the card is stale if the app was left open overnight.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && screenName() === 'now') refresh();
});

startReminders();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
