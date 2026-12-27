#!/usr/bin/env python3
"""Paints the app's pictures: white jade mountains, golden temples, blossom trees,
clouds, golden cranes and a lotus.

Everything is made here from shapes and noise, so the art is original and needs no
licence. The mountain's stairs follow js/route.js, which the ribbon is drawn along too.

Run: python3 tools/art.py [name ...]     (needs numpy and Pillow; SS=1 for a quick draft)
"""
import math
import os
import re
import sys

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'public', 'images')
SS = int(os.environ.get('SS', '2'))          # supersampling, for smooth edges

PAGE = (250, 245, 238)                       # the app's page colour; pictures melt into it
WHITE = (255, 253, 249)
LIT = (255, 251, 243)
MID = (228, 215, 197)
SHADE = (182, 165, 148)
DEEP = (140, 122, 108)
GOLD = (204, 164, 100)
SUNGOLD = (248, 224, 172)
OLDGOLD = (156, 114, 60)
BRONZE = (122, 92, 60)
SKY = (221, 229, 232)
WARM = (248, 219, 160)

TABLE = np.random.default_rng(7).random((256, 256)).astype(np.float32)


# ---------- Maths ----------

def noise(x, y, seed=0):
    x = np.asarray(x, np.float32) + seed * 19.19
    y = np.asarray(y, np.float32) + seed * 47.47
    x0, y0 = np.floor(x), np.floor(y)
    fx, fy = x - x0, y - y0
    i, j = x0.astype(np.int32) & 255, y0.astype(np.int32) & 255
    i1, j1 = (i + 1) & 255, (j + 1) & 255
    u, v = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    a, b, c, d = TABLE[j, i], TABLE[j, i1], TABLE[j1, i], TABLE[j1, i1]
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v


def fbm(x, y, octaves=4, seed=0):
    total, amp, norm, f = 0.0, 1.0, 0.0, 1.0
    for o in range(octaves):
        total = total + amp * noise(x * f, y * f, seed + o * 3)
        norm += amp
        amp *= .5
        f *= 2.07
    return total / norm


def ridged(x, y, octaves=4, seed=0):
    total, amp, norm, f = 0.0, 1.0, 0.0, 1.0
    for o in range(octaves):
        n = 1 - np.abs(noise(x * f, y * f, seed + o * 5) * 2 - 1)
        total = total + amp * n * n
        norm += amp
        amp *= .5
        f *= 2.13
    return total / norm


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t, np.float32)[..., None]
    return np.asarray(a, np.float32) * (1 - t) + np.asarray(b, np.float32) * t


def _box(a, r, axis):
    a = np.moveaxis(a, axis, 0)
    padded = np.concatenate([np.repeat(a[:1], r + 1, 0), a, np.repeat(a[-1:], r, 0)])
    total = np.cumsum(padded, axis=0)
    return np.moveaxis((total[2 * r + 1:] - total[:-2 * r - 1]) / (2 * r + 1), 0, axis)


def blur(a, r):
    r = int(r)
    if r < 1:
        return a
    out = a.astype(np.float64)
    for _ in range(2):
        out = _box(_box(out, r, 0), r, 1)
    return out.astype(np.float32)


def cubic(p0, p1, p2, p3, n=24):
    t = np.linspace(0, 1, n)[:, None]
    p0, p1, p2, p3 = (np.array(p, np.float64) for p in (p0, p1, p2, p3))
    pts = (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * p1 + 3 * (1 - t) * t ** 2 * p2 + t ** 3 * p3
    return [tuple(q) for q in pts]


def quad(p0, p1, p2, n=16):
    t = np.linspace(0, 1, n)[:, None]
    p0, p1, p2 = (np.array(p, np.float64) for p in (p0, p1, p2))
    return [tuple(q) for q in (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t ** 2 * p2]


def route(per_curve=90):
    """The climb, read from the app so the painted stairs sit under the ribbon."""
    with open(os.path.join(ROOT, 'js', 'route.js')) as file:
        text = re.search(r"ROUTE = (.*?);", file.read(), re.S).group(1)
    d = ''.join(re.findall(r"'([^']*)'", text))
    v = [float(n) for n in re.findall(r'-?\d+(?:\.\d+)?', d)]
    start = (v[0], v[1])
    points = [start]
    for i in range(2, len(v) - 5, 6):
        c1, c2, end = (v[i], v[i + 1]), (v[i + 2], v[i + 3]), (v[i + 4], v[i + 5])
        points += cubic(start, c1, c2, end, per_curve)[1:]
        start = end
    return np.array(points)


def along(points, step):
    """Evenly spaced points on a path, with the direction of travel at each."""
    seg = np.diff(points, axis=0)
    length = np.concatenate([[0], np.cumsum(np.hypot(seg[:, 0], seg[:, 1]))])
    s = np.arange(0, length[-1], step)
    x, y = np.interp(s, length, points[:, 0]), np.interp(s, length, points[:, 1])
    dx, dy = np.gradient(x), np.gradient(y)
    norm = np.hypot(dx, dy)
    return list(zip(x, y, dx / norm, dy / norm)), length[-1]


# ---------- The canvas ----------

class Pen:
    """Draws shapes in picture units onto a piece of the canvas."""

    def __init__(self, image, x0, y0):
        self.d = ImageDraw.Draw(image)
        self.x0, self.y0 = x0, y0

    def p(self, x, y):
        return (x * SS - self.x0, y * SS - self.y0)

    def poly(self, points, fill):
        self.d.polygon([self.p(*q) for q in points], fill=fill)

    def line(self, points, fill, width):
        self.d.line([self.p(*q) for q in points], fill=fill, width=max(1, round(width * SS)), joint='curve')

    def dot(self, x, y, r, fill):
        cx, cy = self.p(x, y)
        self.d.ellipse([cx - r * SS, cy - r * SS, cx + r * SS, cy + r * SS], fill=fill)

    def rect(self, x0, y0, x1, y1, fill):
        self.d.rectangle([*self.p(x0, y0), *self.p(x1, y1)], fill=fill)


class Canvas:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.W, self.H = w * SS, h * SS
        self.rgb = np.zeros((self.H, self.W, 3), np.float32)      # premultiplied
        self.a = np.zeros((self.H, self.W), np.float32)

    def box(self, x0, y0, x1, y1):
        ys = slice(max(0, int(y0 * SS)), min(self.H, int(math.ceil(y1 * SS))))
        xs = slice(max(0, int(x0 * SS)), min(self.W, int(math.ceil(x1 * SS))))
        return (ys, slice(xs.start, max(xs.start, xs.stop))) if ys.stop > ys.start else (slice(0, 0), slice(0, 0))

    def full(self):
        return (slice(0, self.H), slice(0, self.W))

    def grid(self, box=None):
        ys, xs = box or self.full()
        y = (np.arange(ys.start, ys.stop, dtype=np.float32) + .5) / SS
        x = (np.arange(xs.start, xs.stop, dtype=np.float32) + .5) / SS
        return np.meshgrid(x, y)

    def over(self, color, alpha, box=None):
        box = box or self.full()
        ys, xs = box
        shape = (ys.stop - ys.start, xs.stop - xs.start)
        if min(shape) <= 0:
            return
        a = np.broadcast_to(np.clip(alpha, 0, 1), shape).astype(np.float32)
        self.rgb[box] = self.rgb[box] * (1 - a)[..., None] + np.asarray(color, np.float32) * a[..., None]
        self.a[box] = self.a[box] * (1 - a) + a

    def pen(self, box):
        ys, xs = box
        image = Image.new('RGBA', (max(1, xs.stop - xs.start), max(1, ys.stop - ys.start)), (0, 0, 0, 0))
        return image, Pen(image, xs.start, ys.start)

    def stamp(self, image, box, opacity=1.0, haze=0.0, haze_color=PAGE):
        if box[0].stop <= box[0].start or box[1].stop <= box[1].start:
            return
        arr = np.asarray(image, np.float32)
        rgb = arr[..., :3] if not haze else arr[..., :3] * (1 - haze) + np.array(haze_color, np.float32) * haze
        self.over(rgb, arr[..., 3] / 255 * opacity, box)

    def fill(self, points, color, to=None, alpha=1.0, across=False):
        """A polygon in one colour, or shading from `color` to `to` (down, or across)."""
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        box = self.box(min(xs) - 1, min(ys) - 1, max(xs) + 1, max(ys) + 1)
        image = Image.new('L', (max(1, box[1].stop - box[1].start), max(1, box[0].stop - box[0].start)), 0)
        ImageDraw.Draw(image).polygon([(x * SS - box[1].start, y * SS - box[0].start) for x, y in points], fill=255)
        if to is not None:
            X, Y = self.grid(box)
            color = mix(color, to, smooth(min(xs), max(xs), X) if across else smooth(min(ys), max(ys), Y))
        self.over(color, np.asarray(image, np.float32) / 255 * alpha, box)

    def stroke(self, points, color, width, alpha=1.0, soft=0.0):
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        pad = width + soft * 2 + 2
        box = self.box(min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad)
        image = Image.new('L', (max(1, box[1].stop - box[1].start), max(1, box[0].stop - box[0].start)), 0)
        ImageDraw.Draw(image).line([(x * SS - box[1].start, y * SS - box[0].start) for x, y in points],
                                   fill=255, width=max(1, round(width * SS)), joint='curve')
        mask = np.asarray(image, np.float32) / 255
        self.over(color, blur(mask, soft * SS) * alpha, box)

    def glow(self, x, y, rx, ry=None, color=WARM, alpha=1.0, power=2.0):
        ry = ry or rx
        box = self.box(x - rx, y - ry, x + rx, y + ry)
        X, Y = self.grid(box)
        q = np.clip(1 - np.sqrt(((X - x) / rx) ** 2 + ((Y - y) / ry) ** 2), 0, 1)
        self.over(color, q ** power * alpha, box)

    def melt(self, left=0, right=0, top=0, bottom=0, seed=3):
        """Let the edges dissolve into the page, unevenly, like mist."""
        X, Y = self.grid()
        wobble = (fbm(X / 90, Y / 90, 3, seed) - .5)
        fade = np.ones_like(X)
        if left:
            fade *= smooth(0, left, X + wobble * left * 1.4)
        if right:
            fade *= smooth(0, right, self.w - X + wobble * right * 1.4)
        if top:
            fade *= smooth(0, top, Y + wobble * top * 1.4)
        if bottom:
            fade *= smooth(0, bottom, self.h - Y + wobble * bottom * 1.4)
        self.rgb *= fade[..., None]
        self.a *= fade

    def save(self, name, quality=80, width=None):
        a = self.a.reshape(self.h, SS, self.w, SS).mean((1, 3))
        rgb = self.rgb.reshape(self.h, SS, self.w, SS, 3).mean((1, 3))
        rgb = np.where(a[..., None] > 1e-4, rgb / np.maximum(a[..., None], 1e-4), np.array(PAGE, np.float32))
        rgba = np.dstack([np.clip(rgb, 0, 255), np.clip(a * 255, 0, 255)]).round().astype(np.uint8)
        image = Image.fromarray(rgba, 'RGBA')
        if width and width != self.w:
            image = image.resize((width, round(self.h * width / self.w)), Image.LANCZOS)
        os.makedirs(OUT, exist_ok=True)
        path = os.path.join(OUT, name)
        image.save(path, 'WEBP', quality=quality, method=6, alpha_quality=88)
        print(f'{name}  {image.width}x{image.height}  {os.path.getsize(path) // 1024} KB')


# ---------- Rock ----------

def rock(c, columns, seed=1, haze=0.0, fog=None, gold=.75, detail=1.0, opacity=1.0, veins=True):
    """White jade pillars, lit from the upper right.

    Each column is ([(y, x), …] its spine, [(y, half width), …] its profile, depth). They are
    stacked into one height map, and the light falls on that, so they overlap like real rock.
    """
    xs = [x + side * w for spine, widths, _ in columns for _, x in spine
          for _, w in widths for side in (-1.5, 1.5)]
    top = min(widths[0][0] for _, widths, _ in columns) - 24
    bottom = max(widths[-1][0] for _, widths, _ in columns)
    box = c.box(min(xs), top, max(xs), bottom)
    if box[0].stop <= box[0].start:
        return
    X, Y = c.grid(box)
    Z = np.full(X.shape, -1e4, np.float32)
    for k, (spine, widths, depth) in enumerate(columns):
        sy, sx = zip(*spine)
        wy, ww = zip(*widths)
        widest = max(ww)
        sub = c.box(min(sx) - widest * 1.6, wy[0] - 24, max(sx) + widest * 1.6, wy[-1])
        rows = slice(max(0, sub[0].start - box[0].start), sub[0].stop - box[0].start)
        cols = slice(max(0, sub[1].start - box[1].start), sub[1].stop - box[1].start)
        x, y = X[rows, cols], Y[rows, cols]
        if not x.size:
            continue
        s = seed + k * 11
        centre = np.interp(y, sy, sx) + (fbm(y / 58, y / 230 + k * 3.1, 3, s) - .5) * min(30, widest * .3)
        half = np.interp(y, wy, ww) * (1 + (fbm(y / 34, y * 0 + k * 7.3, 3, s + 1) - .5) * .46)
        u = (x - centre) / np.maximum(half, 1)
        u = u + (fbm(x / 17, y / 24, 4, s + 2) - .5) * .36 + (ridged(x / 12, y / 96, 3, s + 3) - .5) * .16
        t = np.clip((y - wy[0] + (fbm(x / 22, x * 0, 3, s + 4) - .5) * 26) / max(widest * .42, 14), 0, 1)
        u = u / np.maximum(np.sqrt(1 - (1 - t) ** 2), .04)          # a rounded crown
        inside = (np.abs(u) < 1) & (y <= wy[-1]) & (t > 0)
        z = depth + half * .85 * np.sqrt(np.clip(1 - u * u, 0, 1)) * np.sqrt(t)
        flutes = ridged((x + k * 37) / 15 + (fbm(x / 60, y / 90, 2, s + 8) - .5) * 1.6, y / 150, 4, s + 5) - .5
        grain = fbm(x / 7, y / 10, 3, s + 6) - .5
        shelf = np.mod(y / 104 + fbm(x / 48, y / 130, 3, s + 7) * 2.6, 1)
        z = z + detail * (flutes * 23 + grain * 4 + (smooth(0, .3, shelf) - .5) * 3.2)
        Z[rows, cols] = np.where(inside & (z > Z[rows, cols]), z, Z[rows, cols])
    cover = Z > -5e3
    soft = np.maximum(blur(cover.astype(np.float32), 3 * SS), 1e-3)
    filled = np.where(cover, Z, blur(np.where(cover, Z, 0), 3 * SS) / soft)
    gy, gx = np.gradient(blur(filled, max(1, SS - 1)))
    nx, ny, nz = -gx * SS, -gy * SS, np.ones_like(gx)
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx / norm, ny / norm, nz / norm
    diffuse = np.clip(nx * .60 + ny * -.50 + nz * .62, 0, 1)
    # The big rounded forms, lit again on their own, so each pillar reads as a pillar.
    by, bx = np.gradient(blur(filled, 9 * SS))
    bx, by = -bx * SS, -by * SS
    bn = np.sqrt(bx * bx + by * by + 1)
    form = np.clip((bx * .72 + by * -.42 + .55) / bn, 0, 1)
    diffuse = diffuse * .56 + form * .44

    color = mix(SHADE, MID, smooth(.02, .52, diffuse))
    color = mix(color, LIT, smooth(.46, .93, diffuse))
    crevice = np.clip((blur(filled, 8 * SS) - filled) / 17, 0, 1)
    color = mix(color, DEEP, crevice * .62)
    gap = np.clip((blur(filled, 26 * SS) - filled) / 46, 0, 1)                      # between pillars
    color = mix(color, SHADE, gap * .7)
    color = mix(color, (238, 241, 238), smooth(.3, .85, -ny) * .38)                 # the sky, on ledges
    if gold:
        catch = smooth(.34, .7, -ny) * smooth(.47, .6, fbm(X / 21, Y / 12, 4, seed + 71)) * gold
        color = mix(color, mix(GOLD, SUNGOLD, diffuse), catch)
        warm = smooth(.45, .8, nx) * smooth(.45, .72, fbm(X / 70, Y / 110, 3, seed + 72))
        color = mix(color, SUNGOLD, warm * gold * .42)                               # sun on the far side
    if veins:
        line = 1 - smooth(0, .03, np.abs(fbm((X + Y * .4) / 44, (Y - X * .12) / 135, 4, seed + 73) - .5))
        color = mix(color, (196, 203, 188), line * .34)
    color = color * (.965 + .07 * fbm(X / 26, Y / 26, 3, seed + 74))[..., None]

    alpha = cover.astype(np.float32)
    if fog:
        start, end = fog
        drift = (fbm(X / 105, Y / 48, 4, seed + 75) - .5) * 130
        color = mix(color, PAGE, smooth(start - 170, end, Y + drift) * .92)
        alpha *= 1 - smooth(start, end, Y + drift)
    if haze:
        color = mix(color, PAGE, haze)
    c.over(color, alpha * opacity, box)


# ---------- Air ----------

def density(x, y, blobs):
    total = np.zeros_like(x)
    for cx, cy, rx, ry in blobs:
        total += np.clip(1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2, 0, 1)
    return total


def cloud(c, blobs, seed=1, opacity=1.0, lit=WHITE, shade=(231, 219, 204), warp=1.0):
    """A soft billow, bright where it faces the sun and warm underneath."""
    box = c.box(min(b[0] - b[2] for b in blobs) - 40, min(b[1] - b[3] for b in blobs) - 40,
                max(b[0] + b[2] for b in blobs) + 40, max(b[1] + b[3] for b in blobs) + 40)
    if box[0].stop <= box[0].start:
        return
    X, Y = c.grid(box)
    wx = X + (fbm(X / 42, Y / 42, 4, seed) - .5) * 48 * warp
    wy = Y + (fbm(X / 36, Y / 36, 4, seed + 9) - .5) * 32 * warp
    d = density(wx, wy, blobs)
    d = d + (fbm(X / 13, Y / 13, 3, seed + 5) - .5) * .38 * np.clip(d * 4, 0, 1)
    facing = np.clip(.66 + (d - density(wx + 14, wy - 22, blobs)) * 1.25, 0, 1)
    c.over(mix(shade, lit, facing), smooth(.02, .6, d) * opacity, box)


def billows(x0, x1, y, size, seed, count=None):
    """Blobs for a bank of cloud along a line."""
    rng = np.random.default_rng(seed)
    count = count or max(3, int((x1 - x0) / (size * .7)))
    blobs = []
    for i in range(count):
        x = x0 + (x1 - x0) * (i + rng.uniform(.2, .8)) / count
        r = size * rng.uniform(.7, 1.2)
        blobs.append((x, y + rng.uniform(-.18, .18) * size, r, r * .66))
        if rng.random() < .7:
            blobs.append((x + rng.uniform(-.4, .4) * r, y - r * .45, r * .55, r * .46))
    return blobs


def mist(c, x, y, rx, ry, seed=1, opacity=.9, color=PAGE):
    box = c.box(x - rx, y - ry, x + rx, y + ry)
    if box[0].stop <= box[0].start:
        return
    X, Y = c.grid(box)
    q = ((X - x) / rx) ** 2 + ((Y - y) / ry) ** 2
    alpha = np.clip(1 - q, 0, 1) ** 1.1 * (.35 + 1.3 * fbm(X / 80, Y / 22, 4, seed))
    c.over(color, alpha * opacity, box)


def waterfall(c, x, y0, y1, width, seed=1):
    box = c.box(x - width * 2.4, y0, x + width * 2.4, y1)
    if box[0].stop <= box[0].start:
        return
    X, Y = c.grid(box)
    t = np.clip((Y - y0) / (y1 - y0), 0, 1)
    bend = (fbm(Y / 90, Y * 0, 3, seed) - .5) * width * 1.6
    u = (X - x - bend) / (width * (.5 + .9 * t))
    streaks = .45 + 1.1 * ridged(X / 2.6, Y / 60, 3, seed + 1)
    alpha = np.clip(1 - u * u, 0, 1) * streaks * smooth(0, .08, t) * (1 - smooth(.72, 1, t))
    c.over(WHITE, alpha * .95, box)
    mist(c, x, y1 - 6, width * 3.4, width * 1.7, seed + 2, .95, WHITE)


# ---------- Trees ----------

def shades(dark, mid, light, f):
    a, b = (dark, mid) if f < .5 else (mid, light)
    t = f * 2 if f < .5 else f * 2 - 1
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3)) + (255,)


def foliage(pen, rng, cx, cy, rx, ry, colors, dot, density_=1.0):
    n = int(rx * ry * .42 * density_) + 30
    angle = rng.random(n) * math.tau
    reach = np.sqrt(rng.random(n))
    dx = np.cos(angle) * reach * rx
    dy = np.sin(angle) * reach * ry - (1 - reach ** 2) * ry * .35
    light = np.clip(.5 + dx / rx * .26 - dy / ry * .5 + (rng.random(n) - .5) * .42, 0, 1)
    for i in np.argsort(light):
        pen.dot(cx + dx[i], cy + dy[i], dot * rng.uniform(.65, 1.45), shades(*colors, float(light[i])))


GOLDEN = ((150, 109, 56), (208, 168, 100), (252, 230, 178))
BLOSSOM = ((208, 193, 180), (244, 236, 225), (255, 254, 251))
PEACH = ((214, 172, 154), (241, 212, 196), (255, 243, 232))


def tree(c, x, y, h, colors=GOLDEN, seed=1, lean=0.0, haze=0.0, opacity=1.0):
    """A wind-shaped tree: a crooked trunk and flat clouds of leaves."""
    rng = np.random.default_rng(seed)
    box = c.box(x - h * 1.1, y - h * 1.3, x + h * 1.1, y + h * .12)
    if box[0].stop <= box[0].start:
        return
    image, pen = c.pen(box)
    side = 1 if rng.random() < .5 else -1
    top = (x + lean * h * .4 + side * h * .06, y - h * .68)
    trunk = cubic((x, y), (x - side * h * .09, y - h * .27), (x + side * h * .2 + lean * h * .2, y - h * .42), top, 34)
    for i, (px, py) in enumerate(trunk):
        pen.dot(px, py, max(.6, h * (.056 - .036 * i / 33)), BRONZE + (255,))
    pads = [(top[0], top[1] - h * .06, h * .3, h * .14)]
    for t, way, reach, rise in ((.42, -side, .46, .08), (.66, side, .44, .1), (.86, -side, .3, .18)):
        base = trunk[int(t * 33)]
        end = (base[0] + way * h * reach + lean * h * .12, base[1] - h * rise)
        pen.line(quad(base, (base[0] + way * h * reach * .42, base[1] - h * rise * 1.5), end), BRONZE + (255,), max(.8, h * .024))
        pads.append((end[0], end[1] - h * .02, h * .25 * rng.uniform(.85, 1.2), h * .1))
    for cx, cy, rx, ry in pads:
        foliage(pen, rng, cx, cy, rx, ry, colors, max(.75, h / 62))
    c.stamp(image, box, opacity, haze)


def bush(c, x, y, r, colors=BLOSSOM, seed=1, haze=0.0, opacity=1.0):
    """A round cloud of blossom."""
    rng = np.random.default_rng(seed)
    box = c.box(x - r * 1.7, y - r * 1.6, x + r * 1.7, y + r)
    if box[0].stop <= box[0].start:
        return
    image, pen = c.pen(box)
    for dx, dy, scale in ((-.7, .1, .7), (.7, .15, .66), (0, -.34, 1), (.3, .28, .7), (-.2, .3, .66)):
        foliage(pen, rng, x + dx * r, y + dy * r, r * .68 * scale + r * .1, r * .5 * scale + r * .06, colors, max(.7, r / 25), 1.15)
    for _ in range(int(r * .7)):
        pen.dot(x + rng.uniform(-1.1, 1.1) * r, y + rng.uniform(-.7, .4) * r, max(.6, r / 36), GOLD + (255,))
    c.stamp(image, box, opacity, haze)


# ---------- Buildings ----------

def roof(c, cx, eave, span, rise, ribs=True):
    """One curved golden roof, its eave at height `eave`."""
    half = span / 2
    ridge = eave - rise
    tip = eave - rise * .46
    left_slope = cubic((cx - half, tip), (cx - half * .74, eave - rise * .03), (cx - half * .42, eave - rise * .42), (cx - half * .34, ridge))
    right_slope = [(2 * cx - x, y) for x, y in reversed(left_slope)]
    under = quad((cx + half, tip), (cx + half * .82, eave + rise * .2), (cx + half * .56, eave + rise * .1))
    under_left = [(2 * cx - x, y) for x, y in reversed(under)]
    shape = left_slope + right_slope + under + under_left
    c.fill(shape, (160, 114, 58), (240, 208, 138), across=True)
    c.fill(shape, (255, 236, 190), (178, 130, 70), alpha=.34)
    if ribs:
        for k in range(-7, 8):
            top = (cx + k / 7 * half * .33, ridge + 1)
            low = (cx + k / 7 * half * .86, eave + rise * .07 - (k / 7) ** 4 * rise * .22)
            line = quad(top, (top[0] + (low[0] - top[0]) * .25, eave - rise * .12), low)
            c.stroke(line, (138, 96, 48), max(.5, span * .007), .42)
            c.stroke([(x + span * .009, y) for x, y in line], (255, 234, 184), max(.4, span * .004), .45)
    edge = list(reversed(under_left)) + under[::-1]
    edge = [(x, y) for x, y in sorted(edge)]
    c.stroke(edge, (255, 236, 186), max(1.0, rise * .1), .98)
    c.stroke([(x, y + rise * .085) for x, y in edge], (146, 102, 52), max(.7, rise * .05), .85)
    for i in range(1, len(edge) - 1, max(1, len(edge) // 17)):
        c.glow(edge[i][0], edge[i][1] + rise * .06, max(1.0, rise * .07), color=(255, 232, 178), power=.35)
    c.fill([(cx - half * .36, ridge - rise * .08), (cx + half * .36, ridge - rise * .08), (cx + half * .34, ridge + rise * .09), (cx - half * .34, ridge + rise * .09)], (246, 218, 156), (172, 124, 66))
    for way in (-1, 1):                               # the upturned ends
        base = (cx + way * half * .34, ridge)
        c.stroke(quad(base, (base[0] + way * rise * .3, ridge - rise * .06), (base[0] + way * rise * .22, ridge - rise * .42)), (196, 148, 80), max(1.0, rise * .1))
        c.stroke(quad((cx + way * half, tip), (cx + way * (half + rise * .14), tip - rise * .06), (cx + way * (half + rise * .1), tip - rise * .3)), (222, 180, 108), max(.8, rise * .07))


def storey(c, cx, floor, width, height, door=False, light=False):
    """Walls, posts, lattice windows and a railing. Returns where the windows are."""
    half = width / 2
    windows = []
    posts = 6
    for i in range(posts - 1):
        x0 = cx - half + width * i / (posts - 1) + width * .03
        x1 = cx - half + width * (i + 1) / (posts - 1) - width * .03
        middle = door and i == (posts - 2) // 2
        windows.append((x0, floor - height * (.86 if middle else .78), x1, floor - height * (.0 if middle else .28), middle))
    if light:
        return windows
    c.fill([(cx - half, floor - height), (cx + half, floor - height), (cx + half, floor), (cx - half, floor)], (236, 218, 184), (255, 244, 219), across=True)
    c.fill([(cx - half, floor - height), (cx + half, floor - height), (cx + half, floor - height * .66), (cx - half, floor - height * .66)], (140, 104, 68), (236, 218, 184), alpha=.6)
    for x0, y0, x1, y1, middle in windows:
        if middle:
            mid = (x0 + x1) / 2
            r = (x1 - x0) / 2
            arch = [(x0, y1)] + [(mid - r * math.cos(a), y0 + r - r * math.sin(a)) for a in np.linspace(0, math.pi, 16)] + [(x1, y1)]
            c.fill(arch, (112, 80, 50), (170, 128, 82))
            c.stroke(arch, (228, 192, 126), max(.8, width * .012))
        else:
            c.fill([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], (152, 112, 72), (188, 150, 102))
            for t in (1 / 3, 2 / 3):
                c.stroke([(x0 + (x1 - x0) * t, y0), (x0 + (x1 - x0) * t, y1)], (240, 218, 170), max(.4, width * .006), .8)
            c.stroke([(x0, (y0 + y1) / 2), (x1, (y0 + y1) / 2)], (240, 218, 170), max(.4, width * .006), .8)
    for i in range(posts):
        x = cx - half + width * i / (posts - 1)
        c.fill([(x - width * .018, floor - height), (x + width * .018, floor - height), (x + width * .018, floor), (x - width * .018, floor)], (172, 124, 70), (232, 196, 132), across=True)
    rail = floor - height * .24
    c.stroke([(cx - half * 1.14, rail), (cx + half * 1.14, rail)], (255, 248, 232), max(1.0, height * .07))
    c.stroke([(cx - half * 1.14, floor), (cx + half * 1.14, floor)], (226, 196, 140), max(1.0, height * .08))
    for x in np.linspace(cx - half * 1.14, cx + half * 1.14, 17):
        c.stroke([(x, rail), (x, floor)], (248, 236, 210), max(.6, width * .009))
    return windows


def temple(c, cx, base, width, tiers=3, light=False):
    """A tiered hall standing on `base`, its widest roof `width` across."""
    floor = base
    spots = []
    for i in range(tiers):
        scale = 1 - i * .18
        span = width * scale
        height = width * .165 * scale
        rise = width * .135 * scale
        spots += storey(c, cx, floor, span * (.62 if i else .66), height, door=not i, light=light)
        eave = floor - height
        if not light:
            roof(c, cx, eave, span, rise, ribs=width > 90)
        floor = eave - rise * .82
    crown = floor - width * .135 * (1 - (tiers - 1) * .18) * .12
    if light:
        for x0, y0, x1, y1, middle in spots:
            c.fill([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], (255, 232, 170), (255, 214, 130), alpha=.92)
            c.glow((x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) * 1.25, (y1 - y0) * 1.1, (255, 210, 122), .5, 1.6)
        c.glow(cx, crown - width * .17, width * .14, color=(255, 236, 178), alpha=.95, power=1.4)
        return crown - width * .2
    c.fill([(cx - width * .018, crown), (cx + width * .018, crown), (cx + width * .004, crown - width * .19), (cx - width * .004, crown - width * .19)], (176, 128, 68), (244, 214, 150), across=True)
    for k, (dy, r) in enumerate(((.035, .036), (.082, .028), (.122, .021), (.19, .014))):
        c.glow(cx, crown - width * dy, width * r, color=(214, 170, 98), power=.18)
        c.glow(cx + width * r * .3, crown - width * dy - width * r * .3, width * r * .5, color=(255, 240, 200), power=1.0)
    return crown - width * .2


def terrace(c, cx, top, width, depth):
    """A white marble platform with a balustrade."""
    c.fill([(cx - width / 2, top), (cx + width / 2, top), (cx + width * .43, top + depth), (cx - width * .43, top + depth)], (255, 252, 245), (214, 200, 182))
    c.stroke([(cx - width / 2, top), (cx + width / 2, top)], (232, 204, 148), max(1.2, depth * .12))
    c.stroke([(cx - width * .47, top + depth * .5), (cx + width * .47, top + depth * .5)], (255, 252, 244), max(1.0, depth * .1), .9)
    for x in np.linspace(cx - width * .48, cx + width * .48, max(9, int(width / 13))):
        c.stroke([(x, top - depth * .6), (x, top)], (255, 251, 242), 2.2)
        c.glow(x, top - depth * .62, 2.6, color=(226, 190, 122), power=.3)
    c.stroke([(cx - width * .48, top - depth * .45), (cx + width * .48, top - depth * .45)], (255, 250, 240), 1.8)


def arch_gate(c, x, y, size, light=False):
    """A memorial arch with three golden roofs, where the climb begins."""
    if light:
        for way in (-1, 1):
            c.glow(x + way * size * .34, y - size * .28, size * .2, color=(255, 214, 132), alpha=.95, power=1.3)
        return
    for dx, high in ((-.48, .5), (.48, .5), (-.2, .72), (.2, .72)):
        c.fill([(x + (dx - .035) * size, y), (x + (dx + .035) * size, y), (x + (dx + .03) * size, y - high * size), (x + (dx - .03) * size, y - high * size)], (150, 110, 70), (228, 192, 128), across=True)
    for x0, x1, high, thick in ((-.54, -.16, .42, .055), (.16, .54, .42, .055), (-.25, .25, .54, .065), (-.25, .25, .68, .035)):
        c.fill([(x + x0 * size, y - (high + thick) * size), (x + x1 * size, y - (high + thick) * size), (x + x1 * size, y - high * size), (x + x0 * size, y - high * size)], (250, 236, 206), (196, 156, 100))
    roof(c, x - size * .36, y - size * .53, size * .46, size * .12, ribs=False)
    roof(c, x + size * .36, y - size * .53, size * .46, size * .12, ribs=False)
    roof(c, x, y - size * .74, size * .66, size * .16, ribs=False)


def lantern(c, x, y, size=1.0):
    c.glow(x, y - 4 * size, 17 * size, color=(255, 208, 120), alpha=.9, power=1.7)
    c.glow(x, y - 4 * size, 4.2 * size, color=(255, 244, 208), power=.5)


# ---------- Birds ----------

def crane(c, x, y, span, lift=.6, way=1, haze=0.0, opacity=1.0, tilt=0.0):
    """A golden crane in flight. `lift` raises or lowers the wings, `way` is its heading."""
    box = c.box(x - span, y - span, x + span, y + span)
    if box[0].stop <= box[0].start:
        return
    image, pen = c.pen(box)
    cos, sin = math.cos(tilt), math.sin(tilt)

    def q(dx, dy):
        dx *= way
        return (x + (dx * cos - dy * sin) * span, y + (dx * sin + dy * cos) * span)

    def wing(back, scale, color, edge):
        h = lift * scale
        lead = cubic(q(.09 - back, -.01), q(.07 - back, -.2 * h), q(-.04 - back, -.42 * h), q(-.3 - back, -.5 * h), 18)
        feathers = []
        tips = [(-.3, -.5), (-.24, -.37), (-.28, -.34), (-.19, -.25), (-.23, -.21), (-.14, -.14), (-.19, -.09), (-.09, -.03)]
        for tx, ty in tips:
            feathers.append(q(tx - back, ty * h))
        shape = lead + feathers + [q(-.1 - back, .012)]
        pen.poly(shape, color)
        pen.line(lead, edge, span * .012)

    wing(.085, .8, (178, 136, 78, 255), (206, 168, 104, 255))
    pen.line([q(-.16, .016), q(-.3, .032), q(-.42, .05)], (170, 128, 72, 255), span * .007)
    pen.line([q(-.16, .03), q(-.29, .052), q(-.4, .078)], (170, 128, 72, 255), span * .007)
    pen.poly(cubic(q(-.27, .006), q(-.12, -.055), q(.07, -.05), q(.14, -.012), 16)
             + cubic(q(.14, -.012), q(.07, .052), q(-.1, .048), q(-.27, .006), 16), (238, 208, 146, 255))
    pen.poly([q(-.24, .006), q(-.36, -.012), q(-.34, .012), q(-.37, .032), q(-.23, .018)], (224, 188, 124, 255))
    neck = cubic(q(.1, -.014), q(.2, -.02), q(.23, -.07), q(.33, -.086), 16)
    for i, (px, py) in enumerate(neck):
        pen.dot(px, py, span * (.021 - .009 * i / 15), (242, 214, 154, 255))
    pen.dot(*q(.34, -.087), span * .017, (240, 208, 144, 255))
    pen.poly([q(.35, -.097), q(.44, -.074), q(.35, -.078)], (178, 134, 74, 255))
    wing(0, 1.0, (228, 190, 120, 255), (255, 236, 188, 255))
    c.stamp(image, box, opacity, haze)


# ---------- The mountain (900 x 1200) ----------

SUMMIT_X, TERRACE = 481, 392
PEAK = [
    ([(372, 481), (620, 462), (900, 486), (1200, 468)],
     [(376, 72), (450, 90), (580, 112), (760, 146), (920, 188), (1100, 236), (1200, 260)], 66),
    ([(590, 372), (900, 340), (1200, 322)], [(586, 34), (660, 62), (880, 86), (1200, 140)], 30),
    ([(622, 604), (900, 640), (1200, 668)], [(618, 34), (700, 66), (900, 92), (1200, 150)], 26),
    ([(462, 556), (640, 588), (900, 604)], [(466, 18), (540, 40), (720, 58), (900, 74)], 4),
    ([(528, 392), (700, 372), (900, 350)], [(522, 16), (590, 36), (760, 52), (900, 66)], -2),
    ([(742, 280), (950, 250), (1200, 244)], [(736, 26), (820, 56), (940, 74), (1200, 132)], 12),
    ([(776, 706), (950, 736), (1200, 752)], [(770, 28), (850, 58), (960, 78), (1200, 130)], 14),
    ([(880, 138), (1000, 152), (1200, 166)], [(868, 20), (950, 58), (1200, 134)], 40),
    ([(916, 800), (1050, 792), (1200, 786)], [(908, 20), (1000, 60), (1200, 142)], 46),
]


def mountain_far():
    c = Canvas(900, 1200)
    c.glow(481, 420, 500, 520, SKY, .8, 1.1)
    rock(c, [([(486, 74), (1200, 56)], [(486, 20), (560, 44), (820, 66), (1180, 96)], 0),
             ([(590, 182), (1200, 190)], [(590, 16), (660, 40), (900, 54), (1180, 90)], -10),
             ([(700, 30), (1200, 20)], [(700, 20), (770, 50), (1180, 100)], 8),
             ([(540, 842), (1200, 860)], [(540, 18), (620, 46), (860, 60), (1180, 94)], 0),
             ([(668, 752), (1200, 738)], [(668, 15), (740, 38), (920, 52), (1180, 86)], -10)],
         seed=31, haze=.5, fog=(800, 1070), gold=.55, detail=.8)
    islets = [(150, 318, 66, 41), (768, 456, 60, 43), (792, 214, 30, 47), (104, 604, 34, 53)]
    for x, y, r, seed in islets:                                       # floating islets
        rock(c, [([(y, x), (y + r * 2.6, x + r * .08)], [(y, r * .72), (y + r * .42, r), (y + r * 1.3, r * .5), (y + r * 2.35, r * .05)], 0),
                 ([(y + r * .2, x - r * .55), (y + r * 1.9, x - r * .4)], [(y + r * .2, r * .3), (y + r * .6, r * .46), (y + r * 1.7, r * .04)], -8),
                 ([(y + r * .16, x + r * .6), (y + r * 2.1, x + r * .42)], [(y + r * .16, r * .28), (y + r * .7, r * .44), (y + r * 1.9, r * .04)], -6)],
             seed=seed, haze=.3, gold=.8, detail=.75)
        mist(c, x, y + r * 2.1, r * 1.5, r * .6, seed, .85)
        cloud(c, billows(x - r * 1.4, x + r * 1.3, y + r * 1.75, r * .4, seed), seed, .85)
    temple(c, 150, 326, 86, 3)
    temple(c, 768, 464, 74, 2)
    tree(c, 196, 334, 40, seed=5, haze=.18)
    tree(c, 108, 336, 30, BLOSSOM, seed=6, haze=.18)
    tree(c, 804, 470, 36, seed=7, haze=.18)
    tree(c, 806, 222, 22, seed=8, haze=.34)
    tree(c, 108, 610, 24, seed=9, haze=.3)
    for x, y, span, lift, way in ((250, 150, 34, .7, 1), (214, 190, 24, .35, 1), (660, 130, 30, .55, -1)):
        crane(c, x, y, span, lift, way, haze=.28)
    cloud(c, billows(-60, 250, 790, 62, 61), 61, .8, warp=1.2)
    cloud(c, billows(650, 960, 746, 66, 62), 62, .8, warp=1.2)
    cloud(c, billows(-40, 280, 990, 76, 63), 63, .92)
    cloud(c, billows(620, 940, 980, 80, 64), 64, .92)
    c.melt(left=54, right=54, top=90, bottom=150)
    c.save('summit-far.webp', 74, width=720)


def halo(c, x=SUMMIT_X, y=282, size=1.0):
    c.glow(x, y, 400 * size, color=(249, 224, 170), alpha=.78, power=1.5)
    for k in range(18):                                                     # rays
        angle = k / 18 * math.tau + .11
        long = (420 if k % 2 else 330) * size
        spread = .045 if k % 2 else .03
        points = [(x, y), (x + math.cos(angle - spread) * long, y + math.sin(angle - spread) * long),
                  (x + math.cos(angle + spread) * long, y + math.sin(angle + spread) * long)]
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        box = c.box(min(xs), min(ys), max(xs), max(ys))
        image = Image.new('L', (max(1, box[1].stop - box[1].start), max(1, box[0].stop - box[0].start)), 0)
        ImageDraw.Draw(image).polygon([(px * SS - box[1].start, py * SS - box[0].start) for px, py in points], fill=255)
        X, Y = c.grid(box)
        fade = np.clip(1 - np.hypot(X - x, Y - y) / long, 0, 1)
        c.over((255, 236, 190), blur(np.asarray(image, np.float32) / 255, 3 * SS) * fade * .8, box)
    box = c.box(x - 170 * size, y - 170 * size, x + 170 * size, y + 170 * size)
    X, Y = c.grid(box)
    r = np.hypot(X - x, Y - y)
    disc = mix((255, 244, 214), (249, 221, 166), smooth(y - 150 * size, y + 150 * size, Y))
    c.over(disc, (1 - smooth(148 * size, 156 * size, r)) * (.9 - .42 * smooth(y, y + 150 * size, Y)), box)
    for radius, alpha, width in ((178, .7, 2.2), (222, .42, 1.6), (274, .24, 1.3)):
        points = [(x + math.cos(a) * radius * size, y + math.sin(a) * radius * size) for a in np.linspace(0, math.tau, 140)]
        c.stroke(points, (214, 176, 108), width, alpha)


def mountain_halo():
    c = Canvas(900, 1200)
    halo(c)
    c.melt(left=30, right=30, top=20, bottom=200)
    c.save('summit-halo.webp', 76, width=720)


def stairs(c, path):
    steps, _ = along(path, 10.5)
    points = [(x, y) for x, y, _, _ in steps]
    c.stroke(points, (132, 112, 94), 32, .34, soft=5)                     # the cut in the rock
    for i, (x, y, tx, ty) in enumerate(steps):
        k = i / max(1, len(steps) - 1)
        half = 17 - 8.5 * k
        nx, ny = -ty, tx
        corners = [(x + nx * half - tx * 3.6, y + ny * half - ty * 3.6), (x + nx * half + tx * 3.6, y + ny * half + ty * 3.6),
                   (x - nx * half + tx * 3.6, y - ny * half + ty * 3.6), (x - nx * half - tx * 3.6, y - ny * half - ty * 3.6)]
        c.fill([(px, py + 4.4) for px, py in corners], (160, 140, 118), alpha=.8)
        c.fill(corners, (255, 253, 247), (240, 229, 210))
    for side in (1, -1):                                                  # golden balustrades
        rail = [((x + nx * (19 - 8.5 * i / len(steps)) * side, y + ny * (19 - 8.5 * i / len(steps)) * side - (8 - 4 * i / len(steps))))
                for i, (x, y, nx, ny) in enumerate((x, y, -ty, tx) for x, y, tx, ty in steps)]
        c.stroke(rail, (192, 150, 86), 2.1, .92)
        for i in range(2, len(rail), 4):
            x, y = rail[i]
            k = i / len(rail)
            c.stroke([(x, y), (x, y + 9 - 4 * k)], (188, 146, 84), 2.0 - .8 * k)
            c.glow(x, y - .5, 3.2 - 1.3 * k, color=(248, 222, 164), power=.25)


def mountain_peak():
    c = Canvas(900, 1200)
    path = route()
    rock(c, PEAK, seed=3, fog=(1058, 1215), gold=.9)
    waterfall(c, 648, 690, 884, 9, 5)
    waterfall(c, 316, 742, 884, 8, 8)
    mist(c, 392, 470, 92, 15, 11, .72, WHITE)
    mist(c, 584, 540, 86, 14, 12, .65, WHITE)
    mist(c, 250, 780, 190, 34, 13, .8)
    mist(c, 706, 900, 200, 40, 14, .8)
    for x, y, h, seed, lean in ((362, 566, 58, 21, -.5), (582, 500, 46, 22, .6), (634, 650, 66, 23, .5),
                                (306, 708, 76, 24, -.6), (694, 790, 74, 25, .4), (262, 934, 92, 26, -.5),
                                (724, 996, 84, 27, .6), (168, 990, 70, 28, -.3), (560, 848, 40, 29, .7),
                                (406, 772, 34, 30, -.6)):
        tree(c, x, y, h, seed=seed, lean=lean)
    for x, y, r, seed, colors in ((648, 566, 22, 31, BLOSSOM), (330, 826, 30, 32, BLOSSOM), (742, 902, 34, 33, PEACH),
                                  (214, 900, 30, 34, BLOSSOM), (372, 476, 17, 35, PEACH), (690, 1066, 36, 36, BLOSSOM)):
        bush(c, x, y, r, colors, seed)
    stairs(c, path)
    for x, y, h, seed, lean in ((628, 1022, 70, 41, .5), (212, 1074, 58, 42, -.4)):
        tree(c, x, y, h, seed=seed, lean=lean)
    arch_gate(c, 250, 1108, 112)
    # the summit
    terrace(c, SUMMIT_X, TERRACE - 4, 238, 20)
    tree(c, 388, 388, 54, seed=51, lean=-.7)
    tree(c, 578, 388, 46, seed=52, lean=.7)
    temple(c, SUMMIT_X, TERRACE - 8, 208, 3)
    temple(c, 392, TERRACE - 6, 56, 1)
    temple(c, 570, TERRACE - 6, 52, 1)
    bush(c, 358, 396, 17, BLOSSOM, 53)
    bush(c, 606, 400, 15, PEACH, 54)
    mist(c, SUMMIT_X - 96, TERRACE + 26, 82, 13, 15, .85, WHITE)
    mist(c, SUMMIT_X + 104, TERRACE + 30, 78, 12, 16, .85, WHITE)
    cloud(c, billows(-70, 190, 1150, 72, 81), 81, .97)
    cloud(c, billows(690, 970, 1138, 78, 82), 82, .97)
    cloud(c, billows(120, 800, 1196, 70, 83), 83, .96)
    c.melt(left=36, right=36, bottom=70)
    c.save('summit-peak.webp', 80)


def mountain_light():
    c = Canvas(900, 1200)
    temple(c, SUMMIT_X, TERRACE - 8, 208, 3, light=True)
    temple(c, 392, TERRACE - 6, 56, 1, light=True)
    temple(c, 570, TERRACE - 6, 52, 1, light=True)
    steps, _ = along(route(), 74)
    for i, (x, y, tx, ty) in enumerate(steps[1:-1], 1):
        k = i / len(steps)
        side = 1 if i % 2 else -1
        lantern(c, x - ty * (18 - 7 * k) * side, y + tx * (18 - 7 * k) * side - 6, 1.05 - .4 * k)
    arch_gate(c, 250, 1108, 112, light=True)
    c.save('summit-light.webp', 72, width=720)


def mountain_cloud():
    c = Canvas(900, 360)
    cloud(c, billows(-90, 990, 318, 92, 91), 91, 1.0, shade=(236, 224, 208))
    cloud(c, billows(-60, 330, 262, 74, 92), 92, .96)
    cloud(c, billows(590, 960, 250, 78, 93), 93, .96)
    cloud(c, billows(230, 690, 344, 80, 94), 94, 1.0)
    c.melt(left=40, right=40, top=30, bottom=80)
    c.save('summit-cloud.webp', 78, width=720)


def mountain_birds():
    c = Canvas(900, 640)
    for x, y, span, lift, way, tilt in ((178, 246, 92, .9, 1, -.12), (282, 166, 58, .45, 1, -.06), (96, 398, 46, .7, 1, -.18),
                                        (706, 150, 108, 1.0, -1, .14), (620, 268, 62, .35, -1, .06), (790, 372, 48, .75, -1, .2),
                                        (370, 74, 34, .6, 1, -.1), (560, 62, 30, .8, -1, .1)):
        crane(c, x, y, span, lift, way, tilt=tilt, haze=0 if span > 55 else .18)
    c.save('summit-birds.webp', 82, width=720)


# ---------- The lotus (600 x 420) ----------

def petal(c, x, y, angle, length, width, base=(248, 224, 190), tip=(255, 252, 247), blush=(244, 213, 198)):
    ux, uy = math.sin(angle), -math.cos(angle)          # angle from upright, clockwise
    px, py = -uy, ux

    def q(side, far):
        return (x + ux * far * length + px * side * width, y + uy * far * length + py * side * width)

    shape = cubic(q(0, 0), q(-.82, .2), q(-.6, .76), q(0, 1), 30) + cubic(q(0, 1), q(.6, .76), q(.82, .2), q(0, 0), 30)
    xs, ys = [a for a, _ in shape], [b for _, b in shape]
    box = c.box(min(xs) - 2, min(ys) - 2, max(xs) + 2, max(ys) + 2)
    image = Image.new('L', (max(1, box[1].stop - box[1].start), max(1, box[0].stop - box[0].start)), 0)
    ImageDraw.Draw(image).polygon([(a * SS - box[1].start, b * SS - box[0].start) for a, b in shape], fill=255)
    X, Y = c.grid(box)
    far = ((X - x) * ux + (Y - y) * uy) / length
    side = np.abs((X - x) * px + (Y - y) * py) / width
    color = mix(base, tip, smooth(.05, .66, far))
    color = mix(color, blush, smooth(.66, 1, far) * .85)
    color = mix(color, (222, 190, 148), smooth(.16, .62, side) * .42)
    mask = np.asarray(image, np.float32) / 255
    c.over((150, 120, 84), blur(mask, 4 * SS) * .2, box)        # the shadow it casts
    c.over(color, mask, box)
    c.stroke(shape, (214, 172, 108), 1.3, .85)
    c.stroke(quad(q(0, .08), q(.05, .5), q(0, .88)), (255, 255, 252), 1.6, .8)


def lotus():
    c = Canvas(600, 420)
    c.glow(300, 235, 270, 210, WARM, .75, 1.5)
    cloud(c, billows(40, 560, 352, 56, 201), 201, .95, shade=(232, 219, 202))
    for angle, length, width in ((-1.2, 150, 54), (1.2, 150, 54), (-.78, 176, 58), (.78, 176, 58), (-.3, 196, 58), (.3, 196, 58)):
        petal(c, 300, 312, angle, length, width, base=(238, 206, 164))
    for angle, length, width in ((-.98, 140, 50), (.98, 140, 50), (-.52, 160, 54), (.52, 160, 54), (0, 176, 52)):
        petal(c, 300, 322, angle, length, width)
    c.glow(300, 262, 62, 40, (255, 208, 120), .9, 1.2)
    rng = np.random.default_rng(9)
    for _ in range(46):
        a = rng.uniform(-1.25, 1.25)
        far = rng.uniform(30, 66)
        top = (300 + math.sin(a) * far, 286 - math.cos(a) * far * .62)
        c.stroke([(300 + math.sin(a) * 12, 296), top], (214, 164, 84), 1.1, .9)
        c.glow(top[0], top[1], 3.4, color=(222, 170, 80), power=.3)
    for angle, length, width, y in ((-1.52, 132, 46, 334), (1.52, 132, 46, 334), (-1.06, 112, 50, 338), (1.06, 112, 50, 338), (-.4, 96, 50, 342), (.4, 96, 50, 342)):
        petal(c, 300 + math.sin(angle) * 12, y, angle, length, width)
    cloud(c, billows(60, 250, 376, 46, 202), 202, .96)
    cloud(c, billows(350, 540, 378, 46, 203), 203, .96)
    cloud(c, billows(200, 400, 396, 40, 204), 204, .94)
    for _ in range(26):
        x, y = rng.uniform(70, 530), rng.uniform(60, 320)
        c.glow(x, y, rng.uniform(2.4, 5), color=(232, 190, 112), alpha=rng.uniform(.4, .8), power=1.2)
    c.melt(left=60, right=60, top=50, bottom=40)
    c.save('lotus.webp', 82)


# ---------- The bridge, under Insights (900 x 420) ----------

def bridge():
    c = Canvas(900, 420)
    c.glow(640, 250, 420, 240, SKY, .6, 1.1)
    halo(c, 728, 150, .42)
    rock(c, [([(150, 74), (420, 66)], [(150, 14), (220, 40), (420, 70)], 0), ([(196, 150), (420, 160)], [(196, 14), (260, 34), (420, 56)], -8)],
         seed=211, haze=.5, fog=(300, 410), gold=.5, detail=.7)
    rock(c, [([(212, 742), (460, 752)], [(212, 46), (260, 66), (340, 80), (460, 106)], 20),
             ([(250, 838), (460, 850)], [(250, 18), (300, 40), (460, 70)], 0),
             ([(280, 668), (460, 662)], [(280, 14), (330, 32), (460, 58)], 4)], seed=212, fog=(360, 446), gold=.9)
    temple(c, 742, 216, 128, 3)
    tree(c, 800, 236, 52, seed=213, lean=.6)
    bush(c, 690, 244, 17, PEACH, 214)
    rock(c, [([(286, 96), (460, 90)], [(286, 34), (330, 58), (460, 90)], 10), ([(318, 170), (460, 176)], [(318, 16), (360, 34), (460, 50)], 0)],
         seed=215, fog=(360, 446), gold=.85)
    tree(c, 92, 296, 70, seed=216, lean=-.4)
    bush(c, 156, 318, 22, BLOSSOM, 217)
    # The bridge: an arched deck on a wall with three round openings.
    top = quad((128, 318), (398, 176), (684, 292), 60)
    under = [(x, y + 22) for x, y in top]
    wall = under[:]
    wall += [(684, 384)]
    for x0, x1 in ((566, 636), (362, 486), (196, 286)):
        r = (x1 - x0) / 2
        wall += [(x1, 384)] + [(x0 + r + r * math.cos(a), 384 - r * 1.04 * math.sin(a)) for a in np.linspace(0, math.pi, 24)] + [(x0, 384)]
    wall += [(128, 384)]
    c.fill(wall, (248, 242, 232), (222, 208, 188))
    for x0, x1 in ((566, 636), (362, 486), (196, 286)):
        r = (x1 - x0) / 2
        c.stroke([(x0 + r + (r + 4) * math.cos(a), 384 - (r + 4) * 1.04 * math.sin(a)) for a in np.linspace(0, math.pi, 30)], (212, 172, 108), 3, .95)
    c.fill(top + under[::-1], (255, 252, 244), (238, 224, 200))
    c.stroke(top, (214, 172, 106), 3)
    c.stroke(under, (196, 156, 96), 2, .8)
    rail = [(x, y - 17) for x, y in top]
    c.stroke(rail, (253, 244, 224), 4)
    c.stroke([(x, y - 19) for x, y in rail], (210, 170, 106), 1.4, .9)
    for i in range(1, len(top) - 1, 4):
        x, y = top[i]
        c.stroke([(x, y), (x, y - 19)], (246, 232, 206), 3.4)
        c.glow(x, y - 22, 3.6, color=(216, 176, 110), power=.25)
    for x, y, span, lift, way in ((330, 112, 56, .8, 1), (420, 78, 34, .4, 1), (520, 122, 28, .7, -1)):
        crane(c, x, y, span, lift, way, haze=.1)
    cloud(c, billows(-60, 300, 400, 56, 218), 218, .97)
    cloud(c, billows(240, 660, 420, 50, 219), 219, .95)
    cloud(c, billows(620, 960, 396, 56, 220), 220, .97)
    mist(c, 450, 376, 300, 28, 221, .7)
    c.melt(left=70, right=70, top=96, bottom=30)
    c.save('bridge.webp', 78, width=780)


# ---------- The sky behind a screen's title (900 x 520) ----------

def sky():
    c = Canvas(900, 520)
    c.glow(700, 140, 520, 330, SKY, .7, 1.2)
    halo(c, 712, 168, .55)
    rock(c, [([(232, 742), (520, 752)], [(232, 24), (290, 50), (380, 66), (520, 96)], 0),
             ([(288, 838), (520, 856)], [(288, 20), (350, 48), (520, 84)], 6)], seed=231, haze=.34, fog=(360, 500), gold=.8, detail=.8)
    temple(c, 744, 240, 92, 3)
    tree(c, 786, 254, 34, seed=232, haze=.2)
    rock(c, [([(300, 60), (520, 52)], [(300, 14), (370, 40), (520, 76)], 0), ([(356, 146), (520, 154)], [(356, 12), (420, 34), (520, 56)], -6)],
         seed=233, haze=.56, fog=(400, 500), gold=.5, detail=.7)
    cloud(c, billows(480, 960, 396, 58, 234), 234, .92)
    cloud(c, billows(-60, 330, 440, 56, 235), 235, .9)
    cloud(c, billows(250, 640, 476, 48, 236), 236, .75)
    cloud(c, billows(40, 250, 176, 34, 237), 237, .55)
    for x, y, span, lift, way in ((556, 118, 40, .8, 1), (606, 88, 24, .4, 1), (500, 156, 20, .6, 1)):
        crane(c, x, y, span, lift, way, haze=.12)
    c.melt(left=80, right=30, top=30, bottom=200)
    c.save('sky.webp', 74, width=780)


# ---------- The app icon ----------

def ribbon_band(c, path, width, color, alpha=1.0):
    """A length of silk that swells and thins along its way."""
    pts = np.array(path)
    n = len(pts)
    left, right = [], []
    for i, (x, y) in enumerate(pts):
        a, b = pts[max(0, i - 1)], pts[min(n - 1, i + 1)]
        dx, dy = b - a
        norm = math.hypot(dx, dy) or 1
        half = width * math.sin(math.pi * (i + .5) / n) ** .7 / 2
        left.append((x - dy / norm * half, y + dx / norm * half))
        right.append((x + dy / norm * half, y - dx / norm * half))
    c.fill(left + right[::-1], color, alpha=alpha)
    c.stroke(left, (255, 252, 244), max(2, width * .06), alpha)


def icon_art(size=512, room=1.0):
    """A sun behind one mountain, with silk drifting past its foot. `room` shrinks the
    picture inside the square, for icons that get cropped round."""
    c = Canvas(size, size)
    X, Y = c.grid()
    c.over(mix((252, 247, 238), (243, 231, 211), smooth(0, size, Y + (X - size / 2) * .2)), 1.0)
    k = size / 512 * room
    at = lambda x, y: (size / 2 + (x - 256) * k, size / 2 + (y - 262) * k)
    c.glow(*at(256, 200), 250 * k, color=(255, 236, 196), power=1.4)
    disc = [at(256 + 104 * math.cos(a), 196 + 104 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 120)]
    c.fill(disc, (249, 224, 176), (240, 205, 146))
    c.stroke([at(256 + 128 * math.cos(a), 196 + 128 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 160)], (214, 176, 112), 2.4 * k, .7)
    # the mountain: a lit face, a shaded face and snow along the ridge
    ridge = [at(*q) for q in ((40, 402), (128, 330), (172, 296), (214, 240), (240, 214), (256, 182), (276, 212), (300, 230), (340, 292), (388, 322), (478, 402))]
    c.fill(ridge, (205, 178, 138), (232, 214, 184))
    shade = [at(*q) for q in ((256, 182), (276, 212), (300, 230), (340, 292), (388, 322), (478, 402), (330, 402), (292, 330), (270, 262))]
    c.fill(shade, (168, 141, 108), (222, 202, 172))
    snow = [at(*q) for q in ((256, 182), (240, 214), (214, 240), (228, 246), (238, 238), (248, 262), (262, 240), (274, 256), (282, 234), (300, 230), (276, 212))]
    c.fill(snow, (255, 253, 248), (250, 243, 232))
    c.stroke(ridge, (158, 128, 88), 2.6 * k, .9)
    for band, width, color, alpha in (
            (((20, 366), (150, 300), (230, 440), (356, 384), (430, 350), (470, 344), (500, 330)), 46, (255, 251, 242), .98),
            (((10, 428), (130, 384), (240, 470), (350, 430), (420, 404), (472, 416), (508, 396)), 40, (245, 230, 204), .96),
            (((60, 470), (180, 430), (260, 500), (382, 466), (420, 452), (452, 462), (492, 448)), 28, (253, 246, 232), .92)):
        pts = cubic(at(*band[0]), at(*band[1]), at(*band[2]), at(*band[3]), 40) + cubic(at(*band[3]), at(*band[4]), at(*band[5]), at(*band[6]), 30)[1:]
        ribbon_band(c, pts, width * k, color, alpha)
        c.stroke(pts, (206, 170, 110), 2 * k, .6)
    return c


def icons():
    for name, size, room in (('icon-192', 192, 1.0), ('icon-512', 512, 1.0), ('icon-maskable-512', 512, .8), ('apple-touch-icon', 180, 1.0)):
        c = icon_art(512, room)
        a = c.a.reshape(c.h, SS, c.w, SS).mean((1, 3))
        rgb = c.rgb.reshape(c.h, SS, c.w, SS, 3).mean((1, 3)) / np.maximum(a[..., None], 1e-4)
        image = Image.fromarray(np.clip(rgb, 0, 255).round().astype(np.uint8), 'RGB').resize((size, size), Image.LANCZOS)
        path = os.path.join(ROOT, 'icons', name + '.png')
        image.save(path, 'PNG', optimize=True)
        print(f'{name}.png  {size}x{size}  {os.path.getsize(path) // 1024} KB')


def all_names():
    return {f.__name__: f for f in (mountain_far, mountain_halo, mountain_peak, mountain_light, mountain_cloud, mountain_birds, lotus, bridge, sky, icons)}


if __name__ == '__main__':
    names = all_names()
    for name in sys.argv[1:] or names:
        for key, make in names.items():
            if key == name or (name in key and name not in names):
                make()
