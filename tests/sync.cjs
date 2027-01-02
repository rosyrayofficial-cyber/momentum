// Sync and privacy tests. They run supabase/schema.sql in a real Postgres behind
// PostgREST (the same API server Supabase uses). Only the sign-in service is a stand-in.
//
// Needs Postgres and PostgREST on this computer:
//   PG_BIN=/usr/lib/postgresql/16/bin POSTGREST=/path/to/postgrest npm run test:sync

const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const PG_BIN = process.env.PG_BIN ?? '/usr/lib/postgresql/16/bin';
const POSTGREST = process.env.POSTGREST ?? 'postgrest';
const PG_PORT = 54329;
const REST_PORT = 54330;
const SECRET = 'a-test-secret-that-is-at-least-32-characters';
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };

// ---------- The database ----------

const asRoot = process.getuid?.() === 0;        // Postgres refuses to run as root
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'momentum-pg-'));
if (asRoot) execFileSync('chown', ['postgres', data]);
const pg = (program, args) => execFileSync(asRoot ? 'runuser' : path.join(PG_BIN, program),
  asRoot ? ['-u', 'postgres', '--', path.join(PG_BIN, program), ...args] : args, { stdio: ['pipe', 'pipe', 'pipe'] });
const psql = (sql) => execFileSync(path.join(PG_BIN, 'psql'),
  ['-h', 'localhost', '-p', String(PG_PORT), '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qtA'],
  { input: sql, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;

async function startDatabase() {
  pg('initdb', ['-D', data, '-U', 'postgres', '--auth=trust']);
  pg('pg_ctl', ['-D', data, '-o', `-p ${PG_PORT} -c listen_addresses=localhost -k ${data}`, '-l', `${data}/log`, '-w', 'start']);
  psql(fs.readFileSync(path.join(__dirname, 'supabase-stand-in.sql'), 'utf8'));
  const schema = fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8');
  psql(schema);
  psql(schema);                                    // must be safe to run twice
}

let rest;
async function startRest() {
  rest = spawn(POSTGREST, [], { stdio: 'ignore', env: { ...process.env,
    PGRST_DB_URI: `postgres://authenticator:test@localhost:${PG_PORT}/postgres`,
    PGRST_DB_ANON_ROLE: 'anon', PGRST_DB_SCHEMAS: 'public', PGRST_JWT_SECRET: SECRET, PGRST_SERVER_PORT: String(REST_PORT) } });
  for (let tries = 0; tries < 100; tries++) {
    try { if ((await fetch(`http://localhost:${REST_PORT}/tasks`)).status < 500) return; } catch { /* not up yet */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('PostgREST did not start');
}

// ---------- The sign-in stand-in, and the app ----------

const refreshTokens = new Map();

// The real server function, running here. Only the call to the AI company is faked.
const ai = { calls: [], answer: null, delay: 0, heard: '' };
let shrinkFunction;
async function startFunction() {
  const env = { SUPABASE_URL: `${origin}/api`, GROQ_API_KEY: 'test-groq-key' };
  ai.env = env;
  globalThis.Deno = { env: { get: (name) => env[name] }, serve: () => {} };
  shrinkFunction = await import(path.join(ROOT, 'supabase/functions/shrink/index.ts'));
  const real = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    if (!/^https:\/\/(api\.groq\.com|ai-gateway\.vercel\.sh)\//.test(String(url))) return real(url, options);
    const sent = JSON.parse(options.body);
    ai.calls.push({ sent, key: options.headers.authorization, url: String(url), model: options.headers['ai-model-id'] ?? sent.model });
    if (String(url).endsWith('/transcription-model')) return Response.json({ text: ai.heard });
    if (String(url).endsWith('/speech-model')) return Response.json({ audio: 'bXAz' });
    await new Promise((resolve) => setTimeout(resolve, ai.delay));
    const kind = sent.response_format.json_schema.name;      // first_step, step_plan or coach_reply
    const answer = ai.answer(sent.messages[1].content, kind);
    if (typeof answer === 'number') return new Response('', { status: answer });
    const content = typeof answer === 'string' ? answer
      : JSON.stringify(kind === 'first_step' ? { step: null, minutes: null, cue: null, question: null, ...answer } : answer);
    return Response.json({ choices: [{ message: { content } }] });
  };
}

function userOf(request) {
  const [head, body, signature] = (request.headers.authorization ?? '').replace('Bearer ', '').split('.');
  const expected = body && crypto.createHmac('sha256', SECRET).update(`${head}.${body}`).digest('base64url');
  return signature && signature === expected ? JSON.parse(Buffer.from(body, 'base64url')) : null;
}
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function sessionFor(id, email) {
  const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  const refresh = crypto.randomUUID();
  refreshTokens.set(refresh, { id, email });
  return { access_token: `${head}.${crypto.createHmac('sha256', SECRET).update(head).digest('base64url')}`, refresh_token: refresh, expires_in: 3600, user: { id, email } };
}

function auth(url, body) {
  const fail = (status, error_code) => ({ status, body: { error_code, msg: error_code } });
  const find = () => psql(`select id from auth.users where email = ${quote(body.email)}`);
  if (url.pathname.endsWith('/signup')) {
    if (find()) return fail(422, 'user_already_exists');
    const id = psql(`insert into auth.users (email, password) values (${quote(body.email)}, ${quote(body.password)}) returning id`);
    return { status: 200, body: sessionFor(id, body.email) };
  }
  if (url.pathname.endsWith('/logout')) return { status: 204 };
  if (url.searchParams.get('grant_type') === 'password') {
    const id = psql(`select id from auth.users where email = ${quote(body.email)} and password = ${quote(body.password)}`);
    return id ? { status: 200, body: sessionFor(id, body.email) } : fail(400, 'invalid_credentials');
  }
  const user = refreshTokens.get(body.refresh_token);
  const exists = user && psql(`select 1 from auth.users where id = '${user.id}'`);
  if (!exists) return fail(400, 'refresh_token_not_found');
  return { status: 200, body: sessionFor(user.id, user.email) };
}

let origin;
const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, origin);
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const raw = Buffer.concat(chunks);

  if (url.pathname === '/api/auth/v1/user') {
    const user = userOf(request);
    response.writeHead(user ? 200 : 401, { 'content-type': 'application/json' });
    return response.end(JSON.stringify(user ? { id: user.sub } : { msg: 'no' }));
  }
  if (url.pathname === '/api/functions/v1/shrink') {
    const reply = await shrinkFunction.handle(new Request(url, { method: request.method, headers: request.headers, body: raw.length ? raw : undefined }));
    response.writeHead(reply.status, Object.fromEntries(reply.headers));
    return response.end(await reply.text());
  }
  if (url.pathname.startsWith('/api/auth/v1/')) {
    const reply = auth(url, raw.length ? JSON.parse(raw) : {});
    response.writeHead(reply.status, { 'content-type': 'application/json' });
    return response.end(reply.body ? JSON.stringify(reply.body) : '');
  }
  if (url.pathname.startsWith('/api/rest/v1/')) {
    const headers = { ...request.headers };
    delete headers.host; delete headers.apikey; delete headers.connection; delete headers['content-length'];
    const reply = await fetch(`http://localhost:${REST_PORT}/${url.pathname.slice(13)}${url.search}`, { method: request.method, headers, body: raw.length ? raw : undefined });
    response.writeHead(reply.status, { 'content-type': 'application/json' });
    return response.end(Buffer.from(await reply.arrayBuffer()));
  }
  let file = url.pathname.replace(/^\//, '') || 'index.html';
  const reply = (status, body) => { response.writeHead(status, { 'content-type': TYPES[file.split('.').pop()] ?? 'text/plain' }); response.end(body); };
  if (file === 'js/config.js') return reply(200, `export const SUPABASE_URL = '${origin}/api'; export const SUPABASE_KEY = 'test-key'; export const VAPID_PUBLIC_KEY = 'BHhjuAThAu-a0qeyfpgnf6XiLuVl7GKTGgL5D4mE_KXOsvvG4c7_LMKneZogShvV0a-kZLDGp7aVVVl0HsrKFX4';`);
  fs.readFile(path.join(ROOT, file), (error, body) => reply(error ? 404 : 200, error ? '' : body));
});

// ---------- Phones ----------

// Ticks off the task whose timer is running: the timer itself only has "Done, next step".
async function finishTimed(page) {
  const title = await page.textContent('#focus-title');
  await page.waitForTimeout(370);
  await page.tap('#timer-min');
  await page.tap('[data-screen=tasks]');
  await page.getByRole('button', { name: `Mark done: ${title}`, exact: true }).tap();
  await page.tap('#celebrate [data-close]');
  await page.tap('[data-screen=now]');
}

let browser;
const open = [];
async function phone() {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage();
  page.problems = [];
  // People don't tap twice within a third of a second; neither does the test.
  const tap = page.tap.bind(page);
  page.tap = async (selector, options) => {
    if (/close|celebrate|next-|finish|step-done|keep-going|done-for-now|data-screen|add-|frozen|voice-|tell-/.test(selector)) await page.waitForTimeout(370);
    return tap(selector, options);
  };
  page.on('pageerror', (error) => page.problems.push(error.message));
  // A reload counts as done only when the app is showing again, not when the files arrive.
  const reload = page.reload.bind(page);
  page.reload = async (options) => { await reload(options); await page.waitForSelector('main:not([hidden])'); };
  await page.addInitScript(() => localStorage.setItem('momentum.introDone', 'true'));
  page.offline = async (off) => {
    if (off) await context.route('**/api/**', (route) => route.abort());
    else await context.unroute('**/api/**');
  };
  await page.goto(origin);
  await page.waitForSelector('main:not([hidden])');
  open.push(page);
  return page;
}

async function account(page, email, { create = false, password = 'correct-horse' } = {}) {
  await page.tap('#open-settings');
  await page.tap('#account-open');
  await page.fill('#account-email', email);
  await page.fill('#account-password', password);
  await page.tap(create ? '#account-create' : '#account-submit');
}
async function signedIn(page, email, options) {
  await account(page, email, options);
  await page.waitForSelector('#sheet-account', { state: 'hidden' });
  await page.tap('[data-screen=now]');
}
// Told to Atlas in the box on Home, the way a person does it. Where the fake AI gives no list,
// the phone keeps the words as typed.
async function add(page, title) {
  if (!(await page.isVisible('#tell-now-text'))) await page.tap('[data-screen=now]');
  await page.fill('#tell-now-text', title);
  await page.press('#tell-now-text', 'Enter');
  await page.waitForFunction(() => { const field = document.querySelector('#tell-now-text'); return !field.value && !field.readOnly; });
  await page.waitForTimeout(370);
}
// What the AI sends back for typed or spoken words.
const told = (title, step = null, minutes = 1) => ({ title, at: null, due: null, repeat: null, steps: step ? [{ text: step, minutes }] : [] });
const listed = (title, step = null, minutes = 1) => ({ care: false, ask: null, reply: '', tasks: [told(title, step, minutes)] });
// The brief's limit: an edit on one device appears on the other within 10 seconds.
const within10s = (page, selector, expected) => page.waitForFunction(
  ([s, t]) => document.querySelector(s)?.textContent === t, [selector, expected], { timeout: 10_000 });
const settled = (page) => page.waitForTimeout(1500);
const count = (sql) => Number(psql(`select count(*) from ${sql}`));
const tests = [];
const test = (name, run) => tests.push({ name, run });

// ---------- Privacy between accounts ----------

test('One account can never read, change, delete or forge another’s rows', async () => {
  const ids = ['ann@test.dev', 'bob@test.dev'].map((email) => psql(`insert into auth.users (email) values (${quote(email)}) returning id`));
  const [ann, bob] = ids.map((id) => sessionFor(id, 'x').access_token);
  const api = (token, pathname, options = {}) => fetch(`${origin}/api/rest/v1/${pathname}`, {
    method: options.method ?? 'GET',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }), ...options.headers },
    body: options.body && JSON.stringify(options.body),
  });
  const now = new Date().toISOString();
  const common = { created_at: now, updated_at: now };
  const rows = {
    tasks: { ...common, id: crypto.randomUUID(), title: 'Ann’s secret', status: 'open', queue_at: 1 },
    sessions: { ...common, id: crypto.randomUUID(), started_at: now, planned_minutes: 25 },
    parked_thoughts: { ...common, id: crypto.randomUUID(), text: 'Ann’s secret', resolved_as: 'pending' },
  };
  const merge = { prefer: 'resolution=merge-duplicates' };
  for (const [table, row] of Object.entries(rows)) {
    assert.equal((await api(ann, table, { method: 'POST', body: row })).status, 201, table);
    assert.deepEqual(await (await api(bob, table)).json(), [], `Bob reads ${table}`);
    await api(bob, `${table}?id=eq.${row.id}`, { method: 'PATCH', body: { updated_at: now, user_id: ids[1] } });
    await api(bob, `${table}?id=eq.${row.id}`, { method: 'DELETE' });
    const takeover = await api(bob, `${table}?on_conflict=id`, { method: 'POST', headers: merge, body: { ...row, user_id: ids[1] } });
    assert.ok(takeover.status >= 400, `Bob overwrites ${table}: ${takeover.status}`);
    const forged = await api(bob, table, { method: 'POST', body: { ...row, id: crypto.randomUUID(), user_id: ids[0] } });
    assert.ok(forged.status >= 400, `Bob writes as Ann in ${table}: ${forged.status}`);
    assert.ok((await api(null, table)).status >= 400, `no sign-in reads ${table}`);
    assert.equal(count(`public.${table} where id = '${row.id}' and user_id = '${ids[0]}'`), 1, table);
  }
  const bobSees = await (await api(bob, 'rpc/changes_since', { method: 'POST', body: { since: '1970-01-01T00:00:00Z' } })).json();
  assert.deepEqual([bobSees.tasks, bobSees.sessions, bobSees.parked_thoughts], [[], [], []]);
  for (const call of ['rpc/changes_since', 'rpc/delete_account']) {
    assert.ok((await api(null, call, { method: 'POST', body: call.endsWith('since') ? { since: now } : {} })).status >= 400, `no sign-in calls ${call}`);
  }
  await api(bob, 'rpc/delete_account', { method: 'POST', body: {} });
  assert.equal(count(`auth.users where id = '${ids[0]}'`), 1, 'Bob deleting himself must not touch Ann');
  assert.equal(count(`public.tasks where user_id = '${ids[0]}'`), 1);
});

// The circle on a task's row ticks it off; the rest are in its sheet.
const onTasks = async (page, name) => {
  await page.tap('[data-screen=tasks]');
  const [action, title] = [name.slice(0, name.indexOf(': ')), name.slice(name.indexOf(': ') + 2)];
  if (action === 'Mark done') { await page.getByRole('button', { name, exact: true }).tap(); return; }
  await page.locator(`#open-list li:has(.row-title:text-is("${title}")) .task-open`).tap();
  await page.waitForTimeout(400);
  await page.tap(action === 'Delete' ? '#task-delete' : '#task-choose');
};
const smaller = async (page, times = 1) => { for (let i = 0; i < times; i++) await page.tap('#frozen'); };
const cardStep = (page) => page.locator('#card-step').innerText();

test('Tasks made before signing in reach the account and a second phone (14)', async () => {
  const [a, b] = [await phone(), await phone()];
  await add(a, 'Write the report');
  await signedIn(a, 'two@test.dev', { create: true });
  await signedIn(b, 'two@test.dev');
  await within10s(b, '#card-title', 'Write the report');
  await smaller(b);
  await within10s(a, '#card-step', await cardStep(b));
  await add(a, 'Do the dishes');
  await b.tap('[data-screen=tasks]');
  await b.waitForFunction(() => document.querySelectorAll('#open-list li').length === 2, null, { timeout: 10_000 });
  await onTasks(a, 'Mark done: Write the report');
  await a.tap('#celebrate [data-close]');
  await b.waitForFunction(() => document.querySelectorAll('#open-list li').length === 1, null, { timeout: 10_000 });
});

test('Offline work is kept and syncs later (3)', async () => {
  const a = await phone();
  await signedIn(a, 'train@test.dev', { create: true });
  await a.offline(true);
  await add(a, 'Write the report');
  await a.waitForFunction(() => document.querySelector('#card-note').textContent.startsWith('Couldn’t save'));
  await a.press('#start', 'Enter');
  await finishTimed(a);
  await a.waitForTimeout(200);
  await a.reload();                               // closed and reopened while still offline
  await a.offline(false);
  await a.waitForTimeout(6500);
  const mine = `user_id = (select id from auth.users where email = 'train@test.dev')`;
  assert.equal(count(`public.sessions where ${mine} and outcome = 'finished'`), 1);
  assert.equal(count(`public.tasks where ${mine} and status = 'done'`), 1);
});

test('Conflicts: different fields both survive, the later change to one field wins (14)', async () => {
  const [a, b] = [await phone(), await phone()];
  await signedIn(a, 'clash@test.dev', { create: true });
  await add(a, 'Write the report');
  await signedIn(b, 'clash@test.dev');
  await within10s(b, '#card-title', 'Write the report');
  const mine = `public.tasks where user_id = (select id from auth.users where email = 'clash@test.dev')`;

  await a.offline(true); await b.offline(true);
  await smaller(a);
  await a.waitForTimeout(50);
  await smaller(b, 2);
  const newer = await cardStep(b);
  assert.notEqual(newer, await cardStep(a));
  await b.offline(false); await b.waitForTimeout(6500);      // newer arrives first
  await a.offline(false);                                    // then older: it must lose
  await within10s(a, '#card-step', newer);
  await settled(a);
  assert.equal(psql(`select frozen_step from ${mine}`), newer);

  await a.offline(true); await b.offline(true);
  await a.tap('#frozen');                                    // a changes the step
  const fromA = await cardStep(a);
  await onTasks(b, 'Delete: Write the report');              // b deletes the task
  await a.offline(false); await a.waitForTimeout(6500);
  await b.offline(false); await b.waitForTimeout(6500);
  assert.equal(psql(`select status || '|' || coalesce(frozen_step, '') from ${mine}`).split('|')[0], 'done');
  await a.waitForSelector('#card-empty:not([hidden])', { timeout: 10_000 });
  assert.ok(fromA);
});

test('A session running on one phone doesn’t take over the other', async () => {
  const [a, b] = [await phone(), await phone()];
  await signedIn(a, 'focus@test.dev', { create: true });
  await add(a, 'Write the report');
  await a.press('#start', 'Enter');
  await signedIn(b, 'focus@test.dev');
  await within10s(b, '#card-title', 'Write the report');
  await b.reload();
  assert.equal(await b.isVisible('#screen-now'), true);
  await a.reload();
  assert.equal(await a.isVisible('#screen-focus'), true);
});

test('Wrong password, taken email, and another person’s phone are refused', async () => {
  const a = await phone();
  await signedIn(a, 'owner@test.dev', { create: true });
  const b = await phone();
  await account(b, 'owner@test.dev', { password: 'wrong-password' });
  await within10s(b, '#account-error', 'That email and password don’t match.');
  await b.fill('#account-password', 'correct-horse');
  await b.tap('#account-create');
  await within10s(b, '#account-error', 'That email already has an account. Press Sign in.');

  // A phone whose sign-in expired keeps its tasks, and refuses a different account.
  await add(a, 'Owner’s task');
  await settled(a);
  await a.evaluate(() => localStorage.setItem('momentum.auth', 'null'));
  await a.reload();
  await account(a, 'intruder@test.dev', { create: true });
  await within10s(a, '#account-error', 'This phone holds another account’s tasks. Delete them on the You tab first.');
  assert.equal(count(`public.tasks where user_id = (select id from auth.users where email = 'intruder@test.dev')`), 0);
});

test('Sign out clears the phone, and signing in brings everything back', async () => {
  const a = await phone();
  await signedIn(a, 'out@test.dev', { create: true });
  await add(a, 'Write the report');
  await a.tap('#open-settings'); await a.tap('#signout-open'); await a.tap('#signout-yes');
  await a.waitForSelector('#card-empty:not([hidden])');
  await signedIn(a, 'out@test.dev');
  await within10s(a, '#card-title', 'Write the report');
});

test('Delete my data removes the account; another phone can’t bring it back', async () => {
  const [a, b] = [await phone(), await phone()];
  await signedIn(a, 'gone@test.dev', { create: true });
  await add(a, 'Write the report');
  await signedIn(b, 'gone@test.dev');
  await within10s(b, '#card-title', 'Write the report');
  const id = psql(`select id from auth.users where email = 'gone@test.dev'`);

  await a.offline(true);
  await a.tap('#open-settings'); await a.tap('#data summary'); await a.tap('#delete-open'); await a.tap('#delete-yes');
  await within10s(a, '#settings-note', 'Connect to the internet first. Nothing was deleted.');
  await a.offline(false);
  await a.tap('#delete-open'); await a.tap('#delete-yes');
  await a.waitForSelector('#card-empty:not([hidden])');
  await b.tap('#frozen');
  await settled(b);
  assert.equal(count(`auth.users where id = '${id}'`), 0);
  assert.equal(count(`public.tasks where user_id = '${id}'`), 0);
  await b.evaluate(() => {                        // an hour later the access token runs out
    const auth = JSON.parse(localStorage.getItem('momentum.auth'));
    localStorage.setItem('momentum.auth', JSON.stringify({ ...auth, expires_at: 0 }));
  });
  await within10s(b, '#card-note', 'You’ve been signed out. Sign in again on the You tab.');
  assert.equal(await b.locator('#card-title').innerText(), 'Write the report');      // its copy stays
});

test('The status line follows the sync, and a delete erases the words everywhere', async () => {
  const [a, b] = [await phone(), await phone()];
  await signedIn(a, 'burn@test.dev', { create: true });
  await signedIn(b, 'burn@test.dev');
  await a.tap('#open-settings');
  await within10s(a, '#sync-line', 'Synced just now');
  await a.tap('[data-screen=now]');
  await add(a, 'Burn after reading');
  await within10s(b, '#card-title', 'Burn after reading');
  await onTasks(a, 'Delete: Burn after reading');
  await a.waitForTimeout(12_000);
  const mine = `public.tasks where user_id = (select id from auth.users where email = 'burn@test.dev')`;
  assert.equal(psql(`select status || ':' || title from ${mine}`), 'done:');
  await b.waitForFunction(() => document.querySelector('#card-filled').hidden, null, { timeout: 10_000 });
  await a.tap('[data-screen=settings]');
  await a.offline(true);
  await within10s(a, '#sync-line', 'Offline. Saved on this phone; will sync later');
});

// ---------- AI first steps ----------

const RELEASE = fs.readFileSync(path.join(ROOT, 'js/version.js'), 'utf8').match(/VERSION = (\d+)/)[1];
// The same address the app uses, or the test would get its own empty copy of the store.
const stepFor = (page, title) => page.evaluate(async ([wanted, release]) => {
  const store = await import(`./js/store.js?v=${release}`);
  return store.stepOf(store.openTasks().find((task) => task.title === wanted));
}, [title, RELEASE]);
const userId = (email) => psql(`select id from auth.users where email = ${quote(email)}`);
const tokenFor = (email) => sessionFor(userId(email), email).access_token;
const shrinkAs = (token, body) => fetch(`${origin}/api/functions/v1/shrink`, {
  method: 'POST', headers: { apikey: 'test-key', 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body),
});

test('Start over clears the account\'s tasks, keeps you signed in, and touches nobody else', async () => {
  const [a, other] = [await phone(), await phone()];
  await signedIn(other, 'keeps@test.dev', { create: true });
  await add(other, 'Not mine to clear');
  await signedIn(a, 'fresh@test.dev', { create: true });
  await add(a, 'Write the report');
  await a.press('#start', 'Enter'); await finishTimed(a);
  await settled(a); await settled(other);
  const id = userId('fresh@test.dev');
  await a.tap('[data-screen=settings]'); await a.tap('#data summary'); await a.tap('#over-open');
  await Promise.all([a.waitForEvent('load'), a.tap('#over-yes')]);
  await a.waitForSelector('#card-empty:not([hidden])');
  await a.waitForTimeout(6000);                       // a sync later, nothing comes back
  assert.equal(count(`public.tasks where user_id = '${id}'`), 0);
  assert.equal(count(`public.sessions where user_id = '${id}'`), 0);
  assert.equal(count(`auth.users where id = '${id}'`), 1);
  assert.equal(count(`public.tasks where user_id = '${userId('keeps@test.dev')}'`), 1);
  assert.equal(await a.isVisible('#card-empty'), true);
  assert.ok(await a.evaluate(() => localStorage.getItem('momentum.auth')));
});

const VOICE = { care: false, ask: null, reply: 'I wrote down two things. Start with your room.',
  tasks: [told('clean my room.', 'Pick one thing off the floor.'), told('Email Sam', 'Work on the email.', 9)] };

// Added by the server to English input: a fixed sentence, nothing of the person's.
const IN_ENGLISH = 'They said this in English: every title, step and the reply are in English.';

test('AI: what you tell Atlas is saved with the suggested step, and only those words are sent', async () => {
  const a = await phone();
  await signedIn(a, 'ai@test.dev', { create: true });
  ai.answer = () => 500;
  await add(a, 'Private other task');
  await settled(a);
  // The note under the old typing box is gone; the privacy words under You still say it.
  assert.match(await a.locator('#screen-settings').textContent(), /what you tell Atlas, and a task’s name and its steps, also go to an AI service/);
  ai.answer = () => listed('Write the report', 'Open the file and type one heading.', 2);
  ai.calls.length = 0;
  await add(a, 'Write the report');
  assert.equal(await stepFor(a, 'Write the report'), 'Open the file and type one heading.');
  await settled(a);
  assert.match(ai.calls[0].sent.messages[1].content, /^Now: [A-Z][a-z]+day \d{4}-\d\d-\d\dT\d\d:\d\d\n/);       // the time, for reminders
  assert.deepEqual(ai.calls.map((call) => call.sent.messages[1].content.replace(/^Now: .*\n/, '')), [`${IN_ENGLISH}\nWhat they said:\nWrite the report`]);
  assert.equal(ai.calls[0].sent.response_format.json_schema.name, 'task_list');
  assert.equal(ai.calls[0].key, 'Bearer test-groq-key');
  assert.equal(psql(`select first_step || '|' || size_estimate || '|' || coalesce(cue, '-') from public.tasks where title = 'Write the report' and user_id = '${userId('ai@test.dev')}'`),
    'Open the file and type one heading.|2|-');
  // A step asked for on its own: a cue the person never typed is still dropped.
  ai.answer = () => ({ step: 'Open the file.', minutes: 2, cue: 'After coffee' });
  assert.deepEqual(await (await shrinkAs(tokenFor('ai@test.dev'), { title: 'Write the report' })).json(), { step: 'Open the file.', minutes: 2, cue: null });
});

test('AI: a task with no plan walks the stored steps; the AI is asked only at the last one, with only this task\'s steps', async () => {
  const a = await phone();
  await signedIn(a, 'chain@test.dev', { create: true });
  ai.answer = () => 500;                              // no plan: the steps are the phone's own
  await add(a, 'Private other task');
  await add(a, 'Write the report');
  await settled(a);
  await onTasks(a, 'Do this one: Write the report');
  ai.answer = () => ({ step: 'Type one heading.', minutes: 1 });
  ai.calls.length = 0;
  await a.press('#start', 'Enter');
  const walked = [], askedBy = [];
  for (let i = 0; i < 12 && !(await a.isVisible('#finish-more')); i++) {
    await a.waitForTimeout(400);
    walked.push(await a.textContent('#focus-step'));
    askedBy.push(ai.calls.length);
    await a.tap('#step-done');
    await a.waitForTimeout(400);
  }
  assert.ok(walked.length > 1, 'more than one step before “finished?”');
  assert.deepEqual(askedBy, walked.map((_, i) => (i === walked.length - 1 ? 1 : 0)), 'nothing asked for on the way');
  await a.tap('#finish-more');
  await a.waitForFunction(() => document.querySelector('#focus-step').textContent === 'Type one heading.');
  // The app may already be asking for the step after the new one: anything later is about that.
  assert.deepEqual(ai.calls.slice(1).filter((call) => !call.sent.messages[1].content.includes('- Type one heading.')), []);
  assert.equal(ai.calls[0].sent.messages[1].content, `Task: Write the report\nAlready done, in order:\n${walked.map((step) => `- ${step}`).join('\n')}`);
});

test('AI: the Vercel setting sends to Vercel with its own key', async () => {
  const a = await phone();
  await signedIn(a, 'gate@test.dev', { create: true });
  Object.assign(ai.env, { AI_PROVIDER: 'vercel', AI_GATEWAY_API_KEY: 'test-gateway-key' });
  ai.answer = () => listed('Write the report', 'Open the file.');
  ai.calls.length = 0;
  await add(a, 'Write the report');
  assert.equal(ai.calls[0].url, 'https://ai-gateway.vercel.sh/v1/chat/completions');
  assert.equal(ai.calls[0].key, 'Bearer test-gateway-key');
  assert.equal(ai.calls[0].sent.model, 'anthropic/claude-haiku-5.5');
  delete ai.env.AI_PROVIDER;
});

test('AI: bad answers, rate limits and errors fall back to a standard step', async () => {
  const a = await phone();
  await signedIn(a, 'bad@test.dev', { create: true });
  // A step asked for on its own, as the timer does for the next one.
  const token = tokenFor('bad@test.dev');
  const bad = ['not json', { step: 'Work on the report.', minutes: 3 }, { step: 'This step has far too many words in it to ever pass here today.', minutes: 3 },
    { step: 'Open the file.', minutes: 45 }, {}, 429, 500];
  for (const answer of bad) {
    ai.answer = () => answer;
    const given = await (await shrinkAs(token, { title: 'Write the report' })).json();
    assert.ok(!given.step, `${JSON.stringify(answer)} gave “${given.step}”`);
  }
  const log = psql(`select string_agg(status, ',' order by created_at) from public.ai_requests where user_id = '${userId('bad@test.dev')}'`);
  assert.equal(log, 'invalid,invalid,invalid,invalid,invalid,rate_limited,error_500');

  // And through the box.
  const spoiled = ['not json', listed('Write the report 1', 'Work on the report.'), listed('Write the report 2', 'This step has far too many words in it to ever pass here today.'), {}, 429, 500];
  for (const [index, answer] of spoiled.entries()) {
    ai.answer = () => answer;
    await add(a, `Write the report ${index}`);
    assert.equal(await stepFor(a, `Write the report ${index}`), 'Open the document and type the title.');
  }

  let tries = 0;                                        // one broken answer is tried again
  ai.answer = () => (tries++ ? listed('Write again', 'Open the file.') : 'not json');
  await add(a, 'Write again');
  assert.equal(await stepFor(a, 'Write again'), 'Open the file.');
  assert.equal(tries, 2);
});

// The brief: “Never block capture on the AI.”
test('AI: a very slow answer doesn’t hold the task up; the plan lands later, never on the task being worked on', async () => {
  const a = await phone();
  await signedIn(a, 'slow@test.dev', { create: true });
  const PHONE_STEP = 'Open the document and type the title.';
  const plan = (title) => ({ care: false, ask: null, reply: '', tasks: [{ title, at: null, due: null, repeat: null,
    steps: [{ text: 'Write the first line.', minutes: 3 }, { text: 'Send it to them.', minutes: 2 }] }] });
  const send = async (title) => {
    ai.answer = () => plan(title);
    await a.fill('#tell-now-text', title);
    await a.press('#tell-now-text', 'Enter');
    await a.waitForFunction(() => document.querySelector('#tell-now-text').value === '', null, { timeout: 6000 })
      .catch(() => assert.fail('not on the list 6 s after Enter: it waits for the AI'));
  };
  ai.delay = 8000;
  try {
    await send('Write the report');
    assert.equal(await a.locator('#card-step').innerText(), PHONE_STEP);
    await a.waitForFunction(() => document.querySelector('#card-step').textContent === 'Write the first line.', null, { timeout: 9000 });
    assert.equal(await a.locator('#atlas-line').innerText(), 'Here’s the plan.');

    await send('Write the plan');
    await a.evaluate(async (release) => {
      const store = await import(`./js/store.js?v=${release}`);
      store.startSession(store.openTasks().find((task) => task.title === 'Write the plan'), 5);
    }, RELEASE);
    await a.waitForTimeout(6000);
    assert.equal(await stepFor(a, 'Write the plan'), PHONE_STEP);
  } finally {
    await a.waitForTimeout(1000);                       // let the late answer land before the next test
    ai.delay = 0;
  }
});

test('AI: a typed ramble becomes a tidy list, and only those words are sent', async () => {
  const a = await phone();
  await signedIn(a, 'voice@test.dev', { create: true });
  await add(a, 'Private other task');
  await settled(a);
  Object.assign(ai.env, { AI_GATEWAY_API_KEY: 'test-gateway-key' });
  ai.answer = (user, kind) => (kind === 'task_list' ? VOICE : 500);
  await a.tap('#tell-now button');                  // empty, so the circle talks
  await a.tap('#voice-typed', { timeout: 2000 }).catch(() => {});      // already typing if there is no microphone
  ai.calls.length = 0;
  await a.fill('#voice-text', 'uh my room and sam needs an email');
  await a.tap('#voice-form button[type=submit]');
  await a.waitForSelector('#voice-list li');
  assert.deepEqual(await a.locator('#voice-list .row-title').allInnerTexts(), ['Clean my room', 'Email Sam']);
  assert.equal(await a.locator('#voice-line').innerText(), 'I wrote down two things. Start with your room.');
  assert.deepEqual(ai.calls.map((call) => call.sent.messages[1].content.replace(/^Now: .*\n/, '')), [`${IN_ENGLISH}\nWhat they said:\nuh my room and sam needs an email`]);
  assert.ok(!ai.calls.some((call) => call.url.endsWith('/speech-model')), 'typed words were read aloud');
  assert.equal(await stepFor(a, 'Clean my room'), 'Pick one thing off the floor.');
  assert.notEqual(await stepFor(a, 'Email Sam'), 'Work on the email.');       // a vague step is thrown away
});

test('AI: a recording is written down, answered and spoken; rule breakers and strangers get nothing', async () => {
  const { validateVoice } = shrinkFunction;
  assert.equal(validateVoice('not json'), null);
  assert.deepEqual(validateVoice(JSON.stringify({ care: true, tasks: [{ title: 'x' }], reply: 'y' })), { care: true });
  assert.equal(validateVoice(JSON.stringify({ tasks: [{ title: 'Tidy' }], reply: 'You are lazy, tidy now.' })).reply, '');
  assert.equal(validateVoice(JSON.stringify({ tasks: [], reply: 'Hello.' })).reply, '');

  psql(`insert into auth.users (email) values ('talk@test.dev')`);
  const token = tokenFor('talk@test.dev');
  Object.assign(ai.env, { AI_GATEWAY_API_KEY: 'test-gateway-key' });
  ai.answer = () => VOICE;
  ai.heard = 'clean my room and email Sam';
  ai.calls.length = 0;
  const answer = await (await shrinkAs(token, { mode: 'voice', audio: 'c291bmQ=', type: 'audio/mp4' })).json();
  assert.equal(answer.text, ai.heard);
  assert.deepEqual(answer.tasks.map((task) => task.title), ['Clean my room', 'Email Sam']);
  assert.equal(answer.audio, 'bXAz');
  assert.deepEqual(ai.calls.map((call) => new URL(call.url).pathname.split('/').at(-1)), ['transcription-model', 'completions', 'speech-model']);
  const spoken = ai.calls.at(-1);
  assert.equal(spoken.model, 'mistral/voxtral-mini-tts-3.1');
  assert.deepEqual([spoken.sent.voice, spoken.sent.outputFormat], ['voice_478', 'mp3']);
  ai.heard = '';
  assert.deepEqual(await (await shrinkAs(token, { mode: 'voice', audio: 'c291bmQ=', type: 'audio/mp4' })).json(), { text: '', tasks: [], reply: '' });

  ai.calls.length = 0;
  assert.equal((await shrinkAs(token, { mode: 'voice', audio: 'x'.repeat(2_600_000), type: 'audio/mp4' })).status, 413);
  assert.equal((await shrinkAs(token, { mode: 'voice', audio: 'eA==', type: 'video/mp4' })).status, 400);
  assert.equal((await shrinkAs(token, { mode: 'coach', message: 'help' })).status, 400);
  for (const stranger of [null, 'test-key']) assert.equal((await shrinkAs(stranger, { mode: 'voice', text: 'x' })).status, 401);
  assert.equal(ai.calls.length, 0);
  assert.doesNotMatch(psql(`select string_agg(r::text, ' ') from public.ai_requests r where user_id = '${userId('talk@test.dev')}'`), /room|Sam/);
});

test('AI: signed out gets a standard step and nothing is sent', async () => {
  const a = await phone();
  ai.calls.length = 0;
  await add(a, 'Write the report');
  assert.equal(await a.locator('#card-step').innerText(), 'Open the document and type the title.');
  assert.equal(ai.calls.length, 0);
  for (const token of [null, 'test-key', 'sb_publishable_anything']) {
    assert.equal((await shrinkAs(token, { title: 'x' })).status, 401);
  }
  assert.equal(ai.calls.length, 0);
});

test('AI: 150 a day per person; the log holds no task text and can’t be erased', async () => {
  psql(`insert into auth.users (email) values ('cap@test.dev'), ('nosy@test.dev')`);
  const token = tokenFor('cap@test.dev');
  ai.answer = () => ({ step: 'Open the file.', minutes: 1 });
  ai.calls.length = 0;
  assert.equal((await shrinkAs(token, { title: 'Very secret title' })).status, 200);
  const rest = (who, method) => fetch(`${origin}/api/rest/v1/ai_requests?id=not.is.null`, { method, headers: { authorization: `Bearer ${who}` } });
  assert.doesNotMatch(await (await rest(token, 'GET')).text(), /secret/);
  assert.deepEqual(await (await rest(tokenFor('nosy@test.dev'), 'GET')).json(), []);
  assert.ok((await rest(token, 'DELETE')).status >= 400);
  psql(`insert into public.ai_requests (user_id, kind, provider, model, latency_ms, status)
        select '${userId('cap@test.dev')}', 'shrink', 'groq', 'm', 1, 'ok' from generate_series(1, 149)`);
  assert.equal((await shrinkAs(token, { title: 'x' })).status, 429);
  assert.equal(ai.calls.length, 1);
});

test('AI: deleting an account and signing up again doesn’t reset the day’s limit', async () => {
  psql(`insert into auth.users (email) values ('again@test.dev')`);
  ai.answer = () => ({ step: 'Open the file.', minutes: 1 });
  assert.equal((await shrinkAs(tokenFor('again@test.dev'), { title: 'x' })).status, 200);
  psql(`insert into public.ai_requests (user_id, email_hash, kind, provider, model, latency_ms, status)
        select user_id, email_hash, 'shrink', 'groq', 'm', 1, 'ok' from public.ai_requests, generate_series(1, 149)
        where user_id = '${userId('again@test.dev')}'`);
  psql(`delete from auth.users where email = 'again@test.dev'`);
  psql(`insert into auth.users (email) values ('again@test.dev')`);
  const answer = await shrinkAs(tokenFor('again@test.dev'), { title: 'x' });
  assert.equal(answer.status, 429);
  assert.equal((await answer.json()).error, 'daily_limit');       // the new account can't see the old rows, so no time is given
});

test('AI: calls made at the same moment can’t slip past the limit, and the log can’t be faked', async () => {
  psql(`insert into auth.users (email) values ('burst@test.dev')`);
  const token = tokenFor('burst@test.dev');
  psql(`insert into public.ai_requests (user_id, kind, provider, model, latency_ms, status)
        select '${userId('burst@test.dev')}', 'shrink', 'groq', 'm', 1, 'ok' from generate_series(1, 145)`);
  const statuses = await Promise.all(Array.from({ length: 20 }, () => shrinkAs(token, { title: 'x' }).then((r) => r.status)));
  assert.equal(statuses.filter((status) => status === 429).length, 15, statuses.join());
  const fake = await fetch(`${origin}/api/rest/v1/ai_requests`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'shrink', provider: 'groq', model: 'm', latency_ms: 1, status: 'ok' }),
  });
  assert.ok(fake.status >= 400, `a made-up row was accepted: ${fake.status}`);
});

// ---------- The help chat ----------

const HELP_DRAFT = 'Subject: Two more days?\n\nHi Sam,\nCould I send it on Friday?';

test('AI: the help chat sends only the task, its step and the chat; strangers get nothing and no words are logged', async () => {
  const { validateHelp } = shrinkFunction;
  assert.equal(validateHelp('not json'), null);
  assert.deepEqual(validateHelp(JSON.stringify({ care: true, reply: 'x', draft: 'y' })), { care: true });
  assert.deepEqual(validateHelp(JSON.stringify({ reply: 'Here it is!', draft: 'Subject: Hi\r\n\r\n\r\n\r\nBye' })), { reply: 'Here it is.', draft: 'Subject: Hi\n\nBye' });
  assert.deepEqual(validateHelp(JSON.stringify({ reply: 'You are lazy.', draft: 'A list' })), { reply: '', draft: 'A list' });
  assert.equal(validateHelp(JSON.stringify({ reply: '', draft: null })), null);
  assert.equal(validateHelp(JSON.stringify({ reply: '', draft: 'y'.repeat(9000) })).draft.length, 4000);

  psql(`insert into auth.users (email) values ('chat@test.dev')`);
  const token = tokenFor('chat@test.dev');
  const ask = async (body) => {
    const answer = await shrinkAs(token, { mode: 'help', title: 'Secret plan', step: 'Open the file.', ...body });
    return [answer.status, await answer.json()];
  };
  const endpoints = () => ai.calls.map((call) => new URL(call.url).pathname.split('/').at(-1));
  Object.assign(ai.env, { AI_GATEWAY_API_KEY: 'test-gateway-key' });

  ai.answer = () => ({ care: false, reply: 'Who is it for?', draft: null });
  ai.calls.length = 0;
  const history = Array.from({ length: 20 }, (_, i) => ({ from: i % 2 ? 'you' : 'ai', text: `turn ${i}` }));
  assert.deepEqual(await ask({ text: 'for Zed', history }), [200, { reply: 'Who is it for?', draft: null }]);
  assert.equal(ai.calls[0].sent.response_format.json_schema.name, 'task_help');
  const turns = ai.calls[0].sent.messages.slice(1);
  assert.deepEqual(turns[0], { role: 'user', content: 'Task: Secret plan\nThe step they are on: Open the file.\nHelp me with this.' });
  assert.equal(turns.length, 14, 'the task, the last 12 of the chat, and the new message');
  assert.deepEqual(turns[1], { role: 'assistant', content: 'turn 8' });
  assert.deepEqual(turns[2], { role: 'user', content: 'turn 9' });
  assert.deepEqual(turns.at(-1), { role: 'user', content: 'for Zed' });

  ai.calls.length = 0;                              // a very long chat is cut from the old end
  await ask({ text: 'for Zed', history: Array.from({ length: 12 }, (_, i) => ({ from: 'you', text: `${i} `.padEnd(6000, 'x') })) });
  assert.deepEqual(ai.calls[0].sent.messages.slice(2, -1).map((turn) => turn.content.split(' ')[0]), ['9', '10', '11']);

  // Spoken: written down, answered, and only the reply is read out, never the draft.
  ai.answer = () => ({ care: false, reply: 'Here it is.', draft: HELP_DRAFT });
  ai.heard = 'make it shorter';
  ai.calls.length = 0;
  assert.deepEqual(await ask({ audio: 'c291bmQ=', type: 'audio/webm' }), [200, { heard: 'make it shorter', reply: 'Here it is.', draft: HELP_DRAFT, audio: 'bXAz' }]);
  assert.deepEqual(endpoints(), ['transcription-model', 'completions', 'speech-model']);
  assert.equal(ai.calls.at(-1).sent.text, 'Here it is.');
  ai.calls.length = 0;
  assert.equal((await ask({ audio: 'c291bmQ=', type: 'audio/webm', speak: false }))[1].audio, undefined);
  assert.deepEqual(endpoints(), ['transcription-model', 'completions']);
  ai.heard = '';
  ai.calls.length = 0;
  assert.deepEqual(await ask({ audio: 'c291bmQ=', type: 'audio/webm' }), [200, { heard: '', reply: '', draft: null }]);
  assert.deepEqual(endpoints(), ['transcription-model']);
  ai.answer = () => ({ care: true, reply: 'x', draft: 'y' });
  assert.deepEqual(await ask({ text: 'hmm' }), [200, { care: true }]);

  // When the AI can't answer, spoken words still come back, so they aren't lost.
  ai.answer = () => 500;
  ai.heard = 'make it shorter';
  assert.deepEqual(await ask({ audio: 'c291bmQ=', type: 'audio/webm' }), [200, { failed: true, heard: 'make it shorter' }]);
  assert.deepEqual(await (await shrinkAs(token, { mode: 'voice', audio: 'c291bmQ=', type: 'audio/mp4' })).json(), { failed: true, text: 'make it shorter' });
  assert.equal((await ask({ text: 'hmm' }))[0], 502);
  ai.answer = () => 429;
  assert.equal((await ask({ text: 'hmm' }))[0], 503, 'a busy AI is not the daily limit');

  ai.calls.length = 0;
  assert.equal((await shrinkAs(token, { mode: 'help', text: 'x' })).status, 400, 'no task');
  assert.equal((await ask({ audio: 'eA==', type: 'video/mp4' }))[0], 400);
  assert.equal((await ask({ audio: 'x'.repeat(2_600_000), type: 'audio/webm' }))[0], 413);
  for (const stranger of [null, 'test-key']) assert.equal((await shrinkAs(stranger, { mode: 'help', title: 'x' })).status, 401);
  assert.equal(ai.calls.length, 0);
  assert.doesNotMatch(psql(`select string_agg(r::text, ' ') from public.ai_requests r where user_id = '${userId('chat@test.dev')}'`), /Secret|Zed|shorter|Subject|Sam/);
});

test('AI: a help chat goes through the real function, stays on this phone, and goes at sign-out', async () => {
  const a = await phone();
  await signedIn(a, 'helped@test.dev', { create: true });
  // The first request of a chat holds only the task.
  ai.answer = (user, kind) => {
    if (kind === 'task_list') return listed('Email Sam', 'Open a new email.');
    if (kind !== 'task_help') return { step: 'Open a new email.', minutes: 1 };
    return ai.calls.at(-1).sent.messages.length === 2 ? { care: false, reply: 'Who is it for?', draft: null } : { care: false, reply: 'Here’s a draft.', draft: HELP_DRAFT };
  };
  await add(a, 'Email Sam');
  await settled(a);
  ai.calls.length = 0;
  await a.tap('#help-now');
  await a.locator('#help-chat li.ai', { hasText: 'Who is it for?' }).waitFor();
  await a.fill('#help-text', 'Sam, about Zanzibar');
  await a.tap('#help-send');
  await a.locator('#help-chat .draft').waitFor();
  assert.equal(await a.locator('#help-chat .draft-text').textContent(), HELP_DRAFT);
  assert.deepEqual(ai.calls.at(-1).sent.messages.slice(1).map((turn) => turn.content),
    ['Task: Email Sam\nThe step they are on: Open a new email.\nHelp me with this.', 'Who is it for?', 'Sam, about Zanzibar']);
  await a.tap('#help-close');
  await settled(a);
  const saved = ['tasks', 'sessions', 'parked_thoughts', 'ai_requests']
    .map((table) => psql(`select coalesce(string_agg(r::text, ' '), '') from public.${table} r where user_id = '${userId('helped@test.dev')}'`)).join(' ');
  assert.match(saved, /Email Sam/);
  assert.doesNotMatch(saved, /Zanzibar|Who is it for|Two more days/, 'no words of the chat are stored online');

  const b = await phone();
  await signedIn(b, 'helped@test.dev');
  await within10s(b, '#card-title', 'Email Sam');
  await b.tap('#help-now');
  await b.locator('#help-chat li.ai', { hasText: 'Who is it for?' }).waitFor();
  assert.equal(await b.locator('#help-chat li').count(), 1, 'the other phone starts a chat of its own');

  await a.tap('#open-settings'); await a.tap('#signout-open');
  await within10s(a, '#signout-text', 'This removes the copy on this phone, with your help chats. Your account keeps your tasks and history.');
  await a.tap('#signout-yes');
  await a.waitForSelector('#card-empty:not([hidden])');
  assert.doesNotMatch(await a.evaluate(() => Object.values(localStorage).join()), /Zanzibar|Who is it for/);
});

test('Oversized rows are refused by the database', async () => {
  psql(`insert into auth.users (email) values ('big@test.dev')`);
  const put = (extra) => fetch(`${origin}/api/rest/v1/sessions`, {
    method: 'POST', headers: { authorization: `Bearer ${tokenFor('big@test.dev')}`, 'content-type': 'application/json' },
    body: JSON.stringify({ id: require('node:crypto').randomUUID(), started_at: new Date().toISOString(), planned_minutes: 25,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...extra }),
  });
  assert.equal((await put({ theme: 'dark' })).status, 201);
  assert.ok((await put({ device_type: 'x'.repeat(100_000) })).status >= 400);
});

test('A running timer closes when its task is ticked off on the other phone', async () => {
  const [a, b] = [await phone(), await phone()];
  await signedIn(a, 'timer-two@test.dev', { create: true });
  await signedIn(b, 'timer-two@test.dev');
  await add(a, 'Write the report');
  await within10s(b, '#card-title', 'Write the report');
  await a.press('#start', 'Enter');
  await a.waitForSelector('#screen-focus:not([hidden])');
  await settled(a);
  await onTasks(b, 'Mark done: Write the report');
  await a.waitForSelector('#screen-now:not([hidden])', { timeout: 12_000 });
  assert.match(await a.locator('#card-note').innerText(), /other phone/);
});

test('The first visit’s free try: a short recording is written down without an account, and the cap holds', async () => {
  const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role: 'service_role', exp: Math.floor(Date.now() / 1000) + 600 })}`;
  const service = `${head}.${crypto.createHmac('sha256', SECRET).update(head).digest('base64url')}`;
  Object.assign(ai.env, { AI_GATEWAY_API_KEY: 'test-gateway-key', SUPABASE_SERVICE_ROLE_KEY: service });
  ai.heard = 'Send Sam the deck';
  ai.calls.length = 0;
  const attempt = async (from, body) => {
    const response = await shrinkFunction.handle(new Request(`${origin}/api/functions/v1/shrink`, { method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': from }, body: JSON.stringify({ mode: 'try', audio: 'c291bmQ=', type: 'audio/mp4', ...body }) }));
    return [response.status, await response.json()];
  };
  for (let i = 0; i < 3; i++) assert.deepEqual(await attempt('203.0.113.5'), [200, { text: 'Send Sam the deck' }]);
  assert.deepEqual(await attempt('203.0.113.5'), [429, { error: 'no_tries_left' }]);
  assert.equal((await attempt('203.0.113.9'))[0], 200, 'another connection has its own tries');
  assert.equal((await attempt('203.0.113.9', { audio: 'a'.repeat(400_001) }))[0], 413);
  assert.equal((await attempt('203.0.113.9', { type: 'text/plain' }))[0], 400);
  assert.deepEqual([...new Set(ai.calls.map((call) => call.url.split('/').at(-1)))], ['transcription-model'], 'nothing but writing it down');
  assert.equal(count(`public.trial_mic where who like '%203.0.113%'`), 0, 'no address is stored');
  assert.throws(() => psql(`set role anon; select public.trial_reserve('x')`), /permission denied/);
  assert.throws(() => psql('set role authenticated; select * from public.trial_mic'), /permission denied/);
  psql(`insert into public.trial_mic (who) select 'x' || n from generate_series(1, 200) n`);
  assert.equal((await attempt('198.51.100.1'))[0], 429, 'the ceiling for everyone together');
  psql('delete from public.trial_mic');
  delete ai.env.SUPABASE_SERVICE_ROLE_KEY;
});

test('Reminders: each person saves only their own phone, only at a real push service, and a due one goes out once', async () => {
  const [ann, bob] = ['rem-ann@test.dev', 'rem-bob@test.dev'].map((email) => psql(`insert into auth.users (email) values (${quote(email)}) returning id`));
  const as = (id, sql) => psql(`set role authenticated; set request.jwt.claims = '{"sub":"${id}"}'; ${sql}`);
  const server = (sql) => psql(`set role service_role; ${sql}`);
  const save = (endpoint) => `select public.save_push('${endpoint}', 'k', 'a', true, 'Europe/Amsterdam', null, true)`;
  as(ann, save('https://web.push.apple.com/one'));
  assert.throws(() => as(ann, save('https://evil.example.com/one')), /check/i);
  assert.equal(as(bob, 'select count(*) from public.push_subscriptions'), '0');
  assert.throws(() => as(bob, 'select * from public.notices'), /permission denied/);
  assert.throws(() => as(bob, 'select public.claim_notices()'), /permission denied/);
  as(bob, save('https://web.push.apple.com/one'));            // the same phone, now Bob's
  assert.equal(count(`public.push_subscriptions where user_id = '${ann}'`), 0);
  psql(`insert into public.tasks (id, user_id, title, status, queue_at, created_at, updated_at, remind_at)
    values (gen_random_uuid(), '${bob}', 'Call mum', 'open', 1, now(), now(), now() - interval '1 minute'),
      (gen_random_uuid(), '${bob}', 'Too late', 'open', 2, now(), now(), now() - interval '2 hours')`);
  assert.equal(server(`select kind || ' ' || title from public.claim_notices() where user_id = '${bob}'`), 'at Call mum');
  assert.equal(server(`select count(*) from public.claim_notices() where user_id = '${bob}'`), '0');
  // The sender must be able to read the phones, and to give a claim back after a failed send.
  assert.equal(server(`select count(*) from public.push_subscriptions where user_id = '${bob}'`), '1');
  server(`delete from public.notices where user_id = '${bob}'`);
  psql(`delete from auth.users where id in ('${ann}', '${bob}')`);
});

test('Reminders: a repeat comes round again unticked, and the morning message skips what is for a later day', async () => {
  const [cat] = ['rem-cat@test.dev'].map((email) => psql(`insert into auth.users (email) values (${quote(email)}) returning id`));
  const as = (id, sql) => psql(`set role authenticated; set request.jwt.claims = '{"sub":"${id}"}'; ${sql}`);
  const server = (sql) => psql(`set role service_role; ${sql}`);
  const claimed = () => server(`select string_agg(kind || ' ' || title, ', ' order by kind, title) from public.claim_notices() where user_id = '${cat}'`);
  // The morning message is set to one minute ago, in the phone's own time.
  const morning = psql(`select to_char(now() at time zone 'Europe/Amsterdam' - interval '1 minute', 'HH24:MI')`);
  as(cat, `select public.save_push('https://web.push.apple.com/cat', 'k', 'a', true, 'Europe/Amsterdam', '${morning}', false)`);
  const add = (title, more = {}) => {
    const row = { queue_at: '1', ...more };
    psql(`insert into public.tasks (id, user_id, title, status, created_at, updated_at, ${Object.keys(row).join(', ')})
      values (gen_random_uuid(), '${cat}', '${title}', 'open', now(), now(), ${Object.values(row).join(', ')})`);
  };
  add('Pills', { remind_at: `now() - interval '3 days' - interval '1 minute'`, repeat_rule: `'daily'` });
  add('Gym', { remind_at: `now() - interval '2 days' - interval '1 minute'`, repeat_rule: `'weekly'` });
  add('Rent', { deadline: `now() + interval '3 days'`, repeat_rule: `'monthly'` });
  add('Dentist', { remind_at: `now() + interval '5 days'` });
  add('Old note');
  add('Pitch', { deadline: `now() + interval '6 days'` });
  assert.equal(claimed(), 'at Pills, morning Pitch', 'today’s turn of the daily one, not the weekly one of another day');
  assert.equal(claimed(), '', 'once a day');
  psql(`update public.tasks set status = 'done' where user_id = '${cat}' and title = 'Pills'`);
  server(`delete from public.notices where user_id = '${cat}'`);
  assert.equal(claimed(), 'morning Pitch', 'not the rent or the dentist, which are for later');
  psql(`update public.tasks set status = 'done' where user_id = '${cat}' and title = 'Pitch'`);
  server(`delete from public.notices where user_id = '${cat}'`);
  assert.equal(claimed(), 'morning Old note');
  add('Passport', { deadline: `now() + interval '180 days'` });
  server(`delete from public.notices where user_id = '${cat}'`);
  assert.equal(claimed(), 'morning Old note', 'a date months away doesn’t jump the queue');
  add('Deck', { deadline: `now()`, remind_at: `now() + interval '2 hours'` });
  server(`delete from public.notices where user_id = '${cat}'`);
  assert.equal(claimed(), 'morning Deck', 'due today is named, with a reminder still to come');
  psql(`delete from auth.users where id = '${cat}'`);
});

test('Reminders: a timer that runs out unseen sends one message, and one more for added time', async () => {
  const [dee] = ['rem-dee@test.dev'].map((email) => psql(`insert into auth.users (email) values (${quote(email)}) returning id`));
  const as = (sql) => psql(`set role authenticated; set request.jwt.claims = '{"sub":"${dee}"}'; ${sql}`);
  const server = (sql) => psql(`set role service_role; ${sql}`);
  const claimed = () => server(`select string_agg(kind || ' ' || title || ': ' || step, ', ') from public.claim_notices() where user_id = '${dee}'`);
  const save = (more = '') => as(`select public.save_push('https://web.push.apple.com/dee', 'k', 'a', true, 'Europe/Amsterdam', null, false${more})`);
  save();                                              // the seven things an older app sends
  assert.equal(server(`select timer::text || monday::text from public.push_subscriptions where user_id = '${dee}'`), 'truetrue');
  psql(`insert into public.tasks (id, user_id, title, status, queue_at, created_at, updated_at) values (gen_random_uuid(), '${dee}', 'Deck', 'open', 1, now(), now())`);
  const task = psql(`select id from public.tasks where user_id = '${dee}'`);
  const start = (ago, planned = 5, more = {}) => {
    psql(`delete from public.sessions where user_id = '${dee}'`);
    const row = { started_at: `now() - interval '${ago}'`, planned_minutes: planned, ...more };
    psql(`insert into public.sessions (id, user_id, task_id, step, created_at, updated_at, ${Object.keys(row).join(', ')})
      values (gen_random_uuid(), '${dee}', '${task}', 'Write the problem.', now(), now(), ${Object.values(row).join(', ')})`);
  };
  start('3 minutes');
  assert.equal(claimed(), '', 'still running');
  start('5 minutes 5 seconds');
  assert.equal(claimed(), '', 'the app gets a moment to say it saw the end');
  start('6 minutes');
  assert.equal(claimed(), 'timer Deck: Write the problem.');
  assert.equal(claimed(), '', 'once');
  psql(`update public.sessions set started_at = now() - interval '9 minutes', planned_minutes = 8 where user_id = '${dee}'`);
  assert.equal(claimed(), 'timer Deck: Write the problem.', 'more time makes a new end');
  start('6 minutes', 5, { seen_end: true });
  assert.equal(claimed(), '', 'seen in the app');
  start('6 minutes', 5, { ended_at: 'now()' });
  assert.equal(claimed(), '', 'stopped');
  start('30 minutes');
  assert.equal(claimed(), '', 'too long ago to matter');
  save(', false, true');
  start('6 minutes');
  assert.equal(claimed(), '', 'switched off');
  save();                                              // an older app on the same phone
  assert.equal(server(`select timer::text || monday::text from public.push_subscriptions where user_id = '${dee}'`), 'falsetrue', 'its choice is kept');
  psql(`delete from auth.users where id = '${dee}'`);
});

test('Reminders: a Monday after three quiet days gets one message, in place of the morning one', async () => {
  const [eve] = ['rem-eve@test.dev'].map((email) => psql(`insert into auth.users (email) values (${quote(email)}) returning id`));
  const as = (sql) => psql(`set role authenticated; set request.jwt.claims = '{"sub":"${eve}"}'; ${sql}`);
  const server = (sql) => psql(`set role service_role; ${sql}`);
  const claimed = () => server(`select string_agg(kind || ' ' || title, ', ') from public.claim_notices() where user_id = '${eve}'`);
  const again = () => server(`delete from public.notices where user_id = '${eve}'`);
  const morning = psql(`select to_char(now() at time zone 'Europe/Amsterdam' - interval '1 minute', 'HH24:MI')`);
  const save = (time, more = '') => as(`select public.save_push('https://web.push.apple.com/eve', 'k', 'a', true, 'Europe/Amsterdam', ${time}, false${more})`);
  const add = (title, ago) => psql(`insert into public.tasks (id, user_id, title, status, queue_at, created_at, updated_at)
    values (gen_random_uuid(), '${eve}', '${title}', 'open', 1, now() - interval '${ago}', now() - interval '${ago}')`);
  const real = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'schema.sql'), 'utf8')
    .match(/create or replace function public\.claim_notices\(\)[\s\S]*?\n\$\$;/)[0];
  // The test can't pick the day of the week: for its length, every day is a Monday and nine is a minute ago.
  psql(real.replace('extract(isodow from p.local) = 1', 'true').replace("time '09:00'", `time '${morning}'`));
  try {
    save('null');
    add('Pitch', '4 days');
    assert.equal(claimed(), 'monday Pitch', 'at nine, with no morning message set');
    assert.equal(claimed(), '', 'once');
    again();
    save(`'${morning}'`);
    assert.equal(claimed(), 'monday Pitch', 'not a morning message as well');
    add('New thing', '1 hour');
    assert.equal(claimed(), '', 'already had today’s');
    again();
    assert.equal(claimed(), 'morning Pitch', 'something was added, so it isn’t quiet');
    psql(`delete from public.tasks where user_id = '${eve}' and title = 'New thing'`);
    again();
    save(`'${morning}'`, ', true, false');
    assert.equal(claimed(), 'morning Pitch', 'switched off');
  } finally {
    psql(real);
    psql(`delete from auth.users where id = '${eve}'`);
  }
});


test('Reminders: at six, one message about what is still open when nothing was done that day, and quiet after three with no answer', async () => {
  const [fay] = ['rem-fay@test.dev'].map((email) => psql(`insert into auth.users (email) values (${quote(email)}) returning id`));
  const as = (sql) => psql(`set role authenticated; set request.jwt.claims = '{"sub":"${fay}"}'; ${sql}`);
  const server = (sql) => psql(`set role service_role; ${sql}`);
  const claimed = () => server(`select string_agg(kind || ' ' || title || case when ref like '%|last' then ' (last)' else '' end, ', ')
    from public.claim_notices() where user_id = '${fay}'`);
  // The next evening: what was sent is a day older, and under another day's name.
  const nextDay = () => psql(`update public.notices set sent_at = sent_at - interval '1 day', ref = ref || '-' || gen_random_uuid() where user_id = '${fay}'`);
  const save = (nudge) => as(`select public.save_push('https://web.push.apple.com/fay', 'k', 'a', true, 'Europe/Amsterdam', null, ${nudge}, false, false)`);
  const add = (title, ago) => psql(`insert into public.tasks (id, user_id, title, status, queue_at, created_at, updated_at)
    values (gen_random_uuid(), '${fay}', '${title}', 'open', 1, now() - interval '${ago}', now() - interval '${ago}')`);
  const real = fs.readFileSync(path.join(__dirname, '..', 'supabase', 'schema.sql'), 'utf8')
    .match(/create or replace function public\.claim_notices\(\)[\s\S]*?\n\$\$;/)[0];
  // The test can't pick the hour: for its length, it is always six.
  psql(real.replace('extract(hour from p.local) = 18', 'true'));
  try {
    save(true);
    add('Just added', '1 hour');
    assert.equal(claimed(), '', 'a task added a moment ago is left alone');
    psql(`delete from public.tasks where user_id = '${fay}'`);
    add('Pitch', '5 days');
    assert.equal(claimed(), 'nudge Pitch');
    assert.equal(claimed(), '', 'once a day');
    nextDay();
    assert.equal(claimed(), 'nudge Pitch', 'the second evening');
    nextDay();
    assert.equal(claimed(), 'nudge Pitch (last)', 'the third says it is the last');
    nextDay();
    assert.equal(claimed(), '', 'then quiet');
    add('Call Sam', '5 hours');
    assert.equal(claimed(), 'nudge Pitch', 'they are back');
    nextDay();
    psql(`update public.tasks set substeps = '[{"text":"Open it.","done":true}]', updated_at = now() where user_id = '${fay}' and title = 'Pitch'`);
    assert.equal(claimed(), '', 'a step ticked today');
    psql(`update public.tasks set updated_at = now() - interval '2 days' where user_id = '${fay}' and title = 'Pitch'`);
    const task = psql(`select id from public.tasks where user_id = '${fay}' and title = 'Pitch'`);
    psql(`insert into public.sessions (id, user_id, task_id, step, created_at, updated_at, started_at, planned_minutes, ended_at)
      values (gen_random_uuid(), '${fay}', '${task}', 'Open it.', now(), now(), now(), 5, now())`);
    assert.equal(claimed(), '', 'a timer started today');
    psql(`delete from public.sessions where user_id = '${fay}'`);
    psql(`update public.tasks set remind_at = now() + interval '1 hour' where user_id = '${fay}'`);
    assert.equal(claimed(), '', 'what has its own reminder coming is not named');
    psql(`update public.tasks set remind_at = null where user_id = '${fay}'`);
    save(false);
    assert.equal(claimed(), '', 'switched off');
  } finally {
    psql(real);
    psql(`delete from auth.users where id = '${fay}'`);
  }
});

// One person with a phone, for the messages below. Their bodies never wait, so no other test runs meanwhile.
function secretary(name) {
  const id = psql(`insert into auth.users (email) values (${quote(`${name}@test.dev`)}) returning id`);
  const as = (sql) => psql(`set role authenticated; set request.jwt.claims = '{"sub":"${id}"}'; ${sql}`);
  const server = (sql) => psql(`set role service_role; ${sql}`);
  const morning = psql(`select to_char(now() at time zone 'Europe/Amsterdam' - interval '1 minute', 'HH24:MI')`);
  return {
    id, server, morning,
    save: ({ at = `'${morning}'`, nudge = false, monday = true } = {}) =>
      as(`select public.save_push('https://web.push.apple.com/${name}', 'k', 'a', true, 'Europe/Amsterdam', ${at}, ${nudge}, false, ${monday})`),
    add: (title, { ago = '5 days', ...more } = {}) => {
      const row = { queue_at: '1', ...more };
      psql(`insert into public.tasks (id, user_id, title, status, created_at, updated_at, ${Object.keys(row).join(', ')})
        values (gen_random_uuid(), '${id}', '${title}', 'open', now() - interval '${ago}', now() - interval '${ago}', ${Object.values(row).join(', ')})`);
    },
    claimed: () => server(`select string_agg(kind || ' ' || title || case when ref like '%|last' then ' (last)' else '' end, ', ' order by kind)
      from public.claim_notices() where user_id = '${id}'`),
    nextDay: () => psql(`update public.notices set sent_at = sent_at - interval '1 day', ref = ref || '-' || gen_random_uuid() where user_id = '${id}'`),
    gone: () => psql(`delete from auth.users where id = '${id}'`),
  };
}
const claimFunction = () => fs.readFileSync(path.join(__dirname, '..', 'supabase', 'schema.sql'), 'utf8')
  .match(/create or replace function public\.claim_notices\(\)[\s\S]*?\n\$\$;/)[0];
// Later today where the phone is, but not yet due.
const TONIGHT = `(date_trunc('day', now() at time zone 'Europe/Amsterdam') + interval '23 hours 59 minutes') at time zone 'Europe/Amsterdam'`;

test('Reminders: the morning note carries today’s tasks, and the first one’s next step that isn’t ticked', () => {
  const gil = secretary('rem-gil');
  try {
    gil.save();
    gil.add('Report', { priority: '1', first_step: `'Open it.'`,
      substeps: `'[{"text":"Open it.","done":true},{"text":"Write the problem.","done":false}]'` });
    gil.add('Old note', {});
    gil.add('Rent', { deadline: 'now()' });
    gil.add('Gym', { remind_at: TONIGHT, first_step: `'Pack your shoes.'` });
    gil.add('Someday', { deadline: `now() + interval '30 days'` });
    gil.add('Next week', { remind_at: `now() + interval '5 days'` });
    const note = () => gil.server(`select title || ' / ' || coalesce(step, '') || ' / ' || (select string_agg(
        (x ->> 'title') || coalesce(' ' || (x ->> 'at'), '') || case when (x ->> 'must')::boolean then '!' else '' end, ', ' order by n)
        from jsonb_array_elements(today) with ordinality as a(x, n))
      from public.claim_notices() where user_id = '${gil.id}' and kind = 'morning'`);
    assert.equal(note(), 'Report / Write the problem. / Report!, Gym 23:59!, Rent!, Old note');
    assert.equal(note(), '', 'once a day');
    psql(`update public.tasks set status = 'done' where user_id = '${gil.id}' and title <> 'Gym'`);
    gil.server(`delete from public.notices where user_id = '${gil.id}'`);
    assert.equal(note(), 'Gym / Pack your shoes. / Gym 23:59!', 'only a timed thing today: still a note');
    psql(`update public.tasks set status = 'done' where user_id = '${gil.id}'`);
    gil.server(`delete from public.notices where user_id = '${gil.id}'`);
    assert.equal(note(), '', 'nothing on, nothing said');
    // Every message names the step the app would show.
    gil.add('Deck', { remind_at: `now() - interval '1 minute'`, first_step: `'Open it.'`,
      substeps: `'[{"text":"Open it.","done":true},{"text":"Title the slide.","done":false}]'` });
    assert.equal(gil.server(`select kind || ' ' || step from public.claim_notices() where user_id = '${gil.id}' and kind = 'at'`), 'at Title the slide.');
  } finally {
    gil.gone();
  }
});

test('Reminders: ignored three days, the morning note and the nudge both stop; a reminder they set still comes', () => {
  const hal = secretary('rem-hal');
  const real = claimFunction();
  psql(real.replace('extract(hour from p.local) = 18', 'true'));       // always six
  try {
    // The morning note alone: the third says it is the last.
    hal.save();
    hal.add('Pitch');
    assert.equal(hal.claimed(), 'morning Pitch');
    hal.nextDay();
    assert.equal(hal.claimed(), 'morning Pitch');
    hal.nextDay();
    assert.equal(hal.claimed(), 'morning Pitch (last)');
    hal.nextDay();
    assert.equal(hal.claimed(), '', 'then quiet');
    hal.nextDay();
    assert.equal(hal.claimed(), '', 'and stays quiet');
    hal.add('Pills', { remind_at: `now() - interval '1 minute'` });
    assert.equal(hal.claimed(), 'at Pills', 'what they asked for is never held back');
    hal.add('Call Sam', { ago: '5 hours', priority: '1' });
    assert.equal(hal.claimed(), 'morning Call Sam', 'they are back');
    // Both on: two a day at most, three days counted, not six messages; the nudge says which is last.
    hal.server(`delete from public.notices where user_id = '${hal.id}'`);
    psql(`delete from public.tasks where user_id = '${hal.id}'`);
    hal.save({ nudge: true });
    hal.add('Pitch');
    for (const day of [1, 2]) {
      assert.equal(hal.claimed(), 'morning Pitch, nudge Pitch', `day ${day}`);
      hal.nextDay();
    }
    assert.equal(hal.claimed(), 'morning Pitch, nudge Pitch (last)');
    hal.nextDay();
    assert.equal(hal.claimed(), '');
  } finally {
    psql(real);
    hal.gone();
  }
});

test('Reminders: after going quiet, one Monday message asks them back, and no more', () => {
  const jo = secretary('rem-jo');
  const real = claimFunction();
  try {
    jo.save();
    jo.add('Pitch', { ago: '20 days' });
    for (const day of [1, 2, 3]) { assert.match(jo.claimed(), /^morning Pitch/, `day ${day}`); jo.nextDay(); }
    assert.equal(jo.claimed(), '', 'quiet');
    psql(real.replace('extract(isodow from p.local) = 1', 'true'));     // now it is Monday
    assert.equal(jo.claimed(), 'monday Pitch');
    for (let week = 0; week < 7; week++) jo.nextDay();
    assert.equal(jo.claimed(), '', 'not again the next Monday');
  } finally {
    psql(real);
    jo.gone();
  }
});

// The function itself, as the database calls it: only the push service is faked, and what it is
// handed is opened the way a phone would.
test('Messages: what leaves the server is Atlas’s note, encrypted for that phone, and a tap on it opens him', async () => {
  const subtle = crypto.webcrypto.subtle;
  const bytes = (text) => new Uint8Array(Buffer.from(text, 'base64url'));
  const text64 = (value) => Buffer.from(value).toString('base64url');
  const pair = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const phonePublic = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const auth = crypto.randomBytes(16);
  const signer = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ role: 'service_role', exp: Math.floor(Date.now() / 1000) + 600 })}`;
  Object.assign(ai.env, { REMIND_SECRET: 'cron-secret', SUPABASE_SERVICE_ROLE_KEY: `${head}.${crypto.createHmac('sha256', SECRET).update(head).digest('base64url')}`,
    VAPID_PUBLIC_KEY: text64(await subtle.exportKey('raw', signer.publicKey)), VAPID_PRIVATE_KEY: (await subtle.exportKey('jwk', signer.privateKey)).d });
  const { handle } = await import(path.join(ROOT, 'supabase/functions/remind/index.ts'));

  const open = async (body) => {
    const sent = new Uint8Array(body);
    const salt = sent.slice(0, 16), theirs = sent.slice(21, 86), sealed = sent.slice(86);
    const hkdf = async (s, ikm, info, length) => new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info: Buffer.from(info) },
      await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), length * 8));
    const sender = await subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const shared = await subtle.deriveBits({ name: 'ECDH', public: sender }, pair.privateKey, 256);
    const ikm = await hkdf(auth, shared, Buffer.concat([Buffer.from('WebPush: info\0'), phonePublic, theirs]), 32);
    const key = await subtle.importKey('raw', await hkdf(salt, ikm, 'Content-Encoding: aes128gcm\0', 16), 'AES-GCM', false, ['decrypt']);
    const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: await hkdf(salt, ikm, 'Content-Encoding: nonce\0', 12) }, key, sealed));
    return JSON.parse(Buffer.from(plain.slice(0, -1)).toString());
  };
  const ivy = secretary('rem-ivy');
  const real = globalThis.fetch;
  const pushed = [];
  globalThis.fetch = async (url, options) => {
    if (!String(url).startsWith('https://web.push.apple.com/')) return real(url, options);
    pushed.push(options.body);
    return new Response('', { status: 201 });
  };
  try {
    ivy.save();
    psql(`update public.push_subscriptions set p256dh = '${text64(phonePublic)}', auth = '${text64(auth)}' where user_id = '${ivy.id}'`);
    ivy.add('Write the report', { priority: '1', first_step: `'Open the document.'` });
    ivy.add('Gym', { remind_at: TONIGHT });
    const run = () => handle(new Request('http://x/remind', { method: 'POST', headers: { 'x-cron-secret': 'cron-secret' } })).then((reply) => reply.json());
    assert.deepEqual(await run(), { due: 1, results: [{ kind: 'morning', status: 201 }] });
    const { web_push, notification } = await open(pushed[0]);
    assert.equal(web_push, 8030);
    assert.deepEqual({ title: notification.title, body: notification.body },
      { title: 'Morning. First: Write the report', body: 'Start: Open the document.\nAlso today: Gym at 23:59.' });
    const task = psql(`select id from public.tasks where user_id = '${ivy.id}' and title = 'Write the report'`);
    assert.equal(notification.navigate, `https://rosyrayofficial-cyber.github.io/momentum/?talk=${task}`);
    assert.deepEqual(await run(), { due: 0 });
    // Task names hidden from the lock screen: nothing of the list leaves.
    psql(`update public.push_subscriptions set show_names = false where user_id = '${ivy.id}'`);
    ivy.server(`delete from public.notices where user_id = '${ivy.id}'`);
    await run();
    const hidden = (await open(pushed[1])).notification;
    assert.deepEqual([hidden.title, hidden.body], ['Atlas', 'Morning. I’ve got your first step.']);
  } finally {
    globalThis.fetch = real;
    delete ai.env.SUPABASE_SERVICE_ROLE_KEY;
    ivy.gone();
  }
});

test('Open twice on one phone: neither copy overwrites the other', async () => {
  const a = await phone();
  await add(a, 'Alpha'); await add(a, 'Beta');
  const b = await a.context().newPage();
  await b.goto(a.url());
  await b.waitForSelector('main:not([hidden])');
  await onTasks(a, 'Delete: Alpha');
  await within10s(b, '#card-title', 'Beta');
  await b.tap('#frozen');
  await a.reload();
  await a.tap('[data-screen=tasks]');
  assert.deepEqual(await a.locator('#open-list .row-title').allInnerTexts(), ['Beta']);
});

(async () => {
  let failed = 0;
  try {
    await startDatabase();
    await startRest();
    await new Promise((resolve) => server.listen(0, resolve));
    origin = `http://localhost:${server.address().port}`;
    await startFunction();
    browser = await chromium.launch();
    const queue = tests.filter(({ name }) => !process.argv[2] || name.includes(process.argv[2]));
    // The AI tests share one fake AI, so they run one at a time, after the others. So does the one
    // that sends messages, which takes whatever is due for anyone.
    const aiQueue = queue.filter((t) => /^(AI|Messages)/.test(t.name));
    for (const t of aiQueue) queue.splice(queue.indexOf(t), 1);
    ai.answer = () => 500;          // the sync tests don't use the AI
    const runner = async (queue) => {
      while (queue.length) {
        const { name, run } = queue.shift();
        try {
          await run();
          console.log(`pass  ${name}`);
        } catch (error) {
          failed++;
          console.log(`FAIL  ${name}\n      ${error.message.split('\n').slice(0, 12).join('\n      ')}`);
        }
      }
    };
    await Promise.all(Array.from({ length: 3 }, () => runner(queue)));
    await runner(aiQueue);
    for (const page of open) if (page.problems.length) { failed++; console.log('Page errors:', page.problems); }
  } finally {
    await browser?.close();
    server.close();
    rest?.kill();
    try { pg('pg_ctl', ['-D', data, '-m', 'immediate', 'stop']); } catch { /* never started */ }
    fs.rmSync(data, { recursive: true, force: true });
  }
  console.log(failed ? `\n${failed} failed` : '\nAll passed (real Postgres and PostgREST, stand-in sign-in, not a real phone)');
  process.exit(failed ? 1 : 0);
})();
