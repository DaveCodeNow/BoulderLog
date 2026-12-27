/* Boulderlytics – Lucide-Icons (inline SVG in Akzentfarbe) statt Emojis/Symbole.
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './halten.js'; // Ladereihenfolge: dieses Modul läuft direkt nach halten.js
// ---------- Ende Importe ----------

/* Lucide-Icons (inline SVG, Akzentfarbe) ersetzen Emojis/Symbole – auch in dynamisch erzeugten Inhalten */
(function () {
  const P = {
    star:'<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    target:'<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    x:'<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    trophy:'<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-1.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98 1.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
    zap:'<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    timer:'<line x1="10" x2="14" y1="2" y2="2"/><line x1="12" x2="15" y1="14" y2="11"/><circle cx="12" cy="14" r="8"/>',
    pin:'<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    circlex:'<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
    users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    medal:'<path d="M7.21 15 2.66 7.14a2 2 0 0 1 .13-2.2L4.4 2.8A2 2 0 0 1 6 2h12a2 2 0 0 1 1.6.8l1.6 2.14a2 2 0 0 1 .14 2.2L16.79 15"/><path d="M11 12 5.12 2.2"/><path d="m13 12 5.88-9.8"/><path d="M8 7h8"/><circle cx="12" cy="17" r="5"/><path d="M12 18v-2h-.5"/>',
    building:'<path d="M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z"/><path d="M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2"/><path d="M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"/><path d="M10 6h4"/><path d="M10 10h4"/><path d="M10 14h4"/><path d="M10 18h4"/>',
    pencil:'<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>',
    hourglass:'<path d="M5 22h14"/><path d="M5 2h14"/><path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22"/><path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2"/>',
    trash:'<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
    hardhat:'<path d="M2 18a1 1 0 0 0 1 1h18a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1H3a1 1 0 0 0-1 1v2z"/><path d="M10 10V5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5"/><path d="M4 15v-3a6 6 0 0 1 6-6"/><path d="M14 6a6 6 0 0 1 6 6v3"/>',
    right:'<path d="m9 18 6-6-6-6"/>', down:'<path d="m6 9 6 6 6-6"/>',
    /* Session-Timer (21.12.2026): Wiedergabe-Symbole nach Lucide (play, pause, square), gefüllt. ⏵ = Start/Fortsetzen –
       ▶ bleibt der Aufklapp-Pfeil (right). */
    play:'<polygon points="7 4 19 12 7 20 7 4"/>',
    pause:'<rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/>',
    stop:'<rect x="5.5" y="5.5" width="13" height="13" rx="2"/>',
    mountain:'<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
    /* Fels aus dem Boulderlytics-Logo (ohne Pfeil, vereinfacht), Quelle: intern/assets/favicon.svg – steht für Bouldern */
    // Statistik = Pfeil aus dem Logo (Linie mit vier Punkten + Spitze), 19.12.2026 – ersetzt 📊/📈
    trend:'<path d="M2.5 20.5 9.1 12.8l3.4 1.2 7.4-8.1" stroke-width="1.6"/><path d="M18.9 4.5 21.8 3.5 21.2 6.5Z" stroke-width="1.6"/>',
    rock:'<path d="M2.3 14.7 5.7 7.25 12.7 3.9 17.3 6.25 20.3 10.05 21.7 15.2 16.35 20.2H6.4Z"/><path d="M2.3 14.7 9.1 9.2 12.7 3.9"/><path d="M5.7 7.25 9.1 9.2 17.3 6.25"/><path d="M6.4 20.2 12.7 17.65 18 14.25 20.3 10.05"/><path d="M16.35 20.2 12.7 17.65"/><path d="M16.35 20.2 18 14.25 21.7 15.2"/>',
    reset:'<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    flower:'<circle cx="12" cy="12" r="3"/><path d="M12 16.5A4.5 4.5 0 1 1 7.5 12 4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 1 1 4.5 4.5 4.5 4.5 0 1 1-4.5 4.5"/><path d="M12 7.5V9"/><path d="M7.5 12H9"/><path d="M16.5 12H15"/><path d="M12 16.5V15"/>',
    sparkles:'<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/><path d="M4 17v2"/><path d="M5 18H3"/>',
    wrench:'<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    calendar:'<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    mail:'<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    flame:'<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
    compass:'<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
    lock:'<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    lockopen:'<rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
    palette:'<path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"/><circle cx="13.5" cy="6.5" r=".5"/><circle cx="17.5" cy="10.5" r=".5"/><circle cx="6.5" cy="12.5" r=".5"/><circle cx="8.5" cy="7.5" r=".5"/>',
    camera:'<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
    rocket:'<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
    clip:'<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
    map:'<polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21 3 6"/><line x1="9" x2="9" y1="3" y2="18"/><line x1="15" x2="15" y1="6" y2="21"/>',
    eraser:'<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
    sliders:'<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
    chart:'<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    alert:'<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    alarm:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/><path d="M6.38 18.7 4 21"/><path d="M17.64 18.67 20 21"/>',
    clock:'<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    notepen:'<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z"/>',
    video:'<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
    eyeoff:'<path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/>',
    eye:'<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    paw:'<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z"/>',
    hand:'<path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2"/><path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2"/><path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
    rect:'<rect width="20" height="12" x="2" y="6" rx="2"/>',
    panel:'<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
    scissors:'<circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/>',
    wand:'<path d="m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72"/><path d="m14 7 3 3"/><path d="M5 6v4"/><path d="M19 14v4"/><path d="M10 2v2"/><path d="M7 8H3"/><path d="M21 16h-4"/><path d="M11 3H9"/>',
    undo:'<path d="M9 14 4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>',
    check:'<path d="M20 6 9 17l-5-5"/>',
    circlecheck:'<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    arrowr:'<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    chevronsup:'<path d="m17 11-5-5-5 5"/><path d="m17 18-5-5-5 5"/>',
    chevronup:'<path d="m18 15-6-6-6 6"/>',
    arrowu:'<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
    arrowd:'<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
    arrowlr:'<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
    arrowud:'<path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/>',
    home:'<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    settings:'<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
    thumb:'<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>',
    meh:'<circle cx="12" cy="12" r="10"/><line x1="8" x2="16" y1="15" y2="15"/><line x1="9" x2="9.01" y1="9" y2="9"/><line x1="15" x2="15.01" y1="9" y2="9"/>',
    search:'<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    ban:'<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
    user:'<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    sprout:'<path d="M7 20h10"/><path d="M10 20c5.5-2.5.8-6.4 3-10"/><path d="M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z"/><path d="M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z"/>',
    dumbbell:'<path d="M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829z"/><path d="m2.5 21.5 1.4-1.4"/><path d="m20.1 3.9 1.4-1.4"/><path d="M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829z"/><path d="m9.6 14.4 4.8-4.8"/>',
    crown:'<path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z"/><path d="M5 21h14"/>',
    /* Melden (25.12.2026): Lucide „octagon-alert“; Fahne = Challenges, Dreieck = Warnhinweise */
    octagon:'<path d="M12 16h.01"/><path d="M12 8v4"/><path d="M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z"/>',
    flag:'<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
    dice:'<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M8 8h.01"/><path d="M16 8h.01"/><path d="M12 12h.01"/><path d="M8 16h.01"/><path d="M16 16h.01"/>',
    circle:'<circle cx="12" cy="12" r="10"/>',
    bed:'<path d="M2 4v16"/><path d="M2 8h18a2 2 0 0 1 2 2v10"/><path d="M2 17h20"/><path d="M6 8v9"/>',
    orbit:'<circle cx="12" cy="12" r="3"/><circle cx="19" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><path d="M10.4 21.9a10 10 0 0 0 9.941-15.416"/><path d="M13.5 2.1a10 10 0 0 0-9.841 15.416"/>',
    history:'<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    book:'<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
    link:'<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    repeat:'<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
    /* Routenlisten (21.12.2026): Lucide „list-checks“ */
    /* Freundschaftsanfrage (22.12.2026): Lucide „user-plus“ statt 👋 */
    userplus:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
    /* Restliche Emojis (25.12.2026), nach Lucide */
    phone:'<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
    landmark:'<path d="M3 22h18"/><path d="M6 18v-7"/><path d="M10 18v-7"/><path d="M14 18v-7"/><path d="M18 18v-7"/><path d="M4 18h16"/><polygon points="12 2 20 7 4 7"/>',
    megaphone:'<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    box:'<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
    key:'<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>',
    mask:'<path d="M2 12a5 5 0 0 0 5 5 8 8 0 0 1 5 2 8 8 0 0 1 5-2 5 5 0 0 0 5-5V7h-5a8 8 0 0 0-5 2 8 8 0 0 0-5-2H2Z"/><path d="M6 11c1.5 0 3 .5 3 2-2 0-3 0-3-2Z"/><path d="M18 11c-1.5 0-3 .5-3 2 2 0 3 0 3-2Z"/>',
    info:'<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    image:'<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
    lifebuoy:'<circle cx="12" cy="12" r="10"/><path d="m4.93 4.93 4.24 4.24"/><path d="m14.83 9.17 4.24-4.24"/><path d="m14.83 14.83 4.24 4.24"/><path d="m9.17 14.83-4.24 4.24"/><circle cx="12" cy="12" r="4"/>',
    ruler:'<path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z"/><path d="m14.5 12.5 2-2"/><path d="m11.5 9.5 2-2"/><path d="m8.5 6.5 2-2"/><path d="m17.5 15.5 2-2"/>',
    ladder:'<path d="M7 2v20"/><path d="M17 2v20"/><path d="M7 6h10"/><path d="M7 12h10"/><path d="M7 18h10"/>',
    arrowur:'<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
    listchecks:'<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
    handshake:'<path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/>'
  };
  const FILLED = { star:1, circle:1, play:1, pause:1, stop:1 };
  const DOT = { '🟢':'#22c55e','🔵':'#3b82f6','🟠':'#f97316','🟡':'#ffe600','🔴':'#ef4444','⚫':'#090d16','⚪':'#f8fafc','🟣':'#a855f7' };
  const M = {
    '⭐':'star','★':'star','☆':'star0','🌟':'sparkles','🎯':'target','✕':'x','🏆':'chevronsup','🔼':'chevronup','🏆\uFE0E':'trophy','⚡':'zap','⏱':'timer','📍':'pin','❌':'circlex',
    '👥':'users','🤝':'handshake','🫂':'link','🔗':'link','📖':'book',   /* 🤝 = Partnerhallen, 🫂 = Kontakte vernetzt */'🏅':'medal','🥇':'medal','🥈':'medal','🥉':'medal','🏢':'building','✏️':'pencil','✎':'pencil','⏳':'hourglass','⌛':'hourglass',
    '🗑️':'trash','🗑':'trash','🏗️':'hardhat','▶':'right','⏵':'play','⏸':'pause','⏹':'stop','▼':'down','🧗':'mountain','🪨':'rock','↺':'reset','🌸':'flower','🎉':'sparkles','📅':'calendar','🔧':'wrench','🗓':'calendar',
    '✉️':'mail','📧':'mail','🔥':'flame','🧭':'compass','🔒':'lock','🚩':'flag','🛑':'octagon','🙈':'eyeoff','🔓':'lockopen','🎨':'palette','📷':'camera','🚀':'rocket','📋':'clip','🗺️':'map','🧹':'eraser',
    '🎛️':'sliders','📊':'trend','📈':'trend','⚠️':'alert','⏰':'alarm','🕒':'clock','📝':'notepen','🎬':'video','👀':'eye','🐾':'paw','✋':'hand','▭':'rect','◩':'panel',
    '✂':'scissors','🪄':'wand','↶':'undo','✓':'check','✅':'circlecheck','→':'arrowr','↑':'arrowu','↓':'arrowd','↔':'arrowlr','⇅':'arrowud','🏠':'home','⚙️':'settings','👍':'thumb',
    '😐':'meh','🔍':'search','🚫':'ban','👤':'user','👋':'userplus','🌱':'sprout','💪':'dumbbell','📌':'pin','👑':'crown','🏁':'flag','🎲':'dice','🔁':'repeat','○':'circle0','🪵':'circle0','🗂':'history','😴':'bed','🌍':'orbit','☑':'listchecks',
    '📱':'phone','🏛':'landmark','📣':'megaphone','✨':'sparkles','📦':'box','🔑':'key','📩':'mail','🕘':'history','🎭':'mask','♻':'reset','ℹ':'info','👁':'eye','🖼':'image',
    '🛟':'lifebuoy','⛰':'mountain','🏔':'mountain','📏':'ruler','🪜':'ladder','↗':'arrowur'
  };
  for (const k in DOT) M[k] = 'dot';
  const keys = Object.keys(M).sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const RE = new RegExp('(' + keys.join('|') + ')\\uFE0F*', 'g');
  const REopt = new RegExp('(' + keys.join('|') + ')\\uFE0F*\\s?', 'g');
  const SKIP = /^(SCRIPT|STYLE|TEXTAREA|TITLE|INPUT|SVG)$/i;
  // Challenge-Symbole in der Challenge-Farbe: Medaille immer (außer in der Anleitung, dort alle Symbole gleich), Fahne/Pokal/Flamme nur im Challenge-Zusammenhang
  // Der Knopf in der Hallenkarte gehört zu den übrigen Knöpfen und bleibt in der Akzentfarbe (Nutzer*in 26.12.2026)
  const istChal = (ch, host) => (ch === '🏅' && !host?.closest('.guide-list,#map-fab-challenges-btn')) || (/^(🏁|🏆\uFE0E|🔥)$/u.test(ch) && !!host?.closest('#challenges-modal,#challenge-leaderboard-modal,.chal-sym'));
  // Projekt-Aussagen immer in der Projektfarbe: 🎯 direkt vor „Projekt“ (🎯 steht sonst auch für Ziele) oder alles unter .proj-farbe
  const istProj = (ch, host, danach) => (ch === '🎯' && /^\s*((neue|aktive|laufende|new|active)s?\s+)?proje[ck]t/i.test(danach || '')) || !!host?.closest('.proj-farbe');
  // Weniger Grün (27.12.2026): Symbole nehmen die Schriftfarbe an; Akzentfarbe nur noch für „geschafft“ (Top, Häkchen).
  // --ico setzt eine eigene Farbe für einen Bereich (z. B. .chal-farbe).
  const GRUEN = new Set(['🏆', '✅', '✓']);
  function svg(ch, host, danach) {
    const n = M[ch]; const dot = n === 'dot';
    const name = dot ? 'circle' : n.replace(/0$/, '');
    const fill = dot ? DOT[ch] : (FILLED[name] && n !== 'star0' && n !== 'circle0') ? 'currentColor' : 'none';
    const onSolid = host && host.closest('[class*="bg-emerald"],[class*="bg-red"],[class*="bg-amber"],.ico-cur');
    const col = dot ? DOT[ch] : onSolid ? 'currentColor' : istChal(ch, host) ? 'var(--chal)' : istProj(ch, host, danach) ? 'var(--proj)' : GRUEN.has(ch) ? 'var(--accent)' : ch === '⚡' || ch === '⭐' ? 'rgb(var(--gold))' : 'var(--ico, currentColor)';
    // Jedes Symbol (je Farbe) nur einmal bauen und danach kopieren – innerHTML je Emoji kostete beim Start und bei jedem
    // Neuaufbau eines Reiters spürbar Zeit (am Handy ~25 ms). Die Kopie ist dasselbe Element.
    const key = ch + '|' + col;
    const fertig = TPL.get(key);
    if (fertig) return fertig.cloneNode(true);
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', dot ? DOT[ch] : (fill === 'currentColor' ? col : 'none'));
    s.setAttribute('stroke', col); s.setAttribute('stroke-width', dot ? '1' : '2');
    s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    s.setAttribute('width', '1.1em'); s.setAttribute('height', '1.1em'); s.setAttribute('aria-hidden', 'true');
    s.style.cssText = 'display:inline-block;vertical-align:-0.2em;flex-shrink:0';
    s.innerHTML = P[name] || P.circle;
    TPL.set(key, s.cloneNode(true));
    return s;
  }
  const TPL = new Map();
  function fix(root) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const todo = [];
    for (let n; (n = w.nextNode());) { RE.lastIndex = 0; if (RE.test(n.nodeValue)) todo.push(n); }
    for (const t of todo) {
      const p = t.parentElement; if (!p || p.closest('svg')) continue;
      if (SKIP.test(p.tagName)) continue;
      if (p.tagName === 'OPTION') { t.nodeValue = t.nodeValue.replace(REopt, ''); continue; }
      const frag = document.createDocumentFragment(); let last = 0; const v = t.nodeValue; RE.lastIndex = 0; let m;
      while ((m = RE.exec(v))) {
        frag.appendChild(document.createTextNode(v.slice(last, m.index)));
        frag.appendChild(svg(m[1], p, v.slice(m.index + m[0].length, m.index + m[0].length + 24))); last = m.index + m[0].length;
      }
      frag.appendChild(document.createTextNode(v.slice(last)));
      t.replaceWith(frag);
    }
  }
  // sofort ersetzen (MutationObserver läuft vor dem Zeichnen) und nur die neuen Knoten prüfen – früher per
  // requestAnimationFrame: wurde innerhalb eines Animationsbilds neu gezeichnet (Karte), war das Emoji ein Bild lang zu sehen
  const mo = new MutationObserver(recs => {
    const roots = new Set();
    for (const r of recs) {
      if (r.type === 'characterData') { if (r.target.parentElement) roots.add(r.target.parentElement); continue; }
      r.addedNodes.forEach(n => { const e = n.nodeType === 1 ? n : n.parentElement; if (e && e.isConnected) roots.add(e); });
    }
    roots.forEach(e => { if (e.isConnected) fix(e); });
  });
  function start() { fix(document.body); mo.observe(document.body, { childList: true, subtree: true, characterData: true }); }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', start) : start();
})();
