// The moment a step is done: a hand-drawn burst and two words. It lasts a second and
// a half and never blocks a tap.

import { el } from './ui.js?v=27';
import { play } from './sound.js?v=27';

const LASTS = 1500;
const NS = 'http://www.w3.org/2000/svg';
let showing = null;

// Short rays in a ring, each a little uneven, as if drawn by hand.
function burst(size) {
  const art = document.createElementNS(NS, 'svg');
  art.setAttribute('viewBox', '-100 -100 200 200');
  art.setAttribute('class', 'burst');
  art.setAttribute('width', size);
  art.setAttribute('height', size);
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2 + (i % 3) * 0.08;
    const [from, to] = [70 + (i % 2) * 8, 88 + (i % 3) * 6];
    const point = (r, turn = 0) => `${(Math.cos(angle + turn) * r).toFixed(1)} ${(Math.sin(angle + turn) * r).toFixed(1)}`;
    const ray = document.createElementNS(NS, 'path');
    ray.setAttribute('d', `M${point(from)}Q${point((from + to) / 2, 0.06)} ${point(to)}`);
    ray.setAttribute('pathLength', '1');
    art.append(ray);
  }
  return art;
}

// done and total are counted after this step, `was` is done before it. `at` is the element
// the burst appears around. `counted` says the number of steps is really known.
export function celebrateStep({ done = 0, total = 0, was = done - 1, counted = true, at = null } = {}) {
  const halfway = total >= 4 && was * 2 < total && done * 2 >= total;
  play(halfway ? 'milestone' : 'task_complete');
  clearCelebration();

  const layer = el('div', 'completion');
  layer.setAttribute('aria-hidden', 'true');          // the screen already says what's next
  const place = at?.getBoundingClientRect();
  const size = (place?.width || 200) * 1.55;                // the rays start outside the ring
  const x = place?.width ? place.left + place.width / 2 : window.innerWidth / 2;
  const y = place?.height ? place.top + place.height / 2 : window.innerHeight * 0.45;
  const art = burst(size);
  Object.assign(art.style, { left: `${x - size / 2}px`, top: `${y - size / 2}px` });
  const words = el('p', 'completion-words', counted && total > 1 ? `Beautifully done. ${done} of ${total}` : 'Beautifully done.');
  words.style.top = `${Math.min((place?.height ? place.bottom : y + 40) - 28, window.innerHeight - 80)}px`;
  layer.append(art, words);
  // Inside an open sheet, or it would be drawn behind it.
  (document.querySelector('dialog[open]') ?? document.body).append(layer);
  showing = layer;
  setTimeout(() => { layer.remove(); }, LASTS);
}

export const clearCelebration = () => showing?.remove();
