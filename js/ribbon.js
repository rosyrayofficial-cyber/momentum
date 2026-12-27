// The white silk ribbon that climbs the mountain, drawn along the route as far as you've got.

import { ROUTE } from './route.js';
import { calm } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attributes = {}) {
  const node = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}

const LONG = 1000;          // the path's length in dash units, whatever its real length
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export function createRibbon(art) {
  const stroke = (name) => {
    const path = svg('path', { d: ROUTE, class: name, pathLength: LONG });
    art.append(path);
    return path;
  };
  stroke('r-ahead');                                             // the way still to go, dotted
  const drawn = [stroke('r-halo'), stroke('r-glow'), stroke('r-silk')];
  const gleam = stroke('r-gleam');                               // a glint travelling up
  const tip = svg('g', { class: 'r-tip' });
  tip.append(svg('circle', { r: 58, class: 'r-tip-halo' }), svg('circle', { r: 15, class: 'r-tip-core' }));
  art.append(tip);

  let at = 0;
  let frame = 0;
  let glide = null;
  let target = 0;

  const point = (p) => drawn[2].getPointAtLength(drawn[2].getTotalLength() * p);

  function draw(p) {
    at = p;
    for (const path of drawn) {
      path.style.strokeDashoffset = (LONG * (1 - p)).toFixed(1);
      path.style.visibility = p > 0.001 ? 'visible' : 'hidden';
    }
    const { x, y } = point(p);
    tip.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
  }

  // The glint runs from the foot to the tip and starts again.
  function shimmer() {
    glide?.cancel();
    glide = null;
    const glint = at > 0.04 && !calm() && Boolean(gleam.animate);
    gleam.style.visibility = glint ? 'visible' : 'hidden';
    if (!glint) return;
    glide = gleam.animate([{ strokeDashoffset: 40 }, { strokeDashoffset: -LONG * at + 40 }],
      { duration: 1400 + at * 2200, iterations: Infinity, easing: 'ease-in-out' });
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  // Moves the ribbon from where it is to `to`. onStep hears where the tip is on the way.
  function travel(to, ms, onStep = () => {}, delay = 0) {
    stop();
    target = to;
    glide?.cancel();
    gleam.style.visibility = 'hidden';
    const from = at;
    return new Promise((resolve) => {
      let start = null;
      const move = (now) => {
        start ??= now;
        const t = ms ? Math.min(1, Math.max(0, now - start - delay) / ms) : 1;
        draw(from + (to - from) * ease(t));
        if (t > 0) onStep(point(at), at);
        if (t < 1) { frame = requestAnimationFrame(move); return; }
        frame = 0;
        shimmer();
        resolve();
      };
      if (!ms) move(0);
      else frame = requestAnimationFrame(move);
    });
  }

  function jump(p) {
    stop();
    draw(p);
    shimmer();
  }

  return {
    travel,
    point,
    jump,
    // Stay where we are, or carry on climbing, if that is already where p is.
    keep(p) {
      if (frame ? Math.abs(p - target) > 1e-4 : !glide || Math.abs(p - at) > 1e-4) jump(p);
    },
    get at() { return at; },
  };
}
