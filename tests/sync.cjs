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
const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };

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
  await page.tap('#step-save');
  await page.tap('[data-screen=now]');
}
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
  await a.tap('#start'); await a.tap('#done-for-now'); await a.tap('[data-outcome=finished]'); await a.tap('#next-later');
  await b.waitForFunction(() => document.querySelectorAll('#open-list li').length === 1, null, { timeout: 10_000 });
});

test('Offline work is kept and syncs later (3)', async () => {
  const a = await phone();
  await signedIn(a, 'train@test.dev', { create: true });
  await a.offline(true);
  await add(a, 'Write the report');
  await a.waitForFunction(() => document.querySelector('#card-note').textContent.startsWith('Couldn’t save'));
  await a.tap('#start');
  for (const thought of ['one', 'two', 'three']) {
    await a.tap('#park-open'); await a.fill('#park-text', thought); await a.tap('#park-form button[type=submit]');
  }
  await a.tap('#done-for-now'); await a.tap('[data-outcome=finished]'); await a.tap('#next-later');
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
  assert.equal(psql(`select first_step from public.tasks where user_id = (select id from auth.users where email = 'clash@test.dev')`), 'Newer step');

  await a.offline(true); await b.offline(true);
  await ownStep(a, 'Step from A');                           // a changes the step
  await b.tap('[data-screen=tasks]');                        // b sets the task aside
  await b.getByRole('button', { name: 'Set aside: Write the report' }).tap();
  await a.offline(false); await a.waitForTimeout(6500);
  await b.offline(false); await b.waitForTimeout(6500);
  const row = psql(`select first_step || '|' || status from public.tasks where user_id = (select id from auth.users where email = 'clash@test.dev')`);
  assert.equal(row, 'Step from A|parked');
  await a.waitForSelector('#card-empty:not([hidden])', { timeout: 10_000 });
  await b.waitForFunction(() => document.querySelector('#aside-list').textContent.includes('Step from A'), null, { timeout: 10_000 });
});

test('A session running on one phone doesn’t take over the other', async () => {
  const [a, b] = [await phone(), await phone()];
  await signedIn(a, 'focus@test.dev', { create: true });
  await add(a, 'Write the report');
  await a.tap('#start');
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

(async () => {
  let failed = 0;
  try {
    await startDatabase();
    await startRest();
    await new Promise((resolve) => server.listen(0, resolve));
    origin = `http://localhost:${server.address().port}`;
    browser = await chromium.launch();
    const queue = tests.filter(({ name }) => !process.argv[2] || name.includes(process.argv[2]));
    await Promise.all(Array.from({ length: 3 }, async () => {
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
    }));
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
