// The finished app as a picture you can tap through. Example content only: nothing is saved,
// sent or charged. Screens carry data-screen; buttons name where they go with data-go.

const $ = (id) => document.getElementById(id);
const screens = [...document.querySelectorAll('[data-screen]')];
const tabs = document.querySelector('.tabs');
let timers = [];

const later = (ms, then) => timers.push(setTimeout(then, ms));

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
  const screen = current();
  timers.forEach(clearTimeout);
  timers = [];
  for (const one of screens) one.hidden = one !== screen;
  const name = screen.dataset.screen;
  // The laptop picture needs a wide window.
  const wide = name === 'laptop' && window.innerWidth >= 900;
  document.body.classList.toggle('wide', wide);
  $('narrow').hidden = !(name === 'laptop' && !wide);
  if (name === 'laptop' && !wide) screen.hidden = true;
  if (name === 'talk') document.documentElement.dataset.tone = 'night';
  else delete document.documentElement.dataset.tone;
  if (name === 'draft') resetDraft(screen);
  const tab = screen.dataset.tab;
  tabs.hidden = !tab;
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
function toast(text) {
  const box = $('toast');
  box.textContent = text;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 2200);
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

// Done on Home: the ring, then the next step.
function advance(screen) {
  const step = screen.querySelector('[data-home-step]');
  step.textContent = 'Read it once and send.';
  step.dataset.full = step.textContent;
  step.dataset.small = 'Read only the first line.';
  screen.querySelector('[data-count]').textContent = 'step 3 of 5';
  screen.querySelector('[data-says]').textContent = 'Step 3 of 5 is ready.';
  const segs = screen.querySelectorAll('.segs i');
  segs[1].className = 'on';
  segs[2].className = 'now';
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const data = button.dataset;
  if (data.close !== undefined) button.closest('dialog').close();
  if (data.toast) toast(data.toast);
  if (data.open) {
    if (data.label) $('about-title').textContent = data.label;
    button.closest('dialog')?.close();
    $(data.open).showModal();
  }
  if (data.state) setState(data.state);
  if (data.go) go(data.go);
  if (data.ring) {
    ring(data.ring);
    if (data.then) later(1100, () => go(data.then));
    if (data.advance !== undefined) { advance(button.closest('[data-screen]')); button.disabled = true; later(1500, () => { button.disabled = false; button.dataset.ring = 'Step 3 done.'; }); }
  }
  if (data.fill) $(data.fill).value = button.textContent;
  if (data.focus) { const box = $(data.focus); box.scrollIntoView({ block: 'center', behavior: 'smooth' }); box.focus({ preventScroll: true }); }
  if (data.hide) $(data.hide).hidden = true;
  if (data.swap) swap(button);
  if (data.show !== undefined) { const box = button.closest('label').querySelector('input'); box.type = box.type === 'password' ? 'text' : 'password'; button.textContent = box.type === 'password' ? 'Show' : 'Hide'; }
  if (data.copy !== undefined) { button.textContent = 'Copied'; later(3000, () => { button.textContent = 'Copy'; }); }
  if (data.copylink !== undefined) { navigator.clipboard?.writeText(new URL('./', location).href).catch(() => {}); button.textContent = 'Link copied'; $('copied').hidden = false; }
  if (data.paid !== undefined) { const original = button.innerHTML; button.textContent = 'Paid (preview)'; button.disabled = true; later(700, () => { button.disabled = false; button.innerHTML = original; go(window.innerWidth >= 900 ? 'home' : 'add-1'); }); }
  if (data.switchPlan !== undefined) { const year = document.querySelector('input[name="plan"]:checked').value === 'year'; setPlan(year ? 'month' : 'year'); button.closest('dialog').close(); }
  if (data.panel) { $('panel-chat').hidden = data.panel !== 'chat'; $('panel-today').hidden = data.panel === 'chat'; }
});

document.addEventListener('change', (event) => {
  if (event.target.name === 'plan') setPlan(event.target.value);
});

document.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.target;
  if (form.id === 'draft-form') {
    const screen = form.closest('[data-screen]');
    const box = form.querySelector('input');
    screen.querySelector('li.you .said').textContent = box.value.trim() || box.defaultValue;
    for (const part of screen.querySelectorAll('[data-after="1"]')) part.hidden = false;
    form.hidden = true;
    later(1200, () => {
      $('thinking').hidden = true;
      for (const part of screen.querySelectorAll('[data-after="2"]')) part.hidden = false;
      $('draft-done').hidden = false;
      screen.querySelector('.scroll').scrollTo({ top: 200, behavior: 'smooth' });
    });
    return;
  }
  if (form.dataset.toast) { toast(form.dataset.toast); form.reset(); }
  if (form.dataset.next) go(form.dataset.next);
});

window.addEventListener('hashchange', show);
window.addEventListener('resize', () => { if (current().dataset.screen === 'laptop') show(); });
show();
