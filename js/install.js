// Helping people put the app on their home screen.
// iPhone has no install button, so we show the steps, and never more than once a week.
// Android offers a real prompt, which we hold back until a session is finished.

import { $ } from './ui.js';
import { prefs } from './store.js';

const WEEK = 7 * 24 * 60 * 60 * 1000;
const isIphone = /iPhone/.test(navigator.userAgent);
const isInstalled = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;

let androidPrompt = null;
let guideOpen = false;

function iphoneGuideDue() {
  if (!isIphone || isInstalled) return false;
  const last = prefs.get('installShownAt');
  return guideOpen || last === null || Date.now() - last > WEEK;
}

export function showInstall() {
  const forIphone = iphoneGuideDue();
  const forAndroid = Boolean(androidPrompt) && prefs.get('sessionFinished') && !prefs.get('installDismissed');
  $('install').hidden = !forIphone && !forAndroid;
  $('install-yes').hidden = !forAndroid;

  if (forIphone) {
    if (!guideOpen) prefs.set('installShownAt', Date.now());
    guideOpen = true;
    $('install-text').textContent = 'First, add Momentum to your home screen: tap Share (maybe behind the three dots), then Add to Home Screen. Tasks added here won’t move across.';
    $('install-dismiss').textContent = 'Got it';
  } else if (forAndroid) {
    $('install-text').textContent = 'Put Momentum on your home screen, so it opens in one tap.';
    $('install-dismiss').textContent = 'No thanks';
  }
}

export function sessionFinished() { prefs.set('sessionFinished', true); }

export function setUpInstall() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    androidPrompt = event;
  });
  $('install-yes').addEventListener('click', () => {
    androidPrompt.prompt();
    androidPrompt = null;
    showInstall();
  });
  $('install-dismiss').addEventListener('click', () => {
    // On iPhone, ask again in a week: left in Safari, the tasks can be cleared.
    if (iphoneGuideDue()) prefs.set('installShownAt', Date.now());
    else prefs.set('installDismissed', true);
    guideOpen = false;
    showInstall();
  });
}
