// The step chain: when one tiny step is done, the next one is already waiting.
// Finished steps are kept on the task as ticked steps, so they sync like any other step.

import * as store from './store.js';
import { aiState, suggest } from './ai.js';
import { previousOf } from './core.js';

// Used when there is no AI: signed out, offline or over the daily limit.
const SPARE = ['Do the very next small bit.', 'Do one more tiny piece.', 'Do just the next thing.'];
const KEEP = 20;                 // finished steps kept on a task
const LONGEST_WAIT = 4000;

let ready = null;                // { key, answer } for the step after the one on screen

const finished = (task) => (task.substeps ?? []).filter((step) => step.done);
const keyOf = (task) => `${task.id}|${store.stepOf(task)}`;

// The next step the person has already written themselves, if there is one.
function planned(task) {
  if (task.frozen_step) return store.usualStep(task) === task.title ? null : store.usualStep(task);
  const current = store.openSubstep(task);
  return current ? task.substeps.find((step) => !step.done && step !== current)?.text ?? null : null;
}

// Asks for the following step while this one is being done, so there's no wait.
export function prepare(task) {
  if (planned(task) || aiState() !== 'ready' || ready?.key === keyOf(task)) return;
  const done = [...finished(task).map((step) => step.text), store.stepOf(task)].slice(-10);
  ready = { key: keyOf(task), answer: suggest(task.title, '', done).then((data) => (data.step ? data : null)) };
}

// Gives the step that follows. Nothing is changed until the returned apply() is called.
export async function following(task) {
  const known = planned(task);
  let next = known ? { step: known } : null;
  if (!next) {
    prepare(task);
    if (ready?.key === keyOf(task)) {
      const late = new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT, null));
      next = await Promise.race([ready.answer, late]);
    }
  }
  const spare = !next;
  next ??= { step: SPARE[finished(task).length % SPARE.length] };

  // Ticks off the current step and puts the next one in its place. Returns how to undo it.
  const apply = () => {
    const current = store.openSubstep(task);
    let steps = task.substeps ?? [];
    let changes;
    if (task.frozen_step && known) {
      changes = { frozen_step: null };                   // a warm-up step; the real one is still to do
    } else if (current && !task.frozen_step) {
      steps = steps.map((step) => (step === current ? { ...step, done: true } : step));
      changes = { substeps: steps };
      if (!known) Object.assign(changes, { first_step: next.step, size_estimate: next.minutes ?? null });
    } else {
      const done = [...steps.filter((step) => step.done), { text: store.stepOf(task), done: true }].slice(-KEEP);
      changes = {
        substeps: [...done, ...steps.filter((step) => !step.done)],
        frozen_step: null,
        first_step: next.step,
        size_estimate: next.minutes ?? null,
      };
    }
    const before = previousOf(task, changes);
    store.updateTask(task, changes);
    return () => store.updateTask(task, before);
  };
  return { step: next.step, spare, apply };
}
