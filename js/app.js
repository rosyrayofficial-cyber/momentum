// Starts the app: load what's on the phone, then show the next step (or the running timer).

import { $, note, openSheetId, refresh, screenName, setUpUi, show } from './ui.js?v=28';
import * as store from './store.js?v=28';
import { setUpNow } from './now.js?v=28';
import { closeForgotten, resumeFocus, setUpFocus } from './focus.js?v=28';
import { setUpCapture } from './capture.js?v=28';
import { setUpTasks } from './tasks.js?v=28';
import { applyMotion, setUpSettings } from './settings.js?v=28';
import { setUpSound } from './sound.js?v=28';
import { setUpInstall } from './install.js?v=28';
import { startSync } from './sync.js?v=28';
import { setUpUndo } from './undo.js?v=28';
import { introDue, setUpIntro, showIntro } from './intro.js?v=28';
import { setUpVoice } from './voice.js?v=28';
import { setUpHelp } from './help.js?v=28';

const NOTE_ON_SCREEN = { now: 'card-note', focus: 'focus-note', settings: 'settings-note' };

setUpUi();
applyMotion();
setUpSound();
setUpInstall();
setUpNow();
setUpFocus();
setUpCapture();
setUpTasks();
setUpSettings();
setUpIntro();
setUpVoice();
setUpHelp();
setUpUndo();

const cantSave = () => note(NOTE_ON_SCREEN[screenName()] ?? 'card-note', "Couldn’t save on this phone. Try again.");
store.whenSaveFails(cantSave);

// Some iPhones now and then never answer when storage is opened. Show the app anyway,
// say so, and fill it in if the answer does arrive.
const loading = store.load();
const tooSlow = Symbol();
let loaded = false;
try {
  const first = await Promise.race([loading, new Promise((resolve) => setTimeout(resolve, 3000, tooSlow))]);
  if (first === tooSlow) {
    loading.then(refresh, cantSave);
    setTimeout(() => note('card-note', 'Still opening your tasks. If nothing appears, close the app and open it again.'));
  } else {
    loaded = true;
    store.pruneChats();            // only once the tasks are really there
  }
} catch {
  setTimeout(cantSave);      // private browsing can block storage; the app still runs
}

store.purgeWaiting();
const running = store.runningSession();
if (running && !closeForgotten(running)) resumeFocus(running);
// The first visit only. Never if storage didn't answer: there may be tasks we can't see yet.
else if (loaded && introDue()) showIntro();
else show('now', { moveFocus: false });
$('boot').remove();                  // the app has started

store.whenOtherTabChanges(refresh);

let warned = false;
startSync({
  changed: refresh,
  state(state, waiting) {
    if (screenName() === 'settings') refresh();
    if (state === 'ok') warned = false;
    if (state === 'signed_out') note(NOTE_ON_SCREEN[screenName()] ?? 'card-note', 'You’ve been signed out. Sign in again on the You tab.');
    // Said once each time the connection drops, and only if something is waiting.
    if ((state === 'offline' || state === 'error') && waiting && !warned) {
      warned = true;
      note(NOTE_ON_SCREEN[screenName()] ?? 'card-note', 'Couldn’t save. It’s on this phone and will sync when you’re online.');
    }
  },
});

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
