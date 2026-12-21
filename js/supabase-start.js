/* Boulderlytics – Supabase-Verbindung und Auswertung von Links aus Auth-Mails (vor createClient lesen – das entfernt den Hash).
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './demo.js'; // Ladereihenfolge: dieses Modul läuft direkt nach demo.js
import { DEMO_AKTIV, demoClientErstellen } from './demo.js';
// ---------- Ende Importe ----------

export const SUPABASE_URL = 'https://bjsaavuuxdzmldtaswft.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_sJWoqlpDOk7bhUlw-2Ts2Q_CxtI2v2g';
// Link aus der "Passwort zurücksetzen"-Mail? Muss vor createClient gelesen werden, das den Hash danach entfernt
export const AUTH_RECOVERY_FROM_URL = /type=recovery/.test(location.hash);
// Link aus der Bestätigungsmail? Dann nach dem Laden sichtbar begrüßen (sonst landet man kommentarlos auf der Startseite)
export const AUTH_SIGNUP_FROM_URL = /type=signup/.test(location.hash);
// Link aus der Mail „E-Mail-Adresse ändern“: type=email_change = Änderung gilt; nur „message=…“ = erst einer von zwei Links bestätigt
export const AUTH_EMAIL_CHANGE_FROM_URL = /type=email_change/.test(location.hash) ? 'done'
  : /[#&]message=[^&]*(other|email)/i.test(location.hash) ? 'partial' : null;
// Fehlgeschlagener Link aus einer Auth-Mail (z. B. abgelaufen/schon benutzt): Supabase hängt #error=…&error_code=… an
export const AUTH_LINK_ERROR = (() => {
  try {
    const p = new URLSearchParams((location.hash || '').replace(/^#/, '') || location.search);
    return p.get('error') ? { code: p.get('error_code') || p.get('error'), description: p.get('error_description') || '' } : null;
  } catch (e) { return null; }
})();

// Demo-Modus (?demo): Nachbildung im Speicher statt Supabase – siehe js/demo.js
export const supabaseClient = DEMO_AKTIV ? demoClientErstellen() : supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
