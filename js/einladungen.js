/* Boulderlytics – Partnerhalle per QR-Code, Freund*innen- und Community-Links.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './hallenplan.js'; // Ladereihenfolge: dieses Modul läuft direkt nach hallenplan.js
import { supabaseClient } from './supabase-start.js';
import { communityMergeOffers, currentAuthUser, myCommunities, partnerAdminData, todayLocalIso,
  uiLocale } from './kern.js';
import { fetchAllUserDataFromSupabase, loadFriendsAndSocialFeed } from './sync.js';
import { escapeHtmlText } from './routen.js';
import { closeModal, getActiveUserName, openModal, showAppToast } from './anmeldung.js';
import { communityOfferBackfill } from './community.js';
import { maybeShowWelcome } from './startseite.js';
import { partnerGymKeyById } from './partnerhallen.js';
import { activatePartnerGymCode, openPartnerGymModal } from './hallenplan.js';
import { psGueltigText } from './personal.js';
import { socRoboHtml } from './social.js';
import { rsMitgebrachteRoute } from './route-senden.js';
// ---------- Ende Importe ----------

// ---------- Partnerhalle per QR-Code ----------
// Der QR-Code enthält einen Link zur App mit dem Wochen-Code (…/?partner_code=CODE). So funktioniert er mit der
// normalen Handykamera (Link öffnet die App, nach dem Anmelden wird freigeschaltet) und mit „QR-Code scannen“ in der App.
// Bibliotheken werden erst bei Bedarf geladen: qrcode-generator (MIT) erzeugt, jsQR (Apache-2.0) erkennt –
// wo der Browser selbst QR-Codes erkennt (BarcodeDetector), wird jsQR gar nicht gebraucht.
export const QRGEN_SRC = 'vendor/qrcode-generator-1.4.4.min.js';
export const JSQR_SRC = 'vendor/jsqr-1.4.0.min.js';
export const PENDING_PARTNER_CODE_KEY = 'boulder_pending_partner_code';
export const scriptLoads = {};
export function loadScriptOnce(src, globalName) {
  if (window[globalName]) return Promise.resolve(window[globalName]);
  if (!scriptLoads[src]) {
    scriptLoads[src] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => window[globalName] ? resolve(window[globalName]) : reject(new Error('Bibliothek fehlt'));
      s.onerror = () => { delete scriptLoads[src]; s.remove(); reject(new Error('Bibliothek nicht geladen')); };
      document.head.appendChild(s);
    });
  }
  return scriptLoads[src];
}
(function capturePartnerCodeFromUrl() {
  try {
    const params = new URLSearchParams(location.search);
    const code = params.get('partner_code');
    if (!code) return;
    localStorage.setItem(PENDING_PARTNER_CODE_KEY, code.trim());
    params.delete('partner_code');
    const query = params.toString();
    history.replaceState(null, '', location.pathname + (query ? `?${query}` : '') + location.hash);
  } catch (e) { /* Speicher nicht verfügbar */ }
})();
// ---------- Freund*innen per Link einladen ----------
// Link …/?invite=TOKEN (fester persönlicher Link, erneuerbar). Beim Öffnen gemerkt; nach dem Anmelden fragt die App
// „X hat dich eingeladen – vernetzen?“ und verbindet sofort (accept_friend_invite). Bei der Registrierung wird der Token
// zusätzlich in den Konto-Metadaten abgelegt, falls der Bestätigungslink in einem anderen Browser aufgeht.
// Braucht supabase/basis/supabase_friend_invites.sql.
export const PENDING_FRIEND_INVITE_KEY = 'boulder_pending_friend_invite';
export const DONE_FRIEND_INVITE_KEY = 'boulder_done_friend_invite';
// Community-Link …/?join=TOKEN (siehe unten „Community per Link“)
export const PENDING_COMMUNITY_LINK_KEY = 'boulder_pending_community_link';
export const DONE_COMMUNITY_LINK_KEY = 'boulder_done_community_link';
export const PENDING_ROUTE_KEY = 'boulder_pending_route';   // …&route=ID (js/route-senden.js)
(function captureFriendInviteFromUrl() {
  try {
    const params = new URLSearchParams(location.search);
    const token = params.get('invite'), join = params.get('join'), route = params.get('route');
    if (!token && !join && !route) return;
    if (token) localStorage.setItem(PENDING_FRIEND_INVITE_KEY, token.trim());
    if (join) localStorage.setItem(PENDING_COMMUNITY_LINK_KEY, join.trim());
    if (route) localStorage.setItem(PENDING_ROUTE_KEY, route.trim().slice(0, 64));
    params.delete('route');
    params.delete('invite');
    params.delete('join');
    const query = params.toString();
    history.replaceState(null, '', location.pathname + (query ? `?${query}` : '') + location.hash);
  } catch (e) { /* Speicher nicht verfügbar */ }
})();
export function pendingFriendInviteToken() {
  try { return localStorage.getItem(PENDING_FRIEND_INVITE_KEY) || null; } catch (e) { return null; }
}
export function pendingCommunityLinkToken() {
  try { return localStorage.getItem(PENDING_COMMUNITY_LINK_KEY) || null; } catch (e) { return null; }
}
// Geteilte Links zeigen immer auf die öffentliche App – auch wenn lokal (Live Server, 127.0.0.1/index.html) erzeugt
export const APP_PUBLIC_URL = 'https://boulderlytics.de/';
export function friendInviteUrl(token) {
  return APP_PUBLIC_URL + (inviteLinkCommunity ? '?join=' : '?invite=') + encodeURIComponent(token);
}
export let friendInviteToken = null;   // eigener Link (Freund*innen bzw. die gerade gezeigte Community)
export let inviteLinkCommunity = null; // null = Freundes-Link, sonst { cid, name } (Community-Link, nur Admins)
export function openFriendInviteModal() { inviteLinkCommunity = null; return loadInviteLink(false); }
export function openCommunityLinkModal(cid) {
  const c = myCommunities.find(x => x.id === cid);
  inviteLinkCommunity = { cid, name: c?.name || '' };
  return loadInviteLink(false);
}
export async function loadInviteLink(renew) {
  const loading = document.getElementById('fi-loading'), body = document.getElementById('fi-body'), err = document.getElementById('fi-error');
  const comm = inviteLinkCommunity;
  document.querySelectorAll('#friend-invite-modal .fi-friend').forEach(el => el.classList.toggle('hidden', !!comm));
  document.querySelectorAll('#friend-invite-modal .fi-community').forEach(el => el.classList.toggle('hidden', !comm));
  document.getElementById('fi-cname').textContent = comm ? `„${comm.name}“` : '';
  loading.classList.remove('hidden'); body.classList.add('hidden'); err.classList.add('hidden');
  openModal('friend-invite-modal');
  if (!currentAuthUser) { loading.classList.add('hidden'); err.textContent = t('Bitte melde dich an, um Freund*innen einzuladen.'); err.classList.remove('hidden'); return; }
  const { data, error } = comm
    ? await supabaseClient.rpc('my_community_link', { p_cid: comm.cid, p_renew: !!renew })
    : await supabaseClient.rpc('my_friend_invite', { p_renew: !!renew });
  loading.classList.add('hidden');
  if (error || !data) {
    console.error('Einladungslink:', error);
    err.textContent = comm && error && /my_community_link/.test(String(error.message || ''))
      ? t('Community-Links sind noch nicht eingerichtet (supabase_community_links.sql fehlt).')
      : t('Der Einladungslink konnte nicht geladen werden. Bitte versuche es später erneut.');
    err.classList.remove('hidden');
    return;
  }
  friendInviteToken = data;
  const url = friendInviteUrl(data);
  document.getElementById('fi-link').value = url;
  document.getElementById('fi-share').classList.toggle('hidden', !navigator.share);
  document.getElementById('fi-copy').textContent = t('Link kopieren');
  body.classList.remove('hidden');
  const qr = document.getElementById('fi-qr');
  qr.innerHTML = '';
  try { await loadScriptOnce(QRGEN_SRC, 'qrcode'); qr.innerHTML = qrSvg(url); qr.classList.remove('hidden'); }
  catch (e) { qr.classList.add('hidden'); }
}
export async function renewFriendInvite() {
  if (!await uiConfirm('Neuen Einladungslink erzeugen? Der bisherige Link funktioniert dann nicht mehr – auch dort, wo du ihn schon geteilt hast.')) return;
  await loadInviteLink(true);
}
export function friendInviteShareText() {
  if (inviteLinkCommunity) return `${t('Komm in unsere Boulderlytics-Community')} „${inviteLinkCommunity.name}“! ${t('Über diesen Link bist du direkt dabei und mit mir vernetzt:')}`;
  return t('Komm zu Boulderlytics, meiner Boulder-App! Über diesen Link sind wir direkt vernetzt:');
}
export async function shareFriendInvite() {
  if (!friendInviteToken) return;
  const url = friendInviteUrl(friendInviteToken);
  try { await navigator.share({ title: 'Boulderlytics', text: friendInviteShareText(), url }); }
  catch (e) { if (e && e.name !== 'AbortError') copyFriendInvite(); }
}
export async function copyFriendInvite() {
  if (!friendInviteToken) return;
  const url = friendInviteUrl(friendInviteToken), btn = document.getElementById('fi-copy');
  let ok = false;
  try { await navigator.clipboard.writeText(friendInviteShareText() + '\n' + url); ok = true; }
  catch (e) { const inp = document.getElementById('fi-link'); inp.select(); try { ok = document.execCommand('copy'); } catch (e2) { /* egal */ } }
  btn.textContent = ok ? t('✓ Kopiert') : t('Bitte Link markieren und kopieren');
  setTimeout(() => { btn.textContent = t('Link kopieren'); }, 2500);
}
// Nach dem Anmelden: mitgebrachte Einladung anbieten. true = Fenster geöffnet (Begrüßung kommt danach)
export let friendInviteAcceptToken = null;
export async function handlePendingFriendInvite() {
  if (!currentAuthUser) return false;
  let token = null, done = null;
  try {
    token = localStorage.getItem(PENDING_FRIEND_INVITE_KEY);
    localStorage.removeItem(PENDING_FRIEND_INVITE_KEY);
    done = localStorage.getItem(DONE_FRIEND_INVITE_KEY);
  } catch (e) { /* egal */ }
  const metaToken = currentAuthUser.user_metadata && currentAuthUser.user_metadata.invite_token;
  if (!token && metaToken && metaToken !== done) token = metaToken;
  if (!token) return false;
  try { localStorage.setItem(DONE_FRIEND_INVITE_KEY, token); } catch (e) { /* egal */ }
  const { data, error } = await supabaseClient.rpc('friend_invite_info', { p_token: token });
  if (error) { console.error('Einladung prüfen:', error); return false; }
  const info = Array.isArray(data) ? data[0] : data;
  if (!info || info.status === 'self' || info.status === 'friends') return false;
  document.querySelectorAll('#friend-invite-accept-modal .fia-name').forEach(el => { el.textContent = info.username || t('Jemand'); });
  // Roboter der einladenden Person; ohne Person (ungültiger Link) bleibt die Hand
  document.getElementById('fia-bild').innerHTML = info.inviter_id ? socRoboHtml(String(info.inviter_id), 64) : '👋';
  const status = document.getElementById('fia-status');
  status.classList.add('hidden');
  document.getElementById('fia-actions').classList.remove('hidden');
  document.getElementById('fia-ok').disabled = false;
  if (info.status === 'invalid') {
    document.querySelectorAll('#friend-invite-accept-modal .fia-name').forEach(el => { el.textContent = t('Jemand'); });
    status.textContent = t('Dieser Einladungslink ist nicht mehr gültig. Bitte lass dir einen neuen schicken oder suche die Person über ihren Benutzernamen.');
    status.className = 'text-xs text-amber-300';
    document.getElementById('fia-ok').classList.add('hidden');
  } else {
    document.getElementById('fia-ok').classList.remove('hidden');
  }
  friendInviteAcceptToken = token;
  friendInviteAcceptName = info.username || '';
  openModal('friend-invite-accept-modal');
  return true;
}
export let friendInviteAcceptName = '';
export function closeFriendInviteAccept() {
  friendInviteAcceptToken = null;
  closeModal('friend-invite-accept-modal');
  maybeShowWelcome();   // neue Konten: danach wie gewohnt die Begrüßung
}
export async function confirmFriendInvite() {
  const token = friendInviteAcceptToken, okBtn = document.getElementById('fia-ok'), status = document.getElementById('fia-status');
  if (!token || !currentAuthUser) return;
  okBtn.disabled = true;
  const { data, error } = await supabaseClient.rpc('accept_friend_invite', { p_token: token });
  if (error || (data !== 'ok' && data !== 'friends')) {
    okBtn.disabled = false;
    status.textContent = data === 'invalid'
      ? t('Dieser Einladungslink ist nicht mehr gültig. Bitte lass dir einen neuen schicken oder suche die Person über ihren Benutzernamen.')
      : t('Das hat nicht geklappt. Bitte versuche es erneut.');
    status.className = 'text-xs text-red-300';
    if (error) console.error('Einladung annehmen:', error);
    return;
  }
  if (data === 'ok') {
    const myName = getActiveUserName();
    await supabaseClient.from('social_feed').insert({
      user_id: currentAuthUser.id, username: myName, type: 'friendship', title: 'Neue Verbindung',
      text: `${myName} und ${friendInviteAcceptName} sind jetzt miteinander vernetzt.`, date: todayLocalIso()
    });
  }
  document.getElementById('fia-actions').classList.add('hidden');
  status.textContent = t('✓ Ihr seid jetzt vernetzt!');
  status.className = 'text-sm font-semibold text-emerald-400';
  await loadFriendsAndSocialFeed();
  setTimeout(closeFriendInviteAccept, 1400);
}

// ---------- Community per Link ----------
// Link …/?join=TOKEN – jedes Mitglied, das einladen darf (Hallenrecht oder members_can_invite), hat pro Community einen festen, erneuerbaren Link (my_community_link).
// Nach dem Anmelden (bzw. Registrieren) eine Rückfrage, dann: Mitglied der Community und mit der einladenden Person
// vernetzt (accept_community_link). Schon befreundet: einfache Einladung in die Community. Schon Mitglied, aber nicht
// befreundet: nur vernetzen. Token liegt bei der Registrierung zusätzlich in user_metadata.community_link_token.
// Braucht supabase/community/supabase_community_links.sql.
export let communityLinkAccept = null;   // { token, info }
// Was beim Öffnen noch ansteht: 'link' (Community/Freund*in), 'code' (Partnercode oder Route, brauchen die sichtbare App) oder null
export function startEinladung() {
  const lies = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  if (lies(PENDING_PARTNER_CODE_KEY) || lies(PENDING_ROUTE_KEY)) return 'code';
  const meta = currentAuthUser?.user_metadata || {};
  const offen = (key, token, done) => lies(key) || (token && token !== lies(done));
  return offen(PENDING_COMMUNITY_LINK_KEY, meta.community_link_token, DONE_COMMUNITY_LINK_KEY)
    || offen(PENDING_FRIEND_INVITE_KEY, meta.invite_token, DONE_FRIEND_INVITE_KEY) ? 'link' : null;
}
export async function handlePendingCommunityLink() {
  if (!currentAuthUser) return false;
  let token = null, done = null;
  try {
    token = localStorage.getItem(PENDING_COMMUNITY_LINK_KEY);
    localStorage.removeItem(PENDING_COMMUNITY_LINK_KEY);
    done = localStorage.getItem(DONE_COMMUNITY_LINK_KEY);
  } catch (e) { /* egal */ }
  const metaToken = currentAuthUser.user_metadata && currentAuthUser.user_metadata.community_link_token;
  if (!token && metaToken && metaToken !== done) token = metaToken;
  if (!token) return false;
  try { localStorage.setItem(DONE_COMMUNITY_LINK_KEY, token); } catch (e) { /* egal */ }
  const { data, error } = await supabaseClient.rpc('community_link_info', { p_token: token });
  if (error) { console.error('Community-Link prüfen:', error); return false; }
  const info = Array.isArray(data) ? data[0] : data;
  if (!info || info.status === 'self') return false;
  if (info.status === 'member' && info.friends) {
    showAppToast(`${t('Du bist bereits Mitglied von')} „${info.community_name}“.`);
    return false;
  }
  const modal = document.getElementById('community-link-accept-modal');
  const invalid = info.status === 'invalid', full = info.status === 'full';
  const friendOnly = info.status === 'member';   // schon Mitglied, aber noch nicht vernetzt
  modal.querySelectorAll('.cla-name').forEach(el => { el.textContent = invalid ? t('Jemand') : (info.inviter_name || t('Jemand')); });
  document.getElementById('cla-bild').innerHTML = !invalid && info.inviter_id ? socRoboHtml(String(info.inviter_id), 64) : '👋';
  document.getElementById('cla-community').textContent = invalid ? '' : `„${info.community_name || ''}“`;
  const gyms = Array.isArray(info.gyms) ? info.gyms : [];
  document.getElementById('cla-gyms').textContent = !invalid && !friendOnly && gyms.length ? `🏢 ${gyms.join(', ')}` : '';
  modal.querySelector('.cla-join-friend').classList.toggle('hidden', invalid || full || friendOnly || !!info.friends);
  modal.querySelector('.cla-join').classList.toggle('hidden', invalid || full || friendOnly || !info.friends);
  modal.querySelector('.cla-friend').classList.toggle('hidden', !friendOnly);
  modal.querySelector('.cla-ok-join').classList.toggle('hidden', friendOnly);
  modal.querySelector('.cla-ok-friend').classList.toggle('hidden', !friendOnly);
  const status = document.getElementById('cla-status'), okBtn = document.getElementById('cla-ok');
  status.classList.add('hidden');
  document.getElementById('cla-actions').classList.remove('hidden');
  okBtn.disabled = false;
  okBtn.classList.toggle('hidden', invalid || full);
  if (invalid || full) {
    status.textContent = invalid
      ? t('Dieser Community-Link ist nicht mehr gültig. Bitte lass dir einen neuen schicken.')
      : t('Die Community ist voll (höchstens 300 Mitglieder).');
    status.className = 'text-xs text-amber-300';
  }
  communityLinkAccept = { token, info };
  openModal('community-link-accept-modal');
  return true;
}
export function pendingRouteId() {
  try { return localStorage.getItem(PENDING_ROUTE_KEY) || null; } catch (e) { return null; }
}
export function closeCommunityLinkAccept() {
  try { localStorage.removeItem(PENDING_ROUTE_KEY); } catch (e) { /* egal */ }
  communityLinkAccept = null;
  closeModal('community-link-accept-modal');
  maybeShowWelcome();   // neue Konten ohne Halle: danach wie gewohnt die Begrüßung
}
export async function confirmCommunityLink() {
  const ctx = communityLinkAccept, okBtn = document.getElementById('cla-ok'), status = document.getElementById('cla-status');
  if (!ctx || !currentAuthUser) return;
  okBtn.disabled = true;
  const { data, error } = await supabaseClient.rpc('accept_community_link', { p_token: ctx.token });
  const res = data || {};
  if (error || (res.status !== 'ok' && res.status !== 'member')) {
    okBtn.disabled = false;
    status.textContent = res.status === 'invalid' ? t('Dieser Community-Link ist nicht mehr gültig. Bitte lass dir einen neuen schicken.')
      : res.status === 'full' ? t('Die Community ist voll (höchstens 300 Mitglieder).')
      : t('Das hat nicht geklappt. Bitte versuche es erneut.');
    status.className = 'text-xs text-red-300';
    status.classList.remove('hidden');
    if (error) console.error('Community-Link einlösen:', error);
    return;
  }
  const inviterName = ctx.info.inviter_name || '';
  if (res.befriended) {
    const myName = getActiveUserName();
    await supabaseClient.from('social_feed').insert({
      user_id: currentAuthUser.id, username: myName, type: 'friendship', title: 'Neue Verbindung',
      text: `${myName} und ${inviterName} sind jetzt miteinander vernetzt.`, date: todayLocalIso()
    });
  }
  document.getElementById('cla-actions').classList.add('hidden');
  status.textContent = res.status === 'member' ? t('✓ Ihr seid jetzt vernetzt!') : t('✓ Willkommen in der Community!');
  status.className = 'text-sm font-semibold text-emerald-400';
  status.classList.remove('hidden');
  communityLinkAccept = null;
  setTimeout(async () => {
    closeModal('community-link-accept-modal');
    await fetchAllUserDataFromSupabase();   // Community, gemeinsame Hallen und Freund*innen neu laden
    if (rsMitgebrachteRoute(true) || res.status !== 'ok') return;   // Link mit Route: gleich dorthin
    const merge = communityMergeOffers.some(o => o.community_name === res.community_name);
    if (merge) { showAppToast(`Willkommen in „${res.community_name || 'der Community'}“! Du hast schon eine eigene Fassung dieser Halle – im Postfach kannst du deinen Fortschritt übernehmen.`); return; }
    const cid = res.community_id || myCommunities.find(c => c.name === res.community_name && c.my_status === 'accepted')?.id;
    await communityOfferBackfill(cid, res.community_name);
  }, 1400);
}
export function partnerQrUrl(code) { return APP_PUBLIC_URL + '?partner_code=' + encodeURIComponent(code); }
// Code aus dem gescannten Text: Link mit partner_code oder der nackte Code
export function partnerCodeFromText(text) {
  const t = String(text || '').trim();
  try { const c = new URL(t).searchParams.get('partner_code'); if (c) return c.trim(); } catch (e) { /* kein Link */ }
  return /^[A-Za-z0-9-]{3,32}$/.test(t) ? t : null;
}
// Nach dem Anmelden: per QR-Link mitgebrachten Code einlösen (zeigt Ergebnis bzw. Fehler im Freischalt-Fenster)
export async function handlePendingPartnerCode() {
  if (!currentAuthUser) return false;
  let code = null;
  try { code = localStorage.getItem(PENDING_PARTNER_CODE_KEY); localStorage.removeItem(PENDING_PARTNER_CODE_KEY); } catch (e) { /* egal */ }
  if (!code) return false;
  openPartnerGymModal();
  const input = document.getElementById('partner-gym-code');
  if (input) input.value = code;
  await activatePartnerGymCode();
  return true;
}

// Scannen mit der Kamera
export let qrScan = null;
export let qrScanToken = 0;
export function qrScanStatus(msg) { const el = document.getElementById('qr-scan-status'); if (el) el.innerText = msg; }
export async function startQrScan() {
  const token = ++qrScanToken;
  openModal('qr-scan-modal');
  qrScanStatus('Kamera wird gestartet …');
  if (!navigator.mediaDevices?.getUserMedia) { qrScanStatus('Die Kamera ist hier nicht verfügbar. Gib den Code bitte von Hand ein.'); return; }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
  } catch (e) {
    qrScanStatus(e && e.name === 'NotAllowedError'
      ? 'Kein Zugriff auf die Kamera. Erlaube ihn in den Einstellungen deines Browsers oder gib den Code von Hand ein.'
      : 'Die Kamera konnte nicht gestartet werden. Gib den Code bitte von Hand ein.');
    return;
  }
  if (token !== qrScanToken) { stream.getTracks().forEach(t => t.stop()); return; }   // inzwischen abgebrochen
  const video = document.getElementById('qr-video');
  video.srcObject = stream;
  try { await video.play(); } catch (e) { /* startet mit autoplay */ }
  let detector = null, decode = null;
  if ('BarcodeDetector' in window) {
    try { if ((await BarcodeDetector.getSupportedFormats()).includes('qr_code')) detector = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) { /* jsQR nutzen */ }
  }
  if (!detector) {
    try { decode = await loadScriptOnce(JSQR_SRC, 'jsQR'); }
    catch (e) { qrScanStatus('Der Scanner konnte nicht geladen werden. Gib den Code bitte von Hand ein.'); stream.getTracks().forEach(t => t.stop()); return; }
  }
  if (token !== qrScanToken) { stream.getTracks().forEach(t => t.stop()); return; }
  qrScan = { stream, detector, decode, canvas: document.createElement('canvas'), timer: null };
  qrScanStatus('Halte die Kamera auf den QR-Code der Halle.');
  const tick = async () => {
    if (!qrScan || token !== qrScanToken) return;
    let text = null;
    if (video.readyState >= 2 && video.videoWidth) {
      try {
        if (qrScan.detector) text = (await qrScan.detector.detect(video))[0]?.rawValue || null;
        else {
          const w = Math.min(640, video.videoWidth), h = Math.round(video.videoHeight * w / video.videoWidth);
          const c = qrScan.canvas; c.width = w; c.height = h;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(video, 0, 0, w, h);
          text = qrScan.decode(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data || null;
        }
      } catch (e) { /* nächster Versuch */ }
    }
    if (!qrScan || token !== qrScanToken) return;
    if (text) {
      const code = partnerCodeFromText(text);
      if (code) { qrScanFound(code); return; }
      qrScanStatus('Das ist kein Code einer Partnerhalle. Scanne den QR-Code der Halle.');
    }
    qrScan.timer = setTimeout(tick, 150);
  };
  tick();
}
export function stopQrScan() {
  qrScanToken++;
  if (qrScan) { clearTimeout(qrScan.timer); qrScan.stream.getTracks().forEach(t => t.stop()); qrScan = null; }
  const video = document.getElementById('qr-video');
  if (video) video.srcObject = null;
  closeModal('qr-scan-modal');
}
export function qrScanFound(code) {
  stopQrScan();
  const input = document.getElementById('partner-gym-code');
  if (input) input.value = code;
  activatePartnerGymCode();
}

// Hallenadmin: QR-Code zum Wochen-Code anzeigen und drucken
export function qrSvg(text) {
  const q = window.qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount(), m = 4;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges" role="img" aria-label="QR-Code"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
// Gültigkeit für die Anzeige: null (kein Code), 'forever' (bis ein neuer erzeugt wird) oder Datum
export function partnerCodeUntil(validUntil, withYear) {
  if (!validUntil) return null;
  const t = Date.parse(validUntil);
  if (/infinity/i.test(String(validUntil)) || !Number.isFinite(t) || new Date(t).getFullYear() > 9000) return 'forever';
  return new Date(t).toLocaleDateString(uiLocale(), withYear ? { day: '2-digit', month: '2-digit', year: 'numeric' } : { day: '2-digit', month: '2-digit' });
}
// Ein noch gültiger Code? Ein abgelaufener wird nie angezeigt, auch wenn die App offen geblieben ist
export const partnerCodeGilt = d => !!d?.code && (partnerCodeUntil(d.validUntil) === 'forever' || Date.parse(d.validUntil) > Date.now());
export let partnerQrPrintHtml = '';
export async function partnerQrSvg(code) { await loadScriptOnce(QRGEN_SRC, 'qrcode'); return qrSvg(partnerQrUrl(code)); }
export let partnerQrGym = null;   // Halle, deren Code im Fenster steht
export async function openPartnerQrModal(gymId, drucken = false) {
  if (!await fuellePartnerQr(gymId)) return;
  if (drucken) printPartnerQr(); else openModal('partner-qr-modal');
}
// Offenes Fenster nachziehen: neuer Code erscheint, ein abgelaufener schließt es
export function partnerQrAuffrischen() {
  if (!partnerQrGym || document.getElementById('partner-qr-modal').classList.contains('hidden')) return;
  const d = partnerAdminData[partnerQrGym];
  if (!partnerCodeGilt(d)) { closeModal('partner-qr-modal'); leerePartnerQr(); }
  else if (document.getElementById('pqr-code').textContent !== d.code) fuellePartnerQr(partnerQrGym);
}
export async function fuellePartnerQr(gymId) {
  const d = partnerAdminData[String(gymId)] || {}, code = d.code;
  const gymName = partnerGymKeyById(gymId) || '';
  if (!partnerCodeGilt(d)) return false;
  let svg;
  try { svg = await partnerQrSvg(d.code); }
  catch (e) { alert('Der QR-Code konnte nicht erzeugt werden. Bitte versuche es erneut.'); return false; }
  if (partnerAdminData[String(gymId)]?.code !== code || !partnerCodeGilt(d)) return false;   // inzwischen abgemeldet oder neuer Code
  partnerQrGym = String(gymId);
  const untilRaw = partnerCodeUntil(d.validUntil, true);
  const until = untilRaw === 'forever' ? '' : (untilRaw || '');
  document.getElementById('pqr-gym').textContent = gymName;
  document.getElementById('pqr-code').textContent = d.code;
  document.getElementById('pqr-until').textContent = psGueltigText(d);
  document.getElementById('pqr-img').innerHTML = svg;
  partnerQrPrintHtml = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtmlText(gymName)} – Boulderlytics</title>
        <style>body{font-family:system-ui,-apple-system,sans-serif;text-align:center;color:#111;margin:40px}h1{font-size:28px;margin:0 0 6px}p{margin:6px 0;font-size:16px}
        .qr{width:340px;height:340px;margin:28px auto}.code{font:700 26px ui-monospace,monospace;letter-spacing:.18em}.small{color:#555;font-size:13px}</style></head>
        <body><h1>${escapeHtmlText(gymName)}</h1><p>${escapeHtmlText(t('Scanne den Code mit deiner Kamera, um die Halle in Boulderlytics freizuschalten.'))}</p>
        <div class="qr">${svg}</div><p class="small">${escapeHtmlText(t('Oder gib in Boulderlytics diesen Code ein:'))}</p><p class="code">${escapeHtmlText(d.code)}</p>
        ${until ? `<p class="small">${escapeHtmlText(t('Gültig bis'))} ${escapeHtmlText(until)}</p>` : ''}<\/body><\/html>`;   // „<\/“: Live Server u. Ä. halten das sonst für das Seitenende
  return true;
}
export function leerePartnerQr() { partnerQrPrintHtml = ''; partnerQrGym = null; ['pqr-img', 'pqr-code', 'pqr-until', 'pqr-gym'].forEach(id => { document.getElementById(id).innerHTML = ''; }); }   // auch beim Abmelden
// Drucken über einen unsichtbaren Rahmen (funktioniert auch in der App vom Startbildschirm)
export function printPartnerQr() {
  if (!partnerQrPrintHtml) return;
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(f);
  const doc = f.contentWindow.document;
  doc.open(); doc.write(partnerQrPrintHtml); doc.close();
  setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { /* egal */ } setTimeout(() => f.remove(), 2000); }, 250);
}
