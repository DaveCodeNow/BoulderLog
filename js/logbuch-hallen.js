/* Boulderlytics – Logbuch, Videos, Hallenprofile teilen, Hallen & Einstellungen, Bilder, Pins.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './schnell.js'; // Ladereihenfolge: dieses Modul läuft direkt nach schnell.js
import { supabaseClient } from './supabase-start.js';
import { BASE_LEVEL, DEFAULT_HALL_TO_FB, FB_V_TABLE, HOLD_COLOR_MAP, archivedRoutes, assignArchivedRoutes,
  assignCurrentEntryFilter, assignCurrentUploadedPlan, assignEntries, assignGymSharesIn, assignMapRoutes,
  assignPendingMapGym, assignPendingPartnerCreate, assignPrivacySettings, climbConvert, climbStandard, climbUses,
  communityIconHtml, convertFbToV, convertVToFb, currentAuthUser, currentUploadedPlan, defaultZones,
  ensureProfileExists, entries, fbToDisplay, getClimbCfg, goals, goalsDbMissing, gradArt, gradFarbe, gradNummer,
  gradOhneZusatz, gradSkala, gradSortiert, gradStufeIn, gymExtras, gymHoldColors, gymLevelLayouts, gymLevels,
  gymSharesIn, holdColorBg, holdColorLabel, homeGym, levelLayoutOf, localFriendsList, mapActiveLevels, mapLayouts,
  mapRoutes, normFbGrade, normVGrade, normalizeLayout, onboardingState, partnerIconHtml, pendingPartnerCreate,
  privacySettings, projects, rememberMapGym, routeIsClimb, routeLevel, saveGymExtras, saveStorage, savedMapGym,
  scales, sessions, setHomeGym, splitRange, todayLocalIso, uiLocale } from './kern.js';
import { fetchAllUserDataFromSupabase, imHintergrund, refreshInBackground, renderAllViews } from './sync.js';
import { partnerUiRole } from './navigation.js';
import { layoutHasShapes, mapPrefs, saveMapPrefs } from './karte-ansicht.js';
import { saveMapLayouts } from './karte-bau.js';
import { pzFragen, pzZeichnen } from './planschnitt.js';
import { escapeHtmlText, jsAttrArg } from './routen.js';
import { closeModal, getActiveUserName, openModal } from './anmeldung.js';
import { avatarCircle, renderSocial } from './freunde.js';
import { assignPendingCommunityGym, finishCommunityGym, pendingCommunityGym } from './community.js';
import { csTut, csTutEnd, csTutFinished, csTutRender, renderHomeOnboarding, saveOnboarding } from './startseite.js';
import { canEditPartnerGym, finishPartnerGymCreation, isPartnerSetter, partnerGymTileHtml, partnerProfileHtml,
  renderPartnerRoleUi, setCustomScalePartnerMode } from './partnerhallen.js';
import { routeHiddenBySectorStatus } from './hallenplan.js';
import { partnerVerwaltungHtml } from './personal.js';
import { sessionCardHtml } from './projekte-sessions.js';
import { PAUSE_ICON_SVG, gymPauseOpen, persistPrivacySettings } from './statistik-basis.js';
import { chStartTick } from './challenges.js';
import { goalPersist, saveGoalsLocal } from './ziele.js';
import { socKarteHtml, socKnopfJa, socKnopfNein, socRoboHtml } from './social.js';
// ---------- Ende Importe ----------

// --- LOGBUCH ---
export function setEntryFilter(filter) {
  assignCurrentEntryFilter(filter);
  ['ALL', 'general', 'project', 'session'].forEach(f => {
    const btn = document.getElementById(`ef-btn-${f}`);
    if (btn) btn.className = f === filter ? 'px-3 py-1.5 rounded-lg font-semibold seg-an' : 'px-3 py-1.5 rounded-lg font-semibold bg-slate-700 text-slate-300 hover:bg-slate-600';
  });
  renderEntries();
}

// Logbuch-Einträge zu getoppten Projekten: Titel ohne Emoji speichern, beim Anzeigen das 🏆 voranstellen
// (wird dort wie überall durch das Lucide-Symbol in der Akzentfarbe ersetzt)
export const stripTopTrophy = t => String(t || '').replace(/^🏆️?\s*/u, '');
export const entryTitleHtml = t => /^Projekt durchstiegen:/.test(stripTopTrophy(t)) ? `🏆 ${stripTopTrophy(t)}` : (t || '');
export function openEntryModal(editId = null) {
  document.getElementById('e-content').placeholder = 'Was möchtest du festhalten?';
  const gymSelect = document.getElementById('e-gym');
  gymSelect.innerHTML = '<option value="">Keine Halle</option>' + Object.keys(scales).map(g => `<option value="${escapeHtmlText(g)}">${escapeHtmlText(g)}</option>`).join('');

  if (editId) {
    const entry = entries.find(e => e.id === editId || e.id === String(editId));
    if (!entry) return;

    document.getElementById('entry-modal-title').innerText = 'Eintrag bearbeiten';
    document.getElementById('e-edit-id').value = entry.id;
    document.getElementById('e-title').value = stripTopTrophy(entry.title);   // ältere Einträge: Emoji nicht ins Eingabefeld
    document.getElementById('e-date').value = entry.date;
    document.getElementById('e-gym').value = entry.gym || '';
    document.getElementById('e-content').value = entry.content;
  } else {
    document.getElementById('entry-modal-title').innerText = 'Allgemeinen Eintrag anlegen';
    document.getElementById('e-edit-id').value = '';
    document.getElementById('entry-form').reset();
    document.getElementById('e-date').value = todayLocalIso();
  }

  openModal('entry-modal');
}

export async function saveEntry(e) {
  e.preventDefault();
  const editId = document.getElementById('e-edit-id').value;

  const entryData = {
    type: 'general',
    title: document.getElementById('e-title').value,
    date: document.getElementById('e-date').value,
    gym: document.getElementById('e-gym').value || null,
    content: document.getElementById('e-content').value
  };

  if (currentAuthUser) {
    entryData.user_id = currentAuthUser.id;
    if (editId) entryData.id = editId;

    imHintergrund('log', async () => {
      await ensureProfileExists(currentAuthUser);
      const { error } = await supabaseClient.from('log_entries').upsert(entryData);
      if (error) throw error;
      refreshInBackground();
    }, { modal: 'entry-modal', fehler: 'Die Notiz konnte nicht gespeichert werden.' });
    return;
  } else {
    if (editId) {
      const idx = entries.findIndex(e => e.id === editId || e.id === Number(editId));
      if (idx !== -1) entries[idx] = { id: editId, ...entryData };
    } else {
      entries.push({ id: Date.now(), ...entryData });
    }
    saveStorage('boulder_entries', entries);
    renderAllViews();
  }

  closeModal('entry-modal');
}

export async function deleteEntry(id) {
  if (!await uiConfirm('Möchtest du diesen Eintrag wirklich löschen?')) return;

  if (currentAuthUser) {
    assignEntries(entries.filter(e => String(e.id) !== String(id)));
    renderEntries();
    imHintergrund('log', async () => {
      const { error } = await supabaseClient.from('log_entries').delete().eq('id', id);
      if (error) throw error;
      refreshInBackground();
    }, { fehler: 'Der Eintrag konnte nicht gelöscht werden.' });
  } else {
    assignEntries(entries.filter(e => e.id !== id));
    saveStorage('boulder_entries', entries);
    renderAllViews();
  }
}

export function renderEntries() {
  const container = document.getElementById('entries-list');
  let allCombined = [];

  // Nur Sessions (19.12.2026): freie Notizen gehören als Kommentar in die Session; ältere allgemeine und
  // Projekt-Einträge bleiben gespeichert und im Export, werden hier aber nicht mehr gezeigt.

  // Sessions als vollständige Karten (Kommentar steht in der Karte); am selben Tag nach Uhrzeit
  sessions.forEach(s => {
    allCombined.push({ id: `sess-${s.id}`, source: 'session', type: 'session', date: s.date, time: s.time || '', session: s });
  });

  allCombined.sort((a, b) => (new Date(b.date) - new Date(a.date)) || String(b.time || '').localeCompare(String(a.time || '')));


  if (allCombined.length === 0) {
    container.innerHTML = `<p class="text-sm text-slate-400 py-6 text-center">Noch keine Session – starte eine, wenn du in die Halle gehst, oder trage eine vergangene nach.</p>`;
    return;
  }

  container.innerHTML = allCombined.map(item => {
    if (item.source === 'session') return sessionCardHtml(item.session);
    const actionButtons = `
          <div class="flex gap-1">
            <button data-on-click="openEntryModal('${item.id}')" class="bg-slate-700 hover:bg-slate-600 text-slate-300 px-2 py-1 rounded text-xs">✏️</button>
            <button data-on-click="deleteEntry('${item.id}')" class="bg-slate-700 hover:bg-slate-600 text-slate-300 hover:text-red-400 px-2 py-1 rounded text-xs">🗑</button>
          </div>
        `;

    return `
          <div class="p-4 rounded-xl border border-slate-700 bg-slate-800 space-y-2">
            <div class="flex justify-between items-start gap-2">
              <div>
                <span class="text-xs text-slate-400">${item.date} ${item.gym ? '• ' + item.gym : ''}</span>
                <h4 class="font-bold text-slate-100 text-base">${entryTitleHtml(item.title)}</h4>
              </div>
              ${actionButtons}
            </div>
            <p class="text-xs text-slate-200 whitespace-pre-line leading-relaxed bg-slate-900/50 p-3 rounded-lg border border-slate-700/50">${escapeHtmlText(item.content)}</p>
          </div>
        `;
  }).join('');
}

// --- VIDEOS ---
export async function uploadVideoToFolder(projId, e) {
  const file = e.target.files[0];
  if (!file) return;

  const proj = projects.find(p => p.id === projId || p.id === String(projId));
  if (!proj) return;

  const timestamp = new Date(file.lastModified).toISOString().replace('T', ' ').substring(0, 16);

  const reader = new FileReader();
  reader.onload = async function(evt) {
    const videoData = { url: evt.target.result, timestamp };

    if (currentAuthUser) {
      await ensureProfileExists(currentAuthUser);
      const { error } = await supabaseClient.from('project_videos').insert({
        project_id: proj.id,
        user_id: currentAuthUser.id,
        url: videoData.url,
        timestamp: videoData.timestamp
      });
      if (error) {
        alert("Fehler beim Hochladen des Videos: " + error.message);
        return;
      }
      await fetchAllUserDataFromSupabase();
    } else {
      if (!proj.videos) proj.videos = [];
      proj.videos.push({ id: Date.now(), ...videoData });
      saveStorage('boulder_projects', projects);
      renderVideos();
    }
  };
  reader.readAsDataURL(file);
}

export async function deleteVideoFromFolder(projId, videoId) {
  if (!await uiConfirm('Möchtest du dieses Video löschen?')) return;

  if (currentAuthUser) {
    const { error } = await supabaseClient.from('project_videos').delete().eq('id', videoId);
    if (error) {
      alert("Fehler beim Löschen des Videos: " + error.message);
      return;
    }
    await fetchAllUserDataFromSupabase();
  } else {
    const proj = projects.find(p => p.id === projId || p.id === String(projId));
    if (proj && proj.videos) {
      proj.videos = proj.videos.filter(v => v.id !== videoId);
      saveStorage('boulder_projects', projects);
      renderVideos();
    }
  }
}

export function renderVideos() {
  const container = document.getElementById('videos-list');
  const filterSel = document.getElementById('video-folder-filter');
  if (!container || !filterSel) return;   // Videos-Tab entfernt
  const filterMode = filterSel.value;

  let displayProjects = [...projects];
  if (filterMode === 'WITH_VIDEOS_ONLY') {
    displayProjects = displayProjects.filter(p => p.videos && p.videos.length > 0);
  }

  if (displayProjects.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-500 py-6 text-center">Keine Projekt-Ordner vorhanden.</p>`;
    return;
  }

  container.innerHTML = displayProjects.map(p => {
    const videoList = p.videos || [];
    const videoGridHTML = videoList.length > 0 ? videoList.map(v => `
          <div class="bg-slate-900 p-2 rounded-lg border border-slate-700 flex flex-col justify-between items-center space-y-2">
            <video src="${escapeHtmlText(v.url)}" controls class="max-h-56 w-full rounded object-contain bg-black"></video>
            <div class="flex items-center justify-between w-full px-1 pt-1">
              <span class="text-[10px] text-slate-400">${v.timestamp || 'Kein Datum'}</span>
              <button data-on-click="deleteVideoFromFolder('${p.id}', '${v.id}')" class="text-xs text-slate-400 hover:text-red-400 font-bold">🗑</button>
            </div>
          </div>
        `).join('') : `<p class="text-xs text-slate-500 col-span-full py-4 text-center italic">Keine Videos hinterlegt.</p>`;

    return `
          <div class="bg-slate-800 rounded-xl border border-slate-700 overflow-hidden shadow-md">
            <div class="p-4 border-b border-slate-700 flex justify-between items-center gap-3">
              <div>
                <h4 class="font-bold text-slate-100 text-base">${escapeHtmlText(p.name)}</h4>
                <p class="text-xs text-slate-400">${p.gym} • ${p.level}</p>
              </div>
              <label class="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1.5 rounded-lg text-xs cursor-pointer">
                <span>+ Video hinzufügen</span>
                <input type="file" accept="video/*" data-on-change="uploadVideoToFolder('${p.id}', event)" class="hidden">
              </label>
            </div>
            <div class="p-4 bg-slate-900/40"><div class="grid grid-cols-1 sm:grid-cols-2 gap-3">${videoGridHTML}</div></div>
          </div>
        `;
  }).join('');
}

// ---------- Hallenprofil als Kopie an Freund*innen senden (supabase_gym_shares.sql) ----------
// Gesendet wird eine Momentaufnahme: Halle (Skala, Sektoren, Plan, gebaute Wände) und alle Routen mit ihren Infos.
// Beim Übernehmen entsteht daraus eine neue, eigenständige Halle der Empfänger*in – nichts bleibt verknüpft.
// Persönliches (Durchstiege, Bewertungen, Kommentare) steckt in map_route_interactions und wird nicht kopiert.
export const GYM_COPY_OMIT = ['id', 'user_id', 'created_at', 'updated_at', 'community_id'];   // Kopie ist immer eine eigene Halle
export const ROUTE_COPY_OMIT = ['id', 'gym_id', 'created_by', 'created_at', 'updated_at'];
export const omitKeys = (row, keys) => Object.fromEntries(Object.entries(row || {}).filter(([k]) => !keys.includes(k)));
export let gymShareModalGym = null;

export async function loadGymShares() {
  if (!currentAuthUser) { assignGymSharesIn([]); return; }
  const { data, error } = await supabaseClient.from('gym_shares')
    .select('id, sender_id, sender_username, gym_name, route_count, created_at')
    .eq('recipient_id', currentAuthUser.id).order('created_at', { ascending: false });
  assignGymSharesIn(error ? [] : (data || []));
}

export function gymShareMsg(text, ok = false) {
  const el = document.getElementById('gs-share-msg');
  el.textContent = text;
  el.classList.toggle('hidden', !text);
  el.classList.toggle('text-emerald-400', ok);
  el.classList.toggle('text-red-300', !ok);
}

export function openGymShareModal(gymName) {
  const scale = scales[gymName];
  if (!scale?.db_id || !scale.isOwner || scale.isPartner) return;
  gymShareModalGym = gymName;
  document.getElementById('gs-share-gym-name').textContent = gymName;
  const box = document.getElementById('gs-share-friends');
  const friends = [...localFriendsList].sort((a, b) => a.username.localeCompare(b.username));
  box.innerHTML = friends.length
    ? friends.map((f, i) => `
            <label class="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-700 bg-slate-900/50 px-3 py-2 hover:border-emerald-500/50">
              <input type="radio" name="gs-share-friend" value="${escapeHtmlText(f.id)}" ${i === 0 && friends.length === 1 ? 'checked' : ''} style="accent-color: var(--accent)">
              ${avatarCircle(f.avatarUrl, f.username, 'w-6 h-6 text-[10px]', f.id)}
              <span class="truncate text-slate-200">${escapeHtmlText(f.username)}</span>
            </label>`).join('')
    : '<p class="text-[11px] text-slate-500">Du hast noch keine Freund*innen. Füge zuerst jemanden unter „Freunde“ hinzu.</p>';
  document.getElementById('gs-share-send').disabled = !friends.length;
  gymShareMsg('');
  openModal('gym-share-modal');
}

export async function sendGymShare() {
  const gymName = gymShareModalGym;
  const scale = scales[gymName];
  const recipient = document.querySelector('input[name="gs-share-friend"]:checked')?.value;
  if (!scale?.db_id) return;
  if (!recipient) { gymShareMsg('Bitte wähle aus, an wen das Hallenprofil gehen soll.'); return; }
  const btn = document.getElementById('gs-share-send');
  btn.disabled = true;
  gymShareMsg('Wird gesendet …', true);
  try {
    const [{ data: gymRow, error: gErr }, { data: routeRows, error: rErr }] = await Promise.all([
      supabaseClient.from('gyms').select('*').eq('id', scale.db_id).single(),
      supabaseClient.from('gym_map_routes').select('*').eq('gym_id', scale.db_id)
    ]);
    if (gErr || rErr) throw (gErr || rErr);
    const gym = { ...omitKeys(gymRow, GYM_COPY_OMIT), origin_gym_id: gymRow.origin_gym_id || gymRow.id };
    const layout = mapLayouts[gymName] || gymRow.map_layout || null;   // lokale Hallenkarte ist evtl. neuer als die gespeicherte
    if (layout) gym.map_layout = layout;
    const routes = (routeRows || []).map(r => ({ ...omitKeys(r, ROUTE_COPY_OMIT), origin_route_id: r.origin_route_id || r.id }));
    const { error } = await supabaseClient.from('gym_shares').insert({
      recipient_id: recipient,
      sender_username: getActiveUserName(),
      gym_name: gymName,
      route_count: routes.length,
      payload: { version: 1, gym, extras: gymExtras[gymName] || null, layout, routes }
    });
    if (error) throw error;
    const friend = localFriendsList.find(f => String(f.id) === String(recipient));
    gymShareMsg(`Gesendet! ${friend ? friend.username : 'Deine Freund*in'} findet „${gymName}“ jetzt im Postfach.`, true);
    onboardingState.shared[gymName] = true;   // Einrichtungs-Checkliste: Schritt „Mit Freund*innen teilen“
    saveOnboarding();
    renderHomeOnboarding();
    setTimeout(() => closeModal('gym-share-modal'), 1600);
  } catch (error) {
    const m = error?.message || String(error);
    gymShareMsg(/gym_shares/.test(m) && /schema cache|does not exist|relation/i.test(m)
      ? 'Das Senden von Hallenprofilen ist noch nicht eingerichtet – bitte supabase_gym_shares.sql im SQL-Editor ausführen.'
      : /row-level security/i.test(m)
        ? 'Hallenprofile kannst du nur an bestätigte Freund*innen senden.'
        : /payload_size/.test(m)
          ? 'Das Hallenprofil ist zu groß zum Senden (vermutlich das Planbild).'
          : `Senden fehlgeschlagen: ${m}`);
  } finally {
    btn.disabled = false;
  }
}

export function renderInboxGymShares() {
  const el = document.getElementById('inbox-gym-share-list');
  if (!el) return;
  if (!gymSharesIn.length) { el.innerHTML = ''; return; }
  el.innerHTML = gymSharesIn.map(s => socKarteHtml('einladung', socRoboHtml(String(s.sender_id || ''), 32),
    `<b>${escapeHtmlText(s.sender_username || 'Jemand')}</b> schickt dir das Hallenprofil <b>„${escapeHtmlText(s.gym_name)}“</b> <span class="text-slate-500">(${s.route_count} Route${s.route_count === 1 ? '' : 'n'})</span>.`,
    '<p class="mt-0.5 text-[10px] text-slate-500 leading-snug">Beim Übernehmen bekommst du eine eigene Kopie, die du unabhängig bearbeiten kannst.</p>',
    socKnopfNein('Ablehnen', `declineGymShare(${jsAttrArg(s.id)})`) + socKnopfJa('Übernehmen', `acceptGymShare(${jsAttrArg(s.id)}, this)`))).join('');
}

// Eindeutiger Name im eigenen Konto (Hallennamen sind pro Person eindeutig)
export function uniqueOwnGymName(base, sender) {
  const taken = new Set(Object.keys(scales).filter(k => scales[k].isOwner).map(k => k.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  const stem = `${base} (von ${sender || 'Freund*in'})`;
  let name = stem, i = 2;
  while (taken.has(name.toLowerCase())) name = `${stem} ${i++}`;
  return name;
}

// Insert, das Spalten weglässt, die es in der eigenen Datenbank nicht (mehr) gibt
export async function insertDroppingUnknownColumns(table, rows, select = 'id') {
  const list = rows.map(r => ({ ...r }));
  for (let attempt = 0; attempt < 12; attempt++) {
    const res = await supabaseClient.from(table).insert(list).select(select);
    const missing = res.error && /Could not find the '([^']+)' column/i.exec(res.error.message || '');
    if (!missing) return res;
    list.forEach(r => delete r[missing[1]]);
  }
  return { data: null, error: { message: 'Zu viele unbekannte Spalten.' } };
}

export async function acceptGymShare(shareId, btn) {
  if (btn) btn.disabled = true;
  let newGymId = null;
  try {
    const { data: share, error } = await supabaseClient.from('gym_shares').select('*').eq('id', shareId).single();
    if (error) throw error;
    const p = share.payload || {};
    const name = uniqueOwnGymName(share.gym_name, share.sender_username);
    await ensureProfileExists(currentAuthUser);

    const gymRow = { ...omitKeys(p.gym, GYM_COPY_OMIT), user_id: currentAuthUser.id, name };
    const layoutCopy = p.layout ? { ...p.layout, updatedAt: new Date().toISOString() } : null;
    if (layoutCopy) gymRow.map_layout = layoutCopy;
    const { data: gymIns, error: gErr } = await insertDroppingUnknownColumns('gyms', [gymRow]);
    if (gErr) throw gErr;
    newGymId = gymIns?.[0]?.id;
    if (!newGymId) throw new Error('Die Halle konnte nicht angelegt werden.');

    // Routen in Paketen anlegen; schlägt eines fehl, wird die neue Halle wieder entfernt (inkl. Routen per Kaskade)
    const routes = (p.routes || []).map(r => ({ ...omitKeys(r, ROUTE_COPY_OMIT), gym_id: newGymId, created_by: currentAuthUser.id }));
    for (let i = 0; i < routes.length; i += 200) {
      const { error: rErr } = await insertDroppingUnknownColumns('gym_map_routes', routes.slice(i, i + 200));
      if (rErr) throw rErr;
    }

    // Lokal gespeicherte Teile mitnehmen (falls einzelne Spalten in der Datenbank fehlen)
    if (p.extras) { gymExtras[name] = p.extras; saveGymExtras(); }
    if (layoutCopy) { mapLayouts[name] = normalizeLayout(layoutCopy); saveMapLayouts(); }

    await supabaseClient.from('gym_shares').delete().eq('id', shareId);
    newGymId = null;   // erfolgreich – nicht mehr zurückrollen
    await fetchAllUserDataFromSupabase();
    await loadGymShares();
    renderSocial();
    alert(`„${name}“ wurde mit ${routes.length} Route${routes.length === 1 ? '' : 'n'} als dein eigenes Hallenprofil angelegt.`);
  } catch (error) {
    if (newGymId) await supabaseClient.from('gyms').delete().eq('id', newGymId);
    alert(`Übernehmen fehlgeschlagen: ${error?.message || error}`);
    if (btn) btn.disabled = false;
  }
}

export async function declineGymShare(shareId) {
  if (!await uiConfirm('Dieses Hallenprofil ablehnen? Die Sendung wird gelöscht.')) return;
  const { error } = await supabaseClient.from('gym_shares').delete().eq('id', shareId);
  if (error) { alert(`Ablehnen fehlgeschlagen: ${error.message}`); return; }
  assignGymSharesIn(gymSharesIn.filter(s => String(s.id) !== String(shareId)));
  renderSocial();
}

// --- HALLEN & EINSTELLUNGEN ---
// Auf-/Zu-Zustand der Ausklappbereiche überlebt das Neuzeichnen (Gruppen und Karten standardmäßig zu)
export const gymGroupOpen = {};
// Offene ⋯-Menüs (.punkt-menue) schließen: nach einer Auswahl und beim Tippen daneben
document.addEventListener('click', e => {
  document.querySelectorAll('details.punkt-menue[open]').forEach(d => { if (!d.contains(e.target) || e.target.closest('button')) d.open = false; });
});

export const openGymCards = new Set();
export let gymCardsErste = true;   // nur eine Halle: gleich aufgeklappt zeigen
export function onGymCardToggle(el) {
  if (el.open) openGymCards.add(el.dataset.gym); else openGymCards.delete(el.dataset.gym);
}

export function renderGymScalesView() {
  const container = document.getElementById('gym-scales-container');
  // Hallenadmin-Ansicht: nur die eigenen Partnerhallen, jeweils mit Partner-Verwaltung in der Karte
  const adminView = partnerUiRole === 'hall_admin';
  const gymKeys = Object.keys(scales).filter(g => !adminView || (scales[g].isPartner && scales[g].isOwner));


  if (gymKeys.length === 0) {
    container.innerHTML = adminView
      ? `<p class="text-sm text-slate-400 py-4">${currentAuthUser ? 'Noch keine Partnerhalle angelegt. Lege unten deine erste an.' : 'Melde dich mit dem Hallenadmin-Konto an.'}</p>`
      : `<p class="text-sm text-slate-400 py-4">Noch kein Hallenprofil angelegt. Lege über „+ Halle“ deine erste Halle an.</p>`;
    renderPartnerRoleUi();
    return;
  }

  if (adminView) { container.innerHTML = gymKeys.map(partnerVerwaltungHtml).join(''); renderPartnerRoleUi(); return; }   // js/personal.js

  // Zwei Ausklappbereiche (Partnerhallen / eigene Hallenprofile), jeweils nur wenn es Hallen darin gibt.
  // Jede Halle erscheint zunächst als kompakte Zeile (Logo + Name) und klappt per Tippen zur vollen Karte auf.
  if (gymCardsErste && gymKeys.length === 1) openGymCards.add(gymKeys[0]);
  gymCardsErste = false;
  const cardHtml = gymName => {
    const scale = scales[gymName];
    const isPartner = !!scale.isPartner;
    const isReadOnly = !canEditPartnerGym(gymName);
    const isHome = homeGym === gymName;
    const zones = scale.zones || [];
    const levelCount = Object.keys(scale.mapping || {}).length;
    const routeCount = mapRoutes.filter(r => r.gymName === gymName && !routeHiddenBySectorStatus(r, gymName)).length;
    const nSecs = gymLevelLayouts(gymName).reduce((n, x) => n + (x.layout.sectors || []).length, 0) || zones.length;
    const nLevels = gymLevels(gymName).length;
    const wert = (label, z) => `<span class="lb-wert"><b>${z}</b><small>${label}</small></span>`;
    const climbCfg = getClimbCfg(scale);
    const pause = gymPauseOpen(gymName);
    const climbTxt = climbCfg ? [climbUses(scale).hall ? 'Hallenskala' : '', climbUses(scale).uiaa ? 'UIAA' : '', climbUses(scale).french ? 'Franz.' : ''].filter(Boolean).join(' + ') : '';
    return `
          <details class="gym-card kasten-flaeche ${isHome ? 'is-home' : ''}" data-gym="${escapeHtmlText(gymName)}" data-on-toggle="onGymCardToggle(this)" ${openGymCards.has(gymName) ? 'open' : ''}>
            <summary class="gc-summary">
              ${partnerGymTileHtml(gymName)}
              <span class="min-w-0 flex-1 flex items-center gap-1.5 text-base font-bold text-slate-100 leading-tight break-words">${escapeHtmlText(gymName)}${isPartner ? partnerIconHtml('text-base') : ''}${scale.isCommunity ? communityIconHtml('text-base') : ''}</span>
              ${isHome ? '<span class="ico-cur flex-shrink-0 text-sm" style="color: rgb(var(--gold))" title="Stammhalle">⭐</span>' : ''}
              ${pause ? `<span class="flex-shrink-0" title="Statistik pausiert">${PAUSE_ICON_SVG}</span>` : ''}
              <span class="gc-chevron" aria-hidden="true">›</span>
            </summary>
            <div class="pb-4 space-y-4">
            ${pause ? `<p class="flex items-center gap-1.5 text-[11px] text-slate-300 bg-slate-900/50 border border-slate-700/60 rounded-lg px-2.5 py-1.5">${PAUSE_ICON_SVG}<span>Statistik pausiert seit ${new Date(pause.from).toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' })} – neu geschraubte Routen zählen nicht. Endet automatisch mit deiner nächsten Session oder Route hier.</span></p>` : ''}
            <p class="text-sm text-slate-400">${scale.isCommunity ? `${scale.communityName && scale.communityName !== gymName ? `Community „${escapeHtmlText(scale.communityName)}“ · ` : ''}${isReadOnly ? (scale.communityRole === 'routes' ? 'deine Rechte: Routen' : 'du bist Mitglied (nur ansehen)') : `deine Rechte: Halle & Routen · Umschrauben alle ${scale.cycleWeeks || 4} Wochen`}` : isReadOnly ? (isPartnerSetter(gymName) ? 'Partnerhalle · du bist Routesetter' : 'Partnerhallenprofil · schreibgeschützt') : `${isPartner ? 'Partnerhalle · du bist Hallenadmin · ' : ''}Umschrauben alle ${scale.cycleWeeks || 4} Wochen`}</p>

            ${partnerProfileHtml(gymName)}

            <div class="lb-werte">${wert(routeCount === 1 ? 'Route' : 'Routen', routeCount)}${wert('Level', levelCount)}${wert(nSecs === 1 ? 'Sektor' : 'Sektoren', nSecs)}${nLevels > 1 ? wert('Ebenen', nLevels) : ''}</div>
            ${climbCfg ? `<p class="text-sm text-slate-400">🧗 <span>${climbTxt}</span></p>` : ''}

            <div class="flex flex-wrap items-center gap-2">
              ${isReadOnly ? '' : `<button data-on-click="openCustomScaleModal(${jsAttrArg(gymName)})" class="gs-schalter">✏️ <span>Bearbeiten</span></button>`}
              ${isPartner ? `<button data-on-click="selectPartnerGym(partnerGymKeyById(${jsAttrArg(String(scale.db_id))}))" class="gs-schalter">🗺️ <span>Zur Karte</span></button>` : ''}
              ${isHome ? '' : `<button data-on-click="toggleHomeGym(${jsAttrArg(gymName)})" class="gs-schalter" title="Diese Halle wird beim Öffnen der App automatisch ausgewählt">☆ <span>Stammhalle</span></button>`}
              <details class="punkt-menue hoch ml-auto">
                <summary title="Mehr" aria-label="Mehr">⋯</summary>
                <div>${isHome ? `<button type="button" data-on-click="toggleHomeGym(${jsAttrArg(gymName)})">Nicht mehr Stammhalle</button>` : ''}
                  <button type="button" data-on-click="toggleGymPause(${jsAttrArg(gymName)})">${pause ? 'Pause beenden' : 'Statistik pausieren'}</button>
                  ${!isPartner && scale.isOwner && scale.db_id ? `<button type="button" data-on-click="openGymShareModal(partnerGymKeyById(${jsAttrArg(String(scale.db_id))}))">Als Kopie an Freund*in senden</button>` : ''}
                  ${isReadOnly || (scale.isCommunity && !scale.isOwner) ? '' : `<button type="button" data-on-click="deleteCustomScale(${jsAttrArg(gymName)})" class="text-red-400">Löschen</button>`}</div>
              </details>
            </div>
            </div>
          </details>
        `;
  };
  let gruppen = true;
  // Gruppen nur, wenn es mehrere Arten von Hallen gibt – sonst stünde eine Überschrift über der einzigen Liste
  const groupHtml = (fold, title, keys) => !gruppen ? keys.map(cardHtml).join('') : keys.length ? `
        <details class="gym-group" data-fold="${fold}" data-on-toggle="setGymGroupOpen('${fold}', this.open)" ${gymGroupOpen[fold] ? 'open' : ''}>
          <summary class="gym-group-summary">
            <span class="text-sm font-bold text-slate-100">${title}</span>
            <span class="flex items-center gap-2 text-[11px] text-slate-400">${keys.length}<span class="gc-chevron" aria-hidden="true">›</span></span>
          </summary>
          <div class="space-y-2 pt-2">${keys.map(cardHtml).join('')}</div>
        </details>` : '';
  const partnerKeys = gymKeys.filter(g => scales[g].isPartner);
  const communityKeys = gymKeys.filter(g => scales[g].isCommunity);
  const ownKeys = gymKeys.filter(g => !scales[g].isPartner && !scales[g].isCommunity);
  gruppen = [partnerKeys, communityKeys, ownKeys].filter(k => k.length).length > 1;
  container.innerHTML = groupHtml('partner', `${partnerIconHtml('text-base')} Partnerhallen`, partnerKeys)
    + groupHtml('community', `<span class="inline-flex items-center gap-1.5">${communityIconHtml('text-base')} Community-Hallen</span>`, communityKeys)
    + groupHtml('own', '🏢 Meine Hallenprofile', ownKeys);
  if (container.querySelector('[data-ch-deadline]')) chStartTick();
  renderPartnerRoleUi();
}

export function openCustomScaleModal(gymName = null) {
  if (csTut) csTutEnd();   // normales Öffnen: kein Tutorial-Modus
  if (gymName && !canEditPartnerGym(gymName)) {
    alert('Partnerhallenprofile sind schreibgeschützt.');
    return;
  }
  assignPendingPartnerCreate(false);
  assignPendingCommunityGym(null);   // wird bei „Neue Halle für die Community“ direkt nach dem Öffnen wieder gesetzt
  setCustomScalePartnerMode(!!(gymName && scales[gymName]?.isPartner));
  const form = document.getElementById('custom-scale-form');
  form.reset();
  const levelsContainer = document.getElementById('cs-levels-container');
  levelsContainer.innerHTML = '';

  if (gymName && scales[gymName]) {
    const scale = scales[gymName];
    document.getElementById('custom-scale-modal-title').innerText = 'Halle & Skala bearbeiten';
    document.getElementById('cs-edit-old-name').value = gymName;
    document.getElementById('cs-gym-name').value = gymName;
    document.getElementById('cs-gym-zones').value = (scale.zones || []).join(', ');
    csRenderZones(scale.zones || []);
    document.getElementById('cs-cycle').value = scale.cycleWeeks || 4;
    document.getElementById('cs-has-fb').checked = scale.hasFB !== false;
    document.getElementById('cs-auto-convert').checked = scale.autoConvert !== false;
    document.getElementById('cs-home-gym').checked = homeGym === gymName;

    assignCurrentUploadedPlan(scale.planUrl || null);
    updatePlanPreview();
    const lv = gymLevels(gymName);
    document.getElementById('cs-level-base-name').value = lv[0].name;
    csExtraLevels = lv.slice(1).map(l => ({ ...l }));
    renderGymLevelRows();

    Object.entries(scale.mapping || {}).forEach(([lvl, fb]) => addLevelRowToForm(lvl, fb, (scale.mappingV || {})[lvl] || ''));
    document.querySelectorAll('.cs-level-row').forEach(r => { r.dataset.alt = r.querySelector('.cs-lvl-name').value; });   // bisheriger Name: Umbenennen nimmt die Routen mit
  } else {
    document.getElementById('custom-scale-modal-title').innerText = 'Neue Halle anlegen';
    document.getElementById('cs-edit-old-name').value = '';
    // Defaults: Sektoren A–L, 9 Schwierigkeitsstufen mit FB-Umrechnung (V wird automatisch ergänzt)
    document.getElementById('cs-gym-zones').value = defaultZones().join(', ');
    csRenderZones(defaultZones());
    document.getElementById('cs-has-fb').checked = true;
    document.getElementById('cs-auto-convert').checked = true;
    document.getElementById('cs-home-gym').checked = false;
    assignCurrentUploadedPlan(null);
    updatePlanPreview();
    csExtraLevels = [];
    renderGymLevelRows();
    csZeilenSetzen(csStandardLevel());
  }
  fillClimbForm(gymName && scales[gymName] ? scales[gymName].climb : null);
  csSkalaErkennen();
  onAutoConvertToggle();   // ältere Profile ohne V-Werte: bei aktiver Umrechnung gleich ergänzt zeigen
  csSpaltenVorher = {};
  toggleFBMappingsInForm();
  openModal('custom-scale-modal');
}

// --- Sektoren als Chips: Name antippen = umbenennen, ✕ = weg. Gespeichert wird wie bisher über #cs-gym-zones (mit Komma getrennt) ---
export function csZoneChipHtml(name) {
  return `<span class="hp-sektor"><input type="text" value="${escapeHtmlText(name)}" size="${Math.max(name.length, 4)}" maxlength="40" aria-label="Name des Sektors" data-on-input="csZonesSync()" data-on-keydown.enter.prevent="csAddZone()"><button type="button" data-on-click="csRemoveZone(this)" aria-label="Sektor entfernen">✕</button></span>`;
}
export function csRenderZones(zones) {
  document.getElementById('cs-zone-chips').innerHTML = (zones.length ? zones : ['']).map(csZoneChipHtml).join('')
    + (zones.length > 10 ? `<button type="button" data-on-click="csZonenAlle()" class="hp-knopf cs-alle">Alle ${zones.length} zeigen</button>` : '')
    + '<button type="button" data-on-click="csAddZone()" class="hp-knopf">+ Sektor</button>';
  document.getElementById('cs-zone-chips').classList.toggle('zu', zones.length > 10);
  csZonesSync();
}
export function csZonesSync() {
  const inputs = [...document.querySelectorAll('#cs-zone-chips input')];
  inputs.forEach(i => { i.size = Math.max(i.value.length, 4); i.required = false; });
  const names = inputs.map(i => i.value.trim()).filter(Boolean);
  if (!names.length && inputs[0]) inputs[0].required = true;   // mindestens ein Sektor, wie bisher
  document.getElementById('cs-gym-zones').value = names.join(', ');
}
export function csZonenAlle() { document.getElementById('cs-zone-chips').classList.remove('zu'); }
export function csAddZone() {
  csZonenAlle();
  const box = document.getElementById('cs-zone-chips');
  let leer = [...box.querySelectorAll('input')].find(i => !i.value.trim());
  if (!leer) { box.lastElementChild.insertAdjacentHTML('beforebegin', csZoneChipHtml('')); leer = [...box.querySelectorAll('input')].pop(); }
  csZonesSync();
  leer.focus();
}
export function csRemoveZone(btn) {
  btn.parentElement.remove();
  if (!document.querySelector('#cs-zone-chips input')) csRenderZones([]); else csZonesSync();
}
export function csStepCycle(d) {
  const el = document.getElementById('cs-cycle');
  el.value = Math.min(20, Math.max(1, (parseInt(el.value) || 4) + d));
}

// --- Ebenen im Hallenprofil-Formular (Ebene 1 nutzt den Hallenplan oben) ---
export let csExtraLevels = [];   // [{ id, name, plan }]
export function renderGymLevelRows() {
  const box = document.getElementById('cs-extra-levels');
  if (!box) return;
  box.innerHTML = csExtraLevels.map((l, i) => `
        <div class="hp-ebene space-y-2">
          <div class="flex items-center gap-2">
            <span class="text-[11px] font-semibold text-slate-400 whitespace-nowrap">Ebene ${i + 2}</span>
            <input type="text" value="${escapeHtmlText(l.name)}" maxlength="40" placeholder="z. B. Obergeschoss" data-on-input="csSetExtraLevelName(${i}, this.value)" class="hp-feld min-w-0 flex-1">
            <button type="button" data-on-click="removeGymLevelRow(${i})" class="hp-weg" title="Ebene entfernen" aria-label="Ebene entfernen">✕</button>
          </div>
          <div class="flex items-center gap-2">
            ${l.plan ? `<img src="${escapeHtmlText(l.plan)}" alt="Plan" class="w-12 h-9 object-cover rounded border border-slate-700">` : ''}
            <label class="hp-knopf">${l.plan ? 'Plan ersetzen' : '+ Hallenplan'}<input type="file" accept="image/*" class="sr-only" data-on-change="handleLevelPlanUpload(event, ${i})"></label>
            ${l.plan ? `<button type="button" data-on-click="csClearExtraLevelPlan(${i})" class="text-[11px] text-slate-400 hover:text-red-400">Plan löschen</button>` : ''}
          </div>
        </div>`).join('');
  const has = csExtraLevels.length > 0;
  document.getElementById('cs-level-base-name').classList.toggle('hidden', !has);
  document.getElementById('cs-plan-label').innerText = has ? 'Ebene 1 · Hallenplan' : 'Hallenplan';
}
export function addGymLevelRow() {
  csExtraLevels.push({ id: 'l' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: '', plan: null });
  renderGymLevelRows();
  const inputs = document.querySelectorAll('#cs-extra-levels input[type="text"]');
  inputs[inputs.length - 1]?.focus();
}
// Eine Ebene mit Routen oder gebauter Karte lässt sich nicht einfach entfernen
export function removeGymLevelRow(i) {
  const l = csExtraLevels[i];
  const gym = document.getElementById('cs-edit-old-name').value;
  if (l && gym && scales[gym]) {
    const used = mapRoutes.some(r => r.gymName === gym && routeLevel(r) === l.id) || layoutHasShapes(levelLayoutOf(mapLayouts[gym], l.id));
    if (used) { alert('Diese Ebene enthält noch Routen oder eine gebaute Hallenkarte. Entferne zuerst die Routen und Sektoren dieser Ebene.'); return; }
  }
  csExtraLevels.splice(i, 1);
  renderGymLevelRows();
}
export function handleLevelPlanUpload(e, i) {
  const file = e.target.files[0];
  if (!file || !csExtraLevels[i]) return;
  e.target.value = '';
  compressPlanFile(file, (base64) => { csExtraLevels[i].plan = base64; renderGymLevelRows(); });
}
export function readGymLevelsForm() {
  if (!csExtraLevels.length) return null;
  return [{ id: BASE_LEVEL, name: document.getElementById('cs-level-base-name').value.trim() },
    ...csExtraLevels.map(l => ({ id: l.id, name: (l.name || '').trim(), plan: l.plan || null }))];
}

export function addLevelRowToForm(lvlName = '', fbVal = '', vVal = '') {
  const container = document.getElementById('cs-levels-container');
  const row = document.createElement('div');
  row.className = 'flex items-center gap-2 cs-level-row';
  row.innerHTML = `
        <input type="text" value="${escapeHtmlText(lvlName)}" placeholder="Level Name" required data-on-input="csNameInput(this)" class="cs-lvl-name hp-feld w-2/5 min-w-0">
        <input type="text" value="${escapeHtmlText(fbVal)}" placeholder="FB" data-on-input="onLevelScaleInput(this,'fb')" class="cs-lvl-fb hp-feld w-[30%] min-w-0">
        <input type="text" value="${escapeHtmlText(vVal)}" placeholder="V" data-on-input="onLevelScaleInput(this,'v')" class="cs-lvl-v hp-feld w-[30%] min-w-0">
        <button type="button" data-on-click="csFarbeHoch(this)" class="hp-weg cs-hoch" aria-label="Eine Stufe leichter" title="Eine Stufe leichter">↑</button>
        <button type="button" data-on-click="csZeileWeg(this)" class="hp-weg" aria-label="Zeile entfernen">✕</button>
      `;
  container.appendChild(row);
  const hasFB = document.getElementById('cs-has-fb').checked;
  row.querySelector('.cs-lvl-fb').disabled = !hasFB;
  row.querySelector('.cs-lvl-v').disabled = !hasFB;
  csSpaltenKnoepfe();
}

// ---------- Skala der Halle (29.12.2026): eigene Level, V-Skala, Fontainebleau oder Farben ----------
// Bei V/Fb/Farben SIND die Grade die Levelnamen („V5“, „6a+“, „3 Grün“) – Karte, Listen, Ziele und Filter zeigen sie dadurch überall. Es gibt
// keine eigene Einstellung in der Datenbank: Die Skala wird an den Namen erkannt (gradSkala in kern.js).
// Halle mit Routen → V/Fb: normalerweise je Grad eine Zeile; die vorhandenen Routen heißen nach dem Bereich ihres Levels („6a–6a+“) und
// verschwinden mit dem Umschrauben. „Einzelne Grade“ aus: Die Level bleiben Zeilen und heißen nach ihrem Bereich.
export let csSkala = 'level';
export let csEinzeln = true;
export let csBasis = { art: 'level', werte: [] };   // Zeilen der Skala, mit der die Halle geöffnet wurde: Ausgangspunkt jeder Umrechnung
export let csUmbenannt = [];    // [alt, neu]: Routen ohne eigene Zeile, die beim Speichern umbenannt werden
export let csSkalaStand = {};   // Skala → { werte, umb } vor dem Umschalten: Zurückschalten stellt sie genau wieder her
export const CS_BEREICH = { v: ['V0', 'V10'], fb: ['4a', '7c+'] };   // Vorschlag für neue Hallen
export const csGrade = art => art === 'v' ? [...new Set(FB_V_TABLE.map(r => r.v))] : FB_V_TABLE.slice(2).map(r => fbToDisplay(r.fb));   // Fb ab 3
export const csZeilen = () => [...document.querySelectorAll('.cs-level-row')];
export const csZeilenWerte = () => csZeilen().map(z => ['name', 'fb', 'v'].map(k => z.querySelector('.cs-lvl-' + k).value).concat(z.dataset.alt || ''));
export function csZeilenSetzen(werte) {
  document.getElementById('cs-levels-container').innerHTML = '';
  werte.forEach(([name, fb, v, alt]) => { addLevelRowToForm(name, fb, v); if (alt) csZeilen().pop().dataset.alt = alt; });
}
export const csStandardLevel = () => DEFAULT_HALL_TO_FB.map(r => [`Level ${r.hall_scale}`, r.fb, convertFbToV(r.fb) || '']);
export const csGym = () => document.getElementById('cs-edit-old-name').value;
// Boulderrouten dieser Halle, auch abgeschraubte
export const csRouten = () => mapRoutes.concat(archivedRoutes).filter(r => r.gymName === csGym() && !routeIsClimb(r));
export const csHatRouten = alt => !!alt && csRouten().some(r => r.grade === alt);   // hängen (oder hingen) Routen an diesem Level?
// Position [von, bis] eines Namens in der Gradliste, null = kein Grad dieser Skala
export function csGradLage(name) {
  const liste = csGrade(csSkala), norm = csSkala === 'v' ? normVGrade : normFbGrade;
  const p = splitRange(name).map(x => { const g = norm(x); return g ? Math.max(0, liste.indexOf(csSkala === 'v' ? g : fbToDisplay(g))) : -1; });
  return p.length && p.length < 3 && p.every(i => i >= 0) ? [p[0], p[p.length - 1]] : null;
}
export const csIstBereich = name => csSkala !== 'farbe' && csSkala !== 'level' && !csGrade(csSkala).includes(name.trim());
// Nach dem Öffnen (auch beim Fortsetzen des Tutorials): Skala an den Zeilen erkennen
export function csSkalaErkennen() {
  const werte = csZeilenWerte();
  csSkala = gradSkala(werte.map(w => w[0]).filter(Boolean), gymHoldColors(csGym()));
  csBasis = { art: csSkala, werte }; csSkalaStand = {}; csUmbenannt = [];
  csEinzeln = !werte.some(w => csIstBereich(w[0]) && splitRange(w[0]).length > 1);
  csSkalaAnzeigen();
}
export function csBereichZeigen(von, bis) {
  const liste = csGrade(csSkala);
  for (const [id, i] of [['cs-von', von], ['cs-bis', bis]]) {
    const sel = document.getElementById(id);
    sel.innerHTML = liste.map((g, k) => `<option value="${escapeHtmlText(k)}">${escapeHtmlText(g)}</option>`).join('');
    sel.value = String(i);
  }
}
export function csSkalaAnzeigen() {
  const art = csSkala, stufen = art === 'v' || art === 'fb', zeig = (id, an) => document.getElementById(id).classList.toggle('hidden', !an);
  document.getElementById('cs-boulder-details').dataset.skala = art;
  document.querySelectorAll('#cs-skala > button').forEach(b => { const an = b.dataset.skala === art; b.classList.toggle('seg-an', an); b.setAttribute('aria-pressed', String(an)); });
  document.getElementById('cs-kopf-name').textContent = { level: 'Level', v: 'V-Skala', fb: 'Fontainebleau', farbe: 'Farbe' }[art];
  document.getElementById('cs-has-fb-text').textContent = { v: 'FB dazu', fb: 'V dazu' }[art] || 'FB und V';
  document.getElementById('cs-level-neu').textContent = stufen ? '+ Grad' : '+ Level';
  zeig('cs-level-neu', art !== 'farbe');
  zeig('cs-bereich', stufen);
  zeig('cs-farben', art === 'farbe');
  zeig('cs-einzeln-chip', stufen && csBasis.werte.some(w => csHatRouten(w[3])));
  document.getElementById('cs-einzeln').checked = csEinzeln;
  const hinweis = art === 'farbe' ? 'Tippe die Farben von leicht nach schwer an. Beim Setzen wählst du dann nur noch die Farbe, der Grad steht damit fest.'
    : csUmbenannt.length && stufen ? 'Neue Routen bekommen einen genauen Grad. Vorhandene behalten den Bereich ihres Levels, zum Beispiel „6a–6a+“, bis du sie änderst.' : '';
  document.getElementById('cs-skala-hinweis').textContent = hinweis;
  zeig('cs-skala-hinweis', !!hinweis);
  if (art === 'farbe') csFarbenZeigen();
  if (!stufen) return;
  const lagen = csZeilenWerte().map(w => csGradLage(w[0])).filter(Boolean);
  if (lagen.length) csBereichZeigen(Math.min(...lagen.map(l => l[0])), Math.max(...lagen.map(l => l[1])));
}
// Zeilen der geöffneten Skala in eine andere übersetzen (nur Hallen mit Routen: jede Zeile kennt ihren bisherigen Namen)
export function csUmrechnen(art) {
  const namen = new Set();
  return csBasis.werte.map(([name, fb, v, alt], i) => {
    let neu = art === 'level' ? `Level ${i + 1}` : (art === 'v' ? v || convertFbToV(fb) : fb || convertVToFb(v)) || '';
    neu = neu.trim().replace(/\s*[-–—]\s*/g, '–');
    if (namen.has(neu)) neu = `${neu} (${name})`;   // zwei Level im selben Grad: unterscheidbar und trotzdem richtig eingeordnet
    if (!neu || (art !== 'level' && gradArt(gradNummer(neu)) !== art)) neu = name;
    namen.add(neu);
    return [neu, fb, v, alt];
  });
}
export function csSkalaFuellen() {
  const art = csSkala, belegt = csBasis.werte.some(w => csHatRouten(w[3]));
  csUmbenannt = [];
  if (art === 'farbe' || !belegt) {
    csZeilenSetzen(art === 'level' ? csStandardLevel() : []);
    if (CS_BEREICH[art]) { csBereichZeigen(...CS_BEREICH[art].map(g => csGrade(art).indexOf(g))); csBereichWahl(); }
    return;
  }
  const zeilen = csUmrechnen(art);
  if (art === 'level') {   // Routen mit altem Bereich („6a–6a+“) gehen mit ihrem Grad
    const alte = csBasis.werte.map(w => w[3] || w[0]);
    new Set(csRouten().map(r => r.grade)).forEach(g => { const i = alte.indexOf(gradStufeIn(alte, g)); if (i >= 0 && !alte.includes(g)) csUmbenannt.push([g, zeilen[i][0]]); });
  }
  if (art === 'level' || !csEinzeln) { csZeilenSetzen(zeilen); return; }
  const lagen = zeilen.map(w => csGradLage(w[0])).filter(Boolean);
  csUmbenannt = zeilen.filter(w => csIstBereich(w[0]) && csHatRouten(w[3])).map(w => [w[3], w[0]]);
  csZeilenSetzen(zeilen.filter(w => !csIstBereich(w[0])).map(([n, fb, v, alt]) => art === 'v' ? [n, convertVToFb(n) || fb, n, alt] : [n, n, convertFbToV(n) || v, alt]));   // genauer Grad: Umrechnung aus der Tabelle
  csBereichZeigen(...(lagen.length ? [Math.min(...lagen.map(l => l[0])), Math.max(...lagen.map(l => l[1]))] : CS_BEREICH[art].map(g => csGrade(art).indexOf(g))));
  csBereichWahl();
}
export function csSkalaWahl(art) {
  if (art === csSkala) return;
  const werte = csZeilenWerte();
  if (csSkala === csBasis.art && !csUmbenannt.length) csBasis.werte = werte;
  csSkalaStand[csSkala] = { werte, umb: csUmbenannt, einzeln: csEinzeln };
  csSkala = art;
  const stand = csSkalaStand[art];
  if (stand && (art === 'level' || art === 'farbe' || stand.einzeln === csEinzeln)) { csUmbenannt = stand.umb; csZeilenSetzen(stand.werte); }
  else csSkalaFuellen();
  csSkalaAnzeigen();
  csSpaltenVorher = {};
  csSpaltenKnoepfe();
}
export function csEinzelnWahl(an) {
  csEinzeln = an;
  if (csSkala === csBasis.art && !csUmbenannt.length && !an) csZeilenSetzen(csBasis.werte); else csSkalaFuellen();
  csSkalaAnzeigen();
  csSpaltenKnoepfe();
}
// „Von … bis“: fehlende Grade ergänzen, überzählige entfernen; Zeilen mit Routen und eigene Namen bleiben immer stehen
export function csBereichWahl() {
  const a = Number(document.getElementById('cs-von').value), b = Number(document.getElementById('cs-bis').value), von = Math.min(a, b), bis = Math.max(a, b);
  document.getElementById('cs-von').value = String(von); document.getElementById('cs-bis').value = String(bis);
  const zeilen = csZeilenWerte().filter(w => { const l = csGradLage(w[0]); return !l || (l[1] >= von && l[0] <= bis) || csHatRouten(w[3]); });
  const lagen = zeilen.map(w => csGradLage(w[0])).filter(Boolean), auto = document.getElementById('cs-auto-convert').checked;
  csGrade(csSkala).forEach((g, i) => {
    if (i < von || i > bis || lagen.some(l => i >= l[0] && i <= l[1])) return;
    zeilen.push(csSkala === 'v' ? [g, auto ? convertVToFb(g) || '' : '', g] : [g, g, auto ? convertFbToV(g) || '' : '']);
  });
  csZeilenSetzen(zeilen.sort((x, y) => gradNummer(x[0]) - gradNummer(y[0])));
}
// V-/Fb-Halle: Der Name ist zugleich der V- bzw. Fb-Wert, der andere wird umgerechnet
export function csNameInput(input) {
  if (csSkala !== 'v' && csSkala !== 'fb') return;
  const feld = input.closest('.cs-level-row').querySelector('.cs-lvl-' + csSkala);
  feld.value = input.value;
  onLevelScaleInput(feld, csSkala);
}
// ---- Farben: antippen = hinten anfügen bzw. entfernen; Reihenfolge = Schwierigkeit, ↑ schiebt eine Zeile nach vorn ----
export const csFarbListe = () => [...Object.keys(HOLD_COLOR_MAP).map(v => ({ v, name: v })), ...gymHoldColors(csGym()).map(c => ({ v: c.v, name: c.name || holdColorLabel(c.v) }))];
export function csFarbenZeigen() {
  const farben = csFarbListe(), an = new Set();
  csZeilen().forEach((z, i) => {
    const feld = z.querySelector('.cs-lvl-name'), v = z.dataset.farbe || gradFarbe(feld.value, farben);
    if (!v) return;
    z.dataset.farbe = v; an.add(v);
    feld.value = `${i + 1} ${farben.find(f => f.v === v)?.name || holdColorLabel(v)}`;
    feld.readOnly = true;
    const bg = holdColorBg(v);
    feld.style.setProperty('--c', bg.includes('gradient') ? bg : `linear-gradient(${bg}, ${bg})`);   // als Bild, damit nur das kleine Feld gefärbt ist
  });
  document.getElementById('cs-farben').innerHTML = farben.map(f =>
    `<button type="button" class="col-btn" data-v="${escapeHtmlText(f.v)}" data-on-click="csFarbeWahl(this.dataset.v)" aria-pressed="${an.has(f.v)}" aria-label="${escapeHtmlText(f.name)}" title="${escapeHtmlText(f.name)}" style="--c:${holdColorBg(f.v)}"></button>`).join('');
}
export function csFarbeWahl(v) {
  const da = csZeilen().find(z => z.dataset.farbe === v);
  if (da) da.remove(); else { addLevelRowToForm('?', '', ''); csZeilen().pop().dataset.farbe = v; }
  csFarbenZeigen();
  csSpaltenKnoepfe();
}
export function csFarbeHoch(btn) {
  const z = btn.closest('.cs-level-row');
  if (z.previousElementSibling) z.previousElementSibling.before(z);
  csFarbenZeigen();
}
export function csZeileWeg(btn) {
  btn.closest('.cs-level-row').remove();
  if (csSkala === 'farbe') csFarbenZeigen();
  csSpaltenKnoepfe();
}
// Farbskala neu gewählt: vorhandene Routen auf Wunsch nach ihrer Grifffarbe einordnen. false = Fehler (Meldung kam schon)
export async function csFarbenZuweisen() {
  if (csSkala !== 'farbe' || csBasis.art === 'farbe') return true;
  const gym = csGym(), gymId = scales[gym]?.db_id;
  const grade = new Map(csZeilen().map(z => [z.dataset.farbe, z.querySelector('.cs-lvl-name').value.trim()]));
  const routen = csRouten().filter(r => grade.has(r.holdColor));
  if (!routen.length || !await uiConfirm(`Vorhandene Routen nach Farbe einordnen?\n\nBei ${routen.length} Routen ersetzt der Grad ihrer Grifffarbe den bisherigen Grad. Mit „Abbrechen“ behalten sie den alten.`)) return true;
  if (currentAuthUser && gymId) {
    for (const [farbe, name] of grade) {
      const { error } = await supabaseClient.from('gym_map_routes').update({ grade: name }).eq('gym_id', gymId).eq('hold_color', farbe).is('climb_data', null);
      if (error) { alert('Die Routen konnten nicht umgestellt werden: ' + error.message); return false; }
    }
  }
  routen.forEach(r => { r.grade = grade.get(r.holdColor); });
  if (!currentAuthUser) { saveStorage('boulder_map_routes', mapRoutes); saveStorage('boulder_archived_routes', archivedRoutes); }
  return true;
}

// Eingabe in einem der beiden Felder -> das andere automatisch ergänzen (nur wenn Auto-Umrechnung aktiv ist)
export function onLevelScaleInput(input, source) {
  if (!document.getElementById('cs-auto-convert').checked) return;
  const row = input.closest('.cs-level-row');
  const fbEl = row.querySelector('.cs-lvl-fb');
  const vEl = row.querySelector('.cs-lvl-v');
  if (source === 'fb') {
    if (!fbEl.value.trim()) { vEl.value = ''; return; }
    const v = convertFbToV(fbEl.value);
    if (v) vEl.value = v;
  } else {
    if (!vEl.value.trim()) { fbEl.value = ''; return; }
    const fb = convertVToFb(vEl.value);
    if (fb) fbEl.value = fb;
  }
}

// Auto-Umrechnung eingeschaltet: nur fehlende Gegenstücke ergänzen, nichts überschreiben
export function onAutoConvertToggle() {
  if (!document.getElementById('cs-auto-convert').checked) return;
  document.querySelectorAll('.cs-level-row').forEach(row => {
    const fbEl = row.querySelector('.cs-lvl-fb');
    const vEl = row.querySelector('.cs-lvl-v');
    if (fbEl.value.trim() && !vEl.value.trim()) { const v = convertFbToV(fbEl.value); if (v) vEl.value = v; }
    else if (vEl.value.trim() && !fbEl.value.trim()) { const fb = convertVToFb(vEl.value); if (fb) fbEl.value = fb; }
  });
  csSpaltenKnoepfe();
}

export function toggleFBMappingsInForm() {
  const hasFB = document.getElementById('cs-has-fb').checked;
  document.querySelectorAll('.cs-lvl-fb, .cs-lvl-v').forEach(inp => inp.disabled = !hasFB);
  const auto = document.getElementById('cs-auto-convert');
  if (auto) auto.disabled = !hasFB;
  csSpaltenKnoepfe();
}

// Spalte leeren (Nutzer*in 25.12.2026): ✕ im Spaltenkopf, danach ↺ zum Zurückholen, solange nichts Neues in der Spalte steht.
// Bei aktiver Umrechnung gehören FB und V zusammen und werden gemeinsam geleert (wie beim Leeren eines einzelnen Felds).
export let csSpaltenVorher = {};   // Spalte → [[Feld, Wert], …]
export const csSpaltenFelder = k => [...document.querySelectorAll('#cs-levels-container .cs-lvl-' + k)];
export const csSpaltenPaar = k => k !== 'name' && document.getElementById('cs-auto-convert').checked ? ['fb', 'v'] : [k];
export const csSpalteZurueck = k => !!csSpaltenVorher[k] && csSpaltenFelder(k).every(f => !f.value.trim()) && csSpaltenVorher[k].some(([f]) => f.isConnected);
export function csSpaltenKnoepfe() {
  const hasFB = document.getElementById('cs-has-fb').checked;
  for (const k of ['name', 'fb', 'v']) {
    const btn = document.getElementById('cs-leer-' + k), zurueck = csSpalteZurueck(k);
    if (!zurueck && csSpaltenFelder(k).some(f => f.value.trim())) delete csSpaltenVorher[k];
    btn.disabled = (k !== 'name' && !hasFB) || (!zurueck && !csSpaltenFelder(k).some(f => f.value.trim()));
    const text = zurueck ? 'Werte zurückholen' : { name: 'Alle Level leeren', fb: 'Alle FB-Werte leeren', v: 'Alle V-Werte leeren' }[k];
    if (btn.title !== text) { btn.title = text; btn.setAttribute('aria-label', text); btn.textContent = zurueck ? '↺' : '✕'; }
  }
}
export function csSpalteLeeren(k) {
  const spalten = csSpaltenPaar(k);
  if (csSpalteZurueck(k)) {
    spalten.filter(csSpalteZurueck).forEach(s => { csSpaltenVorher[s].forEach(([f, w]) => { f.value = w; }); });
  } else {
    spalten.forEach(s => { csSpaltenVorher[s] = csSpaltenFelder(s).map(f => [f, f.value]); csSpaltenFelder(s).forEach(f => { f.value = ''; }); });
    if (matchMedia('(pointer: fine)').matches) csSpaltenFelder(k)[0]?.focus();   // am Handy nicht: die Tastatur würde aufspringen
  }
  csSpaltenKnoepfe();
}

// --- Kletter-Skalen im Hallenprofil-Formular ---
// Wie beim Bouldern (29.12.2026): Hauptskala UIAA oder Französisch mit vorgeladenen Graden, die andere lässt sich dazuschalten;
// „Eigene“ für Hallen mit eigenen Leveln. Gespeichert in climb_scale: { primary, uiaa, french, auto, hall, rows } – rows leer = Standardtabelle.
export let csKSkala = 'uiaa';   // 'uiaa' | 'fr' | 'eigen'
export let csKStand = {};       // Skala → Zeilen und Schalter vor dem Umschalten
export let csKLeer = false;     // Halle ohne gespeicherte Kletterskala
export function addClimbRowToForm(uiaa = '', fr = '', hall = '') {
  const box = document.getElementById('cs-climb-container');
  const row = document.createElement('div');
  row.className = 'flex items-center gap-2 cs-climb-row';
  row.innerHTML = `
        <input type="text" value="${escapeHtmlText(hall)}" placeholder="z. B. Level 7" class="cs-climb-hall w-[32%] min-w-0 hp-feld">
        <input type="text" value="${escapeHtmlText(uiaa)}" placeholder="UIAA" list="climb-uiaa-list" data-on-input="onClimbRowInput(this,'uiaa')" class="cs-climb-uiaa flex-1 min-w-0 hp-feld">
        <input type="text" value="${escapeHtmlText(fr)}" placeholder="Franz." list="climb-fr-list" data-on-input="onClimbRowInput(this,'fr')" class="cs-climb-fr flex-1 min-w-0 hp-feld">
        <button type="button" data-on-click="uiRemoveParent(this)" class="hp-weg" aria-label="Zeile entfernen">✕</button>`;
  box.appendChild(row);
  return row;
}
export function onClimbRowInput(input, src) {
  if (!document.getElementById('cs-climb-auto').checked) return;
  const row = input.closest('.cs-climb-row');
  const uEl = row.querySelector('.cs-climb-uiaa'), fEl = row.querySelector('.cs-climb-fr');
  if (src === 'uiaa') {
    if (!uEl.value.trim()) { fEl.value = ''; return; }
    const f = climbConvert(uEl.value, 'uiaa2fr'); if (f) fEl.value = f;
  } else {
    if (!fEl.value.trim()) { uEl.value = ''; return; }
    const u = climbConvert(fEl.value, 'fr2uiaa'); if (u) uEl.value = u;
  }
}
export function onClimbAutoToggle() {
  if (!document.getElementById('cs-climb-auto').checked) return;
  document.querySelectorAll('.cs-climb-row').forEach(row => {
    const uEl = row.querySelector('.cs-climb-uiaa'), fEl = row.querySelector('.cs-climb-fr');
    if (uEl.value.trim() && !fEl.value.trim()) { const f = climbConvert(uEl.value, 'uiaa2fr'); if (f) fEl.value = f; }
    else if (fEl.value.trim() && !uEl.value.trim()) { const u = climbConvert(fEl.value, 'fr2uiaa'); if (u) uEl.value = u; }
  });
}
export const csKZeilen = () => [...document.querySelectorAll('.cs-climb-row')].map(z => Object.fromEntries([['hall', 'hall'], ['uiaa', 'uiaa'], ['french', 'fr']].map(([k, c]) => [k, z.querySelector('.cs-climb-' + c).value.trim()])));
export function csKSetzen(zeilen) {
  document.getElementById('cs-climb-container').innerHTML = '';
  zeilen.forEach(r => addClimbRowToForm(r.uiaa || '', r.french || '', r.hall || ''));
}
export const csKSchalter = (u, f) => { document.getElementById('cs-climb-uiaa').checked = u; document.getElementById('cs-climb-fr').checked = f; };
export const csKFeld = () => csKSkala === 'fr' ? 'french' : 'uiaa';
export const csKGrade = () => climbStandard(csKSkala).map(r => r[csKFeld()]);
export function csKAnzeigen() {
  const art = csKSkala, box = document.getElementById('cs-climb-details'), u = document.getElementById('cs-climb-uiaa').checked, f = document.getElementById('cs-climb-fr').checked;
  Object.assign(box.dataset, { skala: art, uiaa: u ? 'an' : 'aus', fr: f ? 'an' : 'aus' });
  document.querySelectorAll('#cs-kskala > button').forEach(b => { const an = b.dataset.skala === art; b.classList.toggle('seg-an', an); b.setAttribute('aria-pressed', String(an)); });
  document.getElementById('cs-climb-uiaa-text').textContent = art === 'eigen' ? 'UIAA' : 'UIAA dazu';
  document.getElementById('cs-climb-fr-text').textContent = art === 'eigen' ? 'Französisch' : 'Französisch dazu';
  document.getElementById('cs-climb-neu').textContent = art === 'eigen' ? '+ Level' : '+ Grad';
  const zeig = (id, an) => document.getElementById(id).classList.toggle('hidden', !an);
  zeig('cs-climb-auto-chip', u && f);
  zeig('cs-climb-hall-info', art === 'eigen');
  zeig('cs-kbereich', art !== 'eigen');
  if (art === 'eigen') return;
  const liste = csKGrade(), lagen = csKZeilen().map(r => liste.indexOf(r[csKFeld()])).filter(i => i >= 0);
  for (const [id, i] of [['cs-kvon', lagen.length ? Math.min(...lagen) : 0], ['cs-kbis', lagen.length ? Math.max(...lagen) : liste.length - 1]]) {
    const sel = document.getElementById(id);
    sel.innerHTML = liste.map((g, k) => `<option value="${escapeHtmlText(k)}">${escapeHtmlText(g)}</option>`).join('');
    sel.value = String(i);
  }
}
export function csKSkalaWahl(art) {
  if (art === csKSkala) return;
  csKStand[csKSkala] = { zeilen: csKZeilen(), u: document.getElementById('cs-climb-uiaa').checked, f: document.getElementById('cs-climb-fr').checked };
  const vorher = csKStand[csKSkala], beide = csKSkala !== 'eigen' && vorher.u && vorher.f, stand = csKStand[art];
  csKSkala = art;
  if (stand) { csKSetzen(stand.zeilen); csKSchalter(stand.u, stand.f); }
  else {
    csKSetzen(art === 'eigen' ? Array.from({ length: 8 }, (_, i) => ({ hall: `Level ${i + 1}` })) : climbStandard(art));
    csKSchalter(art !== 'fr' || beide, art !== 'uiaa' || beide);
  }
  csKAnzeigen();
}
// „Von … bis“: wie beim Bouldern; eigene Einträge bleiben stehen
export function csKBereichWahl() {
  const a = Number(document.getElementById('cs-kvon').value), b = Number(document.getElementById('cs-kbis').value), von = Math.min(a, b), bis = Math.max(a, b);
  const feld = csKFeld(), liste = csKGrade(), da = csKZeilen(), platz = r => { const i = liste.indexOf(r[feld].split(/\s+bis\s+/)[0].trim()); return i < 0 ? liste.length : i; };
  const eigene = da.filter(r => r[feld] && !liste.includes(r[feld]));
  const neu = climbStandard(csKSkala).slice(von, bis + 1).map(s => da.find(r => r[feld] === s[feld]) || s);
  csKSetzen([...neu, ...eigene].sort((x, y) => platz(x) - platz(y)));
  csKAnzeigen();
}
export function fillClimbForm(climb) {
  const nutzt = climbUses({ climb });
  csKLeer = !climb; csKStand = {};
  csKSkala = nutzt.hall ? 'eigen' : nutzt.primary;
  csKSchalter(nutzt.uiaa, nutzt.french);
  document.getElementById('cs-climb-auto').checked = !climb || climb.auto !== false;
  csKSetzen(climb?.rows?.length ? climb.rows : climbStandard(csKSkala));
  csKAnzeigen();
  document.getElementById('cs-boulder-details').open = true;
  document.getElementById('cs-climb-details').open = !!climb && (!!climb.rows?.length || climb.primary === 'fr');
}
export function readClimbForm() {
  const eigen = csKSkala === 'eigen', wahl = id => document.getElementById(id).checked;
  let rows = csKZeilen().filter(r => eigen ? r.hall : r.uiaa || r.french).map(r => eigen ? r : { uiaa: r.uiaa, french: r.french });
  const standard = climbStandard(csKSkala);
  if (!eigen && rows.length === standard.length && rows.every((r, i) => r.uiaa === standard[i].uiaa && r.french === standard[i].french)) rows = [];   // unverändert
  const cfg = { primary: csKSkala === 'fr' ? 'fr' : 'uiaa', uiaa: wahl('cs-climb-uiaa'), french: wahl('cs-climb-fr'), auto: wahl('cs-climb-auto'), hall: eigen && rows.length > 0, rows };
  // Bestehende Halle ohne Kletterskala, nichts geändert: so lassen
  return csKLeer && csGym() && !rows.length && cfg.primary === 'uiaa' && !cfg.french ? null : cfg;
}

// Umbenennen einer Halle: alles mitnehmen, was die Halle über ihren Namen kennt. Sessions, Projekte und Logbuch
// speichern den Hallennamen als Text (in der Datenbank nur die eigenen Einträge), Routen nur im Gastmodus.
export async function migrateGymName(oldName, newName) {
  if (!oldName || !newName || oldName === newName) return;
  const ren = list => list.forEach(x => { if (x.gym === oldName) x.gym = newName; });
  ren(sessions); ren(projects); ren(entries); ren(goals);
  mapRoutes.concat(archivedRoutes).forEach(r => { if (r.gymName === oldName) r.gymName = newName; });
  const pauses = privacySettings.statsPauses || {};
  const hadPauses = !!pauses[oldName];
  if (hadPauses) {
    const next = { ...pauses, [newName]: pauses[oldName] };
    delete next[oldName];
    assignPrivacySettings({ ...privacySettings, statsPauses: next });
  }
  if (mapActiveLevels[oldName]) { mapActiveLevels[newName] = mapActiveLevels[oldName]; delete mapActiveLevels[oldName]; saveStorage('boulder_map_levels', mapActiveLevels); }
  if (savedMapGym === oldName) rememberMapGym(newName);
  if (currentAuthUser) {
    const uid = currentAuthUser.id;
    const results = await Promise.all(['sessions', 'projects', 'log_entries', ...(goalsDbMissing ? [] : ['goals'])].map(t =>
      supabaseClient.from(t).update({ gym: newName }).eq('user_id', uid).eq('gym', oldName)));
    results.forEach(r => { if (r.error) console.warn('Hallenname nicht übernommen:', r.error.message); });
    if (hadPauses) await persistPrivacySettings();
  } else {
    saveStorage('boulder_sessions', sessions);
    saveStorage('boulder_projects', projects);
    saveStorage('boulder_entries', entries);
    saveGoalsLocal();
    saveStorage('boulder_map_routes', mapRoutes);
    saveStorage('boulder_archived_routes', archivedRoutes);
    if (hadPauses) saveStorage('boulder_privacy', privacySettings);
  }
}

// Umbenannte Level (Nutzer*in 25.12.2026): Routen, eigene Ziele, Gradsperre und Zielvorgaben speichern den Level-Namen und ziehen mit um.
// Reihenfolge der Schritte so, dass sich Namen nicht vermischen (1→2, 2→3 von hinten; Tausch über einen Zwischennamen).
export function csLevelSchritte(paare) {
  const offen = paare.map(p => [...p]), schritte = [];
  while (offen.length) {
    let i = offen.findIndex(([, neu], x) => !offen.some(([alt], y) => y !== x && alt === neu));
    if (i < 0) { i = 0; const zw = offen[0][0] + ' (alt)'; schritte.push([offen[0][0], zw]); offen[0][0] = zw; continue; }
    schritte.push(offen.splice(i, 1)[0]);
  }
  return schritte;
}
// true = erledigt; false = nicht möglich (Meldung kam schon), dann wird die Halle nicht gespeichert
export async function csLevelUmbenennen(gym) {
  const paare = [...document.querySelectorAll('.cs-level-row')].map(r => [r.dataset.alt || '', r.querySelector('.cs-lvl-name').value.trim()]).concat(csUmbenannt).filter(([a, n]) => a && n && a !== n);
  if (!gym || !paare.length) return true;
  const neu = new Map(paare), scale = scales[gym], gymId = scale?.db_id;
  // Ziele, Gradsperre und Zielvorgaben brauchen ein Level aus der neuen Liste: „6a–6a+“ → „6a“
  const liste = csZeilenWerte().map(w => w[0].trim()).filter(Boolean), stufe = g => neu.has(g) ? gradStufeIn(liste, neu.get(g)) : g;
  // Challenges merken sich den Grad als Zahl und finden ihn nach einem Wechsel der Skala nicht mehr
  if (currentAuthUser && gymId && paare.some(([a, n]) => gradNummer(a) !== gradNummer(n))) {
    const { count } = await supabaseClient.from('challenges').select('id', { count: 'exact', head: true }).eq('gym_id', gymId).not('grade_filter', 'is', null).gt('end_date', new Date().toISOString());
    if (count && !await uiConfirm('Grade trotzdem umbenennen?\n\nIn dieser Halle laufen Challenges, die nach Grad zählen. Sie finden ihre Routen danach nicht mehr.')) return false;
  }
  const routen = mapRoutes.concat(archivedRoutes).filter(r => r.gymName === gym && !routeIsClimb(r) && neu.has(r.grade));
  if (currentAuthUser && gymId) {
    let n = 0;
    for (const [alt, name] of csLevelSchritte(paare)) {
      const { data, error } = await supabaseClient.from('gym_map_routes').update({ grade: name }).eq('gym_id', gymId).eq('grade', alt).is('climb_data', null).select('id');
      if (error) { alert('Die Routen konnten nicht umgestellt werden: ' + error.message); return false; }
      n += (data || []).length;
    }
    if (routen.length && !n) { alert('Zum Umbenennen von Leveln brauchst du in dieser Community auch das Recht für Routen, weil die Routen den neuen Namen übernehmen.'); return false; }
  }
  routen.forEach(r => { r.grade = neu.get(r.grade); });
  // Zeilen merken den neuen Namen: schlägt das Speichern der Halle danach fehl, stimmt der nächste Versuch
  document.querySelectorAll('.cs-level-row').forEach(r => { if (r.dataset.alt) r.dataset.alt = r.querySelector('.cs-lvl-name').value.trim(); });
  csUmbenannt = [];
  for (const g of goals.filter(g => g.gym === gym && (neu.has(g.grade) || neu.has(g.gradeTo)))) {
    g.grade = stufe(g.grade); g.gradeTo = stufe(g.gradeTo);
    await goalPersist(g, true);
  }
  const lock = gymId != null ? mapPrefs.levelLocks?.[String(gymId)] : null;
  if (lock && (neu.has(lock.min) || neu.has(lock.max))) {
    await saveMapPrefs({ ...mapPrefs, levelLocks: { ...mapPrefs.levelLocks, [String(gymId)]: { min: stufe(lock.min), max: stufe(lock.max) } } });
  }
  const ziel = scale?.isPartner && scale.isOwner && scale.statTargets?.gradeDist;
  if (ziel) {
    const statTargets = { ...scale.statTargets, gradeDist: Object.entries(ziel).reduce((o, [k, v]) => ({ ...o, [stufe(k)]: (o[stufe(k)] || 0) + Number(v) }), {}) };
    const { error } = await supabaseClient.from('partner_gyms').update({ stat_targets: statTargets }).eq('gym_id', gymId);
    if (error) console.warn('Zielvorgaben nicht umgestellt:', error.message);
  }
  if (!currentAuthUser) { saveGoalsLocal(); saveStorage('boulder_map_routes', mapRoutes); saveStorage('boulder_archived_routes', archivedRoutes); }
  return true;
}

export async function saveCustomScale(e) {
  e.preventDefault();
  const levelNamen = csZeilenWerte().map(w => w[0].trim()).filter(Boolean), doppelt = levelNamen.find((n, i) => levelNamen.indexOf(n) !== i);
  if (doppelt) { alert(`„${doppelt}“ gibt es doppelt. Jeder Grad darf nur einmal vorkommen.`); return; }
  if (!levelNamen.length && csSkala === 'farbe') { alert('Wähle mindestens eine Farbe aus.'); return; }
  if (!await csFarbenZuweisen()) return;
  if (!await csLevelUmbenennen(document.getElementById('cs-edit-old-name').value)) return;
  const oldName = document.getElementById('cs-edit-old-name').value;
  const newName = document.getElementById('cs-gym-name').value.trim();
  const zonesRaw = document.getElementById('cs-gym-zones').value;
  const zones = zonesRaw.split(',').map(z => z.trim()).filter(Boolean);
  const cycleWeeks = parseInt(document.getElementById('cs-cycle').value) || 4;
  const hasFB = document.getElementById('cs-has-fb').checked;

  let mapping = {};
  const mappingV = {};
  document.querySelectorAll('.cs-level-row').forEach(row => {
    const name = row.querySelector('.cs-lvl-name').value.trim(), art = gradArt(gradNummer(name));
    const fb = csSkala === 'fb' && art === 'fb' ? gradOhneZusatz(name) : row.querySelector('.cs-lvl-fb').value.trim();
    const v = csSkala === 'v' && art === 'v' ? gradOhneZusatz(name) : row.querySelector('.cs-lvl-v').value.trim();
    if (name) { mapping[name] = fb; if (v) mappingV[name] = v; }
  });
  mapping = gradSortiert(mapping);
  const autoConvert = document.getElementById('cs-auto-convert').checked;
  const makeHome = document.getElementById('cs-home-gym').checked;

  const wasSelected = document.getElementById('map-gym-select')?.value;
  const climb = readClimbForm();
  const levels = readGymLevelsForm();
  const planUrl = currentUploadedPlan;
  const umbenannt = !!oldName && oldName !== newName;

  // Alles, was am Hallennamen hängt, umstellen (erst, wenn die Halle gespeichert ist)
  const nachziehen = () => {
    if (umbenannt && mapLayouts[oldName]) {   // gebaute Hallenkarte mitnehmen
      mapLayouts[newName] = mapLayouts[oldName];
      delete mapLayouts[oldName];
      saveMapLayouts();
    }
    if (umbenannt && wasSelected === oldName) assignPendingMapGym(newName);
    if (umbenannt && gymExtras[oldName]) { gymExtras[newName] = gymExtras[oldName]; delete gymExtras[oldName]; }
    gymExtras[newName] = { ...(gymExtras[newName] || {}), mappingV, autoConvert, climb };   // eigene Grifffarben bleiben erhalten
    delete gymExtras[newName].levels;
    saveGymExtras();
  };
  const stammhalle = () => {
    const war = homeGym === newName || (!!oldName && homeGym === oldName);
    if (makeHome) { if (homeGym !== newName) setHomeGym(newName); }
    else if (war) setHomeGym('');
  };

  if (!currentAuthUser) {
    nachziehen();
    stammhalle();
    if (umbenannt) { delete scales[oldName]; await migrateGymName(oldName, newName); }
    scales[newName] = { hasFB, cycleWeeks, zones, planUrl, mapping, mappingV, autoConvert, climb, levels, holdColors: gymExtras[newName]?.holdColors || [] };
    saveStorage('boulder_scales', scales);
    renderAllViews();
    closeModal('custom-scale-modal');
    if (csTut && !oldName) csTutFinished(newName);   // Tutorial: weiter in den Baumodus
    return;
  }

  const userId = currentAuthUser.id, vorher = oldName ? scales[oldName] : null, existingId = vorher?.db_id || null;
  const gymObj = { user_id: userId, name: newName, has_fb: hasFB, cycle_weeks: cycleWeeks, zones, plan_url: planUrl, mapping,
    mapping_v: mappingV, auto_convert: autoConvert, climb_scale: climb, levels };
  // Plan unverändert: das (große) Bild nicht noch einmal hochladen
  if (existingId && (vorher.planUrl || null) === (planUrl || null)) delete gymObj.plan_url;

  const speichern = async () => {
    await ensureProfileExists(currentAuthUser);
    // Bestehende Halle per ID aktualisieren (auch bei Umbenennung). Löschen + Neuanlegen würde
    // per Kaskade Routen, Partnerfreigabe, Codes und Setter-Team der Halle mitlöschen.
    const writeGym = obj => existingId
      ? supabaseClient.from('gyms').update(obj).eq('id', existingId)
      : supabaseClient.from('gyms').upsert(obj, { onConflict: 'user_id, name' }).select('id').single();
    let { data, error } = await writeGym(gymObj), levelsLokal = false;
    // Optionale Spalten (mapping_v, auto_convert, climb_scale) fehlen evtl. in der Datenbank: dann bleiben diese Daten lokal gespeichert
    for (let attempt = 0; error && attempt < 3; attempt++) {
      const missing = ['climb_scale', 'mapping_v', 'auto_convert', 'levels'].filter(c => (error.message || '').includes(c) && c in gymObj);
      if (!missing.length) break;
      console.warn('Spalte(n) fehlen, speichere lokal:', missing.join(', '));
      if (missing.includes('levels') && levels) levelsLokal = true;   // supabase_map_levels.sql fehlt
      missing.forEach(c => delete gymObj[c]);
      ({ data, error } = await writeGym(gymObj));
    }
    if (error) throw error;

    // Gespeichert: Halle sofort hier eintragen, statt erst alle Daten neu zu laden
    nachziehen();
    if (levelsLokal) { gymExtras[newName].levels = levels; saveGymExtras(); }
    const belegt = scales[newName] && scales[newName].isOwner === false && newName !== oldName;   // fremde Halle heißt genauso: Neuladen vergibt die Namen
    if (belegt) await refreshInBackground();
    else {
      const basis = (oldName ? scales[oldName] : scales[newName]) || { isPartner: false, isOwner: true, isCommunity: false, communityId: null, communityName: null,
        communityRole: null, communityJoinedAt: null, partnerSlug: null, memberRole: null, sectorStatus: {}, statTargets: {}, holdColors: [] };
      if (umbenannt) delete scales[oldName];
      scales[newName] = { ...basis, db_id: existingId || data?.id, hasFB, cycleWeeks, zones, planUrl, mapping, mappingV, autoConvert, climb, levels: levels || null };
    }
    const umzug = umbenannt ? migrateGymName(oldName, newName) : null;
    stammhalle();
    if (!belegt) renderAllViews();
    await umzug;
  };

  const createAsPartner = pendingPartnerCreate && !oldName;
  const communityGym = !oldName ? pendingCommunityGym : null;   // neue Halle für eine Community
  if (!createAsPartner && !communityGym && !(csTut && !oldName)) {
    imHintergrund('halle', async () => { await speichern(); refreshInBackground(); }, { modal: 'custom-scale-modal',
      fertig: oldName ? `„${newName}“ ist gespeichert.` : `„${newName}“ ist angelegt.`, fehler: 'Die Halle konnte nicht gespeichert werden.' });
    return;
  }

  // Hier geht es direkt mit der neuen Halle weiter (Partnerhalle, Community, Tutorial): Fenster bleibt, bis sie angelegt ist
  const knopf = document.querySelector('#custom-scale-form button[type="submit"]'), text = knopf.textContent;
  if (knopf.disabled) return;
  knopf.disabled = true; knopf.textContent = window.t('Wird angelegt …');
  try { await speichern(); }
  catch (err) { alert('Fehler beim Speichern der Halle: ' + (err?.message || err)); return; }
  finally { knopf.disabled = false; knopf.textContent = text; }
  assignPendingCommunityGym(null);
  closeModal('custom-scale-modal');
  if (createAsPartner) { await finishPartnerGymCreation(newName); return; }
  if (communityGym) { await finishCommunityGym(newName, communityGym); return; }
  csTutFinished(newName);   // Tutorial: weiter in den Baumodus
  refreshInBackground();
}

export async function deleteCustomScale(gymName) {
  const sc = scales[gymName];
  if (sc?.isCommunity && (!sc.isOwner || sc.communityRole !== 'admin')) {
    alert('Community-Hallen kann nur die Person löschen, die sie angelegt hat – und nur mit Hallenrecht.');
    return;
  }
  const question = sc?.isCommunity
    ? `„${gymName}“ gehört zur Community „${sc.communityName || ''}“. Deine Halle wird gelöscht; alle anderen Mitglieder bekommen vorher eine eigene Kopie mit ihrem Fortschritt.\n\nWirklich löschen?`
    : `Möchtest du die Halle "${gymName}" wirklich löschen?`;
  if (!await uiConfirm(question)) return;
  if (mapLayouts[gymName]) { delete mapLayouts[gymName]; saveMapLayouts(); }   // erst nach der Bestätigung
  if (homeGym === gymName) setHomeGym('');
  if (gymExtras[gymName]) { delete gymExtras[gymName]; saveGymExtras(); }

  if (currentAuthUser && scales[gymName]?.db_id) {
    const gymId = scales[gymName].db_id;
    imHintergrund('halle', async () => {   // Kachel bleibt, bis die Datenbank bestätigt hat (Community-Mitglieder bekommen dort erst ihre Kopie)
      const { error } = await supabaseClient.from('gyms').delete().eq('id', gymId);
      if (error) throw error;
      const key = Object.keys(scales).find(k => String(scales[k].db_id) === String(gymId));
      if (key) {
        delete scales[key];
        assignMapRoutes(mapRoutes.filter(r => r.gymName !== key));
        assignArchivedRoutes(archivedRoutes.filter(r => r.gymName !== key));
        renderAllViews();
      }
      refreshInBackground();
    }, { fehler: 'Die Halle konnte nicht gelöscht werden.' });
  } else {
    delete scales[gymName];
    saveStorage('boulder_scales', scales);
    renderAllViews();
  }
}

// --- BILD & PLAN HELPERS ---
export function handlePlanUpload(e) {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = '';   // nach „Abbrechen“ lässt sich dasselbe Bild noch einmal wählen
  compressPlanFile(file, (base64) => {
    assignCurrentUploadedPlan(base64);
    updatePlanPreview();
  });
}

export function updatePlanPreview() {
  const container = document.getElementById('cs-plan-preview-container');
  const imgEl = document.getElementById('cs-plan-preview');
  if (currentUploadedPlan) {
    imgEl.src = currentUploadedPlan;
    container.classList.remove('hidden');
  } else {
    container.classList.add('hidden');
  }
  if (csTut) csTutRender();   // Tutorial: „Weiter“ nach dem Hochladen freigeben
}

export function removeGymPlan() {
  assignCurrentUploadedPlan(null);
  updatePlanPreview();
}

// Hallenpläne so scharf wie möglich (zum Nachzeichnen mit der Lupe), aber mit Obergrenze: Sie liegen als Text in der
// Datenbank und werden bei jedem Start geladen. Ohne Konto liegen sie im knappen Browser-Speicher → kleinere Grenze.
export const PLAN_STUFEN = [[2400, 0.8], [2400, 0.65], [1800, 0.75], [1200, 0.8]];
export function planKomprimieren(img, schnitt) {
  const grenze = currentAuthUser ? 550000 : 300000;
  let out = '';
  for (const [max, qualitaet] of PLAN_STUFEN) {
    out = pzZeichnen(img, schnitt, max).toDataURL('image/jpeg', qualitaet);
    if (out.length <= grenze) break;
  }
  return out;
}
// Nach dem Auswählen erst zuschneiden und drehen (js/planschnitt.js), dann verkleinern
export function compressPlanFile(file, callback) {
  const url = URL.createObjectURL(file), img = new Image();
  img.onload = async () => {
    const schnitt = await pzFragen(img);
    if (schnitt) callback(planKomprimieren(img, schnitt));
    URL.revokeObjectURL(url);
  };
  img.onerror = () => { URL.revokeObjectURL(url); alert('Dieses Bild konnte nicht gelesen werden. Nimm am besten ein JPG oder PNG.'); };
  img.src = url;
}

// type 'image/png' behält Transparenz (z. B. für Hallenlogos)
export function compressImageFile(file, maxDim, quality, callback, type = 'image/jpeg') {
  const reader = new FileReader();
  reader.onload = function(evt) {
    const img = new Image();
    img.onload = function() {
      const canvas = document.createElement('canvas');
      let width = img.width, height = img.height;
      if (width > height) { if (width > maxDim) { height *= maxDim / width; width = maxDim; } }
      else { if (height > maxDim) { width *= maxDim / height; height = maxDim; } }
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      callback(canvas.toDataURL(type, quality));
    };
    img.src = evt.target.result;
  };
  reader.readAsDataURL(file);
}

export function openImageViewerModal(projId) {
  const proj = projects.find(p => p.id === projId || p.id === String(projId));
  if (!proj || !proj.imageUrl) return;
  openImageViewerModalDirect(proj.imageUrl);
}

export function openImageViewerModalDirect(url) {
  if (!url) return;
  document.getElementById('iv-img').src = url;
  openModal('image-viewer-modal');
}

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
// ⓘ-Knopf: klappt den Text auf, dessen id in aria-controls steht
export function uiInfoToggle(btn) {
  const p = document.getElementById(btn.getAttribute('aria-controls'));
  btn.setAttribute('aria-expanded', String(p.classList.toggle('hidden') === false));
}
export function uiInfoBtnHtml(id) {
  return `<button type="button" data-on-click="uiInfoToggle(this)" aria-controls="${id}" aria-expanded="false" aria-label="Info anzeigen" class="hp-info klein">ℹ</button>`;
}
export function setGymGroupOpen(fold, open) { gymGroupOpen[fold] = open; }
export function csSetExtraLevelName(i, name) { csExtraLevels[i].name = name; }
export function csClearExtraLevelPlan(i) { csExtraLevels[i].plan = null; renderGymLevelRows(); }
