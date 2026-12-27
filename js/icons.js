/* Boulderlytics – Symbole (inline SVG) statt Emojis: gefüllt aus js/symbole.js, Bedienzeichen als Linie (Lucide).
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './halten.js'; // Ladereihenfolge: dieses Modul läuft direkt nach halten.js
import { SYM, symPfad } from './symbole.js';
// ---------- Ende Importe ----------

/* Lucide-Icons (inline SVG, Akzentfarbe) ersetzen Emojis/Symbole – auch in dynamisch erzeugten Inhalten */
(function () {
  // Bedienzeichen als Linie. Alle übrigen, auch die Statuszeichen, sind gefüllt: js/symbole.js
  const P = {
    star:'<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    x:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    right:'<path d="m9 18 6-6-6-6"/>', down:'<path d="m6 9 6 6 6-6"/>',
    /* Session-Timer (21.12.2026): Wiedergabe-Symbole nach Lucide (play, pause, square), gefüllt. ⏵ = Start/Fortsetzen –
       ▶ bleibt der Aufklapp-Pfeil (right). */
    play:'<polygon points="7 4 19 12 7 20 7 4"/>',
    pause:'<rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/>',
    stop:'<rect x="5.5" y="5.5" width="13" height="13" rx="2"/>',
    /* Fels aus dem Boulderlytics-Logo (ohne Pfeil, vereinfacht), Quelle: intern/assets/favicon.svg – steht für Bouldern */
    rock:'<path d="M2.3 14.7 5.7 7.25 12.7 3.9 17.3 6.25 20.3 10.05 21.7 15.2 16.35 20.2H6.4Z"/><path d="M2.3 14.7 9.1 9.2 12.7 3.9"/><path d="M5.7 7.25 9.1 9.2 17.3 6.25"/><path d="M6.4 20.2 12.7 17.65 18 14.25 20.3 10.05"/><path d="M16.35 20.2 12.7 17.65"/><path d="M16.35 20.2 18 14.25 21.7 15.2"/>',
    reset:'<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    flower:'<circle cx="12" cy="12" r="3"/><path d="M12 16.5A4.5 4.5 0 1 1 7.5 12 4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 1 1 4.5 4.5 4.5 4.5 0 1 1-4.5 4.5"/><path d="M12 7.5V9"/><path d="M7.5 12H9"/><path d="M16.5 12H15"/><path d="M12 16.5V15"/>',
    eraser:'<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
    chart:'<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    hand:'<path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
    scissors:'<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
    undo:'<path d="M9 14 4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
    check:'<path d="M20 6 9 17l-5-5"/>',
    arrowr:'<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    arrowu:'<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
    arrowd:'<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
    arrowlr:'<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
    arrowud:'<path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/>',
    search:'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    ban:'<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
    circle:'<circle cx="12" cy="12" r="10"/>',
    orbit:'<circle cx="12" cy="12" r="3"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><path d="M10.4 21.9a10 10 0 0 0 9.941-15.416"/><path d="M13.5 2.1a10 10 0 0 0-9.841 15.416"/>',
    history:'<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    link:'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    repeat:'<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
    ladder:'<path d="M7 2v20"/><path d="M17 2v20"/><path d="M7 6h10"/><path d="M7 12h10"/><path d="M7 18h10"/>',
    arrowur:'<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
    listchecks:'<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>'
  };
  const FILLED = { star:1, circle:1, play:1, pause:1, stop:1 };
  const DOT = { '🟢':'#22c55e','🔵':'#3b82f6','🟠':'#f97316','🟡':'#ffe600','🔴':'#ef4444','⚫':'#090d16','⚪':'#f8fafc','🟣':'#a855f7' };
  const M = {
    '⭐':'star','★':'star','☆':'star0','🌟':'sparkles','🎯':'target','✕':'x','🏆':'chevronsup','🔼':'chevronup','🏆\uFE0E':'trophy','⚡':'zap','⏱':'timer','📍':'pin','❌':'circlex',
    '👥':'users','🤝':'handshake','🫂':'link','🔗':'link','📖':'book',   /* 🤝 = Partnerhallen, 🫂 = Kontakte vernetzt */'🏅':'medal','🥇':'medal','🥈':'medal','🥉':'medal','🏢':'building','✏️':'pencil','✎':'pencil','⏳':'hourglass','⌛':'hourglass',
    '🗑️':'trash','🗑':'trash','🏗️':'hardhat','▶':'right','⏵':'play','⏸':'pause','⏹':'stop','▼':'down','🧗':'mountain','🪨':'rock','↺':'reset','🌸':'flower','🎉':'sparkles','📅':'calendar','🔧':'wrench','🗓':'calendar',
    '✉️':'mail','📧':'mail','🔥':'flame','🧭':'compass','🔒':'lock','🚩':'flag','🛑':'octagon','🙈':'eyeoff','🔓':'lockopen','🎨':'palette','📷':'camera','🚀':'rocket','📋':'clip','🗺️':'map','🧹':'eraser',
    '🎛️':'sliders','📊':'trend','📈':'trend','⚠️':'alert','⏰':'alarm','🕒':'clock','📝':'notepen','🎬':'video','👀':'eye','🐾':'paw','✋':'hand','▭':'rect','◩':'panel',
    '✂':'scissors','🪄':'wand','↶':'undo','✓':'check','✅':'circlecheck','→':'arrowr','↑':'arrowu','↓':'arrowd','↔':'arrowlr','⇅':'arrowud','🏠':'home','⚙️':'settings','👍':'thumb',
    '😐':'meh','🔍':'search','🚫':'ban','👤':'user','👋':'userplus','🌱':'sprout','💪':'dumbbell','📌':'pin','👑':'crown','🏁':'flag','🎲':'dice','🔁':'repeat','○':'circle0','🪵':'circle0','🗂':'history','😴':'bed','🌍':'orbit','☑':'listchecks',
    '📱':'phone','🏛':'landmark','📣':'megaphone','✨':'sparkles','📦':'box','🔑':'key','📩':'mail','🕘':'history','🎭':'mask','♻':'reset','ℹ':'info','👁':'eye','🖼':'image',
    '🛟':'lifebuoy','⛰':'mountain','🏔':'mountain','📏':'ruler','🪜':'ladder','↗':'arrowur'
  };
  for (const k in DOT) M[k] = 'dot';
  const keys = Object.keys(M).sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const RE = new RegExp('(' + keys.join('|') + ')\\uFE0F*', 'g');
  const REopt = new RegExp('(' + keys.join('|') + ')\\uFE0F*\\s?', 'g');
  const SKIP = /^(SCRIPT|STYLE|TEXTAREA|TITLE|INPUT|SVG)$/i;
  // Challenge-Symbole in der Challenge-Farbe: Medaille immer (außer in der Anleitung, dort alle Symbole gleich), Fahne/Pokal/Flamme nur im Challenge-Zusammenhang
  // Der Knopf in der Hallenkarte gehört zu den übrigen Knöpfen und bleibt in der Akzentfarbe (Nutzer*in 26.12.2026)
  const istChal = (ch, host) => (ch === '🏅' && !host?.closest('.guide-list,#map-fab-challenges-btn')) || (/^(🏁|🏆\uFE0E|🔥)$/u.test(ch) && !!host?.closest('#challenges-modal,#challenge-leaderboard-modal,.chal-sym'));
  // Projekt-Aussagen immer in der Projektfarbe: 🎯 direkt vor „Projekt“ (🎯 steht sonst auch für Ziele) oder alles unter .proj-farbe
  const istProj = (ch, host, danach) => (ch === '🎯' && /^\s*((neue|aktive|laufende|new|active)s?\s+)?proje[ck]t/i.test(danach || '')) || !!host?.closest('.proj-farbe');
  // Weniger Grün (27.12.2026): Symbole nehmen die Schriftfarbe an; Akzentfarbe nur noch für „geschafft“ (Top, Häkchen).
  // --ico setzt eine eigene Farbe für einen Bereich (z. B. .chal-farbe).
  const GRUEN = new Set(['🏆', '✅', '✓']);
  function svg(ch, host, danach) {
    const n = M[ch]; const dot = n === 'dot';
    const name = dot ? 'circle' : n.replace(/0$/, '');
    const fill = dot ? DOT[ch] : (FILLED[name] && n !== 'star0' && n !== 'circle0') ? 'currentColor' : 'none';
    const onSolid = host && host.closest('[class*="bg-emerald"],[class*="bg-red"],[class*="bg-amber"],.ico-cur');
    const col = dot ? DOT[ch] : onSolid ? 'currentColor' : istChal(ch, host) ? 'var(--chal)' : istProj(ch, host, danach) ? 'var(--proj)' : GRUEN.has(ch) ? 'var(--accent)' : ch === '⚡' || ch === '⭐' ? 'rgb(var(--gold))' : 'var(--ico, currentColor)';
    // Jedes Symbol (je Farbe) nur einmal bauen und danach kopieren – innerHTML je Emoji kostete beim Start und bei jedem
    // Neuaufbau eines Reiters spürbar Zeit (am Handy ~25 ms). Die Kopie ist dasselbe Element.
    const voll = !dot && !!SYM[name] && !FILLED[name];
    const key = ch + '|' + col + '|' + voll;
    const fertig = TPL.get(key);
    if (fertig) return fertig.cloneNode(true);
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', dot ? DOT[ch] : (fill === 'currentColor' ? col : 'none'));
    s.setAttribute('stroke', col); s.setAttribute('stroke-width', dot ? '1' : '2');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('width', '1.1em'); s.setAttribute('height', '1.1em'); s.setAttribute('aria-hidden', 'true');
    s.style.cssText = 'display:inline-block;vertical-align:-0.2em;flex-shrink:0';
    if (voll) s.setAttribute('color', col);   // gefüllte Zeichen nehmen die Schriftfarbe des SVG
    s.innerHTML = voll ? symPfad(name) : P[name] || P.circle;
    TPL.set(key, s.cloneNode(true));
    return s;
  }
  const TPL = new Map();
  function fix(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const todo = [];
    for (let n; (n = w.nextNode());) { RE.lastIndex = 0; if (RE.test(n.nodeValue)) todo.push(n); }
    for (const t of todo) {
      const p = t.parentElement; if (!p || p.closest('svg')) continue;
      if (SKIP.test(p.tagName)) continue;
      if (p.tagName === 'OPTION') { t.nodeValue = t.nodeValue.replace(REopt, ''); continue; }
      const frag = document.createDocumentFragment(); let last = 0; const v = t.nodeValue; RE.lastIndex = 0; let m;
      while ((m = RE.exec(v))) {
        frag.appendChild(document.createTextNode(v.slice(last, m.index)));
        frag.appendChild(svg(m[1], p, v.slice(m.index + m[0].length, m.index + m[0].length + 24))); last = m.index + m[0].length;
      }
      frag.appendChild(document.createTextNode(v.slice(last)));
      t.replaceWith(frag);
    }
  }
  // sofort ersetzen (MutationObserver läuft vor dem Zeichnen) und nur die neuen Knoten prüfen – früher per
  // requestAnimationFrame: wurde innerhalb eines Animationsbilds neu gezeichnet (Karte), war das Emoji ein Bild lang zu sehen
  const mo = new MutationObserver(recs => {
    const roots = new Set();
    for (const r of recs) {
      if (r.type === 'characterData') { if (r.target.parentElement) roots.add(r.target.parentElement); continue; }
      r.addedNodes.forEach(n => { const e = n.nodeType === 1 ? n : n.parentElement; if (e && e.isConnected) roots.add(e); });
    }
    roots.forEach(e => { if (e.isConnected) fix(e); });
  });
  function start() { fix(document.body); mo.observe(document.body, { childList: true, subtree: true, characterData: true }); }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})();
