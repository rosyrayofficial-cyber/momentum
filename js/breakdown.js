// One task, broken into small steps: what's done, what's next, and one button to begin.

import { $, defineScreen, el, screenName, show } from './ui.js';
import * as store from './store.js';
import { chainFor } from './steps.js';
import { aiState, plan } from './ai.js';
import { startFocus } from './focus.js';

let taskId = null;
let waitingFor = null;          // the task whose steps the AI is writing
const asked = new Set();

export function openSteps(task) {
  taskId = task.id;
  show('steps');
  askForPlan(task);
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

// Signed in, the AI writes the rest of the steps once. They're kept on the task, so they sync.
function askForPlan(task) {
  if (aiState() !== 'ready' || task.substeps?.length || task.frozen_step || asked.has(task.id)) return;
  if (!store.prefs.get('substeps', true)) return;
  const first = task.first_step ?? task.title;
  asked.add(task.id);
  waitingFor = task.id;
  render();
  plan(task.title, task.notes, first).then((steps) => {
    if (waitingFor === task.id) waitingFor = null;
    const fresh = store.findTask(task.id);
    if (steps && fresh && !fresh.substeps?.length && (fresh.first_step ?? fresh.title) === first) {
      store.updateTask(fresh, {
        substeps: [
          { text: first, done: false, minutes: fresh.size_estimate ?? 2 },
          ...steps.map((step) => ({ text: step.step, done: false, minutes: step.minutes })),
        ],
      });
    }
    if (screenName() === 'steps') render();
  });
}

const levelOf = (count) => (count <= 4 ? 'Easy' : count <= 7 ? 'Medium' : 'Longer');

function render() {
  const task = store.findTask(taskId);
  if (!task || task.status === 'done') { show('now'); return; }
  const { done, open } = stepsOf(task);
  const total = done.length + open.length;
  const writing = waitingFor === task.id;

  $('steps-title').textContent = task.title;
  $('steps-count').textContent = total === 1 ? '1 step' : `${total} steps`;
  $('steps-time').textContent = `About ${open.reduce((sum, step) => sum + step.minutes, 0)} min`;
  $('steps-level').textContent = levelOf(total);
  $('steps-bar').style.width = `${Math.round(100 * done.length / total)}%`;
  $('steps-progress').textContent = `${done.length} of ${total} done`;
  $('steps-status').textContent = writing ? 'Writing the rest of your steps…' : '';

  const item = (step, index, state) => {
    const row = el('li', state);
    row.dataset.mark = state === 'done' ? '✓' : String(index + 1);
    const words = el('span', 'step-text', step.text);
    if (step.warmUp) words.append(el('span', 'warm-up', `Warm up first: ${step.warmUp}`));
    if (state === 'done') words.prepend(el('span', 'visually-hidden', 'Done: '));
    row.append(words, el('span', 'minutes', `${step.minutes} min`));
    return row;
  };
  $('steps-list').replaceChildren(
    ...done.map((step, i) => item(step, i, 'done')),
    ...open.map((step, i) => item(step, done.length + i, i === 0 ? 'current' : '')),
  );
  $('steps-start').textContent = done.length ? 'Carry on' : 'Let’s begin';
}

export function setUpBreakdown() {
  defineScreen('steps', render);
  $('steps-back').addEventListener('click', () => show('now'));
  $('steps-start').addEventListener('click', () => {
    const task = store.findTask(taskId);
    if (!task) return;
    store.makeCurrent(task);
    startFocus(task);
  });
}
