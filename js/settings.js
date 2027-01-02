// The You tab: your week, a few settings, your account and your data.

import { $, calm, closeSheet, defineScreen, el, feelOn, note, openSheet, setParent, show, ticks, tickSwitch } from './ui.js?v=50';
import * as store from './store.js?v=50';
import * as cloud from './cloud.js?v=50';
import { dropUndo } from './undo.js?v=50';
import { deleteEverything, startOver, syncInfo } from './sync.js?v=50';
import { syncStatus } from './core.js?v=50';
import { forgetTyped, renderAccount } from './account.js?v=50';
import { canVibrate, play, pulse, soundSettings, unlockSound, updateMusic } from './sound.js?v=50';
import { showInstall } from './install.js?v=50';
import { renderReminders } from './reminders.js?v=50';
import { turnOff } from './push.js?v=50';
import { VERSION } from './version.js?v=50';
import { paintWeekCard } from './week.js?v=50';
import { lang } from './words.js?v=50';
import { canWake, setUpWake, wake } from './wake.js?v=50';

const SOUND_SWITCHES = ['effects', 'music', 'vibrate'];
const ON_AT_FIRST = { spoken: true, calm: false, streak: true };
const WAKE = {
  can: 'Say it while Atlas is open and he starts listening. Your phone’s speech service hears what’s said nearby.',
  cannot: 'This browser can’t listen for “Hey Atlas”. It may work in Safari.',
  refused: 'Atlas couldn’t listen here. Allow the microphone, or try it in Safari.',
};

// The phone's own setting is honoured by the styles; this class adds the choice made here.
export const applyMotion = () => document.documentElement.classList.toggle('calm', calm());

// This phone has synced before but isn't signed in any more.
const hasAccountElsewhere = () => !cloud.account() && Boolean(store.prefs.get('hadAccount') || store.prefs.get('owner'));

function render() {
  paintWeekCard();
  showInstall();
  renderAccount();
  renderReminders();
  $('sync-line').textContent = cloud.account() ? syncStatus(syncInfo()) : '';
  const minutes = store.prefs.get('minutes', 0);
  for (const radio of document.querySelectorAll('[name="length"]')) radio.checked = Number(radio.value) === minutes;
  const sound = soundSettings();
  for (const id of SOUND_SWITCHES) $(id).checked = sound[id];
  $('volume').value = Math.round(sound.volume * 100);
  $('vibrate-row').hidden = !canVibrate && !ticks;
  for (const input of document.querySelectorAll('[data-pref]')) input.checked = store.prefs.get(input.dataset.pref, ON_AT_FIRST[input.dataset.pref]);
  $('wake').checked = store.prefs.get('wake', false);
  applyMotion();
  $('version').textContent = `Version ${VERSION}`;
  $('delete-text').textContent = cloud.account()
    ? 'This removes your account, everything synced to it, and the copy on this phone. It can’t be undone.'
    : hasAccountElsewhere()
      ? 'You’re signed out, so this only removes the copy on this phone. To delete your account too, sign in first.'
      : 'This removes every task and timer from this phone. It can’t be undone.';
  $('over-text').textContent = 'This clears every task and timer, and puts the settings back. '
    + (cloud.account() ? 'You stay signed in. It can’t be undone.'
      : hasAccountElsewhere() ? 'You’re signed out, so your account keeps its copy and signing in brings it back.'
        : 'It can’t be undone.');
}

async function exportData() {
  const name = `atlas-${new Date().toISOString().slice(0, 10)}.json`;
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

async function deleteData() {
  closeSheet();
  const onlyPhone = hasAccountElsewhere();
  dropUndo();
  try {
    await deleteEverything();
    await turnOff();
    if (onlyPhone) store.prefs.set('hadAccount', true);       // the account is still there
    store.prefs.set('introDone', true);                        // not a first visit
    forgetTyped();
    show('now');
    note('card-note', onlyPhone ? 'Deleted from this phone.' : 'Everything is deleted.');
  } catch (error) {
    note('settings-note', error.status === 0 ? 'Connect to the internet first. Nothing was deleted.'
      : error.code === 'signed_out' ? 'Sign in first, then delete. Nothing was deleted.'
        : 'Couldn’t delete. Try again.');
    render();
  }
}

async function beginAgain() {
  closeSheet();
  dropUndo();
  try {
    await turnOff();
    await startOver();
    store.prefs.set('showIntro', true);
    location.reload();            // nothing left over in memory, just like a first visit
  } catch (error) {
    note('settings-note', error.status === 0 ? 'Connect to the internet first. Nothing was cleared.'
      : error.code === 'signed_out' ? 'Sign in first, then start over. Nothing was cleared.'
        : 'Couldn’t start over. Try again.');
  }
}

function setUpOptions() {
  for (const key of SOUND_SWITCHES) {
    $(key).addEventListener('change', (event) => {
      store.prefs.set(key, event.target.checked);
      if (key === 'music') updateMusic();
      if (key === 'vibrate') feelOn(event.target.checked);
      if (!event.target.checked) return;
      // Turning one on plays it once, so you know what you chose.
      if (key === 'effects') {
        unlockSound();
        play('task_complete');
      }
      if (key === 'vibrate') pulse('task');
    });
  }
  $('volume').addEventListener('change', (event) => {
    store.prefs.set('volume', Number(event.target.value) / 100);
    unlockSound();
    updateMusic();
    play('focus_start');
  });
  for (const input of document.querySelectorAll('[data-pref]')) {
    input.addEventListener('change', () => { store.prefs.set(input.dataset.pref, input.checked); applyMotion(); });
  }
  for (const radio of document.querySelectorAll('[name="length"]')) {
    radio.addEventListener('change', () => store.prefs.set('minutes', Number(radio.value)));
  }
}

// The buzz switch answers with a buzz, so you feel what you're choosing (Android: setUpOptions). An
// iPhone ticks only when a finger flips a real switch, so the row gets an unseen one of its own: the
// tap goes to it, and it passes the tap on to the switch you see.
function tickOnBuzzRow() {
  if (!ticks) return;
  const shown = $('vibrate');
  const box = tickSwitch();
  box.className = 'tick-box';
  box.setAttribute('aria-hidden', 'true');
  box.addEventListener('change', () => shown.click());
  shown.before(box);                          // first in the row, so the row's tap is its tap
  shown.setAttribute('aria-labelledby', 'vibrate-words');
  shown.style.pointerEvents = 'none';
}

// "Hey Atlas". Switched on inside the tap, so the phone can ask for the microphone there and then.
function setUpHeyAtlas() {
  $('wake-row').hidden = !canWake;
  $('wake-line').textContent = canWake ? WAKE.can : WAKE.cannot;
  $('wake').addEventListener('change', (event) => {
    store.prefs.set('wake', event.target.checked);
    $('wake-line').textContent = WAKE.can;
    wake(true);
  });
  setUpWake(() => { $('wake').checked = false; $('wake-line').textContent = WAKE.refused; });
}

export function setUpSettings() {
  setUpOptions();
  tickOnBuzzRow();
  setUpHeyAtlas();
  defineScreen('settings', render);
  // Another language starts the app afresh, so nothing is left half in the old one.
  for (const choice of document.querySelectorAll('input[name=lang]')) {
    choice.checked = choice.value === lang;
    choice.addEventListener('change', () => { store.prefs.set('lang', choice.value); location.reload(); });
  }
  $('you-week').addEventListener('click', () => { setParent('week', 'settings'); show('week'); });
  $('export').addEventListener('click', exportData);
  $('over-open').addEventListener('click', () => openSheet('sheet-over'));
  $('over-no').addEventListener('click', closeSheet);
  $('over-yes').addEventListener('click', beginAgain);
  $('delete-open').addEventListener('click', () => openSheet('sheet-delete'));
  $('delete-no').addEventListener('click', closeSheet);
  $('delete-yes').addEventListener('click', deleteData);
}
