// Keeps a copy of the app on the phone, so it opens with no signal.
// IMPORTANT: raise VERSION every time any file below changes, or phones keep the old copy.

const VERSION = 'momentum-21';

const SHELL = [
  './',
  'manifest.webmanifest',
  'css/tokens.css',
  'css/app.css',
  'fonts/cormorant.woff2',
  'fonts/cormorant-ext.woff2',
  'fonts/hanken-grotesk.woff2',
  'icons/icon-192.png',
  'icons/apple-touch-icon.png',
  'public/images/celestial-panorama.webp',
  'public/images/celestial-panorama-night.webp',
  'public/images/cloud-texture.webp',
  'public/images/flowing-cloud.png',
  'public/images/lotus.png',
  'public/images/onboarding.webp',
  'public/images/onboarding-night.webp',
  'public/images/pagoda-mist.webp',
  'public/images/pagoda-mist-night.webp',
  'public/images/sunrise.webp',
  'public/images/sunrise-night.webp',
  'js/breakdown.js',
  'js/care.js',
  'js/coach.js',
  'js/ready.js',
  'js/account.js',
  'js/ai.js',
  'js/app.js',
  'js/capture.js',
  'js/chain.js',
  'js/close.js',
  'js/cloud.js',
  'js/config.js',
  'js/core.js',
  'js/days.js',
  'js/db.js',
  'js/feedback.js',
  'js/focus.js',
  'js/habits.js',
  'js/install.js',
  'js/now.js',
  'js/plan.js',
  'js/records.js',
  'js/settings.js',
  'js/stepcheck.js',
  'js/steps.js',
  'js/stepsheet.js',
  'js/substeps.js',
  'js/store.js',
  'js/sync.js',
  'js/tasks.js',
  'js/theme.js',
  'js/timer.js',
  'js/ui.js',
  'js/undo.js',
  'js/version.js',
  'js/wakelock.js',
  'js/week.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // "reload" skips the browser's own cache, so every file comes from the same release.
    await cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('momentum-') && name !== VERSION) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const page = event.request.mode === 'navigate' && url.pathname === new URL('./', location).pathname;
    const saved = await cache.match(page ? './' : event.request, { ignoreSearch: true });
    return saved ?? fetch(event.request);
  })());
});

// Tapping the reminder notification brings the app to the front.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    if (open) return open.focus();
    return self.clients.openWindow('./');
  })());
});
