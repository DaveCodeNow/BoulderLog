/* Boulderlytics – Globaler Zustand, Skalen & Grade, Hallenprofile, Kletterfelder, Hallenkarte-Daten, Ebenen, Schraubwochen.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './ereignisse.js'; // Ladereihenfolge: dieses Modul läuft direkt nach ereignisse.js
import { supabaseClient } from './supabase-start.js';
import { applySectorInclines, hitSector, pointInPolygon, polygonBBox, polygonCentroid, tagArr } from './helfer.js';
import { getMapGymName, loadGuestMapPrefs } from './karte-ansicht.js';
import { escapeHtmlText, jsAttrArg } from './routen.js';
import { closeModal, openModal, showAppToast } from './anmeldung.js';
import { resetSeenToGuest } from './startseite.js';
import { renderGymScalesView } from './logbuch-hallen.js';
// ---------- Ende Importe ----------

export let currentAuthUser = null;

// GLOBALER STATE
// Neue Nutzer*innen starten ohne Hallenprofil
export const defaultScales = {};

// --- Defaults für neue Hallenprofile ---
export const DEFAULT_ZONES = ['Sektor A','Sektor B','Sektor C','Sektor D','Sektor E','Sektor F','Sektor G','Sektor H','Sektor I','Sektor J','Sektor K','Sektor L'];
export const DEFAULT_HALL_TO_FB = [
  { hall_scale: 1, fb: "2a - 3b" }, { hall_scale: 2, fb: "3c - 4b" }, { hall_scale: 3, fb: "4c - 5a" },
  { hall_scale: 4, fb: "5b - 5c" }, { hall_scale: 5, fb: "6a - 6a+" }, { hall_scale: 6, fb: "6b - 6b+" },
  { hall_scale: 7, fb: "6c - 6c+" }, { hall_scale: 8, fb: "7a - 7b" }, { hall_scale: 9, fb: "7b+ - 8b" }
];

// --- Lookup-Tabelle FB <-> V-Skala ---
export const FB_V_TABLE = [
  { fb: "1", v: "VB" }, { fb: "2", v: "VB" }, { fb: "3", v: "VB" },
  { fb: "4A", v: "V0" }, { fb: "4B", v: "V0" }, { fb: "4C", v: "V0" },
  { fb: "5A", v: "V1" }, { fb: "5B", v: "V1" }, { fb: "5C", v: "V2" },
  { fb: "6A", v: "V2" }, { fb: "6A+", v: "V3" }, { fb: "6B", v: "V3" }, { fb: "6B+", v: "V3" },
  { fb: "6C", v: "V4" }, { fb: "6C+", v: "V5" }, { fb: "7A", v: "V5" }, { fb: "7A+", v: "V6" },
  { fb: "7B", v: "V7" }, { fb: "7B+", v: "V8" }, { fb: "7C", v: "V9" }, { fb: "7C+", v: "V10" },
  { fb: "8A", v: "V11" }, { fb: "8A+", v: "V12" }, { fb: "8B", v: "V13" }, { fb: "8B+", v: "V14" },
  { fb: "8C", v: "V15" }, { fb: "8C+", v: "V16" }, { fb: "9A", v: "V17" }
];

export function normFbGrade(s) {
  let g = String(s || '').trim().toUpperCase().replace(/\s+/g, '');
  if (/^[123][ABC]\+?$/.test(g)) g = g[0];          // 1–3 kennen in der Tabelle keine Buchstaben
  return FB_V_TABLE.some(r => r.fb === g) ? g : null;
}
export function normVGrade(s) {
  const g = String(s || '').trim().toUpperCase().replace(/\s+/g, '');
  return FB_V_TABLE.some(r => r.v === g) ? g : null;
}
export const fbToDisplay = g => g.toLowerCase();
export function splitRange(s) {
  return String(s || '').split(/\s*[-–—]\s*/).map(x => x.trim()).filter(Boolean);
}
// "6a - 6a+" -> "V2 - V3"; gibt null zurück, wenn etwas nicht erkennbar ist
export function convertFbToV(str) {
  const parts = splitRange(str);
  if (!parts.length || parts.length > 2) return null;
  const vs = [];
  for (const p of parts) {
    const g = normFbGrade(p); if (!g) return null;
    vs.push(FB_V_TABLE.find(r => r.fb === g).v);
  }
  return vs.length === 2 && vs[0] !== vs[1] ? `${vs[0]} - ${vs[1]}` : vs[0];
}
// "V2 - V3" -> "5c - 6b+" (untere Grenze = erster FB-Grad der unteren V-Stufe, obere = letzter FB-Grad der oberen V-Stufe)
export function convertVToFb(str) {
  const parts = splitRange(str);
  if (!parts.length || parts.length > 2) return null;
  const gs = parts.map(normVGrade);
  if (gs.some(g => !g)) return null;
  const lo = FB_V_TABLE.find(r => r.v === gs[0]).fb;
  const hiRows = FB_V_TABLE.filter(r => r.v === gs[gs.length - 1]);
  const hi = hiRows[hiRows.length - 1].fb;
  return lo === hi ? fbToDisplay(lo) : `${fbToDisplay(lo)} - ${fbToDisplay(hi)}`;
}

// --- Stammhalle & Zusatzdaten pro Halle (V-Skala, Auto-Umrechnung) ---
// Stammhalle: angemeldet im Konto (Supabase user_metadata.home_gym_id = ID der Halle – gilt auf allen Geräten und
// übersteht Umbenennen), als Gast nur in diesem Browser (boulder_home_gym). Seit 20.12.2026; vorher nur im Browser.
export let homeGym = loadStorage('boulder_home_gym', '') || '';
export let homeGymSave = null;      // laufendes Speichern im Konto (das Laden der Hallen wartet darauf)
export let homeGymPending = '';     // als Stammhalle gewählte neue Halle, die noch keine Datenbank-ID hat
export let gymExtras = loadStorage('boulder_gym_extras', {});   // { hallenName: { mappingV: {...}, autoConvert: true } }
export let pendingMapGym = null;                                // z. B. nach Umbenennen einer Halle
// Hat die Person die Halle in der Karte selbst gewählt? Solange nicht, gewinnt die Stammhalle –
// auch wenn sie (z. B. als Partnerhalle aus Supabase) erst nach dem ersten Zeichnen geladen wird.
// Die Wahl wird gespeichert und übersteht das Neuladen; bei An- und Abmeldung wird sie verworfen,
// damit nach einer neuen Anmeldung wieder die Stammhalle erscheint.
export const MAP_GYM_KEY = 'boulder_map_gym';
export let savedMapGym = loadStorage(MAP_GYM_KEY, '') || '';
export let mapGymManual = !!savedMapGym;

export function rememberMapGym(name) {
  savedMapGym = name || '';
  mapGymManual = !!savedMapGym;
  saveStorage(MAP_GYM_KEY, savedMapGym);
}
export function resetMapGymChoice() {
  rememberMapGym('');
  const select = document.getElementById('map-gym-select');
  if (select) select.value = '';
}

export function setHomeGym(name) {
  if (name && name !== homeGym) rememberMapGym('');   // neue Stammhalle: beim nächsten Zeichnen anzeigen
  homeGym = name || '';
  if (!currentAuthUser) { saveStorage('boulder_home_gym', homeGym); return; }
  const id = homeGym ? scales[homeGym]?.db_id : null;
  if (homeGym && id == null) { homeGymPending = homeGym; return; }   // neue Halle: nach dem Laden der Hallen nachholen
  homeGymPending = '';
  homeGymSave = saveHomeGymId(id ?? null).finally(() => { homeGymSave = null; });
}
export async function saveHomeGymId(id) {
  try {
    const { error } = await supabaseClient.auth.updateUser({ data: { home_gym_id: id } });
    if (error) throw error;
  } catch (e) {
    console.warn('Stammhalle nicht im Konto gespeichert:', e);
    showAppToast('Die Stammhalle konnte nicht im Konto gespeichert werden – bitte später noch einmal setzen.', 'error');
  }
}
// Aktueller Stand der Konto-Daten (user_metadata) vom Server – die Sitzung kann bis zu einer Stunde alt sein
export async function freshAuthUser() {
  try { const { data: { user } } = await supabaseClient.auth.getUser(); return user || currentAuthUser; }
  catch (e) { return currentAuthUser; }   // offline: Stand der Sitzung
}
// Nach dem Laden der Hallen (fetchAllUserDataFromSupabase): Stammhalle aus dem Konto übernehmen.
// Steht dort noch keine, aber in diesem Browser (frühere Versionen), wird sie einmalig ins Konto übernommen.
export async function applyHomeGymFromAccount(nutzer = null) {   // nutzer: schon laufende Abfrage von freshAuthUser (nur beim Öffnen)
  if (homeGymSave) await homeGymSave;
  if (homeGymPending && scales[homeGymPending]?.db_id != null) { setHomeGym(homeGymPending); return; }
  const meta = (await (nutzer || freshAuthUser()))?.user_metadata || {};
  if ('home_gym_id' in meta) {
    const id = meta.home_gym_id;
    homeGym = id == null ? '' : (Object.keys(scales).find(n => String(scales[n].db_id) === String(id)) || '');
    return;
  }
  const local = loadStorage('boulder_home_gym', '') || '';
  if (local && scales[local]?.db_id != null) setHomeGym(local);
  else homeGym = '';
}
export function toggleHomeGym(name) {
  setHomeGym(homeGym === name ? '' : name);
  renderGymScalesView();
}
export function saveGymExtras() { saveStorage('boulder_gym_extras', gymExtras); }

// Level-Beschriftung mit FB- und V-Skala
export function levelLabel(scale, lvl, fb) {
  if (!scale || !scale.hasFB) return lvl;
  const v = scale.mappingV && scale.mappingV[lvl];
  const bits = [];
  if (fb) bits.push(`FB ${fb}`);
  if (v) bits.push(v);
  return bits.length ? `${lvl} (${bits.join(' · ')})` : lvl;
}

// =====================================================================
// KLETTERN (Seil): Skalen, Mattentypen, Sektor-Zuordnung, Kletterfelder
// =====================================================================
export const CLIMB_GRADE_TABLE = [
  { uiaa: "1-3", french: "1-3" }, { uiaa: "4", french: "4" }, { uiaa: "4+", french: "4" },
  { uiaa: "5-", french: "5a" }, { uiaa: "5", french: "5a/5b" }, { uiaa: "5+", french: "5b" },
  { uiaa: "6-", french: "5b/5c" }, { uiaa: "6", french: "5c" }, { uiaa: "6+", french: "6a" },
  { uiaa: "7-", french: "6a+" }, { uiaa: "7", french: "6b" }, { uiaa: "7+", french: "6b+" },
  { uiaa: "8-", french: "6c" }, { uiaa: "8", french: "7a" }, { uiaa: "8+", french: "7a+" },
  { uiaa: "8+/9-", french: "7b" }, { uiaa: "9-", french: "7b+" }, { uiaa: "9", french: "7c" },
  { uiaa: "9+", french: "7c+" }, { uiaa: "10-", french: "8a/8a+" }, { uiaa: "10", french: "8b" },
  { uiaa: "10+", french: "8b+/8c" }, { uiaa: "11-", french: "8c+" }, { uiaa: "11", french: "9a" },
  { uiaa: "11+", french: "9a+/9b" }, { uiaa: "12-", french: "9b+" }, { uiaa: "12", french: "9c" }
];
export const CLIMB_BELAY_LABELS = { toprope: 'Toprope', lead: 'Vorstieg', autobelay: 'Autobelay' };
// Seit 22.12.2026 haben Kletter- und Bouldermatten dieselbe Standardfarbe (getrennt werden sie durch die Ränder). Der
// frühere eigene Kletterton bleibt als Konstante, damit gespeicherte Matten mit ihm wie Standard behandelt werden.
export const DEFAULT_CLIMB_MAT_FILL = '#30343a';   // früherer Kletterton (etwas heller als Boulder-Matte)
export const LEGACY_CLIMB_MAT_FILL = '#26323d';    // früherer Blau-Ton: wird automatisch durch den neutralen ersetzt
export let tempMapDiscipline = 'boulder';
export let mrClimbOptions = [];
export let builderMatType = 'boulder';

export const normClimb = v => String(v || '').trim().toLowerCase().replace(/\s+/g, '');
export function climbUiaaToFr(u) {
  const k = normClimb(u); if (!k) return null;
  const r = CLIMB_GRADE_TABLE.find(x => normClimb(x.uiaa) === k) || CLIMB_GRADE_TABLE.find(x => normClimb(x.uiaa).split('/').includes(k));
  return r ? r.french : null;
}
export function climbFrToUiaa(f) {
  const k = normClimb(f); if (!k) return null;
  const r = CLIMB_GRADE_TABLE.find(x => normClimb(x.french) === k) || CLIMB_GRADE_TABLE.find(x => normClimb(x.french).split('/').includes(k));
  return r ? r.uiaa : null;
}
// Einzelgrad ODER Bereich („7+ bis 8-“) umrechnen; dir: 'uiaa2fr' | 'fr2uiaa'
export function climbConvert(str, dir) {
  const t = String(str || '').trim(); if (!t) return null;
  const one = dir === 'uiaa2fr' ? climbUiaaToFr : climbFrToUiaa;
  const whole = one(t); if (whole) return whole;
  const parts = t.split(/\s+(?:bis|to)\s+|\s*[–—]\s*|\s+-\s+(?=\S)/i).map(x => x.trim()).filter(Boolean);
  if (parts.length !== 2) return null;
  const a = one(parts[0]), b = one(parts[1]); if (!a || !b) return null;
  const lo = a.split('/')[0].trim(), hi = b.split('/').pop().trim();
  return lo === hi ? lo : `${lo} bis ${hi}`;
}

export function getClimbCfg(scale) { const c = scale && scale.climb; return c && typeof c === 'object' ? c : null; }
export function climbRowsOf(scale) { const c = getClimbCfg(scale); return c && Array.isArray(c.rows) && c.rows.length ? c.rows : CLIMB_GRADE_TABLE; }
export function climbUses(scale) {
  const c = getClimbCfg(scale);
  let u = !c || c.uiaa !== false, f = !c || c.french !== false;
  if (!u && !f) { u = true; f = true; }
  return { uiaa: u, french: f, hall: !!(c && c.hall === true) };
}
export function climbRowLabel(scale, row) {
  const u = climbUses(scale);
  const h = u.hall && row.hall ? row.hall : '';
  const a = u.uiaa && row.uiaa ? row.uiaa : '', b = u.french && row.french ? row.french : '';
  let g = a || b;
  if (a && b) g = `UIAA ${a} · Fr. ${b}`;
  return h && g ? `${h} · ${g}` : (h || g);
}
export function climbPrimaryGrade(scale, row) {
  const u = climbUses(scale);
  if (u.hall && row.hall) return row.hall;
  return u.uiaa ? (row.uiaa || row.french) : (row.french || row.uiaa);
}
// Hallenlevel einer Route: über die Zeile der Hallenskala (UIAA+Franz.) ermittelt, sonst gespeicherter Wert
export function climbHallOf(route, scale) {
  const u = climbUses(scale); if (!u.hall) return '';
  const c = route.climb || {};
  const row = climbRowsOf(scale).find(r => r.hall && (r.uiaa || '') === (c.uiaa || '') && (r.french || '') === (c.french || ''));
  return (row && row.hall) || c.hall || '';
}
export function climbOptionRows(scale) {
  const out = []; let prev = null;
  climbRowsOf(scale).forEach(row => {
    const label = climbRowLabel(scale, row);
    if (!label || label === prev) return;
    prev = label; out.push({ row, label });
  });
  return out;
}
export const routeIsClimb = r => !!(r && (r.discipline === 'climb' || r.climb));
export function climbGradeShort(route) {
  const c = route.climb || {}, u = climbUses(scales[route.gymName]);
  const bits = [], hall = climbHallOf(route, scales[route.gymName]);
  if (c.uiaa && u.uiaa) bits.push(`UIAA ${c.uiaa}`);
  if (c.french && u.french) bits.push(`Fr. ${c.french}`);
  const g = bits.join(' / ');
  if (hall) return g ? `${hall} · ${g}` : hall;
  return g || climbGradeWithScale(route) || '?';
}
// Nur der Grad für runde Routen-Symbole (Farbkreis in Listen): Hallenlevel, sonst UIAA („9-“), sonst französisch („6c“) –
// ohne Skalen-Kürzel, die passen nicht in den Kreis (Nutzer*in 22.12.2026)
export function climbGradeIcon(route) {
  const c = route.climb || {}, u = climbUses(scales[route.gymName]);
  const hall = climbHallOf(route, scales[route.gymName]);
  if (hall) return String(hall).replace(/^Level\s*/i, '');
  if (c.uiaa && u.uiaa) return c.uiaa;
  if (c.french && u.french) return c.french;
  return String(route.grade || '?').replace(/^(UIAA|Fr\.?)\s*/i, '');
}
// Grad mit Skalen-Kürzel bei Kletterrouten („UIAA 6+“, „Fr. 6a“); Hallenlevel und Boulder bleiben unverändert
export function climbGradeWithScale(route) {
  const g = String((route && route.grade) || '').trim();
  if (!g || !routeIsClimb(route)) return g;
  const c = route.climb || {}, k = normClimb(g);
  if (c.hall && normClimb(c.hall) === k) return g;
  if (c.uiaa && normClimb(c.uiaa) === k) return `UIAA ${g}`;
  if (c.french && normClimb(c.french) === k) return `Fr. ${g}`;
  if (/^\d[abc]/i.test(g) && climbFrToUiaa(g)) return `Fr. ${g}`;
  if (climbUiaaToFr(g)) return `UIAA ${g}`;
  return g;
}
export const routeDisplayName = r => r.name || `${climbGradeWithScale(r)} ${holdColorLabel(r.holdColor)}`.trim();

// --- Mattentyp & Sektor-Zuordnung ---
export const matType = m => (m && m.type === 'climb') ? 'climb' : 'boulder';
export const matDefaultFill = () => DEFAULT_MAT_FILL;   // gleiche Farbe für Kletter- und Bouldermatten
export const matFill = m => (m.fill && m.fill !== LEGACY_CLIMB_MAT_FILL && m.fill.toLowerCase() !== DEFAULT_CLIMB_MAT_FILL) ? m.fill : matDefaultFill(matType(m));
// Ein Sektor gehört zu dem Bereich, auf dessen Mattenflächen mehrheitlich seine Fläche liegt (Raster-Abtastung)
export function sectorDiscipline(layout, sec) {
  if (!layout || !sec || !sec.points) return 'boulder';
  const mats = layout.mats || [];
  if (!mats.some(m => matType(m) === 'climb')) return 'boulder';
  const bb = polygonBBox(sec.points), N = 28;
  let climb = 0, boulder = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const pt = { x: bb.minX + (i + 0.5) / N * (bb.maxX - bb.minX), y: bb.minY + (j + 0.5) / N * (bb.maxY - bb.minY) };
    if (!pointInPolygon(pt, sec.points)) continue;
    for (let k = mats.length - 1; k >= 0; k--) {
      if (pointInPolygon(pt, mats[k].points)) { matType(mats[k]) === 'climb' ? climb++ : boulder++; break; }
    }
  }
  if (climb + boulder === 0) {      // Sektor liegt auf keiner Matte -> nächstgelegene Matte entscheidet
    const c = polygonCentroid(sec.points); let best = null;
    mats.forEach(m => { const mc = polygonCentroid(m.points); const d = Math.hypot(mc.x - c.x, mc.y - c.y); if (!best || d < best.d) best = { d, m }; });
    return best ? matType(best.m) : 'boulder';
  }
  return climb > boulder ? 'climb' : 'boulder';
}
export function disciplineAtPoint(layout, pos) {
  if (!layout) return 'boulder';
  const sec = hitSector(pos, layout);
  if (sec) return sectorDiscipline(layout, sec);
  const mats = layout.mats || [];
  for (let k = mats.length - 1; k >= 0; k--) if (pointInPolygon(pos, mats[k].points)) return matType(mats[k]);
  return 'boulder';
}

// --- Kletterfelder (gemeinsam für Anlegen "mr" und Routenkarte "mri") ---
export function climbFieldsHtml(p) {
  const knopf = (wert, text) => `<button type="button" role="radio" aria-checked="false" data-belay="${wert}" data-on-click="setClimbBelay('${p}', '${wert}')" class="seil-chip">${text}</button>`;
  const zahl = (id, text, max, name) => `<div id="${p}-${id}-wrap"><label for="${p}-${id}" class="block text-xs text-slate-400 mb-1">${text}</label>
      <div class="att-ticker"><button type="button" data-on-click="stepClimbField('${p}', '${id}', -1)" aria-label="${name} verringern">−</button><input type="number" id="${p}-${id}" min="1" max="${max}" step="any" inputmode="decimal" placeholder="–" data-on-input="onClimbHeightInput('${p}')"><button type="button" data-on-click="stepClimbField('${p}', '${id}', 1)" aria-label="${name} erhöhen">+</button></div></div>`;
  return `<div class="space-y-3">
        <div>
          <span class="block text-xs text-slate-400 mb-1">Sicherung</span>
          <input type="hidden" id="${p}-belay" value="toprope">
          <div class="flex gap-1.5" role="radiogroup" aria-label="Sicherung">${knopf('toprope', 'Toprope')}${knopf('lead', 'Vorstieg')}${knopf('autobelay', 'Autobelay')}</div>
        </div>
        <div class="grid grid-cols-2 gap-3">${zahl('height', 'Höhe in m', 80, 'Höhe')}${zahl('exen', 'Exen', 40, 'Exen')}</div>
        <p id="${p}-seil-info" class="text-[11px] text-slate-500"></p>
      </div>`;
}
// Selten gebraucht: Seillänge (sonst doppelte Höhe) und Umlenker
export function climbExtraHtml(p) {
  const inp = 'w-full bg-slate-900 border border-slate-700 rounded p-2 text-slate-100';
  return `<div id="${p}-seil-wrap" class="grid grid-cols-2 gap-3">
        <div>
          <label for="${p}-minrope" class="block text-xs text-slate-400 mb-1">Seillänge ab (m)</label>
          <input type="number" id="${p}-minrope" min="1" max="200" step="1" placeholder="2 × Höhe" data-on-input="onClimbRopeInput('${p}')" class="${inp}">
        </div>
        <div>
          <label for="${p}-anchor" class="block text-xs text-slate-400 mb-1">Umlenker</label>
          <input type="text" id="${p}-anchor" list="climb-anchor-list" placeholder="z. B. Doppelring" class="${inp}">
        </div>
      </div>`;
}
export function initClimbFieldPlaceholders() {
  ['mr', 'mri'].forEach(p => { const el = document.getElementById(`${p}-climb-fields`); if (el && !el.dataset.ready) { el.innerHTML = climbFieldsHtml(p) + (p === 'mri' ? `<div class="mt-3">${climbExtraHtml(p)}</div>` : ''); el.dataset.ready = '1'; } });
  const mehr = document.getElementById('mr-climb-mehr');
  if (mehr && !mehr.dataset.ready) { mehr.innerHTML = climbExtraHtml('mr'); mehr.dataset.ready = '1'; }
  const ul = document.getElementById('climb-uiaa-list'), fl = document.getElementById('climb-fr-list');
  if (ul && !ul.children.length) {
    ul.innerHTML = [...new Set(CLIMB_GRADE_TABLE.map(r => r.uiaa))].map(v => `<option value="${v}">`).join('');
    fl.innerHTML = [...new Set(CLIMB_GRADE_TABLE.map(r => r.french))].map(v => `<option value="${v}">`).join('');
  }
}
// Autobelay: kein Seil → keine Exen, Seillänge und kein Umlenker; Toprope: keine Exen
export function onClimbBelayChange(p) {
  const b = document.getElementById(`${p}-belay`).value;
  document.querySelectorAll(`#${p}-climb-fields .seil-chip`).forEach(k => k.setAttribute('aria-checked', String(k.dataset.belay === b)));
  document.getElementById(`${p}-exen-wrap`).classList.toggle('hidden', b !== 'lead');
  document.getElementById(`${p}-seil-wrap`).classList.toggle('hidden', b === 'autobelay');
  climbRopeInfo(p);
}
export function setClimbBelay(p, wert) { document.getElementById(`${p}-belay`).value = wert; onClimbBelayChange(p); }
export function stepClimbField(p, id, d) {
  const el = document.getElementById(`${p}-${id}`), v = parseFloat(el.value);
  // Leeres Feld: üblicher Hallenwert statt 1, von dort geht es mit − und + weiter
  el.value = v > 0 ? Math.min(+el.max, Math.max(1, v + d)) : id === 'height' ? 12 : 8;
  onClimbHeightInput(p);
}
// Seillänge: Vorschlag 2 × Höhe (Ablassen), solange nicht selbst geändert
export function onClimbHeightInput(p) {
  const h = parseFloat(document.getElementById(`${p}-height`).value);
  const ml = document.getElementById(`${p}-minrope`);
  if (!ml.dataset.touched) ml.value = h > 0 ? Math.ceil(h * 2) : '';
  climbRopeInfo(p);
}
export function onClimbRopeInput(p) {
  const ml = document.getElementById(`${p}-minrope`);
  if (ml.value) ml.dataset.touched = '1'; else delete ml.dataset.touched;
  climbRopeInfo(p);
}
export function climbRopeInfo(p) {
  const el = document.getElementById(`${p}-seil-info`), m = parseFloat(document.getElementById(`${p}-minrope`).value);
  const an = m > 0 && document.getElementById(`${p}-belay`).value !== 'autobelay';
  el.textContent = an ? `Seil ab ${m} m` : '';
  el.classList.toggle('hidden', !an);
}
export function setClimbFields(p, c) {
  c = c || {};
  document.getElementById(`${p}-belay`).value = c.belay || 'toprope';
  document.getElementById(`${p}-height`).value = c.height || '';
  document.getElementById(`${p}-exen`).value = c.quickdraws || '';
  const ml = document.getElementById(`${p}-minrope`);
  ml.value = c.minRope || '';
  // Gespeicherte Seillänge = doppelte Höhe: war der Vorschlag und wandert mit der Höhe weiter mit
  if (c.minRope && c.minRope !== Math.ceil((c.height || 0) * 2)) ml.dataset.touched = '1'; else delete ml.dataset.touched;
  document.getElementById(`${p}-anchor`).value = c.anchor || '';
  onClimbBelayChange(p);
}
export function readClimbFields(p) {
  const num = id => { const v = parseFloat(document.getElementById(`${p}-${id}`).value); return isFinite(v) && v > 0 ? v : null; };
  const belay = document.getElementById(`${p}-belay`).value;
  return {
    belay,
    height: num('height'),
    quickdraws: belay === 'lead' ? (num('exen') ? Math.round(num('exen')) : null) : null,
    minRope: belay === 'autobelay' ? null : num('minrope'),
    anchor: belay === 'autobelay' ? null : (document.getElementById(`${p}-anchor`).value.trim() || null)
  };
}
// Routenkarte: „Vorstieg 15 m · 10 Exen“, darunter klein Seil und Umlenker. Der Grad steht schon in der Überschrift.
export function renderClimbDetailsHtml(route) {
  const c = route && route.climb; if (!c) return '';
  const oben = [c.height ? `${c.height} m` : '', c.belay === 'lead' && c.quickdraws ? `${c.quickdraws} ${c.quickdraws === 1 ? 'Exe' : 'Exen'}` : ''].filter(Boolean);
  const unten = [c.minRope ? `<span>Seil ab ${c.minRope} m</span>` : '', c.anchor ? `<span>Umlenker:</span> <span data-i18n-skip>${escapeHtmlText(c.anchor)}</span>` : ''].filter(Boolean);
  return `<div class="seil-zeile"><p class="flex items-baseline gap-2.5"><b>${CLIMB_BELAY_LABELS[c.belay] || 'Toprope'}</b>${oben.length ? `<span>${oben.map(x => `<span>${x}</span>`).join(' · ')}</span>` : ''}</p>${
    unten.length ? `<p class="seil-klein">${unten.join(' · ')}</p>` : ''}</div>`;
}

export let scales = loadStorage('boulder_scales', defaultScales);
export let partnerGymMeta = {};
export let myCommunities = [];        // Communities aus my_communities(): { id, name, my_role, my_status, members[], gyms[] }
export let communityGymMeta = {};     // gymId -> { communityId, communityName, role: 'admin' | 'member' }
export let communityFeed = [];        // Community-Aktivitäten (Routen gesetzt, Umbau, Hallenkarte)
export let communityStatsCache = { at: 0, data: null, error: null };   // gemeinsame Statistik (community_stats())
export let feedMode = loadStorage('boulder_feed_mode', 'friends') === 'community' ? 'community' : 'friends';   // Feed-Umschalter
export let partnerAdminData = {};        // Hallenadmin: gymId -> { code, validUntil, invites: [] }
export let partnerProfiles = {};         // Partnerhalle: gymId -> { logo, gallery: [], news: [] }
export let partnerOfficialChallenges = {}; // Partnerhalle: gymId -> laufende/kommende offizielle Challenges
export let partnerOps = { key: null, gymId: null, entries: [], months: {}, wishTemplates: [], planTemplates: [], wishError: null, error: null, loading: false };  // Hallenplan
export const PLAN_ENTRY_COLUMNS = 'id, day, sector_name, setters, wishes, targets, updated_at';
export let partnerWishEditMode = false;  // Wunschliste im Planungsdialog: Einträge entfernen
export let partnerPlanMonthOffset = 1;   // Hallenplan: 0 = laufender Monat, 1 = nächster Monat … bis PLAN_MONTHS_AHEAD
export const PLAN_MONTHS_AHEAD = 12;     // so viele Monate im Voraus lässt sich planen (Pfeil am Monatswähler)
export let partnerPlanSelectedDay = null;
export let partnerPlanHighlightDay = null;   // im Kalender angeklickter Tag: seine Termine werden in der Liste hervorgehoben
export let partnerPlanListOpen = false;      // Liste „Alle Schraubtermine“ unter dem Kalender aufgeklappt
export let partnerPlanEditingId = null;
export let adminStatsGym = null;         // in der Hallenadmin-Statistik gewählte Partnerhalle
export let pendingPartnerCreate = false; // "Neue Partnerhalle" läuft gerade über den Hallen-Dialog
export const PARTNER_MAX_SETTERS = 5;
export const SECTOR_NEW_DAYS = 7;
export const PARTNER_ROLE_RANK = { guest: 0, setter: 1, admin: 2 };
export const PARTNER_VIEW_CAP = { user: 'guest', counter_staff: 'guest', routesetter: 'setter', hall_admin: 'admin' };
// Baustellen-Icon „construction“ aus Lucide (ISC-Lizenz), inline – färbt sich über currentColor
export const CONSTRUCTION_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:inline-block;width:1.1em;height:1.1em;vertical-align:-0.18em;color:var(--accent)"><rect x="2" y="6" width="20" height="8" rx="1"/><path d="M17 14v7"/><path d="M7 14v7"/><path d="M17 3v3"/><path d="M7 3v3"/><path d="M10 14 2.3 6.3"/><path d="m14 6 7.7 7.7"/><path d="m8 6 8 8"/></svg>';
// Uhr mit Rückwärtspfeil „history“ aus Lucide (ISC-Lizenz) für den Sektorstatus „veraltet“ – färbt sich über currentColor
export const OUTDATED_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display:inline-block;width:1.1em;height:1.1em;vertical-align:-0.18em"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>';
// outdated = Routen an der Wand sind nicht mehr aktuell (z. B. Community konnte nach dem Umschrauben noch nicht nachtragen)
export const SECTOR_STATUS_LABELS = { resetting: CONSTRUCTION_ICON_SVG + ' Wird umgeschraubt', new: '✨ Diese Woche neu', outdated: OUTDATED_ICON_SVG + ' Routen veraltet' };

// Handschlag-Symbol für Partnerhallen (Linienicon, färbt sich über currentColor in der Akzentfarbe)
export const PARTNER_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/></svg>';
export function partnerIconHtml(extraCls = '') {
  return `<span class="partner-icon ${extraCls}" title="Partnerhalle" aria-label="Partnerhalle">${PARTNER_ICON_SVG}</span>`;
}
// Community-Symbol (Lucide „users-round“, ISC-Lizenz) – wie das Partnersymbol in der Akzentfarbe
export const COMMUNITY_ICON_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 21a8 8 0 0 0-16 0"/><circle cx="10" cy="8" r="5"/><path d="M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3"/></svg>';
export function communityIconHtml(extraCls = '') {
  return `<span class="community-icon ${extraCls}" title="Community-Halle" aria-label="Community-Halle">${COMMUNITY_ICON_SVG}</span>`;
}
export function fillPartnerIcons(root = document) {
  root.querySelectorAll('.partner-icon:empty').forEach(el => { el.innerHTML = PARTNER_ICON_SVG; });
  root.querySelectorAll('.community-icon:empty').forEach(el => { el.innerHTML = COMMUNITY_ICON_SVG; });
}
// <option>-Liste der Hallen: alle Hallen in einer Liste – wie bei Partnerhallen kennzeichnet das Symbol
// neben der Auswahl bzw. am Hallen-Button die gewählte Halle (Symbole sind in Auswahllisten nicht möglich)
export function gymOptionsHtml(keys = Object.keys(scales)) {
  return keys.map(g => `<option value="${escapeHtmlText(g)}">${escapeHtmlText(g)}</option>`).join('');
}
export let projects = loadStorage('boulder_projects', []);
export let sessions = loadStorage('boulder_sessions', []);
export let entries = loadStorage('boulder_entries', []);
export let goals = loadStorage('boulder_goals', []);   // Ziele (Logbuch › Ziele); angemeldet aus der Tabelle goals
// Eigene Projektnamen { routeId: Name } – privat; angemeldet aus route_private_names, als Gast nur auf diesem Gerät
export let privateRouteNames = loadStorage('boulder_route_names', {});
export let routeNamesDbMissing = false;
// Routen-Aktivitäten (Sessions ↔ Hallenkarte): { id, routeId, kind, attempts, total, at, sessionId, origin } –
// angemeldet aus route_activities (privat), als Gast nur auf diesem Gerät
export let routeActivities = loadStorage('boulder_route_activities', []);
export let routeActsDbMissing = false;
// Aufgegebene Projekte (Projekt-Konversion): { id, routeId, kind, startedAt, endedAt, excluded } –
// angemeldet aus route_project_ends (privat), als Gast nur auf diesem Gerät
export let projectEnds = loadStorage('boulder_project_ends', []);
export let projectEndsDbMissing = false;
export let projectNameEditId = null;
// Erste Schritte (Startseite & Hallenkarte): lokal gemerkt, welche Checklisten ausgeblendet und welche Hallen geteilt wurden
// (angemeldet aus dem Konto: applySeenFromAccount in startseite.js)
export function normOnboarding(o) {
  o = (o && typeof o === 'object') ? o : {};
  o.dismissed = o.dismissed || {}; o.shared = o.shared || {};
  if (!o.setupSeen || typeof o.setupSeen !== 'object') o.setupSeen = {};   // Hallen, deren Checkliste angezeigt wurde (für den Glückwunsch beim Abschluss)
  return o;
}
export let onboardingState = normOnboarding(loadStorage('boulder_onboarding', null));
export function replaceOnboardingState(o) { onboardingState = normOnboarding(o); }
export let onbCrewOpen = false;
export let mapOnbOpen = false;
export let expOpen = false;                // Karte „Nächste Schritte“ aufgeklappt
export let onbCongratsPending = null;      // Glückwunsch wartet, bis das offene Fenster geschlossen ist (closeModal)
export let onbCongratsCrew = false;        // Glückwunsch-Fenster zeigt gerade die Info „Gemeinsam bouldern“
// Ziele: Typen, Zustand und kleine Helfer hier oben (vor dem ersten Rendern); die Logik steht bei „ZIELE (Logbuch › Ziele)“
export const GOAL_TYPES = {
  next_level: { icon: '🚀', name: 'Next Level', desc: 'Schaffe einen neuen Grad: 1, 5 oder 10 Routen davon.', regeln: 'Es zählen Routen in diesem Grad oder höher in der gewählten Halle. Ist eine Stufe geschafft, gibt es eine Gratulation und das Ziel springt auf die nächste.' },
  any_percent: { icon: '📊', name: 'Any Percent', desc: 'Toppe einen Anteil der Boulder eines Grads, die gerade hängen.', regeln: 'Abgeschraubte Boulder fallen mitsamt ihren Tops heraus.' },
  flash: { icon: '⚡', name: 'Flash', desc: 'Flashe einen Anteil der Boulder eines Grads, die gerade hängen.', regeln: 'Abgeschraubte Boulder fallen mitsamt ihren Flashes heraus.' },
  regular: { icon: '📅', name: 'Regular', desc: 'Geh so oft pro Woche bouldern, wie du dir vornimmst.', regeln: 'Jede Woche (Mo–So) zählt für sich: Mit der letzten nötigen Session der Woche ist das Ziel erfüllt. Nach 4 Wochen in Folge gibt es eine Extra-Gratulation. Es zählen die Sessions aus allen Hallen.' },
  streak: { icon: '🔗', name: 'Serie', desc: 'Schaffe jede neu geschraubte Route eines Grads.', regeln: 'Als Flash oder als Durchstieg. Es zählen nur Routen, die ab dem Startdatum geschraubt wurden. Die Serie reißt, wenn du eine davon nicht flashst (bei Flash) oder wenn eine abgeschraubt wird, bevor du sie geschafft hast; danach beginnt eine neue. Wann du welche Route probierst, ist egal.' },
  repeat: { icon: '🔁', name: 'Doppelt hält besser', desc: 'Wiederhole einen Anteil deiner Tops.', regeln: 'Gerechnet wird für jeden Grad der Levelspanne einzeln – erfüllt, wenn jeder Grad mit Tops den Zielwert erreicht. Es zählen nur aktuell hängende Boulder.' }
};
export const GOAL_REGULAR_STREAK = 4;     // Regular: Extra-Gratulation je 4 erfüllte Wochen in Folge; Ø über so viele Wochen
export const GOAL_PERIODS = { '4w': ['4 Wochen', 28], '3m': ['3 Monate', 91], '12m': ['12 Monate', 365], all: ['Seit Start', null] };
export const GOAL_DB_MISSING_MSG = 'Die Tabelle für Ziele fehlt noch in der Datenbank. Bitte supabase_goals.sql im Supabase SQL-Editor ausführen.';
export let goalsDbMissing = false;        // angemeldet, aber Tabelle goals fehlt (Skript noch nicht ausgeführt)
export let goalsOpenId = null;            // aufgeklappte Zielkarte
export let goalsPeriod = loadStorage('boulder_goals_period', '4w');
if (!GOAL_PERIODS[goalsPeriod]) goalsPeriod = '4w';
export let pendingGoalReached = null;

export const goalIsTop = st => st === 'topped' || st === 'flashed';
export const goalNum = (v, d = 0) => Number(v).toLocaleString(uiLocale(), { maximumFractionDigits: d });
export const goalDate = ts => new Date(ts).toLocaleDateString(uiLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
export function goalDay(ts) { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }
export function goalAddDays(ts, n) { const d = new Date(ts); d.setDate(d.getDate() + n); return d.getTime(); }
export function goalStartMs(g) { const t = g.startDate ? Date.parse(String(g.startDate).slice(0, 10) + 'T00:00:00') : NaN; return Number.isFinite(t) ? t : 0; }
export const goalNotStarted = g => goalStartMs(g) > Date.now();
// Next Level: Anzahl Tops ab dem Zielgrad (1, 5 oder 10; ältere Ziele ohne Angabe = 1)
export const GOAL_NL_STEPS = [1, 5, 10];
export const goalNlNeed = g => GOAL_NL_STEPS.includes(Number(g?.target)) ? Number(g.target) : 1;
export const goalIsDone = g => !!g.endedAt || (g.type === 'next_level' && !!g.achievedAt);
export const goalsTableMissing = err => /goals|relation|schema cache|does not exist/i.test(err?.message || '');
// Formatierung von Datum/Zahlen in der gewählten Sprache (DE/EN-Umschalter)
export const uiLocale = () => (window.getLang && getLang() === 'en') ? 'en-GB' : 'de-DE';
// Früh verfügbar machen: der Supabase-Login-Callback kann rendern, bevor die Auswahl-Komponente am Seitenende dieselbe Funktion setzt
if (typeof window.inclineList !== 'function') window.inclineList = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
export let mapRoutes = loadStorage('boulder_map_routes', []);
// Entfernte Routen, die weiter in der Statistik zählen sollen (nicht mehr auf Karte/Liste sichtbar)
export let archivedRoutes = loadStorage('boulder_archived_routes', []);

// Zusatzdaten pro Route (Neigung, Versuche, Projektstart, Durchstieg) – lokal gespeichert, DB-Spalten werden zusätzlich genutzt, falls vorhanden
export let routeExtras = loadStorage('boulder_route_extras', {});
export function saveRouteExtras() { saveStorage('boulder_route_extras', routeExtras); }
export function applyRouteExtras() {
  mapRoutes.concat(archivedRoutes).forEach(r => {
    const x = routeExtras[String(r.id)];
    if (!x) return;
    if (x.incline) r.incline = x.incline;
    if (x.styles && x.styles.length && (x.tagsEdited || !tagArr(r.styles).length)) r.styles = x.styles;
    if (x.holdTypes && x.holdTypes.length && (x.tagsEdited || !tagArr(r.holdTypes).length)) r.holdTypes = x.holdTypes;
    if (x.setDate) r.setDate = x.setDate;
    if (Array.isArray(x.crux) && !tagArr(r.crux).length) r.crux = x.crux;   // Spalte crux fehlt bzw. Gastmodus
    if (x.levelId && !r.levelId) r.levelId = x.levelId;   // Spalte level_id fehlt: Ebene lokal gemerkt
    if (x.climb && !r.climb) r.climb = x.climb;
    if (x.discipline && !r.discipline) r.discipline = x.discipline;
    r.interaction = r.interaction || { status: 'open', rating: 0, comment: '' };
    // Status, den die DB (alte Check-Constraint) nicht akzeptiert hat, lokal wiederherstellen
    if (x.status && (!r.interaction.status || r.interaction.status === 'open')) r.interaction.status = x.status;
    if (x.hiddenInStats) r.interaction.hiddenInStats = true;   // lokal ausgeblendet (Gastmodus bzw. Spalte hidden_in_stats fehlt)
    ['attempts', 'projectAt', 'toppedAt'].forEach(k => {
      if (k === 'attempts' && (r.interaction.status || 'open') === 'open') return;   // offen = keine Versuche
      if (x[k] != null && r.interaction[k] == null) r.interaction[k] = x[k];
    });
    // Wiederholung lokal (Gastmodus bzw. Spalte repeated_at fehlt); false = nicht wiederholt
    if (x.repeatedAt !== undefined && !r.interaction.repeatedAt) r.interaction.repeatedAt = x.repeatedAt || null;
  });
  applySectorInclines();
}
applyRouteExtras();
export let privacySettings = loadStorage('boulder_privacy', {
  allOff: false,
  shareProjects: true,
  shareSessions: true,
  shareEntries: true,
  shareStats: true,
  shareChallenges: true,
  disableRequests: false
});

export let friendsCount = 0;
export let localFriendsList = []; 
export let pendingRequests = [];
export let socialFeed = [];
// --- CHALLENGES: State ---
export let chInboxInvites = [];
export let communityMergeOffers = [];    // Postfach: eigene Halle + Community-Halle gleicher Herkunft (supabase_community_merge.sql)
export let communityMergeBusy = false;
export let communityCopyNotices = [];    // Postfach: Hallenkopien nach Auflösen/Lösen/Austreten (supabase_community_copies.sql)
export let gymSharesIn = [];             // Postfach: an mich gesendete Hallenprofil-Kopien (ohne Inhalt, der wird erst beim Übernehmen geladen)
export const CH = { inviteEligible: null, list: [], official: [], officialMissing: false, createType: 'generic', timeMode: 'fixed', picked: new Map(), activeId: null, lbRows: [], lbRoutes: [], routesOpen: false, inviteId: null, tick: null, lastCreatedId: null, lastCreatedTitle: '', backendMissing: false,
  pickSort: 'zone', pickDesc: false, mapPick: null, streakMode: 'flash', countMode: 'top', countRange: null, countDrag: null,
  live: [], ascentsMissing: false, tickUndo: new Map(),   // laufende Challenges für Routenkarte + Kartenmarkierung (chLoadLive)
  audienceMode: 'all', audiencePick: new Set(), hidden: new Set(), showHidden: false, openCards: new Set(), addId: null,
  removal: null };   // removal: seit Beginn abgeschraubt/gelöscht (challenge_removal_info) für die offene Bestenliste   // Community-Challenges: Zielgruppe, ausgeblendete (user_metadata.hidden_challenges)   // Routenauswahl (spezifische Challenge): Gruppierung + Auswahl auf der Karte
export let statsDisplayMode = 'text';
export let currentEntryFilter = 'ALL';
export let chartInstances = {};

// HALLENKARTE ZOOM, PAN & FILTER STATE
export let mapEditMode = false;
export let tempMapCoords = { x: 0, y: 0 };
export let activeInteractionRouteId = null;

// Baumodus: Mehrfachauswahl von Routen (zum Löschen) & Langdruck
export const mapSelectedRoutes = new Set();        // IDs (als String) der markierten Routen
export let pendingDeleteRouteIds = [];             // Routen, die der Lösch-Dialog gerade betrifft
export let mapLongPressTimer = null;
export const MAP_LONGPRESS_MS = 480;

export let mapFilters = {
  minLevel: '',
  maxLevel: '',
  status: [],
  color: '',
  styles: [],
  holdTypes: [],
  inclines: [],
  minRating: 0,
  challenges: []
};
// Beigetretene Challenges der gewählten Halle für den Kartenfilter: { key, loading, items: [{ id, title, type, gradeFilter, routeIds, state, progress, target }] }
export let mapChallengeFilter = { key: null, loading: false, items: [] };

// --- Hallenkarte: Ansicht & Zoom ---
export let mapZoomScale = 1.0;                      // relativer Zoom (1.0 = Karte passt komplett ins Bild)
export let mapStatMode = null;                      // Statistik-Modus der Karte (statmodus.js)
export let mapHeatView = null;                      // Heatmap auf der Karte (heatmap.js): { gym, days }
export let mapSessionView = null;                   // vergangene Session auf der Karte: { id, gym, end }
export let mapSessionDetailId = null;               // angetippte Route in der Session-Ansicht
export let mapHighlightRouteId = null;              // aus der Routenliste angesprungene Route (Akzent-Ring am Pin)
export const MAP_ZOOM_THRESHOLD = 1.6;              // Zoom >= 1.6 schaltet auf Detailansicht der Routen um
export const MAP_WIN_MIN = 0.6, MAP_WIN_MAX = 14;    // Mindest- und Maximalgröße des Kartenfensters (1.0 = Originalgröße)
export let mapWin = { s: 1, tx: 0, ty: 0 };         // Größe und Verschiebung des gesamten Kartenfensters auf der Seite
export let mapView = { k: 1, x: 0, y: 0 };          // feste Einpassung der Karte im Fenster (Pixel)
export let mapStageSize = { w: 0, h: 0 };
export let mapViewGym = null;
export let mapViewTouched = false;
export let mapLastDetailed = false;
export let mapFocusedSectorId = null;
export let mapGestureMoved = false;
export let mapAnimId = null;
export let mapAnimating = false;   // Kamerafahrt läuft (animateWin): Routenpunkte erst danach neu zeichnen
export let mapSpaceDown = false;
export const mapPointers = new Map();
export let mapGesture = null;
export let tempMapSectorName = '';

// --- Hallenkarte: Kartenfenster als Zuschnittmaske (Viewport) ---
// Die Bühne (Karteninhalt) hat eine feste Größe, die nur vom STANDARD-Fenster abhängt. Das Fenster selbst
// kann größer/kleiner gezogen werden und beschneidet den Inhalt nur – ohne ihn zu skalieren.
export const MAP_SIDE_MARGIN = 24;                  // freier Rand links/rechts (zusätzlich zum Seitenabstand) für Seiten-Scrolling
export const MAP_WIN_PX_MIN = 120;                  // kleinstes Fenster in px
export let builderPanelOpen = true;
export let mapFrameDrag = null;
export let mapRouteDrag = null;

// --- Hallenkarte: gebaute Hallenpläne (Mattenbereiche + Wandsektoren), je Halle ---
export let mapLayouts = loadStorage('boulder_map_layouts', {});
// Älteres Format (ein einzelner "frame") -> Liste von Mattenbereichen
export function normalizeLayout(L) {
  if (!L || typeof L !== 'object') return L;
  if (!Array.isArray(L.mats)) {
    L.mats = L.frame && L.frame.points ? [{ id: 'm' + Date.now().toString(36), points: L.frame.points, fill: L.frame.fill }] : [];
  }
  delete L.frame;
  if (!Array.isArray(L.sectors)) L.sectors = [];
  if (L.levelLayouts && typeof L.levelLayouts === 'object') {
    Object.values(L.levelLayouts).forEach(x => { if (x) { if (!Array.isArray(x.mats)) x.mats = []; if (!Array.isArray(x.sectors)) x.sectors = []; } });
  }
  return L;
}
Object.values(mapLayouts).forEach(normalizeLayout);
applySectorInclines();
export const DEFAULT_MAT_FILL = '#2a2e33';   // dunkles Anthrazit
export const DEFAULT_SECTOR_FILL = '#cfd4da';  // helles Grau
// Light Mode: eigene Standardfarben (Matten hell, Sektoren dunkel; neutrale Grautöne nach Vorlage der Nutzer*in, 20.12.2026).
// Selbst gewählte Farben bleiben unverändert. Sektorränder dunkel wie in der Vorlage (eine Farbe, Stärke wie im Dark Mode).
export const LIGHT_MAT_FILL = '#bebebf', LIGHT_CLIMB_MAT_FILL = LIGHT_MAT_FILL, LIGHT_SECTOR_FILL = '#494948', LIGHT_SECTOR_STROKE = '#0b0b0c';
export const LIGHT_DEFAULT_SWAP = { [DEFAULT_MAT_FILL]: LIGHT_MAT_FILL, [DEFAULT_CLIMB_MAT_FILL]: LIGHT_CLIMB_MAT_FILL, [DEFAULT_SECTOR_FILL]: LIGHT_SECTOR_FILL };
export function themedFill(color) {
  if (document.documentElement.getAttribute('data-theme') !== 'light') return color;
  return LIGHT_DEFAULT_SWAP[String(color || '').toLowerCase()] || color;
}
export let builderActive = false;
export let builderTool = 'mat';                // mat | sector | edit | viewport (Verschieben geht in jedem Werkzeug)
export let builderLayout = null;
export let builderOriginal = '';
export let builderDraft = null;                // { kind, points, preview }
export let builderSel = null;                  // { kind: 'mat' | 'sector', id }
export let builderSelVertex = null;
export let builderSnap = true;
export let builderShowPlan = true;
export let builderRoot = null;                 // ganze Hallenkarte (alle Ebenen) im Baumodus; builderLayout ist die aktive Ebene darin
export let builderLevelId = 'base';

// --- Ebenen (getrennte Hallenbereiche / Etagen): je Ebene eigener Plan, eigene Matten & Sektoren ---
// Ebene 1 ('base') ist die bisherige Hallenkarte: oberste Ebene von mapLayouts[gym], Plan in gyms.plan_url.
// Weitere Ebenen stehen in gyms.levels (Name, Plan) und mapLayouts[gym].levelLayouts[id]; Routen merken sich ihre Ebene (level_id).
export const BASE_LEVEL = 'base';
export let mapActiveLevels = loadStorage('boulder_map_levels', {});   // zuletzt gewählte Ebene je Halle
export function gymLevels(gym) {
  const sc = scales[gym];
  const raw = Array.isArray(sc?.levels) ? sc.levels : [];
  const base = raw.find(l => l && l.id === BASE_LEVEL) || {};
  return [{ id: BASE_LEVEL, name: base.name || '', plan: sc?.planUrl || null },
    ...raw.filter(l => l && l.id && l.id !== BASE_LEVEL).map(l => ({ id: String(l.id), name: l.name || '', plan: l.plan || null }))];
}
export const gymHasLevels = gym => gymLevels(gym).length > 1;
export function mapLevelName(gym, levelId) {
  const ls = gymLevels(gym);
  const i = Math.max(0, ls.findIndex(l => l.id === levelId));
  return ls[i].name || `Ebene ${i + 1}`;
}
export function activeMapLevel(gym) {
  gym = gym || getMapGymName();
  const id = (builderActive && gym === getMapGymName()) ? builderLevelId : mapActiveLevels[gym];
  return gymLevels(gym).some(l => l.id === id) ? id : BASE_LEVEL;
}
// Ebene einer Route; Routen ohne (gültige) Ebene gehören zu Ebene 1
export function routeLevel(r) {
  const id = r && r.levelId ? String(r.levelId) : BASE_LEVEL;
  return gymLevels(r?.gymName).some(l => l.id === id) ? id : BASE_LEVEL;
}
export function levelLayoutOf(root, levelId) {
  if (!root) return null;
  if (!levelId || levelId === BASE_LEVEL) return root;
  return root.levelLayouts?.[levelId] || null;
}
export function gymLevelLayouts(gym) {
  return gymLevels(gym).map(l => ({ id: l.id, layout: levelLayoutOf(mapLayouts[gym], l.id) })).filter(x => x.layout);
}
export function gymAllSectors(gym) {
  return gymLevelLayouts(gym).flatMap(x => (x.layout.sectors || []).map(sec => ({ sec, levelId: x.id })));
}
export function activeLevelPlan(gym) {
  gym = gym || getMapGymName();
  const id = activeMapLevel(gym);
  return gymLevels(gym).find(l => l.id === id)?.plan || null;
}
// Anzeige-Einstellungen (Punktgrößen, Zoomstufen, Schrift) gelten für die ganze Halle und liegen in Ebene 1
export function getMapSettingsLayout() { return builderActive ? builderRoot : (mapLayouts[getMapGymName()] || null); }
export let builderRenderQueued = false;
export let builderOverlayZoom = 0;

export let currentUploadedImage = null;
export let currentImageTimestamp = null;
export let currentProjectPinX = null;
export let currentProjectPinY = null;
export let tempPinX = null;
export let tempPinY = null;
export let currentUploadedPlan = null;

export let activeFriendData = { id: null, username: '', avatar: null, privacy: {}, routes: [], sessions: [], gyms: [] };
export let fpStatsSub = 'sessions';
export let fpStatsGym = 'ALL';
export let myAvatarUrl = null;
export let myProfileName = null;   // profiles.username des eigenen Kontos (getActiveUserName)

// Ohne Orange – das ist der Warnfarbe vorbehalten
export const CHART_COLORS = ['#10b981', '#3b82f6', '#84cc16', '#ec4899', '#8b5cf6', '#06b6d4', '#14b8a6', '#6366f1', '#a855f7', '#71717a'];

export const HOLD_COLOR_MAP = {
  'Gelb': '#ffe600',
  'Blau': '#3b82f6',
  'Rot': '#ef4444',
  'Grün': '#22c55e',
  'Schwarz': '#090d16',
  'Weiß': '#f8fafc',
  'Violett': '#a855f7',
  'Orange': '#f97316',
  'Rosa': '#ec4899',
  'Holz': '#b45309'
};

// Eigene Grifffarben: an der Route steht direkt der Farbcode – "#rrggbb" oder zweifarbig "#rrggbb/#rrggbb".
// So erscheint die Farbe überall richtig (Freunde, Challenges, Statistik), auch ohne die Farbliste der Halle.
export const HOLD_HEX_RE = /^#[0-9a-f]{6}$/i;
export function parseHoldColor(v) {
  if (HOLD_COLOR_MAP[v]) return [HOLD_COLOR_MAP[v]];
  const parts = String(v || '').split('/').map(x => x.trim());
  return parts.length <= 2 && parts.every(x => HOLD_HEX_RE.test(x)) ? parts.map(x => x.toLowerCase()) : null;
}
export const holdColorHex = (v, fallback = '#3b82f6') => (parseHoldColor(v) || [fallback])[0];
// CSS-Hintergrund: zweifarbige Griffe diagonal geteilt
export function holdColorBg(v, fallback = '#3b82f6') {
  const p = parseHoldColor(v);
  if (!p) return fallback;
  return p.length === 2 ? `linear-gradient(135deg, ${p[0]} 50%, ${p[1]} 50%)` : p[0];
}
export function holdColorIsLight(v) {
  if (HOLD_COLOR_MAP[v]) return v === 'Weiß' || v === 'Gelb';
  const p = parseHoldColor(v);
  if (!p) return false;
  const lum = p.map(h => { const n = parseInt(h.slice(1), 16); return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; });
  return lum.reduce((a, b) => a + b, 0) / lum.length > 0.6;
}
// Eigene Farben einer Halle: gespeicherte Liste + alle Farbcodes, die an Routen der Halle verwendet werden
export function gymHoldColors(gym) {
  const out = [], seen = new Set();
  const add = (v, name) => {
    const p = parseHoldColor(v);
    if (!p || HOLD_COLOR_MAP[v]) return;
    const key = p.join('/');
    if (seen.has(key)) { if (name) { const e = out.find(x => x.v === key); if (e && !e.name) e.name = name; } return; }
    seen.add(key); out.push({ v: key, name: name || '' });
  };
  (scales[gym]?.holdColors || []).forEach(c => add(c?.v, c?.name));
  [...mapRoutes, ...archivedRoutes].forEach(r => { if (r.gymName === gym) add(r.holdColor); });
  return out;
}
// Anzeigename: Standardfarben wie gehabt, eigene Farben mit ihrem Namen (sonst der Farbcode)
export function holdColorLabel(v) {
  if (!v || HOLD_COLOR_MAP[v] || !parseHoldColor(v)) return v || '';
  const key = parseHoldColor(v).join('/');
  for (const g of Object.values(scales)) {
    const hit = (g?.holdColors || []).find(c => c?.v === key && c.name);
    if (hit) return hit.name;
  }
  return key.toUpperCase().replace('/', ' / ');
}
// Liste lokal (gymExtras) und – falls die Spalte gyms.hold_colors (jsonb) existiert – in der Datenbank ablegen
export async function saveGymHoldColors(gym, list) {
  if (!scales[gym]) return;
  scales[gym].holdColors = list;
  gymExtras[gym] = { ...(gymExtras[gym] || {}), holdColors: list };
  saveGymExtras();
  if (!currentAuthUser) { saveStorage('boulder_scales', scales); return; }
  if (!scales[gym].db_id) return;
  try {
    const { error } = await supabaseClient.from('gyms').update({ hold_colors: list }).eq('id', scales[gym].db_id);
    if (error) console.warn('Eigene Grifffarben nur lokal gespeichert:', error.message);
  } catch (err) { console.warn('Eigene Grifffarben nur lokal gespeichert:', err?.message || err); }
}
// Zu welcher Halle gehört ein Farbwähler?
export function holdColorGymFor(inputId) {
  if (inputId === 'ch-color') return document.getElementById('ch-gym')?.value || '';
  if (inputId === 'mr-hold-color') {
    const id = document.getElementById('mr-edit-id')?.value;
    const r = id && mapRoutes.find(x => String(x.id) === id);
    if (r) return r.gymName;
  }
  return getMapGymName();
}
export function refreshColorPickers() { if (window.__colorPickerRefresh) window.__colorPickerRefresh(); }

// --- Dialog „Eigene Grifffarbe“ (nur beim Routen setzen, gilt für das jeweilige Hallenprofil) ---
export let hcdTarget = null;   // { inputId, gym }
export function openHoldColorDialog(inputId) {
  const gym = holdColorGymFor(inputId);
  if (!gym || !scales[gym]) { showAppToast('Bitte zuerst ein Hallenprofil wählen.', 'info'); return; }
  hcdTarget = { inputId, gym };
  document.getElementById('hcd-gym').innerText = gym;
  document.getElementById('hcd-c1').value = '#14b8a6';
  document.getElementById('hcd-c2').value = '#f8fafc';
  document.getElementById('hcd-two').checked = false;
  document.getElementById('hcd-name').value = '';
  hcdSync();
  hcdRenderList();
  openModal('hold-color-modal');
}
// Farbfeld und Hex-Eingabe gegenseitig abgleichen; src = 'h1'/'h2', wenn im Textfeld getippt wurde
export function hcdSync(src) {
  [1, 2].forEach(i => {
    const pick = document.getElementById('hcd-c' + i), txt = document.getElementById('hcd-h' + i);
    if (src === 'h' + i) {
      let v = txt.value.trim();
      if (v && v[0] !== '#') v = '#' + v;
      if (/^#[0-9a-f]{3}$/i.test(v)) v = '#' + v.slice(1).split('').map(c => c + c).join('');
      if (HOLD_HEX_RE.test(v)) pick.value = v.toLowerCase();
      txt.classList.toggle('border-red-500', !!txt.value.trim() && !HOLD_HEX_RE.test(v));
    } else {
      txt.value = pick.value.toUpperCase();
      txt.classList.remove('border-red-500');
    }
  });
  const two = document.getElementById('hcd-two').checked;
  const row2 = document.getElementById('hcd-row2');
  row2.classList.toggle('hidden', !two); row2.classList.toggle('flex', two);
  document.getElementById('hcd-preview').style.setProperty('--c', holdColorBg(hcdValue()));
  document.getElementById('hcd-error').classList.add('hidden');
}
export const hcdValue = () => {
  const c1 = document.getElementById('hcd-c1').value.toLowerCase(), c2 = document.getElementById('hcd-c2').value.toLowerCase();
  return document.getElementById('hcd-two').checked && c2 !== c1 ? `${c1}/${c2}` : c1;
};
export function hcdRenderList() {
  const { gym } = hcdTarget;
  const list = gymHoldColors(gym);
  const stored = new Set((scales[gym]?.holdColors || []).map(c => c.v));
  const inUse = v => mapRoutes.filter(r => r.gymName === gym && r.holdColor === v).length;
  document.getElementById('hcd-list-wrap').classList.toggle('hidden', !list.length);
  document.getElementById('hcd-list').innerHTML = list.map(c => {
    const n = inUse(c.v);
    const action = n
      ? `<span class="text-[10px] text-slate-500">an ${n} Route${n === 1 ? '' : 'n'}</span>`
      : stored.has(c.v) ? `<button type="button" data-on-click="hcdRemove(${jsAttrArg(c.v)})" class="text-[11px] text-slate-400 hover:text-red-400">Entfernen</button>` : '';
    return `<div class="flex items-center gap-2 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs">
          <span class="w-4 h-4 rounded-full border border-slate-500 flex-shrink-0" style="background:${holdColorBg(c.v)}"></span>
          <span class="flex-1 truncate text-slate-300">${escapeHtmlText(c.name || holdColorLabel(c.v))}</span>${action}</div>`;
  }).join('');
}
export async function hcdSave() {
  if (!hcdTarget) return;
  const { inputId, gym } = hcdTarget;
  const bad = ['hcd-h1', ...(document.getElementById('hcd-two').checked ? ['hcd-h2'] : [])]
    .some(id => { let v = document.getElementById(id).value.trim(); if (v && v[0] !== '#') v = '#' + v; return !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v); });
  const err = document.getElementById('hcd-error');
  if (bad) { err.innerText = 'Bitte einen gültigen Hex-Code eingeben (z. B. #14B8A6).'; err.classList.remove('hidden'); return; }
  const v = hcdValue(), name = document.getElementById('hcd-name').value.trim().slice(0, 24);
  const list = (scales[gym].holdColors || []).filter(c => c && c.v !== v);
  list.push({ v, name });
  await saveGymHoldColors(gym, list);
  closeModal('hold-color-modal');
  refreshColorPickers();
  const input = document.getElementById(inputId);
  if (input) { input.value = v; input.dispatchEvent(new Event('change', { bubbles: true })); }
}
export async function hcdRemove(v) {
  if (!hcdTarget) return;
  const { inputId, gym } = hcdTarget;
  await saveGymHoldColors(gym, (scales[gym].holdColors || []).filter(c => c && c.v !== v));
  const input = document.getElementById(inputId);
  if (input && input.value === v) input.value = 'Gelb';
  hcdRenderList();
  refreshColorPickers();
}

export function loadStorage(key, fallback) {
  try {
    const item = localStorage.getItem(key);
    return item ? JSON.parse(item) : fallback;
  } catch (e) {
    return fallback;
  }
}

export var storageFullWarned = false;   // var: saveStorage läuft schon beim Laden, vor dieser Zeile
export function saveStorage(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {
    console.warn(`LocalStorage Fehler bei ${key}:`, e);
    // Speicher voll: ohne Konto liegen die Daten nur hier – einmal sichtbar warnen, statt still zu verlieren
    let loggedIn = false;
    try { loggedIn = !!currentAuthUser; } catch (_) { /* noch nicht initialisiert */ }
    if (!storageFullWarned && !loggedIn && (e?.name === 'QuotaExceededError' || /quota/i.test(e?.message || ''))) {
      storageFullWarned = true;
      alert('Der Speicher dieses Browsers ist voll – deine letzten Änderungen konnten nicht gespeichert werden. Hallenpläne belegen viel Platz: Entferne nicht benötigte Pläne oder melde dich an, damit deine Daten in der Cloud gespeichert werden.');
    }
  }
}

export function resetToGuestData() {
  scales = loadStorage('boulder_scales', defaultScales);
  homeGym = loadStorage('boulder_home_gym', '') || '';   // Gast-Stammhalle dieses Browsers
  homeGymPending = '';
  resetSeenToGuest();                                     // „schon gesehen“ wieder aus dem Browser
  loadGuestMapPrefs();                                    // Kartenanzeige wieder aus dem Browser
  projects = loadStorage('boulder_projects', []);
  sessions = loadStorage('boulder_sessions', []);
  entries = loadStorage('boulder_entries', []);
  goals = loadStorage('boulder_goals', []);
  goalsDbMissing = false;
  privateRouteNames = loadStorage('boulder_route_names', {});
  routeNamesDbMissing = false;
  routeActivities = loadStorage('boulder_route_activities', []);
  routeActsDbMissing = false;
  projectEnds = loadStorage('boulder_project_ends', []);
  projectEndsDbMissing = false;
  mapRoutes = loadStorage('boulder_map_routes', []);
  archivedRoutes = loadStorage('boulder_archived_routes', []);
  applyRouteExtras();
  privacySettings = loadStorage('boulder_privacy', {
    allOff: false,
    shareProjects: true,
    shareSessions: true,
    shareEntries: true,
    shareStats: true,
    shareChallenges: true,
    disableRequests: false
  });
  friendsCount = 0;
  localFriendsList = [];
  myCommunities = [];
  communityGymMeta = {};
  pendingRequests = loadStorage('boulder_pending_requests', []);
  socialFeed = [];
  myAvatarUrl = null;
  myProfileName = null;
  chInboxInvites = [];
  gymSharesIn = [];
  communityCopyNotices = [];
  communityMergeOffers = [];
}

// ---- Schraubwoche: die Woche ist die Einheit ----
// Gespeichert wird der Montag der Schraubwoche (Partnerhallen tragen weiter tagesgenau ein). Alle Rechnungen fassen
// ein Schraubdatum zu seiner Woche zusammen – eine Route gilt für jeden Tag ihrer Schraubwoche als hängend.
export function weekStartOf(v) {
  const d = typeof v === 'number' ? new Date(v) : new Date(String(v || '').slice(0, 10) + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}
export const localIsoOf = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
export function weekStartIso(v) { const d = weekStartOf(v); return d ? localIsoOf(d) : ''; }
// Wie viele Wochen liegt die Woche von v zurück (0 = diese Woche)
export function weeksAgoOf(v) {
  const now = weekStartOf(Date.now()), w = weekStartOf(v);
  return w ? Math.round((now - w) / (7 * 86400000)) : null;
}
// Montag der Woche, die n Wochen zurückliegt
export function weekStartIsoAgo(n) { const d = weekStartOf(Date.now()); d.setDate(d.getDate() - 7 * n); return localIsoOf(d); }
// „13.–19. Okt.“ bzw. „29. Sep. – 5. Okt.“ (Jahr nur, wenn nicht das aktuelle)
export function weekRangeLabel(v) {
  const s = weekStartOf(v);
  if (!s) return '';
  const e = new Date(s); e.setDate(e.getDate() + 6);
  const loc = uiLocale(), en = loc.startsWith('en');
  const thisYear = new Date().getFullYear();
  const fmt = (d, withYear) => d.toLocaleDateString(loc, { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
  const yEnd = e.getFullYear() !== thisYear, yStart = s.getFullYear() !== e.getFullYear();
  if (s.getMonth() === e.getMonth()) return `${s.getDate()}${en ? '' : '.'}–${fmt(e, yEnd)}`;
  return `${fmt(s, yStart)} – ${fmt(e, yEnd || yStart)}`;
}
export const weekAgoPhrase = n => n <= 0 ? 'diese Woche' : n === 1 ? 'letzte Woche' : `vor ${n} Wochen`;

// Tage bis zum Beginn der Woche, in der die Route voraussichtlich umgeschraubt wird (Schraubwoche + Zyklus)
export function getDaysUntilReset(setDateStr, gymName) {
  if (!setDateStr) return null;
  const gymScale = scales[gymName];
  const cycleWeeks = (gymScale && gymScale.cycleWeeks) ? parseInt(gymScale.cycleWeeks) : 4;
  const cycleDays = cycleWeeks * 7;

  const setDate = weekStartOf(setDateStr);
  if (!setDate) return null;

  const targetDate = new Date(setDate);
  targetDate.setDate(targetDate.getDate() + cycleDays);

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  targetDate.setHours(0, 0, 0, 0);

  const diffTime = targetDate - today;
  return Math.round(diffTime / (1000 * 60 * 60 * 24));   // round: Zeitumstellung verschiebt um eine Stunde
}

// --- Routen: Schraubdatum, voraussichtliche Resthängedauer und Projekt-Countdown ---
export const PROJECT_COUNTDOWN_DAYS = 14;   // so viele Tage vor dem voraussichtlichen Umschrauben startet der Countdown bei Projekten
export function todayLocalIso() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
// Zeitstempel → lokaler Tag (YYYY-MM-DD), '' wenn keiner
export function isoLocalDate(iso) {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export function formatDateDe(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
}
// In Wochen: days = Tage bis zum Beginn der Umschraubwoche
export function describeHangTime(days) {
  if (days === null) return '';
  if (days <= -7) return 'Wird voraussichtlich bereits umgeschraubt';
  if (days <= 0) return 'Wird voraussichtlich diese Woche umgeschraubt';
  const w = Math.max(1, Math.round(days / 7));
  return w === 1 ? 'Hängt voraussichtlich noch ca. 1 Woche' : `Hängt voraussichtlich noch ca. ${w} Wochen`;
}
// Kurzform für die Zeile unter dem Titel der Routenkarte
export function hangTimeShort(days) {
  if (days === null) return '';
  if (days <= -7) return 'wird wohl schon umgeschraubt';
  if (days <= 0) return 'wird diese Woche umgeschraubt';
  const w = Math.max(1, Math.round(days / 7));
  return w === 1 ? 'noch ca. 1 Woche' : `noch ca. ${w} Wochen`;
}
// Nur noch die Projekt-Restzeit; die Hängezeit steht unter dem Titel (hangTimeShort)
export function renderRouteHangHtml(route) {
  if (!route || !route.setDate) return '';
  const days = getDaysUntilReset(route.setDate, route.gymName);
  let html = '';
  const isProject = route.interaction?.status === 'project';
  if (isProject && days !== null && days <= PROJECT_COUNTDOWN_DAYS) {
    const urgent = days <= 3;
    const cls = urgent ? 'border-red-500/50 bg-red-500/10 text-red-300' : 'proj-kasten proj-farbe';
    html += days > 0
      ? `<div class="mt-2 border ${cls} rounded-xl px-3 py-2 flex items-center justify-between"><span class="text-xs font-semibold">🎯 Projekt-Restzeit</span><span class="text-lg font-bold leading-none">${days}<span class="text-[11px] font-semibold ml-1">${days === 1 ? 'Tag' : 'Tage'}</span></span></div>`
      : `<div class="mt-2 border border-slate-600 bg-slate-800 text-slate-300 rounded-xl px-3 py-2 text-xs font-semibold"><span class="proj-farbe">🎯</span> Countdown abgelaufen – Route ist wohl bald weg</div>`;
  }
  return html;
}
// Halle des Setz-Dialogs (beim Bearbeiten die der Route, sonst die gezeigte)
export function mrGymName() {
  const id = document.getElementById('mr-edit-id')?.value;
  const r = id ? mapRoutes.find(x => String(x.id) === id) : null;
  return r ? r.gymName : document.getElementById('map-gym-select')?.value;
}
export function updateMrSetHint() {
  const el = document.getElementById('mr-set-hint');
  const v = document.getElementById('mr-set-date')?.value;
  if (!el) return;
  const gym = mrGymName();
  const weeks = scales[gym]?.cycleWeeks || 4;
  const days = v ? getDaysUntilReset(v, gym) : null;
  const range = v && !scales[gym]?.isPartner ? `${weekRangeLabel(v)} · ` : '';
  el.innerText = days === null ? `Umschraubzyklus der Halle: ${weeks} Wochen` : `${range}${describeHangTime(days)} (Zyklus: ${weeks} Wochen)`;
}
// Schraubwoche wählen (kompakt in einer Reihe): diese / letzte Woche, ältere über „Früher …“ (bis ein Jahr zurück)
export const MR_WEEK_CHIPS = ['Diese Woche', 'Letzte Woche'];
export function renderMrSetWeeks() {
  const box = document.getElementById('mr-set-weeks'), input = document.getElementById('mr-set-date');
  if (!box || !input) return;
  const partner = !!scales[mrGymName()]?.isPartner;
  document.getElementById('mr-set-label').innerText = partner ? 'Geschraubt am' : 'Geschraubt';
  box.classList.toggle('hidden', partner);
  input.classList.toggle('hidden', !partner);
  if (partner) return;
  const ago = input.value ? weeksAgoOf(input.value) : null;
  const on = 'border-emerald-500 bg-emerald-500/15 text-slate-100';
  const off = 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-700';
  const chips = MR_WEEK_CHIPS.map((label, n) =>
    `<button type="button" data-on-click="mrSetWeek(${n})" aria-pressed="${ago === n}" class="flex-shrink-0 whitespace-nowrap px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition ${ago === n ? on : off}">${label}</button>`).join('');
  // Ältere Wochen: Auswahlliste mit Datumsspanne
  const older = [];
  for (let n = MR_WEEK_CHIPS.length; n <= 52; n++) older.push(n);
  if (ago != null && ago > 52) older.push(ago);
  const olderOn = ago != null && ago >= MR_WEEK_CHIPS.length;
  const select = `<select data-on-change="mrSetWeekFromSelect(this.value)" aria-label="Frühere Schraubwoche" class="min-w-0 flex-1 px-2 py-1 rounded-lg border text-[11px] font-semibold bg-slate-900 ${olderOn ? 'border-emerald-500 text-slate-100' : 'border-slate-700 text-slate-300'}">
          <option value="" ${olderOn ? '' : 'selected'}>Früher …</option>
          ${older.map(n => `<option value="${n}" ${ago === n ? 'selected' : ''}>${weekAgoPhrase(n)} · ${escapeHtmlText(weekRangeLabel(weekStartIsoAgo(n)))}</option>`).join('')}
        </select>`;
  box.innerHTML = chips + select;
}
export function mrSetWeek(n) {
  const input = document.getElementById('mr-set-date');
  // Liegt das bisherige Datum schon in dieser Woche, bleibt es unverändert (alte, tagesgenaue Einträge)
  if (!input.value || weeksAgoOf(input.value) !== n) input.value = weekStartIsoAgo(n);
  renderMrSetWeeks();
  updateMrSetHint();
}

export function renderTimerBadge(setDateStr, gymName) {
  const diffDays = getDaysUntilReset(setDateStr, gymName);
  if (diffDays === null) return '';

  if (diffDays <= 0) {
    return `<span class="bg-slate-800 text-slate-400 border border-slate-700 text-[11px] font-medium px-2 py-0.5 rounded flex items-center gap-1" title="Der reguläre Umschraubzyklus ist abgelaufen">🕒 Voraussichtlich umgeschraubt</span>`;
  } else if (diffDays <= 7) {
    return `<span class="bg-slate-800 text-slate-300 border border-slate-600 text-[11px] font-medium px-2 py-0.5 rounded flex items-center gap-1" title="Voraussichtlicher Umschraubtermin rückt näher">⏳ Umschrauben in ${diffDays} ${diffDays === 1 ? 'Tag' : 'Tagen'}</span>`;
  } else if (diffDays <= 14) {
    return `<span class="bg-slate-800 text-slate-400 border border-slate-700/60 text-[11px] px-2 py-0.5 rounded flex items-center gap-1">⏳ ${diffDays} Tage verbleibend</span>`;
  }
  return '';
}

export let profileEnsuredFor = null;
export async function ensureProfileExists(user) {
  if (!user) return;
  if (profileEnsuredFor === user.id) return;

  // Existiert das Profil bereits, wird es NICHT erneut geschrieben – sonst würden lokale (evtl. veraltete)
  // Privatsphäre-Einstellungen die Werte aus der Datenbank überschreiben.
  const { data: existing } = await supabaseClient.from('profiles').select('id').eq('id', user.id).maybeSingle();
  if (existing) { profileEnsuredFor = user.id; return; }

  const username = user.user_metadata?.username || user.email?.split('@')[0] || 'User';
  // insert statt upsert: Ein Upsert liest beim Konflikt die Spalten zurück, email ist für Nutzer*innen aber
  // nicht lesbar (supabase_profiles_email_private.sql). Gibt es das Profil schon, scheitert insert harmlos.
  const { error } = await supabaseClient.from('profiles').insert({
    id: user.id,
    username: username,
    email: user.email,
    is_adult: user.user_metadata?.is_adult ?? true   // privacy_settings: Grundeinstellung aus der Datenbank (SQL 17zk)
  });

  if (error) {
    console.error("Fehler beim Prüfen/Anlegen des Profils:", error);
  } else {
    profileEnsuredFor = user.id;
  }
}

// ---------- Handler für data-on-…-Attribute (früher Code direkt im on…-Attribut) ----------
export function mrSetWeekFromSelect(v) { if (v !== '') mrSetWeek(+v); }

// ---------- Setzer: Zustand, den andere Module neu setzen (importierte Variablen sind dort schreibgeschützt) ----------
export function assignActiveFriendData(v) { activeFriendData = v; }
export function assignActiveInteractionRouteId(v) { activeInteractionRouteId = v; }
export function assignAdminStatsGym(v) { adminStatsGym = v; }
export function assignArchivedRoutes(v) { archivedRoutes = v; }
export function assignBuilderActive(v) { builderActive = v; }
export function assignBuilderDraft(v) { builderDraft = v; }
export function assignBuilderLayout(v) { builderLayout = v; }
export function assignBuilderLevelId(v) { builderLevelId = v; }
export function assignBuilderMatType(v) { builderMatType = v; }
export function assignBuilderOriginal(v) { builderOriginal = v; }
export function assignBuilderOverlayZoom(v) { builderOverlayZoom = v; }
export function assignBuilderPanelOpen(v) { builderPanelOpen = v; }
export function assignBuilderRenderQueued(v) { builderRenderQueued = v; }
export function assignBuilderRoot(v) { builderRoot = v; }
export function assignBuilderSel(v) { builderSel = v; }
export function assignBuilderSelVertex(v) { builderSelVertex = v; }
export function assignBuilderShowPlan(v) { builderShowPlan = v; }
export function assignBuilderSnap(v) { builderSnap = v; }
export function assignBuilderTool(v) { builderTool = v; }
export function assignChInboxInvites(v) { chInboxInvites = v; }
export function assignCommunityCopyNotices(v) { communityCopyNotices = v; }
export function assignCommunityFeed(v) { communityFeed = v; }
export function assignCommunityGymMeta(v) { communityGymMeta = v; }
export function assignCommunityMergeBusy(v) { communityMergeBusy = v; }
export function assignCommunityMergeOffers(v) { communityMergeOffers = v; }
export function assignCommunityStatsCache(v) { communityStatsCache = v; }
export function assignCurrentAuthUser(v) { currentAuthUser = v; }
export function assignCurrentEntryFilter(v) { currentEntryFilter = v; }
export function assignCurrentImageTimestamp(v) { currentImageTimestamp = v; }
export function assignCurrentProjectPinX(v) { currentProjectPinX = v; }
export function assignCurrentProjectPinY(v) { currentProjectPinY = v; }
export function assignCurrentUploadedImage(v) { currentUploadedImage = v; }
export function assignCurrentUploadedPlan(v) { currentUploadedPlan = v; }
export function assignEntries(v) { entries = v; }
export function assignExpOpen(v) { expOpen = v; }
export function assignFeedMode(v) { feedMode = v; }
export function assignFpStatsGym(v) { fpStatsGym = v; }
export function assignFpStatsSub(v) { fpStatsSub = v; }
export function assignFriendsCount(v) { friendsCount = v; }
export function assignGoals(v) { goals = v; }
export function assignGoalsDbMissing(v) { goalsDbMissing = v; }
export function assignGoalsOpenId(v) { goalsOpenId = v; }
export function assignGoalsPeriod(v) { goalsPeriod = v; }
export function assignGymSharesIn(v) { gymSharesIn = v; }
export function assignLocalFriendsList(v) { localFriendsList = v; }
export function assignMapAnimId(v) { mapAnimId = v; }
export function assignMapAnimating(v) { mapAnimating = v; }
export function assignMapChallengeFilter(v) { mapChallengeFilter = v; }
export function assignMapEditMode(v) { mapEditMode = v; }
export function assignMapFilters(v) { mapFilters = v; }
export function assignMapFocusedSectorId(v) { mapFocusedSectorId = v; }
export function assignMapFrameDrag(v) { mapFrameDrag = v; }
export function assignMapGesture(v) { mapGesture = v; }
export function assignMapGestureMoved(v) { mapGestureMoved = v; }
export function assignMapHighlightRouteId(v) { mapHighlightRouteId = v; }
export function assignMapLastDetailed(v) { mapLastDetailed = v; }
export function assignMapLongPressTimer(v) { mapLongPressTimer = v; }
export function assignMapOnbOpen(v) { mapOnbOpen = v; }
export function assignMapRouteDrag(v) { mapRouteDrag = v; }
export function assignMapRoutes(v) { mapRoutes = v; }
export function assignMapSessionDetailId(v) { mapSessionDetailId = v; }
export function assignMapSessionView(v) { mapSessionView = v; }
export function assignMapStatMode(v) { mapStatMode = v; }
export function assignMapHeatView(v) { mapHeatView = v; }
export function assignMapSpaceDown(v) { mapSpaceDown = v; }
export function assignMapStageSize(v) { mapStageSize = v; }
export function assignMapView(v) { mapView = v; }
export function assignMapViewGym(v) { mapViewGym = v; }
export function assignMapWin(v) { mapWin = v; }
export function assignMapZoomScale(v) { mapZoomScale = v; }
export function assignMrClimbOptions(v) { mrClimbOptions = v; }
export function assignMyAvatarUrl(v) { myAvatarUrl = v; }
export function assignMyCommunities(v) { myCommunities = v; }
export function assignMyProfileName(v) { myProfileName = v; }
export function assignOnbCongratsCrew(v) { onbCongratsCrew = v; }
export function assignOnbCongratsPending(v) { onbCongratsPending = v; }
export function assignOnbCrewOpen(v) { onbCrewOpen = v; }
export function assignPartnerAdminData(v) { partnerAdminData = v; }
export function assignPartnerGymMeta(v) { partnerGymMeta = v; }
export function assignPartnerOfficialChallenges(v) { partnerOfficialChallenges = v; }
export function assignPartnerOps(v) { partnerOps = v; }
export function assignPartnerPlanEditingId(v) { partnerPlanEditingId = v; }
export function assignPartnerPlanHighlightDay(v) { partnerPlanHighlightDay = v; }
export function assignPartnerPlanListOpen(v) { partnerPlanListOpen = v; }
export function assignPartnerPlanMonthOffset(v) { partnerPlanMonthOffset = v; }
export function assignPartnerPlanSelectedDay(v) { partnerPlanSelectedDay = v; }
export function assignPartnerProfiles(v) { partnerProfiles = v; }
export function assignPartnerWishEditMode(v) { partnerWishEditMode = v; }
export function assignPendingDeleteRouteIds(v) { pendingDeleteRouteIds = v; }
export function assignPendingGoalReached(v) { pendingGoalReached = v; }
export function assignPendingMapGym(v) { pendingMapGym = v; }
export function assignPendingPartnerCreate(v) { pendingPartnerCreate = v; }
export function assignPendingRequests(v) { pendingRequests = v; }
export function assignPrivacySettings(v) { privacySettings = v; }
export function assignPrivateRouteNames(v) { privateRouteNames = v; }
export function assignProjectEnds(v) { projectEnds = v; }
export function assignProjectEndsDbMissing(v) { projectEndsDbMissing = v; }
export function assignProjectNameEditId(v) { projectNameEditId = v; }
export function assignProjects(v) { projects = v; }
export function assignRouteActivities(v) { routeActivities = v; }
export function assignRouteActsDbMissing(v) { routeActsDbMissing = v; }
export function assignRouteNamesDbMissing(v) { routeNamesDbMissing = v; }
export function assignScales(v) { scales = v; }
export function assignSessions(v) { sessions = v; }
export function assignSocialFeed(v) { socialFeed = v; }
export function assignTempMapCoords(v) { tempMapCoords = v; }
export function assignTempMapDiscipline(v) { tempMapDiscipline = v; }
export function assignTempMapSectorName(v) { tempMapSectorName = v; }
export function assignTempPinX(v) { tempPinX = v; }
export function assignTempPinY(v) { tempPinY = v; }
