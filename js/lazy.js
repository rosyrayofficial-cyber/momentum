// The talking screen, the help chat, Tasks and Your week are fetched just after the first screen is
// up, so the app opens quickly. By the time a finger gets to them they're here, and a tap still
// counts as a tap.

import { refresh } from './ui.js?v=32';

let voice = null;
let help = null;

const fetched = Promise.all([
  import('./voice.js?v=32').then((module) => { module.setUpVoice(); voice = module; }),
  import('./help.js?v=32').then((module) => { module.setUpHelp(); help = module; }),
]);
fetched.catch(() => {});            // the next tap tries again to say so

Promise.all([
  import('./tasks.js?v=32').then((module) => module.setUpTasks()),
  import('./week.js?v=32').then((module) => module.setUpWeek()),
]).then(refresh, () => {});        // in case one of them is already showing

export const openVoice = (from) => (voice ? voice.openVoice(from) : fetched.then(() => voice.openVoice(from)));
export const openHelp = (...args) => (help ? help.openHelp(...args) : fetched.then(() => help.openHelp(...args)));
