/* Boulderlytics – Baumodus: Rückgängig/Wiederholen über alle Schritte und Vorschlag für Punkte und Wandnamen.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './schneiden.js'; // Ladereihenfolge: dieses Modul läuft direkt nach schneiden.js
import { polygonBBox, polygonCentroid } from './helfer.js';
import { BASE_LEVEL, assignBuilderDraft, assignBuilderLayout, assignBuilderRoot, assignBuilderSel,
  assignBuilderSelVertex, assignBuilderTool, builderActive, builderDraft, builderLayout, builderLevelId,
  builderOriginal, builderRoot, currentAuthUser, gymLevels, mapGesture, mapLayouts, mapRoutes, mapStageSize, mapView,
  routeLevel, scales } from './kern.js';
import { setMapLevel } from './navigation.js';
import { applyMapTransform, applyPinSizeVar, getMapGymName, getVisibleArea, mapPinApparent, mapPinsDetailed,
  refreshMapFrame } from './karte-ansicht.js';
import { builderLevelLayout, builderSelectedPolygon, builderSnapshot, refreshBuilderAll } from './karte-bau.js';
import { ZS } from './zauberstab.js';
import { bnNachVerlauf } from './benennen.js';
import { BM, closeBuilderPanel, renderBuilderContext } from './baumenue.js';
// ---------- Ende Importe ----------

// ---------- Rückgängig / Wiederholen ----------
// Kein Schritt meldet sich selbst an: nach jeder Änderung baut sich die Arbeitskarte neu auf (renderBuilderContext), dort vergleicht
// bvMerken den Stand mit dem letzten. Zum Stand gehört auch der Entwurf – so liegt eine geschlossene Form nach „Rückgängig“ wieder
// mit allen Punkten offen da. Regler, die nur live zeichnen, rufen bvMerken beim Loslassen auf (data-on-change).
export const BV = { zurueck: [], vor: [], jetzt: null, ruht: false };
export const BV_MAX = 80;

export function bvStand() {
  const d = builderDraft;
  return { form: builderSnapshot(), level: builderLevelId,
    entwurf: d && d.points.length ? JSON.stringify({ kind: d.kind, points: d.points, wand: !!d.wand, tipps: d.wand ? ZS.tipps : [] }) : '' };
}
export function bvStart() { Object.assign(BV, { zurueck: [], vor: [], ruht: false, jetzt: bvStand() }); bvKnoepfe(); }
export function bvEnde() { Object.assign(BV, { zurueck: [], vor: [], ruht: false, jetzt: null }); }

export function bvMerken() {
  if (!builderActive || !BV.jetzt || BV.ruht) return;
  const neu = bvStand(), alt = BV.jetzt;
  if (neu.form === alt.form && neu.entwurf === alt.entwurf) { alt.level = neu.level; return; }
  // Regler des Zauberstabs rechnen dieselbe Fläche mehrfach neu: zählt als ein Schritt
  const a = alt.entwurf && JSON.parse(alt.entwurf), b = neu.entwurf && JSON.parse(neu.entwurf);
  const nurRegler = a && b && a.wand && b.wand && neu.form === alt.form && a.tipps.length === b.tipps.length
    && a.tipps.every((t, i) => t.x === b.tipps[i].x && t.y === b.tipps[i].y);
  if (!nurRegler) { BV.zurueck.push(alt); if (BV.zurueck.length > BV_MAX) BV.zurueck.shift(); }
  BV.vor = [];
  BV.jetzt = neu;
  bsSichern(neu);
  bvKnoepfe();
}

export function bvHerstellen(stand) {
  BV.ruht = true;
  assignBuilderDraft(null);
  if (stand.level !== builderLevelId) setMapLevel(stand.level);
  const vorher = builderLayout, fenster = JSON.stringify(vorher.viewport || null);
  assignBuilderRoot(JSON.parse(stand.form));
  const ebene = builderLevelLayout(builderLevelId);
  if (!ebene.aspect) ebene.aspect = vorher.aspect;   // leere Ebenen stehen nicht im Stand
  assignBuilderLayout(ebene);
  const e = stand.entwurf ? JSON.parse(stand.entwurf) : null;
  Object.assign(ZS, { tipps: e?.wand ? e.tipps : [], dazu: false, laeuft: null, wartet: [] });
  ZS.job++;   // Ergebnis einer noch laufenden Rechnung verfällt
  clearTimeout(ZS.timer);
  if (e) {
    assignBuilderTool(e.wand ? 'wand' : e.kind);
    if (e.wand) ZS.art = e.kind;
    assignBuilderDraft({ kind: e.kind, points: e.points, preview: null, ...(e.wand ? { wand: true } : {}) });
  }
  if (e || !builderSelectedPolygon()) assignBuilderSel(null);
  assignBuilderSelVertex(null);
  if (fenster !== JSON.stringify(builderLayout.viewport || null)) refreshMapFrame();
  applyPinSizeVar(mapPinsDetailed());
  applyMapTransform();
  closeBuilderPanel();
  refreshBuilderAll();
  BV.jetzt = stand;
  bnNachVerlauf(vorher);
  BV.ruht = false;
  bsSichern(stand);
  bvKnoepfe();
}
export function bvZurueck() {
  if (!builderActive || mapGesture) return;
  if (ZS.laeuft) { bvHerstellen(BV.jetzt); return; }   // Zauberstab rechnet noch: nur diesen Tipp verwerfen
  if (!BV.zurueck.length) return;
  BV.vor.push(BV.jetzt);
  bvHerstellen(BV.zurueck.pop());
}
export function bvVor() {
  if (!builderActive || mapGesture || !BV.vor.length) return;
  BV.zurueck.push(BV.jetzt);
  bvHerstellen(BV.vor.pop());
}
export function bvKnoepfe() {
  const z = document.getElementById('bau-rueckgaengig'), v = document.getElementById('bau-wiederholen');
  if (z) z.disabled = !BV.zurueck.length;
  if (v) v.classList.toggle('hidden', !BV.vor.length);
}

// ---------- Punkte und Wandnamen passend zur Halle ----------
// Start für neue Hallen: Werte der Stammhalle der Nutzer*in, in der Simulation auf neun Plänen bestätigt (26.12.2026,
// intern/tools/bau-ansicht). Vorher 160 % und Namen immer: große Punkte lagen übereinander, Namen verdeckten die Wände.
export const BAU_ANSICHT = { pinZoom: 3, labelZoom: 2 };

export function baVorschlag() {
  const L = builderLayout, gym = getMapGymName(), W = mapStageSize.w * mapView.k, H = mapStageSize.h * mapView.k;
  const out = { ...BAU_ANSICHT, pinSizeSmall: null, pinSizeLarge: null };
  if (!L || !W || !H) return out;
  const mitte = a => [...a].sort((x, y) => x - y)[a.length >> 1];
  // Große Punkte: ab dem Zoom, bei dem höchstens die Hälfte der Zahlen vom Nachbarn angeschnitten ist (2 bis 4)
  const punkte = mapRoutes.filter(r => r.gymName === gym && !r.archived && routeLevel(r) === builderLevelId && Number.isFinite(+r.posX) && Number.isFinite(+r.posY))
    .map(r => [r.posX / 100 * W, r.posY / 100 * H]);
  if (punkte.length >= 15) {
    const nah = punkte.map((a, i) => punkte.reduce((d, b, j) => i === j ? d : Math.min(d, Math.hypot(a[0] - b[0], a[1] - b[1])), 1e9));
    let s = 2;
    while (s < 3.95 && nah.filter(d => d * s < 0.6 * 28 * mapPinApparent(s)).length > nah.length / 2) s += 0.1;
    out.pinZoom = s;
    const klein = Math.round(Math.min(1.6, Math.max(1, mitte(nah) * 0.16)) * 10) / 10;   // kleine Punkte so groß, dass Nachbarn getrennt bleiben
    out.pinSizeSmall = klein > 1 ? klein : null;
  }
  // Ein Tipp auf eine Wand soll bei den meisten Wänden schon die Zahlen zeigen (Zoom wie focusMapSector)
  if (L.sectors.length) {
    const V = getVisibleArea();
    const tipp = mitte(L.sectors.map(f => { const b = polygonBBox(f.points); return Math.min(V.w * 0.85 / Math.max(24, (b.maxX - b.minX) / 100 * W), V.h * 0.85 / Math.max(24, (b.maxY - b.minY) / 100 * H)); }));
    out.pinZoom = Math.min(out.pinZoom, Math.max(1.6, tipp));
  }
  out.pinZoom = Math.round(out.pinZoom * 10) / 10;
  // Namen: ab dem Zoom, bei dem sie sich kaum noch berühren; immer nur bei wenigen, die nichts verdecken
  const g = document.createElement('canvas').getContext('2d');
  g.font = `600 ${builderRoot.labelSize === 'large' ? 20 : 14}px ${getComputedStyle(document.body).fontFamily}`;
  const N = L.sectors.filter(f => f.name).map(f => { const m = polygonCentroid(f.points); return { x: m.x / 100 * W, y: m.y / 100 * H, w: g.measureText(f.name).width * 1.03 + 26, h: builderRoot.labelSize === 'large' ? 35 : 28 }; });
  if (N.length) {
    const eng = s => N.filter((a, i) => N.some((b, j) => i !== j && Math.abs(a.x - b.x) * s < (a.w + b.w) / 2 && Math.abs(a.y - b.y) * s < a.h)).length / N.length;
    if (!eng(1) && N.reduce((x, n) => x + n.w * n.h, 0) < 0.06 * W * H) out.labelZoom = null;
    else {
      let s = 1.5;
      while (s < 4 && eng(s) > 0.15) s += 0.1;
      if (s < 4) out.labelZoom = Math.round(s * 10) / 10;   // sonst liegen Wände zu dicht: Startwert behalten
    }
  }
  if (out.labelZoom) out.labelZoom = Math.min(out.labelZoom, out.pinZoom);
  return out;
}
export function baAnwenden() {
  if (!builderRoot) return;
  Object.assign(builderRoot, baVorschlag());
  applyPinSizeVar(mapPinsDetailed());
  applyMapTransform();
  renderBuilderContext();
}
export function baFein() { BM.fein = !BM.fein; renderBuilderContext(); }

// ---------- Automatische Sicherung ----------
// Jeder Schritt landet sofort auf dem Gerät (je Konto und Halle). Schließt die App mitten im Bauen, bietet der Baumodus beim
// nächsten Öffnen „Weiterbauen“ an. „Fertig“ und „Abbrechen“ räumen die Sicherung weg. Bewusst nur lokal: ein halbfertiger
// Stand soll in Community-Hallen niemandem erscheinen.
export function bsSchluessel(gym = getMapGymName()) { return `boulder_bau_sicherung:${currentAuthUser?.id || 'gast'}:${scales[gym]?.db_id || gym}`; }
export function bsSichern(stand) {
  try {
    if (stand.form === builderOriginal && !stand.entwurf) { bsLoeschen(); return; }
    localStorage.setItem(bsSchluessel(), JSON.stringify({ ...stand, zeit: Date.now(), basis: mapLayouts[getMapGymName()]?.updatedAt || null }));
  } catch (e) { console.warn('Baumodus: Sicherung nicht möglich:', e); }
}
export function bsLoeschen() { try { localStorage.removeItem(bsSchluessel()); } catch (e) { /* egal */ } }
export function bsLaden() {
  try {
    const r = JSON.parse(localStorage.getItem(bsSchluessel()) || 'null');
    return r && JSON.parse(r.form).sectors ? r : null;
  } catch (e) { return null; }
}
export async function bsAnbieten() {
  const r = bsLaden(), gym = getMapGymName();
  if (!r) return;
  const anders = r.basis !== (mapLayouts[gym]?.updatedAt || null);
  const ja = await uiConfirm('Du warst hier noch nicht fertig. Möchtest du an deinem letzten Stand weiterbauen?'
    + (anders ? '\n\nDie Hallenkarte wurde seitdem geändert. Mit „Weiterbauen“ und „Fertig“ ersetzt du diese Änderungen.' : ''), { ok: 'Weiterbauen', cancel: 'Verwerfen', sticky: true });
  if (!builderActive || getMapGymName() !== gym) return;
  if (!ja) { bsLoeschen(); return; }
  const stand = { form: r.form, level: r.level, entwurf: r.entwurf };
  if (!gymLevels(gym).some(l => l.id === stand.level)) Object.assign(stand, { level: BASE_LEVEL, entwurf: '' });
  BV.zurueck.push(BV.jetzt);
  bvHerstellen(stand);
}
