// Offline-Speicher für die Vorrats-App: liefert die Seite auch ohne Netz aus.
// Grocy-Anfragen (/api) und der Tresor-Speicher (/tresor) werden nie zwischengespeichert. Der Finanzbereich (/mike) hat seinen eigenen Speicher.
const CACHE = 'vorrat-v32';
const FILES = ['./', './vorrat.html', './manifest.webmanifest', './apple-touch-icon.png', './icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('vorrat-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.includes('/api/') || url.pathname.includes('/mike/') || url.pathname.includes('/tresor/') || url.origin !== location.origin) return;
  // Erst Netz (für Updates), bei Ausfall aus dem Speicher
  e.respondWith(
    fetch(e.request)
      .then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('./vorrat.html')))
  );
});
