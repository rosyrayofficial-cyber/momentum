// What an iPhone does when a new release reaches it while an old one is still in memory. Chromium
// can't show this, so it runs in Safari's engine. Needs: apt-get install webkit2gtk-driver xvfb
// Run: npm run test:safari   (in the repository, with its git history)
const { execFileSync, spawn } = require('node:child_process');
const assert = require('node:assert');
const fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path');

const ROOT = path.join(__dirname, '..');
const ENGINE = '/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser';
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json', mp3: 'audio/mpeg' };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'momentum-'));

function released(commit) {
  const folder = temp();
  execFileSync('tar', ['-x', '-C', folder], { input: execFileSync('git', ['-C', ROOT, 'archive', commit], { maxBuffer: 1e8 }) });
  return folder;
}

// The release after this one, with a new thing that one file takes from another.
function next() {
  const folder = temp();
  execFileSync('cp', ['-r', ...['index.html', 'sw.js', 'manifest.webmanifest', 'js', 'css', 'fonts', 'icons', 'public', 'tools'].map((f) => path.join(ROOT, f)), folder]);
  fs.appendFileSync(path.join(folder, 'js/ui.js'), '\nexport const brandNew = 1;\n');
  fs.appendFileSync(path.join(folder, 'js/app.js'), "\nimport { brandNew } from './ui.js';\nvoid brandNew;\n");
  const number = Number(fs.readFileSync(path.join(ROOT, 'js/version.js'), 'utf8').match(/VERSION = (\d+)/)[1]);
  execFileSync('python3', [path.join(folder, 'tools/version.py'), String(number + 1)]);
  return folder;
}

let folder = ROOT;
const server = http.createServer((request, response) => {
  const file = new URL(request.url, 'http://x').pathname.replace('/momentum/', '') || 'index.html';
  fs.readFile(path.join(folder, file), (error, body) => {
    // The same headers GitHub Pages sends.
    response.writeHead(error ? 404 : 200, { 'content-type': TYPES[file.split('.').pop()] ?? 'text/plain', 'cache-control': 'max-age=600' });
    response.end(error ? '' : body);
  });
});

async function inSafari(work) {
  const port = 4400 + Math.floor(Math.random() * 500);
  const driver = spawn('xvfb-run', ['-a', 'WebKitWebDriver', `--port=${port}`], { stdio: 'ignore', detached: true });
  await sleep(1500);
  const send = async (method, to, body) => {
    const answer = await (await fetch(`http://127.0.0.1:${port}${to}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json();
    if (answer.value?.error) throw new Error(`${answer.value.error}: ${answer.value.message}`);
    return answer.value;
  };
  let session;
  try {
    const made = await send('POST', '/session', { capabilities: { alwaysMatch: { 'webkitgtk:browserOptions': { binary: ENGINE, args: ['--automation'] } } } });
    session = `/session/${made.sessionId}`;
    const address = `http://localhost:${server.address().port}/momentum/`;
    await work({
      open: () => send('POST', `${session}/url`, { url: address }),
      reload: () => send('POST', `${session}/refresh`, {}),
      // What is on screen: the open screen's name, or nothing for an empty page.
      showing: () => send('POST', `${session}/execute/sync`, { args: [], script: "return { screen: [...document.querySelectorAll('main')].filter((m) => !m.hidden).map((m) => m.id).join(), words: document.body.innerText.replace(/\\s+/g, ' ').slice(0, 80) };" }),
    });
  } finally {
    if (session) await send('DELETE', session).catch(() => {});
    try { process.kill(-driver.pid); } catch { /* already gone */ }
  }
}

async function update(from, to, { reloads = true } = {}) {
  await inSafari(async (page) => {
    folder = from;
    await page.open(); await sleep(2500);
    await page.reload(); await sleep(1500);
    folder = to;
    await page.reload(); await sleep(5000);
    // A page that was opened with an old copy may need no help at all: the new one reloads it.
    if (reloads) { await page.reload(); await sleep(4000); }
    const seen = await page.showing();
    assert.ok(seen.screen, `empty page after updating: ${JSON.stringify(seen)}`);
    assert.doesNotMatch(seen.words, /putting off|didn’t open/);
  });
}

(async () => {
  if (!fs.existsSync(ENGINE)) { console.log('Not run: Safari’s engine isn’t installed (webkit2gtk-driver, xvfb).'); process.exit(1); }
  await new Promise((resolve) => server.listen(0, resolve));
  const cases = [
    ['From an early release (17) to this one', () => update(released('78a8a1a'), ROOT)],
    ['From release 24 to this one', () => update(released('d8d891f'), ROOT)],
    ['From release 25, the one that showed an empty page', () => update(released('2552d25'), ROOT)],
    ['From this release to the next, with something new between two files', () => update(ROOT, next())],
  ];
  let failed = 0;
  for (const [name, run] of cases) {
    try { await run(); console.log(`pass  ${name}`); }
    catch (error) { failed++; console.log(`FAIL  ${name}\n      ${error.message.split('\n')[0]}`); }
  }
  server.close(); server.closeAllConnections();
  console.log(failed ? `\n${failed} failed` : '\nAll passed (in Safari’s engine on Linux, not on an iPhone)');
  process.exit(failed ? 1 : 0);
})();
