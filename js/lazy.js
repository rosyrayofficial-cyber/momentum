// The talking screen, the help chat, Tasks, You, Your week and the sounds are fetched just after the
// first screen is up, so the app opens quickly. By the time a finger gets to them they're here, and a tap still
// counts as a tap.

import { defineScreen, refresh } from './ui.js?v=38';

let voice = null;
let help = null;

const fetched = Promise.all([
  import('./voice.js?v=38').then((module) => { module.setUpVoice(); voice = module; }),
  import('./help.js?v=38').then((module) => { module.setUpHelp(); help = module; }),
]);
fetched.catch(() => {});            // the next tap tries again to say so

// Until they arrive the screen can still be turned to; it fills a moment later.
for (const name of ['tasks', 'settings']) defineScreen(name, () => {});
Promise.all([
  import('./settings.js?v=38').then((module) => module.setUpSettings()),
  import('./tasks.js?v=38').then((module) => module.setUpTasks()),
  import('./week.js?v=38').then((module) => module.setUpWeek()),
]).then(refresh, () => {});        // in case one of them is already showing

// Sound is not needed before the first tap, and by then it is here.
let sound = null;
import('./sound.js?v=38').then((module) => { module.setUpSound(); sound = module; }).catch(() => {});
export const play = (...args) => sound?.play(...args);
export const pulse = () => sound?.pulse();
export const unlockSound = () => sound?.unlockSound();
export const signalStart = () => sound?.signalStart();
export const signalEnd = () => sound?.signalEnd();

export const openVoice = (from) => (voice ? voice.openVoice(from) : fetched.then(() => voice.openVoice(from)));
export const openHelp = (...args) => (help ? help.openHelp(...args) : fetched.then(() => help.openHelp(...args)));
