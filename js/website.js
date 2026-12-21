/* Boulderlytics – Website für nicht Angemeldete (#landing, Konzept 21.12.2026): Hero-Clip, Feature-Karussell, How it works, FAQ.
   Läuft nur im Gastmodus (setGuestMode): erst dann werden Clips und Bilder geladen – Angemeldete laden davon nichts.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './installieren.js'; // Ladereihenfolge: dieses Modul läuft direkt nach installieren.js
// ---------- Ende Importe ----------

export let wsInitDone = false, wsCarSichtbar = false, wsCarCur = -1, wsCarCapTimer = 0;
export const wsCarAbstand = [];
export const WS_CAR_TEXT = [
  ['Tick off your routes.', 'Tap a route on your gym\'s map and log how it went: flash, top, attempt or project.'],
  ['Work your projects.', 'Mark what you\'re working on, count your attempts – and celebrate when it finally goes.'],
  ['Watch yourself progress.', 'Route status, hardest tops over time, grade pyramid and your strengths – all from what you logged.'],
  ['Keep up with your friends.', 'See what your friends climbed, how they rated it, and relive their sessions on the map.'],
  ['Find what you\'re looking for.', 'Filter by grade, status and hold type – the wall shows only what\'s on for you today.'],
  ['Relive your sessions.', 'Every session remembers its routes. Open it on the map and see what you climbed, and when.']
];

// Website zeigen (Gastmodus an) bzw. anhalten (angemeldet)
export function wsStart() {
  const site = document.getElementById('ws-site');
  if (!site) return;
  if (!wsInitDone) { wsInitDone = true; wsInit(site); }
  const hero = site.querySelector('.ws-screen video');
  if (hero) { const p = hero.play(); if (p && p.catch) p.catch(() => {}); }
  wsCarPlay();
}
export function wsStop() {
  document.querySelectorAll('#ws-site video').forEach(v => v.pause());
}
// Sprungmarken ohne #-Anker (die Adresszeile bleibt frei für Anmelde-Links)
export function wsScrollTo(id) {
  const el = document.getElementById(id === 'top' ? 'ws-site' : `ws-${id}`);
  if (el) el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

export function wsInit(site) {
  // Logo aus der App (dasselbe SVG wie im Kopf der App)
  const logo = document.querySelector('main .gl-logo');
  const inner = logo ? logo.innerHTML.replace(/\sid="[^"]*"/g, '') : '';
  site.querySelectorAll('svg[data-logo]').forEach(s => { s.innerHTML = inner; });
  // Medien erst jetzt laden
  site.querySelectorAll('[data-poster]').forEach(v => { v.poster = v.dataset.poster; });
  site.querySelectorAll('img[data-src]').forEach(i => { i.src = i.dataset.src; });
  site.querySelectorAll('video[data-src]').forEach(v => { v.src = v.dataset.src; });
  // Abschnitte blenden beim Hineinscrollen ein
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { threshold: .12 });
  site.querySelectorAll('.ws-reveal').forEach(el => io.observe(el));
  wsCarInit();
}

// ---------- Feature-Karussell: endlos im Kreis; nur der aktive Clip läuft (solange im Bild), danach der nächste ----------
export function wsCarSlides() { return [...document.querySelectorAll('#ws-car-track .ws-slide')]; }
export function wsCarPlay() {
  const aktiv = document.body.classList.contains('guest-mode');
  wsCarSlides().forEach((sl, i) => {
    const v = sl.querySelector('video');
    if (i === wsCarCur && wsCarSichtbar && aktiv) { v.preload = 'auto'; const p = v.play(); if (p && p.catch) p.catch(() => {}); }
    else if (i !== wsCarCur) { if (v.currentTime > 0 || !v.paused) { v.pause(); v.load(); } }   // load(): zurück aufs Vorschaubild
    else v.pause();
  });
}
export function wsCarText(i) {
  const cap = document.getElementById('ws-car-cap'), tit = document.getElementById('ws-car-title');
  const n = WS_CAR_TEXT.length, t = WS_CAR_TEXT[i] || ['', ''];
  const setz = () => {
    document.getElementById('ws-car-num').textContent = `${String(i + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
    tit.textContent = t[0];
    document.getElementById('ws-car-text').textContent = t[1];
    cap.classList.remove('is-out');
  };
  if (!tit.textContent) { setz(); return; }
  cap.classList.add('is-out');
  clearTimeout(wsCarCapTimer);
  wsCarCapTimer = setTimeout(setz, 300);
}
export function wsCarGo(i) {
  const slides = wsCarSlides(), n = slides.length;
  if (!n) return;
  i = ((i % n) + n) % n;
  if (i === wsCarCur) return;
  wsCarCur = i;
  const h = Math.floor(n / 2);
  slides.forEach((x, k) => {
    const d = ((k - i) % n + n + h) % n - h;   // Abstand zur Mitte im Kreis
    x.classList.toggle('is-jump', wsCarAbstand[k] != null && Math.abs(d - wsCarAbstand[k]) > 1);   // Seitenwechsel ohne Fahrt
    wsCarAbstand[k] = d;
    x.style.setProperty('--d', d);
    x.classList.toggle('is-far', Math.abs(d) > 1);
    x.classList.toggle('is-active', d === 0);
    x.setAttribute('aria-hidden', d === 0 ? 'false' : 'true');
  });
  document.querySelectorAll('#ws-car-dots button').forEach((dt, k) => { dt.classList.toggle('is-on', k === i); dt.style.setProperty('--p', 0); });
  wsCarText(i);
  wsCarPlay();
}
export function wsCarInit() {
  const car = document.getElementById('ws-car');
  if (!car) return;
  const slides = wsCarSlides(), dots = [...document.querySelectorAll('#ws-car-dots button')];
  slides.forEach((sl, k) => {
    const v = sl.querySelector('video');
    v.addEventListener('ended', () => { if (k === wsCarCur) wsCarGo(wsCarCur + 1); });
    v.addEventListener('timeupdate', () => { if (k === wsCarCur && v.duration && dots[k]) dots[k].style.setProperty('--p', Math.min(1, v.currentTime / v.duration)); });
    sl.addEventListener('click', () => { if (k !== wsCarCur) wsCarGo(k); });
  });
  document.getElementById('ws-car-prev').addEventListener('click', () => wsCarGo(wsCarCur - 1));
  document.getElementById('ws-car-next').addEventListener('click', () => wsCarGo(wsCarCur + 1));
  dots.forEach((d, k) => d.addEventListener('click', () => wsCarGo(k)));
  car.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') wsCarGo(wsCarCur - 1); if (e.key === 'ArrowRight') wsCarGo(wsCarCur + 1); });
  let x0 = null;   // Wischen (Handy)
  car.addEventListener('pointerdown', e => { x0 = e.clientX; });
  car.addEventListener('pointerup', e => { if (x0 === null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 40) wsCarGo(wsCarCur + (dx < 0 ? 1 : -1)); });
  new IntersectionObserver(es => { wsCarSichtbar = es[0].isIntersecting; wsCarPlay(); }, { threshold: .35 }).observe(car);
  wsCarGo(0);
}
