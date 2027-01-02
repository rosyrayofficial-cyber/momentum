// Starts the app: load what's on the phone, then show the next step (or the running timer).

import { $, calm, closeSheet, dismissSheet, note, openSheetId, refresh, screenName, setUpUi, show } from './ui.js?v=47';
import * as store from './store.js?v=47';
import { setUpNow } from './now.js?v=47';
import { setUpFinish } from './finish.js?v=47';
import { closeForgotten, resumeFocus, setUpFocus } from './focus.js?v=47';
import { recoverTold, setUpTell } from './tell.js?v=47';
import { setUpUndo } from './undo.js?v=47';
import { refreshPush } from './push.js?v=47';
import { freshStart, openVoice } from './lazy.js?v=47';
import { lang } from './words.js?v=47';

const NOTE_ON_SCREEN = { now: 'card-note', focus: 'focus-note', settings: 'settings-note' };

// Chinese is only fetched by someone who picked it.
if (lang === 'zh') await import('./zh.js?v=47').then((zh) => zh.start()).catch(() => {});

setUpUi();
document.documentElement.classList.toggle('calm', calm());
setUpNow();
setUpFinish();
setUpFocus();
setUpTell();
setUpUndo();

const cantSave = () => note(NOTE_ON_SCREEN[screenName()] ?? 'card-note', "Couldn’t save on this phone. Try again.");
store.whenSaveFails(cantSave);

// Some iPhones now and then never answer when storage is opened. Show the app anyway,
// say so, and fill it in if the answer does arrive.
// What the last visit left behind: deletes still waiting, and a timer that was running.
// True when the timer is back on the screen.
function pickUp() {
  store.purgeWaiting();
  const running = store.runningSession();
  if (!running || closeForgotten(running)) return false;
  resumeFocus(running);
  return true;
}
function tidy() {
  store.pruneChats();            // only once the tasks are really there
  store.rollRepeats();
  recoverTold();
}

// The first visit, for someone new (or after "Start over"). Never over tasks or an account.
const introDue = () => !store.prefs.get('introDone') && (store.prefs.get('showIntro', false)
  || (!store.hasData() && !store.prefs.get('hadAccount') && !store.prefs.get('owner')));

const loading = store.load();
const tooSlow = Symbol();
let loaded = false;
try {
  const first = await Promise.race([loading, new Promise((resolve) => setTimeout(resolve, 3000, tooSlow))]);
  if (first === tooSlow) {
    loading.then(() => { tidy(); pickUp(); refresh(); freshStart(); }, cantSave);
    setTimeout(() => note('card-note', 'Still opening your tasks. If nothing appears, close the app and open it again.'));
  } else {
    loaded = true;
    tidy();
  }
} catch {
  setTimeout(cantSave);      // private browsing can block storage; the app still runs
}

const timing = pickUp();
// The first visit only. Never if storage didn't answer: there may be tasks we can't see yet.
if (timing) { /* back on the clock */ }
else if (loaded && introDue()) {
  // Fetched only for someone new. If it can't be, Home works without it.
  await import('./intro.js?v=47').then((intro) => { intro.setUpIntro(); intro.showIntro(); },
    () => show('now', { moveFocus: false }));
} else show('now', { moveFocus: false });
$('boot').remove();                  // the app has started

// Atlas ready to talk. "Hey Siri, Atlas": a shortcut on the phone opens ?talk. A tap on his morning
// note or nudge opens ?talk=<task>, and he says something about it. Never over a running timer or a
// first visit.
function talkNow(about) {
  const screen = screenName();
  if (screen === 'focus' || screen === 'intro') return;
  dismissSheet();
  openVoice(screen === 'tasks' || screen === 'settings' ? screen : 'now', about);
}
const talk = new URLSearchParams(location.search).get('talk');      // null: not asked for
if (loaded && !talk) freshStart();                                   // his message is not to be covered
if (talk !== null) {
  history.replaceState(history.state, '', location.pathname);
  talkNow(loaded ? talk : '');          // tasks that haven't arrived yet are nothing to talk about
}

// A tapped reminder opens its task. It may still be on its way from the account.
let wanted = new URLSearchParams(location.search).get('task');
if (wanted) history.replaceState(history.state, '', location.pathname);
function openWanted() {
  const task = wanted && store.findTask(wanted);
  if (!task) return;
  wanted = null;
  if (task.status !== 'open' || screenName() === 'focus' || screenName() === 'intro') return;
  store.makeCurrent(task);
  closeSheet();
  show('now');
}
openWanted();
// With the app already open, sw.js passes the tap on. The microphone only starts once it can be seen.
navigator.serviceWorker?.addEventListener('message', ({ data }) => {
  if (data?.talk) {
    if (document.visibilityState === 'visible') talkNow(data.talk);
    else document.addEventListener('visibilitychange', () => talkNow(data.talk), { once: true });
    return;
  }
  if (!data?.task) return;
  wanted = data.task;
  openWanted();
});

store.whenOtherTabChanges(refresh);
// A home screen app stays open for days: repeats come round each time it is looked at.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  store.rollRepeats();
  refresh();
});

// Syncing starts once the screen is up: whatever was saved before then goes with the first round.
let warned = false;
import('./sync.js?v=47').then(({ startSync }) => startSync({
  changed: () => { refresh(); openWanted(); },
  state(state, waiting) {
    if (screenName() === 'settings') refresh();
    if (state === 'ok') warned = false;
    // On Tasks too: a passing “couldn’t save” must not cover Atlas’s answer there, but this must be seen.
    if (state === 'signed_out') note(screenName() === 'tasks' ? 'tasks-note' : NOTE_ON_SCREEN[screenName()] ?? 'card-note', 'You’ve been signed out. Sign in again on the You tab.');
    // Said once each time the connection drops, and only if something is waiting.
    if ((state === 'offline' || state === 'error') && waiting && !warned) {
      warned = true;
      note(NOTE_ON_SCREEN[screenName()] ?? 'card-note', 'Couldn’t save. It’s on this phone and will sync when you’re online.');
    }
  },
}), () => {});

keepUpToDate();
refreshPush();

// A home screen app can stay open for days, so look for a new version each time it
// comes to the front, and switch to it when nothing is in progress.
function keepUpToDate() {
  const workers = navigator.serviceWorker;
  if (!workers) return;
  let waiting = false;
  const hadOne = Boolean(workers.controller);
  const typing = () => [...document.querySelectorAll('form.tell input')].some((field) => field.value.trim());
  const reload = () => { if (waiting && screenName() === 'now' && !openSheetId() && !typing() && !store.runningSession()) location.reload(); };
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
