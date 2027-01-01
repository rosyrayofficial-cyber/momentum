import { day, $, wait, clock, unlock, tick, clunk, ding } from '../common.js?v=2';

const THEMES = ['orange', 'ink', 'paper'];
const COLOURS = { orange: '#ff5a1f', ink: '#120c08', paper: '#f4ead8' };
const today = day();
let colour = 0;
let small = false;
let busy = false;
let running = null;

// The words fill whatever room they have.
function fit() {
  const title = $('step');
  const timing = $('clock').hidden ? 0 : $('clock').offsetHeight + 12;
  const room = $('stage').clientHeight - 12 - timing;
  let low = 24;
  let high = 100;               // any bigger and short lines break one word at a time
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    title.style.fontSize = `${middle}px`;
    if (title.scrollHeight <= room && title.scrollWidth <= title.clientWidth) low = middle;
    else high = middle;
  }
  title.style.fontSize = `${low}px`;
}

function words(text) {
  const title = $('step');
  title.classList.add('out');
  const list = text.split(' ');
  // The last two short words stay together, so one never sits alone on the last line.
  if (list.length > 2 && `${list.at(-2)} ${list.at(-1)}`.length <= 11) list.splice(-2, 2, `${list.at(-2)} ${list.at(-1)}`);
  title.replaceChildren(...list.flatMap((word, i) => {
    const outer = document.createElement('span');
    const inner = document.createElement('span');
    outer.className = 'w';
    inner.textContent = word.toUpperCase();
    inner.style.transitionDelay = `${i * 55}ms`;
    outer.append(inner);
    return [outer, ' '];
  }));
  fit();
  void title.offsetWidth;
  title.classList.remove('out');
}

function render() {
  const theme = THEMES[colour % THEMES.length];
  document.body.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = COLOURS[theme];
  $('task').textContent = today.task.name;
  $('due').textContent = today.task.due;
  $('num').textContent = today.step + 1;
  $('of').textContent = today.of;
  $('blocks').replaceChildren(...Array.from({ length: today.of }, (_, i) => Object.assign(document.createElement('i'), { className: i < today.step ? 'on' : '' })));
  $('smaller').textContent = small ? 'Full step' : 'Make it smaller';
  words(today.text(small));
}

function stopTimer() {
  clearInterval(running);
  running = null;
  $('clock').hidden = true;
  $('timer').textContent = '5 min';
}

// The step stays on screen, with the time under it.
function startTimer() {
  let left = 300;
  const show = () => { $('clock').textContent = clock(left); };
  show();
  $('clock').hidden = false;
  fit();
  $('timer').textContent = 'Stop';
  running = setInterval(() => { left -= 1; show(); if (left <= 0) { stopTimer(); ding(); fit(); } }, 1000);
}

async function celebrate(word, under, allDone) {
  const slam = $('slam');
  $('slam-word').textContent = word;
  $('slam-under').textContent = under;
  $('again').hidden = !allDone;
  slam.hidden = false;
  void slam.offsetWidth;
  slam.classList.add('in');
  await wait(330);
  ding();
}

async function clearSlam() {
  const slam = $('slam');
  slam.classList.add('leave');
  await wait(400);
  slam.hidden = true;
  slam.classList.remove('in', 'leave');
}

async function done() {
  if (busy) return;
  busy = true;
  stopTimer();
  const name = today.task.name;
  const result = today.finishStep();
  small = false;
  clunk();
  if (result === 'step') {                    // next step: the words leave and the next ones arrive
    await wait(160);
    knobTo(0);
    render();
    tick(0.05);
    busy = false;
    return;
  }
  if (result === 'day') { await celebrate('All.', 'Four things finished. Day done.', true); return; }
  await celebrate('Done.', name, false);      // a whole task: the big one, and a new colour
  await wait(900);
  colour += 1;
  knobTo(0);
  render();
  await clearSlam();
  busy = false;
}

// The slider: drag the block to the far side. A tap only shows which way it goes.
const knob = $('knob');
const slider = $('slider');
let from = 0;
let x = 0;
let dragging = false;
let moved = false;
let notch = 0;
const reach = () => slider.clientWidth - knob.offsetWidth - 10;

function knobTo(value) {
  x = value;
  knob.style.transform = `translateX(${x}px)`;
  $('trail').style.width = x > 1 ? `${x + knob.offsetWidth / 2}px` : '0';
}

knob.addEventListener('pointerdown', (event) => {
  unlock();
  if (busy) return;
  knob.setPointerCapture(event.pointerId);
  slider.classList.remove('back-home');
  dragging = true;
  moved = false;
  from = event.clientX - x;
});
knob.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  const next = Math.max(0, Math.min(reach(), event.clientX - from));
  if (Math.abs(next - x) > 2) moved = true;
  knobTo(next);
  const step = Math.floor((next / reach()) * 8);
  if (step !== notch) { notch = step; tick(); }
});
async function release() {
  if (!dragging) return;
  dragging = false;
  if (x > reach() * 0.75) { knobTo(reach()); done(); return; }
  slider.classList.add('back-home');
  if (!moved) { knobTo(56); await wait(220); }
  knobTo(0);
}
knob.addEventListener('pointerup', release);
knob.addEventListener('pointercancel', release);
knob.addEventListener('click', (event) => { if (event.detail === 0) { unlock(); done(); } });     // keyboard

$('smaller').addEventListener('click', () => { unlock(); tick(); stopTimer(); small = !small; render(); });
$('timer').addEventListener('click', () => { unlock(); tick(); if (running) { stopTimer(); render(); } else startTimer(); });
$('skip').addEventListener('click', () => { unlock(); tick(); stopTimer(); today.skip(); colour += 1; small = false; render(); });
$('help').addEventListener('click', () => { unlock(); tick(); $('on').textContent = today.text(small).toUpperCase(); $('quote').textContent = `“${today.task.line}”`; $('insert').hidden = false; });
$('close').addEventListener('click', () => { $('insert').hidden = true; });
$('again').addEventListener('click', async () => { today.reset(); colour = 0; small = false; knobTo(0); render(); await clearSlam(); busy = false; });
addEventListener('resize', fit);
document.fonts.ready.then(render);
