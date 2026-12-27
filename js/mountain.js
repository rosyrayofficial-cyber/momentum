// The celestial mountain: painted layers, drifting silk and motes, and on top the ribbon,
// which shows how far up a goal you are. A goal is a thing you added; its tasks are its steps.

import { calm, el } from './ui.js';
import { HEIGHT, TEMPLE, WIDTH } from './route.js';
import { createRibbon, svg } from './ribbon.js';
import { burst, motes } from './particles.js';

// Two lengths of white silk in the sky: the shape, and the edge that gets a gold hem.
const SILKS = [
  ['a', 'M-60 640 C80 560 176 700 292 610 C348 568 392 532 458 514', 'C406 548 372 600 306 642 C186 718 84 598 -60 676 Z'],
  ['b', 'M960 286 C842 350 756 232 656 314 C618 346 596 368 552 384', 'C606 388 648 374 690 340 C772 274 842 396 960 334 Z'],
];
const DOTS = 12;                 // past this many steps, dots on the way would only be noise
let made = 0;

function gradient(defs, tag, id, stops, extra = {}) {
  const node = svg(tag, { id, ...extra });
  node.append(...stops.map(([offset, name]) => svg('stop', { offset, class: name })));
  defs.append(node);
}

// `variant` says how the scene sits in its box: full, hero, focus or celebrate.
export function createMountain(box, variant) {
  const id = ++made;
  const seen = new Map();          // goal id -> the progress last shown here, so the ribbon climbs from there
  const layer = (name) => el('div', `m-${name}`);
  const art = svg('svg', { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, class: 'm-route' });
  const defs = svg('defs');
  gradient(defs, 'linearGradient', `silk-${id}`, [[0, 's-clear'], [0.45, 's-white'], [1, 's-clear']]);
  gradient(defs, 'radialGradient', `tip-${id}`, [[0, 't-bright'], [0.45, 't-warm'], [1, 't-clear']]);
  art.append(defs);
  for (const [name, edge, back] of SILKS) {
    const silk = svg('g', { class: `m-silk ${name}` });
    silk.append(svg('path', { d: `${edge} ${back}`, fill: `url(#silk-${id})` }), svg('path', { d: edge, class: 'm-hem' }));
    art.append(silk);
  }
  const ribbon = createRibbon(art);
  art.querySelector('.r-tip-halo').setAttribute('fill', `url(#tip-${id})`);
  const ways = svg('g');
  art.insertBefore(ways, art.querySelector('.r-tip'));

  const dust = layer('motes');
  motes(dust, variant === 'celebrate' ? 22 : 11);
  const sparks = layer('sparks');
  const birds = layer('birds');
  const scene = el('div', 'mountain-scene');
  scene.append(layer('far'), layer('halo'), layer('peak'), art, layer('light'), el('div', 'm-cloud left'), el('div', 'm-cloud right'), birds, dust, sparks);
  box.replaceChildren(scene);
  box.classList.add('mountain', `mountain-${variant}`);
  box.setAttribute('aria-hidden', 'true');       // the same progress is always written out too

  let size = { width: 0, left: 0, top: 0 };
  let goal = 0;
  let steps = 0;

  // Where the scene sits. It's placed from numbers, so the layers and the ribbon never drift apart.
  function fit() {
    const [w, h] = [box.clientWidth, box.clientHeight];
    if (!w || !h) return;
    let width = Math.min(w, h * 0.75);
    let left = (w - width) / 2;
    let top = h - width / 0.75;
    if (variant === 'hero') {
      width = Math.min(w * 0.7, h * 0.74);
      left = w - width * 0.9;
      top = h - (width / 0.75) * 0.93;
    } else if (variant === 'celebrate') {
      width = Math.max(w, h * 0.75);
      left = (w - width) / 2;
      top = Math.min(0, Math.max(h - width / 0.75, h * 0.27 - (TEMPLE.y / WIDTH) * width));
    } else if (variant === 'focus') {
      // Too little room for the whole mountain: a window that follows the ribbon up.
      if (width < 240) width = Math.min(w, 420);
      left = (w - width) / 2;
      const tall = width / 0.75;
      const tip = (ribbon.point(goal).y / HEIGHT) * tall;
      top = tall <= h ? (h - tall) / 2 : Math.min(0, Math.max(h - tall, h * 0.62 - tip));
    }
    size = { width, left, top };
    Object.assign(scene.style, { width: `${width}px`, height: `${width / 0.75}px`, left: `${left}px`, top: `${top}px` });
  }
  new ResizeObserver(fit).observe(box);

  function drawWays(done) {
    const count = steps > 1 && steps <= DOTS ? steps : 0;
    ways.replaceChildren(...Array.from({ length: Math.max(0, count - 1) }, (_, i) => {
      const { x, y } = ribbon.point((i + 1) / count);
      return svg('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: 12, class: `m-way ${i < done ? 'done' : i === done ? 'next' : ''}` });
    }));
  }

  // A point of the scene, in its own pixels (for sparks).
  const inScene = ({ x, y }) => [(x / WIDTH) * size.width, (y / HEIGHT) * (size.width / 0.75)];

  return {
    box,
    // Shows a goal `done` of `total` steps up. The ribbon climbs from where it was last
    // seen here; a redraw while it climbs leaves it be.
    show({ id: goalId, done, total, from, ms = 1100, delay = 0, trail = false }) {
      goal = total ? Math.min(1, done / total) : 0;
      steps = total;
      const last = seen.get(goalId);
      seen.set(goalId, goal);
      box.classList.toggle('complete', goal >= 1);
      box.style.setProperty('--climb', goal.toFixed(3));
      drawWays(done);
      fit();
      if (!ms || calm()) { ribbon.jump(goal); return Promise.resolve(); }
      if (from === undefined && Math.abs((last ?? 0) - goal) < 0.001) { ribbon.keep(goal); return Promise.resolve(); }
      ribbon.jump(from ?? last ?? 0);
      let sparked = 0;
      return ribbon.travel(goal, ms, (point) => {
        const now = performance.now();
        if (!trail || now - sparked < 80) return;
        sparked = now;
        burst(sparks, ...inScene(point), { count: 4, reach: 26, time: 900, lift: 18 });
      }, delay);
    },
    // Sparks from the summit.
    crown() { burst(sparks, ...inScene(TEMPLE), { count: 34, reach: size.width * 0.34, time: 1700, lift: 30 }); },
  };
}
