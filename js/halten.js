/* Boulderlytics – Knöpfe mit zwei Wegen: kurz tippen = wie immer, gedrückt halten = Abkürzung (28.12.2026).
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './ruhetimer.js'; // Ladereihenfolge: dieses Modul läuft direkt nach ruhetimer.js
import { builderActive, homeGym, scales } from './kern.js';
import { darfHalleBauen, hasActiveMapFilters, kartenAnsichtenBeenden, resetMapFilters } from './navigation.js';
import { getMapGymName } from './karte-ansicht.js';
import { openMapBuilder } from './karte-bau.js';
import { vibrateShort } from './routen.js';
import { showAppToast } from './anmeldung.js';
import { askSessionNotifications, beginActiveSession, loadActiveSession } from './projekte-sessions.js';
import { timerErlaubnis, timerNeuStarten } from './ruhetimer.js';
// ---------- Ende Importe ----------

// Ein Knopf mit data-halten="…" bekommt beim Halten einen Ring, der sich füllt; ist er voll, läuft tun().
// darf: gibt es die Abkürzung gerade? Sonst passiert beim Halten nichts Besonderes, der Klick bleibt.
// los: beim Loslassen – Ton und Benachrichtigung brauchen eine echte Nutzer-Geste, die liefert erst das Loslassen.
export const HALTEN_MS = 800;   // = Dauer des Rings in css/stile.css (.halte-ring)
export const HALTEN = {
  // Stift der Karte: Hallenkarte bauen
  bau: { darf: () => !builderActive && darfHalleBauen(getMapGymName()), tun: () => { kartenAnsichtenBeenden(); openMapBuilder(); } },
  // Timer-Knopf: Pause sofort (neu) starten, mit der zuletzt gewählten Zeit
  timer: { darf: () => true, tun: () => timerNeuStarten(), los: () => timerErlaubnis() },
  // Filter-Knopf: Filter zurücksetzen
  filter: { darf: () => hasActiveMapFilters(), tun: () => { resetMapFilters(); showAppToast('Filter zurückgesetzt'); } },
  // „Session starten“: sofort in der Stammhalle, ohne Fenster
  session: { darf: () => !!scales[homeGym] && !loadActiveSession(), tun: () => beginActiveSession(homeGym, ''), los: () => askSessionNotifications() }
};
export let haltenLauf = null;   // { knopf, ring, timer, x, y }

export function haltenAbbrechen() {
  if (!haltenLauf) return;
  clearTimeout(haltenLauf.timer);
  haltenLauf.ring.remove();
  haltenLauf = null;
}
export function haltenRing(knopf) {
  const b = knopf.offsetWidth + 8, h = knopf.offsetHeight + 8, r = Math.min(h / 2, (parseFloat(getComputedStyle(knopf).borderTopLeftRadius) || 0) + 4);
  const t = document.createElement('template');
  t.innerHTML = `<svg class="halte-ring" width="${b}" height="${h}" viewBox="0 0 ${b} ${h}" aria-hidden="true"><path pathLength="1" d="M${b / 2} 0H${b - r}A${r} ${r} 0 0 1 ${b} ${r}V${h - r}A${r} ${r} 0 0 1 ${b - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z"/></svg>`;
  return knopf.appendChild(t.content.firstElementChild);
}
// Der Klick beim Loslassen darf nichts mehr auslösen (weder den Knopf noch das, was inzwischen darunter liegt)
export function haltenKlickSchlucken(ziel, los) {
  // tun() kann den Knopf ersetzen (Session starten): touchend kommt dann nur noch am alten Element an, nicht am Fenster
  const orte = [window, ziel], arten = ['pointerup', 'touchend', 'touchcancel'];
  const weg = e => { e.stopPropagation(); e.preventDefault(); };
  const frei = () => { window.removeEventListener('click', weg, true); window.removeEventListener('pointerdown', frei, true); };
  const ende = e => {
    if (e.type === 'pointerup' && e.pointerType === 'touch') return;   // Finger: touchend folgt und zählt am iPhone als Geste
    orte.forEach(o => arten.forEach(t => o.removeEventListener(t, ende, true)));
    if (e.type !== 'touchcancel') los?.();
    setTimeout(frei, 350);
  };
  window.addEventListener('click', weg, true);
  window.addEventListener('pointerdown', frei, true);   // spätestens beim nächsten Antippen
  orte.forEach(o => arten.forEach(t => o.addEventListener(t, ende, true)));
}
document.addEventListener('pointerdown', e => {
  haltenAbbrechen();
  const knopf = e.target.closest?.('[data-halten]'), h = knopf && HALTEN[knopf.dataset.halten];
  if (!h || !e.isPrimary || e.button > 0 || !h.darf()) return;
  haltenLauf = { knopf, ring: haltenRing(knopf), x: e.clientX, y: e.clientY, timer: setTimeout(() => {
    haltenAbbrechen();
    vibrateShort();
    haltenKlickSchlucken(e.target, h.los);
    h.tun();
  }, HALTEN_MS) };
}, true);
['pointerup', 'pointercancel'].forEach(t => window.addEventListener(t, haltenAbbrechen, true));
window.addEventListener('pointermove', e => { if (haltenLauf && Math.hypot(e.clientX - haltenLauf.x, e.clientY - haltenLauf.y) > 12) haltenAbbrechen(); }, { passive: true });
document.addEventListener('contextmenu', e => {
  if (e.target.closest?.('[data-halten]')) return e.preventDefault();
  // Am Handy kein Browser-Menü („In neuem Tab öffnen“, „Bild herunterladen“) beim Halten – gleiche Ausnahmen wie beim Markieren
  // in css/stile.css: Dort ist der Text markierbar
  if (matchMedia('(hover: none) and (pointer: coarse)').matches && e.target instanceof Element && getComputedStyle(e.target).userSelect === 'none') e.preventDefault();
});
