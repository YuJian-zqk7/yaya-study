/* 冀医娅教版 Service Worker
 * 策略：
 *  - 导航（index.html）：网络优先，离线回退缓存
 *  - packs/：缓存优先，后台静默更新（stale-while-revalidate），最多缓存 200 个题库块
 *  - assets/、kb/：缓存优先，后台静默更新
 *  - 跨域请求（如更新检查 update.js）不拦截
 */
const VERSION = 'v1';
const SHELL_CACHE = 'yaya-shell-' + VERSION;
const PACK_CACHE = 'yaya-packs-' + VERSION;
const ASSET_CACHE = 'yaya-assets-' + VERSION;
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png'
];
const MAX_PACKS = 200;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const keep = [SHELL_CACHE, PACK_CACHE, ASSET_CACHE];
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.indexOf('yaya-') === 0 && keep.indexOf(k) < 0)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(event, req));
    return;
  }
  if (url.pathname.indexOf('/packs/') >= 0) {
    event.respondWith(cacheFirst(event, req, PACK_CACHE, { revalidate: true, maxEntries: MAX_PACKS }));
    return;
  }
  if (url.pathname.indexOf('/kb/') >= 0) {
    event.respondWith(cacheFirst(event, req, ASSET_CACHE, { revalidate: true }));
    return;
  }
  if (url.pathname.indexOf('/assets/') >= 0) {
    event.respondWith(cacheFirst(event, req, ASSET_CACHE, { revalidate: true }));
  }
});

async function networkFirst(event, req) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const res = await fetch(req);
    if (res && res.ok) event.waitUntil(cache.put(req, res.clone()).catch(() => {}));
    return res;
  } catch (err) {
    const cached = (await cache.match(req)) || (await cache.match('./index.html')) || (await cache.match('./'));
    if (cached) return cached;
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

async function cacheFirst(event, req, cacheName, opts) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);
  const network = fetch(req).then(async (res) => {
    if (res && res.ok) {
      await cache.put(req, res.clone()).catch(() => {});
      if (opts.maxEntries) await trim(cache, opts.maxEntries);
    }
    return res;
  }).catch(() => null);
  if (cached) {
    if (opts.revalidate) event.waitUntil(network.then(() => {}).catch(() => {}));
    return cached;
  }
  const res = await network;
  return res || new Response('', { status: 504, statusText: 'Offline' });
}

async function trim(cache, max) {
  const keys = await cache.keys();
  const extra = keys.length - max;
  for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
}
