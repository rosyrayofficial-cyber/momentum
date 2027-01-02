// The design rules of the add-on, checked on the files: contrast, values off the scales,
// the colours copied into other files, and the words on screen.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

// ---------- Colour maths: hex to linear light, then WCAG contrast ----------

function linear(value) {
  const [, r, g, b] = value.match(/^#([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})([0-9A-Fa-f]{2})$/);
  return [r, g, b].map((pair) => {
    const v = parseInt(pair, 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
}
const luminance = (value) => { const [r, g, b] = linear(value); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
function themes() {
  const blocks = [...bare(read('css/tokens.css')).matchAll(/(:root[^{]*)\{([^}]*)\}/g)];
  const variables = (body) => Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  assert.equal(blocks.length, 1, 'one look: no second set of colours');
  const tokens = variables(blocks[0][2]);
  const resolve = (name) => {
    const value = tokens[name];
    const alias = value.match(/^var\((--[\w-]+)\)$/);
    return alias ? resolve(alias[1]) : value;
  };
  return resolve;
}

// ---------- Checks ----------

const tests = [];
const test = (name, run) => tests.push({ name, run });

// White screens: black and grey words, orange labels, white words on orange and black.
// Black screens, while talking: white and grey words.
const TEXT = [...['--ink', '--ink-soft'].flatMap((ink) => ['--paper', '--card', '--pressed'].map((paper) => [ink, paper])),
  ['--accent', '--paper'], ['--white', '--accent'], ['--white', '--accent-pressed'], ['--white', '--black'],
  ...['--white', '--night-soft'].flatMap((ink) => ['--night', '--night-card'].map((paper) => [ink, paper]))];
// Outlines of things you can tap, progress rings and focus rings.
const SHAPES = [['--ink', '--paper'], ['--accent', '--paper'], ['--white', '--night'], ['--accent', '--night']];

test('Contrast: text 4.5 to 1, outlines, rings and icons 3 to 1 (11)', () => {
  const colour = themes();
  const low = [];
  for (const [pairs, needed] of [[TEXT, 4.5], [SHAPES, 3]]) {
    for (const [a, b] of pairs) {
      const got = contrast(colour(a), colour(b));
      if (got < needed) low.push(`${a} on ${b}: ${got.toFixed(2)}, needs ${needed}`);
    }
  }
  assert.deepEqual(low, []);
});

test('Every spacing, type, weight, line height, radius and colour comes from the token file', () => {
  const off = [];
  const spacing = (value) => value
    .replace(/var\(--(s\d+|keyboard|tabs-room)(, 0px)?\)|env\([\w-]+\)/g, '')     // tabs-room: the bar's height, itself made of these
    .replace(/\b(calc|max|min)\b|[()+,\s-]|\b(auto|0|0px)\b/g, '') === '';
  const rules = {
    'margin|padding|gap|row-gap|column-gap|margin-\\w+|padding-[\\w-]+': spacing,
    'font-size': (v) => /^(var\(--type-(14|16|20|28|34|40|48|dial|tab)\)|max\(var\(--type-16\), 16px\)|12px)$/.test(v),        // 12px: chart labels, drawn in the chart's own units
    'font-weight': (v) => /^var\(--(regular|medium|bold|heavy)\)$/.test(v),
    'line-height': (v) => /^var\(--leading-(body|heading|tight)\)$/.test(v),
    'font-family': (v) => v === 'var(--font)' || v === '"Onest"',      // one font, everywhere
    'border-radius': (v) => v.split(/\s+/).every((part) => /^(0|50%|var\(--radius(-card|-pill)?\))$/.test(part)),
    'box-shadow': (v) => /^(var\(--(shadow|lift|disc|ring-start|ring-end)\)|none)$/.test(v),
    'text-transform': () => false,
    'letter-spacing': (v) => v === 'var(--track)' || v === '0',      // big words sit closer; never spread-out labels
  };
  const css = bare(read('css/app.css')).replace(/@font-face\s*\{[^}]*\}/g, '');
  for (const [, property, raw] of css.matchAll(/([\w-]+)\s*:\s*([^;{}]+?)\s*(?=[;}])/g)) {
    const value = raw.replace(/\s*!important$/, '');
    for (const [names, allowed] of Object.entries(rules)) {
      if (new RegExp(`^(${names})$`).test(property) && !allowed(value)) off.push(`${property}: ${raw}`);
    }
  }
  for (const found of css.match(/#[0-9a-fA-F]{3,8}\b(?=[^{}]*;)|\b(rgba?|hsla?|oklch)\(|gradient\(/g) ?? []) off.push(found);
  assert.deepEqual(off, []);
});

test('Words are never written in a colour made for lines or backgrounds', () => {
  const css = bare(read('css/app.css'));
  assert.deepEqual(css.match(/(?<![\w-])color:\s*var\(--(faint|pressed|line)\)/g) ?? [], []);
});

test('The colours copied outside the token file match it', () => {
  const colour = themes();
  const day = colour('--paper');
  assert.ok(read('index.html').includes(`<meta name="theme-color" content="${day}">`), day);
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.deepEqual([manifest.theme_color, manifest.background_color], [day, day]);
  for (const tone of ['paper', 'ember', 'talk']) assert.ok(read('js/ui.js').includes(`${tone}: '${colour(`--${tone}`)}'`), tone);
});

// Words a person can see: text and labels in the page, and sentences in the scripts.
function copy() {
  const html = read('index.html').replace(/<!--[\s\S]*?-->|<(script|style|noscript)[\s\S]*?<\/\1>|<meta[^>]*>/g, '');
  const found = [...html.matchAll(/>([^<>]+)</g), ...html.matchAll(/\b(?:aria-label|placeholder|title)="([^"]*)"/g)].map((m) => m[1]);
  for (const file of fs.readdirSync(path.join(ROOT, 'js'))) {
    const code = read(`js/${file}`).replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '$1');
    for (const [, , text] of code.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
      if (/\s/.test(text) || /^[A-Z]/.test(text)) found.push(text);
    }
  }
  return found.map((text) => text.replace(/\$\{[^}]*\}/g, '…').trim()).filter(Boolean);
}

test('Copy: no shouting, no blame, no capitals-only labels', () => {
  const allowed = /^(AI|CV|JSON|POST|PATCH|DELETE|GET|HTML|SW)$/;
  const bad = copy().filter((text) => /!(?!=)|\bfailed\b|\berrors?\b|overdue|you(’|')?re behind/i.test(text)
    || (text.match(/\b[A-Z]{2,}\b/g) ?? []).some((word) => !allowed.test(word)));
  assert.deepEqual(bad, []);
});

// The owner: the app is a helper. It must never make anyone feel like a procrastinator.
test('Copy: nothing calls the person a procrastinator', () => {
  const bad = copy().concat(JSON.parse(read('manifest.webmanifest')).description)
    .filter((text) => /procrastinat|putting (it |this |things )?off|put (it |this |things )off|\blazy\b|can(’|')?t (get )?start/i.test(text));
  assert.deepEqual(bad, []);
});

// The app can be switched to Chinese. A new built-in step needs its Chinese too.
test('Every built-in step has its Chinese', () => {
  const code = read('js/steps.js').replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '$1').replace(/match: \/.*\/[a-z]*,/g, '');
  const steps = new Set([...code.matchAll(/(['"])((?:\\.|(?!\1)[^\\\n])*)\1/g)].map((m) => m[2]).filter((text) => /^[A-Z].*[.?]$/.test(text)));
  const known = new Set(read('js/zh-steps.js').split('\n').map((line) => line.split('|')[0]));
  assert.ok(steps.size > 500, `${steps.size} steps found`);
  assert.deepEqual([...steps].filter((step) => !known.has(step)), []);
});

// An iPhone keeps code files in memory by address. Without the release number it can put an old file
// into a new page, which then shows nothing at all. tools/version.py writes the numbers.
test('Every code and style file is asked for by release number', () => {
  const number = read('js/version.js').match(/VERSION = (\d+)/)[1];
  assert.ok(read('sw.js').includes(`'momentum-${number}'`), 'sw.js and js/version.js disagree');
  for (const file of fs.readdirSync(path.join(ROOT, 'js'))) {
    for (const [, target] of read(`js/${file}`).matchAll(/\b(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
      assert.ok(target.endsWith(`.js?v=${number}`), `js/${file} asks for ${target}`);
    }
  }
  const asked = [...read('index.html').matchAll(/\b(?:href|src)="((?:js|css)\/[^"]+)"/g)].map((m) => m[1]);
  assert.ok(asked.length > 20);
  for (const ref of asked) assert.ok(ref.endsWith(`?v=${number}`), ref);
});

let failed = 0;
for (const { name, run } of tests) {
  try { run(); console.log(`pass  ${name}`); }
  catch (error) { failed++; console.log(`FAIL  ${name}\n      ${error.message.split('\n').join('\n      ')}`); }
}
console.log(failed ? `\n${failed} failed` : '\nDesign checks passed');
process.exitCode = failed ? 1 : 0;
