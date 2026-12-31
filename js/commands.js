// Changing the list by telling Atlas: "move the gym to 8", "delete the Sam one", "done with the
// invoice", "what did I finish this week?". All of it happens on the phone: the list is never sent
// anywhere.

import * as store from './store.js?v=34';
import { findTime, sayDue, sayTime } from './when.js?v=34';
import { dayStart } from './days.js?v=34';
import { monday, today } from './streak.js?v=34';
import { finishTask } from './celebration.js?v=34';
import { offerUndo } from './undo.js?v=34';

const THE = String.raw`(?:the\s+|my\s+|de\s+|het\s+|mijn\s+)?`;
// Only with "one", "task" or "from my list": "remove old photos" is something to do.
const REMOVE = new RegExp(String.raw`^(?:please\s+|can you\s+)?(?:delete|remove|drop|verwijder|wis)\s+${THE}(.+?)(?:\s+(?:one|task|taak)|\s+from (?:my |the )?list|\s+van (?:mijn |de )?lijst)[.\u0021?]*$`, 'i');
const MOVE = new RegExp(String.raw`^(?:please\s+|can you\s+)?(?:move|push|shift|reschedule|verplaats|verzet)\s+${THE}(.+?)(?:\s+(?:one|task|taak))?\s+(?:to|until|till|naar)\s+(.+?)[.\u0021?]*$`, 'i');
const DONE = new RegExp(String.raw`^(?:i(?:['’]ve| have)?\s+(?:just\s+)?(?:finished|done)|done with|finished with|klaar met)\s+${THE}(.+?)(?:\s+(?:one|task|taak))?[.\u0021]*$`, 'i');
const FINISHED = /^(?:what (?:did|have) i (?:finish(?:ed)?|get done|got done|done|do(?:ne)?)|wat heb ik (?:af|gedaan|afgerond|afgemaakt))(?=[\s?.]|$)(.*)$/i;
const FILLER = /^(?:the|a|an|my|to|for|with|of|and|de|het|een|mijn|one|task)$/;

const wordsOf = (text) => text.toLowerCase().replace(/['’]s\b/g, '').split(/[^\p{L}\p{N}]+/u).filter((word) => word && !FILLER.test(word));

// The open tasks whose names hold every word that was said.
function matching(said) {
  const wanted = wordsOf(said);
  if (!wanted.length) return [];
  const all = [...store.openTasks(), ...store.parkedTasks()];
  const exact = all.filter((task) => task.title.toLowerCase() === said.toLowerCase());
  return exact.length ? exact : all.filter((task) => {
    const theirs = wordsOf(task.title);
    return wanted.every((word) => theirs.some((other) => other === word || (word.length > 3 && other.startsWith(word))));
  });
}

const which = (found) => `Which one: ${found.slice(0, 3).map((task) => task.title).join(' or ')}?`;

// The time or day after "to": { at } with a clock time, { day } without one, or null.
function moment(tail) {
  const said = tail.replace(/^at\s+/i, '');
  const { at, text } = findTime(`remind me ${/^\d/.test(said) ? 'at ' : ''}${said}`);
  if (!at || wordsOf(text.replace(/\b(?:at|on|om|op)\b/gi, '')).length) return null;
  const clock = /\d|noon|morning|afternoon|evening|tonight|ochtend|middag|avond/i.test(said);
  return clock ? { at } : { day: at };
}

function move(task, when) {
  const before = { remind_at: task.remind_at ?? null, deadline: task.deadline ?? null };
  let changes;
  let line;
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
  store.updateTask(task, changes);
  if (changes.remind_at) line = `Moved ${task.title} to ${sayTime(changes.remind_at)}.`;
  else line = `${task.title}: ${sayDue(changes.deadline).toLowerCase()}.`;
  offerUndo(`Moved: ${task.title}`, 10, () => store.updateTask(task, before));
  return line;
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

// Does what was asked and gives the line to say, or null when this was no command but a task.
export function command(input) {
  const text = input.trim();
  const finished = FINISHED.exec(text);
  if (finished) return { line: finishedList(finished[1]) };
  const remove = REMOVE.exec(text);
  if (remove) {
    const found = matching(remove[1]);
    if (found.length !== 1) return { line: found.length ? which(found) : 'I don’t see that on your list.', keep: true };
    const [task] = found;
    const undo = store.deleteTask(task);
    offerUndo('Deleted.', 10, undo, () => store.purge(task.id));
    return { line: `Deleted ${task.title}.` };
  }
  const moved = MOVE.exec(text);
  if (moved) {
    const found = matching(moved[1]);
    const when = found.length && moment(moved[2]);
    if (!when) return null;                                  // "move the couch to the garage"
    if (found.length > 1) return { line: which(found), keep: true };
    return { line: move(found[0], when) };
  }
  const done = DONE.exec(text);
  if (done) {
    const found = matching(done[1]);
    if (!found.length) return null;
    if (found.length > 1) return { line: which(found), keep: true };
    finishTask(found[0]);
    return { line: `Done: ${found[0].title}.` };
  }
  return null;
}
