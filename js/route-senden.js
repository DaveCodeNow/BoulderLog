/* Boulderlytics – Route senden (28.12.2026, SQL 17zl: intern/supabase/community/supabase_route_sends.sql).
   Eine Route der Community-Halle an Mitglieder schicken, mit kurzem Text. Immer „senden“, nie „empfehlen“ (Nutzer*in).
   Ankunft im Social Tab unter „Aktuell“ (social.js: socFeedItems/socActivityItemHtml). Abstellen: „⋯“ an der Zeile (eine Person
   oder alle) bzw. Privatsphäre-Matrix. Was die andere Person nicht will, stellt die Datenbank still nicht zu.
   Link: …/?join=TOKEN&route=ID, nach dem Beitritt (mit Rückfrage) öffnet sich die Route.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './social.js'; // Ladereihenfolge: dieses Modul läuft direkt nach social.js
import { DEMO_AKTIV } from './demo.js';
import { supabaseClient } from './supabase-start.js';
import { symPfad } from './symbole.js';
import { assignMapHighlightRouteId, assignPendingMapGym, currentAuthUser, mapRoutes, myCommunities, routeDisplayName,
  routeLevel } from './kern.js';
import { currentTab, initMapGymDropdown, kartenAnsichtenBeenden, onMapGymChange, populateFilterLevelDropdowns,
  resetMapFilters, setMapLevel, switchView } from './navigation.js';
import { getMapGymName } from './karte-ansicht.js';
import { renderMapPins } from './karte-bau.js';
import { escapeHtmlText, focusMapRoute, inRouteBuildMode, jsAttrArg, openMapInteractionModal } from './routen.js';
import { closeModal, openModal, showAppToast } from './anmeldung.js';
import { renderSocial } from './freunde.js';
import { acceptedCommunities } from './community.js';
import { homePunktHtml } from './startseite.js';
import { APP_PUBLIC_URL, PENDING_ROUTE_KEY } from './einladungen.js';
import { SOC, renderSocialDrawer, socActive, socAgo, socCloseDrawer, socCloseModal, socGroupById, socGroupMemberIds,
  socGymCid, socIsAnon, socIsMe, socKarteHtml, socKnopfJa, socKnopfNein, socLoad, socMember, socMyGroups,
  socRenderPrivacy, socRoboHtml, socSaveSettings, socToggle, socUpdateFab } from './social.js';
import { isBlocked } from './melden.js';
// ---------- Ende Importe ----------

export const RS_EMPFANG = [['friends', 'Freund*innen'], ['groups', 'Kleingruppen'], ['community', 'Übrige Community']];
export const RS_STANDARD = { friends: true, groups: true, community: false };
export const RS_MAX = 10;   // Community: höchstens so viele Personen je Sendung (send_route prüft dasselbe)
export const RS_SVG = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symPfad('send')}</svg>`;
export const RS = { route: null, cid: null, ziele: null, group: null, sel: [], q: '', token: '', busy: false,
  inbox: [], alle: {}, menu: null, mutes: null, mutesUid: null };

// ---------- Fenster ----------
export function rsRenderBox(route) {
  const box = document.getElementById('mri-send-box');
  if (!box) return;
  const da = !!currentAuthUser && !!socGymCid(route.gymName) && socActive() && !inRouteBuildMode();
  box.classList.toggle('hidden', !da);
  box.innerHTML = da ? `<button type="button" data-on-click="rsOeffnen(${jsAttrArg(String(route.id))})" class="mri-row w-full text-left">
      <span class="mri-zeile"><span class="rs-ico">${RS_SVG}</span><b>Route senden</b></span><span class="text-xs text-slate-400">›</span></button>` : '';
}
export const rsGruppen = () => socMyGroups().filter(g => socGroupMemberIds(g).some(id => !socIsMe(id)) && (!socIsAnon() || g.my_show_name));
export async function rsOeffnen(routeId) {
  const route = mapRoutes.find(r => String(r.id) === String(routeId)), cid = route && socGymCid(route.gymName);
  if (!cid) return;
  Object.assign(RS, { route, cid, ziele: null, group: null, sel: [], q: '', token: '', busy: false });
  document.getElementById('rs-text').value = '';
  document.getElementById('rs-route').innerHTML = `${homePunktHtml(route, true)}<span class="min-w-0"><b class="block truncate text-base text-slate-100" data-i18n-skip>${escapeHtmlText(route.sectorName || routeDisplayName(route))}</b><span class="block truncate text-xs text-slate-400" data-i18n-skip>${escapeHtmlText(route.gymName)}</span></span>`;
  rsZeichnen();
  openModal('route-senden-modal');
  rsTokenHolen(cid);
  await socLoad(cid);
  try {
    const { data, error } = await supabaseClient.rpc('route_send_targets', { p_cid: cid });
    if (error) throw error;
    if (RS.cid !== cid) return;
    RS.ziele = Array.isArray(data) ? data : [];
    if (socIsAnon()) RS.group = rsGruppen()[0]?.id || null;   // anonym: nur Kleingruppen, die den Namen sehen
  } catch (e) { console.warn('Route senden:', e.message || e); RS.ziele = []; }
  rsZeichnen();
}
// Personen der aktuellen Auswahl; Reihenfolge (oft und zuletzt beschickt zuerst) kommt aus der Datenbank
export function rsPersonen() {
  const g = RS.group && socGroupById(RS.group), ids = g && socGroupMemberIds(g);
  return (RS.ziele || []).filter(z => socMember(z.user_id) && (g ? ids.includes(String(z.user_id)) : !z.group_only));
}
export function rsZeichnen() {
  const box = document.getElementById('rs-personen'), seg = document.getElementById('rs-gruppen');
  const gruppen = rsGruppen(), anon = socIsAnon();
  seg.innerHTML = !gruppen.length || RS.ziele === null ? '' : `<div class="soc-seg overflow-x-auto no-scrollbar">${anon ? '' : `<button type="button" class="${RS.group ? '' : 'on'}" data-on-click="rsGruppe('')">Community</button>`}${gruppen.map(g =>
    `<button type="button" class="whitespace-nowrap${RS.group === g.id ? ' on' : ''}" data-on-click="rsGruppe(${jsAttrArg(String(g.id))})" data-i18n-skip>${escapeHtmlText(g.name)}</button>`).join('')}</div>`;
  const alle = rsPersonen(), q = RS.q.trim().toLowerCase();
  const such = document.getElementById('rs-suche');
  such.classList.toggle('hidden', alle.length <= 12);
  const passt = alle.filter(z => !q || String(socMember(z.user_id)?.username || '').toLowerCase().includes(q));
  // Gewählte bleiben sichtbar, auch wenn sie weiter hinten stehen
  const liste = q ? passt.slice(0, 24) : passt.filter((z, i) => i < 12 || RS.sel.includes(String(z.user_id)));
  const kachel = (id, bild, name, an) => `<button type="button" data-on-click="rsWahl(${jsAttrArg(id)})" aria-pressed="${an}" class="rs-person${an ? ' an' : ''}"><span class="rs-bild">${bild}</span><span class="rs-name"${id === 'alle' ? '' : ' data-i18n-skip'}>${name}</span></button>`;
  box.innerHTML = RS.ziele === null ? '<p class="text-sm text-slate-400">Lädt …</p>'
    : anon && !gruppen.length ? '<p class="text-sm text-slate-400">Anonym kannst du nur in Kleingruppen senden, die deinen Namen sehen.</p>'
    : !alle.length ? '<p class="text-sm text-slate-400">Hier ist gerade niemand, dem du etwas senden kannst.</p>'
    : `<div class="rs-raster">${RS.group && !q ? kachel('alle', `<span class="rs-alle">${alle.length}</span>`, 'Alle', RS.sel.includes('alle')) : ''}${liste.map(z =>
        kachel(String(z.user_id), socRoboHtml(String(z.user_id), 48), escapeHtmlText(socMember(z.user_id).username || '?'), RS.sel.includes(String(z.user_id)) || RS.sel.includes('alle'))).join('')}</div>`;
  const n = RS.sel.length, knopf = document.getElementById('rs-senden');
  knopf.disabled = RS.busy || !n;
  document.getElementById('rs-text').classList.toggle('hidden', RS.ziele !== null && !alle.length);
}
export function rsGruppe(id) { RS.group = id || null; RS.sel = []; RS.q = ''; document.getElementById('rs-suche').value = ''; rsZeichnen(); }
export function rsSuche(q) { RS.q = String(q || ''); rsZeichnen(); }
export function rsWahl(id) {
  if (id === 'alle') RS.sel = RS.sel.includes('alle') ? [] : ['alle'];
  else {
    if (RS.sel.includes('alle')) RS.sel = rsPersonen().map(z => String(z.user_id));   // „Alle“ aufgelöst, eine Person herausnehmen
    if (RS.sel.includes(id)) RS.sel = RS.sel.filter(x => x !== id);
    else if (!RS.group && RS.sel.length >= RS_MAX) { showAppToast(`Höchstens ${RS_MAX} Personen auf einmal.`); return; }
    else RS.sel.push(id);
  }
  rsZeichnen();
}
export async function rsSenden() {
  if (RS.busy || !RS.sel.length || !RS.route) return;
  RS.busy = true; rsZeichnen();
  const { data, error } = await supabaseClient.rpc('send_route', { p_route: RS.route.id, p_cid: RS.cid, p_group: RS.group,
    p_users: RS.sel.includes('alle') ? null : RS.sel, p_text: document.getElementById('rs-text').value.trim().slice(0, 200) });
  RS.busy = false;
  if (error) {
    const m = String(error.message || '');
    showAppToast(m.includes('send_limit') ? 'Für heute hast du genug Routen verschickt. Morgen geht es wieder.'
      : m.includes('send_route_gone') ? 'Diese Route hängt nicht mehr.'
      : m.includes('send_nobody') ? 'Diese Personen sind gerade nicht erreichbar.' : 'Senden hat nicht geklappt. Prüf deine Verbindung und versuch es noch einmal.');
    rsZeichnen();
    return;
  }
  closeModal('route-senden-modal');
  const n = data?.sent || 0, neu = n - (data?.repeat || 0);
  showAppToast(!neu ? 'Diese Route hast du dort in den letzten 7 Tagen schon gesendet.' : neu === 1 ? 'Route gesendet.' : `Route an ${neu} Personen gesendet.`);
}

// ---------- Link (WhatsApp usw.) ----------
// Mit Einladung in die Community, wenn ich einladen darf; sonst öffnet der Link die Route nur für Mitglieder.
// Der Token wird schon beim Öffnen geholt: iPhone erlaubt das Teilen-Fenster nur direkt nach dem Antippen.
export async function rsTokenHolen(cid) {
  const c = myCommunities.find(x => String(x.id) === String(cid));
  if (!c || (c.my_role !== 'admin' && c.members_can_invite === false)) return;
  const { data } = await supabaseClient.rpc('my_community_link', { p_cid: cid, p_renew: false });
  if (RS.cid === cid && data) RS.token = String(data);
}
export function rsLink() {
  return `${APP_PUBLIC_URL}?${RS.token ? `join=${encodeURIComponent(RS.token)}&` : ''}route=${encodeURIComponent(RS.route.id)}`;
}
export async function rsTeilen() {
  if (!RS.route) return;
  if (DEMO_AKTIV) { showAppToast('In der Demo wird nichts verschickt.'); return; }
  const eigen = document.getElementById('rs-text').value.trim();
  const text = eigen || (window.getLang?.() === 'en' ? `Check out this route: ${RS.route.sectorName || RS.route.gymName}` : `Schau dir diese Route an: ${RS.route.sectorName || RS.route.gymName}`);
  if (navigator.share) {
    try { await navigator.share({ text, url: rsLink() }); } catch (e) { /* abgebrochen */ }
    return;
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${rsLink()}`)}`, '_blank', 'noopener');
}
// Nach dem Anmelden bzw. Beitritt: mitgebrachte Route öffnen. konto = auch die bei der Registrierung gemerkte
export function rsMitgebrachteRoute(konto = false) {
  if (!currentAuthUser) return false;
  let id = null;
  try { id = localStorage.getItem(PENDING_ROUTE_KEY); localStorage.removeItem(PENDING_ROUTE_KEY); } catch (e) { /* egal */ }
  if (!id && konto) id = currentAuthUser.user_metadata?.shared_route_id || null;
  if (!id) return false;
  if (rsRouteOeffnen(id)) return true;
  showAppToast('Diese Route hängt nicht mehr oder ist nur für Mitglieder der Community sichtbar.');
  return false;
}
export function rsRouteOeffnen(id) {
  const route = mapRoutes.find(r => String(r.id) === String(id));
  if (!route) return false;
  closeModal('friend-requests-modal');
  socCloseModal();
  socCloseDrawer();
  const andereHalle = route.gymName !== getMapGymName();
  if (andereHalle) {
    assignPendingMapGym(route.gymName);
    initMapGymDropdown();
    populateFilterLevelDropdowns();
  }
  switchView('map');
  kartenAnsichtenBeenden();   // Session-, Heatmap- oder Personen-Ansicht würde die Route evtl. nicht zeigen
  if (andereHalle) onMapGymChange();
  setMapLevel(routeLevel(route));
  // Wie beim Tippen in der Routenliste: Routenkarte öffnen, Punkt markieren und hinzoomen
  setTimeout(() => {
    if (currentTab !== 'map' || getMapGymName() !== route.gymName) return;   // inzwischen woanders
    openMapInteractionModal(route.id);
    assignMapHighlightRouteId(String(route.id));
    renderMapPins(route.gymName);
    if (![...document.querySelectorAll('#map-pins-layer [data-route-id]')].some(p => p.dataset.routeId === String(route.id))) resetMapFilters();   // weggefiltert
    focusMapRoute(route, null, 4.5);   // näher als aus der Liste (Nutzer*in 31.12.2026)
  }, 250);
  return true;
}

// ---------- Empfangen (Social Tab › Aktuell) ----------
export async function rsLadePost(cid) {
  const { data, error } = await supabaseClient.rpc('route_sends_inbox', { p_cid: cid });
  if (error) { RS.inbox = RS.alle[cid] || []; return; }
  RS.inbox = RS.alle[cid] = Array.isArray(data) ? data : [];
  renderSocial();   // Zahl am Brief-Knopf
}
// Brief-Knopf und Postfach (Nutzer*in 31.12.2026): ungelesene gesendete Routen aus allen Communities, nach dem Laden der App.
// RS.alle: Community → Liste; RS.inbox ist die Liste der gerade offenen Community (dieselben Objekte)
export async function rsLadeAlle() {
  const uid = currentAuthUser?.id;
  if (!uid) return;
  await Promise.all(acceptedCommunities().map(async c => {
    const cid = String(c.id), { data, error } = await supabaseClient.rpc('route_sends_inbox', { p_cid: cid });
    if (error || currentAuthUser?.id !== uid || !Array.isArray(data)) return;
    RS.alle[cid] = data;
    if (String(SOC.cid) === cid) RS.inbox = data;
  }));
  if (currentAuthUser?.id === uid) renderSocial();
}
export const rsRoute = x => mapRoutes.find(r => String(r.id) === String(x.route_id));
export const rsUngelesen = () => Object.values(RS.alle).flat().filter(x => !x.read && !isBlocked(x.user_id) && rsRoute(x))
  .sort((a, b) => String(b.at).localeCompare(String(a.at)));
export const rsFinde = id => RS.inbox.concat(...Object.values(RS.alle)).find(y => String(y.id) === String(id));
export function rsGelesen(id) {
  const x = rsFinde(id);
  if (!x || x.read) return;
  x.read = true;
  supabaseClient.rpc('route_send_read', { p_ids: [x.id] }).then(() => {}, () => {});
  renderSocial();
}
export function rsRenderPostfach() {
  const box = document.getElementById('inbox-route-list');
  if (!box) return;
  box.innerHTML = rsUngelesen().map(x => socKarteHtml('anfrage', socRoboHtml(String(x.user_id), 32),
    `<b data-i18n-skip>${escapeHtmlText(x.username || 'Jemand')}</b> <span>schickt dir eine Route</span>`,
    `${rsRouteHtml(rsRoute(x))}${x.text ? `<p class="text-[13px] text-slate-100 leading-snug mt-1.5 break-words" data-i18n-skip>„${escapeHtmlText(x.text)}“</p>` : ''}`,
    socKnopfNein('Gelesen', `rsGelesen(${jsAttrArg(String(x.id))})`) + socKnopfJa('Ansehen', `rsPostOeffnen(${jsAttrArg(String(x.id))})`))).join('');
}
// Einträge für socFeedItems; abgeschraubte Routen fallen weg
export const rsPost = () => RS.inbox.filter(x => !isBlocked(x.user_id) && mapRoutes.some(r => String(r.id) === String(x.route_id)))
  .map(x => ({ ...x, kind: 'send' }));
// Kleines Routenfenster: Punkt, Name und Wand, damit man vor dem Antippen sieht, was kommt (Nutzer*in 31.12.2026)
export function rsRouteHtml(route) {
  // Wort für Wort in eigene spans, damit die Übersetzung die Farbe erkennt („Level 7 Gelb“ → „Level 7 Yellow“)
  const name = route.name ? `<span data-i18n-skip>${escapeHtmlText(route.name)}</span>` : routeDisplayName(route).split(' ').map(w => `<span>${escapeHtmlText(w)}</span>`).join(' ');
  return `<span class="rs-route">${homePunktHtml(route, true)}<span class="min-w-0"><b class="block truncate">${name}</b>${route.sectorName ? `<small class="block truncate" data-i18n-skip>${escapeHtmlText(route.sectorName)}</small>` : ''}</span></span>`;
}
export function rsZeileHtml(x, neu, route) {
  const id = jsAttrArg(String(x.id)), offen = RS.menu === String(x.id), name = x.username || 'Jemand';
  return `<div class="py-3"><div class="flex items-center gap-1">
      <button type="button" data-on-click="rsPostOeffnen(${id})" class="flex-1 min-w-0 text-left flex gap-3 items-start">
        <span class="soc-bild">${socRoboHtml(String(x.user_id), 40)}${neu}</span>
        <span class="flex-1 min-w-0"><span class="flex items-baseline gap-2 text-sm leading-snug"><b class="min-w-0 truncate text-slate-100" data-i18n-skip>${escapeHtmlText(name)}</b><span class="flex-shrink-0 text-xs text-slate-400">${escapeHtmlText(socAgo(x.at))}</span></span>
          <span class="block text-sm text-slate-300 leading-snug mt-0.5">schickt dir eine Route</span>
          ${route ? rsRouteHtml(route) : ''}
          ${x.text ? `<span class="block text-sm text-slate-100 leading-snug mt-1.5 break-words" data-i18n-skip>„${escapeHtmlText(x.text)}“</span>` : ''}</span></button>
      <button type="button" data-on-click="rsMenue(${id})" aria-expanded="${offen}" aria-label="Mehr" class="rs-mehr">⋯</button></div>
    ${offen ? `<div class="rs-menue">
      <button type="button" data-on-click="rsStumm(${id})"><span>Keine Routen mehr von</span> <b data-i18n-skip>${escapeHtmlText(name)}</b></button>
      <button type="button" data-on-click="rsAllesAus()">Keine gesendeten Routen mehr</button>
      <button type="button" data-on-click="openMelden('route_send', ${id}, ${jsAttrArg(x.text || name)}, ${jsAttrArg(String(x.user_id))}, ${jsAttrArg(String(SOC.cid))})">Melden oder blockieren</button></div>` : ''}</div>`;
}
export function rsMenue(id) { RS.menu = RS.menu === id ? null : id; renderSocialDrawer(); }
export function rsPostOeffnen(id) {
  const x = rsFinde(id);
  if (!x) return;
  rsGelesen(id);
  rsRouteOeffnen(x.route_id);
}

// ---------- Abstellen ----------
export const rsEmpfang = () => ({ ...RS_STANDARD, ...(SOC.settings?.receive || {}) });
export async function rsStumm(id) {
  const x = RS.inbox.find(y => String(y.id) === id);
  if (!x) return;
  const { error } = await supabaseClient.from('message_mutes').insert({ user_id: currentAuthUser.id, from_user: x.user_id, kind: 'route', label: String(x.username || '').slice(0, 80) });
  if (error && error.code !== '23505') { showAppToast('Konnte nicht gespeichert werden.'); return; }   // 23505: schon abgestellt
  RS.menu = null; RS.mutes = null;
  Object.keys(RS.alle).forEach(c => { RS.alle[c] = RS.alle[c].filter(y => String(y.user_id) !== String(x.user_id)); });
  RS.inbox = RS.inbox.filter(y => String(y.user_id) !== String(x.user_id));
  renderSocial();
  showAppToast(`Du bekommst keine Routen mehr von ${x.username || 'dieser Person'}.`);
  renderSocialDrawer(); socUpdateFab();
}
export async function rsAllesAus() {
  await socSaveSettings({ receive: { friends: false, groups: false, community: false } }, true);
  RS.menu = null;
  showAppToast('Du bekommst keine gesendeten Routen mehr. Wieder einschalten: Einstellungen › Privatsphäre.');
  renderSocialDrawer();
}
export function rsEmpfangUm(k) {
  const r = rsEmpfang();
  if (!(k in r)) return;
  r[k] = !r[k];
  socSaveSettings({ receive: r }, true);
  socRenderPrivacy();
}
// Block in der Privatsphäre-Matrix (social.js socPrivacyMatrixHtml), nur mit Community
export function rsPrivatHtml(live) {
  const r = rsEmpfang();
  if (RS.mutesUid !== currentAuthUser?.id) { RS.mutes = null; RS.mutesUid = currentAuthUser?.id || null; }
  if (RS.mutes === null) { RS.mutes = []; rsLadeStumme(); }
  return `<div class="pt-4"><h3 class="abschnitt-titel">Wer darf dir Routen senden?</h3>
      ${RS_EMPFANG.map(([k, l]) => `<div class="py-2.5 border-b konto-linie flex items-center gap-3"><span class="flex-1 min-w-0 text-[12px] text-slate-200">${l}</span>${socToggle(!!r[k], `rsEmpfangUm(${jsAttrArg(k)})`, { sm: true, dis: !live })}</div>`).join('')}
      ${RS.mutes.map(m => `<div class="py-2.5 border-b konto-linie flex items-center gap-3"><span class="flex-1 min-w-0 truncate text-[12px] text-slate-400"><span>Keine Routen von</span> <b class="text-slate-200" data-i18n-skip>${escapeHtmlText(m.label || 'Anonyme Person')}</b></span>
        <button type="button" data-on-click="rsStummAus(${jsAttrArg(String(m.from_user))})" class="text-[11px] text-emerald-400 font-semibold">Aufheben</button></div>`).join('')}</div>`;
}
export async function rsLadeStumme() {
  const uid = currentAuthUser?.id;
  if (!uid) return;
  const { data, error } = await supabaseClient.from('message_mutes').select('from_user, label').eq('user_id', uid).eq('kind', 'route').order('created_at', { ascending: false });
  if (error || currentAuthUser?.id !== uid || !data?.length) return;
  RS.mutes = data;
  socRenderPrivacy();
}
export async function rsStummAus(from) {
  const { error } = await supabaseClient.from('message_mutes').delete().eq('user_id', currentAuthUser.id).eq('from_user', from).eq('kind', 'route');
  if (error) { showAppToast('Konnte nicht gespeichert werden.'); return; }
  RS.mutes = (RS.mutes || []).filter(m => String(m.from_user) !== from);
  socRenderPrivacy();
}
