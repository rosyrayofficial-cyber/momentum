// Saving a new task with its steps, from whatever was typed or said, and answering a question
// about your own list on the phone, so it is never saved as a task.

import * as store from './store.js?v=30';
import { shrink } from './steps.js?v=30';
import { aiState } from './ai.js?v=30';
import { fromStamp, readTasks, sayTime } from './when.js?v=30';

// What to put on the list: the AI's tasks, or else the words split up on the phone. A time or a
// day the phone read itself fills in where there is one task and the AI gave none.
export function listed(answer, text) {
  const local = readTasks(text);
  const theirs = answer && !answer.failed ? answer.tasks : null;
  if (!theirs) return local;                    // an empty list is an answer: no task was named
  const one = theirs.length === 1 && local.length === 1 ? local[0] : null;
  return theirs.map((task) => ({
    ...task,
    at: fromStamp(task.at) ?? one?.at ?? null,
    due: task.due ?? one?.due ?? null,
    repeat: task.repeat ?? one?.repeat ?? null,
  }));
}

// A deadline is the end of its day, in the phone's own time.
const endOfDay = (key) => new Date(`${key}T23:59:00`).toISOString();

const planOf = (steps) => steps.map((step) => ({ text: step.text, minutes: step.minutes, done: false, kept: true }));

function details({ at, due, repeat }) {
  return {
    ...(at && { remind_at: at.toISOString() }),
    ...(due && { deadline: endOfDay(due) }),
    ...(repeat && { repeat_rule: repeat }),
  };
}

const firstOf = ({ steps, step, minutes, title }) => (steps?.length
  ? { first_step: steps[0].text, size_estimate: steps[0].minutes, substeps: planOf(steps) }
  : step ? { first_step: step, size_estimate: minutes ?? null }
    : { first_step: shrink(title).step, size_estimate: shrink(title).minutes });

// The same words twice are one task. A new time or day replaces the old one.
export function keepTask(entry) {
  const title = entry.title.trim().slice(0, 120);
  const same = [...store.openTasks(), ...store.parkedTasks()].find((task) => task.title.toLowerCase() === title.toLowerCase());
  const extra = details(entry);
  if (same) {
    if (Object.keys(extra).length) store.updateTask(same, extra);
    return { task: same, again: true, at: entry.at ?? null };
  }
  const task = store.addTask(title);
  store.updateTask(task, { ...firstOf({ ...entry, title }), ...extra });
  return { task, again: false, at: entry.at ?? null, stamp: task.updated_at };
}

// The AI's answer came after the phone had already written the list: its plan replaces the phone's
// guess, for any task not touched since.
export function upgrade(added, answer) {
  const tasks = answer && !answer.failed ? listed(answer, '') : [];
  if (tasks.length !== added.length) return false;
  const running = store.runningSession()?.task_id;
  let changed = false;
  added.forEach(({ task, again, stamp }, i) => {
    if (again || task.id === running || task.updated_at !== stamp || task.status !== 'open' || !tasks[i].steps?.length) return;
    store.updateTask(task, { title: tasks[i].title.trim().slice(0, 120), ...firstOf(tasks[i]), ...details(tasks[i]) });
    changed = true;
  });
  return changed;
}

// What Atlas could not do just now, said after an answer. '' when all went well, or when there is
// no account and so no AI to miss.
export function missed(answer) {
  if (!answer?.failed && (aiState() !== 'ready' || navigator.onLine)) return '';
  if (answer?.limit) return ` Atlas is full for today${answer.limit === true ? '' : `, back ${sayTime(answer.limit)}`}.`;
  return ' Atlas is offline, so steps are simple.';
}

// ---------- Questions about your own list ----------

const QUESTIONS = [
  ['list', /^(?:(?:so|and|hey|ok|atlas)[,\s]+)*(?:what(?:'s| is|s)? (?:on )?(?:my )?(?:list|plate|tasks?|to-?dos?)\b|what do i have\b|show (?:me )?(?:my )?(?:list|tasks)\b|wat staat er\b|wat moet ik allemaal\b)/i],
  ['next', /^(?:(?:so|and|hey|ok|atlas)[,\s]+)*(?:what(?:'s| is)? (?:should|do|must|can) i (?:do|work on|start(?: with)?)\b|what(?:'s| is) (?:next|first)\b|what should i (?:do )?(?:first|next|now|today)\b|where (?:do|should) i start\b|what now\b|wat moet ik (?:nu |eerst |als eerste |vandaag )?doen\b|wat eerst\b|waar (?:moet|zal) ik (?:mee )?beginnen\b)/i],
];

// 'next', 'list' or null.
export const questionIn = (text) => (String(text).length > 80 ? null : QUESTIONS.find(([, pattern]) => pattern.test(String(text).trim()))?.[0] ?? null);

// What Atlas says to such a question, from the list on this phone.
export function answerFromList(ask) {
  const tasks = store.openTasks();
  const [first] = tasks;
  if (!first) return 'Nothing on your list yet. Tell me one thing.';
  const later = store.waitsForLater(first) && first.remind_at ? ` at ${sayTime(first.remind_at)}` : '';
  if (ask === 'list') {
    const names = tasks.slice(0, 3).map((task) => task.title).join(', ');
    return `${tasks.length} on your list: ${names}${tasks.length > 3 ? ' and more' : ''}.`;
  }
  return later ? `Nothing until then: ${first.title}${later}.` : `Do this first: ${first.title}.`;
}
