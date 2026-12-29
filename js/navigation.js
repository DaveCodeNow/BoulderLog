/* Boulderlytics – Ansichten & Reiter, Hallenkarte: Modul, Filter, FABs, Ebenen-Wechsel.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './sync.js'; // Ladereihenfolge: dieses Modul läuft direkt nach sync.js
import { DEMO_AKTIV } from './demo.js';
import { supabaseClient } from './supabase-start.js';
import { CH, GOAL_TYPES, HOLD_COLOR_MAP, MAP_START_KEY, activeLevelPlan, activeMapLevel, assignBuilderDraft,
  assignBuilderLayout, assignBuilderLevelId, assignBuilderSel, assignBuilderSelVertex, assignMapChallengeFilter,
  assignMapEditMode, assignMapFilters, assignMapHighlightRouteId, assignPendingMapGym, builderActive, builderDraft,
  builderLayout, currentAuthUser, goalIsDone, goalIsTop, goalNotStarted, goals, gradName, gradStufe, gymHasLevels,
  gymHoldColors, gymLevels, gymOptionsHtml, homeGym, loadStorage, mapActiveLevels, mapChallengeFilter, mapEditMode,
  mapFilters, mapGymManual, mapHeatView, mapLayouts, mapLevelName, mapRoutes, mapSelectedRoutes, mapSessionView,
  mapStartGym, pendingMapGym, refreshColorPickers, rememberMapGym, routeHatGrad, routeIsClimb, routeLevel,
  saveStorage, savedMapGym, scales, setMapStartGym } from './kern.js';
import { fitMapView, getMapGymName, mapEl, mapPrefs, renderMapView, renderMapViewBeimWechsel, resetMapZoom,
  saveMapPrefs } from './karte-ansicht.js';
import { kcModusPruefen } from './karte-canvas.js';
import { builderFinishDraft, builderLevelLayout, openMapBuilder, parseLevelNumber, renderBuilderUI, renderMapPins,
  routePassesMapFilters } from './karte-bau.js';
import { zsUebernehmen } from './zauberstab.js';
import { updateBuilderPanelUI } from './baumenue.js';
import { assignMapRouteListOpen, assignMapRouteListSignature, escapeHtmlText, inRouteBuildMode, renderMapRouteList,
  updateMapSelectionUI } from './routen.js';
import { AD, renderActivityData, renderPrivacySettingsUI } from './konto.js';
import { closeModal, openModal, showAppToast } from './anmeldung.js';
import { renderSocial } from './freunde.js';
import { bTutRender, expTipRender, ptTipRender, renderHome, seenFlag, setSeenFlag,
  updateMapOnboarding } from './startseite.js';
import { canCreatePartnerRoute, canEditPartnerGym, canSetSectorStatus, partnerProfileFor,
  renderPartnerRoleUi } from './partnerhallen.js';
import { routeHiddenBySectorStatus } from './hallenplan.js';
import { gymGradeLevels, routeGradeValue } from './hallenstatistik.js';
import { ACTIVE_SESSION_KEY, SESSION_MAX_MS, endMapBackfill, endMapSessionView, fitMapSessionRoutes, mapBackfill,
  renderMapSessionBox, renderMapSessionFilter, updateMapSessionViewUI } from './projekte-sessions.js';
import { routeCountsInStats } from './statistik-basis.js';
import { renderStatsBeimWechsel } from './statistik.js';
import { chCountFlash, chCountFlashState, chCountGradeText, chGradeMatch, chProgressText, chRouteDoneAt, chState,
  chStreakIn, chStreakState } from './challenges.js';
import { closeLogbook, goalRepeatGrades, goalStreakRoutes, goalStreakState, goalTitle } from './ziele.js';
import { SOC, socCloseDrawer, socEndView, socFitView, socRenderViewUi } from './social.js';
import { RL, rlFilterItems } from './listen.js';
import { endMapHeatView, renderMapHeatFilter } from './heatmap.js';
import { renderRobo, roboNeuePose } from './robo.js';
import { smEnde } from './statmodus.js';
// ---------- Ende Importe ----------

// --- VIEW SWITCHING (4 Haupt-Tabs der Bottom-Navigation + Unter-Reiter) ---
export const ALL_VIEWS = ['home', 'map', 'stats-overview', 'settings', 'privacy', 'design', 'guide'];

// Welche Views gehören zu welchem Tab?
export const TAB_GROUPS = {
  home:     { views: ['home'] },                                             // Profil, Social, letzte Aktivität, aktive Projekte
  map:      { views: ['map'] },                                              // Hallenkarte
  stats:    { views: ['stats-overview'] },                                   // Statistik: eine Seite mit drei Sektionen
  settings: { views: ['settings', 'privacy', 'design', 'guide'], sub: true } // Hallenprofil, Privatsphäre, Design, Anleitung
};
export const lastSubView = { stats: 'stats-overview', settings: 'settings' };
export const VIEW_ALIASES = { projects: 'stats-overview', completed: 'stats-overview', sessions: 'stats-overview' };
export let currentTab = 'home';
// Zuletzt geöffnete Ansicht: beim Neuladen der Seite dorthin zurückkehren statt auf die Startseite
export const LAST_VIEW_KEY = 'boulder_last_view';
export function initialView() {
  let saved = null;
  try { saved = sessionStorage.getItem(LAST_VIEW_KEY); } catch (e) { /* Speicher nicht verfügbar */ }
  // Laufende Session: neu geöffnet → Hallenkarte in deren Halle; neu geladen → bleibt, wo man war.
  // Direkt aus dem Speicher: Angemeldete sind hier noch nicht erkannt, loadActiveSession() gäbe noch nichts zurück.
  const a = loadStorage(ACTIVE_SESSION_KEY, null);
  const laeuft = !!(a && a.startedAt && a.gym && !a.endedAt && a.profil !== false && Date.now() - a.startedAt < SESSION_MAX_MS);
  if (ALL_VIEWS.includes(saved)) {
    try { if (laeuft && sessionStorage.getItem(MAP_START_KEY) === a.gym) setMapStartGym(a.gym); } catch (e) { /* Speicher nicht verfügbar */ }
    return saved;
  }
  if (!laeuft) return 'home';
  setMapStartGym(a.gym);
  return 'map';
}
export const PARTNER_UI_ROLES = ['user', 'hall_admin', 'routesetter', 'counter_staff'];
export let partnerUiRole = loadStorage('boulder_partner_ui_preview', 'user');
if (!PARTNER_UI_ROLES.includes(partnerUiRole)) partnerUiRole = 'user';

export const NAV_ACTIVE = ['text-emerald-400'];
export const NAV_INACTIVE = ['text-slate-300'];
export const SUB_ACTIVE = ['seg-an'];
export const SUB_INACTIVE = ['text-slate-400', 'hover:text-slate-200'];

export function switchView(viewName) {
  // Abwärtskompatibilität: alte View-Namen (z.B. 'timer') öffnen den passenden Tab + Unter-Reiter
  let tab = viewName;
  if (VIEW_ALIASES[tab]) tab = viewName = VIEW_ALIASES[tab];
  if (!TAB_GROUPS[tab]) {
    tab = Object.keys(TAB_GROUPS).find(t => TAB_GROUPS[t].views.includes(viewName)) || 'home';
    if (TAB_GROUPS[tab].sub) lastSubView[tab] = viewName;
  }
  if (tab === 'home' && currentTab !== 'home') roboNeuePose();
  currentTab = tab;
  const group = TAB_GROUPS[tab];

  // Sichtbare Views bestimmen
  const visibleViews = group.sub ? [lastSubView[tab]] : group.views;
  // Für das Neuladen merken (nur in diesem Browser-Tab; ein neuer Tab startet auf der Startseite, bei laufender Session auf der Karte)
  try { sessionStorage.setItem(LAST_VIEW_KEY, visibleViews[0]); } catch (e) { /* Speicher nicht verfügbar */ }

  ALL_VIEWS.forEach(v => {
    const el = document.getElementById(`view-${v}`);
    if (el) el.classList.toggle('hidden', !visibleViews.includes(v));
  });

  // Bottom-Navigation hervorheben
  Object.keys(TAB_GROUPS).forEach(t => {
    const btn = document.getElementById(`nav-${t}`);
    if (!btn) return;
    btn.classList.remove(...NAV_ACTIVE, ...NAV_INACTIVE);
    btn.classList.add(...(t === tab ? NAV_ACTIVE : NAV_INACTIVE));
  });

  // Unter-Navigationen ein-/ausblenden und Aktivzustand setzen
  ['settings'].forEach(t => {
    const bar = document.getElementById(`subnav-${t}`);
    if (!bar) return;
    const show = (t === tab);
    bar.classList.toggle('hidden', !show);
    bar.classList.toggle('flex', show);
    TAB_GROUPS[t].views.forEach(v => {
      const b = document.getElementById(`sub-${v}`);
      if (!b) return;
      const active = show && v === lastSubView[t];
      b.classList.remove(...SUB_ACTIVE, ...SUB_INACTIVE);
      b.classList.add(...(active ? SUB_ACTIVE : SUB_INACTIVE));
    });
  });

  // Floating Action Buttons der Hallenkarte nur auf der Karte zeigen
  const fabGroup = document.getElementById('map-fab-group');
  if (fabGroup) {
    const showFab = tab === 'map' && !builderActive;
    fabGroup.classList.toggle('hidden', !showFab);
    fabGroup.classList.toggle('flex', showFab);
  }
  setMapTopFabsVisible(tab === 'map' && !builderActive);
  updateBuilderPanelUI(tab);
  updateMapSessionViewUI(tab);
  socRenderViewUi(tab);
  if (!visibleViews.includes('home')) renderPartnerRoleUi();   // Startseite: macht renderHome unten ohnehin
  updateMapSelectionUI();
  if (tab !== 'map') { smEnde(true); closeMapPopovers(); if (SOC.drawerOpen) socCloseDrawer(); }

  // View-spezifisches Rendering
  if (visibleViews.includes('map')) renderMapViewBeimWechsel();
  if (visibleViews.includes('home')) { renderSocial(); renderHome(); }
  if (tab === 'stats') renderStatsBeimWechsel();
  if (visibleViews.includes('privacy')) { renderActivityData(); renderPrivacySettingsUI(); }
  if (visibleViews.includes('guide')) { renderGuideMapHelpRow(); renderRobo(); }
  else if (AD.edit) { AD.edit = false; AD.confirm = null; }   // Bearbeitungsmodus beim Verlassen der Seite beenden

  closeLogbook();
  window.scrollTo({ top: 0 });
}

// Wechsel zwischen den Unter-Reitern innerhalb von Statistik bzw. Einstellungen
export function switchSubView(viewName) {
  const tab = Object.keys(TAB_GROUPS).find(t => TAB_GROUPS[t].sub && TAB_GROUPS[t].views.includes(viewName));
  if (!tab) return;
  lastSubView[tab] = viewName;
  switchView(tab);
}

// --- HALLENKARTE MODUL, FILTER & ZOOM LOGIK ---
export function initMapGymDropdown() {
  const select = document.getElementById('map-gym-select');
  if (!select) return;
  const gymKeys = Object.keys(scales);
  // Aktuelle Auswahl merken: sie darf sich nur durch bewusstes Umstellen ändern
  const current = select.value;
  if (!gymKeys.length) {
    select.innerHTML = '<option value="">Kein Hallenprofil</option>';
    select.value = '';
    assignPendingMapGym(null);
    return;
  }
  select.innerHTML = gymOptionsHtml(gymKeys);
  // Im Baumodus gehört die Hallenkarte in Arbeit zu genau dieser Halle – Auswahl nicht umstellen
  if (builderActive && current && scales[current]) { select.value = current; return; }
  let target = null;
  if (pendingMapGym && scales[pendingMapGym]) { target = pendingMapGym; rememberMapGym(target); }   // gezielter Sprung zu einer Halle
  else if (mapStartGym && scales[mapStartGym]) target = mapStartGym;   // App bei laufender Session geöffnet
  else if (mapGymManual && savedMapGym && scales[savedMapGym]) target = savedMapGym;   // selbst gewählte Halle (auch nach Neuladen)
  else if (!mapGymManual && homeGym && scales[homeGym]) target = homeGym;   // Stammhalle, bis bewusst umgestellt wird
  else if (current && scales[current]) target = current;            // bewusst gewählte Halle bleibt bestehen
  else if (homeGym && scales[homeGym]) target = homeGym;
  else target = gymKeys[0];
  select.value = target;
  assignPendingMapGym(null);
}

// Schwierigkeitsbereich als Doppel-Slider: zwei Pole auf der Skala der gewählten Halle
export let fltSlider = { levels: [], lo: 0, hi: 0 };
export let fltDrag = null;

export function populateFilterLevelDropdowns() {
  const selectGym = document.getElementById('map-gym-select');
  if (!selectGym || !document.getElementById('flt-level-track')) return;
  const gym = selectGym.value || Object.keys(scales)[0];
  const scale = scales[gym];
  const levels = scale && scale.mapping ? Object.keys(scale.mapping) : [];
  const n = levels.length;
  let lo = mapFilters.minLevel ? levels.indexOf(mapFilters.minLevel) : 0;
  let hi = mapFilters.maxLevel ? levels.indexOf(mapFilters.maxLevel) : n - 1;
  if (lo < 0) lo = 0;
  if (hi < 0) hi = n - 1;
  if (lo > hi) [lo, hi] = [hi, lo];
  const lock = mapLevelLock(gym);   // festgesetzter Bereich: Pole bleiben darin
  if (lock) { lo = Math.min(Math.max(lo, lock.lo), lock.hi); hi = Math.max(Math.min(hi, lock.hi), lock.lo); }
  fltSlider = { levels, lo, hi: Math.max(hi, 0), lockLo: lock ? lock.lo : 0, lockHi: lock ? lock.hi : Math.max(n - 1, 0), locked: !!lock };
  const ticks = document.getElementById('flt-level-ticks');
  const pct = i => n > 1 ? i / (n - 1) * 100 : 0;
  ticks.innerHTML = n > 1 && n <= 30 ? levels.map((_, i) => `<span class="absolute top-1/2 w-1 h-1 rounded-full bg-slate-500" style="left:${pct(i)}%;transform:translate(-50%,-50%)"></span>`).join('') : '';
  renderLevelSlider();
}

export function renderLevelSlider() {
  const { levels, lo, hi } = fltSlider;
  const n = levels.length;
  const locked = !!fltSlider.locked, lockLo = locked ? fltSlider.lockLo : 0, lockHi = locked ? fltSlider.lockHi : n - 1;
  const pct = i => n > 1 ? i / (n - 1) * 100 : 0;
  const tLo = document.getElementById('flt-thumb-lo'), tHi = document.getElementById('flt-thumb-hi'), range = document.getElementById('flt-level-range');
  if (!tLo || !tHi || !range) return;
  tLo.style.left = pct(lo) + '%';
  tHi.style.left = pct(hi) + '%';
  range.style.left = pct(lo) + '%';
  range.style.width = (pct(hi) - pct(lo)) + '%';
  const full = n === 0 || (lo === lockLo && hi === lockHi);
  document.getElementById('flt-level-label').innerText = n === 0 ? 'Keine Level' : full && !locked ? 'Alle Levels' : (lo === hi ? levels[lo] : `${levels[lo]} – ${levels[hi]}`);
  document.getElementById('flt-level-first').innerText = n ? levels[0] : '';
  document.getElementById('flt-level-last').innerText = n > 1 ? levels[n - 1] : '';
  // innerhalb des festgesetzten Bereichs gilt dessen Grenze als „keine Grenze“ (Filter bleibt inaktiv, Routen außerhalb sind grau)
  document.getElementById('flt-min-level').value = n && lo > lockLo ? levels[lo] : '';
  document.getElementById('flt-max-level').value = n && hi < lockHi ? levels[hi] : '';
  // gesperrte Teile der Leiste + Schloss-Knopf
  const zl = document.getElementById('flt-level-lock-l'), zr = document.getElementById('flt-level-lock-r');
  if (zl && zr) {
    zl.classList.toggle('hidden', !locked || lockLo === 0); zr.classList.toggle('hidden', !locked || lockHi === n - 1);
    zl.style.left = '0'; zl.style.width = pct(lockLo) + '%';
    zr.style.left = pct(lockHi) + '%'; zr.style.width = (100 - pct(lockHi)) + '%';
  }
  const btn = document.getElementById('flt-level-lock');
  if (btn) {
    btn.classList.toggle('text-emerald-400', locked); btn.classList.toggle('border-emerald-500', locked);
    btn.querySelector('.ico-cur').textContent = locked ? '🔒' : '🔓';
    document.getElementById('flt-level-lock-lbl').textContent = locked ? 'Festgesetzt' : 'Festsetzen';
    btn.title = locked ? 'Festsetzung aufheben' : 'Bereich festsetzen';
  }
}
// ---------- Gradbereich festsetzen (Nutzer*in 23.12.2026) ----------
// Je Halle im Konto (mapPrefs.levelLocks[db_id] = { min, max } als Levelnamen). Routen außerhalb sind auf der Karte grau
// (antippbar) und fehlen in der Routenliste; die Pole im Filter halten an der Grenze; „Filter zurücksetzen“ springt auf
// den festgesetzten Bereich. Gilt nur für die Hallenkarte (nicht Statistik, Heatmap, Challenges) und nicht beim Setzen.
export function mapLevelLock(gymName) {
  const gymId = scales[gymName]?.db_id;
  const L = gymId != null ? mapPrefs.levelLocks?.[String(gymId)] : null;
  if (!L) return null;
  const levels = Object.keys(scales[gymName]?.mapping || {}), n = levels.length;
  let lo = L.min ? levels.indexOf(L.min) : 0, hi = L.max ? levels.indexOf(L.max) : n - 1;
  if (n < 2 || lo < 0 || hi < 0) return null;
  if (lo > hi) [lo, hi] = [hi, lo];
  if (lo === 0 && hi === n - 1) return null;
  return { lo, hi, min: lo > 0 ? parseLevelNumber(levels[lo]) : null, max: hi < n - 1 ? parseLevelNumber(levels[hi]) : null };
}
export function routeOutsideLevelLock(route, gymName) {
  if (routeIsClimb(route) || builderActive || inRouteBuildMode()) return false;
  const k = mapLevelLock(gymName || route.gymName);
  const g = parseLevelNumber(route.grade);
  if (!k || !g) return false;   // Routen ohne Grad bleiben normal
  return (k.min != null && g < k.min) || (k.max != null && g > k.max);
}
export async function toggleLevelLock() {
  const gym = getMapGymName(), gymId = scales[gym]?.db_id;
  if (gymId == null) return;
  const locks = { ...(mapPrefs.levelLocks || {}) };
  if (mapLevelLock(gym)) delete locks[String(gymId)];
  else {
    const { levels, lo, hi } = fltSlider, n = levels.length;
    if (n < 2 || (lo === 0 && hi === n - 1)) { showAppToast('Zieh zuerst die Pole auf den Bereich, den du festsetzen willst.', 'info'); return; }
    locks[String(gymId)] = { min: lo > 0 ? levels[lo] : '', max: hi < n - 1 ? levels[hi] : '' };
  }
  await saveMapPrefs({ ...mapPrefs, levelLocks: locks });
  populateFilterLevelDropdowns();
  applyMapFilters();
}

export function levelIdxFromEvent(e) {
  const n = fltSlider.levels.length;
  const r = document.getElementById('flt-level-track').getBoundingClientRect();
  if (n < 2 || !r.width) return 0;
  return Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (n - 1));
}

export function levelSliderSet(idx) {
  if (fltSlider.locked) idx = Math.min(Math.max(idx, fltSlider.lockLo), fltSlider.lockHi);   // Sperre: nicht weiter ziehen
  let { lo, hi } = fltSlider;
  const before = lo + ':' + hi;
  if (fltDrag === 'lo') { if (idx > hi) { lo = hi; hi = idx; fltDrag = 'hi'; } else lo = idx; }
  else { if (idx < lo) { hi = lo; lo = idx; fltDrag = 'lo'; } else hi = idx; }
  if (lo + ':' + hi === before) return;
  fltSlider.lo = lo; fltSlider.hi = hi;
  renderLevelSlider();
  applyMapFilters();
}

export function levelSliderDown(e) {
  if (fltSlider.levels.length < 2) return;
  e.preventDefault();
  e.currentTarget.setPointerCapture(e.pointerId);
  const idx = levelIdxFromEvent(e);
  const dl = Math.abs(idx - fltSlider.lo), dh = Math.abs(idx - fltSlider.hi);
  fltDrag = dl < dh ? 'lo' : dh < dl ? 'hi' : (idx <= fltSlider.lo ? 'lo' : 'hi');
  levelSliderSet(idx);
}
export function levelSliderMove(e) { if (fltDrag) levelSliderSet(levelIdxFromEvent(e)); }
export function levelSliderUp() { fltDrag = null; }

export function toggleMapFilterDrawer() {
  const drawer = document.getElementById('map-filter-drawer');
  const backdrop = document.getElementById('map-filter-drawer-backdrop');

  if (!drawer || !backdrop) return;

  const isClosed = drawer.classList.contains('translate-x-full');
  if (isClosed) {
    drawer.classList.remove('translate-x-full');
    backdrop.classList.remove('hidden');
    refreshColorPickers();   // eigene Farben der gewählten Halle
    loadMapChallengeFilter(true);  // Beitritte können sich seit dem letzten Öffnen geändert haben
    renderMapGoalFilter();          // Ziele samt Routenzahl aktuell halten
    renderMapSessionFilter();
    renderMapHeatFilter();
    fltTrefferZeigen();
  } else {
    drawer.classList.add('translate-x-full');
    backdrop.classList.add('hidden');
  }
}

export function applyMapFilters() {
  const minLevel = document.getElementById('flt-min-level').value;
  const maxLevel = document.getElementById('flt-max-level').value;
  const holdColor = document.getElementById('flt-hold-color').value;
  const minRating = parseInt(document.getElementById('flt-min-rating').value) || 0;

  const selectedStatus = Array.from(document.querySelectorAll('.flt-status-check:checked')).map(el => el.value);
  const selectedStyles = Array.from(document.querySelectorAll('.flt-style-check:checked')).map(el => el.value);
  const selectedHolds = Array.from(document.querySelectorAll('.flt-hold-check:checked')).map(el => el.value);
  const selectedInclines = Array.from(document.querySelectorAll('.flt-incline-check:checked')).map(el => el.value);
  const selectedChallenges = Array.from(document.querySelectorAll('.flt-challenge-check:checked')).map(el => el.value);
  const selectedGoals = Array.from(document.querySelectorAll('.flt-goal-check:checked')).map(el => el.value);
  // Per Doppeltippen ausgeschlossene Merkmale
  const excluded = cls => Array.from(document.querySelectorAll(`.${cls}[data-ex="1"]`)).map(el => el.value);
  const repeatChip = document.querySelector('input.flt-repeat-check');
  const betaChip = document.querySelector('input.flt-beta-check');

  assignMapFilters({
    challenges: selectedChallenges,
    goals: selectedGoals,
    nurNeu: mapFilters.nurNeu || null,   // { gym, ids }: neue Routen von der Startseite (openMapNeue), gilt bis zum Zurücksetzen
    nurOffen: selectedChallenges.includes(mapFilters.nurOffen) ? mapFilters.nurOffen : '',   // Challenge, von der nur die offenen Routen gezeigt werden (openMapChallenge)
    minLevel: minLevel,
    maxLevel: maxLevel,
    status: selectedStatus,
    color: holdColor,
    styles: selectedStyles,
    holdTypes: selectedHolds,
    inclines: selectedInclines,
    excludeStyles: excluded('flt-style-check'),
    excludeHolds: excluded('flt-hold-check'),
    excludeInclines: excluded('flt-incline-check'),
    repeat: repeatChip ? (repeatChip.dataset.ex === '1' ? 'out' : repeatChip.checked ? 'in' : '') : '',
    beta: betaChip ? (betaChip.dataset.ex === '1' ? 'out' : betaChip.checked ? 'in' : '') : '',   // 'in' = nur mit Beta-Video, 'out' = nur ohne   // 'in' = nur wiederholte, 'out' = wiederholte ausblenden
    minRating: minRating
  });

  updateFilterResetFabUI();

  const selectedGym = document.getElementById('map-gym-select')?.value;
  if (selectedGym) {
    renderMapPins(selectedGym);
  }
}

// Filter-Chips für Stil, Grifftyp und Neigung: Tippen = nur diese zeigen, Doppeltippen = diese ausblenden.
// Der erste Tipp wirkt sofort; folgt schnell ein zweiter, wird daraus „ausblenden“ (bzw. ein Ausschluss wieder aufgehoben).
export const FLT_TRI_SEL = 'input.flt-style-check, input.flt-hold-check, input.flt-incline-check, input.flt-repeat-check, input.flt-beta-check';
export const FLT_DOUBLE_TAP_MS = 350;
export let fltLastTap = { input: null, t: 0, before: '' };
export const fltChipState = el => el.dataset.ex === '1' ? 'out' : el.checked ? 'in' : '';
export function setFltChipState(el, st) {
  el.checked = st === 'in';
  if (st === 'out') el.dataset.ex = '1'; else delete el.dataset.ex;
}
document.addEventListener('click', e => {
  const label = e.target.closest('label');
  const input = label && label.querySelector(':scope > ' + FLT_TRI_SEL.split(', ').join(', :scope > '));
  if (!input) return;
  e.preventDefault();   // Checkbox nicht selbst umschalten lassen
  const now = Date.now();
  if (fltLastTap.input === input && now - fltLastTap.t < FLT_DOUBLE_TAP_MS) {
    setFltChipState(input, fltLastTap.before === 'out' ? '' : 'out');
    fltLastTap = { input: null, t: 0, before: '' };
  } else {
    const before = fltChipState(input);
    setFltChipState(input, before ? '' : 'in');
    fltLastTap = { input, t: now, before };
  }
  applyMapFilters();
}, true);
// Tastatur (Leertaste) schaltet die Checkbox direkt: dann gilt sie als normale Auswahl
document.addEventListener('change', e => {
  if (e.target.matches && e.target.matches(FLT_TRI_SEL) && e.target.checked) delete e.target.dataset.ex;
}, true);

// Mindestbewertung: Stern n wählt „mindestens n Sterne“, erneutes Tippen auf denselben Stern hebt den Filter auf
export function setFltMinRating(n) {
  const input = document.getElementById('flt-min-rating');
  input.value = String((parseInt(input.value) || 0) === n ? 0 : n);
  syncFltRatingStars();
  applyMapFilters();
}
export function syncFltRatingStars() {
  const v = parseInt(document.getElementById('flt-min-rating')?.value) || 0;
  document.querySelectorAll('#flt-rating-stars .rt-star').forEach(b => {
    const on = Number(b.dataset.v) <= v;
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-checked', Number(b.dataset.v) === v ? 'true' : 'false');
  });
  const cap = document.getElementById('flt-rating-caption');
  if (cap) cap.innerText = !v ? 'Alle Bewertungen' : v === 5 ? 'Nur 5 Sterne' : v === 1 ? 'ab 1 Stern' : `ab ${v} Sternen`;
}

export function resetMapFilters() {
  endMapSessionView(true);
  endMapHeatView(true);
  assignMapFilters({
    minLevel: '',
    maxLevel: '',
    status: [],
    color: '',
    styles: [],
    holdTypes: [],
    inclines: [],
    excludeStyles: [],
    excludeHolds: [],
    excludeInclines: [],
    repeat: '',
    beta: '',
    minRating: 0,
    challenges: [],
    goals: []
  });

  document.getElementById('flt-min-level').value = '';
  document.getElementById('flt-max-level').value = '';
  populateFilterLevelDropdowns();
  document.getElementById('flt-hold-color').value = '';
  document.getElementById('flt-min-rating').value = '0';
  syncFltRatingStars();

  document.querySelectorAll('.flt-status-check').forEach(el => el.checked = false);
  document.querySelectorAll('.flt-style-check').forEach(el => el.checked = false);
  document.querySelectorAll('.flt-hold-check').forEach(el => el.checked = false);
  document.querySelectorAll('.flt-incline-check').forEach(el => el.checked = false);
  document.querySelectorAll('.flt-repeat-check, .flt-beta-check').forEach(el => el.checked = false);
  document.querySelectorAll('.flt-style-check, .flt-hold-check, .flt-incline-check, .flt-repeat-check, .flt-beta-check').forEach(el => delete el.dataset.ex);
  document.querySelectorAll('.flt-challenge-check').forEach(el => el.checked = false);
  document.querySelectorAll('.flt-goal-check').forEach(el => el.checked = false);

  updateFilterResetFabUI();

  const selectedGym = document.getElementById('map-gym-select')?.value;
  if (selectedGym) {
    renderMapPins(selectedGym);
  }
}

export function hasActiveMapFilters() {
  return !!(
    mapFilters.minLevel ||
    mapFilters.maxLevel ||
    mapFilters.color ||
    mapFilters.minRating > 0 ||
    (mapFilters.status && mapFilters.status.length > 0) ||
    (mapFilters.styles && mapFilters.styles.length > 0) ||
    (mapFilters.holdTypes && mapFilters.holdTypes.length > 0) ||
    (mapFilters.inclines && mapFilters.inclines.length > 0) ||
    mapFilters.excludeStyles?.length > 0 ||
    mapFilters.excludeHolds?.length > 0 ||
    mapFilters.excludeInclines?.length > 0 ||
    !!mapFilters.repeat ||
    mapFilters.nurNeu?.gym === getMapGymName() ||
    !!mapFilters.beta ||
    (mapFilters.goals && mapFilters.goals.length > 0) ||
    (mapFilters.challenges && mapFilters.challenges.length > 0)
  );
}

// ---------- Kartenfilter: beigetretene Challenges ----------
// Spezifisch = feste Routenliste (challenge_routes; dazu gehören auch Challenges, die mit Merkmalen wie Platte/Überhang
// angelegt wurden). Generisch = alle Routen im Level der Challenge – live aus der Hallenkarte.
export async function loadMapChallengeFilter(force = false) {
  const gymName = getMapGymName();
  const gymId = scales[gymName]?.db_id;
  const key = currentAuthUser && gymId ? `${currentAuthUser.id}|${gymId}` : null;
  if (!force && mapChallengeFilter.key === key) { renderMapChallengeFilter(); return; }
  if (key !== mapChallengeFilter.key && mapFilters.challenges?.length) {
    // Andere Halle oder anderes Konto: die Challenge-Auswahl gehört nicht mehr hierher
    mapFilters.challenges = [];
    updateFilterResetFabUI();
  }
  assignMapChallengeFilter({ key, loading: !!key, items: key === mapChallengeFilter.key ? mapChallengeFilter.items : [] });
  renderMapChallengeFilter();
  if (!key) return;
  const { data, error } = await supabaseClient.from('challenge_participants')
    .select('status, started_at, completed_at, progress, target, challenge:challenges(*)')
    .eq('user_id', currentAuthUser.id).eq('status', 'accepted');
  if (mapChallengeFilter.key !== key) return;  // inzwischen andere Halle
  const joined = error ? [] : (data || []).filter(x => x.challenge && String(x.challenge.gym_id) === String(gymId))
    .map(x => ({ x, state: chState(x.challenge, x) }))
    .filter(({ state }) => state.key !== 'ended');   // abgelaufene Challenges helfen beim Filtern nicht mehr
  const specificIds = joined.filter(({ x }) => x.challenge.type === 'specific').map(({ x }) => x.challenge.id);
  const routesByChallenge = {};
  if (specificIds.length) {
    const { data: cr } = await supabaseClient.from('challenge_routes').select('challenge_id, route_id').in('challenge_id', specificIds);
    (cr || []).forEach(r => { (routesByChallenge[r.challenge_id] = routesByChallenge[r.challenge_id] || new Set()).add(String(r.route_id)); });
  }
  if (mapChallengeFilter.key !== key) return;
  assignMapChallengeFilter({
    key, loading: false,
    items: joined.map(({ x, state }) => ({
      id: String(x.challenge.id), title: x.challenge.title, type: x.challenge.type, gradeFilter: x.challenge.grade_filter,
      routeIds: routesByChallenge[x.challenge.id] || new Set(), state, progress: x.progress, target: x.target, challenge: x.challenge
    })).sort((a, b) => a.title.localeCompare(b.title, 'de'))
  });
  // Auswahl von Challenges, die es hier nicht (mehr) gibt, verwerfen (Routenlisten 'list:…' prüft rlLoad)
  const valid = new Set(mapChallengeFilter.items.map(i => i.id));
  if ((mapFilters.challenges || []).some(id => !id.startsWith('list:') && !valid.has(id))) {
    mapFilters.challenges = mapFilters.challenges.filter(id => id.startsWith('list:') || valid.has(id));
    updateFilterResetFabUI();
  }
  renderMapChallengeFilter();
  if (mapFilters.challenges?.length) renderMapPins(gymName);
}

// ---------- Aus dem Logbuch in die Hallenkarte: Halle öffnen und Filter setzen (22.12.2026) ----------
// what = 'projects' (Status „Projekt“) oder 'goal' (Zielfilter mit goalId). Alle übrigen Filter werden zurückgesetzt.
export function openMapFiltered(gym, what, goalId = '') {
  if (!gym || !scales[gym]) return;
  const changed = getMapGymName() !== gym;
  assignPendingMapGym(gym);
  initMapGymDropdown();
  populateFilterLevelDropdowns();
  switchView('map');
  if (changed) onMapGymChange();
  resetMapFilters();
  if (what === 'projects') {
    const box = document.querySelector('.flt-status-check[value="project"]');
    if (box) box.checked = true;
  } else if (what === 'goal') {
    renderMapGoalFilter();
    const box = Array.from(document.querySelectorAll('.flt-goal-check')).find(el => el.value === String(goalId));
    if (box) box.checked = true;
  }
  applyMapFilters();
}

// Karte mit den noch offenen Routen einer laufenden Challenge (Startseite, „Steht an“)
export async function openMapChallenge(gym, id) {
  if (!gym || !scales[gym]) return;
  openMapFiltered(gym, '');
  await loadMapChallengeFilter(true);
  if (getMapGymName() !== gym || !mapChallengeFilter.items.some(i => i.id === String(id))) return;   // inzwischen andere Halle oder Challenge beendet
  // Filterzustand selbst setzen, die Häkchen richten sich danach (wie goalTodoShow)
  mapFilters.challenges = [String(id)];
  mapFilters.nurOffen = String(id);
  renderMapChallengeFilter();
  applyMapFilters();
}

// Karte mit den neuen Routen seit dem letzten Besuch (Startseite)
export function openMapNeue(gym, ids) {
  if (!gym || !scales[gym]) return;
  openMapFiltered(gym, '');
  mapFilters.nurNeu = { gym, ids };
  applyMapFilters();
}

// ---------- Kartenfilter: eigene Ziele ----------
// Aktive, schon gestartete Ziele dieser Halle; Regular zählt Sessions und hat deshalb keine Routen
export function mapGoalFilterItems(gym) {
  return (goals || []).filter(g => g.gym === gym && g.type !== 'regular' && !goalIsDone(g) && !goalNotStarted(g));
}
// Routen, mit denen man dem Ziel näherkommt (nur Boulder, die in der eigenen Statistik zählen)
export function routeMatchesMapGoal(route, g) {
  if (routeIsClimb(route) || route.gymName !== g.gym || !routeCountsInStats(route)) return false;
  const st = route.interaction?.status || 'open';
  if (g.type === 'next_level') {                       // noch nicht getoppt, ab dem Zielgrad
    const ti = gymGradeLevels(g.gym).indexOf(g.grade) + 1;
    return ti > 0 && (routeGradeValue(g.gym, route) || 0) >= ti && !goalIsTop(st);
  }
  if (g.type === 'any_percent') return routeHatGrad(route, g.grade) && !goalIsTop(st);   // noch nicht getoppt
  if (g.type === 'flash') return routeHatGrad(route, g.grade) && st === 'open';          // noch unversucht = flashbar
  if (g.type === 'streak') return routeHatGrad(route, g.grade) && !route.archivedAt && goalStreakRoutes(g).some(r => String(r.id) === String(route.id)) && goalStreakState(g, route) === 'open';
  if (g.type === 'repeat') return goalRepeatGrades(g).includes(gradStufe(route.gymName, route.grade)) && goalIsTop(st) && !route.interaction?.repeatedAt;
  return false;
}
export const MAP_GOAL_RULE = { streak: 'neu geschraubt, noch offen', next_level: 'noch nicht getoppt', any_percent: 'noch nicht getoppt', flash: 'noch unversucht', repeat: 'getoppt, noch nicht wiederholt' };
// Auswahl, die in dieser Halle nicht (mehr) gilt, verwerfen
export function pruneMapGoalFilter(gym) {
  if (!mapFilters.goals?.length) return;
  const valid = new Set(mapGoalFilterItems(gym).map(g => String(g.id)));
  const keep = mapFilters.goals.filter(id => valid.has(id));
  if (keep.length !== mapFilters.goals.length) { mapFilters.goals = keep; updateFilterResetFabUI(); }
}
export const MAP_GOAL_LIST_BTN = '<button type="button" data-on-click="openGoalListPickerFromFilter()" class="ico-cur w-full mt-1 border border-slate-600 hover:border-slate-500 hover:bg-slate-700/60 text-slate-200 rounded-lg px-3 py-2 text-xs font-semibold transition">☑ Liste zu einem Ziel</button>';
export const MAP_NEW_LIST_BTN = '<button type="button" data-on-click="rlNeuAusFilter()" class="ico-cur w-full mt-1 border border-slate-600 hover:border-slate-500 hover:bg-slate-700/60 text-slate-200 rounded-lg px-3 py-2 text-xs font-semibold transition">+ Neue Liste</button>';
export function renderMapGoalFilter() {
  const box = document.getElementById('flt-goal-list');
  if (!box) return;
  const gymName = getMapGymName();
  pruneMapGoalFilter(gymName);
  const items = mapGoalFilterItems(gymName);
  // Hinweis, warum ein Ziel hier fehlt: andere Halle bzw. Startdatum in der Zukunft
  const routeGoals = (goals || []).filter(g => g.type !== 'regular' && !goalIsDone(g));
  const elsewhere = [...new Set(routeGoals.filter(g => g.gym && g.gym !== gymName).map(g => g.gym))];
  const later = routeGoals.filter(g => g.gym === gymName && goalNotStarted(g)).length;
  const note = (elsewhere.length ? `<p class="w-full px-0.5 text-[10px] text-slate-500">Weitere Ziele in: ${elsewhere.map(escapeHtmlText).join(', ')}</p>` : '')
    + (later ? `<p class="w-full px-0.5 text-[10px] text-slate-500">${later} ${later === 1 ? 'Ziel startet' : 'Ziele starten'} erst später.</p>` : '');
  if (!items.length) { box.innerHTML = '<p class="w-full px-0.5 text-[11px] text-slate-500">Für diese Halle hast du gerade kein aktives Ziel mit Routen. Ziele setzt du unter „Training“.</p>' + note + MAP_GOAL_LIST_BTN; return; }
  const gymRoutes = mapRoutes.filter(r => r.gymName === gymName && !routeHiddenBySectorStatus(r, gymName));
  const selected = new Set(mapFilters.goals || []);
  box.innerHTML = items.map(g => {
    const count = gymRoutes.filter(r => routeMatchesMapGoal(r, g)).length;
    const id = escapeHtmlText(String(g.id));
    return `
          <label class="max-w-full cursor-pointer">
            <input type="checkbox" class="flt-goal-check peer sr-only" value="${id}" ${selected.has(String(g.id)) ? 'checked' : ''} data-on-change="applyMapFilters()">
            <span class="flex max-w-full flex-col rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-left transition hover:border-slate-500 peer-checked:border-emerald-500 peer-checked:bg-emerald-500/15 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500">
              <span class="font-semibold text-slate-200 leading-snug break-words">${GOAL_TYPES[g.type]?.icon || '🎯'} ${escapeHtmlText(goalTitle(g))}</span>
              <span class="text-[10px] text-slate-500">${MAP_GOAL_RULE[g.type] || ''} · ${count} ${count === 1 ? 'Route' : 'Routen'}</span>
            </span>
          </label>`;
  }).join('') + note + MAP_GOAL_LIST_BTN;
}

// Challenges und Routenlisten (js/listen.js) in den Filtern „Meine Challenges“ und „Meine Listen“ (gemeinsam in mapFilters.challenges, Listen als 'list:<id>')
export const mapChallengeFilterItems = gymName => [...mapChallengeFilter.items, ...rlFilterItems(gymName)];
export function routeMatchesMapChallenge(route, item) {
  if (item.type === 'specific' || item.type === 'list') return item.routeIds.has(String(route.id));
  // Serie: neu geschraubte Routen des Grads, die noch offen sind (wie der Kartenfilter des Ziels „Serie“)
  if (item.type === 'streak') return !routeIsClimb(route) && !route.archivedAt && chStreakIn(item.challenge, route) && chStreakState(item.challenge, route) === 'open';
  // Sammeln: passende Routen, die noch etwas bringen (Flash-Modus: noch unversucht; sonst im Zeitraum noch nicht gezählt)
  if (item.type === 'count') {
    if (routeIsClimb(route) || route.archivedAt || !chGradeMatch(item.challenge, route)) return false;
    const l = CH.live?.find(x => String(x.c.id) === String(item.id));
    if (!l) return true;
    return chCountFlash(item.challenge) ? chCountFlashState(l, route) === 'open' : !chRouteDoneAt(l, route);
  }
  return !routeIsClimb(route) && parseLevelNumber(route.grade) === Number(item.gradeFilter);
}

export function renderMapChallengeFilter() {
  renderMapListFilter();
  const box = document.getElementById('flt-challenge-list');
  if (!box) return;
  const note = text => `<p class="px-0.5 text-[11px] text-slate-500">${text}</p>`;
  if (!currentAuthUser) { box.innerHTML = note('Melde dich an, um nach deinen Challenges zu filtern.'); return; }
  const gymName = getMapGymName();
  const items = mapChallengeFilter.items;
  if (mapChallengeFilter.loading && !items.length) { box.innerHTML = note('Lädt …'); return; }
  if (!items.length) { box.innerHTML = note('In dieser Halle hast du gerade keine laufende Challenge.'); return; }
  box.innerHTML = mapChallengeChipsHtml(items, gymName);
}
export function renderMapListFilter() {
  const box = document.getElementById('flt-lists-list');
  if (!box) return;
  const note = text => `<p class="w-full px-0.5 text-[11px] text-slate-500">${text}</p>`;
  if (!currentAuthUser) { box.innerHTML = note('Melde dich an, um Routenlisten zu nutzen.'); return; }
  const gymName = getMapGymName(), items = rlFilterItems(gymName), gymId = scales[gymName]?.db_id;
  const laedt = gymId != null && (!RL.loaded || String(RL.gymId) !== String(gymId));
  box.innerHTML = (items.length ? mapChallengeChipsHtml(items, gymName) : note(laedt ? 'Lädt …' : 'In dieser Halle hast du noch keine Liste.')) + MAP_NEW_LIST_BTN;
}
export function mapChallengeChipsHtml(items, gymName) {
  const gymRoutes = mapRoutes.filter(r => r.gymName === gymName && !routeHiddenBySectorStatus(r, gymName));
  const selected = new Set(mapFilters.challenges || []);
  return items.map(item => {
    const count = gymRoutes.filter(r => routeMatchesMapChallenge(r, item)).length;
    const n = `${count} ${count === 1 ? 'Route' : 'Routen'}`;
    const rule = item.type === 'list' ? `☑ Liste${item.own ? '' : ` von ${escapeHtmlText(item.username || 'Jemand')}`} · ${n}`
      : item.type === 'specific' ? `🎯 Spezifisch · ${n}`
      : item.type === 'streak' ? `🔗 Serie · ${gradName(Number(item.gradeFilter))} · ${count} offen`
      : item.type === 'count' ? `🏆︎ Sammeln · ${escapeHtmlText(chCountGradeText(item.challenge))} · ${count} offen`
      : `🎲 Generisch · ${gradName(Number(item.gradeFilter))} · ${n}`;
    const progress = item.type === 'list' ? '' : item.state.key === 'done' ? ' · 🏅 geschafft' : ['streak', 'count'].includes(item.type) ? ` · ${chProgressText(item, item.challenge)}` : item.target ? ` · ${item.progress}/${item.target}` : '';
    // Chip: verstecktes Häkchen + gestaltetes Feld (Auswahlzustand über peer-checked)
    return `
          <label class="max-w-full cursor-pointer">
            <input type="checkbox" class="flt-challenge-check peer sr-only" value="${escapeHtmlText(item.id)}" ${selected.has(item.id) ? 'checked' : ''} data-on-change="applyMapFilters()">
            <span class="flex max-w-full flex-col rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-left transition hover:border-slate-500 peer-checked:border-emerald-500 peer-checked:bg-emerald-500/15 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500">
              <span class="font-semibold text-slate-200 leading-snug break-words">${escapeHtmlText(item.title)}</span>
              <span class="text-[10px] text-slate-500">${rule}${progress}</span>
            </span>
          </label>`;
  }).join('');
}

// Fußleiste im Filter: wie viele Routen übrig bleiben; Zurücksetzen nur, wenn etwas gesetzt ist
export function fltTrefferZeigen() {
  const btn = document.getElementById('flt-treffer'), drawer = document.getElementById('map-filter-drawer');
  if (!btn || !drawer || drawer.classList.contains('translate-x-full')) return;
  const gym = getMapGymName();
  const n = mapRoutes.filter(r => r.gymName === gym && !r.archivedAt && !routeHiddenBySectorStatus(r, gym) && !routeOutsideLevelLock(r) && routePassesMapFilters(r)).length;
  btn.textContent = n === 1 ? '1 Route zeigen' : `${n} Routen zeigen`;
  document.getElementById('flt-reset').disabled = !hasActiveMapFilters();
}
export function updateFilterResetFabUI() {
  // Zähler am Klappmenü „Meine Challenges“
  const chCount = document.getElementById('flt-challenge-count');
  const nListen = (mapFilters.challenges || []).filter(id => id.startsWith('list:')).length, nCh = (mapFilters.challenges || []).length - nListen;
  if (chCount) chCount.textContent = nCh ? `${nCh} aktiv` : '';
  const liCount = document.getElementById('flt-lists-count');
  if (liCount) liCount.textContent = nListen ? `${nListen} aktiv` : '';
  const goCount = document.getElementById('flt-goal-count');
  if (goCount) goCount.textContent = mapFilters.goals?.length ? `${mapFilters.goals.length} aktiv` : '';
  fltTrefferZeigen();
  const filterBtn = document.getElementById('map-fab-filter-btn');

  if (!filterBtn) return;
  // Gradbereich festgesetzt: kleines Schloss am Filterknopf
  const locked = !!mapLevelLock(getMapGymName());
  let lockBadge = filterBtn.querySelector('.map-fab-lock');
  if (locked && !lockBadge) {
    filterBtn.classList.add('relative');
    lockBadge = document.createElement('span'); lockBadge.className = 'map-fab-lock'; lockBadge.setAttribute('aria-hidden', 'true');
    lockBadge.innerHTML = '<span class="ico-cur">🔒</span>';
    filterBtn.appendChild(lockBadge);
  } else if (!locked && lockBadge) lockBadge.remove();

  document.getElementById('map-fab-reset-filter-btn')?.classList.toggle('hidden', !hasActiveMapFilters());
  if (hasActiveMapFilters()) {
    filterBtn.classList.add('ring-2', 'ring-emerald-500', 'bg-emerald-950/80');
  } else {
    filterBtn.classList.remove('ring-2', 'ring-emerald-500', 'bg-emerald-950/80');
  }
}

export function onMapGymChange() {
  if (mapBackfill && mapBackfill.gym !== getMapGymName()) endMapBackfill();
  if (mapSessionView && mapSessionView.gym !== getMapGymName()) endMapSessionView(true);
  if (mapHeatView && mapHeatView.gym !== getMapGymName()) endMapHeatView(true);
  if (SOC.view && SOC.view.gym !== getMapGymName()) socEndView(true);
  if (SOC.drawerOpen) socCloseDrawer();
  mapSelectedRoutes.clear();
  updateMapSelectionUI();
  resetMapZoom();
  populateFilterLevelDropdowns();
  loadMapChallengeFilter();  // Challenges gelten je Halle – vor dem Zeichnen, damit die alte Auswahl verworfen ist
  renderMapGoalFilter();     // Ziele ebenfalls je Halle
  renderMapSessionFilter();  // Sessions ebenfalls je Halle
  renderMapHeatFilter();     // Heatmap-Zahlen je Halle
  // Eigene Grifffarben gelten je Halle: eine Filterfarbe, die es hier nicht gibt, verwerfen
  const fc = document.getElementById('flt-hold-color');
  if (fc.value && !HOLD_COLOR_MAP[fc.value] && !gymHoldColors(getMapGymName()).some(c => c.v === fc.value)) { fc.value = ''; mapFilters.color = ''; updateFilterResetFabUI(); }
  refreshColorPickers();
  renderMapView();
  renderPartnerRoleUi();
}

// Stift (28.12.2026, Wunsch Nutzer*in): kurz tippen = Routen setzen an/aus, gedrückt halten = Hallenkarte bauen (js/halten.js).
// Im Routen-Modus steht der Hinweis darauf links daneben, dazu der Sektorstatus. Steht noch keine Karte, führt schon das Tippen zum Bauen.
export const darfHalleBauen = gym => !!scales[gym] && canEditPartnerGym(gym) && !(scales[gym].isPartner && partnerUiRole === 'routesetter');
export function kartenAnsichtenBeenden() {
  if (mapSessionView) endMapSessionView();
  if (mapHeatView) endMapHeatView();
  if (SOC.view) socEndView();
}
export function toggleMapEditModeFAB() {
  if (builderActive) return;
  kartenAnsichtenBeenden();
  const gym = getMapGymName();
  if (!mapEditMode) {
    if (!canCreatePartnerRoute(gym)) return;
    if (darfHalleBauen(gym) && !mapLayouts[gym]?.sectors?.length && !mapLayouts[gym]?.mats?.length && !activeLevelPlan(gym)) { openMapBuilder(); return; }
  }
  assignMapEditMode(!mapEditMode);
  updateMapEditModeUI();
}
// ---------- FABs oben links (Hallenprofil, Routenliste) & Baumenü-FAB ----------
export const MAP_POPOVERS = ['map-gym-popover', 'map-route-list-panel', 'map-timer-popover', 'map-level-popover'];

export function setMapTopFabsVisible(show) {
  const g = document.getElementById('map-fab-top');
  if (!g) return;
  const levelOnly = !show && builderActive && gymHasLevels(getMapGymName());
  g.classList.toggle('hidden', !show && !levelOnly);
  g.classList.toggle('flex', show || levelOnly);
  g.querySelectorAll(':scope > button:not(#map-level-fab)').forEach(b => { b.style.display = levelOnly ? 'none' : ''; });
  updateMapPartnerLogo();
  mapHelpHintOnMapShown(show);
  updateMapOnboarding();
  bTutRender();
  ptTipRender();
  expTipRender();
}

// Logo der Partnerhalle links unter der oberen Leiste (nur zusammen mit ihr), nicht im Baumodus
export function updateMapPartnerLogo() {
  const box = document.getElementById('map-partner-logo');
  if (!box) return;
  const gym = getMapGymName();
  const isPartner = !!scales[gym]?.isPartner;
  const logo = (isPartner && partnerProfileFor(gym)?.logo) || null;
  const fabsShown = !document.getElementById('map-fab-top')?.classList.contains('hidden');
  const img = box.querySelector('img');
  // Kachel erst zeigen, wenn das Bild wirklich geladen ist – kein leerer Kasten ohne Logo oder bei kaputtem Bild
  const setVisible = on => { box.classList.toggle('hidden', !on); box.classList.toggle('flex', on); };
  if (!fabsShown || builderActive) { setVisible(false); return; }
  // Partnerhalle: nur mit hinterlegtem Logo; ohne Logo bleibt die Stelle leer
  if (!logo) { setVisible(false); return; }
  img.alt = `Logo ${gym}`;
  if (img.getAttribute('src') === logo) { setVisible(img.complete && img.naturalWidth > 0); return; }
  setVisible(false);
  img.onload = () => { if (img.getAttribute('src') === logo) updateMapPartnerLogo(); };
  img.onerror = () => setVisible(false);
  img.src = logo;
}

// ---------- Anleitungs-Hinweis unter dem Hallenlogo ----------
// Erscheint beim Öffnen der Karte, verschwindet bei der ersten Bedienung und kommt nach 10 s ohne Bedienung wieder.
// Nur auf der Karte (nicht im Baumodus), nicht über offenen Dialogen/Popovers; abschaltbar im Popup, wieder an in der Anleitung.
export const MAP_HELP_OFF_KEY = 'boulder_map_help_hint_off', MAP_HELP_IDLE_MS = 10000;
export let mapHelpTimer = null;
export const mapHelpHintOff = () => seenFlag('mapHelpOff', MAP_HELP_OFF_KEY);   // angemeldet im Konto (startseite.js)
export function mapHelpHintAllowed() {
  if (mapHelpHintOff() || currentTab !== 'map' || builderActive) return false;
  if (document.getElementById('map-fab-top')?.classList.contains('hidden')) return false;
  if (document.querySelector('body > div.fixed.inset-0.flex, #logbook-drawer[aria-hidden="false"]')) return false;   // Dialog/Logbuch offen
  return !MAP_POPOVERS.some(id => !document.getElementById(id)?.classList.contains('hidden'));
}
export function mapHelpHintShow(on) {
  const el = document.getElementById('map-help-hint');
  if (!el) return;
  on = on && mapHelpHintAllowed();
  el.classList.toggle('is-on', on);
  el.setAttribute('aria-hidden', on ? 'false' : 'true');
  el.tabIndex = on ? 0 : -1;
}
export function mapHelpHintArm() {
  clearTimeout(mapHelpTimer);
  mapHelpTimer = setTimeout(() => { mapHelpHintShow(true); if (!mapHelpHintAllowed()) mapHelpHintArm(); }, MAP_HELP_IDLE_MS);
}
// Karte geöffnet bzw. verlassen (setMapTopFabsVisible)
export function mapHelpHintOnMapShown(show) {
  clearTimeout(mapHelpTimer);
  mapHelpHintShow(!!show);
  if (show && !mapHelpHintOff()) mapHelpHintArm();
}
['pointerdown', 'wheel', 'keydown'].forEach(type => document.addEventListener(type, e => {
  if (currentTab !== 'map' || mapHelpHintOff()) return;
  if (e.target && e.target.closest && e.target.closest('#map-help-hint')) return;
  mapHelpHintShow(false);
  mapHelpHintArm();
}, { capture: true, passive: true }));
export function openMapHelpModal() {
  clearTimeout(mapHelpTimer);
  mapHelpHintShow(false);
  document.getElementById('map-help-off').checked = mapHelpHintOff();
  openModal('map-help-modal');
}
export function setMapHelpHintOff(off) {
  setSeenFlag('mapHelpOff', MAP_HELP_OFF_KEY, off);
  if (off) { clearTimeout(mapHelpTimer); mapHelpHintShow(false); }
  renderGuideMapHelpRow();
}
export function renderGuideMapHelpRow() {
  const row = document.getElementById('guide-map-help-row');
  if (!row) return;
  const off = mapHelpHintOff();
  row.classList.toggle('hidden', !off);
  row.classList.toggle('flex', off);
}
export function openGuideFromMap() {
  closeModal('map-help-modal');
  switchView('guide');
}

export function closeMapPopovers(exceptId) {
  MAP_POPOVERS.forEach(id => { if (id !== exceptId) { const el = document.getElementById(id); if (el) el.classList.add('hidden'); } });
}

export function toggleMapPopover(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const open = el.classList.contains('hidden');
  closeMapPopovers(id);
  el.classList.toggle('hidden', !open);
  if (open && id === 'map-route-list-panel') { assignMapRouteListOpen(true); assignMapRouteListSignature(''); renderMapRouteList(); }
  if (open && id === 'map-timer-popover') { renderMapSessionBox(); renderRobo(); }
}

// Klick außerhalb schließt die Popover (composedPath, weil Listeninhalte beim Klick neu gerendert werden)
document.addEventListener('click', (e) => {
  const path = e.composedPath ? e.composedPath() : [];
  const inside = id => { const el = document.getElementById(id); return el && path.includes(el); };
  if (inside('map-fab-top') || inside('map-level-fab')) return;
  MAP_POPOVERS.forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.classList.contains('hidden') && !inside(id)) el.classList.add('hidden');
  });
});

// ---------- Ebenen-FAB (oben rechts): Ebene wechseln, Zähler gefilterter Routen je Ebene ----------
export let mapLevelCounts = {};   // Ebene -> Anzahl sichtbarer (ggf. gefilterter) Routen

export function updateMapLevelCounts(routes) {
  mapLevelCounts = {};
  routes.forEach(r => { const id = routeLevel(r); mapLevelCounts[id] = (mapLevelCounts[id] || 0) + 1; });
  updateMapLevelUI();
}

export function updateMapLevelUI() {
  const fab = mapEl('map-level-fab');
  if (!fab) return;
  const gym = getMapGymName();
  const show = !!scales[gym] && gymHasLevels(gym);
  fab.classList.toggle('hidden', !show);
  fab.classList.toggle('flex', show);
  if (!show) { mapEl('map-level-popover')?.classList.add('hidden'); return; }
  const cur = activeMapLevel(gym);
  mapEl('map-level-fab-name').textContent = mapLevelName(gym, cur);
  // Kleine Zahl: so viele gefilterte Routen gibt es zusätzlich in den anderen Ebenen
  const others = Object.entries(mapLevelCounts).filter(([id]) => id !== cur).reduce((sum, [, n]) => sum + n, 0);
  const badge = mapEl('map-level-fab-badge');
  const showBadge = !builderActive && (hasActiveMapFilters() || !!mapSessionView || !!mapHeatView || !!SOC.view) && others > 0;
  badge.textContent = others;
  badge.classList.toggle('hidden', !showBadge);
  badge.classList.toggle('flex', showBadge);
  renderMapLevelList();
}

export function renderMapLevelList() {
  const list = mapEl('map-level-list');
  if (!list) return;
  const gym = getMapGymName();
  const cur = activeMapLevel(gym);
  const filtered = hasActiveMapFilters() || !!mapSessionView || !!mapHeatView || !!SOC.view;
  list.innerHTML = gymLevels(gym).map(l => {
    const active = l.id === cur;
    const n = mapLevelCounts[l.id] || 0;
    const count = builderActive ? '' : `<span class="flex-shrink-0 rounded-full border px-1.5 text-[10px] font-bold ${filtered && n ? 'border-emerald-500/60 text-emerald-300' : 'border-slate-600 text-slate-400'}">${n}</span>`;
    return `<button type="button" data-level="${escapeHtmlText(l.id)}" data-on-click="setMapLevel(this.dataset.level)" aria-pressed="${active}"
          class="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-sm transition ${active ? 'bg-emerald-500/15 text-emerald-300 font-semibold' : 'text-slate-200 hover:bg-slate-700'}">
          <span class="truncate">${escapeHtmlText(mapLevelName(gym, l.id))}</span>${count}</button>`;
  }).join('');
}

export function setMapLevel(levelId) {
  const gym = getMapGymName();
  mapEl('map-level-popover')?.classList.add('hidden');
  if (!gymLevels(gym).some(l => l.id === levelId) || levelId === activeMapLevel(gym)) return;
  if (builderActive) {
    if (builderDraft && builderDraft.points.length >= 3) builderFinishDraft();
    zsUebernehmen();
    assignBuilderDraft(null); assignBuilderSel(null); assignBuilderSelVertex(null);
    assignBuilderLevelId(levelId);
    assignBuilderLayout(builderLevelLayout(levelId));
    if (!builderLayout.aspect && !activeLevelPlan(gym)) builderLayout.aspect = 0.75;   // mit Plan: beim Laden des Bildes
  }
  mapActiveLevels[gym] = levelId;
  saveStorage('boulder_map_levels', mapActiveLevels);
  mapSelectedRoutes.clear();
  assignMapHighlightRouteId(null);
  resetMapZoom();
  renderMapView();
  if (builderActive) { fitMapView(); renderBuilderUI(); }
  if (mapSessionView) setTimeout(fitMapSessionRoutes, 60);
  if (SOC.view) setTimeout(socFitView, 60);
}

export function startRouteEditMode() {
  if (!canCreatePartnerRoute(getMapGymName())) { alert('Dieses Partnerhallenprofil ist schreibgeschützt.'); return; }
  assignMapEditMode(true);
  updateMapEditModeUI();
}

export function updateMapEditModeUI() {
  kcModusPruefen();   // Routen setzen: HTML-Punkte statt Canvas (karte-canvas.js)
  updateMapOnboarding();   // Einrichtungs-Leiste nicht im Routen-setzen-Modus
  bTutRender();
  if (!mapEditMode && mapSelectedRoutes.size) {
    mapSelectedRoutes.clear();
    const g = getMapGymName();
    if (g && document.getElementById('map-pins-layer')) renderMapPins(g);
  }
  updateMapSelectionUI();
  const container = document.getElementById('map-container');
  const fabBtn = document.getElementById('map-fab-edit-btn');
  const fabIcon = document.getElementById('map-fab-icon');
  const fabText = document.getElementById('map-fab-text');

  if (mapEditMode) {
    container?.classList.add('ring-2', 'ring-emerald-500', 'cursor-crosshair');
    if (fabBtn) {
      fabBtn.className = "karten-knopf gross an";
      fabBtn.title = "Bearbeitungsmodus aktiv – zum Beenden tippen"; fabBtn.setAttribute('aria-label', fabBtn.title);
    }
    if (fabIcon) fabIcon.innerText = "📍";
  } else {
    container?.classList.remove('ring-2', 'ring-emerald-500', 'cursor-crosshair');
    if (fabBtn) {
      fabBtn.className = "karten-knopf gross";
      fabBtn.title = "Routen setzen"; fabBtn.setAttribute('aria-label', 'Routen setzen');
    }
    if (fabIcon) fabIcon.innerText = "✏️";
  }
  const selectedGym = getMapGymName();
  if (fabBtn) fabBtn.classList.toggle('hidden', !canCreatePartnerRoute(selectedGym));
  document.getElementById('map-bau-hinweis')?.classList.toggle('hidden', !mapEditMode || !darfHalleBauen(selectedGym));
  // Sektorstatus in der Demo ausgeblendet (22.12.2026, Wunsch Nutzer*in)
  document.getElementById('map-fab-status-btn')?.classList.toggle('hidden', !mapEditMode || DEMO_AKTIV || !canSetSectorStatus(selectedGym));
}

// ---------- Setzer: Zustand, den andere Module neu setzen (importierte Variablen sind dort schreibgeschützt) ----------
export function assignPartnerUiRole(v) { partnerUiRole = v; }
