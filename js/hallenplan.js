/* Boulderlytics – Hallenbetrieb: Hallenplan, Aufträge, Vorlagen, Wunschliste, Sektorstatus.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './partnerhallen.js'; // Ladereihenfolge: dieses Modul läuft direkt nach partnerhallen.js
import { supabaseClient } from './supabase-start.js';
import { findRouteSector } from './helfer.js';
import { CONSTRUCTION_ICON_SVG, OUTDATED_ICON_SVG, PLAN_ENTRY_COLUMNS, PLAN_MONTHS_AHEAD, SECTOR_NEW_DAYS,
  assignPartnerOps, assignPartnerPlanEditingId, assignPartnerPlanHighlightDay, assignPartnerPlanListOpen,
  assignPartnerPlanMonthOffset, assignPartnerPlanSelectedDay, assignPartnerWishEditMode, currentAuthUser,
  gymAllSectors, gymHasLevels, gymLevels, levelLayoutOf, mapLayouts, mapLevelName, partnerAdminData, partnerOps,
  partnerPlanEditingId, partnerPlanHighlightDay, partnerPlanListOpen, partnerPlanMonthOffset, partnerPlanSelectedDay,
  partnerWishEditMode, routeLevel, scales, uiLocale } from './kern.js';
import { fetchAllUserDataFromSupabase } from './sync.js';
import { closeMapEditMenu, partnerUiRole } from './navigation.js';
import { getMapGymName, renderMapVector } from './karte-ansicht.js';
import { renderMapPins } from './karte-bau.js';
import { TAG_HOLD_LABELS, escapeHtmlText, jsAttrArg, styleLabel } from './routen.js';
import { closeModal, openModal } from './anmeldung.js';
import { loadCommunityFeed, logCommunityActivity } from './community.js';
import { ptTipsStart } from './startseite.js';
import { canSetSectorStatus, isPartnerSetter, renderPartnerAdminHome, renderPartnerSetterHome,
  selectPartnerGym } from './partnerhallen.js';
import { DAY_MS, PARTNER_STAT_HOLDS, PARTNER_STAT_STYLES, computePartnerStats, gymGradeLevels,
  partnerDeviationListHtml, partnerStatDeviations, routeSectorName, routeSetTs } from './hallenstatistik.js';
// ---------- Ende Importe ----------

// ---------- Hallenbetrieb: Hallenplan ----------
// Reine Kommunikation zwischen Hallenadmin und Routesettern – bewusst ohne Verknüpfung mit gesetzten Routen.
// Geplant wird wie im Schichtplan: laufender und nächster Monat. Ein Monat wird erst nach Freigabe für das Team sichtbar.
export function partnerOpsGymName() {
  if (partnerUiRole === 'hall_admin') return Object.keys(scales).find(n => scales[n].isPartner && scales[n].isOwner && scales[n].db_id) || null;
  if (partnerUiRole === 'routesetter') return Object.keys(scales).find(n => scales[n].isPartner && isPartnerSetter(n) && scales[n].db_id) || null;
  return null;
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
export function planFmtDate(value) { return new Date(value).toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit' }); }

export async function loadPartnerOps(force = false) {
  const name = partnerOpsGymName();
  const gymId = name && currentAuthUser ? String(scales[name].db_id) : null;
  const key = gymId ? `${gymId}|${currentAuthUser.id}` : null;
  if (!force && partnerOps.key === key) return;
  assignPartnerOps({ key, gymId, entries: [], months: {}, wishTemplates: [], planTemplates: [], wishError: null, error: null, loading: !!key });
  if (!key) return;
  const from = planIsoDay(planMonthStart(0));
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
  partnerOps.planTemplates = templates.data || [];
  if (templates.error) console.warn('Auftragsvorlagen konnten nicht geladen werden:', templates.error.message);
  const err = entries.error || months.error;
  if (err) {
    partnerOps.error = err.message;
  } else {
    partnerOps.entries = entries.data || [];
    (months.data || []).forEach(m => { partnerOps.months[m.month] = m.published_at; });
  }
  renderPartnerOps();
}

export function renderPartnerOps() {
  const section = document.getElementById('partner-ops');
  if (!section) return;
  const show = !!currentAuthUser && !!partnerOpsGymName();
  // Der Hallenplan steht in Admin- und Setter-Ansicht ganz oben: in den Platzhalter der aktiven Ansicht hängen
  const homeId = partnerOpsIsAdmin() ? 'partner-home-admin' : 'partner-home-setter';
  const slot = document.querySelector(`#${homeId} [data-partner-plan-slot]`);
  if (slot && section.parentElement !== slot) slot.append(section);
  section.classList.toggle('hidden', !show);
  if (show) loadPartnerOps();
  const notice = document.getElementById('partner-ops-notice');
  if (notice) {
    notice.classList.toggle('hidden', !partnerOps.error);
    notice.textContent = partnerOps.error
      ? `Der Hallenplan konnte nicht geladen werden (${partnerOps.error}). Falls noch nicht geschehen: supabase_partner_board.sql im Supabase SQL-Editor ausführen.`
      : '';
  }
  if (show) renderPartnerPlan();
  if (partnerOpsIsAdmin()) renderPartnerAdminHome();  // Farbpunkte der Setter wie im Hallenplan
  renderPartnerSetterMine();
  renderPartnerAdminDeviations();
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
  renderPartnerPlan();
}
export async function togglePartnerPlanSharing(on) {
  if (!await savePartnerPlanSettings({ shareShifts: !!on })) alert('Die Einstellung konnte nicht gespeichert werden. Falls noch nicht geschehen: supabase_partner_board.sql im Supabase SQL-Editor ausführen.');
  renderPartnerPlan();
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

// Unter dem Kalender: wer welche Farbe hat, und die Schalter für die Sicht auf fremde Einsätze
export function partnerPlanLegendHtml(entries, admin) {
  const me = currentAuthUser?.id;
  const seen = new Map();
  entries.forEach(e => (e.setters || []).forEach(s => { if (s.id && !seen.has(s.id)) seen.set(s.id, s.id === me ? 'Du' : s.name); }));
  const legend = [...seen.entries()].sort((a, b) => (a[0] === me ? -1 : b[0] === me ? 1 : String(a[1]).localeCompare(String(b[1]), 'de')))
    .map(([id, name]) => `<span class="inline-flex items-center gap-1 text-[10px] text-slate-300"><span class="inline-block h-2.5 w-2.5 rounded-sm" style="background:${partnerPlanSetterColor(id)}"></span>${escapeHtmlText(name)}</span>`).join('');
  const sharing = partnerPlanSharing();
  const sw = (checked, disabled, onchange, label, hint) => `
        <label class="flex items-start gap-2 text-[11px] ${disabled ? 'text-slate-500' : 'text-slate-300'} ${disabled ? '' : 'cursor-pointer'}">
          <input type="checkbox" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''} data-on-change="${onchange}" class="mt-0.5 h-3.5 w-3.5 flex-shrink-0 accent-emerald-500">
          <span>${label}${hint ? `<span class="block text-[10px] text-slate-500">${hint}</span>` : ''}</span>
        </label>`;
  const toggle = admin
    ? sw(sharing, partnerOps.planSettingsMissing, 'togglePartnerPlanSharing(this.checked)', 'Setter sehen die Einsätze der anderen',
        sharing ? 'Jeder Setter kann die Einsätze der anderen für sich ausblenden.' : 'Setter sehen nur ihre eigenen Einsätze.')
    : sw(partnerPlanShowOthers(), !sharing, 'togglePartnerPlanShowOthers(this.checked)', 'Einsätze der anderen anzeigen',
        sharing ? '' : 'Vom Hallenadmin nicht freigegeben.');
  return `
        <div class="mt-2 space-y-2">
          ${legend ? `<div class="flex flex-wrap gap-x-3 gap-y-1">${legend}</div>` : ''}
          ${toggle}
        </div>`;
}

export function setPartnerPlanMonth(offset) {
  assignPartnerPlanMonthOffset(Math.max(0, Math.min(PLAN_MONTHS_AHEAD, offset)));
  assignPartnerPlanSelectedDay(null);
  renderPartnerPlan();
}

export function selectPartnerPlanDay(iso) {
  assignPartnerPlanSelectedDay(iso);
  assignPartnerPlanHighlightDay(iso);
  assignPartnerPlanListOpen(true);   // Klick im Kalender klappt die Liste auf und hebt die Termine des Tages hervor
  renderPartnerPlan();
  // Setter: zum hervorgehobenen Termin scrollen (Hallenadmin bekommt ohnehin den Auftrag im Dialog)
  if (!partnerOpsIsAdmin()) partnerPlanScrollToHighlight();
}
export function partnerPlanScrollToHighlight() {
  const el = document.querySelector('#partner-plan-day [data-plan-hl="1"]') || document.getElementById('partner-plan-day');
  el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}
export function togglePartnerPlanList() {
  assignPartnerPlanListOpen(!partnerPlanListOpen);
  renderPartnerPlanDay();
}

export function renderPartnerPlan() {
  const tabs = document.getElementById('partner-plan-month-tabs');
  const bar = document.getElementById('partner-plan-month-bar');
  const cal = document.getElementById('partner-plan-calendar');
  const dayBox = document.getElementById('partner-plan-day');
  if (!tabs || !bar || !cal || !dayBox) return;
  const admin = partnerOpsIsAdmin();

  // Monatswähler: ‹ Monat › – zurück bis zum laufenden Monat, vor bis PLAN_MONTHS_AHEAD Monate
  assignPartnerPlanMonthOffset(Math.max(0, Math.min(PLAN_MONTHS_AHEAD, partnerPlanMonthOffset)));
  const shown = planMonthStart(partnerPlanMonthOffset);
  const shownName = shown.toLocaleDateString(uiLocale(), shown.getFullYear() === new Date().getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' });
  const arrow = (dir, disabled, label) => `<button type="button" data-on-click="setPartnerPlanMonth(${partnerPlanMonthOffset + dir})" ${disabled ? 'disabled' : ''} aria-label="${label}" title="${label}"
          class="rounded-lg px-2 py-1 text-xs font-bold ${disabled ? 'text-slate-600' : 'text-slate-300 hover:bg-slate-700'}">${dir < 0 ? '‹' : '›'}</button>`;
  tabs.innerHTML = `${arrow(-1, partnerPlanMonthOffset <= 0, 'Vorheriger Monat')}
        <span class="min-w-[6.5rem] self-center rounded-lg bg-emerald-600 px-2.5 py-1 text-center text-[10px] font-semibold text-white" aria-live="polite">${escapeHtmlText(shownName)}</span>
        ${arrow(1, partnerPlanMonthOffset >= PLAN_MONTHS_AHEAD, 'Nächster Monat')}`;

  if (partnerOps.loading) { bar.innerHTML = ''; cal.innerHTML = '<p class="text-[11px] text-slate-500">Lädt …</p>'; dayBox.innerHTML = ''; return; }

  const month = planMonthStart(partnerPlanMonthOffset);
  const monthKey = planIsoDay(month);
  const monthName = month.toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' });
  const published = partnerOps.months[monthKey];
  const btn = 'rounded-lg border border-slate-600 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700';
  if (admin) {
    bar.innerHTML = published
      ? `<span class="text-emerald-400">● Freigegeben am ${planFmtDate(published)} – Änderungen sieht das Team sofort.</span><button type="button" class="${btn}" data-on-click="setPartnerPlanPublished(false)">Freigabe zurückziehen</button>`
      : `<span class="text-slate-300">○ Entwurf – für das Team noch nicht sichtbar</span><button type="button" class="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-white" data-on-click="setPartnerPlanPublished(true)">${escapeHtmlText(month.toLocaleDateString(uiLocale(), { month: 'long' }))} freigeben</button>`;
  } else {
    bar.innerHTML = published
      ? `<span class="text-slate-400">Freigegeben am ${planFmtDate(published)}</span>`
      : `<span class="text-slate-500">Der Plan für ${escapeHtmlText(monthName)} ist noch nicht freigegeben.</span>`;
    if (!published) { cal.innerHTML = ''; dayBox.innerHTML = ''; return; }
  }

  if (admin) ensurePartnerPlanSetterColors();
  const byDay = {};
  // Setter sehen fremde Einsätze nur mit Freigabe des Admins und eigenem Schalter
  const showOthers = partnerPlanShowOthers();
  const calEntries = partnerPlanVisibleEntries().filter(e => showOthers || partnerPlanIsMine(e));
  calEntries.forEach(e => { (byDay[e.day] = byDay[e.day] || []).push(e); });
  const today = planIsoDay(new Date());
  if (!partnerPlanSelectedDay || planMonthKeyOf(partnerPlanSelectedDay) !== monthKey) {
    assignPartnerPlanSelectedDay(partnerPlanMonthOffset === 0 ? today : monthKey);
  }
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const lead = (month.getDay() + 6) % 7;  // Woche beginnt am Montag
  const weekdays = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(uiLocale(), { weekday: 'short' }).slice(0, 2));
  let cells = '<div></div>'.repeat(lead);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = planIsoDay(new Date(month.getFullYear(), month.getMonth(), d));
    const list = byDay[iso] || [];
    const selected = iso === partnerPlanSelectedDay;
    // Hallenadmin: ein Klick auf einen Termin öffnet direkt den Auftrag, ein Klick auf die freie Fläche
    // des Tages plant dort eine neue Wand ein. Routesetter wählen per Klick nur den Tag aus.
    const dayAction = admin ? `selectPartnerPlanDay('${iso}'); openPartnerPlanEntry(null, '${iso}')` : `selectPartnerPlanDay('${iso}')`;
    // Termin in der Farbe seines Setters (mehrere Setter: Streifen); ohne Setter grau
    const chipCls = e => `truncate rounded px-0.5 text-left text-[9px] font-semibold leading-tight ${(e.setters || []).length ? '' : 'bg-slate-700 text-slate-300'}`;
    const chipTitle = e => escapeHtmlText(`${e.sector_name}: ${(e.setters || []).map(s => s.name).join(', ') || 'noch niemand eingeteilt'}`);
    const chips = list.slice(0, 2).map(e => admin
      ? `<button type="button" data-on-click="event.stopPropagation(); selectPartnerPlanDay('${iso}'); openPartnerPlanEntry(${jsAttrArg(e.id)})" title="${chipTitle(e)}" style="${partnerPlanEntryBg(e)}" class="${chipCls(e)} hover:brightness-110">${escapeHtmlText(e.sector_name)}</button>`
      : `<span title="${chipTitle(e)}" style="${partnerPlanEntryBg(e)}" class="${chipCls(e)}">${escapeHtmlText(e.sector_name)}</span>`).join('');
    cells += `
          <div role="button" tabindex="0" data-on-click="${dayAction}" data-on-keydown.self.enter.space.prevent="${dayAction}" aria-pressed="${selected}" ${admin ? 'title="Wand einplanen"' : ''}
            class="flex min-h-[3.25rem] min-w-0 cursor-pointer flex-col gap-0.5 rounded-md border p-1 text-left ${selected ? 'border-emerald-500 bg-emerald-500/10' : 'border-slate-700 bg-slate-900/40 hover:bg-slate-700/40'} ${iso < today ? 'opacity-50' : ''}">
            <span class="text-[10px] ${iso === today ? 'font-bold text-emerald-400' : 'text-slate-400'}">${d}</span>
            ${chips}${list.length > 2 ? `<span class="text-[9px] text-slate-500">+${list.length - 2}</span>` : ''}
          </div>`;
  }
  cal.innerHTML = `
        <div class="grid grid-cols-7 gap-1 text-center text-[10px] text-slate-500">${weekdays.map(w => `<span>${w}</span>`).join('')}</div>
        <div class="mt-1 grid grid-cols-7 gap-1">${cells}</div>
        ${partnerPlanLegendHtml(calEntries.filter(e => planMonthKeyOf(e.day) === monthKey), admin)}`;
  renderPartnerPlanDay();
}

// Ein Schraubtermin als Karte: Team · Vorgaben · Wünsche
export function partnerPlanEntryCardHtml(e, admin, highlighted) {
  if (!highlighted) {
    const others = (e.setters || []).filter(s => s.id !== currentAuthUser?.id).map(s => s.name);
    const who = partnerPlanIsMine(e) ? (others.length ? `Du mit ${others.join(', ')}` : 'Du') : (others.length ? others.join(', ') : 'noch niemand eingeteilt');
    return `
          <button type="button" data-on-click="selectPartnerPlanDay('${e.day}')" class="flex w-full items-center justify-between gap-3 rounded-lg border ${partnerPlanIsMine(e) ? 'border-emerald-500/40' : 'border-slate-700'} bg-slate-900/30 px-3 py-2 text-left hover:bg-slate-700/40">
            <span class="flex min-w-0 items-center gap-2.5">
              <span class="h-8 w-1.5 flex-shrink-0 rounded-full ${(e.setters || []).length ? '' : 'bg-slate-600'}" style="${partnerPlanEntryBg(e)}" aria-hidden="true"></span>
              <span class="min-w-0">
              <span class="block truncate text-sm font-semibold text-slate-100">${escapeHtmlText(e.sector_name)}</span>
              <span class="block truncate text-[11px] text-slate-400">${escapeHtmlText(who)}</span>
              </span>
            </span>
            <span class="flex-shrink-0 text-[11px] text-slate-500">Details ›</span>
          </button>`;
  }
  const published = partnerOps.months[planMonthKeyOf(e.day)];
  const changed = !admin && published && new Date(e.updated_at) > new Date(published);
  const setters = (e.setters || []).map(s => `<span class="rounded-full px-2 py-0.5 text-[10px] ${s.id === currentAuthUser?.id ? 'font-bold' : 'font-semibold'}" style="background:${partnerPlanSetterColor(s.id)};color:#0f172a">${escapeHtmlText(s.name)}</span>`).join('');
  const wishes = (e.wishes || []).map(w => `<li>${escapeHtmlText(w)}</li>`).join('');
  const targets = planTargetsBlockHtml(e.targets);
  const head = t => `<p class="text-[10px] font-semibold uppercase tracking-wide text-slate-500">${t}</p>`;
  const border = highlighted ? 'border-emerald-400 ring-2 ring-emerald-500/40' : partnerPlanIsMine(e) ? 'border-emerald-500/60' : 'border-slate-700';
  return `
          <div ${highlighted ? 'data-plan-hl="1"' : ''} ${admin ? `role="button" tabindex="0" data-on-click="openPartnerPlanEntry(${jsAttrArg(e.id)})" data-on-keydown.enter="openPartnerPlanEntry(${jsAttrArg(e.id)})"` : ''} class="space-y-3 rounded-lg border bg-slate-900/40 ${border} p-3 transition ${admin ? 'cursor-pointer hover:bg-slate-700/40' : ''}">
            <div class="flex items-start justify-between gap-2">
              <p class="text-base font-bold text-slate-100 [overflow-wrap:anywhere]">${escapeHtmlText(e.sector_name)}${changed ? ' <span class="ml-1 rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-semibold text-sky-300">geändert</span>' : ''}</p>
              ${admin ? '<span class="flex-shrink-0 text-[11px] text-emerald-400">Bearbeiten ›</span>' : ''}
            </div>
            <div class="space-y-1">${head('Team')}<div class="flex flex-wrap gap-1">${setters || '<span class="text-[10px] text-slate-500">Noch kein Setter eingeteilt</span>'}</div></div>
            ${targets ? `<div class="space-y-1">${head('Vorgaben')}${targets}</div>` : ''}
            ${wishes ? `<div class="space-y-1">${head('Wünsche')}<ul class="list-disc space-y-0.5 pl-4 text-xs text-slate-300">${wishes}</ul></div>` : ''}
          </div>`;
}

// Unter dem Kalender: ausklappbare Liste aller Schraubtermine, nach Tag gruppiert.
// Ein Klick auf einen Tag im Kalender klappt sie auf und hebt dessen Termine hervor.
// Hallenadmin sieht alle Termine, Setter ihre eigenen (die Einsätze der anderen stehen nur im Kalender).
export function renderPartnerPlanDay() {
  const box = document.getElementById('partner-plan-day');
  if (!box) return;
  const admin = partnerOpsIsAdmin();
  const monthKey = planIsoDay(planMonthStart(partnerPlanMonthOffset));
  const all = partnerPlanVisibleEntries().filter(e => (admin || partnerPlanIsMine(e)) && planMonthKeyOf(e.day) === monthKey)
    .slice().sort((a, b) => String(a.day).localeCompare(String(b.day)) || String(a.sector_name || '').localeCompare(String(b.sector_name || ''), 'de'));
  const today = planIsoDay(new Date());
  const hl = partnerPlanHighlightDay;
  const dayLabel = iso => planParseDay(iso).toLocaleDateString(uiLocale(), { weekday: 'long', day: '2-digit', month: '2-digit' });
  const open = partnerPlanListOpen;
  const monthName = planMonthStart(partnerPlanMonthOffset).toLocaleDateString(uiLocale(), { month: 'long' });
  const title = `${admin ? 'Schraubtermine' : 'Deine Schraubtermine'} im ${monthName}`;
  const toggle = `
        <button type="button" data-on-click="togglePartnerPlanList()" aria-expanded="${open}" class="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-900/40 px-3 py-2 text-left hover:bg-slate-700/40">
          <span class="text-sm font-semibold text-slate-200">${title} <span class="font-normal text-slate-500">(${all.length})</span></span>
          <svg class="h-4 w-4 flex-shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7"/></svg>
        </button>`;
  if (!open) { box.innerHTML = toggle; return; }
  const byDay = new Map();
  all.forEach(e => { if (!byDay.has(e.day)) byDay.set(e.day, []); byDay.get(e.day).push(e); });
  const hlEmpty = hl && !byDay.has(hl)
    ? `<p class="rounded-lg border border-dashed border-slate-700 px-3 py-2 text-[11px] text-slate-400">${escapeHtmlText(dayLabel(hl))}: ${admin ? 'nichts geplant.' : 'kein Einsatz für dich.'}</p>` : '';
  const groups = [...byDay.entries()].map(([iso, list]) => `
          <div class="space-y-2 ${iso < today && iso !== hl ? 'opacity-60' : ''}">
            <p class="text-xs font-semibold ${iso === hl ? 'text-emerald-400' : 'text-slate-300'}">${escapeHtmlText(dayLabel(iso))}${iso === today ? ' <span class="font-normal text-slate-500">· heute</span>' : ''}</p>
            ${list.map(e => partnerPlanEntryCardHtml(e, admin, iso === hl)).join('')}
          </div>`).join('');
  box.innerHTML = `${toggle}
        <div class="space-y-4 pt-1">
          ${hlEmpty}
          ${groups || `<p class="text-[11px] text-slate-500">In diesem Monat sind noch keine Schraubtermine angelegt.${admin ? ' Tippe im Kalender auf einen Tag, um eine Wand einzuplanen.' : ''}</p>`}
        </div>`;
}

// Hallenadmin: nur die Werte der Live-Halle, die gerade außerhalb der Zielvorgaben liegen – als Planungshilfe unter dem Plan
export function renderPartnerAdminDeviations() {
  const box = document.getElementById('partner-admin-deviations');
  if (!box) return;
  const gym = partnerOpsIsAdmin() && currentAuthUser ? partnerOpsGymName() : null;
  box.classList.toggle('hidden', !gym);
  if (!gym) { box.innerHTML = ''; return; }
  const id = escapeHtmlText(String(scales[gym].db_id));
  const { deviations, targetCount } = partnerStatDeviations(gym);
  const link = (label, fn) => `<button type="button" class="text-[11px] text-emerald-400 hover:text-emerald-300" data-on-click="${fn}('${id}')">${label}</button>`;
  const header = `
        <div class="flex items-center justify-between gap-2">
          <h3 class="text-sm font-semibold text-slate-200">🎯 Offene Zielvorgaben</h3>
          ${targetCount ? link('Statistik ›', 'openPartnerAdminStats') : ''}
        </div>`;
  if (!targetCount) {
    box.innerHTML = `${header}<p class="text-[11px] text-slate-500">Noch keine Zielvorgaben festgelegt. ${link('Zielvorgaben festlegen ›', 'openPartnerTargetsModal')}</p>`;
    return;
  }
  if (!deviations.length) {
    box.innerHTML = `${header}<p class="text-[11px] text-emerald-400">✓ Die Live-Halle liegt in allen Zielvorgaben.</p>`;
    return;
  }
  box.innerHTML = `${header}
        <p class="text-[11px] text-slate-500">Diese Werte liegen in der Live-Halle außerhalb der Vorgaben – beim Planen berücksichtigen.</p>
        <div class="space-y-2">${partnerDeviationListHtml(deviations)}</div>`;
}

// Routesetter: „Deine Aufträge“ – die nächsten festgelegten Einsätze direkt unter dem Plan
export function renderPartnerSetterMine() {
  const box = document.getElementById('partner-setter-mine');
  if (!box) return;
  const show = partnerUiRole === 'routesetter' && !!currentAuthUser && !!partnerOpsGymName();
  box.classList.toggle('hidden', !show);
  if (!show) { box.innerHTML = ''; return; }
  const today = planIsoDay(new Date());
  const mine = partnerOps.loading ? [] : partnerPlanVisibleEntries().filter(e => e.day >= today && partnerPlanIsMine(e)).slice(0, 8);
  const empty = partnerOps.loading ? 'Lädt …' : 'Im freigegebenen Plan ist dir gerade kein Auftrag zugeteilt.';
  box.innerHTML = `
        <h3 class="text-sm font-semibold text-slate-200">Deine Aufträge</h3>
        ${mine.length ? `<div class="divide-y divide-slate-700/50">${mine.map(e => `
          <button type="button" data-on-click="jumpToPartnerPlanDay('${e.day}')" class="flex w-full items-start justify-between gap-3 py-2 text-left">
            <span class="min-w-0">
              <span class="block text-xs text-slate-200"><b class="text-slate-100">${escapeHtmlText(planParseDay(e.day).toLocaleDateString(uiLocale(), { weekday: 'short', day: '2-digit', month: '2-digit' }))}</b> · ${escapeHtmlText(e.sector_name)}</span>

            </span>
            <span class="flex-shrink-0 text-[11px] text-emerald-400">›</span>
          </button>`).join('')}</div>` : `<p class="text-[11px] text-slate-500">${empty}</p>`}`;
}

export function jumpToPartnerPlanDay(iso) {
  assignPartnerPlanMonthOffset(Math.max(0, Math.min(PLAN_MONTHS_AHEAD, planMonthOffsetOf(iso))));
  assignPartnerPlanSelectedDay(iso);
  assignPartnerPlanHighlightDay(iso);
  assignPartnerPlanListOpen(true);
  renderPartnerPlan();
  const el = document.querySelector('#partner-plan-day [data-plan-hl="1"]') || document.getElementById('partner-plan-day');
  el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

export function partnerPlanSetterChoices() {
  const invites = partnerAdminData[String(partnerOps.gymId)]?.invites || [];
  const team = invites.filter(i => i.accepted_at && i.accepted_by).map(i => ({ id: i.accepted_by, name: i.name || i.email }));
  return [{ id: currentAuthUser?.id, name: `${partnerOpsMyName()} (ich)` }, ...team].filter(s => s.id);
}

// Fehler beim Aufbau des Dialogs sichtbar machen statt den Klick still zu verschlucken
export function openPartnerPlanEntry(id, day) {
  try {
    openPartnerPlanEntryUnsafe(id, day);
  } catch (error) {
    console.error('Planungsdialog konnte nicht geöffnet werden:', error);
    alert(`Der Planungsdialog konnte nicht geöffnet werden: ${error.message || error}`);
  }
}

export function openPartnerPlanEntryUnsafe(id, day) {
  if (!partnerOpsIsAdmin() || !partnerOps.gymId) {
    alert(partnerOps.error
      ? `Der Hallenplan ist nicht geladen (${partnerOps.error}). Bitte supabase_partner_board.sql im Supabase SQL-Editor ausführen und die Seite neu laden.`
      : 'Der Hallenplan ist noch nicht geladen. Bitte kurz warten und erneut versuchen.');
    return;
  }
  const entry = id ? partnerOps.entries.find(e => String(e.id) === String(id)) : null;
  assignPartnerPlanEditingId(entry ? entry.id : null);
  document.getElementById('partner-plan-modal-title').textContent = entry ? 'Planeintrag bearbeiten' : 'Wand einplanen';

  const dayInput = document.getElementById('partner-plan-day-input');
  dayInput.min = planIsoDay(planMonthStart(0));
  const last = planMonthStart(PLAN_MONTHS_AHEAD);
  dayInput.max = planIsoDay(new Date(last.getFullYear(), last.getMonth() + 1, 0));
  dayInput.value = entry?.day || day || partnerPlanSelectedDay || dayInput.min;

  document.getElementById('partner-plan-sector-input').value = entry?.sector_name || '';
  document.getElementById('partner-plan-sector-options').innerHTML = sectorNamesForGym(partnerOpsGymName())
    .map(s => `<option value="${escapeHtmlText(s)}"></option>`).join('');

  renderPartnerPlanSetterChips(entry?.setters || []);
  partnerPlanAvgOpen = false;
  partnerPlanAvgGroupOpen = {};
  partnerPlanAvgCache = { gym: null, sector: null, profile: null };  // Routen können sich seit dem letzten Öffnen geändert haben
  fillPartnerPlanTargets(entry?.targets || {});
  document.querySelectorAll('#partner-plan-targets details.pt-sec').forEach(d => { d.open = false; });  // Themen zugeklappt, Kurzfassung im Kopf
  document.getElementById('partner-plan-sector-input').oninput = renderPartnerPlanAverage;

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

export function renderPartnerPlanSetterChips(selected) {
  const assigned = new Set(selected.map(s => s.id));
  const choices = partnerPlanSetterChoices();
  // Bereits eingeteilte Setter, die nicht mehr im Team sind, bleiben sichtbar
  selected.forEach(s => { if (!choices.some(c => c.id === s.id)) choices.push(s); });
  document.getElementById('partner-plan-setter-options').innerHTML = choices.map(s => `
        <label class="cursor-pointer">
          <input type="checkbox" class="peer sr-only" value="${escapeHtmlText(s.id)}" data-name="${escapeHtmlText(s.name)}" ${assigned.has(s.id) ? 'checked' : ''}>
          <span class="inline-block rounded-full border border-slate-600 px-2.5 py-1 text-[11px] text-slate-300 peer-checked:border-emerald-400 peer-checked:bg-emerald-500/20 peer-checked:text-emerald-300 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500">${escapeHtmlText(s.name)}</span>
        </label>`).join('') + (choices.length <= 1 ? '<p class="w-full text-[10px] text-slate-500">Lade Routesetter über dein Hallenprofil ins Team ein, um sie hier einzuteilen.</p>' : '');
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

// Jedes Level, jeder Stil und jeder Grifftyp hat ein eigenes Zahlenfeld (wie bei den Zielvorgaben der Statistik)
export function planTargetRowHtml(group, key, count = '') {
  const field = 'w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-right text-xs text-slate-100 focus:border-emerald-500 focus:outline-none';
  const label = planTargetLabel(group, key);
  return `
        <label class="space-y-1 text-[11px] text-slate-400" data-target-row>
          <span class="block truncate" title="${escapeHtmlText(label)}">${escapeHtmlText(label)}</span>
          <input type="hidden" data-target-key value="${escapeHtmlText(key)}">
          <input type="number" data-target-count min="0" max="200" step="1" inputmode="numeric" placeholder="–" value="${count === '' || count == null ? '' : Number(count)}" aria-label="Anzahl ${escapeHtmlText(label)}" class="${field}">
        </label>`;
}

export function renderPartnerPlanTargetGroup(group, values) {
  const box = document.querySelector(`#partner-plan-targets [data-target-group="${group}"]`);
  if (!box) return;
  const opts = PLAN_TARGET_GROUPS[group].options();
  // Vorgabe mit einem Level, das es im Hallenprofil nicht mehr gibt, trotzdem anzeigen
  Object.keys(values || {}).forEach(k => { if (!opts.some(([o]) => o === k)) opts.push([k, planTargetLabel(group, k)]); });
  box.innerHTML = opts.length
    ? opts.map(([k]) => planTargetRowHtml(group, k, values?.[k] ?? '')).join('')
    : '<p class="col-span-full text-[11px] text-slate-500">Im Hallenprofil sind noch keine Level angelegt.</p>';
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
}

// Vorgaben nach Thema: Gesamtzahl, dann Level, Stil, Grifftyp – je eine Zeile mit Kurztext
export const PLAN_TARGET_TITLES = { grades: 'Level', styles: 'Stil', holds: 'Grifftyp' };
export function planTargetsGrouped(targets) {
  const t = targets || {};
  const out = [];
  if (t.total) out.push({ label: '', text: `${t.total} Routen gesamt` });
  Object.keys(PLAN_TARGET_GROUPS).forEach(g => {
    const items = Object.entries(t[g] || {});
    if (items.length) out.push({ label: PLAN_TARGET_TITLES[g], text: items.map(([k, n]) => `${n}× ${planTargetLabel(g, k)}`).join(', ') });
  });
  return out;
}
// Tagesdetail: große Gesamtzahl links, rechts je Thema eine Zeile mit Mengen-Pillen
export function planTargetsBlockHtml(targets) {
  const t = targets || {};
  const groups = Object.keys(PLAN_TARGET_GROUPS).map(g => [g, Object.entries(t[g] || {})]).filter(([, items]) => items.length);
  if (!t.total && !groups.length) return '';
  const gradeSum = Object.values(t.grades || {}).reduce((a, b) => a + b, 0);
  const free = t.total && t.grades && gradeSum < t.total ? t.total - gradeSum : 0;
  const pill = (n, label) => `<span class="inline-flex items-baseline gap-1 rounded-md border border-slate-600/70 bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-200"><b class="text-slate-50">${n}×</b>${escapeHtmlText(label)}</span>`;
  const rows = groups.map(([g, items]) => `
          <div class="flex items-start gap-2">
            <span class="w-16 flex-shrink-0 pt-0.5 text-[11px] text-slate-400">${PLAN_TARGET_TITLES[g]}</span>
            <span class="flex min-w-0 flex-1 flex-wrap gap-1">${items.map(([k, n]) => pill(n, planTargetLabel(g, k))).join('')}${g === 'grades' && free ? `<span class="px-1 py-0.5 text-[11px] text-slate-500">+ ${free} frei wählbar</span>` : ''}</span>
          </div>`).join('');
  return `
        <div class="flex items-stretch gap-3 rounded-lg border border-slate-700/70 bg-slate-800/50 p-2.5">
          ${t.total ? `<div class="flex w-16 flex-shrink-0 flex-col items-center justify-center rounded-md bg-emerald-500/10 py-1.5 text-center">
            <span class="text-2xl font-bold leading-none text-emerald-400">${t.total}</span>
            <span class="mt-1 text-[10px] leading-tight text-slate-400">Routen gesamt</span>
          </div>` : ''}
          <div class="min-w-0 flex-1 space-y-1.5 self-center">${rows || '<span class="text-[11px] text-slate-500">Keine weiteren Vorgaben – Level und Stil frei wählbar.</span>'}</div>
        </div>`;
}

// Kurzfassung der Vorgaben (eine Zeile)
export function planTargetsSummary(targets) {
  const t = targets || {};
  const parts = [];
  if (t.total) parts.push(`${t.total} Routen gesamt`);
  Object.keys(PLAN_TARGET_GROUPS).forEach(g => Object.entries(t[g] || {}).forEach(([k, n]) => parts.push(`${n}× ${planTargetLabel(g, k)}`)));
  return parts;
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
  const grades = avgBy(r => (r.grade ? [r.grade] : []));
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
export let partnerPlanAvgGroupOpen = {};  // aufgeklappte Kategorien im Ø-Profil (grades/styles/holds)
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
    box.innerHTML = `<p class="text-slate-500">Ø Für „${escapeHtmlText(sector)}“ gibt es noch keine Routen mit Schraubdatum – kein Durchschnittsprofil verfügbar.</p>`;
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
    const fb = group === 'grades' ? String(mapping[key] || '').trim().replace(/\s*[-–—]\s*/g, '–') : '';
    return `<button type="button" data-group="${group}" data-key="${escapeHtmlText(key)}" data-avg="${avg}" data-on-click="togglePartnerPlanAverageChip(this.dataset.group, this.dataset.key, Number(this.dataset.avg))" aria-pressed="${on}"
          class="rounded-full border px-2.5 py-1 text-[11px] transition ${on ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300' : 'border-slate-600 text-slate-200 hover:bg-slate-700'}">${on ? '✓ ' : ''}<b class="font-semibold">${escapeHtmlText(name)}</b>${fb ? ` <span class="text-slate-400">(Fb ${escapeHtmlText(fb)})</span>` : ''} <span class="${on ? 'text-emerald-300' : 'text-slate-400'}">Ø ${avg}×</span>${on && now !== avg ? ` <b>→ ${now}</b>` : ''}</button>`;
  };
  const allOn = partnerPlanAverageAllOn(profile, current);
  const totalRow = `
        <div class="flex items-center gap-2 pt-2">
          <span class="w-20 flex-shrink-0 text-[10px] font-semibold uppercase tracking-wide text-slate-400">Gesamt</span>
          ${chip('total', 'total', profile.targets.total)}
        </div>`;
  const sections = PLAN_AVG_SECTIONS.filter(s => s.group !== 'total').map(({ group, label }) => {
    const entries = sortKeys(group, Object.entries(profile.targets[group] || {}));
    if (!entries.length) return '';
    const marked = entries.filter(([key]) => current[group]?.[key] != null).length;
    return `
          <details ${partnerPlanAvgGroupOpen[group] ? 'open' : ''} data-on-toggle="setPartnerPlanAvgGroupOpen('${group}', this.open)" class="group/cat pt-2">
            <summary class="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
              <span class="text-slate-400 transition group-open/cat:rotate-90">›</span>
              <span class="text-[10px] font-semibold uppercase tracking-wide text-slate-300">${label}</span>
              <span class="text-[10px] text-slate-500">${entries.length} ${entries.length === 1 ? 'Ø-Wert' : 'Ø-Werte'}${marked ? ` · <span class="text-emerald-300">${marked} markiert</span>` : ''}</span>
            </summary>
            <div class="mt-1.5 flex flex-wrap gap-1.5 pl-4">${entries.map(([key, avg]) => chip(group, key, avg)).join('')}
              <button type="button" data-on-click="togglePartnerPlanAverageGroup('${group}')" class="rounded-full border border-dashed px-2.5 py-1 text-[11px] font-semibold transition ${marked === entries.length ? 'border-slate-500 text-slate-300 hover:bg-slate-700' : 'border-emerald-500/60 text-emerald-300 hover:bg-emerald-500/10'}">${marked === entries.length ? '✕ Alle abwählen' : '✓ Alle auswählen'}</button>
            </div>
          </details>`;
  }).join('');
  box.innerHTML = `
        <details ${partnerPlanAvgOpen ? 'open' : ''} data-on-toggle="setPartnerPlanAvgOpen(this.open)" class="group">
          <summary class="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
            <span class="text-slate-200"><b class="font-semibold">Ø Durchschnittsprofil</b> <span class="text-slate-500">· ${escapeHtmlText(sector)} · ${profile.cycles} ${profile.cycles === 1 ? 'Schraubzyklus' : 'Schraubzyklen'} seit ${planFmtDate(profile.since)}</span></span>
            <span class="text-slate-400 transition group-open:rotate-90">›</span>
          </summary>
          <button type="button" data-on-click="togglePartnerPlanAverageAll()" aria-pressed="${allOn}" class="mt-2 rounded-full border border-dashed px-2.5 py-1 text-[11px] font-semibold transition ${allOn ? 'border-slate-500 text-slate-300 hover:bg-slate-700' : 'border-emerald-500/60 text-emerald-300 hover:bg-emerald-500/10'}">${allOn ? '✕ Gesamtes Profil abwählen' : '✓ Gesamtes Profil übernehmen'}</button>
          <p class="mt-1.5 text-[10px] text-slate-500">Antippen übernimmt den Ø-Wert in die Vorgaben – dort kannst du ihn anschließend anpassen. Erneutes Antippen entfernt ihn wieder.</p>
          <div class="mt-1 space-y-1">${totalRow}${sections}</div>
        </details>`;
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

// „Alle auswählen“ übernimmt jeden noch nicht markierten Ø-Wert der Kategorie (bereits angepasste Werte bleiben);
// sind schon alle markiert, entfernt derselbe Chip sie wieder
export function togglePartnerPlanAverageGroup(group) {
  const profile = currentSectorAverageProfile();
  const entries = Object.entries(profile?.targets?.[group] || {});
  if (!entries.length) return;
  const current = readPartnerPlanTargets()[group] || {};
  const allOn = entries.every(([key]) => current[key] != null);
  entries.forEach(([key, avg]) => {
    if (allOn) removePartnerPlanTargetValue(group, key);
    else if (current[key] == null) setPartnerPlanTargetValue(group, key, avg);
  });
  onPartnerPlanTargetsChanged();
}

// Ist jeder Ø-Wert des Profils (Gesamtanzahl, Level, Stile, Grifftypen) in den Vorgaben markiert?
export function partnerPlanAverageAllOn(profile, current) {
  if (current.total == null) return false;
  return PLAN_AVG_SECTIONS.filter(s => s.group !== 'total')
    .every(({ group }) => Object.keys(profile.targets[group] || {}).every(key => current[group]?.[key] != null));
}

// „Gesamtes Profil übernehmen“ wie „Alle auswählen“, nur über alle Kategorien: fehlende Ø-Werte werden ergänzt,
// bereits angepasste bleiben; ist schon alles markiert, entfernt derselbe Chip das gesamte Profil wieder
export function togglePartnerPlanAverageAll() {
  const profile = currentSectorAverageProfile();
  if (!profile) return;
  const current = readPartnerPlanTargets();
  const allOn = partnerPlanAverageAllOn(profile, current);
  const totalInput = document.getElementById('partner-plan-total');
  if (allOn) totalInput.value = '';
  else if (current.total == null) totalInput.value = profile.targets.total;
  PLAN_AVG_SECTIONS.filter(s => s.group !== 'total').forEach(({ group }) => {
    Object.entries(profile.targets[group] || {}).forEach(([key, avg]) => {
      if (allOn) removePartnerPlanTargetValue(group, key);
      else if (current[group]?.[key] == null) setPartnerPlanTargetValue(group, key, avg);
    });
  });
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
  select.innerHTML = `<option value="">📋 Vorlage übernehmen …</option>` + list.map(t => `<option value="${escapeHtmlText(t.id)}">${escapeHtmlText(t.name)}</option>`).join('');
  document.getElementById('partner-plan-template-delete')?.classList.add('hidden');
}

export function applyPartnerPlanTemplate(id) {
  const tpl = (partnerOps.planTemplates || []).find(t => String(t.id) === String(id));
  document.getElementById('partner-plan-template-delete')?.classList.toggle('hidden', !tpl);
  if (!tpl) return;
  const d = tpl.data || {};
  document.getElementById('partner-plan-sector-input').value = d.sector_name || '';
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
    box.innerHTML = `<p class="text-[10px] text-red-300">Wunschliste nicht verfügbar (${escapeHtmlText(partnerOps.wishError)}). supabase_partner_board.sql erneut ausführen.</p>`;
    return;
  }
  if (!list.length) {
    box.innerHTML = '<p class="text-[10px] text-slate-500">Noch leer. Lege unten Wünsche an, die du immer wieder brauchst, z. B. „Newbie-Parcours anlegen“, „Level 9 schrauben“ oder „ein Dyno“.</p>';
    return;
  }
  const current = new Set(partnerPlanWishLines().map(wishKey));
  box.innerHTML = list.map(t => {
    const id = escapeHtmlText(t.id);
    if (partnerWishEditMode) {
      return `<button type="button" data-on-click="deletePartnerWishTemplate('${id}')" aria-label="${escapeHtmlText(t.text)} aus der Wunschliste entfernen" class="max-w-full truncate rounded-full border border-red-500/40 px-2.5 py-1 text-[11px] text-red-200 hover:bg-red-500/10">✕ ${escapeHtmlText(t.text)}</button>`;
    }
    const on = current.has(wishKey(t.text));
    return `<button type="button" data-on-click="togglePartnerPlanWish('${id}')" aria-pressed="${on}" class="max-w-full truncate rounded-full border px-2.5 py-1 text-[11px] transition ${on ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300' : 'border-slate-600 text-slate-300 hover:bg-slate-700'}">${on ? '✓' : '+'} ${escapeHtmlText(t.text)}</button>`;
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
  if (!day || day < dayInput.min || day > dayInput.max) { fail('Geplant werden kann der laufende und der nächste Monat.'); return; }
  if (!form.sector_name) { fail('Bitte einen Sektor angeben.'); return; }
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
  jumpToPartnerPlanDay(data.day);
}

export async function deletePartnerPlanEntry() {
  if (!partnerPlanEditingId || !await uiConfirm('Diesen Planeintrag löschen?')) return;
  const { error } = await supabaseClient.from('partner_plan_entries').delete().eq('id', partnerPlanEditingId);
  if (error) { partnerPlanModalMsg(`Löschen fehlgeschlagen: ${error.message}`); return; }
  partnerOps.entries = partnerOps.entries.filter(x => String(x.id) !== String(partnerPlanEditingId));
  assignPartnerPlanEditingId(null);
  closeModal('partner-plan-modal');
  renderPartnerPlan();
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
  renderPartnerPlan();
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

export function openSectorStatusModal() {
  closeMapEditMenu();
  const gym = getMapGymName();
  if (!canSetSectorStatus(gym)) { alert(scales[gym]?.isCommunity ? 'Den Sektorstatus ändern nur Mitglieder mit Routenrecht.' : 'Den Sektorstatus können nur Hallenadmin und Routesetter ändern.'); return; }
  document.getElementById('sector-status-gym').textContent = gym;
  document.getElementById('sector-status-msg').classList.add('hidden');
  renderSectorStatusList();
  openModal('sector-status-modal');
}

export function renderSectorStatusList() {
  const list = document.getElementById('sector-status-list');
  if (!list) return;
  const gym = getMapGymName();
  const names = sectorNamesForGym(gym);
  if (!names.length) { list.innerHTML = '<p class="py-2 text-xs text-slate-500">Noch keine Sektoren angelegt.</p>'; return; }
  const opt = (sec, value, label, activeCls) => {
    const active = (getSectorStatus(gym, sec) || '') === value;
    return `<button type="button" data-sector="${escapeHtmlText(sec)}" data-status="${value}" data-on-click="setSectorStatus(this.dataset.sector, this.dataset.status)"
          class="rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${active ? activeCls : 'border-slate-700 text-slate-400 hover:bg-slate-700'}" aria-pressed="${active}">${label}</button>`;
  };
  const row = sec => `
        <div class="flex flex-wrap items-center justify-between gap-2 py-2">
          <span class="text-sm font-semibold text-slate-100">${escapeHtmlText(sec)}</span>
          <div class="flex flex-wrap gap-1">
            ${opt(sec, '', 'Normal', 'border-slate-400 bg-slate-700 text-slate-100')}
            ${opt(sec, 'resetting', CONSTRUCTION_ICON_SVG + ' Umbau','border-amber-400 bg-amber-500/20 text-amber-300')}
            ${opt(sec, 'new', '✨ Neu', 'border-emerald-400 bg-emerald-500/20 text-emerald-300')}
            ${opt(sec, 'outdated', OUTDATED_ICON_SVG + ' Veraltet', 'border-slate-300 bg-slate-500/25 text-slate-200')}
          </div>
        </div>`;
  if (!gymHasLevels(gym)) { list.innerHTML = names.map(row).join(''); return; }
  const groups = gymLevels(gym).map(l => ({ title: mapLevelName(gym, l.id), names: (levelLayoutOf(mapLayouts[gym], l.id)?.sectors || []).map(sc => sc.name).filter(Boolean) }));
  const onMap = new Set(groups.flatMap(g => g.names));
  groups.push({ title: 'Ohne Karte', names: names.filter(n => !onMap.has(n)) });
  list.innerHTML = groups.filter(g => g.names.length).map(g =>
    `<p class="pt-3 pb-0.5 text-[10px] uppercase font-semibold tracking-wide text-slate-500">${escapeHtmlText(g.title)}</p>` + g.names.map(row).join('')).join('');
}

export async function setSectorStatus(sectorName, status) {
  const gym = getMapGymName();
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
  renderMapVector();
  renderMapPins(gym);
  renderPartnerSetterHome();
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
export function setPartnerPlanAvgGroupOpen(group, open) { partnerPlanAvgGroupOpen[group] = open; }
export function setPartnerPlanAvgOpen(open) { partnerPlanAvgOpen = open; }
