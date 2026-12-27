// Paints the two small decorations: the soft cloud paper behind Profile and Coach, and
// the gold cloud on the coach card. The rest of the art is painted by tools/art.py.
// Run: node tools/paint.cjs [name]

const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const OUT = path.join(__dirname, '..', 'public', 'images');

const PICTURES = {
  'cloud-texture.webp': [480, 480, 7],
  'flowing-cloud.png': [720, 240, 5],
};

// Runs inside the browser.
function paint({ name, width: W, height: H, seed }) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');

  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const between = (a, b) => a + random() * (b - a);

  // A line that swells and thins like a brush stroke.
  function brush(points, width) {
    g.lineCap = 'round';
    g.strokeStyle = '#c6a372';
    for (let i = 1; i < points.length; i++) {
      const t = i / (points.length - 1);
      g.lineWidth = Math.max(1.4, width * Math.pow(Math.sin(Math.PI * (.05 + t * .9)), .85));
      g.beginPath();
      g.moveTo(...points[i - 1]);
      g.lineTo(...points[i]);
      g.stroke();
    }
  }

  const spiral = (x, y, r, dir, turns) => Array.from({ length: 121 }, (_, i) => {
    const t = i / 120, a = Math.PI + t * turns * Math.PI * 2, rr = r * (1 - t * .78);
    // The centre drifts so the scroll closes on itself like a brush stroke.
    return [x + dir * (Math.cos(a) * rr + (r - rr) * .12), y + Math.sin(a) * rr];
  });

  // The auspicious cloud: three scrolls under one crest, trailing long thin wisps.
  function ruyi(x, y, s, width) {
    const at = ([px, py]) => [x + px * s, y + py * s];
    const curve = (...points) => {
      const [a, b, c, d] = points.map(at);
      return Array.from({ length: 81 }, (_, i) => {
        const t = i / 80, m = 1 - t;
        return [0, 1].map((k) => m * m * m * a[k] + 3 * m * m * t * b[k] + 3 * m * t * t * c[k] + t * t * t * d[k]);
      });
    };
    brush(spiral(x, y - s * .12, s * .52, 1, 1.45), width);
    brush(spiral(x - s * .86, y + s * .16, s * .32, 1, 1.3), width * .85);
    brush(spiral(x + s * .86, y + s * .2, s * .27, -1, 1.3), width * .85);
    brush(curve([-1.18, .16], [-1.1, -.32], [-.66, -.3], [-.5, -.1]), width * .9);
    brush(curve([.5, -.14], [.68, -.3], [1.12, -.24], [1.13, .2]), width * .9);
    brush(curve([-1.18, .16], [-1.2, .66], [-.5, .52], [.2, .52]), width);
    brush(curve([-.2, .52], [.7, .52], [1.6, .76], [2.9, .46]), width * .8);
    brush(curve([-.5, .56], [-1.3, .78], [-2, .46], [-2.9, .68]), width * .7);
    brush(curve([-.2, .8], [.4, .76], [.8, .94], [1.7, .8]), width * .5);
  }

  if (name === 'cloud-texture.webp') {          // broad soft billows that repeat without a seam
    g.filter = 'blur(30px)';
    for (let i = 0; i < 11; i++) {
      const x = between(0, W), y = between(0, H), rx = between(90, 150);
      for (const [colour, alpha, down] of [['208,188,152', .13, .2], ['255,255,255', .9, 0]]) {
        g.fillStyle = `rgba(${colour},${alpha})`;
        for (const ox of [-W, 0, W]) {
          for (const oy of [-H, 0, H]) {
            for (const [px, py, k] of [[0, 0, 1], [-.55, .12, .62], [.6, .1, .55]]) {
              g.beginPath();
              g.ellipse(x + ox + px * rx, y + oy + (py * .4 + down * .35) * rx, rx * k, rx * k * .36, 0, 0, Math.PI * 2);
              g.fill();
            }
          }
        }
      }
    }
    g.filter = 'none';
  } else {
    ruyi(W * .5, H * .46, H * .34, 8);
  }

  return canvas.toDataURL(name.endsWith('.png') ? 'image/png' : 'image/webp', .8);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const only = process.argv[2];
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [name, [width, height, seed]] of Object.entries(PICTURES)) {
    if (only && !name.startsWith(only)) continue;
    const url = await page.evaluate(paint, { name, width, height, seed });
    const file = path.join(OUT, name);
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    console.log(name, `${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
  }
  await browser.close();
})();
