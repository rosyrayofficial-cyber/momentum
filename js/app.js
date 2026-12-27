// Starts the app: load what's on the phone, then show the card (or the running session).

import { note, openSheetId, refresh, screenName, setUpUi, show } from './ui.js';
import * as store from './store.js';
import { renderStatus, setUpNow } from './now.js';
import { resumeFocus, setUpFocus } from './focus.js';
import { setUpClose } from './close.js';
import { setUpCapture } from './capture.js';
import { setUpStepSheet } from './stepsheet.js';
import { setUpTasks } from './tasks.js';
import { applyMotion, setUpSettings } from './settings.js';
import { setUpSound } from './sound.js';
import { setUpCelebration } from './celebration.js';
import { setUpInstall } from './install.js';
import { startSync } from './sync.js';
import { startReminders } from './habits.js';
import { setUpPlan } from './plan.js';
import { setUpUndo } from './undo.js';
import { setUpSubsteps } from './substeps.js';
import { setUpWeek } from './week.js';
import { setUpBreakdown } from './breakdown.js';
import { setUpReady } from './ready.js';
import { setUpCoach } from './coach.js';

const NOTE_ON_SCREEN = { now: 'card-note', focus: 'focus-note', settings: 'settings-note' };

setUpUi();
applyMotion();
setUpSound();
setUpCelebration();
setUpInstall();
setUpNow();
setUpFocus();
setUpClose();
setUpCapture();
setUpStepSheet();
setUpTasks();
setUpWeek();
setUpBreakdown();
setUpReady();
setUpCoach();
setUpSubsteps();
setUpSettings();
setUpPlan();
setUpUndo();

const cantSave = () => note(NOTE_ON_SCREEN[screenName()] ?? 'card-note', "Couldn’t save on this phone. Try again.");
store.whenSaveFails(cantSave);

// Some iPhones now and then never answer when storage is opened. Show the app anyway,
// say so, and fill it in if the answer does arrive.
const loading = store.load();
const tooSlow = Symbol();
try {
  const first = await Promise.race([loading, new Promise((resolve) => setTimeout(resolve, 3000, tooSlow))]);
  if (first === tooSlow) {
    loading.then(refresh, cantSave);
    setTimeout(() => note('card-note', 'Still opening your tasks. If nothing appears, close the app and open it again.'));
  }
} catch {
  setTimeout(cantSave);      // private browsing can block storage; the app still runs
}

store.purgeWaiting();
const running = store.runningSession();
if (running) resumeFocus(running);
else show('now', { moveFocus: false });
// The mountain is painted first. The distance and the clouds follow it.
requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.add('loaded')));

store.whenOtherTabChanges(refresh);

let warned = false;
startSync({
  changed: refresh,
  state(state, waiting) {
    if (screenName() === 'settings') refresh();
    if (screenName() === 'now') renderStatus();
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
keepUpToDate();

// A home screen app can stay open for days, so look for a new version each time it
// comes to the front, and switch to it when nothing is in progress.
function keepUpToDate() {
  const workers = navigator.serviceWorker;
  if (!workers) return;
  let waiting = false;
  const hadOne = Boolean(workers.controller);
  const reload = () => { if (waiting && screenName() === 'now' && !openSheetId()) location.reload(); };
  workers.addEventListener('controllerchange', () => {
    if (!hadOne) return;              // the very first install
    waiting = true;
    if (document.visibilityState === 'hidden') reload();
  });
  workers.register('sw.js').then((registration) => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') { reload(); return; }
      registration.update().catch(() => {});
    });
  }).catch(() => {});
}
