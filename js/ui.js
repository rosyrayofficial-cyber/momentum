// Shared plumbing: screens, bottom sheets, the back button, the keyboard, announcements.

import * as store from './store.js?v=50';

export const $ = (id) => document.getElementById(id);

// Less movement: asked for under You, or set on the phone itself.
export const calm = () => store.prefs.get('calm', false) || matchMedia('(prefers-reduced-motion: reduce)').matches;

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${name}`);
  svg.append(use);
  return svg;
}

// An iPhone gives a web page no buzz to call. The one way to a tick is a switch flipped by a real
// finger, so the buttons that finish something carry an unseen one. Settings can switch it off.
export const ticks = /iPhone|iPod/.test(navigator.userAgent);
export function tickSwitch() {
  const box = el('input');
  box.type = 'checkbox';
  box.setAttribute('switch', '');
  box.tabIndex = -1;
  return box;
}
export function feel(button) {
  if (!ticks) return button;
  const label = el('label', 'feel');
  label.setAttribute('aria-hidden', 'true');
  const box = tickSwitch();
  box.addEventListener('click', (event) => event.stopPropagation());      // the button has had the tap
  label.append(box);
  button.classList.add('can-feel');
  button.append(label);
  return button;
}
export const feelOn = (wanted) => document.documentElement.classList.toggle('no-feel', !wanted);

// Read out by VoiceOver and TalkBack. While a sheet is open, only text inside it is
// read, so a sheet brings its own region.
export function announce(text, region = 'live') { $(region).textContent = text; }

// An empty field says what to type, at the top of its form.
export function needWords(field, text = 'Type a few words first.') {
  let line = field.form.querySelector('.need');
  if (!line) {
    line = el('p', 'need note');
    line.setAttribute('role', 'alert');
    field.form.prepend(line);
    field.addEventListener('input', () => { line.textContent = ''; });
  }
  line.textContent = text;
  field.focus();
}

// A small line of text that clears itself.
export function note(id, text) {
  const line = $(id);
  line.textContent = text;
  clearTimeout(line.timer);
  line.timer = setTimeout(() => { line.textContent = ''; }, 6000);
}

// ---------- Screens ----------

const screens = {};
let currentScreen = null;

// Screens without their own tab light up the tab they came from.
const PARENT = { voice: 'now', help: 'now', week: 'now' };
export const setParent = (name, parent) => { PARENT[name] = parent; };
export const parentOf = (name) => PARENT[name];
const NO_TABS = ['focus', 'voice', 'intro', 'help', 'week'];
// The strip under the clock matches the top of each screen: the dark sky on Home, the soft light on
// the talking screen and the timer, light grey everywhere else. Help and talking choose for themselves.
const TONES = { now: 'ember', focus: 'talk', tasks: 'paper', settings: 'paper', week: 'paper' };
const COLOURS = { paper: '#F2F2F5', ember: '#1C0A05', talk: '#F4F3F6' };

export function setTone(tone) {
  document.documentElement.dataset.tone = tone;
  document.querySelector('meta[name="theme-color"]').content = COLOURS[tone];
}

const leaving = {};
export const whenLeft = (name, callback) => { leaving[name] = callback; };

export function defineScreen(name, render) { screens[name] = render; }
export const screenName = () => currentScreen;

// grow.js, once it has arrived: the talking screen and the timer grow out of their buttons.
let mover = null;
export const useMover = (value) => { mover = value; };

export function show(name, { moveFocus = true } = {}) {
  mover?.settle();                          // anything still moving finishes first
  const previous = currentScreen;
  const moved = currentScreen !== name;
  // A screen that grows or folds keeps the other one in view while it does.
  const moving = moved && !calm() ? mover?.plan(previous, name) : null;
  // Later screens fade in. The first one is simply there, so it shows sooner.
  if (moved && currentScreen) document.documentElement.classList.add('moved');
  if (moved) leaving[currentScreen]?.();
  currentScreen = name;
  for (const key of Object.keys(screens)) $(`screen-${key}`).hidden = key !== name && !(moving && key === previous);
  $('tabs').hidden = NO_TABS.includes(name);
  if (TONES[name]) setTone(TONES[name]);
  for (const tab of document.querySelectorAll('#tabs button')) {
    if (tab.dataset.screen === (PARENT[name] ?? name)) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  screens[name]();
  // A new screen starts at its top.
  if (moved) for (const part of [$(`screen-${name}`), $(`screen-${name}`).querySelector('.scroll')]) if (part) part.scrollTop = 0;
  if (moving) mover.move(moving, previous, name, !NO_TABS.includes(name));
  if (moveFocus) [...$(`screen-${name}`).querySelectorAll('h1[tabindex]')].find((title) => !title.closest('[hidden]'))?.focus({ preventScroll: true });
  guardBack();
}
export function refresh() { screens[currentScreen]?.(); }

// ---------- Bottom sheets ----------

let sheet = null;       // { dialog, onDismiss }

export const openSheetId = () => sheet?.dialog.id ?? null;

export function openSheet(id, { onDismiss, focus } = {}) {
  closeSheet();
  const dialog = $(id);
  sheet = { dialog, onDismiss };
  dialog.style.transform = '';
  dialog.showModal();
  // Must happen inside the tap itself, or the iPhone keyboard won't open.
  const target = focus ?? dialog.querySelector('h2');
  if (target.tagName === 'H2') target.tabIndex = -1;
  target.focus({ preventScroll: true });
  guardBack();
}

export function closeSheet() {
  if (!sheet) return;
  const { dialog } = sheet;
  sheet = null;
  dialog.close();
}

// The user closed the sheet (close button, swipe down, or back) without choosing anything.
export function dismissSheet() {
  const onDismiss = sheet?.onDismiss;
  closeSheet();
  onDismiss?.();
}

function setUpSheet(dialog) {
  dialog.querySelector('[data-close]').addEventListener('click', dismissSheet);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); dismissSheet(); });
  // Chrome may close a dialog on a second back press even when "cancel" is prevented.
  dialog.addEventListener('close', () => { if (sheet?.dialog === dialog && !dialog.open) dismissSheet(); });

  // Swiping the top of a sheet down closes it.
  const top = dialog.querySelector('.sheet-top');
  if (!top) return;
  let startY = null;
  const distance = (event) => Math.max(0, event.clientY - startY);
  top.addEventListener('pointerdown', (event) => {
    if (event.target.closest('button')) return;
    startY = event.clientY;
    top.setPointerCapture(event.pointerId);
  });
  top.addEventListener('pointermove', (event) => {
    if (startY !== null) dialog.style.transform = `translateY(${distance(event)}px)`;
  });
  top.addEventListener('pointerup', (event) => {
    if (startY === null) return;
    const far = distance(event) > 70;
    startY = null;
    dialog.style.transform = '';
    if (far) dismissSheet();
  });
  top.addEventListener('pointercancel', () => { startY = null; dialog.style.transform = ''; });
}

// ---------- The back button and back swipe ----------

// While there is something to go back from, one extra history entry catches the back action.
let guarded = false;
let onFocusBack = () => {};
let onIntroBack = () => false;          // steps back a page; false on the first one
export function whenBackDuringFocus(callback) { onFocusBack = callback; }
export function whenBackOnIntro(callback) { onIntroBack = callback; }

export function holdBack() {
  if (guarded) return;
  history.pushState({ guard: true }, '');
  guarded = true;
}

function guardBack() {
  if (!sheet && currentScreen === 'now') return;
  holdBack();
}

function goBack() {
  guarded = false;
  if (sheet) dismissSheet();
  else if (currentScreen === 'focus') onFocusBack();
  else if (currentScreen === 'intro') { if (!onIntroBack()) { history.back(); return; } }
  else if (currentScreen !== 'now') show(PARENT[currentScreen] ?? 'now');
  else { history.back(); return; }      // nothing left to close: really go back
  guardBack();
}

// ---------- The keyboard ----------

function followKeyboard() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const update = () => {
    const keyboard = Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop));
    const root = document.documentElement;
    root.style.setProperty('--keyboard', `${keyboard}px`);
    root.style.setProperty('--visible', `${Math.round(viewport.height)}px`);
    root.classList.toggle('keyboard-open', keyboard > 80);
  };
  viewport.addEventListener('resize', update);
  viewport.addEventListener('scroll', update);
  update();
}

// ---------- Text size ----------

// The iPhone's largest accessibility sizes go past 300%. The layout is built for up to 200%.
function capTextSize() {
  const root = document.documentElement;
  root.style.fontSize = '';
  if (parseFloat(getComputedStyle(root).fontSize) > 34) root.style.fontSize = '34px';
  root.classList.toggle('large-text', parseFloat(getComputedStyle(root).fontSize) > 22);
}

// A double tap must not also press whatever appears under the finger.
const ONCE = '#step-done, #done-for-now, #done-home, #later, #frozen, #celebrate button, #intro-next-1, #intro-next-2, #voice-stop, #help-turn';
let lastTap = null;
function ignoreSecondTap(event) {
  if (!event.detail || event.target.matches('.feel input')) return;   // keyboard, screen reader, the tick's switch
  const near = lastTap && event.timeStamp - lastTap.at < 350 && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 30;
  const button = event.target.closest('button');
  const moved = button && lastTap?.button && button !== lastTap.button;       // another button is there now
  if (near && (moved || lastTap.inSheet || event.target.closest(ONCE))) {
    event.stopPropagation();
    event.preventDefault();
    return;
  }
  lastTap = { at: event.timeStamp, x: event.clientX, y: event.clientY, button, inSheet: Boolean(event.target.closest('#sheet-finish, #celebrate')) };
}

export function setUpUi() {
  document.addEventListener('click', ignoreSecondTap, true);
  for (const id of ['done-home', 'step-done', 'finish-yes']) feel($(id));
  feelOn(store.prefs.get('vibrate', true));
  document.querySelectorAll('dialog.sheet').forEach(setUpSheet);
  document.querySelectorAll('#tabs button[data-screen]').forEach((tab) => {
    tab.addEventListener('click', () => show(tab.dataset.screen));
  });
  window.addEventListener('popstate', goBack);
  document.addEventListener('touchstart', () => {}, { passive: true });   // makes :active work on iPhone
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') capTextSize();
  });
  capTextSize();
  followKeyboard();
}
