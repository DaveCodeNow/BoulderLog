/* Boulderlytics – seltenere Kletterstile und Grifftypen (Hooking, Kneebar, Gaston …): eine Liste für alle Stellen mit Chips.
   Die häufigen Chips stehen in index.html; die seltenen hängt merkmaleAufbauen daran an, zugeklappt hinter „Mehr“.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './kern.js'; // Ladereihenfolge: dieses Modul läuft direkt nach kern.js
// ---------- Ende Importe ----------

// Gespeicherter Wert → Anzeigename. Neue Einträge genügen hier (+ i18n.js); Werte nie umbenennen, sie stehen an den Routen
export const MEHR_STILE = { Hooking: 'Hooking', Kneebar: 'Kneebar', Bathang: 'Bathang', DropKnee: 'Drop Knee', Dihedral: 'Verschneidung', Campus: 'Campus',
  LockOff: 'Blockieren', Compression: 'Kompression', Coordination: 'Koordination' };
export const MEHR_GRIFFE = { Gaston: 'Gaston', Undercling: 'Undercling', Sidepull: 'Sidepull' };

export function merkmaleAufbauen() {
  for (const [auswahl, liste] of [['input[name="mr-styles"]', MEHR_STILE], ['input[name="mr-holds"]', MEHR_GRIFFE], ['input.mri-style-check', MEHR_STILE], ['input.mri-hold-check', MEHR_GRIFFE],
    ['input.flt-style-check', MEHR_STILE], ['input.flt-hold-check', MEHR_GRIFFE], ['input.ch-style-check', MEHR_STILE], ['input.ch-hold-check', MEHR_GRIFFE]]) {
    const muster = document.querySelector(auswahl)?.closest('label'), kasten = muster?.parentElement;
    if (!kasten || kasten.querySelector('.chip-mehr')) continue;
    for (const [wert, name] of Object.entries(liste)) {
      const label = muster.cloneNode(true), feld = label.querySelector('input');
      feld.checked = false;
      feld.setAttribute('value', wert);
      label.replaceChildren(feld, ` ${name}`);
      label.classList.add('chip-mehr');
      kasten.append(label);
    }
    const knopf = document.createElement('button');
    knopf.type = 'button';
    knopf.className = 'mehr-knopf';
    knopf.setAttribute('data-on-click', 'merkmaleMehr(this)');
    knopf.setAttribute('aria-expanded', 'false');
    knopf.textContent = 'Mehr';
    kasten.append(knopf);
  }
  for (const [id, liste] of [['p-style', MEHR_STILE], ['p-holdtype', MEHR_GRIFFE]]) {
    document.getElementById(id)?.append(...Object.entries(liste).map(([wert, name]) => new Option(name, wert)));
  }
}
// Zugeklappt bleiben gewählte (und im Filter ausgeschlossene) Chips sichtbar, siehe .chip-mehr in stile.css
export function merkmaleMehr(knopf) {
  const auf = knopf.parentElement.toggleAttribute('data-mehr');
  knopf.setAttribute('aria-expanded', String(auf));
  knopf.textContent = auf ? 'Weniger' : 'Mehr';
}
merkmaleAufbauen();
