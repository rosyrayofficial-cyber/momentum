import { TASKS, $, wait, clock, unlock, tick, clunk, ding } from '../common.js?v=1';

const THEMES = ['orange', 'ink', 'paper'];
const COLOURS = { orange: '#ff5a1f', ink: '#120c08', paper: '#f4ead8' };
let index = 0;
let small = false;
let busy = false;
let running = null;

const task = () => TASKS[index % TASKS.length];

// The words fill whatever room they have.
function fit() {
  const title = $('step');
  const room = $('stage').clientHeight - 12;
  let low = 30;
  let high = title.classList.contains('digits') ? 260 : 150;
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
  title.classList.remove('digits');
  title.replaceChildren(...text.split(' ').flatMap((word, i) => {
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
  const theme = THEMES[index % THEMES.length];
  document.body.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = COLOURS[theme];
  $('task').textContent = task().name;
  $('due').textContent = task().due;
  $('num').textContent = '1';
  $('of').textContent = task().of;
  $('next').textContent = TASKS[(index + 1) % TASKS.length].name;
  $('smaller').textContent = small ? 'Full step' : 'Make it smaller';
  words(small ? task().small : task().step);
}

function stopTimer() {
  clearInterval(running);
  running = null;
  $('timer').textContent = '5 minutes';
}

function startTimer() {
  let left = 300;
  const title = $('step');
  const show = () => { title.textContent = clock(left); };
  title.classList.add('digits');
  show();
  fit();
  $('timer').textContent = 'Stop';
  running = setInterval(() => { left -= 1; show(); if (left <= 0) { stopTimer(); ding(); words(task().step); } }, 1000);
}

async function finish(allDone) {
  const slam = $('slam');
  $('slam-word').textContent = allDone ? 'All.' : 'Done.';
  $('slam-under').textContent = allDone ? 'Four things finished. Day done.' : task().name;
  $('again').hidden = !allDone;
  slam.hidden = false;
  void slam.offsetWidth;
  slam.classList.add('in');
  clunk();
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
  const last = index % TASKS.length === TASKS.length - 1;
  await finish(last);
  if (last) return;
  await wait(900);
  index += 1;
  small = false;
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
const reach = () => slider.clientWidth - knob.offsetWidth - 6;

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
$('skip').addEventListener('click', () => { unlock(); tick(); stopTimer(); index += 1; small = false; render(); });
$('help').addEventListener('click', () => { unlock(); tick(); $('quote').textContent = `“${task().line}”`; $('insert').hidden = false; });
$('close').addEventListener('click', () => { $('insert').hidden = true; });
$('again').addEventListener('click', async () => { index = 0; small = false; knobTo(0); render(); await clearSlam(); busy = false; });
addEventListener('resize', () => { if (!running) render(); });
document.fonts.ready.then(render);
