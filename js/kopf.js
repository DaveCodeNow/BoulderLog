/* Boulderlytics – Kopf-Skript: Design (hell/dunkel, Akzentfarbe) vor dem ersten Bild setzen, Browser-Zoom sperren,
   Installationsangebot früh merken. Klassisches Skript (kein Modul), lädt im <head> vor dem ersten Bild – die
   App-Module laufen erst nach dem HTML. Nach Änderungen bauen (build.ps1 setzt ?v= in index.html). */

/* Demo-Modus (?demo, js/demo.js): eigener Browser-Speicher nur im RAM – echte Gastdaten und Einstellungen in
   localStorage bleiben unberührt, beim Neuladen ist alles wieder im Ausgangszustand. Muss vor allem anderen laufen. */
(function () {
  if (!/[?&]demo(=|&|$)/.test(location.search)) return;
  function speicher() {
    var m = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null; },
      setItem: function (k, v) { m[k] = String(v); },
      removeItem: function (k) { delete m[k]; },
      clear: function () { m = {}; },
      key: function (i) { var a = Object.keys(m); return i < a.length ? a[i] : null; },
      get length() { return Object.keys(m).length; }
    };
  }
  try {
    Object.defineProperty(window, 'localStorage', { value: speicher(), configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: speicher(), configurable: true });
  } catch (e) {}
  // Die Demo beginnt auf der Hallenkarte, passend zur Website (LAST_VIEW_KEY in js/navigation.js)
  try { sessionStorage.setItem('boulder_last_view', 'map'); } catch (e) {}
  document.documentElement.setAttribute('data-demo', '1');
})();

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
  // Play-Store-App (/?app=1, vgl. APP_MODUS in js/anmeldung.js): Ladebildschirm vom ersten Bild an wie das Startbild der Hülle
  try { if (/[?&]app=1(&|$)/.test(location.search) || sessionStorage.getItem('boulder_app') === '1') d.setAttribute('data-app-play', '1'); } catch (e) {}
  // Als App geöffnet: Chrome soll keine Übersetzung anbieten (die App hat ihre eigene Sprachwahl)
  if (d.hasAttribute('data-app-play') || matchMedia('(display-mode: standalone)').matches) d.setAttribute('translate', 'no');
  // Mitte des Startbilds in Seitenkoordinaten, von der Hülle gemessen (intern/tools/android/startbild-mitte.java.txt)
  var mitte = /[?&]mitte=(\d{2,4}(?:\.\d+)?)(&|$)/.exec(location.search);
  if (mitte) {
    // Lage und Größe des Logos (192 × 176 wie splash.xml) in ganzen Gerätepixeln, gerundet wie Androids ImageView (halbe auf) –
    // sonst liegt es einen halben Pixel daneben und wandert beim Überblenden sichtbar (gemessen 0,65 px, 24.12.2026)
    var dpr = window.devicePixelRatio || 1, mittePx = Math.round(mitte[1] * dpr * 2) / 2;
    var b = Math.round(192 * dpr), h = Math.round(176 * dpr), px = function (n) { return (n / dpr).toFixed(4) + 'px'; };
    d.setAttribute('data-app-mitte', '1');
    d.style.setProperty('--app-oben', px(Math.floor(mittePx - h / 2 + 0.5)));
    d.style.setProperty('--app-links', px(Math.round((Math.round(window.innerWidth * dpr) - b) / 2)));
    d.style.setProperty('--app-b', px(b));
    d.style.setProperty('--app-h', px(h));
  }
})();

/* Browser-Zoom komplett unterbinden (iOS Safari ignoriert user-scalable=no) */
(function () {
  var stop = function (e) { e.preventDefault(); };
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (t) {
    document.addEventListener(t, stop, { passive: false });
  });
  // iPhone: ohne diesen Horcher greift :active nicht (Knöpfe reagieren beim Antippen, css/stile.css)
  document.addEventListener('touchstart', function () {}, { passive: true });
  // Mehrfinger-Gesten (Pinch) auf Dokumentebene abfangen
  document.addEventListener('touchmove', function (e) {
    if (e.touches && e.touches.length > 1) e.preventDefault();
  }, { passive: false });
  // Double-Tap-Zoom (Fallback für ältere iOS-Versionen).
  // Ausnahmen: Chips im Kartenfilter (Doppeltippen = Merkmal ausblenden) und Merkmal-Chips beim Routesetzen
  // (Doppeltippen = Crux) – beide brauchen den zweiten Klick. Zoom bleibt trotzdem aus (touch-action auf html/body und den Chips).
  // Ebenso #ws-site (Website): Wände der Mitmach-Karte darf man schnell hintereinander antippen.
  // Ebenso .bau-knopf im Baumodus: „Rückgängig“ mehrmals schnell hintereinander, und #pt-inhalt (Zielvorgaben): − und +.
  var lastTouchEnd = 0;
  document.addEventListener('touchend', function (e) {
    var now = Date.now();
    if (now - lastTouchEnd < 300 && !(e.target.closest && e.target.closest('input, textarea, select, #ws-site, #map-filter-drawer label, #map-route-modal label, .rt-star, .qk-karte, .repeat-toggle, .repeat-minus, .bau-knopf, .bau-wz, #map-builder-mini button, #pt-inhalt button'))) e.preventDefault();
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

/* Website für Gäste sofort zeigen und das Tour-Video starten, statt mit dem Logo auf alle App-Module zu warten (schwaches Netz:
   mehrere Sekunden früher). Nur ohne gespeicherte Anmeldung und beim einfachen Aufruf – Demo, installierte App, Einladungs- und
   Mail-Links starten wie gehabt. html[data-ws-frueh] (css/stile.css) gilt, bis setGuestMode (js/anmeldung.js) übernimmt. */
(function () {
  var d = document.documentElement;
  try {
    if (d.hasAttribute('data-demo') || d.hasAttribute('data-app-play') || matchMedia('(display-mode: standalone)').matches) return;
    if (location.hash || !/^(\?((utm_\w+|fbclid|gclid|igsh|igshid)=[^&]*(&|$))*)?$/.test(location.search)) return;
    if (Object.keys(localStorage).some(function (n) { return /^sb-.+-auth-token/.test(n); })) return;
  } catch (e) { return; }
  d.setAttribute('data-ws-frueh', '1');
  var ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var wache = new MutationObserver(function () {
    var v = document.querySelector('.ws-tour video');
    if (!v) return;
    wache.disconnect();
    // Logo im Kopf der Website (wsInit setzt später dasselbe ein)
    var logo = document.querySelector('#landing-logo .gl-logo');
    if (logo) document.querySelectorAll('#ws-kopf svg[data-logo]').forEach(function (s) { s.innerHTML = logo.innerHTML.replace(/\sid="[^"]*"/g, ''); });
    v.poster = v.dataset.poster;
    if (ruhig) return;
    v.preload = 'auto';
    v.src = v.dataset.src;
    var p = v.play();
    if (p) p.catch(function () {});
  });
  wache.observe(d, { childList: true, subtree: true });
  // Knöpfe funktionieren erst mit den App-Modulen: letzten frühen Klick merken und dann nachholen
  var knopf = null;
  var merke = function (e) { knopf = e.target.closest && e.target.closest('#ws-site [data-on-click]') || knopf; };
  document.addEventListener('click', merke, true);
  var bereit = new MutationObserver(function () {
    if (d.dataset.app !== 'bereit' || d.hasAttribute('data-ws-frueh')) return;
    bereit.disconnect();
    document.removeEventListener('click', merke, true);
    if (knopf && document.body.classList.contains('guest-mode')) knopf.click();
  });
  bereit.observe(d, { attributes: true, attributeFilter: ['data-app', 'data-ws-frueh'] });
})();

window.__installPrompt = null; addEventListener('beforeinstallprompt', function (e) { window.__installPrompt = e; });
