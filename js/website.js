/* Boulderlytics – Website für nicht Angemeldete (#landing), dritte Fassung 28.12.2026: Tour-Video, dann ein Mitmach-Teil auf einer Karte
   (Halle bauen, Route setzen, abhaken, filtern), Clips, Tutorials, Fragen, Abschluss.
   Läuft nur im Gastmodus (setGuestMode): erst dann werden Clips und Bilder geladen – Angemeldete laden davon nichts.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './website-daten.js'; // Ladereihenfolge: dieses Modul läuft direkt nach website-daten.js
import { SYM } from './symbole.js';
import { roboFigurSvg } from './roboter.js';
import { WS_MATTEN, WS_WAENDE } from './website-daten.js';
// ---------- Ende Importe ----------

export let wsInitDone = false, wsAktiv = false;

// Statuszeichen am Routenpunkt: [Farbe, Umriss, Form] für Projekt, Versucht, Durchstiegen, Flash; dieselben Formen wie .psm-… in css/stile.css (Feld 18 × 18)
export const WS_ZEICHEN = [
  ['#a78bfa', 'M.4 9A8.6 8.6 0 1 0 17.6 9A8.6 8.6 0 1 0 .4 9Z',
    'M1.5 9A7.5 7.5 0 1 0 16.5 9A7.5 7.5 0 1 0 1.5 9ZM3.2 9A5.8 5.8 0 1 0 14.8 9A5.8 5.8 0 1 0 3.2 9ZM4.6 9A4.4 4.4 0 1 0 13.4 9A4.4 4.4 0 1 0 4.6 9ZM6.2 9A2.8 2.8 0 1 0 11.8 9A2.8 2.8 0 1 0 6.2 9ZM7.6 9A1.4 1.4 0 1 0 10.4 9A1.4 1.4 0 1 0 7.6 9Z'],
  ['#38bdf8', 'M6.25 13.33L10.85 8.73A2.62 2.62 0 0 0 7.15 5.02L2.54 9.63A2.62 2.62 0 0 0 6.25 13.33ZM7.15 8.73L11.75 13.33A2.62 2.62 0 0 0 15.46 9.63L10.85 5.02A2.62 2.62 0 0 0 7.15 8.73Z',
    'M5.2 12.28L9.8 7.68A1.13 1.13 0 0 0 8.2 6.07L3.59 10.68A1.13 1.13 0 0 0 5.2 12.28ZM8.2 7.68L12.8 12.28A1.13 1.13 0 0 0 14.41 10.68L9.8 6.07A1.13 1.13 0 0 0 8.2 7.68Z'],
  ['#34d399', 'M6.25 10.71L10.85 6.11A2.62 2.62 0 0 0 7.15 2.4L2.54 7.01A2.62 2.62 0 0 0 6.25 10.71ZM7.15 6.11L11.75 10.71A2.62 2.62 0 0 0 15.46 7.01L10.85 2.4A2.62 2.62 0 0 0 7.15 6.11ZM6.25 16.02L10.85 11.42A2.62 2.62 0 0 0 7.15 7.71L2.54 12.32A2.62 2.62 0 0 0 6.25 16.02ZM7.15 11.42L11.75 16.02A2.62 2.62 0 0 0 15.46 12.32L10.85 7.71A2.62 2.62 0 0 0 7.15 11.42Z',
    'M5.2 9.66L9.8 5.06A1.13 1.13 0 0 0 8.2 3.45L3.59 8.06A1.13 1.13 0 0 0 5.2 9.66ZM8.2 5.06L12.8 9.66A1.13 1.13 0 0 0 14.41 8.06L9.8 3.45A1.13 1.13 0 0 0 8.2 5.06ZM5.2 14.97L9.8 10.37A1.13 1.13 0 0 0 8.2 8.77L3.59 13.37A1.13 1.13 0 0 0 5.2 14.97ZM8.2 10.37L12.8 14.97A1.13 1.13 0 0 0 14.41 13.37L9.8 8.77A1.13 1.13 0 0 0 8.2 10.37Z'],
  ['#fad63d', 'M11.68 5.54L14.26 5.54L15.21 5.83L15.88 6.57L16.04 7.56L15.64 8.48L8.51 17.26L7.78 17.8L6.86 17.91L6.01 17.55L5.45 16.81L5.35 15.89L5.83 11.93L3.74 11.93L2.79 11.65L2.14 10.93L1.96 9.94L2.32 9.02L8.69 0.77L9.41 0.22L10.31 0.09L11.16 0.41L11.75 1.1L11.92 2Z',
    'M10.08 7.06L14.26 7.06L14.42 7.09L14.53 7.22L14.54 7.38L14.49 7.54L7.36 16.31L7.24 16.4L7.07 16.42L6.95 16.36L6.84 16.24L6.82 16.09L7.54 10.42L3.74 10.42L3.6 10.39L3.47 10.26L3.46 10.1L3.51 9.94L9.88 1.69L10.01 1.6L10.15 1.58L10.3 1.64L10.4 1.75L10.42 1.89Z']
];

// Website zeigen (Gastmodus an, Anmeldefenster zu) bzw. anhalten (angemeldet, Anmeldefenster offen)
export function wsStart() {
  const site = document.getElementById('ws-site');
  if (!site) return;
  wsAktiv = true;
  if (!wsInitDone) { wsInitDone = true; wsInit(site); return; }
  site.querySelectorAll('[data-da="1"]').forEach(k => { const v = k.matches('video') ? k : k.querySelector('.ws-da'); if (v && !v.controls) v.play().catch(() => {}); });
}
export function wsStop() {
  wsAktiv = false;
  document.querySelectorAll('#ws-site video').forEach(v => v.pause());
}
// Sprungmarken ohne #-Anker (die Adresszeile bleibt frei für Anmelde-Links)
export function wsScrollTo(id) {
  const el = document.getElementById(id === 'top' ? 'ws-site' : `ws-${id}`);
  if (el) el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

export function wsInit(site) {
  // Logo aus der App (dasselbe SVG wie im Kopf der App)
  const logo = document.querySelector('main .gl-logo'), innen = logo ? logo.innerHTML.replace(/\sid="[^"]*"/g, '') : '';
  site.querySelectorAll('svg[data-logo]').forEach(s => { s.innerHTML = innen; });
  // Bilder erst jetzt laden; Clips lädt wsBaue, sobald sie zu sehen sind
  // Vorschaubilder: das der Tour sofort, die übrigen erst kurz bevor man hinscrollt – sonst bremsen sie das Tour-Video aus
  const zeigPoster = v => { if (v.dataset.poster) v.poster = v.dataset.poster; };
  const nah = new IntersectionObserver(es => es.forEach(({ target: k, isIntersecting: da }) => { if (da) { nah.unobserve(k); k.querySelectorAll('video').forEach(zeigPoster); } }), { rootMargin: '1000px 0px' });
  site.querySelectorAll('.ws-tour video').forEach(zeigPoster);
  site.querySelectorAll('.ws-clip').forEach(k => nah.observe(k));
  site.querySelectorAll('img[data-src]').forEach(i => { i.src = i.dataset.src; });
  // Robo: winkt oben (PC neben dem Video, Handy neben der Überschrift), sitzt unten bei den Fragen. Größe: css/stile.css
  document.getElementById('ws-robo').innerHTML = roboFigurSvg('sitzen', 1);
  for (const id of ['ws-hallo', 'ws-hallo-handy']) document.getElementById(id).innerHTML = roboFigurSvg('winken', 1);
  wsBaue();
}

// Alles Interaktive der Seite; einmal aufgerufen, Namen bleiben hier drin
export function wsBaue() {
  const $ = s => document.querySelector(s), schmal = matchMedia('(max-width:860px)'), ruhig = matchMedia('(prefers-reduced-motion:reduce)').matches;

  // ---------- Karte zeichnen: quer = um 90° gedreht (Halle ist hochkant) ----------
  const dreh = quer => p => quer ? [p[1], -p[0]] : p;
  const hell = f => { const n = parseInt(f.slice(1), 16); return (n >> 16) * .3 + (n >> 8 & 255) * .59 + (n & 255) * .11 > 150; };
  const pfad = (p, T) => p.map(a => T(a).join()).join(' ');
  function kasten(quer, rand = 8) {
    const a = [...WS_MATTEN, ...WS_WAENDE.map(w => w.p)].flat().map(dreh(quer)), X = a.map(p => p[0]), Y = a.map(p => p[1]);
    const x = Math.min(...X) - rand, y = Math.min(...Y) - rand; return [x, y, Math.max(...X) + rand - x, Math.max(...Y) + rand - y];
  }
  const punkt = (r, i, k, n, text) => `<g class="ws-p" data-w="${i}" data-r="${k}" transform="translate(${r[0]} ${r[1]})"><g class="ws-r" style="--i:${k};--n:${n}"><circle r="4.6" fill="${r[2]}"/>${text ? `<text y="1.6" fill="${hell(r[2]) ? '#141517' : '#fff'}">${r[3].replace('L', '')}</text>` : ''}</g></g>`;
  function zeichne(svg, { quer = false, an = true, text = false } = {}) {
    const T = dreh(quer); let n = 0;
    svg.innerHTML = WS_MATTEN.map(m => `<polygon class="ws-matte" points="${pfad(m, T)}"/>`).join('')
      + WS_WAENDE.map((w, i) => `<g class="ws-w1${an ? ' ws-an' : ''}" data-w="${i}"><polygon class="ws-wand" points="${pfad(w.p, T)}"/></g>`).join('')
      + WS_WAENDE.map((w, i) => `<g class="ws-w2${an ? ' ws-an' : ''}" data-w="${i}">` + w.r.map((r, k) => punkt([...T(r), r[2], r[3]], i, k, n++, text)).join('') + '</g>').join('');
    svg.setAttribute('viewBox', kasten(quer).join(' '));
  }

  // ---------- Kamera: ruhige Fahrten über eine Karte; fenster = Routenkarte, die einen Teil verdeckt ----------
  function kamera(svg, rahmen, fenster) {
    let sicht, id;
    const k = {
      get sicht() { return sicht; },
      halt() { cancelAnimationFrame(id); },
      passend([x, y, b, h]) { const v = rahmen.clientWidth / rahmen.clientHeight; if (b / h < v) { const n = h * v; return [x - (n - b) / 2, y, n, h]; } const n = b / v; return [x, y - (n - h) / 2, b, n]; },
      blick(v) { if (!rahmen.clientWidth) return; sicht = v;   // noch unsichtbar: der ResizeObserver holt es nach
        svg.setAttribute('viewBox', v.join(' ')); svg.style.setProperty('--e', v[2] / rahmen.clientWidth + 'px'); },
      fahre(ziel, ms) {
        k.halt(); if (ruhig) { k.blick(ziel); return Promise.resolve(); }
        const von = sicht, t0 = performance.now();
        return new Promise(f => { const b = t => { const q = Math.min(1, Math.max(0, (t - t0) / ms)), e = q < .5 ? 4 * q ** 3 : 1 - (2 - 2 * q) ** 3 / 2; k.blick(von.map((a, i) => a + (ziel[i] - a) * e)); if (q < 1) id = requestAnimationFrame(b); else f(); }; id = requestAnimationFrame(b); });
      },
      nah(p, mitFenster) {   // Ausschnitt um p; neben (PC) bzw. über (Handy) dem Fenster, wenn es offen ist
        const W = rahmen.clientWidth, H = rahmen.clientHeight, m = schmal.matches ? 4.4 : 5, b = W / m, h = H / m;
        const cx = mitFenster && !schmal.matches ? (W - 402) / 2 / W : .5, cy = mitFenster && schmal.matches ? Math.max(40, H - fenster.offsetHeight - 12) / 2 / H : .5;
        return [p[0] - b * cx, p[1] - h * cy, b, h];
      },
      punkt(e) { const m = new window.DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [m.x, m.y]; }
    };
    return k;
  }

  // ---------- Mitmachen: eine Karte, ein Ablauf. phase: waende → setzen → loggen → filtern → frei (dazwischen „warten“: die Kamera fährt) ----------
  const karte = $('#ws-karte'), stand = $('#ws-stand'), nach = $('#ws-nach'), route = $('#ws-route'), sf = $('#ws-s-karte'), rahmen = $('#ws-rahmen'), filter = $('#ws-filter'), regler = $('#ws-regler'), ganzKnopf = $('#ws-ganz'), weiter = $('#ws-weiter');
  const STATI = [['Project', 'target', '#a78bfa', 'New project. Good luck!'], ['Attempted', 'chevronup', '#38bdf8', 'You’ll be back.'], ['Top', 'chevronsup', '#10b981', 'Topped. Nice!'], ['Flash', 'zap', '#fdd835', 'Flashed. First go!']];
  const FARBEN = [['Yellow', '#ffe600'], ['Red', '#ef4444'], ['Blue', '#3b82f6'], ['Green', '#22c55e'], ['Orange', '#f97316'], ['Pink', '#ec4899'], ['Purple', '#a855f7'], ['Brown', '#b45309'], ['White', '#f8fafc'], ['Black', '#090d16']];
  const SELBST = 3;   // so viele Wände tippt man selbst, der Rest füllt sich von allein
  const WS = 4, KANTE = WS_WAENDE[WS].p.slice(2);   // hier setzt man die Route: Wave Wall; Kante = die Seite, an der geklettert wird
  let phase, gebaut, lauf = 0, aktiv, tipp, mein, meine, ort, punkte = [], fertig, einladung, eingeladen, geloggt;
  const cam = kamera(karte, rahmen, { get offsetHeight() { return (sf.hidden ? route : sf).offsetHeight; } });
  const warte = ms => new Promise(f => setTimeout(f, ruhig ? Math.min(ms, 900) : ms));
  const sagen = (t, a, b) => { if (t) titel.innerHTML = t; stand.innerHTML = `<b>${a}</b><br>${b}`; }, titel = $('#ws-bautitel');
  const T = p => dreh(!schmal.matches)(p);
  const zeigTipp = p => { tipp.style.display = p ? '' : 'none'; if (p) { karte.append(tipp); tipp.setAttribute('cx', p[0]); tipp.setAttribute('cy', p[1]); } };
  const mitte = w => T([0, 1].map(k => w.p.reduce((a, p) => a + p[k], 0) / w.p.length)), kanteMitte = () => T([112, 455]);
  const vorschlag = () => { const i = [2, 0, 7, 5].find(i => !gebaut.has(i)); return i === undefined ? null : mitte(WS_WAENDE[i]); };
  const ganz = () => cam.passend(kasten(!schmal.matches)), nah = an => karte.classList.toggle('ws-nah', an);
  const daten = g => g === mein ? meine : WS_WAENDE[g.dataset.w].r[g.dataset.r], ortVon = g => g === mein ? ort : T(daten(g));
  const gewaehlt = n => sf.querySelector(`[name=${n}]:checked`).value;
  const grad = r => r[3][0] === 'L' ? 'Level ' + r[3].slice(1) : 'Grade ' + r[3];

  function neu() {
    lauf++; cam.halt(); clearTimeout(fertig); clearTimeout(einladung); eingeladen = false; geloggt = 0; weiter.hidden = ganzKnopf.hidden = true; karte.style.removeProperty('--g'); phase = 'waende'; gebaut = new Set(); aktiv = mein = null; punkte = []; route.hidden = sf.hidden = true; nach.classList.add('ws-weg'); stand.classList.remove('ws-weg'); filter.classList.add('ws-weg');
    zeichne(karte, { quer: !schmal.matches, an: false, text: true }); karte.setAttribute('class', 'ws-waende'); karte.removeAttribute('tabindex');
    karte.insertAdjacentHTML('beforeend', '<circle class="ws-tipp"/>'); tipp = karte.lastChild;
    karte.querySelectorAll('.ws-wand').forEach((w, i) => { w.setAttribute('tabindex', 0); w.setAttribute('role', 'button'); w.setAttribute('aria-label', 'Build ' + WS_WAENDE[i].n); });
    sf.querySelector('[name=level][value="4"]').checked = sf.querySelector('[name=farbe]').checked = true;
    cam.blick(ganz()); zeigTipp(vorschlag()); sagen('Go on, <em>tap a wall.</em>', 'This is a floor plan.', 'You make it a map.');
  }

  // 1. Wände: der Zauberstab zieht den Umriss nach
  function stelle(i) {
    const g = karte.querySelector(`.ws-w1[data-w="${i}"]`), w = g.firstChild; gebaut.add(i); w.removeAttribute('tabindex');
    g.insertAdjacentHTML('beforeend', `<polygon class="ws-spur" pathLength="1" points="${w.getAttribute('points')}"/>`); g.classList.add('ws-an');
  }
  async function baue(i) {
    if (phase !== 'waende' || gebaut.has(i)) return;
    stelle(i); sagen('', WS_WAENDE[i].n, `${gebaut.size} of ${WS_WAENDE.length} walls`);
    if (gebaut.size < SELBST) { zeigTipp(vorschlag()); return; }
    phase = 'warten'; karte.classList.remove('ws-waende'); zeigTipp(null); const l = lauf;
    await warte(900); for (let k = 0; k < WS_WAENDE.length; k++) if (!gebaut.has(k)) { if (l !== lauf) return; stelle(k); await warte(150); }
    if (l !== lauf) return; await warte(500); if (l !== lauf) return; sagen('', `${WS_WAENDE.length} walls.`, 'That’s a whole gym.');
    await warte(1300); if (l !== lauf) return;
    nah(true); await cam.fahre(cam.nah(kanteMitte()), 1500); if (l !== lauf) return;
    phase = 'setzen'; karte.insertAdjacentHTML('beforeend', `<polyline class="ws-kante" points="${pfad(KANTE, T)}"/>`); zeigTipp(aufKante(kanteMitte())); karte.setAttribute('tabindex', 0);
    sagen('Now <em>set a route.</em>', 'Tap the glowing edge.', 'That’s where yours goes.');
  }

  // 2. Route setzen: antippen, Level und Grifffarbe wählen, sichern
  function aufKante(p) {   // nächster Punkt auf der Wandkante, mit etwas Abstand zu den Enden
    let best = [1e9]; KANTE.forEach((a, i) => { if (!i) return; const A = T(KANTE[i - 1]), B = T(a), x = B[0] - A[0], y = B[1] - A[1], l = Math.hypot(x, y), t = Math.max(i === 1 ? 5 / l : 0, Math.min(i === KANTE.length - 1 ? 1 - 5 / l : 1, ((p[0] - A[0]) * x + (p[1] - A[1]) * y) / (l * l))), q = [A[0] + t * x, A[1] + t * y], d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < best[0]) best = [d, q]; });
    return best[1];
  }
  function setzeAn(p, fokus) {
    ort = aufKante(p); zeigTipp(null); const war = !!mein; sf.hidden = false; $('#ws-s-wand').textContent = WS_WAENDE[WS].n; male(!war);
    if (!war) sagen('', 'Pick level and holds.', 'Then hit save.');
    cam.fahre(cam.nah(ort, true), 600); if (fokus) sf.querySelector('[name=level]:checked').focus();
  }
  function male(auf) {   // Vorschau auf Karte und Fensterkopf
    const f = gewaehlt('farbe'), l = gewaehlt('level'); mein?.parentNode.remove(); meine = [...ort, f, 'L' + l];
    karte.insertAdjacentHTML('beforeend', `<g class="ws-an">${punkt(meine, WS, 0, 0, true)}</g>`); mein = karte.lastChild.firstChild; mein.classList.add('ws-aktiv', 'ws-mein'); if (!auf) mein.firstChild.style.animation = 'none';
    $('#ws-s-grad').textContent = 'Level ' + l; $('#ws-s-kopf').style.background = f; $('#ws-s-kopf').classList.toggle('ws-hell', hell(f));
  }
  function verwirf() {
    if (phase !== 'setzen' || sf.hidden) return; const drin = sf.contains(document.activeElement); mein?.parentNode.remove(); mein = null; sf.hidden = true; if (drin) karte.focus({ preventScroll: true });
    zeigTipp(aufKante(kanteMitte())); sagen('', 'Tap the glowing edge.', 'That’s where yours goes.'); cam.fahre(cam.nah(kanteMitte()), 500);
  }
  async function sichern() {
    if (phase !== 'setzen' || !mein) return; phase = 'warten'; const l = lauf, drin = sf.contains(document.activeElement);
    mein.classList.remove('ws-aktiv'); sf.hidden = true; if (drin) karte.focus({ preventScroll: true }); karte.querySelector('.ws-kante')?.remove(); regen(mein);
    sagen('Your <em>first route!</em>', `${grad(meine)}, ${WS_WAENDE[WS].n}.`, 'Your crew adds the rest.'); cam.fahre(cam.nah(ort), 600); await warte(1500); if (l !== lauf) return;
    karte.querySelectorAll('.ws-w2 .ws-p').forEach(g => { const q = ortVon(g); if (Math.hypot(q[0] - ort[0], q[1] - ort[1]) < 7) g.remove(); });   // Platz um die eigene Route
    karte.querySelectorAll('.ws-w2').forEach(g => g.classList.add('ws-an')); karte.append(mein.parentNode); await warte(1600); if (l !== lauf) return;
    phase = 'loggen'; karte.classList.add('ws-routen'); karte.removeAttribute('tabindex'); zeigTipp(ort); sagen('Now <em>log an ascent.</em>', 'You just climbed it?', 'Tap your route.');
    const [x, y, b, h] = cam.sicht; karte.querySelectorAll('.ws-p').forEach(g => { const q = ortVon(g); if (q[0] > x && q[0] < x + b && q[1] > y && q[1] < y + h) { g.setAttribute('tabindex', 0); g.setAttribute('role', 'button'); g.setAttribute('aria-label', `${grad(daten(g))}, ${WS_WAENDE[g.dataset.w].n}`); } });
    if (drin) mein.focus({ preventScroll: true });
  }

  // 3. Abhaken: Status wählen, das Zeichen erscheint wie in der App am Punkt
  function oeffne(g, fokus) {
    if (phase !== 'loggen' && phase !== 'frei') return; weiter.hidden = true; aktiv?.classList.remove('ws-aktiv'); aktiv = g; karte.append(g.parentNode); g.parentNode.append(g); g.classList.add('ws-aktiv'); zeigTipp(null);
    const r = daten(g); $('#ws-r-grad').textContent = grad(r); $('#ws-r-wand').textContent = WS_WAENDE[g.dataset.w].n;
    $('#ws-r-kopf').style.background = r[2]; $('#ws-r-kopf').classList.toggle('ws-hell', hell(r[2])); markiere(+(g.dataset.s ?? -1)); sagen('', 'How did it go?', 'Pick one.');
    route.hidden = false; if (phase === 'frei') stufe(rahmen.clientWidth / STARK()); cam.fahre(cam.nah(ortVon(g), true), 600); if (fokus) $('#ws-stati').lastElementChild.focus();
  }
  const markiere = i => [...$('#ws-stati').children].forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  function schliesse() { if (route.hidden) return; const tastatur = route.contains(document.activeElement); route.hidden = true; aktiv?.classList.remove('ws-aktiv'); if (tastatur) aktiv?.focus({ preventScroll: true }); if (phase === 'loggen') { zeigTipp(ort); sagen('', 'You just climbed it?', 'Tap your route.'); } else if (phase === 'frei') sagen('', schmal.matches ? 'Drag or pinch to explore.' : 'Drag to explore.', 'Tap a route to log it.'); }
  async function logge(i) {
    if (phase !== 'loggen' && phase !== 'frei' || !aktiv) return; const frei = phase === 'frei'; phase = 'warten'; const g = aktiv, l = lauf, [f, umriss, form] = WS_ZEICHEN[i]; markiere(i); karte.classList.remove('ws-routen'); g.classList.add('ws-mein');
    geloggt++; g.dataset.s = i; g.querySelector('.ws-stz')?.remove(); g.querySelector('.ws-r').insertAdjacentHTML('beforeend', `<g class="ws-stz" transform="translate(3.29 -3.29)"><g class="ws-zeichen"><g transform="scale(.3286) translate(-9 -9)"><path fill="#131316" d="${umriss}"/><path fill="${f}" fill-rule="evenodd" d="${form}"/></g></g></g>`);
    if (i > 1) regen(g); sagen(eingeladen ? '' : 'That’s <em>logged.</em>', STATI[i][3], frei ? `${geloggt} logged so far.` : 'It’s on your map now.');
    await warte(700); if (l !== lauf) return; schliesse(); if (frei) { phase = 'frei'; karte.classList.add('ws-routen'); if (geloggt > 2) { clearTimeout(einladung); einladung = setTimeout(einladen, 1300); } return; } cam.fahre(cam.nah(ortVon(g)), 600);
    await warte(2000); if (l !== lauf) return; nah(false); await cam.fahre(ganz(), 1500); if (l !== lauf) return; filtern();
  }

  // 4. Filtern; nach der ersten Bewegung endet der Mitmach-Teil mit dem Weg in die Demo
  const lo = $('#ws-f-lo'), hi = $('#ws-f-hi');
  function filtern() {
    phase = 'filtern'; lo.value = 1; hi.value = 9; punkte = [...karte.querySelectorAll('.ws-p')].map(g => [g, daten(g)]); karte.querySelectorAll('[tabindex]').forEach(g => g.removeAttribute('tabindex')); filtere();
    filter.classList.remove('ws-weg'); regler.classList.add('ws-winkt'); sagen('Now <em>find your next.</em>', 'Slide to the levels', 'you want to climb today.');
    const r = rahmen.getBoundingClientRect(); if (r.bottom > 200 && r.top < window.innerHeight - 200) filter.scrollIntoView({ behavior: ruhig ? 'auto' : 'smooth', block: 'nearest' });   // kleine Handys: Regler in den Blick holen, außer man ist schon weitergescrollt
  }
  function filtere(wer) {
    let a = +lo.value, b = +hi.value; if (a > b) { if (wer === lo) lo.value = a = b; else hi.value = b = a; }
    let n = 0; for (const [g, r] of punkte) { const l = r[3][0] === 'L' ? +r[3].slice(1) : 0, da = l ? l >= a && l <= b : a === 1 && b === 9; g.classList.toggle('ws-aus', !da); n += da; }
    regler.style.setProperty('--lo', (a - 1) / 8); regler.style.setProperty('--hi', (b - 1) / 8); lo.style.zIndex = a > 5 ? 2 : 1; hi.style.zIndex = a > 5 ? 1 : 2;
    $('#ws-f-grad').textContent = a === b ? `Level ${a}` : `Level ${a} to ${b}`; $('#ws-f-zahl').textContent = n; $('#ws-f-von').textContent = `of ${punkte.length} routes`;
  }

  // 5. Frei erkunden: Wand antippen zoomt heran, ziehen und zwei Finger bewegen die Karte, Routen lassen sich abhaken. Danach die Einladung in die Demo.
  const STARK = () => schmal.matches ? 4.4 : 5;   // px je Karteneinheit, herangezoomt (wie cam.nah)
  function stufe(breite) {   // Punkte bleiben wie in der App beim Zoomen gleich groß; in groben Schritten, damit nicht jedes Bild alle Punkte neu rechnet
    const s = rahmen.clientWidth / breite, an = s > STARK() * .6; nah(an); ganzKnopf.hidden = breite > ganz()[2] * .97; karte.classList.toggle('ws-gezoomt', !ganzKnopf.hidden);
    if (an) karte.style.setProperty('--g', (Math.round(.74 * STARK() / s * 20) / 20).toFixed(2)); else karte.style.removeProperty('--g');
  }
  function freigeben() {
    if (phase !== 'filtern') return; clearTimeout(fertig); regler.classList.remove('ws-winkt'); phase = 'frei'; karte.classList.add('ws-frei', 'ws-routen'); zeigTipp(mitte(WS_WAENDE[7])); tasten();
    sagen('Now <em>look around.</em>', 'Tap a wall to zoom in.', 'It’s your gym.'); einladung = setTimeout(einladen, 30000);
  }
  function tasten() {   // Tastatur: in der Übersicht die Wände, herangezoomt die sichtbaren Routen
    const an = karte.classList.contains('ws-nah'), [x, y, b, h] = cam.sicht; karte.querySelectorAll('[tabindex]').forEach(g => g.removeAttribute('tabindex'));
    const auf = (g, text) => { g.setAttribute('tabindex', 0); g.setAttribute('role', 'button'); g.setAttribute('aria-label', text); };
    if (!an) karte.querySelectorAll('.ws-wand').forEach((w, i) => auf(w, 'Zoom in on ' + WS_WAENDE[i].n));
    else karte.querySelectorAll('.ws-p:not(.ws-aus)').forEach(g => { const q = ortVon(g); if (q[0] > x && q[0] < x + b && q[1] > y && q[1] < y + h) auf(g, `${grad(daten(g))}, ${WS_WAENDE[g.dataset.w].n}`); });
  }
  const grenzen = ([x, y, b, h]) => { const G = ganz(), k = (p, l, a, L) => l >= L ? a + (L - l) / 2 : Math.max(a, Math.min(a + L - l, p)); return [k(x, b, G[0], G[2]), k(y, h, G[1], G[3]), b, h]; };
  async function hin(ziel) { zeigTipp(null); const l = lauf; stufe(ziel[2]); await cam.fahre(ziel, 700); if (l === lauf && phase === 'frei') tasten(); }
  function heran(p) {   // zur nächsten sichtbaren Route der angetippten Stelle
    const n = [...karte.querySelectorAll('.ws-p:not(.ws-aus)')].map(ortVon).sort((a, b) => Math.hypot(a[0] - p[0], a[1] - p[1]) - Math.hypot(b[0] - p[0], b[1] - p[1]))[0] || p;
    if (Math.hypot(n[0] - p[0], n[1] - p[1]) > 45) n.splice(0, 2, ...p); if (!eingeladen) sagen('', schmal.matches ? 'Drag or pinch to explore.' : 'Drag to explore.', 'Tap a route to log it.'); return hin(cam.nah(n));
  }
  function einladen() {   // einmal je Durchgang, nie über einer offenen Routenkarte
    if (phase !== 'frei' || eingeladen) return; if (!route.hidden) { einladung = setTimeout(einladen, 3000); return; }
    eingeladen = true; weiter.hidden = false; titel.innerHTML = 'There’s <em>more inside.</em>'; stand.classList.add('ws-weg'); nach.classList.remove('ws-weg');
  }
  $('#ws-w-zu').onclick = () => { weiter.hidden = true; }; ganzKnopf.onclick = () => { schliesse(); hin(ganz()); };
  // Gesten: ein Finger bzw. Maus verschiebt (nur herangezoomt), zwei Finger zoomen, am PC Strg + Mausrad bzw. Touchpad; das normale Mausrad scrollt weiter die Seite
  const finger = new Map(); let gezogen = false, start;
  function zoome(faktor, px, py, vx = px, vy = py) {   // Bildpunkt (vx, vy) der jetzigen Sicht wandert nach (px, py)
    const R = rahmen.getBoundingClientRect(), [x, y, b, h] = cam.sicht, G = ganz(), nb = Math.max(R.width / (STARK() * 1.7), Math.min(G[2], b * faktor)), nh = nb * R.height / R.width;
    const s = grenzen([x + (vx - R.left) / R.width * b - (px - R.left) / R.width * nb, y + (vy - R.top) / R.height * h - (py - R.top) / R.height * nh, nb, nh]); if (faktor !== 1) stufe(nb); cam.blick(s);
  }
  const lage = () => { const f = [...finger.values()], m = [0, 1].map(k => f.reduce((a, p) => a + p[k], 0) / f.length); return [...m, f.length > 1 ? Math.hypot(f[0][0] - f[1][0], f[0][1] - f[1][1]) : 0]; };
  karte.addEventListener('pointerdown', e => { if (phase !== 'frei' || e.button) return; if (!finger.size) gezogen = false; finger.set(e.pointerId, [e.clientX, e.clientY]); start = lage(); });
  window.addEventListener('pointermove', e => {
    if (!finger.has(e.pointerId) || phase !== 'frei') return; const an = !ganzKnopf.hidden; finger.set(e.pointerId, [e.clientX, e.clientY]); const n = lage();
    if (!gezogen) { if (finger.size < 2 && (!an || Math.hypot(n[0] - start[0], n[1] - start[1]) < 7)) return; gezogen = true; start = n; cam.halt(); zeigTipp(null); weiter.hidden = true; karte.classList.add('ws-zieht'); return; }
    zoome(n[2] && start[2] ? start[2] / n[2] : 1, n[0], n[1], start[0], start[1]); start = n;
  });
  const los = e => { if (!finger.delete(e.pointerId)) return; if (finger.size) start = lage(); else { karte.classList.remove('ws-zieht'); if (gezogen && phase === 'frei') tasten(); } };
  window.addEventListener('pointerup', los); window.addEventListener('pointercancel', los);
  karte.addEventListener('wheel', e => { if (phase !== 'frei' || !e.ctrlKey) return; e.preventDefault(); cam.halt(); zeigTipp(null); zoome(Math.exp(e.deltaY * .01), e.clientX, e.clientY); }, { passive: false });
  [lo, hi].forEach(e => e.addEventListener('input', () => { if (phase !== 'filtern' && phase !== 'frei') return; filtere(e); schliesse(); if (phase === 'frei') { tasten(); return; } regler.classList.remove('ws-winkt'); clearTimeout(fertig); fertig = setTimeout(freigeben, 1300); }));

  function regen(g) {   // Konfetti in den Grifffarben
    if (ruhig) return; const NS = 'http://www.w3.org/2000/svg';
    for (let i = 0; i < 22; i++) { const c = document.createElementNS(NS, 'circle'), w = Math.random() * 6.283, d = 14 + Math.random() * 26; c.setAttribute('r', .8 + Math.random()); c.setAttribute('fill', FARBEN[i % 9][1]); g.append(c);
      c.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${Math.cos(w) * d}px,${Math.sin(w) * d}px)`, opacity: 1, offset: .6 }, { transform: `translate(${Math.cos(w) * d * 1.1}px,${Math.sin(w) * d + 9}px)`, opacity: 0 }], { duration: 900 + Math.random() * 400, easing: 'cubic-bezier(.1,.8,.3,1)' }).onfinish = () => c.remove(); }
  }

  // Bedienung: Nächstgelegenes zählt, Wände und Punkte sind am Handy schmal
  const strecke = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y); };
  karte.addEventListener('click', e => {
    if (gezogen) { gezogen = false; return; } const p = cam.punkt(e); if (phase === 'filtern') freigeben();
    if (phase === 'waende') {
      const d = e.target.closest('.ws-w1'); if (d && !gebaut.has(+d.dataset.w)) return baue(+d.dataset.w);
      const n = WS_WAENDE.map((w, i) => [Math.min(...w.p.map((a, k) => strecke(p, T(a), T(w.p[(k + 1) % w.p.length])))), i]).filter(a => !gebaut.has(a[1])).sort((a, b) => a[0] - b[0])[0]; if (n && n[0] < 32) baue(n[1]);
    } else if (phase === 'setzen') setzeAn(p);
    else if (phase === 'frei' && !karte.classList.contains('ws-nah')) heran(p);
    else if (phase === 'loggen' || phase === 'frei') {
      const n = [...karte.querySelectorAll('.ws-p:not(.ws-aus)')].map(g => { const q = ortVon(g); return [Math.hypot(q[0] - p[0], q[1] - p[1]), g]; }).sort((a, b) => a[0] - b[0])[0]; if (n && n[0] < 9) oeffne(n[1]); else schliesse();
    }
  });
  karte.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return; const w = e.target.closest('.ws-w1'), p = e.target.closest('.ws-p');
    if (phase === 'waende' && w) baue(+w.dataset.w); else if (phase === 'setzen') setzeAn(kanteMitte(), true); else if ((phase === 'loggen' || phase === 'frei') && p) oeffne(p, true); else if (phase === 'frei' && w) heran(mitte(WS_WAENDE[w.dataset.w])).then(() => karte.querySelector('.ws-p[tabindex]')?.focus({ preventScroll: true })); else return; e.preventDefault();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { schliesse(); verwirf(); } });
  $('#ws-stati').innerHTML = STATI.map(s => `<button type="button" style="--f:${s[2]}"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${SYM[s[1]]}"/></svg>${s[0]}</button>`).join('');
  [...$('#ws-stati').children].forEach((b, i) => { b.onclick = () => logge(i); });
  $('#ws-s-level').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(l => `<label><input type="radio" name="level" value="${l}" aria-label="Level ${l}"><span>${l}</span></label>`).join('');
  $('#ws-s-farbe').innerHTML = FARBEN.map(f => `<label style="--f:${f[1]}"><input type="radio" name="farbe" value="${f[1]}" aria-label="${f[0]}"><span></span></label>`).join('');
  sf.addEventListener('input', () => male()); sf.addEventListener('submit', e => { e.preventDefault(); sichern(); });
  $('#ws-s-zu').onclick = verwirf; $('#ws-r-zu').onclick = schliesse; $('#ws-neu').onclick = neu; schmal.addEventListener('change', neu); neu();
  new ResizeObserver(() => { if (!rahmen.clientWidth) return; if (!cam.sicht || !karte.classList.contains('ws-nah') && ganzKnopf.hidden) cam.blick(ganz()); else { const [x, y, b, h] = cam.sicht, H = b * rahmen.clientHeight / rahmen.clientWidth; cam.blick([x, y + (h - H) / 2, b, H]); } }).observe(rahmen);
  const einmal = (el, f, wieviel = .5) => { const o = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { o.disconnect(); f(); } }, { threshold: wieviel }); o.observe(el); };

  // ---------- Clips: laufen nur, solange sie zu sehen sind ----------
  const spiele = v => { if (!wsAktiv) return; if (v.dataset.src && !v.src) v.src = v.dataset.src; if (ruhig) { v.controls = true; return; } v.play().catch(() => {}); };
  const io = new IntersectionObserver(es => es.forEach(({ target: k, isIntersecting: da }) => { k.dataset.da = da ? 1 : ''; const v = k.matches('video') ? k : k.querySelector('.ws-da'); if (da) spiele(v); else v.pause(); }), { threshold: .3 });
  const format = () => document.querySelectorAll('[data-quer]').forEach(v => { const n = schmal.matches ? v.dataset.hoch : v.dataset.quer, lief = v.src; v.poster = n + '.jpg'; v.dataset.src = n + '.mp4'; if (lief) { v.src = v.dataset.src; if (v.dataset.da) spiele(v); } });
  format(); schmal.addEventListener('change', format);   // am Handy hochkant, am PC quer
  document.querySelectorAll('.ws-clip,[data-clip]').forEach(k => io.observe(k));
  document.querySelectorAll('.ws-wahl').forEach(w => {
    const k = document.getElementById(w.dataset.fuer), V = [...k.querySelectorAll('video')], B = [...w.querySelectorAll('button')];
    const geh = i => { V.forEach((v, j) => { v.classList.toggle('ws-da', i === j); if (i !== j) v.pause(); B[j].setAttribute('aria-pressed', i === j); B[j].style.setProperty('--z', 0); }); if (V[i].readyState) V[i].currentTime = 0; if (k.dataset.da) spiele(V[i]); };
    B.forEach((b, i) => { b.onclick = () => geh(i); V[i].addEventListener('ended', () => geh((i + 1) % V.length)); V[i].addEventListener('timeupdate', () => { if (V[i].classList.contains('ws-da') && V[i].duration) b.style.setProperty('--z', V[i].currentTime / V[i].duration); }); });
  });

  // ---------- Vier Schritte: dieselbe Halle, jedes Mal ein Stück weiter ----------
  document.querySelectorAll('#ws-kacheln svg').forEach((s, i) => {
    zeichne(s, { quer: true, an: i > 0 }); s.setAttribute('viewBox', '430 -312 264 220'); s.setAttribute('preserveAspectRatio', 'xMidYMid slice');
    if (i < 2) s.querySelectorAll('.ws-w2').forEach(g => g.remove()); if (i === 3) s.querySelectorAll('.ws-w2[data-w="2"] .ws-p,.ws-w2[data-w="3"] .ws-p').forEach(g => g.classList.add('ws-weg'));
  });

  // ---------- Abschluss: Routen fliegen auf die Karte ----------
  const sk = $('#ws-schlusskarte'); zeichne(sk); sk.querySelectorAll('.ws-r').forEach(r => { const w = Math.random() * 6.283, d = 260 + Math.random() * 240; r.style.setProperty('--x', Math.cos(w) * d + 'px'); r.style.setProperty('--y', Math.sin(w) * d + 'px'); });
  einmal($('#ws-schluss .ws-handy'), () => sk.classList.add('ws-los'), .45);

  // ---------- Kopfzeile und Hintergrund ----------
  const kopf = $('#ws-kopf'), bg = $('#ws-herobg');
  const rollen = () => { kopf.classList.toggle('ws-fest', window.scrollY > 40); if (window.scrollY < window.innerHeight && !ruhig) bg.style.transform = `translateY(${window.scrollY * .18}px)`; };
  window.addEventListener('scroll', rollen, { passive: true }); rollen();
}
