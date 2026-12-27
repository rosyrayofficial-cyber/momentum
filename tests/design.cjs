// The design rules of the add-on, checked on the files: contrast, values off the scales,
// the colours copied into other files, and the words on screen.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const bare = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

// ---------- Colour maths: OKLCH to sRGB, then WCAG contrast ----------

function linear(value) {
  const [L, C, H] = value.match(/oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)/).slice(1).map(Number);
  const a = C * Math.cos(H * Math.PI / 180);
  const b = C * Math.sin(H * Math.PI / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ].map((channel) => Math.min(1, Math.max(0, channel)));
}
const luminance = (value) => { const [r, g, b] = linear(value); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const hex = (value) => '#' + linear(value)
  .map((v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055))
  .map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();

function themes() {
  const blocks = [...bare(read('css/tokens.css')).matchAll(/(:root[^{]*)\{([^}]*)\}/g)];
  const variables = (body) => Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  const light = variables(blocks[0][2]);
  const dark = { ...light, ...variables(blocks[1][2]) };
  const resolve = (theme, name) => {
    const value = theme[name];
    const alias = value.match(/^var\((--[\w-]+)\)$/);
    return alias ? resolve(theme, alias[1]) : value;
  };
  return { light: (name) => resolve(light, name), dark: (name) => resolve(dark, name) };
}

// ---------- Checks ----------

const tests = [];
const test = (name, run) => tests.push({ name, run });

const TEXT = [['--ink', '--desk'], ['--ink', '--card'], ['--ink', '--pressed'], ['--ink-soft', '--desk'], ['--ink-soft', '--card'], ['--card', '--ink'], ['--on-accent', '--accent'], ['--on-sea', '--sea'], ['--on-sea', '--deep'], ['--sea', '--on-sea']];
const SHAPES = [['--line', '--desk'], ['--line', '--card'], ['--ink', '--desk'], ['--ink', '--card'], ['--accent', '--desk'], ['--accent', '--card']];

for (const theme of ['light', 'dark']) {
  test(`Contrast in the ${theme} theme: text 4.5 to 1, outlines, rings and icons 3 to 1 (11)`, () => {
    const colour = themes()[theme];
    const low = [];
    for (const [pairs, needed] of [[TEXT, 4.5], [SHAPES, 3]]) {
      for (const [a, b] of pairs) {
        const got = contrast(colour(a), colour(b));
        if (got < needed) low.push(`${a} on ${b}: ${got.toFixed(2)}, needs ${needed}`);
      }
    }
    assert.deepEqual(low, []);
  });
}

test('Every spacing, type, weight, line height, radius and colour comes from the token file', () => {
  const off = [];
  const spacing = (value) => value
    .replace(/var\(--(s\d+|keyboard)(, 0px)?\)|env\([\w-]+\)/g, '')
    .replace(/\b(calc|max|min)\b|[()+,\s-]|\b(auto|0|0px)\b/g, '') === '';
  const rules = {
    'margin|padding|gap|row-gap|column-gap|margin-\\w+|padding-[\\w-]+': spacing,
    'font-size': (v) => /^(var\(--type-(14|16|20|28|34|48|bar)\)|max\(var\(--type-16\), 16px\))$/.test(v),
    'font-weight': (v) => /^var\(--(regular|bold|heavy)\)$/.test(v),
    'line-height': (v) => /^var\(--leading-(body|heading)\)$/.test(v),
    'border-radius': (v) => v.split(/\s+/).every((part) => /^(0|50%|var\(--radius(-pill)?\))$/.test(part)),
    'box-shadow|text-transform|letter-spacing': () => false,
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

test('The accent is only on the Start button and its hold ring', () => {
  const users = [...bare(read('css/app.css')).matchAll(/([^{}]+)\{[^{}]*var\(--accent\)[^{}]*\}/g)].map((m) => m[1].trim());
  assert.deepEqual(users, ['.primary.accent', '.hold-ring']);
});

test('The colours copied outside the token file match it', () => {
  const { light, dark } = themes();
  const [day, night] = [hex(light('--desk')), hex(dark('--desk'))];
  assert.ok(read('js/theme.js').includes(`'${night}' : '${day}'`), `theme.js should use ${night} and ${day}`);
  assert.ok(read('index.html').includes(`<meta name="theme-color" content="${day}">`), day);
  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.deepEqual([manifest.theme_color, manifest.background_color], [day, day]);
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

let failed = 0;
for (const { name, run } of tests) {
  try { run(); console.log(`pass  ${name}`); }
  catch (error) { failed++; console.log(`FAIL  ${name}\n      ${error.message.split('\n').join('\n      ')}`); }
}
console.log(failed ? `\n${failed} failed` : '\nDesign checks passed');
process.exitCode = failed ? 1 : 0;
