// Settings. Milestone 1 has the screen-awake switch and the user's data.
// Sound, theme, streak and reminders arrive in milestone 4.

import { $, closeSheet, defineScreen, el, note, openSheet, show } from './ui.js';
import * as store from './store.js';
import * as cloud from './cloud.js';
import { deleteEverything } from './sync.js';
import { renderAccount, setUpAccount } from './account.js';

function render() {
  renderAccount();
  const signedIn = Boolean(cloud.account());
  $('delete-text').textContent = signedIn
    ? 'This removes your account, everything synced to it, and the copy on this phone. It can’t be undone.'
    : 'This removes every task, session and saved thought from this phone. It can’t be undone.';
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

async function deleteData() {
  closeSheet();
  try {
    await deleteEverything();
    show('now');
    note('card-note', 'Everything is deleted.');
  } catch (error) {
    note('settings-note', error.status === 0 ? 'Connect to the internet first. Nothing was deleted.' : "Couldn’t delete. Try again.");
  }
}

export function setUpSettings() {
  setUpAccount();
  defineScreen('settings', render);
  $('keep-awake').addEventListener('change', (event) => store.prefs.set('keepAwake', event.target.checked));
  $('export').addEventListener('click', exportData);
  $('delete-open').addEventListener('click', () => openSheet('sheet-delete'));
  $('delete-no').addEventListener('click', closeSheet);
  $('delete-yes').addEventListener('click', deleteData);
}
