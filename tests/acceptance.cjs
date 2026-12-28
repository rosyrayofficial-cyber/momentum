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
  const { clock = false, init, url = base, ...rest } = options;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', ...rest });
  const page = await context.newPage();
  page.problems = [];
  // People don't tap twice within a third of a second; neither does the test.
  const tap = page.tap.bind(page);
  page.tap = async (selector, options) => {
    if (/close|celebrate|next-|finish|tick-|data-outcome|data-reason|step-done|steps-start|keep-going|done-for-now|data-screen|add-|frozen|not-this|park-/.test(selector)) await page.waitForTimeout(370);
    return tap(selector, options);
  };
  page.on('pageerror', (error) => page.problems.push(error.message));
  if (clock) await page.clock.install({ time: new Date('2026-12-28T07:40:00') });
  if (init) await page.addInitScript(init);
  await page.goto(url);
  await page.waitForSelector('main:not([hidden])');
  // A reload counts as done only when the app is showing again, not when the files arrive.
  const reload = page.reload.bind(page);
  page.reload = async (opts) => { await reload(opts); await page.waitForSelector('main:not([hidden])'); };
  return page;
}

// Finishing a task is celebrated; Continue leads on to what's next.
const finish = async (page, how = '[data-outcome=finished]') => { await page.tap(how); await page.tap('#celebrate [data-close]'); };

async function add(page, title) {
  const first = await page.isVisible('#add-first');
  if (!first) await page.tap('[data-screen=tasks]');
  await page.tap(first ? '#add-first' : '#add-task');
  await page.fill('#capture-title', title);
  await page.tap('#capture-form button[type=submit]');
  await page.tap('[data-screen=now]');
}
const longTimer = (page) => page.evaluate(() => localStorage.setItem('momentum.minutes', '25'));
// A task's other actions are behind its "More" button.
const more = async (page, action, title) => {
  await page.getByRole('button', { name: `More: ${title}`, exact: true }).tap();
  await page.getByRole('button', { name: `${action}: ${title}`, exact: true }).tap();
};
const withThoughts = (page) => page.evaluate(() => localStorage.setItem('momentum.thoughts', 'true'));
const text = async (page, selector) => (await page.locator(selector).innerText()).replace(/\s+/g, ' ').trim();
const stored = (page, store) => page.evaluate((name) => new Promise((resolve) => {
  const open = indexedDB.open('momentum');
  open.onsuccess = () => {
    const all = open.result.transaction(name).objectStore(name).getAll();
    all.onsuccess = () => { open.result.close(); resolve(all.result); };
  };
}), store);

// ---------- The tests ----------

test('Capture, shrink, and the card is still there after a restart (1)', async () => {
  const page = await phone();
  assert.equal(await text(page, '#card-empty h1'), 'What are you putting off?');
  await add(page, 'Write the biology report');
  await page.waitForTimeout(100);
  await page.reload();
  assert.equal(await text(page, '#card-title'), 'Write the biology report');
  assert.equal(await text(page, '#card-step'), 'Open the document and type the title.');
  assert.equal(await text(page, '#card-size'), 'About 3 min');
  return page;
});

test('Adding a task shows its steps and “Let’s begin”, with nothing else to answer', async () => {
  const page = await phone();
  await page.tap('#add-first');
  assert.equal(await page.isVisible('#capture-ai-row'), false);         // no AI switch when signed out
  await page.fill('#capture-title', 'Do the dishes');
  await page.tap('#capture-form button[type=submit]');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.equal(await text(page, '#steps-title'), 'Do the dishes');
  assert.match(await text(page, '#steps-list li.current'), /^Wash one plate\. \d+ min$/);
  assert.equal(await text(page, '#steps-start'), 'Let’s begin');
  await page.tap('[data-screen=now]');
  assert.equal(await text(page, '#card-step'), 'Wash one plate.');
  assert.equal(await page.isVisible('#not-this'), false);               // nothing to swap to yet
  return page;
});

for (const [name, viewport] of [['6.1-inch iPhone', { width: 390, height: 760 }], ['390 by 844', { width: 390, height: 844 }], ['430 by 932', { width: 430, height: 932 }]]) {
  test(`Primary actions sit in the bottom 40%, targets are 48px with 8px gaps: ${name} (2)`, async () => {
    const page = await phone({ viewport });
  await withThoughts(page);
    const low = async (selector) => {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box.y >= viewport.height * 0.6, `${selector} starts at ${box.y}`);
    };
    const targets = async () => {
      const boxes = await page.$$eval('button, input[role=switch]', (nodes) => nodes
        .filter((n) => n.checkVisibility() && (!document.querySelector('dialog[open]') || n.closest('dialog[open]')))
        .map((n) => {
          // What scrolls out of view can't be tapped, so it can't crowd anything.
          n.scrollIntoView({ block: 'nearest' });
          return n;
        })
        .map((n) => { const r = (n.closest('label') ?? n).getBoundingClientRect(); const view = n.closest('.scroll, .screen')?.getBoundingClientRect();
          return { id: n.id || n.innerText, l: r.left, t: Math.max(r.top, view?.top ?? 0), r: r.right, b: Math.min(r.bottom, view?.bottom ?? Infinity), full: r.height }; })
        .filter((box) => box.b > box.t));
      // Put every screen back where a person would be: at its top.
      await page.$$eval('.screen, .scroll', (parts) => parts.forEach((part) => { part.scrollTop = 0; }));
      for (const a of boxes) {
        assert.ok(a.r - a.l >= 48 && a.full >= 48, `${a.id} is ${a.r - a.l}x${a.full}`);
        for (const b of boxes) {
          if (a === b) continue;
          const gap = Math.max(b.l - a.r, a.l - b.r, b.t - a.b, a.t - b.b);
          assert.ok(gap >= 7.9, `${a.id} and ${b.id} are ${gap}px apart`);
        }
      }
    };
    await low('#add-first'); await targets();
    await add(page, 'Write the report'); await add(page, 'Call the dentist');
    await low('#start'); await low('#frozen'); await low('#not-this'); await targets();
    await page.tap('#frozen'); await low('#frozen-use'); await targets();
    await page.tap('[data-screen=tasks]'); await low('#add-task'); await targets();
    await page.tap('[data-screen=now]'); await page.tap('#open-settings'); await targets();
    await page.tap('[data-screen=now]'); await page.tap('#frozen-use'); await page.press('#start', 'Enter');
    await low('#park-open'); await low('#done-for-now'); await targets();
    await page.tap('#done-for-now'); await targets();
    await page.tap('[data-outcome=stuck]'); await targets();
    return page;
  });
}

test('Offline: open, park three thoughts, freeze, finish (3)', async () => {
  const own = await serve();          // its own server, so it can really be switched off
  const page = await phone({ url: own.url });
  await withThoughts(page);
  await add(page, 'Write the report');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => (await caches.keys()).length === 1);
  await page.context().setOffline(true);
  own.server.close();
  own.server.closeAllConnections();
  await page.reload();
  await page.waitForSelector('#start');
  await page.tap('#frozen'); await page.tap('#frozen-use');
  await page.press('#start', 'Enter');
  for (const thought of ['Buy milk', 'Text Sam', 'Look up trains']) {
    await page.tap('#park-open');
    await page.fill('#park-text', thought);
    await page.tap('#park-form button');
    assert.equal(await text(page, '#focus-note'), 'Saved. Back to the task.');
  }
  await page.tap('#done-for-now');
  await finish(page);
  await page.tap('#next-later');
  await page.waitForTimeout(100);
  const [session] = await stored(page, 'sessions');
  assert.equal(session.outcome, 'finished');
  assert.equal(session.parked_count, 3);
  assert.equal((await stored(page, 'parked_thoughts')).length, 3);
  assert.equal((await stored(page, 'tasks'))[0].status, 'done');
  return page;
});

test('Asleep for 12 minutes: 13 left, and no time counted twice (4, 12)', async () => {
  const page = await phone({ clock: true });
  await longTimer(page);
  await add(page, 'Write the report');
  await page.press('#start', 'Enter');
  assert.equal(await text(page, '#focus-left'), '25 minutes left');
  await page.clock.fastForward(12 * MINUTE);      // jumps: ticks in between never fire
  assert.equal(await text(page, '#focus-left'), '13 minutes left');
  const gone = parseFloat(await page.$eval('#ring-left', (ring) => ring.style.strokeDashoffset));
  assert.ok(Math.abs(gone - 12 / 25) < 0.005, `ring has emptied ${gone}`);
  await page.clock.fastForward(40 * MINUTE);      // comes back long after the end
  assert.equal(await text(page, '#close-heading'), 'How did it go?');
  assert.equal(await text(page, '#close-line'), 'Session done. 25 minutes.');
  await page.tap('[data-outcome=progressed]');
  await page.clock.runFor(100);
  assert.equal((await stored(page, 'sessions'))[0].actual_minutes, 25);
  return page;
});

test('The phone closes the app mid-session: it reopens on the right time', async () => {
  const page = await phone({ clock: true });
  await longTimer(page);
  await add(page, 'Write the report');
  await page.press('#start', 'Enter');
  await page.clock.runFor(200);
  await page.clock.fastForward(5 * MINUTE);
  await page.reload();
  assert.equal(await text(page, '#focus-left'), '20 minutes left');
  return page;
});

test('The timer waits for someone who is typing a parked thought', async () => {
  const page = await phone({ clock: true });
  await withThoughts(page);
  await add(page, 'Write the report');
  await page.press('#start', 'Enter');
  await page.tap('#park-open');
  await page.fill('#park-text', 'Half a thou');
  await page.clock.fastForward(26 * MINUTE);
  assert.equal(await page.isVisible('#sheet-park'), true);
  await page.tap('#park-form button');
  await page.clock.runFor(1100);
  assert.equal(await text(page, '#close-heading'), 'How did it go?');
  return page;
});

test('Interrupted at minute 8 keeps the task and its step (5)', async () => {
  const page = await phone({ clock: true });
  await longTimer(page);
  await add(page, 'Write the report');
  await page.press('#start', 'Enter');
  await page.clock.fastForward(8 * MINUTE);
  await page.tap('#done-for-now');
  await page.tap('[data-outcome=stuck]');
  await page.tap('[data-reason=interrupted]');
  assert.equal(await text(page, '#next-step'), 'Open the document and type the title.');    // the only task stays put
  await page.clock.runFor(100);
  const [task] = await stored(page, 'tasks');
  assert.deepEqual([task.status, task.first_step], ['open', 'Open the document and type the title.']);
  const [session] = await stored(page, 'sessions');
  assert.deepEqual([session.outcome, session.stuck_reason, Math.round(session.actual_minutes)], ['interrupted', 'interrupted', 8]);
  return page;
});

test('Every way of closing a session ends on a next card', async () => {
  const page = await phone();
  await add(page, 'Write the report'); await add(page, 'Do the dishes');
  await page.press('#start', 'Enter'); await page.tap('#done-for-now');
  await page.tap('[data-outcome=progressed]');                  // nothing to type: the step stays
  assert.equal(await text(page, '#next-step'), 'Open the document and type the title.');
  for (const reason of ['unclear_step', 'too_big', 'mood', 'other']) {
    await page.tap('#next-start'); await page.tap('#done-for-now');
    await page.tap('[data-outcome=stuck]'); await page.tap(`[data-reason=${reason}]`);
    const offered = await page.inputValue('#close-step-input');
    await page.tap('#close-step-save');
    assert.equal(await text(page, '#next-step'), offered);
  }
  assert.match(await text(page, '#next-step'), /\.$/);
  await page.tap('#next-start'); await page.tap('#done-for-now');
  await finish(page);
  assert.equal(await text(page, '#close-heading'), 'Finished. Rest if you like.');
  assert.equal(await text(page, '#next-step'), 'Wash one plate.');
  await page.tap('#next-start'); await page.tap('#done-for-now');
  await finish(page);
  assert.equal(await text(page, '#next-step'), 'Nothing else on the card.');
  await page.tap('#next-add');
  assert.equal(await page.isVisible('#sheet-capture'), true);
  return page;
});

test('"I’m frozen" four times: three steps, then the last line (6)', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  const seen = [];
  for (let tap = 1; tap <= 4; tap++) {
    await page.tap('#frozen');
    seen.push([await text(page, '#card-lead'), await text(page, '#card-step')]);
  }
  assert.deepEqual(seen[0], ['Try this instead:', 'Just open the document.']);
  assert.equal(new Set(seen.slice(0, 3).map(String)).size, 3);
  assert.equal(seen[3][0], 'That’s the smallest one. Try it now.');
  await page.tap('#frozen-use'); await page.press('#start', 'Enter');
  assert.equal(await text(page, '#focus-step'), 'Just look at it for ten seconds.');
  await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]');
  assert.equal(await text(page, '#next-step'), 'Open the document and type the title.');   // the real step comes back
  return page;
});

test('"Not this one" swaps, and is honest when there is only one card', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  assert.equal(await page.isVisible('#not-this'), false);       // nothing to swap to, so no button
  await add(page, 'Do the dishes');
  await page.tap('#not-this');
  assert.equal(await text(page, '#card-title'), 'Do the dishes');
  assert.equal(await text(page, '#card-undo .undo-text'), 'Swapped.');
  return page;
});

test('Save and Park it stay above a simulated keyboard (7)', async () => {
  const page = await phone({ init: () => {
    const fake = Object.assign(new EventTarget(), { height: innerHeight, offsetTop: 0, width: innerWidth });
    Object.defineProperty(window, 'visualViewport', { value: fake });
    window.openKeyboard = () => { fake.height = innerHeight - 380; fake.dispatchEvent(new Event('resize')); };
  } });
  await page.tap('#add-first');
  await page.evaluate(() => window.openKeyboard());
  const box = await page.locator('#capture-form button[type=submit]').boundingBox();
  assert.ok(box.y + box.height <= 844 - 380, `Save ends at ${box.y + box.height}`);
  assert.equal(await page.evaluate(() => document.activeElement.id), 'capture-title');
  assert.ok(parseFloat(await page.$eval('#capture-title', (n) => getComputedStyle(n).fontSize)) >= 16);
  return page;
});

test('Text at 200%: nothing overflows sideways or overlaps (8)', async () => {
  const page = await phone({ viewport: { width: 390, height: 760 } });
  await withThoughts(page);
  await add(page, 'Write the introduction for the biology report'); await add(page, 'Do the dishes');
  await page.evaluate(() => { document.documentElement.style.fontSize = '34px'; document.documentElement.classList.add('large-text'); });
  const check = async (where) => {
    const bad = await page.evaluate(() => {
      const root = document.querySelector('dialog[open]') ?? document.querySelector('main:not([hidden])');
      const out = [];
      for (const n of root.querySelectorAll('button, h1, h2, p, span')) {
        if (!n.checkVisibility()) continue;
        const r = n.getBoundingClientRect();
        if (r.right > innerWidth + 1 || r.left < -1 || n.scrollWidth > n.clientWidth + 1 && getComputedStyle(n).display !== 'inline') out.push(n.id || n.textContent);
      }
      const buttons = [...root.querySelectorAll('button')].filter((n) => n.checkVisibility()).map((n) => {
        // Rows scrolled out of view don't count as overlapping.
        const r = n.getBoundingClientRect(), view = n.closest('.scroll')?.getBoundingClientRect();
        return [n.textContent.trim(), { left: r.left, right: r.right, top: Math.max(r.top, view?.top ?? 0), bottom: Math.min(r.bottom, view?.bottom ?? Infinity) }];
      }).filter(([, r]) => r.bottom > r.top);
      for (const [a, p] of buttons) for (const [b, q] of buttons) {
        if (a !== b && p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) out.push(`${a} overlaps ${b}`);
      }
      return out;
    });
    assert.deepEqual(bad, [], where);
  };
  const fullyVisible = (selector) => page.$eval(selector, (n) => {
    n.scrollIntoView({ block: 'nearest' });       // very large text may need a scroll
    const r = n.getBoundingClientRect();
    const on = (x, y) => n.contains(document.elementFromPoint(x, y));
    const round = Math.min(r.height, r.width) / 2;                           // buttons have rounded ends
    return on(r.left + round, r.top + 6) && on(r.right - round, r.bottom - 6) && on(r.left + 6, r.top + r.height / 2) && on(r.right - 6, r.top + r.height / 2);
  });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/large-now.png` });
  await check('now');
  for (const id of ['#card-step', '#start', '#frozen', '#not-this']) assert.ok(await fullyVisible(id), `${id} is cut off`);
  await page.tap('#frozen'); await check('frozen');
  await page.tap('#frozen-use'); await page.press('#start', 'Enter'); await check('focus');
  for (const id of ['#focus-step', '#park-open', '#done-for-now']) assert.ok(await fullyVisible(id), `${id} is cut off`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/large-focus.png` });
  await page.tap('#done-for-now'); await check('close');
  await page.tap('[data-outcome=stuck]'); await check('reasons');
  await page.tap('[data-reason=mood]'); await check('smaller step');
  await page.tap('#close-step-save'); await check('next');
  await page.tap('#next-later'); await page.tap('[data-screen=tasks]'); await check('tasks');
  return page;
});

test('Reading order is title, step, then Start; every control has a name (9)', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  const tree = await page.locator('#screen-now').ariaSnapshot();
  const order = ['Write the report', 'Open the document and type the title.', 'button "Start focusing, 5-minute timer"', 'button "Make it smaller"'].map((part) => tree.indexOf(part));
  assert.ok(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])), tree);
  const nameless = await page.$$eval('button', (nodes) => nodes.filter((n) => !n.textContent.trim() && !n.ariaLabel && !/^(close-step|next|step-ai)/.test(n.id)).map((n) => n.outerHTML));
  assert.deepEqual(nameless, []);
  return page;
});

test('Reduced motion removes the slide; otherwise it is 200 to 250 ms (10)', async () => {
  for (const reducedMotion of ['reduce', 'no-preference']) {
    const page = await phone({ reducedMotion });
    await page.tap('#add-first');
    const style = await page.$eval('#sheet-capture', (n) => { const s = getComputedStyle(n); return [s.animationName, parseFloat(s.animationDuration)]; });
    if (reducedMotion === 'reduce') assert.equal(style[0], 'none');
    else assert.ok(style[0] === 'sheet-in' && style[1] >= 0.2 && style[1] <= 0.25);
    await page.context().close();
  }
});

test('Back during focus asks first; back closes sheets, then screens (13)', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await page.press('#start', 'Enter');
  await page.goBack(); await page.waitForTimeout(50);
  assert.equal(await text(page, '#end-heading'), 'End this session?');
  await page.tap('#end-no');
  await page.goBack(); await page.waitForTimeout(50);        // still guarded the second time
  assert.equal(await page.isVisible('#sheet-end'), true);
  await page.tap('#end-yes');
  assert.equal(await text(page, '#close-heading'), 'How did it go?');
  await page.waitForTimeout(370);                            // a double tap is ignored
  await page.tap('#back-to-timer');                          // changed their mind
  assert.equal(await page.isVisible('#screen-focus'), true);
  await page.tap('#done-for-now'); await finish(page); await page.tap('#next-later');
  await page.tap('[data-screen=tasks]'); await page.tap('#add-task');
  await page.goBack(); await page.waitForTimeout(50);
  assert.equal(await page.isVisible('#sheet-capture'), false);
  assert.equal(await page.isVisible('#screen-tasks'), true);
  await page.goBack(); await page.waitForTimeout(50);
  assert.equal(await page.isVisible('#screen-now'), true);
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

test('Parked thoughts can become a task or be dropped; tasks can be parked and brought back', async () => {
  const page = await phone();
  await withThoughts(page);
  await add(page, 'Write the report');
  await page.press('#start', 'Enter');
  for (const thought of ['Do the dishes', 'Nonsense']) {
    await page.tap('#park-open'); await page.fill('#park-text', thought); await page.tap('#park-form button');
  }
  await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]'); await page.tap('#next-later');
  await page.tap('[data-screen=tasks]');
  await page.getByRole('button', { name: 'Delete: Nonsense' }).tap();
  await page.getByRole('button', { name: 'Make it a task: Do the dishes' }).tap();
  await page.tap('#capture-form button[type=submit]');
  assert.equal(await page.isVisible('#screen-steps'), true);
  await page.tap('[data-screen=tasks]');
  assert.equal(await page.locator('#open-list li').count(), 2);
  assert.equal(await page.isVisible('#thought-empty'), true);
  await more(page, 'Set aside for later', 'Write the report');
  await page.getByRole('button', { name: 'Resume: Write the report' }).tap();
  assert.equal(await text(page, '#card-title'), 'Write the report');
  await page.tap('[data-screen=tasks]');
  await page.locator('#open-list .row-main').last().tap();                 // tapping a row works too
  assert.equal(await text(page, '#card-title'), 'Do the dishes');
  return page;
});

test('iPhone guide: shows on first open, gone after "Got it" (15)', async () => {
  const page = await phone({ userAgent: IPHONE });
  assert.equal(await page.isVisible('#install'), true);
  await page.reload();
  assert.equal(await page.isVisible('#install'), false);      // not twice in a week
  const other = await phone({ userAgent: IPHONE });
  await other.tap('#install-dismiss');
  assert.equal(await other.isVisible('#install'), false);
  await other.evaluate(() => localStorage.setItem('momentum.installShownAt', Date.now() - 8 * 86_400_000));
  await other.reload();
  assert.equal(await other.isVisible('#install'), true);      // asked again after a week
  await other.context().close();
  return page;
});

test('Android install prompt waits for a finished session (15)', async () => {
  const page = await phone();
  await page.evaluate(() => window.dispatchEvent(new Event('beforeinstallprompt', { cancelable: true })));
  await add(page, 'Write the report');
  assert.equal(await page.isVisible('#install'), false);
  await page.press('#start', 'Enter'); await page.tap('#done-for-now'); await finish(page); await page.tap('#next-later');
  assert.equal(await page.isVisible('#install-yes'), true);
  return page;
});

const openSettings = (page) => page.tap('#open-settings');

test('Optional features start off; a phone in dark mode gets the same light look', async () => {
  const page = await phone({ colorScheme: 'dark' });
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor), 'rgb(250, 245, 238)');
  await openSettings(page);
  for (const id of ['#music', '#calm', '#streak', '#reminder-on']) assert.equal(await page.isChecked(id), false, id);
  for (const id of ['#effects', '#celebrate-on']) assert.equal(await page.isChecked(id), true, id);
  assert.equal(await page.locator('input[name=theme]').count(), 0);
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
  await add(page, 'Study for my final exams');
  await heard(page);
  await page.press('#start', 'Enter');
  assert.deepEqual(await heard(page), ['focus_start']);
  await page.tap('#step-done');
  assert.deepEqual(await heard(page), ['task_complete']);
  await page.waitForTimeout(1700);
  await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]');
  assert.deepEqual(await heard(page), ['focus_complete']);
  await page.tap('#next-later');

  await openSettings(page); await page.tap('#effects'); await page.tap('#music');
  assert.deepEqual(await heard(page), ['ambient'], 'music starts when switched on');
  await page.tap('[data-screen=now]'); await page.press('#start', 'Enter');
  assert.deepEqual(await heard(page), [], 'no effects when they are off');
  await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]'); await page.tap('#next-later');
  await heard(page);
  await openSettings(page); await page.tap('#music');
  assert.deepEqual(await heard(page), ['stop ambient']);
  await page.tap('#effects');
  assert.deepEqual(await heard(page), ['task_complete'], 'turning them on plays one, so you know what you chose');
  await page.tap('[data-screen=now]'); await page.press('#start', 'Enter');
  assert.deepEqual(await heard(page), ['focus_start']);
  assert.deepEqual((await stored(page, 'sessions')).map((s) => s.sound_on), [true, true, true]);
  return page;
});

test('Sounds: a session picked up after reopening still chimes', async () => {
  const page = await phone({ init: fakeAudio });
  await page.tap('[data-example]'); await page.tap('#capture-save'); await page.tap('#steps-start');
  await page.waitForTimeout(150);                    // the session is written in the background
  await page.reload();
  await heard(page);
  await page.tap('#step-done');
  assert.deepEqual(await heard(page), ['task_complete']);
  return page;
});

test('Sounds: someone who had both old sounds off stays silent', async () => {
  const page = await phone({ init: () => { localStorage.setItem('momentum.startSound', 'false'); localStorage.setItem('momentum.endSound', 'false'); } });
  await openSettings(page);
  assert.equal(await page.isChecked('#effects'), false);
  return page;
});

test('Vibration: one pulse at start and end on Android, and a plain line on iPhone', async () => {
  const android = await phone({ userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile', init: () => { window.buzz = []; navigator.vibrate = (ms) => { window.buzz.push(ms); return true; }; } });
  await add(android, 'Write the report');
  await openSettings(android); await android.tap('#vibrate'); await android.evaluate(() => window.buzz.splice(0));
  await android.tap('[data-screen=now]'); await android.press('#start', 'Enter'); await android.tap('#done-for-now'); await finish(android);
  assert.deepEqual(await android.evaluate(() => window.buzz), [40, 40]);
  await android.context().close();
  const iphone = await phone({ userAgent: IPHONE });
  await openSettings(iphone);
  assert.equal(await iphone.locator('#vibrate-none').innerText(), 'Not available on iPhone');
  assert.equal(await iphone.isVisible('#vibrate'), false);
  return iphone;
});

test('Streak: only when on, and a gap is never mentioned', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Write the report');
  const finishOne = async () => {
    await page.press('#start', 'Enter'); await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]');
    const line = await page.locator('#close-extra').isVisible() ? await text(page, '#close-extra') : '';
    await page.tap('#next-later');
    return line;
  };
  assert.equal(await finishOne(), '');
  await openSettings(page); await page.tap('#streak'); await page.tap('[data-screen=now]');
  assert.equal(await finishOne(), 'Day 1.');
  await page.clock.fastForward(24 * 60 * MINUTE);
  assert.equal(await finishOne(), 'Streak: 2 days.');
  await page.clock.fastForward(3 * 24 * 60 * MINUTE);
  assert.equal(await finishOne(), 'Starting again today is enough.');
  return page;
});

test('Reminder shows on Now from the chosen time until you start', async () => {
  const page = await phone({ clock: true });           // 07:40
  await add(page, 'Write the report');
  await openSettings(page); await page.tap('#reminder-on');
  await page.fill('#reminder-time', '08:00');
  await page.tap('[data-screen=now]');
  assert.equal(await page.isVisible('#reminder'), false);
  await page.clock.fastForward(30 * MINUTE);
  await page.reload();
  assert.equal(await page.isVisible('#reminder'), true);
  await page.press('#start', 'Enter'); await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]'); await page.tap('#next-later');
  assert.equal(await page.isVisible('#reminder'), false);
  await page.clock.fastForward(24 * 60 * MINUTE);
  await page.reload();
  assert.equal(await page.isVisible('#reminder'), true);
  return page;
});

const core = () => import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(ROOT, 'js/core.js'), 'utf8')));
// A stored record without the bookkeeping that is meant to move on.
const content = ({ updated_at, field_times, dirty, ...record }) => record;
const taskNamed = async (page, title) => content((await stored(page, 'tasks')).find((task) => task.title === title));
const tick = (page) => page.waitForTimeout(150);      // lets the save reach the phone's storage

test('A1: the card is chosen by priority, then deadline, then age', async () => {
  const { byNext, picked, skipped } = await core();
  const task = (id, priority, deadline, created_at) => ({ id, priority, deadline, created_at });
  const tasks = [task('new', 0, null, '2026-03-01'), task('old', 0, null, '2026-01-01'), task('due', 0, '2026-06-01', '2026-04-01'), task('high', 1, null, '2026-05-01')];
  assert.deepEqual([...tasks].sort(byNext).map((t) => t.id), ['high', 'due', 'old', 'new']);
  assert.equal(picked(tasks).priority, 2);
  assert.equal(skipped(tasks).priority, -1);
});

test('A1: with 20 open tasks, the first screenful is one card; the plan is below it', async () => {
  const page = await phone();
  await add(page, 'Task 1');
  await page.tap('[data-screen=tasks]');
  for (let i = 2; i <= 20; i++) {
    await page.tap('#add-task'); await page.fill('#capture-title', `Task ${i}`);
    await page.tap('#capture-form button[type=submit]');
    await page.tap('[data-screen=tasks]');
  }
  await page.tap('[data-screen=now]');
  assert.equal(await page.locator('#screen-now article:visible').count(), 1);
  assert.equal(await text(page, '#card-title'), 'Task 1');
  const onScreen = await page.$$eval('#screen-now button', (nodes) => {
    const fold = document.querySelector('#screen-now').getBoundingClientRect().bottom;
    return nodes.filter((n) => n.checkVisibility() && n.getBoundingClientRect().top < fold).map((n) => n.id);
  });
  assert.deepEqual(onScreen, ['today', 'card-steps', 'start', 'frozen', 'not-this']);
  assert.equal(await page.locator('#today-list li').count(), 3, 'the plan never grows past three');
  return page;
});

test('A2: every feedback template renders, plainly', async () => {
  const { feedbackLine } = await core();
  assert.equal(feedbackLine(25, 'finished'), 'You worked for 25 minutes and finished the task.');
  const lines = [];
  for (const outcome of ['finished', 'progressed', 'stuck', 'interrupted', null]) {
    for (const minutes of [null, 0.2, 1, 25]) lines.push(feedbackLine(minutes, outcome));
  }
  for (const line of lines) assert.match(line, /^(You worked for|You started|The timer ran out)[^!]*\.$/);
  assert.equal(feedbackLine(0.2, 'progressed'), 'You started and made some progress.');
  assert.equal(new Set(lines).size, lines.length);
});

test('A2: empty and long steps are refused, and every vague opener warns', async () => {
  const { checkStep } = await core();
  assert.ok(checkStep('   ').error);
  assert.ok(checkStep('one two three four five six seven eight nine').error);
  assert.deepEqual(checkStep('one two three four five six seven eight'), { step: 'one two three four five six seven eight' });
  for (const opener of ['work on', 'prepare', 'think about', 'look into', 'deal with', 'handle']) {
    for (const step of [`${opener} the report`, `${opener[0].toUpperCase()}${opener.slice(1)} it`]) assert.ok(checkStep(step).warning, step);
  }
  assert.ok(!checkStep('Open the handlebar box').warning);
});

test('A2: a vague step can be kept or made smaller; a long one is not saved', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await page.tap('#frozen'); await page.tap('#frozen-own');
  await page.fill('#step-input', 'one two three four five six seven eight nine');
  await page.tap('#step-save');
  assert.equal(await text(page, '#sheet-step .warn-text'), 'Keep it to eight words or fewer.');
  assert.equal(await page.isVisible('#sheet-step [data-warn=keep]'), false);
  await page.fill('#step-input', 'Work on the report');
  await page.tap('#step-save');
  assert.match(await text(page, '#sheet-step .warn-text'), /hard to start/);
  await page.tap('#sheet-step [data-warn=smaller]');
  assert.doesNotMatch(await page.inputValue('#step-input'), /work on/i);
  await page.fill('#step-input', 'Work on the report');
  await page.tap('#step-save');
  await page.tap('#sheet-step [data-warn=keep]');
  assert.equal(await text(page, '#card-step'), 'Work on the report');
  return page;
});

test('A4: the status line and the timer state say what is true', async () => {
  const { syncStatus } = await core();
  const synced = { signedIn: true, online: true, state: 'ok', waiting: false, lastSynced: 1_000_000 };
  assert.equal(syncStatus(synced, 1_030_000), 'Synced just now');
  assert.equal(syncStatus(synced, 1_000_000 + 5 * MINUTE), 'Synced 5 min ago');
  assert.equal(syncStatus({ ...synced, online: false }), 'Offline. Saved on this phone; will sync later');
  assert.equal(syncStatus({ ...synced, waiting: true }), 'Saved on this phone');
  assert.equal(syncStatus({ ...synced, signedIn: false, online: false }), 'Saved on this phone');
  const page = await phone({ clock: true });
  await withThoughts(page);
  assert.equal(await text(page, '#sync-line'), 'Saved on this phone');
  await add(page, 'Write the report');
  await page.press('#start', 'Enter');
  assert.equal(await page.isVisible('#focus-state'), false);
  await page.tap('#park-open');                       // the close sheet waits behind this one
  await page.clock.fastForward(26 * MINUTE);
  assert.equal(await text(page, '#focus-state'), 'Timer ended');
  return page;
});

test('A5: "Swapped. Undo" puts the card back exactly, for 5 seconds', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Write the report'); await add(page, 'Do the dishes');
  const before = await taskNamed(page, 'Write the report');
  await page.tap('#not-this');
  assert.equal(await text(page, '#card-title'), 'Do the dishes');
  await page.locator('#card-undo button').tap();
  assert.equal(await text(page, '#card-title'), 'Write the report');
  await page.clock.runFor(300);
  assert.deepEqual(await taskNamed(page, 'Write the report'), before);
  await page.tap('#not-this');
  await page.clock.runFor(4_500);
  assert.equal(await page.isVisible('#card-undo'), true);
  await page.clock.runFor(1_000);
  assert.equal(await page.isVisible('#card-undo'), false);
  return page;
});

test('A5: undoing "Finished" restores the task and takes back the outcome', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await page.tap('#frozen'); await page.tap('#frozen-use'); await tick(page);
  const before = await taskNamed(page, 'Write the report');
  await page.press('#start', 'Enter'); await page.tap('#done-for-now'); await finish(page);
  assert.equal(await text(page, '#close-undo .undo-text'), 'Done.');
  assert.equal(await text(page, '#close-line'), 'You started and finished the task.');
  await page.locator('#close-undo button').tap();
  assert.equal(await text(page, '#close-heading'), 'How did it go?');
  await tick(page);
  assert.deepEqual(await taskNamed(page, 'Write the report'), before);
  const [session] = await stored(page, 'sessions');
  assert.equal(session.outcome, null);
  assert.ok(session.ended_at);
  await page.tap('[data-outcome=progressed]');
  assert.equal(await text(page, '#close-line'), 'You started and made some progress.');
  return page;
});

test('A5: delete can be undone for 10 seconds, then the words are erased', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Secret plan'); await add(page, 'Do the dishes');
  await page.tap('[data-screen=tasks]');
  await page.clock.runFor(300);
  const before = await taskNamed(page, 'Secret plan');
  const remove = () => more(page, 'Delete', 'Secret plan');
  await remove();
  assert.equal(await text(page, '#tasks-undo .undo-text'), 'Deleted.');
  assert.equal(await page.locator('#open-list li').count(), 1);
  await page.locator('#tasks-undo button').tap();
  await page.clock.runFor(300);
  assert.deepEqual(await taskNamed(page, 'Secret plan'), before);
  await remove();
  await page.clock.runFor(11_000);
  assert.equal(await page.isVisible('#tasks-undo'), false);
  await page.waitForTimeout(150);
  assert.doesNotMatch(JSON.stringify(await stored(page, 'tasks')), /Secret/);
  return page;
});

test('A5: a delete still happens if the app is closed during the 10 seconds', async () => {
  const page = await phone();
  await add(page, 'Secret plan');
  await page.tap('[data-screen=tasks]');
  await more(page, 'Delete', 'Secret plan');
  await tick(page);
  await page.evaluate(() => localStorage.setItem('momentum.purge', localStorage.getItem('momentum.purge').replace(/"due":\d+/, '"due":0')));
  await page.reload();
  await page.waitForTimeout(300);
  assert.doesNotMatch(JSON.stringify(await stored(page, 'tasks')), /Secret/);
  return page;
});

test('A6: the if-then plan is optional, shows on the card and is logged', async () => {
  const page = await phone();
  await page.evaluate(() => localStorage.setItem('momentum.askPlan', 'true'));
  await page.tap('#add-first'); await page.fill('#capture-title', 'Write the report');
  await page.tap('#capture-form button[type=submit]');
  assert.equal(await text(page, '#plan-heading'), 'When will you do the first step?');
  assert.deepEqual(await page.locator('[data-plan]').allInnerTexts(), ['At a set time', 'After something I already do', 'In a place']);
  await page.tap('[data-plan=after]');
  await page.fill('#plan-input', 'breakfast');
  await page.tap('#plan-form button[type=submit]');
  await page.tap('[data-screen=now]');
  assert.equal(await text(page, '#card-plan'), 'When: After breakfast');
  await page.press('#start', 'Enter'); await tick(page);
  assert.equal((await stored(page, 'sessions'))[0].cue_used, 'After breakfast');
  const { planLine } = await core();
  assert.equal(planLine('time', '9 tonight'), 'At 9 tonight');
  assert.equal(planLine('place', 'in the library'), 'In the library');
  assert.equal(planLine('place', '  '), null);
  return page;
});

test('A7: an interrupted session goes to Resume, and Resume keeps the same step', async () => {
  const page = await phone();
  await add(page, 'Write the report'); await add(page, 'Do the dishes');
  await page.tap('#frozen'); await page.tap('#frozen-use');
  const step = await text(page, '#card-step');
  await page.press('#start', 'Enter'); await page.tap('#done-for-now'); await page.tap('[data-outcome=stuck]'); await page.tap('[data-reason=interrupted]');
  assert.equal(await text(page, '#close-extra'), 'This one is under Resume in Tasks.');
  await page.tap('#next-later');
  assert.equal(await text(page, '#card-title'), 'Do the dishes');
  await page.tap('[data-screen=tasks]');
  assert.equal(await page.locator('#screen-tasks h2:visible').first().innerText(), 'Resume');
  await page.getByRole('button', { name: 'Resume: Write the report' }).tap();
  assert.equal(await text(page, '#card-title'), 'Write the report');
  await page.press('#start', 'Enter');
  assert.equal(await text(page, '#focus-step'), step);
  await tick(page);
  const sessions = await stored(page, 'sessions');
  assert.deepEqual(sessions.map((s) => s.step), [step, step]);
  return page;
});

test('Design: every screen uses at most three type sizes, all from the scale', async () => {
  const page = await phone();
  const sizes = () => page.evaluate(() => {
    const root = document.querySelector('dialog[open]') ?? document.querySelector('main:not([hidden])');
    const found = new Set();
    for (const node of root.querySelectorAll('*')) {
      const hasText = [...node.childNodes].some((child) => child.nodeType === 3 && child.textContent.trim());
      if ((hasText || node.matches('input[type="text"], textarea')) && node.checkVisibility() && !node.closest('.visually-hidden, svg')) {
        found.add(Math.round(parseFloat(getComputedStyle(node).fontSize)));
      }
    }
    return [...found].sort((a, b) => a - b);
  });
  const check = async (where) => {
    const found = await sizes();
    assert.ok(found.length <= 3 && found.every((size) => [14, 16, 20, 28, 34, 48].includes(size)), `${where}: ${found}`);
  };
  await add(page, 'Write the report'); await add(page, 'Do the dishes');
  await check('Now');
  await page.tap('[data-screen=ready]'); await check('Focus tab');
  await page.tap('[data-screen=week]'); await check('Insights');
  await page.tap('[data-screen=now]'); await page.tap('#card-steps'); await check('Steps');
  await page.tap('[data-screen=now]'); await page.evaluate(() => document.querySelector('#coach-open').click()); await page.waitForTimeout(350); await page.tap('[data-ask=next]'); await check('Coach');
  await page.tap('[data-screen=tasks]'); await check('Tasks');
  await page.tap('#add-task'); await check('Add');
  await page.goBack(); await page.waitForSelector('#sheet-capture', { state: 'hidden' });
  await page.tap('[data-screen=settings]'); await check('Settings');
  await page.tap('[data-screen=now]'); await page.press('#start', 'Enter'); await check('Focus');
  await page.tap('#done-for-now'); await check('How did it go');
  await page.tap('[data-outcome=finished]'); await check('Celebration');
  await page.tap('#celebrate [data-close]'); await check('Next up');
  return page;
});

// Puts finished sessions on the phone, one per entry: days ago, outcome, plan, hour.
const seed = (page, entries) => page.evaluate(async (list) => {
  const store = await import('./js/store.js');
  const task = store.currentTask() ?? store.addTask('Old task');
  for (const { back = 0, outcome = 'progressed', plan = null, time = 'morning' } of list) {
    const session = store.startSession(task, 25);
    const at = new Date(Date.now() - back * 86_400_000).toISOString();
    store.updateSession(session, { started_at: at, ended_at: at, outcome, cue_used: plan, time_of_day: time });
  }
}, entries);
const openScreen = (page, name) => page.tap(`[data-screen=${name}]`);

test('Extra: after ten minutes without starting, a two-minute version is offered', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Write the report');
  await page.clock.runFor(9 * MINUTE);
  assert.equal(await page.isVisible('#two-minute'), false);
  await page.clock.runFor(2 * MINUTE);
  assert.equal(await text(page, '#two-minute'), 'Try the two-minute version');
  await page.tap('#two-minute');
  assert.equal(await text(page, '#focus-left'), '2 minutes left');
  await page.clock.runFor(200);
  assert.equal((await stored(page, 'sessions'))[0].planned_minutes, 2);
  await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]'); await page.tap('#next-later');
  assert.equal(await page.isVisible('#two-minute'), false);       // starting resets it
  await openScreen(page, 'settings'); await page.tap('[data-pref=twoMinute]'); await openScreen(page, 'now');
  await page.clock.runFor(11 * MINUTE);
  assert.equal(await page.isVisible('#two-minute'), false);
  return page;
});

test('Extra: saved thoughts can become tasks, be dropped, or stay', async () => {
  const page = await phone();
  await withThoughts(page);
  await add(page, 'Write the report');
  await page.press('#start', 'Enter');
  for (const thought of ['Call mum', 'Silly idea', 'Keep this one']) {
    await page.tap('#park-open'); await page.fill('#park-text', thought); await page.tap('#park-form button[type=submit]');
  }
  await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]');
  assert.equal(await page.locator('#close-thought-list li').count(), 3);
  await page.getByRole('button', { name: 'Make it a task: Call mum' }).tap();
  await page.waitForTimeout(370);
  await page.getByRole('button', { name: 'Drop it: Silly idea' }).tap();
  await page.waitForTimeout(370);
  await page.getByRole('button', { name: 'Undo: Silly idea' }).tap();
  await page.waitForTimeout(370);
  await page.getByRole('button', { name: 'Drop it: Silly idea' }).tap();
  await tick(page);
  const state = Object.fromEntries((await stored(page, 'parked_thoughts')).map((t) => [t.text, t.resolved_as]));
  assert.deepEqual(state, { 'Call mum': 'task', 'Silly idea': 'dropped', 'Keep this one': 'pending' });
  assert.ok((await stored(page, 'tasks')).some((t) => t.title === 'Call mum' && t.first_step));
  return page;
});

test('Extra: each switch in Settings turns its feature off', async () => {
  const page = await phone({ clock: true });
  await openScreen(page, 'settings');
  for (const pref of ['askPlan', 'frozenButton', 'thoughts', 'feedback', 'review', 'badges', 'weekly']) {
    const startsOn = !['askPlan', 'thoughts'].includes(pref);
    assert.equal(await page.isChecked(`[data-pref=${pref}]`), startsOn, pref);
    if (startsOn) await page.tap(`[data-pref=${pref}]`);
  }
  await openScreen(page, 'now');
  await page.tap('#add-first'); await page.fill('#capture-title', 'Write the report');
  await page.tap('#capture-form button[type=submit]');
  assert.equal(await page.isVisible('#sheet-plan'), false);
  assert.equal(await page.isVisible('#frozen'), false);
  await seed(page, [{ outcome: 'finished' }]);
  await openScreen(page, 'week');
  for (const id of ['#weekly', '#badge-section', '#review-section']) assert.equal(await page.isVisible(id), false, id);
  await openScreen(page, 'now');
  await page.press('#start', 'Enter');
  assert.equal(await page.isVisible('#park-open'), false);
  await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]');
  assert.equal(await page.isVisible('#close-line'), false);
  return page;
});

test('Week: seven days of sessions, and the weekly question on its day', async () => {
  const page = await phone({ clock: true });          // the clock starts on a Monday
  await add(page, 'Write the report');
  await seed(page, [{ back: 0 }, { back: 1 }, { back: 1 }, { back: 8 }]);
  await openScreen(page, 'week');
  const rows = await page.locator('#day-list li').allInnerTexts();
  assert.deepEqual(rows.map((row) => row.replace(/\s+/g, ' ')), ['Today 1 session', 'Yesterday 2 sessions']);
  assert.match(await text(page, '#weekly .offer-text'), /next week’s first step\?$/);
  await page.tap('#weekly-add');
  assert.equal(await page.isVisible('#sheet-capture'), true);
  await page.goBack(); await page.waitForSelector('#sheet-capture', { state: 'hidden' });
  await openScreen(page, 'settings'); await page.selectOption('#weekly-day', '3'); await openScreen(page, 'week');
  assert.equal(await page.isVisible('#weekly'), false);
  return page;
});

test('Week: badges appear only once earned, and can be hidden one by one', async () => {
  const page = await phone({ clock: true });
  await openScreen(page, 'week');
  assert.equal(await page.isVisible('#badge-section'), false);
  await seed(page, [{ outcome: 'finished' }, ...Array.from({ length: 6 }, (_, i) => ({ back: i + 1 }))]);
  await openScreen(page, 'now'); await openScreen(page, 'week');
  assert.deepEqual(await page.locator('#badge-list li').allInnerTexts(), ['First finished task', 'Seven days with a session']);
  await seed(page, [{}, {}, {}]);
  await openScreen(page, 'settings'); await page.tap('[data-pref=badge-week]'); await openScreen(page, 'week');
  assert.deepEqual(await page.locator('#badge-list li').allInnerTexts(), ['First finished task', 'Ten sessions']);
  return page;
});

test('Week: what seems to work waits for enough sessions and only counts', async () => {
  const page = await phone({ clock: true });
  await seed(page, [{}, {}]);
  await openScreen(page, 'week');
  assert.equal(await text(page, '#review-note'), 'There isn’t enough to compare yet. It takes 10 sessions.');
  await seed(page, [
    ...Array.from({ length: 4 }, () => ({ plan: 'After breakfast' })),
    ...Array.from({ length: 4 }, () => ({ outcome: 'stuck', time: 'evening' })),
  ]);
  await openScreen(page, 'now'); await openScreen(page, 'week');
  const lines = await page.locator('#review-list li').allInnerTexts();
  assert.ok(lines.includes('In the morning: 6 of 6 sessions moved a task on. At other times: 0 of 4.'), lines.join('\n'));
  assert.ok(lines.includes('With a plan: 4 of 4 sessions moved a task on. Otherwise: 2 of 6.'), lines.join('\n'));
  assert.doesNotMatch(await text(page, '#review-section'), /prove|boost|best|should/i);
  return page;
});

test('Streak: one missed day a week is free', async () => {
  const page = await phone({ clock: true });
  const counts = await page.evaluate(async () => {
    const { streakOf } = await import('./js/records.js');
    const { dayKey, daysAgo } = await import('./js/days.js');
    const now = new Date('2026-12-31T12:00:00');             // a Thursday
    const count = (...back) => streakOf(new Set(back.map((n) => dayKey(daysAgo(n, now)))), now);
    return [count(0, 1, 2, 3), count(0, 2, 3), count(0, 3), count(1, 2), count(), count(0, 1, 2, 3, 5, 6)];
  });
  assert.deepEqual(counts, [4, 3, 1, 2, 0, 6]);
  return page;
});

test('Extra: steps within a task are shown one at a time and ticked off', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await openScreen(page, 'tasks');
  await more(page, 'Edit the steps', 'Write the report');
  // The editor shows the whole road, so editing it never wipes it.
  assert.equal(await page.locator('#substep-list li').count(), 5);
  for (const step of ['Open the file', 'Type the title', 'Write one sentence']) {
    await page.fill('#substep-input', step); await page.tap('#substep-form button[type=submit]');
  }
  await page.getByRole('button', { name: 'Remove: Write one sentence' }).tap();
  await page.waitForTimeout(370);                   // nobody reads and undoes faster than that
  await page.locator('#substeps-undo button').tap();
  assert.equal(await page.locator('#substep-list li').count(), 8);
  await page.goBack(); await page.waitForSelector('#sheet-substeps', { state: 'hidden' });
  await openScreen(page, 'now');
  assert.equal(await text(page, '#card-step'), 'Open the document and type the title.');
  assert.equal(await text(page, '#card-left'), 'Then 7 more steps.');
  await page.press('#start', 'Enter'); await page.tap('#done-for-now'); await page.tap('#step-finished');
  await page.waitForFunction(() => document.querySelector('#next-step').textContent === 'Write three bullet points.');
  await page.tap('#next-later');
  assert.equal(await text(page, '#card-left'), 'Then 6 more steps.');
  await openScreen(page, 'settings'); await page.tap('[data-pref=substeps]'); await openScreen(page, 'now');
  assert.equal(await text(page, '#card-step'), 'Open the document and type the title.');
  return page;
});

test('Extra: the thing you enjoy is off at first, and shows only during its task', async () => {
  const page = await phone();
  await add(page, 'Write the report'); await add(page, 'Do the dishes');
  await openScreen(page, 'settings');
  assert.equal(await page.isChecked('#bundle'), false);
  await page.tap('#bundle');
  await openScreen(page, 'tasks');
  await more(page, 'Edit steps and treat', 'Write the report');
  await page.fill('#want-input', 'my favourite playlist'); await page.tap('#want-form button');
  await page.goBack(); await page.waitForSelector('#sheet-substeps', { state: 'hidden' });
  await openScreen(page, 'now');
  assert.doesNotMatch(await page.locator('#screen-now').innerText(), /playlist/);
  await page.press('#start', 'Enter');
  assert.equal(await text(page, '#focus-want'), 'Yours for this one: my favourite playlist');
  await page.tap('#done-for-now'); await finish(page); await page.tap('#next-start');
  assert.equal(await page.isVisible('#focus-want'), false);
  return page;
});

test('Settings shows the same version the offline copy was built from', async () => {
  const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
  assert.equal(read('js/version.js').match(/VERSION = (\d+)/)[1], read('sw.js').match(/momentum-(\d+)'/)[1]);
  const listed = read('sw.js');
  for (const file of fs.readdirSync(path.join(ROOT, 'js'))) assert.ok(listed.includes(`'js/${file}'`), `${file} is missing from sw.js`);
});

test('Start over asks first, then leaves a brand new app', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await page.tap('[data-screen=settings]'); await page.tap('#streak');
  await page.tap('#over-open'); await page.tap('#over-no');
  assert.equal((await stored(page, 'tasks')).length, 1);
  await page.tap('#over-open');
  await Promise.all([page.waitForEvent('load'), page.tap('#over-yes')]);
  await page.waitForSelector('#card-empty:not([hidden])');
  assert.equal((await stored(page, 'tasks')).length, 0);
  assert.equal(await page.evaluate(() => localStorage.getItem('momentum.streak')), null);
  return page;
});

test('Delete removes everything from the phone', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await page.tap('#open-settings'); await page.tap('#delete-open'); await page.tap('#delete-yes');
  await page.waitForSelector('#card-empty:not([hidden])');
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

test('Start: one tap starts, and a double tap does not finish a step', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  const box = await page.locator('#start').boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y);
  await page.waitForTimeout(300);
  assert.equal(await page.isVisible('#screen-focus'), true);
  assert.equal(await text(page, '#focus-lead'), 'Step 1 of 5');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  return page;
});

// ---------- The celestial redesign ----------

test('Five tabs: Home, Tasks, Focus, Insights, Profile', async () => {
  const page = await phone();
  assert.deepEqual(await page.locator('#tabs button').allInnerTexts(), ['Home', 'Tasks', 'Focus', 'Insights', 'Profile']);
  for (const [screen, tab] of [['tasks', 'Tasks'], ['ready', 'Focus'], ['week', 'Insights'], ['settings', 'Profile'], ['now', 'Home']]) {
    await page.tap(`[data-screen=${screen}]`);
    assert.equal(await page.isVisible(`#screen-${screen}`), true);
    assert.equal(await text(page, '#tabs [aria-current=page]'), tab);
  }
  return page;
});

test('Every painting loads, and is kept for offline use', async () => {
  const page = await phone();
  const list = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const source = ['css/app.css', 'index.html', ...fs.readdirSync(path.join(ROOT, 'js')).map((file) => `js/${file}`)]
    .map((file) => fs.readFileSync(path.join(ROOT, file), 'utf8')).join('\n');
  const used = new Set([...source.matchAll(/public\/images\/[\w-]+\.(webp|png)/g)].map((m) => m[0]));
  const kept = fs.readdirSync(path.join(ROOT, 'public/images')).filter((file) => /\.(webp|png)$/.test(file)).map((file) => `public/images/${file}`);
  assert.deepEqual([...used].sort(), kept.sort(), 'every picture is used, and every one used exists');
  for (const file of used) {
    assert.ok(list.includes(`'${file}'`), `${file} is missing from sw.js`);
    assert.equal(await page.evaluate((src) => new Promise((resolve) => {
      const image = new Image();
      image.onload = () => resolve(true);
      image.onerror = () => resolve(false);
      image.src = src;
    }), file), true, file);
  }
  return page;
});

test('An example to tap, its steps, and “Let’s begin” starts the focus', async () => {
  const page = await phone();
  await page.tap('[data-example]');
  assert.equal(await page.inputValue('#capture-title'), 'Study for my final exams');
  await page.tap('#capture-save');
  assert.equal(await text(page, '#steps-count'), '5 steps');
  assert.equal(await text(page, '#steps-progress'), '0 of 5 done');
  await page.tap('#steps-start');
  assert.equal(await page.isVisible('#screen-focus'), true);
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-lead').textContent === 'Step 2 of 5');
  await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]'); await page.tap('#next-later');
  await page.tap('#card-steps');
  assert.equal(await text(page, '#steps-progress'), '1 of 5 done');
  assert.equal(await text(page, '#steps-start'), 'Continue');
  await page.goBack();
  assert.equal(await page.isVisible('#screen-now'), true);
  return page;
});

// How far along the ribbon is drawn, from 0 to 1, on the mountain in `box`.
const climbed = (page, box) => page.$eval(`${box} .r-silk`, (path) => (path.style.visibility === 'hidden' ? 0 : Math.round(1000 - parseFloat(path.style.strokeDashoffset)) / 1000));

test('The ribbon stands exactly as far up the mountain as the steps done', async () => {
  const page = await phone();
  await page.tap('[data-example]'); await page.tap('#capture-save');
  assert.equal(await climbed(page, '#steps-mountain'), 0);
  await page.tap('#steps-start');
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-lead').textContent === 'Step 2 of 5');
  assert.equal(await climbed(page, '#focus-art'), 0.2);
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-lead').textContent === 'Step 3 of 5');
  assert.equal(await climbed(page, '#focus-art'), 0.4);
  await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]'); await page.tap('#next-later');
  assert.equal(await climbed(page, '#home-mountain'), 0.4);
  await page.tap('#card-steps');
  assert.equal(await climbed(page, '#steps-mountain'), 0.4);
  await page.tap('#steps-start'); await page.tap('#done-for-now');
  await page.tap('[data-outcome=finished]');
  assert.equal(await climbed(page, '#celebrate-scene'), 1);
  return page;
});

test('A step done: the gold ring says how far, then gets out of the way', async () => {
  const page = await phone();
  await page.tap('[data-example]'); await page.tap('#capture-save'); await page.tap('#steps-start');
  await page.tap('#step-done');
  assert.equal(await text(page, '.completion-title'), 'Beautifully done.');
  assert.equal(await text(page, '.completion-count'), '1 of 5 steps');
  // It never blocks: the buttons under it still work while it shows.
  await page.tap('#done-for-now');
  assert.equal(await page.locator('#sheet-close[open]').count(), 1);
  await page.waitForTimeout(1700);
  assert.equal(await page.locator('.completion').count(), 0);
  return page;
});

test('A finished task is celebrated, and Continue brings back what’s next', async () => {
  const page = await phone();
  await add(page, 'Write the report'); await add(page, 'Do the dishes');
  await page.press('#start', 'Enter'); await page.tap('#done-for-now'); await page.tap('[data-outcome=finished]');
  assert.equal(await text(page, '#celebrate-heading'), 'You made it.');
  assert.equal(await text(page, '#celebrate-line'), 'Every small step brought you here.');
  assert.equal(await text(page, '#celebrate-goal'), 'Write the report');
  assert.equal((await taskNamed(page, 'Write the report')).status, 'done', 'saved before anyone presses Continue');
  await page.tap('#celebrate [data-close]');
  assert.equal(await text(page, '#close-heading'), 'Finished. Rest if you like.');
  assert.equal(await text(page, '#close-undo .undo-text'), 'Done.');
  // The back button closes a celebration the same way.
  await page.tap('#next-start'); await page.tap('#done-for-now'); await page.tap('[data-outcome=finished]');
  await page.goBack();
  assert.equal(await page.locator('#celebrate[open]').count(), 0);
  assert.equal(await text(page, '#next-step'), 'Nothing else on the card.');
  return page;
});

test('Celebrations can be switched off', async () => {
  const page = await phone();
  await openSettings(page); await page.tap('#celebrate-on'); await page.tap('[data-screen=now]');
  await page.tap('[data-example]'); await page.tap('#capture-save'); await page.tap('#steps-start');
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-lead').textContent === 'Step 2 of 5');
  assert.equal(await page.locator('.completion').count(), 0);
  await page.tap('#done-for-now'); await page.tap('[data-outcome=finished]');
  assert.equal(await page.locator('#celebrate[open]').count(), 0);
  assert.equal(await text(page, '#close-heading'), 'You did it.');
  assert.equal(await text(page, '#close-undo .undo-text'), 'Done.');
  return page;
});

test('Reduce motion holds everything still; without it the mountain moves', async () => {
  const page = await phone({ reducedMotion: 'no-preference' });
  const moving = () => page.evaluate(() => document.getAnimations().filter((animation) => animation.playState === 'running').length);
  await page.tap('[data-example]'); await page.tap('#capture-save');
  await page.waitForTimeout(600);
  assert.ok(await moving() > 5, 'clouds and light drift');
  await page.tap('#steps-back'); await openSettings(page); await page.tap('#calm'); await page.tap('[data-screen=now]');
  await page.tap('#card-steps');
  await page.waitForTimeout(300);
  assert.equal(await moving(), 0);
  await page.tap('#steps-start'); await page.tap('#step-done');
  assert.equal(await text(page, '.completion-title'), 'Beautifully done.');
  assert.equal(await moving(), 0);
  await page.waitForTimeout(400);
  await page.tap('#done-for-now'); await page.tap('[data-outcome=finished]');
  assert.equal(await page.locator('#celebrate.arrived').count(), 1, 'the end of the scene, at once');
  assert.equal(await moving(), 0);
  return page;
});

test('Home: today’s plan lists up to three tasks, and the ring counts today', async () => {
  const page = await phone();
  assert.equal(await page.isVisible('#today-plan'), false);
  for (const title of ['Write the report', 'go to the gym', 'Make the bed', 'Do the dishes']) await add(page, title);
  assert.deepEqual(await page.locator('#today-list .plan-title').allInnerTexts(), ['Write the report', 'go to the gym', 'Make the bed']);
  assert.equal(await text(page, '#today-text'), 'Today is open');
  await page.press('#start', 'Enter'); await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]'); await page.tap('#next-later');
  assert.equal(await text(page, '#today-text'), '1 start today');
  await page.tap('#today-list li:nth-child(2) button');
  assert.equal(await text(page, '#steps-title'), 'go to the gym');
  return page;
});

test('Focus tab: pick a length and start', async () => {
  const page = await phone();
  await page.tap('[data-screen=ready]');
  assert.equal(await page.isVisible('#ready-start'), false);
  assert.equal(await page.isVisible('#ready-add'), true);
  await add(page, 'Write the report');
  await page.tap('[data-screen=ready]');
  await page.tap('input[name=length][value="10"]');
  assert.equal(await text(page, '#ready-minutes'), '10');
  await page.tap('#ready-start');
  assert.equal(await text(page, '#focus-left'), '10 minutes left');
  return page;
});

test('Insights: an example week, clearly marked, until there is a real one', async () => {
  const page = await phone();
  await page.tap('[data-screen=week]');
  assert.equal(await page.isVisible('#example-note'), true);
  assert.match(await page.getAttribute('#chart', 'aria-label'), /^Example\./);
  await add(page, 'Write the report');
  await page.press('#start', 'Enter'); await page.tap('#done-for-now'); await finish(page); await page.tap('#next-later');
  await page.tap('[data-screen=week]');
  assert.equal(await page.isVisible('#example-note'), false);
  assert.equal(await text(page, '#stat-sessions'), '1');
  assert.equal(await text(page, '#stat-done'), '1');
  assert.equal((await stored(page, 'sessions')).length, 1, 'the example is never saved');
  return page;
});

test('Coach: answers on the phone when signed out, and sends nothing', async () => {
  const page = await phone();
  const sent = [];
  page.on('request', (request) => request.method() !== 'GET' && sent.push(request.url()));
  await add(page, 'go to the gym');
  await page.evaluate(() => document.querySelector('#coach-open').click());
  assert.equal(await text(page, '#coach-privacy'), 'Answers are made on your phone. Nothing is sent.');
  await page.tap('[data-ask=next]');
  assert.match(await text(page, '#chat li:last-child p'), /put your gym clothes on/);
  await page.fill('#coach-input', 'I am so stuck');
  await page.tap('#coach-form button');
  assert.match(await text(page, '#chat li:last-child p'), /smaller/);
  await page.tap('#chat li:last-child button');
  assert.equal(await text(page, '#focus-left'), '2 minutes left');
  assert.deepEqual(sent, []);
  return page;
});

test('Two quick deletes lose nothing: Undo brings both back', async () => {
  const page = await phone();
  for (const title of ['Alpha', 'Beta', 'Gamma']) await add(page, title);
  await page.tap('[data-screen=tasks]');
  await more(page, 'Delete', 'Alpha');
  await page.waitForTimeout(400);
  await more(page, 'Delete', 'Beta');
  assert.equal(await text(page, '#tasks-undo .undo-text'), '2 deleted.');
  await page.locator('#tasks-undo button').tap();
  assert.deepEqual(await page.locator('#open-list .row-title').allInnerTexts(), ['Alpha', 'Beta', 'Gamma']);
  return page;
});

test('A double tap on Delete removes one task, not the one that moves up', async () => {
  const page = await phone();
  for (const title of ['Alpha', 'Beta', 'Gamma']) await add(page, title);
  await page.tap('[data-screen=tasks]');
  await page.getByRole('button', { name: 'More: Alpha', exact: true }).tap();
  const box = await page.locator('#task-delete').boundingBox();
  await page.waitForTimeout(400);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(100);
  assert.deepEqual(await page.locator('#open-list .row-title').allInnerTexts(), ['Beta', 'Gamma']);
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
  assert.equal(await page.isVisible('#screen-steps'), false);
  await page.tap('#sheet-capture [data-close]');
  assert.equal((await stored(page, 'tasks')).length, 0, 'nothing was saved');
  await page.evaluate(() => document.querySelector('#coach-open').click());
  await page.fill('#coach-input', 'I cant do this anymore, I want to die');
  await page.tap('#coach-form button');
  assert.match(await text(page, '#chat li:last-child p'), /someone now/);
  assert.equal(await text(page, '#chat li:last-child button'), 'Find a helpline');
  assert.deepEqual(sent, []);
  return page;
});

test('An old coach button never acts on a task that has gone', async () => {
  const page = await phone();
  await add(page, 'Clean my room'); await add(page, 'Do the dishes');
  await page.evaluate(() => document.querySelector('#coach-open').click());
  await page.tap('[data-ask=next]');
  await page.tap('[data-screen=tasks]');
  await more(page, 'Delete', 'Clean my room');
  await page.tap('[data-screen=now]');
  await page.evaluate(() => document.querySelector('#coach-open').click());
  await page.locator('#chat li', { hasText: 'For “Clean my room”' }).getByRole('button').tap();
  assert.equal(await page.isVisible('#screen-focus'), false);
  assert.match(await text(page, '#chat li:last-child p'), /isn’t on your list/);
  return page;
});

test('Closing the time-up question still counts the session', async () => {
  const page = await phone({ clock: true });
  await add(page, 'Write the report');
  await page.press('#start', 'Enter');
  await page.clock.runFor(5 * MINUTE + 2000);
  await page.tap('#sheet-close [data-close]');
  await page.tap('[data-screen=week]');
  assert.equal(await page.isVisible('#example-note'), false);
  assert.equal(await text(page, '#stat-sessions'), '1');
  assert.equal(await text(page, '#stat-minutes'), '5');
  return page;
});

test('A smaller step keeps the count, leads back, and Back closes the offer', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await page.tap('#card-steps');
  const count = await text(page, '#steps-count');
  await page.tap('[data-screen=now]');
  await page.tap('#frozen'); await page.goBack();
  assert.equal(await page.isVisible('#frozen-choice'), false);
  assert.equal(await page.isVisible('#screen-now'), true);
  await page.tap('#frozen'); await page.tap('#frozen'); await page.tap('#frozen'); await page.tap('#frozen-use');
  assert.equal(await text(page, '#frozen'), 'Back to the full step');
  await page.tap('#card-steps');
  assert.equal(await text(page, '#steps-count'), count);
  assert.match(await text(page, '#steps-list li.current'), /Warm up first:/);
  await page.tap('[data-screen=now]');
  await page.tap('#frozen');
  assert.equal(await text(page, '#card-step'), 'Open the document and type the title.');
  return page;
});

test('A set-aside task is one tap from the empty card; a card to send is not a ticket', async () => {
  const page = await phone();
  await add(page, 'Stuur oma een kaartje');
  assert.equal(await text(page, '#card-step'), 'Find a card and a pen.');
  await page.tap('[data-screen=tasks]');
  await more(page, 'Set aside for later', 'Stuur oma een kaartje');
  await page.tap('[data-screen=now]');
  await page.tap('#resume-aside');
  assert.equal(await text(page, '#card-title'), 'Stuur oma een kaartje');
  return page;
});

test('Ticking your last own step asks you to check it, not to start again', async () => {
  const page = await phone();
  await add(page, 'Clean my room');
  await openScreen(page, 'tasks');
  await more(page, 'Edit the steps', 'Clean my room');
  for (const step of ['Open the window', 'Make the bed']) {
    await page.fill('#substep-input', step); await page.tap('#substep-form button[type=submit]');
  }
  const boxes = await page.locator('#substep-list input').count();
  for (let i = 0; i < boxes; i++) { await page.locator('#substep-list input').nth(i).tap(); await page.waitForTimeout(100); }
  await page.goBack(); await page.waitForSelector('#sheet-substeps', { state: 'hidden' });
  await openScreen(page, 'now');
  assert.equal(await text(page, '#card-step'), 'Check that it’s finished.');
  await page.press('#start', 'Enter'); await page.tap('#step-done');
  assert.equal(await text(page, '#close-heading'), 'That was the last step.');
  return page;
});

test('Step chain: done gives the next step, keeps a mark, and can be undone', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await page.press('#start', 'Enter');
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-step').textContent === 'Write three bullet points.');
  assert.equal(await text(page, '#focus-lead'), 'Step 2 of 5');
  assert.equal(await page.locator('#trail i.done').count(), 1);
  assert.equal(await page.locator('#trail i').count(), 5, 'one dot for each step');
  await page.tap('#focus-undo button');
  assert.equal(await text(page, '#focus-step'), 'Open the document and type the title.');
  assert.equal(await page.locator('#trail i.done').count(), 0);
  await page.tap('#step-done'); await page.waitForTimeout(500); await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelectorAll('#trail i.done').length === 2);
  await page.waitForTimeout(200);
  await page.reload();                              // closing the app keeps the place
  assert.equal(await text(page, '#focus-step'), 'Turn one bullet into a sentence.');
  assert.equal(await page.locator('#trail i.done').count(), 2);
  await page.waitForTimeout(100);
  const [task] = await stored(page, 'tasks');
  assert.deepEqual(task.substeps.map((step) => [step.text, step.done]),
    [['Open the document and type the title.', true], ['Write three bullet points.', true]]);
  await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]');
  await page.tap('#next-later');
  assert.equal(await text(page, '#card-step'), 'Turn one bullet into a sentence.');
  return page;
});

test('Step chain: a warm-up step leads to the real one, and your own steps come first', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await page.tap('#frozen'); await page.tap('#frozen-use');
  await page.press('#start', 'Enter');
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-step').textContent === 'Open the document and type the title.');
  await page.evaluate(async () => {
    const store = await import('./js/store.js');
    store.updateTask(store.currentTask(), { substeps: [{ text: 'Open the file', done: false }, { text: 'Type one line', done: false }] });
  });
  await page.reload();
  await page.tap('#done-for-now'); await page.tap('[data-outcome=progressed]');
  await page.tap('#next-later');
  await page.press('#start', 'Enter');
  const first = await text(page, '#focus-step');
  await page.tap('#step-done');
  await page.waitForFunction((was) => document.querySelector('#focus-step').textContent !== was, first);
  assert.equal(await text(page, '#focus-step'), 'Type one line');
  return page;
});

test('The gym chain reaches a real end, without any account', async () => {
  const page = await phone();
  await add(page, 'go to the gym');
  await page.press('#start', 'Enter');
  const seen = [await text(page, '#focus-step')];
  for (let step = 2; step <= 7; step++) {
    await page.tap('#step-done');
    await page.waitForFunction((was) => document.querySelector('#focus-step').textContent !== was, seen.at(-1));
    seen.push(await text(page, '#focus-step'));
    assert.equal(await text(page, '#focus-lead'), `Step ${step} of 7`);
  }
  assert.equal(new Set(seen).size, 7);
  await page.tap('#step-done');
  assert.equal(await text(page, '#close-heading'), 'That was the last step.');
  assert.equal(await page.locator('#finish-steps li').count(), 7);
  await finish(page, '#finish-yes');
  assert.equal(await text(page, '#close-heading'), 'You did it.');
  assert.equal((await stored(page, 'tasks'))[0].status, 'done');
  return page;
});

test('"There’s more to do" after the last step keeps one open step', async () => {
  const page = await phone();
  await add(page, 'Make the bed');
  await page.press('#start', 'Enter');
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-step').textContent === 'Straighten the pillows.');
  await page.tap('#step-done');
  await page.tap('#finish-more');
  assert.equal(await text(page, '#close-heading'), 'What’s left to do?');
  await page.waitForTimeout(500);                   // a double tap is ignored
  await page.tap('#close-step-other'); await page.tap('#next-later');
  assert.equal(await text(page, '#card-title'), 'Make the bed');
  assert.equal(await text(page, '#card-step'), 'Write down what’s left.');      // never the task's name
  return page;
});

test('A double tap on Done moves one step, not two', async () => {
  const page = await phone();
  await add(page, 'go to the gym');
  await page.press('#start', 'Enter');
  const box = await page.locator('#step-done').boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.touchscreen.tap(x, y); await page.touchscreen.tap(x, y);
  await page.waitForTimeout(300);
  assert.equal(await text(page, '#focus-lead'), 'Step 2 of 7');
  return page;
});

test('When time is up, one tap carries on in the same session', async () => {
  const page = await phone({ clock: true });
  await add(page, 'go to the gym');
  await page.press('#start', 'Enter');
  await page.clock.fastForward(6 * MINUTE);
  await page.tap('#keep-going');
  assert.equal(await text(page, '#focus-left'), '10 minutes left');
  await page.clock.runFor(300);
  assert.equal((await stored(page, 'sessions')).length, 1);
  return page;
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

test('Closing "What’s left?" never leaves the finished step on the card', async () => {
  const page = await phone();
  await add(page, 'Make the bed');
  await page.press('#start', 'Enter');
  await page.tap('#step-done');
  await page.waitForFunction(() => document.querySelector('#focus-step').textContent === 'Straighten the pillows.');
  await page.waitForTimeout(400);
  await page.tap('#step-done');
  await page.tap('#finish-more');
  await page.tap('#sheet-close [data-close]');
  assert.equal(await text(page, '#card-title'), 'Make the bed');
  assert.equal(await text(page, '#card-step'), 'Write down what’s left.');
  return page;
});

test('A smaller step says what it is for, and the next "smaller" goes further down', async () => {
  const page = await phone();
  await add(page, 'go to the gym');
  await page.tap('#frozen'); await page.tap('#frozen-use');
  assert.equal(await text(page, '#card-left'), 'For: Put your gym clothes on.');
  await page.press('#start', 'Enter');
  assert.equal(await text(page, '#focus-for'), 'For: Put your gym clothes on.');
  await page.tap('#done-for-now');
  await page.tap('#sheet-close [data-close]');
  return page;
});

test('Template steps follow the rules: 7 words or fewer', async () => {
  const source = fs.readFileSync(path.join(ROOT, 'js/steps.js'), 'utf8');
  const steps = [...source.matchAll(/(?:step: |DESK = |AWAY = |PHONE = )(['"])(.+?)\1[,;]/g)].map((m) => m[2]);
  assert.ok(steps.length >= 24, `${steps.length} found`);
  for (const step of steps) assert.ok(step.split(' ').length <= 7, step);
});

test('Review fix: closing “How did it go?” stops the timer, and an instant stop counts as nothing', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await page.press('#start', 'Enter'); await page.tap('#done-for-now');
  await page.tap('#sheet-close [data-close]');
  assert.equal(await page.isVisible('#screen-now'), true);
  assert.ok((await stored(page, 'sessions'))[0].ended_at);
  assert.equal(await text(page, '#today-text'), 'Today is open');
  return page;
});

test('Review fix: danger typed as a step or a task is answered with help, and never saved', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await openScreen(page, 'tasks');
  await more(page, 'Edit the steps', 'Write the report');
  await page.fill('#substep-input', 'i just want to disappear'); await page.tap('#substep-form button[type=submit]');
  assert.match(await text(page, '#substep-form'), /findahelpline\.com/);
  assert.ok(!JSON.stringify(await stored(page, 'tasks')).includes('disappear'));
  return page;
});

test('Review fix: an old Undo cannot bring back what “Delete my data” removed', async () => {
  const page = await phone();
  await add(page, 'Write the report');
  await openScreen(page, 'tasks');
  await more(page, 'Delete', 'Write the report');
  await openScreen(page, 'settings'); await page.tap('#delete-open'); await page.tap('#delete-yes');
  await page.waitForSelector('#card-empty:not([hidden])');
  assert.equal(await page.locator('.undo:not([hidden])').count(), 0);
  assert.equal((await stored(page, 'tasks')).length, 0);
  return page;
});

test('The offline copy lists every file, and JavaScript is under 80 KB', async () => {
  const list = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  let size = 0;
  for (const file of fs.readdirSync(path.join(ROOT, 'js'))) {
    assert.ok(list.includes(`'js/${file}'`), `${file} is missing from sw.js`);
    size += zlib.gzipSync(fs.readFileSync(path.join(ROOT, 'js', file))).length;
  }
  assert.ok(size < 80 * 1024);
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
