/* Boulderlytics – Website für nicht Angemeldete (#landing), zweite Fassung 28.12.2026: Halle selbst bauen und abhaken, Baumodus-Clip,
   Route setzen, Filter, Clips, Tutorials, Fragen, Abschluss. Entwurf: intern/docs/entwuerfe/landing-2.
   Läuft nur im Gastmodus (setGuestMode): erst dann werden Clips und Bilder geladen – Angemeldete laden davon nichts.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './website-daten.js'; // Ladereihenfolge: dieses Modul läuft direkt nach website-daten.js
import { SYM } from './symbole.js';
import { WS_MATTEN, WS_WAENDE } from './website-daten.js';
// ---------- Ende Importe ----------

export let wsInitDone = false, wsAktiv = false;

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
  site.querySelectorAll('[data-poster]').forEach(v => { v.poster = v.dataset.poster; });
  site.querySelectorAll('img[data-src]').forEach(i => { i.src = i.dataset.src; });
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
  function zeichne(svg, { quer = false, an = true, text = false, leer = -1 } = {}) {
    const T = dreh(quer); let n = 0;
    svg.innerHTML = WS_MATTEN.map(m => `<polygon class="ws-matte" points="${pfad(m, T)}"/>`).join('')
      + WS_WAENDE.map((w, i) => `<g class="ws-w1${an ? ' ws-an' : ''}" data-w="${i}"><polygon class="ws-wand" points="${pfad(w.p, T)}"/></g>`).join('')
      + WS_WAENDE.map((w, i) => `<g class="ws-w2${an ? ' ws-an' : ''}" data-w="${i}">` + (i === leer ? [] : w.r).map((r, k) => punkt([...T(r), r[2], r[3]], i, k, n++, text)).join('') + '</g>').join('');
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

  // ---------- Bauen und abhaken ----------
  const karte = $('#ws-karte'), stand = $('#ws-stand'), nach = $('#ws-nach'), route = $('#ws-route'), rahmen = $('#ws-rahmen'), titel = $('#ws-bautitel');
  const STATI = [['Project', 'target', '#a78bfa', 'New project. Good luck!'], ['Attempted', 'chevronup', '#38bdf8', 'Logged. You’ll be back.'], ['Top', 'chevronsup', '#10b981', 'Topped. One less to go.'], ['Flash', 'zap', '#fdd835', 'Flashed. First go!']];
  const SELBST = 3;   // so viele Wände tippt man selbst, der Rest füllt sich von allein
  let phase, gebaut, lauf = 0, aktiv, erste, geloggt, tipp;
  const cam = kamera(karte, rahmen, route);
  const warte = ms => new Promise(f => setTimeout(f, ruhig ? 0 : ms));
  const sagen = (a, b) => { stand.innerHTML = `<b>${a}</b><br>${b}`; };
  const T = p => dreh(!schmal.matches)(p);
  const zeigTipp = p => { tipp.style.display = p ? '' : 'none'; if (p) { tipp.setAttribute('cx', p[0]); tipp.setAttribute('cy', p[1]); } };
  const mitte = w => T([0, 1].map(k => w.p.reduce((a, p) => a + p[k], 0) / w.p.length));
  const vorschlag = () => { const i = [2, 0, 7, 5].find(i => !gebaut.has(i)); return i === undefined ? null : mitte(WS_WAENDE[i]); };
  function neu() {
    lauf++; cam.halt(); phase = 'waende'; gebaut = new Set(); geloggt = 0; aktiv = null; route.hidden = true; nach.classList.add('ws-weg');
    zeichne(karte, { quer: !schmal.matches, an: false, text: true }); karte.setAttribute('class', 'ws-waende');
    karte.insertAdjacentHTML('beforeend', '<circle class="ws-tipp"/>'); tipp = karte.lastChild;
    karte.querySelectorAll('.ws-wand').forEach((w, i) => { w.setAttribute('tabindex', 0); w.setAttribute('role', 'button'); w.setAttribute('aria-label', 'Build ' + WS_WAENDE[i].n); });
    cam.blick(cam.passend(kasten(!schmal.matches))); zeigTipp(vorschlag());
    titel.innerHTML = 'Go on, <em>tap a wall.</em>'; sagen('This is a floor plan.', 'You make it a map.');
  }
  function stelle(i) { gebaut.add(i); karte.querySelectorAll(`[data-w="${i}"]:not(.ws-p)`).forEach(g => g.classList.add('ws-an')); karte.querySelectorAll('.ws-wand')[i].removeAttribute('tabindex'); }
  const summe = () => [...gebaut].reduce((a, i) => a + WS_WAENDE[i].r.length, 0);
  async function baue(i) {
    if (phase !== 'waende' || gebaut.has(i)) return;
    stelle(i); sagen(WS_WAENDE[i].n, `${gebaut.size} of ${WS_WAENDE.length} walls, ${summe()} routes`);
    if (gebaut.size < SELBST) { zeigTipp(vorschlag()); return; }
    phase = 'warten'; zeigTipp(null); const l = lauf;
    await warte(900); for (let k = 0; k < WS_WAENDE.length; k++) if (!gebaut.has(k)) { if (l !== lauf) return; stelle(k); await warte(170); }
    if (l !== lauf) return; sagen(`${summe()} routes.`, 'That’s a whole gym.');
    await warte(1500); if (l !== lauf) return;
    const w = WS_WAENDE[i], r = w.r.map(T), m = T([0, 1].map(k => w.r.reduce((a, p) => a + p[k], 0) / w.r.length));
    erste = r.reduce((a, p, k) => Math.hypot(p[0] - m[0], p[1] - m[1]) < Math.hypot(r[a][0] - m[0], r[a][1] - m[1]) ? k : a, 0);
    karte.setAttribute('class', 'ws-routen'); await cam.fahre(cam.nah(r[erste]), 1500); if (l !== lauf) return;
    phase = 'routen'; zeigTipp(r[erste]); titel.innerHTML = 'Now <em>tap a route.</em>'; sagen('You just climbed it.', 'How did it go?');
    karte.querySelectorAll('.ws-p').forEach(g => { const r = WS_WAENDE[g.dataset.w].r[g.dataset.r], [x, y] = T(r), sicht = cam.sicht; if (x > sicht[0] && x < sicht[0] + sicht[2] && y > sicht[1] && y < sicht[1] + sicht[3]) { g.setAttribute('tabindex', 0); g.setAttribute('role', 'button'); g.setAttribute('aria-label', `${grad(r)}, ${WS_WAENDE[g.dataset.w].n}`); } });
  }
  const grad = r => r[3][0] === 'L' ? 'Level ' + r[3].slice(1) : 'Grade ' + r[3];
  function oeffne(g, fokus) {
    if (phase !== 'routen') return; aktiv?.classList.remove('ws-aktiv'); aktiv = g; g.parentNode.parentNode.append(g.parentNode); g.parentNode.append(g); g.classList.add('ws-aktiv'); zeigTipp(null);
    const w = WS_WAENDE[g.dataset.w], r = w.r[g.dataset.r]; $('#ws-r-grad').textContent = grad(r); $('#ws-r-wand').textContent = w.n;
    $('#ws-r-kopf').style.background = r[2]; $('#ws-r-kopf').classList.toggle('ws-hell', hell(r[2])); markiere();
    route.hidden = false; cam.fahre(cam.nah(T(r), true), 600); if (fokus) $('#ws-stati').lastElementChild.focus();
  }
  const markiere = () => [...$('#ws-stati').children].forEach((b, i) => b.setAttribute('aria-pressed', aktiv?.dataset.s === String(i)));
  function schliesse() { if (route.hidden) return; const tastatur = route.contains(document.activeElement); route.hidden = true; aktiv?.classList.remove('ws-aktiv'); if (tastatur) aktiv?.focus({ preventScroll: true }); }
  $('#ws-stati').innerHTML = STATI.map(s => `<button style="--f:${s[2]}"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${SYM[s[1]]}"/></svg>${s[0]}</button>`).join('');
  [...$('#ws-stati').children].forEach((b, i) => { b.onclick = async () => {
    if (!aktiv) return; const g = aktiv, l = lauf, s = STATI[i]; if (g.dataset.s === undefined) geloggt++; g.dataset.s = i; markiere();
    g.querySelector('.ws-zeichen')?.remove(); g.querySelector('.ws-r').insertAdjacentHTML('beforeend', `<g class="ws-zeichen" transform="translate(1.2 -7.6) scale(.27)"><path fill-rule="evenodd" fill="${s[2]}" d="${SYM[s[1]]}"/></g>`);
    if (i > 1) regen(g); titel.innerHTML = 'That’s <em>all it takes.</em>'; sagen(s[3], geloggt > 1 ? `${geloggt} routes logged.` : 'Tap another, or try the app.'); nach.classList.remove('ws-weg');
    await warte(650); if (l === lauf && aktiv === g) schliesse();
  }; });
  function regen(g) {   // Konfetti in den Grifffarben
    if (ruhig) return; const NS = 'http://www.w3.org/2000/svg', F = [...new Set(WS_WAENDE[0].r.map(r => r[2]))];
    for (let i = 0; i < 22; i++) { const c = document.createElementNS(NS, 'circle'), w = Math.random() * 6.283, d = 14 + Math.random() * 26; c.setAttribute('r', .8 + Math.random()); c.setAttribute('fill', F[i % F.length]); g.append(c);
      c.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${Math.cos(w) * d}px,${Math.sin(w) * d}px)`, opacity: 1, offset: .6 }, { transform: `translate(${Math.cos(w) * d * 1.1}px,${Math.sin(w) * d + 9}px)`, opacity: 0 }], { duration: 900 + Math.random() * 400, easing: 'cubic-bezier(.1,.8,.3,1)' }).onfinish = () => c.remove(); }
  }
  const strecke = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y); };
  karte.addEventListener('click', e => {   // Nächstgelegenes zählt: Wände sind am Handy schmal
    const p = cam.punkt(e);
    if (phase === 'waende') {
      const d = e.target.closest('.ws-w1'); if (d && !gebaut.has(+d.dataset.w)) return baue(+d.dataset.w);
      const n = WS_WAENDE.map((w, i) => [Math.min(...w.p.map((a, k) => strecke(p, T(a), T(w.p[(k + 1) % w.p.length])))), i]).filter(a => !gebaut.has(a[1])).sort((a, b) => a[0] - b[0])[0]; if (n && n[0] < 32) baue(n[1]);
    } else if (phase === 'routen') {
      const n = [...karte.querySelectorAll('.ws-p')].map(g => { const q = T(WS_WAENDE[g.dataset.w].r[g.dataset.r]); return [Math.hypot(q[0] - p[0], q[1] - p[1]), g]; }).sort((a, b) => a[0] - b[0])[0]; if (n[0] < 9) oeffne(n[1]); else schliesse();
    }
  });
  karte.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const w = e.target.closest('.ws-w1'), p = e.target.closest('.ws-p'); if (!w && !p) return; e.preventDefault(); if (w) baue(+w.dataset.w); else oeffne(p, true); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { schliesse(); verwirf(); } });
  $('#ws-r-zu').onclick = schliesse; $('#ws-neu').onclick = neu; schmal.addEventListener('change', neu); neu();
  new ResizeObserver(() => { if (!rahmen.clientWidth) return; if (!cam.sicht || phase === 'waende' || phase === 'warten') cam.blick(cam.passend(kasten(!schmal.matches))); else { const [x, y, b, h] = cam.sicht, H = b * rahmen.clientHeight / rahmen.clientWidth; cam.blick([x, y + (h - H) / 2, b, H]); } }).observe(rahmen);

  // ---------- Route setzen: eine frisch abgeschraubte Wand, antippen, Level und Grifffarbe wählen, sichern ----------
  const WS = 4, KANTE = WS_WAENDE[WS].p.slice(2);   // Wave Wall; Kante = die Seite, an der geklettert wird
  const FARBEN = [['Yellow', '#ffe600'], ['Red', '#ef4444'], ['Blue', '#3b82f6'], ['Green', '#22c55e'], ['Orange', '#f97316'], ['Pink', '#ec4899'], ['Purple', '#a855f7'], ['Brown', '#b45309'], ['White', '#f8fafc'], ['Black', '#090d16']];
  const sk2 = $('#ws-setzkarte'), sr = $('#ws-s-rahmen'), sf = $('#ws-s-karte'), sn = $('#ws-s-nach'), cam2 = kamera(sk2, sr, sf);
  let gesetzt, neuP, ort;
  const gewaehlt = n => sf.querySelector(`[name=${n}]:checked`).value;
  const sagen2 = (t, a, b) => { $('#ws-s-titel').innerHTML = t; $('#ws-s-stand').innerHTML = `<b>${a}</b><br>${b}`; };
  const wandMitte = () => T([112, 455]);
  $('#ws-s-level').innerHTML = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(l => `<label><input type="radio" name="level" value="${l}" aria-label="Level ${l}"><span>${l}</span></label>`).join('');
  $('#ws-s-farbe').innerHTML = FARBEN.map(f => `<label style="--f:${f[1]}"><input type="radio" name="farbe" value="${f[1]}" aria-label="${f[0]}"><span></span></label>`).join('');
  function setzNeu() {
    gesetzt = 0; neuP = null; sf.hidden = true; sn.classList.add('ws-weg'); cam2.halt(); sf.querySelector('[name=level][value="4"]').checked = sf.querySelector('[name=farbe]').checked = true;
    zeichne(sk2, { quer: !schmal.matches, text: true, leer: WS }); sk2.setAttribute('tabindex', 0); sk2.setAttribute('role', 'button'); sk2.setAttribute('aria-label', 'Set a route on the Wave Wall');
    sk2.insertAdjacentHTML('beforeend', `<polyline class="ws-kante" points="${pfad(KANTE, T)}"/>`);
    cam2.blick(cam2.nah(wandMitte())); sagen2('Try it yourself: <em>set a route.</em>', 'Fresh wall, no routes yet.', 'Tap where yours goes.');
  }
  function aufKante(p) {   // nächster Punkt auf der Wandkante, mit etwas Abstand zu den Enden
    let best = [1e9]; KANTE.forEach((a, i) => { if (!i) return; const A = T(KANTE[i - 1]), B = T(a), x = B[0] - A[0], y = B[1] - A[1], l = Math.hypot(x, y), t = Math.max(i === 1 ? 5 / l : 0, Math.min(i === KANTE.length - 1 ? 1 - 5 / l : 1, ((p[0] - A[0]) * x + (p[1] - A[1]) * y) / (l * l))), q = [A[0] + t * x, A[1] + t * y], d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < best[0]) best = [d, q]; });
    return best[1];
  }
  function setzeAn(p, fokus) {
    ort = aufKante(p); const war = !!neuP; neuP?.remove(); male(!war);
    if (sf.hidden) { sf.hidden = false; $('#ws-s-wand').textContent = WS_WAENDE[WS].n; sagen2('Try it yourself: <em>set a route.</em>', 'Pick level and holds.', 'Then hit save.'); }
    cam2.fahre(cam2.nah(ort, true), 600); if (fokus) sf.querySelector('[name=level]:checked').focus();
  }
  function male(dazu) {   // Vorschau auf Karte und Fensterkopf
    const f = gewaehlt('farbe'), l = gewaehlt('level'); neuP?.remove();
    sk2.insertAdjacentHTML('beforeend', `<g class="ws-an">${punkt([...ort, f, 'L' + l], WS, 0, 0, true)}</g>`); neuP = sk2.lastChild; neuP.firstChild.classList.add('ws-aktiv'); if (dazu) neuP.firstChild.classList.add('ws-dazu');
    $('#ws-s-grad').textContent = 'Level ' + l; $('#ws-s-kopf').style.background = f; $('#ws-s-kopf').classList.toggle('ws-hell', hell(f));
  }
  function verwirf() { if (sf.hidden) return; const drin = sf.contains(document.activeElement); neuP?.remove(); neuP = null; sf.hidden = true; if (drin) sk2.focus({ preventScroll: true }); if (gesetzt) sagen2('That’s <em>all it takes.</em>', gesetzt > 1 ? `${gesetzt} routes set.` : 'One route set.', 'Tap to set another.'); else sagen2('Try it yourself: <em>set a route.</em>', 'Fresh wall, no routes yet.', 'Tap where yours goes.'); }
  sf.addEventListener('input', () => male());
  sf.addEventListener('submit', e => {
    e.preventDefault(); if (!neuP) return; const g = neuP.firstChild; g.classList.remove('ws-aktiv', 'ws-dazu'); neuP = null; gesetzt++; const drin = sf.contains(document.activeElement); sf.hidden = true; if (drin) sk2.focus({ preventScroll: true });
    sk2.querySelector('.ws-kante')?.remove(); regen(g); sn.classList.remove('ws-weg');
    if (gesetzt === 1) sagen2('You just set your <em>first route!</em>', `Level ${gewaehlt('level')}, Wave Wall.`, 'Congratulations!'); else sagen2('That’s <em>all it takes.</em>', `${gesetzt} routes set.`, 'Tap to set another.');
  });
  sk2.addEventListener('click', e => setzeAn(cam2.punkt(e)));
  sk2.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const m = wandMitte(), d = gesetzt * 11 * (gesetzt % 2 ? 1 : -1) / 2; setzeAn(schmal.matches ? [m[0], m[1] + d] : [m[0] + d, m[1]], true); } });
  $('#ws-s-zu').onclick = verwirf; $('#ws-s-neu').onclick = setzNeu; schmal.addEventListener('change', setzNeu); setzNeu();
  new ResizeObserver(() => { if (!sr.clientWidth) return; if (!cam2.sicht || sf.hidden && !gesetzt) cam2.blick(cam2.nah(wandMitte())); else { const [x, y, b, h] = cam2.sicht, H = b * sr.clientHeight / sr.clientWidth; cam2.blick([x, y + (h - H) / 2, b, H]); } }).observe(sr);

  // ---------- Filter ----------
  const fk = $('#ws-filterkarte'), lo = $('#ws-f-lo'), hi = $('#ws-f-hi'), nurNeu = $('#ws-f-neu'); zeichne(fk);
  const fp = [...fk.querySelectorAll('.ws-p')].map(g => [g, WS_WAENDE[g.dataset.w].r[g.dataset.r]]);
  function filtere(wer) {
    let a = +lo.value, b = +hi.value; if (a > b) { if (wer === lo) lo.value = a = b; else hi.value = b = a; }
    let n = 0; for (const [g, r] of fp) { const l = r[3][0] === 'L' ? +r[3].slice(1) : 0, da = (l ? l >= a && l <= b : a === 1 && b === 9) && !(nurNeu.checked && r[4] > 2); g.classList.toggle('ws-aus', !da); n += da; }
    $('#ws-regler').style.setProperty('--lo', (a - 1) / 8); $('#ws-regler').style.setProperty('--hi', (b - 1) / 8); lo.style.zIndex = a > 5 ? 2 : 1; hi.style.zIndex = a > 5 ? 1 : 2;
    $('#ws-f-grad').textContent = a === b ? `Level ${a}` : `Level ${a} to ${b}`; $('#ws-f-zahl').textContent = n; $('#ws-f-von').textContent = `of ${fp.length} routes`;
  }
  let beruehrt = false; [lo, hi, nurNeu].forEach(e => { e.addEventListener('input', () => filtere(e)); ['pointerdown', 'keydown', 'input'].forEach(a => e.addEventListener(a, () => { beruehrt = true; })); }); filtere();
  const einmal = (el, f, wieviel = .5) => { const o = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { o.disconnect(); f(); } }, { threshold: wieviel }); o.observe(el); };
  einmal($('#ws-regler'), async () => { for (const [e, v] of [[lo, 2], [lo, 3], [hi, 8], [lo, 4], [hi, 7], [lo, 5]]) { await warte(240); if (beruehrt) return; e.value = v; filtere(e); } }, 1);   // zeigt einmal selbst, was der Regler tut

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
