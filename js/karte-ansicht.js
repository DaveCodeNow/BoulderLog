/* Boulderlytics – Hallenkarte: Zoom & Pan, Eingabe (Maus/Touch/Stift), Drag & Drop, Fenster-Zuschnitt, Zeichnen.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './navigation.js'; // Ladereihenfolge: dieses Modul läuft direkt nach navigation.js
import { supabaseClient } from './supabase-start.js';
import { hitSector, pointInPolygon, polygonCentroid, snapRoutePosition } from './helfer.js';
import { DEFAULT_SECTOR_FILL, LIGHT_SECTOR_STROKE, MAP_LONGPRESS_MS, MAP_SIDE_MARGIN, MAP_WIN_MAX, MAP_WIN_MIN,
  MAP_WIN_PX_MIN, MAP_ZOOM_THRESHOLD, SECTOR_STATUS_LABELS, activeLevelPlan, activeMapLevel, assignBuilderOverlayZoom,
  assignMapAnimId, assignMapAnimating, assignMapFocusedSectorId, assignMapFrameDrag, assignMapGesture,
  assignMapGestureMoved, assignMapLastDetailed, assignMapLongPressTimer, assignMapRouteDrag, assignMapSpaceDown,
  assignMapStageSize, assignMapView, assignMapViewGym, assignMapWin, assignMapZoomScale, builderActive, builderDraft,
  builderLayout, builderOverlayZoom, builderPanelOpen, builderSel, builderShowPlan, builderTool, currentAuthUser,
  freshAuthUser, getMapSettingsLayout, levelLayoutOf, loadStorage, mapAnimId, mapAnimating, mapEditMode, mapFrameDrag,
  mapGesture, mapLastDetailed, mapLayouts, mapLongPressTimer, mapPointers, mapRouteDrag, mapRoutes, mapSelectedRoutes,
  mapSpaceDown, mapStageSize, mapView, mapWin, mapZoomScale, matFill, routeLevel, saveStorage, scales,
  sectorDiscipline, themedFill } from './kern.js';
import { currentTab, updateFilterResetFabUI, updateMapEditModeUI, updateMapLevelUI,
  updateMapPartnerLogo } from './navigation.js';
import { KC, kcBasis, kcDomSpaeter, kcInit, kcModusPruefen, kcMorph, kcTausch,
  kcZeichnenBald } from './karte-canvas.js';
import { builderCancelDraft, builderClearPreview, builderDeleteVertex, builderDragVertex, builderDrawHold,
  builderEditTap, builderEndVertexDrag, builderFinishDraft, builderPlacePoint, builderSelectedPolygon,
  builderUpdatePreview, onBuilderHandleDown, renderBuilderOverlay, renderMapPins, scheduleBuilderRender,
  updateMapPinTapMode } from './karte-bau.js';
import { lupeWeg } from './lupe.js';
import { zsTipp } from './zauberstab.js';
import { bvVor, bvZurueck } from './bauhilfen.js';
import { pzAnzeige } from './planschnitt.js';
import { bnTipp } from './benennen.js';
import { closeBuilderPanel, renderBuilderContext } from './baumenue.js';
import { askDeleteSectorRoutes, escapeHtmlText, inRouteBuildMode, toggleRouteSelected,
  vibrateShort } from './routen.js';
import { updateMapEmptyState, updateMapOnboarding } from './startseite.js';
import { getSectorStatus, routeHiddenBySectorStatus } from './hallenplan.js';
import { isTopStatus, statTok } from './statistik-basis.js';
import { socOnMapView } from './social.js';
import { pinListMarkHtml, rlOnMapView } from './listen.js';
import { zurueckSichtbar } from './zurueck.js';
// ---------- Ende Importe ----------

// =====================================================================
// HALLENKARTE: ANSICHT, ZOOM & PAN
// Die "Bühne" (map-transform-layer) wird per translate/scale um einen frei wählbaren Punkt gezoomt.
// Es gibt keine harten Ränder mehr: die Karte lässt sich weit über ihre Kanten hinaus schieben und zoomen.
// =====================================================================
export const mapEl = id => document.getElementById(id);
export const round1 = v => Math.round(v * 10) / 10;
export const clampPt = p => ({ x: Math.min(100, Math.max(0, p.x)), y: Math.min(100, Math.max(0, p.y)) });

export function getMapGymName() {
  return mapEl('map-gym-select')?.value || Object.keys(scales)[0] || '';
}

export function getMapContainerSize() {
  const c = mapEl('map-container');
  return { w: c ? c.clientWidth : 0, h: c ? c.clientHeight : 0 };
}

export function getPlanAspect(gym) {
  const img = mapEl('map-img-display');
  if (activeLevelPlan(gym) && img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
    return img.naturalWidth / img.naturalHeight;
  }
  return 0.75;
}

export function getRawAspect(gym) {   // Breite : Höhe, wie gezeichnet
  if (builderActive && builderLayout && builderLayout.aspect) return builderLayout.aspect;
  const saved = getMapLayout(gym);
  if (saved && saved.aspect) return saved.aspect;
  return getPlanAspect(gym);
}
export function getStageAspect(gym) { const a = getRawAspect(gym); return mapDreh ? 1 / a : a; }

// ---------- Breite Hallen im Hochformat um 90° gedreht zeigen (27.12.2026) ----------
// Nur die Anzeige: gespeicherte Koordinaten bleiben, der Baumodus zeigt die Halle immer wie gezeichnet, Schrift bleibt gerade.
// Karten-Prozent → Bühne: mapOrt; zurück: clientToMap. Alles, was etwas auf die Bühne legt, geht über mapOrt/pinOrt.
export let mapDreh = false;
export let mapMehr = 1;   // so viel größer als im früheren Kartenfenster steht die Halle jetzt da (Zoomschwellen, getPinZoomThreshold)
export const mapOrt = (x, y) => mapDreh ? [100 - y, x] : [x, y];
export function pinOrt(el, x, y) { const [l, t] = mapOrt(Number(x), Number(y)); el.style.left = l + '%'; el.style.top = t + '%'; }
// Was eingepasst wird (Anteile der Bühne): außerhalb des Baumodus nur die gezeichneten Wände und Matten, ohne leeren Rand.
// Schneidet der gespeicherte Zuschnitt (viewport.c) Teile der Halle weg, gilt weiter er.
export let mapBox = { x0: 0, x1: 1, y0: 0, y1: 1, frei: false };
export function mapDrehPruefen(gym) {
  mapDreh = false; mapMehr = 1; mapBox = { x0: 0, x1: 1, y0: 0, y1: 1, frei: false };
  const L = getMapLayout(gym);
  if (builderActive || !layoutHasShapes(L)) return;
  const pts = [...(L.mats || []), ...(L.sectors || [])].flatMap(f => f.points);
  const xs = pts.map(p => p[0] / 100), ys = pts.map(p => p[1] / 100);
  const b = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }, c = L.viewport?.c;
  const frei = b.x1 - b.x0 > .02 && b.y1 - b.y0 > .02 && !(Array.isArray(c) && (c[0] > b.x0 + .01 || c[1] < b.x1 - .01 || c[2] > b.y0 + .01 || c[3] < b.y1 - .01));
  const D = getDefaultMapWin(), alt = getBuilderMapWin(), roh = getRawAspect(gym);
  const w = frei ? (b.x1 - b.x0) * roh : roh, h = frei ? b.y1 - b.y0 : 1;   // Maße in „Hallenhöhen“
  // Nur drehen, wenn es sich deutlich lohnt
  mapDreh = w > h && D.h > D.w && Math.min(D.w / h, D.h / w) > Math.min(D.w / w, D.h / h) * 1.35;
  mapMehr = Math.max(1, (mapDreh ? Math.min(D.w / h, D.h / w) : Math.min(D.w / w, D.h / h)) / Math.min(alt.h, alt.w / roh));
  if (frei) mapBox = mapDreh ? { x0: 1 - b.y1, x1: 1 - b.y0, y0: b.x0, y1: b.x1, frei } : { ...b, frei };
}

// Standard-Fenstergröße (unabhängig von einer eigenen Zuschnitt-Größe): alles zwischen oberer Leiste und unteren Knöpfen.
// Im Baumodus wie früher kleiner (freie Ränder zum Schieben, Platz für die Werkzeuge)
export const MAP_OBEN = 68, MAP_UNTEN = 80;
export function getDefaultMapWin() {
  if (builderActive) return getBuilderMapWin();
  const wrap = mapEl('map-container-wrap');
  const P = wrap ? wrap.clientWidth : 0;
  return { w: Math.max(P, 200), h: Math.max(Math.round(getVisibleArea().h - MAP_OBEN - MAP_UNTEN), 260), P };
}
export function getBuilderMapWin() {
  const wrap = mapEl('map-container-wrap');
  const P = wrap ? wrap.clientWidth : 0;
  const w = Math.round(Math.min(Math.max(P - 2 * MAP_SIDE_MARGIN, 200), 420));
  const h = Math.round(Math.min(Math.max(window.innerHeight * 0.55, 340), 600));
  return { w, h, P };
}

// Lage der eingepassten Karte im Standardfenster (px) – wie in getMapFit
export function mapContentBox(D, gym) {
  const aspect = getStageAspect(gym || getMapGymName()) || 0.75;
  const Sw = D.w, Sh = D.w / aspect;
  const k0 = Math.min(D.w / Sw, D.h / Sh);
  const w = Sw * k0, h = Sh * k0;
  return { x: (D.w - w) / 2, y: (D.h - h) / 2, w, h };
}

// Zuschnitt des Fensters: Abstände (px) der vier Kanten gegenüber dem Standardfenster (positiv = größer, negativ = beschnitten).
// Gespeichert wird er relativ zur Karte selbst (viewport.c = [links, rechts, oben, unten] als Anteil der Kartenbreite/-höhe),
// damit jedes Gerät – egal welches Seitenverhältnis – denselben Kartenausschnitt zeigt.
// Ältere Zuschnitte (viewport.l/r/t/b relativ zum Standardfenster) werden weiter gelesen und beim nächsten Speichern umgewandelt.
export function getMapFrameInsets(gym) {
  const D = getDefaultMapWin();
  const L = getMapLayout(gym);
  const v = (L && L.viewport) || {};
  if (mapBox.frei) return { l: 0, r: 0, t: 0, b: 0 };
  if (Array.isArray(v.c) && v.c.length === 4 && D.w) {
    const C = mapContentBox(D, gym), c = mapDreh ? [1 - v.c[3], 1 - v.c[2], v.c[0], v.c[1]] : v.c;
    const left = C.x + c[0] * C.w, right = C.x + c[1] * C.w, top = C.y + c[2] * C.h, bottom = C.y + c[3] * C.h;
    return clampFrameInsets({ l: -left, r: right - D.w, t: -top, b: bottom - D.h }, D);
  }
  if (!builderActive) return { l: 0, r: 0, t: 0, b: 0 };   // alter Zuschnitt, relativ zum früheren Fenster: nur noch im Baumodus
  return { l: (v.l || 0) * D.w, r: (v.r || 0) * D.w, t: (v.t || 0) * D.h, b: (v.b || 0) * D.h };
}

// Abstände (px) -> gespeicherter Zuschnitt relativ zur Karte; null = Standardfenster
export function viewportFromInsets(f, D, gym) {
  if ([f.l, f.r, f.t, f.b].every(x => Math.abs(x) < 0.5)) return null;
  const C = mapContentBox(D, gym);
  const r4 = x => Math.round(x * 10000) / 10000;
  return { c: [r4((-f.l - C.x) / C.w), r4((D.w + f.r - C.x) / C.w), r4((-f.t - C.y) / C.h), r4((D.h + f.b - C.y) / C.h)] };
}

export function frameLimits(D) {
  return { maxW: Math.max(D.P, D.w), maxH: Math.max(Math.round(window.innerHeight * 1.5), D.h) };
}

// Clamp: Fensterbreite/-höhe in erlaubten Grenzen halten
export function clampFrameInsets(f, D) {
  const lim = frameLimits(D);
  const fixAxis = (a, b, base, min, max, key) => {
    let size = base + a + b;
    if (size < min) { const d = (min - size) / 2; a += d; b += d; }
    else if (size > max) { const d = (size - max) / 2; a -= d; b -= d; }
    return [a, b];
  };
  [f.l, f.r] = fixAxis(f.l, f.r, D.w, MAP_WIN_PX_MIN, lim.maxW);
  [f.t, f.b] = fixAxis(f.t, f.b, D.h, MAP_WIN_PX_MIN, lim.maxH);
  return f;
}

export function setMapFrameInsets(f) {
  if (!builderLayout) return;
  const D = getDefaultMapWin();
  f = clampFrameInsets({ ...f }, D);
  const vp = viewportFromInsets(f, D);
  if (vp) builderLayout.viewport = vp; else delete builderLayout.viewport;
  refreshMapFrame();
}

export function viewportIsDefault(v) {
  if (!v) return true;
  if (Array.isArray(v.c)) return false;
  return !v.l && !v.r && !v.t && !v.b;
}

// Größe/Position des Containers setzen (Zuschnittmaske)
export function applyMapFrame() {
  const c = mapEl('map-container');
  if (!c) return false;
  const D = getDefaultMapWin();
  if (!D.P) return false;
  const f = getMapFrameInsets();
  const H = Math.round(D.h + f.t + f.b);
  c.style.width = Math.round(D.w + f.l + f.r) + 'px';
  c.style.height = H + 'px';
  c.style.left = ((f.r - f.l) / 2) + 'px';
  // Fenster vertikal mittig im sichtbaren Bereich (zwischen Bildschirmoberkante und unterer Navigationsleiste).
  // Außerhalb des Baumodus wird das tatsächliche (zugeschnittene) Fenster zentriert; im Baumodus bleibt das
  // Standardfenster der Bezugspunkt, damit der Inhalt beim Ziehen der Fenster-Griffe nicht springt.
  const wrap = mapEl('map-container-wrap');
  const wrapTop = wrap ? wrap.getBoundingClientRect().top + window.scrollY : 0;
  const visH = getVisibleArea().h;
  const top = builderActive
    ? Math.max(0, (visH - D.h) / 2 - wrapTop) - f.t
    : Math.max(0, MAP_OBEN + (visH - MAP_OBEN - MAP_UNTEN - H) / 2 - wrapTop);
  c.style.marginTop = Math.round(top) + 'px';
  return true;
}

// Nach Änderung des Zuschnitts: Inhalt bleibt exakt wo er ist, nur der sichtbare Ausschnitt ändert sich
export function refreshMapFrame() {
  if (!layoutMapStage()) return;
  fitMapView();
  setWin(mapWin.s, mapWin.tx, mapWin.ty);
  updateFrameInfo();
}

export function layoutMapStage() {
  const stage = mapEl('map-transform-layer');
  mapDrehPruefen(getMapGymName());
  if (!applyMapFrame()) return false;
  const D = getDefaultMapWin();
  const w = D.w;
  if (!stage || !w) return false;
  const aspect = getStageAspect(getMapGymName());
  assignMapStageSize({ w, h: w / aspect });
  stage.style.width = mapStageSize.w + 'px';
  stage.style.height = mapStageSize.h + 'px';
  const lst = mapEl('map-labels-stage');
  if (lst) { lst.style.width = mapStageSize.w + 'px'; lst.style.height = mapStageSize.h + 'px'; }
  const pst = mapEl('map-pins-stage');
  if (pst) { pst.style.width = mapStageSize.w + 'px'; pst.style.height = mapStageSize.h + 'px'; }
  return true;
}

// Ausgangsansicht: Karte komplett sichtbar und zentriert
// Die Einpassung richtet sich nach dem STANDARD-Fenster – ein beschnittenes/vergrößertes Fenster skaliert den Inhalt nicht.
export function getMapFit() {
  const D = getDefaultMapWin();
  const f = getMapFrameInsets();
  const { w: Sw, h: Sh } = mapStageSize;
  if (!Sw || !Sh) return { k0: 1, x0: 0, y0: 0 };
  if (mapBox.frei) {
    const bw = (mapBox.x1 - mapBox.x0) * Sw, bh = (mapBox.y1 - mapBox.y0) * Sh, k = Math.min((D.w - 4) / bw, (D.h - 4) / bh);
    return { k0: k, x0: D.w / 2 - k * (mapBox.x0 * Sw + bw / 2), y0: D.h / 2 - k * (mapBox.y0 * Sh + bh / 2) };
  }
  const k0 = Math.min(D.w / Sw, D.h / Sh);
  return { k0, x0: f.l + (D.w - Sw * k0) / 2, y0: f.t + (D.h - Sh * k0) / 2 };
}

// Stil nur schreiben, wenn sich der Wert geändert hat (Zwischenspeicher je Element). Chrome rechnet bei jeder Änderung einer
// geerbten Variable (--pin-s …) den Stil aller Elemente darunter neu – beim reinen Verschieben ändert sich aber kein Maßstab.
export const mapStilCache = new WeakMap();
export function mapStil(el, name, val) {
  if (!el) return;
  let c = mapStilCache.get(el);
  if (!c) mapStilCache.set(el, c = {});
  if (c[name] === val) return;
  c[name] = val;
  if (name.startsWith('--')) el.style.setProperty(name, val); else el.style[name] = val;
}

// Die Karte selbst ist fest in ihr Fenster eingepasst. Zoom und Verschieben wirken auf das GANZE Kartenfenster
// (Container samt Inhalt) auf der Seite – mit festen Grenzen für Größe und Position.
// Leistung (23.12.2026, Chrome auf Android ruckelte, Firefox nicht): erst ALLE Maße lesen, dann schreiben. Vorher las die
// Funktion zwischen den Schreibvorgängen Maße (clientLeft, offsetWidth) – Chrome musste dafür mitten im Bild den Stil neu
// berechnen, dreimal je Bild. --ui-s nur noch an den vier Rahmen-Griffen statt am ganzen Kartenfenster.
export function applyMapTransform() {
  const stage = mapEl('map-transform-layer');
  const container = mapEl('map-container');
  if (!stage || !container) return;
  kcInit();
  kcModusPruefen();
  // ---- lesen ----
  // Mit Canvas (karte-canvas.js) aus dem Zwischenspeicher: Maße lesen erzwingt bei mehreren Fingermeldungen je Bild
  // jedes Mal eine Stil-Neuberechnung; kcBasis prüft sie einmal je Bild nach
  const basis = KC.an ? kcBasis() : null;
  let bl, bt, W, H;
  if (basis) ({ bl, bt, W, H } = basis);
  else {
    const clipEl = mapEl('map-clip');
    bl = clipEl ? clipEl.clientLeft : 0; bt = clipEl ? clipEl.clientTop : 0;
    W = container.offsetWidth; H = container.offsetHeight;
  }
  const { k, x, y } = mapView;
  const { s, tx, ty } = mapWin;
  // ---- schreiben ----
  mapStil(stage, 'transform', `translate(${x}px, ${y}px) scale(${k})`);
  // Wandlinien bleiben beim Zoomen dünn (in groben Stufen, damit Chrome nicht je Bild neu rechnet)
  mapStil(mapEl('map-vector-svg'), '--lw', Math.pow(1.25, -Math.round(Math.log(s) / Math.log(1.25))).toFixed(3));
  mapStil(container, 'transformOrigin', '0 0');
  mapStil(container, 'transform', (s === 1 && tx === 0 && ty === 0) ? '' : `translate(${tx}px, ${ty}px) scale(${s})`);
  KC.prev = { tx, ty };
  assignMapZoomScale(s);

  // Routen-Pins behalten ihre bisherige Bildschirmgröße; Sektor-Namen, Griffe und Zoom-Buttons bleiben immer gleich groß
  const total = k * s;
  const labS = (1 / total).toFixed(4);
  const outerT = `translate(${x + bl}px, ${y + bt}px) scale(${k})`;   // wie die Bühne, um den Rahmen der Zuschnittmaske versetzt
  // Punkte auf der Canvas (karte-canvas.js): die unsichtbaren HTML-Punkte erst nach der Geste nachziehen
  if (KC.an) {
    kcDomSpaeter();
    kcZeichnenBald({ ox: basis.x + tx, oy: basis.y + ty, W, H, bl, bt });
  } else mapPinsStageSync(W, H, bl, bt);
  const viewZoom = document.getElementById('bld-view-zoom');   // Baumodus › Ansicht: aktuellen Zoom live anzeigen
  const vt = Math.round(s * 100) + ' %';
  if (viewZoom && viewZoom.textContent !== vt) viewZoom.textContent = vt;
  const lst = mapEl('map-labels-stage');
  if (lst) {
    mapStil(lst, 'transform', outerT);
    mapStil(lst, '--lab-s', labS);
    // Wandnamen erst ab der eingestellten Zoomstufe einblenden (weicher Übergang kurz davor)
    const lth = getLabelZoomThreshold();
    let lop = 1;
    if (lth > 0) {
      const from = lth / MAP_LABEL_FADE_BAND;
      lop = Math.min(1, Math.max(0, (s - from) / (lth - from)));
      if (builderActive) lop = Math.max(lop, 0.35);   // im Baumodus nur abgeschwächt, damit die Namen bearbeitbar bleiben
    }
    // Nur Deckkraft, nie visibility: hidden – sonst zeichnet Chrome alle Schilder erst beim Einblenden (Ruck mitten in der
    // Kamerafahrt am Handy). Jedes Schild ist eine eigene Ebene (css/stile.css) und wird nur einmal gezeichnet.
    mapStil(lst, 'opacity', lop >= 1 ? '' : lop.toFixed(3));
  }
  const uiS = (1 / s).toFixed(4);
  container.querySelectorAll('[data-frame-handle]').forEach(h => mapStil(h, '--ui-s', uiS));
  const ui = container.querySelector('[data-map-ui]');
  if (ui) { mapStil(ui, 'transformOrigin', '100% 100%'); mapStil(ui, 'transform', `scale(${uiS})`); }

  const display = mapEl('map-zoom-level-display');
  const zt = `${Math.round(s * 100)}%`;
  if (display && display.textContent !== zt) display.textContent = zt;

  // Ecken-Werkzeug: Griffe hängen von der Bildschirmgröße der Kanten ab (○ erst bei langen Kanten)
  if (builderActive && ((builderTool === 'edit' && builderSel) || builderDraft) && builderOverlayZoom !== total) { assignBuilderOverlayZoom(total); scheduleBuilderRender(); }

  const detailed = mapPinsDetailed(s);
  if (detailed !== mapLastDetailed && !mapAnimating) {
    mapPinsWechseln(detailed);
  }
  updateMapPinTapMode();
  namenSpaeter();
}

export function mapPinsWechseln(detailed) {
  assignMapLastDetailed(detailed);
  mapPinMorphStart(detailed);   // weicher Übergang statt plötzlichem Umspringen
  if (!kcTausch(detailed)) renderMapPins(getMapGymName());   // Canvas: vorgebaute Punkte einsetzen statt neu bauen
}

// Bildschirmgröße der Routenpunkte je Fenster-Zoom (1 = Standard): wachsen etwas mit, ab s = 1/0,65 nicht mehr
export function mapPinApparent(s) { return Math.max(0.75, s / Math.max(1, s * 0.65)); }

// Ebene der HTML-Routenpunkte (und Baumodus-Griffe) an Zoom und Lage anpassen. Mit Canvas (karte-canvas.js) erst nach
// der Geste – die HTML-Punkte sind dann unsichtbar und dienen nur noch dem Antippen.
export function mapPinsStageSync(w, h, bl, bt) {
  const pst = mapEl('map-pins-stage'), c = mapEl('map-container');
  if (!pst || !c) return;
  if (bl == null) { const clipEl = mapEl('map-clip'); bl = clipEl ? clipEl.clientLeft : 0; bt = clipEl ? clipEl.clientTop : 0; }
  const { k, x, y } = mapView, { s } = mapWin, total = k * s;
  mapStil(pst, 'transform', `translate(${x + bl}px, ${y + bt}px) scale(${k})`);
  mapStil(pst, '--pin-s', (mapPinApparent(s) / total).toFixed(4));
  mapStil(pst, '--lab-s', (1 / total).toFixed(4));
  mapPinsClipUpdate(false, w ?? c.offsetWidth, h ?? c.offsetHeight);
}

// Pins liegen außerhalb der Zuschnittmaske: Pins, deren Mittelpunkt außerhalb des Kartenfensters liegt (beschnittenes
// Fenster), ausblenden. Pins am Rand bleiben ganz sichtbar und ragen über den Rand hinaus.
export let mapPinsClipKey = '';
export function mapPinsClipUpdate(force, w, h) {
  const layer = mapEl('map-pins-layer'), c = mapEl('map-container');
  if (!layer || !c) return;
  // Maße kommen aus applyMapTransform (dort vor dem Schreiben gelesen) – hier lesen erzwänge eine Stil-Neuberechnung
  const W = w ?? c.offsetWidth, H = h ?? c.offsetHeight, { w: Sw, h: Sh } = mapStageSize, { k, x, y } = mapView;
  const key = [W, H, Sw, Sh, k, x, y, layer.childElementCount].join('|');
  if (!force && key === mapPinsClipKey) return;
  mapPinsClipKey = key;
  if (!W || !H || !Sw || !Sh) return;
  const eps = 0.5;
  for (const el of layer.children) {
    const l = parseFloat(el.style.left), t = parseFloat(el.style.top);
    if (!Number.isFinite(l) || !Number.isFinite(t)) continue;
    const px = x + k * Sw * l / 100, py = y + k * Sh * t / 100;
    const out = px < -eps || py < -eps || px > W + eps || py > H + eps;
    el.style.visibility = out ? 'hidden' : '';
  }
}

// Karteninhalt: immer komplett eingepasst im Fenster
export function fitMapView() {
  if (!layoutMapStage()) return;
  const f = getMapFit();
  assignMapView({ k: f.k0, x: f.x0, y: f.y0 });
  applyMapTransform();
}

// Ausgangsposition des Fensters im Seitenfluss (ohne Zoom/Verschiebung), in Bildschirmkoordinaten
export function getWinBase() {
  const c = mapEl('map-container');
  const r = c.getBoundingClientRect();
  return { x: r.left - mapWin.tx, y: r.top - mapWin.ty, w: c.offsetWidth, h: c.offsetHeight };
}

// Sichtbarer Bildschirmbereich (ohne die untere Navigationsleiste)
export function getVisibleArea() {
  const nav = document.getElementById('bottom-nav');
  return { w: document.documentElement.clientWidth, h: window.innerHeight - (nav ? nav.offsetHeight : 0) };
}

// Setzt Größe (s) und Verschiebung (tx, ty) des Fensters – mit strikten Grenzen:
//  - Größe zwischen MAP_WIN_MIN und MAP_WIN_MAX
//  - Fenster bleibt im sichtbaren Bereich: kleiner als der Bildschirm => komplett darin, größer => frei verschiebbar, jeder Randpunkt lässt sich mittig zeigen
export function clampWin(s, tx, ty) {
  s = Math.min(Math.max(s, MAP_WIN_MIN), MAP_WIN_MAX);
  const base = getWinBase();
  const A = getVisibleArea();
  const W = base.w * s, H = base.h * s;
  const px = base.x + tx, py = base.y + ty;
  // Kleiner als der Bildschirm: komplett im Bild halten.
  // Größer als der Bildschirm: frei verschiebbar, bis JEDER Punkt des Fensters (auch die Ränder) in der Bildschirmmitte liegen kann.
  const cx = W <= A.w ? Math.min(Math.max(px, 0), A.w - W) : Math.min(Math.max(px, A.w / 2 - W), A.w / 2);
  const cy = H <= A.h ? Math.min(Math.max(py, 0), A.h - H) : Math.min(Math.max(py, A.h / 2 - H), A.h * .78);   // oben mehr Luft: Routen an der Oberkante bleiben unter der Routenkarte sichtbar
  return { s, tx: cx - base.x, ty: cy - base.y };
}
export function setWin(s, tx, ty) {
  const c = mapEl('map-container');
  if (!c || !c.offsetWidth) return;
  assignMapWin(clampWin(s, tx, ty));
  applyMapTransform();
}

// Kamerafahrt (Sektor antippen, Zurücksetzen, Zoom-Knöpfe). Das Ziel wird vorab begrenzt; unterwegs
// gelten keine Grenzen – deren Wechsel („im Bild halten“ ↔ „frei verschiebbar“) ließ die Bahn sonst knicken
// und die Kamera am Ende in die Position rutschen. Bezugspunkt ist der Kartenpunkt in der Bildschirmmitte der
// stärker gezoomten Ansicht (beim Sektor dessen Mitte): Er gleitet gleichmäßig auf gerader Linie, während
// der Zoom logarithmisch (gleichmäßig empfunden) wächst. Würde man stattdessen die Verschiebung linear
// mitlaufen lassen, schösse der Punkt zum Ende hin hinein (der Maßstab wächst dort am schnellsten).
// Die Routenpunkte wechseln groß erst nach der Fahrt (mapAnimating), damit nichts ruckelt. Klein werden sie dagegen gleich zu
// Beginn, während die Kamera noch langsam anfährt – sonst liegt beim Herauszoomen die ganze Karte voll großer Punkte (Nutzer*in 26.12.2026).
export const MAP_EASE = {
  out: t => 1 - Math.pow(1 - t, 3),
  inOut: t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
};
export function animateWin(s, tx, ty, ms = 460, ease = 'inOut') {
  stopMapAnim(true);
  const c = mapEl('map-container');
  if (!c || !c.offsetWidth) return;
  const from = { ...mapWin };
  const to = clampWin(s, tx, ty);
  // Bezugspunkt (Container-Koordinaten): die Bildschirmmitte der stärker gezoomten Ansicht – beim Hineinzoomen
  // die des Ziels (Sektor), beim Herauszoomen die des Starts. So läuft Herauszoomen genau rückwärts wie
  // Hineinzoomen; mit der Kartenmitte als Bezug (bei starkem Zoom weit außerhalb des Bildschirms) schoss der
  // gerade betrachtete Sektor sonst gleich zu Beginn zur Seite weg.
  const A = getVisibleArea(), base = getWinBase();
  const ref = to.s >= from.s ? to : from;
  const lx = (A.w / 2 - base.x - ref.tx) / ref.s, ly = (A.h / 2 - base.y - ref.ty) / ref.s;
  const p0x = from.tx + from.s * lx, p0y = from.ty + from.s * ly;   // Bildschirmlage (relativ zu base) am Start …
  const p1x = to.tx + to.s * lx, p1y = to.ty + to.s * ly;           // … und am Ziel
  const fn = MAP_EASE[ease] || MAP_EASE.inOut;
  const t0 = performance.now();
  assignMapAnimating(true);
  mapFahrtKlein = !mapPinsDetailed(to.s);
  if (mapFahrtKlein && mapLastDetailed) mapPinsWechseln(false);
  const step = (now) => {
    const t = Math.min(1, (now - t0) / ms);
    if (t >= 1) { assignMapAnimating(false); assignMapAnimId(null); assignMapWin(to); applyMapTransform(); return; }
    const e = fn(t);
    const sc = from.s * Math.pow(to.s / from.s, e);
    assignMapWin({ s: sc, tx: p0x + (p1x - p0x) * e - sc * lx, ty: p0y + (p1y - p0y) * e - sc * ly });
    applyMapTransform();
    assignMapAnimId(requestAnimationFrame(step));
  };
  assignMapAnimId(requestAnimationFrame(step));
}
// Laufende Kamerafahrt abbrechen (z. B. weil der Finger die Karte greift). Die Karte bleibt, wo sie gerade ist,
// wird aber wieder in die Grenzen gesetzt und die Routenpunkte passen sich der Zoomstufe an.
export function stopMapAnim(keepUnclamped = false) {
  if (mapAnimId != null) cancelAnimationFrame(mapAnimId);
  assignMapAnimId(null);
  if (!mapAnimating) return;
  assignMapAnimating(false);
  if (!keepUnclamped) setWin(mapWin.s, mapWin.tx, mapWin.ty);
}

// Fenster um einen Bildschirmpunkt (Mauszeiger / Mitte der zwei Finger) vergrößern bzw. verkleinern
export function zoomWinAt(factor, fx, fy) {
  stopMapAnim();
  assignMapFocusedSectorId(null);
  const base = getWinBase();
  const sx = fx - base.x, sy = fy - base.y;
  const ns = Math.min(Math.max(mapWin.s * factor, MAP_WIN_MIN), MAP_WIN_MAX);
  const f = ns / mapWin.s;
  setWin(ns, sx - (sx - mapWin.tx) * f, sy - (sy - mapWin.ty) * f);
}

export function zoomMap(delta) {
  const base = getWinBase();
  // Zoom um die Mitte des Fensters
  const sx = (mapWin.tx + mapWin.s * base.w / 2), sy = (mapWin.ty + mapWin.s * base.h / 2);
  const ns = Math.min(Math.max(mapWin.s * (delta > 0 ? 1.35 : 1 / 1.35), MAP_WIN_MIN), MAP_WIN_MAX);
  const f = ns / mapWin.s;
  assignMapFocusedSectorId(null);
  animateWin(ns, sx - (sx - mapWin.tx) * f, sy - (sy - mapWin.ty) * f, 220, 'out');
}

export function resetMapZoom() {
  assignMapFocusedSectorId(null);
  animateWin(1, 0, 0);
}

// Bildschirmposition -> Pixel im Container (ohne Fensterskalierung) -> Karten-Prozent
export function clientToLocal(cx, cy) {
  const c = mapEl('map-container');
  const r = c.getBoundingClientRect();
  const s = c.offsetWidth ? r.width / c.offsetWidth : 1;
  return { x: (cx - r.left) / s - c.clientLeft, y: (cy - r.top) / s - c.clientTop };
}

export function clientToMap(cx, cy) {
  const l = clientToLocal(cx, cy);
  const px = (l.x - mapView.x) / mapView.k;
  const py = (l.y - mapView.y) / mapView.k;
  const u = px / mapStageSize.w * 100, v = py / mapStageSize.h * 100;
  return mapDreh ? { x: v, y: 100 - u } : { x: u, y: v };
}

// Karten-Prozent -> Pixel im Container (ohne Fensterskalierung)
export function mapToScreen(mx, my) {
  const [x, y] = mapOrt(mx, my);
  return { x: mapView.x + x / 100 * mapStageSize.w * mapView.k, y: mapView.y + y / 100 * mapStageSize.h * mapView.k };
}

// ---------- Eingabe: Maus, Touch, Stift (Pointer Events) ----------
export function setupMapZoomAndPan() {
  const container = mapEl('map-container');
  if (!container || container.dataset.zoomInitialized) return;
  container.dataset.zoomInitialized = 'true';

  container.addEventListener('wheel', (e) => {
    e.preventDefault();
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    const factor = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0018));
    zoomWinAt(factor, e.clientX, e.clientY);
  }, { passive: false });

  container.addEventListener('pointerdown', onMapPointerDown);
  window.addEventListener('pointermove', onMapPointerMove);
  window.addEventListener('pointerup', onMapPointerUp);
  window.addEventListener('pointercancel', onMapPointerUp);
  container.addEventListener('contextmenu', (e) => { if (builderActive || mapEditMode) e.preventDefault(); });

  // Griffe des Baumodus (Ecken verschieben / Kantenmitte = neue Ecke)
  const handles = mapEl('map-builder-handles');
  if (handles) handles.addEventListener('pointerdown', onBuilderHandleDown);

  window.addEventListener('keydown', onMapKeyDown);
  window.addEventListener('keyup', (e) => { if (e.code === 'Space') assignMapSpaceDown(false); });

  window.addEventListener('resize', () => {
    if (!container.offsetWidth) return;
    layoutMapStage();
    const dreh = mapDreh;
    fitMapView();
    if (dreh !== mapDreh) { assignMapWin({ s: 1, tx: 0, ty: 0 }); renderMapView(); }   // Handy gedreht: andere Ausrichtung der Halle
    setWin(mapWin.s, mapWin.tx, mapWin.ty);
    updateFrameInfo();
  });
}

export function onMapKeyDown(e) {
  const tag = (e.target && e.target.tagName) || '';
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  if (e.code === 'Space' && !typing && builderActive) { assignMapSpaceDown(true); e.preventDefault(); }
  if (!builderActive || typing || zurueckSichtbar(document.getElementById('app-dialog'))) return;   // Enter schließt sonst das Fenster und löst es gleich wieder aus
  if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) { e.preventDefault(); if (e.key.toLowerCase() === 'y' || e.shiftKey) bvVor(); else bvZurueck(); return; }
  if (e.key === 'Escape') { if (builderPanelOpen) closeBuilderPanel(); else builderCancelDraft(); }
  else if (builderPanelOpen) return;   // Tasten gelten der Seitenleiste
  else if (e.key === 'Enter') { builderFinishDraft(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { builderDeleteVertex(); e.preventDefault(); }
}

export function onMapPointerDown(e) {
  if (mapRouteDrag) return;
  if (mapEditMode && !builderActive && mapPointers.size === 0 && !(e.target.closest && e.target.closest('[data-map-ui]'))) {
    const pinEl = (e.target.closest && e.target.closest('[data-route-id]')) || findPinNear(e.clientX, e.clientY, 16);
    if (pinEl) { startRouteDrag(e, pinEl); return; }
  }
  const fh = e.target.closest && e.target.closest('[data-frame-handle]');
  if (fh && builderActive && builderTool === 'viewport') { startFrameDrag(e, fh.dataset.frameHandle); e.stopPropagation(); return; }
  if (e.target.closest('[data-map-ui]')) return;
  stopMapAnim();
  assignMapGestureMoved(false);
  mapPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (mapPointers.size === 2) {
    const pts = [...mapPointers.values()];
    assignMapGesture({
      type: 'pinch', id: null,
      dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
      mx: (pts[0].x + pts[1].x) / 2, my: (pts[0].y + pts[1].y) / 2
    });
    builderClearPreview();
    lupeWeg();
    clearTimeout(mapLongPressTimer);
    assignMapGestureMoved(true);
    return;
  }
  if (mapPointers.size > 2) return;

  const panByButton = e.pointerType === 'mouse' && (e.button === 1 || e.button === 2 || mapSpaceDown);
  const drawTool = builderActive && (builderTool === 'mat' || builderTool === 'sector' || builderTool === 'cut');
  assignMapGesture({
    type: (drawTool && !panByButton) ? 'draw' : 'pan',
    id: e.pointerId, startX: e.clientX, startY: e.clientY,
    tx0: mapWin.tx, ty0: mapWin.ty, moved: false
  });
  if (e.button === 1) e.preventDefault();
  if (mapGesture.type === 'draw') builderDrawHold(e);

  // Baumodus: langes Drücken auf einen Sektor -> alle Routen dieses Sektors löschen
  clearTimeout(mapLongPressTimer);
  if (inRouteBuildMode() && mapGesture.type === 'pan' && mapPointers.size === 1) {
    const px = e.clientX, py = e.clientY, pid = e.pointerId;
    assignMapLongPressTimer(setTimeout(() => {
      const g = mapGesture;
      if (!g || g.id !== pid || g.moved || mapPointers.size !== 1) return;
      const gym = getMapGymName();
      const sec = hitSector(clientToMap(px, py), getMapLayout(gym));
      if (!sec) return;
      g.moved = true; assignMapGestureMoved(true);   // danach kein Tipp-Klick (sonst würde eine Route angelegt)
      vibrateShort();
      askDeleteSectorRoutes(sec);
    }, MAP_LONGPRESS_MS));
  }
}

export function onMapPointerMove(e) {
  if (mapRouteDrag && mapRouteDrag.id === e.pointerId) { moveRouteDrag(e); return; }
  if (mapFrameDrag && mapFrameDrag.id === e.pointerId) { moveFrameDrag(e); return; }
  const p = mapPointers.get(e.pointerId);
  if (!p) {
    // Maus schwebt über der Karte: Vorschau der nächsten Linie im Zeichenmodus
    if (builderActive && builderDraft && !builderDraft.wand && e.pointerType === 'mouse' && e.target.closest && e.target.closest('#map-container')) {
      builderUpdatePreview(e.clientX, e.clientY);
    }
    return;
  }
  p.x = e.clientX;
  p.y = e.clientY;

  if (mapGesture && mapGesture.type === 'pinch' && mapPointers.size === 2) {
    const pts = [...mapPointers.values()];
    const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    const mx = (pts[0].x + pts[1].x) / 2;
    const my = (pts[0].y + pts[1].y) / 2;
    setWin(mapWin.s, mapWin.tx + (mx - mapGesture.mx), mapWin.ty + (my - mapGesture.my));
    if (mapGesture.dist > 0) zoomWinAt(d / mapGesture.dist, mx, my);
    mapGesture.dist = d; mapGesture.mx = mx; mapGesture.my = my;
    assignMapGestureMoved(true);
    return;
  }

  const g = mapGesture;
  if (!g || g.id !== e.pointerId) return;
  const dx = e.clientX - g.startX;
  const dy = e.clientY - g.startY;
  if (!g.moved && Math.hypot(dx, dy) > 6) g.moved = true;
  if (g.moved) clearTimeout(mapLongPressTimer);

  if (g.type === 'pan' && g.moved) {
    assignMapFocusedSectorId(null);
    assignMapGestureMoved(true);
    setWin(mapWin.s, g.tx0 + dx, g.ty0 + dy);
  } else if (g.type === 'draw') {
    builderUpdatePreview(e.clientX, e.clientY);
  } else if (g.type === 'vertex') {
    builderDragVertex(e);
  }
}

export function onMapPointerUp(e) {
  if (mapRouteDrag && mapRouteDrag.id === e.pointerId) { endRouteDrag(e, e.type === 'pointercancel'); return; }
  if (mapFrameDrag && mapFrameDrag.id === e.pointerId) { assignMapFrameDrag(null); assignMapGestureMoved(true); renderBuilderContext(); return; }
  clearTimeout(mapLongPressTimer);
  if (!mapPointers.has(e.pointerId)) return;
  mapPointers.delete(e.pointerId);
  lupeWeg();
  const g = mapGesture;

  if (g && g.type === 'pinch') {
    if (mapPointers.size < 2) {
      assignMapGesture(null);
      assignMapGestureMoved(true);
      if (mapPointers.size === 1) {
        const [id, pt] = [...mapPointers][0];
        assignMapGesture({ type: 'pan', id, startX: pt.x, startY: pt.y, tx0: mapWin.tx, ty0: mapWin.ty, moved: true });
      }
    }
    return;
  }
  if (!g || g.id !== e.pointerId) return;
  assignMapGesture(null);

  if (g.type === 'vertex') { builderEndVertexDrag(g); return; }
  if (g.type === 'draw' && e.type === 'pointercancel') { builderClearPreview(); return; }   // vom System abgebrochen: kein Punkt
  if (g.type === 'draw') { builderPlacePoint(e.clientX, e.clientY); return; }
  if (g.type === 'pan' && !g.moved && builderActive && builderTool === 'edit') { builderEditTap(e.clientX, e.clientY); }
  if (g.type === 'pan' && !g.moved && builderActive && builderTool === 'namen' && e.type !== 'pointercancel') bnTipp(e.clientX, e.clientY);
  if (g.type === 'pan' && !g.moved && builderActive && builderTool === 'wand' && e.type !== 'pointercancel') zsTipp(e.clientX, e.clientY);
}

// ---------- Routen per Drag & Drop verschieben (Routen-Setzen-Modus) ----------
// Auch ein Finger knapp neben einem kleinen Punkt greift die Route (nächste Route im Umkreis)
export function findPinNear(cx, cy, radius) {
  const layer = mapEl('map-pins-layer');
  if (!layer) return null;
  let best = null, bestD = radius;
  layer.querySelectorAll('[data-route-id]').forEach(el => {
    const r = el.getBoundingClientRect();
    const d = Math.hypot(cx - (r.left + r.width / 2), cy - (r.top + r.height / 2));
    if (d <= bestD) { bestD = d; best = el; }
  });
  return best;
}

export function startRouteDrag(e, pinEl) {
  stopMapAnim();
  assignMapGestureMoved(false);
  assignMapRouteDrag({ id: e.pointerId, el: pinEl, routeId: pinEl.dataset.routeId, x0: e.clientX, y0: e.clientY, moved: false, pending: null, left: pinEl.style.left, top: pinEl.style.top, tf: pinEl.style.transform,
                   noDrag: mapSelectedRoutes.size > 0, longPressed: false, lp: null });
  const d = mapRouteDrag;
  d.lp = setTimeout(() => {                         // langes Drücken: Route markieren
    if (mapRouteDrag !== d || d.moved) return;
    d.longPressed = true;
    vibrateShort();
    toggleRouteSelected(d.routeId, true);
  }, MAP_LONGPRESS_MS);
}

export function moveRouteDrag(e) {
  const d = mapRouteDrag;
  if (d.longPressed) return;                         // markiert: kein Verschieben mehr
  if (d.noDrag) {                                    // Auswahl aktiv: Tippen wählt aus, kein Verschieben
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 6) clearTimeout(d.lp);
    return;
  }
  if (!d.moved) {
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 6) return;
    d.moved = true;
    clearTimeout(d.lp);
    d.el.style.transform = 'scale(calc(var(--pin-s, 1) * var(--pin-f, 1) * 1.35))';
    d.el.style.zIndex = '5';
    d.el.style.filter = 'drop-shadow(0 0 6px rgba(255,255,255,0.55))';
  }
  assignMapGestureMoved(true);
  const pos = clampPt(clientToMap(e.clientX, e.clientY));
  const s = snapRoutePosition(pos, getMapLayout(getMapGymName()));
  d.pending = { x: round1(s.x), y: round1(s.y), sector: s.sector };
  pinOrt(d.el, d.pending.x, d.pending.y);
}

export async function endRouteDrag(e, cancelled) {
  const d = mapRouteDrag;
  assignMapRouteDrag(null);
  if (d) clearTimeout(d.lp);
  if (d && d.longPressed) {                         // Langdruck hat markiert: folgenden Klick unterdrücken
    assignMapGestureMoved(true);
    setTimeout(() => { assignMapGestureMoved(false); }, 350);
    return;
  }
  if (!d || !d.moved) return;                       // nur getippt: normaler Klick öffnet die Route
  assignMapGestureMoved(true);
  setTimeout(() => { assignMapGestureMoved(false); }, 80);
  const gym = getMapGymName();
  const route = mapRoutes.find(r => String(r.id) === String(d.routeId));
  if (cancelled || !route || !d.pending) { renderMapPins(gym); return; }

  const prev = { posX: route.posX, posY: route.posY, sectorName: route.sectorName };
  route.posX = d.pending.x;
  route.posY = d.pending.y;
  const zones = scales[gym]?.zones || [];
  if (d.pending.sector && d.pending.sector.name && zones.includes(d.pending.sector.name)) route.sectorName = d.pending.sector.name;
  renderMapPins(gym);

  if (currentAuthUser && route.gymId) {
    const { error } = await supabaseClient.from('gym_map_routes').update({ pos_x: route.posX, pos_y: route.posY, sector_name: route.sectorName || null }).eq('id', route.id);
    if (error) {
      alert('Die neue Position konnte nicht gespeichert werden: ' + error.message);
      Object.assign(route, prev);
      renderMapPins(gym);
    }
  } else {
    saveStorage('boulder_map_routes', mapRoutes);
  }
}

// ---------- Fenster-Zuschnitt (Baumodus, Werkzeug "Fenster") ----------
export function startFrameDrag(e, edge) {
  e.preventDefault();
  stopMapAnim();
  assignMapGestureMoved(true);
  assignMapFrameDrag({ id: e.pointerId, edge, x0: e.clientX, y0: e.clientY, f0: getMapFrameInsets(), s: mapWin.s || 1 });
}

export function moveFrameDrag(e) {
  const d = mapFrameDrag;
  const dx = (e.clientX - d.x0) / d.s, dy = (e.clientY - d.y0) / d.s;
  const f = { ...d.f0 };
  if (d.edge === 'r') f.r += dx;
  else if (d.edge === 'l') f.l -= dx;
  else if (d.edge === 'b') f.b += dy;
  else if (d.edge === 't') f.t -= dy;
  assignMapGestureMoved(true);
  setMapFrameInsets(f);
}

export function frameSizePx() {
  const D = getDefaultMapWin(), f = getMapFrameInsets();
  return { D, w: Math.round(D.w + f.l + f.r), h: Math.round(D.h + f.t + f.b) };
}

export function updateFrameInfo() {
  const info = mapEl('bld-frame-info');
  if (!info) return;
  const { D, w, h } = frameSizePx();
  info.innerText = `${w} × ${h} px  ·  ${Math.round(w / D.w * 100)} % × ${Math.round(h / D.h * 100)} %`;
  const sw = mapEl('bld-frame-w'), sh = mapEl('bld-frame-h');
  if (sw && document.activeElement !== sw) sw.value = Math.round(w / D.w * 100);
  if (sh && document.activeElement !== sh) sh.value = Math.round(h / D.h * 100);
}

// Slider: Breite wächst symmetrisch um die Mitte, Höhe nach unten
export function builderSetFrameSize(axis, pct) {
  const D = getDefaultMapWin(), f = getMapFrameInsets();
  pct = Number(pct) / 100;
  if (axis === 'w') {
    const delta = D.w * pct - (D.w + f.l + f.r);
    f.l += delta / 2; f.r += delta / 2;
  } else {
    const delta = D.h * pct - (D.h + f.t + f.b);
    f.b += delta;
  }
  setMapFrameInsets(f);
}

export function builderResetFrame() {
  if (!builderLayout) return;
  delete builderLayout.viewport;
  refreshMapFrame();
  renderBuilderContext();
}

export function updateFrameHandlesVisibility() {
  const h = mapEl('map-frame-handles');
  if (!h) return;
  const show = builderActive && builderTool === 'viewport';
  h.classList.toggle('hidden', !show);
}


// ---------- Zeichnen der Hallenkarte (Mattenbereiche unten, Sektoren darüber, Namen mittig) ----------
export function getMapLayout(gym) {
  return builderActive ? builderLayout : levelLayoutOf(mapLayouts[gym || getMapGymName()], activeMapLevel(gym || getMapGymName()));
}

export function layoutHasShapes(layout) {
  return !!(layout && ((layout.mats && layout.mats.length) || (layout.sectors && layout.sectors.length)));
}

// Ab welchem Fenster-Zoom die Routen als große Punkte mit Gradzahl erscheinen (pro Halle einstellbar)
export const MAP_PIN_ZOOM_PRESETS = { early: 1.6, late: 3.0 };
// Größe der Routenpunkte (pro Halle): Faktor auf die Standardgröße (klein 5 px, groß 28 px).
// Grenzen so gewählt, dass Punkte weder unsichtbar noch unförmig groß werden.
export const MAP_PIN_SIZE = {
  small: { min: 0.6, max: 2.4, step: 0.1, presets: [['Standard', 1], ['Groß', 1.6]] },
  large: { min: 0.7, max: 1.5, step: 0.05, presets: [['Standard', 1], ['Groß', 1.25]] }
};
export function getPinSize(kind) {
  const L = getMapSettingsLayout();
  const v = L ? Number(kind === 'large' ? L.pinSizeLarge : L.pinSizeSmall) : 0;
  const c = MAP_PIN_SIZE[kind];
  return v > 0 ? Math.min(c.max, Math.max(c.min, v)) : 1;
}
// Faktor für die gerade gezeigte Punktart als CSS-Variable – Regler wirken live, ohne Pins neu zu zeichnen
// Grundgröße (27.12.2026): große Punkte 33 px statt 43 (überdecken sich weniger, gut mit dem Daumen zu treffen), kleine kräftiger, weil die Halle größer steht
export const pinFaktor = kind => kind === 'large' ? 0.77 * getPinSize('large') : Math.min(2.2, 1.5 * getPinSize('small'));
export function applyPinSizeVar(isDetailed) {
  const layer = document.getElementById('map-pins-layer');
  if (layer) layer.style.setProperty('--pin-f', pinFaktor(isDetailed ? 'large' : 'small').toFixed(3));
}
// Große Punkte ab der Schwelle, zurück zu kleinen erst etwas darunter – kein Hin und Her, wenn man genau an der
// Schwelle zoomt (Nutzer*in 22.12.2026). Überall statt „mapZoomScale >= getPinZoomThreshold()“ benutzen.
export const MAP_PIN_HYST = 0.94;
export let mapFahrtKlein = false;   // laufende Kamerafahrt endet in der Übersicht: Punkte sind unterwegs schon klein
export function mapPinsDetailed(s = mapZoomScale) {
  if (mapAnimating && mapFahrtKlein) return false;
  const th = getPinZoomThreshold();
  return mapLastDetailed ? s >= th * MAP_PIN_HYST : s >= th;
}
// Übergang an der Schwelle: die neu gezeichneten Punkte starten in der Größe der alten und schrumpfen/wachsen auf ihre
// eigene (CSS .pin-morph, Eigenschaft „scale“ zusätzlich zum transform der Punkte). Punkte, die in Personen-/Session-
// Ansichten immer groß bleiben, tragen .pin-fest und machen nicht mit.
export let mapPinMorphTimer = 0;
export function mapPinMorphStart(grow) {
  const layer = mapEl('map-pins-layer');
  if (!layer) return;
  const r = (28 * pinFaktor('large')) / (5 * pinFaktor('small'));   // großer Punkt 28 px, kleiner 5 px (je mit Größenfaktor)
  kcMorph(grow ? 1 / r : r);   // Canvas (karte-canvas.js): gleicher Übergang
  if (KC.an) return;   // HTML-Punkte unsichtbar: kein CSS-Übergang (Variable + Neustart kosteten eine Stilrechnung aller Punkte)
  layer.style.setProperty('--pin-morph', String(grow ? 1 / r : r));
  layer.classList.remove('pin-morph');
  void layer.offsetWidth;
  layer.classList.add('pin-morph');
  clearTimeout(mapPinMorphTimer);
  mapPinMorphTimer = setTimeout(() => layer.classList.remove('pin-morph'), 320);
}
export function getPinZoomThreshold() {
  const L = getMapSettingsLayout();
  const v = L ? Number(L.pinZoom) : 0;
  return Math.max(1.1, (v > 0 ? v : MAP_ZOOM_THRESHOLD) / mapMehr);   // Halle steht außerhalb des Baumodus größer: dieselbe Wand ist früher groß genug
}

// Wandnamen im Baumodus erst ab dieser Zoomstufe voll einblenden (berechnet mit „Passend zur Halle einstellen“). Auf der normalen
// Karte immer an: dort suchen sie sich selbst freien Platz (namenOrdnen)
export const MAP_LABEL_FADE_BAND = 1.25;   // Einblenden beginnt bei Schwelle / 1.25 und ist an der Schwelle abgeschlossen
export function getLabelZoomThreshold() {
  const v = builderActive ? Number(getMapSettingsLayout()?.labelZoom) : 0;
  return v > 0 ? v : 0;
}

export function renderMapVector() {
  const svg = mapEl('map-vector-svg');
  const labels = mapEl('map-labels-layer');
  if (!svg || !labels) return;
  const layout = getMapLayout();
  if (!layoutHasShapes(layout)) { svg.innerHTML = ''; labels.innerHTML = ''; return; }

  const pts = p => p.map(q => `${q[0]},${q[1]}`).join(' ');
  // Ecken nachbearbeiten: die gewählte Form nur leicht getönt wie beim Zeichnen, alle anderen blass – der Plan darunter bleibt sichtbar
  const editFocus = builderActive && (builderTool === 'edit' || builderTool === 'namen') && !builderDraft && !!builderSelectedPolygon();
  const blass = editFocus || (builderActive && (builderTool === 'wand' || builderTool === 'cut'));   // Beschriftung im Plan muss lesbar bleiben
  const fillOf = (color, sel) => blass ? (sel ? `fill="rgb(var(--ac-500) / .14)"` : `fill="${themedFill(color)}" fill-opacity=".3"`) : `fill="${themedFill(color)}"`;
  let s = '';
  (layout.mats || []).forEach(mat => {
    const sel = builderActive && builderSel && builderSel.kind === 'mat' && builderSel.id === mat.id;
    s += `<polygon points="${pts(mat.points)}" ${fillOf(matFill(mat), sel)} stroke="${sel ? statTok('--ac-500') : document.documentElement.getAttribute('data-theme') === 'light' ? LIGHT_SECTOR_STROKE : '#6b7078'}" style="stroke-width:calc(${sel ? 2.5 : 1}px * var(--lw, 1))" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  });
  (layout.sectors || []).forEach(sec => {
    const sel = builderActive && builderSel && builderSel.kind === 'sector' && builderSel.id === sec.id;
    const secStroke = sel ? statTok('--ac-500') : document.documentElement.getAttribute('data-theme') === 'light' ? LIGHT_SECTOR_STROKE : '#6b7078';   // Light: weiße Trennlinien
    s += `<polygon points="${pts(sec.points)}"${sel && builderTool === 'namen' ? ' class="bn-leuchtet"' : ''} ${fillOf(sec.fill || DEFAULT_SECTOR_FILL, sel)} stroke="${secStroke}" style="stroke-width:calc(${sel ? 2.5 : 1}px * var(--lw, 1))" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  });
  // Partner-/Community-Hallen: Sektorstatus als Überlagerung (Umbau = gelb gestrichelt, neu = Akzentrand, veraltet = grau gepunktet)
  const statusGym = builderActive ? null : getMapGymName();
  const statusOf = sec => (statusGym && sec.name) ? getSectorStatus(statusGym, sec.name) : null;
  (layout.sectors || []).forEach(sec => {
    const st = statusOf(sec);
    if (st === 'resetting') s += `<polygon points="${pts(sec.points)}" fill="rgb(245 158 11 / .22)" stroke="rgb(251 191 36)" style="stroke-width:calc(2.5px * var(--lw, 1))" stroke-dasharray="6 4" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
    else if (st === 'new') s += `<polygon points="${pts(sec.points)}" fill="rgb(var(--ac-500) / .14)" stroke="rgb(var(--ac-400))" style="stroke-width:calc(2.5px * var(--lw, 1))" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
    else if (st === 'outdated') s += `<polygon points="${pts(sec.points)}" fill="rgb(100 116 139 / .28)" stroke="rgb(148 163 184)" style="stroke-width:calc(2.5px * var(--lw, 1))" stroke-dasharray="2 4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  });
  svg.innerHTML = mapDreh ? `<g transform="matrix(0 1 -1 0 100 0)">${s}</g>` : s;   // wie mapOrt

  // Wandnamen: kleines dunkles Schild (hell wie dunkel), durch --lab-s immer gleich groß. Innen verschiebt namenOrdnen es an eine freie Stelle
  const labelPx = (getMapSettingsLayout() || layout).labelSize === 'large' ? 16 : 12;
  const vor = namenVorsilbe();
  labels.innerHTML = (layout.sectors || []).filter(sec => sec.name).map(sec => {
    const c = polygonCentroid(sec.points), [l, t] = mapOrt(c.x, c.y);
    const st = statusOf(sec);
    const farbe = st === 'resetting' ? '#fcd34d' : st === 'outdated' ? '#cbd5e1' : st ? '#34d399' : '';
    const rand = farbe || (sectorDiscipline(layout, sec) === 'climb' ? 'rgb(56 189 248 / .7)' : 'transparent');
    // beim Neuzeichnen dort, wo der Name zuletzt stand (kein Aufflackern), sonst unsichtbar, bis namenOrdnen eine Stelle hat
    const o = !builderActive && namenZuletzt.get(vor + sec.name), start = builderActive || o ? '' : ';opacity:0';
    return `<div class="wand-name" data-wand="${escapeHtmlText(sec.name)}" data-mitte="${l} ${t}" style="left:${o ? o.u : l}%;top:${o ? o.v : t}%;font-size:${labelPx}px"><span style="border-color:${rand}${o ? `;transform:translate(${o.dx}px, ${o.dy}px)` : ''}${start}"><b data-i18n-skip>${escapeHtmlText(sec.name)}</b><em></em>${st ? `<small style="color:${farbe}">${SECTOR_STATUS_LABELS[st]}</small>` : ''}</span></div>`;
  }).join('');
  namenZaehlen();
}

// ---------- Wandnamen: geschafft/gesamt und freier Platz (27.12.2026) ----------
// Jeder Name hängt an einem Punkt SEINER Wand, mit festem kleinem Abstand in Bildschirm-px (Nutzer*in 28.12.2026: weiter weg lässt er
// sich keiner Wand zuordnen). Beim Schieben und Zoomen wandert er genau mit diesem Wandpunkt mit. Gesucht wird die Stelle rechnerisch
// für feste Zoomstufen, nicht für den Ausschnitt: einmal für kleine und einmal für große Routenpunkte – nur an dieser Schwelle darf
// ein Name wechseln: Er wandert kurz hin (Nutzer*in: besser als Aus- und Einblenden), möglichst nicht weit. Ohne freien Platz neben der Wand bleibt er weg, bis man weiter hineinzoomt.
// Im Baumodus stehen die Namen fest in der Mitte der Wand.
export function namenZaehlen() {
  const gym = getMapGymName(), ebene = activeMapLevel(gym), n = {};
  if (!builderActive) mapRoutes.forEach(r => {
    if (r.gymName !== gym || r.archivedAt || !r.sectorName || routeLevel(r) !== ebene || routeHiddenBySectorStatus(r, gym)) return;
    const z = n[r.sectorName] || (n[r.sectorName] = [0, 0]);
    z[1]++;
    if (isTopStatus(r.interaction?.status || 'open')) z[0]++;
  });
  document.querySelectorAll('#map-labels-layer > .wand-name').forEach(el => {
    const z = n[el.dataset.wand], txt = z ? `${z[0]}/${z[1]}` : '', em = el.querySelector('em');
    if (em.textContent !== txt) em.textContent = txt;
  });
  namenSpaeter();
}
export let namenTimer = 0;
export function namenSpaeter() {
  clearTimeout(namenTimer);
  namenTimer = setTimeout(namenOrdnen, 140);
}
export const namenLage = new Map();   // Halle|Ebene|Drehung|groß → { sig, orte: Wand → { u, v (Wandpunkt in %), dx, dy (px), ab (Zoomstufe) } }
export const namenZuletzt = new Map();   // Halle|Ebene|Drehung|Wand → zuletzt gezeigte Stelle
export const namenVorsilbe = () => { const gym = getMapGymName(); return `${gym}|${activeMapLevel(gym)}|${mapDreh ? 1 : 0}|`; };
export function namenOrdnen() {
  const layer = mapEl('map-labels-layer');
  if (!layer || !layer.childElementCount || !layer.offsetWidth) return;
  if (mapPointers.size || mapAnimating) { namenSpaeter(); return; }   // Geste oder Kamerafahrt läuft noch
  const alle = [...layer.children];
  if (builderActive) { alle.forEach(el => { [el.style.left, el.style.top] = el.dataset.mitte.split(' ').map(v => v + '%'); el.firstElementChild.style.opacity = el.firstElementChild.style.transform = ''; }); return; }
  // ---- lesen ----
  const { s } = mapWin, { k, x, y } = mapView, { w: Sw, h: Sh } = mapStageSize, gross = mapPinsDetailed();
  const masse = new Map(alle.map(el => [el.dataset.wand, [el.firstElementChild.offsetWidth, el.firstElementChild.offsetHeight]]));
  const gym = getMapGymName(), ebene = activeMapLevel(gym), layout = getMapLayout();
  const punkte = mapRoutes.filter(r => r.gymName === gym && !r.archivedAt && routeLevel(r) === ebene && !routeHiddenBySectorStatus(r, gym) && r.posX != null).map(r => mapOrt(Number(r.posX), Number(r.posY)));
  const vor = namenVorsilbe(), key = vor + (gross ? 1 : 0), start = gross ? getPinZoomThreshold() * MAP_PIN_HYST : 1;
  const sig = JSON.stringify([punkte.length, punkte.reduce((a, p) => a + p[0] * 7 + p[1] * 13, 0).toFixed(1), Math.round(Sw * k), Math.round(Sh * k), start, pinFaktor(gross ? 'large' : 'small'), [...masse.values()].map(m => Math.round(m[0] / 16)), layout?.sectors?.map(f => f.points)]);
  let merk = namenLage.get(key);
  if (merk?.sig !== sig) namenLage.set(key, merk = { sig, orte: new Map(), bis: 0 });
  // ---- rechnen: Stufe für Stufe (start, ×1,35, …) bis zum jetzigen Zoom; wer einen Platz hat, behält ihn ----
  const wx = Sw * k / 100, wy = Sh * k / 100;   // px je Prozent bei Zoom 1
  const flaechen = (layout?.sectors || []).map(f => ({ name: f.name, pts: f.points.map(p => mapOrt(p[0], p[1])) }));
  const hinein = (r, p, R) => { const dx = Math.max(r[0] - p[0], 0, p[0] - r[2]), dy = Math.max(r[1] - p[1], 0, p[1] - r[3]); return dx * dx + dy * dy < R * R; };
  const radius = z => mapPinApparent(z) * pinFaktor(gross ? 'large' : 'small') * (gross ? 14 : 2.5) + 3;
  const feld = (o, z, [w, h]) => { const X = o.u * wx * z + o.dx, Y = o.v * wy * z + o.dy; return [X - w / 2, Y - h / 2, X + w / 2, Y + h / 2]; };
  const kreuzt = (a, b) => a[0] < b[2] + 3 && a[2] > b[0] - 3 && a[1] < b[3] + 3 && a[3] > b[1] - 3;
  const frei = (r, z, belegt) => !belegt.some(b => kreuzt(r, b)) && !punkte.some(p => hinein(r, [p[0] * wx * z, p[1] * wy * z], radius(z)));
  const oben = getWinBase(), V = getVisibleArea(), clip = mapEl('map-clip'), ox = oben.x + (clip?.clientLeft || 0) + x, oy = oben.y + (clip?.clientTop || 0) + y;
  // In der Übersicht (Zoom 1) liegt die Karte fest im Bild: dort nichts abschneiden und nichts unter die Knöpfe legen
  const imBild = r => r[0] + ox > 4 && r[2] + ox < V.w - 4 && r[1] + oy > MAP_OBEN - 4 && r[3] + oy < V.h - 6 && !(r[3] + oy > V.h - MAP_UNTEN + 8 && r[2] + ox > V.w - 130);
  for (let z = start; z <= s * 1.001 || z === start; z *= 1.35) {
    if (z <= merk.bis) continue;
    merk.bis = z;
    const belegt = [...merk.orte].map(([n, o]) => feld(o, z, masse.get(n) || [0, 0])), R = radius(z);
    const rand = flaechen.map(f => {   // Punkte entlang des Umrisses, in px bei dieser Stufe
      const P = f.pts.map(p => [p[0] * wx * z, p[1] * wy * z]), aus = [];
      P.forEach((a, i) => { const b = P[(i + 1) % P.length], n = Math.min(12, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 14)) || 1; for (let j = 0; j < n; j++) aus.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n]); });
      return aus;
    });
    flaechen.forEach((f, i) => {
      const m = masse.get(f.name);
      if (!m || merk.orte.has(f.name)) return;
      const [w, h] = m, c = polygonCentroid(layout.sectors[i].points), [cu, cv] = mapOrt(c.x, c.y), mx = cu * wx * z, my = cv * wy * z;
      const wahl = [];
      const dazu = (px, py, dx, dy, kosten) => wahl.push([{ u: +(px / wx / z).toFixed(3), v: +(py / wy / z).toFixed(3), dx: Math.round(dx), dy: Math.round(dy) }, kosten]);
      if (pointInPolygon({ x: c.x, y: c.y }, layout.sectors[i].points)) dazu(mx, my, 0, 0, 0);
      for (const [px, py] of rand[i]) {
        const weg = Math.hypot(px - mx, py - my) * .25;   // lieber an der Mitte der Wand als an ihrem Ende
        for (const g of [4, R + 3]) for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]])
          dazu(px, py, a * (w / 2 + g * (b ? .7 : 1)), b * (h / 2 + g * (a ? .7 : 1)), g + weg + (a && b ? 6 : 0));
      }
      // Stand der Name schon irgendwo, dann möglichst dort in der Nähe bleiben
      const alt = namenZuletzt.get(vor + f.name);
      if (alt) {
        const ax = alt.u * wx * z + alt.dx, ay = alt.v * wy * z + alt.dy;
        wahl.forEach(q => { q[1] += Math.hypot(q[0].u * wx * z + q[0].dx - ax, q[0].v * wy * z + q[0].dy - ay) * .5; });
        wahl.push([{ u: alt.u, v: alt.v, dx: alt.dx, dy: alt.dy }, 0]);
      }
      wahl.sort((a, b) => a[1] - b[1]);
      // Jede fremde Wand muss deutlich weiter weg sein als die eigene, sonst lässt sich der Name nicht zuordnen
      const naechste = (r, pts) => Math.min(...pts.map(p => Math.hypot(Math.max(r[0] - p[0], 0, p[0] - r[2]), Math.max(r[1] - p[1], 0, p[1] - r[3]))));
      const gut = wahl.find(([o]) => {
        const r = feld(o, z, m);
        if ((z === 1 && !imBild(r)) || !frei(r, z, belegt)) return false;
        const eigen = naechste(r, rand[i]);
        return !flaechen.some((g, j) => j !== i && (naechste(r, rand[j]) <= eigen * 1.8 + 5));
      });
      if (!gut) return;
      merk.orte.set(f.name, { ...gut[0], ab: z });
      belegt.push(feld(gut[0], z, m));
    });
  }
  // ---- schreiben ---- (unterhalb der Stufe, für die gesucht wurde, nur zeigen, was noch frei steht)
  const da = [];
  alle.forEach(el => {
    const innen = el.firstElementChild, o = merk.orte.get(el.dataset.wand), r = o && feld(o, s, masse.get(el.dataset.wand));
    const alt = namenZuletzt.get(vor + el.dataset.wand);
    if (!o || (s < o.ab * .995 && !frei(r, s, da))) { namenZuletzt.delete(vor + el.dataset.wand); innen.style.opacity = '0'; return; }
    da.push(r);
    namenZuletzt.set(vor + el.dataset.wand, o);
    el.style.left = o.u + '%'; el.style.top = o.v + '%';
    innen.style.transform = `translate(${o.dx}px, ${o.dy}px)`; innen.style.opacity = '1';
    // Neue Stelle: von der alten dorthin wandern
    const wegX = alt ? (alt.u - o.u) * wx * s + alt.dx - o.dx : 0, wegY = alt ? (alt.v - o.v) * wy * s + alt.dy - o.dy : 0;
    if (Math.hypot(wegX, wegY) > 1) innen.animate([{ transform: `translate(${o.dx + wegX}px, ${o.dy + wegY}px)` }, { transform: innen.style.transform }], { duration: 320, easing: 'cubic-bezier(.3, 0, .2, 1)' });
  });
}

export function renderMapView() {
  setupMapZoomAndPan();
  updateMapEditModeUI();
  updateFilterResetFabUI();
  socOnMapView();   // Social-Knopf statt Challenge-Knopf in Community-Hallen (social.js)
  rlOnMapView();    // Routenlisten der Halle im Hintergrund laden (Abzeichen + Routenkarte, listen.js)

  const select = mapEl('map-gym-select');
  if (!select) return;
  const selectedGym = select.value || Object.keys(scales)[0];
  const scale = scales[selectedGym];

  const imgEl = mapEl('map-img-display');
  const noPlanMsg = mapEl('map-no-plan-msg');
  const stage = mapEl('map-transform-layer');

  const layout = getMapLayout(selectedGym);
  const hasLayout = layoutHasShapes(layout);
  const planRoh = scale ? activeLevelPlan(selectedGym) : null;
  const hasPlan = !!planRoh;
  const planSrc = hasPlan ? pzAnzeige(planRoh, layout) : null;   // zugeschnitten (planschnitt.js); null = wird gerade gerechnet
  // Der hochgeladene Plan dient als Vorlage zum Nachbauen; sobald eine Hallenkarte existiert, wird sie anstelle des Bildes gezeigt
  const showImg = !!planSrc && (builderActive ? builderShowPlan : !hasLayout);

  if (planSrc) {
    if (imgEl.dataset.src !== planSrc) { imgEl.dataset.src = planSrc; imgEl.src = planSrc; }
  } else {
    imgEl.removeAttribute('src');
    delete imgEl.dataset.src;
  }
  imgEl.classList.toggle('hidden', !showImg);
  imgEl.style.opacity = builderActive ? '0.5' : '1';
  imgEl.onload = () => {
    // Neue Ebene im Baumodus: Seitenverhältnis erst kennen, wenn ihr Plan geladen ist
    if (builderActive && builderLayout && !builderLayout.aspect) builderLayout.aspect = getPlanAspect(selectedGym);
    if (layoutMapStage()) fitMapView();
  };

  const stageVisible = hasPlan || hasLayout || builderActive;
  noPlanMsg.classList.toggle('hidden', stageVisible);
  if (!stageVisible) updateMapEmptyState(selectedGym);
  if (stage) stage.classList.toggle('hidden', !stageVisible);
  const lstage = mapEl('map-labels-stage');
  if (lstage) lstage.classList.toggle('hidden', !stageVisible);
  mapEl('map-pins-stage')?.classList.toggle('hidden', !stageVisible);

  if (layoutMapStage()) { assignMapViewGym(selectedGym); fitMapView(); }

  renderMapVector();
  renderBuilderOverlay();
  renderMapPins(selectedGym);
  mapEl('map-fab-gym-name').textContent = selectedGym || window.t('Halle wählen');
  updateMapPartnerLogo();
  updateMapLevelUI();
  updateMapOnboarding();
  mapGerendertFuer = mapRenderStand();
}

// Reiterwechsel zur Karte: ist dieselbe Halle mit denselben Daten schon aufgebaut, erst die Karte zeigen und ein Bild
// später neu aufbauen (Wände, Namen, Punkte: am Handy ~60 ms, so lange blieb vorher der alte Reiter stehen). Andere
// Halle, neue Daten, Baumodus → sofort wie bisher, damit nie etwas Veraltetes aufblitzt.
export let mapGerendertFuer = null;
export function mapRenderStand() {
  const gym = mapEl('map-gym-select')?.value || '';
  return { gym, layout: getMapLayout(gym), routes: mapRoutes, builder: builderActive, theme: document.documentElement.getAttribute('data-theme') };
}
// Start/Neuladen der Daten, während ein anderer Reiter offen ist: Karte erst in einer ruhigen Phase aufbauen (am Handy
// 30–60 ms, die sonst den Start blockieren). Öffnet man die Karte vorher, baut renderMapViewBeimWechsel sofort.
export let mapLeerlaufId = 0;
export function renderMapViewSpaeter() {
  mapGerendertFuer = null;
  const ric = window.requestIdleCallback || (f => setTimeout(f, 200));
  const id = ++mapLeerlaufId;
  ric(() => { if (id === mapLeerlaufId && currentTab !== 'map' && !mapGerendertFuer) renderMapView(); }, { timeout: 2000 });
}
export function renderMapViewBeimWechsel() {
  const a = mapGerendertFuer, b = mapRenderStand();
  if (!a || a.builder || b.builder || Object.keys(b).some(k => a[k] !== b[k])) { renderMapView(); return; }
  requestAnimationFrame(() => setTimeout(() => { if (currentTab === 'map') renderMapView(); }, 0));   // nach dem Malen
}

// ---------- Eigener Status am Routenpunkt (persönliche Anzeige-Einstellung, seit 20.12.2026) ----------
// Projekt, Versucht, Durchstiegen, Flash als kleines Abzeichen an den großen Routenpunkten (Detailansicht),
// im Kartenfilter (bis 25.12.2026: Design) je Status ein-/ausschaltbar (Nutzer*in: zu viele Zeichen machen eine volle Karte unruhig).
// Angemeldet in user_metadata.map_prefs (gilt auf allen Geräten, nur für die Person selbst sichtbar), als Gast im Browser.
export const MAP_PREFS_KEY = 'boulder_map_prefs';
// Symbole wie in der Routenkarte (Lucide: target, chevron-up, chevrons-up, zap) und in den leuchtenden Statusfarben (…-l, wie gewählte
// Status-Chips); Reihenfolge wie dort. Bewusst aus CSS-Formen (Ränder, Kreise, clip-path) statt SVG: wie die Routenpunkte
// selbst bleiben sie beim Zoomen scharf – Safari zeichnet SVG in der skalierten Kartenebene erst unscharf und lädt nach.
export const PIN_STATUS_MARKS = {
  project:   { color: 'var(--proj-l)', label: 'Projekt', parts: 2 },
  attempted: { color: '#38bdf8', label: 'Versucht', parts: 2 },
  topped:    { color: 'var(--top-l)', label: 'Durchstiegen', parts: 2 },
  flashed:   { color: 'rgb(var(--gold-l))', label: 'Flash-Begehung', parts: 2 }
};
export let mapPrefs = { statusMarks: { project: true, attempted: true, topped: true, flashed: true }, betaMarks: true, challengeMarks: true, listMarks: {} };
export let mapPrefsAccount = false;   // true = Stand stammt aus dem Konto und wird dorthin gespeichert
export function pinStatusMarkHtml(status, extraClass = '') {
  const m = PIN_STATUS_MARKS[status];
  return m ? `<span class="pin-status-mark psm-${status}${extraClass ? ' ' + extraClass : ''}" style="--c:${m.color}" aria-hidden="true">${'<i></i>'.repeat(m.parts)}</span>` : '';
}
// Beta-Video hinterlegt: Neon-Pink-Kamera-Abzeichen (abgerundetes Quadrat) unten rechts (betaMarks, Standard an; Nutzer*in 20.12.2026)
export function pinBetaMarkHtml(extraClass = '') {
  return `<span class="pin-beta-mark${extraClass ? ' ' + extraClass : ''}" aria-hidden="true"><i></i><i></i></span>`;
}
// Laufende Challenge, Route fehlt mir noch: orangefarbenes Fähnchen oben links (challengeMarks, Standard an; Nutzer*in 21.12.2026)
export function pinChallengeMarkHtml(extraClass = '') {   // extraClass 'is-done': grau, Route für die Challenge geschafft
  return `<span class="pin-chal-mark${extraClass ? ' ' + extraClass : ''}" aria-hidden="true"><i></i><i></i></span>`;
}
export function pinChallengeMarkEl(done = false) {
  if (!mapPrefs.challengeMarks) return null;
  const t = document.createElement('template');
  t.innerHTML = pinChallengeMarkHtml(done ? 'is-done' : '');
  return t.content.firstElementChild;
}
export function pinBetaMarkEl() {
  if (!mapPrefs.betaMarks) return null;
  const t = document.createElement('template');
  t.innerHTML = pinBetaMarkHtml();
  return t.content.firstElementChild;
}
// statusMarks: je Status an/aus (Standard an). Frühere Fassung (20.12.) kannte nur einen Schalter: false = alle aus.
export function mapPrefsNormalize(p) {
  const v = p && p.statusMarks, marks = {};
  Object.keys(PIN_STATUS_MARKS).forEach(st => { marks[st] = v === false ? false : !(v && typeof v === 'object' && v[st] === false); });
  // listMarks: je Halle (db_id) die auf der Karte markierte Routenliste (js/listen.js)
  const lm = p && p.listMarks && typeof p.listMarks === 'object' && !Array.isArray(p.listMarks) ? p.listMarks : {};
  // levelLocks: je Halle (db_id) festgesetzter Gradbereich { min, max } (Levelnamen; '' = keine Grenze), navigation.js
  const ll = p && p.levelLocks && typeof p.levelLocks === 'object' && !Array.isArray(p.levelLocks) ? p.levelLocks : {};
  return { statusMarks: marks, betaMarks: !(p && p.betaMarks === false), challengeMarks: !(p && p.challengeMarks === false), listMarks: lm, levelLocks: ll, quick: !!(p && p.quick === true) };
}
// Gast bzw. nach dem Abmelden: Stand dieses Browsers
export function loadGuestMapPrefs() {
  mapPrefs = mapPrefsNormalize(loadStorage(MAP_PREFS_KEY, null));
  mapPrefsAccount = false;
  renderMapDisplaySettings();
}
// Einmal je Anmeldung nach dem Laden der Konto-Daten
export async function applyMapPrefsFromAccount(nutzer = null) {
  const meta = (await (nutzer || freshAuthUser()))?.user_metadata || {};
  mapPrefs = mapPrefsNormalize(meta.map_prefs);
  mapPrefsAccount = true;
  renderMapDisplaySettings();
}
export async function setMapStatusMark(status, on) {
  if (!PIN_STATUS_MARKS[status]) return;
  await saveMapPrefs({ ...mapPrefs, statusMarks: { ...mapPrefs.statusMarks, [status]: !!on } });
}
export async function setMapBetaMarks(on) {
  await saveMapPrefs({ ...mapPrefs, betaMarks: !!on });
}
export async function setMapChallengeMarks(on) {
  await saveMapPrefs({ ...mapPrefs, challengeMarks: !!on });
}
export async function saveMapPrefs(next) {
  mapPrefs = next;
  renderMapDisplaySettings();
  const gym = getMapGymName();
  if (gym) renderMapPins(gym);
  if (currentAuthUser && mapPrefsAccount) {
    try {
      const { error } = await supabaseClient.auth.updateUser({ data: { map_prefs: mapPrefs } });
      if (error) throw error;
    } catch (e) { console.warn('Karten-Einstellung nicht im Konto gespeichert:', e); }
  } else saveStorage(MAP_PREFS_KEY, mapPrefs);
}
// Abzeichen für einen Routenpunkt (null = keins: offen oder für diesen Status ausgeschaltet)
export function pinStatusMarkEl(status) {
  if (!PIN_STATUS_MARKS[status] || !mapPrefs.statusMarks[status]) return null;
  const t = document.createElement('template');
  t.innerHTML = pinStatusMarkHtml(status);   // feste Bausteine, keine Nutzerdaten
  return t.content.firstElementChild;
}
// Kartenfilter › „Zeichen auf der Karte“: je Status eine Zeile mit Abzeichen und Schalter
export function renderMapDisplaySettings() {
  const list = document.getElementById('map-status-marks-list');
  if (!list) return;
  if (!list.childElementCount) {
    list.innerHTML = Object.entries(PIN_STATUS_MARKS).map(([st, m]) => `
      <label class="zeile cursor-pointer">
        <span class="inline-flex flex-shrink-0 w-5 justify-center">${pinStatusMarkHtml(st, 'is-legend')}</span><span class="flex-1 min-w-0 text-sm text-slate-200">${escapeHtmlText(m.label)}</span>
        <span class="relative inline-flex items-center flex-shrink-0">
          <input type="checkbox" class="sr-only peer" data-status-mark="${st}" data-on-change="setMapStatusMark('${st}', this.checked)">
          <span class="block w-9 h-5 bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></span>
        </span>
      </label>`).join('');
  }
  list.querySelectorAll('input[data-status-mark]').forEach(el => {
    const on = !!mapPrefs.statusMarks[el.dataset.statusMark];
    el.checked = on;
    el.closest('label').querySelector('.pin-status-mark').classList.toggle('opacity-40', !on);
  });
  const beta = document.getElementById('map-beta-marks');
  if (beta) {
    const legend = document.getElementById('map-beta-mark-legend');
    if (legend && !legend.childElementCount) legend.innerHTML = pinBetaMarkHtml('is-legend');
    beta.checked = !!mapPrefs.betaMarks;
    if (legend) legend.classList.toggle('opacity-40', !mapPrefs.betaMarks);
  }
  const listLegend = document.getElementById('map-list-mark-legend');
  if (listLegend && !listLegend.childElementCount) listLegend.innerHTML = pinListMarkHtml('is-legend');
  const chal = document.getElementById('map-challenge-marks');
  if (chal) {
    const legend = document.getElementById('map-challenge-mark-legend');
    if (legend && !legend.childElementCount) legend.innerHTML = pinChallengeMarkHtml('is-legend');
    chal.checked = !!mapPrefs.challengeMarks;
    if (legend) legend.classList.toggle('opacity-40', !mapPrefs.challengeMarks);
  }
}
