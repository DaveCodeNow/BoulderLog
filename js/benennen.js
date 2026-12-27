/* Boulderlytics – Baumodus: Wände nacheinander benennen. Die Karte fährt zur Wand, sie leuchtet, der Name wird nur noch angetippt.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './planschnitt.js'; // Ladereihenfolge: dieses Modul läuft direkt nach planschnitt.js
import { pointInPolygon, polygonBBox, polygonCentroid } from './helfer.js';
import { assignBuilderSel, assignBuilderSelVertex, assignMapFocusedSectorId, builderActive, builderLayout,
  builderRoot, builderSel, builderTool, mapStageSize, mapView, scales, sektorWort } from './kern.js';
import { animateWin, clientToMap, getMapGymName, getVisibleArea, getWinBase, mapToScreen,
  resetMapZoom } from './karte-ansicht.js';
import { addZoneToGym, builderSelectedPolygon, refreshBuilderAll, setBuilderTool } from './karte-bau.js';
import { bmWerkzeug } from './baumenue.js';
import { escapeHtmlText, vibrateShort } from './routen.js';
// ---------- Ende Importe ----------

// Werkzeug 'namen' in der Arbeitskarte. Die Wand ist normal ausgewählt (builderSel); Tipp auf eine andere Wand springt dorthin,
// auch zu schon benannten (umbenennen). Das Eingabefeld bleibt beim Weitergehen stehen, damit die Tastatur offen bleibt.
export const BN = { spaeter: new Set() };

export const bnWand = () => builderSel?.kind === 'sector' ? builderSelectedPolygon() : null;
export function bnStart() {
  BN.spaeter.clear();
  bmWerkzeug('namen');
  bnWeiter();
}
// Nächste Wand ohne Namen: hinter der jetzigen weiter, Übersprungene erst zum Schluss
export function bnWeiter() {
  const alle = builderLayout.sectors, ab = alle.findIndex(s => s.id === builderSel?.id);
  const offen = [...alle.slice(ab + 1), ...alle.slice(0, ab + 1)].filter(s => !s.name);
  if (offen.length && offen.every(s => BN.spaeter.has(s.id))) BN.spaeter.clear();
  bnWaehlen(offen.find(s => !BN.spaeter.has(s.id)) || null);
}
export function bnWaehlen(s) {
  assignBuilderSel(s ? { kind: 'sector', id: s.id } : null);
  assignBuilderSelVertex(null);
  const feld = document.getElementById('bn-feld');
  if (feld) feld.value = '';
  refreshBuilderAll();
  bnKamera();
}
export function bnSpaeter() {
  if (builderSel) BN.spaeter.add(builderSel.id);
  bnWeiter();
}
export function bnTipp(cx, cy) {
  const p = clientToMap(cx, cy), s = [...builderLayout.sectors].reverse().find(x => pointInPolygon(p, x.points));
  if (s) bnWaehlen(s);
}
export function bnSetzen(name) {
  const s = bnWand();
  if (!s) return;
  s.name = name;
  vibrateShort();
  bnWeiter();
}
export function bnEingabe() {
  const name = (document.getElementById('bn-feld')?.value || '').trim();
  if (!name || !bnWand()) return;
  if (bnVergeben().has(name)) { alert('So heißt schon eine andere Wand.'); return; }
  addZoneToGym(getMapGymName(), name);   // trägt den Namen sofort in die Liste ein und speichert im Hintergrund
  bnSetzen(name);
}
// Hallen ohne eigene Sektornamen: alle unbenannten Wände bekommen „Sektor A“, „Sektor B“ … (die Startnamen des Hallenprofils,
// danach geht das Alphabet weiter). Nur diese Namen, nie andere freie aus dem Profil – die gehören zu bestimmten Wänden.
// Reihenfolge im Uhrzeigersinn ab oben links, damit Nachbarn aufeinander folgen. Schon benannte bleiben (Routen hängen am Namen).
export function bnAutomatisch() {
  assignBuilderSel(null);
  const vergeben = bnVergeben(), alle = builderLayout.sectors.map(s => ({ s, m: polygonCentroid(s.points) }));
  const mx = alle.reduce((x, a) => x + a.m.x, 0) / alle.length, my = alle.reduce((y, a) => y + a.m.y, 0) / alle.length;
  const winkel = a => (Math.atan2((a.m.y - my) * mapStageSize.h, (a.m.x - mx) * mapStageSize.w) + Math.PI * 2.75) % (Math.PI * 2);
  // Hat das Hallenprofil schon solche Namen, deren Wort nehmen (die Halle kann in der anderen Sprache angelegt sein)
  const wort = (scales[getMapGymName()]?.zones || []).map(n => /^(Sektor|Sector) [A-Z]+$/.exec(n)?.[1]).find(Boolean) || sektorWort();
  let i = 0;
  const naechster = () => { for (;;) { const n = wort + ' ' + (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + i % 26); i++; if (!vergeben.has(n)) return n; } };
  const neu = alle.filter(a => !a.s.name).sort((a, b) => winkel(a) - winkel(b)).map(a => (a.s.name = naechster()));
  addZoneToGym(getMapGymName(), neu);
  vibrateShort();
  resetMapZoom();
  refreshBuilderAll();
}
export function bnVergeben() {
  return new Set([builderRoot, ...Object.values(builderRoot.levelLayouts || {})].flatMap(x => x.sectors || []).filter(s => s.id !== builderSel?.id).map(s => s.name).filter(Boolean));
}
// Nach „Rückgängig“ zurück zu der Wand, deren Name gerade weggefallen ist
export function bnNachVerlauf(vorher) {
  if (builderTool !== 'namen') return;
  const alt = new Map(vorher.sectors.map(s => [s.id, s.name || '']));
  bnWaehlen(builderLayout.sectors.find(s => alt.has(s.id) && alt.get(s.id) !== (s.name || '')) || bnWand());
}

// Wand in den freien Bereich zwischen den Knöpfen oben und der Arbeitskarte holen; mit Umgebung, damit man sie wiedererkennt
export function bnKamera() {
  const s = bnWand(), c = document.getElementById('map-container'), karte = document.getElementById('map-builder-mini');
  if (!s || !c || !karte) return;
  const b = polygonBBox(s.points), A = getVisibleArea(), W = mapStageSize.w * mapView.k, H = mapStageSize.h * mapView.k;
  const oben = 64, unten = Math.max(oben + 120, karte.getBoundingClientRect().top - 12);
  const zoom = Math.min(3, Math.max(1, Math.min(A.w * 0.6 / Math.max(24, (b.maxX - b.minX) / 100 * W), (unten - oben) * 0.6 / Math.max(24, (b.maxY - b.minY) / 100 * H))));
  const m = mapToScreen((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2), base = getWinBase();
  assignMapFocusedSectorId(null);
  animateWin(zoom, A.w / 2 - base.x - zoom * (m.x + c.clientLeft), (oben + unten) / 2 - base.y - zoom * (m.y + c.clientTop));
}

// ---------- Arbeitskarte ----------
export function bnKarteHtml() {
  return `<div class="flex items-baseline justify-between gap-3"><b id="bn-titel" class="text-sm text-slate-100 min-w-0 truncate"></b><span id="bn-rest" class="flex-none text-[11px] text-slate-400"></span></div>
    <div id="bn-namen"></div>
    <div id="bn-neu" class="flex gap-2"><input id="bn-feld" type="text" enterkeyhint="next" autocomplete="off" placeholder="Neuer Name, z. B. Boulderhöhle" aria-label="Neuer Name" data-on-keydown.enter.prevent="bnEingabe()" class="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-sm text-slate-100">
      <button type="button" data-on-click="bnEingabe()" class="bau-knopf voll">Anlegen</button></div>
    <div id="bn-fuss" class="flex gap-2"></div>`;
}
export function bnFuellen() {
  const s = bnWand(), offen = builderLayout.sectors.filter(x => !x.name).length, vergeben = bnVergeben();
  const frei = (scales[getMapGymName()]?.zones || []).filter(z => !vergeben.has(z) && z !== s?.name);
  const setze = (id, text, html) => { const e = document.getElementById(id); if (html == null) e.textContent = text; else e.innerHTML = html; return e; };
  setze('bn-titel', !s ? (offen ? 'Tippe eine Wand an.' : 'Alle Wände haben einen Namen.') : s.name || 'Wie heißt diese Wand?').toggleAttribute('data-i18n-skip', !!s?.name);
  setze('bn-rest', offen ? `Noch ${offen} ohne Namen` : '');
  const liste = setze('bn-namen', '', s ? frei.map(z => `<button type="button" class="bn-name" data-i18n-skip data-name="${escapeHtmlText(z)}" data-on-click="bnSetzen(this.dataset.name)">${escapeHtmlText(z)}</button>`).join('') : '');
  liste.classList.toggle('hidden', !s || !frei.length);
  document.getElementById('bn-neu').classList.toggle('hidden', !s);
  setze('bn-fuss', '', offen && s ? `${offen > 1 ? '<button type="button" data-on-click="bnSpaeter()" class="bau-knopf klein">Überspringen</button>' : ''}<button type="button" data-on-click="bnAutomatisch()" class="bau-knopf klein flex-1">Alle automatisch</button>`
    : offen ? '<button type="button" data-on-click="bnWeiter()" class="bau-knopf voll flex-1">Nächste Wand</button>'
    : '<button type="button" data-on-click="bnEnde()" class="bau-knopf voll flex-1">Zurück zur Karte</button>');
}
export function bnEnde() { resetMapZoom(); setBuilderTool('edit'); }

// Tastatur offen: Arbeitskarte darüber heben (position: fixed richtet sich sonst nach dem ganzen Bildschirm)
if (window.visualViewport) {
  let warte = 0;
  window.visualViewport.addEventListener('resize', () => {
    if (!builderActive || builderTool !== 'namen') return;
    const vv = window.visualViewport, hoch = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    document.documentElement.style.setProperty('--tastatur', (hoch > 100 ? hoch : 0) + 'px');
    clearTimeout(warte);
    warte = setTimeout(bnKamera, 150);
  });
}
