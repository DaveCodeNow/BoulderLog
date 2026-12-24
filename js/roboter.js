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
l=>'<rect x="60" y="80" width="56" height="13" rx="3" fill="#131316" '+RB_O2+'/><g class="rb-led" fill="'+l+'">'+[69,78.500,88,97.500,107].map((x,i)=>'<circle cx="'+x+'" cy="86.500" r="2.300" opacity="'+[.35,.7,1,.7,.35][i]+'"/>').join('')+'</g>'];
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
export function rbKoerper(dx, dy, w, bag = '') {
  const c = RB_ANTHRAZIT, q = RB_RUMPF;
  return `<g transform="translate(${dx} ${dy}) rotate(${w} 101 186)"><path d="M93 82h16v24H93z" fill="#6d7079" ${RB_O}/><path d="M92 91h18" stroke="${RB_K}" stroke-width="3"/>`
    + `<path d="M74 168h55v18q0 13-13 13H87q-13 0-13-13z" fill="${c[1]}" ${RB_O}/><path d="${q.f}" fill="${c[0]}" ${RB_O}/><path d="${q.s}" fill="${c[1]}"/><path d="${q.f}" fill="none" ${RB_O}/><path d="${q.g}" stroke="${c[2]}" stroke-width="4" fill="none" stroke-linecap="round"/>`
    + `<rect x="79" y="122" width="34" height="25" rx="8" fill="#131316" ${RB_O2}/><path class="rb-led" d="M85 139l6-6 6 4 10-9" stroke="#5ff0bd" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<path d="M74 176q28 8 55 0" stroke="${RB_K}" stroke-width="10" fill="none"/><path d="M74.500 176q27 8 54 0" stroke="#c99a5b" stroke-width="4.500" fill="none"/>${bag}<g transform="translate(32 0) scale(.72)">${rbKopf([c, 2, 0, 4, 1, 0])}</g></g>`;
}
export const rbBeutel = (x, y) => `<g transform="translate(${x} ${y})">${rbBag(...RB_GRUEN)}</g>`;
// Freistehendes Gestell mit Holz-Hangboard
export const rbBoard = () => {
  const p = 'M22 284V-14M180 284V-14M6 286h32M164 286h32M22-10h158', holz = (x, w) => `<rect x="${x}" y="6" width="${w}" height="8" rx="4" fill="#5d3f20"/>`;
  return `<path d="${p}" stroke="${RB_K}" stroke-width="15" fill="none" stroke-linecap="round"/><path d="${p}" stroke="#6d7079" stroke-width="8" fill="none" stroke-linecap="round"/>`
    + `<rect x="32" y="-8" width="138" height="34" rx="8" fill="#c99a5b" ${RB_O}/><path d="M38 20h126" stroke="#a0763f" stroke-width="5" stroke-linecap="round"/>${holz(42, 26)}${holz(88, 26)}${holz(134, 26)}`;
};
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
  seitstuetz: { box: [-8, 62, 272, 238], bild: () => rbSchatten(118, 118) + rbBein([113, 246], [68, 262], [26, 273], 62) + rbArm([182, 230], [190, 252], [189, 272], 180, true)
    + rbBein([100, 222], [60, 245], [22, 262], 62) + rbKoerper(9, 44, 62)
    + '<g class="rb-arm" style="transform-origin:150px 170px">' + rbArm([150, 170], [146, 132], [148, 96], 0) + '</g>' },
  handstand: { box: [10, -14, 182, 314], bild: () => rbSchatten(101, 56) + '<g class="rb-schwing" style="transform-origin:101px 284px">' + rbBein([115, 112], [132, 70], [122, 28], 184) + rbBein([87, 112], [62, 76], [82, 42], 200)
    + rbArm([135, 180], [152, 226], [138, 270], 180) + rbKoerper(0, -70, 180) + rbArm([67, 180], [50, 226], [64, 270], 180, true) + '</g>' }
};
// Bild in fester Größe je Einheit, damit Robo in jeder Pose gleich groß wirkt
export function roboFigurSvg(pose, mass) {
  const p = ROBO_POSEN[pose] || ROBO_POSEN.winken, b = p.box;
  return `<svg viewBox="${b.join(' ')}" width="${Math.round(b[2] * mass)}" height="${Math.round(b[3] * mass)}" aria-hidden="true">${p.bild()}</svg>`;
}

export const RB_STOFF_H = [12, 213, 42, 100, 349];   // Farbtöne der Stoffe – Mütze/Stirnband nie in der Farbe des Roboters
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
  s = '<svg viewBox="20 11 161 161" aria-hidden="true"><rect width="200" height="210" fill="' + c[3] + '"/>' + rbHals
    + '<path d="M48 214q-2-52 34-62 17-4 34 0 36 9 36 62z" fill="' + c[0] + '" ' + RB_O + '/><path d="M121 153q31 11 31 61h-26q4-34-5-61z" fill="' + c[1] + '"/>' + RB_LEIB[t[6]](c)
    + '<circle cx="145" cy="184" r="14" fill="' + c[1] + '" ' + RB_O + '/><circle cx="145" cy="184" r="4.500" fill="#6d7079" ' + RB_O2 + '/>' + rbKopf(t) + '</svg>';
  s = s.replace(/ class="rb-[a-z]+"/g, '');
  if (rbSpeicher.size > 400) rbSpeicher.clear();
  rbSpeicher.set(key, s);
  return s;
}
// Zufälliger Roboter; etwa jeder sechste in Stahl oder Anthrazit
export const roboterZufall = () => [Math.random() < .17 ? Math.floor(Math.random() * 2) : 2 + Math.floor(Math.random() * 358), ...[0, 0, 0, 0].map(() => Math.floor(Math.random() * 3))];
