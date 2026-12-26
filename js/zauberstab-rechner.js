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
export function saat(B, x, y, r, nurFarbe) {
  const { lab, w, h } = B, topf = new Map();
  const jeder = fn => { for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) fn(j * w + i, Math.hypot(i - x, j - y)); };
  jeder((p, d) => {
    if (d > r) return;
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
export function schriftMaske(B, r = 5, weich = null) {   // weich: bekommt 1 für blasse Ränder dünner Striche, 2 für Trennlinien (schützen)
  const { lab, w, h } = B, n = w * h, hell = new Float32Array(n), text = new Uint8Array(n);
  for (let i = 0; i < n; i++) hell[i] = lab[i * 3];
  for (const dunkel of [true, false]) {   // dunkle Schrift auf hellem Grund, dann umgekehrt
    const g = fenster(fenster(hell, w, h, r, dunkel), w, h, r, !dunkel), an = new Uint8Array(n), teile = [];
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
      teile.push({ insel: hi - lo < 10 && hi >= lo, px, x: (x0 + x1) / 2, y: (y0 + y1) / 2, gr, wirr: px.length / (Math.max(1, 2 * dm - 1) * dia) });
    }
    const klein = teile.filter(t => t.gr <= 45);
    teile.forEach(t => {
      const nah = klein.filter(u => u !== t && Math.hypot(u.x - t.x, u.y - t.y) < Math.max(t.gr, u.gr) * 1.7 + 4 && u.gr > t.gr * 0.45 && u.gr < t.gr * 2.2).length;
      t.text = t.insel || (t.gr <= 45 ? nah >= 2 || nah && t.wirr > 1.3 : t.wirr > 2.2);
    });
    if (weich) for (let i = 0; i < n; i++) if (g[i] > 7 && !weich[i]) weich[i] = 1;
    const sicher = teile.filter(t => t.text);
    teile.forEach(t => {   // i-Punkte, Bindestriche, einzelne Buchstaben neben erkannter Schrift
      if (t.text || t.gr <= 20 && sicher.some(u => Math.hypot(u.x - t.x, u.y - t.y) < u.gr * 0.6 + 12)) t.px.forEach(p => { text[p] = 1; });
      else if (weich && t.gr > 30 && t.wirr < 1.2) t.px.forEach(p => { weich[p] = 2; });
    });
  }
  return text;
}

// Bild ohne Schrift: Buchstaben (+ weicher Rand) von außen her mit der Farbe daneben zumalen
export function ohneSchrift(B) {
  const { w, h } = B, n = w * h, weich = new Uint8Array(n), d = abstand(schriftMaske(B, 5, weich), 1, w, h), lab = B.lab.slice(), offen = new Uint8Array(n);
  for (let i = 0; i < n; i++) offen[i] = d[i] < 1 || weich[i] !== 2 && d[i] <= (weich[i] ? 4.5 : 2.5) ? 1 : 0;
  const reihe = []; for (let i = 0; i < n; i++) if (!offen[i]) { const x = i % w; if (x && offen[i - 1] || x < w - 1 && offen[i + 1] || offen[i - w] || offen[i + w]) reihe.push(i); }
  for (let k = 0; k < reihe.length; k++) {
    const p = reihe[k], x = p % w;
    for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < n && offen[q]) { offen[q] = 0; for (let c = 0; c < 3; c++) lab[q * 3 + c] = lab[p * 3 + c]; reihe.push(q); }
  }
  return { ...B, lab };
}

// ---------- Mauern abtrennen ----------
// Wand und Außenmauer in derselben Farbe: lange, dünne Streifen fallen weg, Ecken und kurze Spitzen der Wand bleiben
export function mauernWeg(m, w, h, sx, sy) {
  let p = sy * w + sx;
  for (const L of [4, 7, 11]) {
    const d = abstand(m, 0, w, h); let dick = 0;   // Dicke der Wand am Tipp: den Abstand bergauf laufen
    for (let q = p, weiter = true; weiter;) { weiter = false; dick = d[q]; const x = q % w, y = (q / w) | 0; let b = q;
      for (let j = Math.max(0, y - 3); j <= Math.min(h - 1, y + 3); j++) for (let i = Math.max(0, x - 3); i <= Math.min(w - 1, x + 3); i++) if (d[j * w + i] > d[b]) b = j * w + i;
      if (b !== q) { q = b; weiter = true; } }
    if (L > dick * 0.6) break;
    const kern = new Uint8Array(m.length); for (let i = 0; i < m.length; i++) kern[i] = d[i] > L ? 1 : 0;
    const dk = abstand(kern, 1, w, h), rest = new Uint8Array(m.length); let weg = 0;
    for (let i = 0; i < m.length; i++) rest[i] = m[i] && dk[i] > L + 1.5 ? 1 : 0;
    const frei = m.slice();
    for (let s = 0; s < rest.length; s++) {
      if (rest[s] !== 1) continue;
      const px = [s]; rest[s] = 2; let dm = 1;
      for (let k = 0; k < px.length; k++) { const q = px[k], x = q % w; if (d[q] > dm) dm = d[q]; for (const u of [x ? q - 1 : -1, x < w - 1 ? q + 1 : -1, q - w, q + w]) if (u >= 0 && rest[u] === 1) { rest[u] = 2; px.push(u); } }
      if (px.length > 6 * (2 * dm) ** 2) { px.forEach(q => { frei[q] = 0; }); weg += px.length; }
    }
    if (!weg || !frei[p]) continue;
    m = fuellen(frei, p, w, h).m;
  }
  return m;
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
  const sx = S.start % w - x0, sy = ((S.start / w) | 0) - y0, r = putzen(mauern ? mauernWeg(a, bw, bh, sx, sy) : a, bw, bh, sx, sy, leck, schliessen), m = new Uint8Array(w * h);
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
  const S0 = saat(B, x, y, 7), F = { ...rechne(S0), farbe: S0.farbe };
  // Buchstabe getroffen (klein und dünn)? Dann die kleinste Fläche einer Nachbarfarbe nehmen, die den Tipp umschließt
  const fertig = (K, S) => opt.mauern && K.farbe[0] < 35 ? { t: K.t, farbe: K.farbe, ...flaeche(B, abstaende(B, { ...S, farbe: K.farbe }), K.t, leck, schliessen, true) } : K;
  if (F.n < 1000 || F.n < 2500 && F.dick < 7) {
    let best = null; 
    for (const f of saat(B, x, y, 26).farben) {
      const S = saat(B, x, y, 26, f), K = { ...rechne(S), farbe: f, S };
      if (K.m[y * w + x] && K.n > F.n * 2 && K.n < w * h * 0.25 && K.dick >= 7 && (!best || K.n < best.n)) best = K;
    }
    if (best) return fertig(best, best.S);
  }
  return fertig(F, S0);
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
let BILD = null, BLANK = null; const speicher = new Map();   // Masken der letzten Tipps: beim Regler „Weniger Ecken“ nicht neu rechnen
function gemerkt(t) {
  const k = JSON.stringify(t); let m = speicher.get(k);
  if (!m) { const o = { tol: t.tol, leck: t.leck, mauern: t.mauern }; m = t.schrift ? maskeOhneSchrift(BILD, BLANK ||= ohneSchrift(BILD), t.x, t.y, o) : maske(BILD, t.x, t.y, o); if (speicher.size > 15) speicher.delete(speicher.keys().next().value); speicher.set(k, m); }
  return m;
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = ({ data: d }) => {
    if (d.typ === 'bild') { BILD = { w: d.w, h: d.h, f: d.f, lab: labBild(new Uint8ClampedArray(d.rgba), d.w * d.h) }; BLANK = null; speicher.clear(); return; }
    let punkte = [];
    try { punkte = ecken(BILD, vereinen(BILD, d.tipps.map(gemerkt)), d.genau); } catch (err) { console.warn('Zauberstab:', err); }
    self.postMessage({ id: d.id, punkte });
  };
}
