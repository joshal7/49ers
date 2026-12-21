/**
 * Impact-Weighted Roster Health Trend & 32-Team NFL Benchmark Engine
 *
 * Pure deterministic module shared between:
 *  - Browser UI (`src/components/uxVisuals.js` -> Health tab trend chart & drivers)
 *  - 32-Team Data Pipeline (`scripts/lib/leaguePlayoffPipeline.mjs` -> `health.json.leagueHealthBenchmark`)
 *
 * Weights offensive & defensive players by positional value (QB1 ~12-15% of team total),
 * starter role / snap share, and multi-year contract stature — excluding practice-squad
 * players, backup QBs, specialists, and low-snap camp-body IR attrition.
 */

import { normalizeAnyTeamAbbr } from '../config/teamRegistry.js';

const SPECIALIST_POSITIONS = new Set(['K', 'P', 'LS', 'PK']);

const POSITION_IMPACT_WEIGHTS = {
  QB: 4.8,
  OT: 1.55,
  DE: 1.55,
  EDGE: 1.55,
  OLB: 1.35,
  CB: 1.45,
  WR: 1.45,
  RB: 1.25,
  LB: 1.25,
  ILB: 1.25,
  MLB: 1.25,
  DT: 1.2,
  S: 1.2,
  FS: 1.2,
  SS: 1.2,
  TE: 1.2,
  NT: 1.15,
  C: 1.15,
  G: 1.1,
  OG: 1.1,
  OL: 1.1,
  FB: 0.7
};

export const DEFAULT_NFL_HEALTH_AVG = 83.0;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function round1(v) {
  return Math.round(Number(v || 0) * 10) / 10;
}

function compactPlayerLabel(player) {
  const short = String(player?.shortName || '').trim();
  if (short) return short;
  const full = String(player?.name || '').trim();
  if (!full) return 'Player';
  const parts = full.split(/\s+/);
  if (parts.length < 2) return full;
  return `${parts[0][0]}. ${parts.slice(1).join(' ')}`;
}

function buildDepthRankMap(depthChart) {
  const map = new Map();
  const units = Array.isArray(depthChart?.units) ? depthChart.units : [];
  for (const unit of units) {
    const uName = String(unit?.unitName || unit?.id || '').toLowerCase();
    if (uName.includes('special')) continue;
    for (const row of Array.isArray(unit?.rows) ? unit.rows : []) {
      const slotKey = String(row?.slotKey || '').toLowerCase();
      for (const node of Array.isArray(row?.baselineChain) ? row.baselineChain : []) {
        const pid = String(node?.playerId ?? '');
        const rk = Number(node?.baselineRank || 99);
        if (!pid) continue;
        const prev = map.get(pid);
        if (!prev || rk < prev.rank) {
          map.set(pid, { rank: rk, slotKey });
        }
      }
    }
  }
  return map;
}

export function getPlayerEffectiveApyMillions(player) {
  const byYear = player?.contractsByYear && typeof player.contractsByYear === 'object'
    ? Object.values(player.contractsByYear)
    : [];
  const positiveCaps = byYear
    .map(c => Number(c?.capNumber ?? c?.capHit ?? 0))
    .filter(v => Number.isFinite(v) && v > 0);
  if (positiveCaps.length > 0) {
    const avg = positiveCaps.reduce((sum, v) => sum + v, 0) / positiveCaps.length;
    return avg / 1e6;
  }
  const cap2026 = Number(player?.capHit2026 ?? player?.contract?.cap2026 ?? 0);
  return Number.isFinite(cap2026) && cap2026 > 0 ? cap2026 / 1e6 : 0;
}

function getTotalOffSnaps(player) {
  const log = Array.isArray(player?.weeklyLog2026) ? player.weeklyLog2026 : [];
  return log.reduce((sum, w) => sum + Number(w?.oSn || 0), 0);
}

function identifyStartingQbId(players, depthRankMap) {
  const qbs = players.filter(
    p => String(p?.position || '').toUpperCase() === 'QB' && String(p?.rosterBucket || '') !== 'practice_squad'
  );
  if (qbs.length === 0) return null;

  let qb1Id = null;
  let bestScore = -1;
  for (const q of qbs) {
    const pid = String(q?.id ?? '');
    if (!pid) continue;
    const snaps = getTotalOffSnaps(q);
    const startGames = (Array.isArray(q.weeklyLog2026) ? q.weeklyLog2026 : []).filter(
      w => Number(w?.oSn || 0) >= 15 || Number(w?.oPct || 0) >= 35
    ).length;
    const apyM = getPlayerEffectiveApyMillions(q);
    const depthRank = depthRankMap.get(pid)?.rank || 99;
    const snapFallback = Number(q.primarySnapPct || 0) * 3.5;
    const score =
      (snaps > 0 ? snaps : snapFallback) +
      startGames * 45 +
      apyM * 32 +
      (depthRank === 1 ? 180 : 0);
    if (score > bestScore) {
      bestScore = score;
      qb1Id = pid;
    }
  }
  return qb1Id;
}

/**
 * Computes the impact-weighted offense & defense contributor pool for a single team.
 */
export function computePlayerHealthImpactPool(players = [], depthChart = null) {
  const list = Array.isArray(players) ? players : [];
  const depthRankMap = buildDepthRankMap(depthChart);
  const qb1Id = identifyStartingQbId(list, depthRankMap);

  const pool = [];
  for (const p of list) {
    if (!p || p.id == null) continue;
    const bucket = String(p.rosterBucket || 'active').toLowerCase();
    if (bucket === 'practice_squad') continue;

    const pos = String(p.position || '').toUpperCase();
    if (SPECIALIST_POSITIONS.has(pos)) continue;

    const pid = String(p.id);
    const isQb1 = pid === qb1Id;
    if (pos === 'QB' && !isQb1) continue;

    const depthRank = depthRankMap.get(pid)?.rank || 99;
    const apyM = getPlayerEffectiveApyMillions(p);
    const rawSnap = clamp(Number(p.primarySnapPct || 0), 0, 100) / 100;
    const isIr = bucket === 'ir' || bucket === 'pup' || bucket === 'nfi' || bucket === 'reserve';

    let effSnap = rawSnap;
    if (effSnap === 0 && isIr) {
      if (isQb1) effSnap = 0.92;
      else if (depthRank === 1) effSnap = 0.68;
      else if (apyM >= 8) effSnap = 0.72;
      else if (apyM >= 3) effSnap = 0.45;
      else effSnap = 0;
    }

    if (effSnap < 0.25 && depthRank !== 1 && !isQb1) continue;

    const posMult = isQb1 ? POSITION_IMPACT_WEIGHTS.QB : (POSITION_IMPACT_WEIGHTS[pos] || 1.0);
    const snapCurve = Math.pow(Math.max(0.2, effSnap), 0.75);
    const depthBoost = depthRank === 1 ? 0.35 : depthRank === 2 ? 0.08 : 0;
    const roleFactor = snapCurve * 1.1 + depthBoost;
    const starMult = isQb1
      ? 1.08 + Math.min(0.38, Math.sqrt(Math.max(0, apyM) / 55) * 0.38)
      : 0.72 + Math.min(1.3, Math.sqrt(Math.max(0, apyM) / 26) * 1.1);

    const weight = +(posMult * roleFactor * starMult).toFixed(3);
    if (weight < 0.35) continue;

    pool.push({
      player: p,
      pid,
      name: p.name || 'Player',
      shortName: compactPlayerLabel(p),
      pos,
      weight,
      isQb1,
      depthRank,
      apyM: round1(apyM),
      effSnap: round1(effSnap * 100),
      isIr
    });
  }

  // Fallback for synthetic/minimal test fixtures where no player has depth/contract/snap>=25%
  if (pool.length < 4 && list.length > 0) {
    for (const p of list) {
      if (!p || p.id == null) continue;
      const bucket = String(p.rosterBucket || 'active').toLowerCase();
      if (bucket === 'practice_squad') continue;
      const pid = String(p.id);
      if (pool.some(x => x.pid === pid)) continue;
      if ((Number(p.primarySnapPct || 0) > 0) || bucket === 'ir') {
        const pos = String(p.position || '').toUpperCase();
        const isQb1 = pid === qb1Id;
        pool.push({
          player: p,
          pid,
          name: p.name || 'Player',
          shortName: compactPlayerLabel(p),
          pos,
          weight: isQb1 ? 4.5 : 1.0,
          isQb1,
          depthRank: 99,
          apyM: 0,
          effSnap: Number(p.primarySnapPct || 50),
          isIr: bucket === 'ir'
        });
      }
    }
  }

  const totalWeight = pool.reduce((sum, x) => sum + x.weight, 0) || 1;
  for (const item of pool) {
    item.sharePct = round1((item.weight / totalWeight) * 100);
  }
  pool.sort((a, b) => b.weight - a.weight);

  const qb1Entry = pool.find(x => x.isQb1) || null;
  return {
    pool,
    totalWeight,
    qb1Id,
    qb1SharePct: qb1Entry ? qb1Entry.sharePct : 0
  };
}

function evaluateCompletedWeekAvailability(item, wk) {
  const p = item.player;
  const log26 = Array.isArray(p?.weeklyLog2026) ? p.weeklyLog2026 : [];
  const legacySnaps = Array.isArray(p?.weeklySnaps) ? p.weeklySnaps : [];
  const row =
    log26.find(s => Number(s?.wk ?? s?.week) === wk) ||
    legacySnaps.find(s => Number(s?.week ?? s?.wk) === wk);
  if (!row) return { played: false, avail: 0 };

  const offDefSn = Number(row.oSn || 0) + Number(row.dSn || 0);
  const offDefPct = Math.max(
    Number(row.oPct || 0),
    Number(row.dPct || 0),
    Number(row.offPct || 0),
    Number(row.defPct || 0),
    Number(row.snapPct || 0),
    Number(row.pct || 0)
  );
  const anySnap = offDefSn + Number(row.sSn || 0) + offDefPct + Number(row.sPct || 0);
  if (anySnap <= 0) return { played: false, avail: 0 };

  if (offDefPct > 0) {
    const basePct = Math.max(25, Number(p.primarySnapPct || 50));
    const avail =
      offDefPct >= basePct * 0.45 || offDefPct >= 25
        ? 1.0
        : clamp(offDefPct / (basePct * 0.65), 0.35, 1.0);
    return { played: true, avail };
  }
  return { played: true, avail: 1.0 };
}

export function classifyHealthVsLeagueTier(vsNflAvg) {
  const diff = Number(vsNflAvg || 0);
  if (diff >= 3.5) {
    return { key: 'healthy', label: 'Healthier than NFL avg', shortLabel: 'Above NFL avg', tone: 'emerald' };
  }
  if (diff >= -2.5) {
    return { key: 'average', label: 'Near NFL avg', shortLabel: 'Near NFL avg', tone: 'gold' };
  }
  if (diff >= -6.5) {
    return { key: 'banged_up', label: 'Banged up vs NFL avg', shortLabel: 'Below NFL avg', tone: 'amber' };
  }
  return { key: 'depleted', label: 'Heavily depleted vs NFL', shortLabel: 'Well below NFL avg', tone: 'crimson' };
}

export function computeTightHealthYAxisBounds(values = []) {
  const finite = values.filter(v => Number.isFinite(Number(v))).map(Number);
  if (finite.length === 0) return { yMin: 60, yMid: 80, yMax: 100 };

  const rawMin = Math.min(...finite);
  const rawMax = Math.max(...finite);
  const rawSpan = rawMax - rawMin;
  const pad = Math.max(2, Math.ceil(rawSpan * 0.18));

  let yMin = Math.max(0, Math.floor((rawMin - pad) / 2) * 2);
  let yMax = Math.min(100, Math.ceil((rawMax + pad) / 2) * 2);

  const MIN_SPAN = 12;
  if (yMax - yMin < MIN_SPAN) {
    const deficit = MIN_SPAN - (yMax - yMin);
    const addTop = Math.min(100 - yMax, Math.ceil(deficit / 2));
    yMax += addTop;
    const rem = MIN_SPAN - (yMax - yMin);
    yMin = Math.max(0, yMin - rem);
    if (yMax - yMin < MIN_SPAN) {
      yMax = Math.min(100, yMin + MIN_SPAN);
    }
  }

  const yMid = Math.round((yMin + yMax) / 2);
  return { yMin, yMid, yMax };
}

/**
 * Builds the complete impact-weighted weekly health trend model for a team,
 * correlated against the 32-team NFL league benchmark when available.
 */
export function buildWeeklyImpactHealthModel(appData = null, { teamAbbr = null } = {}) {
  const schedule = Array.isArray(appData?.scheduleMatchup?.schedule) ? appData.scheduleMatchup.schedule : [];
  const players = Array.isArray(appData?.roster?.players) ? appData.roster.players : [];
  const depthChart = appData?.depthChart || null;
  const health = appData?.health || {};

  const { pool, totalWeight, qb1SharePct } = computePlayerHealthImpactPool(players, depthChart);
  if (pool.length === 0) {
    return {
      series: [],
      latest: null,
      prev: null,
      deltaVsPrev: 0,
      nflAvgCurrent: DEFAULT_NFL_HEALTH_AVG,
      vsNflAvg: 0,
      leagueRank: null,
      leagueSize: 0,
      statusTier: classifyHealthVsLeagueTier(0),
      currentDrags: [],
      yMin: 60,
      yMid: 80,
      yMax: 100,
      poolSize: 0,
      qb1SharePct: 0,
      hasLeagueBenchmark: false
    };
  }

  const completedReg = schedule
    .filter(g => g && g.seasonType === 'REG' && g.completed && !g.isByeWeek && Number(g.week) > 0)
    .sort((a, b) => Number(a.week) - Number(b.week));

  const series = [];
  for (const g of completedReg) {
    const wk = Number(g.week);
    let availW = 0;
    let playedCount = 0;
    const missed = [];

    for (const item of pool) {
      const { played, avail } = evaluateCompletedWeekAvailability(item, wk);
      if (played) playedCount += 1;
      availW += item.weight * avail;
      if (avail < 0.5) {
        missed.push({ shortName: item.shortName, pos: item.pos, lostPts: round1(((1 - avail) * item.weight / totalWeight) * 100) });
      }
    }

    if (playedCount >= Math.min(6, Math.max(2, Math.floor(pool.length * 0.2)))) {
      missed.sort((a, b) => b.lostPts - a.lostPts);
      const score = clamp(round1((availW / totalWeight) * 100), 20, 100);
      series.push({
        wk,
        label: `W${wk}`,
        score,
        opp: g.opponent?.abbr || '',
        res: g.result || '',
        missedTop: missed.slice(0, 3)
      });
    }
  }

  // Current week projected availability on the EXACT same impact-weighted denominator
  const prById = new Map(
    (Array.isArray(health.practiceReport) ? health.practiceReport : [])
      .filter(p => p?.playerId != null)
      .map(p => [String(p.playerId), p])
  );
  const curWk = Number(health.week || appData?.meta?.currentWeek || (series[series.length - 1]?.wk || 0) + 1);

  let curAvailW = 0;
  const currentDrags = [];
  for (const item of pool) {
    let avail = 1.0;
    let statusTag = '';
    if (item.isIr) {
      const pct = clamp(Number(item.player?.health?.playProbabilityPct ?? 0), 0, 100);
      avail = pct / 100;
      statusTag = pct > 0 ? `IR ${Math.round(pct)}%` : 'IR';
    } else {
      const prRow = prById.get(item.pid);
      if (prRow) {
        const pct = clamp(Number(prRow.playProbabilityPct ?? 100), 0, 100);
        avail = pct / 100;
        statusTag = pct === 0 ? 'Out' : `${Math.round(pct)}%`;
      } else {
        const pStatus = String(item.player?.health?.status || '').toLowerCase();
        if (/\b(out|doubtful|questionable|suspended|ir|pup|nfi)\b/.test(pStatus)) {
          const pct = clamp(Number(item.player?.health?.playProbabilityPct ?? 100), 0, 100);
          avail = pct / 100;
          statusTag = pct === 0 ? 'Out' : `${Math.round(pct)}%`;
        }
      }
    }
    curAvailW += item.weight * avail;
    const lostPts = round1(((1 - avail) * item.weight / totalWeight) * 100);
    if (lostPts >= 0.4 && statusTag) {
      currentDrags.push({
        playerId: item.pid,
        name: item.name,
        shortName: item.shortName,
        pos: item.pos,
        statusTag,
        playPct: Math.round(avail * 100),
        lostPts
      });
    }
  }
  currentDrags.sort((a, b) => b.lostPts - a.lostPts);
  const curScore = clamp(round1((curAvailW / totalWeight) * 100), 20, 100);

  const curEntry = {
    wk: curWk,
    label: `W${curWk}`,
    score: curScore,
    isCurrent: true,
    missedTop: currentDrags.slice(0, 3).map(d => ({
      shortName: d.shortName,
      pos: d.pos,
      statusTag: d.statusTag,
      lostPts: d.lostPts
    }))
  };

  if (series.length === 0 || series[series.length - 1].wk < curWk) {
    series.push(curEntry);
  } else {
    series[series.length - 1] = {
      ...series[series.length - 1],
      ...curEntry
    };
  }

  const trimmed = series.slice(-10);

  // Correlate each plotted week against the 32-team NFL league benchmark
  const bench = health?.leagueHealthBenchmark || null;
  const avgByWeek = bench?.leagueAvgByWeek && typeof bench.leagueAvgByWeek === 'object' ? bench.leagueAvgByWeek : {};
  const fallbackAvg = Number.isFinite(Number(bench?.leagueAvgOverall))
    ? Number(bench.leagueAvgOverall)
    : DEFAULT_NFL_HEALTH_AVG;
  const currentBenchAvg = Number.isFinite(Number(bench?.leagueAvgCurrent))
    ? Number(bench.leagueAvgCurrent)
    : fallbackAvg;

  for (const pt of trimmed) {
    const wkKey = String(pt.wk);
    const exactWkAvg = Number(avgByWeek[wkKey]);
    const nflAvg = Number.isFinite(exactWkAvg)
      ? round1(exactWkAvg)
      : pt.isCurrent
        ? round1(currentBenchAvg)
        : round1(fallbackAvg);
    pt.nflAvg = nflAvg;
    pt.vsNflAvg = round1(pt.score - nflAvg);
  }

  const latest = trimmed[trimmed.length - 1] || null;
  const prev = trimmed.length >= 2 ? trimmed[trimmed.length - 2] : null;
  const deltaVsPrev = latest && prev ? round1(latest.score - prev.score) : 0;

  // Live-reconciled 1-32 NFL Rank (substituting this team's live score into the 32-team distribution)
  let leagueRank = null;
  let leagueSize = 0;
  let nflAvgCurrent = latest ? latest.nflAvg : currentBenchAvg;
  const teamScoresMap =
    bench?.teamScoresCurrent && typeof bench.teamScoresCurrent === 'object'
      ? { ...bench.teamScoresCurrent }
      : null;

  if (teamScoresMap && latest) {
    const abbrKey = String(teamAbbr || appData?.meta?.teamAbbr || '').trim().toUpperCase();
    const entries = Object.entries(teamScoresMap).filter(([, v]) => Number.isFinite(Number(v)));
    if (entries.length >= 16) {
      if (abbrKey) {
        teamScoresMap[abbrKey] = latest.score;
      }
      const allScores = Object.entries(teamScoresMap)
        .filter(([, v]) => Number.isFinite(Number(v)))
        .map(([k, v]) => ({ abbr: k, score: Number(v) }));
      leagueSize = allScores.length;
      const liveMean = allScores.reduce((s, x) => s + x.score, 0) / leagueSize;
      nflAvgCurrent = round1(liveMean);
      latest.nflAvg = nflAvgCurrent;
      latest.vsNflAvg = round1(latest.score - nflAvgCurrent);

      // Rank 1 = healthiest; count how many teams strictly exceed this team's score
      const betterCount = allScores.filter(x => x.abbr !== abbrKey && x.score > latest.score + 0.04).length;
      leagueRank = betterCount + 1;
    }
  }

  const vsNflAvg = latest ? round1(latest.score - nflAvgCurrent) : 0;
  const statusTier = classifyHealthVsLeagueTier(vsNflAvg);
  const seasonAvgScore =
    series.length > 0
      ? round1(series.reduce((s, pt) => s + Number(pt.score || 0), 0) / series.length)
      : latest
        ? latest.score
        : null;

  const axisValues = [
    ...trimmed.map(s => s.score),
    ...trimmed.map(s => s.nflAvg)
  ];
  const { yMin, yMid, yMax } = computeTightHealthYAxisBounds(axisValues);

  return {
    series: trimmed,
    fullSeries: series,
    latest,
    prev,
    deltaVsPrev,
    seasonAvgScore,
    nflAvgCurrent,
    vsNflAvg,
    leagueRank,
    leagueSize,
    statusTier,
    currentDrags,
    yMin,
    yMid,
    yMax,
    poolSize: pool.length,
    qb1SharePct,
    hasLeagueBenchmark: Boolean(bench && leagueSize >= 16)
  };
}

/**
 * Aggregates the 32-team NFL league health benchmark across all teams'
 * roster, depth-chart, health, and schedule bundles.
 */
export function computeAll32LeagueHealthBenchmarks(teamBundles = [], { seasonYear = 2026 } = {}) {
  const byWeek = new Map();
  const teamScoresCurrent = {};
  const teamScoresSeasonAvg = {};
  const allHistoricalScores = [];
  let maxCurrentWeek = 0;

  for (const bundle of Array.isArray(teamBundles) ? teamBundles : []) {
    const abbr = String(bundle?.abbr || '').trim().toUpperCase();
    if (!abbr) continue;
    const model = buildWeeklyImpactHealthModel(
      {
        meta: { seasonYear, teamAbbr: abbr, currentWeek: bundle?.health?.week },
        roster: bundle.roster,
        depthChart: bundle.depthChart,
        health: { ...(bundle.health || {}), leagueHealthBenchmark: null },
        scheduleMatchup: bundle.scheduleMatchup
      },
      { teamAbbr: abbr }
    );
    if (!model.latest) continue;
    teamScoresCurrent[abbr] = model.latest.score;
    if (Number(model.latest.wk) > maxCurrentWeek) {
      maxCurrentWeek = Number(model.latest.wk);
    }

    const fullPts = model.fullSeries || model.series || [];
    if (fullPts.length > 0) {
      teamScoresSeasonAvg[abbr] = round1(
        fullPts.reduce((s, pt) => s + Number(pt.score || 0), 0) / fullPts.length
      );
    }

    for (const pt of fullPts) {
      if (!byWeek.has(pt.wk)) byWeek.set(pt.wk, []);
      byWeek.get(pt.wk).push(pt.score);
      if (!pt.isCurrent) {
        allHistoricalScores.push(pt.score);
      }
    }
  }

  const leagueAvgByWeek = {};
  for (const [wk, vals] of [...byWeek.entries()].sort((a, b) => a[0] - b[0])) {
    if (vals.length >= 4) {
      leagueAvgByWeek[String(wk)] = round1(vals.reduce((s, v) => s + v, 0) / vals.length);
    }
  }

  const curVals = Object.values(teamScoresCurrent);
  const seasonAvgVals = Object.values(teamScoresSeasonAvg);
  const leagueAvgCurrent =
    curVals.length > 0 ? round1(curVals.reduce((s, v) => s + v, 0) / curVals.length) : DEFAULT_NFL_HEALTH_AVG;
  const leagueAvgOverall =
    allHistoricalScores.length > 0
      ? round1(allHistoricalScores.reduce((s, v) => s + v, 0) / allHistoricalScores.length)
      : leagueAvgCurrent;
  const leagueAvgSeasonAvg =
    seasonAvgVals.length > 0
      ? round1(seasonAvgVals.reduce((s, v) => s + v, 0) / seasonAvgVals.length)
      : leagueAvgOverall;

  return {
    seasonYear,
    currentWeek: maxCurrentWeek || null,
    teamsCount: curVals.length,
    leagueAvgCurrent,
    leagueAvgOverall,
    leagueAvgSeasonAvg,
    leagueAvgByWeek,
    teamScoresCurrent,
    teamScoresSeasonAvg
  };
}

function canonicalHealthTeamAbbr(raw = '') {
  const up = String(raw || '').trim().toUpperCase();
  if (!up) return '';
  return normalizeAnyTeamAbbr(up) || up;
}

function normHealthPlayerNameKey(name = '') {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(?:jr|sr|ii|iii|iv|v)\.?$/i, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Computes an opposing team's live Impact-Weighted Health score using the EXACT SAME
 * `buildWeeklyImpactHealthModel` engine and weights as that team's own `<team>.joshal.com` Health tab,
 * reconciling live ESPN/official opponent injuries & IR onto the opponent's roster & depth chart.
 */
export function computeOpponentImpactWeightedHealthScore({
  oppAbbr = '',
  oppHealth = null,
  oppRoster = null,
  oppDepthChart = null,
  oppHealthBundle = null,
  currentWeek = null
} = {}) {
  const abbrKey = canonicalHealthTeamAbbr(oppAbbr || oppHealth?.teamAbbr || '');
  const basePlayers = Array.isArray(oppRoster?.players) ? oppRoster.players : [];
  if (!abbrKey || basePlayers.length === 0 || !oppHealth) return null;

  const liveInjById = new Map();
  const liveInjByName = new Map();
  for (const row of Array.isArray(oppHealth.injuryReport) ? oppHealth.injuryReport : []) {
    if (!row) continue;
    const pid = String(row.playerId ?? row.id ?? '').trim();
    const nk = normHealthPlayerNameKey(row.name || '');
    if (pid) liveInjById.set(pid, row);
    if (nk) liveInjByName.set(nk, row);
  }

  const liveIrById = new Map();
  const liveIrByName = new Map();
  for (const row of Array.isArray(oppHealth.irReserve) ? oppHealth.irReserve : []) {
    if (!row) continue;
    const pid = String(row.playerId ?? row.id ?? '').trim();
    const nk = normHealthPlayerNameKey(row.name || '');
    if (pid) liveIrById.set(pid, row);
    if (nk) liveIrByName.set(nk, row);
  }

  const hasLiveInjuryOverlay =
    Boolean(oppHealth._liveHealthOverlayApplied) ||
    liveInjById.size > 0 ||
    liveInjByName.size > 0 ||
    liveIrById.size > 0 ||
    liveIrByName.size > 0;

  const patchedPlayers = basePlayers.map(p => {
    if (!p) return p;
    const pid = String(p.id ?? p.playerId ?? '').trim();
    const nk = normHealthPlayerNameKey(p.name || '');
    const injHit = (pid && liveInjById.get(pid)) || (nk && liveInjByName.get(nk)) || null;
    const irHit = (pid && liveIrById.get(pid)) || (nk && liveIrByName.get(nk)) || null;
    if (irHit && !injHit) {
      return {
        ...p,
        rosterBucket: 'ir',
        health: {
          ...(p.health || {}),
          status: 'IR',
          playProbabilityPct: 0,
          playBadgeLabel: '0% • IR'
        }
      };
    }
    if (injHit) {
      const prob = Number.isFinite(Number(injHit.playProbabilityPct))
        ? Number(injHit.playProbabilityPct)
        : Number(p.health?.playProbabilityPct ?? 75);
      return {
        ...p,
        rosterBucket: injHit.isIrReturnWindow ? 'ir' : 'active',
        health: {
          ...(p.health || {}),
          status: injHit.gameStatus || injHit.status || p.health?.status || 'Questionable',
          playProbabilityPct: prob,
          playBadgeLabel: injHit.playBadgeLabel || p.health?.playBadgeLabel || `${Math.round(prob)}%`,
          wed: injHit.wed ?? p.health?.wed ?? '-',
          thu: injHit.thu ?? p.health?.thu ?? '-',
          fri: injHit.fri ?? p.health?.fri ?? '-'
        }
      };
    }
    if (hasLiveInjuryOverlay && p.rosterBucket === 'active') {
      return {
        ...p,
        health: {
          ...(p.health || {}),
          status: 'Active',
          playProbabilityPct: 98,
          playBadgeLabel: '98% • Full Go'
        }
      };
    }
    return p;
  });

  const resolvedWeek = Number(currentWeek || oppHealthBundle?.week || 0) || null;
  const oppPracticeReport = (Array.isArray(oppHealth.injuryReport) ? oppHealth.injuryReport : []).map(r => ({
    ...r,
    playerId: r.playerId ?? r.id ?? null
  }));
  const oppIrList = Array.isArray(oppHealth.irReserve)
    ? oppHealth.irReserve
    : Array.isArray(oppHealthBundle?.irAndReserveTracker)
      ? oppHealthBundle.irAndReserveTracker
      : [];

  const model = buildWeeklyImpactHealthModel(
    {
      meta: { teamAbbr: abbrKey, currentWeek: resolvedWeek },
      roster: { players: patchedPlayers },
      depthChart: oppDepthChart || { units: [] },
      health: {
        ...(oppHealthBundle || {}),
        week: resolvedWeek || oppHealthBundle?.week || null,
        practiceReport: oppPracticeReport,
        irAndReserveTracker: oppIrList,
        leagueHealthBenchmark: null
      },
      scheduleMatchup: null
    },
    { teamAbbr: abbrKey }
  );

  if (!model?.latest || !Number.isFinite(model.latest.score) || model.poolSize <= 0) return null;
  const exact = round1(model.latest.score);
  return { exact, pct: Math.round(exact) };
}

/**
 * Single source of truth for Impact-Weighted Health (%) across the Health tab,
 * 32-Team Health Leaderboard, Matchup Opponent Health scorecard, and Home summary.
 * Guarantees exact cross-site parity (e.g. `chiefs.joshal.com` Health tab matches
 * `49ers.joshal.com` Matchup tab and Home summary, all rounded via `Math.round`).
 */
export function resolveTeamImpactWeightedHealth(
  appData,
  { teamAbbr = null, isOwnTeam = true, fallbackScore = null } = {}
) {
  const abbrKey = canonicalHealthTeamAbbr(teamAbbr || appData?.meta?.teamAbbr || '');
  const bench = appData?.health?.leagueHealthBenchmark || null;
  const scoresMap =
    bench?.teamScoresCurrent && typeof bench.teamScoresCurrent === 'object'
      ? bench.teamScoresCurrent
      : null;

  const lookupBenchScore = key => {
    if (!scoresMap || !key) return null;
    const direct = Number(scoresMap[key]);
    if (Number.isFinite(direct)) return direct;
    for (const [k, v] of Object.entries(scoresMap)) {
      if (canonicalHealthTeamAbbr(k) === key && Number.isFinite(Number(v))) {
        return Number(v);
      }
    }
    return null;
  };

  const nflAvgBase = Number.isFinite(Number(bench?.leagueAvgCurrent))
    ? Number(bench.leagueAvgCurrent)
    : Number.isFinite(Number(bench?.leagueAvgOverall))
      ? Number(bench.leagueAvgOverall)
      : DEFAULT_NFL_HEALTH_AVG;

  const computeRankFromBench = (key, scoreVal) => {
    if (!scoresMap || !Number.isFinite(scoreVal)) {
      return { leagueRank: null, leagueSize: 0, nflAvg: round1(nflAvgBase) };
    }
    const entries = Object.entries(scoresMap)
      .filter(([, v]) => Number.isFinite(Number(v)))
      .map(([k, v]) => ({ abbr: canonicalHealthTeamAbbr(k), score: Number(v) }));
    if (entries.length < 16) {
      return { leagueRank: null, leagueSize: 0, nflAvg: round1(nflAvgBase) };
    }
    const merged = entries.map(e => (key && e.abbr === key ? { ...e, score: scoreVal } : e));
    const nflAvg = round1(merged.reduce((s, e) => s + e.score, 0) / merged.length);
    const betterCount = merged.filter(e => e.abbr !== key && e.score > scoreVal + 0.04).length;
    return { leagueRank: betterCount + 1, leagueSize: merged.length, nflAvg };
  };

  if (isOwnTeam) {
    const model = buildWeeklyImpactHealthModel(appData, { teamAbbr: abbrKey || null });
    if (model?.latest && Number.isFinite(model.latest.score) && model.poolSize > 0) {
      const exact = round1(model.latest.score);
      return {
        pct: Math.round(exact),
        exact,
        nflAvg: model.nflAvgCurrent,
        vsNflAvg: model.vsNflAvg,
        leagueRank: model.leagueRank,
        leagueSize: model.leagueSize,
        statusTier: model.statusTier,
        source: 'live_impact_model'
      };
    }
  } else {
    const um = appData?.scheduleMatchup?.upcomingMatchup || null;
    const oppHealthObj = um?.opponentHealth || null;
    const umOppKey = canonicalHealthTeamAbbr(um?.oppAbbr || oppHealthObj?.teamAbbr || '');
    const liveOppExact = Number(oppHealthObj?.impactWeightedHealthScore);
    if (abbrKey && umOppKey === abbrKey && Number.isFinite(liveOppExact) && liveOppExact > 0) {
      const exact = round1(liveOppExact);
      const { leagueRank, leagueSize, nflAvg } = computeRankFromBench(abbrKey, exact);
      const vsNflAvg = round1(exact - nflAvg);
      return {
        pct: Math.round(exact),
        exact,
        nflAvg,
        vsNflAvg,
        leagueRank,
        leagueSize,
        statusTier: classifyHealthVsLeagueTier(vsNflAvg),
        source: 'live_opponent_impact_model'
      };
    }
  }

  const benchExact = lookupBenchScore(abbrKey);
  if (benchExact !== null) {
    const exact = round1(benchExact);
    const { leagueRank, leagueSize, nflAvg } = computeRankFromBench(abbrKey, exact);
    const vsNflAvg = round1(exact - nflAvg);
    return {
      pct: Math.round(exact),
      exact,
      nflAvg,
      vsNflAvg,
      leagueRank,
      leagueSize,
      statusTier: classifyHealthVsLeagueTier(vsNflAvg),
      source: 'league_benchmark'
    };
  }

  const fb = Number.isFinite(Number(fallbackScore)) ? clamp(round1(Number(fallbackScore)), 0, 100) : null;
  if (fb !== null) {
    const vsNflAvg = round1(fb - nflAvgBase);
    return {
      pct: Math.round(fb),
      exact: fb,
      nflAvg: round1(nflAvgBase),
      vsNflAvg,
      leagueRank: null,
      leagueSize: 0,
      statusTier: classifyHealthVsLeagueTier(vsNflAvg),
      source: 'fallback'
    };
  }

  return {
    pct: 0,
    exact: 0,
    nflAvg: round1(nflAvgBase),
    vsNflAvg: 0,
    leagueRank: null,
    leagueSize: 0,
    statusTier: classifyHealthVsLeagueTier(0),
    source: 'empty'
  };
}
