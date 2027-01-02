// Changing the list by telling Atlas: "move the gym to 8", "delete the Sam one", "done with the
// invoice", "what did I finish this week?". All of it happens on the phone: the list is never sent
// anywhere.

import * as store from './store.js?v=46';
import { findTime, sayDue, sayTime } from './when.js?v=46';
import { dayStart } from './days.js?v=46';
import { monday, today } from './streak.js?v=46';
import { finishTask } from './celebration.js?v=46';
import { offerUndo } from './undo.js?v=46';

const THE = String.raw`(?:the\s+|my\s+|de\s+|het\s+|mijn\s+)?`;
// Only with "one", "task" or "from my list": "remove old photos" is something to do.
const REMOVE = new RegExp(String.raw`^(?:please\s+|can you\s+)?(?:delete|remove|drop|verwijder|wis)\s+${THE}(.+?)(?:\s+(?:one|task|taak)|\s+from (?:my |the )?list|\s+van (?:mijn |de )?lijst)[.\u0021?]*$`, 'i');
// "Delete the Sam email": without those words it is one only if exactly one task fits.
const DELETE = /^(?:please\s+|can you\s+)?(?:delete|remove|drop|scrap|verwijder)\s+(?:the|my|that|de|het|mijn)\s+(.+?)[.\u0021?]*$/i;
const MOVE = new RegExp(String.raw`^(?:please\s+|can you\s+)?(?:move|push|shift|reschedule|verplaats|verzet)\s+${THE}(.+?)(?:\s+(?:one|task|taak))?\s+(?:to|until|till|naar)\s+(.+?)[.\u0021?]*$`, 'i');
const DONE = new RegExp(String.raw`^(?:(?:i(?:['’]m| am)\s+(?:all\s+)?)?(?:done|finished) with|i(?:['’]ve| have)?\s+(?:just\s+|already\s+)?(?:finished|done|did|sent|paid|called|emailed)|klaar met)\s+${THE}(.+?)(?:\s+(?:one|task|taak))?[.\u0021]*$`, 'i');
const MARK = new RegExp(String.raw`^(?:please\s+|can you\s+)?(?:(?:tick|check|cross) off\s+${THE}(.+?)(?:\s+(?:one|task|taak))?|mark\s+${THE}(.+?)(?:\s+(?:one|task|taak))?\s+(?:as\s+)?(?:done|finished|complete[d]?))[.\u0021]*$`, 'i');
const IS_DONE = new RegExp(String.raw`^${THE}(.+?)(?:\s+(?:one|task|taak))?\s+(?:is|are)\s+(?:all\s+)?(?:done|finished|sorted)[.\u0021]*$`, 'i');
const EVERYTHING = /^(?:everything|it all|all(?: of (?:it|them))?|(?:all )?(?:of )?(?:my )?tasks|alles)$/i;
const FINISHED = /^(?:what (?:did|have) i (?:finish(?:ed)?|get done|got done|done|do(?:ne)?)|wat heb ik (?:af|gedaan|afgerond|afgemaakt))(?=[\s?.]|$)(.*)$/i;
const FILLER = /^(?:the|a|an|my|to|for|with|of|and|de|het|een|mijn|one|task)$/;
// "The email is due Friday", "make the report due tomorrow": one task's day.
const DUE_IS = new RegExp(String.raw`^(?:(?:oh|and|so|also|actually|ok(?:ay)?)[,\s]+)*${THE}(.+?)(?:\s+(?:one|task|taak))?\s+(?:is|are)\s+(?:now\s+|actually\s+)?(?:due\s+)?(?:for\s+|on\s+)?(.+?)[.\u0021]*$`, 'i');
const DUE_SET = new RegExp(String.raw`^(?:please\s+|can you\s+)?(?:make|set|change)\s+${THE}(.+?)(?:\s+(?:one|task|taak))?\s+(?:to be\s+)?due\s+(?:on\s+|for\s+)?(.+?)[.\u0021?]*$`, 'i');
const PLACE = /^(?:the\s+|that\s+)?(first|second|third|fourth|fifth|last)(?:\s+(?:one|task|thing))?$/i;
const PLACES = ['first', 'second', 'third', 'fourth', 'fifth'];

const wordsOf = (text) => text.toLowerCase().replace(/['’]s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter((word) => word && !FILLER.test(word));

const DAY_WORDS = ['sunday|zondag', 'monday|maandag', 'tuesday|dinsdag', 'wednesday|woensdag', 'thursday|donderdag', 'friday|vrijdag', 'saturday|zaterdag'];
const dayIn = (word) => DAY_WORDS.findIndex((names) => names.split('|').includes(word));
const dayOfTask = (task) => task.remind_at ?? task.deadline;
const soonest = (task) => Date.parse(dayOfTask(task)) || Infinity;

let onScreen = [];               // the ids of the tasks in front of them, in order

// "The second one": by its place in what is on screen, or else on the list.
function byPlace(said) {
  const word = PLACE.exec(said.trim())?.[1].toLowerCase();
  if (!word) return null;
  const list = (onScreen.length ? onScreen.map((id) => store.findTask(id)) : store.openTasks()).filter((task) => task?.status === 'open');
  const task = word === 'last' ? list.at(-1) : list[PLACES.indexOf(word)];
  return task ? [task] : [];
}

// The open tasks whose names hold every word that was said. A day that was said ("the Monday gym")
// picks among tasks with the same name.
function matching(said) {
  const placed = byPlace(said);
  if (placed) return placed;
  const words = wordsOf(said);
  if (!words.length) return [];
  const all = [...store.openTasks(), ...store.parkedTasks()];
  const exact = all.filter((task) => task.title.toLowerCase() === said.toLowerCase());
  if (exact.length) return exact;
  const holds = (task, wanted) => {
    const theirs = wordsOf(task.title);
    return wanted.every((word) => theirs.some((other) => other === word || (word.length > 3 && other.startsWith(word))));
  };
  const found = all.filter((task) => holds(task, words));
  if (found.length) return found;
  const days = words.map(dayIn).filter((day) => day >= 0);
  const rest = words.filter((word) => dayIn(word) < 0);
  return days.length && rest.length
    ? all.filter((task) => holds(task, rest) && dayOfTask(task) && days.includes(new Date(dayOfTask(task)).getDay())) : [];
}

// Several with one name, such as Monday's and Friday's gym: ticking off means the one that is next.
const nextOfSame = (found) => (found.length > 1 && new Set(found.map((task) => task.title.toLowerCase())).size === 1
  ? [[...found].sort((a, b) => soonest(a) - soonest(b))[0]] : found);

function which(found) {
  const same = new Set(found.map((task) => task.title.toLowerCase())).size < found.length;
  const name = (task) => (same && dayOfTask(task) ? `${task.title} (${new Date(dayOfTask(task)).toLocaleDateString('en-GB', { weekday: 'long' })})` : task.title);
  return `Which one: ${found.slice(0, 3).map(name).join(' or ')}?`;
}

// Days that are said as a span: the Saturday, the Friday, and next week's Monday.
const SPANS = [[/^(?:the |this )?weekend$/i, 'saturday'], [/^(?:the )?end of (?:the |this )?week$/i, 'friday']];
const NEXT_WEEK = /^(?:next week|volgende week)$/i;

// The time or day after "to": { at } with a clock time, { day } without one, or null.
function moment(tail) {
  let said = tail.replace(/^at\s+/i, '');
  if (NEXT_WEEK.test(said)) {                               // the Monday after this one, even on a Monday
    const day = new Date();
    day.setDate(day.getDate() + ((8 - day.getDay()) % 7 || 7));
    return { day };
  }
  said = SPANS.find(([pattern]) => pattern.test(said))?.[1] ?? said;
  const { at, text } = findTime(`remind me ${/^\d/.test(said) ? 'at ' : ''}${said}`);
  if (!at || wordsOf(text.replace(/\b(?:at|on|om|op)\b/gi, '')).length) return null;
  const clock = /\d|noon|morning|afternoon|evening|tonight|ochtend|middag|avond/i.test(said);
  return clock ? { at } : { day: at };
}

// What changes to put a task on that day or time.
function moved(task, when) {
  let changes;
  if (when.at) changes = { remind_at: when.at.toISOString() };
  else {
    const day = new Date(when.day);
    if (task.remind_at) {                                    // the same time of day, on the new day
      const old = new Date(task.remind_at);
      day.setHours(old.getHours(), old.getMinutes(), 0, 0);
      changes = { remind_at: day.toISOString() };
    } else {
      day.setHours(23, 59, 0, 0);
      changes = { deadline: day.toISOString() };
    }
  }
  return changes;
}

const placeOf = (task) => ({ remind_at: task.remind_at ?? null, deadline: task.deadline ?? null });

function move(task, when) {
  const before = placeOf(task);
  const changes = moved(task, when);
  store.updateTask(task, changes);
  offerUndo(`Moved: ${task.title}`, 10, () => store.updateTask(task, before));
  const line = changes.remind_at ? `Moved ${task.title} to ${sayTime(changes.remind_at)}.` : `${task.title}: ${sayDue(changes.deadline).replace(/^D/, 'd')}.`;
  return { line, changed: [task.id] };
}

// "Move everything to Monday". What repeats keeps its own days.
function moveAll(when) {
  const tasks = store.openTasks().filter((task) => !task.repeat_rule);
  if (!tasks.length) return { line: 'Nothing on your list to move.' };
  const before = tasks.map(placeOf);
  for (const task of tasks) store.updateTask(task, moved(task, when));
  offerUndo(`Moved ${tasks.length}.`, 10, () => tasks.forEach((task, index) => store.updateTask(task, before[index])));
  const day = (when.at ?? when.day).toLocaleDateString('en-GB', { weekday: 'long' });
  return { line: `Moved ${tasks.length} to ${day}.`, changed: tasks.map((task) => task.id) };
}

function drop(task) {
  const undo = store.deleteTask(task);
  offerUndo('Deleted.', 10, undo, () => store.purge(task.id));
  return { line: `Deleted ${task.title}.` };
}

function finishedList(tail) {
  const start = /yesterday|gisteren/i.test(tail) ? dayStart() - 86_400_000
    : /week/i.test(tail) ? monday(today()).setHours(3, 0, 0, 0) : dayStart();
  const end = /yesterday|gisteren/i.test(tail) ? dayStart() : Infinity;
  const done = store.finishedSince(start).filter((task) => Date.parse(task.field_times.status) < end);
  const when = /yesterday|gisteren/i.test(tail) ? 'yesterday' : /week/i.test(tail) ? 'this week' : 'today';
  if (!done.length) {
    const next = store.currentTask();
    return `Nothing ticked off ${when} yet.${next ? ` Start with ${next.title}.` : ''}`;
  }
  const names = done.slice(-4).reverse().map((task) => task.title).join(', ');
  return `${done.length} finished ${when}: ${names}${done.length > 4 ? ' and more' : ''}.`;
}

// "Everything is due today", "alles moet vandaag af, behalve de eerste": one day for the whole
// list. It counts only when every word belongs to such a sentence, so a task that merely has "all"
// and a day in it stays a task.
const ALL = /^(?:everything|all|alles|allemaal|rest)$/;
const SMALL_TALK = new RegExp(`^(?:${['oh|yeah|yes|no|so|and|but|also|too|um|uh|please|actually|okay|ok|you know|i mean|can you|just|not',
  'everything|all|of|them|these|those|it|is|are|its|theyre|they|that|thats|the|my|rest|tasks?|things|due|deadline|has|have|had|to|be|done|finished|need|needs|should|must|make|set|put|for|on|by|than|other',
  'except|apart|from|first|one|you|know|i|mean|can',
  'alles|allemaal|ze|zijn|moet|moeten|is|voor|ook|af|klaar|de|het|dingen|taken|mijn|zet|maak|maar|niet|alleen|behalve|eerste|op|ja|nee|dus|en|even|graag|kun|je'].join('|')})$`);
const SAID_DAY = { today: 0, tonight: 0, vandaag: 0, vanavond: 0, tomorrow: 1, morgen: 1 };

function dueForAll(text) {
  const words = text.toLowerCase().replace(/['’]/g, '').match(/\p{L}+/gu) ?? [];
  if (!words.some((word) => ALL.test(word))) return null;
  const days = words.filter((word) => word in SAID_DAY || dayIn(word) >= 0);
  if (days.length !== 1 || !words.every((word) => word === days[0] || SMALL_TALK.test(word))) return null;
  const day = new Date();
  day.setDate(day.getDate() + (SAID_DAY[days[0]] ?? (dayIn(days[0]) - day.getDay() + 7) % 7));
  return {
    day,
    butFirst: /\b(?:except|apart from|behalve)\b.*\b(?:first|eerste)\b/i.test(text) && !/\b(?:not|niet)\W+(?:except|behalve)\b/i.test(text),
    dutch: /\b(?:alles|allemaal|vandaag|morgen|moet|zijn|voor)\b/i.test(text),
  };
}

// `listed` are the ids of the tasks just said, when there are any: "everything" means those.
function setDue({ day, butFirst, dutch }, listed) {
  const open = store.openTasks().filter((task) => !task.repeat_rule);
  const meant = listed?.length ? listed.map((id) => open.find((task) => task.id === id)).filter(Boolean) : open;
  const tasks = butFirst ? meant.slice(1) : meant;
  if (!tasks.length) return { line: dutch ? 'Er staat niets om te verplaatsen.' : 'Nothing on your list to move.' };
  const before = tasks.map(placeOf);
  for (const task of tasks) store.updateTask(task, moved(task, { day }));
  offerUndo(`Moved ${tasks.length}.`, 10, () => tasks.forEach((task, index) => store.updateTask(task, before[index])));
  const name = day.toLocaleDateString(dutch ? 'nl-NL' : 'en-GB', { weekday: 'long' });
  const ahead = Math.round((new Date(day).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86_400_000);
  const line = dutch ? `${tasks.length} op ${['vandaag', 'morgen'][ahead] ?? name} gezet.`
    : `${tasks.length} ${tasks.length === 1 ? 'is' : 'are'} now due ${['today', 'tomorrow'][ahead] ?? name}.`;
  return { line, changed: tasks.map((task) => task.id) };
}

// Does what was asked and gives the line to say (and the ids of what changed), or null when this
// was no command but a task. `listed` were just said; `shown` are in front of them on screen.
export function command(input, listed, shown = listed) {
  const text = input.trim().replace(/\b(everything|all|alles)['’]s\b/gi, '$1 is');
  onScreen = shown ?? [];
  const all = dueForAll(text);
  if (all) return setDue(all, listed);
  const finished = FINISHED.exec(text);
  if (finished) return { line: finishedList(finished[1]) };
  const remove = REMOVE.exec(text);
  if (remove) {
    const found = matching(remove[1]);
    if (found.length !== 1) return { line: found.length ? which(found) : 'I don’t see that on your list.', keep: true };
    return drop(found[0]);
  }
  const unsaid = DELETE.exec(text);
  if (unsaid && !matching(text).length) {                    // a task called just that stays a task
    const found = matching(unsaid[1]);
    if (found.length > 1) return { line: which(found), keep: true };
    return found.length ? drop(found[0]) : null;
  }
  const shift = MOVE.exec(text);
  if (shift) {
    if (EVERYTHING.test(shift[1])) {
      const when = moment(shift[2]);
      return when ? moveAll(when) : null;
    }
    const found = nextOfSame(matching(shift[1]));
    const when = found.length && moment(shift[2]);
    if (!when) return null;                                  // "move the couch to the garage"
    if (found.length > 1) return { line: which(found), keep: true };
    return move(found[0], when);
  }
  const done = DONE.exec(text) ?? MARK.exec(text) ?? IS_DONE.exec(text);
  if (done) {
    const found = nextOfSame(matching(done[1] ?? done[2]));
    if (!found.length) return null;
    if (found.length > 1) return { line: which(found), keep: true };
    finishTask(found[0]);
    return { line: `Done: ${found[0].title}.`, finished: true };
  }
  // Only for a task already on the list: "the report is due Friday" about a new one adds it.
  const due = DUE_SET.exec(text) ?? DUE_IS.exec(text);
  if (due) {
    const found = nextOfSame(matching(due[1]));
    const when = found.length && moment(due[2]);
    if (!when) return null;
    if (found.length > 1) return { line: which(found), keep: true };
    return move(found[0], when);
  }
  return null;
}
