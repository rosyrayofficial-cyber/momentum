// A plan from the AI that arrives after the phone has already written the list.

import * as store from './store.js?v=44';
import { ASKING, asking, details, firstOf, keepTask, listed, weekdayOf } from './capture.js?v=44';

// Words that don't tell one task from another.
const SMALL_WORDS = /^(?:the|a|an|my|to|for|with|of|and|on|at|in|it|is|i|need|have|must|de|het|een|mijn|om|voor|en|op|ik|moet)$/;
const wordsOf = (title) => [...new Set(title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word && !SMALL_WORDS.test(word)))];
const alike = (a, b) => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a)));
const shared = (mine, theirs) => mine.filter((word) => theirs.some((other) => alike(word, other))).length;

// Which of the AI's tasks is which of the phone's. By their words, never by their place in the list:
// the AI puts them in its own order. Gives a Map from the phone's index to the AI's.
function pairUp(entries, plans) {
  const mine = entries.map(({ task }) => wordsOf(task.title));
  const theirs = plans.map((plan) => wordsOf(plan.title));
  const sameDay = ({ task }, plan) => Boolean(plan.repeat && task.repeat_rule && plan.due)
    && weekdayOf(task.remind_at ?? task.deadline) === weekdayOf(`${plan.due}T12:00`);
  const found = [];
  entries.forEach((entry, i) => plans.forEach((plan, j) => {
    const count = shared(mine[i], theirs[j]);
    const score = count / Math.max(1, Math.min(mine[i].length, theirs[j].length));
    if (score >= 0.5) found.push([score + count / 100 + (sameDay(entry, plan) ? 0.001 : 0), i, j]);
  }));
  const pairs = new Map();
  const taken = new Set();
  for (const [, i, j] of found.sort((a, b) => b[0] - a[0])) {
    if (pairs.has(i) || taken.has(j)) continue;
    pairs.set(i, j);
    taken.add(j);
  }
  // One left on each side of two equal lists: the same thing in other words.
  if (entries.length === plans.length && pairs.size === plans.length - 1) {
    pairs.set(entries.findIndex((_, i) => !pairs.has(i)), plans.findIndex((_, j) => !taken.has(j)));
  }
  return pairs;
}

const remove = (task) => { store.deleteTask(task); store.purge(task.id); };

// The AI's answer came after the phone had already written the list. Its plan goes onto the tasks
// it matches, unless they were touched since. A time or day already on a task stays. A task is only
// taken away when its words live on in another one, or when the words were a question after all.
// Gives the entries now on the list, or null when nothing changed.
export function upgrade(added, answer, text = '') {
  if (!answer || answer.failed) return null;
  const running = store.runningSession()?.task_id;
  const untouched = ({ task, again, stamp }) => !again && task.id !== running && task.updated_at === stamp && task.status === 'open';
  const plans = answer.tasks?.length ? listed(answer, '').filter((plan) => plan.title?.trim()) : [];
  if (!plans.length) {
    if (!(answer.ask || (answer.reply && (asking(text) || ASKING.test(text.trim())))) || !added.every(untouched)) return null;
    for (const { task } of added) remove(task);
    return [];
  }

  const pairs = pairUp(added, plans);
  let changed = false;
  for (const [i, j] of pairs) {
    const entry = added[i];
    const plan = plans[j];
    if (!untouched(entry) || !plan.steps?.length) continue;
    const extra = details(plan);
    for (const key of Object.keys(extra)) if (entry.task[key]) delete extra[key];
    store.updateTask(entry.task, { title: plan.title.trim().slice(0, 120), ...firstOf(plan), ...extra });
    entry.stamp = entry.task.updated_at;
    changed = true;
  }

  // A piece the phone cut off a task the AI kept whole, with no time of its own.
  const kept = added.filter((entry, i) => {
    const { task } = entry;
    if (pairs.has(i) || !untouched(entry) || task.remind_at || task.deadline || task.repeat_rule) return true;
    const words = wordsOf(task.title);
    if (!added.some((other, k) => pairs.has(k) && shared(words, wordsOf(other.task.title)) === words.length)) return true;
    remove(task);
    changed = true;
    return false;
  });

  // Things the phone missed. Only when all of the phone's are accounted for, or one could be added twice.
  const used = new Set(pairs.values());
  if (kept.every((entry) => pairs.has(added.indexOf(entry)))) {
    plans.forEach((plan, j) => {
      if (used.has(j)) return;
      kept.push(keepTask(plan));
      changed = true;
    });
  }
  return changed ? kept : null;
}
