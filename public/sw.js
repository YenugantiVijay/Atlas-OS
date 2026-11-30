// Retirement worker: online-only release. Never cache or intercept a response.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith('atlas-public-pwa-')).map(key => caches.delete(key)));
  await self.clients.claim();
  await self.registration.unregister();
})()));
