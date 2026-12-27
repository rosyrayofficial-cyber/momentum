// Floating gold motes. The ambient ones drift by CSS; a burst is thrown once and clears itself.

import { calm, el } from './ui.js';

// Spread by the golden angle: it looks scattered and is the same every time.
const spread = (i, turn) => (i * turn) % 1;

export function motes(box, count) {
  box.replaceChildren(...Array.from({ length: count }, (_, i) => {
    const mote = el('i');
    mote.style.left = `${8 + spread(i, 0.618) * 84}%`;
    mote.style.top = `${22 + spread(i, 0.381) * 66}%`;
    mote.style.animationDelay = `${-i * 1.3}s`;
    return mote;
  }));
}

// Sparks fly out from a point inside `layer`, lifting as they fade.
export function burst(layer, x, y, { count = 16, reach = 90, time = 1000, lift = 36 } = {}) {
  if (calm()) return;
  for (let i = 0; i < count; i++) {
    const spark = el('i', i % 3 ? 'spark' : 'spark large');
    spark.style.left = `${x}px`;
    spark.style.top = `${y}px`;
    layer.append(spark);
    const angle = (i / count) * Math.PI * 2 + spread(i, 0.618);
    const far = reach * (0.45 + spread(i, 0.381) * 0.55);
    const [dx, dy] = [Math.cos(angle) * far, Math.sin(angle) * far * 0.8 - lift];
    const flight = spark.animate([
      { transform: 'translate(0, 0) scale(.4)', opacity: 0 },
      { transform: `translate(${dx * 0.6}px, ${dy * 0.6}px) scale(1)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${dx}px, ${dy - lift * 0.6}px) scale(.3)`, opacity: 0 },
    ], { duration: time * (0.75 + spread(i, 0.27) * 0.25), easing: 'cubic-bezier(.2, .7, .3, 1)', fill: 'forwards' });
    flight.onfinish = () => spark.remove();
  }
}
