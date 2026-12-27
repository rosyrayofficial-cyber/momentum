// Tries the deployed AI function with a few real task titles and prints what comes back.
// Makes a throwaway account and deletes it afterwards. Needs js/config.js filled in.
//   npm run test:ai          (behind a proxy, set NODE_USE_ENV_PROXY=1)

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const config = fs.readFileSync(path.join(__dirname, '..', 'js/config.js'), 'utf8');
const value = (name) => config.match(new RegExp(`${name} = '([^']*)'`))?.[1];
const URL_ = value('SUPABASE_URL');
const KEY = value('SUPABASE_KEY');
const TITLES = ['Write the biology report', 'Do my taxes', 'Clean the kitchen', 'Email my landlord', 'Study for the history exam', 'The thing'];

const post = (pathname, body, token) => fetch(URL_ + pathname, {
  method: 'POST',
  headers: { apikey: KEY, 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
  body: JSON.stringify(body),
});

(async () => {
  const signup = await (await post('/auth/v1/signup', { email: `momentum.check.${crypto.randomBytes(16).toString('hex')}@gmail.com`, password: crypto.randomUUID() })).json();
  if (!signup.access_token) { console.log('Could not create a test account:', signup.msg); process.exit(1); }
  let answered = 0;
  try {
    for (const title of TITLES) {
      const started = Date.now();
      const response = await post('/functions/v1/shrink', { title }, signup.access_token);
      if (response.ok) answered++;
      console.log(`${response.status}  ${Date.now() - started} ms  ${title}  ->  ${await response.text()}`);
    }
  } finally {
    await post('/rest/v1/rpc/delete_account', {}, signup.access_token);
  }
  console.log(`\n${answered} of ${TITLES.length} answered`);
  process.exit(answered ? 0 : 1);
})();
