// Offline support for the production build. The app shell and landscapes are cached on install so
// the demonstration survives a reload without a network. Network first, cache as fallback.
const CACHE = 'nova-demo-v3';
const SCENES = ['tea-country', 'paddy-coconut', 'vegetable-terraces', 'highland-mist', 'paddy-maize', 'reservoir'];

async function precache() {
  const cache = await caches.open(CACHE);
  const shell = await fetch('/', { cache: 'reload' });
  const html = await shell.clone().text();
  await cache.put('/', shell);
  const assets = [...html.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css|svg|png|webmanifest))"/g)].map((m) => m[1]);
  const extra = [];
  for (const url of assets.filter((a) => a.endsWith('.css'))) {
    const css = await (await fetch(url)).text();
    extra.push(...[...css.matchAll(/url\((\/assets\/[^)]+\.woff2)\)/g)].map((m) => m[1]));
  }
  const photos = SCENES.flatMap((name) => [`/scenes/${name}-828.webp`, `/scenes/${name}-1600.webp`]);
  await Promise.all([...assets, ...extra, ...photos].map((url) => cache.add(url).catch(() => undefined)));
}

self.addEventListener('install', (event) => event.waitUntil(precache().then(() => self.skipWaiting())));

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => (await caches.match(request, { ignoreVary: true })) || (request.mode === 'navigate' ? caches.match('/') : Response.error()))
  );
});
