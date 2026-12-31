/* Boulderlytics – Social Tab in Community-Hallen (Seitenleiste, Kleingruppen, Aktivität auf der Karte, Routenkarte).
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './roboter.js'; // Ladereihenfolge: dieses Modul läuft direkt nach roboter.js
import { supabaseClient } from './supabase-start.js';
import { CH, MAP_WIN_MAX, activeInteractionRouteId, activeMapLevel, assignMapEditMode, assignMapFocusedSectorId,
  assignMapGestureMoved, assignMapHighlightRouteId, assignMapLastDetailed, assignPendingRequests, builderActive,
  climbGradeWithScale, communityFeed, communityGymMeta, currentAuthUser, gradKurz, holdColorBg, holdColorIsLight,
  holdColorLabel, localFriendsList, mapActiveLevels, mapGestureMoved, mapHeatView, mapRoutes, mapSelectedRoutes,
  mapSessionView, mapStageSize, mapView, myAvatarUrl, myCommunities, pendingRequests, privacySettings, routeIsClimb,
  routeLevel, saveStorage, scales, uiLocale } from './kern.js';
import { closeMapPopovers, currentTab, switchView, updateMapLevelCounts } from './navigation.js';
import { animateWin, applyPinSizeVar, getMapGymName, getVisibleArea, getWinBase, mapEl, mapOrt, mapPinsDetailed,
  pinOrt, pinStatusMarkHtml } from './karte-ansicht.js';
import { renderMapPins, updateMapPinTapMode } from './karte-bau.js';
import { RT_STAR_POLY, SHARED_RATING_MIN, escapeHtmlText, inRouteBuildMode, jsAttrArg, loadSharedRouteRatings,
  openMapInteractionModal, renderMriRatingAvg, safeImageUrl, updateMapRouteList,
  updateMapSelectionUI } from './routen.js';
import { closeModal, getActiveUserName, openModal, showAppToast } from './anmeldung.js';
import { acceptFriendRequest, avatarCircle, declineFriendRequest, freundeZeileHtml, inboxCount,
  renderSocial } from './freunde.js';
import { refreshCommunities } from './community.js';
import { formatRelativeTime, homePunktHtml, homeRingHtml } from './startseite.js';
import { routeHiddenBySectorStatus } from './hallenplan.js';
import { endMapSessionView, loadActiveSession } from './projekte-sessions.js';
import { uiInfoBtnHtml } from './logbuch-hallen.js';
import { chActiveGym, chCountdown, chIsCount, chIsStreak, chJoinOfficial, chLoadList, chProgressText,
  chRenderAudience, chRespond, chRowMetric, chRuleText, chSameGym, chState, chStreakNow, chSwitchTab, chTimeText,
  chTypeLabel, openChallengesModal } from './challenges.js';
import { goalFromRow, goalTitle } from './ziele.js';
import { roboterSvg, roboterZufall } from './roboter.js';
import { RS, rsLadePost, rsPost, rsPrivatHtml, rsZeileHtml } from './route-senden.js';
import { rlLoad, rlSocialHtml } from './listen.js';
import { endMapHeatView } from './heatmap.js';
import { blockListHtml, isBlocked, meldenKnopfHtml, meldenSymbolHtml } from './melden.js';
// ---------- Ende Importe ----------

// =====================================================================
// SOCIAL TAB (intern/supabase/community/supabase_social_tab.sql, Entscheidungen: intern/claude-notes/social-tab.md)
// - Nur in Community-Hallen: der Social-Knopf ersetzt dort unten rechts den Challenge-Knopf.
// - „Social Tab aktiv“ aus = totale Privatsphäre (nichts sehen, nichts teilen, auch nicht anonym).
// - Freigaben je Punkt für Community und Kleingruppen, standardmäßig alles aus. Was andere nicht freigeben,
//   liefern die RPCs gar nicht erst aus – die App zeigt nur, was ankommt.
// - Aktivität auf der Karte: wie die Session-Ansicht (übrige Routen grau), 7 oder 14 Tage, nie länger.
// =====================================================================

export const SOC_FEATURES = [
  ['profile', 'Profilangaben', 'Kurztext, Instagram'],
  ['avatar', 'Profilbild', 'nur mit eigenem Bild – sonst sehen alle deinen Roboter'],
  ['here', 'Heute in der Halle', 'solange deine Session läuft'],
  ['tops', 'Durchstiege', 'auf der Karte, in Routenkarte und Aktivität'],
  ['flash', 'Flashs', ''],
  ['projects', 'Projekte', 'offene und neu angelegte'],
  ['attempts', 'Anzahl der Versuche', ''],
  ['ratings', 'Routenbewertungen', 'deine Sterne'],
  ['feel', 'Schwierigkeits\u00adempfinden', 'Soft / Fair / Hard'],
  ['goals', 'Erreichte Ziele', '']
];
// Spalte Freund*innen in derselben Matrix (Phase B, 21.12.2026): Werte stehen weiter in profiles.privacy_settings.
// Schlüssel → [Eigenschaft in privacySettings, Standard wenn nicht gesetzt]. Zeilen ohne Eintrag zeigen „–“.
// Phase E (21.12.2026, SQL 17zb): Freund*innen sind dritte Zielgruppe derselben Punkte – neue Schlüssel Standard aus;
// sichtbar im Social Tab gemeinsamer Community-Hallen (social_can_see) und im Freundesprofil (friend_activity).
export const SOC_FRIEND = {
  profile: ['shareProfile', false], here: ['shareHere', false], tops: ['shareTops', false], flash: ['shareFlash', false],
  attempts: ['shareAttempts', false], ratings: ['shareRatings', false], feel: ['shareFeel', false],
  projects: ['shareProjects', true], goals: ['shareGoals', false],
  fchall: ['shareChallenges', true], fsess: ['shareSessions', true], fstats: ['shareStats', true]
};
// Zeilen nur für Freund*innen (bei Community/Kleingruppen „–“)
export const SOC_FRIEND_ONLY = [
  ['fchall', 'Challenge-Erfolge', 'abgeschlossene Challenges im Feed'],
  ['fsess', 'Sessions im Feed', 'Meldung, wenn du eine Session anlegst'],
  ['fstats', 'Statistiken', 'Session-, Routen- und Hallenstatistiken im Profil']
];
export const SOC_FEEL = { soft: { label: 'Soft', color: '#38bdf8' }, fair: { label: 'Fair', color: '#34d399' }, hard: { label: 'Hard', color: '#f87171' } };
export const SOC_ST = {
  flashed: { label: 'Flash', verb: 'flashte', ico: '⚡', color: 'rgb(var(--gold-t))' },   // Schrift; das Zeichen färbt icons.js
  topped:  { label: 'Durchstiegen', verb: 'toppte', ico: '🏆', color: 'var(--top)' },
  project: { label: 'Projekt', verb: 'hat ein neues Projekt', ico: '🎯', color: 'var(--proj)' },
  attempted: { label: 'Versucht', verb: 'versuchte', ico: '🔼', color: '#38bdf8' }
};
export const SOC_RELOAD_MS = 120000;   // Daten im Hintergrund höchstens alle 2 Minuten neu holen (grüner Punkt)
export const SOC_LONGPRESS_MS = 450;

// Zustand (nur dieses Modul ändert ihn – deshalb ein Objekt statt einzelner let-Variablen)
export const SOC = {
  uid: null, settings: null, settingsLoaded: false, missing: false,
  cid: null, overview: null, feed: [], loadedAt: 0, loading: null, error: '',
  drawerOpen: false, sub: null, tab: 'community',
  q: '', open: { all: false }, select: false, sel: [],
  roboChoices: null, chScope: 'community', feedTab: 'community', feedGroup: null, chLoaded: false, chOpen: null, chLb: {},
  view: null,            // Aktivität auf der Karte: { cid, gym, users, title, filter, acts, sel }
  routeReq: 0,           // laufende Abfrage der Routenkarte (veraltete Antworten verwerfen)
  hereKey: null,         // zuletzt gespeicherter „heute da“-Stand
  reqOut: [],            // IDs, an die ich eine offene Freundschaftsanfrage geschickt habe
  profile: null,         // offene Profilkarte: { uid, acts } (zum Neuzeichnen nach einer Anfrage)
  saveTimer: null, pending: {}
};
export const socLp = { timer: null, fired: false };

// ---------- kleine Helfer ----------
export const socMe = () => currentAuthUser?.id || null;
export const socIsMe = uid => !!uid && String(uid) === String(socMe());
export function socGymCid(gymName) {
  const s = scales[gymName];
  if (!s || s.isPartner || !s.isCommunity) return null;
  return communityGymMeta[String(s.db_id)]?.communityId ?? null;
}
export const socCurrentCid = () => (currentAuthUser ? socGymCid(getMapGymName()) : null);
export const socActive = () => !SOC.settings || SOC.settings.active !== false;
export const socCommunityName = cid => (myCommunities.find(c => String(c.id) === String(cid))?.name) || 'Community';
export const socMembers = () => (SOC.overview?.members || []).filter(m => !isBlocked(m.user_id));   // Blockierte ausblenden (melden.js)
export const socMember = uid => socMembers().find(m => String(m.user_id) === String(uid)) || null;
export const socName = uid => socIsMe(uid) ? getActiveUserName() : (socMember(uid)?.username || 'Jemand');
export const socGroups = () => SOC.overview?.groups || [];
export const socMyGroups = () => socGroups().filter(g => g.my_status === 'member');
export const socGroupById = id => socGroups().find(g => String(g.id) === String(id)) || null;
export const socGroupMemberIds = g => (g?.members || []).filter(x => x.status === 'member').map(x => String(x.user_id));
export function socGroupMates() {
  const ids = new Set();
  socMyGroups().forEach(g => socGroupMemberIds(g).forEach(id => { if (!socIsMe(id)) ids.add(id); }));
  return [...ids];
}
export const socSharesGroup = uid => socMyGroups().some(g => socGroupMemberIds(g).includes(String(uid)));
export const socSees = (uid, k) => !!socMember(uid)?.sees?.[k];
export const socSeesActs = uid => ['tops', 'flash', 'projects'].some(k => socSees(uid, k));
export const socTriesText = n => `${n} ${n === 1 ? 'Versuch' : 'Versuche'}`;
export function socAgo(at) {
  const ts = Date.parse(at);
  if (!Number.isFinite(ts)) return '';
  const min = Math.round((Date.now() - ts) / 60000);
  if (min < 60) return min <= 1 ? 'gerade eben' : `vor ${min} Min.`;
  if (min < 600) return `vor ${Math.round(min / 60)} Std.`;
  return formatRelativeTime(ts);
}
export function socRouteLabel(routeId) {
  const r = mapRoutes.find(x => String(x.id) === String(routeId));
  if (!r) return 'eine Route';
  return [climbGradeWithScale(r) || r.grade, r.sectorName].filter(Boolean).join(' · ');
}
export function socToast(text) { if (typeof showAppToast === 'function') showAppToast(text); }

// ---------- Roboter-Avatare ----------
// robot = [Farbton 0–359, 4 × 0–2]; ohne eigene Wahl aus der Nutzer-ID abgeleitet. Gezeichnet wird in js/roboter.js
export function socHash(s) {
  let h = 2166136261;
  for (const ch of String(s || '')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function socRobotFor(uid, robot) {
  if (Array.isArray(robot) && robot.length === 5 && robot.every(n => Number.isFinite(Number(n)))) {
    const n = robot.map(Number);
    return [((Math.round(n[0]) % 360) + 360) % 360, ...n.slice(1).map(x => Math.max(0, Math.min(2, Math.round(x))))];
  }
  const h = socHash(uid);
  return [h % 360, (h >>> 9) % 3, (h >>> 12) % 3, (h >>> 15) % 3, (h >>> 18) % 3];
}
export const SOC_IG_SVG = '<svg viewBox="0 0 24 24" width="9" height="9" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><path d="M17.5 6.5h.01"/></svg>';
export const socIgIcon = size => SOC_IG_SVG.replace('width="9" height="9"', `width="${size}" height="${size}"`);
// Mitglied aus my_communities() (auch ohne geladenen Social Tab, z. B. im Community-Feed der Startseite)
export function socAnyMember(uid) {
  const id = String(uid);
  for (const c of myCommunities || []) {
    const x = (c.members || []).find(y => String(y.user_id) === id);
    if (x) return x;
  }
  return null;
}
export function socRobotOf(uid) {
  if (socIsMe(uid)) return socRobotFor(uid, SOC.settings?.robot);
  const f = (localFriendsList || []).find(x => String(x.id) === String(uid));
  return socRobotFor(uid, socMember(uid)?.robot || socAnyMember(uid)?.robot || f?.robot);
}
// Eigenes Profilbild einer Person, soweit für mich sichtbar: mein eigenes immer, andere nur nach ihrer Freigabe
// „Profilbild“ (bzw. befreundet) – die Datenbank liefert sonst gar kein Bild (visible_avatars, my_communities).
export function socPhotoOf(uid) {
  if (!uid) return null;
  if (socIsMe(uid)) return myAvatarUrl || null;
  const id = String(uid);
  const f = (localFriendsList || []).find(x => String(x.id) === id);
  return socMember(uid)?.avatar_url || f?.avatarUrl || socAnyMember(uid)?.avatar_url || null;
}
// Personen-Kreis: eigenes Profilbild (falls sichtbar), sonst Roboter; off = ausgegraut (Social Tab aus),
// ig = Instagram-Abzeichen, robot = genau diesen Roboter zeigen (Auswahl), photo:false = immer Roboter
export function socRoboHtml(uid, size = 32, { off = false, ig = false, robot = null, photo = true } = {}) {
  const m = socIsMe(uid) ? null : socMember(uid);
  const isOff = off || (m && m.active === false);
  const src = !robot && photo ? safeImageUrl(socPhotoOf(uid)) : null;
  const inner = src ? `<img src="${escapeHtmlText(src)}" alt="" class="w-full h-full object-cover">` : roboterSvg(robot || socRobotOf(uid));
  const el = `<span class="soc-robo${isOff ? ' is-off' : ''}" style="width:${size}px;height:${size}px">${inner}</span>`;
  const hasIg = ig && (socIsMe(uid) ? !!SOC.settings?.instagram : !!m?.instagram);
  return hasIg ? `<span class="soc-robo-wrap">${el}<span class="soc-ig-badge">${SOC_IG_SVG}</span></span>` : el;
}
export const socRoboStack = (ids, size = 22, max = 4) => ids.slice(0, max).map((id, i) => `<span class="flex" style="margin-left:${i ? -Math.round(size / 3) : 0}px">${socRoboHtml(id, size)}</span>`).join('');

// Sterne zur Anzeige (gold, eigene SVG – das Emoji ★ würde icons.js in Akzentfarbe umwandeln)
export const socStar = (on, size = 11) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" style="display:inline-block;vertical-align:-1px" fill="${on ? 'rgb(var(--gold))' : 'none'}" stroke="${on ? 'rgb(var(--gold))' : 'rgb(var(--s-500))'}" stroke-width="2" stroke-linejoin="round" aria-hidden="true">${RT_STAR_POLY}</svg>`;
export const socStars = (n, size = 11) => n ? `<span class="soc-sterne inline-flex gap-px" title="${n} von 5 Sternen">${[1, 2, 3, 4, 5].map(i => socStar(i <= n, size)).join('')}</span>` : '';
export function socFeelWort(f) {
  const x = SOC_FEEL[f];
  return x ? `<b style="color:${x.color}">${escapeHtmlText(x.label)}</b>` : '';
}
export function socFeelChip(f, small = false) {
  const x = SOC_FEEL[f];
  return x ? `<span class="${small ? 'text-[9px]' : 'text-[10px]'} font-semibold rounded-full px-1.5 py-px border" style="color:${x.color};border-color:color-mix(in srgb,${x.color} 50%,transparent)">${escapeHtmlText(x.label)}</span>` : '';
}
export const socToggle = (on, call, { sm = false, dis = false, title = '' } = {}) =>
  `<button type="button" class="soc-tgl${sm ? ' sm' : ''}${on ? ' on' : ''}" ${dis ? 'disabled' : `data-on-click="${call}"`} aria-pressed="${on}"${title ? ` title="${escapeHtmlText(title)}"` : ''}></button>`;
export const socSeg = (opts, cur, fn) => `<div class="soc-seg">${opts.map(([v, l]) => `<button type="button" class="${cur === v ? 'on' : ''}" data-on-click="${fn}(${jsAttrArg(v)})">${l}</button>`).join('')}</div>`;

// =====================================================================
// Daten
// =====================================================================
export function socDefaultSettings() {
  return { active: true, anon: false, hidden_from: [], share: { c: { on: false, f: {} }, g: { on: false, f: {} } }, anon_contrib: true, bio: '', instagram: '',
    robot: null, seen_at: {}, notif_scope: 'community', here_gym_id: null, here_since: null };
}
export function socNormShare(s) {
  const side = x => ({ on: !!x?.on, f: Object.fromEntries(SOC_FEATURES.map(([k]) => [k, !!x?.f?.[k]])) });
  return { c: side(s?.c), g: side(s?.g) };
}
export async function socLoadSettings() {
  const uid = socMe();
  if (!uid) return;
  if (SOC.uid === uid && SOC.settingsLoaded) return;
  SOC.uid = uid;
  const { data, error } = await supabaseClient.from('social_settings').select('*').eq('user_id', uid).maybeSingle();
  if (error) { SOC.missing = true; SOC.settings = socDefaultSettings(); SOC.settingsLoaded = true; return; }
  SOC.missing = false;
  SOC.settings = { ...socDefaultSettings(), ...(data || {}) };
  SOC.settings.share = socNormShare(SOC.settings.share);
  SOC.settings.bio = SOC.settings.bio || '';
  SOC.settings.instagram = SOC.settings.instagram || '';
  SOC.settings.hidden_from = Array.isArray(SOC.settings.hidden_from) ? SOC.settings.hidden_from.map(String) : [];
  SOC.settingsLoaded = true;
}
// Gesammelt speichern (Schalter schnell hintereinander = eine Anfrage)
export function socSaveSettings(fields, immediate = false) {
  if (!socMe() || SOC.missing) return Promise.resolve();
  Object.assign(SOC.settings, fields);
  Object.assign(SOC.pending, fields);
  clearTimeout(SOC.saveTimer);
  return new Promise(resolve => {
    SOC.saveTimer = setTimeout(async () => {
      const row = { user_id: socMe(), ...SOC.pending, updated_at: new Date().toISOString() };
      if (!('robot' in row) && !SOC.settings.robot) row.robot = SOC.settings.robot = socRobotFor(socMe(), null);   // Roboter beim ersten Speichern festhalten
      SOC.pending = {};
      const { error } = await supabaseClient.from('social_settings').upsert(row, { onConflict: 'user_id' });
      if (error) { console.warn('Social-Einstellungen nicht gespeichert:', error.message); socToast('Einstellung konnte nicht gespeichert werden.'); }
      resolve();
    }, immediate ? 0 : 500);
  });
}
export async function socRpc(fn, args) {
  const { data, error } = await supabaseClient.rpc(fn, args);
  if (error) {
    if (/does not exist|schema cache|could not find/i.test(error.message || '')) SOC.missing = true;
    throw error;
  }
  return data;
}
// Übersicht + Aktivität der Community laden; force = sofort, sonst höchstens alle 2 Minuten
export function socReset() {
  Object.assign(SOC, { uid: null, settings: null, settingsLoaded: false, missing: false, cid: null, overview: null, feed: [], loadedAt: 0,
    error: '', sub: null, q: '', open: { all: false }, select: false, sel: [], roboChoices: null, chLoaded: false, hereKey: null, pending: {},
    reqOut: [], profile: null });
  Object.assign(RS, { inbox: [], alle: {}, menu: null, mutes: null });
  clearTimeout(SOC.saveTimer);
  if (SOC.view) socEndView();
}
export async function socLoad(cid, force = false) {
  if (!cid || !currentAuthUser) return;
  if (SOC.uid && SOC.uid !== socMe()) socReset();
  if (!force && SOC.cid === cid && Date.now() - SOC.loadedAt < SOC_RELOAD_MS) return;
  if (SOC.loading && SOC.loading.cid === cid) return SOC.loading.p;
  const p = (async () => {
    try {
      await socLoadSettings();
      if (SOC.missing) { SOC.cid = cid; SOC.overview = null; SOC.feed = []; return; }
      const [ov] = await Promise.all([socRpc('social_overview', { p_cid: cid }), socLoadFriendRequests()]);
      const [feed] = ov && ov.active ? await Promise.all([socRpc('social_feed', { p_cid: cid }), rsLadePost(cid)]) : [[]];
      if (!ov?.active) RS.inbox = RS.alle[cid] = [];
      if (SOC.cid !== cid) { SOC.open = { all: false }; SOC.sel = []; SOC.select = false; SOC.q = ''; }
      SOC.cid = cid; SOC.overview = ov || null; SOC.feed = Array.isArray(feed) ? feed : []; SOC.error = '';
      SOC.loadedAt = Date.now();
    } catch (e) {
      SOC.cid = cid;
      SOC.error = SOC.missing ? '' : (e.message || String(e));
      console.warn('Social Tab:', SOC.error || 'Datenbank-Update fehlt');
    } finally {
      SOC.loading = null;
    }
  })();
  SOC.loading = { cid, p };
  await p;
  socUpdateFab();
  if (SOC.drawerOpen) renderSocialDrawer();
}

// =====================================================================
// Knopf auf der Karte + grüner Punkt
// =====================================================================
// Neueste Zeit, die ich noch nicht gesehen habe? Einladungen zählen immer, eigene Einträge nie.
export function socFeedItems() {
  const cid = SOC.cid;
  const items = (SOC.feed || []).filter(x => x.kind !== 'invite').filter(x => {
    if (socIsMe(x.user_id) || isBlocked(x.user_id)) return false;
    return x.kind !== 'joined' || !!socMember(x.user_id);   // Social Tab aus = unsichtbar
  });
  (communityFeed || []).filter(f => String(f.communityId) === String(cid) && f.type === 'community_routes' && !socIsMe(f.userId) && !isBlocked(f.userId))
    .forEach(f => items.push({ kind: 'routes', user_id: f.userId, at: f.createdAt, text: f.text || f.title || '', username: f.user }));
  items.push(...rsPost());   // an mich gesendete Routen, unabhängig von der Auswahl
  return items.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
// Reiter der Aktivität (Nutzer*in 31.12.2026): Es zählt nur, wie die Person zu mir steht, nie die Art des Eintrags (auch neue
// Routen). Community = alle, Kleingruppen = Personen aus meinen Gruppen (auf Wunsch nur eine), Freund*innen. Wer mehreres ist, steht in
// mehreren Reitern. Was ich überhaupt sehe, entscheidet die Datenbank. Nur Ansicht: der grüne Punkt zählt immer alles.
export function socFeedPasst(x) {
  if (SOC.feedTab === 'community') return true;
  if (SOC.feedTab === 'friends') return socIsFriend(x.user_id);
  const g = SOC.feedGroup && socMyGroups().find(y => String(y.id) === SOC.feedGroup);
  if (x.kind === 'joined') return !g || String(x.group_id) === String(g.id);
  return g ? socGroupMemberIds(g).includes(String(x.user_id)) : socSharesGroup(x.user_id);
}
export const socSeenAt = () => Date.parse(SOC.settings?.seen_at?.[SOC.cid] || '') || 0;
export const socInvites = () => socGroups().filter(g => g.my_status === 'invited');
export function socHasUnseen() {
  if (!SOC.cid || !socActive() || !SOC.overview?.active) return false;
  if (socInvites().length || (pendingRequests || []).length) return true;
  const seen = socSeenAt();
  return socFeedItems().some(x => Date.parse(x.at) > seen);
}
export function socUpdateFab() {
  const btn = document.getElementById('map-fab-social-btn');
  const chBtn = document.getElementById('map-fab-challenges-btn');
  if (!btn || !chBtn) return;
  const cid = socCurrentCid();
  btn.classList.toggle('hidden', !cid); btn.classList.toggle('flex', !!cid);
  chBtn.classList.toggle('hidden', !!cid); chBtn.classList.toggle('flex', !cid);
  if (!cid) return;
  btn.classList.toggle('opacity-50', !!SOC.settings && !socActive());
  const dot = document.getElementById('map-fab-social-dot');
  if (dot) dot.classList.toggle('hidden', !(SOC.cid === cid && socHasUnseen()));
}
// Von renderMapView: Knopf richtig zeigen und im Hintergrund nachladen (für den grünen Punkt)
export function socOnMapView() {
  socUpdateFab();
  const cid = socCurrentCid();
  if (cid) socLoad(cid);
}
export function socMarkSeen() {
  if (!SOC.cid || !SOC.settings || SOC.missing) return;
  const latest = socFeedItems().reduce((m, x) => Math.max(m, Date.parse(x.at) || 0), 0);
  if (latest <= socSeenAt()) return;
  socSaveSettings({ seen_at: { ...(SOC.settings.seen_at || {}), [SOC.cid]: new Date(Math.max(latest, Date.now())).toISOString() } });
  socUpdateFab();
}

// =====================================================================
// Seitenleiste
// =====================================================================
export async function socOpenDrawer() {
  const cid = socCurrentCid();
  if (!cid) return;
  SOC.drawerOpen = true;
  SOC.sub = null;
  document.getElementById('social-drawer')?.classList.remove('translate-x-full');
  document.getElementById('social-drawer-backdrop')?.classList.remove('hidden');
  renderSocialDrawer();
  await socLoad(cid, true);
  if (SOC.tab === 'activity') socMarkSeen();
}
export function socCloseDrawer() {
  SOC.drawerOpen = false;
  SOC.select = false; SOC.sel = [];
  document.getElementById('social-drawer')?.classList.add('translate-x-full');
  document.getElementById('social-drawer-backdrop')?.classList.add('hidden');
  socUpdateFab();
}
export function socTab(tab) {
  SOC.tab = ['community', 'activity', 'challenges'].includes(tab) ? tab : 'community';
  SOC.select = false; SOC.sel = [];
  renderSocialDrawer();
  if (SOC.tab === 'activity') socMarkSeen();
  if (SOC.tab === 'challenges') socLoadChallenges();
}
export function socOpenPrivacy() { SOC.sub = 'privacy'; SOC.roboChoices = null; renderSocialDrawer(true); }
export function socBack() { SOC.sub = null; renderSocialDrawer(true); }

// Neu zeichnen, Scrollstand behalten (außer beim Wechsel der Ansicht)
export function renderSocialDrawer(resetScroll = false) {
  const d = document.getElementById('social-drawer');
  if (!d || !SOC.drawerOpen) return;
  const prev = document.getElementById('soc-body');
  const top = prev && !resetScroll ? prev.scrollTop : 0;
  d.innerHTML = socDrawerHtml();
  const body = document.getElementById('soc-body');
  if (body) body.scrollTop = top;
}
export const socCloseX = call => `<button type="button" data-on-click="${call}" class="fenster-zu" aria-label="Schließen">✕</button>`;
export function socDrawerHtml() {
  const cid = SOC.cid || socCurrentCid();
  const sub = SOC.sub === 'privacy' && socActive();
  const zu = '<button type="button" data-on-click="socCloseDrawer()" class="leiste-zu" aria-label="Schließen">✕</button>';
  const head = sub
    ? `<div class="leiste-kopf"><button type="button" data-on-click="socBack()" class="leiste-zu" aria-label="Zurück">←</button><h3 class="leiste-titel klein">Profil &amp; Privatsphäre</h3>${zu}</div>`
    : `<div class="leiste-kopf"><div class="flex-1 min-w-0"><h3 class="leiste-titel">Social</h3><span class="block text-xs text-slate-400 truncate" data-i18n-skip>${escapeHtmlText(socCommunityName(cid))}</span></div>${zu}</div>`;
  if (!currentAuthUser) return head + '<p class="p-5 text-xs text-slate-400">Melde dich an, um den Social Tab zu nutzen.</p>';
  if (SOC.missing) return head + `<div class="p-5 space-y-2 text-xs text-slate-400"><p class="font-bold text-slate-200">Social Tab noch nicht eingerichtet</p><p>Dafür fehlt noch ein Datenbank-Update (supabase_social_tab.sql).</p></div>`;
  if (!SOC.settings || (SOC.cid !== cid && !SOC.error)) return head + '<p class="p-5 text-xs text-slate-500">Lädt …</p>';
  const on = socActive();
  const master = `<div class="kasten-flaeche mx-4 mb-3 px-4 py-3 flex items-center gap-3">
      <span class="flex-1 min-w-0"><span class="text-sm font-bold text-slate-100 block">Social Tab aktiv</span></span>
      ${socToggle(on, 'socToggleActive()')}</div>`;
  if (!on) return head + master + `<div class="px-4">${freundeZeileHtml()}</div><div class="p-5 space-y-3 text-center"><p class="font-bold text-slate-200 pt-6">Social Tab ist aus</p>
      <p class="text-[12px] text-slate-400 leading-snug">Du siehst nichts und teilst nichts, auch nicht anonym.</p></div>`;
  if (sub) return head + master + `<div class="flex-1 overflow-y-auto p-4 space-y-5" id="soc-body">${socPrivacyHtml()}</div>`;
  const err = SOC.error ? `<p class="text-[11px] text-red-300 bg-red-950/30 border border-red-900/50 rounded-lg p-2">${escapeHtmlText(SOC.error)}</p>` : '';
  const unseenAct = SOC.tab !== 'activity' && socHasUnseen();
  const tab = (id, l) => `<button type="button" data-on-click="socTab(${jsAttrArg(id)})" class="${SOC.tab === id ? 'seg-an' : ''}">${l}${id === 'activity' && unseenAct ? '<span class="soc-new-dot absolute top-1.5 right-1.5"></span>' : ''}</button>`;
  const body = SOC.tab === 'activity' ? socActivityHtml() : SOC.tab === 'challenges' ? socChallengesHtml() : socCommunityHtml();
  // Freunde stehen in der Liste „Freund*innen“, der Hauptschalter unter „Profil & Privatsphäre“ (24.12.2026)
  return head + `<div class="px-4 space-y-3">${socMyCardHtml()}${SOC.overview?.active ? '' : freundeZeileHtml()}
      <div class="umschalter flex">${tab('community', 'Übersicht')}${tab('activity', 'Aktivität')}${tab('challenges', 'Challenges')}</div></div>
    <div class="flex-1 overflow-y-auto p-4 space-y-4" id="soc-body">${err}${body}</div>`;
}

// ---------- Dein Profil (oben) ----------
export function socSharedCount(sc) {
  const s = SOC.settings.share;
  return SOC_FEATURES.filter(([k]) => (s.c.on && s.c.f[k]) || (sc === 'g' && s.g.on && s.g.f[k])).length;   // Kleingruppen sehen auch, was die Community sieht
}
// Freund*innen: Hauptschalter = nicht „Alles aus“; einzelne Punkte behalten ihren Wert, solange der Hauptschalter aus ist
export const socFriendMasterOn = () => !privacySettings?.allOff;
export function socFriendFlag(k) {
  const d = SOC_FRIEND[k];
  if (!d) return false;
  const v = privacySettings?.[d[0]];
  return v === undefined || v === null ? d[1] : !!v;
}
export const socFriendCount = () => socFriendMasterOn() ? Object.keys(SOC_FRIEND).filter(socFriendFlag).length : 0;
export function socMyCardHtml() {
  const bio = SOC.settings.bio;   // Übersicht „x von y“ je Rubrik bewusst nicht hier (Nutzer*in 21.12.), nur in den Privatsphäre-Einstellungen
  const sub = socIsAnon() ? `🎭 <span data-i18n-skip>${escapeHtmlText(socMyAlias() || window.t('Deckname'))}</span>` : bio ? `<span data-i18n-skip>${escapeHtmlText(bio)}</span>` : 'Profil &amp; Privatsphäre';
  return `<button type="button" data-on-click="socOpenPrivacy()" title="Profil &amp; Privatsphäre" class="kasten-flaeche w-full text-left px-4 py-3 flex gap-3 items-center">
      ${socRoboHtml(socMe(), 48, { ig: true })}
      <span class="flex-1 min-w-0"><b class="block text-base leading-snug text-slate-100 truncate">${escapeHtmlText(getActiveUserName())}</b>
        <span class="text-xs text-slate-400 block truncate">${sub}</span></span>
      <span class="ico-cur text-slate-400">⚙️</span></button>`;
}

// ---------- Profil & Privatsphäre ----------
export function socPrivacyHtml() {
  const st = SOC.settings;
  const choices = SOC.roboChoices ? `<div class="grid grid-cols-4 gap-2">${SOC.roboChoices.map((r, i) => `<button type="button" data-on-click="socPickRobot(${i})" class="rounded-full p-0.5 border border-slate-700 hover:border-emerald-400" aria-label="Diesen Roboter nehmen">${socRoboHtml(socMe(), 56, { robot: r })}</button>`).join('')}</div>
      <button type="button" data-on-click="socRobotDice()" class="text-[11px] text-emerald-400 font-semibold">🎲 Neue Vorschläge</button>` : '';
  return `<div class="kasten-flaeche p-4 space-y-4">
      <div class="flex items-center gap-4">${socRoboHtml(socMe(), 72)}<div class="space-y-1 min-w-0"><p class="font-bold text-slate-100 truncate">${escapeHtmlText(getActiveUserName())}</p>
        <button type="button" data-on-click="openAvatarModal()" class="block text-sm text-slate-200 font-semibold py-1">📷 ${myAvatarUrl ? 'Profilbild ändern' : 'Eigenes Profilbild'}</button>
        <button type="button" data-on-click="socRobotOpen()" class="flex items-center gap-1.5 text-sm text-slate-200 font-semibold py-1">${myAvatarUrl ? socRoboHtml(socMe(), 18, { photo: false }) : ''}${SOC.roboChoices ? 'Auswahl schließen' : '🎲 Roboter wechseln'}</button></div></div>
      ${myAvatarUrl ? `<p class="text-[10px] text-slate-500 leading-snug">Dein Profilbild sehen deine Freund*innen und, wer es unten unter „Profilbild“ freigegeben bekommt. Alle anderen sehen deinen Roboter.</p>` : ''}
      ${choices}
      <label class="block space-y-1"><span class="text-xs text-slate-400">Kurztext</span>
        <input id="soc-bio" maxlength="160" value="${escapeHtmlText(st.bio)}" placeholder="z. B. „meist Di + Do abends“" data-on-change="socSetBio(this.value)" class="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-base text-slate-100"></label>
      <label class="block space-y-1"><span class="text-xs text-slate-400">Instagram (optional)</span>
        <span class="relative block"><span class="absolute left-2.5 top-1/2 -translate-y-1/2" style="color:#e1306c">${socIgIcon(14)}</span>
        <input id="soc-ig" maxlength="120" value="${escapeHtmlText(st.instagram)}" placeholder="dein.name oder Link zum Profil" data-on-change="socSetInstagram(this.value)" class="w-full bg-slate-900 border border-slate-700 rounded-xl pl-8 pr-3 py-2.5 text-base text-slate-100"></span></label>
      <p class="text-xs text-slate-400">Andere sehen Kurztext und Instagram (als Knopf „Mein Instagram“) nur, wenn du unten „Profilangaben“ teilst.</p>
    </div>
    <button type="button" data-on-click="socGoPrivacySettings()" class="kasten-flaeche w-full text-left px-4 min-h-[3.25rem] flex items-center gap-3">
      <span>🔒</span><span class="flex-1 min-w-0"><span class="text-sm font-bold text-slate-100 block">Privatsphäre-Einstellungen</span></span>
      <span class="text-slate-500 text-xs">▶</span></button>
    <div class="kasten-flaeche p-4 space-y-2">
      <h4 class="gs-titel">Anonym</h4>
      ${socAnonBoxHtml()}
      <div class="py-2.5 flex items-center gap-3">
        <span class="flex-1 min-w-0"><span class="text-[12px] text-slate-200 flex items-center"><span>Zur Community-Bewertung beitragen</span>${uiInfoBtnHtml('soc-contrib-info')}</span>
          <span id="soc-contrib-info" class="hidden"><span class="block text-[10px] text-slate-400 leading-tight">Deine Sterne und dein Soft/Fair/Hard fließen ohne Namen in den Schnitt der Route ein – sichtbar erst ab ${SHARED_RATING_MIN} Stimmen.</span></span></span>
        ${socToggle(st.anon_contrib !== false, 'socToggleAnon()')}</div>
    </div>`;
}
// Matrix „Was teilst du?“ – nur unter Einstellungen › Privatsphäre (#priv-matrix, Wunsch Nutzer*in 21.12.: eine Stelle für alle
// Privatsphäre-Schalter). Der Social Tab springt mit socGoPrivacySettings() dorthin.
export const socPrivacySettingsHtml = () => [socPrivacyMatrixHtml(), socHiddenListHtml(), blockListHtml()].filter(Boolean).map(h => `<section class="kasten">${h}</section>`).join('');
export function socGoPrivacySettings() { socCloseDrawer(); switchView('privacy'); }
// Spalten: Freund*innen (privacySettings, konto.js) | Community | Kleingruppen (social_settings.share). Ohne Community
// (oder ohne Social-Tab-Datenbank) nur die Spalte Freund*innen.
export const socHasCommunityCols = () => !!currentAuthUser && (myCommunities || []).length > 0 && !!SOC.settings && !SOC.missing;
export function socPrivacyMatrixHtml() {
  const comm = socHasCommunityCols(), live = comm && socActive();
  const sh = comm ? socNormShare(SOC.settings.share) : null;
  const dash = '<span class="flex justify-center text-slate-600 text-xs" title="Gilt hier nicht">–</span>';
  const fCell = k => {
    if (k === 'avatar') return `<span class="flex justify-center">${socToggle(true, '', { sm: true, dis: true, title: 'Freund*innen sehen dein Profilbild immer' })}</span>`;
    if (!SOC_FRIEND[k]) return dash;
    const on = socFriendMasterOn();
    return `<span class="flex justify-center">${socToggle(on && socFriendFlag(k), `privToggleFriend(${jsAttrArg(k)})`, { sm: true, dis: !on })}</span>`;
  };
  const sCell = (sc, k) => {
    if (!SOC_FEATURES.some(([x]) => x === k)) return dash;
    if (sc === 'g' && sh.c.on && sh.c.f[k]) return `<span class="flex justify-center">${socToggle(true, '', { sm: true, dis: true, title: 'Gilt schon über die Community' })}</span>`;
    return `<span class="flex justify-center">${socToggle(sh[sc].on && sh[sc].f[k], `socToggleFeature(${jsAttrArg(sc)}, ${jsAttrArg(k)})`, { sm: true, dis: !sh[sc].on || !live })}</span>`;
  };
  const cols = comm ? 'grid grid-cols-[minmax(0,1fr)_50px_50px_50px]' : 'grid grid-cols-[minmax(0,1fr)_62px]';
  const rows = (comm ? [...SOC_FEATURES, ...SOC_FRIEND_ONLY] : [...SOC_FEATURES.filter(([k]) => k === 'avatar' || SOC_FRIEND[k]), ...SOC_FRIEND_ONLY]);
  const label = (l, d) => `<span class="min-w-0"><span class="text-[12px] text-slate-200 block">${l}</span>${d ? `<span class="text-[10px] text-slate-500 block leading-tight">${d}</span>` : ''}</span>`;
  const head = `<div class="${cols} items-end gap-x-1 pb-1.5 text-[10px] font-semibold text-slate-400 text-center leading-tight">
      <span></span><span>Freund*&shy;innen</span>${comm ? '<span>Commu&shy;nity</span><span>Klein&shy;gruppen</span>' : ''}</div>`;
  const master = `<div class="${cols} items-center gap-x-1 py-2.5 border-y border-slate-700">
      <span><span class="text-[13px] font-bold text-slate-100 block">Teilen mit</span><span class="text-[10px] text-slate-500">Hauptschalter</span></span>
      <span class="flex justify-center">${socToggle(socFriendMasterOn(), 'privToggleFriendMaster()')}</span>
      ${comm ? `<span class="flex justify-center">${socToggle(sh.c.on, "socToggleMaster('c')", { dis: !live })}</span><span class="flex justify-center">${socToggle(sh.g.on, "socToggleMaster('g')", { dis: !live })}</span>` : ''}</div>`;
  const body = rows.map(([k, l, d]) => `<div class="${cols} items-center gap-x-1 py-2.5 border-b konto-linie">
      ${label(l, d)}${fCell(k)}${comm ? sCell('c', k) + sCell('g', k) : ''}</div>`).join('');
  const off = (comm && !live ? '<p class="text-[10px] text-amber-300/90 leading-snug">Dein Social Tab ist aus – Community und Kleingruppen sehen gerade nichts von dir, egal was hier eingeschaltet ist.</p>' : '')
    + (comm && socIsAnon() ? '<p class="text-[10px] text-sky-300 leading-snug">🎭 Du bist in der Community anonym. Was du mit Community oder Kleingruppen teilst (z. B. Profilangaben, Instagram, „Heute da“), kann dich erkennbar machen.</p>' : '');
  const req = `<div class="py-2.5 border-t konto-linie flex items-center gap-3">
      <span class="flex-1 min-w-0"><span class="text-[12px] text-slate-200 block">Freundschaftsanfragen deaktivieren</span>
        <span class="text-[10px] text-slate-500 block leading-tight">Niemand kann dir Anfragen schicken – auch nicht aus dem Social Tab.</span></span>
      ${socToggle(!!privacySettings?.disableRequests, 'privToggleRequests()')}</div>`;
  return `<div class="space-y-2">
      <h3 class="abschnitt-titel">Was teilst du?</h3>${off}
      <div>${head}${master}${body}</div>
      ${comm ? '<p class="text-[11px] text-slate-400 leading-snug pt-1">Community und Kleingruppen sehen höchstens die letzten 14 Tage.</p>' : ''}
      <details class="mehr"><summary>Wie genau funktioniert das?</summary><p>Ist ein Hauptschalter aus, ist alles in seiner Spalte aus – deine Auswahl bleibt gemerkt.${comm ? ' Schaltest du „Kleingruppen“ aus, enden auch eigene Freigaben einzelner Gruppen.' : ''}
        Freund*innen sehen deine Daten in deinem Freundesprofil, im Feed und – in gemeinsamen Community-Hallen – im Social Tab; „Vor Person verbergen“ gilt für sie nicht.${comm ? ' Community und Kleingruppen: Standard alles aus; was du mit der Community teilst, sehen deine Kleingruppen ohnehin. Routenlisten teilst du je Liste, einzelne Kleingruppen stellst du in der Gruppe selbst ein, einzelne Personen verbirgst du in ihrer Profilkarte. Profil, Roboter und Anonymität stellst du im Social Tab der Hallenkarte ein.' : ''}</p></details>
      ${req}${comm ? rsPrivatHtml(live) : ''}</div>`;
}
// Beide Stellen der Matrix neu zeichnen (Social Tab und Einstellungen)
export function socRenderPrivacy() {
  renderSocialDrawer();
  const box = document.getElementById('priv-matrix');
  if (box) box.innerHTML = socPrivacySettingsHtml();
}
export async function socToggleActive() {
  const on = !socActive();
  if (!on && !(await uiConfirm('Social Tab ausschalten?\n\nDu siehst dann nichts mehr von anderen, teilst nichts und tauchst bei anderen Mitgliedern nicht mehr auf. Nur wer Hallenrecht hat, sieht dich noch in der Mitgliederliste. Deine Einstellungen bleiben gemerkt.', { ok: 'Ausschalten' }))) return;
  if (!on && SOC.view) socEndView();
  await socSaveSettings({ active: on }, true);
  if (!on) socUpdateHere(null, true); else socUpdateHere(loadActiveSession(), true);
  renderSocialDrawer(true);
  await socLoad(SOC.cid || socCurrentCid(), true);
  socRefreshRouteData();
}
export function socToggleMaster(sc) {
  const sh = socNormShare(SOC.settings.share);
  sh[sc].on = !sh[sc].on;   // Auswahl der einzelnen Punkte bleibt erhalten
  if (sh[sc].on) socAnonShareHint();
  else if (sc === 'g') socGroups().forEach(g => { g.my_share = null; });   // eigene Gruppenfreigaben enden mit (Datenbank: SQL 17zj)
  socSaveSettings({ share: sh }, true);   // sofort: Freigaben dürfen beim Schließen der App nicht verloren gehen
  socUpdateHere(loadActiveSession());
  socRenderPrivacy();
}
export function socToggleFeature(sc, k) {
  const sh = socNormShare(SOC.settings.share);
  if (!sh[sc] || !(k in sh[sc].f) || !sh[sc].on) return;
  sh[sc].f[k] = !sh[sc].f[k];
  if (sh[sc].f[k]) socAnonShareHint();
  socSaveSettings({ share: sh }, true);   // sofort: Freigaben dürfen beim Schließen der App nicht verloren gehen
  if (k === 'here') socUpdateHere(loadActiveSession());
  socRenderPrivacy();
}
export function socToggleAnon() {
  socSaveSettings({ anon_contrib: SOC.settings.anon_contrib === false }, true).then(() => socRefreshRouteData());
  renderSocialDrawer();
}
// ---------- Anonym in der Community (Phase C, SQL 17z) ----------
// Ein Schalter für alle Communities; Deckname + Roboter fest je Community (Datenbank: community_alias). Echter Name nur für
// Freund*innen und Kleingruppen mit „In dieser Gruppe mit Namen“.
export const socIsAnon = () => !!SOC.settings?.anon;
export const socMyAlias = () => SOC.overview?.me?.alias || (myCommunities || []).find(c => String(c.id) === String(SOC.cid))?.my_alias || '';
export function socAnonBoxHtml() {
  if (!socHasCommunityCols()) return '';
  const on = socIsAnon(), alias = socMyAlias(), robo = SOC.overview?.me?.alias_robot;
  return `<div class="${on ? 'rounded-xl border border-sky-500/50 bg-sky-500/10 px-3' : 'border-b konto-linie'} py-2.5 space-y-2">
      <div class="flex items-center gap-3">
        <span class="flex-1 min-w-0"><span class="text-[12px] text-slate-200 block">In der Community anonym</span>
          <span class="text-[10px] text-slate-500 block leading-tight">Andere Mitglieder – auch mit Hallenrecht – sehen einen festen Decknamen und einen eigenen Roboter statt deines Namens. Freund*innen sehen dich weiter mit Namen. Gilt für alle deine Communities.</span></span>
        ${socToggle(on, 'socToggleCommunityAnon()')}</div>
      ${on && alias ? `<div class="flex items-center gap-2.5 rounded-lg bg-slate-900/70 px-2.5 py-2">${socRoboHtml(socMe(), 30, { robot: Array.isArray(robo) ? socRobotFor(socMe(), robo) : null, photo: false })}
        <span class="text-[11px] text-slate-300 leading-tight">In „${escapeHtmlText(socCommunityName(SOC.cid))}“ heißt du <b class="text-sky-300">${escapeHtmlText(alias)}</b>. In Kleingruppen kannst du deinen Namen je Gruppe zeigen.</span></div>` : ''}
    </div>`;
}
export async function socToggleCommunityAnon() {
  const on = !socIsAnon();
  if (on && !(await uiConfirm('In der Community anonym sein?\n\n• Andere Mitglieder sehen einen festen Decknamen und einen eigenen Roboter – auch wer Hallenrecht hat.\n• Deine Freund*innen sehen dich weiter mit Namen.\n• In der Freundessuche wirst du nicht mehr gefunden.\n• Alle Freigaben für Community und Kleingruppen werden auf „nichts teilen“ gesetzt. Du kannst sie danach einzeln wieder einschalten – Geteiltes kann dich aber erkennbar machen.\n\nWer die Datenbank direkt abfragt, könnte den Decknamen trotzdem zuordnen.', { ok: 'Anonym werden' }))) return;
  if (!on && !(await uiConfirm('Anonymität beenden?\n\nAlle Mitglieder deiner Communities sehen dann wieder deinen Benutzernamen und deinen Roboter.', { ok: 'Mit Namen zeigen' }))) return;
  try {
    const r = await socRpc('social_set_anon', { p_on: on });
    SOC.settings.anon = !!r?.anon;
    if (r?.share) SOC.settings.share = socNormShare(r.share);
    socUpdateHere(loadActiveSession(), true);   // Community sieht „Heute da“ nicht mehr, Freund*innen ggf. weiter
  } catch (e) {
    socToast(SOC.missing ? 'Dafür fehlt noch ein Datenbank-Update (SQL 17z).' : 'Konnte nicht umgestellt werden: ' + (e.message || e));
    return;
  }
  socToast(on ? '🎭 Du bist jetzt in der Community anonym.' : 'Du wirst wieder mit Namen angezeigt.');
  socRenderPrivacy();
  await socLoad(SOC.cid || socCurrentCid(), true);
  refreshCommunities(false).catch(() => {});   // Namen in Community-Feed und Mitgliederlisten neu holen
  socRefreshRouteData();
}
// Hinweis beim Einschalten einer Freigabe, solange man anonym ist (einmal je Sitzung)
export function socAnonShareHint() {
  if (!socIsAnon() || SOC.anonHinted) return;
  SOC.anonHinted = true;
  socToast('🎭 Du bist anonym – was du teilst, kann dich erkennbar machen.');
}
export async function socToggleGroupName(gid) {
  const g = socGroupById(gid);
  if (!g) return;
  const on = !g.my_show_name;
  try { await socRpc('community_group_show_name', { p_group: gid, p_on: on }); }
  catch (e) { socToast('Konnte nicht umgestellt werden: ' + (e.message || e)); return; }
  g.my_show_name = on;
  socToast(on ? `„${g.name}“ sieht jetzt deinen Namen.` : `„${g.name}“ sieht jetzt deinen Decknamen.`);
  renderSocialDrawer();
}
// ---------- Feinere Freigaben (Phase D, SQL 17za) ----------
// „Verbergen vor“: social_settings.hidden_from – die Person sieht nichts Geteiltes mehr (wie „teilt nichts“, sie merkt es
// nicht). Mitgliedschaft, Name und Challenge-Bestenlisten bleiben; Freund*innen-Freigaben gelten weiter.
export const socIsHidden = uid => (SOC.settings?.hidden_from || []).includes(String(uid));
export function socHideButtonHtml(uid) {
  if (socIsMe(uid) || !SOC.settings || SOC.missing) return '';
  if (socIsHidden(uid)) return `<div class="rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 flex items-center gap-2 text-[12px]">
      <span class="flex-1 text-slate-300">🙈 Verborgen – sieht nichts von dem, was du teilst.</span>
      <button type="button" data-on-click="socToggleHide(${jsAttrArg(String(uid))})" class="text-emerald-400 font-semibold flex-shrink-0">Aufheben</button></div>`;
  return `<button type="button" data-on-click="socToggleHide(${jsAttrArg(String(uid))})" class="w-full text-[12px] text-slate-400 hover:text-slate-200 py-1">🙈 Vor dieser Person verbergen</button>`;
}
export async function socToggleHide(uid) {
  const id = String(uid), hide = !socIsHidden(id);
  const name = socMember(id)?.username || 'diese Person';
  if (hide && !(await uiConfirm(`Alles Geteilte vor ${name} verbergen?\n\nSie sieht dann von dir keine Aktivität, kein „Heute da“, keine Profilangaben, kein Profilbild und keine Routenlisten – egal, was du für Community oder Kleingruppen freigibst. Für sie sieht es so aus, als würdest du nichts teilen.\n\nDeinen Namen in Mitgliederlisten und Challenge-Bestenlisten sieht sie weiter.${socIsFriend(id) ? ' Als Freund*in sieht sie weiter, was du Freund*innen zeigst.' : ''}`, { ok: 'Verbergen' }))) return;
  const list = (SOC.settings.hidden_from || []).filter(x => x !== id);
  if (hide) list.push(id);
  await socSaveSettings({ hidden_from: list.slice(-500) }, true);
  socToast(hide ? `🙈 Vor ${name} verborgen.` : `${name} sieht wieder, was du teilst.`);
  socRefreshProfile();
  renderSocialDrawer();
}
export function socHiddenListHtml() {
  const ids = SOC.settings?.hidden_from || [];
  if (!socHasCommunityCols() || !ids.length) return '';
  const who = id => socMember(id) || socAnyMember(id);   // in den Einstellungen ist evtl. keine Community-Übersicht geladen
  const known = ids.filter(who), other = ids.length - known.length;
  return `<div class="space-y-2"><p class="text-[10px] uppercase font-semibold text-slate-400">Verborgen vor</p>
      <div class="zeilen">
        ${known.map(id => `<div class="zeile">${socRoboHtml(id, 26)}<span class="flex-1 min-w-0 text-[12px] text-slate-200 truncate">${escapeHtmlText(who(id).username || '?')}</span>
          <button type="button" data-on-click="socToggleHide(${jsAttrArg(id)})" class="text-[11px] text-emerald-400 font-semibold">Aufheben</button></div>`).join('')}
        ${other ? `<p class="text-[10px] text-slate-500 px-1 py-1">${other === 1 ? '1 weitere Person' : `${other} weitere Personen`}</p>` : ''}</div></div>`;
}
// Eigene Freigaben je Kleingruppe: community_group_members.share (null = wie Spalte „Kleingruppen“)
export function socGroupEffective(g, k) {
  const sh = socNormShare(SOC.settings.share);
  if (sh.c.on && sh.c.f[k]) return true;
  return g.my_share ? !!g.my_share[k] : sh.g.on && sh.g.f[k];
}
export function socGroupShareHtml(g) {
  if (!SOC.settings || SOC.missing) return '';
  const key = 'sh:' + g.id, open = !!SOC.open[key], own = !!g.my_share, gid = jsAttrArg(g.id);
  const n = SOC_FEATURES.filter(([k]) => socGroupEffective(g, k)).length;
  const head = `<button type="button" data-on-click="socToggleOpen(${jsAttrArg(key)})" class="w-full flex items-center gap-2.5 min-h-[2.75rem] text-sm text-slate-200">
      <span>🔒</span><span class="flex-1 text-left">Freigaben für diese Gruppe <span class="block text-xs text-slate-400"> ${own ? 'eigene' : 'wie Spalte Kleingruppen'} · ${n ? `${n} von ${SOC_FEATURES.length}` : 'nichts'}</span></span>
      <span class="text-slate-500 text-xs">${open ? '▼' : '▶'}</span></button>`;
  if (!open) return head;
  const sh = socNormShare(SOC.settings.share);
  const rows = own ? SOC_FEATURES.map(([k, l]) => {
    const viaC = sh.c.on && sh.c.f[k];
    return `<div class="flex items-center gap-2 px-2 py-1"><span class="flex-1 text-[12px] text-slate-300">${l}</span>
      ${viaC ? socToggle(true, '', { sm: true, dis: true, title: 'Gilt schon über die Community' }) : socToggle(!!g.my_share[k], `socGroupShareToggle(${gid}, ${jsAttrArg(k)})`, { sm: true })}</div>`;
  }).join('') : '';
  return head + `<div class="mx-2 mb-1.5 rounded-lg bg-slate-900/70 border border-slate-700/70 p-2 space-y-1.5">
      <div class="soc-seg">${[['default', 'Wie Spalte Kleingruppen'], ['own', 'Eigene']].map(([v, l]) => `<button type="button" class="${(own ? 'own' : 'default') === v ? 'on' : ''}" data-on-click="socGroupShareMode(${gid}, ${jsAttrArg(v)})">${l}</button>`).join('')}</div>
      ${own ? rows : '<p class="text-[10px] text-slate-500 leading-snug px-1">Diese Gruppe sieht, was du in „Was teilst du?“ für Kleingruppen (und die Community) freigibst.</p>'}
      ${socIsAnon() && own ? '<p class="text-[10px] text-sky-300 px-1">🎭 Geteiltes kann dich erkennbar machen.</p>' : ''}</div>`;
}
export async function socGroupShareSave(g, share) {
  try {
    const r = await socRpc('community_group_set_share', { p_group: g.id, p_share: share });
    g.my_share = r || null;
  } catch (e) { socToast(SOC.missing ? 'Dafür fehlt noch ein Datenbank-Update (SQL 17za).' : 'Konnte nicht gespeichert werden: ' + (e.message || e)); }
  renderSocialDrawer();
}
export function socGroupShareMode(gid, mode) {
  const g = socGroupById(gid);
  if (!g || (mode === 'own') === !!g.my_share) return;
  if (mode !== 'own') return socGroupShareSave(g, null);
  const sh = socNormShare(SOC.settings.share);   // Start: was die Gruppe bisher über die Spalte „Kleingruppen“ sah
  return socGroupShareSave(g, Object.fromEntries(SOC_FEATURES.map(([k]) => [k, sh.g.on && sh.g.f[k]])));
}
export function socGroupShareToggle(gid, k) {
  const g = socGroupById(gid);
  if (!g?.my_share) return;
  const next = { ...Object.fromEntries(SOC_FEATURES.map(([x]) => [x, !!g.my_share[x]])), [k]: !g.my_share[k] };
  if (next[k]) socAnonShareHint();
  g.my_share = next;   // sofort zeigen, Antwort der DB überschreibt
  return socGroupShareSave(g, next);
}
// ---------- Freundesprofil: Reiter „Aktuell“ (Phase E, RPC friend_activity) ----------
export function socFriendNowHtml(d) {
  if (!d) return '<p class="text-xs text-slate-400 py-8 text-center">Nicht verfügbar.</p>';
  const sees = d.sees || {}, items = Array.isArray(d.items) ? d.items : [];
  const anything = Object.values(sees).some(Boolean);
  if (!anything) return '<div class="flex items-center gap-2 py-3 text-[12px] text-slate-400">🔒 Teilt mit Freund*innen noch keine Durchstiege, kein „Heute da“ und keine Profilangaben.</div>';
  const ig = d.profile?.instagram && /^[A-Za-z0-9._]{1,30}$/.test(d.profile.instagram) ? d.profile.instagram : '';
  const since = d.here?.since ? new Date(d.here.since).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' }) : '';
  const row = x => {
    const st = SOC_ST[x.status] || SOC_ST.topped;
    return `<div class="flex items-center gap-2.5 py-2.5">
      <span class="w-3.5 h-3.5 rounded-full flex-shrink-0 border border-black/30" style="background:${escapeHtmlText(holdColorBg(x.hold_color, '#64748b'))}"></span>
      <span class="flex-1 min-w-0"><span class="block text-[12px] text-slate-100 truncate"><b>${escapeHtmlText(x.grade || '?')}</b>${x.name ? ` · ${escapeHtmlText(x.name)}` : ''}${x.sector_name ? ` <span class="text-slate-500">· ${escapeHtmlText(x.sector_name)}</span>` : ''}</span>
        <span class="block text-[10px] text-slate-500 truncate">${escapeHtmlText(x.gym_name || '')} · ${escapeHtmlText(socAgo(x.at))}${x.attempts ? ` · ${socTriesText(x.attempts)}` : ''}</span></span>
      ${x.rating ? socStars(x.rating, 10) : ''}${x.feel ? socFeelChip(x.feel, true) : ''}
      <span class="text-[10px] font-semibold flex-shrink-0" style="color:${st.color}">${st.ico} ${st.label}</span></div>`;
  };
  return `${since ? `<div class="flex items-center gap-2 text-[12px] font-semibold text-emerald-300">📍 Heute in ${escapeHtmlText(d.here.gym_name || 'der Halle')} · seit ${escapeHtmlText(since)}</div>` : ''}
    ${d.profile?.bio ? `<p class="text-sm text-slate-300 leading-snug">${escapeHtmlText(d.profile.bio)}</p>` : ''}
    ${ig ? `<a class="flex items-center justify-center gap-2 rounded-lg border border-slate-600 bg-slate-900 hover:border-slate-500 py-2 text-sm" style="color:#e1306c" href="${escapeHtmlText('https://www.instagram.com/' + encodeURIComponent(ig) + '/')}" target="_blank" rel="noopener noreferrer" title="@${escapeHtmlText(ig)}">${socIgIcon(16)} Mein Instagram</a>` : ''}
    ${sees.tops || sees.flash || sees.attempts ? `<p class="text-[10px] uppercase font-semibold text-slate-400 pt-1">Letzte 14 Tage</p>
      ${items.length ? `<div class="zeilen">${items.map(row).join('')}</div>` : '<p class="text-[11px] text-slate-500">In den letzten 14 Tagen nichts Geteiltes.</p>'}` : ''}`;
}
export function socSetBio(v) {
  const bio = String(v || '').trim().slice(0, 160);
  if (bio === (SOC.settings.bio || '')) return;
  socSaveSettings({ bio: bio || null }, true);
  SOC.settings.bio = bio;
}
export function socSetInstagram(v) {
  const ig = String(v || '').trim().replace(/^@/, '').replace(/^(https?:\/\/)?(www\.|m\.)?instagram\.com\//i, '').replace(/[?#].*$/, '').replace(/\/.*$/, '');
  if (ig && !/^[A-Za-z0-9._]{1,30}$/.test(ig)) { socToast('Instagram: Benutzername (Buchstaben, Zahlen, Punkt, Unterstrich) oder Link zum Profil eintragen.'); renderSocialDrawer(); return; }
  if (ig === (SOC.settings.instagram || '')) return;
  socSaveSettings({ instagram: ig || null }, true);
  SOC.settings.instagram = ig;
  renderSocialDrawer();
}
export function socRobotOpen() {
  SOC.roboChoices = SOC.roboChoices ? null : Array.from({ length: 8 }, roboterZufall);
  renderSocialDrawer();
}
export function socRobotDice() { SOC.roboChoices = Array.from({ length: 8 }, roboterZufall); renderSocialDrawer(); }
export function socPickRobot(i) {
  const r = SOC.roboChoices?.[i];
  if (!r) return;
  socSaveSettings({ robot: r }, true);
  SOC.roboChoices = null;
  renderSocialDrawer();
}

// ---------- Community: Suche, Heute da, Kleingruppen, alle Mitglieder ----------
export function socPersonRowHtml(m, g = null) {
  const uid = String(m.user_id), inv = g && (g.members || []).find(x => String(x.user_id) === uid)?.status === 'invited';
  const off = m.active === false, on = SOC.sel.includes(uid);
  const sub = off ? 'Social Tab aus' : inv ? 'eingeladen' : (m.bio || '');
  return `<div class="soc-person flex items-center gap-3 py-2 cursor-pointer${on ? ' an' : ''}${inv ? ' opacity-60' : ''}"
      data-on-pointerdown="socPressStart(${jsAttrArg(uid)})" data-on-pointerup="socPressEnd()" data-on-pointerleave="socPressEnd()" data-on-pointercancel="socPressEnd()"
      data-on-contextmenu="event.preventDefault()" data-on-click="socPersonTap(${jsAttrArg(uid)})">
      ${SOC.select ? `<span class="w-5 h-5 rounded-md border flex items-center justify-center text-[11px] flex-shrink-0 ${on ? 'bg-emerald-500 border-emerald-400 text-slate-900' : 'border-slate-500'}">${on ? '✓' : ''}</span>` : ''}
      ${socRoboHtml(uid, 40, { ig: !off })}
      <span class="flex-1 min-w-0"><span class="text-sm font-bold block truncate ${off ? 'text-slate-500' : 'text-slate-100'}">${escapeHtmlText(m.username || '?')}</span>
        ${sub ? `<span class="text-xs ${inv ? 'text-amber-400' : 'text-slate-400'} block truncate">${escapeHtmlText(sub)}</span>` : ''}</span>
      ${socIsHidden(uid) ? '<span class="text-[10px]" title="Du verbirgst alles Geteilte vor dieser Person">🙈</span>' : ''}
      ${socSeesActs(uid) ? '<span class="text-[10px]" title="Teilt Aktivität mit dir">👀</span>' : ''}</div>`;
}
export function socCardHtml(key, title, sub, avatars, body, badge = '') {
  const open = !!SOC.open[key];
  return `<div>
      <button type="button" data-on-click="socToggleOpen(${jsAttrArg(key)})" aria-expanded="${open}" class="w-full flex items-center gap-3 py-3 text-left">
        <span class="flex-1 min-w-0"><b class="text-base leading-snug text-slate-100 block truncate">${escapeHtmlText(title)}</b><span class="text-xs text-slate-400 block truncate">${escapeHtmlText(sub)}</span></span>
        ${badge}<span class="flex">${avatars}</span><span class="text-slate-500 text-xs w-3">${open ? '▼' : '▶'}</span></button>
      ${open ? `<div class="pb-3">${body}</div>` : ''}</div>`;
}
export function socToggleOpen(key) { SOC.open[key] = !SOC.open[key]; renderSocialDrawer(); }
export const socActionRow = (ico, label, call, danger = false) =>
  `<button type="button" data-on-click="${call}" class="w-full flex items-center gap-2.5 min-h-[2.75rem] text-sm ${danger ? 'text-red-400' : 'text-slate-200'}">${ico ? `<span>${ico}</span>` : ''}<span class="flex-1 text-left">${label}</span>${danger ? '' : '<span class="text-slate-500 text-xs">▶</span>'}</button>`;
export function socCommunityListHtml() {
  const q = SOC.q.trim().toLowerCase();
  const members = socMembers();
  if (q) {
    const hits = members.filter(m => String(m.username || '').toLowerCase().includes(q));
    return `<div class="kasten-flaeche px-4 py-2">${hits.map(m => socPersonRowHtml(m)).join('') || '<p class="text-sm text-slate-400 py-2">Niemand gefunden.</p>'}</div>`;
  }
  const here = members.filter(m => m.here_since);
  const hereHtml = here.length ? `<div class="kasten-flaeche px-4 py-3 flex items-center gap-3">
      <span class="flex flex-shrink-0">${socRoboStack(here.map(m => String(m.user_id)), 32)}</span>
      <span class="flex-1 min-w-0"><b class="block text-sm text-slate-100">Heute da</b><span class="block text-xs text-slate-400 truncate" data-i18n-skip>${escapeHtmlText(here.map(m => m.username).join(', '))}</span></span></div>` : '';
  const groups = socMyGroups().map(g => {
    const others = (g.members || []).filter(x => !socIsMe(x.user_id));
    const nIn = (g.members || []).filter(x => x.status === 'member').length, nInv = others.filter(x => x.status === 'invited').length;
    const rows = others.map(x => socMember(x.user_id)).filter(Boolean).map(m => socPersonRowHtml(m, g)).join('');
    const nameRow = socIsAnon() ? `<div class="flex items-center gap-2.5 rounded-lg px-2 py-2"><span>🎭</span>
        <span class="flex-1 min-w-0"><span class="text-[12px] text-slate-200 block">In dieser Gruppe mit Namen</span>
          <span class="text-[10px] text-slate-500 block leading-tight">${g.my_show_name ? 'Die Mitglieder sehen deinen Benutzernamen – überall in der Community.' : `Die Mitglieder sehen deinen Decknamen „${escapeHtmlText(socMyAlias())}“.`}</span></span>
        ${socToggle(!!g.my_show_name, `socToggleGroupName(${jsAttrArg(g.id)})`, { sm: true })}</div>` : '';
    const body = (rows || '<p class="text-[11px] text-slate-500 px-2 py-1">Noch niemand außer dir – Personen gedrückt halten, um sie einzuladen.</p>') + `<div class="soc-aktionen">
      ${nameRow}
      ${socGroupShareHtml(g)}
      ${socActionRow('🗺️', 'Aktivität aller Mitglieder auf der Karte', `socViewGroup(${jsAttrArg(g.id)})`)}
      ${socActionRow('🏅', 'Challenge für diese Gruppe', `socGroupChallenge(${jsAttrArg(g.id)})`)}
      ${socActionRow('✏️', 'Umbenennen', `socRenameGroup(${jsAttrArg(g.id)})`)}
      ${socIsMe(g.created_by) ? '' : socActionRow('🛑', 'Gruppe melden', `openMelden('group', ${jsAttrArg(g.id)}, ${jsAttrArg(g.name)}, ${jsAttrArg(g.created_by || '')}, ${jsAttrArg(SOC.cid)})`)}
      ${socActionRow('', nIn <= 1 ? 'Gruppe auflösen' : 'Gruppe verlassen', `socLeaveGroup(${jsAttrArg(g.id)})`, true)}</div>`;
    return socCardHtml(g.id, g.name, `${nIn} ${nIn === 1 ? 'Mitglied' : 'Mitglieder'}${nInv ? ` · ${nInv} eingeladen` : ''}`,
      socRoboStack(socGroupMemberIds(g).filter(id => !socIsMe(id))), body);
  }).join('');
  const all = socCardHtml('all', 'Community', `${socCommunityName(SOC.cid)} · ${members.length}`, '',
    members.map(m => socPersonRowHtml(m)).join('') || '<p class="text-[11px] text-slate-500 px-2 py-1">Noch keine weiteren Mitglieder.</p>');
  return hereHtml + `<section class="space-y-2.5">
      <div class="leiste-abschnitt"><h4 class="gs-titel">Kleingruppen</h4><button type="button" data-on-click="socNewGroup()" class="gs-schalter" title="Neue Kleingruppe">+ Neu</button></div>
      ${groups ? `<div class="kasten-flaeche zeilen px-4">${groups}</div>` : '<p class="text-sm text-slate-400">Noch keine. Halte unten eine Person gedrückt, um sie auszuwählen und eine Kleingruppe zu gründen.</p>'}</section>
    <section class="space-y-2.5"><div class="leiste-abschnitt"><h4 class="gs-titel">Personen</h4></div>
      <div class="kasten-flaeche zeilen px-4">${all}${socFriendsCardHtml()}</div>
      <p class="text-xs text-slate-400">${SOC.select ? 'Tippen = auswählen' : 'Person gedrückt halten = auswählen'}</p></section>`;
}
// Ausklappliste „Freund*innen“ (Phase B): Mitglieder dieser Community wie in der Community-Liste (Profilkarte, auswählbar),
// alle anderen Freund*innen öffnen ihr Freundesprofil. Sichtbarkeit für Freund*innen: Spalte „Freund*innen“ der Matrix.
export const SOC_ZAHL = 'zahl-punkt bg-emerald-500 text-slate-900 font-bold text-[10px]';
export function socPostfach() { openModal('friend-requests-modal'); }
export function socFriendsCardHtml() {
  const zahl = inboxCount();   // offene Anfragen und Einladungen
  const friends = (localFriendsList || []).slice().sort((a, b) => String(a.username || '').localeCompare(String(b.username || ''), 'de'));
  const inCm = friends.filter(f => socMember(f.id)), outside = friends.filter(f => !socMember(f.id));
  const rows = inCm.map(f => socPersonRowHtml(socMember(f.id))).join('')
    + outside.map(f => `<button type="button" data-on-click="viewFriendProfile(${jsAttrArg(String(f.id))})" class="w-full flex items-center gap-3 py-2 text-left">
        ${avatarCircle(f.avatarUrl, f.username, 'w-10 h-10 text-xs', f.id)}
        <span class="flex-1 min-w-0"><span class="text-sm font-bold text-slate-100 block truncate">${escapeHtmlText(f.username || '?')}</span>
          <span class="text-xs text-slate-400 block">nicht in dieser Community</span></span><span class="text-slate-500 text-xs">▶</span></button>`).join('');
  const body = (rows || '<p class="text-[11px] text-slate-500 px-2 py-1">Noch keine Freund*innen. Halte eine Person gedrückt und schicke ihr eine Anfrage.</p>')
    + `<div class="soc-aktionen">${socActionRow('👤', 'Freund*in hinzufügen', 'freundeOeffnen()')}
      ${socActionRow('📧', `Postfach${zahl ? ` <span data-inbox-badge class="${SOC_ZAHL}">${zahl}</span>` : ''}`, 'socPostfach()')}
      ${socActionRow('🔒', 'Was sehen Freund*innen?', 'socGoPrivacySettings()')}</div>`;
  return socCardHtml('friends', 'Freund*innen', `${friends.length}${inCm.length ? ` · ${inCm.length} in dieser Community` : ''}`,
    socRoboStack(inCm.map(f => String(f.id))), body, zahl ? `<span data-inbox-badge title="Offene Anfragen" class="${SOC_ZAHL}">${zahl}</span>` : '');
}
export function socCommunityHtml() {
  if (!SOC.overview?.active) return '';
  const search = `<div class="relative"><span class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">🔍</span>
      <input id="soc-search" value="${escapeHtmlText(SOC.q)}" placeholder="Person suchen" data-on-input="socSearch(this.value)" class="soc-suche"></div>`;
  const selBar = SOC.select ? `<div class="soc-auswahl sticky -mx-4 -mb-4 px-4 py-3 bg-slate-900 border-t border-slate-700 flex items-center gap-2">
      <span class="text-sm text-slate-200 flex-1"><b>${SOC.sel.length}</b> ausgewählt</span>
      <button type="button" data-on-click="socSelectCancel()" class="bg-slate-700 hover:bg-slate-600 text-slate-300 px-2.5 py-2 rounded-lg text-xs" aria-label="Auswahl abbrechen">✕</button>
      <button type="button" data-on-click="socSelectFriend()" class="bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-slate-100 font-semibold px-2.5 py-2 rounded-lg text-xs" title="Freundschaftsanfrage an alle Ausgewählten" ${SOC.sel.length ? '' : 'disabled'}>👋 Anfrage</button>
      <button type="button" data-on-click="socSelectAdd()" class="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold px-3 py-2 rounded-lg text-xs" ${SOC.sel.length ? '' : 'disabled'}>Zu Kleingruppe</button></div>` : '';
  return search + `<div id="soc-cm-list" class="space-y-4">${socCommunityListHtml()}</div>` + selBar;
}
export function socSearch(v) {
  SOC.q = String(v || '');
  const list = document.getElementById('soc-cm-list');
  if (list) list.innerHTML = socCommunityListHtml();   // nur die Liste – das Suchfeld behält den Fokus
}
// Gedrückt halten = auswählen, Tippen = Profil (bzw. Auswahl umschalten)
export function socPressStart(uid) {
  socLp.fired = false;
  clearTimeout(socLp.timer);
  socLp.timer = setTimeout(() => {
    socLp.fired = true;
    SOC.select = true;
    if (!SOC.sel.includes(uid)) SOC.sel.push(uid);
    if (navigator.vibrate) navigator.vibrate(20);
    renderSocialDrawer();
  }, SOC_LONGPRESS_MS);
}
export function socPressEnd() { clearTimeout(socLp.timer); }
export function socPersonTap(uid) {
  if (socLp.fired) { socLp.fired = false; return; }
  if (SOC.select) {
    const i = SOC.sel.indexOf(uid);
    if (i < 0) SOC.sel.push(uid); else SOC.sel.splice(i, 1);
    renderSocialDrawer();
    return;
  }
  socOpenProfile(uid);
}
export function socSelectCancel() { SOC.select = false; SOC.sel = []; renderSocialDrawer(); }

// ---------- Kleingruppen ----------
export async function socGroupCall(fn, args, ok) {
  try {
    const res = await socRpc(fn, args);
    if (ok) socToast(ok);
    await socLoad(SOC.cid, true);
    return res ?? true;
  } catch (e) {
    alert(`Das hat nicht geklappt: ${e.message || e}`);
    return null;
  }
}
export function socSelectAdd() {
  if (!SOC.sel.length) return;
  const names = SOC.sel.map(id => socMember(id)?.username || '?');
  const groups = socMyGroups();
  socShowModal(`<div class="bg-slate-800 border border-slate-700 rounded-2xl p-4 w-full max-w-sm space-y-3 shadow-2xl">
    <div class="flex items-center justify-between"><p class="font-bold text-slate-100">Zu Kleingruppe hinzufügen</p>${socCloseX('socCloseModal()')}</div>
    <div class="flex items-center gap-1">${socRoboStack(SOC.sel, 26, 6)}<span class="text-[11px] text-slate-400 ml-1 truncate">${escapeHtmlText(names.join(', '))}</span></div>
    ${groups.length ? `<div class="space-y-1.5">${groups.map(g => `<button type="button" data-on-click="socAddSelectedTo(${jsAttrArg(g.id)})" class="w-full flex items-center justify-between rounded-lg border border-slate-700 bg-slate-900 hover:border-slate-500 px-3 py-2 text-left">
        <span class="text-[13px] font-semibold text-slate-100 truncate">${escapeHtmlText(g.name)}</span><span class="text-[10px] text-slate-500 flex-shrink-0">${socGroupMemberIds(g).length} Mitglieder</span></button>`).join('')}</div>` : ''}
    <div class="${groups.length ? 'border-t border-slate-700 pt-3 ' : ''}space-y-2"><p class="text-[11px] text-slate-400 uppercase font-semibold">Neue Kleingruppe</p>
      <div class="flex gap-2"><input id="soc-new-group" maxlength="40" placeholder="Name, z. B. Mittwochsrunde" data-on-keydown.enter.prevent="socCreateFromSelection()" class="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg p-2 text-xs text-slate-100">
        <button type="button" data-on-click="socCreateFromSelection()" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 rounded-lg text-xs">Gründen</button></div></div>
    ${socAlsoFriendHtml(SOC.sel)}
    <p class="text-[10px] text-slate-500 leading-snug">Die Einladung erscheint unter Social › Aktivität.</p>
  </div>`);
}
// Häkchen „Gleichzeitig Freundschaftsanfrage senden“ (optional, standardmäßig aus) – nur, wenn jemand noch nicht befreundet ist
export function socAlsoFriendHtml(ids) {
  const n = (ids || []).filter(socCanRequest).length;
  if (!n) return '';
  return `<label class="flex items-start gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 cursor-pointer">
      <input type="checkbox" id="soc-also-friend" class="mt-0.5 accent-emerald-500">
      <span class="text-[12px] text-slate-200 leading-snug">Gleichzeitig Freundschaftsanfrage senden<span class="block text-[10px] text-slate-500">${n === 1 ? 'an die Person, mit der du noch nicht befreundet bist' : `an ${n} Personen, mit denen du noch nicht befreundet bist`}</span></span></label>`;
}
export const socAlsoFriendChecked = () => !!document.getElementById('soc-also-friend')?.checked;
export async function socAddSelectedTo(gid) {
  const sel = SOC.sel.slice(), alsoFriend = socAlsoFriendChecked();
  const n = await socGroupCall('community_group_invite', { p_group: gid, p_users: sel }, null);
  if (n === null) return;
  socCloseModal();
  SOC.select = false; SOC.sel = []; SOC.open[gid] = true;
  const inv = Number(n) > 0 ? `${n} ${Number(n) === 1 ? 'Einladung' : 'Einladungen'} verschickt` : 'Schon alle eingeladen';
  const fr = alsoFriend ? await socSendFriendRequests(sel) : null;
  socToast(fr ? `${inv} · ${socFriendResultText(fr)}` : inv);
  renderSocialDrawer();
}
export async function socCreateFromSelection() {
  const name = (document.getElementById('soc-new-group')?.value || '').trim();
  if (!name) { document.getElementById('soc-new-group')?.focus(); return; }
  const sel = SOC.sel.slice(), alsoFriend = socAlsoFriendChecked();
  const id = await socGroupCall('community_group_create', { p_cid: SOC.cid, p_name: name, p_users: sel }, alsoFriend ? null : 'Kleingruppe gegründet – Einladungen verschickt');
  if (id === null) return;
  socCloseModal();
  SOC.select = false; SOC.sel = [];
  if (id) SOC.open[String(id)] = true;
  if (alsoFriend) {
    const fr = await socSendFriendRequests(sel);
    socToast(`Kleingruppe gegründet – Einladungen verschickt${fr ? ` · ${socFriendResultText(fr)}` : ''}`);
  }
  renderSocialDrawer();
}
export async function socNewGroup() {
  const name = await uiPrompt('Neue Kleingruppe\n\nWie soll sie heißen? Mitglieder lädst du danach ein: Person in der Liste gedrückt halten.', '');
  if (!name || !name.trim()) return;
  const id = await socGroupCall('community_group_create', { p_cid: SOC.cid, p_name: name.trim(), p_users: [] }, 'Kleingruppe gegründet');
  if (id) { SOC.open[String(id)] = true; SOC.open.all = true; renderSocialDrawer(); }
}
export async function socRenameGroup(gid) {
  const g = socGroupById(gid);
  if (!g) return;
  const name = await uiPrompt('Kleingruppe umbenennen', g.name);
  if (!name || !name.trim() || name.trim() === g.name) return;
  await socGroupCall('community_group_rename', { p_group: gid, p_name: name.trim() }, 'Umbenannt');
}
export async function socLeaveGroup(gid) {
  const g = socGroupById(gid);
  if (!g) return;
  // Letztes Mitglied: Verlassen = Auflösen (die Datenbank löscht Gruppen ohne Mitglieder, offene Einladungen mit)
  const last = socGroupMemberIds(g).length <= 1;
  const nInv = (g.members || []).filter(x => x.status === 'invited').length;
  const msg = last
    ? `„${g.name}“ auflösen?\n\nDu bist das letzte Mitglied – die Kleingruppe wird gelöscht.${nInv ? ` ${nInv === 1 ? 'Die offene Einladung wird' : `${nInv} offene Einladungen werden`} zurückgezogen.` : ''}`
    : `„${g.name}“ verlassen?\n\nDu kannst nur wieder beitreten, wenn dich jemand erneut einlädt.`;
  if (!(await uiConfirm(msg, { ok: last ? 'Auflösen' : 'Verlassen' }))) return;
  await socGroupCall('community_group_leave', { p_group: gid }, last ? 'Kleingruppe aufgelöst' : 'Kleingruppe verlassen');
}
export async function socRespondInvite(gid, accept) {
  await socGroupCall('community_group_respond', { p_group: gid, p_accept: !!accept }, accept ? 'Willkommen in der Kleingruppe!' : 'Einladung abgelehnt');
}
// Einladung annehmen und die gleichzeitig geschickte Freundschaftsanfrage der einladenden Person gleich mit
export async function socRespondInviteFriend(gid) {
  const g = socGroupById(gid), req = g?.invited_by ? socReqIn(g.invited_by) : null;
  const ok = await socGroupCall('community_group_respond', { p_group: gid, p_accept: true }, null);
  if (ok === null) return;
  if (req) await acceptFriendRequest(req.id);
  socToast(req ? 'Willkommen in der Kleingruppe – ihr seid jetzt befreundet!' : 'Willkommen in der Kleingruppe!');
  renderSocialDrawer();
}

// ---------- Freundschaftsanfragen (intern/supabase/community/supabase_social_friend_requests.sql) ----------
// Eingehende Anfragen stehen wie im Postfach in pendingRequests, ausgehende in SOC.reqOut.
export async function socLoadFriendRequests() {
  const me = socMe();
  if (!me) return;
  const { data, error } = await supabaseClient.from('friend_requests')
    .select('id, sender_id, receiver_id, profiles!friend_requests_sender_id_fkey(username)')
    .or(`sender_id.eq.${me},receiver_id.eq.${me}`)
    .eq('status', 'pending');
  if (error || !data) return;
  SOC.reqOut = data.filter(r => String(r.sender_id) === String(me)).map(r => String(r.receiver_id));
  const incoming = data.filter(r => String(r.receiver_id) === String(me))
    .map(r => ({ id: r.id, senderId: r.sender_id, senderUsername: r.profiles?.username || 'Unbekannt' }));
  const changed = incoming.map(r => r.id).join() !== (pendingRequests || []).map(r => r.id).join();
  assignPendingRequests(incoming);
  if (changed) renderSocial();   // Zähler am Postfach mitziehen
}
export const socIsFriend = uid => (localFriendsList || []).some(f => String(f.id) === String(uid));
export const socReqIn = uid => (pendingRequests || []).find(r => String(r.senderId) === String(uid)) || null;
export const socReqSent = uid => SOC.reqOut.includes(String(uid));
export const socCanRequest = uid => !!uid && !socIsMe(uid) && !socIsFriend(uid) && !socReqIn(uid) && !socReqSent(uid);
// Anfragen senden; Ergebnis { sent: [ids], blocked, existing } oder null bei Fehler
export async function socSendFriendRequests(ids) {
  const list = [...new Set((ids || []).map(String))].filter(socCanRequest);
  if (!list.length) return { sent: [], blocked: 0, existing: (ids || []).length };
  const { data, error } = await supabaseClient.rpc('friend_request_send', { p_users: list });
  if (error) {
    const missing = /does not exist|schema cache|could not find/i.test(error.message || '');
    alert(missing ? 'Freundschaftsanfragen aus dem Social Tab brauchen noch ein Datenbank-Update (supabase_social_friend_requests.sql).'
      : `Freundschaftsanfrage hat nicht geklappt: ${error.message || error}`);
    return null;
  }
  const sent = (Array.isArray(data?.sent) ? data.sent : []).map(String);
  SOC.reqOut = [...new Set([...SOC.reqOut, ...sent])];
  return { sent, blocked: Number(data?.blocked) || 0, existing: Number(data?.existing) || 0 };
}
export function socFriendResultText(r) {
  const n = r.sent.length;
  const parts = [n ? `${n} ${n === 1 ? 'Freundschaftsanfrage' : 'Freundschaftsanfragen'} gesendet` : 'Keine Freundschaftsanfrage gesendet'];
  if (r.blocked) parts.push(`${r.blocked} ${r.blocked === 1 ? 'Person nimmt' : 'Personen nehmen'} keine Anfragen an`);
  return parts.join(' – ');
}
// Profilkarte: eine Person anfragen
export async function socFriendRequest(uid) {
  const r = await socSendFriendRequests([uid]);
  if (!r) return;
  socToast(r.sent.length ? 'Freundschaftsanfrage gesendet' : r.blocked ? 'Diese Person nimmt keine Freundschaftsanfragen an.' : 'Ihr seid schon befreundet oder es läuft schon eine Anfrage.');
  socRefreshProfile();
}
// Mehrfachauswahl: alle Ausgewählten anfragen
export async function socSelectFriend() {
  const sel = SOC.sel.slice();
  if (!sel.length) return;
  if (!sel.some(socCanRequest)) { socToast('Mit allen Ausgewählten bist du schon befreundet oder hast schon angefragt.'); return; }
  const r = await socSendFriendRequests(sel);
  if (!r) return;
  SOC.select = false; SOC.sel = [];
  socToast(socFriendResultText(r));
  renderSocialDrawer();
}
export async function socAcceptFriend(reqId) {
  await acceptFriendRequest(reqId);
  renderSocialDrawer(); socUpdateFab(); socRefreshProfile();
}
export async function socDeclineFriend(reqId) {
  await declineFriendRequest(reqId);
  renderSocialDrawer(); socUpdateFab(); socRefreshProfile();
}
// Karte für Anfragen und Einladungen – gemeinsam für Social Tab und Postfach, damit beide gleich aussehen (25.12.2026)
export const SOC_KARTE = { anfrage: 'soc-neu', einladung: 'soc-neu', hinweis: '' };
export const socKnopfNein = (label, call) => `<button type="button" data-on-click="${call}" class="gs-schalter disabled:opacity-50">${label}</button>`;
export const socKnopfJa = (label, call) => `<button type="button" data-on-click="${call}" class="gs-schalter haupt disabled:opacity-50">${label}</button>`;
export const socKreis = emoji => `<span class="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center flex-shrink-0">${emoji}</span>`;
export function socKarteHtml(art, bild, text, sub, knoepfe, melden = '') {
  return `<div class="kasten-flaeche ${SOC_KARTE[art]} p-4 space-y-3">
        <div class="flex gap-2.5 ${sub ? 'items-start' : 'items-center'}">${bild}<div class="flex-1 min-w-0"><p class="text-[13px] text-slate-200 leading-snug">${text}</p>${sub}</div>${melden}</div>
        <div class="flex flex-wrap justify-end gap-2">${knoepfe}</div></div>`;
}
export function socFriendRequestsHtml() {
  const reqs = pendingRequests || [];
  if (!reqs.length) return '';
  return `<div class="space-y-2">${reqs.map(r => {
    const uid = String(r.senderId), inC = !!socMember(uid);
    return socKarteHtml('anfrage', socRoboHtml(uid, 32), `<b>${escapeHtmlText(r.senderUsername || 'Jemand')}</b> <span>möchte mit dir befreundet sein</span>`,
      inC ? `<p class="text-[10px] text-slate-500">aus ${escapeHtmlText(socCommunityName(SOC.cid))}</p>` : '',
      socKnopfNein('Ablehnen', `socDeclineFriend(${jsAttrArg(r.id)})`) + socKnopfJa('Annehmen', `socAcceptFriend(${jsAttrArg(r.id)})`),
      meldenSymbolHtml('user', uid, r.senderUsername || '', '', inC ? SOC.cid : ''));
  }).join('')}</div>`;
}
// Knopf/Zustand in der Profilkarte
export function socFriendButtonHtml(uid) {
  if (socIsMe(uid)) return '';
  const pill = t => `<div class="flex items-center justify-center gap-2 text-[12px] text-slate-400">${t}</div>`;
  if (socIsFriend(uid)) return pill('✓ Ihr seid befreundet');
  const req = socReqIn(uid);
  if (req) return `<button type="button" data-on-click="socAcceptFriend(${jsAttrArg(req.id)})" class="w-full bg-sky-600 hover:bg-sky-500 text-white font-bold py-2 rounded-lg text-sm">Freundschaftsanfrage annehmen</button>`;
  if (socReqSent(uid)) return pill('✉️ Freundschaftsanfrage gesendet');
  return `<button type="button" data-on-click="socFriendRequest(${jsAttrArg(uid)})" class="w-full border border-slate-600 hover:border-slate-400 bg-slate-900 text-slate-100 font-semibold py-2 rounded-lg text-sm">👋 Freundschaftsanfrage senden</button>`;
}
export function socRefreshProfile() {
  const box = document.getElementById('social-modal');
  if (!SOC.profile || !box || box.classList.contains('hidden') || box.dataset.uid !== String(SOC.profile.uid)) return;
  const m = socMember(SOC.profile.uid);
  if (m) box.innerHTML = socProfileHtml(m, SOC.profile.acts);
}

// ---------- Aktivität ----------
export function socActivityItemHtml(x) {
  const neu = Date.parse(x.at) > socSeenAt() ? '<span class="soc-new-dot" title="Neu"></span>' : '';
  const name = `<b class="text-slate-100">${escapeHtmlText(x.kind === 'routes' ? (x.username || socName(x.user_id)) : socName(x.user_id))}</b>`;
  const route = mapRoutes.find(r => String(r.id) === String(x.route_id));
  const wo = route ? `<span data-i18n-skip>${escapeHtmlText(route.sectorName || '')}</span>` : 'eine Route', punkt = route ? homePunktHtml(route, true) : '';
  if (x.kind === 'send') return rsZeileHtml(x, x.read ? '' : neu || '<span class="soc-new-dot" title="Neu"></span>', route);
  let av = socRoboHtml(String(x.user_id), 40), text = '', extra = '', karte = '', titel = name;   // karte: Aufruf, mit dem der ganze Eintrag auf die Hallenkarte springt
  if (x.kind === 'ascent') {
    const st = SOC_ST[x.status] || SOC_ST.topped;
    karte = `socViewPerson(${jsAttrArg(String(x.user_id))})`;
    text = `<span class="font-semibold" style="color:${st.color}">${st.ico} ${x.status === 'topped' ? 'Top' : st.label}</span> · ${wo}`;
    const bits = [socStars(x.rating, 12), socFeelWort(x.feel), x.attempts > 1 ? `<span>${socTriesText(x.attempts)}</span>` : ''].filter(Boolean).join('');
    extra = bits ? `<span class="flex flex-wrap items-center gap-x-2.5 mt-0.5 text-xs text-slate-400">${bits}</span>` : '';
  } else if (x.kind === 'project') {
    // direkt zur Projektroute (Wunsch 25.12.2026); hängt sie nicht mehr, bleibt der Eintrag reiner Text
    if (mapRoutes.some(r => String(r.id) === String(x.route_id) && r.gymName === getMapGymName())) karte = `socViewProject(${jsAttrArg(String(x.user_id))}, ${jsAttrArg(String(x.route_id))})`;
    text = `<span class="font-semibold" style="color:var(--proj)">🎯 Projekt</span> · ${wo}`;
  } else if (x.kind === 'goal') {
    let title = '';
    try { title = goalTitle(goalFromRow({ type: x.type, params: x.params || {} })); } catch (e) { title = ''; }
    text = `<span class="font-semibold text-slate-200">🎉 Ziel erreicht</span>${title ? ` · <span>${escapeHtmlText(title)}</span>` : ''}`;
  } else if (x.kind === 'joined') {
    text = `<span>Neu in</span> <b>${escapeHtmlText(x.group_name || 'deiner Kleingruppe')}</b>`;
  } else if (x.kind === 'routes') {
    const t = String(x.text || '').split('\n')[0].replace(/:$/, '');
    text = escapeHtmlText(t || 'Neue Routen gesetzt');
  }
  const inhalt = `<span class="soc-bild">${av}${neu}</span><span class="flex-1 min-w-0"><span class="flex items-baseline gap-2 text-sm leading-snug"><span class="min-w-0 truncate">${titel}</span><span class="flex-shrink-0 text-xs text-slate-400">${escapeHtmlText(socAgo(x.at))}</span></span>
      <span class="block text-sm text-slate-300 leading-snug mt-0.5">${text}</span>${extra}</span>${punkt}`;
  return karte
    ? `<button type="button" data-on-click="${karte}" title="Auf der Karte ansehen" class="w-full text-left flex gap-3 items-center py-3">${inhalt}</button>`
    : `<div class="flex gap-3 items-center py-3">${inhalt}</div>`;
}
export function socActivityHtml() {
  if (!SOC.overview?.active) return '';
  const invites = socInvites().map(g => {
    const by = g.invited_by ? String(g.invited_by) : null, ms = socGroupMemberIds(g);
    const fr = by && socReqIn(by);   // gleichzeitig geschickte Freundschaftsanfrage → „Beitreten + befreunden“
    return `<div class="kasten-flaeche soc-neu p-4 space-y-3">
        <div class="flex gap-2.5 items-start">${by ? socRoboHtml(by, 32) : ''}<div class="flex-1 min-w-0"><p class="text-[13px] text-slate-200 leading-snug"><b>${escapeHtmlText(by ? socName(by) : 'Jemand')}</b> <span>lädt dich in die Kleingruppe</span> <b>${escapeHtmlText(g.name)}</b><span>${fr ? ' ein und möchte mit dir befreundet sein' : ' ein'}</span></p>
          <span class="flex mt-1">${socRoboStack(ms, 18, 8)}</span></div></div>
        <div class="flex flex-wrap justify-end gap-2"><button type="button" data-on-click="socRespondInvite(${jsAttrArg(g.id)}, false)" class="gs-schalter">Ablehnen</button>
          ${fr ? `<button type="button" data-on-click="socRespondInvite(${jsAttrArg(g.id)}, true)" class="gs-schalter">Nur beitreten</button>
          <button type="button" data-on-click="socRespondInviteFriend(${jsAttrArg(g.id)})" class="gs-schalter haupt">Beitreten + befreunden</button>`
          : `<button type="button" data-on-click="socRespondInvite(${jsAttrArg(g.id)}, true)" class="gs-schalter haupt">Annehmen</button>`}</div></div>`;
  }).join('');
  const alle = socFeedItems(), post = alle.filter(x => x.kind === 'send'), items = alle.filter(x => x.kind !== 'send' && socFeedPasst(x));   // an mich gesendete Routen zuerst, in jedem Reiter
  const gruppen = SOC.feedTab === 'groups' ? socMyGroups() : [], wahl = gruppen.some(g => String(g.id) === SOC.feedGroup) ? SOC.feedGroup : null;
  // Ausklappmenü statt einer dritten Knopfreihe (Nutzer*in 31.12.2026); schließt sich über .punkt-menue nach der Wahl und beim Tippen daneben
  const zeile = (id, name, an, fremd) => `<button type="button" class="${an ? 'an' : ''}" aria-pressed="${an}" data-on-click="socSetFeedGroup(${jsAttrArg(id)})"><span class="min-w-0 truncate"${fremd ? ' data-i18n-skip' : ''}>${escapeHtmlText(name)}</span>${an ? '<span aria-hidden="true">✓</span>' : ''}</button>`;
  const gewaehlt = gruppen.find(g => String(g.id) === wahl);
  const menue = gruppen.length > 1 ? `<details class="punkt-menue wahl"><summary><span class="min-w-0 truncate"${gewaehlt ? ' data-i18n-skip' : ''}>${escapeHtmlText(gewaehlt?.name || 'Alle')}</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>
      <div>${zeile('', 'Alle', !wahl)}${gruppen.map(g => zeile(String(g.id), g.name, wahl === String(g.id), true)).join('')}</div></details>` : '';
  const leer = SOC.feedTab === 'groups' && !gruppen.length ? 'Du bist hier noch in keiner Kleingruppe.' : 'In den letzten 14 Tagen noch nichts.';
  return `<div>
      ${socSeg([['community', 'Community'], ['groups', 'Kleingruppen'], ['friends', 'Freund*innen']], SOC.feedTab, 'socSetFeedTab')}
      ${menue}</div>
    ${socFriendRequestsHtml()}
    ${invites ? `<div class="space-y-2">${invites}</div>` : ''}
    ${post.length ? `<div class="kasten-flaeche zeilen px-4">${post.map(socActivityItemHtml).join('')}</div>` : ''}
    ${items.length ? `<div class="kasten-flaeche zeilen px-4">${items.map(socActivityItemHtml).join('')}</div>` : `<p class="text-sm text-slate-400 py-2">${leer}</p>`}`;
}
export function socSetFeedTab(v) { SOC.feedTab = ['groups', 'friends'].includes(v) ? v : 'community'; renderSocialDrawer(); }
export function socSetFeedGroup(id) { SOC.feedGroup = id || null; renderSocialDrawer(); }

// ---------- Challenges ----------
export async function socLoadChallenges() {
  if (!currentAuthUser) return;
  // chLoadList(true): Fortschritt laufender Challenges vorher neu rechnen (wie beim Öffnen des Challenge-Fensters) – sonst alter Stand
  try { await Promise.all([chLoadList(true), rlLoad(true)]); } catch (e) { /* Challenges-/Listen-Backend fehlt: Liste bleibt leer */ }
  SOC.chLoaded = true;
  if (SOC.drawerOpen && SOC.tab === 'challenges') renderSocialDrawer();
}
export function socChallengeItems() {
  const gym = chActiveGym();
  const byId = new Map(CH.list.filter(x => chSameGym(x.challenge, gym)).map(x => [String(x.challenge.id), x]));
  const list = (CH.official || []).map(c => {
    const x = byId.get(String(c.id));
    return x && x.status !== 'invited' ? x : { challenge: c, status: 'available', progress: 0, target: null };
  });
  return list.filter(x => !['done', 'ended'].includes(chState(x.challenge, x).key) && !CH.hidden.has(String(x.challenge.id)));
}
// Restzeit statt Datumsspanne: „noch 8 Tage“, „noch 5 Std.“, „ab 25.12.“; Challenges mit eigenem Start zeigen ihre Dauer
export function socChZeit(c, x) {
  const st = chState(c, x);
  if (st.key === 'upcoming') return `ab ${new Date(c.start_date).toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit' })}`;
  if (st.key !== 'running' || !st.deadline) return chTimeText(c);
  const std = Math.max(1, Math.round((st.deadline - Date.now()) / 3600000)), tage = Math.ceil(std / 24);
  return std < 48 ? `noch ${std} Std.` : `noch ${tage} Tage`;
}
export function socChallengesHtml() {
  if (!SOC.chLoaded) return '<p class="text-[11px] text-slate-500">Lädt …</p>';
  const groups = SOC.chScope === 'groups';
  const items = socChallengeItems().filter(x => Array.isArray(x.challenge.audience) === groups);
  const card = x => {
    const c = x.challenge, joined = x.status === 'accepted';
    const who = Array.isArray(c.audience) ? [String(c.created_by), ...c.audience.map(String)].filter(id => !socIsMe(id)) : [];
    const open = String(SOC.chOpen) === String(c.id), cid = jsAttrArg(String(c.id));
    const invited = CH.list.some(y => String(y.challenge.id) === String(c.id) && y.status === 'invited');
    return `<div class="chal-card${open ? ' open' : ''}">
      <button type="button" data-on-click="socChToggle(${cid})" aria-expanded="${open}" class="w-full text-left py-3.5">
        <span class="flex items-center gap-3">${homeRingHtml(joined && x.target ? (x.progress || 0) / x.target : null, 'var(--chal)', joined ? `${x.progress || 0}${x.target ? '/' + x.target : ''}` : '<span class="ico-cur" style="color:var(--chal)">🏅</span>', false, 'so')}
          <span class="flex-1 min-w-0"><b class="text-base leading-snug text-slate-100 block truncate">${escapeHtmlText(c.title)}</b>
            <span class="block text-xs text-slate-400 leading-snug"><span class="chal-time">${socChZeit(c, x)}</span>${joined ? '' : ` · <span>${invited ? 'Eingeladen' : 'Noch nicht dabei'}</span>`}</span>
            ${joined && (chIsStreak(c) || chIsCount(c)) ? `<span class="block text-xs text-slate-400">${chIsStreak(c) ? `${chProgressText(x, c)} · ${chStreakNow(x)}` : chProgressText(x, c)}</span>` : ''}</span>
          ${who.length ? `<span class="flex">${socRoboStack(who, 20)}</span>` : ''}
          <span class="text-slate-500 text-xs pt-1 flex-shrink-0">${open ? '▼' : '▶'}</span></span>
      </button>
      ${open ? socChDetailsHtml(x, invited) : ''}
    </div>`;
  };
  return `${socSeg([['community', 'Ganze Community'], ['groups', 'Kleingruppen']], SOC.chScope, 'socSetChScope')}
    <section class="space-y-2.5">
      <div class="leiste-abschnitt"><h4 class="gs-titel">Laufende Challenges</h4><button type="button" data-on-click="socOpenChallenges()" class="gs-schalter" title="Alle Challenges &amp; Bestenlisten">Alle ›</button></div>
      ${items.length ? `<div class="kasten-flaeche px-4">${items.map(card).join('')}</div>` : `<p class="text-sm text-slate-400">${groups ? 'Keine laufenden Challenges für ausgewählte Mitglieder.' : 'Keine laufenden Community-Challenges.'}</p>`}
      <button type="button" data-on-click="socCreateChallenge()" class="leiste-zweit">+ Challenge erstellen</button>
    </section>
    ${rlSocialHtml()}`;
}
// Aufgeklappte Challenge-Karte: alle Infos, kurze Bestenliste, passende Knöpfe (statt des Challenge-Fensters)
export function socChDetailsHtml(x, invited) {
  const c = x.challenge, st = chState(c, x), cid = jsAttrArg(String(c.id)), joined = x.status === 'accepted';
  const btn = (fn, label, main = false) => `<button type="button" data-on-click="${fn}" class="${main ? 'chal-btn ico-cur' : 'bg-slate-700 hover:bg-slate-600 text-slate-100'} font-bold px-3 py-1.5 rounded-lg text-xs transition">${label}</button>`;
  let actions = '';
  if (invited) actions = btn(`socChRespond(${cid}, true)`, 'Annehmen', true) + btn(`socChRespond(${cid}, false)`, 'Ablehnen');
  else if (!joined) actions = btn(`socChJoin(${cid})`, '✋ Teilnehmen', true);
  else if (st.key === 'ready') actions = btn(`chStart(${cid})`, '⏵ Jetzt starten', true);
  actions += btn(`chOpenLeaderboard(${cid})`, joined ? '🏆︎ Bestenliste &amp; Routen' : '🏆︎ Ganze Bestenliste') + meldenKnopfHtml('challenge', c.id, c.title, c.created_by || '', SOC.cid || '');
  const rows = SOC.chLb[String(c.id)];
  const ranked = (rows || []).filter(r => r.status === 'accepted' && (!r.hidden || socIsMe(r.user_id)));
  const lb = rows === undefined ? '<p class="text-[11px] text-slate-500">Bestenliste lädt …</p>'
    : !ranked.length ? '<p class="text-[11px] text-slate-500">Noch niemand dabei – sei die/der Erste!</p>'
    : `<div class="space-y-1">${socChTopRows(ranked).map(({ r, i }) => `<div class="flex items-center gap-2 text-[11px] rounded-lg px-2 py-1 ${socIsMe(r.user_id) ? 'bg-emerald-500/10' : ''}">
          <span class="w-4 text-slate-500 font-bold">${i + 1}</span>${socLbRoboHtml(r, 20)}
          <span class="flex-1 truncate ${socIsMe(r.user_id) ? 'text-emerald-400 font-bold' : 'text-slate-200'}">${escapeHtmlText(r.username || '?')}</span>
          <span class="text-slate-400 whitespace-nowrap">${escapeHtmlText(chRowMetric(r, c).split(' · ')[0])}</span></div>`).join('')}
        ${ranked.length > 5 ? `<p class="text-[10px] text-slate-500 px-2">${ranked.length} Teilnehmende</p>` : ''}</div>`;
  return `<div class="chal-sym pb-3 space-y-2.5">
      ${c.description ? `<p class="text-[12px] text-slate-300 whitespace-pre-line">${escapeHtmlText(c.description)}</p>` : ''}
      <p class="text-[11px] text-slate-400 ico-cur">${chTypeLabel(c)} · ${escapeHtmlText(chRuleText(c))}</p>
      <p class="text-[11px] text-slate-400">${escapeHtmlText(st.label)}${st.key === 'running' && st.deadline ? ' · ' + chCountdown(st.deadline) : ''}${Array.isArray(c.audience) ? ` · 👥 nur ausgewählte Mitglieder (${c.audience.length + 1})` : ''}</p>
      <h5 class="text-[10px] uppercase font-bold text-slate-500 tracking-wide pt-1">Bestenliste</h5>
      ${lb}
      <div class="flex flex-wrap gap-2 pt-1">${actions}</div>
    </div>`;
}
// Erste fünf; liegt der eigene Platz dahinter, kommt er als sechste Zeile dazu
export function socChTopRows(ranked) {
  const out = ranked.slice(0, 5).map((r, i) => ({ r, i }));
  const mine = ranked.findIndex(r => socIsMe(r.user_id));
  if (mine >= 5) out.push({ r: ranked[mine], i: mine });
  return out;
}
export async function socChToggle(cid) {
  SOC.chOpen = String(SOC.chOpen) === String(cid) ? null : cid;
  renderSocialDrawer();
  if (SOC.chOpen) await socChLoadLb(cid);
}
export async function socChLoadLb(cid) {
  const id = String(cid);
  try {
    await supabaseClient.rpc('refresh_challenge_progress', { p_challenge_id: cid });
    const { data, error } = await supabaseClient.rpc('get_challenge_leaderboard', { p_challenge_id: cid });
    SOC.chLb[id] = error ? [] : (data || []);
  } catch (e) { SOC.chLb[id] = []; }
  if (SOC.drawerOpen && SOC.tab === 'challenges' && String(SOC.chOpen) === id) renderSocialDrawer();
}
export async function socChJoin(cid) {
  await chJoinOfficial(cid);
  await socChLoadLb(cid);
  renderSocialDrawer();
}
export async function socChRespond(cid, accept) {
  await chRespond(cid, accept);
  if (accept) await socChLoadLb(cid); else SOC.chOpen = null;
  renderSocialDrawer();
}
// Roboter für eine Zeile der Bestenliste: Wer dort mit Decknamen steht, bekommt einen zum Decknamen passenden Roboter –
// der echte Roboter (oder ein Foto) würde die Person sonst verraten.
export function socLbRoboHtml(r, size = 32) {
  const uid = String(r.user_id || '');
  if (socIsMe(uid)) return socRoboHtml(uid, size);
  const m = socAnyMember(uid);
  if (m && m.username && r.username && m.username !== r.username) return socRoboHtml(uid, size, { robot: socRobotFor('deckname:' + r.username, null), photo: false });
  return socRoboHtml(uid, size);
}
export function socSetChScope(v) { SOC.chScope = v === 'groups' ? 'groups' : 'community'; renderSocialDrawer(); }
export function socOpenChallenges() { socCloseDrawer(); openChallengesModal(); }
export function socCreateChallenge(memberIds = null) {
  socCloseDrawer();
  socCloseModal();
  openModal('challenges-modal');
  chSwitchTab('create');
  CH.audiencePick.clear();
  if (Array.isArray(memberIds)) { CH.audienceMode = 'some'; memberIds.forEach(id => CH.audiencePick.add(String(id))); }
  else CH.audienceMode = 'all';
  if (chActiveGym().isCommunity) chRenderAudience();
}
export function socGroupChallenge(gid) {
  const g = socGroupById(gid);
  if (!g) return;
  socCreateChallenge(socGroupMemberIds(g).filter(id => !socIsMe(id)));
}

// =====================================================================
// Profilkarte einer Person
// =====================================================================
export function socShowModal(html) {
  const m = document.getElementById('social-modal');
  if (!m) return;
  m.innerHTML = html;
  openModal('social-modal');
}
export function socCloseModal() {
  const m = document.getElementById('social-modal');
  if (!m || m.classList.contains('hidden')) return;
  closeModal('social-modal');
  m.innerHTML = '';
}
export async function socOpenProfile(uid) {
  const m = socMember(uid);
  if (!m) return;
  SOC.profile = { uid: String(uid), acts: null };
  socShowModal(socProfileHtml(m, null));
  if (!socSeesActs(uid)) return;
  try {
    const acts = await socRpc('social_route_activity', { p_cid: SOC.cid, p_users: [uid], p_days: 7, p_route: null });
    const box = document.getElementById('social-modal');
    if (SOC.profile?.uid === String(uid)) SOC.profile.acts = Array.isArray(acts) ? acts : [];
    if (box && !box.classList.contains('hidden') && box.dataset.uid === String(uid)) box.innerHTML = socProfileHtml(m, Array.isArray(acts) ? acts : []);
  } catch (e) { /* Kacheln bleiben leer */ }
}
export function socProfileHtml(m, acts) {
  const uid = String(m.user_id), off = m.active === false;
  const groups = socMyGroups().filter(g => socGroupMemberIds(g).includes(uid));
  const box = document.getElementById('social-modal');
  if (box) box.dataset.uid = uid;
  const tops = acts ? acts.filter(a => a.status === 'topped' || a.status === 'flashed').length : null;
  const proj = acts ? acts.filter(a => a.status === 'project').length : null;
  const tile = (n, l, color) => `<div class="bg-slate-900 border border-slate-700 rounded-lg py-2"><p class="text-lg font-bold" style="color:${color}">${n == null ? '…' : n}</p><p class="text-[10px] text-slate-400">${l}</p></div>`;
  const tiles = [socSees(uid, 'tops') || socSees(uid, 'flash') ? tile(tops, 'Durchstiege · 7 Tage', 'var(--top)') : '',
    socSees(uid, 'projects') ? tile(proj, 'offene Projekte', 'var(--proj)') : ''].filter(Boolean);
  const ig = m.instagram && /^[A-Za-z0-9._]{1,30}$/.test(m.instagram) ? m.instagram : '';
  const since = m.here_since ? new Date(m.here_since).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' }) : '';
  return `<div class="bg-slate-800 border border-slate-700 rounded-2xl p-5 w-full max-w-sm max-h-full overflow-y-auto space-y-4 shadow-2xl">
      <div class="flex justify-end -mb-2">${socCloseX('socCloseModal()')}</div>
      <div class="flex flex-col items-center text-center gap-2">${socRoboHtml(uid, 84)}
        <p class="text-lg font-bold text-slate-100">${escapeHtmlText(m.username || '?')}</p>
        ${m.alias ? '<span class="text-[11px] text-sky-300 border border-sky-500/40 rounded-full px-2.5 py-0.5" title="Diese Person ist in der Community anonym">🎭 Deckname</span>' : ''}
        ${off ? '<span class="text-[11px] text-slate-500 border border-slate-600 rounded-full px-2.5 py-0.5">Social Tab ausgeschaltet</span>' : ''}
        ${since ? `<span class="text-[11px] text-emerald-300 border border-emerald-500/40 rounded-full px-2.5 py-0.5">Heute in der Halle · seit ${escapeHtmlText(since)}</span>` : ''}</div>
      ${m.bio ? `<p class="text-sm text-slate-300 text-center leading-snug">${escapeHtmlText(m.bio)}</p>` : ''}
      ${ig ? `<a class="flex items-center justify-center gap-2 rounded-lg border border-slate-600 bg-slate-900 hover:border-slate-500 py-2 text-sm" style="color:#e1306c" href="${escapeHtmlText('https://www.instagram.com/' + encodeURIComponent(ig) + '/')}" target="_blank" rel="noopener noreferrer" title="@${escapeHtmlText(ig)}">${socIgIcon(16)} Mein Instagram</a>` : ''}
      ${groups.length ? `<div class="flex flex-wrap justify-center gap-1.5">${groups.map(g => `<span class="soc-chip">👥 ${escapeHtmlText(g.name)}</span>`).join('')}</div>` : ''}
      ${socFriendButtonHtml(uid)}
      ${socHideButtonHtml(uid)}
      ${tiles.length ? `<div class="grid ${tiles.length === 2 ? 'grid-cols-2' : 'grid-cols-1'} gap-2 text-center">${tiles.join('')}</div>` : ''}
      ${socSeesActs(uid) ? `<button type="button" data-on-click="socViewPerson(${jsAttrArg(uid)})" class="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 rounded-lg text-sm flex items-center justify-center gap-2">🗺️ Aktivität in der Hallenkarte ansehen</button>`
        : `<div class="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2.5 text-[12px] text-slate-400">🔒 ${off ? 'Teilt gerade nichts.' : 'Teilt keine Aktivität mit dir.'}</div>`}
      ${meldenKnopfHtml('user', uid, m.username || '', '', SOC.cid || '', 'w-full rounded-lg border border-slate-700 hover:border-slate-500 py-2 text-[12px] text-slate-400 hover:text-slate-200 transition')}
    </div>`;
}

// =====================================================================
// Aktivität auf der Karte (wie die Session-Ansicht: übrige Routen grau, Roboter an den Routen)
// =====================================================================
export function socViewPerson(uid) {
  const m = socMember(uid);
  if (!m) return;
  socStartView([String(uid)], m.username || 'Aktivität');
}
// Projekt aus der Aktivität: dieselbe Ansicht mit eingeschaltetem Projekte-Filter, die Route ausgewählt und herangezoomt
export function socViewProject(uid, routeId) {
  const m = socMember(uid);
  if (m) socStartView([String(uid)], m.username || 'Aktivität', String(routeId));
}
export function socViewGroup(gid) {
  const g = socGroupById(gid);
  if (!g) return;
  const ids = socGroupMemberIds(g).filter(id => !socIsMe(id));
  if (!ids.length) { socToast('In dieser Kleingruppe ist außer dir noch niemand.'); return; }
  socStartView(ids, g.name);
}
export async function socStartView(users, title, routeId = null) {
  const gym = getMapGymName(), cid = SOC.cid;
  if (!gym || !cid) return;
  let acts = [];
  try { acts = await socRpc('social_route_activity', { p_cid: cid, p_users: users, p_days: 14, p_route: null }); }
  catch (e) { alert(`Aktivität konnte nicht geladen werden: ${e.message || e}`); return; }
  socCloseModal();
  socCloseDrawer();
  if (mapSessionView) endMapSessionView(true);
  if (mapHeatView) endMapHeatView(true);
  SOC.view = { cid, gym, users, title, filter: { top: true, flash: true, project: !!routeId, days: 7, stars: 0 }, acts: Array.isArray(acts) ? acts : [], sel: null };
  if (routeId && socViewGroups().some(g => String(g.route.id) === routeId)) SOC.view.sel = routeId;
  mapSelectedRoutes.clear();
  assignMapHighlightRouteId(null);
  assignMapEditMode(false);
  socViewShowLevel();
  closeMapPopovers();
  renderMapPins(gym);
  setTimeout(() => socFitView(SOC.view?.sel), 320);
  if (!socViewGroups().length) socToast('In diesem Zeitraum gibt es keine geteilte Aktivität.');
}
export function socEndView(skipRender) {
  if (!SOC.view) return;
  SOC.view = null;
  socRenderViewUi();
  if (!skipRender) { const g = getMapGymName(); if (g) renderMapPins(g); }
}
// Aktivitäten nach Filter, gruppiert je Route (nur Routen, die gerade an der Karte hängen)
export function socViewGroups() {
  const v = SOC.view;
  if (!v) return [];
  const f = v.filter, since = Date.now() - f.days * 86400000;
  const byRoute = new Map();
  v.acts.forEach(a => {
    if (a.status === 'attempted') return;
    if (a.status === 'project' ? !f.project : a.status === 'flashed' ? !f.flash : !f.top) return;
    if (a.status !== 'project' && !(Date.parse(a.at) >= since)) return;
    if (f.stars && !(Number(a.rating) >= f.stars)) return;
    const route = mapRoutes.find(r => String(r.id) === String(a.route_id) && r.gymName === v.gym);
    if (!route) return;
    const k = String(route.id);
    if (!byRoute.has(k)) byRoute.set(k, { route, acts: [] });
    byRoute.get(k).acts.push(a);
  });
  return [...byRoute.values()];
}
export function socViewShowLevel() {
  const v = SOC.view, groups = socViewGroups();
  if (!v || !groups.length) return;
  const cur = activeMapLevel(v.gym), sel = groups.find(g => String(g.route.id) === v.sel);   // ausgewählte Route: ihre Ebene zeigen
  if (sel ? routeLevel(sel.route) !== cur : !groups.some(g => routeLevel(g.route) === cur)) {
    mapActiveLevels[v.gym] = routeLevel((sel || groups[0]).route);
    saveStorage('boulder_map_levels', mapActiveLevels);
  }
}
export const SOC_ST_RANK = { flashed: 3, topped: 2, project: 1 };
export function socViewPinEl(route, detailed, acts) {
  const pin = document.createElement('div');
  pinOrt(pin, route.posX, route.posY);
  pin.style.background = holdColorBg(route.holdColor);
  pin.dataset.routeId = route.id;
  pin.style.transform = 'scale(calc(var(--pin-s, 1) * var(--pin-f, 1)))';
  if (detailed) {
    pin.className = 'absolute w-7 h-7 -ml-3.5 -mt-3.5 rounded-full flex items-center justify-center font-bold text-[10px]';
    if (routeIsClimb(route)) pin.className = pin.className.replace('rounded-full', 'rounded-lg');
    pin.style.color = holdColorIsLight(route.holdColor) ? '#1c1c1e' : '#ffffff';
    const g = route.grade ? gradKurz(route.grade) : '';
    pin.textContent = g;
    if (g.length > 3) pin.style.fontSize = '8px';
  } else {
    pin.className = 'absolute rounded-full';
    Object.assign(pin.style, { width: '5px', height: '5px', marginLeft: '-2.5px', marginTop: '-2.5px' });
  }
  if (!acts) {   // übrige Route: ausgegraut, nicht antippbar
    pin.style.filter = 'grayscale(1)';
    pin.style.opacity = '0.28';
    pin.style.pointerEvents = 'none';
    pin.style.boxShadow = 'none';
    return pin;
  }
  pin.classList.add('cursor-pointer', 'pointer-events-auto', 'pin-fest');   // bleibt immer groß: kein Übergang
  const sel = SOC.view?.sel === String(route.id);
  pin.style.boxShadow = sel ? '0 0 0 2px #fff, 0 0 0 5px rgb(var(--ac-500)), 0 3px 10px rgba(0,0,0,0.55)' : '0 0 0 2px rgba(255,255,255,.9), 0 3px 8px rgba(0,0,0,0.55)';
  pin.style.zIndex = sel ? '6' : '4';
  const people = [...new Set(acts.map(a => String(a.user_id)))];
  const best = acts.slice().sort((a, b) => (SOC_ST_RANK[b.status] || 0) - (SOC_ST_RANK[a.status] || 0))[0];
  pin.insertAdjacentHTML('beforeend', pinStatusMarkHtml(best.status)
    + `<span class="soc-pin-robo">${people.slice(0, 2).map(id => socRoboHtml(id, 17)).join('')}</span>`
    + (people.length > 2 ? `<span class="soc-pin-more">+${people.length - 2}</span>` : ''));
  pin.title = `${climbGradeWithScale(route)} (${holdColorLabel(route.holdColor)})`;
  pin.onclick = e => {
    e.stopPropagation();
    if (mapGestureMoved) { assignMapGestureMoved(false); return; }
    socViewSelect(String(route.id));
  };
  return pin;
}
// Aus renderMapPins (karte-bau.js), solange die Ansicht läuft
export function renderSocialViewPins(gymName, layer) {
  const groups = socViewGroups();
  const ids = new Set(groups.map(g => String(g.route.id)));
  updateMapLevelCounts(groups.map(g => g.route));
  const cur = activeMapLevel(gymName);
  const isDetailed = mapPinsDetailed();
  assignMapLastDetailed(isDetailed);
  applyPinSizeVar(isDetailed);
  mapRoutes.filter(r => r.gymName === gymName && !ids.has(String(r.id)) && !routeHiddenBySectorStatus(r, gymName) && routeLevel(r) === cur)
    .forEach(r => layer.appendChild(socViewPinEl(r, isDetailed, null)));
  const here = groups.filter(g => routeLevel(g.route) === cur);
  here.forEach(g => layer.appendChild(socViewPinEl(g.route, true, g.acts)));
  updateMapRouteList(here.map(g => g.route));
  updateMapSelectionUI();
  updateMapPinTapMode();
  socRenderViewUi();
}
export function socFitView(nur = null) {   // nur: auf diese eine Route zoomen statt auf alle
  const v = SOC.view;
  if (!v || currentTab !== 'map') return;
  const cur = activeMapLevel(v.gym);
  const pts = socViewGroups().filter(g => routeLevel(g.route) === cur && (!nur || String(g.route.id) === nur)).map(g => [Number(g.route.posX), Number(g.route.posY)]);
  const c = mapEl('map-container');
  const { w: Sw, h: Sh } = mapStageSize;
  if (!pts.length || !c || !c.offsetWidth || !Sw || !Sh) return;
  const o = pts.map(p => mapOrt(p[0], p[1])), xs = o.map(p => p[0]), ys = o.map(p => p[1]);
  const toL = (x, y) => [mapView.x + x / 100 * Sw * mapView.k + c.clientLeft, mapView.y + y / 100 * Sh * mapView.k + c.clientTop];
  const [x0, y0] = toL(Math.min(...xs), Math.min(...ys));
  const [x1, y1] = toL(Math.max(...xs), Math.max(...ys));
  const A = getVisibleArea();
  const topPad = 175, botPad = 150, leftPad = 44, rightPad = 44;   // Leisten oben, Knöpfe unten
  const availW = Math.max(120, A.w - leftPad - rightPad), availH = Math.max(120, A.h - topPad - botPad);
  const fit = Math.min(availW / Math.max(1, x1 - x0), availH / Math.max(1, y1 - y0));
  const s2 = Math.min(MAP_WIN_MAX, 3.5, Math.max(1, fit));
  const base = getWinBase();
  assignMapFocusedSectorId(null);
  animateWin(s2, leftPad + availW / 2 - base.x - s2 * (x0 + x1) / 2, topPad + availH / 2 - base.y - s2 * (y0 + y1) / 2);
}
export function socViewSelect(id) {
  if (!SOC.view) return;
  SOC.view.sel = id ? String(id) : null;
  const g = getMapGymName();
  if (g) renderMapPins(g); else socRenderViewUi();
}
export function socViewFilter(k) {
  const v = SOC.view;
  if (!v || !(k in v.filter)) return;
  if (k === 'days') v.filter.days = v.filter.days === 7 ? 14 : 7;
  else if (k === 'stars') v.filter.stars = ({ 0: 3, 3: 4, 4: 5, 5: 0 })[v.filter.stars] ?? 0;
  else v.filter[k] = !v.filter[k];
  v.sel = null;
  socViewShowLevel();
  const g = getMapGymName();
  if (g) renderMapPins(g);
}
export function socViewOpenRoute(id) {
  const r = mapRoutes.find(x => String(x.id) === String(id));
  if (r) openMapInteractionModal(r.id);
}
// Leiste oben (wer, Filter, ✕) und Details zur angetippten Route
export function socRenderViewUi(tab) {
  const bar = document.getElementById('map-social-bar'), det = document.getElementById('map-social-detail');
  if (!bar || !det) return;
  const v = SOC.view;
  const show = !!v && (tab || currentTab) === 'map' && !builderActive;
  bar.classList.toggle('hidden', !show); bar.classList.toggle('flex', show);
  if (v) {
    const edit = document.getElementById('map-fab-edit-btn');
    if (edit) edit.style.display = 'none';
    mapEl('map-container')?.classList.add('map-session-view');
  }
  if (!show) {
    bar.innerHTML = ''; det.classList.add('hidden'); det.innerHTML = '';
    if (!v && !mapSessionView && !mapHeatView) { const edit = document.getElementById('map-fab-edit-btn'); if (edit) edit.style.display = ''; mapEl('map-container')?.classList.remove('map-session-view'); }
    return;
  }
  const groups = socViewGroups(), f = v.filter;
  const n = groups.length;
  const chip = (k, label, on) => `<button type="button" data-on-click="socViewFilter(${jsAttrArg(k)})" class="soc-chip${on ? ' on' : ''}" aria-pressed="${on}">${label}</button>`;
  bar.innerHTML = `<div class="pointer-events-auto w-full rounded-2xl border border-emerald-500/50 bg-slate-800 shadow-xl p-1.5 space-y-1.5">
      <div class="flex items-center gap-2.5 pl-0.5">
        <span class="flex flex-shrink-0">${socRoboStack(v.users, 28)}</span>
        <span class="min-w-0 flex-1 flex flex-col leading-tight"><span class="text-xs font-bold text-slate-100 truncate">${escapeHtmlText(v.title)}</span>
          <span class="text-[10px] text-slate-400 truncate">${n} ${n === 1 ? 'Route' : 'Routen'} · letzte ${f.days} Tage</span></span>
        <button type="button" data-on-click="socEndView()" class="w-8 h-8 flex-shrink-0 rounded-full bg-slate-700 hover:bg-slate-600 text-slate-300 text-sm font-bold" title="Ansicht schließen" aria-label="Ansicht schließen">✕</button></div>
      <div class="flex flex-wrap gap-1.5">
        ${chip('top', '🏆 Tops', f.top)}${chip('flash', '⚡ Flash', f.flash)}${chip('project', '🎯 Projekte', f.project)}
        ${chip('stars', `${socStar(!!f.stars, 11)} ${f.stars ? `ab ${f.stars}` : 'Sterne'}`, !!f.stars)}${chip('days', `${f.days} Tage`, f.days === 14)}</div></div>`;
  const g = v.sel ? groups.find(x => String(x.route.id) === v.sel) : null;
  det.classList.toggle('hidden', !g);
  if (!g) { det.innerHTML = ''; return; }
  const r = g.route;
  det.innerHTML = `<div class="rounded-2xl border border-slate-600 bg-slate-800 p-2.5 shadow-2xl space-y-2">
      <div class="flex items-center gap-2.5">
        <span class="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold flex-shrink-0" style="background:${holdColorBg(r.holdColor)};color:${holdColorIsLight(r.holdColor) ? '#1c1c1e' : '#fff'}">${escapeHtmlText(gradKurz(r.grade || ''))}</span>
        <span class="flex-1 min-w-0"><span class="text-xs font-bold text-slate-100 block truncate">${escapeHtmlText(climbGradeWithScale(r))}</span><span class="text-[10px] text-slate-400 block truncate">${escapeHtmlText(r.sectorName || '')}</span></span>
        <button type="button" data-on-click="socViewOpenRoute(${jsAttrArg(String(r.id))})" class="text-[11px] text-emerald-400 font-semibold px-2">Routenkarte</button>
        <button type="button" data-on-click="socViewSelect(null)" class="w-8 h-8 flex-shrink-0 rounded-full bg-slate-700 hover:bg-slate-600 text-slate-300 text-sm font-bold" aria-label="Schließen">✕</button></div>
      <ul class="space-y-1 px-1">${g.acts.map(a => socActLineHtml(a, 20)).join('')}</ul></div>`;
}
export function socActLineHtml(a, size = 20) {
  const st = SOC_ST[a.status] || SOC_ST.topped, uid = String(a.user_id);
  return `<li class="flex items-center gap-2 text-[11px]">${socRoboHtml(uid, size)}<span class="font-semibold text-slate-200 truncate">${escapeHtmlText(socName(uid))}</span>
      <span class="flex-shrink-0" style="color:${st.color}">${st.ico} ${st.label}</span>${a.attempts ? `<span class="text-slate-500 flex-shrink-0">· ${socTriesText(a.attempts)}</span>` : ''}
      <span class="ml-auto flex items-center gap-1 flex-shrink-0">${socFeelChip(a.feel, true)} ${socStars(a.rating, 9)} <span class="text-slate-500">${escapeHtmlText(socAgo(a.at))}</span></span></li>`;
}

// =====================================================================
// Routenkarte: Kleingruppen-Bereich (wer hat sie schon – mit Versuchen, Sternen, Soft/Fair/Hard)
// =====================================================================
export let socRouteBoxOpen = false;   // bleibt offen, bis man es wieder zuklappt (gilt für die nächsten Routen mit)
export function socRouteBoxToggle() {
  socRouteBoxOpen = !socRouteBoxOpen;
  const box = document.getElementById('mri-social-box');
  box.classList.toggle('offen', socRouteBoxOpen);
  box.querySelector('button')?.setAttribute('aria-expanded', String(socRouteBoxOpen));
}
export async function socRenderRouteBox(route) {
  const box = document.getElementById('mri-social-box');
  if (!box) return;
  const req = ++SOC.routeReq;
  const cid = route ? socGymCid(route.gymName) : null;
  box.classList.add('hidden'); box.innerHTML = '';
  if (!cid || inRouteBuildMode()) return;
  await socLoad(cid);
  if (req !== SOC.routeReq || SOC.cid !== cid || !socActive() || !SOC.overview?.active) return;
  const mates = socGroupMates();
  if (!socMyGroups().length) return;
  let acts = [];
  if (mates.length) {
    try { acts = await socRpc('social_route_activity', { p_cid: cid, p_users: mates.slice(0, 60), p_days: 14, p_route: route.id }); }
    catch (e) { return; }
  }
  if (req !== SOC.routeReq) return;
  acts = (Array.isArray(acts) ? acts : []).sort((a, b) => (SOC_ST_RANK[b.status] || 0) - (SOC_ST_RANK[a.status] || 0));
  const rated = acts.filter(a => Number(a.rating) > 0).map(a => Number(a.rating));
  const avg = rated.length ? rated.reduce((s, x) => s + x, 0) / rated.length : 0;
  const row = a => {
    const st = SOC_ST[a.status] || SOC_ST.topped, uid = String(a.user_id);
    const day = a.at ? new Date(a.at).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' }) : '';
    return `<div class="flex items-center gap-2.5">${socRoboHtml(uid, 28)}
        <span class="flex-1 min-w-0"><span class="text-[13px] font-semibold text-slate-100 block truncate">${escapeHtmlText(socName(uid))}</span>
          <span class="text-[11px]" style="color:${st.color}">${st.ico} ${st.label}</span><span class="text-[11px] text-slate-500">${a.attempts ? ' · ' + socTriesText(a.attempts) : ''}${day ? ' · ' + escapeHtmlText(day) : ''}</span></span>
        <span class="flex flex-col items-end gap-1">${socStars(a.rating)}${socFeelChip(a.feel)}</span></div>`;
  };
  if (!acts.length) return;   // niemand (oder nicht geteilt): keine leere Zeile
  // Eine Zeile mit Köpfen (Ring = Status), Antippen zeigt Status, Versuche, Datum und Bewertung je Person
  const kopf = a => `<span class="mri-soc-ring" style="--c:${a.status === 'flashed' ? 'rgb(var(--gold))' : (SOC_ST[a.status] || SOC_ST.topped).color}">${socRoboHtml(String(a.user_id), 30)}</span>`;
  box.innerHTML = `<button type="button" data-on-click="socRouteBoxToggle()" class="mri-row w-full text-left" aria-expanded="${socRouteBoxOpen}"><span class="mri-zeile"><span class="mri-soc-strip">${acts.slice(0, 3).map(kopf).join('')}</span><b>Kleingruppen</b>${acts.length > 3 ? `<span class="text-xs text-slate-400">+${acts.length - 3}</span>` : ''}</span>
      <span class="flex items-center gap-2 text-xs text-slate-400">${avg ? `<span>Ø ${avg.toLocaleString(uiLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span>` : ''}<svg class="mri-soc-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span></button>
      <div class="mri-soc-list space-y-2.5 pb-5">${acts.map(row).join('')}</div>`;
  box.classList.toggle('offen', socRouteBoxOpen);
  box.classList.remove('hidden');
}
// Nach Änderungen am eigenen Beitrag: anonyme Bewertung neu holen
export async function socRefreshRouteData() {
  try { await loadSharedRouteRatings(); } catch (e) { /* bleibt beim alten Stand */ }
  const r = mapRoutes.find(x => String(x.id) === String(activeInteractionRouteId));
  const modal = document.getElementById('map-interaction-modal');
  if (r && modal && !modal.classList.contains('hidden')) renderMriRatingAvg(r);
}

// =====================================================================
// „Heute in der Halle“: laufende Session in einer Community-Halle (aus saveActiveSession)
// Gespeichert wird nur, wenn „Heute in der Halle“ geteilt ist; die RPC zeigt es höchstens 8 Stunden.
// =====================================================================
export function socUpdateHere(a, force = false) {
  if (!currentAuthUser || SOC.missing) return;
  const sh = SOC.settings?.share;
  const shares = !!sh && ((sh.c.on && sh.c.f.here) || (sh.g.on && sh.g.f.here) || socGroups().some(g => g.my_share?.here));
  const friends = socFriendMasterOn() && socFriendFlag('here');   // Freund*innen: jede Halle (auch privat/Partner), unabhängig vom Social Tab
  const s = a && !a.endedAt && a.gym ? scales[a.gym] : null;
  const gymId = s?.db_id && ((friends) || (s.isCommunity && !s.isPartner && shares && socActive())) ? s.db_id : null;
  const on = !!gymId;
  const key = on ? `${gymId}|${a.startedAt}` : 'off';
  if (!force && key === SOC.hereKey) return;
  if (!SOC.settingsLoaded) { socLoadSettings().then(() => { if (SOC.settingsLoaded) socUpdateHere(a, force); }); return; }   // erst den gespeicherten Stand kennen
  if (!force && !on && SOC.hereKey === null && !SOC.settings?.here_gym_id) { SOC.hereKey = key; return; }   // war nie gesetzt
  SOC.hereKey = key;
  socSaveSettings(on ? { here_gym_id: gymId, here_since: new Date(a.startedAt).toISOString() } : { here_gym_id: null, here_since: null }, true);
}
