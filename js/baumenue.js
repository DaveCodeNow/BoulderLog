/* Boulderlytics – Oberfläche des Baumodus: Werkzeugleiste unten, flache Arbeitskarte darüber, Menü als Seitenleiste.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './benennen.js'; // Ladereihenfolge: dieses Modul läuft direkt nach benennen.js
import { DEFAULT_SECTOR_FILL, activeLevelPlan, assignBuilderMatType, assignBuilderPanelOpen, assignBuilderSel,
  assignBuilderSelVertex, assignBuilderTool, builderActive, builderDraft, builderLayout, builderMatType,
  builderPanelOpen, builderRoot, builderSel, builderShowPlan, builderSnap, builderTool, matFill, matType, scales,
  sectorDiscipline } from './kern.js';
import { currentTab } from './navigation.js';
import { getMapGymName, getPlanAspect, updateFrameInfo } from './karte-ansicht.js';
import { builderDisplaySettingsHtml, builderInclinePickerHtml, builderMatTypeButtons, builderSelectedPolygon,
  refreshBuilderAll, setBuilderTool } from './karte-bau.js';
import { zsKarteHtml } from './zauberstab.js';
import { snKarteHtml, snPlan } from './schneiden.js';
import { bpKarteHtml, bvMerken } from './bauhilfen.js';
import { bnFuellen, bnKarteHtml } from './benennen.js';
import { escapeHtmlText } from './routen.js';
import { bTut, bTutRender } from './startseite.js';
// ---------- Ende Importe ----------

// Seite der Seitenleiste: 'liste' oder 'form' (gewählte Form bearbeiten).
// direkt = nach dem Zeichnen von selbst aufgegangen: nach dem Benennen geht es gleich zurück auf die Karte.
export const BM_ZUSCHNITT = '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg>';
export const BM = { seite: 'liste', direkt: false, neuerName: false, fein: false, art: 'sector' };

// ---------- Seitenleiste auf/zu ----------
export function toggleBuilderPanel() { if (builderPanelOpen) closeBuilderPanel(); else openBuilderPanel(); }
export function openBuilderPanel() { BM.direkt = false; bmSeite('liste'); }
export function closeBuilderPanel() {
  if (!builderPanelOpen) return;
  assignBuilderPanelOpen(false);
  // Aus der Liste gewählt, aber ein anderes Werkzeug aktiv: Markierung wieder lösen
  if (builderSel && builderTool !== 'edit') { assignBuilderSel(null); assignBuilderSelVertex(null); refreshBuilderAll(); }
  updateBuilderPanelUI();
}
export function bmSeite(seite) {
  BM.seite = seite;
  BM.neuerName = false;
  assignBuilderPanelOpen(true);
  updateBuilderPanelUI();
  const k = document.getElementById('bau-koerper');
  if (k) k.scrollTop = 0;
}
export function bmFormOeffnen(art, id) {
  assignBuilderSel({ kind: art, id });
  assignBuilderSelVertex(null);
  BM.direkt = false;
  bmSeite('form');
  refreshBuilderAll();
}
export function bmAuswahlOeffnen() { if (builderSelectedPolygon()) { BM.direkt = false; bmSeite('form'); } }
export function bmNachZeichnen() { BM.direkt = true; bmSeite('form'); }
export function bmOhneNamen() { return builderLayout ? builderLayout.sectors.filter(s => !s.name) : []; }
export function bmNaechsterOhneNamen() {
  const alle = builderLayout.sectors, ab = alle.findIndex(s => s.id === builderSel?.id);
  const s = [...alle.slice(ab + 1), ...alle.slice(0, ab + 1)].find(x => !x.name && x.id !== builderSel?.id);
  if (s) bmFormOeffnen('sector', s.id);
}
// „Ecken bearbeiten“ behält die Auswahl, alle anderen Werkzeuge beginnen ohne
export function bmWerkzeug(tool) {
  assignBuilderPanelOpen(false);
  setBuilderTool(tool);
}

export function updateBuilderPanelUI(tab) {
  const an = !!(builderActive && (typeof tab === 'string' ? tab : currentTab) === 'map');
  const auf = an && builderPanelOpen;
  document.body.classList.toggle('baumodus', an);
  const nav = document.getElementById('bottom-nav');
  if (nav) nav.inert = an;   // liegt verdeckt unter der Werkzeugleiste
  ['bau-leiste', 'bau-oben'].forEach(id => document.getElementById(id)?.classList.toggle('hidden', !an));
  const p = document.getElementById('map-builder-panel');
  if (p) { p.classList.toggle('translate-x-full', !auf); p.inert = !auf; }
  document.getElementById('map-builder-backdrop')?.classList.toggle('hidden', !auf);
  renderBuilderPanel();
  renderBuilderMini();
  if (bTut) bTutRender();   // Tutorial-Blase weicht der offenen Seitenleiste
}

// ---------- Arbeitskarte über der Werkzeugleiste ----------
export function bmHinweis() {
  const n = builderDraft ? builderDraft.points.length : 0;
  switch (builderTool) {
    case 'mat': return n ? 'Weiter Ecken setzen. Zum Schließen den ersten Punkt antippen.' : 'Tippe die Ecken der Matte an oder ziehe Linien.';
    case 'sector': return n ? 'Weiter Ecken setzen. Zum Schließen den ersten Punkt antippen.' : 'Tippe die Ecken der Wand an oder ziehe Linien.';
    case 'edit': return builderSelectedPolygon() ? 'Ecke ziehen = verschieben. Kreis auf der Kante ziehen = neue Ecke. Ecke antippen und mit dem Kreuz löschen.' : 'Tippe eine Wand oder Matte an.';
    case 'viewport': return 'Ziehe die blauen Griffe an den Rändern oder nutze die Regler.';
    case 'view': return BM.fein ? 'Zoome auf die Größe, die du prüfen willst.' : '';
    default: return '';   // Zauberstab und Schneiden bringen ihren Text selbst mit
  }
}

// Was wird gezeichnet? Eine Reihe, eine Entscheidung – gleich bei „Zeichnen“ und beim Zauberstab
export function bmArtHtml(art, fn) {
  const typ = art === 'mat' ? builderMatType === 'climb' ? 'climb' : 'boulder' : '';
  const knopf = (a, t, text) => `<button type="button" data-on-click="${fn}('${a}', '${t}')" aria-pressed="${a === art && t === typ}" class="${a === art && t === typ ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-300'} flex-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap">${text}</button>`;
  return `<div class="flex gap-1.5">${knopf('sector', '', 'Sektor')}${knopf('mat', 'boulder', 'Bouldermatte')}${knopf('mat', 'climb', 'Klettermatte')}</div>`;
}
// Ohne Angabe (Knopf in der Leiste): zuletzt gewählte Art. Eine angefangene Form behält ihre Punkte und wechselt nur die Art.
export function bmZeichnen(art, typ) {
  if (art) BM.art = art;
  if (typ) assignBuilderMatType(typ);
  if (builderDraft && !builderDraft.wand && builderDraft.kind !== 'cut') {
    builderDraft.kind = BM.art;
    assignBuilderTool(BM.art);
    refreshBuilderAll();
  } else setBuilderTool(BM.art);
}

export function bmAuswahlHtml() {
  const f = builderSelectedPolygon();
  if (!f) return '';
  const matte = builderSel.kind === 'mat';
  return `<button type="button" data-on-click="bmAuswahlOeffnen()" class="bau-auswahl">${bmFarbe(f, matte)}${bmName(f, matte)}<span class="bau-mehr">${matte ? 'Art und Farbe' : 'Name und Neigung'} ›</span></button>
    <button type="button" data-on-click="builderDeleteSelected()" class="bau-knopf w-full text-red-400 ico-cur">🗑 <span>${matte ? 'Matte löschen' : 'Sektor löschen'}</span></button>`;
}

export function renderBuilderMini() {
  const mini = document.getElementById('map-builder-mini');
  if (!mini) return;
  const show = !!(builderActive && currentTab === 'map' && !builderPanelOpen);
  mini.classList.toggle('hidden', !show);
  if (!show) return;
  const titel = { viewport: 'Ausschnitt', view: 'Punkte und Wandnamen', namen: 'Wände benennen', pruefen: 'Fehlt noch etwas?' }[builderTool] || '';
  document.getElementById('bld-mini-kopf').classList.toggle('hidden', !titel);
  document.getElementById('bld-mini-tool').textContent = titel;
  const hint = document.getElementById('bld-hint'), text = bmHinweis();
  hint.textContent = text;
  hint.classList.toggle('hidden', !text);

  const extra = document.getElementById('bld-mini-extra');
  const html = builderTool === 'wand' ? zsKarteHtml() : builderTool === 'cut' ? snKarteHtml()
    : builderTool === 'pruefen' ? bpKarteHtml() : builderTool === 'namen' ? bnKarteHtml() : builderTool === 'view' ? builderDisplaySettingsHtml() : builderTool === 'viewport' ? bmAusschnittHtml()
    : builderTool === 'mat' || builderTool === 'sector' ? bmArtHtml(builderTool, 'bmZeichnen')
    : builderTool === 'edit' ? bmAuswahlHtml() : '';
  extra.classList.toggle('hidden', !html);
  // Nicht neu aufbauen, während ein Regler des Zauberstabs gezogen wird
  // und nicht beim Benennen (Eingabefeld und Tastatur sollen stehen bleiben)
  if (!(builderTool === 'namen' && document.getElementById('bn-feld')) && !(builderTool === 'wand' && builderDraft && extra.contains(document.activeElement) && document.activeElement.type === 'range')) extra.innerHTML = html;
  if (builderTool === 'namen') bnFuellen();
  if (builderTool === 'viewport') updateFrameInfo();

  const n = builderDraft ? builderDraft.points.length : 0;
  const dr = document.getElementById('bld-mini-draft');
  dr.classList.toggle('hidden', !n);
  dr.classList.toggle('flex', !!n);
  const ok = document.getElementById('bld-draft-ok'), schnitt = builderTool === 'cut';
  ok.textContent = schnitt ? '✂ Jetzt schneiden' : builderDraft?.wand ? '✓ Übernehmen' : '✓ Form schließen';
  // Blass = noch nicht möglich; bleibt antippbar und sagt dann, was fehlt
  ok.classList.toggle('bau-blass', !!n && (schnitt ? n < 2 || !snPlan(builderDraft.points).length : n < 3));
}

export function bmAusschnittHtml() {
  const regler = (achse, text, min) => `<label class="flex items-center gap-3 text-xs text-slate-300"><span class="w-12 flex-none">${text}</span>
    <input id="bld-frame-${achse}" type="range" min="${min}" max="300" step="1" data-achse="${achse}" data-on-input="builderSetFrameSize(this.dataset.achse, this.value)" data-on-change="bvMerken()" class="flex-1 min-w-0 accent-emerald-500"></label>`;
  return `${regler('w', 'Breite', 40)}${regler('h', 'Höhe', 30)}
    <div class="flex items-center justify-between gap-2"><span id="bld-frame-info" class="text-[11px] text-slate-400"></span>
      <button type="button" data-on-click="builderResetFrame()" class="bau-knopf klein">↺ Standardgröße</button></div>`;
}

// ---------- Inhalt der Seitenleiste ----------
export function bmFarbe(f, matte) {
  return `<span class="bau-farbe" style="background:${escapeHtmlText(matte ? matFill(f) : (f.fill || DEFAULT_SECTOR_FILL))}"></span>`;
}
export function bmName(f, matte) {
  if (matte) return `<span class="bau-name">${matType(f) === 'climb' ? 'Klettermatte' : 'Bouldermatte'}</span>`;
  return f.name ? `<span class="bau-name" data-i18n-skip>${escapeHtmlText(f.name)}</span>` : '<span class="bau-name text-amber-400">Ohne Namen</span>';
}
export function bmTitel(text, zahl) {
  return `<h4 class="bau-titel">${text}${zahl == null ? '' : `<span>${zahl}</span>`}</h4>`;
}

export function bmListeHtml() {
  const L = builderLayout;
  const zeile = (f, art) => `<button type="button" class="zeile" data-art="${art}" data-id="${escapeHtmlText(f.id)}" data-on-click="bmFormOeffnen(this.dataset.art, this.dataset.id)">${bmFarbe(f, art === 'mat')}${bmName(f, art === 'mat')}<span class="bau-mehr">›</span></button>`;
  const leer = text => `<p class="text-xs text-slate-400 py-2">${text}</p>`;
  const weg = (symbol, titel, text, tool) => `<button type="button" class="zeile" data-tool="${tool}" data-on-click="bmWerkzeug(this.dataset.tool)"><span class="bau-symbol">${symbol}</span><span class="min-w-0"><span class="block">${titel}</span><span class="bau-unter">${text}</span></span><span class="bau-mehr">›</span></button>`;
  const schalter = (titel, text, an, handler) => `<div class="zeile"><span class="min-w-0"><span class="block">${titel}</span><span class="bau-unter">${text}</span></span>
    <button type="button" role="switch" aria-checked="${an}" aria-label="${titel}" data-on-click="${handler}" class="tro-tgl ml-auto${an ? ' on' : ''}"></button></div>`;
  const offen = bmOhneNamen().length;
  return `<button type="button" id="bau-tutorial" data-on-click="bTutMenue()" class="bau-auswahl"><span class="bau-symbol">📖</span>Tutorial-Modus<span class="bau-mehr">${bTut ? 'Neu starten' : 'Starten'} ›</span></button>
    ${offen ? `<button type="button" class="bau-auswahl mt-2" data-on-click="bnStart()"><span id="bau-offen">${offen}</span>Wände ohne Namen<span class="bau-mehr">Benennen ›</span></button>` : ''}
    ${bmTitel('Kartenansicht')}<div class="zeilen">${activeLevelPlan(getMapGymName()) ? '<button type="button" class="zeile" data-on-click="pzBaumodus()"><span class="bau-symbol">🖼</span><span class="min-w-0"><span class="block">Plan zuschneiden und drehen</span><span class="bau-unter">Ränder wegschneiden, hochkant ausrichten</span></span><span class="bau-mehr">›</span></button>' : ''}${weg(BM_ZUSCHNITT, 'Ausschnitt', 'Ränder der Karte zuschneiden', 'viewport')}${weg('👀', 'Punkte und Wandnamen', 'Punktgrößen und ab welchem Zoom', 'view')}</div>
    ${bmTitel('Beim Zeichnen')}<div class="zeilen">${schalter('Magnet', 'Ecken rasten ein, gemeinsame Ecken wandern mit', builderSnap, builderSnap ? 'builderSetSnap(false)' : 'builderSetSnap(true)')}${
      activeLevelPlan(getMapGymName()) ? schalter('Plan als Vorlage', 'Hallenplan unter der Zeichnung zeigen', builderShowPlan, builderShowPlan ? 'builderTogglePlan(false)' : 'builderTogglePlan(true)') : ''}</div>
    ${bmTitel('Sektoren', L.sectors.length)}<div class="zeilen">${L.sectors.map(s => zeile(s, 'sector')).join('') || leer('Noch keine Wände. Zeichne sie mit „Zauberstab“ oder „Zeichnen“.')}</div>
    ${bmTitel('Mattenbereiche', L.mats.length)}<div class="zeilen">${L.mats.map(m => zeile(m, 'mat')).join('') || leer('Noch keine Matten.')}</div>`;
}

// Kleine Übersicht: Welche Form bearbeite ich gerade? (Die Karte ist hinter der Seitenleiste verdeckt.)
export function bmVorschauHtml(gewaehlt) {
  const h = 100 / (builderLayout.aspect || getPlanAspect(getMapGymName()) || 1);
  const form = f => `<polygon points="${f.points.map(q => `${q[0]},${q[1] * h / 100}`).join(' ')}" class="${f === gewaehlt ? 'an' : ''}" vector-effect="non-scaling-stroke"/>`;
  const alle = [...builderLayout.mats, ...builderLayout.sectors].filter(f => f !== gewaehlt);
  return `<svg class="bau-vorschau" viewBox="-1 -1 102 ${h + 2}" aria-hidden="true">${alle.map(form).join('')}${form(gewaehlt)}</svg>`;
}

export function bmFormHtml(f) {
  const matte = builderSel.kind === 'mat';
  const farbe = `${bmTitel('Farbe')}<div class="zeilen"><div class="zeile"><label class="flex items-center gap-3 cursor-pointer"><input type="color" value="${escapeHtmlText(matte ? matFill(f) : (f.fill || DEFAULT_SECTOR_FILL))}" data-on-input="builderSetFill(this.value)" data-on-change="bvMerken()" class="w-9 h-7 rounded bg-transparent border border-slate-600 cursor-pointer">Ändern</label>
      <button type="button" data-on-click="builderResetFill()" class="bau-knopf klein ml-auto">Standard</button></div>
      ${matte ? '' : '<button type="button" class="zeile" data-on-click="builderFillAllSectors()">Farbe für alle Sektoren nehmen<span class="bau-mehr">›</span></button>'}</div>`;
  const form = `${bmTitel('Form')}<div class="zeilen"><button type="button" class="zeile" data-on-click="bmWerkzeug('edit')"><span class="bau-symbol">✎</span>Ecken bearbeiten<span class="bau-mehr">›</span></button>
      <button type="button" class="zeile" data-on-click="bmWerkzeug('cut')"><span class="bau-symbol">✂</span>Schneiden<span class="bau-mehr">›</span></button>
      <button type="button" class="zeile text-red-400 ico-cur" data-on-click="builderDeleteSelected()"><span class="bau-symbol ico-cur">🗑</span>${matte ? 'Matte löschen' : 'Sektor löschen'}</button></div>`;
  if (matte) return `${bmVorschauHtml(f)}${bmTitel('Art der Mattenfläche')}${builderMatTypeButtons(matType(f))}${farbe}${form}`;

  const zones = scales[getMapGymName()]?.zones || [];
  const used = new Set([builderRoot, ...Object.values(builderRoot.levelLayouts || {})].flatMap(x => x.sectors || []).filter(s => s.id !== f.id).map(s => s.name).filter(Boolean));
  const neu = BM.neuerName || !zones.length;
  const options = `<option value="">– kein Name –</option>` + zones.map(z => `<option value="${escapeHtmlText(z)}" ${z === f.name ? 'selected' : ''}>${escapeHtmlText(z)}${used.has(z) ? ' (schon vergeben)' : ''}</option>`).join('');
  const tut = bTut && BM.direkt && !f.name ? '<p class="bau-tut">Gib der Wand einen Namen, am besten so, wie sie in deiner Halle heißt. Danach geht es zurück zur Karte.</p>' : '';
  return `${tut}${bmVorschauHtml(f)}
    ${bmTitel('Name')}
    ${zones.length ? `<select aria-label="Name" data-on-change="builderSetSectorName(this.value)" class="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-sm text-slate-100">${options}</select>` : ''}
    ${neu ? `<div class="flex gap-2 pt-2"><input id="bld-new-name" type="text" placeholder="z. B. Boulderhöhle" aria-label="Neuer Name" data-on-keydown.enter.prevent="builderCreateSectorName()" class="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-sm text-slate-100">
      <button type="button" data-on-click="builderCreateSectorName()" class="bg-emerald-600 hover:bg-emerald-500 text-white px-3 rounded-lg text-xs font-bold">Anlegen</button></div>`
      : '<button type="button" data-on-click="bmNeuerName()" class="bau-neu">+ Neuer Name</button>'}
    ${bmTitel('Wandneigung')}<p class="bau-unter pb-2">Neue Routen in diesem Sektor übernehmen sie.</p>${builderInclinePickerHtml(f.incline)}
    ${farbe}${form}
    <p class="bau-unter py-3">${sectorDiscipline(builderLayout, f) === 'climb' ? 'Kletterbereich, nach der Matte darunter' : 'Boulderbereich, nach der Matte darunter'}</p>`;
}
export function bmNeuerName() {
  BM.neuerName = true;
  renderBuilderPanel();
  document.getElementById('bld-new-name')?.focus();
}

export function renderBuilderPanel() {
  const koerper = document.getElementById('bau-koerper');
  if (!koerper) return;
  // Kleine Zahl am Menü-Knopf: Wände ohne Namen
  const offen = bmOhneNamen().length, zahl = document.getElementById('bau-menue-zahl');
  if (zahl) { zahl.textContent = offen; zahl.classList.toggle('hidden', !offen); }
  Object.entries({ zeichnen: 'bld-tool-draw', wand: 'bld-tool-wand', cut: 'bld-tool-cut', edit: 'bld-tool-edit' })
    .forEach(([t, id]) => document.getElementById(id)?.setAttribute('aria-pressed', t === (builderTool === 'mat' || builderTool === 'sector' ? 'zeichnen' : builderTool)));
  if (!builderActive) { koerper.innerHTML = ''; return; }
  if (!builderPanelOpen) return;   // die Seite baut sich beim Öffnen auf (beim Zufahren bleibt der alte Inhalt stehen)
  const f = BM.seite === 'form' ? builderSelectedPolygon() : null;
  if (!f) BM.seite = 'liste';
  document.getElementById('bau-kopf-titel').textContent = !f ? '🏗️ Hallenkarte bauen' : builderSel.kind === 'mat' ? 'Matte' : 'Sektor';
  document.getElementById('bau-zurueck').classList.toggle('hidden', !f);
  koerper.innerHTML = f ? bmFormHtml(f) : bmListeHtml();
  const weiter = f && bmOhneNamen().some(s => s.id !== f.id);
  document.getElementById('bau-fuss').innerHTML = f
    ? `${BM.direkt && !weiter ? '<button type="button" data-on-click="bvZurueck()" class="bau-knopf">↶ Form ändern</button>' : ''}${weiter ? '<button type="button" data-on-click="bmNaechsterOhneNamen()" class="bau-knopf">Nächster ohne Namen</button>' : ''}<button type="button" data-on-click="closeBuilderPanel()" class="bau-knopf voll">Zur Karte</button>`
    : '<button type="button" data-on-click="builderCancel()" class="bau-knopf">Abbrechen</button><button type="button" data-on-click="bpFertig()" class="bau-knopf voll">Fertig</button>';
}
// Läuft nach jeder Änderung – hier merkt sich auch „Rückgängig“ den Stand (bauhilfen.js)
export function renderBuilderContext() { bvMerken(); renderBuilderPanel(); renderBuilderMini(); }
