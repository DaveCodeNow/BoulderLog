/* Boulderlytics – Baumodus: Mattenbereiche & Wandsektoren zeichnen und bearbeiten.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './karte-canvas.js'; // Ladereihenfolge: dieses Modul läuft direkt nach karte-canvas.js
import { supabaseClient } from './supabase-start.js';
import { applySectorInclines, closestOnSegment, nearestEdgeOfPolygon, pointInPolygon } from './helfer.js';
import { BASE_LEVEL, CH, DEFAULT_CLIMB_MAT_FILL, DEFAULT_MAT_FILL, DEFAULT_SECTOR_FILL, LEGACY_CLIMB_MAT_FILL,
  activeLevelPlan, activeMapLevel, assignBuilderActive, assignBuilderDraft, assignBuilderLayout, assignBuilderLevelId,
  assignBuilderMatType, assignBuilderOriginal, assignBuilderPanelOpen, assignBuilderRenderQueued, assignBuilderRoot,
  assignBuilderSel, assignBuilderSelVertex, assignBuilderShowPlan, assignBuilderSnap, assignBuilderTool,
  assignMapEditMode, assignMapGesture, assignMapGestureMoved, assignMapLastDetailed, builderActive, builderDraft,
  builderLayout, builderLevelId, builderMatType, builderOriginal, builderRenderQueued, builderRoot, builderSel,
  builderSelVertex, builderSnap, builderTool, climbGradeWithScale, currentAuthUser, goalIsTop, goals, gymLevels,
  holdColorBg, holdColorIsLight, holdColorLabel, mapChallengeFilter, mapEditMode, mapFilters, mapFocusedSectorId,
  mapGesture, mapGestureMoved, mapHeatView, mapHighlightRouteId, mapLayouts, mapPointers, mapRoutes,
  mapSelectedRoutes, mapSessionView, mapStageSize, mapStatMode, mapView, mapWin, matDefaultFill, matType,
  normalizeLayout, routeIsClimb, routeLevel, saveStorage, scales, sectorDiscipline } from './kern.js';
import { closeMapEditMenu, closeMapPopovers, currentTab, hasActiveMapFilters, loadMapChallengeFilter,
  mapChallengeFilterItems, partnerUiRole, pruneMapGoalFilter, routeMatchesMapChallenge, routeMatchesMapGoal,
  routeOutsideLevelLock, setMapTopFabsVisible, updateMapEditModeUI, updateMapLevelCounts } from './navigation.js';
import { MAP_PIN_SIZE, MAP_PIN_ZOOM_PRESETS, applyMapTransform, applyPinSizeVar, clampPt, clientToLocal, clientToMap,
  fitMapView, getDefaultMapWin, getLabelZoomThreshold, getMapFrameInsets, getMapGymName, getMapLayout, getPinSize,
  getPinZoomThreshold, getPlanAspect, layoutHasShapes, mapEl, mapPinsClipUpdate, mapPinsDetailed, mapToScreen,
  pinBetaMarkEl, pinChallengeMarkEl, pinStatusMarkEl, renderMapVector, renderMapView, resetMapZoom, stopMapAnim,
  updateFrameHandlesVisibility, viewportFromInsets, viewportIsDefault } from './karte-ansicht.js';
import { lupeNachHalten, lupeWeg, lupeZeigen } from './lupe.js';
import { ZS, zsEnde, zsUebernehmen } from './zauberstab.js';
import { snAusfuehren, snLinie, snOverlay } from './schneiden.js';
import { BAU_ANSICHT, BA_ROUTEN, baRouten, bsAnbieten, bsLoeschen, bvEnde, bvMerken, bvStart } from './bauhilfen.js';
import { BM, bmNachZeichnen, closeBuilderPanel, renderBuilderContext, renderBuilderPanel,
  updateBuilderPanelUI } from './baumenue.js';
import { STATUS_LABELS, escapeHtmlText, inRouteBuildMode, mriSavedStatus, openMapInteractionModal, openMapRouteModal,
  routeBetaList, routeFilterRating, routeTagsPlain, toggleRouteSelected, updateMapRouteList,
  updateMapSelectionUI } from './routen.js';
import { loadCommunityFeed, logCommunityActivity } from './community.js';
import { bTut, bTutAfterSave, bTutRender, onbAfterFirstBuild, tutPausing, tutQuit } from './startseite.js';
import { canEditPartnerGym } from './partnerhallen.js';
import { routeHiddenBySectorStatus, routeInOutdatedSector } from './hallenplan.js';
import { endMapSessionView, renderMapSessionPins, updateMapSessionViewUI } from './projekte-sessions.js';
import { quickOn, quickOpen } from './schnell.js';
import { renderGymScalesView } from './logbuch-hallen.js';
import { isTopStatus, statTok } from './statistik-basis.js';
import { routeHangStartTs } from './statistik.js';
import { chMapPickTap, chRouteMarkState } from './challenges.js';
import { SOC, renderSocialViewPins, socEndView, socRenderViewUi } from './social.js';
import { rlPinMarkEl } from './listen.js';
import { endMapHeatView, renderMapHeatPins, updateMapHeatViewUI } from './heatmap.js';
import { smEnde, smGewaehlt, smTap, smVorschau, smZiel } from './statmodus.js';
// ---------- Ende Importe ----------

// =====================================================================
// HALLENKARTE BAUEN (Mattenbereiche & Wandsektoren als eckige Polygone)
// =====================================================================
export function newSectorId() { return 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

export function openMapBuilder() {
  closeMapEditMenu();
  const gym = getMapGymName();
  if (!gym || !scales[gym]) { alert('Bitte lege zuerst ein Hallenprofil an.'); return; }
  if (!canEditPartnerGym(gym) || (scales[gym].isPartner && partnerUiRole === 'routesetter')) { alert('Dieses Hallenprofil kann hier nicht bearbeitet werden.'); return; }
  assignMapEditMode(false);
  updateMapEditModeUI();

  const saved = mapLayouts[gym];
  const root = saved ? JSON.parse(JSON.stringify(saved)) : { version: 1, aspect: null, mats: [], sectors: [] };
  normalizeLayout(root);
  if (!saved) Object.assign(root, BAU_ANSICHT);   // neue Halle: erprobte Startwerte für Punkte und Wandnamen
  assignBuilderRoot(root);
  assignBuilderLevelId(activeMapLevel(gym));
  const layout = builderLevelLayout(builderLevelId);
  layout.aspect = layout.aspect || getPlanAspect(gym);

  assignBuilderLayout(layout);
  assignBuilderOriginal(builderSnapshot());
  assignBuilderActive(true);
  assignBuilderDraft(null);
  assignBuilderSel(null);
  assignBuilderSelVertex(null);
  assignBuilderShowPlan(true);
  BM.art = 'sector';
  assignBuilderTool((layout.mats.length || layout.sectors.length) ? 'edit' : activeLevelPlan(gym) ? 'wand' : 'sector');

  assignBuilderPanelOpen(false);   // Karte zuerst frei, das Menü öffnet man selbst
  updateBuilderPanelUI();
  mapEl('map-gym-select').disabled = true;
  closeMapPopovers();
  setMapTopFabsVisible(false);
  const fab = mapEl('map-fab-group');
  fab.classList.add('hidden'); fab.classList.remove('flex');
  mapEl('map-container').classList.add('ring-2', 'ring-sky-500');

  bvStart();
  renderMapView();
  fitMapView();
  renderBuilderUI();
  bsAnbieten();
}

// Layout einer Ebene in der Hallenkarte, die gerade gebaut wird (wird bei Bedarf angelegt)
export function builderLevelLayout(id) {
  if (id === BASE_LEVEL) return builderRoot;
  builderRoot.levelLayouts = builderRoot.levelLayouts || {};
  return builderRoot.levelLayouts[id] || (builderRoot.levelLayouts[id] = { aspect: null, mats: [], sectors: [] });
}
// Vergleichsstand ohne leere Ebenen – die entstehen schon beim bloßen Umschalten
export function builderSnapshot() {
  const c = JSON.parse(JSON.stringify(builderRoot));
  if (c.levelLayouts) {
    Object.keys(c.levelLayouts).forEach(k => { const x = c.levelLayouts[k]; if (!layoutHasShapes(x) && !x.schnitt && viewportIsDefault(x.viewport)) delete c.levelLayouts[k]; });
    if (!Object.keys(c.levelLayouts).length) delete c.levelLayouts;
  }
  return JSON.stringify(c);
}

export function exitMapBuilder() {
  bsLoeschen();
  lupeWeg();
  zsEnde();
  bvEnde();
  assignBuilderActive(false);
  assignBuilderLayout(null);
  assignBuilderRoot(null);
  assignBuilderDraft(null);
  assignBuilderSel(null);
  assignBuilderSelVertex(null);
  assignBuilderPanelOpen(false);
  updateBuilderPanelUI();
  mapEl('map-gym-select').disabled = false;
  setMapTopFabsVisible(true);
  const fab = mapEl('map-fab-group');
  fab.classList.remove('hidden'); fab.classList.add('flex');
  updateFrameHandlesVisibility();
  const c = mapEl('map-container');
  c.classList.remove('ring-2', 'ring-sky-500');
  c.style.cursor = '';
  updateZoomBoxVisibility();
  renderMapView();
}

// Zoom-Kästchen unten rechts: nur im Werkzeug „Ansicht“, sonst ist es im Weg
export function updateZoomBoxVisibility() {
  const box = mapEl('map-zoom-box');
  const show = builderActive && builderTool === 'view';
  if (box) { box.classList.toggle('hidden', !show); box.classList.toggle('flex', show); }
}

export async function builderCancel() {
  if (builderSnapshot() !== builderOriginal && !await uiConfirm('Änderungen an der Hallenkarte verwerfen?')) return;
  if (bTut && (bTut.stage === 'sectors' || bTut.stage === 'mats')) tutQuit();
  exitMapBuilder();
}

export async function builderSave() {
  const gym = getMapGymName();
  if (builderDraft && builderDraft.kind !== 'cut' && builderDraft.points.length >= 3) builderFinishDraft();   // nicht ausgeführte Schnittlinie verfällt
  assignBuilderDraft(null);
  const L = builderRoot;
  const changed = builderSnapshot() !== builderOriginal;
  const firstBuild = !layoutHasShapes(mapLayouts[gym]);   // erste Hallenkarte dieser Halle → danach Gratulation & Teilen anbieten
  // Älteren Zuschnitt (relativ zum Standardfenster) in das geräteunabhängige Format umwandeln – so wie er hier gerade aussieht
  if (builderLayout.viewport && !Array.isArray(builderLayout.viewport.c)) {
    const D = getDefaultMapWin();
    const vp = viewportFromInsets(getMapFrameInsets(gym), D);
    if (vp) builderLayout.viewport = vp; else delete builderLayout.viewport;
  }
  const finishShapes = x => {
    x.mats.forEach(m => { m.type = matType(m); });
    x.sectors.forEach(sc => { sc.discipline = sectorDiscipline(x, sc); });
  };
  finishShapes(L);
  // Weitere Ebenen: nur behalten, was gebaut wurde (und zu einer Ebene im Hallenprofil gehört)
  const levelOut = {};
  gymLevels(gym).filter(l => l.id !== BASE_LEVEL).forEach(l => {
    const x = L.levelLayouts?.[l.id];
    if (!x) return;
    finishShapes(x);
    const vp = !viewportIsDefault(x.viewport);
    if (x.mats.length || x.sectors.length || vp || x.schnitt) levelOut[l.id] = { aspect: x.aspect || null, mats: x.mats, sectors: x.sectors, viewport: vp ? x.viewport : null, ...(x.schnitt ? { schnitt: x.schnitt } : {}) };
  });
  const hasLevels = Object.keys(levelOut).length > 0;
  const stamp = new Date().toISOString();
  const hasViewport = !viewportIsDefault(L.viewport);
  // Die Startwerte allein sind noch keine eigene Einstellung
  const hasSettings = !!((L.pinZoom && L.pinZoom !== BAU_ANSICHT.pinZoom) || (L.labelZoom && L.labelZoom !== BAU_ANSICHT.labelZoom) || L.labelSize === 'large' || L.pinSizeSmall || L.pinSizeLarge);
  if (L.mats.length === 0 && L.sectors.length === 0 && !hasViewport && !hasSettings && !hasLevels && !L.schnitt) {
    delete mapLayouts[gym];
  } else {
    mapLayouts[gym] = { version: 1, aspect: L.aspect, updatedAt: stamp, mats: L.mats, sectors: L.sectors, viewport: hasViewport ? L.viewport : null, pinZoom: L.pinZoom || null, labelZoom: L.labelZoom || null, labelSize: L.labelSize || 'normal', pinSizeSmall: L.pinSizeSmall || null, pinSizeLarge: L.pinSizeLarge || null };
    if (hasLevels) mapLayouts[gym].levelLayouts = levelOut;
    if (L.schnitt) mapLayouts[gym].schnitt = L.schnitt;
  }
  saveMapLayouts();
  applySectorInclines();   // geänderte Sektor-Neigungen sofort an Routen ohne eigene Neigung weitergeben
  exitMapBuilder();
  fitMapView();
  const saved = await persistMapLayoutToDb(gym);
  if (saved && changed && scales[gym]?.isCommunity) logCommunityActivity(gym, 'community_build').then(() => loadCommunityFeed());
  if (!tutPausing) {   // Pausieren im Tutorial speichert nur
    const inTut = !!(bTut && !bTut.frei && (bTut.stage === 'sectors' || bTut.stage === 'mats'));   // im Tutorial folgt ein eigener Schritt
    if (firstBuild && layoutHasShapes(mapLayouts[gym]) && canEditPartnerGym(gym) && !inTut) onbAfterFirstBuild(gym);
    bTutAfterSave();
  }
}

export function saveMapLayouts() { saveStorage('boulder_map_layouts', mapLayouts); }

// Ein anderer Tab hat Hallenkarten gespeichert: übernehmen, damit dieser Tab sie später nicht mit
// einem veralteten Stand (z. B. ohne angepasstes Fenster) überschreibt
window.addEventListener('storage', e => {
  if (e.key !== 'boulder_map_layouts' || !e.newValue) return;
  try {
    const incoming = JSON.parse(e.newValue) || {};
    Object.entries(incoming).forEach(([gym, L]) => {
      const local = mapLayouts[gym];
      if (!local || (L?.updatedAt && (!local.updatedAt || L.updatedAt > local.updatedAt))) mapLayouts[gym] = L;
    });
    if (!builderActive && currentTab === 'map') renderMapView();
  } catch (err) { /* ungültiger Inhalt – ignorieren */ }
});

// Layout zusätzlich in der Datenbank ablegen, falls die Spalte "map_layout" (jsonb) existiert; sonst bleibt es lokal.
// Scheitert das, wird einmal pro Sitzung sichtbar gewarnt: nur lokal gespeicherte Karten können verloren gehen
// (z. B. wenn der Browser-Speicher wegen großer Planbilder voll ist).
export let mapLayoutDbWarned = false;
export async function persistMapLayoutToDb(gym) {
  if (!currentAuthUser || !scales[gym]?.db_id) return false;
  let message = null;
  try {
    const { data, error } = await supabaseClient.from('gyms').update({ map_layout: mapLayouts[gym] || null }).eq('id', scales[gym].db_id).select('id');
    if (error) message = error.message;
    else if (!data || !data.length) message = 'keine Berechtigung für dieses Hallenprofil';
  } catch (err) { message = err?.message || String(err); }
  if (!message) return true;
  console.warn('Hallenkarte nur lokal gespeichert:', message);
  if (!mapLayoutDbWarned) {
    mapLayoutDbWarned = true;
    alert(`Die Hallenkarte konnte nicht in der Datenbank gespeichert werden (${message}).\nSie ist vorerst nur in diesem Browser gespeichert.` +
      (/map_layout/.test(message) ? '\n\nTipp: In Supabase fehlt die Spalte gyms.map_layout (jsonb).' : ''));
  }
}

export function ingestDbMapLayout(gymName, dbLayout) {
  if (!dbLayout || typeof dbLayout !== 'object' || !dbLayout.sectors) return;
  normalizeLayout(dbLayout);
  const local = mapLayouts[gymName];
  if (!local || (dbLayout.updatedAt && (!local.updatedAt || dbLayout.updatedAt > local.updatedAt))) {
    mapLayouts[gymName] = dbLayout;
    saveMapLayouts();
  }
}

export function setBuilderTool(tool) {
  zsUebernehmen();   // offener Vorschlag des Zauberstabs geht beim Werkzeugwechsel nicht verloren
  document.documentElement.style.removeProperty('--tastatur');
  if (tool !== builderTool) { ZS.tipps = []; ZS.dazu = false; ZS.laeuft = null; ZS.wartet = []; ZS.job++; }
  if (tool === 'wand' || tool === 'cut') { assignBuilderSel(null); assignBuilderSelVertex(null); }
  assignBuilderDraft(null);
  assignBuilderTool(tool);
  if (tool === 'mat' || tool === 'sector') { assignBuilderSel(null); assignBuilderSelVertex(null); }
  if (tool === 'viewport') { assignBuilderSel(null); assignBuilderSelVertex(null); resetMapZoom(); }
  if (tool === 'view' || tool === 'namen' || tool === 'pruefen') { assignBuilderSel(null); assignBuilderSelVertex(null); }   // Ansicht: Zoom bleibt, wie er ist
  assignBuilderPanelOpen(false);   // Werkzeug gewählt: Zeichenfläche frei
  updateBuilderPanelUI();
  renderMapVector();
  renderBuilderOverlay();
  renderBuilderUI();
}

export function builderSetSnap(v) { assignBuilderSnap(!!v); renderBuilderPanel(); }
export function builderTogglePlan(v) { assignBuilderShowPlan(!!v); renderMapView(); renderBuilderPanel(); }

// ---------- Zeichnen: Punkte setzen / Linien ziehen ----------
// Feines Raster (0,01 % der Karte): 0,1 % waren stark herangezoomt mehrere Pixel, feine Wandknicke ließen sich nicht treffen
export const bldRund = v => Math.round(v * 100) / 100;

// opts.exclude = [{ poly, idx }]: die gerade bewegten Ecken. Ergebnis mit snap = 'ecke' | 'kante' | 'achse', wenn eingerastet.
export function builderSnapPoint(pt, opts = {}) {
  if (!builderSnap) return { x: bldRund(pt.x), y: bldRund(pt.y) };
  const bewegt = (poly, i) => (opts.exclude || []).some(m => m.poly === poly && m.idx === i);
  const k = mapView.k * mapWin.s, { w: Sw, h: Sh } = mapStageSize;
  const scr = p => ({ x: p[0] / 100 * Sw * k, y: p[1] / 100 * Sh * k });
  const me = scr([pt.x, pt.y]);
  const polys = [];
  builderLayout.mats.forEach(m => polys.push(m));
  builderLayout.sectors.forEach(s => polys.push(s));

  // 1. Ecken anderer Polygone (so verbinden sich Formen exakt)
  let bestV = null;
  polys.forEach(poly => poly.points.forEach((q, i) => {
    if (bewegt(poly, i)) return;
    const s = scr(q);
    const d = Math.hypot(s.x - me.x, s.y - me.y);
    if (d <= 12 && (!bestV || d < bestV.d)) bestV = { d, q };
  }));
  if (bestV) return { x: bestV.q[0], y: bestV.q[1], snap: 'ecke' };

  // 2. Kanten anderer Polygone
  let bestE = null;
  polys.forEach(poly => {
    for (let i = 0; i < poly.points.length; i++) {
      if (bewegt(poly, i) || bewegt(poly, (i + 1) % poly.points.length)) continue;
      const q = closestOnSegment(pt, poly.points[i], poly.points[(i + 1) % poly.points.length]);
      if (q.d * k <= 8 && (!bestE || q.d < bestE.d)) bestE = q;
    }
  });
  if (bestE) return { x: bldRund(bestE.x), y: bldRund(bestE.y), snap: 'kante' };

  // 3. Waagerecht/senkrecht zum vorherigen Punkt
  let x = pt.x, y = pt.y, snap;
  if (opts.prev) {
    const ps = scr(opts.prev);
    if (Math.abs(me.x - ps.x) <= 8) { x = opts.prev[0]; snap = 'achse'; }
    if (Math.abs(me.y - ps.y) <= 8) { y = opts.prev[1]; snap = 'achse'; }
  }
  return { x: bldRund(x), y: bldRund(y), snap };
}

// Wohin der nächste Punkt beim Zeichnen käme – Vorschau, Lupe und Setzen rechnen gleich. zu = schließt die Form
export function builderDrawTarget(cx, cy) {
  const pts = builderDraft ? builderDraft.points : [];
  if (pts.length >= 3 && !snLinie()) {
    const f = mapToScreen(pts[0][0], pts[0][1]), l = clientToLocal(cx, cy);
    if (Math.hypot(f.x - l.x, f.y - l.y) * mapWin.s < 16) return { x: pts[0][0], y: pts[0][1], snap: 'ecke', zu: true };
  }
  return builderSnapPoint(clampPt(clientToMap(cx, cy)), { prev: pts[pts.length - 1] });
}

// Finger liegt beim Zeichnen auf der Karte: Lupe auch ohne Bewegung zeigen (die Maus verdeckt nichts, dort keine Lupe)
export function builderDrawHold(e) {
  const g = mapGesture;
  if (e.pointerType === 'mouse') return;
  g.finger = true;
  lupeNachHalten(() => {
    const p = mapPointers.get(g.id);
    if (mapGesture !== g || !p) return;
    g.gehalten = true;
    builderUpdatePreview(p.x, p.y);
  });
}

export function builderUpdatePreview(cx, cy) {
  const g = mapGesture;
  const lupe = !!(g && g.type === 'draw' && g.finger && (g.moved || g.gehalten));
  const draft = builderDraft && builderDraft.points.length ? builderDraft : null;
  if (!lupe && !draft) return;
  const pt = builderDrawTarget(cx, cy);
  if (lupe) lupeZeigen(cx, cy, pt, draft ? [...draft.points, [pt.x, pt.y]] : null, false);
  if (!draft) return;
  draft.preview = [pt.x, pt.y];
  scheduleBuilderRender();
}

export function builderClearPreview() {
  if (builderDraft) { builderDraft.preview = null; scheduleBuilderRender(); }
}

export function builderPlacePoint(cx, cy) {
  const kind = builderTool === 'mat' ? 'mat' : builderTool === 'cut' ? 'cut' : 'sector';
  // Schnittlinie: ist ein Punkt markiert, löst ein Tipp daneben nur die Markierung (wie bei „Bearbeiten“)
  if (kind === 'cut' && builderSelVertex != null) { assignBuilderSelVertex(null); refreshBuilderAll(); return; }
  if (!builderDraft) {
    closeBuilderPanel();   // neue Form beginnt: Menü weg, freie Sicht
    assignBuilderDraft({ kind, points: [], preview: null });
    if (builderSel) { assignBuilderSel(null); assignBuilderSelVertex(null); renderMapVector(); }   // neue Form beginnt: vorherige Auswahl lösen
  }
  const pt = builderDrawTarget(cx, cy);
  if (pt.zu) { builderFinishDraft(); return; }   // Tippen/Loslassen nahe am ersten Punkt schließt die Form

  // Doppeltipp auf dieselbe Stelle: kein zweiter Punkt (Abstand am Bildschirm, damit feine Knicke herangezoomt gehen)
  const ziel = mapToScreen(pt.x, pt.y);
  if (builderDraft.points.some(q => { const s = mapToScreen(q[0], q[1]); return Math.hypot(s.x - ziel.x, s.y - ziel.y) * mapWin.s < 4; })) return;
  builderDraft.points.push([pt.x, pt.y]);
  builderDraft.preview = null;
  renderBuilderOverlay();
  renderBuilderUI();
}

export function builderCancelDraft() {
  if (!builderDraft) return;
  if (builderDraft.wand) { ZS.tipps = []; ZS.laeuft = null; ZS.job++; }
  assignBuilderSelVertex(null);
  assignBuilderDraft(null);
  renderBuilderOverlay();
  renderBuilderUI();
}

// still = ohne Auswahl und Benennen (Zauberstab: gleich weiter zur nächsten Fläche)
export function builderFinishDraft(still) {
  const d = builderDraft;
  if (!d) return;
  if (d.kind === 'cut') { snAusfuehren(); return; }
  if (d.points.length < 3) { alert('Eine Form braucht mindestens 3 Ecken.'); return; }
  const pts = d.points.map(p => [p[0], p[1]]);
  // Das Werkzeug bleibt aktiv: direkt das nächste Polygon zeichnen. Das fertige bleibt ausgewählt (z. B. zum Benennen).
  if (d.kind === 'mat') {
    const mat = { id: newSectorId(), type: builderMatType, points: pts, fill: matDefaultFill(builderMatType) };
    builderLayout.mats.push(mat);
    assignBuilderSel({ kind: 'mat', id: mat.id });
  } else {
    const sec = { id: newSectorId(), name: '', points: pts, fill: DEFAULT_SECTOR_FILL };
    builderLayout.sectors.push(sec);
    assignBuilderSel({ kind: 'sector', id: sec.id });
    if (!still) bmNachZeichnen();   // direkt zum Benennen anbieten
  }
  if (d.wand) { ZS.tipps = []; ZS.dazu = false; }
  if (still) assignBuilderSel(null);
  assignBuilderDraft(null);
  assignBuilderSelVertex(null);
  renderMapVector();
  renderBuilderOverlay();
  renderBuilderUI();
}

// ---------- Bearbeiten: Auswahl, Ecken verschieben / hinzufügen / löschen ----------
export function builderSelectedPolygon() {
  if (!builderSel || !builderLayout) return null;
  if (builderSel.kind === 'mat') return builderLayout.mats.find(m => m.id === builderSel.id) || null;
  return builderLayout.sectors.find(s => s.id === builderSel.id) || null;
}

export function builderPolygonAt(pt) {
  for (let i = builderLayout.sectors.length - 1; i >= 0; i--) {
    if (pointInPolygon(pt, builderLayout.sectors[i].points)) return { kind: 'sector', id: builderLayout.sectors[i].id };
  }
  for (let i = builderLayout.mats.length - 1; i >= 0; i--) {
    if (pointInPolygon(pt, builderLayout.mats[i].points)) return { kind: 'mat', id: builderLayout.mats[i].id };
  }
  return null;
}

export function builderEditTap(cx, cy) {
  const pt = clientToMap(cx, cy);
  const sel = builderSelectedPolygon();
  if (sel) {
    // Tipp knapp neben die Kante (z. B. eine Ecke verfehlt): Form bleibt gewählt, nur die Ecke wird abgewählt.
    // Ein Tipp erzeugt nie eine Ecke – neue Ecken entstehen nur durch Ziehen am ○ auf der Kantenmitte.
    const edge = nearestEdgeOfPolygon(sel.points, pt);
    if (edge && edge.d * mapView.k * mapWin.s <= 14) {
      assignBuilderSelVertex(null);
      refreshBuilderAll();
      return;
    }
  }
  assignBuilderSel(builderPolygonAt(pt));
  assignBuilderSelVertex(null);
  refreshBuilderAll();
}

// Gemeinsame Ecken: Ecken anderer Formen an derselben Stelle. Sie wandern mit, sonst entstünde eine Lücke zur Nachbarform.
// Ohne Magnet wird nur die gewählte Form bewegt (so lassen sich verbundene Formen trennen).
export function builderPartnerEcken(poly, idx) {
  if (!builderSnap || poly === snLinie()) return [];   // Punkte der Schnittlinie bewegen keine Formen
  const [x, y] = poly.points[idx], out = [];
  [...builderLayout.mats, ...builderLayout.sectors].forEach(p => {
    if (p === poly) return;
    const i = p.points.findIndex(q => Math.abs(q[0] - x) < 0.05 && Math.abs(q[1] - y) < 0.05);
    if (i >= 0) out.push({ poly: p, idx: i });
  });
  return out;
}

// Neue Ecke auf einer Kante, die eine andere Form genauso hat: dort ebenfalls einfügen. Liefert die mitwandernden Ecken.
export function builderKanteTeilen(poly, edge, neu) {
  const a = builderPartnerEcken(poly, edge), b = builderPartnerEcken(poly, (edge + 1) % poly.points.length);
  const out = [];
  a.forEach(({ poly: p, idx: i }) => {
    const j = b.find(m => m.poly === p)?.idx, n = p.points.length;
    if (j == null) return;
    const at = (i + 1) % n === j ? i + 1 : (j + 1) % n === i ? j + 1 : null;
    if (at == null) return;
    p.points.splice(at, 0, [neu[0], neu[1]]);
    out.push({ poly: p, idx: at });
  });
  return out;
}

export function onBuilderHandleDown(e) {
  const t = e.target.closest('[data-h]');
  if (!t || !builderActive) return;
  e.stopPropagation();
  e.preventDefault();
  const poly = snLinie() || builderSelectedPolygon();
  if (!poly) return;
  if (t.dataset.h === 'del') return;   // Löschknopf: löscht erst per Klick (Loslassen), ein Wischen darüber löscht nichts
  const idx = parseInt(t.dataset.i, 10);
  stopMapAnim();
  assignMapGestureMoved(false);
  mapPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  // Kantenmitte: Die neue Ecke entsteht erst, wenn wirklich gezogen wird (builderDragVertex) – Antippen allein ändert nichts
  const insert = t.dataset.h === 'm';
  const n = poly.points.length, a = poly.points[idx], b = poly.points[(idx + 1) % n];
  const pos = insert ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : a;
  // Versatz Finger → Ecke merken: Die Ecke springt beim Greifen nicht unter den Finger
  const s = mapToScreen(pos[0], pos[1]), l = clientToLocal(e.clientX, e.clientY);
  const g = { type: 'vertex', id: e.pointerId, poly, idx: insert ? null : idx, edge: insert ? idx : null, startX: e.clientX, startY: e.clientY, moved: false,
    offX: (s.x - l.x) * mapWin.s, offY: (s.y - l.y) * mapWin.s, partner: insert ? [] : builderPartnerEcken(poly, idx) };
  assignMapGesture(g);
  if (!insert) { assignBuilderSelVertex(idx); refreshBuilderAll(); }
  lupeNachHalten(() => {
    if (mapGesture === g && !g.moved) lupeZeigen(e.clientX, e.clientY, { x: pos[0], y: pos[1] }, poly.points, poly !== snLinie());
  });
}

export function builderDragVertex(e) {
  const g = mapGesture;
  if (!g || g.type !== 'vertex' || !g.moved) return;   // erst nach ein paar Pixeln Weg: Antippen verschiebt die Ecke nicht
  if (g.idx == null) {
    const a = g.poly.points[g.edge], b = g.poly.points[(g.edge + 1) % g.poly.points.length];
    const neu = [bldRund((a[0] + b[0]) / 2), bldRund((a[1] + b[1]) / 2)];
    g.partner = builderKanteTeilen(g.poly, g.edge, neu);
    g.poly.points.splice(g.edge + 1, 0, neu);
    g.idx = g.edge + 1;
    assignBuilderSelVertex(g.idx);
  }
  const n = g.poly.points.length;
  const offen = g.poly === snLinie();
  const prev = g.poly.points[offen ? (g.idx || 2) - 1 : (g.idx - 1 + n) % n];   // offene Linie: erster Punkt richtet sich am zweiten aus
  const bewegt = [{ poly: g.poly, idx: g.idx }, ...g.partner];
  const pt = builderSnapPoint(clampPt(clientToMap(e.clientX + g.offX, e.clientY + g.offY)), { prev, exclude: bewegt });
  bewegt.forEach(m => { m.poly.points[m.idx] = [pt.x, pt.y]; });
  lupeZeigen(e.clientX, e.clientY, pt, g.poly.points, !offen);
  scheduleBuilderRender();
}

export function builderEndVertexDrag(g) {
  assignMapGestureMoved(true);
  if (g?.moved && snLinie()) assignBuilderSelVertex(null);   // gezogen: der nächste Tipp setzt wieder einen Punkt
  refreshBuilderAll();
}

export function builderDeleteVertex() {
  const linie = snLinie();
  if (linie) {
    if (builderSelVertex == null) return;
    linie.points.splice(builderSelVertex, 1);
    assignBuilderSelVertex(null);
    if (!linie.points.length) assignBuilderDraft(null);
    refreshBuilderAll();
    return;
  }
  const poly = builderSelectedPolygon();
  if (!poly || builderSelVertex == null) return;
  if (poly.points.length <= 3) { alert('Ein Polygon braucht mindestens 3 Ecken.'); return; }
  // Gegenstück zu builderKanteTeilen: ein Knick in einer gemeinsamen Kante verschwindet auch in der Nachbarform
  const n = poly.points.length, vor = builderPartnerEcken(poly, (builderSelVertex - 1 + n) % n), nach = builderPartnerEcken(poly, (builderSelVertex + 1) % n);
  builderPartnerEcken(poly, builderSelVertex).forEach(({ poly: p, idx: i }) => {
    const m = p.points.length, neben = [(i - 1 + m) % m, (i + 1) % m];
    const v = vor.find(x => x.poly === p)?.idx, w = nach.find(x => x.poly === p)?.idx;
    if (m > 3 && v !== w && neben.includes(v) && neben.includes(w)) p.points.splice(i, 1);
  });
  poly.points.splice(builderSelVertex, 1);
  assignBuilderSelVertex(null);
  refreshBuilderAll();
}

export async function builderDeleteSelected() {
  if (!builderSel) return;
  // „Rückgängig“ holt die Form zurück, deshalb nur bei Wänden mit Routen nachfragen
  if (builderSel.kind === 'mat') {
    builderLayout.mats = builderLayout.mats.filter(m => m.id !== builderSel.id);
  } else {
    const name = builderSelectedPolygon()?.name, n = name ? baRouten().filter(r => r.sectorName === name).length : 0, id = builderSel.id;
    if (n && !await uiConfirm(n === 1 ? 'An dieser Wand hängt eine Route. Sektor trotzdem löschen?' : `An dieser Wand hängen ${n} Routen. Sektor trotzdem löschen?`)) return;
    if (builderSel?.id !== id) return;
    builderLayout.sectors = builderLayout.sectors.filter(s => s.id !== builderSel.id);
  }
  assignBuilderSel(null);
  assignBuilderSelVertex(null);
  closeBuilderPanel();   // Karte frei: dort liegt „Rückgängig“
  refreshBuilderAll();
}

// ---------- Name & Farbe ----------
export function builderSetSectorName(name) {
  const poly = builderSelectedPolygon();
  if (!poly || builderSel.kind !== 'sector') return;
  poly.name = name || '';
  if (name && BM.direkt) { builderFinishSectorNaming(); return; }
  renderMapVector();
  renderBuilderContext();
}

// Sektor benannt: Auswahl lösen, Menü zu – das Sektor-Werkzeug bleibt aktiv für den nächsten Sektor
export function builderFinishSectorNaming() {
  assignBuilderSel(null);
  assignBuilderSelVertex(null);
  assignBuilderPanelOpen(false);
  updateBuilderPanelUI();
  renderMapVector();
  renderBuilderOverlay();
  renderBuilderUI();
}

// Neuer Sektorname: wird zugleich im Hallenprofil als Wandbereich angelegt
export async function builderCreateSectorName() {
  const input = mapEl('bld-new-name');
  const name = (input.value || '').trim();
  const poly = builderSelectedPolygon();
  if (!name || !poly || builderSel.kind !== 'sector') return;
  const gym = getMapGymName();
  await addZoneToGym(gym, name);
  poly.name = name;
  input.value = '';
  BM.neuerName = false;
  if (BM.direkt) { builderFinishSectorNaming(); return; }
  renderMapVector();
  renderBuilderContext();
}

// zoneName: ein Name oder eine Liste (dann nur ein Speichervorgang)
export async function addZoneToGym(gymName, zoneName) {
  const sc = scales[gymName];
  if (!sc || !canEditPartnerGym(gymName)) return;
  sc.zones = sc.zones || [];
  const neu = [].concat(zoneName).filter(z => !sc.zones.includes(z));
  if (!neu.length) return;
  sc.zones.push(...neu);
  if (currentAuthUser) {
    if (sc.db_id) {
      const { error } = await supabaseClient.from('gyms').update({ zones: sc.zones }).eq('id', sc.db_id);
      if (error) alert('Der neue Sektor konnte nicht im Hallenprofil gespeichert werden: ' + error.message);
    }
  } else {
    saveStorage('boulder_scales', scales);
  }
  renderGymScalesView();
}

export function builderMatTypeButtons(current) {
  const on = 'bg-emerald-600 text-white', off = 'bg-slate-700 text-slate-300 hover:bg-slate-600';
  return `<div class="flex gap-1.5">
        <button data-on-click="builderSetMatType('boulder')" class="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${current === 'boulder' ? on : off}">🪨 Bouldern</button>
        <button data-on-click="builderSetMatType('climb')" class="flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold ${current === 'climb' ? on : off}">🧗 Klettern</button>
      </div>`;
}
export function builderSetMatType(t) {
  assignBuilderMatType(t);
  const poly = builderSelectedPolygon();
  if (poly && builderSel.kind === 'mat') {
    poly.type = t;
    if (!poly.fill || poly.fill === DEFAULT_MAT_FILL || poly.fill === DEFAULT_CLIMB_MAT_FILL || poly.fill === LEGACY_CLIMB_MAT_FILL) poly.fill = matDefaultFill(t);
  }
  renderMapVector();
  renderBuilderContext();
}

export function builderSetFill(color) {
  const poly = builderSelectedPolygon();
  if (!poly) return;
  poly.fill = color;
  renderMapVector();
}

export function builderResetFill() {
  const poly = builderSelectedPolygon();
  if (!poly) return;
  poly.fill = builderSel.kind === 'mat' ? matDefaultFill(matType(poly)) : DEFAULT_SECTOR_FILL;
  renderMapVector();
  renderBuilderContext();
}

// Wandneigung des Sektors (Mehrfachauswahl wie bei Routen, gleiche Grafiken)
export function builderInclinePickerHtml(value) {
  const sel = inclineList(value);
  return `<div class="inc-grid">${(window.INCLINE_SHAPES || []).map(i =>
    `<button type="button" class="inc-btn" data-v="${escapeHtmlText(i.v)}" data-on-click="builderToggleSectorIncline(this.dataset.v)" aria-pressed="${sel.includes(i.v)}" title="${escapeHtmlText(i.l)}">` +
    `<svg viewBox="40 45 200 190" fill="currentColor" aria-hidden="true"><path d="${i.d}"/></svg><span>${escapeHtmlText(i.l)}</span></button>`).join('')}</div>`;
}
export function builderToggleSectorIncline(v) {
  const poly = builderSelectedPolygon();
  if (!poly || builderSel.kind !== 'sector') return;
  const sel = new Set(inclineList(poly.incline));
  sel.has(v) ? sel.delete(v) : sel.add(v);
  poly.incline = (window.INCLINE_SHAPES || []).map(i => i.v).filter(x => sel.has(x)).join(', ');   // feste Reihenfolge Slab → Roof
  if (!poly.incline) delete poly.incline;
  renderBuilderContext();
}

export function builderFillAllSectors() {
  const poly = builderSelectedPolygon();
  if (!poly || builderSel.kind !== 'sector') return;
  builderLayout.sectors.forEach(s => { s.fill = poly.fill; });
  renderMapVector();
  bvMerken();
}

// ---------- Oberfläche des Baumodus ----------
export function scheduleBuilderRender() {
  if (builderRenderQueued) return;
  assignBuilderRenderQueued(true);
  requestAnimationFrame(() => {
    assignBuilderRenderQueued(false);
    renderMapVector();
    renderBuilderOverlay();
  });
}

export function refreshBuilderAll() {
  renderMapVector();
  renderBuilderOverlay();
  renderBuilderUI();
}

// Linien des Entwurfs beim Heranzoomen gleich dünn halten (non-scaling-stroke kennt den Zoom des Kartenfensters nicht)
export const bldStrich = () => 1 / Math.max(1, mapWin.s);
export function renderBuilderOverlay() {
  const svg = mapEl('map-builder-svg');
  const handles = mapEl('map-builder-handles');
  if (!svg || !handles) return;
  if (!builderActive) { svg.innerHTML = ''; handles.innerHTML = ''; return; }

  const pts = p => p.map(q => `${q[0]},${q[1]}`).join(' ');
  let s = '', h = '';
  const dot = (x, y, opts) => `<div ${opts.attrs || ''} style="position:absolute;left:${x}%;top:${y}%;width:${opts.hit}px;height:${opts.hit}px;margin:${-opts.hit / 2}px 0 0 ${-opts.hit / 2}px;transform:scale(var(--lab-s,1));display:flex;align-items:center;justify-content:center;pointer-events:${opts.events || 'auto'};cursor:${opts.cursor || 'pointer'};touch-action:none;"><span style="display:block;width:${opts.size}px;height:${opts.size}px;border-radius:9999px;background:${opts.bg};border:${opts.border};box-shadow:0 0 0 1px rgba(0,0,0,0.45);"></span></div>`;

  if (builderDraft && builderDraft.points.length) {
    const arr = builderDraft.points.slice();
    if (builderDraft.preview) arr.push(builderDraft.preview);
    if (builderDraft.wand) arr.push(arr[0]);
    s += `<polyline points="${pts(arr)}" fill="${arr.length >= 3 && !snLinie() ? 'rgba(56,189,248,0.14)' : 'none'}" stroke="#38bdf8" stroke-width="${2 * bldStrich()}" stroke-dasharray="${6 * bldStrich()} ${4 * bldStrich()}" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
    if (!snLinie()) builderDraft.points.forEach((q, i) => {   // Schnittlinie: Griffe zum Ziehen, siehe unten
      const closable = !builderDraft.wand && i === 0 && builderDraft.points.length >= 3;
      h += dot(q[0], q[1], { size: closable ? 16 : builderDraft.wand ? 7 : 10, hit: 24, bg: closable ? 'rgba(56,189,248,0.35)' : '#38bdf8', border: closable ? '2px solid #38bdf8' : '2px solid #fff', events: 'none' });
    });
  }

  const cut = snOverlay(dot);
  s += cut.s; h += cut.h;
  const linie = snLinie(), poly = linie || (builderTool === 'edit' && !builderDraft ? builderSelectedPolygon() : null);
  if (poly) {
    const n = poly.points.length;
    const scr = q => { const p = mapToScreen(q[0], q[1]); return { x: p.x * mapWin.s, y: p.y * mapWin.s }; };
    // ○ auf der Kantenmitte: nicht, solange eine Ecke markiert ist (dort sitzt der Löschknopf),
    // und nicht auf kurzen Kanten, wo es direkt neben den Ecken läge – dafür hineinzoomen
    if (builderSelVertex == null) {
      for (let i = 0; i < (linie ? n - 1 : n); i++) {
        const a = poly.points[i], b = poly.points[(i + 1) % n];
        const sa = scr(a), sb = scr(b);
        if (Math.hypot(sa.x - sb.x, sa.y - sb.y) < 56) continue;
        h += dot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, { size: 9, hit: 26, bg: 'rgba(255,255,255,0.55)', border: '2px solid ' + statTok('--ac-500'), attrs: `data-h="m" data-i="${i}"`, cursor: 'copy' });
      }
    }
    poly.points.forEach((q, i) => {
      const sel = i === builderSelVertex;
      h += dot(q[0], q[1], { size: sel ? 16 : 13, hit: 30, bg: sel ? statTok('--ac-500') : '#ffffff', border: '3px solid ' + statTok('--ac-500'), attrs: `data-h="v" data-i="${i}"`, cursor: 'move' });
    });
    // Markierte Ecke: abgesetzter Löschknopf in der Akzentfarbe darüber (am oberen Rand darunter), großes Tippfeld
    const sv = builderSelVertex != null && !(mapGesture && mapGesture.type === 'vertex' && mapGesture.moved) ? poly.points[builderSelVertex] : null;
    if (sv) {
      const cr = mapEl('map-container').getBoundingClientRect();
      const below = cr.top + scr(sv).y < Math.max(cr.top, 0) + 80;   // zu nah am oberen Rand: Knopf unter die Ecke
      h += `<div style="position:absolute;left:${sv[0]}%;top:${sv[1]}%;width:0;height:0;transform:scale(var(--lab-s,1));transform-origin:0 0;">`
        + `<button type="button" data-h="del" data-on-click="builderDeleteVertex()" title="Ecke löschen" aria-label="Ecke löschen" style="position:absolute;left:-22px;top:${below ? 26 : -70}px;width:44px;height:44px;display:flex;align-items:center;justify-content:center;pointer-events:auto;touch-action:none;background:none;border:0;padding:0;cursor:pointer;">`
        + `<span style="display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:9999px;background:${statTok('--s-900', 0.9)};color:${statTok('--ac-400')};font-size:16px;font-weight:700;border:2px solid ${statTok('--ac-500')};box-shadow:0 2px 8px rgba(0,0,0,0.45);">✕</span></button></div>`;
    }
  }
  if (ZS.laeuft && ZS.laeuft.length) h += `<div style="position:absolute;left:${ZS.laeuft[0]}%;top:${ZS.laeuft[1]}%;width:0;height:0;transform:scale(var(--lab-s,1));"><span class="zs-punkt"></span></div>`;
  svg.innerHTML = s;
  handles.innerHTML = h;
}

export function renderBuilderUI() {
  if (!builderActive) return;
  const c = mapEl('map-container');
  if (c) c.style.cursor = ['mat', 'sector', 'wand', 'cut'].includes(builderTool) ? 'crosshair' : '';
  updateFrameHandlesVisibility();
  updateZoomBoxVisibility();

  renderBuilderContext();
  bTutRender();
}

// Baumodus-Tab „Ansicht“ (pro Halle): Zoomstufe für große Routenpunkte, Punktgrößen, Wandnamen.
// Eigener Tab, damit der Zoom erhalten bleibt (der Tab „Fenster“ springt für die Ränder auf 100 %).
export function builderDisplaySettingsHtml() {
  const L = builderRoot;
  const th = getPinZoomThreshold();
  const lth = getLabelZoomThreshold();
  const large = L.labelSize === 'large';
  const near = (a, v) => Math.abs(a - v) < 0.001;
  const chip = (active, label, onclick) => `<button type="button" data-on-click="${onclick}" class="px-2 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition ${active ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'}">${label}</button>`;
  const slider = (attrs) => `<input type="range" ${attrs} class="flex-1 min-w-0 accent-emerald-500">`;
  const head = (label, valId, val) => `<div class="flex items-center justify-between gap-2"><span class="text-[11px] text-slate-300">${label}</span><span id="${valId}" class="font-mono text-[11px] text-emerald-400">${val}</span></div>`;
  const takeZoom = (onclick) => `<button type="button" data-on-click="${onclick}" title="Aktuellen Zoom übernehmen" aria-label="Aktuellen Zoom übernehmen" class="px-2 py-1 rounded-md text-[11px] bg-slate-700 text-slate-300 hover:bg-slate-600">⌖</button>`;
  const row = (inner) => `<div class="flex items-center gap-1.5">${inner}</div>`;
  const pct = v => Math.round(v * 100) + ' %';

  const sizeBlock = (kind, label) => {
    const c = MAP_PIN_SIZE[kind], v = getPinSize(kind);
    return `<div class="space-y-1">
          ${head(label, `bld-pinsize-${kind}-val`, pct(v))}
          ${row(c.presets.map(([l, f]) => chip(near(v, f), l, `builderSetPinSize('${kind}', ${f})`)).join('') +
        slider(`min="${c.min}" max="${c.max}" step="${c.step}" value="${v}" data-on-input="builderSetPinSize('${kind}', this.value, true)" data-on-change="renderBuilderContext()" aria-label="${label}"`))}
        </div>`;
  };

  const kopf = `<button type="button" data-on-click="baAnwenden()" class="bau-knopf voll w-full">🪄 Passend zur Halle einstellen</button>
          ${baRouten().length < BA_ROUTEN ? '<p class="text-[11px] text-slate-400">Punktgrößen berechnet die App, sobald hier 15 Routen hängen.</p>' : ''}
          <div class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-[11px] text-slate-300">${[['Kleine Punkte', pct(getPinSize('small'))], ['Große Punkte', pct(getPinSize('large'))], ['Große Punkte ab', pct(th)], ['Wandnamen ab', lth ? pct(lth) : 'immer']]
    .map(([l, v]) => `<span class="flex justify-between gap-2"><span>${l}</span><b class="text-emerald-400">${v}</b></span>`).join('')}</div>
          <button type="button" data-on-click="baFein()" aria-expanded="${!!BM.fein}" class="bau-knopf klein w-full">${BM.fein ? 'Regler ausblenden' : 'Punktgrößen und Zoom selbst einstellen'}</button>`;
  if (!BM.fein) return `<div class="space-y-3">${kopf}</div>`;
  return `<div class="space-y-3">${kopf}
          <p class="text-[11px] text-slate-400">Zoom jetzt <b id="bld-view-zoom" class="text-emerald-400">${pct(mapWin.s)}</b></p>
          <div class="space-y-1">
            ${head('Große Punkte ab Zoom', 'bld-pinzoom-val', pct(th))}
            ${row(chip(near(th, MAP_PIN_ZOOM_PRESETS.early), 'Stufe 1', `builderSetPinZoom(${MAP_PIN_ZOOM_PRESETS.early})`) +
          chip(near(th, MAP_PIN_ZOOM_PRESETS.late), 'Stufe 2', `builderSetPinZoom(${MAP_PIN_ZOOM_PRESETS.late})`) +
          slider(`min="100" max="600" step="10" value="${Math.round(th * 100)}" data-on-input="builderSetPinZoomPct(this.value)" data-on-change="renderBuilderContext()" aria-label="Große Punkte ab Zoom"`) +
          takeZoom('builderSetPinZoom(mapWin.s)'))}
          </div>
          ${sizeBlock('small', 'Größe kleine Punkte')}
          ${sizeBlock('large', 'Größe große Punkte')}
          <div class="space-y-1">
            ${head('Wandnamen ab Zoom', 'bld-labelzoom-val', lth ? pct(lth) : 'immer')}
            ${row(chip(!lth, 'Immer', 'builderSetLabelZoom(0)') +
          chip(!!lth, 'Ab Zoom', `builderSetLabelZoom(${BAU_ANSICHT.labelZoom})`) +
          slider(`min="110" max="600" step="10" value="${Math.round((lth || 1.1) * 100)}" data-on-input="builderSetLabelZoomPct(this.value)" data-on-change="renderBuilderContext()" aria-label="Wandnamen ab Zoom"`) +
          takeZoom('builderSetLabelZoom(Math.max(mapWin.s, 1.1))'))}
          </div>
          <div class="flex items-center justify-between gap-2">
            <span class="text-[11px] text-slate-300">Schrift Wandnamen</span>
            ${row(chip(!large, 'Normal', "builderSetLabelSize('normal')") + chip(large, 'Groß', "builderSetLabelSize('large')"))}
          </div>
      </div>`;
}

export function builderSetPinSize(kind, v, fromSlider) {
  if (!builderLayout || !MAP_PIN_SIZE[kind]) return;
  const c = MAP_PIN_SIZE[kind];
  v = Math.min(c.max, Math.max(c.min, Math.round(Number(v) * 100) / 100));
  builderRoot[kind === 'large' ? 'pinSizeLarge' : 'pinSizeSmall'] = Math.abs(v - 1) < 0.001 ? null : v;
  applyPinSizeVar(mapPinsDetailed());   // live, ohne die Pins neu zu zeichnen
  if (fromSlider) { const el = mapEl(`bld-pinsize-${kind}-val`); if (el) el.innerText = Math.round(v * 100) + ' %'; }
  else renderBuilderContext();
}

export function builderSetPinZoom(v, fromSlider) {
  if (!builderLayout) return;
  v = Math.min(6, Math.max(1, Math.round(Number(v) * 100) / 100));
  builderRoot.pinZoom = v;
  applyMapTransform();   // schaltet die Punkte live um
  if (fromSlider) { const el = mapEl('bld-pinzoom-val'); if (el) el.innerText = Math.round(v * 100) + ' %'; }
  else renderBuilderContext();
}

export function builderSetLabelZoom(v, fromSlider) {
  if (!builderLayout) return;
  v = Number(v) > 0 ? Math.min(6, Math.max(1.1, Math.round(Number(v) * 100) / 100)) : 0;
  builderRoot.labelZoom = v || null;
  applyMapTransform();   // blendet die Namen live ein/aus
  // Beim Ziehen nur die Anzeige aktualisieren (Neuaufbau würde den Regler unterbrechen), danach per onchange alles
  if (fromSlider) { const el = mapEl('bld-labelzoom-val'); if (el) el.innerText = Math.round(v * 100) + ' %'; }
  else renderBuilderContext();
}

export function builderSetLabelSize(sz) {
  if (!builderLayout) return;
  builderRoot.labelSize = sz === 'large' ? 'large' : 'normal';
  renderMapVector();
  renderBuilderContext();
}


export function parseLevelNumber(lvlStr) {
  if (!lvlStr) return 0;
  const match = lvlStr.match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
}

// MAP PINS RENDERING MIT FILTER-UNTERSTÜTZUNG
export function routePassesMapFilters(route) {
  // 1. Min / Max Level Filter (gilt für Boulder-Level; Kletterrouten haben eine eigene Skala und bleiben davon unberührt)
  // Routen außerhalb eines festgesetzten Gradbereichs bleiben grau sichtbar (der Levelfilter gilt nur innerhalb)
  const routeLvlNum = parseLevelNumber(route.grade), lockedOut = routeOutsideLevelLock(route);
  if (mapFilters.minLevel && !routeIsClimb(route) && !lockedOut) {
    const minNum = parseLevelNumber(mapFilters.minLevel);
    if (routeLvlNum < minNum) return false;
  }
  if (mapFilters.maxLevel && !routeIsClimb(route) && !lockedOut) {
    const maxNum = parseLevelNumber(mapFilters.maxLevel);
    if (routeLvlNum > maxNum) return false;
  }

  // 2. Grifffarbe
  if (mapFilters.color && route.holdColor !== mapFilters.color) {
    return false;
  }

  // 3. Status
  const routeStatus = route.interaction?.status || 'open';
  if (mapFilters.status && mapFilters.status.length > 0) {
    if (!mapFilters.status.includes(routeStatus)) return false;
  }

  // 4. Styles (mindestens ein ausgewählter Style muss übereinstimmen)
  if (mapFilters.styles && mapFilters.styles.length > 0) {
    const routeStyles = route.styles || [];
    const hasMatchingStyle = mapFilters.styles.some(s => routeStyles.includes(s));
    if (!hasMatchingStyle) return false;
  }

  // 5. Grifftypen (mindestens ein ausgewählter Typ muss übereinstimmen)
  if (mapFilters.holdTypes && mapFilters.holdTypes.length > 0) {
    const routeHolds = route.holdTypes || [];
    const hasMatchingHold = mapFilters.holdTypes.some(h => routeHolds.includes(h));
    if (!hasMatchingHold) return false;
  }

  // 5b. Wandneigung (mindestens eine ausgewählte Neigung muss zur Route passen)
  if (mapFilters.inclines && mapFilters.inclines.length > 0) {
    const routeIncl = inclineList(route.incline);
    if (!mapFilters.inclines.some(i => routeIncl.includes(i))) return false;
  }

  // 5d. Ausgeschlossene Merkmale (Doppeltippen): Routen mit einem davon ausblenden
  if (mapFilters.excludeStyles?.length && (route.styles || []).some(s => mapFilters.excludeStyles.includes(s))) return false;
  if (mapFilters.excludeHolds?.length && (route.holdTypes || []).some(h => mapFilters.excludeHolds.includes(h))) return false;
  if (mapFilters.excludeInclines?.length && inclineList(route.incline).some(i => mapFilters.excludeInclines.includes(i))) return false;

  // 5e. Wiederholt: nur wiederholte bzw. (Doppeltippen) wiederholte ausblenden
  const routeRepeated = goalIsTop(routeStatus) && !!route.interaction?.repeatedAt;
  if (mapFilters.repeat === 'in' && !routeRepeated) return false;
  if (mapFilters.repeat === 'out' && routeRepeated) return false;

  // 5e². Beta-Video hinterlegt
  if (mapFilters.beta) {
    const hasBeta = routeBetaList(route).length > 0;
    if (mapFilters.beta === 'in' && !hasBeta) return false;
    if (mapFilters.beta === 'out' && hasBeta) return false;
  }

  // 5f. Eigene Ziele (Route muss auf mindestens eines der gewählten Ziele einzahlen)
  if (mapFilters.goals && mapFilters.goals.length > 0) {
    const chosen = (goals || []).filter(g => mapFilters.goals.includes(String(g.id)));
    if (!chosen.some(g => routeMatchesMapGoal(route, g))) return false;
  }

  // 5c. Challenges und Listen: mindestens eine gewählte Challenge und mindestens eine gewählte Liste (wie bei den Zielen je Bereich eine)
  if (mapFilters.challenges && mapFilters.challenges.length > 0) {
    const chosen = mapChallengeFilterItems(route.gymName).filter(i => mapFilters.challenges.includes(i.id));
    const teile = [chosen.filter(i => i.type !== 'list'), chosen.filter(i => i.type === 'list')].filter(t => t.length);
    if (!teile.length || teile.some(t => !t.some(item => routeMatchesMapChallenge(route, item)))) return false;
  }

  // 6. Sterne Bewertung
  const routeRating = routeFilterRating(route);   // Community-/Partnerhallen: Ø aller Nutzer*innen, sonst die eigene
  if (mapFilters.minRating > 0 && routeRating < mapFilters.minRating) {
    return false;
  }

  return true;
}

export function renderMapPins(gymName) {
  const layer = document.getElementById('map-pins-layer');
  if (!layer) return;
  layer.innerHTML = '';
  requestAnimationFrame(() => mapPinsClipUpdate(true));   // Pins außerhalb eines beschnittenen Fensters ausblenden
  applySectorInclines();

  if (mapHeatView && mapHeatView.gym !== gymName) endMapHeatView(true);
  if (mapHeatView && !builderActive && !mapEditMode) { renderMapHeatPins(gymName, layer); return; }
  updateMapHeatViewUI();
  if (mapSessionView && mapSessionView.gym !== gymName) endMapSessionView(true);
  if (mapSessionView && !builderActive && !mapEditMode) { renderMapSessionPins(gymName, layer); return; }
  updateMapSessionViewUI();
  // Social Tab: Aktivität einer Person/Kleingruppe (social.js), aufgebaut wie die Session-Ansicht
  if (SOC.view && SOC.view.gym !== gymName) socEndView(true);
  if (SOC.view && !builderActive && !mapEditMode) { renderSocialViewPins(gymName, layer); return; }
  socRenderViewUi();

  // Partnerhallen: Routen an Wänden "wird umgeschraubt" sind für Nutzer*innen ausgeblendet
  let filteredRoutes = mapRoutes.filter(r => r.gymName === gymName && !routeHiddenBySectorStatus(r, gymName));

  // Challenge-Auswahl stammt aus einer anderen Halle (Wechsel ohne onMapGymChange): verwerfen und neu laden
  if (mapFilters.challenges?.length && mapChallengeFilter.key !== (currentAuthUser && scales[gymName]?.db_id ? `${currentAuthUser.id}|${scales[gymName].db_id}` : null)) {
    loadMapChallengeFilter();
  }

  pruneMapGoalFilter(gymName);   // Ziel-Auswahl einer anderen Halle bzw. beendete Ziele verwerfen

  // Statistik-Modus: Filter ruhen, damit alle gefragten Routen zu sehen sind
  if (mapStatMode && (mapStatMode.gym !== gymName || builderActive || mapEditMode)) smEnde(true);

  // FILTERING ANWENDEN
  if (hasActiveMapFilters() && !mapStatMode) filteredRoutes = filteredRoutes.filter(routePassesMapFilters);

  // Ebenen: Treffer je Ebene zählen (Ebenen-FAB), gezeigt wird nur die aktive Ebene – Karte wie Routenliste
  updateMapLevelCounts(filteredRoutes);
  const curLevel = activeMapLevel(gymName);
  filteredRoutes = filteredRoutes.filter(r => routeLevel(r) === curLevel);

  const isDetailed = mapPinsDetailed();
  assignMapLastDetailed(isDetailed);
  applyPinSizeVar(isDetailed);

  // Auswahl nur für sichtbare Routen behalten (z. B. nach Filteränderung)
  if (mapSelectedRoutes.size) {
    const vis = new Set(filteredRoutes.map(r => String(r.id)));
    [...mapSelectedRoutes].forEach(id => { if (!vis.has(id)) mapSelectedRoutes.delete(id); });
  }

  // Feste Stapelreihenfolge bei Überlappung (später gezeichnet = oben): geschaffte Routen unten, offene/Projekte darüber;
  // innerhalb davon liegt die neueste Route (Schraubdatum, sonst Anlegedatum) oben. Die Routenliste behält ihre eigene Sortierung.
  // Gradbereich festgesetzt (navigation.js): Routen außerhalb grau, ganz unten und nicht in der Routenliste
  const lockedOut = new Set(filteredRoutes.filter(r => mapStatMode ? !smZiel(r) : routeOutsideLevelLock(r, gymName)).map(r => String(r.id)));
  // Wand als „Routen veraltet“ markiert (hallenplan.js): Punkte abgeblendet, bleiben aber antippbar
  const outdated = new Set(filteredRoutes.filter(r => routeInOutdatedSector(r, gymName)).map(r => String(r.id)));
  const stackRank = r => lockedOut.has(String(r.id)) ? -1 : isTopStatus(r.interaction?.status || 'open') ? 0 : 1;
  const stackOrder = filteredRoutes.slice().sort((a, b) =>
    stackRank(a) - stackRank(b) || routeHangStartTs(a) - routeHangStartTs(b) || String(a.id).localeCompare(String(b.id)));

  stackOrder.forEach(route => {
    const pin = document.createElement('div');
    const colorHex = holdColorBg(route.holdColor);
    const isLight = holdColorIsLight(route.holdColor);
    
    let statusEmoji = '📍';
    const status = smVorschau(route) || mriSavedStatus(route);   // auch, was gerade noch im Hintergrund speichert
    if (status === 'project') statusEmoji = '🎯';
    if (status === 'attempted') statusEmoji = '🔼';
    if (status === 'topped') statusEmoji = '🏆';
    if (status === 'flashed') statusEmoji = '⚡';

    pin.style.left = `${route.posX}%`;
    pin.style.top = `${route.posY}%`;
    pin.style.background = colorHex;
    pin.dataset.routeId = route.id;

    // Gegen-Skalierung per CSS-Variable (--pin-s): Pins bleiben beim Zoomen gleich tippbar, ohne neu gezeichnet zu werden

    if (isDetailed) {
      // HERANGEZOOMT: Detaillierte Ansicht mit reiner Zahl (ohne "L" Präfix)
      pin.className = 'absolute w-7 h-7 -ml-3.5 -mt-3.5 rounded-full flex items-center justify-center font-bold text-[10px] cursor-pointer pointer-events-auto';
      pin.style.boxShadow = '0 2px 5px rgba(0,0,0,0.4)';
      pin.style.color = isLight ? '#1c1c1e' : '#ffffff';
      pin.style.transform = 'scale(calc(var(--pin-s, 1) * var(--pin-f, 1)))';
      
      // Reine Zahlenanzeige (Entfernt "Level " oder ein führendes "L")
      const cleanGrade = route.grade ? route.grade.replace(/^Level\s*/i, '').replace(/^L\b/i, '') : statusEmoji;
      pin.innerText = cleanGrade;
      if (routeIsClimb(route)) pin.className = pin.className.replace('rounded-full', 'rounded-lg');   // Kletterrouten: eckigere Pins
      if (cleanGrade.length > 3) pin.style.fontSize = '8px';
      const mark = pinStatusMarkEl(status);   // eigener Status als Abzeichen (abschaltbar im Kartenfilter)
      if (mark) pin.appendChild(mark);
      const cam = routeBetaList(route).length ? pinBetaMarkEl() : null;   // Beta-Video hinterlegt (abschaltbar im Kartenfilter)
      if (cam) pin.appendChild(cam);
      const chMark = currentAuthUser ? chRouteMarkState(route) : null;   // laufende Challenge: orange = fehlt noch, grau = geschafft (abschaltbar)
      const flag = chMark ? pinChallengeMarkEl(chMark === 'done') : null;
      if (flag) pin.appendChild(flag);
      const listMark = currentAuthUser ? rlPinMarkEl(route) : null;   // auf der Karte markierte Routenliste: Lime-Abzeichen unten links
      if (listMark) pin.appendChild(listMark);
    } else {
      // HERAUSGEZOOMT: Dezente farbige Punkte
      // Kleine Dots: ca. 1/3 der früheren Größe (vorher 14px -> jetzt 5px), exakt zentriert per Inline-Style
      pin.className = 'absolute rounded-full cursor-pointer pointer-events-auto';
      pin.style.width = '5px';
      pin.style.height = '5px';
      pin.style.marginLeft = '-2.5px';
      pin.style.marginTop = '-2.5px';
      pin.style.boxShadow = '0 1px 3px rgba(0,0,0,0.45)';
      pin.style.transform = 'scale(calc(var(--pin-s, 1) * var(--pin-f, 1)))';
      pin.innerText = '';
    }

    if ((CH.mapPick && CH.mapPick.picked.has(String(route.id))) || smGewaehlt(route)) {   // gewählt (Challenge, Statistik-Modus): grüner Ring, größer; als Flash gewählt: goldener
      pin.style.boxShadow = `0 0 0 2px #fff, 0 0 0 5px ${CH.mapPick?.chal ? '#ff8a1f' : smVorschau(route) === 'flashed' ? '#eab308' : '#10b981'}, 0 3px 10px rgba(0,0,0,0.55)`;
      pin.style.transform = `scale(calc(var(--pin-s, 1) * var(--pin-f, 1) * ${isDetailed ? 1.25 : 2.4}))`;
      pin.style.zIndex = '4';
    } else if (mapStatMode && smZiel(route) && !isDetailed) {   // Statistik-Modus: gefragte Route in der Übersicht
      pin.style.boxShadow = '0 0 0 1px #fff, 0 1px 4px rgba(0,0,0,0.6)';
      pin.style.transform = 'scale(calc(var(--pin-s, 1) * var(--pin-f, 1) * 1.5))';
      pin.style.zIndex = '3';
    } else if (mapSelectedRoutes.has(String(route.id))) {   // markierte Route: roter Ring, größer
      pin.style.boxShadow = '0 0 0 2px #fff, 0 0 0 4px #ef4444, 0 3px 8px rgba(0,0,0,0.55)';
      pin.style.transform = `scale(calc(var(--pin-s, 1) * var(--pin-f, 1) * ${isDetailed ? 1.25 : 2.4}))`;
      pin.style.zIndex = '4';
    } else if (mapHighlightRouteId === String(route.id)) {   // aus der Routenliste angesprungen: Akzent-Ring
      pin.style.boxShadow = '0 0 0 2px #fff, 0 0 0 5px rgb(var(--ac-500)), 0 3px 10px rgba(0,0,0,0.55)';
      pin.style.transform = `scale(calc(var(--pin-s, 1) * var(--pin-f, 1) * ${isDetailed ? 1.3 : 2.6}))`;
      pin.style.zIndex = '5';
    }

    pin.title = `${climbGradeWithScale(route)} (${holdColorLabel(route.holdColor)}) - Status: ${(STATUS_LABELS[status] || status).replace(/^\S+\s+/, '')}` + routeTagsPlain(route);

    if (builderActive) { pin.style.pointerEvents = 'none'; pin.style.opacity = '0.45'; }
    else if (lockedOut.has(String(route.id)) && !(CH.mapPick && CH.mapPick.picked.has(String(route.id)))) pin.classList.add('pin-locked');
    else if (outdated.has(String(route.id))) { pin.classList.add('pin-veraltet'); pin.title += ' · Wand als „Routen veraltet“ markiert'; }

    pin.onclick = (e) => {
      e.stopPropagation();
      if (mapGestureMoved) { assignMapGestureMoved(false); return; } // Karte wurde gezogen, kein Tipp
      if (mapStatMode) { smTap(route.id); return; }
      if (CH.mapPick) { chMapPickTap(route.id); return; }   // Routen für eine Challenge auswählen
      if (inRouteBuildMode() && mapSelectedRoutes.size > 0) { toggleRouteSelected(route.id); return; }   // Auswahl aktiv: Tippen markiert/entmarkiert
      if (inRouteBuildMode()) { openMapRouteModal(route); return; }   // Baumodus: direkt Bearbeiten-Dialog
      if (quickOn()) { quickOpen(route.id, pin); return; }   // Quick Mode (js/schnell.js), Halten öffnet die Routenkarte
      openMapInteractionModal(route.id);
    };

    layer.appendChild(pin);
  });

  // Liste der sichtbaren Routen aktualisieren
  updateMapRouteList(lockedOut.size ? filteredRoutes.filter(r => !lockedOut.has(String(r.id))) : filteredRoutes);
  updateMapSelectionUI();
  updateMapPinTapMode();
}

// Versehentliche Routentipps vermeiden: In der Übersicht (kleine Punkte) gehört ein Tipp dem Sektor – er zoomt
// hinein. Antippbar sind die Routen ab der Detail-Zoomstufe oder sobald ein Sektor herangezoomt ist (große Wände
// erreichen die Detailstufe beim Heranzoomen nicht immer). Ausnahmen: Routen-Setzen/Baumodus (Verschieben,
// Markieren) und Hallen ohne Sektoren (nur Plan-Bild – dort gäbe es nichts zum Heranzoomen).
// Die Routenliste bleibt immer antippbar.
export function updateMapPinTapMode() {
  const layer = mapEl('map-pins-layer');
  if (!layer) return;
  let passive = !mapSessionView && !mapHeatView && !builderActive && !mapEditMode && !mapPinsDetailed() && mapFocusedSectorId == null;
  if (passive) {
    const L = getMapLayout(getMapGymName());
    passive = !!(L && L.sectors && L.sectors.length);
  }
  layer.classList.toggle('pins-passive', passive);
}

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
export function builderSetPinZoomPct(v) { builderSetPinZoom(v / 100, true); }
export function builderSetLabelZoomPct(v) { builderSetLabelZoom(v / 100, true); }
