/**
 * Client-Side Live Stats, Snap Counts, Power Rankings & Stat-Correction Sync Service
 * (Shared Across All 32 NFL Team Sites & Remote Opponent Player Dossiers)
 *
 * Keeps every statistical surface across the entire site accurate within ~1 hour of any game
 * finishing AND automatically re-verifies for official NFL post-game stat corrections (1–6 days later):
 *  - Player Game Logs (`weeklyLog2026`) + Snap Trends / Weekly Snap Matrix (`snapSummary`, `primarySnapPct`)
 *  - 2026 Player Season Stats, Career 2026 Row, NGS, PFR Adv, QBR & 32-Team Positional Leaderboards
 *  - 4-Unit 32-Team Stats & Rankings (`teamStats`, `teamStatRankings`, Home card & Matchup comparison)
 *  - 6-Source Verified Power Rankings (`/api/live-power-rankings` + browser-direct ESPN FPI)
 *  - Playoff Monte Carlo `weeklyTeamStats` (EPA/SRS) & Projected Draft Pick Slots
 *  - Remote Opponent Player Dossiers (zero extra network calls via shared in-memory league cache)
 *
 * Boot-Speed Guarantee:
 *  - Persists compacted per-team live overlays in IndexedDB (`49ers_faithful_live_stats_v1`) so repeat
 *    loads hydrate fresh stats in <20ms with ZERO blocking network wait.
 *  - Background refresh runs asynchronously AFTER first render, gated by adaptive cadence:
 *    15m within 24h post-game, 45m within 6 days (stat-correction window), 4h steady-state.
 */

import { ALL_NFL_TEAMS, getActiveTeamConfig, normalizeAnyTeamAbbr, resolveTeamConfig } from '../config/teamRegistry.js';
import {
  LIVE_STATS_ACTIVE_TTL_MS,
  applyLiveTeamStatsAndPlayoffMetrics,
  applyNflverseLiveStatsToTeamRoster,
  computeStatsCorrectionFingerprint,
  decodeCsvResponseBytes,
  extractEspnBoxscoreWeeklyRows,
  extractEspnTeamStatsEntry,
  getMaxLoggedWeekInRoster,
  isTeamStatsScoringValid,
  mergeEspnBoxscoreDeltasIntoRoster,
  parseCsvRows,
  resolvePlayerStatsSyncCadence,
  syncLiveDraftPickSlotsFromStandings
} from '../engine/liveStatsSyncEngine.js';
import { resolveConsistentPowerRankings } from '../engine/powerRankingsEngine.js';
import { parseEspnFpiJson } from '../engine/powerRankingsLiveFetcher.js';
import { resolveReadOnlyPlatformApiBase } from './aiWorkerClient.js';
import { fetchCachedEspnEventSummary } from './dataService.js';

const LIVE_STATS_IDB_NAME = '49ers_faithful_live_stats_v1';
const LIVE_STATS_IDB_STORE = 'team_stats_snapshots';
const LIVE_STATS_IDB_VERSION = 1;
// Bump snapshot payload schema whenever scoring/leaderboard serialization fixes ship
// so previously cached clients discard stale/corrupted teamStats snapshots on boot.
const LIVE_STATS_SNAPSHOT_SCHEMA_VERSION = 2;
const OPTIONAL_ADV_REFRESH_TTL_MS = 6 * 3_600_000; // NGS / PFR / QBR refresh cadence
const POWER_RANKINGS_REFRESH_TTL_MS = 45 * 60_000;

// In-memory league-wide nflverse snapshot shared across active team + remote opponent dossiers
const leagueNflverseCacheBySeason = new Map();
const inFlightStatsSyncByTeam = new Map();
const lastSyncMetaByTeam = new Map();
const lastPowerRankingsSyncByTeam = new Map();

function getTeamStatsCacheKey(teamSlug = '49ers', seasonYear = 2026) {
  return `${String(teamSlug || '49ers').toLowerCase()}:${Number(seasonYear) || 2026}`;
}

function openLiveStatsDb() {
  if (typeof indexedDB === 'undefined' || !indexedDB) return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const req = indexedDB.open(LIVE_STATS_IDB_NAME, LIVE_STATS_IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(LIVE_STATS_IDB_STORE)) {
          db.createObjectStore(LIVE_STATS_IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readLiveStatsSnapshotFromIdb(cacheKey) {
  const db = await openLiveStatsDb();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(LIVE_STATS_IDB_STORE, 'readonly');
      const req = tx.objectStore(LIVE_STATS_IDB_STORE).get(cacheKey);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeLiveStatsSnapshotToIdb(cacheKey, snapshot) {
  const db = await openLiveStatsDb();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(LIVE_STATS_IDB_STORE, 'readwrite');
      tx.objectStore(LIVE_STATS_IDB_STORE).put(snapshot, cacheKey);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function fetchWithTimeoutSafe(url, { timeoutMs = 11000, cache = 'no-cache' } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { cache, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchNflverseDatasetCsv(workerBase, dataset, seasonYear, { timeoutMs = 12000 } = {}) {
  const url = `${workerBase.replace(/\/+$/, '')}/api/nflverse-feed?dataset=${encodeURIComponent(dataset)}&season=${encodeURIComponent(String(seasonYear))}`;
  const res = await fetchWithTimeoutSafe(url, { timeoutMs, cache: 'no-cache' });
  if (!res.ok) return null;
  const ct = String(res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) return null;
  const buf = await res.arrayBuffer();
  const text = await decodeCsvResponseBytes(buf);
  if (!text || text.length < 20) return null;
  return parseCsvRows(text);
}

async function mapWithLimit(items = [], limit = 6, fn = async () => {}) {
  const out = new Array(items.length);
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const i = cursor++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, Math.max(1, items.length)) }, worker));
  return out;
}

export function buildTeamRecordsMapFromAppData(appData, liveStandingsMap = null) {
  const map = new Map();
  const ingestRecord = (rawAbbr, st) => {
    const norm = normalizeAnyTeamAbbr(rawAbbr);
    if (!norm || !st || map.has(norm)) return;
    const w = Number(st.wins || 0);
    const l = Number(st.losses || 0);
    const t = Number(st.ties || 0);
    const gp = w + l + t;
    const rawPf = st.pf ?? st.pointsFor;
    const rawPa = st.pa ?? st.pointsAgainst;
    const hasPf = rawPf != null && Number.isFinite(Number(rawPf));
    const hasPa = rawPa != null && Number.isFinite(Number(rawPa));
    const hasScoring = hasPf && hasPa && (Number(rawPf) > 0 || Number(rawPa) > 0 || gp > 0);
    const pf = hasScoring ? Number(rawPf) : null;
    const pa = hasScoring ? Number(rawPa) : null;
    const rawPd = st.pd ?? st.pointDiff;
    const pd =
      rawPd != null && Number.isFinite(Number(rawPd))
        ? Number(rawPd)
        : pf != null && pa != null
          ? pf - pa
          : 0;
    map.set(norm, {
      wins: w,
      losses: l,
      ties: t,
      pointsFor: pf,
      pointsAgainst: pa,
      pointDiff: pd,
      seed: Number(st.playoffSeed ?? st.seed ?? 0),
      record: st.record || (t > 0 ? `${w}-${l}-${t}` : `${w}-${l}`)
    });
  };

  // 1. Live ESPN standings (explicit param or hydrated runtime map on appData)
  for (const candidateMap of [liveStandingsMap, appData?._liveStandingsMap]) {
    if (candidateMap && typeof candidateMap.entries === 'function' && candidateMap.size > 0) {
      for (const [abbr, st] of candidateMap.entries()) {
        ingestRecord(abbr, st);
      }
    }
  }

  // 2. Synchronized 32-team Playoff Simulator standings (16 conferenceTeams + 16 otherConferenceStandings)
  const sim = appData?.seasonal?.playoffPicture?.simulatorInputs || {};
  for (const list of [sim.conferenceTeams, sim.nfcTeams]) {
    if (!Array.isArray(list)) continue;
    for (const st of list) {
      if (st?.abbr) ingestRecord(st.abbr, st);
    }
  }
  for (const obj of [sim.otherConferenceStandings, sim.afcStandings, sim.standingsByAbbr]) {
    if (!obj || typeof obj !== 'object') continue;
    for (const [abbr, st] of Object.entries(obj)) {
      ingestRecord(abbr, st);
    }
  }

  return map;
}

function buildCompactTeamStatsSnapshot(appData, { syncedAt, syncedMaxWeek, fingerprint }) {
  const playersById = {};
  for (const p of appData?.roster?.players || []) {
    if (!p?.id) continue;
    playersById[String(p.id)] = {
      weeklyLog2026: p.weeklyLog2026 || [],
      snapSummary: p.snapSummary || null,
      primarySnapPct: p.primarySnapPct ?? null,
      stats2026: p.stats2026 || null,
      careerSeasons: p.careerSeasons || [],
      nextGenStats: p.nextGenStats || null,
      pfrAdvStats: p.pfrAdvStats || null,
      statProfile2026: p.statProfile2026 || null,
      _nflverseMaxStatWeek: p._nflverseMaxStatWeek ?? null
    };
  }
  const candidateTeamStats = appData?.scheduleMatchup?.teamStats || null;
  const safeTeamStats = isTeamStatsScoringValid(candidateTeamStats) ? candidateTeamStats : null;
  return {
    v: LIVE_STATS_SNAPSHOT_SCHEMA_VERSION,
    teamSlug: resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig()).slug,
    seasonYear: Number(appData?.meta?.seasonYear) || 2026,
    syncedAt,
    syncedMaxWeek,
    fingerprint,
    playersById,
    positionalLeaderboards: appData?.roster?.positionalLeaderboards || null,
    peerDirectory: appData?.roster?.peerDirectory || null,
    teamStats: safeTeamStats,
    teamStatRankings: safeTeamStats ? appData?.scheduleMatchup?.teamStatRankings || null : null,
    powerRankings: appData?.scheduleMatchup?.powerRankings || null,
    weeklyTeamStats: appData?.seasonal?.playoffPicture?.simulatorInputs?.weeklyTeamStats || null,
    pickInventory: appData?.seasonal?.draftPrep2027?.pickInventory || null
  };
}

export function applyCompactTeamStatsSnapshot(appData, snap) {
  if (!appData || !snap || !snap.playersById) return false;
  if (Number(snap.v || 0) < LIVE_STATS_SNAPSHOT_SCHEMA_VERSION) return false;
  const staticUpdatedMs = Date.parse(appData?.meta?.updatedAt || '') || 0;
  const snapSyncedMs = Date.parse(snap.syncedAt || '') || 0;
  const staticMaxWk = getMaxLoggedWeekInRoster(appData.roster);
  // Never overwrite a newer static bundle with an older IndexedDB snapshot!
  if (Number(snap.syncedMaxWeek || 0) < staticMaxWk) return false;
  if (Number(snap.syncedMaxWeek || 0) === staticMaxWk && snapSyncedMs > 0 && staticUpdatedMs > snapSyncedMs) {
    return false;
  }

  let mutated = false;
  for (const p of appData.roster?.players || []) {
    const patch = snap.playersById[String(p?.id || '')];
    if (!patch) continue;
    if (Array.isArray(patch.weeklyLog2026) && patch.weeklyLog2026.length > 0) {
      p.weeklyLog2026 = patch.weeklyLog2026;
      mutated = true;
    }
    if (patch.snapSummary) p.snapSummary = patch.snapSummary;
    if (patch.primarySnapPct != null) p.primarySnapPct = patch.primarySnapPct;
    if (patch.stats2026) p.stats2026 = patch.stats2026;
    if (Array.isArray(patch.careerSeasons) && patch.careerSeasons.length > 0) {
      p.careerSeasons = patch.careerSeasons;
    }
    if (patch.nextGenStats) p.nextGenStats = patch.nextGenStats;
    if (patch.pfrAdvStats) p.pfrAdvStats = patch.pfrAdvStats;
    if (patch.statProfile2026) p.statProfile2026 = patch.statProfile2026;
    if (patch._nflverseMaxStatWeek != null) p._nflverseMaxStatWeek = patch._nflverseMaxStatWeek;
  }
  if (snap.positionalLeaderboards && appData.roster) {
    appData.roster.positionalLeaderboards = snap.positionalLeaderboards;
  }
  if (snap.peerDirectory && appData.roster) {
    appData.roster.peerDirectory = snap.peerDirectory;
  }
  if (
    snap.teamStats?.units?.length &&
    appData.scheduleMatchup &&
    isTeamStatsScoringValid(snap.teamStats, { referenceTeamStats: appData.scheduleMatchup.teamStats })
  ) {
    appData.scheduleMatchup.teamStats = snap.teamStats;
    if (Array.isArray(snap.teamStatRankings)) {
      appData.scheduleMatchup.teamStatRankings = snap.teamStatRankings;
    }
    mutated = true;
  }
  if (snap.powerRankings?.sources?.length && appData.scheduleMatchup) {
    appData.scheduleMatchup.powerRankings = snap.powerRankings;
    mutated = true;
  }
  if (snap.weeklyTeamStats && appData.seasonal?.playoffPicture?.simulatorInputs) {
    appData.seasonal.playoffPicture.simulatorInputs.weeklyTeamStats = {
      ...(appData.seasonal.playoffPicture.simulatorInputs.weeklyTeamStats || {}),
      ...snap.weeklyTeamStats
    };
  }
  if (Array.isArray(snap.pickInventory) && snap.pickInventory.length > 0 && appData.seasonal?.draftPrep2027) {
    appData.seasonal.draftPrep2027.pickInventory = snap.pickInventory;
  }
  if (mutated) {
    appData._liveStatsSyncedAt = snap.syncedAt;
    appData._liveStatsMaxWeek = Number(snap.syncedMaxWeek || staticMaxWk);
  }
  return mutated;
}

/**
 * Fast (<20ms) IndexedDB live stats hydration on boot so repeat visits immediately show fresh
 * Week 13+ Game Logs, Snap Matrix, Team Stats & Power Rankings with zero network wait.
 */
export async function hydrateCachedLiveStatsOnBoot(appData) {
  if (!appData?.roster || !appData?.meta) return false;
  const activeTeam = resolveTeamConfig(appData.meta.teamAbbr || getActiveTeamConfig());
  const seasonYear = Number(appData.meta.seasonYear) || 2026;
  const cacheKey = getTeamStatsCacheKey(activeTeam.slug, seasonYear);
  const snap = await readLiveStatsSnapshotFromIdb(cacheKey);
  if (!snap) return false;
  const applied = applyCompactTeamStatsSnapshot(appData, snap);
  if (applied) {
    lastSyncMetaByTeam.set(cacheKey, {
      syncedAtMs: Date.parse(snap.syncedAt || '') || 0,
      syncedMaxWeek: Number(snap.syncedMaxWeek || 0),
      fingerprint: snap.fingerprint || ''
    });
  }
  return applied;
}

/**
 * Fetches & caches the league-wide nflverse core datasets in memory (`45m` TTL) so all 32 teams
 * and remote opponent player dossiers share a single parsed league snapshot.
 */
async function loadOrGetLeagueNflverseSnapshot(workerBase, seasonYear, { force = false, includeOptionalAdv = false } = {}) {
  const key = String(Number(seasonYear) || 2026);
  const nowMs = Date.now();
  const cached = leagueNflverseCacheBySeason.get(key);
  const coreFresh = Boolean(cached && !force && nowMs - cached.fetchedAtMs < LIVE_STATS_ACTIVE_TTL_MS);

  let snap = cached ? { ...cached } : null;
  if (!coreFresh) {
    const [statsTeamReg, statsTeamWeek, statsPlayerReg, statsPlayerWeek, snapsCurrent, gamesRows] =
      await Promise.all([
        fetchNflverseDatasetCsv(workerBase, 'stats_team_reg', seasonYear).catch(() => null),
        fetchNflverseDatasetCsv(workerBase, 'stats_team_week', seasonYear).catch(() => null),
        fetchNflverseDatasetCsv(workerBase, 'stats_player_reg', seasonYear).catch(() => null),
        fetchNflverseDatasetCsv(workerBase, 'stats_player_week', seasonYear).catch(() => null),
        fetchNflverseDatasetCsv(workerBase, 'snap_counts', seasonYear).catch(() => null),
        fetchNflverseDatasetCsv(workerBase, 'games', seasonYear).catch(() => null)
      ]);
    const hasAny = Boolean(
      (statsTeamReg && statsTeamReg.length) ||
        (statsTeamWeek && statsTeamWeek.length) ||
        (statsPlayerReg && statsPlayerReg.length) ||
        (statsPlayerWeek && statsPlayerWeek.length) ||
        (snapsCurrent && snapsCurrent.length)
    );
    if (hasAny) {
      snap = {
        ...(snap || {}),
        seasonYear: Number(seasonYear) || 2026,
        fetchedAtMs: nowMs,
        statsTeamReg: statsTeamReg || snap?.statsTeamReg || [],
        statsTeamWeek: statsTeamWeek || snap?.statsTeamWeek || [],
        statsPlayerReg: statsPlayerReg || snap?.statsPlayerReg || [],
        statsPlayerWeek: statsPlayerWeek || snap?.statsPlayerWeek || [],
        snapsCurrent: snapsCurrent || snap?.snapsCurrent || [],
        gamesRows: gamesRows || snap?.gamesRows || []
      };
      leagueNflverseCacheBySeason.set(key, snap);
    }
  }

  if (snap && includeOptionalAdv) {
    const advFresh = Boolean(snap.advFetchedAtMs && !force && nowMs - snap.advFetchedAtMs < OPTIONAL_ADV_REFRESH_TTL_MS);
    if (!advFresh) {
      const [ngsPassing, ngsReceiving, ngsRushing, pfrPassWeek, pfrRushWeek, pfrRecWeek, pfrDefWeek, qbrWeek] =
        await Promise.all([
          fetchNflverseDatasetCsv(workerBase, 'ngs_passing', seasonYear).catch(() => null),
          fetchNflverseDatasetCsv(workerBase, 'ngs_receiving', seasonYear).catch(() => null),
          fetchNflverseDatasetCsv(workerBase, 'ngs_rushing', seasonYear).catch(() => null),
          fetchNflverseDatasetCsv(workerBase, 'pfr_week_pass', seasonYear).catch(() => null),
          fetchNflverseDatasetCsv(workerBase, 'pfr_week_rush', seasonYear).catch(() => null),
          fetchNflverseDatasetCsv(workerBase, 'pfr_week_rec', seasonYear).catch(() => null),
          fetchNflverseDatasetCsv(workerBase, 'pfr_week_def', seasonYear).catch(() => null),
          fetchNflverseDatasetCsv(workerBase, 'qbr_week', seasonYear).catch(() => null)
        ]);
      snap = {
        ...snap,
        advFetchedAtMs: nowMs,
        ngsPassing: ngsPassing || snap.ngsPassing || [],
        ngsReceiving: ngsReceiving || snap.ngsReceiving || [],
        ngsRushing: ngsRushing || snap.ngsRushing || [],
        pfrPassWeek: pfrPassWeek || snap.pfrPassWeek || [],
        pfrRushWeek: pfrRushWeek || snap.pfrRushWeek || [],
        pfrRecWeek: pfrRecWeek || snap.pfrRecWeek || [],
        pfrDefWeek: pfrDefWeek || snap.pfrDefWeek || [],
        qbrWeek: qbrWeek || snap.qbrWeek || []
      };
      leagueNflverseCacheBySeason.set(key, snap);
    }
  }

  return snap;
}

/**
 * Hydrates live Power Rankings via Edge Worker `/api/live-power-rankings` (+ browser-direct ESPN FPI
 * when not already returned by Worker due to ESPN WAF on Worker IPs).
 */
async function hydrateLivePowerRankingsIfDue(appData, { workerBase = '', force = false } = {}) {
  if (!appData?.scheduleMatchup) return false;
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const seasonYear = Number(appData?.meta?.seasonYear) || 2026;
  const currentWeek = Number(appData?.meta?.currentWeek) || 1;
  const cacheKey = getTeamStatsCacheKey(activeTeam.slug, seasonYear);
  const nowMs = Date.now();

  const existingConsistent = resolveConsistentPowerRankings(
    appData.scheduleMatchup.powerRankings || {},
    appData.scheduleMatchup.schedule || [],
    {
      currentWeek,
      sfRecord: appData.meta?.teamRecord || null,
      nowMs,
      teamAbbr: activeTeam.abbr
    }
  );
  const lastPrMs = lastPowerRankingsSyncByTeam.get(cacheKey) || 0;
  const existingActiveSources = Array.isArray(existingConsistent?.sources) ? existingConsistent.sources : [];
  const prIsStaleOrEmpty =
    existingActiveSources.length < 2 || existingConsistent?.cohortStatus === 'awaiting_postgame_updates';
  if (!force && !prIsStaleOrEmpty && nowMs - lastPrMs < POWER_RANKINGS_REFRESH_TTL_MS) {
    return false;
  }

  const incomingSources = [];
  if (workerBase) {
    try {
      const qs = new URLSearchParams({
        team: activeTeam.slug,
        season: String(seasonYear),
        week: String(currentWeek)
      });
      const res = await fetchWithTimeoutSafe(`${workerBase.replace(/\/+$/, '')}/api/live-power-rankings?${qs.toString()}`, {
        timeoutMs: 11000,
        cache: 'no-cache'
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.sources)) {
          incomingSources.push(...data.sources);
        }
      }
    } catch {
      // ignore transient worker error
    }
  }

  // Also fetch browser-direct ESPN FPI if Worker didn't return `espn_fpi` (ESPN WAF blocks Worker IPs, not browsers)
  const hasEspnFpi = incomingSources.some(s => s?.id === 'espn_fpi');
  if (!hasEspnFpi && workerBase) {
    try {
      const fpiRes = await fetchWithTimeoutSafe(
        `https://site.web.api.espn.com/apis/fitt/v3/sports/football/nfl/powerindex?region=us&lang=en&season=${seasonYear}&limit=32`,
        { timeoutMs: 8000, cache: 'no-cache' }
      );
      if (fpiRes.ok) {
        const fpiJson = await fpiRes.json();
        const parsedFpi = parseEspnFpiJson(fpiJson, activeTeam.abbr);
        if (parsedFpi) incomingSources.push(parsedFpi);
      }
    } catch {
      // ignore browser FPI error
    }
  }

  lastPowerRankingsSyncByTeam.set(cacheKey, nowMs);
  if (incomingSources.length === 0) return false;

  // Merge fresh verified sources with existing verified sources (fresh wins by `id`)
  const mergedById = new Map();
  const prevSources =
    appData.scheduleMatchup.powerRankings?.allSources ||
    appData.scheduleMatchup.powerRankings?.sources ||
    [];
  for (const s of prevSources) {
    if (s?.id && s.verified) mergedById.set(s.id, s);
  }
  for (const s of incomingSources) {
    if (s?.id && s.verified) mergedById.set(s.id, s);
  }

  const combined = [...mergedById.values()];
  const consistent = resolveConsistentPowerRankings(
    { sources: combined, allSources: combined },
    appData.scheduleMatchup.schedule || [],
    {
      currentWeek,
      sfRecord: appData.meta?.teamRecord || null,
      nowMs,
      teamAbbr: activeTeam.abbr
    }
  );
  const nextActiveSources = Array.isArray(consistent?.sources) ? consistent.sources : [];
  if (nextActiveSources.length === 0 && existingActiveSources.length > 0) {
    return false;
  }

  appData.scheduleMatchup.powerRankings = {
    ...(appData.scheduleMatchup.powerRankings || {}),
    consensusRank: consistent.consensusRank,
    averageRank: consistent.averageRank,
    medianRank: consistent.medianRank,
    previousRank: consistent.previousRank,
    rangeMin: consistent.rangeMin,
    rangeMax: consistent.rangeMax,
    rangeDisplay: consistent.rangeDisplay,
    rangeShort: consistent.rangeShort,
    weekLabel: consistent.weekLabel,
    consistentThroughWeek: consistent.consistentThroughWeek,
    cohortStatus: consistent.cohortStatus,
    synthesizedTakeaway: consistent.synthesizedTakeaway || appData.scheduleMatchup.powerRankings?.synthesizedTakeaway,
    sourcesCount: nextActiveSources.length,
    sources: nextActiveSources,
    allSources: combined,
    excludedStaleSources: consistent.excludedStaleSources || [],
    disregardedOutlets: (consistent.excludedStaleSources || []).map(s => s.shortName || s.outlet),
    asOfIso: new Date(nowMs).toISOString()
  };
  return true;
}

/**
 * Main non-blocking Live Stats, Snap Counts, Team Stats, Power Rankings & Stat-Correction
 * Overlay Orchestrator for ANY of the 32 NFL franchises.
 */
export async function hydrateLiveStatsAndRankingsOverlay(
  appData,
  { force = false, workerBaseUrl = '', standingsByAbbr = null, prefs = null } = {}
) {
  if (!appData?.roster || !appData?.scheduleMatchup || !appData?.meta) {
    return { mutated: false, changed: false };
  }
  const activeTeam = resolveTeamConfig(appData.meta.teamAbbr || getActiveTeamConfig());
  const seasonYear = Number(appData.meta.seasonYear) || 2026;
  const cacheKey = getTeamStatsCacheKey(activeTeam.slug, seasonYear);

  if (inFlightStatsSyncByTeam.has(cacheKey)) {
    return inFlightStatsSyncByTeam.get(cacheKey);
  }

  const runner = (async () => {
    const nowMs = Date.now();
    const meta = lastSyncMetaByTeam.get(cacheKey) || {
      syncedAtMs: Date.parse(appData._liveStatsSyncedAt || appData.meta.updatedAt || '') || 0,
      syncedMaxWeek: Number(appData._liveStatsMaxWeek || getMaxLoggedWeekInRoster(appData.roster) || 0),
      fingerprint: ''
    };
    const schedule = appData.scheduleMatchup.schedule || [];
    const cadence = resolvePlayerStatsSyncCadence({
      schedule,
      lastSyncedAtMs: meta.syncedAtMs,
      syncedMaxWeek: meta.syncedMaxWeek,
      nowMs
    });

    let effectiveWorkerBase = String(workerBaseUrl || '').trim();
    if (!effectiveWorkerBase && typeof window !== 'undefined') {
      try {
        effectiveWorkerBase = resolveReadOnlyPlatformApiBase(prefs || {});
      } catch {}
    }
    if (activeTeam.abbr !== 'SF' && /49ers-api\.joshal\.com|49ers-faithful/i.test(effectiveWorkerBase)) {
      effectiveWorkerBase = '';
    }

    // Also update Draft Pick Slots immediately whenever live standings are passed in (pure local math, 0ms!)
    const teamRecordsMap = buildTeamRecordsMapFromAppData(appData, standingsByAbbr);
    let draftMutated = false;
    if (teamRecordsMap.size >= 24) {
      draftMutated = syncLiveDraftPickSlotsFromStandings(appData, teamRecordsMap);
    }

    if (!force && !cadence.isDue) {
      return { mutated: draftMutated, changed: draftMutated, skipped: true, reason: 'fresh' };
    }

    // In local dev / Playwright E2E (`effectiveWorkerBase === ''`), do NOT trigger external network requests
    // unless a completed game is genuinely missing from static roster logs.
    if (!effectiveWorkerBase && !cadence.missingCompletedWeek && !force) {
      return { mutated: draftMutated, changed: draftMutated, skipped: true, reason: 'local_static_fresh' };
    }

    const beforeFp = computeStatsCorrectionFingerprint(appData);
    let mutated = draftMutated;
    let nflverseMaxStatWeek = meta.syncedMaxWeek || 0;

    // Kick off Power Rankings refresh IN PARALLEL with nflverse CSVs + ESPN team stats
    // (100% independent — cuts Power Rankings refresh latency from 5-8s down to ~0.5-1s!)
    const prPromise = hydrateLivePowerRankingsIfDue(appData, {
      workerBase: effectiveWorkerBase,
      force: force || cadence.missingCompletedWeek
    }).catch(() => false);

    // 1. Fetch league-wide nflverse CSVs via zero-CPU 30m Edge-Cached `/api/nflverse-feed`
    const staticMaxWeek = getMaxLoggedWeekInRoster(appData.roster);
    let leagueSnap = null;
    if (effectiveWorkerBase) {
      leagueSnap = await loadOrGetLeagueNflverseSnapshot(effectiveWorkerBase, seasonYear, {
        force,
        includeOptionalAdv: cadence.missingCompletedWeek || nowMs - (leagueNflverseCacheBySeason.get(String(seasonYear))?.advFetchedAtMs || 0) >= OPTIONAL_ADV_REFRESH_TTL_MS
      }).catch(() => null);
    }

    // 2. Fetch live ESPN Team Statistics (active team + upcoming opponent, or all 32 when advancing a week)
    const espnTeamStatsByAbbr = new Map();
    if (leagueSnap || cadence.missingCompletedWeek) {
      const oppAbbr = normalizeAnyTeamAbbr(appData.scheduleMatchup.upcomingMatchup?.oppAbbr || '');
      const needAll32EspnStats = Boolean(leagueSnap && effectiveWorkerBase && cadence.missingCompletedWeek);
      const targetClubs = needAll32EspnStats
        ? ALL_NFL_TEAMS
        : [activeTeam, oppAbbr ? resolveTeamConfig(oppAbbr) : null].filter(Boolean);
      const uniqueClubs = [...new Map(targetClubs.map(c => [c.abbr, c])).values()];
      await mapWithLimit(uniqueClubs, 8, async club => {
        try {
          const r = await fetchWithTimeoutSafe(
            `https://site.api.espn.com/apis/site/v2/sports/football/nfl/teams/${encodeURIComponent(club.espnAbbr || club.abbr.toLowerCase())}/statistics`,
            { timeoutMs: 7500, cache: 'no-store' }
          );
          if (!r.ok) return;
          const j = await r.json();
          const parsed = extractEspnTeamStatsEntry(j);
          if (parsed) espnTeamStatsByAbbr.set(club.abbr, parsed);
        } catch {
          // non-fatal per-team timeout
        }
      });
    }

    // 3. Apply live nflverse Team Stats (all 4 units, all 32 teams) + Playoff `weeklyTeamStats`
    if (leagueSnap) {
      const teamStatsUpdated = applyLiveTeamStatsAndPlayoffMetrics({
        appData,
        statsTeamReg: leagueSnap.statsTeamReg,
        statsTeamWeek: leagueSnap.statsTeamWeek,
        gamesRows: leagueSnap.gamesRows || [],
        espnTeamStatsByAbbr,
        teamRecordsMap,
        seasonYear,
        teamAbbr: activeTeam.abbr
      });
      if (teamStatsUpdated) mutated = true;

      // 4. Apply live nflverse Player Weekly Game Logs, Snap Matrix, Season Stats, Career 2026 & Positional Leaderboards
      const rosterRes = applyNflverseLiveStatsToTeamRoster({
        roster: appData.roster,
        teamAbbr: activeTeam.abbr,
        seasonYear,
        schedule,
        gamesRows: leagueSnap.gamesRows,
        statsPlayerCurrent: leagueSnap.statsPlayerReg,
        statsPlayerWeek: leagueSnap.statsPlayerWeek,
        snapsCurrent: leagueSnap.snapsCurrent,
        teamStatsPayload: appData.scheduleMatchup.teamStats,
        ngsPassing: leagueSnap.ngsPassing || [],
        ngsReceiving: leagueSnap.ngsReceiving || [],
        ngsRushing: leagueSnap.ngsRushing || [],
        pfrPassWeek: leagueSnap.pfrPassWeek || [],
        pfrRushWeek: leagueSnap.pfrRushWeek || [],
        pfrRecWeek: leagueSnap.pfrRecWeek || [],
        pfrDefWeek: leagueSnap.pfrDefWeek || [],
        qbrWeek: leagueSnap.qbrWeek || []
      });
      if (rosterRes.mutated) mutated = true;
      nflverseMaxStatWeek = Math.max(nflverseMaxStatWeek, rosterRes.nflverseMaxStatWeek || 0);
    }

    // 5. Tier-B Immediate (<1h) Post-Game ESPN Boxscore Synthesis
    //    For any completed game whose week > nflverseMaxStatWeek (before nflverse publishes its next hourly CSV),
    //    fetch official ESPN summary boxscore & synthesize idempotent Game Log + 2026 Season Totals!
    const uncoveredCompletedGames = (cadence.recentCompletedGames || []).filter(g => {
      const wk = Number(g?.week || 0);
      const gid = String(g?.id || '').replace(/[^0-9]/g, '');
      return wk > nflverseMaxStatWeek && gid.length >= 6;
    });
    if (uncoveredCompletedGames.length > 0) {
      const espnBoxscoresByWeek = new Map();
      await mapWithLimit(uncoveredCompletedGames.slice(-3), 3, async g => {
        const gid = String(g.id || '').replace(/[^0-9]/g, '');
        if (!gid) return;
        try {
          const sumJson = await fetchCachedEspnEventSummary(gid, { timeoutMs: 8000 });
          if (!sumJson) return;
          const parsed = extractEspnBoxscoreWeeklyRows(sumJson, {
            teamAbbr: activeTeam.abbr,
            week: Number(g.week),
            gameMeta: g
          });
          if (parsed.rows.length > 0) {
            espnBoxscoresByWeek.set(Number(g.week), parsed);
          }
        } catch {
          // ignore transient boxscore fetch failure
        }
      });
      if (espnBoxscoresByWeek.size > 0) {
        const deltaRes = mergeEspnBoxscoreDeltasIntoRoster({
          roster: appData.roster,
          espnBoxscoresByWeek,
          teamAbbr: activeTeam.abbr,
          seasonYear,
          nflverseMaxStatWeek
        });
        if (deltaRes.mutated) mutated = true;
      }
    }

    // 6. Refresh featuredPlayers snap % after roster snaps updated
    if (mutated && Array.isArray(appData.scheduleMatchup.upcomingMatchup?.featuredPlayers)) {
      const byId = new Map((appData.roster?.players || []).map(p => [String(p.id), p]));
      for (const fp of appData.scheduleMatchup.upcomingMatchup.featuredPlayers) {
        const rp = byId.get(String(fp?.playerId || ''));
        if (rp && rp.primarySnapPct != null) fp.primarySnapPct = rp.primarySnapPct;
      }
    }

    // 7. Settle parallel 6-Source Power Rankings refresh
    const prMutated = await prPromise;
    if (prMutated) mutated = true;

    const afterFp = computeStatsCorrectionFingerprint(appData);
    const changed = mutated && afterFp !== beforeFp;
    const syncedMaxWeek = Math.max(
      staticMaxWeek,
      nflverseMaxStatWeek,
      getMaxLoggedWeekInRoster(appData.roster)
    );
    const syncedAtIso = new Date(nowMs).toISOString();
    appData._liveStatsSyncedAt = syncedAtIso;
    appData._liveStatsMaxWeek = syncedMaxWeek;
    lastSyncMetaByTeam.set(cacheKey, {
      syncedAtMs: nowMs,
      syncedMaxWeek,
      fingerprint: afterFp
    });

    if (changed || syncedMaxWeek > staticMaxWeek) {
      const compactSnap = buildCompactTeamStatsSnapshot(appData, {
        syncedAt: syncedAtIso,
        syncedMaxWeek,
        fingerprint: afterFp
      });
      writeLiveStatsSnapshotToIdb(cacheKey, compactSnap).catch(() => {});
    }

    return {
      mutated,
      changed,
      syncedMaxWeek,
      nflverseMaxStatWeek,
      fingerprint: afterFp
    };
  })().finally(() => {
    inFlightStatsSyncByTeam.delete(cacheKey);
  });

  inFlightStatsSyncByTeam.set(cacheKey, runner);
  return runner;
}

/**
 * Applies the already-cached league-wide nflverse snapshot (0 network calls!) to any remote
 * opponent team's `roster` loaded by `remoteTeamDossierService.js`.
 */
export function applyCachedLiveStatsToRemoteTeamRoster(
  remoteRoster,
  teamAbbr,
  { seasonYear = 2026, schedule = [] } = {}
) {
  if (!remoteRoster || !Array.isArray(remoteRoster.players) || !teamAbbr) return false;
  const leagueSnap = leagueNflverseCacheBySeason.get(String(Number(seasonYear) || 2026));
  if (!leagueSnap) return false;
  const res = applyNflverseLiveStatsToTeamRoster({
    roster: remoteRoster,
    teamAbbr,
    seasonYear,
    schedule,
    gamesRows: leagueSnap.gamesRows || [],
    statsPlayerCurrent: leagueSnap.statsPlayerReg || [],
    statsPlayerWeek: leagueSnap.statsPlayerWeek || [],
    snapsCurrent: leagueSnap.snapsCurrent || [],
    ngsPassing: leagueSnap.ngsPassing || [],
    ngsReceiving: leagueSnap.ngsReceiving || [],
    ngsRushing: leagueSnap.ngsRushing || [],
    pfrPassWeek: leagueSnap.pfrPassWeek || [],
    pfrRushWeek: leagueSnap.pfrRushWeek || [],
    pfrRecWeek: leagueSnap.pfrRecWeek || [],
    pfrDefWeek: leagueSnap.pfrDefWeek || [],
    qbrWeek: leagueSnap.qbrWeek || []
  });
  return Boolean(res?.mutated);
}
