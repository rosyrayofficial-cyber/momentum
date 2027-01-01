// Shared by the three looks: example tasks, and small sounds made on the spot. Nothing is saved.
export const TASKS = [
  { name: 'Send the investor update', step: 'Write the biggest win since last time.', small: 'Open a blank email.', of: 5, due: 'Due tomorrow', line: 'This month we shipped the first version.' },
  { name: 'Ship the landing page', step: 'Write the headline in one line.', small: 'Open the page file.', of: 4, due: 'Due Friday', line: 'Meals planned for you in two minutes.' },
  { name: 'Email Sam about the internship', step: 'Open a new email to Sam.', small: 'Find Sam’s address.', of: 3, due: '', line: 'Hi Sam, is the internship still open?' },
  { name: 'Book the dentist', step: 'Find the dentist’s number.', small: 'Open your contacts.', of: 2, due: '', line: 'Hi, I’d like to book a check-up.' },
];

export const $ = (id) => document.getElementById(id);
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = (ms) => new Promise((done) => { setTimeout(done, calm ? Math.min(ms, 60) : ms); });
export const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

let ctx = null;
// Phones only allow sound after a touch, so every touch handler calls this first.
export function unlock() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return null;
  ctx ??= new Audio();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function envelope(node, gain, start, length) {
  const level = ctx.createGain();
  level.gain.setValueAtTime(gain, start);
  level.gain.exponentialRampToValueAtTime(0.0001, start + length);
  node.connect(level).connect(ctx.destination);
}

export function tone(from, { to = from, type = 'sine', length = 0.12, gain = 0.2, delay = 0 } = {}) {
  if (!ctx) return;
  const start = ctx.currentTime + delay;
  const note = ctx.createOscillator();
  note.type = type;
  note.frequency.setValueAtTime(from, start);
  note.frequency.exponentialRampToValueAtTime(to, start + length);
  envelope(note, gain, start, length);
  note.start(start);
  note.stop(start + length);
}

export function hiss({ length = 0.015, gain = 0.2, above = 2500, delay = 0 } = {}) {
  if (!ctx) return;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = above;
  source.connect(filter);
  envelope(filter, gain, ctx.currentTime + delay, length);
  source.start(ctx.currentTime + delay);
}

export const tick = (delay = 0) => hiss({ length: 0.012, gain: 0.22, above: 3500, delay });
export const clunk = () => { tone(150, { to: 55, type: 'triangle', length: 0.16, gain: 0.5 }); hiss({ length: 0.03, gain: 0.18, above: 900 }); };
export const ding = (delay = 0) => { tone(880, { length: 0.35, gain: 0.16, delay }); tone(1318, { length: 0.6, gain: 0.12, delay: delay + 0.09 }); };
