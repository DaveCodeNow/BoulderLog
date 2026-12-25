/* Boulderlytics – Challenges.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './statistik.js'; // Ladereihenfolge: dieses Modul läuft direkt nach statistik.js
import { supabaseClient } from './supabase-start.js';
import { CH, activeInteractionRouteId, assignChInboxInvites, chInboxInvites, communityGymMeta, currentAuthUser,
  freshAuthUser, holdColorBg, holdColorIsLight, holdColorLabel, localIsoOf, mapRoutes, myCommunities,
  refreshColorPickers, routeDisplayName, routeIsClimb, scales, weekStartIso } from './kern.js';
import { loadFriendsAndSocialFeed } from './sync.js';
import { switchView } from './navigation.js';
import { getMapGymName, renderMapView } from './karte-ansicht.js';
import { parseLevelNumber, renderMapPins } from './karte-bau.js';
import { INCLINE_LABELS, MAP_ROUTE_SORT_OPTIONS, MAP_ROUTE_SORT_SHORT, STATUS_LABELS, TAG_HOLD_LABELS, escapeHtmlText,
  inRouteBuildMode, jsAttrArg, mriProjectAction, mriSaveStatusNow, onMriStatusChange, repeatGet, repeatSet,
  routeGroupsSorted, setMriStatus, styleLabel, vibrateShort } from './routen.js';
import { closeModal, openModal } from './anmeldung.js';
import { inboxTeile, renderSocial } from './freunde.js';
import { homeRingHtml, recordRouteProgress, renderHome } from './startseite.js';
import { loadPartnerProfiles, partnerGymKeyById, partnerRoleFor } from './partnerhallen.js';
import { routeHiddenBySectorStatus } from './hallenplan.js';
import { gymGradeLevels } from './hallenstatistik.js';
import { logRouteActivity } from './projekte-sessions.js';
import { renderGymScalesView, uiInfoBtnHtml } from './logbuch-hallen.js';
import { endGymPauseOnActivity } from './statistik-basis.js';
import { socLbRoboHtml, socRoboHtml, socToggle } from './social.js';
import { openRouteListsModal } from './listen.js';
import { isBlocked, meldenKnopfHtml, openMeldenAuswahl } from './melden.js';
// ---------- Ende Importe ----------

// =====================================================================
// CHALLENGES (Frontend)
// =====================================================================
export const chIsTop = st => st === 'topped' || st === 'flashed';
export const chNormId = v => { const s = String(v); return /^\d+$/.test(s) ? Number(s) : s; };
export const chPad = n => String(n).padStart(2, '0');
export const chIsRelative = c => c.duration_minutes != null;
export const chCleanGrade = g => g ? String(g).replace(/^Level\s*/i, '').replace(/^L\b/i, '') : '?';
export function chFmtDuration(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h > 0 ? `${h}:${chPad(m)}:${chPad(s)} h` : `${chPad(m)}:${chPad(s)} min`;
}
// Restzeit: über 24 Stunden in (aufgerundeten) Tagen, sonst als Uhr
export function chFmtRemaining(sec) {
  sec = Math.max(0, Math.round(sec));
  if (sec > 86400) { const d = Math.ceil(sec / 86400); return `${d} ${d === 1 ? 'Tag' : 'Tage'}`; }
  return chFmtDuration(sec);
}
export function chFmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString((window.getLang && getLang() === 'en' ? 'en-GB' : 'de-DE'), { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString((window.getLang && getLang() === 'en' ? 'en-GB' : 'de-DE'), { hour: '2-digit', minute: '2-digit' });
}
export function chFmtMinutes(min) {
  if (min > 1440) { const d = Math.ceil(min / 1440); return `${d} ${d === 1 ? 'Tag' : 'Tage'}`; }
  const h = Math.floor(min / 60), m = min % 60; return h && m ? `${h} Std ${m} Min` : h ? `${h} Std` : `${m} Min`;
}
export function chToLocalInput(d) { return `${d.getFullYear()}-${chPad(d.getMonth() + 1)}-${chPad(d.getDate())}T${chPad(d.getHours())}:${chPad(d.getMinutes())}`; }
// ---------- Serien-Challenge (22.12.2026, SQL supabase_challenge_streak.sql) ----------
// Gleiche Regeln wie das Ziel „Serie“ und challenge_recalc: Routen des Grads, die im Zeitraum neu geschraubt werden,
// Reihenfolge nach Schraubdatum; geschafft / offen / gerissen. progress = beste Serie, streak_current = aktuelle.
export const chIsStreak = c => c?.type === 'streak';
// ---------- Sammel-Challenge (23.12.2026, SQL supabase_challenge_count.sql) ----------
// „Wer schafft im Zeitraum die meisten Boulder?“: verschiedene Routen der Halle (Grad: ein Level, ab Level oder alle),
// Modus flash (nur Flashes) oder top, Ziel optional (target_count). progress = Anzahl.
export const chIsCount = c => c?.type === 'count';
export const chCountFlash = c => chIsCount(c) && c.streak_mode !== 'top';
export const chOpenGoal = c => chIsStreak(c) || chIsCount(c);   // Ziel optional: Balken nur mit Ziel
export const chTypeLabel = c => chIsStreak(c) ? '🔗 Serie' : chIsCount(c) ? '🏆︎ Sammeln' : c.type === 'generic' ? '🎲 Generisch' : '🎯 Spezifisch';
// Passt der Grad der Route zur Challenge? (wie challenge_grade_match in SQL)
export function chGradeMatch(c, route) {
  const g = parseLevelNumber(route?.grade);
  if (chIsCount(c)) {   // Bereich von–bis, je null = keine Grenze, beide null = alle Grade
    if (c.grade_filter == null && c.grade_max == null) return true;
    return g > 0 && (c.grade_filter == null || g >= c.grade_filter) && (c.grade_max == null || g <= c.grade_max);
  }
  return g === c.grade_filter;
}
export function chCountGradeText(c) {
  const a = c.grade_filter, b = c.grade_max;
  if (a == null && b == null) return 'Boulder';
  if (a != null && a === b) return `${a}er`;
  if (b == null) return `Boulder ab Level ${a}`;
  if (a == null) return `Boulder bis Level ${b}`;
  return `Boulder Level ${a}–${b}`;
}
export const chCountUnit = (c, n) => chCountFlash(c) ? (n === 1 ? 'Flash' : 'Flashes') : (n === 1 ? 'Route' : 'Routen');
// Erste zählende Schraubwoche bzw. (Partnerhalle) erster Schraubtag
export function chStreakFrom(c) {
  const partner = Object.values(scales).some(s => s?.isPartner && String(s.db_id) === String(c.gym_id));
  return partner ? localIsoOf(new Date(c.start_date)) : weekStartIso(Date.parse(c.start_date));
}
export function chStreakIn(c, route) {
  const d = route?.setDate ? String(route.setDate).slice(0, 10) : '';
  return !!d && d >= chStreakFrom(c) && d <= localIsoOf(new Date(c.end_date)) && parseLevelNumber(route.grade) === c.grade_filter;
}
export function chStreakState(c, route) {
  const it = route.interaction || {}, st = it.status || 'open', end = Date.parse(c.end_date);
  const after = chIsTop(st) && Date.parse(it.toppedAt || '') > end;   // erst nach dem Ende geschafft: zählt nicht, reißt nichts
  if (chIsTop(st) && (c.streak_mode === 'top' || st === 'flashed') && !after) return 'done';
  if ((c.streak_mode !== 'top' && st !== 'open' && !after) || (route.archivedAt && Date.parse(route.archivedAt) <= end)) return 'broken';
  return 'open';
}
// Fortschritt als Text: mit Ziel „3/5 in Folge“, sonst „Bestwert 3“
export function chProgressText(x, c) {
  if (chIsCount(c)) {
    const n = x.progress || 0;
    if (x.target && n >= x.target) return `${n} ${chCountUnit(c, n)} · Ziel ${x.target} ✓`;
    return x.target ? `${n}/${x.target} ${chCountUnit(c, x.target)}` : `${n} ${chCountUnit(c, n)}`;
  }
  if (!chIsStreak(c)) return `${x.progress || 0}/${x.target || '?'}`;
  if (x.target && x.progress >= x.target) return `${x.progress} in Folge · Ziel ${x.target} ✓`;
  return x.target ? `${x.progress || 0}/${x.target} in Folge` : `Bestwert ${x.progress || 0}`;
}
export const chStreakNow = x => `aktuell ${x.streak_current || 0} in Folge`;
export function chRuleText(c) {
  if (chIsCount(c)) return `Die meisten ${chCountGradeText(c)} ${chCountFlash(c) ? 'flashen' : 'durchsteigen'}${c.target_count ? ` · Ziel: ${c.target_count}` : ''}${c.gym_name ? ' in ' + c.gym_name : ''}`;
  if (chIsStreak(c)) return `Jede neue ${c.grade_filter}er ${c.streak_mode === 'top' ? 'durchsteigen' : 'flashen'}${c.target_count ? ` · Ziel: ${c.target_count} in Folge` : ' · längste Serie gewinnt'}${c.gym_name ? ' in ' + c.gym_name : ''}`;
  return c.type === 'generic' ?`${c.target_percent}% aller ${c.grade_filter}er-Routen${c.gym_name ? ' in ' + c.gym_name : ''}` : `Feste Routenauswahl${c.gym_name ? ' in ' + c.gym_name : ''}`;
}
export function chTimeText(c) {
  return chIsRelative(c) ? `⏱ ${chFmtMinutes(c.duration_minutes)} ab deinem Start` : `📅 ${chFmtDate(c.start_date)} – ${chFmtDate(c.end_date)}`;
}
export function chState(c, p) {
  const now = Date.now();
  if (p && p.completed_at) return { key: 'done', label: '🏅 Geschafft', deadline: null };
  if (chIsRelative(c)) {
    if (!p || !p.started_at) return { key: 'ready', label: '⏱ Bereit zum Start', deadline: null };
    const dl = new Date(p.started_at).getTime() + c.duration_minutes * 60000;
    return now > dl ? { key: 'ended', label: '⌛ Zeit abgelaufen', deadline: dl } : { key: 'running', label: '🔥 Läuft', deadline: dl };
  }
  const s = new Date(c.start_date).getTime(), e = new Date(c.end_date).getTime();
  if (now < s) return { key: 'upcoming', label: '🗓 Startet bald', deadline: null };
  if (now > e) return { key: 'ended', label: '⌛ Beendet', deadline: e };
  return { key: 'running', label: '🔥 Läuft', deadline: e };
}
export const chCountdown = dl => `<span data-ch-deadline="${dl}" class="font-mono text-emerald-400">noch ${chFmtRemaining((dl - Date.now()) / 1000)}</span>`;
export function chStartTick() {
  if (CH.tick) return;
  CH.tick = setInterval(() => {
    const els = document.querySelectorAll('[data-ch-deadline]');
    if (!els.length) { clearInterval(CH.tick); CH.tick = null; return; }
    els.forEach(el => { const left = (Number(el.dataset.chDeadline) - Date.now()) / 1000; el.textContent = left > 0 ? `noch ${chFmtRemaining(left)}` : 'abgelaufen'; });
  }, 1000);
}

// ---------- Modal & Tabs ----------
export async function openChallengesModal() {
  openModal('challenges-modal');
  chSwitchTab('list');
  await chLoadList();
}
// Liste oder Formular – ohne Umschalter. fromList: Formular aus der Liste geöffnet → Zurück-Pfeil zur Liste
export function chSwitchTab(tab, fromList = false) {
  const title = document.getElementById('ch-modal-title');
  if (title) title.textContent = tab === 'create' ? 'Neue Challenge' : '🏅 Challenges';
  document.getElementById('ch-back-btn')?.classList.toggle('hidden', !(tab === 'create' && fromList));
  document.getElementById('ch-panel-list').classList.toggle('hidden', tab !== 'list');
  document.getElementById('ch-panel-create').classList.toggle('hidden', tab !== 'create');
  if (tab === 'create') chInitCreateForm(); else chLoadList(false);
}
// Routenlisten (js/listen.js) – in Nicht-Community-Hallen hier erreichbar, in Community-Hallen über den Social Tab
export function chOpenRouteLists() { closeModal('challenges-modal'); openRouteListsModal(); }
export function chUpdateFabBadge() {
  const b = document.getElementById('map-fab-challenges-badge'); if (!b) return;
  const n = chInboxInvites.length;
  b.textContent = n; b.classList.toggle('hidden', n === 0); b.classList.toggle('flex', n > 0);
}

// ---------- Aktives Hallenprofil ----------
// Challenges beziehen sich immer nur auf das in der Hallenkarte gewählte Hallenprofil
export function chActiveGym() {
  const name = getMapGymName(), s = scales[name];
  // isShared: Partnerhalle oder Community-Halle – dort gibt es Challenges für alle (is_official). Seit 21.12.2026 darf in einer
  // Community jedes Mitglied welche erstellen (wahlweise nur für ausgewählte Mitglieder), in Partnerhallen nur die Hallenverwaltung.
  // Private Hallen: Challenges nur für dich selbst (Einladungen gab es früher; sie zählten technisch nur bei derselben Halle).
  const isPartner = !!s?.isPartner, isCommunity = !isPartner && !!s?.isCommunity, isShared = isPartner || isCommunity;
  const isAdmin = isShared && partnerRoleFor(name) === 'admin';
  const communityId = isCommunity ? (communityGymMeta[String(s?.db_id)]?.communityId ?? null) : null;
  return { name, id: s?.db_id ?? null, isPartner, isCommunity, isShared, isAdmin, canShare: isCommunity || (isPartner && isAdmin), communityId };
}
// Bezeichnungen der Challenges für alle: „Offiziell“ (Partnerhalle) bzw. „Community“
export const chSharedLabel = gym => gym.isCommunity
  ? { icon: '👥', badge: 'Community', title: 'Community-Challenges', one: 'Community-Challenge', sql: 'supabase_challenges_community.sql',
      hint: 'Für deine Community sichtbar – für alle oder nur für ausgewählte Mitglieder, mit gemeinsamer Bestenliste',
      emptyAdmin: 'Noch keine Community-Challenges – erstelle die erste im Social Tab unter „Challenges“.',
      empty: 'Deine Community hat in dieser Halle aktuell keine Community-Challenges.',
      success: 'Alle Mitglieder deiner Community sehen sie jetzt unter „Community-Challenges“ und können teilnehmen.' }
  : { icon: '🏛', badge: 'Offiziell', title: 'Offizielle Challenges', one: 'Offizielle Challenge', sql: 'supabase_challenges_official.sql',
      hint: 'Für alle Nutzer*innen mit Zugang zu deiner Partnerhalle sichtbar – mit gemeinsamer Bestenliste',
      emptyAdmin: 'Noch keine offiziellen Challenges – erstelle oben mit „Challenge erstellen“ eine Challenge für alle Nutzer*innen deiner Halle.',
      empty: 'Diese Partnerhalle hat aktuell keine offiziellen Challenges.',
      success: 'Alle Nutzer*innen mit Zugang zu deiner Partnerhalle sehen sie jetzt unter „Offizielle Challenges“ und können teilnehmen.' };
export const chSameGym = (c, gym) => gym.id != null && String(c.gym_id) === String(gym.id);

// ---------- Liste ----------
export async function chFetchParticipations() {
  return await supabaseClient.from('challenge_participants')
    .select('*, challenge:challenges(*)')   // eigene Zeilen; * enthält streak_current (Serie), falls SQL schon ausgeführt
    .eq('user_id', currentAuthUser.id).neq('status', 'declined');
}
// Challenges für alle der aktiven Partner- bzw. Community-Halle (für alle Nutzer*innen mit Zugang sichtbar)
export async function chFetchOfficial() {
  CH.official = []; CH.officialMissing = false;
  const gym = chActiveGym();
  if (!gym.isShared || gym.id == null) return;
  const { data, error } = await supabaseClient.from('challenges').select('*').eq('gym_id', gym.id).eq('is_official', true);
  CH.officialMissing = !!error;
  CH.official = error ? [] : (data || []);
}
export async function chLoadList(refresh = true) {
  if (!currentAuthUser) { CH.list = []; CH.official = []; return chRenderList(); }
  let [{ data, error }] = await Promise.all([chFetchParticipations(), chFetchOfficial(), chLoadHidden()]);
  CH.backendMissing = !!error;
  if (error) { CH.list = []; return chRenderList(); }
  CH.list = (data || []).filter(x => x.challenge);
  if (refresh) {
    const gym = chActiveGym();
    const active = CH.list.filter(x => chSameGym(x.challenge, gym) && x.status === 'accepted' && !x.completed_at && chState(x.challenge, x).key === 'running');
    if (active.length) {
      await Promise.all(active.map(x => supabaseClient.rpc('refresh_challenge_progress', { p_challenge_id: x.challenge.id })));
      const r = await chFetchParticipations();
      if (!r.error) CH.list = (r.data || []).filter(x => x.challenge);
    }
  }
  chRenderList();
  chLoadLive().then(chRefreshMapMarks);
}
export function chCardHtml(x) {
  const c = x.challenge, st = chState(c, x), isAdmin = x.role === 'admin', official = !!c.is_official, lbl = chSharedLabel(chActiveGym());
  let actions = '';
  const meId = currentAuthUser?.id;
  const isOwner = isAdmin || c.created_by === meId;
  const canAddPeople = official && isOwner && Array.isArray(c.audience);   // Community-Challenge für ausgewählte Mitglieder
  const hidden = CH.hidden.has(String(c.id));
  if (x.status === 'available') {
    actions = `<button data-on-click="chSetHidden('${c.id}', ${hidden ? 'false' : 'true'})" class="bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold px-3 py-1.5 rounded-lg text-xs transition">${hidden ? 'Einblenden' : 'Ausblenden'}</button>`;
  } else if (x.status === 'invited') {
    actions = `<button data-on-click="chRespond('${c.id}', true)" class="chal-btn ico-cur font-bold px-3 py-1.5 rounded-lg text-xs transition">Annehmen</button>
                   <button data-on-click="chRespond('${c.id}', false)" class="bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold px-3 py-1.5 rounded-lg text-xs transition">Ablehnen</button>`;
  } else {
    if (st.key === 'ready') actions += `<button data-on-click="chStart('${c.id}')" class="chal-btn ico-cur font-bold px-3 py-1.5 rounded-lg text-xs transition">⏵ Jetzt starten</button>`;
    actions += `<button data-on-click="chOpenLeaderboard('${c.id}')" class="bg-slate-700 hover:bg-slate-600 text-slate-100 font-bold px-3 py-1.5 rounded-lg text-xs transition">🏆︎ Bestenliste</button>`;
    if (canAddPeople && !['done', 'ended'].includes(st.key)) actions += `<button data-on-click="chOpenInvite('${c.id}')" class="bg-slate-700 hover:bg-slate-600 text-slate-100 font-bold px-3 py-1.5 rounded-lg text-xs transition">＋ Personen</button>`;
    actions += `<button data-on-click="chDelete('${c.id}', ${isOwner})" title="${isOwner ? 'Challenge für alle löschen' : 'Challenge aus meiner Liste entfernen'}" class="ml-auto bg-slate-800 hover:bg-red-900/60 border border-slate-700 hover:border-red-700 text-slate-400 hover:text-red-300 font-bold px-2.5 py-1.5 rounded-lg text-xs transition">🗑 ${isOwner ? 'Löschen' : official ? 'Verlassen' : 'Entfernen'}</button>`;
  }
  if (!isOwner) actions += meldenKnopfHtml('challenge', c.id, c.title, c.created_by || '', communityGymMeta[String(c.gym_id)]?.communityId || '');
  // Ruhige Zeile mit Ring wie im Fokus (24.12.2026): Regeln, Beschreibung, Bestenliste, Personen, Verlassen erst nach Antippen
  const open = CH.openCards.has(String(c.id)), done = st.key === 'done', joined = x.status === 'accepted';
  const frac = done ? 1 : joined && x.target ? (x.progress || 0) / x.target : null;
  const ring = done ? '✓' : joined ? (x.target && !chIsStreak(c) ? `${x.progress || 0}/${x.target}` : String(x.progress || 0)) : '<span class="ico-cur" style="color:var(--chal)">🏅</span>';
  const sub = !joined ? chTimeText(c)
    : [done || st.key === 'ended' || st.key === 'ready' || st.key === 'upcoming' ? escapeHtmlText(st.label) : '', x.target && !chIsStreak(c) && !chIsCount(c) ? '' : chProgressText(x, c), st.key === 'running' && st.deadline ? chCountdown(st.deadline) : ''].filter(Boolean).join(' · ');
  const main = x.status === 'available' ? `<button type="button" data-on-click="chJoinOfficial('${c.id}')" class="flex-shrink-0 chal-btn ico-cur font-bold px-3 py-1.5 rounded-lg text-xs transition">Teilnehmen</button>` : '';
  return `<div class="chal-card" data-ch-id="${escapeHtmlText(String(c.id))}">
        <div class="flex items-center gap-3 py-2.5">
          <button type="button" data-on-click="chToggleCard('${c.id}')" aria-expanded="${open}" class="flex-1 min-w-0 flex items-center gap-3 text-left">
            ${homeRingHtml(frac, 'var(--chal)', ring, false, 'ch')}
            <span class="flex-1 min-w-0"><span class="block text-sm text-slate-100 leading-snug ${open ? '[overflow-wrap:anywhere]' : 'truncate'}">${escapeHtmlText(c.title)}</span>
              <span class="chal-time ico-cur block text-[11px] truncate">${sub}</span></span>
          </button>${main}<button type="button" data-on-click="chToggleCard('${c.id}')" tabindex="-1" aria-hidden="true" class="flex-shrink-0 self-stretch px-1 text-slate-500"><span class="gc-chevron${open ? ' auf' : ''}">›</span></button>
        </div>
        ${x.status === 'invited' && !open ? `<div class="flex flex-wrap gap-2 pb-3">${actions}</div>` : ''}
        ${open ? `<div class="pb-3 space-y-2">
          <p class="chal-meta ico-cur text-[11px] text-slate-400">${chTypeLabel(c)} · ${escapeHtmlText(chRuleText(c))}</p>
          ${c.description ? `<p class="text-xs text-slate-300 whitespace-pre-line">${escapeHtmlText(c.description)}</p>` : ''}
          <p class="text-[11px] text-slate-400 ico-cur">${[joined ? chTimeText(c) : '', official ? `${lbl.icon} ${lbl.badge}` : '', isOwner ? 'von dir' : '', Array.isArray(c.audience) ? `👥 nur ausgewählte Mitglieder (${c.audience.length + 1})` : ''].filter(Boolean).join(' · ')}</p>
          ${joined && chIsStreak(c) ? `<p class="text-[11px] text-slate-400">${chStreakNow(x)}</p>` : ''}
          <div class="flex flex-wrap gap-2 pt-1">${actions}</div></div>` : ''}</div>`;
}
export function chToggleCard(id) {
  const k = String(id);
  if (CH.openCards.has(k)) CH.openCards.delete(k); else CH.openCards.add(k);
  chRenderList();
}
export function chRenderList() {
  const el = document.getElementById('ch-panel-list'); if (!el) return;
  if (!currentAuthUser) { el.innerHTML = `<div class="text-center text-xs text-slate-400 py-8 space-y-3"><p>Melde dich an, um Challenges zu nutzen.</p><button data-on-click="closeModal('challenges-modal'); openAuthModal('login')" class="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2 px-4 rounded-lg transition">Anmelden</button></div>`; return; }
  if (CH.backendMissing) { el.innerHTML = `<p class="text-xs text-red-300 bg-red-950/30 border border-red-900/50 rounded-lg p-3">Das Challenges-Backend ist noch nicht eingerichtet. Bitte zuerst das Supabase-Skript <b>challenges.sql</b> im SQL-Editor ausführen.</p>`; return; }
  const gym = chActiveGym();
  if (gym.id == null) { el.innerHTML = `<p class="text-xs text-slate-500 text-center py-8">Wähle in der Hallenkarte ein gespeichertes Hallenprofil – Challenges werden immer für das aktive Hallenprofil angezeigt.</p>`; return; }
  const sec = (title, items) => items.length ? `<div class="space-y-2"><h4 class="text-[11px] uppercase font-bold text-slate-400 tracking-wide">${title}</h4><div>${items.map(chCardHtml).join('')}</div></div>` : '';
  const isFinished = x => ['done', 'ended'].includes(chState(x.challenge, x).key);
  const here = CH.list.filter(x => chSameGym(x.challenge, gym));
  // Offizielle Challenges: eigene Teilnahme (falls vorhanden) mit der Challenge zusammenführen
  const byId = new Map(here.map(x => [String(x.challenge.id), x]));
  const official = CH.official.map(c => {
    const x = byId.get(String(c.id));
    return x && x.status !== 'invited' ? x : { challenge: c, status: 'available', role: null, progress: 0, target: null };
  });
  here.filter(x => x.challenge.is_official && !CH.official.some(c => String(c.id) === String(x.challenge.id))).forEach(x => official.push(x));
  const officialAll = official.filter(x => !isFinished(x));
  const isHidden = x => x.status === 'available' && CH.hidden.has(String(x.challenge.id));   // nur nicht angenommene lassen sich ausblenden
  const officialOpen = officialAll.filter(x => !isHidden(x)), officialHidden = officialAll.filter(isHidden);
  const officialDone = official.filter(x => x.status === 'accepted' && isFinished(x));
  const personal = here.filter(x => !x.challenge.is_official);
  const invites = personal.filter(x => x.status === 'invited');
  const mine = personal.filter(x => x.status === 'accepted');
  const active = mine.filter(x => !isFinished(x));
  const finished = [...officialDone, ...mine.filter(isFinished)];

  const title = document.getElementById('ch-panel-gym'); if (title) title.innerText = gym.name || '';
  let officialHtml = '';
  if (gym.isShared) {
    const lbl = chSharedLabel(gym);
    officialHtml = sec(`${lbl.icon} ${lbl.title}`, officialOpen);
    if (!officialOpen.length && !officialHidden.length) {
      const msg = CH.officialMissing
        ? (gym.isAdmin ? `${lbl.title} sind noch nicht eingerichtet – bitte das Supabase-Skript <b>${lbl.sql}</b> ausführen.` : '')
        : gym.canShare ? lbl.emptyAdmin : lbl.empty;
      if (msg) officialHtml = `<div class="space-y-2"><h4 class="text-[11px] uppercase font-bold text-slate-400 tracking-wide">${lbl.icon} ${lbl.title}</h4><p class="text-[11px] text-slate-500 bg-slate-900/60 border border-slate-700/60 rounded-lg px-3 py-2">${msg}</p></div>`;
    }
  }
  if (officialHidden.length) officialHtml += `<div class="space-y-2">
        <button type="button" data-on-click="chToggleShowHidden()" class="w-full text-left text-[11px] font-semibold text-slate-400 hover:text-slate-200 transition">${CH.showHidden ? '▼' : '▶'} Ausgeblendete Challenges (${officialHidden.length})</button>
        ${CH.showHidden ? officialHidden.map(chCardHtml).join('') : ''}</div>`;
  const personalHtml = sec('✉️ Einladungen', invites) + sec(gym.isShared ? '🔥 Meine Challenges' : '🔥 Aktiv', active) + sec('🏁 Abgeschlossen / Beendet', finished);
  // Erstellen: in Community-Hallen über den Social Tab, sonst hier oben
  const create = gym.isCommunity ? '' : `<button type="button" data-on-click="chSwitchTab('create', true)" class="w-full flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-600 hover:border-emerald-500/60 text-slate-200 py-2.5 text-sm font-semibold transition">＋ Challenge erstellen</button>
    <button type="button" data-on-click="chOpenRouteLists()" class="w-full flex items-center justify-between rounded-xl border border-slate-700 hover:border-slate-500 bg-slate-900/60 px-3 py-2.5 text-sm text-slate-200 transition"><span class="flex items-center gap-2"><span class="rl-ico ico-cur">☑</span> Routenlisten</span><span class="text-slate-500 text-xs">▶</span></button>`;
  el.innerHTML = create + officialHtml + (personalHtml || (officialHtml && here.length
    ? '' : `<p class="text-xs text-slate-500 text-center py-6">Noch keine ${gym.isShared ? 'eigenen ' : ''}Challenges in „${escapeHtmlText(gym.name)}“${gym.isCommunity ? ' – erstelle die erste im Social Tab unter „Challenges“.' : '.'}</p>`));
  chStartTick();
}
// Ausblenden (21.12.2026): nicht angenommene Community-/offizielle Challenges verschwinden aus der Liste, unten wieder
// einblendbar. Persönlich, im Konto (user_metadata.hidden_challenges), gilt auf allen Geräten.
export async function chLoadHidden() {
  const meta = (await freshAuthUser())?.user_metadata || {};
  CH.hidden = new Set((Array.isArray(meta.hidden_challenges) ? meta.hidden_challenges : []).map(String));
}
export async function chSetHidden(cid, on) {
  const id = String(cid);
  if (on) CH.hidden.add(id); else CH.hidden.delete(id);
  chRenderList();
  try {
    const { error } = await supabaseClient.auth.updateUser({ data: { hidden_challenges: [...CH.hidden].slice(-200) } });
    if (error) throw error;
  } catch (e) { console.warn('Ausgeblendete Challenges nicht im Konto gespeichert:', e); }
}
export function chToggleShowHidden() { CH.showHidden = !CH.showHidden; chRenderList(); }
export async function chJoinOfficial(cid) {
  const { error } = await supabaseClient.rpc('join_official_challenge', { p_challenge_id: cid });
  if (error) return alert('Fehler: ' + error.message);
  await supabaseClient.rpc('refresh_challenge_progress', { p_challenge_id: cid });
  await chLoadList(false);
}
export async function chRespond(cid, accept) {
  const { error } = await supabaseClient.rpc('respond_to_challenge_invite', { p_challenge_id: cid, p_accept: accept });
  if (error) return alert('Fehler: ' + error.message);
  await chLoadInbox(); renderSocial(); await chLoadList(false);
}
export async function chStart(cid) {
  if (!await uiConfirm('Timer jetzt starten? Ab sofort läuft deine Zeit.')) return;
  const { error } = await supabaseClient.rpc('start_challenge', { p_challenge_id: cid });
  if (error) return alert('Fehler: ' + error.message);
  await chLoadList(false); chOpenLeaderboard(cid);
}

// ---------- Löschen (Admin) / Entfernen (Teilnehmer) ----------
export async function chDelete(cid, asOwner) {
  const item = CH.list.find(x => String(x.challenge.id) === String(cid));
  const title = item?.challenge.title || 'Challenge', me = currentAuthUser?.id;
  if (!me) return;
  const msg = asOwner
    ? `„${title}“ für ALLE Teilnehmer löschen?\nErgebnisse und Bestenliste gehen verloren. Das lässt sich nicht rückgängig machen.`
    : item?.challenge.is_official
      ? `${chSharedLabel(chActiveGym()).one} „${title}“ verlassen?\nDein Eintrag in der Bestenliste wird entfernt. Du kannst jederzeit wieder teilnehmen.`
      : `„${title}“ aus deiner Liste entfernen?\nDu verlässt die Challenge und dein Fortschritt dort wird entfernt.`;
  if (!await uiConfirm(msg)) return;
  let err = null;
  const r = await supabaseClient.rpc(asOwner ? 'delete_challenge' : 'leave_challenge', { p_challenge_id: cid });
  if (r.error) {
    if (/function|schema cache|does not exist|Could not find/i.test(r.error.message)) {
      // Fallback ohne Server-Funktion (benötigt passende Löschrechte / RLS-Policies)
      if (asOwner) {
        await supabaseClient.from('challenge_routes').delete().eq('challenge_id', cid);
        await supabaseClient.from('challenge_participants').delete().eq('challenge_id', cid);
        const d = await supabaseClient.from('challenges').delete().eq('id', cid).select('id');
        err = d.error || (!d.data || !d.data.length ? { message: 'Keine Berechtigung zum Löschen.' } : null);
      } else {
        const d = await supabaseClient.from('challenge_participants').delete().eq('challenge_id', cid).eq('user_id', me).select('challenge_id');
        err = d.error || (!d.data || !d.data.length ? { message: 'Keine Berechtigung zum Entfernen.' } : null);
      }
    } else err = r.error;
  }
  if (err) return alert('Das hat nicht geklappt: ' + err.message + '\n\nBitte einmalig das Supabase-Skript challenges_delete.sql ausführen.');
  if (String(CH.activeId) === String(cid)) closeModal('challenge-leaderboard-modal');
  await chLoadInbox(); renderInboxChallengeInvites(); inboxTeile();
  await chLoadList(false);
  loadPartnerProfiles().then(renderGymScalesView);   // gelöschte offizielle Challenge aus der Hallenkarte entfernen
}

// ---------- Postfach (Einladungen) ----------
export async function chLoadInbox() {
  if (!currentAuthUser) { assignChInboxInvites([]); return; }
  const [{ data, error }, picked] = await Promise.all([
    supabaseClient.from('inbox_messages').select('id, challenge_id, payload, created_at')
      .eq('recipient_id', currentAuthUser.id).eq('type', 'challenge_invite').order('created_at', { ascending: false }),
    chLoadPickedFor()
  ]);
  const old = error ? [] : (data || []);
  const seen = new Set(old.map(m => String(m.challenge_id)));
  assignChInboxInvites([...old, ...picked.filter(m => !seen.has(String(m.challenge_id)))]
    .sort((x, y) => String(y.created_at || '').localeCompare(String(x.created_at || ''))));
}
// Community-Challenges, für die dich jemand ausgewählt hat (audience enthält dich), gelten als Einladung, solange du weder
// teilnimmst noch sie ausgeblendet hast und sie nicht beendet ist (22.12.2026: vorher gab es dafür keinerlei Hinweis, weil
// seit dem Zielgruppen-Modell keine Postfach-Nachrichten mehr verschickt werden). Rein aus den Challenges abgeleitet –
// kein SQL nötig; die Lese-Policy zeigt nur Challenges, deren Zielgruppe dich enthält. Gleiche Form wie inbox_messages,
// dazu picked: true (Knöpfe Teilnehmen/Ausblenden statt Annehmen/Ablehnen).
export async function chLoadPickedFor() {
  const me = currentAuthUser?.id; if (!me) return [];
  try {
    const [{ data: list, error }, { data: parts }] = await Promise.all([
      supabaseClient.from('challenges').select('id, title, gym_id, created_by, created_at, start_date, end_date, duration_minutes, audience')
        .eq('is_official', true).contains('audience', [me]).neq('created_by', me),
      supabaseClient.from('challenge_participants').select('challenge_id').eq('user_id', me),
      chLoadHidden()
    ]);
    if (error || !list?.length) return [];
    const mine = new Set((parts || []).map(x => String(x.challenge_id)));
    const open = list.filter(c => !mine.has(String(c.id)) && !CH.hidden.has(String(c.id)) && chState(c, null).key !== 'ended');
    if (!open.length) return [];
    const ids = [...new Set(open.map(c => c.created_by))];
    const { data: profs } = await supabaseClient.from('profiles').select('id, username').in('id', ids);
    const nameOf = uid => (profs || []).find(p => String(p.id) === String(uid))?.username || 'Jemand';
    return open.map(c => ({ id: 'picked-' + c.id, challenge_id: c.id, created_at: c.created_at, picked: true, inviter_id: c.created_by,
      payload: { inviter_username: nameOf(c.created_by), challenge_title: c.title, gym_name: partnerGymKeyById(c.gym_id) || '' } }));
  } catch (e) { console.warn('Challenge-Auswahl nicht geladen:', e); return []; }
}
export async function chPickedJoin(cid) {
  await chJoinOfficial(cid);
  await chLoadInbox(); renderSocial();   // renderSocial zeichnet auch den Feed neu
}
export async function chPickedHide(cid) {
  await chSetHidden(cid, true);
  assignChInboxInvites(chInboxInvites.filter(m => String(m.challenge_id) !== String(cid)));
  renderSocial();
}
export function renderInboxChallengeInvites() {
  chUpdateFabBadge();
  const el = document.getElementById('inbox-challenge-list'); if (!el) return;
  if (!chInboxInvites.length) { el.innerHTML = ''; inboxTeile(); return; }
  el.innerHTML = chInboxInvites.map(m => {
    const p = m.payload || {};
    return `<div class="bg-slate-900 p-3 rounded-lg border border-slate-700 space-y-2">
          <p class="text-xs text-slate-200">🏅 <b>${escapeHtmlText(p.inviter_username || 'Jemand')}</b> lädt dich zur Challenge <b>„${escapeHtmlText(p.challenge_title || '')}“</b> ein${p.gym_name ? ` <span class="text-slate-500">(${escapeHtmlText(p.gym_name)})</span>` : ''}.</p>
          ${m.picked ? `<div class="flex gap-1.5"><button data-on-click="chPickedJoin('${m.challenge_id}')" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-2.5 py-1 rounded text-xs transition">✋ Teilnehmen</button>
          <button data-on-click="chPickedHide('${m.challenge_id}')" class="bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold px-2.5 py-1 rounded text-xs transition">Ausblenden</button></div></div>` : `<div class="flex gap-1.5"><button data-on-click="chRespond('${m.challenge_id}', true)" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-2.5 py-1 rounded text-xs transition">Annehmen</button>
          <button data-on-click="chRespond('${m.challenge_id}', false)" class="bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold px-2.5 py-1 rounded text-xs transition">Ablehnen</button></div></div>`}`;
  }).join('');
}

// ---------- Leaderboard ----------
export async function chOpenLeaderboard(cid) {
  CH.activeId = cid; CH.routesOpen = false; CH.lbRoutes = []; CH.lbRows = [];
  openModal('challenge-leaderboard-modal');
  document.getElementById('ch-lb-body').innerHTML = '<p class="text-xs text-slate-500 text-center py-6">Lade…</p>';
  if (!CH.list.find(x => x.challenge.id === cid)) await chLoadList(false);
  await chLoadLeaderboard();
}
export async function chLoadLeaderboard() {
  const cid = CH.activeId; if (!cid) return;
  await supabaseClient.rpc('refresh_challenge_progress', { p_challenge_id: cid });
  const { data, error } = await supabaseClient.rpc('get_challenge_leaderboard', { p_challenge_id: cid });
  if (error) { document.getElementById('ch-lb-body').innerHTML = `<p class="text-xs text-red-400">${escapeHtmlText(error.message)}</p>`; return; }
  CH.lbRows = data || [];
  const item = CH.list.find(x => x.challenge.id === cid);
  if (item && chIsStreak(item.challenge)) {   // aktuelle Serie steht nicht in der Bestenliste → eigene Zeile frisch lesen
    const { data: own } = await supabaseClient.from('challenge_participants').select('*').eq('challenge_id', cid).eq('user_id', currentAuthUser.id).maybeSingle();
    if (own) Object.assign(item, own);
  }
  CH.removal = null;
  try {   // Hinweis „seit Beginn abgeschraubt/gelöscht“ (SQL 17v; fehlt es, bleibt der Hinweis weg)
    const { data: info } = await supabaseClient.rpc('challenge_removal_info', { p_ids: [cid] });
    if (Array.isArray(info) && info[0]) CH.removal = { archived: info[0].archived || 0, deleted: info[0].deleted || 0 };
  } catch (e) { /* ohne Hinweis */ }
  if (CH.routesOpen) await chLoadRoutes();
  chRenderLeaderboard();
}
// Eigenen Fortschritt in der Bestenliste verbergen / wieder zeigen (je Challenge, SQL 17y)
export async function chSetHideProgress(cid, hide) {
  const { error } = await supabaseClient.rpc('challenge_set_hide_progress', { p_challenge_id: cid, p_hide: !!hide });
  if (error) {
    alert(/challenge_set_hide_progress|function/i.test(error.message || '') ? 'Dafür fehlt noch ein Datenbank-Update (supabase_privacy_cleanup.sql).' : 'Fehler beim Speichern: ' + error.message);
    return;
  }
  const r = CH.lbRows.find(x => x.user_id === currentAuthUser.id);
  if (r) r.hidden = !!hide;
  chRenderLeaderboard();
}
// Bestenliste je Challenge: mit Namen / mit Decknamen (nur Community-Challenges) / Fortschritt privat (SQL 17za)
export async function chSetLbMode(cid, mode) {
  const { error } = await supabaseClient.rpc('challenge_set_lb_mode', { p_challenge_id: cid, p_mode: mode });
  if (error) {
    alert(/challenge_set_lb_mode|function/i.test(error.message || '') ? 'Dafür fehlt noch ein Datenbank-Update (supabase_social_fine_shares.sql).' : 'Fehler beim Speichern: ' + error.message);
    return;
  }
  const r = CH.lbRows.find(x => x.user_id === currentAuthUser.id);
  if (r) { r.hidden = mode === 'private'; r.lb_mode = mode; }
  chRenderLeaderboard();
}
export function chLbModeHtml(c, myRow) {
  const id = jsAttrArg(String(c.id));
  if (!myRow.lb_mode) {   // ohne SQL 17za: Schalter aus Phase B
    return `<div class="flex items-center gap-3 pt-1.5 border-t border-slate-700/70">
            <span class="flex-1 min-w-0"><span class="block text-[11px] font-semibold text-slate-200">Fortschritt für andere verbergen</span>
              <span class="block text-[10px] text-slate-500 leading-tight">${myRow.hidden ? 'Andere sehen nur, dass du teilnimmst – ohne Platz, Routen und Zeit.' : 'Andere Teilnehmende sehen deinen Platz in der Bestenliste.'}</span></span>
            ${socToggle(!!myRow.hidden, `chSetHideProgress(${id}, ${myRow.hidden ? 'false' : 'true'})`)}</div>`;
  }
  const inCommunity = !!communityGymMeta[String(c.gym_id)];
  const opts = [['name', 'Mit Namen'], ...(inCommunity ? [['alias', 'Deckname']] : []), ['private', 'Privat']];
  const alias = inCommunity ? (myCommunities || []).find(x => String(x.id) === String(communityGymMeta[String(c.gym_id)]?.communityId))?.my_alias : '';
  const txt = { name: 'Andere Teilnehmende sehen deinen Namen und Platz.',
    alias: `Andere sehen deinen Platz unter dem Decknamen${alias ? ` „${escapeHtmlText(alias)}“` : ''} – Freund*innen sehen deinen Namen.`,
    private: 'Andere sehen nur, dass du teilnimmst – ohne Platz, Routen und Zeit.' }[myRow.lb_mode] || '';
  return `<div class="pt-1.5 border-t border-slate-700/70 space-y-1.5">
            <span class="block text-[11px] font-semibold text-slate-200">In der Bestenliste</span>
            <div class="soc-seg">${opts.map(([v, l]) => `<button type="button" class="${myRow.lb_mode === v ? 'on' : ''}" data-on-click="chSetLbMode(${id}, ${jsAttrArg(v)})">${l}</button>`).join('')}</div>
            <span class="block text-[10px] text-slate-500 leading-tight">${txt}</span></div>`;
}
// Unauffälliger Hinweis, nur wenn seit Beginn der Challenge wirklich Routen abgeschraubt oder gelöscht wurden
export function chRemovalNoteHtml() {
  const r = CH.removal;
  if (!r || (!r.archived && !r.deleted)) return '';
  if (chIsStreak(CH.list.find(x => x.challenge.id === CH.activeId)?.challenge)) return '';   // Serie: Abschrauben ohne Durchstieg reißt sie (steht in der Routenliste)
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const parts = [r.archived ? n(r.archived, 'Route abgeschraubt', 'Routen abgeschraubt') : '', r.deleted ? n(r.deleted, 'Route gelöscht', 'Routen gelöscht') : ''].filter(Boolean);
  return `<p class="text-[10px] text-slate-500 leading-snug">Seit Beginn: ${parts.join(' · ')}. Sie zählen nur noch, wenn du sie vorher geschafft hattest.</p>`;
}
export function chRowMetric(r, c) {
  let s = chIsStreak(c) ? `${r.progress || 0} in Folge` : chIsCount(c) ? `${r.progress || 0} ${chCountUnit(c, r.progress || 0)}` : `${r.progress}/${r.target || '?'} Routen`;
  if (r.completed_at) s += chIsRelative(c) && r.duration_seconds != null ? ` · ⏱ ${chFmtDuration(r.duration_seconds)}` : ` · ${chFmtDate(r.completed_at)}`;
  return s;
}
export function chPodiumHtml(rows, c, meId) {
  const top = rows.slice(0, 3).filter(r => r.progress > 0 || r.completed_at);
  if (!top.length) return '<p class="text-xs text-slate-500 text-center py-4">Noch hat niemand Routen geschafft – sei die/der Erste! 🚀</p>';
  const styles = [
    { h: 'h-24', bg: 'from-gold/70 to-gold' },
    { h: 'h-16', bg: 'from-slate-200 to-slate-400' },
    { h: 'h-12', bg: 'from-slate-500 to-slate-600' }];
  const order = [1, 0, 2].filter(i => top[i]);
  return `<div class="flex items-end justify-center gap-2 pt-2">${order.map(i => {
    const r = top[i], s = styles[i];
    return `<div class="flex-1 min-w-0 flex flex-col items-center text-center">
          <span class="mb-1">${socLbRoboHtml(r, i === 0 ? 48 : 40)}</span>
          <p class="text-xs font-bold truncate w-full ${r.user_id === meId ? 'text-emerald-400' : 'text-slate-100'}">${escapeHtmlText(r.username || '?')}</p>
          <p class="text-[10px] text-slate-400 leading-tight mb-1">${escapeHtmlText(chRowMetric(r, c))}</p>
          <div class="w-full ${s.h} rounded-t-lg bg-gradient-to-b ${s.bg} flex items-start justify-center pt-1 text-slate-900 font-extrabold text-lg">${i + 1}</div></div>`;
  }).join('')}</div>`;
}
export function chMeldenPerson() {
  const c = CH.list.find(x => x.challenge.id === CH.activeId)?.challenge;
  openMeldenAuswahl(CH.lbRows.map(r => ({ id: r.user_id, name: r.username || '?' })), communityGymMeta[String(c?.gym_id)]?.communityId || '');
}
export function chRenderLeaderboard() {
  const item = CH.list.find(x => x.challenge.id === CH.activeId); if (!item) return;
  const c = item.challenge, me = currentAuthUser.id;
  // Wer „Fortschritt für andere verbergen“ eingeschaltet hat, steht ohne Platz und Zahlen unter der Rangliste (SQL 17y)
  const joined = CH.lbRows.filter(r => r.status === 'accepted'), invited = CH.lbRows.filter(r => r.status === 'invited');
  const accepted = joined.filter(r => !r.hidden || r.user_id === me), privateRows = joined.filter(r => r.hidden && r.user_id !== me);
  const myRow = accepted.find(r => r.user_id === me) || {};
  const mine = { ...item, ...myRow };
  const st = chState(c, mine);
  const pct = mine.target ? Math.min(100, Math.round((mine.progress / mine.target) * 100)) : 0;
  document.getElementById('ch-lb-title').textContent = c.title;
  document.getElementById('ch-lb-sub').textContent = `${c.is_official ? (l => `${l.icon} ${l.one} · `)(chSharedLabel(chActiveGym())) : ''}${chRuleText(c)} · ${chTimeText(c).replace(/^[^ ]+ /, '')}`;
  const canInvite = c.is_official && Array.isArray(c.audience) && (item.role === 'admin' || c.created_by === me);   // Personen hinzufügen
  const canLog = st.key === 'running';
  const rest = accepted.slice(0, 3).filter(r => r.progress > 0 || r.completed_at).length ? accepted.slice(3) : accepted;
  const rankOf = r => accepted.indexOf(r) + 1;

  document.getElementById('ch-lb-body').innerHTML = `
        <div class="bg-slate-900 border border-slate-700 rounded-xl p-3 space-y-2">
          <div class="flex justify-between items-center text-xs"><span class="font-semibold text-slate-200"><span>${escapeHtmlText(st.label)}</span> ${st.key === 'running' && st.deadline ? '· ' + chCountdown(st.deadline) : ''}</span><span class="text-emerald-400 font-bold">${chProgressText(mine, c)}</span></div>
          ${!chOpenGoal(c) || mine.target ? `<div class="h-2 bg-slate-700 rounded-full overflow-hidden"><div class="h-full bg-emerald-500" style="width:${pct}%"></div></div>` : ''}
          ${chIsStreak(c) ? `<div class="flex items-center text-[11px] text-slate-400"><span>${chStreakNow({ streak_current: item.streak_current })}</span>${uiInfoBtnHtml('ch-regel-info')}</div><p id="ch-regel-info" class="hidden text-[11px] text-slate-400">Reihenfolge nach Schraubdatum – wann du kletterst, ist egal. ${c.streak_mode === 'top' ? 'Wird eine Route abgeschraubt, bevor du sie geschafft hast, reißt die Serie.' : 'Ein Versuch ohne Flash reißt die Serie – ebenso eine Route, die abgeschraubt wird, bevor du sie geflasht hast.'}</p>` : ''}
          ${chIsCount(c) ? `<div class="flex items-center text-[11px] text-slate-400"><span>Regeln</span>${uiInfoBtnHtml('ch-regel-info')}</div><p id="ch-regel-info" class="hidden text-[11px] text-slate-400">Es zählen verschiedene Routen – jede nur einmal, Wiederholungen nicht extra. ${chCountFlash(c) ? 'Nur Flashes im Zeitraum zählen.' : 'Top oder Flash im Zeitraum zählt.'}${mine.target ? '' : ' Wer am Ende die meisten hat, gewinnt.'}</p>` : ''}
          ${st.key === 'ready' ? `<button data-on-click="chStart('${c.id}')" class="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2 rounded-lg text-xs transition">⏵ Challenge jetzt starten (${chFmtMinutes(c.duration_minutes)})</button>` : ''}
          ${chRemovalNoteHtml()}
          ${myRow.user_id ? chLbModeHtml(c, myRow) : ''}
        </div>
        ${chPodiumHtml(accepted, c, me)}
        ${rest.length ? `<div class="space-y-1">${rest.map(r => `<div class="flex items-center gap-2 bg-slate-900/60 border border-slate-700/60 rounded-lg px-3 py-2 text-xs ${r.user_id === me ? 'border-emerald-500/50' : ''}"><span class="w-5 text-slate-500 font-bold">${rankOf(r)}</span>${socLbRoboHtml(r, 22)}<span class="flex-1 truncate text-slate-200 font-medium">${escapeHtmlText(r.username || '?')}</span><span class="text-slate-400">${escapeHtmlText(chRowMetric(r, c))}</span></div>`).join('')}</div>` : ''}
        ${privateRows.length ? `<p class="text-[11px] text-slate-500">🔒 Nehmen auch teil, Fortschritt privat: ${privateRows.map(r => escapeHtmlText(r.username || '?')).join(', ')}</p>` : ''}
        ${invited.length ? `<p class="text-[11px] text-slate-500">Eingeladen, noch offen: ${invited.map(r => escapeHtmlText(r.username || '?')).join(', ')}</p>` : ''}
        <button data-on-click="chToggleRoutes()" class="w-full text-left bg-slate-900 border border-slate-700 hover:border-slate-500 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-200 transition">${CH.routesOpen ? '▼' : '▶'} Routen &amp; Durchstiege eintragen</button>
        ${CH.routesOpen ? chRoutesHtml(canLog, st) : ''}
        <div class="flex gap-2">${canInvite && !['done', 'ended'].includes(st.key) ? `<button data-on-click="chOpenInvite('${c.id}')" class="flex-1 bg-slate-700 hover:bg-slate-600 text-slate-100 font-bold py-2.5 rounded-xl text-sm transition">＋ Personen hinzufügen</button>` : ''}</div>
        ${joined.concat(invited).some(r => r.user_id !== me && !isBlocked(r.user_id)) ? '<button type="button" data-on-click="chMeldenPerson()" class="mx-auto block rounded-lg border border-slate-700 px-3 py-1.5 text-[11px] text-slate-400 hover:border-slate-500 hover:text-slate-200">Person melden oder blockieren</button>' : ''}`;
  chStartTick();
}

// ---------- Routen der Challenge & Durchstiege eintragen ----------
export async function chToggleRoutes() {
  CH.routesOpen = !CH.routesOpen;
  if (CH.routesOpen) await chLoadRoutes();
  chRenderLeaderboard();
}
export async function chLoadRoutes() {
  const c = CH.list.find(x => x.challenge.id === CH.activeId)?.challenge; if (!c) return;
  let q = supabaseClient.from('gym_map_routes').select('id, grade, hold_color, name, sector_name, archived_at, set_date, map_route_interactions(user_id, status, topped_at, repeated_at)');
  if (c.type === 'specific') {
    const { data: cr } = await supabaseClient.from('challenge_routes').select('route_id').eq('challenge_id', c.id);
    const ids = (cr || []).map(r => r.route_id);
    if (!ids.length) { CH.lbRoutes = []; return; }
    q = q.in('id', ids);
  } else q = q.eq('gym_id', c.gym_id);
  const [{ data }, asc] = await Promise.all([q,
    supabaseClient.from('challenge_ascents').select('route_id, at').eq('challenge_id', c.id).eq('user_id', currentAuthUser.id)]);
  CH.ascentsMissing = !!asc.error;
  CH.lbAscents = new Map((asc.data || []).map(a => [String(a.route_id), a.at]));
  // Abgeschraubte Routen bleiben ausgegraut in der Liste (seit 21.12.2026); bei „Halle + Level“ nur die seit Beginn der Challenge
  const since = Date.parse(c.start_date || c.created_at) || 0;
  if (chIsStreak(c)) {   // Serie: neu geschraubte Routen des Grads in Schraubreihenfolge, abgeschraubte bleiben (reißen ggf.)
    const order = { done: 0, open: 1, broken: 2 };
    CH.lbRoutes = (data || []).map(r => {
      const i = (r.map_route_interactions || []).find(x => x.user_id === currentAuthUser.id);
      const route = { id: r.id, grade: r.grade, color: r.hold_color, name: r.name, sector: r.sector_name, archived: !!r.archived_at,
        archivedAt: r.archived_at, setDate: r.set_date, status: i?.status || 'open', toppedAt: i?.topped_at || null };
      route.interaction = { status: route.status, toppedAt: route.toppedAt };
      route.streak = chStreakIn(c, route) ? chStreakState(c, route) : null;
      return route;
    }).filter(r => r.streak).sort((a, b) => String(a.setDate).localeCompare(String(b.setDate)) || order[a.streak] - order[b.streak]);
    return;
  }
  CH.lbRoutes = (data || [])
    .filter(r => c.type === 'specific' || chGradeMatch(c, r))
    .filter(r => !r.archived_at || c.type === 'specific' || Date.parse(r.archived_at) >= since)
    .map(r => ({ id: r.id, grade: r.grade, color: r.hold_color, name: r.name, sector: r.sector_name, archived: !!r.archived_at,
      ...(i => ({ status: i?.status || 'open', toppedAt: i?.topped_at || null, repeatedAt: i?.repeated_at || null }))((r.map_route_interactions || []).find(i => i.user_id === currentAuthUser.id)) }))
    .sort((a, b) => (a.archived - b.archived) || parseLevelNumber(a.grade) - parseLevelNumber(b.grade) || String(a.name || '').localeCompare(String(b.name || ''), 'de'));
}
// Stand im Zeitraum der Challenge (wie die Hallenkarte, chRouteDoneAt): früher geschaffte Routen zählen erst nach einem neuen Durchstieg
export function chRoutesHtml(canLog, st) {
  const sc = CH.list.find(x => x.challenge.id === CH.activeId)?.challenge;
  if (chIsStreak(sc) && !CH.lbRoutes.length) return `<p class="text-xs text-slate-500 text-center py-3">Seit dem Start wurde noch keine neue ${sc.grade_filter}er geschraubt – die Serie beginnt mit der ersten.</p>`;
  if (!CH.lbRoutes.length) return '<p class="text-xs text-slate-500 text-center py-3">Keine Routen gefunden.</p>';
  const item = CH.list.find(x => x.challenge.id === CH.activeId);
  const l = item ? { c: item.challenge, p: item, ascents: CH.lbAscents || new Map() } : null;
  const hasWindow = l && (!chIsRelative(l.c) || l.p.started_at);
  const hint = canLog ? '' : `<p class="text-[11px] text-slate-400">${st.key === 'ready' ? 'Starte zuerst den Timer, damit Durchstiege zählen.' : 'Die Challenge läuft aktuell nicht – Durchstiege zählen nicht.'}</p>`;
  if (l && chIsStreak(l.c)) return hint + chStreakRoutesHtml(l.c, canLog);
  if (l && chCountFlash(l.c)) return hint + chCountFlashRoutesHtml(l, canLog, hasWindow);
  return hint +`<div class="max-h-64 overflow-y-auto space-y-1">${CH.lbRoutes.map(r => {
    const done = hasWindow ? chRouteDoneAt(l, { id: r.id, interaction: r }) : null, before = !done && chIsTop(r.status);
    const dot = holdColorBg(r.color, '#71717a'), rid = jsAttrArg(String(r.id));
    const btn = (s, label, cls) => `<button ${canLog ? '' : 'disabled'} data-on-click="chLogRoute(${rid}, '${s}')" class="${cls} px-2 py-1 rounded text-[11px] font-bold transition ${canLog ? '' : 'opacity-40'}">${label}</button>`;
    let right;
    if (r.archived) right = (done ? `<span>${done.how === 'top' && r.status === 'flashed' ? '⚡' : '🏆'}</span>` : '')
      + '<span class="text-[10px] text-slate-500 whitespace-nowrap">abgeschraubt</span>';
    else if (done) right = `<span>${done.how === 'top' && r.status === 'flashed' ? '⚡' : '🏆'}</span>`
      + (done.how === 'ascent' ? btn('unagain', '↺', 'bg-slate-700 text-slate-300') : done.how === 'top' ? btn('open', '↺', 'bg-slate-700 text-slate-300') : '');
    else if (before) right = `<span class="text-[10px] text-slate-500 whitespace-nowrap">schon mal geschafft</span>${btn('again', '✓ Nochmal geschafft', 'chal-btn ico-cur')}`;
    else right = btn('topped', '✓ Durchstieg', 'bg-emerald-600 text-white') + btn('flashed', '⚡', 'bg-gold text-slate-900');
    return `<div class="flex items-center gap-2 bg-slate-900/60 border border-slate-700/60 rounded-lg px-2.5 py-1.5 text-xs${r.archived ? ' opacity-50' : ''}">
          <span class="w-3 h-3 rounded-full border border-slate-600 flex-shrink-0" style="background:${dot}"></span>
          <span class="font-bold text-slate-200 w-8">${escapeHtmlText(chCleanGrade(r.grade))}</span>
          <span class="flex-1 truncate text-slate-300">${escapeHtmlText(r.name || holdColorLabel(r.color) || 'Route')}${r.sector ? ` <span class="text-slate-500">· ${escapeHtmlText(r.sector)}</span>` : ''}</span>
          ${right}</div>`;
  }).join('')}</div>`;
}
// Serie: Routen in Schraubreihenfolge mit Stand; Eintragen nur, was die Serie fortsetzt (im Flash-Modus nur ⚡)
export function chStreakRoutesHtml(c, canLog) {
  const flash = c.streak_mode !== 'top';
  return `<div class="max-h-64 overflow-y-auto space-y-1">${CH.lbRoutes.map(r => {
    const dot = holdColorBg(r.color, '#71717a'), rid = jsAttrArg(String(r.id));
    const btn = (s, label, cls) => `<button ${canLog ? '' : 'disabled'} data-on-click="chLogRoute(${rid}, '${s}')" class="${cls} px-2 py-1 rounded text-[11px] font-bold transition ${canLog ? '' : 'opacity-40'}">${label}</button>`;
    let right;
    if (r.streak === 'done') right = `<span class="ico-cur" style="color: var(--chal)">${r.status === 'flashed' ? '⚡' : '✓'}</span>${btn('open', '↺', 'bg-slate-700 text-slate-300')}`;
    else if (r.streak === 'broken') right = `<span class="text-[10px] text-slate-500 whitespace-nowrap">${r.archived ? 'abgeschraubt' : 'nicht geflasht'} · gerissen</span>`;
    else right = flash ? btn('flashed', '⚡ Flash', 'bg-gold text-slate-900 ico-cur') : btn('topped', '✓ Durchstieg', 'bg-emerald-600 text-white ico-cur') + btn('flashed', '⚡', 'bg-gold text-slate-900 ico-cur');
    return `<div class="flex items-center gap-2 bg-slate-900/60 border border-slate-700/60 rounded-lg px-2.5 py-1.5 text-xs${r.streak === 'broken' ? ' opacity-50' : ''}">
          <span class="w-3 h-3 rounded-full border border-slate-600 flex-shrink-0" style="background:${dot}"></span>
          <span class="text-[10px] text-slate-500 w-10 flex-shrink-0">${escapeHtmlText(r.setDate ? new Date(r.setDate + 'T00:00:00').toLocaleDateString(window.getLang && getLang() === 'en' ? 'en-GB' : 'de-DE', { day: '2-digit', month: '2-digit' }) : '')}</span>
          <span class="flex-1 truncate text-slate-300">${escapeHtmlText(r.name || holdColorLabel(r.color) || 'Route')}${r.sector ? ` <span class="text-slate-500">· ${escapeHtmlText(r.sector)}</span>` : ''}</span>
          ${right}</div>`;
  }).join('')}</div>`;
}
// Sammeln im Flash-Modus: geflasht im Zeitraum ⚡ (↺), schon probiert/geschafft = kein Flash mehr möglich, sonst ⚡ Flash
export function chCountFlashRoutesHtml(l, canLog, hasWindow) {
  return `<div class="max-h-64 overflow-y-auto space-y-1">${CH.lbRoutes.map(r => {
    const s = hasWindow ? chCountFlashState(l, { id: r.id, interaction: r }) : (r.status === 'open' ? 'open' : 'gone');
    const dot = holdColorBg(r.color, '#71717a'), rid = jsAttrArg(String(r.id));
    const btn = (st, label, cls) => `<button ${canLog ? '' : 'disabled'} data-on-click="chLogRoute(${rid}, '${st}')" class="${cls} px-2 py-1 rounded text-[11px] font-bold transition ${canLog ? '' : 'opacity-40'}">${label}</button>`;
    let right;
    if (s === 'done') right = `<span class="ico-cur" style="color: var(--chal)">⚡</span>${r.archived ? '' : btn('open', '↺', 'bg-slate-700 text-slate-300')}`;
    else if (r.archived) right = '<span class="text-[10px] text-slate-500 whitespace-nowrap">abgeschraubt</span>';
    else if (s === 'gone') right = '<span class="text-[10px] text-slate-500 whitespace-nowrap">kein Flash mehr möglich</span>';
    else right = btn('flashed', '⚡ Flash', 'bg-gold text-slate-900 ico-cur');
    return `<div class="flex items-center gap-2 bg-slate-900/60 border border-slate-700/60 rounded-lg px-2.5 py-1.5 text-xs${s === 'gone' || r.archived ? ' opacity-50' : ''}">
          <span class="w-3 h-3 rounded-full border border-slate-600 flex-shrink-0" style="background:${dot}"></span>
          <span class="font-bold text-slate-200 w-8">${escapeHtmlText(chCleanGrade(r.grade))}</span>
          <span class="flex-1 truncate text-slate-300">${escapeHtmlText(r.name || holdColorLabel(r.color) || 'Route')}${r.sector ? ` <span class="text-slate-500">· ${escapeHtmlText(r.sector)}</span>` : ''}</span>
          ${right}</div>`;
  }).join('')}</div>`;
}
export async function chLogRoute(sid, status) {
  const rid = chNormId(sid), me = currentAuthUser.id;
  const wasDone = !!CH.lbRows.find(r => r.user_id === me)?.completed_at;
  // Schon früher getoppte Route nochmal geschafft: nur für die Challenge speichern (ursprünglicher Top bleibt unverändert)
  if (status === 'again' || status === 'unagain') {
    if (CH.ascentsMissing) return alert('Dafür fehlt noch das Supabase-Skript supabase_challenge_ascents.sql.');
    const { error } = status === 'again'
      ? await supabaseClient.from('challenge_ascents').insert({ challenge_id: CH.activeId, route_id: rid, user_id: me })
      : await supabaseClient.from('challenge_ascents').delete().eq('challenge_id', CH.activeId).eq('route_id', rid).eq('user_id', me);
    if (error && !/duplicate|unique/i.test(error.message)) return alert('Fehler beim Speichern: ' + error.message);
    const live = CH.live.find(x => String(x.c.id) === String(CH.activeId));
    if (live) { if (status === 'again') live.ascents.set(String(rid), new Date().toISOString()); else live.ascents.delete(String(rid)); }
    chRefreshMapMarks();
  } else {
    const local = mapRoutes.find(r => String(r.id) === String(rid));
    const prev = CH.lbRoutes.find(r => String(r.id) === String(rid))?.status || 'open';
    const row = { route_id: rid, user_id: me, status };
    if (chIsTop(status)) { if (!chIsTop(prev)) row.topped_at = new Date().toISOString(); } else { row.topped_at = null; row.repeated_at = null; }
    if (status === 'flashed') row.attempts = 1;
    if (status === 'open') row.attempts = null;
    const { error } = await supabaseClient.from('map_route_interactions').upsert(row, { onConflict: 'route_id, user_id' });
    if (error) return alert('Fehler beim Speichern: ' + error.message);
    if (local && status !== 'open') endGymPauseOnActivity(local.gymName);
    if (local) {   // eigene Hallenkarte synchron halten
      const x = recordRouteProgress(rid, prev, status, status === 'flashed' ? 1 : null);
      const before = { ...(local.interaction || {}) };
      local.interaction = { ...(local.interaction || {}), status, toppedAt: x.toppedAt, attempts: x.attempts ?? null, ...(chIsTop(status) ? {} : { repeatedAt: null }) };
      await logRouteActivity(local, before, { ...local.interaction, projectAt: x.projectAt ?? before.projectAt });
      try { renderMapView(); renderHome(); } catch (e) { /* nicht kritisch */ }
    }
  }
  await chLoadRoutes(); await chLoadLeaderboard();
  if (!wasDone && CH.lbRows.find(r => r.user_id === me)?.completed_at) { alert('🏅 Challenge geschafft! Glückwunsch!'); loadFriendsAndSocialFeed(); }
  chLoadList(false);
}
// Wird nach dem Speichern einer Routen-Interaktion in der Hallenkarte aufgerufen
export async function challengesOnRouteSaved() {
  if (!currentAuthUser) return;
  try {
    const { data } = await supabaseClient.from('challenge_participants').select('challenge_id')
      .eq('user_id', currentAuthUser.id).eq('status', 'accepted').is('completed_at', null);
    if (data && data.length) await chAfterLiveChange(data.map(r => r.challenge_id));
  } catch (e) { /* Challenges-Backend evtl. nicht eingerichtet */ }
}

// ---------- Challenges in der Hallenkarte (21.12.2026) ----------
// Laufende Challenges, an denen ich teilnehme: Kasten in der Routenkarte („Für Challenge abhaken“) und Markierung an
// Routenpunkten, die mir dort noch fehlen. Es zählen nur Durchstiege im Zeitraum der Challenge: Top/Flash (topped_at),
// „Wiederholt“ (repeated_at) oder – bei schon früher getoppten Routen – ein eigener Eintrag in challenge_ascents
// (der ursprüngliche Top bleibt dabei unverändert). Gleiche Regel wie refresh_challenge_progress (supabase_challenge_ascents.sql).
export async function chLoadLive() {
  CH.live = [];
  if (!currentAuthUser) return;
  try {
    const { data, error } = await chFetchParticipations();
    if (error) return;
    const run = (data || []).filter(x => x.challenge && x.status === 'accepted' && chLiveRunning(x));
    if (!run.length) return;
    const ids = run.map(x => x.challenge.id);
    const specIds = run.filter(x => x.challenge.type === 'specific').map(x => x.challenge.id);
    const [cr, asc] = await Promise.all([
      specIds.length ? supabaseClient.from('challenge_routes').select('challenge_id, route_id').in('challenge_id', specIds) : { data: [] },
      supabaseClient.from('challenge_ascents').select('challenge_id, route_id, at').eq('user_id', currentAuthUser.id).in('challenge_id', ids)]);
    CH.ascentsMissing = !!asc.error;
    CH.live = run.map(x => {
      const c = x.challenge, cid = String(c.id);
      return { c, p: x,
        routeIds: c.type === 'specific' ? new Set((cr.data || []).filter(r => String(r.challenge_id) === cid).map(r => String(r.route_id))) : null,
        ascents: new Map((asc.data || []).filter(a => String(a.challenge_id) === cid).map(a => [String(a.route_id), a.at])) };
    });
  } catch (e) { CH.live = []; }   // Challenges-Backend evtl. nicht eingerichtet
}
// Auch nach dem Abschluss bis zum Ende des Zeitraums: Kasten (mit ↺) und graue Wimpel bleiben sichtbar
export const chLiveRunning = x => chState(x.challenge, { ...x, completed_at: null }).key === 'running';
// Zeitraum in ms: fester Zeitraum bzw. ab dem eigenen Start
export function chWindow(l) {
  const c = l.c;
  if (chIsRelative(c)) { const s = Date.parse(l.p.started_at); return { start: s, end: s + c.duration_minutes * 60000 }; }
  return { start: Date.parse(c.start_date), end: Date.parse(c.end_date) };
}
// Laufende Challenges, zu denen die Route gehört
export function chLiveFor(route) {
  if (!route || !CH.live?.length) return [];
  const gymId = scales[route.gymName]?.db_id;
  return CH.live.filter(l => chLiveRunning(l.p) && (l.routeIds
    ? l.routeIds.has(String(route.id))
    : gymId != null && String(gymId) === String(l.c.gym_id) && !routeIsClimb(route) && chGradeMatch(l.c, route)
      && (!chIsStreak(l.c) || chStreakIn(l.c, route))));
}
// Zählt die Route schon für diese Challenge? → { at, how: 'ascent' | 'top' | 'repeat' } oder null
export function chRouteDoneAt(l, route) {
  const w = chWindow(l), inWin = iso => { const t = iso ? Date.parse(iso) : NaN; return t >= w.start && t <= w.end; };
  const it = route.interaction || {}, top = chIsTop(it.status);
  if (chCountFlash(l.c)) return it.status === 'flashed' && inWin(it.toppedAt) ? { at: it.toppedAt, how: 'top' } : null;
  const a = l.ascents.get(String(route.id));
  const hits = [a && inWin(a) && { at: a, how: 'ascent' }, top && inWin(it.toppedAt) && { at: it.toppedAt, how: 'top' },
    top && inWin(it.repeatedAt) && { at: it.repeatedAt, how: 'repeat' }].filter(Boolean);
  return hits.sort((x, y) => Date.parse(x.at) - Date.parse(y.at))[0] || null;
}
// Sammeln im Flash-Modus: 'done' = im Zeitraum geflasht, 'open' = noch nie probiert, 'gone' = kein Flash mehr möglich
export function chCountFlashState(l, route) {
  if (chRouteDoneAt(l, route)) return 'done';
  return (route.interaction?.status || 'open') === 'open' ? 'open' : 'gone';
}
// Markierung am Routenpunkt: 'open' = fehlt mir in einer laufenden Challenge noch (orange), 'done' = überall geschafft (grau), sonst null
export function chRouteMarkState(route) {
  // Serie: gerissene Routen bekommen keinen Wimpel (dort ist nichts mehr zu holen)
  const marks = chLiveFor(route).map(l => chCountFlash(l.c) ? ({ done: 'done', open: 'open', gone: null })[chCountFlashState(l, route)]
    : !chIsStreak(l.c) ? (chRouteDoneAt(l, route) ? 'done' : 'open')
    : ({ done: 'done', open: 'open', broken: null })[chStreakState(l.c, route)]);
  return marks.includes('open') ? 'open' : marks.includes('done') ? 'done' : null;
}

// Kasten in der Routenkarte (über den Statusknöpfen)
export function chRenderRouteBox() {
  const box = document.getElementById('mri-challenge-box'); if (!box) return;
  const route = mapRoutes.find(r => String(r.id) === String(activeInteractionRouteId));
  const lives = currentAuthUser && route && !inRouteBuildMode() ? chLiveFor(route) : [];
  box.classList.toggle('hidden', !lives.length);
  if (!lives.length) { box.innerHTML = ''; return; }
  const it = route.interaction || {}, savedTop = chIsTop(it.status);
  const pendingTop = !savedTop && chIsTop(document.getElementById('mri-status')?.value);
  box.innerHTML = lives.map(l => {
    const c = l.c, done = chRouteDoneAt(l, route), w = chWindow(l), cid = jsAttrArg(String(c.id));
    const head = `<div class="flex items-center justify-between gap-2"><p class="text-xs font-bold text-slate-100 truncate"><span class="chal-ico ico-cur">🏁</span> ${escapeHtmlText(c.title)}</p>
      <span class="text-[11px] text-slate-400 flex-shrink-0">${chCountdown(w.end)}</span></div>`;
    let body;
    if (chIsStreak(c)) body = chStreakBoxBody(l, route, cid);
    else if (chCountFlash(c) && !done) body = chCountFlashBoxBody(l, route, cid);
    else if (done) {
      body = `<div class="flex items-center justify-between gap-2"><span class="text-xs font-semibold ico-cur" style="color: var(--chal)">✓ Für die Challenge geschafft · ${escapeHtmlText(chFmtDate(done.at))}</span>
        <button type="button" data-on-click="chUntickRoute(${cid})" title="Abhaken zurücknehmen" class="ico-cur flex-shrink-0 bg-slate-700 hover:bg-slate-600 text-slate-300 px-2 py-1 rounded text-[11px] font-bold transition">↺ Zurücknehmen</button></div>`;
    } else if (pendingTop) {
      body = `<p class="text-xs text-slate-300 ico-cur">✓ Zählt für die Challenge, sobald du die Route schließt.</p>`;
    } else {
      body = `<button type="button" data-on-click="chTickRoute(${cid})" class="w-full font-bold py-2 rounded-lg text-xs transition chal-btn ico-cur">✓ Für Challenge abhaken</button>
        ${savedTop && it.toppedAt ? `<p class="text-[11px] text-slate-400">Schon am ${escapeHtmlText(new Date(it.toppedAt).toLocaleDateString(window.getLang && getLang() === 'en' ? 'en-GB' : 'de-DE'))} geschafft – für die Challenge zählt nur ein neuer Durchstieg im Zeitraum. Dein ursprünglicher Durchstieg bleibt unverändert.</p>` : ''}`;
    }
    return `<div class="chal-box rounded-xl p-3 space-y-2">${head}${body}</div>`;
  }).join('');
  chStartTick();
}
// Serie in der Routenkarte: Stand dieser Route + aktuelle Serie; im Flash-Modus nur „Als Flash abhaken“
export function chStreakBoxBody(l, route, cid) {
  const c = l.c, s = chStreakState(c, route), flash = c.streak_mode !== 'top';
  const pending = document.getElementById('mri-status')?.value, saved = route.interaction?.status || 'open';
  const now = `<p class="text-[11px] text-slate-400">${chStreakNow(l.p)}${l.p.target ? ` · Ziel ${l.p.target}` : ''} · Bestwert ${l.p.progress || 0}</p>`;
  if (s === 'done') return `<p class="text-xs font-semibold ico-cur" style="color: var(--chal)">✓ Zählt für die Serie</p>${now}`;
  if (s === 'broken') return `<p class="text-xs text-slate-400 ico-cur">✕ Hier ist die Serie gerissen (${route.archivedAt ? 'abgeschraubt' : 'nicht geflasht'}).</p>${now}`;
  if (pending && pending !== saved) {   // Status gewählt, noch nicht gespeichert
    const ok = flash ? pending === 'flashed' : chIsTop(pending);
    if (ok) return `<p class="text-xs text-slate-300 ico-cur">✓ Zählt für die Serie, sobald du die Route schließt.</p>${now}`;
    if (flash && pending !== 'open') return `<p class="text-xs text-slate-300">Achtung: ohne Flash reißt hier die Serie.</p>${now}`;
  }
  return `<button type="button" data-on-click="chTickRoute(${cid}, '${flash ? 'flashed' : 'topped'}')" class="w-full font-bold py-2 rounded-lg text-xs transition chal-btn ico-cur">${flash ? '⚡ Als Flash abhaken' : '✓ Für die Serie abhaken'}</button>${now}`;
}
// Sammeln im Flash-Modus, Route noch nicht gezählt: „Als Flash abhaken“ nur, solange noch nie probiert
export function chCountFlashBoxBody(l, route, cid) {
  const pending = document.getElementById('mri-status')?.value, saved = route.interaction?.status || 'open';
  const tally = `<p class="text-[11px] text-slate-400">${escapeHtmlText(chProgressText(l.p, l.c))}</p>`;
  if (saved !== 'open') return `<p class="text-xs text-slate-400 ico-cur">✕ Kein Flash mehr möglich – hier hast du schon probiert.</p>${tally}`;
  if (pending && pending !== saved) {
    if (pending === 'flashed') return `<p class="text-xs text-slate-300 ico-cur">✓ Zählt für die Challenge, sobald du die Route schließt.</p>${tally}`;
    return `<p class="text-xs text-slate-300">Achtung: Für diese Challenge zählen nur Flashes.</p>${tally}`;
  }
  return `<button type="button" data-on-click="chTickRoute(${cid}, 'flashed')" class="w-full font-bold py-2 rounded-lg text-xs transition chal-btn ico-cur">⚡ Als Flash abhaken</button>${tally}`;
}
// „Für Challenge abhaken“: offene Route → als Durchstiegen speichern (zählt dann von selbst); schon getoppte → Challenge-Durchstieg.
// status 'flashed': Serie im Flash-Modus
export async function chTickRoute(sid, status = 'topped') {
  const route = mapRoutes.find(r => String(r.id) === String(activeInteractionRouteId));
  const l = CH.live.find(x => String(x.c.id) === String(sid));
  if (!route || !l) return;
  const it = route.interaction || {};
  if (status === 'flashed') {
    if (it.status && it.status !== 'open') return chRenderRouteBox();
    setMriStatus('flashed'); await mriSaveStatusNow();
    vibrateShort();
    return chRenderRouteBox();
  }
  if (!chIsTop(it.status)) {
    CH.tickUndo.set(String(route.id), { status: it.status || 'open', attempts: it.attempts ?? null });   // für ↺
    if (it.status === 'project') { await mriProjectAction('top', true); onMriStatusChange(); }
    else { setMriStatus('topped'); await mriSaveStatusNow(); }
    chRenderRouteBox();
    return;
  }
  if (CH.ascentsMissing) return alert('Dafür fehlt noch das Supabase-Skript supabase_challenge_ascents.sql.');
  const { error } = await supabaseClient.from('challenge_ascents').insert({ challenge_id: l.c.id, route_id: route.id, user_id: currentAuthUser.id });
  if (error && !/duplicate|unique/i.test(error.message)) return alert('Fehler beim Speichern: ' + error.message);
  l.ascents.set(String(route.id), new Date().toISOString());
  vibrateShort();
  await chAfterLiveChange([l.c.id]);
}
export async function chUntickRoute(sid) {
  const route = mapRoutes.find(r => String(r.id) === String(activeInteractionRouteId));
  const l = CH.live.find(x => String(x.c.id) === String(sid));
  if (!route || !l) return;
  const done = chRouteDoneAt(l, route);
  if (!done) return chRenderRouteBox();
  if (done.how === 'top') {   // zählte über den Durchstieg selbst → Status zurück (wie vor dem Abhaken, sonst „Offen“)
    const prev = CH.tickUndo.get(String(route.id)) || { status: 'open', attempts: null };
    if (!await uiConfirm(`Abhaken zurücknehmen? Die Route wird wieder auf „${STATUS_LABELS[prev.status].replace(/^\S+\s+/, '')}“ gesetzt.`)) return;
    setMriStatus(prev.status);
    document.getElementById('mri-attempts').value = prev.attempts || '';
    repeatSet('mri', 0);
    await mriSaveStatusNow();
    CH.tickUndo.delete(String(route.id));
    return chRenderRouteBox();
  }
  if (done.how === 'repeat') {   // zählte über „Wiederholt“ → die letzte Wiederholung zurücknehmen
    if (!await uiConfirm('Abhaken zurücknehmen? Die letzte Wiederholung wird zurückgenommen.')) return;
    repeatSet('mri', repeatGet('mri') - 1);
    await mriSaveStatusNow();
    return chRenderRouteBox();
  }
  const { error } = await supabaseClient.from('challenge_ascents').delete().eq('challenge_id', l.c.id).eq('route_id', route.id).eq('user_id', currentAuthUser.id);
  if (error) return alert('Fehler beim Speichern: ' + error.message);
  l.ascents.delete(String(route.id));
  await chAfterLiveChange([l.c.id]);
}
// Fortschritt neu rechnen, Kasten + Karte neu zeichnen, beim ersten Abschluss gratulieren
export async function chAfterLiveChange(ids) {
  const before = new Set(CH.live.filter(l => !l.p.completed_at).map(l => String(l.c.id)));
  await Promise.all(ids.map(id => supabaseClient.rpc('refresh_challenge_progress', { p_challenge_id: id })));
  const { data } = await supabaseClient.from('challenge_participants').select('*')
    .eq('user_id', currentAuthUser.id).in('challenge_id', ids);
  const doneNow = (data || []).filter(r => r.completed_at && before.has(String(r.challenge_id)));
  (data || []).forEach(r => { const l = CH.live.find(x => String(x.c.id) === String(r.challenge_id)); if (l) Object.assign(l.p, r); });
  chRenderRouteBox();
  chRefreshMapMarks();
  if (doneNow.length) {
    const t = doneNow.map(r => CH.live.find(x => String(x.c.id) === String(r.challenge_id))?.c.title).filter(Boolean);
    alert(`🏅 Challenge geschafft${t.length ? ': „' + t.join('“, „') + '“' : ''}! Glückwunsch!`);
    loadFriendsAndSocialFeed();
  }
}
export function chRefreshMapMarks() {
  const gym = getMapGymName();
  if (gym) try { renderMapPins(gym); } catch (e) { /* Karte evtl. nicht sichtbar */ }
}

// ---------- Personen hinzufügen (21.12.2026) ----------
// Früher: Freund*innen per Postfach einladen. Jetzt sehen Community-Challenges alle Mitglieder – oder nur die beim Erstellen
// ausgewählten; vergessene Personen fügt die Ersteller*in hier aus der Mitgliederliste der Community hinzu (ohne Einladung).
export const chNormGym = n => String(n || '').trim().toLowerCase();
export function chCommunityMembers(gym) {
  const me = String(currentAuthUser?.id || '');
  const c = myCommunities.find(x => String(x.id) === String(gym?.communityId));
  return (c?.members || []).filter(m => m.status === 'accepted' && String(m.user_id) !== me)
    .sort((a, b) => String(a.username || '').localeCompare(String(b.username || ''), 'de'));
}
export function chMemberRowsHtml(members, checked, disabled, cls, onChange) {
  return members.map(m => {
    const id = String(m.user_id), off = disabled.has(id);
    return `<label class="flex items-center gap-2.5 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 ${off ? 'opacity-50' : 'cursor-pointer'}">
          <input type="checkbox" class="${cls}" value="${escapeHtmlText(id)}" ${checked.has(id) || off ? 'checked' : ''} ${off ? 'disabled' : ''} ${onChange ? `data-on-change="${onChange}"` : ''}>
          ${socRoboHtml(m.user_id, 24)}
          <span class="flex-1 truncate text-slate-200">${escapeHtmlText(m.username || '?')}</span>${off ? '<span class="text-[10px] text-slate-500">schon dabei</span>' : ''}</label>`;
  }).join('');
}
export async function chOpenInvite(cid) {
  const known = CH.list.find(x => String(x.challenge.id) === String(cid))?.challenge || CH.official.find(c => String(c.id) === String(cid));
  if (!known || !Array.isArray(known.audience)) return;
  CH.addId = known.id;
  openModal('challenge-invite-modal');
  const members = chCommunityMembers(chActiveGym());
  const inIt = new Set(known.audience.map(String));
  const el = document.getElementById('ch-invite-list');
  el.innerHTML = `<p class="text-slate-400 mb-1">Wer soll „${escapeHtmlText(known.title || 'Challenge')}“ zusätzlich sehen?</p>`
    + (members.length ? chMemberRowsHtml(members, new Set(), inIt, 'ch-invite-cb', '') : '<p class="text-slate-500 text-center py-3">Keine weiteren Mitglieder in dieser Community.</p>');
}
export async function chSendInvites() {
  const ids = [...document.querySelectorAll('.ch-invite-cb:checked:not(:disabled)')].map(cb => cb.value);
  if (!ids.length) return alert('Bitte wähle mindestens eine Person aus.');
  const known = CH.list.find(x => String(x.challenge.id) === String(CH.addId))?.challenge || CH.official.find(c => String(c.id) === String(CH.addId));
  const audience = [...new Set([...(known?.audience || []).map(String), ...ids])];
  const { error } = await supabaseClient.from('challenges').update({ audience }).eq('id', CH.addId);
  if (error) return alert('Das hat nicht geklappt: ' + error.message);
  closeModal('challenge-invite-modal');
  await chLoadList(false);
  if (CH.activeId === CH.addId) chRenderLeaderboard();
}
export function chInitCreateForm() {
  // Challenges werden immer für das aktive Hallenprofil der Hallenkarte erstellt
  const gym = chActiveGym();
  const sel = document.getElementById('ch-gym');
  if (sel.value !== gym.name) { CH.picked.clear(); CH.audiencePick.clear(); }
  sel.innerHTML = gym.id != null ? `<option value="${escapeHtmlText(gym.name)}">${gym.isPartner ? '🤝 ' : ''}${escapeHtmlText(gym.name)}</option>` : '<option value="">Kein Hallenprofil gewählt</option>';
  sel.value = gym.id != null ? gym.name : '';
  refreshColorPickers();
  // Partnerhalle: Hallenverwaltung schaltet „Offizielle Challenge“; Community: immer für die Community (alle oder Auswahl);
  // sonst nur für dich
  const partnerAdmin = gym.isPartner && gym.isAdmin;
  const offBlock = document.getElementById('ch-official-block');
  offBlock.classList.toggle('hidden', !partnerAdmin); offBlock.classList.toggle('flex', partnerAdmin);
  const lbl = chSharedLabel(gym);
  document.getElementById('ch-official-title').textContent = `${lbl.icon} ${lbl.one}`;
  document.getElementById('ch-official-hint').textContent = lbl.hint;
  document.getElementById('ch-audience-block').classList.toggle('hidden', !gym.isCommunity);
  if (gym.isCommunity) chRenderAudience();
  chUpdateOfficialUi();
  if (!document.getElementById('ch-start').value) {
    const now = new Date(); now.setSeconds(0, 0);
    document.getElementById('ch-start').value = chToLocalInput(now);
    document.getElementById('ch-end').value = chToLocalInput(new Date(now.getTime() + 7 * 86400000));
  }
  document.getElementById('ch-create-success').classList.add('hidden');
  document.getElementById('ch-create-form').classList.remove('hidden');
  chSetType(CH.createType); chSetTimeMode(CH.timeMode);
  if (!currentAuthUser) chShowCreateError('Bitte melde dich an, um Challenges zu erstellen.');
}
export function chSegment(ids, active) {
  const on = ['bg-emerald-600', 'text-white'], off = ['text-slate-400', 'hover:text-slate-200'];
  Object.entries(ids).forEach(([k, id]) => { const b = document.getElementById(id); b.classList.remove(...on, ...off); b.classList.add(...(k === active ? on : off)); });
}
export function chSetType(t) {
  CH.createType = t;
  chSegment({ generic: 'ch-type-generic', specific: 'ch-type-specific', streak: 'ch-type-streak', count: 'ch-type-count' }, t);
  document.getElementById('ch-block-generic').classList.toggle('hidden', t !== 'generic');
  document.getElementById('ch-block-specific').classList.toggle('hidden', t !== 'specific');
  document.getElementById('ch-block-streak').classList.toggle('hidden', t !== 'streak');
  document.getElementById('ch-block-count').classList.toggle('hidden', t !== 'count');
  // Serie: nur fester Zeitraum (es zählen die im Zeitraum neu geschraubten Routen)
  document.getElementById('ch-time-relative').classList.toggle('hidden', t === 'streak');
  if (t === 'streak') { chSetTimeMode('fixed'); chSetStreakMode(CH.streakMode); }
  else if (t === 'count') { chSetCountMode(CH.countMode); chInitCountRange(); }
  else if (t === 'generic') chUpdateGenericHint(); else chRenderRoutePicker();
}
export function chSetStreakMode(m) {
  CH.streakMode = m === 'top' ? 'top' : 'flash';
  chSegment({ flash: 'ch-streak-flash', top: 'ch-streak-top' }, CH.streakMode);
  const partner = chActiveGym().isPartner;
  document.getElementById('ch-streak-hint').textContent = `Es zählen nur Routen, die im Zeitraum neu geschraubt werden (Schraubdatum ${partner ? 'ab dem Starttag' : 'ab der Startwoche'}), in der Reihenfolge, in der sie geschraubt wurden. `
    + (CH.streakMode === 'flash' ? 'Wer eine neue Route ohne Flash probiert, startet die Serie neu.' : 'Wird eine Route abgeschraubt, bevor man sie geschafft hat, startet die Serie neu.');
}
// Sammeln: Modus (top/flash) und Grad (nur Level / ab Level / alle)
export function chSetCountMode(m) {
  CH.countMode = m === 'flash' ? 'flash' : 'top';
  chSegment({ top: 'ch-count-top', flash: 'ch-count-flash' }, CH.countMode);
  chUpdateCountHint();
}
// Levelbereich als Ziehleiste (wie der Kartenfilter, navigation.js levelSlider…): Level der gewählten Halle,
// voller Bereich = alle Grade. Vorbelegt: ein Level in der Mitte der Skala.
export function chInitCountRange(keep = false) {
  const levels = gymGradeLevels(document.getElementById('ch-gym')?.value || '');
  const n = levels.length, old = CH.countRange;
  let lo = Math.floor((n - 1) / 2), hi = lo;
  if (keep && old && old.levels.join('|') === levels.join('|')) ({ lo, hi } = old);
  CH.countRange = { levels, lo: Math.max(0, lo), hi: Math.max(0, hi) };
  const pct = i => n > 1 ? i / (n - 1) * 100 : 0;
  document.getElementById('ch-lvl-ticks').innerHTML = n > 1 && n <= 30 ? levels.map((_, i) => `<span class="absolute top-1/2 w-1 h-1 rounded-full bg-slate-500" style="left:${pct(i)}%;transform:translate(-50%,-50%)"></span>`).join('') : '';
  chRenderCountRange();
}
// Bereich → Spalten: { grade_filter: von, grade_max: bis } (null = keine Grenze; voller Bereich = beide null)
export function chCountRangeValue() {
  const { levels = [], lo = 0, hi = 0 } = CH.countRange || {};
  const n = levels.length;
  if (!n || (lo === 0 && hi === n - 1)) return { grade_filter: null, grade_max: null };
  const num = i => parseLevelNumber(levels[i]) || null;
  return { grade_filter: lo > 0 || lo === hi ? num(lo) : null, grade_max: hi < n - 1 || lo === hi ? num(hi) : null, bad: [lo, hi].some(i => !num(i)) };
}
export function chRenderCountRange() {
  const { levels, lo, hi } = CH.countRange || { levels: [], lo: 0, hi: 0 };
  const n = levels.length, pct = i => n > 1 ? i / (n - 1) * 100 : 0;
  const tLo = document.getElementById('ch-thumb-lo'), tHi = document.getElementById('ch-thumb-hi'), range = document.getElementById('ch-lvl-range');
  if (!tLo) return;
  tLo.style.left = pct(lo) + '%'; tHi.style.left = pct(hi) + '%';
  range.style.left = pct(lo) + '%'; range.style.width = (pct(hi) - pct(lo)) + '%';
  const full = n === 0 || (lo === 0 && hi === n - 1);
  document.getElementById('ch-lvl-label').innerText = n === 0 ? 'Keine Level' : full ? 'Alle Levels' : lo === hi ? levels[lo] : `${levels[lo]} – ${levels[hi]}`;
  document.getElementById('ch-lvl-first').innerText = n ? levels[0] : '';
  document.getElementById('ch-lvl-last').innerText = n > 1 ? levels[n - 1] : '';
  chUpdateCountHint();
}
export function chLevelIdx(e) {
  const n = CH.countRange?.levels.length || 0, r = document.getElementById('ch-lvl-track').getBoundingClientRect();
  if (n < 2 || !r.width) return 0;
  return Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (n - 1));
}
export function chLevelSet(idx) {
  const R = CH.countRange; let { lo, hi } = R;
  if (CH.countDrag === 'lo') { if (idx > hi) { lo = hi; hi = idx; CH.countDrag = 'hi'; } else lo = idx; }
  else { if (idx < lo) { hi = lo; lo = idx; CH.countDrag = 'lo'; } else hi = idx; }
  if (lo === R.lo && hi === R.hi) return;
  R.lo = lo; R.hi = hi;
  chRenderCountRange();
}
export function chLevelDown(e) {
  const R = CH.countRange; if (!R || R.levels.length < 2) return;
  e.preventDefault();
  e.currentTarget.setPointerCapture(e.pointerId);
  const idx = chLevelIdx(e), dl = Math.abs(idx - R.lo), dh = Math.abs(idx - R.hi);
  CH.countDrag = dl < dh ? 'lo' : dh < dl ? 'hi' : (idx <= R.lo ? 'lo' : 'hi');
  chLevelSet(idx);
}
export function chLevelMove(e) { if (CH.countDrag) chLevelSet(chLevelIdx(e)); }
export function chLevelUp() { CH.countDrag = null; }
export function chUpdateCountHint() {
  const el = document.getElementById('ch-count-hint'); if (!el) return;
  const v = chCountRangeValue();
  const what = chCountGradeText({ grade_filter: v.grade_filter, grade_max: v.grade_max });
  el.textContent = `Es zählen ${what === 'Boulder' ? 'alle Boulder' : what} dieser Halle – jede Route nur einmal, Wiederholungen nicht extra. `
    + (CH.countMode === 'flash' ? 'Nur Flashes im Zeitraum zählen.' : 'Top oder Flash im Zeitraum zählt; schon früher getoppte Routen zählen nach einem neuen Durchstieg.');
}
// Schnellwahl der Dauer: Ende = Start + Woche / Monat / Quartal / Jahr
export function chSetPeriod(k) {
  const startEl = document.getElementById('ch-start');
  const s = new Date(startEl.value);
  const base = isNaN(s) ? new Date() : s;
  if (isNaN(s)) startEl.value = chToLocalInput(base);
  const e = new Date(base);
  if (k === 'week') e.setDate(e.getDate() + 7);
  else e.setMonth(e.getMonth() + ({ month: 1, quarter: 3, year: 12 }[k] || 1));
  document.getElementById('ch-end').value = chToLocalInput(e);
}
export function chSetTimeMode(m) {
  if (CH.createType === 'streak') m = 'fixed';
  CH.timeMode = m;
  chSegment({ fixed: 'ch-time-fixed', relative: 'ch-time-relative' }, m);
  document.getElementById('ch-block-fixed').classList.toggle('hidden', m !== 'fixed');
  document.getElementById('ch-block-relative').classList.toggle('hidden', m !== 'relative');
}
export function chOnGymChange() { CH.picked.clear(); chUpdateGenericHint(); chRenderRoutePicker(); if (CH.createType === 'count') chInitCountRange(true); }
export const chCreateOfficial = () => { const g = chActiveGym(); return g.isCommunity || (g.isPartner && g.isAdmin && document.getElementById('ch-official').checked); };
export function chUpdateOfficialUi() {
  const solo = document.getElementById('ch-solo-hint');
  if (!solo) return;
  const gym = chActiveGym(), on = gym.id != null && !chCreateOfficial();
  solo.classList.toggle('hidden', !on);
  solo.textContent = gym.isPartner
    ? '🔒 Nur für dich. Offizielle Challenges dieser Halle erstellt die Hallenverwaltung.'
    : '🔒 Diese Challenge gilt nur für dich. Gemeinsame Challenges mit Bestenliste gibt es in Community-Hallen – gründe eine Community und lade deine Leute ein.';
}
// Zielgruppe einer Community-Challenge: ganze Community oder ausgewählte Mitglieder (die Ersteller*in ist immer dabei)
export function chSetAudience(mode) { CH.audienceMode = mode === 'some' ? 'some' : 'all'; chRenderAudience(); }
export function chToggleAudience(id, on) {
  if (on) CH.audiencePick.add(String(id)); else CH.audiencePick.delete(String(id));
  chRenderAudienceHint();
}
export function chRenderAudience() {
  chSegment({ all: 'ch-aud-all', some: 'ch-aud-some' }, CH.audienceMode);
  const list = document.getElementById('ch-aud-list');
  const some = CH.audienceMode === 'some';
  list.classList.toggle('hidden', !some);
  if (some) {
    const members = chCommunityMembers(chActiveGym());
    list.innerHTML = members.length
      ? members.map(m => { const id = String(m.user_id); return `<label class="flex items-center gap-2.5 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 cursor-pointer">
          <input type="checkbox" ${CH.audiencePick.has(id) ? 'checked' : ''} data-on-change="chToggleAudience(${jsAttrArg(id)}, this.checked)">
          ${socRoboHtml(m.user_id, 24)}
          <span class="flex-1 truncate text-slate-200">${escapeHtmlText(m.username || '?')}</span></label>`; }).join('')
      : '<p class="text-slate-500 text-center py-2">Noch keine weiteren Mitglieder in dieser Community.</p>';
  }
  chRenderAudienceHint();
}
export function chRenderAudienceHint() {
  const n = CH.audiencePick.size;
  document.getElementById('ch-aud-hint').textContent = CH.audienceMode === 'some'
    ? `Nur du und ${n} ausgewählte${n === 1 ? 's Mitglied' : ' Mitglieder'} sehen die Challenge. Später lassen sich weitere hinzufügen.`
    : 'Alle Mitglieder sehen die Challenge und entscheiden selbst, ob sie teilnehmen oder sie ausblenden.';
}
export const chChecked = cls => Array.from(document.querySelectorAll('.' + cls + ':checked')).map(el => el.value);
export function chGenericFilters() {
  const n = id => { const v = parseInt(document.getElementById(id).value); return v > 0 ? v : 0; };
  return { min: n('ch-grade-min'), max: n('ch-grade-max'), inclines: chChecked('ch-incline-check'), styles: chChecked('ch-style-check'),
    holds: chChecked('ch-hold-check'), color: document.getElementById('ch-color').value,
    percent: Math.min(100, Math.max(1, parseInt(document.getElementById('ch-percent').value) || 0)) };
}
export const chHasExtraTags = f => !!(f.inclines.length || f.styles.length || f.holds.length || f.color);
// Reiner Level-Filter auf genau einen Grad = bisheriges Verhalten (serverseitig mit Prozentziel); alles andere wird als feste Routenliste angelegt
export const chIsPlainGrade = f => !chHasExtraTags(f) && f.min > 0 && f.min === f.max;
export function chRouteMatches(r, f) {
  if (routeIsClimb(r)) return false;
  const lv = parseLevelNumber(r.grade);
  if (f.min && lv < f.min) return false;
  if (f.max && lv > f.max) return false;
  if (f.inclines.length && !inclineList(r.incline).some(i => f.inclines.includes(i))) return false;
  if (f.styles.length && !f.styles.some(x => (r.styles || []).includes(x))) return false;
  if (f.holds.length && !f.holds.some(x => (r.holdTypes || []).includes(x))) return false;
  if (f.color && r.holdColor !== f.color) return false;
  return true;
}
export function chGenericMatches() {
  const gym = document.getElementById('ch-gym').value, f = chGenericFilters();
  return mapRoutes.filter(r => r.gymName === gym && !routeHiddenBySectorStatus(r, gym) && chRouteMatches(r, f));
}
export function chGenericRuleText(f) {
  const parts = [];
  if (f.min || f.max) parts.push(f.min && f.max ? (f.min === f.max ? `Level ${f.min}` : `Level ${f.min}–${f.max}`) : f.min ? `ab Level ${f.min}` : `bis Level ${f.max}`);
  if (f.inclines.length) parts.push('Neigung ' + f.inclines.map(v => INCLINE_LABELS[v] || v).join('/'));
  if (f.styles.length) parts.push('Stil ' + f.styles.map(styleLabel).join('/'));
  if (f.holds.length) parts.push('Griffe ' + f.holds.map(h => TAG_HOLD_LABELS[h] || h).join('/'));
  if (f.color) parts.push('Farbe ' + holdColorLabel(f.color));
  return 'Alle Routen' + (parts.length ? ': ' + parts.join(' · ') : '');
}
export function chGenericTotals() {
  const f = chGenericFilters(), total = chGenericMatches().length;
  return { total, target: total ? Math.max(1, Math.ceil(total * f.percent / 100)) : 0 };
}
export function chUpdateGenericHint() {
  const f = chGenericFilters(), { total, target } = chGenericTotals();
  const plain = chIsPlainGrade(f);
  document.getElementById('ch-percent').disabled = !plain;
  document.getElementById('ch-generic-hint').textContent = !total
    ? 'In der Hallenkarte gibt es aktuell keine Routen mit diesen Merkmalen.'
    : plain ? `≈ ${target} von ${total} Routen müssen geschafft werden (aktueller Stand der Hallenkarte).`
    : `${total} passende Route${total === 1 ? '' : 'n'} – alle müssen geschafft werden (Momentaufnahme der Hallenkarte beim Erstellen; der Prozentwert gilt nur bei genau einem Level ohne weitere Merkmale).`;
}
// Routenauswahl (spezifische Challenge, 21.12.2026): aufgebaut wie die Routenliste der Hallenkarte – gruppiert, Standard
// nach Wandbereich, Gruppierung oben rechts umschaltbar; Tippen wählt/entfernt. Alternativ „Auf der Karte auswählen“.
export const chPickRoutes = gym => mapRoutes.filter(r => r.gymName === gym && !routeIsClimb(r) && !routeHiddenBySectorStatus(r, gym));
// Gemeinsame Bausteine der Routenauswahl – auch für Routenlisten (js/listen.js): picked = Map(String(id) → id),
// toggle/setSort = Namen der Funktionen für data-on-click (feste App-Funktionen, keine Daten)
export function routePickSortMenuHtml(sort, desc, setSort) {
  return `<div class="px-3 py-1.5 text-[10px] uppercase font-semibold text-slate-500">Gruppieren nach</div>` +
    MAP_ROUTE_SORT_OPTIONS.filter(o => o.key !== 'status').map(o => {
      const active = o.key === sort;
      return `<button type="button" data-on-click="${setSort}('${o.key}')" class="w-full text-left px-3 py-1.5 hover:bg-slate-800 flex items-center justify-between ${active ? 'text-emerald-400 font-semibold' : 'text-slate-200'}">
            <span>${escapeHtmlText(o.label)}</span><span>${active ? (desc ? '↓' : '↑') : ''}</span></button>`;
    }).join('') + `<div class="px-3 pt-1 pb-1.5 text-[10px] text-slate-500 border-t border-slate-800">Erneut tippen = Reihenfolge umkehren</div>`;
}
export function routePickerHtml(routes, picked, sort, desc, toggle) {
  return !routes.length
    ? '<p class="text-slate-500 text-center py-3">Keine Routen in dieser Halle.</p>'
    : routeGroupsSorted(routes, sort, desc).map(({ headLabel, items }) => {
      const nSel = items.filter(r => picked.has(String(r.id))).length;
      const rows = items.map(r => {
        const sel = picked.has(String(r.id)), isLight = holdColorIsLight(r.holdColor);
        const meta = [sort === 'zone' ? '' : r.sectorName, holdColorLabel(r.holdColor)].filter(Boolean).join(' · ');
        return `<button type="button" data-on-click="${toggle}(${jsAttrArg(String(r.id))})" aria-pressed="${sel}" class="w-full flex items-center gap-3 ${sel ? 'bg-emerald-500/10 border-emerald-500/70' : 'bg-slate-900 hover:bg-slate-700/70 border-slate-700/70'} border rounded-lg px-3 py-2 text-left transition select-none">
            <span class="w-7 h-7 flex-shrink-0 rounded-full border-2 flex items-center justify-center font-bold text-[10px]" style="background:${holdColorBg(r.holdColor)};border-color:${isLight ? '#1c1c1e' : '#ffffff'};color:${isLight ? '#1c1c1e' : '#ffffff'}">${escapeHtmlText(chCleanGrade(r.grade))}</span>
            <span class="flex-1 min-w-0">
              <span class="block text-xs font-semibold text-slate-200 truncate">${escapeHtmlText(routeDisplayName(r))}</span>
              ${meta ? `<span class="block text-[10px] text-slate-500 truncate">${escapeHtmlText(meta)}</span>` : ''}
            </span>
            <span class="w-5 h-5 flex-shrink-0 rounded-full border flex items-center justify-center text-[11px] font-bold ${sel ? 'bg-emerald-500 border-emerald-500 text-slate-900' : 'border-slate-600 text-transparent'}">✓</span>
          </button>`;
      }).join('');
      return `<div class="space-y-1.5">
          <div class="flex items-center justify-between px-1">
            <h4 class="text-[11px] font-bold uppercase tracking-wide text-emerald-400">${escapeHtmlText(headLabel)}</h4>
            <span class="text-[10px] text-slate-500">${nSel ? `${nSel} von ` : ''}${items.length}</span>
          </div>
          ${rows}
        </div>`;
    }).join('');
}
export function chRenderRoutePicker() {
  const gym = document.getElementById('ch-gym').value;
  const lbl = document.getElementById('ch-pick-sort-label');
  if (lbl) lbl.textContent = MAP_ROUTE_SORT_SHORT[CH.pickSort] + (CH.pickDesc ? ' ↓' : ' ↑');
  const menu = document.getElementById('ch-pick-sort-menu');
  if (menu) menu.innerHTML = routePickSortMenuHtml(CH.pickSort, CH.pickDesc, 'chSetPickSort');
  document.getElementById('ch-route-picker').innerHTML = routePickerHtml(chPickRoutes(gym), CH.picked, CH.pickSort, CH.pickDesc, 'chTogglePick');
  chUpdatePickCount();
}
export function chUpdatePickCount() {
  const el = document.getElementById('ch-route-count');
  if (el) el.textContent = `${CH.picked.size} gewählt`;
}
export function chTogglePick(id, on) {
  const k = String(id);
  if (on === undefined) on = !CH.picked.has(k);
  if (on) CH.picked.set(k, chNormId(id)); else CH.picked.delete(k);
  chRenderRoutePicker();
}
export function chTogglePickSortMenu(e) {
  if (e) e.stopPropagation();
  document.getElementById('ch-pick-sort-menu')?.classList.toggle('hidden');
}
export function chSetPickSort(key) {
  if (CH.pickSort === key) CH.pickDesc = !CH.pickDesc; else { CH.pickSort = key; CH.pickDesc = false; }
  document.getElementById('ch-pick-sort-menu')?.classList.add('hidden');
  chRenderRoutePicker();
}
document.addEventListener('click', e => {
  const menu = document.getElementById('ch-pick-sort-menu');
  if (menu && !menu.classList.contains('hidden') && !menu.contains(e.target)) menu.classList.add('hidden');
});

// „Auf der Karte auswählen“: Dialog schließen, auf der Karte wählt ein Tipp auf eine Route sie aus bzw. ab. Das ✕ in
// der Leiste oben beendet den Modus und fragt, ob die Auswahl übernommen wird (sonst gilt wieder die vorherige).
export function chStartMapPick() {
  const gym = document.getElementById('ch-gym').value;
  if (!gym) return chShowCreateError('Bitte wähle in der Hallenkarte ein gespeichertes Hallenprofil.');
  closeModal('challenges-modal');
  routeMapPickStart({ gym, picked: CH.picked, label: 'die Challenge', title: '🏅 Routen für die Challenge', done: () => {
    openModal('challenges-modal');
    chSwitchTab('create');
    if (CH.createType !== 'specific') chSetType('specific');
  } });
}
// Auswahlmodus auf der Karte, gemeinsam für Challenges und Routenlisten. opt: { gym, picked (Map), label, done() }
export function routeMapPickStart(opt) {
  CH.mapPick = { ...opt, before: new Map(opt.picked) };
  const t = document.getElementById('ch-map-pick-title');
  if (t) t.textContent = opt.title || 'Routen auswählen';
  switchView('map');
  chUpdateMapPickBar();
  renderMapPins(opt.gym);
}
export function chMapPickTap(id) {
  if (!CH.mapPick) return;
  const r = mapRoutes.find(x => String(x.id) === String(id));
  if (!r || r.gymName !== CH.mapPick.gym || routeIsClimb(r)) return;   // nur Boulder dieser Halle
  const k = String(r.id), picked = CH.mapPick.picked;
  if (picked.has(k)) picked.delete(k); else picked.set(k, chNormId(r.id));
  vibrateShort();
  chUpdateMapPickBar();
  renderMapPins(CH.mapPick.gym);
}
export function chUpdateMapPickBar() {
  const bar = document.getElementById('ch-map-pick-bar');
  if (!bar) return;
  const on = !!CH.mapPick;
  bar.classList.toggle('hidden', !on); bar.classList.toggle('flex', on);
  if (!on) return;
  const n = CH.mapPick.picked.size;
  document.getElementById('ch-map-pick-count').textContent = `${n} ${n === 1 ? 'Route' : 'Routen'} gewählt · Route antippen zum Auswählen`;
}
// ✓ übernimmt sofort; ✕ verwirft – mit Rückfrage nur, wenn sich die Auswahl geändert hat (21.12.2026: vorher gab es nur ✕
// mit der Frage „übernehmen?“, ein Übernehmen-Knopf war nicht zu sehen)
export async function chEndMapPick(keep = false) {
  if (!CH.mapPick) return;
  const { gym, before, picked, label, done } = CH.mapPick;
  const changed = picked.size !== before.size || [...picked.keys()].some(k => !before.has(k));
  if (!keep && changed && !await uiConfirm(`Änderungen an der Auswahl für ${label} verwerfen?`, { ok: 'Verwerfen', cancel: 'Weiter auswählen' })) return;
  if (!keep) { picked.clear(); before.forEach((v, k) => picked.set(k, v)); }
  CH.mapPick = null;
  chUpdateMapPickBar();
  renderMapPins(gym);
  if (typeof done === 'function') done();
}
export function chShowCreateError(msg) {
  const e = document.getElementById('ch-create-error'); e.textContent = msg || ''; e.classList.toggle('hidden', !msg);
}
export async function chSubmitCreate() {
  chShowCreateError('');
  if (!currentAuthUser) return chShowCreateError('Bitte melde dich an, um Challenges zu erstellen.');
  const title = document.getElementById('ch-title').value.trim();
  const gymName = document.getElementById('ch-gym').value;
  const gymId = scales[gymName]?.db_id;
  if (!title) return chShowCreateError('Bitte gib einen Titel ein.');
  if (!gymId) return chShowCreateError('Bitte wähle in der Hallenkarte ein gespeichertes Hallenprofil.');
  const official = chCreateOfficial();
  const row = { title, description: document.getElementById('ch-desc').value.trim() || null, type: CH.createType, gym_id: gymId, gym_name: gymName,
    created_by: currentAuthUser.id, allow_member_invites: false };
  if (official) row.is_official = true;
  const someOnly = official && chActiveGym().isCommunity && CH.audienceMode === 'some';
  if (someOnly) {
    if (!CH.audiencePick.size) return chShowCreateError('Wähle mindestens ein Mitglied aus – oder „Ganze Community“.');
    row.audience = [...CH.audiencePick];
  }
  let routeIds = null;   // feste Routenliste (spezifisch oder generisch mit Tags)
  if (CH.createType === 'streak') {
    const grade = parseInt(document.getElementById('ch-streak-grade').value);
    if (!(grade > 0)) return chShowCreateError('Bitte gib das Level der Serie an.');
    const tgt = parseInt(document.getElementById('ch-streak-target').value);
    row.grade_filter = grade; row.streak_mode = CH.streakMode; row.target_count = tgt > 0 ? Math.min(500, tgt) : null;
  } else if (CH.createType === 'count') {
    const range = chCountRangeValue();
    if (range.bad) return chShowCreateError('Die Level dieser Halle haben keine Zahlen – wähle alle Level.');
    const tgt = parseInt(document.getElementById('ch-count-target').value);
    row.streak_mode = CH.countMode || 'top';
    row.grade_filter = range.grade_filter;
    row.grade_max = range.grade_max;
    row.target_count = tgt > 0 ? Math.min(5000, tgt) : null;
  } else if (CH.createType === 'generic') {
    const f = chGenericFilters(), matches = chGenericMatches();
    if (!matches.length) return chShowCreateError('Für diese Merkmale gibt es in der Hallenkarte keine Routen.');
    if (f.min && f.max && f.min > f.max) return chShowCreateError('Das Mindest-Level darf nicht größer als das Maximal-Level sein.');
    if (chIsPlainGrade(f)) {
      row.grade_filter = f.min;
      row.target_percent = f.percent;
    } else {
      row.type = 'specific';
      routeIds = matches.map(r => chNormId(r.id));
      const rule = chGenericRuleText(f) + ` (${routeIds.length} Routen)`;
      row.description = row.description ? row.description + '\n' + rule : rule;
    }
  } else {
    if (!CH.picked.size) return chShowCreateError('Bitte wähle mindestens eine Route aus.');
    routeIds = [...CH.picked.values()];
  }
  if (CH.timeMode === 'fixed') {
    const s = new Date(document.getElementById('ch-start').value), e = new Date(document.getElementById('ch-end').value);
    if (isNaN(s) || isNaN(e) || e <= s) return chShowCreateError('Das Enddatum muss nach dem Startdatum liegen.');
    row.start_date = s.toISOString(); row.end_date = e.toISOString();
  } else {
    const mins = (parseInt(document.getElementById('ch-dur-h').value) || 0) * 60 + (parseInt(document.getElementById('ch-dur-m').value) || 0);
    if (mins < 1) return chShowCreateError('Bitte gib eine Dauer für den Timer an.');
    row.duration_minutes = mins;
  }
  const btn = document.getElementById('ch-submit-btn'); btn.disabled = true;
  const { data, error } = await supabaseClient.from('challenges').insert(row).select('id').single();
  if (error) {
    btn.disabled = false;
    if (row.type === 'count' && /count|challenge_type|enum|grade_max|grade_scope/i.test(error.message)) return chShowCreateError('Sammel-Challenges brauchen noch ein Datenbank-Update (supabase_challenge_count.sql ausführen).');
    if (row.type === 'streak' && /streak|challenge_type|enum|target_count/i.test(error.message)) return chShowCreateError('Serien-Challenges brauchen noch ein Datenbank-Update (supabase_challenge_streak.sql ausführen).');
    if (official && /is_official/i.test(error.message)) return chShowCreateError('Offizielle Challenges sind noch nicht eingerichtet (supabase_challenges_official.sql ausführen).');
    if (official && chActiveGym().isCommunity && /Partnerhalle|audience/i.test(error.message)) return chShowCreateError('Community-Challenges für alle Mitglieder brauchen noch ein Datenbank-Update (supabase_challenges_audience.sql ausführen).');
    return chShowCreateError(/relation|does not exist|schema cache/i.test(error.message) ? 'Das Challenges-Backend ist noch nicht eingerichtet (challenges.sql ausführen).' : error.message);
  }
  if (routeIds) {
    const { error: rErr } = await supabaseClient.from('challenge_routes').insert(routeIds.map((route_id, position) => ({ challenge_id: data.id, route_id, position })));
    if (rErr) { await supabaseClient.from('challenges').delete().eq('id', data.id); btn.disabled = false; return chShowCreateError('Routen konnten nicht gespeichert werden: ' + rErr.message); }
  }
  btn.disabled = false;
  CH.lastCreatedId = data.id; CH.lastCreatedTitle = title; CH.picked.clear();
  ['ch-title', 'ch-desc', 'ch-streak-target', 'ch-count-target'].forEach(id => document.getElementById(id).value = '');
  CH.audienceMode = 'all'; CH.audiencePick.clear();
  document.querySelectorAll('.ch-incline-check, .ch-style-check, .ch-hold-check').forEach(el => el.checked = false);
  document.getElementById('ch-color').value = '';
  const lbl = chSharedLabel(chActiveGym());
  document.getElementById('ch-success-title').textContent = official ? `${lbl.one} veröffentlicht!` : 'Challenge erstellt!';
  document.getElementById('ch-success-text').textContent = !official
    ? 'Sie gilt nur für dich – du findest sie in der Challenge-Liste.'
    : row.audience ? `Du und die ${row.audience.length} ausgewählten Mitglieder seht sie jetzt unter „${lbl.title}“.` : lbl.success;
  if (official) loadPartnerProfiles().then(renderGymScalesView);   // Hallenkarte zeigt die neue Challenge
  document.getElementById('ch-create-form').classList.add('hidden');
  document.getElementById('ch-create-success').classList.remove('hidden');
  chLoadList(false);
}

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------

