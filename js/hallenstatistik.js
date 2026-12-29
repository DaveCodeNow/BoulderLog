/* Boulderlytics – Hallenadmin: statistische Zielvorgaben & Hallenstatistik.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './einladungen.js'; // Ladereihenfolge: dieses Modul läuft direkt nach einladungen.js
import { supabaseClient } from './supabase-start.js';
import { hitSector } from './helfer.js';
import { adminStatsGym, archivedRoutes, assignAdminStatsGym, currentAuthUser, gradArt, gradStufe, levelLayoutOf,
  mapLayouts, mapRoutes, routeDisplayName, routeHatGrad, routeIsClimb, routeLevel, scales,
  uiLocale } from './kern.js';
import { MEHR_GRIFFE, MEHR_STILE } from './merkmale.js';
import { currentTab, switchView } from './navigation.js';
import { parseLevelNumber } from './karte-bau.js';
import { INCLINE_LABELS, INCLINE_SORT, TAG_HOLD_LABELS, escapeHtmlText, styleLabel } from './routen.js';
import { closeModal, openModal } from './anmeldung.js';
import { partnerGymKeyById } from './partnerhallen.js';
import { sectorNamesForGym } from './hallenplan.js';
import { renderGymScalesView } from './logbuch-hallen.js';
import { gsCard } from './statistik.js';
// ---------- Ende Importe ----------

// =====================================================================
// HALLENADMIN: STATISTISCHE ZIELVORGABEN & HALLENSTATISTIK
// Ziele sind optional (partner_gyms.stat_targets). Ohne Ziele zeigt die Statistik Live-Werte
// und den historischen Durchschnitt (aktive + archivierte Routen der Halle).
// =====================================================================
export const PARTNER_STAT_STYLES = ['Dyno', 'Balance', 'Technik', 'Kraft', 'Finger', 'Mantle', 'Crack', 'TopOut'];
export const PARTNER_STAT_HOLDS = ['Crimps', 'Sloper', 'Jugs', 'Pinch', 'Pockets', 'Volumes', 'Crack', 'Edge', 'Footchips'];
export const PARTNER_DEFAULT_TOL = { pct: 5, grade: 0.5, days: 7 };
export const DAY_MS = 86400000;

export const pasNum = v => (v === '' || v == null || !isFinite(Number(v))) ? null : Number(v);
export const pasFmt = (v, digits = 0) => Number(v).toLocaleString(uiLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const pasPct = v => `${pasFmt(v, v > 0 && v < 10 ? 1 : 0)} %`;

export function ownPartnerGymNames() {
  return Object.keys(scales).filter(n => scales[n].isPartner && scales[n].isOwner);
}

export function partnerTargets(gym) {
  return scales[gym]?.statTargets || {};
}

export function partnerTolerances(gym) {
  const t = partnerTargets(gym).tolerances || {};
  return {
    pct: pasNum(t.pct) ?? PARTNER_DEFAULT_TOL.pct,
    grade: pasNum(t.grade) ?? PARTNER_DEFAULT_TOL.grade,
    days: pasNum(t.days) ?? PARTNER_DEFAULT_TOL.days,
    // Stil-Verteilung: eigene Toleranz; ohne Angabe wie die Grad-Verteilung (ältere Vorgaben hatten nur einen Prozentwert)
    stylePct: pasNum(t.stylePct) ?? pasNum(t.pct) ?? PARTNER_DEFAULT_TOL.pct
  };
}

export function gymGradeLevels(gym) {
  return Object.keys(scales[gym]?.mapping || {});
}

// Grad als Position auf der Hallenskala (1 … n); unbekannte Grade über die Zahl im Namen
export function routeGradeValue(gym, route) {
  const levels = gymGradeLevels(gym), idx = levels.indexOf(gradStufe(gym, route.grade));
  if (idx >= 0) return idx + 1;
  const n = parseLevelNumber(route.grade);
  if (gradArt(n) !== 'level') return levels.filter(l => gradArt(parseLevelNumber(l)) === gradArt(n) && parseLevelNumber(l) <= n).length || null;   // V/Fb: Platz auf der Hallenskala
  return n || null;
}

export function routeSectorName(gym, route) {
  if (route.sectorName) return route.sectorName;
  const layout = levelLayoutOf(mapLayouts[gym], routeLevel(route));
  const hit = layout ? hitSector({ x: Number(route.posX), y: Number(route.posY) }, layout) : null;
  return hit?.name || null;
}

export const routeSetTs = r => (r.setDate ? Date.parse(r.setDate) : NaN);

// Soll-Ist-Prüfung: 'range' = Ziel ± Toleranz, 'min' = mindestens Ziel − Toleranz, 'max' = höchstens Ziel + Toleranz
export function targetCheck(value, target, tol, mode = 'range') {
  if (target == null || value == null) return null;
  const diff = value - target;
  const ok = mode === 'min' ? diff >= -tol : mode === 'max' ? diff <= tol : Math.abs(diff) <= tol;
  return { ok, diff };
}

export function targetBadge(check) {
  if (!check) return '';
  return check.ok
    ? '<span class="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-px text-[10px] font-semibold text-emerald-300">✓ im Ziel</span>'
    : '<span class="inline-flex items-center gap-1 rounded-full border border-gold/50 bg-gold/15 px-1.5 py-px text-[10px] font-semibold text-gold">⚠️ Abweichung</span>';
}

export function computePartnerStats(gym) {
  const active = mapRoutes.filter(r => r.gymName === gym);
  const archived = archivedRoutes.filter(r => r.gymName === gym);
  const all = active.concat(archived);
  return {
    active, archived, all,
    boulderActive: active.filter(r => !routeIsClimb(r)),
    boulderAll: all.filter(r => !routeIsClimb(r))
  };
}

export const shareOf = (routes, pred) => routes.length ? routes.filter(pred).length / routes.length * 100 : null;

// Soll-Ist-Abgleich der Live-Halle: alle Werte außerhalb der Zielvorgaben (Hallenstatistik & Hallenbetrieb)
// hint sagt, in welche Richtung beim nächsten Schrauben korrigiert werden muss.
export function partnerStatDeviations(gym) {
  const S = computePartnerStats(gym);
  const T = partnerTargets(gym);
  const tol = partnerTolerances(gym);
  const gradeTargets = T.gradeDist || {}, sectorTargets = T.sectorGrade || {}, styleTargets = T.styles || {};
  const cycleDays = pasNum(T.age?.cycleDays), maxDays = pasNum(T.age?.maxDays);
  const targetCount = Object.keys(gradeTargets).length + Object.keys(sectorTargets).length + Object.keys(styleTargets).length + (cycleDays != null ? 1 : 0) + (maxDays != null ? 1 : 0);
  // group ordnet jede Abweichung einer Kategorie zu (siehe PARTNER_DEVIATION_GROUPS); label ist der Name innerhalb der Kategorie
  const deviations = [];
  if (!S.all.length) return { deviations, targetCount };
  const add = (group, check, label, valueText, targetText, below, above) => {
    if (check && !check.ok) deviations.push({ group, label, valueText, targetText, hint: check.diff < 0 ? below : above });
  };

  gymGradeLevels(gym).forEach(lvl => {
    const value = shareOf(S.boulderActive, r => routeHatGrad(r, lvl));
    const target = pasNum(gradeTargets[lvl]);
    add('grades', targetCheck(value, target, tol.pct), lvl, value != null ? pasPct(value) : '–', `${pasPct(target)} ± ${pasFmt(tol.pct, 1)}`, 'zu wenige', 'zu viele');
  });

  const levels = gymGradeLevels(gym);
  Object.keys(sectorTargets).forEach(sec => {
    const vals = S.boulderActive.filter(r => routeSectorName(gym, r) === sec).map(r => routeGradeValue(gym, r)).filter(v => v != null);
    const value = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    const target = pasNum(sectorTargets[sec]);
    add('sectors', targetCheck(value, target, tol.grade), `Sektor ${sec}`, value != null ? `${pasFmt(value, 1)}${levels[Math.round(value) - 1] ? ` (≈ ${levels[Math.round(value) - 1]})` : ''}` : '–', `${pasFmt(target, 1)} ± ${pasFmt(tol.grade, 1)}`, 'zu leicht', 'zu schwer');
  });

  PARTNER_STAT_STYLES.forEach(st => {
    const value = shareOf(S.active, r => (r.styles || []).includes(st));
    const target = pasNum(styleTargets[st]);
    add('styles', targetCheck(value, target, tol.stylePct, 'min'), styleLabel(st), value != null ? pasPct(value) : '–', `mind. ${pasPct(target)} − ${pasFmt(tol.stylePct, 1)}`, 'zu wenige', 'zu viele');
  });

  const now = Date.now();
  const lifetimes = S.archived.filter(r => isFinite(routeSetTs(r)) && r.archivedAt).map(r => Math.max(0, (Date.parse(r.archivedAt) - routeSetTs(r)) / DAY_MS));
  const avgLifetime = lifetimes.length ? lifetimes.reduce((a, b) => a + b, 0) / lifetimes.length : null;
  add('rotation', targetCheck(avgLifetime, cycleDays, tol.days), 'Rotationszyklus (Ø Standzeit)', avgLifetime != null ? `${pasFmt(avgLifetime)} Tage` : '–', `${pasFmt(cycleDays)} ± ${pasFmt(tol.days)} Tage`, 'zu kurz', 'zu lang');

  if (maxDays != null) {
    const overdue = S.active.filter(r => isFinite(routeSetTs(r)) && Math.floor((now - routeSetTs(r)) / DAY_MS) > maxDays);
    if (overdue.length) {
      const sectors = [...new Set(overdue.map(r => routeSectorName(gym, r)).filter(Boolean))];
      deviations.push({
        group: 'rotation',
        label: `Über Höchstalter${sectors.length ? ` (${sectors.join(', ')})` : ''}`,
        valueText: `${overdue.length} ${overdue.length === 1 ? 'Route' : 'Routen'}`,
        targetText: `keine älter als ${pasFmt(maxDays)} Tage`,
        hint: 'umschrauben'
      });
    }
  }
  return { deviations, targetCount };
}

// Kategorien der Abweichungen in fester Reihenfolge – Überschrift einmal je Gruppe, darunter die einzelnen Werte
export const PARTNER_DEVIATION_GROUPS = [
  ['grades', 'Schwierigkeitsgrade', 'Anteil am Bestand'],
  ['sectors', 'Ø-Grad je Sektor', 'Position auf der Hallenskala'],
  ['styles', 'Kletterstile', 'Mindestanteil'],
  ['rotation', 'Rotation & Alter', '']
];

// Gruppierte Liste der Abweichungen (Hallenstatistik und „Offene Zielvorgaben“ im Hallenbetrieb)
export function partnerDeviationListHtml(deviations) {
  return PARTNER_DEVIATION_GROUPS.map(([key, title, note]) => {
    const items = deviations.filter(d => d.group === key);
    if (!items.length) return '';
    return `
          <div class="rounded-xl border border-slate-700/60 bg-slate-900/40 px-3 py-2">
            <p class="flex items-baseline justify-between gap-2 border-b border-slate-700/50 pb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-300">
              <span>${title} <span class="font-normal normal-case tracking-normal text-slate-500">· ${items.length} ${items.length === 1 ? 'Abweichung' : 'Abweichungen'}</span></span>
              ${note ? `<span class="font-normal normal-case tracking-normal text-slate-500">${note}</span>` : ''}
            </p>
            <div class="divide-y divide-slate-700/40">${items.map(d => `
              <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-1.5 text-[11px]">
                <span class="flex items-center gap-1.5 text-slate-200">${escapeHtmlText(d.label)}<span class="rounded-full bg-gold/15 px-1.5 py-px text-[10px] font-semibold text-gold">${escapeHtmlText(d.hint)}</span></span>
                <span class="text-slate-400"><b class="text-gold">${escapeHtmlText(d.valueText)}</b> · Ziel ${escapeHtmlText(d.targetText)}</span>
              </div>`).join('')}</div>
          </div>`;
  }).join('');
}

// Eine Balkenzeile: Ist-Wert als Balken, historischer Ø als Strich, Ziel ± Toleranz als Band mit Ziellinie
export function pasBarRow({ label, sub, value, valueText, hist, histText, target, targetText, band, max, check, count }) {
  const pos = v => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;
  const warn = check && !check.ok;
  const bandHtml = band ? `<span class="absolute inset-y-0 rounded-sm" style="left:${pos(band[0])};width:calc(${pos(band[1])} - ${pos(band[0])});background:rgb(var(--ac-500) / .16);border:1px dashed rgb(var(--ac-400) / .55);"></span>` : '';
  const targetLine = target != null ? `<span class="absolute -inset-y-0.5 w-0.5 rounded-full" style="left:${pos(target)};background:rgb(var(--ac-300));"></span>` : '';
  const histLine = hist != null ? `<span class="absolute -inset-y-1 w-0.5 rounded-full bg-slate-300" style="left:${pos(hist)};"></span>` : '';
  const fill = value != null ? `<span class="absolute inset-y-0.5 left-0 rounded-r" style="width:${pos(value)};background:${warn ? 'rgb(var(--gold))' : 'rgb(var(--ac-500))'};"></span>` : '';
  // Unter dem Zielbereich: Fehlbetrag bis zur Untergrenze gelb zeigen – sonst sähe man bei 0 % (Balken ohne Breite) keine Warnfarbe
  const gap = warn && band && value != null && value < band[0]
    ? `<span class="absolute inset-y-0.5 rounded-sm" style="left:${pos(value)};width:calc(${pos(band[0])} - ${pos(value)});background:rgb(var(--gold) / .3);border:1px solid rgb(var(--gold) / .75);"></span>` : '';
  const tip = [`${label}: ${valueText}`, count != null ? `${count} Routen` : '', histText ? `historischer Ø ${histText}` : '', targetText ? `Ziel ${targetText}` : ''].filter(Boolean).join(' · ');
  return `
        <div class="grid items-center gap-2 py-1" style="grid-template-columns: minmax(3.5rem, 6.5rem) 1fr minmax(4.5rem, 7.5rem);" title="${escapeHtmlText(tip)}">
          <span class="min-w-0 leading-tight">
            <span class="block truncate text-[11px] text-slate-300">${escapeHtmlText(label)}</span>
            ${sub ? `<span class="block truncate text-[10px] text-slate-500">${escapeHtmlText(sub)}</span>` : ''}
          </span>
          <span class="relative h-3 rounded bg-slate-700/40">${bandHtml}${fill}${gap}${histLine}${targetLine}</span>
          <span class="text-right leading-tight">
            <span class="block text-[11px] font-semibold text-slate-100">${escapeHtmlText(valueText)} ${warn ? '<span class="text-gold" aria-label="Abweichung">⚠️</span>' : ''}</span>
            <span class="block text-[10px] text-slate-500">${histText ? `Ø ${escapeHtmlText(histText)}` : ''}${histText && targetText ? ' · ' : ''}${targetText ? `Ziel ${escapeHtmlText(targetText)}` : ''}</span>
          </span>
        </div>`;
}

export function pasLegend(withTarget) {
  return `<div class="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-400">
        <span class="inline-flex items-center gap-1"><span class="inline-block h-2 w-3 rounded-sm" style="background:rgb(var(--ac-500));"></span>Aktuell</span>
        <span class="inline-flex items-center gap-1"><span class="inline-block h-3 w-0.5 rounded bg-slate-300"></span>Historischer Ø</span>
        ${withTarget ? `<span class="inline-flex items-center gap-1"><span class="inline-block h-2 w-3 rounded-sm" style="background:rgb(var(--ac-500) / .16);border:1px dashed rgb(var(--ac-400) / .55);"></span>Ziel ± Toleranz</span>
        <span class="inline-flex items-center gap-1"><span class="inline-block h-2 w-3 rounded-sm" style="background:rgb(251 191 36);"></span>außerhalb</span>` : ''}
      </div>`;
}

export const pasAxisMax = (vals, floor = 10) => {
  const m = Math.max(floor, ...vals.filter(v => v != null && isFinite(v)));
  return Math.ceil(m / 10) * 10;
};

export function openPartnerAdminStats(gymId) {
  const key = partnerGymKeyById(gymId);
  if (key) assignAdminStatsGym(key);
  switchView('stats');
}

export function renderPartnerAdminStats() {
  const body = document.getElementById('pas-body');
  const select = document.getElementById('pas-gym-select');
  if (!body || !select) return;
  const gyms = ownPartnerGymNames();
  if (!gyms.includes(adminStatsGym)) assignAdminStatsGym(gyms[0] || null);
  select.innerHTML = gyms.map(g => `<option value="${escapeHtmlText(g)}">${escapeHtmlText(g)}</option>`).join('');
  select.value = adminStatsGym || '';
  select.classList.toggle('hidden', gyms.length < 2);
  const targetsBtn = select.nextElementSibling;
  if (targetsBtn) targetsBtn.classList.toggle('hidden', !adminStatsGym);

  if (!adminStatsGym) {
    body.innerHTML = `<p class="text-xs text-slate-500">${currentAuthUser ? 'Noch keine Partnerhalle angelegt. Lege sie unter Einstellungen → Hallenprofil an.' : 'Melde dich mit dem Hallenadmin-Konto an.'}</p>`;
    return;
  }

  const gym = adminStatsGym;
  const S = computePartnerStats(gym);
  const T = partnerTargets(gym);
  const tol = partnerTolerances(gym);
  const now = Date.now();
  const { deviations } = partnerStatDeviations(gym);

  if (!S.all.length) {
    body.innerHTML = gsCard('Noch keine Routen', 'Sobald Routen gesetzt sind, erscheinen hier Verteilungen, Altersstruktur und der Soll-Ist-Abgleich.', '', '');
    return;
  }

  // ---- Schwierigkeitsgrad-Verteilung (gesamt) ----
  const levels = gymGradeLevels(gym);
  const gradeTargets = T.gradeDist || {};
  const gradeRows = levels.map(lvl => {
    const value = shareOf(S.boulderActive, r => routeHatGrad(r, lvl));
    const hist = shareOf(S.boulderAll, r => routeHatGrad(r, lvl));
    const target = pasNum(gradeTargets[lvl]);
    const check = targetCheck(value, target, tol.pct);
    return { label: lvl, value, hist, target, check, count: S.boulderActive.filter(r => routeHatGrad(r, lvl)).length };
  });
  const gradeMax = pasAxisMax(gradeRows.flatMap(r => [r.value, r.hist, r.target != null ? r.target + tol.pct : null]));
  const gradeHasTargets = gradeRows.some(r => r.target != null);
  const gradeCard = gsCard('Schwierigkeitsgrad-Verteilung', `Anteil je Grad an ${S.boulderActive.length} aktiven Bouldern${S.active.length > S.boulderActive.length ? ' (Seilrouten nicht berücksichtigt)' : ''}`, '',
    pasLegend(gradeHasTargets) + `<div>${gradeRows.map(r => pasBarRow({
      label: r.label, value: r.value ?? 0, valueText: r.value != null ? pasPct(r.value) : '–', count: r.count,
      hist: r.hist, histText: r.hist != null ? pasPct(r.hist) : null,
      target: r.target, targetText: r.target != null ? `${pasPct(r.target)} ± ${pasFmt(tol.pct, 1)}` : null,
      band: r.target != null ? [Math.max(0, r.target - tol.pct), r.target + tol.pct] : null,
      max: gradeMax, check: r.check
    })).join('')}</div>`);

  // ---- Ø-Schwierigkeitsgrad pro Sektor ----
  const sectorTargets = T.sectorGrade || {};
  const sectorNames = [...new Set([...sectorNamesForGym(gym), ...S.boulderAll.map(r => routeSectorName(gym, r)).filter(Boolean)])];
  const avgGrade = routes => {
    const vals = routes.map(r => routeGradeValue(gym, r)).filter(v => v != null);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  };
  const gradeName = v => {
    const lvl = levels[Math.round(v) - 1];
    return lvl ? ` (≈ ${lvl})` : '';
  };
  const sectorRows = sectorNames.map(sec => {
    const live = S.boulderActive.filter(r => routeSectorName(gym, r) === sec);
    const value = avgGrade(live);
    const hist = avgGrade(S.boulderAll.filter(r => routeSectorName(gym, r) === sec));
    const target = pasNum(sectorTargets[sec]);
    const check = targetCheck(value, target, tol.grade);
    return { sec, value, hist, target, check, count: live.length };
  }).filter(r => r.value != null || r.hist != null || r.target != null);
  const levelMax = Math.max(levels.length, ...sectorRows.flatMap(r => [r.value || 0, r.hist || 0, (r.target || 0) + tol.grade]), 1);
  const sectorHasTargets = sectorRows.some(r => r.target != null);
  const sectorCard = gsCard('Ø-Schwierigkeitsgrad pro Wand/Sektor', `Position auf der Hallenskala (1 = ${escapeHtmlText(levels[0] || 'leichtester Grad')} … ${levels.length || '–'} = ${escapeHtmlText(levels[levels.length - 1] || 'schwerster Grad')})`, '',
    sectorRows.length ? pasLegend(sectorHasTargets) + `<div>${sectorRows.map(r => pasBarRow({
      label: r.sec, sub: r.value != null ? `${r.count} Routen${gradeName(r.value)}` : null,
      value: r.value ?? 0, valueText: r.value != null ? `Ø ${pasFmt(r.value, 1)}` : 'keine Routen', count: r.count,
      hist: r.hist, histText: r.hist != null ? pasFmt(r.hist, 1) : null,
      target: r.target, targetText: r.target != null ? `${pasFmt(r.target, 1)} ± ${pasFmt(tol.grade, 1)}` : null,
      band: r.target != null ? [Math.max(0, r.target - tol.grade), r.target + tol.grade] : null,
      max: levelMax, check: r.check
    })).join('')}</div>`
      : '<p class="text-xs text-slate-500">Noch keine Sektoren mit Routen.</p>');

  // ---- Stil-Verteilung (Mindestanteile) ----
  const styleTargets = T.styles || {};
  // Seltene Merkmale (merkmale.js) nur, wenn sie in der Halle vorkommen; Zielvorgaben gibt es nur für die häufigen
  const styleRows = [...PARTNER_STAT_STYLES, ...Object.keys(MEHR_STILE).filter(k => S.all.some(r => (r.styles || []).includes(k)))].map(st => {
    const value = shareOf(S.active, r => (r.styles || []).includes(st));
    const hist = shareOf(S.all, r => (r.styles || []).includes(st));
    const target = pasNum(styleTargets[st]);
    const check = targetCheck(value, target, tol.stylePct, 'min');
    return { label: styleLabel(st), value, hist, target, check, count: S.active.filter(r => (r.styles || []).includes(st)).length };
  });
  const noStyle = shareOf(S.active, r => !(r.styles || []).length);
  const styleMax = pasAxisMax(styleRows.flatMap(r => [r.value, r.hist, r.target]));
  const styleHasTargets = styleRows.some(r => r.target != null);
  const styleCard = gsCard('Stil-Verteilung', `Anteil der aktiven Routen mit diesem Stil (Mehrfachnennung möglich)${noStyle ? ` · ${pasPct(noStyle)} ohne Stil-Angabe` : ''}`, '',
    pasLegend(styleHasTargets) + `<div>${styleRows.map(r => pasBarRow({
      label: r.label, value: r.value ?? 0, valueText: r.value != null ? pasPct(r.value) : '–', count: r.count,
      hist: r.hist, histText: r.hist != null ? pasPct(r.hist) : null,
      target: r.target, targetText: r.target != null ? `mind. ${pasPct(r.target)}` : null,
      band: r.target != null ? [Math.max(0, r.target - tol.stylePct), styleMax] : null,
      max: styleMax, check: r.check
    })).join('')}</div>`);

  // ---- Grifftyp & Neigung (ohne Ziele, Live vs. historisch) ----
  const plainDist = (title, keys, labelOf, valuesOf) => {
    const rows = keys.map(k => ({
      label: labelOf(k),
      value: shareOf(S.active, r => valuesOf(r).includes(k)),
      hist: shareOf(S.all, r => valuesOf(r).includes(k)),
      count: S.active.filter(r => valuesOf(r).includes(k)).length
    }));
    const max = pasAxisMax(rows.flatMap(r => [r.value, r.hist]));
    return gsCard(title, 'Anteil der aktiven Routen (Mehrfachnennung möglich)', '', pasLegend(false) + `<div>${rows.map(r => pasBarRow({
      label: r.label, value: r.value ?? 0, valueText: r.value != null ? pasPct(r.value) : '–', count: r.count,
      hist: r.hist, histText: r.hist != null ? pasPct(r.hist) : null, max
    })).join('')}</div>`);
  };
  const holdCard = plainDist('Grifftypen', [...PARTNER_STAT_HOLDS, ...Object.keys(MEHR_GRIFFE).filter(k => S.all.some(r => (r.holdTypes || []).includes(k)))], k => TAG_HOLD_LABELS[k] || k, r => r.holdTypes || []);
  const inclineCard = plainDist('Wandneigung', INCLINE_SORT, k => INCLINE_LABELS[k] || k, r => inclineList(r.incline));

  // ---- Altersstruktur & Rotation ----
  const ageT = T.age || {};
  const cycleDays = pasNum(ageT.cycleDays);
  const maxDays = pasNum(ageT.maxDays);
  const dated = S.active.filter(r => isFinite(routeSetTs(r)));
  const ages = dated.map(r => ({ r, days: Math.max(0, Math.floor((now - routeSetTs(r)) / DAY_MS)) })).sort((a, b) => b.days - a.days);
  const avgAge = ages.length ? ages.reduce((a, b) => a + b.days, 0) / ages.length : null;
  const lifetimes = S.archived
    .filter(r => isFinite(routeSetTs(r)) && r.archivedAt)
    .map(r => Math.max(0, (Date.parse(r.archivedAt) - routeSetTs(r)) / DAY_MS));
  const avgLifetime = lifetimes.length ? lifetimes.reduce((a, b) => a + b, 0) / lifetimes.length : null;
  const overdue = maxDays != null ? ages.filter(a => a.days > maxDays) : [];
  const cycleCheck = targetCheck(avgLifetime, cycleDays, tol.days);
  const maxCheck = maxDays != null && ages.length ? { ok: overdue.length === 0, diff: overdue.length } : null;
  const ageThreshold = maxDays ?? cycleDays ?? null;
  const oldest = ages.slice(0, 6);
  const ageTile = (label, value, sub, check) => `
        <div class="rounded-xl border border-slate-700/60 bg-slate-900/40 p-3">
          <p class="text-[10px] uppercase tracking-wide text-slate-500">${label}</p>
          <p class="mt-1 text-lg font-bold text-slate-100">${value}</p>
          <p class="text-[10px] text-slate-500">${sub}</p>
          ${check ? `<div class="mt-1">${targetBadge(check)}</div>` : ''}
        </div>`;
  const ageCard = gsCard('Altersstruktur & Rotation', `${dated.length} von ${S.active.length} aktiven Routen mit Schraubdatum`, '', `
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
          ${ageTile('Ø Alter (aktiv)', avgAge != null ? `${pasFmt(avgAge)} Tage` : '–', 'seit dem Schraubdatum', null)}
          ${ageTile('Ø Standzeit (historisch)', avgLifetime != null ? `${pasFmt(avgLifetime)} Tage` : '–', cycleDays != null ? `Ziel-Rotation ${pasFmt(cycleDays)} ± ${pasFmt(tol.days)} Tage` : `${lifetimes.length} archivierte Routen`, cycleCheck)}
          ${ageTile('Über Höchstalter', maxDays != null ? `${overdue.length}` : '–', maxDays != null ? `älter als ${pasFmt(maxDays)} Tage` : 'kein Höchstalter festgelegt', maxCheck)}
        </div>
        ${oldest.length ? `<div>
          <p class="mb-1 text-[11px] font-semibold text-slate-300">Älteste Boulder</p>
          <div class="divide-y divide-slate-700/50">${oldest.map(({ r, days }) => {
        const late = ageThreshold != null && days > ageThreshold;
        return `<div class="flex items-center justify-between gap-2 py-1.5 text-[11px]">
              <span class="min-w-0 truncate text-slate-200">${escapeHtmlText(routeDisplayName(r))} <span class="text-slate-500">· ${escapeHtmlText(routeSectorName(gym, r) || 'ohne Sektor')}</span></span>
              <span class="flex-shrink-0 ${late ? 'font-semibold text-gold' : 'text-slate-400'}">${days} Tage${late ? ' ⚠️' : ''}</span>
            </div>`;
      }).join('')}</div>
        </div>` : ''}`);

  // ---- Kennzahlen & Abweichungen ----
  const targetCount = Object.keys(gradeTargets).length + Object.keys(sectorTargets).length + Object.keys(styleTargets).length + (cycleDays != null ? 1 : 0) + (maxDays != null ? 1 : 0);
  const kpi = (label, value, sub) => `<div class="rounded-xl border border-slate-700/60 bg-slate-800 p-3"><p class="text-[10px] uppercase tracking-wide text-slate-500">${label}</p><p class="mt-1 text-xl font-bold text-slate-100">${value}</p><p class="text-[10px] text-slate-500">${sub}</p></div>`;
  const kpis = `<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
        ${kpi('Aktive Routen', S.active.length, `${S.all.length} insgesamt erfasst`)}
        ${kpi('Ø Alter', avgAge != null ? `${pasFmt(avgAge)} T.` : '–', avgLifetime != null ? `historisch Ø ${pasFmt(avgLifetime)} T. Standzeit` : 'noch keine Historie')}
        ${kpi('Zielvorgaben', targetCount || '–', targetCount ? `Toleranz ± ${pasFmt(tol.pct, 1)} % / ± ${pasFmt(tol.grade, 1)} St.` : 'optional – über 🎯 festlegen')}
        ${kpi('Abweichungen', targetCount ? deviations.length : '–', targetCount ? (deviations.length ? 'außerhalb der Toleranz' : 'alles im Zielbereich') : 'ohne Ziele keine Prüfung')}
      </div>`;
  const deviationCard = targetCount ? gsCard(
    deviations.length ? `⚠️ ${deviations.length} ${deviations.length === 1 ? 'Wert' : 'Werte'} außerhalb des Zielbereichs` : '✓ Alle Werte im Zielbereich',
    'Soll-Ist-Abgleich inklusive Toleranz', '',
    deviations.length ? `<div class="space-y-2">${partnerDeviationListHtml(deviations)}</div>` : '') : '';

  body.innerHTML = kpis + deviationCard + gradeCard + sectorCard + styleCard + ageCard + holdCard + inclineCard;
}

// ---------- Zielvorgaben-Dialog ----------
export let targetsModalGym = null;

export function openPartnerTargetsModal(gymId) {
  const key = partnerGymKeyById(gymId);
  if (!key || !scales[key]?.isOwner) return;
  targetsModalGym = key;
  const T = partnerTargets(key);
  const tolT = T.tolerances || {};
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v ?? ''; };
  document.getElementById('pt-gym-name').textContent = key;
  setVal('pt-tol-pct', tolT.pct); setVal('pt-tol-grade', tolT.grade); setVal('pt-tol-days', tolT.days); setVal('pt-tol-style', tolT.stylePct);
  // Stil-Toleranz ohne eigene Angabe = Toleranz der Grad-Verteilung: als Platzhalter zeigen und beim Tippen mitführen
  const syncStylePh = () => {
    const v = pasNum(document.getElementById('pt-tol-pct').value) ?? PARTNER_DEFAULT_TOL.pct;
    document.getElementById('pt-tol-style').placeholder = String(v).replace('.', ',');
    document.getElementById('pt-tol-style-wrap').title = `Ohne Angabe wie die Grad-Verteilung (${pasFmt(v, 1)})`;
  };
  document.getElementById('pt-tol-pct').oninput = syncStylePh;
  syncStylePh();
  setVal('pt-age-cycle', T.age?.cycleDays); setVal('pt-age-max', T.age?.maxDays);

  const field = (group, k, label, v, attrs) => `<label class="space-y-1 text-slate-400"><span class="block truncate">${escapeHtmlText(label)}</span>
        <input type="number" data-group="${group}" data-key="${escapeHtmlText(k)}" value="${v ?? ''}" ${attrs} class="w-full rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-100"></label>`;
  const levels = gymGradeLevels(key);
  document.getElementById('pt-grade-dist').innerHTML = levels.length
    ? levels.map(l => field('gradeDist', l, `${l} (%)`, T.gradeDist?.[l], 'min="0" max="100" step="0.5" placeholder="–"')).join('')
    : '<p class="col-span-full text-slate-500">Im Hallenprofil sind noch keine Grade angelegt.</p>';
  const sectors = sectorNamesForGym(key);
  document.getElementById('pt-sector-hint').textContent = levels.length
    ? `Wert auf der Hallenskala: 1 = ${levels[0]} … ${levels.length} = ${levels[levels.length - 1]}. Dezimalwerte erlaubt (z. B. 5,0).`
    : '';
  document.getElementById('pt-sector-grade').innerHTML = sectors.length
    ? sectors.map(s => field('sectorGrade', s, `Sektor ${s}`, T.sectorGrade?.[s], `min="1" max="${Math.max(levels.length, 1)}" step="0.1" placeholder="–"`)).join('')
    : '<p class="col-span-full text-slate-500">Noch keine Sektoren angelegt.</p>';
  document.getElementById('pt-styles').innerHTML = PARTNER_STAT_STYLES
    .map(st => field('styles', st, `${styleLabel(st)} (mind. %)`, T.styles?.[st], 'min="0" max="100" step="1" placeholder="–"')).join('');
  document.getElementById('pt-msg').classList.add('hidden');
  updateTargetGradeSum();
  document.getElementById('pt-grade-dist').oninput = updateTargetGradeSum;
  // Entfernte Bereiche (targets.off); alle zugeklappt, Kurzfassung im Kopf
  ptOff = new Set(Array.isArray(T.off) ? T.off.filter(k => PT_SECTIONS.includes(k)) : []);
  document.querySelectorAll('#pt-sections details.pt-sec').forEach(d => { d.open = false; });
  document.getElementById('pt-sections').oninput = ptUpdateSummaries;
  ptLayoutSections();
  openModal('partner-targets-modal');
}

// ---------- Zielvorgaben-Bereiche: aufklappbar, entfernbar ----------
export const PT_SECTIONS = ['grades', 'sectors', 'styles', 'age'];
export let ptOff = new Set();
// Aktive Bereiche in fester Reihenfolge oben, entfernte als Platzhalter mit „+“ darunter
export function ptLayoutSections() {
  const on = PT_SECTIONS.filter(k => !ptOff.has(k)), off = PT_SECTIONS.filter(k => ptOff.has(k));
  PT_SECTIONS.forEach(k => {
    const sec = document.querySelector(`#pt-sections details[data-sec="${k}"]`);
    const add = document.querySelector(`#pt-sections [data-add="${k}"]`);
    if (!sec || !add) return;
    sec.classList.toggle('hidden', ptOff.has(k));
    add.classList.toggle('hidden', !ptOff.has(k));
    sec.style.order = String(on.indexOf(k));
    add.style.order = String(10 + off.indexOf(k));
  });
  ptUpdateSummaries();
}
export function ptSetSection(key, enabled) {
  if (!PT_SECTIONS.includes(key)) return;
  if (enabled) ptOff.delete(key); else ptOff.add(key);
  ptLayoutSections();
  // Wieder hinzugefügt: gleich aufklappen (eingetragene Werte bleiben bis zum Speichern erhalten)
  if (enabled) { const d = document.querySelector(`#pt-sections details[data-sec="${key}"]`); if (d) d.open = true; }
}
// Kurzfassung im Kopf: wie viele Ziele eingetragen sind
export function ptUpdateSummaries() {
  const filled = sel => [...document.querySelectorAll(sel)].filter(i => pasNum(i.value) != null).length;
  const counts = {
    grades: filled('#pt-grade-dist input'), sectors: filled('#pt-sector-grade input'),
    styles: filled('#pt-styles input'), age: filled('#pt-age-cycle, #pt-age-max')
  };
  PT_SECTIONS.forEach(k => {
    const el = document.querySelector(`#pt-sections [data-sum="${k}"]`);
    if (!el) return;
    const n = counts[k];
    el.textContent = n ? (n === 1 ? '1 Ziel festgelegt' : `${n} Ziele festgelegt`) : 'Noch keine Ziele';
    el.classList.toggle('has-targets', n > 0);
  });
}

export function updateTargetGradeSum() {
  const el = document.getElementById('pt-grade-sum');
  if (!el) return;
  const vals = [...document.querySelectorAll('#pt-grade-dist input')].map(i => pasNum(i.value)).filter(v => v != null);
  if (!vals.length) { el.textContent = ''; return; }
  const sum = vals.reduce((a, b) => a + b, 0);
  const off = Math.abs(sum - 100) > 0.5;
  el.innerHTML = `Summe: <b class="${off ? 'text-red-300' : 'text-emerald-300'}">${pasFmt(sum, 1)} %</b>${off ? ' – die Ziel-Anteile sollten zusammen etwa 100 % ergeben' : ''}`;
}

export async function savePartnerTargets(e) {
  e.preventDefault();
  const gym = targetsModalGym;
  const scale = scales[gym];
  const msg = document.getElementById('pt-msg');
  if (!scale?.db_id || !scale.isOwner) return;
  const read = id => pasNum(document.getElementById(id)?.value);
  const group = name => {
    const out = {};
    document.querySelectorAll(`#partner-targets-form input[data-group="${name}"]`).forEach(i => {
      const v = pasNum(i.value);
      if (v != null) out[i.dataset.key] = v;
    });
    return out;
  };
  const targets = {};
  // Entfernte Bereiche: weder Ziele noch Toleranz speichern, nur merken, dass sie entfernt sind
  const on = k => !ptOff.has(k);
  const tolerances = Object.fromEntries([
    ['pct', on('grades') ? read('pt-tol-pct') : null], ['grade', on('sectors') ? read('pt-tol-grade') : null],
    ['days', on('age') ? read('pt-tol-days') : null], ['stylePct', on('styles') ? read('pt-tol-style') : null]
  ].filter(([, v]) => v != null));
  if (Object.keys(tolerances).length) targets.tolerances = tolerances;
  [['gradeDist', 'grades'], ['sectorGrade', 'sectors'], ['styles', 'styles']]
    .forEach(([k, sec]) => { const v = on(sec) ? group(k) : {}; if (Object.keys(v).length) targets[k] = v; });
  const age = on('age') ? Object.fromEntries([['cycleDays', read('pt-age-cycle')], ['maxDays', read('pt-age-max')]].filter(([, v]) => v != null)) : {};
  if (Object.keys(age).length) targets.age = age;
  if (ptOff.size) targets.off = PT_SECTIONS.filter(k => ptOff.has(k));

  const { error } = await supabaseClient.from('partner_gyms').update({ stat_targets: targets }).eq('gym_id', scale.db_id);
  if (error) {
    msg.textContent = /stat_targets/.test(error.message || '')
      ? 'Die Datenbank kennt noch keine Zielvorgaben – bitte supabase_partner_stats.sql im SQL-Editor ausführen.'
      : `Speichern fehlgeschlagen: ${error.message}`;
    msg.classList.remove('hidden');
    return;
  }
  scale.statTargets = targets;
  closeModal('partner-targets-modal');
  renderGymScalesView();
  if (currentTab === 'stats') renderPartnerAdminStats();
}

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
export function setAdminStatsGym(gym) { assignAdminStatsGym(gym); renderPartnerAdminStats(); }
export function openAdminStatsTargets() { openPartnerTargetsModal(scales[adminStatsGym]?.db_id); }
