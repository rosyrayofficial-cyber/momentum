// Draws the app icons from the logo: a rising sun behind a mountain, with a flowing cloud.
// Run: node tools/icons.cjs

const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

// The same shapes as the logo in index.html, in the light theme's colours.
const logo = `
  <circle cx="32" cy="27" r="19" fill="none" stroke="#C9A979" stroke-width="1"/>
  <circle cx="32" cy="27" r="14" fill="#C9A979"/>
  <path d="M6 48 21 30q2.6-3 5.4-.2L33 37l6-7q2.2-2.2 4.4 0L58 48Z" fill="#FFFFFF" stroke="#8C6F40" stroke-width="1.6" stroke-linejoin="round"/>
  <g fill="none" stroke="#8C6F40" stroke-width="1.8" stroke-linecap="round">
    <path d="M5 54c8-5 14 3 22 0s11-6 18-3 10 2 14 0"/>
    <path d="M17 51.5a4.2 4.2 0 1 1 6.2-4.6 2.6 2.6 0 1 1-3.8 2.8"/>
  </g>`;

// `room` is how much of the square the logo takes. Maskable icons get cropped, so less.
const icon = (size, room) => {
  const scale = size * room / 64;
  const offset = (size - 64 * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <rect width="${size}" height="${size}" fill="#FAF6EC"/>
    <g transform="translate(${offset} ${offset - size * .015}) scale(${scale})">${logo}</g>
  </svg>`;
};

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [name, size, room] of [['icon-192', 192, .86], ['icon-512', 512, .86], ['icon-maskable-512', 512, .66], ['apple-touch-icon', 180, .84]]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<body style="margin:0">${icon(size, room)}`);
    await page.screenshot({ path: path.join(ROOT, 'icons', `${name}.png`) });
  }
  fs.writeFileSync(path.join(ROOT, 'public', 'images', 'logo.svg'),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${logo}\n</svg>\n`);
  await browser.close();
})();
