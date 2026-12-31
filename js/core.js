// The rules of the app, with no screen and no storage, so they can be tested on their own.

// ---------- Which task is the card ----------

const HALF_HOUR = 30 * 60_000;
const endOfDay = (now, days = 0) => {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 23, 59, 59).getTime();
};

// Its own time has come: from half an hour before until two hours after.
export const timeHasCome = (task, now = Date.now()) => {
  const at = Date.parse(task.remind_at);
  return at - now <= HALF_HOUR && now - at <= 2 * 3_600_000;
};

// A repeating task whose next turn is another day stays off Home until then, unless you pick it.
export const restsUntilDue = (task, now = Date.now()) => Boolean(task.repeat_rule) && !(task.priority > 0)
  && Math.max(Date.parse(task.remind_at) || 0, Date.parse(task.deadline) || 0) > endOfDay(now);

// Not yet: it has a time later than that, or it repeats and isn't due again until another day.
export const waitsForLater = (task, now = Date.now()) => Date.parse(task.remind_at) - now > HALF_HOUR
  || Boolean(task.repeat_rule && Date.parse(task.deadline) > endOfDay(now));

const deadlineOf = (task) => (task.deadline ? Date.parse(task.deadline) : Infinity);
const within = (task, now, days) => (deadlineOf(task) <= endOfDay(now, days) ? deadlineOf(task) : Infinity);
const halfDone = (task) => Boolean(task.substeps?.some((step) => step.done));

// In order: a time that has come; one you picked; nothing that waits for later; due today or
// tomorrow; half done; due within two weeks, soonest first; the oldest.
export function byNext(a, b) {
  const now = Date.now();
  return timeHasCome(b, now) - timeHasCome(a, now)
    || (b.priority ?? 0) - (a.priority ?? 0)
    || waitsForLater(a, now) - waitsForLater(b, now)
    || compare(within(a, now, 1), within(b, now, 1))
    || halfDone(b) - halfDone(a)
    || compare(within(a, now, 14), within(b, now, 14))
    || a.created_at.localeCompare(b.created_at)
    || a.id.localeCompare(b.id);
}
const compare = (a, b) => (a === b ? 0 : a < b ? -1 : 1);       // Infinity - Infinity is not a number

// "Do this one" raises a task above the others.
export const picked = (openTasks) => ({ status: 'open', priority: Math.max(0, ...openTasks.map((task) => task.priority ?? 0)) + 1 });

// ---------- Drafts ----------

// A draft with a subject line is an email: the phone's own email app can take it from here.
export function mailtoFor(draft) {
  const mail = /^(?:Subject|Onderwerp|Betreff|Objet|Asunto):[ \t]*(.*)\n+([\s\S]+)$/.exec(draft ?? '');
  return mail ? `mailto:?subject=${encodeURIComponent(mail[1])}&body=${encodeURIComponent(mail[2])}` : '';
}

// ---------- Undo ----------

// What to write back to put a record exactly as it was before some changes.
export const previousOf = (record, changes) =>
  Object.fromEntries(Object.keys(changes).map((name) => [name, record[name] ?? null]));

// ---------- The status line ----------

export function syncStatus({ signedIn, online, state, waiting, lastSynced }, now = Date.now()) {
  if (!signedIn) return 'Saved on this phone';
  if (!online || state === 'offline') return 'Offline. Saved on this phone; will sync later';
  if (waiting || state === 'error' || !lastSynced) return 'Saved on this phone';
  const minutes = Math.floor((now - lastSynced) / 60_000);
  return minutes < 1 ? 'Synced just now' : `Synced ${minutes} min ago`;
}
