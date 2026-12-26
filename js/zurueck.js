/* Boulderlytics – Zurück-Taste (Android, Browser): schließt erst das Oberste, was offen ist, statt die App zu verlassen.
   Reihenfolge: App-Dialog → oberstes Fenster (*-modal) → Schubladen (Logbuch, Social, Filter) → Popover/Menüs der Karte →
   Kartenmodi (Auswahl auf der Karte, Baumodus, Routen setzen, Session-/Heatmap-/Social-Ansicht, Nachtragen) → Unter-Reiter der
   Einstellungen → Startseite. Erst auf der Startseite ohne Offenes verlässt „Zurück“ die App bzw. Seite.
   Technik: ein einziger zusätzlicher Verlaufseintrag (beim ersten Antippen – ohne Nutzeraktion überspringt Chrome solche
   Einträge). Jedes „Zurück“ landet auf dem Grundeintrag (popstate); ist etwas geschlossen worden, kommt der Zusatzeintrag
   wieder drauf. Neue Fenster brauchen nichts Eigenes: id auf „-modal“, Klasse hidden zum Verbergen, Schließen über
   data-on-click(.self)="close…" am Hintergrund oder einen Knopf data-on-click="close…/cancel…" darin. Fenster ohne solchen
   Knopf (Pflicht-Popups) bleiben offen, „Zurück“ tut dort nichts.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './website.js'; // Ladereihenfolge: dieses Modul läuft direkt nach website.js
import { CH, assignMapEditMode, builderActive, builderPanelOpen, mapEditMode, mapHeatView, mapSessionDetailId,
  mapSessionView, mapStatMode } from './kern.js';
import { MAP_POPOVERS, closeMapEditMenu, closeMapPopovers, currentTab, lastSubView, switchSubView, switchView,
  toggleMapFilterDrawer, updateMapEditModeUI } from './navigation.js';
import { builderCancel } from './karte-bau.js';
import { closeBuilderPanel } from './baumenue.js';
import { endMapBackfill, endMapSessionView, mapBackfill, showMapSessionDetail } from './projekte-sessions.js';
import { quickClose } from './schnell.js';
import { chEndMapPick } from './challenges.js';
import { closeLogbook } from './ziele.js';
import { SOC, socCloseDrawer, socEndView } from './social.js';
import { endMapHeatView } from './heatmap.js';
import { roboClose } from './robo.js';
import { smEnde } from './statmodus.js';
// ---------- Ende Importe ----------

export let zurueckAktiv = false;
export let zurueckUrl = '';   // Adresse des Zusatzeintrags (der Grundeintrag kann noch Einladungs-Links o. Ä. tragen)

export function zurueckStart() {
  if (zurueckAktiv || !window.history || !history.pushState) return;
  zurueckAktiv = true;
  zurueckUrl = location.href;
  history.pushState({ blZurueck: 1 }, '', zurueckUrl);
}

// Andere Module räumen die Adresse per replaceState auf (Einladungs-Token, Anmelde-Rückgabe): merken für den Zusatzeintrag
export const zurueckReplaceOrig = history.replaceState.bind(history);
history.replaceState = function (state, title, url) {
  zurueckReplaceOrig(state, title, url);
  if (zurueckAktiv) zurueckUrl = location.href;
};

export function zurueckPop() {
  if (!zurueckAktiv) return;
  let geschlossen = false;
  try { geschlossen = zurueckSchliessen(); } catch (e) { console.warn('Zurück-Taste:', e); geschlossen = true; }
  if (geschlossen) { history.pushState({ blZurueck: 1 }, '', zurueckUrl); return; }
  // Nichts mehr offen: App bzw. Seite wirklich verlassen
  zurueckAktiv = false;
  history.back();
}

export function zurueckSichtbar(el) {
  return !!el && !el.classList.contains('hidden') && el.getClientRects().length > 0;
}

// Ein Fenster schließen, wie es ein Tipp auf den Hintergrund oder auf ✕ täte (deren eigene Logik läuft mit, z. B. Speichern)
export function zurueckFensterSchliessen(el) {
  const hinten = el.getAttribute('data-on-click.self') || el.getAttribute('data-on-click') || '';
  if (/^\s*close/.test(hinten)) {
    el.dataset.downOutside = 'true';   // closeModalIfPressedOnBackdrop: Druck begann auf dem Hintergrund
    el.click();
    return;
  }
  const knopf = [...el.querySelectorAll('[data-on-click]')]
    .find(b => /^\s*(close|cancel)/.test(b.getAttribute('data-on-click')) && b.getClientRects().length > 0);
  if (knopf) knopf.click();
  // sonst: Pflicht-Fenster – offen lassen
}

export function zurueckSchliessen() {
  // 0. Robos Textfenster
  if (roboClose()) return true;
  // 1. App-Dialog (uiAlert/uiConfirm/uiPrompt)
  const dlg = document.getElementById('app-dialog');
  if (zurueckSichtbar(dlg)) {
    const abbr = document.getElementById('app-dialog-cancel');
    if (dlg.dataset.sticky !== 'true') (zurueckSichtbar(abbr) ? abbr : document.getElementById('app-dialog-ok')).click();
    return true;
  }
  // 2. Oberstes Fenster: höchster z-index, bei Gleichstand das spätere im Dokument
  const fenster = [...document.querySelectorAll('[id$="-modal"]')].filter(zurueckSichtbar);
  if (fenster.length) {
    const z = el => parseInt(getComputedStyle(el).zIndex, 10) || 0;
    const oben = fenster.reduce((a, b) => (z(b) >= z(a) ? b : a));
    zurueckFensterSchliessen(oben);
    return true;
  }
  // 3. Schubladen
  const lb = document.getElementById('logbook-drawer');
  if (lb && !lb.classList.contains('translate-x-full')) { closeLogbook(); return true; }
  if (SOC.drawerOpen) { socCloseDrawer(); return true; }
  const flt = document.getElementById('map-filter-drawer');
  if (flt && !flt.classList.contains('translate-x-full')) { toggleMapFilterDrawer(); return true; }
  // 4. Popover und Menüs der Karte
  if (quickClose()) return true;
  if (MAP_POPOVERS.some(id => zurueckSichtbar(document.getElementById(id)))) { closeMapPopovers(); return true; }
  if (zurueckSichtbar(document.getElementById('map-edit-menu'))) { closeMapEditMenu(); return true; }
  // 5. Kartenmodi
  if (currentTab === 'map') {
    if (mapStatMode) { smEnde(); return true; }
    if (CH.mapPick) { chEndMapPick(false); return true; }
    if (builderActive) { if (builderPanelOpen) closeBuilderPanel(); else builderCancel(); return true; }
    if (mapEditMode) { assignMapEditMode(false); updateMapEditModeUI(); return true; }
    if (mapSessionView && mapSessionDetailId) { showMapSessionDetail(null); return true; }
    if (mapSessionView) { endMapSessionView(); return true; }
    if (mapHeatView) { endMapHeatView(); return true; }
    if (SOC.view) { socEndView(); return true; }
    if (mapBackfill) { endMapBackfill(); return true; }
  }
  // 6. Unter-Reiter der Einstellungen → Hallenprofil, andere Reiter → Startseite
  if (currentTab === 'settings' && lastSubView.settings !== 'settings') { switchSubView('settings'); return true; }
  if (currentTab !== 'home' && !document.body.classList.contains('guest-mode')) { switchView('home'); return true; }
  return false;
}

window.addEventListener('popstate', zurueckPop);
// Erst nach dem ersten Antippen einhängen: Chrome überspringt Verlaufseinträge, die ohne Nutzeraktion entstanden sind
document.addEventListener('pointerdown', zurueckStart, { capture: true, once: true });
document.addEventListener('keydown', zurueckStart, { capture: true, once: true });
