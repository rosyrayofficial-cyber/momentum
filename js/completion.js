// The moment a step is done: one clean ring spreads from the timer, and two words. It lasts a
// second and a half and never blocks a tap.

import { el } from './ui.js?v=50';
import { play, pulse } from './lazy.js?v=50';

const LASTS = 1500;
let showing = null;

// done and total are counted after this step, `was` is done before it. `at` is the element
// the ring spreads from. `counted` says the number of steps is really known.
export function celebrateStep({ done = 0, total = 0, was = done - 1, counted = true, at = null, quiet = false } = {}) {
  const halfway = total >= 4 && was * 2 < total && done * 2 >= total;
  play(halfway ? 'milestone' : 'task_complete');
  pulse('step');
  clearCelebration();

  const layer = el('div', 'completion');
  layer.setAttribute('aria-hidden', 'true');          // the screen already says what's next
  const place = at?.getBoundingClientRect();
  const size = place?.width || 200;
  const x = place?.width ? place.left + place.width / 2 : window.innerWidth / 2;
  const y = place?.height ? place.top + place.height / 2 : window.innerHeight * 0.45;
  const ring = el('div', 'ripple');
  Object.assign(ring.style, { left: `${x - size / 2}px`, top: `${y - size / 2}px`, width: `${size}px`, height: `${size}px` });
  // A warm-up step doesn't move the count, so no number then: never "Done. 0 of 5".
  const words = el('p', 'completion-words', counted && total > 1 && done > was ? `Done. ${done} of ${total}` : 'Done.');
  words.style.top = `${Math.min((place?.height ? place.bottom : y + 40) - 28, window.innerHeight - 80)}px`;
  layer.append(ring, ...(quiet ? [] : [words]));      // Home already says it: no words over its buttons
  // Inside an open sheet, or it would be drawn behind it.
  (document.querySelector('dialog[open]') ?? document.body).append(layer);
  showing = layer;
  setTimeout(() => { layer.remove(); }, LASTS);
}

export const clearCelebration = () => showing?.remove();
