/* Boulderlytics – Einstieg der App: index.html lädt nur diese Datei (als Modul, am Ende des body).
   Erzeugt von intern/tools/build.ps1 aus der Modul-Liste dort – nicht von Hand ändern.
   1) import der letzten Datei startet die Kette: jedes Modul importiert als Erstes sein voriges, so laufen alle
      in fester Reihenfolge:
        demo, supabase-start, helfer, symbole, ereignisse, kern, merkmale, sync, navigation, karte-ansicht,
        karte-canvas, karte-bau, lupe, zauberstab, schneiden, bauhilfen, planschnitt, benennen, baumenue, routen,
        konto, anmeldung, freunde, community, startseite, partnerhallen, hallenplan, einladungen, hallenstatistik,
        personal, projekte-sessions, lose, schnell, logbuch-hallen, statistik-basis, statistik, challenges, ziele,
        trophaeen, roboter, social, route-senden, listen, heatmap, robo, statmodus, ruhetimer, halten, icons,
        auswahl, theme, rechtstexte, dialoge, feedback, melden, installieren, website-daten, website, zurueck, i18n.
   2) Alle exportierten Funktionen beim Klick-Verteiler anmelden (data-on-…, js/ereignisse.js), dann data-app="bereit". */
import './i18n.js';
import { uiRegisterActions } from './ereignisse.js';
import * as demo from './demo.js';
import * as supabaseStart from './supabase-start.js';
import * as helfer from './helfer.js';
import * as symbole from './symbole.js';
import * as ereignisse from './ereignisse.js';
import * as kern from './kern.js';
import * as merkmale from './merkmale.js';
import * as sync from './sync.js';
import * as navigation from './navigation.js';
import * as karteAnsicht from './karte-ansicht.js';
import * as karteCanvas from './karte-canvas.js';
import * as karteBau from './karte-bau.js';
import * as lupe from './lupe.js';
import * as zauberstab from './zauberstab.js';
import * as schneiden from './schneiden.js';
import * as bauhilfen from './bauhilfen.js';
import * as planschnitt from './planschnitt.js';
import * as benennen from './benennen.js';
import * as baumenue from './baumenue.js';
import * as routen from './routen.js';
import * as konto from './konto.js';
import * as anmeldung from './anmeldung.js';
import * as freunde from './freunde.js';
import * as community from './community.js';
import * as startseite from './startseite.js';
import * as partnerhallen from './partnerhallen.js';
import * as hallenplan from './hallenplan.js';
import * as einladungen from './einladungen.js';
import * as hallenstatistik from './hallenstatistik.js';
import * as personal from './personal.js';
import * as projekteSessions from './projekte-sessions.js';
import * as lose from './lose.js';
import * as schnell from './schnell.js';
import * as logbuchHallen from './logbuch-hallen.js';
import * as statistikBasis from './statistik-basis.js';
import * as statistik from './statistik.js';
import * as challenges from './challenges.js';
import * as ziele from './ziele.js';
import * as trophaeen from './trophaeen.js';
import * as roboter from './roboter.js';
import * as social from './social.js';
import * as routeSenden from './route-senden.js';
import * as listen from './listen.js';
import * as heatmap from './heatmap.js';
import * as robo from './robo.js';
import * as statmodus from './statmodus.js';
import * as ruhetimer from './ruhetimer.js';
import * as halten from './halten.js';
import * as icons from './icons.js';
import * as auswahl from './auswahl.js';
import * as theme from './theme.js';
import * as rechtstexte from './rechtstexte.js';
import * as dialoge from './dialoge.js';
import * as feedback from './feedback.js';
import * as melden from './melden.js';
import * as installieren from './installieren.js';
import * as websiteDaten from './website-daten.js';
import * as website from './website.js';
import * as zurueck from './zurueck.js';
import * as i18n from './i18n.js';

uiRegisterActions(demo, supabaseStart, helfer, symbole, ereignisse, kern, merkmale, sync, navigation, karteAnsicht,
  karteCanvas, karteBau, lupe, zauberstab, schneiden, bauhilfen, planschnitt, benennen, baumenue, routen, konto,
  anmeldung, freunde, community, startseite, partnerhallen, hallenplan, einladungen, hallenstatistik, personal,
  projekteSessions, lose, schnell, logbuchHallen, statistikBasis, statistik, challenges, ziele, trophaeen, roboter,
  social, routeSenden, listen, heatmap, robo, statmodus, ruhetimer, halten, icons, auswahl, theme, rechtstexte,
  dialoge, feedback, melden, installieren, websiteDaten, website, zurueck, i18n);
document.documentElement.dataset.app = 'bereit';   // alle Module gelaufen (Signal u. a. für intern/tools/schnelltest)
