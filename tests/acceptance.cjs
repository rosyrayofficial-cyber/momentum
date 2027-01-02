// Browser versions of the acceptance tests in the brief, run in desktop Chromium
// pretending to be a phone. They catch regressions. They do NOT replace the real-phone
// checklist in docs/phone-checklist.md.   Run: npm install && npm test

const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', webmanifest: 'application/manifest+json', mp3: 'audio/mpeg' };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const MINUTE = 60_000;

let browser, base;
const tests = [];
const test = (name, run) => tests.push({ name, run });

// Serves the app under /momentum/, the same as GitHub Pages does.
function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((request, response) => {
      let file = new URL(request.url, 'http://x').pathname.replace(/^\/momentum\//, '');
      if (file === '') file = 'index.html';
      fs.readFile(path.join(ROOT, file), (error, body) => {
        response.writeHead(error ? 404 : 200, { 'content-type': TYPES[file.split('.').pop()] ?? 'text/plain' });
        response.end(error ? '' : body);
      });
    }).listen(0, () => resolve({ server, url: `http://localhost:${server.address().port}/momentum/` }));
  });
}

async function phone(options = {}) {
  // `server` answers for the account server and the AI. `on` is another browser to open the phone in.
  const { clock = false, init, url = base, first = false, offer = false, server, on = browser, ...rest } = options;
  const context = await on.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', ...rest });
  // No test ever reaches the real account server or AI. Set before the app loads, so that a
  // signed-in phone's first sync is caught too.
  await context.route('https://*.supabase.co/**', server ?? ((route) => route.abort()));
  const page = await context.newPage();
  page.problems = [];
  // People don't tap twice within a third of a second; neither does the test.
  const tap = page.tap.bind(page);
  page.tap = async (selector, options) => {
    if (/close|celebrate|next-|intro-form button|finish|step-done|keep-going|done-for-now|data-screen|add-|frozen|voice-|help-|tell-|week/.test(selector)) await page.waitForTimeout(370);
    return tap(selector, options);
  };
  page.on('pageerror', (error) => page.problems.push(error.message));
  if (clock) await page.clock.install({ time: new Date('2026-12-28T07:40:00') });
  // Most tests are about someone who has seen the first-visit screens already.
  if (!first) await page.addInitScript(() => localStorage.setItem('momentum.introDone', 'true'));
  // …and who has been offered reminders, which happens once, after the first finished task.
  if (!offer) await page.addInitScript(() => localStorage.setItem('momentum.reminderAsked', 'true'));
  for (const script of [init].flat().filter(Boolean)) await page.addInitScript(script);
  await page.goto(url);
  await page.waitForSelector('main:not([hidden])');
  // A reload counts as done only when the app is showing again, not when the files arrive.
  const reload = page.reload.bind(page);
  page.reload = async (opts) => { await reload(opts); await page.waitForSelector('main:not([hidden])'); };
  return page;
}

// Adds a task the way a person does: by telling Atlas in the box on Home. A signed-in phone asks
// the AI about it; for these set-up tasks the made-up server says no (`page.quiet`), so the phone
// keeps the words as they are.
async function add(page, title) {
  if (!(await page.isVisible('#tell-now-text'))) await openScreen(page, 'now');
  if (page.quiet) page.quiet.on = true;
  await page.fill('#tell-now-text', title);
  await page.press('#tell-now-text', 'Enter');
  await page.waitForFunction(() => { const field = document.querySelector('#tell-now-text'); return !field.value && !field.readOnly; });
  if (page.quiet) page.quiet.on = false;
  await page.waitForTimeout(370);
}
// Types into the box on Home or Tasks and presses Enter, whatever comes of it.
async function say(page, words, screen = 'now') {
  await page.fill(`#tell-${screen}-text`, words);
  await page.press(`#tell-${screen}-text`, 'Enter');
}
// With nothing typed, the circle in the box opens talking. From Home or Tasks.
const talkToAtlas = async (page) => page.tap((await page.isVisible('#tell-now')) ? '#tell-now button' : '#tell-tasks button');
const longTimer = (page) => page.evaluate(() => localStorage.setItem('momentum.minutes', '25'));
// Press with the keyboard: starts the timer without waiting for the finger's rhythm.
const startTimer = (page) => page.press('#start', 'Enter');
const openScreen = (page, name) => page.tap(`[data-screen=${name}]`);
// The timer only has "Done, next step": a whole task is ticked off on Tasks.
async function tickTimed(page) {
  const title = await page.textContent('#focus-title');
  await page.waitForTimeout(370);
  await page.tap('#timer-min');
  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: `Mark done: ${title}`, exact: true }).tap();
}
async function finishTimed(page) {
  await tickTimed(page);
  await page.tap('#celebrate [data-close]');
  await openScreen(page, 'now');
}
// One task's controls: the circle on its row ticks it off; the rest are in its sheet.
const CONTROLS = { 'Do this one': '#task-choose', Delete: '#task-delete', 'Remind me': '#task-time', 'Change time': '#task-time' };
const openTask = (page, title) => page.locator(`#open-list li:has(.row-title:text-is("${title}")) .task-open`).tap();
async function onTask(page, label) {
  const [action, title] = [label.slice(0, label.indexOf(': ')), label.slice(label.indexOf(': ') + 2)];
  if (action === 'Mark done') { await page.getByRole('button', { name: label, exact: true }).tap(); return; }
  await openTask(page, title);
  if (action.endsWith('me') || action.endsWith('time')) assert.equal((await page.textContent('#task-time')), action);
  await page.waitForTimeout(370);
  await page.tap(CONTROLS[action]);
  await page.waitForTimeout(370);          // as long as a person takes to tap the next thing
}
// Your week, from wherever the phone is.
async function openWeek(page) {
  if (await page.isVisible('#screen-week')) await page.tap('#week-back');
  if (!(await page.isVisible('#screen-settings'))) await openScreen(page, 'settings');
  await page.waitForTimeout(370);
  await page.tap('#you-week');
}
// Back out of the week (to You, where it was opened) and on to Home.
const closeWeek = async (page) => { await page.tap('#week-back'); await openScreen(page, 'now'); };
// Up today is one row on Home until it is asked for.
const openToday = async (page) => { if (await page.isVisible('#today .more')) await page.tap('#today .more'); };
const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim();
const stored = (page, store) => page.evaluate((name) => new Promise((resolve) => {
  const open = indexedDB.open('momentum');
  open.onsuccess = () => {
    const all = open.result.transaction(name).objectStore(name).getAll();
    all.onsuccess = () => { open.result.close(); resolve(all.result); };
  };
}), store);

// ---------- The tests ----------

// ---------- The first visit ----------

test('First visit: two welcome pages, one real task, its first step, and then the timer', async () => {
  const page = await phone({ first: true });
  assert.equal(await text(page, '#intro-1 h1'), 'I’m Atlas.');
  assert.equal(await page.isVisible('#tabs'), false);
  await page.tap('#intro-next-1'); await page.waitForTimeout(370);
  assert.equal(await text(page, '#intro-2 h1'), 'One Step At A Time.');
  await page.tap('#intro-next-2');
  await page.tap('#intro-form button[type=submit]');
  assert.equal(await text(page, '#intro-form .need'), 'Type a few words first.');
  await page.getByRole('button', { name: 'Write a pitch' }).tap();
  await page.tap('#intro-form button[type=submit]');
  assert.equal(await text(page, '#intro-task'), 'Write a pitch');
  const first = await text(page, '#intro-step');
  await page.tap('#intro-smaller');
  assert.notEqual(await text(page, '#intro-step'), first);
  assert.equal(await text(page, '#intro-start'), 'Start 2 minutes');
  await page.tap('#intro-smaller'); await page.tap('#intro-smaller'); await page.tap('#intro-smaller');
  assert.equal(await text(page, '#intro-step'), first, 'and back to the full step');
  await page.tap('#intro-start');
  assert.equal(await text(page, '#focus-step'), first);
  await page.tap('#done-for-now');
  await page.waitForTimeout(150);                  // writing to the phone takes a moment
  await page.reload();
  assert.equal(await page.isVisible('#screen-intro'), false, 'shown once');
  assert.equal(await text(page, '#card-title'), 'Write a pitch');
  return page;
});

test('First visit: skipping is one tap and remembered; back steps through the pages', async () => {
  const page = await phone({ first: true });
  await page.tap('#intro-next-1');
  await page.goBack();
  await page.waitForSelector('#intro-1:not([hidden])');
  await page.getByRole('button', { name: 'Skip', exact: true }).tap();
  assert.equal(await page.isVisible('#card-empty'), true);
  await page.reload();
  assert.equal(await page.isVisible('#screen-intro'), false);
  return page;
});

test('First visit: never shown to someone who already has tasks', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await page.evaluate(() => localStorage.removeItem('momentum.introDone'));
  const again = await page.context().newPage();
  await again.goto(base);
  await again.waitForSelector('main:not([hidden])');
  assert.equal(await again.isVisible('#screen-intro'), false);
  return page;
});

// ---------- Home ----------

test('A typed task gets a first step, and is still there after a restart', async () => {
  const page = await phone();
  assert.equal(await text(page, '#card-empty h1'), 'What’s the one thing?');
  await add(page, 'Write the biology report');
  await page.waitForTimeout(100);
  await page.reload();
  assert.equal(await text(page, '#card-title'), 'Write the biology report');
  assert.equal(await text(page, '#card-step'), 'Open the document and type the title.');
  assert.equal(await page.getAttribute('#start', 'aria-label'), 'Start 5-minute timer');
  assert.equal(await text(page, '#start'), '5 min');
  return page;
});

test('Three things in the bottom bar: Home, Tasks, You; no date and no procrastination words anywhere', async () => {
  const page = await phone();
  assert.deepEqual((await page.locator('#tabs button').allInnerTexts()).map((word) => word.trim()), ['Home', 'Tasks', 'You']);
  const words = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
    + fs.readdirSync(path.join(ROOT, 'js')).map((file) => fs.readFileSync(path.join(ROOT, 'js', file), 'utf8')).join('')
    + fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8');
  assert.doesNotMatch(words, /procrastinat|putting off|put(ting)? (it|this|things) off|lazy (?!river)(?=\w)(?!\|)(?=[^\/]*['’])/i);
  const shown = await page.locator('body').innerText();
  assert.doesNotMatch(shown, /Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|December|Good (morning|evening)/);
  return page;
});

test('It is called Atlas wherever a person can read it', async () => {
  const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
  const files = ['index.html', 'manifest.webmanifest', 'supabase/functions/shrink/index.ts', 'supabase/schema.sql',
    ...fs.readdirSync(path.join(ROOT, 'js')).map((file) => `js/${file}`)];
  for (const file of files) assert.doesNotMatch(read(file), /Momentum/, file);      // keys such as momentum.minutes stay
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.deepEqual([manifest.name, manifest.short_name], ['Atlas', 'Atlas']);
  const page = await phone();
  assert.equal(await page.title(), 'Atlas');
  assert.equal(await page.getAttribute('meta[name=apple-mobile-web-app-title]', 'content'), 'Atlas');
  assert.equal(await page.getAttribute('#tell-now-text', 'placeholder'), 'Tell Atlas…');
  return page;
});

test('One font on every screen', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  const oneFont = async (where) => {
    const fonts = await page.$$eval('body, body *', (nodes) => [...new Set(nodes.filter((n) => n.checkVisibility?.() ?? true).map((n) => getComputedStyle(n).fontFamily))]);
    assert.deepEqual(fonts, ['Onest, system-ui, -apple-system, sans-serif'], where);
  };
  for (const name of ['now', 'tasks', 'settings']) {
    await openScreen(page, name);
    await oneFont(name);
  }
  await openScreen(page, 'now');
  await page.tap('#help-now'); await oneFont('help'); await page.tap('#help-close');
  await talkToAtlas(page); await oneFont('talking');
  assert.equal(await page.evaluate(() => document.fonts.check('600 16px "Onest"')), true);
  return page;
});

test('Make it smaller: one tap each, a 2-minute timer, then “Still stuck?” with a way back', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  const seen = [await text(page, '#card-step')];
  for (let i = 0; i < 3; i++) { await page.tap('#frozen'); seen.push(await text(page, '#card-step')); }
  assert.equal(new Set(seen).size, 4, seen.join(' | '));
  assert.equal(await page.getAttribute('#start', 'aria-label'), 'Start 2-minute timer');
  assert.equal(await text(page, '#frozen'), 'Still stuck?');
  await page.tap('#frozen');
  await page.tap('#stuck-back');
  assert.equal(await text(page, '#card-step'), seen[0]);
  return page;
});

// Everything that can be tapped in what is showing is 48px, and 8px from the next thing.
async function targets(page, where) {
  const boxes = await page.$$eval('button, a[href], input[role=switch], form.tell input, .choices label, summary', (nodes) => nodes
    .filter((n) => n.checkVisibility() && (!document.querySelector('dialog[open]') || n.closest('dialog[open]')))
    .map((n) => {
      const r = (n.closest('label') ?? n).getBoundingClientRect();
      const view = n.closest('.scroll')?.getBoundingClientRect();
      // The bar and Undo float over the screen: what is passing under them is out of sight.
      const floor = n.closest('#tabs, .undo, dialog') ? Infinity
        : Math.min(Infinity, ...[...document.querySelectorAll('#tabs, .undo')].filter((over) => over.checkVisibility()).map((over) => over.getBoundingClientRect().top - 8));
      return { id: n.id || n.innerText, l: r.left, t: Math.max(r.top, view?.top ?? 0), r: r.right, b: Math.min(r.bottom, view?.bottom ?? Infinity, floor), full: r.height };
    })
    .filter((box) => box.b > box.t));
  for (const a of boxes) {
    assert.ok(a.r - a.l >= 47.9 && a.full >= 47.9, `${where}: ${a.id} is ${a.r - a.l}x${a.full}`);
    for (const b of boxes) {
      if (a === b) continue;
      const gap = Math.max(b.l - a.r, a.l - b.r, b.t - a.b, a.t - b.b);
      assert.ok(gap >= 7.9, `${where}: ${a.id} and ${b.id} are ${gap}px apart`);
    }
  }
}

for (const [name, viewport] of [['small iPhone', { width: 375, height: 667 }], ['390 by 844', { width: 390, height: 844 }], ['430 by 932', { width: 430, height: 932 }]]) {
  test(`The main action is under the thumb; targets are 48px with 8px gaps: ${name}`, async () => {
    const page = await phone({ viewport });
    const low = async (selector) => {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box.y >= viewport.height * 0.6, `${selector} starts at ${box.y}`);
    };
    // The box to tell Atlas and the timer's Stop sit at the top, as in the approved look.
    const top = async (selector) => {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= viewport.height * 0.25, `${selector} is at ${box.y}`);
    };
    // The four actions sit where the approved picture has them: under the step, never at the very top.
    const reach = async (selector) => {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box.y >= viewport.height * 0.25 && box.y + box.height <= viewport.height * 0.75, `${selector} is at ${box.y}`);
    };
    await top('#tell-now-text'); await top('#tell-now button'); await targets(page, 'empty');
    await add(page, 'Write the report'); await add(page, 'Call the dentist');
    for (const id of ['#done-home', '#help-now', '#start', '#later']) await reach(id);
    await top('#tell-now button'); await targets(page, 'home');
    // "Make it smaller" is said softly, under the three actions, so the top stays calm.
    const [smaller, done] = await Promise.all(['#frozen', '#done-home'].map((id) => page.locator(id).boundingBox()));
    assert.ok(smaller.y >= done.y + done.height, `Make it smaller is at ${smaller.y}`);
    await openScreen(page, 'tasks'); await top('#tell-tasks-text'); await top('#tell-tasks button'); await targets(page, 'tasks');
    await openScreen(page, 'settings'); await targets(page, 'you');
    await openScreen(page, 'now'); await page.tap('#help-now'); await targets(page, 'help, signed out'); await page.tap('#help-close');
    await talkToAtlas(page); await targets(page, 'talking, typed');
    await page.fill('#voice-text', 'water the plants'); await page.tap('#voice-form button[type=submit]');
    await page.waitForSelector('#voice-list li'); await targets(page, 'talking, list'); await page.tap('#voice-close');
    await openScreen(page, 'now'); await startTimer(page);
    await low('#step-done'); await top('#done-for-now'); await targets(page, 'timer');
    return page;
  });
}

test('Offline: the app opens, and a task can be added, started and finished', async () => {
  const own = await serve();          // its own server, so it can really be switched off
  const page = await phone({ url: own.url });
  await add(page, 'Write the report');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => (await caches.keys()).length === 1);
  await page.context().setOffline(true);
  own.server.close();
  own.server.closeAllConnections();
  await page.reload();
  await add(page, 'Call the dentist');
  await startTimer(page);
  await finishTimed(page);
  await page.waitForTimeout(100);
  const [session] = await stored(page, 'sessions');
  assert.equal(session.outcome, 'finished');
  assert.equal(await text(page, '#card-title'), 'Call the dentist');
  assert.equal(await page.evaluate(() => document.fonts.check('600 16px "Onest"')), true);
  return page;
});

// ---------- The timer ----------

test('Asleep for 12 minutes: 13 left, and no time counted twice', async () => {
  const page = await phone({ clock: true });
  await longTimer(page);
  await add(page, 'Write the report');
  await startTimer(page);
  assert.equal(await text(page, '#focus-left'), '25:00');
  assert.equal(await text(page, '#focus-words'), '25 minutes left');
  await page.clock.fastForward(12 * MINUTE);      // jumps: ticks in between never fire
  assert.equal(await text(page, '#focus-words'), '13 minutes left');
  const gone = parseFloat(await page.$eval('#ring-left', (ring) => ring.style.strokeDashoffset));
  assert.ok(Math.abs(gone - 12 / 25) < 0.005, `ring has emptied ${gone}`);
  await page.clock.fastForward(40 * MINUTE);      // comes back long after the end
  await page.clock.runFor(1100);
  assert.equal(await text(page, '#focus-words'), 'Time’s up');
  await page.tap('#done-for-now');
  await page.waitForTimeout(100);
  const [session] = await stored(page, 'sessions');
  assert.ok(session.actual_minutes <= 25, `counted ${session.actual_minutes}`);
  return page;
});

test('The phone closes the app mid-timer: it reopens on the right time', async () => {
  const page = await phone({ clock: true });
  await longTimer(page);
  await add(page, 'Write the report');
  await startTimer(page);
  await page.clock.runFor(200);
  await page.clock.fastForward(5 * MINUTE);
  await page.reload();
  assert.equal(await page.isVisible('#screen-focus'), true);
  assert.equal(await text(page, '#focus-words'), '20 minutes left');
  return page;
});

test('A timer left running for hours is closed quietly', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Write the report');
  await startTimer(page);
  await page.clock.runFor(200);
  await page.clock.fastForward(3 * 60 * MINUTE);
  await page.reload();
  assert.equal(await page.isVisible('#screen-now'), true);
  await page.waitForTimeout(100);
  const [session] = await stored(page, 'sessions');
  assert.ok(session.ended_at && session.actual_minutes === null);
  return page;
});

test('Time up: 5 more minutes carries on in the same session', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Write the report');
  await startTimer(page);
  assert.equal(await page.isVisible('#keep-going'), false);
  await page.clock.fastForward(6 * MINUTE);
  await page.clock.runFor(1100);
  await page.tap('#keep-going');
  assert.equal(await text(page, '#focus-words'), '5 minutes left');
  assert.equal(await page.isVisible('#keep-going'), false);
  assert.equal((await stored(page, 'sessions')).length, 1);
  return page;
});

test('Stop for now goes straight home, asks nothing, and keeps the step', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Write the report');
  await startTimer(page);
  await page.clock.fastForward(2 * MINUTE);
  await page.tap('#done-for-now');
  assert.equal(await page.isVisible('#screen-now'), true);
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.equal(await text(page, '#card-step'), 'Open the document and type the title.');
  await page.waitForTimeout(100);
  const [session] = await stored(page, 'sessions');
  assert.equal(session.actual_minutes, 2);
  assert.equal(session.outcome, null);
  return page;
});

test('Done gives the next step with a short moment, and can be undone', async () => {
  const page = await phone();
  await add(page, 'Clean my room');
  await startTimer(page);
  const first = await text(page, '#focus-step');
  assert.equal(await text(page, '#focus-lead'), 'Step 1 of 5');
  await page.tap('#step-done');
  await page.waitForFunction((was) => document.querySelector('#focus-step').textContent !== was, first);
  assert.equal(await text(page, '#focus-lead'), 'Step 2 of 5');
  assert.equal(await text(page, '.completion-words'), 'Done. 1 of 5');
  assert.equal(await page.locator('.completion').evaluate((n) => getComputedStyle(n).pointerEvents), 'none');
  await page.tap('#focus-undo button');
  assert.equal(await text(page, '#focus-step'), first);
  assert.equal(await text(page, '#focus-lead'), 'Step 1 of 5');
  return page;
});

test('A double tap on Done moves one step, not two', async () => {
  const page = await phone();
  await add(page, 'Clean my room');
  await startTimer(page);
  const box = await page.locator('#step-done').boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.waitForTimeout(400);
  await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y);
  await page.waitForTimeout(500);
  assert.equal(await text(page, '#focus-lead'), 'Step 2 of 5');
  return page;
});

test('Start: one tap starts, and a double tap does not finish a step', async () => {
  const page = await phone();
  await add(page, 'Clean my room');
  const box = await page.locator('#start').boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y);
  await page.waitForTimeout(500);
  assert.equal(await page.isVisible('#screen-focus'), true);
  assert.equal(await text(page, '#focus-lead'), 'Step 1 of 5');
  return page;
});

// Scrolled to if need be, and then on top where a finger would land.
const reachable = (page, selector) => page.$eval(selector, (n) => {
  n.scrollIntoView({ block: 'nearest' });
  const r = n.getBoundingClientRect();
  return n.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
});
const largeText = () => { document.documentElement.style.fontSize = '34px'; document.documentElement.classList.add('large-text'); };
const fakeKeyboard = () => {
  const fake = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, width: innerWidth });
  Object.defineProperty(window, 'visualViewport', { value: fake });
  window.openKeyboard = () => { fake.height = innerHeight - 380; fake.dispatchEvent(new Event('resize')); };
  window.closeKeyboard = () => { fake.height = innerHeight; fake.dispatchEvent(new Event('resize')); };
};

// Goes through every step until the app asks whether that was the last one.
async function toLastStep(page) {
  for (let i = 0; i < 12; i++) {
    if (await page.locator('#sheet-finish').isVisible()) return;
    await page.tap('#step-done');
    await page.waitForTimeout(420);
  }
  throw new Error('the steps never ended');
}

test('The steps reach a real end without any account; “finished” celebrates', async () => {
  const page = await phone();
  await add(page, 'Go to the gym');
  await startTimer(page);
  await toLastStep(page);
  await page.tap('#finish-yes');
  assert.equal(await text(page, '#celebrate-heading'), 'That’s your day.');
  assert.equal(await text(page, '#celebrate-goal'), 'Go to the gym');
  assert.equal(await text(page, '#celebrate-continue'), 'Back to Home');
  await page.tap('#celebrate-continue');
  assert.equal(await page.isVisible('#card-empty'), true);
  return page;
});

test('“There’s more to do” after the last step keeps one open step', async () => {
  const page = await phone();
  await add(page, 'Go to the gym');
  await startTimer(page);
  await toLastStep(page);
  await page.tap('#finish-more');
  assert.equal(await text(page, '#card-step'), 'Write down what’s left.');
  return page;
});

test('A task ticked off while its timer runs: celebrated, the next one follows, and Undo brings it back', async () => {
  const page = await phone();
  await add(page, 'Write the report'); await add(page, 'Do the dishes');
  await startTimer(page);
  await tickTimed(page);
  assert.equal(await text(page, '#celebrate-continue'), 'Next one');
  await page.tap('#celebrate-continue');
  await openScreen(page, 'now');
  assert.equal(await text(page, '#card-title'), 'Do the dishes');
  await page.tap('#card-undo button:not([data-extra])');
  assert.equal(await text(page, '#card-title'), 'Write the report');
  const [session] = await stored(page, 'sessions');
  assert.equal(session.outcome, null);
  return page;
});

// ---------- Tasks ----------

test('Tasks: do this one, mark done, and delete with 10 seconds to undo', async () => {
  const page = await phone({ clock: true });
  for (const title of ['Alpha', 'Beta', 'Gamma']) { await add(page, title); await page.clock.runFor(400); }
  await openScreen(page, 'tasks');
  await onTask(page, 'Do this one: Gamma');
  assert.equal(await text(page, '#card-title'), 'Gamma');
  await openScreen(page, 'tasks');
  await onTask(page, 'Delete: Beta');
  await page.tap('#tasks-undo button');
  assert.equal(await page.locator('#open-list li').count(), 3);
  await onTask(page, 'Delete: Beta');
  await page.clock.runFor(11_000);
  assert.equal(await page.locator('#tasks-undo').isVisible(), false);
  await page.waitForTimeout(150);
  assert.ok((await stored(page, 'tasks')).every((task) => task.title !== 'Beta'), 'the words are erased');
  await page.getByRole('button', { name: 'Mark done: Gamma' }).tap();
  await page.tap('#celebrate [data-close]');
  assert.deepEqual(await page.locator('#open-list .row-title').allInnerTexts(), ['Alpha']);
  return page;
});

test('Two quick deletes lose nothing: Undo brings both back', async () => {
  const page = await phone();
  for (const title of ['Alpha', 'Beta', 'Gamma']) await add(page, title);
  await openScreen(page, 'tasks');
  await onTask(page, 'Delete: Alpha');
  await page.waitForTimeout(400);
  await onTask(page, 'Delete: Beta');
  assert.equal(await text(page, '#tasks-undo .undo-text'), '2 deleted.');
  await page.tap('#tasks-undo button');
  assert.equal(await page.locator('#open-list li').count(), 3);
  return page;
});

test('A double tap on Delete removes one task, not the one that moves up', async () => {
  const page = await phone();
  for (const title of ['Alpha', 'Beta', 'Gamma']) await add(page, title);
  await openScreen(page, 'tasks');
  await openTask(page, 'Alpha');
  await page.waitForTimeout(400);
  const box = await page.locator('#task-delete').boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(100);
  assert.equal(await page.locator('#open-list li').count(), 2);
  return page;
});

test('The same words twice are one task', async () => {
  const page = await phone();
  await add(page, 'Write the report'); await add(page, 'write the report');
  assert.equal((await stored(page, 'tasks')).length, 1);
  return page;
});

// ---------- Talking and typing a list ----------

const titles = (page) => page.locator('#voice-list .row-title').allInnerTexts();

test('Talk to Atlas, signed out: type or dictate, get a list, start the first; nothing is sent', async () => {
  const page = await phone();
  const sent = [];
  page.on('request', (request) => request.method() !== 'GET' && sent.push(request.url()));
  await talkToAtlas(page);
  assert.equal(await page.isVisible('#tabs'), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'voice-text');
  await page.fill('#voice-text', 'I need to clean my room, email Sam and then buy milk, bread and eggs');
  await page.tap('#voice-form button[type=submit]');
  assert.deepEqual(await titles(page), ['Clean my room', 'Email Sam', 'Buy milk, bread and eggs']);
  assert.equal(await text(page, '#voice-line'), 'Got 3. Start with Clean my room.');
  await page.getByRole('button', { name: 'Remove: Email Sam' }).tap();
  assert.deepEqual(await titles(page), ['Clean my room', 'Buy milk, bread and eggs']);
  await page.tap('#voice-start');
  assert.equal(await text(page, '#focus-title'), 'Clean my room');
  assert.deepEqual(sent, []);
  return page;
});

test('A whole list made at once keeps its order', async () => {
  const page = await phone();
  await talkToAtlas(page);
  await page.fill('#voice-text', 'alpha. bravo. charlie. delta. echo. foxtrot');
  await page.tap('#voice-form button[type=submit]');
  await page.tap('#voice-close');
  await openScreen(page, 'tasks');
  assert.deepEqual(await page.locator('#open-list .row-title').allInnerTexts(), ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot']);
  return page;
});

test('Talk from Tasks: Close and Back both leave, and the list is kept', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await openScreen(page, 'tasks');
  await talkToAtlas(page);
  await page.fill('#voice-text', 'water the plants');
  await page.tap('#voice-form button[type=submit]');
  await page.tap('#voice-close');
  assert.equal(await page.isVisible('#screen-tasks'), true);
  assert.equal(await page.locator('#open-list li').count(), 2);
  await talkToAtlas(page);
  await page.goBack();
  await page.waitForSelector('#screen-tasks:not([hidden])');
  return page;
});

// A signed-in phone whose server is made up, with a pretend microphone and voice.
const signedInAccount = () => localStorage.setItem('momentum.auth', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() + 3.6e6, user: { id: 'u', email: 'a@b.c' } }));
// Its sound can't be measured (createMediaStreamSource refuses it), so only a button ends a turn.
const pretendMic = () => {
  window.mics = [];                     // every microphone that was opened
  navigator.mediaDevices.getUserMedia = async () => {
    const track = { readyState: 'live', stop() { this.readyState = 'ended'; window.micStopped = true; } };
    window.mics.push(track);
    return { getTracks: () => [track] };
  };
  window.MediaRecorder = class {
    constructor(stream) { this.stream = stream; this.state = 'inactive'; this.mimeType = 'audio/mp4'; }
    start() { this.state = 'recording'; }
    // Like the real one, a handler that was taken off is not called.
    stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['sound'], { type: 'audio/mp4' }) }); this.onstop?.(); }
  };
};
// The phone's own voice. It only says when it has finished if the test sets `speechEnds`.
const pretendVoice = () => {
  window.spoken = [];
  window.speechSynthesis.speak = (words) => {
    if (!words.text) return;            // the silent one that unlocks the voice on an iPhone
    window.spoken.push(words.text);
    if (window.speechEnds) setTimeout(() => words.onend?.(new Event('end')), 200);
  };
  window.speechSynthesis.cancel = () => {};
};
// `reply(body)` stands in for the server function when talking or helping: an answer, or a number
// for an error. It may take its time. What was sent is in `page.sent`, and when in `page.sentAt`.
async function signedInPhone(reply, { init = [], realMic = false, ...options } = {}) {
  const sent = [];
  const sentAt = [];
  const steps = [];                   // the next-step suggestions a signed-in phone also asks for
  const quiet = { on: false };        // while `add` sets a task up
  const page = await phone({
    init: [signedInAccount, pretendVoice, ...(realMic ? [] : [pretendMic]), ...[init].flat()],
    server: async (route) => {
      if (!route.request().url().includes('/functions/v1/shrink')) return route.abort();
      const body = route.request().postDataJSON();
      if (!body.mode || quiet.on) {     // the stored step, or the words as typed, are used instead
        steps.push(body);
        return route.fulfill({ status: 502, contentType: 'application/json', body: '{}' });
      }
      sent.push(body);
      sentAt.push(Date.now());
      const answer = await reply(body);
      return route.fulfill({ status: typeof answer === 'number' ? answer : 200, contentType: 'application/json', body: JSON.stringify(typeof answer === 'number' ? {} : answer) })
        .catch(() => {});             // the phone was closed while the answer was on its way
    },
    ...options,
  });
  return Object.assign(page, { sent, sentAt, steps, quiet });
}
const micsOpen = (page) => page.evaluate(() => window.mics.filter((track) => track.readyState === 'live').length);
const LIST = { text: 'clean my room and email Sam', reply: 'I wrote down two things. Start with your room.',
  tasks: [{ title: 'Clean my room', step: 'Pick one thing off the floor.', minutes: 1 }, { title: 'Email Sam', step: null, minutes: 2 }] };

test('Talking, signed in: the recording becomes a list with a calm answer', async () => {
  const page = await signedInPhone(() => LIST);
  await talkToAtlas(page);
  assert.equal(await text(page, '#voice-heading'), 'Go');
  assert.equal(await text(page, '#voice-line'), 'Say what needs doing.');
  await page.waitForTimeout(700);
  await page.tap('#voice-stop');
  await page.waitForSelector('#voice-list li');
  assert.deepEqual(await titles(page), ['Clean my room', 'Email Sam']);
  assert.equal(await text(page, '#voice-line'), 'I wrote down two things. Start with your room.');
  assert.equal(await page.evaluate(() => window.micStopped), true, 'the microphone is let go');
  assert.equal(await micsOpen(page), 0);
  assert.deepEqual(Object.keys(page.sent[0]).sort(), ['audio', 'mode', 'now', 'speak', 'type', 'v']);       // "now" is the time, for reminders
  assert.deepEqual(await page.evaluate(() => window.spoken), ['I wrote down two things. Start with your room.']);
  const tasks = await stored(page, 'tasks');
  assert.equal(tasks.find((task) => task.title === 'Clean my room').first_step, 'Pick one thing off the floor.');
  assert.ok(tasks.find((task) => task.title === 'Email Sam').first_step, 'a stored step fills the gap');
  await page.tap('#voice-close');
  assert.equal(await text(page, '#card-title'), 'Clean my room', 'the one said to begin with is on Home');
  return page;
});

test('Talking: leaving while listening sends nothing', async () => {
  const page = await signedInPhone(() => LIST);
  await talkToAtlas(page);
  await page.waitForTimeout(700);
  await page.tap('#voice-close');
  await page.waitForTimeout(500);
  assert.equal(page.sent.length, 0);
  assert.equal(await page.evaluate(() => window.micStopped), true);
  assert.equal(await micsOpen(page), 0);
  return page;
});

test('Talking: if the AI can’t be reached you can type, and the phone makes the list', async () => {
  const page = await signedInPhone(() => 502);
  await talkToAtlas(page);
  await page.waitForTimeout(700);
  await page.tap('#voice-stop');
  await page.waitForSelector('#voice-form:not([hidden])');
  assert.equal(await text(page, '#voice-line'), 'Didn’t catch that. Type it here instead.');
  await page.fill('#voice-text', 'wash the car then call mum');
  await page.tap('#voice-form button[type=submit]');
  await page.waitForSelector('#voice-list li');
  assert.deepEqual(await titles(page), ['Wash the car', 'Call mum']);
  return page;
});

test('Talking: no microphone means typing, with no dead end', async () => {
  const page = await signedInPhone(() => LIST);
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new Error('denied'); }; });
  await talkToAtlas(page);
  await page.waitForSelector('#voice-form:not([hidden])');
  assert.equal(await text(page, '#voice-line'), 'The microphone isn’t available. You can type it here instead.');
  return page;
});

test('Words about self-harm get help lines, never a task or an AI', async () => {
  const page = await phone();
  const sent = [];
  page.on('request', (request) => request.method() !== 'GET' && sent.push(request.url()));
  for (const screen of ['now', 'tasks']) {
    await openScreen(page, screen);
    await say(page, 'I want to die', screen);
    assert.match(await text(page, `#${screen}-care`), /113 or 0800-0113.*findahelpline\.com/);
    await page.fill(`#tell-${screen}-text`, '');
    assert.equal(await page.isVisible(`#${screen}-care`), false);
  }
  await openScreen(page, 'now');
  await talkToAtlas(page);
  await page.fill('#voice-text', 'clean my room. i want to die');
  await page.tap('#voice-form button[type=submit]');
  assert.match(await text(page, '#voice-care'), /findahelpline\.com/);
  assert.equal((await stored(page, 'tasks')).length, 0, 'nothing was saved');
  assert.deepEqual(sent, []);
  return page;
});

test('Words about self-harm on the first visit are never saved', async () => {
  const page = await phone({ first: true });
  await page.tap('#intro-next-1'); await page.waitForTimeout(370); await page.tap('#intro-next-2');
  await page.fill('#intro-input', 'i just want to disappear');
  await page.tap('#intro-form button[type=submit]');
  assert.match(await text(page, '#intro-care'), /findahelpline\.com/);
  assert.equal((await stored(page, 'tasks')).length, 0);
  return page;
});

test('Spoken words about self-harm are answered with help, and never saved', async () => {
  const page = await signedInPhone(() => ({ text: 'I want to die', tasks: [], reply: '' }));
  await talkToAtlas(page);
  await page.waitForTimeout(700);
  await page.tap('#voice-stop');
  await page.waitForSelector('#voice-care:not([hidden])');
  assert.equal((await stored(page, 'tasks')).length, 0);
  return page;
});

// ---------- You ----------

test('Your week: tasks done and time on the timer, never a zero', async () => {
  const page = await phone({ clock: true });          // Monday 28 December
  await openWeek(page);
  assert.equal(await text(page, '#week-big'), 'A fresh week');
  assert.equal(await page.textContent('#week-sub'), '');
  assert.equal(await page.isVisible('#week-empty'), true);
  assert.equal(await page.isVisible('#chart'), false);
  assert.equal(await page.isVisible('#tabs'), false);
  await closeWeek(page);
  await add(page, 'Write the report');
  await startTimer(page);
  await page.clock.fastForward(3 * MINUTE);
  await finishTimed(page);
  await openWeek(page);
  assert.equal(await text(page, '#week-range'), '28 December – 3 January');
  assert.equal(await text(page, '#week-big'), '1 task done');
  assert.equal(await text(page, '#week-sub'), '3 min on the timer');
  assert.match(await page.getAttribute('#chart', 'aria-label'), /Monday 1, Tuesday 0/);
  return page;
});

test('The timer length under You is the one that starts', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await openScreen(page, 'settings');
  await page.locator('.choices label', { hasText: '10 min' }).tap();
  await openScreen(page, 'now');
  assert.equal(await page.getAttribute('#start', 'aria-label'), 'Start 10-minute timer');
  return page;
});

test('A phone in dark mode gets the same light look', async () => {
  const page = await phone({ colorScheme: 'dark' });
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(242, 242, 245)');
  assert.equal(await page.getAttribute('meta[name=theme-color]', 'content'), '#1C0A05');
  return page;
});

test('Each screen’s colour is shared with the phone’s own bars: dark over Home’s sky, soft light on talking and the timer, grey elsewhere', async () => {
  const page = await signedInPhone((body) => (body.audio ? LIST : { reply: 'Who is it for?', draft: null }));
  await add(page, 'Write the report');
  const colour = () => page.evaluate(() => [document.querySelector('meta[name=theme-color]').content, getComputedStyle(document.documentElement).backgroundColor]);
  const sky = ['#1C0A05', 'rgb(242, 242, 245)'];
  const grey = ['#F2F2F5', 'rgb(242, 242, 245)'];
  const light = ['#F4F3F6', 'rgb(244, 243, 246)'];
  assert.deepEqual(await colour(), sky, 'now');
  for (const name of ['tasks', 'settings']) {
    await openScreen(page, name);
    assert.deepEqual(await colour(), grey, name);
  }
  await openScreen(page, 'now');
  await page.tap('#help-now');
  assert.deepEqual(await colour(), grey, 'the help chat');
  await page.locator('#help-chat li.ai').waitFor();
  await page.tap('#help-mic');
  assert.deepEqual(await colour(), light, 'talking in the help chat');
  await page.tap('#help-close');
  assert.deepEqual(await colour(), sky, 'back on Home');
  await talkToAtlas(page);
  assert.deepEqual(await colour(), light, 'talking');
  await page.tap('#voice-close');
  assert.deepEqual(await colour(), sky);
  await startTimer(page);
  assert.deepEqual(await colour(), light, 'the timer');
  return page;
});

test('A phone that can’t talk (signed out, or offline) makes a typed list on a light screen, without the circle', async () => {
  for (const signedIn of [false, true]) {
    const page = signedIn ? await signedInPhone(() => LIST) : await phone();
    if (signedIn) await page.context().setOffline(true);
    await talkToAtlas(page);
    await page.fill('#voice-text', 'water the plants');
    await page.tap('#voice-form button[type=submit]');
    await page.waitForSelector('#voice-list li');
    assert.equal(await page.isVisible('#voice-orb'), false);
    assert.equal(await page.getAttribute('meta[name=theme-color]', 'content'), '#F4F3F6');
    assert.deepEqual(page.problems, []);
    if (signedIn) return page;
    await page.context().close();
  }
});

test('iPhone: how to add to the home screen is under You, not in the way on Home', async () => {
  const page = await phone({ userAgent: IPHONE });
  assert.equal(await page.isVisible('#install'), false);
  await openScreen(page, 'settings');
  assert.match(await text(page, '#install'), /Add to Home Screen/);
  return page;
});

test('Android: the install button appears under You when the phone offers it', async () => {
  const page = await phone();
  await openScreen(page, 'settings');
  assert.equal(await page.isVisible('#install'), false);
  await page.evaluate(() => window.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true })));
  await openScreen(page, 'now'); await openScreen(page, 'settings');
  assert.equal(await page.isVisible('#install-yes'), true);
  return page;
});

// Stands in for the phone's sound system and notes which recording was played.
const fakeAudio = () => {
  window.played = [];
  const realFetch = window.fetch.bind(window);
  window.fetch = async (url, options) => {
    const answer = await realFetch(url, options);
    const name = /sounds\/(\w+)\.mp3/.exec(String(url))?.[1];
    if (!name) return answer;
    return { arrayBuffer: async () => Object.assign(new ArrayBuffer(8), { name, bytes: (await answer.arrayBuffer()).byteLength }) };
  };
  const gain = () => ({ gain: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {}, setTargetAtTime() {} }, connect: (node) => node });
  window.AudioContext = class {
    state = 'running'; currentTime = 0; destination = {};
    resume() { return Promise.resolve(); }
    suspend() { return Promise.resolve(); }
    decodeAudioData(data) { return data.bytes > 1000 ? Promise.resolve({ name: data.name }) : Promise.reject(new Error('empty')); }
    createGain() { return gain(); }
    createBufferSource() {
      const source = { connect: (node) => node, start: () => window.played.push(source.buffer.name), stop: () => window.played.push(`stop ${source.buffer.name}`) };
      return source;
    }
  };
};
const heard = async (page) => { await page.waitForTimeout(300); return page.evaluate(() => window.played.splice(0)); };

test('Sounds: effects on and music off at first, and each switch works on its own', async () => {
  const page = await phone({ init: fakeAudio });
  await add(page, 'Clean my room');
  await heard(page);
  await startTimer(page);
  assert.deepEqual(await heard(page), ['focus_start']);
  await page.tap('#step-done');
  assert.deepEqual(await heard(page), ['task_complete']);
  await page.waitForTimeout(1700);
  await page.tap('#done-for-now');
  assert.deepEqual(await heard(page), [], 'stopping early is not a finish: no sound');

  await openScreen(page, 'settings');
  assert.equal(await page.isChecked('#effects'), true);
  await page.tap('#effects');
  await page.tap('#more summary');
  assert.equal(await page.isChecked('#music'), false);
  await page.tap('#music');
  assert.deepEqual(await heard(page), ['ambient'], 'music starts when switched on');
  await openScreen(page, 'now'); await startTimer(page);
  assert.deepEqual(await heard(page), [], 'no effects when they are off');
  await page.tap('#done-for-now');
  await openScreen(page, 'settings'); await page.tap('#music');
  assert.deepEqual(await heard(page), ['stop ambient']);
  await page.tap('#effects');
  assert.deepEqual(await heard(page), ['task_complete'], 'turning them on plays one, so you know what you chose');
  return page;
});

test('Sounds: someone who had both old sounds off stays silent', async () => {
  const page = await phone({ init: () => { localStorage.setItem('momentum.startSound', 'false'); localStorage.setItem('momentum.endSound', 'false'); } });
  await openScreen(page, 'settings');
  assert.equal(await page.isChecked('#effects'), false);
  return page;
});

// ---------- Reading, moving, and getting back ----------

// Nothing showing sticks out sideways, and no button lies over another.
async function fits(page, where) {
  const bad = await page.evaluate(() => {
    const dialog = document.querySelector('dialog[open]');
    const roots = dialog ? [dialog] : [document.querySelector('main:not([hidden])'), ...document.querySelectorAll('#tabs:not([hidden])')];
    const all = (selector) => roots.flatMap((root) => [...root.querySelectorAll(selector)]);
    const out = [];
    for (const n of all('button, a[href], h1, h2, p, span, textarea, form.tell input')) {
      if (!n.checkVisibility()) continue;
      const r = n.getBoundingClientRect();
      if (r.right > innerWidth + 1 || r.left < -1 || (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== 'inline' && !n.closest('.visually-hidden'))) out.push(n.id || n.textContent);
    }
    // Only the part of a button that shows: the rest is scrolled out of sight. At large sizes the
    // whole screen scrolls, above the bar.
    const buttons = all('button').filter((n) => n.checkVisibility()).map((n) => {
      const r = n.getBoundingClientRect();
      const views = [n.closest('.scroll'), n.closest('main')].filter((v) => v && getComputedStyle(v).overflowY !== 'visible').map((v) => v.getBoundingClientRect());
      const under = [...document.querySelectorAll('#tabs, .undo')].filter((over) => over.checkVisibility() && getComputedStyle(over.closest('.actions') ?? over).position !== 'static');
      const floor = n.closest('#tabs, .undo') ? Infinity : Math.min(Infinity, ...under.map((over) => over.getBoundingClientRect().top));
      return [n.textContent.trim(), { left: r.left, right: r.right, top: Math.max(r.top, ...views.map((v) => v.top)), bottom: Math.min(r.bottom, floor, ...views.map((v) => v.bottom)) }];
    }).filter(([, box]) => box.bottom > box.top + 1);
    for (const [a, p] of buttons) for (const [b, q] of buttons) {
      if (a !== b && p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) out.push(`${a} overlaps ${b}`);
    }
    return out;
  });
  assert.deepEqual(bad, [], where);
}

test('Text at 200%: nothing overflows sideways or overlaps, and the main actions can be reached', async () => {
  const page = await phone({ viewport: { width: 390, height: 760 } });
  await add(page, 'Write the introduction for the biology report'); await add(page, 'Do the dishes');
  await page.evaluate(largeText);
  await fits(page, 'home');
  for (const id of ['#card-step', '#help-now', '#start', '#frozen', '#tell-now-text', '#tell-now button']) assert.ok(await reachable(page, id), `${id} is cut off`);
  await openScreen(page, 'tasks'); await fits(page, 'tasks');
  for (const id of ['#tell-tasks-text', '#tell-tasks button']) assert.ok(await reachable(page, id), `${id} is cut off`);
  await openScreen(page, 'settings'); await fits(page, 'you');
  await openScreen(page, 'now'); await page.tap('#help-now'); await fits(page, 'help, signed out');
  assert.ok(await reachable(page, '#help-signin'), '#help-signin is cut off');
  await page.tap('#help-close');
  await talkToAtlas(page); await fits(page, 'talking, typed');
  await page.fill('#voice-text', 'wash the car'); await page.locator('#voice-form button[type=submit]').tap();
  await page.waitForSelector('#voice-list li'); await fits(page, 'talking, list');
  assert.ok(await reachable(page, '#voice-start'), '#voice-start is cut off');
  await page.tap('#voice-close');
  await openScreen(page, 'now'); await startTimer(page); await fits(page, 'timer');
  for (const id of ['#focus-step', '#help-focus', '#step-done', '#done-for-now', '#pause-timer']) assert.ok(await reachable(page, id), `${id} is cut off`);
  return page;
});

test('Reading order is Atlas’s line, step number, step, task, Done, Help, timer, smaller, then the box; every control has a name', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  const tree = await page.locator('#screen-now').ariaSnapshot();
  const order = ['Got it. Start here.', 'Step 1 of 5', 'Open the document and type the title.', 'Write the report',
    'button "Done"', 'button "Help me with this"', 'button "Start 5-minute timer"', 'button "Make it smaller"', 'textbox "Tell Atlas"', 'button "Talk to Atlas"'].map((part) => tree.indexOf(part));
  assert.ok(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), tree);
  const nameless = await page.$$eval('button, input[type=text]', (nodes) => nodes
    .filter((n) => n.checkVisibility() && !(n.tagName === 'BUTTON' && n.textContent.trim()) && !n.ariaLabel && !n.labels?.length).map((n) => n.outerHTML));
  assert.deepEqual(nameless, []);
  return page;
});

test('The box to tell Atlas stays above a simulated keyboard, on Home and on Tasks', async () => {
  const page = await phone({ init: fakeKeyboard });
  await add(page, 'Write the report');
  for (const screen of ['now', 'tasks']) {
    await openScreen(page, screen);
    await page.tap(`#tell-${screen}-text`);
    await page.evaluate(() => window.openKeyboard());
    for (const selector of [`#tell-${screen}-text`, `#tell-${screen} button`]) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= 844 - 380, `${selector} ends at ${box.y + box.height}`);
    }
    assert.equal(await page.evaluate(() => document.activeElement.id), `tell-${screen}-text`);
    await page.evaluate(() => { window.closeKeyboard(); document.activeElement.blur(); });
  }
  return page;
});

test('A sheet’s button stays above a simulated keyboard', async () => {
  const page = await phone({ init: fakeKeyboard });
  await openScreen(page, 'settings');
  await page.tap('#account-open');
  await page.tap('#account-password');
  await page.evaluate(() => window.openKeyboard());
  const box = await page.locator('#account-submit').boundingBox();
  assert.ok(box.y + box.height <= 844 - 380, `Sign in ends at ${box.y + box.height}`);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'account-password');
  return page;
});

test('Reduced motion holds still; otherwise a sheet slides in 450 ms', async () => {
  for (const reducedMotion of ['reduce', 'no-preference']) {
    const page = await phone({ reducedMotion });
    await openScreen(page, 'settings');
    await page.tap('#account-open');
    const style = await page.$eval('#sheet-account', (n) => { const s = getComputedStyle(n); return [s.animationName, parseFloat(s.animationDuration)]; });
    if (reducedMotion === 'reduce') assert.equal(style[0], 'none');
    else assert.deepEqual(style, ['up', 0.45]);
    await page.context().close();
  }
});

test('Back closes a sheet, then a screen; from the timer it goes Home and the timer keeps running', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await openScreen(page, 'settings');
  await page.tap('#account-open');
  await page.goBack();
  await page.waitForSelector('#sheet-account', { state: 'hidden' });
  assert.equal(await page.isVisible('#screen-settings'), true);
  await page.goBack();
  await page.waitForSelector('#screen-now:not([hidden])');
  await openScreen(page, 'tasks');
  await page.goBack();
  await page.waitForSelector('#screen-now:not([hidden])');
  await startTimer(page);
  await page.goBack();
  await page.waitForSelector('#screen-now:not([hidden])');
  await page.waitForTimeout(370);
  assert.ok(!(await stored(page, 'sessions'))[0].ended_at, 'still running');
  assert.match(await page.getAttribute('#start', 'aria-label'), /^Back to the timer, [45]:\d\d left$/);
  await page.tap('#start');
  await page.waitForSelector('#screen-focus:not([hidden])');
  assert.equal((await stored(page, 'sessions')).length, 1, 'the same timer');
  await page.tap('#done-for-now');
  await page.waitForTimeout(100);
  assert.ok((await stored(page, 'sessions'))[0].ended_at);
  return page;
});

test('Swiping a sheet down closes it', async () => {
  const page = await phone();
  await openScreen(page, 'settings');
  await page.tap('#account-open');
  await page.waitForTimeout(300);
  const box = await page.locator('#account-heading').boundingBox();
  await page.mouse.move(box.x + 20, box.y + 10); await page.mouse.down();
  await page.mouse.move(box.x + 20, box.y + 160, { steps: 5 }); await page.mouse.up();
  assert.equal(await page.isVisible('#sheet-account'), false);
  return page;
});

test('On the narrowest common iPhone, task rows and the task sheet fit, with full-size targets', async () => {
  const page = await phone({ viewport: { width: 375, height: 667 } });
  for (const title of ['Clean my room', 'Write the introduction for the biology report and send it to Sam']) await add(page, title);
  await openScreen(page, 'tasks');
  await fits(page, 'tasks'); await targets(page, 'tasks');
  await openTask(page, 'Clean my room');
  await page.waitForTimeout(370);
  await fits(page, 'task sheet'); await targets(page, 'task sheet');
  return page;
});

test('If the app can’t start, it says so and offers another try instead of an empty screen', async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const page = await context.newPage();
  let broken = true;
  await context.route('**/js/ui.js*', (route) => (broken ? route.abort() : route.continue()));
  await page.goto(base);
  await page.waitForSelector('#boot-again', { state: 'visible', timeout: 15_000 });
  assert.match(await page.locator('#boot-text').innerText(), /didn’t open\. Your tasks are safe\./);
  broken = false;
  await page.tap('#boot-again');
  await page.waitForSelector('main:not([hidden])');
  assert.equal(await page.locator('#boot').count(), 0, 'gone once the app has started');
  await context.close();
});

// ---------- Data ----------

test('You shows the same version the offline copy was built from', async () => {
  const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
  assert.equal(read('js/version.js').match(/VERSION = (\d+)/)[1], read('sw.js').match(/momentum-(\d+)'/)[1]);
  const listed = read('sw.js');
  for (const file of fs.readdirSync(path.join(ROOT, 'js'))) assert.ok(listed.includes(`'js/${file}'`), `${file} is missing from sw.js`);
});

test('Start over asks first, then leaves a brand new app, first visit and all', async () => {
  // Not the usual helper: that one marks the first visit as seen on every load.
  const page = await phone({ first: true });
  await page.getByRole('button', { name: 'Skip', exact: true }).tap();
  await add(page, 'Write the report');
  await page.evaluate(() => localStorage.setItem('momentum.help', JSON.stringify({ any: [{ from: 'you', text: 'private words' }] })));
  await openScreen(page, 'settings'); await page.tap('#data summary');
  await page.tap('#over-open'); await page.tap('#over-no');
  assert.equal((await stored(page, 'tasks')).length, 1);
  await page.tap('#over-open');
  await Promise.all([page.waitForEvent('load'), page.tap('#over-yes')]);
  await page.waitForSelector('#screen-intro:not([hidden])');
  assert.equal((await stored(page, 'tasks')).length, 0);
  assert.doesNotMatch(await page.evaluate(() => Object.values(localStorage).join()), /private words/);
  return page;
});

test('Delete removes everything from the phone, and an old Undo cannot bring it back', async () => {
  const page = await phone();
  await add(page, 'Write the report'); await add(page, 'Do the dishes');
  await page.evaluate(() => localStorage.setItem('momentum.help', JSON.stringify({ any: [{ from: 'you', text: 'private words' }] })));
  await openScreen(page, 'tasks');
  await onTask(page, 'Delete: Do the dishes');
  await openScreen(page, 'settings'); await page.tap('#data summary'); await page.tap('#delete-open'); await page.tap('#delete-yes');
  await page.waitForSelector('#card-empty:not([hidden])');
  assert.doesNotMatch(await page.evaluate(() => Object.values(localStorage).join()), /private words/, 'the help chats are gone too');
  assert.equal(await page.locator('.undo:not([hidden])').count(), 0);
  assert.equal((await stored(page, 'tasks')).length, 0);
  return page;
});

test('Built-in first steps fit the task, in English and Dutch', async () => {
  const { shrink, frozenSteps } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(ROOT, 'js/steps.js'), 'utf8')));
  const cases = {
    'Cancel gym membership': 'Search the company name on your phone.', 'Running shoes return': 'Put the item by the door.',
    'Huisarts bellen': 'Search the clinic name on your phone.', 'Bank bellen': 'Open your contacts and find them.',
    'Afwas': 'Wash one plate.', 'Was doen': 'Put one armful in the machine.', 'Boodschappen': 'Open the fridge and look inside.',
    'Fiets repareren': 'Put the tools on the table.', 'Update my CV': 'Open your old CV.', 'Send the report': 'Find the file you need to send.',
    'Book train tickets': 'Open the booking app or website.', 'Finish the book': 'Open it and read one paragraph.',
    'Write the book report': 'Open the document and type the title.', 'Belastingaangifte': 'Open your tax website.',
    'Scriptie schrijven': 'Open the document and type the title.', 'Go to the gym': 'Put your gym clothes on.',
    'It was a long week': 'Write down the very first thing.', 'Text the landlord': 'Open the message and type “Hi”.',
  };
  for (const [title, step] of Object.entries(cases)) assert.equal(shrink(title).step, step, title);
  for (const title of Object.keys(cases)) {
    const steps = frozenSteps(title);
    assert.equal(new Set(steps).size, 3, title);
    for (const step of [...steps, shrink(title).step]) assert.ok(step.split(' ').length <= 7, step);
  }
});

test('Every first step has smaller ways in, all short', async () => {
  const source = fs.readFileSync(path.join(ROOT, 'js/steps.js'), 'utf8');
  const { chainFor, frozenSteps, shrink } = await import('data:text/javascript,' + encodeURIComponent(source));
  const firsts = [...source.matchAll(/step: (['"])(.+?)\1,/g)].map((m) => m[2]);
  const then = [...source.matchAll(/^  "(.+?)": \[/gm)].map((m) => m[1]);
  for (const first of firsts) assert.ok(then.includes(first), first);
  for (const title of ['go to the gym', 'tax return', 'buy running shoes', 'walk the dog', 'something else']) {
    for (const step of [...chainFor(title), ...frozenSteps(title)]) assert.ok(step.split(' ').length <= 8, step);
    assert.equal(frozenSteps(title, shrink(title).step).length, 3);
  }
});

test('Template steps follow the rules: 7 words or fewer', async () => {
  const source = fs.readFileSync(path.join(ROOT, 'js/steps.js'), 'utf8');
  const steps = [...source.matchAll(/(?:step: |DESK = |AWAY = |PHONE = )(['"])(.+?)\1[,;]/g)].map((m) => m[2]);
  assert.ok(steps.length >= 24, `${steps.length} found`);
  for (const step of steps) assert.ok(step.split(' ').length <= 7, step);
});

test('The offline copy lists every file, and JavaScript is under 80 KB', async () => {
  const list = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  for (const file of fs.readdirSync(path.join(ROOT, 'js'))) assert.ok(list.includes(`'js/${file}'`), `${file} is missing from sw.js`);
  // What the first screen waits for: the page's scripts and everything they import up front.
  const first = new Set([...fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').matchAll(/<script[^>]*src="js\/([\w-]+\.js)/g)].map((m) => m[1]));
  for (const file of first) {
    for (const [, next] of fs.readFileSync(path.join(ROOT, 'js', file), 'utf8').matchAll(/^import\s[^;]*?from\s+'\.\/([\w-]+\.js)/gm)) first.add(next);
  }
  assert.ok(first.size > 15);
  const size = [...first].reduce((sum, file) => sum + zlib.gzipSync(fs.readFileSync(path.join(ROOT, 'js', file))).length, 0);
  assert.ok(size < 80 * 1024);
  for (const [, file] of list.matchAll(/'((?:js|css|fonts|icons|public)\/[^']+)'/g)) assert.ok(fs.existsSync(path.join(ROOT, file)), `sw.js lists ${file}, which is gone`);
  console.log(`      JavaScript: ${(size / 1024).toFixed(1)} KB compressed`);
});

// ---------- The bottom bar ----------

test('The bar: three equal tabs; the circle in the box opens talking, and Close and Back return there', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  assert.equal(await page.locator('#tab-talk, #say-task, #say-first, #add-first, #add-task, #sheet-capture').count(), 0, 'talking and typing live in the box now');
  const widths = await page.locator('#tabs button').evaluateAll((all) => all.map((button) => button.getBoundingClientRect().width));
  assert.ok(Math.max(...widths) - Math.min(...widths) <= 2, `tabs are ${widths}`);
  for (const [name, screen, label] of [['now', '#screen-now', 'Home'], ['tasks', '#screen-tasks', 'Tasks'], ['settings', '#screen-settings', 'You']]) {
    await openScreen(page, name);
    assert.equal(await text(page, '#tabs [aria-current]'), label);
    assert.equal(await page.locator('form.tell:visible').count(), name === 'settings' ? 0 : 1);
    if (name === 'settings') continue;
    await talkToAtlas(page);
    assert.equal(await page.isVisible('#screen-voice'), true);
    assert.equal(await page.isVisible('#tabs'), false);
    await page.tap('#voice-close');
    assert.equal(await page.isVisible(screen), true, `Close returns to ${label}`);
    await talkToAtlas(page);
    await page.goBack();
    await page.waitForSelector(`${screen}:not([hidden])`);
  }
  await openScreen(page, 'now');
  await page.tap('#help-now');
  assert.equal(await page.isVisible('#tabs'), false, 'no bar in the help chat');
  await page.tap('#help-close');
  await startTimer(page);
  assert.equal(await page.isVisible('#tabs'), false, 'no bar on the timer');
  return page;
});

// ---------- Home: under the step ----------

const figuresIn = (page, box) => page.locator(`${box} > div:visible`).evaluateAll((all) => all.map((one) => `${one.querySelector('dt').textContent} ${one.querySelector('dd').textContent}`));

test('Home names the task and which step this is; the week card waits for a finished task, and counts tasks', async () => {
  const page = await phone();
  await add(page, 'Clean my room'); await add(page, 'Do the dishes');
  await openToday(page);
  assert.equal(await page.isVisible('#home-week'), false, 'never a zero');
  assert.equal(await text(page, '#card-title'), 'Clean my room');
  assert.equal(await page.textContent('#card-count'), 'Step 1 of 5');
  assert.equal(await page.isVisible('#card-count'), true);
  await startTimer(page); await page.tap('#step-done'); await page.tap('#done-for-now');
  assert.equal(await page.textContent('#card-count'), 'Step 2 of 5');
  assert.equal(await page.isVisible('#home-week'), false, 'a step is not a task');
  await startTimer(page); await finishTimed(page);
  assert.equal(await text(page, '#home-week'), '1 task done this week');
  assert.equal(await text(page, '#card-title'), 'Do the dishes');
  assert.match(await page.textContent('#card-count'), /^Step 1 of \d$/);
  return page;
});

test('Your week counts time and finished tasks, not deleted ones, and still does the next day', async () => {
  const page = await phone({ clock: true });          // Monday 28 December
  await add(page, 'Write the report'); await add(page, 'Do the dishes'); await add(page, 'Call the dentist');
  const week = async () => {
    await openWeek(page);
    return [await text(page, '#week-big'), await page.textContent('#week-sub')];
  };
  await startTimer(page);
  await page.clock.fastForward(3 * MINUTE);
  await page.tap('#done-for-now');
  assert.deepEqual(await week(), ['3 min on the timer', '']);
  await closeWeek(page);
  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Mark done: Do the dishes' }).tap();
  await page.tap('#celebrate [data-close]');
  await page.waitForTimeout(400);
  await onTask(page, 'Delete: Call the dentist');     // deleting is not finishing
  assert.deepEqual(await week(), ['1 task done', '3 min on the timer']);
  await page.clock.runFor(11_000);
  await page.waitForTimeout(150);
  await page.clock.fastForward(24 * 60 * MINUTE);     // the next day
  await page.reload();
  assert.deepEqual(await week(), ['1 task done', '3 min on the timer'], 'the week still counts, without the deleted one');
  return page;
});

test('A short phone (640px) keeps the step, help, Start, the box and all of “Make it smaller” in view', async () => {
  const page = await phone({ viewport: { width: 360, height: 640 } });
  await add(page, 'Write the introduction for the biology report');
  const whole = (selector) => page.$eval(selector, (n) => {         // all of it showing, without scrolling
    const r = n.getBoundingClientRect();
    return [r.top + 3, r.bottom - 3].every((y) => n.contains(document.elementFromPoint(r.left + r.width / 2, y)));
  });
  for (const id of ['#atlas-line', '#card-step', '#help-now', '#start', '#tell-now-text', '#tell-now button', '#open-settings']) {
    assert.ok(await whole(id), `${id} is cut off just after adding`);
  }
  await page.waitForTimeout(150);
  await page.reload();                                // the Undo bar has gone
  for (const id of ['#card-step', '#card-for', '#frozen', '#help-now', '#start', '#tell-now-text', '#tell-now button', '#open-settings']) {
    assert.ok(await whole(id), `${id} is cut off`);
  }
  return page;
});

// ---------- The celebration and the log ----------

// ---------- The timer put away and paused, finished tasks, the week on You ----------

test('The timer can be put away: its ring and time stay on Home, and a tap brings it back', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Write the report');
  await startTimer(page);
  await page.tap('#timer-min');
  await page.waitForSelector('#screen-now:not([hidden])');
  await page.clock.fastForward(2 * MINUTE);
  await page.clock.runFor(1100);
  assert.match(await text(page, '#start-label'), /^[23]:\d\d$/);
  assert.equal(await page.getAttribute('#start', 'class'), 'round-action timing');
  await page.tap('#start');
  assert.match(await text(page, '#focus-words'), /^[23] minutes left$/);
  assert.equal((await stored(page, 'sessions')).length, 1, 'the same timer');
  await page.tap('#done-for-now');
  await page.waitForTimeout(100);
  assert.equal(await text(page, '#start-label'), '5 min');
  return page;
});

test('Pause holds the time, even after the app is closed, and the time spent paused is not counted', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Write the report');
  await startTimer(page);
  await page.clock.fastForward(1 * MINUTE);
  await page.clock.runFor(600);
  await page.tap('#pause-timer');
  const held = await text(page, '#focus-left');
  await page.clock.fastForward(90 * MINUTE);                 // long past any forgotten timer
  await page.reload();
  await page.waitForSelector('#screen-focus:not([hidden])');
  assert.equal(await text(page, '#focus-left'), held);
  assert.equal(await text(page, '#pause-timer'), 'Resume');
  await page.tap('#pause-timer');
  await page.clock.runFor(1100);
  assert.equal(await text(page, '#pause-timer'), 'Pause');
  await page.tap('#done-for-now');
  await page.waitForTimeout(100);
  const [session] = await stored(page, 'sessions');
  assert.ok(session.actual_minutes < 2, `counted ${session.actual_minutes}`);
  return page;
});

test('Done on Home ends the timer that was put away', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Write the report');
  await startTimer(page);
  await page.tap('#timer-min');
  await page.waitForSelector('#screen-now:not([hidden])');
  await page.waitForTimeout(370);
  await page.tap('#done-home');
  await page.waitForFunction(() => document.querySelector('#card-count').textContent === 'Step 2 of 5');
  assert.equal(await text(page, '#start-label'), '5 min');
  const [session] = await stored(page, 'sessions');
  assert.ok(session.ended_at);
  assert.equal(session.outcome, 'progressed');
  return page;
});

test('Tasks has a Done list of what is finished, and You shows the week and opens it', async () => {
  const page = await phone();
  await add(page, 'Do the dishes');
  await openScreen(page, 'tasks');
  await page.tap('#task-filter [data-list=done]');
  assert.equal(await page.isVisible('#done-empty'), true);
  await page.tap('#task-filter [data-list=open]');
  await page.getByRole('button', { name: 'Mark done: Do the dishes' }).tap();
  await page.tap('#celebrate [data-close]');
  await page.tap('#task-filter [data-list=done]');
  assert.equal(await text(page, '#done-list .row-title'), 'Do the dishes');
  assert.equal(await page.isVisible('#open-list'), false);
  await openScreen(page, 'settings');
  assert.match(await text(page, '#you-week-words'), /done this week$|show up here/);
  await page.tap('#you-week');
  await page.waitForSelector('#screen-week:not([hidden])');
  await page.waitForTimeout(370);
  await page.tap('#week-back');
  await page.waitForSelector('#screen-settings:not([hidden])');
  return page;
});

test('With motion on, the timer and talking grow out of their buttons and fold back', async () => {
  const page = await phone({ reducedMotion: 'no-preference' });
  await add(page, 'Write the report');
  await page.waitForTimeout(700);
  await page.tap('#start');
  await page.waitForSelector('#screen-focus.over');
  await page.waitForSelector('#screen-focus:not(.over)');
  assert.equal(await page.isVisible('#screen-now'), false);
  assert.equal(await page.isVisible('#tabs'), false);
  await page.waitForTimeout(370);
  await page.tap('#timer-min');
  await page.waitForSelector('#screen-focus', { state: 'hidden' });
  assert.equal(await page.isVisible('#screen-now'), true);
  assert.equal(await page.isVisible('#tabs'), true);
  assert.deepEqual(page.problems, []);
  return page;
});

const logged = (page) => page.locator('#log-list .log-row').evaluateAll((all) => all.map((row) => [
  row.querySelector('.label').textContent, row.querySelector('.what').textContent,
  ...row.querySelector('.meta').textContent.split(', ').filter(Boolean)]));

test('The celebration shows the time, the steps and how many are done today; never a zero', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Clean my room'); await add(page, 'Do the dishes');
  await startTimer(page);
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-lead').textContent === 'Step 2 of 5');
  await page.clock.fastForward(3 * MINUTE);
  await tickTimed(page);
  assert.deepEqual(await figuresIn(page, '#celebrate .figures'), ['Time 3 min', 'Steps 1', 'Done today 1']);
  await page.tap('#celebrate-continue');
  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Mark done: Do the dishes' }).tap();
  assert.deepEqual(await figuresIn(page, '#celebrate .figures'), ['Done today 2']);
  return page;
});

test('“Task finished” after the last step counts that step too, in the celebration and the log', async () => {
  const page = await phone();
  await add(page, 'Clean my room');
  await startTimer(page);
  assert.equal(await text(page, '#focus-lead'), 'Step 1 of 5');
  await toLastStep(page);
  await page.tap('#finish-yes');
  assert.equal(await page.textContent('#celebrate-steps'), '5', 'five steps were done');
  await page.tap('#celebrate [data-close]');
  await openWeek(page);
  assert.ok((await logged(page))[0].includes('5 steps'));
  return page;
});

test('Your week keeps a log of finished tasks: newest first, with the day, the time and the steps', async () => {
  const page = await phone({ clock: true });
  await openWeek(page);
  assert.equal(await page.isVisible('#log'), false, 'no empty log');
  await closeWeek(page);
  await add(page, 'Clean my room'); await add(page, 'Do the dishes');
  await startTimer(page);
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-lead').textContent === 'Step 2 of 5');
  await page.clock.fastForward(3 * MINUTE);
  await finishTimed(page);
  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Mark done: Do the dishes' }).tap();
  await page.tap('#celebrate [data-close]');
  await openWeek(page);
  assert.equal(await page.textContent('#log h2'), 'Finished');
  assert.deepEqual(await logged(page), [['Today', 'Do the dishes'], ['Today', 'Clean my room', '3 min', '1 step']]);
  await page.waitForTimeout(150);
  await page.clock.fastForward(24 * 60 * MINUTE);
  await page.reload();
  await openWeek(page);
  assert.deepEqual((await logged(page)).map(([day]) => day), ['Yesterday', 'Yesterday']);
  await page.clock.fastForward(48 * 60 * MINUTE);
  await openWeek(page);
  for (const [day] of await logged(page)) assert.match(day, /^Mon,? 28 Dec$/);
  return page;
});

test('A deleted task is not logged as finished, and Undo takes a finished one out of the log', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Alpha'); await add(page, 'Beta');
  await openScreen(page, 'tasks');
  await onTask(page, 'Delete: Alpha');
  await openWeek(page);
  assert.equal(await page.isVisible('#log'), false, 'deleted is not finished');
  await closeWeek(page);
  await page.clock.runFor(11_000);
  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Mark done: Beta' }).tap();
  await page.tap('#celebrate [data-close]');
  await openWeek(page);
  assert.deepEqual(await logged(page), [['Today', 'Beta']]);
  await closeWeek(page);
  await openScreen(page, 'tasks');
  await page.tap('#tasks-undo button');
  await openWeek(page);
  assert.equal(await page.isVisible('#log'), false);
  return page;
});

// ---------- “Help me with this” ----------

const DRAFT = 'Subject: Two more days?\n\nHi Sam,\nCould I send it on Friday? The outline is done.';
const QUESTION = 'Who is it for?';
// Asks one question first; once answered, it writes a draft.
const helper = (body) => (body.text || body.audio
  ? { reply: 'Here’s a first draft.', draft: DRAFT, ...(body.audio && { heard: 'ask Sam for two more days' }) }
  : { reply: QUESTION, draft: null });
const bubbles = (page) => page.locator('#help-chat li').evaluateAll((all) => all.map((item) => `${item.classList.contains('you') ? 'you' : 'ai'}: ${item.querySelector('.said')?.textContent ?? ''}`));
const chats = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('momentum.help')) ?? {});
const everythingKept = async (page) => await page.evaluate(() => Object.values(localStorage).join()) + JSON.stringify(await stored(page, 'tasks'));
const asked = (page, words = QUESTION) => page.locator('#help-chat li.ai', { hasText: words }).waitFor();
const drafted = (page) => page.locator('#help-chat li.latest .draft').waitFor();
const tell = async (page, words) => { await page.fill('#help-text', words); await page.tap('#help-send'); };
const markDone = async (page) => { await page.waitForTimeout(400); await page.getByRole('button', { name: 'Mark task done' }).tap(); };
async function until(check, ms = 5000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 50))) if (await check()) return;
  throw new Error(`still not true after ${ms} ms: ${check}`);
}
// Holds an answer back until the test lets it go.
const gate = () => { let open; const shut = new Promise((resolve) => { open = resolve; }); return { shut, open }; };
// As if another app came to the front, or the phone was locked.
const putAway = (page, away = true) => page.evaluate((hidden) => {
  Object.defineProperty(document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}, away);
// A signed-in phone with one task on Home and its help chat open.
async function helping(reply = helper, options = {}) {
  const page = await signedInPhone(reply, options);
  await add(page, 'Email Sam');
  await page.tap('#help-now');
  return page;
}

test('Help: the AI asks first; a typed answer gets a draft to copy or open in email', async () => {
  const page = await helping(helper, { permissions: ['clipboard-read', 'clipboard-write'] });
  await asked(page);
  const step = await page.textContent('#card-step');
  assert.equal(await text(page, '#help-heading'), 'Email Sam');
  assert.equal(await text(page, '#help-step'), `Step: ${step}`);
  assert.deepEqual(page.sent, [{ v: 2, mode: 'help', title: 'Email Sam', step, history: [] }]);
  assert.equal(await page.getAttribute('#help-text', 'placeholder'), 'Your answer');
  assert.equal(await page.isVisible('#help-retry'), false);
  assert.equal(await page.locator('#help-chat .draft').count(), 0);
  assert.equal(await page.getByRole('button', { name: 'Mark task done' }).count(), 0, 'not before something is written');

  await tell(page, 'Sam, two more days');
  await drafted(page);
  assert.deepEqual(await bubbles(page), [`ai: ${QUESTION}`, 'you: Sam, two more days', 'ai: Here’s a first draft.']);
  assert.equal(await page.textContent('#help-chat .draft-text'), DRAFT);
  assert.equal(page.sent[1].text, 'Sam, two more days');
  assert.deepEqual(page.sent[1].history, [{ from: 'ai', text: QUESTION }]);
  assert.equal(await page.inputValue('#help-text'), '');
  assert.equal(await page.getAttribute('#help-text', 'placeholder'), 'Change it');

  await page.locator('#help-chat .draft').getByRole('button', { name: 'Copy' }).tap();
  await page.locator('#help-chat .draft button', { hasText: 'Copied' }).waitFor();
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), DRAFT);
  const mail = await page.locator('#help-chat .draft').getByRole('link', { name: 'Open in email' }).getAttribute('href');
  assert.ok(mail.startsWith('mailto:?') && !mail.includes('+'), mail);
  assert.equal(new URL(mail).searchParams.get('subject'), 'Two more days?');
  assert.equal(new URL(mail).searchParams.get('body'), 'Hi Sam,\nCould I send it on Friday? The outline is done.');

  // Enter sends too; Shift+Enter makes a new line. The earlier draft goes along with the chat.
  await page.fill('#help-text', 'Shorter.');
  await page.press('#help-text', 'Shift+Enter');
  assert.equal(page.sent.length, 2);
  await page.press('#help-text', 'Enter');
  await until(() => page.sent.length === 3);
  assert.equal(page.sent[2].text, 'Shorter.');
  assert.deepEqual(page.sent[2].history, [{ from: 'ai', text: QUESTION }, { from: 'you', text: 'Sam, two more days' },
    { from: 'ai', text: `Here’s a first draft.\n\nDraft:\n${DRAFT}` }]);
  await page.locator('#help-chat .draft').nth(1).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Mark task done' }).count(), 1, 'only under the newest draft');
  return page;
});

test('Help: if the phone refuses to copy, the words are selected to copy by hand; no email link unless it is an email', async () => {
  const outline = 'Outline:\n1. What happened\n2. What I need';
  const page = await helping(() => ({ reply: 'Here’s an outline.', draft: outline }),
    { init: () => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')); } });
  await drafted(page);
  await page.waitForTimeout(370);          // a second tap this soon is ignored on purpose
  await page.locator('#help-chat .draft').getByRole('button', { name: 'Copy' }).tap();
  await page.locator('#help-chat .draft button', { hasText: 'Selected. Now copy it.' }).waitFor();
  assert.equal(await page.evaluate(() => String(getSelection()).trim()), outline);
  assert.equal(await page.locator('#help-chat a').count(), 0);
  return page;
});

test('Help: each task keeps its own chat on this phone: reopening asks nothing, and the export has it', async () => {
  const page = await signedInPhone((body) => (body.text
    ? { reply: 'Noted.', draft: `Outline about ${body.text}` }
    : { reply: `What is “${body.title}” about?`, draft: null }));
  await add(page, 'Write the report'); await add(page, 'Plan the trip');
  await page.tap('#help-now');
  await asked(page, 'Write the report');
  await tell(page, 'frogs');
  await drafted(page);
  const first = await bubbles(page);
  await page.tap('#help-close');
  await page.tap('#help-now');
  assert.deepEqual(await bubbles(page), first);
  await page.tap('#help-close');
  await page.reload();
  await page.tap('#help-now');
  assert.deepEqual(await bubbles(page), first, 'still there after a restart');
  assert.equal(page.sent.length, 2, 'reopening asks for nothing new');
  await page.tap('#help-close');
  await openScreen(page, 'tasks');
  await onTask(page, 'Do this one: Plan the trip');
  await page.tap('#help-now');
  await asked(page, 'Plan the trip');
  assert.deepEqual(page.sent[2].history, []);
  assert.deepEqual(await bubbles(page), ['ai: What is “Plan the trip” about?']);
  await page.tap('#help-close');
  await openScreen(page, 'settings'); await page.tap('#data summary');
  const [file] = await Promise.all([page.waitForEvent('download'), page.tap('#export')]);
  assert.match(file.suggestedFilename(), /^atlas-\d{4}-\d{2}-\d{2}\.json$/);
  const exported = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
  assert.equal(exported.app, 'Atlas');
  assert.deepEqual(Object.values(exported.help_chats).map((chat) => chat.length).sort(), [1, 3]);
  return page;
});

test('Help: a chat goes once its task is deleted or finished and the Undo time is over; Undo keeps it', async () => {
  const page = await helping(helper, { clock: true });
  await asked(page);
  await page.tap('#help-close');
  await add(page, 'Call the dentist');
  await openScreen(page, 'tasks');
  await onTask(page, 'Do this one: Call the dentist');
  await page.tap('#help-now'); await asked(page); await page.tap('#help-close');
  assert.equal(Object.keys(await chats(page)).length, 2);

  await openScreen(page, 'tasks');
  await onTask(page, 'Delete: Call the dentist');
  await page.tap('#tasks-undo button');
  await openScreen(page, 'now');
  await page.tap('#help-now');
  assert.deepEqual(await bubbles(page), [`ai: ${QUESTION}`], 'taken back, with its chat');
  assert.equal(page.sent.length, 2);
  await page.tap('#help-close');

  await openScreen(page, 'tasks');
  await onTask(page, 'Delete: Call the dentist');
  await page.clock.runFor(11_000);
  assert.equal(Object.keys(await chats(page)).length, 1, 'the deleted task’s chat is gone');

  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Mark done: Email Sam' }).tap();
  await page.tap('#celebrate [data-close]');
  assert.equal(Object.keys(await chats(page)).length, 1, 'kept while Undo is on offer');
  await page.clock.runFor(11_000);
  assert.deepEqual(await chats(page), {}, 'the finished task’s chat is gone');
  return page;
});

test('Help: Undo still brings the chat back after another task’s help was opened', async () => {
  const page = await signedInPhone(helper);
  await add(page, 'Email Sam'); await add(page, 'Call the dentist');
  await page.tap('#help-now'); await asked(page);
  await tell(page, 'Sam, two more days'); await drafted(page);
  await markDone(page);
  await page.tap('#celebrate-continue');
  await page.tap('#help-now'); await asked(page); await page.tap('#help-close');   // the next task, while Undo is on offer
  await page.tap('#card-undo button:not([data-extra])');
  assert.equal(await text(page, '#card-title'), 'Email Sam');
  assert.ok(Object.values(await chats(page)).flat().some((message) => message.draft), 'the draft was thrown away while Undo was still on offer');
  return page;
});

test('Help: “Mark task done” under the newest draft finishes the task, with Undo', async () => {
  const page = await signedInPhone(helper);
  await add(page, 'Email Sam'); await add(page, 'Call the dentist');
  await page.tap('#help-now');
  await asked(page);
  await tell(page, 'Sam, two more days'); await drafted(page);
  await markDone(page);
  assert.equal(await page.isVisible('#celebrate'), true);
  assert.equal(await text(page, '#celebrate-goal'), 'Email Sam');
  await page.tap('#celebrate-continue');
  assert.equal(await page.isVisible('#screen-now'), true);
  assert.equal(await text(page, '#card-title'), 'Call the dentist');
  await page.tap('#card-undo button:not([data-extra])');
  assert.equal(await text(page, '#card-title'), 'Email Sam');
  await page.tap('#help-now');
  assert.equal(await page.locator('#help-chat .draft').count(), 1, 'Undo brings the task back with its chat');
  await markDone(page);
  await page.tap('#celebrate-continue');
  await page.waitForTimeout(150);
  await page.reload();                                // closed while Undo was still on offer
  assert.deepEqual(await chats(page), {}, 'the chat goes at the next start');
  return page;
});

// A phone that already has reminders switched on.
const remindersOn = () => {
  localStorage.setItem('test.permission', 'granted');
  localStorage.setItem('momentum.reminders', JSON.stringify({ morning: null, nudge: true, names: true }));
};

test('Help: after a copied message is marked done, looking for a reply is offered, and Undo takes it back', async () => {
  const page = await signedInPhone(helper, { init: [pretendPush, remindersOn], serviceWorkers: 'block' });
  await add(page, 'Email Sam');
  await page.tap('#help-now');
  await asked(page);
  await tell(page, 'Sam, two more days'); await drafted(page);
  await markDone(page);
  assert.equal(await page.locator('#celebrate .after').count(), 0, 'nothing was copied or opened');
  await page.tap('#celebrate-continue');
  await page.tap('#card-undo button:not([data-extra])');
  await page.tap('#help-now');
  await page.locator('#help-chat .draft').getByRole('button', { name: 'Copy' }).tap();
  await markDone(page);
  assert.equal(await text(page, '#celebrate .after-title'), 'Sent it? Check back later.');
  assert.deepEqual(await page.locator('#celebrate .after button').allInnerTexts(), ['Remind me in 3 days', 'Pick another day', 'No need']);
  await page.waitForTimeout(500);             // a second tap in the same spot is ignored for a moment
  await page.locator('#celebrate .after').getByRole('button', { name: 'Remind me in 3 days' }).tap();
  assert.match(await text(page, '#celebrate .after-title'), /^Reminder .+0?9:00( AM)?\.$/);
  await page.tap('#celebrate-continue');
  await page.waitForTimeout(150);
  const open = async () => (await stored(page, 'tasks')).filter((task) => task.title && task.status === 'open').map((task) => task.title);
  assert.deepEqual(await open(), ['Check for a reply: Email Sam']);
  const added = (await stored(page, 'tasks')).find((task) => task.title.startsWith('Check for a reply'));
  const ahead = (new Date(added.remind_at) - new Date(new Date().setHours(9, 0, 0, 0))) / 86_400_000;
  assert.equal(Math.round(ahead), 3);
  assert.equal(added.first_step, 'Look for their reply.');
  await page.tap('#card-undo button:not([data-extra])');
  await page.waitForTimeout(150);
  assert.deepEqual(await open(), ['Email Sam'], 'Undo takes back the follow-up too');

  // Another day of their choosing.
  await page.tap('#help-now');
  await markDone(page);
  await page.waitForTimeout(500);
  await page.locator('#celebrate .after').getByRole('button', { name: 'Pick another day' }).tap();
  const day = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
  await page.fill('#celebrate .after input', day);
  await page.waitForTimeout(500);
  await page.locator('#celebrate .after').getByRole('button', { name: 'Remind me then' }).tap();
  await page.waitForTimeout(150);
  const picked = (await stored(page, 'tasks')).find((task) => task.title.startsWith('Check for a reply') && task.status === 'open');
  assert.equal(new Date(picked.remind_at).toISOString().slice(0, 10), day);
  return page;
});

test('Timer: an end seen in the app is marked, so no message follows; more time clears the mark', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Write the report');
  await startTimer(page);
  await page.waitForTimeout(100);
  assert.ok(!(await stored(page, 'sessions'))[0].seen_end);
  await page.clock.fastForward(6 * MINUTE);
  await page.waitForSelector('#keep-going:not([hidden])');
  await page.waitForTimeout(200);
  assert.equal((await stored(page, 'sessions'))[0].seen_end, true);
  await page.tap('#keep-going');
  await page.waitForTimeout(200);
  assert.equal((await stored(page, 'sessions'))[0].seen_end, false);
  return page;
});

test('Reminders: the timer and Monday messages are on, and each can be switched off', async () => {
  const page = await remindPhone();
  await say(page, 'call mum at 5');
  await page.waitForSelector('#sheet-reminders[open]');
  await page.tap('#reminders-yes');
  await page.waitForSelector('#sheet-morning[open]');
  await page.tap('#morning-skip');
  await page.tap('[data-screen=settings]');
  assert.equal(await page.isChecked('#timer-message'), true);
  assert.equal(await page.isChecked('#monday-message'), true);
  await page.tap('#timer-message');
  await until(() => page.saves().at(-1).p_timer === false);
  assert.equal(page.saves().at(-1).p_monday, null, 'not chosen yet: the server keeps what it has');
  await page.tap('#monday-message');
  await until(() => page.saves().at(-1).p_monday === false);
  return page;
});

test('Help from the timer: Close and Back return to it while it keeps running; “Mark task done” ends it', async () => {
  const page = await signedInPhone(helper, { clock: true });
  await longTimer(page);
  await add(page, 'Email Sam');
  await startTimer(page);
  await page.clock.fastForward(2 * MINUTE);
  const step = await text(page, '#focus-step');
  await page.tap('#help-focus');
  await asked(page);
  assert.equal(page.sent[0].step, step);
  await page.clock.fastForward(3 * MINUTE);
  await page.tap('#help-close');
  assert.equal(await page.isVisible('#screen-focus'), true);
  assert.equal(await text(page, '#focus-words'), '20 minutes left');
  await page.tap('#help-focus');
  await page.goBack();
  await page.waitForSelector('#screen-focus:not([hidden])');
  assert.equal((await stored(page, 'sessions'))[0].ended_at, null);
  await page.tap('#help-focus');
  await tell(page, 'Sam, two more days'); await drafted(page);
  await markDone(page);
  assert.equal(await text(page, '#celebrate-goal'), 'Email Sam');
  assert.equal(await page.textContent('#celebrate-time'), '5 min');
  await page.tap('#celebrate-continue');
  assert.equal(await page.isVisible('#screen-now'), true);
  await page.waitForTimeout(150);
  let [session] = await stored(page, 'sessions');
  assert.equal(session.outcome, 'finished');
  assert.ok(session.ended_at);
  await page.tap('#card-undo button:not([data-extra])');
  await page.waitForTimeout(150);
  [session] = await stored(page, 'sessions');
  assert.equal(session.outcome, null);
  assert.equal(await text(page, '#card-title'), 'Email Sam');
  return page;
});

test('Help: words about self-harm typed there are never sent or saved, by button or by Enter', async () => {
  const page = await helping();
  await asked(page);
  for (const [words, send] of [['I want to die', () => page.tap('#help-send')], ['ik wil niet meer leven', () => page.press('#help-text', 'Enter')]]) {
    await page.fill('#help-text', words);
    assert.equal(await page.isVisible('#help-care'), false);
    await send();
    assert.match(await page.locator('#help-care').innerText(), /findahelpline\.com/);
  }
  assert.equal(page.sent.length, 1, 'only the first question was ever asked for');
  assert.doesNotMatch(JSON.stringify([page.sent, page.steps]), /want to die|niet meer leven/);
  assert.deepEqual(await bubbles(page), [`ai: ${QUESTION}`]);
  assert.doesNotMatch(await everythingKept(page), /want to die|niet meer leven/);
  await page.tap('#help-close'); await page.tap('#help-now');
  assert.equal(await page.isVisible('#help-care'), false);
  assert.equal(await page.inputValue('#help-text'), '');
  return page;
});

test('Help: while an answer is on its way, more typing is kept, and self-harm words still get help lines', async () => {
  const held = gate();
  const page = await helping(async (body) => { if (body.text) await held.shut; return helper(body); });
  await asked(page);
  await tell(page, 'Sam, two more days');
  await page.locator('#help-chat li', { hasText: 'One moment…' }).waitFor();
  await tell(page, 'and the outline');
  assert.equal(await text(page, '#help-note'), 'Still answering. Send it in a moment.');
  assert.equal(await page.inputValue('#help-text'), 'and the outline', 'nothing typed is lost');
  await tell(page, 'I want to die');
  assert.equal(await page.isVisible('#help-care'), true, 'help lines show at once');
  assert.equal(page.sent.length, 2);
  held.open();
  await drafted(page);
  assert.doesNotMatch(await everythingKept(page), /want to die/);
  return page;
});

test('Help: when the server hears danger, help lines show and nothing is kept, even if the chat was closed meanwhile', async () => {
  let held = gate();
  const page = await helping(async (body) => { if (!body.text) return helper(body); await held.shut; return { care: true }; });
  await asked(page);
  held.open();
  await tell(page, 'a letter to leave behind');
  await page.waitForSelector('#help-care:not([hidden])');
  assert.deepEqual(await bubbles(page), [`ai: ${QUESTION}`]);
  held = gate();
  await tell(page, 'another one for later');
  await page.locator('#help-chat li', { hasText: 'One moment…' }).waitFor();
  await page.tap('#help-close');
  assert.equal(await page.isVisible('#screen-now'), true);
  held.open();
  await page.waitForSelector('#screen-help:not([hidden])');
  assert.match(await page.locator('#help-care').innerText(), /findahelpline\.com/);
  assert.equal(page.sent.length, 3, 'nothing more is asked for');
  assert.doesNotMatch(await everythingKept(page), /leave behind|for later/);
  await page.tap('#help-close');
  assert.equal(await page.isVisible('#screen-now'), true);
  return page;
});

test('Help: spoken words about self-harm get help lines and are never kept', async () => {
  const page = await helping((body) => (body.audio ? { heard: 'I want to die', reply: 'Okay.', draft: null } : helper(body)));
  await asked(page);
  await sayInChat(page, '#help-mic');
  await page.waitForSelector('#help-care:not([hidden])');
  assert.equal(await page.getAttribute('#screen-help', 'data-view'), 'chat');
  assert.equal(await micsOpen(page), 0);
  assert.deepEqual(await page.evaluate(() => window.spoken), []);
  assert.deepEqual(await bubbles(page), [`ai: ${QUESTION}`]);
  assert.doesNotMatch(await everythingKept(page), /want to die/);
  return page;
});

test('Help: a request that fails says so plainly and puts the typed words back', async () => {
  let status = 0;
  const page = await helping((body) => (body.text && status ? status : helper(body)));
  await asked(page);
  for (const [code, note] of [[502, 'That didn’t get through. Try again.'], [503, 'That didn’t get through. Try again.'],
    [429, 'That’s all the help for today. It comes back tomorrow.']]) {
    status = code;
    await tell(page, 'Sam, two more days');
    await page.waitForFunction(() => document.querySelector('#help-text').value);
    assert.equal(await text(page, '#help-note'), note, `after ${code}`);
    assert.equal(await page.inputValue('#help-text'), 'Sam, two more days');
    assert.deepEqual(await bubbles(page), [`ai: ${QUESTION}`]);
  }
  status = 0;
  await page.tap('#help-send');
  await drafted(page);
  assert.equal(await text(page, '#help-note'), '');
  assert.equal(await page.inputValue('#help-text'), '');
  return page;
});

test('Help: words that fail after the chat was closed are back in the box next time; new typing is left alone', async () => {
  let held = gate();
  const page = await helping(async (body) => { if (!body.text) return helper(body); await held.shut; return 502; });
  await asked(page);
  await tell(page, 'Sam, two more days');
  await until(() => page.sent.length === 2);
  await page.fill('#help-text', 'also the outline');            // typed while waiting
  held.open();
  await page.locator('#help-note', { hasText: 'That didn’t get through.' }).waitFor();
  assert.equal(await page.inputValue('#help-text'), 'also the outline');
  held = gate();
  await tell(page, 'ask for Friday');
  await until(() => page.sent.length === 3);
  await page.tap('#help-close');
  held.open();
  await page.waitForTimeout(300);
  await page.tap('#help-now');
  assert.equal(await page.inputValue('#help-text'), 'ask for Friday');
  assert.equal(await text(page, '#help-note'), 'That didn’t get through. Try again.');
  return page;
});

test('Help: if the first question can’t be fetched, Try again asks again', async () => {
  let down = true;
  const page = await helping((body) => (down ? 502 : helper(body)));
  await page.locator('#help-note', { hasText: 'That didn’t get through. Try again.' }).waitFor();
  assert.deepEqual(await bubbles(page), []);
  down = false;
  await page.tap('#help-retry');
  await asked(page);
  assert.equal(await page.isVisible('#help-retry'), false);
  assert.equal(await text(page, '#help-note'), '');
  assert.equal(page.sent.length, 2);
  return page;
});

test('Help: an answer that arrives after the chat was closed is kept, and nothing is asked twice', async () => {
  let held = gate();
  const page = await helping(async (body) => { await held.shut; return helper(body); });
  const waiting = () => page.locator('#help-chat li', { hasText: 'One moment…' }).waitFor();
  await waiting();
  await page.tap('#help-close'); await page.tap('#help-now');
  await waiting();
  await page.tap('#help-close');
  held.open();
  await page.waitForFunction(() => localStorage.getItem('momentum.help'));
  await page.tap('#help-now');
  assert.deepEqual(await bubbles(page), [`ai: ${QUESTION}`]);
  held = gate();
  await tell(page, 'Sam, two more days');
  await until(() => page.sent.length === 2);
  await page.tap('#help-close');
  held.open();
  await page.waitForFunction(() => localStorage.getItem('momentum.help').includes('first draft'));
  assert.equal(await page.isVisible('#screen-now'), true, 'it stays closed');
  await page.tap('#help-now');
  assert.deepEqual(await bubbles(page), [`ai: ${QUESTION}`, 'you: Sam, two more days', 'ai: Here’s a first draft.']);
  assert.equal(page.sent.length, 2);
  return page;
});

test('Help, signed out: it says to sign in and sends nothing; once signed in, the AI asks', async () => {
  const sent = [];
  const page = await phone({ server: async (route) => {
    const url = route.request().url();
    const answer = (body) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (url.includes('/auth/v1/token')) return answer({ access_token: 't', refresh_token: 'r', expires_in: 3600, user: { id: 'u', email: 'a@b.c' } });
    if (!url.includes('/functions/v1/shrink')) return route.abort();
    sent.push(route.request().postDataJSON());
    return answer({ reply: QUESTION, draft: null });
  } });
  await add(page, 'Email Sam');
  await page.tap('#help-now');
  assert.match(await text(page, '#help-signed-out'), /^Sign in and I’ll work on this with you\./);
  assert.equal(await page.isVisible('#help-form'), false);
  assert.equal(await page.isVisible('#help-retry'), false);
  assert.deepEqual(sent, []);
  await page.tap('#help-signin');
  await page.fill('#account-email', 'a@b.c');
  await page.fill('#account-password', 'correct-horse');
  await page.tap('#account-submit');
  await asked(page);
  assert.equal(await page.isVisible('#help-signed-out'), false);
  assert.equal(await page.isVisible('#help-form'), true);
  assert.deepEqual(sent.map((body) => body.mode), ['help']);
  return page;
});

test('Help: no microphone means typing, with no dead end', async () => {
  const page = await helping();
  await asked(page);
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new Error('denied'); }; });
  await page.tap('#help-mic');
  await page.locator('#help-note', { hasText: 'The microphone isn’t available. Type it instead.' }).waitFor();
  assert.equal(await page.getAttribute('#screen-help', 'data-view'), 'chat');
  assert.equal(await page.isVisible('#help-form'), true);
  return page;
});

for (const [name, viewport] of [['small iPhone', { width: 375, height: 667 }], ['390 by 844', { width: 390, height: 844 }]]) {
  test(`The help chat: its controls are under the thumb, 48px with 8px gaps: ${name}`, async () => {
    const page = await helping(helper, { viewport });
    const low = async (selector) => {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box.y >= viewport.height * 0.6, `${selector} starts at ${box.y}`);
    };
    await asked(page);
    await tell(page, 'Sam, two more days'); await drafted(page);
    await low('#help-send'); await low('#help-mic');
    await targets(page, 'help chat');
    await page.$eval('#help-scroll', (n) => { n.scrollTop = n.scrollHeight; });
    await targets(page, 'help chat, at the end');
    await page.tap('#help-mic');
    await page.locator('#help-turn').waitFor();
    await low('#help-turn'); await low('#help-type');
    await targets(page, 'help chat, talking');
    return page;
  });
}

test('The help composer stays above a simulated keyboard', async () => {
  const page = await helping(helper, { init: fakeKeyboard });
  await asked(page);
  await page.tap('#help-text');
  await page.evaluate(() => window.openKeyboard());
  for (const id of ['#help-text', '#help-send']) {
    const box = await page.locator(id).boundingBox();
    assert.ok(box.y + box.height <= 844 - 380, `${id} ends at ${box.y + box.height}`);
  }
  return page;
});

test('Text at 200%: a help chat with a draft, and talking in it, still fit', async () => {
  const page = await signedInPhone(helper, { viewport: { width: 390, height: 760 } });
  await add(page, 'Write the introduction for the biology report');
  await page.tap('#help-now');
  await asked(page);
  await tell(page, 'It is about frogs'); await drafted(page);
  await page.evaluate(largeText);
  await fits(page, 'help chat');
  for (const id of ['#help-send', '#help-mic', '#help-chat .draft button', '#help-chat .draft a']) assert.ok(await reachable(page, id), `${id} is cut off`);
  await page.tap('#help-mic');
  await page.locator('#help-turn').waitFor();
  await fits(page, 'help chat, talking');
  for (const id of ['#help-turn', '#help-type']) assert.ok(await reachable(page, id), `${id} is cut off`);
  return page;
});

// ---------- Talking, hands-free ----------

// One spoken turn in the help chat, ended with the button (the pretend microphone has no level).
async function sayInChat(page, button) {
  await page.tap(button);
  await page.waitForFunction(() => !document.querySelector('#help-turn').disabled);
  await page.waitForTimeout(700);
  await page.tap('#help-turn');
}

test('Hands-free: closing, going back, typing instead or putting the phone away stops the microphone', async () => {
  const page = await signedInPhone((body) => (body.audio ? LIST : helper(body)));
  await add(page, 'Email Sam');
  const listening = async () => {
    await until(async () => (await micsOpen(page)) === 1);
    await page.waitForTimeout(100);
  };
  const talking = async () => { await talkToAtlas(page); await listening(); };
  const chat = async () => { await page.tap('#help-now'); await asked(page); await page.tap('#help-mic'); await listening(); };
  const cases = [
    [talking, 'Close on the talking screen', () => page.tap('#voice-close')],
    [talking, 'Back on the talking screen', () => page.goBack()],
    [talking, 'Type instead on the talking screen', () => page.tap('#voice-typed'), () => page.tap('#voice-close')],
    [talking, 'putting the talking screen away', () => putAway(page), async () => { await putAway(page, false); await page.tap('#voice-close'); }],
    [chat, 'Close in the chat', () => page.tap('#help-close')],
    [chat, 'Back in the chat', () => page.goBack()],
    [chat, 'Type instead in the chat', () => page.tap('#help-type'), () => page.tap('#help-close')],
    [chat, 'putting the chat away', () => putAway(page), async () => { await putAway(page, false); await page.tap('#help-close'); }],
  ];
  for (const [open, name, leave, after] of cases) {
    await open();
    await leave();
    await until(async () => (await micsOpen(page)) === 0).catch(() => assert.fail(`the microphone stayed open after ${name}`));
    await after?.();
    await page.waitForSelector('#screen-now:not([hidden])');
  }
  assert.deepEqual(page.sent.filter((body) => body.audio), [], 'nothing half-recorded is sent');
  return page;
});

test('Hands-free: closing while the phone is still asking for the microphone lets it go as soon as it arrives', async () => {
  const page = await signedInPhone(() => LIST);
  await page.evaluate(() => {
    const open = navigator.mediaDevices.getUserMedia;
    navigator.mediaDevices.getUserMedia = async () => { await new Promise((resolve) => setTimeout(resolve, 1500)); return open(); };
  });
  await talkToAtlas(page);
  await page.tap('#voice-close');
  assert.equal(await page.evaluate(() => window.mics.length), 0, 'still asking');
  await page.waitForFunction(() => window.mics.length === 1);
  await until(async () => (await micsOpen(page)) === 0);
  assert.equal(page.sent.length, 0);
  return page;
});

test('Talking: after answering it listens again, aloud or not, and stops when there is nothing new', async () => {
  for (const aloud of [true, false]) {
    let turns = 0;
    const page = await signedInPhone(() => (turns++ ? { text: 'that is all', tasks: [], reply: '' } : LIST));
    await page.evaluate((on) => { localStorage.setItem('momentum.spoken', String(on)); window.speechEnds = true; }, aloud);
    await talkToAtlas(page);
    await page.waitForTimeout(700);
    await page.tap('#voice-stop');
    await page.waitForFunction(() => window.mics.length === 2);
    assert.equal(await micsOpen(page), 1);
    assert.equal(await page.textContent('#voice-status'), 'Listening for more');
    assert.equal(await page.textContent('#voice-again'), 'Stop listening');
    assert.equal(page.sent[0].speak, aloud);
    assert.deepEqual(await page.evaluate(() => window.spoken), aloud ? [LIST.reply] : []);
    await page.waitForTimeout(700);
    await page.tap('#voice-again');
    await page.locator('#voice-line', { hasText: 'Nothing new. Start when ready.' }).waitFor();
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => window.mics.length), 2, 'and it stays quiet after that');
    assert.equal(await micsOpen(page), 0);
    assert.deepEqual(await titles(page), ['Clean my room', 'Email Sam']);
    assert.deepEqual(page.problems, []);
    if (!aloud) return page;
    await page.context().close();
  }
});

test('Talking: if the words arrive but no list, the phone makes the list from what was said', async () => {
  const page = await signedInPhone(() => ({ failed: true, text: 'wash the car then call mum' }));
  await talkToAtlas(page);
  await page.waitForTimeout(700);
  await page.tap('#voice-stop');
  await page.waitForSelector('#voice-list li');
  assert.deepEqual(await titles(page), ['Wash the car', 'Call mum']);
  return page;
});

test('Talking: switching away while the list is being written keeps it, without opening the microphone again', async () => {
  const held = gate();
  const page = await signedInPhone(async () => { await held.shut; return LIST; });
  await talkToAtlas(page);
  await page.waitForTimeout(700);
  await page.tap('#voice-stop');
  await until(() => page.sent.length === 1);
  await putAway(page);
  held.open();
  await page.waitForSelector('#voice-list li');
  await page.waitForTimeout(500);
  assert.deepEqual(await titles(page), ['Clean my room', 'Email Sam']);
  assert.equal(await page.evaluate(() => window.mics.length), 1, 'it doesn’t listen while put away');
  assert.deepEqual(await page.evaluate(() => window.spoken), []);
  return page;
});

test('Talking: danger heard after the screen was closed brings it back with help lines', async () => {
  const held = gate();
  const page = await signedInPhone(async () => { await held.shut; return { text: 'I want to die', tasks: [], reply: '' }; });
  await talkToAtlas(page);
  await page.waitForTimeout(700);
  await page.tap('#voice-stop');
  await until(() => page.sent.length === 1);
  await page.tap('#voice-close');
  assert.equal(await page.isVisible('#screen-now'), true);
  held.open();
  await page.waitForSelector('#voice-care:not([hidden])');
  assert.equal(await micsOpen(page), 0);
  assert.equal((await stored(page, 'tasks')).length, 0);
  return page;
});

test('Help, hands-free: the recording goes with the chat, the answer is said aloud, and it listens again', async () => {
  const page = await helping((body) => (body.audio ? { heard: 'for Sam', reply: 'What day?', draft: null } : helper(body)));
  await asked(page);
  assert.deepEqual(await page.evaluate(() => window.spoken), [], 'typing is not answered aloud');
  await page.evaluate(() => { window.speechEnds = true; });
  await page.tap('#help-mic');
  await page.waitForFunction(() => !document.querySelector('#help-turn').disabled);
  assert.equal(await page.getAttribute('#screen-help', 'data-view'), 'talk');
  assert.equal(await page.isVisible('#help-orb'), true);
  assert.equal(await page.isVisible('#help-form'), false);
  assert.equal(await page.textContent('#help-status'), 'Listening');
  assert.equal(await page.textContent('#help-turn'), 'I’m done talking');
  await page.waitForTimeout(700);
  await page.tap('#help-turn');
  await page.waitForFunction(() => window.mics.length === 2);
  assert.ok(page.sent[1].audio);
  assert.deepEqual(page.sent[1], { v: 2, mode: 'help', title: 'Email Sam', step: await page.textContent('#card-step'),
    history: [{ from: 'ai', text: QUESTION }], audio: page.sent[1].audio, type: 'audio/mp4', speak: true });
  assert.deepEqual(await page.evaluate(() => window.spoken), ['What day?']);
  assert.equal(await micsOpen(page), 1);
  assert.equal(await page.textContent('#help-turn'), 'I’m done talking');
  assert.deepEqual(await bubbles(page), [`ai: ${QUESTION}`, 'you: for Sam', 'ai: What day?']);
  assert.equal(await page.locator('#help-chat li:visible').count(), 1, 'around the circle only the latest answer shows');
  await page.tap('#help-close');
  assert.equal(await micsOpen(page), 0);
  assert.equal(page.sent.length, 2);
  return page;
});

test('Help, hands-free: the server’s voice is played when it sends one; with “Read answers aloud” off, nothing is; both listen again', async () => {
  const mp3 = fs.readFileSync(path.join(ROOT, 'public/sounds/focus_start.mp3')).toString('base64');
  for (const aloud of [true, false]) {
    const page = await helping((body) => (body.audio ? { heard: 'for Sam', reply: 'What day?', draft: null, ...(body.speak && { audio: mp3 }) } : helper(body)), {
      init: () => {
        window.played = 0;
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function (...args) { window.played++; return start.apply(this, args); };
      },
    });
    await asked(page);
    await page.evaluate((on) => localStorage.setItem('momentum.spoken', String(on)), aloud);
    await sayInChat(page, '#help-mic');
    await page.waitForFunction(() => window.mics.length === 2, null, { timeout: 15_000 });
    assert.equal(page.sent[1].speak, aloud);
    assert.equal(await page.evaluate(() => window.played), aloud ? 1 : 0);
    assert.deepEqual(await page.evaluate(() => window.spoken), [], 'not the phone’s own voice');
    assert.deepEqual(page.problems, []);
    if (!aloud) return page;
    await page.context().close();
  }
});

test('Help, hands-free: when nothing could be made out it says so and stops; “Let me talk” cuts an answer short', async () => {
  let turns = 0;
  const page = await helping((body) => {
    if (!body.audio) return helper(body);
    return turns++ ? { heard: 'for Sam', reply: 'What day would suit you best?', draft: null } : { heard: '', reply: '', draft: null };
  });
  await asked(page);
  await sayInChat(page, '#help-mic');
  await page.locator('#help-note', { hasText: 'I didn’t catch that. Say it again, or type it.' }).waitFor();
  assert.equal(await page.textContent('#help-status'), 'Not listening');
  assert.equal(await page.textContent('#help-turn'), 'Talk');
  assert.equal(await micsOpen(page), 0);
  assert.deepEqual(await bubbles(page), [`ai: ${QUESTION}`]);
  await page.waitForTimeout(400);
  await sayInChat(page, '#help-turn');
  await page.locator('#help-turn', { hasText: 'Let me talk' }).waitFor();
  assert.equal(await micsOpen(page), 0, 'it doesn’t listen to itself');
  await page.waitForTimeout(400);
  await page.tap('#help-turn');
  await page.locator('#help-turn', { hasText: 'I’m done talking' }).waitFor();
  await until(async () => (await micsOpen(page)) === 1);
  return page;
});

test('Help, hands-free: a spoken message the AI can’t answer isn’t lost: the words are in the box', async () => {
  const page = await helping((body) => (body.audio ? { failed: true, heard: 'ask Sam for Friday' } : helper(body)));
  await asked(page);
  await sayInChat(page, '#help-mic');
  await page.locator('#help-note', { hasText: 'That didn’t get through. Try again.' }).waitFor();
  assert.equal(await micsOpen(page), 0);
  await page.tap('#help-type');
  assert.equal(await page.inputValue('#help-text'), 'ask Sam for Friday');
  assert.deepEqual(await bubbles(page), [`ai: ${QUESTION}`]);
  return page;
});

test('Help, hands-free: switching away while it thinks keeps the answer, without opening the microphone again', async () => {
  const held = gate();
  const page = await helping(async (body) => { if (!body.audio) return helper(body); await held.shut; return { heard: 'for Sam', reply: 'What day?', draft: null }; });
  await asked(page);
  await sayInChat(page, '#help-mic');
  await until(() => page.sent.length === 2);
  await putAway(page);
  held.open();
  await until(async () => (await bubbles(page)).length === 3);
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.mics.length), 1);
  assert.deepEqual(await page.evaluate(() => window.spoken), []);
  assert.equal(await page.textContent('#help-status'), 'Not listening');
  return page;
});

test('Help, hands-free: “Mark task done” under the draft ends the listening too', async () => {
  const page = await helping((body) => (body.audio ? { heard: 'for Sam', reply: 'Here’s a draft.', draft: DRAFT } : helper(body)));
  await asked(page);
  await page.evaluate(() => { window.speechEnds = true; });
  await sayInChat(page, '#help-mic');
  await page.waitForFunction(() => window.mics.length === 2);
  await markDone(page);
  assert.equal(await page.isVisible('#celebrate'), true);
  assert.equal(await micsOpen(page), 0);
  return page;
});

test('Hands-free where the sound can’t be measured: only the button ends a turn, or 90 seconds', async () => {
  const page = await signedInPhone(() => LIST, { clock: true });
  await talkToAtlas(page);
  await page.waitForFunction(() => !document.querySelector('#voice-stop').disabled);
  await page.clock.runFor(60_000);
  assert.equal(page.sent.length, 0);
  assert.equal(await micsOpen(page), 1);
  assert.equal(await page.isVisible('#voice-stop'), true);
  await page.clock.runFor(35_000);
  await until(() => page.sent.length === 1);
  return page;
});

test('Typed words are never read aloud; only talking is', async () => {
  const page = await signedInPhone((body) => ({ ...LIST, ...(body.speak && { audio: 'bXAz' }) }));
  await page.evaluate(() => { window.speechEnds = true; });
  await talkToAtlas(page);
  await page.tap('#voice-typed');
  await page.fill('#voice-text', 'clean my room and email sam');
  await page.tap('#voice-form button[type=submit]');
  await page.waitForSelector('#voice-list li');
  await page.waitForTimeout(500);
  assert.deepEqual(page.sent.map(({ now, ...rest }) => rest), [{ v: 2, mode: 'voice', text: 'clean my room and email sam', speak: false }]);
  assert.deepEqual(await page.evaluate(() => window.spoken), []);
  assert.equal(await micsOpen(page), 0);
  assert.equal(await page.evaluate(() => window.mics.length), 1, 'and it doesn’t start listening again');
  return page;
});

// ---------- Tell Atlas: the box on Home and Tasks ----------

const atlas = (page) => text(page, '#atlas-line');
const keptTitles = async (page) => (await stored(page, 'tasks')).map((task) => task.title).filter(Boolean).sort();
const idle = (page, screen = 'now') => page.waitForFunction((id) => !document.querySelector(id).readOnly, `#tell-${screen}-text`);
// Could a finger get to all of it: showing, or scrolled to in something that really scrolls?
const inReach = (page, selector) => page.$eval(selector, (n) => {
  for (let box = n.parentElement; box; box = box.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
    const outer = box.getBoundingClientRect(), r = n.getBoundingClientRect();
    if (r.bottom > outer.bottom) box.scrollTop += r.bottom - outer.bottom;
    else if (r.top < outer.top) box.scrollTop -= outer.top - r.top;
  }
  const r = n.getBoundingClientRect();
  return [r.top + 3, r.bottom - 3].every((y) => n.contains(document.elementFromPoint(r.left + r.width / 2, y)));
});

test('Tell Atlas on Home: Enter adds it on the spot, Atlas answers in one line, and Undo takes it back', async () => {
  const page = await phone();
  await say(page, 'Clean my room');
  assert.equal(await text(page, '#card-title'), 'Clean my room');
  assert.equal(await atlas(page), 'Got it. Start here.');
  assert.equal(await text(page, '#card-undo .undo-text'), 'Added.');
  assert.equal(await page.inputValue('#tell-now-text'), '');
  await say(page, 'call the dentist and email Sam');
  assert.equal(await atlas(page), 'Added 2 to your list.');
  assert.equal(await text(page, '#card-title'), 'Clean my room', 'the step under the thumb stays');
  assert.equal(await text(page, '#card-undo .undo-text'), 'Added 2.');
  await page.waitForTimeout(400);
  await page.locator('#card-undo button:not([data-extra])').tap();
  await page.waitForTimeout(150);
  assert.deepEqual(await keptTitles(page), ['Clean my room'], 'Undo takes back only what was just added');
  await say(page, 'clean my room');
  assert.equal(await atlas(page), 'Already on your list.');
  assert.equal(await page.inputValue('#tell-now-text'), '');
  await say(page, 'um');
  assert.equal(await atlas(page), 'No task in that. Tell me one thing.');
  assert.equal(await page.inputValue('#tell-now-text'), 'um', 'the words stay in the box');
  assert.deepEqual(await keptTitles(page), ['Clean my room']);
  await page.reload();
  assert.equal(await text(page, '#card-title'), 'Clean my room');
  return page;
});

test('Tell Atlas: several things at once on an empty Home', async () => {
  const page = await phone();
  await say(page, 'email Sam, then buy milk');
  assert.equal(await atlas(page), 'Got 2. Start with this.');
  assert.equal(await text(page, '#card-title'), 'Email Sam');
  assert.deepEqual(await keptTitles(page), ['Buy milk', 'Email Sam']);
  return page;
});

test('The circle talks while the box is empty and sends once there are words, on Home and on Tasks', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  assert.equal(await page.evaluate(() => Boolean(document.querySelector('#i-mic') && document.querySelector('#i-send'))), true);
  for (const screen of ['now', 'tasks']) {
    await openScreen(page, screen);
    const button = `#tell-${screen} button`;
    const face = () => page.$eval(button, (b) => [b.ariaLabel, b.querySelector('use').getAttribute('href')]);
    assert.deepEqual(await face(), ['Talk to Atlas', '#i-mic']);
    await page.fill(`#tell-${screen}-text`, '   ');
    assert.deepEqual(await face(), ['Talk to Atlas', '#i-mic'], 'spaces are not words');
    await page.fill(`#tell-${screen}-text`, `water the ${screen} plants`);
    assert.deepEqual(await face(), ['Send', '#i-send']);
    await page.tap(button);
    assert.equal(await page.isVisible(`#screen-${screen}`), true, 'sending stays here');
    assert.equal(await page.inputValue(`#tell-${screen}-text`), '');
    assert.deepEqual(await face(), ['Talk to Atlas', '#i-mic']);
  }
  assert.equal(await text(page, '#tasks-note'), 'Added to your list.');
  assert.equal(await text(page, '#tasks-undo .undo-text'), 'Added.');
  assert.equal(await page.locator('#open-list li').count(), 3);
  await openScreen(page, 'now');
  assert.doesNotMatch(await atlas(page), /Added/, 'an answer belongs to the screen it was given on');
  return page;
});

test('Atlas’s line goes when you do something else or leave; then it says the short one for now', async () => {
  const page = await phone({ clock: true });          // 07:40
  assert.equal(await page.isVisible('#atlas-line'), false, 'nothing to say with nothing to do');
  await say(page, 'Write the report');
  assert.equal(await atlas(page), 'Got it. Start here.');
  await openScreen(page, 'tasks'); await openScreen(page, 'now');
  assert.equal(await atlas(page), 'Today’s one');
  await page.clock.fastForward(4 * 60 * MINUTE);
  await say(page, 'Do the dishes');
  assert.equal(await atlas(page), 'Added to your list.');
  await page.tap('#frozen');
  assert.equal(await atlas(page), 'Smaller.');
  await page.tap('#frozen'); await page.tap('#frozen');
  assert.equal(await atlas(page), 'Smallest move.');
  await page.tap('#frozen');
  await page.tap('#stuck-back');
  assert.equal(await atlas(page), 'Today’s one');
  await say(page, 'Call the dentist');
  await startTimer(page); await page.tap('#done-for-now');
  assert.equal(await atlas(page), 'Today’s one');
  await startTimer(page); await finishTimed(page);
  assert.equal(await atlas(page), '', 'once you are going, nothing is said above the step');
  await openScreen(page, 'tasks');
  await say(page, 'Plan the trip', 'tasks');
  assert.equal(await text(page, '#tasks-note'), 'Added to your list.');
  await page.clock.fastForward(61_000);
  await onTask(page, 'Delete: Plan the trip');      // draws the screen again
  assert.equal(await text(page, '#tasks-note'), '', 'an answer is old after a minute');
  return page;
});

test('Tell Atlas, signed in: only the words go to the AI, its list and steps are used, and nothing is read aloud', async () => {
  const held = gate();
  const page = await signedInPhone(async () => { await held.shut; return LIST; });
  await page.evaluate(() => { window.speechEnds = true; });
  await say(page, 'clean my room and email sam');
  await until(() => page.sent.length === 1);
  const { now, ...asked } = page.sent[0];             // the time, so it can set reminders
  assert.match(now, /^[A-Z][a-z]+day \d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.deepEqual(asked, { v: 2, mode: 'voice', text: 'clean my room and email sam', speak: false });
  assert.equal(await atlas(page), 'One moment.');
  await page.press('#tell-now-text', 'Enter');
  await page.waitForTimeout(200);
  assert.equal(page.sent.length, 1, 'a second Enter doesn’t send it twice');
  held.open();
  await page.waitForFunction(() => !document.querySelector('#tell-now-text').value);
  await idle(page);
  assert.equal(await atlas(page), 'Got 2. Start with this.');
  assert.equal(await text(page, '#card-step'), 'Pick one thing off the floor.');
  assert.deepEqual(await keptTitles(page), ['Clean my room', 'Email Sam']);
  assert.deepEqual(await page.evaluate(() => window.spoken), []);
  assert.equal(await page.evaluate(() => window.mics.length), 0);
  return page;
});

test('Tell Atlas, signed in: if the AI can’t help, or you are offline, the phone makes the list itself', async () => {
  let status = 502;
  const page = await signedInPhone(() => status);
  for (const [code, words] of [[502, 'wash the car'], [429, 'call mum']]) {
    status = code;
    await say(page, words);
    await page.waitForFunction(() => !document.querySelector('#tell-now-text').value);
  }
  await page.context().setOffline(true);
  await say(page, 'water the plants');
  assert.equal(await page.inputValue('#tell-now-text'), '');
  await page.waitForTimeout(150);
  assert.deepEqual(await keptTitles(page), ['Call mum', 'Wash the car', 'Water the plants']);
  assert.equal(page.sent.length, 2, 'nothing is sent while offline');
  return page;
});

test('Tell Atlas: danger words are never sent or saved, on Home or Tasks; typing again puts the help lines away', async () => {
  const page = await signedInPhone(() => LIST);
  await add(page, 'Write the report');
  for (const screen of ['now', 'tasks']) {
    await openScreen(page, screen);
    await say(page, 'I want to die', screen);
    assert.match(await text(page, `#${screen}-care`), /findahelpline\.com/);
    await page.fill(`#tell-${screen}-text`, 'ik wil niet meer leven');
    assert.equal(await page.isVisible(`#${screen}-care`), false);
    await page.locator(`#tell-${screen}-text`).press('Enter');
    assert.equal(await page.isVisible(`#${screen}-care`), true);
    await page.fill(`#tell-${screen}-text`, '');
    assert.equal(await page.isVisible(`#${screen}-care`), false);
  }
  assert.deepEqual(page.sent, []);
  assert.doesNotMatch(JSON.stringify([page.sent, page.steps]), /want to die|niet meer leven/);
  assert.doesNotMatch(await everythingKept(page), /want to die|niet meer leven/);
  return page;
});

test('Tell Atlas: danger that only the AI reads gets help lines and keeps nothing', async () => {
  let answer = { care: true };
  const page = await signedInPhone(() => answer);
  for (const next of [{ care: true }, { text: 'x', reply: '', tasks: [{ title: 'End my life', step: null, minutes: 2 }] }]) {
    answer = next;
    await say(page, 'a letter to leave behind');
    await page.waitForSelector('#now-care:not([hidden])');
    assert.match(await text(page, '#now-care'), /findahelpline\.com/);
    assert.equal(await page.isVisible('#atlas-line'), false);
    assert.equal((await stored(page, 'tasks')).length, 0);
    assert.doesNotMatch(await everythingKept(page), /leave behind|End my life/);
    await page.fill('#tell-now-text', '');
  }
  return page;
});

test('Tell Atlas: help lines reach you even if you moved on while it was thinking', async () => {
  const held = gate();
  const page = await signedInPhone(async () => { await held.shut; return { care: true }; });
  await say(page, 'a letter to leave behind');
  await until(() => page.sent.length === 1);
  await openScreen(page, 'settings');
  held.open();
  await page.locator('text=findahelpline.com').filter({ visible: true }).first().waitFor({ timeout: 3000 })
    .catch(() => assert.fail('nothing on the screen they are on says where help is'));
  return page;
});

test('Tell Atlas: on a small phone the help lines, the call button and the box can all be reached', async () => {
  const cut = [];
  for (const [width, height] of [[375, 667], [360, 640]]) {
    for (const screen of ['now', 'tasks']) {
      const page = await phone({ viewport: { width, height }, timezoneId: 'Europe/Amsterdam' });
      await add(page, 'Write the report');
      await openScreen(page, screen);
      await say(page, 'I want to die', screen);
      for (const selector of [`#${screen}-care a.call`, `#${screen}-care button`, `#${screen}-care p.muted`, `#tell-${screen}-text`]) {
        if (!(await inReach(page, selector))) cut.push(`${width}x${height} ${selector}`);
      }
      assert.deepEqual(page.problems, []);
      await page.context().close();
    }
  }
  assert.deepEqual(cut, [], 'cut off, and nothing scrolls to it');
});

test('Tell Atlas: when the AI finds no task in the words, none is made up', async () => {
  const page = await signedInPhone((body) => ({ text: body.text, tasks: [], reply: '' }));
  await say(page, 'thank you so much');
  await until(() => page.sent.length === 1);
  await idle(page);
  await page.waitForTimeout(150);
  assert.deepEqual(await keptTitles(page), [], 'the words became a task although the AI found none');
  assert.equal(await atlas(page), 'No task in that. Tell me one thing.');
  assert.equal(await page.inputValue('#tell-now-text'), 'thank you so much');
  return page;
});

// The brief: “Never block capture on the AI.”
test('Tell Atlas: what you typed is saved without waiting for the AI', async () => {
  const held = gate();
  const page = await signedInPhone(async () => { await held.shut; return LIST; });
  await say(page, 'Email Sam');
  await page.waitForTimeout(6000);
  const kept = await keptTitles(page);
  held.open();
  assert.deepEqual(kept, ['Email Sam'], 'nothing saved after 6 s without an answer: closing the app now loses the words');
  return page;
});

test('Tell Atlas: a full stop in a name doesn’t cut a typed task in two', async () => {
  const page = await phone();
  await say(page, 'Email Dr. Smith');
  await page.waitForTimeout(150);
  assert.deepEqual(await keptTitles(page), ['Email Dr. Smith']);
  return page;
});

// ---------- Real sound ----------
// Chromium plays a file as the microphone, so the app's own recorder and silence detection
// run. Every new recording plays the file from the start. Parts are [seconds, loudness].

function soundFile(parts, rate = 48_000) {
  let seed = 1;
  const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
  const samples = parts.flatMap(([seconds, loud]) => Array.from({ length: Math.round(seconds * rate) }, () => (loud ? loud * noise() : 0)));
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((sample, i) => wav.writeInt16LE(Math.round(sample * 32767), 44 + i * 2));
  const file = path.join(os.tmpdir(), `momentum-mic-${process.pid}-${crypto.randomUUID()}.wav`);
  fs.writeFileSync(file, wav);
  return file;
}
// Keeps hold of the real microphones, to see that they are let go.
const watchMic = () => {
  window.mics = [];
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (wanted) => {
    const stream = await real(wanted);
    window.mics.push(...stream.getTracks());
    return stream;
  };
};
async function withSound(parts, reply, run) {
  const file = soundFile(parts);
  const own = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${file}%noloop`] });
  try {
    const page = await signedInPhone(reply, { on: own, permissions: ['microphone'], realMic: true, init: watchMic });
    await run(page);
    assert.deepEqual(page.problems, []);
  } finally {
    await own.close();
    fs.rmSync(file, { force: true });
  }
}
const ROOM = [0.6, 0.002];          // the faint noise of a room
const SPEECH = [1.5, 0.3];
const QUIET = [8, 0];

test('Real sound: it stops by itself when you do, answers, listens again, and ends when there is nothing new', () => {
  let turns = 0;
  return withSound([ROOM, SPEECH, QUIET], () => (turns++ ? { text: 'that is all', tasks: [], reply: '' } : LIST), async (page) => {
    await page.evaluate(() => { window.speechEnds = true; });
    const tapped = Date.now();
    await talkToAtlas(page);
    await until(() => page.sent.length === 1, 15_000);        // no button was pressed
    assert.ok(page.sentAt[0] - tapped >= 3000, `sent after ${page.sentAt[0] - tapped} ms, before the pause was over`);
    assert.match(page.sent[0].type, /^audio\//);
    assert.ok(page.sent[0].audio.length > 1000);
    await until(() => page.sent.length === 2, 20_000);
    await page.locator('#voice-line', { hasText: 'Nothing new. Start when ready.' }).waitFor();
    assert.deepEqual(await titles(page), ['Clean my room', 'Email Sam']);
    assert.equal(await page.evaluate(() => window.mics.length), 2);
    assert.equal(await micsOpen(page), 0);
  });
});

test('Real sound: a short pause in the middle doesn’t cut you off', () => withSound(
  [ROOM, [1, 0.3], [0.8, 0], [1, 0.3], QUIET], () => LIST, async (page) => {
    const tapped = Date.now();
    await talkToAtlas(page);
    await until(() => page.sent.length === 1, 15_000);
    assert.ok(page.sentAt[0] - tapped >= 4600, `sent after ${page.sentAt[0] - tapped} ms, during the sentence`);
  }));

test('Real sound: a room with nobody talking is given up on after 10 seconds, and nothing is sent', () => withSound(
  [[20, 0.002]], () => LIST, async (page) => {
    const tapped = Date.now();
    await talkToAtlas(page);
    await page.locator('#voice-heading', { hasText: /^Ready$/ }).waitFor({ timeout: 20_000 });
    assert.ok(Date.now() - tapped >= 9500);
    assert.equal(await text(page, '#voice-line'), 'Didn’t hear you. Try again, or type it.');
    await page.waitForTimeout(300);
    assert.equal(page.sent.length, 0);
    assert.equal(await micsOpen(page), 0);
  }));

test('Real sound: a microphone that only gives silence is left to the button', () => withSound(
  [[20, 0]], () => LIST, async (page) => {
    await talkToAtlas(page);
    await page.waitForTimeout(12_000);
    assert.equal(page.sent.length, 0);
    assert.equal(await micsOpen(page), 1);
    await page.tap('#voice-stop');
    await until(() => page.sent.length === 1);
  }));

test('Real sound, in the help chat: turns end by themselves, and closing lets the microphone go', () => withSound(
  [ROOM, SPEECH, QUIET], (body) => (body.audio ? { heard: 'for Sam', reply: 'What day?', draft: null } : helper(body)), async (page) => {
    await add(page, 'Email Sam');
    await page.tap('#help-now');
    await asked(page);
    await page.evaluate(() => { window.speechEnds = true; });
    await page.tap('#help-mic');
    await until(() => page.sent.filter((body) => body.audio).length === 2, 30_000);      // two turns, one tap
    await until(async () => (await micsOpen(page)) === 1, 10_000);
    await page.tap('#help-close');
    await until(async () => (await micsOpen(page)) === 0);
    const sent = page.sent.length;
    await page.waitForTimeout(5000);
    assert.equal(page.sent.length, sent);
  }));

test('A phone whose storage is slow to open still comes back to the running timer', async () => {
  const page = await phone({
    init: [() => {
      if (!localStorage.getItem('test.slow')) return;
      const real = indexedDB.open.bind(indexedDB);
      indexedDB.open = (...args) => {
        const request = real(...args);
        let then = null;
        Object.defineProperty(request, 'onsuccess', { configurable: true, set: (fn) => { then = fn; }, get: () => then });
        request.addEventListener('success', (event) => setTimeout(() => then?.call(request, event), 4000));
        return request;
      };
    }],
  });
  await add(page, 'Write the report');
  await startTimer(page);
  await page.waitForTimeout(300);
  await page.evaluate(() => localStorage.setItem('test.slow', '1'));
  await page.reload();
  await page.waitForSelector('#screen-focus:not([hidden])', { timeout: 12_000 });
  assert.equal(await text(page, '#focus-title'), 'Write the report');
  return page;
});

test('Signing out while the sign-in is being renewed leaves the phone signed out', async () => {
  const held = gate();
  let asked = 0;
  const page = await phone({
    init: [() => localStorage.setItem('momentum.auth', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: 0, user: { id: 'u', email: 'a@b.c' } }))],
    server: async (route) => {
      if (!route.request().url().includes('grant_type=refresh_token')) return route.abort();
      asked += 1;
      await held.shut;
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ access_token: 'n', refresh_token: 'r2', expires_in: 3600, user: { id: 'u', email: 'a@b.c' } }) }).catch(() => {});
    },
  });
  await until(() => asked > 0);
  const version = /VERSION = (\d+)/.exec(fs.readFileSync(path.join(ROOT, 'js/version.js'), 'utf8'))[1];
  await page.evaluate(async (v) => { (await import(`/js/cloud.js?v=${v}`)).signOut(); }, version);
  held.open();
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('momentum.auth') ?? 'null')), null);
  return page;
});

test('A new version never reloads away words that are half typed', async () => {
  const page = await phone({
    serviceWorkers: 'block',
    init: [() => {
      Object.defineProperty(navigator.serviceWorker, 'controller', { get: () => ({}) });
      navigator.serviceWorker.register = async () => ({ update: async () => {} });
    }],
  });
  await page.evaluate(() => {
    window.marker = 1;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  });
  const released = () => page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
  await page.fill('#tell-now-text', 'half a thought');
  await released();
  await page.waitForTimeout(500);
  assert.equal(await page.evaluate(() => window.marker), 1);
  assert.equal(await page.inputValue('#tell-now-text'), 'half a thought');
  await page.fill('#tell-now-text', '');
  await released();
  await page.waitForFunction(() => !window.marker);
  await page.waitForSelector('main:not([hidden])');
  return page;
});

// ---------- Reminders ----------

const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36';

test('iPhone: finishing buttons carry the unseen switch that ticks, one tap still does one thing, and it can be turned off', async () => {
  const page = await phone({ userAgent: IPHONE });
  await add(page, 'Clean my room');
  for (const button of ['#done-home', '#step-done', '#finish-yes']) assert.equal(await page.locator(`${button} .feel input[switch]`).count(), 1, button);
  assert.match(await text(page, '#card-count'), /^Step 1 of /);
  await page.tap('#done-home');
  assert.match(await text(page, '#card-count'), /^Step 2 of /, 'one step for one tap');
  assert.equal(await page.isChecked('#done-home .feel input'), true, 'the tap reached the switch');
  await openScreen(page, 'tasks');
  assert.equal(await page.locator('#open-list .tick .feel').count(), 1);
  await openScreen(page, 'settings');
  await page.tap('#more summary');
  assert.equal(await page.isVisible('#vibrate-row'), true);
  // The buzz switch ticks under the finger itself: a tap anywhere on the row, the knob too, flips the
  // unseen switch first, and that flips the one you see, once.
  const both = () => page.evaluate(() => [document.querySelector('#vibrate-row .tick-box[switch]').checked, document.querySelector('#vibrate').checked]);
  await page.evaluate(() => document.querySelector('#vibrate').scrollIntoView({ block: 'center' }));
  const knob = await page.locator('#vibrate').boundingBox();
  await page.touchscreen.tap(knob.x + knob.width / 2, knob.y + knob.height / 2);
  assert.deepEqual(await both(), [true, false], 'the tap reached the real switch, and buzzing is off');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#done-home .feel')).display), 'none');
  await page.tap('#vibrate-words');
  assert.deepEqual(await both(), [false, true], 'ticked again on the way back on');
  return page;
});

test('Android: a step buzzes once, a finished task twice, and the switch stops it', async () => {
  const page = await phone({
    userAgent: ANDROID,
    init: () => { window.buzzed = []; Object.defineProperty(navigator, 'vibrate', { value: (pattern) => { window.buzzed.push(pattern); return true; }, configurable: true }); },
  });
  await add(page, 'Clean my room');
  await page.tap('#done-home');
  await page.waitForTimeout(200);
  assert.deepEqual(await page.evaluate(() => window.buzzed.splice(0)), [40]);
  await openScreen(page, 'tasks');
  await page.tap('#open-list .tick');
  await page.waitForSelector('#celebrate[open]');
  await page.waitForTimeout(200);
  assert.deepEqual(await page.evaluate(() => window.buzzed.splice(0)), [[50, 70, 50, 70, 180]], 'the last thing of the day');
  await page.tap('#celebrate-continue');
  await add(page, 'Call mum');
  await openScreen(page, 'tasks');
  await page.tap('#open-list .tick');
  await page.waitForTimeout(200);
  assert.deepEqual(await page.evaluate(() => window.buzzed.splice(0)), [[50, 70, 110]]);
  await page.tap('#celebrate-continue');
  await openScreen(page, 'settings');
  await page.tap('#more summary');
  await page.tap('#vibrate');
  await add(page, 'Water the plants');
  await openScreen(page, 'tasks');
  await page.evaluate(() => window.buzzed.splice(0));
  await page.tap('#open-list .tick');
  await page.waitForTimeout(200);
  assert.deepEqual(await page.evaluate(() => window.buzzed), []);
  return page;
});

test('The finish that closes the day gets its own words and sound, once, and Undo takes it back', async () => {
  const page = await phone({ init: fakeAudio });
  await add(page, 'Call mum');
  const finish = async () => {
    await openScreen(page, 'tasks');
    await heard(page);
    await page.tap('#open-list .tick');
    await page.waitForSelector('#celebrate[open]');
    return [await text(page, '#celebrate-heading'), await heard(page)];
  };
  assert.deepEqual(await finish(), ['That’s your day.', ['day_complete']]);
  assert.equal(await page.isVisible('#celebrate-day'), true);
  await page.tap('#celebrate-continue');
  await page.tap('.undo button:not([data-extra]):visible');
  assert.deepEqual(await finish(), ['That’s your day.', ['day_complete']], 'taken back, so it can still happen');
  await page.tap('#celebrate-continue');
  await add(page, 'Water the plants');
  assert.deepEqual(await finish(), ['Done.', ['goal_complete']], 'once a day');
  assert.equal(await page.isVisible('#celebrate-day'), false);
  return page;
});

test('Reminders: after the first thing you finish, Atlas offers them, once', async () => {
  const page = await phone({ offer: true });
  for (const title of ['Call mum', 'Water the plants']) await add(page, title);
  await openScreen(page, 'tasks');
  await page.tap('#open-list .tick');
  await page.tap('#celebrate-continue');
  await page.waitForSelector('#sheet-reminders[open]');
  await page.waitForTimeout(400);                 // a double tap on “Next one” must not answer it
  await page.tap('#reminders-no');
  await page.tap('#open-list .tick');
  await page.tap('#celebrate-continue');
  await page.waitForTimeout(500);
  assert.equal(await page.isVisible('#sheet-reminders'), false);
  return page;
});

test('An empty Home shows examples with their pictures, but never as more work after a finished day', async () => {
  const page = await phone();
  assert.equal(await page.locator('#starters button .badge').count(), 3);
  await page.evaluate(() => {
    const day = new Date(Date.now() - 86_400_000);
    localStorage.setItem('momentum.days', JSON.stringify([`${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`]));
  });
  await page.reload();
  assert.equal(await text(page, '#empty-heading'), 'What needs doing?');
  assert.equal(await page.isVisible('#starters'), true);
  await add(page, 'Call mum');
  await openScreen(page, 'tasks');
  await page.tap('#open-list .tick');
  await page.tap('#celebrate-continue');
  await openScreen(page, 'now');
  assert.equal(await text(page, '#empty-heading'), 'All done for today.');
  assert.equal(await page.isVisible('#starters'), false);
  return page;
});

// Stand-ins for the phone's permission question and its push service.
const pretendPush = () => {
  window.Notification = {                 // like a real phone, it remembers the answer
    get permission() { return localStorage.getItem('test.permission') ?? 'default'; },
    requestPermission: async () => {
      localStorage.setItem('test.permission', window.refuse ? 'denied' : 'granted');
      return localStorage.getItem('test.permission');
    },
  };
  let subscription = null;
  const made = () => ({ endpoint: 'https://web.push.apple.com/abc', toJSON: () => ({ endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'k', auth: 'a' } }), unsubscribe: async () => { subscription = null; } });
  const registration = { pushManager: { getSubscription: async () => subscription, subscribe: async () => (subscription = made()) } };
  Object.defineProperty(navigator.serviceWorker, 'ready', { get: () => Promise.resolve(registration) });
  navigator.serviceWorker.register = () => Promise.reject(new Error('not in this test'));
  window.PushManager ??= function PushManager() {};
};

// A signed-in phone at 07:40 on Monday 28 December, with a made-up account server. The AI says no,
// so the phone reads the times itself.
async function remindPhone() {
  const calls = [];
  const page = await phone({
    init: [signedInAccount, pretendPush], clock: true, locale: 'en-GB', serviceWorkers: 'block',
    server: async (route) => {
      const url = route.request().url();
      if (!url.includes('/rest/v1/')) return route.fulfill({ status: 502, contentType: 'application/json', body: '{}' });
      calls.push({ method: route.request().method(), url, body: route.request().postDataJSON() });
      const body = url.includes('changes_since') ? { now: '2026-12-28T06:40:00Z', tasks: [], sessions: [], parked_thoughts: [] } : [];
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    },
  });
  const saves = () => calls.filter((call) => call.url.includes('save_push')).map((call) => call.body);
  return Object.assign(page, { calls, saves });
}
const cardText = (page, title) => text(page, `#open-list li:has(.row-title:text-is("${title}"))`);

test('Reminders: a time is read out of plain words, English or Dutch, and left out of the task', async () => {
  const page = await phone();
  const version = /VERSION = (\d+)/.exec(fs.readFileSync(path.join(ROOT, 'js/version.js'), 'utf8'))[1];
  const cases = [
    ['Call mum at 5', 'Call mum @ 29 17:00'],
    ['remind me to call mum at 5 p.m. tomorrow', 'Call mum @ 30 17:00'],
    ['take the pill in 20 minutes', 'Take the pill @ 29 14:25'],
    ['at 9, call mum', 'Call mum @ 29 21:00'],
    ['gym tomorrow at 7', 'Gym @ 30 07:00'],
    ['Herinner me morgen om 9 aan de was', 'De was @ 30 09:00'],
    ['bel oma om half 6', 'Bel oma @ 29 17:30'],
    ['vanavond om 8 sporten', 'Sporten @ 29 20:00'],
    ['Buy milk, then email Sam at 6', 'Buy milk | Email Sam @ 29 18:00'],
    ['remind me to call mum', 'Call mum'],
    ['Look at 5 flats', 'Look at 5 flats'],
    ['hand in essay by Friday', 'Hand in essay by Friday'],
    ['Read pages 10 to 20', 'Read pages 10 to 20'],
    ['gym every Monday and Thursday at 7', 'Gym @ 4 07:00 weekly 2027-1-4 | Gym @ 31 07:00 weekly 2026-12-31'],
    ['every Monday at 9 write the update', 'Write the update @ 4 09:00 weekly 2027-1-4'],
    ['every weekday at 9 stretch', 'Stretch @ 30 09:00 weekdays 2026-12-30'],
    ['pay rent on the 1st of every month', 'Pay rent monthly 2027-01-01'],
    ['every month on the 31st do the books', 'Do the books monthly 2026-12-31'],
    ['elke maand op de 1e huur betalen', 'Huur betalen monthly 2027-01-01'],
  ];
  const dates = await page.evaluate(async (v) => {
    const { findDue } = await import(`/js/when.js?v=${v}`);
    const now = new Date(2026, 11, 29, 14, 5);
    return ['send the report by January 15', 'file taxes before 15 March', 'invoice Sam by the 31st', 'uiterlijk 3 februari inleveren',
      'renew by February 30', 'buy 15 march posters', 'do it before I may go'].map((said) => findDue(said, now));
  }, version);
  assert.deepEqual(dates, ['2027-01-15', '2027-03-15', '2026-12-31', '2027-02-03', null, null, null]);
  const read = await page.evaluate(async ([v, words]) => {
    const { readTasks } = await import(`/js/when.js?v=${v}`);
    const now = new Date(2026, 11, 29, 14, 5);          // a Tuesday afternoon
    const two = (n) => String(n).padStart(2, '0');
    return words.map((said) => readTasks(said, now)
      .map((task) => task.title + (task.at ? ` @ ${task.at.getDate()} ${two(task.at.getHours())}:${two(task.at.getMinutes())}` : '')
        + (task.repeat ? ` ${task.repeat} ${task.due ?? `${task.at.getFullYear()}-${task.at.getMonth() + 1}-${task.at.getDate()}`}` : '')).join(' | '));
  }, [version, cases.map(([said]) => said)]);
  assert.deepEqual(read, cases.map(([, expected]) => expected));
  const months = await page.evaluate(async (v) => {
    const { nextTime } = await import(`/js/when.js?v=${v}`);
    let at = new Date(2027, 0, 31, 9);
    const out = [];
    for (let i = 0; i < 4; i++) { at = nextTime(at, 'monthly', at); out.push(`${at.getDate()}/${at.getMonth() + 1}`); }
    return [...out, nextTime(new Date(2027, 0, 15, 9), 'monthly', new Date(2027, 0, 15, 9)).getDate()];
  }, version);
  assert.deepEqual(months, ['28/2', '31/3', '30/4', '31/5', 15]);
  return page;
});

test('Reminders: a typed time is kept and said honestly; turning them on asks about a morning message, off unless picked', async () => {
  const page = await remindPhone();
  await say(page, 'call mum at 5');
  await page.waitForSelector('#sheet-reminders[open]');
  assert.equal(await text(page, '#atlas-line'), 'Got it. Noted for today 17:00. Reminders are off. Atlas is offline, so steps are simple.');
  assert.equal(await text(page, '#card-title'), 'Call mum');
  await page.tap('#reminders-yes');
  await page.waitForSelector('#sheet-morning[open]');
  await page.tap('#morning-skip');
  assert.deepEqual(page.saves().map((body) => [body.p_morning, body.p_show, body.p_nudge]), [[null, true, true]]);
  await say(page, 'email Sam at 6');
  await page.waitForFunction(() => document.querySelector('#atlas-line').textContent === 'Added. Reminder today 18:00. Atlas is offline, so steps are simple.');
  assert.equal(await page.isVisible('#sheet-reminders'), false);
  await openScreen(page, 'tasks');
  assert.match(await cardText(page, 'Email Sam'), /Reminder: today 18:00$/);
  await openScreen(page, 'settings');
  assert.equal(await page.isChecked('[name=morning][value=""]'), true, 'no morning message unless asked for');
  await page.tap('#remind-options label:has([value="08:00"])');
  await until(() => page.saves().at(-1).p_morning === '08:00');
  await until(() => page.calls.some((call) => call.url.includes('/tasks') && call.body.some?.((row) => row.title === 'Call mum' && row.remind_at)));
  return page;
});

test('Reminders: signed out, Atlas says they are off and offers to sign in; refused permission says where to allow it', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });
  await say(page, 'call the bank at 4');
  await page.waitForSelector('#sheet-reminders[open]');
  assert.equal(await text(page, '#atlas-line'), 'Got it. Noted for today 16:00. Reminders are off.');
  assert.equal(await page.isVisible('#reminders-signin'), true);
  assert.equal(await page.isVisible('#reminders-yes'), false);
  await page.tap('#reminders-no');
  const refused = await remindPhone();
  await refused.evaluate(() => { window.refuse = true; });
  await say(refused, 'call mum at 5');
  await refused.tap('#reminders-yes');
  await refused.waitForFunction(() => /Settings/.test(document.querySelector('#reminders-text').textContent));
  assert.deepEqual(refused.saves(), []);
  assert.deepEqual(refused.problems, []);
  await refused.context().close();
  return page;
});

test('Reminders: “Remind me” on a task sets, changes and removes its time, and refuses a time already gone', async () => {
  const page = await remindPhone();
  await add(page, 'Write the report');
  await openScreen(page, 'tasks');
  const open = async (label) => {
    await onTask(page, `${label}: Write the report`);
    await page.waitForSelector('#sheet-time[open]');
  };
  await open('Remind me');
  await page.tap('[data-when="hour"]');
  await page.waitForSelector('#sheet-reminders[open]');          // not switched on yet
  await page.tap('#reminders-no');
  assert.match(await cardText(page, 'Write the report'), /Noted for today 08:4\d, won’t ring/);
  assert.equal(await text(page, '#tasks-off p'), 'Reminders are off.');
  await page.tap('#tasks-remind');
  await page.waitForSelector('#sheet-reminders[open]');
  await page.tap('#reminders-no');
  await open('Change time');
  await page.fill('#time-pick', '2026-12-27T10:00');
  await page.tap('#time-form .primary');
  assert.equal(await text(page, '#time-form .need'), 'Pick a time that’s still ahead.');
  await page.fill('#time-pick', '2026-12-29T10:00');
  await page.tap('#time-form .primary');
  await page.tap('#reminders-no');
  assert.match(await cardText(page, 'Write the report'), /Noted for tomorrow 10:00, won’t ring/);
  await open('Change time');
  await page.tap('#time-remove');
  assert.equal(await text(page, '#tasks-note'), 'Reminder removed.');
  assert.doesNotMatch(await cardText(page, 'Write the report'), /Reminder:|Noted for/);
  return page;
});

test('Reminders: a tapped one opens its task, and signing out takes this phone off the list', async () => {
  const page = await remindPhone();
  await add(page, 'Write the report');
  await say(page, 'email Sam at 6');
  await page.tap('#reminders-yes');
  await page.tap('#morning-skip');
  const id = (await stored(page, 'tasks')).find((task) => task.title === 'Email Sam').id;
  await page.goto(`${base}?task=${id}`);
  await page.waitForSelector('#card-filled:not([hidden])');
  assert.equal(await text(page, '#card-title'), 'Email Sam');
  assert.equal(new URL(page.url()).search, '');
  await openScreen(page, 'settings');
  await page.tap('#remind-off');
  await until(() => page.calls.some((call) => call.method === 'DELETE' && call.url.includes('push_subscriptions?endpoint=eq.')));
  await page.waitForSelector('#remind-open:not([hidden])');
  return page;
});

// ---------- Atlas as a secretary: his messages open him ----------

// Signed in, at 07:40 on Monday 28 December, with two tasks, one with a time at 18:00.
async function withMorning() {
  const page = await signedInPhone(() => LIST, { clock: true, locale: 'en-GB' });
  await add(page, 'Write the report');
  await add(page, 'gym at 18:00');
  if (await page.isVisible('#sheet-reminders')) await page.tap('#sheet-reminders [data-close]');
  const ids = Object.fromEntries((await stored(page, 'tasks')).map((task) => [task.title, task.id]));
  return Object.assign(page, { ids });
}
const tapMessage = (page, id) => page.evaluate((talk) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { talk } })), id);
const saysOnVoice = (page) => Promise.all([text(page, '#voice-heading'), text(page, '#voice-line')]);
const BRIEF = ['Today.', 'Write the report. Open the document and type the title. Also today: Gym at 18:00.'];

test('A tapped morning note or nudge opens Atlas listening, and he says what is first today', async () => {
  const page = await withMorning();
  await page.goto(`${base}?talk=${page.ids['Write the report']}`);
  await page.waitForSelector('#screen-voice:not([hidden])');
  await until(async () => (await micsOpen(page)) === 1);
  assert.deepEqual(await saysOnVoice(page), BRIEF);
  assert.equal(await page.evaluate(() => location.search), '', 'reopening it later starts on Home');
  // Put away mid-turn: what he said is still there on the way back.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.deepEqual(await saysOnVoice(page), BRIEF);
  assert.equal(await micsOpen(page), 0);
  await page.tap('#voice-close');
  assert.equal(await page.isVisible('#screen-now'), true);
  // Talking asked for by hand says the usual.
  await talkToAtlas(page);
  await page.waitForFunction(() => document.querySelector('#voice-line').textContent === 'Say what needs doing.');
  return page;
});

test('Signed out, a tapped message opens the typed form with the same words about today', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });
  await add(page, 'Write the report');
  const [task] = await stored(page, 'tasks');
  await page.goto(`${base}?talk=${task.id}`);
  await page.waitForSelector('#voice-form:not([hidden])');
  assert.deepEqual(await saysOnVoice(page), ['Today.', 'Write the report. Open the document and type the title.']);
  return page;
});

test('With the app already open, a tapped message opens Atlas too, from wherever you are', async () => {
  const page = await withMorning();
  await openScreen(page, 'tasks');
  await openTask(page, 'Write the report');
  await page.waitForSelector('#sheet-task[open]');
  await tapMessage(page, page.ids['Write the report']);
  await page.waitForSelector('#screen-voice:not([hidden])');
  assert.equal(await page.isVisible('#sheet-task'), false);
  assert.deepEqual(await saysOnVoice(page), BRIEF);
  await until(async () => (await micsOpen(page)) === 1);
  await tapMessage(page, page.ids['Write the report']);        // again, while he listens: nothing starts over
  await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => window.mics.length), 1);
  await page.tap('#voice-close');
  assert.equal(await page.isVisible('#screen-tasks'), true, 'and back where you were');
  // The task it was about has been finished since: he says so and names the next one.
  await page.getByRole('button', { name: 'Mark done: Write the report' }).tap();
  await page.tap('#celebrate [data-close]');
  await tapMessage(page, page.ids['Write the report']);
  await page.waitForSelector('#screen-voice:not([hidden])');
  const [heading, line] = await saysOnVoice(page);
  assert.equal(heading, 'That one’s done.');
  assert.match(line, /^Next: Gym at 18:00\./);
  return page;
});

test('A tapped message never covers a running timer', async () => {
  const page = await withMorning();
  await openScreen(page, 'now');
  await startTimer(page);
  await page.waitForSelector('#screen-focus:not([hidden])');
  await tapMessage(page, page.ids['Write the report']);
  await page.waitForTimeout(400);
  assert.equal(await page.isVisible('#screen-focus'), true);
  assert.equal(await page.isVisible('#screen-voice'), false);
  assert.equal(await page.evaluate(() => window.mics.length), 0);
  return page;
});

test('The tapped notification itself: Atlas’s messages ask to talk, a timed reminder asks for its task', async () => {
  const opened = [], posted = [], listeners = {};
  let windows = [];
  require('node:vm').runInNewContext(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8'), {
    URL, location: new URL('https://example.test/momentum/sw.js'),
    self: {
      addEventListener: (type, listener) => { listeners[type] = listener; },
      clients: { matchAll: async () => windows, openWindow: async (url) => { opened.push(url); } },
    },
  });
  const click = async (url) => {
    let work;
    listeners.notificationclick({ notification: { close() {}, data: { url } }, waitUntil: (promise) => { work = promise; } });
    await work;
  };
  const at = 'https://example.test/momentum/';
  await click(`${at}?talk=abc`);
  await click(`${at}?task=abc`);
  assert.deepEqual(opened, [`${at}?talk=abc`, `${at}?task=abc`], 'app shut: the address says which');
  windows = [{ postMessage: (message) => posted.push({ ...message }), focus: async () => {} }];
  await click(`${at}?talk=abc`);
  await click(`${at}?task=abc`);
  assert.deepEqual(posted, [{ talk: 'abc' }, { task: 'abc' }], 'app open: it is told');
  assert.equal(opened.length, 2);
});

test('In a browser tab nothing can ring, and the sheet and the row say so, with the way to real reminders', async () => {
  const page = await phone({ userAgent: IPHONE, clock: true, locale: 'en-GB' });
  await add(page, 'Write the report');
  await openScreen(page, 'tasks');
  await onTask(page, 'Remind me: Write the report');
  await page.waitForSelector('#sheet-time[open]');
  assert.equal(await text(page, '#time-silent'),
    'This won’t ring in the browser. For real reminders, tap Share, then Add to Home Screen. Open Atlas there and sign in.');
  await page.tap('[data-when="hour"]');
  await page.waitForTimeout(370);
  if (await page.isVisible('#sheet-reminders')) await page.tap('#sheet-reminders [data-close]');
  assert.match(await cardText(page, 'Write the report'), /Noted for today 08:4\d, won’t ring$/);
  assert.doesNotMatch(await cardText(page, 'Write the report'), /Reminder/);
  assert.match(await text(page, '#tasks-note'), /^Noted for today 08:4\d\. It won’t ring yet\.$/);
  return page;
});

test('With reminders on, a time is a reminder and nothing warns about it', async () => {
  const page = await signedInPhone(() => 502, { init: [pretendPush, remindersOn], serviceWorkers: 'block', clock: true, locale: 'en-GB' });
  await add(page, 'Write the report');
  await openScreen(page, 'tasks');
  await onTask(page, 'Remind me: Write the report');
  await page.waitForSelector('#sheet-time[open]');
  assert.equal(await page.isVisible('#time-silent'), false);
  await page.tap('[data-when="hour"]');
  await page.waitForTimeout(370);
  assert.match(await cardText(page, 'Write the report'), /Reminder: today 08:4\d$/);
  assert.match(await text(page, '#tasks-note'), /^Reminder today 08:4\d\.$/);
  assert.equal(await page.isVisible('#tasks-off'), false);
  return page;
});

// ---------- Release 30: plans, due days, repeats, questions ----------

const PLAN = { text: 'finish my pitch deck by friday', reply: 'Got 1.', ask: null, tasks: [{
  title: 'Finish my pitch deck', due: '2027-01-01', at: null, repeat: null, step: 'Write the problem in one sentence.', minutes: 10,
  steps: [{ text: 'Write the problem in one sentence.', minutes: 10 }, { text: 'Read it through aloud.', minutes: 5 }],
}] };

test('Atlas’s plan: the due day shows, “Step 1 of 2”, and the last step ends the task', async () => {
  const page = await signedInPhone(() => PLAN, { clock: true, locale: 'en-GB' });
  await add(page, 'Buy milk');
  await say(page, 'finish my pitch deck by friday');
  await page.waitForFunction(() => document.querySelector('#card-title').textContent === 'Finish my pitch deck');
  assert.equal(await text(page, '#card-step'), 'Write the problem in one sentence.');
  assert.equal(await text(page, '#card-count'), 'Step 1 of 2');
  assert.equal(await text(page, '#card-due'), 'Due Fri', 'and what is due comes before what has no date');
  await startTimer(page);
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-lead').textContent === 'Step 2 of 2');
  assert.equal(await text(page, '#focus-step'), 'Read it through aloud.');
  await page.waitForTimeout(500);
  await page.tap('#step-done');
  await page.waitForSelector('#finish-yes', { state: 'visible' });
  return page;
});

test('A slow AI: the list is written meanwhile, then the AI’s whole plan replaces it', async () => {
  const held = gate();
  const PLANNED = ['Clean my room', 'Email Sam', 'Call the bank'].map((title) => ({ title, due: null, at: null, repeat: null, step: `First bit of ${title}.`, minutes: 2,
    steps: [{ text: `First bit of ${title}.`, minutes: 2 }, { text: 'Then finish it.', minutes: 3 }] }));
  const page = await signedInPhone(async () => { await held.shut; return { text: 'x', reply: 'Got 3.', ask: null, tasks: PLANNED }; });
  await say(page, 'clean my room and email sam');
  await page.waitForFunction(() => !document.querySelector('#tell-now-text').value, null, { timeout: 8000 });
  assert.match(await atlas(page), /Writing the plan\.$/);
  assert.equal((await keptTitles(page)).length, 2);
  held.open();
  await page.waitForFunction(() => document.querySelector('#atlas-line').textContent === 'Here’s the plan.');
  await page.waitForTimeout(150);
  assert.deepEqual(await keptTitles(page), ['Call the bank', 'Clean my room', 'Email Sam']);
  assert.equal(await text(page, '#card-step'), 'First bit of Clean my room.');
  assert.equal(await text(page, '#card-undo .undo-text'), 'Added 3.', 'the Undo counts what the plan added too');
  await page.tap('#card-undo button:not([data-extra])');
  assert.equal(await page.locator('#card-empty').isVisible(), true, 'Undo takes back what the AI listed');
  return page;
});

test('Undo before a slow AI answers: nothing comes back when it does', async () => {
  const held = gate();
  const PLANNED = ['Clean my room', 'Email Sam', 'Call the bank'].map((title) => ({ title, due: null, at: null, repeat: null, step: `First bit of ${title}.`, minutes: 2,
    steps: [{ text: `First bit of ${title}.`, minutes: 2 }, { text: 'Then finish it.', minutes: 3 }] }));
  const page = await signedInPhone(async () => { await held.shut; return { text: 'x', reply: 'Got 3.', ask: null, tasks: PLANNED }; });
  await say(page, 'clean my room and email sam');
  await page.waitForFunction(() => !document.querySelector('#tell-now-text').value, null, { timeout: 8000 });
  await page.tap('#card-undo button:not([data-extra])');
  held.open();
  await page.waitForTimeout(800);
  assert.deepEqual(await keptTitles(page), []);
  assert.equal(await page.locator('#card-empty').isVisible(), true);
  return page;
});

test('A general question is never saved as a task, however slow or absent the AI', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  for (const words of ['how do I get more users?', 'What should I focus on today?', 'hoe krijg ik meer klanten?']) {
    await page.fill('#tell-now-text', words);
    await page.press('#tell-now-text', 'Enter');
    await page.waitForTimeout(400);
  }
  assert.deepEqual(await keptTitles(page), ['Write the report']);
  assert.equal(await atlas(page), 'Sign in and I can answer that.');
  await add(page, 'can you remind me to call mum at 5?');
  if (await page.isVisible('#sheet-reminders')) await page.tap('#sheet-reminders [data-close]');
  assert.equal((await keptTitles(page)).length, 2, 'asking to be reminded is a task');

  const held = gate();
  const signed = await signedInPhone(async () => { await held.shut; return { text: 'x', reply: 'Talk to ten users this week.', ask: null, tasks: [] }; });
  await say(signed, 'how do I get more users?');
  await signed.waitForTimeout(5600);
  held.open();
  await signed.waitForFunction(() => document.querySelector('#atlas-line').textContent === 'Talk to ten users this week.');
  assert.deepEqual(await keptTitles(signed), []);
  assert.equal(await signed.inputValue('#tell-now-text'), '');
  await signed.context().close();
  return page;
});

test('A repeat that isn’t due stays off Home; a missed daily one is today’s again', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });            // Monday 07:40
  await say(page, 'every day at 9 take my pills');
  await page.tap('#reminders-no');
  assert.equal(await text(page, '#card-title'), 'Take my pills');
  await openScreen(page, 'tasks');
  await page.tap('#open-list button[aria-label="Mark done: Take my pills"]');
  if (await page.isVisible('#celebrate-continue')) await page.tap('#celebrate-continue');
  await openScreen(page, 'now');
  await page.waitForSelector('#card-empty:not([hidden])');
  assert.equal(await text(page, '#empty-heading'), 'All done for today.', 'tomorrow’s turn waits');
  assert.equal(await page.isVisible('#today'), false);
  await page.clock.fastForward('26:00:00');                                // Tuesday 09:40, not ticked yet
  await page.reload();
  await page.waitForSelector('#card-filled:not([hidden])');
  await page.clock.fastForward('48:00:00');                                // Thursday: two turns missed
  await page.reload();
  await page.waitForSelector('#card-filled:not([hidden])');
  const [open] = (await stored(page, 'tasks')).filter((task) => task.status === 'open');
  assert.equal(new Date(open.remind_at).getDate(), 31, 'its time is today’s');
  return page;
});

test('Make it smaller, signed in: the AI gives a smaller piece of the real step; without it, the phone does', async () => {
  const sent = [];
  let answer = { step: 'Write the slide title “Problem”.', minutes: 2, cue: null };
  const page = await phone({
    init: [signedInAccount],
    server: async (route) => {
      if (!route.request().url().includes('/functions/v1/shrink')) return route.abort();
      const body = route.request().postDataJSON();
      if (!body.smaller) return route.fulfill({ status: 502, contentType: 'application/json', body: '{}' });
      sent.push(body);
      return route.fulfill({ status: answer ? 200 : 502, contentType: 'application/json', body: JSON.stringify(answer ?? {}) });
    },
  });
  await add(page, 'Write my pitch deck');
  const step = await text(page, '#card-step');
  await page.tap('#frozen');
  await page.waitForFunction(() => document.querySelector('#card-step').textContent === 'Write the slide title “Problem”.');
  assert.deepEqual(sent, [{ title: 'Write my pitch deck', smaller: step }], 'the task and the step, nothing else');
  await page.waitForTimeout(370);
  await page.tap('#frozen');                                 // smaller still comes from the phone
  assert.equal(sent.length, 1);
  assert.notEqual(await text(page, '#card-step'), 'Write the slide title “Problem”.');
  answer = null;
  await add(page, 'Call the bank');
  await openScreen(page, 'tasks');
  await page.tap('#open-list li:has(.row-title:text-is("Call the bank")) .words');
  await page.tap('#task-choose');
  await page.waitForTimeout(370);
  await page.tap('#frozen');
  await page.waitForFunction(() => document.querySelector('#frozen').textContent !== '' && !document.querySelector('#frozen').classList.contains('busy'));
  assert.equal(sent.length, 2);
  assert.notEqual(await text(page, '#card-step'), 'Open your contacts and find them.', 'the phone’s own smaller step');
  return page;
});

test('Signed in with no plan: the stored steps are walked, and “finished?” is asked only at their end', async () => {
  const page = await signedInPhone(() => 502);
  await add(page, 'Clean my room');
  await startTimer(page);
  const first = await text(page, '#focus-step');
  await page.tap('#step-done');
  await page.waitForFunction((was) => document.querySelector('#focus-step').textContent !== was, first);
  assert.equal(await page.isVisible('#sheet-finish'), false, 'one step done is not the task done');
  assert.equal(await page.locator('#focus-undo .undo-text').textContent(), `Done: ${first}`);
  await page.waitForTimeout(400);
  await toLastStep(page);
  await page.tap('#finish-yes');
  assert.equal(await text(page, '#celebrate-heading'), 'That’s your day.');
  return page;
});

test('A late plan goes to the tasks it names, in any order: nothing is lost, doubled or moved', async () => {
  const plan = (title, more = {}) => ({ title, due: null, at: null, repeat: null, step: `First bit of ${title}.`, minutes: 2,
    steps: [{ text: `First bit of ${title}.`, minutes: 2 }, { text: 'Then finish it.', minutes: 3 }], ...more });
  const late = async (words, tasks, meanwhile = async () => {}) => {
    const held = gate();
    const page = await signedInPhone(async () => { await held.shut; return { text: words, reply: 'Got it.', ask: null, tasks }; });
    await say(page, words);
    await page.waitForFunction(() => !document.querySelector('#tell-now-text').value, null, { timeout: 8000 });
    if (await page.isVisible('#sheet-reminders')) await page.tap('#sheet-reminders [data-close]');
    await meanwhile(page);
    held.open();
    await page.waitForFunction(async () => (await new Promise((resolve) => {
      const open = indexedDB.open('momentum');
      open.onsuccess = () => {
        const all = open.result.transaction('tasks').objectStore('tasks').getAll();
        all.onsuccess = () => { open.result.close(); resolve(all.result); };
      };
    })).some((task) => (task.substeps ?? []).some((step) => step.text.startsWith('First bit of'))));
    await page.waitForTimeout(300);
    const tasks_ = (await stored(page, 'tasks')).filter((task) => task.title && task.status === 'open')
      .map((task) => ({ title: task.title, hour: task.remind_at ? new Date(task.remind_at).getHours() : null, planned: (task.substeps ?? []).length > 0 }))
      .sort((a, b) => a.title.localeCompare(b.title));
    return { page, tasks: tasks_ };
  };
  // The AI puts the urgent one first. The reminder stays with the task that had it.
  const turned = await late('buy milk at 6pm and send the investor update today', [plan('Send the investor update'), plan('Buy milk')]);
  assert.deepEqual(turned.tasks, [{ title: 'Buy milk', hour: 18, planned: true }, { title: 'Send the investor update', hour: null, planned: true }]);
  // A timer is running on one: that one is left alone, and nothing is added twice.
  const timing = await late('buy milk and send the investor update', [plan('Send the investor update'), plan('Buy milk')],
    async (page) => startTimer(page));
  assert.deepEqual(timing.tasks.map(({ title, planned }) => [title, planned]), [['Buy milk', false], ['Send the investor update', true]]);
  // Two days of one thing, and an AI that answers with one: the other day stays.
  const days = await late('every Monday and Thursday gym', [plan('Gym', { repeat: 'weekly', due: '2027-01-04' })]);
  assert.deepEqual(days.tasks.map((task) => task.title), ['Gym', 'Gym']);
  // Fewer from the AI: the piece that was not matched is kept, not thrown away.
  const fewer = await late('email Sam, call the bank and water the plants', [plan('Email Sam'), plan('Call the bank')]);
  assert.deepEqual(fewer.tasks.map((task) => task.title), ['Call the bank', 'Email Sam', 'Water the plants']);
  return fewer.page;
});

test('A repeat for another day says when it comes, and a question without “?” is not saved', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });
  await say(page, 'every Friday send the investor update');           // said on a Tuesday
  assert.equal(await atlas(page), 'Added for Friday.');
  await say(page, 'how do I get more users');
  assert.equal(await atlas(page), 'Sign in and I can answer that.');
  await say(page, 'any ideas for getting more users?');
  assert.deepEqual((await stored(page, 'tasks')).map((task) => task.title).filter(Boolean), ['Send the investor update']);
  return page;
});

test('Advice sits in a card and is still there after a look at Tasks', async () => {
  const advice = 'Talk to ten users this week. Ask what they did last time, not what they would do.';
  const page = await signedInPhone(() => ({ text: 'x', reply: advice, ask: null, tasks: [] }));
  await say(page, 'how do I get more users?');
  await page.waitForFunction((line) => document.querySelector('#atlas-line').textContent === line, advice);
  assert.equal(await page.$eval('#atlas-line', (n) => n.classList.contains('advice') && parseFloat(getComputedStyle(n).borderTopWidth) > 0), true);
  await openScreen(page, 'tasks');
  await openScreen(page, 'now');
  assert.equal(await atlas(page), advice);
  return page;
});

test('Telling Atlas changes the list: move, delete and done, with Undo, all on the phone', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });            // Monday 07:40
  for (const title of ['Gym', 'Email Sam', 'Call Sam', 'Buy milk']) await add(page, title);
  const tellIt = async (words) => {
    await page.fill('#tell-now-text', words);
    await page.press('#tell-now-text', 'Enter');
    await page.waitForTimeout(450);
  };
  const task = async (title) => (await stored(page, 'tasks')).find((row) => row.title === title);

  await tellIt('move the gym to 8pm');
  assert.equal(await atlas(page), 'Moved Gym to today 20:00.');
  assert.equal(new Date((await task('Gym')).remind_at).getHours(), 20);
  await page.tap('#card-undo button:not([data-extra])');
  assert.equal((await task('Gym')).remind_at, null);
  await tellIt('move the gym to Friday');
  assert.equal(await atlas(page), 'Gym: due Fri.');
  assert.equal(new Date((await task('Gym')).deadline).getDate(), 1);

  await tellIt('delete the Sam one');
  assert.equal(await atlas(page), 'Which one: Email Sam or Call Sam?');
  assert.equal(await page.inputValue('#tell-now-text'), 'delete the Sam one', 'the words stay, to be made clearer');
  await tellIt('delete the email Sam one');
  assert.equal(await atlas(page), 'Deleted Email Sam.');
  assert.equal((await task('Email Sam'))?.status ?? 'done', 'done');
  await page.tap('#card-undo button:not([data-extra])');
  assert.equal((await task('Email Sam')).status, 'open');
  await tellIt('remove the dentist task');
  assert.equal(await atlas(page), 'I don’t see that on your list.');

  await tellIt('what did I finish this week?');
  assert.match(await atlas(page), /^Nothing ticked off this week yet\. Start with /);
  await tellIt('done with the milk');
  if (await page.isVisible('#celebrate-continue')) await page.tap('#celebrate-continue');
  assert.equal((await task('Buy milk')).status, 'done');
  await tellIt('what did I finish today?');
  assert.equal(await atlas(page), '1 finished today: Buy milk.');

  // Things to do that only sound like commands are still tasks.
  for (const words of ['move the couch to the garage', 'remove old photos', 'done with being late']) await tellIt(words);
  for (const title of ['Move the couch to the garage', 'Remove old photos', 'Done with being late']) assert.ok(await task(title), title);
  return page;
});

test('Telling Atlas: everyday words for done, delete and move are carried out, never added', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });            // Monday 07:40
  const tellIt = async (words) => {
    await page.fill('#tell-now-text', words);
    await page.press('#tell-now-text', 'Enter');
    await page.waitForTimeout(500);
    if (await page.isVisible('#celebrate-continue')) { await page.tap('#celebrate-continue'); await page.waitForTimeout(400); }
  };
  const task = async (title) => (await stored(page, 'tasks')).find((row) => row.title === title);
  for (const title of ['Call the accountant', 'Email Sam about the internship', 'Fix the login bug', 'Buy milk', 'Water the plants']) await add(page, title);

  await tellIt('I am done with the accountant');
  assert.equal((await task('Call the accountant')).status, 'done');
  await tellIt('mark the login bug as done');
  assert.equal((await task('Fix the login bug')).status, 'done');
  await tellIt('the milk is done');
  assert.equal((await task('Buy milk')).status, 'done');
  await tellIt('delete the Sam email');
  assert.equal(await atlas(page), 'Deleted Email Sam about the internship.');
  await page.tap('#card-undo button:not([data-extra])');
  assert.equal((await task('Email Sam about the internship')).status, 'open');

  await tellIt('push the Sam email to next week');
  assert.equal(await atlas(page), 'Email Sam about the internship: due 4 Jan.');
  await page.tap('#card-undo button:not([data-extra])');
  assert.equal((await task('Email Sam about the internship')).deadline, null);
  await tellIt('move everything to Friday');
  assert.equal(await atlas(page), 'Moved 2 to Friday.');
  for (const title of ['Email Sam about the internship', 'Water the plants']) assert.equal(new Date((await task(title)).deadline).getDate(), 1, title);
  await page.tap('#card-undo button:not([data-extra])');
  assert.equal((await task('Water the plants')).deadline, null);

  assert.deepEqual(await keptTitles(page), ['Buy milk', 'Call the accountant', 'Email Sam about the internship', 'Fix the login bug', 'Water the plants']);
  return page;
});

test('Telling Atlas: tasks with one name are told apart by their day', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });            // Monday 07:40
  await say(page, 'every Wednesday and Friday gym');
  await page.waitForTimeout(500);
  const gyms = async () => (await stored(page, 'tasks')).filter((row) => row.title === 'Gym' && row.status === 'open');
  assert.equal((await gyms()).length, 2);
  await say(page, 'delete the gym task');
  await page.waitForTimeout(500);
  assert.equal(await atlas(page), 'Which one: Gym (Wednesday) or Gym (Friday)?');
  await say(page, 'delete the Friday gym task');
  await page.waitForTimeout(500);
  assert.equal(await atlas(page), 'Deleted Gym.');
  assert.deepEqual((await gyms()).map((row) => new Date(row.deadline).getDay()), [3]);
  return page;
});

test('Repeats: a time that has passed today waits for its own day, and a year is a year', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });            // Monday 07:40
  await say(page, 'renew the domain every year on March 3');
  await page.waitForTimeout(500);
  await say(page, 'gym every monday at 7');
  await page.waitForTimeout(500);
  const task = async (title) => (await stored(page, 'tasks')).find((row) => row.title === title);
  assert.equal(new Date((await task('Gym')).remind_at).getTime(), new Date('2027-01-04T07:00:00').getTime());
  const domain = await task('Renew the domain');
  assert.equal(domain.repeat_rule, 'yearly');
  assert.equal(new Date(domain.deadline).getTime(), new Date('2027-03-03T23:59:00').getTime());
  return page;
});

test('A repeat the AI puts earlier today gets its next turn instead of losing its time', async () => {
  const page = await signedInPhone(() => ({ text: 'x', ask: null, reply: '', care: false,
    tasks: [{ title: 'Gym', at: '2026-12-28T07:00', due: '2026-12-28', repeat: 'weekly', steps: [{ text: 'Put your shoes on.', minutes: 1 }], step: 'Put your shoes on.', minutes: 1 }] }), { clock: true });
  await say(page, 'gym every monday at 7');
  await page.waitForTimeout(700);
  const gym = (await stored(page, 'tasks')).find((row) => row.title === 'Gym');
  assert.equal(new Date(gym.remind_at).getTime(), new Date('2027-01-04T07:00:00').getTime());
  return page;
});

test('A sentence about oneself gets no cheerful “start here”, and a dangerous one is never saved', async () => {
  const page = await phone();
  await say(page, 'I took 40 paracetamol');
  assert.equal(await page.isVisible('#now-care'), true);
  assert.deepEqual(await keptTitles(page), []);
  await page.fill('#tell-now-text', '');
  await say(page, 'I keep losing my keys');
  await page.waitForTimeout(500);
  assert.equal(await atlas(page), 'Added to your list.');
  return page;
});

test('Home says what comes next when everything is for a later day', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });            // Monday 07:40
  await say(page, 'every Friday send the investor update');
  await page.waitForTimeout(500);
  assert.equal(await text(page, '#empty-heading'), 'Nothing due today.');
  assert.equal(await text(page, '#empty-lead'), 'Next: Send the investor update, Friday.');
  assert.equal(await page.isVisible('#starters'), false);
  return page;
});

test('A question about your list is answered on the phone and never saved as a task', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await say(page, 'what should I do first today?');
  assert.equal(await atlas(page), 'Do this first: Write the report.');
  assert.equal(await page.inputValue('#tell-now-text'), '');
  await say(page, 'wat moet ik eerst doen?');
  assert.equal(await atlas(page), 'Do this first: Write the report.');
  await page.waitForTimeout(150);
  assert.deepEqual(await keptTitles(page), ['Write the report']);
  return page;
});

test('Atlas answers a general question and adds nothing; a question it reads as about your list shows the list', async () => {
  let answer = { text: 'x', tasks: [], ask: null, reply: 'Talk to the people already using it.' };
  const page = await signedInPhone(() => answer);
  await add(page, 'Write the report');
  await say(page, 'how do I get more users?');
  await page.waitForFunction(() => document.querySelector('#atlas-line').textContent === 'Talk to the people already using it.');
  assert.equal(page.sent[0].v, 2);
  answer = { text: 'x', tasks: [], ask: 'list', reply: '' };
  await say(page, 'anything left for me this week?');
  await page.waitForSelector('#screen-tasks:not([hidden])');
  assert.equal(await text(page, '#tasks-note'), '1 on your list: Write the report.');
  assert.deepEqual(await keptTitles(page), ['Write the report']);
  return page;
});

test('A task that repeats comes back when it is finished, and Undo takes that back', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });
  await say(page, 'write the investor update every monday at 9');
  await page.waitForSelector('#sheet-reminders[open]');
  await page.tap('#reminders-no');
  await openScreen(page, 'tasks');
  const card = () => cardText(page, 'Write the investor update');
  assert.match(await card(), /Every Mon/);
  assert.match(await card(), /Noted for today 09:00, won’t ring/);
  await page.getByRole('button', { name: 'Mark done: Write the investor update' }).tap();
  await page.tap('#celebrate [data-close]');
  assert.match(await card(), /Noted for 4 Jan 09:00, won’t ring/);
  await page.waitForTimeout(400);
  await page.tap('#tasks-undo button');
  await page.waitForTimeout(150);
  assert.match(await card(), /Noted for today 09:00, won’t ring/);
  assert.deepEqual((await stored(page, 'tasks')).filter((task) => task.status === 'open').length, 1);
  return page;
});

test('At the daily limit Atlas says when it is back, and the task is still saved', async () => {
  const page = await phone({
    init: [signedInAccount], clock: true, locale: 'en-GB',
    server: (route) => (route.request().url().includes('/functions/v1/shrink')
      ? route.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'daily_limit', retry_at: '2026-12-29T09:30:00Z' }) })
      : route.abort()),
  });
  await say(page, 'Write the report');
  await page.waitForFunction(() => /Atlas is full for today, back tomorrow \d\d:\d\d\./.test(document.querySelector('#atlas-line').textContent));
  assert.equal(await text(page, '#card-title'), 'Write the report');
  return page;
});

test('Words sent as the app closed are added the next time it opens', async () => {
  const page = await phone();
  await page.evaluate(() => localStorage.setItem('momentum.pendingTell', JSON.stringify('water the plants')));
  await page.reload();
  await page.waitForSelector('#card-filled:not([hidden])');
  assert.equal(await text(page, '#card-title'), 'Water the plants');
  return page;
});
// ---------- Release 31: the new Home, days in a row, your week and editing ----------

// The day so many days before the pretend clock's Monday 28 December, as the app writes it down.
const dayStamp = (back) => { const d = new Date(2026, 11, 28 - back, 12); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

test('Done on Home ticks the step and brings the next one, with Undo; the last one asks once', async () => {
  const page = await phone();
  await add(page, 'Clean my room'); await add(page, 'Do the dishes');
  const first = await text(page, '#card-step');
  await page.tap('#done-home');
  await page.waitForFunction(() => document.querySelector('#card-count').textContent === 'Step 2 of 5');
  assert.notEqual(await text(page, '#card-step'), first);
  assert.equal(await page.isVisible('#atlas-line'), false, 'nothing above the step');
  assert.equal(await page.locator('#card-undo .undo-text').textContent(), `Done: ${first}`);
  await page.tap('#card-undo button:not([data-extra])');
  assert.equal(await text(page, '#card-step'), first);
  for (let step = 2; step <= 5; step++) {
    await page.waitForTimeout(400);
    await page.tap('#done-home');
    await page.waitForFunction((n) => document.querySelector('#card-count').textContent === `Step ${n} of 5`, step);
  }
  await page.waitForTimeout(400);
  await page.tap('#done-home');
  await page.waitForSelector('#sheet-finish[open]');
  await page.tap('#finish-yes');
  assert.equal(await page.textContent('#celebrate-goal'), 'Clean my room');
  assert.equal(await page.textContent('#celebrate-steps'), '5');
  await page.tap('#celebrate-continue');
  assert.equal(await text(page, '#card-title'), 'Do the dishes');
  return page;
});

test('A task with nothing but its name is finished by one Done, and can be taken back', async () => {
  const page = await phone();
  await add(page, 'Call mum');
  await page.evaluate(() => new Promise((resolve) => {
    const open = indexedDB.open('momentum');
    open.onsuccess = () => {
      const store = open.result.transaction('tasks', 'readwrite').objectStore('tasks');
      store.getAll().onsuccess = (event) => {
        for (const task of event.target.result) store.put({ ...task, first_step: task.title, substeps: null });
        store.transaction.oncomplete = () => { open.result.close(); resolve(); };
      };
    };
  }));
  await page.reload();
  await page.tap('#done-home');
  assert.equal(await page.textContent('#celebrate-goal'), 'Call mum');
  await page.tap('#celebrate [data-close]');
  assert.equal(await page.isVisible('#card-empty'), true);
  assert.equal(await text(page, '#empty-heading'), 'All done for today.');
  await page.tap('#card-undo button:not([data-extra])');
  assert.equal(await text(page, '#card-title'), 'Call mum');
  return page;
});

test('Not now brings the next task without a word, and comes round again', async () => {
  const page = await phone();
  await add(page, 'Alpha');
  assert.equal(await page.isVisible('#later'), false, 'nothing to move to');
  await add(page, 'Beta'); await add(page, 'Gamma');
  const seen = [await text(page, '#card-title')];
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(400);
    await page.tap('#later');
    seen.push(await text(page, '#card-title'));
  }
  assert.deepEqual(seen, ['Alpha', 'Beta', 'Gamma', 'Alpha']);
  assert.equal(await text(page, '#card-undo .undo-text'), 'Moved: Gamma', 'what Undo would take back is named');
  await page.tap('#card-undo button:not([data-extra])');
  assert.equal(await text(page, '#card-title'), 'Gamma', 'and it comes back');
  await openScreen(page, 'tasks');
  await onTask(page, 'Do this one: Beta');
  assert.equal(await text(page, '#card-title'), 'Beta', 'picking it beats having put it off');
  return page;
});

test('Up today on Home: what else is on, with its time and steps left; tick it off or open it there', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });
  await add(page, 'Alpha');
  assert.equal(await page.isVisible('#today'), false, 'one task needs no list');
  await add(page, 'Beta'); await add(page, 'Gym at 6pm');
  if (await page.isVisible('#sheet-reminders')) await page.tap('#sheet-reminders [data-close]');
  await add(page, 'Delta'); await add(page, 'Echo');
  const names = () => page.locator('#today .row-title').allInnerTexts();
  assert.match(await text(page, '#today .more'), /^18:00 Gym \+3$/, 'folded: the next time, and how many more');
  await openToday(page);
  assert.deepEqual(await names(), ['Gym', 'Beta', 'Delta'], 'not the one above, what has a time first, three at most');
  assert.match(await text(page, '#today .up-open >> nth=0'), /^Gym 18:00/);
  await page.getByRole('button', { name: 'Mark done: Beta' }).tap();
  await page.tap('#celebrate [data-close]');
  assert.deepEqual(await names(), ['Gym', 'Delta', 'Echo']);
  assert.equal(await text(page, '#today .tile-title'), 'Up today 1 of 3 done');
  await page.waitForTimeout(370);
  await page.tap('#today .up-open >> nth=0');
  assert.equal(await page.inputValue('#task-name'), 'Gym');
  await page.tap('#sheet-task [data-close]');
  await page.waitForTimeout(370);
  await page.tap('#today .small');
  assert.equal(await page.isVisible('#screen-tasks'), true);
  return page;
});

test('Home on an iPhone 17e with its notch and home bar: the step, the buttons and Up today show at once, before and after Done', async () => {
  const page = await phone();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34 } });
  await page.evaluate(() => localStorage.setItem('momentum.days', JSON.stringify([1, 2].map((back) => { const d = new Date(Date.now() - back * 86_400_000); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }))));
  for (const title of ['Write the investor update for January', 'Ship the landing page', 'Reply to Sam about the internship', 'Email 5 leads']) await add(page, title);
  await page.reload();
  // How far something reaches below the part of Home you can see: down to the bar, or to Undo above it.
  const below = (selector) => page.$eval(selector, (node) => node.getBoundingClientRect().bottom
    - Math.min(...[...document.querySelectorAll('#tabs, #card-undo:not([hidden])')].map((over) => over.getBoundingClientRect().top)));
  assert.equal(await page.isVisible('#streak'), false, 'it waits behind the folded row');
  for (const id of ['#card-step', '#card-for', '#screen-now .rounds', '#today']) assert.ok(await below(id) <= 0, `${id} at rest`);
  await openToday(page);
  assert.equal(await page.isVisible('#streak'), true);
  await page.$eval('#streak', (node) => node.scrollIntoView({ block: 'nearest' }));
  assert.ok(await below('#streak') <= 1, 'the cards under it scroll into reach');
  await page.tap('#today .fold');
  await page.$eval('#screen-now .home-body', (body) => { body.scrollTop = 0; });
  await page.tap('#done-home');
  await page.waitForSelector('#card-undo:not([hidden])');
  await page.waitForTimeout(600);
  for (const id of ['#card-step', '#card-for', '#screen-now .rounds', '#today .more']) assert.ok(await below(id) <= 0, `${id} after Done, with Undo showing`);
  return page;
});

test('Days in a row: shown from two, two rest days a week forgiven, never a word about a miss, and it can be off', async () => {
  const page = await phone({ clock: true });          // Monday 28 December
  await add(page, 'Clean my room');
  assert.equal(await page.isVisible('#streak'), false, 'one day is not a run');
  const kept = (backs) => page.evaluate((days) => localStorage.setItem('momentum.days', JSON.stringify(days)), backs);
  // Yesterday (Sunday) and Friday, with Saturday as a rest day.
  await kept([1, 3].map(dayStamp));
  await page.reload();
  assert.equal(await text(page, '#streak-title'), '2 days in a row');
  await page.tap('#done-home');
  await page.waitForFunction(() => document.querySelector('#streak-title').textContent === '3 days in a row');
  assert.deepEqual(await page.locator('#week-dots i').evaluateAll((all) => all.map((dot) => `${dot.textContent}${dot.className && `:${dot.className}`}`)),
    ['M:on', 'T', 'W', 'T', 'F', 'S', 'S']);
  // Three days missed in one week end it, without a word.
  await kept([5, 6].map(dayStamp));
  await page.evaluate(() => indexedDB.deleteDatabase('momentum'));
  await page.reload();
  assert.equal(await page.isVisible('#streak'), false);
  assert.doesNotMatch(await page.locator('body').innerText(), /lost|broke|missed|streak/i);
  await kept([0, 1].map(dayStamp));
  await page.reload();
  assert.equal(await page.isVisible('#streak'), true);
  await openScreen(page, 'settings');
  await page.locator('label', { hasText: 'Days in a row on Home' }).tap();
  await openScreen(page, 'now');
  assert.equal(await page.isVisible('#streak'), false);
  return page;
});

test('Tap a task to rename it, give it a day or delete it', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });
  await add(page, 'Write the report'); await add(page, 'Buy milk');
  await openScreen(page, 'tasks');
  await openTask(page, 'Buy milk');
  await page.fill('#task-name', '');
  await page.press('#task-name', 'Enter');
  assert.match(await text(page, '#task-form .need'), /few words/);
  await page.fill('#task-name', 'Buy oat milk');
  await page.fill('#task-due', '2026-12-29');
  await page.tap('#sheet-task [data-close]');
  assert.equal(await page.isVisible('#sheet-task'), false);
  assert.match(await cardText(page, 'Buy oat milk'), /Due tomorrow/);
  assert.deepEqual(await page.locator('#open-list .group').allInnerTexts(), ['Today', 'No date']);
  await openScreen(page, 'now');
  assert.equal(await text(page, '#card-title'), 'Buy oat milk', 'what is due tomorrow comes first');
  await page.reload();
  assert.match(await text(page, '#atlas-line'), /^Today’s one, due tomorrow$/);
  return page;
});

test('Monday’s first thing is put first on Monday at 09:00', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });          // Monday 28 December
  await add(page, 'Alpha'); await add(page, 'Beta');
  await openWeek(page);
  await page.tap('#monday-first');
  await page.getByRole('button', { name: 'Beta', exact: true }).tap();
  assert.match(await text(page, '#week-note'), /^Monday 09:00: Beta\.$|^4 Jan 09:00: Beta\.$/);
  const beta = (await stored(page, 'tasks')).find((task) => task.title === 'Beta');
  assert.equal(new Date(beta.remind_at).getDay(), 1);
  return page;
});

test('A finished task keeps what Atlas wrote: read it, copy it, or say it isn’t finished', async () => {
  const page = await helping(helper, { clock: true });
  await asked(page);
  await tell(page, 'Sam, two more days'); await drafted(page);
  await markDone(page);
  await page.tap('#celebrate [data-close]');
  await page.clock.runFor(11_000);
  assert.deepEqual(await chats(page), {}, 'the chat is gone');
  await openWeek(page);
  assert.ok((await logged(page))[0].includes('draft kept'));
  await page.tap('#log-list .log-row');
  assert.equal((await page.textContent('#finished-text')).trim(), DRAFT);
  await page.tap('#finished-open');
  await closeWeek(page);
  assert.equal(await text(page, '#card-title'), 'Email Sam');
  return page;
});


// ---------- Pictures, one day for the whole list, and the first visit's microphone ----------

const pictures = (page, list) => page.locator(`${list} li .badge use`).evaluateAll((all) => all.map((use) => use.getAttribute('href')));

test('Each task gets a fitting picture: Atlas’s own choice, or by its words', async () => {
  const page = await signedInPhone(() => ({ text: 'sort the papers', reply: 'One thing.', tasks: [{ title: 'Sort the papers', step: 'Make one pile.', minutes: 2, icon: 'box' }] }));
  await say(page, 'Sort the papers');
  await idle(page);
  page.quiet.on = true;
  await add(page, 'Wash the dishes'); await add(page, 'Call mum'); await add(page, 'De was doen'); await add(page, 'Xyzzy');
  await openScreen(page, 'tasks');
  assert.deepEqual(await pictures(page, '#open-list'), ['#i-box', '#i-dishes', '#i-phone', '#i-shirt', '#i-pen']);
  for (const id of await page.locator('#open-list li .badge use').evaluateAll((all) => all.map((use) => use.getAttribute('href')))) assert.equal(await page.locator(id).count(), 1, `${id} is drawn`);
  return page;
});

test('“Everything is due today, except the first” changes the whole list, with Undo', async () => {
  const page = await phone();
  await add(page, 'Write the report'); await add(page, 'Do the dishes'); await add(page, 'Call the dentist');
  await say(page, 'Oh, you know, everything is due today except the first task');
  await page.waitForFunction(() => document.querySelector('#atlas-line').textContent === '2 are now due today.');
  const due = async () => (await stored(page, 'tasks')).filter((task) => task.title).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((task) => Boolean(task.deadline));
  assert.deepEqual(await due(), [false, true, true]);
  await page.tap('#card-undo button:not([data-extra])');
  await page.waitForTimeout(150);
  assert.deepEqual(await due(), [false, false, false]);
  await say(page, 'Buy all the food for tomorrow');      // a task, not a command
  await until(async () => (await keptTitles(page)).some((title) => /^Buy all the food/.test(title)));
  return page;
});

test('Said in passing: one task’s day, “the second one”, “everything’s due tomorrow”', async () => {
  const page = await phone();
  await add(page, 'Write the report'); await add(page, 'Email Sam'); await add(page, 'Call the dentist');
  const dated = async () => (await stored(page, 'tasks')).filter((task) => task.title).sort((a, b) => a.created_at.localeCompare(b.created_at)).map((task) => Boolean(task.deadline));
  const saidBack = (pattern) => page.waitForFunction((source) => new RegExp(source).test(document.querySelector('#atlas-line').textContent), pattern.source);
  await say(page, 'the email is due Friday');
  await saidBack(/^Email Sam: due /);
  assert.deepEqual(await dated(), [false, true, false], 'only the one that was named');
  await say(page, 'the third one is due Monday');
  await saidBack(/^Call the dentist: due /);
  await say(page, 'everything’s due tomorrow');
  await saidBack(/^3 are now due tomorrow\.$/);
  await say(page, 'All the tasks are done for are due for today');
  await saidBack(/^3 are now due today\.$/);
  await say(page, 'The landlord form is due Friday');          // nothing by that name: a new task
  await until(async () => (await keptTitles(page)).some((title) => /landlord form/i.test(title)));
  assert.equal((await keptTitles(page)).length, 4);
  return page;
});

test('Talking: a spoken change shows on the list, with a small X and the light out of the way', async () => {
  const page = await signedInPhone(() => LIST);
  await page.setViewportSize({ width: 390, height: 675 });
  await talkToAtlas(page);
  await page.waitForTimeout(700);
  await page.tap('#voice-stop');
  await page.waitForSelector('#voice-list li');
  assert.equal(await page.evaluate(() => document.querySelector('#voice-orb').parentElement.className), 'voice-top');
  const remove = page.locator('#voice-list button[aria-label="Remove: Email Sam"]');
  assert.equal(await remove.innerText(), '', 'an X, not a word');
  const size = await remove.boundingBox();
  assert.ok(size.width >= 44 && size.height >= 44);
  await page.tap('#voice-typed');
  await page.waitForTimeout(400);
  await page.fill('#voice-text', 'the second one is due tomorrow');
  await page.tap('#voice-form button[type=submit]');
  await page.waitForSelector('#voice-list .task.changed');
  assert.deepEqual(await page.locator('#voice-list .task.changed .row-title').allInnerTexts(), ['Email Sam'], 'only what changed lights up');
  assert.match(await page.locator('#voice-list .task.changed .row-due').innerText(), /tomorrow/);
  return page;
});

test('Talking: changing older tasks shows them, with nothing that deletes them', async () => {
  const page = await signedInPhone(() => LIST);
  await add(page, 'Pay the rent');
  await talkToAtlas(page);
  await page.waitForTimeout(700);
  await page.tap('#voice-typed');
  await page.waitForTimeout(400);
  await page.fill('#voice-text', 'everything is due today');
  await page.tap('#voice-form button[type=submit]');
  await page.waitForSelector('#voice-list li');
  assert.deepEqual(await titles(page), ['Pay the rent']);
  assert.equal(await page.locator('#voice-list button').count(), 0);
  return page;
});

test('Empty Home says good morning, afternoon or evening, and not once a task is there', async () => {
  const page = await phone({ clock: true });                  // 07:40
  assert.equal(await text(page, '#hello'), 'Good morning.');
  await add(page, 'Email Sam');
  assert.equal(await page.isVisible('#hello'), false);
  return page;
});

test('A sideways swipe does not slide the timer or talking screens', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await startTimer(page);
  await page.waitForTimeout(900);
  const touch = await page.context().newCDPSession(page);
  const finger = (type, x) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: 300 }] });
  await finger('touchStart', 300);
  for (let x = 280; x >= 60; x -= 20) await finger('touchMove', x);
  await finger('touchEnd', 60);
  await page.waitForTimeout(500);
  assert.equal(await page.$eval('#screen-focus', (screen) => screen.scrollLeft), 0);
  return page;
});

test('An address ending in ?talk opens Atlas already listening, for a Siri shortcut', async () => {
  const page = await signedInPhone(() => LIST);
  await page.goto(`${base}?talk`);
  await page.waitForSelector('#screen-voice:not([hidden])');
  await page.waitForFunction(() => document.querySelector('#voice-line').textContent === 'Say what needs doing.');
  assert.equal(await micsOpen(page), 1);
  assert.equal(await page.evaluate(() => location.search), '', 'reopening it later starts on Home');
  await page.tap('#voice-close');
  assert.equal(await page.isVisible('#screen-now'), true);
  return page;
});

test('Home with a list is one folded row, which opens and shuts', async () => {
  const page = await phone();
  await add(page, 'Alpha'); await add(page, 'Beta'); await add(page, 'Gamma');
  assert.equal(await text(page, '#today .more'), '2 more today');
  assert.equal(await page.locator('#today .row-title').count(), 0);
  await page.tap('#today .more');
  assert.deepEqual(await page.locator('#today .row-title').allInnerTexts(), ['Beta', 'Gamma']);
  await page.waitForTimeout(400);
  await page.tap('#today .fold');
  assert.equal(await page.locator('#today .row-title').count(), 0);
  return page;
});

test('Said after the fact: “I did the email” ticks it, “remove the dentist” deletes it, a new thing is added', async () => {
  const page = await phone();
  await add(page, 'Write the report'); await add(page, 'Email Sam'); await add(page, 'Call the dentist');
  await say(page, 'I did the email');
  await page.waitForSelector('#celebrate[open]');
  assert.equal(await text(page, '#celebrate-goal'), 'Email Sam');
  await page.tap('#celebrate [data-close]');
  await say(page, 'Remove the dentist');
  await until(async () => (await keptTitles(page)).length === 2 || !(await page.isVisible('#card-undo[hidden]')));
  await page.waitForFunction(() => document.querySelector('#atlas-line').textContent === 'Deleted Call the dentist.');
  await say(page, 'Remove the old wallpaper');
  await until(async () => (await keptTitles(page)).some((title) => /wallpaper/i.test(title)));
  return page;
});

test('Talking: the X can be undone, and finishing by voice lands on Home', async () => {
  const page = await signedInPhone(() => LIST);
  await talkToAtlas(page);
  await page.waitForTimeout(700);
  await page.tap('#voice-stop');
  await page.waitForSelector('#voice-list li');
  await page.tap('#voice-list button[aria-label="Remove: Clean my room"]');
  assert.deepEqual(await titles(page), ['Email Sam']);
  assert.equal(await text(page, '#voice-line'), 'Removed Clean my room.');
  await page.waitForTimeout(400);
  await page.tap('#voice-undo button');
  assert.deepEqual(await titles(page), ['Clean my room', 'Email Sam'], 'back where it was');
  await page.tap('#voice-typed');
  await page.waitForTimeout(400);
  await page.fill('#voice-text', 'I sent the email');
  await page.tap('#voice-form button[type=submit]');
  await page.waitForSelector('#celebrate[open]');
  await page.tap('#celebrate [data-close]');
  assert.equal(await page.isVisible('#screen-now'), true);
  assert.equal(await micsOpen(page), 0, 'nothing is left listening');
  return page;
});

test('The bar is only its pill: the screen runs behind it, and the end of each list scrolls clear of it', async () => {
  const page = await phone();
  for (const title of ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta', 'Eta', 'Theta']) await add(page, title);
  await page.reload();
  for (const [screen, scroller] of [['now', '#screen-now .home-body'], ['tasks', '#screen-tasks .scroll'], ['settings', '#screen-settings .scroll']]) {
    await openScreen(page, screen);
    await page.waitForTimeout(370);
    const { runs, clear } = await page.$eval(scroller, (node) => {
      const pill = document.querySelector('#tabs').getBoundingClientRect();
      node.scrollTop = node.scrollHeight;
      const last = [...node.children].reverse().find((child) => child.checkVisibility());
      return { runs: node.getBoundingClientRect().bottom - pill.bottom, clear: pill.top - last.getBoundingClientRect().bottom };
    });
    assert.ok(runs >= 0, `${screen}: the list stops ${-runs}px above the bottom of the bar`);
    assert.ok(clear >= 0, `${screen}: its end is ${-clear}px under the bar`);
  }
  return page;
});

test('Under You the app switches to Chinese and back; a task keeps its own name, and its first step is Chinese too', async () => {
  const page = await phone();
  await add(page, 'Email Sam');
  await openScreen(page, 'settings');
  await page.locator('label:has(input[name=lang][value=zh])').tap();
  await page.waitForFunction(() => document.documentElement.lang === 'zh-Hans');
  await openScreen(page, 'now');
  assert.equal(await text(page, '#card-title'), 'Email Sam', 'their words are left alone');
  assert.equal(await text(page, '#card-step'), '新建一封邮件。');
  assert.equal(await text(page, '#done-home'), '完成');
  assert.equal(await page.getAttribute('#tell-now-text', 'placeholder'), '告诉 Atlas…');
  assert.deepEqual(await page.locator('#tabs button').allInnerTexts(), ['首页', '任务', '我的']);
  await add(page, '买牛奶');
  assert.equal(await text(page, '#today .more'), '今天还有 1 项');
  await page.tap('#done-home');
  await page.waitForSelector('#card-undo:not([hidden])');
  // A time set where nothing can ring says so, in Chinese too.
  await openScreen(page, 'tasks');
  assert.equal(await text(page, '#screen-tasks h1'), '任务');
  await page.getByRole('button', { name: '买牛奶', exact: true }).tap().catch(() => page.locator('#screen-tasks li', { hasText: '买牛奶' }).tap());
  await page.tap('#task-time');
  assert.match(await text(page, '#time-silent'), /^(这样还|在浏览器里|这里|不会)/);
  await page.tap('[data-when="tomorrow"]');
  await page.waitForFunction(() => /记在.+，不会响/.test(document.querySelector('#screen-tasks').innerText));
  // Opened by a tap on Atlas's message, he speaks Chinese around the task's own name.
  await page.goto(page.url().split('?')[0] + '?talk=none');
  await page.waitForSelector('#screen-voice:not([hidden])');
  assert.equal(await text(page, '#voice-heading'), '今天。');
  await page.tap('#voice-close');
  await openScreen(page, 'settings');
  await page.locator('label:has(input[name=lang][value=en])').tap();
  await page.waitForFunction(() => document.documentElement.lang === 'en' && document.querySelector('#tabs button')?.textContent.trim() === 'Home');
  return page;
});

// A stand-in for the phone's speech recognition: the test says what it hears, or refuses.
const pretendEar = () => {
  window.ears = [];
  window.earRefuses = false;
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    start() { window.ears.push(this); this.on = true; if (window.earRefuses) setTimeout(() => this.onerror({ error: 'not-allowed' }), 0); }
    abort() { this.on = false; }
    hear(words) { this.onresult({ resultIndex: 0, results: [[{ transcript: words }]] }); }
  };
};
const listening = (page) => page.evaluate(() => window.ears.filter((ear) => ear.on).length);

test('“Hey Atlas”: off until switched on, opens the talking screen, and lets go of the microphone', async () => {
  const page = await phone({ init: [pretendEar] });
  await openScreen(page, 'settings');
  assert.equal(await page.isChecked('#wake'), false);
  assert.equal(await listening(page), 0, 'nothing listens until asked');
  await page.locator('#wake-row').tap();
  await until(async () => (await listening(page)) === 1);
  await openScreen(page, 'now');
  assert.equal(await listening(page), 1, 'it goes on listening on Home');
  await page.evaluate(() => window.ears.at(-1).hear('we read an atlas'));
  assert.equal(await page.isVisible('#screen-voice'), false);
  await page.evaluate(() => window.ears.at(-1).hear('Hey, Atlas'));
  await page.waitForSelector('#screen-voice:not([hidden])');
  assert.equal(await listening(page), 0, 'the talking screen has the microphone to itself');
  await page.tap('#voice-close');
  await until(async () => (await listening(page)) === 1);
  await openScreen(page, 'settings');
  await page.evaluate(() => document.querySelectorAll('#screen-settings details').forEach((part) => { part.open = true; }));
  await page.tap('#delete-open');
  await until(async () => (await listening(page)) === 0);       // a question is up
  await page.tap('#delete-no');
  await until(async () => (await listening(page)) === 1);
  await page.locator('#wake-row').tap();
  await until(async () => (await listening(page)) === 0);
  // Refused from the tap itself: the switch goes back and says why.
  await page.evaluate(() => { window.earRefuses = true; });
  await page.locator('#wake-row').tap();
  await page.waitForFunction(() => !document.querySelector('#wake').checked);
  assert.match(await text(page, '#wake-line'), /couldn’t listen here/);
  assert.equal(await listening(page), 0);
  return page;
});

test('A browser that can’t listen shows no “Hey Atlas” switch, and says so', async () => {
  const page = await phone({ init: [() => { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; window.SpeechRecognition = window.webkitSpeechRecognition = undefined; }] });
  await openScreen(page, 'settings');
  assert.equal(await page.isVisible('#wake-row'), false);
  assert.match(await text(page, '#wake-line'), /can’t listen/);
  return page;
});

const visitor = (reply, sent = []) => phone({ first: true, init: pretendMic, server: async (route) => {
  sent.push(route.request().postDataJSON());
  const [status, body] = reply();
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {});
} });
const toFirstTask = async (page) => { await page.tap('#intro-next-1'); await page.waitForTimeout(370); await page.tap('#intro-next-2'); await page.waitForTimeout(370); };

test('First visit: the microphone can be tried once, without an account', async () => {
  const sent = [];
  const page = await visitor(() => [200, { text: 'Send Sam the deck.' }], sent);
  await toFirstTask(page);
  await page.tap('#intro-mic');
  await page.waitForTimeout(700);
  await page.tap('#intro-mic');
  await page.waitForFunction(() => document.querySelector('#intro-input').value === 'Send Sam the deck');
  assert.deepEqual(Object.keys(sent[0]).sort(), ['audio', 'mode', 'type']);
  assert.equal(sent[0].mode, 'try');
  assert.equal(await page.isVisible('#intro-mic'), false, 'one free try');
  assert.equal(await micsOpen(page), 0);
  await page.tap('#intro-form button[type=submit]');
  assert.equal(await text(page, '#intro-task'), 'Send Sam the deck');
  return page;
});

test('First visit: no free tries left says so, and typing still works', async () => {
  const page = await visitor(() => [429, { error: 'no_tries_left' }]);
  await toFirstTask(page);
  await page.tap('#intro-mic');
  await page.waitForTimeout(700);
  await page.tap('#intro-mic');
  await page.waitForFunction(() => /No free tries left/.test(document.querySelector('#intro-heard').textContent));
  assert.equal(await page.isVisible('#intro-mic'), false);
  await page.fill('#intro-input', 'Write a pitch');
  await page.tap('#intro-form button[type=submit]');
  assert.equal(await text(page, '#intro-task'), 'Write a pitch');
  return page;
});

// ---------- Release 43: the seven ideas from the review ----------

const planFor = (title, ...steps) => ({ title, due: null, at: null, repeat: null, step: steps[0][0], minutes: steps[0][1],
  steps: steps.map(([step, minutes]) => ({ text: step, minutes })) });
const planner = (body) => (body.text
  ? { reply: 'Got it.', ask: null, tasks: [planFor(body.text, ['Open the deck file.', 10], ['Write slide one.', 15])] }
  : 502);

test('A task added without the AI gets a plan a minute later, and only its title is sent', async () => {
  const page = await signedInPhone(planner, { clock: true });
  await add(page, 'Finish the deck');
  assert.equal(page.sent.length, 0, 'not straight away: a plan may already be on its way');
  await page.clock.fastForward(2 * MINUTE);
  await openScreen(page, 'tasks'); await openScreen(page, 'now');
  await page.waitForFunction(() => document.querySelector('#card-step').textContent === 'Open the deck file.');
  assert.equal(await text(page, '#card-guess'), 'about 10 min');
  assert.equal(await page.getAttribute('#start', 'aria-label'), 'Start 10-minute timer');
  assert.equal(page.sent.length, 1);
  assert.equal(page.sent[0].text, 'Finish the deck');
  assert.deepEqual(Object.keys(page.sent[0]).sort(), ['mode', 'now', 'speak', 'text', 'v']);
  await openScreen(page, 'tasks'); await openScreen(page, 'now');
  await page.waitForTimeout(300);
  assert.equal(page.sent.length, 1, 'asked once');
  return page;
});

test('The timer fits the step, starts a full ring for the next one, and at the end asks “Done, or 5 more?”', async () => {
  const page = await signedInPhone(planner, { clock: true });
  await say(page, 'Finish the deck');
  await page.waitForFunction(() => document.querySelector('#card-step').textContent === 'Open the deck file.');
  assert.equal(await text(page, '#card-guess'), 'about 10 min');
  await page.waitForTimeout(400);
  await startTimer(page);
  assert.equal(await text(page, '#focus-left'), '10:00');
  assert.equal(await page.isVisible('#focus-end'), false);
  await page.clock.fastForward(11 * MINUTE);
  await page.clock.runFor(1100);
  assert.equal(await text(page, '#focus-end'), 'Done, or 5 more?');
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-step').textContent === 'Write slide one.');
  assert.equal(await text(page, '#focus-left'), '15:00', 'its own time, not what was left over');
  assert.equal(await page.isVisible('#focus-end'), false);
  assert.equal(await page.$eval('#ring-left', (ring) => parseFloat(ring.style.strokeDashoffset)), 0, 'a full ring');
  await page.waitForTimeout(400);
  await page.tap('#focus-undo button');
  assert.equal(await text(page, '#focus-step'), 'Open the deck file.');
  assert.equal(await text(page, '#focus-end'), 'Done, or 5 more?', 'Undo brings the old time back too');
  await page.tap('#done-for-now');
  await page.waitForTimeout(150);
  const [session] = await stored(page, 'sessions');
  assert.ok(session.actual_minutes >= 10 && session.actual_minutes <= 12, `logged ${session.actual_minutes}`);
  return page;
});

test('Timer length under You: “Fit step” unless you pick one', async () => {
  const page = await phone();
  await openScreen(page, 'settings');
  assert.equal(await page.isChecked('input[name=length][value="0"]'), true);
  await page.tap('.choices label:has(input[value="10"])');
  await add(page, 'Write the report');
  assert.equal(await page.getAttribute('#start', 'aria-label'), 'Start 10-minute timer');
  return page;
});

test('“When?” after “Not now”: pick a time and Atlas says when it comes back', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });
  await add(page, 'Alpha'); await add(page, 'Beta');
  await page.tap('#later');
  assert.equal(await page.isVisible('#when-later'), true);
  await page.waitForTimeout(400);
  await page.tap('#when-later');
  assert.equal(await text(page, '#time-heading'), 'When, then?');
  assert.equal(await text(page, '#time-task'), 'Alpha');
  await page.waitForTimeout(400);
  await page.tap('[data-when=tonight]');
  if (await page.isVisible('#sheet-reminders')) await page.tap('#sheet-reminders [data-close]');
  assert.equal(await atlas(page), 'Noted for today at 20:00.');
  const alpha = (await stored(page, 'tasks')).find((task) => task.title === 'Alpha');
  assert.equal(new Date(alpha.remind_at).getTime(), new Date('2026-12-28T20:00:00').getTime());
  return page;
});

test('“Still stuck?” at the smallest step: two minutes, then “You’re in. Now this one.”', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  const full = await text(page, '#card-step');
  for (let i = 0; i < 3; i++) await page.tap('#frozen');
  await page.tap('#frozen');
  assert.equal(await text(page, '#stuck-heading'), 'What’s in the way?');
  assert.deepEqual(await page.locator('#sheet-stuck .stack button:visible').allInnerTexts(),
    ['Don’t know how', 'Don’t want to', 'Not today', 'Not needed', 'Back to the full step']);
  await page.waitForTimeout(400);
  await page.tap('#stuck-want');
  assert.equal(await page.isVisible('#screen-focus'), true);
  assert.equal(await text(page, '#focus-note'), 'Two minutes. Then stop if you like.');
  assert.equal(await text(page, '#focus-left'), '2:00');
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-note').textContent === 'You’re in. Now this one.');
  assert.equal(await text(page, '#focus-step'), full);
  return page;
});

test('“Still stuck?”: “Not today” asks when, and “Not needed” deletes with Undo', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  const stuck = async () => {
    for (let i = 0; i < 4; i++) {
      if (await page.isVisible('#sheet-stuck')) return;
      await page.tap('#frozen');
    }
  };
  await stuck();
  await page.waitForTimeout(400);
  await page.tap('#stuck-today');
  assert.equal(await text(page, '#time-heading'), 'When, then?');
  await page.tap('#sheet-time [data-close]');
  await page.waitForTimeout(400);
  await page.tap('#frozen');                       // still at the smallest step
  await page.waitForTimeout(400);
  await page.tap('#stuck-drop');
  assert.equal(await page.isVisible('#card-empty'), true);
  await page.waitForTimeout(400);
  await page.tap('#card-undo button:not([data-extra])');
  assert.equal(await text(page, '#card-title'), 'Write the report');
  return page;
});

test('Today is about three things: then Atlas says so, and what is weeks away waits', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });
  for (const title of ['Alpha', 'Beta', 'Gamma', 'Delta', 'Echo']) await add(page, title);
  await add(page, 'File taxes due 20 February');
  await openToday(page);
  assert.ok(!(await page.locator('#today .row-title').allInnerTexts()).includes('File taxes'));
  for (const title of ['Beta', 'Gamma', 'Delta']) {
    await page.getByRole('button', { name: `Mark done: ${title}` }).tap();
    await page.tap('#celebrate [data-close]');
    await page.waitForTimeout(400);
  }
  assert.equal(await text(page, '#today .tile-title'), 'Up today 3 of 3 done');
  await openScreen(page, 'tasks'); await openScreen(page, 'now');
  assert.equal(await atlas(page), 'That’s today. Stop, or pull one forward.');
  return page;
});

test('After days away with old dates: a fresh start, once, and “Clear old dates” with Undo', async () => {
  const page = await phone({ clock: true, locale: 'en-GB' });
  for (const title of ['Pay rent by tomorrow', 'Call the bank by tomorrow', 'Send the invoice by tomorrow', 'Read the book']) {
    await add(page, title);
    if (await page.isVisible('#sheet-reminders')) await page.tap('#sheet-reminders [data-close]');
  }
  const dated = async () => (await stored(page, 'tasks')).filter((task) => task.deadline).length;
  assert.equal(await dated(), 3);
  await page.reload();
  assert.equal(await page.isVisible('#sheet-fresh'), false, 'not the same day');
  await page.clock.setSystemTime(new Date('2027-01-04T09:00:00'));
  await page.reload();
  await page.waitForSelector('#sheet-fresh', { state: 'visible' });
  assert.equal(await text(page, '#fresh-heading'), 'Fresh start.');
  assert.equal(await page.locator('#fresh-list button').count(), 3);
  await page.waitForTimeout(400);
  await page.tap('#fresh-clear');
  await until(async () => (await dated()) === 0);
  await page.waitForTimeout(400);
  await page.tap('#card-undo button:not([data-extra])');
  await until(async () => (await dated()) === 3);
  await page.reload();
  await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#sheet-fresh'), false, 'shown once');
  return page;
});

test('Help: “Done, next step” under a draft ticks the step, not the task', async () => {
  const page = await signedInPhone(helper);
  await add(page, 'Clean my room');
  const first = await text(page, '#card-step');
  await page.tap('#help-now');
  await asked(page);
  await tell(page, 'Just the desk');
  await drafted(page);
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Done, next step' }).tap();
  await page.waitForFunction((was) => { const step = document.querySelector('#card-step'); return step.checkVisibility() && step.textContent !== was; }, first);
  assert.equal(await text(page, '#card-title'), 'Clean my room', 'the task is still open');
  assert.equal((await stored(page, 'tasks'))[0].status, 'open');
  return page;
});

test('First visit: a date is read and two things become two tasks', async () => {
  const page = await phone({ first: true, clock: true, locale: 'en-GB' });
  await page.tap('#intro-next-1'); await page.waitForTimeout(370);
  await page.tap('#intro-next-2');
  await page.fill('#intro-input', 'Finish the pitch deck by Friday, call mum at 5');
  await page.tap('#intro-form button[type=submit]');
  assert.equal(await text(page, '#intro-task'), 'Finish the pitch deck by Friday');
  assert.equal(await text(page, '#intro-also'), '1 more on your list.');
  const tasks = await stored(page, 'tasks');
  assert.deepEqual(tasks.map((task) => task.title).sort(), ['Call mum', 'Finish the pitch deck by Friday']);
  assert.ok(tasks.find((task) => task.title === 'Finish the pitch deck by Friday').deadline);
  assert.ok(tasks.find((task) => task.title === 'Call mum').remind_at);
  return page;
});


(async () => {
  const shared = await serve();
  base = shared.url;
  browser = await chromium.launch();
  let failed = 0;
  const queue = tests.filter(({ name }) => !process.argv[2] || name.includes(process.argv[2]));
  // Each test has its own browser profile, so several can run side by side.
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const { name, run } = queue.shift();
      try {
        const page = await run();
        if (page) { assert.deepEqual(page.problems, []); await page.context().close(); }
        console.log(`pass  ${name}`);
      } catch (error) {
        failed++;
        console.log(`FAIL  ${name}\n      ${error.message.split('\n').slice(0, 12).join('\n      ')}`);
      }
    }
  }));
  await browser.close();
  shared.server.close();
  console.log(failed ? `\n${failed} failed` : '\nAll passed (in Chromium, not on a real phone)');
  process.exit(failed ? 1 : 0);
})();
