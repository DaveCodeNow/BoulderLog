/* Boulderlytics – Anmeldung & Registrierung, Startseite für nicht Angemeldete, Passwort.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './konto.js'; // Ladereihenfolge: dieses Modul läuft direkt nach konto.js
import { DEMO_AKTIV, demoBeenden } from './demo.js';
import { AUTH_EMAIL_CHANGE_FROM_URL, AUTH_LINK_ERROR, AUTH_RECOVERY_FROM_URL, AUTH_SIGNUP_FROM_URL,
  supabaseClient } from './supabase-start.js';
import { symPfad } from './symbole.js';
import { assignCurrentAuthUser, currentAuthUser, kartenGemerkt, kontoVomGeraet, loadStorage, mapLayouts,
  myProfileName, onbCongratsPending, resetMapGymChoice, resetToGuestData, saveStorage, scales } from './kern.js';
import { fetchAllUserDataFromSupabase, renderAllViews } from './sync.js';
import { currentTab, initialView, switchView } from './navigation.js';
import { renderMapView } from './karte-ansicht.js';
import { persistMapLayoutToDb } from './karte-bau.js';
import { escapeHtmlText } from './routen.js';
import { accEmailChangeReturned, renderAccountSettings } from './konto.js';
import { maybeShowWelcome, onbCongrats, renderHome, renderHomeGreeting } from './startseite.js';
import { acceptPendingPartnerInvite, assignPartnerAccessKnown, getPendingPartnerInvite } from './partnerhallen.js';
import { pendingCommunityLinkToken, pendingFriendInviteToken, pendingRouteId } from './einladungen.js';
import { personalLeeren } from './personal.js';
import { wsStart, wsStop } from './website.js';
// ---------- Ende Importe ----------

// --- AUTHENTIFIZIERUNG ---
// Play-Store-App (Android-Hülle, Startadresse /?app=1): Gäste landen gleich in Anmelden/Registrieren statt auf der Website.
// Nur dort – boulderlytics.de im Browser (auch iPhone, „Zum Home-Bildschirm“) bleibt die Website. sessionStorage, weil
// Einladungs- und Anmelde-Links die Adresse ohne ?app=1 aufrufen bzw. aufräumen.
export const APP_MODUS = (() => {
  try {
    if (new URLSearchParams(location.search).get('app') === '1') sessionStorage.setItem('boulder_app', '1');
    return sessionStorage.getItem('boulder_app') === '1';
  } catch (e) { return false; }
})();
if (APP_MODUS) document.body.classList.add('app-play');   // für den Ladebildschirm schon in kopf.js: html[data-app-play]
export function openAuthModal(tab = 'login') {
  switchAuthTab(tab);
  openModal('auth-modal');
  // Website dahinter anhalten: laufende Videos unter der Unschärfe kosten am Handy viel Leistung (Play-Store-App, 23.12.)
  if (document.body.classList.contains('guest-mode')) wsStop();
  // Auf der Website (Gastmodus) gleich ins erste Feld – am Handy nicht, sonst schiebt die Tastatur das Blatt sofort hoch
  if (document.body.classList.contains('guest-mode') && matchMedia('(min-width: 641px)').matches)
    setTimeout(() => document.querySelector('#auth-card form:not(.hidden) input')?.focus(), 60);
}

// ---------- Startseite für nicht Angemeldete ----------
// Die Anmeldekarte wird zwischen Startseite und Dialog verschoben, damit es alle Formulare nur einmal gibt
// Logo-Splash entfernen. Die Hallenkarte wurde im verborgenen Zustand ohne Breite eingepasst (Ersatzbreite) –
// sofort, noch vor dem nächsten Bild, neu einpassen, sonst flackert sie beim Einblenden kurz
// Mindestzeit (Nutzer*in 27.12.2026): Das Logo soll als Auftakt wirken, nicht kurz aufblitzen. Gezählt ab dem Öffnen der Seite;
// lädt es länger, bleibt es bis dahin stehen. `sofort` = ohne Mindestzeit (Website für Gäste). Danach weich in die App überblenden.
// Installierte App auf Android (Hülle bzw. „App installieren“): Davor steht schon das Startbild von Android mit demselben Logo,
// während Chrome startet (rund 0,9 s, von hier aus nicht messbar). Es zählt mit, sonst steht das Logo fast 3 s.
export const STARTBILD_DAVOR = APP_MODUS || (matchMedia('(display-mode: standalone)').matches && /Android/.test(navigator.userAgent));
export const SPLASH_MINDESTENS = STARTBILD_DAVOR ? 900 : 1800, SPLASH_BLENDE = 350;
export let splashSeit = 0, splashEnde = null;   // splashEnde: Zusage, sobald die Daten da sind; verhindert erneutes Einblenden
export function endSplash(sofort = false) {
  if (!document.body.classList.contains('auth-pending')) return Promise.resolve();
  const rest = sofort ? 0 : splashSeit + SPLASH_MINDESTENS - performance.now();
  if (rest <= 0) { splashWeg(!sofort); return Promise.resolve(); }
  return splashEnde ||= new Promise(ok => setTimeout(() => { splashWeg(true); ok(); }, rest));
}
export function splashWeg(blenden) {
  const k = document.body.classList;
  if (!k.contains('auth-pending')) return;
  splashEnde ||= Promise.resolve();
  k.remove('auth-pending');
  if (blenden && !k.contains('guest-mode')) { k.add('splash-blende'); setTimeout(() => k.remove('splash-blende'), SPLASH_BLENDE); }
  if (currentTab === 'map' && !document.body.classList.contains('guest-mode')) {
    try { renderMapView(); } catch (e) { console.warn('Hallenkarte nach dem Start:', e); }
  }
}

// keepSplash: angemeldet, aber die eigenen Daten laden noch – Logo-Splash zeigen (beim Öffnen stehen lassen, nach dem
// Anmelden über das Formular wieder einblenden) statt kurz die Startseite mit Gast- bzw. leeren Daten
export function setGuestMode(on, keepSplash) {
  document.body.classList.toggle('guest-mode', on);
  if (on) splashEnde = null;   // nächste Anmeldung zeigt das Logo wieder
  if (!keepSplash) endSplash(on);
  else if (!splashEnde && !document.body.classList.contains('auth-pending')) { splashSeit = performance.now(); document.body.classList.add('auth-pending'); }
  document.documentElement.removeAttribute('data-ws-frueh');   // ab hier entscheidet guest-mode (früher Start der Website: js/kopf.js)
  // Seit 21.12.2026 ist die Startseite die Website (js/website.js); Anmelden/Registrieren öffnet #auth-modal darüber
  if (on) wsStart(); else { wsStop(); hideAuthNotice(); }
  if (on) {
    // offen lassen, wenn gerade ein Hinweis drinsteht (z. B. „E-Mail bestätigt“), sonst zu
    if (document.getElementById('auth-notice')?.classList.contains('hidden')) closeModal('auth-modal');
    // Nicht mitten in "Passwort vergessen" o. Ä. zurückspringen; neues Passwort gibt es nur angemeldet
    if (!document.getElementById('auth-reset-form').classList.contains('hidden')) switchAuthTab('login');
  }
  showAuthInviteHint(on);
  // App: Anmeldefenster gleich öffnen (schließbar – dahinter bleibt die Website samt Demo); wer sich auf diesem Gerät schon
  // einmal angemeldet hat, bekommt „Anmelden“, sonst „Registrieren“
  if (on && APP_MODUS && !DEMO_AKTIV && document.getElementById('auth-modal')?.classList.contains('hidden'))
    openAuthModal(loadStorage('boulder_app_known', false) ? 'login' : 'register');
}
// Mit Einladungslink, aber ohne Anmeldung: Hinweis zeigen und einmal gleich die Registrierung öffnen
export let authInviteTabShown = false;
export function showAuthInviteHint(on) {
  const hint = document.getElementById('auth-invite-hint');
  if (!hint) return;
  const community = !!pendingCommunityLinkToken(), friend = !!pendingFriendInviteToken();
  const show = !!on && (community || friend);
  hint.classList.toggle('hidden', !show);
  hint.querySelector('.aih-community').classList.toggle('hidden', !community);
  hint.querySelector('.aih-friend').classList.toggle('hidden', community);
  if (show && !authInviteTabShown) { authInviteTabShown = true; openAuthModal('register'); }
}

(function initLanding() {
  // Falls Supabase nicht lädt oder antwortet: nach kurzer Zeit trotzdem die Startseite zeigen
  // Angemeldet und die Daten laden noch: etwas länger warten (langsames Netz), aber nie endlos
  const splashFallback = (waited) => {
    if (!document.body.classList.contains('auth-pending')) return;
    if (authLoadingUserId && waited < 12000) return setTimeout(() => splashFallback(waited + 1000), 1000);
    setGuestMode(!currentAuthUser);
  };
  setTimeout(() => splashFallback(4000), 4000);
})();

// ---------- Hinweise im Anmeldekasten (statt alert/confirm) ----------
export const AUTH_NOTICE_ICONS = {
  error:   `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${symPfad('fehler')}</svg>`,
  success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${symPfad('circlecheck')}</svg>`,
  info:    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${symPfad('info')}</svg>`
};
// kind: 'error' | 'success' | 'info'; opts: { title, action: { label, run: async () => {} } }
export function showAuthNotice(kind, text, opts = {}) {
  const box = document.getElementById('auth-notice');
  if (!box) return;
  if (document.body.classList.contains('guest-mode')) openModal('auth-modal');   // auf der Website steckt der Hinweis im Anmeldefenster
  box.className = `auth-notice is-${kind}`;
  box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  box.innerHTML = `${AUTH_NOTICE_ICONS[kind] || ''}
        <div class="an-body">${opts.title ? `<b class="an-title">${escapeHtmlText(opts.title)}</b>` : ''}${escapeHtmlText(text)}${opts.action ? `<br><button type="button" class="an-action">${escapeHtmlText(opts.action.label)}</button>` : ''}</div>
        <button type="button" class="an-close" aria-label="Hinweis schließen">✕</button>`;
  box.querySelector('.an-close').onclick = hideAuthNotice;
  const btn = box.querySelector('.an-action');
  if (btn) btn.onclick = async () => { btn.disabled = true; try { await opts.action.run(); } finally { btn.disabled = false; } };
  try { box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* egal */ }
}
export const looksLikeEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export function hideAuthNotice() {
  const box = document.getElementById('auth-notice');
  if (box) { box.classList.add('hidden'); box.innerHTML = ''; }
}
// Kurze Einblendung oben am Bildschirm (verschwindet von selbst). kind: 'success' (Standard) | 'info' | 'error'
// Einzige Definition – früher gab es eine zweite in der Statistik, die diese überschrieb und unsichtbar blieb.
export let appToastTimer = null;
export function showAppToast(text, kind = 'success') {
  let el = document.getElementById('app-toast');
  if (!el) { el = document.createElement('div'); el.id = 'app-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.innerHTML = `${AUTH_NOTICE_ICONS[kind] || AUTH_NOTICE_ICONS.success}<span>${escapeHtmlText(text)}</span>`;
  requestAnimationFrame(() => el.classList.add('show'));
  clearTimeout(appToastTimer);
  appToastTimer = setTimeout(() => el.classList.remove('show'), 4500);
}

// tab: 'login' | 'register' | 'forgot' (Link anfordern) | 'reset' (neues Passwort nach Klick auf den Mail-Link)
// Passwort sichtbar/verborgen (Augen-Schalter neben jedem Passwortfeld)
export function setPasswordVisible(btn, on) {
  const input = btn.parentElement.querySelector('input');
  input.type = on ? 'text' : 'password';
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.setAttribute('aria-label', on ? 'Passwort verbergen' : 'Passwort anzeigen');
  btn.querySelector('.pw-eye').classList.toggle('hidden', on);
  btn.querySelector('.pw-eye-off').classList.toggle('hidden', !on);
}
export function togglePasswordVisible(btn) {
  setPasswordVisible(btn, btn.getAttribute('aria-pressed') !== 'true');
  btn.parentElement.querySelector('input').focus();
}

// Anmeldefenster leeren: nach erfolgreicher Anmeldung und beim Abmelden, damit keine Zugangsdaten stehen bleiben
export function clearAuthForms() {
  ['auth-login-form', 'auth-register-form', 'auth-forgot-form', 'auth-reset-form'].forEach(id => {
    const f = document.getElementById(id);
    if (f) f.reset();
  });
  document.querySelectorAll('[data-pw-toggle]').forEach(b => setPasswordVisible(b, false));
  ['auth-reg-strength', 'auth-reset-strength'].forEach(id => {
    const box = document.getElementById(id);
    if (box) { box.classList.add('hidden'); box.classList.remove('weak', 'medium', 'strong'); box.innerHTML = ''; }
  });
  const msg = document.getElementById('auth-forgot-msg');
  if (msg) msg.classList.add('hidden');
}

export function switchAuthTab(tab) {
  hideAuthNotice();
  const forms = { login: 'auth-login-form', register: 'auth-register-form', forgot: 'auth-forgot-form', reset: 'auth-reset-form' };
  Object.entries(forms).forEach(([key, id]) => document.getElementById(id).classList.toggle('hidden', key !== tab));
  const on = 'text-sm font-bold text-emerald-400 border-b-2 border-emerald-400 pb-1';
  const off = 'text-sm font-bold text-slate-400 hover:text-slate-200 pb-1';
  document.getElementById('auth-tab-login-btn').className = tab === 'login' || tab === 'forgot' ? on : off;
  document.getElementById('auth-tab-register-btn').className = tab === 'register' ? on : off;
  // Beim Festlegen des neuen Passworts gibt es nichts zu wechseln: Tabs durch eine Überschrift ersetzen
  document.getElementById('auth-tabs').classList.toggle('hidden', tab === 'reset');
  document.getElementById('auth-reset-title').classList.toggle('hidden', tab !== 'reset');
  if (tab === 'forgot') {
    const email = document.getElementById('auth-login-email').value.trim();
    if (email.includes('@')) document.getElementById('auth-forgot-email').value = email;
    document.getElementById('auth-forgot-msg').classList.add('hidden');
  }
}

// ---------- Passwortstärke ----------
// Bewertet Länge, Zeichenvielfalt und typische Schwachstellen. Ergebnis: 'weak' | 'medium' | 'strong'
export const COMMON_PASSWORD_PARTS = ['passwort', 'password', 'qwert', 'asdf', 'abc123', '123456', '111111', 'boulder', 'klettern', 'letmein', 'hallo', 'welcome', 'iloveyou', 'admin'];
export function passwordStrength(pw) {
  if (!pw) return null;
  const lower = pw.toLowerCase();
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter(re => re.test(pw)).length;
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (pw.length >= 16) score++;
  if (classes >= 3) score++;
  if (classes >= 4) score++;
  const issues = [];
  if (COMMON_PASSWORD_PARTS.some(p => lower.includes(p))) { score -= 2; issues.push('enthält ein häufiges Wort/Muster'); }
  if (/(.)\1\1/.test(pw)) { score--; issues.push('wiederholte Zeichen'); }
  if (/^\d+$/.test(pw)) { score--; issues.push('nur Ziffern'); }
  if (pw.length < 8) issues.unshift('mindestens 8 Zeichen');
  else if (classes < 3) issues.push('Groß-/Kleinbuchstaben, Zahlen und Sonderzeichen mischen');
  const level = pw.length < 8 || score <= 1 ? 'weak' : score <= 3 ? 'medium' : 'strong';
  return { level, issues };
}

export function renderPasswordStrength(input, boxId) {
  const box = document.getElementById(boxId);
  if (!box) return;
  const res = passwordStrength(input.value);
  box.classList.remove('weak', 'medium', 'strong');
  box.classList.toggle('hidden', !res);
  if (!res) { box.innerHTML = ''; return; }
  box.classList.add(res.level);
  const label = { weak: 'Schwach', medium: 'Mittel', strong: 'Stark' }[res.level];
  const hint = res.level !== 'strong' && res.issues.length ? ` <span class="pw-hint">· ${escapeHtmlText(res.issues[0])}</span>` : '';
  box.innerHTML = `<div class="pw-bars"><span></span><span></span><span></span></div><p class="pw-label">Passwortstärke: ${label}${hint}</p>`;
}

// ---------- Passwort vergessen ----------
export async function handleForgotPasswordSubmit(e) {
  e.preventDefault();
  const email = document.getElementById('auth-forgot-email').value.trim();
  if (!looksLikeEmail(email)) return showAuthNotice('error', 'Bitte gib die E-Mail-Adresse deines Kontos ein.');
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl() });
  btn.disabled = false;
  if (error) {
    return showAuthNotice('error', /rate limit|seconds/i.test(error.message || '')
      ? 'Bitte warte kurz, bevor du erneut einen Link anforderst.'
      : authErrorText(error), { title: 'Senden fehlgeschlagen' });
  }
  // Aus Datenschutzgründen nicht verraten, ob es zu der Adresse ein Konto gibt
  showAuthNotice('success', `Falls ein Konto zu ${email} existiert, haben wir dir einen Link geschickt. Prüfe auch deinen Spam-Ordner.`, { title: 'E-Mail ist unterwegs' });
}

// Nach Klick auf den Link in der Mail ist man kurz angemeldet und legt hier das neue Passwort fest
export let authRecoveryShown = false;
export function openPasswordResetForm() {
  if (authRecoveryShown) return;
  authRecoveryShown = true;
  document.getElementById('auth-reset-form').reset();
  renderPasswordStrength(document.getElementById('auth-reset-password'), 'auth-reset-strength');
  switchAuthTab('reset');
  openModal('auth-modal');
}

export async function handleResetPasswordSubmit(e) {
  e.preventDefault();
  const pw = document.getElementById('auth-reset-password').value;
  const pw2 = document.getElementById('auth-reset-password2').value;
  const fail = text => showAuthNotice('error', text);
  if (pw.length < 8) return fail('Das Passwort muss mindestens 8 Zeichen lang sein.');
  if (pw !== pw2) return fail('Die beiden Passwörter stimmen nicht überein.');
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  const { error } = await supabaseClient.auth.updateUser({ password: pw });
  btn.disabled = false;
  if (error) {
    return fail(/different from the old/i.test(error.message || '')
      ? 'Das neue Passwort muss sich vom bisherigen unterscheiden.'
      : /session|expired|invalid/i.test(error.message || '')
        ? 'Der Link ist abgelaufen oder ungültig. Bitte fordere über „Passwort vergessen?“ einen neuen an.'
        : `Speichern fehlgeschlagen: ${error.message}`);
  }
  authRecoveryShown = false;
  closeModal('auth-modal');
  switchAuthTab('login');
  showAppToast('Dein Passwort wurde geändert. Du bist jetzt angemeldet.');
}

export async function handleLoginSubmit(e) {
  e.preventDefault();
  const login = document.getElementById('auth-login-email').value.trim();
  const password = document.getElementById('auth-login-password').value;
  if (!login || !password) {
    showAuthNotice('error', 'Bitte gib deine E-Mail-Adresse oder deinen Benutzernamen und dein Passwort ein.');
    return;
  }
  const byUsername = !login.includes('@');
  if (!byUsername && !looksLikeEmail(login)) {
    showAuthNotice('error', 'Bitte gib eine gültige E-Mail-Adresse ein.');
    document.getElementById('auth-login-email').focus();
    return;
  }

  resetMapGymChoice();   // neue Anmeldung: Hallenkarte startet mit der Stammhalle (vor dem Login, da dieser sofort Daten lädt)
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  hideAuthNotice();
  let email = login;
  if (byUsername) {
    // Supabase meldet nur mit E-Mail an: die Datenbank liefert sie nur bei richtigem Passwort (supabase_username_login.sql)
    const { data, error: lookupError } = await supabaseClient.rpc('login_email_for', { p_login: login, p_password: password });
    if (lookupError || !data) {
      btn.disabled = false;
      const m = lookupError?.message || '';
      return showAuthNotice('error', /LOGIN_LOCKED/.test(m)
        ? 'Zu viele Fehlversuche mit diesem Benutzernamen. Bitte warte 15 Minuten oder melde dich mit deiner E-Mail-Adresse an.'
        : /login_email_for|schema cache|function/i.test(m)
          ? 'Die Anmeldung mit Benutzername ist gerade nicht verfügbar. Bitte melde dich mit deiner E-Mail-Adresse an.'
          : lookupError
            ? authErrorText(lookupError)
            : 'Benutzername oder Passwort ist falsch.', { title: 'Anmeldung fehlgeschlagen' });
    }
    email = data;
  }
  const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
  btn.disabled = false;
  if (!error) clearAuthForms();
  if (error && /not confirmed/i.test(error.message || '')) {
    // Konto existiert, E-Mail aber noch nicht bestätigt -> Bestätigungsmail erneut anbieten
    showAuthNotice('info', 'Bitte klicke auf den Link in der Bestätigungsmail. Keine Mail bekommen? Schau im Spam-Ordner nach oder lass sie dir erneut schicken.', {
      title: 'E-Mail-Adresse noch nicht bestätigt',
      action: { label: 'Bestätigungsmail erneut senden', run: async () => {
        const { error: resendError } = await supabaseClient.auth.resend({ type: 'signup', email, options: { emailRedirectTo: authRedirectUrl() } });
        if (resendError) showAuthNotice('error', authErrorText(resendError), { title: 'Senden fehlgeschlagen' });
        else showAuthNotice('success', byUsername ? 'Die Bestätigungsmail ist erneut an deine E-Mail-Adresse unterwegs.' : `Wir haben die Bestätigungsmail erneut an ${email} geschickt.`, { title: 'E-Mail ist unterwegs' });
      } }
    });
  } else if (error) {
    showAuthNotice('error', authErrorText(error), { title: 'Anmeldung fehlgeschlagen' });
  } else {
    closeModal('auth-modal');
  }
}

export async function handleRegisterSubmit(e) {
  e.preventDefault();
  const email = document.getElementById('auth-reg-email').value.trim();
  const password = document.getElementById('auth-reg-password').value;
  const username = document.getElementById('auth-reg-username').value.trim();
  const alterOk = document.getElementById('auth-reg-adult').checked;

  if (!username) {
    showAuthNotice('error', 'Bitte gib einen Benutzernamen ein.');
    return;
  }

  if (!looksLikeEmail(email)) {
    showAuthNotice('error', 'Bitte gib eine gültige E-Mail-Adresse ein.');
    document.getElementById('auth-reg-email').focus();
    return;
  }
  if (password.length < 8) {
    showAuthNotice('error', 'Das Passwort muss mindestens 8 Zeichen lang sein.');
    document.getElementById('auth-reg-password').focus();
    return;
  }
  if (!alterOk) {
    showAuthNotice('error', 'Die Nutzung ist erst ab 16 Jahren gestattet.');
    return;
  }

  resetMapGymChoice();
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  hideAuthNotice();
  const { data, error } = await supabaseClient.auth.signUp({
    email,
    password,
    options: { data: Object.assign({ username, min_age: 16 },
      pendingFriendInviteToken() ? { invite_token: pendingFriendInviteToken() } : {},
      pendingCommunityLinkToken() ? { community_link_token: pendingCommunityLinkToken(), ...(pendingRouteId() ? { shared_route_id: pendingRouteId() } : {}) } : {}), emailRedirectTo: authRedirectUrl() }
  });
  btn.disabled = false;

  if (error) {
    // Der Trigger handle_new_user lehnt vergebene Namen ab (Groß-/Kleinschreibung egal, supabase_username_unique.sql);
    // Supabase meldet das nur allgemein als Datenbankfehler beim Anlegen des Kontos
    const taken = /database error saving new user/i.test(String(error.message || ''));
    showAuthNotice('error', taken ? 'Dieser Benutzername ist schon vergeben. Bitte wähle einen anderen.' : authErrorText(error), { title: 'Registrierung fehlgeschlagen' });
    if (taken) document.getElementById('auth-reg-username').focus();
  } else if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    // Supabase verschleiert bereits registrierte Adressen (kein Fehler, aber keine Identität)
    switchAuthTab('login');
    document.getElementById('auth-login-email').value = email;
    showAuthNotice('info', 'Zu dieser E-Mail-Adresse gibt es bereits ein Konto. Bitte melde dich an.');
  } else if (!data || !data.session) {
    // E-Mail-Bestätigung aktiv: Anmeldung erst nach Klick auf den Link in der Mail.
    // Kasten bleibt offen (auf der Startseite ist er ohnehin fest), damit der Hinweis sichtbar ist
    switchAuthTab('login');
    document.getElementById('auth-login-email').value = email;
    try { localStorage.setItem('boulder_signup_email', email); } catch (e) { /* egal */ }
    showAuthNotice('success', `Wir haben dir eine Bestätigungsmail an ${email} geschickt. Klicke auf den Link darin, um dein Konto zu aktivieren – danach kannst du dich hier anmelden.`, { title: 'Fast geschafft!' });
  } else {
    closeModal('auth-modal');
    showAppToast('Registrierung erfolgreich – willkommen bei Boulderlytics!');
  }
}

// Verständliche Texte für häufige Supabase-Auth-Fehler
export function authErrorText(error) {
  const m = String(error?.message || error || '');
  if (/rate limit/i.test(m)) return 'Gerade wurden zu viele E-Mails verschickt. Bitte versuche es in etwa einer Stunde erneut.';
  if (/invalid login credentials/i.test(m)) return 'E-Mail-Adresse bzw. Benutzername oder Passwort ist falsch.';
  if (/already registered|already been registered/i.test(m)) return 'Zu dieser E-Mail-Adresse gibt es bereits ein Konto. Bitte melde dich an.';
  if (/password should be at least|weak password/i.test(m)) return 'Das Passwort ist zu kurz oder zu schwach (mindestens 8 Zeichen).';
  if (/invalid email|unable to validate email/i.test(m)) return 'Bitte gib eine gültige E-Mail-Adresse ein.';
  if (/NetworkError|Failed to fetch|Load failed/i.test(m)) return 'Keine Verbindung zum Server. Bitte prüfe deine Internetverbindung.';
  return m;
}

// Link aus einer Auth-Mail hat nicht funktioniert (abgelaufen, schon benutzt, ungültig): verständlich erklären
(function reportAuthLinkError() {
  if (!AUTH_LINK_ERROR) return;
  try { history.replaceState(null, '', location.pathname); } catch (e) { /* egal */ }
  const expired = /otp_expired|expired/i.test(AUTH_LINK_ERROR.code + ' ' + AUTH_LINK_ERROR.description);
  // Erst zeigen, wenn die Sitzungsprüfung fertig ist und die Startseite mit dem Anmeldekasten sichtbar ist
  function showWhenReady(tries) {
    const body = document.body;
    if (body.classList.contains('auth-pending') && tries < 30) return setTimeout(() => showWhenReady(tries + 1), 300);
    if (!body.classList.contains('guest-mode')) return;   // bereits angemeldet: Link-Fehler ist ohne Belang
    let signupEmail = '';
    try { signupEmail = localStorage.getItem('boulder_signup_email') || ''; } catch (e) { /* egal */ }
    if (signupEmail) document.getElementById('auth-login-email').value = signupEmail;
    // Auf diesem Gerät registriert: neue Bestätigungsmail mit einem Tipp, ohne Umweg über einen gescheiterten Login
    const resend = expired && signupEmail ? { label: 'Neue Bestätigungsmail senden', run: async () => {
      const { error } = await supabaseClient.auth.resend({ type: 'signup', email: signupEmail, options: { emailRedirectTo: authRedirectUrl() } });
      if (error) showAuthNotice('error', authErrorText(error), { title: 'Senden fehlgeschlagen' });
      else showAuthNotice('success', `Wir haben die Bestätigungsmail erneut an ${signupEmail} geschickt.`, { title: 'E-Mail ist unterwegs' });
    } } : undefined;
    showAuthNotice('error', expired
      ? 'Bestätigungslink: Melde dich einfach an – du kannst dir die Bestätigungsmail dann erneut schicken lassen.\nPasswort-Link: Fordere über „Passwort vergessen?“ einen neuen an.'
      : `Der Link aus der E-Mail hat nicht funktioniert (${AUTH_LINK_ERROR.description || AUTH_LINK_ERROR.code}).`,
      { title: expired ? 'Link abgelaufen oder bereits benutzt' : 'Link ungültig', action: resend });
  }
  setTimeout(() => showWhenReady(0), 600);
})();

// Rücksprung-Adresse für Bestätigungslinks: die aktuell geöffnete App-Seite (ohne Hash/Parameter)
export function authRedirectUrl() {
  return location.protocol.startsWith('http') ? location.origin + location.pathname : undefined;
}

// Nach dem Klick auf den Bestätigungslink: klar sagen, dass alles geklappt hat und man schon angemeldet ist
export let signupWelcomeShown = false;
export function showSignupWelcome() {
  if (signupWelcomeShown) return;
  signupWelcomeShown = true;
  const el = document.createElement('div');
  el.className = 'fixed inset-0 z-[96] flex items-center justify-center bg-black/60 p-4';
  el.dataset.signupWelcome = '1';
  el.setAttribute('role', 'dialog');
  el.innerHTML = `<div class="w-full max-w-sm rounded-2xl border border-emerald-500/40 bg-slate-800 p-5 text-center space-y-3 shadow-xl">
          <p class="text-3xl" aria-hidden="true">✅</p>
          <h3 class="text-base font-bold text-slate-100">E-Mail bestätigt – willkommen bei Boulderlytics!</h3>
          <p class="text-xs text-slate-400 leading-relaxed">Du bist jetzt angemeldet. Auf anderen Geräten oder in einem anderen Browser meldest du dich mit deiner E-Mail-Adresse und deinem Passwort an.</p>
          <button type="button" class="w-full rounded-lg bg-emerald-600 hover:bg-emerald-500 py-2 text-sm font-bold text-white">Los geht's</button>
        </div>`;
  el.querySelector('button').onclick = () => { el.remove(); maybeShowWelcome(); };
  document.body.appendChild(el);
}

export async function logoutUser() {
  if (DEMO_AKTIV) return demoBeenden();   // Demo-Modus: „Demo beenden“ führt ohne Rückfrage zurück zur Website
  if (!await uiConfirm('Wirklich abmelden?')) return;
  // Hallenkarten nachspeichern, bei denen das vorher gescheitert ist; klappt es wieder nicht, bleiben sie auf dem Gerät
  for (const [g, stand] of Object.entries(kartenGemerkt()[currentAuthUser?.id] || {})) if (stand === 'offen' && scales[g] && mapLayouts[g]) await persistMapLayoutToDb(g);
  resetMapGymChoice();   // nächste Anmeldung (auch eines anderen Kontos) beginnt mit der Stammhalle
  await supabaseClient.auth.signOut();
  assignCurrentAuthUser(null);
  kontoVomGeraet();
  renderAllViews();
}

export let authLoadedUserId = null;   // für wen die Daten schon geladen sind (verhindert Neuladen bei Token-Erneuerung)
export let authLoadingUserId = null;  // für wen gerade geladen wird
supabaseClient.auth.onAuthStateChange(async (event, session) => {
  const mainBtn = document.getElementById('auth-main-btn');
  // Beim Öffnen mit gespeicherter Anmeldung den Splash erst nach dem Laden der eigenen Daten entfernen
  const needsLoad = !!(session && session.user) && authLoadedUserId !== session.user.id;
  setGuestMode(!(session && session.user), needsLoad);

  // Link aus der Passwort-Mail: direkt den Dialog für das neue Passwort zeigen
  if (event === 'PASSWORD_RECOVERY' || (AUTH_RECOVERY_FROM_URL && session && event === 'INITIAL_SESSION')) {
    openPasswordResetForm();
  }

  if (APP_MODUS && session && session.user) saveStorage('boulder_app_known', true);
  if (session && session.user) {
    // Token-Erneuerung (ca. stündlich) und das erneute SIGNED_IN beim Zurückkehren in den Tab betreffen dieselbe,
    // bereits geladene Person: kein komplettes Neuladen – das würde laufende Eingaben (z. B. den Baumodus) überschreiben
    // Nach dem Bestätigungslink kommen SIGNED_IN und INITIAL_SESSION fast gleichzeitig: ein zweites, paralleles Laden
    // verbrauchte den mitgebrachten Community-Link und öffnete die Begrüßung über dessen Rückfrage
    const alreadyLoaded = (authLoadedUserId === session.user.id || authLoadingUserId === session.user.id)
      && (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED');
    assignCurrentAuthUser(session.user);
    mainBtn.className = 'hidden';   // Abmelden steht unter „Mein Konto“ (renderAccountSettings)
    if (alreadyLoaded) {
      // Konto geändert (Name, E-Mail, Passwort): nur die betroffenen Anzeigen neu zeichnen, kein Neuladen
      if (event === 'USER_UPDATED') { renderHomeGreeting(); renderAccountSettings(); }
      return;
    }
    authLoadingUserId = session.user.id;
    // Direkt nach dem Öffnen scheitert der erste Abruf gelegentlich (Sitzung wird noch erneuert): dann kurz warten und
    // noch einmal laden, statt den Splash zu entfernen und die Startseite ohne eigene Daten zu zeigen
    let loadOk = false;
    try {
      for (let attempt = 0; attempt < 3 && !loadOk; attempt++) {
        try {
          if (attempt) await new Promise(r => setTimeout(r, 600 * attempt));
          if (!currentAuthUser) break;
          await fetchAllUserDataFromSupabase();   // legt bei neuen Konten auch das Profil an
          loadOk = true;
        } catch (err) {
          console.warn(`Laden nach der Anmeldung fehlgeschlagen (Versuch ${attempt + 1}):`, err);
        }
      }
    } finally {
      authLoadingUserId = null;
      await endSplash();
    }
    if (!loadOk || !currentAuthUser) { renderAllViews(); return; }   // nächstes Anmelde-Ereignis versucht es erneut
    authLoadedUserId = currentAuthUser.id;
    if (AUTH_SIGNUP_FROM_URL) {
      try { localStorage.removeItem('boulder_signup_email'); } catch (e) { /* egal */ }
      showSignupWelcome();
    }
    if (AUTH_EMAIL_CHANGE_FROM_URL) accEmailChangeReturned(AUTH_EMAIL_CHANGE_FROM_URL);
    await acceptPendingPartnerInvite();
  } else {
    if (event === 'SIGNED_OUT') clearAuthForms();
    authLoadedUserId = null;
    assignPartnerAccessKnown(false);
    assignCurrentAuthUser(null);
    if (event === 'SIGNED_OUT') kontoVomGeraet(); else resetToGuestData();
    personalLeeren();   // auch bei abgelaufener Sitzung oder Abmelden in einem anderen Tab
    mainBtn.innerText = 'Anmelden';
    mainBtn.onclick = () => openAuthModal('login');
    mainBtn.className = 'flex-shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-1.5 px-3 rounded-lg text-xs transition';
    renderAllViews();
    // Bestätigungslink der E-Mail-Änderung in einem Browser ohne Anmeldung geöffnet
    if (event === 'INITIAL_SESSION' && AUTH_EMAIL_CHANGE_FROM_URL) accEmailChangeReturned(AUTH_EMAIL_CHANGE_FROM_URL);
    // Einladungslink ohne Login geöffnet: zuerst anmelden bzw. registrieren (mit der eingeladenen E-Mail)
    if (event === 'INITIAL_SESSION' && getPendingPartnerInvite()) {
      alert('Du wurdest in ein Hallenteam eingeladen. Bitte melde dich mit der E-Mail-Adresse an, an die die Einladung ging.');
      openAuthModal('login');
    }
  }
  renderHome();
});

export function getActiveUserName() {
  if (currentAuthUser && myProfileName) return myProfileName;
  if (currentAuthUser && currentAuthUser.user_metadata?.username) {
    return currentAuthUser.user_metadata.username;
  }
  if (currentAuthUser && currentAuthUser.email) {
    return currentAuthUser.email.split('@')[0];
  }
  return 'Du';
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById('s-date').valueAsDate = new Date();
  document.getElementById('e-date').valueAsDate = new Date();
  const start = initialView();   // vor dem Zeichnen: legt bei laufender Session auch die Halle der Karte fest
  renderAllViews();
  switchView(start);
});

export function openModal(id) {
  delete document.getElementById(id).dataset.hg;   // neu befüllt: ein noch laufendes Speichern öffnet es nicht mehr (imHintergrund in sync.js)
  document.getElementById(id).classList.remove('hidden');
  document.getElementById(id).classList.add('flex');
}

export function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
  document.getElementById(id).classList.remove('flex');
  if (id === 'auth-modal' && document.body.classList.contains('guest-mode')) wsStart();   // Website-Videos wieder an
  // Glückwunsch, der hinter einem offenen Fenster wartete
  if (onbCongratsPending && id !== 'onb-congrats-modal') setTimeout(() => { if (onbCongratsPending) onbCongrats(onbCongratsPending); }, 350);
}
