// The rules of the app, with no screen and no storage, so they can be tested on their own.

// ---------- Which task is the card ----------

// Priority first (higher wins), then deadline (soonest), then age (oldest).
export function byNext(a, b) {
  return (b.priority ?? 0) - (a.priority ?? 0)
    || deadlineOf(a) - deadlineOf(b)
    || a.created_at.localeCompare(b.created_at)
    || a.id.localeCompare(b.id);
}
const deadlineOf = (task) => (task.deadline ? Date.parse(task.deadline) : Infinity);

// "Do this one" raises a task above the others.
export const picked = (openTasks) => ({ status: 'open', priority: Math.max(0, ...openTasks.map((task) => task.priority ?? 0)) + 1 });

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
