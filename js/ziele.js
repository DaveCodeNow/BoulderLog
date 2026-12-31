/* Boulderlytics – Logbuch-Seitenleiste, Ziele, Flamme.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './challenges.js'; // Ladereihenfolge: dieses Modul läuft direkt nach challenges.js
import { supabaseClient } from './supabase-start.js';
import { GOAL_DB_MISSING_MSG, GOAL_NL_STEPS, GOAL_PERIODS, GOAL_REGULAR_STREAK, GOAL_TYPES, archivedRoutes,
  assignGoals, assignGoalsDbMissing, assignGoalsOpenId, assignGoalsPeriod, assignPendingGoalReached, currentAuthUser,
  getDaysUntilReset, goalAddDays, goalDate, goalDay, goalIsDone, goalIsTop, goalNlNeed, goalNotStarted, goalNum,
  goalStartMs, goals, goalsDbMissing, goalsOpenId, goalsPeriod, goalsTableMissing, gradMitLevel, gradStufe,
  gymOptionsHtml, homeGym, isoLocalDate, levelLabel, mapFilters, mapRoutes, pendingGoalReached, routeActivities,
  routeHatGrad, routeIsClimb, saveStorage, scales, sessions, todayLocalIso, uiLocale, weekStartIso,
  weekStartOf } from './kern.js';
import { imHintergrund } from './sync.js';
import { SUB_ACTIVE, SUB_INACTIVE, applyMapFilters, loadMapChallengeFilter, mapGoalFilterItems, openMapFiltered,
  renderMapChallengeFilter, routeMatchesMapGoal } from './navigation.js';
import { getMapGymName } from './karte-ansicht.js';
import { celebrateWithConfetti, escapeHtmlText, jsAttrArg, showProjectToppedModal } from './routen.js';
import { closeModal, getActiveUserName, openModal, showAppToast } from './anmeldung.js';
import { postFeedEvent } from './community.js';
import { getRouteStatusTimestamp, homeKachelnAn, homeRingHtml, renderHomeFocus,
  renderHomeOnboarding } from './startseite.js';
import { gymGradeLevels, routeGradeValue } from './hallenstatistik.js';
import { openEntryModal, renderEntries } from './logbuch-hallen.js';
import { routeBaseTs, routeCountsInStats } from './statistik-basis.js';
import { getProjectRecords, ownRouteLabel, projectRowHtml } from './statistik.js';
import { chCleanGrade, chNormId, routeMapPickStart } from './challenges.js';
import { RL, rlItemRoute, rlLoad, rlSyncItems } from './listen.js';
// ---------- Ende Importe ----------

// --- LOGBUCH-SEITENLEISTE (Einträge, Sessions, Projekte) ---
export let logbookTab = 'entries';
export function openLogbook(tab) {
  if (tab === 'sessions') tab = 'entries';   // Sessions stehen jetzt bei den Einträgen
  if (tab) logbookTab = tab;
  renderEntries(); renderLogbookProjects(); renderLogbookGoals();
  setLogbookTab(logbookTab);
  document.getElementById('logbook-drawer').classList.remove('translate-x-full');
  document.getElementById('logbook-drawer').setAttribute('aria-hidden', 'false');
  document.getElementById('logbook-backdrop').classList.remove('hidden');
}
export function closeLogbook() {
  const d = document.getElementById('logbook-drawer'), bd = document.getElementById('logbook-backdrop');
  if (!d || !bd) return;
  d.classList.add('translate-x-full');
  d.setAttribute('aria-hidden', 'true');
  bd.classList.add('hidden');
}
export function setLogbookTab(tab) {
  logbookTab = tab;
  ['entries', 'projects', 'goals'].forEach(t => {
    const pane = document.getElementById(`lb-pane-${t}`), btn = document.getElementById(`lb-tab-${t}`);
    if (pane) pane.classList.toggle('hidden', t !== tab);
    if (btn) {
      btn.classList.remove(...SUB_ACTIVE, ...SUB_INACTIVE);
      btn.classList.add(...(t === tab ? SUB_ACTIVE : SUB_INACTIVE));
    }
  });
}
export function renderLogbookProjects() {
  const container = document.getElementById('logbook-projects-list');
  if (!container) return;
  const records = getProjectRecords(null, true);
  if (!records.length) {
    container.innerHTML = '<p class="text-sm text-slate-400 py-4">Noch keine Projekte. Setze auf der Hallenkarte eine Route auf „🎯 Projekt“.</p>';
    return;
  }
  const active = records.filter(x => x.kind === 'active').sort((a, b) => {
    const da = a.r.setDate ? getDaysUntilReset(a.r.setDate, a.r.gymName) : null, db = b.r.setDate ? getDaysUntilReset(b.r.setDate, b.r.gymName) : null;
    return (da === null ? 9999 : da) - (db === null ? 9999 : db);
  });
  const done = records.filter(x => x.kind === 'done').sort((a, b) => (b.end || b.start || 0) - (a.end || a.start || 0));
  // Je Halle mit aktiven Projekten ein Knopf: Hallenkarte mit Filter „Projekt“ öffnen (bei einer Halle rechts neben der Überschrift)
  const projGyms = [...new Set(active.map(x => x.r.gymName).filter(g => g && scales[g]))];
  const karte = projGyms.map(g => `<button type="button" data-gym="${escapeHtmlText(g)}" data-on-click="openMapFiltered(this.dataset.gym, 'projects')" class="gs-schalter">🗺️ ${projGyms.length > 1 ? `<span data-i18n-skip>${escapeHtmlText(g)}</span>` : '<span>Karte</span>'}</button>`).join('');
  const section = (title, list, extra = '') => list.length ? `<section class="space-y-2.5"><div class="leiste-abschnitt"><h4 class="gs-titel">${title}</h4>${extra}</div><div class="kasten-flaeche zeilen px-4">${list.map(projectRowHtml).join('')}</div></section>` : '';
  container.innerHTML = section('Aktive Projekte', active, projGyms.length === 1 ? karte : '') + (projGyms.length > 1 ? `<div class="flex flex-wrap gap-2">${karte}</div>` : '') + section('Abgeschlossene Projekte', done);
}
// --- ZIELE (Training › Ziele) ---
// Next Level ist einmalig; Any Percent, Flash und Regular sind kontinuierlich und lassen sich über einen Zeitraum auswerten.
// Ausgewertet werden nur Boulder; in der eigenen Statistik ausgeblendete Routen und Sessions zählen nicht.
export function goalTopTs(r) {
  const i = r.interaction || {};
  if (!goalIsTop(i.status)) return 0;
  const t = i.toppedAt ? Date.parse(i.toppedAt) : getRouteStatusTimestamp(r);
  return Number.isFinite(t) ? t : 0;
}

// Farbe je Zieltyp (Nutzer*in, 20.12.2026): Flash in der Flash-Farbe, Any Percent in der Durchstiegen-Farbe der
// Status-Chips, alles andere wie bisher in der Akzentfarbe
// Next Level: Neon-Verlauf statt einer Farbe (Klassen .neon-text / .neon-ico)
export const goalNeon = g => !!g && g.type === 'next_level';
export function goalColor(g) {
  if (g && g.type === 'flash') return 'rgb(var(--gold))';
  if (g && g.type === 'any_percent') return '#34d399';
  if (g && g.type === 'streak') return g.mode === 'top' ? '#34d399' : 'rgb(var(--gold))';
  return 'var(--accent)';
}

export function goalTitle(g) {
  if (g.type === 'next_level') return `Next Level ${chCleanGrade(g.grade || '')}${goalNlNeed(g) > 1 ? ` · ${goalNlNeed(g)} Routen` : ''}`.trim();
  if (g.type === 'regular') return `Regular ${goalNum(g.target, 1)}× pro Woche`;
  if (g.type === 'streak') return `Serie · jede neue ${g.grade || ''} ${g.mode === 'top' ? 'durchsteigen' : 'flashen'}`;
  if (g.type === 'repeat') return `Doppelt hält besser ${goalNum(g.target)} % · ${goalRepeatSpanLabel(g)}`;
  return `${GOAL_TYPES[g.type]?.name || ''} ${goalNum(g.target)} % · ${g.grade || ''}`;
}

// Boulder einer Halle (ohne Kletterrouten und in der Statistik ausgeblendete), optional samt abgeschraubten
export function goalRoutes(gym, withArchived) {
  const seen = new Set();
  return (withArchived ? mapRoutes.concat(archivedRoutes) : mapRoutes).filter(r => {
    if (r.gymName !== gym || routeIsClimb(r) || (r.archivedAt && !withArchived) || !routeCountsInStats(r)) return false;
    const id = String(r.id);
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}
export function goalSessionsBetween(from, to) {
  return sessions.filter(s => {
    if (s.hiddenInStats || !s.date) return false;
    const t = Date.parse(String(s.date).slice(0, 10) + 'T12:00:00');
    return t >= from && t <= to;
  });
}

// Doppelt hält besser: Grade der Levelspanne (Reihenfolge der Hallenskala; von/bis dürfen vertauscht sein)
export function goalRepeatGrades(g) {
  const lv = gymGradeLevels(g.gym);
  let a = lv.indexOf(g.grade), b = lv.indexOf(g.gradeTo || g.grade);
  if (a < 0 || b < 0) return [];
  if (a > b) [a, b] = [b, a];
  return lv.slice(a, b + 1);
}
export function goalRepeatSpanLabel(g) {
  const to = g.gradeTo || g.grade || '';
  return g.grade && to !== g.grade ? `${g.grade} – ${to}` : (g.grade || '');
}
// Pro Grad: Tops und davon wiederholte; erfüllt, wenn jeder Grad mit Tops den Zielwert erreicht (mind. einer)
export function goalRepeatStats(grades, routes, target) {
  const rows = grades.map(grade => {
    const tops = routes.filter(r => routeHatGrad(r, grade));
    const done = tops.filter(r => r.interaction?.repeatedAt).length;
    return { grade, total: tops.length, done, pct: tops.length ? done / tops.length * 100 : null };
  });
  const rated = rows.filter(x => x.total);
  const total = rated.reduce((s, x) => s + x.total, 0), done = rated.reduce((s, x) => s + x.done, 0);
  return { rows, total, done, pct: total ? done / total * 100 : null, met: rated.length > 0 && rated.every(x => x.pct >= target) };
}

// Aktueller Stand eines Ziels
// Serie: neu geschraubte Routen des Grads (Schraubdatum ab Start; eigene Hallen sind wochengenau → ab Montag der
// Startwoche), in Kletterreihenfolge (streakOrder, 28.12.2026). Je Route: geschafft (Flash bzw. Top), gerissen (bei Flash: probiert, aber nicht
// geflasht; immer: abgeschraubt, ohne geschafft) oder offen (hängt noch, nichts verloren). Gerissen setzt die Serie auf 0.
export function goalStreakRoutes(g) {
  const sc = scales[g.gym] || {};
  const from = sc.isPartner ? String(g.startDate || '').slice(0, 10) : weekStartIso(goalStartMs(g) || Date.now());
  return goalRoutes(g.gym, true).filter(r => routeHatGrad(r, g.grade) && r.setDate && String(r.setDate).slice(0, 10) >= from);
}
export function goalStreakState(g, r) {
  const st = r.interaction?.status || 'open';
  const done = g.mode === 'top' ? goalIsTop(st) : st === 'flashed';
  if (done) return 'done';
  if ((g.mode !== 'top' && st !== 'open') || r.archivedAt) return 'broken';
  return 'open';
}
// Kletterreihenfolge einer Serie (Ziel + Challenge; gleiche Regel in SQL: challenge_recalc, 17zm). seq = [{ r, s }].
// Zeitpunkt: geschafft = Durchstieg, gerissen = erster Eintrag ohne Flash bzw. (nie probiert / Modus Top) das Abschrauben;
// offene Routen stehen am Ende. „Gestern“/Datum speichern pauschal 12:00 Uhr – glatte Minuten heißen daher „nur der Tag
// ist bekannt“, dann zählt innerhalb des Tages, wann eingetragen wurde. Ergänzt je Eintrag at (ms, offen: null).
export function streakOrder(seq, flash, acts = routeActivities) {
  const byRoute = new Map();
  for (const a of acts) { const k = String(a.routeId); if (!byRoute.has(k)) byRoute.set(k, []); byRoute.get(k).push(a); }
  const ms = v => Date.parse(v || '') || 0;
  const rows = seq.map(x => {
    if (x.s === 'open') return { ...x, at: null };
    const i = x.r.interaction || {}, tried = x.s === 'done' || (flash && (i.status || 'open') !== 'open');
    const kinds = x.s === 'done' ? ['flash', 'top'] : ['attempt', 'top', 'project'];
    const act = tried ? (byRoute.get(String(x.r.id)) || []).filter(a => kinds.includes(a.kind))
      .sort((a, b) => ms(a.at) - ms(b.at) || ms(a.created) - ms(b.created))[0] : null;
    const at = !tried ? ms(x.r.archivedAt)
      : x.s === 'done' ? ms(i.toppedAt) || ms(act?.at) || ms(i.updatedAt)
      : ms(act?.at) || ms(i.projectAt) || ms(i.toppedAt) || ms(i.updatedAt);
    const created = ms(act?.created);
    return { ...x, at, day: at ? isoLocalDate(new Date(at).toISOString()) : '', key: at % 60000 === 0 && created ? created : at, created };
  });
  return rows.sort((a, b) => (a.at === null) - (b.at === null)
    || (a.at === null ? String(a.r.setDate).localeCompare(String(b.r.setDate))
      : a.day.localeCompare(b.day) || a.key - b.key || a.created - b.created)
    || String(a.r.id).localeCompare(String(b.r.id)));
}
export function goalStreakEval(g) {
  const seq = streakOrder(goalStreakRoutes(g).map(r => ({ r, s: goalStreakState(g, r) })), g.mode !== 'top');
  let cur = 0, best = 0, breaks = 0, lastBreak = null;
  for (const x of seq) {
    if (x.s === 'done') { cur++; best = Math.max(best, cur); }
    else if (x.s === 'broken') { cur = 0; breaks++; lastBreak = x.r; }
  }
  return { cur, best, breaks, lastBreak, seq, open: seq.filter(x => x.s === 'open').length, done: seq.filter(x => x.s === 'done').length, met: false };
}
export function goalEval(g) {
  if (g.type === 'streak') return goalStreakEval(g);
  if (g.type === 'repeat') {
    const grades = goalRepeatGrades(g);
    const tops = goalRoutes(g.gym, false).filter(r => grades.includes(gradStufe(r.gymName, r.grade)) && goalIsTop(r.interaction?.status));
    return goalRepeatStats(grades, tops, g.target);
  }
  if (g.type === 'next_level') {
    const ti = gymGradeLevels(g.gym).indexOf(g.grade) + 1;
    if (!ti) return { met: false, open: 0, first: null };
    const start = goalStartMs(g);
    const tops = goalRoutes(g.gym, true).filter(r => (routeGradeValue(g.gym, r) || 0) >= ti && goalTopTs(r) >= start)
      .sort((a, b) => goalTopTs(a) - goalTopTs(b));
    const open = goalRoutes(g.gym, false).filter(r => (routeGradeValue(g.gym, r) || 0) >= ti && !goalIsTop(r.interaction?.status)).length;
    const need = goalNlNeed(g);
    return { met: tops.length >= need, open, first: tops[0] || null, n: tops.length, need, tops };   // tops nach Zeit sortiert (Zeitpunkt je Stufe)
  }
  if (g.type === 'any_percent') {
    const pool = goalRoutes(g.gym, false).filter(r => routeHatGrad(r, g.grade));
    const done = pool.filter(r => goalIsTop(r.interaction?.status)).length;
    const pct = pool.length ? done / pool.length * 100 : null;
    return { total: pool.length, done, pct, met: pct != null && pct >= g.target };
  }
  // Flash (Nutzer*in, 23.12.2026): Anteil der aktuell hängenden Boulder des Grads, die geflasht sind – wie Any Percent,
  // nur mit Flashes. lost = hängende Boulder, die schon probiert/getoppt, aber nicht geflasht sind (nicht mehr flashbar).
  if (g.type === 'flash') {
    const pool = goalRoutes(g.gym, false).filter(r => routeHatGrad(r, g.grade));
    const done = pool.filter(r => r.interaction?.status === 'flashed').length;
    const lost = pool.filter(r => { const s = r.interaction?.status; return s && s !== 'open' && s !== 'flashed'; }).length;
    const pct = pool.length ? done / pool.length * 100 : null;
    return { total: pool.length, done, lost, pct, met: pct != null && pct >= g.target };
  }
  // Regular: die laufende Woche zählt für sich; dazu Serie und Ø der letzten 4 Wochen
  const monday = weekStartOf(Date.now()).getTime();
  const n = goalRegularWeek(g, monday), met = n >= g.target;
  const weeks = goalRegularWeeks(g, goalAddDays(monday, -7 * (GOAL_REGULAR_STREAK - 1)), monday);
  const lauf = goalRegularLauf(g);
  return { n, met, streak: lauf.k, best: lauf.best, retten: lauf.retten,
    paused: !!goalRegularPauseOpen(g),
    avg: weeks.length ? weeks.reduce((a, b) => a + b.n, 0) / weeks.length : null, weeks: weeks.length };
}
// Regular: Sessions einer Kalenderwoche (Mo–So, `monday` = Wochenbeginn), erst ab dem Startdatum
export function goalRegularWeek(g, monday) {
  return goalSessionsBetween(Math.max(monday, goalStartMs(g)), goalAddDays(monday, 7) - 1).length;
}
// Sessions je Woche ({ n, t } mit dem damals gültigen Zielwert t) von der Woche von `from` bis zur Woche von `to`;
// die laufende Woche erst, wenn sie erfüllt ist (sonst zöge eine halbe Woche den Schnitt herunter), pausierte nur, wenn erfüllt
export function goalRegularWeeks(g, from, to) {
  const thisWeek = weekStartOf(Date.now()).getTime(), out = [];
  for (let w = weekStartOf(Math.max(from, goalStartMs(g))).getTime(); w <= to; w = goalAddDays(w, 7)) {
    const n = goalRegularWeek(g, w), t = goalRegularTargetAt(g, w);
    if ((w === thisWeek || goalRegularPausedAt(g, w)) && n < t) continue;
    out.push({ n, t });
  }
  return out;
}
// Zielwert einer Woche: nach einer Änderung gilt für frühere Wochen der damalige Wert (targets: [{ from: Montag, target }])
export function goalRegularTargetAt(g, monday) {
  const hist = Array.isArray(g.targets) ? g.targets : [];
  let t = hist.length ? hist[0].target : g.target;
  hist.forEach(h => { if (Date.parse(h.from + 'T00:00:00') <= monday) t = h.target; });
  return t;
}
// Flamme pausiert (pauses: [{ from: Montag, to: Montag der Woche, in der die Pause endete | null }]):
// eine verpasste Woche lässt sie dann nicht erlöschen; erfüllte Wochen zählen trotzdem
export function goalRegularPausedAt(g, monday) {
  return (g.pauses || []).some(p => Date.parse(p.from + 'T00:00:00') <= monday && (!p.to || monday < Date.parse(p.to + 'T00:00:00')));
}
export const goalRegularPauseOpen = g => (g.pauses || []).find(p => !p.to) || null;
export const goalRegularWeekMet = (g, w) => goalRegularWeek(g, w) >= goalRegularTargetAt(g, w);
// Fehlt in einer Woche genau eine Session, erlischt die Flamme nicht sofort: Die nächste (nicht pausierte) Woche kann sie
// retten, wenn das Ziel darin erfüllt wird (Nutzer*in 27.12.2026). Zwei verpasste Wochen nacheinander löschen sie.
export const goalRegularKnapp = (g, w) => Math.ceil(goalRegularTargetAt(g, w)) - goalRegularWeek(g, w) === 1;
// Alle Wochen seit dem Start der Reihe nach → { k: erfüllte Wochen der laufenden Serie, best: Rekord, retten: angeschlagen }.
// Die knapp verpasste Woche zählt nicht mit; pausierte, verpasste Wochen und die laufende Woche ändern nichts.
export function goalRegularLauf(g) {
  const first = weekStartOf(goalStartMs(g) || Date.now()).getTime(), thisWeek = weekStartOf(Date.now()).getTime();
  let best = 0, k = 0, retten = false;
  for (let w = first; w <= thisWeek; w = goalAddDays(w, 7)) {
    if (goalRegularWeekMet(g, w)) { best = Math.max(best, ++k); retten = false; }
    else if (w === thisWeek || goalRegularPausedAt(g, w)) continue;
    else if (k && !retten && goalRegularKnapp(g, w)) retten = true;
    else { k = 0; retten = false; }
  }
  return { k, best, retten };
}
export const goalRegularBest = g => goalRegularLauf(g).best;

// Any Percent rückblickend: Anteil an Tag d = getoppt bis d ÷ an d hängend (Schraubdatum ≤ d < Abbaudatum)
export function goalAnyPercentSeries(g, from, to, onlyFlash) {
  const pool = goalRoutes(g.gym, true).filter(r => routeHatGrad(r, g.grade));
  const out = [];
  for (let d = from; d <= to; d = goalAddDays(d, 1)) {
    const end = goalAddDays(d, 1) - 1;
    let total = 0, done = 0;
    pool.forEach(r => {
      const a = r.archivedAt ? Date.parse(r.archivedAt) : Infinity;
      if (routeBaseTs(r) > end || a <= end) return;
      total++;
      const t = goalTopTs(r);
      if (t && t <= end && (!onlyFlash || r.interaction?.status === 'flashed')) done++;
    });
    if (total) out.push(done / total * 100);
  }
  return out;
}

// Doppelt hält besser rückblickend: an Tag d hängende Boulder, bis d getoppt, davon bis d wiederholt
export function goalRepeatSeries(g, from, to) {
  const grades = goalRepeatGrades(g);
  const pool = goalRoutes(g.gym, true).filter(r => grades.includes(gradStufe(r.gymName, r.grade)));
  const out = [];
  for (let d = from; d <= to; d = goalAddDays(d, 1)) {
    const end = goalAddDays(d, 1) - 1;
    const tops = pool.filter(r => {
      const a = r.archivedAt ? Date.parse(r.archivedAt) : Infinity;
      const t = goalTopTs(r);
      return routeBaseTs(r) <= end && a > end && t && t <= end;
    }).map(r => {
      const rep = r.interaction?.repeatedAt ? Date.parse(r.interaction.repeatedAt) : NaN;
      return { grade: r.grade, interaction: { repeatedAt: Number.isFinite(rep) && rep <= end ? r.interaction.repeatedAt : null } };
    });
    const s = goalRepeatStats(grades, tops, g.target);
    if (s.total) out.push(s);
  }
  return out;
}

export function goalSparkHtml(vals, target, max, color = 'var(--accent)') {
  if (vals.length < 2 || !(max > 0)) return '';
  const y = v => (28 - Math.min(Math.max(v, 0), max) / max * 26 - 1).toFixed(2);
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * 100).toFixed(2)},${y(v)}`).join(' ');
  return `<svg viewBox="0 0 100 28" preserveAspectRatio="none" class="block w-full h-10" aria-hidden="true">
          <line x1="0" x2="100" y1="${y(target)}" y2="${y(target)}" stroke="rgb(var(--s-400))" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>
          <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
        </svg>`;
}

// Auswertung über den gewählten Zeitraum (kontinuierliche Ziele)
export function goalPeriodHtml(g) {
  const today = goalDay(Date.now());
  const start = goalDay(goalStartMs(g) || today);
  const len = GOAL_PERIODS[goalsPeriod][1];
  const from = len ? Math.max(start, goalAddDays(today, -(len - 1))) : start;
  const to = today;
  const chips = Object.entries(GOAL_PERIODS).map(([k, [label]]) =>
    `<button type="button" data-on-click="setGoalsPeriod('${k}')" class="${k === goalsPeriod ? 'seg-an' : ''}">${label}</button>`).join('');
  const lines = [], werte = [];
  let spark = '';
  if (g.type === 'any_percent' || g.type === 'flash') {
    const s = goalAnyPercentSeries(g, from, to, g.type === 'flash');
    if (!s.length) lines.push('Keine Daten im Zeitraum');
    else {
      werte.push(['Ø Anteil', `${goalNum(s.reduce((a, b) => a + b, 0) / s.length)} %`], ['Tage erfüllt', `${s.filter(v => v >= g.target).length}/${s.length}`]);
      spark = goalSparkHtml(s, g.target, 100, goalColor(g));
    }
  } else if (g.type === 'repeat') {
    const s = goalRepeatSeries(g, from, to);
    if (!s.length) lines.push('Keine Daten im Zeitraum');
    else {
      werte.push(['Ø Anteil', `${goalNum(s.reduce((a, x) => a + x.pct, 0) / s.length)} %`], ['Tage erfüllt', `${s.filter(x => x.met).length}/${s.length}`]);
      spark = goalSparkHtml(s.map(x => x.pct), g.target, 100, goalColor(g));
    }

  } else if (g.type === 'regular') {
    // Kalenderwochen: 4 Wochen = die laufende und die 3 davor
    const monday = weekStartOf(to).getTime();
    const weeks = goalRegularWeeks(g, len ? goalAddDays(monday, -7 * (Math.round(len / 7) - 1)) : start, monday);
    if (!weeks.length) lines.push('Noch keine abgeschlossene Woche');
    else {
      const counts = weeks.map(x => x.n);
      werte.push(['Ø pro Woche', goalNum(counts.reduce((a, b) => a + b, 0) / weeks.length, 1)], ['Wochen erfüllt', `${weeks.filter(x => x.n >= x.t).length}/${weeks.length}`]);
      spark = goalSparkHtml(counts, g.target, Math.max(g.target * 1.5, ...counts), goalColor(g));
    }
  }
  return `<div class="space-y-3 pt-1">
          <div class="umschalter eng flex">${chips}</div>
          ${from > to ? `<p class="text-xs text-slate-400">${escapeHtmlText(`Startet am ${goalDate(start)}`)}</p>` : `${goalWerteHtml(werte)}${lines.map(l => `<p class="text-xs text-slate-400">${escapeHtmlText(l)}</p>`).join('')}${spark}`}
        </div>`;
}

// Zahlen nebeneinander wie auf der Session-Karte: [Beschriftung, Wert]
export const goalWerteHtml = w => w.length ? `<div class="lb-werte">${w.map(([l, z]) => `<span class="lb-wert"><b>${escapeHtmlText(String(z))}</b><small>${escapeHtmlText(l)}</small></span>`).join('')}</div>` : '';
export function goalBarHtml(g, fill, mark, met) {
  const col = goalColor(g);
  return `<div class="relative h-1.5 rounded-full bg-slate-700/70">
          <div class="absolute inset-y-0 left-0 rounded-full" style="width:${Math.max(0, Math.min(100, fill)).toFixed(1)}%;background:${met ? col : `color-mix(in srgb, ${col} 50%, transparent)`}"></div>
          ${mark != null ? `<div class="absolute -top-0.5 -bottom-0.5 w-0.5 rounded bg-slate-300" style="left:calc(${Math.min(100, mark).toFixed(1)}% - 1px)"></div>` : ''}
        </div>`;
}
// Kurzer Stand eines Ziels → { frac, wert, text } für die Zeile mit Ring (27.12.2026); frac null = kein Anteil
export function goalStand(g, ev) {
  const text = goalNeedText(g, ev);
  const kurz = /nicht mehr erreichbar/.test(text) ? 'Gerade nicht erreichbar' : text.replace(/ (diese Woche bis|bis zur Zielerfüllung).*$/, '');
  if (g.endedAt) return { frac: null, wert: '', text: 'Beendet' };
  if (g.type === 'next_level' && g.achievedAt) return { frac: 1, wert: '', text: 'Erreicht' };
  if (goalNotStarted(g)) return { frac: 0, wert: '', text: `Ab ${new Date(goalStartMs(g)).toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit' })}` };
  if (g.type === 'streak') return { frac: null, wert: goalNum(ev.cur), text: 'In Folge' };
  let n = 0, ziel = 0;
  if (g.type === 'next_level') { ziel = ev.need || 1; n = Math.min(ev.n || 0, ziel); }
  else if (g.type === 'regular') { ziel = Math.ceil(g.target); n = ev.n; }
  else if (g.type === 'repeat') (ev.rows || []).filter(x => x.total).forEach(x => { const z = Math.ceil(g.target / 100 * x.total - 1e-9); ziel += z; n += Math.min(x.done, z); });
  // Any Percent/Flash: bis zur Erfüllung zählt die Zielmenge (16/18), danach alle hängenden Routen (43/43 statt 43/41)
  else { ziel = ev.met ? ev.total : Math.ceil(g.target / 100 * (ev.total || 0) - 1e-9); n = ev.done || 0; }
  if (!ziel) return { frac: 0, wert: '', text: g.type === 'repeat' ? 'Noch keine Tops' : 'Gerade hängt keine Route' };
  return { frac: ev.met ? 1 : n / ziel, wert: `${goalNum(n)}/${ziel}`, text: ev.met ? (g.type === 'regular' ? 'Woche erfüllt' : 'Erfüllt') : kurz };
}
// Ring je Ziel (Statistik + Logbuch): Stand als Zahl in der Mitte, ohne Zahl das Symbol
export function goalRingHtml(g, s, ort) {
  const neon = goalNeon(g), blass = neon && !s.frac;   // ein Top reicht: voller, blasser Neon-Ring statt eines leeren
  const mitte = s.wert ? `<b class="ziel-zahl${neon ? ' neon-text' : ''}${s.wert.length > 4 ? ' lang' : ''}">${s.wert}</b>` : goalSymbolHtml(g);
  return `<span class="ziel-ring">${homeRingHtml(blass ? 1 : s.frac, goalColor(g), mitte, neon, `${ort}-${escapeHtmlText(String(g.id))}`, blass)}</span>`;
}
export const goalSymbolHtml = g => `<span class="ziel-symbol ${goalNeon(g) ? 'neon-ico' : 'ico-cur'}"${goalNeon(g) ? '' : ` style="color:${goalColor(g)}"`}>${GOAL_TYPES[g.type]?.icon || '🎯'}</span>`;
export function goalProgressHtml(g, ev) {
  const col = goalColor(g);
  const bar = (fill, mark, met) => goalBarHtml(g, fill, mark, met);
  const row = (sub, val, tgt, unit) => `<div class="flex items-baseline justify-between gap-2 text-[11px]">
          <span class="text-slate-400 truncate">${escapeHtmlText(sub)}</span>
          <span class="tabular-nums flex-shrink-0"><b class="text-slate-100">${val}</b> <span class="text-slate-500">/ ${tgt}</span>${unit ? ` <span class="text-slate-500">${unit}</span>` : ''}</span>
        </div>`;
  if (g.type === 'next_level') return g.achievedAt ? '' : goalWerteHtml([['Offene Boulder', ev.open]]);
  if (g.type === 'streak') {
    // Letzte Routen der Serie als Punkte: geschafft = Zielfarbe, offen = Ring, gerissen = dunkel mit ✕
    const dots = ev.seq.slice(-14).map(x => x.s === 'done'
      ? `<span class="w-3.5 h-3.5 rounded-full flex-shrink-0" style="background:${col}" title="${escapeHtmlText(ownRouteLabel(x.r))}"></span>`
      : x.s === 'open'
        ? `<span class="w-3.5 h-3.5 rounded-full flex-shrink-0 border-2" style="border-color:color-mix(in srgb, ${col} 55%, transparent)" title="${escapeHtmlText(ownRouteLabel(x.r))} · noch offen"></span>`
        : `<span class="w-3.5 h-3.5 rounded-full flex-shrink-0 bg-slate-700 text-slate-400 text-[8px] leading-[14px] text-center ico-cur" title="${escapeHtmlText(ownRouteLabel(x.r))} · Serie gerissen">✕</span>`).join('');
    const info = [ev.best > ev.cur ? `Bestwert: ${ev.best}` : '', ev.open ? `${ev.open} neue ${ev.open === 1 ? 'Route hängt' : 'Routen hängen'} noch offen` : ''].filter(Boolean);
    if (!ev.seq.length) return `<p class="text-[11px] text-slate-400">Noch keine neu geschraubte Route in diesem Grad seit dem Start.</p>`;
    return `<div class="flex flex-wrap gap-1">${dots}</div>` + (info.length ? `<p class="text-[11px] text-slate-400">${escapeHtmlText(info.join(' · '))}</p>` : '');
  }
  if (g.type === 'any_percent') {
    if (!ev.total) return `<p class="text-[11px] text-slate-400">Gerade hängt kein Boulder in diesem Grad.</p>`;
    return goalWerteHtml([['Getoppt', `${ev.done}/${ev.total}`], ['Anteil', `${goalNum(ev.pct)} %`]]);
  }
  if (g.type === 'repeat') {
    if (!ev.total) return `<p class="text-[11px] text-slate-400">Noch keine Tops an hängenden Bouldern in dieser Spanne.</p>`;
    return ev.rows.map(x => x.total
      ? row(`${x.grade}: ${x.done} von ${x.total} wiederholt`, `${goalNum(x.pct)} %`, `${goalNum(g.target)} %`) + bar(x.pct, g.target, x.pct >= g.target)
      : `<p class="text-[11px] text-slate-500">${escapeHtmlText(x.grade)}: noch keine Tops</p>`).join('');
  }
  if (g.type === 'flash') {
    if (!ev.total) return `<p class="text-[11px] text-slate-400">Gerade hängt kein Boulder in diesem Grad.</p>`;
    return goalWerteHtml([['Geflasht', `${ev.done}/${ev.total}`], ['Anteil', `${goalNum(ev.pct)} %`]]);
  }
  const pause = goalRegularPauseOpen(g);
  return goalWerteHtml([['Wochen in Folge', ev.streak || 0], ['Rekord', Math.max(ev.best || 0, ev.streak || 0)]])
    + (pause ? `<p class="text-xs text-sky-300">${escapeHtmlText(`⏸ Flamme pausiert seit ${goalDate(Date.parse(pause.from + 'T00:00:00'))}`)}</p>`
      : ev.retten ? '<p class="text-xs text-slate-300">Letztes Mal fehlte eine Session. Schaffst du dein Ziel diese Woche, brennt deine Flamme weiter.</p>' : '');
}

// Ein Kasten je Ziel (27.12.2026): Ring mit Stand, Titel, „Noch …“; aufgeklappt Zahlen, Verlauf und Knöpfe, Seltenes im ⋯-Menü
export let goalsSortieren = false;   // Griffe zum Umsortieren zeigen (Knopf neben der Überschrift)
export function goalsSortierenUmschalten() { goalsSortieren = !goalsSortieren; assignGoalsOpenId(null); renderLogbookGoals(); }
export function goalCardHtml(g) {
  const id = escapeHtmlText(String(g.id));
  const open = goalsOpenId === String(g.id);
  const ev = goalEval(g), s = goalStand(g, ev);
  let detail = '';
  if (open) {
    const facts = [`${g.gym || 'Alle Hallen'}`, `Seit ${goalDate(goalStartMs(g) || Date.now())}`];
    if (g.type === 'next_level' && ev.first) facts.push(`Erster Top: ${ownRouteLabel(ev.first)}`);
    if (g.achievedAt) facts.push(`${g.type === 'next_level' ? 'Erreicht am' : 'Zum ersten Mal erfüllt am'} ${goalDate(Date.parse(g.achievedAt))}`);
    if (g.endedAt) facts.push(`Beendet am ${goalDate(Date.parse(g.endedAt))}`);
    // Hallenkarte der Ziel-Halle mit gesetztem Zielfilter (nur Ziele, die der Kartenfilter anbietet)
    const onMap = g.gym && scales[g.gym] && mapGoalFilterItems(g.gym).some(x => String(x.id) === String(g.id));
    const L = goalLists.byGoal.get(String(g.id)), mitTodo = onMap && currentAuthUser && !goalLists.missing;
    const todo = L ? goalTodoStats(g, L) : null;
    const progress = (goalIsDone(g) && g.type !== 'next_level' && g.type !== 'streak') || goalNotStarted(g) ? '' : goalProgressHtml(g, ev);
    detail = `<div class="ziel-detail">
            ${progress}
            ${g.type !== 'next_level' && g.type !== 'streak' && !g.endedAt ? goalPeriodHtml(g) : ''}
            <p class="text-xs text-slate-400 leading-relaxed">${facts.map(f => `<span class="block">${escapeHtmlText(f)}</span>`).join('')}</p>
            <div class="flex items-center gap-2">
              ${onMap ? `<button type="button" data-gym="${escapeHtmlText(g.gym)}" data-on-click="openMapFiltered(this.dataset.gym, 'goal', '${id}')" class="gs-schalter">🗺️ <span>Karte</span></button>` : ''}
              ${mitTodo ? `<button type="button" data-on-click="${L ? 'goalTodoShow' : 'goalTodoEdit'}('${id}')" class="gs-schalter ico-cur" title="${L ? 'To-do-Liste auf der Karte zeigen' : 'To-do-Liste anlegen'}">☑ <span>To-do</span>${todo ? ` <span>${todo.done}/${todo.total}</span>` : ''}</button>` : ''}
              ${g.endedAt || onMap ? '' : `<button type="button" data-on-click="openGoalModal('${id}')" class="gs-schalter">Bearbeiten</button>`}
              <details class="punkt-menue hoch ml-auto">
                <summary title="Mehr" aria-label="Mehr">⋯</summary>
                <div>${g.endedAt || !onMap ? '' : `<button type="button" data-on-click="openGoalModal('${id}')">Bearbeiten</button>`}
                  ${L && mitTodo ? `<button type="button" data-on-click="goalTodoEdit('${id}')">To-do-Routen ändern</button>` : ''}
                  ${g.type === 'regular' && !goalIsDone(g) ? `<button type="button" data-on-click="toggleRegularPause('${id}')">${goalRegularPauseOpen(g) ? '⏵ Pause beenden' : '⏸ Flamme pausieren'}</button>` : ''}
                  ${goalIsDone(g) ? '' : `<button type="button" data-on-click="endGoal('${id}')">Beenden</button>`}
                  ${g.type === 'next_level' && g.achievedAt && !g.endedAt ? `<button type="button" data-on-click="resetGoal('${id}')">↺ Zurücksetzen</button>` : ''}
                  <button type="button" data-on-click="deleteGoal('${id}')" class="text-red-400">Löschen</button></div>
              </details>
            </div>
          </div>`;
  }
  // Erfüllt (31.12.2026): Rahmen leuchtet in der Farbe des Zieltyps, Next Level im Neon-Verlauf (stile.css)
  const erfuellt = !g.endedAt && !goalNotStarted(g) && (g.type === 'next_level' ? !!g.achievedAt : !!ev.met);
  const halle = new Set(goals.map(x => x.gym).filter(Boolean)).size > 1 ? g.gym || 'Alle Hallen' : '';
  const griff = goalsSortieren && !goalIsDone(g);
  const kopf = `${goalRingHtml(g, s, 'lb')}
            <span class="flex-1 min-w-0"><b class="ziel-titel">${escapeHtmlText(goalTitle(g))}</b>
              <span class="block text-sm text-slate-400 leading-snug"><span class="ziel-stand">${escapeHtmlText(s.text)}</span>${halle ? ` · <span>${escapeHtmlText(halle)}</span>` : ''}</span></span>`;
  return `<article class="goal-row kasten-flaeche${erfuellt ? ` erfuellt${goalNeon(g) ? ' neon' : ''}` : goalIsDone(g) ? ' opacity-80' : ''}"${erfuellt ? ` style="--z:${goalColor(g)}"` : ''} data-goal-id="${id}">
          ${griff ? `<div data-on-pointerdown="goalDragStart(event, '${id}')" title="Ziehen zum Umsortieren" class="ziel-kopf goal-grip cursor-grab">${kopf}
            <svg class="flex-shrink-0 text-slate-400" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M4 9h16M4 15h16"/></svg></div>`
      : `<button type="button" data-on-click="toggleGoalCard('${id}')" aria-expanded="${open}" class="ziel-kopf">${kopf}
            <svg class="w-4 h-4 flex-shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg></button>`}
          ${detail}
        </article>`;
}

// ---------- Ziel-Rechner + To-do-Liste (Nutzer*in 23.12.2026) ----------
// „Noch N“: wie viele Routen bis zum Ziel fehlen (je Zieltyp; Serie hat kein festes Ende → keine Angabe)
export function goalNeedText(g, ev) {
  if (!ev || goalIsDone(g) || goalNotStarted(g)) return '';
  const need = (pct, total, done) => Math.ceil(pct / 100 * total - 1e-9) - done;
  if (g.type === 'any_percent') {
    if (!ev.total || ev.met) return '';
    const n = need(g.target, ev.total, ev.done);
    return n > 0 ? `Noch ${n} ${n === 1 ? 'Top' : 'Tops'} bis zur Zielerfüllung` : '';
  }
  if (g.type === 'repeat') {
    const parts = (ev.rows || []).filter(x => x.total && x.pct < g.target)
      .map(x => need(g.target, x.total, x.done)).filter(n => n > 0);
    const n = parts.reduce((a, b) => a + b, 0);
    return n > 0 ? `Noch ${n} ${n === 1 ? 'Wiederholung' : 'Wiederholungen'} bis zur Zielerfüllung` : '';
  }
  if (g.type === 'flash') {
    if (!ev.total || ev.met) return '';
    const n = need(g.target, ev.total, ev.done);
    if (n <= 0) return '';
    // reichen die noch flashbaren (unversuchten) Boulder nicht, geht es erst wieder mit neu geschraubten
    if (n > ev.total - ev.done - ev.lost) return `Noch ${n} ${n === 1 ? 'Flash' : 'Flashes'} – mit den hängenden Bouldern nicht mehr erreichbar`;
    return `Noch ${n} ${n === 1 ? 'Flash' : 'Flashes'} bis zur Zielerfüllung`;
  }
  if (g.type === 'next_level') { const k = Math.max(1, (ev.need || 1) - (ev.n || 0)); return g.achievedAt ? '' : `Noch ${k} ${k === 1 ? 'Top' : 'Tops'} bis zur Zielerfüllung`; }
  if (g.type === 'regular') { const k = Math.ceil(g.target - ev.n); return ev.met || k <= 0 ? '' : `Noch ${k} ${k === 1 ? 'Session' : 'Sessions'} diese Woche bis zur Zielerfüllung`; }
  return '';
}
// Verknüpfte To-do-Listen aller Ziele (route_lists.goal_id, SQL 17ze): goalId → { id, name, gymId, routeIds }
export let goalLists = { loaded: false, loading: null, uid: null, missing: false, byGoal: new Map() };
export async function goalListsLoad() {
  if (!currentAuthUser || goalLists.loading) return;
  goalLists.loading = (async () => {
    const { data, error } = await supabaseClient.from('route_lists').select('id, name, goal_id, gym_id, route_list_items(route_id)')
      .eq('user_id', currentAuthUser.id).not('goal_id', 'is', null);
    goalLists.missing = !!error;
    goalLists.byGoal = new Map((error ? [] : data || []).map(l => [String(l.goal_id),
      { id: String(l.id), name: l.name, gymId: String(l.gym_id), routeIds: (l.route_list_items || []).map(i => String(i.route_id)) }]));
    goalLists.loaded = true; goalLists.uid = currentAuthUser.id;
  })();
  try { await goalLists.loading; } finally { goalLists.loading = null; }
  renderLogbookGoals();
}
export function goalListsInvalidate() { goalLists.loaded = false; renderLogbookGoals(); }
// Stand der To-do-Liste: hängende Routen der Liste, „erledigt“ = bringt für das Ziel nichts mehr (wie der Kartenfilter)
export function goalTodoStats(g, L) {
  const routes = L.routeIds.map(id => mapRoutes.find(r => String(r.id) === id)).filter(Boolean);
  return { total: routes.length, done: routes.filter(r => !routeMatchesMapGoal(r, g)).length };
}
// Karte mit dem Zielfilter im Auswahlmodus öffnen; ✓ speichert die To-do-Liste (neu oder geändert)
export async function goalTodoEdit(id) {
  const g = goals.find(x => String(x.id) === String(id));
  if (!g || !scales[g.gym]) return;
  closeLogbook();
  openMapFiltered(g.gym, 'goal', String(g.id));
  await rlLoad(true);
  const L = RL.mine.find(l => l.goalId === String(g.id));
  const picked = new Map(L ? L.items.filter(it => !rlItemRoute(it).archived).map(it => [it.routeId, chNormId(it.routeId)]) : []);
  const before = new Set(picked.keys());
  routeMapPickStart({ gym: g.gym, picked, label: 'die To-do-Liste', title: `${GOAL_TYPES[g.type]?.icon || '🎯'} ${goalTitle(g)}`,
    done: () => {
      const same = picked.size === before.size && [...picked.keys()].every(k => before.has(k));
      if (!same) goalTodoSave(g, L, picked);
    } });
}
export async function goalTodoSave(g, L, picked) {
  try {
    let lid = L?.id;
    if (!lid) {
      const gymId = scales[g.gym]?.db_id;
      const { data, error } = await supabaseClient.from('route_lists').insert({ user_id: currentAuthUser.id, gym_id: gymId,
        name: `Ziel: ${goalTitle(g)}`.slice(0, 60), shared: false, goal_id: g.id }).select('id').single();
      if (error) throw error;
      lid = String(data.id);
    }
    await rlSyncItems(lid, picked);
    await rlLoad(true);
    goalListsInvalidate();
    showAppToast(`☑ To-do-Liste gespeichert (${picked.size} ${picked.size === 1 ? 'Route' : 'Routen'})`);
  } catch (err) {
    alert(/goal_id/i.test(err.message || '') ? 'Für To-do-Listen fehlt noch ein Datenbank-Update (supabase_route_list_goal.sql).'
      : /relation|does not exist|schema cache/i.test(err.message || '') ? 'Routenlisten sind noch nicht eingerichtet (supabase_route_lists.sql ausführen).'
      : 'Fehler beim Speichern: ' + (err.message || err));
  }
}
// Karte mit den Routen der To-do-Liste (Filter „Meine Listen“)
export async function goalTodoShow(id) {
  const g = goals.find(x => String(x.id) === String(id)), L = goalLists.byGoal.get(String(id));
  if (!g || !L || !scales[g.gym]) return;
  closeLogbook();
  openMapFiltered(g.gym, '');
  await rlLoad(true);
  // Filterzustand selbst setzen: die Filterliste wird nachgeladen und richtet ihre Häkchen nach mapFilters.challenges
  await loadMapChallengeFilter();
  mapFilters.challenges = ['list:' + L.id];
  renderMapChallengeFilter();
  applyMapFilters();
}
// Aktive Ziele in eigener Reihenfolge (sort aus params); noch nie sortierte (neue) Ziele oben, untereinander neueste zuerst
export function goalsActiveSorted() {
  const ts = v => (v ? Date.parse(v) : 0) || 0;
  return goals.filter(g => !goalIsDone(g)).sort((a, b) => (a.sort ?? -1) - (b.sort ?? -1) || ts(b.createdAt) - ts(a.createdAt));
}
// ---------- Ziele umsortieren: Griff gedrückt halten und ziehen (Pointer-Ereignisse, gehen auch auf dem Handy) ----------
export let goalDrag = null;
export function goalDragStart(e, id) {
  const row = e.target.closest('.goal-row'), list = document.getElementById('goal-sort-list');
  if (!row || !list || goalDrag) return;
  e.preventDefault();
  const r = row.getBoundingClientRect();
  goalDrag = { id: String(id), row, list, offset: e.clientY - r.top, pointerId: e.pointerId, moved: false };
  row.classList.add('goal-dragging');
  document.addEventListener('pointermove', goalDragMove, { passive: false });
  document.addEventListener('pointerup', goalDragEnd);
  document.addEventListener('pointercancel', goalDragEnd);
}
export function goalDragMove(e) {
  const d = goalDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  e.preventDefault();
  // Zeile folgt dem Finger; über der Mitte einer Nachbarzeile tauscht sie den Platz
  const rows = Array.from(d.list.children).filter(x => x !== d.row);
  const y = e.clientY;
  const before = rows.find(x => { const b = x.getBoundingClientRect(); return y < b.top + b.height / 2; }) || null;
  if (before !== d.row.nextElementSibling) { d.list.insertBefore(d.row, before); d.moved = true; }
  const b = d.row.getBoundingClientRect();
  d.row.style.transform = `translateY(${(y - d.offset - b.top + (parseFloat(d.row.dataset.dy) || 0)).toFixed(1)}px)`;
  d.row.dataset.dy = String(y - d.offset - b.top + (parseFloat(d.row.dataset.dy) || 0));
  // Am Rand des Logbuchs mitscrollen
  const sc = d.list.closest('.overflow-y-auto');
  if (sc) { const sb = sc.getBoundingClientRect(); if (y < sb.top + 40) sc.scrollTop -= 8; else if (y > sb.bottom - 40) sc.scrollTop += 8; }
}
export async function goalDragEnd(e) {
  const d = goalDrag;
  if (!d || (e && e.pointerId !== d.pointerId)) return;
  document.removeEventListener('pointermove', goalDragMove);
  document.removeEventListener('pointerup', goalDragEnd);
  document.removeEventListener('pointercancel', goalDragEnd);
  d.row.classList.remove('goal-dragging');
  d.row.style.transform = ''; delete d.row.dataset.dy;
  goalDrag = null;
  if (!d.moved) return;
  const ids = Array.from(d.list.children).map(x => x.dataset.goalId);
  const changed = [];
  ids.forEach((gid, i) => { const g = goals.find(x => String(x.id) === gid); if (g && g.sort !== i) { g.sort = i; changed.push(g); } });
  saveGoalsLocal();
  renderLogbookGoals();
  for (const g of changed) await goalPersist(g, true);
}
export function renderLogbookGoals() {
  if (currentAuthUser && (!goalLists.loaded || goalLists.uid !== currentAuthUser.id) && !goalLists.loading) goalListsLoad();
  renderStatsGoals();   // Kurzübersicht in der Statistik bleibt mit jeder Änderung aktuell
  renderHomeStreak();   // ebenso die Flamme und „Steht an“ auf der Startseite
  renderHomeFocus();
  const box = document.getElementById('logbook-goals-list');
  if (!box) return;
  const hint = currentAuthUser && goalsDbMissing
    ? `<p class="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">Ziele brauchen noch eine Erweiterung der Datenbank (supabase_goals.sql).</p>` : '';
  if (!goals.length) {
    box.innerHTML = hint + '<p class="text-sm text-slate-400 py-4">Noch keine Ziele. Setze dir eines – zum Beispiel den nächsten Grad in deiner Halle.</p>';
    return;
  }
  const ts = v => (v ? Date.parse(v) : 0) || 0;
  const active = goalsActiveSorted();
  const done = goals.filter(goalIsDone).sort((a, b) => ts(b.endedAt || b.achievedAt) - ts(a.endedAt || a.achievedAt));
  if (active.length < 2) goalsSortieren = false;
  const knopf = active.length > 1 ? `<button type="button" data-on-click="goalsSortierenUmschalten()" class="gs-schalter${goalsSortieren ? ' an' : ''}">${goalsSortieren ? 'Fertig' : 'Sortieren'}</button>` : '';
  const section = (title, list, extra, id) => list.length ? `<section class="space-y-2.5"><div class="leiste-abschnitt"><h4 class="gs-titel">${title}</h4>${extra}</div><div class="space-y-3"${id}>${list.map(goalCardHtml).join('')}</div></section>` : '';
  box.innerHTML = hint + section('Aktive Ziele', active, knopf, ' id="goal-sort-list"') + section('Erreicht &amp; beendet', done, '', '');
}
// Statistik: aktive Ziele als große Ringe nebeneinander (27.12.2026); ein Tipp öffnet das Ziel mit allen Einzelheiten im Logbuch.
export const STATS_GOALS_MAX = 4;
export function renderStatsGoals() {
  const box = document.getElementById('stats-goals');
  if (!box) return;
  const active = goalsActiveSorted();
  const gezeigt = active.slice(0, STATS_GOALS_MAX);
  const rows = gezeigt.map(g => {
    const s = goalStand(g, goalEval(g)), [name, rest] = goalTitelTeile(g);
    return `<button type="button" data-on-click="statsGoalOpen(${jsAttrArg(String(g.id))})" class="ziel-kachel">${goalRingHtml(g, s, 'st')}
      <b class="ziel-name">${s.wert ? goalSymbolHtml(g) : ''}<span>${escapeHtmlText(name)}</span></b>
      ${rest ? `<span class="text-slate-200">${escapeHtmlText(rest)}</span>` : ''}<span class="text-slate-400">${escapeHtmlText(s.text)}</span></button>`;
  }).join('');
  box.innerHTML = `<div class="flex items-center justify-between gap-3">
      <h4 class="gs-titel">Meine Ziele</h4>
      ${active.length ? `<button type="button" data-on-click="openLogbook('goals')" class="gs-schalter">${active.length > STATS_GOALS_MAX ? `Alle ${active.length}` : 'Alle'} ›</button>` : ''}
    </div>
    ${active.length ? `<div class="ziel-raster" data-n="${gezeigt.length}">${rows}</div>`
      : `<p class="text-sm text-slate-400">Zum Beispiel den nächsten Grad schaffen oder jede Woche zweimal bouldern.</p>
        <button type="button" data-on-click="openGoalModal()" class="gs-schalter an">Ziel setzen</button>`}`;
}
// Titel in zwei kurzen Zeilen für die Kacheln: [Name, Grad/Anteil]
export function goalTitelTeile(g) {
  if (g.type === 'next_level') return ['Next Level', gradMitLevel(g.grade || '')];
  if (g.type === 'regular') return ['Regular', `${goalNum(g.target, 1)}× pro Woche`];
  if (g.type === 'streak') return ['Serie', g.grade || ''];
  if (g.type === 'repeat') return ['Doppelt', goalRepeatSpanLabel(g)];
  return [g.type === 'flash' ? 'Flash' : 'Any %', g.grade || ''];
}
export function statsGoalOpen(id) {
  assignGoalsOpenId(String(id));
  openLogbook('goals');
  [...document.querySelectorAll('#logbook-goals-list [data-goal-id]')].find(x => x.dataset.goalId === String(id))?.scrollIntoView({ block: 'center' });
}
export function toggleGoalCard(id) {
  assignGoalsOpenId(goalsOpenId === String(id) ? null : String(id));
  renderLogbookGoals();
}
export function setGoalsPeriod(k) {
  if (!GOAL_PERIODS[k]) return;
  assignGoalsPeriod(k);
  saveStorage('boulder_goals_period', k);
  renderLogbookGoals();
}

// ---------- Speichern ----------
export function goalFromRow(row) {
  const p = row.params || {};
  return { id: row.id, type: row.type, gym: row.gym || null, grade: p.grade || null, gradeTo: p.gradeTo || null, target: p.target != null ? Number(p.target) : null,
    weekDone: p.weekDone || null,   // Regular und Prozentziele: Montag der zuletzt gefeierten Woche
    missed: !!p.missed,             // Prozentziele: war nach dem Erfüllen wieder offen (neue Routen)
    targets: Array.isArray(p.targets) ? p.targets : null,   // Regular: Zielwert-Verlauf (frühere Wochen behalten ihren Wert)
    pauses: Array.isArray(p.pauses) ? p.pauses : [],         // Regular: Pausen der Flamme
    mode: p.mode === 'top' ? 'top' : 'flash',                // Serie: Flash oder Durchstieg
    sort: Number.isFinite(+p.sort) && p.sort !== null && p.sort !== '' ? +p.sort : null,   // eigene Reihenfolge (Ziehen im Logbuch)
    startDate: row.start_date, achievedAt: row.achieved_at || null, endedAt: row.ended_at || null, createdAt: row.created_at || null };
}
// Angemeldet: in die Datenbank; als Gast nur auf diesem Gerät (saveGoalsLocal)
export async function goalPersist(g, silent) {
  if (!currentAuthUser) {
    if (!g.id) g.id = 'local-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    return true;
  }
  const row = {
    user_id: currentAuthUser.id, type: g.type, gym: g.gym || null,
    params: { grade: g.grade || null, target: g.target ?? null, ...(g.type === 'repeat' ? { gradeTo: g.gradeTo || g.grade || null } : {}),
      ...(g.type === 'streak' ? { mode: g.mode === 'top' ? 'top' : 'flash' } : {}),
      ...(g.sort != null ? { sort: g.sort } : {}),
      ...((g.type === 'regular' || GOAL_PROZENT.includes(g.type)) && g.weekDone ? { weekDone: g.weekDone } : {}),
      ...(GOAL_PROZENT.includes(g.type) && g.missed ? { missed: true } : {}),
      ...(g.type === 'regular' && g.targets && g.targets.length ? { targets: g.targets } : {}),
      ...(g.type === 'regular' && g.pauses && g.pauses.length ? { pauses: g.pauses } : {}) },
    start_date: g.startDate, achieved_at: g.achievedAt || null, ended_at: g.endedAt || null
  };
  if (g.id) row.id = g.id;
  const { data, error } = await supabaseClient.from('goals').upsert(row).select('id').single();
  if (error && /goals_type_check/i.test(error.message || '')) {
    // Tabelle da, neuer Zieltyp aber noch nicht erlaubt
    if (!silent) alert(g.type === 'streak' ? 'Für das Ziel „Serie“ fehlt noch eine Erweiterung der Datenbank. Bitte konto/supabase_goal_streak.sql im Supabase SQL-Editor ausführen.'
      : 'Für dieses Ziel fehlt noch eine Erweiterung der Datenbank. Bitte supabase_route_repeats.sql im Supabase SQL-Editor ausführen.');
    return false;
  }
  if (error) {
    if (goalsTableMissing(error)) assignGoalsDbMissing(true);
    if (silent) console.warn('Ziel konnte nicht gespeichert werden:', error.message);
    else alert(goalsDbMissing ? GOAL_DB_MISSING_MSG : 'Ziel konnte nicht gespeichert werden: ' + error.message);
    return false;
  }
  assignGoalsDbMissing(false);
  g.id = data.id;
  return true;
}
export function saveGoalsLocal() { if (!currentAuthUser) saveStorage('boulder_goals', goals); }

// ---------- Ziel setzen / bearbeiten ----------
export function goalGymLevels(gym) { return gymGradeLevels(gym); }
export function goalFormFill(type) {
  document.getElementById('g-type').value = type;
  const editing = !!document.getElementById('g-edit-id').value;
  document.getElementById('g-type-grid').innerHTML = Object.entries(GOAL_TYPES).map(([k, t]) => {
    const on = k === type;
    return `<button type="button" ${editing && !on ? 'disabled' : ''} data-on-click="goalFormFill('${k}')" aria-pressed="${on}"><span class="wahl-ico">${t.icon}</span><span>${escapeHtmlText(t.name)}</span></button>`;
  }).join('');
  document.getElementById('g-type-desc').innerText = GOAL_TYPES[type].desc;
  document.getElementById('g-type-regeln').innerText = GOAL_TYPES[type].regeln;
  document.getElementById('g-gym-wrap').classList.toggle('hidden', type === 'regular');
  // Doppelt hält besser: Levelspanne statt einzelnem Grad
  document.getElementById('g-grade-col').classList.toggle('hidden', type === 'repeat' || type === 'regular');
  document.getElementById('g-range-wrap').classList.toggle('hidden', type !== 'repeat');
  document.getElementById('g-target-wrap').classList.toggle('hidden', type === 'next_level' || type === 'streak');
  document.getElementById('g-mode-wrap').classList.toggle('hidden', type !== 'streak');
  document.getElementById('g-nl-wrap').classList.toggle('hidden', type !== 'next_level');
  if (!editing) { goalSetMode('flash'); goalSetNlCount(1); }
  const t = document.getElementById('g-target');
  const label = document.getElementById('g-target-label'), unit = document.getElementById('g-target-unit');
  if (type === 'regular') { label.innerText = 'Sessions pro Woche'; unit.innerText = 'pro Woche'; t.min = '0.5'; t.max = '14'; t.step = '0.5'; }
  else { label.innerText = type === 'flash' ? 'Anteil der hängenden Boulder (geflasht)' : type === 'repeat' ? 'Anteil wiederholter Tops (je Grad)' : 'Anteil der hängenden Boulder'; unit.innerText = '%'; t.min = '1'; t.max = '100'; t.step = '1'; }
  if (!editing) t.value = { any_percent: 70, flash: 50, regular: 2, repeat: 50 }[type] || '';
  goalFormGymChanged(true);
  document.getElementById('g-error').classList.add('hidden');
}
// Grad-Auswahl aus der Skala der Halle; Next Level schlägt den Grad über dem besten bisherigen Top vor
export function goalFormGymChanged(keepGrade) {
  const gym = document.getElementById('g-gym').value;
  const sel = document.getElementById('g-grade');
  const prev = keepGrade ? sel.value : '';
  const levels = goalGymLevels(gym), sc = scales[gym] || {};
  sel.innerHTML = levels.length
    ? levels.map(l => `<option value="${escapeHtmlText(l)}">${escapeHtmlText(levelLabel(sc, l))}</option>`).join('')
    : '<option value="">– keine Grade im Hallenprofil –</option>';
  // Levelspanne (Doppelt hält besser): beim Hallenwechsel neu vorschlagen – die drei Grade bis zu deinem besten Top
  const best = goalRoutes(gym, true).filter(r => goalIsTop(r.interaction?.status)).reduce((m, r) => Math.max(m, routeGradeValue(gym, r) || 0), 0);
  if (!keepGrade || !goalRangeReady) {
    const hi = Math.min(Math.max(best - 1, Math.min(2, levels.length - 1)), Math.max(0, levels.length - 1));
    goalRangeSet(Math.max(0, hi - 2), hi);
  }
  if (prev && levels.includes(prev)) { sel.value = prev; return; }
  if (!levels.length) return;
  if (document.getElementById('g-type').value === 'next_level') {
    sel.value = levels[Math.min(best, levels.length - 1)];
  }
}
// Schieberegler mit zwei Griffen: Indizes in gymGradeLevels der gewählten Halle
export let goalRangeReady = false;
export function goalRangeSet(a, b) {
  const levels = goalGymLevels(document.getElementById('g-gym').value);
  const max = Math.max(0, levels.length - 1);
  const from = document.getElementById('g-range-from'), to = document.getElementById('g-range-to');
  from.max = to.max = String(max);
  from.value = String(Math.min(Math.max(0, a), max));
  to.value = String(Math.min(Math.max(0, b), max));
  goalRangeReady = levels.length > 0;
  goalRangeInput();
}
export function goalRangeInput(which) {
  const from = document.getElementById('g-range-from'), to = document.getElementById('g-range-to');
  let a = +from.value, b = +to.value;
  if (a > b) { if (which === 'from') { b = a; to.value = String(b); } else { a = b; from.value = String(a); } }   // Griffe schieben sich gegenseitig
  const levels = goalGymLevels(document.getElementById('g-gym').value), max = +from.max || 0;
  const fill = document.getElementById('g-range-fill');
  // Füllung zwischen den Griffen (Griffmitte: halbe Griffbreite Rand links/rechts)
  const pos = v => max ? `calc(${(v / max * 100).toFixed(2)}% + ${(0.625 - v / max * 1.25).toFixed(3)}rem)` : '0.625rem';
  fill.style.left = pos(a);
  fill.style.width = `calc(${pos(b)} - ${pos(a)})`;
  // Oberer Griff liegt bei gleichen Werten vorn, damit man die Spanne wieder aufziehen kann
  from.style.zIndex = a === max ? '3' : '1';
  to.style.zIndex = '2';
  document.getElementById('g-range-label').innerText = !levels.length ? '–'
    : a === b ? levels[a] : `${levels[a]} – ${levels[b]}`;
}
export function openGoalModal(editId, presetType) {
  const g = editId ? goals.find(x => String(x.id) === String(editId)) : null;
  document.getElementById('goal-modal-title').innerText = g ? 'Ziel bearbeiten' : 'Ziel setzen';
  document.getElementById('g-edit-id').value = g ? g.id : '';
  const gyms = Object.keys(scales);
  const gymSel = document.getElementById('g-gym');
  gymSel.innerHTML = gymOptionsHtml(gyms);
  const fallback = (homeGym && scales[homeGym]) ? homeGym : (scales[getMapGymName()] ? getMapGymName() : gyms[0] || '');
  gymSel.value = g && g.gym && scales[g.gym] ? g.gym : fallback;
  document.getElementById('g-start').value = g ? String(g.startDate || '').slice(0, 10) : todayLocalIso();
  goalRangeReady = false;   // Levelspanne für dieses Formular neu vorschlagen bzw. übernehmen
  if (g) {
    document.getElementById('g-target').value = g.target ?? '';
    goalFormFill(g.type);
    if (g.grade) document.getElementById('g-grade').value = g.grade;
    if (g.type === 'streak') goalSetMode(g.mode);
    if (g.type === 'next_level') goalSetNlCount(goalNlNeed(g));
    if (g.type === 'repeat') {
      const lv = goalGymLevels(gymSel.value);
      if (lv.includes(g.grade)) goalRangeSet(lv.indexOf(g.grade), lv.indexOf(g.gradeTo || g.grade));
    }
  } else {
    goalFormFill(presetType && GOAL_TYPES[presetType] ? presetType : 'next_level');
  }
  openModal('goal-modal');
}
// Serie: Flash oder Durchstieg (beim Bearbeiten fest, sonst änderte sich die laufende Serie rückwirkend)
export function goalSetMode(m) {
  const mode = m === 'top' ? 'top' : 'flash';
  document.getElementById('g-mode').value = mode;
  const editing = !!document.getElementById('g-edit-id').value;
  for (const k of ['flash', 'top']) {
    const b = document.getElementById('g-mode-' + k), on = k === mode;
    b.setAttribute('aria-pressed', String(on));
    b.disabled = editing && !on;
  }
}
// Next Level: wie viele Routen ab dem Zielgrad (1 / 5 / 10)
export function goalSetNlCount(n) {
  const v = [1, 5, 10].includes(+n) ? +n : 1;
  document.getElementById('g-nl').value = String(v);
  for (const k of [1, 5, 10]) {
    const b = document.getElementById('g-nl-' + k), on = k === v;
    if (b) b.setAttribute('aria-pressed', String(on));
  }
}
export function goalFormError(msg) {
  const el = document.getElementById('g-error');
  el.innerText = msg;
  el.classList.remove('hidden');
}
export async function saveGoal(e) {
  e.preventDefault();
  const id = document.getElementById('g-edit-id').value;
  const type = document.getElementById('g-type').value;
  if (!GOAL_TYPES[type]) return;
  const gym = type === 'regular' ? null : document.getElementById('g-gym').value;
  let grade = type === 'regular' ? null : document.getElementById('g-grade').value, gradeTo = null;
  if (type === 'repeat') {
    const lv = goalGymLevels(gym);
    grade = lv[+document.getElementById('g-range-from').value] || null;
    gradeTo = lv[+document.getElementById('g-range-to').value] || grade;
  }
  const mode = document.getElementById('g-mode').value === 'top' ? 'top' : 'flash';
  const target = type === 'streak' ? null : type === 'next_level' ? ([1, 5, 10].includes(+document.getElementById('g-nl').value) ? +document.getElementById('g-nl').value : 1) : parseFloat(String(document.getElementById('g-target').value).replace(',', '.'));
  const startDate = document.getElementById('g-start').value || todayLocalIso();
  if (type !== 'regular' && !gym) return goalFormError('Bitte wähle eine Halle.');
  if (type !== 'regular' && !grade) return goalFormError('Diese Halle hat im Hallenprofil keine Grade.');
  if ((type === 'any_percent' || type === 'flash' || type === 'repeat') && !(target >= 1 && target <= 100)) return goalFormError('Bitte gib einen Zielwert zwischen 1 und 100 % an.');
  if (type === 'regular' && !(target >= 0.5 && target <= 14)) return goalFormError('Bitte gib zwischen 0,5 und 14 Sessions pro Woche an.');

  const prev = id ? goals.find(x => String(x.id) === String(id)) : null;
  const g = prev ? { ...prev } : { createdAt: new Date().toISOString(), achievedAt: null, endedAt: null };
  if (type === 'streak') g.mode = prev ? prev.mode : mode;
  Object.assign(g, { type, gym, grade, gradeTo, target: type === 'regular' ? Math.round(target * 2) / 2 : (target != null ? Math.round(target) : null), startDate });
  // Regular: neuer Zielwert gilt ab dieser Woche, frühere Wochen behalten ihren Wert (sonst änderte sich die Flamme rückwirkend)
  if (prev && type === 'regular' && prev.target != null && prev.target !== g.target) {
    const wk = weekStartIso(Date.now());
    const hist = prev.targets && prev.targets.length ? prev.targets : [{ from: weekStartIso(goalStartMs(prev) || Date.now()), target: prev.target }];
    g.targets = [...hist.filter(h => h.from < wk), { from: wk, target: g.target }];
  }
  const changed = !prev || prev.gym !== g.gym || prev.grade !== g.grade || (prev.gradeTo || null) !== (g.gradeTo || null) || prev.target !== g.target || prev.startDate !== g.startDate;
  if (changed) {
    g.achievedAt = null; g.weekDone = null; g.missed = false;
    // Schon beim Anlegen erfüllt: still als erreicht vermerken – gefeiert wird nur, was eine neue Aktivität erreicht
    // Next Level: still bis zur nächsten offenen Stufe hochstufen (1 → 5 → 10)
    if (!goalNotStarted(g) && g.type === 'next_level') Object.assign(g, goalNlAdvance(g).g);
    else if (!goalNotStarted(g) && goalEval(g).met) g.achievedAt = new Date().toISOString();
    if (g.type === 'regular') g.weekDone = g.achievedAt ? weekStartIso(Date.now()) : null;   // laufende Woche ebenso still
  }
  // Fenster sofort zu; ein geändertes Ziel steht gleich im Logbuch, ein neues, sobald es eine ID hat (goalPersist meldet Fehler selbst)
  const setz = (alt, neu) => { const i = goals.findIndex(x => String(x.id) === String(alt.id)); if (i >= 0) goals[i] = neu; };
  const zeig = () => { saveGoalsLocal(); renderLogbookGoals(); };
  if (prev) { setz(prev, g); assignGoalsOpenId(String(g.id)); zeig(); }
  imHintergrund('ziel', async () => {
    if (!await goalPersist(g)) return false;
    if (goals.some(x => String(x.id) === String(g.id))) setz(g, g); else goals.push(g);
    assignGoalsOpenId(String(g.id));
    zeig();
    renderHomeOnboarding();   // Nächste Schritte: „Ziel festlegen“
  }, { modal: 'goal-modal', zurueck: () => { if (prev) { setz(g, prev); zeig(); } } });
}
// Flamme pausieren (Urlaub, Verletzung): verpasste Wochen lassen sie nicht erlöschen; Pause gilt ab der laufenden Woche
export async function toggleRegularPause(id) {
  const g = goals.find(x => String(x.id) === String(id));
  if (!g || g.type !== 'regular') return;
  const wk = weekStartIso(Date.now());
  let pauses = (g.pauses || []).map(p => ({ ...p }));
  if (goalRegularPauseOpen(g)) {
    // in derselben Woche begonnen und beendet: keine Pause übrig lassen
    pauses = pauses.map(p => p.to ? p : { ...p, to: wk }).filter(p => p.from < p.to);
  } else {
    if (!await uiConfirm('Bist du sicher, dass du deine Flamme pausieren willst? Solange die Pause läuft, erlischt sie nicht, wenn du dein Wochenziel verpasst – Wochen, in denen du es trotzdem schaffst, zählen weiter. Beende die Pause, sobald du wieder regelmäßig bouldern gehst.')) return;
    pauses.push({ from: wk, to: null });
  }
  const upd = { ...g, pauses };
  if (!await goalPersist(upd)) return;
  goals[goals.indexOf(g)] = upd;
  saveGoalsLocal();
  renderLogbookGoals();
}

// ---------- Flamme auf der Startseite ----------
// Erfüllte Wochen des Ziels „Regular“ in Folge. Ohne aktives Regular-Ziel: Einladung, eines anzulegen.
export function homeRegularGoal() {
  const ts = v => (v ? Date.parse(v) : 0) || 0;
  return goals.filter(g => g.type === 'regular' && !goalIsDone(g)).sort((a, b) => ts(b.createdAt) - ts(a.createdAt))[0] || null;
}
// Flamme mit hellem Kern (Form wie das Symbol „flame“): an = leuchtet, riss = angeschlagen (feiner Sprung von rechts oben bis zum
// Kern, der nur noch glimmt), aus = nur der Umriss. Der Sprung ist ausgespart, passt also zu jedem Hintergrund.
export const STREAK_FORM = 'M13 1.44Q13.19 2.97 15.69 5.83Q19.8 10.54 19.8 14.49Q19.89 17.78 17.59 20.14Q15.29 22.5 12 22.5Q8.77 22.5 6.48 20.22Q4.2 17.93 4.2 14.7Q4.2 10.87 7.16 8.13Q7.41 7.91 7.71 8.05Q7.94 8.15 7.99 8.41Q8.25 9.77 8.9 10.39Q8.38 4.16 12.19 1.11Q12.45 .9 12.74 1.06Q12.96 1.19 13 1.44Z';
export const STREAK_KERN = 'M12.3 13C12.6 14.7 14.7 15.5 14.7 17.6Q14.7 19.04 13.5 19.84Q12.3 20.65 10.97 20.09Q9.63 19.54 9.35 18.13Q9.3 17.87 9.3 17.6C9.3 15.7 11.2 15 12.3 13Z';
export const STREAK_RISS = 'M17.6 4.6L18.2 5.8L14.7 7.5L15.8 9.9L12.9 11.2L13.5 14.4L11.6 10.6L14.2 9.3L13.1 6.8Z';
export function streakFlameHtml(art) {
  if (art === 'aus') return `<svg class="streak-flame" viewBox="0 0 24 24" aria-hidden="true"><path d="${STREAK_FORM}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  const riss = art === 'riss', [o, u, ko, ku] = riss ? ['#ea6c22', '#c2371d', '#f7b04a', '#e07f22'] : ['#ff7a1c', '#f5261c', '#fff0a0', '#ffb21c'];
  const verlauf = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
  return `<svg class="streak-flame" viewBox="0 0 24 24" aria-hidden="true"><defs>${verlauf('streak-aussen', o, u)}${verlauf('streak-innen', ko, ku)}${riss ? `<mask id="streak-riss" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><path d="M0 0H24V24H0Z" fill="#fff"/><path d="${STREAK_RISS}" fill="#000"/></mask>` : ''}</defs><g${riss ? ' mask="url(#streak-riss)"' : ''}><path d="${STREAK_FORM}" fill="url(#streak-aussen)"/><path d="${STREAK_KERN}" fill="url(#streak-innen)" transform="translate(-3 -4.9) scale(1.25)"/></g></svg>`;
}
export function renderHomeStreak() {
  const el = document.getElementById('home-streak');
  if (!el) return;
  if (!homeKachelnAn()) { el.className = 'hidden'; el.innerHTML = ''; return; }
  const g = homeRegularGoal();
  // Kasten: Flamme + „7 Wochen in Folge“, rechts was diese Woche noch fehlt, darunter Mo–So mit einem Punkt je Session-Tag
  const monday = weekStartOf(Date.now()).getTime(), heute = todayLocalIso();
  const da = new Set(goalSessionsBetween(monday, goalAddDays(monday, 7) - 1).map(s => String(s.date).slice(0, 10)));
  const kasten = (cls, svg, text, rechts) => {
    el.className = `home-woche kasten-flaeche streak-pill ${cls}`;
    el.innerHTML = `<span class="hw-kopf">${svg}<b>${text}</b><span>${rechts}</span></span>
        <span class="hw-tage">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((t, i) => {
    const iso = isoLocalDate(new Date(goalAddDays(monday, i) + 432e5).toISOString());
    return `<span class="${da.has(iso) ? 'war-da' : ''}${iso === heute ? ' heute' : ''}"><small>${t}</small><i></i></span>`;
  }).join('')}</span>`;
  };
  const flameLit = streakFlameHtml('an'), flameOff = streakFlameHtml('aus');
  if (!g) {
    el.title = 'Setze dir ein Wochenziel und sammle Flammen für jede Woche, in der du es schaffst';
    kasten('streak-cta', flameOff, 'Diese Woche', 'Wochenziel setzen ›');
    return;
  }
  const ev = goalEval(g);
  const started = !goalNotStarted(g);
  const streak = started ? ev.streak : 0;
  const left = Math.max(0, Math.ceil(g.target) - ev.n);
  const thisWeek = !started ? `ab ${goalDate(goalStartMs(g))}` : ev.met ? 'diese Woche ✓' : `noch ${left} diese Woche`;
  el.title = `Wochenziel ${goalNum(g.target, 1)}× pro Woche – ${thisWeek}${ev.best > streak ? ` · Rekord ${ev.best} Wochen` : ''}`;
  const folge = `${streak} ${streak === 1 ? 'Woche' : 'Wochen'} in Folge`;
  if (ev.paused) kasten('streak-paused', flameOff, streak ? folge : 'Diese Woche', 'pausiert');
  else if (streak > 0 && ev.retten) kasten('streak-rest', streakFlameHtml('riss'), folge, `noch ${left} zum Retten`);
  else if (streak > 0) kasten('streak-lit', flameLit, folge, thisWeek);
  else kasten('streak-cold', flameOff, 'Diese Woche', thisWeek);
}
export function homeStreakClick() {
  const g = homeRegularGoal();
  if (!g) { openGoalModal(null, 'regular'); return; }
  assignGoalsOpenId(String(g.id));
  openLogbook('goals');
}

export async function endGoal(id) {
  const g = goals.find(x => String(x.id) === String(id));
  if (!g || !await uiConfirm('Ziel beenden? Es wandert zu „Erreicht & beendet“.')) return;
  const upd = { ...g, endedAt: new Date().toISOString() };
  if (!await goalPersist(upd)) return;
  goals[goals.indexOf(g)] = upd;
  saveGoalsLocal();
  renderLogbookGoals();
}
// Versehentlich erreichtes Next-Level-Ziel wieder öffnen (Nutzer*in, 20.12.2026: Test-Flash in Level 8). Gezählt wird
// immer der aktuelle Status der Routen – ist der Top zurückgenommen, bleibt das Ziel offen. Steht noch ein Top ab dem
// Grad seit dem Start, wäre es sofort wieder erreicht: dann erst die Route korrigieren.
export async function resetGoal(id) {
  const g = goals.find(x => String(x.id) === String(id));
  if (!g || g.type !== 'next_level' || !g.achievedAt) return;
  const upd = { ...g, achievedAt: null };
  const ev = goalEval(upd);
  if (ev.met) {
    alert(`Das Ziel wäre sofort wieder erreicht: ${ev.first ? `„${ownRouteLabel(ev.first)}“ (${ev.first.grade || ''})` : 'Eine Route ab diesem Grad'} ist seit dem Start als Top eingetragen. Setze zuerst den Status dieser Route zurück.`);
    return;
  }
  if (!await uiConfirm('Ziel zurücksetzen? Es ist dann wieder aktiv und gilt als noch nicht erreicht.')) return;
  if (!await goalPersist(upd)) return;
  goals[goals.indexOf(g)] = upd;
  saveGoalsLocal();
  renderLogbookGoals();
}
export async function deleteGoal(id) {
  const g = goals.find(x => String(x.id) === String(id));
  if (!g || !await uiConfirm('Dieses Ziel wirklich löschen?')) return;
  if (currentAuthUser && !String(g.id).startsWith('local-')) imHintergrund('ziel', async () => {
    const { error } = await supabaseClient.from('goals').delete().eq('id', g.id);
    if (error) throw error;
  }, { fehler: 'Das Ziel konnte nicht gelöscht werden.' });
  assignGoals(goals.filter(x => x !== g));
  saveGoalsLocal();
  if (goalsOpenId === String(id)) assignGoalsOpenId(null);
  renderLogbookGoals();
}

// Next Level stuft sich selbst hoch (Wunsch 23.12.2026): 1 geschafft → Ziel springt auf 5, dann auf 10; erst die 10 ist
// „erreicht“. Gezählt wird ab dem Startdatum, die schon geschafften Routen zählen für die nächste Stufe mit.
// Gibt die höchste gerade geschaffte Stufe zurück (oder 0) und das Ziel mit der neuen Stufe.
export function goalNlAdvance(g) {
  if (g.type !== 'next_level' || g.achievedAt) return { done: 0, g };
  const ev = goalEval(g);
  let need = goalNlNeed(g), done = 0;
  while ((ev.n || 0) >= need) {
    done = need;
    const next = GOAL_NL_STEPS.find(s => s > need);
    if (!next) break;
    need = next;
  }
  if (!done) return { done: 0, g };
  const upd = { ...g, target: need };
  if (done === need) upd.achievedAt = new Date().toISOString();   // letzte Stufe (10) geschafft
  return { done, g: upd };
}

// ---------- Erreicht: Gratulation & Feed ----------
// Nach einem Top bzw. einer Session: Ziele, die jetzt zum ersten Mal erfüllt sind (kontinuierliche nur einmal).
// Regular: jede Woche, in der das Ziel erfüllt wird (weekDone), mit Serie für die Gratulation; Feed nur beim ersten Mal.
// Prüfungen laufen nacheinander: Speichern, Laden und Trophäen fragen teils gleichzeitig, gefeiert wird jedes Ziel nur einmal
export const GOAL_PROZENT = ['any_percent', 'flash', 'repeat'];
export let goalsCheckLauf = Promise.resolve();
export function goalsCheckReached() {
  const lauf = goalsCheckLauf.then(goalsCheckJetzt);
  goalsCheckLauf = lauf.catch(() => {});
  return lauf;
}
export async function goalsCheckJetzt() {
  const reached = [];
  for (const g of goals) {
    if (g.endedAt || goalNotStarted(g)) continue;
    if (g.type === 'regular') {
      const ev = goalEval(g), wk = weekStartIso(Date.now());
      if (!ev.met || g.weekDone === wk) continue;
      const upd = { ...g, weekDone: wk, achievedAt: g.achievedAt || new Date().toISOString() };
      if (!await goalPersist(upd, true)) continue;
      goals[goals.indexOf(g)] = upd;
      reached.push({ ...upd, first: !g.achievedAt, streak: ev.streak });
      continue;
    }
    if (g.type === 'next_level' && !g.achievedAt) {
      const { done, g: upd } = goalNlAdvance(g);
      if (!done) continue;
      if (!await goalPersist(upd, true)) continue;
      goals[goals.indexOf(g)] = upd;
      // Gratulation/Feed für die geschaffte Stufe, mit Hinweis auf die nächste
      reached.push({ ...upd, target: done, first: true, nlNext: upd.achievedAt ? null : upd.target });
      continue;
    }
    const ev = goalEval(g), wk = weekStartIso(Date.now());
    if (g.achievedAt && GOAL_PROZENT.includes(g.type)) {
      // Wieder erfüllt (Nutzer*in 31.12.2026): neue Routen hatten das Ziel geöffnet → noch einmal jubeln, höchstens einmal je Woche
      if (!ev.total || ev.met !== !!g.missed) continue;
      const jubel = ev.met && g.weekDone !== wk && weekStartIso(Date.parse(g.achievedAt)) !== wk;
      const upd = { ...g, missed: !ev.met, weekDone: jubel ? wk : g.weekDone };
      if (!await goalPersist(upd, true)) continue;
      goals[goals.indexOf(g)] = upd;
      if (jubel) reached.push({ ...upd, first: false, wieder: true }); else saveGoalsLocal();
      continue;
    }
    if (g.achievedAt || !ev.met) continue;
    const upd = { ...g, achievedAt: new Date().toISOString() };
    if (!await goalPersist(upd, true)) continue;
    goals[goals.indexOf(g)] = upd;
    reached.push({ ...upd, first: true });
  }
  if (!reached.length) return reached;
  saveGoalsLocal();
  const me = getActiveUserName();
  for (const g of reached.filter(x => x.first)) {
    postFeedEvent('goal', 'Ziel erreicht', `${me} hat das Ziel „${goalTitle(g)}“${g.gym ? ` in ${g.gym}` : ''} erreicht! 🎯`);
  }
  renderLogbookGoals();
  return reached;
}
export function goalReachedListHtml(list) {
  return list.map(g => `<div><p class="text-sm font-bold"${goalNeon(g) ? '' : ` style="color: ${goalColor(g).replace('--gold)', '--gold-t)')}"`}><span class="${goalNeon(g) ? 'neon-text' : ''}"><span>${GOAL_TYPES[g.type]?.icon || '🎯'}</span> ${escapeHtmlText(goalTitle(g))}</span></p>
        <p class="text-[11px] text-slate-500">${escapeHtmlText(goalRegularMilestone(g) ? `🔥 ${g.streak} Wochen in Folge geschafft!` : g.type === 'regular' && g.streak ? 'Wochenziel geschafft' : (g.gym || 'Alle Hallen'))}</p></div>`).join('');
}
// Regular: Serie erreicht eine volle Runde (4, 8, 12 … Wochen in Folge)
export const goalRegularMilestone = g => g.type === 'regular' && g.streak >= GOAL_REGULAR_STREAK && g.streak % GOAL_REGULAR_STREAK === 0;
export function showGoalReachedModal(list) {
  assignPendingGoalReached(list);
  const nl = list.find(g => g.type === 'next_level');
  document.getElementById('grm-list').innerHTML = goalReachedListHtml(list);
  // Neues Level: Rakete + Überschrift im Neon-Verlauf, buntes Konfetti
  const icon = document.getElementById('grm-icon'), title = document.getElementById('grm-title');
  icon.className = 'text-5xl leading-none' + (nl ? ' neon-ico neon-big' : '');
  icon.textContent = nl ? '🚀' : '🏁';
  title.className = 'text-lg font-bold ' + (nl ? 'neon-text' : 'text-slate-100');
  title.textContent = nl ? 'Neues Level!' : 'Ziel erreicht!';
  const streak = list.find(goalRegularMilestone);
  document.getElementById('grm-text').innerText = nl
    ? (goalNlNeed(nl) > 1 ? `${goalNlNeed(nl)} Routen im nächsten Grad geschafft – starke Leistung! 💪` : 'Du hast den nächsten Grad geschafft – starke Leistung! 💪')
      + (nl.nlNext ? `\nNächste Stufe: Dein Ziel geht jetzt weiter bis ${nl.nlNext} Routen.` : '')
    : streak ? `${streak.streak} Wochen am Stück dein Wochenziel – so wird Bouldern zur Gewohnheit! 🔥`
    : list.every(g => g.first) ? 'Du hast dein Ziel zum ersten Mal erfüllt – jetzt heißt es dranbleiben! 💪'
    : list.some(g => g.wieder) ? 'Du hast dein Ziel wieder erfüllt – weiter so! 💪'
    : 'Wochenziel erfüllt – weiter so! 💪';
  openModal('goal-reached-modal');
  celebrateWithConfetti(nl ? 'neon' : '');
}
export function startGoalInsightEntry() {
  const g = (pendingGoalReached || []).find(x => x.type === 'next_level');
  closeModal('goal-reached-modal');
  openEntryModal();
  if (g) {
    document.getElementById('entry-modal-title').innerText = '🏁 Erkenntnis festhalten';
    document.getElementById('e-title').value = `Ziel erreicht: ${goalTitle(g)}`;
    const gymSel = document.getElementById('e-gym');
    if (g.gym && [...gymSel.options].some(o => o.value === g.gym)) gymSel.value = g.gym;
  }
  const c = document.getElementById('e-content');
  c.placeholder = 'Was hat den Durchbruch gebracht? Welche Lösung, welcher Zug oder welche Erkenntnis nimmst du mit?';
  c.focus();
}
// Gratulation nach einer Aktivität: Projekt-Top (dann mit Ziel-Zeile) oder nur Ziel
export function celebrateActivity(projectInfo, reachedGoals) {
  if (projectInfo) showProjectToppedModal({ ...projectInfo, goals: reachedGoals || [] });
  else if (reachedGoals && reachedGoals.length) showGoalReachedModal(reachedGoals);
}

document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeLogbook(); });
