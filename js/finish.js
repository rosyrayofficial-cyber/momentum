// "That was the last step." One sheet, asked from Home and from the timer.

import { $, openSheet } from './ui.js?v=31';

let answer = () => {};

// `then` is told true for "Task finished" and false for "There's more to do".
export function askFinished(title, then) {
  answer = then;
  $('finish-title').textContent = title;
  openSheet('sheet-finish');
}

export function setUpFinish() {
  $('finish-yes').addEventListener('click', () => answer(true));
  $('finish-more').addEventListener('click', () => answer(false));
}
