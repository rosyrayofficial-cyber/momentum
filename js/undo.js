// "Swapped. Undo" and friends. One undo is on offer at a time. It shows in whichever bar
// is in view: on the card, on Tasks, or in the sheet that follows a session.

import { $, refresh } from './ui.js';

let offer = null;       // { restore, expire, timer }

function paint(label) {
  for (const bar of document.querySelectorAll('.undo')) {
    bar.hidden = !label;
    bar.querySelector('.undo-text').textContent = label ?? '';
  }
}

function end(use) {
  if (!offer) return;
  const current = offer;
  offer = null;
  clearTimeout(current.timer);
  paint(null);
  current[use]();
}

export function offerUndo(label, seconds, restore, expire = () => {}) {
  end('expire');
  offer = { restore, expire, timer: setTimeout(() => end('expire'), seconds * 1000) };
  paint(label);
}

// An offer that belongs to something that's over.
export const dropUndo = () => end('expire');

export function setUpUndo() {
  for (const bar of document.querySelectorAll('.undo')) {
    bar.querySelector('button').addEventListener('click', () => { end('restore'); refresh(); });
  }
}
