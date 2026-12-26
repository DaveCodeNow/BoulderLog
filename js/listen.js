/* Boulderlytics – Routenlisten (eigene Listen von Routen einer Halle, optional für die Community sichtbar).
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './social.js'; // Ladereihenfolge: dieses Modul läuft direkt nach social.js
import { supabaseClient } from './supabase-start.js';
import { CH, GOAL_TYPES, currentAuthUser, goalNotStarted, holdColorBg, holdColorIsLight, holdColorLabel, mapFilters,
  mapRoutes, routeDisplayName, scales } from './kern.js';
import { imHintergrund } from './sync.js';
import { renderMapChallengeFilter, switchView, toggleMapFilterDrawer, updateFilterResetFabUI } from './navigation.js';
import { getMapGymName, mapPrefs, saveMapPrefs } from './karte-ansicht.js';
import { parseLevelNumber, renderMapPins } from './karte-bau.js';
import { MAP_ROUTE_SORT_SHORT, escapeHtmlText, inRouteBuildMode, jsAttrArg, mapRouteTap } from './routen.js';
import { closeModal, openModal } from './anmeldung.js';
import { expAction } from './startseite.js';
import { chActiveGym, chCleanGrade, chNormId, chPickRoutes, chSetType, chSwitchTab, routeMapPickStart,
  routePickSortMenuHtml, routePickerHtml } from './challenges.js';
import { goalLists, goalListsInvalidate, goalListsLoad, goalTitle, goalTodoEdit, goalTodoStats,
  goalsActiveSorted } from './ziele.js';
import { SOC, renderSocialDrawer, socActive, socCloseDrawer, socGroupMemberIds, socGymCid, socIsMe, socLoad,
  socMembers, socMyGroups, socRoboHtml, socRoboStack } from './social.js';
import { meldenKnopfHtml } from './melden.js';
// ---------- Ende Importe ----------

// =====================================================================
// ROUTENLISTEN (intern/supabase/community/supabase_route_lists.sql, Entscheidungen: intern/claude-notes/routenlisten.md)
// - Listen gibt es in jeder Halle (Name, Routen, Notiz je Route). Standard: nur für dich.
// - Community-Halle: je Liste eine Zielgruppe (audience: nur ich / ganze Community / bestimmte Kleingruppen / bestimmte
//   Personen, SQL 17y). Andere Listen kommen nur über die RPC route_lists_shared – nur wenn beide den Social Tab an haben
//   und man zur Zielgruppe gehört.
// - Abgeschraubte Routen bleiben ausgegraut in der Liste, gelöschte fallen heraus (Datenbank, on delete cascade).
// - Eine Liste je Halle lässt sich auf der Karte markieren (Lime-Abzeichen unten links, user_metadata.map_prefs.listMarks).
// - Routenauswahl wie bei Challenges: gruppierte Liste + „Auf der Karte auswählen“ (routePickerHtml, routeMapPickStart).
// =====================================================================

export const RL_COLOR = '#b4f03c';   // Neon-Lime (CSS --list); noch von keinem anderen Abzeichen belegt
export const RL = {
  uid: null, gymId: null, gymName: '', mine: [], shared: [], loaded: false, loading: null, missing: false, error: '',
  view: 'list', activeId: null,          // Ansicht im Fenster: 'list' | 'detail' | 'edit'
  edit: null,                            // { id|null, name, picked: Map }
  pickSort: 'zone', pickDesc: false
};

// ---------- Daten ----------
export function rlGym() {
  const g = chActiveGym();
  return { ...g, name: g.name || getMapGymName() };
}
// Route aus der Datenbankzeile (für abgeschraubte Routen, die nicht mehr auf der Karte sind)
export function rlRouteFromRow(r) {
  if (!r) return null;
  return { id: r.id ?? r.route_id, grade: r.grade, holdColor: r.hold_color, name: r.name, sectorName: r.sector_name, archived: !!r.archived_at };
}
export function rlNormItems(items) {
  return (items || []).map(i => ({
    routeId: String(i.route_id), note: i.note || '', position: i.position || 0,
    route: rlRouteFromRow(i.gym_map_routes ? { ...i.gym_map_routes, route_id: i.route_id } : i)
  })).sort((a, b) => a.position - b.position);
}
export async function rlLoad(force = false) {
  const gym = rlGym();
  if (!currentAuthUser || gym.id == null) { RL.gymId = null; RL.mine = []; RL.shared = []; RL.loaded = true; return; }
  if (!force && RL.loaded && RL.uid === currentAuthUser.id && String(RL.gymId) === String(gym.id)) return;
  if (RL.loading && !force) return RL.loading;
  RL.loading = (async () => {
    // goal_id (To-do-Liste eines Ziels, SQL 17ze); fehlt die Spalte noch, ohne sie laden
    const ownQ = cols => supabaseClient.from('route_lists')
      .select(`id, name, audience, audience_ids, updated_at, ${cols}route_list_items(route_id, note, position, gym_map_routes(id, grade, hold_color, name, sector_name, archived_at))`)
      .eq('user_id', currentAuthUser.id).eq('gym_id', gym.id).order('updated_at', { ascending: false });
    let [own, sh] = await Promise.all([ownQ('goal_id, '),
      gym.isCommunity ? supabaseClient.rpc('route_lists_shared', { p_gym: gym.id }) : { data: [] }]);
    if (own.error && /goal_id/i.test(own.error.message || '')) own = await ownQ('');
    RL.uid = currentAuthUser.id; RL.gymId = gym.id; RL.gymName = gym.name;
    RL.missing = !!own.error && /relation|does not exist|schema cache/i.test(own.error.message || '');
    RL.error = own.error && !RL.missing ? own.error.message : '';
    RL.mine = (own.data || []).map(l => ({ id: String(l.id), own: true, userId: currentAuthUser.id, name: l.name,
      audience: l.audience || 'me', audienceIds: (l.audience_ids || []).map(String), goalId: l.goal_id ? String(l.goal_id) : null,
      updatedAt: l.updated_at, items: rlNormItems(l.route_list_items) }));
    RL.shared = (Array.isArray(sh.data) ? sh.data : []).map(l => ({ id: String(l.id), own: false, userId: String(l.user_id),
      username: l.username || 'Jemand', name: l.name, audience: 'shared', audienceIds: [], updatedAt: l.updated_at, items: rlNormItems(l.items) }));
    RL.loaded = true;
  })();
  try { await RL.loading; } finally { RL.loading = null; }
  // Kartenfilter: Auswahl gelöschter Listen verwerfen, Liste im Filter neu zeichnen
  const valid = new Set(rlAll().map(l => 'list:' + l.id));
  if ((mapFilters.challenges || []).some(id => id.startsWith('list:') && !valid.has(id))) {
    mapFilters.challenges = mapFilters.challenges.filter(id => !id.startsWith('list:') || valid.has(id));
    updateFilterResetFabUI();
  }
  renderMapChallengeFilter();
  rlRefreshMarks();
}
// Einträge für den Kartenfilter „Meine Listen“ (Wert 'list:<id>' in mapFilters.challenges)
export function rlFilterItems(gymName) {
  const gymId = scales[gymName]?.db_id;
  if (!currentAuthUser || gymId == null || String(gymId) !== String(RL.gymId) || RL.uid !== currentAuthUser.id) return [];
  return rlAll().map(l => ({ id: 'list:' + l.id, title: l.name, type: 'list', own: l.own, username: l.username,
    routeIds: new Set(l.items.map(it => it.routeId)) }));
}
export const rlAll = () => [...RL.mine, ...RL.shared];
export const rlFind = id => rlAll().find(l => l.id === String(id)) || null;
// Route der Liste: hängend aus der Karte (aktuelle Daten), sonst aus der Datenbankzeile
export function rlItemRoute(it) {
  const live = mapRoutes.find(r => String(r.id) === it.routeId);
  return live ? { ...live, archived: false } : (it.route || { id: it.routeId, archived: true });
}
export const rlHanging = l => l.items.filter(it => !rlItemRoute(it).archived).length;

// ---------- Markierung auf der Karte ----------
export const rlMarkedId = gymId => (gymId != null ? mapPrefs.listMarks?.[String(gymId)] : null) || null;
export function rlMarkedList(gymName) {
  const gymId = scales[gymName]?.db_id;
  if (gymId == null || String(gymId) !== String(RL.gymId)) return null;
  return rlFind(rlMarkedId(gymId));
}
export function pinListMarkHtml(extraClass = '') {
  return `<span class="pin-list-mark${extraClass ? ' ' + extraClass : ''}" aria-hidden="true"><i></i><i></i><i></i></span>`;
}
export function rlPinMarkEl(route) {
  const l = rlMarkedList(route.gymName);
  if (!l || !l.items.some(it => it.routeId === String(route.id))) return null;
  const t = document.createElement('template');
  t.innerHTML = pinListMarkHtml();   // feste Bausteine, keine Nutzerdaten
  return t.content.firstElementChild;
}
export async function rlToggleMark(id) {
  const gymId = RL.gymId;
  if (gymId == null) return;
  const marks = { ...(mapPrefs.listMarks || {}) };
  if (marks[String(gymId)] === String(id)) delete marks[String(gymId)]; else marks[String(gymId)] = String(id);
  await saveMapPrefs({ ...mapPrefs, listMarks: marks });
  rlRender();
}
export function rlRefreshMarks() {
  const gym = getMapGymName();
  if (gym) try { renderMapPins(gym); } catch (e) { /* Karte evtl. nicht sichtbar */ }
}

// ---------- Kasten in der Routenkarte: in welchen Listen steckt die Route? ----------
export function rlRenderRouteBox(route) {
  const box = document.getElementById('mri-list-box');
  if (!box) return;
  const marked = route ? rlMarkedList(route.gymName) : null;
  const lists = !route || inRouteBuildMode() || String(scales[route.gymName]?.db_id) !== String(RL.gymId) ? []
    : rlAll().filter(l => (l.own || l === marked) && l.items.some(it => it.routeId === String(route.id)));
  box.classList.toggle('hidden', !lists.length);
  if (!lists.length) { box.innerHTML = ''; return; }
  box.innerHTML = lists.map(l => {
    const it = l.items.find(x => x.routeId === String(route.id));
    return `<button type="button" data-on-click="rlOpenFromRoute(${jsAttrArg(l.id)})" class="mri-z w-full text-left py-4 space-y-0.5">
        <span class="flex items-center gap-1.5 text-xs font-bold text-slate-100"><span class="rl-ico ico-cur">☑</span><span class="truncate">${escapeHtmlText(l.name)}</span>
          ${l.own ? '' : `<span class="text-[10px] font-normal text-slate-400 truncate">von ${escapeHtmlText(l.username)}</span>`}</span>
        ${it?.note ? `<span class="block text-[11px] text-slate-300 whitespace-pre-line">${escapeHtmlText(it.note)}</span>` : ''}
      </button>`;
  }).join('');
}
export function rlOpenFromRoute(id) {
  closeModal('map-interaction-modal');
  openRouteListsModal(id);
}

// ---------- Fenster ----------
export async function openRouteListsModal(id = null) {
  RL.view = id ? 'detail' : 'list'; RL.activeId = id ? String(id) : null; RL.edit = null;
  openModal('route-lists-modal');
  rlRender();
  await rlLoad();
  if (id && !rlFind(id)) { RL.view = 'list'; RL.activeId = null; }
  rlRender();
}
export function rlClose() {
  closeModal('route-lists-modal');
  RL.edit = null;
}
export function rlBack() {
  if (RL.view === 'edit' && RL.edit?.id) { RL.view = 'detail'; RL.activeId = RL.edit.id; }
  else { RL.view = 'list'; RL.activeId = null; }
  RL.edit = null;
  rlRender();
}
export function rlRender() {
  const body = document.getElementById('rl-body');
  if (!body) return;
  const l = RL.activeId ? rlFind(RL.activeId) : null;
  const title = document.getElementById('rl-modal-title');
  const back = document.getElementById('rl-back-btn');
  if (RL.view === 'edit') {
    title.textContent = RL.edit?.id ? 'Liste bearbeiten' : 'Neue Liste';
    back.classList.remove('hidden');
    body.innerHTML = rlEditHtml();
    rlRenderPicker();
    return;
  }
  if (RL.view === 'detail' && l) {
    title.textContent = l.name;
    back.classList.remove('hidden');
    body.innerHTML = rlDetailHtml(l);
    return;
  }
  if (RL.view === 'goals') {
    title.textContent = 'Liste zu einem Ziel';
    back.classList.remove('hidden');
    body.innerHTML = rlGoalsHtml();
    return;
  }
  title.textContent = 'Routenlisten';
  back.classList.add('hidden');
  body.innerHTML = rlOverviewHtml();
}

// Übersicht: eigene Listen, darunter (Community-Halle) die freigegebenen Listen anderer
export function rlCardHtml(l) {
  const marked = String(rlMarkedId(RL.gymId)) === l.id;
  const n = l.items.length, hang = rlHanging(l), gone = n - hang;
  return `<button type="button" data-on-click="rlOpen(${jsAttrArg(l.id)})" class="zeile">
      ${l.own ? '<span class="rl-tile w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0"><span class="rl-ico ico-cur">☑</span></span>' : socRoboHtml(l.userId, 36)}
      <span class="flex-1 min-w-0">
        <span class="block text-[13px] font-bold text-slate-100 truncate">${escapeHtmlText(l.name)}</span>
        <span class="block text-[10px] text-slate-400 truncate">${l.own ? '' : `von ${escapeHtmlText(l.username)} · `}${hang} ${hang === 1 ? 'Route' : 'Routen'}${gone ? ` · ${gone} abgeschraubt` : ''}</span>
      </span>
      <span class="flex items-center gap-1 flex-shrink-0">
        ${marked ? '<span class="rl-chip text-[10px] font-semibold rounded px-1.5 py-0.5">auf der Karte</span>' : ''}
        ${l.own && l.audience !== 'me' ? `<span class="text-[10px] bg-slate-700/60 text-slate-300 border border-slate-600 rounded px-1.5 py-0.5">👥 ${escapeHtmlText(rlAudienceShort(l))}</span>` : ''}
        <span class="text-slate-500">▶</span>
      </span>
    </button>`;
}
export function rlOverviewHtml() {
  if (!currentAuthUser) return '<p class="text-center text-slate-400 py-8">Melde dich an, um Routenlisten zu nutzen.</p>';
  const gym = rlGym();
  if (gym.id == null) return '<p class="text-center text-slate-500 py-8">Wähle in der Hallenkarte ein gespeichertes Hallenprofil – Listen gehören immer zu einer Halle.</p>';
  if (!RL.loaded) return '<p class="text-center text-slate-500 py-8">Lädt …</p>';
  if (RL.missing) return '<p class="text-red-300 bg-red-950/30 border border-red-900/50 rounded-lg p-3">Routenlisten sind noch nicht eingerichtet – dafür fehlt das Datenbank-Update supabase_route_lists.sql.</p>';
  const err = RL.error ? `<p class="text-red-300 bg-red-950/30 border border-red-900/50 rounded-lg p-2">${escapeHtmlText(RL.error)}</p>` : '';
  const head = `<p class="text-[11px] text-slate-500">Hallenprofil: <b class="text-slate-300">${escapeHtmlText(gym.name)}</b>${gym.isCommunity ? ' 👥' : ''}</p>`;
  const create = `<button type="button" data-on-click="rlNew()" class="w-full flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-600 hover:border-slate-400 text-slate-200 py-2.5 text-sm font-semibold transition">＋ Liste erstellen</button>
    <button type="button" data-on-click="rlGoalsView()" class="ico-cur w-full flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-600 hover:border-slate-400 text-slate-200 py-2.5 text-sm font-semibold transition">🎯 Liste zu einem Ziel</button>`;
  const mine = RL.mine.length ? RL.mine.map(rlCardHtml).join('')
    : '<p class="text-[11px] text-slate-500">Noch keine eigenen Listen – z. B. „Wanna do“ oder „eher soft“.</p>';
  const shared = gym.isCommunity ? `<div class="space-y-2"><h4 class="text-[11px] uppercase font-bold text-slate-400 tracking-wide">👥 Aus deiner Community</h4>
      ${RL.shared.length ? `<div class="zeilen">${RL.shared.map(rlCardHtml).join('')}</div>` : '<p class="text-[11px] text-slate-500">Noch keine Listen anderer Mitglieder, die für dich sichtbar sind.</p>'}</div>`
    : '<p class="text-[11px] text-slate-500">Listen in dieser Halle sind nur für dich. Teilen kannst du Listen in Community-Hallen.</p>';
  return err + create + head + `<div class="space-y-2"><h4 class="text-[11px] uppercase font-bold text-slate-400 tracking-wide">Meine Listen</h4><div class="zeilen">${mine}</div></div>` + shared;
}

// ---------- To-do-Liste zu einem Ziel: erst das Ziel wählen, dann die Routen auf der Karte (24.12.2026) ----------
// Aufgerufen aus der Übersicht, dem Kartenfilter „Meine Ziele“ und von Robo; auch bei nur einem Ziel wird gefragt.
export async function openGoalListPicker() {
  RL.view = 'goals'; RL.activeId = null; RL.edit = null;
  openModal('route-lists-modal');
  rlRender();
  await Promise.allSettled([rlLoad(), currentAuthUser ? goalListsLoad() : null]);
  if (RL.view === 'goals') rlRender();
}
export async function rlNeuAusFilter() { toggleMapFilterDrawer(); await openRouteListsModal(); if (currentAuthUser && rlGym().id != null && RL.loaded && !RL.missing) rlNew(); }
export function openGoalListPickerFromFilter() { toggleMapFilterDrawer(); openGoalListPicker(); }
export function rlGoalsView() { RL.view = 'goals'; rlRender(); goalListsLoad().then(() => { if (RL.view === 'goals') rlRender(); }); }
export function rlGoalPick(id) { rlClose(); goalTodoEdit(id); }
export function rlGoalNew() { rlClose(); expAction('goal'); }
// Warum es zu einem Ziel keine Liste geben kann ('' = geht)
export function rlGoalBlocked(g) {
  if (g.type === 'regular') return 'Zählt Sessions, keine Routen';
  if (!g.gym || !scales[g.gym]) return 'Hallenprofil fehlt';
  return goalNotStarted(g) ? 'Startet erst später' : '';
}
export function rlGoalsHtml() {
  if (!currentAuthUser) return '<p class="text-center text-slate-400 py-8">Melde dich an, um Routenlisten zu nutzen.</p>';
  if (goalLists.missing) return '<p class="text-red-300 bg-red-950/30 border border-red-900/50 rounded-lg p-3">Listen zu Zielen sind gerade nicht verfügbar.</p>';
  const here = getMapGymName(), all = goalsActiveSorted(), geht = all.filter(g => !rlGoalBlocked(g));
  const list = [...geht.filter(g => g.gym === here), ...geht.filter(g => g.gym !== here), ...all.filter(rlGoalBlocked)];
  const neu = `<button type="button" data-on-click="rlGoalNew()" class="w-full ${geht.length ? 'border border-slate-600 hover:border-slate-500 text-slate-200' : 'bg-emerald-600 hover:bg-emerald-500 text-white'} font-semibold py-2.5 rounded-xl text-sm transition">${all.length ? 'Neues Ziel setzen' : 'Ziel setzen'}</button>`;
  const text = geht.length ? 'Für welches Ziel? Danach wählst du die passenden Routen auf der Karte aus.'
    : all.length ? 'Zu deinen aktuellen Zielen passt keine Liste. Setz dir ein Ziel mit Routen, zum Beispiel den nächsten Grad.'
    : 'Du hast noch kein Ziel. Setz dir zuerst eins, dann kannst du eine Liste dazu anlegen.';
  return `<p class="text-sm text-slate-300">${text}</p>${list.length ? `<div class="space-y-2">${list.map(rlGoalRowHtml).join('')}</div>` : ''}${neu}`;
}
export function rlGoalRowHtml(g) {
  const no = rlGoalBlocked(g), L = goalLists.byGoal.get(String(g.id)), st = L && !no ? goalTodoStats(g, L) : null;
  return `<button type="button" ${no ? 'disabled' : ''} data-on-click="rlGoalPick(${jsAttrArg(String(g.id))})" class="zeile ${no ? 'opacity-50' : ''}">
      <span class="flex-1 min-w-0">
        <span class="block text-[13px] font-bold text-slate-100 break-words">${GOAL_TYPES[g.type]?.icon || '🎯'} ${escapeHtmlText(goalTitle(g))}</span>
        ${g.gym ? `<span class="block text-[11px] text-slate-400 truncate">${escapeHtmlText(g.gym)}</span>` : ''}
      </span>
      <span class="flex-shrink-0 text-[11px] ${st ? 'text-slate-300' : 'text-slate-500'}">${no || (st ? `${st.done} von ${st.total} erledigt` : 'Noch keine Liste')}</span>
    </button>`;
}
export function rlOpen(id) { RL.view = 'detail'; RL.activeId = String(id); rlRender(); rlEnsureSocial(); }

// ---------- Zielgruppe einer Liste (SQL 17y) ----------
export const RL_AUDIENCE = [['me', 'Nur ich'], ['community', 'Community'], ['groups', 'Kleingruppen'], ['people', 'Personen']];
export function rlAudienceShort(l) {
  const n = (l.audienceIds || []).length;
  if (l.audience === 'community') return 'Community';
  if (l.audience === 'groups') return n === 1 ? '1 Kleingruppe' : `${n} Kleingruppen`;
  if (l.audience === 'people') return n === 1 ? '1 Person' : `${n} Personen`;
  return '';
}
// Kleingruppen und Mitglieder kommen aus dem Social Tab (social_overview) – für die Auswahl einmal nachladen
export const rlCid = () => socGymCid(rlGym().name);
export function rlEnsureSocial() {
  const cid = rlCid();
  if (!cid || !currentAuthUser || (SOC.cid === cid && SOC.overview)) return;
  socLoad(cid).then(() => { if (RL.view === 'detail') rlRender(); });
}
export function rlAudienceHtml(l) {
  const cid = rlCid(), ready = SOC.cid === cid && !!SOC.overview?.active;
  const seg = `<div class="soc-seg">${RL_AUDIENCE.map(([v, t]) => `<button type="button" class="${l.audience === v ? 'on' : ''}" data-on-click="rlSetAudience(${jsAttrArg(l.id)}, ${jsAttrArg(v)})">${t}</button>`).join('')}</div>`;
  const ids = new Set(l.audienceIds || []);
  const check = (aid, inner) => `<label class="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-700/50 cursor-pointer">
      <input type="checkbox" class="accent-emerald-500" ${ids.has(String(aid)) ? 'checked' : ''} data-on-change="rlToggleAudienceId(${jsAttrArg(l.id)}, ${jsAttrArg(String(aid))})">${inner}</label>`;
  let pick = '';
  if (l.audience === 'groups' || l.audience === 'people') {
    if (!ready) pick = `<p class="text-[11px] text-slate-500">${SOC.overview && !SOC.overview.active ? 'Dein Social Tab ist aus – Kleingruppen und Mitglieder sind nicht verfügbar.' : 'Lädt …'}</p>`;
    else if (l.audience === 'groups') {
      const gs = socMyGroups();
      pick = gs.length ? gs.map(g => check(g.id, `<span class="flex-1 min-w-0 text-xs text-slate-200 truncate">${escapeHtmlText(g.name)}</span><span class="flex">${socRoboStack(socGroupMemberIds(g).filter(id => !socIsMe(id)), 18)}</span>`)).join('')
        : '<p class="text-[11px] text-slate-500">Du bist noch in keiner Kleingruppe – gründen kannst du sie im Social Tab.</p>';
    } else {
      const ms = socMembers().filter(m => !socIsMe(m.user_id)).slice().sort((a, b) => String(a.username || '').localeCompare(String(b.username || ''), 'de'));
      pick = ms.length ? ms.map(m => check(m.user_id, `${socRoboHtml(String(m.user_id), 22)}<span class="flex-1 min-w-0 text-xs text-slate-200 truncate">${escapeHtmlText(m.username || '?')}</span>`)).join('')
        : '<p class="text-[11px] text-slate-500">Noch keine weiteren Mitglieder.</p>';
    }
    pick = `<div class="max-h-48 overflow-y-auto space-y-0.5 -mx-1">${pick}</div>`;
  }
  const empty = (l.audience === 'groups' || l.audience === 'people') && !ids.size && ready
    ? `<p class="text-[11px] text-amber-300/90">Noch niemand ausgewählt – bis dahin sieht die Liste niemand.</p>` : '';
  const off = l.audience !== 'me' && SOC.settings && !socActive()
    ? `<p class="text-[11px] text-amber-300/90">Dein Social Tab ist aus – solange sieht niemand deine Listen.</p>` : '';
  const hint = { me: 'Nur du siehst diese Liste.', community: 'Alle Mitglieder mit eingeschaltetem Social Tab.', groups: 'Mitglieder der ausgewählten Kleingruppen.', people: 'Nur die ausgewählten Mitglieder.' }[l.audience] || '';
  return `<div class="border-b konto-linie space-y-2 pb-4">
      <span class="block text-xs font-semibold text-slate-200">Sichtbar für</span>${seg}
      <p class="text-[10px] text-slate-500">${hint}</p>${pick}${empty}${off}</div>`;
}
export async function rlSaveAudience(l, audience, ids) {
  const prev = { audience: l.audience, audienceIds: l.audienceIds };
  l.audience = audience; l.audienceIds = ids;
  rlRender();
  const { data, error } = await supabaseClient.from('route_lists').update({ audience, audience_ids: ids }).eq('id', l.id).select('audience, audience_ids').single();
  if (error) {
    Object.assign(l, prev);
    alert(/audience/i.test(error.message || '') ? 'Dafür fehlt noch ein Datenbank-Update (supabase_privacy_cleanup.sql).' : 'Fehler beim Speichern: ' + error.message);
  } else {   // Datenbank bereinigt die Auswahl (nur eigene Kleingruppen / Mitglieder dieser Community)
    l.audience = data.audience; l.audienceIds = (data.audience_ids || []).map(String);
  }
  rlRender();
  rlRerenderSocial();
}
export function rlSetAudience(id, mode) {
  const l = rlFind(id);
  if (!l || !l.own || !RL_AUDIENCE.some(([v]) => v === mode) || l.audience === mode) return;
  rlEnsureSocial();
  rlSaveAudience(l, mode, []);
}
export function rlToggleAudienceId(id, aid) {
  const l = rlFind(id);
  if (!l || !l.own || !['groups', 'people'].includes(l.audience)) return;
  const ids = new Set(l.audienceIds || []);
  if (ids.has(String(aid))) ids.delete(String(aid)); else ids.add(String(aid));
  rlSaveAudience(l, l.audience, [...ids]);
}
export function rlDetailHtml(l) {
  const gym = rlGym(), marked = String(rlMarkedId(RL.gymId)) === l.id;
  const btn = (call, label, cls = 'bg-slate-700 hover:bg-slate-600 text-slate-100') =>
    `<button type="button" data-on-click="${call}" class="${cls} font-bold px-3 py-1.5 rounded-lg text-xs transition">${label}</button>`;
  const actions = [
    btn(`rlToggleMark(${jsAttrArg(l.id)})`, marked ? '☑ Markierung ausblenden' : '☑ Auf der Karte markieren', marked ? 'rl-btn-on ico-cur' : 'rl-btn ico-cur'),
    l.own ? btn(`rlEdit(${jsAttrArg(l.id)})`, '✎ Bearbeiten') : btn(`rlCopy(${jsAttrArg(l.id)})`, '＋ Als eigene Liste übernehmen'),
    rlHanging(l) ? btn(`rlToChallenge(${jsAttrArg(l.id)})`, '🏅 Als Challenge') : '',
    l.own ? btn(`rlDelete(${jsAttrArg(l.id)})`, '🗑 Löschen', 'ml-auto bg-slate-800 hover:bg-red-900/60 border border-slate-700 hover:border-red-700 text-slate-400 hover:text-red-300') : ''
  ].join('');
  const share = l.own && gym.isCommunity ? rlAudienceHtml(l) : '';
  const items = l.items.map(it => ({ it, r: rlItemRoute(it) }))
    .sort((a, b) => (a.r.archived - b.r.archived) || parseLevelNumber(a.r.grade) - parseLevelNumber(b.r.grade));
  const rows = items.map(({ it, r }) => {
    const isLight = holdColorIsLight(r.holdColor), rid = jsAttrArg(it.routeId);
    const meta = [r.sectorName, holdColorLabel(r.holdColor)].filter(Boolean).join(' · ');
    const main = `<span class="w-7 h-7 flex-shrink-0 rounded-full border-2 flex items-center justify-center font-bold text-[10px]" style="background:${holdColorBg(r.holdColor, '#71717a')};border-color:${isLight ? '#1c1c1e' : '#ffffff'};color:${isLight ? '#1c1c1e' : '#ffffff'}">${escapeHtmlText(chCleanGrade(r.grade))}</span>
        <span class="flex-1 min-w-0">
          <span class="block text-xs font-semibold text-slate-200 truncate">${escapeHtmlText(r.archived ? (r.name || holdColorLabel(r.holdColor) || 'Route') : routeDisplayName(r))}</span>
          ${meta || r.archived ? `<span class="block text-[10px] text-slate-500 truncate">${r.archived ? 'abgeschraubt' + (meta ? ' · ' : '') : ''}${escapeHtmlText(meta)}</span>` : ''}
          ${it.note ? `<span class="block text-[11px] text-slate-300 whitespace-pre-line mt-0.5">${escapeHtmlText(it.note)}</span>` : ''}
        </span>`;
    const tap = r.archived ? `<div class="flex-1 min-w-0 flex items-center gap-3">${main}</div>`
      : `<button type="button" data-on-click="rlShowRoute(${rid})" class="flex-1 min-w-0 flex items-center gap-3 text-left">${main}</button>`;
    const note = l.own ? `<button type="button" data-on-click="rlEditNote(${jsAttrArg(l.id)}, ${rid})" title="Notiz" class="flex-shrink-0 text-slate-400 hover:text-slate-100 px-1.5 py-1 rounded">${it.note ? '✎' : '📝'}</button>` : '';
    return `<div class="flex items-center gap-2 py-2 border-b konto-linie${r.archived ? ' opacity-50' : ''}">${tap}${note}</div>`;
  }).join('');
  const who = l.own ? '' : `<div class="flex items-center gap-2">${socRoboHtml(l.userId, 24)}<span class="text-[11px] text-slate-400">Liste von <b class="text-slate-200">${escapeHtmlText(l.username)}</b></span><span class="ml-auto">${meldenKnopfHtml('route_list', l.id, l.name, l.userId)}</span></div>`;
  return `${who}<div class="flex flex-wrap gap-2">${actions}</div>${share}
    <div class="space-y-1.5">${rows || '<p class="text-[11px] text-slate-500 text-center py-4">Noch keine Routen in dieser Liste.</p>'}</div>`;
}
// Liste → spezifische Challenge: Formular „Neue Challenge“ mit Titel und den hängenden Routen der Liste vorausgefüllt
export function rlToChallenge(id) {
  const l = rlFind(id);
  if (!l) return;
  const ids = l.items.filter(it => !rlItemRoute(it).archived).map(it => it.routeId);
  if (!ids.length) return;
  rlClose();
  openModal('challenges-modal');
  chSwitchTab('create');
  CH.picked.clear();
  ids.forEach(rid => CH.picked.set(rid, chNormId(rid)));
  const title = document.getElementById('ch-title');
  if (title && !title.value.trim()) title.value = l.name.slice(0, 80);
  chSetType('specific');
}
export function rlShowRoute(id) {
  rlClose();
  switchView('map');
  requestAnimationFrame(() => mapRouteTap(id));
}

// ---------- Anlegen / Bearbeiten ----------
export function rlNew() {
  RL.edit = { id: null, name: '', picked: new Map() };
  RL.view = 'edit';
  rlRender();
}
export function rlEdit(id) {
  const l = rlFind(id);
  if (!l || !l.own) return;
  RL.edit = { id: l.id, name: l.name, picked: new Map(l.items.filter(it => !rlItemRoute(it).archived).map(it => [it.routeId, chNormId(it.routeId)])) };
  RL.view = 'edit';
  rlRender();
}
export function rlEditHtml() {
  const e = RL.edit, gym = rlGym();
  return `<div class="space-y-2">
      <input id="rl-name" maxlength="60" value="${escapeHtmlText(e.name)}" data-on-input="rlSetName(this.value)" placeholder="Name (z. B. Wanna do, eher soft)" class="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-slate-200 focus:outline-none focus:border-emerald-500">
      <p class="text-[10px] text-slate-500">Hallenprofil: ${escapeHtmlText(gym.name)}${gym.isCommunity ? '' : ' · nur für dich'}</p>
    </div>
    <div class="space-y-3 border-t konto-linie pt-4">
      <div class="flex items-center justify-between gap-2">
        <span class="text-slate-300 font-semibold">Routen auswählen <span id="rl-route-count" class="text-emerald-400 font-bold ml-1"></span></span>
        <div class="relative">
          <button type="button" data-on-click="rlTogglePickSortMenu(event)" class="bg-slate-900 hover:bg-slate-700 border border-slate-700 text-slate-300 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 transition" title="Gruppieren nach">
            <span>⇅</span><span id="rl-pick-sort-label"></span>
          </button>
          <div id="rl-pick-sort-menu" class="hidden absolute right-0 mt-2 w-48 bg-slate-900 border border-slate-700 rounded-lg shadow-xl z-20 py-1 text-xs"></div>
        </div>
      </div>
      <button type="button" data-on-click="rlStartMapPick()" class="w-full bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold px-3 py-2 rounded-lg transition">📍 Auf der Karte auswählen</button>
      <div id="rl-picker" class="max-h-72 overflow-y-auto space-y-3 pr-0.5"></div>
    </div>
    <p id="rl-edit-error" class="hidden text-red-400 bg-red-950/40 border border-red-900/60 rounded-lg p-2"></p>
    <button id="rl-save-btn" type="button" data-on-click="rlSave()" class="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 rounded-xl text-sm transition">${e.id ? 'Speichern' : 'Liste erstellen'}</button>`;
}
export function rlSetName(v) { if (RL.edit) RL.edit.name = String(v || ''); }
export const rlPickRoutes = () => chPickRoutes(rlGym().name);
export function rlRenderPicker() {
  if (!RL.edit) return;
  const lbl = document.getElementById('rl-pick-sort-label');
  if (lbl) lbl.textContent = MAP_ROUTE_SORT_SHORT[RL.pickSort] + (RL.pickDesc ? ' ↓' : ' ↑');
  const menu = document.getElementById('rl-pick-sort-menu');
  if (menu) menu.innerHTML = routePickSortMenuHtml(RL.pickSort, RL.pickDesc, 'rlSetPickSort');
  const box = document.getElementById('rl-picker');
  if (box) box.innerHTML = routePickerHtml(rlPickRoutes(), RL.edit.picked, RL.pickSort, RL.pickDesc, 'rlTogglePick');
  const cnt = document.getElementById('rl-route-count');
  if (cnt) cnt.textContent = `${RL.edit.picked.size} gewählt`;
}
export function rlTogglePick(id) {
  if (!RL.edit) return;
  const k = String(id);
  if (RL.edit.picked.has(k)) RL.edit.picked.delete(k); else RL.edit.picked.set(k, chNormId(id));
  const box = document.getElementById('rl-picker'), top = box ? box.scrollTop : 0;
  rlRenderPicker();
  if (box) box.scrollTop = top;
}
export function rlTogglePickSortMenu(e) {
  if (e) e.stopPropagation();
  document.getElementById('rl-pick-sort-menu')?.classList.toggle('hidden');
}
export function rlSetPickSort(key) {
  if (RL.pickSort === key) RL.pickDesc = !RL.pickDesc; else { RL.pickSort = key; RL.pickDesc = false; }
  document.getElementById('rl-pick-sort-menu')?.classList.add('hidden');
  rlRenderPicker();
}
document.addEventListener('click', e => {
  const menu = document.getElementById('rl-pick-sort-menu');
  if (menu && !menu.classList.contains('hidden') && !menu.contains(e.target)) menu.classList.add('hidden');
});
export function rlStartMapPick() {
  const gym = rlGym().name;
  if (!gym || !RL.edit) return;
  closeModal('route-lists-modal');
  routeMapPickStart({ gym, picked: RL.edit.picked, label: 'die Liste', title: '☑ Routen für die Liste', done: () => { openModal('route-lists-modal'); RL.view = 'edit'; rlRender(); } });
}
export function rlEditError(msg) {
  const el = document.getElementById('rl-edit-error');
  if (el) { el.textContent = msg || ''; el.classList.toggle('hidden', !msg); }
}
export async function rlSave() {
  const e = RL.edit, gym = rlGym();
  if (!e || !currentAuthUser) return;
  const name = e.name.trim();
  if (!name) return rlEditError('Bitte gib der Liste einen Namen.');
  if (gym.id == null) return rlEditError('Bitte wähle in der Hallenkarte ein gespeichertes Hallenprofil.');
  if (e.picked.size > 300) return rlEditError('Höchstens 300 Routen je Liste.');
  const btn = document.getElementById('rl-save-btn'); if (btn) btn.disabled = true;
  try {
    let id = e.id;
    if (!id) {
      const { data, error } = await supabaseClient.from('route_lists').insert({ user_id: currentAuthUser.id, gym_id: gym.id, name, shared: false }).select('id').single();
      if (error) throw error;
      id = String(data.id);
      e.id = id;   // zweiter Versuch nach einem Fehler legt die Liste nicht doppelt an
    } else {
      const { error } = await supabaseClient.from('route_lists').update({ name }).eq('id', id);
      if (error) throw error;
    }
    const abgleich = rlSyncItems(id, e.picked);   // liest den alten Stand gleich beim Aufruf
    abgleich.catch(() => {});   // Fehler meldet imHintergrund
    // Liste sofort zeigen, Routen und Neuladen laufen im Hintergrund nach
    const alt = rlFind(id), bleibt = (alt?.items || []).filter(it => e.picked.has(it.routeId) || rlItemRoute(it).archived), hat = new Set(bleibt.map(it => it.routeId));
    const items = [...bleibt, ...[...e.picked.keys()].filter(r => !hat.has(r)).map((routeId, i) => ({ routeId, note: '', position: 1e4 + i, route: null }))];
    if (alt) Object.assign(alt, { name, items });
    else RL.mine.unshift({ id, own: true, userId: currentAuthUser.id, name, audience: 'me', audienceIds: [], goalId: null, updatedAt: new Date().toISOString(), items });
    RL.edit = null; RL.view = 'detail'; RL.activeId = id;
    rlRender();
    renderMapChallengeFilter();
    rlRefreshMarks();
    imHintergrund('liste', async () => {
      await abgleich;
      goalListsInvalidate();
      await rlLoad(true);
      if (RL.view === 'detail' && RL.activeId === id) rlRender();
      rlRerenderSocial();
    }, { fehler: 'Die Routen der Liste konnten nicht gespeichert werden.', zurueck: () => {
      rlLoad(true);
      if (RL.view === 'detail' && RL.activeId === id) { RL.edit = e; RL.view = 'edit'; rlRender(); }   // Auswahl nicht verlieren
    } });
  } catch (err) {
    rlEditError(/relation|does not exist|schema cache/i.test(err.message || '') ? 'Routenlisten sind noch nicht eingerichtet (supabase_route_lists.sql ausführen).' : (err.message || String(err)));
  } finally { if (btn) btn.disabled = false; }
}
// Routen einer Liste abgleichen: Notizen bleiben erhalten; abgeschraubte Routen bleiben in der Liste (in der Auswahl
// nicht sichtbar). picked: Map routeId → Datenbank-ID
export async function rlSyncItems(id, picked) {
  const old = rlFind(id)?.items || [];
  const keep = new Set([...picked.keys()]);
  const remove = old.filter(it => !keep.has(it.routeId) && !rlItemRoute(it).archived).map(it => it.routeId);
  const have = new Set(old.map(it => it.routeId));
  let pos = old.reduce((m, it) => Math.max(m, it.position), -1);
  const add = [...picked.values()].filter(v => !have.has(String(v))).map(route_id => ({ list_id: id, route_id, position: ++pos }));
  if (remove.length) { const { error } = await supabaseClient.from('route_list_items').delete().eq('list_id', id).in('route_id', remove); if (error) throw error; }
  if (add.length) { const { error } = await supabaseClient.from('route_list_items').insert(add); if (error) throw error; }
}
export async function rlEditNote(listId, routeId) {
  const l = rlFind(listId);
  const it = l?.items.find(x => x.routeId === String(routeId));
  if (!l || !l.own || !it) return;
  const v = await uiPrompt('Notiz zur Route (max. 200 Zeichen)', it.note || '');
  if (v === null || v === undefined) return;
  const note = String(v).trim().slice(0, 200) || null;
  const { error } = await supabaseClient.from('route_list_items').update({ note }).eq('list_id', l.id).eq('route_id', it.routeId);
  if (error) return alert('Fehler beim Speichern: ' + error.message);
  it.note = note || '';
  rlRender();
}
export async function rlDelete(id) {
  const l = rlFind(id);
  if (!l || !l.own) return;
  if (!await uiConfirm(`Liste „${l.name}“ löschen? Die Routen selbst bleiben unverändert.`)) return;
  const gymId = RL.gymId;
  RL.mine = RL.mine.filter(x => x.id !== l.id);
  RL.view = 'list'; RL.activeId = null;
  rlRender();
  imHintergrund('liste', async () => {
    const { error } = await supabaseClient.from('route_lists').delete().eq('id', l.id);
    if (error) throw error;
    if (String(rlMarkedId(gymId)) === l.id) {
      const marks = { ...(mapPrefs.listMarks || {}) }; delete marks[String(gymId)];
      await saveMapPrefs({ ...mapPrefs, listMarks: marks });
    }
    goalListsInvalidate();
    await rlLoad(true);
    if (RL.view === 'list') rlRender();
    rlRerenderSocial();
  }, { fehler: 'Die Liste konnte nicht gelöscht werden.', zurueck: () => rlLoad(true).then(() => { if (RL.view === 'list') rlRender(); }) });
}
// Liste einer anderen Person als eigene Kopie übernehmen (nur hängende Routen, mit Notizen)
export async function rlCopy(id) {
  const l = rlFind(id), gym = rlGym();
  if (!l || l.own || gym.id == null) return;
  const items = l.items.filter(it => !rlItemRoute(it).archived);
  if (!await uiConfirm(`„${l.name}“ als eigene Liste übernehmen? (${items.length} ${items.length === 1 ? 'Route' : 'Routen'}, nur für dich)`, { ok: 'Übernehmen' })) return;
  const { data, error } = await supabaseClient.from('route_lists').insert({ user_id: currentAuthUser.id, gym_id: gym.id, name: l.name.slice(0, 60), shared: false }).select('id').single();
  if (error) return alert('Fehler beim Speichern: ' + error.message);
  if (items.length) {
    const { error: e2 } = await supabaseClient.from('route_list_items').insert(items.map((it, i) => ({ list_id: data.id, route_id: chNormId(it.routeId), note: it.note || null, position: i })));
    if (e2) alert('Einige Routen konnten nicht übernommen werden: ' + e2.message);
  }
  await rlLoad(true);
  RL.view = 'detail'; RL.activeId = String(data.id);
  rlRender();
  rlRerenderSocial();
}

// ---------- Social Tab (Reiter „Challenges“) ----------
export function rlSocialHtml() {
  if (!RL.loaded || String(RL.gymId) !== String(rlGym().id)) return '<p class="text-[11px] text-slate-500">Lädt …</p>';
  if (RL.missing) return '<p class="text-[11px] text-slate-500">Routenlisten brauchen noch ein Datenbank-Update (supabase_route_lists.sql).</p>';
  const row = l => `<button type="button" data-on-click="rlOpenFromSocial(${jsAttrArg(l.id)})" class="w-full flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-900/70 text-left">
      ${l.own ? '<span class="rl-tile w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"><span class="rl-ico ico-cur">☑</span></span>' : socRoboHtml(l.userId, 28)}
      <span class="flex-1 min-w-0"><span class="block text-[12px] font-semibold text-slate-100 truncate">${escapeHtmlText(l.name)}</span>
        <span class="block text-[10px] text-slate-400 truncate">${l.own ? (l.audience !== 'me' ? `👥 ${escapeHtmlText(rlAudienceShort(l))} · ` : '') : `von ${escapeHtmlText(l.username)} · `}${rlHanging(l)} Routen</span></span>
      <span class="text-slate-500 text-[11px]">▶</span></button>`;
  const lists = [...RL.mine, ...RL.shared];
  return `${lists.length ? `<div class="space-y-0.5">${lists.slice(0, 8).map(row).join('')}</div>` : '<p class="text-[11px] text-slate-500">Eigene Listen, z. B. „Wanna do“ oder „eher soft“ – auch zum Teilen mit der Community.</p>'}
    <div class="flex gap-2">
      <button type="button" data-on-click="rlCreateFromSocial()" class="flex-1 rounded-xl border border-dashed border-slate-600 hover:border-slate-400 text-slate-300 py-2 text-[12px]">+ Liste erstellen</button>
      ${lists.length ? '<button type="button" data-on-click="rlOpenFromSocial()" class="flex-1 rounded-xl border border-slate-700 hover:border-slate-500 text-slate-300 py-2 text-[12px]">Alle Listen</button>' : ''}
    </div>`;
}
export function rlOpenFromSocial(id = null) { socCloseDrawer(); openRouteListsModal(id); }
export async function rlCreateFromSocial() {
  socCloseDrawer();
  await openRouteListsModal();
  rlNew();
}
// Social Tab nach Änderungen neu zeichnen (falls offen)
export function rlRerenderSocial() {
  if (SOC.drawerOpen && SOC.tab === 'challenges') renderSocialDrawer();
}
// Beim Öffnen/Wechseln der Halle: Listen der Halle im Hintergrund laden (für Abzeichen und Routenkarte)
export function rlOnMapView() {
  if (!currentAuthUser) return;
  const id = rlGym().id;
  if (id != null && (String(id) !== String(RL.gymId) || RL.uid !== currentAuthUser.id)) rlLoad();
}
