/* Boulderlytics – Ruhetimer (FAB auf der Hallenkarte).
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './statmodus.js'; // Ladereihenfolge: dieses Modul läuft direkt nach statmodus.js
import { loadStorage, saveStorage } from './kern.js';
// ---------- Ende Importe ----------

// --- RUHETIMER (FAB auf der Hallenkarte) ---
// Endzeitpunkt-basiert: bleibt genau, auch wenn der Browser Intervalle drosselt. Alarm = Ton (auch bei stummgeschaltetem iPhone-Klingelschalter),
// Vibration, Benachrichtigung (falls erlaubt) und Banner. Wake Lock hält den Bildschirm während des Laufens an.
export let timerInterval = null, timerSeconds = 120, timerDuration = 120, timerRunning = false, timerEndAt = 0;
export let timerWakeLock = null, timerAudio = null, timerAlarmStopTimeout = null;

// Weckton im Stil gängiger Handy-Wecker: weicher Marimba-Klang statt harter Piepser, aufsteigender Dur-Dreiklang
// (C–E–G–C, zweimal, dann Pause) und langsam ansteigende Lautstärke – setzt sich im Hallenlärm durch, ohne
// Umstehende zu erschrecken. Die Datei deckt die ganze Alarmdauer ab, damit das Anschwellen nicht neu beginnt.
export const TIMER_ALARM_SECONDS = 45;
export function buildAlarmWavUrl() {
  const rate = 22050, total = Math.floor(rate * TIMER_ALARM_SECONDS);
  const notes = [523.25, 659.25, 783.99, 1046.5];          // C5 E5 G5 C6
  const step = 0.14, phrase = 0.95, cycle = 2.6, ring = 1.1;  // Abstand der Töne, 2. Durchgang, Musterlänge, Nachklang (s)
  const strikes = [];
  for (let c = 0; c * cycle < TIMER_ALARM_SECONDS; c++) {
    [0, phrase].forEach(p => notes.forEach((f, i) => strikes.push({ t: c * cycle + p + i * step, f, last: i === notes.length - 1 })));
  }
  const mix = new Float32Array(total);
  const len = Math.floor(ring * rate);
  strikes.forEach(({ t, f, last }) => {
    const start = Math.floor(t * rate);
    const decay = last ? 3.2 : 5.5;                        // der Schlusston klingt etwas länger
    for (let j = 0; j < len && start + j < total; j++) {
      const x = j / rate;
      const env = Math.min(1, x / 0.004) * Math.exp(-x * decay);   // 4 ms weicher Anschlag, dann Ausklingen
      // Marimba-Charakter: Grundton + leiser Oberton bei ~4× (klingt schneller ab)
      mix[start + j] += env * (Math.sin(2 * Math.PI * f * x) + 0.22 * Math.exp(-x * 9) * Math.sin(2 * Math.PI * f * 3.93 * x));
    }
  });
  let peak = 0;
  for (let i = 0; i < total; i++) peak = Math.max(peak, Math.abs(mix[i]));
  const norm = peak > 0 ? 0.9 / peak : 0;

  const buf = new ArrayBuffer(44 + total * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + total * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, total * 2, true);
  for (let i = 0; i < total; i++) {
    const gain = 0.3 + 0.7 * Math.min(1, i / (rate * 12));   // in ~12 s von 30 % auf volle Lautstärke
    v.setInt16(44 + i * 2, Math.round(mix[i] * norm * gain * 32767), true);
  }
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}
// Muss durch eine Nutzer-Geste (Start-Klick) freigeschaltet werden, sonst blockieren iOS/Android späteres Abspielen
export function unlockTimerAudio() {
  try {
    if (!timerAudio) { timerAudio = new Audio(buildAlarmWavUrl()); timerAudio.loop = true; timerAudio.preload = 'auto'; }
    timerAudio.muted = true;
    const p = timerAudio.play();
    if (p && p.then) p.then(() => { timerAudio.pause(); timerAudio.currentTime = 0; timerAudio.muted = false; }).catch(() => { timerAudio.muted = false; });
  } catch (e) { /* kein Audio verfügbar */ }
}
export function playTimerAlarm() {
  try { if (timerAudio) { timerAudio.muted = false; timerAudio.currentTime = 0; const p = timerAudio.play(); if (p && p.catch) p.catch(() => {}); } } catch (e) {}
  try { if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 400, 150, 800]); } catch (e) {}
  clearTimeout(timerAlarmStopTimeout);
  timerAlarmStopTimeout = setTimeout(dismissTimerAlarm, TIMER_ALARM_SECONDS * 1000);   // Alarm endet von selbst
}
export function dismissTimerAlarm() {
  clearTimeout(timerAlarmStopTimeout);
  try { if (timerAudio) { timerAudio.pause(); timerAudio.currentTime = 0; } } catch (e) {}
  try { if (navigator.vibrate) navigator.vibrate(0); } catch (e) {}
  const b = document.getElementById('timer-alarm-banner');
  if (b) { b.classList.add('hidden'); b.classList.remove('flex'); }
}
export function showTimerAlarmBanner() {
  const b = document.getElementById('timer-alarm-banner');
  if (b) { b.classList.remove('hidden'); b.classList.add('flex'); }
  try {
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
      new Notification('⏰ Pausenzeit abgelaufen!', { body: 'Zeit für den nächsten Versuch.', tag: 'rest-timer' });
    }
  } catch (e) { /* manche Mobil-Browser erlauben den Konstruktor nicht */ }
}

export function requestTimerWakeLock() {
  try {
    if ('wakeLock' in navigator && !timerWakeLock) {
      navigator.wakeLock.request('screen').then(l => { timerWakeLock = l; l.addEventListener('release', () => { timerWakeLock = null; }); }).catch(() => {});
    }
  } catch (e) {}
}
export function releaseTimerWakeLock() {
  try { if (timerWakeLock) { timerWakeLock.release(); timerWakeLock = null; } } catch (e) {}
}

export function fmtTimer(sec) {
  return `${Math.floor(sec / 60).toString().padStart(2, '0')}:${(sec % 60).toString().padStart(2, '0')}`;
}
export function updateTimerDisplay() {
  const disp = document.getElementById('timer-display');
  if (disp) disp.innerText = fmtTimer(timerSeconds);
  const badge = document.getElementById('map-fab-timer-badge');
  if (badge) {
    const show = timerRunning || (timerSeconds > 0 && timerSeconds < timerDuration);
    badge.innerText = fmtTimer(timerSeconds);
    badge.classList.toggle('hidden', !show);
    badge.classList.toggle('flex', show);
  }
  const fab = document.getElementById('map-fab-timer-btn');
  if (fab) fab.classList.toggle('ring-2', timerRunning), fab.classList.toggle('ring-emerald-500', timerRunning);
  const btn = document.getElementById('timer-start-btn');
  if (btn) btn.innerText = timerRunning ? 'Pause' : (timerSeconds < timerDuration && timerSeconds > 0 ? 'Weiter' : 'Start');
  document.querySelectorAll('[data-timer-preset]').forEach(b => {
    const on = parseInt(b.dataset.timerPreset, 10) === timerDuration;
    b.classList.toggle('bg-emerald-600', on); b.classList.toggle('text-white', on);
    b.classList.toggle('bg-slate-700', !on);
  });
  const clockBtn = document.getElementById('timer-clock-btn');
  if (clockBtn) clockBtn.classList.toggle('hidden', !/android/i.test(navigator.userAgent));
}
export function stopTimerTicking() {
  clearInterval(timerInterval); timerInterval = null; timerRunning = false; releaseTimerWakeLock();
}
export function timerTick() {
  if (!timerRunning) return;
  const rem = Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
  timerSeconds = rem;
  if (rem <= 0) { finishTimer(); return; }
  updateTimerDisplay();
}
export function finishTimer() {
  stopTimerTicking();
  timerSeconds = timerDuration;     // bereit für die nächste Pause
  updateTimerDisplay();
  playTimerAlarm();
  showTimerAlarmBanner();
}
export function setTimerSeconds(sec) {
  stopTimerTicking(); dismissTimerAlarm();
  timerDuration = sec; timerSeconds = sec; updateTimerDisplay();
  saveStorage('boulder_timer_dauer', sec);   // zuletzt gewählte Zeit, auch für „Knopf halten“
}
// Ton freischalten + nach Benachrichtigungen fragen: nur aus einer Nutzer-Geste heraus
export function timerErlaubnis() {
  unlockTimerAudio();
  try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission()?.catch?.(() => {}); } catch (e) {}
}
// Timer-Knopf halten (js/halten.js): volle Zeit von vorn, auch wenn er schon läuft
export function timerNeuStarten() { resetTimer(); timerLaufen(); }
export function toggleTimer() {
  dismissTimerAlarm();
  if (timerRunning) {
    timerTick(); if (!timerRunning) return;
    stopTimerTicking(); updateTimerDisplay();
    return;
  }
  if (timerSeconds <= 0) timerSeconds = timerDuration;
  timerErlaubnis();
  timerLaufen();
}
export function timerLaufen() {
  timerEndAt = Date.now() + timerSeconds * 1000;
  timerRunning = true;
  timerInterval = setInterval(timerTick, 250);
  requestTimerWakeLock();
  updateTimerDisplay();
}
export function resetTimer() {
  stopTimerTicking(); dismissTimerAlarm();
  timerSeconds = timerDuration; updateTimerDisplay();
}
// Android: Timer zusätzlich in der System-Uhr-App anlegen (läuft dort auch bei gesperrtem Bildschirm)
export function openClockTimer() {
  const secs = Math.max(1, timerRunning ? Math.ceil((timerEndAt - Date.now()) / 1000) : timerSeconds);
  window.location.href = `intent:#Intent;action=android.intent.action.SET_TIMER;i.android.intent.extra.alarm.LENGTH=${secs};S.android.intent.extra.alarm.MESSAGE=Ruhetimer;B.android.intent.extra.alarm.SKIP_UI=false;end`;
}
// Rückkehr in die App (z. B. nach Bildschirmsperre): Restzeit sofort nachziehen, Wake Lock erneuern
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !timerRunning) return;
  requestTimerWakeLock(); timerTick();
});
{ const s = loadStorage('boulder_timer_dauer', 120); if ([120, 180, 300].includes(s)) timerDuration = timerSeconds = s; }
document.addEventListener('DOMContentLoaded', updateTimerDisplay);
