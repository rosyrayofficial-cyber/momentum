// Keeps a copy of the app on the phone, so it opens with no signal.
// IMPORTANT: raise VERSION every time any file below changes, or phones keep the old copy.

const VERSION = 'momentum-50';

const FILES = [
  './',
  'manifest.webmanifest',
  'css/tokens.css',
  'css/app.css',
  'fonts/onest.woff2',
  'fonts/onest-ext.woff2',
  'icons/icon-192.png',
  'icons/apple-touch-icon.png',
  'public/sounds/ambient.mp3',
  'public/sounds/day_complete.mp3',
  'public/sounds/focus_complete.mp3',
  'public/sounds/focus_start.mp3',
  'public/sounds/goal_complete.mp3',
  'public/sounds/milestone.mp3',
  'public/sounds/task_complete.mp3',
  'js/account.js',
  'js/ai.js',
  'js/app.js',
  'js/boot.js',
  'js/capture.js', 'js/commands.js', 'js/late.js', 'js/words.js', 'js/zh.js', 'js/zh-steps.js', 'js/wake.js',
  'js/care.js',
  'js/celebration.js',
  'js/chain.js',
  'js/cloud.js',
  'js/completion.js',
  'js/config.js',
  'js/core.js',
  'js/days.js',
  'js/finish.js',
  'js/streak.js',
  'js/db.js',
  'js/focus.js',
  'js/grow.js', 'js/icons.js', 'js/coach.js',
  'js/install.js',
  'js/intro.js',
  'js/now.js',
  'js/settings.js',
  'js/sound.js',
  'js/listen.js',
  'js/help.js',
  'js/tell.js',
  'js/when.js',
  'js/push.js',
  'js/reminders.js',
  'js/steps.js',
  'js/store.js',
  'js/sync.js',
  'js/tasklist.js',
  'js/tasks.js',
  'js/timer.js',
  'js/ui.js',
  'js/undo.js',
  'js/version.js',
  'js/lazy.js',
  'js/voice.js',
  'js/wakelock.js',
  'js/week.js',
];

// Code and styles are asked for by release number. An iPhone keeps them in memory by address, so
// without the number an old file can end up in a new page, which then shows nothing.
const NUMBER = Number(VERSION.split('-')[1]);
const SHELL = FILES.map((file) => (/\.(js|css)$/.test(file) ? `${file}?v=${NUMBER}` : file));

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
    const old = (await caches.keys()).filter((name) => name.startsWith('momentum-') && name !== VERSION);
    for (const name of old) await caches.delete(name);
    await self.clients.claim();
    // Releases before 26 could leave an iPhone on an empty page. Load open pages once more.
    if (old.some((name) => Number(name.split('-')[1]) < 26)) {
      for (const page of await self.clients.matchAll({ type: 'window' })) page.navigate(page.url).catch(() => {});
    }
  })());
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const page = event.request.mode === 'navigate' && url.pathname === new URL('./', location).pathname;
    const saved = await cache.match(page ? './' : event.request);
    return saved ?? fetch(event.request);
  })());
});

// ---------- Reminders ----------

// Newer iPhones show the message themselves; older ones and Android ask this to.
self.addEventListener('push', (event) => {
  let notice = {};
  try { notice = event.data.json().notification ?? {}; } catch { /* something is shown regardless */ }
  event.waitUntil(self.registration.showNotification(notice.title || 'Atlas', {
    body: notice.body || 'Your reminder.',
    icon: 'icons/icon-192.png',
    data: { url: notice.navigate || './' },
  }));
});

// A tap opens the app: on the task, or with Atlas ready to talk (?talk).
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? './', location);
  event.waitUntil((async () => {
    const [page] = await self.clients.matchAll({ type: 'window' });
    if (!page) return self.clients.openWindow(url.href);
    const talk = url.searchParams.get('talk');
    page.postMessage(talk ? { talk } : { task: url.searchParams.get('task') });
    return page.focus();
  })());
});
