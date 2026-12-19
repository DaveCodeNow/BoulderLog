/* Boulderlytics – Supabase-Verbindung und Auswertung von Links aus Auth-Mails (vor createClient lesen – das entfernt den Hash).
   Quelltext – ausgeliefert wird app.js, das intern/tools/build.ps1 aus js/*.js in fester Reihenfolge
   zusammensetzt. Nach Änderungen bauen. */

const SUPABASE_URL = 'https://bjsaavuuxdzmldtaswft.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_sJWoqlpDOk7bhUlw-2Ts2Q_CxtI2v2g';
// Link aus der "Passwort zurücksetzen"-Mail? Muss vor createClient gelesen werden, das den Hash danach entfernt
const AUTH_RECOVERY_FROM_URL = /type=recovery/.test(location.hash);
// Link aus der Bestätigungsmail? Dann nach dem Laden sichtbar begrüßen (sonst landet man kommentarlos auf der Startseite)
const AUTH_SIGNUP_FROM_URL = /type=signup/.test(location.hash);
// Link aus der Mail „E-Mail-Adresse ändern“: type=email_change = Änderung gilt; nur „message=…“ = erst einer von zwei Links bestätigt
const AUTH_EMAIL_CHANGE_FROM_URL = /type=email_change/.test(location.hash) ? 'done'
  : /[#&]message=[^&]*(other|email)/i.test(location.hash) ? 'partial' : null;
// Fehlgeschlagener Link aus einer Auth-Mail (z. B. abgelaufen/schon benutzt): Supabase hängt #error=…&error_code=… an
const AUTH_LINK_ERROR = (() => {
  try {
    const p = new URLSearchParams((location.hash || '').replace(/^#/, '') || location.search);
    return p.get('error') ? { code: p.get('error_code') || p.get('error'), description: p.get('error_description') || '' } : null;
  } catch (e) { return null; }
})();

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
