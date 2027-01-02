// "Hey Atlas" (the owner asked): with its switch on under You, and Atlas open on Home, Tasks or You, the
// browser's own speech recognition waits for those two words, then Atlas opens listening. Off unless
// switched on. The app keeps and sends nothing it hears here; the phone's speech service does the
// hearing. A closed app hears nothing: no web page can.

import { screenName } from './ui.js?v=50';
import * as store from './store.js?v=50';
import { openVoice } from './lazy.js?v=50';

const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
export const canWake = Boolean(Recognition);
const CALLED = /\b(?:hey|hay|hi)\W{0,3}atlas\b/i;
const REFUSED = ['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'];

let ear = null;             // the recogniser at work
let quick = 0;              // times in a row it stopped almost at once
let notBefore = 0;          // it waits this long before listening again
let held = false;           // refused without a tap: wait for one
let handing = false;        // heard: the microphone is on its way to the talking screen
let refused = () => {};

const may = () => store.prefs.get('wake', false) && !held && document.visibilityState === 'visible'
  && ['now', 'tasks', 'settings'].includes(screenName()) && !document.querySelector('dialog[open]');

function stop() {
  const was = ear;
  ear = null;
  was?.abort();
}

function listen(tapped) {
  const now = new Recognition();
  now.continuous = true;
  now.interimResults = true;
  now.lang = 'en-GB';                     // the two words are English, whatever the app's language
  const since = Date.now();
  now.onresult = (event) => {
    if (ear !== now) return;
    const words = [...event.results].slice(event.resultIndex).map((result) => result[0].transcript).join(' ');
    if (!CALLED.test(words)) return;
    handing = true;
    stop();
    // A moment for the microphone to be let go: an iPhone can't record while it is still held.
    setTimeout(() => {
      const go = may();
      handing = false;
      if (go) openVoice(screenName());
    }, 300);
  };
  now.onerror = ({ error }) => {
    if (ear !== now || !REFUSED.includes(error)) return;      // silence and the like: onend starts again
    stop();
    if (tapped) {                          // refused even from a tap: it can't be had here
      store.prefs.set('wake', false);
      refused();
      return;
    }
    held = true;
    document.addEventListener('click', () => { held = false; wake(true); }, { once: true });
  };
  now.onend = () => {
    if (ear !== now) return;
    ear = null;
    quick = Date.now() - since < 1500 ? quick + 1 : 0;
    const wait = Math.min(300 * 2 ** quick, 20_000);      // never a tight loop
    notBefore = Date.now() + wait;
    setTimeout(wake, wait + 20);
  };
  ear = now;
  try { now.start(); } catch { now.onerror({ error: 'not-allowed' }); }
}

// Starts or stops the listening to suit what is on the screen now.
export function wake(tapped) {
  if (!canWake) return;
  if (!may()) stop();
  else if (!ear && !handing && (tapped === true || Date.now() >= notBefore)) listen(tapped === true);
}

export function setUpWake(onRefused) {
  refused = onRefused;
  if (!canWake) return;
  // Every screen, sheet and question shows itself by one of these two.
  new MutationObserver(() => wake()).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden', 'open'] });
  document.addEventListener('visibilitychange', () => wake());
  wake();
}
