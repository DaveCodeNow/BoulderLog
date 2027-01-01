/* Boulderlytics – Hallenbetrieb: Hallenplan, Aufträge, Vorlagen, Wunschliste, Sektorstatus.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './partnerhallen.js'; // Ladereihenfolge: dieses Modul läuft direkt nach partnerhallen.js
import { supabaseClient } from './supabase-start.js';
import { findRouteSector } from './helfer.js';
import { PLAN_ENTRY_COLUMNS, PLAN_MONTHS_AHEAD, SECTOR_NEW_DAYS, assignPartnerOps, assignPartnerPlanEditingId,
  assignPartnerPlanMonthOffset, assignPartnerPlanSelectedDay, assignPartnerWishEditMode, currentAuthUser,
  gymAllSectors, gymHasLevels, gymLevels, levelLayoutOf, mapLayouts, mapLevelName, partnerAdminData, partnerOps,
  partnerPlanEditingId, partnerPlanMonthOffset, partnerWishEditMode, routeLevel, scales, uiLocale } from './kern.js';
import { fetchAllUserDataFromSupabase } from './sync.js';
import { currentTab, partnerUiRole } from './navigation.js';
import { getMapGymName, renderMapVector, renderMapViewSpaeter } from './karte-ansicht.js';
import { renderMapPins } from './karte-bau.js';
import { TAG_HOLD_LABELS, escapeHtmlText, styleLabel } from './routen.js';
import { closeModal, openModal } from './anmeldung.js';
import { loadCommunityFeed, logCommunityActivity } from './community.js';
import { ptTipsStart } from './startseite.js';
import { canSetSectorStatus, isPartnerSetter, selectPartnerGym } from './partnerhallen.js';
import { DAY_MS, PARTNER_STAT_HOLDS, PARTNER_STAT_STYLES, computePartnerStats, gymGradeLevels, partnerStatDeviations,
  routeSectorName, routeSetTs } from './hallenstatistik.js';
import { psAvatarHtml, psLevelHtml, renderPartnerPlan, renderPersonalHome } from './personal.js';
// ---------- Ende Importe ----------

// ---------- Hallenbetrieb: Hallenplan ----------
// Reine Kommunikation zwischen Hallenadmin und Routesettern – bewusst ohne Verknüpfung mit gesetzten Routen.
// Geplant wird wie im Schichtplan: laufender und nächster Monat. Ein Monat wird erst nach Freigabe für das Team sichtbar.
export let partnerOpsHalle = '';   // bei mehreren Hallen: db_id der gewählten (Fenster „Ansicht“), sonst gilt die erste
export function assignPartnerOpsHalle(id) { partnerOpsHalle = String(id || ''); }
export function partnerOpsGyms() {
  const passt = { hall_admin: n => scales[n].isOwner, routesetter: isPartnerSetter, counter_staff: n => scales[n].isOwner || scales[n].memberRole === 'counter_staff' }[partnerUiRole];
  return passt ? Object.keys(scales).filter(n => scales[n].isPartner && scales[n].db_id && passt(n)) : [];
}
export function partnerOpsGymName() {
  const liste = partnerOpsGyms();
  return liste.find(n => String(scales[n].db_id) === partnerOpsHalle) || liste[0] || null;
}
// Aufträge und Vorlagen sind freies JSON aus der Datenbank: nur Zahlen 0–200 bzw. Texte in erwarteter Form übernehmen
export function planZieleSaeubern(t) {
  const zahl = v => { const n = Math.round(Number(v)); return n > 0 ? Math.min(n, 200) : 0; }, out = {};
  if (!t || typeof t !== 'object') return out;
  if (zahl(t.total)) out.total = zahl(t.total);
  ['grades', 'styles', 'holds'].forEach(g => {
    const werte = t[g] && typeof t[g] === 'object' ? Object.entries(t[g]).map(([k, v]) => [k, zahl(v)]).filter(([, n]) => n) : [];
    if (werte.length) out[g] = Object.fromEntries(werte);
  });
  return out;
}
export function planAuftragSaeubern(e) {
  const liste = v => (Array.isArray(v) ? v : []);
  return { ...e, sector_name: String(e.sector_name ?? ''), targets: planZieleSaeubern(e.targets), wishes: liste(e.wishes).filter(w => typeof w === 'string'),
    setters: liste(e.setters).filter(s => s && typeof s === 'object').map(s => ({ ...s, id: s.id == null ? null : String(s.id), name: String(s.name ?? '') })) };
}
export function partnerOpsIsAdmin() { return partnerUiRole === 'hall_admin'; }
export function partnerOpsMyName() { return currentAuthUser?.user_metadata?.username || String(currentAuthUser?.email || '').split('@')[0] || 'Unbekannt'; }

export function planIsoDay(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export function planParseDay(s) { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, m - 1, d); }
export function planMonthStart(offset) { const n = new Date(); return new Date(n.getFullYear(), n.getMonth() + offset, 1); }
export function planMonthKeyOf(day) { return `${String(day).slice(0, 7)}-01`; }
// Wie viele Monate liegt der Monat von `day` nach dem laufenden (0 = laufender Monat)
export function planMonthOffsetOf(day) {
  const [y, m] = String(day).slice(0, 7).split('-').map(Number), n = new Date();
  return (y * 12 + (m - 1)) - (n.getFullYear() * 12 + n.getMonth());
}
// Montag der laufenden Woche: liegt er im Vormonat, wird der noch mitgeladen und ist im Monatsplan erreichbar
export function planMontag() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7); }
export const planMinOffset = () => planMonthOffsetOf(planIsoDay(planMontag()));
export function planFmtDate(value) { return new Date(value).toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit' }); }

export async function loadPartnerOps(force = false) {
  const name = partnerOpsGymName();
  const gymId = name && currentAuthUser ? String(scales[name].db_id) : null;
  const key = gymId ? `${gymId}|${currentAuthUser.id}` : null;
  if (!force && partnerOps.key === key) return;
  assignPartnerOps({ key, gymId, entries: [], months: {}, wishTemplates: [], planTemplates: [], wishError: null, error: null, loading: !!key });
  if (!key) return;
  const from = planIsoDay(planMonthStart(planMinOffset()));
  const to = planIsoDay(planMonthStart(PLAN_MONTHS_AHEAD + 1));
  // Wunschliste und Auftragsvorlagen gehören allein dem Hallenadmin
  const owner = scales[name].isOwner;
  const none = Promise.resolve({ data: [] });
  const [entries, months, wishes, templates, settings] = await Promise.all([
    supabaseClient.from('partner_plan_entries').select(PLAN_ENTRY_COLUMNS).eq('gym_id', gymId).gte('day', from).lt('day', to).order('day'),
    supabaseClient.from('partner_plan_months').select('month, published_at').eq('gym_id', gymId).gte('month', from),
    owner ? supabaseClient.from('partner_wish_templates').select('id, text, created_at').eq('gym_id', gymId).order('created_at') : none,
    owner ? supabaseClient.from('partner_plan_templates').select('id, name, data').eq('gym_id', gymId).order('name') : none,
    supabaseClient.from('partner_gyms').select('plan_settings').eq('gym_id', gymId).maybeSingle()
  ]);
  if (partnerOps.key !== key) return;  // inzwischen andere Halle oder Ansicht
  partnerOps.loading = false;
  // Ohne Spalte plan_settings (SQL noch nicht ausgeführt): Standard – alle sehen alles, Farben aus der Nutzer-ID
  partnerOps.planSettings = settings.data?.plan_settings || {};
  partnerOps.planSettingsMissing = !!settings.error;
  if (settings.error) console.warn('Hallenplan-Einstellungen konnten nicht geladen werden (supabase_partner_board.sql ausführen?):', settings.error.message);
  partnerOps.wishTemplates = wishes.data || [];
  partnerOps.wishError = wishes.error ? wishes.error.message : null;
  partnerOps.planTemplates = (templates.data || []).map(t => ({ ...t, data: planAuftragSaeubern(t.data || {}) }));
  if (templates.error) console.warn('Auftragsvorlagen konnten nicht geladen werden:', templates.error.message);
  const err = entries.error || months.error;
  if (err) {
    partnerOps.error = err.message;
  } else {
    partnerOps.entries = (entries.data || []).map(planAuftragSaeubern);
    (months.data || []).forEach(m => { partnerOps.months[m.month] = m.published_at; });
  }
  renderPartnerOps();
}

// Startseite des Personals und offene Fenster neu zeichnen (js/personal.js)
export function renderPartnerOps() {
  if (currentAuthUser && partnerUiRole !== 'counter_staff' && partnerOpsGymName()) loadPartnerOps();   // die Theke braucht keinen Plan
  renderPersonalHome();
  if (partnerUiRole === 'user' || partnerUiRole === 'counter_staff') return;
  if (!document.getElementById('partner-monat-modal').classList.contains('hidden')) renderPartnerPlan();
}

// ----- Hallenplan -----
// Setter sehen nur freigegebene Monate (RLS erzwingt das; in der Setter-Vorschau des Admins filtert die App)
export function partnerPlanVisibleEntries() {
  const admin = partnerOpsIsAdmin();
  return partnerOps.entries.filter(e => admin || partnerOps.months[planMonthKeyOf(e.day)]);
}

export function partnerPlanIsMine(entry) { return (entry.setters || []).some(s => s.id === currentAuthUser?.id); }

// ----- Farben je Setter & Sichtbarkeit fremder Einsätze (partner_gyms.plan_settings) -----
// Helle Farben mit dunkler Schrift: in hellem wie dunklem Design lesbar
export const PLAN_SETTER_COLORS = ['#34d399', '#60a5fa', '#f472b6', '#fbbf24', '#a78bfa', '#f87171', '#22d3ee', '#a3e635', '#fb923c', '#e879f9', '#94a3b8', '#2dd4bf'];
// Feste Farbe aus plan_settings.setterColors (vom Admin vergeben); sonst aus der Nutzer-ID abgeleitet
export function partnerPlanSetterColor(id) {
  let i = partnerOps.planSettings?.setterColors?.[id];
  if (!Number.isInteger(i)) { i = 0; for (const ch of String(id || '')) i = (i * 31 + ch.charCodeAt(0)) >>> 0; }
  return PLAN_SETTER_COLORS[i % PLAN_SETTER_COLORS.length];
}
// Hat der Hallenadmin das gegenseitige Sehen der Einsätze freigegeben? (ohne Angabe: ja)
export function partnerPlanSharing() { return partnerOps.planSettings?.shareShifts !== false; }
export function partnerPlanShowOthersKey() { return `boulder_plan_show_others_${partnerOps.gymId}`; }
// Setter: fremde Einsätze nur, wenn der Admin sie freigibt und der Setter sie nicht selbst ausgeblendet hat
export function partnerPlanShowOthers() {
  if (partnerOpsIsAdmin()) return true;
  return partnerPlanSharing() && localStorage.getItem(partnerPlanShowOthersKey()) !== '0';
}
export function togglePartnerPlanShowOthers(on) {
  try { localStorage.setItem(partnerPlanShowOthersKey(), on ? '1' : '0'); } catch (_) {}
  renderPartnerOps();
}
export async function togglePartnerPlanSharing(on) {
  if (!await savePartnerPlanSettings({ shareShifts: !!on })) alert('Die Einstellung konnte nicht gespeichert werden. Falls noch nicht geschehen: supabase_partner_board.sql im Supabase SQL-Editor ausführen.');
  renderPartnerOps();
}

export let partnerPlanSettingsSaving = false;
export async function savePartnerPlanSettings(patch) {
  if (!partnerOps.gymId || partnerOps.planSettingsMissing) return false;
  const prev = partnerOps.planSettings || {};
  partnerOps.planSettings = { ...prev, ...patch };
  partnerPlanSettingsSaving = true;
  const { error } = await supabaseClient.from('partner_gyms').update({ plan_settings: partnerOps.planSettings }).eq('gym_id', partnerOps.gymId);
  partnerPlanSettingsSaving = false;
  if (error) { console.warn('Hallenplan-Einstellungen konnten nicht gespeichert werden:', error.message); partnerOps.planSettings = prev; return false; }
  return true;
}

// Hallenadmin: jedem Setter aus Team und Plan eine eigene, noch freie Farbe geben und dauerhaft speichern,
// damit alle dieselben Farben sehen. Erst wenn die Palette voll ist, wiederholen sich Farben.
export function ensurePartnerPlanSetterColors() {
  if (!partnerOpsIsAdmin() || !partnerOps.gymId || partnerOps.planSettingsMissing || partnerPlanSettingsSaving) return;
  const map = { ...(partnerOps.planSettings?.setterColors || {}) };
  const ids = new Set(partnerPlanSetterChoices().map(s => s.id));
  partnerOps.entries.forEach(e => (e.setters || []).forEach(s => { if (s.id) ids.add(s.id); }));
  const used = new Set(Object.values(map));
  let changed = false;
  ids.forEach(id => {
    if (Number.isInteger(map[id])) return;
    let i = 0;
    while (used.has(i) && i < PLAN_SETTER_COLORS.length) i++;
    if (i >= PLAN_SETTER_COLORS.length) i = Object.keys(map).length;
    map[id] = i; used.add(i); changed = true;
  });
  // Schlägt das Speichern fehl, nicht bei jedem Neuzeichnen erneut versuchen (Farben gelten dann nur lokal)
  if (changed) savePartnerPlanSettings({ setterColors: map }).then(ok => {
    if (!ok) { partnerOps.planSettingsMissing = true; partnerOps.planSettings = { ...(partnerOps.planSettings || {}), setterColors: map }; }
  });
}

// Hintergrund eines Termins: Farbe des Setters, bei mehreren Settern in gleich breite Streifen geteilt
export function partnerPlanEntryBg(entry) {
  const colors = (entry.setters || []).map(s => partnerPlanSetterColor(s.id));
  if (!colors.length) return '';
  if (colors.length === 1) return `background:${colors[0]};color:#0f172a;`;
  const w = 100 / colors.length;
  return `background:linear-gradient(90deg,${colors.map((c, i) => `${c} ${i * w}% ${(i + 1) * w}%`).join(',')});color:#0f172a;`;
}

export function partnerPlanSetterChoices() {
  const invites = partnerAdminData[String(partnerOps.gymId)]?.invites || [];
  const team = invites.filter(i => i.accepted_at && i.accepted_by && i.role !== 'counter_staff').map(i => ({ id: i.accepted_by, name: i.name || i.email }));
  return [{ id: currentAuthUser?.id, name: `${partnerOpsMyName()} (ich)` }, ...team].filter(s => s.id);
}

// Fehler beim Aufbau des Dialogs sichtbar machen statt den Klick still zu verschlucken
export function openPartnerPlanEntry(id, day, sector) {
  try {
    openPartnerPlanEntryUnsafe(id, day, sector);
  } catch (error) {
    console.error('Planungsdialog konnte nicht geöffnet werden:', error);
    alert(`Der Planungsdialog konnte nicht geöffnet werden: ${error.message || error}`);
  }
}

export function openPartnerPlanEntryUnsafe(id, day, sector) {
  if (!partnerOpsIsAdmin() || !partnerOps.gymId) {
    alert(partnerOps.error
      ? `Der Hallenplan ist nicht geladen (${partnerOps.error}). Bitte supabase_partner_board.sql im Supabase SQL-Editor ausführen und die Seite neu laden.`
      : 'Der Hallenplan ist noch nicht geladen. Bitte kurz warten und erneut versuchen.');
    return;
  }
  const entry = id ? partnerOps.entries.find(e => String(e.id) === String(id)) : null;
  assignPartnerPlanEditingId(entry ? entry.id : null);
  document.getElementById('partner-plan-modal-title').textContent = entry ? 'Auftrag bearbeiten' : 'Wand einplanen';

  const dayInput = document.getElementById('partner-plan-day-input');
  dayInput.min = planIsoDay(planMonthStart(planMinOffset()));
  const last = planMonthStart(PLAN_MONTHS_AHEAD);
  dayInput.max = planIsoDay(new Date(last.getFullYear(), last.getMonth() + 1, 0));
  // Ohne gewählten Tag: im Monatsplan der 1. des angezeigten Monats, sonst heute
  const monatOffen = !document.getElementById('partner-monat-modal').classList.contains('hidden') && partnerPlanMonthOffset > 0;
  dayInput.value = entry?.day || day || planIsoDay(monatOffen ? planMonthStart(partnerPlanMonthOffset) : new Date());

  planWandSetzen(entry?.sector_name || sector || '');

  renderPartnerPlanSetterChips(entry?.setters || []);
  partnerPlanAvgOpen = false;
  partnerPlanAvgCache = { gym: null, sector: null, profile: null };  // Routen können sich seit dem letzten Öffnen geändert haben
  fillPartnerPlanTargets(entry?.targets || {});
  document.querySelectorAll('#partner-plan-targets details.pt-sec').forEach(d => { d.open = false; });  // Themen zugeklappt, Kurzfassung im Kopf

  const wishes = document.getElementById('partner-plan-wishes-input');
  wishes.value = (entry?.wishes || []).join('\n');
  assignPartnerWishEditMode(false);
  document.getElementById('partner-wish-new').value = '';
  renderPartnerPlanWishSuggestions();
  wishes.oninput = renderPartnerPlanWishSuggestions;

  renderPartnerPlanTemplateSelect();
  document.getElementById('partner-plan-delete-btn').classList.toggle('hidden', !entry);
  document.getElementById('partner-plan-modal-msg').classList.add('hidden');
  openModal('partner-plan-modal');
}

// Wandauswahl: alle Wände der Halle, dazu Namen aus alten Aufträgen und Vorlagen; „Andere Wand …“ fragt nach einem freien Namen
export const PLAN_ANDERE = '__andere';
export function planWandSetzen(name) {
  const el = document.getElementById('partner-plan-sector-input'), namen = sectorNamesForGym(partnerOpsGymName());
  if (name && !namen.includes(name)) namen.unshift(name);
  el.innerHTML = '<option value="">Wand wählen</option>' + namen.map(n => `<option value="${escapeHtmlText(n)}" data-i18n-skip>${escapeHtmlText(n)}</option>`).join('') + `<option value="${escapeHtmlText(PLAN_ANDERE)}">Andere Wand …</option>`;
  el.value = name;
  el.dataset.vorher = name;
}
export async function planWandGewaehlt(el) {
  if (el.value === PLAN_ANDERE) planWandSetzen((await uiPrompt('Name der Wand:', '') || '').trim().slice(0, 80) || el.dataset.vorher || '');
  el.dataset.vorher = el.value;
  renderPartnerPlanAverage();
  renderPlanFehlt();   // die Wand bestimmt, wie viel auf einmal sinnvoll ist
}

export function renderPartnerPlanSetterChips(selected) {
  const assigned = new Set(selected.map(s => s.id));
  const choices = partnerPlanSetterChoices();
  // Bereits eingeteilte Setter, die nicht mehr im Team sind, bleiben sichtbar
  selected.forEach(s => { if (!choices.some(c => c.id === s.id)) choices.push(s); });
  document.getElementById('partner-plan-setter-options').innerHTML = choices.map(s => `
        <label class="ps-chip">
          <input type="checkbox" class="sr-only" value="${escapeHtmlText(s.id)}" data-name="${escapeHtmlText(s.name)}" ${assigned.has(s.id) ? 'checked' : ''}>
          ${psAvatarHtml(s)}${s.id === currentAuthUser?.id ? '<span>Ich</span>' : `<span data-i18n-skip>${escapeHtmlText(s.name)}</span>`}
        </label>`).join('') + (choices.length <= 1 ? '<button type="button" class="ps-chip" data-on-click="openPartnerTeam()">+ Einladen</button>' : '');
}

// ----- Vorgaben eines Auftrags: Routen gesamt + Anzahl je Level, Stil und Grifftyp (alles optional) -----
// Gespeichert als targets = { total: 10, grades: { "Level 3": 2 }, styles: { "Dyno": 1 }, holds: { "Sloper": 2 } }
export const PLAN_TARGET_GROUPS = {
  grades: { options: () => gymGradeLevels(partnerOpsGymName()).map(l => [l, l]) },
  styles: { options: () => PARTNER_STAT_STYLES.map(s => [s, styleLabel(s)]) },
  holds: { options: () => PARTNER_STAT_HOLDS.map(h => [h, TAG_HOLD_LABELS[h] || h]) }
};

export function planTargetLabel(group, key) {
  if (group === 'styles') return styleLabel(key);
  if (group === 'holds') return TAG_HOLD_LABELS[key] || key;
  return key;
}

// Jedes Level, jeder Stil und jeder Grifftyp: Zahl mit − und + (Tippen in die Zahl geht auch)
export function planTargetRowHtml(group, key, count = '') {
  const label = planTargetLabel(group, key);
  return `
        <div class="ps-step" data-target-row>
          ${group === 'grades' ? psLevelHtml(key) : `<span>${escapeHtmlText(label)}</span>`}
          <input type="hidden" data-target-key value="${escapeHtmlText(key)}">
          ${planStepperHtml(`<input type="number" data-target-count min="0" max="200" step="1" inputmode="numeric" placeholder="–" value="${count === '' || count == null ? '' : Number(count)}" aria-label="${escapeHtmlText(label)}">`)}
        </div>`;
}
export const planStepperHtml = feld => `<span class="ps-stepper"><button type="button" data-on-click="planStep(this, -1)" aria-label="Weniger">−</button>${feld}<button type="button" data-on-click="planStep(this, 1)" aria-label="Mehr">+</button></span>`;
export function planStep(btn, d) {
  const feld = btn.parentElement.querySelector('input'), n = Math.max(0, Math.min(200, (parseInt(feld.value, 10) || 0) + d));
  feld.value = n || '';
  onPartnerPlanTargetsChanged();
}

export function renderPartnerPlanTargetGroup(group, values) {
  const box = document.querySelector(`#partner-plan-targets [data-target-group="${group}"]`);
  if (!box) return;
  const opts = PLAN_TARGET_GROUPS[group].options();
  // Vorgabe mit einem Level, das es im Hallenprofil nicht mehr gibt, trotzdem anzeigen
  Object.keys(values || {}).forEach(k => { if (!opts.some(([o]) => o === k)) opts.push([k, planTargetLabel(group, k)]); });
  box.innerHTML = opts.length
    ? opts.map(([k]) => planTargetRowHtml(group, k, values?.[k] ?? '')).join('')
    : '<p class="ps-frei">Im Hallenprofil sind noch keine Level angelegt.</p>';
}

export function fillPartnerPlanTargets(targets) {
  document.getElementById('partner-plan-total').value = targets.total ?? '';
  Object.keys(PLAN_TARGET_GROUPS).forEach(g => renderPartnerPlanTargetGroup(g, targets[g]));
  onPartnerPlanTargetsChanged();
}

export function readPartnerPlanTargets() {
  const out = {};
  const toCount = v => { const n = Math.round(Number(v)); return v !== '' && Number.isFinite(n) && n > 0 ? Math.min(n, 200) : null; };
  const total = toCount(document.getElementById('partner-plan-total').value);
  if (total) out.total = total;
  Object.keys(PLAN_TARGET_GROUPS).forEach(group => {
    const values = {};
    document.querySelectorAll(`#partner-plan-targets [data-target-group="${group}"] [data-target-row]`).forEach(row => {
      const key = row.querySelector('[data-target-key]').value;
      const n = toCount(row.querySelector('[data-target-count]').value);
      if (key && n) values[key] = (values[key] || 0) + n;  // doppelt gewählte Level werden zusammengezählt
    });
    if (Object.keys(values).length) out[group] = values;
  });
  return out;
}

export function updatePartnerPlanTargetHint() {
  const hint = document.getElementById('partner-plan-target-hint');
  if (!hint) return;
  const t = readPartnerPlanTargets();
  const gradeSum = Object.values(t.grades || {}).reduce((a, b) => a + b, 0);
  const over = t.total && gradeSum > t.total;
  hint.textContent = over ? `Die Level-Vorgaben ergeben ${gradeSum} Routen – mehr als die ${t.total} Routen gesamt.` : '';
  hint.classList.toggle('hidden', !over);
  document.getElementById('partner-plan-total').placeholder = gradeSum || '–';   // ohne eigene Gesamtzahl gilt die Summe der Level
}

// Was der Halle laut Zielvorgaben gerade fehlt (Level und Stile unter dem Ziel): ein Tipp übernimmt es in den Auftrag.
// Ein Auftrag gleicht nie alles aus: je Wert höchstens ein Drittel der Wand, Level zusammen nur, was noch frei ist
export function planFehlt() {
  const t = readPartnerPlanTargets(), wand = t.total || currentSectorAverageProfile()?.targets.total || 12, max = Math.ceil(wand / 3);
  let frei = wand - Object.values(t.grades || {}).reduce((a, b) => a + b, 0);
  return partnerStatDeviations(partnerOpsGymName()).deviations.filter(d => d.fehlt > 0 && t[d.group]?.[d.key] == null).sort((a, b) => b.fehlt - a.fehlt).slice(0, 4)
    .map(d => { const n = Math.min(d.fehlt, max, d.group === 'grades' ? frei : max); if (d.group === 'grades') frei -= Math.max(0, n); return { ...d, n }; }).filter(d => d.n > 0);
}
export function renderPlanFehlt() {
  const box = document.getElementById('partner-plan-fehlt'), offen = planFehlt();
  box.classList.toggle('hidden', !offen.length);
  box.innerHTML = offen.length ? `<span>🪄</span><span class="ps-text"><b>${window.t('Der Halle fehlen')} ${offen.map(d => `${d.n}× ${escapeHtmlText(window.t(planTargetLabel(d.group, d.key)))}`).join(', ')}</b><small>Antippen übernimmt den Vorschlag</small></span>` : '';
}
export function planFehltUebernehmen() {
  planFehlt().forEach(d => setPartnerPlanTargetValue(d.group, d.key, d.n));
  onPartnerPlanTargetsChanged();
}

// ----- Ø-Auftragsprofil eines Sektors aus den bisherigen Schraubzyklen -----
// Routen (aktiv + archiviert) mit Schraubdatum werden je Wand zu Zyklen gebündelt: liegen zwei Schraubdaten
// höchstens PLAN_CYCLE_GAP_DAYS auseinander, gehören sie zum selben Umbau. Der Durchschnitt je Zyklus ergibt das Profil.
export const PLAN_CYCLE_GAP_DAYS = 3;

export function sectorAverageProfile(gym, sector) {
  const key = String(sector || '').trim().toLowerCase();
  if (!gym || !key) return null;
  const routes = computePartnerStats(gym).all
    .filter(r => isFinite(routeSetTs(r)) && String(routeSectorName(gym, r) || '').trim().toLowerCase() === key)
    .sort((a, b) => routeSetTs(a) - routeSetTs(b));
  if (!routes.length) return null;
  const cycles = [];
  let last = null;
  routes.forEach(r => {
    const t = routeSetTs(r);
    if (last == null || t - last > PLAN_CYCLE_GAP_DAYS * DAY_MS) cycles.push([]);
    cycles[cycles.length - 1].push(r);
    last = t;
  });
  const n = cycles.length;
  // Ø Anzahl je Zyklus, auf ganze Routen gerundet; was im Schnitt unter einer halben Route liegt, entfällt
  const avgBy = valuesOf => {
    const sums = {};
    routes.forEach(r => valuesOf(r).forEach(k => { sums[k] = (sums[k] || 0) + 1; }));
    const out = {};
    Object.entries(sums).forEach(([k, s]) => { const v = Math.round(s / n); if (v > 0) out[k] = v; });
    return out;
  };
  const targets = { total: Math.max(1, Math.round(routes.length / n)) };
  // Level so runden, dass sie zusammen nicht mehr ergeben als die Gesamtzahl: erst abrunden, dann die größten Reste auffüllen
  const roh = {}, grades = {};
  routes.forEach(r => { if (r.grade) roh[r.grade] = (roh[r.grade] || 0) + 1 / n; });
  let rest = Math.round(Object.values(roh).reduce((a, b) => a + b, 0)) - Object.values(roh).reduce((a, b) => a + Math.floor(b + 1e-9), 0);
  Object.entries(roh).sort(([, a], [, b]) => (b + 1e-9) % 1 - (a + 1e-9) % 1).forEach(([k, v]) => { const z = Math.floor(v + 1e-9) + (rest-- > 0 ? 1 : 0); if (z > 0) grades[k] = z; });
  const styles = avgBy(r => (r.styles || []).filter(s => PARTNER_STAT_STYLES.includes(s)));
  const holds = avgBy(r => (r.holdTypes || []).filter(h => PARTNER_STAT_HOLDS.includes(h)));
  if (Object.keys(grades).length) targets.grades = grades;
  if (Object.keys(styles).length) targets.styles = styles;
  if (Object.keys(holds).length) targets.holds = holds;
  return { cycles: n, since: routeSetTs(routes[0]), targets };
}

// Das Ø-Profil ist ein Auswahlmenü: angetippte Werte werden in die Vorgaben-Felder geschrieben und dort weiter
// bearbeitbar. Markiert ist ein Wert, solange die Vorgaben ihn enthalten – der Zustand kommt also immer aus dem Formular.
export let partnerPlanAvgOpen = false;
export let partnerPlanAvgCache = { gym: null, sector: null, profile: null };

export function currentSectorAverageProfile() {
  const gym = partnerOpsGymName();
  const sector = document.getElementById('partner-plan-sector-input').value.trim();
  if (partnerPlanAvgCache.gym !== gym || partnerPlanAvgCache.sector !== sector) {
    partnerPlanAvgCache = { gym, sector, profile: sector ? sectorAverageProfile(gym, sector) : null };
  }
  return partnerPlanAvgCache.profile;
}

export const PLAN_AVG_SECTIONS = [
  { group: 'total', label: 'Gesamt' },
  { group: 'grades', label: 'Level' },
  { group: 'styles', label: 'Stile' },
  { group: 'holds', label: 'Grifftypen' }
];

export function renderPartnerPlanAverage() {
  const box = document.getElementById('partner-plan-avg');
  if (!box) return;
  const sector = document.getElementById('partner-plan-sector-input').value.trim();
  if (!sector) { box.classList.add('hidden'); box.innerHTML = ''; return; }
  const profile = currentSectorAverageProfile();
  box.classList.remove('hidden');
  if (!profile) {
    box.classList.add('hidden');   // noch keine Routen mit Schraubdatum an dieser Wand
    box.innerHTML = '';
    return;
  }
  const current = readPartnerPlanTargets();
  const gym = partnerOpsGymName();
  const levels = gymGradeLevels(gym);
  const mapping = scales[gym]?.mapping || {};
  // Feste Reihenfolge: Level nach Hallenskala, Stile und Grifftypen wie in der Statistik
  const orderOf = { grades: levels, styles: PARTNER_STAT_STYLES, holds: PARTNER_STAT_HOLDS };
  const sortKeys = (group, entries) => entries.sort(([a], [b]) => {
    const ia = orderOf[group].indexOf(a), ib = orderOf[group].indexOf(b);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
  });
  // Kompakter Chip: Name ausgeschrieben + Ø-Anzahl; die Kategorie steht einmal als Überschrift davor
  const chip = (group, key, avg) => {
    const now = group === 'total' ? current.total : current[group]?.[key];
    const on = now != null;
    const name = group === 'total' ? 'Routen gesamt' : planTargetLabel(group, key);
    const fb = group === 'grades' && mapping[key] !== key ? String(mapping[key] || '').trim().replace(/\s*[-–—]\s*/g, '–') : '';
    return `<button type="button" data-group="${group}" data-key="${escapeHtmlText(key)}" data-avg="${avg}" data-on-click="togglePartnerPlanAverageChip(this.dataset.group, this.dataset.key, Number(this.dataset.avg))" aria-pressed="${on}"
          class="ps-chip${on ? ' an' : ''}"><span>${avg}×</span> <span>${escapeHtmlText(name)}</span>${fb ? ` <small>${escapeHtmlText(fb)}</small>` : ''}${on && now !== avg ? ` <b>→ ${now}</b>` : ''}</button>`;
  };
  const allOn = partnerPlanAverageAllOn(profile, current);
  const sections = PLAN_AVG_SECTIONS.filter(x => x.group !== 'total').map(({ group, label }) => {
    const entries = sortKeys(group, Object.entries(profile.targets[group] || {}));
    return entries.length ? `<p>${label}</p><div class="ps-chips">${entries.map(([key, avg]) => chip(group, key, avg)).join('')}</div>` : '';
  }).join('');
  box.innerHTML = `
        <button type="button" class="ps-tipp" data-on-click="togglePartnerPlanAverageAll()" aria-pressed="${allOn}"><span>${allOn ? '✓' : '📋'}</span>
          <span class="ps-text"><b>Wie sonst an dieser Wand</b><small>${profile.targets.total} Routen · ${profile.cycles === 1 ? 'aus 1 Umbau' : `Schnitt aus ${profile.cycles} Umbauten`}</small></span></button>
        <details ${partnerPlanAvgOpen ? 'open' : ''} data-on-toggle="setPartnerPlanAvgOpen(this.open)"><summary>Einzeln auswählen</summary>
          <div class="ps-chips">${chip('total', 'total', profile.targets.total)}</div>${sections}</details>`;
}

export function togglePartnerPlanAverageChip(group, key, avg) {
  const current = readPartnerPlanTargets();
  const on = group === 'total' ? current.total != null : current[group]?.[key] != null;
  if (group === 'total') {
    document.getElementById('partner-plan-total').value = on ? '' : avg;
  } else if (on) {
    removePartnerPlanTargetValue(group, key);
  } else {
    setPartnerPlanTargetValue(group, key, avg);
  }
  onPartnerPlanTargetsChanged();
}

// Ist jeder Ø-Wert des Profils (Gesamtanzahl, Level, Stile, Grifftypen) in den Vorgaben markiert?
export function partnerPlanAverageAllOn(profile, current) {
  if (current.total == null) return false;
  return PLAN_AVG_SECTIONS.filter(s => s.group !== 'total')
    .every(({ group }) => Object.keys(profile.targets[group] || {}).every(key => current[group]?.[key] != null));
}

// „Wie sonst an dieser Wand“: setzt Gesamtzahl, Level, Stile und Griffe auf die Ø-Werte (ersetzt, damit die Summe stimmt);
// ist schon alles markiert, entfernt derselbe Chip das gesamte Profil wieder
export function togglePartnerPlanAverageAll() {
  const profile = currentSectorAverageProfile();
  if (!profile) return;
  const current = readPartnerPlanTargets();
  const allOn = partnerPlanAverageAllOn(profile, current);
  if (!allOn) { fillPartnerPlanTargets(profile.targets); return; }
  document.getElementById('partner-plan-total').value = '';
  PLAN_AVG_SECTIONS.filter(s => s.group !== 'total').forEach(({ group }) => Object.keys(profile.targets[group] || {}).forEach(key => removePartnerPlanTargetValue(group, key)));
  onPartnerPlanTargetsChanged();
}

export function partnerPlanTargetRows(group) {
  return [...document.querySelectorAll(`#partner-plan-targets [data-target-group="${group}"] [data-target-row]`)];
}

// Wert ins Feld des Levels/Stils/Grifftyps schreiben; fehlt es (z. B. Level nicht mehr im Hallenprofil), wird es ergänzt
export function setPartnerPlanTargetValue(group, key, count) {
  const same = partnerPlanTargetRows(group).find(r => r.querySelector('[data-target-key]').value === key);
  if (same) { same.querySelector('[data-target-count]').value = count; return; }
  document.querySelector(`#partner-plan-targets [data-target-group="${group}"]`)?.insertAdjacentHTML('beforeend', planTargetRowHtml(group, key, count));
}

export function removePartnerPlanTargetValue(group, key) {
  partnerPlanTargetRows(group).filter(r => r.querySelector('[data-target-key]').value === key)
    .forEach(row => { row.querySelector('[data-target-count]').value = ''; });
}

// Jede Änderung an den Vorgaben aktualisiert Hinweis und Markierungen im Ø-Profil
export function onPartnerPlanTargetsChanged() {
  updatePartnerPlanTargetHint();
  updatePartnerPlanTargetSummaries();
  renderPlanFehlt();
  renderPartnerPlanAverage();
}

// Kurzfassung im Kopf der zugeklappten Vorgaben-Themen (wie bei den Zielvorgaben der Statistik)
export function updatePartnerPlanTargetSummaries() {
  const t = readPartnerPlanTargets();
  Object.keys(PLAN_TARGET_GROUPS).forEach(g => {
    const el = document.querySelector(`#partner-plan-targets [data-plan-sum="${g}"]`);
    if (!el) return;
    const items = Object.entries(t[g] || {});
    el.textContent = items.length ? items.map(([k, n]) => `${n}× ${planTargetLabel(g, k)}`).join(', ') : 'Noch keine Vorgaben';
    el.classList.toggle('has-targets', items.length > 0);
  });
}

// ----- Vorlagen: komplette Auftragseinstellungen (ohne Datum) speichern und wieder übernehmen -----
export function readPartnerPlanForm() {
  return {
    sector_name: document.getElementById('partner-plan-sector-input').value.trim(),
    setters: [...document.querySelectorAll('#partner-plan-setter-options input:checked')]
      .map(i => ({ id: i.value, name: i.dataset.name.replace(/ \(ich\)$/, '') })),
    wishes: document.getElementById('partner-plan-wishes-input').value.split('\n').map(w => w.trim().slice(0, 300)).filter(Boolean).slice(0, 30),
    targets: readPartnerPlanTargets()
  };
}

export function renderPartnerPlanTemplateSelect() {
  const row = document.getElementById('partner-plan-template-row');
  const select = document.getElementById('partner-plan-template-select');
  if (!row || !select) return;
  const list = partnerOps.planTemplates || [];
  row.classList.toggle('hidden', !list.length);
  select.innerHTML = '<option value="">Vorlage wählen</option>' + list.map(t => `<option value="${escapeHtmlText(t.id)}">${escapeHtmlText(t.name)}</option>`).join('');
  document.getElementById('partner-plan-template-delete')?.classList.add('hidden');
}

export function applyPartnerPlanTemplate(id) {
  const tpl = (partnerOps.planTemplates || []).find(t => String(t.id) === String(id));
  document.getElementById('partner-plan-template-delete')?.classList.toggle('hidden', !tpl);
  if (!tpl) return;
  const d = tpl.data || {};
  planWandSetzen(d.sector_name || '');
  renderPartnerPlanAverage();
  renderPartnerPlanSetterChips(d.setters || []);
  fillPartnerPlanTargets(d.targets || {});
  document.getElementById('partner-plan-wishes-input').value = (d.wishes || []).join('\n');
  renderPartnerPlanWishSuggestions();
}

export async function savePartnerPlanTemplate() {
  const data = readPartnerPlanForm();
  if (!data.sector_name && !data.wishes.length && !Object.keys(data.targets).length) {
    partnerPlanModalMsg('Fülle zuerst Sektor, Vorgaben oder Wünsche aus – die Vorlage wäre sonst leer.');
    return;
  }
  const name = (await uiPrompt('Name der Vorlage:', data.sector_name || '') || '').trim().slice(0, 80);
  if (!name) return;
  const existing = (partnerOps.planTemplates || []).find(t => t.name.toLowerCase() === name.toLowerCase());
  if (existing && !await uiConfirm(`Die Vorlage „${existing.name}“ gibt es schon. Überschreiben?`)) return;
  const query = existing
    ? supabaseClient.from('partner_plan_templates').update({ name, data }).eq('id', existing.id)
    : supabaseClient.from('partner_plan_templates').insert({ gym_id: partnerOps.gymId, name, data });
  const { data: saved, error } = await query.select('id, name, data').single();
  if (error) { partnerPlanModalMsg(`Vorlage konnte nicht gespeichert werden: ${error.message}`); return; }
  partnerOps.planTemplates = (partnerOps.planTemplates || []).filter(t => String(t.id) !== String(saved.id)).concat(saved)
    .sort((a, b) => a.name.localeCompare(b.name, uiLocale()));
  renderPartnerPlanTemplateSelect();
  partnerPlanModalMsg(`Vorlage „${saved.name}“ gespeichert.`, true);
}

export function partnerPlanModalMsg(text, ok = false) {
  const msg = document.getElementById('partner-plan-modal-msg');
  msg.textContent = text;
  msg.classList.toggle('text-red-300', !ok);
  msg.classList.toggle('text-emerald-300', ok);
  msg.classList.remove('hidden');
}

export async function deletePartnerPlanTemplate() {
  const id = document.getElementById('partner-plan-template-select').value;
  const tpl = (partnerOps.planTemplates || []).find(t => String(t.id) === String(id));
  if (!tpl || !await uiConfirm(`Vorlage „${tpl.name}“ löschen? Bereits geplante Aufträge bleiben unverändert.`)) return;
  const { error } = await supabaseClient.from('partner_plan_templates').delete().eq('id', tpl.id);
  if (error) { alert(`Löschen fehlgeschlagen: ${error.message}`); return; }
  partnerOps.planTemplates = partnerOps.planTemplates.filter(t => String(t.id) !== String(tpl.id));
  renderPartnerPlanTemplateSelect();
}

// ----- Wunschliste des Hallenadmins: wiederkehrende Wünsche, per Klick in die Auftragsbeschreibung -----
export const wishKey = w => String(w).trim().toLowerCase();
export function partnerPlanWishLines() {
  return document.getElementById('partner-plan-wishes-input').value.split('\n').map(w => w.trim()).filter(Boolean);
}

export function renderPartnerPlanWishSuggestions() {
  const box = document.getElementById('partner-plan-wish-suggestions');
  if (!box) return;
  const editBtn = document.getElementById('partner-wish-edit-btn');
  const list = partnerOps.wishTemplates || [];
  if (editBtn) {
    editBtn.textContent = partnerWishEditMode ? 'Fertig' : 'Bearbeiten';
    editBtn.classList.toggle('hidden', !list.length);
  }
  if (partnerOps.wishError) {
    box.innerHTML = `<p class="text-xs text-red-300">Wunschliste nicht verfügbar (${escapeHtmlText(partnerOps.wishError)}). supabase_partner_board.sql erneut ausführen.</p>`;
    return;
  }
  if (!list.length) {
    box.innerHTML = '';
    return;
  }
  const current = new Set(partnerPlanWishLines().map(wishKey));
  box.innerHTML = list.map(t => {
    const id = escapeHtmlText(t.id);
    if (partnerWishEditMode) {
      return `<button type="button" data-on-click="deletePartnerWishTemplate('${id}')" aria-label="${escapeHtmlText(t.text)} aus der Wunschliste entfernen" class="ps-chip weg" data-i18n-skip>✕ ${escapeHtmlText(t.text)}</button>`;
    }
    const on = current.has(wishKey(t.text));
    return `<button type="button" data-on-click="togglePartnerPlanWish('${id}')" aria-pressed="${on}" class="ps-chip${on ? ' an' : ''}" data-i18n-skip>${escapeHtmlText(t.text)}</button>`;
  }).join('');
}

// Antippen fügt den Wunsch als Zeile hinzu, erneutes Antippen entfernt ihn wieder
export function togglePartnerPlanWish(id) {
  const t = (partnerOps.wishTemplates || []).find(x => String(x.id) === String(id));
  if (!t) return;
  const input = document.getElementById('partner-plan-wishes-input');
  const lines = partnerPlanWishLines();
  const has = lines.some(l => wishKey(l) === wishKey(t.text));
  input.value = (has ? lines.filter(l => wishKey(l) !== wishKey(t.text)) : [...lines, t.text]).join('\n');
  renderPartnerPlanWishSuggestions();
}

export function togglePartnerWishEdit() {
  assignPartnerWishEditMode(!partnerWishEditMode);
  renderPartnerPlanWishSuggestions();
}

export async function addPartnerWishTemplate() {
  const field = document.getElementById('partner-wish-new');
  const text = field.value.trim().slice(0, 300);
  if (!text || !partnerOps.gymId) return;
  const existing = (partnerOps.wishTemplates || []).find(t => wishKey(t.text) === wishKey(text));
  if (!existing) {
    const { data, error } = await supabaseClient.from('partner_wish_templates')
      .insert({ gym_id: partnerOps.gymId, text }).select('id, text, created_at').single();
    if (error) { alert(`Konnte nicht zur Wunschliste hinzugefügt werden: ${error.message}`); return; }
    partnerOps.wishTemplates = [...(partnerOps.wishTemplates || []), data];
  }
  field.value = '';
  assignPartnerWishEditMode(false);
  // Neuer Eintrag wird direkt auch für diesen Auftrag übernommen
  const lines = partnerPlanWishLines();
  if (!lines.some(l => wishKey(l) === wishKey(text))) document.getElementById('partner-plan-wishes-input').value = [...lines, existing ? existing.text : text].join('\n');
  renderPartnerPlanWishSuggestions();
}

export async function deletePartnerWishTemplate(id) {
  const { error } = await supabaseClient.from('partner_wish_templates').delete().eq('id', id);
  if (error) { alert(`Löschen fehlgeschlagen: ${error.message}`); return; }
  partnerOps.wishTemplates = (partnerOps.wishTemplates || []).filter(t => String(t.id) !== String(id));
  if (!partnerOps.wishTemplates.length) assignPartnerWishEditMode(false);
  renderPartnerPlanWishSuggestions();
}

export async function savePartnerPlanEntry(e) {
  e.preventDefault();
  const fail = text => partnerPlanModalMsg(text);
  const dayInput = document.getElementById('partner-plan-day-input');
  const day = dayInput.value;
  const form = readPartnerPlanForm();
  if (!day || day < dayInput.min || day > dayInput.max) { fail('Dieser Tag liegt außerhalb des Plans.'); return; }
  if (!form.sector_name) { fail('Bitte wähle eine Wand.'); return; }
  const row = { gym_id: partnerOps.gymId, day, ...form, updated_at: new Date().toISOString() };
  // Neue Einträge bekommen ihre ID schon hier: bricht die Verbindung ab, nachdem der Server gespeichert hat,
  // überschreibt der zweite Versuch denselben Eintrag statt einen doppelten anzulegen
  const newId = partnerPlanEditingId ? null : (crypto.randomUUID ? crypto.randomUUID() : null);
  const send = () => (partnerPlanEditingId
    ? supabaseClient.from('partner_plan_entries').update(row).eq('id', partnerPlanEditingId)
    : newId
      ? supabaseClient.from('partner_plan_entries').upsert({ ...row, id: newId }, { onConflict: 'id' })
      : supabaseClient.from('partner_plan_entries').insert(row)
  ).select(PLAN_ENTRY_COLUMNS).single();
  const isNetworkError = err => /NetworkError|Failed to fetch|Load failed|fetch/i.test(err?.message || '');
  const saveBtn = e.submitter || e.target.querySelector('button[type="submit"]');
  if (saveBtn) saveBtn.disabled = true;
  let { data, error } = await send();
  if (error && isNetworkError(error) && (partnerPlanEditingId || newId)) {
    await new Promise(r => setTimeout(r, 800));
    ({ data, error } = await send());
  }
  if (saveBtn) saveBtn.disabled = false;
  if (error) {
    fail(isNetworkError(error)
      ? 'Keine Verbindung zur Datenbank – bitte Internetverbindung prüfen und erneut speichern. (Werbeblocker oder Firefox-Tracking-Schutz können Anfragen ebenfalls blockieren.)'
      : `Speichern fehlgeschlagen: ${error.message}`);
    return;
  }
  partnerOps.entries = partnerOps.entries.filter(x => String(x.id) !== String(data.id)).concat(data).sort((a, b) => a.day.localeCompare(b.day));
  closeModal('partner-plan-modal');
  assignPartnerPlanMonthOffset(planMonthOffsetOf(data.day));
  assignPartnerPlanSelectedDay(data.day);
  renderPartnerOps();
}

export async function deletePartnerPlanEntry() {
  if (!partnerPlanEditingId || !await uiConfirm('Diesen Auftrag löschen?')) return;
  const { error } = await supabaseClient.from('partner_plan_entries').delete().eq('id', partnerPlanEditingId);
  if (error) { partnerPlanModalMsg(`Löschen fehlgeschlagen: ${error.message}`); return; }
  partnerOps.entries = partnerOps.entries.filter(x => String(x.id) !== String(partnerPlanEditingId));
  assignPartnerPlanEditingId(null);
  closeModal('partner-plan-modal');
  renderPartnerOps();
}

export async function setPartnerPlanPublished(on) {
  if (!partnerOpsIsAdmin() || !partnerOps.gymId) return;
  const month = planMonthStart(partnerPlanMonthOffset);
  const monthKey = planIsoDay(month);
  const name = month.toLocaleDateString(uiLocale(), { month: 'long' });
  if (!await uiConfirm(on
    ? `Plan für ${name} freigeben? Das Team sieht ihn danach; spätere Änderungen werden als „geändert“ markiert.`
    : `Freigabe für ${name} zurückziehen? Das Team sieht den Plan dann nicht mehr.`)) return;
  const now = new Date().toISOString();
  const { error } = on
    ? await supabaseClient.from('partner_plan_months').upsert({ gym_id: partnerOps.gymId, month: monthKey, published_at: now }, { onConflict: 'gym_id,month' })
    : await supabaseClient.from('partner_plan_months').delete().eq('gym_id', partnerOps.gymId).eq('month', monthKey);
  if (error) { alert(`Konnte nicht gespeichert werden: ${error.message}`); return; }
  if (on) partnerOps.months[monthKey] = now;
  else delete partnerOps.months[monthKey];
  renderPartnerOps();
}

// ---------- Sektorstatus: "wird umgeschraubt" / "diese Woche neu" / "Routen veraltet" ----------

export function getSectorStatus(gymName, sectorName) {
  const gym = scales[gymName];
  const entry = (gym?.isPartner || gym?.isCommunity) ? gym.sectorStatus?.[sectorName] : null;
  if (!entry) return null;
  if (entry.status === 'new' && entry.updatedAt && Date.now() - new Date(entry.updatedAt).getTime() > SECTOR_NEW_DAYS * 864e5) return null;
  return entry.status;
}

// Nutzer*innen sehen an Wänden im Umbau keine Routen; Admin & Setter sehen weiterhin alles
export function routeHiddenBySectorStatus(route, gymName) {
  const gym = scales[gymName];
  if (!(gym?.isPartner || gym?.isCommunity) || canSetSectorStatus(gymName)) return false;
  if (!Object.values(gym.sectorStatus || {}).some(e => e.status === 'resetting')) return false;
  let sector = route.sectorName;
  if (!sector) sector = findRouteSector(gymName, null, Number(route.posX), Number(route.posY), routeLevel(route))?.name || null;
  return !!sector && getSectorStatus(gymName, sector) === 'resetting';
}

// Wand als „Routen veraltet“ markiert: Routen bleiben für alle sichtbar, aber abgeblendet (karte-bau.js)
export function routeInOutdatedSector(route, gymName) {
  const gym = scales[gymName];
  if (!(gym?.isPartner || gym?.isCommunity)) return false;
  if (!Object.values(gym.sectorStatus || {}).some(e => e.status === 'outdated')) return false;
  let sector = route.sectorName;
  if (!sector) sector = findRouteSector(gymName, null, Number(route.posX), Number(route.posY), routeLevel(route))?.name || null;
  return !!sector && getSectorStatus(gymName, sector) === 'outdated';
}


export function sectorNamesForGym(gymName) {
  const fromMap = gymAllSectors(gymName).map(e => e.sec.name).filter(Boolean);
  return [...new Set([...fromMap, ...(scales[gymName]?.zones || [])])];
}

export let sectorStatusGym = null;   // Halle des Fensters: die der Karte oder von der Personal-Startseite aus
export function openSectorStatusModal(gym = getMapGymName()) {
  sectorStatusGym = gym;
  if (!canSetSectorStatus(gym)) { alert(scales[gym]?.isCommunity ? 'Den Sektorstatus ändern nur Mitglieder mit Routenrecht.' : 'Den Sektorstatus können nur Hallenadmin und Routesetter ändern.'); return; }
  document.getElementById('sector-status-gym').textContent = gym;
  document.getElementById('sector-status-msg').classList.add('hidden');
  renderSectorStatusList();
  openModal('sector-status-modal');
}

export function renderSectorStatusList() {
  const list = document.getElementById('sector-status-list');
  if (!list) return;
  const gym = sectorStatusGym;
  const names = sectorNamesForGym(gym);
  if (!names.length) { list.innerHTML = '<p class="py-2 text-xs text-slate-500">Noch keine Sektoren angelegt.</p>'; return; }
  const opt = (sec, value, label) => {
    const active = (getSectorStatus(gym, sec) || '') === value;
    return `<button type="button" data-sector="${escapeHtmlText(sec)}" data-status="${value}" data-on-click="setSectorStatus(this.dataset.sector, this.dataset.status)"
          class="${active ? 'on' : ''}" aria-pressed="${active}">${label}</button>`;
  };
  const row = sec => `
        <div class="ps-status"><b data-i18n-skip>${escapeHtmlText(sec)}</b>
          <div class="soc-seg">${opt(sec, '', 'Normal')}${opt(sec, 'resetting', 'Umbau')}${opt(sec, 'new', 'Neu')}${opt(sec, 'outdated', 'Veraltet')}</div></div>`;
  if (!gymHasLevels(gym)) { list.innerHTML = names.map(row).join(''); return; }
  const groups = gymLevels(gym).map(l => ({ title: mapLevelName(gym, l.id), names: (levelLayoutOf(mapLayouts[gym], l.id)?.sectors || []).map(sc => sc.name).filter(Boolean) }));
  const onMap = new Set(groups.flatMap(g => g.names));
  groups.push({ title: 'Ohne Karte', names: names.filter(n => !onMap.has(n)) });
  list.innerHTML = groups.filter(g => g.names.length).map(g =>
    `<p class="pt-3 pb-0.5 text-[10px] uppercase font-semibold tracking-wide text-slate-500">${escapeHtmlText(g.title)}</p>` + g.names.map(row).join('')).join('');
}

export async function setSectorStatus(sectorName, status) {
  const gym = sectorStatusGym;
  const scale = scales[gym];
  const msg = document.getElementById('sector-status-msg');
  if (!canSetSectorStatus(gym) || !scale?.db_id || !currentAuthUser) return;
  const now = new Date().toISOString();
  const { error } = status
    ? await supabaseClient.from('partner_sector_status').upsert(
        { gym_id: scale.db_id, sector_name: sectorName, status, updated_by: currentAuthUser.id, updated_at: now },
        { onConflict: 'gym_id,sector_name' })
    : await supabaseClient.from('partner_sector_status').delete().eq('gym_id', scale.db_id).eq('sector_name', sectorName);
  if (error) {
    if (msg) { msg.textContent = `Status konnte nicht gespeichert werden: ${error.message}`; msg.classList.remove('hidden'); }
    return;
  }
  scale.sectorStatus = scale.sectorStatus || {};
  if (status) scale.sectorStatus[sectorName] = { status, updatedAt: now };
  else delete scale.sectorStatus[sectorName];
  if (scale.isCommunity) logCommunityActivity(gym, 'community_reset', sectorName, status || 'cleared').then(() => loadCommunityFeed());
  renderSectorStatusList();
  if (currentTab === 'map' && getMapGymName() === gym) { renderMapVector(); renderMapPins(gym); } else renderMapViewSpaeter();
  renderPersonalHome();
}

export function openPartnerGymModal() {
  const input = document.getElementById('partner-gym-code');
  const status = document.getElementById('partner-gym-code-status');
  if (input) input.value = '';
  if (status) { status.classList.add('hidden'); status.innerText = ''; }
  openModal('partner-gym-modal');
}

export async function activatePartnerGymCode() {
  const code = document.getElementById('partner-gym-code')?.value.trim();
  const status = document.getElementById('partner-gym-code-status');
  if (!status) return;
  if (!currentAuthUser) {
    status.innerText = 'Bitte melde dich an, um eine Partnerhalle freizuschalten.';
    status.classList.remove('hidden');
    return;
  }
  if (!code) {
    status.innerText = 'Bitte gib den Wochen-Code ein.';
    status.classList.remove('hidden');
    return;
  }
  const button = document.querySelector('#partner-gym-modal button[data-on-click="activatePartnerGymCode()"]');
  if (button) button.disabled = true;
  status.innerText = 'Code wird geprüft …';
  status.classList.remove('hidden');
  try {
    const { data, error } = await supabaseClient.rpc('partner_activate_gym', { p_code: code });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row?.activated || !row.gym_id) throw new Error('Der Code ist ungültig oder abgelaufen.');
    await fetchAllUserDataFromSupabase();
    const gymName = Object.keys(scales).find(name => String(scales[name].db_id) === String(row.gym_id));
    if (!gymName || !scales[gymName].isPartner) throw new Error('Zugang aktiv, aber das Hallenprofil konnte nicht geladen werden.');
    closeModal('partner-gym-modal');
    selectPartnerGym(gymName);
    ptTipsStart();   // Hinweise zur Partnerhalle (Weg 3 bzw. erstes Freischalten auf diesem Gerät)
  } catch (error) {
    status.innerText = error.message || 'Der Code konnte nicht geprüft werden.';
  } finally {
    if (button) button.disabled = false;
  }
}

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
export function setPartnerPlanAvgOpen(open) { partnerPlanAvgOpen = open; }
