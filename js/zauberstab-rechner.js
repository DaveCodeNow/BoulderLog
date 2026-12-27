/* Boulderlytics – Rechner des Zauberstabs (Web Worker, gestartet von js/zauberstab.js). Kein Teil der Modul-Liste: keine Importe,
   kein DOM; Adresse mit ?v= steht als <meta name="zauberstab"> in index.html (setzt der Build).
   Tipp in eine Fläche des Hallenplans → Polygon, ohne KI: Schrift ausblenden → Farbe am Tipp → ähnliche Fläche füllen → schmale Lecks kappen →
   Löcher (Schrift) schließen → Umriss → Ecken → Kanten einpassen. Testseite: intern/tools/zauberstab/ */

// RGB → Lab (Farbabstand wie das Auge ihn sieht), je Pixel 3 Werte
export function labBild(rgba, n) {
  const lin = new Float32Array(256), out = new Float32Array(n * 3);
  for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  for (let i = 0; i < n; i++) {
    const r = lin[rgba[i * 4]], g = lin[rgba[i * 4 + 1]], b = lin[rgba[i * 4 + 2]];
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
    out[i * 3] = 116 * y - 16; out[i * 3 + 1] = 500 * (x - y); out[i * 3 + 2] = 200 * (y - z);
  }
  return out;
}

// Häufigste Farbe rund um den Tipp (ein Tipp auf Schrift trifft so trotzdem die Fläche) + nächster Pixel mit dieser Farbe
export function saat(B, x, y, r, nurFarbe, nur) {
  const { lab, w, h } = B, topf = new Map();
  const jeder = fn => { for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) fn(j * w + i, Math.hypot(i - x, j - y)); };
  jeder((p, d) => {
    if (d > r || nur && !nur[p]) return;
    const k = [0, 1, 2].map(c => Math.round(lab[p * 3 + c] / 6)).join();
    const t = topf.get(k) || { n: 0, s: [0, 0, 0] }, g = 1 - 0.5 * d / r;
    t.n += g; for (let c = 0; c < 3; c++) t.s[c] += lab[p * 3 + c] * g;
    topf.set(k, t);
  });
  const farbe = nurFarbe || (() => { const best = [...topf.values()].sort((a, b) => b.n - a.n)[0]; return best.s.map(v => v / best.n); })();
  let start = y * w + x, bd = 1e9;
  jeder((p, d) => { const e = Math.hypot(lab[p * 3] - farbe[0], lab[p * 3 + 1] - farbe[1], lab[p * 3 + 2] - farbe[2]); if (e < 5 && d < bd) { bd = d; start = p; } });
  const farben = [...topf.values()].sort((a, b) => b.n - a.n).slice(0, 5).map(t => t.s.map(v => v / t.n));
  return { farbe, start, farben };
}

export function fuellen(erlaubt, start, w, h) {
  const m = new Uint8Array(w * h), st = [start]; m[start] = 1; let n = 0;
  while (st.length) {
    const p = st.pop(), x = p % w; n++;
    if (x > 0 && !m[p - 1] && erlaubt[p - 1]) { m[p - 1] = 1; st.push(p - 1); }
    if (x < w - 1 && !m[p + 1] && erlaubt[p + 1]) { m[p + 1] = 1; st.push(p + 1); }
    if (p >= w && !m[p - w] && erlaubt[p - w]) { m[p - w] = 1; st.push(p - w); }
    if (p < w * (h - 1) && !m[p + w] && erlaubt[p + w]) { m[p + w] = 1; st.push(p + w); }
  }
  return { m, n };
}

// Abstand zum nächsten Pixel mit wert (Chamfer, in Pixeln); Bildrand zählt nicht
export function abstand(m, wert, w, h) {
  const d = new Float32Array(w * h), Q = Math.SQRT2;
  for (let i = 0; i < d.length; i++) d[i] = m[i] === wert ? 0 : 1e6;
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
    let v = d[p]; if (!v) continue;
    if (x) v = Math.min(v, d[p - 1] + 1);
    if (y) { v = Math.min(v, d[p - w] + 1); if (x) v = Math.min(v, d[p - w - 1] + Q); if (x < w - 1) v = Math.min(v, d[p - w + 1] + Q); }
    d[p] = v;
  }
  for (let y = h - 1, p = w * h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, p--) {
    let v = d[p]; if (!v) continue;
    if (x < w - 1) v = Math.min(v, d[p + 1] + 1);
    if (y < h - 1) { v = Math.min(v, d[p + w] + 1); if (x < w - 1) v = Math.min(v, d[p + w + 1] + Q); if (x) v = Math.min(v, d[p + w - 1] + Q); }
    d[p] = v;
  }
  return d;
}

export function loecherFuellen(m, w, h) {
  const aussen = new Uint8Array(w * h), st = [];
  const rein = p => { if (!m[p] && !aussen[p]) { aussen[p] = 1; st.push(p); } };
  for (let x = 0; x < w; x++) { rein(x); rein((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { rein(y * w); rein(y * w + w - 1); }
  while (st.length) { const p = st.pop(), x = p % w; if (x) rein(p - 1); if (x < w - 1) rein(p + 1); if (p >= w) rein(p - w); if (p < w * (h - 1)) rein(p + w); }
  const o = new Uint8Array(w * h); let n = 0;
  for (let i = 0; i < o.length; i++) if (!aussen[i]) { o[i] = 1; n++; }
  return { m: o, n };
}

// ---------- Schrift ausblenden ----------
// Kleinster/größter Wert im Fenster ±r, erst waagerecht, dann senkrecht
export function fenster(a, w, h, r, gross) {
  const v = gross ? -1 : 1, lauf = (ein, n, m, sn, sm) => {
    const aus = new Float32Array(ein.length), q = new Int32Array(n);
    for (let j = 0; j < m; j++) {
      const o = j * sm; let von = 0, bis = 0;
      for (let i = 0; i < n + r; i++) {
        if (i < n) { const x = ein[o + i * sn] * v; while (bis > von && ein[o + q[bis - 1] * sn] * v >= x) bis--; q[bis++] = i; }
        if (i >= r) { while (q[von] < i - 2 * r) von++; aus[o + (i - r) * sn] = ein[o + q[von] * sn]; }
      }
    }
    return aus;
  };
  return lauf(lauf(a, w, h, 1, w), h, w, w, 1);
}

// Buchstaben = dünne Striche, klein und verschlungen oder in Gruppen gleicher Höhe. Gerade Trennlinien und Mauern bleiben stehen.
export function schriftMaske(B, r = 5, weich = null, linien = null, grund = null) {   // weich: bekommt 1 für blasse Ränder dünner Striche, 2 für Trennlinien (schützen)
  const { lab, w, h } = B, n = w * h, hell = new Float32Array(n), text = new Uint8Array(n);
  for (let i = 0; i < n; i++) hell[i] = lab[i * 3];
  for (const dunkel of [true, false]) {   // dunkle Schrift auf hellem Grund, dann umgekehrt
    const g = fenster(fenster(hell, w, h, r, dunkel), w, h, r, !dunkel), an = new Uint8Array(n), teile = [];
    const ohne = grund && g.slice();   // Helligkeit des Untergrunds ohne dünne Striche
    for (let i = 0; i < n; i++) g[i] = Math.abs(g[i] - hell[i]);
    const top = fenster(g, w, h, 4, true);   // Schwelle je Umgebung: hält eng gesetzte Buchstaben auseinander
    for (let i = 0; i < n; i++) an[i] = g[i] > 16 && g[i] > top[i] * 0.55 ? 1 : 0;
    const d = abstand(an, 0, w, h);
    for (let s = 0; s < n; s++) {
      if (an[s] !== 1) continue;
      const px = [s]; an[s] = 2; let x0 = w, x1 = 0, y0 = h, y1 = 0, dm = 0, rand = 0, gleich = 0;
      for (let k = 0; k < px.length; k++) {
        const p = px[k], x = p % w, y = (p / w) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (d[p] > dm) dm = d[p];
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const q = p + b * w + a; if (x + a < 0 || x + a >= w || q < 0 || q >= n) continue; if (an[q] === 1) { an[q] = 2; px.push(q); } else if (!an[q]) { rand++; if (Math.abs(hell[q] - hell[p]) < 4) gleich++; } }
      }
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, gr = Math.max(bw, bh), dia = Math.hypot(bw, bh);
      if (px.length < 6 || gr > 220 || px.length > 5000) continue;
      if (gleich > rand * 0.12) continue;   // Zwischenraum, der in die Fläche übergeht, kein Buchstabe
      let lo = 1e9, hi = -1e9;   // Insel: rundherum nur eine Farbe
      if (gr <= 45) for (let j = y0 - 4; j <= y1 + 4; j++) for (let i = x0 - 4; i <= x1 + 4; i++) if ((j === y0 - 4 || j === y1 + 4 || i === x0 - 4 || i === x1 + 4) && i >= 0 && j >= 0 && i < w && j < h) { const v = hell[j * w + i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      teile.push({ x0, x1, y0, y1, dm, insel: hi - lo < 10 && hi >= lo, px, x: (x0 + x1) / 2, y: (y0 + y1) / 2, gr, wirr: px.length / (Math.max(1, 2 * dm - 1) * dia) });
    }
    const klein = teile.filter(t => t.gr <= 45);
    teile.forEach(t => {
      const nah = klein.filter(u => u !== t && Math.hypot(u.x - t.x, u.y - t.y) < Math.max(t.gr, u.gr) * 1.7 + 4 && u.gr > t.gr * 0.45 && u.gr < t.gr * 2.2).length;
      t.text = t.insel || (t.gr <= 45 ? nah >= 2 || nah && t.wirr > 1.3 : t.wirr > 2.2);
    });
    teile.forEach(t => {   // gerader Strich, länger als die Buchstaben daneben: Trennlinie
      if (!t.text || t.wirr > 1.3 || t.gr < 11 || t.dm > 2.5) return;
      const nachbarn = klein.filter(u => u !== t && Math.hypot(u.x - t.x, u.y - t.y) < 60), hoch = nachbarn.map(u => u.gr).sort((a, b) => a - b);
      const luft = Math.min(99, ...nachbarn.map(u => Math.hypot(Math.max(0, u.x0 - t.x1, t.x0 - u.x1), Math.max(0, u.y0 - t.y1, t.y0 - u.y1))));
      if (hoch.length && t.gr > hoch[hoch.length >> 1] * 1.2 && luft > t.gr * 0.45) t.text = false, t.linie = true;
    });
    const sicher = teile.filter(t => t.text);
    teile.forEach(t => {   // i-Punkte, Bindestriche, einzelne Buchstaben neben erkannter Schrift
      if (t.text || !t.linie && t.gr <= 20 && sicher.some(u => Math.hypot(u.x - t.x, u.y - t.y) < u.gr * 0.6 + 12)) t.px.forEach(p => {
        text[p] = 1; if (grund) grund[p] = ohne[p];
        if (weich) for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const q = p + b * w + a; if (q >= 0 && q < n && !weich[q] && g[q] > 7) { weich[q] = 1; if (grund) grund[q] = ohne[q]; } }
      });
      else if (weich && (t.gr > 30 && t.wirr < 1.2 && t.dm < 4 || t.linie)) t.px.forEach(p => { weich[p] = 2; });
      if (linien && !t.text && (t.gr >= 30 || t.linie) && t.wirr < 1.3 && t.dm <= 2.5) linien.push(t.px);
    });
  }
  return text;
}

// Trennlinien enden oft kurz vor dem Rand der Wand (z. B. an der Außenmauer): bis zum Rand weiterziehen, höchstens 16 Pixel
export function linienVerlaengern(B, lab, linien) {
  const { w, h } = B, hell = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? 999 : lab[(y * w + x) * 3]; };
  for (const px of linien) {
    const P = px.map(p => [p % w, (p / w) | 0]), weit = a => P.reduce((b, q) => (q[0] - a[0]) ** 2 + (q[1] - a[1]) ** 2 > (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 ? q : b, a);
    const A = weit(P[0]), E = weit(A);
    for (const e of [A, E]) {
      const nah = P.filter(q => Math.hypot(q[0] - e[0], q[1] - e[1]) < 14), mx = nah.reduce((s, q) => s + q[0], 0) / nah.length, my = nah.reduce((s, q) => s + q[1], 0) / nah.length;
      const l = Math.hypot(e[0] - mx, e[1] - my); if (l < 3) continue;
      const dx = (e[0] - mx) / l, dy = (e[1] - my) / l, farbe = lab.slice(((my | 0) * w + (mx | 0)) * 3, ((my | 0) * w + (mx | 0)) * 3 + 3);
      const seite = [hell(mx - dy * 6, my + dx * 6), hell(mx + dy * 6, my - dx * 6)], grund = Math.abs(seite[0] - farbe[0]) > Math.abs(seite[1] - farbe[0]) ? seite[0] : seite[1];
      let s = 1; while (s < 4 && Math.abs(hell(mx + dx * (l + s), my + dy * (l + s)) - grund) > 12) s++;   // weicher Rand der Linie
      const von = s; while (s <= 18 && Math.abs(hell(mx + dx * (l + s), my + dy * (l + s)) - grund) <= 12) s++;
      if (s > 18 || s === von) continue;
      for (let t = 0; t <= s; t += 0.5) for (const o of [-1, 0, 1]) {
        const x = Math.round(mx + dx * (l + t) - dy * o), y = Math.round(my + dy * (l + t) + dx * o);
        if (x >= 0 && y >= 0 && x < w && y < h) for (let c = 0; c < 3; c++) lab[(y * w + x) * 3 + c] = farbe[c];
      }
    }
  }
}

// Bild ohne Schrift: Buchstaben (+ weicher Rand) von außen her mit der Farbe daneben zumalen
export function ohneSchrift(B) {
  const { w, h } = B, n = w * h, weich = new Uint8Array(n), linien = [], grund = new Float32Array(n), text = schriftMaske(B, 5, weich, linien, grund), lab = B.lab.slice(), offen = new Uint8Array(n);
  for (let i = 0; i < n; i++) offen[i] = text[i] || weich[i] === 1 ? 1 : 0;
  const gemalt = offen.slice();
  for (const passt of [20, 1e9]) {   // erst nur mit der Farbe des Untergrunds, damit nichts vom Rand hineinläuft; Reste mit allem
  const reihe = []; for (let i = 0; i < n; i++) if (!offen[i]) { const x = i % w; if (x && offen[i - 1] || x < w - 1 && offen[i + 1] || offen[i - w] || offen[i + w]) reihe.push(i); }
  for (let k = 0; k < reihe.length; k++) {
    const p = reihe[k], x = p % w;
    for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < n && offen[q] && Math.abs(lab[p * 3] - grund[q]) < passt) { offen[q] = 0; for (let c = 0; c < 3; c++) lab[q * 3 + c] = lab[p * 3 + c]; reihe.push(q); }
  }
  }
  linienVerlaengern(B, lab, linien);
  return { ...B, lab, text, gemalt };
}

// ---------- Wände trennen ----------
// Halbe Dicke der dünnen Mauern im Plan: häufigste Dicke langer dunkler Striche (Mittellinie der dunklen Flächen)
export function mauerDicke(B) {
  if (B.mauer) return B.mauer;
  const { lab, w, h } = B, dunkel = new Uint8Array(w * h), z = new Float32Array(16);
  for (let i = 0; i < dunkel.length; i++) dunkel[i] = lab[i * 3] < 35 ? 1 : 0;
  const d = abstand(dunkel, 0, w, h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x, v = d[p]; if (v < 1.5 || v > 9) continue;
    if (v >= d[p - 1] && v >= d[p + 1] && v > Math.min(d[p - 1], d[p + 1]) || v >= d[p - w] && v >= d[p + w] && v > Math.min(d[p - w], d[p + w])) z[Math.round(v)]++;
  }
  // Außenmauern sind meist dicker als Zwischenwände: die dickste Stufe, die oft genug vorkommt
  const max = Math.max(...z.slice(3, 8)); let best = 4; for (let k = 3; k < 8; k++) if (max && z[k] >= max * 0.35) best = k;
  return B.mauer = best;
}

// Wand und Außenmauer in derselben Farbe: lange Streifen in Mauerdicke fallen weg, schmale Wände und kurze Spitzen bleiben
export function mauernWeg(m, w, h, sx, sy, mauer) {
  let r = m;
  for (let L = mauer + 1.5; L < 16; L += 2) {
    const s = streifenWeg(r, w, h, sx, sy, L); if (!s) break;
    r = s;
    let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;   // immer noch ein dünnes Gerippe quer durch den Plan? Dann war die Mauer dicker als geschätzt
    for (let i = 0; i < r.length; i++) if (r[i]) { n++; const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
    if (n > (x1 - x0 + 1) * (y1 - y0 + 1) * 0.15) break;
  }
  return r;
}
export function streifenWeg(m, w, h, sx, sy, L) {
  const p = sy * w + sx, d = abstand(m, 0, w, h), kern = new Uint8Array(m.length);
  let dick = 0;   // Dicke der Wand am Tipp: den Abstand bergauf laufen
  for (let q = p, weiter = true; weiter;) {
    weiter = false; dick = d[q]; const x = q % w, y = (q / w) | 0; let b = q;
    for (let j = Math.max(0, y - 3); j <= Math.min(h - 1, y + 3); j++) for (let i = Math.max(0, x - 3); i <= Math.min(w - 1, x + 3); i++) if (d[j * w + i] > d[b]) b = j * w + i;
    if (b !== q) { q = b; weiter = true; }
  }
  if (dick < L * 1.4) return null;
  for (let i = 0; i < m.length; i++) kern[i] = d[i] > L ? 1 : 0;
  const dk = abstand(kern, 1, w, h), rest = new Uint8Array(m.length), frei = m.slice(); let weg = 0;
  for (let i = 0; i < m.length; i++) rest[i] = m[i] && dk[i] > L + 1.5 ? 1 : 0;
  for (let s = 0; s < rest.length; s++) {
    if (rest[s] !== 1) continue;
    const px = [s]; rest[s] = 2; let dm = 1;
    for (let k = 0; k < px.length; k++) { const q = px[k], x = q % w; if (d[q] > dm) dm = d[q]; for (const u of [x ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) if (u >= 0 && rest[u] === 1) { rest[u] = 2; px.push(u); } }
    if (px.length > 3 * (2 * dm) ** 2) { px.forEach(q => { frei[q] = 0; }); weg += px.length; }
  }
  return weg && frei[p] ? fuellen(frei, p, w, h).m : m;
}

// Mehrere Namen in einer Fläche = mehrere Wände: jeder Name breitet sich über die dicksten Stellen zuerst aus,
// die Grenze liegt so an der schmalsten Stelle dazwischen. Übrig bleibt der Teil, in dem der Tipp liegt.
export function nachNamen(m0, text, w, h, sx, sy) {
  const n = m0.length, m = m0.slice(), p0 = sy * w + sx, zone = new Int32Array(n), dt = abstand(text, 1, w, h), marken = [];
  const nah = new Uint8Array(n), voll = loecherFuellen(m0, w, h).m;
  for (let i = 0; i < n; i++) if (text[i]) m[i] = 1;
  // Nur kleine Löcher füllen (Logos): eine Ringmauer umschließt die halbe Halle
  for (let s = 0; s < n; s++) {
    if (!voll[s] || m0[s]) continue;
    const px = [s]; voll[s] = 0;
    for (let k = 0; k < px.length; k++) { const q = px[k], x = q % w; for (const u of [x ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) if (u >= 0 && u < n && voll[u] && !m0[u]) { voll[u] = 0; px.push(u); } }
    if (px.length < 2500) px.forEach(q => { m[q] = 1; });
  }
  for (let i = 0; i < n; i++) nah[i] = m[i] && dt[i] <= 7 ? 1 : 0;
  for (let s = 0; s < n; s++) {
    if (nah[s] !== 1) continue;
    const px = [s]; nah[s] = 2; let t = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (let k = 0; k < px.length; k++) {
      const q = px[k], x = q % w, y = (q / w) | 0;
      if (text[q]) { t++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      for (const u of [x ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) if (u >= 0 && nah[u] === 1) { nah[u] = 2; px.push(u); }
    }
    if (t >= 60 && Math.hypot(x1 - x0, y1 - y0) >= 24) marken.push(px);
  }
  if (marken.length < 2) return m0;
  const d = abstand(m, 0, w, h), S = 4, eimer = [];   // Eimer nach Dicke statt Vorrangwarteschlange
  const rein = q => { const k = Math.min(400, (d[q] * S) | 0); (eimer[k] ||= []).push(q); return k; };
  let top = 0; marken.forEach((px, i) => px.forEach(q => { zone[q] = i + 1; top = Math.max(top, rein(q)); }));
  const kopf = [];
  for (let k = top; k >= 0;) {
    const e = eimer[k], a = kopf[k] || 0;
    if (!e || a >= e.length) { k--; continue; }
    const q = e[a]; kopf[k] = a + 1; const x = q % w; let hoch = k;
    for (const u of [x ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) if (u >= 0 && u < n && m[u] && !zone[u]) { zone[u] = zone[q]; hoch = Math.max(hoch, rein(u)); }
    k = hoch;
  }
  if (!zone[p0]) return m0;
  const aus = new Uint8Array(n); for (let i = 0; i < n; i++) aus[i] = zone[i] === zone[p0] ? 1 : 0;
  return fuellen(aus, p0, w, h).m;
}

// Fläche zu einer Toleranz: füllen, Engstellen < 2·leck kappen, Text schließen (schliessen = Radius)
export function flaeche(B, S, tol, leck, schliessen, mauern) {
  const { w, h } = B, erlaubt = new Uint8Array(w * h);
  for (let i = 0; i < erlaubt.length; i++) erlaubt[i] = S.dist[i] <= tol ? 1 : 0;
  erlaubt[S.start] = 1;
  const voll = fuellen(erlaubt, S.start, w, h).m;
  // Ab hier nur im Rechteck um die Fläche rechnen (kleine Wände: Bruchteil der Zeit)
  const Rd = Math.ceil(schliessen) + 2; let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) if (voll[p]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  x0 = Math.max(0, x0 - Rd); y0 = Math.max(0, y0 - Rd); x1 = Math.min(w - 1, x1 + Rd); y1 = Math.min(h - 1, y1 + Rd);
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1, a = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) a.set(voll.subarray((y + y0) * w + x0, (y + y0) * w + x0 + bw), y * bw);
  const trennen = a => {
    const p = sy * bw + sx;
    if (B.text && mauern.namen) {
      const t = new Uint8Array(bw * bh); for (let y = 0; y < bh; y++) t.set(B.text.subarray((y + y0) * w + x0, (y + y0) * w + x0 + bw), y * bw);
      a = nachNamen(a, t, bw, bh, sx, sy);
    }
    return S.farbe[0] < 35 && a[p] ? mauernWeg(a, bw, bh, sx, sy, mauerDicke(B)) : a;
  };
  const sx = S.start % w - x0, sy = ((S.start / w) | 0) - y0, r = putzen(mauern ? trennen(a) : a, bw, bh, sx, sy, leck, schliessen), m = new Uint8Array(w * h);
  for (let y = 0; y < bh; y++) m.set(r.m.subarray(y * bw, (y + 1) * bw), (y + y0) * w + x0);
  return { m, n: r.n, dick: r.dick };
}

export function putzen(m, w, h, sx, sy, leck, schliessen) {
  let dicke = 0;
  if (leck > 0) {
    const d = abstand(m, 0, w, h), kern = new Uint8Array(w * h);
    for (let i = 0; i < kern.length; i++) { kern[i] = d[i] > leck ? 1 : 0; }
    // Kern, der dem Tipp am nächsten liegt
    let s = -1, bd = 1e9; const R = 40;
    for (let y = Math.max(0, sy - R); y <= Math.min(h - 1, sy + R); y++) for (let x = Math.max(0, sx - R); x <= Math.min(w - 1, sx + R); x++) if (kern[y * w + x]) { const e = Math.hypot(x - sx, y - sy); if (e < bd) { bd = e; s = y * w + x; } }
    if (s >= 0) {
      const k = fuellen(kern, s, w, h).m, dk = abstand(k, 1, w, h);
      for (let i = 0; i < m.length; i++) m[i] = m[i] && dk[i] <= leck + 1 ? 1 : 0;
    }
    for (let i = 0; i < m.length; i++) if (m[i] && d[i] > dicke) dicke = d[i];
  }
  if (schliessen > 0) {
    const d1 = abstand(m, 1, w, h), dick = new Uint8Array(w * h);
    for (let i = 0; i < dick.length; i++) dick[i] = d1[i] <= schliessen ? 1 : 0;
    const d0 = abstand(dick, 0, w, h);
    for (let i = 0; i < m.length; i++) if (d0[i] > schliessen) m[i] = 1;
  }
  return { ...loecherFuellen(m, w, h), dick: dicke };
}

// Äußerer Umriss als Kantenmitten der Randpixel (glättet die Treppen)
export function umriss(m, w, h) {
  const an = (x, y) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x];
  let p = -1, max = 0; const rest = m.slice();   // bei getrennten Teilen die größte
  for (let i = 0; i < rest.length; i++) if (rest[i]) { const k = fuellen(rest, i, w, h); if (k.n > max) { max = k.n; p = i; } for (let j = i; j < rest.length; j++) if (k.m[j]) rest[j] = 0; }
  if (p < 0) return [];
  const x0 = p % w, y0 = (p / w) | 0, D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  let x = x0, y = y0, d = 0; const out = [];
  do {   // Gitterlinien entlang, Fläche rechts
    out.push([x + D[d][0] / 2, y + D[d][1] / 2]);
    x += D[d][0]; y += D[d][1];
    const vorR = [[x, y], [x - 1, y], [x - 1, y - 1], [x, y - 1]][d], vorL = [[x, y - 1], [x, y], [x - 1, y], [x - 1, y - 1]][d];
    if (!an(...vorR)) d = (d + 1) % 4; else if (an(...vorL)) d = (d + 3) % 4;
  } while (!(x === x0 && y === y0 && d === 0) && out.length < 4 * w * h);
  return out;
}

export function vereinfachen(c, eps) {
  const n = c.length; if (n < 4) return c.map((_, i) => i);
  const fern = a => { let b = 0, m = -1; for (let i = 0; i < n; i++) { const e = (c[i][0] - c[a][0]) ** 2 + (c[i][1] - c[a][1]) ** 2; if (e > m) { m = e; b = i; } } return b; };
  const a = fern(0), b = fern(a), keep = new Set([a, b]), P = i => c[i % n], st = [[a, b > a ? b : b + n], [b, a > b ? a : a + n]];
  while (st.length) {
    const [i, j] = st.pop(), [ax, ay] = P(i), dx = P(j)[0] - ax, dy = P(j)[1] - ay, L = dx * dx + dy * dy || 1; let m = 0, k = -1;
    for (let q = i + 1; q < j; q++) {
      const [px, py] = P(q), t = Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / L)), e = Math.hypot(px - ax - t * dx, py - ay - t * dy);
      if (e > m) { m = e; k = q; }
    }
    if (m > eps) { keep.add(k % n); st.push([i, k], [k, j]); }
  }
  return [...keep].sort((p, q) => p - q);
}

// Jede Kante als Ausgleichsgerade durch ihre Randpunkte, Ecke = Schnittpunkt der Nachbargeraden
export function einpassen(c, idx, eps) {
  const n = c.length, k = idx.length; if (k < 3) return idx.map(i => c[i]);
  const G = idx.map((a, i) => {
    let b = idx[(i + 1) % k]; if (b <= a) b += n;
    const len = b - a, r = Math.floor(len * 0.12), pts = []; for (let q = a + r; q <= b - r; q++) pts.push(c[q % n]);
    if (pts.length < 6) return null;
    let mx = 0, my = 0; pts.forEach(p => { mx += p[0]; my += p[1]; }); mx /= pts.length; my /= pts.length;
    let xx = 0, xy = 0, yy = 0; pts.forEach(p => { const u = p[0] - mx, v = p[1] - my; xx += u * u; xy += u * v; yy += v * v; });
    const t = Math.atan2(2 * xy, xx - yy) / 2; return [mx, my, Math.cos(t), Math.sin(t)];
  });
  return idx.map((a, i) => {
    const g = G[(i - 1 + k) % k], q = G[i], p = c[a]; if (!g || !q) return p;
    const det = g[2] * q[3] - g[3] * q[2]; if (Math.abs(det) < 0.12) return p;
    const t = ((q[0] - g[0]) * q[3] - (q[1] - g[1]) * q[2]) / det, s = [g[0] + t * g[2], g[1] + t * g[3]];
    return Math.hypot(s[0] - p[0], s[1] - p[1]) <= Math.max(3, eps * 2.5) ? s : p;
  });
}

export const TOLERANZEN = [5, 7, 9, 12, 15, 18, 22, 27, 33, 40];
export function abstaende(B, S) {
  const { lab, w, h } = B, d = new Float32Array(w * h), [a, b, c] = S.farbe;
  for (let i = 0, k = 0; i < d.length; i++, k += 3) d[i] = Math.sqrt((lab[k] - a) ** 2 + (lab[k + 1] - b) ** 2 + (lab[k + 2] - c) ** 2);
  S.dist = d; return S;
}

// Automatik: Toleranz erhöhen, bis die Fläche sprunghaft wächst (= ausgelaufen); von den stabilen Stufen davor die mittlere
export function automatisch(B, S, leck, schliessen) {
  const reihe = [{ t: TOLERANZEN[0], ...flaeche(B, S, TOLERANZEN[0], leck, schliessen) }];
  for (const t of TOLERANZEN.slice(1)) {
    const v = reihe[reihe.length - 1], n = { t, ...flaeche(B, S, t, leck, schliessen) };
    if (v.t >= 7 && v.n > 150 && n.n > v.n * 1.25 && n.n - v.n > 400) break;
    reihe.push(n);
  }
  const i = reihe.length - 1; let a = i; while (a > 0 && reihe[a - 1].n > reihe[i].n * 0.93) a--;
  return reihe[Math.round((a + i) / 2)];
}

// Maske zu einem Tipp. opt: tol (null = automatisch), leck, schliessen – Längen in Pixeln des Arbeitsbilds
export function maske(B, x, y, opt = {}) {
  const { leck = 2, schliessen = 3, tol = null } = opt, { w, h } = B;
  x = Math.max(0, Math.min(w - 1, Math.round(x))); y = Math.max(0, Math.min(h - 1, Math.round(y)));
  const rechne = S => { abstaende(B, S); return tol == null ? automatisch(B, S, leck, schliessen) : { t: tol, ...flaeche(B, S, tol, leck, schliessen) }; };
  // Tipp auf (zugemalte) Schrift: nur die Farbe zählt, mit der die Buchstaben ringsum zugemalt sind (nicht die Matte daneben)
  let schrift = false;
  if (B.text) for (let j = Math.max(0, y - 4); j <= Math.min(h - 1, y + 4); j++) for (let i = Math.max(0, x - 4); i <= Math.min(w - 1, x + 4); i++) if (B.text[j * w + i]) schrift = true;
  const S0 = saat(B, x, y, schrift ? 14 : 7, null, schrift ? B.gemalt : null), F = { ...rechne(S0), farbe: S0.farbe };
  // Buchstabe getroffen (klein und dünn)? Dann die kleinste Fläche einer Nachbarfarbe nehmen, die den Tipp umschließt
  const fertig = (K, S) => opt.mauern && K.farbe[0] < 35 ? { t: K.t, farbe: K.farbe, ...flaeche(B, abstaende(B, { ...S, farbe: K.farbe }), K.t, leck, schliessen, { namen: opt.namen && K.n < (B.namenBis || w * h * 0.08) }) } : K;
  if (!(schrift && S0.farbe[0] < 35) && (F.n < 1000 || F.n < 2500 && F.dick < 7)) {
    let best = null; 
    for (const f of saat(B, x, y, 26).farben) {
      const S = saat(B, x, y, 26, f), K = { ...rechne(S), farbe: f, S };
      if (K.m[y * w + x] && K.n > F.n * 2 && K.n < w * h * 0.25 && K.dick >= 7 && (!best || K.n < best.n)) best = K;
    }
    if (best) return fertig(best, best.S);
  }
  return fertig(F, S0);
}

// ---------- Passende Bildgröße ----------
// Alle Maße oben sind auf Buchstaben von rund 8–14 Pixeln abgestimmt (ganze Hallenpläne auf 1400 Pixel gebracht). Bei einem eng
// zugeschnittenen Plan sind sie doppelt so groß, die Schrift würde nicht erkannt und Trennlinien gälten als Wand → Bild verkleinern.
export function buchstabenGroesse(text, w, h) {
  const an = text.slice(), g = [];
  for (let s = 0; s < an.length; s++) {
    if (!an[s]) continue;
    const px = [s]; an[s] = 0; let x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (let k = 0; k < px.length; k++) {
      const p = px[k], x = p % w, y = (p / w) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const u of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (u >= 0 && u < an.length && an[u]) { an[u] = 0; px.push(u); }
    }
    if (px.length > 20) g.push(Math.max(x1 - x0, y1 - y0));
  }
  return g.length < 25 ? 0 : g.sort((a, b) => a - b)[g.length >> 1];   // zu wenig Schrift: keine Aussage
}
export function verkleinern(B, s) {   // Mittelwert über die überdeckte Fläche
  const w = Math.round(B.w * s), h = Math.round(B.h * s), lab = new Float32Array(w * h * 3), fx = B.w / w, fy = B.h / h;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const xa = x * fx, xb = Math.min(B.w, xa + fx), ya = y * fy, yb = Math.min(B.h, ya + fy); let L = 0, a = 0, b = 0, n = 0;
    for (let j = ya | 0; j < yb; j++) for (let i = xa | 0; i < xb; i++) {
      const g = (Math.min(xb, i + 1) - Math.max(xa, i)) * (Math.min(yb, j + 1) - Math.max(ya, j)), q = (j * B.w + i) * 3;
      L += B.lab[q] * g; a += B.lab[q + 1] * g; b += B.lab[q + 2] * g; n += g;
    }
    const p = (y * w + x) * 3; lab[p] = L / n; lab[p + 1] = a / n; lab[p + 2] = b / n;
  }
  return { w, h, f: B.f * w / B.w, lab };
}
// Bild + Bild ohne Schrift in passender Größe; mass = Verkleinerung gegenüber dem gelieferten Bild
export function vorbereiten(B) {
  const blank = ohneSchrift(B), gr = buchstabenGroesse(blank.text, B.w, B.h), s = Math.max(700 / Math.max(B.w, B.h), 12 / gr);
  // Bis zu welcher Fläche mehrere Namen = mehrere Wände heißt: hängt an der Schriftgröße, im Ausschnitt ist dieselbe Wand anteilig größer
  const fertig = (bild, blank, gr) => { const g = bild.w * bild.h; blank.namenBis = Math.max(g * 0.08, Math.min(g * 0.3, 1300 * gr * gr)); return { bild, blank, mass: bild.w / B.w }; };
  if (gr < 14.5 || s > 0.9) return fertig(B, blank, gr);
  const bild = verkleinern(B, s);
  return fertig(bild, ohneSchrift(bild), gr * s);
}

// Mit ausgeblendeter Schrift; kommt dabei nur ein kleiner Fleck heraus (Tipp auf Schriftreste), zählt das Originalbild
export function maskeOhneSchrift(B, blank, x, y, opt) {
  const F = maske(blank, x, y, opt); if (F.n > 6000 || F.farbe[0] < 35) return F;
  const O = maske(B, x, y, opt); return O.n > F.n * 2 && O.n < B.w * B.h * 0.1 ? O : F;
}

// Mehrere Tipps = eine Form (Schraffur, Schattierung, Teilflächen); schmale Fugen dazwischen (< 2·fuge) werden überbrückt
export function vereinen(B, masken, fuge = 6) {
  const { w, h } = B; if (masken.length === 1) return masken[0].m;
  const m = new Uint8Array(w * h); masken.forEach(x => { for (let i = 0; i < m.length; i++) if (x.m[i]) m[i] = 1; });
  return putzen(m, w, h, 0, 0, 0, fuge).m;
}

// Dazugenommener Tipp auf einen schmalen Mauerarm: alle Außenmauern hängen zusammen, sonst käme die halbe Halle mit. Genommen wird nur der
// Arm ohne die dicken Wände daran, ein langer nur von der bisherigen Form bis zum Tipp. null = kein schmaler Arm, die normale Fläche gilt.
export const ARM_LANG = 60;
export function mauerArm(B, bisher, F, x, y) {
  const { lab, w, h } = B, erlaubt = new Uint8Array(w * h);
  x = Math.max(0, Math.min(w - 1, Math.round(x))); y = Math.max(0, Math.min(h - 1, Math.round(y)));
  let farbe = F.farbe, tol = F.t;
  if (farbe[0] >= 35) {   // sehr dünne Mauer: ringsum überwiegt der Hintergrund, es zählt der dunkelste Punkt am Tipp (nur ohne Schrift im Bild)
    if (!B.text) return null;
    let b = y * w + x;
    for (let j = Math.max(0, y - 3); j <= Math.min(h - 1, y + 3); j++) for (let i = Math.max(0, x - 3); i <= Math.min(w - 1, x + 3); i++) if (lab[(j * w + i) * 3] < lab[b * 3]) b = j * w + i;
    if (lab[b * 3] >= 25) return null;
    farbe = [lab[b * 3], lab[b * 3 + 1], lab[b * 3 + 2]]; tol = 15;
  }
  const [fa, fb, fc] = farbe;
  for (let i = 0, k = 0; i < erlaubt.length; i++, k += 3) erlaubt[i] = Math.hypot(lab[k] - fa, lab[k + 1] - fb, lab[k + 2] - fc) <= tol ? 1 : 0;
  const naechster = m => { let s = -1, bd = 1e9; for (let j = Math.max(0, y - 12); j <= Math.min(h - 1, y + 12); j++) for (let i = Math.max(0, x - 12); i <= Math.min(w - 1, x + 12); i++) { const e = Math.hypot(i - x, j - y); if (m[j * w + i] && e < bd) { bd = e; s = j * w + i; } } return s; };
  const s0 = naechster(erlaubt); if (s0 < 0) return null;
  const roh = fuellen(erlaubt, s0, w, h).m, d = abstand(roh, 0, w, h), L = mauerDicke(B) + 1.5;
  let q = s0;   // Dicke am Tipp: den Abstand bergauf laufen
  for (let weiter = true; weiter;) {
    weiter = false; const qx = q % w, qy = (q / w) | 0; let b = q;
    for (let j = Math.max(0, qy - 3); j <= Math.min(h - 1, qy + 3); j++) for (let i = Math.max(0, qx - 3); i <= Math.min(w - 1, qx + 3); i++) if (d[j * w + i] > d[b]) b = j * w + i;
    if (b !== q) { q = b; weiter = true; }
  }
  if (d[q] >= L * 1.4) return null;
  const G = Math.max(L, d[q] + 1), kern = new Uint8Array(w * h);
  for (let i = 0; i < kern.length; i++) kern[i] = d[i] > G ? 1 : 0;
  const dk = abstand(kern, 1, w, h), duenn = new Uint8Array(w * h);
  for (let i = 0; i < duenn.length; i++) duenn[i] = roh[i] && dk[i] > G + 1.5 ? 1 : 0;
  const s = duenn[s0] ? s0 : naechster(duenn); if (s < 0) return null;
  const arm = fuellen(duenn, s, w, h).m, db = abstand(bisher, 1, w, h), weg = new Int32Array(w * h), px = [];
  for (let i = 0; i < arm.length; i++) if (arm[i] && db[i] <= 12) { weg[i] = 1; px.push(i); }
  if (!px.length) { weg[s] = 1; px.push(s); }
  for (let k = 0; k < px.length; k++) { const p = px[k], i = p % w; for (const u of [i ? p - 1 : -1, i < w - 1 ? p + 1 : -1, p - w, p + w]) if (u >= 0 && u < arm.length && arm[u] && !weg[u]) { weg[u] = weg[p] + 1; px.push(u); } }
  const bis = weg[px[px.length - 1]] <= ARM_LANG ? 1e9 : weg[s] + 4;
  for (let i = 0; i < arm.length; i++) if (weg[i] > bis || !weg[i]) arm[i] = 0;
  // Neben einer langen Seite der Form läge der Arm überall an: dann zählt nur das Stück am Tipp
  if (bis < 1e9) for (let i = 0; i < arm.length; i++) if (arm[i] && weg[i] === 1 && db[i] > 0 && Math.hypot(i % w - x, ((i / w) | 0) - y) > ARM_LANG + weg[s]) arm[i] = 0;
  return arm;
}

// Tipps der Reihe nach zusammennehmen. Eine Fläche, die die Form nicht berührt, bleibt weg (ein Umriss kann nur eine Form sein;
// sonst bliebe die größere übrig und die bisherige verschwände), ebenso eine, die fast die ganze Halle wäre (gross). weg = Nummern der weggelassenen Tipps
export function zusammen(B, teile) {   // teile: [{ F, x, y, mauern, bild }], bild = Bild, auf dem die Fläche gerechnet wurde
  const { w, h } = B, weg = []; let m = teile[0].F.m, gross = false;
  teile.slice(1).forEach((t, i) => {
    const neu = t.mauern && mauerArm(t.bild, m, t.F, t.x, t.y) || t.F.m;
    let n = 0; for (let k = 0; k < neu.length; k++) n += neu[k] ? 1 : 0;
    let alt = 0; for (let k = 0; k < m.length; k++) alt += m[k] ? 1 : 0;
    if (n > alt * 10 && n > w * h * 0.12) { weg.push(i + 1); gross = true; return; }   // in den Hintergrund ausgelaufen
    const start = m.indexOf(1);
    for (const fuge of [6, 12]) {
      const v = vereinen(B, [{ m }, { m: neu }], fuge), f = fuellen(v, start, w, h).m;
      let drin = 0; for (let k = 0; k < f.length; k++) if (f[k] && neu[k]) drin++;
      if (n && drin > n * 0.5) { m = f; return; }
    }
    weg.push(i + 1);
  });
  return { m, weg, gross };
}

// Maske → Ecken. Unscharfe, hochgerechnete Pläne (B.f groß) brauchen etwas mehr Glättung
export function ecken(B, m, genau = 1) {
  const eps = Math.min(4, Math.max(2, 1.2 + 0.6 * B.f)) * genau, c = umriss(m, B.w, B.h);
  return einpassen(c, vereinfachen(c, eps), eps);
}

export function zauberstab(B, x, y, opt = {}) {
  const F = opt.blank ? maskeOhneSchrift(B, opt.blank, x, y, opt) : maske(B, x, y, opt);
  return { punkte: ecken(B, F.m, opt.genau), tol: F.t, anteil: F.n / (B.w * B.h) };
}

// ---------- Worker ----------
let BILD = null, BLANK = null, MASS = 1; const speicher = new Map();   // Masken der letzten Tipps: beim Regler „Weniger Ecken“ nicht neu rechnen
function gemerkt(t) {
  const k = JSON.stringify(t); let m = speicher.get(k);
  if (!m) { const o = { tol: t.tol, leck: t.leck, mauern: t.mauern, namen: t.mauern && t.art !== 'mat' }; m = t.schrift ? maskeOhneSchrift(BILD, BLANK, t.x * MASS, t.y * MASS, o) : maske(BILD, t.x * MASS, t.y * MASS, o); if (speicher.size > 15) speicher.delete(speicher.keys().next().value); speicher.set(k, m); }
  return m;
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data: d }) => {
    if (d.typ === 'bild') { const V = vorbereiten({ w: d.w, h: d.h, f: d.f, lab: labBild(new Uint8ClampedArray(d.rgba), d.w * d.h) }); BILD = V.bild; BLANK = V.blank; MASS = V.mass; speicher.clear(); return; }
    let punkte = [], weg = [], gross = false;
    try {
      const Z = zusammen(BILD, d.tipps.map(t => ({ F: gemerkt(t), x: t.x * MASS, y: t.y * MASS, mauern: t.mauern, bild: t.schrift ? BLANK : BILD })));
      weg = Z.weg; gross = Z.gross; punkte = ecken(BILD, Z.m, d.genau).map(q => [q[0] / MASS, q[1] / MASS]);
    } catch (err) { console.warn('Zauberstab:', err); }
    self.postMessage({ id: d.id, punkte, weg, gross });
  };
}
