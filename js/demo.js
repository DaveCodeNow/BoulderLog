/* Boulderlytics – Demo-Modus (Gastmodus zum Ausprobieren, Aufruf boulderlytics.de/?demo, Knopf auf der Website).
   Ersetzt den Supabase-Client durch eine Nachbildung im Speicher: alle Tabellen kommen aus demo/daten.json
   (erzeugt von intern/tools/demo/daten-erzeugen.cjs), Änderungen wirken wie echt, gehen aber beim Neuladen verloren.
   Nichts wird an Supabase geschickt; localStorage/sessionStorage ersetzt js/kopf.js im Demo-Modus durch Speicher im RAM.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1.
   Läuft als erstes Modul (vor supabase-start.js) – darf beim Laden nichts aus anderen Modulen brauchen. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import { gradNummer, localIsoOf, weekStartIso } from './kern.js';
import { actFromRow } from './projekte-sessions.js';
import { streakOrder } from './ziele.js';
// ---------- Ende Importe ----------

export const DEMO_AKTIV = /[?&]demo(=|&|$)/.test(location.search);
export const DEMO_NICHT_MOEGLICH = 'In der Demo nicht möglich – mit einem kostenlosen Konto geht das.';

// ---------- Daten ----------
// Datumsangaben in daten.json sind relativ zu heute, damit die Demo nie veraltet:
//   "@ts:-3.25"  → Zeitpunkt vor 3,25 Tagen (ISO)      "@day:-14" → Datum vor 14 Tagen (JJJJ-MM-TT)
//   "@mon:-14"   → Montag der Woche vor 14 Tagen (Schraubdatum als Woche)
//   "@wkd:-3:2"  → Datum: Montag dieser Woche − 3 Wochen + 2 Tage (Sessions in echten Kalenderwochen, z. B. für die Flamme)
//   "@wkt:-3:2.75" → Zeitpunkt wie @wkd, Tagesbruchteil = Uhrzeit (0.75 = 18:00 Ortszeit)
//   "@wkt:0:1.75<1.81|-1:6.75" → wie oben, aber nur, wenn 1.81 (Ende der Session) schon vorbei ist – sonst der Termin hinter |
export function demoDatumAufloesen(v, jetzt) {
  if (typeof v === 'string' && v.charCodeAt(0) === 64) {
    const w = /^@(wkd|wkt):(-?\d+):(\d+(?:\.\d+)?)(?:<(\d+(?:\.\d+)?)\|(-?\d+):(\d+(?:\.\d+)?))?$/.exec(v);
    if (w) {
      const am = (woche, tag) => {
        const d = new Date(jetzt); d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + parseInt(woche, 10) * 7 + Math.floor(parseFloat(tag)));
        return new Date(d.getTime() + (parseFloat(tag) % 1) * 86400000);
      };
      const d = w[4] && am(w[2], w[4]).getTime() > jetzt ? am(w[5], w[6]) : am(w[2], w[3]);
      if (w[1] === 'wkt') return d.toISOString();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
    const m = /^@(ts|day|mon):(-?\d+(?:\.\d+)?)$/.exec(v);
    if (m) {
      const d = new Date(jetzt + parseFloat(m[2]) * 86400000);
      if (m[1] === 'ts') return d.toISOString();
      if (m[1] === 'mon') d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  }
  if (Array.isArray(v)) return v.map(x => demoDatumAufloesen(x, jetzt));
  if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = demoDatumAufloesen(v[k], jetzt); return o; }
  return v;
}

export let demoDb = null;          // { tabellen: { name: [zeilen] }, ich: {...}, rpc: {...} }
export const demoBereit = DEMO_AKTIV
  ? fetch('demo/daten.json', { cache: 'no-store' }).then(r => r.json()).then(j => {
      demoDb = demoDatumAufloesen(j, Date.now());
      demoDb.tabellen = demoDb.tabellen || {};
      // eigener Challenge-Stand steht nicht in den Daten → aus den Durchstiegen rechnen
      for (const p of demoZeilen('challenge_participants', x => x.user_id === demoIch() && x.status === 'accepted')) demoRpcFunktionen.refresh_challenge_progress({ p_challenge_id: p.challenge_id });
      return demoDb;
    })
  : Promise.resolve(null);

export function demoTabelle(name) {
  if (!demoDb.tabellen[name]) demoDb.tabellen[name] = [];
  return demoDb.tabellen[name];
}
export const demoKopie = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
export const demoId = () => (crypto.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16)));

// ---------- Beziehungen für eingebettete Abfragen wie select('*, gyms(*)') ----------
// Tabelle → Spalte, über die andere Tabellen auf sie zeigen
export const DEMO_FK = {
  gyms: 'gym_id', gym_map_routes: 'route_id', challenges: 'challenge_id', community_groups: 'group_id',
  route_lists: 'list_id', profiles: 'user_id', communities: 'community_id', map_route_interactions: 'interaction_id',
};
// Spalte → Tabelle (für Hinweise wie profiles:user_id(...) oder profiles!friend_requests_sender_id_fkey(...))
export const DEMO_SPALTE_TABELLE = {
  user_id: 'profiles', sender_id: 'profiles', receiver_id: 'profiles', created_by: 'profiles', owner_id: 'profiles',
  gym_id: 'gyms', route_id: 'gym_map_routes', challenge_id: 'challenges', group_id: 'community_groups',
  list_id: 'route_lists', community_id: 'communities',
};

// select-Text in Spalten und Einbettungen zerlegen: "id, x, alias:tab!hint(a, b(c))"
export function demoSelectZerlegen(text) {
  const teile = []; let tiefe = 0, akt = '';
  for (const ch of String(text || '*')) {
    if (ch === '(') tiefe++;
    if (ch === ')') tiefe--;
    if (ch === ',' && tiefe === 0) { teile.push(akt.trim()); akt = ''; } else akt += ch;
  }
  if (akt.trim()) teile.push(akt.trim());
  return teile.map(t => {
    const k = t.indexOf('(');
    if (k < 0) return { spalte: t };
    let kopf = t.slice(0, k).trim(); const innen = t.slice(k + 1, t.lastIndexOf(')'));
    let alias = null, hinweis = null;
    if (kopf.includes(':')) { [alias, kopf] = kopf.split(':').map(s => s.trim()); }
    if (kopf.includes('!')) { [kopf, hinweis] = kopf.split('!').map(s => s.trim()); }
    return { einbettung: { alias, name: kopf, hinweis, innen } };
  });
}

export function demoZeileFormen(tabelle, zeile, felder) {
  const out = {};
  for (const f of felder) {
    if (f.spalte) {
      if (f.spalte === '*') Object.assign(out, zeile);
      else {
        const t = f.spalte.replace(/::[a-z]+$/, '').split(':').map(x => x.trim());
        const quelle = t[t.length - 1], ziel = t[0];
        out[ziel] = zeile[quelle] === undefined ? null : zeile[quelle];
      }
      continue;
    }
    const e = f.einbettung; const schluessel = e.alias || e.name;
    // Ziel-Tabelle und Verknüpfung bestimmen
    let ziel = e.name, spalte = null;
    if (e.alias && zeile[e.name] !== undefined && /_id$|_by$/.test(e.name)) { spalte = e.name; ziel = DEMO_SPALTE_TABELLE[e.name] || e.alias; }
    if (e.hinweis) {
      const m = /_([a-z]+_id)_fkey$/.exec(e.hinweis) || /^([a-z_]+_id)$/.exec(e.hinweis);
      if (m) spalte = m[1];
    }
    if (!demoDb.tabellen[ziel] && DEMO_SPALTE_TABELLE[e.name]) ziel = DEMO_SPALTE_TABELLE[e.name];
    const innen = demoSelectZerlegen(e.innen);
    const fk = DEMO_FK[ziel];
    if (!spalte && fk && zeile[fk] !== undefined) spalte = fk;
    if (spalte && zeile[spalte] !== undefined) {           // n:1 – Objekt
      const z = demoTabelle(ziel).find(r => String(r.id) === String(zeile[spalte]));
      out[schluessel] = z ? demoZeileFormen(ziel, z, innen) : null;
    } else {                                              // 1:n – Liste
      const rueck = DEMO_FK[tabelle] || (tabelle.replace(/s$/, '') + '_id');
      out[schluessel] = demoTabelle(ziel).filter(r => String(r[rueck]) === String(zeile.id)).map(r => demoZeileFormen(ziel, r, innen));
    }
  }
  return out;
}

// ---------- Filter ----------
export function demoWert(v) {
  if (v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v;
}
export function demoGleich(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return a == null && b == null;
  return String(a) === String(b);
}
export function demoVergleich(a, b) {
  if (a == null) return b == null ? 0 : -1;
  if (b == null) return 1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  const na = Number(a), nb = Number(b);
  if (a !== '' && b !== '' && !isNaN(na) && !isNaN(nb) && typeof a !== 'boolean') return na - nb;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}
export function demoEnthaelt(feld, wert) {
  if (Array.isArray(feld)) return (Array.isArray(wert) ? wert : [wert]).every(w => feld.some(x => demoGleich(x, w) || JSON.stringify(x) === JSON.stringify(w)));
  if (feld && typeof feld === 'object' && wert && typeof wert === 'object')
    return Object.keys(wert).every(k => (typeof wert[k] === 'object' && wert[k] !== null) ? demoEnthaelt(feld[k], wert[k]) : demoGleich(feld[k], wert[k]));
  return false;
}
export function demoPruefe(zeile, op, spalte, wert) {
  const v = zeile[spalte];
  switch (op) {
    case 'eq': return demoGleich(v, wert);
    case 'neq': return !demoGleich(v, wert);
    case 'gt': return v != null && demoVergleich(v, wert) > 0;
    case 'gte': return v != null && demoVergleich(v, wert) >= 0;
    case 'lt': return v != null && demoVergleich(v, wert) < 0;
    case 'lte': return v != null && demoVergleich(v, wert) <= 0;
    case 'in': return (wert || []).some(w => demoGleich(v, w));
    case 'is': return wert === null ? v == null : v === wert;
    case 'like': case 'ilike': {
      const re = new RegExp('^' + String(wert).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[%*]/g, '.*') + '$', op === 'ilike' ? 'i' : '');
      return v != null && re.test(String(v));
    }
    case 'cs': case 'contains': return demoEnthaelt(v, wert);
    case 'ov': return Array.isArray(v) && (wert || []).some(w => v.some(x => demoGleich(x, w)));
    default: console.warn('[Demo] Filter unbekannt:', op); return true;
  }
}
// PostgREST-or-Text: "a.eq.1,b.is.null,and(c.eq.2,d.eq.3)"
export function demoOrPruefen(zeile, text) {
  const teile = []; let tiefe = 0, akt = '';
  for (const ch of text) {
    if (ch === '(') tiefe++;
    if (ch === ')') tiefe--;
    if (ch === ',' && tiefe === 0) { teile.push(akt); akt = ''; } else akt += ch;
  }
  if (akt) teile.push(akt);
  return teile.some(t => demoBedingung(zeile, t.trim()));
}
export function demoBedingung(zeile, t) {
  if (t.startsWith('and(')) return demoOrTeile(t.slice(4, -1)).every(x => demoBedingung(zeile, x));
  if (t.startsWith('or(')) return demoOrPruefen(zeile, t.slice(3, -1));
  const m = /^([a-z_0-9]+)\.(not\.)?([a-z]+)\.(.*)$/.exec(t);
  if (!m) return true;
  let wert = m[4];
  if (m[3] === 'in') wert = wert.replace(/^\(|\)$/g, '').split(',').map(s => demoWert(s.replace(/^"|"$/g, '')));
  else if (m[3] === 'cs' || m[3] === 'ov') wert = wert.replace(/^\{|\}$/g, '').split(',').filter(Boolean);
  else wert = demoWert(wert);
  const r = demoPruefe(zeile, m[3], m[1], wert);
  return m[2] ? !r : r;
}
export function demoOrTeile(text) {
  const teile = []; let tiefe = 0, akt = '';
  for (const ch of text) {
    if (ch === '(') tiefe++;
    if (ch === ')') tiefe--;
    if (ch === ',' && tiefe === 0) { teile.push(akt.trim()); akt = ''; } else akt += ch;
  }
  if (akt.trim()) teile.push(akt.trim());
  return teile;
}

// ---------- Abfrage (nachgebildeter PostgREST-Builder) ----------
// Spalten, die die echte Datenbank selbst füllt (Standardwerte), damit eingefügte Zeilen vollständig aussehen
export const DEMO_MIT_BESITZER = new Set(['gyms', 'map_route_interactions', 'sessions', 'log_entries', 'projects', 'goals',
  'route_activities', 'route_lists', 'route_private_names', 'project_videos', 'route_project_ends', 'social_settings',
  'challenge_participants', 'challenge_ascents', 'inbox_messages', 'community_merge_dismissed']);

export class DemoAbfrage {
  constructor(tabelle) {
    this.tabelle = tabelle; this.art = 'select'; this.felder = '*'; this.bed = []; this.sort = [];
    this.anzahl = null; this.nurKopf = false; this.lim = null; this.von = null; this.bis = null; this.einzel = null;
    this.daten = null; this.optionen = {}; this.zurueck = false;
  }
  select(felder = '*', opt = {}) {
    if (this.art === 'select') { this.felder = felder; this.anzahl = opt.count || null; this.nurKopf = !!opt.head; }
    else { this.zurueck = true; this.felder = felder; }
    return this;
  }
  insert(daten, opt = {}) { this.art = 'insert'; this.daten = daten; this.optionen = opt; return this; }
  upsert(daten, opt = {}) { this.art = 'upsert'; this.daten = daten; this.optionen = opt; return this; }
  update(daten, opt = {}) { this.art = 'update'; this.daten = daten; this.optionen = opt; return this; }
  delete(opt = {}) { this.art = 'delete'; this.optionen = opt; return this; }
  eq(s, w) { if (s.includes('.')) return this;   // Filter auf eingebettete Zeilen: die App sucht ihre eigenen ohnehin selbst heraus
    this.bed.push(z => demoPruefe(z, 'eq', s, w)); return this; }
  neq(s, w) { this.bed.push(z => demoPruefe(z, 'neq', s, w)); return this; }
  gt(s, w) { this.bed.push(z => demoPruefe(z, 'gt', s, w)); return this; }
  gte(s, w) { this.bed.push(z => demoPruefe(z, 'gte', s, w)); return this; }
  lt(s, w) { this.bed.push(z => demoPruefe(z, 'lt', s, w)); return this; }
  lte(s, w) { this.bed.push(z => demoPruefe(z, 'lte', s, w)); return this; }
  in(s, w) { this.bed.push(z => demoPruefe(z, 'in', s, w)); return this; }
  is(s, w) { this.bed.push(z => demoPruefe(z, 'is', s, w)); return this; }
  like(s, w) { this.bed.push(z => demoPruefe(z, 'like', s, w)); return this; }
  ilike(s, w) { this.bed.push(z => demoPruefe(z, 'ilike', s, w)); return this; }
  contains(s, w) { this.bed.push(z => demoPruefe(z, 'cs', s, w)); return this; }
  overlaps(s, w) { this.bed.push(z => demoPruefe(z, 'ov', s, w)); return this; }
  match(obj) { for (const k in obj) this.eq(k, obj[k]); return this; }
  or(text) { this.bed.push(z => demoOrPruefen(z, text)); return this; }
  not(s, op, w) {
    let wert = w;
    if (op === 'in' && typeof w === 'string') wert = w.replace(/^\(|\)$/g, '').split(',').map(x => demoWert(x.replace(/^"|"$/g, '')));
    else if (typeof w === 'string') wert = demoWert(w);
    this.bed.push(z => !demoPruefe(z, op, s, wert)); return this;
  }
  filter(s, op, w) { this.bed.push(z => demoBedingung(z, `${s}.${op}.${w}`)); return this; }
  order(s, opt = {}) { if (!opt.foreignTable && !opt.referencedTable) this.sort.push({ s, auf: opt.ascending !== false, nullsFirst: opt.nullsFirst }); return this; }
  limit(n) { this.lim = n; return this; }
  range(a, b) { this.von = a; this.bis = b; return this; }
  single() { this.einzel = 'single'; return this; }
  maybeSingle() { this.einzel = 'maybe'; return this; }
  abortSignal() { return this; }
  returns() { return this; }
  throwOnError() { return this; }
  then(ok, fehler) { return demoBereit.then(() => this._ausfuehren()).then(ok, fehler); }
  catch(f) { return this.then(x => x, f); }
  finally(f) { return this.then(x => { f(); return x; }, e => { f(); throw e; }); }

  _treffer() { return demoTabelle(this.tabelle).filter(z => this.bed.every(b => b(z))); }
  _ergebnis(zeilen) {
    const felder = demoSelectZerlegen(this.felder);
    let liste = zeilen.map(z => demoZeileFormen(this.tabelle, z, felder));
    if (this.einzel) {
      if (liste.length === 1) return { data: demoKopie(liste[0]), error: null, count: this.anzahl ? 1 : null };
      if (this.einzel === 'maybe' && liste.length === 0) return { data: null, error: null };
      return { data: null, error: { code: 'PGRST116', message: liste.length ? 'Mehrere Zeilen' : 'Keine Zeile', details: '' } };
    }
    return { data: demoKopie(liste), error: null, count: null };
  }
  _ausfuehren() {
    const tab = demoTabelle(this.tabelle);
    const ich = demoDb.ich && demoDb.ich.id;
    const jetzt = new Date().toISOString();
    if (this.art === 'select') {
      let zeilen = this._treffer();
      for (const o of this.sort.slice().reverse()) {
        zeilen = zeilen.slice().sort((a, b) => {
          const an = a[o.s] == null, bn = b[o.s] == null;
          if (an || bn) return an === bn ? 0 : (an ? (o.nullsFirst ?? !o.auf ? -1 : 1) : (o.nullsFirst ?? !o.auf ? 1 : -1));
          const c = demoVergleich(a[o.s], b[o.s]); return o.auf ? c : -c;
        });
      }
      const gesamt = zeilen.length;
      if (this.von != null) zeilen = zeilen.slice(this.von, this.bis + 1);
      if (this.lim != null) zeilen = zeilen.slice(0, this.lim);
      if (this.nurKopf) return { data: null, error: null, count: gesamt };
      const r = this._ergebnis(zeilen);
      if (this.anzahl) r.count = gesamt;
      return r;
    }
    if (this.art === 'insert' || this.art === 'upsert') {
      const neu = (Array.isArray(this.daten) ? this.daten : [this.daten]).map(d => demoKopie(d));
      const konflikt = (this.optionen.onConflict || 'id').split(',').map(s => s.trim());
      const ergebnis = [];
      for (const d of neu) {
        let alt = null;
        if (this.art === 'upsert') alt = tab.find(z => konflikt.every(k => d[k] !== undefined && demoGleich(z[k], d[k])));
        if (alt) {
          if (!this.optionen.ignoreDuplicates) Object.assign(alt, d, alt.updated_at !== undefined ? { updated_at: jetzt } : {});
          ergebnis.push(alt); continue;
        }
        const z = Object.assign({ id: demoId(), created_at: jetzt }, d);
        if (this.tabelle === 'challenge_ascents' && z.at === undefined) z.at = jetzt;
        if (z.updated_at === undefined && tab[0] && 'updated_at' in tab[0]) z.updated_at = jetzt;
        if (z.user_id === undefined && DEMO_MIT_BESITZER.has(this.tabelle)) z.user_id = ich;
        tab.push(z); ergebnis.push(z);
      }
      return this.zurueck ? this._ergebnis(ergebnis) : { data: null, error: null };
    }
    if (this.art === 'update') {
      const zeilen = this._treffer();
      for (const z of zeilen) Object.assign(z, demoKopie(this.daten));
      return this.zurueck ? this._ergebnis(zeilen) : { data: null, error: null, count: zeilen.length };
    }
    if (this.art === 'delete') {
      const zeilen = this._treffer();
      for (const z of zeilen) tab.splice(tab.indexOf(z), 1);
      return this.zurueck ? this._ergebnis(zeilen) : { data: null, error: null, count: zeilen.length };
    }
    return { data: null, error: null };
  }
}

// ---------- Serverfunktionen (RPC) ----------
// Eigene Nachbildungen für Funktionen, die Daten liefern; alles andere: still null (Aufrufe, die nur etwas ändern).
export const demoRpcFunktionen = {};
export const demoRpcGemeldet = new Set();
export async function demoRpc(name, args = {}) {
  await demoBereit;
  const f = demoRpcFunktionen[name];
  if (f) {
    try { return { data: demoKopie(await f(args)), error: null }; }
    catch (e) { console.warn('[Demo] rpc', name, e); return { data: null, error: { message: String(e && e.message || e) } }; }
  }
  if (demoDb.rpc && name in demoDb.rpc) return { data: demoKopie(demoDb.rpc[name]), error: null };
  if (!demoRpcGemeldet.has(name)) { demoRpcGemeldet.add(name); console.info('[Demo] rpc ohne Nachbildung:', name, args); }
  return { data: null, error: null };
}

// ---------- Stufe 2: Community, Freund*innen, Social Tab, Challenges ----------
// Vereinfachte Nachbildungen: in der Demo teilen alle alles (Freigaben an), sichtbar ist, was die Datenbank-Funktion liefern würde.
export const demoIch = () => demoDb.ich.id;
export const demoZeilen = (tab, f) => demoTabelle(tab).filter(f);
export const demoErste = (tab, f) => demoTabelle(tab).find(f) || null;
export const DEMO_DECKNAMEN = ['Quiet Gecko', 'Swift Lynx', 'Sly Heron', 'Calm Otter', 'Bold Ibex'];
export function demoDeckname(uid) {
  let h = 0; for (const ch of String(uid)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return DEMO_DECKNAMEN[h % DEMO_DECKNAMEN.length];
}
export const demoSocial = uid => demoErste('social_settings', s => s.user_id === uid);
export const demoAnon = uid => !!demoSocial(uid)?.anon;
export const demoFreunde = () => demoZeilen('friend_requests', r => r.status === 'accepted' && (r.sender_id === demoIch() || r.receiver_id === demoIch()))
  .map(r => (r.sender_id === demoIch() ? r.receiver_id : r.sender_id));
export const demoBefreundet = uid => demoFreunde().includes(uid);
// Name, wie die Community ihn zeigt: Deckname für Anonyme, außer für Freund*innen
export function demoAnzeigename(uid) {
  const p = demoErste('profiles', x => x.id === uid);
  if (uid !== demoIch() && demoAnon(uid) && !demoBefreundet(uid)) return demoDeckname(uid);
  return p ? p.username : null;
}
export const demoNameVerborgen = uid => uid !== demoIch() && demoAnon(uid) && !demoBefreundet(uid);
export const demoRoboter = uid => demoSocial(uid)?.robot || null;
export const DEMO_FREIGABEN = ['profile', 'here', 'tops', 'flash', 'projects', 'attempts', 'ratings', 'feel', 'goals'];
export const demoAlleSehen = () => Object.fromEntries(DEMO_FREIGABEN.map(f => [f, true]));
export const demoRoute = id => demoErste('gym_map_routes', r => r.id === id);
export const demoInCommunity = (route, cid) => {
  const g = route && demoErste('gyms', x => x.id === route.gym_id);
  return !!g && g.community_id === cid;
};
export const demoVorTagen = (iso, tage) => iso && Date.parse(iso) >= Date.now() - tage * 864e5;
export const demoStufe = grade => gradNummer(grade) || -1;

Object.assign(demoRpcFunktionen, {
  my_communities() {
    const me = demoIch();
    return demoZeilen('community_members', m => m.user_id === me).map(mine => {
      const co = demoErste('communities', c => c.id === mine.community_id);
      const rang = { admin: 0, routes: 1 };
      return {
        id: co.id, name: co.name, created_by: co.created_by, owner_id: co.created_by, owner_name: demoAnzeigename(co.created_by),
        members_can_invite: co.members_can_invite, my_role: mine.role, my_status: mine.status, my_alias: demoDeckname(me),
        invited_by: mine.invited_by, invited_by_name: mine.invited_by ? demoAnzeigename(mine.invited_by) : null,
        members: demoZeilen('community_members', m => m.community_id === co.id).map(m => ({
          user_id: m.user_id, username: demoAnzeigename(m.user_id), alias: demoNameVerborgen(m.user_id), avatar_url: null,
          robot: demoNameVerborgen(m.user_id) ? null : demoRoboter(m.user_id), role: m.role, status: m.status, joined_at: m.joined_at,
        })).sort((a, b) => (rang[a.role] ?? 2) - (rang[b.role] ?? 2) || String(a.username).localeCompare(String(b.username))),
        gyms: demoZeilen('gyms', g => g.community_id === co.id).map(g => ({ id: g.id, name: g.name, owner_id: g.user_id })),
      };
    });
  },
  community_merge_candidates: () => [],
  challenge_removal_info: () => [],
  visible_avatars: () => ({}),
  visible_robots({ p_ids }) {
    const o = {};
    for (const id of p_ids || []) { const r = demoRoboter(id); if (r) o[id] = r; }
    return o;
  },
  social_overview({ p_cid }) {
    const me = demoIch(), s = demoSocial(me);
    if (s && s.active === false) return { active: false };
    const members = demoZeilen('community_members', m => m.community_id === p_cid && m.status === 'accepted' && m.user_id !== me).map(m => {
      const x = demoSocial(m.user_id) || {};
      return { user_id: m.user_id, username: demoAnzeigename(m.user_id), alias: demoNameVerborgen(m.user_id), avatar_url: null,
        robot: demoRoboter(m.user_id), active: x.active !== false, bio: x.bio || null, instagram: x.instagram || null,
        here_since: x.here_since && demoVorTagen(x.here_since, 1 / 3) ? x.here_since : null, sees: demoAlleSehen() };
    }).sort((a, b) => String(a.username).toLowerCase().localeCompare(String(b.username).toLowerCase()));
    const groups = demoZeilen('community_groups', g => g.community_id === p_cid).map(g => {
      const mine = demoErste('community_group_members', x => x.group_id === g.id && x.user_id === me);
      if (!mine) return null;
      return { id: g.id, name: g.name, created_by: g.created_by, created_at: g.created_at, my_status: mine.status, invited_by: mine.invited_by,
        my_show_name: !!mine.show_name, my_share: mine.share || null,
        members: demoZeilen('community_group_members', x => x.group_id === g.id).map(x => ({ user_id: x.user_id, status: x.status })) };
    }).filter(Boolean);
    return { active: true, members, groups, me: { anon: !!s?.anon, alias: demoDeckname(me), alias_robot: null } };
  },
  social_feed({ p_cid }) {
    const me = demoIch(), items = [];
    const mates = new Set(demoZeilen('community_members', m => m.community_id === p_cid && m.status === 'accepted' && m.user_id !== me).map(m => m.user_id));
    for (const i of demoTabelle('map_route_interactions')) {
      if (!mates.has(i.user_id) || i.hidden_in_stats || !demoInCommunity(demoRoute(i.route_id), p_cid)) continue;
      if (/topped|flashed/.test(i.status) && demoVorTagen(i.topped_at, 14))
        items.push({ kind: 'ascent', user_id: i.user_id, route_id: i.route_id, status: i.status, attempts: i.attempts, rating: i.rating, feel: i.feel, at: i.topped_at });
      else if (i.status === 'project' && demoVorTagen(i.project_started_at, 14))
        items.push({ kind: 'project', user_id: i.user_id, route_id: i.route_id, at: i.project_started_at });
    }
    for (const z of demoTabelle('goals'))
      if (mates.has(z.user_id) && demoVorTagen(z.achieved_at, 14)) items.push({ kind: 'goal', user_id: z.user_id, type: z.type, params: z.params, at: z.achieved_at });
    for (const g of demoZeilen('community_groups', g => g.community_id === p_cid)) {
      const mine = demoErste('community_group_members', x => x.group_id === g.id && x.user_id === me);
      if (!mine) continue;
      if (mine.status === 'invited') items.push({ kind: 'invite', group_id: g.id, group_name: g.name, user_id: mine.invited_by, at: mine.created_at });
      else for (const x of demoZeilen('community_group_members', x => x.group_id === g.id && x.status === 'member' && x.user_id !== me && demoVorTagen(x.joined_at, 14)))
        items.push({ kind: 'joined', group_id: g.id, group_name: g.name, user_id: x.user_id, at: x.joined_at });
    }
    return items.filter(x => x.at).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 80);
  },
  social_route_activity({ p_cid, p_users, p_days = 7, p_route = null }) {
    const me = demoIch(), users = new Set((p_users || []).filter(u => u !== me)), tage = Math.min(Math.max(p_days || 7, 1), 14);
    const tagAnfang = iso => { const d = new Date(iso); d.setHours(0, 0, 0, 0); return d.toISOString(); };
    return demoTabelle('map_route_interactions').filter(i => users.has(i.user_id) && !i.hidden_in_stats && (!p_route || i.route_id === p_route)
        && demoInCommunity(demoRoute(i.route_id), p_cid) && i.status !== 'open')
      .map(i => {
        const at = (/topped|flashed/.test(i.status) ? i.topped_at : i.status === 'project' ? i.project_started_at : null) || i.updated_at;
        return { user_id: i.user_id, route_id: i.route_id, status: i.status, attempts: i.attempts, rating: i.rating, feel: i.feel,
          at: p_route ? tagAnfang(at) : at };
      })
      .filter(x => p_route || x.status === 'project' || demoVorTagen(x.at, tage));
  },
  friend_activity({ p_friend }) {
    if (!demoBefreundet(p_friend)) return null;
    const s = demoSocial(p_friend) || {};
    const here = s.here_since && demoVorTagen(s.here_since, 1 / 3) ? { gym_name: demoErste('gyms', g => g.id === s.here_gym_id)?.name, since: s.here_since } : null;
    const items = demoZeilen('map_route_interactions', i => i.user_id === p_friend && !i.hidden_in_stats && /topped|flashed|attempted/.test(i.status))
      .map(i => {
        const r = demoRoute(i.route_id) || {}, g = demoErste('gyms', x => x.id === r.gym_id) || {};
        return { status: i.status, attempts: i.attempts, rating: i.rating, feel: i.feel, grade: r.grade, hold_color: r.hold_color, name: r.name,
          sector_name: r.sector_name, gym_name: g.name, at: (/topped|flashed/.test(i.status) && i.topped_at) || i.updated_at };
      })
      .filter(x => demoVorTagen(x.at, 14)).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 100);
    return { profile: { bio: s.bio || null, instagram: s.instagram || null }, here, items,
      sees: { tops: true, flash: true, attempts: true, ratings: true, feel: true, here: true, profile: true } };
  },
  my_profile() {
    const p = demoErste('profiles', x => x.id === demoIch());
    return p ? { id: p.id, username: p.username, privacy_settings: p.privacy_settings || {} } : null;
  },
  friend_profile({ p_friend }) {
    const p = demoErste('profiles', x => x.id === p_friend), s = p?.privacy_settings || {};
    if (!p || !demoBefreundet(p_friend)) return null;
    const stats = !s.allOff && s.shareStats !== false, proj = !s.allOff && s.shareProjects !== false;
    return {
      privacy: { allOff: !!s.allOff, shareStats: stats, shareProjects: proj, statsSince: s.statsSince || null },
      activities: demoZeilen('map_route_interactions', i => i.user_id === p_friend && !i.hidden_in_stats && (i.status === 'project' ? proj : stats)),
      sessions: stats ? demoZeilen('sessions', x => x.user_id === p_friend && !x.hidden_in_stats) : []
    };
  },
  friend_search({ p_name }) {
    const n = String(p_name || '').trim().toLowerCase();
    const p = demoErste('profiles', x => String(x.username).toLowerCase() === n && (x.id === demoIch() || !demoAnon(x.id)));
    return p ? [{ id: p.id, username: p.username, disable_requests: false }] : [];
  },
  // Blockieren (js/melden.js); Meldungen verschickt die Demo nicht
  block_user({ p_user }) {
    const me = demoIch(), p = demoErste('profiles', x => x.id === p_user), t = demoTabelle('friend_requests');
    const befreundet = demoFreunde().includes(p_user);
    if (!demoErste('user_blocks', b => b.blocker_id === me && b.blocked_id === p_user))
      demoTabelle('user_blocks').push({ blocker_id: me, blocked_id: p_user, label: befreundet || !demoAnon(p_user) ? p?.username : demoDeckname(p_user), created_at: new Date().toISOString() });
    for (let i = t.length - 1; i >= 0; i--)
      if ((t[i].sender_id === me && t[i].receiver_id === p_user) || (t[i].sender_id === p_user && t[i].receiver_id === me)) t.splice(i, 1);
    return true;
  },
  unblock_user({ p_user }) {
    const t = demoTabelle('user_blocks'), i = t.findIndex(b => b.blocker_id === demoIch() && b.blocked_id === p_user);
    if (i >= 0) t.splice(i, 1);
    return i >= 0;
  },
  friend_request_send({ p_users }) {
    const me = demoIch(); let n = 0;
    for (const u of p_users || []) {
      if (demoErste('friend_requests', r => (r.sender_id === me && r.receiver_id === u) || (r.sender_id === u && r.receiver_id === me))) continue;
      demoTabelle('friend_requests').push({ id: demoId(), sender_id: me, receiver_id: u, status: 'pending', created_at: new Date().toISOString() }); n++;
    }
    return n;
  },
  remove_friend({ p_friend }) {
    const me = demoIch(), t = demoTabelle('friend_requests');
    for (let i = t.length - 1; i >= 0; i--)
      if ((t[i].sender_id === me && t[i].receiver_id === p_friend) || (t[i].sender_id === p_friend && t[i].receiver_id === me)) t.splice(i, 1);
    return null;
  },
  my_friend_invite: () => 'demo',
  my_community_link: () => 'demo',
  // Route senden (17zl): zwei Beispiele, einmalig aus den Demo-Personen gebaut
  route_send_targets({ p_cid }) {
    const me = demoIch(), n = uid => demoZeilen('route_sends', x => x.sender_id === me && x.recipient_id === uid).length;
    return demoZeilen('community_members', m => m.community_id === p_cid && m.status === 'accepted' && m.user_id !== me && demoSocial(m.user_id)?.active !== false && !demoAnon(m.user_id))
      .map(m => ({ user_id: m.user_id, friend: demoBefreundet(m.user_id), score: n(m.user_id), group_only: false }))
      .sort((a, b) => b.score - a.score || Number(b.friend) - Number(a.friend));
  },
  send_route({ p_route, p_cid, p_group, p_users, p_text }) {
    const me = demoIch(), ids = p_users || demoZeilen('community_group_members', x => x.group_id === p_group && x.status === 'member' && x.user_id !== me).map(x => x.user_id);
    const neu = ids.filter(u => !demoErste('route_sends', x => x.sender_id === me && x.recipient_id === u && x.route_id === p_route));
    neu.forEach(u => demoTabelle('route_sends').push({ id: demoId(), sender_id: me, recipient_id: u, route_id: p_route, community_id: p_cid, group_id: p_group, text: p_text || '', created_at: new Date().toISOString() }));
    return { sent: ids.length, repeat: ids.length - neu.length };
  },
  route_sends_inbox({ p_cid }) {
    const me = demoIch(), t = demoTabelle('route_sends');
    if (!t.some(x => x.recipient_id === me)) {
      const leute = demoFreunde().filter(u => !demoAnon(u)), offen = demoZeilen('gym_map_routes', r => !r.archived_at && demoInCommunity(r, p_cid)
        && !demoErste('map_route_interactions', i => i.route_id === r.id && i.user_id === me && /topped|flashed/.test(i.status)));
      (window.getLang?.() === 'en' ? ['The last move is nasty. Have fun!', 'Totally your style'] : ['Der letzte Zug ist fies. Viel Spaß!', 'Genau dein Stil']).forEach((text, i) => {
        if (leute[i] && offen[i * 7]) t.push({ id: demoId(), sender_id: leute[i], recipient_id: me, route_id: offen[i * 7].id, community_id: p_cid, group_id: null, text, created_at: new Date(Date.now() - (i * 26 + 3) * 36e5).toISOString() });
      });
    }
    const stumm = demoZeilen('message_mutes', m => m.user_id === me).map(m => m.from_user);
    return t.filter(x => x.recipient_id === me && x.community_id === p_cid && !stumm.includes(x.sender_id))
      .map(x => ({ id: x.id, user_id: x.sender_id, username: demoAnzeigename(x.sender_id), route_id: x.route_id, text: x.text, group_id: x.group_id, at: x.created_at, read: !!x.read_at }));
  },
  route_send_read({ p_ids }) { demoZeilen('route_sends', x => (p_ids || []).includes(x.id)).forEach(x => { x.read_at = new Date().toISOString(); }); },
  community_stats() {
    const me = demoIch();
    return demoZeilen('community_members', m => m.user_id === me && m.status === 'accepted').map(({ community_id: cid }) => {
      const co = demoErste('communities', c => c.id === cid);
      const mitglieder = demoZeilen('community_members', m => m.community_id === cid && m.status === 'accepted').map(m => m.user_id);
      const routen = demoZeilen('gym_map_routes', r => demoInCommunity(r, cid));
      const rIds = new Map(routen.map(r => [r.id, r]));
      const ia = demoZeilen('map_route_interactions', i => rIds.has(i.route_id) && mitglieder.includes(i.user_id) && !i.hidden_in_stats);
      const top = i => /topped|flashed/.test(i.status), klettern = r => r.climb_data != null;
      const grades = {};
      for (const i of ia) { const r = rIds.get(i.route_id); if (top(i) && !klettern(r) && r.grade) grades[r.grade] = (grades[r.grade] || 0) + 1; }
      return {
        community_id: cid, name: co.name, gyms: demoZeilen('gyms', g => g.community_id === cid).map(g => g.name).sort(),
        members: mitglieder.length, hidden_members: 0,
        active_routes: routen.filter(r => !r.archived_at).length,
        active_routes_topped: new Set(ia.filter(i => top(i) && !rIds.get(i.route_id).archived_at).map(i => i.route_id)).size,
        tops: ia.filter(top).length, flashes: ia.filter(i => i.status === 'flashed').length,
        tops_30d: ia.filter(i => top(i) && demoVorTagen(i.topped_at || i.updated_at, 30)).length,
        active_members_30d: new Set(ia.filter(i => i.status !== 'open' && demoVorTagen(i.topped_at || i.updated_at, 30)).map(i => i.user_id)).size,
        projects: ia.filter(i => i.status === 'project' && !rIds.get(i.route_id).archived_at).length,
        boulder_grades: grades, climb_tops: ia.filter(i => top(i) && klettern(rIds.get(i.route_id))).length,
      };
    });
  },
  route_rating_summary() {
    const je = new Map();
    for (const i of demoTabelle('map_route_interactions')) {
      if (!(i.rating >= 1 && i.rating <= 5) && !i.feel) continue;
      const a = je.get(i.route_id) || { r: [], soft: 0, fair: 0, hard: 0, nf: 0 };
      if (i.rating >= 1 && i.rating <= 5) a.r.push(i.rating);
      if (i.feel) { a[i.feel]++; a.nf++; }
      je.set(i.route_id, a);
    }
    const aus = [];
    for (const [route_id, a] of je) {
      if (a.r.length < 3 && a.nf < 3) continue;
      aus.push({ route_id, avg: a.r.length >= 3 ? Math.round(a.r.reduce((s, x) => s + x, 0) / a.r.length * 100) / 100 : null,
        count: a.r.length >= 3 ? a.r.length : 0, feel: a.nf >= 3 ? { soft: a.soft, fair: a.fair, hard: a.hard } : null });
    }
    return aus;
  },
  route_lists_shared({ p_gym }) {
    const me = demoIch(), g = demoErste('gyms', x => x.id === p_gym);
    if (!g || !g.community_id) return [];
    return demoZeilen('route_lists', l => l.gym_id === p_gym && l.user_id !== me && l.audience !== 'me').map(l => ({
      id: l.id, user_id: l.user_id, username: demoAnzeigename(l.user_id), name: l.name, updated_at: l.updated_at,
      items: demoZeilen('route_list_items', i => i.list_id === l.id).sort((a, b) => a.position - b.position).map(i => {
        const r = demoRoute(i.route_id) || {};
        return { route_id: i.route_id, note: i.note, position: i.position, grade: r.grade, hold_color: r.hold_color, name: r.name,
          sector_name: r.sector_name, archived_at: r.archived_at || null };
      }),
    })).sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
  },
  social_set_anon({ p_on }) {
    const me = demoIch(); let s = demoSocial(me);
    if (!s) demoTabelle('social_settings').push(s = { user_id: me, active: true });
    s.anon = !!p_on;
    return { anon: s.anon, alias: demoDeckname(me) };
  },
  community_group_show_name({ p_group, p_on }) {
    const m = demoErste('community_group_members', x => x.group_id === p_group && x.user_id === demoIch());
    if (m) m.show_name = !!p_on;
    return null;
  },
  community_group_set_share({ p_group, p_share }) {
    const m = demoErste('community_group_members', x => x.group_id === p_group && x.user_id === demoIch());
    if (m) m.share = p_share;
    return null;
  },
  community_group_create({ p_cid, p_name, p_users }) {
    const me = demoIch(), id = demoId(), jetzt = new Date().toISOString();
    demoTabelle('community_groups').push({ id, community_id: p_cid, name: p_name, created_by: me, created_at: jetzt });
    demoTabelle('community_group_members').push({ group_id: id, user_id: me, status: 'member', invited_by: me, created_at: jetzt, joined_at: jetzt, show_name: false, share: null });
    for (const u of p_users || []) demoTabelle('community_group_members').push({ group_id: id, user_id: u, status: 'invited', invited_by: me, created_at: jetzt, joined_at: null, show_name: false, share: null });
    return id;
  },
  community_group_invite({ p_group, p_users }) {
    const jetzt = new Date().toISOString(); let n = 0;
    for (const u of p_users || []) {
      if (demoErste('community_group_members', x => x.group_id === p_group && x.user_id === u)) continue;
      demoTabelle('community_group_members').push({ group_id: p_group, user_id: u, status: 'invited', invited_by: demoIch(), created_at: jetzt, joined_at: null, show_name: false, share: null }); n++;
    }
    return n;
  },
  community_group_respond({ p_group, p_accept }) {
    const t = demoTabelle('community_group_members'), i = t.findIndex(x => x.group_id === p_group && x.user_id === demoIch());
    if (i < 0) return null;
    if (p_accept) Object.assign(t[i], { status: 'member', joined_at: new Date().toISOString() }); else t.splice(i, 1);
    return null;
  },
  community_group_leave({ p_group }) {
    const t = demoTabelle('community_group_members'), i = t.findIndex(x => x.group_id === p_group && x.user_id === demoIch());
    if (i >= 0) t.splice(i, 1);
    if (!t.some(x => x.group_id === p_group && x.status === 'member')) {
      const g = demoTabelle('community_groups'), j = g.findIndex(x => x.id === p_group); if (j >= 0) g.splice(j, 1);
    }
    return null;
  },
  community_group_rename({ p_group, p_name }) {
    const g = demoErste('community_groups', x => x.id === p_group); if (g) g.name = p_name;
    return null;
  },
  community_log_activity: () => null,
  // Challenges: Fortschritt aus meinen Durchstiegen im Zeitraum (wie challenge_recalc, vereinfacht)
  refresh_challenge_progress({ p_challenge_id }) {
    const me = demoIch(), c = demoErste('challenges', x => x.id === p_challenge_id);
    const p = demoErste('challenge_participants', x => x.challenge_id === p_challenge_id && x.user_id === me && x.status === 'accepted');
    if (!c || !p) return null;
    if (c.type === 'streak') {   // Serie (wie challenge_recalc in supabase_challenge_streak.sql, ohne Sonderfälle nach dem Ende)
      const von = weekStartIso(Date.parse(c.start_date)), bis = localIsoOf(new Date(c.end_date));
      const folge = demoZeilen('gym_map_routes', r => r.gym_id === c.gym_id && demoStufe(r.grade) === c.grade_filter && r.set_date && r.set_date >= von && r.set_date <= bis)
        .map(r => {
          const st = demoErste('map_route_interactions', i => i.route_id === r.id && i.user_id === me)?.status || 'open';
          const s = /topped|flashed/.test(st) && (c.streak_mode === 'top' || st === 'flashed') ? 0 : (c.streak_mode !== 'top' && st !== 'open') || r.archived_at ? 2 : 1;
          const i = demoErste('map_route_interactions', i => i.route_id === r.id && i.user_id === me) || {};
          return { s: ['done', 'open', 'broken'][s], r: { id: r.id, setDate: r.set_date, archivedAt: r.archived_at,
            interaction: { status: st, toppedAt: i.topped_at, projectAt: i.project_started_at, updatedAt: i.updated_at } } };
        });
      const acts = demoZeilen('route_activities', a => a.user_id === me).map(actFromRow);
      let cur = 0, best = 0;
      for (const x of streakOrder(folge, c.streak_mode !== 'top', acts)) { if (x.s === 'done') best = Math.max(best, ++cur); else if (x.s === 'broken') cur = 0; }
      p.progress = best; p.streak_current = cur; p.target = c.target_count || 0;
      if (c.target_count && best >= c.target_count) p.completed_at = p.completed_at || new Date().toISOString();
      return null;
    }
    const von = c.duration_minutes ? p.started_at : c.start_date;
    const bis = c.duration_minutes && p.started_at ? new Date(Date.parse(p.started_at) + c.duration_minutes * 6e4).toISOString() : c.end_date;
    const zaehl = c.type === 'count', nurFlash = zaehl && c.streak_mode !== 'top';   // Sammeln (supabase_challenge_count.sql)
    const passt = r => !zaehl ? demoStufe(r.grade) === c.grade_filter
      : (c.grade_filter == null && c.grade_max == null) || (demoStufe(r.grade) > 0 && (c.grade_filter == null || demoStufe(r.grade) >= c.grade_filter) && (c.grade_max == null || demoStufe(r.grade) <= c.grade_max));
    const routen = c.type === 'specific'
      ? demoZeilen('challenge_routes', x => x.challenge_id === c.id).map(x => demoRoute(x.route_id)).filter(Boolean)
      : demoZeilen('gym_map_routes', r => r.gym_id === c.gym_id && passt(r));
    const ids = new Set(routen.map(r => r.id));
    const aktiv = routen.filter(r => !r.archived_at).length;
    const geschafft = new Set();
    if (von) for (const i of demoTabelle('map_route_interactions'))
      if (i.user_id === me && ids.has(i.route_id) && (nurFlash ? i.status === 'flashed' : /topped|flashed/.test(i.status)) && i.topped_at
          && Date.parse(i.topped_at) >= Date.parse(von) && (!bis || Date.parse(i.topped_at) <= Date.parse(bis))) geschafft.add(i.route_id);
    if (!nurFlash) for (const a of demoZeilen('challenge_ascents', a => a.challenge_id === c.id && a.user_id === me)) geschafft.add(a.route_id);
    const ziel = zaehl ? (c.target_count || 0) : c.type === 'specific' ? aktiv : Math.max(1, Math.ceil(aktiv * (c.target_percent || 100) / 100));
    p.progress = geschafft.size; p.target = ziel;
    p.completed_at = ziel && p.progress >= ziel ? (p.completed_at || new Date().toISOString()) : zaehl ? p.completed_at || null : null;
    return null;
  },
  get_challenge_leaderboard({ p_challenge_id }) {
    demoRpcFunktionen.refresh_challenge_progress({ p_challenge_id });
    const me = demoIch(), c = demoErste('challenges', x => x.id === p_challenge_id);
    if (!c) return [];
    const g = demoErste('gyms', x => x.id === c.gym_id);
    return demoZeilen('challenge_participants', p => p.challenge_id === p_challenge_id && /accepted|invited/.test(p.status)).map(p => {
      const hid = p.hide_progress && p.user_id !== me;
      const name = p.lb_alias && g?.community_id && p.user_id !== me && !demoBefreundet(p.user_id) ? demoDeckname(p.user_id) : demoAnzeigename(p.user_id);
      return { user_id: p.user_id, username: name, status: p.status, role: p.role, progress: hid ? null : p.progress, target: hid ? null : p.target,
        started_at: hid ? null : p.started_at, completed_at: hid ? null : p.completed_at,
        duration_seconds: !hid && c.duration_minutes && p.completed_at && p.started_at ? Math.round((Date.parse(p.completed_at) - Date.parse(p.started_at)) / 1000) : null,
        hidden: !!p.hide_progress, lb_mode: p.user_id === me ? (p.hide_progress ? 'private' : p.lb_alias ? 'alias' : 'name') : null, _hid: hid };
    }).sort((a, b) => (a.status !== 'accepted') - (b.status !== 'accepted') || a._hid - b._hid
      || (!a.completed_at) - (!b.completed_at) || (Date.parse(a.completed_at || 0) - Date.parse(b.completed_at || 0))
      || (b.progress || 0) - (a.progress || 0) || String(a.username).localeCompare(String(b.username)))
      .map(({ _hid, ...x }) => x);
  },
  challenge_set_hide_progress({ p_challenge_id, p_hide }) {
    const p = demoErste('challenge_participants', x => x.challenge_id === p_challenge_id && x.user_id === demoIch()); if (p) p.hide_progress = !!p_hide;
    return null;
  },
  challenge_set_lb_mode({ p_challenge_id, p_mode }) {
    const p = demoErste('challenge_participants', x => x.challenge_id === p_challenge_id && x.user_id === demoIch());
    if (p) { p.hide_progress = p_mode === 'private'; p.lb_alias = p_mode === 'alias'; }
    return null;
  },
  join_official_challenge({ p_challenge_id }) {
    const me = demoIch(), jetzt = new Date().toISOString();
    let p = demoErste('challenge_participants', x => x.challenge_id === p_challenge_id && x.user_id === me);
    if (!p) demoTabelle('challenge_participants').push(p = { challenge_id: p_challenge_id, user_id: me, role: 'member', invited_by: null,
      progress: 0, target: null, completed_at: null, created_at: jetzt, hide_progress: false, lb_alias: false });
    Object.assign(p, { status: 'accepted', started_at: p.started_at || jetzt, responded_at: jetzt });
    demoRpcFunktionen.refresh_challenge_progress({ p_challenge_id });
    return null;
  },
  start_challenge({ p_challenge_id }) {
    const p = demoErste('challenge_participants', x => x.challenge_id === p_challenge_id && x.user_id === demoIch());
    if (p && !p.started_at) p.started_at = new Date().toISOString();
    return null;
  },
  respond_to_challenge_invite({ p_challenge_id, p_accept }) {
    const p = demoErste('challenge_participants', x => x.challenge_id === p_challenge_id && x.user_id === demoIch());
    if (p) Object.assign(p, { status: p_accept ? 'accepted' : 'declined', responded_at: new Date().toISOString(), started_at: p_accept ? (p.started_at || new Date().toISOString()) : p.started_at });
    return null;
  },
  leave_challenge({ p_challenge_id }) {
    const t = demoTabelle('challenge_participants'), i = t.findIndex(x => x.challenge_id === p_challenge_id && x.user_id === demoIch());
    if (i >= 0) t.splice(i, 1);
    return null;
  },
  delete_challenge({ p_challenge_id }) {
    for (const tab of ['challenge_participants', 'challenge_routes', 'challenge_ascents']) {
      const t = demoTabelle(tab); for (let i = t.length - 1; i >= 0; i--) if (t[i].challenge_id === p_challenge_id) t.splice(i, 1);
    }
    const t = demoTabelle('challenges'), i = t.findIndex(x => x.id === p_challenge_id); if (i >= 0) t.splice(i, 1);
    return null;
  },
});

// ---------- Anmeldung ----------
export const demoAuthBeobachter = [];
export function demoSitzung() {
  return { access_token: 'demo', token_type: 'bearer', expires_in: 3600 * 24, refresh_token: 'demo', user: demoDb.ich };
}
export function demoAuthMelden(ereignis) {
  const s = demoSitzung();
  for (const cb of demoAuthBeobachter) setTimeout(() => cb(ereignis, s), 0);
}
export function demoNichtMoeglich() { return { data: { user: null, session: null }, error: { message: DEMO_NICHT_MOEGLICH } }; }

// Demo beenden: zurück zur Website (Startseite ohne ?demo), der Speicher im RAM ist damit weg
export function demoBeenden() { location.href = location.pathname + '#landing'; }
// Begrüßung beim Start (gekürzt 28.12.2026): sobald die App bereit ist (html[data-app="bereit"])
export const DEMO_WILLKOMMEN = 'Willkommen in der Demo!\n\nDas ist eine Beispielhalle mit erfundenen Personen. Probier alles aus, gespeichert wird nichts.';
// – und zusammen mit der App: Es liegt schon offen, wenn das Logo ausblendet (Nutzer*in 31.12.2026: nicht erst nach der App).
// Das Logo liegt dabei darüber (z-index von body.splash-blende #landing), das Fenster steht also nie auf dem Logo.
export function demoBegruessen() {
  const html = document.documentElement, k = document.body.classList;
  const fertig = () => html.dataset.app === 'bereit' && !k.contains('auth-pending');
  const zeigen = () => uiAlert(DEMO_WILLKOMMEN, { ok: 'Los geht\'s' });
  if (fertig()) return zeigen();
  const beob = new MutationObserver(() => { if (fertig()) { beob.disconnect(); zeigen(); } });
  beob.observe(html, { attributes: true, attributeFilter: ['data-app'] });
  beob.observe(document.body, { attributes: true, attributeFilter: ['class'] });
}
if (DEMO_AKTIV) demoBegruessen();

// Beta-Videos und Instagram-Profile der Demo-Personen sind nur Beispiele: nicht öffnen, sondern kurz erklären
export const DEMO_LINK_HINWEIS = 'Das ist ein Beispiel-Link aus der Demo. In deinem eigenen Konto öffnet sich hier das Video bzw. Profil auf Instagram, YouTube oder TikTok.';
export const DEMO_LINK_HOSTS = /(^|\.)(instagram\.com|youtube\.com|youtu\.be|tiktok\.com)$/i;
export function demoLinkAbfangen(e) {
  const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
  if (!a) return;
  let host = '';
  try { host = new URL(a.href, location.href).hostname; } catch (err) { return; }
  if (!DEMO_LINK_HOSTS.test(host)) return;
  e.preventDefault(); e.stopPropagation();
  uiAlert(DEMO_LINK_HINWEIS, { ok: 'Verstanden' });
}
if (DEMO_AKTIV) document.addEventListener('click', demoLinkAbfangen, true);
// Plakette „Demo“ (unten links): erklärt die Demo und bietet die Registrierung an
export async function demoHinweisOeffnen() {
  const ja = await uiConfirm('Das ist die Demo von Boulderlytics. Probier alles aus – nichts wird gespeichert, beim Neuladen ist alles wieder wie am Anfang.\n\nGefällt dir die App? Leg dir ein kostenloses Konto an und bau deine Halle nach.',
    { ok: 'Kostenlos registrieren', cancel: 'Weiter erkunden' });
  if (ja) demoBeenden();
}

export function demoClientErstellen() {
  const auth = {
    async getSession() { await demoBereit; return { data: { session: demoSitzung() }, error: null }; },
    async getUser() { await demoBereit; return { data: { user: demoKopie(demoDb.ich) }, error: null }; },
    onAuthStateChange(cb) {
      demoAuthBeobachter.push(cb);
      demoBereit.then(() => setTimeout(() => cb('INITIAL_SESSION', demoSitzung()), 0));
      return { data: { subscription: { unsubscribe() { const i = demoAuthBeobachter.indexOf(cb); if (i >= 0) demoAuthBeobachter.splice(i, 1); } } } };
    },
    async updateUser(attr = {}) {
      await demoBereit;
      if (attr.email || attr.password) return { data: { user: demoKopie(demoDb.ich) }, error: { message: DEMO_NICHT_MOEGLICH } };
      if (attr.data) demoDb.ich.user_metadata = Object.assign({}, demoDb.ich.user_metadata, demoKopie(attr.data));
      demoAuthMelden('USER_UPDATED');
      return { data: { user: demoKopie(demoDb.ich) }, error: null };
    },
    async refreshSession() { await demoBereit; return { data: { session: demoSitzung(), user: demoDb.ich }, error: null }; },
    async signOut() { demoBeenden(); return { error: null }; },
    async signInWithPassword() { return demoNichtMoeglich(); },
    async signUp() { return demoNichtMoeglich(); },
    async signInWithOtp() { return demoNichtMoeglich(); },
    async resend() { return demoNichtMoeglich(); },
    async resetPasswordForEmail() { return demoNichtMoeglich(); },
  };
  const storage = {
    from() {
      return {
        async upload() { return { data: null, error: { message: DEMO_NICHT_MOEGLICH } }; },
        async remove() { return { data: [], error: null }; },
        getPublicUrl(p) { return { data: { publicUrl: p } }; },
        async createSignedUrl(p) { return { data: { signedUrl: p }, error: null }; },
      };
    },
  };
  return { auth, storage, from: t => new DemoAbfrage(t), rpc: (n, a) => demoRpc(n, a), demo: true };
}
