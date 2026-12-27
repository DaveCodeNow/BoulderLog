/* Boulderlytics – Service Worker
   (1) Browser erkennen die App zuverlässig als installierbar, (2) ohne Internet erscheint eine eigene Offline-Seite,
   (3) unveränderte App-Dateien kommen vom Gerät statt aus dem Netz – schnellerer Start.
   Updates kommen trotzdem sofort an: index.html wird NIE gespeichert und nennt jede Datei mit ihrer Prüfsumme
   (?v=…, gesetzt von intern/tools/build.ps1). Neue Version = neue Adresse = neu laden.
   Supabase, Bilder, Demo-Daten und alles andere laufen unverändert vorbei; Persönliches wird hier nie gespeichert.
   Bei Änderungen an offline.html: CACHE hochzählen. */
const CACHE = 'boulderlytics-offline-v1';
const DATEIEN = 'boulderlytics-dateien-v1';
const OFFLINE_URL = 'offline.html';
// Beim Entwickeln (Live Server) nichts speichern, sonst fehlten Änderungen vor dem nächsten Bauen
const LOKAL = /^(localhost|127\.|192\.168\.|\[::1\])/.test(self.location.hostname);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => Promise.all([OFFLINE_URL, 'icons/icon-192.png'].map((url) =>
        fetch(url, { cache: 'reload' }).then((res) => { if (res.ok) return cache.put(url, res); })
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('boulderlytics-') && k !== CACHE && k !== DATEIEN).map((k) => caches.delete(k))))
      // Kein Vorab-Laden (navigationPreload) mehr: es nimmt die bis zu 10 Minuten alte index.html aus dem Browser-Cache (28.12.2026)
      .then(() => self.registration.navigationPreload && self.registration.navigationPreload.disable().catch(() => {}))
      .then(() => self.clients.claim())
  );
});

// js/ und css/ nur mit Prüfsumme (?v=); vendor/ trägt die Version im Dateinamen, die Schrift ändert sich nicht (sonst umbenennen)
function speicherbar(url) {
  if (LOKAL || url.origin !== self.location.origin) return false;
  return (/\/(js|css)\/[^/]+$/.test(url.pathname) && /^\?v=[0-9a-f]{10}$/.test(url.search))
    || (!url.search && /\/(vendor\/[^/]*\d+\.\d+[^/]*\.js|fonts\/[^/]+\.woff2)$/.test(url.pathname));
}
// Passt der Inhalt zur Prüfsumme in der Adresse? Während eines Deploys kann GitHub kurz noch die alte Datei unter der neuen
// Adresse liefern – die darf nicht hängen bleiben. Rechnung wie Get-ShortHash in build.ps1: SHA-256 ohne CR, 10 Stellen
async function echt(url, antwort) {
  const v = url.searchParams.get('v');
  if (!v) return true;
  const bytes = new Uint8Array(await antwort.arrayBuffer()).filter((b) => b !== 13);
  const summe = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(summe, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 10) === v;
}
async function merken(url, antwort) {
  if (!(await echt(url, antwort.clone()))) return;
  const cache = await caches.open(DATEIEN);
  await cache.delete(url.href, { ignoreSearch: true });   // vorige Version derselben Datei
  await cache.put(url.href, antwort);
}
async function vomGeraet(event, url) {
  const da = await caches.match(url.href, { cacheName: DATEIEN }).catch(() => null);
  if (da) return da;
  const antwort = await fetch(event.request);
  if (antwort.ok && antwort.type === 'basic') event.waitUntil(merken(url, antwort.clone()).catch(() => {}));   // Speicher voll: egal
  return antwort;
}

self.addEventListener('fetch', (event) => {
  // Seitenaufrufe (App öffnen/neu laden): immer beim Server nachfragen (no-cache; unverändert = kurze 304-Antwort), sonst
  // zeigt GitHub Pages wegen max-age=600 nach einem Push noch 10 Minuten den alten Stand. Nur bei Fehler die Offline-Seite
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request, { cache: 'no-cache' }).catch(() => caches.match(OFFLINE_URL))
    );
    return;
  }
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (speicherbar(url)) event.respondWith(vomGeraet(event, url));
});

// Benachrichtigung einer laufenden Session (nach 3 / 5 Std.): Antippen öffnet bzw. holt die App nach vorn
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => 'focus' in c);
      return open ? open.focus() : self.clients.openWindow('./');
    })
  );
});
