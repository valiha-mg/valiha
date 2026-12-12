// Offline cache. The deploy workflow sets VERSION to the commit at each deploy:
// the new worker then fetches all files again.
const VERSION = '1';
const CACHE = `valiha-${VERSION}`;
const SHELL = [
  './', 'index.html', 'boot.js', 'style.css', 'settings.css', 'manifest.webmanifest', 'icon.svg', 'brand/emblem.svg', 'vendor/Midi.js',
  'src/app.js', 'src/i18n.js', 'src/en.js', 'src/en-app.js', 'src/en-modules.js', 'src/en-studio.js', 'src/ring.js', 'src/lanes.js', 'src/audio.js', 'src/input.js',
  'src/tuning.js', 'src/lesson.js', 'src/score.js', 'src/progress.js',
  'src/settings.js', 'src/tour.js', 'src/calibrate.js', 'src/pitch.js', 'src/retune.js', 'src/mic.js', 'src/mic-worklet.js', 'src/hear.js', 'src/instruments.js', 'src/fingers.js', 'src/membrane.js', 'src/hands.js', 'src/radial.js', 'src/disks.js', 'src/keep.js', 'src/record.js', 'src/recvideo.js', 'src/takes.js', 'src/repertoire.js', 'src/tap.js', 'src/feedback.js',
  'studio.html', 'studio.css', 'src/studio.js', 'src/studio-roll.js', 'src/studio-model.js', 'src/studio-midi.js', 'src/studio-capture.js',
  'tunings/valiha-16.json', 'tunings/valiha-16-sol.json', 'lessons/index.json',
];
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  // Every lesson of the path: lesson.json and song.mid.
  const { path } = await (await fetch('lessons/index.json', { cache: 'no-cache' })).json();
  const urls = [...SHELL, ...path.flatMap((id) => [`lessons/${id}/lesson.json`, `lessons/${id}/song.mid`])];
  await cache.addAll(urls.map((u) => new Request(u, { cache: 'no-cache' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('valiha-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

async function put(req, res) {
  if (res.ok || res.type === 'opaque') (await caches.open(CACHE)).put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (url.origin === location.origin) {
    // Network first for all app files, the cache when offline. Cache first gave a new page with the
    // old CSS and JS on the first load after a change. no-cache: the server revalidates (304), so the
    // HTTP cache cannot give an old file either.
    e.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => put(req, res))
      .catch(async () => (await caches.match(req, { ignoreSearch: true })) ?? (req.mode === 'navigate' ? caches.match('index.html') : Response.error())));
  } else if (FONTS.includes(url.origin)) {
    // Cache first for Google Fonts: they go to the cache on first load.
    e.respondWith(caches.match(req).then((hit) => hit ?? fetch(req).then((res) => put(req, res))));
  }
});
