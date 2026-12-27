/* Boulderlytics – Zauberstab im Baumodus: Fläche im Hallenplan antippen → Vorschlag für Sektor oder Matte.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './lupe.js'; // Ladereihenfolge: dieses Modul läuft direkt nach lupe.js
import { assignBuilderDraft, assignBuilderMatType, assignBuilderSel, builderActive, builderDraft, builderLayout,
  builderSel, builderSnap, builderTool, mapStageSize } from './kern.js';
import { clampPt, clientToMap, mapEl } from './karte-ansicht.js';
import { bldRund, builderFinishDraft, refreshBuilderAll, renderBuilderOverlay,
  renderBuilderUI } from './karte-bau.js';
import { bmArtHtml, closeBuilderPanel } from './baumenue.js';
import { showAppToast } from './anmeldung.js';
// ---------- Ende Importe ----------

// Gerechnet wird in js/zauberstab-rechner.js (Web Worker, kein Teil der Modul-Liste), damit die Karte dabei flüssig bleibt.
// Der Vorschlag ist ein normaler Entwurf (builderDraft mit wand: true): ✓ übernimmt, ✕ verwirft, ↶ nimmt den letzten Tipp zurück.
export const ZS = { arbeiter: null, plan: null, bild: null, tipps: [], art: 'sector', dazu: false, leck: 2, genau: 10, tol: 2, schrift: true, mauern: true, job: 0, laeuft: null, wartet: [], timer: null };
export const ZS_LANG = 1400;   // lange Seite des Arbeitsbilds: kleine Pläne werden hochgerechnet, das glättet die Kanten

export function zsEnde() {
  ZS.arbeiter?.terminate();
  Object.assign(ZS, { arbeiter: null, plan: null, bild: null, tipps: [], dazu: false, laeuft: null, wartet: [] });
  clearTimeout(ZS.timer);
}

export function zsFehler(text) {
  Object.assign(ZS, { laeuft: null, wartet: [], tipps: [] });
  refreshBuilderAll();
  alert(text);
}

// Plan an den Worker geben (einmal je Plan). false = kein Plan sichtbar oder nicht lesbar
export function zsVorbereiten() {
  const img = mapEl('map-img-display');
  if (!img || img.classList.contains('hidden') || !img.complete || !img.naturalWidth) {
    alert('Der Zauberstab braucht einen Hallenplan als Vorlage. Lade ihn im Hallenprofil hoch oder schalte im Baumenü „Plan als Vorlage“ ein.');
    return false;
  }
  if (ZS.arbeiter && ZS.plan === img.src) return true;
  zsEnde();
  try {
    const f = ZS_LANG / Math.max(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    const rgba = g.getImageData(0, 0, c.width, c.height).data.buffer;
    ZS.arbeiter = new Worker(document.querySelector('meta[name="zauberstab"]').content, { type: 'module' });
    ZS.arbeiter.onmessage = e => zsErgebnis(e.data);
    ZS.arbeiter.onerror = () => { zsEnde(); zsFehler('Der Zauberstab läuft in diesem Browser leider nicht. Nimm stattdessen „Zeichnen“.'); };
    ZS.arbeiter.postMessage({ typ: 'bild', rgba, w: c.width, h: c.height, f }, [rgba]);
    ZS.bild = { w: c.width, h: c.height };
    ZS.plan = img.src;
  } catch (err) {
    console.warn('Zauberstab:', err);
    zsEnde();
    zsFehler('Der Zauberstab läuft in diesem Browser leider nicht. Nimm stattdessen „Zeichnen“.');
    return false;
  }
  return true;
}

// Lage des Plans auf der Bühne (eingepasst wie object-fit: contain): Karten-Prozent ↔ Pixel des Arbeitsbilds
export function zsLage() {
  const { w: W, h: H } = mapStageSize, f = Math.min(W / ZS.bild.w, H / ZS.bild.h);
  return { f, x: (W - ZS.bild.w * f) / 2, y: (H - ZS.bild.h * f) / 2, W, H };
}
export function zsZuBild(p, L = zsLage()) { return [(p[0] / 100 * L.W - L.x) / L.f, (p[1] / 100 * L.H - L.y) / L.f]; }
export function zsZuKarte(p, L = zsLage()) {
  const q = clampPt({ x: (p[0] * L.f + L.x) / L.W * 100, y: (p[1] * L.f + L.y) / L.H * 100 });
  return [bldRund(q.x), bldRund(q.y)];
}

export function zsTipp(cx, cy) {
  if (!zsVorbereiten()) return;
  const m = clientToMap(cx, cy), p = zsZuBild([m.x, m.y]);
  if (p[0] < 0 || p[1] < 0 || p[0] >= ZS.bild.w || p[1] >= ZS.bild.h) return;
  if (ZS.laeuft) { ZS.wartet.push([cx, cy]); return; }   // schnell hintereinander getippt: der Reihe nach
  if (!ZS.dazu || !builderDraft) { zsUebernehmen(); ZS.tipps = []; }
  closeBuilderPanel();
  ZS.tipps.push({ x: p[0], y: p[1], tol: ZS.tol, leck: ZS.leck, schrift: ZS.schrift, mauern: ZS.mauern, art: ZS.art });
  zsRechnen([m.x, m.y]);
}

export function zsRechnen(ort) {
  if (!ZS.arbeiter || !ZS.tipps.length) return;
  ZS.laeuft = ort || ZS.laeuft || [];
  ZS.arbeiter.postMessage({ typ: 'form', id: ++ZS.job, tipps: ZS.tipps.map(t => ({ ...t, tol: t.tol < 3 ? null : t.tol })), genau: ZS.genau / 10 });
  renderBuilderOverlay();
}

export function zsErgebnis(r) {
  if (r.id !== ZS.job || !builderActive || builderTool !== 'wand') return;
  ZS.laeuft = null;
  if (r.weg?.length) { ZS.tipps = ZS.tipps.filter((t, i) => !r.weg.includes(i)); showAppToast(r.gross ? 'Das wäre fast die ganze Halle geworden. Tippe genauer in die Fläche.' : 'Die Fläche berührt deine Form nicht und wurde nicht dazugenommen.'); }
  const L = zsLage(), punkte = zsAnschliessen(r.punkte.map(p => zsZuKarte(p, L)));
  if (punkte.length >= 3) assignBuilderDraft({ kind: ZS.art, points: punkte, preview: null, wand: true });
  else { ZS.tipps.pop(); if (!ZS.tipps.length) assignBuilderDraft(null); }
  if (builderSel) assignBuilderSel(null);
  refreshBuilderAll();
  if (ZS.wartet.length) zsTipp(...ZS.wartet.shift());
}

// Spalt zu Nachbarformen schließen (Trennlinie im Plan): nahe Ecken übernehmen, sonst auf die Kante legen; Ecken der
// Nachbarn, die an unserer Kante liegen, einfügen. Verändert das die Form zu stark (schmale Wände), bleibt sie, wie sie ist.
export function zsAnschliessen(roh) {
  if (!builderSnap || roh.length < 3) return roh;
  const L = zsLage(), px = q => [q[0] / 100 * L.W / L.f, q[1] / 100 * L.H / L.f], NAH = 11;
  const nachbarn = [...builderLayout.sectors, ...(ZS.art === 'mat' ? builderLayout.mats : [])].map(s => s.points);
  const abst = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let out = roh.map(q => {
    const p = px(q); let best = null, d0 = NAH;
    nachbarn.forEach(n => n.forEach(e => { const d = abst(px(e), p); if (d < d0) { d0 = d; best = e; } }));
    if (best) return [best[0], best[1]];
    d0 = NAH;
    nachbarn.forEach(n => n.forEach((a, i) => {
      const s = zsLot(p, px(a), px(n[(i + 1) % n.length])), b = n[(i + 1) % n.length];
      if (s.d < d0) { d0 = s.d; best = [bldRund(a[0] + (b[0] - a[0]) * s.t), bldRund(a[1] + (b[1] - a[1]) * s.t)]; }
    }));
    return best || q;
  });
  const gleich = (a, b) => a[0] === b[0] && a[1] === b[1];
  out = out.filter((q, i) => !gleich(q, out[(i + 1) % out.length]));
  out = out.flatMap((a, i) => {
    const b = out[(i + 1) % out.length], neu = [];
    nachbarn.forEach(n => n.forEach(e => {
      if (out.some(q => gleich(q, e)) || neu.some(x => gleich(x.e, e))) return;
      const s = zsLot(px(e), px(a), px(b));
      if (s.d < NAH * 0.7 && s.t > 0 && s.t < 1) neu.push({ e, t: s.t });
    }));
    return [a, ...neu.sort((x, y) => x.t - y.t).map(x => [x.e[0], x.e[1]])];
  });
  const A = Math.abs(flaechenInhalt(roh)), B = Math.abs(flaechenInhalt(out));
  return out.length >= 3 && B > A * 0.85 && B < A * 1.2 ? out : roh;
}
export function zsLot(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return { t, d: Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) };
}
export function flaechenInhalt(p) {
  return p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
}

// Offenen Vorschlag übernehmen (nächste Fläche angetippt, Werkzeug gewechselt); benennen kann man später
export function zsUebernehmen() {
  if (!builderDraft?.wand) return;
  builderFinishDraft(true);
}

// ---------- Bedienung (kleine Karte über der Bauleiste) ----------
export function zsArt(art, matte) {
  const neu = art !== ZS.art;
  ZS.art = art;
  if (matte) assignBuilderMatType(matte);
  if (builderDraft?.wand) builderDraft.kind = art;
  ZS.tipps.forEach(t => { t.art = art; });
  renderBuilderUI();
  if (neu && ZS.mauern && builderDraft?.wand) zsRechnen();   // Matten werden nicht nach Namen geteilt
}
export function zsDazu() { ZS.dazu = !ZS.dazu; renderBuilderUI(); }
// „Schrift ignorieren“ / „Wände trennen“: gilt für den ganzen Vorschlag und für alle folgenden
export function zsSchalter(name) {
  ZS[name] = !ZS[name];
  ZS.tipps.forEach(t => { t[name] = ZS[name]; });
  renderBuilderUI();
  if (builderDraft?.wand) zsRechnen();
}
export function zsRegler(name, wert) {
  ZS[name] = +wert;
  const t = ZS.tipps[ZS.tipps.length - 1];
  if (t && name !== 'genau') t[name] = +wert;
  const o = document.getElementById('zs-tol-wert');
  if (o) o.textContent = ZS.tol < 3 ? 'Auto' : String(ZS.tol);
  clearTimeout(ZS.timer);
  if (builderDraft?.wand) ZS.timer = setTimeout(() => zsRechnen(), 120);
}
export function zsKarteHtml() {
  const chip = (an, fn, text) => `<button type="button" data-on-click="${fn}" aria-pressed="${an}" class="${an ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-300'} flex-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold whitespace-nowrap">${text}</button>`;
  const regler = (name, text, min, max, wert) => `<label class="flex items-center gap-2 text-[11px] text-slate-300"><span class="w-28 flex-none">${text}</span>
    <input type="range" min="${min}" max="${max}" step="1" value="${wert}" data-regler="${name}" data-on-input="zsRegler(this.dataset.regler, this.value)" class="flex-1 min-w-0 accent-emerald-500"></label>`;
  return `${bmArtHtml(ZS.art, 'zsArt')}
    ${builderDraft?.wand ? regler('leck', 'Engstellen trennen', 0, 14, ZS.leck) + regler('genau', 'Weniger Ecken', 5, 40, ZS.genau)
      + regler('tol', `Farbtoleranz <b id="zs-tol-wert" class="text-slate-400">${ZS.tol < 3 ? 'Auto' : ZS.tol}</b>`, 2, 50, ZS.tol)
      + `<div class="flex gap-1.5">${chip(ZS.schrift, "zsSchalter('schrift')", `${ZS.schrift ? '✓ ' : ''}Schrift ignorieren`)}${chip(ZS.mauern, "zsSchalter('mauern')", `${ZS.mauern ? '✓ ' : ''}Wände trennen`)}</div>`
      + `<div class="flex">${chip(ZS.dazu, 'zsDazu()', ZS.dazu ? '✓ Nächster Tipp gehört dazu' : '+ Weitere Fläche dazunehmen')}</div>`
      : '<p class="text-[11px] text-slate-400">Tippe im Plan auf eine Wand oder Matte.</p>'}`;
}
