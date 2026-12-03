// Pegel Service Worker: App-Hülle offline verfügbar, Kurse/Modelle/News immer frisch aus dem Netz.
const V = 'pegel-v1';
self.addEventListener('install', e => { self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (/\/(news|models|hist)\//.test(u.pathname) || u.pathname.endsWith('config.json')) return;
  // Netz zuerst, bei Ausfall aus dem Zwischenspeicher
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(ca => ca.put(e.request, c)); } return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('./'))));
});
