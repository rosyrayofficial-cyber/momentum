// The close sheet: how it went, then always the next card.

import { $, announce, closeSheet, el, growField, openSheet, openSheetId, refresh, show } from './ui.js';
import * as store from './store.js';
import { endTime, endsAt, minutesSpent, spentText } from './timer.js';
import { shrink, smallerStep } from './steps.js';
import { leaveFocus, resumeFocus, startFocus } from './focus.js';
import { openCapture } from './capture.js';
import { sessionFinished } from './install.js';
import { pulse, signalEnd, unlockSound } from './sound.js';
import { celebrateStep } from './completion.js';
import { celebrateGoal } from './celebration.js';
import { streakLine } from './habits.js';
import { feedbackLine } from './core.js';
import { dropUndo, offerUndo } from './undo.js';
import { checkTyped, hideStepCheck } from './stepcheck.js';
import { addOneMore, position, progressOf } from './chain.js';

let session = null;
let task = null;
let end = 0;            // when the session stopped, fixed as the sheet opens
let timeUp = false;
let ended = false;      // true once the outcome is saved
let outcomeSaved = null;
let spent = null;       // minutes, or null if nobody can know
let frozenBefore = null;
let submitStep = () => {};
let otherStep = () => {};

const MORE_MINUTES = 10;
const HINT = 'Something you can do right now, in a few words.';

// After the last step: what was done, and one button to finish.
export function openFinish(current) {
  openClose(current);
  const done = (task?.substeps ?? []).filter((step) => step.done).map((step) => step.text);
  $('finish-steps').replaceChildren(...[...done, current.step].slice(-8).map((step) => el('li', '', step)));
  showPart('close-finish', 'That was the last step.', task?.title ?? '');
}

export function openClose(current, options = {}) {
  session = current;
  task = store.findTask(session.task_id);
  timeUp = options.timeUp ?? false;
  ended = false;
  end = endTime(session);
  outcomeSaved = null;
  frozenBefore = task?.frozen_step ?? null;
  showPart('close-outcome', 'How did it go?', sessionLine());
  $('keep-going').hidden = !timeUp || longGone();
  openSheet('sheet-close', { onDismiss: dismissed });
}

// The clock hit zero while the sheet was already open.
export function timeRanOut() {
  if (ended || timeUp) return;
  timeUp = true;
  if (!$('close-outcome').hidden) $('keep-going').hidden = false;
}

// Noticed hours later, nobody knows how long was really spent.
const longGone = () => Date.now() - endsAt(session) > 60 * 60_000;

function sessionLine() {
  if (longGone()) return 'Session done.';
  const minutes = minutesSpent(session, end);
  return minutes < 1 ? 'Session stopped.' : `Session done. ${spentText(minutes)}`;
}

function showPart(id, heading, line = '', extra = '') {
  $('close-extra').textContent = extra;
  $('close-extra').hidden = !extra;
  hideStepCheck($('close-step-input'));
  for (const part of ['close-outcome', 'close-finish', 'close-reason', 'close-step', 'close-tick', 'close-next']) $(part).hidden = part !== id;
  $('close-heading').textContent = heading;
  $('close-line').textContent = line;
  $('close-line').hidden = !line;
  $('close-heading').focus();
}

function dismissed() {
  // Closed before choosing: with time left, the session simply carries on.
  if (!ended && !timeUp) return;
  if (!ended) saveOutcome(null);
  leaveToNow();
}

function leaveToNow() {
  closeSheet();
  show('now');
}

function saveOutcome(outcome, reason = null) {
  outcomeSaved = outcome;
  spent = longGone() ? null : minutesSpent(session, end);
  store.updateSession(session, {
    outcome,
    stuck_reason: reason,
    ended_at: new Date(end).toISOString(),
    actual_minutes: spent === null ? null : Math.round(spent * 10) / 10,
  });
  if (ended) return;
  ended = true;
  dropUndo();
  // If the clock ran out, the end was already signalled. A finished task has its own sound.
  if (!timeUp) {
    unlockSound();
    if (outcome === 'finished') pulse();
    else signalEnd();
  }
  leaveFocus();
  if (task?.frozen_step) store.updateTask(task, { frozen_step: null });
  if (outcome) sessionFinished();
}

// The task is done: celebrate it, then come back with what's next.
function finishGoal() {
  if (!task) { showNext('You did it. Next up'); return; }
  const { done, total } = progressOf(task);
  const goal = { id: task.id, title: task.title, total, from: total ? done / total : 0 };
  const offer = finishTask();
  celebrateGoal(goal, () => {
    if (openSheetId() !== 'sheet-close') openSheet('sheet-close', { onDismiss: dismissed });
    offer();
    showNext('You did it. Next up');
  });
}

function chooseOutcome(outcome) {
  saveOutcome(outcome);
  if (outcome === 'finished') {
    finishGoal();
  } else if (outcome === 'progressed') {
    // Working through ticked steps, the only question is whether this one is done.
    if (task && store.openSubstep(task)?.text === session.step) showPart('close-tick', 'Is that step done?', session.step);
    else showNext('Next up');        // the step on screen stays; no typing needed
  } else {
    showPart('close-reason', 'What got in the way?');
  }
}

function chooseReason(reason) {
  saveOutcome(reason === 'interrupted' ? 'interrupted' : 'stuck', reason);
  if (reason !== 'interrupted') { offerSmallerStep(reason); return; }
  // With nothing else to do, setting it aside would only make it seem lost.
  if (task && store.openTasks().length < 2) {
    if (session.step !== store.usualStep(task)) store.updateTask(task, { frozen_step: session.step });
    showNext('Saved. It’s still here');
    return;
  }
  if (task) {
    // Keep the very step they were on, so Resume carries on where they left off.
    const step = session.step === store.usualStep(task) ? null : session.step;
    store.updateTask(task, { status: 'parked', frozen_step: step });
  }
  showNext('Next up', task ? 'This one is under Resume in Tasks.' : '');
}

function finishTask() {
  const [done, its] = [session, task];
  const before = { status: its.status, frozen_step: frozenBefore };
  store.updateTask(its, { status: 'done' });
  // The task is saved as done at once. Undo is offered once the celebration is over.
  return () => {
    offerUndo('Done.', 10, () => {
      store.updateSession(done, { outcome: null, stuck_reason: null });
      store.updateTask(its, before);
      // Still in the sheet for that session: ask again.
      if (session === done && openSheetId() === 'sheet-close') showPart('close-outcome', 'How did it go?', sessionLine());
      else refresh();
    });
    announce('Done.');
  };
}

// ---------- Agreeing on the next step ----------

function askForNextStep() {
  $('close-step-label').textContent = HINT;
  $('close-step-input').value = '';
  $('close-step-save').textContent = 'Save new step';
  $('close-step-other').textContent = 'Keep same step';
  mainChoice('close-step-other');        // the usual answer is one tap, with no typing
  submitStep = (step) => saveOwnStep(step);
  otherStep = () => showNext('Next up');
  showPart('close-step', "What’s the next small step?");
  growField($('close-step-input'));
}

// Which of the two buttons looks like the one to press.
function mainChoice(id) {
  for (const button of ['close-step-save', 'close-step-other']) $(button).className = button === id ? 'primary' : 'secondary';
}

// After the last step there's no next one, so ask. Skipping is one tap.
function askWhatIsLeft() {
  $('close-step-label').textContent = HINT;
  $('close-step-input').value = '';
  $('close-step-save').textContent = 'Save new step';
  $('close-step-other').textContent = 'Skip';
  mainChoice('close-step-save');
  submitStep = (step) => saveOwnStep(step);
  otherStep = () => showNext('Next up');
  showPart('close-step', 'What’s left to do?');
  growField($('close-step-input'));
  $('close-step-input').focus();
}

function offerSmallerStep(reason) {
  const suggestion = reason === 'unclear_step' ? 'Write down what’s confusing you.'
    : smallerStep(task?.title ?? '', session.step, task ? store.usualStep(task) : undefined);
  $('close-step-label').textContent = 'A smaller step. Change it if you like.';
  $('close-step-input').value = suggestion;
  $('close-step-save').textContent = 'Use this step';
  $('close-step-other').textContent = 'Write my own';
  mainChoice('close-step-save');
  submitStep = (step) => {
    if (step === suggestion) {
      store.updateTask(task, { frozen_step: step });
      showNext('Next up');
    } else {
      saveOwnStep(step);
    }
  };
  otherStep = () => {
    askForNextStep();
    $('close-step-input').focus();
  };
  showPart('close-step', 'Try this instead:');
  growField($('close-step-input'));
}

function tickStep() {
  const current = store.openSubstep(task);
  const minutes = current?.minutes ?? task.size_estimate;
  const was = progressOf(task).done;
  store.updateTask(task, { substeps: task.substeps.map((step) => (step === current ? { ...step, done: true, ...(minutes ? { minutes } : {}) } : step)) });
  store.afterTicking(task);
  showNext('Next up');
  celebrateStep({ ...progressOf(task), was, counted: Boolean(position(task)) || !store.openSubstep(task) });
}

function saveOwnStep(step) {
  store.setStep(task, step);
  showNext('Next up');
}

// ---------- Next up ----------

function showNext(heading, extra = '') {
  const next = store.currentTask();
  const step = next ? store.stepOf(next) : 'Nothing else on the card.';
  $('next-title').textContent = next && next.title !== step ? next.title : '';
  $('next-task-label').hidden = $('next-title').hidden = !$('next-title').textContent;
  $('next-step-label').hidden = !next;
  $('next-step').textContent = step;
  $('next-start').hidden = !next;
  document.querySelector('#close-next .offer').hidden = !next;
  $('next-add').hidden = Boolean(next);
  const line = store.prefs.get('feedback', true) ? feedbackLine(spent, outcomeSaved) : '';
  const won = outcomeSaved === 'finished';
  $('close-lotus').hidden = !won && outcomeSaved !== 'progressed';
  $('keep-going').hidden = true;
  const [later, start] = [$('next-later'), $('next-start')];
  later.textContent = won ? 'Done' : 'Not now';
  later.className = won && next ? 'primary accent' : 'quiet';        // with nothing next, "Add a task" leads
  start.textContent = won ? 'Start the next one' : 'Start';
  start.className = won ? 'secondary' : 'primary accent';
  if (won && next) later.parentElement.prepend(later);
  else later.parentElement.append(later);
  showThoughts();
  showPart('close-next', next ? heading : outcomeSaved === 'finished' ? 'You did it.' : 'Saved.', line, extra || streakLine());
}

// Thoughts saved during this session: make one a task, drop it, or leave it for later.
function showThoughts() {
  const thoughts = store.prefs.get('thoughts', false)
    ? store.parkedThoughts().filter((thought) => thought.session_id === session.id) : [];
  $('close-thoughts').hidden = !thoughts.length;
  $('close-thought-list').replaceChildren(...thoughts.map(thoughtRow));
}

function thoughtRow(thought) {
  const row = el('li');
  const text = el('p', 'row-text', thought.text);
  const bar = el('div', 'row-actions');
  row.append(text, bar);
  const button = (label, onClick) => {
    const node = el('button', 'quiet', label);
    node.type = 'button';
    node.setAttribute('aria-label', `${label}: ${thought.text}`);
    node.addEventListener('click', onClick);
    return node;
  };
  const settle = (words, ...buttons) => {
    bar.replaceChildren(el('p', 'row-done', words), ...buttons);
    announce(words);
  };
  const offer = () => bar.replaceChildren(
    button('Make it a task', () => {
      const task = store.addTask(thought.text.slice(0, 120));
      const { step, minutes } = shrink(task.title);
      store.updateTask(task, { first_step: step, size_estimate: minutes });
      store.resolveThought(thought, 'task');
      settle('Added to your tasks.');
    }),
    button('Drop it', () => {
      const undo = store.deleteThought(thought);
      let undone = false;
      const back = button('Undo', () => { undone = true; undo(); offer(); });
      settle('Dropped.', back);
      setTimeout(() => {
        if (undone) return;
        back.remove();
        store.purge(thought.id);
      }, 10_000);
    }),
  );
  offer();
  return row;
}

export function setUpClose() {
  for (const row of document.querySelectorAll('[data-outcome]')) {
    row.addEventListener('click', () => chooseOutcome(row.dataset.outcome));
  }
  for (const row of document.querySelectorAll('[data-reason]')) {
    row.addEventListener('click', () => chooseReason(row.dataset.reason));
  }
  $('keep-going').addEventListener('click', () => {
    // The same session, with ten more minutes. Time spent away from the app isn't counted.
    const used = Math.floor(minutesSpent(session, endTime(session)));
    store.updateSession(session, {
      started_at: new Date(Date.now() - used * 60_000).toISOString(),
      planned_minutes: used + MORE_MINUTES,
      ended_at: null, actual_minutes: null, outcome: null, stuck_reason: null,
    });
    unlockSound();
    closeSheet();
    resumeFocus(session);
  });
  $('finish-yes').addEventListener('click', () => chooseOutcome('finished'));
  $('finish-more').addEventListener('click', () => {
    saveOutcome('progressed');
    // Ticked straight away, so closing the next screen can't leave a finished step on the card.
    if (task) addOneMore(task, task.title);
    askWhatIsLeft();
  });
  $('close-step').addEventListener('submit', (event) => {
    event.preventDefault();
    checkTyped($('close-step-input'), task?.title ?? '', (step) => submitStep(step));
  });
  $('close-step-other').addEventListener('click', () => otherStep());
  $('tick-yes').addEventListener('click', tickStep);
  $('tick-no').addEventListener('click', () => showNext('Next up'));
  $('next-start').addEventListener('click', () => {
    closeSheet();
    startFocus(store.currentTask());
  });
  $('next-later').addEventListener('click', leaveToNow);
  $('next-add').addEventListener('click', () => {
    leaveToNow();
    openCapture();
  });
}
