// The reminder sheets and the Reminders part of the You tab.

import { $, announce, closeSheet, needWords, note, openSheet, refresh, show } from './ui.js?v=47';
import * as store from './store.js?v=47';
import { openAccount } from './lazy.js?v=47';
import { change, pushState, settings, turnOff, turnOn } from './push.js?v=47';
import { dueLine, sayTime } from './when.js?v=47';

const WHY = {
  off: 'I’ll message you at the times you set, and at 18:00 if you haven’t started on anything. Even when Atlas is closed.',
  signed_out: 'Sign in first. Reminders come from your account, so they reach you when Atlas is closed.',
  install: 'Add Atlas to your Home Screen first: tap Share, then Add to Home Screen. Open it there and sign in.',
  unsupported: 'This phone can’t get reminders from Atlas. Update its software, then try again.',
  denied: 'Notifications are off for Atlas. Switch them on in your phone’s Settings, under Notifications.',
};

let offered = false;            // asked once each time the app is opened, never nagging

export function openReminders() {
  const state = pushState();
  if (state === 'on' || state === 'none') return;
  offered = true;
  $('reminders-text').textContent = WHY[state];
  $('reminders-yes').hidden = state !== 'off';
  $('reminders-yes').disabled = false;
  $('reminders-signin').hidden = state !== 'signed_out';
  openSheet('sheet-reminders');
}

// A time was set on a phone that won't get a message for it.
export function offerReminders() {
  if (!offered) openReminders();
}

// Asked once ever, after the first thing they finish: that is when it is worth something.
export function offerAfterFirst() {
  if (store.prefs.get('reminderAsked') || !['off', 'install', 'signed_out'].includes(pushState())) return;
  store.prefs.set('reminderAsked', true);
  openReminders();
}

// Why a time set here won't ring, and the way to real reminders.
const SILENT = {
  off: 'This won’t ring yet. Turn on reminders.',
  signed_out: 'This won’t ring yet. Sign in, then turn on reminders.',
  install: 'This won’t ring in the browser. For real reminders, tap Share, then Add to Home Screen. Open Atlas there and sign in.',
  unsupported: 'This won’t ring here: this browser can’t get reminders. Use Atlas on your phone, from its Home Screen.',
  denied: 'This won’t ring: notifications are off for Atlas. Switch them on in your phone’s Settings, under Notifications.',
};
const silent = () => SILENT[pushState()] ?? '';             // '' when it will ring

// Shown under a task that has a time still to come. Never called a reminder when none can arrive.
export const reminderTime = (task) => (!(Date.parse(task.remind_at) > Date.now()) ? ''
  : silent() ? `Noted for ${sayTime(task.remind_at)}, won’t ring` : `Reminder: ${sayTime(task.remind_at)}`);
// What Atlas says when a time is set.
export const saidTime = (date) => (silent() ? `Noted for ${sayTime(date)}. It won’t ring yet.` : `Reminder ${sayTime(date)}.`);
// True when a time was set and this phone will get no message for it.
export const remindersMissing = (tasks) => Boolean(silent()) && tasks.some(reminderTime);

export { dueLine };

// ---------- Setting a time by hand ----------

let timing = null;              // the task the time sheet is about
let chosen = null;              // what else to do with the time that was picked

const TONIGHT = 20;
const two = (n) => String(n).padStart(2, '0');
const forPicker = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`;
const at = (days, hour) => { const date = new Date(); date.setDate(date.getDate() + days); date.setHours(hour, 0, 0, 0); return date; };
const QUICK = {
  hour: () => new Date(Math.ceil((Date.now() + 3_600_000) / 60_000) * 60_000),
  tonight: () => at(0, TONIGHT),
  tomorrow: () => at(1, 9),
};

export function openTimeSheet(task, heading = 'Remind me', then = null) {
  timing = task.id;
  chosen = then;
  $('time-heading').textContent = heading;
  const set = Date.parse(task.remind_at) > Date.now();
  $('time-task').textContent = task.title;
  $('time-silent').textContent = silent();
  $('time-silent').hidden = !silent();
  $('time-remove').hidden = !set;
  // "Tonight" goes once tonight is nearly here.
  document.querySelector('[data-when="tonight"]').hidden = QUICK.tonight() - Date.now() < 30 * 60_000;
  $('time-pick').value = forPicker(set ? new Date(task.remind_at) : QUICK.tomorrow());
  $('time-pick').min = forPicker(new Date());
  $('time-form').querySelector('.need')?.remove();
  openSheet('sheet-time');
}

function setTime(date) {
  const task = store.findTask(timing);
  closeSheet();
  if (!task) return;
  store.updateTask(task, { remind_at: date?.toISOString() ?? null });
  refresh();
  const line = date ? saidTime(date) : 'Reminder removed.';
  note('tasks-note', line);
  announce(line);
  chosen?.(date);
  document.querySelector(`#open-list li[data-task="${task.id}"] .task-open`)?.focus({ preventScroll: true });
  if (date) openReminders();       // says what is still missing, if the phone won't get it
}

export function renderReminders() {
  const state = pushState();
  $('reminders-card').hidden = state === 'none';
  $('remind-status').textContent = state === 'on' ? 'On. Say when, and I’ll message you.' : WHY[state] ?? '';
  $('remind-open').hidden = state !== 'off';
  $('remind-options').hidden = state !== 'on';
  const current = settings();
  if (!current) return;
  for (const radio of document.querySelectorAll('[name="morning"]')) radio.checked = radio.value === (current.morning ?? '');
  $('nudge').checked = current.nudge;
  $('timer-message').checked = current.timer !== false;
  $('monday-message').checked = current.monday !== false;
  $('names').checked = current.names;
}

async function update(changes) {
  try {
    await change(changes);
  } catch {
    note('settings-note', 'Couldn’t save that. Check your connection.');
  }
  refresh();
}

async function switchOn() {
  const button = $('reminders-yes');
  button.disabled = true;
  try {
    if (!await turnOn()) {
      $('reminders-text').textContent = WHY.denied;
      button.hidden = true;
      return;
    }
  } catch {
    $('reminders-text').textContent = 'That didn’t work. Check your connection and try again.';
    button.disabled = false;
    return;
  }
  refresh();
  // Then the morning message, which stays off unless they pick a time.
  if (settings().morning) closeSheet();
  else openSheet('sheet-morning');
}

export function setUpReminders() {
  $('reminders-yes').addEventListener('click', switchOn);
  $('reminders-signin').addEventListener('click', () => { closeSheet(); show('settings'); openAccount(); });
  $('reminders-no').addEventListener('click', closeSheet);
  for (const button of document.querySelectorAll('[data-morning]')) {
    button.addEventListener('click', () => { closeSheet(); update({ morning: button.dataset.morning }); });
  }
  $('morning-skip').addEventListener('click', closeSheet);
  $('remind-open').addEventListener('click', openReminders);
  for (const button of document.querySelectorAll('[data-when]')) button.addEventListener('click', () => setTime(QUICK[button.dataset.when]()));
  $('time-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const date = new Date($('time-pick').value);
    if (date > new Date()) setTime(date);
    else needWords($('time-pick'), 'Pick a time that’s still ahead.');
  });
  $('time-remove').addEventListener('click', () => setTime(null));
  for (const radio of document.querySelectorAll('[name="morning"]')) {
    radio.addEventListener('change', () => update({ morning: radio.value || null }));
  }
  for (const [id, name] of [['nudge', 'nudge'], ['names', 'names'], ['timer-message', 'timer'], ['monday-message', 'monday']]) {
    $(id).addEventListener('change', (event) => update({ [name]: event.target.checked }));
  }
  $('remind-off').addEventListener('click', async () => { await turnOff(); refresh(); });
}
