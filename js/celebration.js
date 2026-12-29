// A finished task: the whole screen says so, and one button moves on. It can be undone.

import { $, openSheet, refresh } from './ui.js?v=28';
import * as store from './store.js?v=28';
import { durationText, startOfDay } from './week.js?v=28';
import { play } from './sound.js?v=28';
import { offerUndo } from './undo.js?v=28';

// Marks the task done at once, then celebrates. `then` runs when the celebration closes,
// and `undoAlso` takes back anything else that belonged to finishing it.
export function finishTask(task, { then = () => {}, undoAlso = () => {} } = {}) {
  const before = { status: task.status, frozen_step: task.frozen_step };
  store.updateTask(task, { status: 'done', frozen_step: null });
  refresh();                          // the screen underneath shows what's next
  play('goal_complete');
  $('celebrate-goal').textContent = task.title;
  const minutes = store.minutesOn(task.id);
  const steps = store.stepsTicked(task);
  $('celebrate-time-box').hidden = !minutes;
  $('celebrate-time').textContent = minutes ? durationText(minutes) : '';
  $('celebrate-steps-box').hidden = !steps;
  $('celebrate-steps').textContent = steps || '';
  $('celebrate-today').textContent = store.finishedSince(startOfDay()).length;
  $('celebrate-continue').textContent = store.currentTask() ? 'Show my next task' : 'Back to Home';
  openSheet('celebrate', {
    focus: $('celebrate-heading'),
    onDismiss: () => {
      then();
      offerUndo('Done.', 10, () => {
        undoAlso();
        store.updateTask(task, before);
        refresh();
      }, () => store.pruneChats());          // the task stays done, so its chat goes
    },
  });
}
