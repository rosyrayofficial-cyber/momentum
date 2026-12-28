// The first visit: two screens on what it does, then one real task and its first step.
// Every way out is remembered, so it shows once.

import { $, defineScreen, needWords, screenName, setTone, show, whenBackOnIntro } from './ui.js?v=26';
import * as store from './store.js?v=26';
import { SESSION_MINUTES } from './timer.js?v=26';
import { keepTask } from './capture.js?v=26';
import { atSmallest, makeSmaller } from './now.js?v=26';
import { startFocus } from './focus.js?v=26';
import { openAccount } from './account.js?v=26';
import { clearCare, inCrisis, showCare } from './care.js?v=26';

const TONES = ['pink', 'lime', 'peach', 'peach'];
let page = 1;
let task = null;

// Only for someone new (or after "Start over"). Never over tasks or an account.
export const introDue = () => !store.prefs.get('introDone') && (store.prefs.get('showIntro', false)
  || (!store.hasData() && !store.prefs.get('hadAccount') && !store.prefs.get('owner')));

export function showIntro() {
  page = 1;
  show('intro', { moveFocus: false });
}

function finish() {
  store.prefs.set('introDone', true);
  store.prefs.set('showIntro', false);
}

function leave() {
  finish();
  show('now');
}

function render() {
  for (let i = 1; i <= 4; i++) $(`intro-${i}`).hidden = i !== page;
  [...$('screen-intro').querySelectorAll('.progress i')].forEach((bar, i) => bar.classList.toggle('on', i < page));
  $('intro-count').textContent = `Screen ${Math.min(page, 3)} of 3`;
  $('intro-signin').hidden = page === 4;
  setTone(TONES[page - 1]);
  if (page !== 4) return;
  $('intro-task').textContent = task.title;
  $('intro-step').textContent = store.stepOf(task);
  $('intro-smaller').textContent = atSmallest(task) ? 'Back to the full step' : 'Make it smaller';
  $('intro-start').textContent = `Start ${task.frozen_step ? 2 : store.prefs.get('minutes', SESSION_MINUTES)} minutes`;
}

function go(to) {
  page = to;
  render();
  $('screen-intro').scrollTop = 0;
  $(`intro-${page}`).querySelector('h1').focus({ preventScroll: true });
}

function submit(event) {
  event.preventDefault();
  const title = $('intro-input').value.trim();
  if (!title) { needWords($('intro-input')); return; }
  if (inCrisis(title)) { showCare($('intro-form'), title); return; }
  task = keepTask(title).task;
  store.makeCurrent(task);
  go(4);
}

export function setUpIntro() {
  defineScreen('intro', render);
  whenBackOnIntro(() => {
    if (screenName() !== 'intro' || page === 1) return false;
    if (page === 4) leave();
    else go(page - 1);
    return true;
  });
  $('intro-next-1').addEventListener('click', () => go(2));
  $('intro-next-2').addEventListener('click', () => go(3));
  for (const skip of document.querySelectorAll('.intro-skip')) skip.addEventListener('click', leave);
  $('intro-signin').addEventListener('click', () => {
    finish();
    show('settings');
    openAccount();
  });
  for (const chip of document.querySelectorAll('[data-idea]')) {
    chip.addEventListener('click', () => {
      $('intro-input').value = chip.textContent;
      clearCare($('intro-form'));
    });
  }
  $('intro-input').addEventListener('input', () => clearCare($('intro-form')));
  $('intro-form').addEventListener('submit', submit);
  $('intro-smaller').addEventListener('click', () => { makeSmaller(task); render(); });
  $('intro-start').addEventListener('click', () => {
    finish();
    startFocus(task);
  });
  $('intro-later').addEventListener('click', leave);
}
