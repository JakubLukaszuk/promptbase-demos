/* Satchel service worker: precache the app and its viewer libraries, serve them cache-first. */
const CACHE_VERSION = 'satchel-v1';

const APP_FILES = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './sw.js',
  './manifest.webmanifest',
  './icon.svg'
];

const LIB_URLS = [
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js',
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js',
  'https://cdn.jsdelivr.net/npm/marked@12.0.2/marked.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.1.6/purify.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github-dark.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  'https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js'
];

const CDN_HOSTS = ['cdn.jsdelivr.net', 'cdnjs.cloudflare.com'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await cache.addAll(APP_FILES);
    // A library that fails here is still cached later, the first time it is used online.
    await Promise.all(LIB_URLS.map((url) =>
      cache.match(url).then((hit) => hit || cache.add(new Request(url, { mode: 'cors' }))).catch(() => {})
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const cdn = CDN_HOSTS.includes(url.hostname);
  if (!sameOrigin && !cdn) return;

  if (sameOrigin && req.mode === 'navigate') {
    event.respondWith(fromCache(req, true).then((hit) => hit || fetch(req).catch(() => fromCache(new Request('./index.html'), true))));
    return;
  }

  event.respondWith((async () => {
    const hit = await fromCache(req, sameOrigin);
    if (hit) return hit;
    const res = await fetch(req);
    if (cdn && (res.ok || res.type === 'opaque')) {
      const copy = res.clone();
      caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy)).catch(() => {});
    }
    return res;
  })());
});

function fromCache(req, ignoreSearch) {
  return caches.open(CACHE_VERSION).then((cache) => cache.match(req, { ignoreSearch: !!ignoreSearch, ignoreVary: true }));
}
