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
  const { clock = false, init, url = base, first = false, server, on = browser, ...rest } = options;
  const context = await on.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', ...rest });
  // No test ever reaches the real account server or AI. Set before the app loads, so that a
  // signed-in phone's first sync is caught too.
  await context.route('https://*.supabase.co/**', server ?? ((route) => route.abort()));
  const page = await context.newPage();
  page.problems = [];
  // People don't tap twice within a third of a second; neither does the test.
  const tap = page.tap.bind(page);
  page.tap = async (selector, options) => {
    if (/close|celebrate|next-|finish|step-done|task-done|keep-going|done-for-now|data-screen|add-|frozen|voice-|help-|tab-/.test(selector)) await page.waitForTimeout(370);
    return tap(selector, options);
  };
  page.on('pageerror', (error) => page.problems.push(error.message));
  if (clock) await page.clock.install({ time: new Date('2026-12-28T07:40:00') });
  // Most tests are about someone who has seen the first-visit screens already.
  if (!first) await page.addInitScript(() => localStorage.setItem('momentum.introDone', 'true'));
  for (const script of [init].flat().filter(Boolean)) await page.addInitScript(script);
  await page.goto(url);
  await page.waitForSelector('main:not([hidden])');
  // A reload counts as done only when the app is showing again, not when the files arrive.
  const reload = page.reload.bind(page);
  page.reload = async (opts) => { await reload(opts); await page.waitForSelector('main:not([hidden])'); };
  return page;
}

async function add(page, title) {
  if (await page.isVisible('#add-first')) await page.tap('#add-first');
  else { await page.tap('[data-screen=tasks]'); await page.tap('#add-task'); }
  await page.fill('#capture-title', title);
  await page.tap('#capture-save');
  await page.tap('[data-screen=now]');
}
const longTimer = (page) => page.evaluate(() => localStorage.setItem('momentum.minutes', '25'));
// Press with the keyboard: starts the timer without waiting for the finger's rhythm.
const startTimer = (page) => page.press('#start', 'Enter');
const openScreen = (page, name) => page.tap(`[data-screen=${name}]`);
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
  assert.equal(await text(page, '#intro-1 h1'), 'Get More Done.');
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
  await page.getByRole('button', { name: 'In a hurry? Skip' }).tap();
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
  assert.equal(await text(page, '#card-empty h1'), 'What do you want done?');
  await add(page, 'Write the biology report');
  await page.waitForTimeout(100);
  await page.reload();
  assert.equal(await text(page, '#card-title'), 'Write the biology report');
  assert.equal(await text(page, '#card-step'), 'Open the document and type the title.');
  assert.equal(await text(page, '#start'), 'Start 5-minute timer');
  return page;
});

test('Four things in the bottom bar: Home, Tasks, Talk, You; no date and no procrastination words anywhere', async () => {
  const page = await phone();
  assert.deepEqual((await page.locator('#tabs button').allInnerTexts()).map((word) => word.trim()), ['Home', 'Tasks', 'Talk', 'You']);
  const words = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
    + fs.readdirSync(path.join(ROOT, 'js')).map((file) => fs.readFileSync(path.join(ROOT, 'js', file), 'utf8')).join('')
    + fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8');
  assert.doesNotMatch(words, /procrastinat|putting off|put(ting)? (it|this|things) off|lazy (?!river)(?=\w)(?!\|)(?=[^\/]*['’])/i);
  const shown = await page.locator('body').innerText();
  assert.doesNotMatch(shown, /Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|December|Good (morning|evening)/);
  return page;
});

test('One font on every screen', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  const oneFont = async (where) => {
    const fonts = await page.$$eval('body, body *', (nodes) => [...new Set(nodes.filter((n) => n.checkVisibility?.() ?? true).map((n) => getComputedStyle(n).fontFamily))]);
    assert.deepEqual(fonts, ['"Schibsted Grotesk", system-ui, -apple-system, sans-serif'], where);
  };
  for (const name of ['now', 'tasks', 'settings']) {
    await openScreen(page, name);
    await oneFont(name);
  }
  await openScreen(page, 'now');
  await page.tap('#help-now'); await oneFont('help'); await page.tap('#help-close');
  await page.tap('#tab-talk'); await oneFont('talking');
  assert.equal(await page.evaluate(() => document.fonts.check('600 16px "Schibsted Grotesk"')), true);
  return page;
});

test('Make it smaller: one tap each, a 2-minute timer, and back to the full step', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  const seen = [await text(page, '#card-step')];
  for (let i = 0; i < 3; i++) { await page.tap('#frozen'); seen.push(await text(page, '#card-step')); }
  assert.equal(new Set(seen).size, 4, seen.join(' | '));
  assert.equal(await text(page, '#start'), 'Start 2-minute timer');
  assert.equal(await text(page, '#frozen'), 'Back to the full step');
  await page.tap('#frozen');
  assert.equal(await text(page, '#card-step'), seen[0]);
  return page;
});

// Everything that can be tapped in what is showing is 48px, and 8px from the next thing.
async function targets(page, where) {
  const boxes = await page.$$eval('button, a[href], input[role=switch], .choices label, summary', (nodes) => nodes
    .filter((n) => n.checkVisibility() && (!document.querySelector('dialog[open]') || n.closest('dialog[open]')))
    .map((n) => {
      const r = (n.closest('label') ?? n).getBoundingClientRect();
      const view = n.closest('.scroll')?.getBoundingClientRect();
      return { id: n.id || n.innerText, l: r.left, t: Math.max(r.top, view?.top ?? 0), r: r.right, b: Math.min(r.bottom, view?.bottom ?? Infinity), full: r.height };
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
    await low('#say-first'); await low('#add-first'); await targets(page, 'empty');
    await add(page, 'Write the report'); await add(page, 'Call the dentist');
    await low('#start'); await low('#help-now'); await targets(page, 'home');
    // "Make it smaller" belongs to the step, so it sits under it, not with the buttons at the bottom.
    const [task, smaller, help] = await Promise.all(['#card-for', '#frozen', '#help-now'].map((id) => page.locator(id).boundingBox()));
    assert.ok(smaller.y >= task.y + task.height && smaller.y + smaller.height < help.y, `Make it smaller is at ${smaller.y}`);
    await openScreen(page, 'tasks'); await low('#add-task'); await targets(page, 'tasks');
    await openScreen(page, 'settings'); await targets(page, 'you');
    await openScreen(page, 'now'); await page.tap('#help-now'); await targets(page, 'help, signed out'); await page.tap('#help-close');
    await page.tap('#tab-talk'); await targets(page, 'talking, typed');
    await page.fill('#voice-text', 'water the plants'); await page.tap('#voice-form button[type=submit]');
    await page.waitForSelector('#voice-list li'); await targets(page, 'talking, list'); await page.tap('#voice-close');
    await openScreen(page, 'now'); await startTimer(page);
    await low('#step-done'); await low('#done-for-now'); await targets(page, 'timer');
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
  await page.tap('#task-done');
  await page.tap('#celebrate [data-close]');
  await page.waitForTimeout(100);
  const [session] = await stored(page, 'sessions');
  assert.equal(session.outcome, 'finished');
  assert.equal(await text(page, '#card-title'), 'Call the dentist');
  assert.equal(await page.evaluate(() => document.fonts.check('600 16px "Schibsted Grotesk"')), true);
  return page;
});

// ---------- The timer ----------

test('Asleep for 12 minutes: 13 left, and no time counted twice', async () => {
  const page = await phone({ clock: true });
  await longTimer(page);
  await add(page, 'Write the report');
  await startTimer(page);
  assert.equal(await text(page, '#focus-left'), '25 minutes left');
  await page.clock.fastForward(12 * MINUTE);      // jumps: ticks in between never fire
  assert.equal(await text(page, '#focus-left'), '13 minutes left');
  const gone = parseFloat(await page.$eval('#ring-left', (ring) => ring.style.strokeDashoffset));
  assert.ok(Math.abs(gone - 12 / 25) < 0.005, `ring has emptied ${gone}`);
  await page.clock.fastForward(40 * MINUTE);      // comes back long after the end
  await page.clock.runFor(1100);
  assert.equal(await text(page, '#focus-left'), 'Time’s up');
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
  assert.equal(await text(page, '#focus-left'), '20 minutes left');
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
  assert.equal(await text(page, '#focus-left'), '5 minutes left');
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
  assert.match(await text(page, '.completion-words'), /^Beautifully done\./);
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
  assert.equal(await text(page, '#celebrate-heading'), 'You Did It.');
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

test('Whole task done: celebrated, the next task follows, and Undo brings it back', async () => {
  const page = await phone();
  await add(page, 'Write the report'); await add(page, 'Do the dishes');
  await startTimer(page);
  await page.tap('#task-done');
  assert.equal(await text(page, '#celebrate-continue'), 'Show my next task');
  await page.tap('#celebrate-continue');
  assert.equal(await text(page, '#card-title'), 'Do the dishes');
  await page.tap('#card-undo button');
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
  await page.getByRole('button', { name: 'Do this one: Gamma' }).tap();
  assert.equal(await text(page, '#card-title'), 'Gamma');
  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Delete: Beta' }).tap();
  await page.tap('#tasks-undo button');
  assert.equal(await page.locator('#open-list li').count(), 3);
  await page.getByRole('button', { name: 'Delete: Beta' }).tap();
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
  await page.getByRole('button', { name: 'Delete: Alpha' }).tap();
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Delete: Beta' }).tap();
  assert.equal(await text(page, '#tasks-undo .undo-text'), '2 deleted.');
  await page.tap('#tasks-undo button');
  assert.equal(await page.locator('#open-list li').count(), 3);
  return page;
});

test('A double tap on Delete removes one task, not the one that moves up', async () => {
  const page = await phone();
  for (const title of ['Alpha', 'Beta', 'Gamma']) await add(page, title);
  await openScreen(page, 'tasks');
  const box = await page.getByRole('button', { name: 'Delete: Alpha' }).boundingBox();
  await page.waitForTimeout(400);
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

test('Say your tasks, signed out: type or dictate, get a list, start the first; nothing is sent', async () => {
  const page = await phone();
  const sent = [];
  page.on('request', (request) => request.method() !== 'GET' && sent.push(request.url()));
  await page.tap('#say-first');
  assert.equal(await page.isVisible('#tabs'), false);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'voice-text');
  await page.fill('#voice-text', 'I need to clean my room, email Sam and then buy milk, bread and eggs');
  await page.tap('#voice-form button[type=submit]');
  assert.deepEqual(await titles(page), ['Clean my room', 'Email Sam', 'Buy milk, bread and eggs']);
  assert.match(await text(page, '#voice-line'), /3 things.*Clean my room/);
  await page.getByRole('button', { name: 'Remove: Email Sam' }).tap();
  assert.deepEqual(await titles(page), ['Clean my room', 'Buy milk, bread and eggs']);
  await page.tap('#voice-start');
  assert.equal(await text(page, '#focus-title'), 'Clean my room');
  assert.deepEqual(sent, []);
  return page;
});

test('A whole list made at once keeps its order', async () => {
  const page = await phone();
  await page.tap('#say-first');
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
  await page.tap('#tab-talk');
  await page.fill('#voice-text', 'water the plants');
  await page.tap('#voice-form button[type=submit]');
  await page.tap('#voice-close');
  assert.equal(await page.isVisible('#screen-tasks'), true);
  assert.equal(await page.locator('#open-list li').count(), 2);
  await page.tap('#tab-talk');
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
  const steps = [];                   // the first-step suggestions a signed-in phone also asks for
  const page = await phone({
    init: [signedInAccount, pretendVoice, ...(realMic ? [] : [pretendMic]), ...[init].flat()],
    server: async (route) => {
      if (!route.request().url().includes('/functions/v1/shrink')) return route.abort();
      const body = route.request().postDataJSON();
      if (!body.mode) {                 // the stored step is used instead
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
  return Object.assign(page, { sent, sentAt, steps });
}
const micsOpen = (page) => page.evaluate(() => window.mics.filter((track) => track.readyState === 'live').length);
const LIST = { text: 'clean my room and email Sam', reply: 'I wrote down two things. Start with your room.',
  tasks: [{ title: 'Clean my room', step: 'Pick one thing off the floor.', minutes: 1 }, { title: 'Email Sam', step: null, minutes: 2 }] };

test('Talking, signed in: the recording becomes a list with a calm answer', async () => {
  const page = await signedInPhone(() => LIST);
  await page.tap('#say-first');
  assert.equal(await text(page, '#voice-heading'), 'I’m listening');
  await page.waitForTimeout(700);
  await page.tap('#voice-stop');
  await page.waitForSelector('#voice-list li');
  assert.deepEqual(await titles(page), ['Clean my room', 'Email Sam']);
  assert.equal(await text(page, '#voice-line'), 'I wrote down two things. Start with your room.');
  assert.equal(await page.evaluate(() => window.micStopped), true, 'the microphone is let go');
  assert.equal(await micsOpen(page), 0);
  assert.deepEqual(Object.keys(page.sent[0]).sort(), ['audio', 'mode', 'speak', 'type']);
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
  await page.tap('#say-first');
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
  await page.tap('#say-first');
  await page.waitForTimeout(700);
  await page.tap('#voice-stop');
  await page.waitForSelector('#voice-form:not([hidden])');
  assert.equal(await text(page, '#voice-line'), 'I couldn’t hear that well. You can type it here instead.');
  await page.fill('#voice-text', 'wash the car then call mum');
  await page.tap('#voice-form button[type=submit]');
  await page.waitForSelector('#voice-list li');
  assert.deepEqual(await titles(page), ['Wash the car', 'Call mum']);
  return page;
});

test('Talking: no microphone means typing, with no dead end', async () => {
  const page = await signedInPhone(() => LIST);
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new Error('denied'); }; });
  await page.tap('#say-first');
  await page.waitForSelector('#voice-form:not([hidden])');
  assert.equal(await text(page, '#voice-line'), 'The microphone isn’t available. You can type it here instead.');
  return page;
});

test('Words about self-harm get help lines, never a task or an AI', async () => {
  const page = await phone();
  const sent = [];
  page.on('request', (request) => request.method() !== 'GET' && sent.push(request.url()));
  await page.tap('#add-first');
  await page.fill('#capture-title', 'I want to die');
  await page.tap('#capture-save');
  assert.match(await text(page, '#capture-care'), /113 or 0800-0113.*findahelpline\.com/);
  await page.tap('#sheet-capture [data-close]');
  await page.tap('#say-first');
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
  await page.tap('#say-first');
  await page.waitForTimeout(700);
  await page.tap('#voice-stop');
  await page.waitForSelector('#voice-care:not([hidden])');
  assert.equal((await stored(page, 'tasks')).length, 0);
  return page;
});

// ---------- You ----------

test('You shows the week: minutes, finished tasks and active days, never a zero', async () => {
  const page = await phone({ clock: true });
  await openScreen(page, 'settings');
  assert.equal(await page.isVisible('#week-empty'), true);
  assert.equal(await page.isVisible('#stats'), false);
  await openScreen(page, 'now');
  await add(page, 'Write the report');
  await startTimer(page);
  await page.clock.fastForward(3 * MINUTE);
  await page.tap('#task-done'); await page.tap('#celebrate [data-close]');
  await openScreen(page, 'settings');
  assert.deepEqual(await page.locator('#stats li:visible').allInnerTexts().then((all) => all.map((one) => one.replace(/\s+/g, ' '))),
    ['3 minutes', '1 task finished', '1 active day']);
  assert.match(await page.getAttribute('#chart', 'aria-label'), /Monday 3|Tuesday 3|Wednesday 3|Thursday 3|Friday 3|Saturday 3|Sunday 3/);
  return page;
});

test('The timer length under You is the one that starts', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await openScreen(page, 'settings');
  await page.locator('.choices label', { hasText: '10 min' }).tap();
  await openScreen(page, 'now');
  assert.equal(await text(page, '#start'), 'Start 10-minute timer');
  return page;
});

test('A phone in dark mode gets the same light look', async () => {
  const page = await phone({ colorScheme: 'dark' });
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(255, 255, 255)');
  assert.equal(await page.getAttribute('meta[name=theme-color]', 'content'), '#FFFFFF');
  return page;
});

test('Each screen’s colour is shared with the phone’s own bars: white, and black only while talking', async () => {
  const page = await signedInPhone((body) => (body.audio ? LIST : { reply: 'Who is it for?', draft: null }));
  await add(page, 'Write the report');
  const colour = () => page.evaluate(() => [document.querySelector('meta[name=theme-color]').content, getComputedStyle(document.documentElement).backgroundColor]);
  const white = ['#FFFFFF', 'rgb(255, 255, 255)'];
  const black = ['#101012', 'rgb(16, 16, 18)'];
  for (const name of ['now', 'tasks', 'settings']) {
    await openScreen(page, name);
    assert.deepEqual(await colour(), white, name);
  }
  await openScreen(page, 'now');
  await page.tap('#help-now');
  assert.deepEqual(await colour(), white, 'the help chat');
  await page.locator('#help-chat li.ai').waitFor();
  await page.tap('#help-mic');
  assert.deepEqual(await colour(), black, 'talking in the help chat');
  await page.tap('#help-close');
  assert.deepEqual(await colour(), white, 'back on Home');
  await page.tap('#tab-talk');
  assert.deepEqual(await colour(), black, 'talking');
  await page.tap('#voice-close');
  assert.deepEqual(await colour(), white);
  await startTimer(page);
  assert.deepEqual(await colour(), white, 'the timer');
  return page;
});

test('A phone that can’t talk (signed out, or offline) makes a typed list on a white screen, without the circle', async () => {
  for (const signedIn of [false, true]) {
    const page = signedIn ? await signedInPhone(() => LIST) : await phone();
    if (signedIn) await page.context().setOffline(true);
    await page.tap('#say-first');
    await page.fill('#voice-text', 'water the plants');
    await page.tap('#voice-form button[type=submit]');
    await page.waitForSelector('#voice-list li');
    assert.equal(await page.isVisible('#voice-orb'), false);
    assert.equal(await page.getAttribute('meta[name=theme-color]', 'content'), '#FFFFFF');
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
  assert.deepEqual(await heard(page), ['focus_complete']);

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
    for (const n of all('button, a[href], h1, h2, p, span, textarea')) {
      if (!n.checkVisibility()) continue;
      const r = n.getBoundingClientRect();
      if (r.right > innerWidth + 1 || r.left < -1 || (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== 'inline' && !n.closest('.visually-hidden'))) out.push(n.id || n.textContent);
    }
    // Only the part of a button that shows: the rest is scrolled out of sight. At large sizes the
    // whole screen scrolls, above the bar.
    const buttons = all('button').filter((n) => n.checkVisibility()).map((n) => {
      const r = n.getBoundingClientRect();
      const views = [n.closest('.scroll'), n.closest('main')].filter((v) => v && getComputedStyle(v).overflowY !== 'visible').map((v) => v.getBoundingClientRect());
      return [n.textContent.trim(), { left: r.left, right: r.right, top: Math.max(r.top, ...views.map((v) => v.top)), bottom: Math.min(r.bottom, ...views.map((v) => v.bottom)) }];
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
  for (const id of ['#card-step', '#help-now', '#start', '#frozen', '#tab-talk']) assert.ok(await reachable(page, id), `${id} is cut off`);
  await openScreen(page, 'tasks'); await fits(page, 'tasks');
  await openScreen(page, 'settings'); await fits(page, 'you');
  await openScreen(page, 'now'); await page.tap('#help-now'); await fits(page, 'help, signed out');
  assert.ok(await reachable(page, '#help-signin'), '#help-signin is cut off');
  await page.tap('#help-close');
  await page.tap('#tab-talk'); await fits(page, 'talking, typed');
  await page.fill('#voice-text', 'wash the car'); await page.locator('#voice-form button[type=submit]').tap();
  await page.waitForSelector('#voice-list li'); await fits(page, 'talking, list');
  assert.ok(await reachable(page, '#voice-start'), '#voice-start is cut off');
  await page.tap('#voice-close');
  await openScreen(page, 'now'); await startTimer(page); await fits(page, 'timer');
  for (const id of ['#focus-step', '#help-focus', '#step-done', '#done-for-now', '#task-done']) assert.ok(await reachable(page, id), `${id} is cut off`);
  return page;
});

test('Reading order is step, task, smaller, the numbers, help, then Start; every control has a name', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  const tree = await page.locator('#screen-now').ariaSnapshot();
  const order = ['Open the document and type the title.', 'Write the report', 'button "Make it smaller"', 'Timer', 'This week',
    'button "Help me with this"', 'button "Start 5-minute timer"'].map((part) => tree.indexOf(part));
  assert.ok(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), tree);
  const nameless = await page.$$eval('button', (nodes) => nodes.filter((n) => !n.textContent.trim() && !n.ariaLabel).map((n) => n.outerHTML));
  assert.deepEqual(nameless, []);
  return page;
});

test('Add stays above a simulated keyboard', async () => {
  const page = await phone({ init: fakeKeyboard });
  await page.tap('#add-first');
  await page.evaluate(() => window.openKeyboard());
  const box = await page.locator('#capture-save').boundingBox();
  assert.ok(box.y + box.height <= 844 - 380, `Add ends at ${box.y + box.height}`);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'capture-title');
  return page;
});

test('Reduced motion holds still; otherwise a sheet slides in 220 ms', async () => {
  for (const reducedMotion of ['reduce', 'no-preference']) {
    const page = await phone({ reducedMotion });
    await page.tap('#add-first');
    const style = await page.$eval('#sheet-capture', (n) => { const s = getComputedStyle(n); return [s.animationName, parseFloat(s.animationDuration)]; });
    if (reducedMotion === 'reduce') assert.equal(style[0], 'none');
    else assert.deepEqual(style, ['up', 0.22]);
    await page.context().close();
  }
});

test('Back closes a sheet, then a screen; on the timer it stops', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await openScreen(page, 'tasks');
  await page.tap('#add-task');
  await page.goBack();
  await page.waitForSelector('#sheet-capture', { state: 'hidden' });
  assert.equal(await page.isVisible('#screen-tasks'), true);
  await page.goBack();
  await page.waitForSelector('#screen-now:not([hidden])');
  await startTimer(page);
  await page.goBack();
  await page.waitForSelector('#screen-now:not([hidden])');
  await page.waitForTimeout(100);
  assert.ok((await stored(page, 'sessions'))[0].ended_at);
  return page;
});

test('Swiping a sheet down closes it', async () => {
  const page = await phone();
  await page.tap('#add-first');
  const box = await page.locator('#capture-heading').boundingBox();
  await page.mouse.move(box.x + 20, box.y + 10); await page.mouse.down();
  await page.mouse.move(box.x + 20, box.y + 160, { steps: 5 }); await page.mouse.up();
  assert.equal(await page.isVisible('#sheet-capture'), false);
  return page;
});

test('On the narrowest common iPhone, a task’s three buttons stay on one line', async () => {
  const page = await phone({ viewport: { width: 375, height: 667 } });
  for (const title of ['Clean my room', 'Email Sam']) {
    await openScreen(page, 'tasks');
    await page.tap('#add-task'); await page.fill('#capture-title', title); await page.tap('#capture-save');
  }
  await openScreen(page, 'tasks');
  const rows = await page.locator('#open-list .row-actions').evaluateAll((bars) => bars.map((bar) => new Set([...bar.children].map((button) => Math.round(button.getBoundingClientRect().top))).size));
  assert.deepEqual(rows, [1, 1]);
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
  await page.getByRole('button', { name: 'In a hurry? Skip' }).tap();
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
  await page.getByRole('button', { name: 'Delete: Do the dishes' }).tap();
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
    'It was a long week': 'Put what you need within reach.', 'Text the landlord': 'Open the message and type “Hi”.',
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
  let size = 0;
  for (const file of fs.readdirSync(path.join(ROOT, 'js'))) {
    assert.ok(list.includes(`'js/${file}'`), `${file} is missing from sw.js`);
    size += zlib.gzipSync(fs.readFileSync(path.join(ROOT, 'js', file))).length;
  }
  assert.ok(size < 80 * 1024);
  for (const [, file] of list.matchAll(/'((?:js|css|fonts|icons|public)\/[^']+)'/g)) assert.ok(fs.existsSync(path.join(ROOT, file)), `sw.js lists ${file}, which is gone`);
  console.log(`      JavaScript: ${(size / 1024).toFixed(1)} KB compressed`);
});

// ---------- The bottom bar ----------

test('The bar: Talk stands in the middle and opens talking from any tab; Close and Back return there', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  assert.equal(await page.getAttribute('#tab-talk', 'aria-label'), 'Talk: say your tasks');
  assert.equal(await page.locator('#say-task').count(), 0, 'Tasks has no button of its own for talking');
  const box = await page.locator('#tab-talk').boundingBox();
  assert.ok(Math.abs(box.x + box.width / 2 - 195) <= 2, `Talk is centred at ${box.x + box.width / 2}`);
  for (const [name, screen, label] of [['now', '#screen-now', 'Home'], ['tasks', '#screen-tasks', 'Tasks'], ['settings', '#screen-settings', 'You']]) {
    await openScreen(page, name);
    assert.equal(await text(page, '#tabs [aria-current]'), label);
    await page.tap('#tab-talk');
    assert.equal(await page.isVisible('#screen-voice'), true);
    assert.equal(await page.isVisible('#tabs'), false);
    await page.tap('#voice-close');
    assert.equal(await page.isVisible(screen), true, `Close returns to ${label}`);
    await page.tap('#tab-talk');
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

// ---------- Home: the numbers and the week ----------

const figuresIn = (page, box) => page.locator(`${box} > div:visible`).evaluateAll((all) => all.map((one) => `${one.querySelector('dt').textContent} ${one.querySelector('dd').textContent}`));
const figures = (page) => figuresIn(page, '#card-figures');

test('Home shows the timer length, which step this is, and how many are done today', async () => {
  const page = await phone();
  assert.equal(await page.isVisible('#card-figures'), false, 'no numbers before there is a task');
  await add(page, 'Clean my room'); await add(page, 'Do the dishes');
  assert.deepEqual(await figures(page), ['Timer 5 min', 'Step 1 of 5'], 'nothing done yet today, and no zero');
  await page.tap('#frozen');
  assert.equal((await figures(page))[0], 'Timer 2 min');
  for (let i = 0; i < 3; i++) await page.tap('#frozen');            // two smaller still, then back
  await openScreen(page, 'settings');
  await page.locator('.choices label', { hasText: '10 min' }).tap();
  await openScreen(page, 'now');
  assert.equal((await figures(page))[0], 'Timer 10 min');
  await startTimer(page); await page.tap('#step-done'); await page.tap('#done-for-now');
  assert.equal((await figures(page))[1], 'Step 2 of 5');
  await startTimer(page); await page.tap('#task-done'); await page.tap('#celebrate [data-close]');
  assert.equal(await text(page, '#card-title'), 'Do the dishes');
  assert.equal((await figures(page)).at(-1), 'Done today 1');
  return page;
});

test('Home’s week line starts empty, counts time, then finished tasks, with a small chart', async () => {
  const page = await phone({ clock: true });          // Monday 28 December
  assert.equal(await text(page, '#home-week'), 'Starts with your first task.');
  assert.equal(await page.isVisible('#home-chart'), false);
  await add(page, 'Write the report'); await add(page, 'Do the dishes'); await add(page, 'Call the dentist');
  await startTimer(page);
  await page.clock.fastForward(3 * MINUTE);
  await page.tap('#done-for-now');
  assert.equal(await text(page, '#home-week'), '3 min');
  assert.equal(await page.isVisible('#home-chart'), false, 'no chart until something is finished');
  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Mark done: Do the dishes' }).tap();
  await page.tap('#celebrate [data-close]');
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'Delete: Call the dentist' }).tap();     // deleting is not finishing
  await openScreen(page, 'now');
  assert.equal(await text(page, '#home-week'), '1 done · 3 min');
  assert.equal(await page.isVisible('#home-chart'), true);
  assert.match(await page.getAttribute('#home-chart', 'aria-label'), /^Tasks finished, .*Monday 1\.$/);
  await page.clock.runFor(11_000);
  await page.waitForTimeout(150);
  await page.clock.fastForward(24 * 60 * MINUTE);     // the next day
  await page.reload();
  assert.equal(await text(page, '#home-week'), '1 done · 3 min', 'the week still counts, without the deleted one');
  assert.ok(!(await figures(page)).some((figure) => figure.startsWith('Done today')), 'but nothing is done today');
  return page;
});

test('A short phone (640px) drops the numbers and the week, and keeps the step, help and Start in view', async () => {
  const page = await phone({ viewport: { width: 360, height: 640 } });
  await add(page, 'Write the introduction for the biology report');
  assert.equal(await page.isVisible('#card-figures'), false);
  assert.equal(await page.isVisible('.week'), false);
  for (const id of ['#card-step', '#frozen', '#help-now', '#start', '#tab-talk']) {
    assert.ok(await page.$eval(id, (n) => {
      const r = n.getBoundingClientRect();
      return r.bottom <= innerHeight && n.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    }), `${id} is cut off`);
  }
  return page;
});

// ---------- The celebration and the log ----------

const logged = (page) => page.locator('#log-list li').evaluateAll((all) => all.map((item) => [
  item.querySelector('.label').textContent, item.querySelector('.what').textContent,
  ...[...item.querySelectorAll('.figures > div')].map((one) => `${one.querySelector('dt').textContent} ${one.querySelector('dd').textContent}`)]));

test('The celebration shows the time, the steps and how many are done today; never a zero', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Clean my room'); await add(page, 'Do the dishes');
  await startTimer(page);
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-lead').textContent === 'Step 2 of 5');
  await page.clock.fastForward(3 * MINUTE);
  await page.tap('#task-done');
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
  await openScreen(page, 'settings');
  assert.ok((await logged(page))[0].includes('Steps 5'));
  return page;
});

test('You keeps a log of finished tasks: newest first, with the day, the time and the steps', async () => {
  const page = await phone({ clock: true });
  await openScreen(page, 'settings');
  assert.equal(await page.isVisible('#log'), false, 'no empty log');
  await openScreen(page, 'now');
  await add(page, 'Clean my room'); await add(page, 'Do the dishes');
  await startTimer(page);
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-lead').textContent === 'Step 2 of 5');
  await page.clock.fastForward(3 * MINUTE);
  await page.tap('#task-done'); await page.tap('#celebrate [data-close]');
  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Mark done: Do the dishes' }).tap();
  await page.tap('#celebrate [data-close]');
  await openScreen(page, 'settings');
  assert.equal(await page.textContent('#log h2'), 'Finished');
  assert.deepEqual(await logged(page), [['Today', 'Do the dishes'], ['Today', 'Clean my room', 'Time 3 min', 'Steps 1']]);
  await page.waitForTimeout(150);
  await page.clock.fastForward(24 * 60 * MINUTE);
  await page.reload();
  await openScreen(page, 'settings');
  assert.deepEqual((await logged(page)).map(([day]) => day), ['Yesterday', 'Yesterday']);
  await page.clock.fastForward(48 * 60 * MINUTE);
  await openScreen(page, 'now'); await openScreen(page, 'settings');
  for (const [day] of await logged(page)) assert.match(day, /^Mon,? 28 Dec$/);
  return page;
});

test('A deleted task is not logged as finished, and Undo takes a finished one out of the log', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Alpha'); await add(page, 'Beta');
  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Delete: Alpha' }).tap();
  await openScreen(page, 'settings');
  assert.equal(await page.isVisible('#log'), false, 'deleted is not finished');
  await page.clock.runFor(11_000);
  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Mark done: Beta' }).tap();
  await page.tap('#celebrate [data-close]');
  await openScreen(page, 'settings');
  assert.deepEqual(await logged(page), [['Today', 'Beta']]);
  await openScreen(page, 'tasks');
  await page.tap('#tasks-undo button');
  await openScreen(page, 'settings');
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
  assert.deepEqual(page.sent, [{ mode: 'help', title: 'Email Sam', step, history: [] }]);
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
  await page.getByRole('button', { name: 'Do this one: Plan the trip' }).tap();
  await page.tap('#help-now');
  await asked(page, 'Plan the trip');
  assert.deepEqual(page.sent[2].history, []);
  assert.deepEqual(await bubbles(page), ['ai: What is “Plan the trip” about?']);
  await page.tap('#help-close');
  await openScreen(page, 'settings'); await page.tap('#data summary');
  const [file] = await Promise.all([page.waitForEvent('download'), page.tap('#export')]);
  const exported = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
  assert.deepEqual(Object.values(exported.help_chats).map((chat) => chat.length).sort(), [1, 3]);
  return page;
});

test('Help: a chat goes once its task is deleted or finished and the Undo time is over; Undo keeps it', async () => {
  const page = await helping(helper, { clock: true });
  await asked(page);
  await page.tap('#help-close');
  await add(page, 'Call the dentist');
  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Do this one: Call the dentist' }).tap();
  await page.tap('#help-now'); await asked(page); await page.tap('#help-close');
  assert.equal(Object.keys(await chats(page)).length, 2);

  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Delete: Call the dentist' }).tap();
  await page.tap('#tasks-undo button');
  await openScreen(page, 'now');
  await page.tap('#help-now');
  assert.deepEqual(await bubbles(page), [`ai: ${QUESTION}`], 'taken back, with its chat');
  assert.equal(page.sent.length, 2);
  await page.tap('#help-close');

  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Delete: Call the dentist' }).tap();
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
  await page.tap('#card-undo button');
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
  await page.tap('#card-undo button');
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
  assert.equal(await text(page, '#focus-left'), '20 minutes left');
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
  await page.tap('#card-undo button');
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
  assert.match(await text(page, '#help-signed-out'), /^Sign in, and I can work through this with you\./);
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
  const talking = async () => { await page.tap('#tab-talk'); await listening(); };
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
  await page.tap('#tab-talk');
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
    await page.tap('#tab-talk');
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
    await page.locator('#voice-line', { hasText: 'Nothing new to add. Start when you’re ready.' }).waitFor();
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
  await page.tap('#tab-talk');
  await page.waitForTimeout(700);
  await page.tap('#voice-stop');
  await page.waitForSelector('#voice-list li');
  assert.deepEqual(await titles(page), ['Wash the car', 'Call mum']);
  return page;
});

test('Talking: switching away while the list is being written keeps it, without opening the microphone again', async () => {
  const held = gate();
  const page = await signedInPhone(async () => { await held.shut; return LIST; });
  await page.tap('#tab-talk');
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
  await page.tap('#tab-talk');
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
  assert.deepEqual(page.sent[1], { mode: 'help', title: 'Email Sam', step: await page.textContent('#card-step'),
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
  await page.tap('#tab-talk');
  await page.waitForFunction(() => !document.querySelector('#voice-stop').disabled);
  await page.clock.runFor(60_000);
  assert.equal(page.sent.length, 0);
  assert.equal(await micsOpen(page), 1);
  assert.equal(await page.isVisible('#voice-stop'), true);
  await page.clock.runFor(35_000);
  await until(() => page.sent.length === 1);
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
    await page.tap('#tab-talk');
    await until(() => page.sent.length === 1, 15_000);        // no button was pressed
    assert.ok(page.sentAt[0] - tapped >= 3000, `sent after ${page.sentAt[0] - tapped} ms, before the pause was over`);
    assert.match(page.sent[0].type, /^audio\//);
    assert.ok(page.sent[0].audio.length > 1000);
    await until(() => page.sent.length === 2, 20_000);
    await page.locator('#voice-line', { hasText: 'Nothing new to add' }).waitFor();
    assert.deepEqual(await titles(page), ['Clean my room', 'Email Sam']);
    assert.equal(await page.evaluate(() => window.mics.length), 2);
    assert.equal(await micsOpen(page), 0);
  });
});

test('Real sound: a short pause in the middle doesn’t cut you off', () => withSound(
  [ROOM, [1, 0.3], [0.8, 0], [1, 0.3], QUIET], () => LIST, async (page) => {
    const tapped = Date.now();
    await page.tap('#tab-talk');
    await until(() => page.sent.length === 1, 15_000);
    assert.ok(page.sentAt[0] - tapped >= 4600, `sent after ${page.sentAt[0] - tapped} ms, during the sentence`);
  }));

test('Real sound: a room with nobody talking is given up on after 10 seconds, and nothing is sent', () => withSound(
  [[20, 0.002]], () => LIST, async (page) => {
    const tapped = Date.now();
    await page.tap('#tab-talk');
    await page.locator('#voice-heading', { hasText: 'Ready when you are' }).waitFor({ timeout: 20_000 });
    assert.ok(Date.now() - tapped >= 9500);
    assert.equal(await text(page, '#voice-line'), 'I didn’t hear anything. Talk again, or type it.');
    await page.waitForTimeout(300);
    assert.equal(page.sent.length, 0);
    assert.equal(await micsOpen(page), 0);
  }));

test('Real sound: a microphone that only gives silence is left to the button', () => withSound(
  [[20, 0]], () => LIST, async (page) => {
    await page.tap('#tab-talk');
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
