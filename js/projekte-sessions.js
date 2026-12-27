/* Boulderlytics – Projekte, Ascend, Sessions & Timer, Routen-Aktivitäten.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './hallenstatistik.js'; // Ladereihenfolge: dieses Modul läuft direkt nach hallenstatistik.js
import { supabaseClient } from './supabase-start.js';
import { MAP_WIN_MAX, activeMapLevel, archivedRoutes, assignCurrentImageTimestamp, assignCurrentProjectPinX,
  assignCurrentProjectPinY, assignCurrentUploadedImage, assignMapEditMode, assignMapFocusedSectorId,
  assignMapGestureMoved, assignMapHighlightRouteId, assignMapLastDetailed, assignMapSessionDetailId,
  assignMapSessionView, assignProjectEnds, assignProjectEndsDbMissing, assignProjects, assignRouteActivities,
  assignRouteActsDbMissing, assignSessions, builderActive, climbGradeIcon, climbGradeWithScale, currentAuthUser,
  currentImageTimestamp, currentProjectPinX, currentProjectPinY, currentUploadedImage, ensureProfileExists,
  holdColorBg, holdColorIsLight, holdColorLabel, homeGym, isoLocalDate, levelLabel, loadStorage, mapActiveLevels,
  mapGestureMoved, mapHeatView, mapRoutes, mapSelectedRoutes, mapSessionDetailId, mapSessionView, mapStageSize,
  mapView, privacySettings, projectEnds, projectEndsDbMissing, projects, routeActivities, routeActsDbMissing,
  routeExtras, routeIsClimb, routeLevel, saveRouteExtras, saveStorage, scales, sessions, todayLocalIso,
  uiLocale } from './kern.js';
import { fetchAllUserDataFromSupabase, imHintergrund, refreshInBackground, renderAllViews } from './sync.js';
import { closeMapPopovers, currentTab, toggleMapFilterDrawer, updateMapLevelCounts } from './navigation.js';
import { PIN_STATUS_MARKS, animateWin, applyPinSizeVar, getMapGymName, getVisibleArea, getWinBase, mapEl, mapOrt,
  mapPinsDetailed, pinOrt, pinStatusMarkHtml, renderMapView, resetMapZoom } from './karte-ansicht.js';
import { renderMapPins, updateMapPinTapMode } from './karte-bau.js';
import { INCLINE_LABELS, TAG_HOLD_LABELS, escapeHtmlText, jsAttrArg, styleLabel, updateMapRouteList,
  updateMapSelectionUI } from './routen.js';
import { closeModal, getActiveUserName, openModal, showAppToast } from './anmeldung.js';
import { postFeedEvent } from './community.js';
import { onbGoToGym, renderHomeOnboarding, updateMapOnboarding } from './startseite.js';
import { routeHiddenBySectorStatus } from './hallenplan.js';
import { DAY_MS, routeGradeValue } from './hallenstatistik.js';
import { quickRateOffer, quickToggleHtml } from './schnell.js';
import { renderEntries, updateImagePreview, updateProjectPinStatusUI } from './logbuch-hallen.js';
import { endGymPauseOnActivity, routeCountsInStats, routeLabel } from './statistik-basis.js';
import { ownProjectName, routeHangStartTs } from './statistik.js';
import { celebrateActivity, closeLogbook, goalsCheckReached } from './ziele.js';
import { SOC, socEndView, socUpdateHere } from './social.js';
import { endMapHeatView } from './heatmap.js';
// ---------- Ende Importe ----------

// --- PROJEKTE ---
export function openProjectModal(editId = null) {
  const gymSelect = document.getElementById('p-gym');
  gymSelect.innerHTML = Object.keys(scales).map(g => `<option value="${escapeHtmlText(g)}">${escapeHtmlText(g)}</option>`).join('');

  const endDateSection = document.getElementById('p-end-date-section');
  const startToggle = document.getElementById('p-new-start-toggle');
  const startContainer = document.getElementById('p-start-date-container');

  if (editId) {
    const proj = projects.find(p => p.id === editId || p.id === String(editId) || p.id === Number(editId));
    if (!proj) return;

    document.getElementById('project-modal-title').innerText = proj.status === 'completed' ? 'Abgeschlossenes Projekt bearbeiten' : 'Projekt bearbeiten';
    document.getElementById('p-edit-id').value = proj.id;
    document.getElementById('p-gym').value = proj.gym;
    onGymSelectChange();

    document.getElementById('p-zone').value = proj.zone || '';
    document.getElementById('p-level').value = proj.level;
    document.getElementById('p-name').value = proj.name;
    document.getElementById('p-incline').value = proj.incline || 'Slab';
    document.getElementById('p-holdtype').value = proj.holdType || 'Crimps';
    document.getElementById('p-style').value = proj.style || 'Balance';
    document.getElementById('p-setdate').value = proj.setDate;
    document.getElementById('p-attempts').value = proj.attempts;
    document.getElementById('p-entry-note').value = proj.note || '';

    assignCurrentUploadedImage(proj.imageUrl || null);
    assignCurrentImageTimestamp(proj.imageTimestamp || null);
    assignCurrentProjectPinX(proj.pinX);
    assignCurrentProjectPinY(proj.pinY);

    updateImagePreview();
    updateProjectPinStatusUI();

    startToggle.classList.add('hidden');
    startContainer.classList.remove('hidden');
    document.getElementById('p-custom-start-date').value = proj.createdDate;

    if (proj.status === 'completed') {
      endDateSection.classList.remove('hidden');
      document.getElementById('p-custom-end-date').value = proj.completedDate || todayLocalIso();
    } else {
      endDateSection.classList.add('hidden');
    }
  } else {
    document.getElementById('project-modal-title').innerText = 'Neues Projekt anlegen';
    document.getElementById('p-edit-id').value = '';
    document.getElementById('project-form').reset();

    assignCurrentUploadedImage(null);
    assignCurrentImageTimestamp(null);
    assignCurrentProjectPinX(null);
    assignCurrentProjectPinY(null);

    updateImagePreview();
    updateProjectPinStatusUI();

    startToggle.classList.remove('hidden');
    startContainer.classList.add('hidden');
    endDateSection.classList.add('hidden');

    document.getElementById('p-setdate').valueAsDate = new Date();
    document.getElementById('p-custom-start-date').valueAsDate = new Date();
    onGymSelectChange();
  }

  openModal('project-modal');
}

export function onGymSelectChange() {
  const gym = document.getElementById('p-gym').value;
  const levelSelect = document.getElementById('p-level');
  const zoneSelect = document.getElementById('p-zone');
  const scale = scales[gym];

  if (!scale) return;

  levelSelect.innerHTML = Object.entries(scale.mapping || {}).map(([lvl, fb]) => {
    const label = levelLabel(scale, lvl, fb);
    return `<option value="${escapeHtmlText(lvl)}">${escapeHtmlText(label)}</option>`;
  }).join('');

  const zones = scale.zones || ["Standard-Wandbereich"];
  zoneSelect.innerHTML = zones.map(z => `<option value="${escapeHtmlText(z)}">${escapeHtmlText(z)}</option>`).join('');
}

export function toggleStartDateField() {
  const isCustom = document.querySelector('input[name="p-today-radio"]:checked').value === 'no';
  document.getElementById('p-start-date-container').classList.toggle('hidden', !isCustom);
}

export async function saveProject(e) {
  e.preventDefault();
  const editId = document.getElementById('p-edit-id').value;
  const noteVal = document.getElementById('p-entry-note').value.trim();
  const isToday = document.querySelector('input[name="p-today-radio"]:checked').value === 'yes';
  const createdDateVal = isToday ? todayLocalIso() : document.getElementById('p-custom-start-date').value;

  const existingProj = editId ? projects.find(p => p.id === editId || p.id === Number(editId) || p.id === String(editId)) : null;

  const projectData = {
    gym: document.getElementById('p-gym').value,
    zone: document.getElementById('p-zone').value,
    name: document.getElementById('p-name').value,
    level: document.getElementById('p-level').value,
    incline: document.getElementById('p-incline').value,
    hold_type: document.getElementById('p-holdtype').value,
    style: document.getElementById('p-style').value,
    set_date: document.getElementById('p-setdate').value,
    created_date: createdDateVal,
    attempts: parseInt(document.getElementById('p-attempts').value) || 1,
    note: noteVal,
    image_url: currentUploadedImage,
    image_timestamp: currentImageTimestamp,
    pin_x: currentProjectPinX,
    pin_y: currentProjectPinY,
    status: existingProj ? existingProj.status : 'active',
    completed_date: existingProj && existingProj.status === 'completed' 
      ? (document.getElementById('p-custom-end-date').value || existingProj.completedDate) 
      : null
  };

  if (currentAuthUser) {
    await ensureProfileExists(currentAuthUser);
    projectData.user_id = currentAuthUser.id;
    if (editId) projectData.id = editId;

    const { error } = await supabaseClient.from('projects').upsert(projectData).select().single();
    if (error) {
      alert("Fehler beim Speichern in Supabase: " + error.message);
      return;
    }

    if (!editId && !privacySettings.allOff && privacySettings.shareProjects) {
      const author = getActiveUserName();
      const locationDesc = projectData.zone ? `an der ${projectData.zone}` : `in der Halle ${projectData.gym}`;
      const feedText = `${author} hat ein neues Projekt ${locationDesc} angelegt:\n\n📌 **${projectData.name}** (${projectData.level})\n• Stil: ${styleLabel(projectData.style)}\n• Neigung: ${inclineList(projectData.incline).map(v => INCLINE_LABELS[v] || v).join(', ') || 'k.A.'}\n• Grifftyp: ${TAG_HOLD_LABELS[projectData.hold_type] || projectData.hold_type}`;

      await supabaseClient.from('social_feed').insert({
        user_id: currentAuthUser.id,
        username: author,
        type: 'new_project',
        title: 'Neues Projekt',
        text: feedText,
        date: createdDateVal,
        image_url: currentUploadedImage
      });
    }

    await fetchAllUserDataFromSupabase();
  } else {
    if (editId) {
      const idx = projects.findIndex(p => p.id === editId || p.id === Number(editId) || p.id === String(editId));
      if (idx !== -1) {
        projects[idx] = { 
          ...projects[idx], 
          ...projectData, 
          holdType: projectData.hold_type, 
          setDate: projectData.set_date, 
          createdDate: projectData.created_date, 
          completedDate: projectData.completed_date,
          imageUrl: projectData.image_url, 
          imageTimestamp: projectData.image_timestamp, 
          pinX: projectData.pin_x, 
          pinY: projectData.pin_y 
        };
      }
    } else {
      projects.push({ 
        id: Date.now(), 
        ...projectData, 
        holdType: projectData.hold_type, 
        setDate: projectData.set_date, 
        createdDate: projectData.created_date, 
        completedDate: projectData.completed_date,
        imageUrl: projectData.image_url, 
        imageTimestamp: projectData.image_timestamp, 
        pinX: projectData.pin_x, 
        pinY: projectData.pin_y, 
        status: 'active', 
        videos: [] 
      });
    }
    saveStorage('boulder_projects', projects);
    renderAllViews();
  }

  closeModal('project-modal');
}

export async function deleteProject(id) {
  if (!await uiConfirm('Möchtest du dieses Projekt wirklich löschen?')) return;

  if (currentAuthUser) {
    const { error } = await supabaseClient.from('projects').delete().eq('id', id);
    if (error) {
      alert("Fehler beim Löschen des Projekts: " + error.message);
      return;
    }
    await fetchAllUserDataFromSupabase();
  } else {
    assignProjects(projects.filter(p => p.id !== id && p.id !== Number(id)));
    saveStorage('boulder_projects', projects);
    renderAllViews();
  }
}

export async function toggleExcludeStats(id) {
  const proj = projects.find(p => p.id === id || p.id === Number(id));
  if (!proj) return;

  const newStatus = !proj.excludeFromStats;
  if (currentAuthUser) {
    const { error } = await supabaseClient.from('projects').update({ exclude_from_stats: newStatus }).eq('id', id);
    if (error) {
      alert("Fehler beim Aktualisieren des Status: " + error.message);
      return;
    }
    await fetchAllUserDataFromSupabase();
  } else {
    proj.excludeFromStats = newStatus;
    saveStorage('boulder_projects', projects);
    renderAllViews();
  }
}

// --- ASCEND ---
export function openAscendModal(id) {
  const proj = projects.find(p => p.id === id || p.id === String(id));
  if (!proj) return;

  document.getElementById('ascend-project-id').value = proj.id;
  document.getElementById('ascend-project-name-display').innerText = `${proj.gym} (${proj.zone}) - ${proj.name} (${proj.level})`;
  document.getElementById('ascend-learned-check').checked = false;
  document.getElementById('ascend-learned-text').value = '';
  toggleAscendLearnedField();

  openModal('ascend-modal');
}

export function toggleAscendDateField() {
  const isCustom = document.querySelector('input[name="ascend-today-radio"]:checked').value === 'no';
  document.getElementById('ascend-date-container').classList.toggle('hidden', !isCustom);
}

export function toggleAscendLearnedField() {
  const isChecked = document.getElementById('ascend-learned-check').checked;
  document.getElementById('ascend-learned-container').classList.toggle('hidden', !isChecked);
}

export async function confirmAscend(e) {
  e.preventDefault();
  const id = document.getElementById('ascend-project-id').value;
  const proj = projects.find(p => p.id === id || p.id === Number(id));

  if (!proj) return;

  const isToday = document.querySelector('input[name="ascend-today-radio"]:checked').value === 'yes';
  const completedDateVal = isToday ? todayLocalIso() : document.getElementById('ascend-custom-date').value;
  const learnedCheck = document.getElementById('ascend-learned-check').checked;
  const learnedText = document.getElementById('ascend-learned-text').value.trim();

  if (currentAuthUser) {
    await ensureProfileExists(currentAuthUser);
    const { error } = await supabaseClient.from('projects').update({ status: 'completed', completed_date: completedDateVal }).eq('id', id);
    if (error) {
      alert("Fehler beim Aktualisieren des Projekts: " + error.message);
      return;
    }

    if (learnedCheck && learnedText) {
      await supabaseClient.from('log_entries').insert({
        user_id: currentAuthUser.id,
        type: 'project',
        title: `Lerneffekt / Ascend: ${proj.name}`,
        content: learnedText,
        date: completedDateVal,
        gym: proj.gym,
        ref_id: proj.id
      });
    }

    if (!privacySettings.allOff && privacySettings.shareProjects) {
      const author = getActiveUserName();
      const locationDesc = proj.zone ? `an der ${proj.zone}` : `in der Halle ${proj.gym}`;
      const feedText = `${author} hat ein Projekt ${locationDesc} erfolgreich durchstiegen! 🎉\n\n🏆 **${proj.name}** (${proj.level})\n• Stil: ${proj.style ? styleLabel(proj.style) : 'k.A.'}\n• Neigung: ${inclineList(proj.incline).map(v => INCLINE_LABELS[v] || v).join(', ') || 'k.A.'}\n• Benötigte Versuche: ${proj.attempts || 1}`;

      await supabaseClient.from('social_feed').insert({
        user_id: currentAuthUser.id,
        username: author,
        type: 'ascend',
        title: 'Durchstieg',
        text: feedText,
        date: completedDateVal,
        image_url: proj.imageUrl || null
      });
    }

    await fetchAllUserDataFromSupabase();
  } else {
    proj.status = 'completed';
    proj.completedDate = completedDateVal;
    saveStorage('boulder_projects', projects);
    renderAllViews();
  }

  closeModal('ascend-modal');
}

export async function addAttempt(id) {
  const proj = projects.find(p => p.id === id || p.id === Number(id));
  if (!proj) return;

  const newAttempts = (proj.attempts || 1) + 1;
  if (currentAuthUser) {
    const { error } = await supabaseClient.from('projects').update({ attempts: newAttempts }).eq('id', id);
    if (error) {
      alert("Fehler beim Aktualisieren der Attempts: " + error.message);
      return;
    }
    await fetchAllUserDataFromSupabase();
  } else {
    proj.attempts = newAttempts;
    saveStorage('boulder_projects', projects);
    renderAllViews();
  }
}

// --- SESSIONS ---
// Gravity-Regler: links High gravity (Gewicht, zäher Tag) … rechts Low gravity (Feder, leichter Tag). Gespeichert wird weiter ein Wert in N/kg.
export const GV_MIN = 1.62, GV_MAX = 24.79, GV_EARTH = 9.81;
// Symbole (22.12.2026, ersetzen die Männchen): Gewicht = Lucide „weight“ mit „kg“, Feder selbst gezeichnet im Lucide-Strichstil
export const GRAVITY_ICON_FALL = '<circle cx="12" cy="5" r="3"/><path d="M6.5 8a2 2 0 0 0-1.905 1.46L2.1 18.5A2 2 0 0 0 4 21h16a2 2 0 0 0 1.925-2.54L19.4 9.5A2 2 0 0 0 17.48 8Z" fill="currentColor" fill-opacity=".15"/><text x="12" y="17.6" text-anchor="middle" font-size="6.5" font-weight="700" font-family="Arial, sans-serif" fill="currentColor" stroke="none">kg</text>';
export const GRAVITY_ICON_CLIMB = '<path d="M20 3C12 4 6.5 9.5 6 18l1 1c8.5-.5 14-6 13-16Z" fill="currentColor" fill-opacity=".12"/><path d="M3 21 15.5 8.5"/><path d="M10.5 13.5H15"/><path d="M13 11h4"/><path d="M8.5 15.5v-4"/>';
export const gravityIconSvg = (fall, size) => `<svg viewBox="0 0 24 24" ${size ? `width="${size}" height="${size}"` : ''} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${fall ? GRAVITY_ICON_FALL : GRAVITY_ICON_CLIMB}</svg>`;
// Alte Sessions (Skala 1–5 bzw. „Super/Gut/Weniger Gut“) werden auf N/kg abgebildet; neue Werte sind Dezimalzahlen
export function gravityValue(raw) {
  const t = String(raw == null ? '' : raw).trim().replace(',', '.');
  if (/^[1-5]$/.test(t)) return { 1: 19.62, 2: 14.72, 3: 9.81, 4: 5.89, 5: 3.92 }[t];
  if (t in { 'Super': 1, 'Gut': 1, 'Weniger Gut': 1 }) return { 'Super': 3.92, 'Gut': 5.89, 'Weniger Gut': 14.72 }[t];
  const n = parseFloat(t);
  return isFinite(n) ? Math.min(GV_MAX, Math.max(GV_MIN, n)) : GV_EARTH;
}
// Nicht-lineares Mapping: Slider 0–100 % ↔ N/kg (0 % = Jupiter, 50 % = Erde, 100 % = Mond), je Hälfte linear
export const GV_SNAP_LO = 9.3, GV_SNAP_HI = 10.3;
export let gvKey = false;
export const gvPosToValue = p => {
  p = Math.min(100, Math.max(0, p));
  return p <= 50 ? GV_MAX + (GV_EARTH - GV_MAX) * (p / 50) : GV_EARTH + (GV_MIN - GV_EARTH) * ((p - 50) / 50);
};
export const gvValueToPos = v => v >= GV_EARTH ? 50 * (GV_MAX - v) / (GV_MAX - GV_EARTH) : 50 + 50 * (GV_EARTH - v) / (GV_EARTH - GV_MIN);
export function sessionGravityInput() {
  const sl = document.getElementById('s-gv-slider'), hid = document.getElementById('s-rating');
  if (!sl || !hid) return;
  const wasSnapped = hid.value === GV_EARTH.toFixed(2);
  const pos = parseFloat(sl.value);
  let v = gvPosToValue(pos);
  if (v >= GV_SNAP_LO && v <= GV_SNAP_HI) {
    if (gvKey && wasSnapped && pos !== 50) {
      // Tastatur: aus der Rastzone herausspringen, sonst käme man nie von der Erde weg
      sl.value = pos > 50 ? '53.5' : '48';
      v = gvPosToValue(parseFloat(sl.value));
    } else {
      v = GV_EARTH; sl.value = '50';   // Earth-Snap
    }
  }
  hid.value = v.toFixed(2);
  sessionGravityUpdate();
}
export function sessionGravityUpdate() {
  const hid = document.getElementById('s-rating');
  if (!hid) return;
  const v = gravityValue(hid.value), t = gvValueToPos(v) / 100;
  const fall = document.getElementById('s-gv-fall'), climb = document.getElementById('s-gv-climb');
  if (fall && !fall.firstChild) fall.innerHTML = gravityIconSvg(true);
  if (climb && !climb.firstChild) climb.innerHTML = gravityIconSvg(false);
  if (fall) fall.style.opacity = (0.55 + 0.45 * (1 - t)).toFixed(2);
  if (climb) climb.style.opacity = (0.4 + 0.6 * t).toFixed(2);
  // Seite, auf der der Regler steht, hervorheben (Mitte: beide gedämpft)
  document.getElementById('s-gv-high')?.classList.toggle('on', t < 0.35);
  document.getElementById('s-gv-low')?.classList.toggle('on', t > 0.65);
  climb?.classList.toggle('on', t > 0.65);
}
export function sessionGravitySet(raw) {
  const v = gravityValue(raw);
  document.getElementById('s-rating').value = v.toFixed(2);
  const sl = document.getElementById('s-gv-slider');
  if (sl) sl.value = gvValueToPos(v).toFixed(1);
  sessionGravityUpdate();
}
// Sessionkarte: nur das Symbol – Gewicht (High gravity), Feder (Low gravity), normal = nichts.
// Ohne Kasten und in derselben Darstellung (.gv-fig) wie im Session-Dialog.
export function gravityBadgeHtml(raw) {
  const v = gravityValue(raw);
  if (Math.abs(v - GV_EARTH) < 0.005) return '';
  const fall = v > GV_EARTH;
  const label = fall ? 'Gravity: hoch (zäher Tag)' : 'Gravity: niedrig (leichter Tag)';
  return `<span class="gv-fig ${fall ? 'gv-heavy' : 'gv-light on'}" role="img" title="${label}" aria-label="${label}">${gravityIconSvg(fall)}</span>`;
}

// ---- Session-Disziplinen (Bouldern / Klettern, Mehrfachauswahl) ----
// Ältere Sessions ohne Angabe gelten als Bouldern.
export const SESSION_DISC_STORE = 'boulder_session_extras';
export function sessionDisciplines(s) {
  const d = s && Array.isArray(s.disciplines) ? s.disciplines.filter(x => x === 'boulder' || x === 'climb') : [];
  return d.length ? d : ['boulder'];
}
export function sessionDiscBadgesHtml(s) {
  const d = sessionDisciplines(s);
  return d.map(x => x === 'climb'
    ? '<span class="text-[10px] font-bold text-sky-300 bg-sky-500/10 border border-sky-500/30 rounded-full px-2 py-0.5">🧗 Klettern</span>'
    : '<span class="text-[10px] font-bold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-full px-2 py-0.5">🪨 Bouldern</span>').join(' ');
}
export function readSessionDisciplines() {
  const d = [];
  if (document.getElementById('s-disc-boulder').checked) d.push('boulder');
  if (document.getElementById('s-disc-climb').checked) d.push('climb');
  return d;
}
export function setSessionDisciplines(list) {
  const d = (list && list.length) ? list : ['boulder'];
  document.getElementById('s-disc-boulder').checked = d.includes('boulder');
  document.getElementById('s-disc-climb').checked = d.includes('climb');
  sessionDisciplineChange();
}
export function sessionDisciplineChange() {
  const b = document.getElementById('s-disc-boulder'), c = document.getElementById('s-disc-climb');
  [b, c].forEach(el => {
    const chip = el.closest('.s-disc-chip');
    chip.classList.toggle('border-emerald-500', el.checked);
    chip.classList.toggle('bg-emerald-600/20', el.checked);
    chip.classList.toggle('text-emerald-300', el.checked);
    chip.classList.toggle('border-slate-700', !el.checked);
    chip.classList.toggle('text-slate-400', !el.checked);
  });
}
export function loadSessionExtras() { try { return JSON.parse(localStorage.getItem(SESSION_DISC_STORE) || '{}') || {}; } catch (e) { return {}; } }
export function saveSessionDisciplineExtra(id, disc) {
  if (id == null) return;
  try { const x = loadSessionExtras(); x[String(id)] = { disciplines: disc }; localStorage.setItem(SESSION_DISC_STORE, JSON.stringify(x)); } catch (e) { /* ignore */ }
}

// ---- Start-/Endzeit → Dauer ----
export const clockToMin = t => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
export const minToClock = n => { n = ((n % 1440) + 1440) % 1440; return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`; };
export const fmtSessionDur = min => { const h = Math.floor(min / 60), r = min % 60; return h ? `${h} Std. ${String(r).padStart(2, '0')} Min` : `${r} Min`; };
// Start + Dauer (+ Pause, nur beim Beenden per Timer) → Endzeit
// Uhrzeit ist freiwillig (24.12.2026): ohne Start bleiben beide Felder leer, ohne Dauer nur das Ende
export function sessionTimesSet(start, durationMin, pauseMin = 0) {
  const s = clockToMin(start), dur = +durationMin || 0;
  document.getElementById('s-time').value = s === null ? '' : minToClock(s);
  document.getElementById('s-pause').value = String(pauseMin || 0);
  document.getElementById('s-end-time').value = s === null || !dur ? '' : minToClock(s + dur + (pauseMin || 0));
  sessionDurationUpdate();
}
export function sessionTimesClear() { sessionTimesSet('', 0); }
// Kurzform: nur Halle + Datum. „Mehr angeben“ zeigt Uhrzeit, Gravity, Art, Routen und Kommentar
export function sessionMoreSet(open) {
  document.getElementById('s-more').classList.toggle('hidden', !open);
  document.getElementById('s-more-btn').classList.toggle('hidden', !!open);
  sessionQuickRoutesUpdate();
}
// In der Kurzform sagen, dass die Routen vom Tag mitkommen (die Auswahl selbst steht in der langen Form)
export function sessionQuickRoutesUpdate() {
  const el = document.getElementById('s-quick-routes');
  if (!el) return;
  const n = routeActGroups(routeActivities.filter(a => sessionActSel.has(a.id))).length;
  const short = document.getElementById('s-more').classList.contains('hidden');
  el.classList.toggle('hidden', !short || !n);
  el.textContent = n === 1 ? '1 Route wird zugeordnet.' : `${n} Routen werden zugeordnet.`;
}
// Endzeit vor der Startzeit = über Mitternacht. 0 = ungültig (Start = Ende)
export function sessionDurationUpdate() {
  const s = clockToMin(document.getElementById('s-time').value), e = clockToMin(document.getElementById('s-end-time').value);
  const pause = parseInt(document.getElementById('s-pause').value) || 0;
  const label = document.getElementById('s-duration-label');
  document.getElementById('s-time-clear').classList.toggle('hidden', s === null && e === null);
  if (s === null || e === null) { label.textContent = '–'; document.getElementById('s-duration').value = ''; return; }
  const wall = ((e - s) + 1440) % 1440;
  const dur = wall ? Math.max(1, wall - pause) : 0;
  document.getElementById('s-duration').value = dur ? String(dur) : '';
  label.innerHTML = dur
    ? `${fmtSessionDur(dur)}${pause && wall > pause ? ` <span class="font-normal text-slate-500">(abzüglich ${pause} Min Pause)</span>` : ''}`
    : '<span class="text-red-300">Endzeit = Startzeit</span>';
}

// ---------- Sessions in Hallen ohne Hallenprofil (Nutzer*in 23.12.2026) ----------
// Auswahl: Hallen mit Profil, darunter schon benutzte Hallen ohne Profil, zuletzt „Andere Halle …“ mit Freitext.
// Gespeichert wird nur der Name (sessions.gym ist Text) – ohne Karte, also ohne Routenliste.
export const SESSION_OTHER_GYM = '__other__';
export function sessionGymOptionsHtml(current) {
  const opt = g => `<option value="${escapeHtmlText(g)}">${escapeHtmlText(g)}</option>`;
  const extra = [...new Set(sessions.map(s => s.gym).filter(g => g && !scales[g]))];
  if (current && current !== SESSION_OTHER_GYM && !scales[current] && !extra.includes(current)) extra.push(current);
  extra.sort((a, b) => a.localeCompare(b));
  return Object.keys(scales).map(opt).join('')
    + (extra.length ? `<optgroup label="Ohne Hallenprofil">${extra.map(opt).join('')}</optgroup>` : '')
    + `<option value="${escapeHtmlText(SESSION_OTHER_GYM)}">＋ Andere Halle (ohne Hallenprofil) …</option>`;
}
// Freitextfeld zeigen, wenn „Andere Halle …“ gewählt ist
export function sessionGymOtherSync(selId, inputId) {
  const sel = document.getElementById(selId), inp = document.getElementById(inputId);
  if (!sel || !inp) return;
  const other = sel.value === SESSION_OTHER_GYM;
  inp.classList.toggle('hidden', !other);
  inp.required = other;
  if (other) setTimeout(() => inp.focus(), 0);
}
// Gewählter Hallenname (bei „Andere Halle …“ der eingetippte)
export function sessionGymValue(selId, inputId) {
  const v = document.getElementById(selId)?.value || '';
  return v === SESSION_OTHER_GYM ? (document.getElementById(inputId)?.value || '').trim() : v;
}
export function onSessionStartGymChange() { sessionGymOtherSync('ss-gym', 'ss-gym-other'); }

export function openSessionModal(editId = null) {
  sessionActCtx = { editId: editId ? String(editId) : null, timer: null };
  document.getElementById('s-from-timer').value = '';   // setzt endActiveSession danach wieder
  document.getElementById('s-timer-discard').classList.add('hidden');
  const gymSelect = document.getElementById('s-gym');
  const editSess = editId ? sessions.find(s => String(s.id) === String(editId)) : null;
  gymSelect.innerHTML = sessionGymOptionsHtml(editSess?.gym);
  document.getElementById('s-gym-other').value = '';

  if (editId) {
    const sess = sessions.find(s => s.id === editId || s.id === String(editId));
    if (!sess) return;

    document.getElementById('session-modal-title').innerText = 'Session bearbeiten';
    document.getElementById('s-edit-id').value = sess.id;
    document.getElementById('s-gym').value = sess.gym;
    document.getElementById('s-date').value = sess.date;
    sessionTimesSet(sess.time, sess.durationMinutes);
    sessionGravitySet(sess.rating);
    document.getElementById('s-comment').value = sess.comment || '';
    setSessionDisciplines(sessionDisciplines(sess));

    onSessionGymChange(sess.boulderCounts || {});
  } else {
    document.getElementById('session-modal-title').innerText = 'Neue Session eintragen';
    document.getElementById('s-edit-id').value = '';
    document.getElementById('session-form').reset();
    sessionGravitySet(GV_EARTH);
    // Halle: Stammhalle, sonst die der letzten Session, sonst die gerade geöffnete Karte
    const lastGym = sessions.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)))[0]?.gym;
    const pre = (homeGym && scales[homeGym] && homeGym) || lastGym || [getMapGymName()].find(g => g && scales[g]);
    if (pre) gymSelect.value = pre;
    document.getElementById('s-date').value = todayLocalIso();
    sessionTimesClear();
    setSessionDisciplines(['boulder']);
    onSessionGymChange();
  }
  sessionMoreSet(!!editId);

  openModal('session-modal');
}
// Aus der Frage auf der Startseite: Kurzform mit Halle und Tag der losen Routen
// ids: genau diese Einträge – sie bleiben gewählt, wenn man das Datum ändert, und wandern dann auf den neuen Tag
export function openSessionModalFor(gym, dateIso, ids = null) {
  openSessionModal();
  document.getElementById('s-gym').value = gym;
  document.getElementById('s-date').value = dateIso;
  if (ids) sessionActCtx.loose = { gym, ids };
  onSessionGymChange();
}

// Halle gewechselt: Routenliste neu (die Zählung je Grad gibt es seit Phase 4 nicht mehr)
export function onSessionGymChange() {
  sessionGymOtherSync('s-gym', 's-gym-other');
  // ohne Hallenprofil keine Karte → keine Routen zum Zuordnen
  const gym = document.getElementById('s-gym').value;
  document.getElementById('s-route-block')?.classList.toggle('hidden', !scales[gym]);
  renderSessionRouteList(true);
}

export async function saveSession(e) {
  e.preventDefault();
  const editId = document.getElementById('s-edit-id').value;
  // Alte, von Hand gezählte Grade bleiben gespeichert (werden nicht mehr angezeigt); neue Sessions haben keine
  const editSess = editId ? sessions.find(x => String(x.id) === String(editId)) : null;
  const counts = editSess?.boulderCounts || {};

  const disciplines = readSessionDisciplines();
  if (!disciplines.length) { alert('Bitte mindestens „Bouldern“ oder „Klettern“ auswählen.'); return; }
  // Uhrzeit freiwillig: gar keine, nur Start oder beides (dann mit Dauer)
  const sTime = document.getElementById('s-time').value, sEnd = document.getElementById('s-end-time').value;
  if (!sTime && sEnd) { alert('Bitte gib auch die Startzeit an oder lass beide Zeiten leer.'); return; }
  if (sTime && sEnd && !parseInt(document.getElementById('s-duration').value)) { alert('Endzeit und Startzeit sind gleich.\n\nBitte gib an, wann die Session geendet hat.'); return; }
  const gymName = sessionGymValue('s-gym', 's-gym-other');
  if (!gymName) { alert('Bitte gib den Namen der Halle an.'); return; }
  const sessionData = {
    gym: gymName,
    date: document.getElementById('s-date').value,
    time: sTime || null,
    // Alt-Daten mit Dauer, aber ohne Uhrzeit: Dauer behalten (ausdrücklich null, sonst setzt die DB 60)
    duration_minutes: sTime && sEnd ? parseInt(document.getElementById('s-duration').value)
      : (!sTime && editSess && !editSess.time && editSess.durationMinutes) || null,
    rating: document.getElementById('s-rating').value,
    boulder_counts: counts,
    comment: document.getElementById('s-comment').value,
    disciplines
  };

  if (currentAuthUser) {
    await ensureProfileExists(currentAuthUser);
    sessionData.user_id = currentAuthUser.id;
    if (editId) sessionData.id = editId;

    // „disciplines“ ist eine neue Spalte: existiert sie in der DB (noch) nicht, wird ohne sie gespeichert
    // und die Auswahl lokal vorgehalten (Gerät-lokal), bis die Spalte angelegt ist.
    let { data: savedRows, error } = await supabaseClient.from('sessions').upsert(sessionData).select('id');
    if (error && /disciplines/i.test(error.message || '')) {
      const { disciplines: _d, ...withoutDisc } = sessionData;
      ({ data: savedRows, error } = await supabaseClient.from('sessions').upsert(withoutDisc).select('id'));
      const sid = editId || (savedRows && savedRows[0] && savedRows[0].id);
      saveSessionDisciplineExtra(sid, disciplines);
    }
    if (error) {
      alert("Fehler beim Speichern der Session in Supabase: " + error.message);
      return;
    }
    // Ab hier im Hintergrund (23.12.2026): Session sofort im Logbuch, Fenster zu; Routen zuordnen, Feed und Neuladen danach.
    // assignSessionActivities liest die Auswahl gleich beim Aufruf (vor dem ersten await) – ein neu geöffneter Dialog stört nicht.
    const sid = editId || (savedRows && savedRows[0] && savedRows[0].id);
    const assigning = assignSessionActivities(sid, sessionData.date);
    if (sid != null) {
      const local = { ...sessionData, id: sid, durationMinutes: sessionData.duration_minutes, boulderCounts: sessionData.boulder_counts };
      const idx = sessions.findIndex(s => String(s.id) === String(sid));
      if (idx !== -1) sessions[idx] = { ...sessions[idx], ...local }; else sessions.push(local);
    }
    const fromTimer = document.getElementById('s-from-timer').value;
    if (fromTimer) clearActiveSession();
    endGymPauseOnActivity(sessionData.gym, Date.parse(`${sessionData.date}T12:00:00`));
    closeModal('session-modal');
    renderAllViews();
    (async () => {
      await assigning;
      if (!editId) {
        const where = sessionData.gym ? ` in ${sessionData.gym}` : '';
        await postFeedEvent('session', 'Neue Session', `${getActiveUserName()} hat eine Session${where} angelegt!`, sessionData.date);
      }
      await refreshInBackground();
      celebrateActivity(null, await goalsCheckReached());   // Regular
      if (!editId) quickRateOffer(sid);   // Quick Mode: Bewertungen gesammelt nachtragen
    })().catch(err => console.warn('Session im Hintergrund:', err?.message || err));
    return;
  } else {
    let localId = editId;
    if (editId) {
      const idx = sessions.findIndex(s => s.id === editId || s.id === Number(editId));
      if (idx !== -1) { localId = sessions[idx].id; sessions[idx] = { id: localId, ...sessionData, durationMinutes: sessionData.duration_minutes, boulderCounts: sessionData.boulder_counts }; }
    } else {
      localId = Date.now();
      sessions.push({ id: localId, ...sessionData, durationMinutes: sessionData.duration_minutes, boulderCounts: sessionData.boulder_counts });
    }
    saveStorage('boulder_sessions', sessions);
    await assignSessionActivities(localId, sessionData.date);
    renderAllViews();
  }

  if (document.getElementById('s-from-timer').value) clearActiveSession();
  endGymPauseOnActivity(sessionData.gym, Date.parse(`${sessionData.date}T12:00:00`));
  closeModal('session-modal');
  celebrateActivity(null, await goalsCheckReached());   // Regular
}

// ---- Laufende Session (Timer) ----
// Start → Timer läuft (Startseite oben + Logbuch), Pause hält ihn an, Beenden öffnet den Session-Dialog
// vorausgefüllt (Halle, Datum, Startzeit, Dauer ohne Pausen). Erst beim Speichern ist die Session weg.
// Nur auf diesem Gerät gespeichert; uid verhindert, dass ein anderes Konto im selben Browser sie sieht.
export const ACTIVE_SESSION_KEY = 'boulder_active_session';
export let activeSessionTick = null;
export function loadActiveSession() {
  const a = loadStorage(ACTIVE_SESSION_KEY, null);
  if (!a || !a.startedAt) return null;
  return (a.uid || null) === (currentAuthUser ? currentAuthUser.id : null) ? a : null;
}
export function saveActiveSession(a) {
  if (a) saveStorage(ACTIVE_SESSION_KEY, a);
  else { try { localStorage.removeItem(ACTIVE_SESSION_KEY); } catch (e) { /* ignore */ } }
  socUpdateHere(a);   // Social Tab: „Heute in der Halle“ (nur in Community-Hallen und nur, wenn geteilt)
  renderActiveSession();
  renderHomeOnboarding();   // Nächste Schritte: „Session anlegen“
}
export function clearActiveSession() { saveActiveSession(null); }
export const activeSessionMs = a => Math.max(0, (a.pausedAt || Date.now()) - a.startedAt - (a.pausedMs || 0));
export function fmtElapsed(ms) {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
export const fmtClock = ts => { const d = new Date(ts); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export function openSessionStart() {
  const gyms = Object.keys(scales);
  const sel = document.getElementById('ss-gym');
  sel.innerHTML = sessionGymOptionsHtml();
  const preset = [homeGym, getMapGymName()].find(g => g && scales[g]) || gyms[0] || SESSION_OTHER_GYM;
  sel.value = preset;
  document.getElementById('ss-gym-other').value = '';
  onSessionStartGymChange();
  ssTimeBack(0);
  document.getElementById('ss-tipp').classList.toggle('hidden', !scales[homeGym]);
  openModal('session-start-modal');
}
// Startzeit in einem Tipp: jetzt oder vor 15/30/60 Minuten. Von Hand geänderte Zeit: keiner der Knöpfe ist gewählt.
export function ssTimeMark(min) {
  document.querySelectorAll('#ss-back button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.min === String(min))));
}
export function ssTimeBack(min) {
  document.getElementById('ss-time').value = fmtClock(Date.now() - min * 60000);
  ssTimeMark(min);
}
// Startzeit „HH:MM“ → Zeitpunkt: heute, liegt sie in der Zukunft, dann gestern. Höchstens 6 Std. zurück.
export function sessionStartFromClock(hhmm) {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || '');
  const now = Date.now();
  if (!m) return now;
  const d = new Date(); d.setHours(+m[1], +m[2], 0, 0);
  let t = d.getTime();
  if (t > now + 60000) t -= 86400000;
  return Math.min(t, now);
}
export async function beginActiveSession(gym, hhmm) {
  const startedAt = sessionStartFromClock(hhmm);
  if (Date.now() - startedAt >= SESSION_MAX_MS) { alert('Die Startzeit darf höchstens 6 Stunden zurückliegen.'); return false; }
  saveActiveSession({ uid: currentAuthUser ? currentAuthUser.id : null, gym, startedAt, pausedAt: null, pausedMs: 0 });
  askSessionNotifications();
  return true;
}
export async function startActiveSession() {
  const gym = sessionGymValue('ss-gym', 'ss-gym-other');
  if (document.getElementById('ss-gym').value === SESSION_OTHER_GYM && !gym) { alert('Bitte gib den Namen der Halle an.'); return; }
  if (await beginActiveSession(gym, document.getElementById('ss-time').value)) closeModal('session-start-modal');
}
export function toggleActiveSessionPause() {
  const a = loadActiveSession();
  if (!a) return;
  if (a.pausedAt) { a.pausedMs = (a.pausedMs || 0) + (Date.now() - a.pausedAt); a.pausedAt = null; }
  else a.pausedAt = Date.now();
  saveActiveSession(a);
}
export function endActiveSession() {
  const a = loadActiveSession();
  if (!a) return;
  closeMapPopovers();
  openSessionModal();
  const d = new Date(a.startedAt);
  document.getElementById('session-modal-title').innerText = a.endedAt ? 'Session nach 6 Std. beendet' : 'Session beenden';
  if (a.gym) {
    const sel = document.getElementById('s-gym');
    if (!scales[a.gym]) sel.innerHTML = sessionGymOptionsHtml(a.gym);   // Halle ohne Profil: als Eintrag anbieten
    sel.value = a.gym;
    onSessionGymChange();
  }
  document.getElementById('s-date').value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // Ende = jetzt (bzw. nach 6 Std. automatisch); Pausen werden von der Dauer abgezogen
  const now = a.endedAt || Date.now(), active = Math.max(1, Math.round(activeSessionMs(a) / 60000));
  const wall = Math.round((now - a.startedAt) / 60000);
  sessionTimesSet(fmtClock(a.startedAt), active, Math.max(0, wall - active));
  sessionMoreSet(true);
  document.getElementById('s-from-timer').value = '1';
  document.getElementById('s-timer-discard').classList.remove('hidden');
  // Routen aus der Zeit der Session sind vorausgewählt (nur gleiche Halle)
  sessionActCtx.timer = { start: a.startedAt, end: now };
  renderSessionRouteList(true);
}
export async function discardActiveSession() {
  if (!await uiConfirm('Laufende Session verwerfen?\n\nDie erfasste Zeit wird nicht gespeichert.')) return;
  closeModal('session-modal');
  clearActiveSession();
}

export function renderActiveSession() {
  const a = loadActiveSession();
  const home = document.getElementById('home-active-session'), lb = document.getElementById('lb-active-session');
  const paused = !!(a && a.pausedAt);
  const btn = 'flex items-center justify-center rounded-full transition';
  // Hallenname klein in eigener Zeile: neben „Session läuft“ blieben am Handy nur drei Buchstaben übrig
  const halle = cls => a.gym ? `<span class="block truncate text-[11px] text-slate-400 ${cls}" data-i18n-skip>${escapeHtmlText(a.gym)}</span>` : '';
  if (home) home.innerHTML = !a
    ? `<button type="button" data-on-click="openSessionStart()" data-halten="session" class="hb-start bg-emerald-600 hover:bg-emerald-500 text-white transition">⏵ Session starten</button>`
    : `<div class="w-full flex items-center gap-1.5" title="Session${a.gym ? ' · ' + escapeHtmlText(a.gym) : ''}">
            <span class="flex-1 min-w-0 leading-tight"><span class="flex items-center gap-1.5 text-xs text-slate-300"><span class="w-2 h-2 rounded-full flex-shrink-0 ${paused ? 'bg-slate-500' : 'bg-emerald-400 animate-pulse'}"></span><span class="truncate">${paused ? 'Pausiert' : 'Session läuft'}</span></span>
              <span data-as-elapsed data-i18n-skip class="block text-2xl font-bold ${paused ? 'text-slate-400' : 'text-slate-100'}">${fmtElapsed(activeSessionMs(a))}</span>${halle('')}</span>
            <button type="button" data-on-click="toggleActiveSessionPause()" class="${btn} ico-cur flex-shrink-0 w-11 h-11 bg-slate-700 text-slate-100 hover:bg-slate-600" title="${paused ? 'Fortsetzen' : 'Pausieren'}" aria-label="${paused ? 'Fortsetzen' : 'Pausieren'}">${paused ? '⏵' : '⏸'}</button>
            <button type="button" data-on-click="endActiveSession()" class="${btn} ico-cur flex-shrink-0 w-11 h-11 bg-slate-700 text-slate-100 hover:bg-red-900/40 hover:text-red-300" title="Session beenden" aria-label="Session beenden">⏹</button>
          </div>`;
  if (lb) lb.innerHTML = !a
    ? `<button type="button" data-on-click="openSessionStart()" data-halten="session" class="leiste-haupt bg-emerald-600 hover:bg-emerald-500">⏵ Session starten</button>`
    : `<div class="kasten-flaeche p-4 space-y-3">
            <div class="flex items-baseline justify-between gap-2 text-xs">
              <span class="min-w-0"><span class="block text-slate-300 font-semibold truncate">${paused ? '⏸ Pausiert' : '⏱ Session läuft'}</span>${halle('mt-0.5')}</span>
              <span class="text-slate-500 flex-shrink-0">seit ${fmtClock(a.startedAt)} Uhr</span>
            </div>
            <div data-as-elapsed data-i18n-skip class="text-3xl font-mono font-bold text-center ${paused ? 'text-slate-400' : 'text-emerald-300'}">${fmtElapsed(activeSessionMs(a))}</div>
            <div class="flex gap-2">
              <button type="button" data-on-click="toggleActiveSessionPause()" class="flex-1 bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold px-3 py-2 rounded-lg text-sm transition">${paused ? '⏵ Fortsetzen' : '⏸ Pausieren'}</button>
              <button type="button" data-on-click="endActiveSession()" class="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-2 rounded-lg text-sm transition">⏹ Beenden</button>
            </div>
          </div>`;
  renderMapSessionBox();
  const dot = document.getElementById('map-fab-session-dot');
  if (dot) dot.classList.toggle('hidden', !a);
  clearInterval(activeSessionTick);
  activeSessionTick = null;
  if (a && !paused) activeSessionTick = setInterval(() => {
    const cur = loadActiveSession();
    if (!cur) return renderActiveSession();
    const txt = fmtElapsed(activeSessionMs(cur));
    document.querySelectorAll('[data-as-elapsed]').forEach(el => { if (el.textContent !== txt) el.textContent = txt; });
  }, 1000);
}
window.addEventListener('storage', e => { if (e.key === ACTIVE_SESSION_KEY) renderActiveSession(); });   // andere Tabs

export async function deleteSession(id) {
  if (!await uiConfirm('Möchtest du diese Session wirklich löschen?')) return;

  if (currentAuthUser) {
    assignSessions(sessions.filter(s => String(s.id) !== String(id)));
    routeActivities.forEach(a => { if (String(a.sessionId) === String(id)) a.sessionId = null; });   // Routen wieder frei
    renderAllViews();
    imHintergrund('session', async () => {
      const { error } = await supabaseClient.from('sessions').delete().eq('id', id);
      if (error) throw error;
      refreshInBackground();
    }, { fehler: 'Die Session konnte nicht gelöscht werden.' });
  } else {
    assignSessions(sessions.filter(s => s.id !== id));
    saveStorage('boulder_sessions', sessions);
    routeActivities.forEach(a => { if (a.sessionId === String(id)) a.sessionId = null; });   // Routen wieder frei
    routeActsSaveLocal();
    renderAllViews();
  }
}

// =====================================================================
// Routen-Aktivitäten: Sessions ↔ Hallenkarte (Phase 4, konto/supabase_route_activities.sql)
// Jede Änderung in der Hallenkarte wird mit Zeitpunkt vermerkt (Versuche, Top, Flash, neues Projekt,
// Wiederholung). Eine Session bekommt ihre Routen beim Speichern: frei (noch keiner Session zugeordnet),
// gleiche Halle; vom Session-Tag bzw. aus der Zeit einer laufenden Session vorausgewählt. Es wird nie
// automatisch der letzten Session zugeordnet. Die Zählung je Grad gibt es nicht mehr.
// =====================================================================
// Nachgetragen (origin 'backfill', SQL 17zg, 23.12.2026): „Früher – weiß nicht mehr wann“, Nachtragen-Modus oder „nicht aus
// einer Session“. Gehört zu keiner Session, fehlt in Heatmap/Challenges/Zeiträumen; ein solcher Top hat kein Datum (toppedAt null).
export const actIsBackfill = a => a.origin === 'backfill';
// Top/Flash ohne Datum, weil nachgetragen („Früher“) – Zeitstempel dann 0 statt „zuletzt geändert“ (getRouteStatusTimestamp)
export function routeToppedUnknown(route) {
  const i = route?.interaction || {};
  if (!actIsTop(i.status) || i.toppedAt) return false;
  const rid = String(route.id);
  return routeActivities.some(a => a.routeId === rid && (a.kind === 'top' || a.kind === 'flash') && actIsBackfill(a));
}
export const actFromRow = a => ({ id: String(a.id), routeId: String(a.route_id), kind: a.kind, attempts: +a.attempts || 0,
  total: a.total_attempts ?? null, at: a.happened_at, sessionId: a.session_id != null ? String(a.session_id) : null, origin: a.origin || 'app' });
export function routeActsTableMissing(err) { return /route_activities|relation|schema cache|does not exist/i.test(err?.message || ''); }
export const routeActsUseDb = () => !!currentAuthUser && !routeActsDbMissing;
export const routeActsSaveLocal = () => { if (!currentAuthUser) saveStorage('boulder_route_activities', routeActivities); };
export const actIsTop = st => st === 'topped' || st === 'flashed';
export const actDay = iso => { const t = Date.parse(iso); return Number.isFinite(t) ? isoLocalDate(new Date(t).toISOString()) : ''; };
export function routeByIdAny(id) {
  const k = String(id);
  return mapRoutes.find(r => String(r.id) === k) || archivedRoutes.find(r => String(r.id) === k) || null;
}

// Unterschied vorher → nachher: neue Einträge, wegfallende Arten, weniger Versuche
export function routeActivityDiff(before, after) {
  const b = before || {}, a = after || {};
  const a0 = parseInt(b.attempts, 10) || 0, a1 = parseInt(a.attempts, 10) || 0;
  const add = [], remove = new Set();
  let reduce = 0;
  const nowIso = new Date().toISOString();
  const topNow = actIsTop(a.status), topBefore = actIsTop(b.status);
  if (topNow && (!topBefore || a.status !== b.status)) {
    if (topBefore) { remove.add('top'); remove.add('flash'); }
    const flash = a.status === 'flashed';
    const total = flash ? 1 : Math.max(1, a1 || 1);
    add.push({ kind: flash ? 'flash' : 'top', attempts: flash ? 1 : Math.max(1, total - (topBefore ? total : a0)), total, at: a.toppedAt || nowIso });
  } else if (!topNow && topBefore) { remove.add('top'); remove.add('flash'); }
  // Gleicher Top, anderes Datum (Heute/Gestern/Datum/Früher in der Routenkarte): bestehenden Eintrag umdatieren
  const retime = topNow && topBefore && a.status === b.status && (a.toppedAt || null) !== (b.toppedAt || null) ? { at: a.toppedAt || null } : null;
  if (!b.projectAt && a.projectAt) add.push({ kind: 'project', attempts: 0, total: null, at: a.projectAt });
  else if (b.projectAt && !a.projectAt) remove.add('project');
  if (!topNow && !topBefore) {
    if (a1 > a0) add.push({ kind: 'attempt', attempts: a1 - a0, total: a1, at: nowIso });
    else if (a1 < a0) reduce = a0 - a1;
  }
  // Zurück auf „Offen“: alle Versuchs-Einträge fallen weg, auch ältere, die nicht mehr zur Zahl passen
  if (a.status === 'open' && b.status && b.status !== 'open') { remove.add('attempt'); reduce = 0; }
  return { add, remove, reduce, retime };
}

export async function logRouteActivity(route, before, after) {
  if (!route) return;
  await projectEndsOnChange(route, before, after);
  const d = routeActivityDiff(before, after);
  const rid = String(route.id);
  const mine = routeActivities.filter(a => a.routeId === rid);
  // Wiederholungen (23.12.2026): je Begehung eine Zeile. after.repeats = gewünschte Anzahl (fehlt sie: unverändert,
  // bzw. 0 ohne Top / ohne repeated_at). Weniger → die jüngsten fallen weg; mehr → neue Zeilen mit jetzt. Alt-Daten
  // (repeated_at ohne Zeile) bekommen beim ersten Mehr ihre Zeile mit dem alten Zeitpunkt nachgetragen.
  const reps = mine.filter(a => a.kind === 'repeat').sort((x, y) => Date.parse(x.at) - Date.parse(y.at));
  const wantReps = !actIsTop(after?.status) ? 0 : after.repeats ?? (after.repeatedAt ? Math.max(1, reps.length) : 0);
  const repDrop = wantReps < reps.length ? reps.slice(wantReps) : [];
  for (let k = reps.length; k < wantReps; k++) {
    const legacy = k === 0 && before?.repeatedAt && !reps.length;
    d.add.push({ kind: 'repeat', attempts: 0, total: null, at: legacy ? before.repeatedAt : new Date().toISOString() });
  }
  // Umdatieren: mit Datum → Eintrag wandert mit (Session eines anderen Tages wird gelöst); ohne Datum → nachgetragen
  const retimed = [];
  if (d.retime) mine.filter(x => x.kind === 'top' || x.kind === 'flash').forEach(x => {
    if (d.retime.at) {
      x.at = d.retime.at;
      if (actIsBackfill(x)) x.origin = 'app';
      const sess = x.sessionId && (sessions || []).find(s => String(s.id) === x.sessionId);
      if (sess && String(sess.date).slice(0, 10) !== actDay(x.at)) x.sessionId = null;
    } else { x.origin = 'backfill'; x.sessionId = null; }
    retimed.push(x);
  });
  if (!d.add.length && !d.remove.size && !d.reduce && !repDrop.length && !retimed.length) return;
  const gone = mine.filter(a => d.remove.has(a.kind)).concat(repDrop);
  const changed = [];
  if (d.reduce) {   // weniger Versuche: zuerst bei den jüngsten Versuchs-Einträgen abziehen
    let left = d.reduce;
    for (const a of mine.filter(x => x.kind === 'attempt').sort((x, y) => Date.parse(y.at) - Date.parse(x.at))) {
      if (left <= 0) break;
      const take = Math.min(left, a.attempts);
      a.attempts -= take; left -= take;
      if (a.total != null) a.total = Math.max(a.attempts, a.total - take);
      (a.attempts <= 0 ? gone : changed).push(a);
    }
  }
  const goneIds = new Set(gone.map(a => a.id));
  const fresh = d.add.map(e => ({ id: 'loc-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), routeId: rid,
    kind: e.kind, attempts: e.attempts || 0, total: e.total ?? null, at: e.at, sessionId: null,
    origin: after?.backfill || (after?.toppedUnknown && (e.kind === 'top' || e.kind === 'flash')) ? 'backfill' : after?.herkunft || 'app' }));
  assignRouteActivities(routeActivities.filter(a => !goneIds.has(a.id)).concat(fresh));
  if (routeActsUseDb()) {
    try {
      const dbIds = [...goneIds].filter(id => !id.startsWith('loc-'));
      if (dbIds.length) await supabaseClient.from('route_activities').delete().in('id', dbIds);
      for (const a of changed) if (!a.id.startsWith('loc-')) await supabaseClient.from('route_activities').update({ attempts: a.attempts, total_attempts: a.total }).eq('id', a.id);
      for (const a of retimed) if (!a.id.startsWith('loc-')) await supabaseClient.from('route_activities').update({ happened_at: a.at, origin: a.origin, session_id: a.sessionId }).eq('id', a.id);
      if (fresh.length) {
        const { data, error } = await supabaseClient.from('route_activities')
          .insert(fresh.map(a => ({ user_id: currentAuthUser.id, route_id: route.id, kind: a.kind, attempts: a.attempts, total_attempts: a.total, happened_at: a.at, origin: a.origin })))
          .select();
        if (error) { if (routeActsTableMissing(error)) assignRouteActsDbMissing(true); else console.warn('route_activities:', error.message); }
        else (data || []).forEach((row, i) => { if (fresh[i]) Object.assign(fresh[i], actFromRow(row)); });
      }
    } catch (err) { console.warn('route_activities:', err?.message || err); }
  }
  routeActsSaveLocal();
  if (!after?.quiet && fresh.some(a => !actIsBackfill(a)) && activeSessionCovers(route)) showAppToast('Gespeichert · zur laufenden Session');
}

// Routen weg (Aktivitätsdaten löschen / zurücksetzen): zugehörige Einträge ebenfalls löschen
export async function routeActsDeleteForRoutes(ids) {
  const set = new Set((ids || []).map(String));
  if (!set.size) return;
  const gone = routeActivities.filter(a => set.has(a.routeId));
  assignRouteActivities(routeActivities.filter(a => !set.has(a.routeId)));
  if (routeActsUseDb()) {
    const dbIds = gone.map(a => a.id).filter(id => !id.startsWith('loc-'));
    for (let i = 0; i < dbIds.length; i += 200) {
      try { await supabaseClient.from('route_activities').delete().in('id', dbIds.slice(i, i + 200)); } catch (e) { /* nicht kritisch */ }
    }
  }
  routeActsSaveLocal();
  await projectEndsDeleteForRoutes([...set]);
}

// ---------- Aufgegebene Projekte (Statistik-Analyse 19.12.2026, konto/supabase_project_ends.sql) ----------
// Die Statistik-Karte „Projekt-Konversion“ ist seit 20.12.2026 entfernt (Nutzer*in); die Einträge werden weiter
// gesammelt (Export, spätere Auswertung). Ursprüngliche Regel:
// Wird ein Projekt nach mindestens PROJECT_MIN_DAYS gestrichen, zählt es in der Projekt-Konversion als nicht
// geschafft – vorher gilt es als spontan umentschieden und wird nicht gespeichert. Abgebaute Projekte ohne Top
// erkennt die Statistik an der Route selbst (gleiche 14-Tage-Regel). Jedes nicht geschaffte Projekt lässt sich in
// der Statistik herausnehmen (excluded); für abgebaute entsteht dafür eine Zeile mit kind 'archived'.
export const PROJECT_MIN_DAYS = 14;
export const projEndFromRow = r => ({ id: String(r.id), routeId: String(r.route_id), kind: r.kind, startedAt: r.started_at, endedAt: r.ended_at, excluded: !!r.excluded });
export function projectEndsTableMissing(err) { return /route_project_ends|relation|schema cache|does not exist/i.test(err?.message || ''); }
export const projectEndsUseDb = () => !!currentAuthUser && !projectEndsDbMissing;
export const projectEndsSaveLocal = () => { if (!currentAuthUser) saveStorage('boulder_project_ends', projectEnds); };
export const projectRanLongEnough = (startIso, endMs) => { const t = Date.parse(startIso); return Number.isFinite(t) && Number.isFinite(endMs) && endMs - t >= PROJECT_MIN_DAYS * DAY_MS; };

export async function projectEndsAdd(e) {
  const item = { id: 'loc-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), ...e };
  assignProjectEnds(projectEnds.concat(item));
  if (projectEndsUseDb()) {
    try {
      const { data, error } = await supabaseClient.from('route_project_ends')
        .insert({ route_id: e.routeId, kind: e.kind, started_at: e.startedAt, ended_at: e.endedAt, excluded: !!e.excluded }).select('id').single();
      if (error) { if (projectEndsTableMissing(error)) assignProjectEndsDbMissing(true); else console.warn('route_project_ends:', error.message); }
      else if (data) item.id = String(data.id);
    } catch (err) { console.warn('route_project_ends:', err?.message || err); }
  }
  projectEndsSaveLocal();
  return item;
}
export async function projectEndsRemove(list) {
  const ids = new Set(list.map(x => x.id));
  if (!ids.size) return;
  assignProjectEnds(projectEnds.filter(x => !ids.has(x.id)));
  const dbIds = [...ids].filter(id => !id.startsWith('loc-'));
  if (projectEndsUseDb() && dbIds.length) {
    for (let i = 0; i < dbIds.length; i += 200) {
      try { await supabaseClient.from('route_project_ends').delete().in('id', dbIds.slice(i, i + 200)); } catch (e) { /* nicht kritisch */ }
    }
  }
  projectEndsSaveLocal();
}
export async function projectEndsDeleteForRoutes(ids) {
  const set = new Set((ids || []).map(String));
  if (set.size) await projectEndsRemove(projectEnds.filter(x => set.has(x.routeId)));
}
// Statuswechsel einer Route: Projekt nach ≥ 14 Tagen ohne Top beendet → merken.
// Gleich wieder zum Projekt gemacht (innerhalb eines Tages) → das war eine Korrektur, Eintrag verwerfen.
export async function projectEndsOnChange(route, before, after) {
  const b = before || {}, a = after || {}, rid = String(route.id);
  const isTop = st => st === 'topped' || st === 'flashed';
  if (b.projectAt && !a.projectAt && !isTop(a.status)) {
    if (projectRanLongEnough(b.projectAt, Date.now()))
      await projectEndsAdd({ routeId: rid, kind: 'dropped', startedAt: b.projectAt, endedAt: new Date().toISOString(), excluded: false });
  } else if (!b.projectAt && a.projectAt) {
    await projectEndsRemove(projectEnds.filter(x => x.routeId === rid && x.kind === 'dropped' && Date.now() - Date.parse(x.endedAt) < DAY_MS));
  }
}
// Nicht geschafftes Projekt in der Statistik heraus- bzw. wieder hineinnehmen
export async function projectEndsSetExcluded(routeId, kind, startedAt, endedAt, excluded) {
  const rid = String(routeId);
  const e = projectEnds.find(x => x.routeId === rid && x.kind === kind && (kind === 'archived' || Date.parse(x.startedAt) === Date.parse(startedAt)));
  if (!e) { await projectEndsAdd({ routeId: rid, kind, startedAt, endedAt, excluded }); return; }
  e.excluded = excluded;
  if (projectEndsUseDb() && !e.id.startsWith('loc-')) {
    try {
      const { error } = await supabaseClient.from('route_project_ends').update({ excluded }).eq('id', e.id);
      if (error) console.warn('route_project_ends:', error.message);
    } catch (err) { console.warn('route_project_ends:', err?.message || err); }
  }
  projectEndsSaveLocal();
}

// Einmaliger Abgleich der aus dem bisherigen Stand übernommenen Einträge (origin 'import'): sie gehören zur
// Session vom selben Tag in derselben Halle (wie die Statistik bisher zuordnete), sonst bleiben sie frei.
// Danach 'import_done' – so läuft der Abgleich auf jedem Gerät nur einmal und überschreibt nichts.
export async function routeActsLinkImported() {
  const pending = routeActivities.filter(a => a.origin === 'import');
  if (!pending.length || !routeActsUseDb()) return;
  const byKey = new Map();
  sessions.slice().sort((x, y) => String(x.time || '').localeCompare(String(y.time || ''))).forEach(s => {
    const k = `${String(s.date).slice(0, 10)}|${s.gym || ''}`;
    if (!byKey.has(k)) byKey.set(k, String(s.id));
  });
  const groups = new Map();   // sessionId → ids
  pending.forEach(a => {
    const r = routeByIdAny(a.routeId);
    const sid = !a.sessionId && r ? byKey.get(`${actDay(a.at)}|${r.gymName || ''}`) : null;
    if (sid) a.sessionId = sid;
    const k = a.sessionId || '';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(a.id);
    a.origin = 'import_done';
  });
  try {
    for (const [sid, ids] of groups) {
      for (let i = 0; i < ids.length; i += 200) {
        const patch = sid ? { origin: 'import_done', session_id: sid } : { origin: 'import_done' };
        await supabaseClient.from('route_activities').update(patch).in('id', ids.slice(i, i + 200)).eq('origin', 'import');
      }
    }
  } catch (e) { /* beim nächsten Laden erneut */ }
}
// Gastmodus: einmal aus dem bisherigen Stand der eigenen Routen übernehmen
export function routeActsImportGuest() {
  if (currentAuthUser || document.body.classList.contains('auth-pending') || loadStorage('boulder_route_activities_imported', false)) return;
  const list = [];
  const mk = (r, kind, at, attempts = 0, total = null) => list.push({ id: 'loc-' + kind + '-' + r.id, routeId: String(r.id), kind, attempts, total, at, sessionId: null, origin: 'app' });
  mapRoutes.concat(archivedRoutes).forEach(r => {
    const i = r.interaction || {};
    if (actIsTop(i.status) && i.toppedAt) { const n = Math.max(1, parseInt(i.attempts, 10) || 1); mk(r, i.status === 'flashed' ? 'flash' : 'top', i.toppedAt, n, n); }
    if (i.projectAt) mk(r, 'project', i.projectAt);
    if (i.repeatedAt) mk(r, 'repeat', i.repeatedAt);
  });
  const byKey = new Map();
  sessions.forEach(s => { const k = `${String(s.date).slice(0, 10)}|${s.gym || ''}`; if (!byKey.has(k)) byKey.set(k, String(s.id)); });
  list.forEach(a => { const r = routeByIdAny(a.routeId); a.sessionId = (r && byKey.get(`${actDay(a.at)}|${r.gymName || ''}`)) || null; });
  assignRouteActivities(list.concat(routeActivities));
  saveStorage('boulder_route_activities', routeActivities);
  saveStorage('boulder_route_activities_imported', true);
}

// Ergebnis einer Route aus ihren Einträgen (Session-Karte und Zuordnungsliste)
export function routeActResultHtml(list) {
  const has = k => list.find(a => a.kind === k);
  const tries = list.reduce((sum, a) => sum + (a.attempts || 0), 0);
  const nV = n => `${n} ${n === 1 ? 'Versuch' : 'Versuche'}`;
  const f = has('flash'), t = has('top');
  if (f) return '<span class="text-amber-300">⚡ Flash</span>';
  if (t) { const n = t.total || tries; return `<span class="text-emerald-400">🏆 Top</span>${n ? `<span class="block text-[10px] font-normal text-slate-500">${nV(n)}</span>` : ''}`; }
  if (has('project')) return `<span class="proj-farbe">🎯 Neues Projekt</span>${tries ? `<span class="block text-[10px] font-normal text-slate-500">${nV(tries)}</span>` : ''}`;
  const nRep = list.filter(a => a.kind === 'repeat').length;
  if (nRep) return `<span class="text-emerald-400">🔁 Wiederholt${nRep > 1 ? ` ×${nRep}` : ''}</span>`;
  return `<span class="text-slate-300">${nV(tries)}</span>`;
}
// Routenzeile wie bei den Projektkarten (projectRowHtml): Farbkreis mit Grad, Name, Sektor – rechts das Ergebnis
export function sessionRouteRowHtml(r, resultHtml, clickable) {
  const colorHex = holdColorBg(r.holdColor), isLight = holdColorIsLight(r.holdColor);
  const grade = routeIsClimb(r) ? climbGradeIcon(r) : String(r.grade || '?').replace(/^Level\s*/i, '').replace(/^L\b/i, '');
  const own = ownProjectName(r);
  const where = [own ? routeLabel(r) : '', r.sectorName, r.archivedAt ? 'abgebaut' : ''].filter(Boolean).join(' · ');
  const canOpen = clickable && !r.archivedAt && mapRoutes.some(m => String(m.id) === String(r.id));
  const tag = canOpen ? 'button' : 'div';
  return `<${tag} ${canOpen ? `type="button" data-on-click="openMapInteractionModal(${jsAttrArg(String(r.id))})"` : ''} class="w-full flex items-center gap-3 py-2 text-left transition ${canOpen ? 'hover:bg-slate-700/30' : ''}">
          <span class="w-8 h-8 rounded-full border-2 flex items-center justify-center font-bold text-[11px] flex-shrink-0" style="background:${colorHex};border-color:${isLight ? '#1c1c1e' : '#ffffff'};color:${isLight ? '#1c1c1e' : '#ffffff'}${grade.length > 3 ? ';font-size:8px' : ''}">${escapeHtmlText(grade)}</span>
          <span class="flex-1 min-w-0">
            <span class="block text-xs font-semibold text-slate-200 leading-snug truncate">${escapeHtmlText(own || routeLabel(r))}</span>
            ${where ? `<span class="block text-[10px] text-slate-500 truncate">${escapeHtmlText(where)}</span>` : ''}
          </span>
          <span class="flex-shrink-0 text-[11px] font-semibold text-right leading-tight">${resultHtml}</span>
        </${tag}>`;
}
// Einträge einer Liste je Route bündeln (Reihenfolge: erste Aktivität zuerst)
export function routeActGroups(list) {
  const m = new Map();
  list.slice().sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).forEach(a => {
    if (!m.has(a.routeId)) m.set(a.routeId, []);
    m.get(a.routeId).push(a);
  });
  return [...m.entries()].map(([routeId, acts]) => ({ route: routeByIdAny(routeId), acts })).filter(g => g.route);
}

// Statistik je Session: Tops (Top/Flash) und Fehlversuche aus den zugeordneten Routen; null = keine Zuordnung
export function sessionActStats(s, routeOk) {
  const acts = routeActivities.filter(a => a.sessionId === String(s.id));
  if (!acts.length) return null;
  let tops = 0, flashes = 0, attempts = 0;
  const topRoutes = [];
  routeActGroups(acts).forEach(g => {
    if (!routeCountsInStats(g.route) || (routeOk && !routeOk(g.route))) return;
    g.acts.forEach(a => { attempts += a.attempts || 0; if (a.kind === 'top' || a.kind === 'flash') tops++; if (a.kind === 'flash') flashes++; });
    if (g.acts.some(a => a.kind === 'top' || a.kind === 'flash')) topRoutes.push(g.route);
  });
  return { tops, flashes, topRoutes, attempts, fails: Math.max(0, attempts - tops) };
}

// ---- Session-Dialog: Routen zuordnen ----
export let sessionActCtx = { editId: null, timer: null };
export let sessionActSel = new Set();
// Frei oder schon dieser Session zugeordnet, gleiche Halle, 7 Tage vor bis 1 Tag nach dem Session-Tag
export function sessionActCandidates(gym, dateIso, editId) {
  const t = Date.parse(`${dateIso}T12:00:00`);
  if (!gym || !Number.isFinite(t)) return [];
  const from = t - 8 * 86400000, to = t + 1.5 * 86400000;
  return routeActivities.filter(a => {
    if (actIsBackfill(a)) return false;   // nachgetragen: gehört zu keiner Session
    if (a.sessionId && a.sessionId !== editId) return false;
    const at = Date.parse(a.at);
    if (!Number.isFinite(at) || at < from || at > to) return false;
    return routeByIdAny(a.routeId)?.gymName === gym;
  });
}
export function renderSessionRouteList(resetSelection = false) {
  const box = document.getElementById('s-route-list');
  if (!box) return;
  const gym = document.getElementById('s-gym').value, dateIso = document.getElementById('s-date').value;
  const editId = sessionActCtx.editId;
  const cands = sessionActCandidates(gym, dateIso, editId);
  sessionActCtx.candIds = cands.map(a => a.id);
  if (resetSelection) {
    sessionActCtx.backfillRest = false;
    const tm = sessionActCtx.timer;
    sessionActSel = new Set(cands.filter(a => editId ? a.sessionId === editId
      : sessionActCtx.loose?.gym === gym ? false : (actDay(a.at) === dateIso || (tm && Date.parse(a.at) >= tm.start && Date.parse(a.at) <= tm.end))).map(a => a.id));
  }
  if (resetSelection && sessionActCtx.loose?.gym === gym) sessionActSel = new Set(sessionActCtx.loose.ids);
  // je Route und Tag eine Zeile; das Häkchen gilt für alle Einträge der Zeile
  const days = new Map();
  cands.forEach(a => { const d = actDay(a.at); if (!days.has(d)) days.set(d, []); days.get(d).push(a); });
  const dayKeys = [...days.keys()].sort((a, b) => (a === dateIso ? -1 : b === dateIso ? 1 : b.localeCompare(a)));
  let total = 0, picked = 0;
  const html = dayKeys.map(d => {
    const groups = routeActGroups(days.get(d));
    if (!groups.length) return '';
    const label = new Date(`${d}T12:00:00`).toLocaleDateString(uiLocale(), { weekday: 'short', day: '2-digit', month: '2-digit' });
    return `<p class="text-[10px] uppercase tracking-wide text-slate-500 pt-1">${d === todayLocalIso() ? 'Heute · ' : ''}${escapeHtmlText(label)}</p>` + groups.map(g => {
      const ids = g.acts.map(a => a.id), on = ids.every(id => sessionActSel.has(id));
      total++; if (on) picked++;
      return `<label class="flex items-center gap-2.5 cursor-pointer ${on ? '' : 'opacity-60'}">
              <input type="checkbox" ${on ? 'checked' : ''} data-on-change="toggleSessionActs('${ids.join(',')}', this.checked)" style="accent-color: var(--accent)">
              <span class="flex-1 min-w-0">${sessionRouteRowHtml(g.route, routeActResultHtml(g.acts), false)}</span>
            </label>`;
    }).join('');
  }).join('');
  box.innerHTML = html || `<p class="text-[11px] text-slate-500 leading-snug">${gym ? 'Keine Routen ohne Session an diesen Tagen.' : 'Wähle zuerst eine Halle.'}</p>`;
  if (html) {
    // Alle (ab)wählen + „Nicht gewählte als nachgetragen“ (23.12.2026): sonst erscheinen sie bei jeder Session wieder
    const all = picked === total;
    box.insertAdjacentHTML('afterbegin', `<div class="flex justify-end"><button type="button" data-on-click="sessionActsSelectAll(${all ? 'false' : 'true'})"
            class="text-[11px] font-semibold text-slate-400 hover:text-slate-200">${all ? 'Alle abwählen' : 'Alle auswählen'}</button></div>`);
    box.insertAdjacentHTML('beforeend', picked < total
      ? `<label class="flex items-start gap-2 pt-2 mt-1 border-t border-slate-700/60 cursor-pointer">
            <input type="checkbox" ${sessionActCtx.backfillRest ? 'checked' : ''} data-on-change="setSessionBackfillRest(this.checked)" class="mt-0.5" style="accent-color: var(--accent)">
            <span class="text-[11px] text-slate-300 leading-snug">Nicht gewählte als nachgetragen markieren<span class="block text-[10px] text-slate-500">Sie gehören dann zu keiner Session und erscheinen hier nicht mehr.</span></span>
          </label>`
      : '<p class="text-[10px] text-slate-500 leading-snug pt-1">Was du nicht zuordnest, bleibt frei und erscheint bei der nächsten Session wieder.</p>');
  }
  const cnt = document.getElementById('s-route-count');
  if (cnt) cnt.textContent = total ? `${picked} von ${total}` : '';
  sessionQuickRoutesUpdate();
}
export function sessionActsSelectAll(on) {
  (sessionActCtx.candIds || []).forEach(id => { if (on) sessionActSel.add(id); else sessionActSel.delete(id); });
  renderSessionRouteList(false);
}
export function setSessionBackfillRest(on) { sessionActCtx.backfillRest = !!on; }
export function toggleSessionActs(idList, on) {
  String(idList).split(',').forEach(id => { if (on) sessionActSel.add(id); else sessionActSel.delete(id); });
  renderSessionRouteList(false);
}
// Nach dem Speichern: Auswahl übernehmen (neu zugeordnet bzw. bei Bearbeitung abgewählte wieder frei)
export async function assignSessionActivities(sessionId, dateIso = null) {
  if (sessionId == null) return;
  const sid = String(sessionId);
  const loose = new Set(sessionActCtx.loose?.ids || []);
  const toSet = routeActivities.filter(a => sessionActSel.has(a.id) && a.sessionId !== sid);
  const toClear = routeActivities.filter(a => a.sessionId === sid && !sessionActSel.has(a.id));
  toSet.forEach(a => { a.sessionId = sid; });
  toClear.forEach(a => { a.sessionId = null; });
  const rest = sessionActCtx.backfillRest
    ? routeActivities.filter(a => (sessionActCtx.candIds || []).includes(a.id) && !sessionActSel.has(a.id)) : [];
  sessionActCtx.backfillRest = false;   // gleich zurücksetzen (Speichern läuft ggf. im Hintergrund weiter)
  if (routeActsUseDb()) {
    const db = list => list.map(a => a.id).filter(id => !id.startsWith('loc-'));
    try {
      const setIds = db(toSet), clearIds = db(toClear);
      for (let i = 0; i < setIds.length; i += 200) await supabaseClient.from('route_activities').update({ session_id: sessionId }).in('id', setIds.slice(i, i + 200));
      for (let i = 0; i < clearIds.length; i += 200) await supabaseClient.from('route_activities').update({ session_id: null }).in('id', clearIds.slice(i, i + 200));
    } catch (err) { console.warn('route_activities:', err?.message || err); }
  }
  if (rest.length) await markActsBackfill(rest);
  if (dateIso && loose.size) await moveActsToDay(toSet.filter(a => loose.has(a.id)), dateIso);
  routeActsSaveLocal();
}
// ---- Lose Routen: eingetragen, aber in keiner Session (Frage auf der Startseite, 24.12.2026) ----
// Nur frühere Tage (heute klettert man vielleicht noch), höchstens 7 Tage zurück. Nachgetragene und importierte Einträge
// sowie reine Projekt-Markierungen zählen nicht. Neuester Tag zuerst: [{ day, gym, acts, groups }]
export const LOOSE_DAYS = 7;
// days = null: ohne Grenze (Liste „Routen ohne Session“)
export function looseActGroups(days = LOOSE_DAYS) {
  const today = todayLocalIso(), min = days == null ? '' : isoLocalDate(new Date(Date.parse(today + 'T12:00:00') - days * 864e5).toISOString());
  const run = loadActiveSession(), m = new Map();
  routeActivities.forEach(a => {
    if (a.sessionId || (a.origin || 'app') !== 'app' || a.kind === 'project') return;
    const day = actDay(a.at);
    if (!day || day >= today || day < min) return;
    const gym = routeByIdAny(a.routeId)?.gymName;
    if (!gym || !scales[gym]) return;
    if (run && run.gym === gym && Date.parse(a.at) >= run.startedAt) return;   // gehört zur laufenden Session
    const k = `${day}|${gym}`;
    if (!m.has(k)) m.set(k, { key: k, day, gym, acts: [] });
    m.get(k).acts.push(a);
  });
  return [...m.values()].map(g => ({ ...g, groups: routeActGroups(g.acts) })).sort((a, b) => b.day.localeCompare(a.day));
}
// Einträge auf einen anderen Tag legen, Uhrzeit bleibt (wie „Andere Session zuweisen“ auf der Karte)
export async function moveActsToDay(acts, dayIso) {
  const day = String(dayIso).slice(0, 10), [y, m, d] = day.split('-').map(Number);
  const list = acts.filter(a => actDay(a.at) && actDay(a.at) !== day);
  if (!y || !list.length) return;
  const byRoute = new Map();
  for (const a of list) {
    const prev = { at: a.at }, t = new Date(a.at);
    t.setFullYear(y, m - 1, d); a.at = t.toISOString();
    if (!byRoute.has(a.routeId)) byRoute.set(a.routeId, { acts: [], prev: [] });
    byRoute.get(a.routeId).acts.push(a); byRoute.get(a.routeId).prev.push(prev);
    if (routeActsUseDb() && !a.id.startsWith('loc-')) {
      const { error } = await supabaseClient.from('route_activities').update({ happened_at: a.at }).eq('id', a.id);
      if (error) console.warn('route_activities:', error.message);
    }
  }
  for (const [rid, x] of byRoute) await moveRouteStatusDates(rid, x.acts, x.prev);
}
// Einträge einer vorhandenen Session hinzufügen (deren übrige Routen bleiben); das Datum wandert mit. true = gespeichert
export async function addActsToSession(acts, sessionId) {
  const target = (sessions || []).find(s => String(s.id) === String(sessionId));
  if (!target || !acts.length) return false;
  if (routeActsUseDb()) {
    const ids = acts.map(a => a.id).filter(id => !id.startsWith('loc-'));
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabaseClient.from('route_activities').update({ session_id: target.id }).in('id', ids.slice(i, i + 200));
      if (error) { alert('Die Routen konnten nicht zugewiesen werden: ' + error.message); return false; }
    }
  }
  acts.forEach(a => { a.sessionId = String(target.id); });
  await moveActsToDay(acts, target.date);
  routeActsSaveLocal();
  return true;
}
// Einträge als nachgetragen markieren: keine Session mehr; ein Top vom selben Tag verliert sein Datum („Früher“)
export async function markActsBackfill(acts) {
  if (!acts.length) return;
  acts.forEach(a => { a.origin = 'backfill'; a.sessionId = null; });
  const db = acts.map(a => a.id).filter(id => !id.startsWith('loc-'));
  if (routeActsUseDb() && db.length) {
    try { for (let i = 0; i < db.length; i += 200) await supabaseClient.from('route_activities').update({ origin: 'backfill', session_id: null }).in('id', db.slice(i, i + 200)); }
    catch (err) { console.warn('route_activities:', err?.message || err); }
  }
  const tops = new Map();
  acts.filter(a => a.kind === 'top' || a.kind === 'flash').forEach(a => tops.set(a.routeId, a));
  for (const [rid, a] of tops) {
    const route = routeByIdAny(rid), i = route?.interaction;
    if (!i || !i.toppedAt || actDay(i.toppedAt) !== actDay(a.at)) continue;
    i.toppedAt = null;
    const x = routeExtras[rid];
    if (x && x.toppedAt) { x.toppedAt = null; saveRouteExtras(); }
    if (currentAuthUser) {
      try { const { error } = await supabaseClient.from('map_route_interactions').update({ topped_at: null }).eq('route_id', rid).eq('user_id', currentAuthUser.id); if (error) throw error; }
      catch (err) { console.warn('Durchstiegsdatum nicht entfernt:', err?.message || err); }
    }
  }
  routeActsSaveLocal();
}

// Session-Karte im Logbuch (Liste: renderEntries, gemischt mit den Einträgen):
// schlicht – Datum, Halle, Dauer und die bearbeiteten Routen mit Ergebnis
// Seit 25.12.2026 (Nutzer*in) nur noch die Routenpunkte mit Statuszeichen nebeneinander; Tippen öffnet die Routenkarte
// Reihenfolge (Nutzer*in 25.12.2026): Boulder vor Klettern, hohe Level zuerst, darin Flash, Top, Wiederholt, Versuch, Projekt; sonst nach Zeit
export const SESSION_PUNKT_ORDNUNG = ['flashed', 'topped', 'repeat', 'attempted', 'project'];
export function sessionPunktStatus(g) {
  const has = k => g.acts.some(a => a.kind === k);
  return has('flash') ? 'flashed' : has('top') ? 'topped' : has('project') ? 'project' : has('repeat') ? 'repeat' : 'attempted';
}
export function sessionPunktWert(r) {
  if (!routeIsClimb(r)) return routeGradeValue(r.gymName, r) || 0;
  const m = String(climbGradeIcon(r)).match(/(\d+)\s*([a-d]?)\s*([+-]?)/i);   // UIAA 7-, 7, 7+ und Französisch 6a, 6a+, 6b
  return (m ? +m[1] * 100 + (m[2] ? (m[2].toLowerCase().charCodeAt(0) - 96) * 10 : 0) + (m[3] === '+' ? 1 : m[3] === '-' ? -1 : 0) : 0);
}
export function sessionPunkteSortiert(groups) {
  return groups.map(g => ({ g, k: routeIsClimb(g.route) ? 1 : 0, w: sessionPunktWert(g.route), s: SESSION_PUNKT_ORDNUNG.indexOf(sessionPunktStatus(g)) }))
    .sort((a, b) => a.k - b.k || b.w - a.w || a.s - b.s).map(x => x.g);
}
export function sessionPunktHtml(g, st = sessionPunktStatus(g)) {
  const r = g.route, light = holdColorIsLight(r.holdColor), ink = light ? '#1c1c1e' : '#ffffff';
  const mark = st === 'repeat' ? '<span class="pin-status-mark psm-repeat" style="--c:#34d399" aria-hidden="true">🔁</span>' : pinStatusMarkHtml(st);
  const grade = routeIsClimb(r) ? climbGradeIcon(r) : String(r.grade || '?').replace(/^Level\s*/i, '').replace(/^L\b/i, '');
  const text = [ownProjectName(r) || routeLabel(r), window.t(st === 'repeat' ? 'Wiederholt' : PIN_STATUS_MARKS[st].label), r.archivedAt ? window.t('abgebaut') : ''].filter(Boolean).join(' · ');
  const canOpen = !r.archivedAt && mapRoutes.some(m => String(m.id) === String(r.id)), tag = canOpen ? 'button' : 'span';
  return `<${tag} ${canOpen ? `type="button" data-on-click="openMapInteractionModal(${jsAttrArg(String(r.id))})"` : 'role="img"'} class="lb-punkt${canOpen ? '' : ' weg'}" title="${escapeHtmlText(text)}" aria-label="${escapeHtmlText(text)}"><span class="home-punkt gross" style="background:${holdColorBg(r.holdColor)};border-color:${ink};color:${ink}${grade.length > 2 ? ';font-size:10px' : ''}">${escapeHtmlText(grade)}</span>${mark}</${tag}>`;
}
// Höchstens zwei Reihen (Nutzer*in 25.12.2026), der letzte Platz ist dann „+ n“; aufgeklappt alle mit „−“ am Ende
export const sessionPunkteOffen = new Set();
export function sessionPunkteHtml(groups, id) {
  const alle = sessionPunkteSortiert(groups), platz = 2 * Math.floor((Math.min(416, window.innerWidth) - 66 + 10) / 44);   // Leiste höchstens 26rem breit, darin Kasten; Punkt 44 px
  if (alle.length <= platz) return alle.map(g => sessionPunktHtml(g)).join('');
  const offen = sessionPunkteOffen.has(id), rest = alle.length - platz + 1;
  const text = offen ? 'Weniger anzeigen' : 'Alle Routen anzeigen';
  return (offen ? alle : alle.slice(0, platz - 1)).map(g => sessionPunktHtml(g)).join('')
    + `<button type="button" data-on-click="sessionPunkteUmschalten('${id}')" class="lb-punkt" title="${text}" aria-label="${text}" aria-expanded="${offen}"><span class="home-punkt gross mehr-punkt">${offen ? '−' : '+' + rest}</span></button>`;
}
export function sessionPunkteUmschalten(id) {
  if (!sessionPunkteOffen.delete(id)) sessionPunkteOffen.add(id);
  renderEntries();
}
export function sessionCardHtml(s) {
  const id = escapeHtmlText(String(s.id));
  const groups = routeActGroups(routeActivities.filter(a => a.sessionId === String(s.id)));
  const d = new Date(`${String(s.date).slice(0, 10)}T12:00:00`);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const dateTxt = Number.isFinite(d.getTime())
    ? d.toLocaleDateString(uiLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', ...(sameYear ? {} : { year: 'numeric' }) }) : (s.date || '');
  const climb = sessionDisciplines(s).includes('climb');
  const dur = parseInt(s.durationMinutes, 10) || 0;
  // Werte wie in der Statistik: Flash zählt zu den Tops
  const st = groups.map(sessionPunktStatus), flashes = st.filter(x => x === 'flashed').length;
  const tops = flashes + st.filter(x => x === 'topped' || x === 'repeat').length;
  const wert = (label, z, farbe) => `<span class="lb-wert"${farbe ? ` style="--w:${farbe}"` : ''}><b>${z}</b><small>${label}</small></span>`;
  const mehrereHallen = new Set(sessions.map(x => x.gym).filter(Boolean)).size > 1;
  const zeit = s.time ? `${String(s.time).slice(0, 5)} Uhr` : '';
  return `
        <article class="kasten-flaeche lb-session">
          <div class="flex items-start gap-1">
            <div class="flex-1 min-w-0">
              <h4 class="lb-datum">${escapeHtmlText(dateTxt)}</h4>
              <p class="lb-sub">${[zeit, climb ? 'Klettern' : ''].filter(Boolean).map(x => `<span>${escapeHtmlText(x)}</span>`).concat(mehrereHallen || !zeit ? [`<span data-i18n-skip>${escapeHtmlText(s.gym || 'Session')}</span>`] : []).join(' · ')}</p>
            </div>
            ${gravityBadgeHtml(s.rating)}
            ${groups.length && scales[s.gym] ? `<button type="button" data-on-click="openSessionOnMap('${id}')" class="rund-knopf" title="Auf der Karte" aria-label="Auf der Karte">🗺️</button>` : ''}
            <details class="punkt-menue">
              <summary title="Mehr" aria-label="Bearbeiten oder löschen">⋯</summary>
              <div><button type="button" data-on-click="openSessionModal('${id}')">Bearbeiten</button>
                <button type="button" data-on-click="deleteSession('${id}')" class="text-red-400">Löschen</button></div>
            </details>
          </div>
          <div class="lb-werte">${groups.length ? wert('Tops', tops, 'var(--geschafft)') + wert(flashes === 1 ? 'Flash' : 'Flashes', flashes, 'rgb(var(--gold))') : ''}${dur ? wert('Dauer', `${Math.floor(dur / 60)}:${String(dur % 60).padStart(2, '0')} h`) : ''}</div>
          ${groups.length ? `<div class="lb-punkte">${sessionPunkteHtml(groups, id)}</div>` : '<p class="text-xs text-slate-400">Keine Routen zugeordnet.</p>'}
          ${s.comment ? `<p class="text-sm text-slate-300 break-words">„${escapeHtmlText(s.comment)}“</p>` : ''}
        </article>
      `;
}
// ---- Vergangene Session auf der Hallenkarte ----
// Session-Routen bekommen eine kleine Plakette (Flash, Top + Versuche, Projekt, Wiederholt, Versuche), alle übrigen
// Routen bleiben als Orientierung sichtbar, aber ausgegraut. Abgebaute Routen (Statistik-Archiv) erscheinen leicht
// transparent an ihrer alten Stelle. Reine Ansicht: Eintragen und Bauen sind solange aus.
export function mapSessionGroups() {
  if (!mapSessionView) return [];
  return routeActGroups(routeActivities.filter(a => a.sessionId === mapSessionView.id))
    .filter(g => g.route.gymName === mapSessionView.gym && Number.isFinite(Number(g.route.posX)) && Number.isFinite(Number(g.route.posY)));
}
export function sessionDateLabel(s, withTime = true) {
  const d = new Date(`${String(s.date).slice(0, 10)}T12:00:00`);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const txt = Number.isFinite(d.getTime())
    ? d.toLocaleDateString(uiLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', ...(sameYear ? {} : { year: 'numeric' }) }) : String(s.date || '');
  return txt + (withTime && s.time ? ` · ${String(s.time).slice(0, 5)} Uhr` : '');
}
export function openSessionOnMap(id) {
  closeLogbook();
  startMapSessionView(id);
}
export function startMapSessionView(id) {
  const s = (sessions || []).find(x => String(x.id) === String(id));
  if (!s) return;
  if (!scales[s.gym]) { alert('Die Halle dieser Session gibt es in deinen Hallenprofilen nicht mehr.'); return; }
  const day = String(s.date).slice(0, 10);
  const end = Date.parse(`${day}T23:59:59`);
  if (SOC.view) socEndView(true);
  if (mapHeatView) endMapHeatView(true);
  assignMapSessionView({ id: String(s.id), gym: s.gym, end: Number.isFinite(end) ? end : Date.now() });
  const groups = mapSessionGroups();
  if (!groups.length) { assignMapSessionView(null); alert('Dieser Session sind keine Routen aus der Hallenkarte zugeordnet.'); return; }
  assignMapSessionDetailId(null);
  mapSelectedRoutes.clear();
  assignMapHighlightRouteId(null);
  assignMapEditMode(false);
  // Ebene mit Session-Routen zeigen, falls die aktive keine hat
  const cur = activeMapLevel(s.gym);
  if (!groups.some(g => routeLevel(g.route) === cur)) {
    mapActiveLevels[s.gym] = routeLevel(groups[0].route);
    saveStorage('boulder_map_levels', mapActiveLevels);
  }
  if (currentTab !== 'map' || getMapGymName() !== s.gym) onbGoToGym(s.gym);
  else { closeMapPopovers(); resetMapZoom(); renderMapView(); }
  updateMapOnboarding();
  renderMapSessionFilter();
  setTimeout(fitMapSessionRoutes, 320);
}
export function endMapSessionView(skipRender) {
  if (!mapSessionView) return;
  assignMapSessionView(null);
  assignMapSessionDetailId(null);
  updateMapSessionViewUI();
  updateMapOnboarding();
  renderMapSessionFilter();
  if (!skipRender) { const g = getMapGymName(); if (g) renderMapPins(g); }
}
export function toggleMapSessionFromFilter(id) {
  if (mapSessionView && mapSessionView.id === String(id)) { endMapSessionView(); return; }
  toggleMapFilterDrawer();
  startMapSessionView(id);
}

// Plakette: das Wichtigste der Session an dieser Route
export function sessionPinBadgeHtml(acts) {
  const has = k => acts.find(a => a.kind === k);
  const tries = acts.reduce((sum, a) => sum + (a.attempts || 0), 0);
  const t = has('top');
  let txt, cls;
  if (has('flash')) { txt = '⚡'; cls = 'text-amber-300'; }
  else if (t) { const n = t.total || tries; txt = '🏆' + (n > 1 ? `<span>${n}</span>` : ''); cls = 'text-emerald-400'; }
  else if (has('project')) { txt = '🎯' + (tries ? `<span>${tries}</span>` : ''); cls = 'proj-farbe'; }
  else if (has('repeat')) { const n = acts.filter(a => a.kind === 'repeat').length; txt = '🔁' + (n > 1 ? `<span>${n}</span>` : ''); cls = 'text-emerald-400'; }
  else { txt = `${tries}×`; cls = 'text-slate-200'; }
  return `<span class="sess-pin-badge ${cls} bg-slate-900" style="position:absolute;top:-9px;right:-15px;display:flex;align-items:center;gap:1px;height:15px;padding:0 4px;border-radius:9999px;border:1px solid currentColor;font-size:9px;font-weight:700;line-height:1;white-space:nowrap;pointer-events:none;box-shadow:0 1px 3px rgba(0,0,0,.5)">${txt}</span>`;
}
export function mapSessionPinEl(route, detailed, opt) {
  const pin = document.createElement('div');
  const colorHex = holdColorBg(route.holdColor), isLight = holdColorIsLight(route.holdColor);
  pinOrt(pin, route.posX, route.posY);
  pin.style.background = colorHex;
  pin.dataset.routeId = route.id;
  pin.style.transform = 'scale(calc(var(--pin-s, 1) * var(--pin-f, 1)))';
  if (detailed) {
    pin.className = 'absolute w-7 h-7 -ml-3.5 -mt-3.5 rounded-full flex items-center justify-center font-bold text-[10px]';
    if (routeIsClimb(route)) pin.className = pin.className.replace('rounded-full', 'rounded-lg');
    pin.style.color = isLight ? '#1c1c1e' : '#ffffff';
    const g = route.grade ? String(route.grade).replace(/^Level\s*/i, '').replace(/^L\b/i, '') : '';
    pin.textContent = g;
    if (g.length > 3) pin.style.fontSize = '8px';
  } else {
    pin.className = 'absolute rounded-full';
    Object.assign(pin.style, { width: '5px', height: '5px', marginLeft: '-2.5px', marginTop: '-2.5px' });
  }
  if (!opt.acts) {   // übrige Route: ausgegraut, nicht antippbar; nach der Session gesetzte noch blasser
    pin.style.filter = 'grayscale(1)';
    pin.style.opacity = opt.later ? '0.12' : '0.28';
    pin.style.pointerEvents = 'none';
    pin.style.boxShadow = 'none';
    return pin;
  }
  pin.classList.add('cursor-pointer', 'pointer-events-auto', 'pin-fest');   // bleibt immer groß: kein Übergang
  const sel = mapSessionDetailId === String(route.id);
  pin.style.boxShadow = sel ? '0 0 0 2px #fff, 0 0 0 5px rgb(var(--ac-500)), 0 3px 10px rgba(0,0,0,0.55)' : '0 0 0 2px rgba(255,255,255,.9), 0 3px 8px rgba(0,0,0,0.55)';
  pin.style.zIndex = sel ? '6' : '4';
  if (opt.gone) pin.style.opacity = '0.55';   // abgebaut: leicht transparent an der alten Stelle
  pin.insertAdjacentHTML('beforeend', sessionPinBadgeHtml(opt.acts));
  pin.title = `${climbGradeWithScale(route)} (${holdColorLabel(route.holdColor)})`;
  pin.onclick = e => {
    e.stopPropagation();
    if (mapGestureMoved) { assignMapGestureMoved(false); return; }
    showMapSessionDetail(String(route.id));
  };
  return pin;
}
export function renderMapSessionPins(gymName, layer) {
  const groups = mapSessionGroups();
  const ids = new Set(groups.map(g => String(g.route.id)));
  updateMapLevelCounts(groups.map(g => g.route));
  const cur = activeMapLevel(gymName);
  const isDetailed = mapPinsDetailed();
  assignMapLastDetailed(isDetailed);
  applyPinSizeVar(isDetailed);
  const end = mapSessionView.end;
  mapRoutes.filter(r => r.gymName === gymName && !ids.has(String(r.id)) && !routeHiddenBySectorStatus(r, gymName) && routeLevel(r) === cur)
    .forEach(r => layer.appendChild(mapSessionPinEl(r, isDetailed, { later: routeHangStartTs(r) > end })));
  const here = groups.filter(g => routeLevel(g.route) === cur);
  here.forEach(g => layer.appendChild(mapSessionPinEl(g.route, true, { acts: g.acts, gone: !mapRoutes.some(m => String(m.id) === String(g.route.id)) })));
  updateMapRouteList(here.map(g => g.route).filter(r => mapRoutes.some(m => String(m.id) === String(r.id))));
  updateMapSelectionUI();
  updateMapPinTapMode();
  updateMapSessionViewUI();
}
// Ausschnitt so wählen, dass alle Session-Routen der Ebene zwischen Leiste und Knöpfen zu sehen sind
export function fitMapSessionRoutes() {
  if (!mapSessionView || currentTab !== 'map') return;
  const cur = activeMapLevel(mapSessionView.gym);
  fitMapPoints(mapSessionGroups().filter(g => routeLevel(g.route) === cur).map(g => [Number(g.route.posX), Number(g.route.posY)]), 140, 150);
}
// Karte so zoomen, dass alle Punkte (Karten-Prozent) zwischen den Leisten oben und unten liegen
export function fitMapPoints(pts, topPad, botPad, min = 1) {
  const c = mapEl('map-container');
  const { w: Sw, h: Sh } = mapStageSize;
  if (!pts.length || !c || !c.offsetWidth || !Sw || !Sh) return;
  const o = pts.map(p => mapOrt(p[0], p[1])), xs = o.map(p => p[0]), ys = o.map(p => p[1]);
  const toL = (x, y) => [mapView.x + x / 100 * Sw * mapView.k + c.clientLeft, mapView.y + y / 100 * Sh * mapView.k + c.clientTop];
  const [x0, y0] = toL(Math.min(...xs), Math.min(...ys));
  const [x1, y1] = toL(Math.max(...xs), Math.max(...ys));
  const A = getVisibleArea();
  const leftPad = 44, rightPad = 44;   // Leiste oben, Knöpfe unten, Plaketten rechts
  const availW = Math.max(120, A.w - leftPad - rightPad), availH = Math.max(120, A.h - topPad - botPad);
  const fit = Math.min(availW / Math.max(1, x1 - x0), availH / Math.max(1, y1 - y0));
  const s2 = Math.min(MAP_WIN_MAX, 3.5, Math.max(min, fit));
  const base = getWinBase();
  assignMapFocusedSectorId(null);
  animateWin(s2, leftPad + availW / 2 - base.x - s2 * (x0 + x1) / 2, topPad + availH / 2 - base.y - s2 * (y0 + y1) / 2);
}

// Leiste oben (welche Session, ✕) – der Stift zum Bearbeiten ist solange ausgeblendet
// ---- Nachtragen-Modus (23.12.2026): alles, was man in der Hallenkarte einträgt, zählt als „früher geschafft“ ----
// Start nach dem Community-Beitritt oder über das Session-Popover (⏱); Band oben auf der Karte, endet mit „Fertig“,
// beim Hallenwechsel oder beim Verlassen der Karte. Kein dauerhafter Knopf.
export let mapBackfill = null;   // { gym } oder null
export function mapBackfillOn(gym) { return !!mapBackfill && mapBackfill.gym === gym; }
export function startMapBackfill() {
  const gym = getMapGymName();
  if (!gym) return;
  if (mapSessionView) endMapSessionView(true);
  mapBackfill = { gym };
  closeMapPopovers();
  updateMapBackfillUI();
}
export function endMapBackfill() { mapBackfill = null; updateMapBackfillUI(); }
export function updateMapBackfillUI(tab) {
  const bar = document.getElementById('map-backfill-bar');
  if (!bar) return;
  if (mapBackfill && ((tab || currentTab) !== 'map' || mapBackfill.gym !== getMapGymName())) mapBackfill = null;
  const show = !!mapBackfill && !builderActive;
  bar.classList.toggle('hidden', !show);
  bar.classList.toggle('flex', show);
  bar.innerHTML = show ? `<div class="pointer-events-auto flex items-center gap-2.5 max-w-full rounded-2xl border border-slate-400/60 bg-slate-800 pl-3.5 pr-1.5 py-1.5 shadow-xl">
          <span class="text-slate-300 flex-shrink-0">🕘</span>
          <span class="min-w-0 flex flex-col leading-tight">
            <span class="text-xs font-bold text-slate-100 truncate">Nachtragen</span>
            <span class="text-[10px] text-slate-400 truncate">Ohne Datum und Session</span>
          </span>
          <button type="button" data-on-click="endMapBackfill()" class="h-8 px-3 flex-shrink-0 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold">Fertig</button>
        </div>` : '';
}
export function updateMapSessionViewUI(tab) {
  updateMapBackfillUI(tab);
  const bar = document.getElementById('map-session-bar');
  if (!bar) return;
  const v = mapSessionView;
  const show = !!v && (tab || currentTab) === 'map' && !builderActive;
  bar.classList.toggle('hidden', !show);
  bar.classList.toggle('flex', show);
  const edit = document.getElementById('map-fab-edit-btn');
  if (edit) edit.style.display = v ? 'none' : '';
  mapEl('map-container')?.classList.toggle('map-session-view', !!v);
  if (!show) { bar.innerHTML = ''; renderMapSessionDetail(tab); return; }
  const s = (sessions || []).find(x => String(x.id) === v.id);
  if (!s) { endMapSessionView(); return; }
  const groups = mapSessionGroups();
  const cur = activeMapLevel(v.gym);
  const other = groups.filter(g => routeLevel(g.route) !== cur).length;
  const info = [`${groups.length} ${groups.length === 1 ? 'Route' : 'Routen'}`, other ? `${other} ${other === 1 ? 'auf anderer Ebene' : 'auf anderen Ebenen'}` : ''].filter(Boolean).join(' · ');
  bar.innerHTML = `<div class="pointer-events-auto flex items-center gap-2.5 max-w-full rounded-2xl border border-emerald-500/50 bg-slate-800 pl-3.5 pr-1.5 py-1.5 shadow-xl">
          <span class="text-emerald-400 flex-shrink-0">📅</span>
          <span class="min-w-0 flex flex-col leading-tight">
            <span class="text-xs font-bold text-slate-100 truncate">${escapeHtmlText(sessionDateLabel(s, false))}</span>
            <span class="text-[10px] text-slate-400 truncate">${escapeHtmlText(info)}</span>
          </span>
          <button type="button" data-on-click="endMapSessionView()" class="w-8 h-8 flex-shrink-0 rounded-full bg-slate-700 hover:bg-slate-600 text-slate-300 text-sm font-bold" title="Session-Ansicht schließen" aria-label="Session-Ansicht schließen">✕</button>
        </div>`;
  renderMapSessionDetail(tab);
}

// Details zur angetippten Route: Ergebnis und was wann eingetragen wurde
export function showMapSessionDetail(id) {
  mapSessMoveOpen = false;
  assignMapSessionDetailId(id ? String(id) : null);
  const g = getMapGymName();
  if (g) renderMapPins(g); else renderMapSessionDetail();
}
export function routeActLabel(a) {
  if (a.kind === 'flash') return '⚡ Flash';
  if (a.kind === 'top') return '🏆 Top';
  if (a.kind === 'project') return '🎯 Neues Projekt';
  if (a.kind === 'repeat') return '🔁 Wiederholt';
  const n = a.attempts || 0;
  return `${n} ${n === 1 ? 'Versuch' : 'Versuche'}`;
}
export function renderMapSessionDetail(tab) {
  const box = document.getElementById('map-session-detail');
  if (!box) return;
  const g = mapSessionView && mapSessionDetailId ? mapSessionGroups().find(x => String(x.route.id) === mapSessionDetailId) : null;
  const show = !!g && (tab || currentTab) === 'map' && !builderActive;
  box.classList.toggle('hidden', !show);
  if (!show) { box.innerHTML = ''; return; }
  const gone = !mapRoutes.some(m => String(m.id) === mapSessionDetailId);
  const lines = g.acts.map(a => `<li class="flex items-center justify-between gap-2"><span>${routeActLabel(a)}</span><span class="text-slate-500 tabular-nums">${fmtClock(Date.parse(a.at))} Uhr</span></li>`).join('');
  box.innerHTML = `<div class="rounded-2xl border border-slate-600 bg-slate-800 p-2.5 shadow-2xl space-y-2">
          <div class="flex items-center gap-2">
            <div class="flex-1 min-w-0">${sessionRouteRowHtml(g.route, routeActResultHtml(g.acts), false)}</div>
            <button type="button" data-on-click="showMapSessionDetail(null)" class="w-8 h-8 flex-shrink-0 rounded-full bg-slate-700 hover:bg-slate-600 text-slate-300 text-sm font-bold" title="Schließen" aria-label="Schließen">✕</button>
          </div>
          <ul class="space-y-0.5 text-[11px] text-slate-300 px-1.5">${lines}</ul>
          ${gone ? '<p class="text-[10px] text-slate-500 px-1.5">Diese Route hängt nicht mehr.</p>' : ''}
          ${mapSessMoveHtml()}
        </div>`;
}

// ---- Route einer anderen Session zuweisen (22.12.2026, Wunsch Nutzer*in) ----
// Häufiger Fall: in der laufenden Session eine Route nachgetragen, die eigentlich in einer früheren probiert wurde. In der
// Session-Ansicht verschiebt „Andere Session“ alle Einträge dieser Route aus der angezeigten Session in eine andere Session
// derselben Halle (Auswahl mit Wochentag + Datum, neueste zuerst). Das Datum wandert mit (Tag der Ziel-Session, Uhrzeit bleibt).
export let mapSessMoveOpen = false;
export function mapSessMoveTargets() {
  if (!mapSessionView) return [];
  return (sessions || []).filter(s => s.gym === mapSessionView.gym && String(s.id) !== mapSessionView.id)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.time || '').localeCompare(String(a.time || '')));
}
export function mapSessMoveHtml() {
  const targets = mapSessMoveTargets();
  if (!targets.length) return '';
  if (!mapSessMoveOpen) return `<button type="button" data-on-click="toggleMapSessMove()" class="w-full flex items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/50 hover:bg-slate-700/50 py-1.5 text-[11px] font-semibold text-slate-300 transition">⇅ Andere Session zuweisen</button>`;
  const longLabel = s => {
    const d = new Date(`${String(s.date).slice(0, 10)}T12:00:00`);
    const sameYear = d.getFullYear() === new Date().getFullYear();
    const txt = Number.isFinite(d.getTime()) ? d.toLocaleDateString(uiLocale(), { weekday: 'long', day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) }) : String(s.date || '');
    return txt + (s.time ? ` · ${String(s.time).slice(0, 5)} Uhr` : '');
  };
  const count = s => routeActGroups(routeActivities.filter(a => a.sessionId === String(s.id))).length;
  return `<div class="space-y-1.5 border-t border-slate-700 pt-2">
          <div class="flex items-center justify-between px-1"><span class="text-[11px] font-bold text-slate-200">Welcher Session zuweisen?</span>
            <button type="button" data-on-click="toggleMapSessMove()" class="text-[11px] text-slate-400 hover:text-slate-200">Abbrechen</button></div>
          <div class="max-h-48 overflow-y-auto space-y-1 pr-0.5">${targets.map(s => { const n = count(s); return `<button type="button" data-on-click="moveMapSessionRoute(${jsAttrArg(String(s.id))})"
              class="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-900 hover:border-emerald-500 px-2.5 py-1.5 text-left transition">
              <span class="text-xs font-semibold text-slate-200">${escapeHtmlText(longLabel(s))}</span>
              <span class="text-[10px] text-slate-500 flex-shrink-0">${n ? `${n} ${n === 1 ? 'Route' : 'Routen'}` : 'keine Routen'}</span></button>`; }).join('')}</div>
        </div>`;
}
// Top-, Projekt- und Wiederholungsdatum an der Route mitziehen, wenn sie zu einem verschobenen Eintrag gehören (gleicher Tag)
export async function moveRouteStatusDates(rid, acts, prev) {
  const route = routeByIdAny(rid); const i = route?.interaction; if (!i) return;
  const x = routeExtras[String(rid)];
  const patch = {}, map = { toppedAt: ['top', 'flash'], projectAt: ['project'], repeatedAt: ['repeat'] };
  const col = { toppedAt: 'topped_at', projectAt: 'project_started_at', repeatedAt: 'repeated_at' };
  Object.entries(map).forEach(([field, kinds]) => {
    const k = acts.findIndex(a => kinds.includes(a.kind));
    if (k < 0 || !i[field] || actDay(i[field]) !== actDay(prev[k].at)) return;
    i[field] = acts[k].at; patch[col[field]] = acts[k].at;
    if (x && x[field]) x[field] = acts[k].at;
  });
  if (!Object.keys(patch).length) return;
  if (x) saveRouteExtras();
  if (currentAuthUser) {
    try { const { error } = await supabaseClient.from('map_route_interactions').update(patch).eq('route_id', rid).eq('user_id', currentAuthUser.id); if (error) throw error; }
    catch (err) { console.warn('Statusdatum nicht verschoben:', err?.message || err); }
  }
}
export function toggleMapSessMove() { mapSessMoveOpen = !mapSessMoveOpen; renderMapSessionDetail(); }
export async function moveMapSessionRoute(targetId) {
  if (!mapSessionView || !mapSessionDetailId) return;
  const target = (sessions || []).find(s => String(s.id) === String(targetId));
  if (!target) return;
  const from = mapSessionView.id, rid = mapSessionDetailId;
  const acts = routeActivities.filter(a => a.sessionId === from && a.routeId === rid);
  if (!acts.length) return;
  // Datum wandert mit (22.12.2026): Einträge bekommen den Tag der Ziel-Session, die Uhrzeit bleibt (Reihenfolge stimmt so weiter)
  const day = String(target.date).slice(0, 10);
  const shiftIso = iso => {
    const d = new Date(iso); const [y, m, dd] = day.split('-').map(Number);
    if (!Number.isFinite(d.getTime()) || !y) return iso;
    d.setFullYear(y, m - 1, dd); return d.toISOString();
  };
  const prev = acts.map(a => ({ sessionId: a.sessionId, at: a.at }));
  acts.forEach(a => { a.sessionId = String(target.id); a.at = shiftIso(a.at); });
  if (routeActsUseDb()) {
    try {
      for (const a of acts.filter(x => !x.id.startsWith('loc-'))) {
        const { error } = await supabaseClient.from('route_activities').update({ session_id: target.id, happened_at: a.at }).eq('id', a.id);
        if (error) throw error;
      }
    } catch (err) {
      acts.forEach((a, i) => { a.sessionId = prev[i].sessionId; a.at = prev[i].at; });
      alert('Die Route konnte nicht verschoben werden: ' + (err?.message || err));
      return;
    }
  }
  routeActsSaveLocal();
  await moveRouteStatusDates(rid, acts, prev);
  mapSessMoveOpen = false;
  assignMapSessionDetailId(null);
  if (typeof showAppToast === 'function') showAppToast(`Route der Session vom ${sessionDateLabel(target, false)} zugewiesen.`);
  renderEntries();
  if (!mapSessionGroups().length) { endMapSessionView(); renderMapSessionDetail(); return; }
  renderMapSessionFilter();
  const g = getMapGymName(); if (g) renderMapPins(g); else renderMapSessionDetail();
}

// Filter „Meine Sessions“: Sessions dieser Halle mit Routen aus der Hallenkarte, neueste zuerst
export function renderMapSessionFilter() {
  const box = document.getElementById('flt-session-list');
  const cnt = document.getElementById('flt-session-count');
  if (cnt) cnt.textContent = mapSessionView ? '1 aktiv' : '';
  if (!box) return;
  const gym = getMapGymName();
  const list = (sessions || []).filter(s => s.gym === gym)
    .map(s => ({ s, n: routeActGroups(routeActivities.filter(a => a.sessionId === String(s.id))).length }))
    .filter(x => x.n)
    .sort((a, b) => String(b.s.date).localeCompare(String(a.s.date)) || String(b.s.time || '').localeCompare(String(a.s.time || '')));
  if (!list.length) { box.innerHTML = '<p class="px-0.5 text-[11px] text-slate-500">In dieser Halle gibt es noch keine Session mit Routen aus der Hallenkarte.</p>'; return; }
  box.innerHTML = list.map(({ s, n }) => {
    const on = !!mapSessionView && mapSessionView.id === String(s.id);
    return `<button type="button" data-on-click="toggleMapSessionFromFilter(${jsAttrArg(String(s.id))})" aria-pressed="${on}"
            class="w-full flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left transition ${on ? 'border-emerald-500 bg-emerald-500/15' : 'border-slate-700 bg-slate-800 hover:border-slate-500'}">
            <span class="text-xs font-semibold text-slate-200">${escapeHtmlText(sessionDateLabel(s))}</span>
            <span class="text-[10px] text-slate-500 flex-shrink-0">${n} ${n === 1 ? 'Route' : 'Routen'}</span>
          </button>`;
  }).join('');
}

// ---- Session in der Hallenkarte (im Popover des Timer-Knopfs) ----
// Die laufende Zeit steht nur im geöffneten Popover – auf der Karte selbst zeigt ein Punkt am Knopf die Session an.
export function activeSessionCovers(route) {
  const a = loadActiveSession();
  return !!(a && !a.endedAt && a.gym && route && route.gymName === a.gym);
}
export function renderMapSessionBox() {
  const box = document.getElementById('map-session-box');
  if (!box) return;
  const a = loadActiveSession();
  const btn = 'flex-1 font-semibold px-3 py-2 rounded-lg text-xs transition';
  if (!a) {
    const gym = getMapGymName();
    box.innerHTML = `
          <div class="flex items-center justify-between gap-2">
            <label class="block text-[10px] text-slate-400 uppercase font-semibold">Session starten</label>
            <span class="text-[10px] text-slate-500 truncate">${escapeHtmlText(gym || '')}</span>
          </div>
          <div class="flex gap-2">
            <input type="time" id="map-session-time" value="${fmtClock(Date.now())}" class="min-w-0 flex-1 bg-slate-900 border border-slate-700 rounded-lg p-2 text-sm text-slate-100">
            <button type="button" data-on-click="startMapSession()" ${gym ? '' : 'disabled'} class="bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold px-4 py-2 rounded-lg text-sm transition">⏵ Starten</button>
          </div>
          ${gym && !mapBackfillOn(gym) ? `<button type="button" data-on-click="startMapBackfill()" class="w-full text-left text-[11px] text-slate-400 hover:text-slate-200 pt-1">🕘 Alte Routen nachtragen</button>` : ''}${quickToggleHtml()}`;
    return;
  }
  const paused = !!a.pausedAt;
  box.innerHTML = `
        <div class="flex items-center justify-between gap-2">
          <label class="block text-[10px] text-slate-400 uppercase font-semibold">${a.endedAt ? 'Session beendet' : paused ? 'Session pausiert' : 'Session läuft'}</label>
          <span class="text-[10px] text-slate-500 truncate">${escapeHtmlText(a.gym || '')} · seit ${fmtClock(a.startedAt)} Uhr</span>
        </div>
        <div data-as-elapsed data-i18n-skip class="text-3xl font-mono font-bold text-center ${paused ? 'text-slate-400' : 'text-emerald-300'}">${fmtElapsed(activeSessionMs(a))}</div>
        ${a.endedAt ? '<p class="text-[10px] text-slate-500 leading-snug">Nach 6 Stunden endet eine Session automatisch. Speichere sie jetzt.</p>' : ''}
        <div class="flex gap-2">
          ${a.endedAt ? '' : `<button type="button" data-on-click="toggleActiveSessionPause()" class="${btn} bg-slate-700 hover:bg-slate-600 text-slate-200">${paused ? '⏵ Fortsetzen' : '⏸ Pausieren'}</button>`}
          <button type="button" data-on-click="endActiveSession()" class="${btn} bg-emerald-600 hover:bg-emerald-500 text-white font-bold">${a.endedAt ? 'Speichern' : '⏹ Beenden'}</button>
        </div>${quickToggleHtml()}`;
}
export async function startMapSession() {
  const gym = getMapGymName();
  if (!gym) return;
  await beginActiveSession(gym, document.getElementById('map-session-time')?.value);
}

// ---- Lange Sessions: nach 3 Std. nachfragen, dann alle 2 Std.; nach 6 Std. endet die Session immer ----
// Im Browser gibt es keine zuverlässigen Erinnerungen bei geschlossener App: Die Rückfrage kommt, sobald die App
// offen ist; mit erlaubten Benachrichtigungen zusätzlich als Systemmeldung, solange die App im Hintergrund läuft.
export const SESSION_ASK_FIRST_MS = 3 * 3600000, SESSION_ASK_EVERY_MS = 2 * 3600000, SESSION_MAX_MS = 6 * 3600000;
export let sessionWatchBusy = false;
export function askSessionNotifications() {
  try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); } catch (e) { /* nicht unterstützt */ }
}
export function notifySession(title, body) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    title = window.t ? window.t(title) : title; body = window.t ? window.t(body) : body;
    const o = { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'boulderlytics-session' };
    if (navigator.serviceWorker?.controller) navigator.serviceWorker.ready.then(r => r.showNotification(title, o)).catch(() => {});
    else new Notification(title, o);
  } catch (e) { /* nicht kritisch */ }
}
export async function sessionWatchdog() {
  const a = loadActiveSession();
  if (!a || a.endedAt || sessionWatchBusy) return;
  const now = Date.now(), wall = now - a.startedAt;
  if (wall >= SESSION_MAX_MS) {
    const end = a.startedAt + SESSION_MAX_MS;
    if (!a.pausedAt || a.pausedAt > end) a.pausedAt = end;
    a.endedAt = end;
    saveActiveSession(a);
    notifySession('Session beendet', 'Deine Session lief 6 Stunden und wurde beendet. Öffne die App, um sie zu speichern.');
    if (document.visibilityState === 'visible') endActiveSession();
    return;
  }
  const due = a.nextAskAt || (a.startedAt + SESSION_ASK_FIRST_MS);
  if (now < due) return;
  const hours = Math.floor(wall / 3600000);
  if (document.visibilityState !== 'visible') {
    if (a.notifiedFor !== due) { a.notifiedFor = due; saveActiveSession(a); notifySession('Läuft deine Session noch?', `Sie läuft seit ${hours} Stunden. Tippe hier, um sie weiterlaufen zu lassen oder zu beenden.`); }
    return;
  }
  sessionWatchBusy = true;
  try {
    const keep = await uiConfirm(`Läuft deine Session noch?\n\nSie läuft seit ${hours} Stunden${a.gym ? ` (${a.gym})` : ''}. Nach 6 Stunden endet sie automatisch.`,
      { ok: 'Weiterlaufen lassen', cancel: 'Beenden', sticky: true });
    const cur = loadActiveSession();
    if (!cur || cur.startedAt !== a.startedAt || cur.endedAt) return;
    if (keep) { cur.nextAskAt = due + SESSION_ASK_EVERY_MS; saveActiveSession(cur); }
    else endActiveSession();
  } finally { sessionWatchBusy = false; }
}
setInterval(sessionWatchdog, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sessionWatchdog(); });
setTimeout(() => { routeActsImportGuest(); sessionWatchdog(); }, 4000);

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
export function setGvKey(on) { gvKey = on; }
