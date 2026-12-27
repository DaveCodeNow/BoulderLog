/* Boulderlytics – Mein Konto: Export & Löschen, Zugangsdaten, Privatsphäre, Aktivitätsdaten.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './routen.js'; // Ladereihenfolge: dieses Modul läuft direkt nach routen.js
import { DEMO_AKTIV } from './demo.js';
import { supabaseClient } from './supabase-start.js';
import { applyRouteExtras, archivedRoutes, assignArchivedRoutes, assignCurrentAuthUser, assignEntries,
  assignMapRoutes, assignMyProfileName, assignPrivacySettings, assignSessions, climbGradeIcon, currentAuthUser,
  entries, gymOptionsHtml, holdColorBg, holdColorIsLight, mapRoutes, myAvatarUrl, privacySettings, routeActivities,
  routeExtras, routeIsClimb, saveRouteExtras, saveStorage, scales, sessions, socialFeed, todayLocalIso,
  uiLocale } from './kern.js';
import { fetchAllUserDataFromSupabase, loadFriendsAndSocialFeed, renderAllViews } from './sync.js';
import { switchSubView } from './navigation.js';
import { escapeHtmlText } from './routen.js';
import { authErrorText, authRedirectUrl, closeModal, getActiveUserName, looksLikeEmail, openModal,
  showAppToast } from './anmeldung.js';
import { freundeZeileHtml, postfachZeileHtml, renderSocial } from './freunde.js';
import { acceptedCommunities } from './community.js';
import { getRouteStatusTimestamp, renderHomeGreeting, routeStatusTimes } from './startseite.js';
import { SESSION_DISC_STORE, loadActiveSession, loadSessionExtras, openSessionModal, routeActsDeleteForRoutes,
  routeActsSaveLocal } from './projekte-sessions.js';
import { persistPrivacySettings, routeBaseTs, routeCountsInStats, routeLabel, routeStatusOf,
  sessionCountsInStats } from './statistik-basis.js';
import { ownProjectName, ownRouteLabel } from './statistik.js';
import { challengesOnRouteSaved } from './challenges.js';
import { SOC, SOC_FRIEND, socFriendFlag, socLoadSettings, socPrivacySettingsHtml, socRenderPrivacy,
  socUpdateHere } from './social.js';
// ---------- Ende Importe ----------

// --- MEIN KONTO: Datenexport & Konto löschen ---
// Export: angemeldet frisch aus der Datenbank (nur eigene Zeilen), dazu lokal gespeicherte Ergänzungen;
// als Gast alles, was dieser Browser speichert.
export function downloadJsonFile(name, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export async function exportMyData() {
  const btn = document.getElementById('account-export-btn');
  if (btn) btn.disabled = true;
  try {
    const out = { app: 'Boulderlytics', exportedAt: new Date().toISOString() };
    const local = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith('boulder_')) continue;
      try { local[k] = JSON.parse(localStorage.getItem(k)); } catch (e) { local[k] = localStorage.getItem(k); }
    }
    if (currentAuthUser) {
      const uid = currentAuthUser.id;
      out.account = { id: uid, email: currentAuthUser.email || null, createdAt: currentAuthUser.created_at || null, username: getActiveUserName(), avatarUrl: myAvatarUrl || null };
      const q = {
        // ohne email und is_adult: per Spaltenrecht gesperrt (supabase_profiles_email_private.sql); E-Mail steht oben unter account.email
        // avatar_url nur über visible_avatars lesbar (SQL 17t) – steht oben unter account.avatarUrl
        profile: supabaseClient.from('profiles').select('id, username, privacy_settings').eq('id', uid),
        gyms: supabaseClient.from('gyms').select('*').eq('user_id', uid),
        sessions: supabaseClient.from('sessions').select('*').eq('user_id', uid),
        projects: supabaseClient.from('projects').select('*').eq('user_id', uid),
        projectVideos: supabaseClient.from('project_videos').select('*').eq('user_id', uid),
        logbook: supabaseClient.from('log_entries').select('*').eq('user_id', uid),
        goals: supabaseClient.from('goals').select('*').eq('user_id', uid),
        projectNames: supabaseClient.from('route_private_names').select('*').eq('user_id', uid),
        routeActivities: supabaseClient.from('route_activities').select('*').eq('user_id', uid),
        projectEnds: supabaseClient.from('route_project_ends').select('*').eq('user_id', uid),
        routeActivity: supabaseClient.from('map_route_interactions').select('*').eq('user_id', uid),
        feedPosts: supabaseClient.from('social_feed').select('*').eq('user_id', uid),
        challengeParticipation: supabaseClient.from('challenge_participants').select('*').eq('user_id', uid),
        challengesCreated: supabaseClient.from('challenges').select('*').eq('created_by', uid),
        friendships: supabaseClient.from('friend_requests').select('*').or(`sender_id.eq.${uid},receiver_id.eq.${uid}`),
        communityMemberships: supabaseClient.from('community_members').select('*').eq('user_id', uid),
        // Social Tab (supabase_social_tab.sql): eigene Einstellungen/Profil und eigene Kleingruppen-Mitgliedschaften
        socialSettings: supabaseClient.from('social_settings').select('*').eq('user_id', uid),
        smallGroupMemberships: supabaseClient.from('community_group_members').select('*, community_groups(name, community_id)').eq('user_id', uid),
        // Routenlisten (supabase_route_lists.sql) mit Routen und Notizen; Challenge-Durchstiege an später gelöschten Routen (17v)
        routeLists: supabaseClient.from('route_lists').select('*, route_list_items(route_id, note, position, created_at)').eq('user_id', uid),
        challengeAscents: supabaseClient.from('challenge_ascents').select('*').eq('user_id', uid),
        challengeRemovedHits: supabaseClient.from('challenge_removed_hits').select('*').eq('user_id', uid),
        // Feedback aus der App (supabase_feedback.sql, 17zh)
        feedback: supabaseClient.from('app_feedback').select('*').eq('user_id', uid),
        // Route senden (supabase_route_sends.sql, 17zl): gesendete und erhaltene Routen, abgestellte Personen
        routeSends: supabaseClient.from('route_sends').select('route_id, text, created_at').eq('sender_id', uid),
        routeSendsReceived: supabaseClient.from('route_sends').select('route_id, text, created_at').eq('recipient_id', uid),
        mutedPeople: supabaseClient.from('message_mutes').select('label, kind, created_at').eq('user_id', uid),
        // Melden und Blockieren (supabase_report_block.sql, 17zi)
        blockedPeople: supabaseClient.from('user_blocks').select('label, created_at').eq('blocker_id', uid),
        reports: supabaseClient.from('content_reports').select('target_type, target_id, reason, message, created_at, status').eq('reporter_id', uid)
      };
      const keys = Object.keys(q);
      const res = await Promise.all(keys.map(k => q[k]));
      out.data = {};
      keys.forEach((k, i) => { out.data[k] = res[i].error ? { error: res[i].error.message } : (res[i].data || []); });
      // Lesbare Übersicht: Routen mit deinem Status (Halle, Grad, Farbe, Sektor)
      out.data.routesWithMyStatus = mapRoutes.concat(archivedRoutes)
        .filter(r => r.interaction && (r.interaction.status !== 'open' || r.interaction.rating || r.interaction.comment))
        .map(r => ({ gym: r.gymName, sector: r.sectorName || null, grade: r.grade, holdColor: r.holdColor, name: r.name || null, removed: !!r.archivedAt, ...r.interaction }));
      out.localExtras = local;
    } else {
      out.account = null;
      out.guestData = local;
    }
    downloadJsonFile(`boulderlytics-export-${todayLocalIso()}.json`, out);
  } catch (err) {
    alert('Der Export ist fehlgeschlagen: ' + (err?.message || err));
  } finally {
    if (btn) btn.disabled = false;
  }
}

export const ownsPartnerGym = () => Object.values(scales).some(sc => sc.isPartner && sc.isOwner);
export function openDeleteAccountModal() {
  if (!currentAuthUser) return;
  const blocked = ownsPartnerGym();
  document.getElementById('dam-partner').classList.toggle('hidden', !blocked);
  document.getElementById('dam-confirm').value = '';
  document.getElementById('dam-confirm').disabled = blocked;
  document.getElementById('dam-submit').disabled = true;
  document.getElementById('dam-msg').classList.add('hidden');
  openModal('delete-account-modal');
}
export async function confirmDeleteAccount() {
  const input = document.getElementById('dam-confirm');
  const btn = document.getElementById('dam-submit');
  const msg = document.getElementById('dam-msg');
  if (!currentAuthUser || !['LÖSCHEN', 'DELETE'].includes(input.value.trim().toUpperCase())) return;
  btn.disabled = true;
  msg.classList.add('hidden');
  const { error } = await supabaseClient.rpc('delete_my_account');
  if (error) {
    const m = error.message || '';
    msg.textContent = /PARTNER_OWNER/.test(m)
      ? 'Du bist Admin einer Partnerhalle. Dein Konto lässt sich erst löschen, wenn die Partnerhalle übergeben oder aufgelöst ist.'
      : /delete_my_account|schema cache|function/i.test(m)
        ? 'Die Löschfunktion ist in der Datenbank noch nicht eingerichtet (supabase_account_delete.sql).'
        : `Das Konto konnte nicht gelöscht werden: ${m}`;
    msg.classList.remove('hidden');
    btn.disabled = false;
    return;
  }
  // Lokale Kopien der Daten entfernen; Sprache und Design bleiben
  Object.keys(localStorage).filter(k => k.startsWith('boulder_') && k !== 'boulder_lang' && k !== 'boulder_theme').forEach(k => localStorage.removeItem(k));
  try { await supabaseClient.auth.signOut(); } catch (e) { /* Konto existiert nicht mehr */ }
  await alert('Dein Konto und deine Daten wurden gelöscht.');
  location.reload();
}

// --- MEIN KONTO: Benutzername, E-Mail-Adresse, Passwort ändern ---
// Umbenennen über die RPC change_username (supabase/konto/supabase_account_settings.sql): prüft die Eindeutigkeit
// und zieht den Namen in eigenen Feed-Einträgen und offenen Hallen-Sendungen nach. E-Mail und Passwort über Supabase Auth.
export let ACC = { open: null, busy: false, msg: null };   // open: 'name' | 'email' | 'password'

// Fenster auf der Startseite: dieselben drei Zeilen wie unter Einstellungen › Privatsphäre › Mein Konto
export function openAccountModal() {
  if (!currentAuthUser) return;
  if (!ACC.busy) { ACC.open = null; ACC.msg = null; }
  document.getElementById('account-modal-freunde').innerHTML = freundeZeileHtml(false) + postfachZeileHtml();
  openModal('account-modal');
  renderAccountSettings();
}
export const accImFenster = () => !document.getElementById('account-modal').classList.contains('hidden');
export function openAccountSettings() {
  if (accImFenster()) closeModal('account-modal');
  switchSubView('privacy');
  setTimeout(() => document.getElementById('account-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
}

export function accSetOpen(key) {
  if (ACC.busy) return;
  ACC.open = ACC.open === key ? null : key;
  ACC.msg = null;
  renderAccountSettings();
  if (ACC.open) setTimeout(() => document.querySelector('[data-acc-focus]')?.focus(), 0);
}

export function accMsgHtml(key) {
  if (!ACC.msg || ACC.msg.key !== key) return '';
  const cls = ACC.msg.kind === 'error' ? 'text-red-300' : 'text-emerald-300';
  return `<p class="${cls} text-[11px] leading-snug">${escapeHtmlText(ACC.msg.text)}</p>`;
}

// Meldung nur in ihrem Feld austauschen – ein Neuzeichnen würde die Eingaben im Formular löschen
export function accSay(key, kind, text) {
  ACC.msg = { key, kind, text };
  const el = document.getElementById('acc-msg-' + key);
  if (el) el.innerHTML = accMsgHtml(key);
}

export function accBusy(form, on) {
  ACC.busy = on;
  form?.querySelectorAll('button, input').forEach(el => { el.disabled = on; });
}

export function renderAccountSettings() {
  // Nur an einer Stelle zeichnen (Fenster oder Einstellungen), sonst gäbe es die Felder und ihre IDs doppelt
  const inSeite = document.getElementById('account-profile'), inFenster = document.getElementById('account-modal-profile');
  if (!currentAuthUser && accImFenster()) closeModal('account-modal');
  const box = accImFenster() ? inFenster : inSeite;
  (box === inSeite ? inFenster : inSeite).innerHTML = '';
  box.classList.toggle('hidden', !currentAuthUser);
  if (!currentAuthUser) { box.innerHTML = ''; document.getElementById('account-logout').classList.add('hidden'); ACC.open = null; ACC.msg = null; return; }
  const u = currentAuthUser;
  const esc = escapeHtmlText;
  const input = 'mt-1 w-full bg-slate-800 border border-slate-600 rounded p-2 text-sm text-slate-100';
  const label = 'block text-[11px] text-slate-400';
  const save = 'rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3 py-1.5 font-semibold text-white transition';
  const row = (key, title, valueHtml, formHtml) => `
        <div class="py-3 border-b konto-linie space-y-2">
          <div class="flex items-center gap-3">
            <div class="flex-1 min-w-0">
              <span class="block text-[11px] text-slate-400">${title}</span>
              <span class="block text-sm text-slate-100 [overflow-wrap:anywhere]">${valueHtml}</span>
            </div>
            <button type="button" data-on-click="accSetOpen('${key}')" class="flex-shrink-0 rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition">${ACC.open === key ? 'Abbrechen' : 'Ändern'}</button>
          </div>
          ${ACC.open === key ? formHtml : ''}
          <div id="acc-msg-${key}" class="empty:hidden">${accMsgHtml(key)}</div>
        </div>`;

  const nameForm = `
        <form data-on-submit="accSaveName(event)" class="space-y-2 pt-1">
          <label class="${label}">Neuer Benutzername
            <input id="acc-name" data-acc-focus type="text" maxlength="30" value="${esc(getActiveUserName())}" autocomplete="nickname" autocapitalize="off" autocorrect="off" spellcheck="false" class="${input}">
          </label>
          <p class="text-[11px] text-slate-500 leading-snug">Mit dem neuen Namen meldest du dich auch an.</p>
          <button type="submit" class="${save}">Speichern</button>
        </form>`;

  const pending = u.new_email ? `<span class="block text-[11px] font-normal text-amber-300">Wartet auf Bestätigung: ${esc(u.new_email)}</span>` : '';
  const emailForm = `
        <form data-on-submit="accSaveEmail(event)" class="space-y-2 pt-1">
          <label class="${label}">Neue E-Mail-Adresse
            <input id="acc-email" data-acc-focus type="email" autocomplete="email" autocapitalize="off" spellcheck="false" class="${input}">
          </label>
          <p class="text-[11px] text-slate-500 leading-snug">Du bekommst eine Bestätigungsmail – meist an die bisherige und an die neue Adresse. Die neue Adresse gilt erst, wenn du die Links angeklickt hast; bis dahin meldest du dich wie gewohnt an.</p>
          <button type="submit" class="${save}">Bestätigungsmail senden</button>
        </form>`;

  const pwInput = (id, text, auto, extra = '') => `
        <label class="${label}">${text}
          <span class="relative block mt-1"><input id="${id}" type="password" autocomplete="${auto}" ${extra} class="${input.replace("mt-1 ", "")} pr-10"><button type="button" data-pw-toggle data-on-click="togglePasswordVisible(this)" aria-label="Passwort anzeigen" aria-pressed="false" class="pw-toggle absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-200"><svg class="pw-eye" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg><svg class="pw-eye-off hidden" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.2 3.1M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7c1.8 0 3.4-.5 4.8-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg></button></span>
        </label>`;
  const pwForm = `
        <form data-on-submit="accSavePassword(event)" class="space-y-2 pt-1">
          <input type="email" autocomplete="username" value="${esc(u.email || '')}" readonly tabindex="-1" aria-hidden="true" class="hidden">
          ${pwInput('acc-pw-old', 'Aktuelles Passwort', 'current-password', 'data-acc-focus')}
          ${pwInput('acc-pw-new', 'Neues Passwort', 'new-password', `minlength="6" data-on-input="renderPasswordStrength(this, 'acc-pw-strength')"`)}
          <div id="acc-pw-strength" class="pw-strength hidden" aria-live="polite"></div>
          ${pwInput('acc-pw-new2', 'Neues Passwort wiederholen', 'new-password', 'minlength="6"')}
          <button type="submit" class="${save}">Passwort ändern</button>
        </form>`;

  box.innerHTML = row('name', 'Benutzername', esc(getActiveUserName()), nameForm)
    + row('email', 'E-Mail-Adresse', esc(u.email || '–') + pending, emailForm)
    + row('password', 'Passwort', '••••••••', pwForm);
  document.getElementById('account-modal-logout').textContent = DEMO_AKTIV ? 'Demo beenden' : 'Abmelden';
  const aus = document.getElementById('account-logout');
  aus.classList.remove('hidden');
  aus.innerHTML = `<button type="button" data-on-click="logoutUser()" class="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 transition">${DEMO_AKTIV ? 'Demo beenden' : 'Abmelden'}</button>`;
}

export async function accSaveName(e) {
  e.preventDefault();
  if (ACC.busy || !currentAuthUser) return;
  const form = e.target;
  const name = (document.getElementById('acc-name')?.value || '').trim();
  if (name === getActiveUserName()) { ACC.open = null; renderAccountSettings(); return; }
  if (name.length < 2 || name.length > 30) return accSay('name', 'error', 'Der Benutzername muss 2 bis 30 Zeichen lang sein.');
  if (name.includes('@')) return accSay('name', 'error', 'Der Benutzername darf kein „@“ enthalten.');
  accBusy(form, true);
  const { data, error } = await supabaseClient.rpc('change_username', { p_new: name });
  if (error) {
    accBusy(form, false);
    const m = String(error.message || '');
    return accSay('name', 'error', /USERNAME_TAKEN/.test(m) ? 'Dieser Benutzername ist schon vergeben. Bitte wähle einen anderen.'
      : /USERNAME_LENGTH/.test(m) ? 'Der Benutzername muss 2 bis 30 Zeichen lang sein.'
      : /USERNAME_INVALID/.test(m) ? 'Der Benutzername darf kein „@“ enthalten.'
      : /change_username|schema cache|function/i.test(m) ? 'Umbenennen ist noch nicht eingerichtet (Datenbank-Update fehlt).'
      : `Speichern fehlgeschlagen: ${m}`);
  }
  const saved = typeof data === 'string' && data ? data : name;
  assignMyProfileName(saved);
  const uid = currentAuthUser.id;
  (socialFeed || []).forEach(p => { if (p && p.user_id === uid) p.username = saved; });
  // Name auch in den Kontodaten, damit er auf anderen Geräten schon vor dem Laden des Profils stimmt
  try { await supabaseClient.auth.updateUser({ data: { username: saved } }); } catch (err) { console.warn('user_metadata.username nicht aktualisiert:', err); }
  ACC.busy = false;
  ACC.open = null;
  ACC.msg = { key: 'name', kind: 'ok', text: `Gespeichert – du heißt jetzt „${saved}“.` };
  renderAccountSettings();
  renderHomeGreeting();
  if (typeof renderSocial === 'function') renderSocial();
}

export async function accSaveEmail(e) {
  e.preventDefault();
  if (ACC.busy || !currentAuthUser) return;
  const form = e.target;
  const email = (document.getElementById('acc-email')?.value || '').trim();
  if (!looksLikeEmail(email)) return accSay('email', 'error', 'Bitte gib eine gültige E-Mail-Adresse ein.');
  if (email.toLowerCase() === String(currentAuthUser.email || '').toLowerCase()) return accSay('email', 'error', 'Das ist bereits deine aktuelle E-Mail-Adresse.');
  accBusy(form, true);
  const { data, error } = await supabaseClient.auth.updateUser({ email }, { emailRedirectTo: authRedirectUrl() });
  if (error) {
    accBusy(form, false);
    const m = String(error.message || '');
    return accSay('email', 'error', /already|registered|exists/i.test(m) ? 'Zu dieser E-Mail-Adresse gibt es bereits ein Konto.' : authErrorText(error));
  }
  if (data?.user) assignCurrentAuthUser(data.user);
  ACC.busy = false;
  ACC.open = null;
  ACC.msg = { key: 'email', kind: 'ok', text: `Bestätigungsmail verschickt. Bitte klicke auf den Link in der Mail an ${email} – kommt auch eine Mail an deine bisherige Adresse, dort ebenfalls. Bis dahin bleibt deine bisherige Adresse gültig.` };
  renderAccountSettings();
}

export async function accSavePassword(e) {
  e.preventDefault();
  if (ACC.busy || !currentAuthUser) return;
  const form = e.target;
  const oldPw = document.getElementById('acc-pw-old')?.value || '';
  const pw = document.getElementById('acc-pw-new')?.value || '';
  const pw2 = document.getElementById('acc-pw-new2')?.value || '';
  if (!oldPw) return accSay('password', 'error', 'Bitte gib dein aktuelles Passwort ein.');
  if (pw.length < 6) return accSay('password', 'error', 'Das neue Passwort muss mindestens 6 Zeichen lang sein.');
  if (pw !== pw2) return accSay('password', 'error', 'Die beiden neuen Passwörter stimmen nicht überein.');
  if (pw === oldPw) return accSay('password', 'error', 'Das neue Passwort muss sich vom bisherigen unterscheiden.');
  accBusy(form, true);
  // Aktuelles Passwort prüfen: erneut anmelden (gleiches Konto, die geladenen Daten bleiben)
  const { error: authErr } = await supabaseClient.auth.signInWithPassword({ email: currentAuthUser.email, password: oldPw });
  if (authErr) {
    accBusy(form, false);
    return accSay('password', 'error', /invalid login credentials/i.test(String(authErr.message || '')) ? 'Das aktuelle Passwort stimmt nicht.' : authErrorText(authErr));
  }
  const { error } = await supabaseClient.auth.updateUser({ password: pw });
  if (error) {
    accBusy(form, false);
    const m = String(error.message || '');
    return accSay('password', 'error', /different from the old/i.test(m) ? 'Das neue Passwort muss sich vom bisherigen unterscheiden.'
      : /weak|characters/i.test(m) ? 'Das neue Passwort ist zu schwach. Nimm ein längeres mit Zahlen oder Sonderzeichen.'
      : `Speichern fehlgeschlagen: ${m}`);
  }
  ACC.busy = false;
  ACC.open = null;
  ACC.msg = { key: 'password', kind: 'ok', text: 'Passwort geändert.' };
  renderAccountSettings();
}

// Zurück aus der Mail „E-Mail-Adresse ändern“
export function accEmailChangeReturned(state) {
  if (state === 'done') {
    showAppToast(currentAuthUser?.email ? `Deine neue E-Mail-Adresse ${currentAuthUser.email} ist bestätigt.` : 'Deine neue E-Mail-Adresse ist bestätigt.');
  } else {
    showAppToast('Bestätigung angekommen. Bitte klicke auch auf den Link in der Mail an deine andere Adresse.');
  }
}

// --- PRIVATSPHÄRE CONTROL LOGIC ---
// Seit Phase B (21.12.2026) zeigt Einstellungen › Privatsphäre dieselbe Matrix wie der Social Tab (socPrivacyMatrixHtml in
// social.js): Spalte Freund*innen = privacySettings, Community/Kleingruppen = social_settings. „Alles aus“ ist dort der
// Hauptschalter der Spalte Freund*innen; die einzelnen Punkte behalten ihren Wert (alle Auswertungen prüfen allOff zuerst).
export function renderPrivacySettingsUI() {
  renderAccountSettings();
  const delBox = document.getElementById('account-delete-box');
  if (delBox) { delBox.classList.toggle('hidden', !currentAuthUser); delBox.classList.toggle('flex', !!currentAuthUser); }
  const box = document.getElementById('priv-matrix');
  if (!box) return;
  box.innerHTML = socPrivacySettingsHtml();
  if (currentAuthUser && !SOC.settingsLoaded) socLoadSettings().then(() => { const b = document.getElementById('priv-matrix'); if (b) b.innerHTML = socPrivacySettingsHtml(); });
}

export function privToggleFriendMaster() {
  const p = { ...privacySettings, allOff: !privacySettings.allOff };
  // Wieder an, aber kein einziger Punkt an (z. B. altes „Alles aus“, das alle Punkte ausgeschaltet hatte): Standard zurück
  if (!p.allOff && !Object.values(SOC_FRIEND).some(([k, d]) => (p[k] ?? d) === true)) {
    Object.values(SOC_FRIEND).forEach(([k, d]) => { p[k] = d; });
    p.shareEntries = true;
  }
  assignPrivacySettings(p);
  savePrivacySettings();
}
export function privToggleFriend(key) {
  const d = SOC_FRIEND[key];
  if (!d || privacySettings.allOff) return;
  assignPrivacySettings({ ...privacySettings, [d[0]]: !socFriendFlag(key) });
  savePrivacySettings();
  if (key === 'here') socUpdateHere(loadActiveSession(), true);
}
export function privToggleRequests() {
  assignPrivacySettings({ ...privacySettings, disableRequests: !privacySettings.disableRequests });
  savePrivacySettings();
}

export async function savePrivacySettings() {
  const lauf = persistPrivacySettings();
  socRenderPrivacy();
  if (!currentAuthUser) return;
  const ok = await lauf;
  socRenderPrivacy();   // nach einem Fehler stehen die Schalter wieder so, wie sie wirklich gelten
  if (ok) await loadFriendsAndSocialFeed();
  else showAppToast('Nicht gespeichert – es gilt weiter die bisherige Einstellung. Bitte prüfe deine Verbindung.');
}

// --- MEINE AKTIVITÄTSDATEN (Einstellungen › Privatsphäre) ---
// Ausblenden: nur die eigene Statistik, umkehrbar (hidden_in_stats bzw. lokal, falls die Spalte fehlt).
// Löschen: eigene Aktivität überall; die Route selbst nur, wenn sie abgebaut ist und in einer eigenen privaten Halle liegt –
// in Community-/Partnerhallen gehören Routen allen und werden für dich nur ausgeblendet. Feed-Einträge bleiben immer erhalten.
export const AD_PERIODS = [['30', '30 Tage'], ['90', '90 Tage'], ['365', '1 Jahr'], ['ALL', 'Gesamt'], ['CUSTOM', 'Eigener Zeitraum']];
export const AD_KINDS = [['all', 'Alles'], ['active', 'Mit Aktivität'], ['untouched', 'Ohne Aktivität'], ['sessions', 'Sessions'], ['hidden', 'Ausgeblendet']];
export const AD_PAGE = 60;
export const AD_CONFIRM_WORD = 'LÖSCHEN';
// edit: Bearbeitungsmodus – startet immer aus und schaltet sich beim Verlassen der Privatsphäre-Seite wieder aus
export let AD = { edit: false, gym: 'ALL', period: '30', from: '', to: '', kind: 'all', limit: AD_PAGE, withLog: false, confirm: null, busy: false };

export function adSetEditMode(on) {
  AD.edit = !!on;
  AD.confirm = null;
  AD.limit = AD_PAGE;
  renderActivityData();
}
export function openActivityData() {
  switchSubView('privacy');
  setTimeout(() => document.getElementById('activity-data')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
}
export function adSetFilter(key, value) {
  AD[key] = value;
  AD.limit = AD_PAGE;
  AD.confirm = null;
  renderActivityData();
}
export function adRange() {
  if (AD.period === 'ALL') return { start: null, end: null };
  if (AD.period === 'CUSTOM') return { start: AD.from ? Date.parse(AD.from + 'T00:00:00') : null, end: AD.to ? Date.parse(AD.to + 'T23:59:59') : null };
  return { start: Date.now() - parseInt(AD.period, 10) * 86400000, end: null };
}
export function adInRange(ts, rg) {
  if (rg.start == null && rg.end == null) return true;
  if (!ts) return false;
  return (rg.start == null || ts >= rg.start) && (rg.end == null || ts <= rg.end);
}
export const adGymOk = g => AD.gym === 'ALL' || g === AD.gym;
export const adSessionTs = s => (s.date && Date.parse(`${s.date}T12:00:00`)) || 0;
// Maßgebliches Datum: Durchstieg/Projektstart, bei Routen ohne Aktivität das Datum der Route
export const adRouteTs = r => (routeStatusOf(r) !== 'open' && getRouteStatusTimestamp(r)) || routeBaseTs(r);
// Eigene private Halle (keine Community-, Partner- oder geteilte Halle) – im Gastmodus sind alle Hallen privat
export function adGymIsPrivate(name) {
  const s = scales[name];
  if (!s) return false;
  return !currentAuthUser || (!!s.isOwner && !s.isPartner && !s.isCommunity);
}
export const adRouteDeletable = r => !!r.archivedAt && adGymIsPrivate(r.gymName);
export function adAllRoutes() {
  const seen = new Set();
  return mapRoutes.concat(archivedRoutes).filter(r => {
    const id = String(r.id);
    if (seen.has(id)) return false;
    seen.add(id);
    return adGymOk(r.gymName);
  });
}
export function adSessionHidden(s, extras) { return !!s.hiddenInStats || !!((extras || loadSessionExtras())[String(s.id)] || {}).hiddenInStats; }

export function adItems() {
  const rg = adRange(), k = AD.kind, extras = loadSessionExtras(), items = [];
  if (k !== 'sessions') adAllRoutes().forEach(r => {
    const hidden = !!r.interaction?.hiddenInStats;
    if (!hidden && !routeCountsInStats(r)) return;   // liegt vor einem Aktivitätsreset
    const ts = adRouteTs(r);
    if (!adInRange(ts, rg)) return;
    const active = routeStatusOf(r) !== 'open';
    if ((k === 'active' && !active) || (k === 'untouched' && active) || (k === 'hidden' && !hidden)) return;
    items.push({ kind: 'route', r, ts, hidden, active });
  });
  if (k === 'all' || k === 'sessions' || k === 'hidden') (sessions || []).forEach(s => {
    if (!adGymOk(s.gym)) return;
    const hidden = adSessionHidden(s, extras);
    if ((!hidden && !sessionCountsInStats(s, extras)) || (k === 'hidden' && !hidden)) return;
    const ts = adSessionTs(s);
    if (adInRange(ts, rg)) items.push({ kind: 'session', s, ts, hidden });
  });
  return items.sort((a, b) => (b.ts || 0) - (a.ts || 0));
}
export function adLogEntries() {
  const rg = adRange();
  return (entries || []).filter(e => adGymOk(e.gym) && adInRange(e.date ? Date.parse(`${e.date}T12:00:00`) : 0, rg));
}

// ---------- Darstellung ----------
export const adChip = (active, label, onclick) => `<button type="button" data-on-click="${onclick}" class="px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${active ? 'seg-an border-transparent' : 'border-slate-700 text-slate-300 hover:bg-slate-700'}">${label}</button>`;
export const adDate = ts => ts ? new Date(ts).toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' }) : 'ohne Datum';
export const adBtn = (label, title, onclick, cls = 'text-slate-300 hover:bg-slate-700') => `<button type="button" title="${title}" aria-label="${title}" data-on-click="${onclick}" ${AD.busy ? 'disabled' : ''} class="w-9 h-9 rounded-lg text-sm transition disabled:opacity-40 ${cls}">${label}</button>`;
export const AD_STATUS = { flashed: ['⚡ Flash', 'text-amber-300'], topped: ['🏆 Top', 'text-emerald-400'], project: ['🎯 Projekt', 'proj-farbe'] };

export function adRouteRowHtml(x) {
  const r = x.r, id = escapeHtmlText(String(r.id));
  const colorHex = holdColorBg(r.holdColor), isLight = holdColorIsLight(r.holdColor);
  const grade = routeIsClimb(r) ? climbGradeIcon(r) : String(r.grade || '?').replace(/^Level\s*/i, '');
  const st = AD_STATUS[routeStatusOf(r)] || ['Ohne Aktivität', 'text-slate-500'];
  const where = [ownProjectName(r) ? routeLabel(r) : '', [r.gymName, r.sectorName, r.archivedAt ? 'abgebaut' : ''].filter(Boolean).join(' • ')].filter(Boolean).join(' · ');
  const editable = !r.archivedAt && mapRoutes.some(m => String(m.id) === String(r.id));
  return `<div class="flex items-center gap-2.5 py-2.5 ${x.hidden ? 'opacity-50' : ''}">
        <span class="w-8 h-8 rounded-full border-2 flex items-center justify-center font-bold text-[10px] flex-shrink-0" style="background:${colorHex};border-color:${isLight ? '#1c1c1e' : '#ffffff'};color:${isLight ? '#1c1c1e' : '#ffffff'}${grade.length > 3 ? ';font-size:8px' : ''}">${escapeHtmlText(grade)}</span>
        <span class="flex-1 min-w-0">
          <span class="block text-xs font-semibold text-slate-200 truncate">${escapeHtmlText(ownRouteLabel(r))}${x.hidden ? ' <span class="text-[10px] font-normal text-slate-400">· ausgeblendet</span>' : ''}</span>
          <span class="block text-[10px] text-slate-500 truncate">${escapeHtmlText(where)}</span>
          <span class="block text-[10px] ${st[1]}">${st[0]} <span class="text-slate-500">· ${adDate(x.ts)}</span></span>
        </span>
        <span class="flex flex-shrink-0 -mr-2">
          ${editable ? adBtn('✏️', 'Bearbeiten', `openMapInteractionModal('${id}')`) : ''}
          ${adBtn(x.hidden ? '👁️' : '🙈', x.hidden ? 'Wieder einblenden' : 'Aus Statistik ausblenden', `adToggleHidden('route', '${id}')`)}
          ${adBtn('🗑️', 'Löschen', `adDeleteOne('route', '${id}')`, 'text-red-300 hover:bg-red-900/40')}
        </span>
      </div>`;
}
export function adSessionRowHtml(x) {
  const s = x.s, id = escapeHtmlText(String(s.id));
  const nRoutes = new Set(routeActivities.filter(a => a.sessionId === String(s.id)).map(a => a.routeId)).size;
  const info = [adDate(x.ts), s.durationMinutes ? `${s.durationMinutes} min` : '', nRoutes ? `${nRoutes} ${nRoutes === 1 ? 'Route' : 'Routen'}` : ''].filter(Boolean).join(' · ');
  return `<div class="flex items-center gap-2.5 py-2.5 ${x.hidden ? 'opacity-50' : ''}">
        <span class="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-sm flex-shrink-0">📅</span>
        <span class="flex-1 min-w-0">
          <span class="block text-xs font-semibold text-slate-200 truncate">Session${s.gym ? ' · ' + escapeHtmlText(s.gym) : ''}${x.hidden ? ' <span class="text-[10px] font-normal text-slate-400">· ausgeblendet</span>' : ''}</span>
          <span class="block text-[10px] text-slate-500 truncate">${escapeHtmlText(info)}</span>
        </span>
        <span class="flex flex-shrink-0 -mr-2">
          ${adBtn('✏️', 'Bearbeiten', `adEditSession('${id}')`)}
          ${adBtn(x.hidden ? '👁️' : '🙈', x.hidden ? 'Wieder einblenden' : 'Aus Statistik ausblenden', `adToggleHidden('session', '${id}')`)}
          ${adBtn('🗑️', 'Löschen', `adDeleteOne('session', '${id}')`, 'text-red-300 hover:bg-red-900/40')}
        </span>
      </div>`;
}

export function renderActivityData() {
  const view = document.getElementById('view-privacy');
  if (!view || view.classList.contains('hidden')) return;
  if (AD.gym !== 'ALL' && !scales[AD.gym]) AD.gym = 'ALL';

  // Ohne Bearbeitungsmodus nichts laden und nichts zum Löschen anbieten
  document.getElementById('ad-edit-toggle').checked = AD.edit;
  document.getElementById('ad-body').classList.toggle('hidden', !AD.edit);
  document.getElementById('activity-danger').classList.toggle('hidden', !AD.edit);
  if (!AD.edit) {
    ['ad-summary', 'ad-list', 'ad-danger'].forEach(id => { document.getElementById(id).innerHTML = ''; });
    return;
  }

  const gymSel = document.getElementById('ad-gym');
  gymSel.innerHTML = '<option value="ALL">Alle Hallen</option>' + gymOptionsHtml();
  gymSel.value = AD.gym;
  document.getElementById('ad-periods').innerHTML = AD_PERIODS.map(([k, l]) => adChip(AD.period === k, l, `adSetFilter('period', '${k}')`)).join('');
  document.getElementById('ad-custom').classList.toggle('hidden', AD.period !== 'CUSTOM');
  document.getElementById('ad-from').value = AD.from;
  document.getElementById('ad-to').value = AD.to;
  document.getElementById('ad-kinds').innerHTML = AD_KINDS.map(([k, l]) => adChip(AD.kind === k, l, `adSetFilter('kind', '${k}')`)).join('');

  const items = adItems();
  const nRoutes = items.filter(x => x.kind === 'route').length, nActive = items.filter(x => x.active).length;
  const nSess = items.filter(x => x.kind === 'session').length, nHidden = items.filter(x => x.hidden).length;
  const bulkBtn = (label, onclick) => `<button type="button" data-on-click="${onclick}" ${AD.busy ? 'disabled' : ''} class="px-3 py-1.5 rounded-lg border border-slate-600 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40">${label}</button>`;
  document.getElementById('ad-summary').innerHTML = items.length ? `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-slate-300">${nRoutes} ${nRoutes === 1 ? 'Route' : 'Routen'} (${nActive} mit Aktivität) · ${nSess} ${nSess === 1 ? 'Session' : 'Sessions'}${nHidden ? ` · ${nHidden} ausgeblendet` : ''}</span>
          <span class="flex flex-wrap gap-1.5">
            ${nHidden < items.length ? bulkBtn('🙈 Alle angezeigten ausblenden', 'adBulkHidden(true)') : ''}
            ${nHidden ? bulkBtn('👁️ Alle angezeigten einblenden', 'adBulkHidden(false)') : ''}
          </span>
        </div>` : '';
  document.getElementById('ad-list').innerHTML = items.length
    ? items.slice(0, AD.limit).map(x => x.kind === 'route' ? adRouteRowHtml(x) : adSessionRowHtml(x)).join('')
      + (items.length > AD.limit ? `<button type="button" data-on-click="adShowMore()" class="w-full py-2 text-xs font-semibold text-emerald-400 hover:text-emerald-300">Weitere ${Math.min(AD_PAGE, items.length - AD.limit)} von ${items.length - AD.limit} anzeigen</button>` : '')
    : '<p class="text-xs text-slate-500 text-center py-6">Keine Einträge für diese Auswahl.</p>';
  renderActivityDanger(items);
}

export function renderActivityDanger(items) {
  const box = document.getElementById('ad-danger');
  if (!box) return;
  const gymTxt = AD.gym === 'ALL' ? 'allen Hallen' : `„${escapeHtmlText(AD.gym)}“`;
  const redBtn = (label, onclick, disabled) => `<button type="button" data-on-click="${onclick}" ${disabled || AD.busy ? 'disabled' : ''} class="px-3 py-1.5 rounded-lg border border-red-500/60 text-[11px] font-bold text-red-300 hover:bg-red-900/40 disabled:opacity-40 disabled:cursor-not-allowed">${label}</button>`;
  let html = `
        <div class="bg-slate-900/50 border border-slate-700 rounded-xl p-3 space-y-2">
          <span class="font-bold text-slate-200 block">Angezeigte Einträge löschen</span>
          <span class="text-slate-400 text-[11px] block">Löscht alles, was oben bei „Meine Aktivitätsdaten“ angezeigt wird (${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'}).</span>
          ${AD.kind === 'all' ? `<label class="flex items-center gap-2 text-[11px] text-slate-300"><input type="checkbox" ${AD.withLog ? 'checked' : ''} data-on-change="adSetWithLog(this.checked)" class="accent-red-500"> Logbucheinträge im selben Zeitraum mitlöschen</label>` : ''}
          ${redBtn('🗑️ Löschen …', "adAskConfirm('period')", !items.length && !(AD.withLog && AD.kind === 'all' && adLogEntries().length))}
        </div>
        <div class="bg-slate-900/50 border border-slate-700 rounded-xl p-3 space-y-2">
          <span class="font-bold text-slate-200 block">Aktivitätsreset</span>
          <span class="text-slate-400 text-[11px] block">Komplett neu anfangen in ${gymTxt}: löscht alle deine Tops, Projekte, Versuche, Bewertungen, Sessions und Logbucheinträge sowie die abgebauten Routen vergangener Umschraubzyklen deiner eigenen Hallen. In Community- und Partnerhallen bleiben abgebaute Routen für die anderen erhalten, zählen in deiner Statistik aber nicht mehr. Aktuelle Routen, die vorher geschraubt wurden, zählen erst wieder, wenn du sie erneut kletterst. Hallenprofile und aktuelle Routen bleiben erhalten.</span>
          ${redBtn('♻️ Neu anfangen …', "adAskConfirm('reset')")}
        </div>`;
  if (AD.confirm) {
    html += `
        <div id="ad-confirm" class="bg-red-950/40 border border-red-500/60 rounded-xl p-3 space-y-2">
          <span class="font-bold text-red-200 block">${AD.confirm.type === 'reset' ? 'Aktivitätsreset bestätigen' : 'Löschen bestätigen'}</span>
          <ul class="list-disc pl-5 text-[11px] text-slate-300 space-y-0.5">${AD.confirm.lines.map(l => `<li>${l}</li>`).join('')}</ul>
          <label class="block text-[11px] text-slate-300">Zum Bestätigen <b>${AD_CONFIRM_WORD}</b> eintippen:
            <input id="ad-confirm-input" type="text" autocomplete="off" data-on-input="adCheckConfirmWord(this.value)" class="mt-1 w-full rounded-lg border border-red-500/50 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100">
          </label>
          <div class="flex gap-2">
            <button type="button" id="ad-confirm-go" disabled data-on-click="adRunConfirmed()" class="px-3 py-1.5 rounded-lg bg-red-600 text-[11px] font-bold text-white hover:bg-red-500 disabled:opacity-40 disabled:cursor-not-allowed">${AD.busy ? 'Wird gelöscht …' : 'Endgültig löschen'}</button>
            <button type="button" data-on-click="adCancelConfirm()" class="px-3 py-1.5 rounded-lg border border-slate-600 text-[11px] font-semibold text-slate-300 hover:bg-slate-700">Abbrechen</button>
          </div>
        </div>`;
  }
  box.innerHTML = html;
}

// ---------- Pläne (was genau wird gelöscht?) ----------
export function adPlanPeriod() {
  const items = adItems();
  return {
    routes: items.filter(x => x.kind === 'route').map(x => x.r),
    sessions: items.filter(x => x.kind === 'session').map(x => x.s),
    logs: AD.withLog && AD.kind === 'all' ? adLogEntries() : []
  };
}
export function adPlanReset() {
  return {
    routes: adAllRoutes(),
    sessions: (sessions || []).filter(s => adGymOk(s.gym)),
    logs: (entries || []).filter(e => AD.gym === 'ALL' || e.gym === AD.gym)
  };
}
export function adPlanLines(plan, type) {
  const n = (c, one, many) => `${c} ${c === 1 ? one : many}`;
  const active = plan.routes.filter(r => routeStatusOf(r) !== 'open').length;
  const del = plan.routes.filter(adRouteDeletable).length;
  const lines = [];
  if (type === 'reset') {
    lines.push(`Halle: ${AD.gym === 'ALL' ? 'alle Hallen' : escapeHtmlText(AD.gym)}`);
    lines.push(`${n(active, 'Route', 'Routen')} mit Aktivität (Tops, Projekte, Versuche, Bewertungen) werden zurückgesetzt`);
  } else {
    lines.push(`${n(plan.routes.length, 'Route wird', 'Routen werden')} aus deiner Statistik entfernt (davon ${active} mit Aktivität)`);
  }
  if (del) lines.push(`${n(del, 'abgebaute Route', 'abgebaute Routen')} deiner eigenen Hallen ${del === 1 ? 'wird' : 'werden'} endgültig gelöscht`);
  if (plan.routes.some(r => !adGymIsPrivate(r.gymName))) lines.push('Routen in Community- und Partnerhallen bleiben für alle anderen unverändert');
  lines.push(`${n(plan.sessions.length, 'Session', 'Sessions')}, ${n(plan.logs.length, 'Logbucheintrag', 'Logbucheinträge')}`);
  if (active) lines.push(acceptedCommunities().length
    ? 'Gelöschte Tops zählen auch in laufenden Challenges und in der gemeinsamen Community-Statistik nicht mehr'
    : 'Gelöschte Tops zählen auch in laufenden Challenges nicht mehr');
  lines.push('Feed-Einträge bleiben erhalten');
  return lines;
}
export function adAskConfirm(type) {
  const plan = type === 'reset' ? adPlanReset() : adPlanPeriod();
  AD.confirm = { type, lines: adPlanLines(plan, type) };
  renderActivityData();
  const el = document.getElementById('ad-confirm');
  if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); document.getElementById('ad-confirm-input')?.focus({ preventScroll: true }); }
}

// ---------- Speichern ----------
export const adChunks = (arr, size = 100) => { const out = []; for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size)); return out; };
export const adMissingColumn = err => !!err && /hidden_in_stats|column|schema cache/i.test(err.message || '');
export async function adDb(promise) { const { data, error } = await promise; if (error) throw error; return data; }

export function adLocalRouteHidden(ids, hidden) {
  ids.forEach(id => {
    const k = String(id), x = routeExtras[k] || {};
    if (hidden) routeExtras[k] = { ...x, hiddenInStats: true };
    else if (x.hiddenInStats) delete x.hiddenInStats;
  });
  saveRouteExtras();
}
export function adLocalSessionHidden(ids, hidden) {
  const x = loadSessionExtras();
  ids.forEach(id => {
    const k = String(id);
    if (hidden) x[k] = { ...(x[k] || {}), hiddenInStats: true };
    else if (x[k]) delete x[k].hiddenInStats;
  });
  try { localStorage.setItem(SESSION_DISC_STORE, JSON.stringify(x)); } catch (e) { /* ignore */ }
}
// Lokale Fortschrittsdaten einer Route (Status-Ersatz, Versuche, Zeitstempel) entfernen
export function adClearLocalActivity(ids) {
  ids.forEach(id => {
    const k = String(id), x = routeExtras[k];
    if (x) ['status', 'attempts', 'projectAt', 'toppedAt', 'hiddenInStats'].forEach(f => delete x[f]);
    delete routeStatusTimes[k];
  });
  saveRouteExtras();
  saveStorage('boulder_route_status_times', routeStatusTimes);
}

export async function adSetRoutesHidden(routes, hidden) {
  const ids = routes.map(r => String(r.id));
  if (!ids.length) return;
  if (!currentAuthUser) {
    routes.forEach(r => { r.interaction = { ...(r.interaction || { status: 'open', rating: 0, comment: '' }), hiddenInStats: hidden }; });
    adLocalRouteHidden(ids, hidden);
    return;
  }
  const me = currentAuthUser.id;
  try {
    for (const part of adChunks(ids)) {
      // Vorhandene Einträge nur am Schalter ändern (Status bleibt unberührt), fehlende beim Ausblenden neu anlegen
      const updated = await adDb(supabaseClient.from('map_route_interactions').update({ hidden_in_stats: hidden }).eq('user_id', me).in('route_id', part).select('route_id'));
      const done = new Set((updated || []).map(u => String(u.route_id)));
      const missing = part.filter(id => !done.has(id));
      if (hidden && missing.length) await adDb(supabaseClient.from('map_route_interactions').insert(missing.map(id => ({ route_id: id, user_id: me, status: 'open', hidden_in_stats: true }))));
    }
    adLocalRouteHidden(ids, false);
  } catch (err) {
    if (!adMissingColumn(err)) throw err;
    adLocalRouteHidden(ids, hidden);   // Spalte fehlt (supabase_activity_data.sql nicht ausgeführt): nur auf diesem Gerät
  }
}
export async function adSetSessionsHidden(list, hidden) {
  const ids = list.map(s => s.id);
  if (!ids.length) return;
  if (!currentAuthUser) {
    list.forEach(s => { s.hiddenInStats = hidden; });
    saveStorage('boulder_sessions', sessions);
    adLocalSessionHidden(ids, hidden);
    return;
  }
  try {
    for (const part of adChunks(ids)) await adDb(supabaseClient.from('sessions').update({ hidden_in_stats: hidden }).in('id', part));
    adLocalSessionHidden(ids, false);
  } catch (err) {
    if (!adMissingColumn(err)) throw err;
    adLocalSessionHidden(ids, hidden);
  }
}

// Routen aus der eigenen Statistik löschen: abgebaute Routen eigener Hallen endgültig, sonst eigene Aktivität löschen + ausblenden
export async function adDeleteRoutes(routes) {
  const del = routes.filter(adRouteDeletable), keep = routes.filter(r => !adRouteDeletable(r));
  const delIds = del.map(r => String(r.id)), keepIds = keep.map(r => String(r.id));
  if (currentAuthUser) {
    const me = currentAuthUser.id;
    for (const part of adChunks(delIds)) await adDb(supabaseClient.from('gym_map_routes').delete().in('id', part));
    for (const part of adChunks(keepIds)) await adDb(supabaseClient.from('map_route_interactions').delete().eq('user_id', me).in('route_id', part));
  } else {
    const delSet = new Set(delIds);
    assignMapRoutes(mapRoutes.filter(r => !delSet.has(String(r.id))));
    assignArchivedRoutes(archivedRoutes.filter(r => !delSet.has(String(r.id))));
    keep.forEach(r => { r.interaction = { status: 'open', rating: 0, comment: '' }; });
    saveStorage('boulder_map_routes', mapRoutes);
    saveStorage('boulder_archived_routes', archivedRoutes);
  }
  delIds.forEach(id => { delete routeExtras[id]; });
  adClearLocalActivity(delIds.concat(keepIds));
  await routeActsDeleteForRoutes(delIds.concat(keepIds));
  await adSetRoutesHidden(keep, true);
}
export async function adDeleteSessions(list) {
  const ids = list.map(s => s.id);
  if (!ids.length) return;
  if (currentAuthUser) for (const part of adChunks(ids)) await adDb(supabaseClient.from('sessions').delete().in('id', part));
  else { const set = new Set(ids.map(String)); assignSessions(sessions.filter(s => !set.has(String(s.id)))); saveStorage('boulder_sessions', sessions); }
  const freed = new Set(ids.map(String));
  routeActivities.forEach(a => { if (freed.has(a.sessionId)) a.sessionId = null; });
  routeActsSaveLocal();
  adLocalSessionHidden(ids, false);
}
export async function adDeleteLogs(list) {
  const ids = list.map(e => e.id);
  if (!ids.length) return;
  if (currentAuthUser) for (const part of adChunks(ids)) await adDb(supabaseClient.from('log_entries').delete().in('id', part));
  else { const set = new Set(ids.map(String)); assignEntries(entries.filter(e => !set.has(String(e.id)))); saveStorage('boulder_entries', entries); }
}

export async function adRunReset() {
  const plan = adPlanReset(), gym = AD.gym;
  const del = plan.routes.filter(adRouteDeletable), delIds = del.map(r => String(r.id));
  const allIds = plan.routes.map(r => String(r.id));
  if (currentAuthUser) {
    const me = currentAuthUser.id;
    if (gym === 'ALL') await adDb(supabaseClient.from('map_route_interactions').delete().eq('user_id', me));
    else for (const part of adChunks(allIds)) await adDb(supabaseClient.from('map_route_interactions').delete().eq('user_id', me).in('route_id', part));
    for (const part of adChunks(delIds)) await adDb(supabaseClient.from('gym_map_routes').delete().in('id', part));
    const scoped = q => gym === 'ALL' ? q.eq('user_id', me) : q.eq('user_id', me).eq('gym', gym);
    await adDb(scoped(supabaseClient.from('sessions').delete()));
    await adDb(scoped(supabaseClient.from('log_entries').delete()));
  } else {
    const delSet = new Set(delIds);
    assignMapRoutes(mapRoutes.filter(r => !delSet.has(String(r.id))));
    assignArchivedRoutes(archivedRoutes.filter(r => !delSet.has(String(r.id))));
    plan.routes.forEach(r => { r.interaction = { status: 'open', rating: 0, comment: '' }; });
    assignSessions(sessions.filter(s => !adGymOk(s.gym)));
    assignEntries(entries.filter(e => !(gym === 'ALL' || e.gym === gym)));
    saveStorage('boulder_map_routes', mapRoutes);
    saveStorage('boulder_archived_routes', archivedRoutes);
    saveStorage('boulder_sessions', sessions);
    saveStorage('boulder_entries', entries);
  }
  delIds.forEach(id => { delete routeExtras[id]; });
  adClearLocalActivity(allIds);
  await routeActsDeleteForRoutes(allIds);
  adLocalSessionHidden(plan.sessions.map(s => s.id), false);

  // Startdatum merken: ältere Routen zählen nur noch, wenn sie danach geklettert werden
  const now = new Date().toISOString();
  const statsSince = gym === 'ALL' ? { ALL: now } : { ...(privacySettings.statsSince || {}), [gym]: now };
  assignPrivacySettings({ ...privacySettings, statsSince });
  if (!(await persistPrivacySettings())) throw new Error('Das Startdatum konnte nicht gespeichert werden.');
}

export async function adRefresh() {
  if (currentAuthUser) { await challengesOnRouteSaved(); await fetchAllUserDataFromSupabase(); }
  else { applyRouteExtras(); renderAllViews(); }
}
export async function adRun(task) {
  if (AD.busy) return;
  AD.busy = true;
  renderActivityData();
  try { await task(); }
  catch (err) { console.error('Aktivitätsdaten:', err); alert('Fehler beim Speichern: ' + (err.message || err)); }
  AD.busy = false;
  AD.confirm = null;
  await adRefresh();
  renderActivityData();
}

// ---------- Aktionen ----------
export const adFindRoute = id => mapRoutes.concat(archivedRoutes).find(r => String(r.id) === String(id));
export const adFindSession = id => (sessions || []).find(s => String(s.id) === String(id));
export function adEditSession(id) { const s = adFindSession(id); if (s) openSessionModal(s.id); }
export function adToggleHidden(kind, id) {
  if (kind === 'route') {
    const r = adFindRoute(id);
    if (r) adRun(() => adSetRoutesHidden([r], !r.interaction?.hiddenInStats));
  } else {
    const s = adFindSession(id);
    if (s) adRun(() => adSetSessionsHidden([s], !adSessionHidden(s)));
  }
}
export async function adDeleteOne(kind, id) {
  if (kind === 'route') {
    const r = adFindRoute(id);
    if (!r) return;
    const msg = adRouteDeletable(r)
      ? 'Diese abgebaute Route endgültig löschen? Sie verschwindet damit auch aus deiner Statistik.'
      : `Deine Aktivität an dieser Route (Status, Versuche, Bewertung) löschen und die Route aus deiner Statistik entfernen?${adGymIsPrivate(r.gymName) ? '' : '\n\nDie Route selbst bleibt für alle anderen Mitglieder der Halle erhalten.'}`;
    if (await uiConfirm(msg)) adRun(() => adDeleteRoutes([r]));
  } else {
    const s = adFindSession(id);
    if (s && await uiConfirm('Diese Session endgültig löschen?')) adRun(() => adDeleteSessions([s]));
  }
}
export async function adBulkHidden(hidden) {
  const items = adItems().filter(x => x.hidden !== hidden);
  if (!items.length) return;
  if (!await uiConfirm(`${items.length} ${items.length === 1 ? 'Eintrag' : 'Einträge'} ${hidden ? 'aus deiner Statistik ausblenden' : 'wieder einblenden'}?`)) return;
  adRun(async () => {
    await adSetRoutesHidden(items.filter(x => x.kind === 'route').map(x => x.r), hidden);
    await adSetSessionsHidden(items.filter(x => x.kind === 'session').map(x => x.s), hidden);
  });
}
export function adRunConfirmed() {
  const input = document.getElementById('ad-confirm-input');
  if (!AD.confirm || !input || input.value.trim().toUpperCase() !== AD_CONFIRM_WORD) return;
  if (AD.confirm.type === 'reset') { adRun(adRunReset); return; }
  const plan = adPlanPeriod();
  adRun(async () => {
    await adDeleteRoutes(plan.routes);
    await adDeleteSessions(plan.sessions);
    await adDeleteLogs(plan.logs);
  });
}

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
export function damCheckConfirmWord(v) {
  document.getElementById('dam-submit').disabled = !['LÖSCHEN', 'DELETE'].includes(String(v).trim().toUpperCase());
}
export function adShowMore() { AD.limit += AD_PAGE; renderActivityData(); }
export function adSetWithLog(on) { AD.withLog = on; AD.confirm = null; renderActivityData(); }
export function adCheckConfirmWord(v) { document.getElementById('ad-confirm-go').disabled = String(v).trim().toUpperCase() !== AD_CONFIRM_WORD; }
export function adCancelConfirm() { AD.confirm = null; renderActivityData(); }
