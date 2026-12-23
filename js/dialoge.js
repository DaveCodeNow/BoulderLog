/* Boulderlytics – App-Dialoge (uiAlert/uiConfirm statt alert/confirm).
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './rechtstexte.js'; // Ladereihenfolge: dieses Modul läuft direkt nach rechtstexte.js
// ---------- Ende Importe ----------

/* ===== App-Dialoge =====
   uiAlert(text) · uiConfirm(text) → true/false · uiPrompt(text, vorgabe) → Text oder null – jeweils als Promise (mit await nutzen).
   window.alert ist auf uiAlert umgestellt (der i18n-Block übersetzt den Text vorher). Erster Absatz (bis zur Leerzeile) = Überschrift,
   der Rest = Erklärung. Bestätigen-Knopf je nach Text („Löschen“, „Auflösen“ … sonst „OK“); rot nur bei Löschen/Auflösen.
   Mehrere Aufrufe kommen nacheinander. Enter = bestätigen, Esc oder Klick daneben = abbrechen. */
(function(){
  var nativeAlert = window.alert.bind(window), nativeConfirm = window.confirm.bind(window), nativePrompt = window.prompt.bind(window);
  var queue = Promise.resolve(), current = null;
  function $(id){ return document.getElementById(id); }
  function tx(str){ return window.t ? window.t(str) : str; }
  var OK_BASE = 'flex-1 rounded-xl py-2.5 text-sm font-bold text-white transition focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 ';
  function okLabel(raw){
    var head = raw.split(/\n\s*\n/)[0];
    if (/zusammenführen/i.test(head)) return 'Zusammenführen';
    if (/löschen/i.test(head)) return 'Löschen';
    if (/auflösen/i.test(head)) return 'Auflösen';
    if (/verwerfen/i.test(head)) return 'Verwerfen';
    if (/abmelden/i.test(head)) return 'Abmelden';
    return 'OK';
  }
  function finish(value){
    if (!current) return;
    var c = current; current = null;
    var root = $('app-dialog');
    root.classList.add('hidden'); root.classList.remove('flex');
    if (c.focus && c.focus.focus) { try { c.focus.focus({ preventScroll: true }); } catch (e) { /* egal */ } }
    c.resolve(value);
  }
  function open(kind, message, opts){
    return new Promise(function(resolve){
      var root = $('app-dialog');
      var raw = String(message == null ? '' : message);
      if (!root) {   // Seite noch nicht fertig geladen: Browser-Dialog als Rückfall
        resolve(kind === 'confirm' ? nativeConfirm(raw) : kind === 'prompt' ? nativePrompt(raw, opts.value) : (nativeAlert(raw), undefined));
        return;
      }
      var msg = opts.translated ? raw : tx(raw);
      var parts = msg.split(/\n\s*\n/), title = '', body = '';
      if (parts.length > 1) { title = parts.shift(); body = parts.join('\n\n'); }
      else if (msg.length <= 90) title = msg;
      else body = msg;
      $('app-dialog-title').textContent = title;
      $('app-dialog-title').classList.toggle('hidden', !title);
      var b = $('app-dialog-body');
      b.textContent = body;
      b.classList.toggle('hidden', !body);
      b.className = (body ? '' : 'hidden ') + 'whitespace-pre-line ' + (title ? 'mt-2 text-xs text-slate-400 leading-relaxed' : 'text-sm text-slate-200 leading-relaxed');   // Absätze (\n\n) im Text bleiben sichtbar
      var input = $('app-dialog-input');
      input.classList.toggle('hidden', kind !== 'prompt');
      input.value = kind === 'prompt' ? (opts.value == null ? '' : String(opts.value)) : '';
      var danger = kind === 'confirm' && /löschen|auflösen/i.test(raw.split(/\n\s*\n/)[0]);
      var ok = $('app-dialog-ok'), cancel = $('app-dialog-cancel');
      ok.textContent = tx(opts.ok || (kind === 'confirm' ? okLabel(raw) : 'OK'));
      ok.className = OK_BASE + (danger ? 'bg-red-600 hover:bg-red-500' : 'bg-emerald-600 hover:bg-emerald-500');
      cancel.textContent = tx(opts.cancel || 'Abbrechen');
      cancel.classList.toggle('hidden', kind === 'alert');
      current = { kind: kind, resolve: resolve, focus: document.activeElement, sticky: !!opts.sticky };
      root.dataset.sticky = opts.sticky ? 'true' : '';   // für die Zurück-Taste (js/zurueck.js)
      root.classList.remove('hidden'); root.classList.add('flex');
      setTimeout(function(){ if (kind === 'prompt') { input.focus(); input.select(); } else ok.focus(); }, 0);
    });
  }
  function result(ok){
    if (!current) return;
    var k = current.kind;
    finish(k === 'confirm' ? ok : k === 'prompt' ? (ok ? $('app-dialog-input').value : null) : undefined);
  }
  function enqueue(kind, message, opts){
    var p = queue.then(function(){ return open(kind, message, opts || {}); });
    queue = p.catch(function(){});
    return p;
  }
  window.uiAlert = function(message, o){ return enqueue('alert', message, o); };   // o: { ok }
  window.uiConfirm = function(message, o){ return enqueue('confirm', message, o); };   // o: { ok, cancel, sticky }
  window.uiPrompt = function(message, value){ return enqueue('prompt', message, { value: value }); };
  window.alert = function(message){ return enqueue('alert', message, { translated: true }); };
  document.addEventListener('click', function(e){
    if (!current) return;
    if (e.target && e.target.id === 'app-dialog-ok') result(true);
    else if (e.target && (e.target.id === 'app-dialog-cancel' || (e.target.id === 'app-dialog' && !current.sticky))) result(false);
  });
  // Erfasst Tasten vor allen anderen Kürzeln der App (z. B. Esc im Baumodus), solange ein Dialog offen ist
  document.addEventListener('keydown', function(e){
    if (!current) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (!current.sticky) result(false); }
    else if (e.key === 'Enter' && document.activeElement !== $('app-dialog-cancel')) { e.preventDefault(); e.stopImmediatePropagation(); result(true); }
    else if (e.key === 'Tab') {   // Fokus im Dialog halten
      var items = [$('app-dialog-input'), $('app-dialog-cancel'), $('app-dialog-ok')].filter(function(x){ return !x.classList.contains('hidden'); });
      var i = items.indexOf(document.activeElement);
      e.preventDefault();
      items[(i + (e.shiftKey ? items.length - 1 : 1)) % items.length].focus();
    }
    else e.stopImmediatePropagation();
  }, true);
})();
