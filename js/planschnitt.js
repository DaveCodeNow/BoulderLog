/* Boulderlytics – Hallenplan zuschneiden und drehen (Fenster #plan-schnitt-modal).
   Beim Hochladen wird das Bild selbst zugeschnitten. Im Baumodus bleibt der gespeicherte Plan unverändert: In der Hallenkarte steht nur
   der Zuschnitt (layout.schnitt), angezeigt wird das daraus gerechnete Bild. So lassen sich Rand und Drehung jederzeit zurücknehmen.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './bauhilfen.js'; // Ladereihenfolge: dieses Modul läuft direkt nach bauhilfen.js
import { BASE_LEVEL, activeLevelPlan, assignBuilderSel, assignBuilderSelVertex, assignBuilderShowPlan,
  assignCurrentUploadedPlan, builderActive, builderLayout, builderShowPlan, builderTool, currentUploadedPlan,
  mapLayouts, mapRoutes, routeLevel, scales } from './kern.js';
import { clampPt, fitMapView, getMapGymName, layoutHasShapes, refreshMapFrame, renderMapView,
  resetMapZoom } from './karte-ansicht.js';
import { bldRund, refreshBuilderAll, setBuilderTool } from './karte-bau.js';
import { flaechenInhalt } from './zauberstab.js';
import { baRouten } from './bauhilfen.js';
import { closeModal, openModal } from './anmeldung.js';
import { planKomprimieren, updatePlanPreview } from './logbuch-hallen.js';
// ---------- Ende Importe ----------

// Zuschnitt: { p: Kennung des Plans, d: 0|90|180|270, w: Feindrehung in Grad, x, y, b, h: Ausschnitt als Anteil (0–1) des gedrehten Bilds }
export const PZ_GANZ = { d: 0, w: 0, x: 0, y: 0, b: 1, h: 1 };
export const PZ_MIN = 0.05;   // kleinster Ausschnitt je Richtung
export const PZ = { img: null, s: null, fertig: null, zug: null, bilder: new Map() };

// Neuer Plan im Hallenprofil: der alte Zuschnitt passt nicht mehr und wird ignoriert
export function pzKennung(src) {
  let h = 7;
  for (let i = 0; i < src.length; i += 97) h = (h * 31 + src.charCodeAt(i)) | 0;
  return `${src.length}.${h}`;
}

// ---------- Rechnen ----------
export function pzMasse(W, H, s) {
  const a = (s.d + s.w) * Math.PI / 180, c = Math.abs(Math.cos(a)), n = Math.abs(Math.sin(a)), BW = W * c + H * n, BH = W * n + H * c;
  return { a, BW, BH, x: s.x * BW, y: s.y * BH, b: s.b * BW, h: s.h * BH };
}
// Punkt im Originalbild → Punkt im zugeschnittenen Bild und zurück (Pixel)
export function pzHin(W, H, s, [x, y]) {
  const m = pzMasse(W, H, s), c = Math.cos(m.a), n = Math.sin(m.a), u = x - W / 2, v = y - H / 2;
  return [u * c - v * n + m.BW / 2 - m.x, u * n + v * c + m.BH / 2 - m.y];
}
export function pzHer(W, H, s, [x, y]) {
  const m = pzMasse(W, H, s), c = Math.cos(m.a), n = Math.sin(m.a), u = x + m.x - m.BW / 2, v = y + m.y - m.BH / 2;
  return [u * c + v * n + W / 2, -u * n + v * c + H / 2];
}
export function pzZeichnen(img, s, max, c = document.createElement('canvas')) {
  const W = img.naturalWidth, H = img.naturalHeight, m = pzMasse(W, H, s), f = Math.min(1, max / Math.max(m.b, m.h));
  c.width = Math.max(1, Math.round(m.b * f)); c.height = Math.max(1, Math.round(m.h * f));
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);   // durchsichtige Bilder und schräge Ecken: weiß
  g.imageSmoothingQuality = 'high';
  g.scale(c.width / m.b, c.height / m.h);
  g.translate(m.BW / 2 - m.x, m.BH / 2 - m.y);
  g.rotate(m.a);
  g.drawImage(img, -W / 2, -H / 2);
  return c;
}
export function pzLaden(src) {
  return new Promise((ja, nein) => { const i = new Image(); i.onload = () => ja(i); i.onerror = () => nein(new Error('Plan nicht lesbar')); i.src = src; });
}

// Adresse des Plans, wie ihn die Karte zeigt. null = wird gerade gerechnet, danach baut sich die Karte neu auf
export function pzAnzeige(src, layout) {
  const s = layout?.schnitt;
  if (!s || s.p !== pzKennung(src)) return src;
  const key = JSON.stringify(s), da = PZ.bilder.get(key);
  if (da !== undefined) return da;
  PZ.bilder.set(key, null);
  pzLaden(src).then(img => new Promise(ja => pzZeichnen(img, s, 2400).toBlob(ja, 'image/png')))
    .then(b => { if (!b) throw new Error('kein Bild'); PZ.bilder.set(key, URL.createObjectURL(b)); renderMapView(); })
    .catch(e => { PZ.bilder.delete(key); console.warn('Plan zuschneiden:', e); });
  return null;
}

// ---------- Fenster ----------
// Ergebnis: Zuschnitt oder null (abgebrochen)
export function pzFragen(img, start) {
  PZ.fertig?.(null);
  PZ.img = img;
  PZ.s = { ...PZ_GANZ, ...(start || {}) };
  PZ.zug = null;
  openModal('plan-schnitt-modal');
  pzMalen();
  return new Promise(ja => { PZ.fertig = ja; });
}
export function pzSchluss(ergebnis) {
  const ja = PZ.fertig;
  Object.assign(PZ, { fertig: null, img: null, zug: null });
  closeModal('plan-schnitt-modal');
  ja?.(ergebnis);
}
export function closePlanSchnitt() { pzSchluss(null); }
export function pzUebernehmen() { pzSchluss({ ...PZ.s }); }

export function pzMalen() {
  if (!PZ.img) return;
  const fl = document.getElementById('pz-flaeche'), bild = document.getElementById('pz-bild'), W = PZ.img.naturalWidth, H = PZ.img.naturalHeight;
  const m = pzMasse(W, H, PZ.s), rand = 22, k = Math.min((fl.clientWidth - 2 * rand) / m.BW, (fl.clientHeight - 2 * rand) / m.BH);
  if (!(k > 0)) return;
  const w = m.BW * k, h = m.BH * k;
  pzZeichnen(PZ.img, { ...PZ_GANZ, d: PZ.s.d, w: PZ.s.w }, Math.max(w, h) * Math.min(2, window.devicePixelRatio || 1), bild);
  const buehne = document.getElementById('pz-buehne');
  Object.assign(buehne.style, { width: `${w}px`, height: `${h}px`, left: `${(fl.clientWidth - w) / 2}px`, top: `${(fl.clientHeight - h) / 2}px` });
  document.getElementById('pz-gerade').value = PZ.s.w;
  pzRahmen();
}
export function pzRahmen() {
  const { x, y, b, h, w } = PZ.s, r = document.getElementById('pz-rahmen');
  Object.assign(r.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${b * 100}%`, height: `${h * 100}%` });
  document.getElementById('pz-grad').textContent = `${String(w).replace('.', ',')}°`;
  const m = pzMasse(PZ.img.naturalWidth, PZ.img.naturalHeight, PZ.s);
  document.getElementById('pz-tipp').textContent = m.b > m.h * 1.05 ? 'Tipp: Hochkant nutzt den Bildschirm am besten aus.' : 'Zieh den Rahmen an die Außenwände der Halle.';
}

// ↻ dreht im Uhrzeigersinn; der Ausschnitt dreht sich mit
export function pzDrehen(richtung) {
  const s = PZ.s, { x, y, b, h } = s;
  s.d = (s.d + richtung * 90 + 360) % 360;
  Object.assign(s, richtung > 0 ? { x: 1 - y - h, y: x, b: h, h: b } : { x: y, y: 1 - x - b, b: h, h: b });
  pzMalen();
}
export function pzGerade(wert) { PZ.s.w = +wert; pzMalen(); }
export function pzZuruecksetzen() { Object.assign(PZ.s, PZ_GANZ); pzMalen(); }

export function pzGreifen(e) {
  if (PZ.zug || !PZ.img) return;
  const r = document.getElementById('pz-rahmen').getBoundingClientRect(), NAH = 30;
  const nah = (v, kante) => Math.abs(v - kante) <= NAH;
  if (e.clientX < r.left - NAH || e.clientX > r.right + NAH || e.clientY < r.top - NAH || e.clientY > r.bottom + NAH) return;
  // Greifbereich je Ecke/Kante; bei schmalem Rahmen gewinnt die nähere Kante
  const li = nah(e.clientX, r.left) && Math.abs(e.clientX - r.left) <= Math.abs(e.clientX - r.right), re = !li && nah(e.clientX, r.right);
  const ob = nah(e.clientY, r.top) && Math.abs(e.clientY - r.top) <= Math.abs(e.clientY - r.bottom), un = !ob && nah(e.clientY, r.bottom);
  PZ.zug = { id: e.pointerId, x: e.clientX, y: e.clientY, s: { ...PZ.s }, li, re, ob, un };
  e.preventDefault();
  document.getElementById('pz-flaeche').setPointerCapture(e.pointerId);
}
export function pzZiehen(e) {
  const z = PZ.zug;
  if (!z || z.id !== e.pointerId) return;
  const R = document.getElementById('pz-buehne').getBoundingClientRect(), dx = (e.clientX - z.x) / R.width, dy = (e.clientY - z.y) / R.height, a = z.s, s = PZ.s;
  const klemm = (v, u, o) => Math.min(o, Math.max(u, v));
  if (!z.li && !z.re && !z.ob && !z.un) { s.x = klemm(a.x + dx, 0, 1 - a.b); s.y = klemm(a.y + dy, 0, 1 - a.h); pzRahmen(); return; }
  if (z.li) { s.x = klemm(a.x + dx, 0, a.x + a.b - PZ_MIN); s.b = a.x + a.b - s.x; }
  if (z.re) s.b = klemm(a.b + dx, PZ_MIN, 1 - a.x);
  if (z.ob) { s.y = klemm(a.y + dy, 0, a.y + a.h - PZ_MIN); s.h = a.y + a.h - s.y; }
  if (z.un) s.h = klemm(a.h + dy, PZ_MIN, 1 - a.y);
  pzRahmen();
}
export function pzLoslassen(e) { if (PZ.zug?.id === e.pointerId) PZ.zug = null; }
window.addEventListener('resize', () => { if (PZ.img) pzMalen(); });

// ---------- Baumodus ----------
// Vieleck auf das Rechteck 0–100 zuschneiden (Sutherland–Hodgman); Formen ganz im Bild bleiben unverändert
export function pzAufKarte(punkte) {
  let p = punkte;
  if (p.some(q => q[0] < -0.01 || q[0] > 100.01 || q[1] < -0.01 || q[1] > 100.01)) {
    for (const [i, grenze, zeichen] of [[0, 0, 1], [0, 100, -1], [1, 0, 1], [1, 100, -1]]) {
      const drin = q => (q[i] - grenze) * zeichen >= 0, neu = [];
      p.forEach((q, n) => {
        const v = p[(n + p.length - 1) % p.length];
        if (drin(q) !== drin(v)) { const t = (grenze - v[i]) / (q[i] - v[i]); neu.push([v[0] + (q[0] - v[0]) * t, v[1] + (q[1] - v[1]) * t]); }
        if (drin(q)) neu.push(q);
      });
      p = neu;
    }
  }
  return p.map(q => { const c = clampPt({ x: q[0], y: q[1] }); return [bldRund(c.x), bldRund(c.y)]; });
}

export async function pzBaumodus() {
  const gym = getMapGymName(), src = activeLevelPlan(gym), layout = builderLayout;
  if (!src) return;
  if (baRouten().length) { alert('Auf dieser Karte hängen schon Routen, sie würden beim Zuschneiden oder Drehen verrutschen. Leere Ränder kannst du im Menü unter „Ausschnitt“ wegnehmen.'); return; }
  let img;
  try { img = await pzLaden(src); } catch (e) { alert('Der Hallenplan konnte nicht geladen werden.'); return; }
  if (!builderActive || builderLayout !== layout) return;
  setBuilderTool(builderTool);   // offene Vorschläge übernehmen, Menü zu
  const p = pzKennung(src), alt = layout.schnitt?.p === p ? layout.schnitt : PZ_GANZ, neu = await pzFragen(img, alt);
  if (!neu || !builderActive || builderLayout !== layout) return;
  const W = img.naturalWidth, H = img.naturalHeight, a = pzMasse(W, H, alt), n = pzMasse(W, H, neu);
  if (['d', 'w', 'x', 'y', 'b', 'h'].every(k => Math.abs(neu[k] - alt[k]) < 1e-4)) return;
  // Schon gezeichnete Formen wandern mit: Karte (Plan darin eingepasst) → altes Bild → Original → neues Bild
  const A = layout.aspect || a.b / a.h, f = Math.min(A / a.b, 1 / a.h), rx = (A - a.b * f) / 2, ry = (1 - a.h * f) / 2;
  const um = q => { const [x, y] = pzHin(W, H, neu, pzHer(W, H, alt, [(q[0] / 100 * A - rx) / f, (q[1] / 100 - ry) / f])); return [x / n.b * 100, y / n.h * 100]; };
  const formen = liste => liste.map(x => ({ ...x, points: pzAufKarte(x.points.map(um)) })).filter(x => x.points.length >= 3 && Math.abs(flaechenInhalt(x.points)) > 0.01);
  const mats = formen(layout.mats), sectors = formen(layout.sectors), weg = layout.mats.length + layout.sectors.length - mats.length - sectors.length;
  if (weg && !await uiConfirm(weg === 1 ? 'Eine gezeichnete Fläche liegt außerhalb des neuen Ausschnitts und wird entfernt. Trotzdem zuschneiden?' : `${weg} gezeichnete Flächen liegen außerhalb des neuen Ausschnitts und werden entfernt. Trotzdem zuschneiden?`)) return;
  if (!builderActive || builderLayout !== layout) return;
  Object.assign(layout, { mats, sectors, aspect: n.b / n.h });
  if (JSON.stringify(neu) === JSON.stringify(PZ_GANZ)) delete layout.schnitt; else layout.schnitt = { p, ...neu };
  delete layout.viewport;   // Fenster der Karte passt nicht mehr zum neuen Seitenverhältnis
  assignBuilderSel(null);
  assignBuilderSelVertex(null);
  if (!builderShowPlan) assignBuilderShowPlan(true);
  pzKarteNeu();
}
// Karte nach geändertem Zuschnitt (auch durch „Rückgängig“) neu einpassen
export function pzKarteNeu() {
  resetMapZoom();
  refreshMapFrame();
  renderMapView();
  fitMapView();
  refreshBuilderAll();
}

// ---------- Hallenprofil ----------
// Schon gebaute Hallen schneiden im Baumodus zu: nur dort wandern die gezeichneten Formen mit
export async function pzProfil() {
  if (!currentUploadedPlan) return;
  const gym = document.getElementById('cs-edit-old-name').value, L = gym && mapLayouts[gym];
  if (gym && scales[gym]?.planUrl === currentUploadedPlan && (L?.schnitt || layoutHasShapes(L) || mapRoutes.some(r => r.gymName === gym && routeLevel(r) === BASE_LEVEL))) {
    alert('Zu diesem Plan gibt es schon eine Hallenkarte. Zuschneiden kannst du ihn deshalb im Baumodus: Menü › „Plan zuschneiden und drehen“.');
    return;
  }
  try {
    const img = await pzLaden(currentUploadedPlan), s = await pzFragen(img);
    if (!s) return;
    if (JSON.stringify(s) !== JSON.stringify(PZ_GANZ)) assignCurrentUploadedPlan(planKomprimieren(img, s));
    updatePlanPreview();
  } catch (e) { alert('Der Hallenplan konnte nicht geladen werden.'); }
}
