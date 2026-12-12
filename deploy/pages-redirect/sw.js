// Replaces the service worker of the old app on this address. It deletes the offline copy and
// removes itself, so the next visit gets the redirect page and goes to app.valiha.mg.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const key of await caches.keys()) await caches.delete(key);
  await self.registration.unregister();
})()));
