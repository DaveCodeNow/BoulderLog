/* Boulderlytics – Communities, Community-Feed.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './freunde.js'; // Ladereihenfolge: dieses Modul läuft direkt nach freunde.js
import { supabaseClient } from './supabase-start.js';
import { assignCommunityCopyNotices, assignCommunityFeed, assignCommunityMergeBusy, assignCommunityMergeOffers,
  assignFeedMode, assignMyCommunities, assignPendingMapGym, chInboxInvites, communityCopyNotices, communityFeed,
  communityIconHtml, communityMergeBusy, communityMergeOffers, communityStatsCache, currentAuthUser,
  ensureProfileExists, feedMode, gymExtras, homeGym, localFriendsList, mapLayouts, myCommunities, privacySettings,
  saveGymExtras, saveStorage, scales, setHomeGym, socialFeed, todayLocalIso } from './kern.js';
import { fetchAllUserDataFromSupabase, renderAllViews } from './sync.js';
import { initMapGymDropdown, populateFilterLevelDropdowns, switchView } from './navigation.js';
import { saveMapLayouts } from './karte-bau.js';
import { escapeHtmlText, jsAttrArg, safeImageUrl } from './routen.js';
import { closeModal, getActiveUserName, openAuthModal, openModal, showAppToast } from './anmeldung.js';
import { SOCIAL_FEED_PREVIEW_COUNT, assignSocialFeedExpanded, avatarCircle, freundeZeileHtml, renderSocial,
  socialFeedExpanded } from './freunde.js';
import { formatRelativeTime } from './startseite.js';
import { partnerGymKeyById } from './partnerhallen.js';
import { startMapBackfill } from './projekte-sessions.js';
import { migrateGymName, openCustomScaleModal } from './logbuch-hallen.js';
import { socAnyMember, socRoboHtml } from './social.js';
import { blockLabel, isBlocked, meldenKnopfHtml } from './melden.js';
// ---------- Ende Importe ----------

// =====================================================================
// COMMUNITIES (supabase_community.sql): Übersicht, Gründen, Einladen, Rollen, Hallen
// Alle Änderungen laufen über RPCs; danach wird neu geladen (Hallen & Rollen hängen an der Mitgliedschaft).
// =====================================================================
export let cmView = { mode: 'list', cid: null };   // list | create | invite | addgym
export let cmDraft = null;                          // { name, gymMode: 'existing' | 'new', gymId, invites: Map(userId -> 'member' | 'routes' | 'admin') }
export let cmBusy = false;
export const cmOpen = new Set();                    // aufgeklappte Communities in der Übersicht
export let pendingCommunityGym = null;              // neue Halle über den Hallen-Dialog: { kind: 'create', name, invites } | { kind: 'attach', cid }

export const acceptedCommunities = () => myCommunities.filter(c => c.my_status === 'accepted');
export const pendingCommunityInvites = () => myCommunities.filter(c => c.my_status === 'pending');
// Eigene Hallen, die einer Community zugeordnet werden können (keine Partner-, keine Community-Hallen)
export const communityEligibleGyms = () => Object.keys(scales).filter(n => {
  const s = scales[n];
  return s.isOwner && s.db_id && !s.isPartner && !s.isCommunity;
}).sort((a, b) => a.localeCompare(b, 'de'));

export function cmMsg(text, ok = false) {
  const el = document.getElementById('cm-msg');
  if (!el) return;
  el.textContent = text || '';
  el.classList.toggle('hidden', !text);
  el.className = `${text ? '' : 'hidden '}mx-4 mt-3 rounded-lg border px-3 py-2 text-xs ` +
    (ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300' : 'border-red-500/40 bg-red-500/10 text-red-300');
}

export async function cmRpc(fn, args) {
  const { data, error } = await supabaseClient.rpc(fn, args);
  if (error) {
    const m = error.message || '';
    throw new Error(/could not find the function|schema cache|does not exist/i.test(m)
      ? 'Communities sind noch nicht eingerichtet – bitte supabase_community.sql im SQL-Editor ausführen.' : cmNeutralError(m));
  }
  return data;
}
// Ältere Community-Funktionen melden noch „Admin“/„Ersteller*in“ – in der App heißt das Hallenrecht bzw. Gründung
export const CM_ERROR_TEXT = {
  'Bitte mache zuerst eine andere Person zum Admin': 'Bitte gib zuerst einer anderen Person das Hallenrecht',
  'Die Ersteller*in der Community bleibt immer Admin – übertrage die Rolle zuerst an eine andere Person': 'Wer die Community gegründet hat, behält das Hallenrecht – übertrage die Gründung zuerst an eine andere Person',
  'Mindestens eine Person muss Admin bleiben': 'Mindestens eine Person muss das Hallenrecht behalten',
  'Nur Admins können Einladungslinks erstellen': 'In dieser Community laden nur Personen mit Hallenrecht ein',
  'Nur Community-Admins': 'Dafür brauchst du das Hallenrecht',
  'Nur Community-Admins können das ändern': 'Das ändern nur Personen mit Hallenrecht',
  'Nur die Ersteller*in der Community kann Admins entfernen': 'Personen mit Hallenrecht kann nur entfernen, wer die Community gegründet hat',
  'Nur die Ersteller*in der Community kann anderen Admins die Rechte entziehen': 'Das Hallenrecht anderer kann nur die Person entziehen, die die Community gegründet hat'
};
export function cmNeutralError(m) { return CM_ERROR_TEXT[m] || m; }

// Community-Rechte als Häkchen (supabase_community_rights.sql): alle sind Mitglied; role 'routes' = Routenrecht,
// role 'admin' = Hallenrecht (schließt Routen ein). Keine Rollennamen wie Admin/Setter in der Oberfläche.
export function communityRightsLabel(role) { return role === 'admin' ? 'Halle & Routen' : role === 'routes' ? 'Routen' : ''; }
export function communityRightsText(role) { const r = communityRightsLabel(role); return r ? `deine Rechte: ${r}` : 'du bist Mitglied'; }

// Nach einer Änderung neu laden: full = Hallen/Rollen betroffen (kompletter Abgleich), sonst nur die Community-Liste
export async function refreshCommunities(full) {
  if (full) await fetchAllUserDataFromSupabase();
  else {
    const { data, error } = await supabaseClient.rpc('my_communities');
    if (!error) assignMyCommunities(Array.isArray(data) ? data : []);
    await loadCommunityFeed(false);
    renderSocial();
  }
  if (!document.getElementById('communities-modal')?.classList.contains('hidden')) renderCommunitiesModal();
}

// Führt eine Aktion aus, sperrt dabei Doppelklicks und zeigt Fehler im Dialog
export async function cmRun(task, { full = false, ok = '' } = {}) {
  if (cmBusy) return false;
  cmBusy = true;
  cmMsg('');
  try {
    await task();
    await refreshCommunities(full);
    if (ok) cmMsg(ok, true);
    return true;
  } catch (err) {
    cmMsg(err?.message || String(err));
    return false;
  } finally {
    cmBusy = false;
  }
}

export function openCommunitiesModal(view = 'list', cid = null) {
  if (!currentAuthUser) { openAuthModal('login'); return; }
  cmView = { mode: view, cid };
  if (view === 'list') cmDraft = null;
  cmMsg('');
  renderCommunitiesModal();
  openModal('communities-modal');
}

export function cmShow(mode, cid = null) {
  cmView = { mode, cid };
  if (mode === 'create') cmDraft = { name: '', gymMode: communityEligibleGyms().length ? 'existing' : 'new', gymId: '', invites: new Map() };
  if (mode === 'invite') cmDraft = { invites: new Map() };
  if (mode === 'addgym') cmDraft = { gymMode: communityEligibleGyms().length ? 'existing' : 'new', gymId: '' };
  if (mode === 'list') cmDraft = null;
  cmMsg('');
  renderCommunitiesModal();
}

export const cmPill = (on, label, onclick, title = '', disabled = false) => `<button type="button" ${disabled ? 'disabled' : `data-on-click="${onclick}"`} title="${title}" aria-pressed="${on}"
      class="flex-shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold transition ${on ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300' : 'border-slate-600 text-slate-400 hover:text-slate-200'}${disabled ? ' opacity-60 cursor-default' : ''}">${label}</button>`;
// Zwei Häkchen je Person: Routen (Routen setzen/ändern, Umbau-Status) und Halle (zusätzlich Hallenprofil, Baumodus).
// Halle schließt Routen ein – dann ist Routen an und gesperrt. onSet(role) liefert den onclick-Code für die neue Rolle.
export const CM_TIP_ROUTES = 'Routen: Routen setzen und ändern, Umbau-Status pflegen';
export const CM_TIP_HALL = 'Halle: zusätzlich Hallenprofil und Baumodus';
export function cmRightsPills(role, onSet) {
  const hall = role === 'admin', routes = hall || role === 'routes';
  return cmPill(routes, '✏️ Routen', onSet(routes ? 'member' : 'routes'), hall ? 'Mit dem Hallenrecht immer dabei' : CM_TIP_ROUTES, hall)
    + cmPill(hall, '⚙️ Halle', onSet(hall ? 'routes' : 'admin'), CM_TIP_HALL);
}
// Ansicht „Zuständigkeiten“: wer darf was, mit Hallenrecht hier auch ändern; Gründung übertragen; Einladen-Schalter
export function cmRightsViewHtml(c) {
  const me = String(currentAuthUser?.id || ''), isAdmin = c.my_role === 'admin';
  const ownerId = String(c.owner_id || c.created_by || ''), iAmOwner = !!me && ownerId === me;
  const rows = (c.members || []).map(m => {
    const id = String(m.user_id), self = id === me, pending = m.status === 'pending';
    const isOwnerRow = !pending && id === ownerId, activeAdmin = !pending && m.role === 'admin';
    // Das Hallenrecht anderer entzieht nur die Gründer*in; das eigene abgeben geht immer
    const protectedRow = isOwnerRow || (activeAdmin && !self && !iAmOwner);
    const ctl = isAdmin && !protectedRow ? cmRightsPills(m.role, r => `cmSetRole('${c.id}', '${id}', '${r}')`)
      : (cmRightsBadges(m.role) || '<span class="flex-shrink-0 text-[10px] text-slate-500">–</span>');
    const transferCtl = iAmOwner && !self && !pending
      ? `<button type="button" data-on-click="cmTransferOwner('${c.id}', '${id}')" class="flex-shrink-0 text-[11px] text-slate-500 hover:text-emerald-400 px-1" title="Gründung an diese Person übertragen">⇄</button>` : '';
    return `<div class="flex items-center gap-2.5 py-1.5">
            ${socRoboHtml(m.user_id, 28)}
            <span class="flex-1 min-w-0 truncate ${pending ? 'text-slate-400' : 'text-slate-200'}">${escapeHtmlText(m.username || 'Unbekannt')}${self ? ' <span class="text-slate-500">(du)</span>' : ''}${isOwnerRow ? ' <span class="text-[10px] text-slate-500">· gegründet</span>' : ''}${pending ? ' <span class="text-[10px] text-amber-300">· eingeladen</span>' : ''}</span>
            ${ctl}${transferCtl}
          </div>`;
  }).join('');
  const invite = c.members_can_invite !== false;
  return `<ul class="space-y-1 rounded-xl border border-slate-700 bg-slate-900/50 p-3 text-[11px] text-slate-400 leading-snug">
          <li><b class="text-slate-200">✏️ Routen</b> – Routen setzen und ändern, Umbau-Status pflegen</li>
          <li><b class="text-slate-200">⚙️ Halle</b> – zusätzlich Hallenprofil und Baumodus</li>
          <li>Ohne Häkchen nutzt man die Halle wie gewohnt: abhaken, bewerten, Statistik.</li>
        </ul>
        <div class="divide-y divide-slate-700/50">${rows}</div>
        ${iAmOwner && (c.members || []).length > 1 ? '<p class="text-[10px] text-slate-500">⇄ überträgt die Gründung an diese Person.</p>' : ''}
        ${isAdmin ? `<label class="flex items-start gap-2 cursor-pointer text-[11px] text-slate-300 border-t border-slate-700/50 pt-3">
            <input type="checkbox" ${invite ? 'checked' : ''} data-on-change="cmSetMembersCanInvite('${c.id}', this.checked)" class="mt-0.5" style="accent-color: var(--accent)">
            <span>Alle Mitglieder dürfen einladen <span class="block text-[10px] text-slate-500">Freund*innen und per Link – neue Leute kommen immer ohne Zusatzrechte dazu.</span></span>
          </label>`
      : `<p class="text-[11px] text-slate-500 border-t border-slate-700/50 pt-3">${invite ? 'Einladen dürfen alle Mitglieder.' : 'Einladen dürfen nur Personen mit Hallenrecht.'}</p>`}`;
}
export function cmRightsBadges(role) {
  const b = (label, tip) => `<span class="flex-shrink-0 rounded-full border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300/90" title="${tip}">${label}</span>`;
  return (role === 'admin' || role === 'routes' ? b('✏️ Routen', CM_TIP_ROUTES) : '') + (role === 'admin' ? b('⚙️ Halle', CM_TIP_HALL) : '');
}

// Freund*innen-Auswahl (Gründen & Einladen); exclude = bereits Mitglied/eingeladen.
// canGrant = Hallenrecht: dann je Person die Häkchen Routen/Halle, sonst kommen alle ohne Zusatzrechte dazu.
export function cmFriendPickerHtml(exclude = new Set(), canGrant = true) {
  const friends = localFriendsList.filter(f => !exclude.has(String(f.id)))
    .sort((a, b) => String(a.username).localeCompare(String(b.username), 'de'));
  if (!friends.length) {
    return `<p class="text-[11px] text-slate-500">${localFriendsList.length ? 'Alle deine Freund*innen sind bereits dabei oder eingeladen.' : 'Du hast noch keine Freund*innen. Füge zuerst jemanden unter „Freunde“ hinzu.'}</p>`;
  }
  return friends.map(f => {
    const id = String(f.id), picked = cmDraft.invites.has(id), role = cmDraft.invites.get(id) || 'member';
    return `<div class="flex items-center gap-2.5 rounded-lg border ${picked ? 'border-emerald-500/50' : 'border-slate-700'} bg-slate-900/50 px-3 py-2">
          <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
            <input type="checkbox" ${picked ? 'checked' : ''} data-on-change="cmToggleInvite('${id}', this.checked)" style="accent-color: var(--accent)">
            ${avatarCircle(f.avatarUrl, f.username, 'w-6 h-6 text-[10px]', f.id)}
            <span class="truncate text-slate-200">${escapeHtmlText(f.username)}</span>
          </label>
          ${picked && canGrant ? cmRightsPills(role, r => `cmSetInviteRole('${id}', '${r}')`) : ''}
        </div>`;
  }).join('');
}
export function cmToggleInvite(id, on) {
  if (on) cmDraft.invites.set(id, cmDraft.invites.get(id) || 'member'); else cmDraft.invites.delete(id);
  renderCommunitiesModal();
}
export function cmSetInviteRole(id, role) {
  if (cmDraft.invites.has(id)) cmDraft.invites.set(id, role);
  renderCommunitiesModal();
}

// Hallen-Auswahl: eigene Halle übernehmen oder neue anlegen (Gründen & Halle hinzufügen)
export function cmGymChoiceHtml() {
  const own = communityEligibleGyms();
  if (!cmDraft.gymId && own.length) cmDraft.gymId = String(scales[own[0]].db_id);
  const radio = (mode, label, disabled) => `<label class="flex items-start gap-2.5 ${disabled ? 'opacity-50' : 'cursor-pointer'}">
          <input type="radio" name="cm-gym-mode" ${cmDraft.gymMode === mode ? 'checked' : ''} ${disabled ? 'disabled' : ''} data-on-change="cmSetGymMode('${mode}')" class="mt-0.5" style="accent-color: var(--accent)">
          <span class="text-slate-200">${label}</span></label>`;
  return `<div class="space-y-2 rounded-xl border border-slate-700 bg-slate-900/50 p-3">
          ${radio('existing', 'Eigenes Hallenprofil übernehmen', !own.length)}
          ${cmDraft.gymMode === 'existing' && own.length ? `<select data-on-change="cmSetDraftGym(this.value)" class="ml-6 w-[calc(100%-1.5rem)] bg-slate-900 border border-slate-700 rounded-lg p-2 text-xs text-slate-100">
              ${own.map(n => `<option value="${escapeHtmlText(String(scales[n].db_id))}" ${String(scales[n].db_id) === cmDraft.gymId ? 'selected' : ''}>${escapeHtmlText(n)}</option>`).join('')}</select>
            <p class="ml-6 text-[10px] text-slate-500 leading-snug">Die Halle gehört danach der Community – Routen, Bewertungen und deine Statistik bleiben erhalten.</p>` : ''}
          ${!own.length ? '<p class="ml-6 text-[10px] text-slate-500">Du hast keine eigene Halle, die noch frei ist.</p>' : ''}
          ${radio('new', 'Neues Hallenprofil anlegen', false)}
          ${cmDraft.gymMode === 'new' ? '<p class="ml-6 text-[10px] text-slate-500 leading-snug">Öffnet den Dialog „Neue Halle anlegen“. Nach dem Speichern gehört die Halle der Community.</p>' : ''}
        </div>`;
}

export function renderCommunitiesModal() {
  const body = document.getElementById('cm-body');
  const title = document.getElementById('cm-title');
  if (!body || !title) return;
  const back = `<button type="button" data-on-click="cmShow('list')" class="rounded-lg bg-slate-700 hover:bg-slate-600 px-3 py-2 text-xs text-slate-300">Zurück</button>`;
  const primary = (label, onclick) => `<button type="button" data-on-click="${onclick}" class="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-xs font-bold text-white">${label}</button>`;
  const head = t => `<p class="text-[11px] uppercase tracking-wide font-bold text-slate-400">${t}</p>`;

  if (cmView.mode === 'create') {
    title.innerHTML = `${communityIconHtml()} Community gründen`;
    body.innerHTML = `
          <div class="space-y-1.5">${head('Name')}
            <input type="text" maxlength="60" value="${escapeHtmlText(cmDraft.name)}" data-on-input="cmSetDraftName(this.value)" placeholder="z. B. Dienstagsgruppe"
              class="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-sm text-slate-100"></div>
          <div class="space-y-1.5">${head('Gemeinsames Hallenprofil')}${cmGymChoiceHtml()}</div>
          <div class="space-y-1.5">${head('Freund*innen einladen <span class="normal-case font-normal text-slate-500">(optional, auch später möglich)</span>')}
            <div class="space-y-1.5">${cmFriendPickerHtml()}</div></div>
          <div class="flex justify-end gap-2 pt-1">${back}${primary('Community gründen', 'cmCreate()')}</div>`;
    return;
  }

  const comm = myCommunities.find(c => c.id === cmView.cid);
  if (cmView.mode === 'invite' && comm) {
    title.innerHTML = `${communityIconHtml()} Einladen · ${escapeHtmlText(comm.name)}`;
    const exclude = new Set((comm.members || []).map(m => String(m.user_id)));
    const canGrant = comm.my_role === 'admin';
    body.innerHTML = `
          <p class="text-[11px] text-slate-400 leading-snug">${canGrant
        ? 'Alle nutzen die Halle wie gewohnt (Routen abhaken, bewerten, Statistik). Mit ✏️ Routen darf jemand zusätzlich Routen setzen und den Umbau-Status pflegen, mit ⚙️ Halle auch Hallenprofil und Baumodus ändern.'
        : 'Neue Mitglieder kommen ohne Zusatzrechte dazu und nutzen die Halle wie gewohnt (Routen abhaken, bewerten, Statistik).'}</p>
          <div class="space-y-1.5">${cmFriendPickerHtml(exclude, canGrant)}</div>
          <div class="flex justify-end gap-2 pt-1">${back}${primary('Einladungen senden', `cmInvite('${comm.id}')`)}</div>`;
    return;
  }
  if (cmView.mode === 'rights' && comm) {
    title.innerHTML = `${communityIconHtml()} Zuständigkeiten · ${escapeHtmlText(comm.name)}`;
    body.innerHTML = `${cmRightsViewHtml(comm)}<div class="flex justify-end gap-2 pt-1">${back}</div>`;
    return;
  }
  if (cmView.mode === 'addgym' && comm) {
    title.innerHTML = `${communityIconHtml()} Halle hinzufügen · ${escapeHtmlText(comm.name)}`;
    body.innerHTML = `${cmGymChoiceHtml()}
          <div class="flex justify-end gap-2 pt-1">${back}${primary('Hinzufügen', `cmAddGym('${comm.id}')`)}</div>`;
    return;
  }

  // Übersicht
  title.innerHTML = `${communityIconHtml()} Communities`;
  cmView = { mode: 'list', cid: null };
  const list = acceptedCommunities();
  const invites = pendingCommunityInvites();
  const me = String(currentAuthUser?.id || '');
  const cards = list.map(c => {
    const isAdmin = c.my_role === 'admin';   // Hallenrecht
    const canInvite = isAdmin || c.members_can_invite !== false;
    // Gründer*in: geschützt, entzieht als Einzige anderen das Hallenrecht und darf die Community auflösen
    const ownerId = String(c.owner_id || c.created_by || ''), iAmOwner = !!me && ownerId === me;
    const ownerName = iAmOwner ? 'dir' : isBlocked(ownerId) ? blockLabel(ownerId) : (c.owner_name || (c.members || []).find(m => String(m.user_id) === ownerId)?.username || '');
    const members = c.members || [];
    const accepted = members.filter(m => m.status === 'accepted');
    const gyms = (c.gyms || []).map(g => {
      const key = partnerGymKeyById(g.id);
      return `<div class="flex items-center gap-2 rounded-lg bg-slate-900/60 border border-slate-700/60 px-3 py-2">
            <span class="flex-1 min-w-0 truncate text-slate-200">🏢 ${escapeHtmlText(key || g.name)}</span>
            ${key ? `<button type="button" data-on-click="cmOpenGym('${g.id}')" class="text-[11px] text-slate-300 hover:text-emerald-400">🗺️ Karte</button>` : ''}
            ${iAmOwner || String(g.owner_id) === me ? `<button type="button" data-on-click="cmDetachGym('${c.id}', '${g.id}')" class="text-[11px] text-slate-500 hover:text-red-400" title="Halle aus der Community lösen – sie fällt an die Person zurück, die sie eingebracht hat; alle anderen bekommen eine eigene Kopie">Lösen</button>` : ''}
          </div>`;
    }).join('') || '<p class="text-[11px] text-slate-500">Noch keine Halle zugeordnet.</p>';
    const memberRows = members.map(m => {
      const id = String(m.user_id), self = id === me, pending = m.status === 'pending';
      const isOwnerRow = !pending && id === ownerId, activeAdmin = !pending && m.role === 'admin';
      // Personen mit Hallenrecht entfernt nur die Gründer*in (Rechte selbst: Ansicht „Zuständigkeiten“)
      const protectedRow = isOwnerRow || (activeAdmin && !self && !iAmOwner);
      const removeCtl = isAdmin && !self && !protectedRow
        ? `<button type="button" data-on-click="cmRemoveMember('${c.id}', '${id}')" class="flex-shrink-0 text-slate-500 hover:text-red-400 text-xs px-1" title="${pending ? 'Einladung zurückziehen' : 'Aus der Community entfernen'}">✕</button>` : '';
      const blocked = isBlocked(id), name = blocked ? blockLabel(id) : m.username || 'Unbekannt';
      return `<div class="flex items-center gap-2.5 py-1.5">
            ${socRoboHtml(m.user_id, 28)}
            <span class="flex-1 min-w-0 truncate ${pending ? 'text-slate-400' : 'text-slate-200'}">${escapeHtmlText(name)}${blocked ? ' <span class="text-[10px] text-slate-500">· blockiert</span>' : ''}${self ? ' <span class="text-slate-500">(du)</span>' : ''}${pending ? ' <span class="text-[10px] text-amber-300">· eingeladen</span>' : ''}</span>
            ${self || blocked ? '' : `<button type="button" data-on-click="openMelden('user', ${jsAttrArg(id)}, ${jsAttrArg(name)}, '', ${jsAttrArg(c.id)})" class="flex-shrink-0 rounded-md bg-slate-700 px-2 py-0.5 text-xs font-bold text-slate-300 hover:bg-slate-600" title="Melden oder blockieren" aria-label="Melden oder blockieren">⋯</button>`}
            ${removeCtl}
          </div>`;
    }).join('');
    return `
          <details class="gym-card" ${cmOpen.has(c.id) ? 'open' : ''} data-on-toggle="cmSetOpen('${c.id}', this.open)">
            <summary class="gc-summary">
              <div class="gc-tile">${communityIconHtml()}</div>
              <span class="min-w-0 flex-1 text-sm font-bold text-slate-100 leading-tight break-words">${escapeHtmlText(c.name)}
                <span class="block text-[11px] font-normal text-slate-400">${accepted.length} ${accepted.length === 1 ? 'Mitglied' : 'Mitglieder'}${ownerName ? ` · gegründet von ${escapeHtmlText(ownerName)}` : ''}</span></span>
              <span class="gc-chevron" aria-hidden="true">›</span>
            </summary>
            <div class="px-4 pb-4 space-y-3">
              <div class="space-y-1.5">${head('Hallen')}${gyms}
                ${isAdmin ? `<button type="button" data-on-click="cmShow('addgym', '${c.id}')" class="text-[11px] text-slate-300 hover:text-emerald-400">＋ Halle hinzufügen</button>` : ''}</div>
              <div><div class="flex items-center justify-between gap-2">${head('Mitglieder')}
                  <button type="button" data-on-click="cmShow('rights', '${c.id}')" class="text-[11px] text-slate-400 hover:text-emerald-400">Zuständigkeiten ›</button></div>
                <div class="divide-y divide-slate-700/50">${memberRows}</div></div>
              <div class="gc-actions">
                ${canInvite ? `<button type="button" data-on-click="cmShow('invite', '${c.id}')" class="gc-btn primary">＋ Einladen</button>
                  <button type="button" data-on-click="openCommunityLinkModal('${c.id}')" class="gc-btn">🔗 Per Link einladen</button>` : ''}
                ${isAdmin ? `<button type="button" data-on-click="cmRename('${c.id}')" class="gc-btn">✏️ Umbenennen</button>` : ''}
                ${iAmOwner ? '' : meldenKnopfHtml('community', c.id, c.name, ownerId, c.id, 'gc-btn')}
                <button type="button" data-on-click="cmLeave('${c.id}')" class="gc-btn danger">Verlassen</button>
                ${iAmOwner ? `<button type="button" data-on-click="cmDelete('${c.id}')" class="gc-btn danger">🗑️ Löschen</button>` : ''}
              </div>
            </div>
          </details>`;
  }).join('');
  const inviteNote = invites.length
    ? `<button type="button" data-on-click="closeModal('communities-modal'); openModal('friend-requests-modal')" class="w-full rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-left text-xs text-amber-200">✉️ ${invites.length === 1 ? '1 offene Einladung' : `${invites.length} offene Einladungen`} – im Postfach annehmen</button>` : '';
  body.innerHTML = `<div class="zeilen border-b konto-linie">${freundeZeileHtml()}</div>${inviteNote}
        ${cards || '<p class="text-xs text-slate-500 text-center py-6 leading-relaxed">Noch keine Community. Gründe eine mit deinen Freund*innen und teilt euch ein Hallenprofil – z. B. für eure Boulderecke zuhause oder die Halle, in der ihr gemeinsam schraubt.</p>'}
        <button type="button" data-on-click="cmShow('create')" class="w-full text-xs font-semibold text-slate-300 hover:text-emerald-400 bg-slate-900/70 border border-slate-700 py-2 rounded-lg transition">＋ Community gründen</button>`;
}

export async function cmSendInvites(cid, invites) {
  const failed = [];
  for (const [userId, value] of invites) {
    const role = value === 'admin' || value === 'routes' ? value : value === true ? 'admin' : 'member';
    try { await cmRpc('community_invite', { p_cid: cid, p_user_id: userId, p_admin: role === 'admin', p_role: role }); }
    catch (err) { failed.push(`${localFriendsList.find(f => String(f.id) === userId)?.username || 'Unbekannt'}: ${err.message}`); }
  }
  return failed;
}

export async function cmCreate() {
  const name = (cmDraft.name || '').trim();
  if (!name) { cmMsg('Bitte gib der Community einen Namen.'); return; }
  const invites = [...cmDraft.invites.entries()];
  if (cmDraft.gymMode === 'new') {
    // Halle über den normalen Dialog anlegen; saveCustomScale ruft danach finishCommunityGym auf
    closeModal('communities-modal');
    openCustomScaleModal();
    pendingCommunityGym = { kind: 'create', name, invites };
    document.getElementById('custom-scale-modal-title').innerText = `Neue Halle für „${name}“`;
    return;
  }
  if (!cmDraft.gymId) { cmMsg('Bitte wähle ein Hallenprofil.'); return; }
  let failed = [];
  const done = await cmRun(async () => {
    const cid = await cmRpc('create_community', { p_name: name, p_gym_id: cmDraft.gymId });
    failed = await cmSendInvites(cid, invites);
    cmOpen.add(cid);
    cmView = { mode: 'list', cid: null };
  }, { full: true });
  if (done) cmMsg(failed.length ? `Community gegründet. Nicht eingeladen: ${failed.join(' · ')}` : `„${name}“ ist gegründet${invites.length ? ' – Einladungen sind verschickt' : ''}.`, !failed.length);
}

// Nach dem Speichern einer neuen Halle im Hallen-Dialog (siehe saveCustomScale)
export async function finishCommunityGym(gymName, pending) {
  const gymId = scales[gymName]?.db_id;
  openCommunitiesModal();
  if (!gymId) { cmMsg('Die Halle wurde gespeichert, aber nicht gefunden – bitte über „＋ Halle hinzufügen“ zuordnen.'); return; }
  let failed = [];
  const done = await cmRun(async () => {
    let cid = pending.cid;
    if (pending.kind === 'create') {
      cid = await cmRpc('create_community', { p_name: pending.name, p_gym_id: gymId });
      failed = await cmSendInvites(cid, pending.invites || []);
    } else {
      await cmRpc('community_attach_gym', { p_cid: cid, p_gym_id: gymId });
    }
    cmOpen.add(cid);
  }, { full: true });
  if (done) cmMsg(pending.kind === 'create'
    ? (failed.length ? `Community gegründet. Nicht eingeladen: ${failed.join(' · ')}` : `„${pending.name}“ ist gegründet${(pending.invites || []).length ? ' – Einladungen sind verschickt' : ''}.`)
    : `„${gymName}“ gehört jetzt zur Community.`, !failed.length);
}

export async function cmInvite(cid) {
  const invites = [...cmDraft.invites.entries()];
  if (!invites.length) { cmMsg('Bitte wähle mindestens eine Person aus.'); return; }
  let failed = [];
  const done = await cmRun(async () => {
    failed = await cmSendInvites(cid, invites);
    cmOpen.add(cid);
    cmView = { mode: 'list', cid: null };
  });
  if (done) cmMsg(failed.length ? `Nicht eingeladen: ${failed.join(' · ')}` : (invites.length === 1 ? 'Einladung verschickt.' : 'Einladungen verschickt.'), !failed.length);
}

export async function cmAddGym(cid) {
  if (cmDraft.gymMode === 'new') {
    closeModal('communities-modal');
    openCustomScaleModal();
    pendingCommunityGym = { kind: 'attach', cid };
    document.getElementById('custom-scale-modal-title').innerText = `Neue Halle für „${myCommunities.find(c => c.id === cid)?.name || 'die Community'}“`;
    return;
  }
  if (!cmDraft.gymId) { cmMsg('Bitte wähle ein Hallenprofil.'); return; }
  const gymId = cmDraft.gymId;
  await cmRun(async () => {
    await cmRpc('community_attach_gym', { p_cid: cid, p_gym_id: gymId });
    cmView = { mode: 'list', cid: null };
  }, { full: true, ok: 'Halle hinzugefügt.' });
}

// role: 'member' (keine Zusatzrechte) | 'routes' | 'admin' (Hallenrecht inkl. Routen)
export async function cmSetRole(cid, userId, role) {
  const self = userId === String(currentAuthUser?.id);
  if (self && role !== 'admin' && !await uiConfirm('Dein Hallenrecht abgeben? Danach kannst du Hallenprofil und Baumodus nicht mehr ändern, Routen weiterhin.')) return;
  cmRun(() => cmRpc('community_set_role', { p_cid: cid, p_user_id: userId, p_role: role }), { full: self });
}

export async function cmSetMembersCanInvite(cid, on) {
  if (!on && !await uiConfirm('Nur noch Personen mit Hallenrecht dürfen einladen? Links, die andere Mitglieder geteilt haben, gelten dann nicht mehr.')) { renderCommunitiesModal(); return; }
  cmRun(() => cmRpc('community_set_members_can_invite', { p_cid: cid, p_on: !!on }),
    { ok: on ? 'Alle Mitglieder dürfen jetzt einladen.' : 'Nur noch Personen mit Hallenrecht laden ein.' });
}

export async function cmRemoveMember(cid, userId) {
  const c = myCommunities.find(x => x.id === cid);
  const m = (c?.members || []).find(x => String(x.user_id) === userId);
  const pending = m?.status === 'pending';
  if (!await uiConfirm(pending ? `Einladung an ${m?.username || 'diese Person'} zurückziehen?` : `${m?.username || 'Diese Person'} aus „${c?.name || 'der Community'}“ entfernen?\n\n${m?.username || 'Die Person'} bekommt von jeder gemeinsamen Halle eine eigene Kopie mit ihrem Fortschritt. Hallen, die sie eingebracht hat, bleiben in der Community und gehen an die Person über, die sie gegründet hat.`)) return;
  cmRun(() => cmRpc('community_remove_member', { p_cid: cid, p_user_id: userId }));
}

export async function cmLeave(cid) {
  const c = myCommunities.find(x => x.id === cid);
  const alone = (c?.members || []).filter(m => m.status === 'accepted').length <= 1;
  const me = String(currentAuthUser?.id || '');
  const owner = String(c?.owner_id || c?.created_by || '') === me;
  const myGyms = (c?.gyms || []).filter(g => String(g.owner_id) === me).map(g => `„${g.name}“`);
  const q = alone
    ? `Du bist das letzte Mitglied von „${c?.name}“. Beim Verlassen wird die Community aufgelöst; die Hallen fallen an die Personen zurück, die sie eingebracht haben. Von Hallen anderer bekommst du eine eigene Kopie mit deinem Fortschritt.\n\nVerlassen?`
    : `„${c?.name}“ verlassen? Von jeder gemeinsamen Halle bekommst du eine eigene Kopie mit deinem Fortschritt.`
      + (myGyms.length ? `\n\nVon dir eingebracht: ${myGyms.join(', ')}. ${myGyms.length === 1 ? 'Sie bleibt' : 'Sie bleiben'} in der Community, damit die anderen weitermachen können, und ${myGyms.length === 1 ? 'geht' : 'gehen'} an die Person über, die sie gegründet hat. Willst du sie stattdessen mitnehmen, löse sie vorher über „Lösen“.` : '')
      + (owner ? '\n\nDu hast die Community gegründet – das geht an die Person mit Hallenrecht über, die am längsten dabei ist. Mit ⇄ neben einem Mitglied kannst du die Gründung vorher gezielt übertragen.' : '');
  if (!await uiConfirm(q)) return;
  cmRun(() => cmRpc('community_leave', { p_cid: cid }), { full: true, ok: 'Community verlassen.' });
}

export async function cmTransferOwner(cid, userId) {
  const c = myCommunities.find(x => x.id === cid);
  const m = (c?.members || []).find(x => String(x.user_id) === userId);
  if (!await uiConfirm(`Die Gründung von „${c?.name || 'der Community'}“ an ${m?.username || 'diese Person'} übertragen?\n\nSie bekommt das Hallenrecht, ist geschützt und entscheidet ab dann über das Hallenrecht der anderen. Du behältst dein Hallenrecht, kannst die Gründung aber nicht zurücknehmen.`)) return;
  cmRun(() => cmRpc('community_transfer_owner', { p_cid: cid, p_user_id: userId }), { full: true, ok: 'Gründung übertragen.' });
}

export async function cmDelete(cid) {
  const c = myCommunities.find(x => x.id === cid);
  if (!await uiConfirm(`Community „${c?.name}“ für alle Mitglieder auflösen?\n\nDie Hallen fallen an die Personen zurück, die sie eingebracht haben. Alle anderen Mitglieder bekommen von jeder Halle eine eigene Kopie mit ihrem Fortschritt.`)) return;
  cmRun(() => cmRpc('community_delete', { p_cid: cid }), { full: true, ok: 'Community aufgelöst.' });
}

export async function cmRename(cid) {
  const c = myCommunities.find(x => x.id === cid);
  const name = await uiPrompt('Neuer Name der Community:', c?.name || '');
  if (name == null || !name.trim() || name.trim() === c?.name) return;
  cmRun(() => cmRpc('community_rename', { p_cid: cid, p_name: name.trim() }), { full: true });
}

export async function cmDetachGym(cid, gymId) {
  const c = myCommunities.find(x => x.id === cid);
  const g = (c?.gyms || []).find(x => String(x.id) === String(gymId));
  if (!await uiConfirm(`„${g?.name || 'Halle'}“ aus „${c?.name}“ lösen?\n\nDie Halle fällt an die Person zurück, die sie eingebracht hat. Alle anderen Mitglieder bekommen eine eigene Kopie mit ihrem Fortschritt.`)) return;
  cmRun(() => cmRpc('community_detach_gym', { p_cid: cid, p_gym_id: gymId }), { full: true, ok: 'Halle gelöst.' });
}

export function cmOpenGym(gymId) {
  const key = partnerGymKeyById(gymId);
  if (!key) return;
  closeModal('communities-modal');
  assignPendingMapGym(key);
  initMapGymDropdown();
  populateFilterLevelDropdowns();
  switchView('map');
}

// Postfach: Community-Einladungen annehmen / ablehnen
export function renderInboxCommunityInvites() {
  const box = document.getElementById('inbox-community-list');
  if (!box) return;
  const list = pendingCommunityInvites();
  box.innerHTML = list.length ? list.map(c => `
        <div class="bg-slate-900 p-3 rounded-lg border border-slate-700 space-y-2">
          <p class="text-xs text-slate-200"><b>${escapeHtmlText(c.invited_by_name || 'Jemand')}</b> lädt dich in die Community <b>„${escapeHtmlText(c.name)}“</b> ein${communityRightsLabel(c.my_role) ? ` – mit den Rechten <span class="text-emerald-300">${communityRightsLabel(c.my_role)}</span>` : ''}.</p>
          ${(c.gyms || []).length ? `<p class="text-[11px] text-slate-400">Gemeinsame Halle${c.gyms.length > 1 ? 'n' : ''}: ${c.gyms.map(g => escapeHtmlText(g.name)).join(', ')}</p>` : ''}
          <div class="flex gap-1.5">
            <button data-on-click="respondCommunityInvite('${c.id}', true)" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-2.5 py-1 rounded text-xs transition">Annehmen</button>
            <button data-on-click="respondCommunityInvite('${c.id}', false)" class="bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold px-2.5 py-1 rounded text-xs transition">Ablehnen</button>
            ${meldenKnopfHtml('community', c.id, c.name, c.invited_by || '', c.id, 'bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold px-2.5 py-1 rounded text-xs transition')}
          </div>
        </div>`).join('')
    : '<p class="text-xs text-slate-500 py-2 text-center">Keine offenen Einladungen.</p>';
}

export async function respondCommunityInvite(cid, accept) {
  const c = myCommunities.find(x => x.id === cid);
  try {
    await cmRpc('community_respond_invite', { p_cid: cid, p_accept: accept });
  } catch (err) { alert(err.message); return; }
  await fetchAllUserDataFromSupabase();
  if (!accept) return;
  const merge = communityMergeOffers.some(o => o.community_name === c?.name);
  if (merge) { showAppToast(`Willkommen in „${c?.name || 'der Community'}“! Du hast schon eine eigene Fassung dieser Halle – im Postfach kannst du deinen Fortschritt übernehmen.`); return; }
  await communityOfferBackfill(cid, c?.name);
}

// Nach dem Beitritt (23.12.2026): schon geschaffte Routen nachtragen – ohne Session und Datum (Nachtragen-Modus)
export async function communityOfferBackfill(cid, name) {
  const gym = Object.keys(scales).find(k => scales[k]?.isCommunity && String(scales[k].communityId) === String(cid));
  const welcome = `Willkommen in „${name || 'der Community'}“!`;
  if (!gym) { showAppToast(`${welcome} Die gemeinsame Halle findest du in der Hallenkarte.`); return; }
  const go = await uiConfirm(`${welcome}\n\nHast du in „${gym}“ schon Routen geschafft? Trag sie jetzt nach – sie zählen für deinen Stand und die Pyramide, aber nicht für Sessions, Challenges und Zeiträume.`,
    { ok: 'Jetzt nachtragen', cancel: 'Später' });
  if (!go) { showAppToast('Die gemeinsame Halle findest du in der Hallenkarte. Nachtragen geht später über ⏱ in der Karte.'); return; }
  assignPendingMapGym(gym);
  initMapGymDropdown();
  switchView('map');
  setTimeout(() => startMapBackfill(), 300);
}

// Postfach: eigene Halle und Community-Halle stammen von derselben Halle – Fortschritt zusammenführen
export async function loadCommunityMergeOffers() {
  if (!currentAuthUser) { assignCommunityMergeOffers([]); return; }
  const { data, error } = await supabaseClient.rpc('community_merge_candidates');
  assignCommunityMergeOffers(error || !Array.isArray(data) ? [] : data);   // Funktion fehlt: Skript noch nicht ausgeführt
}

export const mergeOfferKey = o => `${o.own_gym_id}|${o.community_gym_id}`;

export function renderInboxCommunityMerges() {
  const wrap = document.getElementById('inbox-merge-wrap');
  const box = document.getElementById('inbox-merge-list');
  if (!wrap || !box) return;
  wrap.classList.toggle('hidden', !communityMergeOffers.length);
  const q = t => `<b>„${escapeHtmlText(t || '')}“</b>`;
  const btn = (label, onclick, primary) => `<button data-on-click="${onclick}" class="${primary ? 'bg-emerald-600 hover:bg-emerald-500 text-white' : 'bg-slate-700 hover:bg-slate-600 text-slate-300'} font-bold px-2.5 py-1 rounded text-xs transition disabled:opacity-50" ${communityMergeBusy ? 'disabled' : ''}>${label}</button>`;
  box.innerHTML = communityMergeOffers.map(o => {
    const k = escapeHtmlText(mergeOfferKey(o));
    const total = +o.entries || 0, matched = +o.matched || 0, rest = total - matched;
    const detail = !total
      ? 'In deiner Halle gibt es keine eigenen Einträge.'
      : `${matched} von ${total} deiner Einträge passen zu Routen der gemeinsamen Halle.${rest ? ` ${rest} gehören zu Routen, die es dort nicht gibt.` : ''}`;
    return `<div class="bg-slate-900 p-3 rounded-lg border border-slate-700 space-y-2">
          <p class="text-xs text-slate-200">🔗 Deine Halle ${q(o.own_name)} und ${q(o.community_gym_name)} aus der Community ${q(o.community_name)} stammen von derselben Halle.</p>
          <p class="text-[11px] text-slate-400 leading-snug">${detail} Beim Zusammenführen wandern deine Einträge, Sessions, Projekte und das Logbuch in die gemeinsame Halle; bei doppelten Einträgen gilt der bessere Status.</p>
          <div class="flex flex-wrap gap-1.5">
            ${rest
          ? btn('Zusammenführen, Rest als Archiv behalten', `mergeCommunityCopy('${k}', true)`, true) + btn('Zusammenführen, eigene Halle löschen', `mergeCommunityCopy('${k}', false)`, false)
          : btn('Zusammenführen', `mergeCommunityCopy('${k}', false)`, true)}
            ${btn('Getrennt lassen', `dismissCommunityMerge('${k}')`, false)}
          </div>
        </div>`;
  }).join('');
}

export async function mergeCommunityCopy(key, keepArchive) {
  const o = communityMergeOffers.find(x => mergeOfferKey(x) === key);
  if (!o || communityMergeBusy) return;
  const rest = (+o.entries || 0) - (+o.matched || 0);
  const q = keepArchive
    ? `„${o.own_name}“ mit „${o.community_gym_name}“ zusammenführen?\n\nPassende Einträge wandern in die gemeinsame Halle. ${rest} Einträge ohne passende Route bleiben in „${o.own_name} (Archiv)“.`
    : rest
      ? `„${o.own_name}“ mit „${o.community_gym_name}“ zusammenführen und deine Halle löschen?\n\n${rest} Einträge ohne passende Route gehen dabei verloren. Das lässt sich nicht rückgängig machen.`
      : `„${o.own_name}“ mit „${o.community_gym_name}“ zusammenführen?\n\nDeine Einträge wandern in die gemeinsame Halle, deine eigene Halle wird danach gelöscht.`;
  if (!await uiConfirm(q)) return;
  assignCommunityMergeBusy(true);
  renderInboxCommunityMerges();
  try {
    const { data: res, error } = await supabaseClient.rpc('community_merge_copy', { p_own: o.own_gym_id, p_target: o.community_gym_id, p_keep_archive: !!keepArchive });
    if (error) throw error;
    const oldName = res?.own_name || o.own_name;
    // Lokal gespeicherte Karte/Skala der eigenen Halle darf die gemeinsame Halle nicht überdecken
    const lay = mapLayouts[oldName], ext = gymExtras[oldName];
    delete mapLayouts[oldName]; delete gymExtras[oldName];
    if (res?.archive_name) { if (lay) mapLayouts[res.archive_name] = lay; if (ext) gymExtras[res.archive_name] = ext; }
    saveMapLayouts(); saveGymExtras();
    await fetchAllUserDataFromSupabase();
    // Sessions, Projekte und Logbuch hängen am Namen: auf den Namen der gemeinsamen Halle umstellen
    const target = partnerGymKeyById(o.community_gym_id);
    if (target && target !== oldName) await migrateGymName(oldName, target);
    if (target && homeGym === oldName) setHomeGym(target);
    renderAllViews();
    const n = (+res?.moved || 0) + (+res?.merged || 0);
    showAppToast(`Zusammengeführt: ${n} ${n === 1 ? 'Eintrag' : 'Einträge'} in „${target || o.community_gym_name}“${res?.archive_name ? ` · Rest in „${res.archive_name}“` : ''}.`);
  } catch (err) {
    alert(`Zusammenführen fehlgeschlagen: ${err?.message || err}`);
  } finally {
    assignCommunityMergeBusy(false);
    renderSocial();
  }
}

export async function dismissCommunityMerge(key) {
  const o = communityMergeOffers.find(x => mergeOfferKey(x) === key);
  if (!o) return;
  if (!await uiConfirm(`„${o.own_name}“ getrennt lassen?\n\nDeine Halle bleibt eigenständig. Das Angebot zum Zusammenführen erscheint danach nicht mehr.`)) return;
  const { error } = await supabaseClient.from('community_merge_dismissed')
    .insert({ user_id: currentAuthUser.id, own_gym_id: o.own_gym_id, community_gym_id: o.community_gym_id });
  if (error && !/duplicate/i.test(error.message || '')) { alert(error.message); return; }
  assignCommunityMergeOffers(communityMergeOffers.filter(x => mergeOfferKey(x) !== key));
  renderSocial();
}

// Postfach: eigene Kopie einer Community-Halle (Auflösen, Lösen, Löschen, Austreten, Entfernen)
export async function loadCommunityCopyNotices() {
  if (!currentAuthUser) { assignCommunityCopyNotices([]); return; }
  const { data, error } = await supabaseClient.from('community_gym_copies')
    .select('id, gym_id, copy_name, source_name, community_name, reason, created_at')
    .eq('user_id', currentAuthUser.id).order('created_at', { ascending: false });
  assignCommunityCopyNotices(error ? [] : (data || []));   // Tabelle fehlt: Skript noch nicht ausgeführt
}

export function renderInboxCommunityCopies() {
  const wrap = document.getElementById('inbox-copy-wrap');
  const box = document.getElementById('inbox-copy-list');
  if (!wrap || !box) return;
  wrap.classList.toggle('hidden', !communityCopyNotices.length);
  const q = t => `<b>„${escapeHtmlText(t || '')}“</b>`;
  const lead = n => ({
    dissolved: `Die Community ${q(n.community_name)} wurde aufgelöst.`,
    detached: `${q(n.source_name)} wurde aus der Community ${q(n.community_name)} gelöst.`,
    deleted: `${q(n.source_name)} wurde aus der Community ${q(n.community_name)} gelöscht.`,
    left: `Du hast die Community ${q(n.community_name)} verlassen.`,
    removed: `Du wurdest aus der Community ${q(n.community_name)} entfernt.`
  }[n.reason] || `${q(n.source_name)} ist nicht mehr Teil deiner Community.`);
  box.innerHTML = communityCopyNotices.map(n => `
        <div class="bg-slate-900 p-3 rounded-lg border border-slate-700 space-y-2">
          <p class="text-xs text-slate-200">🛟 ${lead(n)}</p>
          <p class="text-[11px] text-slate-400 leading-snug">Deine eigene Kopie ${q(n.copy_name)} mit deinem Fortschritt liegt jetzt bei deinen Hallen. Du kannst damit allein weitermachen oder eine neue Community gründen. Trittst du später einer Community mit derselben Halle bei, kannst du deinen Fortschritt dort zusammenführen.</p>
          <div class="flex gap-1.5">
            ${partnerGymKeyById(n.gym_id) ? `<button data-on-click="openCommunityCopy(${jsAttrArg(n.id)})" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-2.5 py-1 rounded text-xs transition">🗺️ Zur Halle</button>` : ''}
            <button data-on-click="dismissCommunityCopy(${jsAttrArg(n.id)})" class="bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold px-2.5 py-1 rounded text-xs transition">OK</button>
          </div>
        </div>`).join('');
}

export async function dismissCommunityCopy(id) {
  const { error } = await supabaseClient.from('community_gym_copies').delete().eq('id', id);
  if (error) { alert(error.message); return; }
  assignCommunityCopyNotices(communityCopyNotices.filter(n => String(n.id) !== String(id)));
  renderSocial();
}

export async function openCommunityCopy(id) {
  const n = communityCopyNotices.find(x => String(x.id) === String(id));
  const key = n && partnerGymKeyById(n.gym_id);
  await dismissCommunityCopy(id);
  if (!key) return;
  closeModal('friend-requests-modal');
  assignPendingMapGym(key);
  initMapGymDropdown();
  populateFilterLevelDropdowns();
  switchView('map');
}

export function openFriendsListModal() {
  renderFriendsListModal();
  document.getElementById('social-search-status')?.classList.add('hidden');   // Meldung der letzten Suche
  openModal('friends-list-modal');
}

export function renderFriendsListModal() {
  const body = document.getElementById('friends-list-body');
  if (!body) return;
  const cnt = document.getElementById('friends-list-count');
  if (cnt) cnt.innerText = localFriendsList.length ? `(${localFriendsList.length})` : '';

  if (localFriendsList.length === 0) {
    body.innerHTML = `<p class="text-xs text-slate-500 italic text-center py-8">Noch keine Freunde – lade jemanden zum Bouldern ein! 🫂</p>`;
    return;
  }
  const sorted = localFriendsList.slice().sort((a, b) => String(a.username).localeCompare(String(b.username), 'de'));
  body.innerHTML = sorted.map(f => `
        <button data-on-click="viewFriendProfile('${f.id}')" class="zeile">
          ${avatarCircle(f.avatarUrl, f.username, 'w-9 h-9 text-sm', f.id)}
          <span class="flex-1 min-w-0 text-sm font-medium text-slate-200 truncate">${escapeHtmlText(f.username)}</span>
          <span class="text-slate-500 text-sm">›</span>
        </button>
      `).join('');
}

// --- FEED: Darstellung ---
export const FEED_ICONS = { challenge_invite: '🏅', new_project: '🎯', ascend: '🏆', session: '⏱', friendship: '🫂', challenge: '🏅', goal: '🏁', community_routes: '📍', community_reset: '🏗️', community_build: '🗺️' };

// ---------- Community-Feed: Routen gesetzt, Umbau, Hallenkarte (supabase_community.sql) ----------
// Aktivität protokollieren – nur in Community-Hallen; ein Fehler blockiert nie die eigentliche Aktion,
// wird aber einmal pro Sitzung kurz angezeigt (sonst bliebe ein leerer Community-Feed unerklärt)
export let communityLogWarned = false;
export async function logCommunityActivity(gymName, type, detail = null, status = null) {
  const sc = scales[gymName];
  if (!currentAuthUser || !sc?.isCommunity || !sc.db_id) return;
  let message = null;
  try {
    const { error } = await supabaseClient.rpc('community_log_activity', { p_gym_id: sc.db_id, p_type: type, p_detail: detail, p_status: status, p_count: 1 });
    if (error) message = error.message;
  } catch (err) { message = err?.message || String(err); }
  if (!message) return;
  console.warn('Community-Feed konnte nicht aktualisiert werden:', message);
  if (!communityLogWarned) {
    communityLogWarned = true;
    showAppToast(`Community-Feed nicht aktualisiert: ${message}`, 'error');
  }
}

export async function loadCommunityFeed(render = true) {
  communityStatsCache.at = 0;   // Daten wurden neu geladen: gemeinsame Statistik beim nächsten Anzeigen frisch holen
  const ids = acceptedCommunities().map(c => c.id);
  if (!currentAuthUser || !ids.length) {
    assignCommunityFeed([]);
  } else {
    const { data, error } = await supabaseClient.from('social_feed').select('*')
      .in('community_id', ids).order('created_at', { ascending: false }).limit(80);
    if (error) console.warn('Community-Feed konnte nicht geladen werden:', error.message);
    // Name so, wie ich die Person in der Community sehe (my_communities: Deckname anonymer Personen, für Freund*innen
    // der echte Name) – der gespeicherte Text enthält den Namen zur Zeit des Eintrags
    const shown = sf => {
      const disp = sf.user_id && sf.community_id ? socAnyMember(sf.user_id)?.username : null;
      return disp && sf.username && disp !== sf.username
        ? { user: disp, text: String(sf.text || '').split(sf.username).join(disp) } : { user: sf.username, text: sf.text };
    };
    assignCommunityFeed(error ? [] : (data || []).map(sf => ({
      id: sf.id, userId: sf.user_id, ...shown(sf), type: sf.type, title: sf.title,
      date: sf.date, createdAt: sf.created_at, imageUrl: null, communityId: sf.community_id, meta: sf.meta || {}
    })));
  }
  if (render) renderSocialFeed();
}

export function setFeedMode(mode) {
  assignFeedMode(mode === 'community' ? 'community' : 'friends');
  saveStorage('boulder_feed_mode', feedMode);
  assignSocialFeedExpanded(false);
  renderSocialFeed();
}

export function feedTimeLabel(item) {
  const ts = item.createdAt ? Date.parse(item.createdAt) : NaN;
  if (Number.isFinite(ts)) {
    const rel = formatRelativeTime(ts);
    if (rel === 'heute') return new Date(ts).toLocaleTimeString((window.getLang && getLang() === 'en' ? 'en-GB' : 'de-DE'), { hour: '2-digit', minute: '2-digit' });
    return rel;
  }
  return item.date || '';
}

// Offene Challenge-Einladungen (Postfach, auch „für dich ausgewählt“) stehen zusätzlich im Freundes-Feed, nach Zeit einsortiert,
// mit Knopf „Ansehen“ (öffnet das Postfach) – 22.12.2026, vorher bekam man von einer Einladung nichts mit
export function chInviteFeedItems() {
  if (!chInboxInvites.length) return socialFeed;
  const inv = chInboxInvites.map(m => {
    const p = m.payload || {}, user = p.inviter_username || 'Jemand';
    return { id: 'chinv-' + m.id, inviteCid: m.challenge_id, userId: m.inviter_id || p.inviter_id || null, user, type: 'challenge_invite',
      text: `${user} lädt dich zur Challenge „${p.challenge_title || ''}“ ein${p.gym_name ? ` (${p.gym_name})` : ''}`, createdAt: m.created_at };
  });
  const ts = x => { const t = Date.parse(x.createdAt || x.date || ''); return Number.isFinite(t) ? t : 0; };
  return [...inv, ...socialFeed].sort((a, b) => ts(b) - ts(a));
}

export function renderSocialFeed() {
  const container = document.getElementById('social-feed-list');
  const toggleBtn = document.getElementById('social-feed-toggle');
  if (!container) return;

  // Freunde | Community: Community zeigt nur Hallen-Aktivitäten (Routen gesetzt, Umbau, Hallenkarte)
  const hasCommunities = acceptedCommunities().length > 0;
  // Community-Feed auf der Startseite entfernt (Nutzer*in 23.12.2026): nur noch Freund*innen
  const community = false && hasCommunities && feedMode === 'community';
  const sw = document.getElementById('feed-mode-switch');
  if (sw) {
    sw.classList.toggle('hidden', !hasCommunities);
    sw.classList.toggle('flex', hasCommunities);
    sw.querySelectorAll('[data-feed-mode]').forEach(b => {
      const on = (b.dataset.feedMode === 'community') === community;
      b.setAttribute('aria-selected', String(on));
      b.classList.toggle('bg-emerald-600', on);
      b.classList.toggle('text-white', on);
      b.classList.toggle('text-slate-400', !on);
    });
  }
  const ft = document.getElementById('feed-title'), fs = document.getElementById('feed-sub');
  if (ft) ft.innerText = community ? 'Was in deinen Communities passiert 🏗️' : 'Was deine Freunde gerade treiben 👀';
  if (fs) fs.innerText = community ? 'Neue Routen, Umbauten und Änderungen an den gemeinsamen Hallen' : 'Neue Projekte, Durchstiege und Sessions deiner Freunde';
  const feedItems = community ? communityFeed : chInviteFeedItems();

  if (feedItems.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-500 py-4 text-center bg-slate-800/30 border border-slate-700/40 rounded-xl">${community
      ? 'Noch keine Aktivität in deinen Communities – sobald jemand Routen setzt oder umbaut, siehst du es hier. 🌱'
      : 'Noch ruhig hier – sobald du oder deine Freunde etwas erleben, siehst du es hier. 🌱'}</p>`;
    if (toggleBtn) toggleBtn.classList.add('hidden');
    return;
  }

  const visibleItems = socialFeedExpanded ? feedItems : feedItems.slice(0, SOCIAL_FEED_PREVIEW_COUNT);

  // Aktivitäten je Tag als eigener Block (Überschrift + Abstand zum nächsten Tag)
  const isEn = window.getLang && getLang() === 'en';
  const dayKeyOf = item => {
    const ts = item.createdAt ? Date.parse(item.createdAt) : NaN;
    if (Number.isFinite(ts)) { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
    return String(item.date || '').slice(0, 10) || 'ohne-datum';
  };
  const dayLabel = key => {
    if (key === 'ohne-datum') return isEn ? 'Undated' : 'Ohne Datum';
    const d = new Date(key + 'T12:00:00');
    if (isNaN(d)) return key;
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const diff = Math.round((today - d) / 86400000);
    if (diff === 0) return isEn ? 'Today' : 'Heute';
    if (diff === 1) return isEn ? 'Yesterday' : 'Gestern';
    return d.toLocaleDateString(isEn ? 'en-GB' : 'de-DE', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
  };
  const timeOf = item => {
    const ts = item.createdAt ? Date.parse(item.createdAt) : NaN;
    return Number.isFinite(ts) ? new Date(ts).toLocaleTimeString(isEn ? 'en-GB' : 'de-DE', { hour: '2-digit', minute: '2-digit' }) : feedTimeLabel(item);
  };
  const groups = [];
  visibleItems.forEach(item => {
    const k = dayKeyOf(item);
    const last = groups[groups.length - 1];
    if (last && last.key === k) last.items.push(item); else groups.push({ key: k, items: [item] });
  });

  const itemHtml = item => {
    const icon = FEED_ICONS[item.type] || '🎯';
    const lines = String(item.text || '').split('\n').map(l => l.trim()).filter(Boolean);
    const headline = (lines[0] || item.title || '').replace(/:$/, '');
    const user = String(item.user || '');
    const textHtml = (user && headline.startsWith(user))
      ? `<b class="font-semibold text-slate-100">${escapeHtmlText(user)}</b>${escapeHtmlText(headline.slice(user.length))}`
      : escapeHtmlText(headline);
    const own = currentAuthUser && String(item.userId) === String(currentAuthUser.id);

    return `
          <div class="flex items-center gap-2.5 bg-slate-800/40 border border-slate-700/40 rounded-xl pl-2.5 pr-2 py-2">
            ${item.userId ? socRoboHtml(item.userId, 28) : avatarCircle(null, user, 'w-7 h-7 text-[11px]')}
            <p class="flex-1 min-w-0 text-xs text-slate-400 leading-snug line-clamp-2"><span class="mr-1">${icon}</span>${textHtml}</p>
            <span class="text-[10px] text-slate-500 flex-shrink-0 tabular-nums">${escapeHtmlText(timeOf(item))}</span>
            ${safeImageUrl(item.imageUrl) ? `<img src="${escapeHtmlText(safeImageUrl(item.imageUrl))}" alt="Routenbild" data-on-click="openImageViewerModalDirect(${jsAttrArg(safeImageUrl(item.imageUrl))})" class="w-8 h-8 object-cover rounded-md border border-slate-700 cursor-pointer flex-shrink-0 hover:opacity-80 transition">` : ''}
            ${item.inviteCid ? `<button data-on-click="openModal('friend-requests-modal')" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-2 py-1 rounded-md text-[11px] transition flex-shrink-0">Ansehen</button>` : ''}
            ${own ? `<button data-on-click="deleteSocialFeedEntry('${item.id}')" class="text-slate-600 hover:text-red-400 px-1 text-xs transition flex-shrink-0" title="Beitrag entfernen">✕</button>` : ''}
          </div>
        `;
  };

  container.innerHTML = `<div class="space-y-5">${groups.map(g => `
        <div class="space-y-1.5">
          <p class="px-1 text-[10px] uppercase tracking-wide font-semibold text-slate-500">${escapeHtmlText(dayLabel(g.key))}</p>
          ${g.items.map(itemHtml).join('')}
        </div>`).join('')}</div>`;

  if (toggleBtn) {
    const hiddenCount = feedItems.length - SOCIAL_FEED_PREVIEW_COUNT;
    if (hiddenCount > 0) {
      toggleBtn.classList.remove('hidden');
      toggleBtn.innerText = socialFeedExpanded ? 'Weniger anzeigen ↑' : `Mehr anzeigen (${hiddenCount} weitere) ↓`;
    } else {
      toggleBtn.classList.add('hidden');
    }
  }
}

// --- FEED: Meldungen aus den Hallen-Aktivitäten erzeugen ---
// true = ein „Top“ wird nur gemeldet, wenn die Route vorher als Projekt markiert war
export const FEED_TOP_ONLY_PROJECTS = true;

export function feedSectorPhrase(route) {
  const sector = String(route?.sectorName || '').trim();
  if (sector) return /^sektor\b/i.test(sector) ? `im ${sector}` : `im Sektor ${sector}`;
  return route?.gymName ? `in der Halle ${route.gymName}` : 'in der Halle';
}

export async function postFeedEvent(type, title, text, dateStr) {
  if (!currentAuthUser) return;
  const p = privacySettings || {};
  if (p.allOff) return;
  if ((type === 'new_project' || type === 'ascend') && p.shareProjects === false) return;
  if (type === 'session' && p.shareSessions === false) return;
  if (type === 'goal' && p.shareGoals !== true) return;   // erreichte Ziele nur mit ausdrücklicher Freigabe
  try {
    await ensureProfileExists(currentAuthUser);
    const { error } = await supabaseClient.from('social_feed').insert({
      user_id: currentAuthUser.id,
      username: getActiveUserName(),
      type,
      title,
      text,
      date: dateStr || todayLocalIso()
    });
    if (error) console.warn('Feed-Eintrag konnte nicht gespeichert werden:', error.message);
  } catch (e) {
    console.warn('Feed-Eintrag fehlgeschlagen:', e);
  }
}

export async function postRouteFeedEvents(route, prevStatus, status) {
  if (!route || prevStatus === status) return;
  const isTop = st => st === 'topped' || st === 'flashed';
  const me = getActiveUserName();
  const where = feedSectorPhrase(route);

  if (status === 'project') {
    await postFeedEvent('new_project', 'Neues Projekt', `${me} hat ein neues Projekt ${where} angelegt!`);
  } else if (isTop(status) && !isTop(prevStatus) && (!FEED_TOP_ONLY_PROJECTS || prevStatus === 'project')) {
    await postFeedEvent('ascend', 'Durchstieg', `${me} hat ein Projekt ${where} ${status === 'flashed' ? 'als Flash-Begehung durchstiegen' : 'durchstiegen'}!`);
  }
}

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
export function cmSetGymMode(mode) { cmDraft.gymMode = mode; renderCommunitiesModal(); }
export function cmSetDraftGym(gymId) { cmDraft.gymId = gymId; }
export function cmSetDraftName(name) { cmDraft.name = name; }
export function cmSetOpen(id, open) { if (open) cmOpen.add(id); else cmOpen.delete(id); }

// ---------- Setzer: Zustand, den andere Module neu setzen (importierte Variablen sind dort schreibgeschützt) ----------
export function assignPendingCommunityGym(v) { pendingCommunityGym = v; }
