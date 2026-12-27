// Lets the installed app open without a connection. The newest version always wins when online.
const CACHE = 'bank-1';
const SDK = 'https://www.gstatic.com/firebasejs/'; // these addresses include a version, so they never change

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const keep = async (key, res) => {
  if (res.ok) await (await caches.open(CACHE)).put(key, res.clone());
  return res;
};

self.addEventListener('fetch', (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET' || url.pathname.includes('/__dev/')) return;
  if (request.url.startsWith(SDK)) {
    e.respondWith(caches.match(request.url).then((hit) => hit || fetch(request).then((res) => keep(request.url, res))));
  } else if (url.origin === location.origin) {
    // Every game link opens the same page, so store that page once.
    const key = request.mode === 'navigate' ? self.registration.scope : request.url;
    e.respondWith(fetch(request.url, { cache: 'no-cache' }).then((res) => keep(key, res))
      .catch(async () => (await caches.match(key)) || Response.error()));
  }
});
