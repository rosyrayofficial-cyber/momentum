import { TASKS, day, $, wait, clock, calm, unlock, tick, hiss, clunk, ding } from '../common.js?v=2';

const NS = 'http://www.w3.org/2000/svg';
const land = $('land');
const route = $('route');
// Where the trail starts and the four stops, as shares of the sheet.
const POINTS = [[0.1, 0.9], [0.36, 0.77], [0.2, 0.57], [0.55, 0.5], [0.74, 0.34]];
const BENDS = [[0.14, 0.78, 0.26, 0.82], [0.48, 0.69, 0.1, 0.67], [0.3, 0.46, 0.44, 0.59], [0.68, 0.45, 0.58, 0.37]];

const today = day();
let busy = false;
let running = null;
let helping = false;
let W = 0;
let H = 0;

const walked = () => TASKS.length - today.left;                          // tasks finished
const nameAt = (stop) => TASKS[today.queue[stop - walked()]]?.name;      // what waits at a stop

// ---- The land: hills and a lake, drawn once with contour lines. ----
const grid = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
const ease = (t) => t * t * (3 - 2 * t);
function noise(x, y) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = ease(x - x0);
  const ty = ease(y - y0);
  const top = grid(x0, y0) * (1 - tx) + grid(x0 + 1, y0) * tx;
  const bottom = grid(x0, y0 + 1) * (1 - tx) + grid(x0 + 1, y0 + 1) * tx;
  return top * (1 - ty) + bottom * ty;
}
const hill = (u, v, cu, cv, spread) => Math.exp(-(((u - cu) ** 2 + (v - cv) ** 2) / spread));
function height(x, y) {
  const u = x / W;
  const v = y / H;
  const s = x / 118;
  const t = y / 118;
  return 0.34 * noise(s + 3, t + 7) + 0.16 * noise(s * 2.3, t * 2.3) + 0.05 * noise(s * 5, t * 5)
    + 0.62 * hill(u, v, 0.77, 0.3, 0.07) + 0.3 * hill(u, v, 0.08, 0.34, 0.035) - 0.34 * hill(u, v, 0.8, 0.74, 0.03);
}

function drawLand() {
  const ratio = Math.min(devicePixelRatio || 1, 3);
  land.width = W * ratio;
  land.height = H * ratio;
  const pen = land.getContext('2d');
  pen.scale(ratio, ratio);
  const cell = 4;
  const cols = Math.ceil(W / cell) + 1;
  const rows = Math.ceil(H / cell) + 1;
  const field = Array.from({ length: rows }, (_, r) => Float32Array.from({ length: cols }, (__, c) => height(c * cell, r * cell)));
  const WATER = 0.17;

  // Soft tints: water, meadow, then paler towards the top.
  const tint = document.createElement('canvas');
  tint.width = cols;
  tint.height = rows;
  const paint = tint.getContext('2d');
  const image = paint.createImageData(cols, rows);
  field.forEach((row, r) => row.forEach((h, c) => {
    const colour = h < WATER ? [176, 203, 196] : h < 0.36 ? [214, 216, 180] : h < 0.55 ? [234, 224, 192] : h < 0.78 ? [239, 229, 204] : [247, 241, 226];
    image.data.set([...colour, 255], (r * cols + c) * 4);
  }));
  paint.putImageData(image, 0, 0);
  pen.imageSmoothingEnabled = true;
  pen.drawImage(tint, 0, 0, cols * cell, rows * cell);

  // A faint survey grid.
  pen.strokeStyle = '#17302a1c';
  pen.lineWidth = 1;
  pen.beginPath();
  for (let x = 65; x < W; x += 65) { pen.moveTo(x, 0); pen.lineTo(x, H); }
  for (let y = 65; y < H; y += 65) { pen.moveTo(0, y); pen.lineTo(W, y); }
  pen.stroke();

  // Contour lines (marching squares).
  const EDGES = { 1: [[3, 2]], 2: [[2, 1]], 3: [[3, 1]], 4: [[0, 1]], 5: [[0, 3], [2, 1]], 6: [[0, 2]], 7: [[0, 3]], 8: [[0, 3]], 9: [[0, 2]], 10: [[0, 1], [3, 2]], 11: [[0, 1]], 12: [[3, 1]], 13: [[2, 1]], 14: [[3, 2]] };
  let number = 0;
  for (let level = WATER; level < 1.4; level += 0.055, number += 1) {
    const shore = number === 0;
    pen.strokeStyle = shore ? '#4d7c74' : number % 4 === 0 ? '#8a6f43' : '#a8926675';
    pen.lineWidth = shore ? 1.6 : number % 4 === 0 ? 1.4 : 0.8;
    pen.beginPath();
    for (let r = 0; r < rows - 1; r += 1) {
      for (let c = 0; c < cols - 1; c += 1) {
        const a = field[r][c];
        const b = field[r][c + 1];
        const d = field[r + 1][c];
        const e = field[r + 1][c + 1];
        const kind = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (e > level ? 2 : 0) | (d > level ? 1 : 0);
        if (!EDGES[kind]) continue;
        const between = (p, q) => (level - p) / (q - p);
        const at = (side) => {
          if (side === 0) return [(c + between(a, b)) * cell, r * cell];
          if (side === 1) return [(c + 1) * cell, (r + between(b, e)) * cell];
          if (side === 2) return [(c + between(d, e)) * cell, (r + 1) * cell];
          return [c * cell, (r + between(a, d)) * cell];
        };
        for (const [p, q] of EDGES[kind]) { pen.moveTo(...at(p)); pen.lineTo(...at(q)); }
      }
    }
    pen.stroke();
  }
  pen.fillStyle = '#3f6b63';
  pen.font = 'italic 500 12px Brico, sans-serif';
  pen.fillText('Later Lake', W * 0.74, H * 0.87);
}

// ---- The route and its stops. ----
const make = (name, attributes = {}, parent = route) => {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  parent.append(node);
  return node;
};
const at = (i) => [POINTS[i][0] * W, POINTS[i][1] * H];
let legs = [];
let me = null;

function label(parent, i) {
  const [x, y] = at(i + 1);
  const name = nameAt(i);
  const words = name.length > 24 ? `${name.slice(0, 23)}…` : name;
  const group = make('g', { class: 'flag' }, parent);
  const box = make('rect', { rx: 2, height: 24 }, group);
  const text = make('text', {}, group);
  text.textContent = words;
  const wide = text.getComputedTextLength() + 16;
  // Beside the stop: to the right if it fits, else to the left, else underneath.
  const right = x + 23 + wide <= W - 8;
  const under = !right && x - 23 - wide < 8;
  const left = under ? Math.max(8, Math.min(W - wide - 8, x - wide / 2)) : right ? x + 23 : x - 23 - wide;
  const top = under ? y + 22 : y - 12;
  box.setAttribute('x', left);
  box.setAttribute('y', top);
  box.setAttribute('width', wide);
  text.setAttribute('x', left + 8);
  text.setAttribute('y', top + 16.5);
  return group;
}

function stamp(i, animate) {
  const [x, y] = at(i + 1);
  const holder = make('g', { transform: `translate(${x} ${y - 24}) rotate(-9)` });
  const mark = make('g', { class: animate ? 'mark stamp' : 'mark' }, holder);
  make('rect', { x: -28, y: -11, width: 56, height: 22, rx: 3 }, mark);
  make('text', { y: 4.5 }, mark).textContent = 'DONE';
}

// How far along the current leg you are, from 0 to 1.
const share = () => (today.left ? today.step / today.of : 0);

function place(x, y) { me.style.transform = `translate(${x}px, ${y}px)`; }

function drawRoute() {
  route.setAttribute('viewBox', `0 0 ${W} ${H}`);
  route.replaceChildren();
  const behind = walked();
  legs = BENDS.map(([ax, ay, bx, by], i) => {
    const d = `M${at(i)} C${ax * W},${ay * H} ${bx * W},${by * H} ${at(i + 1)}`;
    make('path', { d, class: 'leg' });
    const solid = make('path', { d, class: 'walked' });
    const length = solid.getTotalLength();
    const part = i < behind ? 1 : i === behind ? share() : 0;
    solid.setAttribute('stroke-dasharray', `${length} ${length}`);
    solid.setAttribute('stroke-dashoffset', length * (1 - part));
    if (!part) solid.style.visibility = 'hidden';
    return { solid, length };
  });
  // One bead for each step of the task you're on.
  if (today.left) {
    const { solid, length } = legs[behind];
    for (let k = 1; k < today.of; k += 1) {
      const p = solid.getPointAtLength((length * k) / today.of);
      make('circle', { class: `bead${k <= today.step ? ' on' : ''}`, cx: p.x, cy: p.y, r: 4.5 });
    }
  }
  const [sx, sy] = at(0);
  make('circle', { cx: sx, cy: sy, r: 5, fill: '#17302a' });
  for (let i = 0; i < 4; i += 1) {
    const [x, y] = at(i + 1);
    const here = i === behind;
    const name = i < behind ? 'done' : nameAt(i);
    const group = make('g', { class: `stop${i < behind ? ' done' : ''}${here ? ' aim' : ''}`, tabindex: 0, role: 'button', 'aria-label': `Stop ${i + 1}: ${name}` });
    if (here) make('circle', { class: 'ring', cx: x, cy: y, r: 16 }, group);
    make('circle', { cx: x, cy: y, r: 15 }, group);
    make('text', { x, y: y + 4.5 }, group).textContent = i + 1;
    if (here) label(group, i);
    group.addEventListener('click', () => {
      unlock();
      tick();
      if (i <= behind) return;
      const old = group.querySelector('.flag');
      if (old) old.remove(); else label(group, i);
    });
    if (i < behind) stamp(i, false);
  }
  const [x, y] = at(4);
  make('path', { d: `M${x + 13},${y - 8} v-34 l24,8 -24,9`, fill: behind === 4 ? '#e4500b' : '#f7f1e1', stroke: '#17302a', 'stroke-width': 2, 'stroke-linejoin': 'round' });
  me = make('g', { class: 'me' });
  make('circle', { class: 'shadow', cx: 2, cy: 4, r: 11 }, me);
  make('circle', { class: 'dot', r: 10 }, me);
  if (behind === 4) { place(x + 19, y - 2); return; }
  if (!today.step) {                                     // at the trailhead, or beside the stop just finished
    const [px, py] = at(behind);
    place(px + (behind ? 19 : 0), py - (behind ? 2 : 0));
  } else {
    const p = legs[behind].solid.getPointAtLength(legs[behind].length * share());
    place(p.x, p.y);
  }
}

function draw() {
  const box = $('sheet').getBoundingClientRect();
  W = Math.round(box.width);
  H = Math.round(box.height);
  drawLand();
  drawRoute();
}

// ---- The card below. ----
function card() {
  helping = false;
  const over = !today.left;
  $('count').textContent = walked();
  $('stop').textContent = over ? 'Summit' : `Step ${today.step + 1} of ${today.of}`;
  $('due').textContent = over ? '' : today.task.due;
  $('step').textContent = over ? 'Day done. Enjoy the view.' : today.text(false);
  $('task').textContent = over ? 'Four tasks finished today.' : today.task.name;
  $('done').textContent = over ? 'Walk it again' : 'Done, walk on';
  $('help').textContent = 'Help me';
  $('inner').querySelector('.trio').hidden = over;
}

async function swap(change) {
  $('inner').classList.add('away');
  await wait(200);
  change?.();
  card();
  $('inner').classList.remove('away');
}

function stopTimer() {
  clearInterval(running);
  running = null;
  $('clock').hidden = true;
  $('timer').textContent = '5 min';
}

// Walking draws the trail behind you, from one share of the leg to the next.
function walk(leg, from, to) {
  return new Promise((done) => {
    const { solid, length } = legs[leg];
    solid.style.visibility = 'visible';
    const time = calm ? 1 : Math.max(600, (to - from) * 1600);
    let began = null;
    let steps = 0;
    const frame = (now) => {
      began ??= now;
      const t = ease(Math.min(1, (now - began) / time));
      const part = from + (to - from) * t;
      solid.setAttribute('stroke-dashoffset', length * (1 - part));
      const p = solid.getPointAtLength(length * part);
      place(p.x, p.y - Math.abs(Math.sin(t * Math.PI * 3)) * 6);
      if (Math.floor(t * 4) > steps) { steps = Math.floor(t * 4); hiss({ length: 0.04, gain: 0.12, above: 700 }); }
      if (t < 1) requestAnimationFrame(frame);
      else done();
    };
    requestAnimationFrame(frame);
  });
}

async function done() {
  if (busy) return;
  busy = true;
  stopTimer();
  if (!today.left) { today.reset(); await swap(); drawRoute(); busy = false; return; }
  const leg = walked();
  const from = share();
  const to = (today.step + 1) / today.of;
  const arriving = today.step + 1 === today.of;
  if (arriving) route.querySelector('.stop.aim .flag')?.remove();
  await walk(leg, from, to);
  clunk();
  if (arriving) { stamp(leg, true); ding(0.15); await wait(700); }
  today.finishStep();
  await swap(drawRoute);
  busy = false;
}

$('done').addEventListener('click', () => { unlock(); done(); });
$('skip').addEventListener('click', () => {
  unlock();
  tick();
  if (busy) return;
  stopTimer();
  if (today.left < 2) { $('task').textContent = 'This is the last stop. It can wait until you’re ready.'; return; }
  swap(() => { today.skip(); drawRoute(); });
});
$('help').addEventListener('click', () => {
  unlock();
  tick();
  if (busy) return;
  if (helping) { card(); return; }
  helping = true;
  $('help').textContent = 'Back';
  $('step').textContent = `“${today.task.line}”`;
  $('task').textContent = 'A first line you can use.';
});
// The step stays on screen, with the time under it.
$('timer').addEventListener('click', () => {
  unlock();
  tick();
  if (busy) return;
  if (running) { stopTimer(); return; }
  let left = 300;
  $('clock').textContent = clock(left);
  $('clock').hidden = false;
  $('timer').textContent = 'Stop';
  running = setInterval(() => { left -= 1; $('clock').textContent = clock(left); if (left <= 0) { stopTimer(); ding(); } }, 1000);
});

let resizing = null;
new ResizeObserver(() => {
  clearTimeout(resizing);
  resizing = setTimeout(() => {
    const box = $('sheet').getBoundingClientRect();
    if (Math.abs(box.width - W) > 2 || Math.abs(box.height - H) > 2) draw();
  }, 120);
}).observe($('sheet'));
document.fonts.ready.then(() => { card(); draw(); });
