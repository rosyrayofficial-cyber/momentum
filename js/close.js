// The close sheet: how it went, then always the next card.

import { $, closeSheet, openSheet, show } from './ui.js';
import * as store from './store.js';
import { endTime, minutesSpent, spentText } from './timer.js';
import { smallerStep } from './steps.js';
import { leaveFocus, startFocus } from './focus.js';
import { openCapture } from './capture.js';
import { sessionFinished } from './install.js';
import { signalEnd, unlockSound } from './feedback.js';
import { streakLine } from './habits.js';

let session = null;
let task = null;
let end = 0;            // when the session stopped, fixed as the sheet opens
let timeUp = false;
let ended = false;      // true once the outcome is saved
let submitStep = () => {};
let otherStep = () => {};

const HINT = 'Something you can do right now, in a few words.';

export function openClose(current, options = {}) {
  session = current;
  task = store.findTask(session.task_id);
  timeUp = options.timeUp ?? false;
  ended = false;
  end = endTime(session);
  showPart('close-outcome', 'How did it go?', sessionLine());
  openSheet('sheet-close', { onDismiss: dismissed });
}

// The clock hit zero while the sheet was already open.
export function timeRanOut() {
  if (ended || timeUp) return;
  timeUp = true;
}

const sessionLine = () => `Session done. ${spentText(minutesSpent(session, end))}`;

function showPart(id, heading, line = '') {
  for (const part of ['close-outcome', 'close-reason', 'close-step', 'close-next']) $(part).hidden = part !== id;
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
  store.updateSession(session, {
    outcome,
    stuck_reason: reason,
    ended_at: new Date(end).toISOString(),
    actual_minutes: Math.round(minutesSpent(session, end) * 10) / 10,
  });
  if (ended) return;
  ended = true;
  // If the clock ran out, the end was already signalled.
  if (!timeUp) {
    unlockSound();
    signalEnd();
  }
  leaveFocus();
  if (task?.frozen_step) store.updateTask(task, { frozen_step: null });
  if (outcome) sessionFinished();
}

function chooseOutcome(outcome) {
  saveOutcome(outcome);
  if (outcome === 'finished') {
    if (task) store.updateTask(task, { status: 'done' });
    showNext('Done. Next up:');
  } else if (outcome === 'progressed') {
    askForNextStep();
  } else {
    showPart('close-reason', 'What got in the way?');
  }
}

function chooseReason(reason) {
  saveOutcome(reason === 'interrupted' ? 'interrupted' : 'stuck', reason);
  if (reason === 'interrupted') showNext('Next up:');
  else offerSmallerStep();
}

// ---------- Agreeing on the next step ----------

function askForNextStep() {
  $('close-step-label').textContent = HINT;
  $('close-step-input').value = '';
  $('close-step-save').textContent = 'Save';
  $('close-step-other').textContent = 'Skip';
  submitStep = (step) => saveOwnStep(step);
  otherStep = () => showNext('Next up:');
  showPart('close-step', "What’s the next small step?");
}

function offerSmallerStep() {
  const suggestion = smallerStep(task?.title ?? '', session.step);
  $('close-step-label').textContent = 'A smaller way in. Change it if you like.';
  $('close-step-input').value = suggestion;
  $('close-step-save').textContent = 'Use this';
  $('close-step-other').textContent = 'Write my own';
  submitStep = (step) => {
    if (step === suggestion) {
      store.updateTask(task, { frozen_step: step });
      showNext('Next up:');
    } else {
      saveOwnStep(step);
    }
  };
  otherStep = () => {
    askForNextStep();
    $('close-step-input').focus();
  };
  showPart('close-step', 'Try this instead:');
}

function saveOwnStep(step) {
  store.updateTask(task, { first_step: step, size_estimate: null });
  showNext('Next up:');
}

// ---------- Next up ----------

function showNext(heading) {
  const next = store.currentTask();
  const step = next ? store.stepOf(next) : 'Nothing else on the card.';
  $('next-title').textContent = next && next.title !== step ? next.title : '';
  $('next-step').textContent = step;
  $('next-start').hidden = !next;
  $('next-add').hidden = Boolean(next);
  showPart('close-next', next ? heading : 'Done.', streakLine());
}

export function setUpClose() {
  for (const row of document.querySelectorAll('[data-outcome]')) {
    row.addEventListener('click', () => chooseOutcome(row.dataset.outcome));
  }
  for (const row of document.querySelectorAll('[data-reason]')) {
    row.addEventListener('click', () => chooseReason(row.dataset.reason));
  }
  $('close-step').addEventListener('submit', (event) => {
    event.preventDefault();
    const step = $('close-step-input').value.trim();
    if (!step) { $('close-step-input').focus(); return; }
    submitStep(step);
  });
  $('close-step-other').addEventListener('click', () => otherStep());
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
