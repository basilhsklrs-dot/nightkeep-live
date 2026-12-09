// Service worker: η εφαρμογή ανοίγει γρήγορα και εγκαθίσταται. Τα δεδομένα (/api) δεν αποθηκεύονται ποτέ.
const CACHE = 'opm-v2';
const SHELL = ['/', '/style.css', '/app.js', '/shared/price.mjs', '/shared/pricelist.mjs', '/logo.svg', '/icon-192.png', '/manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Πρώτα το δίκτυο (για να έρχονται αμέσως οι ενημερώσεις), αλλιώς ό,τι υπάρχει αποθηκευμένο
  e.respondWith(fetch(e.request).then(res => {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request).then(r => r || caches.match('/'))));
});
