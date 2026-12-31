/* Boulderlytics – Freund*innen, Freundesprofil, Avatare.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './anmeldung.js'; // Ladereihenfolge: dieses Modul läuft direkt nach anmeldung.js
import { supabaseClient } from './supabase-start.js';
import { activeFriendData, alleZeilen, assignActiveFriendData, assignFpStatsGym, assignFpStatsSub, assignMyAvatarUrl,
  assignPendingRequests, assignSocialFeed, chInboxInvites, communityCopyNotices, communityMergeOffers,
  currentAuthUser, ensureProfileExists, fpStatsGym, fpStatsSub, friendsCount, gradKurz, gymSharesIn, holdColorBg,
  holdColorIsLight, localFriendsList, myAvatarUrl, pendingRequests, routeIsClimb, saveStorage, socialFeed,
  todayLocalIso, uiLocale } from './kern.js';
import { loadFriendsAndSocialFeed } from './sync.js';
import { parseLevelNumber } from './karte-bau.js';
import { escapeHtmlText, safeImageUrl } from './routen.js';
import { adChunks } from './konto.js';
import { closeModal, getActiveUserName, openAuthModal, openModal } from './anmeldung.js';
import { acceptedCommunities, openFriendsListModal, pendingCommunityInvites, renderFriendsListModal,
  renderInboxCommunityCopies, renderInboxCommunityInvites, renderInboxCommunityMerges,
  renderSocialFeed } from './community.js';
import { renderHome } from './startseite.js';
import { renderInboxGymShares } from './logbuch-hallen.js';
import { STAT_GOLD, dayStartMs, isTopStatus, routeCountsInStats, routeLabel, routeStatusOf, statEmpty, statKpiGrid,
  statKpiTile, statRankRows, statSection, statsSinceFor } from './statistik-basis.js';
import { renderInboxChallengeInvites } from './challenges.js';
import { roboterSvg, roboterZufall } from './roboter.js';
import { SOC, renderSocialDrawer, socFriendNowHtml, socFriendRequestsHtml, socRobotOf, socSaveSettings,
  socTriesText } from './social.js';
import { rsRenderPostfach, rsUngelesen } from './route-senden.js';
import { openMelden } from './melden.js';
// ---------- Ende Importe ----------

// --- SOCIAL & FREUNDE ---
export async function searchAndAddFriend(inputId = 'add-friend-input', statusId = 'social-search-status') {
  const statusEl = document.getElementById(statusId);
  const input = document.getElementById(inputId);
  const searchUsername = input.value.trim();

  statusEl.classList.add('hidden');
  if (!searchUsername) return;

  if (!currentAuthUser) {
    alert("Bitte melde dich an, um Freundschaftsanfragen zu versenden.");
    openAuthModal('login');
    return;
  }

  statusEl.innerText = `🔍 Suche nach "${searchUsername}"...`;
  statusEl.classList.remove('hidden');

  // RPC friend_search (SQL 17z) findet anonyme Community-Mitglieder nicht; ohne das Update wie bisher direkt suchen
  let { data: profiles, error } = await supabaseClient.rpc('friend_search', { p_name: searchUsername });
  if (error && /does not exist|schema cache|could not find/i.test(error.message || '')) {
    ({ data: profiles, error } = await supabaseClient
      .from('profiles')
      .select('id, username, privacy_settings')
      .ilike('username', searchUsername.replace(/[\\%_]/g, '\\$&')));   // exakt, ohne Platzhalter-Wirkung
  } else if (!error) {
    profiles = (profiles || []).map(p => ({ id: p.id, username: p.username, privacy_settings: { disableRequests: !!p.disable_requests } }));
  }

  if (error || !profiles || profiles.length === 0) {
    statusEl.innerText = `❌ Nutzer*in "${searchUsername}" existiert nicht.`;
    return;
  }

  const targetUser = profiles[0];
  if (targetUser.id === currentAuthUser.id) {
    statusEl.innerText = `⚠️ Du kannst dir nicht selbst eine Anfrage senden.`;
    return;
  }

  const targetPrivacy = targetUser.privacy_settings || {};
  if (targetPrivacy.disableRequests) {
    statusEl.innerText = `🚫 Nutzer*in "${targetUser.username}" hat Freundesanfragen deaktiviert.`;
    return;
  }

  if (localFriendsList.some(f => f.id === targetUser.id)) {
    statusEl.innerText = `⚠️ Du bist bereits mit ${targetUser.username} befreundet.`;
    return;
  }

  const { data: existingReq } = await supabaseClient
    .from('friend_requests')
    .select('id, status')
    .or(`and(sender_id.eq.${currentAuthUser.id},receiver_id.eq.${targetUser.id}),and(sender_id.eq.${targetUser.id},receiver_id.eq.${currentAuthUser.id})`);

  if (existingReq && existingReq.length > 0) {
    statusEl.innerText = `ℹ Es liegt bereits eine Anfrage oder Verbindung mit ${targetUser.username} vor.`;
    return;
  }

  const { error: reqErr } = await supabaseClient.from('friend_requests').insert({
    sender_id: currentAuthUser.id,
    receiver_id: targetUser.id,
    status: 'pending'
  });

  if (reqErr) {
    statusEl.innerText = `❌ Fehler beim Senden der Anfrage: ${reqErr.message}`;
    return;
  }

  statusEl.innerText = `✉️️ Freundschaftsanfrage an "${targetUser.username}" gesendet!`;
  input.value = '';
  await loadFriendsAndSocialFeed();
}

export async function acceptFriendRequest(reqId) {
  if (currentAuthUser) {
    const req = pendingRequests.find(r => r.id === reqId);
    const { error } = await supabaseClient
      .from('friend_requests')
      .update({ status: 'accepted' })
      .eq('id', reqId);

    if (error) {
      alert("Fehler beim Annehmen der Anfrage: " + error.message);
      return;
    }

    if (req) {
      const myName = getActiveUserName();
      const todayStr = todayLocalIso();
      await supabaseClient.from('social_feed').insert({
        user_id: currentAuthUser.id,
        username: myName,
        type: 'friendship',
        title: 'Neue Verbindung',
        text: `${myName} und ${req.senderUsername} sind jetzt miteinander vernetzt.`,
        date: todayStr
      });
    }
    await loadFriendsAndSocialFeed();
  } else {
    assignPendingRequests(pendingRequests.filter(r => r.id !== reqId));
    saveStorage('boulder_pending_requests', pendingRequests);
    renderSocial();
  }
}

export async function declineFriendRequest(reqId) {
  if (currentAuthUser) {
    const { error } = await supabaseClient
      .from('friend_requests')
      .delete()
      .eq('id', reqId);

    if (error) {
      alert("Fehler beim Ablehnen der Anfrage: " + error.message);
      return;
    }
    await loadFriendsAndSocialFeed();
  } else {
    assignPendingRequests(pendingRequests.filter(r => r.id !== reqId));
    saveStorage('boulder_pending_requests', pendingRequests);
    renderSocial();
  }
}

export async function deleteSocialFeedEntry(feedId) {
  if (!await uiConfirm('Möchtest du diesen Beitrag aus dem Feed entfernen?')) return;

  if (currentAuthUser) {
    const { error } = await supabaseClient.from('social_feed').delete().eq('id', feedId);
    if (error) {
      alert("Fehler beim Entfernen des Feed-Eintrags: " + error.message);
      return;
    }
    await loadFriendsAndSocialFeed();
  } else {
    assignSocialFeed(socialFeed.filter(item => item.id !== feedId && item.id !== Number(feedId)));
    renderSocialFeed();
  }
}

// --- FREUNDESPROFIL ANSICHT (READ-ONLY): Projekte + Statistiken ---
export const FP_LOCK = `<p class="text-xs text-slate-500 py-8 text-center italic">🔒 Dieser Bereich wurde vom Mitglied als privat markiert.</p>`;

export function fpIsHidden(key) {
  const p = activeFriendData.privacy || {};
  return !!p.allOff || p[key] === false;
}

// Routen fürs Freundesprofil: alle aus den eigenen Hallen der Person + jede Route, an der sie selbst etwas eingetragen hat.
// Letzteres holt auch gemeinsame Community- und Partnerhallen, die ihr nicht gehören – vorher fehlten die ganz und das Profil
// zeigte 0 Durchstiege (25.12.2026). Was man davon lesen darf, entscheidet die Datenbank (friend_shares, eigene Mitgliedschaft).
// `eintraege` kommt aus friend_profile (SQL 17zu, ohne Kommentar und Sterne); ohne die Funktion wird wie früher direkt gelesen.
export async function fetchFriendRoutes(friendId, eintraege = null) {
  const routenVon = (feld, ids, spalten) => Promise.all(adChunks(ids).map(teil =>
    alleZeilen(() => supabaseClient.from('gym_map_routes').select(spalten).in(feld, teil)))).then(l => l.flatMap(x => x.data || []));
  const [{ data: gyms }, acts] = await Promise.all([
    supabaseClient.from('gyms').select('id, name').eq('user_id', friendId),
    eintraege
      ? routenVon('id', eintraege.map(a => a.route_id), '*, gyms(name)').then(l => {
        const r = new Map(l.map(x => [String(x.id), x]));
        return eintraege.map(a => ({ ...a, gym_map_routes: r.get(String(a.route_id)) || null }));
      })
      : supabaseClient.from('map_route_interactions').select('*, gym_map_routes(*, gyms(name))').eq('user_id', friendId).then(x => x.data)
  ]);
  const gymName = new Map((gyms || []).map(g => [String(g.id), g.name]));
  const own = gymName.size ? await routenVon('gym_id', gyms.map(g => g.id), '*') : [];
  const rows = new Map(own.map(r => [String(r.id), r])), mine = new Map();
  (acts || []).forEach(a => {
    const r = a.gym_map_routes;
    if (!r) return;   // Route für uns nicht lesbar (Halle, in der wir nicht sind)
    mine.set(String(r.id), a);
    rows.set(String(r.id), r);
    if (!gymName.has(String(r.gym_id)) && r.gyms?.name) gymName.set(String(r.gym_id), r.gyms.name);
  });
  return [...rows.values()].map(r => {
    const i = mine.get(String(r.id)) || {};
    return {
      id: r.id,
      gymName: gymName.get(String(r.gym_id)) || 'Halle',
      sectorName: r.sector_name,
      grade: r.grade,
      holdColor: r.hold_color,
      name: r.name,
      styles: r.styles || [],
      holdTypes: r.hold_types || [],
      incline: r.incline || null,
      archived: !!r.archived_at,
      archivedAt: r.archived_at || null,
      setDate: r.set_date ? String(r.set_date).slice(0, 10) : null,
      createdAt: r.created_at || null,
      climb: r.climb_data || null,   // Kletterroute (Seil) – in der Freundes-Statistik getrennt von Bouldern
      interaction: {
        status: i.status || 'open',
        attempts: i.attempts ?? null,
        projectAt: i.project_started_at ?? null,
        toppedAt: i.topped_at ?? null,
        updatedAt: i.updated_at || i.created_at || null,
        hiddenInStats: !!i.hidden_in_stats
      }
    };
  });
}

export async function fetchFriendSessions(friendId) {
  const query = cols => supabaseClient.from('sessions').select(cols).eq('user_id', friendId);
  let { data, error } = await query('id, gym, date, time, duration_minutes, hidden_in_stats');
  if (error) ({ data, error } = await query('id, gym, date, time, duration_minutes'));   // Spalte hidden_in_stats noch nicht angelegt
  return error || !data ? [] : data;
}

// Kontakt entfernen (aus dem Profil-Fenster): löscht die Freundschaft in beide Richtungen, ohne Benachrichtigung.
// Braucht supabase/basis/supabase_friend_remove.sql
export async function removeFriendFromProfile() {
  const f = activeFriendData;
  if (!f || !f.id || !currentAuthUser) return;
  const en = window.getLang && getLang() === 'en';
  const msg = en
    ? `Remove ${f.username} from your contacts?\n\nYou will no longer see each other's projects and activity. ${f.username} won't be notified – you can connect again at any time.`
    : `${f.username} aus deinen Kontakten entfernen?\n\nIhr seht dann eure Projekte und Aktivitäten nicht mehr gegenseitig. ${f.username} wird nicht benachrichtigt – vernetzen könnt ihr euch jederzeit wieder.`;
  if (!await uiConfirm(msg)) return;
  const { error } = await supabaseClient.rpc('remove_friend', { p_friend: f.id });
  if (error) {
    console.error('Kontakt entfernen:', error);
    alert('Der Kontakt konnte nicht entfernt werden. Bitte versuche es später erneut.');
    return;
  }
  closeModal('friend-profile-modal');
  await loadFriendsAndSocialFeed();
}

export function fpMelden() {
  if (activeFriendData?.id) openMelden('user', activeFriendData.id, activeFriendData.username);
}

export async function viewFriendProfile(friendId, friendUsername) {
  const f = localFriendsList.find(x => String(x.id) === String(friendId)) || {};
  const name = friendUsername || f.username || 'Freund*in';
  const mine = { id: friendId, username: name, avatar: f.avatarUrl || null, privacy: {}, routes: [], sessions: [], gyms: [] };
  assignActiveFriendData(mine);
  assignFpStatsSub('sessions');
  assignFpStatsGym('ALL');

  document.getElementById('friend-profile-name').innerText = name;
  document.getElementById('friend-profile-avatar').innerHTML = avatarInnerHtml(f.avatarUrl, name, friendId);
  document.getElementById('fp-remove-wrap').classList.toggle('hidden', !currentAuthUser);
  document.getElementById('fp-remove-btn').classList.toggle('hidden', !f.id);
  switchFriendProfileTab('projects', true);
  const loading = (t) => `<p class="text-xs text-slate-400 py-8 text-center">${t}</p>`;
  document.getElementById('fp-tab-content-projects').innerHTML = loading('Lade Projekte...');
  document.getElementById('fp-tab-content-stats').innerHTML = loading('Lade Statistiken...');
  document.getElementById('fp-tab-content-now').innerHTML = loading('Lade…');
  openModal('friend-profile-modal');
  if (currentAuthUser) loadFriendNow(mine);

  if (!currentAuthUser) {
    document.getElementById('fp-tab-content-projects').innerHTML = loading('Bitte melde dich an, um Profildaten einzusehen.');
    return;
  }

  try {
    const { data: fp, error: fpFehler } = await supabaseClient.rpc('friend_profile', { p_friend: friendId });
    const alteDb = !!fpFehler && /does not exist|schema cache|could not find/i.test(fpFehler.message || '');   // SQL 17zu fehlt noch
    if (fpFehler && !alteDb) throw fpFehler;
    const schalter = alteDb
      ? (await supabaseClient.from('profiles').select('privacy_settings').eq('id', friendId).maybeSingle()).data?.privacy_settings
      : fp?.privacy || { allOff: true };   // nicht (mehr) befreundet: nichts zeigen
    mine.privacy = { allOff: false, shareProjects: true, shareStats: true, ...(schalter || {}) };

    const needProjects = !fpIsHidden('shareProjects');
    const needStats = !fpIsHidden('shareStats');
    const [routes, sess] = await Promise.all([
      (needProjects || needStats) ? fetchFriendRoutes(friendId, fp?.activities) : Promise.resolve([]),
      !needStats ? Promise.resolve([]) : fp ? Promise.resolve(fp.sessions || []) : fetchFriendSessions(friendId)
    ]);
    if (activeFriendData !== mine) return; // zwischenzeitlich anderes Profil geöffnet

    // Was die Person aus ihrer Statistik ausgeblendet bzw. per Aktivitätsreset hinter sich gelassen hat, bleibt auch hier verborgen
    const since = gym => statsSinceFor(gym, mine.privacy);
    mine.routes = routes.filter(r => routeCountsInStats(r, mine.privacy));
    mine.sessions = sess.filter(s => !s.hidden_in_stats && (!since(s.gym) || Date.parse(`${s.date}T12:00:00`) >= dayStartMs(since(s.gym))));
    mine.gyms = [...new Set([...routes.map(r => r.gymName), ...sess.map(s => s.gym)].filter(Boolean))];

    renderFriendProjects();
    renderFriendStats();
  } catch (err) {
    console.error("Fehler beim Laden des Freundesprofils:", err);
    if (activeFriendData !== mine) return;
    ['projects', 'stats'].forEach(t => { document.getElementById(`fp-tab-content-${t}`).innerHTML = loading('Profil konnte nicht geladen werden.'); });
  }
}

// Reiter „Aktuell“ (SQL 17zb): Heute da, Profilangaben, Durchstiege der letzten 14 Tage – nur Freigegebenes.
// Hat die Person etwas davon geteilt und hat man noch keinen Reiter gewählt, öffnet das Profil direkt dort.
export async function loadFriendNow(mine) {
  const box = document.getElementById('fp-tab-content-now');
  const { data, error } = await supabaseClient.rpc('friend_activity', { p_friend: mine.id });
  if (activeFriendData !== mine || !box) return;
  if (error) { box.innerHTML = `<p class="text-xs text-slate-400 py-8 text-center">${/does not exist|schema cache|could not find/i.test(error.message || '') ? 'Dafür fehlt noch ein Datenbank-Update (SQL 17zb).' : 'Konnte nicht geladen werden.'}</p>`; return; }
  box.innerHTML = socFriendNowHtml(data);
  const has = data && (data.here || data.profile?.bio || data.profile?.instagram || (data.items || []).length);
  if (has && !mine.tabChosen) switchFriendProfileTab('now', true);
}
export function switchFriendProfileTab(tab, auto = false) {
  if (!auto && activeFriendData) activeFriendData.tabChosen = true;
  const on = 'flex-1 px-3 py-2 rounded-lg bg-emerald-600 text-white transition';
  const off = 'flex-1 px-3 py-2 rounded-lg text-slate-400 hover:text-slate-200 transition';
  ['now', 'projects', 'stats'].forEach(t => {
    document.getElementById(`fp-tab-content-${t}`).classList.toggle('hidden', t !== tab);
    const btn = document.getElementById(`fp-tab-btn-${t}`);
    if (btn) btn.className = t === tab ? on : off;
  });
}

// ---------- Projekte (aktiv / abgeschlossen) ----------
export function fpProjectRecords() {
  const out = [];
  activeFriendData.routes.forEach(r => {
    const i = r.interaction || {};
    const st = i.status || 'open';
    const pAt = i.projectAt ? Date.parse(i.projectAt) : 0;
    const tAt = i.toppedAt ? Date.parse(i.toppedAt) : 0;
    const attempts = i.attempts > 0 ? i.attempts : null;
    if (st === 'project' && !r.archived) {
      out.push({ r, kind: 'active', start: pAt, end: 0, attempts, days: pAt ? Math.max(1, Math.ceil((Date.now() - pAt) / 86400000)) : null });
    } else if (isTopStatus(st) && pAt) {
      out.push({ r, kind: 'done', start: pAt, end: tAt, attempts, days: tAt ? Math.max(1, Math.ceil((tAt - pAt) / 86400000)) : null });
    }
  });
  return out;
}

export function fpProjectRow(x) {
  const r = x.r;
  const colorHex = holdColorBg(r.holdColor);
  const isLight = holdColorIsLight(r.holdColor);
  const cleanGrade = r.grade ? gradKurz(r.grade) : '?';
  const where = [r.gymName, r.sectorName].filter(Boolean).join(' • ');
  const daysTxt = x.days == null ? '' : x.kind === 'active' ? (x.days === 1 ? 'seit 1 Tag' : `seit ${x.days} Tagen`) : (x.days === 1 ? '1 Tag' : `${x.days} Tage`);
  const meta = [daysTxt, x.attempts != null ? socTriesText(x.attempts) : ''].filter(Boolean);
  return `<div class="flex items-center gap-3 py-2.5">
        <span class="w-8 h-8 rounded-full border-2 flex items-center justify-center font-bold text-[11px] flex-shrink-0" style="background:${colorHex};border-color:${isLight ? '#1c1c1e' : '#ffffff'};color:${isLight ? '#1c1c1e' : '#ffffff'}">${escapeHtmlText(cleanGrade)}</span>
        <span class="flex-1 min-w-0">
          <span class="block text-xs font-semibold text-slate-200 truncate">${escapeHtmlText(routeLabel(r))}</span>
          <span class="block text-[10px] text-slate-500 truncate">${escapeHtmlText(where)}</span>
        </span>
        ${meta.length ? `<span class="text-[10px] text-slate-400 text-right flex-shrink-0">${meta.map(t => `<span class="block">${t}</span>`).join('')}</span>` : ''}
      </div>`;
}

export function renderFriendProjects() {
  const c = document.getElementById('fp-tab-content-projects');
  if (fpIsHidden('shareProjects')) { c.innerHTML = FP_LOCK; return; }

  const recs = fpProjectRecords();
  const active = recs.filter(x => x.kind === 'active').sort((a, b) => (b.start || 0) - (a.start || 0));
  const done = recs.filter(x => x.kind === 'done').sort((a, b) => (b.end || b.start || 0) - (a.end || a.start || 0));
  const list = (arr, empty) => arr.length
    ? `<div class="zeilen">${arr.map(fpProjectRow).join('')}</div>`
    : `<p class="text-xs text-slate-500 italic">${empty}</p>`;

  // Überschrift mit Anzahl + Zeilen, ohne Zahlen-Kacheln und Kästen (25.12.2026) – wie der Reiter „Aktuell“
  const teil = (titel, arr, empty) => `<section><h4 class="flex items-center gap-1.5 pb-1 text-sm font-bold text-slate-100"><span>${titel}</span><span class="font-medium text-slate-500">${arr.length}</span></h4>${list(arr, empty)}</section>`;
  c.innerHTML = teil('🎯 Aktive Projekte', active, 'Aktuell keine aktiven Projekte.')
    + `<div class="border-t konto-linie pt-4">${teil('🏆 Abgeschlossene Projekte', done, 'Noch kein Projekt abgeschlossen.')}</div>`;
}

// ---------- Statistiken (Sessions · Routen · Halle) ----------
export function fpFilteredRoutes() {
  return activeFriendData.routes.filter(r => fpStatsGym === 'ALL' || r.gymName === fpStatsGym);
}
export function fpFilteredSessions() {
  return activeFriendData.sessions.filter(s => fpStatsGym === 'ALL' || s.gym === fpStatsGym);
}
export function setFriendStatsSub(k) { assignFpStatsSub(k); renderFriendStats(); }
export function setFriendStatsGym(g) { assignFpStatsGym(g); renderFriendStats(); }

export function renderFriendStats() {
  const c = document.getElementById('fp-tab-content-stats');
  if (fpIsHidden('shareStats')) { c.innerHTML = FP_LOCK; return; }
  if (fpStatsSub !== 'sessions') assignFpStatsSub('routes');   // früherer Reiter „Halle“ ist in „Routen“ aufgegangen

  const subs = [['sessions', '⏱ Sessions'], ['routes', '🧭 Routen']];
  const pills = `<div class="flex gap-1 bg-slate-900/60 border border-slate-700/60 rounded-xl p-1 text-xs font-semibold">${subs.map(([k, l]) =>
    `<button data-on-click="setFriendStatsSub('${k}')" class="flex-1 px-2 py-1.5 rounded-lg transition ${fpStatsSub === k ? 'seg-an' : 'text-slate-400 hover:text-slate-200'}">${l}</button>`).join('')}</div>`;

  const gyms = activeFriendData.gyms || [];
  const gymSel = gyms.length > 1
    ? `<select data-on-change="setFriendStatsGym(this.value)" class="bg-slate-800 border border-slate-700/60 text-xs rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500">
             <option value="ALL">Alle Hallen</option>${gyms.map(g => `<option value="${escapeHtmlText(g)}" ${g === fpStatsGym ? 'selected' : ''}>${escapeHtmlText(g)}</option>`).join('')}
           </select>`
    : '';

  const body = fpStatsSub === 'sessions' ? fpStatsSessionsHtml() : fpStatsRoutesHtml();
  c.innerHTML = pills + gymSel + body;
}

// Statistik-Analyse 19.12.2026: Freundesprofil auf wenige robuste Werte reduziert. Häufigkeit über die letzten
// 12 Wochen (vorher ab der allerersten Session – lange Pausen drückten den Wert), Ø Dauer nur über Sessions mit Dauer.
export const FP_FREQ_WEEKS = 12;
export function fpStatsSessionsHtml() {
  const list = fpFilteredSessions();
  if (list.length === 0) return statEmpty('Noch keine Sessions eingetragen.');

  const durs = list.map(s => parseInt(s.duration_minutes, 10) || 0).filter(m => m > 0);
  const totalMin = durs.reduce((a, b) => a + b, 0);
  const since = Date.now() - FP_FREQ_WEEKS * 7 * 86400000;
  const recent = list.filter(s => Date.parse(`${s.date}T12:00:00`) >= since).length;
  const de1 = v => v.toLocaleString(uiLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const kpis = statKpiGrid([
    statKpiTile('Sessions', list.length, 'insgesamt'),
    statKpiTile('Häufigkeit', `${de1(recent / FP_FREQ_WEEKS)}×`, `pro Woche (letzte ${FP_FREQ_WEEKS} Wochen)`),
    statKpiTile('Ø Dauer', durs.length ? `${Math.round(totalMin / durs.length)} Min` : '–', 'pro Session'),
    statKpiTile('Gesamtzeit', durs.length ? `${de1(totalMin / 60)} h` : '–', 'an der Wand')
  ]);

  let gymHtml = '';
  if (fpStatsGym === 'ALL') {
    const byGym = {};
    list.forEach(s => { const g = s.gym || 'Ohne Halle'; byGym[g] = (byGym[g] || 0) + 1; });
    const gymEntries = Object.keys(byGym).map(g => ({ label: g, value: byGym[g], highlight: 0 })).sort((a, b) => b.value - a.value);
    if (gymEntries.length > 1) gymHtml = statSection('Hallen', 'Verteilung der Sessions', statRankRows(gymEntries, list.length));
  }
  return kpis + gymHtml;
}

// Routen: Durchstiege, Flash-Begehungen, laufende Projekte; je Halle höchster Grad und Durchstiege je Grad
// (Level sind je Halle definiert und werden deshalb nicht über Hallen hinweg gemischt)
export function fpStatsRoutesHtml() {
  const all = fpFilteredRoutes();
  if (all.length === 0) return statEmpty('Noch keine Routen eingetragen.');
  const tops = all.filter(r => isTopStatus(routeStatusOf(r)));
  const isFlash = r => routeStatusOf(r) === 'flashed';
  const flashes = tops.filter(isFlash).length;
  const projects = all.filter(r => routeStatusOf(r) === 'project' && !r.archivedAt).length;
  const kpis = statKpiGrid([
    statKpiTile('Durchstiege', tops.length, 'insgesamt'),
    statKpiTile('Flash-Begehungen', flashes, tops.length ? `von ${tops.length} Durchstiegen` : 'noch keine Durchstiege'),
    statKpiTile('Projekte', projects, 'laufend')
  ]);
  if (!tops.length) return kpis + statEmpty('Noch keine Durchstiege.');

  const byGym = new Map();
  tops.filter(r => !routeIsClimb(r) && parseLevelNumber(r.grade) > 0).forEach(r => {
    const g = r.gymName || 'Halle';
    if (!byGym.has(g)) byGym.set(g, []);
    byGym.get(g).push(r);
  });
  const climbTops = tops.filter(routeIsClimb).length;
  const cards = [...byGym].sort((a, b) => b[1].length - a[1].length).map(([gym, list]) => {
    const per = new Map();
    list.forEach(r => {
      const n = parseLevelNumber(r.grade), o = per.get(n) || { grade: r.grade, tops: 0, fl: 0 };
      o.tops++; if (isFlash(r)) o.fl++;
      per.set(n, o);
    });
    const rows = [...per].sort((a, b) => b[0] - a[0]).map(([, o]) => o);   // schwerster Grad oben
    const max = Math.max(1, ...rows.map(o => o.tops));
    const bars = `<div class="space-y-1.5">${rows.map(o => `<div class="flex items-center gap-2 text-[11px]">
            <span class="w-16 flex-shrink-0 truncate text-slate-300">${escapeHtmlText(o.grade)}</span>
            <div class="relative flex-1 h-2.5 rounded-full bg-slate-700/40 overflow-hidden">
              <div class="absolute inset-y-0 left-0 rounded-full" style="width:${(o.tops / max * 100).toFixed(1)}%;background:var(--top)"></div>
              <div class="absolute inset-y-0 left-0 rounded-full" style="width:${(o.fl / max * 100).toFixed(1)}%;background:${STAT_GOLD}"></div>
            </div>
            <span class="w-14 flex-shrink-0 text-right tabular-nums"><b class="text-slate-100">${o.tops}</b>${o.fl ? `<span class="text-gold"> ⚡${o.fl}</span>` : ''}</span>
          </div>`).join('')}</div>`;
    return statSection(escapeHtmlText(gym), `Höchster Grad: <b class="top-farbe">${escapeHtmlText(rows[0].grade)}</b> · Durchstiege je Grad (⚡ = Flash-Begehung)`, bars);
  });
  const climbNote = climbTops ? `<p class="text-[11px] text-slate-500">🧗 Dazu ${climbTops} durchstiegene Kletterroute${climbTops === 1 ? '' : 'n'}.</p>` : '';
  return kpis + cards.join('') + climbNote;
}

export const inboxCount = () => pendingRequests.length + chInboxInvites.length + gymSharesIn.length + pendingCommunityInvites().length + communityCopyNotices.length + communityMergeOffers.length + rsUngelesen().length;

// Eingang zum Freunde-Fenster (Liste, Suche, Einladungslink, Postfach) – im Social Tab und unter „Mein Konto“. Letzteres, weil
// es den Social Tab nur in Community-Hallen gibt und man zum Gründen einer Community erst Freund*innen braucht (25.12.2026)
export function freundeZeileHtml(mitZahl = true) {
  const n = inboxCount();
  return `<button type="button" data-on-click="freundeOeffnen()" class="zeile text-sm text-slate-200" title="Alle Freunde anzeigen">
      <span>👤</span><span class="flex-1 text-left">Freunde <span data-friends-count class="text-slate-500">${friendsCount}</span></span>${mitZahl ? `<span data-inbox-badge title="Offene Anfragen" class="${n ? '' : 'hidden '}zahl-punkt bg-emerald-500 text-slate-900 font-bold text-[10px]">${n}</span>` : ''}<span class="text-slate-500">›</span>
    </button>`;
}
export function freundeOeffnen() {
  closeModal('communities-modal');
  closeModal('account-modal');
  openFriendsListModal();
}
export function postfachZeileHtml() {
  const n = inboxCount();
  return `<button type="button" data-on-click="postfachOeffnen()" class="zeile text-sm text-slate-200" title="Offene Anfragen">
      <span>📧</span><span class="flex-1 text-left">Postfach</span><span data-inbox-badge class="${n ? '' : 'hidden '}zahl-punkt bg-emerald-500 text-slate-900 font-bold text-[10px]">${n}</span><span class="text-slate-500">›</span>
    </button>`;
}
export function postfachOeffnen() {
  closeModal('communities-modal');
  closeModal('account-modal');
  openModal('friend-requests-modal');
}

export function renderSocial() {
  document.querySelectorAll('[data-friends-count]').forEach(el => { el.innerText = friendsCount; });
  const commCountEl = document.getElementById('communities-count-display');
  if (commCountEl) {
    const n = acceptedCommunities().length;
    commCountEl.innerText = n;
    document.getElementById('communities-count-label').innerText = n === 1 ? 'Community' : 'Communities';
  }

  // Offene Anfragen und Einladungen: Brief-Knopf in der Kopf-Karte (nur wenn etwas offen ist), Zahl an den Zeilen „Freunde“ und „Postfach“
  const inboxTotal = inboxCount();
  document.getElementById('home-inbox-btn')?.classList.toggle('hidden', !inboxTotal);
  document.querySelectorAll('[data-inbox-badge]').forEach(el => {
    el.innerText = inboxTotal;
    el.classList.toggle('hidden', !inboxTotal);
  });

  renderFriendsListModal();

  renderFriendRequestsList();
  rsRenderPostfach();
  renderInboxChallengeInvites();
  renderInboxCommunityInvites();
  renderInboxCommunityMerges();
  renderInboxCommunityCopies();
  renderInboxGymShares();
  inboxTeile();
  renderSocialFeed();
}
// Postfach: nur Bereiche mit Inhalt zeigen, sonst ein einziger Satz
export function inboxTeile() {
  let n = 0;
  document.querySelectorAll('[data-inbox-teil]').forEach(el => {
    const da = !!el.querySelector('div')?.childElementCount;
    el.classList.toggle('hidden', !da);
    if (da) n++;
  });
  document.getElementById('inbox-leer')?.classList.toggle('hidden', n > 0);
}

export function renderFriendRequestsList() {
  const container = document.getElementById('friend-requests-list');
  if (!container) return;
  container.innerHTML = socFriendRequestsHtml();   // dieselben Karten wie im Social Tab › Aktivität
  inboxTeile();
}

// Feed: standardmäßig nur die letzten 3 Meldungen, Rest per Button
export const SOCIAL_FEED_PREVIEW_COUNT = 3;
export let socialFeedExpanded = false;

export function toggleSocialFeedExpanded() {
  socialFeedExpanded = !socialFeedExpanded;
  renderSocialFeed();
}

// --- AVATARE ---
// Profilbild, sonst Roboter der Person (uid); nur ohne uid noch der Anfangsbuchstabe
export function avatarInnerHtml(url, name, uid = null) {
  const src = safeImageUrl(url);
  if (src) return `<img src="${escapeHtmlText(src)}" alt="" class="w-full h-full object-cover">`;
  if (uid) return `<span class="soc-robo w-full h-full">${roboterSvg(socRobotOf(uid))}</span>`;
  return escapeHtmlText((name || '?').charAt(0).toUpperCase());
}

export function avatarCircle(url, name, sizeCls = 'w-8 h-8 text-xs', uid = null) {
  return `<span class="${sizeCls} rounded-full overflow-hidden bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-bold flex items-center justify-center flex-shrink-0">${avatarInnerHtml(url, name, uid)}</span>`;
}

export function openAvatarModal() {
  if (!currentAuthUser) { openAuthModal('login'); return; }
  avatarRoboChoices = null;
  renderAvatarModal();
  const st = document.getElementById('avatar-modal-status');
  if (st) st.classList.add('hidden');
  openModal('avatar-modal');
}

export function renderAvatarModal() {
  const prev = document.getElementById('avatar-modal-preview');
  if (prev) prev.innerHTML = avatarInnerHtml(myAvatarUrl, getActiveUserName(), currentAuthUser?.id);
  const rm = document.getElementById('avatar-remove-btn');
  if (rm) rm.classList.toggle('hidden', !myAvatarUrl);
  renderAvatarRobot();
}

// Roboter im Profilbild-Fenster wechseln (Nutzer*in 23.12.2026) – gleiche Speicherung wie im Social Tab (social_settings.robot)
export let avatarRoboChoices = null;
export function renderAvatarRobot() {
  const box = document.getElementById('avatar-robot-box');
  if (!box) return;
  const me = currentAuthUser?.id;
  if (!me || SOC.missing) { box.innerHTML = ''; box.classList.add('hidden'); return; }
  box.classList.remove('hidden');
  const robo = (r, px) => `<span class="soc-robo block rounded-full overflow-hidden" style="width:${px}px;height:${px}px">${roboterSvg(r)}</span>`;
  const choices = avatarRoboChoices ? `<div class="grid grid-cols-4 gap-2">${avatarRoboChoices.map((r, i) => `<button type="button" data-on-click="avatarPickRobot(${i})"
          class="rounded-full p-0.5 border border-slate-700 hover:border-emerald-400 flex items-center justify-center" aria-label="Diesen Roboter nehmen">${robo(r, 52)}</button>`).join('')}</div>
        <button type="button" data-on-click="avatarRobotDice()" class="text-[11px] text-emerald-400 font-semibold">🎲 Neue Vorschläge</button>` : '';
  box.innerHTML = `<div class="flex items-center gap-3">
        ${robo(socRobotOf(me), 48)}
        <div class="min-w-0 flex-1">
          <p class="text-xs font-bold text-slate-100">Dein Roboter</p>
          <p class="text-[10px] text-slate-500 leading-snug">${myAvatarUrl ? 'Sehen alle, denen dein Profilbild nicht freigegeben ist.' : 'Dein Bild, solange du kein Foto hast.'}</p>
        </div>
        <button type="button" data-on-click="avatarRobotOpen()" class="flex-shrink-0 text-[11px] text-emerald-400 font-semibold">${avatarRoboChoices ? 'Schließen' : '🎲 Wechseln'}</button>
      </div>${choices}`;
}
export function avatarRobotOpen() { avatarRoboChoices = avatarRoboChoices ? null : Array.from({ length: 8 }, roboterZufall); renderAvatarRobot(); }
export function avatarRobotDice() { avatarRoboChoices = Array.from({ length: 8 }, roboterZufall); renderAvatarRobot(); }
export async function avatarPickRobot(i) {
  const r = avatarRoboChoices?.[i];
  if (!r) return;
  avatarRoboChoices = null;
  const saving = socSaveSettings({ robot: r }, true);
  renderAvatarModal();
  renderHome();
  renderSocialDrawer();
  await saving;
}

export function setAvatarStatus(msg) {
  const st = document.getElementById('avatar-modal-status');
  if (!st) return;
  st.innerText = msg || '';
  st.classList.toggle('hidden', !msg);
}

// Quadratischer Zuschnitt aus der Bildmitte, danach als kleines JPEG (Base64) – wie die übrigen Bilder der App
export function makeSquareAvatar(file, size, quality, callback) {
  const reader = new FileReader();
  reader.onload = function (evt) {
    const img = new Image();
    img.onload = function () {
      const side = Math.min(img.width, img.height);
      const sx = (img.width - side) / 2;
      const sy = (img.height - side) / 2;
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      canvas.getContext('2d').drawImage(img, sx, sy, side, side, 0, 0, size, size);
      callback(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => setAvatarStatus('❌ Das Bild konnte nicht gelesen werden.');
    img.src = evt.target.result;
  };
  reader.readAsDataURL(file);
}

export function handleAvatarFile(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (!/^image\//.test(file.type)) { setAvatarStatus('❌ Bitte wähle eine Bilddatei.'); return; }
  setAvatarStatus('Bild wird verarbeitet…');
  makeSquareAvatar(file, 256, 0.85, (dataUrl) => saveAvatar(dataUrl));
}

export function removeAvatar() {
  saveAvatar(null);
}

export async function saveAvatar(dataUrlOrNull) {
  if (!currentAuthUser) { openAuthModal('login'); return; }
  setAvatarStatus('Speichere…');
  await ensureProfileExists(currentAuthUser);
  const { data, error } = await supabaseClient
    .from('profiles')
    .update({ avatar_url: dataUrlOrNull })
    .eq('id', currentAuthUser.id)
    .select('id');

  if (error) {
    setAvatarStatus(/column|schema cache/i.test(error.message || '')
      ? '❌ Die Spalte „avatar_url“ fehlt in Supabase – bitte zuerst das mitgelieferte SQL ausführen.'
      : '❌ Fehler beim Speichern: ' + error.message);
    return;
  }
  if (!data || data.length === 0) {
    setAvatarStatus('❌ Speichern nicht erlaubt (fehlende Änderungsberechtigung auf profiles – siehe SQL).');
    return;
  }
  assignMyAvatarUrl(dataUrlOrNull);
  setAvatarStatus(dataUrlOrNull ? '✅ Profilbild gespeichert.' : 'Profilbild entfernt.');
  renderAvatarModal();
  renderHome();
  renderSocialFeed();
  renderSocialDrawer();   // Social Tab: Bild ersetzt dort den Roboter
}

// --- FREUNDESLISTE (Popup) ---

// ---------- Setzer: Zustand, den andere Module neu setzen (importierte Variablen sind dort schreibgeschützt) ----------
export function assignSocialFeedExpanded(v) { socialFeedExpanded = v; }
