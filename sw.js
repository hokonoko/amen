// AMEN — offline cache. The four stems dominate the payload; cache them
// first and keep the shell updateable.
const VERSION = 'amen-v1';
const SHELL = [
  './',
  './index.html',
  './src/styles.css',
  './src/app.js',
  './src/engine.js',
  './src/session.js',
  './src/wav.js',
  './src/worklets/bitcrush.js',
  './src/worklets/recorder.js',
  './src/worklets/tap.js',
  './assets/fonts/saira-var-latin.woff2',
  './assets/fonts/ibm-plex-mono-400-latin.woff2',
  './assets/fonts/ibm-plex-mono-500-latin.woff2',
  './assets/fonts/ibm-plex-mono-600-latin.woff2',
  './manifest.webmanifest',
];
const STEMS = ['kick', 'snare', 'hat', 'ghost'].map(
  (p) => './assets/audio/amen_dayvmen_hihat/stems/' + p + '.wav',
);

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const shell = await caches.open(VERSION);
      await shell.addAll(SHELL);
      const stems = await caches.open(VERSION + '-stems');
      await Promise.all(STEMS.map((u) => stems.add(u)));
      self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

// Stems are immutable for a given deployment: cache-first. The shell is
// network-first so a new deploy lands immediately, falling back to cache.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const isStem = url.pathname.endsWith('.wav');
  e.respondWith(
    (async () => {
      if (isStem) {
        const hit = await caches.match(e.request);
        if (hit) return hit;
        const res = await fetch(e.request);
        const cache = await caches.open(VERSION + '-stems');
        cache.put(e.request, res.clone());
        return res;
      }
      try {
        const res = await fetch(e.request);
        if (url.pathname.endsWith('.woff2') || url.pathname.endsWith('.webmanifest')) {
          const cache = await caches.open(VERSION);
          cache.put(e.request, res.clone());
        }
        return res;
      } catch {
        const hit = await caches.match(e.request, { ignoreSearch: true });
        if (hit) return hit;
        if (e.request.mode === 'navigate') {
          const idx = await caches.match('./index.html');
          if (idx) return idx;
        }
        throw new Error('offline and not cached: ' + url.pathname);
      }
    })(),
  );
});
