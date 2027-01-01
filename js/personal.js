/* Boulderlytics – Ansichten für Hallenpersonal (Hallenadmin, Routesetter, Theke): Startseite, Monatsplan, Auftrag, Team, Zugangscode, Hallenverwaltung.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './hallenstatistik.js'; // Ladereihenfolge: dieses Modul läuft direkt nach hallenstatistik.js
import { symPfad } from './symbole.js';
import { PARTNER_MAX_COUNTER, PARTNER_MAX_SETTERS, PLAN_MONTHS_AHEAD, assignPartnerPlanMonthOffset,
  assignPartnerPlanSelectedDay, currentAuthUser, gradKurz, gymLevelLayouts, homeGym, mapRoutes, partnerAdminData,
  partnerOfficialChallenges, partnerOps, partnerPlanMonthOffset, partnerPlanSelectedDay, scales,
  uiLocale } from './kern.js';
import { partnerUiRole, startRouteEditMode } from './navigation.js';
import { getMapGymName, layoutHasShapes } from './karte-ansicht.js';
import { escapeHtmlText, jsAttrArg } from './routen.js';
import { closeModal, openModal } from './anmeldung.js';
import { ladePartnerCodes, partnerGymTileHtml, partnerHasProfileContent, partnerInviteLink, partnerStaffAccess,
  selectPartnerGym, setPartnerUiRole, showPartnerAdminResult } from './partnerhallen.js';
import { assignPartnerOpsHalle, ensurePartnerPlanSetterColors, getSectorStatus, partnerOpsGymName, partnerOpsGyms,
  partnerOpsIsAdmin, partnerPlanEntryBg, partnerPlanIsMine, partnerPlanSetterColor, partnerPlanSharing,
  partnerPlanShowOthers, partnerPlanVisibleEntries, planIsoDay, planMinOffset, planMontag, planMonthKeyOf,
  planMonthOffsetOf, planMonthStart, planParseDay, planTargetLabel, sectorNamesForGym } from './hallenplan.js';
import { leerePartnerQr, partnerCodeGilt, partnerCodeUntil, partnerQrAuffrischen,
  partnerQrSvg } from './einladungen.js';
import { DAY_MS, computePartnerStats, gymGradeLevels, ownPartnerGymNames, partnerStatDeviations, partnerTargetCount,
  partnerTargets, pasNum, ptLeeren, routeSectorName, routeSetTs } from './hallenstatistik.js';
import { gymPauseOpen } from './statistik-basis.js';
import { chIsRelative } from './challenges.js';
// ---------- Ende Importe ----------

// Neuer Aufbau 1.1.2027 (Entwurf: intern/docs/entwuerfe/personal-ansichten). Ein Gerüst für beide Rollen: Bühne „Heute“, Woche, Wände;
// dazwischen beim Hallenadmin „Zu tun“, Ziele, Team, beim Routesetter Vorgaben und nächste Termine. Daten und Speichern: hallenplan.js.
// Der Plan bleibt bewusst ohne Verknüpfung mit gesetzten Routen (kein „5 von 14 gesetzt“).

// ---------- Bausteine ----------
export const PS_PFEIL = '<span class="ps-pfeil" aria-hidden="true">›</span>';
export const PS_SPERRE = `<svg viewBox="0 0 24 24" aria-hidden="true">${symPfad('sperre')}</svg>`;
export const psDatum = (iso, opt = { weekday: 'short', day: 'numeric', month: 'long' }) => planParseDay(iso).toLocaleDateString(uiLocale(), opt);
export const psIcoHtml = (ico, farbe = '') => `<span class="ps-ico"${farbe ? ` style="--ico:${farbe};color:${farbe}"` : ''}>${ico}</span>`;
export function psAvatarHtml(s, gross = false) {
  return `<span class="ps-av${gross ? ' gross' : ''}" style="background:${partnerPlanSetterColor(s.id)}" title="${escapeHtmlText(s.name)}" data-i18n-skip>${escapeHtmlText((String(s.name || '?').trim()[0] || '?').toUpperCase())}</span>`;
}
export const psAvatareHtml = (e, gross) => (e.setters || []).length ? `<span class="ps-avs">${e.setters.map(s => psAvatarHtml(s, gross)).join('')}</span>` : '';
// Eine Zeile: Symbol/Bild links, Titel + Unterzeile, rechts Pfeil (oder etwas anderes). handler = data-on-click
export function psZeileHtml({ links, titel, sub = '', rechts = PS_PFEIL, handler = '', name = false, cls = '' }) {
  const innen = `${links}<span class="ps-text"><b${name ? ' data-i18n-skip' : ''}>${escapeHtmlText(titel)}</b>${sub ? `<small>${escapeHtmlText(sub)}</small>` : ''}</span>${rechts}`;
  return handler ? `<button type="button" class="zeile ${cls}" data-on-click="${handler}">${innen}</button>` : `<div class="zeile ${cls}">${innen}</div>`;
}
export const psDatumHtml = (iso, an = false) => `<span class="ps-dat${an ? ' an' : ''}" data-i18n-skip><small>${escapeHtmlText(psDatum(iso, { weekday: 'short' }).replace('.', ''))}</small><b>${planParseDay(iso).getDate()}</b></span>`;
// „14 Routen“: Gesamtzahl der Vorgaben, sonst die Summe der Level
export function psRoutenText(e) {
  const t = e.targets || {}, n = t.total || Object.values(t.grades || {}).reduce((a, b) => a + b, 0);
  return n ? `${n}\u00a0${n === 1 ? 'Route' : 'Routen'}` : '';
}
// Wer schraubt: aus Sicht der angemeldeten Person („Mit Jonas“, „Allein“) bzw. als Namensliste
export function psWerText(e) {
  const s = e.setters || [];
  if (!s.length) return 'Noch ohne Team';
  if (partnerOpsIsAdmin() || !partnerPlanIsMine(e)) return s.map(x => x.name).join(', ');
  const andere = s.filter(x => x.id !== currentAuthUser?.id).map(x => x.name);
  return andere.length ? `Mit ${andere.join(', ')}` : 'Allein';
}
export const psTerminSub = e => [psWerText(e), psRoutenText(e)].filter(Boolean).join(' · ');
// Nach dem Freigeben geändert? Nur für das Team wichtig
export const psGeaendert = e => { const p = partnerOps.months[planMonthKeyOf(e.day)]; return !partnerOpsIsAdmin() && !!p && new Date(e.updated_at) > new Date(p); };
export const psGeaendertHtml = e => psGeaendert(e) ? '<span class="ps-neu">geändert</span>' : '';
export const psHeute = () => planIsoDay(new Date());

// Vorgaben eines Auftrags: Level als Bälle mit Anzahl, Stile und Griffe als Chips, darunter die Wünsche
export function psVorgabenHtml(e) {
  const t = e.targets || {}, grades = Object.entries(t.grades || {});
  const levels = gymGradeLevels(partnerOpsGymName());
  grades.sort(([a], [b]) => levels.indexOf(a) - levels.indexOf(b));
  const frei = t.total ? t.total - grades.reduce((s, [, n]) => s + n, 0) : 0;
  const chips = ['styles', 'holds'].flatMap(g => Object.entries(t[g] || {}).map(([k, n]) => `<span class="ps-chip">${Number(n)}× ${escapeHtmlText(planTargetLabel(g, k))}</span>`));
  if (!t.total && !grades.length && !chips.length) return '';
  return (grades.length ? `<div class="ps-lvls">${grades.map(([k, n]) => `<span title="${escapeHtmlText(k)}">${psLevelHtml(k)}<small>${Number(n)}×</small></span>`).join('')}${frei > 0 ? `<span>${'<i class="ps-lvl frei">?</i>'}<small>${frei}× frei</small></span>` : ''}</div>`
    : t.total ? `<p class="ps-frei">${Number(t.total)} Routen, Level frei wählbar</p>` : '')
    + (chips.length ? `<div class="ps-chips">${chips.join('')}</div>` : '');
}
export function psLevelHtml(k) { const s = gradKurz(k); return `<i class="ps-lvl${s.length > 3 ? ' lang' : ''}" data-i18n-skip>${escapeHtmlText(s)}</i>`; }
export const psWuenscheHtml = e => (e.wishes || []).length ? `<ul class="ps-wuensche" data-i18n-skip>${e.wishes.map(w => `<li>${escapeHtmlText(w)}</li>`).join('')}</ul>` : '';

// ---------- Ansicht wechseln ----------
export const PS_ROLLEN = { user: ['👤', 'Nutzer*in', 'Die App wie für alle Gäste'], hall_admin: ['🏢', 'Hallenadmin', 'Plan, Team, Ziele und Halle'], routesetter: ['🔧', 'Routesetter', 'Deine Aufträge und Routen'], counter_staff: ['🔑', 'Theke', 'Zugangscode für Gäste'] };
// Nur Ansichten anbieten, die zur echten Rolle passen; Hallenadmins (und ?testui=1) sehen alle
export function psRollen() {
  const a = partnerStaffAccess();
  return Object.keys(PS_ROLLEN).filter(r => r === 'user' || a.admin || a.testUi || (r === 'routesetter' && a.setter) || (r === 'counter_staff' && a.counter));
}
export function openAnsichtWahl() {
  document.getElementById('ansicht-liste').innerHTML = psRollen().map(r => {
    const [ico, titel, sub] = PS_ROLLEN[r], an = r === partnerUiRole;
    return psZeileHtml({ links: psIcoHtml(ico), titel, sub, rechts: an ? '<span>✓</span>' : '', handler: `waehleAnsicht('${r}')` });
  }).join('');
  // Mehrere Partnerhallen: hier auswählen, für welche die Ansicht gilt
  const hallen = partnerOpsGyms(), box = document.getElementById('ansicht-hallen');
  box.classList.toggle('hidden', hallen.length < 2);
  box.innerHTML = hallen.length < 2 ? '' : `<div class="ps-kopf"><b>Halle</b></div>${hallen.map(n => psZeileHtml({ links: psIcoHtml('🏢'), titel: n, name: true, rechts: n === partnerOpsGymName() ? '<span>✓</span>' : '', handler: `waehlePersonalHalle(${jsAttrArg(String(scales[n].db_id))})` })).join('')}`;
  openModal('ansicht-modal');
}
export function waehlePersonalHalle(gymId) { closeModal('ansicht-modal'); assignPartnerOpsHalle(gymId); setPartnerUiRole(partnerUiRole); window.scrollTo({ top: 0 }); }
export function waehleAnsicht(rolle) { closeModal('ansicht-modal'); setPartnerUiRole(rolle); window.scrollTo({ top: 0 }); }

// ---------- Startseite ----------
export function renderPersonalHome() {
  const box = document.getElementById('personal-home');
  if (!box) return;
  const personal = partnerUiRole !== 'user', admin = partnerOpsIsAdmin(), theke = partnerUiRole === 'counter_staff';
  const gym = partnerOpsGymName() || Object.keys(scales).find(n => scales[n].isPartner && (scales[n].isOwner || scales[n].memberRole)) || '';
  const kopf = document.getElementById('personal-kopf');
  kopf.classList.toggle('hidden', !personal);
  if (personal) {
    document.getElementById('personal-logo').innerHTML = gym ? partnerGymTileHtml(gym) : '<div class="gc-tile">🏢</div>';
    document.getElementById('personal-halle').textContent = gym || window.t('Hallenbetrieb');
    document.getElementById('personal-rolle').textContent = PS_ROLLEN[partnerUiRole][1];
  }
  box.classList.toggle('hidden', !personal);
  if (!personal) { box.innerHTML = ''; return; }
  if (!currentAuthUser || !partnerOpsGymName()) { box.innerHTML = psLeerHtml(admin); return; }
  if (theke) { renderTheke(box, gym); return; }
  const fehler = partnerOps.error ? `<p class="ps-fehler" role="status">Der Hallenplan konnte nicht geladen werden. Prüfe deine Verbindung und öffne die App neu.</p>` : '';
  box.innerHTML = fehler + (admin ? psAdminHtml(gym) : psSetterHtml(gym)) + psWaendeHtml(gym);
}
export function psLeerHtml(admin) {
  const [titel, text] = admin ? ['Noch keine Partnerhalle', 'Lege deine Halle an, danach planst du hier Umbauten und Team.']
    : ['Noch kein Team', 'Öffne den Einladungslink aus der E-Mail deiner Halle.'];
  return `<section class="kasten-flaeche ps-buehne"><b class="ps-gross">${titel}</b><p>${text}</p>${admin ? `<button type="button" class="hb-start bg-emerald-600 text-white" data-on-click="switchSubView('settings')">Zur Hallenverwaltung</button>` : ''}</section>`;
}
// Bühne: der heutige Auftrag, sonst der nächste
export function psBuehneHtml(admin) {
  const heute = psHeute(), liste = partnerPlanVisibleEntries().filter(e => e.day >= heute && (admin || partnerPlanIsMine(e)));
  const e = liste[0];
  const knopf = (text, handler) => `<button type="button" class="hb-start bg-emerald-600 text-white" data-on-click="${handler}">${text}</button>`;
  if (partnerOps.error) return '';   // Meldung steht darüber, keine Aussage über einen unbekannten Plan
  if (partnerOps.loading) return '<section class="kasten-flaeche ps-buehne"><b class="ps-gross">Lädt …</b><p>&nbsp;</p></section>';
  const setzen = knopf('🗺️ <span>Routen setzen</span>', 'psRoutenSetzen()');
  if (!e) return `<section class="kasten-flaeche ps-buehne"><b class="ps-gross">${admin ? 'Nichts geplant' : 'Gerade kein Auftrag'}</b>
      <p>${admin ? 'Plane die nächste Wand für dein Team.' : 'Sobald die Halle dich einplant, steht er hier.'}</p>${admin ? knopf('📅 <span>Wand einplanen</span>', 'openPartnerPlanEntry(null)') : setzen}</section>`;
  const ist = e.day === heute, mehr = liste.filter(x => x.day === e.day).length - 1;
  return `<section class="kasten-flaeche ps-buehne">
      <p class="ps-ober">${ist ? `<span>${admin ? 'Heute wird geschraubt' : 'Dein Auftrag heute'}</span>` : `<span>${admin ? 'Als Nächstes' : 'Dein nächster Auftrag'}</span><span data-i18n-skip>${escapeHtmlText(psDatum(e.day))}</span>`}${psGeaendertHtml(e)}</p>
      <div class="ps-wand"><b class="ps-gross" data-i18n-skip>${escapeHtmlText(e.sector_name)}</b>${psAvatareHtml(e, true)}</div>
      <p>${escapeHtmlText(psTerminSub(e))}</p>
      ${admin ? knopf('📋 <span>Auftrag ansehen</span>', `openPartnerPlanEntry(${jsAttrArg(e.id)})`) : setzen}
      ${mehr > 0 ? `<button type="button" class="ps-mehr" data-on-click="openPartnerPlan('${e.day}')">${mehr === 1 ? 'Noch 1 Wand an diesem Tag' : `Noch ${mehr} Wände an diesem Tag`} ›</button>` : ''}
    </section>`;
}
export function psRoutenSetzen() {
  const gym = partnerOpsGymName();
  if (!gym) return;
  selectPartnerGym(gym);
  if (getMapGymName() === gym) startRouteEditMode();
}
// Diese Woche: je Tag ein Kreis in den Teamfarben; fremde Termine blass (Routesetter, nur wenn freigegeben)
export function psWocheHtml(admin) {
  if (partnerOps.error) return '';
  const mo = planMontag(), heute = psHeute(), andere = partnerPlanShowOthers();
  const sichtbar = partnerPlanVisibleEntries().filter(e => andere || partnerPlanIsMine(e));
  const woche = Array.from({ length: 7 }, (_, i) => planIsoDay(new Date(mo.getFullYear(), mo.getMonth(), mo.getDate() + i)));
  const tage = woche.map(iso => {
    const liste = sichtbar.filter(e => e.day === iso), setters = psTeamVon(liste);
    const fremd = !admin && liste.length && !liste.some(partnerPlanIsMine);
    const cls = !liste.length ? 'leer' : !setters.length ? 'ohne' : fremd ? 'fremd' : '';
    return `<button type="button" class="${iso === heute ? 'heute' : ''}" data-on-click="openPartnerPlan('${iso}')" aria-label="${escapeHtmlText([psDatum(iso), ...liste.map(e => e.sector_name)].join(', '))}">
        <small>${escapeHtmlText(psDatum(iso, { weekday: 'short' }).slice(0, 2))}</small><i class="${cls}" style="${setters.length ? partnerPlanEntryBg({ setters }) : ''}">${planParseDay(iso).getDate()}</i></button>`;
  }).join('');
  return `<section class="kasten-flaeche ps-kasten"><div class="ps-kopf"><b>Diese Woche</b><button type="button" class="ps-link" data-on-click="openPartnerPlan()">Monatsplan ›</button></div>
      <div class="ps-tage" data-i18n-skip>${tage}</div>${psLegendeHtml(sichtbar.filter(e => woche.includes(e.day)))}</section>`;
}
// Alle Setter einer Terminliste, jeder einmal
export function psTeamVon(liste) {
  const m = new Map();
  liste.forEach(e => (e.setters || []).forEach(s => { if (s.id && !m.has(s.id)) m.set(s.id, s); }));
  return [...m.values()];
}
export function psLegendeHtml(liste) {
  const ich = currentAuthUser?.id, team = psTeamVon(liste).sort((a, b) => (a.id === ich ? -1 : b.id === ich ? 1 : String(a.name).localeCompare(String(b.name), uiLocale())));
  const ohne = liste.some(e => !(e.setters || []).length);
  return team.length || ohne ? `<div class="ps-legende">${team.map(s => `<span><i style="background:${partnerPlanSetterColor(s.id)}"></i>${s.id === ich ? '<span>Du</span>' : `<span data-i18n-skip>${escapeHtmlText(s.name)}</span>`}</span>`).join('')}${ohne ? '<span><i class="ohne"></i><span>Ohne Team</span></span>' : ''}</div>` : '';
}

// „Zu tun“ (Hallenadmin): was noch fehlt, das Dringendste zuerst, höchstens vier
export function psZuTun(gym) {
  const out = [], id = jsAttrArg(String(scales[gym].db_id)), heute = psHeute(), d = partnerAdminData[String(scales[gym].db_id)];
  if (!gymLevelLayouts(gym).some(x => layoutHasShapes(x.layout))) out.push({ ico: '🗺️', titel: 'Hallenkarte', sub: 'Noch nicht gebaut', handler: `openPartnerGymMapBuilder(${id})` });
  if (d && !d.fehler && !partnerCodeGilt(d)) out.push({ ico: '🔑', titel: 'Zugangscode', sub: 'Kein gültiger Code', handler: 'openPartnerZugang()' });
  if (!partnerOps.loading && !partnerOps.error) {
    [0, 1].forEach(o => {
      const m = planIsoDay(planMonthStart(o));
      if (!partnerOps.months[m] && partnerOps.entries.some(e => planMonthKeyOf(e.day) === m && e.day >= heute)) out.push({ ico: '📅', titel: psDatum(m, { month: 'long' }), sub: 'Noch Entwurf', name: true, handler: `openPartnerPlan('${o ? m : heute}')` });
    });
    partnerOps.entries.filter(e => e.day >= heute && !(e.setters || []).length).slice(0, 2)
      .forEach(e => out.push({ ico: '👋', titel: e.sector_name, sub: 'Ohne Team', name: true, handler: `openPartnerPlanEntry(${jsAttrArg(e.id)})` }));
  }
  const max = pasNum(partnerTargets(gym).age?.maxDays);
  if (max != null) {
    const alt = {}, geplant = new Set(partnerOps.entries.filter(e => e.day >= heute).map(e => e.sector_name));   // schon eingeplant = erledigt
    computePartnerStats(gym).active.forEach(r => { if ((Date.now() - routeSetTs(r)) / DAY_MS > max + 1) { const s = routeSectorName(gym, r) || ''; alt[s] = (alt[s] || 0) + 1; } });
    Object.entries(alt).filter(([s]) => !geplant.has(s)).sort((a, b) => b[1] - a[1]).slice(0, 2).forEach(([s, n]) => out.push({ ico: '🕘', titel: s || 'Ohne Sektor', sub: n === 1 ? '1 alte Route' : `${n} alte Routen`, name: !!s, handler: `openPartnerPlanEntry(null, null, ${jsAttrArg(s)})` }));
  }
  return out.slice(0, 4);
}
export function psAdminHtml(gym) {
  const id = jsAttrArg(String(scales[gym].db_id)), tun = psZuTun(gym), { deviations, targetCount } = partnerStatDeviations(gym);
  const invites = partnerAdminData[String(scales[gym].db_id)]?.invites || [], team = invites.filter(i => i.accepted_at), offen = invites.length - team.length, theke = team.filter(i => i.role === 'counter_staff').length;
  return `${psBuehneHtml(true)}${psWocheHtml(true)}
    <div class="ps-kacheln">
      <section class="kasten-flaeche ps-tun"><div class="ps-kopf"><b>Zu tun</b></div>
        ${tun.map(t => psZeileHtml({ links: psIcoHtml(t.ico), titel: t.titel, sub: t.sub, name: t.name, rechts: '', handler: t.handler })).join('') || (partnerOps.loading || partnerOps.error ? `<p class="ps-nichts">${partnerOps.loading ? 'Lädt …' : 'Plan nicht geladen'}</p>` : psZeileHtml({ links: psIcoHtml('✅', 'var(--accent)'), titel: 'Alles erledigt', rechts: '' }))}</section>
      <button type="button" class="kasten-flaeche" data-on-click="${targetCount ? `openPartnerAdminStats(${id})` : `openPartnerTargetsModal(${id})`}"><span class="ps-kopf"><b>Ziele</b>${PS_PFEIL}</span>
        ${targetCount ? deviations.length ? `<span class="ps-zahl daneben">${deviations.length}</span><small>${deviations.length === 1 ? 'Wert daneben' : 'Werte daneben'}</small>` : `<span class="ps-zahl">✓</span><small>Alles im Ziel</small>` : '<span class="ps-zahl">–</span><small>Ziele festlegen</small>'}</button>
      <button type="button" class="kasten-flaeche" data-on-click="openPartnerTeam()"><span class="ps-kopf"><b>Team</b>${PS_PFEIL}</span>
        ${team.length ? `<span class="ps-avs">${team.slice(0, team.length > 4 ? 3 : 4).map(i => psAvatarHtml({ id: i.accepted_by, name: i.name || i.email }, true)).join('')}${team.length > 4 ? `<span class="ps-av gross mehr" data-i18n-skip>+${team.length - 3}</span>` : ''}</span>` : '<span class="ps-zahl">0</span>'}<small>${offen ? offen === 1 ? '1 Einladung offen' : `${offen} Einladungen offen` : theke ? `${team.length - theke} Routesetter · ${theke} Theke` : `${team.length} von ${PARTNER_MAX_SETTERS} Plätzen`}</small></button>
    </div>`;
}
export function psSetterHtml() {
  const heute = psHeute(), meine = partnerPlanVisibleEntries().filter(e => e.day >= heute && partnerPlanIsMine(e)), e = meine[0];
  const vorgaben = e ? psVorgabenHtml(e) : '', wuensche = e ? psWuenscheHtml(e) : '';
  return `${psBuehneHtml(false)}
    ${vorgaben || wuensche ? `<section class="kasten-flaeche ps-kasten">${vorgaben ? `<div class="ps-kopf"><b>Vorgaben</b></div>${vorgaben}` : ''}${vorgaben && wuensche ? '<div class="ps-linie"></div>' : ''}${wuensche ? `<div class="ps-kopf"><b>Wünsche der Halle</b></div>${wuensche}` : ''}</section>` : ''}
    ${psWocheHtml(false)}
    ${meine.length > 1 ? `<section class="kasten"><div class="ps-kopf"><b>Deine nächsten Termine</b></div>${meine.slice(1, 5).map(x => psTerminHtml(x)).join('')}</section>` : ''}`;
}
// Ein Termin als Zeile: der Hallenadmin bearbeitet ihn, das Team sieht die Einzelheiten
export function psTerminHtml(e, an = false) {
  return psZeileHtml({ links: psDatumHtml(e.day, an), titel: e.sector_name, sub: psTerminSub(e), name: true, cls: e.day < psHeute() ? 'vorbei' : '',
    rechts: `${psGeaendertHtml(e)}${psAvatareHtml(e)}${PS_PFEIL}`, handler: partnerOpsIsAdmin() ? `openPartnerPlanEntry(${jsAttrArg(e.id)})` : `openPartnerAuftrag(${jsAttrArg(e.id)})` });
}
// Wände mit Status, Umbau zuerst
export function psWandListe(gym) {
  const rang = { resetting: 0, new: 1, outdated: 2 }, st = scales[gym].sectorStatus || {};
  return Object.keys(st).map(n => ({ n, s: getSectorStatus(gym, n), t: st[n].updatedAt })).filter(x => x.s).sort((a, b) => rang[a.s] - rang[b.s] || a.n.localeCompare(b.n, uiLocale()));
}
export function psWandZeileHtml(x, handler) {
  return psZeileHtml({ links: x.s === 'resetting' ? psIcoHtml(PS_SPERRE) : x.s === 'new' ? psIcoHtml('✨', 'var(--accent)') : psIcoHtml('🕘'), titel: x.n, name: true,
    sub: x.s === 'resetting' ? 'Wird umgeschraubt' : x.s === 'outdated' ? 'Routen veraltet' : x.t ? `Neu seit ${new Date(x.t).toLocaleDateString(uiLocale(), { weekday: 'long' })}` : 'Neu', handler });
}
export function psWaendeHtml(gym) {
  const liste = psWandListe(gym), handler = `openSectorStatusModal(${jsAttrArg(gym)})`;
  return `<section class="kasten"><div class="ps-kopf"><b>Wände</b><button type="button" class="ps-link" data-on-click="${handler}">Status ändern ›</button></div>
      ${liste.slice(0, 5).map(x => psWandZeileHtml(x, handler)).join('') || psZeileHtml({ links: psIcoHtml('✅', 'var(--accent)'), titel: 'Alle Wände normal', sub: 'Kein Umbau, nichts veraltet', handler })}
      ${liste.length > 5 ? psZeileHtml({ links: psIcoHtml('⋯'), titel: `${liste.length - 5} weitere`, handler }) : ''}</section>`;
}

// ---------- Theke: Zugangscode groß, darunter, was Gäste heute fragen ----------
export const THEKE_NEU_MS = 5 * 60000;   // so oft wird der Code nachgeladen, solange die Ansicht offen ist
export let thekeQr = { code: '', svg: '' };
export let thekeLaedt = false;
export let thekeZeigt = false;   // steht gerade ein Code auf der Startseite?
export function renderTheke(box, gym) {
  const id = String(scales[gym].db_id), d = partnerAdminData[id] || {}, gilt = partnerCodeGilt(d), arg = jsAttrArg(id);
  const laedt = !gilt && !d.geladen, admin = scales[gym].isOwner;
  const kopf = gilt ? `<div id="theke-qr" class="ps-qr">${thekeQr.code === d.code ? thekeQr.svg : ''}</div><b data-i18n-skip>${escapeHtmlText(d.code)}</b><p>${psGueltigText(d)}</p>
      <button type="button" class="leiste-haupt bg-emerald-600" data-on-click="openPartnerQrModal(${arg})">🔍 <span>Groß anzeigen</span></button>
      <div><button type="button" class="ps-neben" data-on-click="openPartnerQrModal(${arg}, true)">Drucken</button><button type="button" class="ps-neben" data-on-click="copyPartnerText(${jsAttrArg(d.code)}, 'Zugangscode')">Code kopieren</button></div>`
    : `<strong class="ps-gross">${laedt ? 'Lädt …' : d.fehler ? 'Code nicht geladen' : 'Kein gültiger Code'}</strong><p>${laedt ? '&nbsp;' : d.fehler ? 'Prüfe deine Verbindung und versuche es noch einmal.' : admin ? 'Erzeuge einen neuen, damit Gäste die Halle freischalten können.' : 'Bitte den Hallenadmin, einen neuen zu erzeugen.'}</p>
      ${laedt ? '' : admin && !d.fehler ? `<button type="button" class="leiste-haupt bg-emerald-600" data-on-click="regeneratePartnerCode(${arg})">Code erzeugen</button>` : '<button type="button" class="leiste-haupt bg-emerald-600" data-on-click="thekeNeuLaden()">Neu laden</button>'}`;
  const meldung = document.getElementById('theke-result');   // „Zugangscode kopiert.“ übersteht ein Neuzeichnen
  const text = gilt && thekeQr.code === d.code && meldung && !meldung.classList.contains('hidden') ? meldung.textContent : '';
  box.innerHTML = `<section class="kasten-flaeche ps-kasten ps-code ps-theke"><p class="ps-ober">Zugangscode für Gäste</p>${kopf}<p id="theke-result" class="ps-status-text${text ? '' : ' hidden'}" role="status">${escapeHtmlText(text)}</p></section>${psHeuteHtml(gym)}`;
  thekeZeigt = gilt;
  if (gilt && thekeQr.code !== d.code) zeichneThekeQr(d.code);
  partnerQrAuffrischen();
  thekeAuffrischen();
}
export async function zeichneThekeQr(code) {
  let svg = '';
  try { svg = await partnerQrSvg(code); } catch (e) { /* ohne QR-Code: der Code steht als Text darunter */ }
  const el = document.getElementById('theke-qr'), d = partnerAdminData[String(scales[partnerOpsGymName()]?.db_id)];
  if (!el || d?.code !== code) return;
  if (!svg) { el.remove(); return; }
  thekeQr = { code, svg };
  el.innerHTML = svg;
}
// Das Gerät an der Theke bleibt oft tagelang offen: Erzeugt der Hallenadmin einen neuen Code, erscheint er hier von selbst
export async function thekeAuffrischen(sofort = false) {
  const gym = partnerOpsGymName();
  if (partnerUiRole !== 'counter_staff' || !currentAuthUser || !gym || document.hidden || thekeLaedt) return;
  const id = String(scales[gym].db_id), d = partnerAdminData[id];
  if (d && thekeZeigt && !partnerCodeGilt(d)) { sofort = true; renderPersonalHome(); }   // gerade abgelaufen: sofort weg, dann nach einem neuen fragen
  if (!d || (!sofort && Date.now() - d.geladen < THEKE_NEU_MS)) return;
  thekeLaedt = true;
  try { await ladePartnerCodes([id]); } finally { thekeLaedt = false; }
  if (partnerUiRole === 'counter_staff') renderPersonalHome();
}
export function thekeNeuLaden() { thekeAuffrischen(true); }
document.addEventListener('visibilitychange', () => { thekeAuffrischen(); });
setInterval(() => { thekeAuffrischen(); }, 60000);

// „Heute in der Halle“: gesperrte und neue Wände, neue Routen, laufende Challenges
export function psHeuteHtml(gym) {
  const karte = `selectPartnerGym(${jsAttrArg(gym)})`, jetzt = Date.now();
  const zeilen = psWandListe(gym).filter(x => x.s !== 'outdated').map(x => psWandZeileHtml(x, karte));
  const neu = computePartnerStats(gym).active.filter(r => { const alt = (jetzt - routeSetTs(r)) / DAY_MS; return alt >= 0 && alt < 8; }).length;
  if (neu) zeilen.push(psZeileHtml({ links: psIcoHtml('🗺️'), titel: neu === 1 ? '1 neue Route' : `${neu} neue Routen`, sub: 'In den letzten 7 Tagen', handler: karte }));
  (partnerOfficialChallenges[String(scales[gym].db_id)] || []).filter(c => chIsRelative(c) || (Date.parse(c.start_date) <= jetzt && Date.parse(c.end_date) > jetzt)).slice(0, 3).forEach(c => {
    const tage = chIsRelative(c) ? 0 : Math.ceil((Date.parse(c.end_date) - jetzt) / DAY_MS);
    zeilen.push(psZeileHtml({ links: psIcoHtml('🏅', 'var(--chal)'), titel: c.title, name: true, sub: `Challenge${tage ? tage === 1 ? ' · noch 1 Tag' : ` · noch ${tage} Tage` : ''}`, handler: `openPartnerGymChallenges(${jsAttrArg(String(scales[gym].db_id))})` }));
  });
  return `<section class="kasten"><div class="ps-kopf"><b>Heute in der Halle</b></div>${zeilen.join('') || psZeileHtml({ links: psIcoHtml('✅', 'var(--accent)'), titel: 'Alles wie gewohnt', sub: 'Kein Umbau, keine neuen Routen', handler: karte })}</section>`;
}

// ---------- Monatsplan (Fenster) ----------
export function openPartnerPlan(iso = null) {
  assignPartnerPlanMonthOffset(iso ? planMonthOffsetOf(iso) : 0);
  assignPartnerPlanSelectedDay(iso || psHeute());
  renderPartnerPlan();
  openModal('partner-monat-modal');
  document.getElementById('pm-rolle').scrollTop = 0;
}
export function setPartnerPlanMonth(offset) {
  assignPartnerPlanMonthOffset(offset);
  assignPartnerPlanSelectedDay(null);
  renderPartnerPlan();
}
// Antippen im Kalender wählt den Tag; seine Termine stehen darunter ganz oben
export function selectPartnerPlanDay(iso) { assignPartnerPlanSelectedDay(iso); renderPartnerPlan(); }

export function renderPartnerPlan() {
  const box = document.getElementById('pm-inhalt');
  if (!box) return;
  const admin = partnerOpsIsAdmin(), min = planMinOffset(), heute = psHeute();
  assignPartnerPlanMonthOffset(Math.max(min, Math.min(PLAN_MONTHS_AHEAD, partnerPlanMonthOffset)));
  const off = partnerPlanMonthOffset, month = planMonthStart(off), monthKey = planIsoDay(month), published = partnerOps.months[monthKey];
  if (!partnerPlanSelectedDay || planMonthKeyOf(partnerPlanSelectedDay) !== monthKey) assignPartnerPlanSelectedDay(off === 0 ? heute : null);
  const wahl = partnerPlanSelectedDay;
  document.getElementById('pm-monat').textContent = month.toLocaleDateString(uiLocale(), month.getFullYear() === new Date().getFullYear() ? { month: 'long' } : { month: 'short', year: 'numeric' });
  [['pm-vor', -1, off <= min], ['pm-nach', 1, off >= PLAN_MONTHS_AHEAD]].forEach(([id, d, aus]) => {
    const b = document.getElementById(id);
    b.disabled = aus;
    b.setAttribute('data-on-click', `setPartnerPlanMonth(${off + d})`);
  });
  const fuss = document.getElementById('pm-fuss');
  fuss.classList.toggle('hidden', !admin || partnerOps.loading || !!partnerOps.error);
  if (admin) fuss.innerHTML = `${published
      ? '<button type="button" class="ps-freigabe" data-on-click="setPartnerPlanPublished(false)"><span class="an">✅</span><span><b>Freigegeben</b><small>Team sieht alles</small></span></button>'
      : '<button type="button" class="leiste-zweit" data-on-click="setPartnerPlanPublished(true)">Freigeben</button>'}
      <button type="button" class="leiste-haupt bg-emerald-600" data-on-click="openPartnerPlanEntry(null, ${wahl ? `'${wahl}'` : 'null'})">+ Wand einplanen</button>`;
  if (partnerOps.loading || partnerOps.error) { box.innerHTML = `<p class="ps-hinweis">${partnerOps.loading ? 'Lädt …' : 'Der Hallenplan konnte nicht geladen werden. Prüfe deine Verbindung und öffne die App neu.'}</p>`; return; }
  if (admin) ensurePartnerPlanSetterColors();

  const andere = partnerPlanShowOthers();
  const imMonat = partnerPlanVisibleEntries().filter(e => planMonthKeyOf(e.day) === monthKey && (andere || partnerPlanIsMine(e)))
    .sort((a, b) => a.day.localeCompare(b.day) || String(a.sector_name).localeCompare(String(b.sector_name), uiLocale()));
  const tage = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate(), leer = (month.getDay() + 6) % 7;
  const kopf = Array.from({ length: 7 }, (_, i) => `<small>${escapeHtmlText(new Date(2024, 0, 1 + i).toLocaleDateString(uiLocale(), { weekday: 'short' }).slice(0, 2))}</small>`).join('');
  const zellen = Array.from({ length: tage }, (_, i) => {
    const iso = planIsoDay(new Date(month.getFullYear(), month.getMonth(), i + 1)), liste = imMonat.filter(e => e.day === iso);
    const balken = liste.slice(0, 3).map(e => `<i class="${(e.setters || []).length ? '' : 'ohne'}${!admin && !partnerPlanIsMine(e) ? ' fremd' : ''}" style="${partnerPlanEntryBg(e)}"></i>`).join('');
    return `<button type="button" class="${iso === heute ? 'heute' : ''} ${iso < heute ? 'alt' : ''} ${iso === wahl ? 'wahl' : ''}" aria-pressed="${iso === wahl}" aria-label="${escapeHtmlText([psDatum(iso), ...liste.map(e => e.sector_name)].join(', '))}" data-on-click="selectPartnerPlanDay('${iso}')"><b>${i + 1}</b><span>${balken}</span></button>`;
  }).join('');
  // Liste: der gewählte Tag oben, darunter was noch kommt. Routesetter sehen fremde Termine nur am gewählten Tag
  const amTag = wahl ? imMonat.filter(e => e.day === wahl) : [];
  const kommend = imMonat.filter(e => e.day !== wahl && (e.day >= heute || off < 0) && (admin || partnerPlanIsMine(e)));
  const nichtFrei = !admin && !published;
  box.innerHTML = `<section class="kasten-flaeche ps-kal"><div data-i18n-skip>${kopf}${leer ? `<span style="grid-column:span ${leer}"></span>` : ''}${zellen}</div>${psLegendeHtml(imMonat)}</section>
    ${nichtFrei ? '<p class="ps-hinweis">Dieser Monat ist noch nicht freigegeben.</p>' : `
    ${wahl ? `<section class="kasten"><div class="ps-kopf"><b data-i18n-skip>${escapeHtmlText(psDatum(wahl, { weekday: 'long', day: 'numeric', month: 'long' }))}</b></div>${amTag.map(e => psTerminHtml(e, true)).join('') || `<p class="ps-nichts">${wahl === heute ? 'Heute ist nichts geplant.' : 'Nichts geplant.'}</p>`}</section>` : ''}
    ${kommend.length ? `<section class="kasten"><div class="ps-kopf"><b>${admin ? 'Weitere Termine' : 'Deine Termine'}</b><small>${kommend.length}</small></div>${kommend.map(e => psTerminHtml(e)).join('')}</section>` : ''}`}
    ${psTeilenHtml(admin)}`;
}
// Dürfen sich Setter gegenseitig sehen? Hallenadmin: für alle, Routesetter: nur für die eigene Anzeige
export function psTeilenHtml(admin) {
  const frei = partnerPlanSharing(), aus = admin ? !!partnerOps.planSettingsMissing : !frei;
  const [titel, sub] = admin ? ['Team sieht alle Termine', frei ? 'Sonst nur die eigenen' : 'Gerade nur die eigenen'] : ['Termine der anderen zeigen', frei ? '' : 'Von der Halle ausgeschaltet'];
  return `<section class="kasten schmal"><label class="zeile ${aus ? 'vorbei' : ''}"><span class="ps-text"><b>${titel}</b>${sub ? `<small>${sub}</small>` : ''}</span>
      <input type="checkbox" class="sr-only" ${(admin ? frei : partnerPlanShowOthers()) ? 'checked' : ''} ${aus ? 'disabled' : ''} data-on-change="${admin ? 'togglePartnerPlanSharing' : 'togglePartnerPlanShowOthers'}(this.checked)"><span class="qk-schalter"></span></label></section>`;
}

// ---------- Auftrag ansehen (Routesetter) ----------
export function openPartnerAuftrag(id) {
  const e = partnerPlanVisibleEntries().find(x => String(x.id) === String(id));
  if (!e) return;
  const v = psVorgabenHtml(e), w = psWuenscheHtml(e);
  document.getElementById('pa-titel').textContent = e.sector_name;
  document.getElementById('pa-datum').textContent = psDatum(e.day, { weekday: 'long', day: 'numeric', month: 'long' });
  document.getElementById('pa-inhalt').innerHTML = `
    <section class="kasten-flaeche ps-kasten"><div class="ps-wand"><span class="ps-text"><b>${escapeHtmlText(psWerText(e))}</b><small>${escapeHtmlText(psRoutenText(e))}</small></span>${psGeaendertHtml(e)}${psAvatareHtml(e, true)}</div></section>
    <section class="kasten-flaeche ps-kasten"><div class="ps-kopf"><b>Vorgaben</b></div>${v || '<p class="ps-frei">Keine – Level und Stil frei wählbar.</p>'}</section>
    ${w ? `<section class="kasten-flaeche ps-kasten"><div class="ps-kopf"><b>Wünsche der Halle</b></div>${w}</section>` : ''}`;
  openModal('partner-auftrag-modal');
}

// ---------- Team (Hallenadmin) ----------
export const PS_TEAM_SUB = { routesetter: 'Setzt Routen', counter_staff: 'Zeigt den Zugangscode' };
export let psTeamGym = null;   // db_id der Halle, deren Team offen ist
export function openPartnerTeam(gymId = null) {
  psTeamGym = String(gymId || scales[partnerOpsGymName()]?.db_id || '');
  showPartnerAdminResult('');
  renderPartnerTeam();
  openModal('partner-team-modal');
}
export function renderPartnerTeam() {
  const box = document.getElementById('partner-team-liste');
  if (!box) return;
  const gym = ownPartnerGymNames().find(n => String(scales[n].db_id) === psTeamGym);
  if (!gym) { box.innerHTML = ''; return; }
  const id = jsAttrArg(String(scales[gym].db_id)), invites = partnerAdminData[String(scales[gym].db_id)]?.invites || [];
  const setter = invites.filter(i => i.role !== 'counter_staff'), theke = invites.filter(i => i.role === 'counter_staff');
  const voll = { routesetter: setter.length >= PARTNER_MAX_SETTERS, counter_staff: theke.length >= PARTNER_MAX_COUNTER };
  const gruppe = (rolle, liste, max, leer) => `<section class="kasten"><div class="ps-kopf"><b>${PS_ROLLEN[rolle][1]}</b><small>${liste.length} von ${max} Plätzen</small></div>${liste.map(inv => `<div class="zeile">${inv.accepted_at ? psAvatarHtml({ id: inv.accepted_by, name: inv.name || inv.email }, true) : psIcoHtml('📧')}
        <span class="ps-text"><b data-i18n-skip>${escapeHtmlText(inv.accepted_at ? inv.name || inv.email : inv.email)}</b><small>${inv.accepted_at ? PS_TEAM_SUB[rolle] : 'Einladung offen'}</small></span>
        ${inv.accepted_at ? '' : `<button type="button" class="gs-schalter ps-kurz" aria-label="Link kopieren" data-on-click="copyPartnerText(${jsAttrArg(partnerInviteLink(inv.token))}, 'Einladungslink')">🔗 <span>Link</span></button>`}
        <button type="button" class="ps-weg" title="Entfernen" aria-label="Aus dem Team entfernen" data-on-click="removePartnerSetter(${jsAttrArg(inv.id)}, ${id})">🗑</button></div>`).join('') || `<p class="ps-nichts">${leer}</p>`}</section>`;
  const vorher = box.querySelector('input[name="rolle"]:checked')?.value, rolle = vorher && !voll[vorher] ? vorher : voll.routesetter ? 'counter_staff' : 'routesetter';
  const wahl = r => `<label class="ps-chip"><input type="radio" name="rolle" value="${r}" class="sr-only"${r === rolle ? ' checked' : ''}${voll[r] ? ' disabled' : ''}>${PS_ROLLEN[r][0]} <span>${PS_ROLLEN[r][1]}</span></label>`;
  box.innerHTML = `${gruppe('routesetter', setter, PARTNER_MAX_SETTERS, 'Setzen Routen und sehen den Plan.')}${gruppe('counter_staff', theke, PARTNER_MAX_COUNTER, 'Zeigen Gästen den Zugangscode.')}
    ${voll.routesetter && voll.counter_staff ? '<p class="ps-hinweis">Alle Plätze sind vergeben.</p>' : `<form class="kasten-flaeche ps-kasten" data-on-submit="invitePartnerSetter(event, ${id})">
        <div class="ps-kopf"><b>Einladen als</b></div>
        <div class="ps-chips ps-rollenwahl">${wahl('routesetter')}${wahl('counter_staff')}</div>
        <input type="email" name="email" required placeholder="name@beispiel.de" autocomplete="off" aria-label="E-Mail-Adresse" class="hp-feld w-full">
        <button type="submit" class="leiste-haupt bg-emerald-600 mt-4">Einladung senden</button></form>`}`;
}

// ---------- Zugangscode (Hallenadmin; Gültigkeit auch für die Theke) ----------
export let psZugangGym = null;
export function openPartnerZugang(gymId = null) {
  psZugangGym = gymId || String(scales[partnerOpsGymName()]?.db_id || '');
  if (!psZugangGym) return;
  showPartnerAdminResult('');
  renderPartnerZugang();
  openModal('partner-zugang-modal');
}
export function psGueltigText(d) {
  if (!partnerCodeGilt(d)) return d?.fehler ? 'Code nicht geladen' : 'Kein gültiger Code';
  if (partnerCodeUntil(d.validUntil) === 'forever') return partnerUiRole === 'counter_staff' ? 'Gilt, bis die Halle einen neuen erzeugt' : 'Gilt, bis du einen neuen erzeugst';
  return `Gültig bis ${new Date(d.validUntil).toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}`;
}
export function renderPartnerZugang() {
  const box = document.getElementById('partner-zugang-inhalt'), d = partnerAdminData[psZugangGym] || {};
  if (!box || !psZugangGym) return;
  const id = jsAttrArg(psZugangGym), gilt = partnerCodeGilt(d);
  box.innerHTML = `<section class="kasten-flaeche ps-kasten ps-code"><b data-i18n-skip>${escapeHtmlText(gilt ? d.code : '–')}</b><p>${psGueltigText(d)}</p>
      ${gilt ? `<button type="button" class="leiste-haupt bg-emerald-600" data-on-click="openPartnerQrModal(${id})">QR-Code zeigen</button>
        <div><button type="button" class="ps-neben" data-on-click="copyPartnerText(${jsAttrArg(d.code)}, 'Zugangscode')">Kopieren</button><button type="button" class="ps-neben" data-on-click="regeneratePartnerCode(${id})">Neuer Code</button></div>`
      : `<button type="button" class="leiste-haupt bg-emerald-600" data-on-click="regeneratePartnerCode(${id})">Code erzeugen</button>`}</section>`;
}

// ---------- Einstellungen › Halle (Hallenadmin): je Thema eine Zeile, der Inhalt öffnet sich im eigenen Fenster ----------
export function partnerVerwaltungHtml(gym) {
  const s = scales[gym], id = jsAttrArg(String(s.db_id)), g = jsAttrArg(gym), d = partnerAdminData[String(s.db_id)] || {}, invites = d.invites || [];
  const routen = mapRoutes.filter(r => r.gymName === gym).length, waende = sectorNamesForGym(gym).length, level = Object.keys(s.mapping || {}).length;
  const ziele = partnerTargetCount(gym), ch = (partnerOfficialChallenges[String(s.db_id)] || []).length, gebaut = gymLevelLayouts(gym).some(x => layoutHasShapes(x.layout));
  const isHome = homeGym === gym, pause = gymPauseOpen(gym);
  const z = (ico, titel, sub, handler, farbe) => psZeileHtml({ links: psIcoHtml(ico, farbe), titel, sub, handler });
  return `<div class="ps-verwaltung">
    <section class="kasten-flaeche ps-buehne ps-halle">${partnerGymTileHtml(gym)}<span class="ps-text"><b data-i18n-skip>${escapeHtmlText(gym)}</b><small>${routen === 1 ? '1 Route' : `${routen} Routen`}${pause ? ' · Statistik pausiert' : ''}</small></span>
      <details class="punkt-menue"><summary title="Mehr" aria-label="Mehr">⋯</summary><div>
        <button type="button" data-on-click="selectPartnerGym(${g})">Karte ansehen</button>
        <button type="button" data-on-click="toggleHomeGym(${g})">${isHome ? 'Nicht mehr Stammhalle' : 'Als Stammhalle'}</button>
        <button type="button" data-on-click="toggleGymPause(${g})">${pause ? 'Pause beenden' : 'Statistik pausieren'}</button>
        <button type="button" class="text-red-400" data-on-click="deleteCustomScale(${g})">Halle löschen</button></div></details></section>
    <section class="kasten"><div class="ps-kopf"><b>Für deine Gäste</b></div>
      ${z('🔑', 'Zugangscode', partnerCodeGilt(d) ? `${d.code} · ${psGueltigText(d)}` : psGueltigText(d), `openPartnerZugang(${id})`)}
      ${z('🖼', 'Hallenprofil', partnerHasProfileContent(s.db_id) ? 'Logo, Bilder und News' : 'Noch ohne Logo und Bilder', `openPartnerProfileModal(${id})`)}
      ${z('🏅', 'Challenges', ch ? ch === 1 ? '1 läuft oder ist geplant' : `${ch} laufen oder sind geplant` : 'Noch keine', `openPartnerGymChallenges(${id})`, 'var(--chal)')}</section>
    <section class="kasten"><div class="ps-kopf"><b>Betrieb</b></div>
      ${z('🗺️', gebaut ? 'Hallenkarte bearbeiten' : 'Hallenkarte bauen', waende === 1 ? '1 Wand' : `${waende} Wände`, `openPartnerGymMapBuilder(${id})`)}
      ${z('🎯', 'Zielvorgaben', ziele ? ziele === 1 ? '1 Ziel festgelegt' : `${ziele} Ziele festgelegt` : 'Noch keine Ziele', `openPartnerTargetsModal(${id})`)}
      ${z('🎛️', 'Level, Farben und Wände', level === 1 ? '1 Level' : `${level} Level`, `openCustomScaleModal(${g})`)}</section>
    <section class="kasten"><div class="ps-kopf"><b>Team</b><button type="button" class="ps-link" data-on-click="openPartnerTeam(${id})">Verwalten ›</button></div>
      ${invites.map(i => psZeileHtml({ links: i.accepted_at ? psAvatarHtml({ id: i.accepted_by, name: i.name || i.email }, true) : psIcoHtml('📧'), titel: i.accepted_at ? i.name || i.email : i.email, name: true, sub: `${PS_ROLLEN[i.role === 'counter_staff' ? i.role : 'routesetter'][1]}${i.accepted_at ? '' : ' · Einladung offen'}`, handler: `openPartnerTeam(${id})` })).join('') || psZeileHtml({ links: psIcoHtml('👋'), titel: 'Team einladen', sub: 'Routesetter und Theke', handler: `openPartnerTeam(${id})` })}</section>
  </div>`;
}
// Abmelden oder Sitzungsende: kein Fenster mit Team, Code oder Plan des vorigen Kontos stehen lassen
export function personalLeeren() {
  ['ansicht-modal', 'partner-monat-modal', 'partner-auftrag-modal', 'partner-team-modal', 'partner-zugang-modal', 'partner-plan-modal', 'partner-targets-modal', 'partner-qr-modal', 'partner-code-modal'].forEach(id => { if (!document.getElementById(id).classList.contains('hidden')) closeModal(id); });
  ['ansicht-hallen', 'pm-inhalt', 'pm-fuss', 'pa-inhalt', 'partner-team-liste', 'partner-zugang-inhalt', 'personal-home', 'partner-plan-setter-options', 'partner-plan-wish-suggestions'].forEach(id => { document.getElementById(id).innerHTML = ''; });
  document.getElementById('partner-plan-wishes-input').value = '';
  psTeamGym = psZugangGym = null;
  ptLeeren();
  thekeQr = { code: '', svg: '' };
  thekeZeigt = false;
  leerePartnerQr();
  showPartnerAdminResult('');
}

// Routesetter und Theke: die Halle pflegt der Hallenadmin
export function renderPersonalHalle() {
  const box = document.getElementById('partner-settings-readonly');
  if (!box || box.classList.contains('hidden')) return;
  const gyms = Object.keys(scales).filter(n => scales[n].isPartner && !scales[n].isOwner && scales[n].memberRole && scales[n].memberRole !== 'guest');
  box.innerHTML = gyms.map(n => `<section class="kasten-flaeche ps-buehne ps-halle">${partnerGymTileHtml(n)}<span class="ps-text"><b data-i18n-skip>${escapeHtmlText(n)}</b><small>${scales[n].memberRole === 'routesetter' ? 'Du bist Routesetter' : 'Du bist an der Theke'}</small></span></section>`).join('')
    + '<p class="ps-hinweis">Hallenprofil und Hallenkarte pflegt der Hallenadmin.</p>';
}
