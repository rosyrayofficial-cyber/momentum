// A finished task: the whole screen says so, and one button moves on. It can be undone.

import { $, openSheet, refresh } from './ui.js?v=48';
import * as store from './store.js?v=48';
import { appDay, dayStart, durationText } from './days.js?v=48';
import { offerAfterFirst, play, pulse } from './lazy.js?v=48';
import { offerUndo } from './undo.js?v=48';

let also = [];              // more to take back if the finish on screen is undone
export const alsoUndo = (back) => also.push(back);

// Marks the task done at once, then celebrates. `then` runs when the celebration closes,
// and `undoAlso` takes back anything else that belonged to finishing it.
export function finishTask(task, { then = () => {}, undoAlso = () => {} } = {}) {
  const before = { status: task.status, frozen_step: task.frozen_step };
  store.keepDraft(task.id);
  store.updateTask(task, { status: 'done', frozen_step: null });
  const unrepeat = store.repeatTask(task);          // one that repeats comes back for next time
  refresh();                          // the screen underneath shows what's next
  // The one that closes the day gets a little more, once.
  const last = store.prefs.get('dayDone') !== appDay() && store.dayIsDone();
  if (last) store.prefs.set('dayDone', appDay());
  play(last ? 'day_complete' : 'goal_complete');
  pulse(last ? 'day' : 'task');
  $('celebrate').classList.toggle('day', last);
  $('celebrate-heading').textContent = last ? 'That’s your day.' : 'Done.';
  $('celebrate-day').hidden = !last;
  also = [];
  $('celebrate').querySelector('.after')?.remove();      // offered after the last one
  $('celebrate-goal').textContent = task.title;
  const minutes = store.minutesOn(task.id);
  const steps = store.stepsTicked(task);
  $('celebrate-time-box').hidden = !minutes;
  $('celebrate-time').textContent = minutes ? durationText(minutes) : '';
  $('celebrate-steps-box').hidden = !steps;
  $('celebrate-steps').textContent = steps || '';
  $('celebrate-today').textContent = store.finishedSince(dayStart()).length;
  $('celebrate-continue').textContent = store.currentTask() && !last ? 'Next one' : 'Back to Home';
  openSheet('celebrate', {
    focus: $('celebrate-heading'),
    onDismiss: () => {
      const more = also;
      then();
      offerUndo(`Done: ${task.title}`, 10, () => {
        more.forEach((back) => back());
        undoAlso();
        unrepeat();
        if (last) store.prefs.set('dayDone', null);
        store.updateTask(task, before);
        refresh();
      }, () => store.pruneChats());          // the task stays done, so its chat goes
      offerAfterFirst();
    },
  });
}
