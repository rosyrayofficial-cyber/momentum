// Shared plumbing: screens, bottom sheets, the back button, the keyboard, announcements.

import * as store from './store.js';

export const $ = (id) => document.getElementById(id);

// Less movement: asked for in Profile, or set on the phone itself.
export const calm = () => store.prefs.get('calm', false) || matchMedia('(prefers-reduced-motion: reduce)').matches;

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

// Read out by VoiceOver and TalkBack. While a sheet is open, only text inside it is
// read, so a sheet brings its own region.
export function announce(text, region = 'live') { $(region).textContent = text; }

// Makes a one-line field as tall as its words, so large text is never cut off.
export function growField(field) {
  field.style.height = 'auto';
  if (field.scrollHeight) field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
}

// A field for one short line that wraps. Enter saves, as in an ordinary field.
function setUpGrowingField(field) {
  field.addEventListener('input', () => {
    if (field.value.includes('\n')) field.value = field.value.replace(/\s*\n\s*/g, ' ');
    growField(field);
  });
  field.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    field.form.requestSubmit();
  });
}

// An empty field says what to type, at the top of its form.
export function needWords(field, text = 'Type a few words first.') {
  let line = field.form.querySelector('.need');
  if (!line) {
    line = el('p', 'need');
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
const PARENT = { steps: 'now', coach: 'now' };
export const setParent = (name, parent) => { PARENT[name] = parent; };

export function defineScreen(name, render) { screens[name] = render; }
export const screenName = () => currentScreen;

export function show(name, { moveFocus = true } = {}) {
  const moved = currentScreen !== name;
  // Later screens fade in. The first one is simply there, so it shows sooner.
  if (moved && currentScreen) document.documentElement.classList.add('moved');
  currentScreen = name;
  for (const key of Object.keys(screens)) $(`screen-${key}`).hidden = key !== name;
  $('tabs').hidden = name === 'focus';
  for (const tab of document.querySelectorAll('#tabs button')) {
    if (tab.dataset.screen === (PARENT[name] ?? name)) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  screens[name]();
  // A new screen starts at its top.
  if (moved) for (const part of [$(`screen-${name}`), $(`screen-${name}`).querySelector('.scroll')]) if (part) part.scrollTop = 0;
  if (moveFocus) [...$(`screen-${name}`).querySelectorAll('h1[tabindex]')].find((title) => !title.closest('[hidden]'))?.focus();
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
function dismissSheet() {
  const onDismiss = sheet?.onDismiss;
  closeSheet();
  onDismiss?.();
}

function setUpSheet(dialog) {
  dialog.querySelector('[data-close]').addEventListener('click', dismissSheet);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); dismissSheet(); });
  // Chrome may close a dialog on a second back press even when "cancel" is prevented.
  dialog.addEventListener('close', () => { if (sheet?.dialog === dialog && !dialog.open) dismissSheet(); });

  const top = dialog.querySelector('.sheet-top');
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
let onHomeBack = () => false;          // closes something open on Home; false if nothing was
export function whenBackDuringFocus(callback) { onFocusBack = callback; }
export function whenBackOnHome(callback) { onHomeBack = callback; }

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
  else if (currentScreen !== 'now') show(PARENT[currentScreen] ?? 'now');
  else if (!onHomeBack()) { history.back(); return; }      // nothing left to close: really go back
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
const ONCE = '#step-done, #done-for-now, #park-open, #steps-start, #not-this, #sheet-close button, #celebrate button';
let lastTap = null;
function ignoreSecondTap(event) {
  if (!event.detail) return;            // keyboard and screen reader
  const near = lastTap && event.timeStamp - lastTap.at < 350 && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < 30;
  const button = event.target.closest('button');
  const moved = button && lastTap?.button && button !== lastTap.button;       // another button is there now
  if (near && (moved || lastTap.inSheet || event.target.closest(ONCE))) {
    event.stopPropagation();
    event.preventDefault();
    return;
  }
  lastTap = { at: event.timeStamp, x: event.clientX, y: event.clientY, button, inSheet: Boolean(event.target.closest('#sheet-close, #celebrate')) };
}

export function setUpUi() {
  document.addEventListener('click', ignoreSecondTap, true);
  document.querySelectorAll('dialog.sheet').forEach(setUpSheet);
  document.querySelectorAll('textarea').forEach(setUpGrowingField);
  document.querySelectorAll('#tabs button').forEach((tab) => {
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
