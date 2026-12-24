// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './robo.js'; // Ladereihenfolge: dieses Modul läuft direkt nach robo.js
import { supabaseClient } from './supabase-start.js';
import { tagArr } from './helfer.js';
import { activeMapLevel, assignMapEditMode, assignMapHighlightRouteId, assignMapStatMode, currentAuthUser, goalIsTop,
  holdColorBg, holdColorIsLight, mapActiveLevels, mapEditMode, mapHeatView, mapRoutes, mapSelectedRoutes,
  mapSessionView, mapStatMode, routeExtras, routeLevel, saveRouteExtras, saveStorage, scales, sessions,
  todayLocalIso } from './kern.js';
import { closeMapPopovers, currentTab, updateMapEditModeUI } from './navigation.js';
import { getMapGymName, renderMapView, resetMapZoom } from './karte-ansicht.js';
import { renderMapPins } from './karte-bau.js';
import { CRUX_MAX, cruxLabel, escapeHtmlText, focusMapRoute, mriQueueSave, mriSaveQueue, mriSavedStatus, routeCrux,
  saveMapRouteInteraction, vibrateShort } from './routen.js';
import { showAppToast } from './anmeldung.js';
import { updateMapOnboarding } from './startseite.js';
import { canCreatePartnerRoute } from './partnerhallen.js';
import { routeHiddenBySectorStatus, routeInOutdatedSector } from './hallenplan.js';
import { routeGradeValue } from './hallenstatistik.js';
import { activeSessionCovers, endMapSessionView, fitMapPoints } from './projekte-sessions.js';
import { quickForm, quickState } from './schnell.js';
import { routeLabel } from './statistik-basis.js';
import { GS_CRUX_MIN_ROUTES, GS_CRUX_MIN_SHARE, gsMean } from './statistik.js';
import { goalRoutes } from './ziele.js';
import { roboKopfSvg } from './roboter.js';
import { SOC, socEndView } from './social.js';
import { endMapHeatView } from './heatmap.js';
import { roboClose, roboMenueZeigen, roboSave, roboStat, roboState, roboUi } from './robo.js';
// ---------- Ende Importe ----------
// Boulderlytics – Statistik-Modus der Hallenkarte (24.12.2026): Robo im ⏱-Menü zeigt, was sich nachzutragen lohnt.
// Alle Aufgaben laufen gleich: Robo fragt oben in der Leiste, die Karte bleibt frei, geantwortet wird durch Antippen (keine geführte Runde, Wunsch 24.12.).
// 1. Vergessene Routen: offene Routen in einem Grad, wenn im Grad darüber schon über die Hälfte geschafft ist (Regel der Nutzer*in).
//    Einmal tippen = Top, zweimal = Flash, dreimal = zurück. Zählen als „Früher“ (origin backfill); Nichtangetipptes gilt als offen.
// 2. Wiederholungen: alle geschafften Routen, antippen. Nie nach einem Datum fragen – sie zählen ab dem Tag des Eintragens (Heatmap).
//    Neu gefragt wird nach jeder neuen Session, ohne Sessions alle 3 Tage.
// 3. Crux: nur mit Bearbeitungsrecht. Route antippen, unten wählen; gespeichert wird beim Wechsel zur nächsten Route und beim Beenden.
// Zustand der Karte: mapStatMode (kern.js) = { gym, art: 'vergessen' | 'wdh' | 'crux', ids, dran: Map id → Status, id, wahl, fertig, neu }

export const SM_PAUSE_TAGE = 3, SM_KURZ = 8;
export const smKurz = id => String(id).slice(0, SM_KURZ);
export const smStatus = r => mriSavedStatus(r);
export const smRoute = id => mapRoutes.find(r => String(r.id) === String(id)) || null;
export const smOrt = r => Number.isFinite(Number(r.posX)) && Number.isFinite(Number(r.posY));
// Boulder der Halle, die hängen, in der eigenen Statistik zählen und auf der Karte zu sehen sind
export const smBoulder = gym => goalRoutes(gym).filter(r => smOrt(r) && !routeHiddenBySectorStatus(r, gym));

// ---------- Was fehlt? ----------
export function smVergessen(gym) {
  const je = new Map(), gefragt = new Set(roboState().o), alle = smBoulder(gym);
  alle.forEach(r => { const g = routeGradeValue(gym, r); if (!g) return; const o = je.get(g) || { n: 0, t: 0 }; o.n++; if (goalIsTop(smStatus(r))) o.t++; je.set(g, o); });
  return alle.filter(r => {
    const d = je.get((routeGradeValue(gym, r) || 0) + 1);
    return smStatus(r) === 'open' && !!d && d.n >= 3 && d.t / d.n > .5 && !gefragt.has(smKurz(r.id)) && !routeInOutdatedSector(r, gym);
  });
}
export const smGeschafft = gym => smBoulder(gym).filter(r => goalIsTop(smStatus(r)));
export function smWdhFaellig(gym) {
  if (smGeschafft(gym).length < 3) return false;
  const w = roboState().w;
  if (!w) return true;
  const tage = Math.round((Date.parse(todayLocalIso()) - Date.parse(w)) / 864e5);
  const letzte = (sessions || []).map(s => String(s.date || '').slice(0, 10)).sort().pop() || '';
  return letzte > w || (tage >= SM_PAUSE_TAGE && (!letzte || (Date.parse(w) - Date.parse(letzte)) / 864e5 > 14));
}
// Gezählt wie in „Stärken & Schwächen“ (gsExpBase): Tops, Versuchtes, Projekte, Offenes erst ab dem Ø-Top-Grad
export function smCruxStand(gym) {
  const alle = smBoulder(gym), wert = r => routeGradeValue(gym, r) || 0, tops = alle.filter(r => goalIsTop(smStatus(r)));
  if (!tops.length || !canCreatePartnerRoute(gym)) return { fehlt: 0, routen: [] };
  const ab = Math.floor(gsMean(tops.map(wert))), zaehlt = alle.filter(r => smStatus(r) !== 'open' || wert(r) >= ab);
  const n = zaehlt.filter(r => routeCrux(r).length).length, gefragt = new Set(roboState().k);
  return { n, ges: zaehlt.length, fehlt: zaehlt.length < GS_CRUX_MIN_ROUTES ? 0 : Math.max(0, Math.max(GS_CRUX_MIN_ROUTES, Math.ceil(zaehlt.length * GS_CRUX_MIN_SHARE)) - n),
    routen: zaehlt.filter(r => !routeCrux(r).length && smMerkmale(r).length && !gefragt.has(smKurz(r.id))) };
}
export const smMerkmale = r => [...new Set([...tagArr(r.holdTypes).map(x => 'hold:' + x), ...tagArr(r.styles).map(x => 'style:' + x)])];
export const smRouten = n => n === 1 ? '1 Route' : `${n} Routen`;
export function smAngebote(gym = getMapGymName()) {
  if (!gym || !scales[gym]) return [];
  const a = [], v = smVergessen(gym), c = smCruxStand(gym);
  if (v.length) a.push(['vergessen', 'Vergessene Routen?', `${smRouten(v.length)} in ${smGrade(gym, v)} noch offen`]);
  if (smWdhFaellig(gym)) a.push(['wdh', 'Wiederholungen', 'Hast du Routen noch mal geklettert?']);
  if (c.fehlt && c.routen.length) a.push(['crux', 'Crux eintragen', `Noch ${c.fehlt}, dann siehst du Griffe und Stile`]);
  return a;
}
export function smGrade(gym, routen) {
  const l = [...new Set(routen.slice().sort((a, b) => routeGradeValue(gym, a) - routeGradeValue(gym, b)).map(r => r.grade))];
  return l.length > 2 ? `${l[0]} bis ${l[l.length - 1]}` : l.join(' und ');
}
// Punkt an Robo im ⏱-Menü: einmal am Tag, bis er angesprochen wurde
export const smNeues = () => roboState().m !== todayLocalIso() && smAngebote().length > 0;
// Beantwortete Routen merken: gekürzte IDs, nur solange die Route hängt, höchstens 60 (der Kontostand bleibt klein)
export function smMerken(feld, ids) {
  const da = new Set(mapRoutes.map(r => smKurz(r.id)));
  roboSave({ [feld]: [...new Set([...roboState()[feld], ...ids.map(smKurz)])].filter(x => da.has(x)).slice(-60) });
}

// ---------- Ansicht starten und beenden ----------
export function smStart(art) {
  const gym = getMapGymName();
  roboClose();
  if (!gym || !scales[gym]) return;
  if (mapSessionView) endMapSessionView(true);
  if (mapHeatView) endMapHeatView(true);
  if (SOC.view) socEndView(true);
  mapSelectedRoutes.clear();
  assignMapHighlightRouteId(null);
  if (mapEditMode) { assignMapEditMode(false); updateMapEditModeUI(); }
  closeMapPopovers();
  const routen = art === 'vergessen' ? smVergessen(gym) : art === 'wdh' ? smGeschafft(gym) : smCruxStand(gym).routen;
  if (!routen.length) return;
  assignMapStatMode({ gym, art, ids: routen.map(r => String(r.id)), dran: new Map(), id: null, wahl: [], fertig: new Set(), neu: 0 });
  smEbene(routen.some(r => routeLevel(r) === activeMapLevel(gym)) ? null : routen[0]);
  smZeichnen();
  setTimeout(smUebersicht, 60);
}
export function smEbene(route) {
  const m = mapStatMode;
  if (!m || !route || routeLevel(route) === activeMapLevel(m.gym)) return false;
  mapActiveLevels[m.gym] = routeLevel(route);
  saveStorage('boulder_map_levels', mapActiveLevels);
  renderMapView();
  return true;
}
export function smEnde(still = false) {
  if (!mapStatMode) return false;
  const m = mapStatMode, gym = m.gym;
  assignMapStatMode(null);
  smCruxSichern(m);
  smLeisten();
  updateMapOnboarding();
  if (!still && currentTab === 'map' && getMapGymName() === gym) { resetMapZoom(); renderMapPins(gym); }
  return true;
}
export function smAbbrechen() {
  const m = mapStatMode;
  if (!m) return;
  smCruxSichern(m);
  if (m.neu) smFertig(); else smEnde();
}
export function smZeichnen() { smLeisten(); if (mapStatMode) renderMapPins(mapStatMode.gym); }
export const smFrei = () => {   // freier Bereich zwischen Leiste und Karte unten
  const o = document.getElementById('sm-leiste').getBoundingClientRect(), u = document.getElementById('sm-karte').getBoundingClientRect();
  return { oben: o.bottom, unten: window.innerHeight - u.top, mitte: (o.bottom + u.top) / 2 };
};
export function smUebersicht() {
  const m = mapStatMode;
  if (!m) return;
  const f = smFrei(), pts = m.ids.map(smRoute).filter(r => r && routeLevel(r) === activeMapLevel(m.gym)).map(r => [Number(r.posX), Number(r.posY)]);
  fitMapPoints(pts, f.oben + 24, f.unten + 24, .6);
}

// ---------- Punkte auf der Karte (renderMapPins) ----------
export const smZiel = r => {
  const m = mapStatMode, id = String(r.id);
  return !!m && m.ids.includes(id) && (!m.fertig.has(id) || m.id === id);
};
export const smGewaehlt = r => !!mapStatMode && (mapStatMode.dran.has(String(r.id)) || mapStatMode.id === String(r.id));
// Vergessene Routen: der angetippte Status steht schon am Punkt, bevor gespeichert ist
export const smVorschau = r => mapStatMode?.art === 'vergessen' ? mapStatMode.dran.get(String(r.id)) : undefined;
export function smTap(tippId) {
  const m = mapStatMode, id = String(tippId);
  if (!m || !m.ids.includes(id)) return;
  vibrateShort();
  if (m.art === 'crux') {
    smCruxSichern(m);
    const r = smRoute(id);
    m.id = m.id === id ? null : id;
    m.wahl = m.id && r ? routeCrux(r) : [];
    smZeichnen();
    if (m.id && r) smSichtbar(r);
    return;
  }
  const da = m.dran.get(id);
  if (!da) m.dran.set(id, 'topped');
  else if (m.art === 'vergessen' && da === 'topped') m.dran.set(id, 'flashed');
  else m.dran.delete(id);
  smZeichnen();
}
// Verdeckt die Karte unten die angetippte Route, rückt der Plan nach
export function smSichtbar(r) {
  const pin = [...document.querySelectorAll('#map-pins-layer [data-route-id]')].find(p => p.dataset.routeId === String(r.id))?.getBoundingClientRect(), f = smFrei();
  if (!pin || pin.bottom > window.innerHeight - f.unten - 12 || pin.top < f.oben + 12) focusMapRoute(r, f.mitte);
}

// ---------- Leiste oben (Robo fragt) und Karte unten ----------
export const SM_FRAGE = { vergessen: 'Welche davon hast du schon geschafft?', wdh: 'Welche hast du noch mal geklettert?', crux: 'Bei welchen Routen kennst du die Crux?' };
export function smLeisten() {
  const m = mapStatMode, bar = document.getElementById('sm-leiste'), box = document.getElementById('sm-karte'), robo = document.getElementById('sm-robo');
  if (!bar || !box) return;
  document.body.classList.toggle('stat-modus', !!m);
  bar.classList.toggle('hidden', !m); bar.classList.toggle('flex', !!m);
  box.classList.toggle('hidden', !m);
  if (!m) { box.innerHTML = ''; return; }
  if (!robo.firstElementChild) robo.innerHTML = roboKopfSvg(44);
  document.getElementById('sm-titel').textContent = SM_FRAGE[m.art];
  let stand = `${m.ids.length} geschaffte Routen`;
  if (m.art === 'vergessen') stand = `${smRouten(m.ids.length)} in ${smGrade(m.gym, m.ids.map(smRoute).filter(Boolean))}`;
  if (m.art === 'crux') { const c = smCruxStand(m.gym); stand = c.fehlt ? `Noch ${c.fehlt}, dann siehst du Griffe und Stile` : 'Genug für Griffe und Stile'; }
  document.getElementById('sm-stand').textContent = stand;
  const still = 'border border-slate-600 hover:border-slate-500 text-slate-200', gruen = 'bg-emerald-600 hover:bg-emerald-500 text-white font-bold';
  const btn = (fn, l, cls, aus = false) => `<button type="button" ${aus ? 'disabled' : ''} data-on-click="${fn}" class="${cls} min-h-[44px] rounded-lg px-3 py-2 text-xs disabled:opacity-40 transition">${l}</button>`;
  const hinweis = t => `<p class="text-xs text-slate-300 leading-snug">${t}</p>`;
  if (m.art !== 'crux') {
    const n = m.dran.size;
    box.innerHTML = `${hinweis(m.art === 'wdh' ? 'Geh auf der Karte näher ran und tippe sie an.' : 'Geh näher ran und tippe sie an: einmal für Top, zweimal für Flash.')}
      <div class="grid grid-cols-2 gap-2 mt-3">${btn('smKeine()', 'Keine', still)}${btn(m.art === 'wdh' ? 'smWdhSpeichern()' : 'smTopsSpeichern()', n ? `${smRouten(n)} speichern` : 'Speichern', gruen, !n)}</div>`;
    return;
  }
  const r = m.id && smRoute(m.id);
  if (!r) {
    box.innerHTML = `<div class="flex items-center gap-3"><div class="flex-1">${hinweis('Geh auf der Karte näher ran und tippe eine an.')}</div>${btn('smAbbrechen()', 'Fertig', gruen)}</div>`;
    return;
  }
  box.innerHTML = `<div class="flex items-center gap-3 mb-3"><span class="w-9 h-9 flex-shrink-0 rounded-full border-2 border-white/80 flex items-center justify-center text-xs font-bold" style="background:${escapeHtmlText(holdColorBg(r.holdColor))};color:${holdColorIsLight(r.holdColor) ? '#1c1c1e' : '#fff'}">${escapeHtmlText(String(r.grade || '').replace(/^Level\s*/i, ''))}</span>
      <span class="min-w-0"><span class="block text-sm font-semibold text-slate-100 truncate">${escapeHtmlText(routeLabel(r))}</span><span class="block text-xs text-slate-400 truncate">${escapeHtmlText(r.sectorName || '')}</span></span></div>
    <p class="text-sm text-slate-200 mb-2">Was ist hier am schwersten? <span class="text-slate-400">Höchstens 2.</span></p>
    <div class="flex flex-wrap gap-2 max-h-40 overflow-y-auto">${smMerkmale(r).map((k, i) => `<button type="button" aria-pressed="${m.wahl.includes(k)}" data-on-click="smCruxWahl(${i})" class="sm-merkmal">${escapeHtmlText(cruxLabel(k))}</button>`).join('')}</div>
    <div class="grid grid-cols-2 gap-2 mt-3">${btn('smWeissNicht()', 'Weiß nicht', still)}${btn('smCruxOk()', 'Speichern', gruen, !m.wahl.length)}</div>`;
}

// ---------- Antworten ----------
export function smSpeichern(route, patch, extra = {}) {
  const form = { ...quickForm(route, patch), ...extra };
  const done = mriQueueSave(form, () => saveMapRouteInteraction(null, { auto: true, final: true, background: true, quick: true, form }));
  if (mapStatMode) renderMapPins(mapStatMode.gym);
  return done;
}
export function smTopsSpeichern() {
  const m = mapStatMode;
  if (!m || !m.dran.size) return;
  const wahl = [...m.dran];
  smMerken('o', m.ids.filter(id => !m.dran.has(id)));   // Nichtangetipptes ist noch offen
  wahl.forEach(([id, st]) => { const r = smRoute(id); if (r) smSpeichern(r, { status: st, attempts: st === 'flashed' ? 1 : 0, toppedDate: 'unknown' }, { backfill: true }); });
  m.neu = wahl.length;
  smFertig();
}
export function smWeissNicht() {
  const m = mapStatMode;
  if (!m || !m.id) return;
  smMerken('k', [m.id]);
  m.fertig.add(m.id); m.id = null; m.wahl = [];
  smZeichnen();
}
export function smCruxWahl(i) {
  const m = mapStatMode, k = m && smMerkmale(smRoute(m.id) || {})[i];
  if (!k) return;
  m.wahl = m.wahl.includes(k) ? m.wahl.filter(x => x !== k) : [...m.wahl, k].slice(-CRUX_MAX);
  smLeisten();
}
export function smCruxOk() {
  const m = mapStatMode;
  if (!m || !m.wahl.length) return;
  vibrateShort();
  smCruxSichern(m);
  m.id = null; m.wahl = [];
  smZeichnen();
}
// Auswahl der gerade offenen Route übernehmen (auch beim Wechsel zur nächsten Route und beim Beenden)
export function smCruxSichern(m) {
  const r = m && m.art === 'crux' && m.id && smRoute(m.id);
  if (!r) return;
  const alt = routeCrux(r);
  if (alt.join() === m.wahl.join()) return;
  if (m.wahl.length) { if (!alt.length) m.neu++; m.fertig.add(m.id); } else { m.neu--; m.fertig.delete(m.id); }
  smCruxSpeichern(r, m.wahl.slice());
}
// Nur die Spalte crux, damit gleichzeitige Änderungen anderer an der Route erhalten bleiben
export async function smCruxSpeichern(route, crux) {
  const id = String(route.id), alt = routeCrux(route);
  const setzen = c => { const r = smRoute(id); if (r) r.crux = c; routeExtras[id] = { ...(routeExtras[id] || {}), crux: c }; saveRouteExtras(); };
  if (!canCreatePartnerRoute(route.gymName)) return;
  setzen(crux);
  if (!currentAuthUser) { saveStorage('boulder_map_routes', mapRoutes); return; }
  const { data, error } = await supabaseClient.from('gym_map_routes').update({ crux }).eq('id', route.id).select('id');
  if (error || !data?.length) { setzen(alt); showAppToast('Die Crux konnte nicht gespeichert werden.'); }
}
export function smKeine() {
  const m = mapStatMode;
  if (!m) return;
  if (m.art === 'vergessen') { smMerken('o', m.ids); smMelden('Alles klar, die sind noch offen. Ich frage nicht noch einmal.', 'zu'); return; }
  roboSave({ w: todayLocalIso() }); smMelden('Alles klar. Probier es ruhig mal: Beim zweiten Mal kletterst du oft sauberer.', 'zu');
}
export async function smWdhSpeichern() {
  const m = mapStatMode;
  if (!m || !m.dran.size) return;
  const routen = [...m.dran.keys()].map(smRoute).filter(Boolean), n = routen.length;
  roboSave({ w: todayLocalIso() });
  // läuft eine Session, gehören sie dazu; sonst 'import_done': zählt ab heute, fragt aber nicht nach einer Session für heute
  routen.forEach(r => smSpeichern(r, { repeats: quickState(r).repeats + 1 }, activeSessionCovers(r) ? {} : { herkunft: 'import_done' }));
  smMelden(n === 1 ? '1 Wiederholung gespeichert. Die Heatmap zählt sie ab heute mit.' : `${n} Wiederholungen gespeichert. Die Heatmap zählt sie ab heute mit.`, 'spots');
}
export function smFertig() {
  const m = mapStatMode;
  if (!m) return;
  if (m.art === 'crux') {
    const c = smCruxStand(m.gym);
    smMelden(c.fehlt ? `Crux bei ${c.n} von ${c.ges} Routen. Noch ${c.fehlt}, dann siehst du Griffe und Stile.` : 'Geschafft! Ab jetzt siehst du in der Statistik auch Griffe und Stile.', c.fehlt ? 'zu' : 'perf');
  } else smMelden(m.neu === 1 ? '1 Top nachgetragen. „Stärken & Schwächen“ ist jetzt genauer.' : `${m.neu} Tops nachgetragen. „Stärken & Schwächen“ ist jetzt genauer.`, 'perf');
}
// Rückmeldung in Robos Fenster; ziel: Karte der Statistik, zu der „Statistik ansehen“ springt
export function smMelden(text, ziel) {
  smEnde();
  roboUi.stat = ziel;
  roboMenueZeigen('stat-fertig', text);
}
export async function smStatistik() {
  const z = roboUi.stat;
  roboClose();
  await mriSaveQueue;   // erst speichern, dann zeigen
  roboStat(z === 'spots' ? '#gs-part-spots' : '#gs-part-perf')();
}
export function smRobo() { roboMenueZeigen('stat', 'Deiner Statistik fehlt noch etwas. Womit fangen wir an?'); }
