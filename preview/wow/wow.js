// From a full head to one step: a scripted example of Atlas, with nothing saved and no network.
// The one rule of the motion: nothing appears from nowhere. The list is made of the words that
// were said, and they are seen moving there.
//
// The page plays the sorting by itself and then waits for taps. With ?ad it draws an upright 4:5
// picture with captions and taps for itself, for the screen recording. With reduced motion nothing
// moves and nothing happens until it is tapped.

const AD = new URLSearchParams(location.search).has('ad');
const REDUCED = !AD && matchMedia('(prefers-reduced-motion: reduce)').matches;

// What is said, in order. Each group is either a task, its day, or filler that falls away.
const DUMP = [
  ['filler', 'okay so I need to'],
  ['sam', 'email Sam about the internship,'],
  ['dentist', 'book the dentist,'],
  ['landing', 'ship the landing page'],
  ['landing-day', 'by Friday,'],
  ['filler', 'oh and'],
  ['update', 'send the investor update'],
  ['update-day', 'by tomorrow'],
];
const SAID_ORDER = ['sam', 'dentist', 'landing', 'update'];
const FIRST_ORDER = ['update', 'landing', 'sam', 'dentist'];     // due soonest first, as the app sorts
const FIRST_WORDS = 7;
const ANSWER = 'We shipped the first version of our app that plans meals for students. Next: 100 students using it. I need intros to two universities.';
const STEP_1 = 'Write the biggest win since last time.';
const STEP_2 = 'Add the one number that matters most.';
const SMALLER = 'Open a new email and type the subject.';
const EASE = 'cubic-bezier(.6, 0, .2, 1)';
const SETTLE = 'cubic-bezier(.2, .8, .2, 1)';

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const stage = $('stage');
const fx = $('fx');
const scenes = Object.fromEntries([...document.querySelectorAll('[data-scene]')].map((one) => [one.dataset.scene, one]));
const rows = Object.fromEntries([...$('rows').children].map((row) => [row.dataset.id, row]));
const DRAFT = $('draft').textContent;

let run = new AbortController();

// ---------- Small helpers ----------

const stopped = () => new DOMException('Started again', 'AbortError');

function wait(ms, signal = run.signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(stopped()); return; }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(timer); reject(stopped()); }, { once: true });
  });
}

// An animation, or its end state at once when movement is off. Whoever waits for one is stopped
// if the example was started again meanwhile, so an old run never carries on under a new one.
function move(element, frames, options) {
  if (REDUCED) return Promise.resolve();
  const { signal } = run;
  const finished = element.animate(frames, { fill: 'backwards', easing: SETTLE, ...options }).finished
    .catch(() => {})
    .then(() => { if (signal.aborted) throw stopped(); });
  finished.catch(() => {});          // most are never waited for
  return finished;
}

const announce = (text) => { $('announce').textContent = text; };
const span = (className, text) => Object.assign(document.createElement('span'), { className, textContent: text });

function caption(text) {
  if (!AD) return;
  const line = $('caption');
  line.textContent = text;
  move(line, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320 });
}

// Where something is, in the stage's own pixels (the ad is scaled up as a whole).
function place(element) {
  const base = fx.getBoundingClientRect();
  const scale = base.width / fx.offsetWidth || 1;
  const box = element.getBoundingClientRect();
  return { x: (box.left - base.left) / scale, y: (box.top - base.top) / scale, w: box.width / scale, h: box.height / scale };
}

// Slow away, slow in; anything outside 0 to 1 is held at the end.
const glide = (value) => { const t = Math.min(1, Math.max(0, value)); return t < .5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2; };

// A copy of some words that travels from one place to another and is gone on arrival.
function fly(from, to, { duration = 900, delay = 0, fade = false, waiting = 1 } = {}) {
  const start = place(from);
  const end = place(to);
  const look = getComputedStyle(to);
  const was = getComputedStyle(from);
  const size = parseFloat(look.fontSize);
  const flyer = span('flyer', fade ? from.textContent : to.textContent);
  Object.assign(flyer.style, { left: `${end.x}px`, top: `${end.y}px`, fontSize: look.fontSize, fontWeight: look.fontWeight, color: look.color });
  fx.append(flyer);
  // A word shrinks first, slides along its own line, and only then rises into place, so words
  // from different lines pass each other without colliding.
  const extra = parseFloat(was.fontSize) / size - 1;
  const frames = Array.from({ length: 21 }, (_, i) => {
    const at = i / 20;
    const across = glide(at / .7);
    const up = glide((at - .2) / .8);
    return { offset: at, transform: `translate(${(start.x - end.x) * (1 - across)}px, ${(start.y - end.y) * (1 - up)}px) scale(${1 + extra * (1 - glide(at / .45))})` };
  });
  // Words still waiting their turn are faint, so the ones on the move are easy to follow.
  Object.assign(frames[0], { opacity: waiting, color: was.color, fontWeight: was.fontWeight });
  Object.assign(frames[3], { opacity: 1 });
  Object.assign(frames[9], { color: fade ? was.color : look.color, fontWeight: look.fontWeight });
  Object.assign(frames[20], { opacity: fade ? 0 : 1, color: fade ? was.color : look.color, fontWeight: look.fontWeight });
  return move(flyer, frames, { duration, delay, easing: 'linear', fill: 'both' }).then(() => flyer);
}

// Waits for one of these buttons. `auto` presses one by itself after that long, showing where.
// With movement off, nothing ever presses itself.
function choose(buttons, { auto = null, which = buttons[0], signal = run.signal } = {}) {
  return new Promise((resolve, reject) => {
    const done = new AbortController();
    let invite;
    let timer;
    const end = (button) => {
      done.abort();
      clearTimeout(invite);
      clearTimeout(timer);
      which.classList.remove('invite');
      resolve(button);
    };
    if (signal.aborted) { reject(stopped()); return; }
    signal.addEventListener('abort', () => { done.abort(); clearTimeout(invite); clearTimeout(timer); which.classList.remove('invite'); reject(stopped()); }, { signal: done.signal });
    for (const button of buttons) button.addEventListener('click', () => end(button), { signal: done.signal });
    if (auto !== null && !REDUCED) timer = setTimeout(() => { tap(which, signal).then(() => end(which), () => {}); }, auto);
    else if (auto === null) invite = setTimeout(() => which.classList.add('invite'), 1600);
  });
}

// The ad's finger: a soft dot where it presses.
async function tap(button, signal) {
  const box = place(button.querySelector('.dot') ?? button);
  const dot = span('touch', '');
  Object.assign(dot.style, { left: `${box.x + box.w / 2}px`, top: `${box.y + box.h / 2}px` });
  fx.append(dot);
  move(dot, [{ opacity: 0, transform: 'scale(1.5)' }, { opacity: .7, transform: 'scale(1)', offset: .45 }, { opacity: 0, transform: 'scale(1.1)' }], { duration: 480 })
    .then(() => dot.remove());
  await wait(200, signal);
  button.classList.add('pressed');
  await wait(140, signal);
  button.classList.remove('pressed');
}

function only(name) {
  stage.dataset.now = name;
  for (const [id, scene] of Object.entries(scenes)) scene.hidden = id !== name;
}

// Moves the focus to the new heading, but only for someone who is tapping through.
function focus(name, tapped) {
  if (tapped && !AD) scenes[name].querySelector('h1')?.focus({ preventScroll: true });
}

// ---------- Setting the stage ----------

function writeDump() {
  const dump = $('dump');
  dump.replaceChildren();
  for (const [group, words] of DUMP) {
    const phrase = span('phrase', '');
    phrase.dataset.group = group;
    words.replace(/,$/, '').split(' ').forEach((text, i) => phrase.append(...(i ? [' '] : []), span('word', text)));
    dump.append(phrase);
    if (words.endsWith(',')) dump.append(span('word comma', ','));
    dump.append(' ');
  }
}

function writeRows() {
  for (const id of SAID_ORDER) {
    const row = rows[id];
    const name = row.querySelector('.name');
    const words = name.textContent.trim().split(' ');
    name.replaceChildren(...words.flatMap((text, i) => (i ? [' ', span('', text)] : [span('', text)])));
    row.classList.remove('first', 'lifted');
    $('rows').append(row);
  }
}

// The draft keeps its full shape from the start, and the words fade in, so nothing jumps.
function writeDraft() {
  const draft = $('draft');
  draft.replaceChildren();
  for (const part of DRAFT.split(/(\[[^\]]+\]|\s+)/)) {
    if (!part) continue;
    if (/^\s+$/.test(part)) draft.append(part);
    else draft.append(span(part.startsWith('[') ? 'blank' : '', part));
  }
}

function reset() {
  run.abort();
  run = new AbortController();
  for (const animation of document.getAnimations()) animation.cancel();
  fx.replaceChildren();
  writeDump();
  writeRows();
  writeDraft();
  only('dump');
  for (const name of ['got', 'start', 'today', 'says']) $(name).style.visibility = '';
  for (const id of ['reply', 'thinking', 'drafted', 'after', 'toast', 'end']) $(id).hidden = true;
  $('composer').hidden = false;
  $('answer').textContent = '';
  $('says').textContent = 'Here’s the plan.';
  $('step').textContent = STEP_1;
  $('count').textContent = 'step 1 of 5';
  $('smaller').textContent = 'Make it smaller';
  $('smaller').hidden = false;
  $('segment').classList.remove('full');
  $('face').classList.remove('breathing');
  $('chatscroll').scrollTop = 0;
}

// ---------- The moments ----------

// 1. The words arrive a few at a time, as dictation does.
async function say() {
  const words = [...$('dump').querySelectorAll('.word:not(.comma)')];
  const show = (word) => {
    word.classList.add('said');
    const after = word === word.parentElement.lastElementChild && word.parentElement.nextElementSibling;
    if (after && after.classList.contains('comma')) after.classList.add('said');
  };
  if (REDUCED) { words.forEach(show); return; }
  // The first words are there already, so the picture is never an empty box.
  words.slice(0, FIRST_WORDS).forEach(show);
  for (let i = FIRST_WORDS; i < words.length; i++) {
    await wait(AD ? 72 : 115);
    words[i - 1].classList.remove('latest');
    show(words[i]);
    words[i].classList.add('latest');
  }
  await wait(AD ? 150 : 250);
  words.at(-1).classList.remove('latest');
}

// 2. Filler falls away, the words that matter light up, and they move into a list.
async function sort() {
  caption('Your own words, sorted.');
  $('face').classList.add('breathing');
  const phrases = (group) => [...$('dump').querySelectorAll(`.phrase[data-group="${group}"]`)];
  const of = (group) => phrases(group).flatMap((phrase) => [...phrase.children]);

  if (!REDUCED) {
    [...of('filler'), ...$('dump').querySelectorAll('.comma')].forEach((word) => word.classList.add('faded'));
    await wait(220);
    for (const id of SAID_ORDER) {
      phrases(id).forEach((phrase) => phrase.classList.add('found'));
      phrases(`${id}-day`).forEach((phrase) => phrase.classList.add('found', 'when'));
      await wait(AD ? 70 : 100);
    }
    await wait(AD ? 100 : 420);
  }

  // The list is laid out where it will be, unseen, so the words know where to go.
  const list = scenes.list;
  list.hidden = false;
  $('got').style.visibility = 'hidden';
  $('start').style.visibility = 'hidden';

  if (!REDUCED) {
    const flights = [];
    const landed = [];
    // One phrase at a time, in the order said, as if Atlas were picking them out.
    let beat = 0;
    for (const id of SAID_ORDER) {
      const row = rows[id];
      const delay = beat++ * 170;
      const look = { delay, duration: AD ? 800 : 900, waiting: beat > 1 ? .28 : 1 };
      const targets = [...row.querySelectorAll('.name span')];
      of(id).forEach((word, i) => {
        flights.push(fly(word, targets[i], look));
        targets[i].style.visibility = 'hidden';
        landed.push(targets[i]);
        word.classList.add('gone');
      });
      const chip = row.querySelector('.chip');
      if (chip) {
        const day = of(`${id}-day`);
        day.forEach((word) => { flights.push(fly(word, chip, { ...look, fade: true })); word.classList.add('gone'); });
        move(chip, [{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: delay + 720 });
      }
      move(row, [{ borderColor: 'transparent', background: 'transparent' }, {}], { duration: 420, delay: delay + 520 });
    }
    $('dump').querySelectorAll('.phrase').forEach((phrase) => phrase.classList.remove('found'));
    move(scenes.dump, [{ opacity: 1 }, { opacity: 0 }], { duration: 420, fill: 'forwards' });
    move(list.querySelector('.title'), [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 600 });
    const flyers = await Promise.all(flights);
    for (const word of landed) word.style.visibility = '';
    for (const flyer of flyers) flyer.remove();
    for (const animation of scenes.dump.getAnimations()) animation.cancel();
  }
  scenes.dump.hidden = true;
  await wait(REDUCED ? 0 : AD ? 150 : 260);

  // The one due soonest goes to the top, even though it was said last.
  const before = new Map(Object.values(rows).map((row) => [row, place(row).y]));
  for (const id of FIRST_ORDER) $('rows').append(rows[id]);
  rows.update.classList.add('first', 'lifted');
  $('got').style.visibility = '';
  move($('got'), [{ opacity: 0 }, { opacity: 1 }], { duration: 320 });
  await Promise.all(Object.values(rows).map((row) => move(row,
    [{ transform: `translateY(${before.get(row) - place(row).y}px)` }, { transform: 'none' }],
    { duration: AD ? 560 : 700, easing: EASE })));
  rows.update.classList.remove('lifted');
  $('face').classList.remove('breathing');
  $('start').style.visibility = '';
  announce('Got 4. Start with the investor update. It is due tomorrow.');
}

// 3. The first row becomes the next step. The others step back.
async function rise(tapped) {
  caption('One thing to do first.');
  const from = place(rows.update);
  const first = scenes.first;
  first.hidden = false;
  if (!REDUCED) {
    move(scenes.list, [{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' });
    move($('says'), [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 300 });
    move($('today'), [{ opacity: 0, transform: 'translateY(-16px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 420 });
    move($('hero-chip'), [{ transform: 'scale(1)' }, { transform: 'scale(1.18)', offset: .5 }, { transform: 'scale(1)' }], { duration: 420, delay: 620 });
    await move($('hero'), [
      { transform: `translateY(${from.y - place($('hero')).y}px) scale(.94)`, opacity: 0 },
      { opacity: 1, offset: .45 },
      { transform: 'none', opacity: 1 },
    ], { duration: 620 });
    for (const animation of scenes.list.getAnimations()) animation.cancel();
  }
  only('first');
  focus('first', tapped);
  announce(`Do this first. ${STEP_1} Send the investor update, due tomorrow.`);
}

async function enter(name, tapped) {
  only(name);
  focus(name, tapped);
  await move(scenes[name], [{ opacity: .35, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], { duration: 260 });
}

const toEnd = (smooth = true) => $('chatscroll').scrollTo({ top: $('chatscroll').scrollHeight, behavior: smooth && !REDUCED ? 'smooth' : 'auto' });

// 4. One question, an answer, and the draft writes itself. Close goes back to the step.
async function help() {
  const chat = new AbortController();
  const signal = AbortSignal.any([run.signal, chat.signal]);
  $('close').addEventListener('click', () => chat.abort(), { once: true, signal: run.signal });
  try {
    for (const id of ['reply', 'thinking', 'drafted', 'after']) $(id).hidden = true;
    $('composer').hidden = false;
    $('answer').textContent = '';
    writeDraft();
    caption('It asks what it needs.');
    // Send answers to a tap at once, even while the words are still arriving.
    let early = false;
    const typing = new AbortController();
    const pressed = new Promise((done) => $('send').addEventListener('click', () => { early = true; done(); }, { signal: AbortSignal.any([signal, typing.signal]) }));
    await enter('chat', true);
    move($('question'), [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320 });
    if (REDUCED) $('answer').textContent = ANSWER;
    else {
      const words = ANSWER.split(' ');
      await Promise.race([wait(AD ? 500 : 900, signal), pressed]);
      for (let i = 1; i <= words.length && !early; i++) {
        $('answer').textContent = words.slice(0, i).join(' ');
        await wait(AD ? 40 : 70, signal);
      }
    }
    $('answer').textContent = ANSWER;
    typing.abort();
    if (!early) await choose([$('send')], { auto: AD ? 150 : null, signal });

    $('composer').hidden = true;
    $('reply').hidden = false;
    move($('reply'), [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 260 });
    $('thinking').hidden = false;
    toEnd();
    caption('Then drafts it with you.');
    await wait(REDUCED ? 0 : AD ? 400 : 600, signal);
    $('thinking').hidden = true;
    $('drafted').hidden = false;
    // The buttons come in before the words, so the chat can be scrolled to its end once.
    $('after').hidden = false;
    $('next').style.visibility = 'hidden';
    const top = place($('drafted')).y - place($('chatscroll')).y + $('chatscroll').scrollTop;
    $('chatscroll').scrollTo({ top: top - 4, behavior: REDUCED ? 'auto' : 'smooth' });
    move($('drafted'), [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 320 });
    const words = [...$('draft').children];
    const tools = $('draft').nextElementSibling;
    tools.style.visibility = 'hidden';
    $('brackets').style.visibility = 'hidden';
    if (!REDUCED) await wait(180, signal);
    for (const word of words) {
      word.classList.add('on');
      if (!REDUCED) await wait(AD ? 20 : 45, signal);
    }
    tools.style.visibility = '';
    $('brackets').style.visibility = '';
    $('next').style.visibility = '';
    move($('next'), [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 260 });
    announce('Draft ready. Brackets mark what you haven’t told me.');
    await choose([$('next')], { auto: AD ? 1100 : null, signal });
    return true;
  } catch (error) {
    if (run.signal.aborted || !chat.signal.aborted) throw error;
    return false;
  }
}

// 5. Done: one orange ring from the Done button, the bar fills, and the next step slides in.
async function done() {
  caption('Done. Next step.');
  if (scenes.first.hidden) await enter('first', true);
  await wait(REDUCED ? 0 : 150);
  const spot = place($('done-dot'));
  const ring = span('ring-out', '');
  Object.assign(ring.style, { left: `${spot.x}px`, top: `${spot.y}px`, width: `${spot.w}px`, height: `${spot.h}px` });
  if (!REDUCED) {
    fx.append(ring);
    move(ring, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(3.4)', opacity: 0 }], { duration: 1100, fill: 'forwards' });
    move($('done-dot'), [{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: .35 }, { transform: 'scale(1)' }], { duration: 420 });
  }
  chime();
  $('segment').classList.add('full');
  // The words for it take the place of the line above the card, so they cover nothing.
  const line = place($('says'));
  const pill = span('pill', 'Step 1 done.');
  Object.assign(pill.style, { left: `${line.x}px`, top: `${line.y - 12}px` });
  $('says').style.visibility = 'hidden';
  fx.append(pill);
  move(pill, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 260 });
  announce('Step 1 done.');
  await wait(AD ? 450 : 800);
  const step = $('step');
  await move(step, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-40px)', opacity: 0 }], { duration: 220, fill: 'forwards', easing: 'ease-in' });
  for (const animation of step.getAnimations()) animation.cancel();
  step.textContent = STEP_2;
  $('count').textContent = 'step 2 of 5';
  $('smaller').hidden = true;
  $('says').textContent = 'Done. Next one.';
  move(step, [{ transform: 'translateX(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380 });
  await wait(AD ? 550 : 900);
  ring.remove();
  pill.remove();
  $('says').style.visibility = '';
  move($('says'), [{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
  announce(`Done. Next one. ${STEP_2}`);
}

// The app's own sound for a finished step. The recording gets it added afterwards.
function chime() {
  if (AD) { console.log(`mark chime ${Math.round(performance.now() - began)}`); return; }
  const sound = new Audio('../../public/sounds/task_complete.mp3');
  sound.volume = .6;
  sound.play().catch(() => {});
}

async function end() {
  await wait(100);
  $('end').hidden = false;
  move($('end'), [{ opacity: 0 }, { opacity: 1 }], { duration: 450 });
  [...$('end').children].forEach((part, i) => move(part,
    [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 150 + i * 90 }));
}

// ---------- The whole thing ----------

let began = 0;

// For the recording: the first picture is made behind a black frame, which is where the file is cut.
async function openingFrame() {
  const words = [...$('dump').querySelectorAll('.word')].slice(0, FIRST_WORDS);
  for (const word of words) { word.style.transition = 'none'; word.classList.add('said'); }
  for (const animation of $('caption').getAnimations()) animation.finish();
  $('slate').hidden = false;
  await wait(900);
  $('slate').hidden = true;
}

async function play(tapped = false) {
  reset();
  try {
    caption('Say it all. Messy is fine.');
    if (AD) await openingFrame();
    began = performance.now();
    focus('dump', tapped);
    await say();
    await choose([$('make')], { auto: AD ? 150 : 900 });
    await sort();
    await choose([$('start')], { auto: AD ? 400 : 2200 });
    await rise(tapped);
    for (;;) {
      const picked = await choose([$('help'), $('done')], { auto: AD ? 950 : null, which: $('help') });
      if (picked === $('done')) break;
      if (await help()) break;
      caption('One thing to do first.');
      await enter('first', true);
    }
    await done();
    if (AD) {
      await end();
      await wait(1900);
      console.log(`mark end ${Math.round(performance.now() - began)}`);
    }
  } catch (error) {
    if (error.name !== 'AbortError') throw error;
  }
}

// ---------- Buttons that only explain themselves ----------

let hideToast;
function toast(text) {
  const box = $('toast');
  box.textContent = text;
  box.hidden = false;
  clearTimeout(hideToast);
  hideToast = setTimeout(() => { box.hidden = true; }, 3200);
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.says) toast(button.dataset.says);
  // After the example has finished, Done and Help me have nothing left to show.
  if ((button === $('done') || button === $('help')) && $('segment').classList.contains('full')) toast('That’s the end of the example. Tap Play again.');
});

$('smaller').addEventListener('click', () => {
  const small = $('step').textContent === STEP_1;
  $('step').textContent = small ? SMALLER : STEP_1;
  $('smaller').textContent = small ? 'Full step' : 'Make it smaller';
});

$('copy').addEventListener('click', () => {
  navigator.clipboard?.writeText(DRAFT).then(() => toast('Copied.'), () => toast('This browser didn’t allow copying.'));
});

$('again').addEventListener('click', () => play(true));

// ---------- Start ----------

async function start() {
  await document.fonts.ready;
  if (!AD) { play(); return; }
  document.body.classList.add('ad');
  const fit = () => { canvas.style.transform = `scale(${window.innerWidth / 480})`; };
  fit();
  addEventListener('resize', fit);
  play();
}

start();
