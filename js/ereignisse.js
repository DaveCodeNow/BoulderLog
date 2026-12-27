/* Boulderlytics – Ereignis-Verteiler: ersetzt Inline-Handler (onclick & Co.) durch data-on-click="…".
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './symbole.js'; // Ladereihenfolge: dieses Modul läuft direkt nach symbole.js
import { closeModal } from './anmeldung.js';
// ---------- Ende Importe ----------

// ---------- Schreibweise ----------
//   data-on-click="fn('text', 12, this.value)"          Aufruf einer exportierten Funktion eines App-Moduls
//   data-on-click="closeTerms(); openPrivacy()"           mehrere Aufrufe nacheinander
//   data-on-click="event.stopPropagation(); fn(this)"     stopPropagation / preventDefault als eigene Schritte
//   data-on-click="selectGym(gymKeyById('17'))"           Aufrufe als Argument (z. B. Number(this.dataset.avg))
//   data-on-click.self="closeModal('x')"                  nur, wenn das Element selbst getroffen wurde (Hintergrund)
//   data-on-keydown.enter.prevent="save()"                nur bei Enter (auch .space, .escape); .prevent/.stop vorab
// Erlaubte Argumente: Text in '…' oder "…", Zahlen, true/false/null/undefined, this, event und deren
// Eigenschaften (this.value, this.checked, this.open, this.dataset.key, event.key …). Beliebiger Code geht NICHT –
// deshalb braucht die App kein 'unsafe-inline' in der Content-Security-Policy, und ein versehentlich nicht
// escapter Wert kann höchstens den Aufruf ungültig machen, aber keinen Code ausführen.
// Text-Argumente aus Variablen weiterhin mit jsAttrArg(x) einsetzen: data-on-click="fn(${jsAttrArg(name)})".
//
// Technik: Ein Capture-Listener am document sieht jedes Ereignis zuerst und hängt an jedes Element auf dem Weg,
// das ein passendes data-on-…-Attribut hat, einmalig einen normalen Listener. Der läuft dann genau dort, wo
// früher der on…-Handler lief (gleiche Reihenfolge beim Aufsteigen, stopPropagation wirkt wie gewohnt).
// Das Attribut wird bei jedem Ereignis neu gelesen – Änderungen per setAttribute wirken sofort.
// Welche Funktionen aufrufbar sind: alle exportierten Funktionen der App-Module (main.js meldet sie mit
// uiRegisterActions an) plus die wenigen unten in UI_GLOBAL_ACTIONS genannten – nicht beliebige window-Funktionen.

export const UI_EVENTS = ['click', 'change', 'input', 'submit', 'toggle', 'keydown', 'contextmenu', 'mousedown',
  'pointerdown', 'pointerup', 'pointercancel', 'pointermove', 'pointerleave'];
export const UI_KEY_MODS = { enter: 'Enter', space: ' ', escape: 'Escape' };
export const uiHandlerCache = new Map();
export const uiBound = new WeakMap();
export const uiActions = Object.create(null);
// Außerhalb der Module: Zahl/Text-Umwandlung und Funktionen, die IIFE-Dateien an window hängen (installieren, i18n, theme)
export const UI_GLOBAL_ACTIONS = new Set(['Number', 'String', 'installApp', 'openInstallHelp', 'closeInstallHelp', 'setLang',
  'setThemeMode', 'setThemeAccent', 'setThemeDark']);

export function uiRegisterActions(...modules) {
  for (const m of modules) for (const [name, v] of Object.entries(m)) if (typeof v === 'function') uiActions[name] = v;
}
export function uiAction(name) {
  if (uiActions[name]) return uiActions[name];
  return UI_GLOBAL_ACTIONS.has(name) && typeof window[name] === 'function' ? window[name] : undefined;
}

export function uiParseHandler(src) {
  if (uiHandlerCache.has(src)) return uiHandlerCache.get(src);
  let i = 0;
  const n = src.length;
  const fail = (msg) => { throw new SyntaxError(`data-on: ${msg} in „${src}“ (Zeichen ${i})`); };
  const ws = () => { while (i < n && /\s/.test(src[i])) i++; };
  const ident = () => {
    ws();
    const m = /^[A-Za-z_$][\w$]*/.exec(src.slice(i));
    if (!m) fail('Name erwartet');
    i += m[0].length;
    return m[0];
  };
  const peek = (c) => { ws(); return src[i] === c; };
  const eat = (c) => { if (!peek(c)) fail(`„${c}“ erwartet`); i++; };
  const str = () => {
    const q = src[i++];
    let out = '';
    while (i < n && src[i] !== q) {
      let c = src[i++];
      if (c === '\\') {
        c = src[i++];
        if (c === 'n') c = '\n';
        else if (c === 't') c = '\t';
        else if (c === 'r') c = '\r';
        else if (c === 'u') {
          const hex = src[i] === '{' ? src.slice(i + 1, src.indexOf('}', i)) : src.slice(i, i + 4);
          i += src[i] === '{' ? hex.length + 2 : 4;
          c = String.fromCodePoint(parseInt(hex, 16));
        }
      }
      out += c;
    }
    if (src[i] !== q) fail('Text nicht abgeschlossen');
    i++;
    return out;
  };
  const arg = () => {
    ws();
    const c = src[i];
    if (c === "'" || c === '"') return { k: 'lit', v: str() };
    const num = /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i));
    if (num) { i += num[0].length; return { k: 'lit', v: Number(num[0]) }; }
    const name = ident();
    if (name === 'true') return { k: 'lit', v: true };
    if (name === 'false') return { k: 'lit', v: false };
    if (name === 'null') return { k: 'lit', v: null };
    if (name === 'undefined') return { k: 'lit', v: undefined };
    if (name === 'this' || name === 'event') {
      const path = [];
      while (peek('.')) { i++; path.push(ident()); }
      return { k: name, path };
    }
    if (peek('(')) return { k: 'call', call: callRest(name) };
    fail(`„${name}“ ist hier nicht erlaubt`);
  };
  const callRest = (name) => {
    eat('(');
    const args = [];
    if (!peek(')')) {
      args.push(arg());
      while (peek(',')) { i++; args.push(arg()); }
    }
    eat(')');
    return { fn: name, args };
  };
  const steps = [];
  ws();
  while (i < n) {
    const name = ident();
    if (name === 'event' && peek('.')) {
      i++;
      const m = ident();
      if (m !== 'stopPropagation' && m !== 'preventDefault') fail(`event.${m}() ist nicht erlaubt`);
      eat('('); eat(')');
      steps.push({ k: m === 'stopPropagation' ? 'stop' : 'prevent' });
    } else {
      steps.push({ k: 'call', call: callRest(name) });
    }
    ws();
    if (i < n) { eat(';'); ws(); }
  }
  uiHandlerCache.set(src, steps);
  return steps;
}

export function uiEvalArg(a, el, e) {
  if (a.k === 'lit') return a.v;
  if (a.k === 'call') return uiCall(a.call, el, e);
  let v = a.k === 'this' ? el : e;
  for (const p of a.path) v = v == null ? undefined : v[p];
  return v;
}
export function uiCall(c, el, e) {
  const fn = uiAction(c.fn);
  if (typeof fn !== 'function') throw new ReferenceError(`data-on: Funktion „${c.fn}“ gibt es nicht`);
  return fn(...c.args.map(a => uiEvalArg(a, el, e)));
}

// Attribut data-on-<type> (ggf. mit .modifiern) am Element finden
export function uiHandlerAttr(el, type) {
  if (!el.attributes) return null;
  const base = 'data-on-' + type;
  for (const at of el.attributes) {
    if (at.name === base || at.name.startsWith(base + '.')) return at;
  }
  return null;
}

export function uiDispatch(e) {
  const el = e.currentTarget;
  const at = uiHandlerAttr(el, e.type);
  if (!at) return;
  const mods = at.name.split('.').slice(1);
  if (mods.includes('self') && e.target !== el) return;
  const keys = mods.filter(m => UI_KEY_MODS[m]).map(m => UI_KEY_MODS[m]);
  if (keys.length && !keys.includes(e.key)) return;
  if (mods.includes('prevent')) e.preventDefault();
  if (mods.includes('stop')) e.stopPropagation();
  for (const s of uiParseHandler(at.value)) {
    if (s.k === 'stop') e.stopPropagation();
    else if (s.k === 'prevent') e.preventDefault();
    else uiCall(s.call, el, e);
  }
}

export function uiBindPath(e) {
  const type = e.type;
  for (const node of e.composedPath()) {
    if (!(node instanceof Element)) continue;
    if (!uiHandlerAttr(node, type)) continue;
    let set = uiBound.get(node);
    if (!set) { set = new Set(); uiBound.set(node, set); }
    if (set.has(type)) continue;
    set.add(type);
    node.addEventListener(type, uiDispatch);
  }
}
UI_EVENTS.forEach(t => document.addEventListener(t, uiBindPath, true));

// Prüfhilfe (Konsole / Tests): alle data-on-…-Attribute unter root parsen und Funktionsnamen prüfen
export function uiCheckHandlers(root = document) {
  const problems = [];
  const names = (steps, out) => steps.forEach(s => {
    if (s.call) { out.push(s.call.fn); names(s.call.args.filter(a => a.k === 'call').map(a => ({ call: a.call })), out); }
  });
  root.querySelectorAll('*').forEach(el => {
    for (const at of el.attributes) {
      if (!at.name.startsWith('data-on-')) continue;
      try {
        const fns = [];
        names(uiParseHandler(at.value), fns);
        fns.filter(f => !uiAction(f)).forEach(f => problems.push(`${at.name}="${at.value}": ${f} fehlt`));
      } catch (err) { problems.push(err.message); }
    }
    for (const at of el.attributes) if (/^on[a-z]+$/.test(at.name)) problems.push(`altes ${at.name}="${at.value}"`);
  });
  return problems;
}

// ---------- Kleine Helfer für frühere Einzeiler in on…-Attributen ----------
export function uiSelectText(el) { el.select(); }
export function uiClickById(id) { document.getElementById(id)?.click(); }
export function uiRemoveParent(el) { el.parentElement?.remove(); }
export function uiMarkTouched(el) { el.dataset.touched = '1'; }
// Dialog-Hintergrund: nur schließen, wenn Drücken UND Loslassen auf dem Hintergrund waren (nicht beim
// Markieren von Text im Dialog, das außerhalb endet). Paar: data-on-mousedown + data-on-click.self
export function uiNotePress(e, el) { el.dataset.downOutside = e.target === el; }
export function closeModalIfPressedOnBackdrop(el, id) { if (el.dataset.downOutside === 'true') closeModal(id); }
