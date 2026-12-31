// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './trophaeen.js'; // Ladereihenfolge: dieses Modul läuft direkt nach trophaeen.js
// ---------- Ende Importe ----------
// Boulderlytics – Roboter zeichnen (24.12.2026): Profil-Roboter (Social Tab, Profilbilder) und die Figur Robo (js/robo.js).
// Bewusst Maschine statt Mensch: Visiere/Linsen statt Augen, keine Nieten am Kinn, gerader Rumpf (Entwurf docs/entwuerfe/robo-3.html).
// Gespeichert sind weiterhin nur fünf Zahlen [Farbton 0–359, 4 × 0–2] (social_settings.robot, Prüfregel in der Datenbank). Der Farbton
// bleibt genau erhalten, alle Teile werden aus den fünf Zahlen berechnet. Farbton 0 = Stahl, 1 = Anthrazit.

// Farben: Fläche, Schattenseite, Glanz, Hintergrund, Leuchtfarbe
export const RB_STAHL = ['#c9ccd3', '#8f939d', '#ffffff', '#34363c'], RB_ANTHRAZIT = ['#4b5059', '#30343b', '#8d94a1', '#26282d'];
export function rbFarben(h) {
  if (h === 0) return RB_STAHL;
  if (h === 1) return RB_ANTHRAZIT;
  const l = h > 40 && h < 190 ? 46 : h > 215 && h < 290 ? 64 : 57;   // Gelb/Grün wirken heller, Blau/Violett dunkler
  return [`hsl(${h} 58% ${l}%)`, `hsl(${h} 52% ${l - 18}%)`, `hsl(${h} 75% 82%)`, `hsl(${h} 35% 18%)`, h > 95 && h < 190 ? '#ffd166' : ''];
}
export const RB_K='#1a191c',RB_O='stroke="'+RB_K+'" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"',RB_O2='stroke="'+RB_K+'" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"';
export const rbWelle=l=>'<rect x="74" y="99" width="28" height="11" rx="5" fill="#131316" '+RB_O2+'/><path class="rb-led" d="M78 104.500h4l2-3 4 6 4-6 3 3h4" stroke="'+l+'" stroke-width="1.900" fill="none" stroke-linejoin="round"/>';
export const RB_KOPF=[{f:'M58 60q0-10 10-10h54v70H72q-14 0-14-14z',s:'M122 50l13 5q6 3 6 9v39q0 8-6 11l-13 6z',L:58,R:141,y:69},
{f:'M60 56v48q0 13 13 15 25 4 50 0 13-2 13-15V56q-38-14-76 0z',s:'M116 49q12 2 20 7v48q0 13-13 15l-7 1z',L:60,R:136,y:69},
{f:'M60 106V84q0-40 38-40 40 0 40 40v22q0 13-14 15-25 3-50 0-14-2-14-15z',s:'M114 47q24 8 24 37v22q0 13-14 15l-9 1q7-38-1-75z',L:62,R:137,y:71},
{f:'M55 78q0-31 44-31t44 31v14q0 30-44 30T55 92z',s:'M119 49q24 6 24 29v14q0 23-27 29 11-36 3-72z',L:57,R:142,y:69},
{f:'M48 72q0-18 18-18h64q18 0 18 18v28q0 18-18 18H66q-18 0-18-18z',s:'M124 54h6q18 0 18 18v28q0 18-18 18h-6z',L:50,R:147,y:68}].map(k=>({...k,n:[[k.R-7,77],[k.R-7,105]]}));
export const RB_MUND=[l=>'<path d="M79 104h18" stroke="'+RB_K+'" stroke-width="3.200" stroke-linecap="round"/>',
l=>'<rect x="75" y="100" width="26" height="9" rx="4.500" fill="#131316"/><path d="M81.500 102.500v4M88 102.500v4M94.500 102.500v4" stroke="#9a9ca5" stroke-width="2" stroke-linecap="round"/>',
l=>'<rect x="80" y="102" width="16" height="5" rx="2.500" fill="#131316"/>',
l=>'<rect x="76" y="100.500" width="24" height="7" rx="3.500" fill="#131316"/><rect class="rb-led" x="80" y="103" width="16" height="2" rx="1" fill="'+l+'"/>',
rbWelle];
export const RB_AUGE=[l=>'<rect x="61" y="80" width="54" height="14" rx="7" fill="#131316" '+RB_O2+'/><rect class="rb-led" x="69" y="85.500" width="38" height="3.600" rx="1.800" fill="'+l+'"/>',
l=>[75,101].map(x=>'<circle cx="'+x+'" cy="87" r="10" fill="#3a3b41" '+RB_O2+'/><circle cx="'+x+'" cy="87" r="6" fill="#131316"/><circle class="rb-led" cx="'+x+'" cy="87" r="2.300" fill="'+l+'"/>').join(''),
l=>'<path d="M62 84q0-6 7-6h38q8 0 8 7 0 11-11 11H72q-10 0-10-12z" fill="#7cc4e8" '+RB_O2+'/><path d="M73 81l-5 11M81 81l-6 13" stroke="#e8f7ff" stroke-width="3" stroke-linecap="round"/>',
l=>'<rect x="60" y="78" width="56" height="18" rx="4" fill="#131316" '+RB_O2+'/><g class="rb-led" fill="'+l+'"><rect x="71" y="83.500" width="8" height="7" rx="1"/><rect x="97" y="83.500" width="8" height="7" rx="1"/></g>',
l=>'<rect x="60" y="80" width="56" height="13" rx="3" fill="#131316" '+RB_O2+'/><g class="rb-led" fill="'+l+'">'+[69,78.500,88,97.500,107].map((x,i)=>'<circle cx="'+x+'" cy="86.500" r="2.300" opacity="'+[.35,.7,1,.7,.35][i]+'"/>').join('')+'</g>',
// 5: schläft
l=>'<rect x="60" y="78" width="56" height="18" rx="7" fill="#131316" '+RB_O2+'/><path d="M68 85q7 7 14 0M94 85q7 7 14 0" stroke="'+l+'" stroke-width="3.4" stroke-linecap="round" fill="none" opacity=".85"/>'];
export const rbBand=(L,R,y,h,f)=>{const m=(L+R)/2;return '<path d="M'+(L-4)+' '+(y-h)+'Q'+m+' '+(y-h+9)+' '+(R+4)+' '+(y-h)+'V'+y+'Q'+m+' '+(y+9)+' '+(L-4)+' '+y+'z" fill="'+f+'" '+RB_O+'/>'};
export const RB_STOFF=[['#c2553d','#96402d'],['#34506e','#243a52'],['#d8b25a','#aa8739'],['#4c5a45','#364131'],['#77323f','#58232e']];
// flache Klettermütze: eng anliegend, breiter gerippter Umschlag, Stoffetikett, kein Bommel
export const rbMuetze=(k,s)=>{const {L,R,y}=k,m=(L+R)/2,[f,g]=RB_STOFF[s];let r='';for(let i=1;i<9;i++){const x=L-4+(R-L+8)*i/9,b=4.500*(1-Math.pow((x-m)/((R-L)/2+4),2));r+='M'+x.toFixed(1)+' '+(y-14+b).toFixed(1)+'v9'}
return '<path d="M'+(L-1)+' '+(y-14)+'C'+(L-2)+' '+(y-42)+' '+(L+16)+' '+(y-46)+' '+m+' '+(y-46)+'C'+(R-12)+' '+(y-46)+' '+(R+3)+' '+(y-40)+' '+(R+1)+' '+(y-14)+'z" fill="'+f+'" '+RB_O+'/><path d="M'+(m-14)+' '+(y-41)+'q-9 9-10 26M'+(m+4)+' '+(y-43)+'q2 12 1 30M'+(m+20)+' '+(y-41)+'q9 9 9 25" stroke="'+g+'" stroke-width="3" fill="none" stroke-linecap="round"/>'+rbBand(L,R,y,18,f)+'<path d="'+r+'" stroke="'+g+'" stroke-width="2.600" stroke-linecap="round"/><rect x="'+(m-19)+'" y="'+(y-9)+'" width="13" height="9" rx="1.500" fill="#efe6d2" stroke="'+RB_K+'" stroke-width="2"/>'};
export const rbStirn=(k,s)=>{const {L,R,y}=k,m=(L+R)/2,[f,g]=RB_STOFF[s];return '<path d="M'+(R+2)+' '+(y-6)+'l19 5-4 6-14-5zM'+(R+2)+' '+(y-5)+'l12 17-7 2-8-15z" fill="'+g+'" '+RB_O+'/>'+rbBand(L,R,y,12,f)+'<path d="M'+(L-1)+' '+(y-5)+'Q'+m+' '+(y+4)+' '+(R+1)+' '+(y-5)+'" stroke="#efe6d2" stroke-width="3" fill="none"/>'};
export const rbHelm=(k,s)=>{const {L,R,y}=k,m=(L+R)/2,f=['#e9e9ec','#e0a92e','#d9604f','#4a90d9','#2fbf8a'][s],g=['#b5b6bd','#a87815','#9c3f33','#2f659f','#1c8560'][s];return '<path d="M'+(L+4)+' '+(y-6)+'l6 48M'+(R-6)+' '+(y-6)+'l-9 48" stroke="'+RB_K+'" stroke-width="4" stroke-linecap="round"/><path d="M'+(L-6)+' '+(y-3)+'C'+(L-7)+' '+(y-45)+' '+(m-24)+' '+(y-50)+' '+m+' '+(y-50)+'S'+(R+9)+' '+(y-42)+' '+(R+8)+' '+(y-3)+'Q'+m+' '+(y+9)+' '+(L-6)+' '+(y-3)+'z" fill="'+f+'" '+RB_O+'/><path d="M'+(R-17)+' '+(y-37)+'q14 10 17 31-7 3-14 4 5-19-3-35z" fill="'+g+'"/><path d="M'+(m-24)+' '+(y-34)+'l-5 14M'+(m-7)+' '+(y-37)+'l-2 15M'+(m+10)+' '+(y-37)+'l2 15" stroke="'+RB_K+'" stroke-width="6" stroke-linecap="round"/><path d="M'+(L-1)+' '+(y-9)+'Q'+m+' '+(y+2)+' '+(R+3)+' '+(y-9)+'" stroke="'+g+'" stroke-width="3" fill="none"/>'};
export const rbLampe=(k,s)=>{const {L,R,y}=k,m=(L+R)/2;return rbBand(L,R,y,9,'#3a3c43')+'<rect x="'+(m-22)+'" y="'+(y-14)+'" width="25" height="19" rx="5" fill="#d8d9dd" '+RB_O+'/><circle cx="'+(m-10)+'" cy="'+(y-4.500)+'" r="5.500" fill="#fff2b0" '+RB_O2+'/>'};
export const rbAntenne=(k,s,c)=>{const m=(k.L+k.R)/2;return '<path d="M'+m+' 50V24" '+RB_O+'/><circle cx="'+m+'" cy="22" r="5" fill="#d9604f" '+RB_O2+'/><path d="M'+(m-10)+' 50q10-10 20 0z" fill="'+c[1]+'" '+RB_O+'/>'};
export const RB_HUT=[rbMuetze,rbStirn,rbHelm,rbLampe,rbAntenne,()=>''];
export function rbKopf([c,k,a,m,h,s]){const q=RB_KOPF[k],l=c[4]||'#5ff0bd';
return '<g>'+(h===4?rbAntenne(q,s,c):'')+'<path d="'+q.f+'" fill="'+c[0]+'" '+RB_O+'/><path d="'+q.s+'" fill="'+c[1]+'"/><path d="'+q.f+'" fill="none" '+RB_O+'/>'+(k===0?'<path d="'+q.s+'" fill="'+c[1]+'" '+RB_O+'/>':'')+'<circle cx="'+(q.R-7)+'" cy="91" r="7" fill="#6d7079" '+RB_O2+'/><circle cx="'+(q.R-7)+'" cy="91" r="2" fill="'+RB_K+'"/>'+(h>3?'<path d="M'+(q.L+10)+' 70q1-8 8-10" stroke="'+c[2]+'" stroke-width="4" stroke-linecap="round" fill="none"/>':'')+'<g fill="'+RB_K+'">'+q.n.map(p=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="1.700"/>').join('')+'</g>'+RB_AUGE[a](l)+'<g class="rb-mund">'+RB_MUND[m](l)+'</g>'+(h===4?'':RB_HUT[h](q,s,c))+'</g>'}
export const rbHals='<path d="M88 114h21v36H88z" fill="#6d7079" '+RB_O+'/><path d="M102 116h7v36h-7z" fill="#4c4e56"/><path d="M87 128h23M87 137h23" stroke="'+RB_K+'" stroke-width="3"/>';
export const RB_LEIB=[c=>'<rect x="70" y="168" width="34" height="28" rx="7" fill="'+c[1]+'" '+RB_O2+'/><path d="M77 177h20M77 185h12" stroke="'+RB_K+'" stroke-width="3" stroke-linecap="round"/>',
c=>'<path d="M61 165q28 10 62 48" stroke="'+RB_K+'" stroke-width="17" fill="none"/><path d="M61 165q28 10 62 48" stroke="#e08443" stroke-width="10" fill="none"/><path d="M61 165q28 10 62 48" stroke="#fbe3b5" stroke-width="10" stroke-dasharray="3 9" fill="none"/>',
c=>'<path d="M72 153l5 50M121 152l-4 50" stroke="'+RB_K+'" stroke-width="13"/><path d="M72 153l5 50M121 152l-4 50" stroke="#3a3c43" stroke-width="7"/><path d="M75 181h43" stroke="'+RB_K+'" stroke-width="9"/><path d="M75 181h43" stroke="#565963" stroke-width="4"/>'];
// ---- Robo, ganze Figur: kleiner Kopf, breite Schultern, lange Glieder ----
export const rbGlied=(d,w=11)=>'<path d="'+d+'" stroke="'+RB_K+'" stroke-width="'+(w+7)+'" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path d="'+d+'" stroke="#81848e" stroke-width="'+w+'" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
export const rbGelenk=(x,y,r,f)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+f+'" '+RB_O+'/><circle cx="'+x+'" cy="'+y+'" r="2.200" fill="'+RB_K+'"/>';
export const rbHand=(x,y,w,f)=>'<g transform="translate('+x+' '+y+') rotate('+w+')"><path d="M-7 1v-7q0-5-4-9M7 1v-7q0-5 4-9M0 0v-13" stroke="'+RB_K+'" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M-7 1v-7q0-5-4-9M7 1v-7q0-5 4-9M0 0v-13" stroke="#81848e" stroke-width="4.500" fill="none" stroke-linecap="round"/><rect x="-11" y="-3" width="22" height="13" rx="4" fill="'+f+'" '+RB_O+'/></g>';
// Chalkbag: Stoffbeutel mit hellem Fleecerand, Kordel, Bürste in der Schlaufe
export const rbBag=(f,g)=>'<g><path d="M35 -6l3 40" stroke="'+RB_K+'" stroke-width="9" stroke-linecap="round"/><path d="M35 -4l3 37" stroke="#c99a5b" stroke-width="4" stroke-linecap="round"/><path d="M33 -9l1 9" stroke="'+RB_K+'" stroke-width="11"/><path d="M33 -8l1 7" stroke="#f3efe4" stroke-width="6"/><path d="M4 -12l2 14M25 -12l-2 14" stroke="'+RB_K+'" stroke-width="4"/><path d="M-1 3l3 34q13 8 26 0l3-34z" fill="'+f+'" '+RB_O+'/><path d="M21 6h9l-3 31q-4 3-8 4z" fill="'+g+'"/><path d="M0 19q15 7 29 0" stroke="#efe6d2" stroke-width="4" fill="none"/><path d="M-3 3q0-8 18-8t18 8q0 8-18 8T-3 3z" fill="#f6f2e8" '+RB_O+'/><ellipse cx="15" cy="2.500" rx="11" ry="3.600" fill="#4b4a50"/><path d="M6 3.500q9-5 18 0-9 5-18 0z" fill="#fff"/><path d="M28 30l5 4" '+RB_O2+'/></g>';
export const RB_GRUEN=['#2fbf8a','#1c8560'];
export const RB_RUMPF={f:'M68 121q0-20 20-20h27q20 0 20 20v47q0 14-14 14H82q-14 0-14-14z',s:'M117 101q18 1 18 20v47q0 14-14 14h-6q8-40 2-81z',g:'M75 119q1-9 9-10'};
// ---------- Robo als ganze Figur ----------
// Jede Pose besteht aus denselben Teilen: Rumpf mit Kopf (gebaut um das Becken bei 101/186, dann verschoben und gedreht) und Gliedern
// aus Punkten [Gelenk oben, Ellenbogen/Knie, Hand/Fuß]. Boden bei y = 288. Neue Pose: Eintrag in ROBO_POSEN.
export const rbSchuh = (x, y, w, sp = 1) => `<g transform="translate(${x} ${y}) rotate(${w}) scale(${sp} 1)"><path d="M9-6l1 18h-32q0-11 13-13l5-5z" fill="${RB_GRUEN[0]}" ${RB_O}/><path d="M-23 12h34" stroke="${RB_K}" stroke-width="5" stroke-linecap="round"/></g>`;
export const rbBein = (h, k, f, w, sp) => rbGlied('M' + h + 'L' + k + 'L' + f, 10) + rbGelenk(k[0], k[1], 8, RB_ANTHRAZIT[1]) + rbSchuh(f[0], f[1], w, sp);
export const rbArm = (s, e, h, w, hinten) => rbGlied('M' + s + 'L' + e + 'L' + h, 9) + rbGelenk(e[0], e[1], 7, RB_ANTHRAZIT[1]) + rbHand(h[0], h[1], w, RB_ANTHRAZIT[0]) + rbGelenk(s[0], s[1], 10, RB_ANTHRAZIT[hinten ? 1 : 0]);
export const rbSchatten = (x, b) => `<ellipse cx="${x}" cy="291" rx="${b}" ry="6" fill="#000" opacity=".32"/>`;
export function rbKoerper(dx, dy, w, bag = '', gesicht = [0, 4]) {   // gesicht: [Augen, Mund]
  const c = RB_ANTHRAZIT, q = RB_RUMPF;
  return `<g transform="translate(${dx} ${dy}) rotate(${w} 101 186)"><path d="M93 82h16v24H93z" fill="#6d7079" ${RB_O}/><path d="M92 91h18" stroke="${RB_K}" stroke-width="3"/>`
    + `<path d="M74 168h55v18q0 13-13 13H87q-13 0-13-13z" fill="${c[1]}" ${RB_O}/><path d="${q.f}" fill="${c[0]}" ${RB_O}/><path d="${q.s}" fill="${c[1]}"/><path d="${q.f}" fill="none" ${RB_O}/><path d="${q.g}" stroke="${c[2]}" stroke-width="4" fill="none" stroke-linecap="round"/>`
    + `<rect x="79" y="122" width="34" height="25" rx="8" fill="#131316" ${RB_O2}/><path class="rb-led" d="M85 139l6-6 6 4 10-9" stroke="#5ff0bd" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<path d="M74 176q28 8 55 0" stroke="${RB_K}" stroke-width="10" fill="none"/><path d="M74.500 176q27 8 54 0" stroke="#c99a5b" stroke-width="4.500" fill="none"/>${bag}<g transform="translate(32 0) scale(.72)">${rbKopf([c, 2, ...gesicht, 1, 0])}</g></g>`;
}
export const rbBeutel = (x, y) => `<g transform="translate(${x} ${y})">${rbBag(...RB_GRUEN)}</g>`;
// Freistehendes Gestell mit Holz-Hangboard
export const rbBoard = () => {
  const p = 'M22 284V-14M180 284V-14M6 286h32M164 286h32M22-10h158', holz = (x, w) => `<rect x="${x}" y="6" width="${w}" height="8" rx="4" fill="#5d3f20"/>`;
  return `<path d="${p}" stroke="${RB_K}" stroke-width="15" fill="none" stroke-linecap="round"/><path d="${p}" stroke="#6d7079" stroke-width="8" fill="none" stroke-linecap="round"/>`
    + `<rect x="32" y="-8" width="138" height="34" rx="8" fill="#c99a5b" ${RB_O}/><path d="M38 20h126" stroke="#a0763f" stroke-width="5" stroke-linecap="round"/>${holz(42, 26)}${holz(88, 26)}${holz(134, 26)}`;
};
// ---------- Handstand als kurze Einlage: aus dem Stand hinein, Beine zum V, zurück, kurz winken, wieder ruhig stehen ----------
// (Nutzer*in 24.12.2026: im Handstand stehen bleiben wirkt unglaubwürdig.) Schlüsselbilder in Bildkoordinaten: Becken (x, y), Drehung w,
// Füße a/b, Hände r/l, r/l = Richtung der Ellenbogen, arm = Armlänge. RB_HS_FOLGE: [Sekunde, Bild].
export const RB_HS_X = 230, RB_HS_BILDER = {
  stand: { x: 101, y: 186, w: 0,   ax: 85,  ay: 276, bx: 118, by: 276, rx: 143, ry: 192, lx: 59,  ly: 192, r: -1, l: 1, arm: 76 },
  wink:  { x: 101, y: 186, w: 0,   ax: 85,  ay: 276, bx: 118, by: 276, rx: 143, ry: 192, lx: 36,  ly: 99, r: -1, l: -1, arm: 76 },
  hoch:  { x: 101, y: 188, w: -6,  ax: 84,  ay: 276, bx: 118, by: 276, rx: 150, ry: 42,  lx: 48,  ly: 48,  r: 1, l: -1, arm: 90 },
  aus:   { x: 125, y: 196, w: 25,  ax: 84,  ay: 276, bx: 165, by: 276, rx: 233, ry: 220, lx: 168, ly: 60,  r: 1, l: -1, arm: 92 },
  hand1: { x: 142, y: 184, w: 75,  ax: 46,  ay: 186, bx: 165, by: 276, rx: RB_HS_X - 37, ry: 270, lx: 266, ly: 180, r: 1, l: -1, arm: 94 },
  hand2: { x: 180, y: 144, w: 120, ax: 136, ay: 42,  bx: 102, by: 204, rx: RB_HS_X - 37, ry: 270, lx: RB_HS_X + 37, ly: 240, r: 1, l: -1, arm: 94 },
  fast:  { x: 217, y: 123, w: 163, ax: 234, ay: 22,  bx: 140, by: 70,  rx: RB_HS_X - 37, ry: 270, lx: RB_HS_X + 37, ly: 270, r: 1, l: -1, arm: 94 },
  zu:    { x: 230, y: 116, w: 180, ax: 247, ay: 18,  bx: 213, by: 18,  rx: RB_HS_X - 37, ry: 270, lx: RB_HS_X + 37, ly: 270, r: 1, l: -1, arm: 94 },
  v:     { x: 230, y: 119, w: 180, ax: 316, ay: 58,  bx: 144, by: 58,  rx: RB_HS_X - 37, ry: 270, lx: RB_HS_X + 37, ly: 270, r: 1, l: -1, arm: 94 }
};
export const RB_HS_FOLGE = [[0, 'stand'], [.3, 'stand'], [.8, 'hoch'], [1.25, 'aus'], [1.6, 'hand1'], [1.9, 'hand2'], [2.2, 'fast'], [2.6, 'zu'], [2.95, 'zu'], [3.6, 'v'], [4.1, 'v'], [4.75, 'zu'], [5, 'zu'],
  [5.35, 'fast'], [5.65, 'hand2'], [5.95, 'hand1'], [6.35, 'aus'], [6.85, 'hoch'], [7.4, 'stand'], [7.8, 'wink'], [8.8, 'wink'], [9.25, 'stand']];
// ---------- Seitstütz als Einlage (Nutzer*in 25.12.2026): in die Hocke, auf den Unterarm, dreimal Hüfte senken und heben, aufstehen, winken ----------
// Schulter und Füße bleiben beim Heben fest, nur die Hüfte wandert. flach = 1: Hand und Schuhe folgen dem Glied (Unterarm am Boden).
export const RB_SS_BILDER = {
  stand: { ...RB_HS_BILDER.stand, flach: 0 },
  wink:  { ...RB_HS_BILDER.wink, flach: 0 },
  hocke: { x: 104, y: 232, w: 35, ax: 82,  ay: 276, bx: 116, by: 276, rx: 206, ry: 264, lx: 92,  ly: 236, r: 1, l: 1, arm: 76, flach: .3 },
  ab:    { x: 108, y: 241, w: 48, ax: 36,  ay: 260, bx: 40,  by: 274, rx: 224, ry: 270, lx: 90,  ly: 216, r: 1, l: 1, arm: 76, flach: 1 },
  oben:  { x: 110, y: 222, w: 68, ax: 24,  ay: 256, bx: 28,  by: 272, rx: 224, ry: 270, lx: 152, ly: 84,  r: 1, l: 1, arm: 76, flach: 1 },
  tief:  { x: 111, y: 246, w: 49, ax: 24,  ay: 256, bx: 28,  by: 272, rx: 224, ry: 270, lx: 92,  ly: 214, r: 1, l: 1, arm: 76, flach: 1 }
};
export const RB_SS_FOLGE = [[0, 'stand'], [.3, 'stand'], [.95, 'hocke'], [1.55, 'ab'], [2.3, 'oben'], [2.7, 'oben'], [3.5, 'tief'], [4.3, 'oben'], [4.6, 'oben'], [5.4, 'tief'], [6.2, 'oben'], [6.5, 'oben'],
  [7.3, 'tief'], [8.1, 'oben'], [8.6, 'oben'], [9.3, 'ab'], [9.9, 'hocke'], [10.55, 'stand'], [10.95, 'wink'], [11.95, 'wink'], [12.4, 'stand']];
// Weiche Kurve ohne Überschwingen (monoton kubisch): aufgesetzte RB_HS_Xände und Füße bleiben fest stehen
export function rbHsKurve(v, RB_HS_T) {
  const n = RB_HS_T.length, h = [], d = [], m = Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) { h[i] = RB_HS_T[i + 1] - RB_HS_T[i]; d[i] = (v[i + 1] - v[i]) / h[i]; }
  for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
  return t => { let i = 0; while (i < n - 2 && t > RB_HS_T[i + 1]) i++; const s = Math.min(1, Math.max(0, (t - RB_HS_T[i]) / h[i])), q = s * s, c = q * s;
    return (2 * c - 3 * q + 1) * v[i] + (c - 2 * q + s) * h[i] * m[i] + (3 * q - 2 * c) * v[i + 1] + (c - q) * h[i] * m[i + 1]; };
}
// Einlage aus Schlüsselbildern: Bahn je Wert, Dauer, Zeitpunkt des Winkens, Schatten [von w, bis w, x am Ende, zusätzliche Breite(u)], Platz des Beutels
export const rbEinlage = (bilder, folge, wink, schatten, beutel) => ({ dauer: folge[folge.length - 1][0], wink, schatten, beutel,
  bahn: Object.fromEntries(Object.keys(bilder.stand).map(k => [k, rbHsKurve(folge.map(f => bilder[f[1]][k]), folge.map(f => f[0]))])) });
export const RB_EINLAGEN = {
  handstand: rbEinlage(RB_HS_BILDER, RB_HS_FOLGE, 8.3, [20, 150, RB_HS_X, u => 14 * Math.sin(u * Math.PI)], 22),
  seitstuetz: rbEinlage(RB_SS_BILDER, RB_SS_FOLGE, 11.45, [0, 55, 126, u => 66 * u], 256)
};
export const rbZ = n => +n.toFixed(1);
// Glied mit fester Länge: Ansatz, Ziel → Mittelgelenk und Ende
export function rbHsGlied([x, y], [tx, ty], len, seite) {
  let dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1; const max = len * .995;
  if (d > max) { dx *= max / d; dy *= max / d; d = max; }
  const k = Math.sqrt(Math.max(0, len * len / 4 - d * d / 4)) * seite;
  return [[rbZ(x + dx / 2 - dy / d * k), rbZ(y + dy / 2 + dx / d * k)], [rbZ(x + dx), rbZ(y + dy)]];
}
export const rbHsBoden = (y, a, b) => Math.min(1, Math.max(0, (y - a) / (b - a)));
export const rbHsDreh = (von, nach, f) => { let d = ((nach - von + 540) % 360) - 180; return rbZ(von + d * f); };
// Drei Teile je Augenblick: hinter dem Rumpf, Verschiebung des Rumpfs, davor – der Rumpf wird nur einmal gezeichnet
export function rbEinlageBei(E, t) {
  const p = {};
  for (const k in E.bahn) p[k] = E.bahn[k](t);
  const fest = 1 - (p.flach || 0);
  p.lx += Math.sin(t * 13) * 7 * Math.max(0, 1 - Math.abs(t - E.wink) / .6);   // Winken am Ende
  const c = Math.cos(p.w * Math.PI / 180), s = Math.sin(p.w * Math.PI / 180), an = (a, b) => [rbZ(p.x + a * c - b * s), rbZ(p.y + a * s + b * c)];
  const winkel = (k, e) => Math.atan2(e[1] - k[1], e[0] - k[0]) * 180 / Math.PI;
  const bein = (h, f, seite) => { const [k, e] = rbHsGlied(h, f, 87, seite); return rbBein(h, k, e, rbHsDreh(winkel(k, e) - 90, 0, fest * rbHsBoden(e[1], 255, 275)), 1); };
  const arm = (h, f, seite, hinten) => { const [k, e] = rbHsGlied(h, f, p.arm, seite); return rbArm(h, k, e, rbHsDreh(winkel(k, e) + 90, 180, fest * rbHsBoden(e[1], 250, 268)), hinten); };
  const [von, bis, sx, breiter] = E.schatten, u = rbHsBoden(p.w, von, bis);
  return { hinten: rbSchatten(rbZ(101 + (sx - 101) * u), rbZ(52 + breiter(u))) + bein(an(-14, 4), [p.ax, p.ay], 1) + bein(an(14, 4), [p.bx, p.by], -1) + arm(an(34, -64), [p.rx, p.ry], p.r, true),
    rumpf: `translate(${rbZ(p.x - 101)} ${rbZ(p.y - 186)}) rotate(${rbZ(p.w)} 101 186)`, vorn: arm(an(-34, -64), [p.lx, p.ly], p.l, false) };
}
export function rbEinlageBild(E) {
  const b = rbEinlageBei(E, 0);
  return `${rbBeutel(E.beutel, 250)}<g class="rb-hs-hinten">${b.hinten}</g><g class="rb-hs-rumpf">${rbKoerper(0, 0, 0)}</g><g class="rb-hs-vorn">${b.vorn}</g>`;
}
// Spielt einmal, sobald die Figur zu sehen ist; wird sie verdeckt oder ausgetauscht, bleibt sie im Stand
export function rbEinlageSpielen(svg, E) {
  if (!svg || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const teil = k => svg.querySelector('.rb-hs-' + k), hinten = teil('hinten'), rumpf = teil('rumpf').firstElementChild, vorn = teil('vorn');
  const zeig = t => { const b = rbEinlageBei(E, t); hinten.innerHTML = b.hinten; rumpf.setAttribute('transform', b.rumpf); vorn.innerHTML = b.vorn; };
  const sichtbar = () => svg.isConnected && svg.getClientRects().length > 0 && getComputedStyle(svg).visibility !== 'hidden' && !document.hidden;
  const io = new IntersectionObserver(e => {
    if (!e.some(x => x.isIntersecting)) return;
    io.disconnect();
    setTimeout(() => {
      let start = 0;
      const lauf = n => {
        start = start || n;
        const t = (n - start) / 1000;
        if (t >= E.dauer || !sichtbar()) { zeig(0); return; }
        zeig(t);
        requestAnimationFrame(lauf);
      };
      requestAnimationFrame(lauf);
    }, 700);
  }, { threshold: .8 });
  io.observe(svg);
}
// box: [x, y, Breite, Höhe] des Ausschnitts (unten immer 300)
export const ROBO_POSEN = {
  winken: { box: [6, 0, 188, 300], bild: () => rbSchatten(100, 52) + rbBein([87, 190], [85, 236], [85, 276], 0) + rbBein([115, 190], [118, 236], [118, 276], 0)
    + '<g class="rb-wipp">' + rbArm([135, 122], [150, 157], [143, 192], 184, true) + rbKoerper(0, 0, 0, rbBeutel(101, 192))
    + '<g class="rb-arm" style="transform-origin:67px 122px">' + rbArm([67, 122], [43, 146], [39, 101], -6) + '</g></g>' },
  sitzen: { box: [12, 88, 208, 212], bild: () => rbSchatten(104, 88) + rbBeutel(178, 248) + '<g class="rb-wipp">' + rbKoerper(0, 76, 0) + '</g>'
    + rbBein([114, 262], [158, 262], [84, 276], 0) + rbBein([88, 262], [44, 262], [118, 276], 0, -1)
    + '<g class="rb-wipp">' + rbArm([135, 198], [160, 226], [154, 250], 186, true) + rbArm([67, 198], [42, 226], [48, 250], 174) + '</g>' },
  haengen: { box: [-4, -28, 210, 328], bild: () => rbSchatten(101, 40) + rbBoard() + '<g class="rb-schwing">' + rbBein([115, 206], [120, 246], [104, 270], 28) + rbBein([87, 206], [82, 246], [92, 272], 20)
    + rbKoerper(0, 16, 0, rbBeutel(101, 192)) + rbArm([135, 138], [156, 84], [146, 34], 0, true) + rbArm([67, 138], [46, 84], [56, 34], 0) + '</g>' },
  seitstuetz: { box: [-6, 0, 306, 300], bild: () => rbEinlageBild(RB_EINLAGEN.seitstuetz) },
  handstand: { box: [0, -12, 342, 312], bild: () => rbEinlageBild(RB_EINLAGEN.handstand) }   // beide stehen ruhig, Bewegung: rbEinlageSpielen
};
// Bild in fester Größe je Einheit, damit Robo in jeder Pose gleich groß wirkt
export function roboFigurSvg(pose, mass) {
  const p = ROBO_POSEN[pose] || ROBO_POSEN.winken, b = p.box;
  return `<svg viewBox="${b.join(' ')}" width="${Math.round(b[2] * mass)}" height="${Math.round(b[3] * mass)}" aria-hidden="true">${p.bild()}</svg>`;
}

// Robo schläft auf dem Crashpad (Einstellungen › Anleitung, Wunsch 24.12.): auf der Seite liegend, die Zs steigen neben dem Kopf auf
export const rbZeichenZ = (x, y, g, i) => `<g class="rb-z" style="animation-delay:${i * 1.1}s"><path d="M${x} ${y}h${g}l${-g} ${g}h${g}" fill="none" stroke="currentColor" stroke-width="${rbZ(g / 4.2)}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
// Ohne Robo (wach = true) bleibt nur das leere Pad an derselben Stelle
export function roboSchlaeftSvg(mass, wach = false) {
  const pad = `<path d="M-66 266q0-7 7-7h292q7 0 7 7v19q0 7-7 7H-59q-7 0-7-7z" fill="${RB_GRUEN[1]}" ${RB_O}/><path d="M-66 266q0-7 7-7h292q7 0 7 7v3H-66z" fill="${RB_GRUEN[0]}"/>`
    + `<path d="M-66 272h306" stroke="${RB_K}" stroke-width="3"/><path d="M87 272v20" stroke="${RB_K}" stroke-width="4"/><path d="M-20 273v18M194 273v18" stroke="#c99a5b" stroke-width="7"/><path d="M-66 266q0-7 7-7h292q7 0 7 7v19q0 7-7 7H-59q-7 0-7-7z" fill="none" ${RB_O}/>`;
  return `<svg viewBox="-72 128 318 168" width="${Math.round(318 * mass)}" height="${Math.round(168 * mass)}" aria-hidden="true">${pad}`
    + (wach ? '' : rbBein([112, 242], [164, 238], [206, 244], 84) + '<g class="rb-atem">' + rbBein([112, 214], [158, 194], [196, 230], 70)
    + rbKoerper(0, 38, -90, '', [5, 2]) + rbArm([42, 204], [78, 184], [100, 214], 150) + '</g>'
    + rbZeichenZ(14, 172, 13, 0) + rbZeichenZ(34, 152, 17, 1) + rbZeichenZ(62, 134, 22, 2)) + '</svg>';
}
// Nur der Kopf, für die Leiste des Statistik-Modus
export const roboKopfSvg = px => `<svg viewBox="64 24 80 80" width="${px}" height="${px}" aria-hidden="true">${rbKoerper(0, 0, 0)}</svg>`;
export const RB_STOFF_H = [12, 213, 42, 100, 349];   // Farbtöne der Stoffe – Mütze/Stirnband nie in der Farbe des Roboters
// Heller Kreis im Light Mode (Nutzer*in 31.12.2026): Pastell in der Roboterfarbe, für alle Farbtöne gleich hell (OKLCH .90/.055,
// in sRGB umgerechnet für ältere Browser). Nicht die dunkle Farbe aufhellen, das wird bei Gelb und Orange bräunlich.
export function rbHell(h) {
  if (h < 2) return '#dfddd8';
  const w = (h + 20) * Math.PI / 180, a = .055 * Math.cos(w), b = .055 * Math.sin(w);
  const l = (.9 + .3963377774 * a + .2158037573 * b) ** 3, m = (.9 - .1055613458 * a - .0638541728 * b) ** 3, s = (.9 - .0894841775 * a - 1.291485548 * b) ** 3;
  return '#' + [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]
    .map(x => Math.min(1, Math.max(0, x))).map(x => Math.round((x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055) * 255).toString(16).padStart(2, '0')).join('');
}
export function rbTeile(r) {
  let x = (r[0] * 81 + r[1] * 27 + r[2] * 9 + r[3] * 3 + r[4] + 1) >>> 0;
  const n = k => { x = Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9 >>> 0; x = Math.imul(x ^ (x >>> 13), 3266489917) >>> 0; return ((x ^ (x >>> 16)) >>> 0) % k; };
  const h = r[0], neutral = h < 2;
  const stoffe = [0, 1, 2, 3, 4].filter(i => { const d = Math.abs(RB_STOFF_H[i] - h); return neutral || Math.min(d, 360 - d) > 32; });
  return [rbFarben(h), n(5), n(5), n(5), n(6), stoffe[n(stoffe.length)], n(3)];
}
export const rbSpeicher = new Map();   // fertige Bilder je Zahlenfolge: Listen zeichnen dieselben Roboter immer wieder
export function roboterSvg(r) {
  const key = r.join();
  let s = rbSpeicher.get(key);
  if (s) return s;
  const t = rbTeile(r), c = t[0];
  s = '<svg viewBox="20 11 161 161" aria-hidden="true"><rect class="robo-grund" style="--hell:' + rbHell(r[0]) + '" width="200" height="210" fill="' + c[3] + '"/>' + rbHals
    + '<path d="M48 214q-2-52 34-62 17-4 34 0 36 9 36 62z" fill="' + c[0] + '" ' + RB_O + '/><path d="M121 153q31 11 31 61h-26q4-34-5-61z" fill="' + c[1] + '"/>' + RB_LEIB[t[6]](c)
    + '<circle cx="145" cy="184" r="14" fill="' + c[1] + '" ' + RB_O + '/><circle cx="145" cy="184" r="4.500" fill="#6d7079" ' + RB_O2 + '/>' + rbKopf(t) + '</svg>';
  s = s.replace(/ class="rb-[a-z]+"/g, '');
  if (rbSpeicher.size > 400) rbSpeicher.clear();
  rbSpeicher.set(key, s);
  return s;
}
// Zufälliger Roboter; etwa jeder sechste in Stahl oder Anthrazit
export const roboterZufall = () => [Math.random() < .17 ? Math.floor(Math.random() * 2) : 2 + Math.floor(Math.random() * 358), ...[0, 0, 0, 0].map(() => Math.floor(Math.random() * 3))];
