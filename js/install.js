// Helping people put the app on their home screen. It lives in Profile, out of the way.
// iPhone has no install button, so we show the steps. Android offers a real one.

import { $ } from './ui.js?v=27';

const isIphone = /iPhone|iPad/.test(navigator.userAgent);
const isInstalled = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
let androidPrompt = null;

export function showInstall() {
  const forAndroid = Boolean(androidPrompt);
  $('install').hidden = isInstalled || (!isIphone && !forAndroid);
  $('install-yes').hidden = !forAndroid;
  $('install-text').textContent = forAndroid ? 'Put Momentum on your home screen, so it opens in one tap.'
    : 'Add Momentum to your home screen: tap Share (maybe behind the three dots), then Add to Home Screen. Tasks saved in Safari don’t move across.';
}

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
}
