/* Boulderlytics – Home, Erste Schritte, Willkommen, Tutorials, Nächste Schritte.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './community.js'; // Ladereihenfolge: dieses Modul läuft direkt nach community.js
import { supabaseClient } from './supabase-start.js';
import { tagArr } from './helfer.js';
import { archivedRoutes, assignCurrentUploadedPlan, assignExpOpen, assignMapOnbOpen, assignOnbCongratsCrew,
  assignOnbCongratsPending, assignOnbCrewOpen, assignPendingMapGym, assignPrivacySettings, builderActive,
  builderDraft, builderLayout, builderOriginal, builderSel, builderTool, currentAuthUser, currentUploadedPlan,
  expOpen, freshAuthUser, goals, gymLevels, holdColorBg, holdColorIsLight, homeGym, isoLocalDate, loadStorage,
  mapEditMode, mapHeatView, mapLayouts, mapOnbOpen, mapRoutes, mapSessionView, myAvatarUrl, onbCongratsCrew,
  onbCrewOpen, onboardingState, privacySettings, projects, renderProjectCountdownChip, replaceOnboardingState,
  routeDisplayName, routeExtras, saveRouteExtras, saveStorage, scales, sessions, todayLocalIso } from './kern.js';
import { MAP_HELP_OFF_KEY, currentTab, initMapGymDropdown, onMapGymChange, partnerUiRole,
  populateFilterLevelDropdowns, startRouteEditMode, switchView } from './navigation.js';
import { getMapGymName, layoutHasShapes } from './karte-ansicht.js';
import { builderSave, builderSelectedPolygon, builderSnapshot, exitMapBuilder, openMapBuilder,
  setBuilderTool } from './karte-bau.js';
import { TAG_HOLD_LABELS, celebrateWithConfetti, escapeHtmlText, styleLabel } from './routen.js';
import { closeModal, getActiveUserName, openModal } from './anmeldung.js';
import { avatarInnerHtml, toggleAddFriendRow } from './freunde.js';
import { cmDraft, cmShow, communityEligibleGyms, openCommunitiesModal, renderCommunitiesModal } from './community.js';
import { canEditPartnerGym, renderPartnerRoleUi } from './partnerhallen.js';
import { openPartnerGymModal } from './hallenplan.js';
import { loadActiveSession, openSessionModal, openSessionStart, routeToppedUnknown } from './projekte-sessions.js';
import { addLevelRowToForm, openCustomScaleModal, openGymShareModal, updatePlanPreview } from './logbuch-hallen.js';
import { persistPrivacySettings } from './statistik-basis.js';
import { ownProjectName } from './statistik.js';
import { openGoalModal, openLogbook, renderHomeStreak } from './ziele.js';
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

  if (status === 'flashed') x.attempts = 1;
  else if (attempts && attempts > 0) x.attempts = attempts;
  else if (status === 'open') x.attempts = null;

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

export const HOME_SUBLINES = [
  'Bereit für den nächsten Boulder?',
  'Heute ist ein guter Tag zum Topspielen.',
  'Deine Projekte warten schon auf dich.',
  'Griffe sammeln, Grenzen verschieben.',
  'Noch ein Versuch geht immer.',
  'Die Wand ruft – was ist dein Plan?'
];

export function renderHomeGreeting() {
  const greetingEl = document.getElementById('home-greeting');
  if (!greetingEl) return;
  const sublineEl = document.getElementById('home-subline');
  const avatarEl = document.getElementById('home-avatar');
  const accBtn = document.getElementById('home-account-btn');
  if (accBtn) { accBtn.classList.toggle('hidden', !currentAuthUser); accBtn.classList.toggle('flex', !!currentAuthUser); }

  if (!currentAuthUser) {
    greetingEl.innerText = 'Willkommen bei Boulderlytics!';
    sublineEl.innerText = 'Melde dich an, um deine Fortschritte zu speichern und Freunde zu finden.';
    avatarEl.innerHTML = '🧗';
    return;
  }

  const name = getActiveUserName();
  const hour = new Date().getHours();
  const daytime = hour < 11 ? 'Guten Morgen' : (hour < 18 ? 'Schön, dich zu sehen' : 'Guten Abend');
  greetingEl.innerText = `${daytime}, ${name}!`;
  const dayOfYear = Math.floor((new Date() - new Date(new Date().getFullYear(), 0, 0)) / 86400000);
  sublineEl.innerText = HOME_SUBLINES[dayOfYear % HOME_SUBLINES.length];
  avatarEl.innerHTML = avatarInnerHtml(myAvatarUrl, name, currentAuthUser.id);
}

export function homeRouteChip(r, ts) {
  const colorHex = holdColorBg(r.holdColor);
  const isLight = holdColorIsLight(r.holdColor);
  const cleanGrade = r.grade ? String(r.grade).replace(/^Level\s*/i, '').replace(/^L\b/i, '') : '?';
  const label = ownProjectName(r) || routeDisplayName(r);   // eigener Projektname (privat), sonst Routenname
  const sector = r.sectorName ? String(r.sectorName) : '';   // Wandbereich: unterscheidet gleich benannte Routen („Level 7 Weiß“)
  // Bei wenig Platz wird zuerst der Wandbereich gekürzt (flex-shrink 100), der Routenname bleibt möglichst ganz
  const tip = [label, ownProjectName(r) ? routeDisplayName(r) : '', sector].filter(Boolean).join(' · ');
  return `<button data-on-click="openMapInteractionModal('${r.id}')" class="flex items-center gap-2 bg-slate-900/70 hover:bg-slate-700/70 border border-slate-700/60 rounded-full pl-1 pr-3 py-1 text-xs transition max-w-full min-w-0" title="${escapeHtmlText(tip)}">
        <span class="w-6 h-6 rounded-full border-2 flex items-center justify-center font-bold text-[10px] flex-shrink-0" style="background:${colorHex};border-color:${isLight ? '#1c1c1e' : '#ffffff'};color:${isLight ? '#1c1c1e' : '#ffffff'}">${escapeHtmlText(cleanGrade)}</span>
        <span class="min-w-0 flex items-baseline gap-1">
          <span class="text-slate-200 truncate min-w-0" style="flex: 0 1 auto">${escapeHtmlText(label)}</span>
          ${sector ? `<span class="text-slate-400 truncate min-w-0" style="flex: 0 100 auto; max-width: 14rem"><span class="text-slate-600" aria-hidden="true">·</span> ${escapeHtmlText(sector)}</span>` : ''}
        </span>
        ${ts ? `<span class="text-[10px] text-slate-500 flex-shrink-0">${formatRelativeTime(ts)}</span>` : ''}
      </button>`;
}

export function renderHomeActivity() {
  const container = document.getElementById('home-activity');
  if (!container) return;

  const withTime = (status) => mapRoutes
    .filter(r => (Array.isArray(status) ? status.includes(r.interaction?.status) : r.interaction?.status === status))
    .map(r => ({ r, ts: getRouteStatusTimestamp(r) }))
    .sort((a, b) => b.ts - a.ts)
    .slice(0, 3);

  const topped = withTime(['topped', 'flashed']);
  const newProjects = withTime('project');

  // Letzte Session
  let sessionHtml = `<span class="text-xs text-slate-500 italic">Noch keine Session eingetragen.</span>`;
  if (sessions.length > 0) {
    const last = sessions.slice().sort((a, b) => new Date(`${b.date}T${b.time || '00:00'}`) - new Date(`${a.date}T${a.time || '00:00'}`))[0];
    const parts = [formatRelativeTime(new Date(last.date).getTime())];
    if (last.gym) parts.push(escapeHtmlText(last.gym));
    if (last.durationMinutes) parts.push(`${parseInt(last.durationMinutes)} Min`);
    sessionHtml = `<span class="text-xs text-slate-200">${parts.join(' · ')}</span>`;
  }

  const row = (icon, title, body) => `
        <div class="flex items-start gap-3 px-4 py-3">
          <span class="text-lg leading-none mt-1">${icon}</span>
          <div class="flex-1 min-w-0 space-y-1.5">
            <p class="text-[11px] uppercase tracking-wide font-semibold text-slate-500">${title}</p>
            ${body}
          </div>
        </div>`;

  container.innerHTML =
    row('🏆', 'Zuletzt durchstiegen',
      topped.length ? `<div class="flex flex-wrap gap-1.5">${topped.map(x => homeRouteChip(x.r, x.ts)).join('')}</div>`
                    : `<span class="text-xs text-slate-500 italic">Noch kein Durchstieg – der erste kommt bestimmt! 💪</span>`) +
    row('🎯', 'Neu als Projekt angelegt',
      newProjects.length ? `<div class="flex flex-wrap gap-1.5">${newProjects.map(x => homeRouteChip(x.r, x.ts)).join('')}</div>`
                         : `<span class="text-xs text-slate-500 italic">Markiere auf der Hallenkarte eine Route als Projekt.</span>`) +
    row('📅', 'Letzte Session', sessionHtml);
}

export function renderHomeActiveProjects() {
  const container = document.getElementById('home-active-projects');
  if (!container) return;

  const active = mapRoutes
    .filter(r => r.interaction?.status === 'project')
    .map(r => ({ r, ts: getRouteStatusTimestamp(r) }))
    .sort((a, b) => b.ts - a.ts);

  if (active.length === 0) {
    container.innerHTML = `<div class="sm:col-span-2 text-center py-5 px-4 bg-slate-800/30 border border-slate-700/40 rounded-2xl space-y-3">
            <p class="text-xs text-slate-400 leading-snug">Gerade keine offenen Projekte. Such dir auf der Hallenkarte eine Route aus, die dich reizt, und markiere sie als „🎯 Projekt“ – hier hast du sie dann immer im Blick.</p>
            <button type="button" data-on-click="switchView('map')" class="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-4 py-2 rounded-lg text-xs transition">🗺️ Zur Hallenkarte</button>
          </div>`;
    return;
  }

  container.innerHTML = active.map(({ r, ts }) => {
    const colorHex = holdColorBg(r.holdColor);
    const isLight = holdColorIsLight(r.holdColor);
    const cleanGrade = r.grade ? String(r.grade).replace(/^Level\s*/i, '').replace(/^L\b/i, '') : '?';
    const own = ownProjectName(r);
    const where = [own ? routeDisplayName(r) : '', [r.gymName, r.sectorName].filter(Boolean).join(' • ')].filter(Boolean).join(' · ');
    const tags = [...tagArr(r.styles).map(styleLabel), ...tagArr(r.holdTypes).map(h => TAG_HOLD_LABELS[h] || h)].slice(0, 3);
    const rating = r.interaction?.rating || 0;
    return `
          <button data-on-click="openMapInteractionModal('${r.id}')" class="text-left flex items-center gap-3 bg-slate-800/50 hover:bg-slate-800 border border-slate-700/50 hover:border-emerald-500/40 rounded-2xl p-3.5 transition">
            <span class="w-11 h-11 rounded-full border-2 flex items-center justify-center font-bold text-sm flex-shrink-0 shadow" style="background:${colorHex};border-color:${isLight ? '#1c1c1e' : '#ffffff'};color:${isLight ? '#1c1c1e' : '#ffffff'}">${escapeHtmlText(cleanGrade)}</span>
            <span class="flex-1 min-w-0 space-y-0.5">
              <span class="block text-sm font-semibold text-slate-100 leading-snug [overflow-wrap:anywhere]">${escapeHtmlText(own || routeDisplayName(r))}</span>
              <span class="block text-[11px] text-slate-400 truncate">${escapeHtmlText(where)}</span>
              ${tags.length ? `<span class="block text-[10px] text-emerald-400/80 truncate">${escapeHtmlText(tags.join(' · '))}</span>` : ''}
            </span>
            <span class="text-right flex-shrink-0 space-y-0.5">
              ${renderProjectCountdownChip(r)}
              ${rating > 0 ? `<span class="block text-[11px] text-gold">${'★'.repeat(rating)}</span>` : ''}
              ${ts ? `<span class="block text-[10px] text-slate-500">${formatRelativeTime(ts)}</span>` : ''}
            </span>
          </button>`;
  }).join('');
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
export async function applySeenFromAccount() {
  if (seenAccount) return;
  const meta = (await freshAuthUser())?.user_metadata || {};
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
  map: '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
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
  return `<div class="relative overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-800/70 text-left shadow-lg">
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
  box.innerHTML = `<div class="rounded-2xl border bg-slate-800/95 backdrop-blur p-3.5 space-y-1.5 shadow-2xl" style="border-color: rgb(var(--ac-500) / .5);">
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
    target: () => document.getElementById('cs-plan-label')?.parentElement,
    tip: 'Tipp: Lade den Plan möglichst hochkant hoch – so nutzt er den Bildschirm am besten aus – und schneide ihn vorher auf die Grenzen der Halle zu, ohne viel Fläche drumherum.',
    ready: () => !!currentUploadedPlan, skipLabel: 'Ohne Plan weiter' },
  { id: 'grades', title: 'Schwierigkeitsgrade', text: 'Wir haben 9 Level vorbereitet. Passe die Namen an deine Halle an (z. B. Farben statt Zahlen) und lösche, was deine Halle nicht hat. Die Fb-Grade helfen beim Vergleich mit anderen Hallen.',
    target: () => document.getElementById('cs-boulder-details'),
    ready: () => document.querySelectorAll('.cs-level-row .cs-lvl-name').length > 0 }
];
export let csTut = null;   // { step } während des Tutorials
// Felder, die im Tutorial ausgeblendet sind (vorbelegt bzw. optional)
export function csTutHiddenEls() {
  const form = document.getElementById('custom-scale-form');
  return [
    document.getElementById('cs-gym-zones')?.parentElement,          // Sektorenliste (Sektoren werden beim Nachzeichnen benannt)
    document.getElementById('cs-home-gym')?.closest('label'),        // Stammhalle (erste Halle wird es automatisch)
    document.getElementById('cs-extra-levels')?.parentElement,       // weitere Ebenen
    document.getElementById('cs-cycle')?.parentElement,              // Umschraubzyklus (Standard 4 Wochen)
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
  if (builderActive) { setBuilderTool('sector'); bTutStart(); }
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
  } else if (bTut) {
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
  csTutEnd();
  bTutEnd();
  tutClear();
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
    setBuilderTool(rec.stage === 'mats' ? 'mat' : 'sector');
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
export let bTut = null;   // { stage, collapsed }
export function bTutStart() {
  bTut = { stage: 'sectors', collapsed: false, gym: getMapGymName() };
  if (builderActive && builderTool !== 'sector') setBuilderTool('sector');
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
  const L = builderLayout, nSec = L ? L.sectors.length : 0, nMat = L ? L.mats.length : 0;
  const drawing = !!(builderDraft && builderDraft.points.length);
  const sel = builderActive ? builderSelectedPolygon() : null;
  const btn = (onclick, label, primary) => `<button type="button" data-on-click="${onclick}" class="${primary ? 'bg-emerald-600 hover:bg-emerald-500 text-white font-bold' : 'bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold'} px-3 py-1.5 rounded-lg text-xs transition">${label}</button>`;
  if (bTut.stage === 'sectors' && builderActive) {
    if (sel && builderSel.kind === 'sector' && !sel.name) return { n: 1, title: 'Sektor benennen', text: 'Gib dem Sektor im Menü unten einen Namen – am besten so, wie er in deiner Halle heißt. Danach zeichnest du direkt den nächsten.' };
    if (drawing) return { n: 1, title: 'Sektoren nachzeichnen', text: 'Tippe weiter die Ecken des Sektors auf dem Hallenplan an. Zum Schließen den ersten Punkt erneut antippen oder auf den Haken.' };
    if (!nSec) return { n: 1, title: 'Sektoren nachzeichnen', text: 'Ein Sektor ist ein Wandbereich deiner Halle. Tippe nacheinander die Ecken des Sektors auf dem Hallenplan an – der Plan liegt als Vorlage darunter. Zum Schließen tippst du den ersten Punkt erneut an oder auf den Haken.' };
    return { n: 1, title: 'Weitere Sektoren', text: 'Super! Zeichne die übrigen Wandbereiche genauso nach. Wenn alle Sektoren drin sind, geht es mit den Mattenbereichen weiter.', actions: btn('bTutToMats()', 'Weiter zu den Mattenbereichen', true) };
  }
  if (bTut.stage === 'mats' && builderActive) {
    if (drawing) return { n: 2, title: 'Mattenbereiche nachzeichnen', text: 'Tippe weiter die Ecken der Matte auf dem Hallenplan an. Zum Schließen den ersten Punkt erneut antippen oder auf den Haken.' };
    if (!nMat) return { n: 2, title: 'Mattenbereiche nachzeichnen', text: 'Zeichne jetzt die Mattenflächen nach: Tippe die Ecken der Matte auf dem Hallenplan an und schließe die Form. Im Baumenü wählst du, ob es eine Boulder- oder eine Klettermatte ist.', actions: btn('bTutSave()', 'Ohne Matten speichern', false) };
    if (!bTut.cornersSeen) return { n: 2, title: 'Nicht alles 100 % perfekt?', text: 'Kein Problem: Mit dem Werkzeug „Ecken“ im Baumenü bearbeitest du Sektoren und Matten nachträglich. Tippe eine Form an und verschiebe ihre Ecken, ziehe am Kreis auf einer Kante, um eine Ecke einzufügen, oder tippe eine Ecke an und lösche sie über das Kreuz.',
      actions: btn('bTutCornersTry()', 'Ecken ausprobieren', false) + btn('bTutCornersSeen()', 'Verstanden', true) };
    return { n: 2, title: 'Mattenbereiche', text: 'Zeichne weitere Mattenbereiche ein oder schließe deine Hallenkarte ab.', actions: btn('bTutSave()', 'Hallenkarte speichern', true) };
  }
  if (bTut.stage === 'built' && !builderActive) return { n: 2, title: 'Deine Hallenkarte steht!', text: 'Alle Werkzeuge, die du gerade genutzt hast, findest du jederzeit im Baumodus: Hallenkarte › Bearbeiten › Hallenkarte bauen. Ist deine Halle noch nicht 100 % geworden, kannst du sie dort nachbearbeiten – oder unter Einstellungen › Hallenprofil eine neue Version anlegen.',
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
  const stepLbl = c.last ? 'Tutorial' : `Schritt ${c.n} von 3`;
  box.innerHTML = bTut.collapsed
    ? `<div class="flex justify-center"><button type="button" data-on-click="bTutToggle()" class="flex items-center gap-2 rounded-full bg-slate-800/95 border px-3.5 py-2 text-xs font-semibold text-slate-100 shadow-xl" style="border-color: rgb(var(--ac-500) / .5);">
            <span style="color: var(--accent)">Tutorial · ${stepLbl}</span><span class="text-slate-400">${onbIcon('chevron', 14)}</span></button></div>`
    : `<div class="rounded-2xl border bg-slate-800/95 backdrop-blur p-3.5 space-y-1.5 shadow-2xl" style="border-color: rgb(var(--ac-500) / .5);">
            <div class="flex items-center justify-between gap-2">
              <p class="text-[10px] uppercase tracking-wider font-bold" style="color: var(--accent)">${stepLbl}</p>
              <button type="button" data-on-click="bTutToggle()" class="text-slate-400 hover:text-slate-200 rotate-180 transition" title="Einklappen" aria-label="Einklappen">${onbIcon('chevron', 16)}</button>
            </div>
            <p class="text-sm font-semibold text-slate-100">${c.title}</p>
            <p class="text-xs text-slate-300 leading-relaxed">${c.text}</p>
            <div class="flex items-center justify-between gap-2 pt-1.5">
              ${c.last ? '<span></span>' : `<span class="flex items-center gap-3">
                <button type="button" data-on-click="tutPause()" class="text-[11px] font-semibold text-slate-300 hover:text-slate-100 transition">Pausieren</button>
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
  setBuilderTool('mat');
}
export function bTutSave() { if (builderActive) builderSave(); }
export function bTutCornersTry() { if (builderActive) setBuilderTool('edit'); }
export function bTutCornersSeen() {
  if (!bTut) return;
  bTut.cornersSeen = true;
  if (builderActive && builderTool !== 'mat') setBuilderTool('mat'); else bTutRender();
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
    box.innerHTML = `<div class="flex justify-center"><button type="button" data-on-click="tutResume()" class="flex items-center gap-2 rounded-full bg-slate-800/95 border px-3.5 py-2 text-xs font-semibold text-slate-100 shadow-xl" style="border-color: rgb(var(--ac-500) / .5);">
            <span style="color: var(--accent)">${onbIcon('map', 14)}</span><span>Tutorial fortsetzen</span></button></div>`;
    return;
  }
  const show = currentTab === 'map' && !builderActive && !mapEditMode && !mapSessionView && !mapHeatView && !bTut && onbNeedsSetup(gym);
  box.classList.toggle('hidden', !show);
  if (!show) { box.innerHTML = ''; return; }
  const steps = onbSteps(gym), done = steps.filter(s => s.done).length;
  box.innerHTML = `<div class="flex flex-col items-center gap-2">
          <button type="button" data-on-click="toggleMapOnb()" aria-expanded="${mapOnbOpen}" class="flex items-center gap-2 rounded-full bg-slate-800/95 border px-3.5 py-2 text-xs font-semibold text-slate-100 shadow-xl" style="border-color: rgb(var(--ac-500) / .5);">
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
  const row = document.getElementById('add-friend-row');
  if (row && row.classList.contains('hidden')) toggleAddFriendRow();
  const inp = document.getElementById('add-friend-input');
  if (inp) { inp.scrollIntoView({ block: 'center', behavior: 'smooth' }); inp.focus(); }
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
  return `<div class="relative rounded-2xl border border-slate-700/70 bg-slate-800/70 shadow-lg">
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
      text: 'Nächster Grad, Flash-Quote oder regelmäßig bouldern – im Logbuch siehst du, wie nah du dran bist.' },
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
  const box = inner => `<div class="rounded-2xl border bg-slate-800/70 shadow-lg" style="border-color: rgb(var(--ac-500) / .4);">${inner}</div>`;
  if (!next) {
    st.finished = true;
    saveOnboarding();
    onbCongrats({ title: 'Alles entdeckt!',
      text: 'Ziel gesetzt, Session angelegt, Projekt gestartet – du kennst jetzt die wichtigsten Werkzeuge. Alles davon findest du jederzeit im Logbuch.' });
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
  box.innerHTML = `<div class="rounded-2xl border bg-slate-800/95 backdrop-blur p-3.5 space-y-1.5 shadow-2xl" style="border-color: rgb(var(--ac-500) / .5);">
          <p class="text-sm font-semibold text-slate-100">Projekt starten</p>
          <p class="text-xs text-slate-300 leading-relaxed">Tippe auf eine Route, an der du dranbleiben willst, und wähle als Status „🎯 Projekt“. Deine Projekte findest du danach im Logbuch.</p>
          <div class="flex justify-end pt-1.5">
            <button type="button" data-on-click="expTipClose()" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-4 py-1.5 rounded-lg text-xs transition">Verstanden</button>
          </div>
        </div>`;
}

export function renderHome() {
  renderHomeGreeting();
  renderHomeStreak();
  renderHomeOnboarding();
  renderHomeActivity();
  renderHomeActiveProjects();
  renderPartnerRoleUi();
}

export const PARTNER_ROLE_LABELS = {
  user: 'Nutzeransicht',
  hall_admin: 'Hallenadmin-Ansicht',
  routesetter: 'Routesetter-Ansicht',
  counter_staff: 'Thekenansicht'
};

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
export function expTipClose() { expTip = false; expTipRender(); }
