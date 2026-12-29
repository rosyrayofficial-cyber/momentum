// Saving a new task with its first step, from whatever was typed or said.

import * as store from './store.js?v=29';
import { shrink } from './steps.js?v=29';
import { fromStamp, readTasks } from './when.js?v=29';

// What to put on the list: the AI's tasks, or else the words split up on the phone. A time the
// phone read itself fills in where there is one task and the AI gave none.
export function listed(answer, text) {
  const local = readTasks(text);
  const theirs = answer && !answer.failed ? answer.tasks : null;
  if (!theirs) return local;                    // an empty list is an answer: no task was named
  return theirs.map((task) => ({ ...task, at: fromStamp(task.at) ?? (theirs.length === 1 && local.length === 1 ? local[0].at : null) }));
}

// The same words twice are one task. A new time replaces the old one.
export function keepTask(title, step = null, minutes = null, at = null) {
  const same = [...store.openTasks(), ...store.parkedTasks()].find((task) => task.title.toLowerCase() === title.toLowerCase());
  const remind = at ? { remind_at: at.toISOString() } : {};
  if (same) {
    if (at) store.updateTask(same, remind);
    return { task: same, again: true, at };
  }
  const first = step ? { step, minutes } : shrink(title);
  const task = store.addTask(title);
  store.updateTask(task, { first_step: first.step, size_estimate: first.minutes, ...remind });
  return { task, again: false, at };
}
