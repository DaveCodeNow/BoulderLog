/* Boulderlytics – Statistik: globale Filter und alle Sektionen.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './statistik-basis.js'; // Ladereihenfolge: dieses Modul läuft direkt nach statistik-basis.js
import { supabaseClient } from './supabase-start.js';
import { SYM, symPfad } from './symbole.js';
import { CLIMB_GRADE_TABLE, PROJECT_COUNTDOWN_DAYS, archivedRoutes, assignCommunityStatsCache,
  assignProjectNameEditId, assignRouteNamesDbMissing, climbGradeShort, climbUses, communityIconHtml,
  communityStatsCache, currentAuthUser, formatDateDe, getDaysUntilReset, gradArt, gradKurz, gradName, gradSkala,
  gymHoldColors, gymOptionsHtml, haengtSchon, holdColorBg, holdColorIsLight, holdColorLabel, homeGym, loadStorage,
  mapRoutes, normClimb, partnerIconHtml, privateRouteNames, projectNameEditId, routeDisplayName, routeIsClimb,
  routeNamesDbMissing, saveStorage, scales, sessions, statsDisplayMode, uiLocale, weekStartOf,
  zyklusVorbei } from './kern.js';
import { currentTab, partnerUiRole } from './navigation.js';
import { PIN_STATUS_MARKS, pinStatusMarkHtml } from './karte-ansicht.js';
import { parseLevelNumber } from './karte-bau.js';
import { INCLINE_LABELS, TAG_HOLD_LABELS, cruxLabel, escapeHtmlText, jsAttrArg, renderMapRouteList, routeCrux,
  styleLabel } from './routen.js';
import { acceptedCommunities } from './community.js';
import { getRouteStatusTimestamp, renderHome } from './startseite.js';
import { renderPartnerAdminStats } from './hallenstatistik.js';
import { gravityValue, loadSessionExtras, sessionActStats, sessionDisciplines,
  sessionPunktHtml } from './projekte-sessions.js';
import { uiInfoBtnHtml } from './logbuch-hallen.js';
import { ACTIVE_MIN_OVERLAP_DAYS, ACTIVE_WINDOW_DAYS, STAT_EMERALD, STAT_GRID, buildActiveIndex, destroyStatCharts,
  gsPart, gsRerenderPart, isTopStatus, makeStatChart, routeBeforeCommunityJoin, routeCountsInStats, routeInActiveTime,
  routeLabel, routeStatusOf, sessionCountsInStats, statChartBox, statCharts, statEmpty, statKpiGrid, statKpiTile,
  statSection, statTok, statsGymRoutes, tsInRange } from './statistik-basis.js';
import { renderLogbookProjects, renderStatsGoals } from './ziele.js';
import { renderStatsTrophies } from './trophaeen.js';
import { gsRenderSpots } from './heatmap.js';
// ---------- Ende Importe ----------

// =====================================================================
// STATISTIK: GLOBALE FILTER + SEKTIONEN
//   Sektion 1: Schnellüberblick & Progression
//   Sektion 2: Routen (Gradpyramide, Stärken & Schwächen)
//   Sektion 3: Sessions & Training (Aktivitäts-Kalender, Tops je Session, Trainingssteuerung)
// Der Zustand `gStats` (Halle, Live/Historisch, Zeitraum, Gradbereich) steuert alle
// Sektionen. Jede Sektion liest nur gsScope() und zeichnet sich in gsRenderSections().
// =====================================================================
export const GS_STORE_KEY = 'boulder_gstats_filter';
// [Schlüssel, Chip-Text, Langtext]
export const GS_PERIODS = [
  ['7', '7 Tage', 'Letzte 7 Tage'], ['30', '30 Tage', 'Letzte 30 Tage'], ['90', '90 Tage', 'Letzte 90 Tage'],
  ['365', 'Letztes Jahr', 'Letztes Jahr'], ['ALL', 'Alle', 'Alle Zeiten'], ['CUSTOM', '📅 Eigener', 'Eigener Zeitraum']
];
export let gStats = Object.assign(
  { mode: 'hist', period: 'ALL', from: '', to: '', lo: null, hi: null, gym: 'ALL', collapsed: true, pyrOrder: 'desc', heatYear: 'last', heatMode: 'dur', scale: 'level', disc: 'boulder', cscale: 'uiaa' },
  (() => { try { return loadStorage(GS_STORE_KEY, {}) || {}; } catch (e) { return {}; } })()
);
delete gStats.bucket;   // Monat/Quartal-Umschalter entfällt: die Granularität folgt dem Zeitraum
gStats.mode = 'live';   // Statistik startet immer mit dem aktuellen Hallenstand; „Historisch“ gilt nur bis zum Neuladen
gStats.collapsed = true;   // Filter startet eingeklappt (Kurzfassung steht in der Kopfzeile) – sonst füllte er den ersten Bildschirm
if (gStats.period === 'YEAR') gStats.period = '365';
if (!GS_PERIODS.some(p => p[0] === gStats.period)) gStats.period = 'ALL';
if (!['asc', 'desc'].includes(gStats.pyrOrder)) gStats.pyrOrder = 'desc';
if (!['level', 'fb', 'v'].includes(gStats.scale)) gStats.scale = 'level';
if (!['boulder', 'climb'].includes(gStats.disc)) gStats.disc = 'boulder';   // Bouldern ist der Standard
if (!['uiaa', 'fr'].includes(gStats.cscale)) gStats.cscale = 'uiaa';
if (gStats.cscaleWahl == null) gStats.cscaleWahl = gStats.cscale === 'fr';   // selbst gewählt? Sonst gilt die Hauptskala der Halle
export const gsKletterSkala = () => gStats.cscaleWahl ? gStats.cscale : climbUses(scales[gStats.gym]).primary;
export const gsN = (b, c) => gStats.disc === 'climb' ? c : b;   // Wortwahl: Boulder / Routen
// Rang einer Kletterroute in der UIAA/Französisch-Tabelle (1 = leichtester Grad), 0 = unbekannt
export function climbRankOf(r) {
  const c = (r && r.climb) || {};
  // Bereich eines Hallenlevels („7+ bis 8-“): zählt zum unteren Grad, wie beim Bouldern
  const unten = v => normClimb(String(v || '').split(/\s+(?:bis|to)\s+|\s*–\s*/i)[0]);
  const nu = unten(c.uiaa), nf = unten(c.french), T = CLIMB_GRADE_TABLE;
  let i = -1;
  if (nu && nf) i = T.findIndex(x => normClimb(x.uiaa) === nu && normClimb(x.french) === nf);
  if (i < 0 && nu) i = T.findIndex(x => normClimb(x.uiaa) === nu);
  if (i < 0 && nu) i = T.findIndex(x => normClimb(x.uiaa).split('/').includes(nu));
  if (i < 0 && nf) i = T.findIndex(x => normClimb(x.french) === nf);
  if (i < 0 && nf) i = T.findIndex(x => normClimb(x.french).split('/').includes(nf));
  if (i < 0) { const g = normClimb(r && r.grade); if (g) i = T.findIndex(x => normClimb(x.uiaa) === g || normClimb(x.french) === g); }
  return i + 1;
}
// Numerischer Grad einer Route für die Statistik: Boulder = Hallenlevel, Klettern = Tabellenrang
export function gsNum(r) { return routeIsClimb(r) ? climbRankOf(r) : parseLevelNumber(r.grade); }
delete gStats.matrixTab; delete gStats.matrixDetails; delete gStats.lineMode; delete gStats.invGym;   // Leistungs-Matrix entfällt (Statistik-Analyse 19.12.2026)
delete gStats.heatMetric;   // Kalender immer nach Session-Dauer (Nutzer*in, 19.12.2026)
export function gsSave() { try { saveStorage(GS_STORE_KEY, gStats); } catch (e) { /* ignore */ } }

// ---------- Datenbasis ----------
// includeArchived=false -> nur aktuell in der Halle hängende Boulder (Live); true -> zusätzlich archivierte (Historisch)
export function gsPool(includeArchived) {
  const src = includeArchived ? mapRoutes.concat(archivedRoutes) : mapRoutes;
  const seen = new Set();
  return src.filter(r => {
    if (routeIsClimb(r) !== (gStats.disc === 'climb') || (gStats.gym !== 'ALL' && r.gymName !== gStats.gym) || !routeCountsInStats(r)) return false;
    const id = String(r.id);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

// Verfügbare Level (als Zahl) samt Anzeigename, abgeleitet aus Hallenskalen und vorhandenen Routen
// Skalenbereiche wie „6A - 6B“ / „V3-V4“ kompakt und einheitlich darstellen (6A–6B)
export const gsCompactRange = v => String(v || '').trim().replace(/\s*[-–—]\s*/g, '–');
export function gsLevelInfo(halle = gStats.gym) {
  const labels = new Map(), fb = new Map(), vv = new Map(), profile = new Set();
  if (gStats.disc === 'climb') {   // Kletterskala: UIAA (labels) und Französisch (fb) aus der Gradtabelle
    gsPool(true).forEach(r => {
      const n = climbRankOf(r);
      if (n > 0 && !labels.has(n)) { const row = CLIMB_GRADE_TABLE[n - 1]; labels.set(n, row.uiaa); fb.set(n, row.french); }
    });
    return { levels: Array.from(labels.keys()).sort((a, b) => a - b), labels, fb, v: vv, profile, hasProfile: false };
  }
  const gyms = halle === 'ALL' ? Object.keys(scales) : [halle];
  gyms.forEach(g => {
    const sc = scales[g] || {};
    Object.keys(sc.mapping || {}).forEach(k => {
      const n = parseLevelNumber(k);
      if (n <= 0) return;
      profile.add(n);
      if (!labels.has(n)) labels.set(n, k);
      const f = gsCompactRange(sc.mapping[k]); if (f && !fb.has(n)) fb.set(n, f);
      const vs = gsCompactRange(sc.mappingV && sc.mappingV[k]); if (vs && !vv.has(n)) vv.set(n, vs);
    });
  });
  // Nur wenn kein Hallenprofil Level definiert, dienen die Routen als Notlösung für die Skala
  if (!profile.size) gsPool(true).forEach(r => {
    const n = gsNum(r);
    if (n > 0 && !labels.has(n)) labels.set(n, r.grade);
  });
  return { levels: Array.from(labels.keys()).sort((a, b) => a - b), labels, fb, v: vv, profile, hasProfile: profile.size > 0 };
}
// Anzeigename eines Levels in der gewählten Skala (Level / Fb / V); fehlt die Umrechnung, gilt der Level-Name
export const gsLevelName = (info, n) => info.labels.get(n) || (gStats.disc === 'climb' ? `Grad ${n}` : gradName(n));
export const gsLabel = (info, n) => {
  if (gStats.disc === 'climb') return (gsKletterSkala() === 'fr' ? info.fb.get(n) : info.labels.get(n)) || `Grad ${n}`;
  if (gStats.scale === 'fb' && info.fb.has(n)) return info.fb.get(n);
  if (gStats.scale === 'v' && info.v.has(n)) return info.v.get(n);
  return gsLevelName(info, n);
};
export const GS_SCALES = [['level', 'Level'], ['fb', 'Fb'], ['v', 'V']];
export const gsScaleHasData = info => gStats.disc === 'climb' || gStats.scale === 'level' || (gStats.scale === 'fb' ? info.fb.size : info.v.size) > 0;
// Trenner zwischen zwei Grenzen (bei Bereichen wie 6A–6B wäre „–“ missverständlich)
export const gsSpan = (a, b) => (gStats.disc !== 'climb' && gStats.scale === 'level') ? `${a} – ${b}` : `${a} bis ${b}`;
// Nicht-ganzzahlige Mittelwerte: Level als Dezimalzahl, in Fb/V als „≈ nächster Grad“
export const gsFmtFrac = (info, v) => (gStats.disc !== 'climb' && gStats.scale === 'level' && gradArt(v) === 'level')
  ? `Level ${v.toLocaleString(uiLocale(), { maximumFractionDigits: 1 })}`
  : `≈ ${gsLabel(info, Math.round(v))}`;

export function gsWindow(info) {
  const lv = info.levels;
  if (!lv.length) return { lo: 0, hi: 0 };
  return { lo: gStats.lo != null ? gStats.lo : 0, hi: gStats.hi != null ? gStats.hi : Infinity };
}

// ---------- Zeitraum ----------
export const gsIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Formatierer je Sprache nur einmal bauen (toLocaleDateString legt bei jedem Aufruf einen neu an – am Handy spürbar)
export const gsDatumFmt = new Map();
export function gsIsoDe(v) {
  if (!v) return '…';
  const loc = uiLocale();
  let f = gsDatumFmt.get(loc);
  if (!f) { f = new Intl.DateTimeFormat(loc, { day: '2-digit', month: '2-digit', year: 'numeric' }); gsDatumFmt.set(loc, f); }
  return f.format(new Date(v + 'T12:00:00'));
}
export function gsDateMs(v, endOfDay) {
  if (!v) return null;
  const t = new Date(v + (endOfDay ? 'T23:59:59' : 'T00:00:00')).getTime();
  return Number.isFinite(t) ? t : null;
}
// Live gilt immer für den aktuellen Hallenstand -> kein Zeitraum
export function gsRange() {
  if (gStats.mode === 'live' || gStats.period === 'ALL') return { mode: 'ALL', start: null, end: null };
  if (gStats.period === 'CUSTOM') {
    const start = gsDateMs(gStats.from, false), end = gsDateMs(gStats.to, true);
    return (start == null && end == null) ? { mode: 'ALL', start: null, end: null } : { mode: 'CUSTOM', start, end };
  }
  return { mode: gStats.period, start: Date.now() - parseInt(gStats.period, 10) * 86400000, end: null };
}
export function gsPeriodText() {
  if (gStats.period === 'CUSTOM') return `${gsIsoDe(gStats.from)} – ${gsIsoDe(gStats.to)}`;
  return GS_PERIODS.find(p => p[0] === gStats.period)[2];
}

// Zentrale Filterergebnisse für alle Sektionen
export function gsScope() {
  const live = gStats.mode === 'live';
  const info = gsLevelInfo();
  const w = gsWindow(info);
  const range = gsRange();
  const graded = gsPool(!live).filter(r => { const n = gsNum(r); return n > 0 && n >= w.lo && n <= w.hi; });
  const tops = graded.filter(r => isTopStatus(routeStatusOf(r)) && tsInRange(getRouteStatusTimestamp(r), range));
  const flashes = tops.filter(r => routeStatusOf(r) === 'flashed');
  const projects = graded.filter(r => routeStatusOf(r) === 'project' && tsInRange(getRouteStatusTimestamp(r), range));   // Live: aktive, Historisch: inkl. archivierter
  // Routenbasis im Zeitraum: Routen, die in dieser Zeit in der Halle hingen. Routen mit Top/Projekt im Zeitraum
  // zählen immer mit (z. B. bei falsch nachgetragenem Schraubdatum) – so bleibt jede Quote ≤ 100 %.
  const touched = new Set(tops.concat(projects).map(r => String(r.id)));
  const inRange = live ? graded : graded.filter(r => routeHungInRange(r, range) || touched.has(String(r.id)));
  // Historisch: nur Routen aus deinen aktiven Zeiten (±14 Tage um Besuche, ohne Pausen) – Abwesenheit zieht die Quote nicht herunter
  const activeIdx = live ? null : buildActiveIndex();
  const routes = live ? graded : inRange.filter(r => touched.has(String(r.id)) || routeInActiveTime(r, activeIdx));
  return { live, info, window: w, range, graded, inRange, routes, tops, flashes, projects };
}

// Hängezeit einer Route: ab Schraubdatum (sonst Anlegedatum; unbekannt = schon immer) bis zum Abbau (aktuelle Routen: bis heute)
export function routeHangStartTs(r) {
  const t = r.setDate ? (weekStartOf(r.setDate)?.getTime() ?? 0) : (r.createdAt ? Date.parse(r.createdAt) : 0);   // ganze Schraubwoche
  return Number.isFinite(t) ? t : 0;
}
export function routeHungInRange(r, range) {
  if (!range || range.mode === 'ALL' || (range.start == null && range.end == null)) return true;
  const from = routeHangStartTs(r);
  const to = r.archivedAt ? Date.parse(r.archivedAt) : Date.now();
  if (range.start != null && Number.isFinite(to) && to < range.start) return false;
  if (range.end != null && from && from > range.end) return false;
  return true;
}

// ---------- Filter-Aktionen ----------
export function gsSetScale(k) { if (gStats.disc === 'climb') { gStats.cscale = k; gStats.cscaleWahl = true; } else gStats.scale = k; gsSave(); renderStatsAll(); }
export function gsSetDisc(d) {
  if (d === gStats.disc) return;
  gStats.disc = d === 'climb' ? 'climb' : 'boulder';
  gStats.lo = null; gStats.hi = null;   // Gradbereich gilt nur innerhalb einer Disziplin
  gsSave(); renderStatsAll();
}
export function gsSetMode(m) { gStats.mode = m; gsSave(); renderStatsAll(); }
export function gsSetGym(g) { gsGymManual = true; gStats.gym = g; gStats.lo = null; gStats.hi = null; gsSave(); renderStatsAll(); }
// Statistik startet mit der Stammhalle (19.12.2026). Eine andere Hallenwahl gilt nur bis zum Neuladen.
// Erst anwenden, wenn die Halle geladen ist (Partnerhallen kommen später aus Supabase); ohne Stammhalle bleibt
// die zuletzt gewählte Halle. Wechselt die Halle, passt der gespeicherte Gradbereich nicht mehr – zurücksetzen.
export let gsGymManual = false;
export function gsApplyHomeGym() {
  if (gsGymManual || !homeGym || !scales[homeGym] || gStats.gym === homeGym) return;
  gStats.gym = homeGym; gStats.lo = null; gStats.hi = null; gsSave();
}
export function gsSetPeriod(p) {
  gStats.period = p;
  if (p === 'CUSTOM' && !gStats.from && !gStats.to) {   // sinnvoller Startwert: die letzten 30 Tage
    const t = new Date();
    gStats.to = gsIso(t);
    gStats.from = gsIso(new Date(t.getTime() - 29 * 86400000));
  }
  gsSave(); renderStatsAll();
}
export function gsSetDates() {
  let f = document.getElementById('gs-from').value, t = document.getElementById('gs-to').value;
  if (f && t && f > t) [f, t] = [t, f];
  gStats.from = f; gStats.to = t;
  gsSave(); renderStatsAll();
}
// Klick/Tipp irgendwo außerhalb des Panels klappt die Globaleinstellungen zu
document.addEventListener('pointerdown', e => {
  if (gStats.collapsed) return;
  const panel = document.getElementById('gs-panel');
  if (!panel || panel.offsetParent === null) return;   // Statistik nicht sichtbar
  if ((e.composedPath ? e.composedPath() : []).includes(panel) || panel.contains(e.target)) return;
  gStats.collapsed = true; gsSave(); gsApplyCollapse();
}, true);
export function gsToggleCollapse() { gStats.collapsed = !gStats.collapsed; gsSave(); gsApplyCollapse(); }
// Umschalter innerhalb einer Karte zeichnen nur diese Karte neu (Filter wie Halle/Zeitraum weiterhin die ganze Seite)

export let gsDrag = null;
export let gsSliderState = { levels: [], lo: 0, hi: 0 };
export let gsRaf = 0;

// ---------- Globales Filter-Panel ----------
export function gsApplyCollapse() {
  const body = document.getElementById('gs-body');
  if (!body) return;
  body.classList.toggle('hidden', !!gStats.collapsed);
  document.getElementById('gs-chevron').classList.toggle('an', !gStats.collapsed);
  document.getElementById('gs-head').setAttribute('aria-expanded', String(!gStats.collapsed));
}

// Kurzfassung der aktiven Filter (sichtbar auch bei eingeklapptem Panel)
export function gsUpdateSummary() {
  const el = document.getElementById('gs-summary');
  if (el) el.innerText = gsSummaryText();
}
export function gsSummaryText() {
  const lvl = document.getElementById('gs-level-label');
  return [
    gStats.disc === 'climb' ? 'Klettern' : 'Bouldern',
    gStats.gym === 'ALL' ? 'Alle Hallen' : gStats.gym,
    gStats.mode === 'live' ? null : 'Historisch',   // Standardwerte (Live, alle Level) nicht nennen
    gStats.mode === 'live' ? null : gsPeriodText(),
    lvl && !/^Alle /.test(lvl.textContent) ? lvl.textContent : null   // textContent: innerText erzwänge mitten im Aufbau eine Layout-Berechnung
  ].filter(Boolean).join(' · ');
}

export function gsRenderPanel() {
  const sel = document.getElementById('gs-gym');
  if (!sel) return;
  gsApplyHomeGym();
  if (gStats.gym !== 'ALL' && !scales[gStats.gym]) gStats.gym = 'ALL';
  sel.innerHTML = `<option value="ALL">Alle Hallen</option>` + gymOptionsHtml();
  sel.value = gStats.gym;

  const on = 'px-3 py-1.5 rounded-lg seg-an font-semibold';
  const off = 'px-3 py-1.5 rounded-lg text-slate-400 hover:text-slate-200 font-semibold';
  document.getElementById('gs-disc-seg').innerHTML = [['boulder', '🪨 Bouldern'], ['climb', '🧗 Klettern']].map(([k, l]) =>
    `<button type="button" data-on-click="gsSetDisc('${k}')" aria-pressed="${gStats.disc === k}" class="flex-1 px-3 py-1.5 rounded-lg font-semibold ${gStats.disc === k ? 'seg-an' : 'text-slate-400 hover:text-slate-200'}">${l}</button>`).join('');
  document.getElementById('gs-mode-live').className = gStats.mode === 'live' ? on : off;
  document.getElementById('gs-mode-hist').className = gStats.mode === 'hist' ? on : off;
  document.getElementById('gs-mode-live').setAttribute('aria-pressed', gStats.mode === 'live');
  document.getElementById('gs-mode-hist').setAttribute('aria-pressed', gStats.mode === 'hist');

  // Zeitraum: nur im Historisch-Modus relevant
  document.getElementById('gs-period-wrap').classList.toggle('hidden', gStats.mode === 'live');
  document.getElementById('gs-period-label').innerText = gsPeriodText();
  document.getElementById('gs-period-chips').innerHTML = GS_PERIODS.map(([k, short, long]) => {
    const active = gStats.period === k;
    return `<button type="button" data-on-click="gsSetPeriod('${k}')" title="${long}" aria-pressed="${active}" class="px-3 py-1.5 rounded-lg text-[11px] font-semibold ${active ? 'seg-an' : 'bg-slate-900 border border-slate-700/60 text-slate-400 hover:text-slate-200'}">${short}</button>`;
  }).join('');
  const custom = document.getElementById('gs-custom-dates');
  const isCustom = gStats.period === 'CUSTOM';
  custom.classList.toggle('hidden', !isCustom);
  custom.classList.toggle('flex', isCustom);
  document.getElementById('gs-from').value = gStats.from || '';
  document.getElementById('gs-to').value = gStats.to || '';

  // Verschiedene Skalen: ein Gradbereich über alle Hallen hätte keine Bedeutung
  const gemischt = !!gsGemischt();
  if (gemischt && (gStats.lo != null || gStats.hi != null)) { gStats.lo = null; gStats.hi = null; gsSave(); }
  ['gs-scale-wrap', 'gs-level-wrap'].forEach(id => document.getElementById(id).classList.toggle('hidden', gemischt));

  const scInfo = gsLevelInfo();
  const isClimbMode = gStats.disc === 'climb';
  const scaleItems = isClimbMode ? [['uiaa', 'UIAA'], ['fr', 'Französisch']] : GS_SCALES;
  const scaleActive = isClimbMode ? gsKletterSkala() : gStats.scale;
  document.getElementById('gs-scale-seg').innerHTML = scaleItems.map(([k, l]) =>
    `<button type="button" data-on-click="gsSetScale('${k}')" aria-pressed="${scaleActive === k}" class="flex-1 px-3 py-1.5 rounded-lg font-semibold ${scaleActive === k ? 'seg-an' : 'text-slate-400 hover:text-slate-200'}">${l}</button>`).join('');
  document.getElementById('gs-scale-hint').innerText = (isClimbMode || gsScaleHasData(scInfo)) ? ''
    : `Im Hallenprofil ist keine ${gStats.scale === 'fb' ? 'Fb' : 'V'}-Umrechnung hinterlegt – es werden Level angezeigt.`;

  gsRenderSlider(true);   // aktualisiert auch die Kurzfassung
  gsApplyCollapse();
}

export function gsRenderSlider(rebuild) {
  const track = document.getElementById('gs-level-track');
  if (!track) return;
  const info = gsLevelInfo();
  const lv = info.levels, n = lv.length, w = gsWindow(info);
  let lo = lv.findIndex(x => x >= w.lo);
  let hi = -1; lv.forEach((x, i) => { if (x <= w.hi) hi = i; });
  if (lo < 0) lo = Math.max(n - 1, 0);
  if (hi < 0) hi = 0;
  if (lo > hi) lo = hi;
  gsSliderState = { levels: lv, lo, hi };
  const pct = i => n > 1 ? i / (n - 1) * 100 : 0;
  if (rebuild) {
    document.getElementById('gs-level-ticks').innerHTML = n > 1 && n <= 30
      ? lv.map((_, i) => `<span class="absolute top-1/2 w-1 h-1 rounded-full bg-slate-500" style="left:${pct(i)}%;transform:translate(-50%,-50%)"></span>`).join('') : '';
  }
  document.getElementById('gs-thumb-lo').style.left = pct(lo) + '%';
  document.getElementById('gs-thumb-hi').style.left = pct(hi) + '%';
  const range = document.getElementById('gs-level-range');
  range.style.left = pct(lo) + '%';
  range.style.width = (pct(hi) - pct(lo)) + '%';
  const full = n === 0 || (lo === 0 && hi === n - 1);
  document.getElementById('gs-level-label').innerText = n === 0 ? (gStats.disc === 'climb' ? 'Keine Grade' : 'Keine Level') : full ? (gStats.disc === 'climb' ? 'Alle Grade' : 'Alle Level') : (lo === hi ? gsLabel(info, lv[lo]) : gsSpan(gsLabel(info, lv[lo]), gsLabel(info, lv[hi])));
  document.getElementById('gs-level-first').innerText = n ? gsLabel(info, lv[0]) : '';
  document.getElementById('gs-level-last').innerText = n > 1 ? gsLabel(info, lv[n - 1]) : '';
  track.style.opacity = n < 2 ? '.5' : '1';
  gsUpdateSummary();
}

export function gsIdxFromEvent(e) {
  const n = gsSliderState.levels.length;
  const r = document.getElementById('gs-level-track').getBoundingClientRect();
  if (n < 2 || !r.width) return 0;
  return Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (n - 1));
}

export function gsSliderSet(idx) {
  let { lo, hi, levels } = gsSliderState;
  const before = lo + ':' + hi;
  if (gsDrag === 'lo') { if (idx > hi) { lo = hi; hi = idx; gsDrag = 'hi'; } else lo = idx; }
  else { if (idx < lo) { hi = lo; lo = idx; gsDrag = 'lo'; } else hi = idx; }
  if (lo + ':' + hi === before) return;
  gStats.lo = lo === 0 ? null : levels[lo];
  gStats.hi = hi === levels.length - 1 ? null : levels[hi];
  gsSave();
  gsRenderSlider(false);
  // Alle Sektionen gedrosselt neu zeichnen, damit Ziehen flüssig bleibt
  if (!gsRaf) gsRaf = requestAnimationFrame(() => {
    gsRaf = 0;
    destroyStatCharts();
    gsRenderSections();
  });
}

export function gsSliderDown(e) {
  if (gsSliderState.levels.length < 2) return;
  e.preventDefault();
  e.currentTarget.setPointerCapture(e.pointerId);
  const idx = gsIdxFromEvent(e);
  const dl = Math.abs(idx - gsSliderState.lo), dh = Math.abs(idx - gsSliderState.hi);
  gsDrag = dl < dh ? 'lo' : dh < dl ? 'hi' : (idx <= gsSliderState.lo ? 'lo' : 'hi');
  gsSliderSet(idx);
}
export function gsSliderMove(e) { if (gsDrag) gsSliderSet(gsIdxFromEvent(e)); }
export function gsSliderUp() { gsDrag = null; }

// ---------- Sektion 1A: KPI-Grid ----------
export function gsFmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(uiLocale(), sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

// Höchster Grad; bei Gleichstand zählt der früheste Durchstieg dieses Grades
export function gsPickHighest(list) {
  let best = null;
  list.forEach(r => {
    const n = gsNum(r), ts = getRouteStatusTimestamp(r);
    if (!best || n > best.n || (n === best.n && ts && (!best.ts || ts < best.ts))) best = { r, n, ts };
  });
  return best;
}

// Ganze Prozent, die zusammen genau 100 ergeben (größter Rest); Anteile unter 1 % heißen „< 1 %“ und bekommen
// beim Ausgleich nichts ab (sonst würde aus 1 von 142 Routen „1 %“)
export function gsPercents(counts) {
  const sum = counts.reduce((a, b) => a + b, 0);
  if (!sum) return counts.map(() => '–');
  const raw = counts.map(c => c / sum * 100);
  const out = raw.map(Math.floor);
  let rest = 100 - out.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - out[i], i]).filter(([, i]) => raw[i] >= 1).sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => { if (rest > 0) { out[i]++; rest--; } });
  return out.map((p, i) => raw[i] > 0 && raw[i] < 1 ? '< 1 %' : p + ' %');
}

// Ring als SVG (Umfang 100 → stroke-dasharray = Prozent); segs: [{ n, color }], color ist eine CSS-Farbe.
export function gsDonutSvg(segs, big, small, sum) {
  let at = 0;
  const arcs = sum ? segs.filter(s => s.n > 0).map(s => {
    const len = Math.max(s.n / sum * 100, 0.8);   // winzige Anteile bleiben als Strich sichtbar
    const html = `<circle cx="21" cy="21" r="15.915" fill="none" stroke-width="4.4" stroke-dasharray="${len} ${100 - len}" stroke-dashoffset="${25 - at}" style="stroke:${s.color}"></circle>`;
    at += s.n / sum * 100;
    return html;
  }).join('') : '';
  return `<div class="gs-ring">
        <svg viewBox="2.5 2.5 37 37" aria-hidden="true">
          <circle cx="21" cy="21" r="15.915" fill="none" stroke-width="4.4" class="gs-spur"></circle>${arcs}
        </svg>
        <div><b>${big}</b><span>${small}</span><i class="gc-chevron" aria-hidden="true">›</i></div>
      </div>`;
}

// Kennzahl mit Symbol: kleine Beschriftung, großer Wert (Überblick, Kalender)
export function gsWertHtml(icon, farbe, label, value) {
  return `<div class="gs-wert"><span class="ico-cur gs-wert-ico"${farbe ? ` style="color:${farbe}"` : ''}>${icon}</span><div class="min-w-0">
          <span class="gs-wert-l">${label}</span><b class="gs-wert-z">${value}</b></div></div>`;
}

// Überblick (27.12.2026, Entwurf D der Design-Erkundung): ein Ring mit dem Status aller Routen, daneben Höchster Grad,
// Bester Flash und Flash-Anteil als Zahlen. Jede Route zählt genau einmal, Flash gehört zu „Durchstiegen“.
// Verlauf: Status zählt, wenn er im Zeitraum gesetzt wurde, sonst „Offen“.
export function gsKpiHtml(sc, gemischt = false) {
  const info = sc.info;
  const inRangeOf = st => r => routeStatusOf(r) === st && tsInRange(getRouteStatusTimestamp(r), sc.range);
  const attempted = sc.graded.filter(inRangeOf('attempted'));
  const ids = new Set(sc.routes.map(r => String(r.id)));
  const base = sc.routes.concat(attempted.filter(r => !ids.has(String(r.id))));   // Versuchte zählen immer zur Grundmenge
  const topIds = new Set(sc.tops.map(r => String(r.id))), projIds = new Set(sc.projects.map(r => String(r.id)));
  const attIds = new Set(attempted.map(r => String(r.id)));
  const nTop = base.filter(r => topIds.has(String(r.id))).length;
  const nProj = base.filter(r => projIds.has(String(r.id))).length;
  const nAtt = base.filter(r => attIds.has(String(r.id))).length;
  const nOpen = base.length - nTop - nProj - nAtt;
  const total = sc.tops.length, flashes = sc.flashes.length;

  const pS = gsPercents([nTop, nAtt, nProj, nOpen]);
  const pF = gsPercents([flashes, total - flashes]);
  const M = PIN_STATUS_MARKS;
  const ring = gsDonutSvg([{ n: nTop, color: 'var(--geschafft)' }, { n: nAtt, color: M.attempted.color }, { n: nProj, color: 'var(--proj)' }],
    base.length ? pS[0] : '–', 'geschafft', base.length);
  const rest = (mark, label, pct) => `<span class="inline-flex items-center gap-1.5">${mark}<span>${label}</span> <b>${pct}</b></span>`;
  const best = (icon, farbe, label, p) => gsWertHtml(icon, farbe, label, p ? escapeHtmlText(gsLabel(info, p.n)) : '–');   // nur die gewählte Skala, keine Umrechnung
  const GOLD = 'rgb(var(--gold))';
  // Tippen auf den Ring zeigt die übrigen Anteile (Pfeil im Ring als Hinweis)
  return `<section id="gs-status-kopf" class="kasten-flaeche p-4" aria-label="Routenstatus">
        <div class="gs-ueberblick"><button type="button" class="gs-ring-knopf" data-on-click="gsToggleStatus(this)" aria-expanded="${gsStatusOpen}" aria-controls="gs-rest" title="Alle Anteile anzeigen">${ring}</button><div class="gs-werte">
          ${gemischt ? gsWertHtml('🏆', 'var(--geschafft)', 'Tops', total) : best('🏆', 'var(--geschafft)', 'Höchster Grad', gsPickHighest(sc.tops))}
          ${gemischt ? gsWertHtml('⚡', GOLD, 'Flashes', flashes) : best('⚡', GOLD, 'Bester Flash', gsPickHighest(sc.flashes))}
          ${gsWertHtml('⚡', GOLD, 'Flash-Anteil', total ? pF[0] : '–')}
        </div></div>
        <p id="gs-rest" class="gs-rest${gsStatusOpen ? '' : ' hidden'}">${rest(pinStatusMarkHtml('attempted', 'is-legend'), 'Versucht', pS[1])}${rest(pinStatusMarkHtml('project', 'is-legend'), 'Projekt', pS[2])}${rest('<span class="gs-offen" aria-hidden="true"></span>', 'Offen', pS[3])}</p>
      </section>`;
}
export let gsStatusOpen = false;   // Anteile unter dem Ring auf/zu, nur für diesen Besuch
export function gsToggleStatus(btn) {
  gsStatusOpen = !gsStatusOpen;
  btn.setAttribute('aria-expanded', String(gsStatusOpen));
  document.getElementById('gs-rest')?.classList.toggle('hidden', !gsStatusOpen);
}

// ---------- Sektion 1B: Progressionsverlauf (Granularität folgt dem globalen Zeitraum) ----------
export const GS_GRAN_TXT = { day: 'Tag', week: 'Woche', month: 'Monat', quarter: 'Quartal' };
export const gsGranFor = days => days <= 21 ? 'day' : days <= 150 ? 'week' : days <= 800 ? 'month' : 'quarter';
// Niveau-Linie: Ø der GS_AVG_TOP schwersten Tops je Zeitfenster (ab GS_AVG_MIN Tops). Der Median sprang nur zwischen
// Standard- und Stretch-Grad; ein Ø aller Tops sänke durch eingetragene Aufwärm-Boulder (Nutzer*in, 19.12.2026)
export const GS_AVG_MIN = 3, GS_AVG_TOP = 5;
export function gsBucketStart(ts, g) {
  const d = new Date(ts);
  if (g === 'day') return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (g === 'week') { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  if (g === 'month') return new Date(d.getFullYear(), d.getMonth(), 1);
  return new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1);
}
export function gsBucketNext(d, g) {
  if (g === 'day') return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  if (g === 'week') return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7);
  if (g === 'month') return new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return new Date(d.getFullYear(), d.getMonth() + 3, 1);
}
export function gsBinLabel(d, g) {
  if (g === 'day') return d.toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' });
  if (g === 'week') return `${d.getDate()}.${d.getMonth() + 1}.`;
  if (g === 'month') return d.toLocaleDateString(uiLocale(), { month: 'short', year: '2-digit' });
  return `Q${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`;
}
export function gsBinTitle(d, g) {
  if (g === 'day') return d.toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  if (g === 'week') return `Woche ab ${d.toLocaleDateString(uiLocale(), { day: 'numeric', month: 'long', year: 'numeric' })}`;
  if (g === 'month') return d.toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' });
  return `Quartal ${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`;
}

export function gsProgressionData(sc) {
  const info = sc.info;
  const all = sc.tops.map(r => ({ r, n: gsNum(r), ts: getRouteStatusTimestamp(r) }));
  const dated = all.filter(p => p.ts > 0);
  const first = dated.length ? Math.min(...dated.map(p => p.ts)) : null;
  const startTs = sc.range.start != null ? sc.range.start : first;
  const endTs = sc.range.end != null ? sc.range.end : Date.now();
  if (!dated.length || startTs == null) return { info, bins: [], gran: 'month' };

  const gran = gsGranFor(Math.max(1, (endTs - startTs) / 86400000));
  const bins = [], idx = new Map();
  for (let d = gsBucketStart(startTs, gran); d.getTime() <= endTs; d = gsBucketNext(d, gran)) {
    const b = { k: d.getTime(), label: gsBinLabel(d, gran), title: gsBinTitle(d, gran), items: [] };
    idx.set(b.k, b); bins.push(b);
  }
  dated.forEach(p => { const b = idx.get(gsBucketStart(p.ts, gran).getTime()); if (b) b.items.push(p); });
  // 🚀 Neuer höchster Grad: höher als alle früheren Tops dieser Halle/Disziplin – unabhängig von Zeitraum und
  // Gradbereich, damit „neu“ wirklich erstmals heißt. Ohne frühere Tops (Beginn des Eintragens) keine Markierung.
  const history = gsPool(true).filter(r => isTopStatus(routeStatusOf(r)))
    .map(r => ({ n: gsNum(r), ts: getRouteStatusTimestamp(r) })).filter(p => p.n > 0 && p.ts > 0);
  bins.forEach(b => {
    const lv = b.items.map(p => p.n).sort((a, c) => a - c);
    b.high = lv.length ? lv[lv.length - 1] : null;
    b.avg = lv.length >= GS_AVG_MIN ? Math.round(gsMean(lv.slice(-GS_AVG_TOP)) * 10) / 10 : null;
    const before = history.filter(p => p.ts < b.k);
    const prevMax = before.length ? Math.max(...before.map(p => p.n)) : null;
    b.newBest = b.high != null && prevMax != null && b.high > prevMax ? b.high : null;
  });
  return { info, bins, gran };
}

export function gsProgressionShell(pd) {
  const btn = pd.bins.some(b => b.items.length) ? '<button type="button" id="gs-progress-btn" data-on-click="gsProgressToggle()" aria-expanded="false" class="gs-schalter ico-cur">📋 Routen</button>' : '';
  return gsUCard('Progressionsverlauf', btn, '<div id="gs-progress-body"></div>');
}

export function gsDrawProgression(pd) {
  const body = document.getElementById('gs-progress-body');
  if (!body) return;
  const { info, bins } = pd;
  if (!bins.length) {
    body.innerHTML = statEmpty('Noch keine datierten Durchstiege im gewählten Filter. Sobald du Routen auf der Hallenkarte durchsteigst, entsteht hier dein Verlauf. 📈');
    return;
  }
  const fmtLvl = v => Number.isInteger(v) ? gsLabel(info, v) : gsFmtFrac(info, v);

  if (typeof Chart === 'undefined') {
    body.innerHTML = '<p class="text-[11px] text-slate-400 bg-slate-800 border border-slate-700 rounded-xl px-3 py-2">Diagramme konnten nicht geladen werden (keine Verbindung zu Chart.js) – es wird die Textansicht gezeigt.</p>' +
      `<div class="space-y-1.5 mt-2">${bins.filter(b => b.items.length).map(b => `<div class="flex justify-between text-xs"><span class="text-slate-300">${b.newBest != null ? '🚀 ' : ''}${escapeHtmlText(b.label)}</span><span class="text-slate-400">${b.avg != null ? `Ø schwerste Tops <b class="text-slate-100">${escapeHtmlText(fmtLvl(b.avg))}</b> · ` : ''}höchster <b class="text-slate-100">${escapeHtmlText(fmtLvl(b.high))}</b></span></div>`).join('')}</div>`;
    return;
  }

  gsProgPd = pd;
  const neu = bins.some(b => b.newBest != null);
  body.innerHTML = statChartBox('gs-chart-progress', 270) + `<p class="gs-legende"><span><i></i><span>Ø ${GS_AVG_TOP} schwerste Tops pro ${GS_GRAN_TXT[pd.gran] || 'Woche'}</span></span>${neu ? '<span class="ico-cur">🚀 <span>neuer Bestwert</span></span>' : ''}</p>`
    + '<div id="gs-progress-detail" class="empty:hidden"></div>';

  const dataVals = bins.filter(b => b.items.length);
  // Y-Achse: nur Level, die es im Hallenprofil gibt – eine Stufe Luft nach unten/oben, aber nie darüber hinaus
  const axLv = info.levels;
  const dLo = Math.min(...dataVals.map(b => b.avg ?? b.high)), dHi = Math.max(...dataVals.map(b => b.newBest ?? b.avg ?? b.high));
  let iLo = 0, iHi = axLv.length - 1;
  axLv.forEach((l, i) => { if (l <= dLo) iLo = i; });
  for (let i = axLv.length - 1; i >= 0; i--) { if (axLv[i] >= dHi) iHi = i; }
  let yMin = axLv.length ? axLv[Math.max(0, iLo - 1)] : Math.max(0, Math.floor(dLo) - 1);
  let yMax = axLv.length ? axLv[Math.min(axLv.length - 1, iHi + 1)] : Math.ceil(dHi) + 1;
  yMin = Math.min(yMin, Math.floor(dLo)); yMax = Math.max(yMax, Math.ceil(dHi));   // Daten nie abschneiden
  if (yMin === yMax) { yMin -= 0.5; yMax += 0.5; }
  const avgFill = (c) => {
    const { chart } = c;
    if (!chart.chartArea) return statTok('--ac-400', 0.15);
    const g = chart.ctx.createLinearGradient(0, chart.chartArea.top, 0, chart.chartArea.bottom);
    g.addColorStop(0, statTok('--ac-400', 0.38));
    g.addColorStop(1, statTok('--ac-400', 0.03));
    return g;
  };
  // Rakete auf Höhe des neuen Grads in dessen Zeitfenster
  const rocketPlugin = {
    id: 'gsRockets',
    afterDatasetsDraw(chart) {
      const { ctx, scales: { x, y } } = chart;
      ctx.save();
      // Rakete (js/symbole.js): dunkle Plakette, gefüllt in der Akzentfarbe, 18 px
      const rakete = new Path2D(SYM.rocket), gr = 18;
      bins.forEach((b, i) => {
        if (b.newBest == null) return;
        const cx = x.getPixelForValue(i), cy = y.getPixelForValue(b.newBest) - 14;
        ctx.beginPath(); ctx.arc(cx, cy, gr / 2 + 3, 0, Math.PI * 2); ctx.fillStyle = statTok('--s-900'); ctx.fill();
        ctx.save(); ctx.translate(cx - gr / 2, cy - gr / 2); ctx.scale(gr / 24, gr / 24);
        ctx.fillStyle = STAT_EMERALD;
        ctx.fill(rakete, 'evenodd'); ctx.restore();
      });
      ctx.restore();
    }
  };

  // Gewählter Zeitabschnitt der Routenliste: senkrechte Linie hinter dem Verlauf
  const wahlPlugin = {
    id: 'gsWahl',
    beforeDatasetsDraw(chart) {
      const i = gsProgIndex(); if (i < 0) return;
      const { ctx, chartArea: a, scales: { x } } = chart, cx = x.getPixelForValue(i);
      ctx.save(); ctx.strokeStyle = statTok('--s-400', .7); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, a.top); ctx.lineTo(cx, a.bottom); ctx.stroke(); ctx.restore();
    }
  };
  makeStatChart('gs-chart-progress', {
    type: 'line',
    data: {
      labels: bins.map(b => b.label),
      datasets: [
        // Linie läuft über Zeitfenster ohne genug Tops hinweg (Wunsch der Nutzer*in); echte Werte zeigen die Punkte
        { label: `Ø ${GS_AVG_TOP} schwerste Tops pro ${GS_GRAN_TXT[pd.gran] || 'Woche'}`, data: bins.map(b => b.avg), borderColor: STAT_EMERALD, borderWidth: 2.5, cubicInterpolationMode: 'monotone', spanGaps: true,   // glatt, schwingt nie über die echten Werte hinaus
          fill: 'start', backgroundColor: avgFill, pointRadius: 3.5, pointHoverRadius: 5, pointBackgroundColor: STAT_EMERALD }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: 'index', intersect: false },
      // Tipp in den Verlauf: Routen des nächstgelegenen Zeitfensters mit Tops; nochmal auf dasselbe = schließen
      onClick: (evt, els, chart) => {
        const i = Math.round(chart.scales.x.getValueForPixel(evt.x));
        if (Number.isFinite(i)) gsProgressPick(gsProgNaechster(i), true);
      },
      plugins: {
        legend: { display: false },   // eigene Legende darunter (.gs-legende)
        tooltip: { enabled: false }   // keine Detail-Popups: stören beim Scrollen
      },
      scales: {
        x: { border: { display: false }, grid: { display: false }, ticks: { color: statTok('--s-500'), maxRotation: 0, autoSkip: true } },
        y: { min: yMin, max: yMax, border: { display: false }, grid: { color: STAT_GRID },
             afterBuildTicks: ax => { const t = axLv.filter(l => l >= ax.min && l <= ax.max); if (t.length) ax.ticks = t.map(value => ({ value })); },
             ticks: { color: statTok('--s-500'), autoSkipPadding: 6, callback: v => axLv.includes(v) ? gsLabel(info, v) : '' } }
      }
    },
    plugins: [wahlPlugin, rocketPlugin]
  });
  // Nach dem Neuzeichnen (Filter, Zeitraum) offen lassen: gleicher Abschnitt, sonst der letzte
  if (gsProgWahl != null) gsProgressPick(gsProgIndex() >= 0 ? gsProgIndex() : gsProgNaechster(bins.length));
}

// Routenliste zum Verlauf (27.12.2026): Schalter „Routen“ oben rechts oder Tipp in den Verlauf; Pfeile blättern durch die
// Zeitabschnitte mit Tops. Schließen: Schalter, „Schließen“ unter der Liste oder nochmal auf denselben Abschnitt tippen.
// Die GS_AVG_TOP schwersten bilden die Ø-Linie.
export let gsProgPd = null;
export let gsProgWahl = null;   // Schlüssel (k) des gewählten Zeitabschnitts, null = Liste zu
export const gsProgIndex = () => gsProgWahl == null || !gsProgPd ? -1 : gsProgPd.bins.findIndex(b => b.k === gsProgWahl && b.items.length);
// Abschnitt mit Tops, der i am nächsten liegt (bei Gleichstand der spätere)
export function gsProgNaechster(i) {
  let best = -1;
  gsProgPd.bins.forEach((b, k) => { if (b.items.length && (best < 0 || Math.abs(k - i) <= Math.abs(best - i))) best = k; });
  return best;
}
export function gsProgressToggle() {
  if (gsProgWahl != null) gsProgressClose(); else gsProgressPick(gsProgNaechster(gsProgPd.bins.length));
}
export let gsProgAlle = false;   // Liste ganz ausgeklappt (sonst nur die schwersten)
export function gsProgressAlle() { gsProgAlle = !gsProgAlle; gsProgressZeichnen(); }
export function gsProgressClose() { gsProgWahl = null; gsProgAlle = false; gsProgressZeichnen(); }
export function gsProgressPick(i, umschalten = false) {
  const b = gsProgPd && gsProgPd.bins[i];
  gsProgWahl = !b || (umschalten && b.k === gsProgWahl) ? null : b.k;
  gsProgressZeichnen();
}
export function gsProgressSchritt(d) {
  const { bins } = gsProgPd;
  let i = gsProgIndex() + d;
  while (bins[i] && !bins[i].items.length) i += d;
  if (bins[i]) gsProgressPick(i);
}
export function gsProgressZeichnen() {
  const box = document.getElementById('gs-progress-detail'), btn = document.getElementById('gs-progress-btn');
  if (!box) return;
  const i = gsProgIndex(), b = gsProgPd?.bins[i];
  if (btn) { btn.classList.toggle('an', !!b); btn.setAttribute('aria-expanded', String(!!b)); }
  statCharts['gs-chart-progress']?.draw();
  if (!b) { box.innerHTML = ''; return; }
  const info = gsProgPd.info, da = d => gsProgPd.bins.some((x, k) => x.items.length && (d < 0 ? k < i : k > i));
  const items = b.items.slice().sort((x, y) => y.n - x.n || x.ts - y.ts);
  const head = [`${items.length} ${items.length === 1 ? 'Top' : 'Tops'}`, b.avg != null ? `Ø ${gsFmtLvl(info, b.avg)}` : ''].filter(Boolean).join(' · ');
  // Nur Routenpunkte wie im Logbuch (Nutzer*in 27.12.2026), schwerste zuerst; mehr als zwei Reihen hinter „+ n“
  const platz = 2 * Math.max(4, Math.floor((box.parentElement.clientWidth + 10) / 44));
  const passt = items.length <= platz, sicht = passt || gsProgAlle ? items : items.slice(0, platz - 1);
  const mehr = gsProgAlle ? 'Weniger anzeigen' : 'Alle Routen anzeigen';
  const punkte = sicht.map(p => sessionPunktHtml({ route: p.r, acts: [] }, routeStatusOf(p.r) === 'flashed' ? 'flashed' : 'topped')).join('')
    + (passt ? '' : `<button type="button" data-on-click="gsProgressAlle()" class="lb-punkt" title="${mehr}" aria-label="${mehr}" aria-expanded="${gsProgAlle}"><span class="home-punkt gross mehr-punkt">${gsProgAlle ? '−' : '+' + (items.length - sicht.length)}</span></button>`);
  const pfeil = (d, label, pfad) => `<button type="button" data-on-click="gsProgressSchritt(${d})" aria-label="${label}" class="gs-pfeil"${da(d) ? '' : ' disabled'}><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${pfad}"/></svg></button>`;
  box.innerHTML = `<div class="gs-blaettern">${pfeil(-1, 'Früher', 'M15 5l-7 7 7 7')}
      <p aria-live="polite"><b>${escapeHtmlText(b.title)}</b><span>${escapeHtmlText(head)}</span></p>${pfeil(1, 'Später', 'M9 5l7 7-7 7')}</div>
    <div class="lb-punkte mitte">${punkte}</div>`;
}

// ---------- Gemeinsame Bausteine der Sektionen ----------
export function gsSectionHead(num, title, sub) {
  return `<div class="flex items-start gap-3 pt-2">
        <span class="flex-shrink-0 w-7 h-7 rounded-full bg-emerald-600/20 border border-emerald-500/40 text-emerald-400 text-xs font-bold flex items-center justify-center">${num}</span>
        <div class="min-w-0"><h3 class="text-base font-bold text-slate-100">${title}</h3><p class="text-[11px] text-slate-500">${sub}</p></div>
      </div>`;
}
export function gsCard(title, sub, right, body) {
  return `<section class="kasten-flaeche p-4 space-y-3">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0"><h4 class="gs-titel">${title}</h4>${sub ? `<p class="text-[11px] text-slate-400 mt-0.5">${sub}</p>` : ''}</div>
          ${right ? `<div class="flex-shrink-0">${right}</div>` : ''}
        </div>${body}</section>`;
}
// Karte der persönlichen Statistik: nur Titel, optional Legende/Schalter rechts, Inhalt. Bewusst ohne ⓘ und Unterzeilen
// (Nutzer*in 27.12.2026) – Erklärungen stehen gesammelt in Einstellungen › Anleitung › „Statistik verstehen“.
export function gsUCard(title, right, body) {
  return `<section class="kasten-flaeche p-4 space-y-3">
        <div class="flex items-center justify-between gap-3">
          <h4 class="gs-titel min-w-0">${title}</h4>
          ${right ? `<div class="flex-shrink-0">${right}</div>` : ''}
        </div>${body}</section>`;
}
export function gsSeg(items, active, fn, full) {
  return `<div class="bg-slate-900 border border-slate-700/60 p-0.5 rounded-xl flex gap-0.5 text-[11px] ${full ? 'w-full' : ''}">${items.map(([k, l]) =>
    `<button type="button" data-on-click="${fn}('${k}')" aria-pressed="${active === k}" class="${full ? 'flex-1 ' : ''}px-2.5 py-1.5 rounded-lg font-semibold ${active === k ? 'seg-an' : 'text-slate-400 hover:text-slate-200'}">${l}</button>`).join('')}</div>`;
}
export const gsFmtLvl = (info, v) => Number.isInteger(v) ? gsLabel(info, v) : gsFmtFrac(info, v);
export const gsFmtOff = v => (v > 0.005 ? '+' : v < -0.005 ? '−' : '±') + Math.abs(v).toLocaleString(uiLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const gsMean = a => a.reduce((s, x) => s + x, 0) / a.length;

// Kategorien eines Boulders für die Leistungsstatistik: Wandneigung (Single-Label); Grifftyp und Stil nur aus der Crux
// (beschreibende Merkmale zählen hier nicht – eine Route mit leichtem Aufleger und harten Leisten soll nur die Leisten belegen)
export const GS_INCLINE_MAP = { 'Slab': 'Platte', 'Senkrecht': 'Senkrecht', 'Slight Overhang': 'Überhang', 'Overhang (~45°)': 'Überhang', 'Roof': 'Dach' };
export const GS_INCLINE_ORDER = ['Platte', 'Senkrecht', 'Überhang', 'Dach'];
export const GS_GROUPS = { incline: 'Neigung', hold: 'Grifftyp', style: 'Kletterstil' };
export function gsCats(r, kind) {
  if (kind === 'incline') { const l = inclineList(r.incline).map(v => GS_INCLINE_MAP[v] || v); return l.length ? [l[0]] : []; }
  const prefix = kind === 'hold' ? 'hold:' : 'style:';
  return Array.from(new Set(routeCrux(r).filter(k => k.startsWith(prefix)).map(cruxLabel)));
}
// Grifftyp & Stil beruhen allein auf der Crux. Mit wenigen Crux-Angaben wirkt die Auswertung beliebig und stellt
// auch die übrigen Statistiken in Frage – daher erst ab ausreichender Datenbasis (Nutzer*in, 19.12.2026):
// mind. 75 % der gezählten Routen (Filter + Zählregel, s. gsExpBase) und mind. 20 Routen mit Crux.
// Darunter ausgeblendet; „Trotzdem anzeigen“ (gStats.cruxForce) blendet sie mit Warnung ein. Neigung bleibt immer.
export const GS_CRUX_MIN_SHARE = 0.75, GS_CRUX_MIN_ROUTES = 20;
export function gsCruxCoverage(list) {
  const n = list.filter(r => routeCrux(r).length).length, total = list.length;
  const ok = total > 0 && n >= GS_CRUX_MIN_ROUTES && n / total >= GS_CRUX_MIN_SHARE;
  return { n, total, pct: total ? Math.round(n / total * 100) : 0, ok, shown: ok || !!gStats.cruxForce };
}
export function gsSetCruxForce(on) { gStats.cruxForce = !!on; gsSave(); gsRerenderPart('gs-part-perf', gsRenderPerf(gsScope())); }
// Datenbasis unter „Stärken & Schwächen“: eine dezente Zeile; Erklärung und „Trotzdem anzeigen“/„Ausblenden“
// stecken hinter einem i-Symbol (Nutzer*in, 19.12.2026: der Kasten war zu sperrig)
export function gsCruxBasisHtml(list) {
  const cov = gsCruxCoverage(list);
  if (cov.ok) return '';
  return `<div class="flex items-center justify-between gap-3 text-xs text-slate-400"><span>${cov.shown ? 'Griffe und Stile: noch wenig Daten' : 'Griffe und Stile: zu wenig Crux-Angaben'}</span>
          <button type="button" data-on-click="gsSetCruxForce(${!cov.shown})" class="gs-weiter flex-shrink-0">${cov.shown ? 'Ausblenden' : 'Trotzdem anzeigen'}</button></div>`;
}

// ---------- Sektion 2A: Gradpyramide ----------
// Seit 27.12.2026 (Entwurf D der Design-Erkundung) als HTML-Zeilen: Balkenlänge = Anzahl der Routen im Grad, darin
// Flash (gold) und Top (grün) mit Anteil in Prozent, offen (grau; laufende Projekte zählen als offen), rechts geschafft/gesamt. Vorher waren alle
// Balken gleich lang mit Prozentwert (22.12.2026). Schwerster Grad oben; nur Grade, von denen Routen hängen.
export function gsPyramidRows(sc) {
  const by = new Map();
  const row = n => { if (!by.has(n)) by.set(n, { n, exist: 0, tops: 0, flashes: 0 }); return by.get(n); };
  sc.routes.forEach(r => { row(gsNum(r)).exist++; });
  sc.tops.forEach(r => { row(gsNum(r)).tops++; });
  sc.flashes.forEach(r => { row(gsNum(r)).flashes++; });
  return Array.from(by.values()).map(o => ({ ...o, open: Math.max(0, o.exist - o.tops) })).sort((a, b) => b.n - a.n);   // schwerster Grad oben
}

export function gsRenderPyramid(sc) {
  const rows = gsPyramidRows(sc);
  const word = gsN('Boulder', 'Routen');
  if (!rows.some(r => r.exist)) return { html: gsUCard('Gradpyramide', '', statEmpty(`Keine ${word} im gewählten Filter.`)) };
  const max = Math.max(...rows.map(r => Math.max(r.exist, r.tops)));
  const teil = (cls, n, von) => n > 0 ? `<i class="${cls}" style="width:${(n / max * 100).toFixed(2)}%">${von ? `<em>${Math.round(n / von * 100)} %</em>` : ''}</i>` : '';
  const legende = `<span class="gs-legende">${[['fl', 'Flash'], ['top', 'Top'], ['off', 'Offen']].map(([c, l]) => `<span><i class="${c}"></i>${l}</span>`).join('')}</span>`;
  const zeilen = rows.map(r => `<span class="g">${escapeHtmlText(gsLabel(sc.info, r.n)).replace(/^Level\s+/, '')}</span><span class="b">${teil('fl', r.flashes, r.exist)}${teil('top', r.tops - r.flashes, r.exist)}${teil('off', r.open)}</span><span class="z">${r.tops}/${r.exist}</span>`).join('');
  return { html: gsUCard('Gradpyramide', legende, `<div id="gs-chart-pyramid" class="gs-pyr">${zeilen}</div>`) };
}

// ---------- Leistung gegenüber der Erwartung (Stärken & Schwächen: Radar + Liste) ----------
// Erwartung je Grad = deine Abschlussquote in diesem Grad (über alle gezählten Routen). Je Kategorie:
// (Tops − erwartete Tops) ÷ Routen, in Prozentpunkten – so hebt sich die Gradverteilung der Halle heraus
// (ein Crimp-Top in Level 8 zählt viel, ein Sloper-Top in Level 5 kaum, ein verpasster Level-5-Sloper deutlich negativ).
// Gezählt werden: Tops, versuchte Routen und Projekte – offene Routen erst ab deinem Ø-Top-Grad (abgerundet),
// weil leichte Routen meist nur nicht eingetragen sind. Der Gradbereich-Filter oben übersteuert das.
// Statistik-Analyse 19.12.2026: Radar und Leistungs-Matrix sind zu einer Karte zusammengelegt (die Matrix zeigte
// dieselbe Abweichung noch einmal); ihre Details (Flash-Anteil, Ø Versuche, Projekt-Konversion je Kategorie) sind
// gestrichen – zu wenige Daten bzw. freiwillige Versuchsangaben. Eine Kategorie braucht mind. GS_FEW Routen,
// um im Radar zu erscheinen (vorher 5: ein einziger Top verschob den Wert dann um 20 Punkte).
export const GS_FEW = 10;            // darunter: „wenig Daten“ (grau, nicht im Radar)
export const GS_PERF_MIN_CATS = 3;   // Balken erst ab so vielen Kategorien mit genug Daten
export const GS_PERF_SHOW = 4;       // höchstens so viele stärkste und schwächste Kategorien
export function gsExpBase(sc) {
  const topIds = new Set(sc.tops.map(r => String(r.id)));
  const topNums = sc.tops.map(gsNum).filter(n => n > 0);
  const floor = topNums.length ? Math.floor(gsMean(topNums)) : null;
  const counted = sc.routes.filter(r => {
    const n = gsNum(r);
    if (!(n > 0)) return false;
    if (topIds.has(String(r.id))) return true;
    const st = routeStatusOf(r);
    if (st === 'attempted' || st === 'project') return true;
    return floor != null && n >= floor;
  });
  const per = new Map();
  counted.forEach(r => { const n = gsNum(r), o = per.get(n) || { t: 0, c: 0 }; o.c++; if (topIds.has(String(r.id))) o.t++; per.set(n, o); });
  const expOf = r => { const o = per.get(gsNum(r)); return o && o.c ? o.t / o.c : 0; };
  return { topIds, floor, counted, expOf };
}
// Je Kategorie: Routen (n), Tops (act), erwartete Tops (exp), Abweichung in Prozentpunkten (dev)
export function gsExpStats(kind, base) {
  const map = new Map();
  base.counted.forEach(r => gsCats(r, kind).forEach(c => {
    const o = map.get(c) || { name: c, n: 0, act: 0, exp: 0 };
    o.n++; if (base.topIds.has(String(r.id))) o.act++; o.exp += base.expOf(r);
    map.set(c, o);
  }));
  return Array.from(map.values()).map(o => ({ ...o, dev: (o.act - o.exp) / o.n * 100, few: o.n < GS_FEW }));
}
export const gsInclineRank = name => (GS_INCLINE_ORDER.indexOf(name) + 99) % 99;

// Kategorien je Gruppe (Liste: alle; Radar: nur mit genug Daten, Grifftyp/Stil höchstens 7 je Gruppe)
export const GS_FORCE_MIN = 3;
export function gsPerfData(sc) {
  if (!sc.tops.length) return null;
  const base = gsExpBase(sc);
  const cov = gsCruxCoverage(base.counted);
  const kinds = cov.shown ? ['incline', 'hold', 'style'] : ['incline'];
  // „Trotzdem anzeigen“ (19.12.2026): bei zu wenig Crux-Angaben hätte sonst kaum ein Grifftyp/Stil die
  // 10 Boulder fürs Radar erreicht (es kam nur „Dynamisch“ dazu). Dann zählen Grifftyp/Stil schon ab
  // GS_FORCE_MIN Bouldern mit – im Radar grau als „wenig Daten“ markiert. Darunter wären die Ausschläge reiner Zufall.
  const forced = cov.shown && !cov.ok;
  const groups = [], cats = [];
  kinds.forEach(kind => {
    const all = gsExpStats(kind, base).map(o => ({ ...o, group: GS_GROUPS[kind] }));
    const solid = all.filter(o => !o.few || (forced && kind !== 'incline' && o.n >= GS_FORCE_MIN));
    cats.push(...(kind === 'incline'
      ? solid.sort((a, b) => gsInclineRank(a.name) - gsInclineRank(b.name))
      : solid.sort((a, b) => b.n - a.n).slice(0, 7)));
    // Liste: Stärken oben, Schwächen unten, Kategorien mit wenig Daten ans Ende
    const rows = all.slice().sort((a, b) => (a.few - b.few) || (b.dev - a.dev) || b.n - a.n || a.name.localeCompare(b.name, 'de'));
    if (rows.length) groups.push({ kind, title: GS_GROUPS[kind], rows });
  });
  return { base, groups, cats };
}

export let gsPerfListOpen = false;   // Liste auf/zu, nur für diesen Besuch
export function gsPerfListHtml(pd) {
  if (!pd.groups.length) return '';
  const total = pd.groups.reduce((t, g) => t + g.rows.length, 0);
  const row = o => {
    const clr = Math.round(o.act / o.n * 100);
    return `<div class="py-2 border-t border-slate-700/40 first:border-t-0 space-y-1${o.few ? ' opacity-70' : ''}">
            <div class="flex items-baseline justify-between gap-2">
              <span class="text-xs font-semibold text-slate-100 truncate">${escapeHtmlText(o.name)}${o.few ? ' <span class="text-[10px] font-normal text-slate-500">· wenig Daten</span>' : ''}</span>
              <span class="text-[11px] text-slate-400 flex-shrink-0">${o.act}/${o.n}</span>
            </div>
            <div class="h-1.5 rounded-full bg-slate-700/60 overflow-hidden"><div class="h-full rounded-full bg-emerald-500" style="width:${clr}%"></div></div>
          </div>`;
  };
  return `<details class="border-t konto-linie" ${gsPerfListOpen ? 'open' : ''} data-on-toggle="setGsPerfListOpen(this.open)">
          <summary class="flex items-center justify-between list-none [&::-webkit-details-marker]:hidden cursor-pointer select-none pt-3 text-xs text-slate-300"><span>Alle Kategorien (${total})</span><span class="gc-chevron" aria-hidden="true">›</span></summary>
          <div class="pt-3 space-y-3">
            ${pd.groups.map(g => `<div><p class="text-[10px] uppercase tracking-wide font-semibold text-slate-500 mb-0.5">${escapeHtmlText(g.title)}</p>${g.rows.map(row).join('')}</div>`).join('')}
          </div>
        </details>`;
}

// ---------- Sektion 2B: Stärken & Schwächen ----------
// Seit 27.12.2026 Balken um eine Mittellinie statt Netzdiagramm (brauchte zu viel Erklärung): Mitte = so oft getoppt, wie es deine
// Quote im jeweiligen Grad erwarten lässt; rechts liegt dir, links fällt dir schwerer. Rechenweg unverändert (gsExpStats).
export function gsRenderPerf(sc) {
  const title = 'Stärken & Schwächen';
  const pd = gsPerfData(sc);
  if (!pd) return { html: gsUCard(title, '', statEmpty(`Noch keine durchstiegenen ${gsN('Boulder', 'Routen')} im gewählten Filter.`)) };
  const unten = gsPerfListHtml(pd) + gsCruxBasisHtml(pd.base.counted);
  if (pd.cats.length < GS_PERF_MIN_CATS) return { html: gsUCard(title, '', statEmpty('Noch zu wenig Daten. Trage beim Setzen die Neigung und die 🔥 Crux ein.') + unten) };
  const sorted = pd.cats.slice().sort((a, b) => b.dev - a.dev || a.name.localeCompare(b.name, 'de'));
  const cats = sorted.length > GS_PERF_SHOW * 2 ? sorted.slice(0, GS_PERF_SHOW).concat(sorted.slice(-GS_PERF_SHOW)) : sorted;
  const max = Math.max(20, ...cats.map(c => Math.abs(c.dev)));
  const zeile = c => {
    const w = (Math.abs(c.dev) / max * 50).toFixed(1), plus = c.dev >= 0;
    return `<span class="n">${escapeHtmlText(c.name)}</span><span class="b"><i class="${c.few ? 'few' : plus ? 'plus' : 'minus'}" style="width:${w}%;${plus ? 'left' : 'right'}:50%"></i></span>`;
  };
  return { html: gsUCard(title, '', `<div class="gs-stark"><span></span><span class="k"><span>fällt dir schwerer</span><span>liegt dir</span></span>${cats.map(zeile).join('')}</div>${unten}`) };
}

// ---------- Sektion 3: Sessions & Training ----------
// Datenbasis: Sessions (Datum, Dauer, Gravity). Tops = der Session zugeordnete Routen mit Top/Flash; ohne Zuordnung
// die an diesem Tag in dieser Halle getoppten Karten-Routen. Versuche werden nicht ausgewertet (freiwillige Angabe).
export const GS_DAYS = { de: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'], en: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'] };
export const GS_MONTHS = { de: ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'], en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] };
export const gsLangKey = () => (window.getLang && getLang() === 'en') ? 'en' : 'de';
export const GS_SESS_CAP = 60;
export let gsHeatDays = new Map();

export function gsLevelInWindow(key, sc) {
  const n = parseLevelNumber(key);
  if (n > 0) return n >= sc.window.lo && n <= sc.window.hi;
  return gStats.lo == null && gStats.hi == null;
}

export function gsSessionData(sc) {
  const range = sc.range;
  // an einem Tag getoppte Karten-Routen (Halle + Gradbereich folgen den Filtern)
  const topMap = new Map();
  gsPool(true).forEach(r => {
    if (!isTopStatus(routeStatusOf(r))) return;
    const n = gsNum(r);
    if (!(n > 0 && n >= sc.window.lo && n <= sc.window.hi)) return;
    const ts = getRouteStatusTimestamp(r);
    if (!ts) return;
    const k = `${gsIso(new Date(ts))}|${r.gymName || ''}`;
    if (!topMap.has(k)) topMap.set(k, []);
    topMap.get(k).push(r);
  });

  const used = new Set();
  const sessExtras = loadSessionExtras();
  const list = (sessions || [])
    .filter(s => s && s.date && (gStats.gym === 'ALL' || s.gym === gStats.gym) && sessionDisciplines(s).includes(gStats.disc === 'climb' ? 'climb' : 'boulder') && sessionCountsInStats(s, sessExtras))
    .map(s => {
      const t = Date.parse(`${s.date}T${(s.time || '12:00').slice(0, 5)}:00`);
      return { s, ts: Number.isFinite(t) ? t : Date.parse(`${s.date}T12:00:00`) };
    })
    .filter(x => Number.isFinite(x.ts) && tsInRange(Date.parse(`${x.s.date}T12:00:00`), range))
    .sort((a, b) => a.ts - b.ts)
    .map(({ s, ts }) => {
      // Phase 4: zugeordnete Routen der Session; ohne Zuordnung wie bisher Tops vom selben Tag in derselben Halle
      // Versuche/Fehlversuche werden nicht mehr ausgewertet (freiwillige Angabe, Statistik-Analyse 19.12.2026)
      let tops = 0, flashes = 0, routes = [];
      const key = `${s.date}|${s.gym || ''}`;
      const own = sessionActStats(s, r => { const n = gsNum(r); return n > 0 && n >= sc.window.lo && n <= sc.window.hi && (gStats.disc === 'climb') === routeIsClimb(r); });
      if (own) { tops = own.tops; flashes = own.flashes; routes = own.topRoutes; used.add(key); }
      else if (topMap.has(key) && !used.has(key)) { used.add(key); routes = topMap.get(key); tops = routes.length; flashes = routes.filter(r => routeStatusOf(r) === 'flash').length; }
      const dur = parseInt(s.durationMinutes, 10) || 0;
      return { id: s.id, date: s.date, ts, gym: s.gym || '', dur, tops, flashes, hardest: Math.max(0, ...routes.map(gsNum)), gravity: gravityValue(s.rating) };
    });
  return list;
}

export const gsFmtDur = min => {
  const m = Math.round(min);
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} Std. ${String(r).padStart(2, '0')} Min` : `${r} Min`;
};
export const gsDe1 = v => v.toLocaleString(uiLocale(), { minimumFractionDigits: 0, maximumFractionDigits: 1 });

// ----- 3A: Aktivitäts-Kalender -----
export function gsHeatWindow(list, sc) {
  const today = new Date(); today.setHours(12, 0, 0, 0);
  let end = new Date(today), start;
  const years = Array.from(new Set(list.map(x => +x.date.slice(0, 4)))).sort((a, b) => b - a);
  if (gStats.heatYear !== 'last' && years.includes(+gStats.heatYear)) {
    start = new Date(+gStats.heatYear, 0, 1, 12);
    end = new Date(+gStats.heatYear, 11, 31, 12);
  } else {
    const rs = sc.range.start != null ? new Date(sc.range.start) : (list.length ? new Date(list[0].ts) : new Date(today));
    start = new Date(rs); start.setHours(12, 0, 0, 0);
    const limit = new Date(today); limit.setDate(limit.getDate() - 7 * 52);
    if (start < limit) start = limit;
    // ohne Zeitraumfilter mindestens 12 Wochen zeigen, damit ein neuer Kalender nicht nur aus ein paar Spalten besteht
    const min = new Date(today); min.setDate(min.getDate() - 7 * 11);
    if (sc.range.start == null && start > min) start = min;
    if (sc.range.end != null) { end = new Date(sc.range.end); end.setHours(12, 0, 0, 0); }
  }
  // auf Wochenbeginn (Montag) ausrichten
  const first = new Date(start); first.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  return { first, end, years };
}

// Sessions je Tag zusammenfassen (Statistik-Kalender und Kalender auf der Startseite)
export function heatDayMap(list) {
  const m = new Map();
  list.forEach(x => {
    const e = m.get(x.date) || { n: 0, tops: 0, dur: 0 };
    if (!x.noSession) e.n++;
    e.tops += x.tops; e.dur += x.dur;
    m.set(x.date, e);
  });
  return m;
}

// Feste Stufen statt relativ zum Maximum (19.12.2026): jede Farbe hat eine feste, in der Legende erklärte Bedeutung.
// Stufe 0 = kein Klettertag (dunkelgrau); Stufe 1 = Klettertag ohne Wert (0 Tops bzw. keine Dauer) – helleres Grau:
// als Klettertag erkennbar, wirkt aber am unauffälligsten und klar anders als das erste Grün. Tops: 0 / 1 / 2 / 3 / 4 / 5+.
export const HEAT_SCALES = {
  tops: { title: 'Tops je Tag', level: e => 1 + Math.min(5, e.tops), labels: ['0', '1', '2', '3', '4', '5+'] },
  dur: { title: 'Dauer je Tag', level: e => !e.dur ? 1 : e.dur < 60 ? 2 : e.dur < 90 ? 3 : e.dur < 120 ? 4 : e.dur < 150 ? 5 : 6,
    labels: ['ohne Angabe', '< 1 h', '1 h', '1½ h', '2 h', '2½ h+'] }
};
export function heatShades() { return [statTok('--s-500', 0.18), statTok('--s-400', 0.45), ...[0.32, 0.5, 0.68, 0.85, 1].map(a => statTok('--ac-400', a))]; }

// Kalender-Raster: eine Spalte je Woche (ab Montag)
export function heatGrid(days, first, end, scale, pickFn, cell = 13) {
  const shades = heatShades();
  const lvl = e => e ? scale.level(e) : 0;

  const weeks = [];
  let activeDays = 0, monthLabels = [], lastMonth = -1;
  for (let d = new Date(first), w = 0; d <= end; w++) {
    const col = [];
    for (let i = 0; i < 7; i++) {
      const iso = gsIso(d);
      const inRange = d <= end;
      const e = days.get(iso);
      if (e && inRange) activeDays++;
      col.push({ iso, e, inRange });
      if (i === 0 && d.getMonth() !== lastMonth) { lastMonth = d.getMonth(); monthLabels.push({ w, t: GS_MONTHS[gsLangKey()][d.getMonth()] }); }
      d.setDate(d.getDate() + 1);
    }
    weeks.push(col);
  }
  const CELL = cell, GAP = 3;
  const cells = weeks.map(col => `<div style="display:grid;grid-template-rows:repeat(7,${CELL}px);gap:${GAP}px">${col.map(c => {
    if (!c.inRange) return `<span style="width:${CELL}px;height:${CELL}px"></span>`;
    const t = `${gsIsoDe(c.iso)}${c.e ? ` · ${c.e.tops} Durchstiege${c.e.dur ? ` · ${gsFmtDur(c.e.dur)}` : ''}` : ' · keine Session'}`;
    return `<button type="button" data-on-click="${pickFn}('${c.iso}')" title="${escapeHtmlText(t)}" aria-label="${escapeHtmlText(t)}" style="width:${CELL}px;height:${CELL}px;border-radius:3px;background:${shades[lvl(c.e)]};padding:0;border:0"></button>`;
  }).join('')}</div>`).join('');
  const months = `<div style="position:relative;height:14px;margin-left:24px;width:${weeks.length * (CELL + GAP)}px">${monthLabels.map(m => `<span style="position:absolute;left:${m.w * (CELL + GAP)}px" class="text-[10px] text-slate-500">${m.t}</span>`).join('')}</div>`;
  const dayCol = `<div style="display:grid;grid-template-rows:repeat(7,${CELL}px);gap:${GAP}px;width:20px;margin-right:4px" class="text-[9px] text-slate-500 flex-shrink-0" data-i18n-skip>${GS_DAYS[gsLangKey()].map((n, i) => `<span style="line-height:${CELL}px">${i % 2 === 0 ? n : ''}</span>`).join('')}</div>`;
  const sw = i => `<span style="width:11px;height:11px;border-radius:3px;background:${shades[i]};display:inline-block;flex-shrink:0"></span>`;
  const legend = `<div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-slate-500"><span class="text-slate-400">${scale.title}:</span>${scale.labels.map((l, i) => `<span class="inline-flex items-center gap-1">${sw(i + 1)}${l}</span>`).join('')}</div>`;
  return { grid: `<div style="width:max-content">${months}<div class="flex">${dayCol}<div class="flex" style="gap:${GAP}px">${cells}</div></div></div>`, activeDays, legend };
}

// Feldgröße füllt die Kartenbreite (13–28px): bei kurzem Zeitraum größere Felder statt leerer Fläche.
// Die Breite ist erst nach dem Einfügen bekannt – draw() misst nach und zeichnet bei Bedarf einmal neu.
export let gsHeatCell = 13, gsHeatW = 0;
export const gsHeatCellFor = (w, weeks) => { const avail = w - 24; return avail > 0 ? Math.max(13, Math.min(28, Math.floor(avail / weeks) - 3)) : 13; };

export function gsRenderHeatmap(list, sc) {
  // Schalter Dauer/Tops (19.12.2026). Feste Stufen (HEAT_SCALES): eine Session ohne Tops bzw. ohne Dauer bekommt
  // eine eigene, graue Stufe und bleibt so als Klettertag sichtbar. Keine Legende – die Abstufung soll für sich sprechen.
  const mode = gStats.heatMode === 'tops' ? 'tops' : 'dur';
  const { first, end, years } = gsHeatWindow(list, sc);
  const weeks = Math.floor((end - first) / (7 * 86400000)) + 1;
  gsHeatCell = gsHeatW ? gsHeatCellFor(gsHeatW, weeks) : 13;
  gsHeatDays = heatDayMap(list);
  const { grid, activeDays } = heatGrid(gsHeatDays, first, end, HEAT_SCALES[mode], 'gsHeatPick', gsHeatCell);

  const yearChips = years.length > 1 ? `<div class="flex flex-wrap gap-1.5">${[['last', 'Letzte 12 Mon.'], ...years.map(y => [String(y), String(y)])].map(([k, l]) =>
    `<button type="button" data-on-click="gsSetHeatYear('${k}')" class="text-[11px] font-semibold px-2.5 py-1 rounded-full border ${String(gStats.heatYear) === k ? 'seg-an border-transparent' : 'text-slate-400 border-slate-700/60 hover:text-slate-200'}">${l}</button>`).join('')}</div>` : '';
  const body = !list.length
    ? statEmpty('Noch keine Sessions im gewählten Filter. Trage mit „+ Session“ deine erste Einheit ein. 🧗')
    : `${yearChips}<div id="gs-heat-scroll" class="overflow-x-auto pb-1">${grid}</div>
          <p id="gs-heat-info" class="text-[11px] text-slate-400 min-h-[16px]">${activeDays} Klettertag${activeDays === 1 ? '' : 'e'} </p>
          ${gsTrainingLines(list)}`;
  const right = list.length ? gsSeg([['dur', 'Dauer'], ['tops', 'Tops']], mode, 'gsSetHeatMode') : '';
  return { html: gsUCard('Aktivitäts-Kalender', right, body),
    draw: () => {
      const s = document.getElementById('gs-heat-scroll');
      if (!s) return;
      gsHeatW = s.clientWidth;
      if (gsHeatW && gsHeatCellFor(gsHeatW, weeks) !== gsHeatCell) { gsRerenderHeatmap(); return; }
      s.scrollLeft = s.scrollWidth;
    } };
}
export function gsHeatPick(iso) {
  const el = document.getElementById('gs-heat-info');
  if (!el) return;
  const e = gsHeatDays.get(iso);
  el.innerHTML = e
    ? `<b class="text-slate-100">${gsIsoDe(iso)}</b> · ${e.n} Session${e.n === 1 ? '' : 's'} · ${e.tops} ${e.tops === 1 ? 'Top' : 'Tops'} · ${e.dur ? gsFmtDur(e.dur) : 'ohne Dauer'}`
    : `<b class="text-slate-100">${gsIsoDe(iso)}</b> · keine Session`;
}
// Nur Heatmap bzw. Volumen-Diagramm neu zeichnen, nicht die ganze Statistikseite
export function gsRerenderHeatmap() { const sc = gsScope(); gsRerenderPart('gs-part-heatmap', gsRenderHeatmap(gsSessionData(sc), sc)); }
export function gsSetHeatYear(y) { gStats.heatYear = y; gsSave(); gsRerenderHeatmap(); }
export function gsSetHeatMode(m) { gStats.heatMode = m; gsSave(); gsRerenderHeatmap(); }
// Feldgröße hängt von der Breite ab: bei Größenänderung neu zeichnen (nur wenn der Kalender sichtbar ist)
export let gsHeatResizeT = null;
window.addEventListener('resize', () => {
  clearTimeout(gsHeatResizeT);
  gsHeatResizeT = setTimeout(() => {
    const s = document.getElementById('gs-heat-scroll');
    if (!s || !s.offsetParent || s.clientWidth === gsHeatW) return;
    gsHeatW = s.clientWidth; gsRerenderHeatmap();
  }, 200);
});

// ----- 3B: Tops je Session -----
// Seit 27.12.2026 ruhige Säulen als HTML statt Säulen + Dauer-Linie mit zwei Achsen (Nutzer*in: „altbacken und chaotisch“):
// eine Säule je Session aus Flash (gold) und Top (grün), gestrichelt der Schnitt. Darüber steht die angetippte Session
// (anfangs die letzte) mit schwerster Route, Datum und Dauer; ältere Sessions per Wischen.
export const GS_VOL_H = 150;   // Höhe der höchsten Säule in px
export let gsVolList = [], gsVolInfo = null;
export function gsRenderVolume(list, sc) {
  const shown = gsVolList = list.slice(-GS_SESS_CAP);
  gsVolInfo = gsGemischt() ? null : sc.info;   // verschiedene Skalen: schwerste Route in der Skala ihrer Halle
  if (!shown.length) return { html: gsUCard('Tops je Session', '', statEmpty('Noch keine Sessions im gewählten Filter.')) };
  const max = Math.max(1, ...shown.map(x => x.tops)), px = n => (n / max * GS_VOL_H).toFixed(1);
  const monate = GS_MONTHS[gsLangKey()], last = shown.length - 1;
  const saeulen = shown.map((x, i) => {
    const neuerMonat = !i || shown[i - 1].date.slice(0, 7) !== x.date.slice(0, 7);
    const teile = (x.flashes ? `<i class="fl" style="height:${px(x.flashes)}px"></i>` : '')
      + (x.tops > x.flashes ? `<i class="top" style="height:${px(x.tops - x.flashes)}px"></i>` : '');
    return `<button type="button" class="s" data-on-click="gsVolPick(${i})" aria-pressed="${i === last}" aria-label="${gsIsoDe(x.date)}: ${x.tops} ${x.tops === 1 ? 'Top' : 'Tops'}"><span class="st">${teile || '<i class="leer"></i>'}</span><small>${neuerMonat ? monate[+x.date.slice(5, 7) - 1] : ''}</small></button>`;
  }).join('');
  const schnitt = shown.length > 2 ? `<span class="schnitt" style="--h:${px(gsMean(shown.map(x => x.tops)))}px"></span>` : '';
  const legende = '<span class="gs-legende"><span><i class="fl"></i>Flash</span><span><i class="top"></i>Top</span></span>';
  return { html: gsUCard('Tops je Session', legende, `<div id="gs-vol-info" class="gs-vol-info" aria-live="polite">${gsVolInfoHtml(shown[last])}</div>
          <div id="gs-vol-roll" class="gs-vol-roll"><div class="gs-vol">${schnitt}${saeulen}</div></div>`),
    draw: () => { const el = document.getElementById('gs-vol-roll'); if (el) el.scrollLeft = el.scrollWidth; } };
}
export function gsVolInfoHtml(x) {
  const schwerste = x.hardest > 0 ? `<span><span>Schwerste:</span> <b>${escapeHtmlText(gsLabel(gsVolInfo || gsLevelInfo(x.gym), x.hardest))}</b></span>` : '';
  return `<strong>${x.tops}</strong>
          <span class="l"><span><span>${x.tops === 1 ? 'Top' : 'Tops'}</span>${x.flashes ? ` · <span>${x.flashes} Flash</span>` : ''}</span>${schwerste}</span>
          <span class="r"><span>${gsIsoDe(x.date)}</span><span>${x.dur ? gsFmtDur(x.dur) : 'ohne Dauer'}</span></span>`;
}
export function gsVolPick(i) {
  const x = gsVolList[i], info = document.getElementById('gs-vol-info');
  if (!x || !info) return;
  info.innerHTML = gsVolInfoHtml(x);
  document.querySelectorAll('#gs-vol-roll .s').forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
}

// ----- 3C: Regeneration & Ø Session-Dauer -----
// Seit 20.12.2026 keine eigene Karte mehr, sondern zwei kleine Zeilen unter dem Aktivitäts-Kalender (wie Höchster Grad /
// Beste Flash-Begehung unter „Routenstatus“).
// Regeneration: Median der Ruhetage zwischen zwei Klettertagen. Lücken über GS_REST_MAX_GAP Tagen (Urlaub, Krankheit)
// zählen nicht – sie sind keine Regeneration und würden den Wert sonst stark verzerren (Statistik-Analyse 19.12.2026).
export const GS_REST_MAX_GAP = 14;
export function gsTrainingFigures(list) {
  const days = Array.from(new Set(list.map(x => x.date))).sort();
  const gaps = [];
  for (let i = 1; i < days.length; i++) gaps.push(Math.round((Date.parse(days[i] + 'T12:00:00') - Date.parse(days[i - 1] + 'T12:00:00')) / 86400000) - 1);
  const used = gaps.filter(g => g <= GS_REST_MAX_GAP).sort((a, b) => a - b);
  const mid = Math.floor(used.length / 2);
  const rest = used.length ? (used.length % 2 ? used[mid] : (used[mid - 1] + used[mid]) / 2) : null;
  const durs = list.filter(x => x.dur > 0);
  const avgDur = durs.length ? durs.reduce((a, x) => a + x.dur, 0) / durs.length : null;
  return { days: days.length, gaps: gaps.length, skipped: gaps.length - used.length, rest, avgDur, durCount: durs.length };
}
export function gsTrainingLines(list) {
  const f = gsTrainingFigures(list);
  return `<div class="gs-werte zwei">
          ${gsWertHtml('😴', '', 'Regeneration', f.rest != null ? `${gsDe1(f.rest)} ${Math.abs(f.rest - 1) < 0.05 ? 'Tag' : 'Tage'}` : '–')}
          ${gsWertHtml('⏱', '', 'Ø Session-Dauer', f.avgDur != null ? gsFmtDur(f.avgDur) : '–')}
        </div>`;
}

// Kachel „Ø Gravity“ (N/kg) entfernt (19.12.2026): sagte wenig aus und verwirrte eher. Gravity bleibt an den Sessions.

// „Alle Hallen“ mit verschiedenen Skalen (Nutzer*in 29.12.2026): was mit Graden rechnet, wird ausgeblendet statt gemischt; dort steht
// eine Karte mit den Hallen zum Antippen. Zusammen zählen nur V- mit V-Hallen, Fb- mit Fb-Hallen sowie Level- und Farbhallen, deren
// Grade gleich festgelegt sind (gleiche Namen und Umrechnung; ohne Umrechnung ist die Schwierigkeit unbekannt = verschieden).
export function gsSkalaKennung(gym, routen) {
  const sc = scales[gym], namen = Object.keys(sc?.mapping || {});
  const art = gradSkala(namen.length ? namen : routen.map(r => r.grade), gymHoldColors(gym));
  if (art === 'v' || art === 'fb') return art;
  const norm = v => gsCompactRange(v).toLowerCase();
  const zeilen = namen.map(k => [art === 'farbe' ? k.toLowerCase() : parseLevelNumber(k) || k, norm(sc.mapping[k]), norm(sc.mappingV?.[k])]);
  if (!zeilen.length || zeilen.some(z => !z[1] && !z[2])) return 'halle:' + gym;
  return art + JSON.stringify(zeilen.sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
}
// Hallen der Statistik (meiste Routen zuerst), wenn ihre Skalen nicht zusammenpassen, sonst null. Klettern folgt einer gemeinsamen Tabelle.
export function gsGemischt() {
  if (gStats.gym !== 'ALL' || gStats.disc === 'climb') return null;
  const je = new Map();
  gsPool(gStats.mode !== 'live').forEach(r => { if (r.gymName && gsNum(r) > 0) je.set(r.gymName, (je.get(r.gymName) || []).concat(r)); });
  if (je.size < 2 || new Set([...je].map(([g, l]) => gsSkalaKennung(g, l))).size < 2) return null;
  return [...je].sort((a, b) => b[1].length - a[1].length).map(x => x[0]);
}
export function gsGemischtHtml(gyms) {
  const chips = gyms.filter(g => scales[g]).map(g =>
    `<button type="button" data-i18n-skip data-on-click="gsSetGym(${jsAttrArg(g)})" class="px-3 py-2.5 rounded-xl text-xs font-semibold bg-slate-900 border border-slate-700/60 text-slate-200">${escapeHtmlText(g)}</button>`).join('');
  // Die drei Kennungen sind Sprungziele von Robo (js/robo.js)
  return `<div id="gs-part-pyramid"><div id="gs-progress-body"><div id="gs-part-perf">${gsUCard('Grade je Halle', '',
    `<p class="text-xs text-slate-300">Deine Hallen nutzen verschiedene Skalen. Wähle eine Halle für höchsten Grad, Gradpyramide, Verlauf und Stärken & Schwächen.</p><div class="flex flex-wrap gap-2">${chips}</div>`)}</div></div></div>`;
}

// Alle Karten in einer Liste, ohne Bereichsüberschriften (19.12.2026) – Reihenfolge vom Überblick ins Detail:
// Überblick · Gradpyramide · Wo du kletterst · Ziele · Progressionsverlauf · Aktivitäts-Kalender · Tops je Session ·
// Stärken & Schwächen (27.12.2026, Entwurf D: das Wichtigste zuerst). Jede Karte wird für sich abgesichert:
// scheitert eine, bleiben die anderen sichtbar.
export function gsRenderCards(sc) {
  const el = document.getElementById('gs-cards');
  if (!el) return;
  const safe = (name, fn) => {
    try { return fn(); } catch (e) {
      console.error('Statistik-Karte ' + name + ' fehlgeschlagen', e);
      return { html: '<div class="text-sm opacity-70 p-4">Diese Karte konnte nicht geladen werden.</div>' };
    }
  };
  let pd = null, sess = null;
  const gemischt = gsGemischt();
  const getSess = () => sess || (sess = gsSessionData(sc));
  const parts = [
    safe('Überblick', () => ({ html: gsKpiHtml(sc, !!gemischt) })),
    safe('Gradpyramide', () => gemischt ? { html: gsGemischtHtml(gemischt) } : gsPart('gs-part-pyramid', gsRenderPyramid(sc))),
    safe('Wo du kletterst', () => gsPart('gs-part-spots', gsRenderSpots(sc))),
    safe('Ziele', () => ({ html: '<section id="stats-goals" class="kasten-flaeche p-4 space-y-3"></section>', draw: () => renderStatsGoals() })),   // eigene Ziele
    safe('Trophäen', () => ({ html: '<section id="stats-trophies" class="kasten-flaeche p-4 space-y-3 hidden"></section>', draw: () => renderStatsTrophies() })),
    gemischt ? { html: '' } : safe('Progression', () => { pd = gsProgressionData(sc); return { html: gsProgressionShell(pd), draw: () => gsDrawProgression(pd) }; }),
    safe('Kalender', () => gsPart('gs-part-heatmap', gsRenderHeatmap(getSess(), sc))),
    safe('Tops je Session', () => gsPart('gs-part-volume', gsRenderVolume(getSess(), sc))),
    gemischt ? { html: '' } : safe('Stärken & Schwächen', () => gsPart('gs-part-perf', gsRenderPerf(sc)))
  ];
  el.innerHTML = parts.map(p => p.html).join('');
  parts.forEach(p => { try { if (p.draw) p.draw(); } catch (e) { console.error('Statistik-Diagramm fehlgeschlagen', e); } });
}

// ---------- Kletter-Panel: seilspezifische Kennzahlen (nur im Klettermodus) ----------
export const GS_BELAY = [['toprope', 'Toprope', '#38bdf8'], ['lead', 'Vorstieg', '#f472b6'], ['autobelay', 'Autobelay', '#a78bfa']];
export function gsBarRow(label, value, max, right, color) {
  const w = max > 0 ? Math.round(value / max * 100) : 0;
  return `<div class="space-y-1">
        <div class="flex items-baseline justify-between gap-2 text-xs"><span class="font-semibold text-slate-100 truncate">${label}</span><span class="text-[11px] text-slate-400 flex-shrink-0">${right}</span></div>
        <div class="h-2 rounded-full bg-slate-700/60 overflow-hidden"><div class="h-full rounded-full" style="width:${w}%;background:${color || 'var(--accent)'}"></div></div>
      </div>`;
}
export function gsRenderClimbPanel(sc) {
  const el = document.getElementById('gs-section-climb');
  if (!el) return;
  if (gStats.disc !== 'climb') { el.innerHTML = ''; el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const head = '';   // keine Bereichsüberschrift mehr (19.12.2026)
  const tops = sc.tops;
  if (!tops.length) {
    el.innerHTML = head + gsUCard('Seil-Kennzahlen', '', statEmpty('Noch keine durchstiegenen Kletterrouten im gewählten Filter.'));
    return;
  }
  const cl = r => r.climb || {};
  const pos = v => { const x = parseFloat(v); return Number.isFinite(x) && x > 0 ? x : null; };
  // Statistik-Analyse 19.12.2026: Seillänge, Exen und Umlenker gestrichen (Routeneigenschaften, kein Leistungsmerkmal);
  // ohne Angabe zur Sicherungsart zählt eine Route nicht mehr als Toprope, sondern als „ohne Angabe“
  const belayOf = r => ['toprope', 'lead', 'autobelay'].includes(cl(r).belay) ? cl(r).belay : 'none';
  const withH = tops.filter(r => pos(cl(r).height) != null);
  const avgH = withH.length ? gsMean(withH.map(r => pos(cl(r).height))) : null;
  const sumH = withH.reduce((a, r) => a + pos(cl(r).height), 0);
  const maxH = withH.reduce((b, r) => (!b || pos(cl(r).height) > pos(cl(b).height)) ? r : b, null);
  const fmtM = v => v == null ? '–' : `${gsDe1(v)} m`;
  // ohne erfasste Höhen keine leeren Kacheln
  const grid = withH.length ? gsUCard('Höhenmeter', '', `<div class="gs-werte drei">
        ${gsWertHtml('⛰', '', 'Gesamt', `${Math.round(sumH).toLocaleString(uiLocale())} m`)}
        ${gsWertHtml('📏', '', 'Ø Wand', fmtM(avgH))}
        ${gsWertHtml('🪜', '', 'Höchste', fmtM(pos(cl(maxH).height)))}
      </div>`) : '';

  // Sicherungsarten (Routen ohne Angabe als eigene Zeile, nur wenn es welche gibt)
  const belayKinds = GS_BELAY.filter(([k]) => sc.routes.some(r => belayOf(r) === k)).concat(tops.some(r => belayOf(r) === 'none') ? [['none', 'Ohne Angabe', '#64748b']] : []);
  const maxBelay = Math.max(1, ...belayKinds.map(([k]) => tops.filter(r => belayOf(r) === k).length));
  const belayRows = belayKinds.map(([k, label, color]) => {
    const t = tops.filter(r => belayOf(r) === k);
    const ex = sc.routes.filter(r => belayOf(r) === k).length;
    return gsBarRow(label, t.length, maxBelay, `${t.length}/${ex}`, color);
  }).join('');
  const belayCard = belayKinds.some(([k]) => k !== 'none') ? gsUCard('Sicherungsart', '', `<div class="space-y-3">${belayRows}</div>`) : '';

  // Wandhöhen
  const B = [[0, 10, 'unter 10 m'], [10, 15, '10–15 m'], [15, 20, '15–20 m'], [20, 25, '20–25 m'], [25, Infinity, 'ab 25 m']];
  const hb = B.map(([lo, hi, label]) => ({ label, n: withH.filter(r => { const h = pos(cl(r).height); return h >= lo && h < hi; }).length }));
  const maxHb = Math.max(1, ...hb.map(x => x.n));
  const heightCard = withH.length
    ? gsUCard('Wandhöhen', '', `<div class="space-y-3">${hb.map(x => gsBarRow(x.label, x.n, maxHb, `<b class="text-slate-100">${x.n}</b>`)).join('')}</div>`)
    : '';

  el.innerHTML = head + grid + belayCard + heightCard;
}

export function gsRenderSections() {
  const ids = ['gs-cards', 'gs-section-climb'];
  const clearAll = (msg) => ids.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = msg && id === 'gs-cards'
      ? '<div class="text-sm opacity-70 p-4">' + msg + '</div>' : '';
  });
  let sc;
  try {
    sc = gsScope();
  } catch (e) {
    console.error('gsScope failed', e);
    clearAll('Statistik konnte nicht berechnet werden.');
    return;
  }
  [['gs-cards', gsRenderCards], ['gs-section-climb', gsRenderClimbPanel]].forEach(([id, fn]) => {
    try {
      fn(sc);
    } catch (e) {
      console.error('Statistik-Sektion ' + id + ' fehlgeschlagen', e);
      const el = document.getElementById(id);
      if (el) el.innerHTML = '<div class="text-sm opacity-70 p-4">Dieser Bereich konnte nicht geladen werden.</div>';
    }
  });
}

export function renderStatsOverview() {
  gsRenderPanel();
  gsRenderSections();
  renderCommunityStats();
  gsRenderBasis();
  // Hallenadmin-Ansicht: auch Kletter-Panel und Datenbasis der persönlichen Statistik ausblenden
  // (Filter und Statistik-Karten blendet die Rollenumschaltung aus, die Community-Statistik prüft es selbst)
  const adminView = partnerUiRole === 'hall_admin';
  if (adminView) document.getElementById('gs-section-climb')?.classList.add('hidden');
  document.getElementById('gs-section-basis')?.classList.toggle('hidden', adminView);
}

// ---------- Datenbasis: auf wie vielen Routen (je Halle) die Statistik gerade beruht ----------
// Zugeklappt ganz unten; folgt allen Filtern oben. Auf/zu wird nur für diesen Besuch gemerkt.
export let gsBasisOpen = false;
// Lucide „database“ (ISC-Lizenz), inline in der Akzentfarbe
export const DATABASE_ICON_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="flex-shrink-0">${symPfad('daten')}</svg>`;
export function gsRenderBasis() {
  const box = document.getElementById('gs-section-basis');
  if (!box) return;
  const sc = gsScope();
  const fmt = n => n.toLocaleString(uiLocale());
  const word = gsN('Boulder', 'Routen');

  // Je Halle: berücksichtigte Routen, davon aktuell/abgebaut, Tops im Zeitraum
  const byGym = new Map();
  const gymRow = g => { if (!byGym.has(g)) byGym.set(g, { g, routes: 0, current: 0, archived: 0, tops: 0 }); return byGym.get(g); };
  sc.routes.forEach(r => { const o = gymRow(r.gymName || '–'); o.routes++; if (r.archivedAt) o.archived++; else o.current++; });
  sc.tops.forEach(r => { gymRow(r.gymName || '–').tops++; });
  const rows = Array.from(byGym.values()).sort((a, b) => b.routes - a.routes || a.g.localeCompare(b.g, 'de'));
  const max = Math.max(1, ...rows.map(o => o.routes));
  const total = rows.reduce((t, o) => ({ routes: t.routes + o.routes, current: t.current + o.current, archived: t.archived + o.archived, tops: t.tops + o.tops }), { routes: 0, current: 0, archived: 0, tops: 0 });

  // Nicht berücksichtigt (gleiche Filter): ausgeblendet, vor einem Aktivitätsreset, außerhalb des Zeitraums
  const w = sc.window, seen = new Set();
  const all = (sc.live ? mapRoutes : mapRoutes.concat(archivedRoutes)).filter(r => {
    const id = String(r.id), n = gsNum(r);
    if (seen.has(id)) return false;
    seen.add(id);
    return routeIsClimb(r) === (gStats.disc === 'climb') && (gStats.gym === 'ALL' || r.gymName === gStats.gym) && n > 0 && n >= w.lo && n <= w.hi;
  });
  const nHidden = all.filter(r => r.interaction?.hiddenInStats).length;
  const nJoin = all.filter(r => !r.interaction?.hiddenInStats && routeBeforeCommunityJoin(r)).length;
  const nReset = all.filter(r => !r.interaction?.hiddenInStats && !routeBeforeCommunityJoin(r) && !routeCountsInStats(r)).length;
  const nOutside = sc.graded.length - sc.inRange.length;
  const nInactive = sc.inRange.length - sc.routes.length;
  const excluded = [
    nOutside ? `${fmt(nOutside)} nicht im Zeitraum gehangen` : '',
    nInactive ? `${fmt(nInactive)} in Pausen bzw. inaktiven Zeiten` : '',
    nHidden ? `${fmt(nHidden)} ausgeblendet` : '',
    nReset ? `${fmt(nReset)} vor Neustart` : '',
    nJoin ? `${fmt(nJoin)} vor deinem Community-Beitritt abgebaut` : ''
  ].filter(Boolean);

  const basisNote = sc.live ? `${word}, die gerade in der Halle hängen.`
    : (sc.range.mode === 'ALL' ? `Alle bekannten ${word} (aktuell und abgebaut)` : `${word}, die im Zeitraum hingen (Schraub- bis Abbaudatum)`)
      + `, aus deinen aktiven Zeiten (±${ACTIVE_WINDOW_DAYS} Tage um deine Besuche, ohne Pausen; mind. ${ACTIVE_MIN_OVERLAP_DAYS} Tage Überschneidung) · Tops ${sc.range.mode === 'ALL' ? 'gesamt' : 'im Zeitraum'}.`;
  const gymIcon = g => scales[g]?.isPartner ? partnerIconHtml() : scales[g]?.isCommunity ? communityIconHtml() : '';
  const cell = 'w-12 text-right tabular-nums flex-shrink-0';
  const split = 'hidden sm:block w-24 text-right tabular-nums flex-shrink-0';
  const bar = 'hidden min-[380px]:block w-16 sm:w-28 h-1.5 rounded-full bg-slate-700/70 overflow-hidden flex-shrink-0';
  const rowHtml = o => `<div class="flex items-center gap-3 py-1.5">
          <span class="flex-1 min-w-0 flex items-center gap-1.5 text-slate-200"><span class="truncate">${escapeHtmlText(o.g)}</span>${gymIcon(o.g)}</span>
          <span class="${bar}"><span class="block h-full rounded-full bg-emerald-500/80" style="width:${Math.round(o.routes / max * 100)}%"></span></span>
          <span class="${cell} font-semibold text-slate-100">${fmt(o.routes)}</span>
          <span class="${split} text-slate-400">${fmt(o.current)} / ${fmt(o.archived)}</span>
          <span class="${cell} top-farbe">${fmt(o.tops)}</span>
        </div>`;

  box.innerHTML = `<div class="border-y konto-linie gs-basis"><details class="guide-item" ${gsBasisOpen ? 'open' : ''} data-on-toggle="setGsBasisOpen(this.open)">
        <summary><span class="flex items-center gap-2 text-sm text-slate-200">${DATABASE_ICON_SVG}<span>Datenbasis: ${fmt(total.routes)} ${word} in ${rows.length} ${rows.length === 1 ? 'Halle' : 'Hallen'}</span></span><span class="gc-chevron" aria-hidden="true">›</span></summary>
        <div class="pb-4 space-y-3 text-xs">
          <p class="text-[11px] text-slate-500">Bezieht sich auf: ${escapeHtmlText(gsSummaryText())}<br>${escapeHtmlText(basisNote)}</p>
          ${rows.length ? `<div class="divide-y divide-slate-700/50">
            <div class="flex items-center gap-3 pb-1.5 text-[10px] uppercase tracking-wide font-semibold text-slate-500">
              <span class="flex-1">Halle</span><span class="${bar.replace(' h-1.5 rounded-full bg-slate-700/70 overflow-hidden', '')}"></span>
              <span class="${cell}">${word}</span><span class="${split}">aktuell / abgebaut</span><span class="${cell}">Tops</span>
            </div>
            ${rows.map(rowHtml).join('')}
            ${rows.length > 1 ? `<div class="flex items-center gap-3 pt-2 font-semibold">
              <span class="flex-1 text-slate-300">Gesamt</span><span class="${bar.replace(' h-1.5 rounded-full bg-slate-700/70 overflow-hidden', '')}"></span>
              <span class="${cell} text-slate-100">${fmt(total.routes)}</span>
              <span class="${split} text-slate-400">${fmt(total.current)} / ${fmt(total.archived)}</span>
              <span class="${cell} text-slate-100">${fmt(total.tops)}</span>
            </div>` : ''}
          </div>` : `<p class="text-slate-500">Keine ${word} im gewählten Filter.</p>`}
          ${excluded.length ? `<p class="text-[11px] text-slate-500">Nicht berücksichtigt: ${excluded.join(' · ')}</p>` : ''}
          <p class="text-[11px] text-slate-500">Einträge ansehen, ausblenden oder löschen:
            <button type="button" data-on-click="openActivityData()" class="font-semibold text-emerald-400 hover:text-emerald-300 underline underline-offset-2">Meine Aktivitätsdaten →</button></p>
        </div>
      </details></div>`;
}

// ---------- Gemeinsame Community-Statistik („Wie stark seid ihr zusammen?“) ----------
// Nur zusammengerechnete Werte aller Mitglieder (community_stats(), supabase_community_stats.sql) – bewusst kein Vergleich
// einzelner Personen. Bezieht sich immer auf die Community-Hallen, unabhängig von Hallen-, Zeitraum- und Gradfilter.
export const COMMUNITY_STATS_TTL = 60000;

export async function renderCommunityStats(force = false) {
  const box = document.getElementById('gs-section-community');
  if (!box) return;
  // Nur in der Nutzer*innen-Ansicht – nicht in der Hallenadmin- oder Personal-Ansicht
  if (!currentAuthUser || !acceptedCommunities().length || partnerUiRole !== 'user') { box.classList.add('hidden'); box.innerHTML = ''; return; }
  box.classList.remove('hidden');
  const fresh = communityStatsCache.data && Date.now() - communityStatsCache.at < COMMUNITY_STATS_TTL;
  if (!fresh || force) {
    if (!communityStatsCache.data) box.innerHTML = statSection(`<span class="inline-flex items-center gap-1.5">${communityIconHtml()} Gemeinsam stark</span>`, '', '<p class="text-xs text-slate-500 py-2">Wird geladen …</p>');
    const { data, error } = await supabaseClient.rpc('community_stats');
    assignCommunityStatsCache({ at: Date.now(), data: error ? null : (Array.isArray(data) ? data : []), error: error ? error.message : null });
    if (currentTab !== 'stats') return;
  }
  if (communityStatsCache.error) {
    const m = communityStatsCache.error;
    box.innerHTML = statSection(`<span class="inline-flex items-center gap-1.5">${communityIconHtml()} Gemeinsam stark</span>`, '',
      `<p class="text-xs text-slate-400">${/could not find the function|schema cache|does not exist/i.test(m)
        ? 'Die gemeinsame Statistik ist noch nicht eingerichtet – bitte supabase_community_stats.sql im SQL-Editor ausführen.'
        : 'Die gemeinsame Statistik konnte nicht geladen werden: ' + escapeHtmlText(m)}</p>`);
    return;
  }
  box.innerHTML = (communityStatsCache.data || []).map(communityStatsHtml).join('');
}

// „Gemeinsam stark“ ausklappbar, standardmäßig eingeklappt (19.12.2026). Aufgeklappte Karten bleiben es nur
// für diesen Besuch (Neuzeichnen nach Filterwechsel o. Ä. klappt sie nicht wieder zu).
export const communityStatsOpen = new Set();
export function communityStatsFold(key, title, sub, body) {
  return `<details class="group border-t konto-linie" data-key="${escapeHtmlText(key)}" ${communityStatsOpen.has(key) ? 'open' : ''}
          data-on-toggle="setCommunityStatsOpen(this.dataset.key, this.open)">
        <summary class="flex cursor-pointer list-none items-center justify-between gap-3 py-3 [&::-webkit-details-marker]:hidden">
          <div class="min-w-0">
            <h4 class="gs-titel">${title}</h4>
            ${sub ? `<p class="text-[11px] text-slate-400 mt-0.5">${sub}</p>` : ''}
          </div>
          <span class="flex-shrink-0 text-slate-400 transition group-open:rotate-90" aria-hidden="true">›</span>
        </summary>
        <div class="pb-4 space-y-3">${body}</div>
      </details>`;
}

export function communityStatsHtml(c) {
  const key = String(c.id ?? c.name ?? '');
  const fmt = (n, d = 0) => Number(n).toLocaleString(uiLocale(), { minimumFractionDigits: d, maximumFractionDigits: d });
  // Grad-Verteilung der Boulder-Durchstiege -> Ø und Höchstwert (Level-Zahl)
  const byLevel = new Map();
  Object.entries(c.boulder_grades || {}).forEach(([grade, n]) => {
    const lv = parseLevelNumber(grade);
    if (lv > 0) byLevel.set(lv, (byLevel.get(lv) || 0) + Number(n));
  });
  // Level, V- und Fb-Grade lassen sich nicht mitteln: Ø und Höchstwert gelten für die Skala mit den meisten Tops
  const jeArt = {};
  byLevel.forEach((n, lv) => { jeArt[gradArt(lv)] = (jeArt[gradArt(lv)] || 0) + n; });
  const art = Object.keys(jeArt).sort((a, b) => jeArt[b] - jeArt[a])[0], gleiche = [...byLevel].filter(([lv]) => gradArt(lv) === art);
  const gradedTops = jeArt[art] || 0;
  const avg = gradedTops ? gleiche.reduce((s, [lv, n]) => s + lv * n, 0) / gradedTops : 0;
  const maxLv = gleiche.length ? Math.max(...gleiche.map(([lv]) => lv)) : 0;
  const share = c.active_routes ? Math.round(c.active_routes_topped / c.active_routes * 100) : 0;
  const counted = Number(c.members) - Number(c.hidden_members || 0);

  const title = `<span class="inline-flex items-center gap-1.5">${communityIconHtml()} Gemeinsam stark: ${escapeHtmlText(c.name)}</span>`;
  const sub = `${counted} ${counted === 1 ? 'Mitglied' : 'Mitglieder zusammen'}`;
  if (!Number(c.tops) && !Number(c.projects)) {
    return communityStatsFold(key, title, sub, '<p class="text-xs text-slate-400 leading-relaxed">Noch keine gemeinsamen Durchstiege – der erste Top zählt für euch alle! 💪</p>');
  }

  const tiles = statKpiGrid([
    statKpiTile('Gemeinsame Tops', fmt(c.tops), Number(c.flashes) ? `davon ${fmt(c.flashes)} Flash` : 'ihr alle zusammen'),
    statKpiTile('Ø Schwierigkeit', !gradedTops ? '–' : art === 'level' ? `Level ${fmt(avg, 1)}` : `≈ ${gradName(Math.round(avg))}`, gradedTops ? 'über alle Boulder-Tops' : 'noch keine Boulder-Tops'),
    statKpiTile('Halle erobert', c.active_routes ? `${share} %` : '–', c.active_routes ? `${fmt(c.active_routes_topped)} von ${fmt(c.active_routes)} aktuellen Routen` : 'noch keine Routen'),
    statKpiTile('Letzte 30 Tage', fmt(c.tops_30d), Number(c.tops_30d) === 1 ? 'Top' : 'Tops')
  ]);

  // Verteilung der Tops je Level als ruhige Balken im Top-Grün (wie im Freundesprofil)
  const maxN = Math.max(1, ...byLevel.values());
  const bars = byLevel.size ? `<div class="space-y-1.5">
          <p class="text-[10px] uppercase tracking-wide font-semibold text-slate-500">So verteilen sich eure Tops</p>
          ${[...byLevel].sort((a, b) => a[0] - b[0]).map(([lv, n]) => `
            <div class="flex items-center gap-2 text-[11px]">
              <span class="w-14 flex-shrink-0 text-slate-400">${gradName(lv)}</span>
              <span class="flex-1 h-2 rounded-full bg-slate-700/50 overflow-hidden"><span class="block h-full rounded-full" style="width:${Math.max(4, Math.round(n / maxN * 100))}%;background:var(--top)"></span></span>
              <span class="w-8 text-right tabular-nums text-slate-300">${fmt(n)}</span>
            </div>`).join('')}
        </div>` : '';

  const facts = [
    maxLv ? `🚀 Höchster gemeinsamer Durchstieg: <b class="text-slate-200">${gradName(maxLv)}</b>` : '',
    Number(c.projects) ? `<span class="proj-farbe">🎯</span> <b class="text-slate-200">${fmt(c.projects)}</b> laufende ${Number(c.projects) === 1 ? 'Projekt' : 'Projekte'} in der Community` : '',
    `🔥 <b class="text-slate-200">${fmt(c.active_members_30d)} von ${fmt(counted)}</b> ${counted === 1 ? 'Mitglied war' : 'Mitgliedern waren'} in den letzten 30 Tagen aktiv`,
    Number(c.climb_tops) ? `🧗 Dazu <b class="text-slate-200">${fmt(c.climb_tops)}</b> geschaffte Kletterrouten` : ''
  ].filter(Boolean).map(t => `<li>${t}</li>`).join('');
  const note = Number(c.hidden_members)
    ? `<p class="text-[10px] text-slate-500">${fmt(c.hidden_members)} ${Number(c.hidden_members) === 1 ? 'Mitglied teilt' : 'Mitglieder teilen'} keine Statistik und ${Number(c.hidden_members) === 1 ? 'ist' : 'sind'} nicht eingerechnet.</p>` : '';

  return communityStatsFold(key, title, sub, `${tiles}${bars}<ul class="space-y-1 text-xs text-slate-400">${facts}</ul>${note}`);
}

// ---------- Einstieg ----------
export let statsRenderNr = 0;   // zählt fertige Aufbauten (0 = Statistik noch nie gezeigt)
export function renderStatsAll() {
  if (typeof currentTab === 'undefined' || currentTab !== 'stats') return;
  destroyStatCharts();
  renderStatsOverview();
  if (partnerUiRole === 'hall_admin') renderPartnerAdminStats();
  statsRenderNr++;
}
// Reiterwechsel zur Statistik: erst den Reiter zeigen (mit dem Stand vom letzten Besuch), dann neu aufbauen. Der Aufbau
// aller Diagramme dauert am Handy 150–250 ms – vorher blieb so lange der alte Reiter stehen. Beim ersten Besuch sofort
// (sonst bliebe die Seite kurz leer).
export function renderStatsBeimWechsel() {
  if (!statsRenderNr) { renderStatsAll(); return; }
  const nr = statsRenderNr;
  requestAnimationFrame(() => setTimeout(() => { if (statsRenderNr === nr) renderStatsAll(); }, 0));   // nach dem Malen
}

export function useStatCharts() {
  return statsDisplayMode === 'chart' && typeof Chart !== 'undefined';
}

export function statChartFallbackNote() {
  return (statsDisplayMode === 'chart' && typeof Chart === 'undefined')
    ? `<p class="text-[11px] text-slate-400 bg-slate-800 border border-slate-700 rounded-xl px-3 py-2">Diagramme konnten nicht geladen werden (keine Verbindung zu Chart.js) – es wird die Textansicht gezeigt.</p>` : '';
}

// ---------- PROJEKTE ----------
export function getProjectRecords(range, allGyms = false) {
  const out = [];
  (allGyms ? mapRoutes.concat(archivedRoutes).filter(r => !routeIsClimb(r) && routeCountsInStats(r)) : statsGymRoutes()).forEach(r => {
    const i = r.interaction || {};
    const st = routeStatusOf(r);
    const pAt = i.projectAt ? Date.parse(i.projectAt) : 0;
    const tAt = i.toppedAt ? Date.parse(i.toppedAt) : 0;
    const attempts = i.attempts > 0 ? i.attempts : null;
    if (st === 'project') {
      if (r.archivedAt) return;   // entfernte Projekt-Routen sind nicht mehr aktiv
      const ts = pAt || getRouteStatusTimestamp(r);
      if (allGyms || tsInRange(ts, range)) out.push({ r, kind: 'active', start: pAt, end: 0, attempts, days: pAt ? Math.max(1, Math.ceil((Date.now() - pAt) / 86400000)) : null });
    } else if (st === 'topped' && pAt) {
      if (allGyms || tsInRange(tAt || pAt, range)) out.push({ r, kind: 'done', start: pAt, end: tAt, attempts, days: tAt ? Math.max(1, Math.ceil((tAt - pAt) / 86400000)) : null });
    }
  });
  return out;
}

// Timer: wann ein aktives Projekt voraussichtlich abläuft (Umschraubzyklus der Halle)
export function projectTimerBadge(r) {
  const days = r && r.setDate ? getDaysUntilReset(r.setDate, r.gymName) : null;
  if (days === null) return '';
  const cls = days <= 0 ? 'text-slate-400' : days <= 3 ? 'text-red-400' : days <= PROJECT_COUNTDOWN_DAYS ? 'proj-farbe' : 'text-slate-300';
  return `<span class="block text-xs font-bold mt-0.5 ${cls}">${days > 0 ? `noch ${days} ${days === 1 ? 'Tag' : 'Tage'}` : zyklusVorbei(days) ? haengtSchon(r.setDate) : 'wohl diese Woche weg'}</span>`;
}
// Eigener Projektname (nur für dich sichtbar). Bewusst nur in eigenen Ansichten verwenden – nie in Feed, Challenges oder geteilten Daten.
export function ownProjectName(r) { return (r && privateRouteNames[String(r.id)]) || ''; }
export function ownRouteLabel(r) { return ownProjectName(r) || routeLabel(r); }
export function routeNamesTableMissing(err) { return /route_private_names|relation|schema cache|does not exist/i.test(err?.message || ''); }

export function projectRowHtml(x) {
  const colorHex = holdColorBg(x.r.holdColor);
  const isLight = holdColorIsLight(x.r.holdColor);
  const cleanGrade = x.r.grade ? gradKurz(x.r.grade) : '?';
  const hallen = new Set(mapRoutes.map(r => r.gymName)).size > 1;
  const n = parseInt(x.attempts, 10);
  const info = [x.r.sectorName || '', hallen ? x.r.gymName : ''].filter(Boolean).map(t => `<span data-i18n-skip>${escapeHtmlText(t)}</span>`)
    .concat(n > 0 ? [`<span>${n} ${n === 1 ? 'Versuch' : 'Versuche'}</span>`] : [], x.kind === 'done' && x.days != null ? [`<span>${x.days} ${x.days === 1 ? 'Tag' : 'Tage'}</span>`] : []).join(' · ');
  const own = ownProjectName(x.r);
  const id = escapeHtmlText(String(x.r.id));
  const ink = isLight ? '#1c1c1e' : '#ffffff';
  const dot = `<span class="home-punkt gross" style="background:${colorHex};border-color:${ink};color:${ink}${cleanGrade.length > 2 ? ';font-size:10px' : ''}">${escapeHtmlText(cleanGrade)}</span>`;
  if (projectNameEditId === String(x.r.id)) {
    return `<div class="flex items-center gap-2 py-2.5">
              ${dot}
              <input id="pn-input" type="text" maxlength="60" value="${escapeHtmlText(own)}" placeholder="Nur für dich sichtbar"
                data-on-keydown="projectNameKey(event, '${id}')"
                class="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-base text-slate-100 focus:outline-none focus:border-slate-500">
              <button type="button" data-on-click="saveProjectName('${id}')" class="rund-knopf" title="Speichern" aria-label="Speichern">✓</button>
              <button type="button" data-on-click="cancelProjectName()" class="rund-knopf" title="Abbrechen" aria-label="Abbrechen">✕</button>
            </div>`;
  }
  return `<div class="flex items-center gap-1">
          <button data-on-click="openMapInteractionModal('${x.r.id}')" class="flex-1 min-w-0 flex items-center gap-3 py-3 text-left">
            ${dot}
            <span class="flex-1 min-w-0">
              <b class="block text-sm text-slate-100 leading-snug [overflow-wrap:anywhere]">${escapeHtmlText(own || routeLabel(x.r))}</b>
              <span class="block text-xs text-slate-400 leading-snug mt-0.5">${info}</span>
              ${x.kind === 'active' ? projectTimerBadge(x.r) : ''}
            </span>
          </button>
          <button type="button" data-on-click="editProjectName('${id}')" class="rund-knopf leise" title="Eigenen Namen vergeben" aria-label="Eigenen Namen vergeben">✏️</button>
        </div>`;
}
export function editProjectName(id) {
  assignProjectNameEditId(String(id));
  renderLogbookProjects();
  const el = document.getElementById('pn-input');
  if (el) { el.focus(); el.select(); }
}
export function cancelProjectName() {
  assignProjectNameEditId(null);
  renderLogbookProjects();
}
export async function saveProjectName(id) {
  const el = document.getElementById('pn-input');
  if (!el) return;
  if (!await setPrivateRouteName(id, el.value)) return;
  assignProjectNameEditId(null);
  renderLogbookProjects();
  renderHome();
}
// Eigener Name einer Route (jede Route, jede Rolle) – nur für dich; leer = offizieller Name gilt wieder
export async function setPrivateRouteName(id, raw) {
  const name = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  const key = String(id);
  if ((privateRouteNames[key] || '') === name) return true;
  if (currentAuthUser) {
    const tbl = supabaseClient.from('route_private_names');
    const { error } = name
      ? await tbl.upsert({ user_id: currentAuthUser.id, route_id: id, name, updated_at: new Date().toISOString() }, { onConflict: 'user_id,route_id' })
      : await tbl.delete().eq('user_id', currentAuthUser.id).eq('route_id', id);
    if (error) {
      if (routeNamesTableMissing(error)) assignRouteNamesDbMissing(true);
      alert(routeNamesDbMissing ? 'Eigene Projektnamen brauchen noch eine Erweiterung der Datenbank. Bitte supabase_project_names.sql im Supabase SQL-Editor ausführen.' : 'Projektname konnte nicht gespeichert werden: ' + error.message);
      return false;
    }
  }
  if (name) privateRouteNames[key] = name; else delete privateRouteNames[key];
  if (!currentAuthUser) saveStorage('boulder_route_names', privateRouteNames);
  return true;
}
// Routen-Popup: Kopf = Grad (+ eigener Name) auf der Grifffarbe, Stift oben rechts zum Umbenennen;
// der offizielle Name steht dann im Info-Kasten
export const MRI_PENCIL_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symPfad('pencil')}</svg>`;
export function mriRenderOwnName(route) {
  if (!route) return;
  const own = ownProjectName(route), id = escapeHtmlText(String(route.id));
  const colorName = holdColorLabel(route.holdColor);
  const title = document.getElementById('mri-title');
  title?.classList.toggle('lang', routeIsClimb(route) && climbGradeShort(route).length > 9);
  if (title) title.innerHTML = `<span>${escapeHtmlText(routeIsClimb(route) ? climbGradeShort(route) : route.grade)}</span>`
    + `<span class="sr-only">Grifffarbe ${escapeHtmlText(colorName)}</span>` + (own ? `<small>${escapeHtmlText(own)}</small>` : '');
  const text = own ? 'Eigenen Namen ändern (nur für dich sichtbar)' : 'Eigenen Namen vergeben (nur für dich sichtbar)';
  const stift = document.getElementById('mri-name-btn');
  if (stift) stift.innerHTML = `<button type="button" data-on-click="editOwnRouteName('${id}')" class="rk-knopf" title="${text}" aria-label="${text}">${MRI_PENCIL_SVG}</button>`;
  const box = document.getElementById('mri-own-name');
  if (!box) return;
  box.innerHTML = own
    ? `<p class="text-slate-400 [overflow-wrap:anywhere]">Offizieller Name: <b class="text-slate-200">${escapeHtmlText(routeDisplayName(route))}</b></p>`
    : (route.name ? `<p class="font-semibold text-slate-200 [overflow-wrap:anywhere]">"${escapeHtmlText(route.name)}"</p>` : '');
  const details = document.getElementById('mri-details-box');
  if (details) details.classList.toggle('hidden', !details.textContent.trim());
}
export async function editOwnRouteName(id) {
  const route = mapRoutes.concat(archivedRoutes).find(r => String(r.id) === String(id));
  if (!route) return;
  const v = await uiPrompt(`Eigener Name für „${routeLabel(route)}“ – nur für dich sichtbar, andere sehen weiter den offiziellen Namen. Leer lassen, um ihn zu entfernen.`, ownProjectName(route));
  if (v == null) return;
  if (!await setPrivateRouteName(route.id, v)) return;
  mriRenderOwnName(route);
  renderMapRouteList();
  renderLogbookProjects();
  renderHome();
}

// ---------- Schraubzyklen ----------
// Ein Zyklus = zusammenhängende Schraubphase einer Halle (Lücke zwischen Schraubdaten > 7 Tage).
// Läuft die Halle rollierend um, wird nach der Umschraubdauer der Halle (Hallenprofil) in Zyklen geteilt.
export function computeRouteCycles(routes) {
  const DAY = 86400000;
  const byGym = {};
  routes.forEach(r => { if (r.setDate) (byGym[r.gymName] = byGym[r.gymName] || []).push(r); });
  const cycles = [];
  Object.keys(byGym).forEach(gym => {
    const rs = byGym[gym].slice().sort((a, b) => String(a.setDate).localeCompare(String(b.setDate)));
    const cycleDays = ((scales[gym] && scales[gym].cycleWeeks) || 4) * 7;
    const clusters = [];
    let cur = null;
    rs.forEach(r => {
      const tt = Date.parse(String(r.setDate).slice(0, 10) + 'T12:00:00');
      if (!cur || tt - cur.lastT > 7 * DAY) { cur = { firstT: tt, lastT: tt, routes: [] }; clusters.push(cur); }
      cur.routes.push({ r, tt }); cur.lastT = tt;
    });
    clusters.forEach(c => {
      if (c.lastT - c.firstT <= cycleDays * 1.5 * DAY) { cycles.push({ gym, routes: c.routes.map(x => x.r) }); return; }
      const buckets = {};
      c.routes.forEach(x => { const k = Math.floor((x.tt - c.firstT) / (cycleDays * DAY)); (buckets[k] = buckets[k] || []).push(x.r); });
      Object.keys(buckets).forEach(k => cycles.push({ gym, routes: buckets[k] }));
    });
  });
  cycles.forEach(c => {
    const dates = c.routes.map(r => String(r.setDate).slice(0, 10)).sort();
    c.from = dates[0]; c.to = dates[dates.length - 1];
    c.total = c.routes.length;
    c.climbed = c.routes.filter(r => routeStatusOf(r) !== 'open').length;
    c.tops = c.routes.filter(r => isTopStatus(routeStatusOf(r))).length;
    c.running = c.routes.some(r => !r.archivedAt);
  });
  cycles.sort((a, b) => b.from.localeCompare(a.from));
  const done = cycles.filter(c => !c.running);
  const basis = done.length ? done : cycles;
  const avg = basis.length ? basis.reduce((s, c) => s + c.climbed, 0) / basis.length : null;
  const noDate = routes.filter(r => !r.setDate).length;
  return { cycles, avg, basisCount: basis.length, includesRunning: !done.length && cycles.length > 0, noDate };
}

export function renderCyclesSection(cyc) {
  if (!cyc.cycles.length) {
    return statSection('Schraubzyklen', 'Routen pro Umschraubzyklus', `<p class="text-xs text-slate-500">Noch keine Auswertung möglich – Routen brauchen ein Schraubdatum („Geschraubt“ beim Routesetzen).</p>`);
  }
  const maxTotal = Math.max(...cyc.cycles.map(c => c.total), 1);
  const rows = cyc.cycles.slice(0, 8).map(c => {
    const range = c.from === c.to ? formatDateDe(c.from) : `${formatDateDe(c.from)} – ${formatDateDe(c.to)}`;
    return `<div>
          <div class="flex justify-between items-baseline text-xs mb-1 gap-2">
            <span class="text-slate-200 font-medium truncate">${escapeHtmlText(range)} <span class="text-slate-500">· ${escapeHtmlText(c.gym)}</span>${c.running ? ' <span class="text-[10px] font-bold text-emerald-400">● läuft</span>' : ''}</span>
            <span class="flex-shrink-0"><b class="text-slate-100">${c.climbed}</b> <span class="text-slate-500">von ${c.total} · 🏆${c.tops}</span></span>
          </div>
          <div class="h-1.5 rounded-full bg-slate-700/40 overflow-hidden" style="width:${Math.max(8, Math.round(c.total / maxTotal * 100))}%">
            <div class="h-full" style="width:${c.total ? Math.round(c.climbed / c.total * 100) : 0}%;background:${STAT_EMERALD}"></div>
          </div>
        </div>`;
  }).join('');
  const note = `<p id="gs-zyklen-info" class="hidden text-[11px] text-slate-400">„Geboulderte Routen“ = Routen mit Versuch, Projekt oder Durchstieg. Entfernte Routen zählen mit, wenn sie beim Löschen in der Statistik behalten wurden.${cyc.noDate ? ` ${cyc.noDate} Route(n) ohne Schraubdatum sind nicht enthalten.` : ''}</p>`;
  return statSection(`<span class="flex items-center"><span>Schraubzyklen</span>${uiInfoBtnHtml('gs-zyklen-info')}</span>`, 'Wie viele Routen du pro Umschraubzyklus bouldert', `${note}<div class="space-y-3">${rows}</div>`);
}

export function countByField(items, fieldName) {
  const counts = {};
  items.forEach(item => {
    const val = item[fieldName] || 'Keine Angabe';
    counts[val] = (counts[val] || 0) + 1;
  });
  return counts;
}

export function countCombinedStyle(items) {
  const counts = {};
  items.forEach(p => {
    const incline = inclineList(p.incline).map(v => INCLINE_LABELS[v] || v).join(', ') || 'Unbekannt';
    const holdRaw = p.holdType || p.hold_type;
    const hold = holdRaw ? (TAG_HOLD_LABELS[holdRaw] || holdRaw) : 'Unbekannt';
    const style = p.style ? styleLabel(p.style) : 'Unbekannt';
    const combo = `${incline} / ${hold} / ${style}`;
    counts[combo] = (counts[combo] || 0) + 1;
  });
  return counts;
}

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
export function setGsPerfListOpen(open) { gsPerfListOpen = open; }
export function setGsBasisOpen(open) { gsBasisOpen = open; }
export function setCommunityStatsOpen(key, open) { if (open) communityStatsOpen.add(key); else communityStatsOpen.delete(key); }
// Projektname bearbeiten: Enter speichert, Escape bricht ab
export function projectNameKey(e, id) {
  if (e.key === 'Enter') { e.preventDefault(); saveProjectName(id); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelProjectName(); }
}
