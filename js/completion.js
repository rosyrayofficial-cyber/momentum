// The moment a step is done: one clean ring spreads from the timer, and two words. It lasts a
// second and a half and never blocks a tap.

import { el } from './ui.js?v=28';
import { play } from './sound.js?v=28';

const LASTS = 1500;
let showing = null;

// done and total are counted after this step, `was` is done before it. `at` is the element
// the ring spreads from. `counted` says the number of steps is really known.
export function celebrateStep({ done = 0, total = 0, was = done - 1, counted = true, at = null } = {}) {
  const halfway = total >= 4 && was * 2 < total && done * 2 >= total;
  play(halfway ? 'milestone' : 'task_complete');
  clearCelebration();

  const layer = el('div', 'completion');
  layer.setAttribute('aria-hidden', 'true');          // the screen already says what's next
  const place = at?.getBoundingClientRect();
  const size = place?.width || 200;
  const x = place?.width ? place.left + place.width / 2 : window.innerWidth / 2;
  const y = place?.height ? place.top + place.height / 2 : window.innerHeight * 0.45;
  const ring = el('div', 'ripple');
  Object.assign(ring.style, { left: `${x - size / 2}px`, top: `${y - size / 2}px`, width: `${size}px`, height: `${size}px` });
  const words = el('p', 'completion-words', counted && total > 1 ? `Beautifully done. ${done} of ${total}` : 'Beautifully done.');
  words.style.top = `${Math.min((place?.height ? place.bottom : y + 40) - 28, window.innerHeight - 80)}px`;
  layer.append(ring, words);
  // Inside an open sheet, or it would be drawn behind it.
  (document.querySelector('dialog[open]') ?? document.body).append(layer);
  showing = layer;
  setTimeout(() => { layer.remove(); }, LASTS);
}

export const clearCelebration = () => showing?.remove();
