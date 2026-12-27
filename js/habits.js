// The streak and the daily reminder. Both are off unless switched on.

import * as store from './store.js';
import { dayKey, daysAgo } from './days.js';

// ---------- Streak ----------

// Shown after a session. A broken streak is never mentioned.
export function streakLine(now = new Date()) {
  if (!store.prefs.get('streak', false)) return '';
  const days = new Set(store.doneSessions().map((session) => dayKey(new Date(session.started_at))));
  let run = 0;
  while (days.has(dayKey(daysAgo(run, now)))) run++;
  if (run === 0) return '';
  if (run > 1) return `${run} days in a row.`;
  return days.size > 1 ? 'Starting again today is enough.' : 'Day 1.';
}

// ---------- Reminder ----------

// Due from the chosen time until a session is started that day, or the user hides it.
export function reminderDue(now = new Date()) {
  const time = store.prefs.get('reminder');
  if (!time) return false;
  const [hours, minutes] = time.split(':').map(Number);
  if (now.getHours() * 60 + now.getMinutes() < hours * 60 + minutes) return false;
  if (store.prefs.get('reminderHidden') === dayKey(now)) return false;
  return !store.startedOn(dayKey(now));
}

export const hideReminder = () => store.prefs.set('reminderHidden', dayKey(new Date()));

export const canNotify = /Android/.test(navigator.userAgent) && 'Notification' in window;

// Only works while the app is still open in the background. The reminder on the
// card is the one to rely on.
export function startReminders() {
  setInterval(async () => {
    if (!canNotify || Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
    const today = dayKey(new Date());
    if (!reminderDue() || store.prefs.get('notified') === today) return;
    store.prefs.set('notified', today);
    const registration = await navigator.serviceWorker?.ready;
    registration?.showNotification('Momentum', { body: 'One small step today?', tag: 'reminder', icon: 'icons/icon-192.png' });
  }, 60_000);
}
