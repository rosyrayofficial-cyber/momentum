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
const ai = { calls: [], answer: null, delay: 0 };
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
    ai.calls.push({ sent, key: options.headers.authorization, url: String(url) });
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
  if (file === 'js/config.js') return reply(200, `export const SUPABASE_URL = '${origin}/api'; export const SUPABASE_KEY = 'test-key';`);
  fs.readFile(path.join(ROOT, file), (error, body) => reply(error ? 404 : 200, error ? '' : body));
});

// ---------- Phones ----------

let browser;
const open = [];
async function phone() {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const page = await context.newPage();
  page.problems = [];
  // People don't tap twice within a third of a second; neither does the test.
  const tap = page.tap.bind(page);
  page.tap = async (selector, options) => {
    if (/close|celebrate|next-|finish|tick-|data-outcome|data-reason|step-done|steps-start|keep-going|done-for-now|data-screen|add-|frozen|not-this|park-/.test(selector)) await page.waitForTimeout(370);
    return tap(selector, options);
  };
  page.on('pageerror', (error) => page.problems.push(error.message));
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
async function add(page, title) {
  const first = await page.isVisible('#add-first');
  if (!first) await page.tap('[data-screen=tasks]');
  await page.tap(first ? '#add-first' : '#add-task');
  await page.fill('#capture-title', title);
  await page.tap('#capture-form button[type=submit]');
  await page.waitForSelector('#sheet-capture', { state: 'hidden' });
  await page.tap('[data-screen=now]');
}
// A task's other actions are behind its "More" button.
const more = async (page, action, title) => {
  await page.getByRole('button', { name: `More: ${title}`, exact: true }).tap();
  await page.getByRole('button', { name: `${action}: ${title}`, exact: true }).tap();
};
async function ownStep(page, step) {
  await page.tap('#frozen');
  await page.tap('#frozen-own');
  await page.fill('#step-input', step);
  await page.tap('#step-save');
}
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

test('Tasks made before signing in reach the account and a second phone (14)', async () => {
  const [a, b] = [await phone(), await phone()];
  await add(a, 'Write the report');
  await signedIn(a, 'two@test.dev', { create: true });
  await signedIn(b, 'two@test.dev');
  await within10s(b, '#card-title', 'Write the report');
  await ownStep(b, 'Type one sentence');
  await within10s(a, '#card-step', 'Type one sentence');
  await add(a, 'Do the dishes');
  await b.tap('#not-this').catch(() => {});
  await b.tap('[data-screen=tasks]');
  await b.waitForFunction(() => document.querySelectorAll('#open-list li').length === 2, null, { timeout: 10_000 });
  await a.getByRole('button', { name: 'Not this one' }).tap();
  await a.press('#start', 'Enter'); await a.tap('#done-for-now'); await a.tap('[data-outcome=finished]'); await a.tap('#celebrate [data-close]'); await a.tap('#next-later');
  await b.waitForFunction(() => document.querySelectorAll('#open-list li').length === 1, null, { timeout: 10_000 });
});

test('Offline work is kept and syncs later (3)', async () => {
  const a = await phone();
  await signedIn(a, 'train@test.dev', { create: true });
  await a.offline(true);
  await add(a, 'Write the report');
  await a.waitForFunction(() => document.querySelector('#card-note').textContent.startsWith('Couldn’t save'));
  await a.evaluate(() => localStorage.setItem('momentum.thoughts', 'true'));
  await a.press('#start', 'Enter');
  for (const thought of ['one', 'two', 'three']) {
    await a.tap('#park-open'); await a.fill('#park-text', thought); await a.tap('#park-form button[type=submit]');
  }
  await a.tap('#done-for-now'); await a.tap('[data-outcome=finished]'); await a.tap('#celebrate [data-close]'); await a.tap('#next-later');
  await a.reload();                               // closed and reopened while still offline
  await a.offline(false);
  await a.waitForTimeout(6500);
  const mine = `user_id = (select id from auth.users where email = 'train@test.dev')`;
  assert.equal(count(`public.parked_thoughts where ${mine}`), 3);
  assert.equal(count(`public.sessions where ${mine} and outcome = 'finished' and parked_count = 3`), 1);
  assert.equal(count(`public.tasks where ${mine} and status = 'done'`), 1);
});

test('Conflicts: different fields both survive, the later change to one field wins (14)', async () => {
  const [a, b] = [await phone(), await phone()];
  await signedIn(a, 'clash@test.dev', { create: true });
  await add(a, 'Write the report');
  await signedIn(b, 'clash@test.dev');
  await within10s(b, '#card-title', 'Write the report');

  await a.offline(true); await b.offline(true);
  await ownStep(a, 'Older step');
  await a.waitForTimeout(50);
  await ownStep(b, 'Newer step');
  await b.offline(false); await b.waitForTimeout(6500);      // newer arrives first
  await a.offline(false);                                    // then older: it must lose
  await within10s(a, '#card-step', 'Newer step');
  await settled(a);
  assert.equal(psql(`select substeps->0->>'text' from public.tasks where user_id = (select id from auth.users where email = 'clash@test.dev')`), 'Newer step');

  await a.offline(true); await b.offline(true);
  await ownStep(a, 'Step from A');                           // a changes the step
  await b.tap('[data-screen=tasks]');                        // b sets the task aside
  await more(b, 'Set aside for later', 'Write the report');
  await a.offline(false); await a.waitForTimeout(6500);
  await b.offline(false); await b.waitForTimeout(6500);
  const row = psql(`select (substeps->0->>'text') || '|' || status from public.tasks where user_id = (select id from auth.users where email = 'clash@test.dev')`);
  assert.equal(row, 'Step from A|parked');
  await a.waitForSelector('#card-empty:not([hidden])', { timeout: 10_000 });
  await b.waitForFunction(() => document.querySelector('#resume-list').textContent.includes('Step from A'), null, { timeout: 10_000 });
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
  await within10s(a, '#account-error', 'This phone holds another account’s tasks. Delete them in Settings first.');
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
  await a.tap('#open-settings'); await a.tap('#delete-open'); await a.tap('#delete-yes');
  await within10s(a, '#settings-note', 'Connect to the internet first. Nothing was deleted.');
  await a.offline(false);
  await a.tap('#delete-open'); await a.tap('#delete-yes');
  await a.waitForSelector('#card-empty:not([hidden])');
  await ownStep(b, 'Still here');
  await settled(b);
  assert.equal(count(`auth.users where id = '${id}'`), 0);
  assert.equal(count(`public.tasks where user_id = '${id}'`), 0);
  await b.evaluate(() => {                        // an hour later the access token runs out
    const auth = JSON.parse(localStorage.getItem('momentum.auth'));
    localStorage.setItem('momentum.auth', JSON.stringify({ ...auth, expires_at: 0 }));
  });
  await within10s(b, '#card-note', 'You’ve been signed out. Sign in again in Settings.');
  assert.equal(await b.locator('#card-title').innerText(), 'Write the report');      // its copy stays
});

test('The status line follows the sync, and a delete erases the words everywhere', async () => {
  const [a, b] = [await phone(), await phone()];
  await signedIn(a, 'burn@test.dev', { create: true });
  await signedIn(b, 'burn@test.dev');
  await within10s(a, '#sync-line', 'Synced just now');
  await add(a, 'Burn after reading');
  await within10s(b, '#card-title', 'Burn after reading');
  await a.tap('[data-screen=tasks]');
  await more(a, 'Delete', 'Burn after reading');
  await a.waitForTimeout(12_000);
  const mine = `public.tasks where user_id = (select id from auth.users where email = 'burn@test.dev')`;
  assert.equal(psql(`select status || ':' || title from ${mine}`), 'done:');
  await b.waitForFunction(() => document.querySelector('#card-filled').hidden, null, { timeout: 10_000 });
  await a.tap('[data-screen=now]');
  await a.offline(true);
  await within10s(a, '#sync-line', 'Offline. Saved on this phone; will sync later');
});

test('Steps within a task reach a second phone, and a tick there comes back', async () => {
  const [a, b] = [await phone(), await phone()];
  await signedIn(a, 'steps@test.dev', { create: true });
  await signedIn(b, 'steps@test.dev');
  await add(a, 'Write the report');
  await a.tap('[data-screen=tasks]');
  await more(a, 'Edit the steps', 'Write the report');
  await a.fill('#substep-input', 'Open the file'); await a.tap('#substep-form button[type=submit]');
  await a.fill('#substep-input', 'Type the title'); await a.tap('#substep-form button[type=submit]');
  await a.goBack(); await a.tap('[data-screen=now]');
  await within10s(b, '#card-left', 'Then 6 more steps.');        // the five standard steps and two of their own
  await b.tap('[data-screen=tasks]');
  await more(b, 'Edit the steps', 'Write the report');
  await b.locator('#substep-list input').first().tap();
  await within10s(a, '#card-step', 'Write three bullet points.');
});

// ---------- AI first steps ----------

async function capture(page, title) {
  if (await page.isVisible('#add-first')) await page.tap('#add-first');
  else { await page.tap('[data-screen=tasks]'); await page.tap('#add-task'); }
  await page.fill('#capture-title', title);
  await page.tap('#capture-form button[type=submit]');
}
const offered = (page, text) => within10s(page, '#step-ai-text', text);
const added = async (page) => page.waitForSelector('#sheet-capture', { state: 'hidden', timeout: 10_000 });
const stepFor = (page, title) => page.evaluate(async (wanted) => {
  const store = await import('./js/store.js');
  return store.stepOf(store.openTasks().find((task) => task.title === wanted));
}, title);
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
  await a.press('#start', 'Enter'); await a.tap('#done-for-now'); await a.tap('[data-outcome=finished]'); await a.tap('#celebrate [data-close]'); await a.tap('#next-later');
  await settled(a); await settled(other);
  const id = userId('fresh@test.dev');
  await a.tap('[data-screen=settings]'); await a.tap('#over-open');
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

test('AI: a suggestion is shown, saved, and only the task title is sent', async () => {
  const a = await phone();
  await signedIn(a, 'ai@test.dev', { create: true });
  ai.answer = (user, kind) => (kind === 'step_plan'
    ? { steps: [{ step: 'Read it once.', minutes: 2 }, { step: 'Save the file.', minutes: 1 }] }
    : { step: 'Open the file and type one heading.', minutes: 2, cue: 'After coffee' });
  ai.calls.length = 0;
  await add(a, 'Private other task');
  await settled(a);
  await a.tap('[data-screen=tasks]'); await a.tap('#add-task');
  assert.equal(await a.locator('#capture-ai').innerText(), 'The title, and any answer you give, goes to an AI service through Vercel.');
  await a.fill('#capture-title', 'Write the report');
  ai.calls.length = 0;
  await a.tap('#capture-form button[type=submit]');
  await added(a);
  assert.equal(await stepFor(a, 'Write the report'), 'Open the file and type one heading.');
  await settled(a);
  // The first step, then the steps after it. Both carry this task and no other.
  assert.deepEqual(ai.calls.map((call) => call.sent.messages[1].content),
    ['Task: Write the report', 'Task: Write the report\nFirst step, already listed: Open the file and type one heading.']);
  assert.equal(ai.calls[0].key, 'Bearer test-groq-key');
  // The person never typed "after coffee", so the AI's made-up cue is dropped.
  assert.equal(psql(`select first_step || '|' || size_estimate || '|' || coalesce(cue, '-') from public.tasks where title = 'Write the report' and user_id = '${userId('ai@test.dev')}'`),
    'Open the file and type one heading.|2|-');
});

test('AI: the next step is asked for while this one is being done, with only this task\'s steps', async () => {
  const a = await phone();
  await signedIn(a, 'chain@test.dev', { create: true });
  ai.answer = () => ({ step: 'Open the file.', minutes: 1 });
  await add(a, 'Private other task');
  await capture(a, 'Write the report');
  await added(a);
  await settled(a);
  await a.tap('[data-screen=tasks]');
  await a.locator('#open-list .row-main', { hasText: 'Write the report' }).tap();
  ai.answer = () => ({ step: 'Type one heading.', minutes: 1 });
  ai.calls.length = 0;
  await a.press('#start', 'Enter');
  await a.waitForTimeout(400);
  assert.equal(ai.calls.length, 1);                  // ready before "Done" is tapped
  assert.equal(ai.calls[0].sent.messages[1].content, 'Task: Write the report\nAlready done, in order:\n- Open the file.');
  ai.answer = () => ({ step: 'Write one line.', minutes: 1 });
  await a.tap('#step-done');
  await a.waitForFunction(() => document.querySelector('#focus-step').textContent === 'Type one heading.');
  await a.tap('#step-done');
  await a.waitForFunction(() => document.querySelector('#focus-step').textContent === 'Write one line.');
});

test('AI: the Vercel setting sends to Vercel with its own key', async () => {
  const a = await phone();
  await signedIn(a, 'gate@test.dev', { create: true });
  Object.assign(ai.env, { AI_PROVIDER: 'vercel', AI_GATEWAY_API_KEY: 'test-gateway-key' });
  ai.answer = () => ({ step: 'Open the file.', minutes: 1 });
  ai.calls.length = 0;
  await capture(a, 'Write the report');
  await added(a);
  assert.equal(ai.calls[0].url, 'https://ai-gateway.vercel.sh/v1/chat/completions');
  assert.equal(ai.calls[0].key, 'Bearer test-gateway-key');
  assert.equal(ai.calls[0].sent.model, 'openai/gpt-oss-120b');
  delete ai.env.AI_PROVIDER;
});

test('AI: bad answers, rate limits and errors fall back to a standard step', async () => {
  const a = await phone();
  await signedIn(a, 'bad@test.dev', { create: true });
  await a.evaluate(() => localStorage.setItem('momentum.substeps', 'false'));      // first steps only
  const bad = ['not json', { step: 'Work on the report.', minutes: 3 }, { step: 'This step has far too many words in it to pass.', minutes: 3 },
    { step: 'Open the file.', minutes: 45 }, {}, 429, 500];
  for (const [index, answer] of bad.entries()) {
    ai.answer = () => answer;
    await capture(a, `Write the report ${index}`);
    await added(a);
    assert.equal(await stepFor(a, `Write the report ${index}`), 'Open the document and type the title.');
    await a.tap('[data-screen=now]');
  }
  const log = psql(`select string_agg(status, ',' order by created_at) from public.ai_requests where user_id = '${userId('bad@test.dev')}'`);
  assert.equal(log, 'invalid,invalid,invalid,invalid,invalid,rate_limited,error_500');

  let tries = 0;                                        // one broken answer is tried again
  ai.answer = () => (tries++ ? { step: 'Open the file.', minutes: 1 } : 'not json');
  await capture(a, 'Write again');
  await added(a);
  assert.equal(await stepFor(a, 'Write again'), 'Open the file.');
  assert.equal(tries, 2);
});

test('AI: a vague task gets one question, and the answer gets a step', async () => {
  const a = await phone();
  await signedIn(a, 'vague@test.dev', { create: true });
  ai.answer = (user) => (user.includes('Notes:') ? { step: 'Put the box on the table.', minutes: 1 } : { question: 'What is the thing?' });
  await capture(a, 'The thing');
  await offered(a, 'What is the thing?');
  await a.tap('#step-ai-use');
  await a.fill('#step-input', 'A box of old photos');
  await a.tap('#step-save');
  await offered(a, 'Put the box on the table.');
  assert.match(ai.calls.at(-1).sent.messages[1].content, /A box of old photos/);
});

test('AI: a very slow answer is ignored, so the card never changes under the thumb', async () => {
  const a = await phone();
  await signedIn(a, 'slow@test.dev', { create: true });
  ai.answer = () => ({ step: 'Open the late suggestion.', minutes: 1 });
  ai.delay = 6000;
  await capture(a, 'Write the report');
  await added(a);
  await a.tap('[data-screen=now]');
  assert.equal(await a.locator('#card-step').innerText(), 'Open the document and type the title.');
  await a.waitForTimeout(3000);
  assert.equal(await a.locator('#card-step').innerText(), 'Open the document and type the title.');
  ai.delay = 0;
});

test('AI: signed in, the steps are written once, saved, and walked through without more calls', async () => {
  const a = await phone();
  await signedIn(a, 'plan@test.dev', { create: true });
  const rest = [{ step: 'Type one heading.', minutes: 3 }, { step: 'Write three lines.', minutes: 5 }, { step: 'Read it once.', minutes: 2 }];
  ai.answer = (user, kind) => (kind === 'step_plan' ? { steps: rest } : { step: 'Open the file.', minutes: 1 });
  await capture(a, 'Write the report');
  await added(a);
  await within10s(a, '#steps-count', '4 steps');
  assert.equal(await a.locator('#steps-time').innerText(), 'About 11 min');
  await settled(a);
  assert.equal(psql(`select substeps->0->>'text' || '|' || (substeps->3->>'text') || '|' || (substeps->2->>'minutes') from public.tasks where user_id = '${userId('plan@test.dev')}'`),
    'Open the file.|Read it once.|5');
  ai.calls.length = 0;
  await a.tap('#steps-start');
  assert.equal(await a.locator('#focus-lead').innerText(), 'Step 1 of 4');
  for (const [index, next] of rest.entries()) {
    await a.tap('#step-done');
    await a.waitForFunction((text) => document.querySelector('#focus-step').textContent === text, next.step);
    assert.equal(await a.locator('#focus-lead').innerText(), `Step ${index + 2} of 4`);
  }
  await settled(a);
  assert.equal(ai.calls.length, 0, 'planned steps need no more calls');
});

test('AI: the coach gets what was typed and the current task’s title, and nothing else', async () => {
  const a = await phone();
  await signedIn(a, 'coach@test.dev', { create: true });
  ai.answer = () => 500;
  await add(a, 'Write the report');
  await add(a, 'Private other task');
  await settled(a);
  ai.answer = (user, kind) => (kind === 'coach_reply' ? { reply: 'Open the file. That is enough for now!' } : 500);
  await a.evaluate(() => document.querySelector('#coach-open').click());
  assert.equal(await a.locator('#coach-privacy').innerText(), 'What you type, and your current task’s title, go to an AI service through Vercel.');
  ai.calls.length = 0;
  await a.fill('#coach-input', 'I keep putting this off');
  await a.tap('#coach-form button');
  await within10s(a, '#chat li:last-child p', 'Open the file. That is enough for now.');
  assert.equal(ai.calls.length, 1);
  assert.equal(ai.calls[0].sent.messages[1].content, 'Current task: Write the report\nMessage: I keep putting this off');
  // When the AI can't answer, the phone does.
  ai.answer = () => 500;
  await a.fill('#coach-input', 'what now');
  await a.tap('#coach-form button');
  await a.waitForFunction(() => /the next thing is to/.test(document.querySelector('#chat li:last-child p').textContent), null, { timeout: 10_000 });
});

test('AI: a plan or a reply that breaks the rules is thrown away, and both need a sign-in', async () => {
  psql(`insert into auth.users (email) values ('rules@test.dev')`);
  const token = tokenFor('rules@test.dev');
  const status = async (body, answer) => { ai.answer = () => answer; return (await shrinkAs(token, body)).status; };
  const plan = { mode: 'plan', title: 'Write the report', done: ['Open the file.'] };
  assert.equal(await status(plan, { steps: [{ step: 'Work on the report.', minutes: 5 }, { step: 'Open the file.', minutes: 1 }, { step: 'Save it.', minutes: 500 }] }), 502);
  assert.equal(await status(plan, 'not json'), 502);
  ai.answer = () => ({ steps: [{ step: 'Type one heading.', minutes: 45 }, { step: 'Think about it.', minutes: 2 }, { step: 'Save the file.', minutes: 1 }] });
  assert.deepEqual(await (await shrinkAs(token, plan)).json(), { steps: [{ step: 'Type one heading.', minutes: 30 }, { step: 'Save the file.', minutes: 1 }] });
  const coach = { mode: 'coach', message: 'help' };
  assert.equal(await status(coach, { reply: '' }), 502);
  assert.equal(await status(coach, { reply: 'You should have started earlier.' }), 502);
  assert.equal(await status({ mode: 'coach', title: 'x' }, { reply: 'Hi.' }), 400);
  ai.calls.length = 0;
  for (const body of [plan, coach]) assert.equal((await shrinkAs(null, body)).status, 401);
  assert.equal(ai.calls.length, 0);
});

test('AI: signed out gets a standard step and nothing is sent', async () => {
  const a = await phone();
  ai.calls.length = 0;
  await a.tap('#add-first');
  assert.equal(await a.isVisible('#capture-ai'), false);
  await a.fill('#capture-title', 'Write the report');
  await a.tap('#capture-form button[type=submit]');
  assert.equal(await a.locator('#card-step').innerText(), 'Open the document and type the title.');
  assert.equal(ai.calls.length, 0);
  for (const token of [null, 'test-key', 'sb_publishable_anything']) {
    assert.equal((await shrinkAs(token, { title: 'x' })).status, 401);
  }
  assert.equal(ai.calls.length, 0);
});

test('AI: 50 a day per person; the log holds no task text and can’t be erased', async () => {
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
        select '${userId('cap@test.dev')}', 'shrink', 'groq', 'm', 1, 'ok' from generate_series(1, 49)`);
  assert.equal((await shrinkAs(token, { title: 'x' })).status, 429);
  assert.equal(ai.calls.length, 1);
});

test('AI: calls made at the same moment can’t slip past the limit, and the log can’t be faked', async () => {
  psql(`insert into auth.users (email) values ('burst@test.dev')`);
  const token = tokenFor('burst@test.dev');
  psql(`insert into public.ai_requests (user_id, kind, provider, model, latency_ms, status)
        select '${userId('burst@test.dev')}', 'shrink', 'groq', 'm', 1, 'ok' from generate_series(1, 45)`);
  const statuses = await Promise.all(Array.from({ length: 20 }, () => shrinkAs(token, { title: 'x' }).then((r) => r.status)));
  assert.equal(statuses.filter((status) => status === 429).length, 15, statuses.join());
  const fake = await fetch(`${origin}/api/rest/v1/ai_requests`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'shrink', provider: 'groq', model: 'm', latency_ms: 1, status: 'ok' }),
  });
  assert.ok(fake.status >= 400, `a made-up row was accepted: ${fake.status}`);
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

test('Open twice on one phone: neither copy overwrites the other', async () => {
  const a = await phone();
  await add(a, 'Alpha'); await add(a, 'Beta');
  const b = await a.context().newPage();
  await b.goto(a.url());
  await b.waitForSelector('main:not([hidden])');
  await a.tap('[data-screen=tasks]');
  await more(a, 'Set aside for later', 'Alpha');
  await within10s(b, '#card-title', 'Beta');
  await b.tap('#frozen');
  await a.reload();
  await a.tap('[data-screen=tasks]');
  assert.match(await a.locator('#resume-list').innerText(), /Alpha/);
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
    // The AI tests share one fake AI, so they run one at a time, after the others.
    const aiQueue = queue.filter((t) => t.name.startsWith('AI'));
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
