// The moment a step is done: the step floats away, a gold ring closes a little further,
// sparks rise and a line says so. About a second and a half, and it never blocks a tap.

import { calm, el } from './ui.js';
import * as store from './store.js';
import { play } from './sound.js';
import { svg } from './ribbon.js';
import { burst } from './particles.js';

const LASTS = 1600;

export const celebrations = () => store.prefs.get('celebrate', true);

// Taken before the screen changes: how an element looks right now, to float it away after.
export function snapshot(node) {
  const rect = node.getBoundingClientRect();
  if (!rect.width) return null;
  const copy = node.cloneNode(true);
  copy.removeAttribute('id');
  copy.removeAttribute('tabindex');
  for (const inner of copy.querySelectorAll('[id]')) inner.removeAttribute('id');
  return { copy, rect };
}

let showing = null;

function ring(from, to) {
  const art = svg('svg', { viewBox: '0 0 120 120', class: 'completion-ring' });
  const track = svg('circle', { cx: 60, cy: 60, r: 50, class: 'ring-track' });
  const fill = svg('circle', { cx: 60, cy: 60, r: 50, class: 'ring-fill', pathLength: 1 });
  const tick = svg('path', { d: 'M40 62 54 76 82 46', class: 'completion-tick', pathLength: 1 });
  art.append(track, fill, tick);
  fill.style.strokeDashoffset = String(1 - to);
  if (!calm()) {
    fill.animate([{ strokeDashoffset: 1 - from }, { strokeDashoffset: 1 - to }], { duration: 800, delay: 120, easing: 'cubic-bezier(.3,.7,.2,1)', fill: 'backwards' });
    tick.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 420, delay: 380, easing: 'ease-out', fill: 'backwards' });
  }
  return art;
}

// done and total are counted after this step, `was` is done before it. `at` is the element
// the ring appears over. `counted` says the number of steps is really known.
export function celebrateStep({ done = 0, total = 0, was = done - 1, counted = true, ghost = null, at = null } = {}) {
  const halfway = total >= 4 && was * 2 < total && done * 2 >= total;
  play(halfway ? 'milestone' : 'task_complete');
  showing?.remove();
  if (!celebrations()) return;

  const layer = el('div', 'completion');
  layer.setAttribute('aria-hidden', 'true');          // the screen already says what's next
  const mark = el('div', 'completion-mark');
  const [from, to] = total > 1 ? [was / total, Math.min(1, done / total)] : [0, 1];
  mark.append(el('div', 'completion-glow'), ring(from, to));
  const words = el('div', 'completion-words');
  words.append(el('p', 'completion-title', 'Beautifully done.'));
  if (counted && total > 1) words.append(el('p', 'completion-count', `${done} of ${total} steps`));
  layer.append(mark, words);

  if (ghost && !calm()) {
    ghost.copy.classList.add('completion-ghost');
    Object.assign(ghost.copy.style, { left: `${ghost.rect.left}px`, top: `${ghost.rect.top}px`, width: `${ghost.rect.width}px` });
    layer.append(ghost.copy);
  }
  // Inside an open sheet, or it would be drawn behind it.
  (document.querySelector('dialog[open]') ?? document.body).append(layer);
  showing = layer;

  const place = at?.getBoundingClientRect();
  const x = place?.width ? place.left + place.width / 2 : window.innerWidth / 2;
  const y = place?.height ? place.top + place.height / 2 : window.innerHeight * 0.44;
  Object.assign(mark.style, { left: `${x}px`, top: `${y}px` });
  words.style.top = `${y + 74}px`;
  burst(layer, x, y, { count: 18, reach: 110, time: 1100, lift: 30 });
  setTimeout(() => { layer.remove(); }, LASTS);
}
