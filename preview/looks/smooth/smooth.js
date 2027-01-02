// The app as it could look and move. Example tasks; nothing is saved or sent anywhere.
import { TASKS, $, wait, clock, calm, unlock, tone } from '../common.js?v=2';

const EASE = 'cubic-bezier(.32,.72,0,1)';
const ICONS = ['mail', 'web', 'mail', 'phone'];
const MINUTES = [[5, 3, 2, 2, 1], [5, 10, 10, 5], [2, 3, 1], [2, 5]];   // Atlas's guess for each step
const tasks = TASKS.map((task, i) => ({ id: i, name: task.name, due: task.due, line: task.line, steps: task.steps, mins: MINUTES[i], done: 0, icon: ICONS[i], hue: i }));
let open = tasks.map((task) => task.id);               // what's left, next one first
const finished = [];
let small = false;
let busy = false;
let stepsWeek = 14;

const byId = (id) => tasks.find((task) => task.id === id);
const current = () => byId(open[0]);
const minutes = (task = current()) => (!task ? 5 : small && task === current() ? 1 : task.mins[task.done] ?? 5);
const stepKey = () => (current() ? `${current().id}:${current().done}` : null);

// Soft sounds, nothing mechanical.
const chime = () => { tone(660, { length: 0.18, gain: 0.07 }); tone(990, { length: 0.3, gain: 0.06, delay: 0.07 }); };
const bloom = () => [523, 659, 784, 1047].forEach((note, i) => tone(note, { length: 0.6, gain: 0.06, delay: i * 0.08 }));
const soft = () => tone(420, { to: 520, length: 0.07, gain: 0.05 });

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  svg.append(use);
  return svg;
};

// ---- Lists. Rows glide to their new places instead of jumping. ----
function gauge(task) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 30 30');
  svg.classList.add('gauge');
  for (const name of ['', 'fill']) {
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    ring.setAttribute('cx', 15);
    ring.setAttribute('cy', 15);
    ring.setAttribute('r', 12);
    if (name) { ring.classList.add(name); ring.style.strokeDashoffset = 75.4 * (1 - task.done / task.steps.length); }
    svg.append(ring);
  }
  return svg;
}

function row(task, isDone) {
  const item = el('li');
  item.dataset.key = task.id;
  const button = el('button', 'row');
  button.type = 'button';
  const badge = el('span', `badge h${task.hue % 4}`);
  badge.append(icon(task.icon));
  const text = el('span', 'row-text');
  const note = isDone ? 'Done today' : [task.due, `${task.steps.length - task.done} ${task.steps.length - task.done === 1 ? 'step' : 'steps'} left`].filter(Boolean).join(', ');
  text.append(el('b', '', task.name), el('span', '', note));
  button.append(badge, text);
  if (isDone) { const tick = el('span', 'tick'); tick.append(icon('check')); button.append(tick); } else button.append(gauge(task));
  button.addEventListener('click', () => { soft(); if (!isDone) openTask(task); });
  item.append(button);
  return item;
}

function fill(list, items, emptyText) {
  const before = new Map([...list.children].map((node) => [node.dataset.key, node.getBoundingClientRect().top]));
  list.replaceChildren(...items);
  if (!items.length) list.append(el('li', 'empty', emptyText));
  if (calm || !list.closest('.screen').classList.contains('on')) return;
  for (const node of items) {
    const old = before.get(node.dataset.key);
    if (old === undefined) {
      if (before.size) node.animate([{ opacity: 0, transform: 'translateY(-10px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: EASE });
      continue;
    }
    const move = old - node.getBoundingClientRect().top;
    if (move) node.animate([{ transform: `translateY(${move}px)` }, { transform: 'none' }], { duration: 520, easing: EASE });
  }
}

let showing = 'open';
function lists() {
  fill($('today'), open.slice(1, 4).map((id) => row(byId(id))), 'Nothing else today.');
  const items = showing === 'open' ? open.map((id) => row(byId(id))) : finished.map((task) => row(task, true));
  fill($('list'), items, showing === 'open' ? 'Nothing to do. Add what comes up.' : 'Nothing finished yet today.');
  const older = [{ id: 90, name: 'Set up the sign-up page', icon: 'web', hue: 1 }, { id: 91, name: 'Talk to five students', icon: 'phone', hue: 2 }];
  fill($('finished'), [...finished, ...older].map((task) => {
    const node = row({ due: '', steps: [], done: 0, ...task }, true);
    if (task.id >= 90) node.querySelector('.row-text span').textContent = 'Earlier this week';
    return node;
  }), '');
}

// ---- Home. ----
function paint() {
  const task = current();
  if (!task) {
    $('count').textContent = 'All done';
    $('step').textContent = 'That’s today. Go enjoy it.';
    $('bars').replaceChildren();
    $('pill').hidden = true;
    $('actions').hidden = true;
    endTimer();
    return;
  }
  $('actions').hidden = false;
  $('pill').hidden = false;
  $('count').textContent = `Step ${task.done + 1} of ${task.steps.length}, about ${minutes(task)} min`;
  if (timing && timing !== stepKey()) endTimer();        // a timer belongs to one step
  else tickTimer();
  $('step').textContent = task.steps[task.done][small ? 1 : 0];
  $('name').textContent = task.due ? `${task.name}, ${task.due.toLowerCase()}` : task.name;
  const bars = $('bars');
  if (bars.dataset.task !== String(task.id) || bars.children.length !== task.steps.length) {
    bars.dataset.task = task.id;
    bars.replaceChildren(...task.steps.map(() => el('i')));
    void bars.offsetWidth;
  }
  [...bars.children].forEach((bar, i) => bar.classList.toggle('on', i < task.done));
}

// The words lift away and the next ones settle in.
async function swapHero(change, gone) {
  const box = $('swap');
  if (!calm && !gone) await box.animate([{ opacity: 1, transform: 'none', filter: 'blur(0)' }, { opacity: 0, transform: 'translateY(-16px)', filter: 'blur(8px)' }], { duration: 190, easing: 'ease-in', fill: 'forwards' }).finished;
  change?.();
  paint();
  box.getAnimations().forEach((animation) => animation.cancel());
  if (!calm) box.animate([{ opacity: 0, transform: 'translateY(22px)', filter: 'blur(8px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 520, easing: EASE });
}

function ripple() {
  if (calm) return;
  const box = $('done').querySelector('span').getBoundingClientRect();
  if (!box.width) return;
  const ring = el('i', 'ripple');
  Object.assign(ring.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  document.body.append(ring);
  ring.animate([{ transform: 'scale(1)', opacity: 0.8 }, { transform: 'scale(5)', opacity: 0 }], { duration: 700, easing: EASE }).finished.then(() => ring.remove());
}

async function done() {
  const task = current();
  if (!task || busy) return;
  busy = true;
  ripple();
  if (timing) endTimer();
  task.done += 1;
  small = false;
  stepsWeek += 1;
  if (task.done < task.steps.length) {
    chime();
    await swapHero();
    lists();
  } else {                                               // a whole task: a moment for it
    bloom();
    [...$('bars').children].forEach((bar) => bar.classList.add('on'));
    await $('swap').animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.94)', filter: 'blur(8px)' }], { duration: calm ? 1 : 220, fill: 'forwards' }).finished;
    $('tickmark').classList.add('show');
    await wait(1100);
    $('tickmark').classList.remove('show');
    open.shift();
    finished.unshift(task);
    toast(`${task.name}: done`);
    await swapHero(null, true);
    lists();
  }
  weekly();
  busy = false;
}

let toastTimer = null;
function toast(words) {
  $('toast').textContent = words;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2200);
}

// ---- Screens and sheets. ----
const ORDER = ['home', 'tasks', 'you'];
let came = 'home';                                      // where the chat's back button returns to
function go(name) {
  for (const screen of document.querySelectorAll('.screen')) screen.classList.toggle('on', screen.id === `s-${name}`);
  const at = ORDER.indexOf(name);                       // the chat has no tab: the bar steps aside
  document.querySelector('.tabs').classList.toggle('away', at < 0);
  if (at >= 0) {
    came = name;
    for (const tab of document.querySelectorAll('.tabs button')) tab.toggleAttribute('aria-current', false);
    document.querySelector(`.tabs button[data-go="${name}"]`).setAttribute('aria-current', 'page');
    $('thumb').style.transform = `translateX(${at * 100}%)`;
  }
  document.querySelector('meta[name="theme-color"]').content = name === 'home' ? '#1c0a05' : '#f2f2f5';
  if (name === 'you') drawChart();
  if (name === 'atlas') scrollChat();
}

let sheet = null;
function openSheet(name) {
  closeSheet();
  sheet = $(`sheet-${name}`);
  sheet.inert = false;
  sheet.classList.add('on');
  $('shade').classList.add('on');
}
function closeSheet() {
  if (!sheet) return;
  sheet.classList.remove('on');
  sheet.inert = true;
  sheet.style.transform = '';
  $('shade').classList.remove('on');
  document.activeElement?.blur();
  sheet = null;
}
// Pull a sheet down to put it away.
for (const node of document.querySelectorAll('.sheet')) {
  let from = null;
  node.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button, input, blockquote') || node.scrollTop > 0) return;
    from = event.clientY;
    node.setPointerCapture(event.pointerId);
    node.style.transition = 'none';
  });
  node.addEventListener('pointermove', (event) => { if (from !== null) node.style.transform = `translateY(${Math.max(0, event.clientY - from)}px)`; });
  const release = (event) => {
    if (from === null) return;
    const pulled = event.clientY - from;
    from = null;
    node.style.transition = '';
    node.style.transform = '';
    if (pulled > 90) closeSheet();
  };
  node.addEventListener('pointerup', release);
  node.addEventListener('pointercancel', release);
}

function taskSheet(task) {
  $('task-name').textContent = task.name;
  $('task-due').textContent = [task.due, 'Times are Atlas’s guess'].filter(Boolean).join('. ');
  $('task-focus').textContent = `Focus ${minutes(task)} min`;
  $('task-steps').replaceChildren(...task.steps.map(([words, tiny], i) => {
    const item = el('li');
    const button = el('button', i < task.done ? 'was' : i === task.done ? 'now' : '');
    button.type = 'button';
    const dot = el('i');
    dot.append(icon('check'));
    const now = i === task.done && small && task === current();
    button.append(dot, el('span', '', now ? tiny : words), el('em', '', `${now ? 1 : task.mins[i] ?? 5} min`));
    button.addEventListener('click', async () => {
      if (i !== task.done || busy) return;
      if (task !== current()) { open = [task.id, ...open.filter((id) => id !== task.id)]; small = false; }
      paint();
      closeSheet();
      go('home');
      await wait(250);
      done();
    });
    item.append(button);
    return item;
  }));
  $('smaller').textContent = small && task === current() ? 'Full step' : 'Make it smaller';
}
let shown = null;
function openTask(task) { shown = task; taskSheet(task); openSheet('task'); }

// ---- Full screens grow out of the button you tapped, and shrink back into it. ----
const moves = new Map();                                 // screen -> what is moving on it
const spot = (button) => {
  const box = button?.getBoundingClientRect();
  return box?.width ? [box.left + box.width / 2, box.top + box.height / 2, Math.min(box.width, box.height) / 2] : [innerWidth / 2, innerHeight - 70, 28];
};
const homeTimer = () => ($('s-home').classList.contains('on') ? $('focus').querySelector('span') : null);
const tint = (color) => { document.querySelector('meta[name="theme-color"]').content = color; };

function journey(screen, [x, y, r]) {
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const steps = [[screen, [{ clipPath: `circle(${r}px at ${x}px ${y}px)` }, { clipPath: `circle(${far}px at ${x}px ${y}px)` }], { duration: 680, easing: EASE }]];
  for (const node of screen.children) {
    if (node.matches('.glow, .ring')) {                  // the button itself becomes the light, or the big ring
      const box = node.getBoundingClientRect();
      steps.push([node, [{ transform: `translate(${x - box.left - box.width / 2}px, ${y - box.top - box.height / 2}px) scale(${(2 * r) / box.width})` }, { transform: 'none' }], { duration: 760, easing: EASE }]);
    } else {
      steps.push([node, [{ opacity: 0, transform: 'translateY(18px)' }, { opacity: 1, transform: 'none' }], { duration: 440, delay: 200, easing: EASE, fill: 'backwards' }]);
    }
  }
  return steps;
}
function settle(screen) {
  moves.get(screen)?.forEach((move) => move.cancel());
  moves.delete(screen);
}
function unfold(screen, from) {
  settle(screen);
  screen.hidden = false;
  screen.style.pointerEvents = '';
  tint('#fbe2d3');
  if (!calm) moves.set(screen, journey(screen, from).map(([node, frames, how]) => node.animate(frames, how)));
}
async function fold(screen, to) {
  if (screen.hidden) return;
  settle(screen);
  screen.style.pointerEvents = 'none';
  tint($('s-home').classList.contains('on') ? '#1c0a05' : '#f2f2f5');
  if (!calm) {
    const back = journey(screen, to).map(([node, frames, how]) => node.animate([...frames].reverse(), { ...how, duration: node === screen ? 520 : 300, delay: 0, fill: 'forwards' }));
    moves.set(screen, back);
    const arrived = await Promise.all(back.map((move) => move.finished)).catch(() => null);
    if (!arrived) return;                                // opened again on the way
  }
  screen.hidden = true;
  settle(screen);
}

// ---- The timer. ----
// It fits the step, and its ring stays on Home while it runs.
let total = 300;
let left = 300;
let running = null;
let timing = null;                                       // the step being timed
function tickTimer() {
  $('left').textContent = clock(left);
  $('arc').style.strokeDashoffset = 741.4 * (1 - left / total);
  $('mini').style.strokeDashoffset = 175.9 * (1 - left / total);
  $('focus').classList.toggle('timing', timing !== null);
  $('focus-label').textContent = timing === null ? `${minutes()} min` : left ? clock(left) : 'Time';
}
function run(on) {
  clearInterval(running);
  running = null;
  $('pause').textContent = on ? 'Pause' : 'Resume';
  if (!on) return;
  const ends = Date.now() + left * 1000;                 // still right after the phone has slept
  running = setInterval(() => {
    left = Math.max(0, Math.ceil((ends - Date.now()) / 1000));
    tickTimer();
    if (left) return;
    run(false);
    $('pause').textContent = 'Again';
    bloom();
    if ($('timer').hidden) toast('Time’s up. Done?');
  }, 250);
}
function startTimer(button) {
  if (!current()) return;
  const from = spot(homeTimer() ?? button);
  closeSheet();
  if (timing !== stepKey()) {
    timing = stepKey();
    total = left = minutes() * 60;
    $('timer-step').textContent = current().steps[current().done][small ? 1 : 0];
    run(true);
  }
  tickTimer();
  $('pause').textContent = running ? 'Pause' : left ? 'Resume' : 'Again';
  unfold($('timer'), from);
}
function endTimer() {
  clearInterval(running);                                 // leave the buttons as they are while it closes
  running = null;
  timing = null;
  fold($('timer'), spot(homeTimer()));
  tickTimer();
}

// ---- The chat: a scripted example. ----
const scrollChat = () => { $('messages').scrollTop = $('messages').scrollHeight; };
function say(who, words) {
  const node = el('div', `msg ${who}`, words);
  $('messages').append(node);
  scrollChat();
  return node;
}
function chips(list) {
  $('chips').replaceChildren(...list.map(([words, then]) => {
    const button = el('button', '', words);
    button.type = 'button';
    button.addEventListener('click', () => { soft(); chips([]); say('me', words); then(); });
    return button;
  }));
}
async function think(then) {
  const dots = el('div', 'msg atlas typing');
  dots.append(el('i'), el('i'), el('i'));
  $('messages').append(dots);
  scrollChat();
  await wait(900);
  dots.remove();
  then();
  scrollChat();
}
let asked = false;
const grow = () => { const box = $('words'); box.style.height = 'auto'; box.style.height = `${box.scrollHeight}px`; };
const questions = () => think(() => {
  say('atlas', 'Three quick ones:\n1. Your biggest win since the last update?\n2. What’s next?\n3. What do you need?');
  asked = true;
  $('words').value = 'We shipped the first version. Next: 100 students using it. I need intros to two universities.';
  grow();
});
function draft() {
  think(() => {
    const card = say('atlas', '');
    card.classList.add('draft');
    const copy = el('button', 'solid', 'Copy the draft');
    copy.type = 'button';
    const body = 'Hi [name],\n\nWe shipped the first version of our app.\n\nNext we’re working on getting 100 students using it.\n\nOne way you could help: an intro to two universities.\n\n[your name]';
    copy.addEventListener('click', () => { navigator.clipboard?.writeText(body).catch(() => {}); toast('Copied'); chime(); });
    card.append(el('b', '', 'Update: our first version is out'), document.createTextNode(body), copy);
    chime();
  });
}
function startChat() {
  say('atlas', 'Your investor update is due tomorrow. Want a first draft?');
  chips([['Yes, draft it', questions], ['What should I do first?', () => think(() => say('atlas', current() ? `${current().name}. Start here: ${current().steps[current().done][0].toLowerCase()}` : 'You’re done for today.'))]]);
}
$('composer').addEventListener('submit', (event) => {
  event.preventDefault();
  unlock();
  const words = $('words').value.trim();
  if (!words) return;
  $('words').value = '';
  grow();
  chips([]);
  say('me', words);
  soft();
  if (asked) { asked = false; draft(); } else think(() => say('atlas', 'In the real app I’d work on that with you. This preview only knows the investor update.'));
});
$('words').addEventListener('input', grow);

// ---- Talking: a scripted example. The microphone is never opened. ----
const SAID = 'Email the landlord today, and book the flight for Friday.';
const ANSWERS = 'We shipped the first version. Next, 100 students using it. I need intros to two universities.';
const HEARD = [
  { name: 'Email the landlord', due: 'Due today', mins: [1, 3], icon: 'mail', line: 'Hi, I have a quick question.', steps: [['Open a new email.', 'Open your mail.'], ['Write one line. Fix it later.', 'Write “Hi”.']] },
  { name: 'Book the flight', due: 'Due Friday', mins: [5, 3], icon: 'web', line: 'I need a flight on Friday.', steps: [['Search the flight.', 'Open a flight site.'], ['Pay and save the ticket.', 'Pick a time.']] },
];
let turn = 0;
let got = false;
let answering = false;

let mic = null;                                          // the button it grew out of
const closeTalk = () => { turn += 1; return fold($('talk'), spot(mic)); };

async function talk(button) {
  const mine = ++turn;
  mic = button;
  answering = asked && $('s-atlas').classList.contains('on');
  got = false;
  closeSheet();
  $('talk').classList.remove('got');
  $('heard').replaceChildren();
  $('said').textContent = 'Listening';
  $('talk-stop').textContent = 'Done talking';
  unfold($('talk'), spot(button));
  await wait(950);
  if (mine !== turn || got) return;
  // Every word is in place from the start and only fades in, so nothing jumps.
  const words = (answering ? ANSWERS : SAID).split(' ').map((word) => el('span', '', `${word} `));
  $('said').replaceChildren(...words);
  for (const word of words) {
    if (mine !== turn || got) return;
    word.classList.add('on');
    if (!calm) $('glow').style.transform = `scale(${1 + Math.random() * 0.14})`;
    await wait(190);
  }
  await wait(900);
  if (mine === turn && !got) heard();
}

function heard() {
  got = true;
  $('glow').style.transform = '';
  if (answering) {                                       // inside the chat: send what was said
    closeTalk();
    asked = false;
    $('words').value = '';
    grow();
    chips([]);
    say('me', ANSWERS);
    draft();
    return;
  }
  $('talk').classList.add('got');
  $('said').textContent = 'Got it. Two tasks.';
  if (!calm) $('said').animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 480, easing: EASE });
  $('heard').replaceChildren(...HEARD.map((task, i) => {
    const node = row({ ...task, id: `heard-${i}`, done: 0, hue: i + 2 }, false);
    node.querySelector('button').disabled = true;
    return node;
  }));
  $('talk-stop').textContent = 'Add both';
  chime();
}

async function addHeard() {
  if (got !== 'adding') got = 'adding'; else return;
  go('home');
  mic = document.querySelector('#s-home [data-talk]');
  await closeTalk();
  await wait(80);
  const added = HEARD.map((task) => {
    const id = tasks.length;
    tasks.push({ ...task, id, done: 0, hue: id });
    return id;
  });
  const empty = !open.length;
  open.splice(1, 0, ...added);
  if (empty) await swapHero(null, true);
  lists();
  chime();
  toast('Added 2 tasks');
}

// ---- The week. ----
const DAYS = [2, 3, 1, 4, 3, 1];
function curve(points) {
  return points.reduce((path, [x, y], i) => {
    if (!i) return `M${x},${y}`;
    const [px, py] = points[i - 1];
    const mid = (px + x) / 2;
    return `${path} C${mid},${py} ${mid},${y} ${x},${y}`;
  }, '');
}
function plot(svg, width, height, dots) {
  const values = [...DAYS.slice(0, 5), DAYS[5] + (stepsWeek - 14)];
  const top = Math.max(...values, 5);
  const points = values.map((value, i) => [(i / (values.length - 1)) * width, height - 6 - (value / top) * (height - 14)]);
  const line = curve(points);
  const NS = 'http://www.w3.org/2000/svg';
  const make = (name, attributes) => { const node = document.createElementNS(NS, name); for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v); return node; };
  const id = `fade-${width}`;
  const defs = make('defs', {});
  const gradient = make('linearGradient', { id, x1: 0, y1: 0, x2: 0, y2: 1 });
  gradient.append(make('stop', { offset: 0, 'stop-color': '#e4570f', 'stop-opacity': 0.28 }), make('stop', { offset: 1, 'stop-color': '#e4570f', 'stop-opacity': 0 }));
  defs.append(gradient);
  const stroke = make('path', { d: line });
  svg.replaceChildren(defs, make('path', { class: 'area', d: `${line} L${width},${height} L0,${height} Z`, fill: `url(#${id})` }), stroke);
  if (dots) { const [x, y] = points.at(-1); svg.append(make('circle', { cx: x, cy: y, r: 5 })); }
  return stroke;
}
function weekly() {
  $('weeksteps').textContent = stepsWeek;
  $('weektotal').textContent = stepsWeek;
  plot(document.querySelector('.spark'), 120, 52, false);
  plot(document.querySelector('.chart'), 320, 130, true);
}
function drawChart() {                                   // the line draws itself when you arrive
  const stroke = plot(document.querySelector('.chart'), 320, 130, true);
  if (calm) return;
  const length = stroke.getTotalLength();
  stroke.animate([{ strokeDasharray: length, strokeDashoffset: length }, { strokeDasharray: length, strokeDashoffset: 0 }], { duration: 900, easing: EASE });
}

// ---- Wiring. ----
document.addEventListener('pointerdown', unlock, { passive: true });
for (const button of document.querySelectorAll('[data-go]')) button.addEventListener('click', () => { soft(); go(button.dataset.go); });
for (const button of document.querySelectorAll('[data-sheet]')) {
  button.addEventListener('click', () => {
    soft();
    const name = button.dataset.sheet;
    if (name === 'task') openTask(current());
    else if (name === 'help') { $('line').textContent = `“${current().line}”`; openSheet('help'); }
    else openSheet(name);
  });
}
$('shade').addEventListener('click', closeSheet);
for (const button of document.querySelectorAll('[data-talk]')) button.addEventListener('click', () => { soft(); talk(button); });
$('talk-close').addEventListener('click', closeTalk);
$('talk-stop').addEventListener('click', () => { if (got) addHeard(); else heard(); });
$('back').addEventListener('click', () => { soft(); go(came); });
$('done').addEventListener('click', done);
$('later').addEventListener('click', async () => {
  if (busy || open.length < 2) { if (open.length < 2) toast('That’s the last one'); return; }
  busy = true;
  soft();
  if (timing) endTimer();
  const task = current();
  await swapHero(() => { open.push(open.shift()); small = false; });
  lists();
  toast(`${task.name} moved to later`);
  busy = false;
});
$('focus').addEventListener('click', () => { soft(); startTimer(); });
$('timer-close').addEventListener('click', () => { soft(); fold($('timer'), spot(homeTimer())); });
$('timer-stop').addEventListener('click', () => { soft(); endTimer(); });
$('pause').addEventListener('click', () => { soft(); if (left <= 0) { left = total; run(true); } else run(!running); tickTimer(); });
$('timer-done').addEventListener('click', async () => { endTimer(); await wait(460); done(); });
$('smaller').addEventListener('click', async () => {
  soft();
  if (shown !== current()) { open = [shown.id, ...open.filter((id) => id !== shown.id)]; small = false; }
  small = !small;
  endTimer();
  closeSheet();
  await swapHero();
  lists();
});
$('task-focus').addEventListener('click', () => { if (shown !== current()) small = false; open = [shown.id, ...open.filter((id) => id !== shown.id)]; paint(); lists(); startTimer($('task-focus')); });
$('copy').addEventListener('click', () => { navigator.clipboard?.writeText(current().line).catch(() => {}); toast('Copied'); closeSheet(); });
$('ask').addEventListener('click', () => { closeSheet(); go('atlas'); });

for (const button of document.querySelectorAll('[data-list]')) {
  button.addEventListener('click', () => {
    soft();
    showing = button.dataset.list;
    button.parentElement.classList.toggle('second', showing === 'done');
    for (const other of button.parentElement.querySelectorAll('button')) other.setAttribute('aria-selected', String(other === button));
    $('list').replaceChildren();
    lists();
  });
}
let when = 'now';
for (const button of document.querySelectorAll('[data-when]')) {
  button.addEventListener('click', () => {
    soft();
    when = button.dataset.when;
    button.parentElement.classList.toggle('second', when === 'later');
    for (const other of button.parentElement.querySelectorAll('button')) other.setAttribute('aria-selected', String(other === button));
  });
}
$('add-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = $('title').value.trim();
  if (!name || busy) return;
  busy = true;
  const example = name === 'Reply to the investor';
  const task = { id: tasks.length, name, due: when === 'now' ? 'Due today' : '', line: 'Thanks, I’ll come back to you today.', done: 0, icon: 'mail', hue: tasks.length, mins: example ? [1, 3] : [2, 5], steps: example ? [['Open the investor’s email.', 'Find the email.'], ['Write two lines back.', 'Write “Thanks”.']] : [['Open what you need for it.', 'Open one thing.'], ['Finish it.', 'Do two minutes of it.']] };
  tasks.push(task);
  $('title').value = '';
  closeSheet();
  await wait(220);
  chime();
  const onHome = $('s-home').classList.contains('on');
  if (when === 'now') {
    if (onHome) await swapHero(() => { open.unshift(task.id); small = false; });
    else { open.unshift(task.id); paint(); }
  } else {
    open.push(task.id);
    paint();
  }
  lists();
  toast(when === 'now' ? 'Added. It’s up now.' : 'Added for later today');
  busy = false;
});

$('streak').replaceChildren(...['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, i) => el('i', i >= 2 && i <= 5 ? 'on' : '', day)));
paint();
lists();
weekly();
startChat();
