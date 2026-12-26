/* Boulderlytics – Lupe im Baumodus: zeigt vergrößert, was der Finger beim Zeichnen und Verschieben von Ecken verdeckt.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './karte-bau.js'; // Ladereihenfolge: dieses Modul läuft direkt nach karte-bau.js
import { DEFAULT_SECTOR_FILL, builderActive, builderLayout, builderShowPlan, mapStageSize, mapView, mapWin,
  themedFill } from './kern.js';
import { mapEl } from './karte-ansicht.js';
import { statTok } from './statistik-basis.js';
// ---------- Ende Importe ----------

// Eigene Canvas am <body> (nicht in der gezoomten Karte), damit sie auf jeder Zoomstufe scharf bleibt.
// Gezeichnet wird höchstens einmal je Bild; Farben werden je Geste nur einmal gelesen.
export const LUPE_D = 136, LUPE_ZOOM = 2.2, LUPE_HALTEN_MS = 180;
export const LUPE = { el: null, stand: null, bild: 0, timer: null, farben: null };

export function lupeElement() {
  if (LUPE.el) return LUPE.el;
  const c = document.createElement('canvas');
  c.id = 'bld-lupe';
  c.setAttribute('aria-hidden', 'true');
  c.style.cssText = `position:fixed;left:0;top:0;width:${LUPE_D}px;height:${LUPE_D}px;border-radius:9999px;pointer-events:none;z-index:70;display:none;box-shadow:0 6px 22px rgba(0,0,0,.55);`;
  document.body.appendChild(c);
  return LUPE.el = c;
}

// Finger bleibt liegen, ohne sich zu bewegen: Lupe nach kurzer Zeit zeigen (kurzes Antippen lässt sie nicht aufblitzen)
export function lupeNachHalten(fn) {
  clearTimeout(LUPE.timer);
  LUPE.timer = setTimeout(fn, LUPE_HALTEN_MS);
}

// cx/cy = Finger auf dem Bildschirm, pt = Zielpunkt in Karten-Prozent (snap = woran er eingerastet ist), aktiv = Linienzug der Form
export function lupeZeigen(cx, cy, pt, aktiv, geschlossen) {
  LUPE.stand = { cx, cy, pt, aktiv, geschlossen };
  if (!LUPE.farben) {
    LUPE.farben = { grund: statTok('--s-900'), rand: statTok('--s-500'), akzent: statTok('--ac-500'), hell: document.documentElement.getAttribute('data-theme') === 'light' };
  }
  if (!LUPE.bild) LUPE.bild = requestAnimationFrame(() => { LUPE.bild = 0; lupeZeichnen(); });
}

export function lupeWeg() {
  clearTimeout(LUPE.timer);
  if (LUPE.bild) { cancelAnimationFrame(LUPE.bild); LUPE.bild = 0; }
  LUPE.stand = null;
  LUPE.farben = null;
  if (LUPE.el) LUPE.el.style.display = 'none';
}

// Über dem Finger; am oberen Rand daneben, damit die Hand sie nicht verdeckt
export function lupePlatz(cx, cy) {
  const vw = document.documentElement.clientWidth, rand = 8, abstand = 44;
  let x = cx - LUPE_D / 2, y = cy - abstand - LUPE_D;
  if (y < rand) {
    y = rand;
    x = cx > vw / 2 ? cx - abstand - LUPE_D : cx + abstand;
  }
  return { x: Math.min(Math.max(x, rand), vw - LUPE_D - rand), y };
}

export function lupeZeichnen() {
  const S = LUPE.stand;
  if (!S || !builderActive || !builderLayout) return;
  const el = lupeElement(), F = LUPE.farben, dpr = Math.min(window.devicePixelRatio || 1, 3), px = Math.round(LUPE_D * dpr);
  if (el.width !== px) { el.width = px; el.height = px; }
  const g = el.getContext('2d'), R = LUPE_D / 2;
  const z = mapView.k * mapWin.s * LUPE_ZOOM, W = mapStageSize.w * z, H = mapStageSize.h * z;
  const ox = R - S.pt.x / 100 * W, oy = R - S.pt.y / 100 * H;   // linke obere Kartenecke in der Lupe

  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = F.grund;
  g.fillRect(0, 0, LUPE_D, LUPE_D);

  // Plan wie auf der Karte eingepasst (object-fit: contain), aber kräftiger als dort
  const img = mapEl('map-img-display');
  if (builderShowPlan && img && !img.classList.contains('hidden') && img.complete && img.naturalWidth) {
    const f = Math.min(W / img.naturalWidth, H / img.naturalHeight), iw = img.naturalWidth * f, ih = img.naturalHeight * f;
    g.globalAlpha = 0.85;
    g.drawImage(img, ox + (W - iw) / 2, oy + (H - ih) / 2, iw, ih);
    g.globalAlpha = 1;
  }

  const zug = (pts, zu) => {
    g.beginPath();
    pts.forEach((p, i) => { const x = ox + p[0] / 100 * W, y = oy + p[1] / 100 * H; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    if (zu) g.closePath();
  };
  g.lineJoin = g.lineCap = 'round';
  [...builderLayout.mats, ...builderLayout.sectors].forEach(p => {
    if (p.points === S.aktiv) return;
    zug(p.points, true);
    g.globalAlpha = 0.25; g.fillStyle = themedFill(p.fill || DEFAULT_SECTOR_FILL); g.fill();
    g.globalAlpha = 1; g.strokeStyle = F.rand; g.lineWidth = 1.5; g.stroke();
  });
  if (S.aktiv && S.aktiv.length) {
    zug(S.aktiv, S.geschlossen);
    g.strokeStyle = F.akzent; g.lineWidth = 2; g.stroke();
  }

  // Fadenkreuz mit freier Mitte; eingerastet = gefüllter Ring in der Akzentfarbe
  const kreuz = (farbe, breite) => {
    g.strokeStyle = farbe; g.lineWidth = breite;
    g.beginPath();
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([a, b]) => { g.moveTo(R + a * 6, R + b * 6); g.lineTo(R + a * 20, R + b * 20); });
    g.stroke();
  };
  kreuz('rgba(0,0,0,.65)', 3.5);
  kreuz('#fff', 1.5);
  if (S.pt.snap) {
    g.beginPath(); g.arc(R, R, 6, 0, Math.PI * 2);
    g.strokeStyle = 'rgba(0,0,0,.65)'; g.lineWidth = 5; g.stroke();
    g.strokeStyle = F.akzent; g.lineWidth = 3; g.stroke();
  }
  g.beginPath(); g.arc(R, R, R - 1.5, 0, Math.PI * 2);
  g.strokeStyle = S.pt.snap ? F.akzent : F.hell ? '#475569' : '#e2e8f0'; g.lineWidth = 3; g.stroke();

  const p = lupePlatz(S.cx, S.cy);
  el.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
  el.style.display = 'block';
}
