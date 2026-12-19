/**
 * Live NFL Stats, Snap Counts, Team Rankings & Stat-Correction Sync Engine
 * (Deterministic, Pure Web-Standard ES Module — Shared Across All 32 NFL Teams)
 *
 * Guarantees two strict freshness invariants across every franchise (`49ers.joshal.com` .. `vikings.joshal.com`):
 *  1. Within ~1 hour of any game finishing:
 *     - Immediately synthesizes interim player game logs & season totals from official ESPN boxscores
 *       (`summary?event=<id>`) whenever a completed game is newer than the latest published nflverse week,
 *       with strict idempotent base snapshots so repeated checks NEVER double-count.
 *     - Upgrades seamlessly to full nflverse EPA/CPOE/Air-Yards/Snap-Counts/32-Team Leaderboards the moment
 *       nflverse publishes (typically within hours / next morning).
 *  2. Continuous post-game stat-correction rechecks:
 *     - Re-checks every 15m during the 24h post-game window and every 45m for 6 days after each game
 *       (catching Tuesday–Thursday official NFL Elias Sports Bureau stat corrections & snap adjustments),
 *       using a deterministic stat fingerprint to update the UI only when numbers actually change.
 */

import { getActiveTeamConfig, normalizeAnyTeamAbbr, resolveTeamConfig } from '../config/teamRegistry.js';
import {
  aggregateEspnQbr2026,
  aggregateWeeklyNgsStats2026,
  aggregateWeeklyPfrAdvStats2026,
  computeLeaguePositionalLeaderboards,
  computeLeagueTeamStatsPayload,
  computeNflPasserRating
} from './statsLeaderboardEngine.js';

export const LIVE_STATS_POSTGAME_TTL_MS = 15 * 60_000; // 15 min within 24h of a completed game
export const LIVE_STATS_ACTIVE_TTL_MS = 45 * 60_000; // 45 min within 6 days of a completed game (stat-correction window)
export const LIVE_STATS_STEADY_TTL_MS = 4 * 3_600_000; // 4 hours during bye/offseason steady state

function safeNum(v, decimals = null) {
  if (v === null || v === undefined || v === '' || v === 'NA' || v === 'NaN') return 0;
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return decimals !== null ? Number(n.toFixed(decimals)) : n;
}

export function normLiveStatPlayerName(name = '') {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

/**
 * Fast RFC-4180 CSV parser (browser & Node safe, handles quoted commas & CRLF).
 */
export function parseCsvRows(text = '') {
  if (!text || typeof text !== 'string') return [];
  const rows = [];
  let headers = null;
  let field = '';
  let row = [];
  let inQuotes = false;

  const commitRow = () => {
    if (row.length === 1 && row[0] === '') {
      row = [];
      return;
    }
    if (!headers) {
      headers = row.map(h => h.replace(/^\uFEFF/, '').trim());
    } else {
      const obj = {};
      for (let i = 0; i < headers.length; i += 1) {
        obj[headers[i]] = row[i] !== undefined ? row[i] : '';
      }
      rows.push(obj);
    }
    row = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      commitRow();
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    commitRow();
  }
  return rows;
}

/**
 * Decodes either raw gzipped bytes (`0x1f 0x8b`) or plain UTF-8 text from an ArrayBuffer/Uint8Array.
 * Works seamlessly across Chrome, Safari iOS 16.4+, Firefox, Cloudflare Workers, and Node 22+.
 */
export async function decodeCsvResponseBytes(bufInput) {
  const bytes = bufInput instanceof Uint8Array ? bufInput : new Uint8Array(bufInput || 0);
  if (bytes.length === 0) return '';
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (!isGzip) {
    return new TextDecoder('utf-8').decode(bytes);
  }
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('gzip');
    const stream = new Blob([bytes]).stream().pipeThrough(ds);
    return await new Response(stream).text();
  }
  throw new Error('DecompressionStream unavailable for gzip CSV payload');
}

/**
 * Inspects a team's schedule and roster to determine the highest week present in existing logs
 * and whether a live stats sync / stat-correction recheck is currently due.
 */
export function getMaxLoggedWeekInRoster(roster = null) {
  let maxWk = 0;
  for (const p of roster?.players || []) {
    for (const w of p?.weeklyLog2026 || []) {
      const wk = Number(w?.wk || 0);
      if (wk > maxWk) maxWk = wk;
    }
  }
  return maxWk;
}

export function resolvePlayerStatsSyncCadence({
  schedule = [],
  lastSyncedAtMs = 0,
  syncedMaxWeek = 0,
  nowMs = Date.now()
} = {}) {
  const completedRegPost = (schedule || [])
    .filter(g => {
      if (!g || !g.completed || g.isByeWeek) return false;
      const st = String(g.seasonType || 'REG').toUpperCase();
      return st === 'REG' || st === 'POST';
    })
    .sort((a, b) => Number(a.week || 0) - Number(b.week || 0));

  const latestCompleted = completedRegPost.length > 0 ? completedRegPost[completedRegPost.length - 1] : null;
  const latestCompletedWeek = Number(latestCompleted?.week || 0);
  const latestEndMs = latestCompleted
    ? Date.parse(latestCompleted.completedAtIso || latestCompleted.completedAt || '') ||
      ((Date.parse(latestCompleted.kickoffIso || latestCompleted.dateIso || '') || 0) + 3.5 * 3_600_000)
    : 0;
  const ageSinceLatestGameMs = latestEndMs > 0 ? Math.max(0, nowMs - latestEndMs) : Infinity;

  let ttlMs = LIVE_STATS_STEADY_TTL_MS;
  if (ageSinceLatestGameMs <= 24 * 3_600_000) {
    ttlMs = LIVE_STATS_POSTGAME_TTL_MS;
  } else if (ageSinceLatestGameMs <= 6 * 24 * 3_600_000) {
    ttlMs = LIVE_STATS_ACTIVE_TTL_MS;
  }

  const missingCompletedWeek = latestCompletedWeek > 0 && latestCompletedWeek > Number(syncedMaxWeek || 0);
  const elapsedSinceSyncMs = lastSyncedAtMs > 0 ? Math.max(0, nowMs - lastSyncedAtMs) : Infinity;
  const isDue = missingCompletedWeek || elapsedSinceSyncMs >= ttlMs;

  // Games completed in the last 7 days (or any game newer than syncedMaxWeek) are candidates for
  // immediate ESPN boxscore synthesis / stat-correction verification.
  const sevenDaysMs = 7 * 24 * 3_600_000;
  const recentCompletedGames = completedRegPost.filter(g => {
    const wk = Number(g.week || 0);
    if (wk > Number(syncedMaxWeek || 0)) return true;
    const endMs =
      Date.parse(g.completedAtIso || g.completedAt || '') ||
      ((Date.parse(g.kickoffIso || g.dateIso || '') || 0) + 3.5 * 3_600_000);
    return endMs > 0 && nowMs - endMs <= sevenDaysMs;
  });

  return {
    isDue,
    missingCompletedWeek,
    latestCompletedWeek,
    ttlMs,
    elapsedSinceSyncMs,
    ageSinceLatestGameMs,
    recentCompletedGames
  };
}

/**
 * Parses ESPN `/apis/site/v2/sports/football/nfl/teams/{abbr}/statistics` payload into the
 * exact `espnTeamStatsByAbbr` record consumed by `computeLeagueTeamStatsPayload`.
 */
export function extractEspnTeamStatsEntry(espnStatsJson = null) {
  if (!espnStatsJson || typeof espnStatsJson !== 'object') return null;
  const ownCats = espnStatsJson?.results?.stats?.categories || [];
  const oppRaw = espnStatsJson?.results?.opponent;
  const oppCats = Array.isArray(oppRaw) ? oppRaw : oppRaw?.categories || [];
  if (!ownCats.length && !oppCats.length) return null;

  const findVal = (cats, catName, statName) => {
    const c = (cats || []).find(x => x.name === catName);
    const s = c?.stats?.find(x => x.name === statName);
    return s?.value != null && Number.isFinite(Number(s.value)) ? Number(s.value) : null;
  };

  return {
    gamesPlayed: findVal(ownCats, 'general', 'gamesPlayed') ?? findVal(ownCats, 'passing', 'teamGamesPlayed'),
    offPointsTotal: findVal(ownCats, 'scoring', 'totalPoints'),
    defPointsTotal: findVal(oppCats, 'scoring', 'totalPoints'),
    offThirdDownPct: findVal(ownCats, 'miscellaneous', 'thirdDownConvPct'),
    defThirdDownPctAllowed: findVal(oppCats, 'miscellaneous', 'thirdDownConvPct'),
    offRedZoneTdPct: findVal(ownCats, 'miscellaneous', 'redzoneTouchdownPct'),
    defRedZoneTdPctAllowed: findVal(oppCats, 'miscellaneous', 'redzoneTouchdownPct'),
    takeaways: findVal(ownCats, 'miscellaneous', 'totalTakeaways'),
    giveaways: findVal(ownCats, 'miscellaneous', 'totalGiveaways'),
    turnoverDiff: findVal(ownCats, 'miscellaneous', 'turnOverDifferential'),
    netPassingYards: findVal(ownCats, 'passing', 'netPassingYards'),
    oppNetPassingYards: findVal(oppCats, 'passing', 'netPassingYards'),
    oppRushingYards: findVal(oppCats, 'rushing', 'rushingYards'),
    puntNetAvg: findVal(ownCats, 'punting', 'netAvgPuntYards'),
    krAvg: findVal(ownCats, 'returning', 'yardsPerKickReturn'),
    prAvg: findVal(ownCats, 'returning', 'yardsPerPuntReturn'),
    oppKrAvg: findVal(oppCats, 'returning', 'yardsPerKickReturn'),
    oppPrAvg: findVal(oppCats, 'returning', 'yardsPerPuntReturn')
  };
}

/**
 * Seeds `espnTeamStatsByAbbr` from an existing `teamStats` bundle for any clubs whose live ESPN
 * `/statistics` endpoint wasn't fetched, so situational metrics never drop to rough proxies.
 */
export function seedEspnTeamStatsMapFromExistingTeamStats(existingTeamStats = null) {
  const out = new Map();
  const flat = existingTeamStats?.flatByKey || {};
  const setField = (metricKey, prop) => {
    const lb = flat?.[metricKey]?.leaderboard || [];
    for (const row of lb) {
      const abbr = normalizeAnyTeamAbbr(row?.team || row?.abbr || '');
      const rawVal = row?.val ?? row?.value;
      const val = Number(rawVal);
      if (!abbr || rawVal == null || !Number.isFinite(val)) continue;
      if (!out.has(abbr)) out.set(abbr, {});
      out.get(abbr)[prop] = val;
    }
  };
  setField('off_third_down_pct', 'offThirdDownPct');
  setField('def_third_down_pct_allowed', 'defThirdDownPctAllowed');
  setField('off_red_zone_td_pct', 'offRedZoneTdPct');
  setField('def_red_zone_td_pct_allowed', 'defRedZoneTdPctAllowed');
  setField('st_punt_net_avg', 'puntNetAvg');
  setField('st_kr_avg', 'krAvg');
  setField('st_pr_avg', 'prAvg');
  setField('st_opp_kr_avg', 'oppKrAvg');
  setField('st_opp_pr_avg', 'oppPrAvg');
  return out;
}

/**
 * Validates that a `teamStats` payload has real, non-degenerate scoring leaderboards
 * (`off_pts_game` & `def_pts_allowed_game`) whenever regular-season games have been played.
 * Prevents an empty standings overlay or corrupt IndexedDB snapshot from zeroing all 32 teams
 * to 0.0 PPG / 0.0 PAPG.
 */
export function isTeamStatsScoringValid(teamStats = null, { referenceTeamStats = null } = {}) {
  const flat = teamStats?.flatByKey;
  if (!flat || typeof flat !== 'object') return false;
  const offLb = Array.isArray(flat.off_pts_game?.leaderboard) ? flat.off_pts_game.leaderboard : [];
  const defLb = Array.isArray(flat.def_pts_allowed_game?.leaderboard) ? flat.def_pts_allowed_game.leaderboard : [];
  if (offLb.length < 16 || defLb.length < 16) return false;

  const maxOf = lb => lb.reduce((m, r) => Math.max(m, Number.isFinite(Number(r?.val)) ? Number(r.val) : 0), 0);
  const maxOff = maxOf(offLb);
  const maxDef = maxOf(defLb);
  if (maxOff > 0.5 && maxDef > 0.5) return true;

  // All-zero PPG/PAPG is invalid if reference static data or non-scoring metrics prove games were played
  const refOffMax = maxOf(referenceTeamStats?.flatByKey?.off_pts_game?.leaderboard || []);
  const refDefMax = maxOf(referenceTeamStats?.flatByKey?.def_pts_allowed_game?.leaderboard || []);
  if (refOffMax > 1 || refDefMax > 1) return false;

  const ydsMax = maxOf(flat.off_total_yds_game?.leaderboard || []);
  if (ydsMax > 10) return false;

  const epaVals = (flat.total_off_epa_game?.leaderboard || [])
    .map(r => Number(r?.val))
    .filter(Number.isFinite);
  if (epaVals.length >= 16 && Math.max(...epaVals) - Math.min(...epaVals) > 0.05) return false;

  return true;
}

/**
 * Aggregates regular-season W-L-T and PF/PA directly from `nflverse` `games.csv` rows as a
 * deterministic fallback whenever live ESPN standings or `simulatorInputs` omit a club's scoring.
 */
export function buildTeamRecordsFallbackFromGamesRows(gamesRows = [], seasonYear = 2026) {
  const out = new Map();
  const yr = Number(seasonYear) || 2026;
  const ensure = abbr => {
    if (!out.has(abbr)) {
      out.set(abbr, { wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0, pointDiff: 0, record: '0-0' });
    }
    return out.get(abbr);
  };
  for (const g of gamesRows || []) {
    if (!g || Number(g.season) !== yr) continue;
    const gType = String(g.game_type || 'REG').toUpperCase();
    if (gType !== 'REG') continue;
    if (g.home_score === '' || g.home_score === 'NA' || g.home_score == null) continue;
    if (g.away_score === '' || g.away_score === 'NA' || g.away_score == null) continue;
    const hScore = Number(g.home_score);
    const aScore = Number(g.away_score);
    if (!Number.isFinite(hScore) || !Number.isFinite(aScore)) continue;
    const home = normalizeAnyTeamAbbr(g.home_team || '');
    const away = normalizeAnyTeamAbbr(g.away_team || '');
    if (!home || !away || home === away) continue;
    const h = ensure(home);
    const a = ensure(away);
    h.pointsFor += hScore;
    h.pointsAgainst += aScore;
    a.pointsFor += aScore;
    a.pointsAgainst += hScore;
    if (hScore > aScore) {
      h.wins += 1;
      a.losses += 1;
    } else if (aScore > hScore) {
      a.wins += 1;
      h.losses += 1;
    } else {
      h.ties += 1;
      a.ties += 1;
    }
  }
  for (const st of out.values()) {
    st.pointDiff = st.pointsFor - st.pointsAgainst;
    st.record = `${st.wins}-${st.losses}${st.ties ? `-${st.ties}` : ''}`;
  }
  return out;
}

function buildTeamRecordsFallbackFromExistingTeamStats(existingTeamStats = null, regTeams = []) {
  const out = new Map();
  const flat = existingTeamStats?.flatByKey || {};
  const teamsMeta = existingTeamStats?.teams || {};
  const offByTeam = new Map(
    (flat.off_pts_game?.leaderboard || []).map(r => [normalizeAnyTeamAbbr(r?.team || r?.abbr || ''), Number(r?.val)])
  );
  const defByTeam = new Map(
    (flat.def_pts_allowed_game?.leaderboard || []).map(r => [normalizeAnyTeamAbbr(r?.team || r?.abbr || ''), Number(r?.val)])
  );
  const regGpByTeam = new Map();
  for (const r of regTeams || []) {
    if (r?.season_type && r.season_type !== 'REG') continue;
    const ab = normalizeAnyTeamAbbr(r?.team || '');
    const gp = Number(r?.games || 0);
    if (ab && gp > 0) regGpByTeam.set(ab, gp);
  }
  const allAbbrs = new Set([...offByTeam.keys(), ...defByTeam.keys(), ...Object.keys(teamsMeta).map(normalizeAnyTeamAbbr)]);
  for (const abbr of allAbbrs) {
    if (!abbr) continue;
    const recStr = String(teamsMeta[abbr]?.record || '');
    const m = recStr.match(/^(\d+)-(\d+)(?:-(\d+))?$/);
    const wins = m ? Number(m[1]) : 0;
    const losses = m ? Number(m[2]) : 0;
    const ties = m && m[3] ? Number(m[3]) : 0;
    const recGp = wins + losses + ties;
    const gp = recGp || regGpByTeam.get(abbr) || 0;
    const offPpg = offByTeam.get(abbr);
    const defPapg = defByTeam.get(abbr);
    if (gp <= 0 || !Number.isFinite(offPpg) || !Number.isFinite(defPapg) || (offPpg <= 0 && defPapg <= 0)) continue;
    const pf = Math.round(offPpg * gp);
    const pa = Math.round(defPapg * gp);
    out.set(abbr, {
      wins,
      losses,
      ties,
      pointsFor: pf,
      pointsAgainst: pa,
      pointDiff: pf - pa,
      record: recGp > 0 ? recStr : '0-0'
    });
  }
  return out;
}

function parseSlashPair(raw = '') {
  const m = String(raw || '').trim().match(/^(\d+)\s*[/\-]\s*(\d+)$/);
  if (!m) return [0, 0];
  return [Number(m[1]) || 0, Number(m[2]) || 0];
}

/**
 * Extracts per-player weekly boxscore rows from an official ESPN `summary?event=<id>` JSON payload.
 * Used for <1 hour post-game freshness before nflverse publishes its next hourly CSV, AND for
 * official post-game stat-correction verification.
 */
export function extractEspnBoxscoreWeeklyRows(summaryJson, { teamAbbr = 'SF', week = 0, gameMeta = null } = {}) {
  const normTeam = normalizeAnyTeamAbbr(teamAbbr) || String(teamAbbr || '').toUpperCase();
  const wk = Number(week || gameMeta?.week || summaryJson?.header?.week || 0);
  if (!summaryJson?.boxscore?.players || !normTeam || wk <= 0) {
    return { week: wk, byEspnId: new Map(), byNormName: new Map(), rows: [] };
  }

  const comp = summaryJson?.header?.competitions?.[0] || null;
  const competitors = Array.isArray(comp?.competitors) ? comp.competitors : [];
  const teamComp = competitors.find(c => normalizeAnyTeamAbbr(c?.team?.abbreviation || '') === normTeam) || null;
  const oppComp = competitors.find(c => normalizeAnyTeamAbbr(c?.team?.abbreviation || '') !== normTeam) || null;

  const oppAbbr =
    normalizeAnyTeamAbbr(oppComp?.team?.abbreviation || gameMeta?.opponent?.abbr || '') ||
    String(oppComp?.team?.abbreviation || gameMeta?.opponent?.abbr || '').toUpperCase();
  const pf = teamComp?.score != null ? Number(teamComp.score) : gameMeta?.sfScore != null ? Number(gameMeta.sfScore) : null;
  const pa = oppComp?.score != null ? Number(oppComp.score) : gameMeta?.oppScore != null ? Number(gameMeta.oppScore) : null;
  const res =
    Number.isFinite(pf) && Number.isFinite(pa)
      ? pf > pa
        ? 'W'
        : pf < pa
          ? 'L'
          : 'T'
      : String(gameMeta?.result || '');
  const isNeutral = Boolean(comp?.neutralSite || gameMeta?.neutralSite);
  const ha = isNeutral
    ? 'neutral'
    : teamComp?.homeAway === 'home' || gameMeta?.homeAway === 'home'
      ? 'home'
      : 'away';
  const gid = String(summaryJson?.header?.id || gameMeta?.id || '').replace(/[^0-9]/g, '');
  const activeCfg = resolveTeamConfig(normTeam);
  const oppCfg = oppAbbr ? resolveTeamConfig(oppAbbr) : null;
  const isDiv = Boolean(oppCfg && activeCfg.division && oppCfg.division === activeCfg.division);

  const teamBox = (summaryJson.boxscore.players || []).find(
    t => normalizeAnyTeamAbbr(t?.team?.abbreviation || '') === normTeam
  );
  if (!teamBox?.statistics) {
    return { week: wk, byEspnId: new Map(), byNormName: new Map(), rows: [] };
  }

  const byKey = new Map();
  const getOrCreate = athlete => {
    const id = String(athlete?.id || '').trim();
    const displayName = String(athlete?.displayName || athlete?.shortName || '').trim();
    const nk = normLiveStatPlayerName(displayName);
    const key = id || nk;
    if (!key) return null;
    if (!byKey.has(key)) {
      byKey.set(key, {
        espnId: id,
        name: displayName,
        normName: nk,
        wk,
        tm: normTeam,
        opp: oppAbbr,
        ha,
        ...(res ? { res } : {}),
        ...(Number.isFinite(pf) ? { pf } : {}),
        ...(Number.isFinite(pa) ? { pa } : {}),
        ...(isDiv ? { div: 1 } : {}),
        ...(gid ? { gid } : {}),
        _source: 'espn_boxscore'
      });
    }
    return byKey.get(key);
  };

  for (const cat of teamBox.statistics || []) {
    const catName = String(cat?.name || '').toLowerCase();
    const keys = Array.isArray(cat?.keys) ? cat.keys : [];
    const idxOf = k => keys.indexOf(k);

    for (const row of cat?.athletes || []) {
      const entry = getOrCreate(row?.athlete);
      if (!entry) continue;
      const stats = Array.isArray(row?.stats) ? row.stats : [];
      const valAt = k => {
        const i = idxOf(k);
        return i >= 0 ? stats[i] : undefined;
      };

      if (catName === 'passing') {
        const [cmp, att] = parseSlashPair(valAt('completions/passingAttempts'));
        const [sck] = parseSlashPair(valAt('sacks-sackYardsLost'));
        const yds = safeNum(valAt('passingYards'));
        const td = safeNum(valAt('passingTouchdowns'));
        const ints = safeNum(valAt('interceptions'));
        if (cmp) entry.pCmp = cmp;
        if (att) entry.pAtt = att;
        if (yds) entry.pYds = yds;
        if (td) entry.pTd = td;
        if (ints) entry.pInt = ints;
        if (sck) entry.pSck = sck;
      } else if (catName === 'rushing') {
        const car = safeNum(valAt('rushingAttempts'));
        const yds = safeNum(valAt('rushingYards'));
        const td = safeNum(valAt('rushingTouchdowns'));
        if (car) entry.rAtt = car;
        if (yds) entry.rYds = yds;
        if (td) entry.rTd = td;
      } else if (catName === 'receiving') {
        const rec = safeNum(valAt('receptions'));
        const tgt = safeNum(valAt('receivingTargets'));
        const yds = safeNum(valAt('receivingYards'));
        const td = safeNum(valAt('receivingTouchdowns'));
        if (rec) entry.rec = rec;
        if (tgt) entry.tgt = tgt;
        if (yds) entry.recYds = yds;
        if (td) entry.recTd = td;
      } else if (catName === 'fumbles') {
        const lost = safeNum(valAt('fumblesLost'));
        if (lost) entry._fumblesLost = lost;
      } else if (catName === 'defensive') {
        const tot = safeNum(valAt('totalTackles'));
        const solo = safeNum(valAt('soloTackles'));
        const sck = safeNum(valAt('sacks'), 1);
        const tfl = safeNum(valAt('tacklesForLoss'));
        const pd = safeNum(valAt('passesDefended'));
        const qbh = safeNum(valAt('QBHits'));
        if (tot) entry.tkl = tot;
        if (solo) entry._soloTkl = solo;
        if (sck) entry.sck = sck;
        if (tfl) entry.tfl = tfl;
        if (pd) entry.pd = pd;
        if (qbh) entry.qbh = qbh;
      } else if (catName === 'interceptions') {
        const ints = safeNum(valAt('interceptions'));
        if (ints) entry.dInt = ints;
      } else if (catName === 'kicking') {
        const [fgM, fgA] = parseSlashPair(valAt('fieldGoalsMade/fieldGoalAttempts'));
        const fgL = safeNum(valAt('longFieldGoalMade'));
        const [patM, patA] = parseSlashPair(valAt('extraPointsMade/extraPointAttempts'));
        if (fgM) entry.fgM = fgM;
        if (fgA) entry.fgA = fgA;
        if (fgL) entry.fgL = fgL;
        if (patM) entry.patM = patM;
        if (patA) entry.patA = patA;
      } else if (catName === 'punting') {
        const ptA = safeNum(valAt('punts'));
        const ptY = safeNum(valAt('puntYards'));
        const pt20 = safeNum(valAt('puntsInside20'));
        if (ptA) entry.ptA = ptA;
        if (ptY) entry.ptY = ptY;
        if (pt20) entry.pt20 = pt20;
      }
    }
  }

  const byEspnId = new Map();
  const byNormName = new Map();
  const rows = [];
  for (const e of byKey.values()) {
    rows.push(e);
    if (e.espnId) byEspnId.set(e.espnId, e);
    if (e.normName) byNormName.set(e.normName, e);
  }
  return { week: wk, byEspnId, byNormName, rows };
}

function emptyStats2026(seasonYear = 2026, teamAbbr = '') {
  return {
    season: Number(seasonYear) || 2026,
    team: teamAbbr || '',
    games: 0,
    passing: {
      completions: 0,
      attempts: 0,
      yards: 0,
      tds: 0,
      ints: 0,
      sacks: 0,
      epa: 0,
      cpoe: 0,
      airYards: 0,
      yac: 0,
      firstDowns: 0
    },
    rushing: {
      carries: 0,
      yards: 0,
      tds: 0,
      epa: 0,
      firstDowns: 0,
      explosive10Plus: 0,
      fumblesLost: 0
    },
    receiving: {
      receptions: 0,
      targets: 0,
      yards: 0,
      tds: 0,
      epa: 0,
      yac: 0,
      airYards: 0,
      targetSharePct: 0,
      airYardsSharePct: 0,
      wopr: 0,
      racr: 0,
      firstDowns: 0
    },
    defense: {
      soloTackles: 0,
      assistTackles: 0,
      totalTackles: 0,
      tfl: 0,
      sacks: 0,
      qbHits: 0,
      ints: 0,
      passDefended: 0,
      forcedFumbles: 0
    },
    kicking: {
      fgMade: 0,
      fgAtt: 0,
      fgPct: 0,
      fgLong: 0,
      patMade: 0,
      patAtt: 0,
      punts: 0,
      puntYards: 0,
      puntInside20: 0
    }
  };
}

function cloneStats2026(src, seasonYear = 2026, teamAbbr = '') {
  const base = emptyStats2026(seasonYear, teamAbbr);
  if (!src || typeof src !== 'object') return base;
  return {
    season: Number(src.season || seasonYear),
    team: src.team || teamAbbr,
    games: safeNum(src.games),
    passing: { ...base.passing, ...(src.passing || {}) },
    rushing: { ...base.rushing, ...(src.rushing || {}) },
    receiving: { ...base.receiving, ...(src.receiving || {}) },
    defense: { ...base.defense, ...(src.defense || {}) },
    kicking: { ...base.kicking, ...(src.kicking || {}) }
  };
}

function buildSeasonEntryFromNflverseRow(row, seasonYear = 2026) {
  return {
    season: Number(seasonYear) || 2026,
    team: normalizeAnyTeamAbbr(row.recent_team || row.team || '') || row.recent_team || row.team || '',
    games: safeNum(row.games),
    passing: {
      completions: safeNum(row.completions),
      attempts: safeNum(row.attempts),
      yards: safeNum(row.passing_yards),
      tds: safeNum(row.passing_tds),
      ints: safeNum(row.passing_interceptions),
      sacks: safeNum(row.sacks_suffered),
      epa: safeNum(row.passing_epa, 2),
      cpoe: safeNum(row.passing_cpoe, 2),
      airYards: safeNum(row.passing_air_yards),
      yac: safeNum(row.passing_yards_after_catch),
      firstDowns: safeNum(row.passing_first_downs)
    },
    rushing: {
      carries: safeNum(row.carries),
      yards: safeNum(row.rushing_yards),
      tds: safeNum(row.rushing_tds),
      epa: safeNum(row.rushing_epa, 2),
      firstDowns: safeNum(row.rushing_first_downs),
      explosive10Plus: safeNum(row.rushing_10),
      fumblesLost: safeNum(row.rushing_fumbles_lost)
    },
    receiving: {
      receptions: safeNum(row.receptions),
      targets: safeNum(row.targets),
      yards: safeNum(row.receiving_yards),
      tds: safeNum(row.receiving_tds),
      epa: safeNum(row.receiving_epa, 2),
      yac: safeNum(row.receiving_yards_after_catch),
      airYards: safeNum(row.receiving_air_yards),
      targetSharePct: safeNum(Number(row.target_share || 0) * 100, 1),
      airYardsSharePct: safeNum(Number(row.air_yards_share || 0) * 100, 1),
      wopr: safeNum(row.wopr, 2),
      racr: safeNum(row.racr, 2),
      firstDowns: safeNum(row.receiving_first_downs)
    },
    defense: {
      soloTackles: safeNum(row.def_tackles_solo),
      assistTackles: safeNum(row.def_tackle_assists) + safeNum(row.def_tackles_with_assist),
      totalTackles:
        safeNum(row.def_tackles_solo) +
        safeNum(row.def_tackle_assists) +
        safeNum(row.def_tackles_with_assist),
      tfl: safeNum(row.def_tackles_for_loss),
      sacks: safeNum(row.def_sacks, 1),
      qbHits: safeNum(row.def_qb_hits),
      ints: safeNum(row.def_interceptions),
      passDefended: safeNum(row.def_pass_defended),
      forcedFumbles: safeNum(row.def_fumbles_forced)
    },
    kicking: {
      fgMade: safeNum(row.fg_made),
      fgAtt: safeNum(row.fg_att),
      fgPct: safeNum(Number(row.fg_pct || 0) * 100, 1),
      fgLong: safeNum(row.fg_long),
      patMade: safeNum(row.pat_made),
      patAtt: safeNum(row.pat_att),
      punts: safeNum(row.pt_att),
      puntYards: safeNum(row.pt_yards),
      puntInside20: safeNum(row.pt_inside_20)
    }
  };
}

function addWeeklyDeltaToStats2026(baseStats, deltaRow, seasonYear = 2026, teamAbbr = '') {
  const out = cloneStats2026(baseStats, seasonYear, teamAbbr);
  out.games += 1;
  if (deltaRow.pCmp) out.passing.completions += safeNum(deltaRow.pCmp);
  if (deltaRow.pAtt) out.passing.attempts += safeNum(deltaRow.pAtt);
  if (deltaRow.pYds) out.passing.yards += safeNum(deltaRow.pYds);
  if (deltaRow.pTd) out.passing.tds += safeNum(deltaRow.pTd);
  if (deltaRow.pInt) out.passing.ints += safeNum(deltaRow.pInt);
  if (deltaRow.pSck) out.passing.sacks += safeNum(deltaRow.pSck);
  if (deltaRow.pEpa) out.passing.epa = safeNum(out.passing.epa + safeNum(deltaRow.pEpa), 2);

  if (deltaRow.rAtt) out.rushing.carries += safeNum(deltaRow.rAtt);
  if (deltaRow.rYds) out.rushing.yards += safeNum(deltaRow.rYds);
  if (deltaRow.rTd) out.rushing.tds += safeNum(deltaRow.rTd);
  if (deltaRow.rEpa) out.rushing.epa = safeNum(out.rushing.epa + safeNum(deltaRow.rEpa), 2);
  if (deltaRow._fumblesLost) out.rushing.fumblesLost += safeNum(deltaRow._fumblesLost);

  if (deltaRow.rec) out.receiving.receptions += safeNum(deltaRow.rec);
  if (deltaRow.tgt) out.receiving.targets += safeNum(deltaRow.tgt);
  if (deltaRow.recYds) out.receiving.yards += safeNum(deltaRow.recYds);
  if (deltaRow.recTd) out.receiving.tds += safeNum(deltaRow.recTd);
  if (deltaRow.recEpa) out.receiving.epa = safeNum(out.receiving.epa + safeNum(deltaRow.recEpa), 2);

  const dTkl = safeNum(deltaRow.tkl);
  const dSolo = safeNum(deltaRow._soloTkl);
  if (dTkl) {
    out.defense.totalTackles += dTkl;
    out.defense.soloTackles += dSolo || dTkl;
    out.defense.assistTackles += dSolo ? Math.max(0, dTkl - dSolo) : 0;
  }
  if (deltaRow.tfl) out.defense.tfl += safeNum(deltaRow.tfl);
  if (deltaRow.sck) out.defense.sacks = safeNum(out.defense.sacks + safeNum(deltaRow.sck), 1);
  if (deltaRow.qbh) out.defense.qbHits += safeNum(deltaRow.qbh);
  if (deltaRow.dInt) out.defense.ints += safeNum(deltaRow.dInt);
  if (deltaRow.pd) out.defense.passDefended += safeNum(deltaRow.pd);

  if (deltaRow.fgM) out.kicking.fgMade += safeNum(deltaRow.fgM);
  if (deltaRow.fgA) out.kicking.fgAtt += safeNum(deltaRow.fgA);
  if (out.kicking.fgAtt > 0) {
    out.kicking.fgPct = safeNum((out.kicking.fgMade / out.kicking.fgAtt) * 100, 1);
  }
  if (deltaRow.fgL && safeNum(deltaRow.fgL) > out.kicking.fgLong) {
    out.kicking.fgLong = safeNum(deltaRow.fgL);
  }
  if (deltaRow.patM) out.kicking.patMade += safeNum(deltaRow.patM);
  if (deltaRow.patA) out.kicking.patAtt += safeNum(deltaRow.patA);
  if (deltaRow.ptA) out.kicking.punts += safeNum(deltaRow.ptA);
  if (deltaRow.ptY) out.kicking.puntYards += safeNum(deltaRow.ptY);
  if (deltaRow.pt20) out.kicking.puntInside20 += safeNum(deltaRow.pt20);

  return out;
}

function syncCurrentSeasonInCareerSeasons(player, nextStats2026, seasonYear = 2026) {
  if (!player || !nextStats2026) return;
  const yr = Number(seasonYear) || 2026;
  const existing = Array.isArray(player.careerSeasons) ? [...player.careerSeasons] : [];
  const idx = existing.findIndex(s => Number(s?.season) === yr);
  const copy = cloneStats2026(nextStats2026, yr, nextStats2026.team || '');
  if (nextStats2026.passing?.qbr != null) {
    copy.passing.qbr = nextStats2026.passing.qbr;
  }
  if (idx >= 0) {
    existing[idx] = copy;
  } else if (copy.games > 0) {
    existing.unshift(copy);
  }
  existing.sort((a, b) => Number(b?.season || 0) - Number(a?.season || 0));
  player.careerSeasons = existing;
}

function resolvePrimarySnapPctForPlayer(player, snapSummary) {
  if (!snapSummary) return player?.primarySnapPct ?? 0;
  const unit = String(player?.unit || '').toLowerCase();
  const pos = String(player?.position || '').toUpperCase();
  if (unit === 'defense' || ['DE', 'DT', 'NT', 'DL', 'EDGE', 'LB', 'ILB', 'OLB', 'MLB', 'CB', 'S', 'SS', 'FS', 'DB', 'SAF'].includes(pos)) {
    return snapSummary.defenseSnapPct || snapSummary.stSnapPct || snapSummary.offenseSnapPct || 0;
  }
  if (unit === 'special teams' || ['K', 'PK', 'P', 'LS'].includes(pos)) {
    return snapSummary.stSnapPct || snapSummary.offenseSnapPct || snapSummary.defenseSnapPct || 0;
  }
  return snapSummary.offenseSnapPct || snapSummary.stSnapPct || snapSummary.defenseSnapPct || 0;
}

/**
 * Builds `weeklyTeamStats` map (`{ "week:TEAM": { passEpa, rushEpa, totalEpa } }`) from nflverse
 * `stats_team_week_{seasonYear}` so Playoff Monte Carlo SRS/EPA calibration stays 100% live.
 */
export function buildLiveTeamWeeklyStatsFromNflverse(statsTeamWeekRows = []) {
  const out = {};
  for (const row of statsTeamWeekRows || []) {
    if (!row) continue;
    const st = String(row.season_type || 'REG').toUpperCase();
    if (st !== 'REG') continue;
    const wk = Number(row.week || 0);
    const tm = normalizeAnyTeamAbbr(row.team || '');
    if (wk <= 0 || !tm) continue;
    const passEpa = safeNum(row.passing_epa, 2);
    const rushEpa = safeNum(row.rushing_epa, 2);
    out[`${wk}:${tm}`] = {
      passEpa,
      rushEpa,
      totalEpa: safeNum(passEpa + rushEpa, 2)
    };
  }
  return out;
}

/**
 * Applies live nflverse player weekly stats, season totals, snap counts, optional NGS/PFR/QBR,
 * and 32-team positional leaderboards to ANY franchise's `roster` object.
 *
 * Returns `{ mutated, nflverseMaxStatWeek, nflverseMaxSnapWeek }`.
 */
export function applyNflverseLiveStatsToTeamRoster({
  roster,
  teamAbbr = 'SF',
  seasonYear = 2026,
  schedule = [],
  gamesRows = [],
  statsPlayerCurrent = [],
  statsPlayerWeek = [],
  snapsCurrent = [],
  teamStatsPayload = null,
  ngsPassing = [],
  ngsReceiving = [],
  ngsRushing = [],
  pfrPassWeek = [],
  pfrRushWeek = [],
  pfrRecWeek = [],
  pfrDefWeek = [],
  qbrWeek = []
} = {}) {
  if (!roster || !Array.isArray(roster.players) || roster.players.length === 0) {
    return { mutated: false, nflverseMaxStatWeek: 0, nflverseMaxSnapWeek: 0 };
  }
  const activeTeam = resolveTeamConfig(teamAbbr || getActiveTeamConfig());
  const normTeam = activeTeam.abbr;
  const yr = Number(seasonYear) || 2026;

  // 1. Index game metadata from nflverse games.csv + active team's live schedule
  const gameByTeamWeek = new Map();
  const gameByNflverseId = new Map();
  for (const g of gamesRows || []) {
    if (!g || Number(g.season) !== yr) continue;
    const wk = Number(g.week || 0);
    if (wk <= 0) continue;
    const home = normalizeAnyTeamAbbr(g.home_team || '');
    const away = normalizeAnyTeamAbbr(g.away_team || '');
    if (!home || !away) continue;
    const hScore = g.home_score !== '' && g.home_score !== 'NA' ? Number(g.home_score) : null;
    const aScore = g.away_score !== '' && g.away_score !== 'NA' ? Number(g.away_score) : null;
    const espnId = g.espn && /^\d{6,}$/.test(String(g.espn).trim()) ? String(g.espn).trim() : '';
    const meta = {
      wk,
      home,
      away,
      hScore: Number.isFinite(hScore) ? hScore : null,
      aScore: Number.isFinite(aScore) ? aScore : null,
      espnId,
      isNeutral: String(g.location || '').toLowerCase() === 'neutral',
      isDiv: String(g.div_game || '') === '1' || Number(g.div_game) === 1
    };
    if (g.game_id) gameByNflverseId.set(String(g.game_id), meta);
    gameByTeamWeek.set(`${home}:${wk}`, meta);
    gameByTeamWeek.set(`${away}:${wk}`, meta);
  }
  // Overlay live schedule outcomes for active team (always authoritative for latest completed week!)
  for (const sg of schedule || []) {
    if (!sg || sg.isByeWeek) continue;
    const st = String(sg.seasonType || 'REG').toUpperCase();
    if (st === 'PRE') continue;
    const wk = Number(sg.week || 0);
    if (wk <= 0) continue;
    const opp = normalizeAnyTeamAbbr(sg.opponent?.abbr || '') || String(sg.opponent?.abbr || '').toUpperCase();
    if (!opp || opp === 'TBD' || opp === 'BYE') continue;
    const isHome = sg.homeAway === 'home';
    const pf = sg.sfScore != null ? Number(sg.sfScore) : null;
    const pa = sg.oppScore != null ? Number(sg.oppScore) : null;
    const oppCfg = resolveTeamConfig(opp);
    const meta = {
      wk,
      home: isHome ? normTeam : opp,
      away: isHome ? opp : normTeam,
      hScore: isHome ? (Number.isFinite(pf) ? pf : null) : Number.isFinite(pa) ? pa : null,
      aScore: isHome ? (Number.isFinite(pa) ? pa : null) : Number.isFinite(pf) ? pf : null,
      espnId: sg.id && /^\d{6,}$/.test(String(sg.id)) ? String(sg.id) : '',
      isNeutral: Boolean(sg.neutralSite),
      isDiv: Boolean(oppCfg && activeTeam.division && oppCfg.division === activeTeam.division)
    };
    gameByTeamWeek.set(`${normTeam}:${wk}`, meta);
  }

  const resolveOutcome = (tm, wk, gameId, fallbackOpp = '') => {
    const g = (gameId && gameByNflverseId.get(String(gameId))) || gameByTeamWeek.get(`${tm}:${wk}`) || null;
    if (!g) {
      return {
        opp: normalizeAnyTeamAbbr(fallbackOpp || '') || String(fallbackOpp || ''),
        ha: 'home',
        res: '',
        pf: null,
        pa: null,
        div: false,
        gid: ''
      };
    }
    const isHome = g.home === tm;
    const opp = isHome ? g.away : g.home;
    const pf = isHome ? g.hScore : g.aScore;
    const pa = isHome ? g.aScore : g.hScore;
    const res =
      Number.isFinite(pf) && Number.isFinite(pa)
        ? pf > pa
          ? 'W'
          : pf < pa
            ? 'L'
            : 'T'
        : '';
    return {
      opp,
      ha: g.isNeutral ? 'neutral' : isHome ? 'home' : 'away',
      res,
      pf: Number.isFinite(pf) ? pf : null,
      pa: Number.isFinite(pa) ? pa : null,
      div: Boolean(g.isDiv),
      gid: g.espnId || ''
    };
  };

  // 2. Index nflverse weekly player stats & find max week for this team
  const weeklyByGsis = new Map();
  const weeklyByTeamName = new Map();
  let nflverseMaxStatWeek = 0;

  for (const r of statsPlayerWeek || []) {
    if (!r) continue;
    const st = String(r.season_type || 'REG').toUpperCase();
    if (st !== 'REG' && st !== 'POST') continue;
    const wk = Number(r.week || 0);
    if (wk <= 0) continue;
    const tm = normalizeAnyTeamAbbr(r.team || r.recent_team || '') || String(r.team || '');
    if (tm === normTeam && wk > nflverseMaxStatWeek) nflverseMaxStatWeek = wk;

    const gOut = resolveOutcome(tm, wk, r.game_id, r.opponent_team);
    const entry = {
      wk,
      tm,
      opp: gOut.opp,
      ha: gOut.ha,
      ...(gOut.res ? { res: gOut.res } : {}),
      ...(gOut.pf !== null ? { pf: gOut.pf } : {}),
      ...(gOut.pa !== null ? { pa: gOut.pa } : {}),
      ...(gOut.div ? { div: 1 } : {}),
      ...(gOut.gid ? { gid: gOut.gid } : {})
    };
    const setNZ = (k, val, dec = null) => {
      const n = safeNum(val, dec);
      if (n !== 0) entry[k] = n;
    };
    setNZ('pCmp', r.completions);
    setNZ('pAtt', r.attempts);
    setNZ('pYds', r.passing_yards);
    setNZ('pTd', r.passing_tds);
    setNZ('pInt', r.passing_interceptions);
    setNZ('pSck', r.sacks_suffered);
    setNZ('pEpa', r.passing_epa, 2);
    if (r.passing_cpoe !== '' && r.passing_cpoe != null && safeNum(r.attempts) > 0) {
      const cpoeVal = safeNum(r.passing_cpoe, 2);
      if (Number.isFinite(cpoeVal)) entry.cpoe = cpoeVal;
    }
    setNZ('rAtt', r.carries);
    setNZ('rYds', r.rushing_yards);
    setNZ('rTd', r.rushing_tds);
    setNZ('rEpa', r.rushing_epa, 2);
    setNZ('rec', r.receptions);
    setNZ('tgt', r.targets);
    setNZ('recYds', r.receiving_yards);
    setNZ('recTd', r.receiving_tds);
    setNZ('recEpa', r.receiving_epa, 2);
    setNZ('yac', r.receiving_yards_after_catch);
    if (r.target_share !== '' && r.target_share != null) {
      const tShr = safeNum(Number(r.target_share) * 100, 1);
      if (tShr > 0) entry.tShr = tShr;
    }
    const totTkl =
      safeNum(r.def_tackles_solo) + safeNum(r.def_tackle_assists) + safeNum(r.def_tackles_with_assist);
    if (totTkl !== 0) entry.tkl = totTkl;
    setNZ('tfl', r.def_tackles_for_loss);
    setNZ('sck', r.def_sacks, 1);
    setNZ('qbh', r.def_qb_hits);
    setNZ('dInt', r.def_interceptions);
    setNZ('pd', r.def_pass_defended);
    setNZ('fgM', r.fg_made);
    setNZ('fgA', r.fg_att);
    setNZ('fgL', r.fg_long);
    setNZ('patM', r.pat_made);
    setNZ('patA', r.pat_att);
    setNZ('ptA', r.pt_att);
    setNZ('ptY', r.pt_yards);
    setNZ('pt20', r.pt_inside_20);

    const gsis = String(r.player_id || '').trim();
    if (gsis) {
      if (!weeklyByGsis.has(gsis)) weeklyByGsis.set(gsis, new Map());
      weeklyByGsis.get(gsis).set(wk, entry);
    }
    const nk = normLiveStatPlayerName(r.player_display_name || r.player_name);
    if (nk && tm) {
      const key = `${tm}:${nk}`;
      if (!weeklyByTeamName.has(key)) weeklyByTeamName.set(key, new Map());
      weeklyByTeamName.get(key).set(wk, entry);
    }
  }

  // 3. Index nflverse weekly snap counts & season snap summaries
  const weeklySnapsByPfr = new Map();
  const weeklySnapsByTeamName = new Map();
  const snapAggAllByPfr = new Map();
  const snapAggTeamByPfr = new Map();
  const snapAggTeamByName = new Map();
  const seenAllSnapKeys = new Set();
  const seenTeamSnapKeys = new Set();
  let nflverseMaxSnapWeek = 0;

  for (const s of snapsCurrent || []) {
    if (!s) continue;
    const gt = String(s.game_type || 'REG').toUpperCase();
    if (gt !== 'REG' && gt !== 'POST') continue;
    const wk = Number(s.week || 0);
    if (wk <= 0) continue;
    const tm = normalizeAnyTeamAbbr(s.team || '') || String(s.team || '');
    if (tm === normTeam && wk > nflverseMaxSnapWeek) nflverseMaxSnapWeek = wk;

    const pfr = String(s.pfr_player_id || '').trim();
    const nk = normLiveStatPlayerName(s.player);
    const idKey = pfr || nk;
    if (!idKey) continue;

    const oSn = safeNum(s.offense_snaps);
    const oPctRaw = safeNum(s.offense_pct);
    const oPct = Math.round(oPctRaw * 100);
    const dSn = safeNum(s.defense_snaps);
    const dPctRaw = safeNum(s.defense_pct);
    const dPct = Math.round(dPctRaw * 100);
    const sSn = safeNum(s.st_snaps);
    const sPctRaw = safeNum(s.st_pct);
    const sPct = Math.round(sPctRaw * 100);

    // Regular-season snap aggregates for `snapSummary`
    if (gt === 'REG') {
      const allKey = `${idKey}::${s.game_id || wk}`;
      if (!seenAllSnapKeys.has(allKey)) {
        seenAllSnapKeys.add(allKey);
        const cur = snapAggAllByPfr.get(idKey) || {
          games: 0,
          offSnaps: 0,
          offPctSum: 0,
          defSnaps: 0,
          defPctSum: 0,
          stSnaps: 0,
          stPctSum: 0
        };
        cur.games += 1;
        cur.offSnaps += oSn;
        cur.offPctSum += oPctRaw;
        cur.defSnaps += dSn;
        cur.defPctSum += dPctRaw;
        cur.stSnaps += sSn;
        cur.stPctSum += sPctRaw;
        snapAggAllByPfr.set(idKey, cur);
      }
      if (tm === normTeam) {
        const tmKey = `${tm}::${idKey}::${s.game_id || wk}`;
        if (!seenTeamSnapKeys.has(tmKey)) {
          seenTeamSnapKeys.add(tmKey);
          const cur = snapAggTeamByPfr.get(idKey) || {
            games: 0,
            offSnaps: 0,
            offPctSum: 0,
            defSnaps: 0,
            defPctSum: 0,
            stSnaps: 0,
            stPctSum: 0
          };
          cur.games += 1;
          cur.offSnaps += oSn;
          cur.offPctSum += oPctRaw;
          cur.defSnaps += dSn;
          cur.defPctSum += dPctRaw;
          cur.stSnaps += sSn;
          cur.stPctSum += sPctRaw;
          snapAggTeamByPfr.set(idKey, cur);
          if (nk) snapAggTeamByName.set(nk, cur);
        }
      }
    }

    if (oSn === 0 && dSn === 0 && sSn === 0 && oPct === 0 && dPct === 0 && sPct === 0) continue;
    const gOut = resolveOutcome(tm, wk, s.game_id, s.opponent);
    const snapObj = {
      wk,
      tm,
      opp: gOut.opp,
      ha: gOut.ha,
      ...(gOut.res ? { res: gOut.res } : {}),
      ...(gOut.pf !== null ? { pf: gOut.pf } : {}),
      ...(gOut.pa !== null ? { pa: gOut.pa } : {}),
      ...(gOut.div ? { div: 1 } : {}),
      ...(gOut.gid ? { gid: gOut.gid } : {}),
      ...(oSn ? { oSn } : {}),
      ...(oPct ? { oPct } : {}),
      ...(dSn ? { dSn } : {}),
      ...(dPct ? { dPct } : {}),
      ...(sSn ? { sSn } : {}),
      ...(sPct ? { sPct } : {})
    };
    if (pfr) {
      if (!weeklySnapsByPfr.has(pfr)) weeklySnapsByPfr.set(pfr, new Map());
      weeklySnapsByPfr.get(pfr).set(wk, snapObj);
    }
    if (nk && tm) {
      const k = `${tm}:${nk}`;
      if (!weeklySnapsByTeamName.has(k)) weeklySnapsByTeamName.set(k, new Map());
      weeklySnapsByTeamName.get(k).set(wk, snapObj);
    }
  }

  // 4. Index season-level player stats (nflverse `stats_player_reg_{yr}`)
  const regByGsis = new Map();
  const regByTeamName = new Map();
  for (const row of statsPlayerCurrent || []) {
    if (!row) continue;
    if (row.season_type && String(row.season_type).toUpperCase() !== 'REG') continue;
    const entry = buildSeasonEntryFromNflverseRow(row, yr);
    const gsis = String(row.player_id || '').trim();
    if (gsis) regByGsis.set(gsis, entry);
    const nk = normLiveStatPlayerName(row.player_display_name || row.player_name);
    if (nk && entry.team) regByTeamName.set(`${entry.team}:${nk}`, entry);
  }

  // 5. Optional NGS / PFR / QBR aggregations (only when optional CSVs were provided)
  const hasOptionalNgs = ngsPassing.length > 0 || ngsReceiving.length > 0 || ngsRushing.length > 0;
  const ngsAgg = hasOptionalNgs
    ? aggregateWeeklyNgsStats2026({ ngsPassing, ngsReceiving, ngsRushing, seasonYear: yr })
    : null;
  const hasOptionalPfr =
    pfrPassWeek.length > 0 || pfrRushWeek.length > 0 || pfrRecWeek.length > 0 || pfrDefWeek.length > 0;
  const syntheticNflPlayers = [];
  const seenSynthGsis = new Set();
  for (const rp of roster.players) {
    if (rp.gsisId && !seenSynthGsis.has(rp.gsisId)) {
      seenSynthGsis.add(rp.gsisId);
      syntheticNflPlayers.push({
        gsis_id: rp.gsisId,
        pfr_id: rp.pfrId || '',
        espn_id: rp.id || '',
        display_name: rp.name || '',
        position: rp.position || '',
        latest_team: normTeam
      });
    }
  }
  const pfrAgg = hasOptionalPfr
    ? aggregateWeeklyPfrAdvStats2026({
        pfrPassWeek,
        pfrRushWeek,
        pfrRecWeek,
        pfrDefWeek,
        statsPlayerWeek,
        nflPlayers: syntheticNflPlayers,
        seasonYear: yr
      })
    : null;
  const qbrAgg = qbrWeek.length > 0 ? aggregateEspnQbr2026({ qbrWeek, seasonYear: yr }) : null;

  // 6. Reconcile every player on `roster.players`
  // 3b. Index weekly PFR Defense (`advstats_week_def`) for per-game CB/S coverage & EDGE/IDL/LB pressures
  const weeklyPfrDefByPfr = new Map();
  const weeklyPfrDefByTeamName = new Map();
  let maxPfrDefWeek = 0;
  const yrStr = String(yr);
  for (const r of pfrDefWeek || []) {
    if (!r) continue;
    if (r.season != null && String(r.season) !== yrStr) continue;
    const gt = String(r.game_type || 'REG').toUpperCase();
    if (gt !== 'REG' && gt !== 'POST') continue;
    const wk = Number(r.week || 0);
    if (wk <= 0) continue;
    if (wk > maxPfrDefWeek) maxPfrDefWeek = wk;
    const tm = normalizeAnyTeamAbbr(r.team || '') || String(r.team || '');
    const cTgt = safeNum(r.def_targets);
    const cCmp = safeNum(r.def_completions_allowed);
    const cYds = safeNum(r.def_yards_allowed);
    const cTd = safeNum(r.def_receiving_td_allowed);
    const cInt = safeNum(r.def_ints);
    const prss = safeNum(r.def_pressures);
    const dObj = {
      wk,
      pfrD: 1,
      ...(cTgt > 0 ? { cTgt } : {}),
      ...(cCmp > 0 ? { cCmp } : {}),
      ...(cYds !== 0 ? { cYds } : {}),
      ...(cTd > 0 ? { cTd } : {}),
      ...(cInt > 0 ? { cInt } : {}),
      ...(cTgt > 0 ? { cRat: computeNflPasserRating(cCmp, cTgt, cYds, cTd, cInt) } : {}),
      ...(prss > 0 ? { prss } : {})
    };
    const pfr = String(r.pfr_player_id || '').trim();
    if (pfr) {
      if (!weeklyPfrDefByPfr.has(pfr)) weeklyPfrDefByPfr.set(pfr, new Map());
      weeklyPfrDefByPfr.get(pfr).set(wk, dObj);
    }
    const nk = normLiveStatPlayerName(r.pfr_player_name || r.player);
    if (nk && tm) {
      const k = `${tm}:${nk}`;
      if (!weeklyPfrDefByTeamName.has(k)) weeklyPfrDefByTeamName.set(k, new Map());
      weeklyPfrDefByTeamName.get(k).set(wk, dObj);
    }
  }

  let mutated = false;
  const hasWeeklyStats = statsPlayerWeek.length > 0;
  const hasSnaps = snapsCurrent.length > 0;
  const hasPfrDefWeek = maxPfrDefWeek > 0;
  const hasRegStats = statsPlayerCurrent.length > 0;

  for (const p of roster.players) {
    if (!p) continue;
    const gsisId = String(p.gsisId || '').trim();
    const pfrId = String(p.pfrId || '').trim();
    const nk = normLiveStatPlayerName(p.name);

    // 6a. Weekly Game Log (`weeklyLog2026`)
    if (hasWeeklyStats || hasSnaps) {
      const prevByWeek = new Map();
      for (const prevW of p.weeklyLog2026 || []) {
        const prevWkNum = Number(prevW?.wk || 0);
        if (prevWkNum > 0) prevByWeek.set(prevWkNum, prevW);
      }

      const byWeek = new Map();
      // Preserve any existing ESPN-only weeks that are STRICTLY newer than nflverseMaxStatWeek
      for (const prevW of p.weeklyLog2026 || []) {
        const prevWkNum = Number(prevW?.wk || 0);
        if (prevW?._source === 'espn_boxscore' && prevWkNum > nflverseMaxStatWeek) {
          byWeek.set(prevWkNum, { ...prevW });
        }
      }

      const statMap =
        (gsisId && weeklyByGsis.get(gsisId)) ||
        (nk && weeklyByTeamName.get(`${normTeam}:${nk}`)) ||
        null;
      if (statMap) {
        for (const [wk, entry] of statMap.entries()) {
          byWeek.set(Number(wk), { ...entry });
        }
      }

      const snapMap =
        (pfrId && weeklySnapsByPfr.get(pfrId)) ||
        (nk && weeklySnapsByTeamName.get(`${normTeam}:${nk}`)) ||
        null;
      if (snapMap) {
        for (const [wk, sEntry] of snapMap.entries()) {
          const cur = byWeek.get(Number(wk));
          if (cur) {
            if (sEntry.oSn) cur.oSn = sEntry.oSn;
            if (sEntry.oPct) cur.oPct = sEntry.oPct;
            if (sEntry.dSn) cur.dSn = sEntry.dSn;
            if (sEntry.dPct) cur.dPct = sEntry.dPct;
            if (sEntry.sSn) cur.sSn = sEntry.sSn;
            if (sEntry.sPct) cur.sPct = sEntry.sPct;
            if (!cur.opp && sEntry.opp) cur.opp = sEntry.opp;
            if (!cur.res && sEntry.res) {
              cur.res = sEntry.res;
              if (sEntry.pf != null) cur.pf = sEntry.pf;
              if (sEntry.pa != null) cur.pa = sEntry.pa;
            }
            if (!cur.gid && sEntry.gid) cur.gid = sEntry.gid;
          } else {
            byWeek.set(Number(wk), { ...sEntry });
          }
        }
      }

      if (hasPfrDefWeek) {
        const pfrDefMap =
          (pfrId && weeklyPfrDefByPfr.get(pfrId)) ||
          (nk && weeklyPfrDefByTeamName.get(`${normTeam}:${nk}`)) ||
          null;
        if (pfrDefMap) {
          for (const [wk, dObj] of pfrDefMap.entries()) {
            const cur = byWeek.get(Number(wk));
            if (!cur) continue;
            cur.pfrD = 1;
            if (dObj.cTgt) cur.cTgt = dObj.cTgt;
            if (dObj.cCmp) cur.cCmp = dObj.cCmp;
            if (dObj.cYds) cur.cYds = dObj.cYds;
            if (dObj.cTd) cur.cTd = dObj.cTd;
            if (dObj.cInt) cur.cInt = dObj.cInt;
            if (dObj.cRat != null) cur.cRat = dObj.cRat;
            if (dObj.prss) cur.prss = dObj.prss;
          }
        }
        for (const cur of byWeek.values()) {
          if (Number(cur.wk) <= maxPfrDefWeek && (Number(cur.dSn || 0) > 0 || Number(cur.dPct || 0) > 0)) {
            cur.pfrD = 1;
          }
        }
      } else {
        // Lightweight live sync without pfrDefWeek: preserve already-baked PFR weekly fields from static snapshot
        for (const [wk, cur] of byWeek.entries()) {
          const prevW = prevByWeek.get(wk);
          if (!prevW || !prevW.pfrD) continue;
          cur.pfrD = 1;
          if (prevW.cTgt) cur.cTgt = prevW.cTgt;
          if (prevW.cCmp) cur.cCmp = prevW.cCmp;
          if (prevW.cYds) cur.cYds = prevW.cYds;
          if (prevW.cTd) cur.cTd = prevW.cTd;
          if (prevW.cInt) cur.cInt = prevW.cInt;
          if (prevW.cRat != null) cur.cRat = prevW.cRat;
          if (prevW.prss) cur.prss = prevW.prss;
        }
      }

      if (byWeek.size > 0) {
        const nextLog = [...byWeek.values()].sort((a, b) => Number(a.wk) - Number(b.wk));
        p.weeklyLog2026 = nextLog;
        mutated = true;
      }
    }

    // 6b. Season Snap Summary (`snapSummary` + `primarySnapPct`)
    if (hasSnaps) {
      const snapRec =
        (pfrId && (snapAggAllByPfr.get(pfrId) || snapAggTeamByPfr.get(pfrId))) ||
        (nk && snapAggTeamByName.get(nk)) ||
        null;
      if (snapRec && snapRec.games > 0) {
        const nextSnapSummary = {
          gamesLogged: snapRec.games,
          offenseSnaps: snapRec.offSnaps,
          offenseSnapPct: Math.round((snapRec.offPctSum / snapRec.games) * 100),
          defenseSnaps: snapRec.defSnaps,
          defenseSnapPct: Math.round((snapRec.defPctSum / snapRec.games) * 100),
          stSnaps: snapRec.stSnaps,
          stSnapPct: Math.round((snapRec.stPctSum / snapRec.games) * 100)
        };
        p.snapSummary = nextSnapSummary;
        p.primarySnapPct = resolvePrimarySnapPctForPlayer(p, nextSnapSummary);
        mutated = true;
      }
    }

    // 6c. Season Stats (`stats2026` + `careerSeasons[yr]`)
    if (hasRegStats) {
      const regEntry =
        (gsisId && regByGsis.get(gsisId)) ||
        (nk && regByTeamName.get(`${normTeam}:${nk}`)) ||
        null;
      if (regEntry) {
        const mergedStats = cloneStats2026(regEntry, yr, regEntry.team || normTeam);
        // Preserve QBR from existing or fresh QBR dataset
        const freshQbr =
          (p.id && qbrAgg?.qbr2026ByEspnId?.get(String(p.id))) ||
          (nk && qbrAgg?.qbr2026ByTeamName?.get(`${normTeam}:${nk}`)) ||
          null;
        if (freshQbr?.qbr != null) {
          mergedStats.passing.qbr = safeNum(freshQbr.qbr, 1);
        } else if (p.stats2026?.passing?.qbr != null) {
          mergedStats.passing.qbr = p.stats2026.passing.qbr;
        }
        p.stats2026 = mergedStats;
        p._nflverseBaseStats2026 = cloneStats2026(mergedStats, yr, mergedStats.team);
        p._nflverseMaxStatWeek = nflverseMaxStatWeek;
        syncCurrentSeasonInCareerSeasons(p, mergedStats, yr);
        mutated = true;
      }
    }

    // 6d. Optional NGS & PFR Adv upgrades
    if (ngsAgg && gsisId && ngsAgg.ngsByGsis?.has(gsisId)) {
      p.nextGenStats = ngsAgg.ngsByGsis.get(gsisId);
      mutated = true;
    }
    if (pfrAgg && pfrId && pfrAgg.pfrAdvById?.has(pfrId)) {
      p.pfrAdvStats = pfrAgg.pfrAdvById.get(pfrId);
      mutated = true;
    }
  }

  // 7. Rebuild 32-team Positional Leaderboards & per-player `statProfile2026`
  if (hasRegStats && statsPlayerCurrent.length > 0) {
    try {
      // Carry forward existing NGS / PFR / QBR maps if optional CSVs weren't fetched on this fast pass
      const ngsPassMap = ngsAgg?.ngsPass2026 || new Map();
      const ngsRecMap = ngsAgg?.ngsRec2026 || new Map();
      const ngsRushMap = ngsAgg?.ngsRush2026 || new Map();
      const pfrPassMap = pfrAgg?.pfrPass2026 || new Map();
      const pfrRushMap = pfrAgg?.pfrRush2026 || new Map();
      const pfrRecMap = pfrAgg?.pfrRec2026 || new Map();
      const pfrDefMap = pfrAgg?.pfrDef2026 || new Map();
      const qbrEspnMap = qbrAgg?.qbr2026ByEspnId || new Map();
      const qbrTmMap = qbrAgg?.qbr2026ByTeamName || new Map();

      if (!hasOptionalNgs) {
        for (const p of roster.players) {
          if (p.gsisId && p.nextGenStats) {
            if (p.nextGenStats.passing) ngsPassMap.set(p.gsisId, p.nextGenStats.passing);
            if (p.nextGenStats.receiving) ngsRecMap.set(p.gsisId, p.nextGenStats.receiving);
            if (p.nextGenStats.rushing) ngsRushMap.set(p.gsisId, p.nextGenStats.rushing);
          }
        }
      }
      if (!hasOptionalPfr) {
        for (const p of roster.players) {
          if (p.pfrId && p.pfrAdvStats) {
            if (p.pfrAdvStats.passing) pfrPassMap.set(p.pfrId, p.pfrAdvStats.passing);
            if (p.pfrAdvStats.rushing) pfrRushMap.set(p.pfrId, p.pfrAdvStats.rushing);
            if (p.pfrAdvStats.receiving) pfrRecMap.set(p.pfrId, p.pfrAdvStats.receiving);
            if (p.pfrAdvStats.defense) pfrDefMap.set(p.pfrId, p.pfrAdvStats.defense);
          }
        }
      }

      const posRes = computeLeaguePositionalLeaderboards({
        statsPlayerCurrent,
        statsPlayerWeek,
        ngsPass2026: ngsPassMap,
        ngsRec2026: ngsRecMap,
        ngsRush2026: ngsRushMap,
        pfrPass2026: pfrPassMap,
        pfrRush2026: pfrRushMap,
        pfrRec2026: pfrRecMap,
        pfrDef2026: pfrDefMap,
        qbr2026ByEspnId: qbrEspnMap,
        qbr2026ByTeamName: qbrTmMap,
        maxPfrChartedWeek: pfrAgg?.maxChartedWeek || nflverseMaxStatWeek,
        snaps2026: snapsCurrent,
        nflPlayers: syntheticNflPlayers,
        rosterPlayers: roster.players,
        teamStatsPayload,
        seasonYear: yr,
        teamAbbr: normTeam
      });
      if (posRes?.profilesBySfPlayerId) {
        // Only overwrite positionalLeaderboards / peerDirectory if non-empty
        if (posRes.positionalLeaderboards && Object.keys(posRes.positionalLeaderboards).length > 0) {
          roster.positionalLeaderboards = {
            ...(roster.positionalLeaderboards || {}),
            ...posRes.positionalLeaderboards
          };
        }
        if (posRes.peerDirectory && Object.keys(posRes.peerDirectory).length > 0) {
          roster.peerDirectory = {
            ...(roster.peerDirectory || {}),
            ...posRes.peerDirectory
          };
        }
        for (const p of roster.players) {
          const freshProfile = posRes.profilesBySfPlayerId.get(p.id);
          if (freshProfile) p.statProfile2026 = freshProfile;
        }
        mutated = true;
      }
    } catch {
      // Non-fatal: keep existing statProfile2026 if positional leaderboard rebuild hits malformed upstream CSV
    }
  }

  return { mutated, nflverseMaxStatWeek, nflverseMaxSnapWeek };
}

/**
 * Merges interim ESPN official boxscore rows for any completed week(s) STRICTLY newer than
 * `nflverseMaxStatWeek` into `roster.players` (`weeklyLog2026`, `stats2026`, `careerSeasons`).
 *
 * Strictly idempotent: always computes `stats2026 = baseStats + sum(espnWeeks > baseMaxWeek)` so
 * repeated stat-correction re-fetches NEVER double-count and nflverse cleanly supersedes ESPN once published!
 */
export function mergeEspnBoxscoreDeltasIntoRoster({
  roster,
  espnBoxscoresByWeek = new Map(),
  teamAbbr = 'SF',
  seasonYear = 2026,
  nflverseMaxStatWeek = 0
} = {}) {
  if (!roster || !Array.isArray(roster.players) || !espnBoxscoresByWeek || espnBoxscoresByWeek.size === 0) {
    return { mutated: false, appliedWeeks: [] };
  }
  const normTeam = normalizeAnyTeamAbbr(teamAbbr) || String(teamAbbr || '').toUpperCase();
  const yr = Number(seasonYear) || 2026;
  const candidateWeeks = [...espnBoxscoresByWeek.keys()]
    .map(Number)
    .filter(wk => Number.isFinite(wk) && wk > Number(nflverseMaxStatWeek || 0))
    .sort((a, b) => a - b);

  if (candidateWeeks.length === 0) {
    return { mutated: false, appliedWeeks: [] };
  }

  let mutated = false;
  for (const p of roster.players) {
    if (!p) continue;
    const pid = String(p.id || '').trim();
    const nk = normLiveStatPlayerName(p.name);

    // Establish stable base stats snapshot (before any interim ESPN delta) once per player
    const existingBaseWk =
      p._nflverseMaxStatWeek != null
        ? Number(p._nflverseMaxStatWeek)
        : Math.max(
            0,
            ...(p.weeklyLog2026 || [])
              .filter(w => w?._source !== 'espn_boxscore')
              .map(w => Number(w?.wk || 0))
          );
    if (!p._nflverseBaseStats2026) {
      p._nflverseBaseStats2026 = cloneStats2026(p.stats2026, yr, normTeam);
      p._nflverseMaxStatWeek = Math.max(existingBaseWk, Number(nflverseMaxStatWeek || 0));
    }
    const baseMaxWk = Math.max(Number(p._nflverseMaxStatWeek || 0), Number(nflverseMaxStatWeek || 0));

    const playerDeltas = [];
    for (const wk of candidateWeeks) {
      if (wk <= baseMaxWk) continue;
      const parsed = espnBoxscoresByWeek.get(wk);
      if (!parsed) continue;
      const match = (pid && parsed.byEspnId?.get(pid)) || (nk && parsed.byNormName?.get(nk)) || null;
      if (match) playerDeltas.push(match);
    }

    if (playerDeltas.length === 0) continue;

    // Update `weeklyLog2026` cleanly (replace any prior espn_boxscore entry for that week)
    const byWk = new Map();
    for (const w of p.weeklyLog2026 || []) {
      const wNum = Number(w?.wk || 0);
      if (wNum > 0) byWk.set(wNum, { ...w });
    }
    for (const d of playerDeltas) {
      const cleanRow = { ...d };
      delete cleanRow.espnId;
      delete cleanRow.name;
      delete cleanRow.normName;
      delete cleanRow._soloTkl;
      delete cleanRow._fumblesLost;
      const existing = byWk.get(d.wk);
      // Never overwrite an authoritative nflverse row with an ESPN interim row
      if (!existing || existing._source === 'espn_boxscore') {
        byWk.set(d.wk, { ...(existing || {}), ...cleanRow, _source: 'espn_boxscore' });
      }
    }
    p.weeklyLog2026 = [...byWk.values()].sort((a, b) => Number(a.wk) - Number(b.wk));

    // Recompute `stats2026` idempotently from `_nflverseBaseStats2026` + all active ESPN delta weeks
    let recomputed = cloneStats2026(p._nflverseBaseStats2026, yr, normTeam);
    for (const d of playerDeltas) {
      recomputed = addWeeklyDeltaToStats2026(recomputed, d, yr, normTeam);
    }
    if (p._nflverseBaseStats2026?.passing?.qbr != null) {
      recomputed.passing.qbr = p._nflverseBaseStats2026.passing.qbr;
    }
    p.stats2026 = recomputed;
    syncCurrentSeasonInCareerSeasons(p, recomputed, yr);
    mutated = true;
  }

  return { mutated, appliedWeeks: candidateWeeks };
}

/**
 * Rebuilds 32-team `scheduleMatchup.teamStats`, `teamStatRankings`, Playoff Monte Carlo
 * `weeklyTeamStats`, and `upcomingMatchup.featuredPlayers` snap percentages.
 */
export function applyLiveTeamStatsAndPlayoffMetrics({
  appData,
  statsTeamReg = [],
  statsTeamWeek = [],
  gamesRows = [],
  espnTeamStatsByAbbr = new Map(),
  teamRecordsMap = new Map(),
  seasonYear = 2026,
  teamAbbr = null
} = {}) {
  if (!appData?.scheduleMatchup) return false;
  const activeTeam = resolveTeamConfig(teamAbbr || appData?.meta?.teamAbbr || getActiveTeamConfig());
  let mutated = false;

  // 1. Rebuild 4-unit 32-team `teamStats` & `teamStatRankings`
  if (statsTeamReg.length >= 24 && statsTeamWeek.length > 0) {
    try {
      const prevTeamStats = appData.scheduleMatchup.teamStats;
      const mergedEspnMap = seedEspnTeamStatsMapFromExistingTeamStats(prevTeamStats);
      for (const [abbr, entry] of espnTeamStatsByAbbr.entries()) {
        if (!entry) continue;
        mergedEspnMap.set(abbr, { ...(mergedEspnMap.get(abbr) || {}), ...entry });
      }

      // Build complete 32-team scoring/record map with deterministic fallbacks:
      // 1) Caller `teamRecordsMap` (live ESPN standings + simulatorInputs)
      // 2) `nflverse` `games.csv` regular-season scores
      // 3) Existing static `teamStats` scoring/records (prevents ever zeroing out PPG/PAPG)
      const hasValidRecordScoring = rec => {
        if (!rec) return false;
        const gp = Number(rec.wins || 0) + Number(rec.losses || 0) + Number(rec.ties || 0);
        const hasPf = rec.pointsFor != null && Number.isFinite(Number(rec.pointsFor));
        const hasPa = rec.pointsAgainst != null && Number.isFinite(Number(rec.pointsAgainst));
        return hasPf && hasPa && (Number(rec.pointsFor) > 0 || Number(rec.pointsAgainst) > 0 || gp > 0);
      };
      const effectiveRecordsMap = new Map();
      for (const [abbr, rec] of (teamRecordsMap || new Map()).entries()) {
        const norm = normalizeAnyTeamAbbr(abbr);
        if (norm && hasValidRecordScoring(rec)) effectiveRecordsMap.set(norm, rec);
      }
      if (effectiveRecordsMap.size < 32 && Array.isArray(gamesRows) && gamesRows.length > 0) {
        const fromGames = buildTeamRecordsFallbackFromGamesRows(gamesRows, seasonYear);
        for (const [abbr, rec] of fromGames.entries()) {
          if (!effectiveRecordsMap.has(abbr) && hasValidRecordScoring(rec)) {
            effectiveRecordsMap.set(abbr, rec);
          }
        }
      }
      if (effectiveRecordsMap.size < 32 && prevTeamStats) {
        const fromPrev = buildTeamRecordsFallbackFromExistingTeamStats(prevTeamStats, statsTeamReg);
        for (const [abbr, rec] of fromPrev.entries()) {
          if (!effectiveRecordsMap.has(abbr) && hasValidRecordScoring(rec)) {
            effectiveRecordsMap.set(abbr, rec);
          }
        }
      }

      const payload = computeLeagueTeamStatsPayload({
        regTeams: statsTeamReg,
        statsTeamWeek,
        espnTeamStatsByAbbr: mergedEspnMap,
        teamRecordsMap: effectiveRecordsMap,
        seasonYear,
        teamAbbr: activeTeam.abbr
      });
      if (
        payload?.teamStats?.units?.length &&
        isTeamStatsScoringValid(payload.teamStats, { referenceTeamStats: prevTeamStats })
      ) {
        appData.scheduleMatchup.teamStats = payload.teamStats;
        appData.scheduleMatchup.teamStatRankings = payload.teamStatRankings;
        mutated = true;
      }
    } catch {
      // Keep existing teamStats if upstream CSV is malformed
    }
  }

  // 2. Refresh Playoff Monte Carlo `simulatorInputs.weeklyTeamStats`
  if (statsTeamWeek.length > 0 && appData.seasonal?.playoffPicture?.simulatorInputs) {
    const freshWeeklyTeamStats = buildLiveTeamWeeklyStatsFromNflverse(statsTeamWeek);
    if (Object.keys(freshWeeklyTeamStats).length > 0) {
      appData.seasonal.playoffPicture.simulatorInputs.weeklyTeamStats = {
        ...(appData.seasonal.playoffPicture.simulatorInputs.weeklyTeamStats || {}),
        ...freshWeeklyTeamStats
      };
      mutated = true;
    }
  }

  // 3. Sync `upcomingMatchup.featuredPlayers` snap % & play probability from freshly updated roster
  if (Array.isArray(appData.scheduleMatchup.upcomingMatchup?.featuredPlayers) && Array.isArray(appData.roster?.players)) {
    const byId = new Map(appData.roster.players.map(p => [String(p.id), p]));
    for (const fp of appData.scheduleMatchup.upcomingMatchup.featuredPlayers) {
      const rp = byId.get(String(fp?.playerId || ''));
      if (!rp) continue;
      if (rp.primarySnapPct != null && fp.primarySnapPct !== rp.primarySnapPct) {
        fp.primarySnapPct = rp.primarySnapPct;
        mutated = true;
      }
      if (rp.health?.playProbabilityPct != null && fp.playProbabilityPct !== rp.health.playProbabilityPct) {
        fp.playProbabilityPct = rp.health.playProbabilityPct;
        mutated = true;
      }
    }
  }

  return mutated;
}

/**
 * Updates `seasonal.draftPrep2027.pickInventory` projected overall slots for the team's own picks
 * directly from live 32-team standings so Draft Order never lags behind recent wins/losses.
 */
export function syncLiveDraftPickSlotsFromStandings(appData, standingsByAbbr = new Map()) {
  const picks = appData?.seasonal?.draftPrep2027?.pickInventory;
  if (!Array.isArray(picks) || picks.length === 0 || !standingsByAbbr || standingsByAbbr.size < 24) {
    return false;
  }
  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const rows = [];
  for (const [abbr, st] of standingsByAbbr.entries()) {
    const w = Number(st?.wins || 0);
    const l = Number(st?.losses || 0);
    const t = Number(st?.ties || 0);
    const gp = w + l + t;
    const winPct = gp > 0 ? (w + 0.5 * t) / gp : 0.5;
    const pd = Number(st?.pd ?? st?.pointDiff ?? (Number(st?.pf || 0) - Number(st?.pa || 0)));
    const seed = Number(st?.seed || 0);
    const isPlayoff = seed >= 1 && seed <= 7;
    rows.push({ abbr, winPct, pd, seed, isPlayoff });
  }
  // NFL Draft order: non-playoff teams first (slots 1..18, worst win% -> best),
  // then playoff teams (slots 19..32, worst win% / lowest seed -> best).
  rows.sort((a, b) => {
    if (a.isPlayoff !== b.isPlayoff) return a.isPlayoff ? 1 : -1;
    if (Math.abs(a.winPct - b.winPct) > 1e-6) return a.winPct - b.winPct;
    return a.pd - b.pd;
  });
  const slotByAbbr = new Map(rows.map((r, idx) => [r.abbr, idx + 1]));
  const ownSlot = slotByAbbr.get(activeTeam.abbr);
  if (!ownSlot) return false;

  let mutated = false;
  for (const pk of picks) {
    if (!pk || pk.isComp) continue;
    const fromAbbr = normalizeAnyTeamAbbr(pk.fromTeam || activeTeam.abbr);
    const teamSlot = slotByAbbr.get(fromAbbr);
    const rd = Number(pk.round || 0);
    if (!teamSlot || rd < 1 || rd > 7) continue;
    const estOverall = (rd - 1) * 32 + teamSlot;
    if (Number(pk.projectedOverall) !== estOverall) {
      pk.projectedOverall = estOverall;
      mutated = true;
    }
  }
  return mutated;
}

/**
 * Computes a fast deterministic fingerprint over player weekly logs, season stats, snap counts,
 * team stats, and power rankings so background stat-correction rechecks detect even a 1-yard or
 * 1-tackle correction and re-render only when data actually changed.
 */
export function computeStatsCorrectionFingerprint(appData) {
  let h = 2166136261;
  const mix = str => {
    const s = String(str ?? '');
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  };

  for (const p of appData?.roster?.players || []) {
    const s = p?.stats2026;
    const logs = p?.weeklyLog2026 || [];
    const lastW = logs[logs.length - 1] || null;
    mix(p?.id);
    mix(p?.primarySnapPct);
    mix(p?.snapSummary?.gamesLogged);
    mix(p?.snapSummary?.offenseSnaps);
    mix(p?.snapSummary?.defenseSnaps);
    mix(logs.length);
    if (lastW) {
      mix(`${lastW.wk}:${lastW.pYds || 0}:${lastW.rYds || 0}:${lastW.rec || 0}:${lastW.recYds || 0}:${lastW.tkl || 0}:${lastW.sck || 0}:${lastW.oPct || 0}:${lastW.dPct || 0}`);
    }
    if (s) {
      mix(`${s.games}:${s.passing?.yards || 0}:${s.passing?.tds || 0}:${s.rushing?.yards || 0}:${s.receiving?.receptions || 0}:${s.receiving?.yards || 0}:${s.receiving?.tds || 0}:${s.defense?.totalTackles || 0}:${s.defense?.sacks || 0}:${s.kicking?.fgMade || 0}`);
    }
  }

  const flat = appData?.scheduleMatchup?.teamStats?.flatByKey || {};
  for (const k of Object.keys(flat).sort()) {
    mix(`${k}=${flat[k]?.displayValue ?? ''}:${flat[k]?.rank ?? ''}`);
  }
  const pr = appData?.scheduleMatchup?.powerRankings;
  if (pr) {
    mix(`pr:${pr.consensusRank ?? ''}:${(pr.sources || []).length}:${pr.weekLabel || ''}`);
  }
  return (h >>> 0).toString(16);
}
