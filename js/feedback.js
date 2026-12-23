/* Boulderlytics – Feedback & Fehler melden (Einstellungen › Anleitung).
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1.
   Speichert in public.app_feedback (intern/supabase/konto/supabase_feedback.sql): Art, Text, auf Wunsch Geräteinfos
   und ein verkleinertes Bildschirmfoto als JPEG-data-URL. Nur angemeldet; Demo schickt nichts ab. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './dialoge.js'; // Ladereihenfolge: dieses Modul läuft direkt nach dialoge.js
import { DEMO_AKTIV } from './demo.js';
import { supabaseClient } from './supabase-start.js';
import { currentAuthUser } from './kern.js';
import { currentTab } from './navigation.js';
import { closeModal, openAuthModal, openModal, showAppToast } from './anmeldung.js';
// ---------- Ende Importe ----------

export const FB_MAX_BILD = 1280;     // längste Seite des Bildschirmfotos in Pixeln
export let fbBild = null;            // data-URL des verkleinerten Fotos oder null
export let fbSendet = false;

export function openFeedbackModal() {
  const angemeldet = !!currentAuthUser && !DEMO_AKTIV;
  document.getElementById('fb-form').classList.toggle('hidden', !angemeldet);
  document.getElementById('fb-gast').classList.toggle('hidden', angemeldet);
  document.getElementById('fb-gast-demo').classList.toggle('hidden', !DEMO_AKTIV);
  document.getElementById('fb-gast-login').classList.toggle('hidden', DEMO_AKTIV);
  fbStatus('');
  openModal('feedback-modal');
  if (angemeldet) setTimeout(() => document.getElementById('fb-text')?.focus({ preventScroll: true }), 50);
}

export function fbStatus(text, fehler = false) {
  const el = document.getElementById('fb-status');
  el.textContent = text;
  el.classList.toggle('hidden', !text);
  el.classList.toggle('text-rose-400', fehler);
  el.classList.toggle('text-slate-400', !fehler);
}

export function fbZeichen() {
  const n = document.getElementById('fb-text').value.length;
  document.getElementById('fb-zaehler').textContent = `${n} / 4000`;
}

// Foto auswählen → auf FB_MAX_BILD verkleinern, als JPEG (Qualität 0,72). Zu groß trotz Verkleinern → stärker komprimieren.
export async function fbBildGewaehlt(input) {
  const datei = input.files && input.files[0];
  input.value = '';
  if (!datei) return;
  if (!/^image\//.test(datei.type)) { fbStatus('Bitte ein Bild auswählen.', true); return; }
  try {
    const bmp = await window.createImageBitmap(datei);
    const f = Math.min(1, FB_MAX_BILD / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas');
    cv.width = Math.round(bmp.width * f); cv.height = Math.round(bmp.height * f);
    cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
    bmp.close?.();
    let url = cv.toDataURL('image/jpeg', 0.72);
    if (url.length > 1400000) url = cv.toDataURL('image/jpeg', 0.45);
    if (url.length > 1400000) { fbStatus('Das Bild ist zu groß.', true); return; }
    fbBild = url;
    document.getElementById('fb-bild-vorschau').src = url;
    document.getElementById('fb-bild-box').classList.replace('hidden', 'flex');
    document.getElementById('fb-bild-knopf').classList.add('hidden');
    fbStatus('');
  } catch (e) {
    fbStatus('Das Bild konnte nicht gelesen werden.', true);
  }
}

export function fbBildWeg() {
  fbBild = null;
  document.getElementById('fb-bild-vorschau').removeAttribute('src');
  document.getElementById('fb-bild-box').classList.replace('flex', 'hidden');
  document.getElementById('fb-bild-knopf').classList.remove('hidden');
}

// Geräteinfos: nur Technisches, das bei Fehlern hilft – keine Standortdaten, keine Inhalte aus der App.
export function fbGeraeteInfos() {
  const v = (document.querySelector('script[src*="main.js"]')?.getAttribute('src') || '').split('v=')[1] || '';
  return {
    version: v,
    userAgent: navigator.userAgent,
    screen: `${window.innerWidth}x${window.innerHeight} @${Math.round((window.devicePixelRatio || 1) * 100) / 100}`,
    lang: document.documentElement.lang || '',
    theme: document.documentElement.getAttribute('data-theme') || '',
    tab: currentTab,
    app: matchMedia('(display-mode: standalone)').matches || /[?&]app=1/.test(location.search)
  };
}

export async function sendFeedback() {
  if (fbSendet) return;
  const text = document.getElementById('fb-text').value.trim();
  if (!text) { fbStatus('Schreib kurz, worum es geht.', true); document.getElementById('fb-text').focus(); return; }
  const kind = document.querySelector('input[name="fb-kind"]:checked')?.value || 'bug';
  const info = document.getElementById('fb-infos').checked ? fbGeraeteInfos() : {};
  const knopf = document.getElementById('fb-senden');
  fbSendet = true; knopf.disabled = true; fbStatus('Wird gesendet …');
  try {
    const { error } = await supabaseClient.from('app_feedback').insert({ user_id: currentAuthUser.id, kind, message: text.slice(0, 4000), info, screenshot: fbBild });
    if (error) throw error;
    document.getElementById('fb-text').value = '';
    fbZeichen();
    fbBildWeg();
    closeModal('feedback-modal');
    showAppToast('Danke! Deine Rückmeldung ist angekommen.');
  } catch (e) {
    const msg = String(e?.message || e);
    fbStatus(msg.includes('feedback_limit') ? 'Für heute hast du schon sehr viele Rückmeldungen geschickt – danke! Morgen geht es wieder.'
      : 'Senden hat nicht geklappt. Prüf deine Verbindung und versuch es noch einmal.', true);
  } finally {
    fbSendet = false; knopf.disabled = false;
  }
}

export function fbZurAnmeldung() {
  closeModal('feedback-modal');
  openAuthModal('login');
}
