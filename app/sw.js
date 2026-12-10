// Offline cache. The Pages workflow sets VERSION to the commit at each deploy:
// the new worker then fetches all files again.
const VERSION = '1';
const CACHE = `valiha-${VERSION}`;
const SHELL = [
  './', 'index.html', 'style.css', 'settings.css', 'manifest.webmanifest', 'icon.svg', 'vendor/Midi.js',
  'src/app.js', 'src/ring.js', 'src/lanes.js', 'src/audio.js', 'src/input.js',
  'src/tuning.js', 'src/lesson.js', 'src/score.js', 'src/progress.js',
  'src/settings.js', 'src/tour.js', 'src/calibrate.js', 'src/pitch.js', 'src/retune.js', 'src/mic.js', 'src/mic-worklet.js', 'src/hear.js', 'src/instruments.js', 'src/fingers.js', 'src/membrane.js', 'src/hands.js', 'src/radial.js', 'src/disks.js', 'src/keep.js', 'src/takes.js', 'src/repertoire.js', 'src/tap.js',
  'studio.html', 'studio.css', 'src/studio.js', 'src/studio-roll.js', 'src/studio-model.js', 'src/studio-midi.js', 'src/studio-capture.js',
  'tunings/valiha-16.json', 'tunings/valiha-16-sol.json', 'lessons/index.json',
];
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  // Every lesson of the path: lesson.json and song.mid.
  const { path } = await (await fetch('lessons/index.json', { cache: 'no-cache' })).json();
  await cache.addAll([...SHELL, ...path.flatMap((id) => [`lessons/${id}/lesson.json`, `lessons/${id}/song.mid`])]);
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
  // The page and the path of the lessons: a new release or a new lesson shows at once when online.
  const fresh = req.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/lessons/index.json');
  if (fresh && url.origin === location.origin) {
    // Network first, the cache when offline.
    e.respondWith(fetch(req).then((res) => put(req, res))
      .catch(async () => (await caches.match(req, { ignoreSearch: true })) ?? caches.match('index.html')));
  } else if (url.origin === location.origin || FONTS.includes(url.origin)) {
    // Cache first for the rest. Google Fonts go to the cache on first load.
    e.respondWith(caches.match(req).then((hit) => hit ?? fetch(req).then((res) => put(req, res))));
  }
});
