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

// "Do this one" and "Resume" raise a task above the others. "Not this one" lowers it.
const priorities = (tasks) => tasks.map((task) => task.priority ?? 0);
export const picked = (openTasks) => ({ status: 'open', priority: Math.max(0, ...priorities(openTasks)) + 1 });
export const skipped = (openTasks) => ({ priority: Math.min(0, ...priorities(openTasks)) - 1 });

// ---------- Undo ----------

// What to write back to put a record exactly as it was before some changes.
export const previousOf = (record, changes) =>
  Object.fromEntries(Object.keys(changes).map((name) => [name, record[name] ?? null]));

// ---------- Checking a step ----------

export const MAX_WORDS = 8;
const VAGUE = /^(work on|prepare|think about|look into|deal with|handle)\b/i;

// Gives { error } (not saved), { step, warning } (saved only if the user insists) or { step }.
export function checkStep(text) {
  const step = text.trim().replace(/\s+/g, ' ');
  if (!step) return { error: 'Write a step first.' };
  if (step.split(' ').length > MAX_WORDS) return { error: 'Keep it to eight words or fewer.' };
  const vague = step.match(VAGUE);
  if (!vague) return { step };
  return { step, warning: `“${vague[1]}” is hard to start. What would your hands do first?` };
}

// ---------- The line after a session ----------

const RESULT = {
  finished: [' and finished the task.', ' You finished the task.'],
  progressed: [' and made some progress.', ' You made some progress.'],
  stuck: [' and then got stuck.', ' You got stuck.'],
  interrupted: [' and were interrupted.', ' You were interrupted.'],
};

// Fixed wording only, never AI. minutes is null when nobody knows how long it really was.
export function feedbackLine(minutes, outcome) {
  const [after, alone] = RESULT[outcome] ?? ['.', ''];
  if (minutes === null) return `The timer ran out.${alone}`;
  const whole = Math.round(minutes);
  // A few seconds is still a start. Don't count them out loud.
  if (whole < 1) return `You started${after}`;
  return `You worked for ${whole === 1 ? '1 minute' : `${whole} minutes`}${after}`;
}

// ---------- The status line ----------

export function syncStatus({ signedIn, online, state, waiting, lastSynced }, now = Date.now()) {
  if (!signedIn) return 'Saved on this phone';
  if (!online || state === 'offline') return 'Offline. Saved on this phone; will sync later';
  if (waiting || state === 'error' || !lastSynced) return 'Saved on this phone';
  const minutes = Math.floor((now - lastSynced) / 60_000);
  return minutes < 1 ? 'Synced just now' : `Synced ${minutes} min ago`;
}

// ---------- The if-then plan ----------

const OPENING = { time: 'At', after: 'After', place: 'In' };

// One line, such as "After breakfast". Words the user already typed aren't repeated.
export function planLine(kind, text) {
  const words = text.trim().replace(/\s+/g, ' ');
  if (!words) return null;
  if (/^(at|after|in|on|when)\b/i.test(words)) return words[0].toUpperCase() + words.slice(1);
  // "At" reads wrong before words that aren't a time, such as "tomorrow".
  if (kind === 'time' && !/^(\d|half|quarter|noon|midnight)/i.test(words)) return words[0].toUpperCase() + words.slice(1);
  return `${OPENING[kind]} ${words}`;
}
