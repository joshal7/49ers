/**
 * IR Return Likelihood & Expected-Return Ranking Engine (Isomorphic — Browser + Edge Worker + Node Pipeline)
 *
 * Ranks Injured Reserve / Reserve-PUP players by WHEN they are most likely to return, combining:
 *   1. Hard NFL CBA Eligibility & Window State (21-day open window, 4-game minimum, max 2 returns/player,
 *      remaining regular-season + postseason IR return slots, Reserve/PUP slot exemption, elimination cutoff).
 *   2. Repeatable Deterministic Quantitative Model (0ms, zero brittle prose regexes):
 *      - Player Roster Value / Role Importance (2026 snap share & games played, prior-season baseline,
 *        2026 cap commitment, draft capital, positional scarcity + same-position season-ending IR attrition).
 *      - Eligibility Timing & Staleness Decay (weeks elapsed past 4-game eligibility without opening a
 *        21-day practice window strongly discounts uncertain long-term stashes).
 *      - Team Slot Scarcity & Postseason Contention (remaining IR return designations vs. competing candidates).
 *   3. Sporadic, Content-Hash-Cached Gemini Flash-Lite Structured Outlook (Pool 2 `lite`, `temperature: 0.0`):
 *      - Runs ONLY when a team's return-eligible IR list, beat notes, eligibility weeks, or slot count change.
 *      - Outputs strictly schema-validated `windowStage`, `estimatedReturnWeek` (clamped to legal CBA bounds),
 *        `returnSlotProbabilityPct`, and concise `shortRationale`.
 *      - Anchored-blended with Layer 1 so outputs stay repeatable, consistent, and 100% CBA-compliant.
 */

import { normalizeRosterNameKey, safeParseFirstJson } from './semanticTriageEngine.js';

export const IR_RETURN_OUTLOOK_SCHEMA_VERSION = 1;

export const ALLOWED_IR_WINDOW_STAGES = Object.freeze([
  'window_open',
  'window_imminent',
  'targeting_return',
  'uncertain_stash',
  'unlikely_to_return',
  'season_ending'
]);

export const IR_RANK_TIERS = Object.freeze({
  WINDOW_OPEN: 0,
  WINDOW_IMMINENT: 1,
  ACTIVE_RETURN_CANDIDATE: 2,
  UNCERTAIN_OR_STASHED: 3,
  SEASON_ENDING: 4
});

const POS_IMPORTANCE_WEIGHT = Object.freeze({
  QB: 1.0,
  OT: 0.84,
  LT: 0.86,
  RT: 0.82,
  DE: 0.84,
  EDGE: 0.84,
  CB: 0.82,
  WR: 0.78,
  DT: 0.74,
  NT: 0.72,
  DL: 0.74,
  S: 0.74,
  FS: 0.74,
  SS: 0.74,
  DB: 0.74,
  LB: 0.72,
  ILB: 0.72,
  MLB: 0.72,
  OLB: 0.74,
  TE: 0.70,
  G: 0.70,
  OG: 0.70,
  C: 0.72,
  OL: 0.70,
  RB: 0.62,
  K: 0.56,
  PK: 0.56,
  P: 0.50,
  FB: 0.44,
  LS: 0.42
});

const POS_GROUP_MAP = Object.freeze({
  QB: 'QB',
  RB: 'RB',
  FB: 'RB',
  WR: 'WR',
  TE: 'TE',
  OT: 'OL',
  LT: 'OL',
  RT: 'OL',
  G: 'OL',
  OG: 'OL',
  LG: 'OL',
  RG: 'OL',
  C: 'OL',
  OL: 'OL',
  DT: 'DT',
  NT: 'DT',
  DE: 'EDGE',
  EDGE: 'EDGE',
  DL: 'DT',
  LB: 'LB',
  ILB: 'LB',
  MLB: 'LB',
  OLB: 'LB',
  CB: 'CB',
  NB: 'CB',
  DB: 'CB',
  S: 'S',
  FS: 'S',
  SS: 'S',
  K: 'ST',
  PK: 'ST',
  P: 'ST',
  LS: 'ST'
});

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function isPupReserveEntry(entry = {}) {
  const statusStr = String(entry?.status || entry?.rosterStatus || '').toLowerCase();
  const badgeStr = String(entry?.playBadgeLabel || '').toLowerCase();
  return (
    statusStr.includes('pup') ||
    statusStr.includes('physically unable') ||
    badgeStr.includes('pup')
  );
}

export function isSeasonEndingIrEntry(entry = {}) {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.isSeasonEnding) return true;
  const proj = String(entry.projectedReturnWeek || '').trim().toLowerCase();
  if (proj.startsWith('out for season') || proj.startsWith('out for the ') || proj.includes('21d expired')) {
    return true;
  }
  const st = String(entry.status || '').trim().toLowerCase();
  if (st.includes('season-ending')) return true;
  return false;
}

/**
 * Extracts a structured target week number from `projectedReturnWeek` when present
 * (e.g., `"Est. Week 16 (Dec 27)"` -> `16`, `"Est. Week 16–17 (Window Expected)"` -> `16`,
 * `"Wild Card"` -> `19`, `"Divisional"` -> `20`). Purely structured format parsing, never prose guessing.
 */
export function parseStructuredProjectedWeek(projectedReturnWeek = '') {
  if (typeof projectedReturnWeek === 'number' && Number.isFinite(projectedReturnWeek)) {
    return clamp(Math.round(projectedReturnWeek), 1, 22);
  }
  const raw = String(projectedReturnWeek || '').trim();
  if (!raw) return null;
  const wkMatch = raw.match(/\bWeek\s*(\d{1,2})\b/i);
  if (wkMatch) return clamp(Number(wkMatch[1]), 1, 22);
  if (/\bwild\s*card\b/i.test(raw)) return 19;
  if (/\bdivisional\b/i.test(raw)) return 20;
  if (/\b(?:conf(?:erence)?|afc|nfc)\s*champ/i.test(raw)) return 21;
  if (/\bsuper\s*bowl\b/i.test(raw)) return 22;
  if (/\bplayoffs?|postseason\b/i.test(raw)) return 19;
  return null;
}

/**
 * Parses structured draft round from `draftInfo` (e.g., `"2026 • Rd 2, Pick #33"` -> `{ year: 2026, round: 2, pick: 33 }`).
 */
function parseStructuredDraftInfo(draftInfo = '') {
  const raw = String(draftInfo || '').trim();
  if (!raw || /undrafted|udfa|cfa/i.test(raw)) {
    return { year: null, round: null, pick: null };
  }
  const yearMatch = raw.match(/\b(20\d{2})\b/);
  const rdMatch = raw.match(/\bRd\.?\s*(\d)\b/i);
  const pickMatch = raw.match(/#(\d{1,3})\b/);
  return {
    year: yearMatch ? Number(yearMatch[1]) : null,
    round: rdMatch ? Number(rdMatch[1]) : null,
    pick: pickMatch ? Number(pickMatch[1]) : null
  };
}

/**
 * Builds a lookup map of roster player records by `id` and normalized name, plus counts of
 * same-position Season-Ending IR losses so positional attrition boosts return-slot urgency.
 */
function buildRosterContextIndex(rosterPlayers = [], irEntries = []) {
  const byId = new Map();
  const byNameKey = new Map();
  const seIrLossesByPosGroup = new Map();
  const countedLossKeys = new Set();

  for (const p of Array.isArray(rosterPlayers) ? rosterPlayers : []) {
    if (!p || typeof p !== 'object') continue;
    const id = String(p.id || p.playerId || '').trim();
    const key = normalizeRosterNameKey(p.name || p.fullName || '');
    if (id) byId.set(id, p);
    if (key) byNameKey.set(key, p);
    if (p.rosterBucket === 'ir' && p.health?.isSeasonEnding) {
      const posGroup = POS_GROUP_MAP[String(p.position || '').toUpperCase()] || '';
      const lossKey = id || key;
      if (posGroup && lossKey && !countedLossKeys.has(lossKey)) {
        countedLossKeys.add(lossKey);
        seIrLossesByPosGroup.set(posGroup, (seIrLossesByPosGroup.get(posGroup) || 0) + 1);
      }
    }
  }

  for (const ir of Array.isArray(irEntries) ? irEntries : []) {
    if (!ir || !isSeasonEndingIrEntry(ir)) continue;
    const id = String(ir.playerId || ir.id || '').trim();
    const key = normalizeRosterNameKey(ir.name || '');
    const lossKey = id || key;
    const posGroup = POS_GROUP_MAP[String(ir.position || '').toUpperCase()] || '';
    if (posGroup && lossKey && !countedLossKeys.has(lossKey)) {
      countedLossKeys.add(lossKey);
      seIrLossesByPosGroup.set(posGroup, (seIrLossesByPosGroup.get(posGroup) || 0) + 1);
    }
  }

  return { byId, byNameKey, seIrLossesByPosGroup };
}

/**
 * Counts how many times a player has ALREADY returned from IR this season via `health.irReturnHistory`.
 * NFL CBA allows a player to be designated to return at most TWICE in a single season.
 */
function buildPriorIrReturnCounts(irReturnHistory = []) {
  const byId = new Map();
  const byNameKey = new Map();
  for (const ev of Array.isArray(irReturnHistory) ? irReturnHistory : []) {
    if (!ev || typeof ev !== 'object') continue;
    if (String(ev.list || '').toUpperCase() === 'PUP') continue;
    const id = String(ev.playerId || '').trim();
    const key = normalizeRosterNameKey(ev.player || ev.name || '');
    if (id) byId.set(id, (byId.get(id) || 0) + 1);
    if (key) byNameKey.set(key, (byNameKey.get(key) || 0) + 1);
  }
  return { byId, byNameKey };
}

/**
 * Computes a repeatable, structured `[0.0 .. 1.0]` Player Importance / Return-Slot Value score
 * using ONLY numeric & categorical roster fields (snap share, games played, prior-year baseline,
 * 2026 cap hit, draft capital, positional weight, and same-position season-ending IR attrition).
 */
export function computeIrPlayerImportanceScore(entry = {}, rosterPlayer = null, seIrLossesByPosGroup = null, seasonYear = 2026) {
  const posUpper = String(entry?.position || rosterPlayer?.position || '').toUpperCase();
  const posGroup = POS_GROUP_MAP[posUpper] || '';

  // 1. Current-season usage (45%): primarySnapPct + gamesLogged
  const snapPct2026 = Number(rosterPlayer?.primarySnapPct ?? rosterPlayer?.snapSummary?.offenseSnapPct ?? rosterPlayer?.snapSummary?.defenseSnapPct ?? 0) || 0;
  const games2026 = Number(rosterPlayer?.snapSummary?.gamesLogged ?? rosterPlayer?.stats2026?.games ?? rosterPlayer?.weeklyLog2026?.length ?? 0) || 0;
  let usageScore = 0;
  if (snapPct2026 > 0 || games2026 > 0) {
    const snapNorm = clamp(snapPct2026 / 75, 0, 1);
    const gamesFactor = games2026 >= 4 ? 1.0 : games2026 >= 2 ? 0.85 : 0.72;
    usageScore = snapNorm * gamesFactor;
  } else {
    // Injured before Week 1 (0 snaps in 2026): fall back at a discount to prior-season production so
    // established veterans/rotational starters still separate cleanly from depth/camp bodies.
    const priorSeasons = Array.isArray(rosterPlayer?.careerSeasons) ? rosterPlayer.careerSeasons : [];
    const lastPrior = priorSeasons.find(s => Number(s?.season || 0) === seasonYear - 1) || priorSeasons[0] || null;
    const priorGames = Number(lastPrior?.games || 0);
    if (priorGames > 0) {
      const priorPlayScore = clamp(priorGames / 17, 0, 1);
      // Slight bump for proven tackles/sacks/receptions/yards in prior season
      const defImpact = Number(lastPrior?.defense?.sacks || 0) * 0.08 + Number(lastPrior?.defense?.totalTackles || 0) * 0.005;
      const offImpact = Number(lastPrior?.receiving?.yards || 0) / 1200 + Number(lastPrior?.rushing?.yards || 0) / 1200 + Number(lastPrior?.passing?.yards || 0) / 4000;
      usageScore = clamp((priorPlayScore * 0.45 + clamp(defImpact + offImpact, 0, 0.35)) * 0.7, 0, 0.58);
    }
  }

  // 2. Contract / Cap Commitment (20%): log-scaled 2026 cap hit
  const capHit = Number(rosterPlayer?.capHit2026 ?? entry?.capHit2026 ?? 0) || 0;
  const capScore =
    capHit > 0
      ? clamp((Math.log10(Math.max(capHit, 500_000)) - Math.log10(500_000)) / (Math.log10(25_000_000) - Math.log10(500_000)), 0.05, 1.0)
      : 0.25;

  // 3. Draft Capital & Rookie/Young Upside (15%)
  const draft = parseStructuredDraftInfo(rosterPlayer?.draftInfo || entry?.draftInfo || '');
  let draftScore = 0.2;
  if (draft.round === 1) draftScore = 0.95;
  else if (draft.round === 2) draftScore = 0.80;
  else if (draft.round === 3) draftScore = 0.62;
  else if (draft.round === 4) draftScore = 0.46;
  else if (draft.round === 5) draftScore = 0.34;
  else if (draft.round >= 6) draftScore = 0.24;
  // Fresh rookie/2nd-year investment gets a modest upside boost; aging vets rely on usage & cap
  if (draft.year && seasonYear - draft.year <= 1 && draft.round && draft.round <= 3) {
    draftScore = clamp(draftScore + 0.12, 0, 1);
  } else if (draft.year && seasonYear - draft.year >= 5) {
    draftScore *= 0.65;
  }

  // 4. Positional Scarcity + Same-Position Season-Ending IR Attrition (20%)
  const basePos = POS_IMPORTANCE_WEIGHT[posUpper] ?? 0.65;
  const samePosSeLosses = posGroup && seIrLossesByPosGroup instanceof Map ? seIrLossesByPosGroup.get(posGroup) || 0 : 0;
  const attritionBoost = clamp(samePosSeLosses * 0.12, 0, 0.24);
  const posScore = clamp(basePos + attritionBoost, 0, 1);

  const composite = usageScore * 0.45 + capScore * 0.20 + draftScore * 0.15 + posScore * 0.20;
  return Number(clamp(composite, 0.05, 1.0).toFixed(3));
}

/**
 * Deterministic staleness multiplier based on how many weeks have elapsed PAST a player's
 * 4-game IR minimum eligibility without the team opening their 21-day practice window.
 * Empirically, active IR return candidates open their window within 0–2 weeks of eligibility;
 * players sitting eligible for 6–12+ weeks without a window opening rarely receive a scarce slot.
 */
export function computeEligibilityStalenessFactor(weeksPastEligibility = 0) {
  const w = Math.max(0, Number(weeksPastEligibility || 0));
  if (w <= 0) return 1.0;
  if (w === 1) return 0.94;
  if (w === 2) return 0.82;
  if (w === 3) return 0.62;
  if (w === 4) return 0.48;
  if (w <= 6) return 0.36;
  if (w <= 9) return 0.26;
  return 0.18;
}

/**
 * Formats an expected week integer (`1..22`) into a concise NFL label (`Wk 18`, `Wild Card`, `Divisional`, etc.).
 */
export function formatIrExpectedWeekLabel(weekNum = null) {
  const w = Number(weekNum || 0);
  if (!Number.isFinite(w) || w <= 0) return 'TBD';
  if (w <= 18) return `Wk ${w}`;
  if (w === 19) return 'Wild Card';
  if (w === 20) return 'Divisional';
  if (w === 21) return 'Conf. Champ';
  return 'Super Bowl';
}

/**
 * Layer 1 Deterministic Evaluation for a single IR/PUP entry (0ms, zero prose regex!).
 */
function evaluateDeterministicIrCandidate(
  entry = {},
  {
    currentWeek = 1,
    seasonYear = 2026,
    remainingRegularSlots = 8,
    remainingCombinedSlots = 10,
    isEliminated = false,
    isInPostseason = false,
    rosterPlayer = null,
    seIrLossesByPosGroup = null,
    priorIrReturnsCount = 0
  } = {}
) {
  const curWk = Math.max(1, Number(currentWeek || 1));
  const isPup = isPupReserveEntry(entry);
  const consumesIrReturnSlot = !isPup;
  const isSeasonEnding = isSeasonEndingIrEntry(entry);
  const isSuspended = String(entry?.status || '').toLowerCase().includes('suspended');
  const importance = computeIrPlayerImportanceScore(entry, rosterPlayer, seIrLossesByPosGroup, seasonYear);

  if (isSeasonEnding) {
    return {
      tier: IR_RANK_TIERS.SEASON_ENDING,
      windowStage: 'season_ending',
      expectedReturnWeek: null,
      returnSlotProbabilityPct: 0,
      playerImportance: importance,
      weeksPastEligibility: 0,
      consumesIrReturnSlot,
      cbaIneligibleReason: 'Season-ending IR',
      shortRationale: `Out for ${seasonYear} season`
    };
  }

  // Suspended players have deterministic return dates and do not consume IR return slots
  if (isSuspended) {
    const eligWk = Number(entry.earliestEligibleWeek || parseStructuredProjectedWeek(entry.projectedReturnWeek) || curWk + 1);
    return {
      tier: IR_RANK_TIERS.ACTIVE_RETURN_CANDIDATE,
      windowStage: 'targeting_return',
      expectedReturnWeek: clamp(eligWk, curWk, 22),
      returnSlotProbabilityPct: 90,
      playerImportance: importance,
      weeksPastEligibility: 0,
      consumesIrReturnSlot: false,
      cbaIneligibleReason: null,
      shortRationale: `Eligible ${formatIrExpectedWeekLabel(eligWk)} (Reserve/Suspended)`
    };
  }

  const rawEligWk = Number(entry.earliestEligibleWeek || 0) || null;
  // NFL CBA rule: Reserve/PUP can ONLY originate from preseason/training camp (never midseason),
  // so a Reserve/PUP player is eligible after 4 team games (typically Week 5, or Week 6 if early bye).
  const eligWk = isPup && rawEligWk !== null && rawEligWk > 6 ? 5 : rawEligWk;
  const structuredProjWk = parseStructuredProjectedWeek(entry.projectedReturnWeek);
  const weeksPastEligibility = eligWk !== null ? Math.max(0, curWk - eligWk) : 0;

  // 1. Open 21-Day Practice Window: Team has ALREADY used the designation!
  if (entry.isPracticeWindowOpen) {
    const targetWk = structuredProjWk && structuredProjWk >= curWk ? structuredProjWk : curWk;
    const playPct = Number(entry.playProbabilityPct || 0);
    const slotProb = clamp(Math.round(Math.max(82, playPct > 0 ? Math.min(99, playPct + 18) : 88)), 80, 99);
    return {
      tier: IR_RANK_TIERS.WINDOW_OPEN,
      windowStage: 'window_open',
      expectedReturnWeek: clamp(targetWk, curWk, 22),
      returnSlotProbabilityPct: slotProb,
      playerImportance: importance,
      weeksPastEligibility,
      consumesIrReturnSlot,
      cbaIneligibleReason: null,
      shortRationale: '21-day practice window open'
    };
  }

  // 2. Hard NFL CBA Guards (never overridden)
  const effectiveAvailableSlots = isInPostseason || !isEliminated
    ? Math.max(0, isEliminated ? remainingRegularSlots : remainingCombinedSlots)
    : Math.max(0, remainingRegularSlots);

  if (consumesIrReturnSlot && priorIrReturnsCount >= 2) {
    return {
      tier: IR_RANK_TIERS.SEASON_ENDING,
      windowStage: 'season_ending',
      expectedReturnWeek: null,
      returnSlotProbabilityPct: 0,
      playerImportance: importance,
      weeksPastEligibility,
      consumesIrReturnSlot,
      cbaIneligibleReason: 'CBA max 2 IR returns/season reached',
      shortRationale: 'Max 2 IR returns already used'
    };
  }

  if (consumesIrReturnSlot && effectiveAvailableSlots <= 0) {
    return {
      tier: IR_RANK_TIERS.UNCERTAIN_OR_STASHED,
      windowStage: 'unlikely_to_return',
      expectedReturnWeek: null,
      returnSlotProbabilityPct: 0,
      playerImportance: importance,
      weeksPastEligibility,
      consumesIrReturnSlot,
      cbaIneligibleReason: 'No remaining IR return slots',
      shortRationale: '0 team IR return slots remaining'
    };
  }

  // 3. Expected Return Week Estimation (strictly structured, zero prose regex!)
  const hasSurgeryTag = /\(surgery\)/i.test(String(entry.injuryType || ''));
  let expectedWeek = null;
  if (entry.isPracticeWindowExpected) {
    expectedWeek = structuredProjWk && structuredProjWk >= curWk
      ? structuredProjWk
      : Math.max(curWk, eligWk || curWk);
  } else if (eligWk !== null && eligWk > curWk) {
    // Still serving mandatory 4-game IR minimum: concrete eligibility week ahead!
    const baseFromElig = eligWk + (hasSurgeryTag ? 1 : 0);
    expectedWeek = structuredProjWk && structuredProjWk >= eligWk
      ? Math.max(structuredProjWk, baseFromElig)
      : baseFromElig;
  } else if (structuredProjWk && structuredProjWk > curWk && weeksPastEligibility <= 4) {
    // Concrete future return week while still within a realistic active recovery window
    expectedWeek = Math.max(structuredProjWk, eligWk || curWk);
  } else {
    // Eligible already, no open/expected window — return timing is uncertain.
    // On an eliminated team with regular-season games left, cap the uncertain fallback at Week 18
    // so an already-eligible player (e.g. Reserve/PUP) is never falsely zeroed out as postseason-only.
    const maxUncertainWk = isEliminated && curWk <= 18 ? 18 : 22;
    expectedWeek = Math.min(maxUncertainWk, curWk + 2 + Math.min(4, Math.floor(weeksPastEligibility / 3)));
  }
  expectedWeek = clamp(Math.round(expectedWeek), Math.max(curWk, eligWk || curWk), 22);

  // Eliminated teams have NO postseason games (Weeks 19..22 are unreachable)
  if (isEliminated && expectedWeek > 18) {
    return {
      tier: IR_RANK_TIERS.UNCERTAIN_OR_STASHED,
      windowStage: 'unlikely_to_return',
      expectedReturnWeek: null,
      returnSlotProbabilityPct: 0,
      playerImportance: importance,
      weeksPastEligibility,
      consumesIrReturnSlot,
      cbaIneligibleReason: 'Eliminated — ineligible before Week 18',
      shortRationale: 'No postseason games remaining'
    };
  }

  // 4. Deterministic Return-Slot Probability (`0..95%`)
  //    Combines: player importance + staleness decay + team slot scarcity + 2nd-stint caution + PUP rule
  const stalenessFactor = entry.isPracticeWindowExpected ? 1.0 : computeEligibilityStalenessFactor(weeksPastEligibility);

  // Slot scarcity factor: when team has >=4 combined slots left, minimal friction; when 1–2 left, steeper selectivity
  const slotBudgetFactor = !consumesIrReturnSlot
    ? 1.02 // Reserve/PUP does not consume a team IR return slot (still needs a 53-man spot)
    : effectiveAvailableSlots >= 4
      ? 1.0
      : effectiveAvailableSlots === 3
        ? 0.94
        : effectiveAvailableSlots === 2
          ? 0.84
          : 0.70;

  // Second IR return in same season requires burning a 2nd scarce team slot; slight friction for low-usage players
  const secondReturnPenalty = consumesIrReturnSlot && priorIrReturnsCount === 1
    ? importance >= 0.55 ? 0.94 : 0.80
    : 1.0;

  // Base probability from importance + active-recovery status
  let baseProb;
  if (entry.isPracticeWindowExpected) {
    baseProb = 72 + importance * 22; // 72–94%
  } else if (eligWk !== null && eligWk > curWk) {
    // Recently placed, still serving 4-game min (e.g., C.J. West / Malik Mustapha / Zack Baun):
    // Steeply differentiates real starters/rotation players (imp 0.45–0.90 -> 55–86%) from low-usage depth (imp 0.15 -> 34%).
    baseProb = 24 + importance * 68;
  } else {
    // Already past 4-game min without an open window
    baseProb = 28 + importance * 62; // 31–90% before staleness decay
  }

  // Late-season runway penalty when eligible week pushes deep into playoffs (Wk 20+)
  const playoffRunwayFactor = expectedWeek <= 18 ? 1.0 : expectedWeek === 19 ? 0.92 : expectedWeek === 20 ? 0.78 : 0.60;

  const detProb = clamp(
    Math.round(baseProb * stalenessFactor * slotBudgetFactor * secondReturnPenalty * playoffRunwayFactor),
    5,
    95
  );

  // 5. Tier Assignment
  let tier;
  let windowStage;
  let shortRationale;

  if (entry.isPracticeWindowExpected) {
    tier = IR_RANK_TIERS.WINDOW_IMMINENT;
    windowStage = 'window_imminent';
    shortRationale = `21-day window expected (${formatIrExpectedWeekLabel(expectedWeek)})`;
  } else if (
    (eligWk !== null && eligWk > curWk && detProb >= 42) ||
    (weeksPastEligibility <= 2 && detProb >= 52) ||
    (weeksPastEligibility <= 4 && importance >= 0.65 && detProb >= 48)
  ) {
    tier = IR_RANK_TIERS.ACTIVE_RETURN_CANDIDATE;
    windowStage = 'targeting_return';
    shortRationale =
      eligWk !== null && eligWk > curWk
        ? `Eligible ${formatIrExpectedWeekLabel(eligWk)}${hasSurgeryTag ? ' (post-surgery)' : ''}`
        : `Active return candidate (${formatIrExpectedWeekLabel(expectedWeek)})`;
  } else {
    tier = IR_RANK_TIERS.UNCERTAIN_OR_STASHED;
    windowStage = detProb >= 25 ? 'uncertain_stash' : 'unlikely_to_return';
    shortRationale = isPup
      ? 'Reserve/PUP — no 21-day window opened'
      : weeksPastEligibility >= 3
        ? `Eligible ${weeksPastEligibility} wks; no window opened`
        : 'Uncertain IR return slot';
  }

  return {
    tier,
    windowStage,
    expectedReturnWeek: expectedWeek,
    returnSlotProbabilityPct: detProb,
    playerImportance: importance,
    weeksPastEligibility,
    consumesIrReturnSlot,
    cbaIneligibleReason: null,
    shortRationale
  };
}

/**
 * Anchored-blends an optional Flash-Lite semantic IR outlook (`aiItem`) with Layer 1 deterministic evaluation,
 * strictly enforcing every NFL CBA constraint so Flash-Lite can sharpen natural-language timelines & return
 * likelihoods without ever hallucinating illegal eligibility weeks or wild swings.
 */
function blendIrOutlookWithDeterministic(det, aiItem, entry = {}, ctx = {}) {
  if (!aiItem || typeof aiItem !== 'object') {
    return { ...det, source: 'deterministic', confidence: 0 };
  }
  // Never let AI override hard Season-Ending IR, Open 21-Day Window, or hard CBA ineligibility
  if (det.tier === IR_RANK_TIERS.SEASON_ENDING || det.tier === IR_RANK_TIERS.WINDOW_OPEN || det.cbaIneligibleReason) {
    return { ...det, source: 'deterministic', confidence: 1 };
  }

  const curWk = Math.max(1, Number(ctx.currentWeek || 1));
  const eligWk = Number(entry.earliestEligibleWeek || 0) || curWk;
  const minLegalWeek = Math.max(curWk, eligWk);
  const aiStage = ALLOWED_IR_WINDOW_STAGES.includes(aiItem.windowStage) ? aiItem.windowStage : null;
  const aiConf = clamp(Number(aiItem.confidence ?? 0.75) || 0, 0, 1);
  if (!aiStage || aiConf < 0.55) {
    return { ...det, source: 'deterministic', confidence: 0 };
  }

  // If Flash-Lite confirms season-ending diagnosis from beat notes with high confidence
  if (aiStage === 'season_ending' && aiConf >= 0.82) {
    return {
      ...det,
      tier: IR_RANK_TIERS.SEASON_ENDING,
      windowStage: 'season_ending',
      expectedReturnWeek: null,
      returnSlotProbabilityPct: 0,
      shortRationale: aiItem.shortRationale || det.shortRationale,
      source: 'hybrid_ai',
      confidence: aiConf
    };
  }

  // Clamp AI estimatedReturnWeek to legal CBA bounds (`>= earliestEligibleWeek`, `>= curWk`, `<= 22`)
  let expectedWeek = det.expectedReturnWeek;
  const rawAiWeek = Number(aiItem.estimatedReturnWeek);
  if (Number.isFinite(rawAiWeek) && rawAiWeek >= 1 && rawAiWeek <= 22) {
    expectedWeek = clamp(Math.round(rawAiWeek), minLegalWeek, 22);
  }

  // Eliminated teams cannot return in postseason weeks (19..22)
  if (ctx.isEliminated && expectedWeek > 18) {
    return {
      ...det,
      tier: IR_RANK_TIERS.UNCERTAIN_OR_STASHED,
      windowStage: 'unlikely_to_return',
      expectedReturnWeek: null,
      returnSlotProbabilityPct: 0,
      shortRationale: aiItem.shortRationale || 'No postseason games remaining',
      source: 'hybrid_ai',
      confidence: aiConf
    };
  }

  // Anchored blending of probability: weight AI proportionally to confidence (max 65% weight)
  const rawAiProb = Number(aiItem.returnSlotProbabilityPct);
  const hasAiProb = Number.isFinite(rawAiProb) && rawAiProb >= 0 && rawAiProb <= 100;
  let blendedProb = det.returnSlotProbabilityPct;
  if (hasAiProb) {
    const aiWeight = clamp(0.45 + (aiConf - 0.55) * 0.55, 0.45, 0.68);
    blendedProb = clamp(Math.round(rawAiProb * aiWeight + det.returnSlotProbabilityPct * (1 - aiWeight)), 2, 96);
  }

  // Determine blended tier cleanly
  let tier = det.tier;
  let windowStage = det.windowStage;

  if (aiStage === 'window_imminent' && aiConf >= 0.65 && eligWk <= curWk + 2) {
    tier = IR_RANK_TIERS.WINDOW_IMMINENT;
    windowStage = 'window_imminent';
    blendedProb = Math.max(blendedProb, Math.round(70 + det.playerImportance * 22));
    if (!Number.isFinite(rawAiWeek)) {
      expectedWeek = clamp(Math.max(curWk, eligWk), curWk, 22);
    }
  } else if (aiStage === 'targeting_return' && blendedProb >= 42) {
    tier = IR_RANK_TIERS.ACTIVE_RETURN_CANDIDATE;
    windowStage = 'targeting_return';
  } else if (aiStage === 'uncertain_stash' || aiStage === 'unlikely_to_return') {
    // Only demote a player who is NOT already marked `isPracticeWindowExpected`
    if (!entry.isPracticeWindowExpected) {
      tier = IR_RANK_TIERS.UNCERTAIN_OR_STASHED;
      windowStage = aiStage;
      if (aiStage === 'unlikely_to_return') {
        blendedProb = Math.min(blendedProb, 35);
      } else {
        blendedProb = Math.min(blendedProb, 48);
      }
    }
  }

  return {
    ...det,
    tier,
    windowStage,
    expectedReturnWeek: expectedWeek,
    returnSlotProbabilityPct: blendedProb,
    shortRationale: aiItem.shortRationale || det.shortRationale,
    source: 'hybrid_ai',
    confidence: Number(aiConf.toFixed(2))
  };
}

/**
 * Computes a single numeric composite sort key for a scored IR entry so ordering is 100% transitive,
 * monotonic, and repeatable:
 *  - Tier 0 (Window Open):         `0 .. 99`   (highest play% / earliest week first)
 *  - Tier 1 (Window Imminent):     `100 .. 199` (earliest week + highest slot prob first)
 *  - Tier 2 (Active Return):       `200 .. 299` (earliest effective week = week + (1 - prob)*2.5)
 *  - Tier 3 (Uncertain / Stashed): `300 .. 399` (highest return slot prob -> fewest stale weeks -> importance)
 *  - Tier 4 (Season-Ending):       `400`        (ties break alphabetically by player name)
 */
export function computeIrCompositeSortKey(rankedMeta = {}, entry = {}) {
  const tier = Number(rankedMeta?.tier ?? IR_RANK_TIERS.SEASON_ENDING);
  const prob = clamp(Number(rankedMeta?.returnSlotProbabilityPct ?? 0), 0, 100);
  const imp = clamp(Number(rankedMeta?.playerImportance ?? 0.3), 0, 1);
  const expWk = Number(rankedMeta?.expectedReturnWeek || 22);

  if (tier === IR_RANK_TIERS.WINDOW_OPEN) {
    const playPct = clamp(Number(entry?.playProbabilityPct ?? 0), 0, 100);
    return Number((0 + (100 - playPct) * 0.4 + expWk * 1.5 - imp * 4).toFixed(4));
  }
  if (tier === IR_RANK_TIERS.WINDOW_IMMINENT) {
    return Number((100 + expWk * 2.5 + (100 - prob) * 0.25 - imp * 3).toFixed(4));
  }
  if (tier === IR_RANK_TIERS.ACTIVE_RETURN_CANDIDATE) {
    // Primary driver: WHEN they are expected back, weighted smoothly by return-slot probability
    const effectiveWeek = expWk + (1 - prob / 100) * 2.5;
    return Number((200 + effectiveWeek * 3.0 - imp * 2.0).toFixed(4));
  }
  if (tier === IR_RANK_TIERS.UNCERTAIN_OR_STASHED) {
    const staleWks = clamp(Number(rankedMeta?.weeksPastEligibility ?? 0), 0, 18);
    return Number((300 + (100 - prob) * 0.7 + staleWks * 0.8 - imp * 8).toFixed(4));
  }
  return 400;
}

/**
 * Canonical IR Card Ranker (Layer 1 Deterministic + Layer 2 Optional Cached Flash-Lite Outlook).
 * Returns a NEW sorted array with `irRanking` metadata attached cleanly to every item.
 * Works identically for own-team `irAndReserveTracker` AND opponent `irReserve` across all 32 NFL clubs.
 */
export function rankIrTrackerEntries(
  entries = [],
  {
    currentWeek = 1,
    seasonYear = 2026,
    remainingRegularSlots = 8,
    remainingCombinedSlots = 10,
    isEliminated = false,
    isInPostseason = false,
    rosterPlayers = [],
    irReturnHistory = [],
    aiOutlook = null
  } = {}
) {
  if (!Array.isArray(entries) || entries.length === 0) return [];

  const rosterIndex = buildRosterContextIndex(rosterPlayers, entries);
  const priorReturns = buildPriorIrReturnCounts(irReturnHistory);
  const aiById = new Map();
  const aiByKey = new Map();

  if (aiOutlook && typeof aiOutlook === 'object') {
    const mapObj = aiOutlook.playersById || aiOutlook.players || null;
    if (mapObj && typeof mapObj === 'object' && !Array.isArray(mapObj)) {
      for (const [k, v] of Object.entries(mapObj)) {
        if (!v || typeof v !== 'object') continue;
        aiById.set(String(k), v);
        if (v.playerId) aiById.set(String(v.playerId), v);
        const nk = normalizeRosterNameKey(v.playerName || '');
        if (nk) aiByKey.set(nk, v);
      }
    } else if (Array.isArray(mapObj)) {
      for (const v of mapObj) {
        if (!v || typeof v !== 'object') continue;
        if (v.playerId) aiById.set(String(v.playerId), v);
        const nk = normalizeRosterNameKey(v.playerName || '');
        if (nk) aiByKey.set(nk, v);
      }
    }
  }

  const scored = entries.map(entry => {
    const pid = String(entry?.playerId || entry?.id || '').trim();
    const nkey = normalizeRosterNameKey(entry?.name || '');
    const rosterPlayer = (pid && rosterIndex.byId.get(pid)) || (nkey && rosterIndex.byNameKey.get(nkey)) || null;
    const priorIrReturnsCount =
      (pid && priorReturns.byId.get(pid)) ||
      (nkey && priorReturns.byNameKey.get(nkey)) ||
      0;

    const det = evaluateDeterministicIrCandidate(entry, {
      currentWeek,
      seasonYear,
      remainingRegularSlots,
      remainingCombinedSlots,
      isEliminated,
      isInPostseason,
      rosterPlayer,
      seIrLossesByPosGroup: rosterIndex.seIrLossesByPosGroup,
      priorIrReturnsCount
    });

    const aiItem = (pid && aiById.get(pid)) || (nkey && aiByKey.get(nkey)) || null;
    const merged = blendIrOutlookWithDeterministic(det, aiItem, entry, {
      currentWeek,
      seasonYear,
      isEliminated
    });
    const sortKey = computeIrCompositeSortKey(merged, entry);

    return {
      ...entry,
      irRanking: {
        tier: merged.tier,
        windowStage: merged.windowStage,
        expectedReturnWeek: merged.expectedReturnWeek,
        expectedReturnLabel: formatIrExpectedWeekLabel(merged.expectedReturnWeek),
        returnSlotProbabilityPct: merged.returnSlotProbabilityPct,
        playerImportance: merged.playerImportance,
        weeksPastEligibility: merged.weeksPastEligibility,
        consumesIrReturnSlot: merged.consumesIrReturnSlot,
        shortRationale: merged.shortRationale,
        source: merged.source,
        sortKey
      }
    };
  });

  scored.sort((a, b) => {
    const ka = a.irRanking?.sortKey ?? 400;
    const kb = b.irRanking?.sortKey ?? 400;
    if (ka !== kb) return ka - kb;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });

  return scored;
}

/**
 * Extracts a compact list of recent news snippets mentioning any return-eligible IR player
 * (bounded to top 2 freshest items per player, <=220 chars each) to give Flash-Lite fresh
 * coaching/beat context without bloating prompt tokens or triggering unnecessary hash churn.
 */
export function extractRelevantIrNewsSnippets(irEntries = [], newsItems = [], { nowMs = Date.now(), maxAgeDays = 14 } = {}) {
  const eligible = (Array.isArray(irEntries) ? irEntries : []).filter(e => e && !isSeasonEndingIrEntry(e));
  if (eligible.length === 0 || !Array.isArray(newsItems) || newsItems.length === 0) return {};

  const floorMs = nowMs - maxAgeDays * 86_400_000;
  const byPid = {};
  const eligibleMatchers = eligible.map(e => {
    const pid = String(e.playerId || e.id || normalizeRosterNameKey(e.name || ''));
    const fullKey = normalizeRosterNameKey(e.name || '');
    const parts = String(e.name || '').trim().split(/\s+/).filter(Boolean);
    const surname = (parts[parts.length - 1] || '').toLowerCase().replace(/[^a-z'-]/g, '');
    return { pid, name: e.name || '', fullKey, surname };
  });

  const sortedNews = [...newsItems]
    .filter(it => {
      if (!it || it.isClickbait || it.type === 'video') return false;
      if (it.aiTriage?.isRetrospective || it.aiTriage?.isPromoOrOffTopic) return false;
      const ms = Date.parse(it.publishedAt || '');
      return Number.isFinite(ms) && ms >= floorMs && ms <= nowMs + 3_600_000;
    })
    .sort((a, b) => (Date.parse(b.publishedAt || '') || 0) - (Date.parse(a.publishedAt || '') || 0));

  for (const it of sortedNews) {
    const lead = String(it.fullText || it.title || it.headline || '').replace(/\s+/g, ' ').trim();
    if (!lead || lead.length < 18) continue;
    const low = lead.toLowerCase();
    const mentionedIds = new Set(
      (Array.isArray(it.mentionedPlayers) ? it.mentionedPlayers : [])
        .map(mp => String(mp?.id || mp?.playerId || '').trim())
        .filter(Boolean)
    );

    for (const m of eligibleMatchers) {
      if ((byPid[m.pid]?.length || 0) >= 2) continue;
      const hit =
        mentionedIds.has(m.pid) ||
        (m.name.length >= 5 && low.includes(m.name.toLowerCase())) ||
        (m.surname.length >= 6 && new RegExp(`\\b${m.surname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(low));
      if (!hit) continue;
      if (!byPid[m.pid]) byPid[m.pid] = [];
      const dateStr = String(it.publishedAt || '').slice(0, 10);
      byPid[m.pid].push(`${dateStr}: ${lead.slice(0, 220)}`);
    }
  }

  return byPid;
}

/**
 * Deterministic 64-bit hex content hash for a team's return-eligible IR state.
 * Identical IR list + beat notes + slots + week -> identical hash -> 0 extra Flash-Lite calls!
 */
export function computeIrOutlookInputHash({
  teamAbbr = 'NFL',
  currentWeek = 1,
  remainingRegularSlots = 8,
  remainingCombinedSlots = 10,
  isEliminated = false,
  irEntries = [],
  newsSnippetsByPlayerId = {}
} = {}) {
  const abbr = String(teamAbbr || 'NFL').trim().toUpperCase() || 'NFL';
  const eligible = (Array.isArray(irEntries) ? irEntries : [])
    .filter(e => e && !isSeasonEndingIrEntry(e))
    .map(e => {
      const pid = String(e.playerId || e.id || normalizeRosterNameKey(e.name || ''));
      const note = String(e.beatNote || '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 260);
      const news = Array.isArray(newsSnippetsByPlayerId?.[pid])
        ? newsSnippetsByPlayerId[pid].map(s => String(s).toLowerCase().slice(0, 160)).join(';')
        : '';
      return `${pid}|${e.isPracticeWindowOpen ? 1 : 0}|${e.isPracticeWindowExpected ? 1 : 0}|${e.placedBeforeWeek ?? ''}|${e.earliestEligibleWeek ?? ''}|${String(e.status || '').toLowerCase()}|${String(e.injuryType || '').toLowerCase()}|${note}|${news}`;
    })
    .sort();

  if (eligible.length === 0) return '';

  const seed = `irv${IR_RETURN_OUTLOOK_SCHEMA_VERSION}|${abbr}|wk${Number(currentWeek || 1)}|rem${Number(remainingRegularSlots ?? 8)}/${Number(remainingCombinedSlots ?? 10)}|el${isEliminated ? 1 : 0}||${eligible.join('##')}`;

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i += 1) {
    const c = seed.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `ir_${abbr.toLowerCase()}_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/**
 * Strict Gemini `responseSchema` for sporadic Pool 2 Flash-Lite IR Return Outlook assessment.
 */
export const IR_RETURN_OUTLOOK_RESPONSE_SCHEMA = Object.freeze({
  type: 'OBJECT',
  properties: {
    players: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          playerId: { type: 'STRING' },
          playerName: { type: 'STRING' },
          windowStage: { type: 'STRING', enum: [...ALLOWED_IR_WINDOW_STAGES] },
          estimatedReturnWeek: { type: 'INTEGER' },
          returnSlotProbabilityPct: { type: 'INTEGER' },
          confidence: { type: 'NUMBER' },
          shortRationale: { type: 'STRING' }
        },
        required: [
          'playerId',
          'playerName',
          'windowStage',
          'returnSlotProbabilityPct',
          'confidence',
          'shortRationale'
        ]
      }
    }
  },
  required: ['players']
});

export function buildIrReturnOutlookSystemPrompt() {
  return `You are an NFL front-office roster & CBA analyst evaluating Injured Reserve (IR) and Reserve/PUP return priority. Return ONLY valid JSON matching the response schema.

STRICT RULES:
1. Evaluate BOTH (a) WHEN the player is realistically expected back (estimatedReturnWeek: integer 1..18 for regular season, 19=Wild Card, 20=Divisional, 21=Conf Champ, 22=Super Bowl; omit or set 0 if season-ending/unknown) AND (b) HOW LIKELY the team is to spend an IR return slot / 53-man spot to activate them (returnSlotProbabilityPct: 0..100).
2. NFL CBA CONSTRAINTS:
   - A player CANNOT return before their earliestEligibleWeek (4-game minimum, excluding bye).
   - Regular IR/NFI activations consume one of the team's remaining IR return slots (8 regular season + 2 postseason bonus if playoff-eligible). Reserve/PUP does NOT consume an IR return slot, but still requires a 53-man active spot and team need.
   - If the team is eliminated from the playoffs, weeks 19..22 do NOT exist.
3. WINDOW STAGE DEFINITIONS:
   - "window_open": 21-day practice window is ALREADY officially open.
   - "window_imminent": Coaching staff or beat reports specifically expect the 21-day practice window to open this week or next week.
   - "targeting_return": Clear expectation/plan to bring this contributor back when eligible (e.g., non-surgical recovery or starter targeting late season / playoffs).
   - "uncertain_stash": Already eligible for multiple weeks with no window opened, vague/stale notes, or unclear roster fit/need (e.g., crowded depth chart, 2nd IR stint with vague timeline).
   - "unlikely_to_return": Long-stashed depth player or team unlikely to spend a scarce remaining IR slot on them.
   - "season_ending": Explicitly ruled out for the rest of the season in notes/news.
4. BE CONSISTENT & CALIBRATED:
   - Do NOT assume ESPN's auto-rolling target date means a player is actually returning if they have been eligible for 4+ weeks with no practice window signal.
   - Distinguish high-snap starters & priority draft investments from depth stashes when remaining IR return slots are scarce.
   - shortRationale must be concise (<= 65 characters), factual, and grounded strictly in the provided context.`;
}

export function buildIrReturnOutlookUserPrompt({
  teamAbbr = 'SF',
  teamName = 'San Francisco 49ers',
  currentWeek = 16,
  currentDateIso = new Date().toISOString().slice(0, 10),
  remainingRegularSlots = 3,
  remainingCombinedSlots = 5,
  isEliminated = false,
  irEntries = [],
  rosterPlayers = [],
  irReturnHistory = [],
  newsSnippetsByPlayerId = {}
} = {}) {
  const rosterIndex = buildRosterContextIndex(rosterPlayers, irEntries);
  const priorReturns = buildPriorIrReturnCounts(irReturnHistory);
  const eligible = (Array.isArray(irEntries) ? irEntries : []).filter(e => e && !isSeasonEndingIrEntry(e));

  const lines = eligible.map((e, idx) => {
    const pid = String(e.playerId || e.id || normalizeRosterNameKey(e.name || ''));
    const nkey = normalizeRosterNameKey(e.name || '');
    const rp = (pid && rosterIndex.byId.get(pid)) || (nkey && rosterIndex.byNameKey.get(nkey)) || null;
    const snapPct = Number(rp?.primarySnapPct ?? 0) || 0;
    const games26 = Number(rp?.snapSummary?.gamesLogged ?? rp?.stats2026?.games ?? 0) || 0;
    const capM = rp?.capHit2026 ? `$${(Number(rp.capHit2026) / 1_000_000).toFixed(2)}M` : 'n/a';
    const draftStr = rp?.draftInfo || 'n/a';
    const priorRet = (pid && priorReturns.byId.get(pid)) || (nkey && priorReturns.byNameKey.get(nkey)) || 0;
    const eligWk = e.earliestEligibleWeek ?? 'n/a';
    const wksPast = e.earliestEligibleWeek != null ? Math.max(0, Number(currentWeek || 1) - Number(e.earliestEligibleWeek)) : 0;
    const note = String(e.beatNote || '').replace(/\s+/g, ' ').trim().slice(0, 360);
    const newsSnips = Array.isArray(newsSnippetsByPlayerId?.[pid]) ? newsSnippetsByPlayerId[pid] : [];

    return [
      `[${idx + 1}] id=${pid} | ${e.name} (${e.position}) | list=${e.status || 'IR'} | injury=${e.injuryType || 'Undisclosed'}`,
      `    placedWk=${e.placedBeforeWeek ?? '?'} | earliestEligWk=${eligWk} | weeksPastElig=${wksPast} | windowOpen=${Boolean(e.isPracticeWindowOpen)} | priorIrReturns2026=${priorRet}`,
      `    role: 2026 snaps=${snapPct}% (${games26} gms) | cap2026=${capM} | draft=${draftStr}`,
      `    note: ${note || '(none)'}`,
      ...(newsSnips.length > 0 ? [`    recentNews: ${newsSnips.join(' || ')}`] : [])
    ].join('\n');
  });

  return `TEAM: ${teamName} (${teamAbbr})
CURRENT DATE: ${currentDateIso} | CURRENT WEEK: ${currentWeek} | PLAYOFF STATUS: ${isEliminated ? 'ELIMINATED' : 'CONTENDING / ALIVE'}
REMAINING IR RETURN SLOTS: ${remainingRegularSlots} Regular Season (${remainingCombinedSlots} Combined w/ +2 Playoff Bonus)

RETURN-ELIGIBLE IR / PUP PLAYERS (${eligible.length}):
${lines.join('\n\n')}`;
}

/**
 * Validates and sanitizes Flash-Lite's IR return outlook response strictly against the closed
 * input IR list and legal NFL CBA bounds.
 */
export function validateAndNormalizeIrReturnOutlook(
  rawJson,
  {
    teamAbbr = 'NFL',
    inputHash = '',
    currentWeek = 1,
    irEntries = [],
    modelUsed = ''
  } = {}
) {
  const parsed = typeof rawJson === 'string' ? safeParseFirstJson(rawJson) : rawJson;
  const rows = Array.isArray(parsed?.players) ? parsed.players : Array.isArray(parsed) ? parsed : [];
  if (rows.length === 0) return null;

  const curWk = Math.max(1, Number(currentWeek || 1));
  const entryById = new Map();
  const entryByKey = new Map();
  for (const e of Array.isArray(irEntries) ? irEntries : []) {
    if (!e || isSeasonEndingIrEntry(e)) continue;
    const pid = String(e.playerId || e.id || '').trim();
    const key = normalizeRosterNameKey(e.name || '');
    if (pid) entryById.set(pid, e);
    if (key) entryByKey.set(key, e);
  }

  const playersById = {};
  let validCount = 0;

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const rawId = String(row.playerId || '').trim();
    const rawKey = normalizeRosterNameKey(row.playerName || '');
    const matched = (rawId && entryById.get(rawId)) || (rawKey && entryByKey.get(rawKey)) || null;
    if (!matched) continue;

    const pid = String(matched.playerId || matched.id || rawKey).trim();
    const stage = ALLOWED_IR_WINDOW_STAGES.includes(row.windowStage) ? row.windowStage : 'uncertain_stash';
    const eligWk = Number(matched.earliestEligibleWeek || 0) || curWk;
    const minLegalWk = Math.max(curWk, eligWk);
    const rawWk = Number(row.estimatedReturnWeek);
    const estWk =
      stage === 'season_ending'
        ? null
        : Number.isFinite(rawWk) && rawWk >= 1 && rawWk <= 22
          ? clamp(Math.round(rawWk), minLegalWk, 22)
          : null;
    const prob =
      stage === 'season_ending'
        ? 0
        : clamp(Math.round(Number(row.returnSlotProbabilityPct ?? 50) || 0), 0, 100);
    const conf = Number(clamp(Number(row.confidence ?? 0.75) || 0, 0, 1).toFixed(2));
    const rationale = String(row.shortRationale || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90);

    playersById[pid] = {
      playerId: pid,
      playerName: matched.name,
      windowStage: stage,
      estimatedReturnWeek: estWk,
      returnSlotProbabilityPct: prob,
      confidence: conf,
      shortRationale: rationale
    };
    validCount += 1;
  }

  if (validCount === 0) return null;

  return {
    schemaVersion: IR_RETURN_OUTLOOK_SCHEMA_VERSION,
    teamAbbr: String(teamAbbr || 'NFL').toUpperCase(),
    inputHash: String(inputHash || ''),
    currentWeek: curWk,
    modelUsed: String(modelUsed || '').trim().slice(0, 48),
    assessedAt: new Date().toISOString(),
    playersById
  };
}
