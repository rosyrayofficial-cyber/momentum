// The talking screen, the help chat, Tasks, You and Your week are fetched just after the first screen
// is up, so the app opens quickly. By the time a finger gets to them they're here, and a tap still
// counts as a tap.

import { defineScreen, refresh } from './ui.js?v=37';

let voice = null;
let help = null;

const fetched = Promise.all([
  import('./voice.js?v=37').then((module) => { module.setUpVoice(); voice = module; }),
  import('./help.js?v=37').then((module) => { module.setUpHelp(); help = module; }),
]);
fetched.catch(() => {});            // the next tap tries again to say so

// Until they arrive the screen can still be turned to; it fills a moment later.
for (const name of ['tasks', 'settings']) defineScreen(name, () => {});
Promise.all([
  import('./settings.js?v=37').then((module) => module.setUpSettings()),
  import('./tasks.js?v=37').then((module) => module.setUpTasks()),
  import('./week.js?v=37').then((module) => module.setUpWeek()),
]).then(refresh, () => {});        // in case one of them is already showing

export const openVoice = (from) => (voice ? voice.openVoice(from) : fetched.then(() => voice.openVoice(from)));
export const openHelp = (...args) => (help ? help.openHelp(...args) : fetched.then(() => help.openHelp(...args)));
