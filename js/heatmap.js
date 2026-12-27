/* Boulderlytics – Heatmap: wo du in der Halle kletterst (23.12.2026).
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './listen.js'; // Ladereihenfolge: dieses Modul läuft direkt nach listen.js
import { activeMapLevel, assignMapEditMode, assignMapHeatView, assignMapHighlightRouteId, assignMapLastDetailed,
  builderActive, gymLevelLayouts, holdColorBg, holdColorIsLight, mapActiveLevels, mapEditMode, mapHeatView, mapRoutes,
  mapSelectedRoutes, mapSessionView, mapStageSize, parseHoldColor, routeActivities, routeIsClimb, routeLevel,
  saveStorage, scales, uiLocale } from './kern.js';
import { closeMapPopovers, currentTab, toggleMapFilterDrawer, updateMapLevelCounts } from './navigation.js';
import { applyPinSizeVar, getMapGymName, getPlanAspect, mapEl, mapOrt, mapPinsDetailed, pinOrt, renderMapView,
  resetMapZoom } from './karte-ansicht.js';
import { renderMapPins, updateMapPinTapMode } from './karte-bau.js';
import { escapeHtmlText, jsAttrArg, updateMapRouteList, updateMapSelectionUI } from './routen.js';
import { onbGoToGym, updateMapOnboarding } from './startseite.js';
import { routeHiddenBySectorStatus } from './hallenplan.js';
import { DAY_MS } from './hallenstatistik.js';
import { endMapSessionView, mapSessionPinEl, routeByIdAny } from './projekte-sessions.js';
import { gsRerenderPart } from './statistik-basis.js';
import { gStats, gsScope, gsSeg, gsUCard } from './statistik.js';
import { SOC, socEndView } from './social.js';
// ---------- Ende Importe ----------

// =====================================================================
// Grundlage sind die eigenen Einträge in route_activities (privat): jeder Top, jeder Flash und jede Wiederholung ist
// eine Begehung mit Zeitpunkt. Ort = Position der Route auf der Karte – auch abgeschraubte Routen zählen in dem
// Zeitraum, in dem sie hingen. Zeitraum 7 / 14 / 30 Tage.
// - Hallenkarte: eigene Ansicht wie die Session-Ansicht (Leiste oben, übrige Routen ausgegraut), Leuchtflecken in
//   der Akzentfarbe unter den Routen, Zahl der Begehungen an jeder Route. Einstieg im Filter unten und aus der Statistik.
// - Statistik: Karte „Wo du kletterst“ mit Auswertung je Wandbereich und Sprung zur Heatmap.
// =====================================================================
export const HEAT_DAYS = [7, 14, 30];
export const HEAT_KINDS = new Set(['top', 'flash', 'repeat']);

// Begehungen je Route in einer Halle (gym = Hallenprofil-Name) in den letzten `days` Tagen
export function heatGroups(gym, days) {
  const since = Date.now() - days * DAY_MS;
  const by = new Map();
  for (const a of routeActivities) {
    if (!HEAT_KINDS.has(a.kind) || a.origin === 'backfill') continue;   // nachgetragen: Zeitpunkt unbekannt
    const t = Date.parse(a.at);
    if (!(t >= since)) continue;
    let g = by.get(a.routeId);
    if (!g) {
      const route = routeByIdAny(a.routeId);
      if (!route || route.gymName !== gym || !Number.isFinite(Number(route.posX)) || !Number.isFinite(Number(route.posY))) { by.set(a.routeId, null); continue; }
      g = { route, n: 0 };
      by.set(a.routeId, g);
    }
    if (g) g.n++;
  }
  return [...by.values()].filter(Boolean).sort((x, y) => y.n - x.n);
}
export const heatTotal = groups => groups.reduce((s, g) => s + g.n, 0);

// ---------- Ansicht auf der Hallenkarte ----------
export function startMapHeatView(days = 30, gym = getMapGymName()) {
  if (!gym || !scales[gym]) return;
  if (mapSessionView) endMapSessionView(true);
  if (SOC.view) socEndView(true);
  assignMapHeatView({ gym, days: HEAT_DAYS.includes(days) ? days : 30 });
  mapSelectedRoutes.clear();
  assignMapHighlightRouteId(null);
  assignMapEditMode(false);
  // Ebene mit den meisten Begehungen zeigen, falls die aktive keine hat
  const groups = heatGroups(gym, mapHeatView.days);
  const cur = activeMapLevel(gym);
  if (groups.length && !groups.some(g => routeLevel(g.route) === cur)) {
    mapActiveLevels[gym] = routeLevel(groups[0].route);
    saveStorage('boulder_map_levels', mapActiveLevels);
  }
  if (currentTab !== 'map' || getMapGymName() !== gym) onbGoToGym(gym);
  else { closeMapPopovers(); resetMapZoom(); renderMapView(); }
  updateMapOnboarding();
  renderMapHeatFilter();
}
export function endMapHeatView(skipRender) {
  if (!mapHeatView) return;
  assignMapHeatView(null);
  updateMapHeatViewUI();
  updateMapOnboarding();
  renderMapHeatFilter();
  if (!skipRender) { const g = getMapGymName(); if (g) renderMapPins(g); }
}
export function setMapHeatDays(days) {
  if (!mapHeatView) return;
  mapHeatView.days = HEAT_DAYS.includes(Number(days)) ? Number(days) : 30;
  renderMapHeatFilter();
  renderMapPins(mapHeatView.gym);
}
export function toggleMapHeatFromFilter(days) {
  if (mapHeatView && mapHeatView.days === Number(days)) { endMapHeatView(); return; }
  toggleMapFilterDrawer();
  if (mapHeatView) setMapHeatDays(days); else startMapHeatView(Number(days));
}
// Aus der Statistik: Hallenkarte mit Heatmap öffnen
export function openHeatmapOnMap(gym, days) {
  startMapHeatView(Number(days) || 30, gym);
}

// Dichtefläche (KDE, unter den Routen, zoomt mit der Karte) + Routenpunkte mit Zahl, übrige Routen ausgegraut
export function renderMapHeatPins(gymName, layer) {
  const days = mapHeatView.days;
  const groups = heatGroups(gymName, days);
  const ids = new Set(groups.map(g => String(g.route.id)));
  const cur = activeMapLevel(gymName);
  updateMapLevelCounts(groups.map(g => g.route));
  const isDetailed = mapPinsDetailed();
  assignMapLastDetailed(isDetailed);
  applyPinSizeVar(isDetailed);
  const here = groups.filter(g => routeLevel(g.route) === cur);
  const heat = mapEl('map-heat-layer');
  if (heat) {
    heat.classList.remove('hidden');
    let cv = heat.querySelector('canvas');
    if (!cv) { cv = document.createElement('canvas'); cv.className = 'absolute inset-0 w-full h-full'; heat.appendChild(cv); }
    heatKdeDraw(cv, here.map(g => { const [x, y] = mapOrt(Number(g.route.posX), Number(g.route.posY)); return { x, y, w: g.n }; }));
  }
  mapRoutes.filter(r => r.gymName === gymName && !ids.has(String(r.id)) && !routeHiddenBySectorStatus(r, gymName) && routeLevel(r) === cur)
    .forEach(r => layer.appendChild(mapSessionPinEl(r, isDetailed, {})));
  // Übersicht: kleine Punkte, damit die Flecke sichtbar bleiben; hineingezoomt Routenpunkte mit Zahl der Begehungen
  here.slice().reverse().forEach(g => layer.appendChild(heatPinEl(g.route, g.n, !mapRoutes.some(m => String(m.id) === String(g.route.id)), isDetailed)));
  updateMapRouteList(here.map(g => g.route).filter(r => mapRoutes.some(m => String(m.id) === String(r.id))));
  updateMapSelectionUI();
  updateMapPinTapMode();
  updateMapHeatViewUI();
}
// ---------- Kerndichteschätzung (KDE) ----------
// Dichte je Rasterzelle: f(x) = Σ wᵢ · exp(−‖x − pᵢ‖² / (2h²)) mit Gauß-Kern, wᵢ = Begehungen an Route i, pᵢ = ihre
// Position. Abstände in echten Proportionen der Bühne (Prozentwerte × Breite bzw. Höhe), Raster ~320 Zellen breit.
// Bandbreite h fest relativ zur Halle (HEAT_BANDWIDTH × längere Seite). 3 % war zu eng (nur Höfe um die Routen, keine
// Fläche zwischen den Wänden), 8–9 % verschmiert benachbarte Wände; 6 % gewählt (23.12.2026). Faustregeln wie
// Silverman schätzen bei über die ganze Halle verteilten Wänden eine viel zu große Bandbreite.
export const HEAT_BANDWIDTH = 0.06;
export const HEAT_GRID = 320;
export function heatKdeDraw(canvas, pts) {
  const { w: Sw, h: Sh } = mapStageSize;
  if (!Sw || !Sh) return;
  const W = HEAT_GRID, H = Math.max(1, Math.round(HEAT_GRID * Sh / Sw));
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  if (!pts.length) return;
  const cell = Sw / W;                                   // Bühnen-Pixel je Rasterzelle (quadratisch)
  const h = HEAT_BANDWIDTH * Math.max(Sw, Sh) / cell;     // Bandbreite in Rasterzellen
  const r = Math.ceil(3 * h), inv2h2 = 1 / (2 * h * h);
  const dens = new Float32Array(W * H);
  // je Punkt nur das Fenster ±3h auswerten (dahinter ist der Gauß-Kern praktisch 0)
  for (const p of pts) {
    const px = p.x / 100 * W, py = p.y / 100 * H;
    const x0 = Math.max(0, Math.floor(px - r)), x1 = Math.min(W - 1, Math.ceil(px + r));
    const y0 = Math.max(0, Math.floor(py - r)), y1 = Math.min(H - 1, Math.ceil(py + r));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - py, dy2 = dy * dy, row = y * W;
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - px;
        dens[row + x] += p.w * Math.exp(-(dx * dx + dy2) * inv2h2);
      }
    }
  }
  // Darstellung wie in GIS-Heatmaps (23.12.2026): 7 gleich breite Klassen von 0 bis zum echten Maximum (die höchste
  // Stufe gibt es nur an der dichtesten Stelle; Quantil-Klassen + Kappung verteilten Gelb über viele Wände), deckende
  // Farben mit einheitlicher Ebenen-Transparenz (CSS), dünne Linien an den Klassengrenzen, kein Beschnitt.
  // Einheit: eine einzelne Begehung erreicht an ihrer Route den Wert 1 → Werte ≈ „Begehungen im Umkreis“.
  let peak = 0;
  for (let i = 0; i < dens.length; i++) if (dens[i] > peak) peak = dens[i];
  if (!(peak > 0)) { heatLegend = null; return; }
  const K = HEAT_CLASSES;
  const thr = 0.04 * peak, vmax = peak;                 // darunter durchsichtig
  const breaks = Array.from({ length: K - 1 }, (_, k) => peak * (k + 1) / K);
  const pal = heatPaletteRgb();
  const cls = new Int8Array(W * H).fill(-1);
  for (let i = 0; i < dens.length; i++) {
    const v = dens[i];
    if (v < thr) continue;
    let c = 0; while (c < K - 1 && v >= breaks[c]) c++;
    cls[i] = c;
  }
  const img = ctx.createImageData(W, H), d = img.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, c = cls[i];
    if (c < 0) continue;
    let [r, g, b] = pal[c];
    const edge = (x > 0 && cls[i - 1] >= 0 && cls[i - 1] !== c) || (y > 0 && cls[i - W] >= 0 && cls[i - W] !== c);
    if (edge) { r *= 0.55; g *= 0.55; b *= 0.55; }        // Klassengrenze als dunkle Linie
    d[i * 4] = r; d[i * 4 + 1] = g; d[i * 4 + 2] = b; d[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // kein Beschnitt (Nutzer*in 23.12.2026): die Fläche läuft überall von selbst wellig aus
  heatLegend = { thr, breaks, vmax, colors: pal };
}
export const HEAT_CLASSES = 7;
export let heatLegend = null;          // für die Legende in der Leiste: Klassengrenzen + Farben der letzten Zeichnung
export const heatPalette = 'inferno';  // gewählt 23.12.2026; 'accent' = Stufen der Akzentfarbe (Alternative)
// inferno (matplotlib, wahrnehmungsgleich), ohne die fast schwarzen Töne am Anfang
export const HEAT_INFERNO = ['#6a176e', '#932667', '#bc3754', '#dd513a', '#f37819', '#fca50a', '#f6d746'];
export function heatPaletteRgb() {
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  if (heatPalette !== 'accent') return HEAT_INFERNO.map(hex);
  // Akzentfarbe in 7 Helligkeitsstufen: dunkel (Akzent mit Schwarz) → Akzent → hell (Akzent mit Weiß)
  const a = heatAccentRgb(), mix = (c, t, f) => c.map((v, k) => Math.round(v + (t[k] - v) * f));
  return Array.from({ length: HEAT_CLASSES }, (_, k) => {
    const s = k / (HEAT_CLASSES - 1);
    return s < 0.5 ? mix(a, [0, 0, 0], 0.7 * (1 - s / 0.5)) : mix(a, [255, 255, 255], 0.8 * (s - 0.5) / 0.5);
  });
}
// Legende: Farbstufen mit Werten (≈ Begehungen im Umkreis)
export function heatLegendHtml() {
  const L = heatLegend;
  if (!L) return '';
  const fmt = v => v >= 10 ? Math.round(v) : v >= 1 ? (Math.round(v * 2) / 2).toLocaleString(uiLocale()) : (Math.round(v * 10) / 10).toLocaleString(uiLocale());
  return `<span class="heat-legend" title="Dichte ≈ Begehungen im Umkreis">${L.colors.map(c => `<i style="background:rgb(${c.join(',')})"></i>`).join('')}</span>
    <span class="heat-legend-lbl"><span>${fmt(L.thr)}</span><span>${fmt(L.vmax)}</span></span>`;
}
// Akzentfarbe als RGB (Canvas normalisiert jede CSS-Farbangabe zu #rrggbb)
export function heatAccentRgb() {
  const c = document.createElement('canvas').getContext('2d');
  c.fillStyle = '#10b981';
  c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#10b981';
  const hex = String(c.fillStyle);
  if (/^#[0-9a-f]{6}$/i.test(hex)) return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const m = hex.match(/\d+/g);
  return m ? m.slice(0, 3).map(Number) : [16, 185, 129];
}
export function heatPinEl(route, n, gone, detailed) {
  const pin = document.createElement('div');
  const isLight = holdColorIsLight(route.holdColor);
  pinOrt(pin, route.posX, route.posY);
  if (!detailed) {
    pin.className = 'absolute rounded-full pointer-events-none';
    Object.assign(pin.style, { width: '6px', height: '6px', marginLeft: '-3px', marginTop: '-3px',
      background: holdColorBg(route.holdColor), boxShadow: '0 0 0 1px rgba(255,255,255,.85)', transform: 'scale(calc(var(--pin-s, 1) * var(--pin-f, 1)))', zIndex: '4' });
    if (gone) pin.style.opacity = '0.55';
    return pin;
  }
  pin.className = 'absolute w-7 h-7 -ml-3.5 -mt-3.5 rounded-full flex items-center justify-center font-bold text-[10px] pointer-events-none';
  if (routeIsClimb(route)) pin.className = pin.className.replace('rounded-full', 'rounded-lg');
  Object.assign(pin.style, { background: holdColorBg(route.holdColor), color: isLight ? '#1c1c1e' : '#ffffff',
    transform: 'scale(calc(var(--pin-s, 1) * var(--pin-f, 1)))', boxShadow: '0 0 0 2px rgba(255,255,255,.9), 0 3px 8px rgba(0,0,0,0.55)', zIndex: '4' });
  if (gone) pin.style.opacity = '0.55';   // abgeschraubt: leicht transparent an der alten Stelle
  const g = route.grade ? String(route.grade).replace(/^Level\s*/i, '').replace(/^L\b/i, '') : '';
  pin.textContent = g;
  if (g.length > 3) pin.style.fontSize = '8px';
  pin.dataset.routeId = route.id;
  pin.insertAdjacentHTML('beforeend', `<span class="heat-pin-badge">${n}</span>`);
  return pin;
}
// Leiste oben: Zeitraum umschalten, Summe, ✕
export function updateMapHeatViewUI(tab) {
  const bar = document.getElementById('map-heat-bar');
  const v = mapHeatView;
  const show = !!v && (tab || currentTab) === 'map' && !builderActive && !mapEditMode;
  if (!show) mapEl('map-heat-layer')?.classList.add('hidden');
  if (!bar) return;
  bar.classList.toggle('hidden', !show);
  bar.classList.toggle('flex', show);
  if (!mapSessionView && !SOC.view) {
    const edit = document.getElementById('map-fab-edit-btn');
    if (edit) edit.style.display = v ? 'none' : '';
    mapEl('map-container')?.classList.toggle('map-session-view', !!v);
  }
  if (!show) { bar.innerHTML = ''; return; }
  const groups = heatGroups(v.gym, v.days), total = heatTotal(groups);
  const cur = activeMapLevel(v.gym);
  const other = heatTotal(groups.filter(g => routeLevel(g.route) !== cur));
  const info = total ? `${total} ${total === 1 ? 'Begehung' : 'Begehungen'}${other ? ` · ${other} auf anderen Ebenen` : ''}`
    : 'Keine Begehungen in diesem Zeitraum';
  bar.innerHTML = `<div class="pointer-events-auto flex items-center gap-2.5 max-w-full rounded-2xl border border-emerald-500/50 bg-slate-800 pl-3.5 pr-1.5 py-1.5 shadow-xl">
          <span class="ico-cur text-emerald-400 flex-shrink-0">🔥</span>
          <span class="min-w-0 flex flex-col leading-tight">
            <span class="text-xs font-bold text-slate-100 truncate">Heatmap · ${v.days} Tage</span>
            <span class="text-[10px] text-slate-400 truncate">${escapeHtmlText(info)}</span>
            ${total ? `<span class="heat-legend-row">${heatLegendHtml()}</span>` : ''}
          </span>
          <span class="heat-seg flex-shrink-0">${HEAT_DAYS.map(d => `<button type="button" data-on-click="setMapHeatDays(${d})" class="${d === v.days ? 'on' : ''}" aria-pressed="${d === v.days}">${d}</button>`).join('')}</span>
          <button type="button" data-on-click="endMapHeatView()" class="w-8 h-8 flex-shrink-0 rounded-full bg-slate-700 hover:bg-slate-600 text-slate-300 text-sm font-bold" title="Heatmap schließen" aria-label="Heatmap schließen">✕</button>
        </div>`;
}
// Filter unten: Zeitraum wählen (startet/beendet die Ansicht)
export function renderMapHeatFilter() {
  const box = document.getElementById('flt-heat-list');
  const cnt = document.getElementById('flt-heat-count');
  if (cnt) cnt.textContent = mapHeatView ? `${mapHeatView.days} Tage` : '';
  if (!box) return;
  const gym = getMapGymName();
  box.innerHTML = HEAT_DAYS.map(d => {
    const on = !!mapHeatView && mapHeatView.days === d;
    const n = gym ? heatTotal(heatGroups(gym, d)) : 0;
    return `<button type="button" data-on-click="toggleMapHeatFromFilter(${d})" aria-pressed="${on}"
            class="flex-1 flex flex-col items-center rounded-lg border px-2 py-1.5 transition ${on ? 'border-emerald-500 bg-emerald-500/15' : 'border-slate-700 bg-slate-800 hover:border-slate-500'}">
            <span class="text-xs font-semibold text-slate-200">${d} Tage</span>
            <span class="text-[10px] text-slate-500">${n} ${n === 1 ? 'Begehung' : 'Begehungen'}</span>
          </button>`;
  }).join('');
}

// ---------- Statistik-Karte „Wo du kletterst“ ----------
export let heatStatDays = 30;
export function setHeatStatDays(d) {
  heatStatDays = HEAT_DAYS.includes(Number(d)) ? Number(d) : 30;
  gsRerenderPart('gs-part-spots', gsRenderSpots(gsScope()));
}
// Halle der Karte: gewählte Halle der Statistik, bei „Alle Hallen“ die mit den meisten Begehungen im Zeitraum
export function heatStatGym() {
  if (gStats.gym !== 'ALL') return scales[gStats.gym] ? gStats.gym : null;
  let best = null, bestN = 0;
  Object.keys(scales).forEach(g => { const n = heatTotal(heatGroups(g, heatStatDays)); if (n > bestN) { best = g; bestN = n; } });
  return best;
}
// Kleine Hallenübersicht neben der Liste (27.12.2026, Entwurf D): Formen der Ebene mit den meisten Routen, Routen als
// Punkte in Grifffarbe. Ohne gezeichnete Halle leer, dann nutzt die Liste die ganze Breite.
export function heatMiniKarteHtml(gym, climb) {
  const routes = mapRoutes.filter(r => r.gymName === gym && !r.archivedAt && routeIsClimb(r) === climb && Number.isFinite(Number(r.posX)));
  const ebene = gymLevelLayouts(gym).filter(x => (x.layout.sectors || []).length)
    .map(x => ({ layout: x.layout, list: routes.filter(r => routeLevel(r) === x.id) })).sort((a, b) => b.list.length - a.list.length)[0];
  if (!ebene) return '';
  const f = ebene.layout.aspect || getPlanAspect(gym) || 1;
  const formen = [...(ebene.layout.mats || []).map(m => ['m', m]), ...ebene.layout.sectors.map(s => ['s', s])].filter(([, x]) => (x.points || []).length > 2);
  const xs = formen.flatMap(([, x]) => x.points.map(p => p[0] * f)), ys = formen.flatMap(([, x]) => x.points.map(p => p[1]));
  if (!xs.length) return '';
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, r = Math.max(w, h) / 85;
  return `<svg class="gs-mini" viewBox="${[x0 - r * 2, y0 - r * 2, w + r * 4, h + r * 4].map(v => v.toFixed(2)).join(' ')}" aria-hidden="true">${
    formen.map(([k, x]) => `<polygon class="${k}" points="${x.points.map(p => `${(p[0] * f).toFixed(2)},${Number(p[1]).toFixed(2)}`).join(' ')}"/>`).join('')}${
    ebene.list.map(q => `<circle cx="${(q.posX * f).toFixed(2)}" cy="${Number(q.posY).toFixed(2)}" r="${r.toFixed(2)}" fill="${(parseHoldColor(q.holdColor) || ['#3b82f6'])[0]}"/>`).join('')}</svg>`;
}
export function gsRenderSpots() {
  const days = heatStatDays, gym = heatStatGym();
  const climb = gStats.disc === 'climb';
  const groups = gym ? heatGroups(gym, days).filter(g => routeIsClimb(g.route) === climb) : [];
  const total = heatTotal(groups);
  const seg = gsSeg(HEAT_DAYS.map(d => [String(d), `${d} T`]), String(days), 'setHeatStatDays');
  let body;
  if (!gym || !total) {
    body = `<p class="text-xs text-slate-500">${gym ? `In den letzten ${days} Tagen hast du in „${escapeHtmlText(gym)}“ nichts eingetragen.` : `In den letzten ${days} Tagen gibt es keine Begehungen aus der Hallenkarte.`}</p>`;
  } else {
    const bySector = new Map();
    groups.forEach(g => { const k = g.route.sectorName || 'Ohne Wandbereich'; bySector.set(k, (bySector.get(k) || 0) + g.n); });
    const rows = [...bySector.entries()].sort((a, b) => b[1] - a[1]);
    const shown = rows.slice(0, 5);
    body = `${gStats.gym === 'ALL' && Object.keys(scales).length > 1 ? `<p class="gs-neben">${escapeHtmlText(gym)}</p>` : ''}
      <div class="gs-orte">${shown.map(([k, n]) => `<div><span>${escapeHtmlText(k)}</span><b>${n}</b></div>`).join('')}</div>`;
  }
  const karte = gym ? heatMiniKarteHtml(gym, climb) : '';
  const oeffnen = gym ? `openHeatmapOnMap(${jsAttrArg(gym)}, ${days})` : '';
  const btn = gym ? `<button type="button" data-on-click="${oeffnen}" class="gs-weiter">Heatmap ansehen ›</button>` : '';
  return { html: gsUCard('Wo du kletterst', seg, `<div class="gs-spots"><div class="min-w-0 flex-1">${body}${btn}</div>${karte ? `<button type="button" data-on-click="${oeffnen}" class="gs-mini-knopf" aria-label="Heatmap auf der Karte ansehen">${karte}</button>` : ''}</div>`) };
}
