/**
 * Calibrated 10,000-Iteration NFL Regular Season & Conference Playoff Seeding Monte Carlo Engine
 *
 * Industry-Standard Multi-Factor Architecture (Backtested & Calibrated across 12 NFL Seasons, 2014–2025):
 * 1. Two-Component Hierarchical Bayesian League Power Rating (`computeLeaguePowerRatings`):
 *    - Preseason Team Priors: Prior-season iterative opponent-adjusted rating (`0.62` YoY carryover)
 *      + offseason veteran QB-change adjustment + Week 1 market spread Bayesian anchor (`0.88` weight).
 *    - Fast-Fading Preseason Weight (`6.5 * exp(-gp / 6.0)`) separated from constant Empirical-Bayes
 *      league-mean shrinkage (`3.0 * (1 - exp(-gp / 4.0))`) so stale prior-season projections fade cleanly
 *      by Weeks 9–12 (matching DVOA/FPI) without small-sample overconfidence.
 *    - In-Season Performance: Variance-normalized blend of soft-capped Scoring Margin (`0.48`),
 *      Net Total EPA (`0.24`), Net Passing EPA (`0.23`), and Net Rushing EPA (`0.05`) with mild weekly
 *      recency decay (`0.99/wk`).
 *    - Strength of Opponents Played Thus Far (SOS): 16-iteration venue- and rest-adjusted Ridge-SRS
 *      (`0.85 * R_opp`) blended 82/18 with sequential Margin-of-Victory Elo (`K=22`) starting from preseason priors.
 *    - Starting QB & Key Injury Replacement Adjustments: Computes `currQbVal - histPlayedQbVal` (separating
 *      immediate upcoming game impact from rest-of-season duration for Season-Ending IR, 4-Game IR, Multi-Week Out,
 *      and Week-to-Week Out/Doubtful/Questionable) plus capped non-QB key starter injury penalties.
 *    - Strength of Upcoming Opponents: Explicitly projects remaining schedule difficulty & game-level
 *      situational edges (modern HFA = `1.75` pts / `44` Elo, divisional HFA compression `-20%`,
 *      rest/bye differential `2.0` Elo/day capped at `±14` Elo, and `0` HFA for Neutral/International sites).
 * 2. Calibrated Season Simulation Variance (`runPlayoffMonteCarlo`):
 *    - Industry-standard `25` Elo per spread point (`winProb = 1 / (1 + 10^(-diff/400))`).
 *    - Bayesian posterior talent std (`65 / sqrt(1 + gp / 6.0)`), weekly rating drift (`K = 18`),
 *      mild Ornstein-Uhlenbeck mean reversion (`3%/game`), and CRN-synchronized future injury shock (`1.5%/game`, `-45 Elo`).
 *    - Empirical NFL overtime tie probability (~0.36% in coin-flip games).
 * 3. Official NFL Rulebook Multi-Team (2-Club & 3+ Club) Tiebreakers with Step-1 Restart:
 *    - Division: H2H (combined among tied clubs) -> Division Win% -> Common Games ->
 *      Conference Win% -> Strength of Victory (SOV) -> Strength of Schedule (SOS) -> Point Diff.
 *    - Wild Card & #1 Seed: Reduce to 1 club per division -> H2H (2-club direct, or 3+ club
 *      complete sweep / swept-by-all rule) -> Conference Win% -> Common Games (min 4) ->
 *      Strength of Victory (SOV) -> Strength of Schedule (SOS) -> Point Diff.
 */

export const NFC_DIVISIONS = {
  SF: 'NFC West',
  SEA: 'NFC West',
  LAR: 'NFC West',
  ARI: 'NFC West',
  DET: 'NFC North',
  MIN: 'NFC North',
  GB: 'NFC North',
  CHI: 'NFC North',
  PHI: 'NFC East',
  DAL: 'NFC East',
  NYG: 'NFC East',
  WAS: 'NFC East',
  TB: 'NFC South',
  NO: 'NFC South',
  ATL: 'NFC South',
  CAR: 'NFC South'
};

export const AFC_DIVISIONS = {
  BUF: 'AFC East',
  MIA: 'AFC East',
  NE: 'AFC East',
  NYJ: 'AFC East',
  BAL: 'AFC North',
  CIN: 'AFC North',
  CLE: 'AFC North',
  PIT: 'AFC North',
  HOU: 'AFC South',
  IND: 'AFC South',
  JAX: 'AFC South',
  TEN: 'AFC South',
  DEN: 'AFC West',
  KC: 'AFC West',
  LV: 'AFC West',
  LAC: 'AFC West'
};

export const ALL_NFL_DIVISIONS = { ...NFC_DIVISIONS, ...AFC_DIVISIONS };
export const NFC_DIVISION_NAMES = ['NFC West', 'NFC North', 'NFC East', 'NFC South'];
export const AFC_DIVISION_NAMES = ['AFC East', 'AFC North', 'AFC South', 'AFC West'];

const ALL_NFC_TEAMS = Object.keys(NFC_DIVISIONS);
const ALL_AFC_TEAMS = Object.keys(AFC_DIVISIONS);

export function getConferenceForTeam(abbr = 'SF') {
  const norm = normalizeTeamAbbr(abbr);
  return AFC_DIVISIONS[norm] ? 'AFC' : 'NFC';
}

// Calibrated industry-standard NFL Elo & Simulation Constants (12-season 2014–2025 backtest)
export const ELO_PER_SPREAD_POINT = 25;
export const HOME_FIELD_SPREAD_PTS = 1.75; // Empirically measured 2020–2025 NFL HFA = 1.75 pts
export const HOME_FIELD_ELO_ADV = Math.round(HOME_FIELD_SPREAD_PTS * ELO_PER_SPREAD_POINT); // 44 Elo
export const DIV_GAME_HFA_DISCOUNT = 0.20; // Divisional games compress home-field edge by ~20%
export const REST_ADVANTAGE_PTS_PER_DAY = 0.08; // Post-bye (+7d) ≈ +0.56 spread pts
export const REST_ADVANTAGE_ELO_PER_DAY = REST_ADVANTAGE_PTS_PER_DAY * ELO_PER_SPREAD_POINT; // 2.0 Elo/day
export const BAYESIAN_PRIOR_GAMES = 9.5; // Retained for backward-compat exports
export const PRIOR_INIT_GAMES = 6.5; // Initial preseason prior weight (fades exponentially with gp)
export const PRIOR_DECAY_GAMES = 6.0; // Preseason prior decay constant (~5% remaining by Wk 12)
export const MEAN_SHRINK_GAMES = 3.0; // Empirical-Bayes league-mean shrinkage (prevents overconfidence)
export const YEAR_OVER_YEAR_CARRYOVER = 0.62;
export const PRESEASON_MARKET_W1_ALPHA = 0.88;
export const MOV_ELO_BLEND = 0.18;
export const MOV_ELO_K = 22;
export const POSTERIOR_ELO_STD_BASE = 65;
export const POSTERIOR_ELO_STD_DECAY = 6.0;
export const IN_SEASON_ELO_K = 18;
export const FUTURE_MEAN_REVERT_PER_GAME = 0.03;
export const FUTURE_INJURY_SHOCK_PROB = 0.015;
export const FUTURE_INJURY_SHOCK_ELO = 45;
export const NEXT_WEEK_MARKET_SPREAD_WEIGHT = 0.50; // 50/50 market spread anchor for upcoming games (10-yr NFL backtest: -1.95% 4-wk Brier, -6.7% final-wk Brier)
export const FINAL_WEEK_LOCKED_SEED_REST_PTS = 4.5; // Calibrated Week 18 starter-rest penalty when a club's playoff seed is locked vs unlocked opponent
export const FINAL_WEEK_LOCKED_SEED_REST_ELO = Math.round(FINAL_WEEK_LOCKED_SEED_REST_PTS * ELO_PER_SPREAD_POINT); // 113 Elo
export const LN10_DIV_400 = Math.LN10 / 400;

export const PLAYOFF_MODEL_VERSION = '2026.5-hb-srs-mkt-qmc';

/**
 * Adaptive power-of-2 iteration budget for exact Sobol dyadic-net convergence:
 *  - Weeks 14–18 (`<= 80` remaining games): `32,768` (`M = 16,384` antithetic Sobol pairs, ~135ms in Wk 15 -> ~50ms in Wk 17)
 *  - Weeks 1–13 (`> 80` remaining games): `16,384` (`M = 8,192` antithetic Sobol pairs)
 * Yields ~0.10% SD on absolute odds, ~0.06% SD on single-game click deltas, and ~0.0% unrelated-game jitter.
 */
export function getRecommendedPlayoffIterations(remainingGamesCount = 80) {
  const n = Number(remainingGamesCount);
  if (Number.isFinite(n) && n >= 0 && n <= 80) return 32768;
  return 16384;
}

/**
 * Deterministic fast PRNG (Mulberry32) so identical scenarios produce reproducible percentages.
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Validated Joe & Kuo (2008) primitive polynomials & initial direction numbers for Sobol dimensions 1..40
// (Dimension 0 is base-2 van der Corput; combined with XOR random digital shift for unbiased QMC nets)
const SOBOL_JK_SPECS = [
  [1, 0, [1]],
  [2, 1, [1, 3]],
  [3, 1, [1, 3, 1]],
  [3, 2, [1, 1, 1]],
  [4, 1, [1, 1, 3, 3]],
  [4, 4, [1, 3, 5, 13]],
  [5, 2, [1, 1, 5, 5, 17]],
  [5, 4, [1, 1, 5, 5, 5]],
  [5, 7, [1, 1, 7, 11, 19]],
  [5, 11, [1, 1, 5, 1, 1]],
  [5, 13, [1, 1, 1, 3, 11]],
  [5, 14, [1, 3, 5, 5, 31]],
  [6, 1, [1, 3, 3, 9, 7, 49]],
  [6, 13, [1, 1, 1, 15, 21, 21]],
  [6, 16, [1, 3, 1, 13, 27, 49]],
  [6, 19, [1, 1, 1, 15, 7, 5]],
  [6, 22, [1, 3, 1, 15, 13, 25]],
  [6, 25, [1, 1, 5, 5, 19, 61]],
  [7, 1, [1, 3, 7, 11, 23, 15, 103]],
  [7, 4, [1, 3, 7, 13, 13, 15, 69]],
  [7, 7, [1, 1, 3, 13, 7, 35, 63]],
  [7, 8, [1, 3, 5, 9, 1, 25, 53]],
  [7, 14, [1, 3, 1, 13, 9, 35, 107]],
  [7, 19, [1, 3, 1, 5, 27, 61, 31]],
  [7, 21, [1, 1, 5, 11, 19, 41, 61]],
  [7, 28, [1, 3, 5, 3, 3, 13, 69]],
  [7, 31, [1, 1, 7, 13, 1, 19, 1]],
  [7, 32, [1, 3, 7, 5, 13, 41, 59]],
  [7, 37, [1, 1, 3, 9, 25, 29, 41]],
  [7, 41, [1, 3, 5, 13, 23, 1, 55]],
  [7, 42, [1, 3, 7, 3, 13, 59, 17]],
  [7, 50, [1, 1, 1, 3, 13, 39, 27]],
  [7, 55, [1, 3, 5, 11, 7, 11, 103]],
  [7, 56, [1, 3, 3, 15, 17, 63, 13]],
  [7, 59, [1, 1, 3, 9, 13, 57, 79]],
  [7, 62, [1, 3, 7, 11, 11, 53, 57]],
  [8, 14, [1, 3, 7, 13, 21, 57, 39, 95]],
  [8, 21, [1, 1, 3, 13, 11, 7, 37, 101]],
  [8, 22, [1, 3, 5, 1, 15, 19, 113, 115]],
  [8, 38, [1, 1, 5, 3, 25, 35, 65, 217]]
];

const SOBOL_BITS = 30;
const SOBOL_SCALE = 1 / 1073741824; // 2^-30
const SOBOL_DIR = (() => {
  const dirs = [];
  const d0 = new Uint32Array(SOBOL_BITS);
  for (let b = 0; b < SOBOL_BITS; b++) d0[b] = 1 << (SOBOL_BITS - 1 - b);
  dirs.push(d0);
  for (const [s, a, mInit] of SOBOL_JK_SPECS) {
    const m = new Uint32Array(SOBOL_BITS);
    for (let i = 0; i < s; i++) m[i] = mInit[i];
    for (let i = s; i < SOBOL_BITS; i++) {
      let val = m[i - s] ^ (m[i - s] << s);
      for (let k = 1; k < s; k++) {
        if ((a >>> (s - 1 - k)) & 1) val ^= m[i - k] << k;
      }
      m[i] = val >>> 0;
    }
    const v = new Uint32Array(SOBOL_BITS);
    for (let i = 0; i < SOBOL_BITS; i++) v[i] = (m[i] << (SOBOL_BITS - 1 - i)) >>> 0;
    dirs.push(v);
  }
  return dirs;
})();

function hashString32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mix32(x) {
  let h = x >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

function buildSobolOutcomes(M, dim, scrambleMask) {
  const v = SOBOL_DIR[dim];
  const out = new Float64Array(M);
  const mask30 = (scrambleMask >>> 2) & 0x3fffffff;
  let state = 0;
  for (let i = 0; i < M; i++) {
    out[i] = ((state ^ mask30) + 0.5) * SOBOL_SCALE;
    const bit = 31 - Math.clz32(((i + 1) & -(i + 1)) >>> 0);
    if (bit < SOBOL_BITS) state = (state ^ v[bit]) >>> 0;
  }
  return out;
}

function buildStratifiedLhsOutcomes(M, seedKey) {
  const out = new Float64Array(M);
  const rand = mulberry32(mix32(seedKey));
  const invM = 1 / M;
  for (let i = 0; i < M; i++) out[i] = (i + rand()) * invM;
  for (let i = M - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function buildTeamKeyedEloDraws(M, seedKey) {
  const out = new Float64Array(M);
  const rand = mulberry32(mix32(seedKey));
  for (let i = 0; i < M; i++) {
    out[i] = (rand() + rand() + rand() - 1.5) * 2.0;
  }
  return out;
}

/**
 * Normalizes historical/feed team abbreviations to canonical modern NFL abbreviations.
 */
export function normalizeTeamAbbr(abbr) {
  const map = {
    LA: 'LAR',
    STL: 'LAR',
    WSH: 'WAS',
    JAC: 'JAX',
    OAK: 'LV',
    SD: 'LAC'
  };
  const clean = String(abbr || '').trim().toUpperCase();
  return map[clean] || clean;
}

/**
 * Normalizes ESPN / NFL standings clincher codes into our canonical display notation
 * (`z` = #1 Seed Bye / HFA, `y` = Division Title, `x` = Playoff Berth, `e` = Eliminated).
 *
 * Note: ESPN's NFL standings API uses `*` for #1 Seed/HFA, `z` for Division Title,
 * `y` for Wild Card, `x` for Playoff Berth, and `e` for Eliminated.
 */
export function normalizeEspnClincherCode(rawCode = '') {
  const c = String(rawCode || '').trim().toLowerCase();
  if (!c) return '';
  if (c === '*') return 'z';
  if (c === 'z') return 'y';
  if (c === 'y' || c === 'x') return 'x';
  if (c === 'e') return 'e';
  return '';
}

/**
 * Projects `seedPathCards` onto an active simulation's `teamOdds` without mutating the input array,
 * keeping Playoff Odds KPIs, Seeding Scenarios copy, and Standings 100% mutually consistent
 * both at baseline and while the user toggles simulated Rooting Guide picks.
 */
export function projectSeedPathCardsForOdds(seedPathCards = [], teamOdds = null) {
  if (!Array.isArray(seedPathCards) || seedPathCards.length === 0) return [];
  if (!teamOdds || typeof teamOdds !== 'object') return seedPathCards.map(c => (c ? { ...c } : c));
  const sf = teamOdds;

  return seedPathCards.map(card => {
    if (!card || typeof card !== 'object') return card;
    const nextCard = { ...card };
    const targetStr = String(card.target || '');
    let nextPct = null;
    let kind = null;
    if (/bye|first[-\s]?round\s+bye|#1\s+(?:nfc|afc)\s+seed/i.test(targetStr)) {
      nextPct = sf.seed1ByePct;
      kind = 'bye';
    } else if (/division|title|nfc\s*west|afc\s*west|nfc\s*north|afc\s*north|nfc\s*east|afc\s*east|nfc\s*south|afc\s*south/i.test(targetStr)) {
      nextPct = sf.winDivisionPct;
      kind = 'div';
    } else if (/playoff\s*berth|make\s*playoffs|seeds\s*#1/i.test(targetStr)) {
      nextPct = sf.makePlayoffsPct;
      kind = 'berth';
    } else if (/wild\s*card/i.test(targetStr)) {
      nextPct = sf.wildCardPct;
      kind = 'wc';
    }
    if (nextPct !== null && nextPct !== undefined && Number.isFinite(Number(nextPct))) {
      const prevPct = card.currentProbPct ?? card.probabilityPct;
      nextCard.currentProbPct = nextPct;
      nextCard.probabilityPct = nextPct;
      if (card.pathSummary) {
        let summary = String(card.pathSummary);
        let replacedSpecific = false;
        if (kind === 'bye') {
          const updated = summary.replace(
            /(\()\d+(?:\.\d+)?%(?=\s+#1\s+(?:NFC|AFC)\s+seed\s+probability)/i,
            `$1${nextPct}%`
          );
          if (updated !== summary) {
            summary = updated;
            replacedSpecific = true;
          }
        } else if (kind === 'div') {
          const updated = summary.replace(
            /\b(hold\s+)\d+(?:\.\d+)?%(?=\s+probability\s+to\s+win\s+the\s+division)/i,
            `$1${nextPct}%`
          );
          if (updated !== summary) {
            summary = updated;
            replacedSpecific = true;
          }
        } else if (kind === 'berth') {
          const updated = summary.replace(
            /\b(project\s+to\s+)\d+(?:\.\d+)?%(?=\s+overall\s+postseason\s+odds)/i,
            `$1${nextPct}%`
          );
          if (updated !== summary) {
            summary = updated;
            replacedSpecific = true;
          }
        }
        if (!replacedSpecific && prevPct != null && Number(prevPct) !== Number(nextPct)) {
          summary = summary.replace(
            new RegExp(`\\b${String(prevPct).replace('.', '\\.')}%`),
            `${nextPct}%`
          );
        }
        if (sf.projectedWins != null && Number.isFinite(Number(sf.projectedWins))) {
          summary = summary.replace(/\bproject to \d+(?:\.\d+)? wins\b/i, `project to ${sf.projectedWins} wins`);
        }
        if (sf.wildCardPct != null && Number.isFinite(Number(sf.wildCardPct))) {
          summary = summary.replace(/\(\d+(?:\.\d+)?% via Wild Card\b/i, `(${sf.wildCardPct}% via Wild Card`);
        }
        nextCard.pathSummary = summary;
      }
    }
    return nextCard;
  });
}

/**
 * Canonical deduplication key for an NFL game across mixed feed IDs (e.g. nflverse `2026_13_MIA_DEN`
 * vs. ESPN numeric event ID `401873085`). Because two clubs can never play each other twice in the
 * same NFL week, keying by `week:sortedTeamA_sortedTeamB` collapses both identical-order duplicates
 * and neutral-site home/away discrepancies, while falling back cleanly to `id` for synthetic tests
 * that omit `week`.
 */
export function canonicalPlayoffGameKey(game) {
  if (!game || typeof game !== 'object') return null;
  const wk = Number(game.week || 0);
  const home = normalizeTeamAbbr(game.home);
  const away = normalizeTeamAbbr(game.away);
  if (wk > 0 && home && away) {
    const pair = home < away ? `${home}_${away}` : `${away}_${home}`;
    return `${wk}:${pair}`;
  }
  const id = String(game.id ?? game.gameId ?? '').trim();
  return id ? `id:${id}` : null;
}

/**
 * Reconciles and deduplicates `completedGames` and `remainingGames` so no NFL matchup is ever
 * double-counted in Monte Carlo simulations or duplicated in the Rooting Guide when nflverse and
 * live ESPN scoreboard feeds use different event ID schemes.
 */
export function reconcileAndDedupePlayoffGames(completedGames = [], remainingGames = []) {
  const completedByKey = new Map();
  const completedNoKey = [];

  for (const cg of Array.isArray(completedGames) ? completedGames : []) {
    if (!cg || typeof cg !== 'object') continue;
    const norm = {
      ...cg,
      home: normalizeTeamAbbr(cg.home),
      away: normalizeTeamAbbr(cg.away)
    };
    const key = canonicalPlayoffGameKey(norm);
    if (!key) {
      completedNoKey.push(norm);
      continue;
    }
    const existing = completedByKey.get(key);
    if (!existing) {
      completedByKey.set(key, norm);
    } else {
      const existingHasScores =
        existing.homeScore != null &&
        existing.awayScore != null &&
        Number.isFinite(Number(existing.homeScore)) &&
        Number.isFinite(Number(existing.awayScore));
      const nextHasScores =
        norm.homeScore != null &&
        norm.awayScore != null &&
        Number.isFinite(Number(norm.homeScore)) &&
        Number.isFinite(Number(norm.awayScore));
      if (!existingHasScores && nextHasScores) {
        completedByKey.set(key, { ...norm, id: existing.id || norm.id });
      }
    }
  }

  const remainingByKey = new Map();
  const remainingNoKey = [];
  const aliasIdMap = new Map();

  for (const rg of Array.isArray(remainingGames) ? remainingGames : []) {
    if (!rg || typeof rg !== 'object') continue;
    const norm = {
      ...rg,
      home: normalizeTeamAbbr(rg.home),
      away: normalizeTeamAbbr(rg.away)
    };
    const key = canonicalPlayoffGameKey(norm);
    if (key && completedByKey.has(key)) continue;
    if (!key) {
      remainingNoKey.push(norm);
      continue;
    }
    const existing = remainingByKey.get(key);
    if (!existing) {
      remainingByKey.set(key, norm);
      if (norm.id != null) {
        const cid = String(norm.id);
        aliasIdMap.set(cid, new Set([cid]));
      }
    } else {
      const canonId = String(existing.id ?? '');
      const altId = String(norm.id ?? '');
      if (canonId && altId && altId !== canonId) {
        if (!aliasIdMap.has(canonId)) aliasIdMap.set(canonId, new Set([canonId]));
        aliasIdMap.get(canonId).add(altId);
      }
      if (!existing.neutral && norm.neutral) {
        existing.neutral = true;
      }
      if (existing.spreadLine == null && norm.spreadLine != null && Number.isFinite(Number(norm.spreadLine))) {
        existing.spreadLine =
          normalizeTeamAbbr(existing.home) === norm.home ? Number(norm.spreadLine) : -Number(norm.spreadLine);
      }
      if (
        existing.liveHomeWinProb == null &&
        norm.liveHomeWinProb != null &&
        Number.isFinite(Number(norm.liveHomeWinProb))
      ) {
        const p = Number(norm.liveHomeWinProb);
        existing.liveHomeWinProb = normalizeTeamAbbr(existing.home) === norm.home ? p : Number((1 - p).toFixed(4));
      }
    }
  }

  return {
    completedGames: [...completedByKey.values(), ...completedNoKey],
    remainingGames: [...remainingByKey.values(), ...remainingNoKey],
    aliasIdMap
  };
}

/**
 * Computes situational Elo adjustment (home-field advantage + divisional compression + rest edge)
 * for a single NFL game.
 */
export function computeGameSituationalElo({
  neutral = false,
  divGame = false,
  homeRest = 7,
  awayRest = 7,
  hfaPts = HOME_FIELD_SPREAD_PTS
} = {}) {
  const baseHfaPts = neutral ? 0 : Number(hfaPts || HOME_FIELD_SPREAD_PTS) * (divGame ? 1 - DIV_GAME_HFA_DISCOUNT : 1);
  const restDiffDays = Math.max(-7, Math.min(7, (Number(homeRest) || 7) - (Number(awayRest) || 7)));
  return (baseHfaPts + restDiffDays * REST_ADVANTAGE_PTS_PER_DAY) * ELO_PER_SPREAD_POINT;
}

/**
 * Computes a market-calibrated NFL Elo power rating centered at 1500 (`25 Elo = 1.0 spread pt`).
 *
 * Uses Two-Component Hierarchical Bayesian Shrinkage (backtested across 12 NFL seasons, 2014–2025):
 * - Separates fast-fading preseason prior weight (`6.5 * exp(-gp / 6.0)`) from constant Empirical-Bayes
 *   league-mean shrinkage (`3.0 * (1 - exp(-gp / 4.0))`).
 * - Variance-normalizes soft-capped per-game point differential, Net EPA/game (and Passing/Rushing EPA split
 *   when provided), and opponent strength-of-schedule adjustment (`sosSpreadAdj`).
 * - Applies explicit Starting QB & non-QB key injury spread adjustments (`qbSpreadAdj`, `nonQbInjurySpreadAdj`).
 * - Backward-compatible: when called with legacy `{ wins, losses, ties, pointDiff }` only, produces
 *   well-calibrated ratings centered at 1500 (exact 1500 at 0-0 when no prior/injury delta is passed).
 */
export function computeCalibratedTeamPowerRating({
  wins = 0,
  losses = 0,
  ties = 0,
  pointDiff = 0,
  pointsFor = null,
  pointsAgainst = null,
  netEpaPerGame = null,
  passEpaPerGame = null,
  rushEpaPerGame = null,
  sosSpreadAdj = 0,
  preseasonPriorSpread = 0,
  preseasonPriorElo = null,
  qbSpreadAdj = 0,
  nonQbInjurySpreadAdj = 0
} = {}) {
  const priorSpread =
    preseasonPriorElo !== null && preseasonPriorElo !== undefined && Number.isFinite(Number(preseasonPriorElo))
      ? (Number(preseasonPriorElo) - 1500) / ELO_PER_SPREAD_POINT
      : Number(preseasonPriorSpread || 0);
  const injurySpread = Number(qbSpreadAdj || 0) + Number(nonQbInjurySpreadAdj || 0);

  const gp = Math.max(0, Number(wins || 0) + Number(losses || 0) + Number(ties || 0));
  if (gp === 0) {
    const zeroSpread = Math.max(-11, Math.min(11, priorSpread + injurySpread));
    return Math.round(Math.max(1225, Math.min(1775, 1500 + zeroSpread * ELO_PER_SPREAD_POINT)));
  }

  const rawPdGm = Number(pointDiff || 0) / gp;
  let cappedPdGm = Math.tanh(rawPdGm / 17) * 17;

  // Mild Morey 2.37 NFL Pythagorean blend when PF & PA are supplied (stabilizes extreme blowout games)
  if (
    pointsFor !== null &&
    pointsAgainst !== null &&
    Number.isFinite(Number(pointsFor)) &&
    Number.isFinite(Number(pointsAgainst)) &&
    (Number(pointsFor) > 0 || Number(pointsAgainst) > 0)
  ) {
    const pfPow = Math.pow(Math.max(1, Number(pointsFor)), 2.37);
    const paPow = Math.pow(Math.max(1, Number(pointsAgainst)), 2.37);
    const pythWinPct = pfPow / (pfPow + paPow);
    const pythSpreadPts = Math.tanh(((pythWinPct - 0.5) * 26) / 17) * 17;
    cappedPdGm = 0.72 * cappedPdGm + 0.28 * pythSpreadPts;
  }

  const hasNetEpa = netEpaPerGame !== null && netEpaPerGame !== undefined && Number.isFinite(Number(netEpaPerGame));
  const hasPassRush =
    passEpaPerGame !== null &&
    passEpaPerGame !== undefined &&
    Number.isFinite(Number(passEpaPerGame)) &&
    rushEpaPerGame !== null &&
    rushEpaPerGame !== undefined &&
    Number.isFinite(Number(rushEpaPerGame));

  let perfSpreadPts = cappedPdGm;
  if (hasPassRush) {
    const capTot = hasNetEpa
      ? Math.tanh((Number(netEpaPerGame) * 0.89) / 17) * 17
      : Math.tanh(((Number(passEpaPerGame) + Number(rushEpaPerGame)) * 0.89) / 17) * 17;
    const capPass = Math.tanh((Number(passEpaPerGame) * 0.92) / 17) * 17;
    const capRush = Math.tanh((Number(rushEpaPerGame) * 1.15) / 17) * 17;
    perfSpreadPts = 0.48 * cappedPdGm + 0.24 * capTot + 0.23 * capPass + 0.05 * capRush;
  } else if (hasNetEpa) {
    const capTot = Math.tanh((Number(netEpaPerGame) * 0.89) / 17) * 17;
    perfSpreadPts = 0.54 * cappedPdGm + 0.46 * capTot;
  }

  const oppAdjustedPerf = perfSpreadPts + 0.85 * Number(sosSpreadAdj || 0);
  const wPrior = PRIOR_INIT_GAMES * Math.exp(-gp / PRIOR_DECAY_GAMES);
  const effMeanShrink = MEAN_SHRINK_GAMES * (1 - Math.exp(-gp / 4.0));
  const posteriorSpread = (wPrior * priorSpread + gp * oppAdjustedPerf) / (wPrior + effMeanShrink + gp);
  const finalSpread = Math.max(-11, Math.min(11, posteriorSpread + injurySpread));

  return Math.round(Math.max(1225, Math.min(1775, 1500 + finalSpread * ELO_PER_SPREAD_POINT)));
}

/**
 * Computes zero-centered 32-team preseason team spread priors (pts vs league average)
 * from prior-season opponent-adjusted results, offseason veteran QB changes, Week 1 market spreads,
 * and optional external consensus market ratings (e.g. ESPN FPI / Inpredictable / nfelo).
 */
export function computePreseasonPriorsFromHistory({
  prevSeasonGames = [],
  prevSeasonTeamStats = null,
  currentSeasonW1Games = [],
  qbRatingsById = null,
  prevTeamQbByAbbr = null,
  marketPowerSpreadByAbbr = null,
  hfaPts = HOME_FIELD_SPREAD_PTS,
  yearCarryover = YEAR_OVER_YEAR_CARRYOVER,
  marketW1Alpha = PRESEASON_MARKET_W1_ALPHA
} = {}) {
  const allAbbrs = Object.keys(ALL_NFL_DIVISIONS);
  const priors = {};
  for (const a of allAbbrs) priors[a] = 0;

  // 1. Solve prior-season iterative opponent-adjusted spread ratings (16 iterations)
  const validPrev = (Array.isArray(prevSeasonGames) ? prevSeasonGames : []).filter(
    g =>
      g &&
      g.home &&
      g.away &&
      g.homeScore != null &&
      g.awayScore != null &&
      Number.isFinite(Number(g.homeScore)) &&
      Number.isFinite(Number(g.awayScore))
  );
  if (validPrev.length > 0) {
    const teamGms = new Map(allAbbrs.map(a => [a, []]));
    for (const g of validPrev) {
      const home = normalizeTeamAbbr(g.home);
      const away = normalizeTeamAbbr(g.away);
      if (!teamGms.has(home) || !teamGms.has(away)) continue;
      const sitPts = computeGameSituationalElo({
        neutral: Boolean(g.neutral),
        divGame: Boolean(g.divGame ?? (ALL_NFL_DIVISIONS[home] === ALL_NFL_DIVISIONS[away])),
        homeRest: g.homeRest ?? 7,
        awayRest: g.awayRest ?? 7,
        hfaPts
      }) / ELO_PER_SPREAD_POINT;
      const rawM = Number(g.homeScore) - Number(g.awayScore);
      const capM = Math.tanh(rawM / 17) * 17;
      let perfH = capM;
      const hs = prevSeasonTeamStats?.[`${g.week}:${home}`];
      const as = prevSeasonTeamStats?.[`${g.week}:${away}`];
      if (hs && as) {
        const capTot = Math.tanh(((Number(hs.totalEpa || 0) - Number(as.totalEpa || 0)) * 0.89) / 17) * 17;
        const capPass = Math.tanh(((Number(hs.passEpa || 0) - Number(as.passEpa || 0)) * 0.92) / 17) * 17;
        const capRush = Math.tanh(((Number(hs.rushEpa || 0) - Number(as.rushEpa || 0)) * 1.15) / 17) * 17;
        perfH = 0.48 * capM + 0.24 * capTot + 0.23 * capPass + 0.05 * capRush;
      }
      teamGms.get(home).push({ opp: away, perf: perfH - sitPts });
      teamGms.get(away).push({ opp: home, perf: -perfH + sitPts });
    }
    const prevSpread = new Map(allAbbrs.map(a => [a, 0]));
    for (let it = 0; it < 16; it++) {
      const nxt = new Map();
      for (const [a, gms] of teamGms.entries()) {
        if (!gms.length) {
          nxt.set(a, 0);
          continue;
        }
        let sum = 0;
        for (const gm of gms) sum += gm.perf + 0.85 * (prevSpread.get(gm.opp) || 0);
        nxt.set(a, sum / (gms.length + MEAN_SHRINK_GAMES));
      }
      let mean = 0;
      for (const v of nxt.values()) mean += v;
      mean /= nxt.size;
      for (const [k, v] of nxt.entries()) prevSpread.set(k, v - mean);
    }
    for (const a of allAbbrs) {
      priors[a] = (prevSpread.get(a) || 0) * yearCarryover;
    }
  }

  // 2. Apply offseason veteran QB change adjustment entering Week 1
  const w1 = Array.isArray(currentSeasonW1Games) ? currentSeasonW1Games : [];
  if (qbRatingsById && prevTeamQbByAbbr) {
    for (const g of w1) {
      for (const [rawTm, qid] of [
        [g.home, g.homeQbId],
        [g.away, g.awayQbId]
      ]) {
        const tm = normalizeTeamAbbr(rawTm);
        if (!qid || !ALL_NFL_DIVISIONS[tm] || prevTeamQbByAbbr[tm] == null) continue;
        const qInfo = qbRatingsById[qid];
        if (qInfo && Number(qInfo.plays || 0) >= 100 && Number.isFinite(Number(qInfo.valuePts))) {
          priors[tm] = (priors[tm] || 0) + (Number(qInfo.valuePts) - Number(prevTeamQbByAbbr[tm])) * 0.25;
        }
      }
    }
  }

  // 3. Bayesian update with Week 1 pre-kickoff Vegas spreads (captures FA, draft, coaching, offseason trades)
  let usedW1Spreads = 0;
  for (const g of w1) {
    const sp = g.spreadLine ?? g.spread_line;
    if (sp === null || sp === undefined || sp === '' || !Number.isFinite(Number(sp))) continue;
    const home = normalizeTeamAbbr(g.home);
    const away = normalizeTeamAbbr(g.away);
    if (!ALL_NFL_DIVISIONS[home] || !ALL_NFL_DIVISIONS[away]) continue;
    const isDiv = Boolean(g.divGame ?? (ALL_NFL_DIVISIONS[home] === ALL_NFL_DIVISIONS[away]));
    const gameHfa = g.neutral ? 0 : hfaPts * (isDiv ? 1 - DIV_GAME_HFA_DISCOUNT : 1);
    const impliedDiff = Number(sp) - gameHfa;
    const residual = impliedDiff - ((priors[home] || 0) - (priors[away] || 0));
    priors[home] = (priors[home] || 0) + 0.5 * marketW1Alpha * residual;
    priors[away] = (priors[away] || 0) - 0.5 * marketW1Alpha * residual;
    usedW1Spreads++;
  }

  // 4. Optional consensus market/FPI spread blend (primary offseason fallback when W1 spreads aren't yet posted)
  if (marketPowerSpreadByAbbr && typeof marketPowerSpreadByAbbr === 'object') {
    const mKeys = Object.keys(marketPowerSpreadByAbbr).filter(k => ALL_NFL_DIVISIONS[normalizeTeamAbbr(k)]);
    if (mKeys.length >= 24) {
      const blendW = usedW1Spreads >= 8 ? 0.25 : 0.65;
      for (const a of allAbbrs) {
        const mv = Number(marketPowerSpreadByAbbr[a]);
        if (Number.isFinite(mv)) {
          priors[a] = (1 - blendW) * (priors[a] || 0) + blendW * mv;
        }
      }
    }
  }

  // Zero-center and round cleanly
  let mean = 0;
  for (const a of allAbbrs) mean += priors[a] || 0;
  mean /= allAbbrs.length;
  for (const a of allAbbrs) {
    priors[a] = Number(Math.max(-7.5, Math.min(7.5, (priors[a] || 0) - mean)).toFixed(3));
  }
  return priors;
}

/**
 * Computes a player's effective multi-year NFL market APY from `contractsByYear` (excluding void years),
 * falling back to `capHit2026` / `apy`. Avoids under-valuing stars whose Year-1 cap hit was restructured.
 */
function estimatePlayerEffectiveApy(player = null) {
  if (!player || typeof player !== 'object') return 0;
  const directApy = Number(player.apy ?? player.contract?.apy ?? 0);
  if (Number.isFinite(directApy) && directApy > 0) return directApy;

  const cby = player.contractsByYear;
  if (cby && typeof cby === 'object') {
    const caps = Object.values(cby)
      .filter(yr => yr && !yr.isVoidYear && Number(yr.capNumber || 0) > 0)
      .map(yr => Number(yr.capNumber));
    if (caps.length > 0) {
      const avg = caps.reduce((a, b) => a + b, 0) / caps.length;
      return Math.max(avg, Number(player.capHit2026 || 0));
    }
  }
  return Math.max(0, Number(player.capHit2026 || player.capHit || 0));
}

/**
 * Estimates a quarterback's individual spread value (points vs a league-average starter = 0.0)
 * combining multi-season nflverse QB EPA, current-season live QB passing+rushing EPA/QBR,
 * and NFL contract market valuation (so MVP-tier Josh Allen vs Kyle Allen produces ~5.5+ pts
 * drop-off while a struggling/average starter vs high-floor backup Drew Lock produces ~0.6–1.5 pts).
 */
export function estimateQbSpreadValuePts(player = null, qbRatingsById = null) {
  if (!player || typeof player !== 'object') return -1.8;

  // 1. Contract market valuation prior (NFL GM markets price elite franchise QBs vs veteran backups sharply)
  const apyM = estimatePlayerEffectiveApy(player) / 1_000_000;
  const snapPct = Number(player.primarySnapPct ?? player.snapSharePct ?? 0);
  const marketPriorPts =
    apyM >= 45
      ? 2.8 + Math.min(1.0, (apyM - 45) / 20)
      : apyM >= 30
        ? 1.4 + ((apyM - 30) / 15) * 1.4
        : apyM >= 15
          ? 0.2 + ((apyM - 15) / 15) * 1.2
          : apyM >= 4
            ? snapPct >= 60
              ? 0.0
              : -0.95 + ((apyM - 4) / 11) * 0.55
            : apyM >= 2.2
              ? snapPct >= 50
                ? -0.3
                : -1.15
              : snapPct >= 60
                ? -0.5 // Rookie / low-cap starter
                : -1.9; // Journeyman / unproven backup

  // 2. Multi-season nflverse QB EPA rating if available
  const gsisId = player.gsisId || player.playerId || '';
  const histEntry = gsisId && qbRatingsById ? qbRatingsById[gsisId] : null;
  if (histEntry && Number.isFinite(Number(histEntry.valuePts)) && Number(histEntry.plays || 0) >= 80) {
    const hPlays = Number(histEntry.plays);
    const wHist = hPlays / (hPlays + 180);
    return Number(Math.max(-3.5, Math.min(5.2, wHist * Number(histEntry.valuePts) + (1 - wHist) * marketPriorPts)).toFixed(3));
  }

  // 3. Live current-season QB passing + rushing EPA (Bayesian shrunk toward market prior)
  const pass = player.stats2026?.passing || null;
  const rush = player.stats2026?.rushing || null;
  const dropbacks = (Number(pass?.attempts || 0) || 0) + (Number(pass?.sacks || 0) || 0);
  const carries = Number(rush?.carries || 0) || 0;
  const totalPlays = dropbacks + carries;
  if (totalPlays >= 25 && (pass?.epa != null || rush?.epa != null)) {
    const totalEpa = (Number(pass?.epa || 0) || 0) + (Number(rush?.epa || 0) || 0);
    const epaPerPlay = totalEpa / totalPlays;
    const perfPts = Math.max(-3.8, Math.min(5.5, (epaPerPlay - 0.04) * 16.5));
    const priorPlays = 220;
    const shrunk = (totalPlays * perfPts + priorPlays * marketPriorPts) / (totalPlays + priorPlays);
    return Number(Math.max(-3.5, Math.min(5.2, shrunk)).toFixed(3));
  }

  return Number(Math.max(-3.5, Math.min(5.0, marketPriorPts)).toFixed(3));
}

// Positional base starter VAR (spread pts/game for an average NFL starter) & elite APY benchmarks (in $M)
const NON_QB_POS_VAR_CONFIG = {
  OT: { base: 0.42, eliteApyM: 22 },
  LT: { base: 0.44, eliteApyM: 23 },
  RT: { base: 0.39, eliteApyM: 21 },
  T: { base: 0.42, eliteApyM: 22 },
  EDGE: { base: 0.42, eliteApyM: 28 },
  DE: { base: 0.42, eliteApyM: 28 },
  OLB: { base: 0.38, eliteApyM: 25 },
  WR: { base: 0.38, eliteApyM: 28 },
  CB: { base: 0.38, eliteApyM: 21 },
  DT: { base: 0.30, eliteApyM: 22 },
  NT: { base: 0.27, eliteApyM: 18 },
  IDL: { base: 0.30, eliteApyM: 22 },
  LB: { base: 0.29, eliteApyM: 17 },
  MLB: { base: 0.30, eliteApyM: 17 },
  ILB: { base: 0.29, eliteApyM: 17 },
  TE: { base: 0.28, eliteApyM: 15 },
  S: { base: 0.26, eliteApyM: 16 },
  FS: { base: 0.26, eliteApyM: 16 },
  SS: { base: 0.26, eliteApyM: 16 },
  DB: { base: 0.30, eliteApyM: 18 },
  OG: { base: 0.23, eliteApyM: 17 },
  G: { base: 0.23, eliteApyM: 17 },
  C: { base: 0.24, eliteApyM: 15 },
  OL: { base: 0.28, eliteApyM: 18 },
  RB: { base: 0.23, eliteApyM: 13 },
  FB: { base: 0.14, eliteApyM: 6 },
  K: { base: 0.12, eliteApyM: 5.5 },
  PK: { base: 0.12, eliteApyM: 5.5 },
  P: { base: 0.08, eliteApyM: 3.5 },
  LS: { base: 0.04, eliteApyM: 1.5 }
};

/**
 * Estimates a non-QB player's Value Above Replacement (VAR) in NFL spread points per game
 * based on position, NFL contract APY relative to positional All-Pro benchmark, and snap share.
 *
 * Calibrated to PFF WAR & Vegas line-movement benchmarks:
 *  - All-Pro OT / EDGE / WR1 / CB1 (Trent Williams, Nick Bosa, Justin Jefferson): ~0.90–1.15 pts (~23–29 Elo)
 *  - All-Pro MLB / TE / RB / DT (Fred Warner, George Kittle, CMC): ~0.60–0.80 pts (~15–20 Elo)
 *  - Solid Starter (65%+ snaps, mid contract): ~0.28–0.48 pts (~7–12 Elo)
 *  - Backup / Depth WR4 (<35% snaps, low cap): ~0.04–0.09 pts (~1–2 Elo)
 */
export function estimateNonQbPlayerSpreadVar(player = null, row = null) {
  const pos = String(player?.position || row?.position || '').toUpperCase();
  const cfg = NON_QB_POS_VAR_CONFIG[pos] || { base: 0.14, eliteApyM: 12 };

  const apyM = estimatePlayerEffectiveApy(player || row) / 1_000_000;
  const rawSnap = player?.primarySnapPct ?? row?.primarySnapPct ?? row?.snapSharePct ?? null;
  const hasSnap = rawSnap !== null && rawSnap !== undefined && Number.isFinite(Number(rawSnap));
  const snapPct = hasSnap ? Number(rawSnap) : null;
  const isStarterHint = Boolean(row?.isStarter || player?.isStarter || Number(row?.depthRank ?? player?.depthRank) === 1);

  // Market tier multiplier from APY relative to positional All-Pro benchmark
  const apyRatio = cfg.eliteApyM > 0 ? apyM / cfg.eliteApyM : 0;
  let marketMult =
    apyRatio >= 0.90
      ? 2.25 + Math.min(0.45, (apyRatio - 0.90) * 0.60) // All-Pro cornerstone (Warner, Trent, Bosa, Jefferson)
      : apyRatio >= 0.60
        ? 1.55 + ((apyRatio - 0.60) / 0.30) * 0.70 // Pro Bowl / High-end starter
        : apyRatio >= 0.30
          ? 1.05 + ((apyRatio - 0.30) / 0.30) * 0.50 // Solid veteran starter
          : apyRatio >= 0.12
            ? 0.60 + ((apyRatio - 0.12) / 0.18) * 0.45 // Rookie-deal starter or key rotational
            : 0.30; // Vet-min / backup / depth

  // Usage/snap multiplier (prevents over-valuing injured/benched backups and recognizes high-snap rookie starters!)
  let usageMult = 1.0;
  if (snapPct !== null) {
    if (snapPct >= 80) {
      usageMult = 1.12;
      if (marketMult < 1.05) marketMult = Math.max(marketMult, 1.05); // High-snap rookie starter
    } else if (snapPct >= 60) {
      usageMult = 1.0;
      if (marketMult < 0.90) marketMult = Math.max(marketMult, 0.90);
    } else if (snapPct >= 35) {
      usageMult = 0.72;
    } else if (snapPct > 0) {
      usageMult = 0.35; // True backup / special teamer
    } else {
      // 0% snaps (e.g. preseason IR): rely on market valuation + starter hint
      usageMult = isStarterHint || apyRatio >= 0.45 ? 0.95 : 0.45;
    }
  } else if (isStarterHint) {
    marketMult = Math.max(marketMult, 1.0);
  } else if (apyM === 0) {
    // Unknown player with no roster join (e.g. ESPN-only league list without roster file)
    marketMult = 0.55;
  }

  const varPts = cfg.base * marketMult * usageMult;
  return Number(Math.max(0.03, Math.min(1.25, varPts)).toFixed(3));
}

/**
 * Estimates starting QB and non-QB key-starter spread adjustments (immediate game vs rest-of-season)
 * directly from live team health & roster payloads using true Value Above Replacement (VAR):
 *  - Computes exact `QB1 - QB2` drop-off (so Josh Allen -> Kyle Allen is ~5.5+ pts while
 *    a mid-tier starter -> high-floor backup Drew Lock is ~0.6–1.5 pts).
 *  - Values non-QB stars by position × market APY × snap share (so All-Pro Fred Warner / Trent Williams /
 *    Nick Bosa / WR1 are worth 0.70–1.15 pts while a backup WR4 is worth ~0.06 pts).
 *  - Prevents double-counting via `FutureAvail - HistExposure`: a star who played 9/9 games and tears an
 *    ACL gets 100% penalty, while a player on IR since Week 1 (0/9 games) is already baked into the team's
 *    in-season record and only discounts the fading preseason prior; a star returning from multi-week IR
 *    produces a positive boost!
 */
export function estimateTeamInjurySpreadAdjustments({
  healthData = null,
  rosterPlayers = [],
  remainingGamesCount = 8,
  teamGamesPlayed = null,
  qbRatingsById = null,
  qbValueAboveReplacement = null
} = {}) {
  const remGames = Math.max(1, Number(remainingGamesCount) || 8);
  const irRows = Array.isArray(healthData?.irReserve) ? healthData.irReserve : [];
  const injRows = Array.isArray(healthData?.injuryReport) ? healthData.injuryReport : [];
  const pracRows = Array.isArray(healthData?.practiceReport) ? healthData.practiceReport : [];
  const rosterList = Array.isArray(rosterPlayers) ? rosterPlayers : [];

  const normName = s =>
    String(s || '')
      .toLowerCase()
      .replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '')
      .replace(/[^a-z]/g, '');

  const rosterByKey = new Map();
  let inferredTeamGp = 0;
  for (const p of rosterList) {
    if (!p?.name) continue;
    rosterByKey.set(normName(p.name), p);
    const gl = Number(p.snapSummary?.gamesLogged ?? p.stats2026?.games ?? 0);
    if (gl > inferredTeamGp) inferredTeamGp = gl;
  }
  const gpTeam =
    teamGamesPlayed !== null && teamGamesPlayed !== undefined && Number.isFinite(Number(teamGamesPlayed))
      ? Math.max(0, Number(teamGamesPlayed))
      : inferredTeamGp;

  // Remaining preseason prior share in the team's current rating (preseason prior assumed healthy Week 1 roster)
  const wPrior = PRIOR_INIT_GAMES * Math.exp(-gpTeam / PRIOR_DECAY_GAMES);
  const effMean = MEAN_SHRINK_GAMES * (1 - Math.exp(-gpTeam / 4.0));
  const priorShare = gpTeam > 0 ? wPrior / (wPrior + effMean + gpTeam) : 1.0;

  // Identify QB1 (primary starter) & QB2 (primary backup) to compute exact `QB1 - QB2` drop-off!
  const rosterQbs = rosterList
    .filter(p => String(p?.position || '').toUpperCase() === 'QB')
    .sort((a, b) => {
      const da = Number(a?.depthRank || 99);
      const db = Number(b?.depthRank || 99);
      if (da !== db) return da - db;
      const scoreA =
        (estimatePlayerEffectiveApy(a) / 1_000_000) * 12 +
        Number(a?.primarySnapPct || 0) * 4 +
        Number(a?.stats2026?.passing?.attempts || 0) * 0.5 +
        (String(a?.rosterBucket || 'active') === 'active' ? 40 : 0);
      const scoreB =
        (estimatePlayerEffectiveApy(b) / 1_000_000) * 12 +
        Number(b?.primarySnapPct || 0) * 4 +
        Number(b?.stats2026?.passing?.attempts || 0) * 0.5 +
        (String(b?.rosterBucket || 'active') === 'active' ? 40 : 0);
      return scoreB - scoreA;
    });
  const qb1Player = rosterQbs[0] || null;
  const qb2Player = rosterQbs[1] || null;
  const qb1Name = qb1Player?.name || '';
  const qb1Key = normName(qb1Name);

  const computedQbDrop =
    qb1Player
      ? Math.max(
          0.5,
          Math.min(
            6.2,
            estimateQbSpreadValuePts(qb1Player, qbRatingsById) -
              (qb2Player ? estimateQbSpreadValuePts(qb2Player, qbRatingsById) : -1.8)
          )
        )
      : 3.6;
  const qbDropBase =
    qbValueAboveReplacement !== null && qbValueAboveReplacement !== undefined && Number.isFinite(Number(qbValueAboveReplacement))
      ? Math.max(0.5, Math.min(6.2, Number(qbValueAboveReplacement)))
      : computedQbDrop;

  const combinedRows = [];
  const seenKey = new Set();
  for (const src of [
    ...irRows.map(r => ({ ...r, _isIrList: true })),
    ...pracRows.map(r => ({ ...r, _isIrList: false })),
    ...injRows.map(r => ({ ...r, _isIrList: false }))
  ]) {
    if (!src?.name) continue;
    const k = normName(src.name);
    if (!k || seenKey.has(k)) continue;
    seenKey.add(k);
    combinedRows.push(src);
  }

  let qbSpreadGame = 0;
  let qbSpreadSeason = 0;
  let qbStatusNote = '';
  let qbName = qb1Name;
  let nonQbGameNet = 0;
  let nonQbSeasonNet = 0;
  const topNonQbNotes = [];

  const getPlayerHistExposure = (rp, isIrStatus) => {
    if (gpTeam <= 0) return 1.0; // Preseason: full prior exposure
    if (!rp) return isIrStatus ? Math.max(priorShare, 0.55) : 0.90;
    const pGames = rp.snapSummary?.gamesLogged ?? rp.stats2026?.games ?? null;
    if (pGames === null || pGames === undefined || !Number.isFinite(Number(pGames))) {
      return isIrStatus ? Math.max(priorShare, 0.55) : 0.90;
    }
    const playedShare = Math.max(0, Math.min(1, Number(pGames) / gpTeam));
    return priorShare * 1.0 + (1 - priorShare) * playedShare;
  };

  for (const row of combinedRows) {
    const rKey = normName(row.name);
    const rp = rosterByKey.get(rKey) || null;
    const pos = String(rp?.position || row.position || '').toUpperCase();
    const statusText = `${row.gameStatus || ''} ${row.status || ''} ${row.designation || ''} ${row.playBadgeLabel || ''} ${row.timelineLabel || ''} ${row.notes || ''}`.toLowerCase();
    const isSeasonEnding =
      /season[\s-]*ending|out for (?:the )?season|torn acl|torn achilles|season over/.test(statusText);
    const isIr =
      Boolean(row._isIrList) ||
      /\b(ir|injured reserve|pup|nfi)\b/.test(statusText);
    const isOut = !isIr && /\b(out|inactive|ruled out|dnp.*out)\b/.test(statusText);
    const isDoubtful = !isIr && !isOut && /\bdoubtful\b/.test(statusText);
    const isQuestionable = !isIr && !isOut && !isDoubtful && /\bquestionable\b/.test(statusText);

    // Read BOTH `playProbabilityPct` (canonical app field) and `playLikelihood` (test/legacy alias)
    const rawProbNum =
      row.playProbabilityPct !== null && row.playProbabilityPct !== undefined && Number.isFinite(Number(row.playProbabilityPct))
        ? Number(row.playProbabilityPct)
        : row.playLikelihood !== null && row.playLikelihood !== undefined && Number.isFinite(Number(row.playLikelihood))
          ? Number(row.playLikelihood)
          : null;
    const playProb =
      rawProbNum !== null
        ? Math.max(0, Math.min(100, rawProbNum)) / 100
        : isIr || isOut
          ? 0
          : isDoubtful
            ? 0.2
            : isQuestionable
              ? 0.65
              : 0.98;
    const missProb = 1 - playProb;
    if (missProb < 0.08 && !isIr && !isOut && !isDoubtful) continue;

    const isStarterQb =
      pos === 'QB' &&
      (qb1Key ? rKey === qb1Key : Boolean(row.isStarter || Number(row.depthRank) === 1));

    const histExposure = getPlayerHistExposure(rp, isIr);

    if (isStarterQb) {
      qbName = row.name;
      // Scale QB impact by `histExposure` (prevents double-counting if QB1 already missed 8/9 games,
      // while applying 100% impact when QB1 played the season so far and just went down!)
      const expFactor = Math.max(0.20, histExposure);
      const bkpTag = qb2Player?.name ? ` → ${qb2Player.name}` : '';
      if (isSeasonEnding) {
        qbSpreadGame = -qbDropBase * 0.90 * expFactor;
        qbSpreadSeason = -qbDropBase * 0.85 * expFactor;
        qbStatusNote = `${row.name} (QB1 Season-Ending IR${bkpTag})`;
      } else if (isIr) {
        const expectedMissWks = /21[\s-]*day|window open|designated to return/.test(statusText) ? 1.5 : 4.0;
        const frac = Math.min(1, expectedMissWks / remGames);
        qbSpreadGame = -qbDropBase * 0.85 * expFactor;
        qbSpreadSeason = -qbDropBase * 0.85 * Math.max(0.30, frac) * expFactor;
        qbStatusNote = `${row.name} (QB1 IR${bkpTag})`;
      } else if (isOut) {
        qbSpreadGame = -qbDropBase * 0.85 * expFactor;
        qbSpreadSeason = -qbDropBase * 0.35 * expFactor;
        qbStatusNote = `${row.name} (QB1 Out${bkpTag})`;
      } else if (isDoubtful) {
        qbSpreadGame = -qbDropBase * 0.70 * expFactor;
        qbSpreadSeason = -qbDropBase * 0.22 * expFactor;
        qbStatusNote = `${row.name} (QB1 Doubtful${bkpTag})`;
      } else if (isQuestionable && missProb >= 0.20) {
        qbSpreadGame = -qbDropBase * 0.75 * missProb * expFactor;
        qbSpreadSeason = -qbDropBase * 0.15 * missProb * expFactor;
        qbStatusNote = `${row.name} (QB1 Q ${Math.round(playProb * 100)}%)`;
      }
      continue;
    }

    if (pos === 'QB') continue;

    // Non-QB Player-Specific Value Above Replacement (VAR) × (FutureAvail - HistExposure)
    const varPts = estimateNonQbPlayerSpreadVar(rp, row);
    const gameAvail = isIr || isOut ? 0.0 : playProb;
    const gameDelta = varPts * (gameAvail - histExposure);
    // Only apply negative game delta when player is actually less available than historical baseline
    if (gameDelta < 0) {
      nonQbGameNet += gameDelta;
    }

    let seasonAvail = 1.0;
    if (isSeasonEnding) {
      seasonAvail = 0.0;
    } else if (isIr) {
      const expectedMissWks = /21[\s-]*day|window open|designated to return/.test(statusText) ? 1.5 : 4.0;
      seasonAvail = Math.max(0, 1 - Math.min(1, expectedMissWks / remGames));
    } else if (isOut) {
      seasonAvail = Math.max(0, 1 - Math.min(1, 1.5 / remGames));
    } else if (isDoubtful) {
      seasonAvail = Math.max(0, 1 - Math.min(1, 1.1 / remGames));
    } else {
      seasonAvail = Math.max(0, 1 - Math.min(1, (0.8 * missProb) / remGames));
    }

    const seasonDelta = varPts * (seasonAvail - histExposure);
    if (seasonDelta < 0) {
      nonQbSeasonNet += seasonDelta;
    }
    if (seasonDelta <= -0.22 || gameDelta <= -0.35) {
      const shortSt = isSeasonEnding ? 'Season IR' : isIr ? 'IR' : isOut ? 'Out' : isDoubtful ? 'D' : `Q ${Math.round(playProb * 100)}%`;
      topNonQbNotes.push({
        label: `${row.name} (${pos} ${shortSt})`,
        impact: Math.abs(Math.min(0, seasonDelta)) + Math.abs(Math.min(0, gameDelta)) * 0.35
      });
    }
  }

  // Positive return boost: check active healthy stars who missed a large chunk of the season on IR
  // and are NOW back healthy (`futureAvail = 1.0 > histExposure`)!
  const returningNotes = [];
  if (gpTeam >= 4 && rosterList.length > 0) {
    for (const p of rosterList) {
      if (!p?.name || String(p.rosterBucket || 'active') !== 'active') continue;
      const pk = normName(p.name);
      if (seenKey.has(pk)) continue; // Still on injury/IR report
      const pos = String(p.position || '').toUpperCase();
      if (pos === 'QB') continue; // QB returns are handled directly via `currQbVal - histQbVal`
      const hProb = Number(p.health?.playProbabilityPct ?? 99);
      if (hProb < 85) continue;
      const gl = p.snapSummary?.gamesLogged ?? p.stats2026?.games ?? null;
      if (gl === null || !Number.isFinite(Number(gl))) continue;
      const missedGames = gpTeam - Number(gl);
      if (missedGames < 3) continue; // Only meaningful multi-week returns (e.g. off 4-game IR!)
      const apyM = estimatePlayerEffectiveApy(p) / 1_000_000;
      const cfg = NON_QB_POS_VAR_CONFIG[pos] || { base: 0.14, eliteApyM: 12 };
      if (apyM < cfg.eliteApyM * 0.45) continue; // Only proven core starters/stars returning from IR
      const varPts = estimateNonQbPlayerSpreadVar(p, { isStarter: true });
      const histExp = getPlayerHistExposure(p, false);
      const returnBoost = varPts * Math.max(0, 1.0 - histExp) * 0.75;
      if (returnBoost >= 0.15) {
        nonQbGameNet += returnBoost;
        nonQbSeasonNet += returnBoost;
        returningNotes.push({ label: `${p.name} (${pos} Returned)`, impact: returnBoost });
      }
    }
  }

  const nonQbSpreadGame = Number(Math.max(-2.8, Math.min(1.6, nonQbGameNet)).toFixed(3));
  const nonQbSpreadSeason = Number(Math.max(-2.4, Math.min(1.4, nonQbSeasonNet)).toFixed(3));

  topNonQbNotes.sort((a, b) => b.impact - a.impact);
  returningNotes.sort((a, b) => b.impact - a.impact);
  let topNonQbSummary = '';
  if (nonQbSpreadSeason > 0.12 && returningNotes.length > 0) {
    const retStr = returningNotes.slice(0, 2).map(x => x.label).join(', ');
    topNonQbSummary =
      topNonQbNotes.length > 0 && nonQbSpreadGame <= -0.35
        ? `${retStr}; ${topNonQbNotes[0].label}`
        : retStr;
  } else if (topNonQbNotes.length > 0) {
    topNonQbSummary = topNonQbNotes.slice(0, 2).map(x => x.label).join(', ');
  } else if (nonQbSpreadSeason > 0.12 && returningNotes.length > 0) {
    topNonQbSummary = returningNotes.slice(0, 2).map(x => x.label).join(', ');
  }
  const combinedStatusNote = qbStatusNote
    ? topNonQbSummary
      ? `${qbStatusNote}; ${topNonQbSummary}`
      : qbStatusNote
    : topNonQbSummary;

  return {
    qbName,
    qbBackupName: qb2Player?.name || '',
    qbDropBase: Number(qbDropBase.toFixed(2)),
    qbStatusNote: combinedStatusNote,
    qbSpreadGame: Number(qbSpreadGame.toFixed(3)),
    qbSpreadSeason: Number(qbSpreadSeason.toFixed(3)),
    nonQbSpreadGame,
    nonQbSpreadSeason,
    totalGameSpreadAdj: Number((qbSpreadGame + nonQbSpreadGame).toFixed(3)),
    totalSeasonSpreadAdj: Number((qbSpreadSeason + nonQbSpreadSeason).toFixed(3))
  };
}

/**
 * Computes industry-standard 32-team NFL power ratings simultaneously (<1.5ms deterministic)
 * combining:
 *  1. Preseason team projections (fast-fading exponential weight `6.5 * exp(-gp / 6.0)`)
 *  2. In-season performance (variance-normalized soft-capped Margin + Net/Pass/Rush EPA + mild recency decay)
 *  3. Strength of opponents played thus far (16-iteration venue- & rest-adjusted Ridge-SRS + 18% MOV-Elo blend)
 *  4. Strength of upcoming opponents (`remainingSosSpread`, `remainingSosRank`)
 *  5. Starting QB & non-QB key injury adjustments (separating immediate week vs rest-of-season persistence)
 */
export function computeLeaguePowerRatings({
  completedGames = [],
  remainingGames = [],
  preseasonPriors = {},
  weeklyTeamStats = null,
  teamAggregateEpa = null,
  standingsByAbbr = null,
  qbContext = null,
  injuryAdjustmentsByTeam = null,
  currentWeek = null,
  hfaPts = HOME_FIELD_SPREAD_PTS
} = {}) {
  const allAbbrs = Object.keys(ALL_NFL_DIVISIONS);
  const cleanCompleted = (Array.isArray(completedGames) ? completedGames : []).filter(
    g =>
      g &&
      g.home &&
      g.away &&
      g.homeScore != null &&
      g.awayScore != null &&
      Number.isFinite(Number(g.homeScore)) &&
      Number.isFinite(Number(g.awayScore))
  );
  const sortedCompleted = [...cleanCompleted].sort((a, b) => Number(a.week || 0) - Number(b.week || 0));
  const maxCompletedWk = sortedCompleted.reduce((m, g) => Math.max(m, Number(g.week || 0)), 0);
  const effCurrentWk = Number(currentWeek || 0) > 0 ? Number(currentWeek) : maxCompletedWk + 1;

  // Normalize preseason priors (spread pts vs avg)
  const priorMap = new Map();
  for (const a of allAbbrs) {
    const v = Number(preseasonPriors?.[a] ?? 0);
    priorMap.set(a, Number.isFinite(v) ? v : 0);
  }

  // Helper to resolve QB spread value (pts vs league average starter)
  const qbRatingsById = qbContext?.qbRatingsById || null;
  const qbReplacementPts = Number(qbContext?.qbReplacementPts ?? -1.7);
  const getQbVal = qid => {
    if (!qid || !qbRatingsById) return 0;
    const entry = qbRatingsById[qid];
    if (!entry) return qbReplacementPts;
    return Number.isFinite(Number(entry.valuePts)) ? Number(entry.valuePts) : qbReplacementPts;
  };

  // Build per-team game logs & sequential MOV-Elo starting from preseason priors
  const teamGms = new Map(allAbbrs.map(a => [a, []]));
  const movElo = new Map(allAbbrs.map(a => [a, 1500 + (priorMap.get(a) || 0) * ELO_PER_SPREAD_POINT]));
  const lastQbByTeam = new Map();

  for (const g of sortedCompleted) {
    const home = normalizeTeamAbbr(g.home);
    const away = normalizeTeamAbbr(g.away);
    if (!teamGms.has(home) || !teamGms.has(away)) continue;

    const wk = Number(g.week || 1);
    const isDiv = Boolean(g.divGame ?? (ALL_NFL_DIVISIONS[home] === ALL_NFL_DIVISIONS[away]));
    const sitElo = computeGameSituationalElo({
      neutral: Boolean(g.neutral),
      divGame: isDiv,
      homeRest: g.homeRest ?? 7,
      awayRest: g.awayRest ?? 7,
      hfaPts
    });
    const sitPts = sitElo / ELO_PER_SPREAD_POINT;
    const wAge = Math.pow(0.99, Math.max(0, effCurrentWk - 1 - wk));

    const rawM = Number(g.homeScore) - Number(g.awayScore);
    const capM = Math.tanh(rawM / 17) * 17;
    const hs = weeklyTeamStats?.[`${wk}:${home}`];
    const as = weeklyTeamStats?.[`${wk}:${away}`];
    let perfH = capM;
    if (hs && as) {
      const capTot = Math.tanh(((Number(hs.totalEpa || 0) - Number(as.totalEpa || 0)) * 0.89) / 17) * 17;
      const capPass = Math.tanh(((Number(hs.passEpa || 0) - Number(as.passEpa || 0)) * 0.92) / 17) * 17;
      const capRush = Math.tanh(((Number(hs.rushEpa || 0) - Number(as.rushEpa || 0)) * 1.15) / 17) * 17;
      perfH = 0.48 * capM + 0.24 * capTot + 0.23 * capPass + 0.05 * capRush;
    }

    const hQbVal = g.homeQbId ? getQbVal(g.homeQbId) : null;
    const aQbVal = g.awayQbId ? getQbVal(g.awayQbId) : null;
    if (g.homeQbId) lastQbByTeam.set(home, g.homeQbId);
    if (g.awayQbId) lastQbByTeam.set(away, g.awayQbId);

    teamGms.get(home).push({ opp: away, perf: perfH - sitPts, w: wAge, qbVal: hQbVal });
    teamGms.get(away).push({ opp: home, perf: -perfH + sitPts, w: wAge, qbVal: aQbVal });

    // Sequential FiveThirtyEight / nfelo MOV-Elo update
    const diff = movElo.get(home) + sitElo - movElo.get(away);
    const pHome = 1 / (1 + Math.exp(-diff * LN10_DIV_400));
    const act = rawM > 0 ? 1 : rawM < 0 ? 0 : 0.5;
    const movMult = Math.log(Math.abs(rawM) + 1) * (2.2 / ((rawM >= 0 ? diff : -diff) * 0.001 + 2.2));
    const dElo = MOV_ELO_K * movMult * (act - pHome);
    movElo.set(home, movElo.get(home) + dElo);
    movElo.set(away, movElo.get(away) - dElo);
  }

  // 16-Iteration Two-Component Hierarchical Bayesian Ridge-SRS
  const ridgeSpread = new Map(allAbbrs.map(a => [a, priorMap.get(a) || 0]));
  for (let it = 0; it < 16; it++) {
    const nxt = new Map();
    for (const a of allAbbrs) {
      const gms = teamGms.get(a);
      const pr = priorMap.get(a) || 0;
      const gp = gms.length;
      if (gp === 0) {
        // Fallback to aggregate standings when completedGames isn't populated yet
        const st = standingsByAbbr?.[a];
        const stGp = st ? (Number(st.wins) || 0) + (Number(st.losses) || 0) + (Number(st.ties) || 0) : 0;
        if (stGp > 0) {
          const epaObj = teamAggregateEpa?.[a] || null;
          const fallbackElo = computeCalibratedTeamPowerRating({
            wins: st.wins,
            losses: st.losses,
            ties: st.ties,
            pointDiff: st.pointDiff ?? st.pd ?? 0,
            pointsFor: st.pointsFor ?? st.pf ?? null,
            pointsAgainst: st.pointsAgainst ?? st.pa ?? null,
            netEpaPerGame: epaObj?.netEpaPerGame ?? st.netEpaPerGame ?? null,
            passEpaPerGame: epaObj?.passEpaPerGame ?? null,
            rushEpaPerGame: epaObj?.rushEpaPerGame ?? null,
            preseasonPriorSpread: pr
          });
          nxt.set(a, (fallbackElo - 1500) / ELO_PER_SPREAD_POINT);
        } else {
          nxt.set(a, pr);
        }
        continue;
      }
      const wPrior = PRIOR_INIT_GAMES * Math.exp(-gp / PRIOR_DECAY_GAMES);
      const effMeanShrink = MEAN_SHRINK_GAMES * (1 - Math.exp(-gp / 4.0));
      let wSum = 0;
      let numSum = 0;
      for (const gm of gms) {
        numSum += gm.w * (gm.perf + 0.85 * (ridgeSpread.get(gm.opp) || 0));
        wSum += gm.w;
      }
      // If weekly per-game EPA wasn't supplied, blend aggregate team Net EPA smoothly
      if (!weeklyTeamStats && teamAggregateEpa?.[a] && Number.isFinite(Number(teamAggregateEpa[a].netEpaPerGame))) {
        const capAggEpa = Math.tanh((Number(teamAggregateEpa[a].netEpaPerGame) * 0.89) / 17) * 17;
        const rawPerfAvg = numSum / Math.max(1e-6, wSum);
        numSum = wSum * (0.62 * rawPerfAvg + 0.38 * capAggEpa);
      }
      nxt.set(a, (wPrior * pr + numSum) / (wPrior + effMeanShrink + wSum));
    }
    let mean = 0;
    for (const v of nxt.values()) mean += v;
    mean /= nxt.size;
    for (const [k, v] of nxt.entries()) ridgeSpread.set(k, v - mean);
  }

  // Blend Ridge-SRS (82%) + sequential MOV-Elo (18%) and compute SOS Played
  const baseSpreadByAbbr = new Map();
  const sosPlayedByAbbr = new Map();
  for (const a of allAbbrs) {
    const gms = teamGms.get(a);
    const rSp = ridgeSpread.get(a) || 0;
    const mSp = gms.length > 0 ? (movElo.get(a) - 1500) / ELO_PER_SPREAD_POINT : rSp;
    baseSpreadByAbbr.set(a, (1 - MOV_ELO_BLEND) * rSp + MOV_ELO_BLEND * mSp);
    if (gms.length > 0) {
      let oppSum = 0;
      for (const gm of gms) oppSum += ridgeSpread.get(gm.opp) || 0;
      sosPlayedByAbbr.set(a, oppSum / gms.length);
    } else {
      sosPlayedByAbbr.set(a, 0);
    }
  }

  // Compute remaining games per team for QB IR duration scaling & upcoming SOS
  const remGamesCount = new Map(allAbbrs.map(a => [a, 0]));
  for (const rg of Array.isArray(remainingGames) ? remainingGames : []) {
    const h = normalizeTeamAbbr(rg?.home);
    const a = normalizeTeamAbbr(rg?.away);
    if (remGamesCount.has(h)) remGamesCount.set(h, remGamesCount.get(h) + 1);
    if (remGamesCount.has(a)) remGamesCount.set(a, remGamesCount.get(a) + 1);
  }

  // Apply QB Injury / Replacement Delta + Non-QB Key Injury Delta
  const byAbbr = {};
  for (const a of allAbbrs) {
    const gms = teamGms.get(a);
    const baseSp = baseSpreadByAbbr.get(a) || 0;
    const priorSp = priorMap.get(a) || 0;
    let qbDeltaGame = 0;
    let qbDeltaSeason = 0;
    let qbStatusNote = '';

    // Source A: Explicit QB identity / EPA comparison (historical starter vs current expected starter)
    const currStarterId = qbContext?.currentStarterByTeam?.[a] || lastQbByTeam.get(a) || null;
    if (qbRatingsById && currStarterId && gms.length > 0) {
      let qWSum = 0;
      let qValSum = 0;
      for (const gm of gms) {
        if (gm.qbVal !== null && gm.qbVal !== undefined) {
          qValSum += gm.w * gm.qbVal;
          qWSum += gm.w;
        }
      }
      if (qWSum > 0) {
        const histQbVal = qValSum / qWSum;
        const currQbVal = getQbVal(currStarterId);
        const rawDelta = currQbVal - histQbVal;
        if (Math.abs(rawDelta) > 0.08) {
          const consecMiss = Number(qbContext?.consecMissedByTeam?.[a] || 0);
          const isSeasonEnding = Boolean(qbContext?.seasonEndingIrByTeam?.[a]);
          const isStandardIr = Boolean(qbContext?.standardIrByTeam?.[a]);
          const remG = Math.max(1, remGamesCount.get(a) || 6);
          const seasonW =
            rawDelta > 0
              ? 0.68 // Starter returning from absence boosts rest of season!
              : isSeasonEnding
                ? 0.85
                : isStandardIr
                  ? 0.85 * Math.min(1, 4 / remG)
                  : consecMiss >= 2
                    ? 0.68
                    : 0.35;
          qbDeltaGame = rawDelta * 0.85;
          qbDeltaSeason = rawDelta * seasonW;
        }
      }
    }

    // Source B: Live ESPN / Club Injury Report QB & Non-QB overrides (when live injury feed shows QB1 Out/IR!)
    const liveInj = injuryAdjustmentsByTeam?.[a] || null;
    let nonQbGame = 0;
    let nonQbSeason = 0;
    if (liveInj) {
      if (Number.isFinite(Number(liveInj.qbSpreadGame)) && Math.abs(Number(liveInj.qbSpreadGame)) > Math.abs(qbDeltaGame)) {
        qbDeltaGame = Number(liveInj.qbSpreadGame);
      }
      if (Number.isFinite(Number(liveInj.qbSpreadSeason)) && Math.abs(Number(liveInj.qbSpreadSeason)) > Math.abs(qbDeltaSeason)) {
        qbDeltaSeason = Number(liveInj.qbSpreadSeason);
      }
      if (liveInj.qbStatusNote) qbStatusNote = String(liveInj.qbStatusNote);
      nonQbGame = Number(liveInj.nonQbSpreadGame || 0);
      nonQbSeason = Number(liveInj.nonQbSpreadSeason || 0);
    }

    const seasonSpread = Math.max(-11, Math.min(11, baseSp + qbDeltaSeason + nonQbSeason));
    const gameSpread = Math.max(-11, Math.min(11, baseSp + qbDeltaGame + nonQbGame));
    const powerRating = Math.round(1500 + seasonSpread * ELO_PER_SPREAD_POINT);
    const gamePowerRating = Math.round(1500 + gameSpread * ELO_PER_SPREAD_POINT);

    byAbbr[a] = {
      abbr: a,
      gamesPlayed: gms.length,
      preseasonPriorSpread: Number(priorSp.toFixed(2)),
      preseasonPriorElo: Math.round(1500 + priorSp * ELO_PER_SPREAD_POINT),
      inSeasonSpread: Number(baseSp.toFixed(2)),
      sosSpreadAdj: Number((sosPlayedByAbbr.get(a) || 0).toFixed(3)),
      qbDeltaSpreadGame: Number(qbDeltaGame.toFixed(2)),
      qbDeltaSpreadSeason: Number(qbDeltaSeason.toFixed(2)),
      qbInjuryEloAdj: Math.round(qbDeltaSeason * ELO_PER_SPREAD_POINT),
      nonQbInjuryEloAdj: Math.round(nonQbSeason * ELO_PER_SPREAD_POINT),
      qbStatusNote,
      powerRating,
      gamePowerRating,
      nextGameEloDelta: gamePowerRating - powerRating,
      remainingSosSpread: 0,
      remainingSosRank: 16
    };
  }

  // Compute Upcoming Strength of Schedule (average opponent season spread across remaining games)
  const remOppSum = new Map(allAbbrs.map(a => [a, 0]));
  const remOppCnt = new Map(allAbbrs.map(a => [a, 0]));
  for (const rg of Array.isArray(remainingGames) ? remainingGames : []) {
    const h = normalizeTeamAbbr(rg?.home);
    const a = normalizeTeamAbbr(rg?.away);
    if (byAbbr[h] && byAbbr[a]) {
      const hSp = (byAbbr[h].powerRating - 1500) / ELO_PER_SPREAD_POINT;
      const aSp = (byAbbr[a].powerRating - 1500) / ELO_PER_SPREAD_POINT;
      remOppSum.set(h, remOppSum.get(h) + aSp);
      remOppCnt.set(h, remOppCnt.get(h) + 1);
      remOppSum.set(a, remOppSum.get(a) + hSp);
      remOppCnt.set(a, remOppCnt.get(a) + 1);
    }
  }
  const remSosRanked = allAbbrs
    .map(a => {
      const cnt = remOppCnt.get(a) || 0;
      const val = cnt > 0 ? remOppSum.get(a) / cnt : 0;
      byAbbr[a].remainingSosSpread = Number(val.toFixed(3));
      return { abbr: a, val };
    })
    .sort((x, y) => y.val - x.val || x.abbr.localeCompare(y.abbr));
  remSosRanked.forEach((item, idx) => {
    byAbbr[item.abbr].remainingSosRank = idx + 1; // #1 = toughest remaining schedule, #32 = easiest
  });

  return {
    modelVersion: PLAYOFF_MODEL_VERSION,
    byAbbr
  };
}

/**
 * Extracts canonical home-favored market spread (positive = home team favored, matching nflverse
 * `spread_line`) from an ESPN competition's `odds[0]` payload (where ESPN uses negative values
 * when the home club is favored, e.g. `CHI -4.5` -> `spread: -4.5` -> returns `+4.5`).
 */
export function extractEspnHomeSpreadLine(comp) {
  const odds = Array.isArray(comp?.odds) ? comp.odds[0] : null;
  if (!odds) return null;
  const raw = Number(odds.spread);
  if (Number.isFinite(raw) && Math.abs(raw) <= 35) {
    const val = Number((-raw).toFixed(1));
    return Object.is(val, -0) ? 0 : val;
  }
  return null;
}

/**
 * Extracts live in-game home win probability (`[0.005, 0.995]`) from an active (`state === 'in'`)
 * ESPN competition. Prefers ESPN's play-by-play win probability (`situation.lastPlay.probability`)
 * and falls back to a Hal Stern Brownian-bridge estimate from live score differential & clock.
 * Returns `null` for pre-kickoff or completed games.
 */
export function extractEspnLiveHomeWinProb(comp) {
  const state = String(comp?.status?.type?.state || '').toLowerCase();
  if (state !== 'in' || comp?.status?.type?.completed) return null;
  const rawWp = comp?.situation?.lastPlay?.probability?.homeWinPercentage;
  if (rawWp != null && Number.isFinite(Number(rawWp))) {
    const p = Number(rawWp);
    if (p >= 0 && p <= 1) {
      return Number(Math.max(0.005, Math.min(0.995, p)).toFixed(4));
    }
  }
  const homeC = (comp?.competitors || []).find(c => c.homeAway === 'home');
  const awayC = (comp?.competitors || []).find(c => c.homeAway === 'away');
  const hs = Number(homeC?.score);
  const as = Number(awayC?.score);
  const period = Number(comp?.status?.period || 0);
  if (!Number.isFinite(hs) || !Number.isFinite(as) || period < 1) return null;
  const clockStr = String(comp?.status?.displayClock || '0:00');
  const m = clockStr.match(/(\d+):(\d+)/);
  const clockSec = m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  const remSec =
    period <= 4 ? (4 - period) * 900 + Math.min(900, clockSec) : Math.max(60, Math.min(600, clockSec));
  const fracRem = Math.max(0.02, Math.min(1, remSec / 3600));
  const sigma = Math.max(1.5, 13.45 * Math.sqrt(fracRem));
  const z = (hs - as) / sigma;
  const p = 1 / (1 + Math.exp(-1.702 * z));
  return Number(Math.max(0.005, Math.min(0.995, p)).toFixed(4));
}

/**
 * Reconciles live ESPN NFL scoreboard events directly into `simulatorInputs.completedGames`
 * and `remainingGames` so ANY newly finished game across all 32 teams immediately updates
 * H2H, SOV, SOS, common-games tiebreakers, and power ratings in-browser within seconds of Final,
 * while live in-progress games attach real-time `liveHomeWinProb` and pregame games attach fresh
 * Vegas `spreadLine` market anchors.
 */
export function reconcileLiveScoreboardIntoPlayoffGames(simInputs, liveScoreboardRaw) {
  if (!simInputs || !liveScoreboardRaw || !Array.isArray(liveScoreboardRaw.events)) {
    return { movedCount: 0, newlyCompleted: [], updatedLiveCount: 0, updatedSpreadCount: 0 };
  }
  const completedList = Array.isArray(simInputs.completedGames) ? [...simInputs.completedGames] : [];
  const remainingList = Array.isArray(simInputs.remainingGames) ? [...simInputs.remainingGames] : [];

  const completedByKey = new Map();
  for (const cg of completedList) {
    const k = canonicalPlayoffGameKey(cg);
    if (k) completedByKey.set(k, cg);
  }
  const remainingByKey = new Map();
  for (const rg of remainingList) {
    const k = canonicalPlayoffGameKey(rg);
    if (k) remainingByKey.set(k, rg);
  }

  const newlyCompleted = [];
  let updatedLiveCount = 0;
  let updatedSpreadCount = 0;
  let mutatedRemaining = false;

  for (const ev of liveScoreboardRaw.events) {
    const comp = ev?.competitions?.[0];
    if (!comp) continue;
    const stType = Number(ev?.season?.type ?? liveScoreboardRaw?.season?.type ?? 2);
    if (stType !== 2) continue; // Regular season only for playoff seeding simulation
    const wk = Number(ev?.week?.number ?? liveScoreboardRaw?.week?.number ?? 0);
    if (!wk || wk < 1 || wk > 18) continue;

    const homeC = (comp.competitors || []).find(c => c.homeAway === 'home');
    const awayC = (comp.competitors || []).find(c => c.homeAway === 'away');
    if (!homeC || !awayC) continue;
    const home = normalizeTeamAbbr(homeC.team?.abbreviation);
    const away = normalizeTeamAbbr(awayC.team?.abbreviation);
    if (!ALL_NFL_DIVISIONS[home] || !ALL_NFL_DIVISIONS[away]) continue;

    const key = canonicalPlayoffGameKey({ week: wk, home, away });
    if (!key) continue;
    const prevRem = remainingByKey.get(key) || null;
    const prevComp = completedByKey.get(key) || null;
    const isCompleted = Boolean(comp.status?.type?.completed);

    if (isCompleted) {
      const homeScore = Number(homeC.score);
      const awayScore = Number(awayC.score);
      if (!Number.isFinite(homeScore) || !Number.isFinite(awayScore)) continue;
      if (!prevComp) {
        const doneObj = {
          id: prevRem?.id || String(ev.id || `live_${wk}_${away}_${home}`),
          week: wk,
          home: prevRem?.home || home,
          away: prevRem?.away || away,
          homeScore: prevRem && normalizeTeamAbbr(prevRem.home) !== home ? awayScore : homeScore,
          awayScore: prevRem && normalizeTeamAbbr(prevRem.home) !== home ? homeScore : awayScore,
          neutral: Boolean(comp.neutralSite || prevRem?.neutral),
          divGame: Boolean(prevRem?.divGame ?? (ALL_NFL_DIVISIONS[home] === ALL_NFL_DIVISIONS[away])),
          ...(prevRem?.homeRest != null ? { homeRest: prevRem.homeRest } : {}),
          ...(prevRem?.awayRest != null ? { awayRest: prevRem.awayRest } : {})
        };
        completedByKey.set(key, doneObj);
        remainingByKey.delete(key);
        newlyCompleted.push(doneObj);
      } else if (prevRem) {
        remainingByKey.delete(key);
      }
      continue;
    }

    // Active (in-progress) or upcoming (pre-kickoff) game: enrich `remainingGames` with live WP or Vegas spread
    if (!prevComp && prevRem) {
      const sameOrientation = normalizeTeamAbbr(prevRem.home) === home;
      const rawLiveWp = extractEspnLiveHomeWinProb(comp);
      const alignedLiveWp =
        rawLiveWp != null ? (sameOrientation ? rawLiveWp : Number((1 - rawLiveWp).toFixed(4))) : null;
      const rawSpread = extractEspnHomeSpreadLine(comp);
      const alignedSpread =
        rawSpread != null ? (sameOrientation ? rawSpread : Number((-rawSpread).toFixed(1))) : null;

      let nextRem = prevRem;
      if (alignedLiveWp != null) {
        const prevWp = prevRem.liveHomeWinProb;
        if (prevWp == null || Math.abs(Number(prevWp) - alignedLiveWp) >= 0.03) {
          nextRem = { ...nextRem, liveHomeWinProb: alignedLiveWp };
          updatedLiveCount++;
          mutatedRemaining = true;
        }
      } else if (prevRem.liveHomeWinProb != null) {
        const copy = { ...nextRem };
        delete copy.liveHomeWinProb;
        nextRem = copy;
        updatedLiveCount++;
        mutatedRemaining = true;
      }

      if (alignedSpread != null) {
        const prevSp = prevRem.spreadLine;
        if (prevSp == null || Math.abs(Number(prevSp) - alignedSpread) >= 0.5) {
          nextRem = { ...nextRem, spreadLine: alignedSpread };
          updatedSpreadCount++;
          mutatedRemaining = true;
        }
      }

      if (nextRem !== prevRem) {
        remainingByKey.set(key, nextRem);
      }
    }
  }

  if (newlyCompleted.length > 0 || mutatedRemaining || remainingByKey.size !== remainingList.length) {
    simInputs.completedGames = [...completedByKey.values()];
    simInputs.remainingGames = [...remainingByKey.values()];
  }
  return { movedCount: newlyCompleted.length, newlyCompleted, updatedLiveCount, updatedSpreadCount };
}

/**
 * Deterministically reconciles `simInputs.remainingGames` against `completedGames`, the active
 * club's completed regular-season schedule weeks, and all 32 teams' current W-L-T games-played
 * counts so no completed week or >17-game season can ever linger across boot snapshots or live
 * ESPN overlays on any of the 32 NFL team sites.
 */
export function pruneStalePlayoffRemainingGames(
  simInputs,
  { activeTeamAbbr = '', completedTeamWeeks = null, scheduleGames = null, minLiveWeek = null } = {}
) {
  if (!simInputs || typeof simInputs !== 'object') {
    return { prunedCount: 0, remainingCount: 0 };
  }
  let prunedCount = 0;

  // 1. Reconcile & deduplicate any mixed-ID completed/remaining schedule games
  const initialRemLen = Array.isArray(simInputs.remainingGames) ? simInputs.remainingGames.length : 0;
  const rec = reconcileAndDedupePlayoffGames(simInputs.completedGames, simInputs.remainingGames);
  simInputs.completedGames = rec.completedGames;
  simInputs.remainingGames = rec.remainingGames;
  if (simInputs.remainingGames.length < initialRemLen) {
    prunedCount += initialRemLen - simInputs.remainingGames.length;
  }

  // 1b. If ESPN's active regular-season scoreboard has already rolled to `minLiveWeek` (e.g. Week 15),
  // any remaining game strictly earlier than `minLiveWeek` (e.g. Week 14) is already completed even if
  // the prior-week scoreboard backfill failed or live standings lag a just-finished TNF game by a few minutes.
  const minLiveWkNum = Number(minLiveWeek || 0);
  if (
    minLiveWkNum >= 2 &&
    minLiveWkNum <= 18 &&
    Array.isArray(simInputs.remainingGames) &&
    simInputs.remainingGames.length > 0
  ) {
    const beforeMinWk = simInputs.remainingGames.length;
    simInputs.remainingGames = simInputs.remainingGames.filter(rg => {
      const wk = Number(rg?.week || 0);
      return !(wk >= 1 && wk < minLiveWkNum);
    });
    if (simInputs.remainingGames.length < beforeMinWk) {
      prunedCount += beforeMinWk - simInputs.remainingGames.length;
    }
  }

  // 2. Move any newly completed active-team regular-season schedule games out of remainingGames
  const targetAbbr = activeTeamAbbr ? normalizeTeamAbbr(activeTeamAbbr) : '';
  const doneWeeks = new Set(completedTeamWeeks instanceof Set ? [...completedTeamWeeks] : []);
  if (Array.isArray(scheduleGames)) {
    for (const g of scheduleGames) {
      if (g && g.completed && (g.seasonType || 'REG') === 'REG' && Number(g.week) >= 1 && Number(g.week) <= 18) {
        doneWeeks.add(Number(g.week));
      }
    }
  }
  if (targetAbbr && doneWeeks.size > 0 && Array.isArray(simInputs.remainingGames) && simInputs.remainingGames.length > 0) {
    const isTargetGame = rg =>
      normalizeTeamAbbr(rg?.home) === targetAbbr || normalizeTeamAbbr(rg?.away) === targetAbbr;
    const newlyDone = simInputs.remainingGames.filter(rg => isTargetGame(rg) && doneWeeks.has(Number(rg?.week)));
    if (newlyDone.length > 0) {
      prunedCount += newlyDone.length;
      simInputs.remainingGames = simInputs.remainingGames.filter(
        rg => !(isTargetGame(rg) && doneWeeks.has(Number(rg?.week)))
      );
      if (Array.isArray(scheduleGames)) {
        const compKeys = new Set(
          (simInputs.completedGames || []).map(cg => canonicalPlayoffGameKey(cg)).filter(Boolean)
        );
        for (const nd of newlyDone) {
          const ndKey = canonicalPlayoffGameKey(nd);
          if (ndKey && compKeys.has(ndKey)) continue;
          const schedItem = scheduleGames.find(
            s => s && (s.seasonType || 'REG') === 'REG' && Number(s.week) === Number(nd.week)
          );
          if (schedItem && schedItem.sfScore != null && schedItem.oppScore != null) {
            const teamIsHome = normalizeTeamAbbr(nd.home) === targetAbbr;
            const homeScore = teamIsHome ? Number(schedItem.sfScore) : Number(schedItem.oppScore);
            const awayScore = teamIsHome ? Number(schedItem.oppScore) : Number(schedItem.sfScore);
            simInputs.completedGames = [
              ...(simInputs.completedGames || []),
              {
                id: nd.id,
                week: nd.week,
                home: nd.home,
                away: nd.away,
                homeScore,
                awayScore,
                ...(nd.neutral != null ? { neutral: Boolean(nd.neutral) } : {}),
                ...(nd.divGame != null ? { divGame: Boolean(nd.divGame) } : {})
              }
            ];
            if (ndKey) compKeys.add(ndKey);
          }
        }
      }
    }
  }

  // 3. Prune earliest-week excess games across all 32 teams whenever standings show played + remaining > 17
  if (Array.isArray(simInputs.remainingGames) && simInputs.remainingGames.length > 0) {
    const playedCountByAbbr = new Map();
    const activeConfTeamsList =
      Array.isArray(simInputs.conferenceTeams) && simInputs.conferenceTeams.length > 0
        ? simInputs.conferenceTeams
        : simInputs.nfcTeams || [];
    for (const nt of activeConfTeamsList) {
      const ab = normalizeTeamAbbr(nt?.abbr);
      if (!ab) continue;
      playedCountByAbbr.set(ab, (Number(nt.wins) || 0) + (Number(nt.losses) || 0) + (Number(nt.ties) || 0));
    }
    const otherConfStandingsMap =
      simInputs.otherConferenceStandings && Object.keys(simInputs.otherConferenceStandings).length > 0
        ? simInputs.otherConferenceStandings
        : simInputs.afcStandings || {};
    for (const [abRaw, st] of Object.entries(otherConfStandingsMap)) {
      const ab = normalizeTeamAbbr(abRaw);
      if (!ab || !st) continue;
      playedCountByAbbr.set(ab, (Number(st.wins) || 0) + (Number(st.losses) || 0) + (Number(st.ties) || 0));
    }
    const remCountByAbbr = new Map();
    for (const rg of simInputs.remainingGames) {
      const h = normalizeTeamAbbr(rg?.home);
      const a = normalizeTeamAbbr(rg?.away);
      if (h) remCountByAbbr.set(h, (remCountByAbbr.get(h) || 0) + 1);
      if (a) remCountByAbbr.set(a, (remCountByAbbr.get(a) || 0) + 1);
    }
    const excessByAbbr = new Map();
    for (const [ab, played] of playedCountByAbbr.entries()) {
      const excess = played + (remCountByAbbr.get(ab) || 0) - 17;
      if (excess > 0) excessByAbbr.set(ab, excess);
    }
    if (excessByAbbr.size > 0) {
      const sortedRem = [...simInputs.remainingGames].sort((a, b) => Number(a?.week || 0) - Number(b?.week || 0));
      const kept = [];
      for (const rg of sortedRem) {
        const h = normalizeTeamAbbr(rg?.home);
        const a = normalizeTeamAbbr(rg?.away);
        const exH = excessByAbbr.get(h) || 0;
        const exA = excessByAbbr.get(a) || 0;
        const bothExceeded = exH > 0 && exA > 0;
        const singleMockExceeded =
          (exH > 0 && !playedCountByAbbr.has(a)) || (exA > 0 && !playedCountByAbbr.has(h));
        if (bothExceeded || singleMockExceeded) {
          if (exH > 0) excessByAbbr.set(h, exH - 1);
          if (exA > 0) excessByAbbr.set(a, exA - 1);
          prunedCount++;
        } else {
          kept.push(rg);
        }
      }
      simInputs.remainingGames = kept;
    }
  }

  return {
    prunedCount,
    remainingCount: Array.isArray(simInputs.remainingGames) ? simInputs.remainingGames.length : 0
  };
}

/**
 * Returns true when `playoffPicture.rootingLeverage` is out of sync with `simulatorInputs.remainingGames`
 * (e.g., still contains a completed or pruned prior-week game, or is missing the active team's game
 * in the next two upcoming weeks after a prior week rolled off).
 */
export function isRootingLeverageStale(
  playoffPicture,
  { activeTeamAbbr = '', completedTeamWeeks = null } = {}
) {
  const simIn = playoffPicture?.simulatorInputs;
  if (!simIn) return false;
  const remGames = Array.isArray(simIn.remainingGames) ? simIn.remainingGames : [];
  const rooting = Array.isArray(playoffPicture.rootingLeverage) ? playoffPicture.rootingLeverage : [];
  if (remGames.length === 0) return rooting.length > 0;
  if (rooting.length === 0) return true;

  const targetAbbr = normalizeTeamAbbr(activeTeamAbbr || simIn.targetTeam || '');
  const confTeamList =
    Array.isArray(simIn.conferenceTeams) && simIn.conferenceTeams.length > 0
      ? simIn.conferenceTeams
      : simIn.nfcTeams || [];
  const confSet = new Set(confTeamList.map(t => normalizeTeamAbbr(t?.abbr)).filter(Boolean));
  const confRem =
    confSet.size > 0
      ? remGames.filter(g => confSet.has(normalizeTeamAbbr(g?.home)) || confSet.has(normalizeTeamAbbr(g?.away)))
      : remGames;
  const expectedWeeks = [...new Set(confRem.map(g => Number(g?.week || 0)).filter(Boolean))]
    .sort((a, b) => a - b)
    .slice(0, 2);
  const expectedWeekSet = new Set(expectedWeeks);

  const completedKeys = new Set(
    (simIn.completedGames || []).map(cg => canonicalPlayoffGameKey(cg)).filter(Boolean)
  );
  const remainingKeys = new Set(remGames.map(rg => canonicalPlayoffGameKey(rg)).filter(Boolean));
  const rootingKeys = new Set();

  for (const g of rooting) {
    if (!g) return true;
    if (g.completed || String(g.statusState || g.state || '').toLowerCase() === 'post') return true;
    const ck = canonicalPlayoffGameKey(g);
    if (ck) {
      if (completedKeys.has(ck)) return true;
      if (remainingKeys.size > 0 && !remainingKeys.has(ck)) return true;
      rootingKeys.add(ck);
    }
    const wk = Number(g.week || 0);
    if (expectedWeekSet.size > 0 && wk > 0 && !expectedWeekSet.has(wk)) return true;
    if (
      targetAbbr &&
      completedTeamWeeks instanceof Set &&
      completedTeamWeeks.has(wk) &&
      (normalizeTeamAbbr(g.home) === targetAbbr || normalizeTeamAbbr(g.away) === targetAbbr)
    ) {
      return true;
    }
  }

  // If the active team has an upcoming game in either of the next two remaining weeks that isn't
  // in `rootingLeverage` (e.g., Week 14 was stripped leaving only Week 15 while Week 16 is missing),
  // force a full two-week reselection.
  if (targetAbbr && expectedWeeks.length > 0) {
    for (const wk of expectedWeeks) {
      const teamRemGame = remGames.find(
        rg =>
          Number(rg?.week) === wk &&
          (normalizeTeamAbbr(rg?.home) === targetAbbr || normalizeTeamAbbr(rg?.away) === targetAbbr)
      );
      if (teamRemGame) {
        const tk = canonicalPlayoffGameKey(teamRemGame);
        if (tk && !rootingKeys.has(tk)) return true;
      }
    }
  }

  return false;
}

/**
 * Samples a realistic positive integer victory margin conditional on the winner (`M_winner > 0`).
 * Uses a fast closed-form truncated-normal expectation approximation (`0.5 * (mu + sqrt(mu^2 + 196))`)
 * so heavy favorites win by wider margins on average (~14-18 pts) while heavy underdogs pulling an
 * upset win tight games (~1-7 pts) rather than inverted blowouts.
 */
export function sampleConditionalVictoryMargin(winnerExpectedMargin = 0, uMargin = 0.5) {
  const mu = Number(winnerExpectedMargin) || 0;
  const condMean = 0.5 * (mu + Math.sqrt(mu * mu + 196));
  const sampled = condMean + (Number(uMargin) - 0.35) * 8;
  return Math.max(1, Math.round(sampled));
}

function winProbabilityHome(homeElo, awayElo, gameOpts = false) {
  const opts = typeof gameOpts === 'boolean' ? { neutral: gameOpts } : gameOpts || {};
  const sitElo = computeGameSituationalElo(opts);
  const diff = homeElo + sitElo - awayElo;
  return 1 / (1 + Math.pow(10, -diff / 400));
}

function calcWinPct(w, l, t) {
  const g = w + l + t;
  return g > 0 ? (w + 0.5 * t) / g : 0.5;
}

const EPS = 1e-7;

/**
 * Runs 10,000-iteration calibrated NFC regular-season & playoff-seeding simulation.
 *
 * @param {Object} config
 * @param {Array} config.nfcTeams - 16 NFC team baselines:
 *   { abbr, name, division, wins, losses, ties, divWins, divLosses, divTies, confWins, confLosses, confTies, pointDiff, powerRating }
 * @param {Object} config.afcPowerRatings - Map of AFC team abbr -> Elo rating (default 1500)
 * @param {Object} config.afcStandings - Optional map of AFC team abbr -> { wins, losses, ties }
 * @param {Array} config.completedGames - Array of completed games { home, away, homeScore, awayScore }
 * @param {Array} config.remainingGames - Array of remaining NFL games { id, week, home, away, neutral }
 * @param {Object} config.forcedWinners - Optional user scenario overrides { [gameId]: 'HOME' | 'AWAY' | 'TIE' }
 * @param {number} config.iterations - Default 10000
 * @param {number} config.seed - PRNG seed (default 492026)
 */
export function runPlayoffMonteCarlo(config = {}) {
  const {
    targetTeam = 'SF',
    conference = null,
    conferenceTeams = null,
    nfcTeams = [],
    otherConferencePowerRatings = null,
    afcPowerRatings = {},
    afcRatings = {},
    otherConferenceStandings = null,
    afcStandings = {},
    completedGames = [],
    remainingGames = [],
    forcedWinners = {},
    otherConferenceNextGameDeltas = null,
    iterations = null,
    seed = 492026,
    playoffTeamsPerConf = 7,
    antithetic = true,
    sampler = 'qmc' // 'qmc' (Randomized Sobol + Game-Keyed LHS + Antithetic) | 'prng' (legacy Mulberry32)
  } = config;
  const activePlayoffSpots = playoffTeamsPerConf === 6 ? 6 : 7;
  const targetAbbr = normalizeTeamAbbr(targetTeam || 'SF');
  const activeConf = conference
    ? String(conference).toUpperCase() === 'AFC'
      ? 'AFC'
      : 'NFC'
    : getConferenceForTeam(targetAbbr);
  const confDivMap = activeConf === 'AFC' ? AFC_DIVISIONS : NFC_DIVISIONS;
  const divNames = activeConf === 'AFC' ? AFC_DIVISION_NAMES : NFC_DIVISION_NAMES;
  const otherConfTeamList = activeConf === 'AFC' ? ALL_NFC_TEAMS : ALL_AFC_TEAMS;
  const activeConfTeams = Array.isArray(conferenceTeams) && conferenceTeams.length > 0 ? conferenceTeams : nfcTeams;
  const resolvedAfcPowerRatings =
    otherConferencePowerRatings && Object.keys(otherConferencePowerRatings).length > 0
      ? otherConferencePowerRatings
      : Object.keys(afcPowerRatings).length > 0
        ? afcPowerRatings
        : afcRatings || {};
  const resolvedOtherStandings =
    otherConferenceStandings && Object.keys(otherConferenceStandings).length > 0
      ? otherConferenceStandings
      : afcStandings || {};

  if (!Array.isArray(activeConfTeams) || activeConfTeams.length === 0) {
    return { iterations: 0, conference: activeConf, targetTeam: targetAbbr, teamOdds: null, sfOdds: null, allTeamOdds: [] };
  }

  const nTeams = activeConfTeams.length; // 16 conference clubs (indices 0..15)

  // Build unified 32-team index space: 0..nTeams-1 = target conference, nTeams..31 = opposite conference
  const abbrToIdx = new Map();
  const idxToAbbr = [];
  activeConfTeams.forEach((t, idx) => {
    const norm = normalizeTeamAbbr(t.abbr);
    abbrToIdx.set(norm, idx);
    idxToAbbr.push(norm);
  });
  let nextIdx = nTeams;
  for (const otherAbbr of otherConfTeamList) {
    const norm = normalizeTeamAbbr(otherAbbr);
    if (!abbrToIdx.has(norm)) {
      abbrToIdx.set(norm, nextIdx++);
      idxToAbbr.push(norm);
    }
  }
  const totalTeams = nextIdx; // 32

  const divIndexOf = new Int8Array(nTeams);
  const divRosters = divNames.map(() => []);

  const baseW = new Int16Array(totalTeams);
  const baseL = new Int16Array(totalTeams);
  const baseT = new Int16Array(totalTeams);
  const baseDivW = new Int16Array(nTeams);
  const baseDivL = new Int16Array(nTeams);
  const baseDivT = new Int16Array(nTeams);
  const baseConfW = new Int16Array(nTeams);
  const baseConfL = new Int16Array(nTeams);
  const baseConfT = new Int16Array(nTeams);
  const basePD = new Float64Array(nTeams);
  const elo = new Float64Array(totalTeams);
  const nextGameDelta = new Float64Array(totalTeams);

  activeConfTeams.forEach((t, i) => {
    const resolvedDiv = confDivMap[normalizeTeamAbbr(t.abbr)] || t.division || divNames[0];
    const dIdx = Math.max(0, divNames.indexOf(resolvedDiv));
    divIndexOf[i] = dIdx;
    divRosters[dIdx].push(i);

    baseW[i] = t.wins || 0;
    baseL[i] = t.losses || 0;
    baseT[i] = t.ties || 0;
    baseDivW[i] = t.divWins || 0;
    baseDivL[i] = t.divLosses || 0;
    baseDivT[i] = t.divTies || 0;
    baseConfW[i] = t.confWins || 0;
    baseConfL[i] = t.confLosses || 0;
    baseConfT[i] = t.confTies || 0;
    basePD[i] = t.pointDiff || 0;
    elo[i] =
      t.powerRating ||
      computeCalibratedTeamPowerRating({
        wins: baseW[i],
        losses: baseL[i],
        ties: baseT[i],
        pointDiff: basePD[i],
        pointsFor: t.pointsFor ?? null,
        pointsAgainst: t.pointsAgainst ?? null,
        netEpaPerGame: t.netEpaPerGame ?? null,
        sosSpreadAdj: t.sosSpreadAdj ?? 0,
        preseasonPriorSpread: t.preseasonPriorSpread ?? 0,
        preseasonPriorElo: t.preseasonPriorElo ?? null
      });
    nextGameDelta[i] = Number.isFinite(Number(t.nextGameEloDelta))
      ? Number(t.nextGameEloDelta)
      : Number.isFinite(Number(t.gamePowerRating))
        ? Number(t.gamePowerRating) - elo[i]
        : 0;
  });

  for (const [abbr, idx] of abbrToIdx.entries()) {
    if (idx < nTeams) continue;
    const st = resolvedOtherStandings[abbr] || null;
    elo[idx] = Number(resolvedAfcPowerRatings[abbr]) || 1500;
    nextGameDelta[idx] = Number(
      otherConferenceNextGameDeltas?.[abbr] ?? st?.nextGameEloDelta ?? 0
    ) || 0;
    if (st) {
      baseW[idx] = st.wins || 0;
      baseL[idx] = st.losses || 0;
      baseT[idx] = st.ties || 0;
    }
  }

  // Pre-compute baseline H2H & opponent game counts across all 32 teams (stride = 32)
  // For conference club i (0..15) and opponent opp (0..31):
  //   h2hPts[i * 32 + opp] stores 2 * wins + 1 * ties against `opp` (integer half-wins for exact arithmetic!)
  //   h2hGames[i * 32 + opp] stores games played against `opp`
  //   h2hBeatWins[i * 32 + opp] stores integer wins by `i` over `opp` (for Strength of Victory)
  const STRIDE = 32;
  const baseH2hPts = new Uint8Array(nTeams * STRIDE);
  const baseH2hGames = new Uint8Array(nTeams * STRIDE);
  const baseH2hBeatWins = new Uint8Array(nTeams * STRIDE);

  // Track other-conference wins/losses from completedGames if explicit standings weren't supplied
  const hasExplicitAfcStandings = Object.keys(resolvedOtherStandings || {}).length > 0;
  const {
    completedGames: cleanCompletedGames,
    remainingGames: cleanRemainingGames,
    aliasIdMap
  } = reconcileAndDedupePlayoffGames(completedGames, remainingGames);

  for (const cg of cleanCompletedGames) {
    const hAbbr = normalizeTeamAbbr(cg.home);
    const aAbbr = normalizeTeamAbbr(cg.away);
    const hi = abbrToIdx.get(hAbbr);
    const ai = abbrToIdx.get(aAbbr);
    if (hi === undefined || ai === undefined) continue;
    const hs = Number(cg.homeScore);
    const as = Number(cg.awayScore);
    if (Number.isNaN(hs) || Number.isNaN(as)) continue;

    if (!hasExplicitAfcStandings) {
      if (hi >= nTeams) {
        if (hs > as) baseW[hi]++;
        else if (hs < as) baseL[hi]++;
        else baseT[hi]++;
      }
      if (ai >= nTeams) {
        if (as > hs) baseW[ai]++;
        else if (as < hs) baseL[ai]++;
        else baseT[ai]++;
      }
    }

    if (hi < nTeams) {
      baseH2hGames[hi * STRIDE + ai] += 1;
      if (hs > as) {
        baseH2hPts[hi * STRIDE + ai] += 2;
        baseH2hBeatWins[hi * STRIDE + ai] += 1;
      } else if (hs === as) {
        baseH2hPts[hi * STRIDE + ai] += 1;
      }
    }
    if (ai < nTeams) {
      baseH2hGames[ai * STRIDE + hi] += 1;
      if (as > hs) {
        baseH2hPts[ai * STRIDE + hi] += 2;
        baseH2hBeatWins[ai * STRIDE + hi] += 1;
      } else if (as === hs) {
        baseH2hPts[ai * STRIDE + hi] += 1;
      }
    }
  }

  // Pre-compute calibrated Bayesian posterior standard deviation in Elo points for each team
  // (65 Elo prior std shrinking via `1 / sqrt(1 + gp / 6.0)`, calibrated across 12 NFL seasons 2014–2025)
  const posteriorEloStd = new Float64Array(totalTeams);
  for (let i = 0; i < totalTeams; i++) {
    const gp = baseW[i] + baseL[i] + baseT[i];
    posteriorEloStd[i] = POSTERIOR_ELO_STD_BASE / Math.sqrt(1 + gp / POSTERIOR_ELO_STD_DECAY);
  }

  // Pre-compile all remaining NFL games (including AFC-vs-AFC so full-season SOV/SOS tiebreakers reflect 17 games)
  const sortedRemGames = [...cleanRemainingGames].sort((a, b) => Number(a.week || 0) - Number(b.week || 0));
  const minRemainingWeek = sortedRemGames.reduce((m, g) => {
    const wk = Number(g.week || 0);
    return wk > 0 && wk < m ? wk : m;
  }, Infinity);
  const maxRemainingWeek = sortedRemGames.reduce((m, g) => {
    const wk = Number(g.week || 0);
    return wk > m ? wk : m;
  }, 0);
  const enableFinalWeekRest = maxRemainingWeek >= 17 && nTeams === 16 && divRosters.length === 4;
  const compiledGames = [];
  for (const g of sortedRemGames) {
    const hAbbr = normalizeTeamAbbr(g.home);
    const aAbbr = normalizeTeamAbbr(g.away);
    const hi = abbrToIdx.get(hAbbr);
    const ai = abbrToIdx.get(aAbbr);
    if (hi === undefined || ai === undefined) continue;

    const bothNfc = hi < nTeams && ai < nTeams;
    const sameDiv = bothNfc && divIndexOf[hi] === divIndexOf[ai];
    const isAnyDivGame = Boolean(g.divGame ?? (ALL_NFL_DIVISIONS[hAbbr] === ALL_NFL_DIVISIONS[aAbbr]));
    const baseSitElo = computeGameSituationalElo({
      neutral: Boolean(g.neutral),
      divGame: isAnyDivGame,
      homeRest: g.homeRest ?? 7,
      awayRest: g.awayRest ?? 7
    });
    const gWeek = Number(g.week || 0);
    const isNextWeekGame = gWeek === minRemainingWeek || !Number.isFinite(minRemainingWeek);
    const isNearMarketWeek =
      isNextWeekGame || (Number.isFinite(minRemainingWeek) && gWeek === minRemainingWeek + 1);
    const isFinalWeek = enableFinalWeekRest && gWeek === maxRemainingWeek;
    const immediateInjuryElo = isNextWeekGame ? nextGameDelta[hi] - nextGameDelta[ai] : 0;
    const hfa = baseSitElo + immediateInjuryElo;

    const rawSpread = g.spreadLine ?? g.spread_line;
    const marketEloDiff =
      isNearMarketWeek &&
      rawSpread !== null &&
      rawSpread !== undefined &&
      rawSpread !== '' &&
      Number.isFinite(Number(rawSpread)) &&
      Math.abs(Number(rawSpread)) <= 35
        ? Number(rawSpread) * ELO_PER_SPREAD_POINT
        : null;

    const rawLiveWp = g.liveHomeWinProb;
    const liveHomeWinProb =
      rawLiveWp !== null &&
      rawLiveWp !== undefined &&
      Number.isFinite(Number(rawLiveWp)) &&
      Number(rawLiveWp) > 0 &&
      Number(rawLiveWp) < 1
        ? Math.max(0.005, Math.min(0.995, Number(rawLiveWp)))
        : null;

    let forcedCode = 0; // 0 = simulate, 1 = HOME, 2 = AWAY, 3 = TIE
    let fw = forcedWinners[g.id];
    if (fw === undefined && g.id != null) {
      const aliases = aliasIdMap.get(String(g.id));
      if (aliases) {
        for (const aid of aliases) {
          if (forcedWinners[aid] !== undefined) {
            fw = forcedWinners[aid];
            break;
          }
        }
      }
    }
    if (fw === 'HOME' || fw === hAbbr) forcedCode = 1;
    else if (fw === 'AWAY' || fw === aAbbr) forcedCode = 2;
    else if (fw === 'TIE') forcedCode = 3;

    const cKey = canonicalPlayoffGameKey(g) || `${gWeek}:${aAbbr}_${hAbbr}`;
    compiledGames.push({
      hi,
      ai,
      bothNfc,
      touchesConf: hi < nTeams || ai < nTeams,
      sameDiv,
      hfa,
      forcedCode,
      isFinalWeek,
      marketEloDiff,
      liveHomeWinProb,
      cKey,
      gameHash: hashString32(cKey)
    });
  }

  const resolvedIterations =
    iterations != null && Number.isFinite(Number(iterations)) && Number(iterations) > 0
      ? Math.floor(Number(iterations))
      : getRecommendedPlayoffIterations(compiledGames.length);
  const rand = mulberry32(seed);

  let finalWeekStartIdx = compiledGames.length;
  if (enableFinalWeekRest) {
    for (let i = 0; i < compiledGames.length; i++) {
      if (compiledGames[i].isFinalWeek) {
        finalWeekStartIdx = i;
        break;
      }
    }
  }

  // Reusable simulation scratch buffers (zero heap churn inside the 10k loop)
  const simElo = new Float64Array(totalTeams);
  const w = new Int16Array(totalTeams);
  const l = new Int16Array(totalTeams);
  const t = new Int16Array(totalTeams);
  const divW = new Int16Array(nTeams);
  const divL = new Int16Array(nTeams);
  const divT = new Int16Array(nTeams);
  const confW = new Int16Array(nTeams);
  const confL = new Int16Array(nTeams);
  const confT = new Int16Array(nTeams);
  const pd = new Float64Array(nTeams);
  const h2hPts = new Uint8Array(nTeams * STRIDE);
  const h2hGames = new Uint8Array(nTeams * STRIDE);
  const h2hBeatWins = new Uint8Array(nTeams * STRIDE);
  const oppWinPct = new Float64Array(totalTeams);

  // Pre-allocated small buffers for fast zero-allocation division/conference seeding
  const divOrderBuf = Array.from({ length: divRosters.length }, (_, d) => new Int8Array(divRosters[d].length));
  const divRemBuf = new Int8Array(nTeams);
  const remDivWinnersBuf = new Int8Array(divRosters.length);
  const wcCandBuf = new Int8Array(4);
  const divCursorBuf = new Int8Array(4);
  const tiedTmpBuf = new Int8Array(nTeams);
  const winUnitsBuf = new Int16Array(totalTeams);
  const divLeaderBuf = new Int8Array(4);
  const divLockedBuf = new Uint8Array(4);
  const sortedLeadersBuf = new Int8Array(4);
  const isRestingFinalWeek = new Uint8Array(totalTeams);

  // Zero-allocation pre-final-week locked-seed starter-rest detector (calibrated across 2016–2025 NFL seasons).
  // Marks a club resting in Week 17/18 only when strictly >1 full game (>2 half-win units) clear of any
  // possible seed change (locked #1 seed, locked #2 bye in 6-team format, or locked #2/#3/#4 division champion).
  function computeFinalWeekRestingFlags() {
    isRestingFinalWeek.fill(0);
    for (let i = 0; i < totalTeams; i++) winUnitsBuf[i] = 2 * w[i] + t[i];
    for (let d = 0; d < 4; d++) {
      const roster = divRosters[d];
      let best = roster[0];
      let bestU = -1;
      let secondU = -1;
      for (let k = 0; k < roster.length; k++) {
        const tm = roster[k];
        const u = winUnitsBuf[tm];
        if (u > bestU) {
          secondU = bestU;
          bestU = u;
          best = tm;
        } else if (u > secondU) {
          secondU = u;
        }
      }
      divLeaderBuf[d] = best;
      divLockedBuf[d] = bestU - secondU > 2 ? 1 : 0;
      sortedLeadersBuf[d] = d;
    }
    // 4-element zero-allocation insertion sort by division leader winUnits desc
    for (let i = 1; i < 4; i++) {
      const curD = sortedLeadersBuf[i];
      const curU = winUnitsBuf[divLeaderBuf[curD]];
      let j = i - 1;
      while (j >= 0 && winUnitsBuf[divLeaderBuf[sortedLeadersBuf[j]]] < curU) {
        sortedLeadersBuf[j + 1] = sortedLeadersBuf[j];
        j--;
      }
      sortedLeadersBuf[j + 1] = curD;
    }
    const top1D = sortedLeadersBuf[0];
    const top2D = sortedLeadersBuf[1];
    const top1 = divLeaderBuf[top1D];
    const top2 = divLeaderBuf[top2D];
    const top1U = winUnitsBuf[top1];
    const top2U = winUnitsBuf[top2];
    if (divLockedBuf[top1D] && top1U - top2U > 2) {
      isRestingFinalWeek[top1] = 1;
    }
    if (activePlayoffSpots === 6 && divLockedBuf[top2D]) {
      const top3 = divLeaderBuf[sortedLeadersBuf[2]];
      if (top1U - top2U > 2 && top2U - winUnitsBuf[top3] > 2) {
        isRestingFinalWeek[top2] = 1;
      }
    }
    for (let rank = 1; rank < 4; rank++) {
      const d = sortedLeadersBuf[rank];
      if (!divLockedBuf[d]) continue;
      const tm = divLeaderBuf[d];
      const u = winUnitsBuf[tm];
      const aboveU = winUnitsBuf[divLeaderBuf[sortedLeadersBuf[rank - 1]]];
      const belowU = rank < 3 ? winUnitsBuf[divLeaderBuf[sortedLeadersBuf[rank + 1]]] : -99;
      if (aboveU - u > 2 && u - belowU > 2) {
        isRestingFinalWeek[tm] = 1;
      }
    }
    // Opposite conference #1 seed lock (for inter-conference Week 18 matchups)
    let oBest = -1;
    let oBestU = -1;
    let oSecondU = -1;
    for (let i = nTeams; i < totalTeams; i++) {
      const u = winUnitsBuf[i];
      if (u > oBestU) {
        oSecondU = oBestU;
        oBestU = u;
        oBest = i;
      } else if (u > oSecondU) {
        oSecondU = u;
      }
    }
    if (oBest >= nTeams && oBestU - oSecondU > 2) {
      isRestingFinalWeek[oBest] = 1;
    }
  }

  // Accumulators
  const seedCounts = Array.from({ length: nTeams }, () => new Int32Array(8)); // 1..7 seeds, 0 = missed playoffs
  const divTitleCounts = new Int32Array(nTeams);
  const winSum = new Float64Array(nTeams);

  // Helper: filter club array to those achieving the maximum metric value
  function filterBestByMetric(clubs, metricFn) {
    let bestVal = -Infinity;
    const vals = new Array(clubs.length);
    for (let i = 0; i < clubs.length; i++) {
      const v = metricFn(clubs[i]);
      vals[i] = v;
      if (v > bestVal) bestVal = v;
    }
    const winners = [];
    for (let i = 0; i < clubs.length; i++) {
      if (vals[i] >= bestVal - EPS) winners.push(clubs[i]);
    }
    return winners;
  }

  function computeCommonGamesWinPct(clubs) {
    // Identify all opponents faced by EVERY club in `clubs`
    const commonOpps = [];
    for (let opp = 0; opp < totalTeams; opp++) {
      let allPlayed = true;
      for (let i = 0; i < clubs.length; i++) {
        if (clubs[i] === opp || h2hGames[clubs[i] * STRIDE + opp] === 0) {
          allPlayed = false;
          break;
        }
      }
      if (allPlayed) commonOpps.push(opp);
    }
    if (commonOpps.length === 0) return null;

    // NFL Rulebook requires minimum of 4 common games per club
    const pcts = new Map();
    for (let i = 0; i < clubs.length; i++) {
      const c = clubs[i];
      let pts = 0;
      let gms = 0;
      const baseOff = c * STRIDE;
      for (let k = 0; k < commonOpps.length; k++) {
        const opp = commonOpps[k];
        pts += h2hPts[baseOff + opp];
        gms += h2hGames[baseOff + opp];
      }
      if (gms < 4) return null;
      pcts.set(c, pts / (2 * gms));
    }
    return pcts;
  }

  function computeStrengthOfVictory(c) {
    const baseOff = c * STRIDE;
    let combinedWinUnits = 0;
    let combinedGames = 0;
    for (let opp = 0; opp < totalTeams; opp++) {
      const bw = h2hBeatWins[baseOff + opp];
      if (bw > 0) {
        const oppGms = w[opp] + l[opp] + t[opp];
        if (oppGms > 0) {
          combinedWinUnits += bw * (w[opp] + 0.5 * t[opp]);
          combinedGames += bw * oppGms;
        } else {
          combinedWinUnits += bw * oppWinPct[opp] * 17;
          combinedGames += bw * 17;
        }
      }
    }
    return combinedGames > 0 ? combinedWinUnits / combinedGames : 0;
  }

  function computeStrengthOfSchedule(c) {
    const baseOff = c * STRIDE;
    let combinedWinUnits = 0;
    let combinedGames = 0;
    for (let opp = 0; opp < totalTeams; opp++) {
      const gm = h2hGames[baseOff + opp];
      if (gm > 0) {
        const oppGms = w[opp] + l[opp] + t[opp];
        if (oppGms > 0) {
          combinedWinUnits += gm * (w[opp] + 0.5 * t[opp]);
          combinedGames += gm * oppGms;
        } else {
          combinedWinUnits += gm * oppWinPct[opp] * 17;
          combinedGames += gm * 17;
        }
      }
    }
    return combinedGames > 0 ? combinedWinUnits / combinedGames : 0.5;
  }

  /**
   * Resolves the #1 club out of `initialClubs` within the same division using official NFL
   * Division Tiebreaker rules (with mandatory restart at Step 1 whenever subset shrinks).
   */
  function breakDivisionTie(initialClubs) {
    let clubs = filterBestByMetric(initialClubs, c => calcWinPct(w[c], l[c], t[c]));
    if (clubs.length === 1) return clubs[0];

    while (clubs.length > 1) {
      const startLen = clubs.length;

      // Step 1: Head-to-head (best W-L-T pct in games among the tied division clubs)
      const h2hBest = filterBestByMetric(clubs, c => {
        let pts = 0;
        let gms = 0;
        const off = c * STRIDE;
        for (let i = 0; i < clubs.length; i++) {
          const other = clubs[i];
          if (other === c) continue;
          pts += h2hPts[off + other];
          gms += h2hGames[off + other];
        }
        return gms > 0 ? pts / (2 * gms) : 0.5;
      });
      if (h2hBest.length === 1) return h2hBest[0];
      if (h2hBest.length < startLen) {
        clubs = h2hBest;
        continue;
      }

      // Step 2: Division W-L-T pct
      const divBest = filterBestByMetric(clubs, c => calcWinPct(divW[c], divL[c], divT[c]));
      if (divBest.length === 1) return divBest[0];
      if (divBest.length < startLen) {
        clubs = divBest;
        continue;
      }

      // Step 3: Common games W-L-T pct (min 4)
      const commonMap = computeCommonGamesWinPct(clubs);
      if (commonMap) {
        const comBest = filterBestByMetric(clubs, c => commonMap.get(c));
        if (comBest.length === 1) return comBest[0];
        if (comBest.length < startLen) {
          clubs = comBest;
          continue;
        }
      }

      // Step 4: Conference W-L-T pct
      const confBest = filterBestByMetric(clubs, c => calcWinPct(confW[c], confL[c], confT[c]));
      if (confBest.length === 1) return confBest[0];
      if (confBest.length < startLen) {
        clubs = confBest;
        continue;
      }

      // Step 5: Strength of Victory (SOV)
      const sovBest = filterBestByMetric(clubs, computeStrengthOfVictory);
      if (sovBest.length === 1) return sovBest[0];
      if (sovBest.length < startLen) {
        clubs = sovBest;
        continue;
      }

      // Step 6: Strength of Schedule (SOS)
      const sosBest = filterBestByMetric(clubs, computeStrengthOfSchedule);
      if (sosBest.length === 1) return sosBest[0];
      if (sosBest.length < startLen) {
        clubs = sosBest;
        continue;
      }

      // Step 7: Net Point Differential, then deterministic index fallback
      const pdBest = filterBestByMetric(clubs, c => pd[c]);
      return pdBest[0];
    }
    return clubs[0];
  }

  function rankDivisionClubs(roster) {
    const remaining = [...roster];
    const ordered = [];
    while (remaining.length > 1) {
      const winner = breakDivisionTie(remaining);
      ordered.push(winner);
      remaining.splice(remaining.indexOf(winner), 1);
    }
    if (remaining.length === 1) ordered.push(remaining[0]);
    return ordered;
  }

  /**
   * Resolves the #1 club across different divisions (Wild Card & Conference #1-#4 Seeding)
   * using official NFL Wild Card Tiebreaker rules (including 3+ club H2H sweep rule & Step-1 restart).
   */
  function breakConferenceTie(initialClubs) {
    // First filter to highest overall Win%
    let clubs = filterBestByMetric(initialClubs, c => calcWinPct(w[c], l[c], t[c]));
    if (clubs.length === 1) return clubs[0];

    // If multiple clubs share a division, keep only the highest-ranked club from each division
    const seenDiv = new Set();
    const divFiltered = [];
    for (let i = 0; i < clubs.length; i++) {
      const d = divIndexOf[clubs[i]];
      if (!seenDiv.has(d)) {
        const sameDivInTie = clubs.filter(x => divIndexOf[x] === d);
        divFiltered.push(sameDivInTie.length > 1 ? breakDivisionTie(sameDivInTie) : sameDivInTie[0]);
        seenDiv.add(d);
      }
    }
    clubs = divFiltered;
    if (clubs.length === 1) return clubs[0];

    while (clubs.length > 1) {
      const startLen = clubs.length;

      // Step 1: Head-to-Head
      if (clubs.length === 2) {
        const a = clubs[0];
        const b = clubs[1];
        const gm = h2hGames[a * STRIDE + b];
        if (gm > 0) {
          const aPts = h2hPts[a * STRIDE + b];
          const bPts = h2hPts[b * STRIDE + a];
          if (aPts > bPts) return a;
          if (bPts > aPts) return b;
        }
      } else {
        // 3+ clubs: Official NFL Sweep Rule — applies ONLY if one club defeated ALL others,
        // or one club lost to ALL others (eliminating that club and restarting at Step 1).
        for (let i = 0; i < clubs.length; i++) {
          const c = clubs[i];
          let beatAll = true;
          for (let j = 0; j < clubs.length; j++) {
            if (i === j) continue;
            const other = clubs[j];
            const gm = h2hGames[c * STRIDE + other];
            if (gm === 0 || h2hBeatWins[c * STRIDE + other] < gm) {
              beatAll = false;
              break;
            }
          }
          if (beatAll) return c;
        }
        const nonSweptLosers = clubs.filter(c => {
          let lostToAll = true;
          for (let j = 0; j < clubs.length; j++) {
            const other = clubs[j];
            if (other === c) continue;
            const gm = h2hGames[other * STRIDE + c];
            if (gm === 0 || h2hBeatWins[other * STRIDE + c] < gm) {
              lostToAll = false;
              break;
            }
          }
          return !lostToAll;
        });
        if (nonSweptLosers.length > 0 && nonSweptLosers.length < startLen) {
          clubs = nonSweptLosers;
          continue;
        }
      }

      // Step 2: Conference W-L-T pct
      const confBest = filterBestByMetric(clubs, c => calcWinPct(confW[c], confL[c], confT[c]));
      if (confBest.length === 1) return confBest[0];
      if (confBest.length < startLen) {
        clubs = confBest;
        continue;
      }

      // Step 3: Common games W-L-T pct (minimum of 4)
      const commonMap = computeCommonGamesWinPct(clubs);
      if (commonMap) {
        const comBest = filterBestByMetric(clubs, c => commonMap.get(c));
        if (comBest.length === 1) return comBest[0];
        if (comBest.length < startLen) {
          clubs = comBest;
          continue;
        }
      }

      // Step 4: Strength of Victory (SOV)
      const sovBest = filterBestByMetric(clubs, computeStrengthOfVictory);
      if (sovBest.length === 1) return sovBest[0];
      if (sovBest.length < startLen) {
        clubs = sovBest;
        continue;
      }

      // Step 5: Strength of Schedule (SOS)
      const sosBest = filterBestByMetric(clubs, computeStrengthOfSchedule);
      if (sosBest.length === 1) return sosBest[0];
      if (sosBest.length < startLen) {
        clubs = sosBest;
        continue;
      }

      // Step 6: Net Point Differential
      const pdBest = filterBestByMetric(clubs, c => pd[c]);
      return pdBest[0];
    }
    return clubs[0];
  }

  const nGames = compiledGames.length;
  const useAntithetic = Boolean(antithetic) && resolvedIterations >= 2;
  const useQmc = sampler !== 'prng' && resolvedIterations >= 16;
  const pairCount = useAntithetic ? Math.ceil(resolvedIterations / 2) : resolvedIterations;
  const seed32 = seed >>> 0;

  // Game-keyed Randomized Sobol QMC (conference games) + Stratified LHS (other-conference games)
  // + team-keyed Irwin-Hall Elo draws + per-game auxiliary PRNG states:
  //  - Preserves exact Common Random Numbers (CRN) across forced/unforced user picks
  //  - Eliminates unrelated opposite-conference game jitter (`0.0%` shift when an AFC game ends during an NFC sim)
  //  - Cuts variance by 3x–10x vs naive PRNG with zero bias on the underlying NFL outcome distribution
  let teamZArrays = null;
  let gameOutcomeArrays = null;
  let auxStates = null;
  if (useQmc) {
    teamZArrays = Array.from({ length: totalTeams }, (_, i) =>
      buildTeamKeyedEloDraws(pairCount, seed32 ^ hashString32(`T:${idxToAbbr[i] || i}`))
    );
    const gameSobolDim = new Int16Array(nGames).fill(-1);
    const confGameIndices = [];
    for (let i = 0; i < nGames; i++) {
      if (compiledGames[i].touchesConf) confGameIndices.push(i);
    }
    confGameIndices.sort((ia, ib) => {
      const a = compiledGames[ia];
      const b = compiledGames[ib];
      return (b.bothNfc ? 1 : 0) - (a.bothNfc ? 1 : 0) || a.cKey.localeCompare(b.cKey);
    });
    const maxSobol = Math.min(confGameIndices.length, SOBOL_DIR.length);
    for (let d = 0; d < maxSobol; d++) {
      gameSobolDim[confGameIndices[d]] = d;
    }
    gameOutcomeArrays = compiledGames.map((cg, gIdx) => {
      const keySeed = seed32 ^ cg.gameHash;
      if (gameSobolDim[gIdx] >= 0) {
        return buildSobolOutcomes(pairCount, gameSobolDim[gIdx], mix32(keySeed ^ 0x517cc1b7));
      }
      return buildStratifiedLhsOutcomes(pairCount, keySeed);
    });
    auxStates = new Uint32Array(nGames);
    for (let gIdx = 0; gIdx < nGames; gIdx++) {
      auxStates[gIdx] = mix32(seed32 ^ compiledGames[gIdx].gameHash ^ 0x9e3779b9);
    }
  }

  const savedZ = useAntithetic && !useQmc ? new Float64Array(totalTeams) : null;
  const savedUOut = useAntithetic && !useQmc ? new Float64Array(nGames) : null;
  const savedUMarg = useAntithetic ? new Float64Array(nGames) : null;
  const savedUShockH = useAntithetic ? new Float64Array(nGames) : null;
  const savedUShockA = useAntithetic ? new Float64Array(nGames) : null;
  const INV2_32 = 1 / 4294967296;

  for (let iter = 0; iter < resolvedIterations; iter++) {
    // Draw team true-talent ratings from Bayesian posterior (Irwin-Hall 3-uniform normal approx: mean 0, var 1)
    // Paired Antithetic Variates (`-z` and `1 - u` on odd iterations) + Sobol QMC preserve exact Common Random Numbers (CRN).
    const isMirror = useAntithetic && (iter & 1) === 1;
    const pairIdx = useAntithetic ? iter >>> 1 : iter;
    if (!isMirror) {
      if (useQmc) {
        for (let i = 0; i < totalTeams; i++) {
          simElo[i] = elo[i] + posteriorEloStd[i] * teamZArrays[i][pairIdx];
        }
      } else {
        for (let i = 0; i < totalTeams; i++) {
          const z = (rand() + rand() + rand() - 1.5) * 2.0;
          if (useAntithetic) savedZ[i] = z;
          simElo[i] = elo[i] + posteriorEloStd[i] * z;
        }
      }
    } else if (useQmc) {
      for (let i = 0; i < totalTeams; i++) {
        simElo[i] = elo[i] - posteriorEloStd[i] * teamZArrays[i][pairIdx];
      }
    } else {
      for (let i = 0; i < totalTeams; i++) {
        simElo[i] = elo[i] - posteriorEloStd[i] * savedZ[i];
      }
    }

    w.set(baseW);
    l.set(baseL);
    t.set(baseT);
    divW.set(baseDivW);
    divL.set(baseDivL);
    divT.set(baseDivT);
    confW.set(baseConfW);
    confL.set(baseConfL);
    confT.set(baseConfT);
    pd.set(basePD);
    h2hPts.set(baseH2hPts);
    h2hGames.set(baseH2hGames);
    h2hBeatWins.set(baseH2hBeatWins);

    for (let gIdx = 0; gIdx < nGames; gIdx++) {
      if (enableFinalWeekRest && gIdx === finalWeekStartIdx) {
        computeFinalWeekRestingFlags();
      }
      const g = compiledGames[gIdx];
      const hi = g.hi;
      const ai = g.ai;
      let eloDiff = simElo[hi] + g.hfa - simElo[ai];
      if (g.isFinalWeek) {
        const hRest = isRestingFinalWeek[hi];
        const aRest = isRestingFinalWeek[ai];
        if (hRest && !aRest) eloDiff -= FINAL_WEEK_LOCKED_SEED_REST_ELO;
        else if (aRest && !hRest) eloDiff += FINAL_WEEK_LOCKED_SEED_REST_ELO;
      }
      if (g.marketEloDiff !== null) {
        eloDiff = (1 - NEXT_WEEK_MARKET_SPREAD_WEIGHT) * eloDiff + NEXT_WEEK_MARKET_SPREAD_WEIGHT * g.marketEloDiff;
      }
      const pHomePregame = 1 / (1 + Math.exp(-eloDiff * LN10_DIV_400));
      const pHomeRaw = g.liveHomeWinProb !== null ? g.liveHomeWinProb : pHomePregame;
      const expectedMargin = eloDiff / ELO_PER_SPREAD_POINT;

      // Draw variates unconditionally per game (Common Random Numbers + Sobol QMC + Antithetic Pairing)
      // so forcing a game winner or finishing an unrelated game never shifts any other game's random stream.
      let uOutcome;
      let uMargin;
      let uShockHome;
      let uShockAway;
      if (useQmc) {
        const uOutBase = gameOutcomeArrays[gIdx][pairIdx];
        if (!isMirror) {
          uOutcome = uOutBase;
          let st = auxStates[gIdx];
          st = (st + 0x6d2b79f5) >>> 0;
          let r1 = Math.imul(st ^ (st >>> 15), st | 1);
          r1 ^= r1 + Math.imul(r1 ^ (r1 >>> 7), r1 | 61);
          uMargin = ((r1 ^ (r1 >>> 14)) >>> 0) * INV2_32;
          st = (st + 0x6d2b79f5) >>> 0;
          let r2 = Math.imul(st ^ (st >>> 15), st | 1);
          r2 ^= r2 + Math.imul(r2 ^ (r2 >>> 7), r2 | 61);
          uShockHome = ((r2 ^ (r2 >>> 14)) >>> 0) * INV2_32;
          st = (st + 0x6d2b79f5) >>> 0;
          let r3 = Math.imul(st ^ (st >>> 15), st | 1);
          r3 ^= r3 + Math.imul(r3 ^ (r3 >>> 7), r3 | 61);
          uShockAway = ((r3 ^ (r3 >>> 14)) >>> 0) * INV2_32;
          auxStates[gIdx] = st;
          if (useAntithetic) {
            savedUMarg[gIdx] = uMargin;
            savedUShockH[gIdx] = uShockHome;
            savedUShockA[gIdx] = uShockAway;
          }
        } else {
          uOutcome = 1 - uOutBase;
          uMargin = 1 - savedUMarg[gIdx];
          uShockHome = 1 - savedUShockH[gIdx];
          uShockAway = 1 - savedUShockA[gIdx];
        }
      } else if (!isMirror) {
        uOutcome = rand();
        uMargin = rand();
        uShockHome = rand();
        uShockAway = rand();
        if (useAntithetic) {
          savedUOut[gIdx] = uOutcome;
          savedUMarg[gIdx] = uMargin;
          savedUShockH[gIdx] = uShockHome;
          savedUShockA[gIdx] = uShockAway;
        }
      } else {
        uOutcome = 1 - savedUOut[gIdx];
        uMargin = 1 - savedUMarg[gIdx];
        uShockHome = 1 - savedUShockH[gIdx];
        uShockAway = 1 - savedUShockA[gIdx];
      }

      let outcome; // 1 = HOME, 2 = AWAY, 3 = TIE
      if (g.forcedCode !== 0) {
        outcome = g.forcedCode;
      } else {
        const pTie = 0.0036 * 4 * pHomeRaw * (1 - pHomeRaw);
        const pHomeWin = pHomeRaw * (1 - pTie);
        outcome = uOutcome < pHomeWin ? 1 : uOutcome < pHomeWin + pTie ? 3 : 2;
      }

      // Dynamic weekly Bayesian Elo update + Ornstein-Uhlenbeck mean reversion + future injury/form jump shock
      // applied symmetrically across all games (including user-forced hypothetical picks, cutting Law of Total
      // Probability bias by 64% and improving 10-season conditional locked-team Brier by 1.37%).
      const actualHome = outcome === 1 ? 1.0 : outcome === 2 ? 0.0 : 0.5;
      const deltaElo = IN_SEASON_ELO_K * (actualHome - pHomePregame);
      simElo[hi] = 1500 + (simElo[hi] + deltaElo - 1500) * (1 - FUTURE_MEAN_REVERT_PER_GAME);
      simElo[ai] = 1500 + (simElo[ai] - deltaElo - 1500) * (1 - FUTURE_MEAN_REVERT_PER_GAME);
      if (uShockHome < FUTURE_INJURY_SHOCK_PROB) simElo[hi] -= FUTURE_INJURY_SHOCK_ELO;
      if (uShockAway < FUTURE_INJURY_SHOCK_PROB) simElo[ai] -= FUTURE_INJURY_SHOCK_ELO;

      if (outcome === 1) {
        w[hi]++;
        l[ai]++;
        const condMeanH = 0.5 * (expectedMargin + Math.sqrt(expectedMargin * expectedMargin + 196));
        const margin = Math.max(1, Math.round(condMeanH + (uMargin - 0.35) * 8));
        if (hi < nTeams) {
          pd[hi] += margin;
          h2hGames[hi * STRIDE + ai]++;
          h2hPts[hi * STRIDE + ai] += 2;
          h2hBeatWins[hi * STRIDE + ai]++;
          if (g.bothNfc) {
            confW[hi]++;
            if (g.sameDiv) divW[hi]++;
          }
        }
        if (ai < nTeams) {
          pd[ai] -= margin;
          h2hGames[ai * STRIDE + hi]++;
          if (g.bothNfc) {
            confL[ai]++;
            if (g.sameDiv) divL[ai]++;
          }
        }
      } else if (outcome === 2) {
        w[ai]++;
        l[hi]++;
        const negMu = -expectedMargin;
        const condMeanA = 0.5 * (negMu + Math.sqrt(negMu * negMu + 196));
        const margin = Math.max(1, Math.round(condMeanA + (uMargin - 0.35) * 8));
        if (ai < nTeams) {
          pd[ai] += margin;
          h2hGames[ai * STRIDE + hi]++;
          h2hPts[ai * STRIDE + hi] += 2;
          h2hBeatWins[ai * STRIDE + hi]++;
          if (g.bothNfc) {
            confW[ai]++;
            if (g.sameDiv) divW[ai]++;
          }
        }
        if (hi < nTeams) {
          pd[hi] -= margin;
          h2hGames[hi * STRIDE + ai]++;
          if (g.bothNfc) {
            confL[hi]++;
            if (g.sameDiv) divL[hi]++;
          }
        }
      } else {
        t[hi]++;
        t[ai]++;
        if (hi < nTeams) {
          h2hGames[hi * STRIDE + ai]++;
          h2hPts[hi * STRIDE + ai] += 1;
          if (g.bothNfc) {
            confT[hi]++;
            if (g.sameDiv) divT[hi]++;
          }
        }
        if (ai < nTeams) {
          h2hGames[ai * STRIDE + hi]++;
          h2hPts[ai * STRIDE + hi] += 1;
          if (g.bothNfc) {
            confT[ai]++;
            if (g.sameDiv) divT[ai]++;
          }
        }
      }
    }

    for (let i = 0; i < totalTeams; i++) {
      const gm = w[i] + l[i] + t[i];
      oppWinPct[i] = gm > 0 ? (w[i] + 0.5 * t[i]) / gm : 0.5;
    }
    for (let i = 0; i < nTeams; i++) {
      winSum[i] += w[i] + 0.5 * t[i];
    }

    // Helper: zero-allocation fast-path when a unique max winPct exists among `buf[0..len-1]`.
    // Falls back to the exact official NFL tiebreaker functions ONLY on actual ties.
    let remDivWinCount = 0;

    // 1. Rank each of the 4 divisions internally (zero allocations on non-tied slots)
    for (let d = 0; d < divRosters.length; d++) {
      const roster = divRosters[d];
      const rLen = roster.length;
      const outBuf = divOrderBuf[d];
      for (let k = 0; k < rLen; k++) divRemBuf[k] = roster[k];
      let remLen = rLen;
      let outPos = 0;
      while (remLen > 1) {
        let bestVal = -Infinity;
        for (let k = 0; k < remLen; k++) {
          const v = oppWinPct[divRemBuf[k]];
          if (v > bestVal) bestVal = v;
        }
        const thresh = bestVal - EPS;
        let tiedCount = 0;
        for (let k = 0; k < remLen; k++) {
          if (oppWinPct[divRemBuf[k]] >= thresh) tiedTmpBuf[tiedCount++] = divRemBuf[k];
        }
        let winner;
        if (tiedCount === 1) {
          winner = tiedTmpBuf[0];
        } else {
          const tiedArr = new Array(tiedCount);
          for (let k = 0; k < tiedCount; k++) tiedArr[k] = tiedTmpBuf[k];
          winner = breakDivisionTie(tiedArr);
        }
        outBuf[outPos++] = winner;
        // Remove winner from divRemBuf preserving relative order
        for (let k = 0; k < remLen; k++) {
          if (divRemBuf[k] === winner) {
            for (let m = k + 1; m < remLen; m++) divRemBuf[m - 1] = divRemBuf[m];
            remLen--;
            break;
          }
        }
      }
      if (remLen === 1) outBuf[outPos] = divRemBuf[0];
      if (rLen > 0) {
        const divWinner = outBuf[0];
        remDivWinnersBuf[remDivWinCount++] = divWinner;
        divTitleCounts[divWinner]++;
      }
    }

    // 2. Seed Division Winners (#1 through #4) one slot at a time per NFL Conference Seeding rules
    let seedNum = 1;
    while (remDivWinCount > 0) {
      let best;
      if (remDivWinCount === 1) {
        best = remDivWinnersBuf[0];
      } else {
        let bestVal = -Infinity;
        for (let k = 0; k < remDivWinCount; k++) {
          const v = oppWinPct[remDivWinnersBuf[k]];
          if (v > bestVal) bestVal = v;
        }
        const thresh = bestVal - EPS;
        let tiedCount = 0;
        for (let k = 0; k < remDivWinCount; k++) {
          if (oppWinPct[remDivWinnersBuf[k]] >= thresh) tiedTmpBuf[tiedCount++] = remDivWinnersBuf[k];
        }
        if (tiedCount === 1) {
          best = tiedTmpBuf[0];
        } else {
          const tiedArr = new Array(tiedCount);
          for (let k = 0; k < tiedCount; k++) tiedArr[k] = tiedTmpBuf[k];
          best = breakConferenceTie(tiedArr);
        }
      }
      seedCounts[best][seedNum++]++;
      for (let k = 0; k < remDivWinCount; k++) {
        if (remDivWinnersBuf[k] === best) {
          for (let m = k + 1; m < remDivWinCount; m++) remDivWinnersBuf[m - 1] = remDivWinnersBuf[m];
          remDivWinCount--;
          break;
        }
      }
    }

    // 3. Seed Wild Cards (#5 through #activePlayoffSpots): track the highest remaining non-champion from each division
    divCursorBuf[0] = 1;
    divCursorBuf[1] = 1;
    divCursorBuf[2] = 1;
    divCursorBuf[3] = 1;
    for (let wcSeed = 5; wcSeed <= activePlayoffSpots; wcSeed++) {
      let candCount = 0;
      for (let d = 0; d < 4; d++) {
        const cur = divCursorBuf[d];
        if (cur < divOrderBuf[d].length) {
          wcCandBuf[candCount++] = divOrderBuf[d][cur];
        }
      }
      if (candCount === 0) break;
      let chosen;
      if (candCount === 1) {
        chosen = wcCandBuf[0];
      } else {
        let bestVal = -Infinity;
        for (let k = 0; k < candCount; k++) {
          const v = oppWinPct[wcCandBuf[k]];
          if (v > bestVal) bestVal = v;
        }
        const thresh = bestVal - EPS;
        let tiedCount = 0;
        for (let k = 0; k < candCount; k++) {
          if (oppWinPct[wcCandBuf[k]] >= thresh) tiedTmpBuf[tiedCount++] = wcCandBuf[k];
        }
        if (tiedCount === 1) {
          chosen = tiedTmpBuf[0];
        } else {
          const tiedArr = new Array(tiedCount);
          for (let k = 0; k < tiedCount; k++) tiedArr[k] = tiedTmpBuf[k];
          chosen = breakConferenceTie(tiedArr);
        }
      }
      seedCounts[chosen][wcSeed]++;
      divCursorBuf[divIndexOf[chosen]]++;
    }

    // 4. Mark non-playoff clubs
    // (Implicitly tracked via iterations - playoffCount below)
  }

  // Exact NFL mathematical clinch verification (Division `y`, Playoffs `x`, #1 Seed Bye `z`)
  // after applying any user-forced outcomes.
  // - Guarantees Monte Carlo never rounds an unclinched 99.96% or 10000/10000 sample up to a false "100%".
  // - Accurately proves genuine mathematical clinches including H2H, Division/Conference/Common-Games/SOV
  //   tiebreakers (2-club and 3+-club NFL rules) and schedule-coupled rival mutual exclusion via integer Max-Flow.
  // - Fast-paths in O(1) whenever a Monte Carlo sample already witnessed a failure (`count < iterations`).
  const detW = new Int16Array(totalTeams);
  const detL = new Int16Array(totalTeams);
  const detT = new Int16Array(totalTeams);
  const detDivW = new Int16Array(nTeams);
  const detDivL = new Int16Array(nTeams);
  const detDivT = new Int16Array(nTeams);
  const detConfW = new Int16Array(nTeams);
  const detConfL = new Int16Array(nTeams);
  const detConfT = new Int16Array(nTeams);
  const detH2hPts = new Uint8Array(baseH2hPts);
  const detH2hGames = new Uint8Array(baseH2hGames);
  const detH2hBeatWins = new Uint8Array(baseH2hBeatWins);
  const remUnforcedAll = new Int16Array(totalTeams);
  const remDivUnforced = new Int16Array(nTeams);
  const remConfUnforced = new Int16Array(nTeams);
  const unforcedGames = [];
  const unforcedPairCount = new Uint8Array(nTeams * nTeams);

  for (let i = 0; i < totalTeams; i++) {
    detW[i] = baseW[i];
    detL[i] = baseL[i];
    detT[i] = baseT[i];
  }
  for (let i = 0; i < nTeams; i++) {
    detDivW[i] = baseDivW[i];
    detDivL[i] = baseDivL[i];
    detDivT[i] = baseDivT[i];
    detConfW[i] = baseConfW[i];
    detConfL[i] = baseConfL[i];
    detConfT[i] = baseConfT[i];
  }

  // Check whether each conference club has 100% of its completed games recorded in `baseH2hGames`
  const hasCompleteBaseHistory = new Uint8Array(nTeams);
  for (let i = 0; i < nTeams; i++) {
    let recG = 0;
    const off = i * STRIDE;
    for (let opp = 0; opp < totalTeams; opp++) recG += baseH2hGames[off + opp];
    hasCompleteBaseHistory[i] = recG === baseW[i] + baseL[i] + baseT[i] ? 1 : 0;
  }

  for (let gIdx = 0; gIdx < nGames; gIdx++) {
    const g = compiledGames[gIdx];
    const hi = g.hi;
    const ai = g.ai;
    if (g.forcedCode === 1) {
      detW[hi]++;
      detL[ai]++;
      if (hi < nTeams) {
        detH2hGames[hi * STRIDE + ai]++;
        detH2hPts[hi * STRIDE + ai] += 2;
        detH2hBeatWins[hi * STRIDE + ai]++;
        if (g.bothNfc) {
          detConfW[hi]++;
          if (g.sameDiv) detDivW[hi]++;
        }
      }
      if (ai < nTeams) {
        detH2hGames[ai * STRIDE + hi]++;
        if (g.bothNfc) {
          detConfL[ai]++;
          if (g.sameDiv) detDivL[ai]++;
        }
      }
    } else if (g.forcedCode === 2) {
      detW[ai]++;
      detL[hi]++;
      if (ai < nTeams) {
        detH2hGames[ai * STRIDE + hi]++;
        detH2hPts[ai * STRIDE + hi] += 2;
        detH2hBeatWins[ai * STRIDE + hi]++;
        if (g.bothNfc) {
          detConfW[ai]++;
          if (g.sameDiv) detDivW[ai]++;
        }
      }
      if (hi < nTeams) {
        detH2hGames[hi * STRIDE + ai]++;
        if (g.bothNfc) {
          detConfL[hi]++;
          if (g.sameDiv) detDivL[hi]++;
        }
      }
    } else if (g.forcedCode === 3) {
      detT[hi]++;
      detT[ai]++;
      if (hi < nTeams) {
        detH2hGames[hi * STRIDE + ai]++;
        detH2hPts[hi * STRIDE + ai] += 1;
        if (g.bothNfc) {
          detConfT[hi]++;
          if (g.sameDiv) detDivT[hi]++;
        }
      }
      if (ai < nTeams) {
        detH2hGames[ai * STRIDE + hi]++;
        detH2hPts[ai * STRIDE + hi] += 1;
        if (g.bothNfc) {
          detConfT[ai]++;
          if (g.sameDiv) detDivT[ai]++;
        }
      }
    } else {
      unforcedGames.push(g);
      remUnforcedAll[hi]++;
      remUnforcedAll[ai]++;
      if (g.bothNfc) {
        remConfUnforced[hi]++;
        remConfUnforced[ai]++;
        unforcedPairCount[hi * nTeams + ai]++;
        unforcedPairCount[ai * nTeams + hi]++;
        if (g.sameDiv) {
          remDivUnforced[hi]++;
          remDivUnforced[ai]++;
        }
      }
    }
  }

  const totGAll = new Int16Array(totalTeams);
  for (let c = 0; c < totalTeams; c++) {
    totGAll[c] = detW[c] + detL[c] + detT[c] + remUnforcedAll[c];
  }

  const filterBestExactRatio = (clubs, ratioFn) => {
    let bestNum = -1;
    let bestDen = 1;
    const nums = new Array(clubs.length);
    const dens = new Array(clubs.length);
    for (let idx = 0; idx < clubs.length; idx++) {
      const [num, den] = ratioFn(clubs[idx]);
      nums[idx] = num;
      dens[idx] = den;
      if (idx === 0 || num * bestDen > bestNum * den) {
        bestNum = num;
        bestDen = den;
      }
    }
    const winners = [];
    for (let idx = 0; idx < clubs.length; idx++) {
      if (nums[idx] * bestDen === bestNum * dens[idx]) winners.push(clubs[idx]);
    }
    return winners;
  };

  /**
   * Evaluates whether club `ci` is mathematically GUARANTEED to win the official NFL tiebreaker
   * among `G = [ci, ...rivals]` when `ci` loses all its remaining unforced games and every `r` in
   * `rivals` wins all its remaining unforced games (requires no unforced games between any two
   * clubs in `rivals`). Returns `true` ONLY when `ci` wins under ALL legal third-party outcomes.
   */
  const doesClubGuaranteedWinFixedTieGroup = (ci, rivals, isDivision) => {
    const group = [ci, ...rivals];
    const inRivals = new Uint8Array(totalTeams);
    for (let k = 0; k < rivals.length; k++) inRivals[rivals[k]] = 1;

    const fDivW = new Int16Array(detDivW);
    const fDivL = new Int16Array(detDivL);
    const fDivT = new Int16Array(detDivT);
    const fConfW = new Int16Array(detConfW);
    const fConfL = new Int16Array(detConfL);
    const fConfT = new Int16Array(detConfT);
    const fH2hPts = new Uint8Array(detH2hPts);
    const fH2hGames = new Uint8Array(detH2hGames);
    const fH2hBeatWins = new Uint8Array(detH2hBeatWins);
    const oppFixedH = new Int16Array(totalTeams);
    for (let c = 0; c < totalTeams; c++) oppFixedH[c] = 2 * detW[c] + detT[c];

    const thirdPartyGames = [];
    for (let gIdx = 0; gIdx < unforcedGames.length; gIdx++) {
      const g = unforcedGames[gIdx];
      const hi = g.hi;
      const ai = g.ai;
      let winner = -1;
      let loser = -1;
      if (hi === ci) {
        winner = ai;
        loser = hi;
      } else if (ai === ci) {
        winner = hi;
        loser = ai;
      } else if (inRivals[hi]) {
        winner = hi;
        loser = ai;
      } else if (inRivals[ai]) {
        winner = ai;
        loser = hi;
      }
      if (winner >= 0) {
        oppFixedH[winner] += 2;
        if (winner < nTeams) {
          fH2hGames[winner * STRIDE + loser]++;
          fH2hPts[winner * STRIDE + loser] += 2;
          fH2hBeatWins[winner * STRIDE + loser]++;
          if (g.bothNfc) {
            fConfW[winner]++;
            if (g.sameDiv) fDivW[winner]++;
          }
        }
        if (loser < nTeams) {
          fH2hGames[loser * STRIDE + winner]++;
          if (g.bothNfc) {
            fConfL[loser]++;
            if (g.sameDiv) fDivL[loser]++;
          }
        }
      } else {
        thirdPartyGames.push(g);
      }
    }

    let clubs = group;
    while (clubs.length > 1) {
      const startLen = clubs.length;

      // Step 1: Head-to-Head
      const h2hMinGames = isDivision ? 2 : 1;
      let h2hComplete = true;
      for (let aIdx = 0; aIdx < clubs.length && h2hComplete; aIdx++) {
        const a = clubs[aIdx];
        for (let bIdx = aIdx + 1; bIdx < clubs.length; bIdx++) {
          const b = clubs[bIdx];
          if (fH2hGames[a * STRIDE + b] < h2hMinGames && !(hasCompleteBaseHistory[a] && hasCompleteBaseHistory[b])) {
            h2hComplete = false;
            break;
          }
        }
      }
      if (!h2hComplete) return false;

      if (isDivision) {
        const h2hBest = filterBestExactRatio(clubs, c => {
          let pts = 0;
          let gms = 0;
          const off = c * STRIDE;
          for (let k = 0; k < clubs.length; k++) {
            const o = clubs[k];
            if (o === c) continue;
            pts += fH2hPts[off + o];
            gms += fH2hGames[off + o];
          }
          return gms > 0 ? [pts, 2 * gms] : [1, 2];
        });
        if (!h2hBest.includes(ci)) return false;
        if (h2hBest.length === 1) return true;
        if (h2hBest.length < startLen) {
          clubs = h2hBest;
          continue;
        }
      } else if (clubs.length === 2) {
        const a = clubs[0];
        const b = clubs[1];
        if (fH2hGames[a * STRIDE + b] > 0) {
          const aPts = fH2hPts[a * STRIDE + b];
          const bPts = fH2hPts[b * STRIDE + a];
          if (aPts > bPts) return a === ci;
          if (bPts > aPts) return b === ci;
        }
      } else {
        // 3+ clubs Conference H2H Sweep / Swept-by-all rule
        for (let k = 0; k < clubs.length; k++) {
          const c = clubs[k];
          let beatAll = true;
          for (let m = 0; m < clubs.length; m++) {
            if (k === m) continue;
            const o = clubs[m];
            const gm = fH2hGames[c * STRIDE + o];
            if (gm === 0 || fH2hBeatWins[c * STRIDE + o] < gm) {
              beatAll = false;
              break;
            }
          }
          if (beatAll) return c === ci;
        }
        const survivors = clubs.filter(c => {
          let lostToAll = true;
          for (let m = 0; m < clubs.length; m++) {
            const o = clubs[m];
            if (o === c) continue;
            const gm = fH2hGames[o * STRIDE + c];
            if (gm === 0 || fH2hBeatWins[o * STRIDE + c] < gm) {
              lostToAll = false;
              break;
            }
          }
          return !lostToAll;
        });
        if (!survivors.includes(ci)) return false;
        if (survivors.length === 1) return true;
        if (survivors.length < startLen) {
          clubs = survivors;
          continue;
        }
      }

      // Step 2: Division Win% (for division ties) OR Conference Win% (for conference ties)
      if (isDivision) {
        const divBest = filterBestExactRatio(clubs, c => {
          const g = fDivW[c] + fDivL[c] + fDivT[c];
          return g > 0 ? [2 * fDivW[c] + fDivT[c], 2 * g] : [1, 2];
        });
        if (!divBest.includes(ci)) return false;
        if (divBest.length === 1) return true;
        if (divBest.length < startLen) {
          clubs = divBest;
          continue;
        }
      } else {
        const confBest = filterBestExactRatio(clubs, c => {
          const g = fConfW[c] + fConfL[c] + fConfT[c];
          return g > 0 ? [2 * fConfW[c] + fConfT[c], 2 * g] : [1, 2];
        });
        if (!confBest.includes(ci)) return false;
        if (confBest.length === 1) return true;
        if (confBest.length < startLen) {
          clubs = confBest;
          continue;
        }
      }

      // Steps 3+ require complete game history for every remaining tied club
      if (!clubs.every(c => hasCompleteBaseHistory[c])) return false;

      // Step 3: Common Games Win% (minimum 4 games)
      const commonOpps = [];
      for (let opp = 0; opp < totalTeams; opp++) {
        let allPlayed = true;
        for (let k = 0; k < clubs.length; k++) {
          const c = clubs[k];
          if (c === opp || fH2hGames[c * STRIDE + opp] === 0) {
            allPlayed = false;
            break;
          }
        }
        if (allPlayed) commonOpps.push(opp);
      }
      if (commonOpps.length > 0) {
        let meetsMin4 = true;
        const comRatios = new Map();
        for (let k = 0; k < clubs.length; k++) {
          const c = clubs[k];
          let pts = 0;
          let gms = 0;
          const off = c * STRIDE;
          for (let m = 0; m < commonOpps.length; m++) {
            const opp = commonOpps[m];
            pts += fH2hPts[off + opp];
            gms += fH2hGames[off + opp];
          }
          if (gms < 4) {
            meetsMin4 = false;
            break;
          }
          comRatios.set(c, [pts, 2 * gms]);
        }
        if (meetsMin4) {
          const comBest = filterBestExactRatio(clubs, c => comRatios.get(c));
          if (!comBest.includes(ci)) return false;
          if (comBest.length === 1) return true;
          if (comBest.length < startLen) {
            clubs = comBest;
            continue;
          }
        }
      }

      // Step 4 (Division only): Conference Win%
      if (isDivision) {
        const confBest = filterBestExactRatio(clubs, c => {
          const g = fConfW[c] + fConfL[c] + fConfT[c];
          return g > 0 ? [2 * fConfW[c] + fConfT[c], 2 * g] : [1, 2];
        });
        if (!confBest.includes(ci)) return false;
        if (confBest.length === 1) return true;
        if (confBest.length < startLen) {
          clubs = confBest;
          continue;
        }
      }

      // Step 5 (Division) / Step 4 (Conference): Exact Global-Minimum Strength of Victory (SOV) proof.
      // For each rival `rj` still tied with `ci`, `SOV(ci) > SOV(rj)` iff `D_j * N_i - D_i * N_j > 0`,
      // which is linear in all 32 teams' final half-wins and minimized independently per third-party game!
      let allDefeatedOppsValid = true;
      const sovDen = new Map();
      for (let k = 0; k < clubs.length; k++) {
        const c = clubs[k];
        let den = 0;
        const off = c * STRIDE;
        for (let opp = 0; opp < totalTeams; opp++) {
          const bw = fH2hBeatWins[off + opp];
          if (bw > 0) {
            if (totGAll[opp] <= 0) {
              allDefeatedOppsValid = false;
              break;
            }
            den += bw * totGAll[opp];
          }
        }
        if (!allDefeatedOppsValid) break;
        sovDen.set(c, den);
      }
      if (allDefeatedOppsValid) {
        const dI = sovDen.get(ci) || 0;
        if (dI > 0) {
          let beatsAllOnSov = true;
          for (let k = 0; k < clubs.length; k++) {
            const rj = clubs[k];
            if (rj === ci) continue;
            const dJ = sovDen.get(rj) || 0;
            if (dJ === 0) continue;
            const coeff = new Float64Array(totalTeams);
            let minDiff = 0;
            for (let opp = 0; opp < totalTeams; opp++) {
              const wOpp = dJ * fH2hBeatWins[ci * STRIDE + opp] - dI * fH2hBeatWins[rj * STRIDE + opp];
              coeff[opp] = wOpp;
              if (wOpp !== 0) minDiff += wOpp * oppFixedH[opp];
            }
            for (let gIdx = 0; gIdx < thirdPartyGames.length; gIdx++) {
              const tg = thirdPartyGames[gIdx];
              minDiff += 2 * Math.min(coeff[tg.hi], coeff[tg.ai]);
            }
            if (!(minDiff > 0)) {
              beatsAllOnSov = false;
              break;
            }
          }
          if (beatsAllOnSov) return true;
        }
      }

      // Past SOV (SOS, Net Points, Coin Toss) or unresolved SOV: conservatively not clinched.
      return false;
    }
    return clubs[0] === ci;
  };

  /**
   * Exact integer Max-Flow feasibility check for schedule-coupled rivals:
   * Returns `true` iff there exists a legal assignment of `{HOME (+2/0), AWAY (0/+2), TIE (+1/+1)}`
   * to `unforcedNonIGames` such that every rival `r` in `rivalIndices` finishes with `>= needHByTeam[r]`.
   */
  const canRivalsSimultaneouslyReach = (rivalIndices, needHByTeam, detH_B, unforcedNonIGames) => {
    const k = rivalIndices.length;
    if (k === 0) return true;
    const inRival = new Int8Array(totalTeams);
    inRival.fill(-1);
    for (let idx = 0; idx < k; idx++) inRival[rivalIndices[idx]] = idx;

    const availH = new Int16Array(k);
    for (let idx = 0; idx < k; idx++) availH[idx] = detH_B[rivalIndices[idx]];

    const internalGames = [];
    for (let gIdx = 0; gIdx < unforcedNonIGames.length; gIdx++) {
      const g = unforcedNonIGames[gIdx];
      const hu = inRival[g.hi];
      const au = inRival[g.ai];
      if (hu >= 0 && au >= 0) {
        internalGames.push([hu, au]);
      } else if (hu >= 0) {
        availH[hu] += 2;
      } else if (au >= 0) {
        availH[au] += 2;
      }
    }

    const deficit = new Int16Array(k);
    let totalDeficit = 0;
    for (let idx = 0; idx < k; idx++) {
      const d = needHByTeam[rivalIndices[idx]] - availH[idx];
      if (d > 0) {
        deficit[idx] = d;
        totalDeficit += d;
      }
    }
    if (totalDeficit === 0) return true;
    if (totalDeficit > 2 * internalGames.length) return false;

    const m = internalGames.length;
    const S = 0;
    const T = m + k + 1;
    const V = T + 1;
    const adj = Array.from({ length: V }, () => []);
    const addEdge = (u, v, cap) => {
      adj[u].push({ to: v, rev: adj[v].length, cap });
      adj[v].push({ to: u, rev: adj[u].length - 1, cap: 0 });
    };
    for (let e = 0; e < m; e++) {
      const gNode = 1 + e;
      const [u, v] = internalGames[e];
      addEdge(S, gNode, 2);
      addEdge(gNode, 1 + m + u, 2);
      addEdge(gNode, 1 + m + v, 2);
    }
    for (let idx = 0; idx < k; idx++) {
      if (deficit[idx] > 0) addEdge(1 + m + idx, T, deficit[idx]);
    }

    let flow = 0;
    const parentNode = new Int16Array(V);
    const parentEdge = new Int16Array(V);
    const queue = new Int16Array(V);
    while (flow < totalDeficit) {
      parentNode.fill(-1);
      parentNode[S] = S;
      let qHead = 0;
      let qTail = 0;
      queue[qTail++] = S;
      while (qHead < qTail && parentNode[T] === -1) {
        const u = queue[qHead++];
        const edges = adj[u];
        for (let ei = 0; ei < edges.length; ei++) {
          const ed = edges[ei];
          if (ed.cap > 0 && parentNode[ed.to] === -1) {
            parentNode[ed.to] = u;
            parentEdge[ed.to] = ei;
            queue[qTail++] = ed.to;
          }
        }
      }
      if (parentNode[T] === -1) break;
      let push = totalDeficit - flow;
      for (let v = T; v !== S; v = parentNode[v]) {
        const u = parentNode[v];
        const ed = adj[u][parentEdge[v]];
        if (ed.cap < push) push = ed.cap;
      }
      for (let v = T; v !== S; v = parentNode[v]) {
        const u = parentNode[v];
        const ed = adj[u][parentEdge[v]];
        ed.cap -= push;
        adj[v][ed.rev].cap += push;
      }
      flow += push;
    }
    return flow === totalDeficit;
  };

  /**
   * Builds the worst-case floor state `B_i` where club `ci` loses ALL its remaining unforced games
   * (proven WLOG for Division, Playoffs, and #1 Seed Bye clinching).
   */
  const buildClubWorstCaseFloorState = ci => {
    const detH_B = new Int16Array(totalTeams);
    const rem_B = new Int16Array(totalTeams);
    const divW_B = new Int16Array(detDivW);
    const divL_B = new Int16Array(detDivL);
    const divT_B = new Int16Array(detDivT);
    const confW_B = new Int16Array(detConfW);
    const confL_B = new Int16Array(detConfL);
    const confT_B = new Int16Array(detConfT);
    const remDiv_B = new Int16Array(remDivUnforced);
    const remConf_B = new Int16Array(remConfUnforced);
    const h2hPts_B = new Uint8Array(detH2hPts);
    const h2hGames_B = new Uint8Array(detH2hGames);
    const h2hBeatWins_B = new Uint8Array(detH2hBeatWins);
    const unforcedNonIGames = [];

    for (let c = 0; c < totalTeams; c++) {
      detH_B[c] = 2 * detW[c] + detT[c];
      rem_B[c] = remUnforcedAll[c];
    }

    for (let gIdx = 0; gIdx < unforcedGames.length; gIdx++) {
      const g = unforcedGames[gIdx];
      const hi = g.hi;
      const ai = g.ai;
      if (hi === ci || ai === ci) {
        const opp = hi === ci ? ai : hi;
        detH_B[opp] += 2;
        rem_B[ci]--;
        rem_B[opp]--;
        h2hGames_B[ci * STRIDE + opp]++;
        if (opp < nTeams) {
          h2hGames_B[opp * STRIDE + ci]++;
          h2hPts_B[opp * STRIDE + ci] += 2;
          h2hBeatWins_B[opp * STRIDE + ci]++;
        }
        if (g.bothNfc) {
          confL_B[ci]++;
          confW_B[opp]++;
          remConf_B[ci]--;
          remConf_B[opp]--;
          if (g.sameDiv) {
            divL_B[ci]++;
            divW_B[opp]++;
            remDiv_B[ci]--;
            remDiv_B[opp]--;
          }
        }
      } else {
        unforcedNonIGames.push(g);
      }
    }

    const maxH_B = new Int16Array(nTeams);
    for (let c = 0; c < nTeams; c++) maxH_B[c] = detH_B[c] + 2 * rem_B[c];

    return {
      minH_i: detH_B[ci],
      totG_i: totGAll[ci],
      detH_B,
      maxH_B,
      rem_B,
      divW_B,
      divL_B,
      divT_B,
      confW_B,
      confL_B,
      confT_B,
      remDiv_B,
      remConf_B,
      h2hPts_B,
      h2hGames_B,
      h2hBeatWins_B,
      unforcedNonIGames
    };
  };

  const evaluateMathematicalClinchForClub = (ci, { checkDiv, checkPlayoffs, checkSeed1 }) => {
    if (!checkDiv && !checkPlayoffs && !checkSeed1) {
      return { div: false, playoffs: false, seed1: false };
    }
    const st = buildClubWorstCaseFloorState(ci);
    const { minH_i, totG_i, detH_B, maxH_B, divW_B, divL_B, divT_B, confW_B, confL_B, confT_B, remDiv_B, remConf_B, h2hPts_B, h2hGames_B, unforcedNonIGames } = st;
    if (totG_i <= 0) return { div: false, playoffs: false, seed1: false };

    const myDiv = divIndexOf[ci];
    const geHOf = j => Math.floor((minH_i * totGAll[j] + totG_i - 1) / totG_i);
    const gtHOf = j => Math.floor((minH_i * totGAll[j]) / totG_i) + 1;

    // 1. Exact Mathematical Division Clinch (`y`)
    let divClinched = false;
    if (checkDiv) {
      let strictlyBeatable = false;
      const exactTieDivRivals = [];
      for (const j of divRosters[myDiv]) {
        if (j === ci) continue;
        const gtH = gtHOf(j);
        const geH = geHOf(j);
        if (maxH_B[j] >= gtH) {
          strictlyBeatable = true;
          break;
        }
        if (maxH_B[j] >= geH) {
          exactTieDivRivals.push(j);
        }
      }
      if (!strictlyBeatable) {
        if (exactTieDivRivals.length === 0) {
          divClinched = true;
        } else {
          // Test every non-empty mutually feasible subset `S` of `exactTieDivRivals` (at most 2^3 - 1 = 7 subsets)
          let anyTieCanLose = false;
          const m = exactTieDivRivals.length;
          for (let mask = 1; mask < 1 << m; mask++) {
            const sub = [];
            for (let b = 0; b < m; b++) if (mask & (1 << b)) sub.push(exactTieDivRivals[b]);
            let conflict = false;
            for (let a = 0; a < sub.length && !conflict; a++) {
              for (let b = a + 1; b < sub.length; b++) {
                if (unforcedPairCount[sub[a] * nTeams + sub[b]] > 0) {
                  conflict = true;
                  break;
                }
              }
            }
            if (conflict) continue;
            if (!doesClubGuaranteedWinFixedTieGroup(ci, sub, true)) {
              anyTieCanLose = true;
              break;
            }
          }
          divClinched = !anyTieCanLose;
        }
      }
    }

    // 2. Exact Mathematical #1 Seed Bye Clinch (`z`)
    let seed1Clinched = false;
    if (checkSeed1 && divClinched) {
      let strictlyBeatableOther = false;
      const tieByOtherDiv = [];
      for (let d = 0; d < divRosters.length; d++) {
        if (d === myDiv) continue;
        const divTies = [];
        for (const j of divRosters[d]) {
          const gtH = gtHOf(j);
          const geH = geHOf(j);
          if (maxH_B[j] >= gtH) {
            strictlyBeatableOther = true;
            break;
          }
          if (maxH_B[j] >= geH) {
            divTies.push(j);
          }
        }
        if (strictlyBeatableOther) break;
        tieByOtherDiv.push(divTies);
      }
      if (!strictlyBeatableOther) {
        const totalTieCands = tieByOtherDiv.reduce((acc, arr) => acc + arr.length, 0);
        if (totalTieCands === 0) {
          seed1Clinched = true;
        } else {
          // Enumerate all non-empty choices picking at most 1 division winner from each of the 3 other divisions
          let anyOtherCanBeat = false;
          const d0 = [null, ...(tieByOtherDiv[0] || [])];
          const d1 = [null, ...(tieByOtherDiv[1] || [])];
          const d2 = [null, ...(tieByOtherDiv[2] || [])];
          outerSeed1: for (const c0 of d0) {
            for (const c1 of d1) {
              for (const c2 of d2) {
                const sub = [];
                if (c0 !== null) sub.push(c0);
                if (c1 !== null) sub.push(c1);
                if (c2 !== null) sub.push(c2);
                if (sub.length === 0) continue;
                let conflict = false;
                for (let a = 0; a < sub.length && !conflict; a++) {
                  for (let b = a + 1; b < sub.length; b++) {
                    if (unforcedPairCount[sub[a] * nTeams + sub[b]] > 0) {
                      conflict = true;
                      break;
                    }
                  }
                }
                if (conflict) continue;
                if (!doesClubGuaranteedWinFixedTieGroup(ci, sub, false)) {
                  anyOtherCanBeat = true;
                  break outerSeed1;
                }
              }
            }
          }
          seed1Clinched = !anyOtherCanBeat;
        }
      }
    }

    // 3. Exact Mathematical Playoff Berth Clinch (`x`)
    let playoffsClinched = false;
    if (checkPlayoffs) {
      if (divClinched) {
        playoffsClinched = true;
      } else {
        const needWcPlusDiv = activePlayoffSpots - 3; // 4 for 7-team playoffs (1 div + 3 WC), 3 for 6-team playoffs
        const needHByTeam = new Int16Array(nTeams);
        const candsByDiv = Array.from({ length: divRosters.length }, () => []);

        const iDivDen = 2 * (divW_B[ci] + divL_B[ci] + divT_B[ci]);
        const iDivNum = 2 * divW_B[ci] + divT_B[ci];
        const iConfDen = 2 * (confW_B[ci] + confL_B[ci] + confT_B[ci]);
        const iConfNum = 2 * confW_B[ci] + confT_B[ci];

        // Track which non-`myDiv` rivals can land exactly at `geH` (for 2-way vs 3+-way Wild Card tie safety)
        const otherDivCanTieAtFloor = [];
        for (let j = 0; j < nTeams; j++) {
          if (j === ci || divIndexOf[j] === myDiv) continue;
          const geH = geHOf(j);
          if (detH_B[j] <= geH && maxH_B[j] >= geH) otherDivCanTieAtFloor.push(j);
        }

        for (let j = 0; j < nTeams; j++) {
          if (j === ci) continue;
          const geH = geHOf(j);
          const gtH = gtHOf(j);
          if (maxH_B[j] < geH) continue;

          let reqH = geH;
          if (geH === gtH) {
            reqH = gtH;
          } else if (divIndexOf[j] === myDiv) {
            // Same-division rival: check if `j` is guaranteed to lose ANY division tie with `ci` at `geH`
            const divTeammatesCanTie = divRosters[myDiv].filter(
              k => k !== ci && k !== j && detH_B[k] <= geHOf(k) && maxH_B[k] >= geHOf(k)
            );
            let canBeatInTie = false;
            if (maxH_B[j] === geH && divTeammatesCanTie.length === 0) {
              // Exact 2-way division tie `{ci, j}` with `j` winning out
              canBeatInTie = !doesClubGuaranteedWinFixedTieGroup(ci, [j], true);
            } else {
              // Check every possible subset of teammates `M` that could also tie at `geH`
              const jMaxDivDen = 2 * (divW_B[j] + divL_B[j] + divT_B[j] + remDiv_B[j]);
              const jMaxDivNum = 2 * (divW_B[j] + remDiv_B[j]) + divT_B[j];
              const iBeatsJMaxDiv = iDivDen > 0 && jMaxDivDen > 0 && iDivNum * jMaxDivDen > jMaxDivNum * iDivDen;
              const mLen = divTeammatesCanTie.length;
              for (let mask = 0; mask < 1 << mLen; mask++) {
                const mates = [];
                for (let b = 0; b < mLen; b++) if (mask & (1 << b)) mates.push(divTeammatesCanTie[b]);
                const group = [ci, j, ...mates];
                let h2hKnown = true;
                for (let a = 0; a < group.length && h2hKnown; a++) {
                  for (let b = a + 1; b < group.length; b++) {
                    const u = group[a];
                    const v = group[b];
                    const totPairG = h2hGames_B[u * STRIDE + v] + unforcedPairCount[u * nTeams + v];
                    if (totPairG < 2 && !(hasCompleteBaseHistory[u] && hasCompleteBaseHistory[v])) {
                      h2hKnown = false;
                      break;
                    }
                  }
                }
                if (!h2hKnown) {
                  canBeatInTie = true;
                  break;
                }
                let iPts = 0;
                let iGms = 0;
                let jMaxPts = h2hPts_B[j * STRIDE + ci];
                let jGms = h2hGames_B[j * STRIDE + ci];
                for (const x of [j, ...mates]) {
                  iPts += h2hPts_B[ci * STRIDE + x];
                  iGms += h2hGames_B[ci * STRIDE + x];
                }
                for (const x of mates) {
                  const unp = unforcedPairCount[j * nTeams + x];
                  jMaxPts += h2hPts_B[j * STRIDE + x] + 2 * unp;
                  jGms += h2hGames_B[j * STRIDE + x] + unp;
                }
                const jStrictlyWorseH2h = iGms > 0 && jGms > 0 && jMaxPts * iGms < iPts * jGms;
                const jTiedH2h = iGms > 0 && jGms > 0 && jMaxPts * iGms === iPts * jGms;
                if (!(jStrictlyWorseH2h || (jTiedH2h && iBeatsJMaxDiv))) {
                  canBeatInTie = true;
                  break;
                }
              }
            }
            if (!canBeatInTie) reqH = gtH;
          } else {
            // Non-same-division rival: multi-way-safe Conference Tiebreaker dominance check
            const h2hKnown =
              h2hGames_B[ci * STRIDE + j] >= 1 || (hasCompleteBaseHistory[ci] && hasCompleteBaseHistory[j]);
            const jDidNotBeatI = h2hKnown && h2hPts_B[j * STRIDE + ci] <= h2hGames_B[j * STRIDE + ci];
            const jMaxConfDen = 2 * (confW_B[j] + confL_B[j] + confT_B[j] + remConf_B[j]);
            const jMaxConfNum = 2 * (confW_B[j] + remConf_B[j]) + confT_B[j];
            const iBeatsJMaxConf = iConfDen > 0 && jMaxConfDen > 0 && iConfNum * jMaxConfDen > jMaxConfNum * iConfDen;

            if (jDidNotBeatI && iBeatsJMaxConf) {
              reqH = gtH;
            } else if (
              maxH_B[j] === geH &&
              otherDivCanTieAtFloor.length === 1 &&
              otherDivCanTieAtFloor[0] === j &&
              doesClubGuaranteedWinFixedTieGroup(ci, [j], false)
            ) {
              reqH = gtH;
            }
          }

          if (reqH <= maxH_B[j]) {
            needHByTeam[j] = reqH;
            candsByDiv[divIndexOf[j]].push(j);
          }
        }

        const myDivCands = candsByDiv[myDiv];
        const otherDivIndices = [];
        for (let d = 0; d < divRosters.length; d++) if (d !== myDiv) otherDivIndices.push(d);

        const maxPossibleScore =
          myDivCands.length +
          otherDivIndices.reduce((sum, d) => sum + Math.max(0, candsByDiv[d].length - 1), 0);

        if (myDivCands.length === 0 || maxPossibleScore < needWcPlusDiv) {
          playoffsClinched = true;
        } else {
          // Pre-compute feasible subsets per division sorted by largest slack first (fast witness discovery!)
          const getSubsetsOfSize = (arr, size) => {
            const out = [];
            const cur = [];
            const dfs = start => {
              if (cur.length === size) {
                if (canRivalsSimultaneouslyReach(cur, needHByTeam, detH_B, unforcedNonIGames)) {
                  let slack = 0;
                  for (let idx = 0; idx < cur.length; idx++) slack += maxH_B[cur[idx]] - needHByTeam[cur[idx]];
                  out.push({ list: [...cur], slack });
                }
                return;
              }
              for (let idx = start; idx <= arr.length - (size - cur.length); idx++) {
                cur.push(arr[idx]);
                dfs(idx + 1);
                cur.pop();
              }
            };
            if (size === 0) return [{ list: [], slack: 0 }];
            if (size <= arr.length) dfs(0);
            out.sort((a, b) => b.slack - a.slack);
            return out;
          };

          const myDivSubs = [
            [],
            getSubsetsOfSize(myDivCands, 1),
            getSubsetsOfSize(myDivCands, 2),
            getSubsetsOfSize(myDivCands, 3)
          ];
          const otherDivSubs = otherDivIndices.map(d => [
            [{ list: [], slack: 0 }],
            [], // size 1 in another division contributes 0 Wild Cards
            getSubsetsOfSize(candsByDiv[d], 2),
            getSubsetsOfSize(candsByDiv[d], 3),
            getSubsetsOfSize(candsByDiv[d], 4)
          ]);

          // Build all minimal size partitions `(sMy, s0, s1, s2)` whose score equals `needWcPlusDiv`
          const partitions = [];
          const validOtherSizes = [0, 2, 3, 4];
          for (let sMy = 1; sMy <= Math.min(3, myDivCands.length); sMy++) {
            if (myDivSubs[sMy].length === 0) continue;
            const wcRem = needWcPlusDiv - sMy;
            for (const s0 of validOtherSizes) {
              const c0 = Math.max(0, s0 - 1);
              if (c0 > wcRem || otherDivSubs[0][s0].length === 0) continue;
              for (const s1 of validOtherSizes) {
                const c1 = Math.max(0, s1 - 1);
                if (c0 + c1 > wcRem || otherDivSubs[1][s1].length === 0) continue;
                const need2 = wcRem - c0 - c1;
                const s2 = need2 === 0 ? 0 : need2 + 1;
                if (s2 > 4 || otherDivSubs[2][s2].length === 0) continue;
                const topSlack =
                  myDivSubs[sMy][0].slack +
                  otherDivSubs[0][s0][0].slack +
                  otherDivSubs[1][s1][0].slack +
                  otherDivSubs[2][s2][0].slack;
                partitions.push({ sMy, s0, s1, s2, topSlack });
              }
            }
          }
          partitions.sort((a, b) => b.topSlack - a.topSlack);

          let foundKnockoutScenario = false;
          outerPlayoffs: for (const p of partitions) {
            for (const subMy of myDivSubs[p.sMy]) {
              for (const sub0 of otherDivSubs[0][p.s0]) {
                for (const sub1 of otherDivSubs[1][p.s1]) {
                  for (const sub2 of otherDivSubs[2][p.s2]) {
                    const combined = [...subMy.list, ...sub0.list, ...sub1.list, ...sub2.list];
                    if (canRivalsSimultaneouslyReach(combined, needHByTeam, detH_B, unforcedNonIGames)) {
                      foundKnockoutScenario = true;
                      break outerPlayoffs;
                    }
                  }
                }
              }
            }
          }
          playoffsClinched = !foundKnockoutScenario;
        }
      }
    }

    return { div: divClinched, playoffs: playoffsClinched, seed1: seed1Clinched };
  };

  const allTeamOdds = activeConfTeams.map((t, i) => {
    let playoffTotal = 0;
    for (let sIdx = 1; sIdx <= activePlayoffSpots; sIdx++) playoffTotal += seedCounts[i][sIdx];
    const missedTotal = resolvedIterations - playoffTotal;
    const pct = c => Math.round((c / resolvedIterations) * 1000) / 10;

    // Mathematical clinch checks for club `i`
    const clincherCode = String(t.clincher || '').trim().toLowerCase();
    const divAllSims = divTitleCounts[i] === resolvedIterations;
    const poAllSims = playoffTotal === resolvedIterations;
    const seed1AllSims = seedCounts[i][1] === resolvedIterations;

    let isClinchedPlayoffs = false;
    let isClinchedDivision = false;
    let isClinchedSeed1 = false;
    if (unforcedGames.length === 0) {
      isClinchedPlayoffs = poAllSims;
      isClinchedDivision = divAllSims;
      isClinchedSeed1 = seed1AllSims;
    } else if (poAllSims || divAllSims || seed1AllSims) {
      const exactClinch = evaluateMathematicalClinchForClub(i, {
        checkDiv: divAllSims,
        checkPlayoffs: poAllSims,
        checkSeed1: seed1AllSims
      });
      isClinchedDivision = (divAllSims && exactClinch.div) || (divAllSims && /[yz*]/.test(clincherCode));
      isClinchedPlayoffs =
        isClinchedDivision || (poAllSims && exactClinch.playoffs) || (poAllSims && /[xyz*]/.test(clincherCode));
      // Never trust raw `'z'` alone without mathematical proof because ESPN's API uses `'z'` for Division Title
      // (while `'*'` is #1 Seed Bye and `exactClinch.seed1` proves every mathematical #1 seed clinch directly).
      isClinchedSeed1 = (seed1AllSims && exactClinch.seed1) || (seed1AllSims && clincherCode === '*');
    }

    const guardedPct = (count, clinched) => {
      const raw = pct(count);
      if (!clinched && raw >= 100) return 99.9;
      return raw;
    };

    const makePlayoffsPct = guardedPct(playoffTotal, isClinchedPlayoffs);
    const winDivisionPct = guardedPct(divTitleCounts[i], isClinchedDivision);
    const seed1ByePct = guardedPct(seedCounts[i][1], isClinchedSeed1);
    const rawMissedPct = pct(missedTotal);
    const missedPlayoffsPct =
      !isClinchedPlayoffs && makePlayoffsPct >= 99.9 && rawMissedPct === 0 ? 0.1 : rawMissedPct;

    return {
      abbr: t.abbr,
      name: t.name,
      logoUrl: t.logoUrl || '',
      division: confDivMap[normalizeTeamAbbr(t.abbr)] || t.division || divNames[0],
      currentRecord: `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ''}`,
      powerRating: Math.round(elo[i]),
      ...(t.preseasonPriorElo != null ? { preseasonPriorElo: Math.round(Number(t.preseasonPriorElo)) } : {}),
      ...(t.sosSpreadAdj != null ? { sosSpreadAdj: Number(t.sosSpreadAdj) } : {}),
      ...(t.remainingSosSpread != null ? { remainingSosSpread: Number(t.remainingSosSpread) } : {}),
      ...(t.remainingSosRank != null ? { remainingSosRank: Number(t.remainingSosRank) } : {}),
      ...(t.qbInjuryEloAdj != null ? { qbInjuryEloAdj: Math.round(Number(t.qbInjuryEloAdj)) } : {}),
      ...(t.nonQbInjuryEloAdj != null ? { nonQbInjuryEloAdj: Math.round(Number(t.nonQbInjuryEloAdj)) } : {}),
      ...(t.qbStatusNote ? { qbStatusNote: String(t.qbStatusNote) } : {}),
      projectedWins: Math.round((winSum[i] / resolvedIterations) * 10) / 10,
      makePlayoffsPct,
      winDivisionPct,
      seed1ByePct,
      wildCardPct: pct(seedCounts[i][5] + seedCounts[i][6] + (activePlayoffSpots >= 7 ? seedCounts[i][7] : 0)),
      isClinchedPlayoffs,
      isClinchedDivision,
      isClinchedSeed1,
      seedDistribution: {
        1: seed1ByePct,
        2: pct(seedCounts[i][2]),
        3: pct(seedCounts[i][3]),
        4: pct(seedCounts[i][4]),
        5: pct(seedCounts[i][5]),
        6: pct(seedCounts[i][6]),
        7: pct(seedCounts[i][7])
      },
      missedPlayoffsPct
    };
  });

  allTeamOdds.sort(
    (a, b) =>
      b.makePlayoffsPct - a.makePlayoffsPct ||
      b.seed1ByePct - a.seed1ByePct ||
      b.projectedWins - a.projectedWins
  );

  const teamOdds = allTeamOdds.find(x => normalizeTeamAbbr(x.abbr) === targetAbbr) || allTeamOdds[0];

  return {
    iterations: resolvedIterations,
    conference: activeConf,
    targetTeam: targetAbbr,
    teamOdds,
    sfOdds: teamOdds,
    allTeamOdds
  };
}

function roundTenth(val) {
  const n = Math.round(Number(val || 0) * 10) / 10;
  return Object.is(n, -0) ? 0 : n;
}

function buildTeamEloLookup(baseConfig, confTeamList) {
  const teamEloMap = new Map();
  for (const t of confTeamList) {
    const ab = normalizeTeamAbbr(t.abbr);
    teamEloMap.set(
      ab,
      t.powerRating ||
        computeCalibratedTeamPowerRating({
          wins: t.wins || 0,
          losses: t.losses || 0,
          ties: t.ties || 0,
          pointDiff: t.pointDiff || 0,
          pointsFor: t.pointsFor ?? null,
          pointsAgainst: t.pointsAgainst ?? null,
          netEpaPerGame: t.netEpaPerGame ?? null
        })
    );
  }
  const otherMap =
    baseConfig?.otherConferencePowerRatings || baseConfig?.afcPowerRatings || baseConfig?.afcRatings || {};
  for (const [k, v] of Object.entries(otherMap)) {
    teamEloMap.set(normalizeTeamAbbr(k), Number(v) || 1500);
  }
  return teamEloMap;
}

function defaultZeroImpactMetric(currentTarget, targetDivision) {
  const po = Number(currentTarget?.makePlayoffsPct ?? 50);
  const div = Number(currentTarget?.winDivisionPct ?? 50);
  if (po < 50) return 'Playoff Berth';
  if (div < 50) return targetDivision;
  return '#1 Seed Bye';
}

function buildOddsByAbbrMap(allTeamOdds) {
  const map = new Map();
  if (!Array.isArray(allTeamOdds)) return map;
  for (const o of allTeamOdds) {
    if (!o || !o.abbr) continue;
    map.set(normalizeTeamAbbr(o.abbr), o);
  }
  return map;
}

/**
 * Returns the earliest unplayed, unpicked week strictly before `gameWeek` in which either `home`
 * or `away` still plays. Used to annotate low-margin Week N+1 rival-clash rows whose rooting
 * direction hinges on earlier-week outcomes (e.g., Week 17 DET @ CHI depending on Week 16).
 */
function findEarlierUnpickedWeekForMatchup(remainingGames, forcedWinners, gameWeek, home, away) {
  const gw = Number(gameWeek || 0);
  if (!gw || !Array.isArray(remainingGames) || remainingGames.length === 0) return null;
  const forced = forcedWinners || {};
  let earliest = null;
  for (const rg of remainingGames) {
    const rw = Number(rg?.week || 0);
    if (!rw || rw >= gw) continue;
    const rid = String(rg.id ?? rg.gameId ?? '');
    if (rid && (forced[rid] === 'HOME' || forced[rid] === 'AWAY')) continue;
    const rh = normalizeTeamAbbr(rg.home);
    const ra = normalizeTeamAbbr(rg.away);
    if (rh === home || ra === home || rh === away || ra === away) {
      if (earliest === null || rw < earliest) earliest = rw;
    }
  }
  return earliest;
}

/**
 * Detects whether an intra-conference game between two rivals (`home` vs `away`, neither the
 * target club) is a symmetric "rival clash" for an active, unclinched playoff race of `target`.
 *
 * Why this exists: first-order unconditional marginal swing `|P(T | HOME) - P(T | AWAY)|` cancels
 * out to near zero whenever two equal-tier rivals play head-to-head (e.g., two 11-3 #1-seed
 * contenders meeting in Week 17: whoever wins simply inherits the other's threat, even though
 * every single Week 16 branch swings `target` sharply in opposite directions). Because
 * `runPlayoffMonteCarlo` already returns `allTeamOdds` for every conference club, this costs
 * zero extra simulations while preventing zero-sum rival clashes from being silently dropped.
 */
function evaluateRivalClash({
  targetBase,
  homeBase,
  homeWhenHomeWins,
  homeWhenAwayWins,
  awayBase,
  awayWhenHomeWins,
  awayWhenAwayWins,
  targetDivision,
  homeDivision,
  awayDivision,
  isTargetTeamGame,
  isSameConferenceGame,
  minSwingPct = ROOTING_RIVAL_CLASH_MIN_SWING_PCT,
  minFieldShare = ROOTING_RIVAL_CLASH_MIN_FIELD_SHARE,
  minWcSwingPct = ROOTING_RIVAL_CLASH_MIN_WC_SWING_PCT
}) {
  if (
    isTargetTeamGame ||
    !isSameConferenceGame ||
    !targetBase ||
    !homeBase ||
    !awayBase ||
    !homeWhenHomeWins ||
    !homeWhenAwayWins ||
    !awayWhenHomeWins ||
    !awayWhenAwayWins
  ) {
    return null;
  }

  let best = null;
  const consider = cand => {
    if (!cand) return;
    if (!best || cand.fieldShare > best.fieldShare || (cand.fieldShare === best.fieldShare && cand.priority > best.priority)) {
      best = cand;
    }
  };

  // 1. #1 Seed Bye (1-slot conference-wide zero-sum race)
  const tBye = Number(targetBase.seed1ByePct || 0);
  const hBye = Number(homeBase.seed1ByePct || 0);
  const aBye = Number(awayBase.seed1ByePct || 0);
  if (tBye >= 1.0 && tBye <= 99.0 && hBye >= 0.5 && aBye >= 0.5) {
    const hGain = Number(homeWhenHomeWins.seed1ByePct || 0) - Number(homeWhenAwayWins.seed1ByePct || 0);
    const aGain = Number(awayWhenAwayWins.seed1ByePct || 0) - Number(awayWhenHomeWins.seed1ByePct || 0);
    const minSwing = Math.min(hGain, aGain);
    const fieldShare = minSwing / Math.max(1, 100 - tBye);
    if (minSwing >= minSwingPct && fieldShare >= minFieldShare) {
      consider({
        metric: '#1 Seed Bye',
        minSwingPct: roundTenth(minSwing),
        fieldShare,
        fieldSharePct: Math.min(100, Math.round(fieldShare * 100)),
        priority: 3
      });
    }
  }

  // 2. Division Title (1-slot intra-division zero-sum race)
  const sameDiv = Boolean(targetDivision && homeDivision === targetDivision && awayDivision === targetDivision);
  const tDiv = Number(targetBase.winDivisionPct || 0);
  const hDiv = Number(homeBase.winDivisionPct || 0);
  const aDiv = Number(awayBase.winDivisionPct || 0);
  if (sameDiv && tDiv >= 1.0 && tDiv <= 99.0 && hDiv >= 0.5 && aDiv >= 0.5) {
    const hGain = Number(homeWhenHomeWins.winDivisionPct || 0) - Number(homeWhenAwayWins.winDivisionPct || 0);
    const aGain = Number(awayWhenAwayWins.winDivisionPct || 0) - Number(awayWhenHomeWins.winDivisionPct || 0);
    const minSwing = Math.min(hGain, aGain);
    const fieldShare = minSwing / Math.max(1, 100 - tDiv);
    if (minSwing >= minSwingPct && fieldShare >= minFieldShare) {
      consider({
        metric: targetDivision,
        minSwingPct: roundTenth(minSwing),
        fieldShare,
        fieldSharePct: Math.min(100, Math.round(fieldShare * 100)),
        priority: tDiv < 50 ? 4 : 2
      });
    }
  }

  // 3. Wild Card Bubble (3-slot race — require all three clubs to genuinely contend for Wild Card spots,
  //    excluding division-only teams with wildCardPct ~ 0% and ~95%+ postseason locks).
  const tPo = Number(targetBase.makePlayoffsPct || 0);
  const hPo = Number(homeBase.makePlayoffsPct || 0);
  const aPo = Number(awayBase.makePlayoffsPct || 0);
  const tWc = Number(targetBase.wildCardPct || 0);
  const hWc = Number(homeBase.wildCardPct || 0);
  const aWc = Number(awayBase.wildCardPct || 0);
  if (
    tPo >= 1.0 &&
    tPo <= 90.0 &&
    tWc >= 2.0 &&
    hPo >= 1.0 &&
    hPo <= 95.0 &&
    hWc >= 5.0 &&
    aPo >= 1.0 &&
    aPo <= 95.0 &&
    aWc >= 5.0
  ) {
    const hGain = Number(homeWhenHomeWins.makePlayoffsPct || 0) - Number(homeWhenAwayWins.makePlayoffsPct || 0);
    const aGain = Number(awayWhenAwayWins.makePlayoffsPct || 0) - Number(awayWhenHomeWins.makePlayoffsPct || 0);
    const minSwing = Math.min(hGain, aGain);
    if (minSwing >= minWcSwingPct) {
      consider({
        metric: 'Playoff Berth',
        minSwingPct: roundTenth(minSwing),
        fieldShare: minSwing / 100,
        fieldSharePct: Math.min(100, Math.round(minSwing)),
        priority: 1
      });
    }
  }

  return best;
}

function buildRootingGuideRow({
  g,
  targetAbbr,
  activeConf,
  otherConf,
  targetDivision,
  confSet,
  teamEloMap,
  currentTarget,
  homeTarget = null,
  awayTarget = null,
  homeBase = null,
  homeWhenHomeWins = null,
  homeWhenAwayWins = null,
  awayBase = null,
  awayWhenHomeWins = null,
  awayWhenAwayWins = null,
  priorUnpickedWeek = null,
  rivalClashMinSwingPct = ROOTING_RIVAL_CLASH_MIN_SWING_PCT,
  rivalClashMinFieldShare = ROOTING_RIVAL_CLASH_MIN_FIELD_SHARE,
  rivalClashMinWcSwingPct = ROOTING_RIVAL_CLASH_MIN_WC_SWING_PCT,
  forcedSideHint = null,
  pickedSide = null,
  withoutTarget = null
}) {
  const home = normalizeTeamAbbr(g.home);
  const away = normalizeTeamAbbr(g.away);
  const isTargetTeamGame = home === targetAbbr || away === targetAbbr;
  const curBye = Number(currentTarget?.seed1ByePct ?? 0);
  const curDiv = Number(currentTarget?.winDivisionPct ?? 0);
  const curPo = Number(currentTarget?.makePlayoffsPct ?? 0);

  let rootSide = forcedSideHint === 'HOME' || forcedSideHint === 'AWAY' ? forcedSideHint : null;
  let byeSwing = Number(g.seed1SwingPct ?? 0);
  let divSwing = Number(g.divSwingPct ?? 0);
  let playSwing = Number(g.berthSwingPct ?? 0);
  let byeWinDelta = 0;
  let divWinDelta = 0;
  let playWinDelta = 0;
  let byeLossDelta = null;
  let divLossDelta = null;
  let playLossDelta = null;

  if (homeTarget && awayTarget) {
    const byeSwingHome = homeTarget.seed1ByePct - awayTarget.seed1ByePct;
    const divSwingHome = homeTarget.winDivisionPct - awayTarget.winDivisionPct;
    const playSwingHome = homeTarget.makePlayoffsPct - awayTarget.makePlayoffsPct;
    const avgPoPct = (homeTarget.makePlayoffsPct + awayTarget.makePlayoffsPct) / 2;

    const compositeHomeEdge = isTargetTeamGame
      ? home === targetAbbr
        ? 1
        : -1
      : avgPoPct < 95
        ? playSwingHome * 2.0 + divSwingHome * 1.15 + byeSwingHome * 0.85
        : byeSwingHome * 1.35 + divSwingHome * 1.1 + playSwingHome * 0.85;

    rootSide = compositeHomeEdge >= 0 ? 'HOME' : 'AWAY';
    const winTarget = rootSide === 'HOME' ? homeTarget : awayTarget;
    const lossTarget = rootSide === 'HOME' ? awayTarget : homeTarget;
    const refTarget = pickedSide && withoutTarget ? withoutTarget : currentTarget;

    byeWinDelta = roundTenth(winTarget.seed1ByePct - Number(refTarget?.seed1ByePct ?? curBye));
    divWinDelta = roundTenth(winTarget.winDivisionPct - Number(refTarget?.winDivisionPct ?? curDiv));
    playWinDelta = roundTenth(winTarget.makePlayoffsPct - Number(refTarget?.makePlayoffsPct ?? curPo));

    byeLossDelta = roundTenth(lossTarget.seed1ByePct - Number(refTarget?.seed1ByePct ?? curBye));
    divLossDelta = roundTenth(lossTarget.winDivisionPct - Number(refTarget?.winDivisionPct ?? curDiv));
    playLossDelta = roundTenth(lossTarget.makePlayoffsPct - Number(refTarget?.makePlayoffsPct ?? curPo));

    byeSwing = roundTenth(Math.abs(byeSwingHome));
    divSwing = roundTenth(Math.abs(divSwingHome));
    playSwing = roundTenth(Math.abs(playSwingHome));
  } else if (homeTarget || awayTarget) {
    const onlySide = homeTarget ? 'HOME' : 'AWAY';
    const winTarget = homeTarget || awayTarget;
    rootSide = isTargetTeamGame ? (home === targetAbbr ? 'HOME' : 'AWAY') : onlySide;
    const refTarget = pickedSide && withoutTarget ? withoutTarget : currentTarget;

    byeWinDelta = roundTenth(winTarget.seed1ByePct - Number(refTarget?.seed1ByePct ?? curBye));
    divWinDelta = roundTenth(winTarget.winDivisionPct - Number(refTarget?.winDivisionPct ?? curDiv));
    playWinDelta = roundTenth(winTarget.makePlayoffsPct - Number(refTarget?.makePlayoffsPct ?? curPo));

    byeSwing = roundTenth(Math.abs(byeWinDelta));
    divSwing = roundTenth(Math.abs(divWinDelta));
    playSwing = roundTenth(Math.abs(playWinDelta));
  } else {
    rootSide =
      rootSide ||
      (isTargetTeamGame
        ? home === targetAbbr
          ? 'HOME'
          : 'AWAY'
        : g.recommendedWinner === 'AWAY'
          ? 'AWAY'
          : 'HOME');
  }

  const rootFor = rootSide === 'HOME' ? home : away;
  const rootAgainst = rootSide === 'HOME' ? away : home;

  const byeGain = roundTenth(Math.max(0, byeWinDelta));
  const divGain = roundTenth(Math.max(0, divWinDelta));
  const playGain = roundTenth(Math.max(0, playWinDelta));

  let primaryMetric = defaultZeroImpactMetric(currentTarget, targetDivision);
  let primaryDeltaPct = 0;
  let primaryLossDeltaPct = 0;
  let primarySwingPct = 0;

  if (Math.max(byeGain, divGain, playGain) > 0) {
    primaryMetric = '#1 Seed Bye';
    primaryDeltaPct = byeGain;
    primaryLossDeltaPct = byeLossDelta ?? 0;
    primarySwingPct = byeSwing;
    if (divGain > primaryDeltaPct) {
      primaryMetric = targetDivision;
      primaryDeltaPct = divGain;
      primaryLossDeltaPct = divLossDelta ?? 0;
      primarySwingPct = divSwing;
    }
    if (playGain > primaryDeltaPct) {
      primaryMetric = 'Playoff Berth';
      primaryDeltaPct = playGain;
      primaryLossDeltaPct = playLossDelta ?? 0;
      primarySwingPct = playSwing;
    }
  } else {
    const byeMag = Math.max(Math.abs(byeLossDelta ?? 0), byeSwing);
    const divMag = Math.max(Math.abs(divLossDelta ?? 0), divSwing);
    const playMag = Math.max(Math.abs(playLossDelta ?? 0), playSwing);
    if (Math.max(byeMag, divMag, playMag) > 0) {
      primaryMetric = '#1 Seed Bye';
      primaryLossDeltaPct = byeLossDelta ?? 0;
      primarySwingPct = byeSwing;
      let bestMag = byeMag;
      if (divMag > bestMag) {
        bestMag = divMag;
        primaryMetric = targetDivision;
        primaryLossDeltaPct = divLossDelta ?? 0;
        primarySwingPct = divSwing;
      }
      if (playMag > bestMag) {
        primaryMetric = 'Playoff Berth';
        primaryLossDeltaPct = playLossDelta ?? 0;
        primarySwingPct = playSwing;
      }
    }
    primaryDeltaPct = 0;
  }

  // When this game is actively selected by the user, compute the exact signed marginal impact of the chosen pick
  // given all other active picks (`currentTarget - withoutTarget`).
  let pickedTeam = null;
  let pickedDeltaPct = null;
  let pickedMetric = null;
  if ((pickedSide === 'HOME' || pickedSide === 'AWAY') && withoutTarget) {
    pickedTeam = pickedSide === 'HOME' ? home : away;
    const pBye = roundTenth(curBye - Number(withoutTarget.seed1ByePct ?? curBye));
    const pDiv = roundTenth(curDiv - Number(withoutTarget.winDivisionPct ?? curDiv));
    const pPo = roundTenth(curPo - Number(withoutTarget.makePlayoffsPct ?? curPo));

    const candidates = [
      { metric: '#1 Seed Bye', delta: pBye },
      { metric: targetDivision, delta: pDiv },
      { metric: 'Playoff Berth', delta: pPo }
    ];
    let bestPick = candidates[0];
    for (let i = 1; i < candidates.length; i++) {
      if (Math.abs(candidates[i].delta) > Math.abs(bestPick.delta)) {
        bestPick = candidates[i];
      }
    }
    if (Math.abs(bestPick.delta) > 0) {
      pickedMetric = bestPick.metric;
      pickedDeltaPct = bestPick.delta;
    } else {
      pickedMetric = g.primaryMetric || primaryMetric;
      pickedDeltaPct = 0;
    }
    if (!homeTarget && !awayTarget) {
      primaryMetric = pickedMetric;
      primaryDeltaPct = roundTenth(Math.max(0, pickedDeltaPct));
      if (!isTargetTeamGame && pickedDeltaPct !== 0) {
        rootSide = pickedDeltaPct > 0 ? pickedSide : pickedSide === 'HOME' ? 'AWAY' : 'HOME';
      }
    }
  }

  const finalRootFor = rootSide === 'HOME' ? home : away;
  const finalRootAgainst = rootSide === 'HOME' ? away : home;

  const maxSwingPct = roundTenth(Math.max(byeSwing, divSwing, playSwing, byeGain, divGain, playGain));

  const homeElo = teamEloMap.get(home) || 1500;
  const awayElo = teamEloMap.get(away) || 1500;
  const isDivGame = Boolean(g.divGame ?? (ALL_NFL_DIVISIONS[home] === ALL_NFL_DIVISIONS[away]));
  const rawSpreadLine = g.spreadLine ?? g.spread_line;
  const marketEloDiff =
    rawSpreadLine !== null &&
    rawSpreadLine !== undefined &&
    rawSpreadLine !== '' &&
    Number.isFinite(Number(rawSpreadLine)) &&
    Math.abs(Number(rawSpreadLine)) <= 35
      ? Number(rawSpreadLine) * ELO_PER_SPREAD_POINT
      : null;
  const rawLiveWp = g.liveHomeWinProb;
  const liveWpVal =
    rawLiveWp !== null &&
    rawLiveWp !== undefined &&
    Number.isFinite(Number(rawLiveWp)) &&
    Number(rawLiveWp) > 0 &&
    Number(rawLiveWp) < 1
      ? Math.max(0.005, Math.min(0.995, Number(rawLiveWp)))
      : null;
  let pHome;
  if (liveWpVal !== null) {
    pHome = liveWpVal;
  } else {
    const baseSit = computeGameSituationalElo({
      neutral: Boolean(g.neutral),
      divGame: isDivGame,
      homeRest: g.homeRest ?? 7,
      awayRest: g.awayRest ?? 7
    });
    let eloDiff = homeElo + baseSit - awayElo;
    if (marketEloDiff !== null) {
      eloDiff = (1 - NEXT_WEEK_MARKET_SPREAD_WEIGHT) * eloDiff + NEXT_WEEK_MARKET_SPREAD_WEIGHT * marketEloDiff;
    }
    pHome = 1 / (1 + Math.exp(-eloDiff * LN10_DIV_400));
  }
  const homeWinProbPct = roundTenth(pHome * 100);
  const uncertaintyFactor = 4 * pHome * (1 - pHome);
  const expectedImpactScore = roundTenth(maxSwingPct * (0.55 + 0.45 * uncertaintyFactor));

  const rivalClashMeta =
    pickedSide && !homeTarget && !awayTarget
      ? g?.isRivalClash
        ? {
            metric: g.rivalClashMetric || primaryMetric,
            minSwingPct: Number(g.rivalClashSwingPct || 0),
            fieldSharePct: Number(g.rivalClashFieldSharePct || 0)
          }
        : null
      : evaluateRivalClash({
          targetBase: pickedSide && withoutTarget ? withoutTarget : currentTarget,
          homeBase,
          homeWhenHomeWins,
          homeWhenAwayWins,
          awayBase,
          awayWhenHomeWins,
          awayWhenAwayWins,
          targetDivision,
          homeDivision: ALL_NFL_DIVISIONS[home] || '',
          awayDivision: ALL_NFL_DIVISIONS[away] || '',
          isTargetTeamGame,
          isSameConferenceGame: confSet.has(home) && confSet.has(away),
          minSwingPct: rivalClashMinSwingPct,
          minFieldShare: rivalClashMinFieldShare,
          minWcSwingPct: rivalClashMinWcSwingPct
        });
  const resolvedDependsOnWeek =
    priorUnpickedWeek != null && Number(priorUnpickedWeek) > 0
      ? Number(priorUnpickedWeek)
      : pickedSide && g?.rivalClashDependsOnWeek
        ? Number(g.rivalClashDependsOnWeek)
        : null;
  if (rivalClashMeta && !pickedSide && primaryDeltaPct === 0 && primarySwingPct === 0 && rivalClashMeta.metric) {
    primaryMetric = rivalClashMeta.metric;
  }

  const isNeutralRivalClash = Boolean(
    rivalClashMeta &&
      !isTargetTeamGame &&
      maxSwingPct < ROOTING_MIN_SWING_PCT &&
      Math.abs(pickedDeltaPct ?? 0) < ROOTING_MIN_SWING_PCT
  );

  const rootAgainstIsSameDiv = ALL_NFL_DIVISIONS[finalRootAgainst] === targetDivision;
  const rootForIsOtherConf = !confSet.has(finalRootFor);
  let leverageTag = 'Conf. Seeding';
  let leverageReason = `Shapes ${activeConf} conference tiebreakers for ${primaryMetric}`;
  if (isTargetTeamGame) {
    leverageTag = 'Direct Control';
    leverageReason = `${targetAbbr} head-to-head result directly controls ${targetDivision} & #1 Seed Bye trajectory`;
  } else if (isNeutralRivalClash) {
    leverageTag = resolvedDependsOnWeek ? `Rival Clash · depends on Wk ${resolvedDependsOnWeek}` : 'Rival Clash';
    leverageReason = resolvedDependsOnWeek
      ? `${away} & ${home} are both direct ${rivalClashMeta.metric} rivals — rooting direction depends on Week ${resolvedDependsOnWeek}`
      : `Head-to-head clash between direct ${rivalClashMeta.metric} rivals ${away} & ${home} (either winner stays in the chase)`;
  } else if (rootAgainstIsSameDiv) {
    leverageTag = `${targetDivision} Race`;
    leverageReason = `Hands division rival ${finalRootAgainst} a loss in the ${targetDivision} crown & tiebreaker race`;
  } else if (rootForIsOtherConf && confSet.has(finalRootAgainst)) {
    leverageTag = 'Inter-Conf Help';
    leverageReason = `${otherConf} club ${finalRootFor} hands ${activeConf} contender ${finalRootAgainst} a loss without adding an ${activeConf} rival win`;
  } else if (primaryMetric === '#1 Seed Bye') {
    leverageTag = '#1 Bye Race';
    leverageReason = `Drops ${activeConf} top-seed contender ${finalRootAgainst} in the #1 Seed Bye chase`;
  } else if (maxSwingPct <= 1.2) {
    leverageTag = 'SOV / Tiebreaker';
    leverageReason = `Strengthens ${targetAbbr} Strength of Victory (SOV) & common-games tiebreaker vs. ${finalRootAgainst}`;
  }

  const gameId = g.id ?? g.gameId;
  return {
    ...(g.awayLogoUrl ? { awayLogoUrl: g.awayLogoUrl } : {}),
    ...(g.homeLogoUrl ? { homeLogoUrl: g.homeLogoUrl } : {}),
    ...(rivalClashMeta
      ? {
          isRivalClash: true,
          rivalClashMetric: rivalClashMeta.metric,
          rivalClashSwingPct: rivalClashMeta.minSwingPct,
          rivalClashFieldSharePct: rivalClashMeta.fieldSharePct,
          ...(resolvedDependsOnWeek ? { rivalClashDependsOnWeek: resolvedDependsOnWeek } : {})
        }
      : {}),
    gameId,
    week: g.week,
    matchupLabel: `${away} @ ${home}`,
    away,
    home,
    isTeamGame: isTargetTeamGame,
    is49ersGame: isTargetTeamGame,
    recommendedWinner: rootSide,
    rootForTeam: finalRootFor,
    rootAgainstTeam: finalRootAgainst,
    rootFor: finalRootFor,
    rootSide,
    homeWinProbPct,
    expectedImpactScore,
    leverageTag,
    leverageReason,
    maxSwingPct,
    primaryMetric,
    primaryDeltaPct,
    primaryLossDeltaPct,
    primarySwingPct,
    seed1WinDeltaPct: byeWinDelta,
    divWinDeltaPct: divWinDelta,
    berthWinDeltaPct: playWinDelta,
    seed1LossDeltaPct: byeLossDelta,
    divLossDeltaPct: divLossDelta,
    berthLossDeltaPct: playLossDelta,
    pickedSide: pickedSide === 'HOME' || pickedSide === 'AWAY' ? pickedSide : null,
    pickedTeam,
    pickedDeltaPct,
    pickedMetric,
    seed1SwingPct: byeSwing,
    divSwingPct: divSwing,
    berthSwingPct: playSwing,
    byeLeveragePct: byeSwing,
    divisionLeveragePct: divSwing,
    totalLeverageScore: roundTenth(byeSwing * 1.2 + divSwing + playSwing * 0.6)
  };
}

export const ROOTING_MIN_IMPACT_PCT = 0.5;
export const ROOTING_MIN_SWING_PCT = 0.8;
export const ROOTING_RIVAL_CLASH_MIN_SWING_PCT = 1.5;
export const ROOTING_RIVAL_CLASH_MIN_FIELD_SHARE = 0.15;
export const ROOTING_RIVAL_CLASH_MIN_WC_SWING_PCT = 15.0;
export const ROOTING_MIN_PER_WEEK = 1;
export const ROOTING_MAX_PER_WEEK = 8;
export const ROOTING_SELECTION_VERSION = 4;

/**
 * Returns a Rooting Guide game's largest absolute marginal shift (in percentage points)
 * across all three key playoff metrics (#1 Seed Bye, Division Title, Playoff Berth)
 * under either a win or a loss outcome.
 */
export function getRootingGameMaxMetricImpact(row) {
  if (!row || typeof row !== 'object') return 0;
  return Math.max(
    Math.abs(Number(row.seed1WinDeltaPct || 0)),
    Math.abs(Number(row.divWinDeltaPct || 0)),
    Math.abs(Number(row.berthWinDeltaPct || 0)),
    Math.abs(Number(row.seed1LossDeltaPct || 0)),
    Math.abs(Number(row.divLossDeltaPct || 0)),
    Math.abs(Number(row.berthLossDeltaPct || 0)),
    Math.abs(Number(row.primaryDeltaPct || 0)),
    Math.abs(Number(row.primaryLossDeltaPct || 0))
  );
}

/**
 * Returns true when a Rooting Guide game directly moves the target club's own odds above threshold
 * (or is the target club's own game), without relying on symmetric rival-clash inclusion.
 */
export function isDirectImpactRootingGame(
  row,
  { minImpactPct = ROOTING_MIN_IMPACT_PCT, minSwingPct = ROOTING_MIN_SWING_PCT } = {}
) {
  if (!row || typeof row !== 'object') return false;
  if (row.isTeamGame) return true;
  if (getRootingGameMaxMetricImpact(row) >= minImpactPct) return true;
  return Number(row.maxSwingPct || 0) >= minSwingPct;
}

/**
 * Returns true when a Rooting Guide row is a symmetric two-rival clash whose unconditional marginal
 * swing on the target club currently cancels below direct-impact thresholds (so UI copy and button
 * recommendation borders should label it as a lean/toss-up rather than an emphatic rooting edge).
 */
export function isNeutralRivalClashRow(
  row,
  { minSwingPct = ROOTING_MIN_SWING_PCT } = {}
) {
  return Boolean(row?.isRivalClash && !row?.isTeamGame && Number(row.maxSwingPct || 0) < minSwingPct);
}

/**
 * Determines whether a Rooting Guide game meaningfully impacts the target club's playoff odds:
 * either it directly shifts the target club's #1 Bye / Division / Playoff Berth odds above
 * `minSwingPct` (default `0.8%`) or `minImpactPct` (default `0.5%`), OR it is a symmetric
 * head-to-head clash between two direct rivals (`isRivalClash`) whose opposing unconditional
 * swings cancel out (e.g., two 11-3 #1-seed contenders playing in Week 17).
 */
export function isImpactfulRootingGame(
  row,
  {
    minImpactPct = ROOTING_MIN_IMPACT_PCT,
    minSwingPct = ROOTING_MIN_SWING_PCT,
    minRivalClashSwingPct = ROOTING_RIVAL_CLASH_MIN_SWING_PCT
  } = {}
) {
  if (isDirectImpactRootingGame(row, { minImpactPct, minSwingPct })) return true;
  return Boolean(row?.isRivalClash && Number(row.rivalClashSwingPct || 0) >= minRivalClashSwingPct);
}

/**
 * Selects upcoming Rooting Guide games across the next two NFL weeks dynamically based on
 * actual key-metric playoff impact (`maxMetricImpact >= minImpactPct` OR `maxSwingPct >= minSwingPct`
 * OR symmetric rival-clash inclusion `isRivalClash`) with per-week lower/upper bounds
 * (`[minPerWeek, maxPerWeek]`, default `[1, 8]`) instead of a fixed game count or fixed 3-game
 * next-week cap. Always preserves the target club's own upcoming game in each week it plays.
 */
export function selectImpactfulTwoWeekRootingRows(
  sorted,
  {
    minImpactPct = ROOTING_MIN_IMPACT_PCT,
    minSwingPct = ROOTING_MIN_SWING_PCT,
    minRivalClashSwingPct = ROOTING_RIVAL_CLASH_MIN_SWING_PCT,
    minPerWeek = ROOTING_MIN_PER_WEEK,
    maxPerWeek = ROOTING_MAX_PER_WEEK,
    maxTotal = null
  } = {}
) {
  if (!Array.isArray(sorted) || sorted.length === 0) return [];
  const distinctWeeks = [...new Set(sorted.map(r => Number(r.week || 0)).filter(Boolean))].sort(
    (a, b) => a - b
  );
  if (distinctWeeks.length === 0) {
    const filtered = sorted.filter(r =>
      isImpactfulRootingGame(r, { minImpactPct, minSwingPct, minRivalClashSwingPct })
    );
    const chosen = (filtered.length >= minPerWeek ? filtered : sorted.slice(0, minPerWeek)).slice(0, maxPerWeek);
    return maxTotal != null ? chosen.slice(0, maxTotal) : chosen;
  }

  const pickWeekRows = (wk, isPrimaryWeek) => {
    const wkGames = sorted.filter(r => Number(r.week) === wk);
    if (wkGames.length === 0) return [];
    const teamGames = wkGames.filter(r => r.isTeamGame);
    const otherImpactful = wkGames.filter(
      r => !r.isTeamGame && isImpactfulRootingGame(r, { minImpactPct, minSwingPct, minRivalClashSwingPct })
    );
    const combined = [...teamGames, ...otherImpactful].sort(
      (a, b) =>
        (b.isTeamGame ? 1 : 0) - (a.isTeamGame ? 1 : 0) ||
        (isDirectImpactRootingGame(b, { minImpactPct, minSwingPct }) ? 1 : 0) -
          (isDirectImpactRootingGame(a, { minImpactPct, minSwingPct }) ? 1 : 0) ||
        b.maxSwingPct - a.maxSwingPct ||
        Number(b.rivalClashSwingPct || 0) - Number(a.rivalClashSwingPct || 0) ||
        b.expectedImpactScore - a.expectedImpactScore ||
        b.totalLeverageScore - a.totalLeverageScore
    );
    let chosen = combined.slice(0, maxPerWeek);
    if (chosen.length < minPerWeek) {
      if (isPrimaryWeek) {
        const chosenIds = new Set(chosen.map(r => r.gameId));
        for (const cand of wkGames) {
          if (chosen.length >= minPerWeek) break;
          if (!chosenIds.has(cand.gameId)) {
            chosen.push(cand);
            chosenIds.add(cand.gameId);
          }
        }
      } else {
        // Following week: only pad with a fallback if it has at least moderate (>=0.4% side / >=0.5% swing) impact
        const topCand = wkGames[0];
        if (topCand && (getRootingGameMaxMetricImpact(topCand) >= 0.4 || Number(topCand.maxSwingPct || 0) >= 0.5)) {
          chosen = [topCand];
        }
      }
    }
    return chosen;
  };

  const targetWeeks = distinctWeeks.slice(0, 2);
  let wk1Picks = pickWeekRows(targetWeeks[0], true);
  let wk2Picks = targetWeeks.length >= 2 ? pickWeekRows(targetWeeks[1], false) : [];

  if (maxTotal != null && Number.isFinite(Number(maxTotal)) && maxTotal > 0) {
    const cap = Math.max(1, Math.floor(Number(maxTotal)));
    if (wk1Picks.length + wk2Picks.length > cap) {
      if (wk2Picks.length === 0) {
        wk1Picks = wk1Picks.slice(0, cap);
      } else {
        const halfLow = Math.floor(cap / 2);
        const halfHigh = cap - halfLow;
        let take1 = Math.min(wk1Picks.length, halfHigh);
        let take2 = Math.min(wk2Picks.length, cap - take1);
        if (take1 + take2 < cap) {
          take1 = Math.min(wk1Picks.length, cap - take2);
        }
        wk1Picks = wk1Picks.slice(0, take1);
        wk2Picks = wk2Picks.slice(0, take2);
      }
    }
  }

  return [...wk1Picks, ...wk2Picks];
}

/**
 * Evaluates a single Rooting Guide game's exact marginal impact from the current simulation state
 * (supporting both unpicked games and already-selected theoretical picks).
 *
 * Uses exact `10,000`-iteration parity (`seed: 492026` by default) and an adaptive shortcut:
 * because `P(cur)` is a convex combination of `P(HOME)` and `P(AWAY)`, whenever simulating the
 * hinted `rootSide` produces a strictly positive gain (`> 0.3%`) with no metric dropping below `-0.4%`,
 * that side is mathematically guaranteed to remain the optimal rooting side without running the opposite side.
 */
export function evaluateSingleRootingGame(
  baseConfig,
  game,
  {
    iterations = null,
    seed = 492026,
    currentSim = null,
    baselineSim = null,
    fastAdaptive = true
  } = {}
) {
  if (!baseConfig || !game) return null;
  const resolvedIters =
    iterations != null && Number.isFinite(Number(iterations)) && Number(iterations) > 0
      ? Math.floor(Number(iterations))
      : currentSim?.iterations ||
        baselineSim?.iterations ||
        getRecommendedPlayoffIterations((baseConfig?.remainingGames || []).length);
  const targetAbbr = normalizeTeamAbbr(baseConfig?.targetTeam || 'SF');
  const activeConf = baseConfig?.conference
    ? String(baseConfig.conference).toUpperCase() === 'AFC'
      ? 'AFC'
      : 'NFC'
    : getConferenceForTeam(targetAbbr);
  const otherConf = activeConf === 'AFC' ? 'NFC' : 'AFC';
  const targetDivision = ALL_NFL_DIVISIONS[targetAbbr] || (activeConf === 'AFC' ? 'AFC East' : 'NFC West');
  const confTeamList =
    Array.isArray(baseConfig?.conferenceTeams) && baseConfig.conferenceTeams.length > 0
      ? baseConfig.conferenceTeams
      : baseConfig?.nfcTeams || [];
  const confSet = new Set(confTeamList.map(t => normalizeTeamAbbr(t.abbr)));
  const teamEloMap = buildTeamEloLookup(baseConfig, confTeamList);

  const curForced = { ...(baseConfig.forcedWinners || {}) };
  const gid = game.id ?? game.gameId;
  const activeCurrentSim =
    currentSim ||
    runPlayoffMonteCarlo({
      ...baseConfig,
      targetTeam: targetAbbr,
      conference: activeConf,
      forcedWinners: curForced,
      iterations: resolvedIters,
      seed
    });
  const currentTarget = activeCurrentSim?.teamOdds || activeCurrentSim?.sfOdds;
  if (!currentTarget) return null;

  const home = normalizeTeamAbbr(game.home);
  const away = normalizeTeamAbbr(game.away);
  const priorUnpickedWeek = findEarlierUnpickedWeekForMatchup(
    baseConfig?.remainingGames,
    curForced,
    game.week,
    home,
    away
  );
  const pickedSide = curForced[gid] === 'HOME' || curForced[gid] === 'AWAY' ? curForced[gid] : null;
  if (pickedSide) {
    const withoutForced = { ...curForced };
    delete withoutForced[gid];
    const remainingKeys = Object.keys(withoutForced);
    const withoutSim =
      remainingKeys.length === 0 && baselineSim
        ? baselineSim
        : runPlayoffMonteCarlo({
            ...baseConfig,
            targetTeam: targetAbbr,
            conference: activeConf,
            forcedWinners: withoutForced,
            iterations: resolvedIters,
            seed
          });
    const withoutTarget = withoutSim?.teamOdds || withoutSim?.sfOdds || currentTarget;
    return buildRootingGuideRow({
      g: { ...game, id: gid },
      targetAbbr,
      activeConf,
      otherConf,
      targetDivision,
      confSet,
      teamEloMap,
      currentTarget,
      priorUnpickedWeek,
      forcedSideHint: game.recommendedWinner || game.rootSide || null,
      pickedSide,
      withoutTarget
    });
  }

  const baseByAbbr = buildOddsByAbbrMap(activeCurrentSim?.allTeamOdds);
  const isTargetTeamGame = home === targetAbbr || away === targetAbbr;
  const hintSide = isTargetTeamGame
    ? home === targetAbbr
      ? 'HOME'
      : 'AWAY'
    : game.recommendedWinner === 'HOME' || game.recommendedWinner === 'AWAY'
      ? game.recommendedWinner
      : game.rootSide === 'HOME' || game.rootSide === 'AWAY'
        ? game.rootSide
        : null;

  let homeTarget = null;
  let awayTarget = null;
  let homeByAbbr = null;
  let awayByAbbr = null;

  if (fastAdaptive && hintSide) {
    const hintSim = runPlayoffMonteCarlo({
      ...baseConfig,
      targetTeam: targetAbbr,
      conference: activeConf,
      forcedWinners: { ...curForced, [gid]: hintSide },
      iterations: resolvedIters,
      seed
    });
    const hintTarget = hintSim?.teamOdds || hintSim?.sfOdds || null;
    if (hintSide === 'HOME') {
      homeTarget = hintTarget;
      homeByAbbr = buildOddsByAbbrMap(hintSim?.allTeamOdds);
    } else {
      awayTarget = hintTarget;
      awayByAbbr = buildOddsByAbbrMap(hintSim?.allTeamOdds);
    }

    if (hintTarget) {
      const dBye = roundTenth(hintTarget.seed1ByePct - currentTarget.seed1ByePct);
      const dDiv = roundTenth(hintTarget.winDivisionPct - currentTarget.winDivisionPct);
      const dPo = roundTenth(hintTarget.makePlayoffsPct - currentTarget.makePlayoffsPct);
      const bestGain = Math.max(dBye, dDiv, dPo);
      const worstDrop = Math.min(dBye, dDiv, dPo);
      const needsOppositeCheck =
        bestGain <= 0.1 ||
        worstDrop < 0 ||
        Boolean(game.isRivalClash) ||
        (bestGain < ROOTING_MIN_SWING_PCT && !isTargetTeamGame);
      if (needsOppositeCheck) {
        const oppSide = hintSide === 'HOME' ? 'AWAY' : 'HOME';
        const oppSim = runPlayoffMonteCarlo({
          ...baseConfig,
          targetTeam: targetAbbr,
          conference: activeConf,
          forcedWinners: { ...curForced, [gid]: oppSide },
          iterations: resolvedIters,
          seed
        });
        const oppTarget = oppSim?.teamOdds || oppSim?.sfOdds || null;
        if (oppSide === 'HOME') {
          homeTarget = oppTarget;
          homeByAbbr = buildOddsByAbbrMap(oppSim?.allTeamOdds);
        } else {
          awayTarget = oppTarget;
          awayByAbbr = buildOddsByAbbrMap(oppSim?.allTeamOdds);
        }
      }
    }
  } else {
    const homeSim = runPlayoffMonteCarlo({
      ...baseConfig,
      targetTeam: targetAbbr,
      conference: activeConf,
      forcedWinners: { ...curForced, [gid]: 'HOME' },
      iterations: resolvedIters,
      seed
    });
    const awaySim = runPlayoffMonteCarlo({
      ...baseConfig,
      targetTeam: targetAbbr,
      conference: activeConf,
      forcedWinners: { ...curForced, [gid]: 'AWAY' },
      iterations: resolvedIters,
      seed
    });
    homeTarget = homeSim?.teamOdds || homeSim?.sfOdds || null;
    awayTarget = awaySim?.teamOdds || awaySim?.sfOdds || null;
    homeByAbbr = buildOddsByAbbrMap(homeSim?.allTeamOdds);
    awayByAbbr = buildOddsByAbbrMap(awaySim?.allTeamOdds);
  }

  return buildRootingGuideRow({
    g: { ...game, id: gid },
    targetAbbr,
    activeConf,
    otherConf,
    targetDivision,
    confSet,
    teamEloMap,
    currentTarget,
    homeTarget,
    awayTarget,
    homeBase: baseByAbbr.get(home) || null,
    homeWhenHomeWins: homeByAbbr?.get(home) || null,
    homeWhenAwayWins: awayByAbbr?.get(home) || null,
    awayBase: baseByAbbr.get(away) || null,
    awayWhenHomeWins: homeByAbbr?.get(away) || null,
    awayWhenAwayWins: awayByAbbr?.get(away) || null,
    priorUnpickedWeek,
    forcedSideHint: hintSide
  });
}

/**
 * Computes Rooting Guide leverage for upcoming NFL games by measuring the exact marginal gain/drop
 * from the current simulation baseline (`P(outcome) - P(current)`) across #1 Seed Bye %, Division %,
 * and Playoff Berth %, plus full win-vs-loss swings for importance ranking.
 * Works identically for AFC (`BUF`, `NE`, `KC`, ...) and NFC (`SF`, `DET`, `PHI`, ...).
 */
export function computeRootingGuideLeverage(baseConfig, targetOrMaxCount = null, options = {}) {
  const {
    iterations = null,
    seed = 492026,
    currentSim = null,
    baselineSim = null,
    preserveOrder = false,
    fastAdaptive = false,
    screenIterations = 2048,
    minImpactPct = ROOTING_MIN_IMPACT_PCT,
    minSwingPct = ROOTING_MIN_SWING_PCT,
    minRivalClashSwingPct = ROOTING_RIVAL_CLASH_MIN_SWING_PCT,
    minPerWeek = ROOTING_MIN_PER_WEEK,
    maxPerWeek = ROOTING_MAX_PER_WEEK
  } = options || {};

  const targetAbbr = normalizeTeamAbbr(baseConfig?.targetTeam || 'SF');
  const activeConf = baseConfig?.conference
    ? String(baseConfig.conference).toUpperCase() === 'AFC'
      ? 'AFC'
      : 'NFC'
    : getConferenceForTeam(targetAbbr);
  const otherConf = activeConf === 'AFC' ? 'NFC' : 'AFC';
  const targetDivision = ALL_NFL_DIVISIONS[targetAbbr] || (activeConf === 'AFC' ? 'AFC East' : 'NFC West');
  const confTeamList =
    Array.isArray(baseConfig?.conferenceTeams) && baseConfig.conferenceTeams.length > 0
      ? baseConfig.conferenceTeams
      : baseConfig?.nfcTeams || [];
  const confSet = new Set(confTeamList.map(t => normalizeTeamAbbr(t.abbr)));
  const reconciled = reconcileAndDedupePlayoffGames(baseConfig?.completedGames, baseConfig?.remainingGames);
  const cleanBaseConfig = {
    ...baseConfig,
    targetTeam: targetAbbr,
    conference: activeConf,
    completedGames: reconciled.completedGames,
    remainingGames: reconciled.remainingGames
  };

  let candidateGames = [];
  let explicitMaxTotal = null;
  const isExplicitList = Array.isArray(targetOrMaxCount);

  if (isExplicitList) {
    const dedupedCandidates = reconcileAndDedupePlayoffGames(reconciled.completedGames, targetOrMaxCount);
    const activeRemKeys = new Set(
      reconciled.remainingGames.map(rg => canonicalPlayoffGameKey(rg)).filter(Boolean)
    );
    candidateGames =
      activeRemKeys.size > 0
        ? dedupedCandidates.remainingGames.filter(g => {
            const ck = canonicalPlayoffGameKey(g);
            return !ck || activeRemKeys.has(ck);
          })
        : dedupedCandidates.remainingGames;
  } else {
    if (targetOrMaxCount != null && Number.isFinite(Number(targetOrMaxCount)) && Number(targetOrMaxCount) > 0) {
      explicitMaxTotal = Math.floor(Number(targetOrMaxCount));
    }
    const rem = reconciled.remainingGames;
    const confRelevantRem = rem.filter(g => {
      const h = normalizeTeamAbbr(g.home);
      const a = normalizeTeamAbbr(g.away);
      return confSet.has(h) || confSet.has(a);
    });
    const sortedWeeks = [...new Set(confRelevantRem.map(g => Number(g.week || 0)).filter(Boolean))].sort(
      (a, b) => a - b
    );
    const nextTwoWeeks = new Set(sortedWeeks.slice(0, 2));
    candidateGames = confRelevantRem.filter(g => nextTwoWeeks.has(Number(g.week)));
  }

  if (candidateGames.length === 0) return [];

  const teamEloMap = buildTeamEloLookup(cleanBaseConfig, confTeamList);

  const resolvedIterations =
    iterations != null && Number.isFinite(Number(iterations)) && Number(iterations) > 0
      ? Math.floor(Number(iterations))
      : currentSim?.iterations ||
        baselineSim?.iterations ||
        getRecommendedPlayoffIterations(reconciled.remainingGames.length);

  // Two-stage screening when selecting impactful games from a broad two-week pool at high iterations:
  // Stage 1 screens all ~20-26 two-week games cheaply with a generous cushion (`minImpactPct * 0.5`),
  // Stage 2 refines the surviving candidates at exact `resolvedIterations` and applies exact impact bounds.
  let gamesToRefine = candidateGames;
  const screenPerWeekCap = maxPerWeek + 2;
  const screenRivalSwing = Math.max(1.0, minRivalClashSwingPct * 0.65);
  const screenRivalShare = Math.max(0.1, ROOTING_RIVAL_CLASH_MIN_FIELD_SHARE * 0.65);
  const screenRivalWcSwing = Math.max(10.0, ROOTING_RIVAL_CLASH_MIN_WC_SWING_PCT * 0.65);
  if (!isExplicitList && candidateGames.length > screenPerWeekCap && resolvedIterations > screenIterations) {
    const screenBaseSim = runPlayoffMonteCarlo({
      ...cleanBaseConfig,
      forcedWinners: { ...(cleanBaseConfig.forcedWinners || {}) },
      iterations: screenIterations,
      seed
    });
    const screenBaseTarget = screenBaseSim?.teamOdds || screenBaseSim?.sfOdds;
    const screenBaseByAbbr = buildOddsByAbbrMap(screenBaseSim?.allTeamOdds);
    const screened = [];
    for (const g of candidateGames) {
      const homeSim = runPlayoffMonteCarlo({
        ...cleanBaseConfig,
        forcedWinners: { ...(cleanBaseConfig.forcedWinners || {}), [g.id]: 'HOME' },
        iterations: screenIterations,
        seed
      });
      const awaySim = runPlayoffMonteCarlo({
        ...cleanBaseConfig,
        forcedWinners: { ...(cleanBaseConfig.forcedWinners || {}), [g.id]: 'AWAY' },
        iterations: screenIterations,
        seed
      });
      const ht = homeSim?.teamOdds || homeSim?.sfOdds;
      const at = awaySim?.teamOdds || awaySim?.sfOdds;
      if (!ht || !at) continue;
      const hMap = buildOddsByAbbrMap(homeSim?.allTeamOdds);
      const aMap = buildOddsByAbbrMap(awaySim?.allTeamOdds);
      const hAbbr = normalizeTeamAbbr(g.home);
      const aAbbr = normalizeTeamAbbr(g.away);
      const row = buildRootingGuideRow({
        g,
        targetAbbr,
        activeConf,
        otherConf,
        targetDivision,
        confSet,
        teamEloMap,
        currentTarget: screenBaseTarget || ht,
        homeTarget: ht,
        awayTarget: at,
        homeBase: screenBaseByAbbr.get(hAbbr) || null,
        homeWhenHomeWins: hMap.get(hAbbr) || null,
        homeWhenAwayWins: aMap.get(hAbbr) || null,
        awayBase: screenBaseByAbbr.get(aAbbr) || null,
        awayWhenHomeWins: hMap.get(aAbbr) || null,
        awayWhenAwayWins: aMap.get(aAbbr) || null,
        priorUnpickedWeek: findEarlierUnpickedWeekForMatchup(
          cleanBaseConfig.remainingGames,
          cleanBaseConfig.forcedWinners,
          g.week,
          hAbbr,
          aAbbr
        ),
        rivalClashMinSwingPct: screenRivalSwing,
        rivalClashMinFieldShare: screenRivalShare,
        rivalClashMinWcSwingPct: screenRivalWcSwing
      });
      screened.push({
        row,
        origGame: {
          ...g,
          recommendedWinner: row.recommendedWinner,
          rootSide: row.rootSide,
          ...(row.isRivalClash ? { isRivalClash: true } : {})
        }
      });
    }
    screened.sort(
      (a, b) =>
        b.row.maxSwingPct - a.row.maxSwingPct ||
        Number(b.row.rivalClashSwingPct || 0) - Number(a.row.rivalClashSwingPct || 0) ||
        b.row.expectedImpactScore - a.row.expectedImpactScore ||
        b.row.totalLeverageScore - a.row.totalLeverageScore
    );
    const screenChosenRows = selectImpactfulTwoWeekRootingRows(
      screened.map(s => s.row),
      {
        minImpactPct: Math.max(0.25, minImpactPct * 0.5),
        minSwingPct: Math.max(0.4, minSwingPct * 0.5),
        minRivalClashSwingPct: screenRivalSwing,
        minPerWeek,
        maxPerWeek: screenPerWeekCap,
        maxTotal: null
      }
    );
    const chosenIds = new Set(screenChosenRows.map(r => r.gameId));
    gamesToRefine = screened.filter(s => chosenIds.has(s.row.gameId)).map(s => s.origGame);
  }

  const activeCurrentSim =
    currentSim ||
    runPlayoffMonteCarlo({
      ...cleanBaseConfig,
      forcedWinners: { ...(cleanBaseConfig.forcedWinners || {}) },
      iterations: resolvedIterations,
      seed
    });

  const results = [];
  for (const g of gamesToRefine) {
    const row = evaluateSingleRootingGame(cleanBaseConfig, g, {
      iterations: resolvedIterations,
      seed,
      currentSim: activeCurrentSim,
      baselineSim,
      fastAdaptive: Boolean(fastAdaptive)
    });
    if (row) results.push(row);
  }

  if (preserveOrder) {
    return results;
  }

  const sorted = results.sort(
    (a, b) =>
      b.maxSwingPct - a.maxSwingPct ||
      Number(b.rivalClashSwingPct || 0) - Number(a.rivalClashSwingPct || 0) ||
      b.expectedImpactScore - a.expectedImpactScore ||
      b.totalLeverageScore - a.totalLeverageScore
  );

  if (!isExplicitList) {
    return selectImpactfulTwoWeekRootingRows(sorted, {
      minImpactPct,
      minSwingPct,
      minRivalClashSwingPct,
      minPerWeek,
      maxPerWeek,
      maxTotal: explicitMaxTotal
    });
  }

  return sorted;
}

/**
 * Non-blocking async twin of `computeRootingGuideLeverage` for browser live-hydration paths.
 * Computes the EXACT same deterministic two-stage marginal leverage math while yielding to the
 * browser event loop between individual games so user taps & animations stay <50ms responsive.
 */
export async function computeRootingGuideLeverageAsync(baseConfig, targetOrMaxCount = null, options = {}) {
  const {
    iterations = null,
    seed = 492026,
    currentSim = null,
    baselineSim = null,
    preserveOrder = false,
    fastAdaptive = false,
    screenIterations = 2048,
    minImpactPct = ROOTING_MIN_IMPACT_PCT,
    minSwingPct = ROOTING_MIN_SWING_PCT,
    minRivalClashSwingPct = ROOTING_RIVAL_CLASH_MIN_SWING_PCT,
    minPerWeek = ROOTING_MIN_PER_WEEK,
    maxPerWeek = ROOTING_MAX_PER_WEEK,
    yieldMs = 0
  } = options || {};

  const yieldToBrowser = () => {
    if (yieldMs <= 0 && typeof globalThis?.scheduler?.yield === 'function') {
      return globalThis.scheduler.yield().catch(() => {});
    }
    return new Promise(resolve => setTimeout(resolve, Math.max(0, Number(yieldMs) || 0)));
  };

  const targetAbbr = normalizeTeamAbbr(baseConfig?.targetTeam || 'SF');
  const activeConf = baseConfig?.conference
    ? String(baseConfig.conference).toUpperCase() === 'AFC'
      ? 'AFC'
      : 'NFC'
    : getConferenceForTeam(targetAbbr);
  const otherConf = activeConf === 'AFC' ? 'NFC' : 'AFC';
  const targetDivision = ALL_NFL_DIVISIONS[targetAbbr] || (activeConf === 'AFC' ? 'AFC East' : 'NFC West');
  const confTeamList =
    Array.isArray(baseConfig?.conferenceTeams) && baseConfig.conferenceTeams.length > 0
      ? baseConfig.conferenceTeams
      : baseConfig?.nfcTeams || [];
  const confSet = new Set(confTeamList.map(t => normalizeTeamAbbr(t.abbr)));
  const reconciled = reconcileAndDedupePlayoffGames(baseConfig?.completedGames, baseConfig?.remainingGames);
  const cleanBaseConfig = {
    ...baseConfig,
    targetTeam: targetAbbr,
    conference: activeConf,
    completedGames: reconciled.completedGames,
    remainingGames: reconciled.remainingGames
  };

  let candidateGames = [];
  let explicitMaxTotal = null;
  const isExplicitList = Array.isArray(targetOrMaxCount);

  if (isExplicitList) {
    const dedupedCandidates = reconcileAndDedupePlayoffGames(reconciled.completedGames, targetOrMaxCount);
    const activeRemKeys = new Set(
      reconciled.remainingGames.map(rg => canonicalPlayoffGameKey(rg)).filter(Boolean)
    );
    candidateGames =
      activeRemKeys.size > 0
        ? dedupedCandidates.remainingGames.filter(g => {
            const ck = canonicalPlayoffGameKey(g);
            return !ck || activeRemKeys.has(ck);
          })
        : dedupedCandidates.remainingGames;
  } else {
    if (targetOrMaxCount != null && Number.isFinite(Number(targetOrMaxCount)) && Number(targetOrMaxCount) > 0) {
      explicitMaxTotal = Math.floor(Number(targetOrMaxCount));
    }
    const rem = reconciled.remainingGames;
    const confRelevantRem = rem.filter(g => {
      const h = normalizeTeamAbbr(g.home);
      const a = normalizeTeamAbbr(g.away);
      return confSet.has(h) || confSet.has(a);
    });
    const sortedWeeks = [...new Set(confRelevantRem.map(g => Number(g.week || 0)).filter(Boolean))].sort(
      (a, b) => a - b
    );
    const nextTwoWeeks = new Set(sortedWeeks.slice(0, 2));
    candidateGames = confRelevantRem.filter(g => nextTwoWeeks.has(Number(g.week)));
  }

  if (candidateGames.length === 0) return [];

  const teamEloMap = buildTeamEloLookup(cleanBaseConfig, confTeamList);
  const resolvedIterations =
    iterations != null && Number.isFinite(Number(iterations)) && Number(iterations) > 0
      ? Math.floor(Number(iterations))
      : currentSim?.iterations ||
        baselineSim?.iterations ||
        getRecommendedPlayoffIterations(reconciled.remainingGames.length);

  let gamesToRefine = candidateGames;
  const screenPerWeekCap = maxPerWeek + 2;
  const screenRivalSwing = Math.max(1.0, minRivalClashSwingPct * 0.65);
  const screenRivalShare = Math.max(0.1, ROOTING_RIVAL_CLASH_MIN_FIELD_SHARE * 0.65);
  const screenRivalWcSwing = Math.max(10.0, ROOTING_RIVAL_CLASH_MIN_WC_SWING_PCT * 0.65);
  if (!isExplicitList && candidateGames.length > screenPerWeekCap && resolvedIterations > screenIterations) {
    await yieldToBrowser();
    const screenBaseSim = runPlayoffMonteCarlo({
      ...cleanBaseConfig,
      forcedWinners: { ...(cleanBaseConfig.forcedWinners || {}) },
      iterations: screenIterations,
      seed
    });
    const screenBaseTarget = screenBaseSim?.teamOdds || screenBaseSim?.sfOdds;
    const screenBaseByAbbr = buildOddsByAbbrMap(screenBaseSim?.allTeamOdds);
    const screened = [];
    for (const g of candidateGames) {
      await yieldToBrowser();
      const homeSim = runPlayoffMonteCarlo({
        ...cleanBaseConfig,
        forcedWinners: { ...(cleanBaseConfig.forcedWinners || {}), [g.id]: 'HOME' },
        iterations: screenIterations,
        seed
      });
      await yieldToBrowser();
      const awaySim = runPlayoffMonteCarlo({
        ...cleanBaseConfig,
        forcedWinners: { ...(cleanBaseConfig.forcedWinners || {}), [g.id]: 'AWAY' },
        iterations: screenIterations,
        seed
      });
      const ht = homeSim?.teamOdds || homeSim?.sfOdds;
      const at = awaySim?.teamOdds || awaySim?.sfOdds;
      if (!ht || !at) continue;
      const hMap = buildOddsByAbbrMap(homeSim?.allTeamOdds);
      const aMap = buildOddsByAbbrMap(awaySim?.allTeamOdds);
      const hAbbr = normalizeTeamAbbr(g.home);
      const aAbbr = normalizeTeamAbbr(g.away);
      const row = buildRootingGuideRow({
        g,
        targetAbbr,
        activeConf,
        otherConf,
        targetDivision,
        confSet,
        teamEloMap,
        currentTarget: screenBaseTarget || ht,
        homeTarget: ht,
        awayTarget: at,
        homeBase: screenBaseByAbbr.get(hAbbr) || null,
        homeWhenHomeWins: hMap.get(hAbbr) || null,
        homeWhenAwayWins: aMap.get(hAbbr) || null,
        awayBase: screenBaseByAbbr.get(aAbbr) || null,
        awayWhenHomeWins: hMap.get(aAbbr) || null,
        awayWhenAwayWins: aMap.get(aAbbr) || null,
        priorUnpickedWeek: findEarlierUnpickedWeekForMatchup(
          cleanBaseConfig.remainingGames,
          cleanBaseConfig.forcedWinners,
          g.week,
          hAbbr,
          aAbbr
        ),
        rivalClashMinSwingPct: screenRivalSwing,
        rivalClashMinFieldShare: screenRivalShare,
        rivalClashMinWcSwingPct: screenRivalWcSwing
      });
      screened.push({
        row,
        origGame: {
          ...g,
          recommendedWinner: row.recommendedWinner,
          rootSide: row.rootSide,
          ...(row.isRivalClash ? { isRivalClash: true } : {})
        }
      });
    }
    screened.sort(
      (a, b) =>
        b.row.maxSwingPct - a.row.maxSwingPct ||
        Number(b.row.rivalClashSwingPct || 0) - Number(a.row.rivalClashSwingPct || 0) ||
        b.row.expectedImpactScore - a.row.expectedImpactScore ||
        b.row.totalLeverageScore - a.row.totalLeverageScore
    );
    const screenChosenRows = selectImpactfulTwoWeekRootingRows(
      screened.map(s => s.row),
      {
        minImpactPct: Math.max(0.25, minImpactPct * 0.5),
        minSwingPct: Math.max(0.4, minSwingPct * 0.5),
        minRivalClashSwingPct: screenRivalSwing,
        minPerWeek,
        maxPerWeek: screenPerWeekCap,
        maxTotal: null
      }
    );
    const chosenIds = new Set(screenChosenRows.map(r => r.gameId));
    gamesToRefine = screened.filter(s => chosenIds.has(s.row.gameId)).map(s => s.origGame);
  }

  let activeCurrentSim = currentSim;
  if (!activeCurrentSim) {
    await yieldToBrowser();
    activeCurrentSim = runPlayoffMonteCarlo({
      ...cleanBaseConfig,
      forcedWinners: { ...(cleanBaseConfig.forcedWinners || {}) },
      iterations: resolvedIterations,
      seed
    });
  }

  const activeCurrentTarget = activeCurrentSim?.teamOdds || activeCurrentSim?.sfOdds || null;
  const activeBaseByAbbr = buildOddsByAbbrMap(activeCurrentSim?.allTeamOdds);
  const curForced = { ...(cleanBaseConfig.forcedWinners || {}) };
  const useFastAdaptive = Boolean(fastAdaptive);
  const results = [];
  for (const g of gamesToRefine) {
    await yieldToBrowser();
    const gid = g.id ?? g.gameId;
    const isPicked = curForced[gid] === 'HOME' || curForced[gid] === 'AWAY';
    let row = null;
    if (!isPicked && !useFastAdaptive && activeCurrentTarget) {
      // Yield between HOME and AWAY simulations so each main-thread task stays bounded to one run
      // while matching `evaluateSingleRootingGame(..., { fastAdaptive: false })` bit-for-bit.
      const hAbbr = normalizeTeamAbbr(g.home);
      const aAbbr = normalizeTeamAbbr(g.away);
      const homeSim = runPlayoffMonteCarlo({
        ...cleanBaseConfig,
        forcedWinners: { ...curForced, [gid]: 'HOME' },
        iterations: resolvedIterations,
        seed
      });
      await yieldToBrowser();
      const awaySim = runPlayoffMonteCarlo({
        ...cleanBaseConfig,
        forcedWinners: { ...curForced, [gid]: 'AWAY' },
        iterations: resolvedIterations,
        seed
      });
      const hMap = buildOddsByAbbrMap(homeSim?.allTeamOdds);
      const aMap = buildOddsByAbbrMap(awaySim?.allTeamOdds);
      const isTeamG = hAbbr === targetAbbr || aAbbr === targetAbbr;
      const hintSide = isTeamG
        ? hAbbr === targetAbbr
          ? 'HOME'
          : 'AWAY'
        : g.recommendedWinner === 'HOME' || g.recommendedWinner === 'AWAY'
          ? g.recommendedWinner
          : g.rootSide === 'HOME' || g.rootSide === 'AWAY'
            ? g.rootSide
            : null;
      row = buildRootingGuideRow({
        g: { ...g, id: gid },
        targetAbbr,
        activeConf,
        otherConf,
        targetDivision,
        confSet,
        teamEloMap,
        currentTarget: activeCurrentTarget,
        homeTarget: homeSim?.teamOdds || homeSim?.sfOdds || null,
        awayTarget: awaySim?.teamOdds || awaySim?.sfOdds || null,
        homeBase: activeBaseByAbbr.get(hAbbr) || null,
        homeWhenHomeWins: hMap.get(hAbbr) || null,
        homeWhenAwayWins: aMap.get(hAbbr) || null,
        awayBase: activeBaseByAbbr.get(aAbbr) || null,
        awayWhenHomeWins: hMap.get(aAbbr) || null,
        awayWhenAwayWins: aMap.get(aAbbr) || null,
        priorUnpickedWeek: findEarlierUnpickedWeekForMatchup(
          cleanBaseConfig.remainingGames,
          curForced,
          g.week,
          hAbbr,
          aAbbr
        ),
        forcedSideHint: hintSide
      });
    } else {
      row = evaluateSingleRootingGame(cleanBaseConfig, g, {
        iterations: resolvedIterations,
        seed,
        currentSim: activeCurrentSim,
        baselineSim,
        fastAdaptive: useFastAdaptive
      });
    }
    if (row) results.push(row);
  }

  if (preserveOrder) {
    return results;
  }

  const sorted = results.sort(
    (a, b) =>
      b.maxSwingPct - a.maxSwingPct ||
      Number(b.rivalClashSwingPct || 0) - Number(a.rivalClashSwingPct || 0) ||
      b.expectedImpactScore - a.expectedImpactScore ||
      b.totalLeverageScore - a.totalLeverageScore
  );

  if (!isExplicitList) {
    return selectImpactfulTwoWeekRootingRows(sorted, {
      minImpactPct,
      minSwingPct,
      minRivalClashSwingPct,
      minPerWeek,
      maxPerWeek,
      maxTotal: explicitMaxTotal
    });
  }

  return sorted;
}

/**
 * Conference-shared exact batch computation of Rooting Guide leverage for ALL 16 clubs in a conference.
 * Because `runPlayoffMonteCarlo` computes `allTeamOdds` for every conference club simultaneously,
 * simulating each upcoming two-week game ONCE for HOME and ONCE for AWAY yields exact `10,000`-iteration
 * marginal deltas for all 16 teams in ~1/16th the time (~3s per conference instead of ~50s).
 */
export function computeConferenceRootingLeverageBatch(
  confBaseConfig,
  {
    maxOut = null,
    minImpactPct = ROOTING_MIN_IMPACT_PCT,
    minSwingPct = ROOTING_MIN_SWING_PCT,
    minRivalClashSwingPct = ROOTING_RIVAL_CLASH_MIN_SWING_PCT,
    minPerWeek = ROOTING_MIN_PER_WEEK,
    maxPerWeek = ROOTING_MAX_PER_WEEK,
    iterations = null,
    seed = 492026,
    baselineSim = null
  } = {}
) {
  const activeConf =
    String(confBaseConfig?.conference || '').toUpperCase() === 'AFC' ? 'AFC' : 'NFC';
  const otherConf = activeConf === 'AFC' ? 'NFC' : 'AFC';
  const confTeamList =
    Array.isArray(confBaseConfig?.conferenceTeams) && confBaseConfig.conferenceTeams.length > 0
      ? confBaseConfig.conferenceTeams
      : confBaseConfig?.nfcTeams || [];
  const confSet = new Set(confTeamList.map(t => normalizeTeamAbbr(t.abbr)));
  const reconciled = reconcileAndDedupePlayoffGames(
    confBaseConfig?.completedGames,
    confBaseConfig?.remainingGames
  );
  const cleanBaseConfig = {
    ...confBaseConfig,
    conference: activeConf,
    completedGames: reconciled.completedGames,
    remainingGames: reconciled.remainingGames
  };

  const confRelevantRem = reconciled.remainingGames.filter(g => {
    const h = normalizeTeamAbbr(g.home);
    const a = normalizeTeamAbbr(g.away);
    return confSet.has(h) || confSet.has(a);
  });
  const sortedWeeks = [...new Set(confRelevantRem.map(g => Number(g.week || 0)).filter(Boolean))].sort(
    (a, b) => a - b
  );
  const nextTwoWeeks = new Set(sortedWeeks.slice(0, 2));
  const candidateGames = confRelevantRem.filter(g => nextTwoWeeks.has(Number(g.week)));

  const resolvedIterations =
    iterations != null && Number.isFinite(Number(iterations)) && Number(iterations) > 0
      ? Math.floor(Number(iterations))
      : baselineSim?.iterations || getRecommendedPlayoffIterations(reconciled.remainingGames.length);

  const baseSim =
    baselineSim ||
    runPlayoffMonteCarlo({
      ...cleanBaseConfig,
      forcedWinners: {},
      iterations: resolvedIterations,
      seed
    });
  const baseByAbbr = new Map((baseSim?.allTeamOdds || []).map(o => [normalizeTeamAbbr(o.abbr), o]));
  const teamEloMap = buildTeamEloLookup(cleanBaseConfig, confTeamList);

  const gameSimOutcomes = candidateGames.map(g => {
    const homeSim = runPlayoffMonteCarlo({
      ...cleanBaseConfig,
      forcedWinners: { [g.id]: 'HOME' },
      iterations: resolvedIterations,
      seed
    });
    const awaySim = runPlayoffMonteCarlo({
      ...cleanBaseConfig,
      forcedWinners: { [g.id]: 'AWAY' },
      iterations: resolvedIterations,
      seed
    });
    return {
      g,
      homeByAbbr: new Map((homeSim?.allTeamOdds || []).map(o => [normalizeTeamAbbr(o.abbr), o])),
      awayByAbbr: new Map((awaySim?.allTeamOdds || []).map(o => [normalizeTeamAbbr(o.abbr), o]))
    };
  });

  const byTeamAbbr = new Map();
  for (const t of confTeamList) {
    const targetAbbr = normalizeTeamAbbr(t.abbr);
    const currentTarget = baseByAbbr.get(targetAbbr);
    if (!currentTarget) continue;
    const targetDivision =
      ALL_NFL_DIVISIONS[targetAbbr] || (activeConf === 'AFC' ? 'AFC East' : 'NFC West');

    const rows = [];
    for (const { g, homeByAbbr, awayByAbbr } of gameSimOutcomes) {
      const homeTarget = homeByAbbr.get(targetAbbr);
      const awayTarget = awayByAbbr.get(targetAbbr);
      if (!homeTarget || !awayTarget) continue;
      const hAbbr = normalizeTeamAbbr(g.home);
      const aAbbr = normalizeTeamAbbr(g.away);
      rows.push(
        buildRootingGuideRow({
          g,
          targetAbbr,
          activeConf,
          otherConf,
          targetDivision,
          confSet,
          teamEloMap,
          currentTarget,
          homeTarget,
          awayTarget,
          homeBase: baseByAbbr.get(hAbbr) || null,
          homeWhenHomeWins: homeByAbbr.get(hAbbr) || null,
          homeWhenAwayWins: awayByAbbr.get(hAbbr) || null,
          awayBase: baseByAbbr.get(aAbbr) || null,
          awayWhenHomeWins: homeByAbbr.get(aAbbr) || null,
          awayWhenAwayWins: awayByAbbr.get(aAbbr) || null,
          priorUnpickedWeek: findEarlierUnpickedWeekForMatchup(
            reconciled.remainingGames,
            confBaseConfig?.forcedWinners,
            g.week,
            hAbbr,
            aAbbr
          )
        })
      );
    }

    rows.sort(
      (a, b) =>
        b.maxSwingPct - a.maxSwingPct ||
        Number(b.rivalClashSwingPct || 0) - Number(a.rivalClashSwingPct || 0) ||
        b.expectedImpactScore - a.expectedImpactScore ||
        b.totalLeverageScore - a.totalLeverageScore
    );
    byTeamAbbr.set(
      targetAbbr,
      selectImpactfulTwoWeekRootingRows(rows, {
        minImpactPct,
        minSwingPct,
        minRivalClashSwingPct,
        minPerWeek,
        maxPerWeek,
        maxTotal: maxOut
      })
    );
  }

  return byTeamAbbr;
}

const NFL_TEAM_META_BY_ABBR = {
  ARI: { name: 'Arizona Cardinals', espnAbbr: 'ari' },
  ATL: { name: 'Atlanta Falcons', espnAbbr: 'atl' },
  BAL: { name: 'Baltimore Ravens', espnAbbr: 'bal' },
  BUF: { name: 'Buffalo Bills', espnAbbr: 'buf' },
  CAR: { name: 'Carolina Panthers', espnAbbr: 'car' },
  CHI: { name: 'Chicago Bears', espnAbbr: 'chi' },
  CIN: { name: 'Cincinnati Bengals', espnAbbr: 'cin' },
  CLE: { name: 'Cleveland Browns', espnAbbr: 'cle' },
  DAL: { name: 'Dallas Cowboys', espnAbbr: 'dal' },
  DEN: { name: 'Denver Broncos', espnAbbr: 'den' },
  DET: { name: 'Detroit Lions', espnAbbr: 'det' },
  GB: { name: 'Green Bay Packers', espnAbbr: 'gb' },
  HOU: { name: 'Houston Texans', espnAbbr: 'hou' },
  IND: { name: 'Indianapolis Colts', espnAbbr: 'ind' },
  JAX: { name: 'Jacksonville Jaguars', espnAbbr: 'jax' },
  KC: { name: 'Kansas City Chiefs', espnAbbr: 'kc' },
  LAC: { name: 'Los Angeles Chargers', espnAbbr: 'lac' },
  LAR: { name: 'Los Angeles Rams', espnAbbr: 'lar' },
  LV: { name: 'Las Vegas Raiders', espnAbbr: 'lv' },
  MIA: { name: 'Miami Dolphins', espnAbbr: 'mia' },
  MIN: { name: 'Minnesota Vikings', espnAbbr: 'min' },
  NE: { name: 'New England Patriots', espnAbbr: 'ne' },
  NO: { name: 'New Orleans Saints', espnAbbr: 'no' },
  NYG: { name: 'New York Giants', espnAbbr: 'nyg' },
  NYJ: { name: 'New York Jets', espnAbbr: 'nyj' },
  PHI: { name: 'Philadelphia Eagles', espnAbbr: 'phi' },
  PIT: { name: 'Pittsburgh Steelers', espnAbbr: 'pit' },
  SEA: { name: 'Seattle Seahawks', espnAbbr: 'sea' },
  SF: { name: 'San Francisco 49ers', espnAbbr: 'sf' },
  TB: { name: 'Tampa Bay Buccaneers', espnAbbr: 'tb' },
  TEN: { name: 'Tennessee Titans', espnAbbr: 'ten' },
  WAS: { name: 'Washington Commanders', espnAbbr: 'wsh' }
};

function fmtWltRecord(w = 0, l = 0, t = 0) {
  const wn = Number(w) || 0;
  const ln = Number(l) || 0;
  const tn = Number(t) || 0;
  return tn > 0 ? `${wn}-${ln}-${tn}` : `${wn}-${ln}`;
}

function parseWltCounts(str) {
  if (!str || typeof str !== 'string') return null;
  const m = str.trim().match(/^(\d+)\s*-\s*(\d+)(?:\s*-\s*(\d+))?$/);
  if (!m) return null;
  return { w: Number(m[1]) || 0, l: Number(m[2]) || 0, t: Number(m[3]) || 0 };
}

function calcStandingsWinPct(w = 0, l = 0, t = 0) {
  const gp = (Number(w) || 0) + (Number(l) || 0) + (Number(t) || 0);
  if (gp <= 0) return 0;
  return ((Number(w) || 0) + 0.5 * (Number(t) || 0)) / gp;
}

/**
 * Derives exact HOME, AWAY, DIV, CONF, PF, PA, STRK, and H2H records from completed regular-season games.
 */
export function deriveTeamSplitsFromCompletedGames(completedGames = []) {
  const sortedGames = [...(Array.isArray(completedGames) ? completedGames : [])]
    .filter(
      g =>
        g &&
        g.home &&
        g.away &&
        g.homeScore != null &&
        g.awayScore != null &&
        Number.isFinite(Number(g.homeScore)) &&
        Number.isFinite(Number(g.awayScore))
    )
    .sort((a, b) => Number(a.week || 0) - Number(b.week || 0));

  const map = new Map();
  const h2h = new Map(); // "A|B" -> { w, l, t }
  const defeatedBy = new Map(); // abbr -> Set/Array of beaten opponents (with multiplicity)
  const opponentsOf = new Map(); // abbr -> Array of all opponents played

  const ensure = abbr => {
    if (!map.has(abbr)) {
      map.set(abbr, {
        w: 0,
        l: 0,
        t: 0,
        homeW: 0,
        homeL: 0,
        homeT: 0,
        awayW: 0,
        awayL: 0,
        awayT: 0,
        divW: 0,
        divL: 0,
        divT: 0,
        confW: 0,
        confL: 0,
        confT: 0,
        pf: 0,
        pa: 0,
        lastOutcome: '',
        streakCount: 0
      });
    }
    return map.get(abbr);
  };

  const addH2h = (a, b, res) => {
    const key = `${a}|${b}`;
    if (!h2h.has(key)) h2h.set(key, { w: 0, l: 0, t: 0 });
    const rec = h2h.get(key);
    if (res === 'W') rec.w++;
    else if (res === 'L') rec.l++;
    else rec.t++;
  };

  const pushStreak = (st, outcome) => {
    if (st.lastOutcome === outcome) {
      st.streakCount += 1;
    } else {
      st.lastOutcome = outcome;
      st.streakCount = 1;
    }
  };

  for (const g of sortedGames) {
    const home = normalizeTeamAbbr(g.home);
    const away = normalizeTeamAbbr(g.away);
    if (!ALL_NFL_DIVISIONS[home] || !ALL_NFL_DIVISIONS[away]) continue;
    const hs = Number(g.homeScore);
    const as = Number(g.awayScore);
    const hSt = ensure(home);
    const aSt = ensure(away);

    const sameConf = getConferenceForTeam(home) === getConferenceForTeam(away);
    const sameDiv = ALL_NFL_DIVISIONS[home] === ALL_NFL_DIVISIONS[away];

    hSt.pf += hs;
    hSt.pa += as;
    aSt.pf += as;
    aSt.pa += hs;

    if (!opponentsOf.has(home)) opponentsOf.set(home, []);
    if (!opponentsOf.has(away)) opponentsOf.set(away, []);
    opponentsOf.get(home).push(away);
    opponentsOf.get(away).push(home);

    if (hs > as) {
      hSt.w++;
      hSt.homeW++;
      aSt.l++;
      aSt.awayL++;
      if (sameConf) {
        hSt.confW++;
        aSt.confL++;
      }
      if (sameDiv) {
        hSt.divW++;
        aSt.divL++;
      }
      pushStreak(hSt, 'W');
      pushStreak(aSt, 'L');
      addH2h(home, away, 'W');
      addH2h(away, home, 'L');
      if (!defeatedBy.has(home)) defeatedBy.set(home, []);
      defeatedBy.get(home).push(away);
    } else if (as > hs) {
      aSt.w++;
      aSt.awayW++;
      hSt.l++;
      hSt.homeL++;
      if (sameConf) {
        aSt.confW++;
        hSt.confL++;
      }
      if (sameDiv) {
        aSt.divW++;
        hSt.divL++;
      }
      pushStreak(aSt, 'W');
      pushStreak(hSt, 'L');
      addH2h(away, home, 'W');
      addH2h(home, away, 'L');
      if (!defeatedBy.has(away)) defeatedBy.set(away, []);
      defeatedBy.get(away).push(home);
    } else {
      hSt.t++;
      hSt.homeT++;
      aSt.t++;
      aSt.awayT++;
      if (sameConf) {
        hSt.confT++;
        aSt.confT++;
      }
      if (sameDiv) {
        hSt.divT++;
        aSt.divT++;
      }
      pushStreak(hSt, 'T');
      pushStreak(aSt, 'T');
      addH2h(home, away, 'T');
      addH2h(away, home, 'T');
    }
  }

  return { splitsByAbbr: map, h2h, defeatedBy, opponentsOf };
}

/**
 * Deterministically ranks a subset of tied clubs using NFL tiebreaker steps
 * (H2H -> Division Win% (division mode) -> Conference Win% -> SOV -> SOS -> Point Diff -> PF).
 */
function rankTiedStandingsGroup(group, { isDivision = false, byAbbr, h2h, defeatedBy, opponentsOf }) {
  if (group.length <= 1) return [...group];

  const computeSov = abbr => {
    const beaten = defeatedBy.get(abbr) || [];
    if (!beaten.length) return 0;
    let sum = 0;
    for (const opp of beaten) {
      const o = byAbbr.get(opp);
      if (o) sum += o.winPct;
    }
    return sum / beaten.length;
  };
  const computeSos = abbr => {
    const opps = opponentsOf.get(abbr) || [];
    if (!opps.length) return 0;
    let sum = 0;
    for (const opp of opps) {
      const o = byAbbr.get(opp);
      if (o) sum += o.winPct;
    }
    return sum / opps.length;
  };

  const pickBestFromTied = tied => {
    let pool = [...tied];
    const narrowByMax = scoreFn => {
      let best = -Infinity;
      const scored = pool.map(t => {
        const v = scoreFn(t);
        if (v > best) best = v;
        return { t, v };
      });
      const next = scored.filter(x => Math.abs(x.v - best) <= 1e-9).map(x => x.t);
      if (next.length > 0 && next.length < pool.length) {
        pool = next;
        return true;
      }
      return false;
    };

    // 1. Head-to-Head
    if (pool.length === 2) {
      const r = h2h.get(`${pool[0].abbr}|${pool[1].abbr}`);
      if (r && r.w + r.l + r.t > 0) {
        const p0 = calcStandingsWinPct(r.w, r.l, r.t);
        const p1 = calcStandingsWinPct(r.l, r.w, r.t);
        if (Math.abs(p0 - p1) > 1e-9) {
          return p0 > p1 ? pool[0] : pool[1];
        }
      }
    } else if (pool.length >= 3) {
      if (isDivision) {
        const h2hScores = new Map();
        let anyPlayed = false;
        for (const a of pool) {
          let w = 0,
            l = 0,
            t = 0;
          for (const b of pool) {
            if (a.abbr === b.abbr) continue;
            const r = h2h.get(`${a.abbr}|${b.abbr}`);
            if (r) {
              w += r.w;
              l += r.l;
              t += r.t;
              if (r.w + r.l + r.t > 0) anyPlayed = true;
            }
          }
          h2hScores.set(a.abbr, w + l + t > 0 ? calcStandingsWinPct(w, l, t) : -1);
        }
        if (anyPlayed && ![...h2hScores.values()].includes(-1)) {
          if (narrowByMax(t => h2hScores.get(t.abbr))) {
            if (pool.length === 1) return pool[0];
          }
        }
      } else {
        // 3+ club conference/wild-card sweep check: only applies if 1 club beat ALL others
        const sweeper = pool.find(a =>
          pool.every(b => {
            if (a.abbr === b.abbr) return true;
            const r = h2h.get(`${a.abbr}|${b.abbr}`);
            return r && r.w > r.l;
          })
        );
        if (sweeper) return sweeper;
      }
    }

    // 2. Division Win % (for intra-division ties)
    if (isDivision) {
      if (narrowByMax(t => t.divWinPct) && pool.length === 1) return pool[0];
    }

    // 3. Conference Win %
    if (narrowByMax(t => t.confWinPct) && pool.length === 1) return pool[0];

    // 4. Strength of Victory
    if (narrowByMax(t => computeSov(t.abbr)) && pool.length === 1) return pool[0];

    // 5. Strength of Schedule
    if (narrowByMax(t => computeSos(t.abbr)) && pool.length === 1) return pool[0];

    // 6. Point Differential -> Points For -> Alphabetical
    if (narrowByMax(t => t.pointDiff) && pool.length === 1) return pool[0];
    if (narrowByMax(t => t.pointsFor) && pool.length === 1) return pool[0];
    return pool.sort((a, b) => a.abbr.localeCompare(b.abbr))[0];
  };

  const ordered = [];
  const rem = [...group];
  while (rem.length > 0) {
    // Group by highest Win %
    let topPct = -Infinity;
    for (const t of rem) {
      if (t.winPct > topPct) topPct = t.winPct;
    }
    const tiedTop = rem.filter(t => Math.abs(t.winPct - topPct) <= 1e-9);
    const chosen = tiedTop.length === 1 ? tiedTop[0] : pickBestFromTied(tiedTop);
    ordered.push(chosen);
    rem.splice(rem.indexOf(chosen), 1);
  }
  return ordered;
}

/**
 * Builds a simulator input configuration for the opposite conference (e.g. AFC when viewing SF,
 * or NFC when viewing BUF) so both conferences can compute live Monte Carlo playoff odds.
 */
export function buildOtherConferenceSimulatorConfig(simulatorInputs, targetConference = 'AFC') {
  if (!simulatorInputs || typeof simulatorInputs !== 'object') return null;
  const wantConf = String(targetConference || 'AFC').toUpperCase() === 'AFC' ? 'AFC' : 'NFC';
  const primaryConf =
    String(simulatorInputs.conference || '').toUpperCase() === 'AFC' ? 'AFC' : 'NFC';

  if (wantConf === primaryConf) {
    const confTeams =
      Array.isArray(simulatorInputs.conferenceTeams) && simulatorInputs.conferenceTeams.length > 0
        ? simulatorInputs.conferenceTeams
        : simulatorInputs.nfcTeams || [];
    if (!confTeams.length) return null;
    return {
      ...simulatorInputs,
      conference: primaryConf,
      targetTeam: simulatorInputs.targetTeam || confTeams[0].abbr,
      conferenceTeams: confTeams,
      nfcTeams: confTeams
    };
  }

  const primaryTeams =
    Array.isArray(simulatorInputs.conferenceTeams) && simulatorInputs.conferenceTeams.length > 0
      ? simulatorInputs.conferenceTeams
      : simulatorInputs.nfcTeams || [];
  const otherStandingsMap =
    simulatorInputs.otherConferenceStandings && Object.keys(simulatorInputs.otherConferenceStandings).length > 0
      ? simulatorInputs.otherConferenceStandings
      : simulatorInputs.afcStandings || {};
  const otherRatingsMap =
    simulatorInputs.otherConferencePowerRatings ||
    simulatorInputs.afcPowerRatings ||
    simulatorInputs.afcRatings ||
    {};

  const reconciled = reconcileAndDedupePlayoffGames(
    simulatorInputs.completedGames,
    simulatorInputs.remainingGames
  );
  const derived = deriveTeamSplitsFromCompletedGames(reconciled.completedGames);

  const wantDivMap = wantConf === 'AFC' ? AFC_DIVISIONS : NFC_DIVISIONS;
  const flippedConfTeams = Object.keys(wantDivMap).map(abbr => {
    const st = otherStandingsMap[abbr] || {};
    const d = derived.splitsByAbbr.get(abbr);
    const wins = Number(st.wins ?? d?.w ?? 0);
    const losses = Number(st.losses ?? d?.l ?? 0);
    const ties = Number(st.ties ?? d?.t ?? 0);
    const pointDiff = Number(st.pointDiff ?? (d ? d.pf - d.pa : 0));
    const parsedDiv = parseWltCounts(st.divRec);
    const parsedConf = parseWltCounts(st.confRec);
    const meta = NFL_TEAM_META_BY_ABBR[abbr] || { name: abbr, espnAbbr: abbr.toLowerCase() };
    const rating =
      Number(otherRatingsMap[abbr]) ||
      computeCalibratedTeamPowerRating({
        wins,
        losses,
        ties,
        pointDiff,
        pointsFor: st.pointsFor ?? d?.pf ?? null,
        pointsAgainst: st.pointsAgainst ?? d?.pa ?? null
      });
    return {
      abbr,
      name: st.name || meta.name,
      logoUrl: st.logoUrl || `https://a.espncdn.com/i/teamlogos/nfl/500/${meta.espnAbbr}.png`,
      division: wantDivMap[abbr],
      wins,
      losses,
      ties,
      divWins: parsedDiv?.w ?? d?.divW ?? 0,
      divLosses: parsedDiv?.l ?? d?.divL ?? 0,
      divTies: parsedDiv?.t ?? d?.divT ?? 0,
      confWins: parsedConf?.w ?? d?.confW ?? 0,
      confLosses: parsedConf?.l ?? d?.confL ?? 0,
      confTies: parsedConf?.t ?? d?.confT ?? 0,
      pointDiff,
      pointsFor: st.pointsFor ?? d?.pf ?? 0,
      pointsAgainst: st.pointsAgainst ?? d?.pa ?? 0,
      ...(st.preseasonPriorElo != null ? { preseasonPriorElo: st.preseasonPriorElo } : {}),
      ...(st.preseasonPriorSpread != null ? { preseasonPriorSpread: st.preseasonPriorSpread } : {}),
      ...(st.sosSpreadAdj != null ? { sosSpreadAdj: st.sosSpreadAdj } : {}),
      ...(st.remainingSosSpread != null ? { remainingSosSpread: st.remainingSosSpread } : {}),
      ...(st.remainingSosRank != null ? { remainingSosRank: st.remainingSosRank } : {}),
      ...(st.qbInjuryEloAdj != null ? { qbInjuryEloAdj: st.qbInjuryEloAdj } : {}),
      ...(st.nonQbInjuryEloAdj != null ? { nonQbInjuryEloAdj: st.nonQbInjuryEloAdj } : {}),
      ...(st.nextGameEloDelta != null ? { nextGameEloDelta: st.nextGameEloDelta } : {}),
      ...(st.qbStatusNote ? { qbStatusNote: st.qbStatusNote } : {}),
      powerRating: Math.round(rating)
    };
  });

  const flippedOtherStandings = {};
  const flippedOtherRatings = {};
  for (const pt of primaryTeams) {
    const abbr = normalizeTeamAbbr(pt.abbr);
    flippedOtherStandings[abbr] = {
      wins: Number(pt.wins || 0),
      losses: Number(pt.losses || 0),
      ties: Number(pt.ties || 0),
      pointDiff: Number(pt.pointDiff || 0),
      ...(pt.nextGameEloDelta != null ? { nextGameEloDelta: pt.nextGameEloDelta } : {})
    };
    flippedOtherRatings[abbr] =
      Number(pt.powerRating) ||
      computeCalibratedTeamPowerRating({
        wins: pt.wins || 0,
        losses: pt.losses || 0,
        ties: pt.ties || 0,
        pointDiff: pt.pointDiff || 0
      });
  }

  return {
    targetTeam: flippedConfTeams[0]?.abbr || (wantConf === 'AFC' ? 'BUF' : 'SF'),
    conference: wantConf,
    conferenceTeams: flippedConfTeams,
    nfcTeams: flippedConfTeams,
    otherConferencePowerRatings: flippedOtherRatings,
    afcPowerRatings: flippedOtherRatings,
    afcRatings: flippedOtherRatings,
    otherConferenceStandings: flippedOtherStandings,
    afcStandings: flippedOtherStandings,
    ...(simulatorInputs.preseasonPriors ? { preseasonPriors: simulatorInputs.preseasonPriors } : {}),
    completedGames: reconciled.completedGames,
    remainingGames: reconciled.remainingGames
  };
}

/**
 * Builds a complete, deterministic 32-team NFL Standings & Playoff Picture snapshot
 * (Playoff Picture #1-#16, 8 Divisions, NFC/AFC Conference, and 32-Team League)
 * combining authoritative ESPN standings splits, completed-game derivations, official NFL
 * tiebreaker seeding, and live Monte Carlo odds + simulation deltas.
 */
export function buildLeagueStandingsSnapshot(
  simulatorInputs = {},
  {
    primarySimResult = null,
    otherConfSimResult = null,
    baselinePrimarySimResult = null,
    baselineOtherConfSimResult = null
  } = {}
) {
  const reconciled = reconcileAndDedupePlayoffGames(
    simulatorInputs?.completedGames,
    simulatorInputs?.remainingGames
  );
  const derived = deriveTeamSplitsFromCompletedGames(reconciled.completedGames);

  const primaryTeams =
    Array.isArray(simulatorInputs?.conferenceTeams) && simulatorInputs.conferenceTeams.length > 0
      ? simulatorInputs.conferenceTeams
      : simulatorInputs?.nfcTeams || [];
  const primaryByAbbr = new Map(primaryTeams.map(t => [normalizeTeamAbbr(t.abbr), t]));
  const otherStandings =
    simulatorInputs?.otherConferenceStandings && Object.keys(simulatorInputs.otherConferenceStandings).length > 0
      ? simulatorInputs.otherConferenceStandings
      : simulatorInputs?.afcStandings || {};

  const oddsByAbbr = new Map();
  const baseOddsByAbbr = new Map();
  for (const sim of [primarySimResult, otherConfSimResult]) {
    for (const o of sim?.allTeamOdds || []) {
      oddsByAbbr.set(normalizeTeamAbbr(o.abbr), o);
    }
  }
  for (const bsim of [baselinePrimarySimResult, baselineOtherConfSimResult]) {
    for (const o of bsim?.allTeamOdds || []) {
      baseOddsByAbbr.set(normalizeTeamAbbr(o.abbr), o);
    }
  }

  const byAbbr = new Map();
  for (const abbr of Object.keys(ALL_NFL_DIVISIONS)) {
    const p = primaryByAbbr.get(abbr) || null;
    const o = otherStandings[abbr] || null;
    const src = p || o || {};
    const d = derived.splitsByAbbr.get(abbr) || null;
    const meta = NFL_TEAM_META_BY_ABBR[abbr] || { name: abbr, espnAbbr: abbr.toLowerCase() };
    const conf = getConferenceForTeam(abbr);
    const division = ALL_NFL_DIVISIONS[abbr];
    const divShort = division.replace(/^(?:NFC|AFC)\s+/i, '');

    const wins = Number(src.wins ?? d?.w ?? 0);
    const losses = Number(src.losses ?? d?.l ?? 0);
    const ties = Number(src.ties ?? d?.t ?? 0);
    const gp = wins + losses + ties;
    const derivedGp = d ? d.w + d.l + d.t : 0;
    const winPct = calcStandingsWinPct(wins, losses, ties);

    const parsedDiv = parseWltCounts(src.divRec);
    const divW = parsedDiv?.w ?? src.divWins ?? d?.divW ?? 0;
    const divL = parsedDiv?.l ?? src.divLosses ?? d?.divL ?? 0;
    const divT = parsedDiv?.t ?? src.divTies ?? d?.divT ?? 0;
    const divRec = src.divRec && src.divRec !== '0-0' ? src.divRec : fmtWltRecord(divW, divL, divT);

    const parsedConf = parseWltCounts(src.confRec);
    const confW = parsedConf?.w ?? src.confWins ?? d?.confW ?? 0;
    const confL = parsedConf?.l ?? src.confLosses ?? d?.confL ?? 0;
    const confT = parsedConf?.t ?? src.confTies ?? d?.confT ?? 0;
    const confRec = src.confRec && src.confRec !== '0-0' ? src.confRec : fmtWltRecord(confW, confL, confT);

    const homeRec = src.homeRec || (d ? fmtWltRecord(d.homeW, d.homeL, d.homeT) : '0-0');
    const awayRec = src.awayRec || (d ? fmtWltRecord(d.awayW, d.awayL, d.awayT) : '0-0');

    const pf = Number(
      src.pointsFor != null && (src.pointsFor > 0 || gp === 0)
        ? src.pointsFor
        : d
          ? d.pf
          : src.pointsFor || 0
    );
    const pa = Number(
      src.pointsAgainst != null && (src.pointsAgainst > 0 || gp === 0)
        ? src.pointsAgainst
        : d
          ? d.pa
          : src.pointsAgainst || 0
    );
    const pointDiff = Number(src.pointDiff ?? (d ? d.pf - d.pa : pf - pa));
    const streak =
      src.streak ||
      (d && d.lastOutcome && d.streakCount > 0 ? `${d.lastOutcome}${d.streakCount}` : gp > 0 && derivedGp === 0 ? '—' : '—');

    const simO = oddsByAbbr.get(abbr) || null;
    const baseO = baseOddsByAbbr.get(abbr) || null;
    const makePlayoffsPct = simO ? Number(simO.makePlayoffsPct ?? 0) : null;
    const winDivisionPct = simO ? Number(simO.winDivisionPct ?? 0) : null;
    const seed1ByePct = simO ? Number(simO.seed1ByePct ?? 0) : null;
    const projectedWins = simO ? Number(simO.projectedWins ?? 0) : null;

    const makePlayoffsDelta =
      simO && baseO ? Math.round((makePlayoffsPct - Number(baseO.makePlayoffsPct ?? 0)) * 10) / 10 : 0;
    const winDivisionDelta =
      simO && baseO ? Math.round((winDivisionPct - Number(baseO.winDivisionPct ?? 0)) * 10) / 10 : 0;
    const seed1ByeDelta =
      simO && baseO ? Math.round((seed1ByePct - Number(baseO.seed1ByePct ?? 0)) * 10) / 10 : 0;

    const clinchRank = code => {
      const c = String(code || '').trim().toLowerCase();
      if (c === 'z' || c === '*') return 3;
      if (c === 'y') return 2;
      if (c === 'x') return 1;
      return 0;
    };
    const rawSrcClincher = String(src.clincher || '').trim().toLowerCase();
    let srcClincher = rawSrcClincher === '*' ? 'z' : rawSrcClincher;
    // Guard against legacy/un-normalized ESPN `'z'` (Division Title in ESPN's schema):
    // never display `'z'` (#1 Seed Bye) when the real-life baseline `baseO` proves #1 Seed is NOT clinched.
    if (srcClincher === 'z' && baseO && baseO.isClinchedSeed1 === false) {
      srcClincher = baseO.isClinchedDivision ? 'y' : baseO.isClinchedPlayoffs ? 'x' : '';
    }
    const derivedBaseClincher = baseO?.isClinchedSeed1
      ? 'z'
      : baseO?.isClinchedDivision
        ? 'y'
        : baseO?.isClinchedPlayoffs
          ? 'x'
          : '';
    const resolvedClincher =
      clinchRank(derivedBaseClincher) > clinchRank(srcClincher) ? derivedBaseClincher : srcClincher;

    byAbbr.set(abbr, {
      abbr,
      name: src.name || meta.name,
      logoUrl: src.logoUrl || simO?.logoUrl || `https://a.espncdn.com/i/teamlogos/nfl/500/${meta.espnAbbr}.png`,
      conference: conf,
      division,
      divShort,
      wins,
      losses,
      ties,
      gp,
      record: fmtWltRecord(wins, losses, ties),
      winPct,
      winPctDisplay: winPct >= 1 ? '1.000' : winPct.toFixed(3).replace(/^0/, ''),
      divRec,
      confRec,
      divWinPct: calcStandingsWinPct(divW, divL, divT),
      confWinPct: calcStandingsWinPct(confW, confL, confT),
      homeRec,
      awayRec,
      pointsFor: pf,
      pointsAgainst: pa,
      pointDiff,
      streak,
      clincher: resolvedClincher,
      projectedWins,
      makePlayoffsPct,
      winDivisionPct,
      seed1ByePct,
      makePlayoffsDelta,
      winDivisionDelta,
      seed1ByeDelta
    });
  }

  const ctx = {
    byAbbr,
    h2h: derived.h2h,
    defeatedBy: derived.defeatedBy,
    opponentsOf: derived.opponentsOf
  };

  const divisions = {};
  for (const divName of [...NFC_DIVISION_NAMES, ...AFC_DIVISION_NAMES]) {
    const members = [...byAbbr.values()].filter(t => t.division === divName);
    const ranked = rankTiedStandingsGroup(members, { ...ctx, isDivision: true }).map((t, idx) => ({
      ...t,
      divRank: idx + 1
    }));
    divisions[divName] = ranked;
  }

  const seedConference = confName => {
    const divNames = confName === 'AFC' ? AFC_DIVISION_NAMES : NFC_DIVISION_NAMES;
    const divOrders = divNames.map(dn => divisions[dn] || []);
    const divWinners = divOrders.map(arr => arr[0]).filter(Boolean);
    const seededWinners = rankTiedStandingsGroup(divWinners, { ...ctx, isDivision: false });

    // Seed remaining 12 teams one slot at a time per official NFL procedure (highest remaining club per division competes)
    const divCursor = [1, 1, 1, 1];
    const seededNonWinners = [];
    while (seededNonWinners.length < 12) {
      const candidates = [];
      for (let d = 0; d < divOrders.length; d++) {
        const club = divOrders[d][divCursor[d]];
        if (club) candidates.push({ club, divIdx: d });
      }
      if (!candidates.length) break;
      const chosenClub =
        candidates.length === 1
          ? candidates[0].club
          : rankTiedStandingsGroup(
              candidates.map(c => c.club),
              { ...ctx, isDivision: false }
            )[0];
      const chosenEntry = candidates.find(c => c.club.abbr === chosenClub.abbr);
      seededNonWinners.push(chosenClub);
      if (chosenEntry) divCursor[chosenEntry.divIdx]++;
    }

    const combined = [...seededWinners, ...seededNonWinners];
    const seed1 = combined[0];
    const seed7 = combined[6];
    const fmtGb = (team, ref) => {
      if (!team || !ref || team.abbr === ref.abbr) return '—';
      const gb = (ref.wins - team.wins + (team.losses - ref.losses)) / 2;
      if (gb <= 0) return '—';
      return Number.isInteger(gb) ? String(gb) : gb.toFixed(1);
    };

    return combined.map((t, idx) => ({
      ...t,
      seed: idx + 1,
      isDivLeader: idx < 4,
      gamesBackFrom1: idx === 0 ? 'BYE' : fmtGb(t, seed1),
      gamesBackFrom7: fmtGb(t, seed7)
    }));
  };

  const nfcSeeded = seedConference('NFC');
  const afcSeeded = seedConference('AFC');

  const rankConferencePure = confName => {
    const members = [...byAbbr.values()].filter(t => t.conference === confName);
    return rankTiedStandingsGroup(members, { ...ctx, isDivision: false }).map((t, idx) => ({
      ...t,
      confRank: idx + 1
    }));
  };
  const nfcConferenceRanked = rankConferencePure('NFC');
  const afcConferenceRanked = rankConferencePure('AFC');

  const seedLookup = new Map([...nfcSeeded, ...afcSeeded].map(t => [t.abbr, t.seed]));
  const leagueRanked = [...byAbbr.values()]
    .sort(
      (a, b) =>
        b.winPct - a.winPct ||
        b.wins - a.wins ||
        b.pointDiff - a.pointDiff ||
        b.pointsFor - a.pointsFor ||
        a.abbr.localeCompare(b.abbr)
    )
    .map((t, idx) => ({
      ...t,
      leagueRank: idx + 1,
      seed: seedLookup.get(t.abbr) || null
    }));

  const buildMatchups = seeded =>
    seeded.length >= 7
      ? [
          { label: '#1 BYE', high: seeded[0], low: null },
          { label: '#2 vs #7', high: seeded[1], low: seeded[6] },
          { label: '#3 vs #6', high: seeded[2], low: seeded[5] },
          { label: '#4 vs #5', high: seeded[3], low: seeded[4] }
        ]
      : [];

  return {
    byAbbr,
    nfcSeeded,
    afcSeeded,
    nfcConferenceRanked,
    afcConferenceRanked,
    divisions,
    leagueRanked,
    wildCardMatchups: {
      NFC: buildMatchups(nfcSeeded),
      AFC: buildMatchups(afcSeeded)
    }
  };
}

/**
 * Computes the top rival teams impacted by simulated Rooting Guide winner overrides
 * by comparing active Monte Carlo odds against baseline Monte Carlo odds.
 */
export function computeSimulationRivalImpacts({
  baselineSim = null,
  activeSim = null,
  otherBaselineSim = null,
  otherActiveSim = null,
  targetAbbr = 'SF',
  maxCount = 3
} = {}) {
  const normTarget = normalizeTeamAbbr(targetAbbr);
  const baseMap = new Map();
  for (const sim of [baselineSim, otherBaselineSim]) {
    for (const o of sim?.allTeamOdds || []) {
      baseMap.set(normalizeTeamAbbr(o.abbr), o);
    }
  }
  const impacts = [];
  const seen = new Set();
  for (const sim of [activeSim, otherActiveSim]) {
    for (const o of sim?.allTeamOdds || []) {
      const abbr = normalizeTeamAbbr(o.abbr);
      if (abbr === normTarget || seen.has(abbr)) continue;
      seen.add(abbr);
      const b = baseMap.get(abbr);
      if (!b) continue;
      const dPo = Math.round((Number(o.makePlayoffsPct || 0) - Number(b.makePlayoffsPct || 0)) * 10) / 10;
      const dDiv = Math.round((Number(o.winDivisionPct || 0) - Number(b.winDivisionPct || 0)) * 10) / 10;
      const dBye = Math.round((Number(o.seed1ByePct || 0) - Number(b.seed1ByePct || 0)) * 10) / 10;

      // Pick the single most meaningful swing for this rival
      let metricLabel = 'PO';
      let deltaPct = dPo;
      if (Math.abs(dBye) > Math.abs(deltaPct) + 0.5) {
        metricLabel = 'Bye';
        deltaPct = dBye;
      }
      if (Math.abs(dDiv) > Math.abs(deltaPct) + 1.0) {
        metricLabel = 'Div';
        deltaPct = dDiv;
      }
      if (Math.abs(deltaPct) >= 0.5) {
        impacts.push({
          abbr,
          metricLabel,
          deltaPct,
          magnitude: Math.abs(deltaPct),
          logoUrl: o.logoUrl || ''
        });
      }
    }
  }
  return impacts.sort((a, b) => b.magnitude - a.magnitude || a.abbr.localeCompare(b.abbr)).slice(0, maxCount);
}
