// The finished app as a picture you can tap through. Example content only: nothing is saved,
// sent or charged. Screens carry data-screen; buttons name where they go with data-go.

const $ = (id) => document.getElementById(id);
const screens = [...document.querySelectorAll('[data-screen]')];
const tabs = document.querySelector('.tabs');
let timers = [];

const later = (ms, then) => timers.push(setTimeout(then, ms));
const byName = (name) => screens.find((one) => one.dataset.screen === name);
const isWide = () => window.innerWidth >= 900;

// The example tasks and their steps, each with a smaller version.
const TASKS = {
  'Send the investor update': [['Write the biggest win since last time.', 'Open a new email and type the subject.'], ['Add the one number that matters most.', 'Find last month’s number.'], ['Write what’s next in one line.', 'Write the next goal only.'], ['Add your ask.', 'Name one person who could help.'], ['Read it once and send.', 'Read only the first line.']],
  'Email 5 leads': [['Write the five names.', 'Write one name.'], ['Write the first email.', 'Write its first line.'], ['Send all five.', 'Send the first one.']],
  'Ship the landing page': [['Open the project and run it once.', 'Open the project.'], ['Fix the first thing that breaks.', 'Read the first error.'], ['Put it online.', 'Open your host.'], ['Open it on your phone.', 'Send yourself the link.']],
};
const rows = () => [...document.querySelectorAll('.taskcard')];
const titleOf = (row) => row.querySelector('.row-title').textContent;
const stepOf = (row) => TASKS[titleOf(row)][Number(row.dataset.done)];
let homeRow = rows()[0];
let pickedRow = null;

function current() {
  const id = location.hash.slice(1);
  return screens.find((one) => one.dataset.screen === id) ?? screens[0];
}

// The first-visit chat starts again each time it is opened.
function resetDraft(screen) {
  for (const part of screen.querySelectorAll('[data-after]')) part.hidden = true;
  $('draft-form').hidden = false;
  $('draft-done').hidden = true;
}

function show() {
  const wide = isWide();
  // On a laptop, Home is the three columns.
  const screen = wide && current().dataset.screen === 'home' ? byName('laptop') : current();
  timers.forEach(clearTimeout);
  timers = [];
  for (const one of screens) one.hidden = one !== screen;
  const name = screen.dataset.screen;
  const railed = wide && ['laptop', 'tasks', 'week', 'you'].includes(name);
  document.body.classList.toggle('railed', railed);
  document.body.classList.toggle('wide', wide && name === 'visit');
  $('rail').hidden = !railed;
  for (const button of $('rail').querySelectorAll('button')) button.toggleAttribute('aria-current', button.dataset.go === (name === 'laptop' ? 'home' : name));
  // The laptop picture needs a wide window.
  $('narrow').hidden = !(name === 'laptop' && !wide);
  if (name === 'laptop' && !wide) screen.hidden = true;
  if (name === 'talk') document.documentElement.dataset.tone = 'night';
  else delete document.documentElement.dataset.tone;
  if (name === 'draft') resetDraft(screen);
  const tab = screen.dataset.tab;
  tabs.hidden = !tab || railed;
  for (const button of tabs.children) button.toggleAttribute('aria-current', button.dataset.go === tab);
  screen.scrollTop = 0;
  for (const inner of screen.querySelectorAll('.scroll, .home-body')) inner.scrollTop = 0;
  screen.querySelector('h1')?.focus({ preventScroll: true });
}

function go(name) {
  for (const sheet of document.querySelectorAll('dialog[open]')) sheet.close();
  if (location.hash === `#${name}`) show();
  else location.hash = name;
}

let toastTimer = 0;
function toast(text, undo) {
  const box = $('toast');
  const words = document.createElement('span');
  words.textContent = text;
  box.replaceChildren(words);
  if (undo) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'small';
    button.textContent = 'Undo';
    button.addEventListener('click', () => { undo(); box.hidden = true; });
    box.append(button);
  }
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, undo ? 6000 : 2200);
}

// The ring that marks a finished step.
function ring(words) {
  const box = document.createElement('div');
  box.className = 'completion';
  box.setAttribute('aria-hidden', 'true');
  const circle = document.createElement('i');
  circle.className = 'ripple pv-ripple';
  const label = document.createElement('p');
  label.className = 'completion-words';
  label.textContent = words;
  box.append(circle, label);
  document.body.append(box);
  setTimeout(() => box.remove(), 1500);
}

function setState(state) {
  if (state === 'inx') { go('visit'); $('inx').hidden = false; return; }
  if (state === 'sub-off' || state === 'sub-on') { $('sub-off').hidden = state !== 'sub-off'; $('sub-on').hidden = state === 'sub-off'; go('you'); return; }
  if (state === 'about-empty') { $('about-empty').hidden = false; $('about-full').hidden = true; go('you'); return; }
  if (state === 'reset') { location.hash = 'visit'; location.reload(); }
}

function setPlan(plan) {
  const year = plan === 'year';
  document.querySelector(`input[name="plan"][value="${plan}"]`).checked = true;
  $('choose').textContent = year ? 'Choose yearly, €59' : 'Choose monthly, €7.99';
  for (const line of document.querySelectorAll('[data-plan]')) line.textContent = year ? 'Yearly, €59' : 'Monthly, €7.99';
  for (const price of document.querySelectorAll('[data-price]')) price.textContent = year ? '€59' : '€7.99';
  document.querySelector('[data-terms]').textContent = year ? 'Atlas, yearly. Renews each year until you cancel.' : 'Atlas, monthly. Renews each month until you cancel.';
  document.querySelector('[data-switch-plan]').textContent = year ? 'Switch to monthly, €7.99' : 'Switch to yearly, €59';
}

// "Make it smaller" and back again.
function swap(button) {
  const step = button.dataset.swap === 'home' ? document.querySelector('[data-home-step]') : $(button.dataset.swap);
  const small = step.textContent !== step.dataset.small;
  step.textContent = small ? step.dataset.small : step.dataset.full;
  button.textContent = small ? 'Back to the full step' : 'Make it smaller';
}

// Home, the timer and the help chat all show the same task.
function setHome(row) {
  homeRow = row;
  const home = byName('home');
  const title = titleOf(row);
  const [step, small] = stepOf(row);
  const done = Number(row.dataset.done);
  const total = TASKS[title].length;
  const head = home.querySelector('[data-home-step]');
  head.textContent = step;
  head.dataset.full = step;
  head.dataset.small = small;
  home.querySelector('[data-swap]').textContent = 'Make it smaller';
  home.querySelector('[data-says]').textContent = 'Start here.';
  home.querySelector('[data-home-task]').textContent = title;
  home.querySelector('[data-count]').textContent = `step ${done + 1} of ${total}`;
  home.querySelector('.segs').replaceChildren(...Array.from({ length: total }, (_, i) => {
    const piece = document.createElement('i');
    piece.className = i < done ? 'on' : i === done ? 'now' : '';
    return piece;
  }));
  home.querySelector('[data-now]').textContent = title;
  const all = rows();
  home.querySelector('[data-next]').textContent = titleOf(all[(all.indexOf(row) + 1) % all.length]);
  row.querySelector('.words').prepend(document.querySelector('.onhome'));
  document.querySelector('[data-timer-step]').textContent = step;
  document.querySelector('[data-timer-task]').textContent = title;
  document.querySelector('[data-help-task]').textContent = title;
  const first = title === Object.keys(TASKS)[0];
  $('help-first').hidden = !first;
  $('help-other').hidden = first;
}

// The next task that isn't ticked off.
function nextTask() {
  const open = rows().filter((row) => row === homeRow || !row.classList.contains('ticked'));
  setHome(open[(open.indexOf(homeRow) + 1) % open.length]);
}

// A step is done: the ring, then the next one. After the last, the task is finished.
function advance() {
  const row = homeRow;
  const done = Number(row.dataset.done) + 1;
  ring(`Step ${done} done.`);
  if (done >= TASKS[titleOf(row)].length) {
    row.classList.add('ticked');
    const card = byName('done');
    card.querySelector('.row-title').textContent = titleOf(row);
    card.querySelector('dd').textContent = done;
    later(1100, () => go('done'));
    return;
  }
  row.dataset.done = done;
  row.querySelector('.row-step').textContent = stepOf(row)[0];
  setHome(row);
  byName('home').querySelector('[data-says]').textContent = 'Done. Next one.';
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if (data.close !== undefined) button.closest('dialog').close();
  if (data.toast) toast(data.toast);
  if (data.tick !== undefined) {
    const row = button.closest('.taskcard');
    row.classList.add('ticked');
    toast('Done.', () => row.classList.remove('ticked'));
  }
  if (data.open === 'task') {
    pickedRow = button.closest('.taskcard');
    $('task-name').value = titleOf(pickedRow);
    $('task-next').textContent = stepOf(pickedRow)[0];
    $('task-sent').hidden = !pickedRow.querySelector('.row-sent');
    $('cal-task').textContent = titleOf(pickedRow);
  }
  if (button.id === 'task-do' && pickedRow) { button.closest('dialog').close(); setHome(pickedRow); go('home'); }
  if (data.calendar !== undefined && pickedRow && !pickedRow.querySelector('.row-sent')) {
    const sent = document.createElement('span');
    sent.className = 'row-sent';
    sent.textContent = 'Sent to calendar';
    pickedRow.querySelector('.words').append(sent);
  }
  if (data.nextTask !== undefined) nextTask();
  if (data.open) {
    if (data.label) $('about-title').textContent = data.label;
    button.closest('dialog')?.close();
    $(data.open).showModal();
  }
  if (data.href) location.href = data.href;
  if (data.state) setState(data.state);
  if (data.go) go(data.go);
  if (data.advance !== undefined) {
    advance();
    button.disabled = true;
    setTimeout(() => { button.disabled = false; }, 1200);
  } else if (data.ring) {
    ring(data.ring);
    if (data.then) later(1100, () => go(data.then));
  }
  if (data.fill) $(data.fill).value = button.textContent;
  if (data.focus) { const box = $(data.focus); box.scrollIntoView({ block: 'center', behavior: 'smooth' }); box.focus({ preventScroll: true }); }
  if (data.hide) $(data.hide).hidden = true;
  if (data.swap) swap(button);
  if (data.show !== undefined) { const box = button.closest('.field').querySelector('input'); box.type = box.type === 'password' ? 'text' : 'password'; button.textContent = box.type === 'password' ? 'Show' : 'Hide'; }
  if (data.copy !== undefined) { button.textContent = 'Copied'; later(3000, () => { button.textContent = 'Copy'; }); }
  if (data.copylink !== undefined) { navigator.clipboard?.writeText(new URL('./', location).href).catch(() => {}); button.textContent = 'Link copied'; $('copied').hidden = false; }
  if (data.paid !== undefined) { const original = button.innerHTML; button.textContent = 'Paid (preview)'; button.disabled = true; later(700, () => { button.disabled = false; button.innerHTML = original; go(window.innerWidth >= 900 ? 'home' : 'add-1'); }); }
  if (data.switchPlan !== undefined) { const year = document.querySelector('input[name="plan"]:checked').value === 'year'; setPlan(year ? 'month' : 'year'); button.closest('dialog').close(); }
  if (data.panel) {
    const chat = data.panel === 'chat';
    $('panel-chat').hidden = !chat;
    $('panel-today').hidden = chat;
    byName('laptop').querySelector('.pinned').classList.toggle('away', chat);      // one microphone at a time
  }
});

document.addEventListener('change', (event) => {
  if (event.target.name === 'plan') setPlan(event.target.value);
});

document.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.target;
  if (form.id === 'draft-form') {
    const screen = form.closest('[data-screen]');
    const box = form.querySelector('textarea');
    screen.querySelector('li.you .said').textContent = box.value.trim() || box.defaultValue;
    for (const part of screen.querySelectorAll('[data-after="1"]')) part.hidden = false;
    form.hidden = true;
    later(1200, () => {
      $('thinking').hidden = true;
      for (const part of screen.querySelectorAll('[data-after="2"]')) part.hidden = false;
      $('draft-done').hidden = false;
      const scroll = screen.querySelector('.scroll');
      const draft = screen.querySelector('.draft');
      scroll.scrollTo({ top: scroll.scrollTop + draft.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 8, behavior: 'smooth' });
    });
    return;
  }
  if (form.dataset.toast) { toast(form.dataset.toast); form.reset(); }
  if (form.dataset.next) go(form.dataset.next);
});

window.addEventListener('hashchange', show);
let wasWide = isWide();
window.addEventListener('resize', () => { if (isWide() !== wasWide) { wasWide = isWide(); show(); } });
show();
