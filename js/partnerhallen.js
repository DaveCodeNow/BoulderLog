/* Boulderlytics – Partnerhallen: Zugang, Rechte, Hallenadmin, Hallenprofil, Routesetter.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './startseite.js'; // Ladereihenfolge: dieses Modul läuft direkt nach startseite.js
import { supabaseClient } from './supabase-start.js';
import { CONSTRUCTION_ICON_SVG, OUTDATED_ICON_SVG, PARTNER_MAX_SETTERS, PARTNER_ROLE_RANK, PARTNER_VIEW_CAP,
  assignMapEditMode, assignPartnerAdminData, assignPartnerOfficialChallenges, assignPartnerProfiles,
  assignPendingMapGym, assignPendingPartnerCreate, currentAuthUser, fillPartnerIcons, gymLevelLayouts, loadStorage,
  mapEditMode, partnerAdminData, partnerIconHtml, partnerOfficialChallenges, partnerProfiles, saveStorage, scales,
  uiLocale } from './kern.js';
import { fetchAllUserDataFromSupabase } from './sync.js';
import { PARTNER_UI_ROLES, assignPartnerUiRole, closeMapEditMenu, currentTab, initMapGymDropdown, partnerUiRole,
  populateFilterLevelDropdowns, switchView, updateMapEditModeUI, updateMapPartnerLogo } from './navigation.js';
import { getMapGymName, layoutHasShapes, renderMapView } from './karte-ansicht.js';
import { openMapBuilder } from './karte-bau.js';
import { escapeHtmlText, jsAttrArg } from './routen.js';
import { closeModal, openAuthModal, openModal } from './anmeldung.js';
import { communityRightsText } from './community.js';
import { PARTNER_ROLE_LABELS, renderHome, renderHomeFocus, renderHomeHighlights, renderHomeOnboarding,
  renderHomeToday } from './startseite.js';
import { getSectorStatus, partnerOpsGymName, partnerPlanSetterColor, renderPartnerOps } from './hallenplan.js';
import { partnerCodeUntil } from './einladungen.js';
import { renderLoose } from './lose.js';
import { compressImageFile, openCustomScaleModal, renderGymScalesView } from './logbuch-hallen.js';
import { gymPauseOpen } from './statistik-basis.js';
import { renderStatsAll } from './statistik.js';
import { chCountdown, chFmtDate, chFmtMinutes, chIsRelative, chState, chSwitchTab,
  openChallengesModal } from './challenges.js';
// ---------- Ende Importe ----------

// ---------- Zugang zur Testübersicht (Hallenadmin / Routesetter / Theke) ----------
// Normale Nutzer*innen sehen nur die Nutzeransicht. Den Umschalter bekommen:
//  - wer eine Partnerhalle besitzt (Hallenadmin),
//  - wer in einer Partnerhalle Routesetter- oder Thekenrolle hat,
//  - Tester*innen, die die App einmal mit ?testui=1 öffnen (zurücknehmen mit ?testui=0).
// Das ist nur die Oberfläche – was jemand wirklich darf, prüft weiterhin die Datenbank (RLS).
export const TEST_UI_KEY = 'boulder_test_ui';
export let partnerAccessKnown = false;   // erst nach dem Laden der Partnerhallen wissen wir, wer Personal ist
(function captureTestUiFlag() {
  try {
    const params = new URLSearchParams(location.search);
    if (!params.has('testui')) return;
    saveStorage(TEST_UI_KEY, params.get('testui') !== '0');
    params.delete('testui');
    const q = params.toString();
    history.replaceState(null, '', location.pathname + (q ? `?${q}` : '') + location.hash);
  } catch (e) { /* egal */ }
})();

export function partnerStaffAccess() {
  const gyms = Object.values(scales).filter(s => s.isPartner);
  return {
    admin: gyms.some(s => s.isOwner),
    setter: gyms.some(s => !s.isOwner && s.memberRole === 'routesetter'),
    counter: gyms.some(s => !s.isOwner && s.memberRole === 'counter_staff'),
    testUi: !!loadStorage(TEST_UI_KEY, false)
  };
}
export function canUseTestOverview() {
  if (!currentAuthUser) return false;
  const a = partnerStaffAccess();
  return a.admin || a.setter || a.counter || a.testUi;
}

export function setPartnerUiRole(role) {
  if (!PARTNER_UI_ROLES.includes(role)) return;
  if (role !== 'user' && partnerAccessKnown && !canUseTestOverview()) role = 'user';   // kein Personal: nur Nutzeransicht
  assignPartnerUiRole(role);
  saveStorage('boulder_partner_ui_preview', role);
  if (mapEditMode) {
    assignMapEditMode(false);
    updateMapEditModeUI();
  }
  closeMapEditMenu();
  // Rechte hängen an der Ansicht: Hallenkarten, Karte (ausgeblendete Routen, FAB) und Startseite neu zeichnen
  renderGymScalesView();
  if (currentTab === 'map') renderMapView();
  if (currentTab === 'home') renderHome();
  if (currentTab === 'stats') renderStatsAll();
  renderPartnerRoleUi();
}

export function openMissionModal() {
  if (partnerUiRole !== 'user') return;
  openModal('mission-modal');
}

export function renderPartnerRoleUi() {
  // Testübersicht nur für Hallenpersonal; alle anderen werden (sobald die Partnerhallen geladen sind) auf die Nutzeransicht gesetzt
  const staff = canUseTestOverview();
  document.getElementById('partner-role-switcher')?.classList.toggle('hidden', !staff);
  if (!staff && partnerUiRole !== 'user' && partnerAccessKnown) {
    assignPartnerUiRole('user');
    saveStorage('boulder_partner_ui_preview', 'user');
    renderGymScalesView();   // ruft renderPartnerRoleUi erneut auf – jetzt mit Nutzeransicht
    if (currentTab === 'map') renderMapView();
    return;
  }

  const roleLabel = document.getElementById('partner-role-label');
  if (roleLabel) roleLabel.innerText = PARTNER_ROLE_LABELS[partnerUiRole] || PARTNER_ROLE_LABELS.user;

  document.querySelectorAll('[data-partner-role]').forEach(button => {
    const active = button.dataset.partnerRole === partnerUiRole;
    button.classList.toggle('bg-emerald-600', active);
    button.classList.toggle('text-white', active);
    button.classList.toggle('text-slate-400', !active);
    button.setAttribute('aria-pressed', String(active));
  });

  const visibleHome = {
    user: 'partner-home-user',
    hall_admin: 'partner-home-admin',
    routesetter: 'partner-home-setter',
    counter_staff: 'partner-home-counter'
  }[partnerUiRole];
  ['partner-home-user', 'partner-home-admin', 'partner-home-setter', 'partner-home-counter'].forEach(id => {
    document.getElementById(id)?.classList.toggle('hidden', id !== visibleHome);
  });
  document.querySelectorAll('[data-user-home-only]').forEach(section => {
    section.classList.toggle('hidden', partnerUiRole !== 'user');
  });
  renderHomeOnboarding(); renderLoose(); renderHomeHighlights(); renderHomeFocus(); renderHomeToday();

  document.getElementById('partner-settings-user')?.classList.toggle('hidden', partnerUiRole !== 'user');
  // Missionsstatement per Logo nur in der Nutzer*innen-Ansicht
  const logoBtn = document.getElementById('home-logo-btn');
  if (logoBtn) { logoBtn.disabled = partnerUiRole !== 'user'; logoBtn.title = logoBtn.disabled ? '' : 'Unsere Mission'; }
  document.getElementById('partner-settings-admin')?.classList.toggle('hidden', partnerUiRole !== 'hall_admin');
  document.getElementById('partner-settings-readonly')?.classList.toggle('hidden', !['routesetter', 'counter_staff'].includes(partnerUiRole));
  document.getElementById('personal-gym-create-btn')?.classList.toggle('hidden', partnerUiRole !== 'user');
  document.getElementById('gym-scales-container')?.classList.toggle('hidden', !['user', 'hall_admin'].includes(partnerUiRole));
  renderPartnerAdminGymOptions();

  const isAdmin = partnerUiRole === 'hall_admin';
  document.getElementById('partner-admin-stats')?.classList.toggle('hidden', !isAdmin);
  ['gs-panel', 'gs-cards'].forEach(id => {
    document.getElementById(id)?.classList.toggle('hidden', isAdmin);
  });

  // Hallenkarte: Baumodus-FAB nur, wenn hier Routen gesetzt werden dürfen (eigene Halle, Hallenadmin, Routesetter)
  const selectedGym = document.getElementById('map-gym-select')?.value;
  const selectedPartner = !!scales[selectedGym]?.isPartner;
  if (isReadOnlyPartnerGym(selectedGym) && mapEditMode) {
    assignMapEditMode(false);
    updateMapEditModeUI();
  }
  document.getElementById('map-fab-edit-btn')?.classList.toggle('hidden', !canCreatePartnerRoute(selectedGym));
  document.getElementById('map-gym-partner-icon')?.classList.toggle('hidden', !selectedPartner);
  document.getElementById('map-fab-gym-partner')?.classList.toggle('hidden', !selectedPartner);
  const selectedCommunity = !!scales[selectedGym]?.isCommunity;
  document.getElementById('map-gym-community-icon')?.classList.toggle('hidden', !selectedCommunity);
  document.getElementById('map-gym-pause-icon')?.classList.toggle('hidden', !gymPauseOpen(selectedGym));
  document.getElementById('map-fab-gym-community')?.classList.toggle('hidden', !selectedCommunity);
  const roleNote = document.getElementById('map-gym-partner-role');
  if (roleNote) {
    const selectedComm = scales[selectedGym]?.isCommunity ? scales[selectedGym] : null;
    roleNote.classList.toggle('hidden', !selectedPartner && !selectedComm);
    roleNote.textContent = selectedComm
      ? `Community „${selectedComm.communityName || ''}“ · ${communityRightsText(selectedComm.communityRole)}`
      : { admin: 'Partnerhalle · du bist Hallenadmin', setter: 'Partnerhalle · du bist Routesetter', guest: 'Partnerhalle · nur ansehen' }[partnerRoleFor(selectedGym)] || '';
  }

  fillPartnerIcons();
  renderPartnerSetterHome();
  renderPartnerAdminHome();
  renderPartnerOps();
}

export function renderPartnerAdminGymOptions() {
  const select = document.getElementById('partner-admin-gym-select');
  if (!select) return;
  const current = select.value;
  const ownGyms = Object.entries(scales).filter(([, scale]) => !!scale.db_id && scale.isOwner && !scale.isPartner);
  select.replaceChildren();
  const prompt = document.createElement('option');
  prompt.value = '';
  prompt.textContent = ownGyms.length ? 'Hallenprofil wählen' : 'Keine weiteren eigenen Hallenprofile';
  select.append(prompt);
  ownGyms.forEach(([name, scale]) => {
    const option = document.createElement('option');
    option.value = String(scale.db_id || '');
    option.textContent = name;
    select.append(option);
  });
  if (ownGyms.some(([, scale]) => String(scale.db_id) === current)) select.value = current;
}

// ---------- Rechte in Partnerhallen ----------
// Tatsächliche Rolle aus der Datenbank: Besitzer = Hallenadmin, eingeladen = Routesetter, sonst Gast (Code).
// Die gewählte Ansicht (Nutzer*in / Routesetter / Hallenadmin) begrenzt diese Rolle nach oben:
// als Hallenadmin in der Nutzer*innen-Ansicht ist die eigene Partnerhalle also wirklich nur lesbar.
// Mehr Rechte als die echte Rolle gibt die Ansicht nie – serverseitig erzwingt RLS dasselbe.
// Rolle in geteilten Hallen: Partnerhalle (admin | setter | guest) oder Community-Halle. Community-Rechte als
// Häkchen (supabase_community_rights.sql): „Halle“ (role admin) → admin, „Routen“ (role routes) → setter
// (Routen + Sektorstatus, kein Hallenprofil/Baumodus), ohne Häkchen → guest. Intern heißt die Stufe „setter“,
// in Community-Texten taucht das Wort nie auf.
// null = eigene Halle ohne Einschränkung. Für Communities gilt die echte Rolle – die Vorschau-Ansicht
// für Partner-Personal (partnerUiRole) deckelt nur Partnerhallen.
export function partnerRoleFor(gymName) {
  const gym = scales[gymName];
  if (gym?.isCommunity) return gym.communityRole === 'admin' ? 'admin' : gym.communityRole === 'routes' ? 'setter' : 'guest';
  if (!gym?.isPartner) return null;
  const actual = gym.isOwner ? 'admin' : gym.memberRole === 'routesetter' ? 'setter' : 'guest';
  const cap = PARTNER_VIEW_CAP[partnerUiRole] || 'guest';
  return PARTNER_ROLE_RANK[actual] <= PARTNER_ROLE_RANK[cap] ? actual : cap;
}

export function isPartnerSetter(gymName) {
  return partnerRoleFor(gymName) === 'setter';
}

// Gast-Zugang (Code): nur ansehen
export function isReadOnlyPartnerGym(gymName) {
  return partnerRoleFor(gymName) === 'guest';
}

// Hallenprofil bearbeiten & Hallenkarte bauen: nur der Hallenadmin
export function canEditPartnerGym(gymName) {
  const role = partnerRoleFor(gymName);
  return role === null || role === 'admin';
}

// Routen setzen, bearbeiten, verschieben: Hallenadmin und Routesetter
export function canCreatePartnerRoute(gymName) {
  return partnerRoleFor(gymName) !== 'guest';
}

export function canSetSectorStatus(gymName) {
  const role = partnerRoleFor(gymName);
  return role === 'admin' || role === 'setter';
}

export function partnerGymKeyById(gymId) {
  return Object.keys(scales).find(name => String(scales[name].db_id) === String(gymId)) || null;
}

export function selectPartnerGym(gymName) {
  if (!scales[gymName]?.isPartner) return;
  assignPendingMapGym(gymName);
  initMapGymDropdown();
  populateFilterLevelDropdowns();
  switchView('map');
}

// Rückmeldung in den Einstellungen und in der Setter-Team-Box des Hallenbetriebs
export function showPartnerAdminResult(text) {
  ['partner-admin-code-result', 'partner-admin-team-result'].forEach(id => {
    const result = document.getElementById(id);
    if (!result) return;
    result.textContent = text;
    result.classList.toggle('hidden', !text);
  });
}

// Halle als Partnerhalle freigeben bzw. neuen Zugangscode erzeugen (alter Code läuft sofort ab)
export async function partnerEnableGymById(gymId, validDays = null) {
  let { data, error } = await supabaseClient.rpc('partner_enable_gym', validDays ? { p_gym_id: gymId, p_valid_days: validDays } : { p_gym_id: gymId });
  if (error && validDays && /p_valid_days|function|schema cache/i.test(error.message || '')) {
    // supabase_partner_code_validity.sql fehlt noch: Code wie bisher (7 Tage)
    ({ data, error } = await supabaseClient.rpc('partner_enable_gym', { p_gym_id: gymId }));
  }
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.code) throw new Error('Die Datenbank hat keinen Zugangscode zurückgegeben.');
  return row;
}

export async function enablePartnerGym() {
  const gymId = document.getElementById('partner-admin-gym-select')?.value;
  if (!currentAuthUser) { showPartnerAdminResult('Bitte melde dich mit dem Hallenadmin-Konto an.'); return; }
  if (!gymId) { showPartnerAdminResult('Wähle zuerst ein eigenes Hallenprofil.'); return; }
  try {
    const row = await partnerEnableGymById(gymId);
    await fetchAllUserDataFromSupabase();
    showPartnerAdminResult(`Partnerhalle eingerichtet · Zugangscode: ${row.code}`);
  } catch (error) {
    showPartnerAdminResult(`Partnerhalle konnte nicht eingerichtet werden: ${error.message || error}`);
  }
}

// Gültigkeit des Codes wählen: Standard „bis ich einen neuen erzeuge“
export let partnerCodeDialogGym = null;
export function regeneratePartnerCode(gymId) {
  partnerCodeDialogGym = String(gymId);
  const hasCode = !!partnerAdminData[partnerCodeDialogGym]?.code;
  document.querySelectorAll('input[name="pcv-days"]').forEach(r => { r.checked = r.value === ''; });
  document.getElementById('pcv-old').classList.toggle('hidden', !hasCode);
  document.getElementById('pcv-title').innerText = hasCode ? 'Neuen Code erzeugen' : 'Code erzeugen';
  openModal('partner-code-modal');
}
export async function confirmPartnerCode() {
  const gymId = partnerCodeDialogGym;
  const val = document.querySelector('input[name="pcv-days"]:checked')?.value || '';
  closeModal('partner-code-modal');
  if (gymId) await createPartnerCode(gymId, val ? parseInt(val, 10) : null);
}
export async function createPartnerCode(gymId, validDays) {
  try {
    const row = await partnerEnableGymById(gymId, validDays);
    partnerAdminData[String(gymId)] = { ...(partnerAdminData[String(gymId)] || { invites: [] }), code: row.code, validUntil: row.valid_until };
    renderPartnerAdminGymList();
  } catch (error) {
    showPartnerAdminResult(`Neuer Code konnte nicht erzeugt werden: ${error.message || error}`);
  }
}

export async function copyPartnerText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    showPartnerAdminResult(`${label} kopiert.`);
  } catch (error) {
    showPartnerAdminResult(`${label}: ${text}`);
  }
}

// ---------- Hallenadmin: Partnerhalle anlegen ----------
// Nutzt den normalen Dialog "Neue Halle anlegen"; nach dem Speichern wird die Halle als Partnerhalle freigegeben.

export function startPartnerGymCreation() {
  if (!currentAuthUser) { alert('Bitte melde dich mit dem Hallenadmin-Konto an.'); openAuthModal('login'); return; }
  openCustomScaleModal();
  assignPendingPartnerCreate(true);
  setCustomScalePartnerMode(true);
  document.getElementById('custom-scale-modal-title').innerText = 'Neue Partnerhalle anlegen';
}

export function setCustomScalePartnerMode(on) {
  document.getElementById('cs-partner-banner')?.classList.toggle('hidden', !on);
  document.getElementById('cs-partner-icon')?.classList.toggle('hidden', !on);
  fillPartnerIcons();
}

export async function finishPartnerGymCreation(gymName) {
  assignPendingPartnerCreate(false);
  const key = Object.keys(scales).find(n => scales[n].isOwner && n === gymName);
  if (!key || !scales[key].db_id) { showPartnerAdminResult('Halle gespeichert, aber nicht gefunden – bitte unten unter „Bestehendes Profil freigeben“ freigeben.'); return; }
  try {
    const row = await partnerEnableGymById(scales[key].db_id);
    await fetchAllUserDataFromSupabase();
    showPartnerAdminResult(`„${gymName}“ ist jetzt Partnerhalle · Zugangscode: ${row.code}. Nächster Schritt: Hallenkarte bauen.`);
  } catch (error) {
    showPartnerAdminResult(`Halle gespeichert, Freigabe fehlgeschlagen: ${error.message || error}`);
  }
}

export function openPartnerGymProfile(gymId) {
  const key = partnerGymKeyById(gymId);
  if (key) openCustomScaleModal(key);
}

export function openPartnerGymMapBuilder(gymId) {
  const key = partnerGymKeyById(gymId);
  if (!key) return;
  if (partnerUiRole === 'routesetter') setPartnerUiRole('hall_admin');
  selectPartnerGym(key);
  // Karte muss zuerst gerendert und vermessen sein, bevor der Baumodus startet
  setTimeout(() => { if (getMapGymName() === key) openMapBuilder(); }, 120);
}

// ---------- Hallenadmin: Codes & Routesetter laden und anzeigen ----------
export async function loadPartnerAdminData() {
  assignPartnerAdminData({});
  const ids = Object.values(scales).filter(s => s.isPartner && s.isOwner && s.db_id).map(s => s.db_id);
  if (!currentAuthUser || !ids.length) return;
  ids.forEach(id => { partnerAdminData[String(id)] = { code: null, validUntil: null, invites: [] }; });
  const [{ data: codes, error: codeErr }, { data: invites, error: inviteErr }] = await Promise.all([
    supabaseClient.from('partner_gym_codes').select('gym_id, code, valid_until, created_at').in('gym_id', ids).gt('valid_until', new Date().toISOString()).order('created_at', { ascending: false }),
    supabaseClient.from('partner_gym_invites').select('id, gym_id, email, token, accepted_at, accepted_by, created_at').in('gym_id', ids).order('created_at')
  ]);
  if (codeErr) console.warn('Zugangscodes konnten nicht geladen werden:', codeErr.message);
  if (inviteErr) console.warn('Einladungen konnten nicht geladen werden:', inviteErr.message);
  (codes || []).forEach(c => {
    const d = partnerAdminData[String(c.gym_id)];
    if (d && !d.code) { d.code = c.code; d.validUntil = c.valid_until; }
  });
  // Anzeigename der Setter (für den Hallenplan): Benutzername, sonst der Teil der E-Mail vor dem @
  const userIds = (invites || []).map(i => i.accepted_by).filter(Boolean);
  const names = {};
  if (userIds.length) {
    const { data: profs } = await supabaseClient.from('profiles').select('id, username').in('id', userIds);
    (profs || []).forEach(p => { if (p.username) names[p.id] = p.username; });
  }
  (invites || []).forEach(i => {
    i.name = names[i.accepted_by] || String(i.email || '').split('@')[0];
    partnerAdminData[String(i.gym_id)]?.invites.push(i);
  });
}

export function partnerInviteLink(token) {
  return `${location.origin}${location.pathname}?setter_invite=${encodeURIComponent(token)}`;
}

// Partner-Verwaltung innerhalb der Hallenprofilkarte (Hallenadmin-Ansicht): Karte, Zugangscode, Routesetter
export function partnerAdminSectionHtml(name) {
  const s = scales[name];
  if (!s?.isPartner || !s.isOwner) return '';
  const btn = 'rounded-lg border border-slate-600 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700 transition';
    const id = escapeHtmlText(String(s.db_id));
    const d = partnerAdminData[String(s.db_id)] || { invites: [] };
    const hasMap = gymLevelLayouts(name).some(x => layoutHasShapes(x.layout));
    const until = partnerCodeUntil(d.validUntil, false);
    const invites = d.invites || [];
    const inviteRows = invites.map(inv => `
          <div class="flex flex-wrap items-center justify-between gap-2 py-1.5">
            <div class="min-w-0">
              <p class="truncate text-xs text-slate-200">${escapeHtmlText(inv.email)}</p>
              <p class="text-[10px] ${inv.accepted_at ? 'text-emerald-400' : 'text-slate-400'}">${inv.accepted_at ? '● Aktiv im Team' : '○ Einladung offen'}</p>
            </div>
            <div class="flex gap-1.5">
              ${inv.accepted_at ? '' : `<button type="button" class="${btn}" data-on-click="copyPartnerText(${jsAttrArg(partnerInviteLink(inv.token))}, 'Einladungslink')">Link kopieren</button>`}
              <button type="button" class="rounded-lg border border-red-500/40 px-2.5 py-1.5 text-[11px] text-red-300 hover:bg-red-500/10" data-on-click="removePartnerSetter(${jsAttrArg(inv.id)}, '${id}')">Entfernen</button>
            </div>
          </div>`).join('');
    const full = invites.length >= PARTNER_MAX_SETTERS;
    return `
          <div class="space-y-3 border-t border-slate-700/60 pt-4">
            <div class="flex items-center justify-between gap-2">
              <p class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-300">${partnerIconHtml('text-sm')} Partnerhalle verwalten</p>
              <button type="button" class="${btn}" data-on-click="selectPartnerGym(partnerGymKeyById('${id}'))">Karte ansehen ›</button>
            </div>
            <button type="button" data-on-click="openPartnerGymMapBuilder('${id}')" class="w-full rounded-lg bg-sky-600 hover:bg-sky-500 px-3 py-2 text-xs font-bold text-white">🏗️ ${hasMap ? 'Hallenkarte bearbeiten' : 'Hallenkarte bauen (Matten, Sektoren, Beschriftungen)'}</button>
            <button type="button" data-on-click="openPartnerProfileModal('${id}')" class="${btn} w-full py-2">🖼️ Hallenprofil für Nutzer*innen (Logo, Bilder, Infos)${partnerHasProfileContent(s.db_id) ? ' ✓' : ''}</button>
            <div class="grid grid-cols-2 gap-2">
              <button type="button" data-on-click="openPartnerTargetsModal('${id}')" class="${btn} py-2">🎯 Zielvorgaben${Object.keys(s.statTargets || {}).length ? ' ✓' : ''}</button>
              <button type="button" data-on-click="openPartnerAdminStats('${id}')" class="${btn} py-2">📊 Statistik</button>
            </div>
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3" style="border-color: rgb(var(--ac-500) / .35); background: rgb(var(--ac-500) / .06);">
              <div>
                <p class="text-[11px] text-slate-400">Zugangscode für Nutzer*innen</p>
                <p class="font-mono text-lg font-bold tracking-widest text-slate-100">${d.code ? escapeHtmlText(d.code) : '–'}</p>
                <p class="text-[10px] text-slate-500">${until === 'forever' ? 'Gültig, bis du einen neuen Code erzeugst' : until ? `gültig bis ${until}` : 'Noch kein gültiger Code – jetzt erzeugen'}</p>
              </div>
              <div class="flex gap-1.5">
                ${d.code ? `<button type="button" class="${btn}" data-on-click="copyPartnerText(${jsAttrArg(d.code)}, 'Zugangscode')">Kopieren</button>` : ''}
                ${d.code ? `<button type="button" class="${btn}" data-on-click="openPartnerQrModal('${id}')">QR-Code</button>` : ''}
                <button type="button" class="${d.code ? btn : 'rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-white'}" data-on-click="regeneratePartnerCode('${id}')">${d.code ? 'Neuer Code' : 'Code erzeugen'}</button>
              </div>
            </div>
            <div class="space-y-1 border-t border-slate-700/60 pt-3">
              <p class="text-xs font-semibold text-slate-200">Routesetter <span class="font-normal text-slate-500">(${invites.length} / ${PARTNER_MAX_SETTERS})</span></p>
              <div class="divide-y divide-slate-700/50">${inviteRows || '<p class="py-1 text-[11px] text-slate-500">Noch niemand eingeladen.</p>'}</div>
              ${full ? '<p class="text-[11px] text-slate-500">Maximale Teamgröße erreicht.</p>' : `
              <form class="flex gap-2 pt-1" data-on-submit="invitePartnerSetter(event, '${id}')">
                <input type="email" name="email" required placeholder="setter@beispiel.de" autocomplete="off" class="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none">
                <button type="submit" class="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-xs font-bold text-white">Einladen</button>
              </form>`}
            </div>
          </div>`;
}

// ---------- Hallenprofil für Nutzer*innen: Logo, Bildergalerie, offizielle Challenges, Infos & Events ----------
// Liegt in partner_gyms.profile (supabase_partner_profile.sql). Fehlt die Spalte, bleibt die Hallenkarte wie bisher.
export const PARTNER_GALLERY_MAX = 8;

export async function loadPartnerProfiles() {
  assignPartnerProfiles({});
  assignPartnerOfficialChallenges({});
  const ids = Object.values(scales).filter(s => s.isPartner && s.db_id).map(s => s.db_id);
  if (!currentAuthUser || !ids.length) return;
  const [{ data: rows, error: profErr }, { data: chRows, error: chErr }] = await Promise.all([
    supabaseClient.from('partner_gyms').select('gym_id, profile').in('gym_id', ids),
    supabaseClient.from('challenges').select('*').in('gym_id', ids).eq('is_official', true)
  ]);
  if (profErr) console.warn('Hallenprofile konnten nicht geladen werden (supabase_partner_profile.sql ausgeführt?):', profErr.message);
  if (chErr) console.warn('Offizielle Challenges konnten nicht geladen werden:', chErr.message);
  (rows || []).forEach(r => { partnerProfiles[String(r.gym_id)] = normalizePartnerProfile(r.profile); });
  const now = Date.now();
  (chRows || []).forEach(c => {
    // Nur laufende und kommende Challenges; zeitlich relative (ab eigenem Start) gelten dauerhaft
    if (!chIsRelative(c) && new Date(c.end_date).getTime() < now) return;
    (partnerOfficialChallenges[String(c.gym_id)] ||= []).push(c);
  });
  Object.values(partnerOfficialChallenges).forEach(list => list.sort((a, b) =>
    (chIsRelative(a) ? Infinity : new Date(a.start_date).getTime()) - (chIsRelative(b) ? Infinity : new Date(b.start_date).getTime())));
}

export function normalizePartnerProfile(p) {
  p = p && typeof p === 'object' ? p : {};
  return {
    logo: typeof p.logo === 'string' && p.logo ? p.logo : null,
    gallery: Array.isArray(p.gallery) ? p.gallery.filter(src => typeof src === 'string' && src).slice(0, PARTNER_GALLERY_MAX) : [],
    news: Array.isArray(p.news) ? p.news.filter(n => n && (n.title || n.text)) : []
  };
}

export function partnerHasProfileContent(gymId) {
  const p = partnerProfiles[String(gymId)];
  return !!(p && (p.logo || p.gallery.length || p.news.length));
}

export function partnerProfileFor(gymName) {
  const s = scales[gymName];
  return s?.isPartner ? (partnerProfiles[String(s.db_id)] || null) : null;
}

export const todayIso = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
export const fmtNewsDate = iso => new Date(`${iso}T00:00`).toLocaleDateString(uiLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });

// Abgelaufene Infos ("anzeigen bis" überschritten) werden ausgeblendet; datierte Einträge chronologisch zuerst
export function visiblePartnerNews(profile) {
  const today = todayIso();
  return (profile?.news || [])
    .filter(n => !n.until || n.until >= today)
    .sort((a, b) => (a.date || '9999') < (b.date || '9999') ? -1 : (a.date || '9999') > (b.date || '9999') ? 1 : 0);
}

export function partnerGymTileHtml(gymName) {
  const logo = partnerProfileFor(gymName)?.logo;
  return logo
    ? `<div class="gc-tile gc-logo"><img src="${escapeHtmlText(logo)}" alt="Logo ${escapeHtmlText(gymName)}"></div>`
    : '<div class="gc-tile">🏢</div>';
}

// Inhalte für die Hallenkarte – leer, solange der Hallenadmin nichts hinterlegt hat
export function partnerProfileHtml(gymName) {
  const s = scales[gymName];
  if (!s?.isPartner) return '';
  const id = escapeHtmlText(String(s.db_id));
  const profile = partnerProfileFor(gymName);
  const gallery = profile?.gallery || [];
  const news = visiblePartnerNews(profile);
  const challenges = partnerOfficialChallenges[String(s.db_id)] || [];
  const head = title => `<p class="text-[10px] uppercase tracking-wide text-slate-500 mb-1.5">${title}</p>`;
  let html = '';

  if (gallery.length) {
    html += `<div class="gc-gallery" role="list" aria-label="Bilder der Halle">${gallery.map((src, i) =>
      `<button type="button" role="listitem" data-on-click="openPartnerGalleryImage('${id}', ${i})" aria-label="Bild ${i + 1} vergrößern"><img src="${escapeHtmlText(src)}" alt="" loading="lazy"></button>`).join('')}</div>`;
  }

  if (challenges.length) {
    const rows = challenges.map(c => {
      const st = chState(c, null);
      const when = chIsRelative(c)
        ? `⏱ ${chFmtMinutes(c.duration_minutes)} ab deinem Start`
        : st.key === 'upcoming'
          ? `🗓 Startet ${chFmtDate(c.start_date)} · endet ${chFmtDate(c.end_date)}`
          : `🔥 Läuft · endet ${chFmtDate(c.end_date)} (${chCountdown(new Date(c.end_date).getTime())})`;
      return `<div class="gc-info is-official">
            <p class="text-sm font-semibold text-slate-100 truncate">${escapeHtmlText(c.title)}</p>
            <p class="text-[11px] text-slate-400">${when}</p>
          </div>`;
    }).join('');
    html += `<div>${head('🏛 Offizielle Challenges')}<div class="space-y-1.5">${rows}</div>
          <button type="button" data-on-click="openPartnerGymChallenges('${id}')" class="mt-1.5 text-[11px] font-semibold text-emerald-400 hover:text-emerald-300">Zu den Challenges ›</button></div>`;
  }

  if (news.length) {
    const rows = news.map(n => `<div class="gc-info">
            <div class="flex items-start justify-between gap-2">
              <p class="text-sm font-semibold text-slate-100 break-words">${escapeHtmlText(n.title || '')}</p>
              ${n.date ? `<span class="flex-shrink-0 text-[10px] font-semibold text-emerald-300">${escapeHtmlText(fmtNewsDate(n.date))}</span>` : ''}
            </div>
            ${n.text ? `<p class="text-[11px] text-slate-400 whitespace-pre-line break-words mt-0.5">${escapeHtmlText(n.text)}</p>` : ''}
          </div>`).join('');
    html += `<div>${head('📣 Infos, Events & Aktionen')}<div class="space-y-1.5">${rows}</div></div>`;
  }
  return html;
}

export function openPartnerGalleryImage(gymId, index) {
  const src = partnerProfiles[String(gymId)]?.gallery?.[index];
  if (!src) return;
  document.getElementById('iv-img').src = src;
  openModal('image-viewer-modal');
}

export function openPartnerGymChallenges(gymId) {
  const key = partnerGymKeyById(gymId);
  if (!key) return;
  selectPartnerGym(key);
  openChallengesModal();
}

// ---------- Hallenadmin: Hallenprofil bearbeiten ----------
export let profileModalGym = null;
export let profileDraft = null;

export function openPartnerProfileModal(gymId) {
  const key = partnerGymKeyById(gymId);
  if (!key || !scales[key]?.isOwner) return;
  profileModalGym = key;
  profileDraft = JSON.parse(JSON.stringify(partnerProfiles[String(gymId)] || normalizePartnerProfile(null)));
  document.getElementById('pp-gym-name').textContent = key;
  document.getElementById('pp-msg').classList.add('hidden');
  renderPartnerProfileEditor();
  openModal('partner-profile-modal');
}

export function renderPartnerProfileEditor() {
  const d = profileDraft;
  const logoBox = document.getElementById('pp-logo-preview');
  logoBox.innerHTML = d.logo ? `<img src="${escapeHtmlText(d.logo)}" alt="Logo" class="h-full w-full object-contain">` : '<span class="text-2xl">🏢</span>';
  document.getElementById('pp-logo-remove').classList.toggle('hidden', !d.logo);

  const tbtn = 'rounded bg-black/60 px-1.5 text-[11px] text-white hover:bg-black/80 disabled:opacity-30';
  document.getElementById('pp-gallery').innerHTML = d.gallery.length
    ? d.gallery.map((src, i) => `<div class="relative h-20 w-28 flex-shrink-0 overflow-hidden rounded-lg border border-slate-700">
            <img src="${escapeHtmlText(src)}" alt="Bild ${i + 1}" class="h-full w-full object-cover">
            <div class="absolute inset-x-1 bottom-1 flex justify-between">
              <span class="flex gap-1">
                <button type="button" class="${tbtn}" data-on-click="movePartnerGalleryImage(${i}, -1)" ${i === 0 ? 'disabled' : ''} aria-label="Nach links">‹</button>
                <button type="button" class="${tbtn}" data-on-click="movePartnerGalleryImage(${i}, 1)" ${i === d.gallery.length - 1 ? 'disabled' : ''} aria-label="Nach rechts">›</button>
              </span>
              <button type="button" class="${tbtn}" data-on-click="removePartnerGalleryImage(${i})" aria-label="Bild entfernen">✕</button>
            </div>
          </div>`).join('')
    : '<p class="text-[11px] text-slate-500">Noch keine Bilder.</p>';
  document.getElementById('pp-gallery-count').textContent = `${d.gallery.length} / ${PARTNER_GALLERY_MAX}`;
  document.getElementById('pp-gallery-add').classList.toggle('hidden', d.gallery.length >= PARTNER_GALLERY_MAX);

  const input = 'w-full rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-100';
  document.getElementById('pp-news').innerHTML = d.news.length
    ? d.news.map((n, i) => `<div class="space-y-2 rounded-lg border border-slate-700 bg-slate-900/50 p-3">
            <div class="flex gap-2">
              <input type="text" maxlength="80" placeholder="Titel, z. B. Halloween-Bouldern" value="${escapeHtmlText(n.title || '')}" data-on-input="setProfileNewsField(${i}, 'title', this.value)" class="${input}">
              <button type="button" data-on-click="removePartnerNews(${i})" class="rounded-lg border border-red-500/40 px-2.5 text-red-300 hover:bg-red-500/10" aria-label="Eintrag entfernen">🗑</button>
            </div>
            <textarea rows="2" maxlength="600" placeholder="Beschreibung (optional)" data-on-input="setProfileNewsField(${i}, 'text', this.value)" class="${input}">${escapeHtmlText(n.text || '')}</textarea>
            <div class="grid grid-cols-2 gap-2">
              <label class="space-y-1 text-slate-400">Datum (optional)<input type="date" value="${escapeHtmlText(n.date || '')}" data-on-change="setProfileNewsField(${i}, 'date', this.value)" class="${input}"></label>
              <label class="space-y-1 text-slate-400">Anzeigen bis (optional)<input type="date" value="${escapeHtmlText(n.until || '')}" data-on-change="setProfileNewsField(${i}, 'until', this.value)" class="${input}"></label>
            </div>
          </div>`).join('')
    : '<p class="text-[11px] text-slate-500">Noch keine Infos oder Events.</p>';

  const challenges = partnerOfficialChallenges[String(scales[profileModalGym]?.db_id)] || [];
  document.getElementById('pp-challenges').textContent = challenges.length
    ? `${challenges.length} laufende oder kommende offizielle Challenge${challenges.length === 1 ? '' : 's'} – wird Nutzer*innen automatisch in der Hallenkarte angezeigt.`
    : 'Aktuell keine laufende oder kommende offizielle Challenge.';
}

export function handlePartnerLogoUpload(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  compressImageFile(file, 400, 0.9, src => { profileDraft.logo = src; renderPartnerProfileEditor(); }, 'image/png');
}

export function removePartnerLogo() {
  profileDraft.logo = null;
  renderPartnerProfileEditor();
}

export function handlePartnerGalleryUpload(e) {
  const files = [...e.target.files].slice(0, PARTNER_GALLERY_MAX - profileDraft.gallery.length);
  e.target.value = '';
  files.forEach(file => compressImageFile(file, 1000, 0.72, src => {
    if (profileDraft.gallery.length >= PARTNER_GALLERY_MAX) return;
    profileDraft.gallery.push(src);
    renderPartnerProfileEditor();
  }));
}

export function movePartnerGalleryImage(i, dir) {
  const g = profileDraft.gallery, j = i + dir;
  if (j < 0 || j >= g.length) return;
  [g[i], g[j]] = [g[j], g[i]];
  renderPartnerProfileEditor();
}

export function removePartnerGalleryImage(i) {
  profileDraft.gallery.splice(i, 1);
  renderPartnerProfileEditor();
}

export function addPartnerNews() {
  profileDraft.news.push({ id: `n${Date.now().toString(36)}`, title: '', text: '', date: '', until: '' });
  renderPartnerProfileEditor();
  document.querySelector('#pp-news > div:last-child input')?.focus();
}

export function removePartnerNews(i) {
  profileDraft.news.splice(i, 1);
  renderPartnerProfileEditor();
}

export function openPartnerOfficialChallengeCreate() {
  const key = profileModalGym;
  closeModal('partner-profile-modal');
  selectPartnerGym(key);
  openChallengesModal().then(() => chSwitchTab('create'));
}

export async function savePartnerProfile() {
  const scale = scales[profileModalGym];
  const msg = document.getElementById('pp-msg');
  if (!scale?.db_id || !scale.isOwner) return;
  const profile = {
    logo: profileDraft.logo || null,
    gallery: profileDraft.gallery.slice(0, PARTNER_GALLERY_MAX),
    news: profileDraft.news
      .map(n => ({ id: n.id, title: (n.title || '').trim(), text: (n.text || '').trim(), date: n.date || null, until: n.until || null }))
      .filter(n => n.title || n.text)
  };
  const btn = document.getElementById('pp-save');
  btn.disabled = true;
  const { error } = await supabaseClient.from('partner_gyms').update({ profile }).eq('gym_id', scale.db_id);
  btn.disabled = false;
  if (error) {
    const m = error.message || '';
    msg.textContent = /profile_size/.test(m)
      ? 'Die Bilder sind zusammen zu groß – bitte weniger Bilder hochladen.'
      : /profile/.test(m)
        ? 'Die Datenbank kennt noch kein Hallenprofil – bitte supabase_partner_profile.sql im SQL-Editor ausführen.'
        : `Speichern fehlgeschlagen: ${m}`;
    msg.classList.remove('hidden');
    return;
  }
  partnerProfiles[String(scale.db_id)] = normalizePartnerProfile(profile);
  closeModal('partner-profile-modal');
  renderGymScalesView();
  updateMapPartnerLogo();
}

// Hallenkarten neu zeichnen (enthalten in der Admin-Ansicht die Partner-Verwaltung)
export function renderPartnerAdminGymList() {
  if (partnerUiRole === 'hall_admin') renderGymScalesView();
}

// Hallenbetrieb: Setter-Team mit Farbe aus dem Hallenplan, Einladen, Link kopieren und Entfernen direkt hier
export function renderPartnerAdminHome() {
  const cards = document.getElementById('partner-admin-setters');
  const count = document.getElementById('partner-admin-setter-count');
  if (!cards) return;
  const gymName = partnerOpsGymName() || Object.keys(scales).find(n => scales[n].isPartner && scales[n].isOwner);
  const gym = gymName ? scales[gymName] : null;
  const invites = gym ? (partnerAdminData[String(gym.db_id)]?.invites || []) : [];
  if (count) count.textContent = `${invites.filter(i => i.accepted_at).length} / ${PARTNER_MAX_SETTERS} aktiv`;
  if (!gym?.db_id) { cards.innerHTML = '<p class="py-1.5 text-slate-500">Noch keine Partnerhalle.</p>'; return; }
  const id = escapeHtmlText(String(gym.db_id));
  const btn = 'rounded-lg border border-slate-600 px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-slate-700';
  const rows = invites.map(inv => `
          <div class="flex items-center justify-between gap-2 py-1.5">
            <span class="flex min-w-0 items-center gap-2">
              ${inv.accepted_at ? `<span class="inline-block h-2.5 w-2.5 flex-shrink-0 rounded-sm" style="background:${partnerPlanSetterColor(inv.accepted_by)}" title="Farbe im Hallenplan"></span>` : '<span class="inline-block h-2.5 w-2.5 flex-shrink-0 rounded-sm border border-dashed border-slate-500"></span>'}
              <span class="min-w-0">
                <span class="block truncate text-slate-200">${escapeHtmlText(inv.accepted_at ? (inv.name || inv.email) : inv.email)}</span>
                <span class="block text-[10px] ${inv.accepted_at ? 'text-emerald-400' : 'text-slate-400'}">${inv.accepted_at ? '● Aktiv' : '○ Einladung offen'}</span>
              </span>
            </span>
            <span class="flex flex-shrink-0 gap-1">
              ${inv.accepted_at ? '' : `<button type="button" class="${btn}" data-on-click="copyPartnerText(${jsAttrArg(partnerInviteLink(inv.token))}, 'Einladungslink')">Link kopieren</button>`}
              <button type="button" class="rounded-lg border border-red-500/40 px-2 py-1 text-[11px] text-red-300 hover:bg-red-500/10" data-on-click="removePartnerSetter(${jsAttrArg(inv.id)}, '${id}')" aria-label="Aus dem Team entfernen">Entfernen</button>
            </span>
          </div>`).join('');
  const full = invites.length >= PARTNER_MAX_SETTERS;
  cards.innerHTML = `
        <div class="divide-y divide-slate-700/50">${rows || '<p class="py-1.5 text-slate-500">Noch niemand eingeladen.</p>'}</div>
        ${full ? '<p class="text-[11px] text-slate-500">Maximale Teamgröße erreicht.</p>' : `
        <form class="flex gap-2 border-t border-slate-700/50 pt-2" data-on-submit="invitePartnerSetter(event, '${id}')">
          <input type="email" name="email" required placeholder="setter@beispiel.de" autocomplete="off" aria-label="E-Mail des Routesetters" class="min-w-0 flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none">
          <button type="submit" class="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-2 text-xs font-bold text-white">Einladen</button>
        </form>
        <p class="text-[10px] text-slate-500">Die Einladung kommt per E-Mail; den Link kannst du auch selbst weitergeben.</p>`}`;
}

// ---------- Hallenadmin: Routesetter per E-Mail-Link einladen ----------
export async function invitePartnerSetter(e, gymId) {
  e.preventDefault();
  const form = e.target;
  const email = form.email.value.trim().toLowerCase();
  if (!email) return;
  const submit = form.querySelector('button[type="submit"]');
  if (submit) submit.disabled = true;
  try {
    const { data, error } = await supabaseClient.rpc('partner_invite_setter', { p_gym_id: gymId, p_email: email });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.token) throw new Error('Die Datenbank hat keine Einladung zurückgegeben.');
    const link = partnerInviteLink(row.token);
    // Supabase verschickt einen Login-Link (Magic Link), der direkt auf den Einladungslink zurückführt
    const { error: mailError } = await supabaseClient.auth.signInWithOtp({ email, options: { emailRedirectTo: link, shouldCreateUser: true } });
    await loadPartnerAdminData();
    renderPartnerAdminGymList();
    renderPartnerAdminHome();
    showPartnerAdminResult(mailError
      ? `Einladung angelegt, aber die E-Mail konnte nicht verschickt werden (${mailError.message}). Kopiere den Link und schicke ihn selbst an ${email}.`
      : `Einladungs-E-Mail an ${email} verschickt. Alternativ kannst du den Link kopieren und selbst weitergeben.`);
  } catch (error) {
    showPartnerAdminResult(`Einladung fehlgeschlagen: ${error.message || error}`);
    if (submit) submit.disabled = false;
  }
}

export async function removePartnerSetter(inviteId, gymId) {
  if (!await uiConfirm('Diesen Routesetter aus dem Team entfernen? Der Zugang wird sofort entzogen.')) return;
  const { error } = await supabaseClient.rpc('partner_remove_setter', { p_invite_id: inviteId });
  if (error) { showPartnerAdminResult(`Entfernen fehlgeschlagen: ${error.message}`); return; }
  const d = partnerAdminData[String(gymId)];
  if (d) d.invites = d.invites.filter(i => String(i.id) !== String(inviteId));
  renderPartnerAdminGymList();
  renderPartnerAdminHome();
  showPartnerAdminResult('Routesetter entfernt.');
}

// ---------- Routesetter: Einladung annehmen ----------
// Der Link enthält ?setter_invite=TOKEN. Das Token wird gemerkt, damit es Login/Registrierung übersteht.
export const PENDING_INVITE_KEY = 'boulder_pending_setter_invite';
(function capturePartnerInviteFromUrl() {
  try {
    const params = new URLSearchParams(location.search);
    const token = params.get('setter_invite');
    if (!token) return;
    localStorage.setItem(PENDING_INVITE_KEY, token);
    params.delete('setter_invite');
    const query = params.toString();
    history.replaceState(null, '', location.pathname + (query ? `?${query}` : '') + location.hash);
  } catch (e) { /* Speicher nicht verfügbar */ }
})();

export function getPendingPartnerInvite() {
  try { return localStorage.getItem(PENDING_INVITE_KEY); } catch (e) { return null; }
}

export let partnerInviteBusy = false;
export async function acceptPendingPartnerInvite() {
  const token = getPendingPartnerInvite();
  if (!token || !currentAuthUser || partnerInviteBusy) return;
  partnerInviteBusy = true;
  try {
    const { data, error } = await supabaseClient.rpc('partner_accept_invite', { p_token: token });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    try { localStorage.removeItem(PENDING_INVITE_KEY); } catch (e) { /* egal */ }
    if (!row?.accepted) { alert(row?.message || 'Diese Einladung ist ungültig oder wurde zurückgezogen.'); return; }
    await fetchAllUserDataFromSupabase();
    setPartnerUiRole('routesetter');
    alert(`Willkommen im Schrauberteam von „${row.gym_name}“! In der Hallenkarte kannst du jetzt Routen setzen und den Sektorstatus pflegen.`);
    const key = partnerGymKeyById(row.gym_id);
    if (key) selectPartnerGym(key);
  } catch (error) {
    alert(`Die Einladung konnte nicht angenommen werden: ${error.message || error}`);
  } finally {
    partnerInviteBusy = false;
  }
}

export function renderPartnerSetterHome() {
  const container = document.getElementById('partner-setter-gym-list');
  if (!container) return;
  const gyms = Object.keys(scales).filter(isPartnerSetter);
  if (!gyms.length) {
    container.textContent = 'Du bist noch keinem Schrauberteam zugeordnet. Öffne den Einladungslink aus der E-Mail deines Hallenadmins.';
    return;
  }
  container.innerHTML = gyms.map(name => {
    const resetting = Object.keys(scales[name].sectorStatus || {}).filter(sec => getSectorStatus(name, sec) === 'resetting');
    const outdated = Object.keys(scales[name].sectorStatus || {}).filter(sec => getSectorStatus(name, sec) === 'outdated');
    return `
          <div class="flex flex-wrap items-center justify-between gap-2 py-1.5">
            <div class="min-w-0">
              <p class="flex items-center gap-1.5 text-sm font-semibold text-slate-100">${escapeHtmlText(name)}${partnerIconHtml('text-base')}</p>
              <p class="text-[11px] text-slate-400">${resetting.length ? `${CONSTRUCTION_ICON_SVG} In Umbau: ${escapeHtmlText(resetting.join(', '))}` : 'Keine Wand im Umbau'}</p>
              ${outdated.length ? `<p class="text-[11px] text-slate-400">${OUTDATED_ICON_SVG} Routen veraltet: ${escapeHtmlText(outdated.join(', '))}</p>` : ''}
            </div>
            <div class="flex gap-1.5">
              <button type="button" class="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white" data-gym="${escapeHtmlText(name)}" data-on-click="selectPartnerGym(this.dataset.gym)">📍 Zur Karte</button>
              <button type="button" class="rounded-lg border border-amber-500/50 px-3 py-2 text-xs text-amber-300" data-gym="${escapeHtmlText(name)}" data-on-click="selectPartnerGym(this.dataset.gym); openSectorStatusModal()">${CONSTRUCTION_ICON_SVG} Sektorstatus</button>
            </div>
          </div>`;
  }).join('');
}

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
export function setProfileNewsField(i, field, value) { profileDraft.news[i][field] = value; }

// ---------- Setzer: Zustand, den andere Module neu setzen (importierte Variablen sind dort schreibgeschützt) ----------
export function assignPartnerAccessKnown(v) { partnerAccessKnown = v; }
