// "Swapped. Undo" and friends. One undo is on offer at a time. It shows in whichever bar
// is in view: on the card, on Tasks, or in the sheet that follows a session.

import { $, refresh } from './ui.js?v=48';

let offer = null;       // { restore, expire, timer, deleted }

function paint(label) {
  for (const bar of document.querySelectorAll('.undo')) {
    bar.hidden = !label;
    for (const extra of bar.querySelectorAll('[data-extra]')) extra.hidden = true;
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
  let next = { restore, expire, deleted: label.startsWith('Deleted') ? 1 : 0 };
  if (next.deleted && offer?.deleted) {
    // A second delete must never make the first one final: Undo brings all of them back.
    const before = offer;
    clearTimeout(before.timer);
    next = {
      restore: () => { restore(); before.restore(); },          // newest first
      expire: () => { before.expire(); expire(); },
      deleted: before.deleted + 1,
    };
    offer = null;
    label = `${next.deleted} deleted.`;
  }
  end('expire');
  offer = { ...next, timer: setTimeout(() => end('expire'), seconds * 1000) };
  paint(label);
  return offer;
}

// The same offer, counted again.
export const renameUndo = (mine, label) => { if (offer === mine) paint(label); };

export const deletePending = () => Boolean(offer?.deleted);

// An offer that belongs to something that's over. `mine` keeps a newer offer safe.
export const dropUndo = (mine = offer) => { if (offer === mine) end('expire'); };

export function setUpUndo() {
  for (const bar of document.querySelectorAll('.undo')) {
    bar.querySelector('button:not([data-extra])').addEventListener('click', () => { end('restore'); refresh(); });
  }
}
