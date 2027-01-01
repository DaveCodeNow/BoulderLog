/* Boulderlytics – Hallenadmin: statistische Zielvorgaben & Hallenstatistik.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './einladungen.js'; // Ladereihenfolge: dieses Modul läuft direkt nach einladungen.js
import { supabaseClient } from './supabase-start.js';
import { hitSector } from './helfer.js';
import { adminStatsGym, archivedRoutes, assignAdminStatsGym, gradArt, gradKurz, gradStufe, levelLayoutOf, mapLayouts,
  mapRoutes, routeDisplayName, routeHatGrad, routeIsClimb, routeLevel, scales, uiLocale } from './kern.js';
import { MEHR_GRIFFE, MEHR_STILE } from './merkmale.js';
import { currentTab, switchView } from './navigation.js';
import { parseLevelNumber } from './karte-bau.js';
import { INCLINE_LABELS, INCLINE_SORT, TAG_HOLD_LABELS, escapeHtmlText, styleLabel } from './routen.js';
import { closeModal, openModal } from './anmeldung.js';
import { partnerGymKeyById } from './partnerhallen.js';
import { sectorNamesForGym } from './hallenplan.js';
import { renderGymScalesView } from './logbuch-hallen.js';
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

// Soll-Ist-Abgleich der Live-Halle: alle Werte außerhalb der Zielvorgaben (Hallenstatistik, Startseite, Vorschlag beim Einplanen)
// hint sagt, in welche Richtung beim nächsten Schrauben korrigiert werden muss. band/max: Zielbereich für die Anzeige,
// key + fehlt: wie viele Routen bis zum Zielwert fehlen (Level und Stile)
export function partnerTargetCount(gym) {
  const T = partnerTargets(gym), n = o => Object.keys(o || {}).length;
  return n(T.gradeDist) + n(T.sectorGrade) + n(T.styles) + (pasNum(T.age?.cycleDays) != null ? 1 : 0) + (pasNum(T.age?.maxDays) != null ? 1 : 0);
}
export const pasPp = v => `${pasFmt(v, v % 1 ? 1 : 0)} %`;
export const pasZielText = (lo, hi, f) => hi == null ? `Ziel ab ${f(lo)}` : `Ziel ${f(lo)} bis ${f(hi)}`;
export function partnerStatDeviations(gym) {
  const S = computePartnerStats(gym);
  const T = partnerTargets(gym);
  const tol = partnerTolerances(gym);
  const targetCount = partnerTargetCount(gym);
  const deviations = [];
  if (!S.all.length) return { deviations, targetCount };
  const levels = gymGradeLevels(gym);
  const fehlt = (value, target, n) => value != null && value < target ? Math.max(1, Math.round((target - value) / 100 * n)) : 0;

  levels.forEach(lvl => {
    const value = shareOf(S.boulderActive, r => routeHatGrad(r, lvl)), target = pasNum(T.gradeDist?.[lvl]);
    const check = targetCheck(value, target, tol.pct);
    if (!check || check.ok) return;
    const band = [Math.max(0, target - tol.pct), target + tol.pct];
    deviations.push({ group: 'grades', key: lvl, fehlt: fehlt(value, target, S.boulderActive.length), label: lvl, value, band, max: pasAxisMax([value, band[1]]),
      valueText: pasPct(value), targetText: pasZielText(...band, pasPp), hint: check.diff < 0 ? 'zu wenige' : 'zu viele' });
  });

  Object.keys(T.sectorGrade || {}).forEach(sec => {
    const value = pasSchnitt(gym, S.boulderActive.filter(r => routeSectorName(gym, r) === sec)), target = pasNum(T.sectorGrade[sec]);
    const check = targetCheck(value, target, tol.grade);
    if (!check || check.ok) return;
    const band = [Math.max(0, target - tol.grade), target + tol.grade];
    deviations.push({ group: 'sectors', label: sec, name: true, value, band, max: Math.max(levels.length, band[1], value),
      valueText: `Ø ${pasFmt(value, 1)}`, targetText: pasZielText(...band, v => pasFmt(v, 1)), hint: check.diff < 0 ? 'zu leicht' : 'zu schwer' });
  });

  PARTNER_STAT_STYLES.forEach(st => {
    const value = shareOf(S.active, r => (r.styles || []).includes(st)), target = pasNum(T.styles?.[st]);
    const check = targetCheck(value, target, tol.stylePct, 'min');
    if (!check || check.ok) return;
    const lo = Math.max(0, target - tol.stylePct), max = pasAxisMax([value, target + tol.stylePct]);
    deviations.push({ group: 'styles', key: st, fehlt: fehlt(value, target, S.active.length), label: styleLabel(st), value, band: [lo, max], max,
      valueText: pasPct(value), targetText: pasZielText(lo, null, pasPp), hint: 'zu wenige' });
  });

  const cycleDays = pasNum(T.age?.cycleDays), maxDays = pasNum(T.age?.maxDays);
  const avgLifetime = pasStandzeit(S);
  const cycle = targetCheck(avgLifetime, cycleDays, tol.days);
  if (cycle && !cycle.ok) {
    const band = [Math.max(0, cycleDays - tol.days), cycleDays + tol.days];
    deviations.push({ group: 'rotation', label: 'Hängezeit im Schnitt', value: avgLifetime, band, max: Math.max(avgLifetime, band[1]) * 1.2,
      valueText: pasTage(avgLifetime), targetText: pasZielText(...band, v => pasFmt(v)), hint: cycle.diff < 0 ? 'zu kurz' : 'zu lang' });
  }
  if (maxDays != null) {
    const n = S.active.filter(r => isFinite(routeSetTs(r)) && Math.floor((Date.now() - routeSetTs(r)) / DAY_MS) > maxDays).length;
    if (n) deviations.push({ group: 'rotation', label: 'Zu alte Routen', valueText: n === 1 ? '1 Route' : `${n} Routen`, targetText: `Höchstens ${pasFmt(maxDays)} Tage`, hint: 'umschrauben' });
  }
  return { deviations, targetCount };
}
export const pasTage = v => { const n = Math.round(v); return n === 1 ? '1 Tag' : `${pasFmt(n)} Tage`; };
// Ø-Grad als Position auf der Hallenskala bzw. Ø-Hängezeit archivierter Routen in Tagen
export function pasSchnitt(gym, routes) {
  const vals = routes.map(r => routeGradeValue(gym, r)).filter(v => v != null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}
export function pasStandzeit(S) {
  const t = S.archived.filter(r => isFinite(routeSetTs(r)) && r.archivedAt).map(r => Math.max(0, (Date.parse(r.archivedAt) - routeSetTs(r)) / DAY_MS));
  return t.length ? t.reduce((a, b) => a + b, 0) / t.length : null;
}

export const pasAxisMax = (vals, floor = 10) => {
  const m = Math.max(floor, ...vals.filter(v => v != null && isFinite(v)));
  return Math.ceil(m / 10) * 10;
};

// Eine Wertzeile: Name, Hinweis bzw. Wert, Balken mit Zielbereich und Strich für den bisherigen Schnitt, darunter Zahlen
export function pasWertHtml({ label, name, hint, value, valueText, hist, band, max, targetText }) {
  const pos = v => `${Math.max(0, Math.min(100, v / max * 100))}%`;
  const bahn = value == null && !band ? '' : `<div class="ps-bahn${hint ? ' daneben' : ''}">${band ? `<i class="ziel" style="left:${pos(band[0])};right:calc(100% - ${pos(band[1])})"></i>` : ''}${hint ? `<i class="ist" style="left:${pos(value)}"></i>` : `<i class="balken" style="width:${pos(value || 0)}"></i>`}${hist != null ? `<i class="hist" style="left:${pos(hist)}"></i>` : ''}</div>`;
  return `<div class="ps-wert"><div><b${name ? ' data-i18n-skip' : ''}>${escapeHtmlText(label)}</b>${hint ? `<span class="daneben">${hint}</span>` : `<span>${valueText}</span>`}</div>${bahn}
      ${hint || targetText ? `<small><span>${hint ? valueText : ''}</span><span>${targetText || ''}</span></small>` : ''}</div>`;
}

export function openPartnerAdminStats(gymId) {
  const key = partnerGymKeyById(gymId);
  if (key) assignAdminStatsGym(key);
  switchView('stats');
}

// Verteilungen in einem Kasten, oben der Umschalter
export let pasTeil = 'level';
export const PAS_TEILE = { level: 'Level', waende: 'Wände', stile: 'Stile', griffe: 'Griffe', neigung: 'Neigung' };
export function setPasTeil(teil) { pasTeil = teil; renderPartnerAdminStats(); }

export function pasVerteilungHtml(gym, S) {
  const T = partnerTargets(gym), tol = partnerTolerances(gym), levels = gymGradeLevels(gym);
  if (pasTeil === 'level') {
    const rows = levels.map(lvl => {
      const value = shareOf(S.boulderActive, r => routeHatGrad(r, lvl)) ?? 0, target = pasNum(T.gradeDist?.[lvl]);
      return { lvl, value, target, hist: shareOf(S.boulderAll, r => routeHatGrad(r, lvl)), check: targetCheck(value, target, tol.pct) };
    });
    const max = Math.max(5, ...rows.flatMap(r => [r.value, r.target || 0, r.hist || 0])) * 1.05, h = v => `${v / max * 100}%`;
    return rows.length ? `<div class="ps-saeulen" style="grid-template-columns:repeat(${rows.length},minmax(0,1fr))" data-i18n-skip>${rows.map(r => `<span title="${escapeHtmlText(r.lvl)}"><em>${pasFmt(r.value)}</em><u><i class="${r.check && !r.check.ok ? 'daneben' : ''}" style="height:${h(r.value)}"></i>${r.hist != null ? `<s class="hist" style="bottom:${h(r.hist)}"></s>` : ''}${r.target != null ? `<s style="bottom:${h(r.target)}"></s>` : ''}</u><small>${escapeHtmlText(gradKurz(r.lvl))}</small></span>`).join('')}</div>`
      : '<p class="ps-nichts">Noch keine Level angelegt.</p>';
  }
  let rows;
  if (pasTeil === 'waende') {
    const namen = [...new Set([...sectorNamesForGym(gym), ...S.boulderAll.map(r => routeSectorName(gym, r)).filter(Boolean)])];
    const von = (liste, sec) => liste.filter(r => routeSectorName(gym, r) === sec);
    rows = namen.map(sec => {
      const live = von(S.boulderActive, sec), value = pasSchnitt(gym, live), target = pasNum(T.sectorGrade?.[sec]);
      return { label: sec, name: true, value, valueText: value != null ? `Ø ${pasFmt(value, 1)} · ${live.length === 1 ? '1 Route' : `${live.length} Routen`}` : 'Keine Routen', hist: pasSchnitt(gym, von(S.boulderAll, sec)),
        band: target != null ? [Math.max(0, target - tol.grade), target + tol.grade] : null, max: Math.max(levels.length, 1), targetText: target != null ? pasZielText(Math.max(0, target - tol.grade), target + tol.grade, v => pasFmt(v, 1)) : '' };
    }).filter(r => r.value != null || r.hist != null || r.band);
  } else {
    const [keys, labelOf, valuesOf] = pasTeil === 'stile' ? [[...PARTNER_STAT_STYLES, ...Object.keys(MEHR_STILE)], styleLabel, r => r.styles || []]
      : pasTeil === 'griffe' ? [[...PARTNER_STAT_HOLDS, ...Object.keys(MEHR_GRIFFE)], k => TAG_HOLD_LABELS[k] || k, r => r.holdTypes || []]
      : [INCLINE_SORT, k => INCLINE_LABELS[k] || k, r => inclineList(r.incline)];
    rows = keys.map(k => {
      const value = shareOf(S.active, r => valuesOf(r).includes(k)), target = pasTeil === 'stile' ? pasNum(T.styles?.[k]) : null;
      return { label: labelOf(k), value, valueText: value != null ? pasPct(value) : '–', hist: shareOf(S.all, r => valuesOf(r).includes(k)), target };
    }).filter(r => r.value || r.hist || r.target != null);   // seltene Merkmale nur, wenn sie in der Halle vorkommen
    const max = pasAxisMax(rows.flatMap(r => [r.value, r.hist, r.target]));
    rows.forEach(r => { r.max = max; if (r.target != null) { const lo = Math.max(0, r.target - tol.stylePct); r.band = [lo, max]; r.targetText = pasZielText(lo, null, pasPp); } });
  }
  return rows.map(pasWertHtml).join('') || '<p class="ps-nichts">Noch keine Angaben an den Routen.</p>';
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
  document.querySelector('#partner-admin-stats .ps-titel > button').classList.toggle('hidden', !adminStatsGym);
  if (!adminStatsGym) { body.innerHTML = '<p class="ps-hinweis">Noch keine Partnerhalle angelegt.</p>'; return; }

  const gym = adminStatsGym;
  const S = computePartnerStats(gym);
  if (!S.all.length) { body.innerHTML = '<p class="ps-hinweis">Sobald Routen gesetzt sind, siehst du hier Verteilung und Alter.</p>'; return; }
  const { deviations, targetCount } = partnerStatDeviations(gym), T = partnerTargets(gym);
  const maxDays = pasNum(T.age?.maxDays), grenze = maxDays ?? pasNum(T.age?.cycleDays);
  const ages = S.active.filter(r => isFinite(routeSetTs(r))).map(r => ({ r, days: Math.max(0, Math.floor((Date.now() - routeSetTs(r)) / DAY_MS)) })).sort((a, b) => b.days - a.days);
  const avgAge = ages.length ? ages.reduce((a, b) => a + b.days, 0) / ages.length : null, standzeit = pasStandzeit(S);
  const zahl = (wert, text) => `<span><b>${wert}</b><small>${text}</small></span>`;
  const drei = `<section class="kasten-flaeche ps-drei">${zahl(S.active.length, S.active.length === 1 ? 'Route' : 'Routen')}${zahl(avgAge != null ? pasFmt(avgAge) : '–', 'Tage alt im Schnitt')}${maxDays != null ? zahl(ages.filter(a => a.days > maxDays).length, 'zu alt') : zahl(standzeit != null ? pasFmt(standzeit) : '–', 'Tage Hängezeit')}</section>`;
  const ziele = targetCount ? `<section class="kasten-flaeche ps-kasten"><div class="ps-kopf"><b>${deviations.length ? 'Neben dem Ziel' : 'Alles im Ziel'}</b><small>${deviations.length ? `${deviations.length} von ${targetCount}` : '✓'}</small></div>${deviations.map(pasWertHtml).join('')}</section>`
    : `<button type="button" class="kasten-flaeche ps-kasten ps-einladung" data-on-click="openAdminStatsTargets()"><span class="ps-ico">🎯</span><span class="ps-text"><b>Ziele festlegen</b><small>Dann siehst du hier, was der Halle fehlt</small></span><span class="ps-pfeil">›</span></button>`;
  const mitZiel = { level: Object.keys(T.gradeDist || {}).length, waende: Object.keys(T.sectorGrade || {}).length, stile: Object.keys(T.styles || {}).length }[pasTeil];
  const verteilung = `<section class="kasten-flaeche ps-kasten"><div class="ps-kopf"><b>Verteilung</b><small>${pasTeil === 'waende' ? 'Level im Schnitt' : 'Anteil in %'}</small></div>
      <div class="soc-seg">${Object.entries(PAS_TEILE).map(([k, t]) => `<button type="button" class="${k === pasTeil ? 'on' : ''}" aria-pressed="${k === pasTeil}" data-on-click="setPasTeil('${k}')">${t}</button>`).join('')}</div>
      ${pasVerteilungHtml(gym, S)}
      <div class="ps-legende"><span><i class="jetzt"></i><span>Jetzt</span></span><span><i class="hist"></i><span>Bisher im Schnitt</span></span>${mitZiel ? `<span><i class="${pasTeil === 'level' ? 'zielstrich' : 'ziel'}"></i><span>Ziel</span></span>` : ''}</div></section>`;
  const alt = ages.length ? `<section class="kasten"><div class="ps-kopf"><b>Älteste Routen</b>${standzeit != null && maxDays != null ? `<small>Hängezeit Ø ${pasTage(standzeit)}</small>` : ''}</div>
      ${ages.slice(0, 5).map(({ r, days }) => `<div class="zeile"><span class="ps-text"><b data-i18n-skip>${escapeHtmlText(routeDisplayName(r))}</b><small data-i18n-skip>${escapeHtmlText(routeSectorName(gym, r) || '')}</small></span><span class="ps-tage-alt${grenze != null && days > grenze ? ' daneben' : ''}">${pasTage(days)}</span></div>`).join('')}</section>` : '';
  body.innerHTML = drei + ziele + verteilung + alt;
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
