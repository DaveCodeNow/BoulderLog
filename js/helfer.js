/* Boulderlytics – Reine Hilfsfunktionen, die schon beim Laden gebraucht werden (Geometrie, Tags, Wandneigung) – deshalb zuerst geladen.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './supabase-start.js'; // Ladereihenfolge: dieses Modul läuft direkt nach supabase-start.js
import { BASE_LEVEL, MAP_WIN_MAX, MAP_WIN_MIN, assignMapFocusedSectorId, gymAllSectors, levelLayoutOf,
  mapFocusedSectorId, mapLayouts, mapRoutes, mapStageSize, mapView, mapWin, routeExtras,
  routeLevel } from './kern.js';
import { MAP_OBEN, animateWin, getVisibleArea, getWinBase, mapDreh, mapEl, mapOrt, resetMapZoom,
  round1 } from './karte-ansicht.js';
// ---------- Ende Importe ----------

// ---------- Geometrie ----------
export function pointInPolygon(pt, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if (((yi > pt.y) !== (yj > pt.y)) && (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

export function polygonBBox(pts) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

export function polygonCentroid(pts) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    a += f; cx += (pts[j][0] + pts[i][0]) * f; cy += (pts[j][1] + pts[i][1]) * f;
  }
  if (Math.abs(a) < 1e-6) { const b = polygonBBox(pts); return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }; }
  a *= 3;
  return { x: cx / a, y: cy / a };
}

// Nächster Punkt auf einer Strecke – Abstand in Bühnen-Pixeln (Prozent sind in x/y unterschiedlich lang)
export function closestOnSegment(pt, a, b) {
  const { w, h } = mapStageSize, [Sw, Sh] = mapDreh ? [h, w] : [w, h];   // Seiten der Halle wie gezeichnet
  const P = [pt.x * Sw / 100, pt.y * Sh / 100], A = [a[0] * Sw / 100, a[1] * Sh / 100], B = [b[0] * Sw / 100, b[1] * Sh / 100];
  const abx = B[0] - A[0], aby = B[1] - A[1];
  const len2 = abx * abx + aby * aby;
  let t = len2 ? ((P[0] - A[0]) * abx + (P[1] - A[1]) * aby) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const q = [A[0] + abx * t, A[1] + aby * t];
  return { x: q[0] / Sw * 100, y: q[1] / Sh * 100, d: Math.hypot(P[0] - q[0], P[1] - q[1]), t };
}

export function nearestEdgeOfPolygon(pts, pt) {
  let best = null;
  for (let i = 0; i < pts.length; i++) {
    const q = closestOnSegment(pt, pts[i], pts[(i + 1) % pts.length]);
    if (!best || q.d < best.d) best = { ...q, i };
  }
  return best;
}

export function hitSector(pos, layout) {
  if (!layout || !layout.sectors) return null;
  for (let i = layout.sectors.length - 1; i >= 0; i--) {
    if (pointInPolygon(pos, layout.sectors[i].points)) return layout.sectors[i];
  }
  return null;
}

// Beim Setzen einer Route: automatisch an die nächste Wand (Sektorkante) einrasten
export function snapRoutePosition(pos, layout) {
  if (!layout || !layout.sectors || layout.sectors.length === 0) return { x: pos.x, y: pos.y, sector: null };
  const hit = hitSector(pos, layout);
  const candidates = hit ? [hit] : layout.sectors;
  let best = null;
  candidates.forEach(sec => {
    const q = nearestEdgeOfPolygon(sec.points, pos);
    if (q && (!best || q.d < best.d)) best = { ...q, sec };
  });
  if (!best) return { x: pos.x, y: pos.y, sector: hit };
  if (!hit && best.d * mapView.k * mapWin.s > 70) return { x: pos.x, y: pos.y, sector: null }; // weit weg von jeder Wand
  return { x: round1(best.x), y: round1(best.y), sector: best.sec };
}

// Tipp auf einen Sektor: das ganze Kartenfenster wird so vergrößert und verschoben, dass der Sektor den sichtbaren Bereich füllt
export function focusMapSector(sec) {
  if (mapFocusedSectorId === sec.id) { resetMapZoom(); return; }
  const bb = polygonBBox(sec.points.map(q => mapOrt(q[0], q[1])));
  const c = mapEl('map-container');
  const A = getVisibleArea();
  const { w: Sw, h: Sh } = mapStageSize;
  const bw = Math.max((bb.maxX - bb.minX) / 100 * Sw * mapView.k, 24);
  const bh = Math.max((bb.maxY - bb.minY) / 100 * Sh * mapView.k, 24);
  const lcx = mapView.x + (bb.minX + bb.maxX) / 2 / 100 * Sw * mapView.k + c.clientLeft;
  const lcy = mapView.y + (bb.minY + bb.maxY) / 2 / 100 * Sh * mapView.k + c.clientTop;
  const s2 = Math.min(Math.max(Math.min(A.w * 0.85 / bw, (A.h - MAP_OBEN) * 0.88 / bh), MAP_WIN_MIN), MAP_WIN_MAX);
  const base = getWinBase();
  animateWin(s2, A.w / 2 - base.x - s2 * lcx, (A.h + MAP_OBEN) / 2 - base.y - s2 * lcy);   // Mitte unter der oberen Leiste
  assignMapFocusedSectorId(sec.id);
}

export function textColorForFill(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return '#27272a';
  const n = parseInt(m[1], 16);
  const lum = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return lum > 0.6 ? '#27272a' : '#f4f4f5';
}

// Arrays, JSON-Strings, Postgres-Arrays "{a,b}" und "a, b" werden einheitlich zu einem Array
export function tagArr(v) {
  if (Array.isArray(v)) return v.filter(Boolean);
  if (typeof v !== 'string' || !v.trim()) return [];
  const s = v.trim();
  if (s[0] === '[') { try { const p = JSON.parse(s); if (Array.isArray(p)) return p.filter(Boolean); } catch (e) { /* weiter */ } }
  if (s[0] === '{' && s.endsWith('}')) return s.slice(1, -1).split(',').map(x => x.replace(/^"|"$/g, '').trim()).filter(Boolean);
  return s.split(',').map(x => x.trim()).filter(Boolean);
}

// ---------- Wandneigung je Sektor (im Baumodus vergeben) ----------
// Sektor einer Route: per Name, sonst über die Lage auf der Karte
export function findRouteSector(gymName, sectorName, x, y, levelId) {
  if (!mapLayouts[gymName]) return null;
  if (sectorName) { const byName = gymAllSectors(gymName).find(e => e.sec.name === sectorName); if (byName) return byName.sec; }   // Namen sind über alle Ebenen eindeutig
  const layout = levelLayoutOf(mapLayouts[gymName], levelId || BASE_LEVEL);
  if (!layout || !layout.sectors || !layout.sectors.length) return null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const hit = hitSector({ x, y }, layout);
  if (hit) return hit;
  return mapStageSize.w > 0 ? snapRoutePosition({ x, y }, layout).sector : null;
}
export function sectorInclineOf(gymName, sectorName, x, y, levelId) {
  const sec = findRouteSector(gymName, sectorName, Number(x), Number(y), levelId);
  return (sec && sec.incline) || '';
}
// Routen ohne eigene Neigung übernehmen die Neigung ihres Sektors (r.inclineAuto markiert die Übernahme).
// Eine bewusst gewählte Neigung (routeExtras.inclineManual) wird nie überschrieben.
export function applySectorInclines() {
  try {
    mapRoutes.forEach(r => {
      if (routeExtras[String(r.id)]?.inclineManual) return;
      if (r.incline && !r.inclineAuto) return;
      const inc = sectorInclineOf(r.gymName, r.sectorName, r.posX, r.posY, routeLevel(r));
      if (inc) { r.incline = inc; r.inclineAuto = true; }
      else if (r.inclineAuto) { r.incline = null; r.inclineAuto = false; }
    });
  } catch (e) { /* Karte/Layouts noch nicht initialisiert */ }
}

