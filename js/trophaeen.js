// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './ziele.js'; // Ladereihenfolge: dieses Modul läuft direkt nach ziele.js
import { supabaseClient } from './supabase-start.js';
import { tagArr } from './helfer.js';
import { archivedRoutes, currentAuthUser, freshAuthUser, goalIsTop, goals, homeGym, isoLocalDate, loadStorage,
  localFriendsList, mapRoutes, saveStorage, scales, sessions } from './kern.js';
import { celebrateWithConfetti, cssColorHex, escapeHtmlText } from './routen.js';
import { closeModal, openModal, showAppToast } from './anmeldung.js';
import { seenFlag, setSeenFlag } from './startseite.js';
import { gymGradeLevels, routeGradeValue } from './hallenstatistik.js';
import { routeCountsInStats } from './statistik-basis.js';
import { chFetchParticipations, chState } from './challenges.js';
import { goalEval, goalRegularBest, goalRoutes, goalTopTs } from './ziele.js';
// ---------- Ende Importe ----------
// ---------- Ende Importe ----------

// ---------- Trophäenkammer (Nutzer*in 23.12.2026, Entwurf intern/docs/entwuerfe/trophaeenkammer.html) ----------
// Je Halle eine Kammer + Reiter „Allgemein“. Alles wird aus vorhandenen Daten berechnet (Tops, Sessions, Ziele,
// Challenges …) – keine eigene Tabelle. Je Trophäe zählt die höchste je erreichte Stufe („best“, im Browser je Konto
// gemerkt), damit z. B. „Halle durchgespielt“ nicht verloren geht, wenn Routen abgeschraubt werden.
// Tops/Flashes je Grad zählen „Grad oder höher“: eine Trophäe in Level 6 gilt auch für alle Level darunter.
// Beim allerersten Laden je Gerät wird still freigeschaltet (Hinweis nur einmal je Konto: user_metadata.seen.troHint), gefeiert werden nur neue Trophäen.
// Abschaltbar unter Einstellungen › Privatsphäre (user_metadata.trophy_prefs: on, celebrate, fun).

// Tops: bis 100 wie gehabt, dann in 50ern bis 500 und in 100ern bis 1000 (Wunsch Nutzer*in 23.12.)
export const TRO_TOPS = [10, 20, 30, 40, 50, 75, 100, 150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000];
export const TRO_FLASH = [5, 10, 20, 30, 50, 75, 100];
export const TRO_TIER_COLORS = ['var(--tro-bronze)', 'var(--tro-bronze)', 'var(--tro-silver)', 'var(--tro-silver)', 'var(--tro-gold)', 'var(--tro-gold)', 'var(--tro-diamond)', 'var(--tro-diamond)', 'var(--tro-diamond)'];
export const TRO_TIER_NAMES = ['Bronze', 'Bronze', 'Silber', 'Silber', 'Gold', 'Gold', 'Diamant', 'Diamant', 'Diamant'];
export const TRO_HOLIDAYS = ['12-24', '12-25', '12-26', '12-31', '01-01'];
export const TRO_HINT = 'troHint', TRO_HINT_KEY = 'boulder_trophy_hint';
export const TRO_PREFS_KEY = 'boulder_trophy_prefs';

// Lucide-Symbole (ISC-Lizenz)
export const TRO_ICONS = {
  trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  up: '<path d="m17 11-5-5-5 5"/><path d="m17 18-5-5-5 5"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  mountain: '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
  video: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  medal: '<path d="M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15"/><path d="M11 12 5.12 2.2"/><path d="m13 12 5.88-9.8"/><path d="M8 7h8"/><circle cx="12" cy="17" r="5"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'
};
export const troIcon = k => `<svg class="tro-i" viewBox="0 0 24 24" aria-hidden="true">${TRO_ICONS[k] || TRO_ICONS.trophy}</svg>`;
// Lange Leitern (Tops bis 1000): Stufe für Stufe wie die ersten 9 (10/20 Bronze … ab 100 Diamant), kurze werden verteilt
export const troTierIdx = (i, n) => n > 9 ? Math.min(8, i) : Math.min(8, Math.round(i * 8 / Math.max(1, n - 1)));
export const troTierColor = (i, n) => TRO_TIER_COLORS[troTierIdx(i, n)];
export const troTierName = (i, n) => TRO_TIER_NAMES[troTierIdx(i, n)];

// ---------- Zustand ----------
export let troPrefs = { on: true, celebrate: true, fun: true };
export let troPrefsAccount = false;
export let troReady = false;                 // erst nach dem vollständigen Laden prüfen (sonst falsche „neue“ Trophäen)
export let troCh = { uid: null, list: [] };  // eigene Challenge-Teilnahmen
export let troTab = null;                    // 'all' oder Hallenname
export let troShownFresh = new Set();        // beim Öffnen der Kammer „neu“ markierte
export let troPending = [];                  // Liste für das Gratulationsfenster

export function troPrefsNormalize(p) {
  return { on: !(p && p.on === false), celebrate: !(p && p.celebrate === false), fun: !(p && p.fun === false) };
}
export function troStoreKey() { return 'boulder_trophies_' + (currentAuthUser?.id || 'gast'); }
export let troMem = {};   // Stand dieser Sitzung je Konto: gilt auch, wenn der Browser nicht speichert (Speicher voll oder gesperrt)
export function troStoreLoad() {
  const s = loadStorage(troStoreKey(), null) || troMem[troStoreKey()];
  return s && typeof s === 'object' ? { init: !!s.init, best: s.best || {}, fresh: Array.isArray(s.fresh) ? s.fresh : [], ranks: s.ranks || {} } : { init: false, best: {}, fresh: [], ranks: {} };
}
export function troStoreSave(s) { troMem[troStoreKey()] = s; saveStorage(troStoreKey(), s); }

// ---------- Daten ----------
// Alle eigenen Routen (auch abgeschraubte) ohne Doppelte, nur was in der Statistik zählt
export function troAllRoutes() {
  const seen = new Set();
  return mapRoutes.concat(archivedRoutes).filter(r => {
    const k = String(r.id);
    if (seen.has(k) || !routeCountsInStats(r) || r.interaction?.hiddenInStats) return false;
    seen.add(k); return true;
  });
}
export const troCracked = r => goalIsTop(r.interaction?.status) && r.interaction?.projectAt && Date.parse(r.interaction.projectAt) <= (goalTopTs(r) || Infinity);

// Trophäen einer Halle als Abschnitte
export function troGymSections(gym) {
  const lv = gymGradeLevels(gym);
  const routes = goalRoutes(gym, true).filter(r => !r.interaction?.hiddenInStats);
  const tops = routes.filter(r => goalIsTop(r.interaction?.status));
  const fl = tops.filter(r => r.interaction.status === 'flashed');
  const val = r => routeGradeValue(gym, r) || 0;
  const k = s => `g:${scales[gym]?.db_id ?? gym}:${s}`;
  const out = [];
  if (lv.length) {
    const rows = lv.map((l, i) => ({ l, i })).reverse();
    out.push({ icon: 'up', title: 'Tops je Grad', note: 'zählt auch höhere Level', kind: 'ladder',
      items: rows.map(({ l, i }) => ({ key: k('tops:' + l), label: l, n: tops.filter(r => val(r) >= i + 1).length, steps: TRO_TOPS, flash: false })) });
    out.push({ icon: 'zap', title: 'Flashes je Grad', note: 'zählt auch höhere Level', kind: 'ladder',
      items: rows.map(({ l, i }) => ({ key: k('flash:' + l), label: l, n: fl.filter(r => val(r) >= i + 1).length, steps: TRO_FLASH, flash: true })) });
  }
  // Halle meistern
  const hanging = goalRoutes(gym, false).filter(r => !r.interaction?.hiddenInStats);
  const hangTop = hanging.filter(r => goalIsTop(r.interaction?.status)).length;
  const missTop = lv.filter(l => !tops.some(r => r.grade === l)), missFl = lv.filter(l => !fl.some(r => r.grade === l));
  const master = [];
  if (lv.length) {
    master.push({ key: k('all-top'), icon: 'layers', title: 'Alle Level getoppt', fixed: missTop.length ? `Noch offen: ${missTop.slice(0, 3).join(', ')}${missTop.length > 3 ? ' …' : ''} · ${lv.length - missTop.length} von ${lv.length}` : 'In jedem Grad mindestens ein Top', done: !missTop.length });
    master.push({ key: k('all-flash'), icon: 'zap', title: 'Alle Level geflasht', fixed: missFl.length ? `Noch offen: ${missFl.slice(0, 3).join(', ')}${missFl.length > 3 ? ' …' : ''} · ${lv.length - missFl.length} von ${lv.length}` : 'In jedem Grad mindestens ein Flash', done: !missFl.length, color: 'rgb(var(--gold))' });
  }
  if (hanging.length) master.push({ key: k('cleared'), icon: 'mountain', title: 'Halle durchgespielt', steps: [25, 50, 75, 100], n: Math.floor(hangTop / hanging.length * 100), unit: '%' });
  master.push({ key: k('regular'), icon: 'calendar', title: 'Stammgast', steps: [10, 25, 50, 100, 250], n: sessions.filter(s => s.gym === gym).length, unit: 'Sessions' });
  out.push({ icon: 'mountain', title: 'Halle meistern', kind: 'tiles', items: master });
  // Wand leergeräumt: alle hängenden Routen einer Wand getoppt (ab 3 Routen)
  const walls = new Map();
  hanging.forEach(r => { if (!r.sectorName) return; const w = walls.get(r.sectorName) || { n: 0, t: 0 }; w.n++; if (goalIsTop(r.interaction?.status)) w.t++; walls.set(r.sectorName, w); });
  const wallItems = [...walls.entries()].filter(([, w]) => w.n >= 3).sort((a, b) => a[0].localeCompare(b[0]))
    .map(([name, w]) => ({ key: k('wall:' + name), name, done: w.t >= w.n, t: w.t, total: w.n }));
  if (wallItems.length) out.push({ icon: 'flag', title: 'Wand leergeräumt', kind: 'walls', items: wallItems });
  // Projekte
  const cracked = routes.filter(troCracked);
  const maxAtt = cracked.reduce((m, r) => Math.max(m, r.interaction.attempts || 0), 0);
  const maxWeeks = cracked.reduce((m, r) => Math.max(m, Math.floor((goalTopTs(r) - Date.parse(r.interaction.projectAt)) / (7 * 864e5))), 0);
  const best = tops.reduce((m, r) => Math.max(m, val(r)), 0);
  const P = 'var(--tro-proj)';
  out.push({ icon: 'target', title: 'Projekte', kind: 'tiles', items: [
    { key: k('proj'), icon: 'target', title: 'Projekte geschafft', steps: [1, 5, 10, 25, 50], n: cracked.length, unit: cracked.length === 1 ? 'Projekt' : 'Projekte', color: P },
    { key: k('proj-att'), icon: 'repeat', title: 'Langer Atem', steps: [10, 20, 30], n: maxAtt, unit: 'Versuche', color: P },
    { key: k('proj-weeks'), icon: 'clock', title: 'Geduld', steps: [2, 4], n: maxWeeks, unit: 'Wochen', color: P },
    { key: k('proj-limit'), icon: 'up', title: 'Projekt am Limit', fixed: 'Projekt im höchsten Grad, den du je getoppt hast', done: best > 0 && cracked.some(r => val(r) === best), color: P }] });
  // Wiederholen & Vielfalt
  const tags = new Set();
  tops.forEach(r => { String(r.incline || '').split(',').map(s => s.trim()).filter(Boolean).forEach(x => tags.add('i:' + x)); tagArr(r.styles).forEach(x => tags.add('s:' + x)); });
  out.push({ icon: 'repeat', title: 'Wiederholen & Vielfalt', kind: 'tiles', items: [
    { key: k('repeat'), icon: 'repeat', title: 'Wiederholt', steps: [10, 25, 50, 100], n: routes.filter(r => r.interaction?.repeatedAt).length, unit: 'Routen' },
    { key: k('variety'), icon: 'layers', title: 'Allrounder', steps: [4, 8, 12], n: tags.size, unit: 'Neigungen & Stile' }] });
  // Routenbau & Bewerten
  const me = currentAuthUser?.id;
  const shared = !!(scales[gym]?.isCommunity || scales[gym]?.isPartner);
  const build = [];
  if (shared) build.push({ key: k('set'), icon: 'wrench', title: 'Routen gesetzt', steps: [10, 50, 100, 250], n: mapRoutes.concat(archivedRoutes).filter(r => r.gymName === gym && me && r.createdBy === me).length, unit: 'Routen' });
  build.push({ key: k('rated'), icon: 'star', title: 'Routen bewertet', steps: [10, 50, 100, 250], n: routes.filter(r => (r.interaction?.rating || 0) > 0).length, unit: 'Routen' });
  out.push({ icon: 'wrench', title: shared ? 'Routenbau & Bewerten' : 'Bewerten', note: shared ? 'Community- & Partnerhallen' : '', kind: 'tiles', items: build });
  return out;
}

// Trophäen „Allgemein“ (hallenübergreifend)
export function troAllSections() {
  const all = troAllRoutes();
  const perDay = new Map(), flDay = new Map();
  all.forEach(r => {
    if (!goalIsTop(r.interaction?.status)) return;
    const t = goalTopTs(r); if (!t) return;
    const d = isoLocalDate(new Date(t).toISOString());
    perDay.set(d, (perDay.get(d) || 0) + 1);
    if (r.interaction.status === 'flashed') flDay.set(d, (flDay.get(d) || 0) + 1);
  });
  const maxOf = m => Math.max(0, ...m.values());
  const ses = sessions.filter(s => s.date);
  const hours = Math.floor(ses.reduce((a, s) => a + (parseInt(s.durationMinutes) || 0), 0) / 60);
  const regBest = Math.max(0, ...goals.filter(g => g.type === 'regular').map(g => goalRegularBest(g)));
  const me = currentAuthUser?.id;
  const parts = troCh.list.filter(x => x.status === 'accepted');
  const st = troStoreLoad();
  const ranks = Object.values(st.ranks).filter(r => r > 0);
  const C = 'var(--chal)';
  const out = [
    { icon: 'calendar', title: 'Sessions & Dranbleiben', kind: 'tiles', items: [
      { key: 'a:sessions', icon: 'calendar', title: 'Sessions', steps: [1, 10, 25, 50, 100, 250, 500], n: ses.length, unit: 'Sessions' },
      { key: 'a:hours', icon: 'clock', title: 'Stunden an der Wand', steps: [10, 50, 100, 250, 500], n: hours, unit: 'Std.' },
      { key: 'a:streak', icon: 'flame', title: 'Wochenziel in Folge', steps: [4, 10, 26, 52], n: regBest, unit: 'Wochen', color: '#ff6a1c' },
      { key: 'a:day', icon: 'up', title: 'Starker Tag', steps: [10, 20, 30], n: maxOf(perDay), unit: 'Tops an einem Tag' },
      { key: 'a:flashday', icon: 'zap', title: 'Flash-Lauf', steps: [5, 10], n: maxOf(flDay), unit: 'Flashes an einem Tag', color: 'rgb(var(--gold))' }] },
    { icon: 'flag', title: 'Challenges', kind: 'tiles', items: [
      { key: 'a:ch-joined', icon: 'flag', title: 'Teilgenommen', steps: [1, 5, 10, 25], n: parts.length, unit: 'Challenges', color: C },
      { key: 'a:ch-done', icon: 'trophy', title: 'Abgeschlossen', steps: [1, 5, 10, 25], n: parts.filter(x => x.completed_at).length, unit: 'Challenges', color: C },
      { key: 'a:ch-podium', icon: 'medal', title: 'Podium', steps: [1, 5, 10], n: ranks.filter(r => r <= 3).length, unit: '× Platz 1–3', color: C },
      { key: 'a:ch-win', icon: 'trophy', title: 'Sieg', steps: [1, 5, 10], n: ranks.filter(r => r === 1).length, unit: '× Platz 1', color: C },
      { key: 'a:ch-made', icon: 'users', title: 'Selbst erstellt & geteilt', steps: [1, 5, 10], n: troCh.list.filter(x => me && x.challenge.created_by === me).length, unit: 'Challenges', color: C }] },
    { icon: 'target', title: 'Ziele', kind: 'tiles', items: [
      { key: 'a:goals', icon: 'target', title: 'Ziele erreicht', steps: [1, 5, 10, 25], n: goals.filter(g => g.achievedAt).length, unit: 'Ziele' },
      { key: 'a:nextlevel', icon: 'up', title: 'Next Level', steps: [1, 3, 5], n: goals.filter(g => g.type === 'next_level' && (g.achievedAt || (goalEval(g).n || 0) >= 1)).length, unit: '× erreicht', color: '#22d3ee' }] },
    { icon: 'users', title: 'Community & Unterwegs', kind: 'tiles', items: [
      { key: 'a:friends', icon: 'user', title: 'Freund*innen', steps: [1, 5, 10], n: localFriendsList.length, unit: 'Freund*innen' },
      { key: 'a:beta', icon: 'video', title: 'Beta-Videos geteilt', steps: [1, 5, 20], n: mapRoutes.concat(archivedRoutes).reduce((a, r) => a + (r.betaBys || []).filter(b => me && b === me).length, 0), unit: 'Videos' },
      { key: 'a:gyms', icon: 'pin', title: 'Hallen besucht', steps: [3, 5, 10, 20], n: new Set(ses.map(s => s.gym).filter(Boolean)).size, unit: 'Hallen' }] }
  ];
  if (troPrefs.fun) {
    const mins = s => { const m = /^(\d{1,2}):(\d{2})/.exec(s.time || ''); return m ? +m[1] * 60 + +m[2] : null; };
    out.push({ icon: 'sun', title: 'Nur zum Spaß', kind: 'tiles', items: [
      { key: 'a:early', icon: 'sun', title: 'Frühaufsteher', fixed: 'Session vor 9 Uhr', done: ses.some(s => { const m = mins(s); return m != null && m < 9 * 60; }) },
      { key: 'a:night', icon: 'moon', title: 'Nachteule', fixed: 'Session nach 22 Uhr', done: ses.some(s => { const m = mins(s); return m != null && m + (parseInt(s.durationMinutes) || 0) > 22 * 60; }), color: '#a5b4fc' },
      { key: 'a:holiday', icon: 'gift', title: 'Feiertagskletterer', fixed: 'Session an Weihnachten oder Neujahr', done: ses.some(s => TRO_HOLIDAYS.includes(String(s.date).slice(5, 10))) }] });
  }
  return out;
}

// Erreichte Stufen eines Eintrags (aktuell, ohne gemerkten Bestwert) und mögliche
export function troItemCur(it, kind) {
  if (kind === 'ladder' || it.steps) return it.steps.filter(s => it.n >= s).length;
  return it.done ? 1 : 0;
}
export const troItemMax = it => (it.steps ? it.steps.length : 1);
export function troScopes() { return ['all', ...Object.keys(scales)]; }
export function troSections(scope) { return scope === 'all' ? troAllSections() : troGymSections(scope); }
// Alle Einträge flach: { key, it, kind, scope }
export function troFlat(scope) {
  const out = [];
  troSections(scope).forEach(sec => sec.items.forEach(it => out.push({ key: it.key, it, kind: sec.kind, scope })));
  return out;
}

// ---------- Laden & Prüfen ----------
// Einstellungen aus dem Konto (bzw. Browser bei Gästen)
export async function troLoadPrefs() {
  if (currentAuthUser) {
    const meta = (await freshAuthUser())?.user_metadata || {};
    troPrefs = troPrefsNormalize(meta.trophy_prefs);
    troPrefsAccount = true;
  } else { troPrefs = troPrefsNormalize(loadStorage(TRO_PREFS_KEY, null)); troPrefsAccount = false; }
}
// Eigene Challenges + Platzierung abgeschlossener Challenges (einmal je Challenge, danach gemerkt)
export async function troLoadChallenges() {
  const uid = currentAuthUser?.id;
  if (!uid) { troCh = { uid: null, list: [] }; return; }
  try {
    const { data, error } = await chFetchParticipations();
    troCh = { uid, list: error ? [] : (data || []).filter(x => x.challenge) };
  } catch (e) { troCh = { uid, list: [] }; return; }
  const st = troStoreLoad(), neu = {};
  const ended = troCh.list.filter(x => x.status === 'accepted' && chState(x.challenge, { ...x, completed_at: null }).key === 'ended' && st.ranks[x.challenge.id] == null);
  for (const x of ended.slice(0, 20)) {
    try {
      const { data, error } = await supabaseClient.rpc('get_challenge_leaderboard', { p_challenge_id: x.challenge.id });
      if (error) continue;
      const rows = (data || []).filter(r => r.status === 'accepted');
      const i = rows.findIndex(r => r.user_id === uid);
      const mine = rows[i];
      neu[x.challenge.id] = i >= 0 && mine && (mine.progress > 0 || mine.completed_at) ? i + 1 : 0;
    } catch (e) { /* nächstes Mal */ }
  }
  const jetzt = troStoreLoad();   // während des Ladens kann schon geprüft worden sein: nur die Plätze ergänzen
  Object.assign(jetzt.ranks, neu);
  troStoreSave(jetzt);
}
// Nach dem Laden der Konto-Daten (sync.js)
export async function trophyAfterSync() {
  await troLoadPrefs();
  await troLoadChallenges();
  troReady = true;
  trophyCheck();
}
// Vergleicht mit den gemerkten Stufen; neue → „frisch“ + Gratulation
export function trophyCheck() {
  renderTrophySettings();
  if (!troReady || !currentAuthUser) { renderHomeTrophies(); return; }
  const st = troStoreLoad();
  const fresh = [];
  troScopes().forEach(scope => troFlat(scope).forEach(({ key, it, kind }) => {
    const cur = troItemCur(it, kind), had = st.best[key] || 0;
    if (cur > had) { if (st.init) fresh.push({ key, it, kind, scope, tier: cur }); st.best[key] = cur; }
  }));
  if (!st.init) {
    st.init = true;
    troStoreSave(st);
    const n = Object.values(st.best).reduce((a, b) => a + b, 0);
    if (n && troPrefs.on && !seenFlag(TRO_HINT, TRO_HINT_KEY)) showAppToast(`Du hast schon ${n} Trophäen gesammelt – schau mal in deine Trophäenkammer 🏆\uFE0E`);
    if (n) setSeenFlag(TRO_HINT, TRO_HINT_KEY, true);   // im Konto: der Hinweis kommt nur einmal, nicht je Gerät (25.12.2026)
    renderHomeTrophies();
    return;
  }
  if (!seenFlag(TRO_HINT, TRO_HINT_KEY)) setSeenFlag(TRO_HINT, TRO_HINT_KEY, true);   // auch für Konten, die den Hinweis schon kennen
  if (fresh.length) {
    st.fresh = [...new Set([...st.fresh, ...fresh.map(f => f.key)])];
    troStoreSave(st);
    if (troPrefs.on && troPrefs.celebrate) troShowNew(fresh);
  }
  renderHomeTrophies();
}

// ---------- Anzeige ----------
export function troEarnedTotals() {
  const st = troStoreLoad();
  let got = 0, max = 0;
  const tiers = { b: 0, s: 0, g: 0, d: 0 };
  troScopes().forEach(scope => troFlat(scope).forEach(({ key, it, kind }) => {
    const n = Math.max(troItemCur(it, kind), st.best[key] || 0), m = troItemMax(it);
    got += n; max += m;
    for (let i = 0; i < n; i++) { const t = troTierName(i, m); tiers[t === 'Bronze' ? 'b' : t === 'Silber' ? 's' : t === 'Gold' ? 'g' : 'd']++; }
  }));
  return { got, max, tiers, fresh: st.fresh.length };
}
// Pille auf der Startseite neben der Flamme
export function renderHomeTrophies() {
  const el = document.getElementById('home-trophies');
  if (!el) return;
  if (!currentAuthUser || !troPrefs.on || !troReady) { el.className = 'hidden'; el.innerHTML = ''; return; }
  const t = troEarnedTotals();
  el.className = 'home-stat home-stat-tro';
  el.title = 'Trophäenkammer öffnen';
  el.innerHTML = `<span class="hs-n">${troIcon('trophy')}<b>${t.got}</b>${t.fresh ? '<span class="tro-dot" aria-label="neu"></span>' : ''}</span><span class="hs-l">Trophäen</span>`;
}
export function openTrophies(scope) {
  if (!troPrefs.on) return;
  const st = troStoreLoad();
  troShownFresh = new Set(st.fresh);
  st.fresh = [];
  troStoreSave(st);
  troTab = scope || troTab || (homeGym && scales[homeGym] ? homeGym : (Object.keys(scales)[0] || 'all'));
  if (troTab !== 'all' && !scales[troTab]) troTab = 'all';
  renderTrophies();
  openModal('trophy-modal');
  renderHomeTrophies();
}
export function troSetTab(scope) { troTab = scope; renderTrophies(); document.getElementById('tro-body')?.scrollTo(0, 0); }

export function troLadderHtml(it, best) {
  const got = Math.max(troItemCur(it, 'ladder'), best || 0);
  // Sichtbar: die ersten 7 Stufen (bis 100); ist die 100 geschafft, kommt ein 8. Ring mit der Stufe, an der man gerade
  // arbeitet (z. B. 350) – sind alle geschafft, die letzte (1000)
  const idx = [0, 1, 2, 3, 4, 5, 6].filter(i => i < it.steps.length);
  if (it.steps.length > 7 && got >= 7) idx.push(Math.min(got, it.steps.length - 1));
  const cell = i => {
    const s = it.steps[i], tc = it.flash ? 'rgb(var(--gold))' : troTierColor(i, it.steps.length);
    const cls = (i >= 7 ? ' extra' : '') + (s >= 1000 ? ' k' : '');
    if (i < got) return `<span class="tro-st got${cls}" style="--tc:${tc}">${s}</span>`;
    if (i === got) { const prev = i ? it.steps[i - 1] : 0; const p = Math.max(0, Math.round((it.n - prev) / (s - prev) * 100)); return `<span class="tro-st next${cls}" style="--tc:${tc};--p:${p}"><span>${s}</span></span>`; }
    return `<span class="tro-st lock${cls}">${s}</span>`;
  };
  const cells = idx.map(cell).join('');
  const isNew = troShownFresh.has(it.key);
  return `<div class="tro-lad${isNew ? ' is-new' : ''}"><span class="tro-g">${escapeHtmlText(it.label)}<small>${it.flash ? 'Flashes' : 'Tops'}${isNew ? ' · neu' : ''}</small></span><span class="tro-steps">${cells}</span><span class="tro-cnt">${it.n}</span></div>`;
}
export function troTileHtml(it, best) {
  const isNew = troShownFresh.has(it.key);
  const tag = isNew ? '<span class="tro-newtag">neu</span>' : '';
  if (!it.steps) {
    const done = it.done || (best || 0) > 0, tc = it.color || 'var(--tro-gold)';
    return `<div class="tro-tile ${done ? '' : 'locked'} ${isNew ? 'is-new' : ''}" style="--tc:${tc}">
      <div class="tro-hd"><span class="tro-medal">${troIcon(it.icon)}</span><span class="tro-t">${escapeHtmlText(it.title)}</span>${tag}</div>
      <span class="tro-lv">${done ? 'Freigeschaltet' : 'Noch gesperrt'}</span>
      <span class="tro-nx">${escapeHtmlText(it.fixed)}</span></div>`;
  }
  const got = Math.max(troItemCur(it), best || 0);
  const tc = got ? (it.color || troTierColor(got - 1, it.steps.length)) : 'rgb(var(--s-500))';
  const next = it.steps[got];
  return `<div class="tro-tile ${got ? '' : 'locked'} ${isNew ? 'is-new' : ''}" style="--tc:${tc}">
    <div class="tro-hd"><span class="tro-medal">${troIcon(it.icon)}</span><span class="tro-t">${escapeHtmlText(it.title)}</span>${tag}</div>
    <span class="tro-lv">${got ? `Stufe ${got} · ${it.steps[got - 1]} ${escapeHtmlText(it.unit)}` : 'Noch gesperrt'}</span>
    <span class="tro-pips">${it.steps.map((s, i) => `<i class="${i < got ? 'on' : ''}"></i>`).join('')}</span>
    <span class="tro-nx">${next != null ? `Nächste: <b>${it.n} / ${next}</b>` : 'Alle Stufen geschafft ✓'}</span></div>`;
}
export function renderTrophies() {
  const body = document.getElementById('tro-body');
  if (!body) return;
  const st = troStoreLoad();
  const scopes = troScopes();
  const tabs = scopes.map(s => `<button type="button" data-scope="${escapeHtmlText(s)}" data-on-click="troSetTab(this.dataset.scope)" class="tro-tab${s === troTab ? ' on' : ''}">${escapeHtmlText(s === 'all' ? 'Allgemein' : s)}</button>`).join('');
  const secs = troSections(troTab);
  let got = 0, max = 0;
  const tiers = { Bronze: 0, Silber: 0, Gold: 0, Diamant: 0 };
  secs.forEach(sec => sec.items.forEach(it => {
    const n = Math.max(troItemCur(it, sec.kind), st.best[it.key] || 0), m = troItemMax(it);
    got += n; max += m;
    for (let i = 0; i < n; i++) tiers[troTierName(i, m)]++;
  }));
  const pct = max ? Math.round(got / max * 100) : 0;
  const summary = `<div class="tro-sum">
      <div><div class="tro-big">${got}</div><div class="text-[11px] text-slate-400 mt-0.5">von ${max}</div></div>
      <div class="flex-1 min-w-0"><div class="tro-track"><i style="width:${pct}%"></i></div>
        <div class="tro-tiers"><b style="color:var(--tro-bronze)">● ${tiers.Bronze} Bronze</b><b style="color:var(--tro-silver)">● ${tiers.Silber} Silber</b><b style="color:var(--tro-gold)">● ${tiers.Gold} Gold</b>${tiers.Diamant ? `<b style="color:var(--tro-diamond)">● ${tiers.Diamant} Diamant</b>` : ''}</div></div>
    </div>`;
  const secHtml = secs.map(sec => {
    let inner = '';
    if (sec.kind === 'ladder') inner = `<div class="tro-box">${sec.items.map(it => troLadderHtml(it, st.best[it.key])).join('')}</div>`;
    else if (sec.kind === 'walls') {
      const done = sec.items.filter(w => w.done || st.best[w.key]).length;
      inner = `<div class="tro-box"><div class="tro-walls">${sec.items.map(w => (w.done || st.best[w.key])
        ? `<span class="tro-wall got${troShownFresh.has(w.key) ? ' is-new' : ''}">✓ ${escapeHtmlText(w.name)}</span>`
        : `<span class="tro-wall">${escapeHtmlText(w.name)} · ${w.t}/${w.total}</span>`).join('')}</div></div>`;
      return `<div class="tro-sec"><div class="tro-sec-h"><h4>${troIcon(sec.icon)} ${escapeHtmlText(sec.title)}</h4><span>${done} von ${sec.items.length}</span></div>${inner}</div>`;
    } else inner = `<div class="tro-grid">${sec.items.map(it => troTileHtml(it, st.best[it.key])).join('')}</div>`;
    return `<div class="tro-sec"><div class="tro-sec-h"><h4>${troIcon(sec.icon)} ${escapeHtmlText(sec.title)}</h4><span>${escapeHtmlText(sec.note || '')}</span></div>${inner}</div>`;
  }).join('');
  body.innerHTML = `<div class="tro-tabs">${tabs}</div>${summary}${secHtml}`;
}

// ---------- Gratulation ----------
export function troLabel(f) {
  const it = f.it, step = it.steps ? it.steps[f.tier - 1] : null;
  const where = f.scope === 'all' ? '' : f.scope;
  // em = farbig hervorgehobener Teil des Titels, rest = Rest (Titel = em · rest)
  const L = (em, rest, sub) => ({ em, rest, title: [em, rest].filter(Boolean).join(' · '), sub, where });
  if (f.kind === 'ladder') return L(`${step} ${it.flash ? 'Flashes' : 'Tops'}`, it.label, `${step} Routen in ${it.label} oder höher ${it.flash ? 'geflasht' : 'getoppt'}`);
  if (f.kind === 'walls') return L('Wand leergeräumt', it.name, 'Alle hängenden Routen dieser Wand getoppt');
  if (it.steps) return L(`${step} ${it.unit}`, String(it.unit).toLowerCase().includes(String(it.title).toLowerCase()) ? '' : it.title, '');
  return L(it.title, '', it.fixed);
}
export function troShowNew(list) {
  troPending = list;
  const box = document.getElementById('tro-new-body');
  if (!box) return;
  const f0 = list[0];
  // Stufenfarbe: Flashes im Flash-Gelb, eigene Farbe (Projekte, Challenges …) oder Bronze/Silber/Gold/Diamant
  const color = f => f.it.flash ? 'rgb(var(--gold))' : (f.it.color || (f.it.steps ? troTierColor(f.tier - 1, troItemMax(f.it)) : 'var(--tro-gold)'));
  // Flash-Leitern heißen „Flash“ (Farbe Flash-Gelb), damit sie nicht mit Gold verwechselt werden
  const tierWord = f => f.it.flash ? 'Flash' : troTierName(f.tier - 1, troItemMax(f.it));
  const tierName = f => f.it.steps ? `${tierWord(f)} · Stufe ${f.tier}` : 'Neue Trophäe';
  const icon = f => troIcon(f.it.icon || (f.kind === 'ladder' ? (f.it.flash ? 'zap' : 'trophy') : 'flag'));
  const head = L => `<h3 class="tro-new-h"><em>${escapeHtmlText(L.em)}</em>${L.rest ? ` · ${escapeHtmlText(L.rest)}` : ''}</h3>`;
  let tc;
  if (list.length === 1) {
    tc = color(f0);
    const L = troLabel(f0), step = f0.it.steps ? f0.it.steps[f0.tier - 1] : 0, nextStep = f0.it.steps ? f0.it.steps[f0.tier] : null;
    const p = nextStep ? Math.max(0, Math.min(100, Math.round((f0.it.n - step) / (nextStep - step) * 100))) : 0;
    const sub = [L.sub, L.where].filter(Boolean).map(escapeHtmlText).join('<br>');
    box.innerHTML = `<div class="tro-new-medal">${icon(f0)}</div>
      <div class="tro-new-kicker">${escapeHtmlText(tierName(f0))}</div>
      ${head(L)}
      ${sub ? `<p class="tro-new-sub">${sub}</p>` : ''}
      ${nextStep ? `<div class="tro-new-next"><b>Nächste Stufe: ${nextStep} · noch ${nextStep - f0.it.n}</b><div class="tro-new-track"><i style="width:${p}%"></i></div></div>` : ''}`;
  } else {
    // Fenster in der Farbe der höchsten neuen Stufe (Stufenleitern; feste Trophäen zählen wie Gold)
    const rank = f => (f.it.steps && !f.it.color && !f.it.flash) ? troTierIdx(f.tier - 1, troItemMax(f.it)) : 4;
    tc = color(list.reduce((a, f) => rank(f) > rank(a) ? f : a, list[0]));
    box.innerHTML = `<div class="tro-new-medal">${troIcon('trophy')}</div>
      <div class="tro-new-kicker">Glückwunsch</div>
      <h3 class="tro-new-h"><em>${list.length}</em> neue Trophäen!</h3>
      <div class="tro-new-list">${list.slice(0, 12).map(f => { const L = troLabel(f); return `<div class="tro-new-row" style="--tc:${color(f)}">
        <span class="tro-medal tro-medal-sm">${icon(f)}</span>
        <span class="min-w-0"><span class="block text-xs text-slate-100 truncate">${escapeHtmlText(L.title)}</span><small class="truncate">${escapeHtmlText([f.it.steps ? tierWord(f) : '', L.where || 'Allgemein'].filter(Boolean).join(' · '))}</small></span></div>`; }).join('')}</div>`;
  }
  const modal = document.getElementById('trophy-new-modal');
  modal?.style.setProperty('--tc', tc);
  openModal('trophy-new-modal');
  // Konfetti in der Stufenfarbe (+ hellere Töne und Weiß)
  const hex = cssColorHex(tc) || '#f0b030';
  const mix = (h, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - t) + 255 * t).toString(16).padStart(2, '0')).join('');
  celebrateWithConfetti([hex, mix(hex, .35), mix(hex, .6), '#ffffff']);
}
export function troOpenFromNew() {
  const scope = troPending[0]?.scope;
  closeModal('trophy-new-modal');
  openTrophies(scope);
}

// ---------- Einstellungen › Privatsphäre ----------
export function renderTrophySettings() {
  const box = document.getElementById('priv-trophies');
  if (!box) return;
  const row = (k, title, desc, on, sub, off, label = title) => `<div class="tro-set-r${sub ? ' sub' : ''}${off ? ' off' : ''}">
      <div class="min-w-0 flex-1"><p class="text-sm text-slate-200">${title}</p>${desc ? `<p class="text-[11px] text-slate-400 mt-0.5 leading-snug">${desc}</p>` : ''}</div>
      <button type="button" role="switch" aria-checked="${on}" ${off ? 'disabled' : ''} data-on-click="troSetPref('${k}', ${on ? 'false' : 'true'})" class="tro-tgl${on ? ' on' : ''}" aria-label="${label}"></button></div>`;
  box.innerHTML = `<div class="tro-set">
      ${row('on', `<span class="ico-cur" style="color:var(--tro-gold)">🏆\uFE0E</span> Trophäen`, 'Aus: Trophäen verschwinden überall. Deine Daten bleiben.', troPrefs.on, false, false, 'Trophäen')}
      ${row('celebrate', 'Gratulation bei neuen Trophäen', '', troPrefs.celebrate, true, !troPrefs.on)}
      ${row('fun', 'Kategorie „Nur zum Spaß“', '', troPrefs.fun, true, !troPrefs.on)}
    </div>`;
}
export async function troSetPref(k, v) {
  if (!['on', 'celebrate', 'fun'].includes(k)) return;
  troPrefs = { ...troPrefs, [k]: !!v };
  renderTrophySettings();
  renderHomeTrophies();
  if (currentAuthUser && troPrefsAccount) {
    try {
      const { error } = await supabaseClient.auth.updateUser({ data: { trophy_prefs: troPrefs } });
      if (error) throw error;
    } catch (e) { console.warn('Trophäen-Einstellung nicht im Konto gespeichert:', e); }
  } else saveStorage(TRO_PREFS_KEY, troPrefs);
}
