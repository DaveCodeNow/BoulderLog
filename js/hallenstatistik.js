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

// ---------- Zielvorgaben-Fenster: je Ziel ein Regler, vier Reiter ----------
// ptDaten hält den Stand bis zum Speichern. ziel = null heißt „kein Ziel“, der Griff steht dann grau auf dem heutigen Wert.
// Ziehen stellt ganze Prozente ein (Wände: Zehntel); früher eingetragene halbe Werte bleiben, bis jemand sie anfasst.
export let targetsModalGym = null;
export let ptDaten = null;
export let ptTeil = 'level';
export let ptAktiv = '';   // zuletzt bewegte Zeile: dort stehen − und +
export let ptZug = null;
export const PT_TEILE = { level: 'Level', waende: 'Wände', stile: 'Stile', alter: 'Alter' };

export function ptLaden(gym) {
  const T = partnerTargets(gym), tolT = T.tolerances || {}, tol = partnerTolerances(gym), S = computePartnerStats(gym), levels = gymGradeLevels(gym), mapping = scales[gym]?.mapping || {};
  const tage = S.active.filter(r => isFinite(routeSetTs(r))).map(r => Math.max(0, Math.floor((Date.now() - routeSetTs(r)) / DAY_MS)));
  const prozent = v => pasPp(v), zehntel = v => pasFmt(v, 1);
  const spielraum = (feld, wert, grund, grenze, schritt, text, name = 'Spielraum') => ({ name, ziel: wert, eigen: pasNum(tolT[feld]) != null, feld, skala: { min: 0, grund, grenze, schritt, text } });
  return {
    level: { min: 0, grund: Math.min(100, Math.max(40, Math.ceil(30 / Math.max(levels.length, 1)) * 10)), grenze: 100, schritt: 1, modus: 'range', text: prozent, eigenName: true, n: S.boulderActive.length,
      info: 'Wie viel Prozent der Routen sollen in jedem Level hängen?', leer: 'Im Hallenprofil sind noch keine Level angelegt.', hinweis: ['zu wenige', 'zu viele'],
      zeilen: levels.map(l => ({ key: l, name: l, klein: typeof mapping[l] === 'string' && mapping[l] !== l ? mapping[l] : '', jetzt: shareOf(S.boulderActive, r => routeHatGrad(r, l)), ziel: pasNum(T.gradeDist?.[l]) })),
      tol: spielraum('pct', tol.pct, 15, 100, 1, v => `± ${pasPp(v)}`) },
    waende: { min: 1, grund: Math.max(levels.length, 2), grenze: Math.max(levels.length, 2), schritt: 0.1, modus: 'range', text: v => `Ø ${zehntel(v)}`, eigenName: true,
      info: `Wie schwer soll jede Wand im Schnitt sein? 1 ist das leichteste Level, ${levels.length} das schwerste.`, leer: levels.length ? 'Noch keine Sektoren angelegt.' : 'Im Hallenprofil sind noch keine Level angelegt.', hinweis: ['zu leicht', 'zu schwer'],
      zeilen: levels.length ? sectorNamesForGym(gym).map(s => ({ key: s, name: s, jetzt: pasSchnitt(gym, S.boulderActive.filter(r => routeSectorName(gym, r) === s)), ziel: pasNum(T.sectorGrade?.[s]) })) : [],
      tol: spielraum('grade', tol.grade, 2, 10, 0.1, v => `± ${zehntel(v)}`) },
    stile: { min: 0, grund: 100, grenze: 100, schritt: 1, modus: 'min', text: v => `min. ${pasPp(v)}`, jetztText: v => `${pasFmt(v)} %`, hinweis: ['zu wenige', ''],
      info: 'Wie viel Prozent der Routen sollen diesen Stil mindestens haben? Eine Route kann mehrere Stile haben.',
      zeilen: PARTNER_STAT_STYLES.map(s => ({ key: s, name: styleLabel(s), jetzt: shareOf(S.active, r => (r.styles || []).includes(s)), ziel: pasNum(T.styles?.[s]) })),
      tol: spielraum('stylePct', tol.stylePct, 15, 100, 1, v => `− ${pasPp(v)}`) },
    alter: { min: 1, grund: 120, grenze: 730, schritt: 1, modus: 'range', text: pasTage, hinweis: ['zu kurz', 'zu lang'], info: 'Wie lange sollen Routen hängen bleiben?', tage,
      zeilen: [{ key: 'cycleDays', name: 'Im Schnitt', jetzt: pasStandzeit(S), ziel: pasNum(T.age?.cycleDays) }, { key: 'maxDays', name: 'Höchstens', modus: 'max', jetzt: tage.length ? Math.max(...tage) : null, ziel: pasNum(T.age?.maxDays) }],
      tol: spielraum('days', tol.days, 30, 365, 1, v => `± ${pasTage(v)}`, 'Spielraum beim Schnitt') }
  };
}

export function openPartnerTargetsModal(gymId) {
  const key = partnerGymKeyById(gymId);
  if (!key || !scales[key]?.isOwner) return;
  targetsModalGym = key;
  ptTeil = 'level';
  document.getElementById('pt-gym-name').textContent = key;
  ptZuruecksetzen();
  openModal('partner-targets-modal');
}
export function ptZuruecksetzen() {
  if (!scales[targetsModalGym]) return;
  ptDaten = ptLaden(targetsModalGym);
  ptAktiv = '';
  document.getElementById('pt-msg').classList.add('hidden');
  ptZeichnen();
}
export function setPtTeil(teil) { ptTeil = teil; ptAktiv = ''; ptZeichnen(); document.getElementById('pt-rolle').scrollTop = 0; }
// Sitzungsende: nichts von der Halle stehen lassen
export function ptLeeren() { ptDaten = targetsModalGym = ptZug = null; ['pt-inhalt', 'pt-gym-name'].forEach(id => { document.getElementById(id).innerHTML = ''; }); }

// Zeile und ihre Skala; i = 't' ist der Spielraum
export const ptHole = i => { const c = ptDaten[ptTeil]; return i === 't' ? [c.tol.skala, c.tol] : [c, c.zeilen[i]]; };
export const ptStand = (c, r) => r.ziel ?? Math.max(c.min, r.jetzt ?? c.min);
// Ende der Skala: zuerst grund; steht ein Wert am Ende, wächst sie (nie während des Ziehens) und bleibt so bis zum Schließen
export function ptSkala() {
  const c = ptDaten[ptTeil], ende = (s, werte) => { const m = Math.max(...werte, 0); s.max = s.max || s.grund; if (m >= s.max) s.max = Math.min(Math.max(s.grenze, m), Math.max(s.max, Math.ceil(m * 0.15) * 10)); };
  ende(c, c.zeilen.map(r => r.ziel ?? 0));
  ende(c.tol.skala, [c.tol.ziel]);
}
export const ptPos = (c, v) => Math.max(0, Math.min(100, (v - c.min) / (c.max - c.min) * 100));

export function ptZeileHtml(r, i, eigenName) {
  const name = escapeHtmlText(r.name), skip = eigenName ? ' data-i18n-skip' : '';
  return `<div class="pt-zeile" data-i="${i}"><div class="pt-oben"><span class="ps-text"><b${skip}>${name}</b>${r.klein ? `<small data-i18n-skip>${escapeHtmlText(r.klein)}</small>` : ''}</span>
      <span class="pt-wert"><button type="button" data-on-click="ptSchritt('${i}', -1)" aria-label="Weniger">−</button><output></output><button type="button" data-on-click="ptSchritt('${i}', 1)" aria-label="Mehr">+</button></span></div>
    <div class="pt-bahn"><i class="band"></i><i class="jetzt"></i><i class="griff"></i><input type="range" aria-label="${name}"${skip} data-on-input="ptEingabe('${i}', this.value)"></div>
    ${i === 't' ? '' : `<div class="pt-unten"><span class="pt-heute"></span><b class="pt-urteil"></b><button type="button" class="ps-weg" data-on-click="ptEntfernen('${i}')" aria-label="Ziel entfernen" title="Ziel entfernen">✕</button></div>`}</div>`;
}
export function ptZeichnen() {
  const c = ptDaten[ptTeil], da = c.zeilen.length;
  document.getElementById('pt-inhalt').innerHTML = `<div class="soc-seg">${Object.entries(PT_TEILE).map(([k, t]) => `<button type="button" class="${k === ptTeil ? 'on' : ''}" aria-pressed="${k === ptTeil}" data-on-click="setPtTeil('${k}')">${t}</button>`).join('')}</div>
    ${da ? `<p class="ps-hinweis">${c.info}</p>
    ${ptTeil === 'level' ? '<div id="pt-summe"><div><span role="status"><span id="pt-zusammen"></span> <span id="pt-rest"></span></span><button type="button" id="pt-ausgleich" class="ps-link" data-on-click="ptAusgleichen()">Ausgleichen</button></div><div id="pt-stapel"></div></div>' : ''}
    <section class="kasten-flaeche pt-kasten">${c.zeilen.map((r, i) => ptZeileHtml(r, i, c.eigenName)).join('')}</section>
    <div class="ps-legende"><span><i class="pt-strich"></i><span>So ist es heute</span></span><span><i class="ziel"></i><span>Gilt als im Ziel</span></span></div>
    <section class="kasten-flaeche pt-kasten">${ptZeileHtml(c.tol, 't')}</section>
    <div class="pt-knoepfe"><button type="button" class="leiste-zweit" data-on-click="ptWieHeute()">Wie heute</button><button type="button" class="leiste-zweit" data-on-click="ptAlleEntfernen()">Alle entfernen</button></div>` : `<p class="ps-hinweis">${c.leer}</p>`}`;
  ptAuffrischen();
}
export function ptAuffrischen() {
  ptSkala();
  document.querySelectorAll('#pt-inhalt .pt-zeile').forEach(ptMale);
  if (ptTeil === 'level' && document.getElementById('pt-summe')) ptSummeZeigen();
}
// Text nur bei Änderung schreiben: die Übersetzung hat ihn sonst schon ersetzt und müsste bei jedem Bild neu ran
export function ptText(el, text) { if (el.dataset.de !== text) { el.dataset.de = text; el.textContent = text; } }

export function ptMale(el) {
  const i = el.dataset.i, [c, r] = ptHole(i), v = ptStand(c, r), q = s => el.querySelector(s), p = ptPos(c, v), ohne = r.ziel == null;
  el.classList.toggle('ohne', ohne);
  el.classList.toggle('aktiv', ptAktiv === i);
  const text = ohne ? 'Kein Ziel' : c.text(v), inp = q('input'), band = q('.band').style, jetzt = q('.jetzt');
  ptText(q('output'), text);
  Object.assign(inp, { min: c.min, max: c.max, step: c.schritt, value: v });
  inp.setAttribute('aria-valuetext', text);
  q('.griff').style.left = `${p}%`;
  if (i === 't') { jetzt.hidden = true; band.left = '-.8rem'; band.right = `${100 - p}%`; return; }
  const modus = r.modus || c.modus, tol = ptDaten[ptTeil].tol.ziel, lo = modus === 'max' ? c.min : v - tol, hi = modus === 'min' ? c.max : modus === 'max' ? v : v + tol;
  band.left = `${ptPos(c, lo)}%`; band.right = `${100 - ptPos(c, hi)}%`;
  jetzt.hidden = r.jetzt == null;
  jetzt.style.left = `${ptPos(c, r.jetzt ?? c.min)}%`;
  const [heute, urteil, daneben] = ptVergleich(c, r, modus, tol);
  ptText(q('.pt-heute'), heute); ptText(q('.pt-urteil'), urteil);
  q('.pt-urteil').classList.toggle('daneben', daneben);
}
// Zeile unter dem Regler: heutiger Stand und ob er zum Ziel passt (gleiche Prüfung wie in der Hallenstatistik)
export function ptVergleich(c, r, modus, tol) {
  const routen = n => n === 1 ? '1 Route' : `${n} Routen`;
  if (r.jetzt == null) return [r.key === 'cycleDays' ? 'Noch nichts abgeschraubt' : 'Noch keine Routen', '', false];
  if (r.key === 'maxDays') {
    const alt = r.ziel == null ? 0 : c.tage.filter(t => t > r.ziel).length;
    return [`Älteste: ${pasTage(r.jetzt)}`, r.ziel == null ? '' : alt ? `${alt} zu alt` : 'passt', alt > 0];
  }
  const check = targetCheck(r.jetzt, r.ziel, tol, modus), urteil = !check ? '' : check.ok ? 'passt' : c.hinweis[check.diff < 0 ? 0 : 1];
  const heute = ptTeil === 'level' ? check ? `${routen(Math.round(r.ziel * c.n / 100))}, heute ${Math.round(r.jetzt * c.n / 100)}` : `Heute ${routen(Math.round(r.jetzt * c.n / 100))}`
    : `${ptTeil === 'alter' ? 'Bisher' : 'Heute'} ${(c.jetztText || c.text)(r.jetzt)}`;
  return [heute, urteil, !!check && !check.ok];
}
export function ptSummeZeigen() {
  const mit = ptDaten.level.zeilen.filter(r => r.ziel), summe = mit.reduce((a, r) => a + r.ziel, 0), rest = 100 - summe, passt = Math.abs(rest) <= 0.5;
  ptText(document.getElementById('pt-zusammen'), `Zusammen ${pasPp(+summe.toFixed(1))}`);
  const el = document.getElementById('pt-rest'), zahl = pasPp(+Math.abs(rest).toFixed(1));
  ptText(el, !summe ? '' : passt ? 'passt' : rest > 0 ? `${zahl} frei` : `${zahl} zu viel`);
  el.classList.toggle('daneben', rest < -0.5);
  // Mit nur einzelnen Zielen darf ruhig etwas frei bleiben
  document.getElementById('pt-ausgleich').classList.toggle('hidden', passt || !summe || (rest > 0 && ptDaten.level.zeilen.some(r => r.ziel == null)));
  document.getElementById('pt-stapel').innerHTML = mit.map(r => `<i style="width:${r.ziel / Math.max(100, summe) * 100}%"></i>`).join('');
}

export function ptSetze(i, wert) {
  const [c, r] = ptHole(i), v = Number(wert);
  if (!r || !isFinite(v)) return;
  r.ziel = +(Math.round(Math.max(c.min, Math.min(c.grenze, v)) / c.schritt) * c.schritt).toFixed(1);
  if (i === 't') {
    r.eigen = true;
    if (ptTeil === 'level' && !ptDaten.stile.tol.eigen) ptDaten.stile.tol.ziel = r.ziel;   // Stile ohne eigene Angabe folgen den Leveln
  }
  ptAktiv = i;
  // Beim Ziehen bleibt die Skala stehen, sonst liefe sie unter dem Finger weg
  if (ptZug) { document.querySelectorAll(i === 't' ? '#pt-inhalt .pt-zeile' : `#pt-inhalt .pt-zeile[data-i="${i}"], #pt-inhalt .pt-zeile.aktiv`).forEach(ptMale); if (ptTeil === 'level') ptSummeZeigen(); }
  else ptAuffrischen();
}
export function ptSchritt(i, richtung) { const [c, r] = ptHole(i); const n = +(ptStand(c, r) / c.schritt).toFixed(4); ptSetze(i, (richtung > 0 ? Math.floor(n) + 1 : Math.ceil(n) - 1) * c.schritt); }
// Pfeiltasten: der Browser rundet einen alten Kommawert vorher, deshalb einzelne Schritte selbst rechnen
export function ptEingabe(i, wert) { const [c, r] = ptHole(i), d = Number(wert) - ptStand(c, r); if (d && Math.abs(d) <= c.schritt * 1.6) ptSchritt(i, Math.sign(d)); else ptSetze(i, wert); }
export function ptEntfernen(i) { ptHole(i)[1].ziel = null; ptAktiv = ''; ptAuffrischen(); }
export function ptAlleEntfernen() { ptDaten[ptTeil].zeilen.forEach(r => { r.ziel = null; }); ptAktiv = ''; ptAuffrischen(); }
// Anteile so auf ganze Prozente runden, dass sie zusammen genau 100 ergeben (größte Reste zuerst)
export function ptAuf100(anteile) {
  const summe = anteile.reduce((a, b) => a + b, 0);
  if (!summe) return anteile;
  const genau = anteile.map(a => a * 100 / summe), ganz = genau.map(Math.floor), rest = 100 - ganz.reduce((a, b) => a + b, 0);
  genau.map((g, i) => [g - ganz[i], i]).sort((a, b) => b[0] - a[0]).slice(0, rest).forEach(([, i]) => { ganz[i]++; });
  return ganz;
}
export function ptAusgleichen() {
  const mit = ptDaten.level.zeilen.filter(r => r.ziel), neu = ptAuf100(mit.map(r => r.ziel));
  mit.forEach((r, i) => { r.ziel = neu[i]; });
  ptAktiv = '';
  ptAuffrischen();
}
export function ptWieHeute() {
  const c = ptDaten[ptTeil], mit = c.zeilen.filter(r => r.jetzt != null);
  const neu = ptTeil === 'level' ? ptAuf100(mit.map(r => r.jetzt)) : mit.map(r => +(Math.round(Math.max(c.min, Math.min(c.grenze, r.jetzt)) / c.schritt) * c.schritt).toFixed(1));
  mit.forEach((r, i) => { r.ziel = ptTeil === 'stile' && !neu[i] ? null : neu[i]; });   // „mindestens 0 %“ wäre kein Ziel
  ptAktiv = '';
  ptAuffrischen();
}

// Ziehen: erst ab 6 px seitlich, damit Scrollen nichts verstellt; der Griff springt dabei nicht zum Finger. Antippen setzt direkt.
export function ptZugStart(e) {
  const bahn = e.target.closest?.('.pt-bahn');
  if (!bahn || e.button || ptZug) return;
  const i = bahn.closest('.pt-zeile').dataset.i, [c, r] = ptHole(i);
  ptZug = { id: e.pointerId, i, c, r, bahn: bahn.getBoundingClientRect(), x: e.clientX, y: e.clientY, von: ptStand(c, r), vorher: r.ziel, eigen: r.eigen, zieht: false };
  bahn.setPointerCapture(e.pointerId);
}
export function ptZugWeiter(e) {
  const z = ptZug;
  if (!z || e.pointerId !== z.id) return;
  if (!z.zieht) { if (Math.abs(e.clientX - z.x) < 6) return; z.zieht = true; z.x = e.clientX; return; }
  ptSetze(z.i, Math.min(z.c.max, z.von + (e.clientX - z.x) / z.bahn.width * (z.c.max - z.c.min)));
}
export function ptZugEnde(e) {
  const z = ptZug;
  if (!z || e.pointerId !== z.id) return;
  ptZug = null;
  if (z.zieht) ptAuffrischen();
  else if (Math.hypot(e.clientX - z.x, e.clientY - z.y) < 6) ptSetze(z.i, z.c.min + Math.max(0, Math.min(1, (e.clientX - z.bahn.left) / z.bahn.width)) * (z.c.max - z.c.min));
}
export function ptZugAbbruch() {
  if (!ptZug) return;
  Object.assign(ptZug.r, { ziel: ptZug.vorher }, 'eigen' in ptZug.r ? { eigen: ptZug.eigen } : {});
  ptZug = null;
  ptAuffrischen();
}

export async function savePartnerTargets(e) {
  e.preventDefault();
  const scale = scales[targetsModalGym], msg = document.getElementById('pt-msg');
  if (!ptDaten || !scale?.db_id || !scale.isOwner) return;
  const targets = {}, tolerances = {};
  Object.values(ptDaten).forEach(({ tol }) => { if (tol.eigen) tolerances[tol.feld] = tol.ziel; });
  if (Object.keys(tolerances).length) targets.tolerances = tolerances;
  [['gradeDist', 'level'], ['sectorGrade', 'waende'], ['styles', 'stile'], ['age', 'alter']].forEach(([feld, teil]) => {
    const werte = ptDaten[teil].zeilen.filter(r => r.ziel != null).map(r => [r.key, r.ziel]);
    if (werte.length) targets[feld] = Object.fromEntries(werte);
    else if (!ptDaten[teil].zeilen.length && scale.statTargets?.[feld]) targets[feld] = scale.statTargets[feld];   // nicht einstellbar: Gespeichertes behalten
  });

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
