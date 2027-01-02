// The talking screen and the timer grow out of the button you tapped, and shrink back into it.
// The button's circle opens into the screen, the light or the ring flies out of it, and the words
// follow. It arrives just after the first screen; until then screens simply change.

import { $, screenName, useMover } from './ui.js?v=49';

const EASE = 'cubic-bezier(.32, .72, 0, 1)';
let running = [];
let after = null;                // what to tidy once the movement is over

const GROWS = ['voice', 'focus'];
const BEHIND = ['now', 'tasks', 'settings', 'intro'];
// Where each folds back to: the button it came from, on the screen you return to.
const FOLDS_INTO = { voice: { now: '#tell-now button', tasks: '#tell-tasks button' }, focus: { now: '#start .dot' } };

let tapped = null;               // the last button pressed: { box, at }
document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button) tapped = { box: button.getBoundingClientRect(), at: performance.now() };
}, true);

// The circle a screen grows from: a button, or else low in the middle, where the thumb is.
const spot = (box) => (box?.width
  ? [box.left + box.width / 2, box.top + box.height / 2, Math.min(box.width, box.height) / 2]
  : [window.innerWidth / 2, window.innerHeight - 70, 28]);

function journey(screen, [x, y, r]) {
  const area = screen.getBoundingClientRect();
  const across = x - area.left;
  const down = y - area.top;
  const far = Math.hypot(Math.max(across, area.width - across), Math.max(down, area.height - down));
  const light = screen.querySelector('.orb:not([hidden]), .dial');
  const steps = [[screen, [{ clipPath: `circle(${r}px at ${across}px ${down}px)` }, { clipPath: `circle(${far}px at ${across}px ${down}px)` }], { duration: 620, easing: EASE }]];
  const rest = [...screen.children].flatMap((node) => (light && node !== light && node.contains(light) ? [...node.children] : [node]));
  for (const node of rest) {
    if (node === light || node.hidden) continue;
    steps.push([node, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 180, easing: EASE, fill: 'backwards' }]);
  }
  const box = light?.getBoundingClientRect();
  if (box?.width) {
    const from = `translate(${x - box.left - box.width / 2}px, ${y - box.top - box.height / 2}px) scale(${(2 * r) / box.width})`;
    steps.push([light, [{ transform: from }, { transform: 'none' }], { duration: 700, easing: EASE }]);
  }
  return steps;
}

// Ends anything still moving, and tidies up after it.
function settle() {
  for (const move of running) move.cancel();
  running = [];
  const tidy = after;
  after = null;
  tidy?.();
}

function start(moves, done) {
  running = moves;
  after = done;
  Promise.all(moves.map((move) => move.finished)).then(() => { if (running === moves) settle(); }, () => {});
}

// Out of the button, over the screen it was on.
function growOut(from, name, tabs) {
  const screen = $(`screen-${name}`);
  const under = $(`screen-${from}`);
  screen.classList.add('over');
  under.classList.add('under');
  under.inert = true;
  $('tabs').hidden = false;                 // it stays behind until it is covered
  const box = tapped && performance.now() - tapped.at < 1500 ? tapped.box : null;
  start(journey(screen, spot(box)).map(([node, frames, how]) => node.animate(frames, how)), () => {
    screen.classList.remove('over');
    under.classList.remove('under');
    under.inert = false;
    under.hidden = screenName() !== from;
    $('tabs').hidden = !tabs;
  });
}

// And back into it.
function foldBack(from, name) {
  const screen = $(`screen-${from}`);
  screen.classList.add('over');
  screen.inert = true;
  const target = FOLDS_INTO[from][name];
  const to = spot(target && document.querySelector(target)?.getBoundingClientRect());
  start(journey(screen, to).map(([node, frames, how]) => node.animate([...frames].reverse(),
    { ...how, duration: node === screen ? 480 : 260, delay: 0, fill: 'forwards' })), () => {
    screen.classList.remove('over');
    screen.inert = false;
    screen.hidden = screenName() !== from;
  });
}

useMover({
  settle,
  plan: (from, to) => (GROWS.includes(to) && BEHIND.includes(from) ? growOut : GROWS.includes(from) && BEHIND.includes(to) ? foldBack : null),
  move: (how, from, to, tabs) => how(from, to, tabs),
});
