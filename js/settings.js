// Settings. Milestone 1 has the screen-awake switch and the user's data.
// Sound, theme, streak and reminders arrive in milestone 4.

import { $, closeSheet, defineScreen, el, note, openSheet, show } from './ui.js';
import * as store from './store.js';

function render() {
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
    await store.deleteAll();
    show('now');
    note('card-note', 'Everything is deleted.');
  } catch {
    note('settings-note', "Couldn’t delete. Try again.");
  }
}

export function setUpSettings() {
  defineScreen('settings', render);
  $('keep-awake').addEventListener('change', (event) => store.prefs.set('keepAwake', event.target.checked));
  $('export').addEventListener('click', exportData);
  $('delete-open').addEventListener('click', () => openSheet('sheet-delete'));
  $('delete-no').addEventListener('click', closeSheet);
  $('delete-yes').addEventListener('click', deleteData);
}
