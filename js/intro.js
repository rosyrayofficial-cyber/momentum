// The first visit: two screens on what it does, then one real task and its first step.
// Every way out is remembered, so it shows once.

import { $, defineScreen, el, needWords, screenName, setTone, show, whenBackOnIntro, whenLeft } from './ui.js?v=47';
import { badge } from './icons.js?v=47';
import { isSetUp, tryVoice } from './cloud.js?v=47';
import { base64, canRecord, listen } from './listen.js?v=47';
import * as store from './store.js?v=47';
import { keepTask, listed } from './capture.js?v=47';
import { sayTime } from './when.js?v=47';
import { atSmallest, makeSmaller } from './now.js?v=47';
import { minutesFor, startFocus } from './focus.js?v=47';
import { openAccount } from './account.js?v=47';
import { clearCare, inCrisis, showCare } from './care.js?v=47';

let page = 1;
let task = null;
let live = null;              // the microphone, while it listens

// ---------- Saying it: one free try ----------

function paintMic() {
  const mic = $('intro-mic');
  mic.hidden = !isSetUp || !canRecord() || (store.prefs.get('micTried', false) && !live);
  mic.classList.toggle('on', Boolean(live));
  mic.setAttribute('aria-label', live ? 'I’m done talking' : 'Say it');
}

function heard(line) {
  $('intro-heard').textContent = line;
  $('intro-heard').hidden = !line;
}

function quietMic() {
  live?.cancel();
  live = null;
}

async function writeDown(blob) {
  heard('Writing it down…');
  try {
    const { text } = await tryVoice({ audio: await base64(blob), type: blob.type.split(';')[0] });
    if (screenName() !== 'intro' || page !== 3) return;
    if (!text) { heard('Didn’t catch that. Try again, or type it.'); return; }
    store.prefs.set('micTried', true);
    $('intro-input').value = text.replace(/\.+$/, '').slice(0, 120);
    heard('That was your free try. Change it if I heard wrong.');
    if (inCrisis(text)) showCare($('intro-form'), text);
  } catch (problem) {
    if (problem.status === 429) store.prefs.set('micTried', true);
    heard(problem.status === 429 ? 'No free tries left today. Type it here.' : 'That didn’t work. Type it here.');
  }
  paintMic();
}

function record() {
  if (live) { live.finish(); return; }
  clearCare($('intro-form'));
  heard('One moment…');
  live = listen({
    onReady: () => heard('Listening. Tap again when you’re done.'),
    onEnd({ blob, why }) {
      live = null;
      paintMic();
      if (blob) writeDown(blob);
      else heard(why === 'denied' ? 'No microphone here. Type it instead.' : 'Didn’t hear you. Try again, or type it.');
    },
  });
  paintMic();
}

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
  document.querySelector('.intro-skip').hidden = page === 4;
  // With very large text the page scrolls, so it stays plain: white words need the sky behind them.
  const night = page === 1 && !document.querySelector('.large-text');
  $('screen-intro').classList.toggle('night', night);
  setTone(night ? 'ember' : 'paper');
  paintMic();
  if (page !== 4) return;
  $('intro-task').replaceChildren(badge(task, true), el('span', '', task.title));
  $('intro-step').textContent = store.stepOf(task);
  $('intro-smaller').textContent = atSmallest(task) ? 'Back to the full step' : 'Make it smaller';
  $('intro-start').textContent = `Start ${minutesFor(task)} minutes`;
}

function go(to) {
  quietMic();
  heard('');
  page = to;
  render();
  $('screen-intro').scrollTop = 0;
  $(`intro-${page}`).querySelector('h1').focus({ preventScroll: true });
}

function submit(event) {
  event.preventDefault();
  quietMic();
  paintMic();
  const title = $('intro-input').value.trim();
  if (!title) { needWords($('intro-input')); return; }
  if (inCrisis(title)) { showCare($('intro-form'), title); return; }
  const read = listed(null, title);
  const [first, ...others] = (read.length ? read : [{ title }]).map(keepTask);
  task = first.task;
  store.makeCurrent(task);
  const also = [first.at && `Noted for ${sayTime(first.at)}.`, others.length && `${others.length} more on your list.`].filter(Boolean).join(' ');
  $('intro-also').textContent = also;
  $('intro-also').hidden = !also;
  go(4);
}

export function setUpIntro() {
  defineScreen('intro', render);
  whenLeft('intro', quietMic);
  $('intro-mic').addEventListener('click', record);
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
      $('intro-input').value = chip.textContent.trim();
      clearCare($('intro-form'));
    });
  }
  $('intro-input').addEventListener('input', () => clearCare($('intro-form')));
  $('intro-form').addEventListener('submit', submit);
  $('intro-smaller').addEventListener('click', async () => { await makeSmaller(task); render(); });
  $('intro-start').addEventListener('click', () => {
    finish();
    startFocus(task);
  });
  $('intro-later').addEventListener('click', leave);
}
