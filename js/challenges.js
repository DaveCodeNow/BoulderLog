/* Boulderlytics – Challenges.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './statistik.js'; // Ladereihenfolge: dieses Modul läuft direkt nach statistik.js
import { supabaseClient } from './supabase-start.js';
import { CH, archivedRoutes, assignChInboxInvites, chInboxInvites, currentAuthUser, holdColorBg, holdColorLabel,
  localFriendsList, mapRoutes, refreshColorPickers, routeIsClimb, scales } from './kern.js';
import { loadFriendsAndSocialFeed } from './sync.js';
import { getMapGymName, renderMapView } from './karte-ansicht.js';
import { parseLevelNumber } from './karte-bau.js';
import { INCLINE_LABELS, TAG_HOLD_LABELS, escapeHtmlText, jsAttrArg, styleLabel } from './routen.js';
import { closeModal, openModal } from './anmeldung.js';
import { renderSocial } from './freunde.js';
import { recordRouteProgress, renderHome } from './startseite.js';
import { loadPartnerProfiles, partnerRoleFor } from './partnerhallen.js';
import { routeHiddenBySectorStatus } from './hallenplan.js';
import { logRouteActivity } from './projekte-sessions.js';
import { renderGymScalesView } from './logbuch-hallen.js';
import { endGymPauseOnActivity } from './statistik-basis.js';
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
export function chRuleText(c) {
  return c.type === 'generic' ? `${c.target_percent}% aller ${c.grade_filter}er-Routen${c.gym_name ? ' in ' + c.gym_name : ''}` : `Feste Routenauswahl${c.gym_name ? ' in ' + c.gym_name : ''}`;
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
export function chSwitchTab(tab) {
  const on = ['bg-emerald-600', 'text-white'], off = ['text-slate-400', 'hover:text-slate-200'];
  [['list', 'ch-tab-list'], ['create', 'ch-tab-create']].forEach(([t, id]) => {
    const b = document.getElementById(id); b.classList.remove(...on, ...off); b.classList.add(...(t === tab ? on : off));
  });
  document.getElementById('ch-panel-list').classList.toggle('hidden', tab !== 'list');
  document.getElementById('ch-panel-create').classList.toggle('hidden', tab !== 'create');
  if (tab === 'create') chInitCreateForm(); else chLoadList(false);
}
export function chUpdateFabBadge() {
  const b = document.getElementById('map-fab-challenges-badge'); if (!b) return;
  const n = chInboxInvites.length;
  b.textContent = n; b.classList.toggle('hidden', n === 0); b.classList.toggle('flex', n > 0);
}

// ---------- Aktives Hallenprofil ----------
// Challenges beziehen sich immer nur auf das in der Hallenkarte gewählte Hallenprofil
export function chActiveGym() {
  const name = getMapGymName(), s = scales[name];
  // isShared: Partnerhalle oder Community-Halle – dort gibt es Challenges für alle (is_official), erstellt vom Hallen- bzw. Community-Admin
  const isPartner = !!s?.isPartner, isCommunity = !isPartner && !!s?.isCommunity, isShared = isPartner || isCommunity;
  return { name, id: s?.db_id ?? null, isPartner, isCommunity, isShared, isAdmin: isShared && partnerRoleFor(name) === 'admin' };
}
// Bezeichnungen der Challenges für alle: „Offiziell“ (Partnerhalle) bzw. „Community“
export const chSharedLabel = gym => gym.isCommunity
  ? { icon: '👥', badge: 'Community', title: 'Community-Challenges', one: 'Community-Challenge', sql: 'supabase_challenges_community.sql',
      hint: 'Für alle Mitglieder deiner Community sichtbar – mit gemeinsamer Bestenliste',
      emptyAdmin: 'Noch keine Community-Challenges – erstelle im Tab „Challenge erstellen“ eine Challenge für alle Mitglieder deiner Community.',
      empty: 'Deine Community hat in dieser Halle aktuell keine Community-Challenges.',
      success: 'Alle Mitglieder deiner Community sehen sie jetzt unter „Community-Challenges“ und können teilnehmen.' }
  : { icon: '🏛', badge: 'Offiziell', title: 'Offizielle Challenges', one: 'Offizielle Challenge', sql: 'supabase_challenges_official.sql',
      hint: 'Für alle Nutzer*innen mit Zugang zu deiner Partnerhalle sichtbar – mit gemeinsamer Bestenliste',
      emptyAdmin: 'Noch keine offiziellen Challenges – erstelle im Tab „Challenge erstellen“ eine Challenge für alle Nutzer*innen deiner Halle.',
      empty: 'Diese Partnerhalle hat aktuell keine offiziellen Challenges.',
      success: 'Alle Nutzer*innen mit Zugang zu deiner Partnerhalle sehen sie jetzt unter „Offizielle Challenges“ und können teilnehmen.' };
export const chSameGym = (c, gym) => gym.id != null && String(c.gym_id) === String(gym.id);

// ---------- Liste ----------
export async function chFetchParticipations() {
  return await supabaseClient.from('challenge_participants')
    .select('status, role, started_at, completed_at, progress, target, challenge:challenges(*)')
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
  let [{ data, error }] = await Promise.all([chFetchParticipations(), chFetchOfficial()]);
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
}
export function chCardHtml(x) {
  const c = x.challenge, st = chState(c, x), isAdmin = x.role === 'admin', official = !!c.is_official, lbl = chSharedLabel(chActiveGym());
  const pct = x.target ? Math.min(100, Math.round((x.progress / x.target) * 100)) : 0;
  let actions = '';
  const meId = currentAuthUser?.id;
  const isOwner = isAdmin || c.created_by === meId;
  const canInviteHere = !official && (isOwner || (c.allow_member_invites && x.status === 'accepted'));
  if (x.status === 'available') {
    actions = `<button data-on-click="chJoinOfficial('${c.id}')" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 rounded-lg text-xs transition">✋ Teilnehmen</button>`;
  } else if (x.status === 'invited') {
    actions = `<button data-on-click="chRespond('${c.id}', true)" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 rounded-lg text-xs transition">Annehmen</button>
                   <button data-on-click="chRespond('${c.id}', false)" class="bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold px-3 py-1.5 rounded-lg text-xs transition">Ablehnen</button>`;
  } else {
    if (st.key === 'ready') actions += `<button data-on-click="chStart('${c.id}')" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 rounded-lg text-xs transition">▶ Jetzt starten</button>`;
    actions += `<button data-on-click="chOpenLeaderboard('${c.id}')" class="bg-slate-700 hover:bg-slate-600 text-slate-100 font-bold px-3 py-1.5 rounded-lg text-xs transition">🏆︎ Bestenliste</button>`;
    if (canInviteHere && !['done', 'ended'].includes(st.key)) actions += `<button data-on-click="chOpenInvite('${c.id}')" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 rounded-lg text-xs transition">👥 Einladen</button>`;
    actions += `<button data-on-click="chDelete('${c.id}', ${isOwner})" title="${isOwner ? 'Challenge für alle löschen' : 'Challenge aus meiner Liste entfernen'}" class="ml-auto bg-slate-800 hover:bg-red-900/60 border border-slate-700 hover:border-red-700 text-slate-400 hover:text-red-300 font-bold px-2.5 py-1.5 rounded-lg text-xs transition">🗑 ${isOwner ? 'Löschen' : official ? 'Verlassen' : 'Entfernen'}</button>`;
  }
  return `<div class="bg-slate-900 border ${official ? 'border-emerald-700/50' : 'border-slate-700'} rounded-xl p-3 space-y-2">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0"><p class="text-sm font-bold text-slate-100 truncate">${escapeHtmlText(c.title)}</p>
            <p class="text-[11px] text-slate-400">${c.type === 'generic' ? '🎲 Generisch' : '🎯 Spezifisch'} · ${escapeHtmlText(chRuleText(c))}</p></div>
          <div class="flex gap-1 flex-shrink-0">
            ${official ? `<span class="text-[10px] bg-emerald-500/15 text-emerald-400 border border-emerald-500/40 rounded px-1.5 py-0.5 font-semibold">${lbl.icon} ${lbl.badge}</span>` : ''}
            ${isAdmin ? '<span class="text-[10px] bg-slate-700/60 text-slate-200 border border-slate-600 rounded px-1.5 py-0.5 font-semibold">👑 Admin</span>' : ''}
          </div>
        </div>
        ${c.description ? `<p class="text-[11px] text-slate-400 whitespace-pre-line">${escapeHtmlText(c.description)}</p>` : ''}
        <p class="text-[11px] text-slate-500">${chTimeText(c)}</p>
        ${x.status === 'accepted' ? `<div class="space-y-1"><div class="flex justify-between text-[11px]"><span class="text-slate-300">${st.label} ${st.key === 'running' && st.deadline ? '· ' + chCountdown(st.deadline) : ''}</span><span class="text-emerald-400 font-bold">${x.progress}/${x.target || '?'}</span></div>
          <div class="h-1.5 bg-slate-700 rounded-full overflow-hidden"><div class="h-full bg-emerald-500" style="width:${pct}%"></div></div></div>` : ''}
        <div class="flex flex-wrap gap-2 pt-1">${actions}</div></div>`;
}
export function chRenderList() {
  const el = document.getElementById('ch-panel-list'); if (!el) return;
  if (!currentAuthUser) { el.innerHTML = `<div class="text-center text-xs text-slate-400 py-8 space-y-3"><p>Melde dich an, um Challenges zu nutzen.</p><button data-on-click="closeModal('challenges-modal'); openAuthModal('login')" class="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2 px-4 rounded-lg transition">Anmelden</button></div>`; return; }
  if (CH.backendMissing) { el.innerHTML = `<p class="text-xs text-red-300 bg-red-950/30 border border-red-900/50 rounded-lg p-3">Das Challenges-Backend ist noch nicht eingerichtet. Bitte zuerst das Supabase-Skript <b>challenges.sql</b> im SQL-Editor ausführen.</p>`; return; }
  const gym = chActiveGym();
  if (gym.id == null) { el.innerHTML = `<p class="text-xs text-slate-500 text-center py-8">Wähle in der Hallenkarte ein gespeichertes Hallenprofil – Challenges werden immer für das aktive Hallenprofil angezeigt.</p>`; return; }
  const sec = (title, items) => items.length ? `<div class="space-y-2"><h4 class="text-[11px] uppercase font-bold text-slate-400 tracking-wide">${title}</h4>${items.map(chCardHtml).join('')}</div>` : '';
  const isFinished = x => ['done', 'ended'].includes(chState(x.challenge, x).key);
  const here = CH.list.filter(x => chSameGym(x.challenge, gym));
  // Offizielle Challenges: eigene Teilnahme (falls vorhanden) mit der Challenge zusammenführen
  const byId = new Map(here.map(x => [String(x.challenge.id), x]));
  const official = CH.official.map(c => {
    const x = byId.get(String(c.id));
    return x && x.status !== 'invited' ? x : { challenge: c, status: 'available', role: null, progress: 0, target: null };
  });
  here.filter(x => x.challenge.is_official && !CH.official.some(c => String(c.id) === String(x.challenge.id))).forEach(x => official.push(x));
  const officialOpen = official.filter(x => !isFinished(x));
  const officialDone = official.filter(x => x.status === 'accepted' && isFinished(x));
  const personal = here.filter(x => !x.challenge.is_official);
  const invites = personal.filter(x => x.status === 'invited');
  const mine = personal.filter(x => x.status === 'accepted');
  const active = mine.filter(x => !isFinished(x));
  const finished = [...officialDone, ...mine.filter(isFinished)];

  const head = `<p class="text-[11px] text-slate-500">Hallenprofil: <b class="text-slate-300">${escapeHtmlText(gym.name)}</b>${gym.isPartner ? ' 🤝' : gym.isCommunity ? ' 👥' : ''} · zum Wechseln die Halle in der Hallenkarte wählen</p>`;
  let officialHtml = '';
  if (gym.isShared) {
    const lbl = chSharedLabel(gym);
    officialHtml = sec(`${lbl.icon} ${lbl.title}`, officialOpen);
    if (!officialOpen.length) {
      const msg = CH.officialMissing
        ? (gym.isAdmin ? `${lbl.title} sind noch nicht eingerichtet – bitte das Supabase-Skript <b>${lbl.sql}</b> ausführen.` : '')
        : gym.isAdmin ? lbl.emptyAdmin : lbl.empty;
      if (msg) officialHtml = `<div class="space-y-2"><h4 class="text-[11px] uppercase font-bold text-slate-400 tracking-wide">${lbl.icon} ${lbl.title}</h4><p class="text-[11px] text-slate-500 bg-slate-900/60 border border-slate-700/60 rounded-lg px-3 py-2">${msg}</p></div>`;
    }
  }
  const personalHtml = sec('✉️ Einladungen', invites) + sec(gym.isShared ? '🔥 Meine Challenges' : '🔥 Aktiv', active) + sec('🏁 Abgeschlossen / Beendet', finished);
  el.innerHTML = head + officialHtml + (personalHtml
    || `<p class="text-xs text-slate-500 text-center py-6">Noch keine ${gym.isShared ? 'eigenen ' : ''}Challenges in „${escapeHtmlText(gym.name)}“ – erstelle die erste im Tab „Challenge erstellen“.</p>`);
  chStartTick();
}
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
  await chLoadInbox(); renderInboxChallengeInvites();
  await chLoadList(false);
  loadPartnerProfiles().then(renderGymScalesView);   // gelöschte offizielle Challenge aus der Hallenkarte entfernen
}

// ---------- Postfach (Einladungen) ----------
export async function chLoadInbox() {
  if (!currentAuthUser) { assignChInboxInvites([]); return; }
  const { data, error } = await supabaseClient.from('inbox_messages').select('id, challenge_id, payload, created_at')
    .eq('recipient_id', currentAuthUser.id).eq('type', 'challenge_invite').order('created_at', { ascending: false });
  assignChInboxInvites(error ? [] : (data || []));
}
export function renderInboxChallengeInvites() {
  chUpdateFabBadge();
  const el = document.getElementById('inbox-challenge-list'); if (!el) return;
  if (!chInboxInvites.length) { el.innerHTML = '<p class="text-xs text-slate-500 py-3 text-center">Keine Challenge-Einladungen.</p>'; return; }
  el.innerHTML = chInboxInvites.map(m => {
    const p = m.payload || {};
    return `<div class="bg-slate-900 p-3 rounded-lg border border-slate-700 space-y-2">
          <p class="text-xs text-slate-200">🏅 <b>${escapeHtmlText(p.inviter_username || 'Jemand')}</b> lädt dich zur Challenge <b>„${escapeHtmlText(p.challenge_title || '')}“</b> ein${p.gym_name ? ` <span class="text-slate-500">(${escapeHtmlText(p.gym_name)})</span>` : ''}.</p>
          <div class="flex gap-1.5"><button data-on-click="chRespond('${m.challenge_id}', true)" class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-2.5 py-1 rounded text-xs transition">Annehmen</button>
          <button data-on-click="chRespond('${m.challenge_id}', false)" class="bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold px-2.5 py-1 rounded text-xs transition">Ablehnen</button></div></div>`;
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
  if (CH.routesOpen) await chLoadRoutes();
  chRenderLeaderboard();
}
export function chRowMetric(r, c) {
  let s = `${r.progress}/${r.target || '?'} Routen`;
  if (r.completed_at) s += chIsRelative(c) && r.duration_seconds != null ? ` · ⏱ ${chFmtDuration(r.duration_seconds)}` : ` · ${chFmtDate(r.completed_at)}`;
  return s;
}
export function chPodiumHtml(rows, c, meId) {
  const top = rows.slice(0, 3).filter(r => r.progress > 0 || r.completed_at);
  if (!top.length) return '<p class="text-xs text-slate-500 text-center py-4">Noch hat niemand Routen geschafft – sei die/der Erste! 🚀</p>';
  const styles = [
    { h: 'h-24', bg: 'from-gold/70 to-gold', medal: '🥇' },
    { h: 'h-16', bg: 'from-slate-200 to-slate-400', medal: '🥈' },
    { h: 'h-12', bg: 'from-slate-500 to-slate-600', medal: '🥉' }];
  const order = [1, 0, 2].filter(i => top[i]);
  return `<div class="flex items-end justify-center gap-2 pt-2">${order.map(i => {
    const r = top[i], s = styles[i];
    return `<div class="flex-1 min-w-0 flex flex-col items-center text-center">
          <span class="text-2xl">${s.medal}</span>
          <p class="text-xs font-bold truncate w-full ${r.user_id === meId ? 'text-emerald-400' : 'text-slate-100'}">${escapeHtmlText(r.username || '?')}</p>
          <p class="text-[10px] text-slate-400 leading-tight mb-1">${escapeHtmlText(chRowMetric(r, c))}</p>
          <div class="w-full ${s.h} rounded-t-lg bg-gradient-to-b ${s.bg} flex items-start justify-center pt-1 text-slate-900 font-extrabold text-lg">${i + 1}</div></div>`;
  }).join('')}</div>`;
}
export function chRenderLeaderboard() {
  const item = CH.list.find(x => x.challenge.id === CH.activeId); if (!item) return;
  const c = item.challenge, me = currentAuthUser.id;
  const accepted = CH.lbRows.filter(r => r.status === 'accepted'), invited = CH.lbRows.filter(r => r.status === 'invited');
  const myRow = accepted.find(r => r.user_id === me) || {};
  const mine = { ...item, ...myRow };
  const st = chState(c, mine);
  const pct = mine.target ? Math.min(100, Math.round((mine.progress / mine.target) * 100)) : 0;
  document.getElementById('ch-lb-title').textContent = c.title;
  document.getElementById('ch-lb-sub').textContent = `${c.is_official ? (l => `${l.icon} ${l.one} · `)(chSharedLabel(chActiveGym())) : ''}${chRuleText(c)} · ${chTimeText(c).replace(/^[^ ]+ /, '')}`;
  const canInvite = !c.is_official && (item.role === 'admin' || c.created_by === me || (c.allow_member_invites && item.status === 'accepted'));
  const canLog = st.key === 'running';
  const rest = accepted.slice(0, 3).filter(r => r.progress > 0 || r.completed_at).length ? accepted.slice(3) : accepted;
  const rankOf = r => accepted.indexOf(r) + 1;

  document.getElementById('ch-lb-body').innerHTML = `
        <div class="bg-slate-900 border border-slate-700 rounded-xl p-3 space-y-2">
          <div class="flex justify-between items-center text-xs"><span class="font-semibold text-slate-200">${st.label} ${st.key === 'running' && st.deadline ? '· ' + chCountdown(st.deadline) : ''}</span><span class="text-emerald-400 font-bold">${mine.progress || 0}/${mine.target || '?'}</span></div>
          <div class="h-2 bg-slate-700 rounded-full overflow-hidden"><div class="h-full bg-emerald-500" style="width:${pct}%"></div></div>
          ${st.key === 'ready' ? `<button data-on-click="chStart('${c.id}')" class="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2 rounded-lg text-xs transition">▶ Challenge jetzt starten (${chFmtMinutes(c.duration_minutes)})</button>` : ''}
        </div>
        ${chPodiumHtml(accepted, c, me)}
        ${rest.length ? `<div class="space-y-1">${rest.map(r => `<div class="flex items-center gap-2 bg-slate-900/60 border border-slate-700/60 rounded-lg px-3 py-2 text-xs ${r.user_id === me ? 'border-emerald-500/50' : ''}"><span class="w-5 text-slate-500 font-bold">${rankOf(r)}</span><span class="flex-1 truncate text-slate-200 font-medium">${escapeHtmlText(r.username || '?')}</span><span class="text-slate-400">${escapeHtmlText(chRowMetric(r, c))}</span></div>`).join('')}</div>` : ''}
        ${invited.length ? `<p class="text-[11px] text-slate-500">Eingeladen, noch offen: ${invited.map(r => escapeHtmlText(r.username || '?')).join(', ')}</p>` : ''}
        <button data-on-click="chToggleRoutes()" class="w-full text-left bg-slate-900 border border-slate-700 hover:border-slate-500 rounded-xl px-3 py-2.5 text-xs font-semibold text-slate-200 transition">${CH.routesOpen ? '▼' : '▶'} Routen &amp; Durchstiege eintragen</button>
        ${CH.routesOpen ? chRoutesHtml(canLog, st) : ''}
        <div class="flex gap-2">${canInvite ? `<button data-on-click="chOpenInvite('${c.id}', ${jsAttrArg(c.title)})" class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 rounded-xl text-sm transition">👥 Freunde einladen</button>` : ''}</div>`;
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
  let q = supabaseClient.from('gym_map_routes').select('id, grade, hold_color, name, sector_name, map_route_interactions(user_id, status)');
  if (c.type === 'specific') {
    const { data: cr } = await supabaseClient.from('challenge_routes').select('route_id').eq('challenge_id', c.id);
    const ids = (cr || []).map(r => r.route_id);
    if (!ids.length) { CH.lbRoutes = []; return; }
    q = q.in('id', ids);
  } else q = q.eq('gym_id', c.gym_id);
  const { data } = await q;
  CH.lbRoutes = (data || [])
    .filter(r => !archivedRoutes.some(a => String(a.id) === String(r.id)))
    .filter(r => c.type === 'specific' || parseLevelNumber(r.grade) === c.grade_filter)
    .map(r => ({ id: r.id, grade: r.grade, color: r.hold_color, name: r.name, sector: r.sector_name,
      status: (r.map_route_interactions || []).find(i => i.user_id === currentAuthUser.id)?.status || 'open' }))
    .sort((a, b) => parseLevelNumber(a.grade) - parseLevelNumber(b.grade) || String(a.name || '').localeCompare(String(b.name || ''), 'de'));
}
export function chRoutesHtml(canLog, st) {
  if (!CH.lbRoutes.length) return '<p class="text-xs text-slate-500 text-center py-3">Keine Routen gefunden.</p>';
  const hint = canLog ? '' : `<p class="text-[11px] text-slate-400">${st.key === 'ready' ? 'Starte zuerst den Timer, damit Durchstiege zählen.' : 'Die Challenge läuft aktuell nicht – Durchstiege zählen nicht.'}</p>`;
  return hint + `<div class="max-h-64 overflow-y-auto space-y-1">${CH.lbRoutes.map(r => {
    const done = chIsTop(r.status), dot = holdColorBg(r.color, '#71717a');
    const btn = (s, label, cls) => `<button ${canLog ? '' : 'disabled'} data-on-click="chLogRoute('${r.id}', '${s}')" class="${cls} px-2 py-1 rounded text-[11px] font-bold transition ${canLog ? '' : 'opacity-40'}">${label}</button>`;
    return `<div class="flex items-center gap-2 bg-slate-900/60 border border-slate-700/60 rounded-lg px-2.5 py-1.5 text-xs">
          <span class="w-3 h-3 rounded-full border border-slate-600 flex-shrink-0" style="background:${dot}"></span>
          <span class="font-bold text-slate-200 w-8">${escapeHtmlText(chCleanGrade(r.grade))}</span>
          <span class="flex-1 truncate text-slate-300">${escapeHtmlText(r.name || holdColorLabel(r.color) || 'Route')}${r.sector ? ` <span class="text-slate-500">· ${escapeHtmlText(r.sector)}</span>` : ''}</span>
          ${done ? `<span>${r.status === 'flashed' ? '⚡' : '🏆'}</span>${btn('open', '↺', 'bg-slate-700 text-slate-300')}` : btn('topped', '✓ Durchstieg', 'bg-emerald-600 text-white') + btn('flashed', '⚡', 'bg-gold text-slate-900')}</div>`;
  }).join('')}</div>`;
}
export async function chLogRoute(sid, status) {
  const rid = chNormId(sid), me = currentAuthUser.id;
  const local = mapRoutes.find(r => String(r.id) === String(rid));
  const prev = CH.lbRoutes.find(r => String(r.id) === String(rid))?.status || 'open';
  const row = { route_id: rid, user_id: me, status };
  if (chIsTop(status)) { if (!chIsTop(prev)) row.topped_at = new Date().toISOString(); } else row.topped_at = null;
  if (status === 'flashed') row.attempts = 1;
  const { error } = await supabaseClient.from('map_route_interactions').upsert(row, { onConflict: 'route_id, user_id' });
  if (error) return alert('Fehler beim Speichern: ' + error.message);
  if (local && status !== 'open') endGymPauseOnActivity(local.gymName);
  if (local) {   // eigene Hallenkarte synchron halten
    const x = recordRouteProgress(rid, prev, status, status === 'flashed' ? 1 : null);
    const before = { ...(local.interaction || {}) };
    local.interaction = { ...(local.interaction || {}), status, toppedAt: x.toppedAt, attempts: x.attempts ?? null };
    await logRouteActivity(local, before, { ...local.interaction, projectAt: x.projectAt ?? before.projectAt });
    try { renderMapView(); renderHome(); } catch (e) { /* nicht kritisch */ }
  }
  const wasDone = !!CH.lbRows.find(r => r.user_id === me)?.completed_at;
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
    if (data && data.length) await Promise.all(data.map(r => supabaseClient.rpc('refresh_challenge_progress', { p_challenge_id: r.challenge_id })));
  } catch (e) { /* Challenges-Backend evtl. nicht eingerichtet */ }
}

// ---------- Einladen ----------
export const chNormGym = n => String(n || '').trim().toLowerCase();
export async function chOpenInvite(cid, title) {
  CH.inviteId = cid; CH.inviteEligible = null;
  openModal('challenge-invite-modal');
  const el = document.getElementById('ch-invite-list');
  el.innerHTML = '<p class="text-slate-500 text-center py-3">Lade…</p>';
  // Halle der Challenge bestimmen (geteilte Challenges funktionieren nur mit demselben Hallenprofil)
  const known = CH.list.find(x => String(x.challenge.id) === String(cid))?.challenge;
  let gymName = known?.gym_name; title = title || known?.title;
  if (!gymName || !title) {
    const { data: ch } = await supabaseClient.from('challenges').select('title, gym_name').eq('id', cid).maybeSingle();
    gymName = gymName || ch?.gym_name; title = title || ch?.title;
  }
  const { data } = await supabaseClient.rpc('get_challenge_leaderboard', { p_challenge_id: cid });
  const existing = new Set((data || []).map(r => r.user_id));
  if (!localFriendsList.length) { el.innerHTML = '<p class="text-slate-500 text-center py-3">Du hast noch keine Freunde, die du einladen kannst.</p>'; return; }

  let eligible = localFriendsList, gymCheck = false;
  if (gymName) {
    const { data: gyms, error } = await supabaseClient.from('gyms').select('user_id, name').in('user_id', localFriendsList.map(f => f.id));
    if (!error) {
      gymCheck = true;
      const has = new Set((gyms || []).filter(g => chNormGym(g.name) === chNormGym(gymName)).map(g => g.user_id));
      eligible = localFriendsList.filter(f => has.has(f.id));
    }
  }
  CH.inviteEligible = new Set(eligible.map(f => f.id));
  const hidden = localFriendsList.length - eligible.length;
  const head = `<p class="text-slate-400 mb-1">Einladen zu „${escapeHtmlText(title || 'Challenge')}“${gymName ? ` <span class="text-slate-500">(${escapeHtmlText(gymName)})</span>` : ''}</p>`;
  const note = gymCheck && hidden > 0
    ? `<p class="text-[11px] text-slate-500 bg-slate-900/60 border border-slate-700/60 rounded-lg px-3 py-2">${hidden} Freund${hidden === 1 ? '' : 'e'} ohne Hallenprofil „${escapeHtmlText(gymName)}“ ${hidden === 1 ? 'wird' : 'werden'} nicht angezeigt – die Challenge lässt sich nur mit demselben Hallenprofil spielen.</p>` : '';
  if (!eligible.length) { el.innerHTML = head + note + `<p class="text-slate-500 text-center py-3">Keine deiner Freunde hat das Hallenprofil „${escapeHtmlText(gymName || '')}“.</p>`; return; }
  el.innerHTML = head + eligible.map(f => {
    const inIt = existing.has(f.id);
    return `<label class="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 ${inIt ? 'opacity-50' : 'cursor-pointer'}"><input type="checkbox" class="ch-invite-cb" value="${f.id}" ${inIt ? 'disabled' : ''}><span class="flex-1 text-slate-200">${escapeHtmlText(f.username)}</span>${inIt ? '<span class="text-[10px] text-slate-500">dabei / eingeladen</span>' : ''}</label>`;
  }).join('') + note;
}
export async function chSendInvites() {
  const ids = [...document.querySelectorAll('.ch-invite-cb:checked')].map(cb => cb.value).filter(id => !CH.inviteEligible || CH.inviteEligible.has(id));
  if (!ids.length) return alert('Bitte wähle mindestens eine Person aus.');
  const { data, error } = await supabaseClient.rpc('invite_to_challenge', { p_challenge_id: CH.inviteId, p_user_ids: ids });
  if (error) return alert('Fehler: ' + error.message);
  closeModal('challenge-invite-modal');
  alert(`✉️ ${data} Einladung${data === 1 ? '' : 'en'} gesendet.`);
  if (CH.activeId === CH.inviteId) chLoadLeaderboard();
}

// ---------- Erstellen ----------
export function chInitCreateForm() {
  // Challenges werden immer für das aktive Hallenprofil der Hallenkarte erstellt
  const gym = chActiveGym();
  const sel = document.getElementById('ch-gym');
  if (sel.value !== gym.name) CH.picked.clear();
  sel.innerHTML = gym.id != null ? `<option value="${escapeHtmlText(gym.name)}">${gym.isPartner ? '🤝 ' : ''}${escapeHtmlText(gym.name)}</option>` : '<option value="">Kein Hallenprofil gewählt</option>';
  sel.value = gym.id != null ? gym.name : '';
  refreshColorPickers();
  const offBlock = document.getElementById('ch-official-block');
  offBlock.classList.toggle('hidden', !gym.isAdmin); offBlock.classList.toggle('flex', gym.isAdmin);
  const lbl = chSharedLabel(gym);
  document.getElementById('ch-official-title').textContent = `${lbl.icon} ${lbl.one}`;
  document.getElementById('ch-official-hint').textContent = lbl.hint;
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
  chSegment({ generic: 'ch-type-generic', specific: 'ch-type-specific' }, t);
  document.getElementById('ch-block-generic').classList.toggle('hidden', t !== 'generic');
  document.getElementById('ch-block-specific').classList.toggle('hidden', t !== 'specific');
  if (t === 'generic') chUpdateGenericHint(); else chRenderRoutePicker();
}
export function chSetTimeMode(m) {
  CH.timeMode = m;
  chSegment({ fixed: 'ch-time-fixed', relative: 'ch-time-relative' }, m);
  document.getElementById('ch-block-fixed').classList.toggle('hidden', m !== 'fixed');
  document.getElementById('ch-block-relative').classList.toggle('hidden', m !== 'relative');
}
export function chOnGymChange() { CH.picked.clear(); chUpdateGenericHint(); chRenderRoutePicker(); }
export const chCreateOfficial = () => chActiveGym().isAdmin && document.getElementById('ch-official').checked;
export function chUpdateOfficialUi() {
  const official = chCreateOfficial(), inv = document.getElementById('ch-invites-block');
  inv.classList.toggle('hidden', official); inv.classList.toggle('flex', !official);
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
export function chRenderRoutePicker() {
  const gym = document.getElementById('ch-gym').value;
  const routes = mapRoutes.filter(r => r.gymName === gym && !routeIsClimb(r) && !routeHiddenBySectorStatus(r, gym))
    .sort((a, b) => parseLevelNumber(a.grade) - parseLevelNumber(b.grade) || String(a.name || '').localeCompare(String(b.name || ''), 'de'));
  document.getElementById('ch-route-picker').innerHTML = routes.map(r => `<label class="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 cursor-pointer">
        <input type="checkbox" ${CH.picked.has(String(r.id)) ? 'checked' : ''} data-on-change="chTogglePick('${r.id}', this.checked)">
        <span class="w-3 h-3 rounded-full border border-slate-600" style="background:${holdColorBg(r.holdColor, '#71717a')}"></span>
        <span class="font-bold text-slate-200 w-8">${escapeHtmlText(chCleanGrade(r.grade))}</span>
        <span class="flex-1 truncate text-slate-300">${escapeHtmlText(r.name || holdColorLabel(r.holdColor) || 'Route')}${r.sectorName ? ` <span class="text-slate-500">· ${escapeHtmlText(r.sectorName)}</span>` : ''}</span></label>`).join('')
    || '<p class="text-slate-500 text-center py-3">Keine Routen in dieser Halle.</p>';
  document.getElementById('ch-route-count').textContent = `${CH.picked.size} gewählt`;
}
export function chTogglePick(id, on) {
  if (on) CH.picked.set(String(id), chNormId(id)); else CH.picked.delete(String(id));
  document.getElementById('ch-route-count').textContent = `${CH.picked.size} gewählt`;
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
    created_by: currentAuthUser.id, allow_member_invites: !official && document.getElementById('ch-allow-invites').checked };
  if (official) row.is_official = true;
  let routeIds = null;   // feste Routenliste (spezifisch oder generisch mit Tags)
  if (CH.createType === 'generic') {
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
    if (official && /is_official/i.test(error.message)) return chShowCreateError('Offizielle Challenges sind noch nicht eingerichtet (supabase_challenges_official.sql ausführen).');
    if (official && chActiveGym().isCommunity && /Partnerhalle/i.test(error.message)) return chShowCreateError('Community-Challenges sind noch nicht eingerichtet (supabase_challenges_community.sql ausführen).');
    return chShowCreateError(/relation|does not exist|schema cache/i.test(error.message) ? 'Das Challenges-Backend ist noch nicht eingerichtet (challenges.sql ausführen).' : error.message);
  }
  if (routeIds) {
    const { error: rErr } = await supabaseClient.from('challenge_routes').insert(routeIds.map((route_id, position) => ({ challenge_id: data.id, route_id, position })));
    if (rErr) { await supabaseClient.from('challenges').delete().eq('id', data.id); btn.disabled = false; return chShowCreateError('Routen konnten nicht gespeichert werden: ' + rErr.message); }
  }
  btn.disabled = false;
  CH.lastCreatedId = data.id; CH.lastCreatedTitle = title; CH.picked.clear();
  ['ch-title', 'ch-desc'].forEach(id => document.getElementById(id).value = '');
  document.getElementById('ch-allow-invites').checked = false;
  document.querySelectorAll('.ch-incline-check, .ch-style-check, .ch-hold-check').forEach(el => el.checked = false);
  document.getElementById('ch-color').value = '';
  const lbl = chSharedLabel(chActiveGym());
  document.getElementById('ch-success-title').textContent = official ? `${lbl.one} veröffentlicht!` : 'Challenge erstellt!';
  document.getElementById('ch-success-text').textContent = official
    ? lbl.success
    : 'Du bist Challenge-Admin. Lade jetzt deine Freunde ein.';
  document.getElementById('ch-success-invite').classList.toggle('hidden', official);
  if (official) loadPartnerProfiles().then(renderGymScalesView);   // Hallenkarte zeigt die neue Challenge
  document.getElementById('ch-create-form').classList.add('hidden');
  document.getElementById('ch-create-success').classList.remove('hidden');
  chLoadList(false);
}

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
export function chOpenLastCreatedInvite() { chOpenInvite(CH.lastCreatedId, CH.lastCreatedTitle); }
