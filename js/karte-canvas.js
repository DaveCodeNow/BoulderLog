// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './karte-ansicht.js'; // Ladereihenfolge: dieses Modul läuft direkt nach karte-ansicht.js
import { assignMapLastDetailed, assignMapZoomScale, builderActive, mapAnimating, mapEditMode, mapHeatView,
  mapLastDetailed, mapPointers, mapRouteDrag, mapSessionView, mapStageSize, mapView, mapWin,
  mapZoomScale } from './kern.js';
import { applyPinSizeVar, getMapGymName, getPinZoomThreshold, mapPinApparent, mapPinsClipUpdate, mapPinsStageSync,
  mapStil } from './karte-ansicht.js';
import { renderMapPins, updateMapPinTapMode } from './karte-bau.js';
import { SOC } from './social.js';
// ---------- Ende Importe ----------
// Hallenkarte: Routenpunkte auf einer Canvas (nur Chrome & Co.) – 23.12.2026
//
// Warum: In Chrome ruckelte das Zoomen der Hallenkarte (Firefox nicht). Jeder Routenpunkt ist ein HTML-Element, das beim
// Zoomen gegen-skaliert wird (--pin-s); Chrome rechnet dafür je Bild den Stil aller Punkte samt Abzeichen neu. Hier werden
// die Punkte stattdessen auf EINE Canvas gestempelt – je Bild nur noch ein paar hundert drawImage-Aufrufe.
//
// Wie es aussieht, bestimmt weiter das HTML: renderMapPins & Co. bauen die Punkte wie bisher. Diese Datei liest sie aus
// (MutationObserver), lässt jede vorkommende Erscheinung EINMAL vom Browser selbst zeichnen (alle Varianten zusammen als
// SVG-Bild mit foreignObject + den Stilregeln der App → pixelgleich samt Leuchten, Schatten, clip-path, Hell/Dunkel) und
// legt sie als Vorlage ab. Je Bild werden die Vorlagen nur noch an die richtige Stelle gestempelt.
//
// Die HTML-Punkte bleiben unsichtbar (opacity 0) darunter liegen: Tippen, Langdruck, Titel funktionieren wie bisher. Ihre
// Ebene wird während einer Zoom-Geste NICHT mitbewegt (kein Stil-Neuberechnen je Bild), sondern erst 150 ms danach
// (mapPinsStageSync in karte-ansicht.js). Fällt etwas aus dem Rahmen (Baumodus, Routen verschieben, Profilfotos als
// Punkt, Vorlagen noch nicht fertig), sind einfach wieder die HTML-Punkte sichtbar – wie vor dem Umbau.
//
// Schalter zum Vergleichen: ?canvas=0 (aus) / ?canvas=1 (an, auch in Firefox) – gilt bis zum Schließen des Tabs.

export const KC = {
  init: false, cv: null, ctx: null, layer: null, obs: null,
  an: false,              // Canvas zeigt die Punkte (HTML-Punkte unsichtbar)
  bereit: false,          // alle aktuellen Punkte haben eine Vorlage
  items: [], dirty: true, raf: 0,
  vorlagen: new Map(),    // Schlüssel → { bmp, sx, sy, sw, sh, cw, ch, ax, ay, ox, oy, R }
  plaene: new Map(),      // Erscheinung eines ganzen Punkts → seine Teile (kcPlan)
  pixel: 0,               // Größe aller Vorlagen-Bilder (Speicher)
  grenze: 6e6, frisch: 2, // ab wann aufgeräumt wird; frisch: so viele Bauten seit dem Leeren zählen als Grundbedarf (kcAktualisieren)
  bauen: false, nochmal: false, gen: '', css: null,
  vw: 0, vh: 0, dpr: 1,
  prev: { tx: 0, ty: 0 }, // zuletzt geschriebene Verschiebung des Kartenfensters (für dessen Bildschirmlage)
  basis: null,            // Bildschirmlage des Kartenfensters ohne Zoom/Verschiebung (zwischengespeichert, s. kcBasis)
  pruefRaf: 0, vorbauSig: '', zeichnen: false,
  morph: null, morphRaf: 0, domTimer: 0,
  schluessel: new WeakMap(), // Punkt-Element → { R, ganzKey } (spart das Neu-Serialisieren unveränderter Punkte)
  ersatz: null,           // unsichtbare Ebene mit den Punkten der anderen Größe (kcVorbauen), fertig zum Tauschen
  ersatzItems: null,      // deren Punkte, wie kcSammeln sie liest
  ersatzFuer: null,       // { sig, detailed }: zu welchen sichtbaren Punkten die Ersatz-Ebene passt
  wartet: false,          // Karte war beim Bauen ausgeblendet (anderer Reiter) → nachholen, sobald sie angezeigt wird
  tauschen: false         // kcTausch läuft (eigene DOM-Änderung, macht die Ersatz-Ebene nicht ungültig)
};

export function kcSchalter() {
  try {
    const p = new URLSearchParams(location.search).get('canvas');
    if (p === '0' || p === '1') sessionStorage.setItem('boulder_canvas', p);
    return sessionStorage.getItem('boulder_canvas');
  } catch (e) { return null; }
}
export const KC_MOEGLICH = (() => {
  const s = kcSchalter();
  if (s === '0') return false;
  if (s === '1') return true;
  const brands = navigator.userAgentData?.brands;
  if (brands) return brands.some(b => /Chromium/i.test(b.brand));
  // nicht CriOS (Chrome am iPhone): das ist Safari-Technik, eine Canvas macht dort die gezoomte Karte unscharf (css/stile.css)
  return /Chrome\//.test(navigator.userAgent) && !/Firefox\//.test(navigator.userAgent);
})();

export function kcInit() {
  if (KC.init || !KC_MOEGLICH) return;
  const layer = document.getElementById('map-pins-layer');
  const lst = document.getElementById('map-labels-stage');
  if (!layer || !lst) return;
  KC.init = true;
  KC.layer = layer;
  const cv = document.createElement('canvas');
  cv.id = 'map-pins-canvas';
  cv.setAttribute('aria-hidden', 'true');
  cv.className = 'absolute left-0 top-0 pointer-events-none hidden';
  cv.style.transformOrigin = '0 0';
  lst.parentNode.insertBefore(cv, lst);   // über den Punkten, unter den Wandnamen – wie bisher
  KC.cv = cv;
  KC.ctx = cv.getContext('2d');
  kcGroesse();
  window.addEventListener('resize', () => { kcGroesse(); KC.basis = null; kcNeuZeichnen(); });
  // Vor jedem Antippen/Ziehen prüfen, ob die HTML-Punkte gebraucht werden (Route verschieben, Baumodus)
  document.getElementById('map-container')?.addEventListener('pointerdown', () => kcModusPruefen(), true);
  // Android verwirft im Hintergrund (App gewechselt, Bildschirm aus) den Grafikspeicher von Canvas-Flächen – die Vorlagen
  // enthielten danach Müll (23.12.2026: zerstückelte Punkte). Darum beim Zurückkommen und bei Verlust alles neu rastern.
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kcNeuAufbau(); });
  document.addEventListener('resume', kcNeuAufbau);
  window.addEventListener('pageshow', e => { if (e.persisted) kcNeuAufbau(); });
  cv.addEventListener('contextlost', kcNeuAufbau);
  cv.addEventListener('contextrestored', () => kcNeuZeichnen());
  // Karte wird wieder angezeigt (Größe 0 → echt): Aufgeschobenes nachholen – noch vor dem Malen desselben Bilds
  new ResizeObserver(() => {
    if (!KC.wartet || !kcMessbar()) return;
    KC.basis = null;
    kcAktualisieren();
    if (!KC.an) mapPinsStageSync();
  }).observe(layer);
  KC.obs = new MutationObserver(recs => {
    let neu = false;
    for (const r of recs) {
      if (r.type === 'attributes' && r.target === layer) continue;   // eigene Klassen/Variablen der Ebene
      if (r.type === 'childList' && r.target === layer) {
        // renderMapPins hat neu gezeichnet → die vorgebaute andere Größe passt nicht mehr (Daten, Auswahl …)
        if (!KC.tauschen) KC.ersatzFuer = null;
      } else {
        // Änderung in einem Punkt: dessen Schlüssel neu bestimmen – außer es war nur die Sichtbarkeit (mapPinsClipUpdate)
        let pin = r.target;
        while (pin && pin.parentNode !== layer) pin = pin.parentNode;
        if (pin && !(r.type === 'attributes' && r.attributeName === 'style' && r.target === pin && kcOhneSicht(r.oldValue) === kcOhneSicht(pin.getAttribute('style')))) KC.schluessel.delete(pin);
      }
      neu = true;
    }
    if (neu) kcVormerken();
  });
  KC.obs.observe(layer, { childList: true, subtree: true, attributes: true, attributeOldValue: true, characterData: true });
  kcVormerken();
}

export function kcOhneSicht(st) { return String(st || '').replace(/visibility:\s*[^;]*;?/g, '').trim(); }

// Canvas so groß wie der sichtbare Bildschirm (in Gerätepixeln); Größe nur hier ändern, nie je Bild
export function kcGroesse() {
  if (!KC.cv) return;
  const vw = document.documentElement.clientWidth, vh = window.innerHeight, dpr = window.devicePixelRatio || 1;
  if (vw === KC.vw && vh === KC.vh && dpr === KC.dpr) return;
  KC.vw = vw; KC.vh = vh; KC.dpr = dpr;
  KC.cv.width = Math.round(vw * dpr);
  KC.cv.height = Math.round(vh * dpr);
  KC.cv.style.width = vw + 'px';
  KC.cv.style.height = vh + 'px';
}

export function kcVormerken() {
  KC.dirty = true;
  if (KC.raf) return;
  KC.raf = requestAnimationFrame(() => { KC.raf = 0; kcAktualisieren(); });
}

// Größenfaktor der Punkte (Regler unter Design › Hallenkarte), steht als --pin-f an der Ebene
export function kcPinF(layer = KC.layer) {
  const v = parseFloat(layer?.style.getPropertyValue('--pin-f'));
  return v > 0 ? v : 1;
}

// Ein Punkt wird in Teile zerlegt: Form (Farbe, Rand, Schatten), Beschriftung (Grad, Zahl) und jedes Abzeichen für sich
// (Status, Beta-Kamera, Wimpel, Liste …). So braucht nicht jede Kombination eine eigene Vorlage – sonst wäre fast jeder
// Punkt ein Einzelstück (Speicher!). Die Teile werden in dieser Reihenfolge übereinander gestempelt (wie im HTML gemalt).
// Ganz bleibt ein Punkt, wenn er als Gruppe durchsichtig/gefiltert ist („Routen veraltet“) oder ein Abzeichen hinter
// dem Punkt liegen soll (negativer z-index). Ausgegraute Punkte (.pin-locked) werden trotzdem zerlegt: Teile deckend in
// Grau, durchsichtig macht sie kcZeichnen gemeinsam (sie liegen alle ganz unten). Als ganze Punkte war fast jeder ein
// Einzelstück und die Vorlagen sprengten die Speichergrenze (25.12.2026, Gradsperre).
// teil: null = ganzer Punkt, 'form', 'inhalt', Zahl = nur dieses Kind-Element (Index in el.children)
export function kcGrau(el) { return el.classList.contains('pin-locked') && !el.style.zIndex; }   // hervorgehobene (z-index) liegen oben: ganz lassen
export function kcKlon(el, teil, abs) {
  const c = el.cloneNode(teil === null);
  kcSaeubern(c);
  if (kcGrau(el)) c.style.setProperty('opacity', '1', 'important');
  if (teil === null) return c;
  // feste Größe: ohne Inhalt darf der Punkt nicht schrumpfen, mit nur einem Teil darin nichts verrutschen
  c.style.boxSizing = 'border-box';
  c.style.width = el.offsetWidth + 'px';
  c.style.height = el.offsetHeight + 'px';
  if (teil === 'form') return c;
  c.style.setProperty('background', 'none', 'important');
  c.style.setProperty('box-shadow', 'none', 'important');
  c.style.setProperty('border-color', 'transparent', 'important');
  c.style.setProperty('outline', 'none', 'important');
  if (teil === 'inhalt') {
    for (const n of el.childNodes) {
      if (n.nodeType === 1 && abs.includes([...el.children].indexOf(n))) continue;
      c.appendChild(n.cloneNode(true));
    }
  } else c.appendChild(el.children[teil].cloneNode(true));
  return c;
}
export function kcSaeubern(c) {
  for (const p of ['left', 'top', 'transform', 'z-index', 'visibility', 'scale', 'animation']) c.style.removeProperty(p);
  c.removeAttribute('title');
  for (const a of [...c.attributes]) if (a.name.startsWith('data-')) c.removeAttribute(a.name);
}
// Wie wird dieser Punkt zerlegt? (einmal je Erscheinung, Ergebnis in KC.plaene)
export function kcPlan(el, R, ganzKey) {
  if (!el.childNodes.length) return [{ key: ganzKey, teil: null, abs: [] }];
  const cs = getComputedStyle(el);
  const abs = [];
  let ganz = !kcGrau(el) && (parseFloat(cs.opacity) < 1 || cs.filter !== 'none') || cs.mixBlendMode !== 'normal';
  if (!ganz) {
    [...el.children].forEach((k, i) => {
      const kc = getComputedStyle(k);
      if (kc.position === 'absolute' || kc.position === 'fixed') { if (parseInt(kc.zIndex, 10) < 0) ganz = true; else abs.push(i); }
    });
  }
  if (ganz) return [{ key: ganzKey, teil: null, abs: [] }];
  const inhalt = [...el.childNodes].some(n => n.nodeType === 3 ? n.textContent.trim() : n.nodeType === 1 && !abs.includes([...el.children].indexOf(n)));
  const teile = [{ teil: 'form' }, ...(inhalt ? [{ teil: 'inhalt' }] : []), ...abs.map(i => ({ teil: i }))];
  for (const t of teile) { t.abs = abs; t.key = R + '|' + kcKlon(el, t.teil, abs).outerHTML; }
  return teile;
}

export const KC_TRANSFORM = /^scale\(calc\(var\(--pin-s, 1\) \* var\(--pin-f, 1\)(?: \* ([\d.]+))?\)\)$/;

// Punkte aus dem HTML lesen; fehlende Vorlagen bauen
export const KC_PIXEL_MAX = 6e6;   // ≈ 24 MB Vorlagen
export function kcLeeren() { KC.vorlagen.clear(); KC.plaene.clear(); KC.pixel = 0; KC.grenze = KC_PIXEL_MAX; KC.frisch = 2; KC.vorbauSig = ''; KC.ersatzFuer = null; }

// Alle Vorlagen verwerfen und neu bauen lassen; bis sie fertig sind, zeigen die HTML-Punkte die Karte
export function kcNeuAufbau() {
  if (!KC.init) return;
  kcLeeren();
  KC.bereit = false;
  kcModusPruefen();
  kcVormerken();
}

// Ist die Karte gerade angezeigt? Auf einem anderen Reiter (display: none) sind alle Maße 0 – Vorlagen, die dann gebaut
// werden, haben zu kleine Zellen, die Punkte darin überlappen sich, und die Karte zeigt zerstückelte Punkte (24.12.2026:
// App auf der Startseite in den Hintergrund und zurück → kcNeuAufbau → danach Karte kaputt bis zum Neuladen).
export function kcMessbar() { return KC.layer.offsetWidth > 0; }

export function kcAktualisieren(nachBau = false) {
  if (!KC.init) return;
  KC.wartet = !kcMessbar();
  if (KC.wartet) return;   // KC.dirty bleibt; der ResizeObserver (kcInit) macht beim Anzeigen weiter
  const gen = kcGeneration();
  if (gen !== KC.gen) { KC.gen = gen; KC.css = null; kcLeeren(); }
  // Speicher begrenzen: sind die Vorlagen über die Zeit (Ansichten, Filter, Hervorhebungen) zu viele geworden, neu anfangen
  // – aber nie direkt nach dem Bauen: Braucht eine Halle allein schon mehr, wurde sonst endlos geleert und neu gebaut
  // (25.12.2026, Gradsperre: Karte brach ein). Die ersten zwei Bauten (beide Punktgrößen) heben darum die Grenze an.
  if (nachBau) { if (KC.frisch > 0) { KC.frisch--; KC.grenze = Math.max(KC.grenze, KC.pixel * 1.5); } }
  else if (KC.pixel > KC.grenze) kcLeeren();
  KC.dirty = false;
  const { items, fehlen, geht } = kcSammeln(KC.layer);
  KC.items = geht ? items : [];
  KC.bereit = geht && !fehlen.size;
  kcModusPruefen();
  if (geht && fehlen.size) kcVorlagenBauen(fehlen);
  else if (KC.an) { kcNeuZeichnen(); kcVorbauenSpaeter(); }
}

// Punkte einer Ebene lesen: Lage, Teile (Schlüssel der Vorlagen), fehlende Vorlagen
export function kcSammeln(layer) {
  const items = [], fehlen = new Map();
  let geht = true;
  const pinF = kcPinF(layer), dpr = KC.dpr || 1;
  for (const el of layer.children) {
    if (el.hidden || el.style.display === 'none' || el.classList.contains('hidden')) continue;
    const l = parseFloat(el.style.left), t = parseFloat(el.style.top);
    const m = KC_TRANSFORM.exec(el.style.transform || '');
    if (!Number.isFinite(l) || !Number.isFinite(t) || !m) { geht = false; break; }
    if (el.querySelector('img:not([src^="data:"]), video, iframe, canvas')) { geht = false; break; }
    const mult = m[1] ? parseFloat(m[1]) : 1;
    // Auflösung der Vorlage: größte Bildschirmgröße des Punkts (pinApparent höchstens 1/0,65) × Gerätepixel
    const R = Math.min(10, Math.ceil(dpr * pinF * mult * 1.54 * 4) / 4);
    let sk = KC.schluessel.get(el);
    if (!sk || sk.R !== R) {
      const c = el.cloneNode(true);
      kcSaeubern(c);
      KC.schluessel.set(el, sk = { R, ganzKey: R + (kcGrau(el) ? '|grau|' : '|') + c.outerHTML });
    }
    const ganzKey = sk.ganzKey;
    let plan = KC.plaene.get(ganzKey);
    if (!plan) KC.plaene.set(ganzKey, plan = kcPlan(el, R, ganzKey));
    const keys = plan.map(p => p.key);
    items.push({ el, l, t, keys, mult, z: parseInt(el.style.zIndex, 10) || 0, fest: el.classList.contains('pin-fest'), grau: kcGrau(el) });
    for (const p of plan) if (!KC.vorlagen.has(p.key) && !fehlen.has(p.key)) fehlen.set(p.key, { el, R, teil: p.teil, abs: p.abs });
  }
  items.forEach((it, i) => { it.i = i; });
  items.sort((a, b) => b.grau - a.grau || a.z - b.z || a.i - b.i);   // Ausgegraute zuerst (kcZeichnen)
  return { items, fehlen, geht };
}

// Vorlagen der jeweils anderen Punktgröße (groß ↔ klein) schon vorab bauen – sonst fehlen sie genau dann, wenn man
// beim Zoomen über die Schwelle kommt, und die Karte müsste kurz auf die (langsamen) HTML-Punkte zurückfallen.
// Dafür renderMapPins einmal in eine unsichtbare Ersatz-Ebene zeichnen lassen (gleiche id, kurz vertauscht).
export let kcVorbauTimer = 0;
export function kcVorbauenSpaeter() {
  clearTimeout(kcVorbauTimer);
  kcVorbauTimer = setTimeout(kcVorbauen, 400);
}
export function kcSig(items) { return items.map(i => i.keys.join('+')).join('\n'); }
export function kcVorbauen() {
  if (!KC.an || KC.bauen || builderActive || mapEditMode) return;
  if (mapHeatView || mapSessionView || SOC.view) return;   // Sonderansichten: renderMapPins hätte dort Nebenwirkungen (Heatmap neu rechnen)
  if (mapPointers.size || mapAnimating) { kcVorbauenSpaeter(); return; }
  if (!kcMessbar()) { KC.wartet = true; return; }   // Karte ausgeblendet: beim Anzeigen nachholen
  if (KC.dirty) { kcVorbauenSpaeter(); return; }
  const real = KC.layer, gym = getMapGymName();
  if (!gym) return;
  const sig = kcSig(KC.items);
  if (KC.ersatzFuer && KC.ersatzFuer.sig === sig && KC.ersatzFuer.detailed === !mapLastDetailed) return;   // schon fertig
  if (!KC.ersatz) {
    KC.ersatz = document.createElement('div');
    KC.ersatz.className = 'absolute inset-0 pointer-events-none';
    KC.ersatz.style.visibility = 'hidden';
    KC.ersatz.setAttribute('aria-hidden', 'true');
    real.parentNode.insertBefore(KC.ersatz, real);
  }
  const fake = KC.ersatz;
  fake.style.display = '';   // zum Vermessen gebraucht, danach wieder aus (sonst rechnet Chrome sie bei jedem Zoom mit)
  const s0 = mapZoomScale, ld0 = mapLastDetailed, th = getPinZoomThreshold();
  const anders = !ld0;
  let erg = null;
  real.id = ''; fake.id = 'map-pins-layer';
  try {
    assignMapZoomScale(anders ? th * 2 : th * 0.5);
    renderMapPins(gym);
    erg = kcSammeln(fake);
  } catch (e) { console.warn('Hallenkarte: Vorab-Vorlagen nicht gebaut', e); }
  finally {
    fake.id = ''; real.id = 'map-pins-layer';
    assignMapZoomScale(s0); assignMapLastDetailed(ld0);
    applyPinSizeVar(ld0);
  }
  KC.ersatzFuer = null;
  if (erg && erg.geht) {
    if (erg.fehlen.size) kcVorlagenBauen(erg.fehlen);   // misst sofort (synchron), solange die Ebene noch angezeigt wird
    KC.ersatzItems = erg.items;
    KC.ersatzFuer = { sig, detailed: anders };
  }
  fake.style.display = 'none';
}

// Wechsel klein ↔ groß an der Zoom-Schwelle: statt alle Punkte neu zu bauen (über 800 Elemente in einem Bild – ein
// spürbarer Ruck genau beim Ankommen einer Kamerafahrt) die vorgebauten Punkte der Ersatz-Ebene einsetzen. Die bisherigen
// wandern dorthin und stehen für den Rückweg bereit. false: geht nicht (nichts Passendes vorgebaut) → renderMapPins.
export function kcTausch(detailed) {
  const f = KC.ersatzFuer;
  if (!KC.an || !f || f.detailed !== detailed || KC.dirty || !KC.ersatz || !KC.ersatzItems) return false;
  if (f.sig !== kcSig(KC.items)) return false;
  if (!KC.ersatzItems.every(it => it.keys.every(k => KC.vorlagen.has(k)))) return false;   // Vorlagen noch im Bau
  const real = KC.layer, fake = KC.ersatz;
  const altItems = KC.items;
  KC.tauschen = true;
  try {
    const neu = [...fake.children], alt = [...real.children];
    real.replaceChildren(...neu);
    fake.replaceChildren(...alt);
  } finally { Promise.resolve().then(() => { KC.tauschen = false; }); }   // der MutationObserver meldet sich als Mikrotask
  applyPinSizeVar(detailed);
  KC.items = KC.ersatzItems;
  KC.ersatzItems = altItems;
  KC.ersatzFuer = { sig: kcSig(KC.items), detailed: !detailed };
  requestAnimationFrame(() => mapPinsClipUpdate(true));
  updateMapPinTapMode();
  kcNeuZeichnen();
  return true;
}

// Alles, was das Aussehen aller Punkte ändert (Hell/Dunkel, Akzentfarbe, Gerätepixel)
export function kcGeneration() {
  const h = document.documentElement;
  return [h.getAttribute('data-theme'), h.className, h.getAttribute('style'), document.body.className, window.devicePixelRatio].join('§');
}

// Soll die Canvas gerade zeigen? (sonst sichtbare HTML-Punkte wie vor dem Umbau)
export function kcSollAn() {
  return KC.init && KC.bereit && !builderActive && !mapEditMode && !mapRouteDrag;
}
export function kcModusPruefen() {
  const an = kcSollAn();
  if (an === KC.an) return;
  KC.an = an;
  KC.cv.classList.toggle('hidden', !an);
  KC.layer.classList.toggle('kc-an', an);
  if (an) { KC.basis = null; kcNeuZeichnen(); }   // war aus: Lage kann veraltet sein
  else { clearTimeout(KC.domTimer); mapPinsStageSync(); }   // HTML-Punkte sofort an die richtige Stelle
}

// Die HTML-Punkte (unsichtbar, nur zum Antippen) erst nach der Geste nachziehen
export function kcDomSpaeter() {
  clearTimeout(KC.domTimer);
  KC.domTimer = setTimeout(function nachziehen() {
    if (mapPointers.size || mapAnimating) { KC.domTimer = setTimeout(nachziehen, 150); return; }   // Geste läuft noch
    const b = KC.basis;   // Maße aus dem Zwischenspeicher – frisch lesen erzwänge ein Layout
    if (b) mapPinsStageSync(b.W, b.H, b.bl, b.bt); else mapPinsStageSync();
  }, 150);
}

// Bildschirmlage des Kartenfensters. Je Ereignis lesen hieße: Chrome muss mitten in der Geste den Stil neu rechnen
// (mehrere Fingermeldungen je Bild). Darum zwischengespeichert und einmal je Bild – kurz vor dem Zeichnen, wenn Chrome
// den Stil ohnehin rechnet – nachgeprüft; hat sich die Seite verschoben, sofort neu zeichnen.
export function kcBasis() {
  if (!KC.basis) kcBasisLesen();
  if (!KC.pruefRaf) KC.pruefRaf = requestAnimationFrame(() => {
    KC.pruefRaf = 0;
    const alt = KC.basis;
    kcBasisLesen();
    const b = KC.basis;
    const verschoben = alt && b && (Math.abs(alt.x - b.x) > 0.01 || Math.abs(alt.y - b.y) > 0.01 || alt.W !== b.W || alt.H !== b.H || alt.bl !== b.bl || alt.bt !== b.bt);
    if (KC.an && (verschoben || KC.zeichnen)) kcNeuZeichnen();
    KC.zeichnen = false;
  });
  return KC.basis;
}

// Fingergesten melden jeden Finger einzeln, mehrmals je Bild: dann nur einmal je Bild zeichnen (im requestAnimationFrame
// von kcBasis, vor dem Malen desselben Bilds). Sonst – Kamerafahrt (läuft selbst im requestAnimationFrame), Mausrad,
// Knöpfe – sofort, sonst hinkten die Punkte ein Bild hinterher.
export function kcZeichnenBald(f) {
  if (mapPointers.size && !mapAnimating) { KC.zeichnen = true; return; }
  kcZeichnen(f);
}
export function kcBasisLesen() {
  const c = document.getElementById('map-container');
  if (!c) return;
  const r = c.getBoundingClientRect(), clip = document.getElementById('map-clip');
  KC.basis = { x: r.left - KC.prev.tx, y: r.top - KC.prev.ty, W: c.offsetWidth, H: c.offsetHeight,
    bl: clip ? clip.clientLeft : 0, bt: clip ? clip.clientTop : 0 };
}

// ---------- Vorlagen: alle fehlenden Erscheinungen in einem SVG-Bild vom Browser zeichnen lassen ----------
export async function kcCss() {
  if (KC.css != null) return KC.css;
  let t = '';
  for (const sh of document.styleSheets) {
    let rules;
    try { rules = sh.cssRules; } catch (e) { continue; }   // fremde Stylesheets: nicht lesbar
    for (const r of rules) {
      if (r.type === CSSRule.FONT_FACE_RULE) t += await kcSchriftEinbetten(r, sh.href || location.href);
      else t += r.cssText + '\n';
    }
  }
  // Im SVG-Bild ist <svg> die Wurzel: :root-Regeln (Farbvariablen) auf das eingebettete <html> umlenken
  KC.css = t.replace(/:root\b/g, 'html').replace(/\]\]>/g, '');
  return KC.css;
}
// Ein SVG-Bild lädt keine Dateien nach: Schriftdateien (eigene, z. B. Share Tech Mono) als data:-Adresse einbetten
export const kcSchriften = new Map();
export async function kcSchriftEinbetten(r, basis) {
  let css = r.cssText;
  for (const m of [...css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)]) {
    if (m[1].startsWith('data:')) continue;
    const abs = new URL(m[1], basis).href;
    if (new URL(abs).origin !== location.origin) return '';
    if (!kcSchriften.has(abs)) {
      kcSchriften.set(abs, (async () => {
        const b = await (await fetch(abs)).blob();
        return await new Promise((ok, fail) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = fail; fr.readAsDataURL(b); });
      })().catch(() => null));
    }
    const data = await kcSchriften.get(abs);
    if (!data) return '';
    css = css.split(m[0]).join(`url("${data}")`);
  }
  return css + '\n';
}

export function kcEsc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

// Wie weit ragen Schatten/Leuchten (box-shadow) über ein Element hinaus? (berechneter Stil, Farben ausgeblendet)
export function kcSchattenRand(cs) {
  let t = cs.boxShadow;
  if (!t || t === 'none') return 0;
  while (/\([^()]*\)/.test(t)) t = t.replace(/\([^()]*\)/g, '');
  let r = 0;
  for (const sh of t.split(',')) {
    if (/inset/.test(sh)) continue;
    const n = (sh.match(/-?[\d.]+px/g) || []).map(parseFloat);
    const [x = 0, y = 0, blur = 0, spread = 0] = n;
    r = Math.max(r, Math.max(Math.abs(x), Math.abs(y)) + blur + Math.max(0, spread));
  }
  return r;
}

// Maße eines Teils in Ebenen-Pixeln (ohne die Gegen-Skalierung), bezogen auf den Anker des Punkts
export function kcMessen(el, teil, abs) {
  const w = el.offsetWidth, h = el.offsetHeight;
  const cs = getComputedStyle(el);
  const ml = parseFloat(cs.marginLeft) || 0, mt = parseFloat(cs.marginTop) || 0;
  const pr = el.getBoundingClientRect();
  const f = w ? pr.width / w : 1;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const nimm = (r, e = 0) => { x0 = Math.min(x0, r.x0 - e); y0 = Math.min(y0, r.y0 - e); x1 = Math.max(x1, r.x1 + e); y1 = Math.max(y1, r.y1 + e); };
  const lokal = r => ({ x0: (r.left - pr.left) / f, y0: (r.top - pr.top) / f, x1: (r.right - pr.left) / f, y1: (r.bottom - pr.top) / f });
  const baum = wz => { for (const d of [wz, ...wz.querySelectorAll('*')]) { const r = d.getBoundingClientRect(); if (r.width || r.height) nimm(lokal(r), kcSchattenRand(getComputedStyle(d))); } };
  const text = n => { const rg = document.createRange(); rg.selectNodeContents(n); const r = rg.getBoundingClientRect(); if (r.width || r.height) nimm(lokal(r), 1); };
  if (teil === null || teil === 'form') nimm({ x0: 0, y0: 0, x1: w, y1: h }, kcSchattenRand(cs));
  if (teil === null) [...el.children].forEach(baum);
  if (teil === null || teil === 'inhalt') {
    for (const n of el.childNodes) {
      if (n.nodeType === 3) text(n);
      else if (n.nodeType === 1 && (teil === null || !abs.includes([...el.children].indexOf(n)))) baum(n);
    }
  }
  if (typeof teil === 'number') baum(el.children[teil]);
  if (!Number.isFinite(x0)) { x0 = 0; y0 = 0; x1 = 1; y1 = 1; }
  const pad = 2;   // Kantenglättung
  const bx = Math.floor(x0 - pad), by = Math.floor(y0 - pad);
  return {
    cw: Math.ceil(x1 + pad) - bx, ch: Math.ceil(y1 + pad) - by,
    // Lage des Ankers (left/top des Punkts) in der Vorlage und Drehpunkt (Mitte des Punkts) relativ zum Anker
    ax: -bx - ml, ay: -by - mt, ox: ml + w / 2, oy: mt + h / 2
  };
}

export async function kcVorlagenBauen(fehlen, ersatz) {
  if (KC.bauen) { KC.nochmal = true; ersatz?.remove(); return; }
  KC.bauen = true;
  try {
    const gen = KC.gen;
    // je Auflösung ein Bild; höchstens ~2048 Pixel breit, Zeilen nach Bedarf (mehrere Bilder, wenn es zu hoch wird)
    const nachR = new Map();
    for (const [key, v] of fehlen) {
      if (!nachR.has(v.R)) nachR.set(v.R, []);
      nachR.get(v.R).push({ key, m: kcMessen(v.el, v.teil, v.abs), klon: kcKlon(v.el, v.teil, v.abs) });   // solange das Element noch im Dokument ist (Maße!)
    }
    ersatz?.remove();   // Ersatz-Ebene (kcVorbauen) ist vermessen; die Klone brauchen sie nicht mehr
    const ls = getComputedStyle(KC.layer);
    const erb = `font-family:${ls.fontFamily};font-size:${ls.fontSize};line-height:${ls.lineHeight};color:${ls.color};letter-spacing:${ls.letterSpacing};`;
    const jobs = [];
    for (const [R, liste] of nachR) {
      const maxW = Math.floor(2048 / R), maxH = Math.floor(2048 / R);
      let teil = [], x = 0, y = 0, zeileH = 0, W = 0;
      const abschliessen = () => { if (teil.length) jobs.push({ R, teil, W, H: y + zeileH }); teil = []; x = 0; y = 0; zeileH = 0; W = 0; };
      for (const it of liste) {
        if (x + it.m.cw > maxW && x > 0) { x = 0; y += zeileH; zeileH = 0; }
        if (y + it.m.ch > maxH && teil.length) abschliessen();
        it.x = x; it.y = y;
        x += it.m.cw; zeileH = Math.max(zeileH, it.m.ch); W = Math.max(W, x);
        teil.push(it);
      }
      abschliessen();
    }
    const css = await kcCss();
    const h = document.documentElement;
    const ser = new XMLSerializer();
    for (const job of jobs) {
      let zellen = '';
      for (const it of job.teil) {
        const c = it.klon;
        c.style.left = it.m.ax + 'px';
        c.style.top = it.m.ay + 'px';
        c.style.transform = 'none';
        zellen += `<div style="position:absolute;left:${it.x}px;top:${it.y}px;width:${it.m.cw}px;height:${it.m.ch}px;${kcEsc(erb)}">${ser.serializeToString(c)}</div>`;
      }
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.ceil(job.W * job.R)}" height="${Math.ceil(job.H * job.R)}" viewBox="0 0 ${job.W} ${job.H}">`
        + `<foreignObject x="0" y="0" width="${job.W}" height="${job.H}">`
        + `<html xmlns="http://www.w3.org/1999/xhtml" class="${kcEsc(h.className)}" data-theme="${kcEsc(h.getAttribute('data-theme'))}" style="${kcEsc(h.getAttribute('style') || '')};background:none!important">`
        + `<head><style><![CDATA[${css}]]></style></head>`
        + `<body class="${kcEsc(document.body.className)}" style="margin:0;padding:0;background:none!important;position:relative;overflow:hidden;width:${job.W}px;height:${job.H}px;min-height:0;">${zellen}</body></html>`
        + `</foreignObject></svg>`;
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        if (gen !== KC.gen) break;   // Hell/Dunkel gewechselt: Ergebnis veraltet
        // einmal rastern → schnelles drawImage. Größe ausdrücklich vorgeben (nicht naturalWidth): sonst verrutschen die
        // Ausschnitte, falls der Browser das Bild in anderer Größe liefert
        const bmp = document.createElement('canvas');
        bmp.width = Math.ceil(job.W * job.R); bmp.height = Math.ceil(job.H * job.R);
        const bctx = bmp.getContext('2d');
        bctx.drawImage(img, 0, 0, bmp.width, bmp.height);
        bmp.addEventListener('contextlost', kcNeuAufbau);   // Grafikspeicher verloren (Android) → Vorlagen neu
        KC.pixel += bmp.width * bmp.height;
        for (const it of job.teil) {
          KC.vorlagen.set(it.key, { bmp, sx: it.x * job.R, sy: it.y * job.R, sw: it.m.cw * job.R, sh: it.m.ch * job.R,
            cw: it.m.cw, ch: it.m.ch, ax: it.m.ax, ay: it.m.ay, ox: it.m.ox, oy: it.m.oy, R: job.R });
        }
      } catch (e) {
        console.warn('Hallenkarte: Vorlagen für die Canvas nicht gezeichnet – HTML-Punkte bleiben sichtbar', e);
        return;
      } finally { URL.revokeObjectURL(url); }
    }
  } finally {
    KC.bauen = false;
  }
  KC.nochmal = false;
  kcAktualisieren(true);
}

// ---------- Zeichnen ----------
// Übergang groß ↔ klein an der Zoom-Schwelle (wie .pin-morph im CSS: 0,24 s, cubic-bezier(.2,.8,.2,1))
export function kcMorph(von) {
  if (!KC.an) return;
  KC.morph = { t0: performance.now(), von };
  if (!KC.morphRaf) {
    const schritt = () => {
      KC.morphRaf = 0;
      if (!KC.morph) return;
      kcNeuZeichnen();
      if (KC.morph) KC.morphRaf = requestAnimationFrame(schritt);
    };
    KC.morphRaf = requestAnimationFrame(schritt);
  }
}
export function kcBezier(t) {   // cubic-bezier(.2,.8,.2,1): x(u) nach u auflösen, dann y(u)
  const x = u => 3 * u * (1 - u) * (1 - u) * 0.2 + 3 * u * u * (1 - u) * 0.2 + u * u * u;
  const y = u => 3 * u * (1 - u) * (1 - u) * 0.8 + 3 * u * u * (1 - u) * 1 + u * u * u;
  let lo = 0, hi = 1;
  for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (x(m) < t) lo = m; else hi = m; }
  return y((lo + hi) / 2);
}

export const KC_GRAU = 0.3;   // Deckkraft von .pin-locked (css/stile.css), beide zusammen ändern
// Zeichnet mit den Werten des laufenden Bilds (aus applyMapTransform: dort vor dem Schreiben gelesen)
// f = { ox, oy (Bildschirmlage des Kartenfensters), W, H, bl, bt }
export function kcZeichnen(f) {
  const cv = KC.cv, ctx = KC.ctx;
  if (!cv || !KC.an) return;
  const { s, tx, ty } = mapWin, { k, x, y } = mapView, { w: Sw, h: Sh } = mapStageSize;
  // Canvas deckt genau den Bildschirm ab: Verschiebung/Zoom des Kartenfensters rückgängig machen
  mapStil(cv, 'transform', `translate(${(-f.ox / s).toFixed(3)}px, ${(-f.oy / s).toFixed(3)}px) scale(${(1 / s).toFixed(6)})`);
  const dpr = KC.dpr;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (!Sw || !Sh) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const total = k * s;
  const F0 = mapPinApparent(s) * kcPinF();
  let morph = 1;
  if (KC.morph) {
    const t = (performance.now() - KC.morph.t0) / 240;
    if (t >= 1) KC.morph = null;
    else morph = KC.morph.von + (1 - KC.morph.von) * kcBezier(t);
  }
  const eps = 0.5, vw = KC.vw, vh = KC.vh;
  // Ausgegraute Punkte zuerst deckend malen, dann alles bisher Gemalte auf einmal durchsichtig machen (Wert wie .pin-locked)
  let grau = false;
  const abblenden = () => {
    grau = false;
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = `rgba(0,0,0,${KC_GRAU})`;
    ctx.fillRect(0, 0, vw + 1, vh + 1);
    ctx.globalCompositeOperation = 'source-over';
  };
  for (const it of KC.items) {
    if (it.grau) grau = true; else if (grau) abblenden();
    const px = x + k * Sw * it.l / 100, py = y + k * Sh * it.t / 100;   // im Kartenfenster (wie mapPinsClipUpdate)
    if (px < -eps || py < -eps || px > f.W + eps || py > f.H + eps) continue;
    const F = F0 * it.mult * (it.fest ? 1 : morph);
    for (const key of it.keys) {
      const v = KC.vorlagen.get(key);
      if (!v) continue;
      const cx = f.ox + s * (px + f.bl) + total * v.ox, cy = f.oy + s * (py + f.bt) + total * v.oy;   // Drehpunkt auf dem Bildschirm
      const dx = cx - F * (v.ax + v.ox), dy = cy - F * (v.ay + v.oy), dw = F * v.cw, dh = F * v.ch;
      if (dx > vw || dy > vh || dx + dw < 0 || dy + dh < 0) continue;
      ctx.drawImage(v.bmp, v.sx, v.sy, v.sw, v.sh, dx, dy, dw, dh);
    }
  }
  if (grau) abblenden();
}

// Außerhalb von applyMapTransform (neue Punkte, Übergang): Lage selbst lesen
export function kcNeuZeichnen() {
  if (!KC.an) return;
  if (!document.getElementById('map-container')) return;
  const b = kcBasis();   // zwischengespeichert, einmal je Bild nachgeprüft – frisch lesen erzwänge ein Layout (Ruck beim Ankommen)
  if (!b) return;
  const { tx, ty } = mapWin;
  kcZeichnen({ ox: b.x + tx, oy: b.y + ty, W: b.W, H: b.H, bl: b.bl, bt: b.bt });
}
