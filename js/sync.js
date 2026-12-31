/* Boulderlytics – Datenabgleich mit Supabase (Laden & Speichern).
   ES-Modul: alles auf oberster Ebene wird exportiert; den Importblock darunter erzeugt intern/tools/build.ps1. */
// ---------- Importe: erzeugt von intern/tools/build.ps1 – nicht von Hand ändern ----------
import './merkmale.js'; // Ladereihenfolge: dieses Modul läuft direkt nach merkmale.js
import { AUTH_SIGNUP_FROM_URL, supabaseClient } from './supabase-start.js';
import { tagArr } from './helfer.js';
import { applyHomeGymFromAccount, applyRouteExtras, assignCommunityGymMeta, assignEntries, assignFriendsCount,
  assignGoals, assignGoalsDbMissing, assignLocalFriendsList, assignMyAvatarUrl, assignMyCommunities,
  assignMyProfileName, assignPartnerGymMeta, assignPendingRequests, assignPrivateRouteNames, assignProjectEnds,
  assignProjectEndsDbMissing, assignProjects, assignRouteActivities, assignRouteActsDbMissing,
  assignRouteNamesDbMissing, assignScales, assignSessions, assignSocialFeed, builderActive, communityGymMeta,
  currentAuthUser, ensureProfileExists, freshAuthUser, goalsDbMissing, goalsTableMissing, gradSortiert, gymExtras,
  localFriendsList, myCommunities, partnerGymMeta, partnerOps, routeNamesDbMissing, scales } from './kern.js';
import { currentTab, initMapGymDropdown, populateFilterLevelDropdowns } from './navigation.js';
import { applyMapPrefsFromAccount, renderMapDisplaySettings, renderMapView,
  renderMapViewSpaeter } from './karte-ansicht.js';
import { ingestDbMapLayout } from './karte-bau.js';
import { loadSharedRouteRatings, splitArchivedRoutes } from './routen.js';
import { renderActivityData, renderPrivacySettingsUI } from './konto.js';
import { closeModal, endSplash, openModal, showAppToast, showSignupWelcome } from './anmeldung.js';
import { renderSocial } from './freunde.js';
import { loadCommunityCopyNotices, loadCommunityFeed, loadCommunityMergeOffers } from './community.js';
import { applySeenFromAccount, maybeShowNextStepsPrompt, maybeShowWelcome, privHinweisPruefen,
  renderHome } from './startseite.js';
import { assignPartnerAccessKnown, loadPartnerAdminData, loadPartnerProfiles } from './partnerhallen.js';
import { handlePendingCommunityLink, handlePendingFriendInvite, handlePendingPartnerCode,
  startEinladung } from './einladungen.js';
import { actFromRow, loadSessionExtras, projEndFromRow, projectEndsTableMissing, renderActiveSession,
  routeActsLinkImported, routeActsTableMissing } from './projekte-sessions.js';
import { loadGymShares, renderEntries, renderGymScalesView } from './logbuch-hallen.js';
import { initStatsGymFilter, privacyVomServer } from './statistik-basis.js';
import { renderStatsAll, routeNamesTableMissing } from './statistik.js';
import { chLoadInbox, chLoadLive } from './challenges.js';
import { goalFromRow, renderLogbookGoals, renderLogbookProjects } from './ziele.js';
import { trophyAfterSync } from './trophaeen.js';
import { socLoadSettings } from './social.js';
import { rsLadeAlle, rsMitgebrachteRoute } from './route-senden.js';
import { rechtHinweisZeigen } from './rechtstexte.js';
import { loadBlocks } from './melden.js';
// ---------- Ende Importe ----------

// --- SUPABASE DATA SYNC ---
// Profilbilder (id → Bild) für eine Liste von Personen; nur, was die Person für mich freigibt (eigenes immer,
// Freund*innen immer, Community nach Freigabe „Profilbild“). Fehlt die Funktion noch (SQL 17t nicht ausgeführt),
// wird wie früher direkt aus profiles gelesen.
export async function fetchVisibleAvatars(ids) {
  const list = [...new Set((ids || []).filter(Boolean).map(String))];
  if (!list.length || !supabaseClient) return {};
  const { data, error } = await supabaseClient.rpc('visible_avatars', { p_ids: list });
  if (!error) return data || {};
  const { data: rows } = await supabaseClient.from('profiles').select('id, avatar_url').in('id', list);
  return Object.fromEntries((rows || []).filter(r => r.avatar_url).map(r => [String(r.id), r.avatar_url]));
}

// Gewählte Roboter (id → [5 Zahlen]) von Freund*innen; ohne Funktion (SQL 17u fehlt) leer → Roboter aus der ID
export async function fetchRobots(ids) {
  const list = [...new Set((ids || []).filter(Boolean).map(String))];
  if (!list.length || !supabaseClient) return {};
  const { data, error } = await supabaseClient.rpc('visible_robots', { p_ids: list });
  return error ? {} : (data || {});
}

// Neuladen im Hintergrund (23.12.2026): nach dem Speichern schließt das Fenster sofort, die übrigen Daten kommen
// nach. Mehrere Aufrufe kurz hintereinander (z. B. Routen am Stück setzen) ergeben höchstens einen weiteren Lauf.
export let bgRefreshPromise = null;
export let bgRefreshAgain = false;
export function refreshInBackground() {
  if (bgRefreshPromise) { bgRefreshAgain = true; return bgRefreshPromise; }
  bgRefreshPromise = (async () => {
    try {
      do {
        while (builderActive) await new Promise(r => setTimeout(r, 800));   // nie mitten in den Baumodus hinein neu laden
        bgRefreshAgain = false;
        await fetchAllUserDataFromSupabase();
      } while (bgRefreshAgain);
    } catch (err) { console.warn('Neuladen im Hintergrund:', err?.message || err); }
    finally { bgRefreshPromise = null; }
  })();
  return bgRefreshPromise;
}

// Speichern im Hintergrund (Nutzer*in 27.12.2026): Fenster sofort zu, der Rest läuft nach. Gleicher `key` = nacheinander, damit ein
// älterer Stand nie einen neueren überschreibt. Bei einem Fehler: `zurueck` macht lokal Vorweggenommenes rückgängig, der echte Stand
// wird neu geladen, und das Fenster (`modal`) lässt sich mit allen Eingaben wieder öffnen – außer es wurde inzwischen neu befüllt
// (openModal löscht die Marke data-hg). arbeit: wirft bei Fehlern; gibt false zurück, wenn sie die Meldung schon selbst gezeigt hat.
export const hgKetten = {};
export let hgNr = 0;
export function imHintergrund(key, arbeit, { modal = '', fertig = '', fehler = 'Das Speichern hat nicht geklappt.', zurueck = null } = {}) {
  const el = modal ? document.getElementById(modal) : null, marke = String(++hgNr);
  if (el) { closeModal(modal); el.dataset.hg = marke; }
  const hinweis = setTimeout(() => showAppToast('Wird im Hintergrund gespeichert …', 'info'), 1500);   // nur bei langsamer Verbindung
  const lauf = (hgKetten[key] || Promise.resolve()).then(arbeit).then(v => {
    clearTimeout(hinweis);
    if (v === false) { zurueck?.(); if (el?.dataset.hg === marke) openModal(modal); return false; }
    if (fertig) showAppToast(fertig);
    return true;
  }).catch(async err => {
    clearTimeout(hinweis);
    console.warn('Speichern im Hintergrund:', key, err);
    zurueck?.();
    if (currentAuthUser) refreshInBackground();
    const m = err?.message || String(err);
    const text = `${window.t(fehler)}\n\n${/failed to fetch|networkerror|load failed/i.test(m) ? window.t('Keine Verbindung zum Server.') : m}`;
    if (el?.dataset.hg !== marke) alert(text);
    else if (await uiConfirm(text, { ok: 'Eingaben wieder öffnen', cancel: 'Verwerfen' }) && el.dataset.hg === marke) openModal(modal);
    return false;
  });
  hgKetten[key] = lauf;
  return lauf;
}

// Alle unabhängigen Anfragen starten gleichzeitig (27.12.2026: vorher gut 20 nacheinander, das machte den Ladebildschirm lang);
// ausgewertet wird weiter in fester Reihenfolge. Beim Öffnen verschwindet das Logo, sobald Hallen, Routen, Sessions und Ziele da sind;
// Freund*innen, Feed, Bewertungen und Partnerdaten kommen danach. Neue Tabellen hier in `vorab` aufnehmen, nicht einzeln abwarten.
export const vorabStarten = anfrage => { const p = Promise.resolve(anfrage); p.catch(() => {}); return p; };   // Fehler kommen erst beim Auswerten an
export async function fetchAllUserDataFromSupabase() {
  if (!currentAuthUser) return;
  const beimOeffnen = document.body.classList.contains('auth-pending');
  let gescheitert = null, logoWeg = null, links = null;

  try {
    const eigene = (tabelle, felder = '*') => vorabStarten(supabaseClient.from(tabelle).select(felder).eq('user_id', currentAuthUser.id));
    const profilAbfrage = () => supabaseClient.from('profiles').select('privacy_settings, username').eq('id', currentAuthUser.id).single();
    // Zielvorgaben-Spalte ist optional (supabase_partner_stats.sql): fehlt sie, ohne sie laden
    const loadPartnerGyms = async () => {
      const res = await supabaseClient.from('partner_gyms').select('gym_id, slug, stat_targets, gyms(*)');
      return res.error && /stat_targets/.test(res.error.message || '')
        ? supabaseClient.from('partner_gyms').select('gym_id, slug, gyms(*)')
        : res;
    };
    const vorab = {
      hallen: vorabStarten(Promise.all([
        supabaseClient.from('gyms').select('*').eq('user_id', currentAuthUser.id),
        loadPartnerGyms(),
        supabaseClient.from('partner_gym_members').select('gym_id, role').eq('user_id', currentAuthUser.id),
        supabaseClient.from('partner_sector_status').select('gym_id, sector_name, status, updated_at'),
        // Communities (supabase_community.sql): eigene Mitgliedschaften + offene Einladungen
        supabaseClient.rpc('my_communities')
      ])),
      profil: vorabStarten(profilAbfrage()),
      avatar: vorabStarten(fetchVisibleAvatars([currentAuthUser.id])),
      social: vorabStarten(socLoadSettings()),   // eigener Roboter (Startseite, Freundesliste) – ohne Tabelle Standardwerte
      // Konto-Einstellungen nur beim Öffnen vorab: später könnte man sie während des Ladens ändern, dann wäre dieser Stand zu alt
      nutzer: beimOeffnen ? vorabStarten(freshAuthUser()) : null,
      routen: vorabStarten(supabaseClient.from('gym_map_routes').select('*, map_route_interactions(*)')),
      projekte: eigene('projects'), videos: eigene('project_videos'), sessions: eigene('sessions'), aktivitaeten: eigene('route_activities'),
      projektEnden: eigene('route_project_ends'), ziele: eigene('goals'), namen: eigene('route_private_names', 'route_id, name'), log: eigene('log_entries'),
      challenges: vorabStarten(chLoadLive())   // laufende Challenges für Routenkarte und Kartenmarkierung
    };
    // Profilbild nicht aus profiles: avatar_url ist nur über visible_avatars lesbar (Freigabe im Social Tab, SQL 17t)
    let { data: profData } = await vorab.profil;
    if (!profData) {   // neues Konto: Profil anlegen, dann mit dessen Grundeinstellungen weiter
      await ensureProfileExists(currentAuthUser);
      ({ data: profData } = await profilAbfrage());
    }
    assignMyAvatarUrl((await vorab.avatar)[String(currentAuthUser.id)] || null);
    await vorab.social;
    assignMyProfileName(profData?.username || null);   // maßgeblicher Name (nach Umbenennen aktueller als user_metadata)
    if (profData && profData.privacy_settings) {
      privacyVomServer(profData.privacy_settings);
    }

    const [{ data: gymsData, error: gymsErr }, { data: partnerRows, error: partnerLoadError }, { data: memberRows }, { data: sectorStatusRows }, { data: commData, error: commErr }] = await vorab.hallen;
    if (gymsErr) throw gymsErr;   // keine Verbindung: bisherigen Stand behalten, statt alle Hallen verschwinden zu lassen
    if (partnerLoadError) console.warn('Partnerhallen konnten nicht geladen werden:', partnerLoadError.message);
    if (commErr) console.warn('Communities konnten nicht geladen werden (supabase_community.sql ausgeführt?):', commErr.message);

    // Community-Hallen: Rolle je Halle; Hallen anderer Mitglieder zusätzlich laden
    assignMyCommunities(Array.isArray(commData) ? commData : []);
    assignCommunityGymMeta({});
    myCommunities.filter(c => c.my_status === 'accepted').forEach(c => {
      const joinedAt = (c.members || []).find(m => m.user_id === currentAuthUser.id)?.joined_at || null;   // Basis der Statistik in fremden Hallen
      (c.gyms || []).forEach(g => {
        communityGymMeta[String(g.id)] = { communityId: c.id, communityName: c.name, role: c.my_role === 'admin' || c.my_role === 'routes' ? c.my_role : 'member', joinedAt };
      });
    });
    const ownGymIds = new Set((gymsData || []).map(g => String(g.id)));
    const foreignCommGymIds = Object.keys(communityGymMeta).filter(id => !ownGymIds.has(id));
    const { data: commGymRows } = foreignCommGymIds.length
      ? await supabaseClient.from('gyms').select('*').in('id', foreignCommGymIds)
      : { data: [] };

    // Sektorstatus („Umbau“ / „neu“) je Halle – Partner- und Community-Hallen
    const sectorStatusByGym = {};
    (sectorStatusRows || []).forEach(s => {
      (sectorStatusByGym[String(s.gym_id)] ||= {})[s.sector_name] = { status: s.status, updatedAt: s.updated_at };
    });

    const gymRecords = [...(gymsData || [])];
    assignPartnerGymMeta({});
    (partnerRows || []).forEach(partner => {
      const gym = Array.isArray(partner.gyms) ? partner.gyms[0] : partner.gyms;
      if (!gym) return;
      if (!gymRecords.some(existing => String(existing.id) === String(gym.id))) gymRecords.push(gym);
      partnerGymMeta[String(partner.gym_id)] = { slug: partner.slug, memberRole: null, sectorStatus: {}, statTargets: partner.stat_targets || {} };
    });
    (memberRows || []).forEach(m => { if (partnerGymMeta[String(m.gym_id)]) partnerGymMeta[String(m.gym_id)].memberRole = m.role; });
    Object.values(partnerGymMeta).forEach(meta => { meta.sectorStatus = {}; });
    Object.entries(sectorStatusByGym).forEach(([id, st]) => { if (partnerGymMeta[id]) partnerGymMeta[id].sectorStatus = st; });
    (commGymRows || []).forEach(g => { if (!gymRecords.some(existing => String(existing.id) === String(g.id))) gymRecords.push(g); });

    assignScales({});
    gymRecords.forEach(g => {
      const isPartner = !!partnerGymMeta[String(g.id)];
      const comm = isPartner ? null : (communityGymMeta[String(g.id)] || null);
      const isOwner = g.user_id === currentAuthUser.id;
      // Fremde Partner-/Community-Halle mit gleichem Namen wie ein eigenes Profil: Schlüssel eindeutig machen
      let key = g.name;
      if (!isOwner && scales[key]) key = comm ? `${g.name} (Community)` : `${g.name} (Partnerhalle)`;
      scales[key] = {
        db_id: g.id,
        isPartner,
        isOwner,
        isCommunity: !!comm,
        communityId: comm?.communityId || null,
        communityName: comm?.communityName || null,
        communityRole: comm?.role || null,
        communityJoinedAt: (comm && !isOwner) ? comm.joinedAt : null,
        partnerSlug: partnerGymMeta[String(g.id)]?.slug || null,
        memberRole: isOwner ? null : (partnerGymMeta[String(g.id)]?.memberRole || null),
        sectorStatus: sectorStatusByGym[String(g.id)] || {},
        statTargets: partnerGymMeta[String(g.id)]?.statTargets || {},
        hasFB: g.has_fb,
        cycleWeeks: g.cycle_weeks,
        zones: g.zones || [],
        planUrl: g.plan_url,
        mapping: gradSortiert(g.mapping),
        mappingV: g.mapping_v || (gymExtras[g.name] && gymExtras[g.name].mappingV) || {},
        autoConvert: g.auto_convert != null ? g.auto_convert : (gymExtras[g.name] ? gymExtras[g.name].autoConvert !== false : true),
        climb: g.climb_scale || (gymExtras[g.name] && gymExtras[g.name].climb) || null,
        levels: Array.isArray(g.levels) ? g.levels : ((gymExtras[key] || gymExtras[g.name])?.levels || null),
        holdColors: Array.isArray(g.hold_colors) ? g.hold_colors : ((gymExtras[key] || gymExtras[g.name])?.holdColors || [])
      };
      if (g.map_layout) ingestDbMapLayout(key, g.map_layout);
    });
    await Promise.all([
      applyHomeGymFromAccount(vorab.nutzer),   // Stammhalle steht im Konto (braucht die Hallen-IDs)
      applySeenFromAccount(vorab.nutzer),      // „schon gesehen“ (Erste Schritte, Hinweise) – einmal je Anmeldung
      applyMapPrefsFromAccount(vorab.nutzer)   // persönliche Kartenanzeige (Status an Routenpunkten)
    ]);

    const { data: mapData } = await vorab.routen;
    if (mapData) {
      const visibleGymIds = new Set(Object.values(scales).map(g => g.db_id).filter(v => v != null).map(String));
      const mapDataOwn = mapData.filter(r => visibleGymIds.has(String(r.gym_id)));
      const allMapRoutes = mapDataOwn.map(r => {
        const userInteraction = (r.map_route_interactions || []).find(i => i.user_id === currentAuthUser.id) || {};
        const gymObj = Object.values(scales).find(s => s.db_id === r.gym_id);
        return {
          id: r.id,
          gymId: r.gym_id,
          gymName: gymObj ? Object.keys(scales).find(k => scales[k].db_id === r.gym_id) : Object.keys(scales)[0],
          createdBy: r.created_by || null,
          posX: parseFloat(r.pos_x),
          posY: parseFloat(r.pos_y),
          grade: r.grade,
          holdColor: r.hold_color,
          name: r.name,
          sectorName: r.sector_name,
          levelId: r.level_id || null,
          gradeOpinion: r.grade_opinion,
          styles: tagArr(r.styles),
          holdTypes: tagArr(r.hold_types),
          crux: tagArr(r.crux),
          betaUrls: Array.isArray(r.beta_urls) ? r.beta_urls.filter(Boolean) : (r.beta_url ? [r.beta_url] : []),
          betaBys: Array.isArray(r.beta_bys) ? r.beta_bys : (r.beta_by ? [r.beta_by] : []),
          betaAts: Array.isArray(r.beta_ats) ? r.beta_ats : (r.beta_at ? [r.beta_at] : []),
          incline: r.incline || null,
          archivedAt: r.archived_at || null,
          keepInStats: !!r.keep_in_stats,
          climb: r.climb_data || null,
          discipline: r.climb_data ? 'climb' : null,
          setDate: r.set_date ? String(r.set_date).slice(0, 10) : null,
          createdAt: r.created_at || null,
          interaction: {
            status: userInteraction.status || 'open',
            rating: userInteraction.rating || 0,
            feel: userInteraction.feel || null,
            comment: userInteraction.comment || '',
            updatedAt: userInteraction.updated_at || userInteraction.created_at || null,
            attempts: (userInteraction.status || 'open') === 'open' ? null : userInteraction.attempts ?? null,   // offen = keine Versuche (Altbestand)
            projectAt: userInteraction.project_started_at ?? null,
            toppedAt: userInteraction.topped_at ?? null,
            repeatedAt: userInteraction.repeated_at ?? null,
            hiddenInStats: !!userInteraction.hidden_in_stats
          }
        };
      });
      splitArchivedRoutes(allMapRoutes);
      applyRouteExtras();
    }

    const { data: projectsData } = await vorab.projekte;
    const { data: videosData } = await vorab.videos;

    if (projectsData) {
      assignProjects(projectsData.map(p => ({
        id: p.id,
        gym: p.gym,
        zone: p.zone,
        name: p.name,
        level: p.level,
        incline: p.incline,
        holdType: p.hold_type,
        style: p.style,
        setDate: p.set_date,
        createdDate: p.created_date,
        attempts: p.attempts,
        status: p.status,
        completedDate: p.completed_date,
        excludeFromStats: p.exclude_from_stats,
        imageUrl: p.image_url,
        imageTimestamp: p.image_timestamp,
        pinX: p.pin_x !== null ? parseFloat(p.pin_x) : null,
        pinY: p.pin_y !== null ? parseFloat(p.pin_y) : null,
        note: p.note,
        videos: (videosData || []).filter(v => v.project_id === p.id).map(v => ({ id: v.id, url: v.url, timestamp: v.timestamp }))
      })));
    }

    const { data: sessionsData } = await vorab.sessions;
    if (sessionsData) {
      assignSessions(sessionsData.map(s => ({
        id: s.id,
        gym: s.gym,
        date: s.date,
        time: s.time,
        durationMinutes: s.duration_minutes,
        rating: s.rating,
        boulderCounts: s.boulder_counts || {},
        comment: s.comment,
        disciplines: (Array.isArray(s.disciplines) && s.disciplines.length) ? s.disciplines
          : ((loadSessionExtras()[String(s.id)] || {}).disciplines || null),
        hiddenInStats: !!s.hidden_in_stats || !!(loadSessionExtras()[String(s.id)] || {}).hiddenInStats
      })));
    }

    // Routen-Aktivitäten (konto/supabase_route_activities.sql; fehlt die Tabelle, bleibt die Liste leer)
    const { data: actsData, error: actsErr } = await vorab.aktivitaeten;
    assignRouteActsDbMissing(!!actsErr && routeActsTableMissing(actsErr));
    assignRouteActivities(actsData ? actsData.map(actFromRow) : []);
    const verknuepft = vorabStarten(routeActsLinkImported());   // ordnet sofort zu, das Speichern läuft nebenher

    // Aufgegebene Projekte (konto/supabase_project_ends.sql; fehlt die Tabelle, zählen nur abgebaute Projekte)
    const { data: peData, error: peErr } = await vorab.projektEnden;
    assignProjectEndsDbMissing(!!peErr && projectEndsTableMissing(peErr));
    assignProjectEnds(peData ? peData.map(projEndFromRow) : []);

    // Ziele (Tabelle aus supabase_goals.sql; fehlt sie noch, zeigt das Logbuch einen Hinweis)
    const { data: goalsData, error: goalsErr } = await vorab.ziele;
    assignGoalsDbMissing(!!goalsErr && goalsTableMissing(goalsErr));
    if (goalsData) assignGoals(goalsData.map(goalFromRow));
    else if (goalsDbMissing) assignGoals([]);

    // Eigene Projektnamen (Tabelle aus supabase_project_names.sql)
    const { data: namesData, error: namesErr } = await vorab.namen;
    assignRouteNamesDbMissing(!!namesErr && routeNamesTableMissing(namesErr));
    if (namesData) assignPrivateRouteNames(Object.fromEntries(namesData.map(x => [String(x.route_id), x.name])));
    else if (routeNamesDbMissing) assignPrivateRouteNames({});

    const { data: logData } = await vorab.log;
    if (logData) {
      assignEntries(logData.map(e => ({
        id: e.id,
        type: e.type,
        title: e.title,
        content: e.content,
        date: e.date,
        gym: e.gym,
        refId: e.ref_id
      })));
    }

    await vorab.challenges;
    if (beimOeffnen) {   // das Wichtigste ist da: Logo weg, Fenster liegen dann schon offen
      renderAllViews();
      links = startFenster();
      logoWeg = links ? Promise.race([links, new Promise(r => setTimeout(r, 2500))]).then(() => endSplash()) : endSplash();
    }
    await Promise.all([loadPartnerAdminData(), loadPartnerProfiles(), loadSharedRouteRatings(), loadFriendsAndSocialFeed(), verknuepft]);
    assignPartnerAccessKnown(true);   // Partnerhallen & Rollen geladen: jetzt steht fest, wer die Testübersicht sieht
    partnerOps.key = null;  // Hallenplan beim nächsten Zeichnen neu laden
  } catch (err) {
    console.error("Fehler beim Synchronisieren aus Supabase:", err);
    gescheitert = err;
  }
  if (gescheitert && beimOeffnen && !logoWeg) throw gescheitert;   // anmeldung.js versucht es noch einmal

  renderAllViews();   // möglichst noch hinter dem Logo
  rsLadeAlle();   // gesendete Routen für den Brief-Knopf, wartet auf nichts
  trophyAfterSync(!gescheitert, logoWeg);   // Ziele nachholen, dann Trophäen: Einstellungen + Challenges laden, dann prüfen (js/trophaeen.js)
  await logoWeg;   // Hinweise (Toasts) erst zeigen, wenn die App zu sehen ist
  // per QR-Link mitgebrachter Code bzw. Einladung zuerst (Community-Link vor Freundes-Link; der kommt beim nächsten Laden)
  if (!(await links) && !(await handlePendingPartnerCode()) && !(await handlePendingCommunityLink()) && !rsMitgebrachteRoute() && !(await handlePendingFriendInvite()) && !rechtHinweisZeigen()) maybeShowWelcome();
  maybeShowNextStepsPrompt();
  privHinweisPruefen();
}

// Fenster beim Öffnen der App: schon hinter dem Logo öffnen (body.auth-pending blendet sie aus), damit sie zusammen mit der App
// erscheinen und nicht erst danach (Nutzer*in 31.12.2026). Neue Fenster beim Start gehören hierher. Rückgabe: Zusage, wenn erst
// noch ein Einladungslink beim Server geprüft wird (das Logo wartet dann höchstens 2,5 s), sonst null.
export function startFenster() {
  if (AUTH_SIGNUP_FROM_URL) showSignupWelcome();
  const wartet = startEinladung();
  if (wartet === 'link') return (async () => await handlePendingCommunityLink() || await handlePendingFriendInvite())().catch(() => false);
  if (!wartet && !rechtHinweisZeigen()) { maybeShowWelcome(); maybeShowNextStepsPrompt(); }
  return null;
}

export async function loadFriendsAndSocialFeed() {
  if (!currentAuthUser) {
    renderSocial();
    return;
  }

  try {
    const nebenher = vorabStarten(Promise.all([loadBlocks(), chLoadInbox(), loadGymShares(), loadCommunityCopyNotices(), loadCommunityMergeOffers()]));
    const anfragen = vorabStarten(supabaseClient
      .from('friend_requests')
      .select('id, sender_id, status, profiles!friend_requests_sender_id_fkey(username)')
      .eq('receiver_id', currentAuthUser.id)
      .eq('status', 'pending'));

    // Freunde laden (Profilbilder danach gesammelt über visible_avatars)
    const freunde = vorabStarten(supabaseClient
      .from('friend_requests')
      .select('id, sender_id, receiver_id, sender_profile:profiles!friend_requests_sender_id_fkey(id, username), receiver_profile:profiles!friend_requests_receiver_id_fkey(id, username)')
      .or(`sender_id.eq.${currentAuthUser.id},receiver_id.eq.${currentAuthUser.id}`)
      .eq('status', 'accepted'));
    // Feed: nur eigene Einträge und die von Freunden
    const feed = vorabStarten(supabaseClient
      .from('social_feed')
      .select('*, profiles:user_id(privacy_settings)')
      .order('created_at', { ascending: false })
      .limit(80));

    const { data: reqsData } = await anfragen;
    if (reqsData) {
      assignPendingRequests(reqsData.map(r => ({
        id: r.id,
        senderId: r.sender_id,
        senderUsername: r.profiles?.username || 'Unbekannt'
      })));
    }

    const { data: friendsData } = await freunde;
    if (friendsData) {
      const friendsMap = new Map();
      friendsData.forEach(f => {
        if (f.sender_id === currentAuthUser.id && f.receiver_profile?.username) {
          friendsMap.set(f.receiver_profile.id, { id: f.receiver_profile.id, username: f.receiver_profile.username, avatarUrl: null });
        } else if (f.receiver_id === currentAuthUser.id && f.sender_profile?.username) {
          friendsMap.set(f.sender_profile.id, { id: f.sender_profile.id, username: f.sender_profile.username, avatarUrl: null });
        }
      });
      const [avatars, robots] = await Promise.all([fetchVisibleAvatars([...friendsMap.keys()]), fetchRobots([...friendsMap.keys()])]);
      friendsMap.forEach(f => { f.avatarUrl = avatars[String(f.id)] || null; f.robot = robots[String(f.id)] || null; });
      assignLocalFriendsList(Array.from(friendsMap.values()));
      assignFriendsCount(localFriendsList.length);
    }

    const { data: feedData } = await feed;
    if (feedData) {
      const allowedAuthors = new Set([String(currentAuthUser.id), ...localFriendsList.map(f => String(f.id))]);
      assignSocialFeed(feedData
        .filter(sf => {
          if (sf.community_id) return false;   // Community-Einträge stehen im Community-Feed
          if (!allowedAuthors.has(String(sf.user_id))) return false;
          if (String(sf.user_id) === String(currentAuthUser.id)) return true; // eigene Einträge immer sichtbar
          const authorPriv = sf.profiles?.privacy_settings || {};
          if (authorPriv.allOff && sf.type !== 'friendship') return false;
          if (sf.type === 'challenge' && authorPriv.shareChallenges === false) return false;
          if ((sf.type === 'new_project' || sf.type === 'ascend') && authorPriv.shareProjects === false) return false;
          if (sf.type === 'session' && authorPriv.shareSessions === false) return false;
          if (sf.type === 'goal' && authorPriv.shareGoals !== true) return false;
          return true;
        })
        .map(sf => ({
          id: sf.id,
          userId: sf.user_id,
          user: sf.username,
          type: sf.type,
          title: sf.title,
          text: sf.text,
          date: sf.date,
          createdAt: sf.created_at,
          imageUrl: sf.image_url
        })));
    }
    await Promise.all([nebenher, loadCommunityFeed(false)]);
  } catch (e) {
    console.error("Fehler beim Laden der Social-Daten:", e);
  }

  renderSocial();
  renderHome();
}

export function renderAllViews() {
  initMapGymDropdown();
  populateFilterLevelDropdowns();
  if (currentTab === 'map') renderMapView(); else renderMapViewSpaeter();
  renderPrivacySettingsUI();
  renderMapDisplaySettings();
  renderActivityData();
  renderGymScalesView();
  renderEntries();
  renderActiveSession();
  renderLogbookProjects();
  renderLogbookGoals();
  renderSocial();
  renderHome();
  initStatsGymFilter();
  renderStatsAll();
}
