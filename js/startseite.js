/* Boulderlytics – Home, Erste Schritte, Willkommen, Tutorials, Nächste Schritte.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './community.js'; // Ladereihenfolge: dieses Modul läuft direkt nach community.js
import { supabaseClient } from './supabase-start.js';
import { symPfad } from './symbole.js';
import { CH, CONSTRUCTION_ICON_SVG, GOAL_NL_STEPS, GOAL_TYPES, activeLevelPlan, archivedRoutes,
  assignCurrentUploadedPlan, assignExpOpen, assignGoalsOpenId, assignMapOnbOpen, assignOnbCongratsCrew,
  assignOnbCongratsPending, assignOnbCrewOpen, assignPendingMapGym, assignPrivacySettings, builderActive,
  builderDraft, builderLayout, builderOriginal, builderPanelOpen, builderShowPlan, builderTool, currentAuthUser,
  currentUploadedPlan, expOpen, freshAuthUser, getDaysUntilReset, goalIsTop, goalNlNeed, goalNotStarted, goalNum,
  goals, gradMitLevel, gymLevels, haengeRang, haengtSchon, holdColorBg, holdColorIsLight, homeGym, isoLocalDate,
  loadStorage, mapEditMode, mapHeatView, mapLayouts, mapOnbOpen, mapRoutes, mapSessionView, myAvatarUrl,
  onbCongratsCrew, onbCrewOpen, onboardingState, privacySettings, projects, replaceOnboardingState, routeDisplayName,
  routeExtras, routeIsClimb, saveRouteExtras, saveStorage, scales, sessions, todayLocalIso, uiLocale, weekStartOf,
  zyklusVorbei } from './kern.js';
import { MAP_HELP_OFF_KEY, currentTab, initMapGymDropdown, onMapGymChange, openMapChallenge, openMapFiltered,
  openMapNeue, partnerUiRole, populateFilterLevelDropdowns, routeMatchesMapGoal, startRouteEditMode,
  switchView } from './navigation.js';
import { getMapGymName, layoutHasShapes, pinStatusMarkHtml } from './karte-ansicht.js';
import { builderSave, builderSnapshot, exitMapBuilder, openMapBuilder, setBuilderTool } from './karte-bau.js';
import { zsArt } from './zauberstab.js';
import { celebrateWithConfetti, escapeHtmlText, jsAttrArg } from './routen.js';
import { closeModal, getActiveUserName, openModal } from './anmeldung.js';
import { avatarInnerHtml } from './freunde.js';
import { cmDraft, cmShow, communityEligibleGyms, openCommunitiesModal, openFriendsListModal,
  renderCommunitiesModal } from './community.js';
import { canEditPartnerGym, partnerGymKeyById, renderPartnerRoleUi } from './partnerhallen.js';
import { getSectorStatus, openPartnerGymModal, routeHiddenBySectorStatus } from './hallenplan.js';
import { gymGradeLevels, routeGradeValue } from './hallenstatistik.js';
import { loadActiveSession, openSessionModal, openSessionStart, routeToppedUnknown,
  sessionActStats } from './projekte-sessions.js';
import { quickOn } from './schnell.js';
import { addLevelRowToForm, csSkalaErkennen, openCustomScaleModal, openGymShareModal,
  updatePlanPreview } from './logbuch-hallen.js';
import { persistPrivacySettings } from './statistik-basis.js';
import { ownProjectName } from './statistik.js';
import { chCleanGrade, chFetchParticipations, chLiveRunning, chRouteOffen, chWindow,
  openChallengesModal } from './challenges.js';
import { goalColor, goalEval, goalNeon, goalSessionsBetween, goalTitle, goalTopTs, goalsActiveSorted, openGoalModal,
  openLogbook, renderHomeStreak } from './ziele.js';
import { openTrophies, troIcon, trophyCheck, trophyFrisch } from './trophaeen.js';
import { renderRobo } from './robo.js';
// ---------- Ende Importe ----------

// --- HOME: BEGRÜSSUNG, LETZTE AKTIVITÄT, AKTIVE PROJEKTE (nur Routen der Hallenkarte) ---
// Zeitpunkte, wann der Status einer Karten-Route zuletzt geändert wurde (Fallback, falls die Datenbank keinen Zeitstempel liefert)
export let routeStatusTimes = loadStorage('boulder_route_status_times', {});

// Hält Projektstart, Durchstieg und Versuche fest, sobald sich der Status einer Route ändert
// toppedDate (YYYY-MM-DD, optional): selbst gewählter Tag des Durchstiegs; heute = jetzt, sonst Mittag des Tages
export function recordRouteProgress(routeId, prevStatus, status, attempts, toppedDate) {
  const id = String(routeId);
  const x = routeExtras[id] || {};
  const nowIso = new Date().toISOString();
  const isTop = st => st === 'topped' || st === 'flashed';

  if (status === 'project') {
    if (!x.projectAt) x.projectAt = nowIso;
    x.toppedAt = null;
  } else if (isTop(status)) {
    // Zeitpunkt aus der DB (anderes Gerät) zählt wie ein lokal gemerkter
    const route = mapRoutes.find(r => String(r.id) === id);
    const prevTop = x.toppedAt || route?.interaction?.toppedAt || null;
    if (isTop(prevStatus) && prevTop) x.toppedAt = prevTop;
    // „Früher – weiß nicht mehr wann“ (toppedDate 'unknown'): kein Datum; bleibt so, bis ein Datum gewählt wird
    const keepUnknown = isTop(prevStatus) && !prevTop && route && routeToppedUnknown(route);
    if (toppedDate === 'unknown') x.toppedAt = null;
    else if (toppedDate && /^\d{4}-\d{2}-\d{2}$/.test(toppedDate)) {
      if (!isTop(prevStatus) || isoLocalDate(prevTop) !== toppedDate) {
        x.toppedAt = toppedDate >= todayLocalIso() ? nowIso : new Date(`${toppedDate}T12:00:00`).toISOString();
      }
    } else if (keepUnknown) x.toppedAt = null;
    else if (!isTop(prevStatus) || !x.toppedAt) x.toppedAt = nowIso;
  } else {
    x.projectAt = null;
    x.toppedAt = null;
  }

  // „Offen“ heißt immer: keine Versuche. 0 = ausdrücklich keine Angabe, null = unverändert lassen
  if (status === 'open') x.attempts = null;
  else if (status === 'flashed') x.attempts = 1;
  else if (attempts > 0) x.attempts = attempts;
  else if (attempts === 0) x.attempts = null;

  routeExtras[id] = x;
  saveRouteExtras();
  return x;
}

export function getRouteStatusTimestamp(route) {
  const i = route.interaction || {};
  const st = i.status || 'open';
  let ts = 0;
  if (st === 'project' && i.projectAt) ts = Date.parse(i.projectAt);
  else if ((st === 'topped' || st === 'flashed') && i.toppedAt) ts = Date.parse(i.toppedAt);
  if (ts && Number.isFinite(ts)) return ts;
  if (routeToppedUnknown(route)) return 0;   // nachgetragen ohne Datum: nicht „zuletzt geändert“ = heute

  // Fallback: ältere lokale Zeitstempel bzw. DB-Zeitstempel
  const local = routeStatusTimes[String(route.id)];
  const localTs = (local && local.status === st) ? new Date(local.ts).getTime() : 0;
  const dbTs = i.updatedAt ? new Date(i.updatedAt).getTime() : 0;
  const best = Math.max(localTs || 0, dbTs || 0);
  return Number.isFinite(best) ? best : 0;
}

export function formatRelativeTime(ts) {
  if (!ts) return '';
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 86400000);
  if (days <= 0) return 'heute';
  if (days === 1) return 'gestern';
  if (days < 7) return `vor ${days} Tagen`;
  if (days < 14) return 'vor 1 Woche';
  if (days < 60) return `vor ${Math.floor(days / 7)} Wochen`;
  return `vor ${Math.floor(days / 30)} Monaten`;
}

export function renderHomeGreeting() {
  const greetingEl = document.getElementById('home-greeting');
  if (!greetingEl) return;
  const sublineEl = document.getElementById('home-subline');
  const avatarEl = document.getElementById('home-avatar');
  greetingEl.disabled = !currentAuthUser;   // Name antippen = Konto-Fenster (openAccountModal)
  // Spruch zur letzten Session sagt Robo (roboGruessen, js/robo.js); nur Gäste sehen den Hinweis zum Anmelden
  sublineEl.classList.toggle('hidden', !!currentAuthUser);
  greetingEl.classList.toggle('truncate', !!currentAuthUser);   // Name in einer Zeile, Gast-Begrüßung darf umbrechen

  if (!currentAuthUser) {
    greetingEl.innerText = window.t('Willkommen!');
    greetingEl.removeAttribute('title');
    sublineEl.innerText = 'Melde dich an, um deine Fortschritte zu speichern und Freunde zu finden.';
    avatarEl.innerHTML = '🧗';
    return;
  }

  const name = getActiveUserName();
  greetingEl.innerText = `Hey, ${name}`;
  greetingEl.title = name;
  avatarEl.innerHTML = avatarInnerHtml(myAvatarUrl, name, currentAuthUser.id);
  const hallen = Object.keys(scales).length;
  document.getElementById('gyms-count-display').innerText = hallen;
  document.getElementById('gyms-count-label').innerText = hallen === 1 ? 'Halle' : 'Hallen';
}

// Routenpunkt der Startseite: Grifffarbe mit Grad (gross = in der Projekt-Kachel)
export function homePunktHtml(r, gross) {
  const light = holdColorIsLight(r.holdColor), ink = light ? '#1c1c1e' : '#ffffff', g = String(chCleanGrade(r.grade));
  return `<span class="home-punkt${gross ? ' gross' : ''}" style="background:${holdColorBg(r.holdColor)};border-color:${ink};color:${ink}${g.length > 2 ? ';font-size:9px' : ''}">${escapeHtmlText(g)}</span>`;
}

// ---------- Kacheln (27.12.2026): Projekte und neue Routen bzw. letzte Session (renderHomeNeu), daneben „Steht an“ (renderHomeFocus) ----------
// Feste Knöpfe in index.html, hier nur der Inhalt: Symbol + Titel, darunter groß der Stand, klein was fehlt
export function homeKachel(el, { ico, farbe, titel, gross, sub, subFarbe, neon, fremd }) {
  el.className = 'home-kachel kasten-flaeche';
  el.innerHTML = `<span class="hk-kopf"><span class="hk-ico ico-cur${neon ? ' neon-ico' : ''}" style="color:${farbe}">${ico}</span><b${fremd ? ' data-i18n-skip' : ''}>${escapeHtmlText(titel)}</b><span class="hk-pfeil">›</span></span>
      <span class="hk-gross">${gross}</span>
      <span class="hk-sub"${subFarbe ? ` style="color:${subFarbe}"` : ''}>${escapeHtmlText(sub || '')}</span>`;
}
// Ohne Anmeldung oder ohne Halle gibt es noch nichts zu zeigen (dann steht „Los geht's“ an dieser Stelle)
export const homeKachelnAn = () => !!currentAuthUser && partnerUiRole === 'user' && Object.keys(scales).length > 0;

export function renderHomeActiveProjects() {
  const el = document.getElementById('home-projekte');
  if (!el) return;
  if (!homeKachelnAn()) { el.className = 'hidden'; el.innerHTML = ''; return; }
  const active = mapRoutes
    .filter(r => r.interaction?.status === 'project')
    .map(r => ({ r, ts: getRouteStatusTimestamp(r), d: r.setDate ? getDaysUntilReset(r.setDate, r.gymName) : null }))
    .sort((a, b) => haengeRang(a.d) - haengeRang(b.d) || b.ts - a.ts);
  el.dataset.anzahl = active.length;
  if (!active.length) { homeKachel(el, { ico: '🎯', farbe: 'var(--proj)', titel: 'Projekte', gross: '–', sub: 'Route auf der Karte wählen' }); return; }
  // Die drei, die zuerst verschwinden; darunter die Restzeit der ersten
  const d = active[0].d, mehr = active.length - 3;
  homeKachel(el, { ico: '🎯', farbe: 'var(--proj)', titel: 'Projekte',
    gross: `<span class="hk-punkte">${active.slice(0, 3).map(({ r }) => homePunktHtml(r, true)).join('')}${mehr > 0 ? `<small>+${mehr}</small>` : ''}</span>`,
    sub: d == null ? '' : zyklusVorbei(d) ? haengtSchon(active[0].r.setDate) : d <= 0 ? 'wohl diese Woche weg' : d === 1 ? 'noch 1 Tag' : `noch ${d} Tage`, subFarbe: d != null && d <= 7 && !zyklusVorbei(d) ? 'var(--chal-t)' : '' });
}
export function homeProjekteKlick() {
  if (Number(document.getElementById('home-projekte')?.dataset.anzahl)) openLogbook('projects'); else switchView('map');
}

// ---------- ERSTE SCHRITTE: „Los geht's“ & Einrichtungs-Checkliste ----------
// Nachbauen der Halle steht im Vordergrund, „Halle von der Crew bekommen“ ist der zweite Weg.
// Der Fortschritt wird aus den vorhandenen Daten abgelesen; lokal gemerkt werden nur „ausgeblendet“ und „geteilt“.
// Die Checkliste erscheint, solange „Nachbauen“ oder „Erste Route“ fehlt – fertige Hallen bestehender Nutzer*innen bleiben ruhig.
export function saveOnboarding() {
  if (currentAuthUser && seenAccount) { seenAccount.onb = onboardingState; saveSeenToAccount(); }
  else saveStorage('boulder_onboarding', onboardingState);
}

// ---------- „Schon gesehen“-Status im Konto (seit 20.12.2026) ----------
// Erste Schritte (onboardingState), Partner-Tipps und Hilfehinweis der Karte: angemeldet in user_metadata.seen, damit
// Hinweise nicht auf jedem Gerät bzw. unter jeder Adresse neu erscheinen; als Gast wie bisher im Browser.
// Der pausierte Tutorial-Stand (boulder_tutorial, mit Planbild) bleibt bewusst auf dem Gerät.
export let seenAccount = null;      // Stand im Konto: { onb, partnerTips, mapHelpOff }; null = Gast bzw. noch nicht geladen
export let seenSaveTimer = null;
export function saveSeenToAccount() {
  if (!currentAuthUser || !seenAccount) return;
  clearTimeout(seenSaveTimer);
  seenSaveTimer = setTimeout(async () => {
    seenSaveTimer = null;
    try {
      const { error } = await supabaseClient.auth.updateUser({ data: { seen: seenAccount } });
      if (error) throw error;
    } catch (e) { console.warn('„Schon gesehen“ nicht im Konto gespeichert:', e); }
  }, 800);
}
export function seenFlag(name, localKey) {
  return (currentAuthUser && seenAccount) ? !!seenAccount[name] : !!loadStorage(localKey, false);
}
export function setSeenFlag(name, localKey, value) {
  if (currentAuthUser && seenAccount) { seenAccount[name] = !!value; saveSeenToAccount(); }
  else saveStorage(localKey, !!value);
}
// Einmal je Anmeldung nach dem Laden der Konto-Daten. Steht im Konto noch nichts, wird der Stand dieses Browsers
// übernommen (frühere Versionen speicherten nur hier).
export async function applySeenFromAccount(nutzer = null) {
  if (seenAccount) return;
  const meta = (await (nutzer || freshAuthUser()))?.user_metadata || {};
  if (meta.seen && typeof meta.seen === 'object') seenAccount = { ...meta.seen };
  else {
    seenAccount = { onb: loadStorage('boulder_onboarding', null) || {}, partnerTips: !!loadStorage(PT_TIPS_KEY, false),
      mapHelpOff: !!loadStorage(MAP_HELP_OFF_KEY, false) };
    saveSeenToAccount();
  }
  replaceOnboardingState(seenAccount.onb);
  seenAccount.onb = onboardingState;
}
export function resetSeenToGuest() {
  clearTimeout(seenSaveTimer); seenSaveTimer = null;
  seenAccount = null;
  replaceOnboardingState(loadStorage('boulder_onboarding', null));
}
export const ONB_CHECK_SVG = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

export function onbSteps(gym) {
  const sc = scales[gym] || {};
  const built = layoutHasShapes(mapLayouts[gym]);
  const hasPlan = gymLevels(gym).some(l => l.plan) || !!sc.planUrl;
  const steps = [
    { key: 'profile', label: 'Hallenprofil angelegt', done: true },
    { key: 'plan', label: 'Hallenplan als Vorlage hochladen', done: hasPlan || built, btn: 'Hochladen', optional: true },
    { key: 'build', label: 'Halle nachbauen – Matten & Sektoren', done: built, btn: 'Jetzt bauen' },
    { key: 'route', label: 'Erste Route setzen', done: onbRouteSetAnywhere() || mapRoutes.concat(archivedRoutes).some(r => r.gymName === gym), btn: 'Route setzen' }
  ];
  // Teilen ist kein Pflichtschritt mehr: danach erscheint die Info-Karte „Gemeinsam bouldern“ (onbCrewInfoHtml)
  return steps;
}
// „Erste Route setzen“ soll das Vorgehen vermitteln: zählt für alle Hallen, sobald man irgendwo selbst eine Route gesetzt hat (als Gast: jede lokale Route)
export function onbRouteSetAnywhere() {
  const me = currentAuthUser?.id;
  return mapRoutes.concat(archivedRoutes).some(r => me ? r.createdBy === me : true);
}
export function onbCanShare(gym) { const sc = scales[gym]; return !!(currentAuthUser && sc?.db_id && sc.isOwner && !sc.isPartner && !sc.isCommunity); }
// Halle braucht noch Einrichtung: selbst baubar, nicht ausgeblendet, Nachbauen oder erste Route fehlt
export function onbNeedsSetup(gym) {
  if (!gym || !scales[gym] || onboardingState.dismissed[gym] || !canEditPartnerGym(gym)) return false;
  return onbSteps(gym).some(s => !s.done && (s.key === 'build' || s.key === 'route'));
}
export function onbHomeGym() {
  const list = Object.keys(scales).filter(onbNeedsSetup);
  return [homeGym, getMapGymName()].find(g => g && list.includes(g)) || list[0] || null;
}

export function onbChecklistHtml(gym) {
  if (!onboardingState.setupSeen[gym]) { onboardingState.setupSeen[gym] = 'open'; saveOnboarding(); }
  const steps = onbSteps(gym);
  const done = steps.filter(s => s.done).length;
  const next = steps.find(s => !s.done);
  const g = escapeHtmlText(gym);
  const rows = steps.map(s => `<li class="flex items-center gap-2.5 py-1.5">
          <span class="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 ${s.done ? 'bg-emerald-600 text-white' : 'border-2 border-slate-600'}">${s.done ? ONB_CHECK_SVG : ''}</span>
          <span class="flex-1 min-w-0 text-xs leading-snug ${s.done ? 'text-slate-500 line-through' : 'text-slate-200'}">${s.label}${s.optional && !s.done ? ' <span class="text-slate-500">(optional)</span>' : ''}</span>
          ${s.done ? '' : `<button type="button" data-gym="${g}" data-on-click="event.stopPropagation(); onbAction('${s.key}', this.dataset.gym)"
              class="flex-shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${s === next ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-slate-700 hover:bg-slate-600 text-slate-200'}">${s.btn}</button>`}
        </li>`).join('');
  return `<div class="space-y-2">
          <div class="flex items-baseline justify-between gap-3">
            <p class="text-sm font-bold text-slate-100 min-w-0 [overflow-wrap:anywhere]">Deine Halle „${g}“ einrichten</p>
            <span class="text-[11px] font-semibold text-emerald-400 tabular-nums flex-shrink-0">${done} von ${steps.length}</span>
          </div>
          <div class="h-1.5 rounded-full bg-slate-700/70"><div class="h-full rounded-full" style="width:${(done / steps.length * 100).toFixed(0)}%;background:var(--accent)"></div></div>
          <ul class="divide-y divide-slate-700/40">${rows}</ul>
          <div class="flex items-center justify-between gap-3 pt-1 text-[11px]">
            <button type="button" data-on-click="event.stopPropagation(); switchView('guide')" class="text-slate-400 hover:text-emerald-400 transition">📖 Anleitung</button>
            <button type="button" data-gym="${g}" data-on-click="event.stopPropagation(); onbDismiss(this.dataset.gym)" class="text-slate-500 hover:text-slate-300 transition">Später ausblenden</button>
          </div>
        </div>`;
}

// Lucide-Symbole (ISC-Lizenz) für Willkommen & Erste Schritte – färben sich über currentColor
export const ONB_ICONS = {
  map: symPfad('map'),
  users: symPfad('users'),
  userPlus: symPfad('userplus'),
  qr: '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'
};
export const onbIcon = (k, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ONB_ICONS[k]}</svg>`;

export function onbStartHtml() {
  const crewRow = (icon, title, text, btn) => `<li class="flex items-start gap-3 py-2.5">
          <span class="mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 bg-slate-900/70 text-slate-300">${onbIcon(icon, 16)}</span>
          <span class="flex-1 min-w-0">
            <span class="block text-xs font-semibold text-slate-200">${title}</span>
            <span class="block text-[11px] text-slate-400 leading-snug">${text}</span>
            ${btn || ''}
          </span>
        </li>`;
  const linkBtn = (onclick, label) => `<button type="button" data-on-click="event.stopPropagation(); ${onclick}" class="mt-1.5 text-[11px] font-semibold transition hover:opacity-80" style="color: var(--accent)">${label} ›</button>`;
  const crew = onbCrewOpen ? `<ul class="divide-y divide-slate-700/50 border-t border-slate-700/50">
          ${crewRow('userPlus', 'Freund*in hinzufügen', 'Bitte sie, dir die Halle über „Halle senden“ zu schicken – sie landet dann in deinem Postfach.', linkBtn('openCrewJoinModal()', 'Freund*in suchen'))}
          ${crewRow('users', 'Community beitreten', 'Lass dich in die Community deiner Freund*innen einladen – dann nutzt ihr die Halle gemeinsam.')}
          ${crewRow('qr', 'Partnerhalle', 'Scanne den QR-Code vor Ort, um das Hallenprofil freizuschalten.', linkBtn('openPartnerGymModal()', 'Partnerhallen finden'))}
        </ul>` : '';
  // Handy: Schritte untereinander (lange Wörter wie „Hallenprofil“ passen nicht in drei schmale Kästchen); ab sm nebeneinander
  const step = (n, label) => `<li class="min-w-0 flex items-center gap-2.5 sm:flex-col sm:gap-0.5 rounded-xl bg-slate-900/50 border border-slate-700/60 px-3 py-1.5 sm:px-2 sm:py-2 sm:text-center">
          <span class="text-[10px] font-bold tabular-nums" style="color: var(--accent)">${n}</span>
          <span class="text-[11px] text-slate-300 leading-tight">${label}</span>
        </li>`;
  return `<div class="kasten-flaeche relative overflow-hidden text-left">
          <div aria-hidden="true" class="pointer-events-none absolute -top-20 -right-20 w-56 h-56 rounded-full" style="background: radial-gradient(closest-side, rgb(var(--ac-500) / .22), transparent);"></div>
          <div class="relative p-5 space-y-4">
            <div class="flex items-start gap-3.5">
              <span class="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0" style="background: rgb(var(--ac-500) / .14); color: var(--accent);">${onbIcon('map', 22)}</span>
              <div class="min-w-0">
                <h3 class="text-base font-bold text-slate-100 leading-tight">Bau deine Halle nach</h3>
                <p class="text-xs text-slate-400 leading-relaxed mt-1">Boulderlytics lebt von deiner Halle als Karte: Routen abhaken, Projekte verfolgen und deine Statistik pro Wand sehen.</p>
              </div>
            </div>
            <ol class="grid grid-cols-1 sm:grid-cols-3 gap-1.5 sm:gap-2">${step('1', 'Hallenprofil')}${step('2', 'Nachzeichnen')}${step('3', 'Routen setzen')}</ol>
            <button type="button" data-on-click="event.stopPropagation(); startGymTutorial()" class="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-xl text-sm shadow-lg transition active:scale-[.98]">Jetzt starten</button>
            <div class="rounded-xl border border-slate-700/50 bg-slate-900/30 px-3">
              <button type="button" data-on-click="event.stopPropagation(); toggleOnbCrew()" aria-expanded="${onbCrewOpen}" class="w-full flex items-center justify-between gap-2 py-2.5 text-left text-xs text-slate-400 hover:text-slate-200 transition">
                <span>Deine Freund*innen haben die Halle schon digitalisiert?</span>
                <span class="flex-shrink-0 transition-transform ${onbCrewOpen ? 'rotate-180' : ''}">${onbIcon('chevron', 16)}</span>
              </button>
              ${crew}
            </div>
          </div>
        </div>`;
}

// ---------- WILLKOMMEN: Wozu bist du hier? (einmal pro Konto, gemerkt in privacySettings.welcome) ----------
export const WELCOME_OPTIONS = [
  { key: 'build', icon: 'map', title: 'Meine Halle digitalisieren', text: 'Du willst die Hallen, in denen du boulderst oder kletterst, als Karte nachbauen.' },
  { key: 'crew', icon: 'users', title: 'Einer Community beitreten', text: 'Freund*innen haben deine Halle schon digitalisiert und du willst dazukommen.' },
  { key: 'partner', icon: 'qr', title: 'In eine Partnerhalle einloggen', text: 'Du bist Kund*in einer Partnerhalle und willst ihr Hallenprofil nutzen.' }
];
export let welcomeAnswer = null;
export let welcomeShownThisSession = false;
export function maybeShowWelcome() {
  if (!currentAuthUser || welcomeShownThisSession || partnerUiRole !== 'user') return;
  if (privacySettings && privacySettings.welcome) return;
  if (Object.keys(scales).length) return;   // wer schon Hallen hat, wird nicht mehr gefragt
  if (document.querySelector('[data-signup-welcome]')) return;   // kommt nach der Begrüßung „E-Mail bestätigt“
  // Offene Rückfrage zu Community- bzw. Freundes-Link: kommt nach deren Schließen (wer beitritt, hat dann schon eine Halle)
  if (['community-link-accept-modal', 'friend-invite-accept-modal'].some(id => !document.getElementById(id).classList.contains('hidden'))) return;
  welcomeShownThisSession = true;
  welcomeAnswer = null;
  renderWelcome();
  openModal('welcome-modal');
}
export function renderWelcome() {
  const list = document.getElementById('welcome-options');
  if (!list) return;
  list.innerHTML = WELCOME_OPTIONS.map(o => {
    const on = welcomeAnswer === o.key;
    return `<button type="button" role="radio" aria-checked="${on}" data-on-click="welcomePick('${o.key}')"
            class="w-full flex items-start gap-3 rounded-2xl border p-3.5 text-left transition ${on ? '' : 'border-slate-700 bg-slate-900/40 hover:border-slate-500'}"
            ${on ? 'style="border-color: var(--accent); background: rgb(var(--ac-500) / .1);"' : ''}>
            <span class="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style="background: rgb(var(--ac-500) / ${on ? '.22' : '.12'}); color: var(--accent);">${onbIcon(o.icon, 20)}</span>
            <span class="flex-1 min-w-0">
              <span class="block text-sm font-semibold text-slate-100 leading-snug">${o.title}</span>
              <span class="block text-xs text-slate-400 leading-snug mt-0.5">${o.text}</span>
            </span>
            <span class="mt-1 w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0" style="border-color: ${on ? 'var(--accent)' : 'rgb(var(--s-600))'};">
              ${on ? '<span class="w-2.5 h-2.5 rounded-full" style="background: var(--accent);"></span>' : ''}
            </span>
          </button>`;
  }).join('');
  const btn = document.getElementById('welcome-submit');
  if (btn) btn.disabled = !welcomeAnswer;
}
export function welcomePick(key) { welcomeAnswer = key; renderWelcome(); }
// Aus der Anleitung: Willkommen jederzeit erneut zeigen (auch für ältere bzw. aktive Konten)
export function startWelcomeAgain() {
  if (csTut) csTutEnd();
  if (bTut) bTutEnd();
  welcomeAnswer = null;
  renderWelcome();
  openModal('welcome-modal');
}
export function welcomeSubmit(skip) {
  const answer = skip ? 'skip' : welcomeAnswer;
  if (!answer) return;
  closeModal('welcome-modal');
  assignPrivacySettings({ ...privacySettings, welcome: { answer, at: new Date().toISOString() } });
  persistPrivacySettings();
  if (answer === 'build') startGymTutorial();
  else if (answer === 'crew') openCrewJoinModal();
  else if (answer === 'partner') { ptTipsForce = true; openPartnerGymModal(); }   // Weg 3: Code eingeben → Hallenkarte mit Hinweisen
}

// ---------- HINWEIS „WER SIEHT WAS?“ (nur neue Konten, 25.12.2026) ----------
// Die Grundeinstellung neuer Konten steht an einer Stelle: Spaltenstandard von profiles.privacy_settings (SQL 17zk). Er gilt nur
// beim Anlegen; bestehende Konten behalten ihre Werte und haben kein „hinweis“, sehen das Fenster also nie (Nutzer*in).
// Kommt nicht beim Öffnen der App, sondern kurz nach dem ersten Eintrag (Route, Versuch, Projekt, Session).
export let privEintraege = null;   // Zahl der Einträge beim ersten Laden dieser Sitzung
export let privHinweisTimer = null;
export function privHinweisPruefen() {
  if (!currentAuthUser || privacySettings?.hinweis !== 'offen') { privEintraege = null; return; }
  const n = sessions.length + projects.length
    + mapRoutes.concat(archivedRoutes).filter(r => (r.interaction?.status || 'open') !== 'open').length;
  if (privEintraege === null) { privEintraege = n; return; }
  if (n > privEintraege && !privHinweisTimer) privHinweisTimer = setTimeout(privHinweisZeigen, 2000);   // erst Jubel und Bewertungsfrage
}
export function privHinweisZeigen() {
  privHinweisTimer = null;
  if (!currentAuthUser || privacySettings?.hinweis !== 'offen') return;
  if (csTut || bTut || (quickOn() && currentTab === 'map') || document.querySelector('[id$="-modal"].flex')) {
    privHinweisTimer = setTimeout(privHinweisZeigen, 3000);   // nicht dazwischenfunken, später nochmal
    return;
  }
  openModal('priv-start-modal');
}
export function privHinweisFertig(aendern) {
  closeModal('priv-start-modal');
  assignPrivacySettings({ ...privacySettings, hinweis: 'gesehen' });
  persistPrivacySettings();
  if (aendern) switchView('privacy');
}

// ---------- Weg 3: Partnerhalle – Hinweise nach dem Freischalten ----------
// Zwei kurze Hinweise oben auf der Hallenkarte, nacheinander mit „Verstanden“. Kommen über Weg 3 der Begrüßung
// bzw. beim ersten Freischalten einer Partnerhalle auf diesem Gerät.
export const PT_TIPS_KEY = 'boulder_partner_tips_seen';
export let ptTip = 0;              // 0 = aus, 1/2 = angezeigter Hinweis
export let ptTipsForce = false;    // über Weg 3 gestartet: auch zeigen, wenn schon einmal gesehen
export function ptTipsStart() {
  if (seenFlag('partnerTips', PT_TIPS_KEY) && !ptTipsForce) return;
  ptTipsForce = false;
  ptTip = 1;
  ptTipRender();
}
export function ptTipNext() {
  ptTip = ptTip === 1 ? 2 : 0;
  if (!ptTip) setSeenFlag('partnerTips', PT_TIPS_KEY, true);
  ptTipRender();
}
export function ptTipRender() {
  let box = document.getElementById('ptip');
  if (!ptTip || currentTab !== 'map') { box?.remove(); return; }
  if (!box) {
    box = document.createElement('div');
    box.id = 'ptip';
    box.className = 'fixed z-[46] left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[26rem]';
    box.style.top = 'calc(0.75rem + env(safe-area-inset-top, 0px))';
    box.setAttribute('data-map-ui', '');
    document.body.appendChild(box);
  }
  const c = ptTip === 1
    ? { title: 'Deine Partnerhalle', text: 'Tippe Routen an, um deinen Fortschritt einzuloggen, oder filtere nach den Routen, die du suchst.' }
    : { title: 'Noch mehr Hallen?', text: 'Kletterst du auch in Hallen, die noch kein digitales Profil haben? Erzähl der Halle gern von der Möglichkeit einer Partnerschaft – oder bau dir die Halle selbst nach. Die Anleitung dazu findest du unter Einstellungen › Anleitung (ganz rechts).' };
  box.innerHTML = `<div class="rounded-2xl border bg-slate-800 p-3.5 space-y-1.5 shadow-2xl" style="border-color: rgb(var(--ac-500) / .5);">
          <p class="text-[10px] uppercase tracking-wider font-bold" style="color: var(--accent)">Hinweis ${ptTip} von 2</p>
          <p class="text-sm font-semibold text-slate-100">${c.title}</p>
          <p class="text-xs text-slate-300 leading-relaxed">${c.text}</p>
          <div class="flex justify-end pt-1.5">
            <button type="button" data-on-click="ptTipNext()" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-1.5 rounded-lg text-xs transition">Verstanden</button>
          </div>
        </div>`;
}

// ---------- Weg 2: Community der Crew beitreten ----------
// Communities gehen nur über Einladungen von Freund*innen: Freundschaftsanfrage per exaktem Benutzernamen (ohne Vorschläge)
export function openCrewJoinModal() {
  const me = document.getElementById('cj-me');
  const name = currentAuthUser ? getActiveUserName() : '';
  if (me) { me.textContent = name; me.closest('[data-cj-me]')?.classList.toggle('hidden', !name); }
  const st = document.getElementById('cj-status');
  if (st) { st.classList.add('hidden'); st.innerText = ''; }
  const inp = document.getElementById('cj-input');
  if (inp) inp.value = '';
  openModal('crew-join-modal');
  setTimeout(() => inp?.focus(), 120);
}

// ---------- TUTORIAL „Halle digitalisieren“, Teil 1: Hallenprofil ----------
// Nur die essenziellen Felder (Name, Hallenplan, Schwierigkeitsgrade) – der Rest ist ausgeblendet und lässt sich später ergänzen.
// „Hallenprofil abschließen“ speichert und öffnet direkt den Baumodus.
export const CS_TUT_STEPS = [
  { id: 'name', title: 'Wie heißt deine Halle?', text: 'Trag den Namen deiner Halle ein. Du kannst ihn später jederzeit ändern.',
    target: () => document.getElementById('cs-gym-name')?.parentElement?.parentElement,
    ready: () => !!document.getElementById('cs-gym-name')?.value.trim() },
  { id: 'plan', title: 'Dein Hallenplan', text: 'Der Hallenplan ist die Grundlage für deine digitale Halle: Auf ihm zeichnest du gleich Sektoren und Mattenbereiche nach. Noch keinen Plan? Schau auf der Website deiner Halle nach, dort gibt es oft einen. Sonst kann es sich lohnen, selbst eine Skizze des Grundrisses zu zeichnen und sie als Hallenplan hochzuladen.',
    target: () => document.getElementById('cs-plan-label')?.closest('.hp-z'),
    tip: 'Ein Screenshot reicht: Zuschneiden und drehen kannst du das Bild gleich hier. Hochkant nutzt den Bildschirm am besten aus.',
    ready: () => !!currentUploadedPlan, skipLabel: 'Ohne Plan weiter' },
  { id: 'grades', title: 'Schwierigkeitsgrade', text: 'Hat deine Halle eigene Level, passe die 9 vorbereiteten an und lösche, was es nicht gibt. Nutzt sie die V-Skala oder Fontainebleau, wähle das oben aus.',
    target: () => document.getElementById('cs-boulder-details'),
    ready: () => document.querySelectorAll('.cs-level-row .cs-lvl-name').length > 0 }
];
export let csTut = null;   // { step } während des Tutorials
// Felder, die im Tutorial ausgeblendet sind (vorbelegt bzw. optional)
export function csTutHiddenEls() {
  const form = document.getElementById('custom-scale-form');
  return [
    document.getElementById('cs-gym-zones')?.closest('.hp-z'),          // Sektorenliste (Sektoren werden beim Nachzeichnen benannt)
    document.getElementById('cs-home-gym')?.closest('label'),        // Stammhalle (erste Halle wird es automatisch)
    document.getElementById('cs-extra-levels')?.parentElement,       // weitere Ebenen
    document.getElementById('cs-cycle')?.closest('.hp-z'),              // Umschraubzyklus (Standard 4 Wochen)
    document.getElementById('cs-climb-details'),                     // Klettern
    form?.querySelector(':scope > .flex.justify-end')                // normales Abbrechen/Speichern
  ].filter(Boolean);
}
export function startGymTutorial(rec) {
  openCustomScaleModal();
  if (!rec) tutClear();   // frischer Start: alten pausierten Stand verwerfen
  const f = rec && rec.form;
  if (f) {   // Fortsetzen: Eingaben wiederherstellen
    document.getElementById('cs-gym-name').value = f.name || '';
    if (f.plan) { assignCurrentUploadedPlan(f.plan); updatePlanPreview(); }
    if (Array.isArray(f.levels) && f.levels.length) {
      document.getElementById('cs-levels-container').innerHTML = '';
      f.levels.forEach(l => addLevelRowToForm(l[0], l[1], l[2]));
      csSkalaErkennen();
    }
  }
  csTut = { step: Math.min(Math.max(rec?.step || 0, 0), CS_TUT_STEPS.length - 1) };
  document.getElementById('custom-scale-modal-title').innerText = 'Deine Halle anlegen';
  if (!homeGym) document.getElementById('cs-home-gym').checked = true;
  document.getElementById('cs-boulder-details').open = true;
  const name = document.getElementById('cs-gym-name');
  if (name && !name.dataset.tutBound) { name.dataset.tutBound = '1'; name.addEventListener('input', () => { if (csTut) csTutRender(); }); }
  csTutRender();
  setTimeout(() => document.getElementById('cs-gym-name')?.focus(), 120);
}
export function csTutRender() {
  if (!csTut) return;
  csTutHiddenEls().forEach(el => { el.style.display = 'none'; el.dataset.csTutHidden = '1'; });
  document.getElementById('cs-tut-hint')?.remove();
  document.getElementById('cs-tut-finish')?.remove();
  CS_TUT_STEPS.forEach((st, i) => {
    const el = st.target();
    if (!el) return;
    el.style.display = i > csTut.step ? 'none' : '';   // Schritt für Schritt aufdecken
    // Akzentrahmen mit etwas Abstand zum Inhalt, dazwischen ein dezentes Leuchten
    const cur = i === csTut.step;
    el.style.outline = cur ? '2px solid var(--accent)' : '';
    el.style.outlineOffset = cur ? '6px' : '';
    el.style.boxShadow = cur ? '0 0 0 8px rgb(var(--ac-500) / .12)' : '';
    el.style.borderRadius = cur ? '0.5rem' : '';
  });
  const st = CS_TUT_STEPS[csTut.step], target = st.target();
  if (!target) return;
  const last = csTut.step === CS_TUT_STEPS.length - 1;
  const ready = st.ready();
  const hint = document.createElement('div');
  hint.id = 'cs-tut-hint';
  hint.className = 'rounded-xl border p-3.5 space-y-2 !mt-5';
  hint.style.cssText = 'border-color: rgb(var(--ac-500) / .45); background: rgb(var(--ac-500) / .08);';
  hint.innerHTML = `<p class="text-[10px] uppercase tracking-wider font-bold" style="color: var(--accent)">Schritt ${csTut.step + 1} von ${CS_TUT_STEPS.length}</p>
        <p class="text-sm font-semibold text-slate-100">${st.title}</p>
        <p class="text-xs text-slate-300 leading-relaxed">${st.text}</p>
        ${st.tip ? `<p class="text-[11px] text-slate-400 leading-relaxed border-t border-slate-700/60 pt-2">${st.tip}</p>` : ''}
        <div class="flex items-center justify-between gap-2 pt-1">
          <span class="flex items-center gap-3">
            <button type="button" data-on-click="tutPause()" class="text-[11px] font-semibold text-slate-300 hover:text-slate-100 transition">Pausieren</button>
            <button type="button" data-on-click="tutQuit()" class="text-[11px] text-slate-500 hover:text-slate-300 transition">Tutorial beenden</button>
          </span>
          ${last ? '' : `<div class="flex gap-2">
            ${st.skipLabel && !ready ? `<button type="button" data-on-click="csTutNext()" class="bg-slate-700 hover:bg-slate-600 text-slate-200 px-3 py-1.5 rounded-lg text-xs font-semibold transition">${st.skipLabel}</button>` : ''}
            ${!st.skipLabel || ready ? `<button type="button" data-on-click="csTutNext()" ${ready ? '' : 'disabled'} class="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white px-4 py-1.5 rounded-lg text-xs font-bold transition">Nächster Schritt</button>` : ''}
          </div>`}
        </div>`;
  target.insertAdjacentElement('afterend', hint);
  if (last) {
    const fin = document.createElement('button');
    fin.type = 'button';
    fin.id = 'cs-tut-finish';
    fin.className = 'w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold py-3 rounded-xl text-sm shadow-lg transition active:scale-[.98]';
    fin.textContent = 'Hallenprofil abschließen';
    fin.disabled = !ready;
    fin.onclick = () => document.getElementById('custom-scale-form').requestSubmit();
    hint.insertAdjacentElement('afterend', fin);
  }
  setTimeout(() => hint.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 40);
  tutSnapshot(false);
}
export function csTutNext() {
  if (!csTut || csTut.step >= CS_TUT_STEPS.length - 1) return;
  csTut.step++;
  csTutRender();
  const t = CS_TUT_STEPS[csTut.step].target();
  setTimeout(() => t?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
}
// Tutorial beenden: Formular wieder vollständig zeigen (das Anlegen geht normal weiter)
export function csTutEnd() {
  if (!csTut) return;
  csTut = null;
  document.getElementById('cs-tut-hint')?.remove();
  document.getElementById('cs-tut-finish')?.remove();
  document.querySelectorAll('[data-cs-tut-hidden]').forEach(el => { el.style.display = ''; delete el.dataset.csTutHidden; });
  CS_TUT_STEPS.forEach(st => { const el = st.target(); if (el) { el.style.display = ''; el.style.boxShadow = ''; el.style.borderRadius = ''; el.style.outline = ''; el.style.outlineOffset = ''; } });
  const title = document.getElementById('custom-scale-modal-title');
  if (title && title.innerText === 'Deine Halle anlegen') title.innerText = 'Neue Halle anlegen';
}
// Nach „Hallenprofil abschließen“: direkt in den Baumodus, erster Schritt sind die Sektoren
export function csTutFinished(gym) {
  csTutEnd();
  if (!gym || !scales[gym]) return;
  onbGoToGym(gym);
  openMapBuilder();
  if (builderActive) bTutStart();
}

// ---------- Tutorial pausieren & fortsetzen ----------
// Der Stand liegt auf dem Gerät (boulder_tutorial) – auch beim Verlassen der App, damit es nach einem Neuladen weitergeht.
// Pausiert = gespeicherter Stand, aber gerade kein Tutorial aktiv.
export const TUT_KEY = 'boulder_tutorial';
export let tutPausing = false;   // Pausieren im Baumodus speichert die Karte, ohne Gratulation/Weiterschalten
export function tutSave(rec) {
  try { localStorage.setItem(TUT_KEY, JSON.stringify(rec)); }
  catch (e) {   // Planbild zu groß für den Speicher: ohne Bild merken
    try { if (rec.form) { rec.form.plan = null; localStorage.setItem(TUT_KEY, JSON.stringify(rec)); } } catch (_) { /* egal */ }
  }
}
export function tutLoad() {
  let rec = null;
  try { rec = JSON.parse(localStorage.getItem(TUT_KEY) || 'null'); } catch (e) { rec = null; }
  if (!rec || (rec.phase !== 'profile' && rec.phase !== 'build')) return null;
  if (rec.phase === 'build' && !scales[rec.gym]) return null;   // Halle gibt es (hier) nicht mehr
  return rec;
}
export function tutClear() { try { localStorage.removeItem(TUT_KEY); } catch (e) { /* egal */ } }
export function tutPaused() { return (!csTut && !bTut) ? tutLoad() : null; }
export function tutSnapshot(withPlan) {
  if (csTut) {
    const prev = tutLoad();
    const levels = [...document.querySelectorAll('.cs-level-row')].map(r => [r.querySelector('.cs-lvl-name')?.value || '', r.querySelector('.cs-lvl-fb')?.value || '', r.querySelector('.cs-lvl-v')?.value || '']);
    tutSave({ phase: 'profile', step: csTut.step, form: {
      name: document.getElementById('cs-gym-name')?.value || '',
      levels, plan: withPlan ? (currentUploadedPlan || null) : (prev?.form?.plan || null) } });
  } else if (bTut && !bTut.frei) {
    tutSave({ phase: 'build', stage: bTut.stage, gym: bTut.gym || getMapGymName(), cornersSeen: !!bTut.cornersSeen });
  }
}
export async function tutPause() {
  if (csTut) {
    tutSnapshot(true);
    csTutEnd();
    closeModal('custom-scale-modal');
  } else if (bTut) {
    tutSnapshot(true);
    const inBuilder = builderActive;
    bTutEnd();
    if (inBuilder) {
      if (builderSnapshot() !== builderOriginal) { tutPausing = true; try { await builderSave(); } finally { tutPausing = false; } }
      else exitMapBuilder();
    }
  }
  renderHomeOnboarding();
  updateMapOnboarding();
}
export function tutQuit() {
  const frei = bTut?.frei;   // aus dem Baumenü gestartet: ein pausiertes Einführungs-Tutorial bleibt erhalten
  csTutEnd();
  bTutEnd();
  if (!frei) tutClear();
  renderHomeOnboarding();
  updateMapOnboarding();
}
export function tutResume() {
  const rec = tutLoad();
  if (!rec) { tutClear(); renderHomeOnboarding(); updateMapOnboarding(); return; }
  if (rec.phase === 'profile') { startGymTutorial(rec); return; }
  onbGoToGym(rec.gym);
  if (rec.stage === 'sectors' || rec.stage === 'mats') {
    openMapBuilder();
    if (!builderActive) return;
    bTutWerkzeug(rec.stage === 'mats' ? 'mat' : 'sector');
  }
  bTut = { stage: rec.stage, collapsed: false, gym: rec.gym, cornersSeen: !!rec.cornersSeen };
  bTutRender();
  updateMapOnboarding();
  renderHomeOnboarding();
}
export function tutStepLabel(rec) {
  if (rec.phase === 'profile') return CS_TUT_STEPS[rec.step]?.title || 'Hallenprofil';
  return { sectors: 'Sektoren nachzeichnen', mats: 'Mattenbereiche nachzeichnen', built: 'Deine Hallenkarte steht!', route: 'Erste Route setzen', done: 'Erste Route setzen' }[rec.stage] || '';
}
export function tutResumeCardHtml(rec) {
  return `<div class="relative overflow-hidden rounded-2xl border p-4 shadow-lg" style="border-color: rgb(var(--ac-500) / .45); background: rgb(var(--ac-500) / .07);">
          <div class="flex items-center gap-3.5">
            <span class="w-11 h-11 rounded-2xl flex items-center justify-center flex-shrink-0" style="background: rgb(var(--ac-500) / .16); color: var(--accent);">${onbIcon('map', 22)}</span>
            <div class="flex-1 min-w-0">
              <p class="text-sm font-bold text-slate-100">Tutorial pausiert</p>
              <p class="text-xs text-slate-400 leading-snug">Weiter bei: ${escapeHtmlText(tutStepLabel(rec))}</p>
            </div>
          </div>
          <div class="flex items-center justify-between gap-3 mt-3">
            <button type="button" data-on-click="event.stopPropagation(); tutQuit()" class="text-[11px] text-slate-500 hover:text-slate-300 transition">Tutorial beenden</button>
            <button type="button" data-on-click="event.stopPropagation(); tutResume()" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-2 rounded-xl text-sm shadow-lg transition active:scale-[.98]">Fortsetzen</button>
          </div>
        </div>`;
}
// Verlässt man die App mitten im Tutorial, ist der Stand gesichert (nach einem Neuladen: „Fortsetzen“)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && (csTut || bTut)) tutSnapshot(true); });

// ---------- TUTORIAL „Halle digitalisieren“, Teil 2: Hallenkarte nachbauen & erste Route ----------
// Blase oben auf der Karte (das Baumenü sitzt unten). Stufen: sectors → mats → route → done.
// Innerhalb einer Stufe ergibt sich der Text aus dem Stand (zeichnet gerade, Sektor unbenannt, schon Sektoren da …).
// frei = über „Tutorial-Modus“ im Baumenü gestartet: jederzeit, auch mit fertiger Karte; endet im Baumodus, ohne Pausieren und erste Route.
// sec0/mat0 = Formen beim Start, damit nur neu gezeichnete den nächsten Schritt auslösen.
export let bTut = null;   // { stage, collapsed, frei, sec0, mat0, ohneMatten }
export const bTutMitPlan = () => builderShowPlan && !!activeLevelPlan(getMapGymName());
// Mit Hallenplan der Zauberstab, sonst selbst zeichnen
export function bTutWerkzeug(art) {
  if (!bTutMitPlan()) { setBuilderTool(art); return; }
  setBuilderTool('wand');
  if (art === 'mat') zsArt('mat', 'boulder'); else zsArt('sector');
}
export function bTutMenue() {
  if (!builderActive) return;
  setBuilderTool(builderTool);   // offenen Vorschlag übernehmen, Seitenleiste zu
  const start = { stage: 'sectors', collapsed: false, gym: getMapGymName(), sec0: builderLayout.sectors.length, mat0: builderLayout.mats.length };
  bTut = bTut && !bTut.frei ? start : { ...start, frei: true };
  bTutWerkzeug('sector');
  updateMapOnboarding();
}
export function bTutStart() {
  bTut = { stage: 'sectors', collapsed: false, gym: getMapGymName() };
  if (builderActive) bTutWerkzeug('sector');
  bTutRender();
  updateMapOnboarding();
}
export function bTutEnd() {
  bTut = null;
  document.getElementById('btut')?.remove();
  document.getElementById('mr-tut-hint')?.remove();
  mrTutHighlight(false);
  updateMapOnboarding();
}
export function bTutToggle() { if (bTut) { bTut.collapsed = !bTut.collapsed; bTutRender(); } }
export function bTutContent() {
  if (builderActive && (builderPanelOpen || builderTool === 'namen' || builderTool === 'pruefen')) return null;   // Seitenleiste offen: der Hinweis zum Benennen steht dort
  const L = builderLayout, nSec = L ? L.sectors.length - (bTut.sec0 || 0) : 0, nMat = L ? L.mats.length - (bTut.mat0 || 0) : 0;
  const drawing = !!(builderDraft && builderDraft.points.length);
  const btn = (onclick, label, primary) => `<button type="button" data-on-click="${onclick}" class="${primary ? 'bg-emerald-600 hover:bg-emerald-500 text-white font-bold' : 'bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold'} px-3 py-1.5 rounded-lg text-xs transition">${label}</button>`;
  const plan = builderActive && bTutMitPlan(), wand = builderTool === 'wand', frei = bTut.frei;
  const pruefen = 'Passt die Form? Dann „Übernehmen“. Sonst helfen die Regler.', weiter = 'Weiter Ecken antippen, dann „Form schließen“.';
  if (bTut.stage === 'sectors' && builderActive) {
    const matten = l => btn('bTutToMats()', l, nSec > 0);
    if (builderTool === 'cut') return { n: 1, title: 'Wände trennen', text: 'Zeichne eine Linie von Rand zu Rand, dann „Jetzt schneiden“.', actions: btn("bTutWerkzeug('sector')", 'Zurück', false) + (nSec > 0 ? matten('Weiter zu den Matten') : '') };
    if (drawing) return { n: 1, title: 'Wände nachzeichnen', text: wand ? pruefen : weiter };
    if (nSec > 0) return { n: 1, title: 'Weitere Wände', text: 'Weiter so. Hängen mehrere Wände zusammen, trennst du sie mit „Schneiden“. Namen gehen auch später im Menü.', actions: matten('Weiter zu den Matten') };
    const skip = frei ? matten('Überspringen') : '';
    if (wand) return { n: 1, title: 'Wände antippen', text: 'Tippe im Plan auf eine Wand. Die App schlägt die Form vor, sie wird ein Sektor deiner Halle.', actions: btn("setBuilderTool('sector')", 'Selbst zeichnen', false) + skip };
    return { n: 1, title: 'Wände nachzeichnen', text: builderTool === 'sector' ? 'Tippe die Ecken einer Wand nacheinander an, dann „Form schließen“. Sie wird ein Sektor deiner Halle.' : 'Wähle unten „Zeichnen“ und zeichne eine Wand nach.', actions: (plan ? btn("bTutWerkzeug('sector')", 'Zauberstab nehmen', false) : '') + skip };
  }
  if (bTut.stage === 'mats' && builderActive) {
    if (drawing) return { n: 2, title: 'Matten einzeichnen', text: wand ? pruefen : weiter };
    if (nMat <= 0 && !bTut.ohneMatten) return { n: 2, title: 'Matten einzeichnen', text: wand ? 'Tippe im Plan auf eine Mattenfläche. Unten wählst du Boulder- oder Klettermatte.' : 'Zeichne die Mattenflächen genauso nach. Unten wählst du, ob dort gebouldert oder geklettert wird.',
      actions: frei ? btn('bTutOhneMatten()', 'Überspringen', false) : btn('bTutSave()', 'Ohne Matten speichern', false) };
    if (!bTut.cornersSeen) return { n: 2, title: 'Nicht alles perfekt?', text: 'Kein Problem: Wähle unten „Bearbeiten“, tippe eine Form an und ziehe ihre Ecken zurecht. „Rückgängig“ oben links nimmt jeden Schritt zurück.',
      actions: (builderTool === 'edit' ? '' : btn('bTutCornersTry()', 'Ausprobieren', false)) + btn('bTutCornersSeen()', 'Verstanden', true) };
    if (frei) return { n: 2, title: 'Das war alles!', text: '„Fertig“ speichert deine Karte. Nur geübt? „Abbrechen“ im Menü verwirft alles, was du seit dem Öffnen geändert hast.', actions: btn('tutQuit()', 'Alles klar', true), last: true };
    return { n: 2, title: 'Weitere Matten', text: 'Zeichne weitere Matten ein oder speichere deine Hallenkarte.', actions: btn('bTutSave()', 'Hallenkarte speichern', true) };
  }
  if (bTut.stage === 'built' && !builderActive) return { n: 2, title: 'Deine Hallenkarte steht!', text: 'Nachbessern kannst du jederzeit: Stift unten rechts gedrückt halten.',
    actions: btn('bTutToRoute()', 'Weiter zur ersten Route', true) };
  if (bTut.stage === 'route' && !builderActive) {
    if (mapEditMode) return { n: 3, title: 'Erste Route setzen', text: 'Tippe auf der Karte an die Stelle, an der deine Route hängt.' };
    return { n: 3, title: 'Erste Route setzen', text: 'Deine Hallenkarte steht. Jetzt setzt du deine erste Route.', actions: btn(`onbAction('route', getMapGymName())`, 'Route setzen', true) };
  }
  if (bTut.stage === 'done' && !builderActive) {
    const share = onbCanShare(getMapGymName());
    return { n: 3, title: 'Geschafft – deine Halle ist digital!', text: share ? 'Setze weitere Routen, hake sie ab und verfolge deine Projekte. Teile die Halle mit deinen Freund*innen – dann müssen sie nicht selbst bauen.' : 'Setze weitere Routen, hake sie ab und verfolge deine Projekte.',
      actions: (share ? btn(`tutQuit(); onbAction('share', getMapGymName())`, 'Mit Freund*innen teilen', false) : '') + btn('tutQuit()', 'Fertig', true), last: true };
  }
  return null;
}
export function bTutRender() {
  if (bTut) tutSnapshot(false);   // Stand sichern (Fortsetzen nach Pause/Neuladen)
  let box = document.getElementById('btut');
  const c = bTut && currentTab === 'map' ? bTutContent() : null;
  if (!c) { box?.remove(); return; }
  if (!box) {
    box = document.createElement('div');
    box.id = 'btut';
    box.className = 'fixed z-[45] left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[26rem]';
    box.style.top = 'calc(0.75rem + env(safe-area-inset-top, 0px))';
    box.setAttribute('data-map-ui', '');
    document.body.appendChild(box);
  }
  box.style.top = `calc(${builderActive ? '4rem' : '0.75rem'} + env(safe-area-inset-top, 0px))`;   // Baumodus: unter „Menü“ und „Fertig“
  const stepLbl = c.last ? 'Tutorial' : `Schritt ${c.n} von ${bTut.frei ? 2 : 3}`;
  box.innerHTML = bTut.collapsed
    ? `<div class="flex justify-center"><button type="button" data-on-click="bTutToggle()" class="flex items-center gap-2 rounded-full bg-slate-800 border px-3.5 py-2 text-xs font-semibold text-slate-100 shadow-xl" style="border-color: rgb(var(--ac-500) / .5);">
            <span style="color: var(--accent)">Tutorial · ${stepLbl}</span><span class="text-slate-400">${onbIcon('chevron', 14)}</span></button></div>`
    : `<div class="rounded-2xl border bg-slate-800 p-3.5 space-y-1.5 shadow-2xl" style="border-color: rgb(var(--ac-500) / .5);">
            <div class="flex items-center justify-between gap-2">
              <p class="text-[10px] uppercase tracking-wider font-bold" style="color: var(--accent)">${stepLbl}</p>
              <button type="button" data-on-click="bTutToggle()" class="text-slate-400 hover:text-slate-200 rotate-180 transition" title="Einklappen" aria-label="Einklappen">${onbIcon('chevron', 16)}</button>
            </div>
            <p class="text-sm font-semibold text-slate-100">${c.title}</p>
            <p class="text-xs text-slate-300 leading-relaxed">${c.text}</p>
            <div class="flex items-center justify-between gap-2 pt-1.5">
              ${c.last ? '<span></span>' : `<span class="flex items-center gap-3">
                ${bTut.frei ? '' : '<button type="button" data-on-click="tutPause()" class="text-[11px] font-semibold text-slate-300 hover:text-slate-100 transition">Pausieren</button>'}
                <button type="button" data-on-click="tutQuit()" class="text-[11px] text-slate-500 hover:text-slate-300 transition">Tutorial beenden</button>
              </span>`}
              <div class="flex flex-wrap justify-end gap-2">${c.actions || ''}</div>
            </div>
          </div>`;
}
export function bTutToMats() {
  if (!bTut) return;
  bTut.stage = 'mats';
  bTut.collapsed = false;
  bTutWerkzeug('mat');
}
export function bTutOhneMatten() { if (bTut) { bTut.ohneMatten = true; bTutRender(); } }
export function bTutSave() { if (builderActive) builderSave(); }
export function bTutCornersTry() { if (builderActive) setBuilderTool('edit'); }
export function bTutCornersSeen() {
  if (!bTut) return;
  bTut.cornersSeen = true;
  if (builderActive && !bTut.frei && builderTool === 'edit') bTutWerkzeug('mat'); else bTutRender();
}
export function bTutToRoute() {
  if (!bTut) return;
  bTut.stage = 'route';
  bTut.collapsed = false;
  onbAction('route', getMapGymName());
  bTutRender();
}
// Baumodus gespeichert: weiter mit der ersten Route (die Gratulation „Deine Halle steht!“ bietet sie auch an)
export function bTutAfterSave() {
  if (!bTut || (bTut.stage !== 'sectors' && bTut.stage !== 'mats')) return;
  if (bTut.frei) { bTutEnd(); return; }
  bTut.stage = 'built';
  bTut.collapsed = false;
  bTutRender();
  celebrateWithConfetti();
}
// Routendialog: Grad und Grifffarbe hervorheben, kurzer Hinweis oben
export function mrTutHighlight(on) {
  ['mr-level', 'mr-hold-color'].forEach(id => {
    const el = document.getElementById(id)?.parentElement;
    if (!el) return;
    el.style.outline = on ? '2px solid var(--accent)' : '';
    el.style.outlineOffset = on ? '5px' : '';
    el.style.borderRadius = on ? '0.5rem' : '';
  });
}
export function bTutRouteModal(isNew) {
  document.getElementById('mr-tut-hint')?.remove();
  const on = !!(bTut && bTut.stage === 'route' && isNew);
  mrTutHighlight(on);
  if (!on) return;
  const hint = document.createElement('div');
  hint.id = 'mr-tut-hint';
  hint.className = 'rounded-xl border p-3 space-y-1';
  hint.style.cssText = 'border-color: rgb(var(--ac-500) / .45); background: rgb(var(--ac-500) / .08);';
  hint.innerHTML = `<p class="text-[10px] uppercase tracking-wider font-bold" style="color: var(--accent)">Schritt 3 von 3</p>
        <p class="text-xs text-slate-300 leading-relaxed">Wähle Schwierigkeitsgrad und Grifffarbe – alles andere ist optional. Dann speichern.</p>`;
  document.getElementById('map-route-form')?.prepend(hint);
}
export function bTutRouteSaved() {
  document.getElementById('mr-tut-hint')?.remove();
  mrTutHighlight(false);
  if (!bTut || bTut.stage !== 'route') return;
  // Ende des Tutorials: derselbe Glückwunsch samt „Gemeinsam bouldern“ wie beim Abschluss der Checkliste
  const gym = getMapGymName();
  onboardingState.setupSeen[gym] = 'done';
  saveOnboarding();
  tutQuit();
  onbCongrats({ title: 'Halle eingerichtet!', sub: `„${gym}“`, crewGym: gym,
    text: 'Karte gebaut, erste Route gesetzt – ab jetzt hakst du Routen ab, verfolgst Projekte und siehst deine Statistik pro Wand.' });
}


export function renderHomeOnboarding() {
  const box = document.getElementById('home-onboarding');
  if (!box) return;
  let html = '';
  // Eigene Sichtbarkeit (nicht data-user-home-only, das würde die leere Karte wieder einblenden): nur in der Nutzer*innen-Ansicht
  const paused = tutPaused();
  if (partnerUiRole !== 'user') html = '';
  else if (paused) html = tutResumeCardHtml(paused);
  else if (!Object.keys(scales).length) html = onbStartHtml();
  else {
    onbCheckSetupDone();
    const gym = onbHomeGym();
    if (gym) html = `<div class="rounded-2xl border p-4" style="border-color: rgb(var(--ac-500) / .4); background: rgb(var(--ac-500) / .06);">${onbChecklistHtml(gym)}</div>`;
    else {
      const crew = onbCrewGym();
      const parts = [crew ? onbCrewInfoHtml(crew) : '', expVisible() ? expHtml() : ''].filter(Boolean);
      html = parts.length ? `<div class="space-y-3">${parts.join('')}</div>` : '';
    }
  }
  box.innerHTML = html;
  box.classList.toggle('hidden', !html);
}

// Hallenkarte: leere Karte mit echten Knöpfen statt reinem Text
export function updateMapEmptyState(gym) {
  const body = document.getElementById('map-no-plan-body');
  if (!body) return;
  if (!Object.keys(scales).length) { body.innerHTML = `<div data-map-ui class="pointer-events-auto w-full max-w-xs">${onbStartHtml()}</div>`; return; }
  const can = gym && scales[gym] && canEditPartnerGym(gym);
  const g = escapeHtmlText(gym || '');
  body.innerHTML = `<span class="text-3xl block">🗺️</span>
        <p class="font-semibold text-slate-300">Noch keine Hallenkarte</p>
        ${can ? `<div data-map-ui class="pointer-events-auto flex flex-col gap-2 pt-1 w-full max-w-[14rem]">
            <button type="button" data-gym="${g}" data-on-click="event.stopPropagation(); onbAction('build', this.dataset.gym)" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 rounded-xl text-sm transition">🏗️ Halle nachbauen</button>
            <button type="button" data-gym="${g}" data-on-click="event.stopPropagation(); onbAction('plan', this.dataset.gym)" class="bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold py-2 rounded-xl text-xs transition">Hallenplan als Vorlage hochladen</button>
          </div>` : '<p>Für diese Halle gibt es noch keine Karte.</p>'}`;
}

// Hallenkarte: kleine Leiste „Halle einrichten · 2 von 5“ oben in der Mitte, klappt die Checkliste auf
export function updateMapOnboarding() {
  const box = document.getElementById('map-onboarding');
  if (!box) return;
  const gym = getMapGymName();
  const paused = currentTab === 'map' && !builderActive && !mapEditMode && !mapSessionView && !mapHeatView ? tutPaused() : null;
  if (paused) {
    box.classList.remove('hidden');
    box.innerHTML = `<div class="flex justify-center"><button type="button" data-on-click="tutResume()" class="flex items-center gap-2 rounded-full bg-slate-800 border px-3.5 py-2 text-xs font-semibold text-slate-100 shadow-xl" style="border-color: rgb(var(--ac-500) / .5);">
            <span style="color: var(--accent)">${onbIcon('map', 14)}</span><span>Tutorial fortsetzen</span></button></div>`;
    return;
  }
  const show = currentTab === 'map' && !builderActive && !mapEditMode && !mapSessionView && !mapHeatView && !bTut && onbNeedsSetup(gym);
  box.classList.toggle('hidden', !show);
  if (!show) { box.innerHTML = ''; return; }
  const steps = onbSteps(gym), done = steps.filter(s => s.done).length;
  box.innerHTML = `<div class="flex flex-col items-center gap-2">
          <button type="button" data-on-click="toggleMapOnb()" aria-expanded="${mapOnbOpen}" class="flex items-center gap-2 rounded-full bg-slate-800 border px-3.5 py-2 text-xs font-semibold text-slate-100 shadow-xl" style="border-color: rgb(var(--ac-500) / .5);">
            <span>🏗️</span><span>Halle einrichten</span><span class="tabular-nums text-emerald-400">${done}/${steps.length}</span><span class="text-slate-500">${mapOnbOpen ? '▴' : '▾'}</span>
          </button>
          ${mapOnbOpen ? `<div class="w-[min(20rem,calc(100vw-7rem))] rounded-2xl border border-slate-600 bg-slate-800 p-3.5 shadow-2xl">${onbChecklistHtml(gym)}</div>` : ''}
        </div>`;
}
export function toggleMapOnb() { assignMapOnbOpen(!mapOnbOpen); updateMapOnboarding(); }
export function toggleOnbCrew() { assignOnbCrewOpen(!onbCrewOpen); renderHomeOnboarding(); updateMapEmptyState(getMapGymName()); }

export function onbGoToGym(gym) {
  if (getMapGymName() === gym && currentTab === 'map') return;
  const changed = getMapGymName() !== gym;
  assignPendingMapGym(gym);
  initMapGymDropdown();
  populateFilterLevelDropdowns();
  switchView('map');
  if (changed) onMapGymChange();
}
export function onbAction(key, gym) {
  if (!gym || !scales[gym]) return;
  assignMapOnbOpen(false);
  if (key === 'plan') {
    openCustomScaleModal(gym);
    setTimeout(() => document.getElementById('cs-plan-label')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
    return;
  }
  if (key === 'share') { openGymShareModal(gym); return; }
  onbGoToGym(gym);
  if (key === 'build') openMapBuilder();
  else if (key === 'route') startRouteEditMode();
  updateMapOnboarding();
}
export function onbDismiss(gym) {
  onboardingState.dismissed[gym] = true;
  saveOnboarding();
  assignMapOnbOpen(false);
  renderHomeOnboarding();
  updateMapOnboarding();
}
export function onbAddFriend() {
  if (currentTab !== 'home') switchView('home');
  openFriendsListModal();
  document.getElementById('add-friend-input')?.focus();
}

// Nach dem ersten „Fertig“ im Baumodus: Gratulation, erste Route und Teilen anbieten
export let onbBuiltGym = null;
export function onbAfterFirstBuild(gym) {
  onbBuiltGym = gym;
  const share = onbCanShare(gym);
  document.getElementById('obm-text').innerText = share
    ? 'Als Nächstes: Setze deine erste Route. Und teile die Halle mit deinen Freund*innen – dann müssen sie nicht selbst bauen.'
    : 'Als Nächstes: Setze deine erste Route.';
  document.getElementById('obm-share').classList.toggle('hidden', !share);
  openModal('onb-built-modal');
  celebrateWithConfetti();
}
export function onbBuiltAction(key) {
  closeModal('onb-built-modal');
  if (onbBuiltGym) onbAction(key, onbBuiltGym);
}

// ---------- GLÜCKWUNSCH beim Abschluss einer Liste (Einrichtung, Nächste Schritte) ----------
// Liegt gerade ein anderes Fenster offen (z. B. Routendialog), kommt der Glückwunsch, sobald es geschlossen wird (closeModal).
export function onbCongrats(c) {
  if (document.querySelector('[id$="-modal"].flex')) { assignOnbCongratsPending(c); return; }
  assignOnbCongratsPending(null);
  document.getElementById('occ-title').innerText = c.title;
  const sub = document.getElementById('occ-sub');
  sub.innerText = c.sub || '';
  sub.classList.toggle('hidden', !c.sub);
  document.getElementById('occ-text').innerText = c.text;
  // Nach der Einrichtung: Info „Gemeinsam bouldern“ gleich im selben Fenster
  const crew = onbCrewShareable(c.crewGym) ? c.crewGym : null;
  const box = document.getElementById('occ-crew');
  box.innerHTML = crew ? onbCrewInfoBody(crew, true) : '';
  box.classList.toggle('hidden', !crew);
  assignOnbCongratsCrew(!!crew);
  openModal('onb-congrats-modal');
  celebrateWithConfetti();
}
// Wer die Info im Fenster gesehen hat, braucht die Karte auf der Startseite nicht mehr
export function onbCongratsClose() {
  closeModal('onb-congrats-modal');
  if (onbCongratsCrew) { assignOnbCongratsCrew(false); onbCrewHide(); }
}
// Einrichtung abgeschlossen: nur für Hallen, deren Checkliste auch angezeigt wurde (ältere Hallen bleiben ruhig)
export function onbCheckSetupDone() {
  Object.keys(onboardingState.setupSeen).forEach(gym => {
    if (onboardingState.setupSeen[gym] !== 'open' || !scales[gym]) return;
    if (onbSteps(gym).some(s => !s.done && !s.optional)) return;
    onboardingState.setupSeen[gym] = 'done';
    saveOnboarding();
    if (bTut) return;   // im Baumodus-Tutorial gratuliert bTutRouteSaved
    onbCongrats({ title: 'Halle eingerichtet!', sub: `„${gym}“`, crewGym: gym,
      text: 'Karte gebaut, erste Route gesetzt – ab jetzt hakst du Routen ab, verfolgst Projekte und siehst deine Statistik pro Wand.' });
  });
}

// ---------- GEMEINSAM BOULDERN: Info-Karte nach der Einrichtung ----------
// Keine Checkliste, sondern ein Hinweis mit Möglichkeiten (Link teilen, vernetzen, Community gründen); mit ✕ bzw. „Verstanden“ weg.
// Halle eingerichtet und teilbar (eigene, nicht geteilte Halle, angemeldet)
export function onbCrewShareable(g) {
  return !!(currentAuthUser && partnerUiRole === 'user' && g && onbCanShare(g) && onbSteps(g).every(s => s.done || s.optional));
}
// Startseiten-Karte: zusätzlich nicht ausgeblendet. Das Pop-up nach der Einrichtung kommt unabhängig davon (je Halle ein Ereignis)
export function onbCrewOk(g) { return !onboardingState.crewInfoHidden && onbCrewShareable(g); }
export function onbCrewGym() { return [homeGym, getMapGymName(), ...Object.keys(scales)].find(onbCrewOk) || null; }
// Kopf und Möglichkeiten – auf der Startseite als Karte, nach der Einrichtung im Glückwunsch-Fenster (dort schließt jede Aktion erst das Fenster)
export function onbCrewInfoBody(gym, inPopup) {
  const g = escapeHtmlText(gym);
  const pre = inPopup ? 'onbCongratsClose(); ' : '';
  const row = (icon, title, text, action, label) => `<li class="flex items-start gap-3 py-2.5">
          <span class="mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 bg-slate-900/70 text-slate-300">${onbIcon(icon, 16)}</span>
          <span class="flex-1 min-w-0">
            <span class="block text-xs font-semibold text-slate-200">${title}</span>
            <span class="block text-[11px] text-slate-400 leading-snug">${text}</span>
            <button type="button" data-gym="${g}" data-on-click="event.stopPropagation(); ${pre}${action}" class="mt-1.5 text-[11px] font-semibold transition hover:opacity-80" style="color: var(--accent)">${label} ›</button>
          </span>
        </li>`;
  return `<div class="space-y-1.5">
            <div class="flex items-center gap-2.5">
              <span class="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0" style="background: rgb(var(--ac-500) / .14); color: var(--accent);">${onbIcon('users', 16)}</span>
              <h3 class="text-sm font-bold text-slate-100">Mach deine Halle zur Community-Halle!</h3>
            </div>
            <p class="text-xs text-slate-400 leading-relaxed">In einer Community pflegt ihr eure Halle gemeinsam: neue Routen setzen, abgeschraubte entfernen, die Karte aktuell halten. Lade deine Freund*innen zu Boulderlytics ein und teilt euch die Arbeit.</p>
          </div>
          <ul class="${inPopup ? '' : 'mx-4 '}divide-y divide-slate-700/50 border-t border-slate-700/50">
            ${row('userPlus', 'Freund*innen einladen', 'Noch nicht bei Boulderlytics? Schick deinen persönlichen Link – wer sich anmeldet, ist direkt mit dir vernetzt.', 'openFriendInviteModal()', 'Link teilen')}
            ${row('users', 'Mit Freund*innen vernetzen', 'Schon ein Profil? Such sie über ihren Benutzernamen.', 'onbAddFriend()', 'Freund*in suchen')}
            ${row('map', 'Community für diese Halle gründen', 'Lade deine Freund*innen direkt in die Halle ein – wer mag, bekommt Rechte zum Mitbauen und Routensetzen, alle haken ab. Weitere Leute kommen später auch per Link dazu.', 'onbCreateCommunity(this.dataset.gym)', 'Community gründen')}
          </ul>`;
}
export function onbCrewInfoHtml(gym) {
  const body = onbCrewInfoBody(gym, false).replace('<div class="space-y-1.5">', '<div class="p-4 pr-12 space-y-1.5">');
  return `<div class="kasten-flaeche relative">
          <button type="button" data-on-click="onbCrewHide()" aria-label="Ausblenden" title="Ausblenden" class="absolute top-2 right-2 w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-slate-700 transition">${onbIcon('x', 16)}</button>
          ${body}
          <div class="px-4 pb-3 pt-1 flex justify-end">
            <button type="button" data-on-click="onbCrewHide()" class="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-xs font-semibold text-slate-200 transition">Verstanden</button>
          </div>
        </div>`;
}
export function onbCrewHide() { onboardingState.crewInfoHidden = true; saveOnboarding(); renderHomeOnboarding(); }
export function onbCreateCommunity(gym) {
  openCommunitiesModal('list');
  cmShow('create');
  if (cmDraft && communityEligibleGyms().includes(gym)) {
    cmDraft.gymMode = 'existing';
    cmDraft.gymId = String(scales[gym].db_id);
    renderCommunitiesModal();
  }
}

// ---------- NÄCHSTE SCHRITTE: Ziel, Session, Projekt ----------
// Für alle mit einer nutzbaren Hallenkarte (selbst gebaut, Community oder Partnerhalle), sobald keine Einrichtungs-Checkliste mehr offen ist.
// Fortschritt aus den Daten; lokal gemerkt werden nur gesehen, letzter Stand, ausgeblendet und abgeschlossen.
// Klappt beim ersten Mal und nach jedem neu erledigten Schritt von selbst auf.
export let expTip = false;   // Hinweis „Projekt starten“ auf der Hallenkarte
export function expState() { return onboardingState.explore || (onboardingState.explore = {}); }
// Halle mit Karte und Routen – bevorzugt Heimhalle bzw. die gerade gewählte
export function expGym() {
  const ok = g => g && scales[g] && layoutHasShapes(mapLayouts[g]) && mapRoutes.some(r => r.gymName === g && !r.archivedAt);
  return [homeGym, getMapGymName(), ...Object.keys(scales)].find(ok) || null;
}
export function expSteps() {
  return [
    { key: 'goal', label: 'Ziel festlegen', btn: 'Ziel setzen', done: goals.length > 0,
      text: 'Nächster Grad, Flash-Quote oder regelmäßig bouldern – unter „Training“ siehst du, wie nah du dran bist.' },
    { key: 'session', label: 'Session anlegen', btn: 'Starten', done: sessions.length > 0 || !!loadActiveSession(),
      text: 'Starte die Session beim Hallenbesuch – Startzeit und Dauer laufen automatisch mit.',
      extra: fn => `<button type="button" data-on-click="event.stopPropagation(); ${fn}('session-log')" class="mt-1 text-[11px] font-semibold transition hover:opacity-80" style="color: var(--accent)">Vergangene Session nachtragen ›</button>` },
    { key: 'project', label: 'Projekt starten', btn: 'Zur Karte',
      done: projects.length > 0 || mapRoutes.concat(archivedRoutes).some(r => r.interaction?.status === 'project' || r.interaction?.projectAt),
      text: 'Eine Route, an der du dranbleiben willst? Setz sie auf der Hallenkarte auf „🎯 Projekt“ – Versuche und Tage zählen mit.' }
  ];
}
export function expVisible() {
  const st = expState();
  if (partnerUiRole !== 'user' || st.dismissed || st.finished || !expGym()) return false;
  // Wer alles schon kennt und die Liste nie gesehen hat (ältere Konten), bekommt sie gar nicht erst
  return st.seen || expSteps().some(s => !s.done);
}
export function expHtml() {
  const st = expState(), steps = expSteps();
  const done = steps.filter(s => s.done).length, next = steps.find(s => !s.done);
  if (!st.seen || (st.lastDone ?? done) < done) assignExpOpen(true);
  if (!st.seen || st.lastDone !== done) { st.seen = true; st.lastDone = done; saveOnboarding(); }
  const box = inner => `<div class="kasten-flaeche" style="border-color: rgb(var(--ac-500) / .4);">${inner}</div>`;
  if (!next) {
    st.finished = true;
    saveOnboarding();
    onbCongrats({ title: 'Alles entdeckt!',
      text: 'Ziel gesetzt, Session angelegt, Projekt gestartet – du kennst jetzt die wichtigsten Werkzeuge. Alles davon findest du jederzeit unter „Training“.' });
    return '';
  }
  const rows = expRowsHtml(steps);
  return box(`<button type="button" data-on-click="expToggle()" aria-expanded="${expOpen}" class="w-full flex items-center gap-2.5 px-4 py-3 text-left">
          <span class="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 text-base" style="background: rgb(var(--ac-500) / .14);">🧭</span>
          <span class="flex-1 min-w-0">
            <span class="block text-sm font-bold text-slate-100 leading-tight">Nächste Schritte</span>
            ${expOpen ? '' : `<span class="block text-[11px] text-slate-400 leading-snug mt-0.5">${next.label}</span>`}
          </span>
          <span class="text-[11px] font-semibold text-emerald-400 tabular-nums flex-shrink-0">${done}/${steps.length}</span>
          <span class="flex-shrink-0 text-slate-500 transition-transform ${expOpen ? 'rotate-180' : ''}">${onbIcon('chevron', 16)}</span>
        </button>
        ${expOpen ? `<div class="px-4 pb-3 space-y-1">
          <div class="h-1.5 rounded-full bg-slate-700/70"><div class="h-full rounded-full" style="width:${(done / steps.length * 100).toFixed(0)}%;background:var(--accent)"></div></div>
          <ul class="divide-y divide-slate-700/40">${rows}</ul>
          <div class="flex justify-end pt-1"><button type="button" data-on-click="event.stopPropagation(); expDismiss()" class="text-[11px] text-slate-500 hover:text-slate-300 transition">Ausblenden</button></div>
        </div>` : ''}`);
}
// Zeilen der Liste – Karte (expAction) und Fenster (nextStepsAction) teilen sich dasselbe Markup
export function expRowsHtml(steps, fn = 'expAction') {
  const next = steps.find(s => !s.done);
  return steps.map(s => `<li class="flex items-start gap-2.5 py-2.5">
          <span class="mt-0.5 w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 ${s.done ? 'bg-emerald-600 text-white' : 'border-2 border-slate-600'}">${s.done ? ONB_CHECK_SVG : ''}</span>
          <span class="flex-1 min-w-0">
            <span class="block text-xs font-semibold leading-snug ${s.done ? 'text-slate-500 line-through' : 'text-slate-200'}">${s.label}</span>
            ${s.done ? '' : `<span class="block text-[11px] text-slate-400 leading-snug mt-0.5">${s.text}</span>${s.extra ? s.extra(fn) : ''}`}
          </span>
          ${s.done ? '' : `<button type="button" data-on-click="event.stopPropagation(); ${fn}('${s.key}')"
              class="flex-shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${s === next ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-slate-700 hover:bg-slate-600 text-slate-200'}">${s.btn}</button>`}
        </li>`).join('');
}

// Fenster „Nächste Schritte“: einmal pro App-Start, bis alles erledigt ist; „Später“ = frühestens morgen wieder,
// „Nicht mehr fragen“ = nie wieder (beides im Konto gemerkt, privacySettings.nextSteps). Die Karte auf der Startseite bleibt davon unberührt.
export let nextStepsShownThisSession = false;
export function maybeShowNextStepsPrompt() {
  if (!currentAuthUser || nextStepsShownThisSession || partnerUiRole !== 'user') return;
  const ns = privacySettings?.nextSteps || {};
  if (ns.never || (ns.snoozeUntil && Date.parse(ns.snoozeUntil) > Date.now())) return;
  if (csTut || bTut || tutPaused() || onbHomeGym() || !expVisible() || expSteps().every(s => s.done)) return;
  if (document.querySelector('[id$="-modal"].flex')) return;   // kein Fenster über ein anderes legen (z. B. Begrüßung, Einladung)
  nextStepsShownThisSession = true;
  document.getElementById('next-steps-list').innerHTML = expRowsHtml(expSteps(), 'nextStepsAction');
  openModal('next-steps-modal');
}
export function nextStepsSave(patch) {
  assignPrivacySettings({ ...privacySettings, nextSteps: { ...(privacySettings.nextSteps || {}), ...patch } });
  persistPrivacySettings();
}
export function nextStepsLater() {
  const t = new Date(); t.setHours(0, 0, 0, 0); t.setDate(t.getDate() + 1);   // frühestens morgen
  closeModal('next-steps-modal');
  nextStepsSave({ snoozeUntil: t.toISOString() });
}
export function nextStepsNever() {
  closeModal('next-steps-modal');
  nextStepsSave({ never: true });
}
// Direkt loslegen zählt wie „später“: heute nicht noch einmal fragen
export function nextStepsAction(key) {
  nextStepsLater();
  expAction(key);
}

export function expToggle() { assignExpOpen(!expOpen); renderHomeOnboarding(); }
export function expDismiss() { expState().dismissed = true; saveOnboarding(); assignExpOpen(false); renderHomeOnboarding(); }
export function expAction(key) {
  if (key === 'goal') { openLogbook('goals'); openGoalModal(); }
  else if (key === 'session') openSessionStart();
  else if (key === 'session-log') openSessionModal();
  else if (key === 'project') {
    const gym = expGym();
    if (!gym) return;
    expTip = true;
    onbGoToGym(gym);
    expTipRender();
  }
}
export function expTipRender() {
  let box = document.getElementById('exptip');
  if (expTip && expSteps()[2].done) expTip = false;
  if (!expTip || currentTab !== 'map' || builderActive || mapEditMode || ptTip) { box?.remove(); return; }
  if (!box) {
    box = document.createElement('div');
    box.id = 'exptip';
    box.className = 'fixed z-[46] left-3 right-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[26rem]';
    box.style.top = 'calc(0.75rem + env(safe-area-inset-top, 0px))';
    box.setAttribute('data-map-ui', '');
    document.body.appendChild(box);
  }
  box.innerHTML = `<div class="rounded-2xl border bg-slate-800 p-3.5 space-y-1.5 shadow-2xl" style="border-color: rgb(var(--ac-500) / .5);">
          <p class="text-sm font-semibold text-slate-100">Projekt starten</p>
          <p class="text-xs text-slate-300 leading-relaxed">Tippe auf eine Route, an der du dranbleiben willst, und wähle als Status „🎯 Projekt“. Deine Projekte findest du danach unter „Training“.</p>
          <div class="flex justify-end pt-1.5">
            <button type="button" data-on-click="expTipClose()" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-1.5 rounded-lg text-xs transition">Verstanden</button>
          </div>
        </div>`;
}

// ---------- Startseite: Begrüßung mit Inhalt, „Dein Fokus“, „Heute in deiner Halle“ (Entwurf 23.12.2026) ----------
// Was Robo einmal am Tag sagt
export function homeRoboGruss() {
  // Neue Routen gehen vor (Nutzer*in 28.12.2026); je Tag ein anderer Satz, höchstens ~60 Zeichen
  const gym = homeHalleJetzt(), n = gym ? homeNeueRouten(gym).fresh.length : 0;
  if (!n) return homeSessionLine();
  if (n === 1) return 'Eine neue Route hängt. Check sie mal aus!';
  return [`Check mal aus, was es Neues gibt: ${n} Routen!`, `Coole neue Routen! ${n} warten auf dich.`, `Frisch geschraubt: ${n} neue Routen. Lust?`][new Date().getDate() % 3];
}
// Begrüßungszeile aus der letzten Session: mit Tops, sonst ein freundlicher Gruß; ohne Session null
export function homeSessionLine() {
  const list = sessions.filter(s => s.date && !s.hiddenInStats);
  if (!list.length) return null;
  const last = list.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  const day = String(last.date).slice(0, 10);
  const days = Math.round((Date.parse(todayLocalIso() + 'T12:00:00') - Date.parse(day + 'T12:00:00')) / 864e5);
  const tops = mapRoutes.concat(archivedRoutes).filter(r => goalIsTop(r.interaction?.status) && r.interaction?.toppedAt && isoLocalDate(r.interaction.toppedAt) === day);
  const fl = tops.filter(r => r.interaction.status === 'flashed').length;
  const topTxt = tops.length ? `${tops.length} ${tops.length === 1 ? 'Top' : 'Tops'}${fl ? `, ${fl} ${fl === 1 ? 'Flash' : 'Flashes'}` : ''}` : '';
  if (days <= 0) return tops.length ? `Starke Session heute: ${topTxt}.` : 'Heute schon an der Wand gewesen. Stark!';
  if (days === 1) return tops.length ? `Gute Session gestern: ${topTxt}.` : 'Gestern klettern gewesen. Stabil!';
  // Kein „schön, dass …“ (klingt nach Mutter am Sonntag, Nutzer*in 26.12.2026). Nie die Zeit seit der letzten Session nennen: klingt nach Vorwurf (Nutzer*in 25.12.2026)
  return tops.length && days < 14 ? `Letztes Mal: ${topTxt}. Bereit für mehr?` : 'Bereit, wenn du es bist.';
}

// ---------- Deine Highlights (Nutzer*in 23.12.2026): was du zuletzt geschafft hast, vor „Dein Fokus“ ----------
// Nicht nur zeigen, was noch fehlt, sondern präsent machen, was schon geleistet ist: letzte 14 Tage
export const HOME_HL_DAYS = 14;
export let homeHlCh = { uid: null, loading: false, list: [] };   // abgeschlossene Challenges (einmal je Anmeldung geladen)
export function homeHlLoadChallenges() {
  const uid = currentAuthUser?.id || null;
  if (!uid || homeHlCh.uid === uid || homeHlCh.loading) return;
  homeHlCh.loading = true;
  chFetchParticipations().then(({ data, error }) => {
    homeHlCh.list = error ? [] : (data || []).filter(x => x.challenge && x.completed_at);
    homeHlCh.uid = uid;
  }).catch(() => { homeHlCh.uid = uid; }).finally(() => { homeHlCh.loading = false; renderHomeHighlights(); });
}
export function homeHighlightItems() {
  const since = Date.now() - HOME_HL_DAYS * 864e5;
  const items = [];
  const seen = new Set();
  const all = mapRoutes.concat(archivedRoutes).filter(r => { const k = String(r.id); if (seen.has(k)) return false; seen.add(k); return true; });
  const sends = all.filter(r => goalIsTop(r.interaction?.status) && !r.interaction?.hiddenInStats && goalTopTs(r) >= since);
  // Projekte geknackt: Top mit vorherigem Projektstart
  const cracked = sends.filter(r => r.interaction.projectAt && Date.parse(r.interaction.projectAt) < goalTopTs(r));
  cracked.forEach(r => {
    items.push({ ts: goalTopTs(r), status: 'project', label: 'Projekt geknackt', route: r,
      open: `openMapInteractionModal('${r.id}')` });
  });
  // die schwersten übrigen Durchstiege (bis zu 3), Flash in Gold
  const rest = sends.filter(r => !cracked.includes(r))
    .sort((a, b) => (routeGradeValue(b.gymName, b) || 0) - (routeGradeValue(a.gymName, a) || 0) || goalTopTs(b) - goalTopTs(a)).slice(0, 3);
  rest.forEach(r => {
    const fl = r.interaction.status === 'flashed';
    items.push({ ts: goalTopTs(r), status: fl ? 'flashed' : 'topped', label: fl ? 'Flash' : 'Durchstiegen', route: r,
      open: `openMapInteractionModal('${r.id}')` });
  });
  // erreichte Ziele
  (goals || []).forEach(g => {
    // Next Level: jede geschaffte Stufe (1 → 5 → 10) einzeln; Zeitpunkt = Top der 1./5./10. Route seit dem Start
    if (g.type === 'next_level' && !goalNotStarted(g)) {
      const ev = goalEval(g), top = g.achievedAt ? GOAL_NL_STEPS[GOAL_NL_STEPS.length - 1] : goalNlNeed(g);
      GOAL_NL_STEPS.filter(s => s <= (ev.n || 0) && (s < top || (g.achievedAt && s === top))).forEach(s => {
        const t = goalTopTs(ev.tops[s - 1]);
        if (t >= since) items.push({ ts: t, color: '#22d3ee', neon: true, icon: GOAL_TYPES.next_level.icon,
          label: s === top ? 'Ziel erreicht' : 'Ziel-Stufe geschafft', text: `Next Level ${g.grade || ''} · ${s} ${s === 1 ? 'Route' : 'Routen'}`,
          open: `homeFocusOpen('goal', ${jsAttrArg(String(g.id))})` });
      });
      return;
    }
    const t = g.achievedAt ? Date.parse(g.achievedAt) : 0;
    if (t >= since) items.push({ ts: t, color: goalNeon(g) ? '#22d3ee' : goalColor(g), neon: goalNeon(g), icon: GOAL_TYPES[g.type]?.icon || '🎯',
      label: 'Ziel erreicht', text: goalTitle(g), open: `homeFocusOpen('goal', '${escapeHtmlText(String(g.id))}')` });
  });
  // abgeschlossene Challenges
  homeHlCh.list.forEach(x => {
    const t = Date.parse(x.completed_at);
    if (t >= since) items.push({ ts: t, color: 'var(--chal)', icon: '🏅', label: 'Challenge geschafft', text: x.challenge.title || 'Challenge', open: `homeFocusOpen('challenge', ${jsAttrArg(String(x.challenge.id))})` });
  });
  // gesetzte Routen in geteilten Hallen (Community/Partner), je Halle eine Karte
  const me = currentAuthUser?.id;
  const sinceIso = isoLocalDate(new Date(since).toISOString());
  const setByGym = new Map();
  mapRoutes.filter(r => me && r.createdBy === me && r.setDate && String(r.setDate).slice(0, 10) >= sinceIso && (scales[r.gymName]?.isCommunity || scales[r.gymName]?.isPartner))
    .forEach(r => { const a = setByGym.get(r.gymName) || []; a.push(r); setByGym.set(r.gymName, a); });
  setByGym.forEach(list => {
    const ts = Math.max(...list.map(r => Date.parse(String(r.setDate).slice(0, 10) + 'T12:00:00')));
    items.push({ ts, color: 'var(--accent)', icon: '🔧', label: list.length === 1 ? 'Route gesetzt' : `${list.length} Routen gesetzt`, open: '' });
  });
  // letzte Session
  const lastS = goalSessionsBetween(since, Date.now()).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  if (lastS) {
    items.push({ ts: Date.parse(String(lastS.date).slice(0, 10) + 'T' + (lastS.time || '12:00')), color: 'var(--accent)', icon: '📅', label: 'Session', open: "openLogbook('entries')" });
  }
  return { items: items.sort((a, b) => b.ts - a.ts), sends };
}
export function renderHomeHighlights() {
  const box = document.getElementById('home-highlights'), zahlen = document.getElementById('home-wochen');
  if (!box || !zahlen) return;
  if (!homeKachelnAn()) { [box, zahlen].forEach(b => { b.classList.add('hidden'); b.innerHTML = ''; }); return; }
  homeHlLoadChallenges();
  const { items, sends } = homeHighlightItems();
  const since = Date.now() - HOME_HL_DAYS * 864e5;
  const sess = goalSessionsBetween(since, Date.now()).length;
  box.classList.remove('hidden');
  zahlen.classList.toggle('hidden', !sends.length && !sess);
  // Eine ruhige Zeile je Schritt (28.12.2026): links ein Kreis (Routenpunkt mit Statuszeichen bzw. Symbol), ein Name, rechts die Zeit – sonst nichts
  const rows = items.slice(0, 3).map(x => {
    const name = x.route ? ownProjectName(x.route) || x.route.sectorName || routeDisplayName(x.route) : x.text || x.label;
    const kreis = x.route ? homePunktHtml(x.route, true) + pinStatusMarkHtml(x.status)
      : `<span class="home-punkt gross leer ico-cur${x.neon ? ' neon-ico' : ''}" style="color:${x.color}">${x.icon}</span>`;
    const inner = `<span class="hl-kreis" title="${escapeHtmlText(x.label)}">${kreis}</span>
        <span class="flex-1 min-w-0 truncate text-sm font-semibold text-slate-100">${escapeHtmlText(name)}</span>
        <span class="home-zeit">${escapeHtmlText(formatRelativeTime(x.ts))}</span>`;
    return x.open ? `<button type="button" data-on-click="${x.open}" class="zeile">${inner}</button>` : `<div class="zeile">${inner}</div>`;
  }).join('');
  box.innerHTML = `<div class="home-kopf">
        <h3 class="home-titel">Letzte Schritte</h3>
        <button type="button" data-on-click="openLogbook('entries')" class="home-alle">Alle ›</button>
      </div>${rows ? `<div class="home-schritte">${rows}</div>` : '<p class="py-2 text-sm text-slate-400">Noch nichts in den letzten 2 Wochen – der nächste Top kommt bestimmt! 💪</p>'}`;
  const fl = sends.filter(r => r.interaction.status === 'flashed').length;
  const zahl = (n, l, ico) => `<span title="${l}"><b>${n}</b><i aria-hidden="true">${ico}</i><small class="sr-only">${l}</small></span>`;   // Zeichen statt Wort (Nutzer*in 31.12.2026)
  zahlen.innerHTML = `<div class="home-kopf">
        <h3 class="home-titel">Letzte 2 Wochen</h3>
        <button type="button" data-on-click="openLogbook('entries')" class="home-alle">Training ›</button>
      </div>
      <div class="home-zahlen">${zahl(sends.length, sends.length === 1 ? 'Top' : 'Tops', '🏆')}${zahl(fl, fl === 1 ? 'Flash' : 'Flashes', '⚡')}${zahl(sess, sess === 1 ? 'Session' : 'Sessions', '📅')}</div>`;
}

// Fortschrittsring (SVG): frac 0…1 oder null (ohne Bogen), Farbe als CSS-Wert; neon = Verlauf wie Next Level
export function homeRingHtml(frac, color, label, neon, idx, faint) {
  const C = 94.25, off = frac == null ? C : C * (1 - Math.max(0, Math.min(1, frac)));
  const gid = `hf-neon-${idx}`;
  const stroke = neon ? `url(#${gid})` : color;
  return `<span class="hf-ring"><svg viewBox="0 0 36 36" aria-hidden="true">${neon ? `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a3e635"/><stop offset=".5" stop-color="#22d3ee"/><stop offset="1" stop-color="#e879f9"/></linearGradient></defs>` : ''}
      <circle class="hf-ring-bg" cx="18" cy="18" r="15" fill="none" stroke-width="3.5"/>
      <circle cx="18" cy="18" r="15" fill="none" stroke="${stroke}"${faint ? ' opacity=".45"' : ''} stroke-width="3.5" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${off.toFixed(1)}"/></svg>
    <span class="hf-ring-lbl">${label}</span></span>`;
}

// ---------- „Steht an“ (28.12.2026): Ziele und Challenges gemischt in einem Kasten ----------
export const STEHT_AN_MAX = 4;
export const STEHT_AN_MACHBAR = 5;   // so viele fehlende Routen gelten als in einer Session machbar
// Halle, um die es gerade geht: laufende Session, sonst Stammhalle bzw. Halle der letzten Session
export function homeHalleJetzt() {
  const a = loadActiveSession();
  return a?.gym && scales[a.gym] ? a.gym : homeTodayGym();
}
// Kandidaten: aktive Ziele (ohne „Regular“, das steht in der Woche mit der Flamme) und laufende Challenges.
// frac = Anteil geschafft (null ohne festes Ziel), fehlt = was noch nötig ist (null ohne festes Ziel),
// offen = hängende Routen, die dafür noch etwas bringen
export function homeFocusItems() {
  const out = [], jetzt = homeHalleJetzt(), jeHalle = new Map();
  const haengend = gym => {
    if (!jeHalle.has(gym)) jeHalle.set(gym, mapRoutes.filter(r => r.gymName === gym && !r.archivedAt && !routeHiddenBySectorStatus(r, gym)));
    return jeHalle.get(gym);
  };
  for (const g of goalsActiveSorted()) {
    if (goalNotStarted(g) || g.type === 'regular' || !scales[g.gym]) continue;
    const ev = goalEval(g), grad = g.grade || '';
    const x = { kind: 'goal', id: String(g.id), color: goalColor(g), neon: goalNeon(g), end: Infinity, gym: g.gym, fremd: g.gym !== jetzt,
      offen: haengend(g.gym).filter(r => routeMatchesMapGoal(r, g)).length };
    const need = (total, done) => Math.max(0, Math.ceil(g.target / 100 * total - 1e-9) - done);
    if (g.type === 'any_percent' || g.type === 'flash') {
      if (!ev.total || ev.met) continue;
      const n = need(ev.total, ev.done), flash = g.type === 'flash';
      out.push({ ...x, title: flash ? `Flash ${grad}` : `${goalNum(g.target)} % ${grad}`, frac: ev.done / (ev.done + n), fehlt: n, ring: `${ev.done}/${ev.done + n}`,
        zuWenig: flash && x.offen < n,   // Flash: es hängen nicht mehr genug unversuchte Routen
        text: flash && x.offen < n ? `${x.offen} offen` : `Noch ${n} ${flash ? (n === 1 ? 'Flash' : 'Flashes') : (n === 1 ? 'Top' : 'Tops')}` });
    } else if (g.type === 'repeat') {
      const rows = (ev.rows || []).filter(r => r.total);
      if (!rows.length || ev.met) continue;
      const n = rows.reduce((sum, r) => sum + need(r.total, r.done), 0), a = chCleanGrade(g.grade), b = chCleanGrade(g.gradeTo || g.grade);
      out.push({ ...x, title: `Doppelt ${a === b ? a : `${a}–${b}`}`, frac: ev.done / (ev.done + n), fehlt: n, ring: `${ev.done}/${ev.done + n}`, text: `${n} wiederholen` });
    } else if (g.type === 'next_level') {
      const soll = ev.need || 1, da = ev.n || 0, n = soll - da;
      if (ev.met) continue;
      const y = { ...x, title: gradMitLevel(g.grade), fehlt: n, text: `Noch ${n} ${n === 1 ? 'Top' : 'Tops'}` };
      // Ein Top reicht: kein Anteil, zählt in der Reihenfolge wie halb geschafft (voller, blasser Ring)
      out.push(soll > 1 ? { ...y, frac: da / soll, ring: `${da}/${soll}` } : { ...y, frac: .5, blass: true, ring: escapeHtmlText(chCleanGrade(g.grade)) });
    } else if (g.type === 'streak') {   // Serie: jede neue Route zählt, also ist sie dran, sobald eine hängt
      out.push({ ...x, title: `Serie ${grad}`, frac: null, fehlt: null, ring: String(ev.cur), text: x.offen ? `${x.offen} neu und offen` : `${ev.cur} in Folge` });
    }
  }
  for (const l of (CH.live || [])) {
    const p = l.p, c = l.c, gym = partnerGymKeyById(c.gym_id) || '';
    if (!p || p.completed_at || !chLiveRunning(p)) continue;
    const end = chWindow(l).end, n = p.progress || 0, t = p.target || 0;
    if (t && n >= t) continue;
    const std = Math.max(1, Math.ceil((end - Date.now()) / 36e5)), tage = Math.ceil(std / 24);
    const rest = std <= 24 ? `${std} Std.` : `${tage} Tage`;
    out.push({ kind: 'challenge', id: String(c.id), title: c.title || 'Challenge', eigen: true, color: 'var(--chal)', neon: false, end, gym, fremd: !!gym && gym !== jetzt,
      offen: gym ? haengend(gym).filter(r => chRouteOffen(l, r)).length : 0, eilig: end - Date.now() < 3 * 864e5,
      frac: t ? n / t : null, fehlt: t ? t - n : null, ring: t ? `${n}/${t}` : String(n), text: t ? `Noch ${t - n} · ${rest}` : `noch ${rest}` });
  }
  return out;
}
// Reihenfolge: bald endende Challenges, dann in einer Session Machbares, dann der Rest nach Fortschritt;
// ganz unten, wofür gerade nichts oder zu wenig hängt oder was in einer anderen Halle liegt
export function homeFocusRang(x) {
  if (x.fremd || !x.offen || x.zuWenig) return 3;
  if (x.eilig) return 0;
  return x.fehlt == null ? (x.kind === 'goal' ? 1 : 2) : x.fehlt <= STEHT_AN_MACHBAR && x.offen >= x.fehlt ? 1 : 2;
}
export function homeFocusAuswahl(items) {
  const alle = [...items].sort((a, b) => homeFocusRang(a) - homeFocusRang(b) || (b.frac ?? .5) - (a.frac ?? .5) || a.end - b.end);
  const out = alle.slice(0, STEHT_AN_MAX);
  // Gibt es Ziele und Challenges, ist von beidem mindestens eins dabei
  for (const kind of ['goal', 'challenge']) {
    const x = alle.find(y => y.kind === kind);
    if (x && !out.some(y => y.kind === kind)) out[out.length - 1] = x;
  }
  return out;
}
// Tippen: Karte mit den Routen, die dafür noch offen sind. Hängt gerade keine, zum Ziel bzw. zur Challenge selbst
export function homeStehtAnKlick(kind, id) {
  const x = homeFocusItems().find(y => y.kind === kind && y.id === String(id));
  if (!x || !x.offen) { homeFocusOpen(kind, id); return; }
  if (kind === 'goal') openMapFiltered(x.gym, 'goal', x.id); else openMapChallenge(x.gym, x.id);
}
export function homeFocusOpen(kind, id) {
  if (kind === 'challenge') {
    // Die Challenge-Liste zeigt nur die Halle der Hallenkarte – gehört sie zu einer anderen, erst dorthin umstellen
    const c = [...(CH.live || []).map(l => l.c), ...homeHlCh.list.map(x => x.challenge)].find(x => String(x?.id) === String(id));
    const gym = c && partnerGymKeyById(c.gym_id);
    if (gym && gym !== getMapGymName()) { assignPendingMapGym(gym); initMapGymDropdown(); populateFilterLevelDropdowns(); }
    CH.openCards.add(String(id));
    openChallengesModal();
    zeileZeigen('#ch-panel-list', '.chal-card', 'chId', id);
    return;
  }
  assignGoalsOpenId(String(id));
  openLogbook('goals');
  zeileZeigen('#logbook-goals-list', '.goal-row', 'goalId', id);
}
// Zur angetippten Zeile einer Liste rollen und sie kurz aufleuchten lassen. Wartet, bis die Liste steht (Daten kommen teils
// nach). Rollt nur den Listenbereich selbst: scrollIntoView würde auch die gerade hereinfahrende Schublade verschieben.
export async function zeileZeigen(liste, zeile, feld, id) {
  const finde = () => [...document.querySelectorAll(`${liste} ${zeile}`)].find(e => e.dataset[feld] === String(id));
  let el = null, vorher = null;
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 80));
    el = finde();
    for (let d = el?.closest('details:not([open])'); d; d = d.parentElement?.closest('details:not([open])')) d.open = true;
    const y = el && el.getClientRects().length ? Math.round(el.getBoundingClientRect().top) : null;
    if (i > 2 && y != null && y === vorher) break;
    vorher = y;
  }
  if (!el || vorher == null) return;
  let box = el.parentElement;
  while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
  if (box && box !== document.body && box !== document.documentElement) {
    const top = box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - 12;
    box.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  el.classList.add('robo-ziel');
  setTimeout(() => el.classList.remove('robo-ziel'), 2600);
}
export function renderHomeFocus() {
  const el = document.getElementById('home-steht-an');
  if (!el) return;
  if (!homeKachelnAn()) { el.className = 'hidden'; el.innerHTML = ''; return; }
  const alle = homeFocusItems(), liste = homeFocusAuswahl(alle);
  const ring = x => `<span class="${x.ring.length > 4 ? 'lang' : ''}">${x.ring}</span>`;
  const zeilen = liste.map((x, i) => `<button type="button" data-on-click="homeStehtAnKlick('${x.kind}', ${jsAttrArg(x.id)})" class="sa-zeile" title="${escapeHtmlText(x.title)}">
        ${homeRingHtml(x.blass ? 1 : x.frac, x.color, ring(x), x.neon, `sa-${i}`, x.blass)}
        <span class="sa-text"><b${x.eigen ? ' data-i18n-skip' : ''}>${escapeHtmlText(x.title)}</b>${x.fremd
          ? `<small data-i18n-skip>${escapeHtmlText(x.gym)}</small>` : `<small${x.eilig ? ' class="eilig"' : ''}>${escapeHtmlText(x.text)}</small>`}</span></button>`);
  // Freie Plätze (bis drei Zeilen) laden zum Anlegen ein
  const plus = (text, klick) => `<button type="button" data-on-click="${klick}" class="sa-zeile"><span class="sa-plus" aria-hidden="true">+</span><span class="sa-text"><b>${text}</b></span></button>`;
  const chal = zeilen.length < 3 && !alle.some(x => x.kind === 'challenge');
  if (zeilen.length + (chal ? 1 : 0) < 3) zeilen.push(plus('Neues Ziel', 'openGoalModal()'));
  if (chal) zeilen.push(plus('Challenge', 'openChallengesModal()'));
  el.className = 'steht-an kasten-flaeche';
  el.innerHTML = `<button type="button" data-on-click="openLogbook('goals')" class="hk-kopf" title="Alle Ziele und Challenges"><b>Steht an</b><span class="hk-pfeil">›</span></button>${zeilen.join('')}`;
}

// Halle für „Heute in deiner Halle“: Stammhalle, sonst die Halle der letzten Session
export function homeTodayGym() {
  if (homeGym && scales[homeGym]) return homeGym;
  const last = sessions.filter(s => s.date && s.gym && scales[s.gym]).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  return last ? last.gym : '';
}
// Eigener Gradbereich in einer Halle: von der leichtesten bis eine Stufe über der schwersten der letzten 15 Tops
export function homeGradeRange(gym) {
  const lv = gymGradeLevels(gym);
  const vals = mapRoutes.concat(archivedRoutes).filter(r => r.gymName === gym && goalIsTop(r.interaction?.status))
    .sort((a, b) => goalTopTs(b) - goalTopTs(a)).slice(0, 15)
    .map(r => routeGradeValue(gym, r)).filter(v => v > 0);
  if (!vals.length || !lv.length) return null;
  const lo = Math.min(...vals), hi = Math.min(lv.length, Math.max(...vals) + 1);
  return { lo, hi, label: lo === hi ? lv[lo - 1] : `${lv[lo - 1]}–${lv[hi - 1]}` };
}
// Neue Routen seit dem letzten Besuch (ohne Besuch: letzte 7 Tage), noch nicht getoppt. Eigene Hallen kennen nur die
// Schraubwoche (Montag): Was andere erst nach dem Besuch eingetragen haben, zählt deshalb auch in derselben Woche als neu.
export function homeNeueRouten(gym) {
  const lastVisit = sessions.filter(s => s.gym === gym && s.date).map(s => String(s.date).slice(0, 10)).sort().pop() || '';
  const since = lastVisit || isoLocalDate(new Date(Date.now() - 7 * 864e5).toISOString());
  const woche = isoLocalDate(new Date(weekStartOf(Date.parse(since + 'T12:00:00'))).toISOString());
  const fresh = mapRoutes.filter(r => {
    if (r.gymName !== gym || r.archivedAt || !r.setDate || routeIsClimb(r) || goalIsTop(r.interaction?.status) || routeHiddenBySectorStatus(r, gym)) return false;
    const tag = String(r.setDate).slice(0, 10);
    return tag > since || (tag >= woche && !!r.createdAt && isoLocalDate(r.createdAt) > since && String(r.createdBy || '') !== String(currentAuthUser?.id || ''));
  });
  const range = fresh.length ? homeGradeRange(gym) : null;
  const inRange = range ? fresh.filter(r => { const v = routeGradeValue(gym, r); return v >= range.lo && v <= range.hi; }) : [];
  return { fresh, range, inRange, lastVisit };
}
// Kachel unter „Projekte“ (28.12.2026), was gerade am meisten sagt: frische Trophäe (höchstens 2 Tage, bis angesehen) → neue Routen → letzte Session
export function homeNeuStand() {
  if (trophyFrisch()) return { art: 'trophaee' };
  const gym = homeHalleJetzt(), neu = gym ? homeNeueRouten(gym) : null;
  if (neu?.fresh.length) return { art: 'neu', gym, ...neu };
  const s = sessions.filter(x => x.date).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.time || '').localeCompare(String(a.time || '')))[0];
  return s ? { art: 'session', s } : { art: '' };
}
export function renderHomeNeu() {
  const el = document.getElementById('home-neu');
  if (!el) return;
  const x = homeKachelnAn() ? homeNeuStand() : { art: '' };
  if (!x.art) { el.className = 'hidden'; el.innerHTML = ''; return; }
  if (x.art === 'trophaee') { homeKachel(el, { ico: troIcon('trophy'), farbe: 'var(--tro-gold)', titel: 'Trophäen', gross: 'Neu!', sub: 'Jetzt ansehen', subFarbe: 'rgb(var(--gold-t))' }); return; }
  if (x.art === 'neu') {
    homeKachel(el, { ico: '✨', farbe: 'var(--accent)', titel: x.fresh.length === 1 ? 'Neue Route' : 'Neue Routen', gross: x.fresh.length,
      sub: x.inRange.length ? `${x.inRange.length} in deinem Bereich` : x.lastVisit ? 'seit deinem Besuch' : 'diese Woche' });
    return;
  }
  // Kein „vor 5 Wochen“: das klingt nach Vorwurf, deshalb ab vorgestern das Datum
  const tag = String(x.s.date).slice(0, 10), rel = formatRelativeTime(Date.parse(tag + 'T12:00:00'));
  const wann = ['heute', 'gestern'].includes(rel) ? rel : new Date(tag + 'T12:00:00').toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit' });
  const st = sessionActStats(x.s), min = parseInt(x.s.durationMinutes, 10) || 0;
  const gross = st?.tops ? `${st.tops} ${st.tops === 1 ? 'Top' : 'Tops'}` : min ? `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} h` : wann;
  homeKachel(el, { ico: '📅', farbe: 'var(--accent)', titel: 'Letzte Session', gross,
    sub: st?.flashes ? `${st.flashes} ${st.flashes === 1 ? 'Flash' : 'Flashes'} · ${wann}` : gross === wann ? '' : wann });
}
export function homeNeuKlick() {
  const x = homeNeuStand();
  if (x.art === 'trophaee') openTrophies();
  else if (x.art === 'neu') openMapNeue(x.gym, x.fresh.map(r => String(r.id)));
  else if (x.art === 'session') { openLogbook('entries'); zeileZeigen('#entries-list', '.lb-session', 'sessionId', x.s.id); }
}
export function homeTodayOpen(what) {
  const gym = homeTodayGym();
  if (!gym) return;
  if (what === 'new') openMapNeue(gym, homeNeueRouten(gym).fresh.map(r => String(r.id)));
  else openMapFiltered(gym, what === 'projects' ? 'projects' : 'open');
}
export function renderHomeToday() {
  renderHomeNeu();
  document.getElementById('home-stats')?.classList.toggle('hidden', !homeKachelnAn());   // zuletzt: data-user-home-only blendet die Zeile sonst wieder ein
  const box = document.getElementById('home-today');
  if (!box) return;
  const gym = currentAuthUser && partnerUiRole === 'user' ? homeTodayGym() : '';
  box.classList.toggle('hidden', !gym);
  if (!gym) { box.innerHTML = ''; return; }
  const routes = mapRoutes.filter(r => r.gymName === gym && !r.archivedAt && !routeIsClimb(r) && !routeHiddenBySectorStatus(r, gym));
  const { fresh, range, inRange, lastVisit } = homeNeueRouten(gym), oben = homeNeuStand();
  const soon = routes.filter(r => r.interaction?.status === 'project').map(r => {
    const sec = r.sectorName && getSectorStatus(gym, r.sectorName);
    const days = getDaysUntilReset(r.setDate, gym);
    return { r, sec, days };
  }).filter(x => x.sec === 'resetting' || x.sec === 'outdated' || (x.days != null && x.days <= 7 && !zyklusVorbei(x.days)));
  const secs = Object.keys(scales[gym]?.sectorStatus || {}).map(n => ({ n, st: getSectorStatus(gym, n) })).filter(x => x.st);

  const rows = [];
  if (fresh.length && !(oben.art === 'neu' && oben.gym === gym)) {   // steht sonst schon oben in der Kachel
    const dots = fresh.slice(0, 10).map(r => `<i style="background:${holdColorBg(r.holdColor)}"></i>`).join('');
    rows.push(`<button type="button" data-on-click="homeTodayOpen('new')" class="zeile">
        <span class="ht-ico ht-ico-ac">✨</span>
        <span class="flex-1 min-w-0 text-left">
          <span class="block text-sm text-slate-100"><b class="ht-big">${fresh.length}</b> ${fresh.length === 1 ? 'neue Route' : 'neue Routen'} ${lastVisit ? 'seit deinem Besuch' : 'diese Woche'}</span>
          <span class="block text-[11px] text-slate-400">${range ? `${inRange.length} davon in deinem Bereich (${escapeHtmlText(range.label)})` : 'Noch offen für dich'}</span>
          <span class="ht-dots">${dots}</span>
        </span>
        <span class="text-slate-500">›</span>
      </button>`);
  }
  if (soon.length) {
    const why = soon.some(x => x.sec === 'resetting') ? 'Wand wird gerade umgeschraubt'
      : soon.some(x => x.sec === 'outdated') ? 'Wand als veraltet markiert' : '';
    rows.push(`<button type="button" data-on-click="homeTodayOpen('projects')" class="zeile">
        <span class="ht-ico proj-farbe">⏳</span>
        <span class="flex-1 min-w-0 text-left">
          <span class="block text-sm text-slate-100">${soon.length === 1 ? '1 deiner Projekte ist bald weg' : `${soon.length} deiner Projekte sind bald weg`}</span>
          ${why ? `<span class="block text-xs text-slate-400">${escapeHtmlText(why)}</span>` : ''}
        </span>
        <span class="text-slate-500">›</span>
      </button>`);
  }
  if (secs.length) {
    const lbl = { resetting: 'Umbau', new: 'Neu', outdated: 'Veraltet' };
    rows.push(`<div class="zeile">
        <span class="ht-ico ht-ico-ac">${CONSTRUCTION_ICON_SVG}</span>
        <span class="flex-1 min-w-0">
          <span class="block text-sm text-slate-100">Wandstatus</span>
          <span class="flex flex-wrap gap-1.5 mt-1">${secs.map(x => `<span class="ht-sec ht-sec-${x.st}">${lbl[x.st]}: ${escapeHtmlText(x.n)}</span>`).join('')}</span>
        </span>
      </div>`);
  }
  box.classList.toggle('hidden', !rows.length);   // nichts Neues: kein leerer Abschnitt
  box.innerHTML = rows.length ? `<div class="home-kopf">
        <h3 class="home-titel flex-shrink-0">Hallen- &amp; Routenbau</h3><span class="text-xs text-slate-500 truncate">${escapeHtmlText(gym)}</span>
      </div>
      <div class="zeilen">${rows.join('')}</div>` : '';
}

export function renderHome() {
  renderHomeGreeting();
  renderHomeStreak();
  // Onboarding, Höhepunkte, Fokus und Heute baut renderPartnerRoleUi unten (je nach Ansicht) – hier nicht noch einmal
  renderHomeActiveProjects();
  trophyCheck();   // Pille neben der Flamme + neue Trophäen feiern (js/trophaeen.js)
  renderPartnerRoleUi();
  renderRobo();   // Robo neben der Begrüßung (js/robo.js)
}

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
export function expTipClose() { expTip = false; expTipRender(); }
