/* Boulderlytics – Design: Dark Grey / Light, Akzentfarbe, Schwarz-Variante.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './auswahl.js'; // Ladereihenfolge: dieses Modul läuft direkt nach auswahl.js
import { renderAllViews } from './sync.js';
import { refreshStatTheme } from './statistik-basis.js';
// ---------- Ende Importe ----------

/* THEME: Dark Grey (Neon-Akzente) / Light (gebrochenes Weiß, abgedunkelte Pastell-Akzente) */
(function () {
  const KEY = 'boulder_theme';
  const ACCENT_NAMES = { emerald: 'Smaragd', purple: 'Lila', blue: 'Blau', orange: 'Orange' };   // erste = Standard
  const SW = {
    dark:  { purple: '#c77dff', blue: '#4cc9ff', orange: '#ff9a3d', emerald: '#10B981' },
    light: { purple: '#6f52a3', blue: '#3d6a9e', orange: '#ad6226', emerald: '#1f7a5c' }
  };
  const PREVIEW = {
    dark:  { bg: '#1c1c1e', card: '#27272a', text: '#f4f4f5', sub: '#a1a1aa', line: '#3f3f46' },
    light: { bg: '#efede8', card: '#f8f7f3', text: '#232220', sub: '#66625a', line: '#d6d3cb' }
  };
  PREVIEW.black = { bg: '#121214', card: '#1e1e21', text: '#f4f4f5', sub: '#a1a1aa', line: '#343439' };
  const META = { dark: '#1c1c1e', black: '#121214', light: '#efede8' };

  function read() {
    try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); return { mode: s.mode || 'dark', accent: s.accent || 'emerald', dark: s.dark === 'black' ? 'black' : 'grey' }; }
    catch (e) { return { mode: 'dark', accent: 'emerald', dark: 'grey' }; }
  }
  function resolve(mode) { return mode === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : mode; }

  function apply(rerender) {
    const s = read(), eff = resolve(s.mode) === 'light' ? 'light' : 'dark';
    const d = document.documentElement;
    d.setAttribute('data-theme', eff);
    d.setAttribute('data-accent', ACCENT_NAMES[s.accent] ? s.accent : 'emerald');
    d.setAttribute('data-dark', s.dark);
    const meta = document.getElementById('meta-theme-color');
    if (meta) meta.setAttribute('content', META[eff === 'dark' && s.dark === 'black' ? 'black' : eff]);
    try { refreshStatTheme(); } catch (e) {}
    renderThemeSettings();
    if (rerender) { try { renderAllViews(); } catch (e) { console.warn(e); } }
  }
  function save(patch) {
    const s = Object.assign(read(), patch);
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    apply(true);
  }
  window.setThemeMode = m => save({ mode: m });
  window.setThemeAccent = a => save({ accent: a });
  window.setThemeDark = v => save({ dark: v === 'black' ? 'black' : 'grey' });

  function modeCard(id, title, desc, p) {
    const s = read();
    return `<button type="button" class="th-opt" aria-pressed="${s.mode === id}" data-on-click="setThemeMode('${id}')">
      <span class="block rounded-lg overflow-hidden border" style="background:${p.bg};border-color:${p.line}">
        <span class="block p-2 space-y-1.5">
          <span class="block h-2 w-1/2 rounded" style="background:${p.text}"></span>
          <span class="block rounded p-1.5 space-y-1" style="background:${p.card};border:1px solid ${p.line}">
            <span class="block h-1.5 w-3/4 rounded" style="background:${p.sub}"></span>
            <span class="flex gap-1"><i class="block h-3 w-6 rounded" style="background:${SW[id === 'light' ? 'light' : 'dark'].purple}"></i><i class="block h-3 w-6 rounded" style="background:${SW[id === 'light' ? 'light' : 'dark'].blue}"></i><i class="block h-3 w-6 rounded" style="background:${SW[id === 'light' ? 'light' : 'dark'].orange}"></i></span>
          </span>
        </span>
      </span>
      <span class="block mt-2 text-xs font-bold text-slate-100">${title}</span>
      <span class="block text-[11px] text-slate-400">${desc}</span>
    </button>`;
  }

  window.renderThemeSettings = function () {
    const host = document.getElementById('theme-settings');
    if (!host) return;
    const s = read(), eff = resolve(s.mode) === 'light' ? 'light' : 'dark';
    const darkP = s.dark === 'black' ? PREVIEW.black : PREVIEW.dark;
    const sysP = resolve('system') === 'light' ? PREVIEW.light : darkP;
    const shadeBtn = (id, label, bg) => `<button type="button" class="th-opt flex items-center gap-2.5" aria-pressed="${s.dark === id}" data-on-click="setThemeDark('${id}')">
            <span class="th-swatch flex-shrink-0" style="background:${bg};box-shadow:inset 0 0 0 1px #52525b"></span>
            <span class="text-xs font-bold text-slate-100">${label}</span>
          </button>`;
    host.innerHTML = `
      <section class="bg-slate-800 p-5 rounded-xl border border-slate-700 space-y-3">
        <div>
          <h3 class="text-sm font-bold text-slate-100">Farbkonzept</h3>
          <p class="text-[11px] text-slate-400">Dunkelgrau oder Schwarz als dunkler Modus, gebrochenes Weiß als heller Modus.</p>
        </div>
        <div class="grid grid-cols-3 gap-2">
          ${modeCard('dark', s.dark === 'black' ? 'Dunkel' : 'Dunkelgrau', 'Neon-Akzente', darkP)}
          ${modeCard('light', 'Hell', 'Pastell-Akzente', PREVIEW.light)}
          ${modeCard('system', 'System', 'Folgt dem Gerät', sysP)}
        </div>
        ${s.mode !== 'light' ? `<div>
          <p class="text-[11px] text-slate-400 mb-1.5">Hintergrund im dunklen Modus</p>
          <div class="grid grid-cols-2 gap-2">
            ${shadeBtn('grey', 'Dunkelgrau', PREVIEW.dark.bg)}
            ${shadeBtn('black', 'Schwarz', PREVIEW.black.bg)}
          </div>
        </div>` : ''}
      </section>
      <section class="bg-slate-800 p-5 rounded-xl border border-slate-700 space-y-3">
        <div>
          <h3 class="text-sm font-bold text-slate-100">Akzentfarbe</h3>
          <p class="text-[11px] text-slate-400">${eff === 'dark' ? 'Neon-Varianten im dunklen Modus.' : 'Abgedunkelte Pastell-Varianten im hellen Modus.'} Blau und Orange erscheinen zusätzlich als Zweitfarben (Bauen, Flash-Begehungen, Warnungen).</p>
        </div>
        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
          ${['emerald', 'purple', 'blue', 'orange'].map(a => `<button type="button" class="th-opt flex items-center gap-2.5" aria-pressed="${s.accent === a}" data-on-click="setThemeAccent('${a}')">
            <span class="th-swatch flex-shrink-0" style="background:${SW[eff][a]}"></span>
            <span class="text-xs font-bold text-slate-100">${ACCENT_NAMES[a]}</span>
          </button>`).join('')}
        </div>
      </section>`;
  };

  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => { if (read().mode === 'system') apply(true); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => apply(false)); else apply(false);
})();
