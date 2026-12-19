/* Boulderlytics – Rechtstexte öffnen (AGB, Partner-AGB, Datenschutz, Impressum) – Sprache DE/EN.
   Quelltext – ausgeliefert wird app.js, das intern/tools/build.ps1 aus js/*.js in fester Reihenfolge
   zusammensetzt. Nach Änderungen bauen. */

function openPartnerTerms(){var m=document.getElementById('partner-terms-modal');var l=(window.getLang&&getLang())||'de';m.querySelectorAll('[data-imp]').forEach(function(d){d.classList.toggle('hidden',d.getAttribute('data-imp')!==l);});m.classList.remove('hidden');m.classList.add('flex');m.firstElementChild.scrollTop=0;}
function closePartnerTerms(){var m=document.getElementById('partner-terms-modal');m.classList.add('hidden');m.classList.remove('flex');}
document.addEventListener('keydown',function(e){if(e.key==='Escape')closePartnerTerms();});

function openTerms(){var m=document.getElementById('terms-modal');var l=(window.getLang&&getLang())||'de';m.querySelectorAll('[data-imp]').forEach(function(d){d.classList.toggle('hidden',d.getAttribute('data-imp')!==l);});m.classList.remove('hidden');m.classList.add('flex');m.firstElementChild.scrollTop=0;}
function closeTerms(){var m=document.getElementById('terms-modal');m.classList.add('hidden');m.classList.remove('flex');}
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeTerms();});

function openPrivacy(){var m=document.getElementById('privacy-modal');var l=(window.getLang&&getLang())||'de';m.querySelectorAll('[data-imp]').forEach(function(d){d.classList.toggle('hidden',d.getAttribute('data-imp')!==l);});m.classList.remove('hidden');m.classList.add('flex');m.firstElementChild.scrollTop=0;}
function closePrivacy(){var m=document.getElementById('privacy-modal');m.classList.add('hidden');m.classList.remove('flex');}
document.addEventListener('keydown',function(e){if(e.key==='Escape')closePrivacy();});

function openImpressum(){var m=document.getElementById('impressum-modal');var l=(window.getLang&&getLang())||'de';m.querySelectorAll('[data-imp]').forEach(function(d){d.classList.toggle('hidden',d.getAttribute('data-imp')!==l);});m.classList.remove('hidden');m.classList.add('flex');}
function closeImpressum(){var m=document.getElementById('impressum-modal');m.classList.add('hidden');m.classList.remove('flex');}
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeImpressum();});
