// Browser versions of the acceptance tests in the brief, run in desktop Chromium
// pretending to be a phone. They catch regressions. They do NOT replace the real-phone
// checklist in docs/phone-checklist.md.   Run: npm install && npm test

const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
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
  const { clock = false, init, url = base, first = false, ...rest } = options;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', ...rest });
  const page = await context.newPage();
  page.problems = [];
  // People don't tap twice within a third of a second; neither does the test.
  const tap = page.tap.bind(page);
  page.tap = async (selector, options) => {
    if (/close|celebrate|next-|finish|step-done|task-done|keep-going|done-for-now|data-screen|add-|frozen|voice-/.test(selector)) await page.waitForTimeout(370);
    return tap(selector, options);
  };
  page.on('pageerror', (error) => page.problems.push(error.message));
  if (clock) await page.clock.install({ time: new Date('2026-12-28T07:40:00') });
  // Most tests are about someone who has seen the first-visit screens already.
  if (!first) await page.addInitScript(() => localStorage.setItem('momentum.introDone', 'true'));
  if (init) await page.addInitScript(init);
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

test('First visit: two screens, one real task, its first step, and then the timer', async () => {
  const page = await phone({ first: true });
  assert.equal(await text(page, '#intro-1 h1'), 'Big Task?');
  assert.equal(await page.isVisible('#tabs'), false);
  await page.tap('#intro-next-1'); await page.waitForTimeout(370);
  await page.tap('#intro-next-2');
  await page.tap('#intro-form button[type=submit]');
  assert.equal(await text(page, '#intro-form .need'), 'Type a few words first.');
  await page.getByRole('button', { name: 'Clean my room' }).tap();
  await page.tap('#intro-form button[type=submit]');
  assert.equal(await text(page, '#intro-task'), 'Clean my room');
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
  assert.equal(await text(page, '#card-title'), 'Clean my room');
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
  assert.equal(await text(page, '#card-empty h1'), 'What shall we get done?');
  await add(page, 'Write the biology report');
  await page.waitForTimeout(100);
  await page.reload();
  assert.equal(await text(page, '#card-title'), 'Write the biology report');
  assert.equal(await text(page, '#card-step'), 'Open the document and type the title.');
  assert.equal(await text(page, '#start'), 'Start 5-minute timer');
  return page;
});

test('Three tabs: Home, Tasks, Profile; no date and no procrastination words anywhere', async () => {
  const page = await phone();
  assert.deepEqual(await page.locator('#tabs button').allInnerTexts(), ['Home', 'Tasks', 'Profile']);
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
  for (const name of ['now', 'tasks', 'settings']) {
    await openScreen(page, name);
    const fonts = await page.$$eval('body, body *', (nodes) => [...new Set(nodes.filter((n) => n.checkVisibility?.() ?? true).map((n) => getComputedStyle(n).fontFamily))]);
    assert.deepEqual(fonts, ['"Schibsted Grotesk", system-ui, -apple-system, sans-serif'], name);
  }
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

for (const [name, viewport] of [['small iPhone', { width: 375, height: 667 }], ['390 by 844', { width: 390, height: 844 }], ['430 by 932', { width: 430, height: 932 }]]) {
  test(`The main action is under the thumb; targets are 48px with 8px gaps: ${name}`, async () => {
    const page = await phone({ viewport });
    const low = async (selector) => {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box.y >= viewport.height * 0.6, `${selector} starts at ${box.y}`);
    };
    const targets = async (where) => {
      const boxes = await page.$$eval('button, input[role=switch], .choices label, summary', (nodes) => nodes
        .filter((n) => n.checkVisibility() && (!document.querySelector('dialog[open]') || n.closest('dialog[open]')))
        .map((n) => {
          const r = (n.closest('label') ?? n).getBoundingClientRect();
          const view = n.closest('.scroll')?.getBoundingClientRect();
          return { id: n.id || n.innerText, l: r.left, t: Math.max(r.top, view?.top ?? 0), r: r.right, b: Math.min(r.bottom, view?.bottom ?? Infinity), full: r.height, tab: Boolean(n.closest('.tabs')) };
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
    };
    await low('#say-first'); await low('#add-first'); await targets('empty');
    await add(page, 'Write the report'); await add(page, 'Call the dentist');
    await low('#start'); await low('#frozen'); await targets('home');
    await openScreen(page, 'tasks'); await low('#add-task'); await targets('tasks');
    await openScreen(page, 'settings'); await targets('profile');
    await openScreen(page, 'now'); await startTimer(page);
    await low('#step-done'); await low('#done-for-now'); await targets('timer');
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

test('Say your tasks: Close and Back both leave, and the list is kept', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await openScreen(page, 'tasks');
  await page.tap('#say-task');
  await page.fill('#voice-text', 'water the plants');
  await page.tap('#voice-form button[type=submit]');
  await page.tap('#voice-close');
  assert.equal(await page.isVisible('#screen-tasks'), true);
  assert.equal(await page.locator('#open-list li').count(), 2);
  await page.tap('#say-task');
  await page.goBack();
  await page.waitForSelector('#screen-tasks:not([hidden])');
  return page;
});

// A signed-in phone whose server is made up, with a pretend microphone.
async function signedInPhone(reply, options = {}) {
  const page = await phone({ init: () => {
    localStorage.setItem('momentum.auth', JSON.stringify({ access_token: 't', refresh_token: 'r', expires_at: Date.now() + 3.6e6, user: { id: 'u', email: 'a@b.c' } }));
    const track = { stop() { window.micStopped = true; } };
    navigator.mediaDevices.getUserMedia = async () => ({ getTracks: () => [track] });
    window.MediaRecorder = class {
      constructor(stream) { this.stream = stream; this.state = 'inactive'; this.mimeType = 'audio/mp4'; }
      start() { this.state = 'recording'; }
      stop() { this.state = 'inactive'; this.ondataavailable({ data: new Blob(['sound'], { type: 'audio/mp4' }) }); this.onstop(); }
    };
    window.spoken = [];
    window.speechSynthesis.speak = (words) => window.spoken.push(words.text);
    window.speechSynthesis.cancel = () => {};
  }, ...options });
  page.sent = [];
  await page.context().route('https://*.supabase.co/**', async (route) => {
    if (!route.request().url().includes('/functions/v1/shrink')) return route.abort();
    const body = route.request().postDataJSON();
    page.sent.push(body);
    const answer = reply(body);
    return route.fulfill({ status: typeof answer === 'number' ? answer : 200, contentType: 'application/json', body: JSON.stringify(typeof answer === 'number' ? {} : answer) });
  });
  return page;
}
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

// ---------- Profile ----------

test('Profile shows the week: minutes, finished tasks and active days, never a zero', async () => {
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

test('The timer length in Profile is the one that starts', async () => {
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
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(249, 230, 213)');
  return page;
});

test('Each screen’s colour is shared with the phone’s own bars', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  const seen = [];
  for (const name of ['now', 'tasks', 'settings']) {
    await openScreen(page, name);
    seen.push(await page.getAttribute('meta[name=theme-color]', 'content'));
  }
  assert.deepEqual(seen, ['#F9E6D5', '#F6FBE2', '#F3DBD7']);
  return page;
});

test('iPhone: how to add to the home screen is in Profile, not in the way on Home', async () => {
  const page = await phone({ userAgent: IPHONE });
  assert.equal(await page.isVisible('#install'), false);
  await openScreen(page, 'settings');
  assert.match(await text(page, '#install'), /Add to Home Screen/);
  return page;
});

test('Android: the install button appears in Profile when the phone offers it', async () => {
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

test('Text at 200%: nothing overflows sideways or overlaps, and the main actions can be reached', async () => {
  const page = await phone({ viewport: { width: 390, height: 760 } });
  await add(page, 'Write the introduction for the biology report'); await add(page, 'Do the dishes');
  await page.evaluate(() => { document.documentElement.style.fontSize = '34px'; document.documentElement.classList.add('large-text'); });
  const check = async (where) => {
    const bad = await page.evaluate(() => {
      const root = document.querySelector('dialog[open]') ?? document.querySelector('main:not([hidden])');
      const out = [];
      for (const n of root.querySelectorAll('button, h1, h2, p, span')) {
        if (!n.checkVisibility()) continue;
        const r = n.getBoundingClientRect();
        if (r.right > innerWidth + 1 || r.left < -1 || (n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== 'inline' && !n.closest('.visually-hidden'))) out.push(n.id || n.textContent);
      }
      const buttons = [...root.querySelectorAll('button')].filter((n) => n.checkVisibility()).map((n) => [n.textContent.trim(), n.getBoundingClientRect()]);
      for (const [a, p] of buttons) for (const [b, q] of buttons) {
        if (a !== b && p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) out.push(`${a} overlaps ${b}`);
      }
      return out;
    });
    assert.deepEqual(bad, [], where);
  };
  const reachable = (selector) => page.$eval(selector, (n) => {
    n.scrollIntoView({ block: 'nearest' });
    const r = n.getBoundingClientRect();
    return n.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  });
  await check('home');
  for (const id of ['#card-step', '#start', '#frozen']) assert.ok(await reachable(id), `${id} is cut off`);
  await openScreen(page, 'tasks'); await check('tasks');
  await openScreen(page, 'settings'); await check('profile');
  await openScreen(page, 'now'); await startTimer(page); await check('timer');
  for (const id of ['#focus-step', '#step-done', '#done-for-now', '#task-done']) assert.ok(await reachable(id), `${id} is cut off`);
  return page;
});

test('Reading order is step, task, then Start; every control has a name', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  const tree = await page.locator('#screen-now').ariaSnapshot();
  const order = ['Open the document and type the title.', 'Write the report', 'button "Start 5-minute timer"', 'button "Make it smaller"'].map((part) => tree.indexOf(part));
  assert.ok(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), tree);
  const nameless = await page.$$eval('button', (nodes) => nodes.filter((n) => !n.textContent.trim() && !n.ariaLabel).map((n) => n.outerHTML));
  assert.deepEqual(nameless, []);
  return page;
});

test('Add stays above a simulated keyboard', async () => {
  const page = await phone({ init: () => {
    const fake = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, width: innerWidth });
    Object.defineProperty(window, 'visualViewport', { value: fake });
    window.openKeyboard = () => { fake.height = innerHeight - 380; fake.dispatchEvent(new Event('resize')); };
  } });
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

test('Profile shows the same version the offline copy was built from', async () => {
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
  await openScreen(page, 'settings'); await page.tap('#data summary');
  await page.tap('#over-open'); await page.tap('#over-no');
  assert.equal((await stored(page, 'tasks')).length, 1);
  await page.tap('#over-open');
  await Promise.all([page.waitForEvent('load'), page.tap('#over-yes')]);
  await page.waitForSelector('#screen-intro:not([hidden])');
  assert.equal((await stored(page, 'tasks')).length, 0);
  return page;
});

test('Delete removes everything from the phone, and an old Undo cannot bring it back', async () => {
  const page = await phone();
  await add(page, 'Write the report'); await add(page, 'Do the dishes');
  await openScreen(page, 'tasks');
  await page.getByRole('button', { name: 'Delete: Do the dishes' }).tap();
  await openScreen(page, 'settings'); await page.tap('#data summary'); await page.tap('#delete-open'); await page.tap('#delete-yes');
  await page.waitForSelector('#card-empty:not([hidden])');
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
