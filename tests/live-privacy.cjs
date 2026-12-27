// Checks the real Supabase project: two throwaway accounts, and neither may touch the other's
// data. It deletes both accounts afterwards. Needs js/config.js filled in.
//   npm run test:live          (behind a proxy, set NODE_USE_ENV_PROXY=1)

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const config = fs.readFileSync(path.join(__dirname, '..', 'js/config.js'), 'utf8');
const value = (name) => config.match(new RegExp(`${name} = '([^']*)'`))?.[1];
const URL_ = value('SUPABASE_URL');
const KEY = value('SUPABASE_KEY');
if (!URL_ || !KEY) { console.log('Not run: js/config.js is empty.'); process.exit(1); }

async function api(pathname, { token, method = 'POST', body } = {}) {
  const response = await fetch(URL_ + pathname, {
    method,
    headers: { apikey: KEY, 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, data: text ? JSON.parse(text) : null };
}

// Gmail names stop at 30 characters, so this longer one can't belong to anybody.
async function newAccount() {
  const reply = await api('/auth/v1/signup', { body: { email: `momentum.check.${crypto.randomBytes(16).toString('hex')}@gmail.com`, password: crypto.randomUUID() } });
  assert.ok(reply.data?.access_token, `Could not create a test account: ${JSON.stringify(reply.data)}`);
  return { token: reply.data.access_token, id: reply.data.user.id };
}

(async () => {
  const made = [];
  try {
    const settings = await api('/auth/v1/settings', { method: 'GET' });
    assert.ok(settings.data?.mailer_autoconfirm, 'Not run: "Confirm email" is still on in Supabase.');
    const ann = await newAccount(); made.push(ann);
    const bob = await newAccount(); made.push(bob);
    const now = new Date().toISOString();
    const row = { id: crypto.randomUUID(), title: 'privacy check', status: 'open', queue_at: 1, created_at: now, updated_at: now };
    assert.equal((await api('/rest/v1/tasks', { token: ann.token, body: row })).status, 201, 'Ann can save');
    const own = await api(`/rest/v1/tasks?id=eq.${row.id}`, { token: ann.token, method: 'GET' });
    assert.equal(own.data.length, 1, 'Ann can read her own');
    for (const table of ['tasks', 'sessions', 'parked_thoughts']) {
      const seen = await api(`/rest/v1/${table}`, { token: bob.token, method: 'GET' });
      assert.deepEqual(seen.data, [], `Bob can read ${table}`);
      assert.ok((await api(`/rest/v1/${table}`, { method: 'GET' })).status >= 400, `No sign-in can read ${table}`);
    }
    await api(`/rest/v1/tasks?id=eq.${row.id}`, { token: bob.token, method: 'DELETE' });
    await api(`/rest/v1/tasks?id=eq.${row.id}`, { token: bob.token, method: 'PATCH', body: { title: 'changed', updated_at: now } });
    const forged = await api('/rest/v1/tasks', { token: bob.token, body: { ...row, id: crypto.randomUUID(), user_id: ann.id } });
    assert.ok(forged.status >= 400, 'Bob can write as Ann');
    const after = await api(`/rest/v1/tasks?id=eq.${row.id}`, { token: ann.token, method: 'GET' });
    assert.equal(after.data[0]?.title, 'privacy check', 'Bob changed or deleted Ann’s task');
    console.log('pass  The real project keeps accounts apart');
  } catch (error) {
    console.log(`FAIL  ${error.message}`);
    process.exitCode = 1;
  } finally {
    for (const account of made) await api('/rest/v1/rpc/delete_account', { token: account.token, body: {} });
  }
})();
