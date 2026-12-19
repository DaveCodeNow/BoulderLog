/* Boulderlytics – Rechtstexte öffnen (AGB, Partner-AGB, Datenschutz, Impressum) – Sprache DE/EN.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './theme.js'; // Ladereihenfolge: dieses Modul läuft direkt nach theme.js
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
