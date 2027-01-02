// The step chain: when one tiny step is done, the next one is already waiting.
// Finished steps are kept on the task as ticked steps, so they sync like any other step.

import * as store from './store.js?v=50';
import { aiState, suggest } from './ai.js?v=50';
import { chainFor } from './steps.js?v=50';
import { previousOf } from './core.js?v=50';

const KEEP = 20;                 // finished steps kept on a task
const LONGEST_WAIT = 4000;

let ready = null;                // { key, answer } for the step after the one on screen

const finished = (task) => (task.substeps ?? []).filter((step) => step.done);
const keyOf = (task) => `${task.id}|${store.stepOf(task)}`;
const timed = (minutes) => (minutes ? { minutes } : {});
const ticked = () => ({ done: true, done_at: new Date().toISOString() });

// The next step the person has already written themselves, if there is one.
function planned(task) {
  if (task.frozen_step) return store.usualStep(task) === task.title ? null : store.usualStep(task);
  const current = store.openSubstep(task);
  return current ? task.substeps.find((step) => !step.done && step !== current)?.text ?? null : null;
}

// The last of the person's own steps is the end. Nothing is made up after it.
export function lastOfOwn(task) {
  const own = store.openSubstep(task);
  return Boolean(own) && !task.frozen_step && !planned(task) && (own.kept || !chainFor(task.title).includes(own.text));
}

// True when nothing is known to come after this step, so "is the task finished?" comes first.
// The AI can always think of one more thing to do, so it is asked only after the person says there is.
export function askFirst(task) {
  if (task.frozen_step || (store.openSubstep(task) && !lastOfOwn(task))) return false;
  if (lastOfOwn(task) || store.stepOf(task) === store.FINISH_STEP) return true;
  // No plan of its own: the stored steps for this kind of task are the road, asked about at its end.
  const chain = chainFor(task.title);
  const at = chain.indexOf(store.stepOf(task));
  return at < 0 || at === chain.length - 1;
}

// A task with no plan of its own, with stored steps still ahead of it.
function onRoad(task) {
  const chain = chainFor(task.title);
  const at = chain.indexOf(store.stepOf(task));
  return !store.openSubstep(task) && at >= 0 && at < chain.length - 1;
}

// Asks for the following step while this one is being done, so there's no wait.
export function prepare(task) {
  if (onRoad(task) || planned(task) || lastOfOwn(task) || store.stepOf(task) === store.FINISH_STEP || aiState() !== 'ready' || ready?.key === keyOf(task)) return;
  const done = [...finished(task).map((step) => step.text), store.stepOf(task)].slice(-10);
  ready = { key: keyOf(task), answer: suggest(task.title, '', done).then((data) => (data.step ? data : null)) };
}

// Without the AI, the stored chain for this kind of task takes over.
function stored(task) {
  const chain = chainFor(task.title);
  const used = new Set([...finished(task).map((step) => step.text), store.stepOf(task)]);
  const from = Math.max(chain.indexOf(store.stepOf(task)), 0) + 1;
  return chain.slice(from).find((step) => !used.has(step)) ?? null;
}

// Everything known about the road through a task: your own steps if it has them,
// otherwise the stored chain for this kind of task.
export function stepsOf(task) {
  const done = (task.substeps ?? []).filter((step) => step.done);
  const minutesOf = (step) => step.minutes ?? (step.text === task.first_step ? task.size_estimate : null) ?? 2;
  let open;
  const current = store.usualStep(task);
  if (store.openSubstep(task)) {
    open = task.substeps.filter((step) => !step.done);
  } else if (current === store.FINISH_STEP) {
    open = [{ text: current }];
  } else if (current === task.title && done.length) {
    open = [{ text: 'Whatever is left' }];                  // the title is not a step
  } else {
    const chain = chainFor(task.title);
    const used = new Set([...done.map((step) => step.text), current]);
    const rest = chain.slice(Math.max(chain.indexOf(current), 0) + 1).filter((step) => !used.has(step));
    open = [current, ...rest].map((text) => ({ text }));
  }
  const left = open.map((step) => ({ text: step.text, minutes: minutesOf(step) }));
  if (task.frozen_step && left.length) left[0].warmUp = task.frozen_step;      // a way into this step, not another one
  return { done: done.map((step) => ({ text: step.text, minutes: minutesOf(step) })), open: left };
}

// The same road, counted: how many steps are behind you, out of how many.
export function progressOf(task) {
  const { done, open } = stepsOf(task);
  return { done: done.length, total: done.length + open.length };
}

// "Step 2 of 7", when the whole chain is known.
export function position(task) {
  if (task.frozen_step) return '';
  if (store.openSubstep(task)) return task.substeps.length > 1 ? `Step ${finished(task).length + 1} of ${task.substeps.length}` : '';
  if (aiState() === 'ready') return '';
  const chain = chainFor(task.title);
  const at = chain.indexOf(store.stepOf(task));
  return at < 0 ? '' : `Step ${at + 1} of ${chain.length}`;
}

// Gives the step that follows, or { end: true } after the last one.
// Nothing is changed until the returned apply() is called.
export async function following(task) {
  if (lastOfOwn(task) || store.stepOf(task) === store.FINISH_STEP) return { end: true };
  const known = planned(task);
  let next = known ? { step: known } : null;
  if (!next) {
    prepare(task);
    if (ready?.key === keyOf(task)) {
      const late = new Promise((resolve) => setTimeout(resolve, LONGEST_WAIT, null));
      next = await Promise.race([ready.answer, late]);
    }
  }
  if (!next) {
    const step = stored(task);
    if (!step) return { end: true };
    next = { step };
  }

  // Ticks off the current step and puts the next one in its place. Returns how to undo it.
  const apply = () => {
    const current = store.openSubstep(task);
    let steps = task.substeps ?? [];
    let changes;
    if (task.frozen_step && known) {
      changes = { frozen_step: null };                   // a warm-up step; the real one is still to do
    } else if (current && !task.frozen_step) {
      steps = steps.map((step) => (step === current ? { ...step, ...ticked(), ...timed(step.minutes ?? task.size_estimate) } : step));
      changes = { substeps: steps };
      if (!known) Object.assign(changes, { first_step: next.step, size_estimate: next.minutes ?? null });
    } else {
      const done = [...steps.filter((step) => step.done), { text: store.stepOf(task), ...ticked(), ...timed(task.frozen_step ? 1 : task.size_estimate) }].slice(-KEEP);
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
  return { step: next.step, apply };
}

// The last step is done too: it is ticked, so the celebration and the log count it.
// Returns how to take the tick back.
export function tickLast(task) {
  const before = previousOf(task, { substeps: null });
  store.updateTask(task, { substeps: tickedOff(task) });
  return () => store.updateTask(task, before);
}

function tickedOff(task) {
  const current = store.openSubstep(task);
  const steps = task.substeps ?? [];
  return current
    ? steps.map((step) => (step === current ? { ...step, ...ticked() } : step))
    : [...steps, { text: store.stepOf(task), ...ticked() }].slice(-KEEP);
}

// "There's more to do" after the last step: tick it, and leave one open step to come back to.
export function addOneMore(task, text) {
  const before = previousOf(task, { substeps: null, frozen_step: null, first_step: null, size_estimate: null });
  store.updateTask(task, { substeps: tickedOff(task), frozen_step: null, first_step: text, size_estimate: null });
  return () => store.updateTask(task, before);
}
