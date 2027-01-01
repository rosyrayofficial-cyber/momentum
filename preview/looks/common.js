// Shared by the three looks: example tasks, and small sounds made on the spot. Nothing is saved.
// Each step comes with a smaller version of itself, for "Make it smaller".
export const TASKS = [
  { name: 'Send the investor update', due: 'Due tomorrow', line: 'This month we shipped the first version.', steps: [
    ['Write the biggest win since last time.', 'Open a blank email.'], ['Write what comes next.', 'Write one word about it.'], ['Write what you need.', 'Name one person to ask.'], ['Read it once.', 'Read the first line.'], ['Press send.', 'Add the addresses.']] },
  { name: 'Ship the landing page', due: 'Due Friday', line: 'Meals planned for you in two minutes.', steps: [
    ['Write the headline in one line.', 'Open the page file.'], ['Add one picture.', 'Find one picture.'], ['Add a sign-up button.', 'Write the button’s words.'], ['Publish the page.', 'Open your host.']] },
  { name: 'Email Sam about the internship', due: '', line: 'Hi Sam, is the internship still open?', steps: [
    ['Open a new email to Sam.', 'Find Sam’s address.'], ['Ask if the internship is open.', 'Write “Hi Sam”.'], ['Press send.', 'Read it once.']] },
  { name: 'Book the dentist', due: '', line: 'Hi, I’d like to book a check-up.', steps: [
    ['Find the dentist’s number.', 'Open your contacts.'], ['Call and pick a day.', 'Press the number.']] },
];

// Today's queue. The first one in it is what you're on.
export function day() {
  let queue;
  let progress;
  const reset = () => { queue = TASKS.map((_, i) => i); progress = TASKS.map(() => 0); };
  reset();
  return {
    reset,
    get task() { return TASKS[queue[0] ?? 0]; },
    get step() { return progress[queue[0]] ?? 0; },
    get of() { return this.task.steps.length; },
    get next() { return TASKS[queue[1]]?.name ?? ''; },
    get left() { return queue.length; },
    get queue() { return queue; },
    text(small) { return this.task.steps[this.step][small ? 1 : 0]; },
    skip() { queue.push(queue.shift()); },
    // Returns 'step' while the task goes on, 'task' when it is finished, 'day' after the last one.
    finishStep() {
      progress[queue[0]] += 1;
      if (progress[queue[0]] < this.of) return 'step';
      queue.shift();
      return queue.length ? 'task' : 'day';
    },
  };
}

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
