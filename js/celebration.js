// A goal reached: the sky dims, the ribbon runs to the summit, the clouds part and the
// temple lights up. Continue is there from the start, so nobody has to wait for it.

import { $, calm, openSheet } from './ui.js';
import { play } from './sound.js';
import { celebrations } from './completion.js';
import { createMountain } from './mountain.js';

let mountain = null;
let arrive = () => {};

export function celebrateGoal({ id, title, total, from }, onDone) {
  if (!celebrations()) { play('task_complete'); onDone(); return; }
  const dialog = $('celebrate');
  const steps = Math.max(total, 1);
  dialog.classList.remove('arrived');
  $('celebrate-goal').textContent = title;
  openSheet('celebrate', { onDismiss: onDone });
  mountain ??= createMountain($('celebrate-scene'), 'celebrate');
  let done = false;
  arrive = () => {
    if (done) return;
    done = true;
    dialog.classList.add('arrived');
    mountain.show({ id, done: steps, total: steps, ms: 0 });
    mountain.crown();
  };
  play('goal_complete');
  if (calm()) { arrive(); return; }
  // Starting short of the top, so there's always a last climb to watch.
  mountain.show({ id, done: steps, total: steps, from: Math.min(from, 0.8), ms: 2500, trail: true }).then(arrive);
}

export function setUpCelebration() {
  $('celebrate-scene').addEventListener('click', () => arrive());        // a tap skips ahead
}
