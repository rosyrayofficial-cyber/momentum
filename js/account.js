// The account part of the You tab, and its two sheets.

import { $, closeSheet, note, openSheet, refresh, show } from './ui.js?v=31';
import * as cloud from './cloud.js?v=31';
import * as store from './store.js?v=31';
import { signIn, signOut, syncNow, syncState } from './sync.js?v=31';
import { dropUndo } from './undo.js?v=31';
import { turnOff } from './push.js?v=31';

const MESSAGES = {
  invalid_credentials: "That email and password don’t match.",
  user_already_exists: 'That email already has an account. Press Sign in.',
  weak_password: 'Choose a longer password.',
  validation_failed: "That email address doesn’t look right.",
  email_address_invalid: "That email address doesn’t look right.",
  signup_disabled: 'New accounts are switched off. Ask the app owner.',
  confirm_email_on: "The account can’t be used yet. Ask the app owner to turn off “Confirm email”.",
  email_address_not_authorized: "The account can’t be used yet. Ask the app owner to turn off “Confirm email”.",
  other_account: "This phone holds another account’s tasks. Delete them on the You tab first.",
  offline: 'No connection. Try again when you’re online.',
  over_request_rate_limit: 'Too many tries. Wait a minute.',
};

export function renderAccount() {
  const user = cloud.account();
  $('account-signed-out').hidden = !cloud.isSetUp || Boolean(user);
  $('account-signed-in').hidden = !user;
  $('account-status').textContent = !cloud.isSetUp ? 'Syncing isn’t set up yet.'
    : !user ? 'Sign in to see your tasks on another phone.'
      : syncState() === 'offline' ? `Signed in as ${user.email}. Waiting for a connection.`
        : syncState() === 'error' ? `Signed in as ${user.email}. Syncing isn’t working right now.`
          : `Signed in as ${user.email}.`;
}

async function submit(create) {
  const email = $('account-email').value.trim();
  const password = $('account-password').value;
  const error = $('account-error');
  if (!email) { $('account-email').focus(); return; }
  if (password.length < 8) {
    error.textContent = 'Use at least 8 characters.';
    $('account-password').focus();
    return;
  }
  const buttons = [$('account-submit'), $('account-create')];
  buttons.forEach((button) => { button.disabled = true; });
  error.textContent = 'One moment…';
  try {
    await signIn(email, password, { create });
    closeSheet();
    refresh();
    note('settings-note', 'Signed in.');
  } catch (problem) {
    error.textContent = MESSAGES[problem.code] ?? 'That didn’t work. Try again.';
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

// Half-typed words belong to whoever typed them.
export const forgetTyped = () => { for (const form of document.querySelectorAll('dialog form')) form.reset(); };

async function askToSignOut() {
  dropUndo();
  await syncNow();
  $('signout-text').textContent = store.hasUnsynced()
    ? "Some changes haven’t synced yet. Signing out now would lose them."
    : Object.keys(store.prefs.get('help', {})).length
      ? 'This removes the copy on this phone, with your help chats. Your account keeps your tasks and history.'
      : 'This removes the copy on this phone. Your account keeps everything.';
  openSheet('sheet-signout');
}

export function openAccount() {
  $('account-email').value = '';
  $('account-password').value = '';
  $('account-error').textContent = '';
  openSheet('sheet-account', { focus: $('account-email') });
}

export function setUpAccount() {
  $('account-open').addEventListener('click', openAccount);
  $('account-form').addEventListener('submit', (event) => { event.preventDefault(); submit(false); });
  // The keyboard's "next" key moves on to the password instead of signing in.
  $('account-email').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    $('account-password').focus();
  });
  $('account-create').addEventListener('click', () => submit(true));
  $('signout-open').addEventListener('click', askToSignOut);
  $('signout-no').addEventListener('click', closeSheet);
  $('signout-yes').addEventListener('click', async () => {
    closeSheet();
    // This phone stops getting the account's reminders. Never held up by a slow line.
    await Promise.race([turnOff(), new Promise((resolve) => setTimeout(resolve, 3000))]);
    await signOut();
    forgetTyped();
    show('now');
    note('card-note', 'Signed out.');
  });
}
