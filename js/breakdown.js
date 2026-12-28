// One task, broken into small steps: what's done, what's next, and one button to begin.

import { $, defineScreen, el, screenName, setParent, show } from './ui.js';
import * as store from './store.js';
import { stepsOf } from './chain.js';
import { aiState, plan } from './ai.js';
import { startFocus } from './focus.js';
import { createMountain } from './mountain.js';

let taskId = null;
let waitingFor = null;          // the task whose steps the AI is writing
let mountain = null;
const asked = new Set();

export function openSteps(task) {
  taskId = task.id;
  // Back leads to wherever these were opened from.
  const from = screenName() === 'tasks' ? 'tasks' : 'now';
  setParent('steps', from);
  $('steps-back').lastChild.textContent = from === 'tasks' ? 'Tasks' : 'Home';
  show('steps');
  askForPlan(task);
  requestAnimationFrame(() => $('steps-list').querySelector('.current')?.scrollIntoView({ block: 'nearest' }));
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
  $('steps-progress').hidden = $('steps-bar').parentElement.hidden = !done.length;      // no empty bar
  $('steps-status').textContent = writing ? 'Writing the rest of your steps…' : '';
  mountain.show({ id: task.id, done: done.length, total });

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
  $('steps-start').textContent = done.length ? 'Continue' : 'Let’s begin';
}

export function setUpBreakdown() {
  mountain = createMountain($('steps-mountain'), 'full');
  defineScreen('steps', render);
  $('steps-back').addEventListener('click', () => show($('steps-back').lastChild.textContent === 'Tasks' ? 'tasks' : 'now'));
  $('steps-start').addEventListener('click', () => {
    const task = store.findTask(taskId);
    if (!task) return;
    store.makeCurrent(task);
    startFocus(task);
  });
}
