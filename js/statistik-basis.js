/* Boulderlytics – Statistik: Filter, Aktivitätsdaten, aktive Zeiten, Chart.js-Stil.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './logbuch-hallen.js'; // Ladereihenfolge: dieses Modul läuft direkt nach logbuch-hallen.js
import { supabaseClient } from './supabase-start.js';
import { symPfad } from './symbole.js';
import { archivedRoutes, assignPrivacySettings, currentAuthUser, eigenesProfil, gymOptionsHtml, mapRoutes,
  privacySettings, routeDisplayName, routeIsClimb, saveStorage, scales, sessions, weekStartOf } from './kern.js';
import { MEHR_GRIFFE } from './merkmale.js';
import { escapeHtmlText } from './routen.js';
import { showAppToast } from './anmeldung.js';
import { getRouteStatusTimestamp } from './startseite.js';
import { renderPartnerRoleUi } from './partnerhallen.js';
import { DAY_MS } from './hallenstatistik.js';
import { loadSessionExtras } from './projekte-sessions.js';
import { renderGymScalesView } from './logbuch-hallen.js';
import { renderStatsAll, routeHangStartTs } from './statistik.js';
// ---------- Ende Importe ----------

// --- RENDERING PROJEKTE & STATISTIK ---
// =====================================================================
// STATISTIK (basiert auf den über die Hallenkarte angelegten Routen)
// =====================================================================
export let statCharts = {};

export const HOLD_LABELS = { Crimps: 'Leisten', Sloper: 'Aufleger', Jugs: 'Henkel', Pinch: 'Zangen', Pockets: 'Taschen', Volumes: 'Volumen', Crack: 'Riss', Edge: 'Kante', Footchips: 'Footchips', ...MEHR_GRIFFE };
export const INCLINE_ORDER = ['Slab', 'Senkrecht', 'Slight Overhang', 'Overhang (~45°)', 'Roof'];
// Diagrammfarben folgen dem aktiven Theme (CSS-Variablen) – werden beim Theme-Wechsel neu gesetzt
export function statTok(name, a) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim().split(/\s+/);
  return a == null ? `rgb(${v.join(',')})` : `rgba(${v.join(',')},${a})`;
}
// STAT_AMBER (Orange) nur für Warnungen/Schwächen; Flash-Begehungen in STAT_GOLD
export let STAT_EMERALD, STAT_EMERALD_SOFT, STAT_AMBER, STAT_GOLD, STAT_SKY, STAT_OPEN, STAT_GRID;
export function refreshStatTheme() {
  STAT_EMERALD = statTok('--ac-400'); STAT_EMERALD_SOFT = statTok('--ac-400', 0.35);
  STAT_AMBER = statTok('--or-400'); STAT_GOLD = statTok('--gold'); STAT_SKY = statTok('--bl-400');
  STAT_OPEN = statTok('--s-500', 0.28); STAT_GRID = statTok('--s-400', 0.08);
}
refreshStatTheme();

// ---------- Filter ----------
export function initStatsGymFilter() {
  const select = document.getElementById('stats-gym-filter');
  if (!select) return;
  const prev = select.value || 'ALL';
  select.innerHTML = `<option value="ALL">Alle Hallen</option>` + gymOptionsHtml();
  select.value = (prev === 'ALL' || scales[prev]) ? prev : 'ALL';
}

// Ohne Zeitstempel (ältere Einträge) zählt ein Datensatz nur im Zeitraum "Gesamt"
export function tsInRange(ts, range) {
  if (range.mode === 'ALL') return true;
  if (!ts || !Number.isFinite(ts)) return false;
  if (range.start && ts < range.start) return false;
  if (range.end && ts > range.end) return false;
  return true;
}

export function getStatsGym() {
  return document.getElementById('stats-gym-filter')?.value || 'ALL';
}

export function statsGymRoutes() {
  const gym = getStatsGym();
  return mapRoutes.concat(archivedRoutes).filter(r => !routeIsClimb(r) && (gym === 'ALL' || r.gymName === gym) && routeCountsInStats(r));   // Statistik bezieht sich auf Boulder (inkl. entfernter Routen, die in der Statistik bleiben sollen)
}

// ---------- Meine Aktivitätsdaten: was zählt in der eigenen Statistik? ----------
// Ausgeblendete Routen/Sessions zählen nicht. Nach einem Aktivitätsreset (privacySettings.statsSince, je Halle oder
// „ALL“) zählt eine Route nur, wenn sie danach geschraubt bzw. angelegt oder danach von dir geklettert wurde.
export function statsSinceFor(gym, settings = privacySettings) {
  const s = (settings && settings.statsSince) || {};
  return Math.max(Date.parse(s.ALL) || 0, (gym && Date.parse(s[gym])) || 0);
}
export const dayStartMs = ts => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
// Datum der Route selbst: Schraubdatum, sonst Anlegedatum, sonst Abbaudatum
// Mit Schraubdatum: Beginn der Schraubwoche (die Route zählt für die ganze Woche als hängend)
export function routeBaseTs(r) {
  if (r.setDate) { const w = weekStartOf(r.setDate); if (w) return w.getTime(); }
  const v = r.createdAt || r.archivedAt;
  const t = v ? Date.parse(v) : 0;
  return Number.isFinite(t) ? t : 0;
}
// Community-Halle einer anderen Person: Routen, die schon vor deinem Beitritt abgebaut waren, konntest du nie klettern –
// sie zählen nicht. Ausnahme: eigener Status an der Route (z. B. aus übernommenem Fortschritt der eigenen Fassung).
export function routeBeforeCommunityJoin(r) {
  const joined = Date.parse(scales[r.gymName]?.communityJoinedAt || '');
  if (!joined || !r.archivedAt || routeStatusOf(r) !== 'open') return false;
  return Date.parse(r.archivedAt) < dayStartMs(joined);
}
export function routeCountsInStats(r, settings = privacySettings) {
  if (r.interaction && r.interaction.hiddenInStats) return false;
  if (settings === privacySettings && routeBeforeCommunityJoin(r)) return false;   // nur eigene Statistik (Freundesprofile: deren Beitritt ist unbekannt)
  const since = statsSinceFor(r.gymName, settings);
  if (!since) return true;
  // Schraubwochen werden mit der Woche des Neustarts verglichen: in der Neustart-Woche geschraubte Routen zählen
  if (routeBaseTs(r) >= (r.setDate ? weekStartOf(since).getTime() : dayStartMs(since))) return true;
  return routeStatusOf(r) !== 'open' && getRouteStatusTimestamp(r) >= since;
}
// ---------- Aktive Zeiten & Pausen (Basis der historischen Statistik) ----------
// Eine Route ohne eigene Aktivität zählt nur, wenn sie in einer „aktiven Zeit“ hing: ±14 Tage um jede eigene
// Aktivität in dieser Halle (Session oder Status an einer Route), abzüglich selbst gesetzter Pausen.
// Pausen liegen als Verlauf in privacySettings.statsPauses = { Hallenname: [{ from, to | null }] } – so bleibt auch
// nach dem Fortsetzen bekannt, wann pausiert war. Eine neue Aktivität in der Halle beendet eine laufende Pause.
export const ACTIVE_WINDOW_DAYS = 14;   // DAY_MS ist weiter oben bereits definiert
export function gymPauses(gym, settings = privacySettings) { return ((settings && settings.statsPauses) || {})[gym] || []; }
export function gymPauseOpen(gym, settings = privacySettings) { return gymPauses(gym, settings).find(p => !p.to) || null; }
export function mergeIntervals(list) {
  const out = [];
  list.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]).forEach(([a, b]) => {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]);
  });
  return out;
}
export function subtractIntervals(base, cuts) {
  return cuts.reduce((res, [c0, c1]) => {
    if (!(c1 > c0)) return res;
    const next = [];
    res.forEach(([a, b]) => {
      if (c1 <= a || c0 >= b) { next.push([a, b]); return; }
      if (a < c0) next.push([a, c0]);
      if (b > c1) next.push([c1, b]);
    });
    return next;
  }, base);
}
// Aktive Zeiten je Halle: Map Hallenname -> [[von, bis], …]
export function buildActiveIndex(settings = privacySettings, routes = mapRoutes.concat(archivedRoutes), sess = sessions) {
  const acts = new Map();
  const add = (g, ts) => { if (!g || !ts || !Number.isFinite(ts)) return; if (!acts.has(g)) acts.set(g, []); acts.get(g).push(ts); };
  routes.forEach(r => {
    const i = r.interaction || {};
    if ((i.status || 'open') === 'open') return;   // Bewertung/Kommentar allein ist kein Hallenbesuch
    add(r.gymName, getRouteStatusTimestamp(r));
    if (i.projectAt) add(r.gymName, Date.parse(i.projectAt));
    if (i.toppedAt) add(r.gymName, Date.parse(i.toppedAt));
  });
  (sess || []).forEach(s => { if (s && s.date) add(s.gym, Date.parse(`${s.date}T12:00:00`)); });
  const now = Date.now(), w = ACTIVE_WINDOW_DAYS * DAY_MS, idx = new Map();
  acts.forEach((list, g) => {
    const base = mergeIntervals(list.map(t => [t - w, t + w]));
    const cuts = gymPauses(g, settings).map(p => [Date.parse(p.from) || 0, p.to ? Date.parse(p.to) : now + w]);   // laufende Pause: bis in die Zukunft
    idx.set(g, subtractIntervals(base, cuts));
  });
  return idx;
}
// Mindest-Überschneidung: Eine Route zählt erst, wenn sie mindestens 7 Tage deiner aktiven Zeit überschneidet –
// bzw. ihre ganze Hängezeit, falls sie kürzer hing (sonst fehlten frisch geschraubte Routen eine Woche lang).
// Beispiel: 7,5 Wochen während einer Pause, nur 3 Tage nach der Rückkehr -> zählt erst ab dem 7. Tag.
export const ACTIVE_MIN_OVERLAP_DAYS = 7;
export function routeInActiveTime(r, idx) {
  const iv = idx.get(r.gymName);
  if (!iv || !iv.length) return false;
  const from = routeHangStartTs(r) || -Infinity;
  const to = r.archivedAt ? Date.parse(r.archivedAt) : Date.now();
  if (!(to > from)) return iv.some(([a, b]) => from <= b && to >= a);   // ohne messbare Hängezeit: Berührung genügt
  const overlap = iv.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, to) - Math.max(a, from)), 0);
  return overlap >= Math.min(ACTIVE_MIN_OVERLAP_DAYS * DAY_MS, to - from);
}

// Pause-Einstellungen sichern (lokal + Profil in der Datenbank, wie das Startdatum des Aktivitätsresets)
// Geschrieben wird nur, was sich hier geändert hat, auf den frischen Stand aus der Datenbank (25.12.2026). Vorher ging immer
// das ganze Objekt hinaus: Ein zweites Gerät mit altem Stand schaltete so ausgeschaltete Freigaben wieder ein.
// Ergebnis: true = gespeichert. Bei false gilt der letzte gespeicherte Stand weiter.
export let privacyStand = {};      // zuletzt bekannter Stand der Datenbank
export let privacyOffen = 0;       // laufende Speichervorgänge – solange überschreibt das Neuladen nichts (sync.js)
export let privacyKette = Promise.resolve();
export function privacyVomServer(daten) {
  if (privacyOffen) return;
  privacyStand = daten;
  assignPrivacySettings({ ...daten });
  saveStorage('boulder_privacy', privacySettings);
}
export function persistPrivacySettings() {
  saveStorage('boulder_privacy', privacySettings);
  if (!currentAuthUser) return Promise.resolve(true);
  const uid = currentAuthUser.id, neu = {};
  Object.keys(privacySettings).forEach(k => {
    if (JSON.stringify(privacySettings[k]) !== JSON.stringify(privacyStand[k])) neu[k] = privacySettings[k];
  });
  privacyOffen++;
  const lauf = privacyKette.then(() => privacySchreiben(uid, neu));
  privacyKette = lauf;
  return lauf;
}
export async function privacySchreiben(uid, neu) {
  let ok = false;
  try {
    const { data, error: leseFehler } = await eigenesProfil();
    if (leseFehler) throw leseFehler;
    if (data?.id !== uid) throw new Error('Profil nicht lesbar');   // sonst würden die übrigen Schalter überschrieben
    const stand = { ...(data?.privacy_settings || {}), ...neu };
    const { error } = await supabaseClient.from('profiles').update({ privacy_settings: stand }).eq('id', uid);
    if (error) throw error;
    ok = true;
    if (currentAuthUser?.id === uid) privacyStand = stand;
  } catch (e) { console.error('Privatsphäre nicht gespeichert:', e?.message || e); }
  privacyOffen--;
  if (!privacyOffen && currentAuthUser?.id === uid) privacyVomServer(privacyStand);
  return ok;
}
export function setGymPauses(gym, list) {
  assignPrivacySettings({ ...privacySettings, statsPauses: { ...(privacySettings.statsPauses || {}), [gym]: list } });
}
export async function toggleGymPause(gym) {
  if (!gym) return;
  const list = gymPauses(gym).map(p => ({ ...p }));
  const open = list.find(p => !p.to);
  if (open) {
    open.to = new Date().toISOString();
  } else {
    if (!await uiConfirm(`Statistik für „${gym}“ pausieren?\n\nSolange die Pause läuft, zählen neu geschraubte Routen dieser Halle nicht in deine Statistik. Sie endet automatisch, sobald du dort wieder eine Session oder einen Routenstatus einträgst.`)) return;
    list.push({ from: new Date().toISOString(), to: null });
  }
  setGymPauses(gym, list);
  await persistPrivacySettings();
  renderGymScalesView();
  renderPartnerRoleUi();
  renderStatsAll();
  showAppToast(open ? `Pause in „${gym}“ beendet` : `Statistik für „${gym}“ pausiert`);
}
// Neue Aktivität in einer pausierten Halle hebt die Pause auf (nachgetragene ältere Aktivität nicht)
export async function endGymPauseOnActivity(gym, ts = Date.now()) {
  const open = gymPauseOpen(gym);
  if (!open) return;
  const at = Math.min(Date.now(), ts);
  if (!Number.isFinite(at) || at < Date.parse(open.from)) return;
  setGymPauses(gym, gymPauses(gym).map(p => p.to ? p : { ...p, to: new Date(at).toISOString() }));
  await persistPrivacySettings();
  renderGymScalesView();
  renderPartnerRoleUi();
  renderStatsAll();
  showAppToast(`Inaktivität aufgehoben – willkommen zurück in „${gym}“!`);
}

// Lucide „pause“ / „play“ in der Akzentfarbe
export const PAUSE_ICON_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:inline-block;vertical-align:-0.15em;flex-shrink:0">${symPfad('pause')}</svg>`;
export const PLAY_ICON_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:inline-block;vertical-align:-0.15em;flex-shrink:0">${symPfad('play')}</svg>`;

export function sessionCountsInStats(s, extras = null) {
  if (s.hiddenInStats || ((extras || loadSessionExtras())[String(s.id)] || {}).hiddenInStats) return false;
  const since = statsSinceFor(s.gym);
  return !since || (!!s.date && Date.parse(`${s.date}T12:00:00`) >= dayStartMs(since));
}

export const routeStatusOf = r => r.interaction?.status || 'open';
export const isTopStatus = st => st === 'topped' || st === 'flashed';
export const routeLabel = r => routeDisplayName(r) || 'Route';

// ---------- Bausteine ----------
export function statSection(title, subtitle, body) {
  return `<section class="kasten-flaeche p-4 space-y-3">
        <div>
          <h4 class="text-sm font-bold text-slate-100">${title}</h4>
          ${subtitle ? `<p class="text-[11px] text-slate-400 mt-0.5">${subtitle}</p>` : ''}
        </div>
        ${body}
      </section>`;
}

export function statKpiTile(label, value, sub) {
  return `<div class="kasten-flaeche p-3.5">
        <span class="block text-[10px] uppercase tracking-wide font-semibold text-slate-500">${label}</span>
        <span class="block text-2xl font-bold text-emerald-400 leading-tight mt-1">${value}</span>
        ${sub ? `<span class="block text-[11px] text-slate-500 mt-0.5">${sub}</span>` : ''}
      </div>`;
}

export function statKpiGrid(tiles) {
  return `<div class="grid grid-cols-2 ${tiles.length > 3 ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-3">${tiles.join('')}</div>`;
}

export function statEmpty(msg) {
  return `<p class="text-xs text-slate-500 text-center py-8 bg-slate-800 border border-slate-700/40 rounded-2xl">${msg}</p>`;
}

export function statChartBox(id, height) {
  return `<div class="relative" style="height:${height}px"><canvas id="${id}"></canvas></div>`;
}

export function statRankRows(entries, base) {
  const max = Math.max(...entries.map(e => e.value), 1);
  return `<div class="space-y-2.5">${entries.map((e, i) => `
        <div>
          <div class="flex justify-between items-baseline text-xs mb-1">
            <span class="text-slate-200 font-medium truncate pr-2">${escapeHtmlText(e.label)}</span>
            <span class="text-slate-400 flex-shrink-0"><b class="text-slate-100">${e.value}</b> · ${Math.round(e.value / base * 100)}%</span>
          </div>
          <div class="h-1.5 rounded-full bg-slate-700/40 overflow-hidden">
            <div class="h-full rounded-full" style="width:${(e.value / max * 100).toFixed(1)}%;background:${i === e.highlight ? STAT_EMERALD : STAT_EMERALD_SOFT}"></div>
          </div>
        </div>`).join('')}</div>`;
}

// ---------- Chart.js: Stil & Konfigurationen ----------
export function destroyStatCharts() {
  Object.values(statCharts).forEach(c => { try { c.destroy(); } catch (e) { /* ignore */ } });
  statCharts = {};
}

// Einzelne Statistik-Karte in einen Container mit fester ID packen, damit sie sich allein neu zeichnen lässt
export const gsPart = (id, part) => ({ ...part, html: `<div id="${id}">${part.html}</div>` });
// Nur diese Karte neu zeichnen (z. B. nach einem Umschalter in der Karte): ihre Diagramme werden ersetzt,
// alle übrigen Diagramme der Seite bleiben stehen und spannen sich nicht neu auf
export function gsRerenderPart(id, part) {
  const el = document.getElementById(id);
  if (!el) { renderStatsAll(); return; }
  Object.entries(statCharts).forEach(([key, chart]) => {
    if (chart?.canvas && el.contains(chart.canvas)) {
      try { chart.destroy(); } catch (e) { /* ignore */ }
      delete statCharts[key];
    }
  });
  el.outerHTML = gsPart(id, part).html;
  if (part.draw) part.draw();
}

export function applyStatChartDefaults() {
  if (typeof Chart === 'undefined') return;
  Chart.defaults.color = statTok('--s-400');
  Chart.defaults.font.family = '"Share Tech Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  Chart.defaults.font.size = 11;
  Chart.defaults.plugins.legend.labels.usePointStyle = true;
  Chart.defaults.plugins.legend.labels.pointStyle = 'circle';
  // Abstand Punkt ↔ Text: Chart.js setzt den Text bei boxWidth + halbe Schriftgröße; der Punkt (Radius boxHeight·√2/2)
  // war mit boxWidth 8 breiter als sein Kasten und klebte am Text. Kasten 11 (Maximum = Schriftgröße), Punkt kleiner.
  Chart.defaults.plugins.legend.labels.boxWidth = 11;
  Chart.defaults.plugins.legend.labels.boxHeight = 6;
  Chart.defaults.plugins.legend.labels.padding = 14;
  Object.assign(Chart.defaults.plugins.tooltip, {
    backgroundColor: statTok('--s-900', 0.96), borderColor: statTok('--s-600', 0.7), borderWidth: 1,
    titleColor: statTok('--s-100'), bodyColor: statTok('--s-300'), padding: 10, cornerRadius: 10, boxPadding: 4, displayColors: true
  });
}

export const statCenterTextPlugin = {
  id: 'centerText',
  afterDraw(chart, args, opts) {
    if (!opts || !opts.text) return;
    const { ctx, chartArea: { left, right, top, bottom } } = chart;
    const cx = (left + right) / 2, cy = (top + bottom) / 2;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = statTok('--s-100');
    ctx.font = '700 28px ' + Chart.defaults.font.family;
    ctx.fillText(opts.text, cx, cy - 6);
    ctx.fillStyle = statTok('--s-400');
    ctx.font = '11px ' + Chart.defaults.font.family;
    ctx.fillText(opts.sub || '', cx, cy + 16);
    ctx.restore();
  }
};

export function makeStatChart(id, config) {
  const el = document.getElementById(id);
  if (!el || typeof Chart === 'undefined') return;
  applyStatChartDefaults();
  try {
    if (window.getLang && getLang() === 'en' && window.tStrict) {
      if (config.data && config.data.labels) config.data.labels = config.data.labels.map(l => typeof l === 'string' ? tStrict(l) : l);
      (config.data.datasets || []).forEach(d => { if (typeof d.label === 'string') d.label = tStrict(d.label); });
      // Achsentitel (Canvas, nicht im DOM – z. B. „Anzahl Boulder“, „Durchstiege“, „Minuten“)
      Object.values((config.options && config.options.scales) || {}).forEach(sc => { if (sc && sc.title && typeof sc.title.text === 'string') sc.title.text = tStrict(sc.title.text); });
      const cb = config.options && config.options.plugins && config.options.plugins.tooltip && config.options.plugins.tooltip.callbacks;
      if (cb && cb.label) { const ol = cb.label; cb.label = function (c) { return window.t(ol.call(this, c)); }; }
    }
  } catch (e) { }
  statCharts[id] = new Chart(el.getContext('2d'), config);
}


export function statBarConfig(labels, values, opts = {}) {
  const horizontal = opts.horizontal !== false;
  const colors = opts.colors || values.map((_, i) => i === (opts.highlight ?? 0) ? STAT_EMERALD : STAT_EMERALD_SOFT);
  const valueAxis = { beginAtZero: true, grace: '6%', border: { display: false }, grid: { color: STAT_GRID }, ticks: { precision: 0, color: statTok('--s-500') } };
  const catAxis = { border: { display: false }, grid: { display: false }, ticks: { color: statTok('--s-300') } };
  return {
    type: 'bar',
    data: { labels, datasets: [{ data: values, backgroundColor: colors, borderRadius: 8, borderSkipped: false, maxBarThickness: horizontal ? 20 : 34 }] },
    options: {
      indexAxis: horizontal ? 'y' : 'x', responsive: true, maintainAspectRatio: false,
      animation: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` ${c.parsed[horizontal ? 'x' : 'y']}${opts.suffix || ''}` } } },
      scales: horizontal ? { x: valueAxis, y: catAxis } : { x: catAxis, y: valueAxis }
    }
  };
}

export function statStackedConfig(labels, counts) {
  const pct = (n, t) => t ? Math.round(n / t * 1000) / 10 : 0;
  const flash = counts.map(c => pct(c.flash, c.total));
  const top = counts.map(c => pct(c.top - c.flash, c.total));
  const open = counts.map(c => pct(c.total - c.top, c.total));
  const raw = [counts.map(c => c.flash), counts.map(c => c.top - c.flash), counts.map(c => c.total - c.top)];
  const ds = (label, data, color) => ({ label, data, backgroundColor: color, borderRadius: 5, borderSkipped: false, maxBarThickness: 16 });
  return {
    type: 'bar',
    data: { labels, datasets: [ds('Flash-Begehung', flash, STAT_GOLD), ds('Durchstiegen', top, STAT_EMERALD), ds('Offen', open, STAT_OPEN)] },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false,
      animation: false,
      plugins: {
        legend: { position: 'bottom' },
        tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${raw[c.datasetIndex][c.dataIndex]} (${c.parsed.x}%)` } }
      },
      scales: {
        x: { stacked: true, min: 0, max: 100, border: { display: false }, grid: { color: STAT_GRID }, ticks: { color: statTok('--s-500'), callback: v => v + '%' } },
        y: { stacked: true, border: { display: false }, grid: { display: false }, ticks: { color: statTok('--s-300') } }
      }
    }
  };
}

export function statLineConfig(labels, values) {
  return {
    type: 'line',
    data: { labels, datasets: [{
      data: values, borderColor: STAT_EMERALD, borderWidth: 2.5, tension: 0.4, fill: true,
      backgroundColor: (c) => {
        const { chart } = c;
        if (!chart.chartArea) return statTok('--ac-400', 0.15);
        const g = chart.ctx.createLinearGradient(0, chart.chartArea.top, 0, chart.chartArea.bottom);
        g.addColorStop(0, statTok('--ac-400', 0.35));
        g.addColorStop(1, statTok('--ac-400', 0));
        return g;
      },
      pointRadius: 3, pointHoverRadius: 5, pointBackgroundColor: statTok('--s-900'), pointBorderColor: STAT_EMERALD, pointBorderWidth: 2
    }] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` ${c.parsed.y} Min` } } },
      scales: {
        x: { border: { display: false }, grid: { display: false }, ticks: { color: statTok('--s-500'), maxRotation: 0, autoSkip: true } },
        y: { beginAtZero: true, border: { display: false }, grid: { color: STAT_GRID }, ticks: { color: statTok('--s-500'), callback: v => v + ' min' } }
      }
    }
  };
}
