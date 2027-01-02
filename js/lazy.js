// The talking screen, the help chat, Tasks, You, Your week and the sounds are fetched just after the
// first screen is up, so the app opens quickly. By the time a finger gets to them they're here, and a tap still
// counts as a tap.

import { defineScreen, refresh } from './ui.js?v=47';

let voice = null;
let help = null;
let tasks = null;
let week = null;

const fetched = Promise.all([
  import('./voice.js?v=47').then((module) => { module.setUpVoice(); voice = module; }),
  import('./help.js?v=47').then((module) => { module.setUpHelp(); help = module; }),
]);
fetched.catch(() => {});            // the next tap tries again to say so

// Until they arrive the screen can still be turned to; it fills a moment later.
for (const name of ['tasks', 'settings']) defineScreen(name, () => {});
Promise.all([
  import('./settings.js?v=47').then((module) => module.setUpSettings()),
  import('./tasks.js?v=47').then((module) => { module.setUpTasks(); tasks = module; }),
  import('./week.js?v=47').then((module) => { module.setUpWeek(); week = module; }),
]).then(refresh, () => {});        // in case one of them is already showing

// Putting the app on the home screen is offered under You; nothing on the first screen needs it.
import('./install.js?v=47').then((module) => module.setUpInstall()).catch(() => {});

// The reminder and time sheets.
const reminders = import('./reminders.js?v=47').then((module) => { module.setUpReminders(); return module; });
reminders.catch(() => {});
export const offerReminders = () => reminders.then((module) => module.offerReminders(), () => {});
export const offerAfterFirst = () => reminders.then((module) => module.offerAfterFirst(), () => {});

// Being stuck or behind: "When?", "Still stuck?", a fresh start and missing plans.
let coach = null;
const coachHere = import('./coach.js?v=47').then((module) => { module.setUpCoach(); coach = module; refresh(); });
coachHere.catch(() => {});
export const openStuck = (task) => coachHere.then(() => coach.openStuck(task));
export const whenThen = (task) => coachHere.then(() => coach.whenThen(task));
export const freshStart = () => coachHere.then(() => coach.freshStart(), () => {});
export const planStep = (task) => coach?.planIfNeeded(task).catch(() => {});

// The screens that grow out of their buttons. Until this is here they simply appear.
import('./grow.js?v=47').catch(() => {});

export const openTask = (id) => tasks?.openTask(id);
export const paintHomeWeek = () => week?.paintWeekCard('home');

// The account sheet and its buttons.
let account = null;
const accountHere = import('./account.js?v=47').then((module) => { module.setUpAccount(); account = module; });
accountHere.catch(() => {});
export const openAccount = () => (account ? account.openAccount() : accountHere.then(() => account.openAccount()));

// The small moment after a step. Only for show, so until it is here there is none.
let completion = null;
import('./completion.js?v=47').then((module) => { completion = module; }).catch(() => {});
export const celebrateStep = (...args) => completion?.celebrateStep(...args);
export const clearCelebration = () => completion?.clearCelebration();

// Sound is not needed before the first tap, and by then it is here.
let sound = null;
import('./sound.js?v=47').then((module) => { module.setUpSound(); sound = module; }).catch(() => {});
export const play = (...args) => sound?.play(...args);
export const pulse = (kind) => sound?.pulse(kind);
export const unlockSound = () => sound?.unlockSound();
export const signalStart = () => sound?.signalStart();
export const signalEnd = () => sound?.signalEnd();

export const openVoice = (...args) => (voice ? voice.openVoice(...args) : fetched.then(() => voice.openVoice(...args)));
export const openHelp = (...args) => (help ? help.openHelp(...args) : fetched.then(() => help.openHelp(...args)));
