// Offline-Speicher für die Vorrats-App: liefert die Seite auch ohne Netz aus.
// Grocy-Anfragen (/api) und der Tresor-Speicher (/tresor) werden nie zwischengespeichert. Der Finanzbereich (/mike) hat seinen eigenen Speicher.
const CACHE = 'vorrat-v71';
const FILES = ['./', './vorrat.html', './manifest.webmanifest', './apple-touch-icon.png', './icon-192.png', './zeichen.webp', './regal.webp'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(u => new Request(u, {cache:'reload'})))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const alt = (await caches.keys()).filter(k => k.startsWith('vorrat-') && k !== CACHE);
    await Promise.all(alt.map(k => caches.delete(k))); await self.clients.claim();
    /* Nach einem Update zeigt die offene Seite noch die alte Fassung: einmal frisch laden. Der Finanzbereich bleibt in Ruhe. */
    if (alt.length) for (const c of await self.clients.matchAll({type:'window'})) if (!new URL(c.url).pathname.includes('/mike/')) c.navigate(c.url).catch(() => {});       // nicht darauf warten: die Seite wartet ihrerseits auf diesen Schritt
  })());
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.includes('/api/') || url.pathname.includes('/mike/') || url.pathname.includes('/tresor/') || url.origin !== location.origin) return;
  // Erst Netz (für Updates). Antwortet der Pi nach 4 Sekunden nicht oder nur mit einem Fehler, kommt die gespeicherte App.
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    /* Bilder ändern sich nur mit einer neuen Version: gleich aus dem Speicher, damit ein hängender Pi den Start nicht bremst */
    if (/\.(webp|png)$/.test(url.pathname)) { const hit = await c.match(e.request, {ignoreSearch:true}); if (hit) return hit; }
    try {
      /* no-cache: beim Pi nachfragen. Er schickt keine Haltbarkeit mit, der Browser hielte die alte Seite sonst stundenlang für frisch. */
      const r = await Promise.race([fetch(e.request.url, {cache:'no-cache', credentials:'same-origin'}), new Promise((_, no) => setTimeout(() => no(new Error('zu langsam')), 4000))]);
      if (!r.ok) throw new Error('Fehler ' + r.status);
      c.put(e.request, r.clone()); return r;
    } catch (_) {
      return (await c.match(e.request, {ignoreSearch:true})) || (e.request.mode === 'navigate' && await c.match('./vorrat.html')) || Response.error();
    }
  })());
});
