/* Boulderlytics kopf.js - ERZEUGT von intern/tools/build.ps1 aus js/*.js. Nicht von Hand bearbeiten. */

/* ===== js/kopf.js ===== */
/* Boulderlytics – Kopf-Skript: Design (hell/dunkel, Akzentfarbe) vor dem ersten Bild setzen, Browser-Zoom sperren,
   Installationsangebot früh merken. Wird im <head> geladen (eigene Datei kopf.js, nicht Teil von app.js)..
   Quelltext – ausgeliefert wird kopf.js, das intern/tools/build.ps1 aus js/*.js in fester Reihenfolge
   zusammensetzt. Nach Änderungen bauen. */

(function () {
  var d = document.documentElement, mode = 'dark', acc = 'emerald', shade = 'grey';
  try {
    var s = JSON.parse(localStorage.getItem('boulder_theme') || '{}');
    mode = s.mode || 'dark'; acc = s.accent || 'emerald'; shade = s.dark === 'black' ? 'black' : 'grey';
    if (mode === 'system') mode = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch (e) {}
  d.setAttribute('data-theme', mode === 'light' ? 'light' : 'dark');
  d.setAttribute('data-accent', ['emerald', 'purple', 'blue', 'orange'].indexOf(acc) >= 0 ? acc : 'emerald');
  d.setAttribute('data-dark', shade);
})();

/* Browser-Zoom komplett unterbinden (iOS Safari ignoriert user-scalable=no) */
(function () {
  var stop = function (e) { e.preventDefault(); };
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (t) {
    document.addEventListener(t, stop, { passive: false });
  });
  // Mehrfinger-Gesten (Pinch) auf Dokumentebene abfangen
  document.addEventListener('touchmove', function (e) {
    if (e.touches && e.touches.length > 1) e.preventDefault();
  }, { passive: false });
  // Double-Tap-Zoom (Fallback für ältere iOS-Versionen).
  // Ausnahmen: Chips im Kartenfilter (Doppeltippen = Merkmal ausblenden) und Merkmal-Chips beim Routesetzen
  // (Doppeltippen = Crux) – beide brauchen den zweiten Klick. Zoom bleibt trotzdem aus (touch-action auf html/body und den Chips).
  var lastTouchEnd = 0;
  document.addEventListener('touchend', function (e) {
    var now = Date.now();
    if (now - lastTouchEnd < 300 && !(e.target.closest && e.target.closest('input, textarea, select, #map-filter-drawer label, #map-route-modal label, .rt-star'))) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
  // Strg + Mausrad / Trackpad-Pinch zoomt nicht die Seite
  document.addEventListener('wheel', function (e) { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  // Sicherheitsnetz für iOS: Ist die Seite doch gezoomt (rein oder raus), Zoom über den Viewport-Tag zurücksetzen.
  // Sonst wirken fest positionierte Elemente (FABs, Menüleiste) plötzlich größer oder kleiner.
  var vv = window.visualViewport;
  if (vv) {
    var resetTimer = null;
    vv.addEventListener('resize', function () {
      if (Math.abs(vv.scale - 1) < 0.01) return;
      clearTimeout(resetTimer);
      resetTimer = setTimeout(function () {
        var m = document.querySelector('meta[name="viewport"]');
        if (!m) return;
        var c = m.getAttribute('content');
        m.setAttribute('content', c + ', ');   // geänderter Inhalt zwingt Safari, den Viewport neu anzuwenden
        requestAnimationFrame(function () { m.setAttribute('content', c); });
      }, 250);
    });
  }
})();

window.__installPrompt = null; addEventListener('beforeinstallprompt', function (e) { window.__installPrompt = e; });
