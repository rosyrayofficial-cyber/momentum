// Focus: the step, the ring, and two ways out.

import { $, announce, closeSheet, defineScreen, note, openSheet, openSheetId, show, whenBackDuringFocus } from './ui.js';
import * as store from './store.js';
import { SESSION_MINUTES, endsAt, fractionLeft, leftText, msLeft } from './timer.js';
import { allowSleep, keepAwake } from './wakelock.js';
import { openClose, timeRanOut } from './close.js';
import { signalEnd, signalStart } from './feedback.js';

let session = null;
let ticking = null;
let timeUp = false;

export function startFocus(task, minutes = SESSION_MINUTES) {
  signalStart();          // first, while we're still inside the tap that allows sound
  resumeFocus(store.startSession(task, minutes));
  announce(`Session started. ${minutes} minutes.`);
}

// Also used when the app is reopened while a session is still running.
export function resumeFocus(running) {
  session = running;
  timeUp = false;
  show('focus');
  keepAwake();
  clearInterval(ticking);
  ticking = setInterval(tick, 1000);
  tick();
}

export function leaveFocus() {
  session = null;
  clearInterval(ticking);
  allowSleep();
}

function render() {
  if (!session) return;
  const title = store.findTask(session.task_id)?.title ?? '';
  $('focus-step').textContent = session.step;
  $('focus-title').textContent = title === session.step ? '' : title;
  $('park-open').hidden = !store.prefs.get('thoughts', true);
  // Offered only while working on the task it belongs to.
  const want = store.prefs.get('bundle', false) ? store.findTask(session.task_id)?.want : null;
  $('focus-want').hidden = !want;
  $('focus-want').textContent = want ? `Yours for this one: ${want}` : '';
}

// Redraws from the clock. Missing a thousand ticks makes no difference.
function tick() {
  if (!session) return;
  const left = msLeft(session);
  $('ring-fill').style.strokeDashoffset = 1 - fractionLeft(session);
  $('ring-fill').style.opacity = left > 0 ? 1 : 0;
  $('focus-state').textContent = left > 0 ? 'Timer running' : 'Timer ended';
  const text = leftText(left);
  if ($('focus-left').textContent !== text) $('focus-left').textContent = text;

  if (left > 0) return;
  if (!timeUp) {
    timeUp = true;
    announce('Session done.');
    allowSleep();
    // No chime for a session that ran out long ago.
    if (Date.now() - endsAt(session) < 5 * 60_000) signalEnd();
  }
  // Someone saving a thought gets to finish typing first.
  if (openSheetId() === 'sheet-park') {
    if (!$('park-status').textContent) announce('Time’s up. Finish your thought.', 'park-status');
    return;
  }
  if (openSheetId() === 'sheet-close') timeRanOut();
  else openClose(session, { timeUp: true });
}

export function setUpFocus() {
  defineScreen('focus', render);
  whenBackDuringFocus(() => openSheet('sheet-end'));

  $('done-for-now').addEventListener('click', () => openClose(session));
  $('end-no').addEventListener('click', closeSheet);
  $('end-yes').addEventListener('click', () => openClose(session));

  $('park-open').addEventListener('click', () => {
    $('park-text').value = '';
    $('park-status').textContent = '';
    openSheet('sheet-park', { focus: $('park-text') });
  });
  $('park-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const text = $('park-text').value.trim();
    if (!text) { $('park-text').focus(); return; }
    store.parkThought(text, session);
    closeSheet();
    note('focus-note', 'Saved. Back to the task.');
  });

  // Coming back from the lock screen, a call or another app.
  const wake = () => {
    if (document.visibilityState !== 'visible' || !session) return;
    if (msLeft(session) > 0) keepAwake();
    tick();
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('pageshow', wake);
}
