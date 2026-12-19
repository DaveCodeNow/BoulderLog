/* Boulderlytics – Auswahl-Komponenten: Neigungs-Bilder und Grifffarben.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './icons.js'; // Ladereihenfolge: dieses Modul läuft direkt nach icons.js
import { HOLD_COLOR_MAP, gymHoldColors, holdColorBg, holdColorGymFor, holdColorLabel,
  openHoldColorDialog } from './kern.js';
// ---------- Ende Importe ----------

/* Auswahl-Komponenten: Neigungs-Bilder (Mehrfachauswahl) und Grifffarben (Farbfelder).
   Die versteckten <input>-Felder behalten ihre IDs und .value – bestehender Code liest/setzt sie wie zuvor. */
(function () {
  const INCLINES = [{"v": "Slab", "l": "Platte", "d": "M181.29,225.73H129.47a3,3,0,0,1-3-2.6L102.18,58.62l6-.89,23.9,161.92h49.19Z"}, {"v": "Senkrecht", "l": "Senkrecht", "d": "M169.16,225.51H117.35a3,3,0,0,1-3-3V58h6.09V219.42h48.77Z"}, {"v": "Slight Overhang", "l": "Leichter Überhang", "d": "M169.16,225.75H117.35a3,3,0,0,1-3-3.52L140.25,57.72l6,1-25.35,161h48.25Z"}, {"v": "Overhang (~45°)", "l": "Überhang 45°", "d": "M128.22,225.73H76.4a3,3,0,0,1-2.12-5.22L205.86,92.33l4.25,4.35-126.22,123h44.33Z"}, {"v": "Roof", "l": "Dach", "d": "M56.54,179.43,233,120l-1.95-5.77L52.53,174.36a3,3,0,0,0-2.07,2.88v48.49H132.1v-6.08H56.54Z"}];
  const COLORS = ['Gelb','Blau','Rot','Grün','Schwarz','Weiß','Violett','Orange','Rosa','Holz'];
  const COLOR_FALLBACK = { Gelb:'#ffe600', Blau:'#3b82f6', Rot:'#ef4444', Grün:'#22c55e', Schwarz:'#090d16', Weiß:'#f8fafc', Violett:'#a855f7', Orange:'#f97316', Rosa:'#ec4899', Holz:'#b45309' };
  const hex = n => (typeof HOLD_COLOR_MAP !== 'undefined' && HOLD_COLOR_MAP[n]) || COLOR_FALLBACK[n];
  const nativeValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  const syncers = [], renderers = [];

  window.inclineList = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
  window.INCLINE_SHAPES = INCLINES;   // auch für die Sektor-Neigung im Baumodus

  function bind(input, sync) {
    Object.defineProperty(input, 'value', {
      configurable: true,
      get() { return nativeValue.get.call(this); },
      set(v) { nativeValue.set.call(this, v == null ? '' : v); sync(); }
    });
    syncers.push(sync);
  }
  const fire = input => input.dispatchEvent(new Event('change', { bubbles: true }));

  function mountIncline(host) {
    const input = document.getElementById(host.dataset.inclinePicker);
    if (!input) return;
    host.className = 'inc-grid';
    host.innerHTML = INCLINES.map(i =>
      `<button type="button" class="inc-btn" data-v="${i.v}" aria-pressed="false" title="${i.l}">` +
      `<svg viewBox="40 45 200 190" fill="currentColor" aria-hidden="true"><path d="${i.d}"/></svg><span>${i.l}</span></button>`).join('');
    const sync = () => {
      const sel = inclineList(nativeValue.get.call(input));
      host.querySelectorAll('.inc-btn').forEach(b => b.setAttribute('aria-pressed', sel.includes(b.dataset.v) ? 'true' : 'false'));
    };
    host.addEventListener('click', e => {
      const b = e.target.closest('.inc-btn'); if (!b) return;
      const sel = new Set(inclineList(nativeValue.get.call(input)));
      sel.has(b.dataset.v) ? sel.delete(b.dataset.v) : sel.add(b.dataset.v);
      input.value = INCLINES.map(i => i.v).filter(v => sel.has(v)).join(', ');   // feste Reihenfolge Slab → Roof
      fire(input);
    });
    bind(input, sync); sync();
  }

  function mountColor(host) {
    const input = document.getElementById(host.dataset.colorPicker);
    if (!input) return;
    const required = host.dataset.required === '1';
    const allowAdd = host.dataset.allowAdd === '1';
    const emptyLabel = host.dataset.emptyLabel || '';
    const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const label = n => n === 'Holz' ? 'Holz / Natur' : (typeof holdColorLabel === 'function' ? holdColorLabel(n) : n);
    const bg = n => (typeof holdColorBg === 'function' ? holdColorBg(n, hex(n)) : hex(n));
    // Standardfarben + eigene Farben der zugehörigen Halle; wird bei Hallenwechsel neu aufgebaut
    const render = () => {
      const custom = typeof gymHoldColors === 'function' ? gymHoldColors(holdColorGymFor(input.id)).map(c => c.v) : [];
      host.innerHTML = '<div class="col-grid">' + COLORS.concat(custom).map(n =>
        `<button type="button" class="col-btn" data-v="${esc(n)}" aria-pressed="false" aria-label="${esc(label(n))}" title="${esc(label(n))}" style="--c:${bg(n)}"></button>`).join('') +
        (allowAdd ? '<button type="button" class="col-btn col-add" data-add="1" aria-label="Eigene Farbe hinzufügen" title="Eigene Farbe hinzufügen">+</button>' : '') +
        '</div><div class="col-caption"></div>';
      sync();
    };
    const sync = () => {
      const v = nativeValue.get.call(input);
      host.querySelectorAll('.col-btn[data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v ? 'true' : 'false'));
      const cap = host.querySelector('.col-caption');
      if (cap) cap.innerHTML = v ? `<b>${esc(label(v))}</b>` : emptyLabel;
    };
    renderers.push(render);
    host.addEventListener('click', e => {
      const b = e.target.closest('.col-btn'); if (!b) return;
      if (b.dataset.add) { openHoldColorDialog(input.id); return; }
      const cur = nativeValue.get.call(input);
      if (cur === b.dataset.v && required) return;
      input.value = cur === b.dataset.v ? '' : b.dataset.v;   // erneuter Klick hebt die Auswahl auf
      fire(input);
    });
    bind(input, sync); render();
  }

  document.querySelectorAll('[data-incline-picker]').forEach(mountIncline);
  document.querySelectorAll('[data-color-picker]').forEach(mountColor);
  window.__colorPickerRefresh = () => renderers.forEach(r => r());
  document.addEventListener('reset', () => setTimeout(() => syncers.forEach(s => s()), 0));
})();
