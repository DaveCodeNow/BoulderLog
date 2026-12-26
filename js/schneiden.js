/* Boulderlytics – Schneiden im Baumodus: eine Linie quer über eine Form trennt sie in verbundene Einzelformen.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './zauberstab.js'; // Ladereihenfolge: dieses Modul läuft direkt nach zauberstab.js
import { builderLayout, builderSnap, builderTool, mapGesture, mapStageSize, mapView, mapWin } from './kern.js';
import { clampPt, clientToMap } from './karte-ansicht.js';
import { bldRund, bldStrich, newSectorId, refreshBuilderAll, scheduleBuilderRender } from './karte-bau.js';
import { lupeZeigen } from './lupe.js';
import { flaechenInhalt } from './zauberstab.js';
import { vibrateShort } from './routen.js';
import { statTok } from './statistik-basis.js';
// ---------- Ende Importe ----------

// Bedienung: Linie mit dem Finger ziehen oder Anfang und Ende antippen. Alle Punkte in Karten-Prozent.
// Geschnitten werden Sektoren; Matten nur, wenn die Linie keinen Sektor trennt (Wände stehen meist auf einer Matte).
export const SN = { a: null, b: null, stapel: [] };

export function snEnde() { SN.a = SN.b = null; SN.stapel = []; }
export function snPunkt(cx, cy) { const p = clampPt(clientToMap(cx, cy)); return [p.x, p.y]; }

export function snBewegen(cx, cy) {
  const g = mapGesture && mapGesture.type === 'draw' ? mapGesture : null;
  const a = SN.a || (g && g.moved ? snPunkt(g.startX, g.startY) : null), b = snPunkt(cx, cy);
  if (g && g.finger && (g.moved || g.gehalten)) lupeZeigen(cx, cy, { x: b[0], y: b[1] }, a ? [a, b] : null, false);
  SN.b = a ? [a, b] : null;
  scheduleBuilderRender();
}
export function snAbbrechen(ganz) {
  SN.b = null;
  if (ganz) SN.a = null;
  refreshBuilderAll();
}

export function snLoslassen(g, cx, cy) {
  const p = snPunkt(cx, cy);
  SN.b = null;
  if (!SN.a && !g.moved) { SN.a = p; refreshBuilderAll(); return; }   // angetippt: Anfang gesetzt, der nächste Tipp ist das Ende
  const a = SN.a || snPunkt(g.startX, g.startY);
  SN.a = null;
  snSchneiden(a, p);
}

export function snSchneiden(a, b) {
  const plan = snPlan(a, b);
  if (plan.length) {
    SN.stapel.push(JSON.stringify([builderLayout.mats, builderLayout.sectors]));
    if (SN.stapel.length > 20) SN.stapel.shift();
    plan.forEach(({ liste, form, teile }) => {
      // Der größte Teil behält Namen und Kennung, die anderen sind neue Formen mit gleicher Farbe, Art und Neigung
      const neu = teile.map(points => ({ ...form, points })).sort((x, y) => Math.abs(flaechenInhalt(y.points)) - Math.abs(flaechenInhalt(x.points)));
      neu.slice(1).forEach(t => { t.id = newSectorId(); if ('name' in t) t.name = ''; });
      liste.splice(liste.indexOf(form), 1, ...neu);
    });
    vibrateShort();
  }
  refreshBuilderAll();
}
export function snZurueck() {
  if (!SN.stapel.length) return;
  [builderLayout.mats, builderLayout.sectors] = JSON.parse(SN.stapel.pop());
  refreshBuilderAll();
}

// Was die Linie trennen würde: [{ liste, form, teile, enden }] – Vorschau und Schnitt rechnen gleich
export function snPlan(a, b) {
  const W = mapStageSize.w, H = mapStageSize.h, px = p => [p[0] * W / 100, p[1] * H / 100];
  const proPixel = 1 / (mapView.k * mapWin.s), A = px(a), B = px(b);
  if (Math.hypot(A[0] - B[0], A[1] - B[1]) < 8 * proPixel) return [];
  for (const liste of [builderLayout.sectors, builderLayout.mats]) {
    const out = [];
    liste.forEach(form => {
      const r = snTeilen(form.points.map(px), A, B, builderSnap ? 10 * proPixel : 0);
      if (!r) return;
      const zurueck = q => q.i != null ? [...form.points[q.i]] : [bldRund(q.p[0] / W * 100), bldRund(q.p[1] / H * 100)];
      out.push({ liste, form, teile: r.teile.map(t => t.map(zurueck)), enden: r.enden.map(e => e.map(zurueck)) });
    });
    if (out.length) return out;
  }
  return [];
}

// Vieleck (Pixel) an der Strecke a–b teilen. Schnittpunkte nahe an einer Ecke nehmen die Ecke. null = wird nicht getrennt
export function snTeilen(pts, a, b, fang) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = pts.length;
  const seite = pts.map(p => d[0] * (p[1] - a[1]) - d[1] * (p[0] - a[0])), entlang = pts.map(p => d[0] * (p[0] - a[0]) + d[1] * (p[1] - a[1]));
  const knoten = pts.map((p, i) => ({ p, i }));
  let ring = [], treffer = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    ring.push(knoten[i]);
    if ((seite[i] >= 0) === (seite[j] >= 0)) continue;
    const f = seite[i] / (seite[i] - seite[j]), t = entlang[i] + f * (entlang[j] - entlang[i]), p = [pts[i][0] + f * (pts[j][0] - pts[i][0]), pts[i][1] + f * (pts[j][1] - pts[i][1])];
    const di = Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), dj = Math.hypot(p[0] - pts[j][0], p[1] - pts[j][1]);
    let k = { p };
    if (Math.min(di, dj) <= Math.max(fang, 1e-6)) k = di <= dj ? knoten[i] : knoten[j]; else ring.push(k);
    treffer.push({ t, k });
  }
  treffer.sort((x, y) => x.t - y.t);
  let ringe = [ring]; const enden = [];
  for (let i = 0; i + 1 < treffer.length; i += 2) {   // je zwei Treffer liegt die Linie innerhalb der Form
    const u = treffer[i], v = treffer[i + 1], drin = Math.min(v.t, L) - Math.max(u.t, 0);
    // Ganz durchzogen – oder die Linie liegt größtenteils in der Form (zu kurz gezogen: bis zum Rand verlängern).
    // Ragt sie nur ein Stück in eine Nachbarform hinein, bleibt die unberührt.
    const ganz = u.t >= -1e-6 && v.t <= L + 1e-6;
    if (!ganz && !(drin > 0 && (drin >= L * 0.5 || drin >= (v.t - u.t) * 0.6))) continue;
    const r = ringe.find(x => x.includes(u.k) && x.includes(v.k));
    if (!r || u.k === v.k) continue;
    let i1 = r.indexOf(u.k), i2 = r.indexOf(v.k); if (i1 > i2) [i1, i2] = [i2, i1];
    const t1 = r.slice(i1, i2 + 1), t2 = [...r.slice(i2), ...r.slice(0, i1 + 1)];
    const min = Math.abs(flaechenInhalt(pts)) * 0.002;
    if (t1.length < 3 || t2.length < 3 || [t1, t2].some(t => Math.abs(flaechenInhalt(t.map(q => q.p))) < min)) continue;
    ringe = ringe.filter(x => x !== r).concat([t1, t2]);
    enden.push([u.k, v.k]);
  }
  if (!enden.length) return null;
  // Schnittpunkte, die am Ende keine Trennung ergeben haben, nicht als überflüssige Ecken behalten
  const echt = new Set(enden.flat());
  return { teile: ringe.map(r => r.filter(q => q.i != null || echt.has(q))), enden };
}

// Vorschau: gestrichelte Linie, Punkte an den Schnittstellen
export function snOverlay(punkt) {
  if (builderTool !== 'cut') return { s: '', h: '' };
  const linie = (p, art) => `<polyline points="${p.map(q => q.join()).join(' ')}" fill="none" stroke-linecap="round" vector-effect="non-scaling-stroke" ${art}/>`;
  let s = '', h = '';
  const d = bldStrich();
  if (SN.b) {
    s = linie(SN.b, `stroke="#38bdf8" stroke-width="${2 * d}" stroke-dasharray="${6 * d} ${4 * d}"`);
    snPlan(...SN.b).forEach(x => x.enden.forEach(e => {
      s += linie(e, `stroke="#fff" stroke-width="${5 * d}"`) + linie(e, `stroke="${statTok('--ac-500')}" stroke-width="${3 * d}"`);
      e.forEach(q => { h += punkt(q[0], q[1], { size: 12, hit: 24, bg: '#fff', border: '3px solid ' + statTok('--ac-500'), events: 'none' }); });
    }));
  }
  if (SN.a) h += punkt(SN.a[0], SN.a[1], { size: 12, hit: 24, bg: '#38bdf8', border: '2px solid #fff', events: 'none' });
  return { s, h };
}
export function snKarteHtml() {
  const knopf = (fn, text) => `<button type="button" data-on-click="${fn}" class="flex-1 bg-slate-700 text-slate-200 px-2 py-1.5 rounded-lg text-[11px] font-semibold">${text}</button>`;
  return `<p class="text-[11px] text-slate-300">${SN.a ? 'Tippe jetzt auf das Ende der Schnittlinie.' : 'Ziehe eine Linie quer über die Wand oder tippe Anfang und Ende an.'}</p>
    ${SN.a ? `<div class="flex">${knopf('snAbbrechen(true)', '✕ Anfang verwerfen')}</div>` : SN.stapel.length ? `<div class="flex">${knopf('snZurueck()', '↶ Schnitt zurücknehmen')}</div>` : ''}`;
}
