/* Boulderlytics – App installieren + Service Worker.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './melden.js'; // Ladereihenfolge: dieses Modul läuft direkt nach melden.js
// ---------- Ende Importe ----------

/* ===== App installieren + Service Worker =====
   installApp(): Bietet der Browser den Installationsdialog an (Android/Chrome/Edge: Ereignis beforeinstallprompt), öffnet ihn direkt;
   sonst (iPhone/iPad, Firefox, Samsung Internet …) die Anleitung. In der installierten App (display-mode: standalone)
   sind alle .install-entry ausgeblendet. Der Service Worker (sw.js) zeigt die Offline-Seite und hält unveränderte App-Dateien bereit. */
(function(){
  var mq = window.matchMedia ? matchMedia('(display-mode: standalone)') : null;
  function isStandalone(){ return (mq && mq.matches) || navigator.standalone === true; }
  function syncStandalone(){ document.body.classList.toggle('app-standalone', !!isStandalone()); }
  function platform(){
    var ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
    if (/Android/.test(ua)) return 'android';
    if (/Firefox\//.test(ua)) return 'firefox';
    return 'desktop';
  }
  window.addEventListener('appinstalled', function(){ window.__installPrompt = null; closeInstallHelp(); });
  window.installApp = function(){
    if (window.__installPrompt) {
      var p = window.__installPrompt; window.__installPrompt = null;
      try { p.prompt(); if (p.userChoice) p.userChoice.catch(function(){}); return; } catch (e) {}
    }
    openInstallHelp();
  };
  window.openInstallHelp = function(){
    var m = document.getElementById('install-modal'), pf = platform();
    m.querySelectorAll('[data-inst]').forEach(function(d){ d.classList.toggle('hidden', d.getAttribute('data-inst') !== pf); });
    m.classList.remove('hidden'); m.classList.add('flex');
  };
  window.closeInstallHelp = function(){
    var m = document.getElementById('install-modal');
    if (m) { m.classList.add('hidden'); m.classList.remove('flex'); }
  };
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape') closeInstallHelp(); });
  syncStandalone();
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', syncStandalone); else if (mq.addListener) mq.addListener(syncStandalone); }
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function(){ navigator.serviceWorker.register('sw.js').catch(function(){}); });
  }
})();
