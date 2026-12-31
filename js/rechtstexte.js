/* Boulderlytics – Rechtstexte öffnen (AGB, Partner-AGB, Datenschutz, Impressum) – Sprache DE/EN.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './theme.js'; // Ladereihenfolge: dieses Modul läuft direkt nach theme.js
import { DEMO_AKTIV } from './demo.js';
import { currentAuthUser } from './kern.js';
import { closeModal, openModal } from './anmeldung.js';
import { maybeShowNextStepsPrompt, maybeShowWelcome, saveSeenToAccount, seenAccount } from './startseite.js';
// ---------- Ende Importe ----------

export function openPartnerTerms(){var m=document.getElementById('partner-terms-modal');var l=(window.getLang&&getLang())||'de';m.querySelectorAll('[data-imp]').forEach(function(d){d.classList.toggle('hidden',d.getAttribute('data-imp')!==l);});m.classList.remove('hidden');m.classList.add('flex');m.firstElementChild.scrollTop=0;}
export function closePartnerTerms(){var m=document.getElementById('partner-terms-modal');m.classList.add('hidden');m.classList.remove('flex');}
document.addEventListener('keydown',function(e){if(e.key==='Escape')closePartnerTerms();});

export function openTerms(){var m=document.getElementById('terms-modal');var l=(window.getLang&&getLang())||'de';m.querySelectorAll('[data-imp]').forEach(function(d){d.classList.toggle('hidden',d.getAttribute('data-imp')!==l);});m.classList.remove('hidden');m.classList.add('flex');m.firstElementChild.scrollTop=0;}
export function closeTerms(){var m=document.getElementById('terms-modal');m.classList.add('hidden');m.classList.remove('flex');}
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeTerms();});

export function openPrivacy(){var m=document.getElementById('privacy-modal');var l=(window.getLang&&getLang())||'de';m.querySelectorAll('[data-imp]').forEach(function(d){d.classList.toggle('hidden',d.getAttribute('data-imp')!==l);});m.classList.remove('hidden');m.classList.add('flex');m.firstElementChild.scrollTop=0;}
export function closePrivacy(){var m=document.getElementById('privacy-modal');m.classList.add('hidden');m.classList.remove('flex');}
document.addEventListener('keydown',function(e){if(e.key==='Escape')closePrivacy();});

export function openImpressum(){var m=document.getElementById('impressum-modal');var l=(window.getLang&&getLang())||'de';m.querySelectorAll('[data-imp]').forEach(function(d){d.classList.toggle('hidden',d.getAttribute('data-imp')!==l);});m.classList.remove('hidden');m.classList.add('flex');}
export function closeImpressum(){var m=document.getElementById('impressum-modal');m.classList.add('hidden');m.classList.remove('flex');}
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeImpressum();});

// ---------- Hinweis „Rechtstexte geändert“ (31.12.2026) ----------
// Nutzungsregeln Nr. 12 versprechen: „Wenn wir diese Regeln ändern, weisen wir in der App darauf hin.“ Jedes Konto, das vor
// RECHT_STAND angelegt wurde, sieht das Fenster einmal (gemerkt im Konto: user_metadata.seen.recht); neuere Konten haben schon den
// neuen Text bestätigt. RECHT_STAND = Zeitpunkt der Veröffentlichung, lieber etwas später als früher. Nur bei inhaltlichen
// Änderungen anheben, zusammen mit den Stichpunkten im Fenster (#recht-neu-modal in index.html).
export const RECHT_STAND = '2027-01-01T12:00:00+01:00';
export function rechtHinweisNoetig(nutzer, gesehen) {
  if (!nutzer || !gesehen || gesehen.recht === RECHT_STAND) return false;
  return !(Date.parse(nutzer.created_at) >= Date.parse(RECHT_STAND));
}
// Rückgabe: Fenster ist offen – andere Start-Fenster warten dann, bis es geschlossen ist
export function rechtHinweisZeigen() {
  const m = document.getElementById('recht-neu-modal');
  if (m.classList.contains('flex')) return true;
  if (DEMO_AKTIV || !rechtHinweisNoetig(currentAuthUser, seenAccount)) return false;
  if (document.querySelector('[id$="-modal"].flex, [data-signup-welcome]')) return false;   // z. B. Einladung: dann beim nächsten Öffnen
  openModal('recht-neu-modal');
  return true;
}
export function rechtHinweisOk() {
  closeModal('recht-neu-modal');
  if (!currentAuthUser || !seenAccount) return;
  seenAccount.recht = RECHT_STAND;
  saveSeenToAccount();
  maybeShowWelcome();
  maybeShowNextStepsPrompt();
}
