/* Boulderlytics – Logbuch-Seitenleiste, Ziele, Flamme.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './challenges.js'; // Ladereihenfolge: dieses Modul läuft direkt nach challenges.js
import { supabaseClient } from './supabase-start.js';
import { GOAL_DB_MISSING_MSG, GOAL_NL_STEPS, GOAL_PERIODS, GOAL_REGULAR_STREAK, GOAL_TYPES, archivedRoutes,
  assignGoals, assignGoalsDbMissing, assignGoalsOpenId, assignGoalsPeriod, assignPendingGoalReached, currentAuthUser,
  getDaysUntilReset, goalAddDays, goalDate, goalDay, goalIsDone, goalIsTop, goalNlNeed, goalNotStarted, goalNum,
  goalStartMs, goals, goalsDbMissing, goalsOpenId, goalsPeriod, goalsTableMissing, gymOptionsHtml, homeGym,
  levelLabel, mapFilters, mapRoutes, pendingGoalReached, privateRouteNames, routeIsClimb, saveStorage, scales,
  sessions, todayLocalIso, uiLocale, weekStartIso, weekStartOf } from './kern.js';
import { SUB_ACTIVE, SUB_INACTIVE, applyMapFilters, loadMapChallengeFilter, mapGoalFilterItems, openMapFiltered,
  renderMapChallengeFilter, routeMatchesMapGoal } from './navigation.js';
import { getMapGymName } from './karte-ansicht.js';
import { celebrateWithConfetti, escapeHtmlText, showProjectToppedModal } from './routen.js';
import { closeModal, getActiveUserName, openModal, showAppToast } from './anmeldung.js';
import { postFeedEvent } from './community.js';
import { getRouteStatusTimestamp, renderHomeOnboarding } from './startseite.js';
import { gymGradeLevels, routeGradeValue } from './hallenstatistik.js';
import { openEntryModal, renderEntries, uiInfoBtnHtml } from './logbuch-hallen.js';
import { routeBaseTs, routeCountsInStats } from './statistik-basis.js';
import { getProjectRecords, ownRouteLabel, projectRowHtml } from './statistik.js';
import { chNormId, routeMapPickStart } from './challenges.js';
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
    container.innerHTML = '<p class="text-xs text-slate-500 py-4">Noch keine Projekte. Setze auf der Hallenkarte eine Route auf „🎯 Projekt“.</p>';
    return;
  }
  const active = records.filter(x => x.kind === 'active').sort((a, b) => {
    const da = a.r.setDate ? getDaysUntilReset(a.r.setDate, a.r.gymName) : null, db = b.r.setDate ? getDaysUntilReset(b.r.setDate, b.r.gymName) : null;
    return (da === null ? 9999 : da) - (db === null ? 9999 : db);
  });
  const done = records.filter(x => x.kind === 'done').sort((a, b) => (b.end || b.start || 0) - (a.end || a.start || 0));
  const section = (title, list) => list.length ? `<div class="space-y-2"><h4 class="text-[11px] uppercase font-bold text-slate-400">${title} · ${list.length}</h4><div class="zeilen">${list.map(projectRowHtml).join('')}</div></div>` : '';
  const tip = Object.keys(privateRouteNames).length ? '' : '<p class="text-[11px] text-slate-500">Tipp: Über den Stift rechts gibst du einem Projekt einen eigenen Namen – nur für dich sichtbar.</p>';
  // Je Halle mit aktiven Projekten ein Knopf: Hallenkarte mit Filter „Projekt“ öffnen
  const projGyms = [...new Set(active.map(x => x.r.gymName).filter(g => g && scales[g]))];
  const mapBtns = projGyms.length ? `<div class="flex flex-wrap gap-2">${projGyms.map(g => `<button type="button" data-gym="${escapeHtmlText(g)}" data-on-click="openMapFiltered(this.dataset.gym, 'projects')"
      class="inline-flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition"><span class="ico-cur">🗺️</span> ${projGyms.length > 1 ? escapeHtmlText(g) : 'Projekte in der Hallenkarte'}</button>`).join('')}</div>` : '';
  container.innerHTML = tip + mapBtns + section('Aktive Projekte', active) + section('Abgeschlossene Projekte', done);
}
// --- ZIELE (Logbuch › Ziele) ---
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
// Zielsymbol in der Zielfarbe (Nutzer*in, 23.12.2026): Flash gold, Any % grün, Serie je Modus, Next Level Neon-Verlauf
export function goalIconHtml(g) {
  const icon = GOAL_TYPES[g.type]?.icon || '🎯';
  if (goalNeon(g)) return `<span class="text-lg leading-none mt-0.5 neon-ico">${icon}</span>`;
  return `<span class="text-lg leading-none mt-0.5 ico-cur" style="color:${goalColor(g)}">${icon}</span>`;
}
export function goalColor(g) {
  if (g && g.type === 'flash') return 'rgb(var(--gold))';
  if (g && g.type === 'any_percent') return '#34d399';
  if (g && g.type === 'streak') return g.mode === 'top' ? '#34d399' : 'rgb(var(--gold))';
  return 'var(--accent)';
}

export function goalTitle(g) {
  if (g.type === 'next_level') return `Next Level ${g.grade || ''}${goalNlNeed(g) > 1 ? ` · ${goalNlNeed(g)} Routen` : ''}`.trim();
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
    const tops = routes.filter(r => r.grade === grade);
    const done = tops.filter(r => r.interaction?.repeatedAt).length;
    return { grade, total: tops.length, done, pct: tops.length ? done / tops.length * 100 : null };
  });
  const rated = rows.filter(x => x.total);
  const total = rated.reduce((s, x) => s + x.total, 0), done = rated.reduce((s, x) => s + x.done, 0);
  return { rows, total, done, pct: total ? done / total * 100 : null, met: rated.length > 0 && rated.every(x => x.pct >= target) };
}

// Aktueller Stand eines Ziels
// Serie: neu geschraubte Routen des Grads (Schraubdatum ab Start; eigene Hallen sind wochengenau → ab Montag der
// Startwoche), in Schraubreihenfolge. Je Route: geschafft (Flash bzw. Top), gerissen (bei Flash: probiert, aber nicht
// geflasht; immer: abgeschraubt, ohne geschafft) oder offen (hängt noch, nichts verloren). Gerissen setzt die Serie auf 0.
export function goalStreakRoutes(g) {
  const sc = scales[g.gym] || {};
  const from = sc.isPartner ? String(g.startDate || '').slice(0, 10) : weekStartIso(goalStartMs(g) || Date.now());
  return goalRoutes(g.gym, true).filter(r => r.grade === g.grade && r.setDate && String(r.setDate).slice(0, 10) >= from);
}
export function goalStreakState(g, r) {
  const st = r.interaction?.status || 'open';
  const done = g.mode === 'top' ? goalIsTop(st) : st === 'flashed';
  if (done) return 'done';
  if ((g.mode !== 'top' && st !== 'open') || r.archivedAt) return 'broken';
  return 'open';
}
export function goalStreakEval(g) {
  const order = { done: 0, open: 1, broken: 2 };   // gleiches Schraubdatum: Geschafftes zuerst (zu deinen Gunsten)
  const seq = goalStreakRoutes(g).map(r => ({ r, s: goalStreakState(g, r) }))
    .sort((a, b) => String(a.r.setDate).localeCompare(String(b.r.setDate)) || order[a.s] - order[b.s]);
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
    const tops = goalRoutes(g.gym, false).filter(r => grades.includes(r.grade) && goalIsTop(r.interaction?.status));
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
    const pool = goalRoutes(g.gym, false).filter(r => r.grade === g.grade);
    const done = pool.filter(r => goalIsTop(r.interaction?.status)).length;
    const pct = pool.length ? done / pool.length * 100 : null;
    return { total: pool.length, done, pct, met: pct != null && pct >= g.target };
  }
  // Flash (Nutzer*in, 23.12.2026): Anteil der aktuell hängenden Boulder des Grads, die geflasht sind – wie Any Percent,
  // nur mit Flashes. lost = hängende Boulder, die schon probiert/getoppt, aber nicht geflasht sind (nicht mehr flashbar).
  if (g.type === 'flash') {
    const pool = goalRoutes(g.gym, false).filter(r => r.grade === g.grade);
    const done = pool.filter(r => r.interaction?.status === 'flashed').length;
    const lost = pool.filter(r => { const s = r.interaction?.status; return s && s !== 'open' && s !== 'flashed'; }).length;
    const pct = pool.length ? done / pool.length * 100 : null;
    return { total: pool.length, done, lost, pct, met: pct != null && pct >= g.target };
  }
  // Regular: die laufende Woche zählt für sich; dazu Serie und Ø der letzten 4 Wochen
  const monday = weekStartOf(Date.now()).getTime();
  const n = goalRegularWeek(g, monday), met = n >= g.target;
  const weeks = goalRegularWeeks(g, goalAddDays(monday, -7 * (GOAL_REGULAR_STREAK - 1)), monday);
  return { n, met, streak: goalRegularStreak(g, met ? monday : goalAddDays(monday, -7)), best: goalRegularBest(g),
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
// Erfüllte Wochen in Folge bis einschließlich der Woche `monday` (pausierte, verpasste Wochen überspringen)
export function goalRegularStreak(g, monday) {
  const first = weekStartOf(goalStartMs(g) || Date.now()).getTime();
  let k = 0;
  for (let w = monday; w >= first; w = goalAddDays(w, -7)) {
    if (goalRegularWeekMet(g, w)) k++;
    else if (!goalRegularPausedAt(g, w)) break;
  }
  return k;
}
// Längste Serie seit dem Start (die laufende Woche bricht sie nicht, solange sie läuft)
export function goalRegularBest(g) {
  const first = weekStartOf(goalStartMs(g) || Date.now()).getTime(), thisWeek = weekStartOf(Date.now()).getTime();
  let best = 0, k = 0;
  for (let w = first; w <= thisWeek; w = goalAddDays(w, 7)) {
    if (goalRegularWeekMet(g, w)) best = Math.max(best, ++k);
    else if (w !== thisWeek && !goalRegularPausedAt(g, w)) k = 0;
  }
  return best;
}

// Any Percent rückblickend: Anteil an Tag d = getoppt bis d ÷ an d hängend (Schraubdatum ≤ d < Abbaudatum)
export function goalAnyPercentSeries(g, from, to, onlyFlash) {
  const pool = goalRoutes(g.gym, true).filter(r => r.grade === g.grade);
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
  const pool = goalRoutes(g.gym, true).filter(r => grades.includes(r.grade));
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
        </svg><p class="text-[10px] text-slate-500">Gestrichelt: dein Ziel</p>`;
}

// Auswertung über den gewählten Zeitraum (kontinuierliche Ziele)
export function goalPeriodHtml(g) {
  const today = goalDay(Date.now());
  const start = goalDay(goalStartMs(g) || today);
  const len = GOAL_PERIODS[goalsPeriod][1];
  const from = len ? Math.max(start, goalAddDays(today, -(len - 1))) : start;
  const to = today;
  const chips = Object.entries(GOAL_PERIODS).map(([k, [label]]) =>
    `<button type="button" data-on-click="setGoalsPeriod('${k}')" class="px-2.5 py-1 rounded-lg font-semibold transition ${k === goalsPeriod ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}">${label}</button>`).join('');
  const lines = [];
  let spark = '';
  if (g.type === 'any_percent' || g.type === 'flash') {
    const s = goalAnyPercentSeries(g, from, to, g.type === 'flash');
    if (!s.length) lines.push('Keine Daten im Zeitraum');
    else {
      lines.push(`Durchschnitt: ${goalNum(s.reduce((a, b) => a + b, 0) / s.length)} %`);
      lines.push(`Erfüllt an ${s.filter(v => v >= g.target).length} von ${s.length} Tagen`);
      spark = goalSparkHtml(s, g.target, 100, goalColor(g));
    }
  } else if (g.type === 'repeat') {
    const s = goalRepeatSeries(g, from, to);
    if (!s.length) lines.push('Keine Daten im Zeitraum');
    else {
      lines.push(`Durchschnitt (alle Grade zusammen): ${goalNum(s.reduce((a, x) => a + x.pct, 0) / s.length)} %`);
      lines.push(`Erfüllt an ${s.filter(x => x.met).length} von ${s.length} Tagen`);
      spark = goalSparkHtml(s.map(x => x.pct), g.target, 100, goalColor(g));
    }

  } else if (g.type === 'regular') {
    // Kalenderwochen: 4 Wochen = die laufende und die 3 davor
    const monday = weekStartOf(to).getTime();
    const weeks = goalRegularWeeks(g, len ? goalAddDays(monday, -7 * (Math.round(len / 7) - 1)) : start, monday);
    if (!weeks.length) lines.push('Noch keine abgeschlossene Woche');
    else {
      const counts = weeks.map(x => x.n);
      lines.push(`Durchschnitt: ${goalNum(counts.reduce((a, b) => a + b, 0) / weeks.length, 1)} pro Woche`);
      lines.push(`Erfüllt in ${weeks.filter(x => x.n >= x.t).length} von ${weeks.length} Wochen`);
      spark = goalSparkHtml(counts, g.target, Math.max(g.target * 1.5, ...counts), goalColor(g));
    }
  }
  return `<div class="space-y-2">
          <div class="flex flex-wrap gap-1 text-[11px]">${chips}</div>
          ${from > to ? `<p class="text-[11px] text-slate-400">Startet am ${goalDate(start)}</p>` : `${lines.map(l => `<p class="text-[11px] text-slate-300">${escapeHtmlText(l)}</p>`).join('')}${spark}`}
        </div>`;
}

export function goalStatusHtml(g, ev) {
  let label, cls;
  if (g.endedAt) { label = 'Beendet'; cls = 'text-slate-500'; }
  else if (g.type === 'next_level' && g.achievedAt) { label = '🏆 Erreicht'; cls = 'neon-text'; }
  else if (goalNotStarted(g)) { label = `Ab ${new Date(goalStartMs(g)).toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit' })}`; cls = 'text-slate-400'; }
  else if (g.type === 'next_level') { label = 'Offen'; cls = 'neon-text'; }
  else if (g.type === 'streak') { label = `<span class="ico-cur" style="color:${goalColor(g)}">${g.mode === 'top' ? '✓' : '⚡'}</span> ${ev.cur} in Folge`; cls = ev.cur ? 'text-slate-100' : 'text-slate-400'; }
  else if (ev.met) { label = g.type === 'regular' ? '✓ Woche erfüllt' : '✓ Erfüllt'; cls = 'text-emerald-400'; }
  else { label = 'Noch nicht erfüllt'; cls = 'text-slate-400'; }
  return `<span class="text-[11px] font-semibold flex-shrink-0 max-w-[6.5rem] text-right leading-tight ${cls}">${label}</span>`;
}

export function goalBarHtml(g, fill, mark, met) {
  const col = goalColor(g);
  return `<div class="relative h-1.5 rounded-full bg-slate-700/70">
          <div class="absolute inset-y-0 left-0 rounded-full" style="width:${Math.max(0, Math.min(100, fill)).toFixed(1)}%;background:${met ? col : `color-mix(in srgb, ${col} 50%, transparent)`}"></div>
          ${mark != null ? `<div class="absolute -top-0.5 -bottom-0.5 w-0.5 rounded bg-slate-300" style="left:calc(${Math.min(100, mark).toFixed(1)}% - 1px)"></div>` : ''}
        </div>`;
}
// Zugeklappte Zielkarte (Nutzer*in 25.12.2026: zu viel Text): nur ein Balken, alle Zahlen erst nach dem Antippen
export function goalMiniBarHtml(g, ev) {
  if (goalNotStarted(g) || goalIsDone(g)) return '';
  if (g.type === 'any_percent' || g.type === 'flash') return ev.total ? goalBarHtml(g, ev.pct, g.target, ev.met) : '';
  if (g.type === 'next_level') return ev.need > 1 ? goalBarHtml(g, ev.n / ev.need * 100, null, ev.met) : '';
  if (g.type === 'regular') return goalBarHtml(g, ev.n / g.target * 100, null, ev.met);
  if (g.type === 'repeat') {
    // je Grad der Anteil am Zielwert, gemittelt: voll erst, wenn jeder Grad erfüllt ist
    const rows = (ev.rows || []).filter(x => x.total);
    return rows.length ? goalBarHtml(g, rows.reduce((a, x) => a + Math.min(1, x.pct / g.target), 0) / rows.length * 100, null, ev.met) : '';
  }
  return '';
}
export function goalProgressHtml(g, ev) {
  const col = goalColor(g);
  const bar = (fill, mark, met) => goalBarHtml(g, fill, mark, met);
  const row = (sub, val, tgt, unit) => `<div class="flex items-baseline justify-between gap-2 text-[11px]">
          <span class="text-slate-400 truncate">${escapeHtmlText(sub)}</span>
          <span class="tabular-nums flex-shrink-0"><b class="text-slate-100">${val}</b> <span class="text-slate-500">/ ${tgt}</span>${unit ? ` <span class="text-slate-500">${unit}</span>` : ''}</span>
        </div>`;
  if (g.type === 'next_level') {
    const sub = g.achievedAt ? `Erreicht am ${goalDate(Date.parse(g.achievedAt))}` : `Offene Boulder ab diesem Grad: ${ev.open}`;
    // Mehrere Routen: Balken mit Tops ab dem Zielgrad (seit Start)
    const prog = ev.need > 1 && !g.achievedAt ? row(`Tops ab ${g.grade}`, goalNum(Math.min(ev.n, ev.need)), goalNum(ev.need), '') + bar(ev.n / ev.need * 100, null, ev.met) : '';
    return prog + `<p class="text-[11px] text-slate-400">${escapeHtmlText(sub)}</p>`;
  }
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
    return row(`Getoppt: ${ev.done} von ${ev.total}`, `${goalNum(ev.pct)} %`, `${goalNum(g.target)} %`) + bar(ev.pct, g.target, ev.met);
  }
  if (g.type === 'repeat') {
    if (!ev.total) return `<p class="text-[11px] text-slate-400">Noch keine Tops an hängenden Bouldern in dieser Spanne.</p>`;
    return ev.rows.map(x => x.total
      ? row(`${x.grade}: ${x.done} von ${x.total} wiederholt`, `${goalNum(x.pct)} %`, `${goalNum(g.target)} %`) + bar(x.pct, g.target, x.pct >= g.target)
      : `<p class="text-[11px] text-slate-500">${escapeHtmlText(x.grade)}: noch keine Tops</p>`).join('');
  }
  if (g.type === 'flash') {
    if (!ev.total) return `<p class="text-[11px] text-slate-400">Gerade hängt kein Boulder in diesem Grad.</p>`;
    return row(`Geflasht: ${ev.done} von ${ev.total}`, `${goalNum(ev.pct)} %`, `${goalNum(g.target)} %`) + bar(ev.pct, g.target, ev.met);
  }
  const extra = [ev.streak >= 2 ? `🔥 ${ev.streak} Wochen in Folge erfüllt` : '',
    ev.best >= 2 && ev.best > ev.streak ? `Rekord: ${ev.best} Wochen` : '',
    ev.avg != null ? `Ø ${goalNum(ev.avg, 1)} pro Woche über ${ev.weeks} ${ev.weeks === 1 ? 'Woche' : 'Wochen'}` : ''].filter(Boolean);
  const pause = goalRegularPauseOpen(g);
  return row('Diese Woche', goalNum(ev.n), goalNum(g.target, 1), 'Sessions') + bar(ev.n / g.target * 100, null, ev.met)
    + (extra.length ? `<p class="text-[11px] text-slate-400">${escapeHtmlText(extra.join(' · '))}</p>` : '')
    + (pause ? `<p class="text-[11px] text-sky-300">${escapeHtmlText(`⏸ Flamme pausiert seit ${goalDate(Date.parse(pause.from + 'T00:00:00'))}`)}</p>` : '');
}

// Zugeklappt: Symbol, Titel, kurzer Stand rechts, Balken. Aufgeklappt: alles Weitere (Halle, Zahlen, To-do-Liste, Verlauf, Knöpfe)
export function goalCardHtml(g) {
  const id = escapeHtmlText(String(g.id));
  const open = goalsOpenId === String(g.id);
  const ev = goalEval(g);
  const btn = 'bg-slate-700 hover:bg-slate-600 text-slate-200 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition';
  // Halle nur in der Zeile, wenn die Ziele zu verschiedenen Hallen gehören; sonst erst aufgeklappt
  const gymInRow = new Set(goals.map(x => x.gym).filter(Boolean)).size > 1;
  let detail = '';
  if (open) {
    const facts = [];
    if (g.type === 'next_level' && ev.first) facts.push(`Erster Top: ${ownRouteLabel(ev.first)}`);
    if (g.type !== 'next_level' && g.achievedAt) facts.push(`Zum ersten Mal erfüllt am ${goalDate(Date.parse(g.achievedAt))}`);
    if (g.endedAt) facts.push(`Beendet am ${goalDate(Date.parse(g.endedAt))}`);
    // Kartensymbol: Hallenkarte der Ziel-Halle mit gesetztem Zielfilter (nur Ziele, die der Kartenfilter anbietet)
    const onMap = g.gym && scales[g.gym] && mapGoalFilterItems(g.gym).some(x => String(x.id) === String(g.id));
    const mapBtn = onMap ? `<button type="button" data-gym="${escapeHtmlText(g.gym)}" data-on-click="openMapFiltered(this.dataset.gym, 'goal', '${id}')" title="In der Hallenkarte zeigen" aria-label="In der Hallenkarte zeigen"
        class="flex-shrink-0 w-10 h-10 flex items-center justify-center hover:bg-slate-700/50 border border-slate-700 rounded-lg text-slate-300 transition"><span class="ico-cur">🗺️</span></button>` : '';
    const progress = (goalIsDone(g) && g.type !== 'next_level' && g.type !== 'streak') || goalNotStarted(g) ? ''
      : `<div class="space-y-1.5">${goalProgressHtml(g, ev)}${/nicht mehr erreichbar/.test(goalNeedText(g, ev)) ? goalNeedHtml(g, ev) : ''}</div>`;   // „Noch N“ steht schon oben in der Zeile
    detail = `<div class="px-1 pb-3 space-y-3">
            <div class="flex items-center gap-2">
              <div class="flex-1 min-w-0 text-[11px] text-slate-400">
                <p class="truncate">${escapeHtmlText(g.gym || 'Alle Hallen')}</p>
                <div class="flex items-center"><span>${escapeHtmlText(`Seit ${goalDate(goalStartMs(g) || Date.now())}`)}</span>${uiInfoBtnHtml(`goal-info-${id}`)}</div>
              </div>
              ${mapBtn}
            </div>
            <p id="goal-info-${id}" class="hidden text-[11px] text-slate-400 leading-snug">${escapeHtmlText([GOAL_TYPES[g.type]?.desc, GOAL_TYPES[g.type]?.regeln].filter(Boolean).join(' '))}</p>
            ${progress}
            ${goalTodoHtml(g, '')}
            ${facts.map(f => `<p class="text-[11px] text-slate-400">${escapeHtmlText(f)}</p>`).join('')}
            ${g.type !== 'next_level' && g.type !== 'streak' && !g.endedAt ? goalPeriodHtml(g) : ''}
            <div class="flex flex-wrap gap-2 pt-1">
              ${g.endedAt ? '' : `<button type="button" data-on-click="openGoalModal('${id}')" class="${btn}">Bearbeiten</button>`}
              ${g.type === 'regular' && !goalIsDone(g) ? `<button type="button" data-on-click="toggleRegularPause('${id}')" class="${btn}">${goalRegularPauseOpen(g) ? '⏵ Pause beenden' : '⏸ Flamme pausieren'}</button>` : ''}
              ${goalIsDone(g) ? '' : `<button type="button" data-on-click="endGoal('${id}')" class="${btn}">Beenden</button>`}
              ${g.type === 'next_level' && g.achievedAt && !g.endedAt ? `<button type="button" data-on-click="resetGoal('${id}')" class="${btn}">↺ Zurücksetzen</button>` : ''}
              <button type="button" data-on-click="deleteGoal('${id}')" class="${btn} hover:text-red-400">Löschen</button>
            </div>
          </div>`;
  }
  // Griff zum Umsortieren (nur aktive Ziele): gedrückt halten und ziehen – mit Finger und Maus
  const grip = goalIsDone(g) ? '' : `<span data-on-pointerdown="goalDragStart(event, '${id}')" title="Ziehen zum Umsortieren" aria-label="Ziehen zum Umsortieren"
      class="goal-grip flex-shrink-0 w-6 flex ${open ? 'items-start pt-4' : 'items-center'} justify-center text-slate-500 hover:text-slate-300 cursor-grab"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg></span>`;
  const mini = open ? '' : goalMiniBarHtml(g, ev);
  return `<div class="goal-row flex items-stretch gap-1.5" data-goal-id="${id}">${grip}<div class="flex-1 min-w-0 ${goalIsDone(g) ? 'opacity-80' : ''}">
          <button type="button" data-on-click="toggleGoalCard('${id}')" aria-expanded="${open}" class="w-full text-left px-1 py-3 space-y-2 hover:bg-slate-700/30 transition">
            <span class="flex items-center gap-2.5">
              ${goalIconHtml(g)}
              <span class="flex-1 min-w-0">
                <span class="block text-sm font-semibold text-slate-100 leading-snug break-words">${escapeHtmlText(goalTitle(g))}</span>
                ${gymInRow && !open ? `<span class="block text-[11px] text-slate-500 truncate">${escapeHtmlText(g.gym || 'Alle Hallen')}</span>` : ''}
              </span>
              ${goalShortHtml(g, ev)}
              <svg class="w-4 h-4 flex-shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
            </span>
            ${mini ? `<span class="block">${mini}</span>` : ''}
          </button>
          ${detail}
        </div></div>`;
}
// Kurzer Stand rechts in der Zeile: „Noch 3 Tops“, sonst der Status („Erfüllt“, „Ab 03.01.“ …)
export function goalShortHtml(g, ev) {
  const t = goalNeedText(g, ev).replace(/ (diese Woche bis|bis zur Zielerfüllung|– mit den hängenden).*$/, '');
  if (!t) return goalStatusHtml(g, ev);
  const cls = 'text-[11px] font-semibold flex-shrink-0 text-right';
  return goalNeon(g) ? `<span class="${cls} neon-text">${escapeHtmlText(t)}</span>` : `<span class="${cls}" style="color:${goalColor(g)}">${escapeHtmlText(t)}</span>`;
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
export function goalNeedHtml(g, ev) {
  const t = goalNeedText(g, ev);
  if (!t) return '';
  return goalNeon(g) ? `<span class="block text-[11px] font-semibold"><span class="neon-text">🎯 ${escapeHtmlText(t)}</span></span>`
    : `<span class="block text-[11px] font-semibold ico-cur" style="color:${goalColor(g)}">🎯 ${escapeHtmlText(t)}</span>`;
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
export function goalTodoHtml(g, pad) {
  if (!currentAuthUser || goalLists.missing || !g.gym || !scales[g.gym] || !mapGoalFilterItems(g.gym).some(x => String(x.id) === String(g.id))) return '';
  const id = escapeHtmlText(String(g.id)), L = goalLists.byGoal.get(String(g.id));
  const btn = 'flex-shrink-0 bg-slate-700 hover:bg-slate-600 text-slate-200 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition';
  if (!L) return `<div class="${pad}"><button type="button" data-on-click="goalTodoEdit('${id}')" class="${btn} ico-cur">☑ To-do-Liste anlegen</button></div>`;
  const st = goalTodoStats(g, L);
  return `<div class="${pad} space-y-1.5 text-[11px]">
      <p class="text-slate-300"><span class="ico-cur" style="color: var(--list)">☑</span> To-do-Liste: <b class="text-slate-100">${st.done}</b> von ${st.total} erledigt</p>
      <div class="flex flex-wrap gap-2"><button type="button" data-on-click="goalTodoShow('${id}')" class="${btn} ico-cur">🗺️ Karte</button>
      <button type="button" data-on-click="goalTodoEdit('${id}')" class="${btn}">Routen ändern</button></div></div>`;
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
// Karte mit den Routen der To-do-Liste (Filter „Meine Challenges & Listen“)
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
  renderHomeStreak();   // ebenso die Flamme auf der Startseite
  const box = document.getElementById('logbook-goals-list');
  if (!box) return;
  const hint = currentAuthUser && goalsDbMissing
    ? `<p class="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">Ziele brauchen noch eine Erweiterung der Datenbank (supabase_goals.sql).</p>` : '';
  if (!goals.length) {
    box.innerHTML = hint + '<p class="text-xs text-slate-500 py-4">Noch keine Ziele. Setze dir eines – zum Beispiel den nächsten Grad in deiner Halle.</p>';
    return;
  }
  const ts = v => (v ? Date.parse(v) : 0) || 0;
  const active = goalsActiveSorted();
  const done = goals.filter(goalIsDone).sort((a, b) => ts(b.endedAt || b.achievedAt) - ts(a.endedAt || a.achievedAt));
  const section = (title, list, sortable) => list.length ? `<div class="space-y-2"><h4 class="text-[11px] uppercase font-bold text-slate-400">${title} · ${list.length}</h4><div class="zeilen"${sortable ? ' id="goal-sort-list"' : ''}>${list.map(goalCardHtml).join('')}</div></div>` : '';
  box.innerHTML = hint + section('Aktive Ziele', active, true) + section('Erreicht & beendet', done);
}
// Statistik: aktive Ziele als aufklappbare Karte in Sektion 1 (unter den globalen Filtern, die für Ziele nicht gelten);
// ohne Ziele eine Einladung mit Beispielen.
// Aufgeklappt-Zustand je Gerät; ohne Gemerktes: zu, sobald es Ziele gibt.
export const STATS_GOALS_OPEN_KEY = 'boulder_stats_goals_open';
export function renderStatsGoals() {
  const box = document.getElementById('stats-goals');
  if (!box) return;
  const active = goalsActiveSorted();
  let open = null;
  try { const v = localStorage.getItem(STATS_GOALS_OPEN_KEY); if (v != null) open = v === '1'; } catch (e) { /* egal */ }
  if (open == null) open = !active.length;
  const evs = active.map(g => ({ g, ev: goalEval(g) }));
  const met = evs.filter(({ g, ev }) => g.type !== 'next_level' && ev.met).length;
  const summary = !active.length ? 'Noch keine aktiven Ziele'
    : `${active.length} aktiv${met ? ` · ${met} erfüllt` : ''}`;
  const btn = 'rounded-lg px-3 py-1.5 text-[11px] font-semibold transition';
  let body = '';
  if (open) {
    body = !active.length
      ? `<div class="px-4 pb-4 pt-1 space-y-3">
              <p class="text-xs text-slate-300 leading-snug">Lege jetzt Ziele für deinen Kletterfortschritt an – die App verfolgt sie automatisch mit deinen Routen und Sessions. Zum Beispiel:</p>
              <ul class="space-y-1.5 text-[11px] text-slate-400">
                <li class="flex gap-2"><span>${GOAL_TYPES.next_level.icon}</span><span><b class="text-slate-200">Next Level:</b> 1, 5 oder 10 Boulder im nächsten Grad toppen – das Ziel stuft sich selbst hoch (1 → 5 → 10)</span></li>
                <li class="flex gap-2"><span>${GOAL_TYPES.any_percent.icon}</span><span><b class="text-slate-200">Any Percent:</b> 70 % der hängenden Boulder eines Grades getoppt haben</span></li>
                <li class="flex gap-2"><span>${GOAL_TYPES.regular.icon}</span><span><b class="text-slate-200">Regular:</b> jede Woche 2-mal bouldern gehen</span></li>
              </ul>
              <button type="button" data-on-click="openGoalModal()" class="${btn} bg-emerald-600 hover:bg-emerald-500 text-white">🎯 Ziel setzen</button>
            </div>`
      : `<div class="px-4 pb-4 pt-1 space-y-2.5">
              ${evs.map(({ g, ev }) => `<div class="rounded-xl border border-slate-700/50 bg-slate-900/50 px-3 py-2.5 space-y-2">
                  <div class="flex items-start gap-2.5">
                    ${goalIconHtml(g)}
                    <span class="flex-1 min-w-0">
                      <span class="block text-xs font-semibold text-slate-200 leading-snug break-words">${escapeHtmlText(goalTitle(g))}</span>
                      <span class="block text-[10px] text-slate-500 truncate">${escapeHtmlText(g.gym || 'Alle Hallen')}</span>
                    </span>
                    ${goalStatusHtml(g, ev)}
                  </div>
                  ${goalNotStarted(g) ? '' : `<div class="space-y-1.5">${goalProgressHtml(g, ev)}${goalNeedHtml(g, ev)}</div>`}
                  ${goalTodoHtml(g, '')}
                </div>`).join('')}
              <div class="flex flex-wrap gap-2 pt-1">
                <button type="button" data-on-click="openGoalModal()" class="${btn} bg-emerald-600 hover:bg-emerald-500 text-white">+ Ziel setzen</button>
                <button type="button" data-on-click="openLogbook('goals')" class="${btn} bg-slate-700 hover:bg-slate-600 text-slate-200">Im Logbuch verwalten</button>
              </div>
            </div>`;
  }
  box.innerHTML = `<button type="button" data-on-click="toggleStatsGoals()" aria-expanded="${open}" class="w-full flex items-start justify-between gap-3 p-4 text-left">
          <span class="min-w-0">
            <span class="block text-sm font-bold text-slate-100">🎯 Meine Ziele</span>
            <span class="block text-[11px] text-slate-400 mt-0.5 truncate">${summary}</span>
          </span>
          <svg class="w-4 h-4 mt-0.5 flex-shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
        </button>${body}`;
}
export function toggleStatsGoals() {
  const open = document.querySelector('#stats-goals > button')?.getAttribute('aria-expanded') === 'true';
  try { localStorage.setItem(STATS_GOALS_OPEN_KEY, open ? '0' : '1'); } catch (e) { /* egal */ }
  renderStatsGoals();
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
    weekDone: p.weekDone || null,   // Regular: Montag der zuletzt gefeierten Woche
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
      ...(g.type === 'regular' && g.weekDone ? { weekDone: g.weekDone } : {}),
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
    return `<button type="button" ${editing && !on ? 'disabled' : ''} data-on-click="goalFormFill('${k}')" aria-pressed="${on}"
          class="flex items-center gap-2 px-3 py-2.5 rounded-xl border text-left text-xs font-semibold transition ${on ? 'border-emerald-500 bg-emerald-500/15 text-slate-100' : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-700'} ${editing && !on ? 'opacity-40 cursor-not-allowed' : ''}">
          <span class="text-base leading-none">${t.icon}</span><span>${t.name}</span></button>`;
  }).join('');
  document.getElementById('g-type-desc').innerText = GOAL_TYPES[type].desc;
  document.getElementById('g-type-regeln').innerText = GOAL_TYPES[type].regeln;
  document.getElementById('g-gym-wrap').classList.toggle('hidden', type === 'regular');
  // Doppelt hält besser: Levelspanne statt einzelnem Grad
  document.getElementById('g-grade-col').classList.toggle('hidden', type === 'repeat');
  document.getElementById('g-gym-wrap').classList.toggle('grid-cols-2', type !== 'repeat');   // Halle dann über die volle Breite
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
    ? levels.map(l => `<option value="${escapeHtmlText(l)}">${escapeHtmlText(levelLabel(sc, l, sc.mapping && sc.mapping[l]))}</option>`).join('')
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
    b.className = `px-3 py-2 rounded-xl border text-xs font-semibold transition ${on ? 'border-emerald-500 bg-emerald-500/15 text-slate-100' : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-700'} ${editing && !on ? 'opacity-40 cursor-not-allowed' : ''}`;
    b.disabled = editing && !on;
  }
}
// Next Level: wie viele Routen ab dem Zielgrad (1 / 5 / 10)
export function goalSetNlCount(n) {
  const v = [1, 5, 10].includes(+n) ? +n : 1;
  document.getElementById('g-nl').value = String(v);
  for (const k of [1, 5, 10]) {
    const b = document.getElementById('g-nl-' + k), on = k === v;
    if (b) b.className = `px-3 py-2 rounded-xl border text-xs font-semibold transition ${on ? 'border-emerald-500 bg-emerald-500/15 text-slate-100' : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-700'}`;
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
    g.achievedAt = null;
    // Schon beim Anlegen erfüllt: still als erreicht vermerken – gefeiert wird nur, was eine neue Aktivität erreicht
    // Next Level: still bis zur nächsten offenen Stufe hochstufen (1 → 5 → 10)
    if (!goalNotStarted(g) && g.type === 'next_level') Object.assign(g, goalNlAdvance(g).g);
    else if (!goalNotStarted(g) && goalEval(g).met) g.achievedAt = new Date().toISOString();
    if (g.type === 'regular') g.weekDone = g.achievedAt ? weekStartIso(Date.now()) : null;   // laufende Woche ebenso still
  }
  if (!await goalPersist(g)) return;
  if (prev) goals[goals.indexOf(prev)] = g; else goals.push(g);
  saveGoalsLocal();
  assignGoalsOpenId(String(g.id));
  closeModal('goal-modal');
  renderLogbookGoals();
  renderHomeOnboarding();   // Nächste Schritte: „Ziel festlegen“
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
export function renderHomeStreak() {
  const el = document.getElementById('home-streak');
  if (!el) return;
  if (!currentAuthUser) { el.className = 'hidden'; el.innerHTML = ''; return; }
  const g = homeRegularGoal();
  // Lucide „flame“ (ISC-Lizenz): leuchtend mit Verlauf orange → rot, sonst einfarbig über currentColor
  const flame = `<svg class="streak-flame" viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="streak-grad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff8a1c"/><stop offset="1" stop-color="#ff2d1c"/></linearGradient></defs><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" fill="FILL" stroke="STROKE" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
  // Spalte der Profilkarte: Flamme + Zahl, darunter ein kurzes Wort; Einzelheiten zur Woche im title
  const spalte = (cls, svg, zahl, wort) => {
    el.className = `home-stat streak-pill ${cls}`;
    el.innerHTML = `<span class="hs-n">${svg}<b>${zahl}</b></span><span class="hs-l">${wort}</span>`;
  };
  const flameLit = flame.replace('FILL', 'url(#streak-grad)').replace('STROKE', '#ff2d1c');
  const flameOff = flame.replace('FILL', 'none').replace('STROKE', 'currentColor');
  if (!g) {
    el.title = 'Setze dir ein Wochenziel und sammle Flammen für jede Woche, in der du es schaffst';
    spalte('streak-cta', flameOff, '–', 'Ziel setzen');
    return;
  }
  const ev = goalEval(g);
  const started = !goalNotStarted(g);
  const streak = started ? ev.streak : 0;
  const left = Math.max(0, Math.ceil(g.target) - ev.n);
  const weekWord = streak === 1 ? 'Woche' : 'Wochen';
  const thisWeek = !started ? `ab ${goalDate(goalStartMs(g))}` : ev.met ? 'diese Woche ✓' : `noch ${left} diese Woche`;
  el.title = `Wochenziel ${goalNum(g.target, 1)}× pro Woche – ${thisWeek}${ev.best > streak ? ` · Rekord ${ev.best} Wochen` : ''}`;
  if (ev.paused) spalte('streak-paused', flameOff, streak, 'pausiert');
  else if (streak > 0) spalte('streak-lit', flameLit, streak, weekWord);
  else spalte('streak-cold', flameOff, 0, weekWord);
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
  if (currentAuthUser && !String(g.id).startsWith('local-')) {
    const { error } = await supabaseClient.from('goals').delete().eq('id', g.id);
    if (error) { alert('Ziel konnte nicht gelöscht werden: ' + error.message); return; }
  }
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
export async function goalsCheckReached() {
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
    if (g.achievedAt || !goalEval(g).met) continue;
    const upd = { ...g, achievedAt: new Date().toISOString() };
    if (!await goalPersist(upd, true)) continue;
    goals[goals.indexOf(g)] = upd;
    reached.push({ ...upd, first: true });
  }
  if (!reached.length) return reached;
  saveGoalsLocal();
  const me = getActiveUserName();
  for (const g of reached.filter(x => x.first)) {
    await postFeedEvent('goal', 'Ziel erreicht', `${me} hat das Ziel „${goalTitle(g)}“${g.gym ? ` in ${g.gym}` : ''} erreicht! 🎯`);
  }
  renderLogbookGoals();
  return reached;
}
export function goalReachedListHtml(list) {
  return list.map(g => `<div><p class="text-sm font-bold"${goalNeon(g) ? '' : ` style="color: ${goalColor(g)}"`}><span class="${goalNeon(g) ? 'neon-text' : ''}"><span>${GOAL_TYPES[g.type]?.icon || '🎯'}</span> ${escapeHtmlText(goalTitle(g))}</span></p>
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
    : 'Wochenziel erfüllt – weiter so! 💪';
  openModal('goal-reached-modal');
  celebrateWithConfetti(nl ? 'neon' : '');
}
export function startGoalInsightEntry() {
  const g = (pendingGoalReached || []).find(x => x.type === 'next_level');
  closeModal('goal-reached-modal');
  openEntryModal();
  if (g) {
    document.getElementById('entry-modal-title').innerText = '🏁 Ziel-Erkenntnis festhalten';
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
