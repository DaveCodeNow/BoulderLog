// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './lose.js'; // Ladereihenfolge: dieses Modul läuft direkt nach lose.js
import { tagArr } from './helfer.js';
import { CH, assignMapGestureMoved, builderActive, goalIsTop, loadStorage, mapEditMode, mapHeatView, mapRoutes,
  mapSessionView, mapStatMode, routeActivities, saveStorage } from './kern.js';
import { refreshInBackground } from './sync.js';
import { getMapGymName, mapPrefs, saveMapPrefs } from './karte-ansicht.js';
import { renderMapPins } from './karte-bau.js';
import { confirmProjectTop, escapeHtmlText, mriPendingForms, mriQueueSave, mriSaveQueue, openMapInteractionModal,
  routeRepeatCount, saveMapRouteInteraction, vibrateShort } from './routen.js';
import { closeModal, openModal, showAppToast } from './anmeldung.js';
import { mapBackfillOn, renderMapSessionBox, routeActGroups, routeActResultHtml,
  sessionRouteRowHtml } from './projekte-sessions.js';
import { routeLabel } from './statistik-basis.js';
import { challengesOnRouteSaved } from './challenges.js';
import { SOC, SOC_FEEL } from './social.js';
// ---------- Ende Importe ----------
// Boulderlytics – Quick Mode der Hallenkarte (24.12.2026): kurz tippen = vier Karten direkt an der Route, gedrückt halten =
// Routenkarte. Schalter im ⏱-Popover (renderMapSessionBox), Standard aus, gemerkt in map_prefs.quick.
// Gespeichert wird über denselben Weg wie die Routenkarte (mriQueueSave → saveMapRouteInteraction, opts.quick).

export const QUICK_HOLD_MS = 450, QUICK_OUT_MS = 620;
export const QUICK_ST = {   // color: leuchtend auf der Karte, schrift: im Hinweis unten
  attempted: { color: '#38bdf8', schrift: '#38bdf8', icon: '🔼', label: 'Versucht' },
  topped: { color: 'var(--top-l)', schrift: 'var(--top)', icon: '🏆', label: 'Top' },
  flashed: { color: 'rgb(var(--gold))', schrift: 'rgb(var(--gold-t))', icon: '⚡', label: 'Flash' },
  project: { color: 'var(--proj-l)', schrift: 'var(--proj)', icon: '🎯', label: 'Projekt' },
  repeat: { color: 'var(--top-l)', schrift: 'var(--top)', icon: '🔁', label: 'Wiederholt' }
};
export const quickUi = { id: null, busy: false, closedId: null, closedAt: 0, undo: null, toastTimer: null, reload: null, hold: null, held: null, info: false, finish: null, rate: [], serie: null };
export function quickOn() { return !!mapPrefs.quick; }
export async function setQuickMode(on) {
  quickClose();
  const p = saveMapPrefs({ ...mapPrefs, quick: !!on });
  renderMapSessionBox();
  quickSyncFab();
  await p;
}
export function quickSyncFab() { document.getElementById('map-fab-quick-dot')?.classList.toggle('hidden', !quickOn()); }
// Erklärung nur auf Wunsch (ⓘ), Nutzer*in 25.12.2026: zu viel Text im Timer-Menü
export function quickInfoToggle() { quickUi.info = !quickUi.info; renderMapSessionBox(); }
export function quickToggleHtml() {
  quickSyncFab();
  return `<div class="pt-3 border-t border-slate-700/70">
      <div class="flex items-center gap-1">
        <span class="text-xs font-semibold text-slate-200">Quick Mode</span>
        <button type="button" data-on-click="quickInfoToggle()" class="w-9 h-9 -my-1.5 flex items-center justify-center" aria-label="Quick Mode erklären" aria-expanded="${quickUi.info}" aria-controls="quick-info">ℹ</button>
        <label class="ml-auto flex cursor-pointer"><input type="checkbox" class="sr-only" aria-label="Quick Mode" ${quickOn() ? 'checked' : ''} data-on-change="setQuickMode(this.checked)"><span class="qk-schalter" aria-hidden="true"></span></label>
      </div>
      <p id="quick-info" class="${quickUi.info ? '' : 'hidden '}mt-1.5 text-[11px] text-slate-400 leading-snug">Tippen hakt eine Route direkt ab, Halten öffnet die Routenkarte. Ausgeschaltet ist es umgekehrt.</p>
    </div>`;
}

// ---------- Stand der Route: noch laufendes Speichern zählt mit, damit schnelle Tipps nacheinander richtig zählen ----------
export function quickState(route) {
  const p = mriPendingForms.get(String(route.id)), i = route.interaction || {};
  return p ? { status: p.status, attempts: p.status === 'open' ? 0 : p.attempts || 0, repeats: p.repeats || 0, rating: p.rating || 0, feel: p.feel || null, comment: p.comment || '' }
    : { status: i.status || 'open', attempts: parseInt(i.attempts) || 0, repeats: routeRepeatCount(route), rating: i.rating || 0, feel: i.feel || null, comment: i.comment || '' };
}
export function quickForm(route, patch) {
  const s = { ...quickState(route), ...patch };
  return { routeId: route.id, status: s.status, styles: tagArr(route.styles), holds: tagArr(route.holdTypes), climb: {}, rating: s.rating, feel: s.feel,
    comment: s.comment, attempts: s.attempts || null, toppedDate: s.toppedDate || null, incline: route.incline || null, repeats: s.repeats };
}
export function quickSave(route, patch) {
  const form = quickForm(route, patch);
  const done = mriQueueSave(form, () => saveMapRouteInteraction(null, { auto: true, final: true, background: true, quick: true, form }));
  const gym = getMapGymName();
  if (gym) renderMapPins(gym);   // Punkt zeigt den neuen Status sofort (mriSavedStatus)
  if (quickUi.id === String(route.id)) quickZeichen(quickPin(route.id));   // Karten noch offen (Versuche zählen)
  return done;
}
// Versuche und Wiederholungen am Stück (28.12.2026): die Karten bleiben offen, jedes Tippen zählt sofort hoch. Gespeichert wird
// gebündelt nach kurzer Pause bzw. beim Schließen; „Rückgängig“ nimmt die ganze Reihe zurück.
export const QUICK_SERIE_MS = 700;
export function quickSerieSave() {
  const x = quickUi.serie; if (!x?.patch) return;
  clearTimeout(x.timer);
  const patch = x.patch, route = mapRoutes.find(r => String(r.id) === x.id);
  x.patch = null;
  if (route) { quickSave(route, patch); quickRemember(x.id); }
}
export function quickCount(route, card, repeat) {
  const id = String(route.id), kind = repeat ? 'repeat' : 'attempted';
  let x = quickUi.serie;
  if (!x || x.id !== id || x.kind !== kind) { quickSerieSave(); x = quickUi.serie = { id, kind, back: quickState(route), patch: null, timer: null }; }
  const s = { ...quickState(route), ...x.patch };
  x.patch = repeat ? { repeats: s.repeats + 1 } : { status: s.status === 'project' ? 'project' : 'attempted', attempts: s.attempts + 1 };   // ein Projekt bleibt Projekt
  const now = { ...s, ...x.patch }, n = repeat ? now.repeats : now.attempts;
  clearTimeout(x.timer); x.timer = setTimeout(quickSerieSave, QUICK_SERIE_MS);
  vibrateShort();
  const pop = document.getElementById('quick-pop');
  pop.querySelectorAll('.qk-karte').forEach(el => {
    const k = el.dataset.qk;
    el.classList.toggle('ist', k === now.status);
    el.classList.remove('an');
    if (k !== kind && !(k === 'project' && now.status === 'project' && !repeat)) return;
    const num = el.querySelector('.qk-n');
    num.textContent = n; num.classList.remove('hopp'); void num.offsetWidth; num.classList.add('hopp');
  });
  void card.offsetWidth; card.classList.add('an');   // Rand läuft bei jedem Tippen neu herum
  clearTimeout(quickUi.glow); quickUi.glow = setTimeout(() => card.classList.remove('an'), 480);
  quickToast(route, [repeat ? `${n}× wiederholt` : `${n} ${n === 1 ? 'Versuch' : 'Versuche'}`], QUICK_ST[kind].schrift,
    { id, back: { status: x.back.status, attempts: x.back.attempts, repeats: x.back.repeats } });
}
// Erst wenn ein paar Sekunden Ruhe ist einmal neu laden – nicht nach jedem Tipp
export function quickReloadLater() {
  clearTimeout(quickUi.reload);
  quickUi.reload = setTimeout(async () => {
    if (quickUi.id != null) { quickReloadLater(); return; }
    await mriSaveQueue;
    await challengesOnRouteSaved();
    refreshInBackground();
  }, 2500);
}

// ---------- Vier Karten an der Route ----------
// Der Auswahlkreis liegt über der ganzen Karte und schnitt die Zeichen am Punkt (Status, Beta, Challenge, Liste) an. Darum stehen
// sie als Kopie deckungsgleich noch einmal über dem Kreis; nach dem Speichern neu, weil sich das Statuszeichen ändern kann.
export function quickZeichen(pinEl) {
  const box = document.querySelector('#quick-pop .qk-zeichen');
  if (!box || !pinEl?.offsetWidth) return;
  const r = pinEl.getBoundingClientRect(), w = pinEl.offsetWidth, h = pinEl.offsetHeight;
  box.style.cssText = `left:${r.left + r.width / 2 - w / 2}px;top:${r.top + r.height / 2 - h / 2}px;width:${w}px;height:${h}px;transform:scale(${r.width / w})`;
  ['pin-locked', 'pin-veraltet'].forEach(k => box.classList.toggle(k, pinEl.classList.contains(k)));
  box.replaceChildren(...[...pinEl.children].map(n => n.cloneNode(true)));
}
// Punkt in der echten Ebene: karte-canvas.js hält versteckte Doppel bereit
export function quickPin(id) { return [...document.querySelectorAll('#map-pins-layer [data-route-id]')].find(n => n.dataset.routeId === String(id)); }
export function quickOpen(routeId, pinEl) {
  const id = String(routeId), route = mapRoutes.find(r => String(r.id) === id);
  if (quickUi.finish) quickUi.finish();   // nächste Route schon während der Animation angetippt
  if (!route || quickUi.busy) return;
  if (quickUi.closedId === id && Date.now() - quickUi.closedAt < 500) { quickUi.closedId = null; return; }   // zweiter Tipp auf dieselbe Route schließt nur
  const s = quickState(route), top = goalIsTop(s.status);
  // schon geschafft: „Wiederholt“ statt „Versucht“, und kein Zurückstufen auf Projekt aus Versehen
  const cards = [top ? 'repeat' : 'attempted', 'topped', 'flashed', 'project'];
  const count = { attempted: s.attempts, repeat: s.repeats, project: s.status === 'project' ? s.attempts : 0 };
  const r = pinEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const W = 4 * 68 + 3 * 7, left = Math.max(8, Math.min(window.innerWidth - W - 8, cx - W / 2)), above = cy > 150;
  const el = document.getElementById('quick-pop');
  el.innerHTML = `<span class="qk-ring" style="left:${cx}px;top:${cy}px"></span><span class="qk-zeichen" aria-hidden="true"></span>
    <div class="qk-karten ${above ? '' : 'unten'}" role="group" aria-label="${escapeHtmlText(routeLabel(route))}" style="left:${left}px;top:${above ? cy - 26 - 78 : cy + 26}px">${cards.map(k => {
    const c = QUICK_ST[k], n = count[k];
    return `<button type="button" data-qk="${k}" ${top && k === 'project' ? 'disabled' : ''} data-on-click="quickPick('${k}')" class="qk-karte${s.status === k ? ' ist' : ''}" style="--c:${c.color}">
        <svg class="qk-rand" viewBox="0 0 68 78" aria-hidden="true"><rect x="1.5" y="1.5" width="65" height="75" rx="12" pathLength="1"/></svg>
        <span class="qk-ico">${c.icon}</span><span class="qk-txt">${escapeHtmlText(c.label)}</span><span class="qk-n" data-i18n-skip>${n || ''}</span></button>`;
  }).join('')}</div>`;
  el.classList.remove('hidden');
  quickZeichen(pinEl);
  quickUi.id = id;
}
export function quickClose() {
  if (quickUi.id == null) return false;
  quickSerieSave(); quickUi.serie = null;
  quickUi.closedId = quickUi.id; quickUi.closedAt = Date.now();
  quickUi.id = null; quickUi.busy = false;
  const el = document.getElementById('quick-pop');
  el.classList.add('hidden'); el.innerHTML = '';
  return true;
}
export async function quickPick(kind) {
  const id = quickUi.id, route = mapRoutes.find(r => String(r.id) === String(id));
  if (!route || quickUi.busy) return;
  const card = document.querySelector(`#quick-pop [data-qk="${kind}"]`), open = quickState(route).status;
  // Zählen: Karten bleiben offen. Top bzw. Flash noch einmal antippen = eine Wiederholung
  if (kind === 'attempted' || kind === 'repeat' || (kind === open && goalIsTop(open))) { quickCount(route, card, kind !== 'attempted'); return; }
  quickSerieSave(); quickUi.serie = null;   // vorher gezählte Versuche zuerst
  const s = quickState(route), patch = {};
  if (kind === s.status) { quickClose(); return; }   // steht schon so da
  else {
    patch.status = kind;
    if (kind === 'flashed') patch.attempts = 1;
    // der Top selbst ist der letzte Versuch; ohne gezählte Versuche bleibt die Zahl offen
    if (kind === 'topped') patch.attempts = s.status === 'flashed' ? s.attempts : s.attempts ? s.attempts + 1 : 0;
    if (goalIsTop(kind) && !goalIsTop(s.status) && mapBackfillOn(route.gymName)) patch.toppedDate = 'unknown';
  }
  quickUi.busy = true;
  if (s.status === 'project' && goalIsTop(patch.status) && !await confirmProjectTop(patch.status)) { quickUi.busy = false; quickClose(); return; }
  vibrateShort();
  // Rand läuft einmal leuchtend herum, dann verschwinden die Karten; gespeichert wird danach (sonst ruckelt es)
  const pop = document.getElementById('quick-pop'), zahl = pop.querySelector('.qk-karte.an');
  clearTimeout(quickUi.glow); zahl?.classList.remove('an');
  card?.classList.add('an');
  pop.firstElementChild?.style.setProperty('--c', QUICK_ST[kind].color);
  pop.classList.add('gewaehlt');
  const timer = setTimeout(() => quickUi.finish?.(), QUICK_OUT_MS);
  quickUi.finish = () => {
    clearTimeout(timer); quickUi.finish = null;
    pop.classList.remove('gewaehlt');
    if (quickUi.id === id) quickClose();
    quickUi.closedId = null; quickUi.busy = false;
    quickSave(route, patch);
    quickRemember(id);
    const now = { ...s, ...patch };
    const tries = now.attempts ? `${now.attempts} ${now.attempts === 1 ? 'Versuch' : 'Versuche'}` : '';
    const txt = kind === 'topped' && tries ? ['Top', tries] : QUICK_ST[kind].label;
    quickToast(route, [].concat(txt), QUICK_ST[kind].schrift, { id, back: { status: s.status, attempts: s.attempts, repeats: s.repeats } });
  };
}

// ---------- Rückmeldung mit „Rückgängig“ ----------
export function quickToast(route, parts, color, undo) {
  quickUi.undo = undo;
  const el = document.getElementById('quick-toast');
  el.innerHTML = `<span class="min-w-0 truncate text-[13px] text-slate-200"><span>${escapeHtmlText(routeLabel(route))}</span> <span class="text-slate-600">·</span> ${parts.map(x => `<b style="color:${color}">${escapeHtmlText(x)}</b>`).join(' <span class="text-slate-600">·</span> ')}</span>
    <button type="button" data-on-click="quickUndo()" class="flex-shrink-0 px-3 py-2.5 text-xs font-bold text-emerald-400">Rückgängig</button>`;
  el.classList.remove('hidden'); el.classList.add('flex');
  // Beim Zählen bleiben die Karten offen: der Hinweis darf sie nicht verdecken, sonst rückt er darüber
  el.style.translate = '';
  const k = document.querySelector('#quick-pop .qk-karten')?.getBoundingClientRect(), h = el.getBoundingClientRect();
  if (k && k.bottom > h.top - 8 && k.top < h.bottom + 8) el.style.translate = `0 ${Math.round(k.top - 12 - h.bottom)}px`;
  clearTimeout(quickUi.toastTimer);
  quickUi.toastTimer = setTimeout(quickToastHide, 5000);
}
export function quickToastHide() {
  clearTimeout(quickUi.toastTimer);
  const el = document.getElementById('quick-toast');
  el.classList.add('hidden'); el.classList.remove('flex');
  quickUi.undo = null;
}
export function quickUndo() {
  quickClose();   // offene Reihe erst abschließen
  const u = quickUi.undo, route = u && mapRoutes.find(r => String(r.id) === u.id);
  quickToastHide();
  if (route) quickSave(route, u.back);
}

// ---------- Gesten: Halten macht jeweils das andere als Tippen (Quick Mode an: Routenkarte, aus: die vier Karten,
// Wunsch 25.12.2026); Tippen daneben schließt die Karten ----------
export function quickHoldCancel() { if (quickUi.hold) { clearTimeout(quickUi.hold.t); quickUi.hold = null; } }
export function quickInit() {
  const box = document.getElementById('map-container');
  let swallow = 0;
  document.addEventListener('pointerdown', e => {
    swallow = 0;
    if (quickUi.id == null || quickUi.busy || e.target.closest?.('#quick-pop .qk-karte, #app-dialog')) return;
    quickClose();
    if (e.target.closest?.('#map-container') && !e.target.closest('[data-route-id]')) swallow = Date.now();   // nur schließen, nicht auch noch zoomen
  }, true);
  window.addEventListener('click', e => { if (swallow && Date.now() - swallow < 400) { e.stopPropagation(); e.preventDefault(); } swallow = 0; }, true);
  document.addEventListener('wheel', () => { if (!quickUi.busy) quickClose(); }, { passive: true });
  window.addEventListener('resize', () => quickClose());
  if (!box) return;
  box.addEventListener('pointerdown', e => {
    quickHoldCancel();
    const pin = e.target.closest?.('[data-route-id]');
    if (!pin || !e.isPrimary || e.button > 0 || (quickUi.busy && !quickUi.finish) || mapEditMode || builderActive || CH.mapPick || mapStatMode || mapSessionView || mapHeatView || SOC.view) return;
    const id = pin.dataset.routeId;
    quickUi.hold = { x: e.clientX, y: e.clientY, t: setTimeout(() => {
      quickUi.hold = null;
      vibrateShort();
      assignMapGestureMoved(true);   // der Klick beim Loslassen zählt nicht mehr als Tipp
      window.addEventListener('pointerup', () => setTimeout(() => assignMapGestureMoved(false), 350), { once: true });
      quickClose();
      if (quickOn()) { openMapInteractionModal(id); return; }
      quickUi.closedId = null;
      const el = quickPin(id);   // frisch suchen, Karte evtl. neu gezeichnet
      if (el) quickOpen(id, el);
      quickUi.held = { x: e.clientX, y: e.clientY };   // weiterziehen verschiebt die Karte → Karten schließen
    }, QUICK_HOLD_MS) };
  }, true);
  window.addEventListener('pointermove', e => { const h = quickUi.hold; if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 8) quickHoldCancel();
    const o = quickUi.held; if (o && Math.hypot(e.clientX - o.x, e.clientY - o.y) > 14) { quickUi.held = null; if (!quickUi.busy) quickClose(); } }, { passive: true });
  ['pointerup', 'pointercancel'].forEach(t => window.addEventListener(t, () => { quickHoldCancel(); quickUi.held = null; }));
  box.addEventListener('contextmenu', e => { if (quickOn() || e.target.closest?.('[data-route-id]')) e.preventDefault(); });
}
quickInit();
// App in den Hintergrund oder zu: gezählte Versuche nicht verlieren
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') quickSerieSave(); });

// ---------- Session-Ende: Sterne und Soft/Fair/Hard gesammelt nachtragen (alles freiwillig) ----------
// Gemerkt wird je Gerät, welche Routen per Quick Mode eingetragen wurden und noch keine Bewertung haben
export const QUICK_RATE_KEY = 'boulder_quick_rate';
export function quickRemember(id) {
  const l = loadStorage(QUICK_RATE_KEY, []);
  saveStorage(QUICK_RATE_KEY, (Array.isArray(l) ? l : []).filter(x => x !== id).concat(id).slice(-80));
}
export function quickRateOffer(sessionId) {
  const list = loadStorage(QUICK_RATE_KEY, []);
  if (!Array.isArray(list) || !list.length) return;
  const mine = routeActGroups(routeActivities.filter(a => a.sessionId === String(sessionId) && list.includes(a.routeId)));
  saveStorage(QUICK_RATE_KEY, list.filter(id => !mine.some(g => String(g.route.id) === id)));   // je Route nur einmal fragen
  quickUi.rate = mine.map(g => ({ route: g.route, acts: g.acts, ...quickState(g.route) })).filter(x => !x.rating && !x.feel).map(x => ({ ...x, rating: 0, feel: '' }));
  if (!quickUi.rate.length) return;
  renderQuickRate();
  openModal('quick-rate-modal');
}
export function renderQuickRate() {
  document.getElementById('quick-rate-list').innerHTML = quickUi.rate.map((x, i) => `<div class="qk-bew">
      <div class="lose-routen">${sessionRouteRowHtml(x.route, routeActResultHtml(x.acts), false)}</div>
      <div class="flex items-center justify-between gap-2">
        <div class="flex -ml-1" role="group" aria-label="Deine Bewertung">${[1, 2, 3, 4, 5].map(n => `<button type="button" class="rt-star${n <= x.rating ? ' is-on' : ''}" aria-label="${n === 1 ? '1 Stern' : `${n} Sterne`}" data-on-click="quickRateSet(${i}, 'rating', ${n})"><svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg></button>`).join('')}</div>
        <div class="flex" role="group" aria-label="Mein Empfinden">${Object.keys(SOC_FEEL).map(k => `<button type="button" class="mri-feel-btn${x.feel === k ? ' is-on' : ''}" aria-pressed="${x.feel === k}" style="--fc:${SOC_FEEL[k].color}" data-on-click="quickRateSet(${i}, 'feel', '${k}')">${SOC_FEEL[k].label}</button>`).join('')}</div>
      </div></div>`).join('');
}
export function quickRateSet(i, field, v) {
  const x = quickUi.rate[i]; if (!x) return;
  x[field] = x[field] === v ? (field === 'rating' ? 0 : '') : v;   // nochmal tippen nimmt die Auswahl zurück
  renderQuickRate();
}
export function quickRateSave() {
  const list = quickUi.rate.filter(x => x.rating || x.feel);
  closeModal('quick-rate-modal');
  list.forEach(x => {
    const route = mapRoutes.find(r => String(r.id) === String(x.route.id));
    if (route) quickSave(route, { rating: x.rating, feel: x.feel || null });
  });
  if (list.length) showAppToast('Bewertungen gespeichert.');
}
