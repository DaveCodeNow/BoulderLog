/* Boulderlytics – Melden und Blockieren (24.12.2026, SQL 17zi: intern/supabase/community/supabase_report_block.sql).
   Ein Fenster für alles: Person oder Inhalt melden, Person blockieren. Blockieren wirkt in beide Richtungen und wird in der
   Datenbank durchgesetzt; hier werden Blockierte zusätzlich in den Listen ausgeblendet. Liste unter Einstellungen › Privatsphäre.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './feedback.js'; // Ladereihenfolge: dieses Modul läuft direkt nach feedback.js
import { DEMO_AKTIV } from './demo.js';
import { supabaseClient } from './supabase-start.js';
import { currentAuthUser } from './kern.js';
import { loadFriendsAndSocialFeed } from './sync.js';
import { escapeHtmlText, jsAttrArg } from './routen.js';
import { closeModal, openAuthModal, openModal, showAppToast } from './anmeldung.js';
import { refreshCommunities } from './community.js';
import { SOC, socCloseModal, socEndView, socLoad, socLoadChallenges, socRenderPrivacy,
  socUpdateFab } from './social.js';
// ---------- Ende Importe ----------

export const BLOCKS = { uid: null, list: [], missing: false };   // list: [{ id, label, at }]
export const MELD = { type: '', id: '', name: '', uid: '', cid: '', people: null, busy: false };
export const MELD_TITEL = { user: 'Person melden oder blockieren', community: 'Community melden', group: 'Kleingruppe melden',
  challenge: 'Challenge melden', route: 'Route melden', route_list: 'Routenliste melden', route_send: 'Gesendete Route melden' };
export const MELD_GRUENDE = [['harassment', 'Belästigung'], ['hate', 'Hass'], ['violence', 'Gewalt'], ['sexual', 'Sexuelles'],
  ['spam', 'Spam'], ['fake', 'Täuschung'], ['privacy', 'Privatsphäre'], ['other', 'Anderes']];

export const isBlocked = uid => !!uid && !!currentAuthUser && BLOCKS.uid === currentAuthUser.id && BLOCKS.list.some(b => b.id === String(uid));
export const blockLabel = uid => BLOCKS.list.find(b => b.id === String(uid))?.label || 'Anonyme Person';
export const meldenIstMissing = error => /block_user|report_content|user_blocks|PGRST202|PGRST205|42P01/.test(`${error?.code || ''} ${error?.message || ''}`);

export async function loadBlocks() {
  if (!currentAuthUser) { BLOCKS.uid = null; BLOCKS.list = []; return; }
  const uid = currentAuthUser.id;
  const { data, error } = await supabaseClient.from('user_blocks').select('blocked_id, label, created_at').eq('blocker_id', uid).order('created_at', { ascending: false });
  if (currentAuthUser?.id !== uid) return;
  if (error) {   // vorübergehender Fehler: bekannte Liste desselben Kontos behalten
    BLOCKS.missing = meldenIstMissing(error);
    if (BLOCKS.uid !== uid) { BLOCKS.uid = uid; BLOCKS.list = []; }
    return;
  }
  BLOCKS.missing = false;
  BLOCKS.uid = uid;
  BLOCKS.list = (data || []).map(b => ({ id: String(b.blocked_id), label: b.label || 'Anonyme Person', at: b.created_at }));
}

// ---------- Knöpfe ----------
// Kleiner Knopf „Melden“ für Inhalte; uid = wer den Inhalt erstellt hat (für „auch blockieren“), cid = Community
export function meldenKnopfHtml(type, id, name, uid = '', cid = '', klasse = 'bg-slate-700 hover:bg-slate-600 text-slate-300 font-bold px-3 py-1.5 rounded-lg text-xs transition') {
  if (!currentAuthUser || (uid && String(uid) === String(currentAuthUser.id))) return '';
  return `<button type="button" data-on-click="openMelden(${[type, id, name, uid, cid].map(jsAttrArg).join(', ')})" class="${klasse}">${type === 'user' ? 'Melden / Blockieren' : 'Melden'}</button>`;
}

// Nur das Symbol (Achteck mit Ausrufezeichen), für enge Karten (Freundschaftsanfragen im Social Tab)
export function meldenSymbolHtml(type, id, name, uid = '', cid = '') {
  return meldenKnopfHtml(type, id, name, uid, cid, 'w-9 h-9 -mt-1.5 -mr-1.5 self-start flex-shrink-0 flex items-center justify-center rounded-lg text-sm opacity-70 hover:opacity-100 transition')
    .replace(/>Melden[^<]*</, m => ` title="${m.slice(1, -1)}" aria-label="${m.slice(1, -1)}"><span class="text-slate-400 ico-cur">🛑</span><`);
}

// ---------- Fenster ----------
export function openMelden(type, id, name = '', uid = '', cid = '') {
  if (!currentAuthUser) { openAuthModal('login'); return; }
  Object.assign(MELD, { type, id: String(id), name, uid: String(type === 'user' ? id : uid || ''), cid: String(cid || ''), people: null });
  if (MELD.uid === String(currentAuthUser.id)) MELD.uid = '';
  meldenZeigen();
}
// Bestenliste: erst Person auswählen (dort stehen in Partnerhallen auch fremde Personen)
export function openMeldenAuswahl(people, cid = '') {
  const list = (people || []).filter(p => p.id && String(p.id) !== String(currentAuthUser?.id) && !isBlocked(p.id));
  if (!list.length) return;
  openMelden('user', list[0].id, list[0].name, '', cid);
  MELD.people = list;
  meldenZeigen();
}
export function meldenPerson(id) {
  const p = (MELD.people || []).find(x => String(x.id) === String(id));
  if (p) Object.assign(MELD, { id: String(p.id), uid: String(p.id), name: p.name });
}
export function meldenZeigen() {
  const person = MELD.type === 'user', kannBlock = !!MELD.uid && !isBlocked(MELD.uid);
  document.getElementById('meld-title').textContent = MELD_TITEL[MELD.type] || 'Melden';
  document.getElementById('meld-body').innerHTML = `
      ${MELD.people ? `<select data-on-change="meldenPerson(this.value)" aria-label="Person" class="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100">${MELD.people.map(p => `<option value="${escapeHtmlText(String(p.id))}" ${String(p.id) === MELD.id ? 'selected' : ''}>${escapeHtmlText(p.name || '?')}</option>`).join('')}</select>`
        : MELD.name ? `<p class="text-sm font-semibold text-slate-100 break-words">${escapeHtmlText(MELD.name)}</p>` : ''}
      ${person && kannBlock ? `<div class="space-y-2">
        <p class="text-xs text-slate-400">Blockieren: Ihr seht nichts mehr voneinander und könnt euch keine Anfragen oder Einladungen schicken. Die Person erfährt nichts davon.</p>
        <button type="button" data-on-click="meldenNurBlockieren()" class="w-full rounded-lg border border-slate-600 px-4 py-2.5 text-sm font-semibold text-slate-100 hover:border-slate-400">Blockieren</button></div>
        <p class="border-t konto-linie pt-4 text-sm font-semibold text-slate-100">An Boulderlytics melden</p>`
      : person ? '<p class="text-xs text-slate-400">Diese Person ist blockiert. Aufheben kannst du das unter Einstellungen › Privatsphäre.</p>' : ''}
      <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Grund">${MELD_GRUENDE.map(([v, l]) => `<label><input type="radio" name="meld-grund" value="${v}" class="peer sr-only"><span class="block cursor-pointer rounded-lg border border-slate-600 px-2 py-2 text-center text-xs font-semibold text-slate-300 peer-checked:border-emerald-500 peer-checked:bg-emerald-500/15 peer-checked:text-slate-100 peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-500">${l}</span></label>`).join('')}</div>
      <textarea id="meld-text" rows="3" maxlength="2000" class="w-full resize-y rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-emerald-500 focus:outline-none" placeholder="Was ist passiert? (freiwillig)" aria-label="Was ist passiert? (freiwillig)"></textarea>
      ${kannBlock ? `<label class="flex items-start gap-2 text-xs text-slate-300"><input id="meld-block" type="checkbox" class="mt-0.5 accent-emerald-500"><span>${person ? 'Außerdem blockieren' : 'Auch die Person blockieren, die das erstellt hat'}</span></label>` : ''}
      <p id="meld-status" class="hidden text-xs" role="status"></p>
      <button id="meld-senden" type="button" data-on-click="meldenSenden()" class="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold px-4 py-2.5 rounded-lg text-sm transition">Meldung senden</button>
      <p class="text-[11px] text-slate-500">Wir prüfen jede Meldung. Wer gemeldet wird, erfährt nicht, von wem.</p>`;
  openModal('melden-modal');
}
export function meldenStatus(text, fehler = false) {
  const el = document.getElementById('meld-status');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('hidden', !text);
  el.classList.toggle('text-rose-400', fehler);
  el.classList.toggle('text-slate-400', !fehler);
}
export async function meldenSenden() {
  if (MELD.busy) return;
  const grund = document.querySelector('input[name="meld-grund"]:checked')?.value;
  if (!grund) { meldenStatus('Wähle zuerst einen Grund.', true); return; }
  const text = document.getElementById('meld-text').value.trim(), block = !!document.getElementById('meld-block')?.checked;
  const ziel = { ...MELD }, knopf = document.getElementById('meld-senden');
  MELD.busy = true; knopf.disabled = true; meldenStatus('Wird gesendet …');
  try {
    if (!DEMO_AKTIV) {
      const { error } = await supabaseClient.rpc('report_content', { p_type: ziel.type, p_target: ziel.id, p_reason: grund, p_message: text.slice(0, 2000), p_cid: ziel.cid || null });
      if (error) throw error;
    }
  } catch (e) {
    const msg = String(e?.message || e);
    meldenStatus(msg.includes('report_limit') ? 'Für heute hast du schon sehr viele Meldungen geschickt. Morgen geht es wieder.'
      : 'Senden hat nicht geklappt. Prüf deine Verbindung und versuch es noch einmal.', true);
    knopf.disabled = false;
    return;
  } finally {
    MELD.busy = false;
  }
  closeModal('melden-modal');
  const fertig = DEMO_AKTIV ? 'In der Demo wird nichts verschickt.' : 'Danke! Deine Meldung ist angekommen.';
  if (block && ziel.uid) await blockPerson(ziel.uid, ziel.cid, fertig);
  else showAppToast(fertig);
}
export async function meldenNurBlockieren() {
  if (MELD.busy) return;
  const { uid, cid, name } = MELD, en = window.getLang?.() === 'en';
  const ok = await uiConfirm(en
    ? `Block ${name || 'this person'}?\n\nAny friendship ends. You no longer see anything of each other. In shared communities you both stay members, shown to each other only under a nickname.`
    : `${name || 'Diese Person'} blockieren?\n\nEine Freundschaft endet. Ihr seht nichts mehr voneinander. In gemeinsamen Communities bleibt ihr beide Mitglied, erscheint einander aber nur mit Decknamen.`,
    { ok: en ? 'Block' : 'Blockieren' });
  if (!ok) return;
  MELD.busy = true;
  try { if (await blockPerson(uid, cid)) closeModal('melden-modal'); } finally { MELD.busy = false; }
}

// ---------- Blockieren ----------
export async function blockPerson(uid, cid = '', vorweg = '') {
  const { error } = await supabaseClient.rpc('block_user', { p_user: uid, p_cid: cid || null });
  if (error) {
    console.error('Blockieren:', error);
    alert('Blockieren hat nicht geklappt. Bitte versuche es später erneut.');
    return false;
  }
  await loadBlocks();
  closeModal('friend-profile-modal');
  socCloseModal();
  showAppToast([vorweg, 'Person blockiert.'].filter(Boolean).join(' '));
  await blockNeuLaden();
  return true;
}
export async function unblockPerson(uid) {
  const { error } = await supabaseClient.rpc('unblock_user', { p_user: uid });
  if (error) { alert('Aufheben hat nicht geklappt. Bitte versuche es später erneut.'); return; }
  await loadBlocks();
  socRenderPrivacy();
  showAppToast('Blockierung aufgehoben.');
  await blockNeuLaden();
}
// Alles, was Namen oder Geteiltes anderer Personen zeigt, frisch holen
export async function blockNeuLaden() {
  if (SOC.view) socEndView();
  const cid = SOC.cid;
  try {
    await loadFriendsAndSocialFeed();
    await refreshCommunities(false);
    if (cid) { await socLoad(cid, true); if (SOC.chLoaded) await socLoadChallenges(); }
  } catch (e) { console.warn('Neu laden nach Blockieren:', e); }
  socUpdateFab();
  socRenderPrivacy();
}

// Einstellungen › Privatsphäre: blockierte Personen
export function blockListHtml() {
  if (!currentAuthUser || BLOCKS.uid !== currentAuthUser.id || !BLOCKS.list.length) return '';
  return `<div class="space-y-2" id="priv-blocks"><p class="text-[10px] uppercase font-semibold text-slate-400">Blockiert</p>
      <div class="zeilen">${BLOCKS.list.map(b => `<div class="zeile"><span class="flex-1 min-w-0 text-[12px] text-slate-200 truncate">${escapeHtmlText(b.label)}</span>
        <button type="button" data-on-click="unblockPerson(${jsAttrArg(b.id)})" class="rounded-lg border border-slate-600 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-slate-400">Aufheben</button></div>`).join('')}</div></div>`;
}
