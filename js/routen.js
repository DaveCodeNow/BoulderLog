/* Boulderlytics – Routenliste, Tags & Crux, Routen markieren/löschen, Bewertungen, Beta-Videos, Konfetti, Wiederholungen.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './baumenue.js'; // Ladereihenfolge: dieses Modul läuft direkt nach baumenue.js
import { supabaseClient } from './supabase-start.js';
import { applySectorInclines, findRouteSector, focusMapSector, hitSector, sectorInclineOf, snapRoutePosition,
  tagArr } from './helfer.js';
import { BASE_LEVEL, CH, MAP_LONGPRESS_MS, MAP_WIN_MAX, activeInteractionRouteId, activeMapLevel, applyRouteExtras,
  archivedRoutes, assignActiveInteractionRouteId, assignArchivedRoutes, assignMapFocusedSectorId,
  assignMapGestureMoved, assignMapHighlightRouteId, assignMapRoutes, assignMrClimbOptions,
  assignPendingDeleteRouteIds, assignTempMapCoords, assignTempMapDiscipline, assignTempMapSectorName, builderActive,
  climbOptionRows, climbPrimaryGrade, climbUses, communityGymMeta, currentAuthUser, disciplineAtPoint,
  getDaysUntilReset, goalIsTop, gradFarbe, gradKurz, gradSkala, gradUmrechnung, gymLevelLayouts, hangTimeShort,
  holdColorBg, holdColorIsLight, holdColorLabel, initClimbFieldPlaceholders, isoLocalDate, levelLabel, mapEditMode,
  mapFilters, mapGestureMoved, mapHighlightRouteId, mapRoutes, mapSelectedRoutes, mapSessionDetailId, mapSessionView,
  mapStageSize, mapStatMode, mapView, mapWin, matType, mrClimbOptions, normClimb, parseHoldColor,
  pendingDeleteRouteIds, readClimbFields, refreshColorPickers, renderClimbDetailsHtml, renderMrSetWeeks,
  renderRouteHangHtml, routeActivities, routeDisplayName, routeExtras, routeIsClimb, routeLevel, saveRouteExtras,
  saveStorage, scales, sectorDiscipline, setClimbFields, tempMapCoords, tempMapDiscipline, tempMapSectorName,
  todayLocalIso, uiLocale, weekStartIsoAgo } from './kern.js';
import { MEHR_GRIFFE, MEHR_STILE } from './merkmale.js';
import { fetchAllUserDataFromSupabase, imHintergrund, refreshInBackground } from './sync.js';
import { closeMapPopovers } from './navigation.js';
import { animateWin, clientToMap, findPinNear, getMapGymName, getMapLayout, getPinZoomThreshold, getVisibleArea,
  getWinBase, layoutHasShapes, mapEl, mapOrt, renderMapView, round1 } from './karte-ansicht.js';
import { parseLevelNumber, renderMapPins } from './karte-bau.js';
import { closeModal, openModal, showAppToast } from './anmeldung.js';
import { logCommunityActivity, postRouteFeedEvents } from './community.js';
import { bTutRouteModal, bTutRouteSaved, recordRouteProgress, renderHome } from './startseite.js';
import { canCreatePartnerRoute, partnerRoleFor } from './partnerhallen.js';
import { logRouteActivity, mapBackfillOn, routeByIdAny, routeToppedUnknown,
  showMapSessionDetail } from './projekte-sessions.js';
import { quickReloadLater } from './schnell.js';
import { openEntryModal } from './logbuch-hallen.js';
import { endGymPauseOnActivity, routeLabel } from './statistik-basis.js';
import { mriRenderOwnName, ownProjectName, ownRouteLabel, renderStatsAll } from './statistik.js';
import { chMapPickTap, chRenderRouteBox, challengesOnRouteSaved } from './challenges.js';
import { celebrateActivity, goalReachedListHtml, goalsCheckReached } from './ziele.js';
import { trophyCheck } from './trophaeen.js';
import { SOC_FEEL, socAnyMember, socRenderRouteBox } from './social.js';
import { rsRenderBox } from './route-senden.js';
import { rlRenderRouteBox } from './listen.js';
import { smTap } from './statmodus.js';
import { openMelden } from './melden.js';
// ---------- Ende Importe ----------

// --- AUSKLAPPBARE ROUTENLISTE (sortierbar) ---
export const MAP_ROUTE_SORT_OPTIONS = [
  { key: 'grade',  label: 'Schwierigkeitsgrad' },
  { key: 'zone',   label: 'Wandbereich' },
  { key: 'style',  label: 'Stil' },
  { key: 'hold',   label: 'Grifftyp' },
  { key: 'incline', label: 'Wandneigung' },
  { key: 'color',  label: 'Grifffarbe' },
  { key: 'status', label: 'Status' }
];
export const MAP_ROUTE_SORT_SHORT = { grade: 'Grad', zone: 'Bereich', style: 'Stil', hold: 'Grifftyp', incline: 'Neigung', color: 'Farbe', status: 'Status' };
export const STATUS_LABELS = { open: '📍 Offen', project: '🎯 Projekt', attempted: '🔼 Versucht', topped: '🏆 Durchstiegen', flashed: '⚡ Flash-Begehung' };

export let mapRouteListOpen = false;
export let mapRouteSortKey = 'grade';
export let mapRouteSortDesc = false;
export let mapRouteListData = [];
export let mapRouteListSignature = '';

export function escapeHtmlText(str) {
  return String(str ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
// Text als Argument in einem data-on-…="…"-Attribut (js/ereignisse.js): JSON-String + HTML-Escaping. Nötig, weil der
// Browser &#39; im Attribut wieder zu ' macht – '${escapeHtmlText(x)}' würde den Aufruf bei ' im Namen zerbrechen.
// Aufruf ohne eigene Anführungszeichen: data-on-click="fn(${jsAttrArg(name)})"
export function jsAttrArg(v) { return escapeHtmlText(JSON.stringify(String(v ?? ''))); }
// Sicheres HTML für neuen Code: safeHtml`<b>${name}</b>` escapt JEDEN eingesetzten Wert automatisch –
// man kann das Escaping nicht vergessen. Arrays werden verbunden, null/undefined/false ergeben ''.
// Eigene, vertrauenswürdige HTML-Bausteine: verschachteltes safeHtml`…` oder trustedHtml(text).
// Ergebnis direkt zuweisen: el.innerHTML = safeHtml`…`  (wird automatisch zu Text).
// In on…="…" weiterhin fn(${jsAttrArg(x)}) verwenden: safeHtml`<button data-on-click="f(${trustedHtml(jsAttrArg(x))})">`.
export class SafeHtmlString { constructor(s) { this.s = s; } toString() { return this.s; } }
export function trustedHtml(s) { return new SafeHtmlString(String(s ?? '')); }
export function safeHtmlValue(v) {
  if (v == null || v === false) return '';
  if (v instanceof SafeHtmlString) return v.s;
  if (Array.isArray(v)) return v.map(safeHtmlValue).join('');
  return escapeHtmlText(v);
}
export function safeHtml(strings, ...vals) {
  let out = strings[0];
  for (let i = 0; i < vals.length; i++) out += safeHtmlValue(vals[i]) + strings[i + 1];
  return new SafeHtmlString(out);
}
// Nur echte Bild-Adressen zulassen (https oder eingebettetes Bild), sonst null
export function safeImageUrl(u) {
  const str = String(u || '').trim();
  if (/^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+\/=\s]+$/i.test(str)) return str;
  try { const x = new URL(str); return x.protocol === 'https:' ? x.href : null; } catch (e) { return null; }
}

// --- Tags (Neigung, Stil, Grifftyp): Anzeige in Liste, Routen-Dialog und Pin-Tooltip ---
export const INCLINE_SORT = ['Slab', 'Senkrecht', 'Slight Overhang', 'Overhang (~45°)', 'Roof'];
export const INCLINE_LABELS = { 'Slab': 'Platte', 'Senkrecht': 'Senkrecht', 'Slight Overhang': 'Leichter Überhang', 'Overhang (~45°)': 'Überhang 45°', 'Roof': 'Dach' };
// Anzeigenamen der Kletterstile (gespeicherte Werte bleiben unverändert)
export const STYLE_LABELS = { Dyno: 'Dynamisch', Mantle: 'Ausstützen', Crack: 'Riss', TopOut: 'Top Out', ...MEHR_STILE };
export const styleLabel = s => STYLE_LABELS[s] || s;
export const TAG_HOLD_LABELS = { Crimps: 'Leisten', Sloper: 'Aufleger', Jugs: 'Henkel', Pinch: 'Zangen', Pockets: 'Taschen', Volumes: 'Volumen', Crack: 'Riss', Edge: 'Kante', Footchips: 'Footchips', ...MEHR_GRIFFE };

// --- Crux: bis zu zwei Merkmale des schwierigsten Teils, Eigenschaft der Route (gym_map_routes.crux) ---
// Werte mit Präfix ('hold:Crimps', 'style:Dyno'), weil „Crack“ als Stil und als Grifftyp vorkommt
export const CRUX_MAX = 2;
export const CRUX_STYLES = ['Dyno', 'Balance', 'Technik', 'Kraft', 'Finger', 'Mantle', 'Crack', 'TopOut', ...Object.keys(MEHR_STILE)];
export const CRUX_HOLDS = Object.keys(TAG_HOLD_LABELS);
export const cruxLabel = k => { const [kind, v] = String(k).split(':'); return kind === 'hold' ? (TAG_HOLD_LABELS[v] || v) : styleLabel(v); };
export const routeCrux = r => tagArr(r && r.crux).filter(k => /^(hold|style):./.test(k)).slice(0, CRUX_MAX);
// Setz-Dialog: Auswahl in #mr-crux-val (kommagetrennt). Tippen wählt ein Merkmal wie gewohnt,
// noch mal tippen macht es zur Crux (max. 2), ein drittes Mal entfernt es (27.12.2026, vorher Doppeltippen) – Crux-Chips leuchten in der Signalfarbe (data-crux).
export const mrCruxGet = () => (document.getElementById('mr-crux-val')?.value || '').split(',').filter(Boolean);
export const cruxKeyOf = input => (input.name === 'mr-holds' || input.classList.contains('mri-hold-check') ? 'hold:' : 'style:') + input.value;
// Chips eines Bereichs nach der Crux-Liste einfärben
export function syncCruxChips(root, crux) {
  if (!root) return;
  root.querySelectorAll('input[name="mr-styles"], input[name="mr-holds"], input.mri-style-check, input.mri-hold-check').forEach(el => {
    const label = el.closest('label');
    if (label) label.toggleAttribute('data-crux', crux.includes(cruxKeyOf(el)) && el.checked);
  });
}
export function setMrCrux(list) {
  document.getElementById('mr-crux-val').value = list.slice(0, CRUX_MAX).join(',');
  syncCruxChips(document.getElementById('map-route-modal'), mrCruxGet());
}
// Schon zwei Crux-Merkmale: Hinweis in den Überschriften kurz orange
export function flashMrCruxHint() {
  document.querySelectorAll('#map-route-modal .mr-crux-hint').forEach(h => {
    const alt = h.textContent;
    if (h.classList.contains('voll')) return;
    h.classList.add('voll'); h.textContent = '(höchstens 2 Crux)';
    setTimeout(() => { h.classList.remove('voll'); h.textContent = alt; }, 1800);
  });
}
document.addEventListener('click', e => {
  const label = e.target.closest && e.target.closest('#map-route-modal label');
  const input = label && label.querySelector(':scope > input[name="mr-styles"], :scope > input[name="mr-holds"]');
  if (!input) return;
  e.preventDefault();   // Zustand selbst weiterschalten: aus → gewählt → Crux → aus
  const key = cruxKeyOf(input), crux = mrCruxGet();
  if (!input.checked) { input.checked = true; syncCruxChips(document.getElementById('map-route-modal'), crux); return; }
  if (!crux.includes(key) && crux.length < CRUX_MAX) { setMrCrux([...crux, key]); return; }
  if (!crux.includes(key)) flashMrCruxHint();
  input.checked = false;
  setMrCrux(crux.filter(k => k !== key));
}, true);
export const TAG_CLS = {
  incline: 'bg-sky-500/10 text-sky-300 border-sky-500/30',
  style: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
  hold: 'bg-slate-500/10 text-slate-300 border-slate-500/40'
};
export function routeTagGroups(r) {
  return {
    incline: inclineList(r.incline).map(v => INCLINE_LABELS[v] || v),
    style: tagArr(r.styles).map(styleLabel),
    hold: tagArr(r.holdTypes).map(h => TAG_HOLD_LABELS[h] || h)
  };
}
export function tagChip(txt, cls, small) {
  return `<span class="inline-flex items-center rounded-full border font-semibold ${small ? 'px-1.5 py-px text-[9px]' : 'px-2 py-0.5 text-[10px]'} ${cls}">${escapeHtmlText(txt)}</span>`;
}
export function routeTagChipsHtml(r) {
  const g = routeTagGroups(r);
  const chips = g.incline.map(x => tagChip(x, TAG_CLS.incline)).concat(g.style.map(x => tagChip(x, TAG_CLS.style)), g.hold.map(x => tagChip(x, TAG_CLS.hold)));
  return chips.length ? `<span class="flex flex-wrap gap-1 mt-1">${chips.join('')}</span>` : '';
}
export function routeTagsDetailHtml(r) {
  const g = routeTagGroups(r);
  const row = (label, arr, cls) => arr.length
    ? `<div class="flex flex-wrap items-center gap-1.5 pt-0.5"><span class="text-slate-400 text-[11px] w-14 flex-shrink-0">${label}</span>${arr.map(x => tagChip(x, cls)).join('')}</div>` : '';
  const html = row('Neigung', g.incline, TAG_CLS.incline) + row('Stil', g.style, TAG_CLS.style) + row('Griffe', g.hold, TAG_CLS.hold);
  return html || `<p class="text-slate-500 text-[11px]">Beim Setzen wurden keine Merkmale angegeben.</p>`;
}
export function routeTagsPlain(r) {
  const g = routeTagGroups(r);
  const all = [].concat(g.incline, g.style, g.hold);
  return all.length ? ' · ' + all.join(', ') : '';
}
// Wird bei jedem Pin-Rendering aufgerufen; rendert die Liste nur neu, wenn sich Inhalt/Sortierung geändert hat
export function updateMapRouteList(routes) {
  mapRouteListData = routes;
  const signature = [...mapSelectedRoutes].join(',') + '§' + routes.map(r => `${r.id}:${r.grade}:${r.interaction?.status || 'open'}:${r.name || ''}`).join('|') + `#${mapRouteSortKey}#${mapRouteSortDesc}#${mapRouteListOpen}#${(mapFilters.inclines || []).join(',')}#${(mapFilters.excludeInclines || []).join(',')}#${routes.map(r => (r.incline || '') + (r.styles || []).join('') + (r.holdTypes || []).join('')).join('|')}`;
  if (signature === mapRouteListSignature) return;
  mapRouteListSignature = signature;
  renderMapRouteList();
}

export function toggleMapRouteList() {
  mapRouteListOpen = !mapRouteListOpen;
  mapRouteListSignature = '';
  renderMapRouteList();
}

export function toggleMapRouteSortMenu(e) {
  if (e) e.stopPropagation();
  const menu = document.getElementById('map-route-sort-menu');
  if (!menu) return;
  menu.classList.toggle('hidden');
}

export function setMapRouteSort(key) {
  // Erneuter Klick auf aktive Sortierung kehrt die Reihenfolge um
  if (mapRouteSortKey === key) {
    mapRouteSortDesc = !mapRouteSortDesc;
  } else {
    mapRouteSortKey = key;
    mapRouteSortDesc = false;
  }
  // Beim Sortieren automatisch aufklappen, damit das Ergebnis sichtbar ist
  mapRouteListOpen = true;
  mapRouteListSignature = '';
  renderMapRouteList();
}

document.addEventListener('click', (e) => {
  const menu = document.getElementById('map-route-sort-menu');
  if (menu && !menu.classList.contains('hidden') && !menu.contains(e.target)) {
    menu.classList.add('hidden');
  }
});

// Gruppenschlüssel einer Route je nach Sortierung (Stil/Grifftyp können mehrfach vorkommen)
export function getRouteGroupKeys(route, key = mapRouteSortKey) {
  switch (key) {
    case 'zone':   return [route.sectorName || 'Kein Bereich'];
    case 'style':  return (route.styles && route.styles.length) ? route.styles : ['Ohne Stil'];
    case 'hold':   return (route.holdTypes && route.holdTypes.length) ? route.holdTypes : ['Ohne Grifftyp'];
    case 'incline': { const l = inclineList(route.incline); return l.length ? l : ['Ohne Neigung']; }
    case 'color':  return [holdColorLabel(route.holdColor) || 'Ohne Farbe'];
    case 'status': return [route.interaction?.status || 'open'];
    default:       return [route.grade || 'Ohne Grad'];
  }
}

export function renderMapRouteList() {
  const body = document.getElementById('map-route-list-body');
  if (!body) return;
  const routes = mapRouteListData || [];

  // Kopfzeile: Anzahl, Pfeil, Sortier-Label
  document.getElementById('map-route-list-count').innerText = routes.length;
  document.getElementById('map-route-list-chevron').style.transform = mapRouteListOpen ? 'rotate(90deg)' : 'rotate(0deg)';
  document.getElementById('map-route-list-toggle').setAttribute('aria-expanded', mapRouteListOpen ? 'true' : 'false');
  document.getElementById('map-route-sort-label').innerText = MAP_ROUTE_SORT_SHORT[mapRouteSortKey] + (mapRouteSortDesc ? ' ↓' : ' ↑');

  // Sortier-Menü
  const menu = document.getElementById('map-route-sort-menu');
  if (menu) {
    menu.innerHTML = `<div class="px-3 py-1.5 text-[10px] uppercase font-semibold text-slate-500">Sortieren nach</div>` +
      MAP_ROUTE_SORT_OPTIONS.map(o => {
        const active = o.key === mapRouteSortKey;
        return `<button data-on-click="setMapRouteSort('${o.key}')" class="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center justify-between ${active ? 'text-emerald-400 font-semibold' : 'text-slate-200'}">
              <span>${o.label}</span><span>${active ? (mapRouteSortDesc ? '↓' : '↑') : ''}</span>
            </button>`;
      }).join('') +
      `<div class="px-3 pt-1 pb-1.5 text-[10px] text-slate-500 border-t border-slate-800">Erneut tippen = Reihenfolge umkehren</div>`;
  }

  body.classList.toggle('hidden', !mapRouteListOpen);
  if (!mapRouteListOpen) return;

  if (routes.length === 0) {
    body.innerHTML = `<p class="text-xs text-slate-400 text-center py-3">Keine Routen sichtbar. Passe die Filter an oder lege im Bearbeitungsmodus neue Routen an.</p>`;
    return;
  }

  body.innerHTML = routeGroupsSorted(routes, mapRouteSortKey, mapRouteSortDesc).map(({ items, headLabel }) => {
    const rows = items.map(r => {
      const colorHex = holdColorBg(r.holdColor);
      const isLight = holdColorIsLight(r.holdColor);
      const status = r.interaction?.status || 'open';
      const statusEmoji = status === 'project' ? '🎯' : status === 'attempted' ? '🔼' : status === 'topped' ? '🏆' : status === 'flashed' ? '⚡' : '';
      const cleanGrade = r.grade ? gradKurz(r.grade) : '?';
      const own = ownProjectName(r);   // eigener Name (nur für dich); offizieller Name dann klein darunter
      const meta = [own ? routeDisplayName(r) : '', r.sectorName || (own ? '' : holdColorLabel(r.holdColor))].filter(Boolean).join(' · ');
      const isSel = mapSelectedRoutes.has(String(r.id));
      return `<button data-on-pointerdown="mapListPressStart('${r.id}')" data-on-pointerup="mapListPressEnd()" data-on-pointerleave="mapListPressEnd()" data-on-pointercancel="mapListPressEnd()" data-on-contextmenu="routeContextMenu(event)" data-on-click="mapRouteTap('${r.id}')" class="w-full flex items-center gap-3 ${isSel ? 'bg-red-500/10 border-red-500/70' : 'bg-slate-900 hover:bg-slate-700/70 border-slate-700/70'} border rounded-lg px-3 py-2 text-left transition select-none">
            <span class="w-7 h-7 flex-shrink-0 rounded-full border-2 flex items-center justify-center font-bold text-[10px]" style="background:${colorHex};border-color:${isLight ? '#1c1c1e' : '#ffffff'};color:${isLight ? '#1c1c1e' : '#ffffff'}">${escapeHtmlText(cleanGrade)}</span>
            <span class="flex-1 min-w-0">
              <span class="block text-xs font-semibold text-slate-200 truncate">${own ? '🔒 ' : ''}${escapeHtmlText(own || routeDisplayName(r))}</span>
              <span class="block text-[10px] text-slate-500 truncate">${escapeHtmlText(meta)}</span>
              ${routeTagChipsHtml(r)}
            </span>
            <span class="text-sm flex-shrink-0${!isSel && status === 'project' ? ' proj-farbe' : ''}">${isSel ? '✅' : statusEmoji}</span>
          </button>`;
    }).join('');
    return `<div class="space-y-1.5">
          <div class="flex items-center justify-between px-1">
            <h4 class="text-[11px] font-bold uppercase tracking-wide text-emerald-400">${escapeHtmlText(headLabel)}</h4>
            <span class="text-[10px] text-slate-500">${items.length}</span>
          </div>
          ${rows}
        </div>`;
  }).join('');
}

// Routen nach `key` gruppieren (Routenliste der Karte, Routenauswahl für Challenges): Gruppen sortiert, „Kein/Ohne …“
// immer ans Ende, in jeder Gruppe nach Grad und Name
export function routeGroupsSorted(routes, key, desc) {
  const groups = new Map();
  routes.forEach(r => {
    getRouteGroupKeys(r, key).forEach(k => {
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    });
  });
  const isFallback = k => /^(Kein|Ohne)/.test(k);
  const keys = Array.from(groups.keys());
  keys.sort((a, b) => {
    if (isFallback(a) !== isFallback(b)) return isFallback(a) ? 1 : -1;
    let cmp;
    if (key === 'grade') cmp = parseLevelNumber(a) - parseLevelNumber(b) || a.localeCompare(b, 'de', { numeric: true });
    else if (key === 'incline') cmp = INCLINE_SORT.indexOf(a) - INCLINE_SORT.indexOf(b);
    else if (key === 'status') cmp = ['project', 'attempted', 'open', 'flashed', 'topped'].indexOf(a) - ['project', 'attempted', 'open', 'flashed', 'topped'].indexOf(b);
    else cmp = a.localeCompare(b, 'de');
    return desc && !isFallback(a) && !isFallback(b) ? -cmp : cmp;
  });
  return keys.map(k => ({
    key: k,
    headLabel: key === 'status' ? (STATUS_LABELS[k] || k) : key === 'incline' ? (INCLINE_LABELS[k] || k) : key === 'style' ? styleLabel(k) : key === 'hold' ? (TAG_HOLD_LABELS[k] || k) : k,
    items: groups.get(k).slice().sort((x, y) => parseLevelNumber(x.grade) - parseLevelNumber(y.grade) || String(x.name || '').localeCompare(String(y.name || ''), 'de'))
  }));
}

// ---------- Baumodus: Routen markieren & löschen ----------
export function inRouteBuildMode() {
  const g = document.getElementById('map-fab-group');
  return !!(mapEditMode && !builderActive && g && !g.classList.contains('hidden'));
}
export function vibrateShort() { try { if (navigator.vibrate) navigator.vibrate(18); } catch (e) { /* egal */ } }

export function updateMapSelectionUI() {
  const fab = document.getElementById('map-select-fab');
  const n = mapSelectedRoutes.size;
  const show = n > 0 && inRouteBuildMode();
  if (fab) { fab.classList.toggle('hidden', !show); fab.classList.toggle('flex', show); }
  const cnt = document.getElementById('map-select-count');
  if (cnt) cnt.innerText = n;
}
export function refreshMapSelection() {
  const gym = getMapGymName();
  if (gym) renderMapPins(gym); else updateMapSelectionUI();
}
export function toggleRouteSelected(routeId, forceOn) {
  const id = String(routeId);
  const on = forceOn === undefined ? !mapSelectedRoutes.has(id) : forceOn;
  if (on) mapSelectedRoutes.add(id); else mapSelectedRoutes.delete(id);
  refreshMapSelection();
}
export function clearRouteSelection() {
  if (!mapSelectedRoutes.size) return;
  mapSelectedRoutes.clear();
  refreshMapSelection();
}

// Routenliste: Langdruck markiert (nur Baumodus), bei aktiver Auswahl markiert/entmarkiert ein Tipp
export const mapListLP = { t: null, fired: false };
export function mapListPressStart(id) {
  mapListLP.fired = false;
  clearTimeout(mapListLP.t);
  if (!inRouteBuildMode()) return;
  mapListLP.t = setTimeout(() => { mapListLP.fired = true; vibrateShort(); toggleRouteSelected(id, true); }, MAP_LONGPRESS_MS);
}
export function mapListPressEnd() { clearTimeout(mapListLP.t); }
export function mapRouteTap(id) {
  if (mapListLP.fired) { mapListLP.fired = false; return; }
  if (mapStatMode) { smTap(id); return; }
  if (CH.mapPick) { chMapPickTap(id); return; }
  if (inRouteBuildMode() && mapSelectedRoutes.size > 0) { toggleRouteSelected(id); return; }
  if (mapSessionView) { closeMapPopovers(); showMapSessionDetail(id); const sr = routeByIdAny(id); if (sr) focusMapRoute(sr); return; }
  const r = mapRoutes.find(x => String(x.id) === String(id));
  if (inRouteBuildMode()) {
    if (r) { openMapRouteModal(r); return; }
  }
  // Liste schließen, zur Route auf der Karte springen und sie markieren; die Routenansicht öffnet sich wie gewohnt
  closeMapPopovers();
  openMapInteractionModal(id);
  if (r) {
    assignMapHighlightRouteId(String(r.id));
    renderMapPins(r.gymName);
    focusMapRoute(r);
  }
}

// Gehört die Route zu diesem Sektor? (Name, sonst Geometrie)
export function routeInSector(r, sec, layout) {
  if (sec.name && r.sectorName) return r.sectorName === sec.name;
  const q = snapRoutePosition({ x: Number(r.posX), y: Number(r.posY) }, layout).sector;
  return !!(q && q.id === sec.id);
}
export function askDeleteSectorRoutes(sec) {
  const gym = getMapGymName();
  const layout = getMapLayout(gym);
  const ids = mapRoutes.filter(r => r.gymName === gym && routeInSector(r, sec, layout)).map(r => String(r.id));
  if (!ids.length) { alert('In diesem Sektor gibt es keine Routen.'); return; }
  const name = sec.name || '–';
  openRouteDeleteDialog(ids, `${ids.length} ${ids.length === 1 ? 'Route' : 'Routen'} im Sektor ${name}`);
}

// Tipp auf die Karte: im Routen-Modus Route setzen (rastet an der nächsten Sektorwand ein), sonst auf Sektor zoomen
export function handleMapClick(e) {
  if (builderActive) return;
  if (mapGestureMoved) { assignMapGestureMoved(false); return; }
  if (mapSessionDetailId) showMapSessionDetail(null);

  const gym = getMapGymName();
  const layout = getMapLayout(gym);
  const pos = clientToMap(e.clientX, e.clientY);

  if (mapEditMode) {
    if (mapSelectedRoutes.size > 0) {                // Auswahl aktiv: nur markieren, keine neue Route anlegen
      const pinEl = findPinNear(e.clientX, e.clientY, 18);
      if (pinEl) toggleRouteSelected(pinEl.dataset.routeId);
      return;
    }
    const hasPlan = !!scales[gym]?.planUrl;
    if (!hasPlan && !layoutHasShapes(layout)) return;
    if (pos.x < 0 || pos.x > 100 || pos.y < 0 || pos.y > 100) return;
    const snapped = snapRoutePosition(pos, layout);
    assignTempMapCoords({ x: round1(snapped.x), y: round1(snapped.y) });
    assignTempMapSectorName(snapped.sector ? (snapped.sector.name || '') : '');
    assignTempMapDiscipline(snapped.sector ? sectorDiscipline(layout, snapped.sector) : disciplineAtPoint(layout, pos));
    openMapRouteModal();
    return;
  }

  const sec = hitSector(pos, layout);
  if (sec) focusMapSector(sec);
}

export function openMapRouteModal(editRoute) {
  editRoute = (editRoute && editRoute.id != null) ? editRoute : null;
  const selectedGym = editRoute ? editRoute.gymName : document.getElementById('map-gym-select').value;
  if (!canCreatePartnerRoute(selectedGym)) { alert('Dieses Partnerhallenprofil ist schreibgeschützt.'); return; }
  const scale = scales[selectedGym];
  bTutRouteModal(!editRoute);   // Tutorial: Grad & Grifffarbe hervorheben
  if (editRoute) {
    assignTempMapCoords({ x: editRoute.posX, y: editRoute.posY });
    assignTempMapDiscipline(routeIsClimb(editRoute) ? 'climb' : 'boulder');
  }


  initClimbFieldPlaceholders();
  const isClimb = tempMapDiscipline === 'climb';
  const levelSelect = document.getElementById('mr-level');
  if (isClimb) {
    assignMrClimbOptions(climbOptionRows(scale).map(o => ({ ...o, kurz: climbPrimaryGrade(scale, o.row) })));
    levelSelect.innerHTML = mrClimbOptions.map((o, i) => `<option value="${i}">${escapeHtmlText(o.label)}</option>`).join('');
  } else if (scale && scale.mapping) {
    levelSelect.innerHTML = Object.keys(scale.mapping).map(lvl => {
      const label = levelLabel(scale, lvl);
      return `<option value="${escapeHtmlText(lvl)}">${escapeHtmlText(label)}</option>`;
    }).join('');
  }
  const badge = document.getElementById('mr-discipline-badge');
  badge.innerText = isClimb ? 'Klettern' : 'Bouldern';
  badge.classList.toggle('hidden', !isClimb && !gymLevelLayouts(selectedGym).some(x => (x.layout.mats || []).some(m => matType(m) === 'climb')));   // nur nötig, wenn die Halle beides hat
  document.getElementById('mr-climb-mehr').classList.toggle('hidden', !isClimb);
  document.getElementById('mr-climb-fields').classList.toggle('hidden', !isClimb);

  const sectorSelect = document.getElementById('mr-sector');
  const zones = (scale && scale.zones) ? scale.zones : ["Kein Bereich"];
  sectorSelect.innerHTML = `<option value="">Kein Bereich</option>` + zones.map(z => `<option value="${escapeHtmlText(z)}">${escapeHtmlText(z)}</option>`).join('');

  document.getElementById('map-route-form').reset();
  document.getElementById('mr-edit-id').value = editRoute ? String(editRoute.id) : '';
  document.getElementById('mr-modal-title').innerText = editRoute ? (isClimb ? 'Kletterroute bearbeiten' : 'Route bearbeiten') : isClimb ? 'Kletterroute setzen' : 'Route auf Karte anlegen';
  document.getElementById('mr-speichern').innerText = editRoute ? 'Speichern' : 'Route setzen';
  const ea = document.getElementById('mr-edit-actions');
  ea.classList.toggle('hidden', !editRoute);
  ea.classList.toggle('flex', !!editRoute);

  if (!editRoute) {
    if (isClimb) setClimbFields('mr', null);
    if (tempMapSectorName && zones.includes(tempMapSectorName)) sectorSelect.value = tempMapSectorName;
    // Neue Route: diese Woche (Montag); Partnerhallen tagesgenau heute
    document.getElementById('mr-set-date').value = scales[selectedGym]?.isPartner ? todayLocalIso() : weekStartIsoAgo(0);
    document.getElementById('mr-hold-color').value = 'Gelb';
    mrInclineDefault = '';
    mrApplySectorIncline();   // Neigung aus dem Sektor voreinstellen
    document.getElementById('mr-grade-opinion').value = 'fair';
  } else {
    const r = editRoute;
    // Grad
    if (isClimb) {
      const g = String(r.grade);
      // Leerzeichen-unabhängig vergleichen (ältere Routen: „1 - 3“, jetzt „1-3“)
      let idx = mrClimbOptions.findIndex(o => normClimb(climbPrimaryGrade(scale, o.row)) === normClimb(g));
      if (idx < 0 && r.climb) idx = mrClimbOptions.findIndex(o => (r.climb.uiaa && normClimb(o.row.uiaa) === normClimb(r.climb.uiaa)) || (r.climb.french && normClimb(o.row.french) === normClimb(r.climb.french)));
      if (idx < 0) { levelSelect.insertAdjacentHTML('beforeend', `<option value="${mrClimbOptions.length}">${escapeHtmlText(g)}</option>`); mrClimbOptions.push({ row: { uiaa: r.climb?.uiaa || null, french: r.climb?.french || null, hall: r.climb?.hall || null }, label: g }); idx = mrClimbOptions.length - 1; }
      levelSelect.value = String(idx);
    } else {
      if (![...levelSelect.options].some(o => o.value === String(r.grade))) levelSelect.insertAdjacentHTML('beforeend', `<option value="${escapeHtmlText(r.grade)}">${escapeHtmlText(r.grade)}</option>`);
      levelSelect.value = String(r.grade);
    }
    document.getElementById('mr-hold-color').value = r.holdColor || 'Gelb';
    document.getElementById('mr-name').value = r.name || '';
    [1, 2, 3].forEach(i => { document.getElementById('mr-beta-' + i).value = (r.betaUrls || [])[i - 1] || ''; });
    document.getElementById('mr-set-date').value = r.setDate ? String(r.setDate).slice(0, 10) : '';
    if (r.sectorName && !zones.includes(r.sectorName)) sectorSelect.insertAdjacentHTML('beforeend', `<option value="${escapeHtmlText(r.sectorName)}">${escapeHtmlText(r.sectorName)}</option>`);
    sectorSelect.value = r.sectorName || '';
    document.getElementById('mr-grade-opinion').value = r.gradeOpinion || 'fair';
    document.getElementById('mr-incline').value = r.incline || '';
    mrInclineDefault = sectorInclineOf(r.gymName, r.sectorName, r.posX, r.posY, routeLevel(r));
    mrSetInclineHint(r.inclineAuto ? (r.sectorName || 'Sektor') : '');
    const st = tagArr(r.styles), ho = tagArr(r.holdTypes);
    document.querySelectorAll('input[name="mr-styles"]').forEach(el => { el.checked = st.includes(el.value); });
    document.querySelectorAll('input[name="mr-holds"]').forEach(el => { el.checked = ho.includes(el.value); });
    if (isClimb) setClimbFields('mr', r.climb);
  }
  renderMrSetWeeks();
  mrLevelReihe();
  mrFarbskala(selectedGym, editRoute, isClimb);
  mrOpinion(document.getElementById('mr-grade-opinion').value);
  // Eigener Status (nur das eigene Profil); erweiterte Einstellungen starten zugeklappt
  const own = editRoute?.interaction || {};
  document.getElementById('mr-status').value = own.status || 'open';
  document.getElementById('mr-attempts').value = own.attempts || '';
  document.getElementById('mr-topped-date').value = isoLocalDate(own.toppedAt);
  repeatSet('mr', editRoute ? routeRepeatCount(editRoute) : 0);
  syncRouteStatusFields('mr');
  rememberToppedDate('mr');
  document.getElementById('mr-advanced').open = false;
  setMrCrux(routeCrux(editRoute));   // Crux-Chips einfärben (Merkmale sind oben schon gesetzt)
  refreshColorPickers();   // Standardfarben + eigene Farben dieser Halle
  mrFarbenZeigen();
  mrKopfSync();
  openModal('map-route-modal');
  document.getElementById('mr-card').scrollTop = 0;
  document.querySelector('#mr-level-reihe [aria-checked="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}
// ---------- Kopf in der Grifffarbe (Routenkarte und Setzen, 27.12.2026) ----------
// Schrift dunkel oder weiß, je nachdem was auf der Farbe besser lesbar ist; zweifarbige Griffe: zweite Farbe rechts
export function rkKopfFarbe(id, holdColor) {
  const el = document.getElementById(id);
  const p = parseHoldColor(holdColor) || ['#64748b'];
  const lin = i => { const c = parseInt(p[0].slice(i, i + 2), 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
  const lum = .2126 * lin(1) + .7152 * lin(3) + .0722 * lin(5);
  el.style.background = p.length > 1 ? `linear-gradient(112deg, ${p[0]} 66%, ${p[1]} 66%)` : p[0];
  el.classList.toggle('dunkle-schrift', lum > .3);
}
// Setzen: Grad als Knopfreihe; gemeinsamer Anfang („Level “) fällt weg, viele Grade lassen sich wischen
export function mrLevelReihe() {
  const sel = document.getElementById('mr-level');
  // Klettern: nur die Hauptskala, die zweite steht oben im Kopf
  const namen = [...sel.options].map((o, i) => tempMapDiscipline === 'climb' ? mrClimbOptions[i]?.kurz || o.textContent : o.value);
  const vor = (/^\D+ (?=\S)/.exec(namen[0] || '') || [''])[0];
  const kurz = tempMapDiscipline !== 'climb' && gradSkala(namen) !== 'level' ? namen.map(gradKurz)
    : vor && namen.every(n => n.startsWith(vor)) ? namen.map(n => n.slice(vor.length)) : namen;
  // Mehr Grade, als in eine Zeile passen: umbrechen statt rechts abschneiden (29.12.2026); nur lange Klettergrade bleiben eine Wischreihe
  const lang = kurz.some(n => n.length > 5), reihe = document.getElementById('mr-level-reihe');
  reihe.classList.toggle('raster', kurz.length > 9 && !lang);
  reihe.classList.toggle('wischen', tempMapDiscipline === 'climb' && lang);
  reihe.innerHTML = kurz.map((n, i) =>
    `<button type="button" role="radio" aria-label="${escapeHtmlText(tempMapDiscipline === 'climb' ? sel.options[i].textContent : namen[i])}" data-on-click="mrLevelWahl(${i})">${escapeHtmlText(n)}</button>`).join('');
}
// ---------- Halle mit Farben als Skala (29.12.2026): Farbe wählen = Grad wählen ----------
export let mrFarben = null;   // Farbe → Level; null = Grad und Farbe getrennt wählen
export function mrFarbskala(gym, route, klettern) {
  const s = scales[gym], namen = Object.keys(s?.mapping || {});
  mrFarben = !klettern && gradSkala(namen, s?.holdColors) === 'farbe' ? new Map(namen.map(n => [gradFarbe(n, s.holdColors), n]).filter(x => x[0])) : null;
  // Ältere Route, deren Farbe nicht zu ihrem Grad passt: beides einzeln zeigen
  if (mrFarben && route && mrFarben.get(route.holdColor) !== route.grade) mrFarben = null;
  if (mrFarben && !route) document.getElementById('mr-hold-color').value = [...mrFarben.keys()][0];
  document.getElementById('mr-level-reihe').parentElement.classList.toggle('hidden', !!mrFarben);
  document.getElementById('mr-farbe-label').textContent = mrFarben ? 'Farbe und Grad' : 'Grifffarbe';
  mrFarbeGrad();
}
export function mrFarbeGrad() {
  const grad = mrFarben?.get(document.getElementById('mr-hold-color').value);
  if (grad) document.getElementById('mr-level').value = grad;
}
// Nur die Farben der Skala anbieten, leicht → schwer
export function mrFarbenZeigen() {
  const farben = mrFarben && [...mrFarben.keys()];
  document.querySelectorAll('#mr-card [data-color-picker="mr-hold-color"] .col-btn').forEach(b => {
    b.classList.toggle('hidden', !!farben && !farben.includes(b.dataset.v));
    b.style.order = farben ? String(farben.indexOf(b.dataset.v)) : '';
  });
}
export function mrLevelWahl(i) {
  document.getElementById('mr-level').selectedIndex = i;
  mrKopfSync();
}
export function mrKopfSync() {
  const sel = document.getElementById('mr-level'), o = sel.options[sel.selectedIndex];
  document.querySelectorAll('#mr-level-reihe > button').forEach((b, i) => b.setAttribute('aria-checked', String(i === sel.selectedIndex)));
  const klettern = tempMapDiscipline === 'climb', teile = o && klettern ? o.textContent.split(' · ') : [];   // Klettern: Hauptskala groß, die zweite klein
  const zusatz = klettern ? teile.slice(1).join(' · ') : o ? (/\((.*)\)$/.exec(o.textContent) || [])[1] : '';
  document.getElementById('mr-vorschau').classList.toggle('lang', !!o && !zusatz && o.textContent.length > 9);
  document.getElementById('mr-vorschau').innerHTML = o ? `<span>${escapeHtmlText(klettern ? teile[0] : zusatz ? o.value : o.textContent)}</span>${zusatz ? `<small>${escapeHtmlText(zusatz)}</small>` : ''}` : '';
  rkKopfFarbe('mr-kopf', document.getElementById('mr-hold-color').value);
}
export function mrOpinion(v) {
  document.getElementById('mr-grade-opinion').value = v;
  document.querySelectorAll('#mr-opinion-seg > button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.v === v)));
}

// Neigung im Anlegen-Dialog aus dem Sektor übernehmen; eine selbst geänderte Auswahl bleibt beim Sektorwechsel erhalten
export let mrInclineDefault = '';
export function mrSetInclineHint(sectorName) {
  const el = document.getElementById('mr-incline-hint');
  if (el) el.innerText = sectorName ? 'wie die Wand' : '';
}
document.addEventListener('change', e => {
  if (e.target && e.target.id === 'mr-hold-color') { mrFarbeGrad(); mrKopfSync(); }
  if (e.target && e.target.id === 'mr-incline' && (e.target.value || '') !== (mrInclineDefault || '')) mrSetInclineHint('');
  if (e.target && e.target.id === 'mri-incline') { const h = document.getElementById('mri-incline-hint'); if (h) h.innerText = ''; }
});
export function mrApplySectorIncline() {
  const input = document.getElementById('mr-incline');
  const gym = document.getElementById('mr-edit-id').value ? null : document.getElementById('map-gym-select').value;
  if (!input || !gym) return;
  const sectorName = document.getElementById('mr-sector').value || tempMapSectorName || '';
  const inc = sectorInclineOf(gym, sectorName, tempMapCoords.x, tempMapCoords.y, activeMapLevel(gym));
  if ((input.value || '') === (mrInclineDefault || '')) {
    input.value = inc;
    mrSetInclineHint(inc ? (findRouteSector(gym, sectorName, Number(tempMapCoords.x), Number(tempMapCoords.y), activeMapLevel(gym))?.name || 'Sektor') : '');
  }
  mrInclineDefault = inc;
}
export function mrSectorChanged() {
  if (!document.getElementById('mr-edit-id').value) mrApplySectorIncline();
}

// Aus dem Bearbeiten-Dialog: Route löschen bzw. Status/Bewertung öffnen
export function deleteMapRouteFromEdit() {
  const id = document.getElementById('mr-edit-id').value;
  const route = mapRoutes.find(r => String(r.id) === id);
  if (!route) return;
  closeModal('map-route-modal');
  openRouteDeleteDialog([route.id], `${routeLabel(route)} · ${route.gymName}`);
}
export function editRouteOpenInteraction() {
  const id = document.getElementById('mr-edit-id').value;
  closeModal('map-route-modal');
  openMapInteractionModal(id);
}

export async function saveMapRoute(e) {
  e.preventDefault();
  const editId = document.getElementById('mr-edit-id').value;
  const editRoute = editId ? mapRoutes.find(r => String(r.id) === editId) : null;
  if (editId && !editRoute) { closeModal('map-route-modal'); return; }
  const selectedGym = editRoute ? editRoute.gymName : document.getElementById('map-gym-select').value;
  const gymScale = scales[selectedGym];
  if (!canCreatePartnerRoute(selectedGym)) {
    alert('Dieses Partnerhallenprofil ist schreibgeschützt.');
    return;
  }

  const ownStatus = {
    status: document.getElementById('mr-status').value || 'open',
    attempts: parseInt(document.getElementById('mr-attempts').value) || null,
    toppedDate: changedToppedDate('mr'),
    repeats: repeatGet('mr')
  };
  const selectedStyles = Array.from(document.querySelectorAll('input[name="mr-styles"]:checked')).map(el => el.value);
  const selectedHolds = Array.from(document.querySelectorAll('input[name="mr-holds"]:checked')).map(el => el.value);
  // Crux-Merkmale gehören auch zu den beschreibenden Merkmalen der Route
  const crux = mrCruxGet().slice(0, CRUX_MAX);
  crux.forEach(k => {
    const [kind, v] = k.split(':');
    const list = kind === 'hold' ? selectedHolds : selectedStyles;
    if (!list.includes(v)) list.push(v);
  });

  const isClimb = tempMapDiscipline === 'climb';
  let gradeValue = document.getElementById('mr-level').value, climbData = null;
  if (isClimb) {
    const opt = mrClimbOptions[parseInt(gradeValue, 10)];
    if (!opt) { alert('Bitte einen Schwierigkeitsgrad wählen.'); return; }
    gradeValue = climbPrimaryGrade(gymScale, opt.row);
    climbData = { ...readClimbFields('mr'), uiaa: opt.row.uiaa || null, french: opt.row.french || null, hall: (climbUses(gymScale).hall && opt.row.hall) || null };
  }

  const betaUrls = [];
  for (const raw of [1, 2, 3].map(i => document.getElementById('mr-beta-' + i).value.trim()).filter(Boolean)) {
    const u = normalizeBetaUrl(raw);
    if (!u) { alert('Der Beta-Link wird nicht erkannt. Erlaubt sind Links auf einzelne Beiträge bei Instagram, YouTube oder TikTok.'); return; }
    if (!betaUrls.includes(u)) betaUrls.push(u);
  }

  const routeData = {
    gymName: selectedGym,
    gymId: gymScale?.db_id || null,
    posX: tempMapCoords.x,
    posY: tempMapCoords.y,
    discipline: isClimb ? 'climb' : null,
    climb: climbData,
    grade: gradeValue,
    holdColor: document.getElementById('mr-hold-color').value,
    name: document.getElementById('mr-name').value.trim() || null,
    sectorName: document.getElementById('mr-sector').value || null,
    gradeOpinion: document.getElementById('mr-grade-opinion').value,
    styles: selectedStyles,
    holdTypes: selectedHolds,
    incline: document.getElementById('mr-incline').value || null,
    setDate: document.getElementById('mr-set-date').value || null,
    crux,
    betaUrls
  };
  if (!editRoute && activeMapLevel(selectedGym) !== BASE_LEVEL) routeData.levelId = activeMapLevel(selectedGym);   // neue Route: Ebene, die gerade gezeigt wird
  // Bewusst von der Sektor-Neigung abweichend (auch „keine Neigung“) -> nie automatisch überschreiben
  const inclineManual = (routeData.incline || '') !== (mrInclineDefault || '');

  if (editRoute) {
    if (!await updateExistingMapRoute(editRoute, routeData, isClimb, inclineManual)) return;
    // Eigener Status danach; ohne Änderung daran einmal nachladen
    if (!await applyOwnRouteStatus(mapRoutes.find(r => String(r.id) === editId), ownStatus) && currentAuthUser) refreshInBackground();
    return;
  }

  if (currentAuthUser && gymScale?.db_id) {
    const baseRow = {
      gym_id: gymScale.db_id,
      created_by: currentAuthUser.id,
      pos_x: routeData.posX,
      pos_y: routeData.posY,
      grade: routeData.grade,
      hold_color: routeData.holdColor,
      name: routeData.name,
      sector_name: routeData.sectorName,
      grade_opinion: routeData.gradeOpinion,
      styles: routeData.styles,
      hold_types: routeData.holdTypes
    };
    // Neigung als eigene Spalte versuchen; fehlt sie in der Datenbank, wird die Route ohne Spalte gespeichert (Neigung bleibt lokal)
    const fullRow = { ...baseRow, incline: routeData.incline, set_date: routeData.setDate };
    if (isClimb) fullRow.climb_data = routeData.climb;
    if (routeData.levelId) fullRow.level_id = routeData.levelId;
    fullRow.crux = routeData.crux;
    if (routeData.betaUrls.length) fullRow.beta_urls = routeData.betaUrls;
    let { data: insertedRoute, error } = await supabaseClient.from('gym_map_routes').insert(fullRow).select().single();
    if (error && /beta_urls/.test(error.message || '')) {
      delete fullRow.beta_urls;   // Spalte fehlt (supabase_route_beta_links.sql)
      alert('Der Beta-Link kann noch nicht gespeichert werden (Datenbank-Update fehlt). Die Route wird ohne Link angelegt.');
      ({ data: insertedRoute, error } = await supabaseClient.from('gym_map_routes').insert(fullRow).select().single());
    }
    if (error && /crux/.test(error.message || '')) {
      delete fullRow.crux;   // Spalte fehlt (supabase_route_crux.sql): Crux bleibt lokal
      ({ data: insertedRoute, error } = await supabaseClient.from('gym_map_routes').insert(fullRow).select().single());
    }
    if (error && routeData.levelId && /level_id/.test(error.message || '')) {
      delete fullRow.level_id;   // Spalte fehlt (supabase_map_levels.sql): Ebene bleibt lokal
      ({ data: insertedRoute, error } = await supabaseClient.from('gym_map_routes').insert(fullRow).select().single());
    }
    if (error && isClimb && /climb_data/.test(error.message || '')) {
      delete fullRow.climb_data;   // Spalte fehlt: Kletterdaten bleiben lokal
      ({ data: insertedRoute, error } = await supabaseClient.from('gym_map_routes').insert(fullRow).select().single());
    }
    if (error && /column|schema cache/i.test(error.message || '')) {
      ({ data: insertedRoute, error } = await supabaseClient.from('gym_map_routes').insert(baseRow).select().single());
    }

    if (error) {
      alert("Fehler beim Speichern der Route: " + error.message);
      return;
    }
    if (insertedRoute?.id && (routeData.incline || inclineManual || routeData.setDate || isClimb || routeData.styles.length || routeData.holdTypes.length || routeData.crux.length)) {
      routeExtras[String(insertedRoute.id)] = { ...(routeExtras[String(insertedRoute.id)] || {}), incline: routeData.incline, setDate: routeData.setDate, styles: routeData.styles, holdTypes: routeData.holdTypes, crux: routeData.crux, ...(inclineManual ? { inclineManual: true } : {}), ...(isClimb ? { climb: routeData.climb, discipline: 'climb' } : {}) };
      saveRouteExtras();
    }

    if (insertedRoute?.id && routeData.levelId && !insertedRoute.level_id) {
      routeExtras[String(insertedRoute.id)] = { ...(routeExtras[String(insertedRoute.id)] || {}), levelId: routeData.levelId };
      saveRouteExtras();
    }

    // Ab hier im Hintergrund (23.12.2026): Route sofort als Punkt auf der Karte, Fenster zu – die nächste lässt sich gleich
    // setzen. Community-Feed, eigener Status und Neuladen laufen danach (mehrere Routen am Stück = ein Neuladen).
    const localRoute = insertedRoute?.id ? { ...routeData, id: insertedRoute.id, interaction: { status: 'open', rating: 0, comment: '' } } : null;
    if (localRoute && !mapRoutes.some(r => String(r.id) === String(localRoute.id))) mapRoutes.push(localRoute);
    renderMapView();
    (async () => {
      await logCommunityActivity(selectedGym, 'community_routes');   // Community-Feed: „hat N neue Routen gesetzt“ (pro Tag zusammengefasst)
      if (localRoute && ownStatus.status !== 'open') await applyOwnRouteStatus(localRoute, ownStatus, false);
      await refreshInBackground();
    })().catch(err => console.warn('Route im Hintergrund:', err?.message || err));
  } else {
    const newRoute = {
      id: Date.now(),
      ...routeData,
      interaction: { status: 'open', rating: 0, comment: '' }
    };
    if (inclineManual) { routeExtras[String(newRoute.id)] = { ...(routeExtras[String(newRoute.id)] || {}), inclineManual: true }; saveRouteExtras(); }
    mapRoutes.push(newRoute);
    saveStorage('boulder_map_routes', mapRoutes);
    renderMapView();
    if (ownStatus.status !== 'open') await applyOwnRouteStatus(newRoute, ownStatus);
  }

  closeModal('map-route-modal');
  bTutRouteSaved();   // Tutorial: erste Route gesetzt
}

// Eigener Status direkt beim Setzen/Bearbeiten (nur das eigene Profil – wie in der Routenansicht).
// refresh = false: Aufrufer lädt danach ohnehin alles neu
export async function applyOwnRouteStatus(route, own, refresh = true) {
  if (!route || !own) return;
  const i = route.interaction || {};
  const prev = i.status || 'open';
  const status = own.status || 'open';
  const isTop = st => st === 'topped' || st === 'flashed';
  const attempts = status === 'open' ? null : (status === 'flashed' ? 1 : own.attempts);
  const toppedDate = isTop(status) ? own.toppedDate : null;
  const prevRepeat = i.repeatedAt || null;
  const repeats = isTop(status) ? (own.repeats || 0) : 0;
  const repeatedAt = routeRepeatAt(route, status, repeats);
  const unchanged = status === prev && (attempts || null) === (i.attempts || null) && repeats === routeRepeatCount(route)
    && (!isTop(status) || !toppedDate || toppedDate === isoLocalDate(i.toppedAt));
  if (unchanged) return;

  const progress = recordRouteProgress(route.id, prev, status, attempts || 0, toppedDate);
  rememberRouteRepeat(route.id, repeatedAt);
  if (currentAuthUser) {
    const base = { route_id: route.id, user_id: currentAuthUser.id, status, rating: i.rating > 0 ? i.rating : null, comment: i.comment || null };
    const up = row => supabaseClient.from('map_route_interactions').upsert(row, { onConflict: 'route_id, user_id' });
    let error = await upsertRouteInteraction({ ...base, attempts: progress.attempts ?? null, project_started_at: progress.projectAt || null, topped_at: progress.toppedAt || null, repeated_at: repeatedAt });
    if (error && /column|schema cache/i.test(error.message || '')) ({ error } = await up(base));   // neue Spalten fehlen: Rest bleibt lokal
    if (error) { alert('Dein Status für die Route konnte nicht gespeichert werden: ' + error.message); return; }
    await logRouteActivity(route, i, { status, attempts: progress.attempts, projectAt: progress.projectAt, toppedAt: progress.toppedAt, repeatedAt, repeats });
    await postRouteFeedEvents(route, prev, status);
    await challengesOnRouteSaved();
    if (refresh) await refreshInBackground();
  } else {
    await logRouteActivity(route, i, { status, attempts: progress.attempts, projectAt: progress.projectAt, toppedAt: progress.toppedAt, repeatedAt, repeats });
    route.interaction = { ...i, status, attempts: progress.attempts ?? null, projectAt: progress.projectAt || null, toppedAt: progress.toppedAt || null, repeatedAt };
    saveStorage('boulder_map_routes', mapRoutes);
    renderMapView();
    renderHome();
    renderStatsAll();
  }
  if (status !== prev && status !== 'open') await endGymPauseOnActivity(route.gymName);
  if ((status !== prev && goalIsTop(status)) || (repeatedAt || null) !== prevRepeat) celebrateActivity(null, await goalsCheckReached());
  return true;
}

// Bestehende Route aktualisieren (Baumodus-Bearbeiten-Dialog): Karte und Fenster sofort, Datenbank im Hintergrund
export async function updateExistingMapRoute(route, d, isClimb, inclineManual = false) {
  if (!canCreatePartnerRoute(route.gymName)) { alert('Dieses Partnerhallenprofil ist schreibgeschützt.'); return false; }
  const id = String(route.id), extrasVorher = routeExtras[id] ? { ...routeExtras[id] } : null, hatteBeta = (route.betaUrls || []).length > 0;
  if (inclineManual) route.inclineAuto = false;
  Object.assign(route, {
    grade: d.grade, holdColor: d.holdColor, name: d.name, sectorName: d.sectorName, gradeOpinion: d.gradeOpinion,
    styles: d.styles, holdTypes: d.holdTypes, incline: d.incline, setDate: d.setDate, crux: d.crux || [], betaUrls: d.betaUrls || []
  });
  if (isClimb) { route.climb = d.climb; route.discipline = 'climb'; }
  routeExtras[id] = { ...(routeExtras[id] || {}), incline: d.incline, setDate: d.setDate, styles: d.styles, holdTypes: d.holdTypes, crux: d.crux || [], tagsEdited: true,
    ...(inclineManual ? { inclineManual: true } : {}), ...(isClimb ? { climb: d.climb, discipline: 'climb' } : {}) };
  saveRouteExtras();
  if (!currentAuthUser) {
    closeModal('map-route-modal');
    saveStorage('boulder_map_routes', mapRoutes);
    renderMapView();
    renderHome();
    renderStatsAll();
    return true;
  }
  const lauf = imHintergrund('routen', async () => {
    const baseRow = {
      grade: d.grade, hold_color: d.holdColor, name: d.name, sector_name: d.sectorName,
      grade_opinion: d.gradeOpinion, styles: d.styles, hold_types: d.holdTypes
    };
    const fullRow = { ...baseRow, incline: d.incline, set_date: d.setDate };
    if (isClimb) fullRow.climb_data = d.climb;
    fullRow.crux = d.crux || [];
    if (d.betaUrls.length || hatteBeta) fullRow.beta_urls = d.betaUrls;
    const upd = row => supabaseClient.from('gym_map_routes').update(row).eq('id', route.id);
    let { error } = await upd(fullRow);
    if (error && /beta_urls/.test(error.message || '')) {
      delete fullRow.beta_urls;
      alert('Der Beta-Link kann noch nicht gespeichert werden (Datenbank-Update fehlt). Die übrigen Änderungen werden gespeichert.');
      ({ error } = await upd(fullRow));
    }
    if (error && /crux/.test(error.message || '')) { delete fullRow.crux; ({ error } = await upd(fullRow)); }   // Spalte fehlt: Crux bleibt lokal
    if (error && isClimb && /climb_data/.test(error.message || '')) { delete fullRow.climb_data; ({ error } = await upd(fullRow)); }
    if (error && /column|schema cache/i.test(error.message || '')) ({ error } = await upd(baseRow));
    if (error) throw error;
  }, { modal: 'map-route-modal', fehler: 'Die Route konnte nicht gespeichert werden.', zurueck: () => routeExtrasZurueck([[id, extrasVorher]]) });
  renderMapView();
  return lauf;
}
// Lokal gemerkte Zusatzangaben wiederherstellen, wenn das Speichern im Hintergrund scheitert (sie gehen sonst vor den Serverstand)
export function routeExtrasZurueck(paare) {
  paare.forEach(([id, x]) => { if (x) routeExtras[id] = x; else delete routeExtras[id]; });
  saveRouteExtras();
}

// --- Auto-Save der Routenansicht (Debounce) ---
export let mriSaveTimer = null, mriSaving = false, mriDirty = false, mriStateTimer = null;
export function mriSetSaveState(state, msg) {
  const el = document.getElementById('mri-save-state');
  if (!el) return;
  clearTimeout(mriStateTimer);
  const map = {
    pending: ['Änderungen …', 'text-slate-500'],
    saving: ['Speichert …', 'text-slate-400'],
    saved: ['Gespeichert ✓', 'text-emerald-400'],
    error: ['Fehler: ' + (msg || 'nicht gespeichert'), 'text-red-400'],
    '': ['', 'text-slate-500']
  };
  const [txt, cls] = map[state] || map[''];
  el.className = 'text-xs ' + cls;
  el.innerText = txt;
  if (state === 'saved') mriStateTimer = setTimeout(() => { el.innerText = ''; }, 2500);
}
// ---------- Gemeinsame Sternebewertung (Community- und Partnerhallen, route_rating_summary in supabase_route_ratings.sql) ----------
export const isSharedGym = g => !!(scales[g] && (scales[g].isPartner || scales[g].isCommunity));
export async function loadSharedRouteRatings() {
  const routes = mapRoutes.concat(archivedRoutes);
  routes.forEach(r => { r.ratingAvg = null; r.ratingCount = 0; r.ratingFeel = null; });
  if (!currentAuthUser || !Object.keys(scales).some(isSharedGym)) return;
  try {
    const { data, error } = await supabaseClient.rpc('route_rating_summary');
    if (error || !Array.isArray(data)) return;   // Funktion noch nicht angelegt: nur eigene Bewertungen
    const byId = new Map(data.map(x => [String(x.route_id), x]));
    routes.forEach(r => {
      const x = byId.get(String(r.id));
      if (x && isSharedGym(r.gymName)) {
        r.ratingAvg = Number(x.avg) || 0; r.ratingCount = parseInt(x.count, 10) || 0;
        // Soft/Fair/Hard (supabase_social_tab.sql): { soft, fair, hard } erst ab 3 Stimmen, sonst null
        const f = x.feel && typeof x.feel === 'object' ? { soft: +x.feel.soft || 0, fair: +x.feel.fair || 0, hard: +x.feel.hard || 0 } : null;
        r.ratingFeel = f && f.soft + f.fair + f.hard >= SHARED_RATING_MIN ? f : null;
      }
    });
  } catch (e) { /* Bewertungen bleiben persönlich */ }
}
// Anonym: nur Durchschnitt und Anzahl, und erst ab 3 Bewertungen (die SQL-Funktion liefert darunter ohnehin nichts)
export const SHARED_RATING_MIN = 3;
export function routeSharedRating(r) {
  return r && isSharedGym(r.gymName) && r.ratingCount >= SHARED_RATING_MIN ? { avg: r.ratingAvg, count: r.ratingCount } : null;
}
export function routeFilterRating(r) {
  const agg = routeSharedRating(r);
  return agg ? agg.avg : (r.interaction?.rating || 0);
}
// Sterne nur zur Anzeige, auch anteilig gefüllt (z. B. Ø 3,6)
export const RT_STAR_POLY = '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>';
export function ratingStarsHtml(avg, size = '0.85rem') {
  const star = `<svg viewBox="0 0 24 24" style="width:${size};height:${size};flex-shrink:0;fill:currentColor" aria-hidden="true">${RT_STAR_POLY}</svg>`;
  const row = star.repeat(5);
  const pct = Math.max(0, Math.min(100, (Number(avg) || 0) / 5 * 100));
  return `<span class="relative inline-flex flex-shrink-0" aria-hidden="true"><span class="inline-flex" style="color:rgb(var(--s-600))">${row}</span><span class="absolute inset-y-0 left-0 inline-flex overflow-hidden" style="width:${pct}%;color:var(--accent)">${row}</span></span>`;
}

// Eigene Sternebewertung im Routenfenster (Darstellung wie im Filter)
export function setMriRating(n) {
  const input = document.getElementById('mri-rating');
  input.value = String((parseInt(input.value) || 0) === n ? 0 : n);
  syncMriRatingStars();
  mriAutoSave();
}
export function syncMriRatingStars() {
  const v = parseInt(document.getElementById('mri-rating')?.value) || 0;
  document.querySelectorAll('#mri-rating-stars .rt-star').forEach(b => {
    b.classList.toggle('is-on', Number(b.dataset.v) <= v);
    b.setAttribute('aria-checked', Number(b.dataset.v) === v ? 'true' : 'false');
  });
  const cap = document.getElementById('mri-rating-caption');
  if (cap) cap.innerText = !v ? 'Keine Bewertung' : v === 1 ? '1 Stern' : `${v} Sterne`;
}
// Eigenes Schwierigkeitsempfinden (Soft/Fair/Hard, map_route_interactions.feel): erneutes Tippen entfernt es
export function setMriFeel(v) {
  const input = document.getElementById('mri-feel');
  input.value = input.value === v ? '' : (SOC_FEEL[v] ? v : '');
  syncMriFeel();
  mriAutoSave();
}
export function syncMriFeel() {
  const v = document.getElementById('mri-feel')?.value || '';
  document.querySelectorAll('#mri-feel-btns .mri-feel-btn').forEach(b => {
    const on = b.dataset.v === v;
    b.classList.toggle('is-on', on);
    b.style.setProperty('--fc', SOC_FEEL[b.dataset.v]?.color || '#94a3b8');
    b.setAttribute('aria-checked', on ? 'true' : 'false');
  });
}
// Anonyme Bewertung aller (nur Community- und Partnerhallen, erst ab 3 Stimmen): Sterne-Schnitt unter den eigenen Sternen,
// Soft/Fair/Hard als ein durchgehender geteilter Balken unter den drei Knöpfen
export function renderMriRatingAvg(route) {
  const el = document.getElementById('mri-rating-avg'), balken = document.getElementById('mri-feel-avg');
  if (!el || !balken) return;
  const agg = routeSharedRating(route);
  const feel = route && isSharedGym(route.gymName) ? route.ratingFeel : null;
  const n = feel ? feel.soft + feel.fair + feel.hard : 0;
  el.innerHTML = agg ? `<span>${scales[route.gymName]?.isPartner ? 'Halle' : 'Community'}</span> <b>${agg.avg.toLocaleString(uiLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b>` : '';
  balken.innerHTML = n ? `<div class="mri-balken">${['soft', 'fair', 'hard'].map(k => feel[k] ? `<span style="flex-grow:${feel[k]};background:${SOC_FEEL[k].color}"></span>` : '').join('')}</div>
      <p class="mri-klein">${['soft', 'fair', 'hard'].map(k => `<span class="${feel[k] ? 'feel-farbe' : ''}" style="--fc:${SOC_FEEL[k].color}">${Math.round(feel[k] / n * 100)} %</span>`).join('')}</p>` : '';
}
export function mriAutoSave(immediate) {
  if (activeInteractionRouteId == null) return;
  mriDirty = true;
  clearTimeout(mriSaveTimer);
  mriSetSaveState('pending');
  mriSaveTimer = setTimeout(mriRunSave, immediate ? 0 : 700);
}
export async function mriRunSave() {
  clearTimeout(mriSaveTimer);
  mriSaveTimer = null;
  if (mriSaving) { mriSaveTimer = setTimeout(mriRunSave, 300); return; }   // läuft schon (z. B. Hintergrund-Speichern): gleich erneut
  if (!mriDirty || activeInteractionRouteId == null) return;
  mriSaving = true;
  let ok = true;
  try {
    while (mriDirty) {
      mriDirty = false;
      mriSetSaveState('saving');
      ok = await saveMapRouteInteraction({ preventDefault() {} }, { auto: true });
      if (ok === false) break;
    }
    if (ok !== false) mriSetSaveState('saved');
  } catch (err) {
    console.error(err);
    mriSetSaveState('error', err.message);
  } finally {
    mriSaving = false;
  }
}
// Projekt → Durchstieg/Flash nur nach Rückfrage (schützt vor versehentlichem Antippen)
export async function confirmProjectTop(status) {
  return await uiConfirm(`Projekt wirklich als ${status === 'flashed' ? 'Flash-Begehung' : 'durchstiegen'} eintragen?`);
}
// Speichern im Hintergrund (23.12.2026): die Routenkarte schließt sofort; die Formularwerte werden vorher festgehalten
// (mriReadForm) und die Speichervorgänge laufen nacheinander (mriSaveQueue), damit sich nichts überholt.
export let mriSaveQueue = Promise.resolve();
// Eingaben, die gerade im Hintergrund gespeichert werden (je Route die jüngsten). Öffnet man die Route wieder, bevor
// das Speichern fertig ist, zeigt die Karte sofort diese Werte statt des alten Stands – kein Warten (23.12.2026).
export const mriPendingForms = new Map();
export function mriQueueSave(form, fn) {
  const id = String(form.routeId);
  mriPendingForms.set(id, form);
  mriSaveQueue = mriSaveQueue.then(async () => {
    let guard = 0;
    while (mriSaving && guard++ < 200) await new Promise(r => setTimeout(r, 50));
    mriSaving = true;
    try { await fn(); } catch (err) { console.error(err); showAppToast('Route konnte nicht gespeichert werden.'); }
    finally { mriSaving = false; if (mriPendingForms.get(id) === form) mriPendingForms.delete(id); }
  });
  return mriSaveQueue;
}
// Gespeicherter Status – bzw. der, der gerade im Hintergrund gespeichert wird
export function mriSavedStatus(route) {
  const p = route && mriPendingForms.get(String(route.id));
  return p ? p.status : (route?.interaction?.status || 'open');
}
// Noch nicht gespeicherte Eingaben in die (neu geöffnete) Routenkarte übernehmen
export function mriApplyPendingForm(f) {
  document.getElementById('mri-status').value = f.status;
  document.getElementById('mri-rating').value = f.rating || 0;
  syncMriRatingStars();
  document.getElementById('mri-feel').value = f.feel || '';
  syncMriFeel();
  document.getElementById('mri-attempts').value = f.attempts || '';
  if (f.toppedDate === 'unknown') { document.getElementById('mri-topped-unknown').value = '1'; document.getElementById('mri-topped-date').value = ''; }
  else if (f.toppedDate) { document.getElementById('mri-topped-unknown').value = ''; document.getElementById('mri-topped-date').value = f.toppedDate; }
  repeatSet('mri', f.repeats || 0);
  if (f.climb && !document.getElementById('mri-climb-fields').classList.contains('hidden')) setClimbFields('mri', f.climb);
  document.getElementById('mri-incline').value = f.incline || '';
  document.querySelectorAll('input.mri-style-check').forEach(el => { el.checked = f.styles.includes(el.value); });
  document.querySelectorAll('input.mri-hold-check').forEach(el => { el.checked = f.holds.includes(el.value); });
}
export async function closeMriModal() {
  clearTimeout(mriSaveTimer); mriSaveTimer = null;

  // Erst jetzt wird ein geänderter Status gespeichert
  const route = mapRoutes.find(r => String(r.id) === String(activeInteractionRouteId));
  const savedStatus = mriSavedStatus(route);
  let newStatus = document.getElementById('mri-status').value;
  const isTop = st => st === 'topped' || st === 'flashed';
  if (route && savedStatus === 'project' && isTop(newStatus) && !(await confirmProjectTop(newStatus))) {
    setMriStatus(savedStatus);   // abgelehnt: bleibt Projekt, übrige Änderungen werden trotzdem gesichert
    document.getElementById('mri-attempts').value = route.interaction?.attempts || '';
    newStatus = savedStatus;
  }
  const form = route && (mriDirty || newStatus !== savedStatus) ? mriReadForm() : null;
  mriDirty = false;
  closeModal('map-interaction-modal');
  if (mapHighlightRouteId != null) { assignMapHighlightRouteId(null); const g = getMapGymName(); if (g) renderMapPins(g); }
  if (form) { mriNachladen = false; await mriQueueSave(form, () => saveMapRouteInteraction(null, { auto: true, final: true, background: true, form })); }
  else if (mriNachladen) { mriNachladen = false; await mriSaveQueue; refreshInBackground(); }   // Zwischenstände sind gespeichert, jetzt einmal nachladen
}
export let mriNachladen = false;   // Zwischenspeichern hat nur lokal nachgezogen → beim Schließen einmal alles nachladen

// Routenliste -> Route auf der Karte: Fenster auf die Route zoomen, so dass sie unterhalb der Routenansicht sichtbar ist (die Karte steht oben und wächst nach unten)
// zielY: Höhe auf dem Bildschirm, auf der die Route landen soll (sonst Mitte bzw. unter der Routenansicht)
export function focusMapRoute(route, zielY = null, zoom = 2.5) {   // zoom: Mindestvergrößerung
  const c = mapEl('map-container');
  const { w: Sw, h: Sh } = mapStageSize;
  if (!c || !c.offsetWidth || !Sw || !Sh) return;
  const [x, y] = mapOrt(Number(route.posX), Number(route.posY));
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const A = getVisibleArea();
  const modal = document.getElementById('map-interaction-modal');
  const panel = modal && !modal.classList.contains('hidden') ? modal.firstElementChild : null;
  const freeTop = panel ? panel.getBoundingClientRect().bottom : 0;   // Platz unter der Routenansicht
  const targetY = zielY ?? Math.min(A.h - 48, Math.max(A.h / 2, (freeTop + A.h) / 2));
  const s2 = Math.min(Math.max(mapWin.s, getPinZoomThreshold() * 1.25, zoom), MAP_WIN_MAX);
  const lcx = mapView.x + x / 100 * Sw * mapView.k + c.clientLeft;
  const lcy = mapView.y + y / 100 * Sh * mapView.k + c.clientTop;
  const base = getWinBase();
  assignMapFocusedSectorId(null);
  animateWin(s2, A.w / 2 - base.x - s2 * lcx, targetY - base.y - s2 * lcy);
}

// ---- Beta-Videos: nur Links auf einzelne Beiträge bei Instagram, YouTube oder TikTok ----
// Nichts wird eingebettet (kein Code von Meta/Google/TikTok); Tracking-Parameter fallen weg.
export function normalizeBetaUrl(raw) {
  let str = String(raw || '').trim();
  if (!str) return null;
  if (!/^https?:\/\//i.test(str)) str = 'https://' + str;
  let u;
  try { u = new URL(str); } catch (e) { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  const path = u.pathname.replace(/\/+$/, '');
  const t = u.searchParams.get('t');
  const time = t && /^\d+s?$/.test(t) ? t : '';
  let out = null;
  if (host === 'instagram.com') {
    if (/^\/(?:[A-Za-z0-9._]+\/)?(?:p|reel|reels|tv)\/[A-Za-z0-9_-]+$/.test(path)) out = 'https://www.instagram.com' + path + '/';
  } else if (host === 'youtube.com') {
    const v = u.searchParams.get('v');
    if (path === '/watch' && v && /^[A-Za-z0-9_-]{6,}$/.test(v)) out = 'https://www.youtube.com/watch?v=' + v + (time ? '&t=' + time : '');
    else if (/^\/shorts\/[A-Za-z0-9_-]{6,}$/.test(path)) out = 'https://www.youtube.com' + path;
  } else if (host === 'youtu.be') {
    if (/^\/[A-Za-z0-9_-]{6,}$/.test(path)) out = 'https://youtu.be' + path + (time ? '?t=' + time : '');
  } else if (host === 'tiktok.com') {
    if (/^\/@[A-Za-z0-9._]+\/(?:video|photo)\/\d+$/.test(path)) out = 'https://www.tiktok.com' + path;
  } else if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
    if (/^\/[A-Za-z0-9]+$/.test(path)) out = 'https://' + host + path + '/';
  }
  return out && out.length <= 300 ? out : null;
}
// Plattform und – wo die Adresse ihn enthält – der Account, von dem das Video stammt
export function betaLinkInfo(url) {
  let u;
  try { u = new URL(url); } catch (e) { return null; }
  const h = u.hostname.replace(/^(www|m)\./, '');
  const platform = h === 'instagram.com' ? 'Instagram' : (h === 'youtu.be' || h === 'youtube.com') ? 'YouTube' : /(^|\.)tiktok\.com$/.test(h) ? 'TikTok' : null;
  if (!platform) return null;
  let handle = null, m;
  if (platform === 'Instagram' && (m = u.pathname.match(/^\/([A-Za-z0-9._]+)\/(?:p|reel|reels|tv)\//))) handle = '@' + m[1];
  if (platform === 'TikTok' && (m = u.pathname.match(/^\/(@[A-Za-z0-9._]+)\//))) handle = m[1];
  return { platform, handle };
}
// Gültige Beta-Videos der Route samt eintragender Person (die Datenbank führt drei gleich lange Listen)
export function routeBetaList(route) {
  const urls = (route && route.betaUrls) || [];
  return urls.map((u, i) => ({ url: normalizeBetaUrl(u), by: route.betaBys?.[i] || null, at: route.betaAts?.[i] || null })).filter(x => x.url);
}
// Beta-Videos in eigener Farbe (--beta, Neon-Pink wie die Kamera an den Routenpunkten), nicht in der Akzentfarbe
export const BETA_BTN_STYLE = 'border-color: var(--beta); background: color-mix(in srgb, var(--beta) 16%, transparent); box-shadow: 0 0 12px color-mix(in srgb, var(--beta) 22%, transparent);';
export const betaLabel = url => { const i = betaLinkInfo(url); return i ? (i.handle ? i.handle + ' · ' + i.platform : i.platform) : ''; };
export function betaLinkHtml(route) {
  const list = routeBetaList(route);
  if (!list.length) return '';
  if (list.length === 1) {
    return `<a href="${escapeHtmlText(list[0].url)}" target="_blank" rel="noopener noreferrer" class="mri-row">
            <span class="mri-zeile"><span class="mri-beta-ico" aria-hidden="true">🎬</span><b>Beta ansehen</b></span>
            <span class="min-w-0 truncate text-xs text-slate-400">${escapeHtmlText(betaLabel(list[0].url))} ↗</span>
          </a>${betaByShown(route) && list[0].by ? '<p id="mri-beta-by" class="-mt-2 pb-2.5 text-[10px] text-slate-500"></p>' : ''}`;
  }
  return `<button type="button" data-on-click="openBetaPicker(${jsAttrArg(String(route.id))})" class="mri-row w-full text-left">
          <span class="mri-zeile"><span class="mri-beta-ico" aria-hidden="true">🎬</span><b>Beta ansehen</b></span>
          <span class="text-xs text-slate-400">${list.length} Videos ›</span>
        </button>`;
}
// Wer einen Link eingetragen hat (setzt die Datenbank per Trigger): sichtbar für alle, die in dieser Halle Routen
// bearbeiten dürfen – so lässt sich ein unpassender Link zuordnen und entfernen.
export const betaByNames = {};
export function betaByShown(route) {
  const role = partnerRoleFor(route.gymName);
  return role === 'admin' || role === 'setter';
}
export async function betaByText(by, at) {
  const id = String(by);
  const when = at ? new Date(at).toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
  let name;
  if (currentAuthUser && id === String(currentAuthUser.id)) name = 'dir';
  else {
    const member = socAnyMember(id);   // in Community-Hallen: Anzeigename (Deckname anonymer Personen)
    if (member?.username) betaByNames[id] = member.username;
    if (betaByNames[id] === undefined) {
      try {
        const { data } = await supabaseClient.from('profiles').select('username').eq('id', id).maybeSingle();
        betaByNames[id] = data?.username || null;
      } catch (e) { betaByNames[id] = null; }
    }
    name = betaByNames[id] || 'einem gelöschten Konto';
  }
  return `Eingetragen von ${name}${when ? ` am ${when}` : ''}`;
}
export async function mriFillBetaBy(route) {
  const el = document.getElementById('mri-beta-by');
  const list = routeBetaList(route);
  if (!el || list.length !== 1 || !list[0].by || !betaByShown(route)) return;
  const txt = await betaByText(list[0].by, list[0].at);
  if (String(activeInteractionRouteId) === String(route.id)) el.textContent = txt;
}
// Mehrere Videos: Auswahlfenster statt drei Knöpfen in der Routenansicht
export function openBetaPicker(id) {
  const route = routeByIdAny(id);
  if (!route) return;
  const list = routeBetaList(route), shown = betaByShown(route);
  document.getElementById('beta-pick-list').innerHTML = list.map((b, i) => `
        <a href="${escapeHtmlText(b.url)}" target="_blank" rel="noopener noreferrer" class="block rounded-xl border px-3 py-2.5 transition hover:brightness-110" style="${BETA_BTN_STYLE}">
          <span class="flex items-center justify-between gap-2">
            <span class="font-bold text-sm" style="color: var(--beta)">🎬 Video ${i + 1}</span>
            <span class="min-w-0 truncate text-[11px] text-slate-300">${escapeHtmlText(betaLabel(b.url))} ↗</span>
          </span>
          ${shown && b.by ? `<span class="block mt-0.5 text-[10px] text-slate-400" data-beta-by="${i}"></span>` : ''}
        </a>`).join('');
  openModal('beta-pick-modal');
  if (shown) list.forEach(async (b, i) => {
    if (!b.by) return;
    const txt = await betaByText(b.by, b.at);
    const el = document.querySelector(`#beta-pick-list [data-beta-by="${i}"]`);
    if (el) el.textContent = txt;
  });
}

// Melden nur bei Routen anderer Personen (Community- und Partnerhallen)
export function mriMeldbar(route) {
  return !!currentAuthUser && !!route && String(route.createdBy || '') !== String(currentAuthUser.id)
    && (!!route.createdBy || !!scales[route.gymName]?.isPartner);
}
export function mriMelden() {
  const r = mapRoutes.find(x => String(x.id) === String(activeInteractionRouteId));
  if (!r) return;
  openMelden('route', r.id, `${r.name || holdColorLabel(r.holdColor) || 'Route'} · ${r.grade || ''}`, r.createdBy || '', communityGymMeta[String(r.gymId)]?.communityId || '');
}
export function openMapInteractionModal(routeId) {
  const route = mapRoutes.find(r => r.id === routeId || r.id === String(routeId) || r.id === Number(routeId));
  if (!route) return;
  clearTimeout(mriSaveTimer); mriSaveTimer = null; mriDirty = false; mriSetSaveState('');

  assignActiveInteractionRouteId(route.id);
  const buildMode = inRouteBuildMode();
  const delBtn = document.getElementById('mri-delete-btn');
  if (delBtn) delBtn.classList.toggle('hidden', !buildMode);   // Löschen nur im Baumodus
  document.getElementById('mri-report-btn')?.classList.toggle('hidden', !mriMeldbar(route) || buildMode);
  // Neigung/Stil/Grifftyp: im Setzmodus offen und änderbar, sonst zugeklappt und nur lesbar
  const tagFields = document.getElementById('mri-tag-fields');
  tagFields.classList.toggle('is-readonly', !buildMode);
  tagFields.querySelectorAll('input, button').forEach(el => { el.disabled = !buildMode; });
  document.getElementById('mri-tag-details').open = buildMode;
  document.getElementById('mri-route-id').value = route.id;
  rkKopfFarbe('mri-kopf', route.holdColor);
  const detailsBox = document.getElementById('mri-details-box');
  // Routenkarte: Grad in den anderen Skalen (FB/V) und Hängezeit (unten neben „Mehr“); das Schraubdatum steht nur beim Routesetzen
  const gScale = scales[route.gymName];
  const otherScales = routeIsClimb(route) ? [] : gradUmrechnung(gScale, route.grade);
  const hang = route.setDate ? hangTimeShort(getDaysUntilReset(route.setDate, route.gymName), route.setDate) : '';
  document.getElementById('mri-hang').textContent = hang;
  document.getElementById('mri-subtitle').innerHTML = [route.gymName !== getMapGymName() || !route.sectorName ? route.gymName : '', route.sectorName, ...otherScales]
    .filter(Boolean).map(x => `<span>${escapeHtmlText(x)}</span>`).join(', ');
  detailsBox.innerHTML = `
        <div id="mri-own-name"></div>
        ${renderClimbDetailsHtml(route)}
        ${renderRouteHangHtml(route)}
      `;
  const betaBox = document.getElementById('mri-beta-box');
  betaBox.innerHTML = betaLinkHtml(route);
  betaBox.classList.toggle('hidden', !betaBox.innerHTML);
  mriVerlaufOffen = false;
  mriRenderOwnName(route);
  mriFillBetaBy(route);
  detailsBox.classList.toggle('hidden', !detailsBox.textContent.trim());   // nichts anzuzeigen: Karte ausblenden
  document.getElementById('mri-opinion').innerHTML = `<span>Setter:</span> <b>${(SOC_FEEL[route.gradeOpinion] || SOC_FEEL.fair).label}</b>`;

  const interaction = route.interaction || { status: 'open', rating: 0, comment: '' };
  document.getElementById('mri-status').value = interaction.status || 'open';
  document.getElementById('mri-rating').value = interaction.rating || 0;
  syncMriRatingStars();
  document.getElementById('mri-feel').value = SOC_FEEL[interaction.feel] ? interaction.feel : '';
  syncMriFeel();
  renderMriRatingAvg(route);
  document.getElementById('mri-attempts').value = interaction.attempts || '';
  mriVersucheVor = mriVersucheTop = null;
  document.getElementById('mri-topped-date').value = isoLocalDate(interaction.toppedAt);
  document.getElementById('mri-topped-unknown').value = routeToppedUnknown(route) ? '1' : '';
  repeatSet('mri', routeRepeatCount(route));
  initClimbFieldPlaceholders();
  document.getElementById('mri-climb-fields').classList.toggle('hidden', !routeIsClimb(route) || !buildMode);   // ändern nur beim Routensetzen, sonst stehen die Angaben oben
  if (routeIsClimb(route)) setClimbFields('mri', route.climb);
  applySectorInclines();
  document.getElementById('mri-incline').value = route.incline || '';
  document.getElementById('mri-incline-hint').innerText = route.inclineAuto ? `· aus Sektor${route.sectorName ? ` „${route.sectorName}“` : ''}` : '';
  const _mriSt = tagArr(route.styles), _mriHo = tagArr(route.holdTypes);
  document.querySelectorAll('input.mri-style-check').forEach(el => { el.checked = _mriSt.includes(el.value); });
  document.querySelectorAll('input.mri-hold-check').forEach(el => { el.checked = _mriHo.includes(el.value); });
  syncCruxChips(document.getElementById('mri-tag-fields'), routeCrux(route));   // Crux in der Signalfarbe (nur Anzeige)
  const pending = mriPendingForms.get(String(route.id));   // speichert gerade noch im Hintergrund
  if (pending) mriApplyPendingForm(pending);
  onMriStatusChange();
  rememberToppedDate('mri');
  // Nachtragen-Modus: ein neuer Top steht gleich auf „Früher“ (nach rememberToppedDate, damit es als Änderung zählt)
  if (!pending && mapBackfillOn(route.gymName) && !interaction.toppedAt) { document.getElementById('mri-topped-unknown').value = '1'; onMriStatusChange(); }

  document.getElementById('mri-card').classList.remove('blitz');
  openModal('map-interaction-modal');
  rsRenderBox(route);         // Route senden
  socRenderRouteBox(route);   // Social Tab: Kleingruppen-Bereich (lädt im Hintergrund)
  rlRenderRouteBox(route);    // Routenlisten, in denen die Route steckt (mit Notiz)
}

// Projekt-Ansicht: zeigt Versuche/Dauer und die Aktionen „Projekt getoppt“ / „Projekt streichen“
export function updateMriProjectPanel() {
  mriVerlaufSync();
  const panel = document.getElementById('mri-project-panel');
  if (!panel) return;
  const isProj = document.getElementById('mri-status').value === 'project';
  panel.classList.toggle('hidden', !isProj);
  if (!isProj) return;
  loadConfetti().catch(() => {});   // schon vorladen, damit das Konfetti beim Toppen sofort startet
  const id = String(activeInteractionRouteId);
  const route = mapRoutes.find(r => String(r.id) === id);
  const startIso = routeExtras[id]?.projectAt || route?.interaction?.projectAt || null;
  const days = startIso ? Math.max(0, Math.floor((Date.now() - Date.parse(startIso)) / 86400000)) : null;
  const att = parseInt(document.getElementById('mri-attempts').value) || 0;
  const parts = [];
  if (att > 0) parts.push(`${att} ${att === 1 ? 'Versuch' : 'Versuche'}`);
  if (days !== null && Number.isFinite(days)) parts.push(days === 0 ? 'seit heute' : `seit ${days} ${days === 1 ? 'Tag' : 'Tagen'}`);
  document.getElementById('mri-project-info').innerText = parts.length ? parts.join(' · ') : 'Bleib dran – der Durchstieg kommt!';
}

// „Projekt getoppt“ bzw. „Projekt streichen“ direkt aus der Routenansicht
export async function mriProjectAction(action, keepOpen = false) {
  const sel = document.getElementById('mri-status');
  if (action === 'drop') {
    if (!await uiConfirm('Projekt wirklich streichen? Die Route wird wieder auf „Offen“ gesetzt.')) return;
    sel.value = 'open';
    document.getElementById('mri-attempts').value = '';
  } else {
    if (!(await confirmProjectTop('topped'))) return;
    mriVersucheBeiStatus('topped');
    sel.value = 'topped';
  }
  onMriStatusChange();
  clearTimeout(mriSaveTimer); mriSaveTimer = null; mriDirty = false;
  let guard = 0;
  while (mriSaving && guard++ < 100) await new Promise(r => setTimeout(r, 50));
  await saveMapRouteInteraction({ preventDefault() {} }, { projectAction: action, keepOpen });
}

// ---------- Konfetti beim getoppten Projekt (canvas-confetti, wird erst bei Bedarf nachgeladen) ----------
export const CONFETTI_SRC = 'vendor/canvas-confetti-1.9.3.min.js';
export let confettiLoading = null;
export function loadConfetti() {
  if (!confettiLoading) {
    confettiLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = CONFETTI_SRC; s.async = true;
      // Eigene Instanz OHNE Web Worker: die Bibliothek baut ihren Worker sonst aus einer blob:-Adresse, und die
      // Content-Security-Policy (worker-src 'self') blockiert das – dann erscheint kein Konfetti.
      s.onload = () => window.confetti ? resolve(window.confetti.create(null, { resize: true, useWorker: false })) : reject();
      s.onerror = () => { confettiLoading = null; s.remove(); reject(); };   // offline: später erneut versuchen
      document.head.appendChild(s);
    });
  }
  return confettiLoading;
}
// CSS-Farbe (auch var()/rgb()) als Hex – canvas-confetti versteht nur Hex
export function cssColorHex(css) {
  const el = document.createElement('span');
  el.style.color = css; el.style.display = 'none';
  document.body.appendChild(el);
  const m = getComputedStyle(el).color.match(/\d+(\.\d+)?/g) || [];
  el.remove();
  return m.length >= 3 ? '#' + m.slice(0, 3).map(n => Math.round(Number(n)).toString(16).padStart(2, '0')).join('') : null;
}
// palette 'neon': Next-Level-Jubel im Neon-Verlauf (Lime, Cyan, Fuchsia)
export async function celebrateWithConfetti(palette) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let confetti;
  try { confetti = await loadConfetti(); } catch (e) { return; }   // ohne Konfetti weiter – der Glückwunsch steht trotzdem
  // Farben aus dem App-Design: Akzent (zwei Töne), Gold und ein helles Weiß – passt in Dark und Light
  // Array: eigene Farben (z. B. Stufenfarbe einer Trophäe), als CSS-Farben
  const colors = Array.isArray(palette) ? palette.map(cssColorHex).filter(Boolean)
    : palette === 'neon' ? ['#a3e635', '#22d3ee', '#e879f9', '#c084fc', '#f8fafc']
    : ['var(--accent)', 'rgb(var(--ac-300))', 'rgb(var(--ac-500))', 'rgb(var(--gold))', '#f8fafc'].map(cssColorHex).filter(Boolean);
  const base = { colors, zIndex: 90, disableForReducedMotion: true };
  // 1) Zwei Konfetti-Kanonen von links und rechts unten
  confetti({ ...base, particleCount: 80, angle: 60, spread: 60, startVelocity: 68, origin: { x: 0, y: 1 } });
  confetti({ ...base, particleCount: 80, angle: 120, spread: 60, startVelocity: 68, origin: { x: 1, y: 1 } });
  // 2) Danach kurzer, sanfter Regen von oben
  setTimeout(() => {
    const end = Date.now() + 1600;
    (function rain() {
      // je Aufruf eine zufällige Farbe: bei nur 2 Teilchen nähme die Bibliothek sonst immer die ersten beiden (nur Grün)
      confetti({ ...base, colors: [colors[Math.floor(Math.random() * colors.length)]], particleCount: 2, angle: 270, spread: 70, startVelocity: 6, gravity: 0.7, drift: (Math.random() - 0.5) * 0.8,
        ticks: 320, scalar: 0.9, origin: { x: Math.random(), y: -0.05 } });
      if (Date.now() < end) requestAnimationFrame(rain);
    })();
  }, 350);
}

export let pendingProjectTopInfo = null;
export function showProjectToppedModal(info) {
  pendingProjectTopInfo = info;
  // Wort für Wort in eigene spans, damit die Übersetzung die Farbe erkennt („Level 6 Holz“ → „Level 6 Wood“)
  document.getElementById('ptm-route').innerHTML = String(info.label || '').split(' ').map(w => `<span>${escapeHtmlText(w)}</span>`).join(' ');
  const chips = [];
  const chip = (n, w) => `<span class="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"><span class="font-bold" style="color: var(--accent)">${n}</span> <span>${w}</span></span>`;
  if (info.attempts > 0) chips.push(chip(info.attempts, info.attempts === 1 ? 'Versuch' : 'Versuche'));
  if (info.days !== null && info.days > 0) chips.push(chip(info.days, info.days === 1 ? 'Tag' : 'Tage'));
  document.getElementById('ptm-stats').innerHTML = chips.join('');
  const pg = document.getElementById('ptm-goals'), reached = info.goals || [];
  pg.innerHTML = reached.length ? `<p class="text-[11px] font-bold uppercase text-slate-400">🏁 Ziel erreicht</p>${goalReachedListHtml(reached)}` : '';
  pg.classList.toggle('hidden', !reached.length);
  openModal('project-top-modal');
  celebrateWithConfetti(reached.some(g => g.type === 'next_level') ? 'neon' : '');
}

export function startProjectInsightEntry() {
  const info = pendingProjectTopInfo;
  closeModal('project-top-modal');
  openEntryModal();
  if (info) {
    // Kein Emoji im Eingabefeld (dort kann es nicht durch das Lucide-Symbol ersetzt werden) – das Symbol steht in der Überschrift
    document.getElementById('entry-modal-title').innerText = '🏆 Erkenntnis festhalten';
    document.getElementById('e-title').value = `Projekt durchstiegen: ${info.label}`;
    const gymSel = document.getElementById('e-gym');
    if (info.gym && [...gymSel.options].some(o => o.value === info.gym)) gymSel.value = info.gym;
  }
  const c = document.getElementById('e-content');
  c.placeholder = 'Was hat den Durchbruch gebracht? Welche Lösung, welcher Zug oder welche Erkenntnis nimmst du mit?';
  c.focus();
}

// Versuche beim Statuswechsel (Nutzer*in 25.12.2026): Der Top selbst ist der letzte Versuch – aus 4 gezählten werden 5, wie im
// Quick Mode. Ohne gezählte Versuche bleibt das Feld leer. Zurück vor dem Schließen stellt die alte Zahl wieder her, außer
// sie wurde inzwischen von Hand geändert.
export let mriVersucheVor = null;   // { n: Zahl vor dem Top, gesetzt: von hier eingetragene Zahl }
export let mriVersucheTop = null;   // Zahl eines schon gespeicherten Tops, solange „Flash“ (= 1) gewählt ist
export function mriVersucheBeiStatus(neu) {
  const el = document.getElementById('mri-attempts'), alt = document.getElementById('mri-status').value;
  if (alt === neu) return;
  const top = st => st === 'topped' || st === 'flashed', n = parseInt(el.value) || 0;
  if (!top(alt) && top(neu)) mriVersucheVor = { n, gesetzt: 0 };
  if (!mriVersucheVor) {   // Route war beim Öffnen schon geschafft: aus Versehen Flash und zurück darf die Zahl nicht verlieren
    if (alt === 'topped' && neu === 'flashed') mriVersucheTop = n;
    else if (alt === 'flashed' && mriVersucheTop !== null) { el.value = mriVersucheTop || ''; mriVersucheTop = null; }
    return;
  }
  if (neu === 'flashed') { mriVersucheVor.gesetzt = 1; return; }   // die 1 trägt syncRouteStatusFields ein
  if (alt === 'topped' && n !== mriVersucheVor.gesetzt) { mriVersucheVor = null; return; }
  const zahl = neu === 'topped' ? (mriVersucheVor.n ? mriVersucheVor.n + 1 : 0) : mriVersucheVor.n;
  el.value = zahl || '';
  if (neu === 'topped') mriVersucheVor.gesetzt = zahl; else mriVersucheVor = null;
}
// Status-Karte in der Routenansicht gewählt
export function setMriStatus(v) {
  const card = document.getElementById('mri-card');
  card.classList.remove('blitz'); void card.offsetWidth; card.classList.toggle('blitz', v !== 'open');   // leuchtet einmal kurz in der Statusfarbe
  mriVersucheBeiStatus(v);
  // neuer Top ohne Versuchszahl: Verlauf gleich offen, damit man sie eintragen kann
  if (v === 'topped' && document.getElementById('mri-status').value !== v && !document.getElementById('mri-attempts').value) mriVerlaufOffen = true;
  document.getElementById('mri-status').value = v;
  onMriStatusChange();
}

// Versuche-Ticker: − / + statt Tippen (leer = keine Angabe)
export function stepAttempts(id, d) {
  const el = document.getElementById(id);
  if (!el || el.readOnly) return;
  const v = (parseInt(el.value) || 0) + d;
  el.value = v >= 1 ? String(v) : '';
  el.dispatchEvent(new Event('input', { bubbles: true }));   // Projekt-Anzeige + Auto-Save der Routenansicht
}
// Status-Felder (Versuche, Durchstiegsdatum) für Routenansicht (p = 'mri') und Setz-Dialog (p = 'mr')
export function setRouteStatusField(p, v) {
  if (p === 'mri') { setMriStatus(v); return; }
  document.getElementById(`${p}-status`).value = v;
  syncRouteStatusFields(p);
}
export function syncRouteStatusFields(p) {
  const status = document.getElementById(`${p}-status`).value;
  // Karten an den (evtl. per Code gesetzten) Status angleichen
  document.querySelectorAll(`input.${p}-status-radio`).forEach(el => { el.checked = el.value === status; });
  const input = document.getElementById(`${p}-attempts`);
  const hint = document.getElementById(`${p}-attempts-hint`);
  const flash = status === 'flashed';
  document.getElementById(`${p}-attempts-wrap`).classList.toggle('hidden', status === 'open' || flash);   // Flash = 1. Versuch, nichts einzutragen
  if (flash) input.value = 1;
  input.readOnly = flash;
  input.classList.toggle('opacity-60', flash);
  document.querySelectorAll(`[data-step-for="${p}-attempts"]`).forEach(b => { b.disabled = flash; });
  hint.innerText = flash ? '(Flash-Begehung = 1. Versuch)'
    : (status === 'project' || status === 'attempted') ? '(bisherige Versuche)' : '(bis zum Durchstieg)';
  const top = status === 'topped' || flash;
  document.getElementById(`${p}-topped-wrap`).classList.toggle('hidden', !top);
  document.getElementById(`${p}-repeat-wrap`).classList.toggle('hidden', !top);   // Wiederholung nur bei Durchstieg/Flash
  document.getElementById(`${p}-topped-label`).innerText = flash ? 'Geflasht am' : 'Durchstiegen am';
  const dateEl = document.getElementById(`${p}-topped-date`);
  dateEl.max = todayLocalIso();
  const unknown = document.getElementById(`${p}-topped-unknown`);
  if (top && !dateEl.value && unknown?.value !== '1') dateEl.value = todayLocalIso();
  if (p === 'mri') mriRenderToppedSeg();
}

// Wann durchstiegen? Heute · Gestern · Datum · Früher (23.12.2026). „Früher“ = weiß nicht mehr wann: kein Datum,
// keine Session, zählt nicht in Zeiträumen/Challenges/Heatmap – aber für Stand und Pyramide.
export const mriYesterdayIso = () => isoLocalDate(new Date(Date.now() - 864e5).toISOString());
// Top/Flash: „3 Versuche, heute, 2× wiederholt“ klein im Kopf statt drei Eingaben; Antippen klappt sie auf. Bei Projekt/Versucht
// steht der Versuchszähler direkt da (dort ist er die Hauptsache).
export let mriVerlaufOffen = false;
export function mriVerlaufToggle() { mriVerlaufOffen = !mriVerlaufOffen; mriVerlaufSync(); }
export function mriVerlaufSync() {
  const btn = document.getElementById('mri-verlauf-btn');
  if (!btn) return;
  const st = document.getElementById('mri-status').value, top = st === 'topped' || st === 'flashed';
  btn.classList.toggle('hidden', !top);
  btn.setAttribute('aria-expanded', String(mriVerlaufOffen));
  document.getElementById('mri-verlauf').classList.toggle('hidden', top && !mriVerlaufOffen);
  if (!top) return;
  const n = parseInt(document.getElementById('mri-attempts').value) || 0, rep = repeatGet('mri');
  const date = document.getElementById('mri-topped-date').value;
  const when = document.getElementById('mri-topped-unknown').value === '1' ? 'früher' : date === todayLocalIso() ? 'heute' : date === mriYesterdayIso() ? 'gestern'
    : date ? new Date(`${date}T12:00:00`).toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit', ...(date.slice(0, 4) === todayLocalIso().slice(0, 4) ? {} : { year: 'numeric' }) }) : '';
  document.getElementById('mri-verlauf-txt').innerHTML = [st === 'flashed' ? 'Im 1. Versuch' : n ? `${n} ${n === 1 ? 'Versuch' : 'Versuche'}` : '', when, rep ? `${rep}× wiederholt` : '']
    .filter(Boolean).map(x => `<span>${escapeHtmlText(x)}</span>`).join(', ') || '<span>Geschafft</span>';
}
export function mriRenderToppedSeg() {
  const seg = document.getElementById('mri-topped-seg');
  if (!seg) return;
  const date = document.getElementById('mri-topped-date').value;
  const unknown = document.getElementById('mri-topped-unknown').value === '1';
  const when = unknown ? 'unknown' : date === todayLocalIso() ? 'today' : date === mriYesterdayIso() ? 'yesterday' : date ? 'date' : '';
  seg.querySelectorAll('[data-when]').forEach(el => el.classList.toggle('on', el.dataset.when === when));
  const txt = document.getElementById('mri-topped-date-txt');
  if (txt) txt.textContent = when === 'date' ? new Date(`${date}T12:00:00`).toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit' }) : 'Datum';
  document.getElementById('mri-topped-unknown-hint')?.classList.toggle('hidden', !unknown);
  mriVerlaufSync();
}
export function mriSetToppedWhen(when) {
  const dateEl = document.getElementById('mri-topped-date');
  const unknown = document.getElementById('mri-topped-unknown');
  if (when === 'today') dateEl.value = todayLocalIso();
  else if (when === 'yesterday') dateEl.value = mriYesterdayIso();
  if (when === 'unknown') { unknown.value = '1'; dateEl.value = ''; } else unknown.value = '';
  mriRenderToppedSeg();
  if (when !== 'date') mriAutoSave();   // das Datumsfeld löst selbst ein change am Formular aus
}
export function mriPickToppedDate(el) { try { el.showPicker(); } catch (e) { /* ältere Browser: Feld öffnet sich selbst */ } }

// Durchstiegsdatum nur weitergeben, wenn es gegenüber dem Öffnen geändert wurde – sonst bleibt der gespeicherte Zeitpunkt
export function rememberToppedDate(p) {
  const el = document.getElementById(`${p}-topped-date`); el.dataset.initial = el.value;
  const u = document.getElementById(`${p}-topped-unknown`); if (u) u.dataset.initial = u.value;
}
// 'unknown' = auf „Früher“ umgestellt
export function changedToppedDate(p) {
  const el = document.getElementById(`${p}-topped-date`);
  const u = document.getElementById(`${p}-topped-unknown`);
  if (u) {
    const now = u.value === '1', was = u.dataset.initial === '1';
    if (now) return was ? null : 'unknown';
    if (was && el.value) return el.value;
  }
  return el.value && el.value !== (el.dataset.initial || '') ? el.value : null;
}

export function onMriStatusChange() {
  syncRouteStatusFields('mri');
  updateMriProjectPanel();
  const status = document.getElementById('mri-status').value;
  const card = document.getElementById('mri-card');
  if (card) card.dataset.st = status || 'open';   // Verlaufsrahmen in der Statusfarbe (css/stile.css, #mri-card)
  const saved = mriSavedStatus(mapRoutes.find(r => String(r.id) === String(activeInteractionRouteId)));
  document.getElementById('mri-status-pending')?.classList.toggle('hidden', status === saved);
  chRenderRouteBox();   // Challenge-Kasten: „zählt, sobald du die Route schließt“
}
// Status sofort speichern (wie „Projekt getoppt“), Routenkarte bleibt offen – für „Für Challenge abhaken“ und dessen ↺
export async function mriSaveStatusNow() {
  clearTimeout(mriSaveTimer); mriSaveTimer = null; mriDirty = false;
  let guard = 0;
  while (mriSaving && guard++ < 100) await new Promise(r => setTimeout(r, 50));
  const ok = await saveMapRouteInteraction({ preventDefault() {} }, { keepOpen: true });
  onMriStatusChange();
  rememberToppedDate('mri');
  return ok;
}

// Alle Werte der Routenkarte auf einmal lesen – beim Hintergrund-Speichern ist die Karte schon zu bzw. zeigt eine andere Route
export function mriReadForm() {
  const feelV = document.getElementById('mri-feel').value;
  return {
    routeId: activeInteractionRouteId,
    status: document.getElementById('mri-status').value,
    styles: Array.from(document.querySelectorAll('input.mri-style-check:checked')).map(el => el.value),
    holds: Array.from(document.querySelectorAll('input.mri-hold-check:checked')).map(el => el.value),
    climb: readClimbFields('mri'),
    rating: parseInt(document.getElementById('mri-rating').value) || 0,
    feel: SOC_FEEL[feelV] ? feelV : null,
    comment: mapRoutes.find(r => String(r.id) === String(activeInteractionRouteId))?.interaction?.comment || '',   // Notizfeld seit 25.12.2026 weg: frühere Notizen unverändert mitspeichern
    attempts: parseInt(document.getElementById('mri-attempts').value) || null,
    toppedDate: changedToppedDate('mri'),
    incline: document.getElementById('mri-incline').value || null,
    repeats: repeatGet('mri')
  };
}

export async function saveMapRouteInteraction(e, opts = {}) {
  if (e && e.preventDefault) e.preventDefault();
  const f = opts.form || mriReadForm();   // Formularwerte sofort sichern (vor jedem await)
  const routeId = f.routeId;
  if (routeId == null) return false;
  // Der Status wird erst beim Schließen (opts.final) bzw. über „Projekt getoppt“ gespeichert – das automatische
  // Zwischenspeichern behält den bisherigen Status, damit ein Vertippen nicht sofort als Top/Flash zählt.
  const savedRoute = mapRoutes.find(r => String(r.id) === String(routeId));
  const savedStatus = savedRoute?.interaction?.status || 'open';
  const statusDeferred = opts.auto && !opts.final;
  // Routenkarte geschlossen (Nutzer*in 31.12.2026): lokal nachziehen, sofort feiern, erst danach in Ruhe neu laden – wie der Quick Mode
  const sofort = !!(opts.final && opts.background && !opts.quick);
  const status = statusDeferred ? savedStatus : f.status;
  const snapStyles = f.styles, snapHolds = f.holds, snapClimb = f.climb;
  const rating = f.rating, feel = f.feel, comment = f.comment;
  // Versuche hängen am Status (Flash = 1): solange der neue Status nicht gespeichert wird, bleiben sie unverändert
  const statusPending = statusDeferred && f.status !== savedStatus;
  const attempts = statusPending ? (savedRoute?.interaction?.attempts ?? null) : f.attempts;
  const toppedDate = statusPending ? null : f.toppedDate;
  const incline = f.incline;

  const route = mapRoutes.find(r => String(r.id) === String(routeId));
  if (!route) return false;
  const actBefore = { ...(route.interaction || {}) };
  const prevStatus = route?.interaction?.status || 'open';
  const progress = recordRouteProgress(routeId, prevStatus, status, attempts || 0, toppedDate);
  // Nachgetragen: Nachtragen-Modus der Halle bzw. Top ohne Datum („Früher“)
  const backfill = statusPending ? false : !!f.backfill || mapBackfillOn(route.gymName);
  const toppedUnknown = goalIsTop(status) && !progress.toppedAt && (toppedDate === 'unknown' || routeToppedUnknown(route));
  const prevRepeat = route.interaction?.repeatedAt || null;
  const repeats = statusPending ? undefined : (goalIsTop(status) ? f.repeats : 0);   // undefined: unverändert lassen
  const repeatedAt = statusPending ? (goalIsTop(status) ? prevRepeat : null) : routeRepeatAt(route, status, repeats);
  rememberRouteRepeat(routeId, repeatedAt);
  // Neue Aktivität an einer ausgeblendeten Route blendet sie in der eigenen Statistik wieder ein
  const unhide = !!route?.interaction?.hiddenInStats && status !== prevStatus && status !== 'open';
  if (unhide && routeExtras[String(routeId)]?.hiddenInStats) { delete routeExtras[String(routeId)].hiddenInStats; saveRouteExtras(); }

  // Projekt getoppt? -> nach dem Speichern Glückwunsch + Angebot für einen Logbuch-Eintrag
  const isTopSt = st => st === 'topped' || st === 'flashed';
  let celebrate = null;
  if (route && isTopSt(status) && !isTopSt(prevStatus) && (prevStatus === 'project' || opts.projectAction === 'top')) {
    const startIso = progress.projectAt || null;
    const d = startIso ? Math.floor((Date.now() - Date.parse(startIso)) / 86400000) : null;
    celebrate = { label: ownRouteLabel(route), gym: route.gymName || '', attempts: progress.attempts || 0, days: (d !== null && Number.isFinite(d)) ? Math.max(0, d) : null };
  }

  // Neigung der Route ändern (lokal, DB nur wenn Spalte vorhanden)
  if (route && (route.incline || null) !== incline) {
    routeExtras[String(routeId)] = { ...(routeExtras[String(routeId)] || {}), incline, inclineManual: true };
    saveRouteExtras();
    if (currentAuthUser) {
      try { await supabaseClient.from('gym_map_routes').update({ incline }).eq('id', routeId); } catch (err) { /* Spalte evtl. nicht vorhanden */ }
    }
    route.incline = incline;
    route.inclineAuto = false;
  }

  // Stil & Grifftyp ändern (lokal, DB nur wenn Spalten vorhanden)
  if (route) {
    const newStyles = snapStyles;
    const newHolds = snapHolds;
    const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
    if (!sameSet(tagArr(route.styles), newStyles) || !sameSet(tagArr(route.holdTypes), newHolds)) {
      routeExtras[String(routeId)] = { ...(routeExtras[String(routeId)] || {}), styles: newStyles, holdTypes: newHolds, tagsEdited: true };
      saveRouteExtras();
      if (currentAuthUser) {
        try { await supabaseClient.from('gym_map_routes').update({ styles: newStyles, hold_types: newHolds }).eq('id', routeId); } catch (err) { /* Spalten evtl. nicht vorhanden */ }
      }
      route.styles = newStyles;
      route.holdTypes = newHolds;
    }
  }

  // Kletterdaten ändern (lokal, DB nur wenn Spalte climb_data vorhanden)
  if (route && routeIsClimb(route)) {
    const nc = { ...(route.climb || {}), ...snapClimb };
    if (JSON.stringify(nc) !== JSON.stringify(route.climb || {})) {
      routeExtras[String(routeId)] = { ...(routeExtras[String(routeId)] || {}), climb: nc, discipline: 'climb' };
      saveRouteExtras();
      if (currentAuthUser) {
        try { await supabaseClient.from('gym_map_routes').update({ climb_data: nc }).eq('id', routeId); } catch (err) { /* Spalte evtl. nicht vorhanden */ }
      }
      route.climb = nc;
    }
  }

  if (currentAuthUser) {
    const baseRow = {
      route_id: routeId,
      user_id: currentAuthUser.id,
      status: status,
      rating: rating > 0 ? rating : null,
      comment: comment || null
    };
    // Erst mit den neuen Spalten versuchen, bei fehlenden Spalten ohne sie speichern (Daten bleiben dann lokal)
    const doUpsert = async (st) => {
      const base = { ...baseRow, status: st };
      let error = await upsertRouteInteraction({
        ...base,
        attempts: progress.attempts ?? null,
        project_started_at: progress.projectAt || null,
        topped_at: progress.toppedAt || null,
        repeated_at: st === status ? repeatedAt : null,
        feel,
        ...(unhide ? { hidden_in_stats: false } : {})
      });
      if (error && /column|schema cache/i.test(error.message || '')) {
        ({ error } = await supabaseClient.from('map_route_interactions').upsert(base, { onConflict: 'route_id, user_id' }));
      }
      return error;
    };
    let error = await doUpsert(status);
    const xKey = String(routeId);
    if (error && /status_check/i.test(error.message || '') && status !== 'open') {
      // Alte DB-Constraint kennt den Status nicht: als 'open' speichern, echten Status lokal merken
      error = await doUpsert('open');
      if (!error) {
        routeExtras[xKey] = { ...(routeExtras[xKey] || {}), status };
        saveRouteExtras();
        console.warn('map_route_interactions_status_check: bitte fix_status_check.sql in Supabase ausführen.');
      }
    } else if (!error && routeExtras[xKey] && routeExtras[xKey].status) {
      delete routeExtras[xKey].status;
      saveRouteExtras();
    }

    if (error) {
      if (opts.background) { showAppToast(`Route konnte nicht gespeichert werden: ${error.message}`); return false; }
      if (opts.auto) { mriSetSaveState('error', error.message); return false; }
      alert("Fehler beim Speichern der Interaktion: " + error.message);
      return false;
    }
    await logRouteActivity(route, actBefore, { status, attempts: progress.attempts, projectAt: progress.projectAt, toppedAt: progress.toppedAt, repeatedAt, repeats, backfill, toppedUnknown, quiet: !!opts.quick, herkunft: f.herkunft });
    if (!backfill && !toppedUnknown) { const feed = postRouteFeedEvents(route, prevStatus, status); if (!sofort) await feed; }   // Nachgetragenes nicht in den Feed
    if (opts.quick || sofort || (opts.auto && !opts.final)) {
      // Zwischenspeichern bei offener Routenkarte (Versuche, Sterne …; Status bleibt bis zum Schließen): nur lokal
      // nachziehen. Alles neu laden + neu aufbauen blockierte am Handy jedes Mal einen Moment – wer gerade „+“ bei den
      // Versuchen tippte, merkte die Verzögerung. Nachgeladen wird einmal beim Schließen (closeMriModal).
      route.interaction = { ...route.interaction, status, rating, feel, comment, attempts: progress.attempts ?? null, projectAt: progress.projectAt || null, toppedAt: progress.toppedAt || null, repeatedAt };
      if (unhide) route.interaction.hiddenInStats = false;
      applyRouteExtras();
      if (sofort) { const g = getMapGymName(); if (g) renderMapPins(g); }
      if (opts.quick || sofort) quickReloadLater();
      else if (document.getElementById('map-interaction-modal')?.classList.contains('hidden')) refreshInBackground();   // inzwischen geschlossen
      else mriNachladen = true;
    } else {
      await challengesOnRouteSaved();
      await fetchAllUserDataFromSupabase();
    }
  } else {
    if (route) {
      await logRouteActivity(route, actBefore, { status, attempts: progress.attempts, projectAt: progress.projectAt, toppedAt: progress.toppedAt, repeatedAt, repeats, backfill, toppedUnknown, herkunft: f.herkunft });
      route.interaction = { ...route.interaction, status, rating, feel, comment, attempts: progress.attempts ?? null, projectAt: progress.projectAt || null, toppedAt: progress.toppedAt || null, repeatedAt };
      if (unhide) route.interaction.hiddenInStats = false;
      applyRouteExtras();
      saveStorage('boulder_map_routes', mapRoutes);
      renderMapView();
      renderHome();
      renderStatsAll();
    }
  }

  if (route && status !== prevStatus && status !== 'open') await endGymPauseOnActivity(route.gymName);
  if (!opts.auto && !opts.keepOpen) closeModal('map-interaction-modal');   // keepOpen: z. B. „Für Challenge abhaken“
  // Ziele: ein neuer Top kann Next Level, Any Percent oder Flash erfüllen, eine Wiederholung „Doppelt hält besser“
  const goalRelevant = (status !== prevStatus && goalIsTop(status)) || (repeatedAt || null) !== prevRepeat;
  const reachedGoals = (route && goalRelevant) ? await goalsCheckReached() : [];
  celebrateActivity(celebrate, reachedGoals);
  if (sofort && currentAuthUser) trophyCheck();   // Trophäen folgen dem Ziel, ohne auf das Neuladen zu warten
  return true;
}

// ---- Wiederholungen (nur bei Durchstieg/Flash, 23.12.2026: mehrere Begehungen) ----
// Jede Wiederholung ist eine eigene Zeile kind 'repeat' in route_activities (mit Zeitpunkt und Session – Grundlage für
// die spätere Heatmap). map_route_interactions.repeated_at = Zeitpunkt der LETZTEN Wiederholung (Challenges zählen
// so auch eine zweite Wiederholung im Zeitraum; „Doppelt hält besser“ prüft nur, ob es eine gibt).
// Alt-Daten: repeated_at ohne Zeile zählt als eine Wiederholung.
export function routeRepeatActs(routeId) {
  const id = String(routeId);
  return routeActivities.filter(a => a.routeId === id && a.kind === 'repeat').sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
}
export function routeRepeatCount(route) {
  if (!route) return 0;
  return Math.max(routeRepeatActs(route.id).length, route.interaction?.repeatedAt ? 1 : 0);
}
// repeated_at für n gewünschte Wiederholungen: mehr → jetzt, gleich → bisher, weniger → die dann letzte
export function routeRepeatAt(route, status, n) {
  const prev = route?.interaction?.repeatedAt || null;
  if (!goalIsTop(status)) return null;
  if (n === undefined) return prev;
  if (!(n > 0)) return null;
  const cur = routeRepeatCount(route), acts = routeRepeatActs(route?.id);
  if (n > cur) return new Date().toISOString();
  if (n === cur) return prev || acts[acts.length - 1]?.at || new Date().toISOString();
  return acts[n - 1]?.at || prev;
}
// Knopf „🔁 Wiederholt“ (p = 'mri' Routenkarte, 'mr' Setz-Dialog): Tippen = +1, „−“ nimmt die letzte zurück
export const repeatGet = p => Math.max(0, parseInt(document.getElementById(`${p}-repeats`)?.value, 10) || 0);
export function repeatSet(p, n, bump = false) {
  n = Math.max(0, n | 0);
  const input = document.getElementById(`${p}-repeats`); if (!input) return;
  input.value = String(n);
  document.getElementById(`${p}-repeat-btn`)?.classList.toggle('on', n > 0);
  const c = document.getElementById(`${p}-repeat-count`);
  if (c) { c.textContent = n > 0 ? String(n) : ''; c.classList.remove('bump'); if (bump && n > 0) { void c.offsetWidth; c.classList.add('bump'); } }
  document.getElementById(`${p}-repeat-minus`)?.classList.toggle('hidden', n === 0);
  if (p === 'mri') mriVerlaufSync();
}
export function repeatAdd(p) {
  repeatSet(p, repeatGet(p) + 1, true);
  vibrateShort();
  if (p === 'mri') mriAutoSave();
}
export function repeatRemove(p) {
  repeatSet(p, repeatGet(p) - 1);
  if (p === 'mri') mriAutoSave();
}
// Lokal mitschreiben: Gastmodus und Datenbank ohne Spalte repeated_at (false = nicht wiederholt)
export function rememberRouteRepeat(routeId, repeatedAt) {
  const id = String(routeId);
  routeExtras[id] = { ...(routeExtras[id] || {}), repeatedAt: repeatedAt || false };
  saveRouteExtras();
}
// Upsert in map_route_interactions; fehlt die Spalte repeated_at (supabase_route_repeats.sql), ohne sie speichern
export async function upsertRouteInteraction(row) {
  const up = r => supabaseClient.from('map_route_interactions').upsert(r, { onConflict: 'route_id, user_id' });
  let { error } = await up(row);
  if (error && 'feel' in row && /feel/i.test(error.message || '')) {   // supabase_social_tab.sql noch nicht ausgeführt
    const { feel: _f, ...rest } = row;
    row = rest;
    ({ error } = await up(row));
  }
  if (error && 'repeated_at' in row && /repeated_at/i.test(error.message || '')) {
    const { repeated_at: _r, ...rest } = row;
    ({ error } = await up(rest));
  }
  return error;
}

// Routen mit archived_at (bzw. lokalem Archiv-Flag) wandern aus der Karte ins Statistik-Archiv
export function splitArchivedRoutes(all) {
  all.forEach(r => {
    const x = routeExtras[String(r.id)];
    if (x && x.archivedAt && !r.archivedAt) { r.archivedAt = x.archivedAt; r.keepInStats = x.keepInStats !== false; }
  });
  assignMapRoutes(all.filter(r => !r.archivedAt));
  assignArchivedRoutes(all.filter(r => r.archivedAt && r.keepInStats));
}

export function archiveRouteLocally(route, archivedAt) {
  route.archivedAt = archivedAt;
  route.keepInStats = true;
  routeExtras[String(route.id)] = { ...(routeExtras[String(route.id)] || {}), archivedAt, keepInStats: true };
  saveRouteExtras();
  assignMapRoutes(mapRoutes.filter(r => r !== route));
  assignArchivedRoutes(archivedRoutes.filter(r => String(r.id) !== String(route.id)).concat(route));
  if (currentAuthUser) return;   // sonst landeten Routen des Kontos im Gastmodus dieses Browsers
  saveStorage('boulder_archived_routes', archivedRoutes);
  saveStorage('boulder_map_routes', mapRoutes);
}

// Öffnet die Auswahl: in Statistik behalten oder komplett löschen (eine oder mehrere Routen)
export function openRouteDeleteDialog(ids, subText) {
  assignPendingDeleteRouteIds(ids.map(String));
  const n = pendingDeleteRouteIds.length;
  const set = (id, txt) => { const el = document.getElementById(id); if (el) el.innerText = txt; };
  set('drm-title', n === 1 ? '🗑️ Route entfernen' : `🗑️ ${n} Routen entfernen`);
  set('drm-sub', subText || '');
  set('drm-question', n === 1 ? 'Soll die Route nach dem Entfernen noch in deiner Statistik mitzählen?' : 'Sollen die Routen nach dem Entfernen noch in deiner Statistik mitzählen?');
  set('drm-drop-desc', n === 1 ? 'Route und ihre Daten werden endgültig entfernt und zählen nicht mehr in der Statistik.' : 'Routen und ihre Daten werden endgültig entfernt und zählen nicht mehr in der Statistik.');
  const keepRadio = document.querySelector('input[name="drm-keep"][value="keep"]');
  if (keepRadio) keepRadio.checked = true;
  openModal('delete-route-modal');
}

// Einzelne Route (aus dem Routen-Dialog, nur im Baumodus erreichbar)
export function deleteMapRoute() {
  const route = mapRoutes.find(r => String(r.id) === String(activeInteractionRouteId));
  if (!route) return;
  openRouteDeleteDialog([route.id], `${routeLabel(route)} · ${route.gymName}`);
}

// Alle markierten Routen (FAB im Baumodus)
export function deleteSelectedRoutes() {
  const routes = [...mapSelectedRoutes].map(id => mapRoutes.find(r => String(r.id) === id)).filter(Boolean);
  if (!routes.length) return;
  openRouteDeleteDialog(routes.map(r => r.id), routes.length === 1 ? `${routeLabel(routes[0])} · ${routes[0].gymName}` : `${routes.length} Routen ausgewählt`);
}

export async function confirmDeleteMapRoute() {
  const idStrs = pendingDeleteRouteIds.slice();
  const routes = idStrs.map(id => mapRoutes.find(r => String(r.id) === id)).filter(Boolean);
  const keep = (document.querySelector('input[name="drm-keep"]:checked')?.value || 'keep') === 'keep';
  const finish = () => {
    assignPendingDeleteRouteIds([]);
    mapSelectedRoutes.clear();
    closeModal('delete-route-modal');
    clearTimeout(mriSaveTimer); mriSaveTimer = null; mriDirty = false;
    closeModal('map-interaction-modal');
    updateMapSelectionUI();
    renderMapView();
    renderHome();
    renderStatsAll();
  };
  if (!routes.length) { finish(); return; }
  const idList = routes.map(r => r.id);

  // Angemeldet: sofort von der Karte nehmen, Datenbank im Hintergrund
  const extrasVorher = idStrs.map(id => [id, routeExtras[id] ? { ...routeExtras[id] } : null]);
  const opt = { zurueck: () => routeExtrasZurueck(extrasVorher), fehler: routes.length === 1 ? 'Die Route konnte nicht entfernt werden.' : 'Die Routen konnten nicht entfernt werden.' };
  if (keep) {
    const archivedAt = new Date().toISOString();
    routes.forEach(r => archiveRouteLocally(r, archivedAt));
    if (currentAuthUser) imHintergrund('routen', async () => {
      const { error } = await supabaseClient.from('gym_map_routes').update({ archived_at: archivedAt, keep_in_stats: true }).in('id', idList);
      if (error && /column|schema cache/i.test(error.message || '')) {
        alert('In der Datenbank fehlen noch die Spalten archived_at / keep_in_stats. Bitte zuerst das mitgelieferte SQL-Skript ausführen. Bis dahin wird die Route nur auf diesem Gerät archiviert.');
        return;
      }
      if (error) throw error;
      refreshInBackground();
    }, opt);
  } else if (currentAuthUser) {
    const weg = new Set(idStrs);
    assignMapRoutes(mapRoutes.filter(r => !weg.has(String(r.id))));
    idStrs.forEach(id => { delete routeExtras[id]; });
    saveRouteExtras();
    imHintergrund('routen', async () => {
      const { error } = await supabaseClient.from('gym_map_routes').delete().in('id', idList);
      if (error) throw error;
      refreshInBackground();
    }, opt);
  } else {
    const idSet = new Set(idStrs);
    assignMapRoutes(mapRoutes.filter(r => !idSet.has(String(r.id))));
    assignArchivedRoutes(archivedRoutes.filter(r => !idSet.has(String(r.id))));
    idStrs.forEach(id => { delete routeExtras[id]; });
    saveRouteExtras();
    saveStorage('boulder_map_routes', mapRoutes);
    saveStorage('boulder_archived_routes', archivedRoutes);
  }
  finish();
}

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
export function routeContextMenu(e) { if (inRouteBuildMode()) e.preventDefault(); }

// ---------- Setzer: Zustand, den andere Module neu setzen (importierte Variablen sind dort schreibgeschützt) ----------
export function assignMapRouteListOpen(v) { mapRouteListOpen = v; }
export function assignMapRouteListSignature(v) { mapRouteListSignature = v; }
