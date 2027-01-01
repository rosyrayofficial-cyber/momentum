import { day, $, wait, clock, unlock, tick, tone, clunk, ding } from '../common.js?v=2';

const today = day();
let small = false;
let helping = false;
let minutes = 5;
let running = null;
let busy = false;
let writing = 0;

const title = $('step');

// The screen types its words out, like a little machine.
async function type(text) {
  const mine = ++writing;
  title.classList.add('typing');
  title.textContent = '';
  for (let i = 1; i <= text.length; i += 1) {
    if (mine !== writing) return;
    title.textContent = text.slice(0, i);
    if (i % 3 === 0) tick();
    await wait(16);
  }
  if (mine === writing) title.classList.remove('typing');
}

function segments(on, of, now) {
  $('segments').replaceChildren(...Array.from({ length: of }, (_, i) => Object.assign(document.createElement('i'), { className: i < on ? 'on' : i === now ? 'now' : '' })));
}

function render() {
  helping = false;
  $('help').classList.remove('on');
  $('smaller').classList.toggle('on', small);
  $('state').textContent = `Step ${today.step + 1}/${today.of}`;
  segments(today.step, today.of, today.step);
  $('due').textContent = today.task.due;
  $('task').textContent = today.task.name;
  $('next').textContent = today.next || 'nothing. Last one.';
  return type(today.text(small));
}

// The ring: one mark for each minute.
const NS = 'http://www.w3.org/2000/svg';
const angle = (minute) => -135 + ((minute - 1) / 24) * 270;
const marks = Array.from({ length: 25 }, (_, i) => {
  const line = document.createElementNS(NS, 'line');
  const radians = (angle(i + 1) * Math.PI) / 180;
  line.setAttribute('x1', 93 * Math.sin(radians));
  line.setAttribute('y1', -93 * Math.cos(radians));
  line.setAttribute('x2', 104 * Math.sin(radians));
  line.setAttribute('y2', -104 * Math.cos(radians));
  $('ticks').append(line);
  return line;
});

function light(count) { marks.forEach((mark, i) => mark.classList.toggle('on', i < count)); }

function setMinutes(value, sound = true) {
  const next = Math.max(1, Math.min(25, value));
  if (next !== minutes && sound) tick();
  minutes = next;
  $('minutes').textContent = minutes;
  $('knob').style.transform = `rotate(${angle(minutes)}deg)`;
  $('dial').setAttribute('aria-valuenow', minutes);
  light(minutes);
}

// One orange control at a time: Start while waiting, Done while the time runs.
function lit(timing) {
  $('cap').classList.toggle('idle', !timing);
  $('done').classList.toggle('quiet', !timing);
  $('screen').classList.toggle('timing', timing);
  $('clock').hidden = !timing;
  $('led').classList.toggle('blink', timing);
  $('cap-word').textContent = timing ? 'stop' : 'start';
}

function stopTimer() {
  if (!running) return;
  clearInterval(running);
  running = null;
  lit(false);
  setMinutes(minutes, false);
}

function startTimer() {
  let left = minutes * 60;
  $('clock').textContent = clock(left);
  lit(true);
  clunk();
  running = setInterval(() => {
    left -= 1;
    $('clock').textContent = clock(left);
    light(Math.ceil(left / 60));
    if (left <= 0) { stopTimer(); ding(); }
  }, 1000);
}

function press() {
  if (running) stopTimer(); else startTimer();
}

const dial = $('dial');
let turning = false;
let turned = false;
let began = null;
function point(event) {
  const box = dial.getBoundingClientRect();
  const dx = event.clientX - (box.left + box.width / 2);
  const dy = event.clientY - (box.top + box.height / 2);
  const degrees = (Math.atan2(dx, -dy) * 180) / Math.PI;
  return Math.round(1 + ((Math.max(-135, Math.min(135, degrees)) + 135) / 270) * 24);
}
dial.addEventListener('pointerdown', (event) => {
  unlock();
  turning = true;
  turned = false;
  began = [event.clientX, event.clientY];
  dial.setPointerCapture(event.pointerId);
});
dial.addEventListener('pointermove', (event) => {
  if (!turning || running) return;
  if (!turned && Math.hypot(event.clientX - began[0], event.clientY - began[1]) < 7) return;
  turned = true;
  setMinutes(point(event));
});
dial.addEventListener('pointerup', (event) => {
  if (!turning) return;
  turning = false;
  if (turned) return;
  const box = dial.getBoundingClientRect();
  const distance = Math.hypot(event.clientX - (box.left + box.width / 2), event.clientY - (box.top + box.height / 2));
  if (distance < box.width * 0.24) press();               // the black button in the middle
  else if (!running) setMinutes(point(event));            // a tap on the ring
});
dial.addEventListener('pointercancel', () => { turning = false; });
$('cap').addEventListener('click', (event) => { if (event.detail === 0) { unlock(); press(); } });     // keyboard
dial.addEventListener('keydown', (event) => {
  const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
  if (step && !running) { event.preventDefault(); unlock(); setMinutes(minutes + step); }
});

// Finishing prints a slip, which tears off and drops away. A whole task gets the longer print.
async function done() {
  if (busy) return;
  busy = true;
  stopTimer();
  writing += 1;
  title.classList.remove('typing');
  const text = today.text(small);
  const name = today.task.name;
  const of = today.of;
  const result = today.finishStep();
  const whole = result !== 'step';
  const slip = $('slip');
  const now = new Date();
  title.textContent = '';
  slip.querySelector('b').textContent = whole ? '✓ Task done' : '✓ Done';
  $('slip-text').textContent = whole ? name : text;
  $('slip-time').textContent = `${whole ? `${of} steps` : name} · ${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
  segments(whole ? of : today.step, of, -1);
  slip.classList.remove('fall');
  slip.hidden = false;
  clunk();
  const clicks = whole ? 14 : 6;
  for (let i = 0; i < clicks; i += 1) tone(1500 + (i % 2) * 320, { type: 'square', length: 0.028, gain: 0.035, delay: 0.1 + i * 0.043 });
  ding(whole ? 0.75 : 0.35);
  await wait(whole ? 1700 : 850);
  slip.classList.add('fall');
  await wait(480);
  slip.hidden = true;
  small = false;
  if (result === 'day') {
    $('state').textContent = 'Day done';
    segments(4, 4, -1);
    $('due').textContent = '';
    $('task').textContent = 'Four tasks printed.';
    $('next').textContent = 'press Done to start over';
    await type('That’s all four. Close me and go.');
    today.reset();
  } else await render();
  busy = false;
}

$('done').addEventListener('click', () => { unlock(); done(); });
$('later').addEventListener('click', () => { unlock(); tick(); if (busy) return; stopTimer(); today.skip(); small = false; render(); });
$('smaller').addEventListener('click', () => { unlock(); tick(); if (busy) return; small = !small; render(); });
$('help').addEventListener('click', () => {
  unlock();
  tick();
  if (busy) return;
  if (helping) { render(); return; }
  helping = true;
  $('help').classList.add('on');
  $('state').textContent = 'Try this';
  type(`“${today.task.line}”`);
});

document.fonts.ready.then(() => { setMinutes(5, false); lit(false); render(); });
