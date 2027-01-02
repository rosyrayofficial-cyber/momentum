// Saving a new task with its steps, from whatever was typed or said, and answering a question
// about your own list on the phone, so it is never saved as a task.

import { rememberIcon } from './icons.js?v=50';
import * as store from './store.js?v=50';
import { shrink } from './steps.js?v=50';
import { aiState } from './ai.js?v=50';
import { fromStamp, nextTime, readTasks, sayTime } from './when.js?v=50';

// What to put on the list: the AI's tasks, or else the words split up on the phone. A time or a
// day the phone read itself fills in where there is one task and the AI gave none.
export function listed(answer, text) {
  const local = readTasks(text);
  const theirs = answer && !answer.failed ? answer.tasks : null;
  if (!theirs) return local;                    // an empty list is an answer: no task was named
  const one = theirs.length === 1 && local.length === 1 ? local[0] : null;
  return theirs.map((task) => {
    const repeat = task.repeat ?? one?.repeat ?? null;
    return { ...task, at: fromStamp(task.at) ?? turnAfter(task.at, repeat) ?? one?.at ?? null, due: task.due ?? one?.due ?? null, repeat };
  });
}

// A repeat whose time today has passed isn't dropped: it gets its next turn.
function turnAfter(stamp, every) {
  if (!every || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(stamp ?? '')) return null;
  const date = new Date(stamp);
  return date <= new Date() ? nextTime(date, every) : null;
}

// A deadline is the end of its day, in the phone's own time.
const endOfDay = (key) => new Date(`${key}T23:59:00`).toISOString();

const planOf = (steps) => steps.map((step) => ({ text: step.text, minutes: step.minutes, done: false, kept: true }));

export function details({ at, due, repeat }) {
  return {
    ...(at && { remind_at: at.toISOString() }),
    ...(due && { deadline: endOfDay(due) }),
    ...(repeat && { repeat_rule: repeat }),
  };
}

export const firstOf = ({ steps, step, minutes, title }) => (steps?.length
  ? { first_step: steps[0].text, size_estimate: steps[0].minutes, substeps: planOf(steps) }
  : step ? { first_step: step, size_estimate: minutes ?? null }
    : { first_step: shrink(title).step, size_estimate: shrink(title).minutes });

// Two weekly tasks with the same words on different days are different tasks.
export const weekdayOf = (value) => new Date(value).getDay();
const otherDay = (task, extra) => task.repeat_rule === 'weekly' && extra.repeat_rule === 'weekly'
  && weekdayOf(task.remind_at ?? task.deadline) !== weekdayOf(extra.remind_at ?? extra.deadline);

// The same words twice are one task. A new time or day replaces the old one.
export function keepTask(entry) {
  const title = entry.title.trim().slice(0, 120);
  const extra = details(entry);
  const same = [...store.openTasks(), ...store.parkedTasks()]
    .find((task) => task.title.toLowerCase() === title.toLowerCase() && !otherDay(task, extra));
  if (same) {
    rememberIcon(same.id, entry.icon);
    const before = { remind_at: same.remind_at ?? null, deadline: same.deadline ?? null, repeat_rule: same.repeat_rule ?? null };
    const changed = Object.entries(extra).some(([name, value]) => before[name] !== value);
    if (Object.keys(extra).length) store.updateTask(same, extra);
    return { task: same, again: true, at: entry.at ?? null, ...(changed && { before }) };
  }
  const task = store.addTask(title);
  rememberIcon(task.id, entry.icon);
  store.updateTask(task, { ...firstOf({ ...entry, title }), ...extra });
  return { task, again: false, at: entry.at ?? null, stamp: task.updated_at };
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

// A question to Atlas rather than something to do, such as "how do I get more users?". It is never
// saved as a task. Asking to be reminded is not one, however it is put.
export const ASKING = /^(?:(?:so|and|hey|ok|okay|atlas)[,\s]+)*(?:what|how|why|when|where|who|which|should|is|are|am|do|does|did|can i|could i|wat|hoe|waarom|wanneer|waar|wie|welke|moet ik|mag ik|kan ik)\b/i;
// These are questions with or without a question mark.
const ASKS_ANYWAY = /^(?:(?:so|and|hey|ok|okay|atlas)[,\s]+)*(?:how (?:do|can|should|would|might) (?:i|we)\b|what (?:should|could|would) (?:i|we)\b|(?:do you have )?any (?:ideas|tips|advice)\b|(?:can|could) you tell me\b|do you know (?:how|what|why|if)\b|hoe (?:kan|moet|zou) ik\b|heb je (?:tips|ideeën)\b)/i;
export const asking = (text) => {
  const words = String(text).trim();
  return (ASKS_ANYWAY.test(words) || (/\?$/.test(words) && ASKING.test(words))) && !/\b(?:remind|herinner)\b/i.test(words);
};

// Words that might be about the list itself ("delete the Sam one", "what did I finish?") are tried
// as a command first. Gives { line, keep } when it was one, and null when the words are a task.
const COMMAND = /^(?:please |can you )?(?:delete|remove|drop|scrap|move|push|shift|reschedule|mark|tick off|check off|cross off|verwijder|wis|verplaats|verzet|done with|finished with|klaar met|i(?:['’]m| am) (?:all )?(?:done|finished) with|i(?:['’]ve| have)? (?:just |already )?(?:finished|done|did|sent|paid|called|emailed)|what (?:did|have) i|wat heb ik)\b/i;
const SAID_DONE = /\b(?:is|are) (?:all )?(?:done|finished|sorted)[.\u0021]*$/i;
const SAID_ALL = /\b(?:everything|all|alles|allemaal|rest)\b/i;
const SAID_DUE = /\b(?:is|are) (?:now |actually )?(?:due\b|(?:for |on )?(?:today|tonight|tomorrow|(?:next )?(?:mon|tues|wednes|thurs|fri|satur|sun)day)[.\u0021]*$)|^(?:please |can you )?(?:make|set|change)\b.*\bdue\b/i;
export async function runCommand(text, listed, shown) {
  const said = String(text).trim();
  if (![COMMAND, SAID_DONE, SAID_ALL, SAID_DUE].some((pattern) => pattern.test(said))) return null;
  return import('./commands.js?v=50').then((module) => module.command(text, listed, shown), () => null);
}

// 'next', 'list' or null.
export const questionIn = (text) => (String(text).length > 80 ? null : QUESTIONS.find(([, pattern]) => pattern.test(String(text).trim()))?.[0] ?? null);

// What Atlas says to such a question, from the list on this phone.
export function answerFromList(ask) {
  const tasks = store.openTasks();
  const first = store.currentTask() ?? tasks[0];
  if (!first) return 'Nothing on your list yet. Tell me one thing.';
  const later = store.waitsForLater(first) && first.remind_at ? ` at ${sayTime(first.remind_at)}` : '';
  if (ask === 'list') {
    const names = tasks.slice(0, 3).map((task) => task.title).join(', ');
    return `${tasks.length} on your list: ${names}${tasks.length > 3 ? ' and more' : ''}.`;
  }
  return later ? `Nothing until then: ${first.title}${later}.` : `Do this first: ${first.title}.`;
}
