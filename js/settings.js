// Settings. Everything optional starts switched off, except keeping the screen awake.

import { $, calm, closeSheet, defineScreen, el, note, openSheet, show } from './ui.js';
import * as store from './store.js';
import * as cloud from './cloud.js';
import { dropUndo } from './undo.js';
import { forgetTyped } from './account.js';
import { deleteEverything, startOver } from './sync.js';
import { renderAccount, setUpAccount } from './account.js';
import { canVibrate, play, pulse, soundSettings, unlockSound, updateMusic } from './sound.js';
import { canNotify } from './habits.js';
import { VERSION } from './version.js';
import { SESSION_MINUTES } from './timer.js';

const SWITCHES = { effects: 'effects', music: 'music', vibrate: 'vibrate', streak: 'streak', bundle: 'bundle' };
const OFF_AT_FIRST = ['askPlan', 'thoughts', 'calm'];

// The phone's own setting is honoured by the styles; this class adds the choice made here.
export const applyMotion = () => document.documentElement.classList.toggle('calm', calm());

function renderReminder() {
  const time = store.prefs.get('reminder');
  $('reminder-on').checked = Boolean(time);
  $('reminder-time-row').hidden = !time;
  if (time) $('reminder-time').value = time;
  const allowed = canNotify && Notification.permission === 'granted';
  $('reminder-help').textContent = !canNotify
    ? 'This phone can’t remind you while the app is closed. You’ll see the reminder on your card when you open it.'
    : allowed
      ? 'A notification may appear while the app is still open in the background. It’s not guaranteed. The reminder on your card always works.'
      : 'You’ll see it when you open the app. If you allow notifications, we may also remind you while the app is in the background. It might not work.';
  $('notify-allow').hidden = !time || !canNotify || Notification.permission !== 'default';
}

function render() {
  renderAccount();
  $('version').textContent = `Version ${VERSION}`;
  for (const [id, key] of Object.entries(SWITCHES)) $(id).checked = store.prefs.get(key, false);
  $('effects').checked = soundSettings().effects;
  $('volume').value = Math.round(soundSettings().volume * 100);
  $('vibrate-row').hidden = !canVibrate;
  $('vibrate-none-row').hidden = canVibrate;
  $('vibrate-none').textContent = /iPhone|iPad/.test(navigator.userAgent) ? 'Not available on iPhone' : 'Not available on this device';
  renderReminder();
  for (const input of document.querySelectorAll('[data-pref]')) input.checked = store.prefs.get(input.dataset.pref, !OFF_AT_FIRST.includes(input.dataset.pref));
  applyMotion();
  $('badge-choices').hidden = !store.prefs.get('badges', true);
  $('weekly-day-row').hidden = !store.prefs.get('weekly', true);
  $('weekly-day').value = String(store.prefs.get('weeklyDay', 1));
  $('delete-text').textContent = cloud.account()
    ? 'This removes your account, everything synced to it, and the copy on this phone. It can’t be undone.'
    : hasAccountElsewhere()
      ? 'You’re signed out, so this only removes the copy on this phone. To delete your account too, sign in first.'
      : 'This removes every task, session and saved thought from this phone. It can’t be undone.';
  $('over-text').textContent = 'This clears every task, session and saved thought, and puts the settings back. '
    + (cloud.account() ? 'You stay signed in. It can’t be undone.'
      : hasAccountElsewhere() ? 'You’re signed out, so your account keeps its copy and signing in brings it back.'
        : 'It can’t be undone.');
  $('minutes').value = String(store.prefs.get('minutes', SESSION_MINUTES));
  $('keep-awake').checked = store.prefs.get('keepAwake', true);
  // One line, shown once, if the phone refused to keep the screen on.
  const showHint = store.prefs.get('awakeHint') === 'show';
  $('awake-hint').hidden = !showHint;
  if (showHint) store.prefs.set('awakeHint', 'shown');
}

async function exportData() {
  const name = `momentum-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([JSON.stringify(store.exportAll(), null, 2)], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return;      // the user closed the share menu
    }
  }
  const link = el('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

// This phone has synced before but isn't signed in any more.
const hasAccountElsewhere = () => !cloud.account() && Boolean(store.prefs.get('hadAccount') || store.prefs.get('owner'));

async function deleteData() {
  closeSheet();
  const onlyPhone = hasAccountElsewhere();
  dropUndo();
  try {
    await deleteEverything();
    if (onlyPhone) store.prefs.set('hadAccount', true);       // the account is still there
    forgetTyped();
    show('now');
    note('card-note', onlyPhone ? 'Deleted from this phone.' : 'Everything is deleted.');
  } catch (error) {
    note('settings-note', error.status === 0 ? 'Connect to the internet first. Nothing was deleted.'
      : error.code === 'signed_out' ? 'Sign in first, then delete. Nothing was deleted.'
        : "Couldn’t delete. Try again.");
    render();
  }
}

async function beginAgain() {
  closeSheet();
  dropUndo();
  try {
    await startOver();
    location.reload();            // nothing left over in memory, just like a first visit
  } catch (error) {
    note('settings-note', error.status === 0 ? 'Connect to the internet first. Nothing was cleared.'
      : error.code === 'signed_out' ? 'Sign in first, then start over. Nothing was cleared.'
        : 'Couldn’t start over. Try again.');
  }
}

function setUpOptions() {
  for (const [id, key] of Object.entries(SWITCHES)) {
    $(id).addEventListener('change', (event) => {
      store.prefs.set(key, event.target.checked);
      if (key === 'music') updateMusic();
      if (!event.target.checked) return;
      // Turning one on plays it once, so you know what you chose.
      if (key === 'effects') {
        unlockSound();
        play('task_complete');
      }
      if (key === 'vibrate') pulse();
    });
  }
  $('volume').addEventListener('change', (event) => {
    store.prefs.set('volume', Number(event.target.value) / 100);
    unlockSound();
    updateMusic();
    play('focus_start');
  });
  // The extras. Most start on; streak, reminder, music and reduced motion start off.
  for (const input of document.querySelectorAll('[data-pref]')) {
    input.addEventListener('change', () => { store.prefs.set(input.dataset.pref, input.checked); render(); });
  }
  $('minutes').addEventListener('change', (event) => store.prefs.set('minutes', Number(event.target.value)));
  $('weekly-day').addEventListener('change', (event) => store.prefs.set('weeklyDay', Number(event.target.value)));
  $('reminder-on').addEventListener('change', (event) => {
    store.prefs.set('reminder', event.target.checked ? '09:00' : null);
    renderReminder();
  });
  $('reminder-time').addEventListener('change', (event) => {
    if (event.target.value) store.prefs.set('reminder', event.target.value);
  });
  $('notify-allow').addEventListener('click', async () => {
    await Notification.requestPermission();
    renderReminder();
  });
}

export function setUpSettings() {
  setUpAccount();
  setUpOptions();
  defineScreen('settings', render);
  $('keep-awake').addEventListener('change', (event) => store.prefs.set('keepAwake', event.target.checked));
  $('export').addEventListener('click', exportData);
  $('over-open').addEventListener('click', () => openSheet('sheet-over'));
  $('over-no').addEventListener('click', closeSheet);
  $('over-yes').addEventListener('click', beginAgain);
  $('delete-open').addEventListener('click', () => openSheet('sheet-delete'));
  $('delete-no').addEventListener('click', closeSheet);
  $('delete-yes').addEventListener('click', deleteData);
}
