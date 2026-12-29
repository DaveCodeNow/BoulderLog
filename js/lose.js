// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './projekte-sessions.js'; // Ladereihenfolge: dieses Modul läuft direkt nach projekte-sessions.js
import { currentAuthUser, isoLocalDate, loadStorage, routeActivities, routeIsClimb, saveStorage, sessions,
  todayLocalIso, uiLocale } from './kern.js';
import { renderAllViews } from './sync.js';
import { partnerUiRole } from './navigation.js';
import { escapeHtmlText, jsAttrArg } from './routen.js';
import { closeModal, openModal, showAppToast } from './anmeldung.js';
import { saveSeenToAccount, seenAccount } from './startseite.js';
import { LOOSE_DAYS, addActsToSession, looseActGroups, markActsBackfill, openSessionModalFor, routeActGroups,
  routeActResultHtml, sessionDateLabel, sessionRouteRowHtml } from './projekte-sessions.js';
// ---------- Ende Importe ----------
// Boulderlytics – Routen ohne Session (24.12.2026): Frage auf der Startseite, schmaler Hinweis, Liste mit Zuweisen/„Früher“
// Daten: looseActGroups, addActsToSession, markActsBackfill (js/projekte-sessions.js). Legt nie selbst etwas an.

// Weggeklickt: Frage je Tag + Halle (looseSkip), Hinweis bis neue Routen dazukommen (looseBar) – angemeldet im Konto
export const LOOSE_SKIP_KEY = 'boulder_loose_skip', LOOSE_BAR_KEY = 'boulder_loose_bar';
export const looseUi = { pick: '', sess: '', more: false, open: '', off: new Set(), alle: '' };   // offene Session-Auswahl, Session, Tag; abgewählte Einträge; Startseite: Tag mit allen Routen
export const LOOSE_HOME_MAX = 4;   // so viele Routen stehen auf der Startseite gleich da
export const looseReady = () => !currentAuthUser || !!seenAccount;
export function looseSkipped() {
  const l = currentAuthUser ? seenAccount?.looseSkip : loadStorage(LOOSE_SKIP_KEY, []);
  return Array.isArray(l) ? l : [];
}
export function looseCurrent() {
  const skip = looseSkipped();
  return looseActGroups().find(g => !skip.includes(g.key)) || null;
}
export const looseCount = list => list.reduce((n, g) => n + g.groups.length, 0);
export const looseCountText = n => n === 1 ? '1 Route ohne Session' : `${n} Routen ohne Session`;

// ---------- Session-Auswahl: Antippen zeigt, welche Routen schon in der Session sind ----------
export function looseSessionsHtml(g) {
  const dist = s => Math.abs(Date.parse(String(s.date).slice(0, 10) + 'T12:00:00') - Date.parse(g.day + 'T12:00:00'));
  const all = sessions.filter(s => s.gym === g.gym && s.date).sort((a, b) => dist(a) - dist(b));
  const list = looseUi.more ? all.slice(0, 30) : all.slice(0, 5);
  return `<div class="divide-y divide-slate-700/60 border-t border-slate-700/60">${list.map(s => {
    const id = String(s.id), on = looseUi.sess === id, rs = routeActGroups(routeActivities.filter(a => a.sessionId === id));
    return `<div><button type="button" data-on-click="looseSessToggle(${jsAttrArg(id)})" aria-expanded="${on}" class="ico-cur w-full flex items-center justify-between gap-2 text-left text-[13px] ${on ? 'text-slate-100 font-semibold' : 'text-slate-200'} hover:text-emerald-400 py-3 transition">
        <span>${escapeHtmlText(sessionDateLabel(s))}</span><span class="text-xs font-normal text-slate-500">${rs.length ? `${rs.length} ${rs.length === 1 ? 'Route' : 'Routen'}` : 'ohne Routen'} ${on ? '▴' : '▾'}</span></button>
      ${on ? `<div class="pb-3"><div class="lose-routen max-h-56 overflow-y-auto overscroll-contain">${rs.map(r => sessionRouteRowHtml(r.route, routeActResultHtml(r.acts), false)).join('')}</div>
        <button type="button" data-on-click="looseAssign(${jsAttrArg(g.key)}, ${jsAttrArg(id)})" class="mt-2 w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-2.5 rounded-lg text-xs transition">Dieser Session zuweisen</button></div>` : ''}</div>`;
  }).join('')}${all.length > list.length && !looseUi.more ? '<button type="button" data-on-click="looseSessMore()" class="w-full text-xs text-slate-400 hover:text-emerald-400 py-2.5 transition">Weitere Sessions</button>' : ''}</div>`;
}
export function looseHasSessions(g) { return sessions.some(s => s.gym === g.gym && s.date); }
export function looseSameDay(g) { return sessions.find(s => s.gym === g.gym && String(s.date).slice(0, 10) === g.day); }
export function loosePickToggle(key) {
  const open = looseUi.pick !== key, g = open && looseActGroups(null).find(x => x.key === key);
  looseUi.pick = open ? key : ''; looseUi.more = false;
  looseUi.sess = g ? String(looseSameDay(g)?.id || '') : '';   // Session vom selben Tag gleich aufgeklappt
  renderLoose();
}
export function looseSessToggle(id) { looseUi.sess = looseUi.sess === id ? '' : id; renderLoose(); }
export function looseSessMore() { looseUi.more = true; renderLoose(); }

// ---------- Aktionen (Startseite: alle Routen des Tages, Liste: nur die angehakten) ----------
export function loosePicked(key) {
  const g = looseActGroups(null).find(x => x.key === key);
  return g ? { ...g, acts: g.acts.filter(a => !looseUi.off.has(a.id)) } : null;
}
export function looseCreate(key) {
  const g = loosePicked(key);
  if (!g || !g.acts.length) return;
  closeModal('loose-modal');
  openSessionModalFor(g.gym, g.day, g.acts.map(a => a.id));
}
export async function looseAssign(key, sessionId) {
  const g = loosePicked(key);
  if (!g || !g.acts.length || !await addActsToSession(g.acts, sessionId)) return;
  looseUi.pick = ''; looseUi.sess = ''; looseUi.off.clear();   // was übrig bleibt, ist wieder angehakt
  showAppToast(routeActGroups(g.acts).length === 1 ? 'Route zur Session hinzugefügt.' : 'Routen zur Session hinzugefügt.');
  renderAllViews();
}
// key leer = alle. „Früher“ = zählt für Stand und Pyramide, aber ohne Datum (nachgetragen, markActsBackfill)
export async function looseEarlier(key = '') {
  const acts = key ? loosePicked(key)?.acts || [] : looseActGroups(null).flatMap(g => g.acts);
  const n = key ? routeActGroups(acts).length : looseCount(looseActGroups(null));
  if (!n || !await uiConfirm(`${n === 1 ? '1 Route' : `${n} Routen`} als „Früher“ speichern?\n\nZählt für deinen Stand und die Pyramide, aber nicht für Sessions, Challenges und Zeiträume. Das Datum geht dabei verloren.`)) return;
  await markActsBackfill(acts);
  looseUi.pick = ''; looseUi.sess = ''; looseUi.off.clear();   // was übrig bleibt, ist wieder angehakt
  showAppToast('Als „Früher“ gespeichert.');
  renderAllViews();
}

// ---------- Startseite: Frage bzw. schmaler Hinweis ----------
export function renderHomeLoose() {
  const box = document.getElementById('home-loose');
  if (!box) return;
  const all = looseActGroups(null), total = looseCount(all);
  const lb = document.getElementById('lb-loose-btn');
  if (lb) { lb.classList.toggle('hidden', !total); lb.textContent = looseCountText(total); }
  // angemeldet erst, wenn der Stand aus dem Konto da ist – sonst blitzt Weggeklicktes auf
  const show = partnerUiRole === 'user' && looseReady(), g = show ? looseCurrent() : null;
  const barHide = (currentAuthUser ? seenAccount?.looseBar : loadStorage(LOOSE_BAR_KEY, '')) || '';
  const bar = show && !g && sessions.length && all.some(x => x.day > barHide);
  box.classList.toggle('hidden', !g && !bar);
  if (bar) {
    box.innerHTML = `<div class="kasten schmal flex items-center">
        <button type="button" data-on-click="openLooseModal()" class="flex-1 min-w-0 flex items-center justify-between gap-2 py-3 text-left"><span class="text-[13px] text-slate-200">${looseCountText(total)}</span><span class="text-xs font-semibold text-emerald-400">Ansehen</span></button>
        <button type="button" data-on-click="looseBarDismiss()" class="flex-shrink-0 w-10 h-10 text-slate-500 hover:text-slate-200" title="Ausblenden" aria-label="Ausblenden">✕</button>
      </div>`;
    return;
  }
  if (!g) { box.innerHTML = ''; return; }
  const n = g.groups.length, days = Math.round((Date.parse(todayLocalIso() + 'T12:00:00') - Date.parse(g.day + 'T12:00:00')) / 864e5);
  const when = days === 1 ? 'gestern' : days === 2 ? 'vorgestern' : `am ${new Date(g.day + 'T12:00:00').toLocaleDateString(uiLocale(), { weekday: 'long' })}`;
  const unit = g.groups.some(x => routeIsClimb(x.route)) ? (n === 1 ? 'Route' : 'Routen') : 'Boulder';
  const zeig = looseUi.alle === g.key || n <= LOOSE_HOME_MAX + 1 ? g.groups : g.groups.slice(0, LOOSE_HOME_MAX);   // antippen öffnet die Routenkarte
  const allTops = g.groups.every(x => x.acts.some(a => a.kind !== 'attempt'));
  box.innerHTML = `<div class="kasten space-y-3 !pb-4">
        <div class="flex items-start gap-3">
          <div class="flex-1 min-w-0">
            <p class="text-sm font-semibold text-slate-100 leading-snug [overflow-wrap:anywhere]">${escapeHtmlText(`Du hast ${when} ${n} ${unit} in ${g.gym} ${allTops ? 'abgehakt' : 'eingetragen'}.`)}</p>
            <p class="text-xs text-slate-400 mt-0.5">${looseSameDay(g) ? 'An dem Tag gibt es dort schon eine Session.' : n === 1 ? 'Bisher ohne Session.' : 'Bisher gehören sie zu keiner Session.'}</p>
          </div>
          <button type="button" data-on-click="looseDismiss()" class="flex-shrink-0 w-9 h-9 -mt-2 -mr-2 text-slate-500 hover:text-slate-200" title="Nicht mehr fragen" aria-label="Nicht mehr fragen">✕</button>
        </div>
        <div><div class="lose-routen divide-y divide-slate-700/60">${zeig.map(x => sessionRouteRowHtml(x.route, routeActResultHtml(x.acts), true)).join('')}</div>
          ${zeig.length < n ? `<button type="button" data-on-click="looseAlleZeigen(${jsAttrArg(g.key)})" class="w-full text-center text-xs font-semibold text-emerald-400 pt-3 pb-1">Alle ${n} zeigen</button>` : ''}</div>
        ${looseButtonsHtml(g)}
        ${total > n ? `<button type="button" data-on-click="openLooseModal()" class="w-full text-center text-xs text-slate-400 hover:text-emerald-400 py-1 transition">${looseCountText(total)}</button>` : ''}
      </div>`;
}
// Anlegen · Zuweisen, darunter „Als früher speichern“; gleiche Knöpfe auf der Startseite und in der Liste
export function looseButtonsHtml(g, off = false) {
  const k = jsAttrArg(g.key), same = !!looseSameDay(g), dis = off ? 'disabled' : '';
  const main = 'bg-emerald-600 hover:bg-emerald-500 text-white font-bold', quiet = 'bg-slate-700 hover:bg-slate-600 text-slate-200 font-semibold';
  const btn = (call, txt, cls) => `<button type="button" ${dis} data-on-click="${call}" class="flex-1 ${cls} disabled:opacity-40 px-3 py-2.5 rounded-lg text-xs transition">${txt}</button>`;
  const neu = btn(`looseCreate(${k})`, same ? 'Neue Session' : 'Als Session anlegen', same ? quiet : main);
  const zu = looseHasSessions(g) ? btn(`loosePickToggle(${k})`, 'Session zuweisen', same ? main : quiet) : '';
  return `<div class="flex gap-2">${same ? zu + neu : neu + zu}</div>
    ${looseUi.pick === g.key && !off ? looseSessionsHtml(g) : ''}
    <button type="button" ${dis} data-on-click="looseEarlier(${k})" class="w-full border border-slate-600 hover:border-slate-500 hover:bg-slate-700/60 text-slate-300 disabled:opacity-40 px-3 py-2.5 rounded-lg text-xs transition">Weiß nicht mehr – als „Früher“ speichern</button>`;
}
export function looseAlleZeigen(key) { looseUi.alle = key; renderHomeLoose(); }
export function looseDismiss() {
  const g = looseCurrent();
  if (!g) return;
  // alte Merker (vor dem Zeitfenster) fallen dabei weg
  const min = isoLocalDate(new Date(Date.now() - (LOOSE_DAYS + 2) * 864e5).toISOString());
  const list = looseSkipped().filter(k => String(k).slice(0, 10) >= min).concat(g.key);
  if (currentAuthUser && seenAccount) { seenAccount.looseSkip = list; saveSeenToAccount(); }
  else saveStorage(LOOSE_SKIP_KEY, list);
  renderHomeLoose();
}
export function looseBarDismiss() {
  const day = looseActGroups(null)[0]?.day || '';
  if (currentAuthUser && seenAccount) { seenAccount.looseBar = day; saveSeenToAccount(); }
  else saveStorage(LOOSE_BAR_KEY, day);
  renderHomeLoose();
}

// ---------- Liste „Routen ohne Session“: je Tag + Halle aufklappbar, Routen einzeln abwählbar ----------
export function openLooseModal() {
  const all = looseActGroups(null);
  Object.assign(looseUi, { pick: '', sess: '', more: false, open: all[0]?.key || '', off: new Set() });
  renderLooseList();
  openModal('loose-modal');
}
export function looseGroupToggle(key) { Object.assign(looseUi, { open: looseUi.open === key ? '' : key, pick: '', sess: '' }); renderLooseList(); }
export function looseActToggle(idList, on) {
  String(idList).split(',').forEach(id => { if (on) looseUi.off.delete(id); else looseUi.off.add(id); });
  renderLooseList();
}
export function renderLooseList() {
  const box = document.getElementById('loose-list');
  if (!box) return;
  const all = looseActGroups(null);
  if (!all.length) { box.innerHTML = '<p class="text-sm text-slate-400 pt-4 text-center">Alles zugeordnet.</p>'; return; }
  // Tag erledigt: gleich den nächsten aufklappen (bewusst zugeklappt = '' bleibt zu)
  if (looseUi.open && !all.some(g => g.key === looseUi.open)) looseUi.open = all[0].key;
  const thisYear = todayLocalIso().slice(0, 4);
  box.innerHTML = `<div class="divide-y divide-slate-700/60">${all.map(g => {
    const on = looseUi.open === g.key, n = g.groups.length;
    const day = new Date(g.day + 'T12:00:00').toLocaleDateString(uiLocale(), { weekday: 'short', day: '2-digit', month: '2-digit', ...(g.day.startsWith(thisYear) ? {} : { year: 'numeric' }) });
    const none = g.acts.every(a => looseUi.off.has(a.id));
    return `<div><button type="button" data-on-click="looseGroupToggle(${jsAttrArg(g.key)})" aria-expanded="${on}" class="ico-cur w-full flex items-center justify-between gap-3 text-left py-3">
        <span class="min-w-0"><span class="block text-sm font-semibold text-slate-100">${escapeHtmlText(day)}</span><span class="block text-xs text-slate-400 truncate">${escapeHtmlText(g.gym)}</span></span>
        <span class="flex-shrink-0 text-xs text-slate-500"><span>${n} ${n === 1 ? 'Route' : 'Routen'}</span> ${on ? '▴' : '▾'}</span></button>
      ${on ? `<div class="pb-4 space-y-3"><div class="lose-routen">${g.groups.map(r => {
        const ids = r.acts.map(a => a.id), sel = ids.every(id => !looseUi.off.has(id));
        return `<label class="flex items-center gap-3 cursor-pointer ${sel ? '' : 'opacity-50'}"><input type="checkbox" ${sel ? 'checked' : ''} data-on-change="looseActToggle('${ids.join(',')}', this.checked)" style="accent-color: var(--accent)"><span class="flex-1 min-w-0">${sessionRouteRowHtml(r.route, routeActResultHtml(r.acts), false)}</span></label>`;
      }).join('')}</div>${looseButtonsHtml(g, none)}</div>` : ''}</div>`;
  }).join('')}</div>
  ${all.length > 1 ? '<div class="border-t border-slate-700/60 pt-3"><button type="button" data-on-click="looseEarlier()" class="w-full border border-slate-600 hover:border-slate-500 hover:bg-slate-700/60 text-slate-300 px-3 py-2.5 rounded-lg text-xs transition">Alle als „Früher“ speichern</button></div>' : ''}`;
}
export function renderLoose() { renderHomeLoose(); renderLooseList(); }
