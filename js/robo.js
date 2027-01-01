// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './heatmap.js'; // Ladereihenfolge: dieses Modul läuft direkt nach heatmap.js
import { CH, builderActive, currentAuthUser, friendsCount, loadStorage, localFriendsList, mapLayouts, myCommunities,
  routeActivities, saveStorage, scales, sessions, todayLocalIso } from './kern.js';
import { closeMapPopovers, currentTab, darfHalleBauen, kartenAnsichtenBeenden, mapGoalFilterItems, partnerUiRole,
  switchSubView, switchView, toggleMapFilterDrawer, toggleMapPopover } from './navigation.js';
import { getMapGymName } from './karte-ansicht.js';
import { openMapBuilder } from './karte-bau.js';
import { openBuilderPanel } from './baumenue.js';
import { escapeHtmlText } from './routen.js';
import { showAppToast } from './anmeldung.js';
import { expAction, expGym, expSteps, homeRoboGruss, saveSeenToAccount, seenAccount } from './startseite.js';
import { openFriendInviteModal } from './einladungen.js';
import { loadActiveSession, openSessionModal } from './projekte-sessions.js';
import { quickOn, setQuickMode } from './schnell.js';
import { chSwitchTab, openChallengesModal } from './challenges.js';
import { goalLists, goalListsLoad, goalsActiveSorted } from './ziele.js';
import { openTrophies, troPrefs } from './trophaeen.js';
import { RB_EINLAGEN, ROBO_POSEN, rbEinlageSpielen, roboFigurSvg, roboSchlaeftSvg } from './roboter.js';
import { socCurrentCid, socOpenDrawer, socOpenPrivacy } from './social.js';
import { RL, openGoalListPicker, openRouteListsModal, rlGym, rlLoad, rlNew } from './listen.js';
import { heatStatGym, openHeatmapOnMap } from './heatmap.js';
import { smAngebote, smNeues, smRobo } from './statmodus.js';
// ---------- Ende Importe ----------
// Boulderlytics – Robo (24.12.2026): Figur auf der Profilkarte der Startseite. Meldet sich nie von selbst (Ausnahme: kurzer Gruß, einmal am Tag), nur ein kleiner Punkt zeigt
// „etwas Neues“ (höchstens ein neuer Tipp je Tag). Antippen öffnet das Textfenster (#robo-fenster): Empfehlung oder Themen-Menü. Inhalte: ROBO_TIPPS.
// Gemerkt im Konto unter user_metadata.seen.robo = { s: [gesehene Tipps], d: Tag des letzten Tipps, g: Tag des letzten Grußes, off }, als Gast in ROBO_KEY.

export const ROBO_KEY = 'boulder_robo';
export const roboUi = { pages: [], i: 0, tip: null, timer: null, done: true, idle: 0, bye: false, pose: '', traum: 0, text: '', menu: '', neu: false, uid: null, stat: '', dude: false };
// Zufällige Pose, nie zweimal dieselbe hintereinander; wechselt bei jedem Öffnen der Startseite und nach jedem Gespräch
export function roboNeuePose() {
  const l = Object.keys(ROBO_POSEN).filter(k => k !== roboUi.pose);
  roboGrussEnde();
  if (roboNacht()) { roboUi.pose = 'schlafen'; roboZeichnen(); return; }
  // zum Kennenlernen winkt er, ebenso beim ersten Öffnen am Tag (dann folgt der Gruß)
  const ersteHeute = !roboUi.pose && roboState().g !== todayLocalIso();
  roboUi.pose = roboState().s.includes('hallo') && !ersteHeute ? l[Math.floor(Math.random() * l.length)] : 'winken';
  roboZeichnen();
}
export function roboZeichnen() {
  const btn = document.getElementById('robo-btn');
  if (!btn) return;
  const einlage = RB_EINLAGEN[roboUi.pose];   // Handstand, Seitstütz: einmal spielen, danach ruhig stehen
  btn.innerHTML = (roboUi.pose === 'schlafen' ? roboSchlaeftSvg(.3) : roboFigurSvg(roboUi.pose, einlage ? .3 : .33)) + '<span class="robo-punkt hidden"></span>';
  btn.classList.toggle('ist-handstand', roboUi.pose === 'handstand');   // breiteres Bild, er steht links darin
  btn.classList.toggle('ist-seitstuetz', roboUi.pose === 'seitstuetz');
  if (einlage) rbEinlageSpielen(btn.firstElementChild, einlage);
}
export function roboState() {
  const s = currentAuthUser ? seenAccount?.robo : loadStorage(ROBO_KEY, null);
  return { s: Array.isArray(s?.s) ? s.s : [], d: s?.d || '', g: s?.g || '', off: !!s?.off,
    // Statistik-Modus (statmodus.js): o = als offen bestätigt, k = Crux unbekannt, w = zuletzt nach Wiederholungen gefragt, m = zuletzt angesprochen
    o: Array.isArray(s?.o) ? s.o : [], k: Array.isArray(s?.k) ? s.k : [], m: s?.m || '' };
}
export function roboSave(patch) {
  const st = { ...roboState(), ...patch };
  if (currentAuthUser) { if (seenAccount) { seenAccount.robo = st; saveSeenToAccount(); } }
  else saveStorage(ROBO_KEY, st);
}

// ---------- Sprünge: genau zur Karte bzw. zum Abschnitt, nicht nur in den Reiter ----------
// oeffnen wechselt die Ansicht; die Statistik baut sich erst danach auf, deshalb warten, bis der Abschnitt da und ruhig ist
export async function roboSprung(sel, oeffnen) {
  oeffnen();
  let el = null, vorher = null;
  for (let i = 0; i < 40; i++) {
    await new Promise(r => setTimeout(r, 80));
    el = document.querySelector(sel);
    const y = el && el.getClientRects().length ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null;
    if (i > 2 && y != null && y === vorher) break;
    vorher = y;
  }
  if (!el || vorher == null) return;
  const ziel = el.closest('section') || el.querySelector('section') || el;
  ziel.classList.add('robo-ziel');
  setTimeout(() => ziel.classList.remove('robo-ziel'), 2600);
  ziel.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}
export const roboStat = sel => () => roboSprung(sel, () => switchView('stats'));
export const roboKarte = () => switchView('map');
export const roboFilter = () => { switchView('map'); if (document.getElementById('map-filter-drawer')?.classList.contains('translate-x-full')) toggleMapFilterDrawer(); };
export const roboZeichen = () => roboSprung('#flt-marks-fold', () => { roboFilter(); document.getElementById('flt-marks-fold').open = true; });
// Baumodus mit offenem Menü, Abschnitt „Kartenansicht“ (Punkte, Zoom, Ausschnitt; darunter Sektoren und Matten mit ihrer Farbe)
export const roboKartenlook = () => roboSprung('#bau-ansicht', () => { switchView('map'); if (!builderActive) { kartenAnsichtenBeenden(); openMapBuilder(); } if (builderActive) openBuilderPanel(); });
export const roboTimer = () => { switchView('map'); if (document.getElementById('map-timer-popover')?.classList.contains('hidden')) toggleMapPopover('map-timer-popover'); };
export const roboZielOhneListe = () => currentAuthUser && !goalLists.missing
  ? goalsActiveSorted().find(g => scales[g.gym] && mapGoalFilterItems(g.gym).some(x => String(x.id) === String(g.id)) && !goalLists.byGoal.has(String(g.id))) : null;
export async function roboListeNeu() { await openRouteListsModal(); if (currentAuthUser && rlGym().id != null && RL.loaded && !RL.missing) rlNew(); }
export async function roboChallengeNeu() { await openChallengesModal(); if (currentAuthUser) chSwitchTab('create', true); }
export async function roboAnonym() { switchView('map'); await socOpenDrawer(); socOpenPrivacy(); }

// ---------- Was Robo weiß ----------
// thema + name: Eintrag im Themen-Menü · text: Erklärung (eine oder mehrere Seiten) · btn/run: Knopf und genaues Ziel ·
// da: nur anbieten, wenn es gerade geht · neu: von sich aus empfehlen (Punkt), neuText ersetzt dann den Text.
// Reihenfolge = Wichtigkeit der Empfehlungen.
export const ROBO_THEMEN = [['stats', 'Statistik'], ['karte', 'Karte & Sessions'], ['ziele', 'Ziele & Listen'], ['leute', 'Challenges & Freunde'], ['privat', 'Privatsphäre']];
export const ROBO_TIPPS = [
  { id: 'session', thema: 'karte', name: 'Session eintragen', btn: 'Session eintragen', run: () => openSessionModal(), neu: () => !sessions.length && !loadActiveSession(),
    neuText: ['Trag gern deine erste Session ein. Halle und Datum reichen schon, den Rest kannst du weglassen.'],
    text: ['Für eine Session reichen Halle und Datum. Routen, die du an dem Tag abgehakt hast, kommen automatisch mit.'] },
  { id: 'ziel', thema: 'ziele', name: 'Ziele', btn: 'Ziel setzen', run: () => expAction('goal'), neu: () => !goalsActiveSorted().length,
    neuText: ['Lust auf ein Ziel? Zum Beispiel den nächsten Grad oder einen festen Rhythmus.'],
    text: ['Ziele gibt es für den nächsten Grad, für Flashes, für einen festen Rhythmus und mehr. Unter „Training“ siehst du, wie nah du dran bist.'] },
  { id: 'projekt', thema: 'karte', name: 'Projekte', btn: 'Zur Karte', run: () => expSteps()[2].done || !expGym() ? roboKarte() : expAction('project'), neu: () => !!expGym() && !expSteps()[2].done,
    text: ['Kennst du schon Projekte? Setz eine Route auf „Projekt“, dann zähle ich Versuche und Tage mit.'] },
  { id: 'quick', thema: 'karte', name: 'Quick Mode', btn: () => quickOn() ? 'Zur Karte' : 'Einschalten', neu: () => !quickOn() && routeActivities.length >= 5,
    run: () => { switchView('map'); if (!quickOn()) { setQuickMode(true); showAppToast('Quick Mode ist an. Ausschalten kannst du ihn im Timer-Menü der Karte.'); } },
    text: ['Mit dem Quick Mode hakst du Routen direkt auf der Karte ab: kurz tippen, Status wählen, fertig.', 'Halten öffnet weiter die ganze Routenkarte.'] },
  { id: 'zielliste', thema: 'ziele', name: 'To-do-Liste zum Ziel', da: () => !!currentAuthUser, btn: () => goalsActiveSorted().length ? 'Ziel auswählen' : 'Ziel setzen',
    run: () => { if (goalsActiveSorted().length) openGoalListPicker(); else expAction('goal'); }, neu: () => goalLists.loaded && !!roboZielOhneListe(),
    get text() { return goalsActiveSorted().length ? ['Zu einem Ziel in deiner Halle kannst du eine To-do-Liste anlegen. Du wählst passende Routen auf der Karte aus und siehst, was noch fehlt.']
      : ['Für eine To-do-Liste brauchst du zuerst ein Ziel. Setz dir eins, danach suchst du dir passende Routen dafür aus.']; } },
  { id: 'heatmap', thema: 'stats', name: 'Wo du kletterst', btn: 'Hinspringen', run: roboStat('#gs-part-spots'), neu: () => routeActivities.length >= 20,
    text: ['Willst du wissen, wo du am meisten kletterst? Hier siehst du es für jeden Wandbereich.'] },
  { id: 'freunde', thema: 'leute', name: 'Freunde einladen', da: () => !!currentAuthUser, btn: 'Link zeigen', run: () => openFriendInviteModal(), neu: () => !friendsCount && !(localFriendsList || []).length,
    text: ['Zusammen klettert es sich besser. Mit deinem Link bist du sofort mit anderen befreundet.'] },
  { id: 'sichtbar', thema: 'privat', name: 'Wer sieht was?', da: () => !!currentAuthUser, btn: 'Hinspringen', run: () => roboSprung('#priv-matrix', () => switchSubView('privacy')), neu: () => friendsCount > 0 || (myCommunities || []).length > 0,
    text: ['Für Freunde, Community und Kleingruppen stellst du einzeln ein, was sie von dir sehen.', 'Mein Tipp: Gib erst wenig frei, zum Beispiel nur für Freunde. Mehr freigeben kannst du jederzeit.'] },
  { id: 'challenges', thema: 'leute', name: 'Challenges', da: () => !!currentAuthUser, btn: 'Challenge erstellen', run: () => roboChallengeNeu(), neu: () => routeActivities.length >= 10 && !(CH.live || []).length,
    text: ['In einer Challenge kletterst du mit anderen um die Wette: bestimmte Routen, die meisten Tops oder die längste Serie.', 'Durchstiege im Zeitraum zählen automatisch mit.'] },
  { id: 'listen', thema: 'ziele', name: 'Routenlisten', da: () => !!currentAuthUser, btn: 'Liste erstellen', run: () => roboListeNeu(), neu: () => routeActivities.length >= 10 && RL.loaded && !RL.mine.length,
    text: ['Mit Listen sammelst du Routen, zum Beispiel alle, die du noch probieren willst.', 'Auf der Karte kannst du dir eine Liste anzeigen lassen, und aus jeder Liste kann eine Challenge werden.'] },
  { id: 'heatkarte', thema: 'karte', name: 'Heatmap', da: () => !!(heatStatGym() || getMapGymName()), btn: 'Heatmap zeigen', run: () => openHeatmapOnMap(heatStatGym() || getMapGymName(), 30), neu: () => routeActivities.length >= 30,
    text: ['Die Heatmap färbt deine Halle dort ein, wo du am meisten geklettert bist. Du kannst 7, 14 oder 30 Tage wählen.'] },
  { id: 'perf', thema: 'stats', name: 'Stärken & Schwächen', btn: 'Hinspringen', run: roboStat('#gs-part-perf'), neu: () => routeActivities.length >= 40,
    text: ['Welche Griffe, Stile und Neigungen liegen dir? Verglichen wird mit dem, was in deinen Graden zu erwarten wäre.', 'Griffe und Stile zählen nur, wenn bei der Route die Crux eingetragen ist.'] },
  { id: 'verbessern', thema: 'stats', name: 'Statistik verbessern', da: () => smAngebote().length > 0, btn: 'Los geht’s', run: () => { switchView('map'); smRobo(); },
    text: ['Manchmal fehlt mir etwas, damit deine Statistik stimmt. Auf der Karte zeige ich dir, was sich nachzutragen lohnt.'] },
  { id: 'pyramide', thema: 'stats', name: 'Gradpyramide', btn: 'Hinspringen', run: roboStat('#gs-part-pyramid'), neu: () => routeActivities.length >= 40,
    text: ['Für jeden Grad siehst du, wie viele Routen du geschafft hast und wie viele noch offen sind.'] },
  { id: 'progression', thema: 'stats', name: 'Progressionsverlauf', btn: 'Hinspringen', run: roboStat('#gs-progress-body'),
    text: ['Hier siehst du, wie sich deine schwersten Tops über die Zeit entwickeln. Eine Rakete heißt: neuer höchster Grad.'] },
  { id: 'status', thema: 'stats', name: 'Routenstatus', btn: 'Hinspringen', run: roboStat('#gs-status-kopf'),
    text: ['Der Ring zeigt, was du geschafft, versucht oder noch offen hast. Daneben stehen dein höchster Grad, dein bester Flash und wie viele Durchstiege Flashes waren.'] },
  { id: 'kalender', thema: 'stats', name: 'Aktivitäts-Kalender', btn: 'Hinspringen', run: roboStat('#gs-part-heatmap'),
    text: ['Jedes Feld ist ein Tag: je kräftiger die Farbe, desto mehr war los. Tippe auf ein Feld für Details.'] },
  { id: 'volumen', thema: 'stats', name: 'Tops je Session', btn: 'Hinspringen', run: roboStat('#gs-part-volume'),
    text: ['Jede Säule ist eine Session, die gestrichelte Linie dein Schnitt. Tippe eine Säule an, dann siehst du die schwerste Route und wie lange du da warst.'] },
  { id: 'filter', thema: 'karte', name: 'Filter & Gradsperre', btn: 'Filter öffnen', run: roboFilter, neu: () => routeActivities.length >= 30,
    text: ['Im Filter blendest du Routen nach Status, Grad, Stil und mehr ein und aus.', 'Mit dem Schloss legst du deinen Gradbereich fest. Alles andere bleibt dann grau, bis du es wieder öffnest.'] },
  { id: 'zeichen', thema: 'karte', name: 'Zeichen auf der Karte', btn: 'Einstellen', run: roboZeichen, neu: () => routeActivities.length >= 15,
    text: ['Zoomst du in die Karte, siehst du an jeder Route deinen Status: Projekt, Versucht, Top oder Flash. Auch Beta-Videos und Challenges haben ein Zeichen.', 'Dir ist das zu viel? Im Filter schaltest du jedes Zeichen einzeln aus.'] },
  { id: 'kartenlook', thema: 'karte', name: 'Look deiner Karte', btn: 'Hinspringen', run: roboKartenlook,
    da: () => { const g = getMapGymName(); return darfHalleBauen(g) && !!mapLayouts[g]?.sectors?.length; }, neu: () => routeActivities.length >= 10,
    text: ['Nicht ganz zufrieden mit dem Look deiner Karte? Im Baumodus stellst du sie auf deinen Geschmack und deine Halle ein.', 'Unter „Punkte und Wandnamen“ wählst du, wie groß die Punkte sind und ab welchem Zoom sie wachsen. Oder du lässt die App alles passend zur Halle einstellen.', 'Auch die Farben gehören dir: Tippe im Menü einen Sektor oder eine Matte an und such dir eine aus.'] },
  { id: 'nachtragen', thema: 'karte', name: 'Alte Routen nachtragen', btn: 'Menü öffnen', run: roboTimer,
    text: ['Routen von früher trägst du ohne Session und Datum nach. Den Schalter findest du im Timer-Menü der Karte.'] },
  { id: 'gruppen', thema: 'leute', name: 'Kleingruppen', da: () => !!socCurrentCid(), btn: 'Social Tab öffnen', run: () => { switchView('map'); socOpenDrawer(); },
    text: ['In einer Community kannst du Kleingruppen bilden, etwa für deine feste Trainingsrunde. Was sie sehen, stellst du extra ein.'] },
  { id: 'anonym', thema: 'privat', name: 'Anonym bleiben', da: () => !!socCurrentCid(), btn: 'Hinspringen', run: () => roboAnonym(),
    text: ['In einer Community kannst du anonym sein. Andere sehen dann einen Decknamen und einen eigenen Roboter, nur Freunde sehen deinen Namen.'] },
  { id: 'daten', thema: 'privat', name: 'Meine Daten', da: () => !!currentAuthUser, btn: 'Hinspringen', run: () => roboSprung('#activity-data', () => switchSubView('privacy')),
    text: ['Einzelne Einträge kannst du ausblenden oder löschen. Weiter unten lädst du alle deine Daten als Datei herunter.'] },
  { id: 'trophaeen', thema: 'ziele', name: 'Trophäen', da: () => troPrefs.on, btn: 'Ansehen', run: () => openTrophies(), neu: () => routeActivities.length >= 1,
    text: ['In der Trophäenkammer sammelst du Auszeichnungen für Grade, Flashes und Projekte.'] }
];
export const ROBO_FRAGEN = ['Worüber willst du mehr wissen?', 'Alles im grünen Bereich. Willst du etwas wissen?', 'Meine Gelenke sind geölt. Was darf ich dir erklären?'];
export const roboGeht = t => { try { return !t.da || !!t.da(); } catch (e) { return false; } };
// Empfehlung des Tages: höchstens eine neue je Tag
export function roboTipp() {
  const st = roboState();
  if (st.d === todayLocalIso()) return null;
  return ROBO_TIPPS.find(t => t.neu && !st.s.includes(t.id) && roboGeht(t) && t.neu()) || null;
}
// Von 0 bis 5 Uhr schläft Robo auf seinem Crashpad: auf der Startseite, im ⏱-Menü und in der Anleitung. Antippen geht weiter, er redet dann im Schlaf.
// Weggeschickt schläft er nur in der Anleitung; ist er wach, ist das Pad dort leer.
export const roboNacht = () => new Date().getHours() < 5;
export const roboReady = () => partnerUiRole === 'user' && (!currentAuthUser || !!seenAccount) && !roboState().off;
// Robo sagt oft „Dude“ wie echte Kletterer (Nutzer*in 28.12.2026), aber nie zweimal kurz nacheinander und nur, wo man es wirklich
// sagen würde (1.1.2027): bei Anrede, Frage und Ausruf; im Gruß auch bei Lob. Nüchterne Erklärungen bleiben ohne.
// Erst nach dem Übersetzen, die Texte selbst bleiben unverändert. max = längster erlaubter Text (Sprechblase).
export function roboDude(text, chance, gruss = false, max = Infinity) {
  const eben = roboUi.dude;
  roboUi.dude = false;
  if (eben || Math.random() >= chance) return text;
  let neu = text;
  if (/^Hey,/.test(text)) neu = text.replace(/^Hey,/, 'Hey dude,');
  else if (/[^\s.!?…][!?](?=\s|$)/.test(text)) neu = text.replace(/([^\s.!?…])([!?])(?=\s|$)/, '$1, dude$2');   // erste Frage oder erster Ausruf
  else if (gruss) neu = /\d/.test(text) ? `Dude! ${text}` : text.replace(/\.$/, ', dude.');
  if (neu === text || neu.length > max) return text;
  roboUi.dude = true;
  return neu;
}
// Im Schlaf gemurmelt: der normale Text mit Schnarchen und Traumfetzen dazwischen
export const ROBO_TRAUM = ['*schnarch*', 'nur noch ein Versuch', '*surr*', 'mmh, Henkel', 'wo ist mein Chalkbag', '*schmatz*', 'Allez, allez', 'fünf Minuten noch'];
export function roboMurmeln(full) {
  const teile = full.replace(/([.!?])\s+/g, '$1\n').split('\n').map(s => s.replace(/\.$/, ' …'));
  teile.splice(1, 0, (/[!?]$/.test(teile[0]) ? '… ' : '') + window.t(ROBO_TRAUM[roboUi.traum++ % ROBO_TRAUM.length]) + ' …');
  return 'Zzz … ' + teile.join(' ');
}

export function renderRobo() {
  const btn = document.getElementById('robo-btn');
  if (!btn) return;
  const nacht = roboNacht(), show = roboReady(), tm = document.getElementById('robo-timer');
  // im ⏱-Menü der Karte sitzt er im Schneidersitz neben dem Ruhetimer
  if (tm) { tm.classList.toggle('hidden', !show); if (show && tm.dataset.nacht !== String(nacht)) { tm.dataset.nacht = nacht; tm.innerHTML = (nacht ? roboSchlaeftSvg(.2) : roboFigurSvg('sitzen', .4)) + '<span class="robo-punkt hidden"></span>'; }
    if (show && !document.getElementById('map-timer-popover')?.classList.contains('hidden')) tm.lastElementChild.classList.toggle('hidden', !smNeues()); }
  btn.classList.toggle('hidden', !show);
  const box = document.getElementById('robo-toggle');
  if (box) box.checked = !roboState().off;
  const schlaf = document.getElementById('robo-schlaf');
  const wach = !roboState().off && !nacht;
  if (schlaf && schlaf.dataset.wach !== String(wach)) { schlaf.dataset.wach = wach; schlaf.innerHTML = roboSchlaeftSvg(.3, wach); }
  const info = document.getElementById('robo-info');
  if (info) info.textContent = !roboState().off && !wach ? 'Schläft gerade und redet im Schlaf. Ab 5 Uhr ist er wieder wach.' : 'Steht auf der Startseite und zeigt dir Funktionen, die du noch nicht nutzt.';
  if (!show) return;
  if (!btn.firstElementChild || (roboUi.pose === 'schlafen') !== nacht) roboNeuePose();
  btn.lastElementChild.classList.toggle('hidden', !roboTipp());
  roboGrussPlanen();
  // Für zwei Empfehlungen (Listen) einmal je Anmeldung im Hintergrund laden, solange sie noch offen sind
  if (currentAuthUser && roboUi.uid !== currentAuthUser.id && routeActivities.length >= 10 && roboState().d !== todayLocalIso()) {
    roboUi.uid = currentAuthUser.id;
    Promise.allSettled([goalsActiveSorted().length ? goalListsLoad() : null, rlLoad()]).then(renderRobo);
  }
}
export function setRoboOn(on) { roboSave({ off: !on }); if (!on) roboGrussEnde(); renderRobo(); }

// ---------- Gruß (Nutzer*in 25.12.2026): einmal am Tag sagt Robo kurz etwas zu neuen Routen oder zur letzten Session ----------
// Sprechblase über dem Session-Knopf (#robo-gruss in #home-buehne); bleibt, bis man sie antippt oder die Startseite verlässt (27.12.2026,
// vorher 5 s – so springt nichts von allein). Ohne Session kein Gruß, dann ist die Bühne flacher.
export const roboGruss = { plan: null, tippen: null, versuche: 0 };
export const roboGrussFaellig = () => !!currentAuthUser && roboReady() && !roboNacht() && roboState().g !== todayLocalIso();
export function roboGrussPlanen(ms = 1200) {   // jedes Neuzeichnen schiebt ihn auf: erst grüßen, wenn Sessions und Routen da sind
  clearTimeout(roboGruss.plan);
  if (roboGrussFaellig()) roboGruss.plan = setTimeout(roboGruessen, ms);
}
export function roboGruessen() {
  if (!roboGrussFaellig() || currentTab !== 'home' || document.hidden) return;
  const text = homeRoboGruss(), box = document.getElementById('robo-gruss'), buehne = document.getElementById('home-buehne');
  if (!text || !box) return;
  // Fenster offen, Meldung oben im Bild oder nach unten gescrollt: später noch einmal versuchen
  const offen = [...document.querySelectorAll('#app-dialog, #robo-fenster, [id$="-modal"]')].some(m => m.getClientRects().length) || !!document.querySelector('#app-toast.show');
  if (offen || buehne.getBoundingClientRect().top < 0) { if (roboGruss.versuche++ < 60) roboGrussPlanen(1500); return; }
  roboSave({ g: todayLocalIso() });
  if (roboUi.pose !== 'winken') { roboUi.pose = 'winken'; roboZeichnen(); }   // schmal, damit die Blase Platz hat
  const btn = document.getElementById('robo-btn'), full = roboDude(window.t(text), .8, true, 60), [da, rest] = box.querySelectorAll('span');
  btn.lastElementChild.classList.toggle('hidden', !roboTipp());
  box.setAttribute('aria-label', full);
  buehne.classList.add('robo-spricht');
  const zeig = n => { da.textContent = full.slice(0, n); rest.textContent = full.slice(n); };   // Rest unsichtbar: Blase wächst nicht
  const fertig = () => { clearInterval(roboGruss.tippen); btn.classList.remove('redet'); zeig(full.length); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { fertig(); return; }
  let n = 0;
  zeig(0); btn.classList.add('redet');
  roboGruss.tippen = setInterval(() => { zeig(++n); if (n >= full.length) fertig(); }, 28);
}
export function roboGrussEnde() {
  clearTimeout(roboGruss.plan); clearInterval(roboGruss.tippen);
  document.getElementById('robo-btn')?.classList.remove('redet');
  document.getElementById('home-buehne')?.classList.remove('robo-spricht');
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) renderRobo(); });   // App am nächsten Tag wieder nach vorn geholt

// ---------- Textfenster ----------
export function roboOpen(ausKarte = false) {
  if (ausKarte) {
    closeMapPopovers(); roboUi.pose = roboNacht() ? 'schlafen' : 'sitzen';
    if (smAngebote().length) { roboSave({ m: todayLocalIso() }); smRobo(); return; }
  }
  const t = roboTipp(), hallo = !roboState().s.includes('hallo');
  roboUi.bye = false;
  roboUi.menu = t ? '' : 'themen'; roboUi.tip = t; roboUi.neu = !!t;
  roboUi.pages = (hallo ? ['Hey, ich bin Robo.', 'Ich zeige dir, was in der App noch steckt. Leuchtet mein Punkt, habe ich etwas Neues für dich.'] : [])
    .concat(t ? t.neuText || t.text : ROBO_FRAGEN[roboUi.idle++ % ROBO_FRAGEN.length]);
  roboFenster();
}
// Menü des Statistik-Modus auf der Karte ('stat' = Aufgaben, 'stat-fertig' = Rückmeldung)
export function roboMenueZeigen(menu, text) {
  Object.assign(roboUi, { bye: false, menu, tip: null, neu: false, pose: roboNacht() ? 'schlafen' : 'sitzen', pages: [text] });
  roboFenster();
}
export function roboFenster() {
  roboGrussEnde();
  document.getElementById('robo-figur').innerHTML = roboUi.pose === 'schlafen' ? roboSchlaeftSvg(.75) : roboFigurSvg(RB_EINLAGEN[roboUi.pose] ? 'winken' : roboUi.pose, .58);
  document.getElementById('robo-fenster').classList.remove('hidden');
  document.getElementById('robo-btn').style.visibility = 'hidden';   // steht jetzt groß im Fenster
  roboSay(0);
}
export function roboSay(i) {
  roboUi.i = i; roboUi.done = false;
  const nacht = roboUi.pose === 'schlafen', text = roboDude(window.t(roboUi.pages[i]), .75), full = nacht ? roboMurmeln(text) : text, el = document.getElementById('robo-text');
  roboUi.text = full;
  document.getElementById('robo-text-lang').textContent = full;
  document.getElementById('robo-akt').innerHTML = '';
  document.getElementById('robo-pfeil').classList.add('hidden');
  document.getElementById('robo-aus').classList.add('hidden');
  document.getElementById('robo-figur').classList.add('redet');
  el.textContent = '';
  clearInterval(roboUi.timer);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { roboSaid(); return; }
  let n = 0;
  roboUi.timer = setInterval(() => { n++; el.textContent = full.slice(0, n); if (n >= full.length) roboSaid(); }, nacht ? 42 : 28);
}
export function roboSaid() {
  clearInterval(roboUi.timer);
  roboUi.done = true;
  document.getElementById('robo-text').textContent = roboUi.text;
  document.getElementById('robo-figur').classList.remove('redet');
  const last = roboUi.i === roboUi.pages.length - 1, t = roboUi.tip;
  document.getElementById('robo-pfeil').classList.toggle('hidden', last);
  if (!last || roboUi.bye) return;
  const wahl = (l, fn) => `<button type="button" data-on-click="event.stopPropagation(); ${fn}">${escapeHtmlText(l)}</button>`, akt = document.getElementById('robo-akt');
  const stat = roboUi.menu.startsWith('stat-') || roboUi.menu === 'stat';
  akt.classList.toggle('ist-menu', !!roboUi.menu && !stat);
  akt.classList.toggle('ist-liste', stat);
  document.getElementById('robo-aus').classList.toggle('hidden', roboUi.menu !== 'themen');
  if (roboUi.menu === 'stat') akt.innerHTML = smAngebote().map(([k, l, u]) => `<button type="button" class="mit-text" data-on-click="event.stopPropagation(); smStart('${k}')"><span>${escapeHtmlText(l)}</span><small>${escapeHtmlText(u)}</small></button>`).join('')
    + `<span class="robo-reihe">${wahl('Später', 'roboClose()')}${wahl('Andere Themen', 'roboThemen()')}</span>`;
  else if (stat) akt.innerHTML = (roboUi.stat === 'zu' ? '' : wahl('Statistik ansehen', 'smStatistik()')) + (smAngebote(undefined, true).length ? wahl('Weitermachen', 'smRobo()') : '') + wahl('Fertig', 'roboClose()');
  else if (roboUi.menu === 'themen') akt.innerHTML = ROBO_THEMEN.filter(([k]) => ROBO_TIPPS.some(x => x.thema === k && roboGeht(x))).map(([k, l]) => wahl(l, `roboThema('${k}')`)).join('');
  else if (roboUi.menu) akt.innerHTML = ROBO_TIPPS.filter(x => x.thema === roboUi.menu && roboGeht(x)).map(x => wahl(x.name, `roboErklaer('${x.id}')`)).join('') + wahl('Zurück', 'roboThemen()');
  else if (t) akt.innerHTML = wahl(typeof t.btn === 'function' ? t.btn() : t.btn, 'roboRun()') + (roboUi.neu ? wahl('Später', 'roboClose()') + wahl('Mehr Themen', 'roboThemen()') : wahl('Zurück', `roboThema('${t.thema}')`));
  // erst jetzt gilt eine Empfehlung als gesehen (nicht, wenn man mittendrin schließt)
  const st = roboState(), neu = [...new Set([...st.s, 'hallo', ...(t ? [t.id] : [])])];
  if (neu.length !== st.s.length || (t && roboUi.neu && st.d !== todayLocalIso())) roboSave({ s: neu, d: t && roboUi.neu ? todayLocalIso() : st.d });
  renderRobo();
}
export function roboThemen() { roboUi.menu = 'themen'; roboUi.tip = null; roboUi.pages = [ROBO_FRAGEN[0]]; roboSay(0); }
export function roboThema(k) { roboUi.menu = k; roboUi.tip = null; roboUi.pages = ['Was genau?']; roboSay(0); }
export function roboErklaer(id) {
  const t = ROBO_TIPPS.find(x => x.id === id);
  if (!t) return;
  roboUi.menu = ''; roboUi.tip = t; roboUi.neu = false; roboUi.pages = t.text;
  roboSay(0);
}
// Tipp ins Fenster: Text sofort ganz zeigen → nächste Seite → am Ende ohne Knöpfe schließen
export function roboNext() {
  if (!roboUi.done) roboSaid();
  else if (roboUi.i < roboUi.pages.length - 1) roboSay(roboUi.i + 1);
  else if (roboUi.bye) roboClose();
}
export function roboClose() {
  const el = document.getElementById('robo-fenster');
  if (!el || el.classList.contains('hidden')) return false;
  clearInterval(roboUi.timer);
  el.classList.add('hidden');
  document.getElementById('robo-btn').style.visibility = '';
  roboNeuePose(); renderRobo();
  document.getElementById('robo-figur').innerHTML = '';
  return true;
}
export function roboRun() {
  const t = roboUi.tip;
  roboClose();
  if (t) t.run();
}
export function roboHide() {
  setRoboOn(false);
  roboUi.bye = true; roboUi.tip = null; roboUi.menu = '';
  roboUi.pages = ['Alles klar, ich mache Pause. In den Einstellungen unter „Anleitung“ holst du mich zurück.'];
  roboSay(0);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') roboClose(); });
