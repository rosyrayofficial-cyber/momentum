// The Focus tab: the step that's next, how long to give it, and Start.

import { $, defineScreen } from './ui.js';
import * as store from './store.js';
import { SESSION_MINUTES } from './timer.js';
import { startFocus } from './focus.js';
import { openCapture } from './capture.js';

let chosen = null;      // a length picked here is for the next start only
const length = () => chosen ?? (store.currentTask()?.frozen_step ? 2 : store.prefs.get('minutes', SESSION_MINUTES));

function render() {
  const task = store.currentTask();
  $('ready-full').hidden = !task;
  $('ready-empty').hidden = Boolean(task);
  $('ready-start').hidden = !task;
  $('ready-add').hidden = Boolean(task);
  const aside = store.parkedTasks().at(-1);
  $('ready-aside').hidden = !aside;
  if (aside) $('ready-aside').textContent = `Resume “${aside.title}”`;
  if (!task) return;
  const step = store.stepOf(task);
  $('ready-title').textContent = step === task.title ? '' : task.title;
  $('ready-step').textContent = step;
  $('ready-minutes').textContent = length();
  for (const choice of document.querySelectorAll('input[name="length"]')) choice.checked = Number(choice.value) === length();
}

export function setUpReady() {
  defineScreen('ready', render);
  for (const choice of document.querySelectorAll('input[name="length"]')) {
    choice.addEventListener('change', () => { chosen = Number(choice.value); render(); });
  }
  $('ready-start').addEventListener('click', () => { startFocus(store.currentTask(), length()); chosen = null; });
  $('ready-add').addEventListener('click', () => openCapture());
  $('ready-aside').addEventListener('click', () => { store.makeCurrent(store.parkedTasks().at(-1)); render(); });
}
