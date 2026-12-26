/* Boulderlytics – Schneiden im Baumodus: eine Schnittlinie (auch mit Knicken) trennt Formen in verbundene Einzelformen.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './zauberstab.js'; // Ladereihenfolge: dieses Modul läuft direkt nach zauberstab.js
import { assignBuilderDraft, assignBuilderSelVertex, builderDraft, builderLayout, builderSnap, mapStageSize, mapView,
  mapWin } from './kern.js';
import { bldRund, bldStrich, newSectorId, refreshBuilderAll } from './karte-bau.js';
import { flaechenInhalt } from './zauberstab.js';
import { vibrateShort } from './routen.js';
import { statTok } from './statistik-basis.js';
// ---------- Ende Importe ----------

// Die Schnittlinie ist ein offener Entwurf (builderDraft mit kind: 'cut'): Punkte setzen wie beim Sektor, danach Punkte ziehen,
// am ○ einfügen, antippen + ✕ löschen. Geschnitten wird erst mit „Jetzt schneiden“ (snAusfuehren).
// Geschnitten werden Sektoren; Matten nur, wenn die Linie keinen Sektor trennt (Wände stehen meist auf einer Matte).
export const SN = { stapel: [] };
export const snLinie = () => builderDraft?.kind === 'cut' ? builderDraft : null;
export function snEnde() { SN.stapel = []; }

export function snAusfuehren() {
  const linie = snLinie();
  if (!linie) return;
  const plan = snPlan(linie.points);
  if (!plan.length) { alert(snKreuztSich(linie.points) ? SN_KREUZT : SN_TRENNT_NICHT); return; }
  SN.stapel.push(JSON.stringify([builderLayout.mats, builderLayout.sectors, linie.points]));
  if (SN.stapel.length > 20) SN.stapel.shift();
  plan.forEach(({ liste, form, teile }) => {
    // Der größte Teil behält Namen und Kennung, die anderen sind neue Formen mit gleicher Farbe, Art und Neigung
    const neu = teile.map(points => ({ ...form, points })).sort((x, y) => Math.abs(flaechenInhalt(y.points)) - Math.abs(flaechenInhalt(x.points)));
    neu.slice(1).forEach(t => { t.id = newSectorId(); if ('name' in t) t.name = ''; });
    liste.splice(liste.indexOf(form), 1, ...neu);
  });
  assignBuilderDraft(null);
  assignBuilderSelVertex(null);
  vibrateShort();
  refreshBuilderAll();
}
// Schnitt zurück: die Formen wie vorher, die Linie liegt wieder zum Anpassen da
export function snZurueck() {
  if (!SN.stapel.length) return;
  const [mats, sectors, points] = JSON.parse(SN.stapel.pop());
  builderLayout.mats = mats;
  builderLayout.sectors = sectors;
  assignBuilderDraft({ kind: 'cut', points, preview: null });
  assignBuilderSelVertex(null);
  refreshBuilderAll();
}

// Was die Linie trennen würde: [{ liste, form, teile, wege }] in Karten-Prozent – Vorschau und Schnitt rechnen gleich
export function snPlan(punkte) {
  if (punkte.length < 2 || snKreuztSich(punkte)) return [];
  const W = mapStageSize.w, H = mapStageSize.h, px = p => [p[0] * W / 100, p[1] * H / 100];
  const fang = builderSnap ? 6 / (mapView.k * mapWin.s) : 0, linie = punkte.map(px);
  for (const liste of [builderLayout.sectors, builderLayout.mats]) {
    const out = [];
    liste.forEach(form => {
      const r = snTeilen(form.points.map(px), linie, fang);
      if (!r) return;
      const zurueck = q => q.i != null ? [...form.points[q.i]] : q.l != null ? [...punkte[q.l]] : [bldRund(q.p[0] / W * 100), bldRund(q.p[1] / H * 100)];
      out.push({ liste, form, teile: r.teile.map(t => t.map(zurueck)), wege: r.wege.map(w => w.map(zurueck)) });
    });
    if (out.length) return out;
  }
  return [];
}

export function snKreuztSich(q) {
  const k = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i + 1 < q.length; i++) for (let j = i + 2; j + 1 < q.length; j++) {
    const a = q[i], b = q[i + 1], c = q[j], d = q[j + 1];
    if (k(a, b, c) * k(a, b, d) < 0 && k(c, d, a) * k(c, d, b) < 0) return true;
  }
  return false;
}

// Vieleck (Pixel) entlang eines offenen Linienzugs teilen. Ergebnis aus Knoten { p, i = Ecke der Form, l = Punkt der Linie }.
// 1. Alle Berührungen der Linie mit dem Rand sammeln, 2. dazwischen liegende Stücke, die innen verlaufen, sind Schnitte
// (Linie auf dem Rand oder außen: nichts), 3. je Schnitt den Ring auftrennen. null = wird nicht getrennt
export function snTeilen(pts, linie, fang) {
  const n = pts.length, EPS = 0.1, ab = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const lot = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return { t, d: Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) }; };
  const rand = p => { let r = { d: 1e9 }; for (let j = 0; j < n; j++) { const s = lot(p, pts[j], pts[(j + 1) % n]); if (s.d < r.d) r = { ...s, j }; } return r; };
  const innen = p => { let c = false; for (let i = 0, j = n - 1; i < n; j = i++) { const a = pts[i], b = pts[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
  const schnitt = (a, b, c, d) => { const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], det = rx * sy - ry * sx; if (Math.abs(det) < 1e-9) return null;
    return { t: ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / det, u: ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / det }; };

  // Endet die Linie im Inneren: geradeaus bis zum Rand verlängern (gilt nur, wenn sie überwiegend in dieser Form liegt, s. u.)
  const q = linie.map((p, l) => ({ p, l })), verlaengert = [false, false];
  [[0, 1], [q.length - 1, q.length - 2]].forEach(([e, v], w) => {
    const p = q[e].p, vor = q[v].p;
    if (!innen(p) || rand(p).d <= Math.max(EPS, fang)) return;
    const L = ab(p, vor), weit = [p[0] + (p[0] - vor[0]) / L * 1e5, p[1] + (p[1] - vor[1]) / L * 1e5]; let t = 1e9;
    for (let j = 0; j < n; j++) { const s = schnitt(p, weit, pts[j], pts[(j + 1) % n]); if (s && s.t > 0 && s.u >= -1e-9 && s.u <= 1 + 1e-9) t = Math.min(t, s.t); }
    if (t < 1e9) verlaengert[w] = { p: [p[0] + (weit[0] - p[0]) * t, p[1] + (weit[1] - p[1]) * t] };
  });
  // Verlängerung würde die Linie selbst kreuzen: weglassen, das Ende muss dann von Hand an den Rand
  if (verlaengert[0] && snKreuztSich([verlaengert[0].p, ...linie])) verlaengert[0] = false;
  if (verlaengert[1] && snKreuztSich([...(verlaengert[0] ? [verlaengert[0].p] : []), ...linie, verlaengert[1].p])) verlaengert[1] = false;
  if (verlaengert[0]) q.unshift(verlaengert[0]);
  if (verlaengert[1]) q.push(verlaengert[1]);
  // Endpunkt knapp vor dem Rand (Einrasten rundet): zählt als Randpunkt
  const ende = i => (i === 0 || i === q.length - 1) && innen(q[i].p);

  const lang = [0]; for (let i = 1; i < q.length; i++) lang.push(lang[i - 1] + ab(q[i - 1].p, q[i].p));
  const gesamt = lang[lang.length - 1], original = gesamt - (verlaengert[0] ? lang[1] : 0) - (verlaengert[1] ? gesamt - lang[lang.length - 2] : 0);
  const treffer = [];
  for (let i = 0; i + 1 < q.length; i++) {
    const a = q[i].p, b = q[i + 1].p, L = ab(a, b); if (L < 1e-9) continue;
    for (let j = 0; j < n; j++) {
      const s = schnitt(a, b, pts[j], pts[(j + 1) % n]);
      if (s && s.t >= 0 && s.t <= 1 && s.u >= 0 && s.u <= 1) treffer.push(lang[i] + s.t * L);
      const e = lot(pts[j], a, b); if (e.d < EPS) treffer.push(lang[i] + e.t * L);
    }
  }
  q.forEach((k, i) => { if (rand(k.p).d < (ende(i) ? Math.max(EPS, fang) : EPS)) treffer.push(lang[i]); });
  treffer.sort((x, y) => x - y);
  const t = treffer.filter((x, i) => !i || x - treffer[i - 1] > EPS);
  const bei = s => { let i = 0; while (i + 2 < lang.length && lang[i + 1] < s) i++; const f = (s - lang[i]) / (lang[i + 1] - lang[i] || 1), a = q[i].p, b = q[i + 1].p; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; };

  // Ring mit eingefügten Randknoten
  const ecken = pts.map((p, i) => ({ p, i })), einfuegen = pts.map(() => []), knoten = new Map();
  const randKnoten = s => {
    if (knoten.has(s)) return knoten.get(s);
    const p = bei(s), r = rand(p), a = r.j, b = (r.j + 1) % n, da = ab(p, pts[a]), db = ab(p, pts[b]); let k;
    if (Math.min(da, db) <= Math.max(EPS, fang)) k = da <= db ? ecken[a] : ecken[b];
    else {
      k = einfuegen[a].find(x => ab(x.k.p, p) < EPS)?.k;
      if (!k) { k = { p: [pts[a][0] + (pts[b][0] - pts[a][0]) * r.t, pts[a][1] + (pts[b][1] - pts[a][1]) * r.t] }; einfuegen[a].push({ k, t: r.t }); }
    }
    knoten.set(s, k); return k;
  };
  const wege = [];
  for (let i = 0; i + 1 < t.length; i++) {
    const s0 = t[i], s1 = t[i + 1], mitte = bei((s0 + s1) / 2);
    if (!innen(mitte) || rand(mitte).d < EPS / 2) continue;
    // Bis zum Rand verlängertes Ende: nur, wenn die gezeichnete Linie großteils hier liegt. Ragt sie bloß in eine Nachbarform hinein, bleibt die ganz.
    const v0 = verlaengert[0] ? Math.max(0, lang[1] - s0) : 0, v1 = verlaengert[1] ? Math.max(0, s1 - lang[lang.length - 2]) : 0;
    if (v0 || v1) { const echt = s1 - s0 - v0 - v1; if (!(echt >= original * 0.5 || echt >= (s1 - s0) * 0.6)) continue; }
    const A = randKnoten(s0), B = randKnoten(s1);
    if (A === B) continue;
    wege.push([A, ...q.filter((k, l) => lang[l] > s0 + EPS && lang[l] < s1 - EPS), B]);
  }
  let ringe = [ecken.flatMap((e, i) => [e, ...einfuegen[i].sort((x, y) => x.t - y.t).map(x => x.k)])];
  const min = Math.abs(flaechenInhalt(pts)) * 0.001, gut = [];
  wege.forEach(w => {
    const A = w[0], B = w[w.length - 1], im = w.slice(1, -1);
    for (const r of ringe.filter(x => x.includes(A) && x.includes(B))) {
      let i1 = r.indexOf(A), i2 = r.indexOf(B), innenweg = im;
      if (i1 > i2) { [i1, i2] = [i2, i1]; innenweg = [...im].reverse(); }
      const t1 = [...r.slice(i1, i2 + 1), ...[...innenweg].reverse()], t2 = [...r.slice(i2), ...r.slice(0, i1 + 1), ...innenweg];
      const F = x => flaechenInhalt(x.map(k => k.p)), ganz = F(r), f1 = F(t1), f2 = F(t2);
      // beide Teile echte Flächen mit gleichem Umlaufsinn (sonst läge der Weg nicht in diesem Ring)
      if (t1.length < 3 || t2.length < 3 || f1 * ganz <= 0 || f2 * ganz <= 0 || Math.abs(f1) < min || Math.abs(f2) < min) continue;
      ringe = ringe.filter(x => x !== r).concat([t1, t2]);
      gut.push(w);
      break;
    }
  });
  if (!gut.length) return null;
  const echt = new Set(gut.flat());   // Randknoten verworfener Wege nicht als überflüssige Ecken behalten
  return { teile: ringe.map(r => r.filter(k => k.i != null || echt.has(k))), wege: gut };
}

// ---------- Anzeige ----------
export const SN_KREUZT = 'Die Schnittlinie kreuzt sich selbst. Verschiebe oder lösche einen Punkt.';
export const SN_TRENNT_NICHT = 'Die Linie trennt noch keine Form. Führe sie von einem Rand zum anderen.';

// Vorschau: wo geschnitten wird, liegt die Linie kräftig in der Akzentfarbe; Punkte an den Schnittstellen am Rand
export function snOverlay(punkt) {
  const linie = snLinie();
  if (!linie) return { s: '', h: '' };
  const d = bldStrich(), zug = (p, art) => `<polyline points="${p.map(q => q.join()).join(' ')}" fill="none" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke" ${art}/>`;
  let s = '', h = '';
  snPlan(linie.preview ? [...linie.points, linie.preview] : linie.points).forEach(x => x.wege.forEach(w => {
    s += zug(w, `stroke="#fff" stroke-width="${5 * d}"`) + zug(w, `stroke="${statTok('--ac-500')}" stroke-width="${3 * d}"`);
    [w[0], w[w.length - 1]].forEach(q => { h += punkt(q[0], q[1], { size: 9, hit: 20, bg: statTok('--ac-500'), border: '2px solid #fff', events: 'none' }); });
  }));
  return { s, h };
}
export function snKarteHtml() {
  const linie = snLinie(), text = t => `<p class="text-[11px] text-slate-300">${t}</p>`;
  if (!linie) {
    return text('Zeichne die Schnittlinie wie einen Sektor: Punkte antippen oder ziehen.')
      + (SN.stapel.length ? '<div class="flex"><button type="button" data-on-click="snZurueck()" class="flex-1 bg-slate-700 text-slate-200 px-2 py-1.5 rounded-lg text-[11px] font-semibold">↶ Schnitt zurücknehmen</button></div>' : '');
  }
  if (linie.points.length < 2) return text('Setze den nächsten Punkt der Schnittlinie.');
  const bereit = snPlan(linie.points).length > 0;
  return text(bereit ? 'Punkte kannst du noch ziehen, am ○ neue einfügen. Antippen und ✕ löscht einen Punkt.' : snKreuztSich(linie.points) ? SN_KREUZT : SN_TRENNT_NICHT)
    + `<div class="flex"><button type="button" data-on-click="snAusfuehren()" ${bereit ? '' : 'disabled'} class="${bereit ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-400 opacity-60'} flex-1 px-2 py-2 rounded-lg text-xs font-bold">✂ Jetzt schneiden</button></div>`;
}
