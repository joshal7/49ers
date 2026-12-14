/**
 * Deterministic NFL Schedule, Standings & Official Section 16 Tiebreaker Analysis Engine
 *
 * Shared across all 32 NFL clubs (`49ers.joshal.com` .. `vikings.joshal.com` + `nfl.joshal.com`).
 * Runs 100% synchronously in <2ms on `appData.seasonal.playoffPicture.simulatorInputs` to inject
 * exact, zero-hallucination schedules (Wk 1–18), conference standings, Head-to-Head, Division,
 * Conference, Common Games (min 4 for conference/wild-card), Strength of Victory (SOV), and
 * Strength of Schedule (SOS) — including exact conditional current-week & win-out scenarios —
 * directly into On-Demand AI Analysis prompts.
 */

import { ALL_NFL_TEAMS, getActiveTeamConfig, resolveTeamConfig } from '../config/teamRegistry.js';
import {
  ALL_NFL_DIVISIONS,
  HOME_FIELD_ELO_ADV,
  getConferenceForTeam,
  normalizeTeamAbbr,
  reconcileAndDedupePlayoffGames
} from './playoffMonteCarlo.js';

const EXTRA_TEAM_ALIASES = {
  SF: ['niners', 'niner', 'san fran', '49ers'],
  TB: ['bucs', 'buccaneers', 'tampa bay', 'tampa'],
  NE: ['pats', 'patriots', 'new england'],
  JAX: ['jags', 'jaguars', 'jacksonville'],
  MIA: ['phins', 'fins', 'dolphins', 'miami'],
  MIN: ['vikes', 'vikings', 'minnesota'],
  LAC: ['chargers'],
  ARI: ['cardinals', 'arizona'],
  GB: ['packers', 'green bay'],
  KC: ['chiefs', 'kansas city'],
  NO: ['saints', 'new orleans', 'nola'],
  LV: ['raiders', 'las vegas'],
  WAS: ['commanders', 'washington'],
  PHI: ['eagles', 'philly', 'philadelphia'],
  CHI: ['bears', 'chicago'],
  DET: ['lions', 'detroit'],
  DAL: ['cowboys', 'dallas'],
  NYG: ['giants'],
  NYJ: ['jets'],
  LAR: ['rams'],
  SEA: ['seahawks', 'hawks', 'seattle'],
  ATL: ['falcons', 'atlanta'],
  CAR: ['panthers', 'carolina'],
  BUF: ['bills', 'buffalo'],
  BAL: ['ravens', 'baltimore'],
  CIN: ['bengals', 'cincinnati', 'cincy'],
  CLE: ['browns', 'cleveland'],
  PIT: ['steelers', 'pittsburgh', 'pitt'],
  HOU: ['texans', 'houston'],
  IND: ['colts', 'indianapolis', 'indy'],
  TEN: ['titans', 'tennessee'],
  DEN: ['broncos', 'denver']
};

// Context-guarded short nicknames that collide with common phrases ("wild cards", "vegas spread", "middle of the pack", "nuts and bolts")
const CONTEXT_GUARDED_ALIAS_RES = {
  ARI: /(?<!wild\s)(?<!credit\s)(?<!yellow\s)(?<!red\s)\bcards\b/i,
  LV: /\bvegas\b(?!\s*(?:spread|line|odds|total|over|under|favors?|favorite|books?|market))/i,
  GB: /(?<!of\s+the\s)(?<!in\s+the\s)\bpack\b(?!\s+(?:of|it|in|up|the\s+box))/i,
  LAC: /(?<!nuts\s+and\s)\bbolts\b/i
};

// Strictly uppercase-only 2-3 letter codes that collide with common English words when lowercase
const UPPERCASE_ONLY_ABBRS = new Set(['NO', 'LA', 'IN', 'CAR', 'WAS', 'TEN', 'MIN', 'DEN', 'NE']);
// Unambiguous abbreviations safe to match case-insensitively (e.g. "sf vs det tiebreaker", "kc", "lar")
const CASE_INSENSITIVE_ABBR_ALIASES = {
  SF: ['sf'],
  KC: ['kc'],
  GB: ['gb'],
  TB: ['tb'],
  LV: ['lv', 'lvr'],
  DET: ['det'],
  PHI: ['phi'],
  BUF: ['buf'],
  BAL: ['bal'],
  CIN: ['cin'],
  CLE: ['cle'],
  PIT: ['pit'],
  HOU: ['hou'],
  IND: ['ind'],
  JAX: ['jax', 'jac'],
  NYG: ['nyg'],
  NYJ: ['nyj'],
  LAR: ['lar'],
  LAC: ['lac'],
  SEA: ['sea'],
  CHI: ['chi'],
  DAL: ['dal'],
  MIA: ['mia'],
  ATL: ['atl'],
  ARI: ['ari'],
  WAS: ['wsh']
};

const TEAM_MATCH_SPECS = (ALL_NFL_TEAMS || []).map(team => {
  const esc = s => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const nick = String(team.nickname || '').toLowerCase();
  const full = String(team.fullName || '').toLowerCase();
  const aliases = [...(EXTRA_TEAM_ALIASES[team.abbr] || []), ...(CASE_INSENSITIVE_ABBR_ALIASES[team.abbr] || [])];
  const lowerTerms = Array.from(new Set([full, nick, ...aliases].filter(Boolean)));
  const lowerRe = lowerTerms.length > 0 ? new RegExp(`\\b(?:${lowerTerms.map(esc).join('|')})\\b`, 'i') : null;
  const upperAbbrRe =
    team.abbr === 'NO'
      ? /(?:^|[^A-Za-z])NO(?![.\s]*(?:WAY|CHANCE|DOUBT|ONE|MORE|LONGER|MATTER|PROBLEM|IDEA|NEED|SHOT|SIGN|TIMETABLE|RETURN|UPDATE)\b)(?:$|[^A-Za-z.])/
      : new RegExp(`(?:^|[^A-Za-z])${esc(team.abbr)}(?:$|[^A-Za-z])`);
  const guardedRe = CONTEXT_GUARDED_ALIAS_RES[team.abbr] || null;
  return {
    abbr: team.abbr,
    lowerRe,
    upperAbbrRe,
    guardedRe
  };
});

/**
 * Extracts all NFL team abbreviations explicitly referenced in a user's question,
 * ordered by earliest mention in the prompt (keeping `activeTeamInput` first when mentioned).
 */
export function extractMentionedTeamsFromQuestion(question = '', activeTeamInput = null) {
  const q = String(question || '').trim();
  if (!q) return [];
  const activeAbbr = activeTeamInput ? resolveTeamConfig(activeTeamInput).abbr : null;
  const hits = [];
  for (const spec of TEAM_MATCH_SPECS) {
    let bestIdx = Infinity;
    const mLower = spec.lowerRe?.exec(q);
    if (mLower && mLower.index < bestIdx) bestIdx = mLower.index;
    const mGuarded = spec.guardedRe?.exec(q);
    if (mGuarded && mGuarded.index < bestIdx) bestIdx = mGuarded.index;
    if (UPPERCASE_ONLY_ABBRS.has(spec.abbr)) {
      const mUpper = spec.upperAbbrRe.exec(q);
      if (mUpper && mUpper.index < bestIdx) bestIdx = mUpper.index;
    }
    if (bestIdx < Infinity) {
      hits.push({ abbr: spec.abbr, idx: bestIdx });
    }
  }
  hits.sort((a, b) => a.idx - b.idx);
  const found = hits.map(h => h.abbr);
  // Keep mentioned non-active teams in prompt order, preserving activeAbbr first if present
  if (activeAbbr && found.includes(activeAbbr)) {
    return [activeAbbr, ...found.filter(a => a !== activeAbbr)];
  }
  return found;
}

/**
 * Classifies an interactive AI Analysis question into structured domain intents so
 * context injection, system prompt guidance, and search routing stay surgical and lean.
 */
export function classifyAnalysisQuestionIntent(rawQuestion = '', appData = null) {
  const q = String(rawQuestion || '').trim();
  const qLower = q.toLowerCase();
  const activeTeam = resolveTeamConfig(
    appData?.meta?.teamAbbr || appData?.meta?.teamSlug || getActiveTeamConfig()
  );
  const oppAbbr = normalizeTeamAbbr(appData?.scheduleMatchup?.upcomingMatchup?.oppAbbr || '');
  const oppNameLower = String(appData?.scheduleMatchup?.upcomingMatchup?.oppName || '').toLowerCase();

  const mentionedTeams = extractMentionedTeamsFromQuestion(q, activeTeam);
  const externalTeams = mentionedTeams.filter(ab => ab !== activeTeam.abbr);
  const nonUpcomingExternalTeams = externalTeams.filter(ab => !oppAbbr || ab !== oppAbbr);

  const isPlayoffOrTiebreaker =
    /\b(playoffs?|postseason|seed(?:ing|s)?|first[-\s]?round\s+bye|bye\s+(?:week\s+)?tie|tie[-\s]?break(?:er|ers|ing)?|clinch(?:es|ed|ing)?|eliminat(?:e|ed|ion)|magic\s+number|win\s+out|lose\s+out|standings?|wild\s*card|monte\s*carlo|rooting\s+guide|strength\s+of\s+(?:victory|schedule)|sov|sos|common\s+(?:games?|opponents?)|head[-\s]?to[-\s]?head|h2h|division\s+(?:title|crown|race|lead)|conference\s+(?:record|race|lead)|top\s+seed|number\s+one\s+seed|home[-\s]?field\s+advantage)\b/i.test(
      qLower
    ) || /(?:^|[\s(])#\s*[1-7]\s*seed\b/i.test(qLower);

  const isSchedule =
    /\b(schedule|remaining\s+games?|upcoming\s+games?|rest\s+of\s+(?:the\s+)?season|who\s+(?:do|does)\s+.+\s+play|week\s+\d+|after\s+this\s+week|rematch|beat\s+(?:the|each\s+other)|played\s+(?:the|each\s+other))\b/i.test(
      qLower
    );

  const isCapOrContract =
    /\b(salary\s*cap|cap\s+(?:space|hit|savings|number|math|flexibility|situation|table)|contracts?|restructur(?:e|ing)|rollover|article\s*13|dead\s*(?:money|cap)|overthecap|otc|contract\s+extension|extension(?!\s+of\s+the\s+(?:drive|play))|extend(?!\s+(?:the\s+(?:drive|lead|play|streak)|their\s+(?:lead|streak)))|(?<!short\s)cut(?!\s*(?:down|back|block|the\s+lead|into|out\s+the))|waive|release|void\s+years?|prorat(?:e|ed|ion)|free\s+agen(?:t|cy)|afford(?:able|ing)?|pay\s+him|re-?sign)\b/i.test(
      qLower
    );

  const isTrade =
    /\b(trade(?:s|d|ing)?|deadline|seller|buyer|target(?:s)?|acquir(?:e|ed|ing)|rental|compensation|draft\s+capital)\b/i.test(
      qLower
    );

  const isDraft =
    /\b(nfl\s+draft|2027\s+picks?|draft\s+(?:picks?|capital|order|board|class|needs?|recap)|prospects?|combine|tankathon|mock\s+draft|big\s+board|first[-\s]?round\s+pick|day[-\s]?[123]\s+pick)\b/i.test(
      qLower
    );

  const isHealth =
    /\b(injur(?:y|ies|ed)|health|ir\b|injured\s+reserve|practice(?:\s+report|\s+schedule)?|full\s+participants?|load\s+management|rest(?:ing)?\s+(?:day|days|player|players|veterans?)|vet(?:eran)?\s+rest|tapering|ramping|soft[-\s]?tissue|questionable|doubtful|ruled\s+out|inactive|active\s+status|return\s+timeline|21[-\s]?day|acl|mcl|pcl|hamstring|ankle|knee|shoulder|concussion|achilles|surgery|play\s+(?:odds|likelihood|status)|gtd)\b/i.test(
      qLower
    );

  const isHistoricalOrTrivia =
    /\b(jerseys?|uniforms?|helmets?|color\s+rush|throwbacks?|rivalries|wearing|wore|all[-\s]?black|all[-\s]?white|alternate\s+(?:jersey|uniform|helmet)|all[-\s]?time|franchise\s+(?:record|history|leader)|team\s+history|super\s+bowls?(?:\s+[ivxlcdm]+|\s+\d+)?|hall\s+of\s+fame|ring\s+of\s+honor|ever\s+(?:won|played|worn|beaten)|since\s+(?:19|20)\d\d|(?:19\d\d|20[01]\d|202[0-5])|primetime\s+record|monday\s+night\s+record|sunday\s+night\s+record|thursday\s+night\s+record|overtime\s+record|record\s+(?:when|wearing|in\s+(?:black|white|red|gold|blue|green|purple|orange|yellow|teal|silver|color\s+rush|throwback|primetime|overtime|domes?|cold|rain|snow|monday|thursday|sunday)|on\s+(?:grass|turf|monday|thursday|sunday)|since\s+(?:19|20)\d\d|under\s+[a-z]+))\b/i.test(
      qLower
    );

  const isHistoricalOrLeagueWide =
    isHistoricalOrTrivia ||
    /\b(historical(?:ly)?|longer[-\s]?term|around\s+the\s+league|other\s+teams?|league[-\s]?wide|across\s+the\s+nfl|sports\s+science|stud(?:y|ies)|correlat(?:e|ed|es|ion)|past\s+\d+\s+years?|over\s+the\s+(?:last|past)\s+\d+|adjusted\s+games\s+lost|agl\b)\b/i.test(
      qLower
    );

  const oppMascotToken = oppNameLower ? oppNameLower.split(' ').slice(-1)[0] : '';
  const isMatchup =
    /\b(matchup|game\s*plan|scouting\s+breakdown|preview|keys\s+to\s+(?:victory|win|beat)|upset\s+script|spread|vegas|betting|over\/?under|line\s+movement|paths?\s+to\s+win|favored|underdog|moneyline)\b/i.test(
      qLower
    ) ||
    Boolean(
      oppAbbr &&
        (mentionedTeams.includes(oppAbbr) ||
          (oppMascotToken &&
            new RegExp(`\\b${oppMascotToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(qLower)))
    );

  const isRosterOrFilm =
    /\b(roster|depth\s+chart|starter|starting|backup|rotation|snap\s*share|target\s*share|epa|cpoe|ryoe|all[-\s]?22|film|tape|scheme|coverage\s+shell|wide[-\s]?9|pass\s*rush|secondary|offense|defense|special\s+teams|unit\s+(?:rank|edge)|power\s+rankings?|stats?|rankings?|quarterback|qb|receiver|wr|running\s+back|rb|tight\s+end|te|o[-\s]?line|offensive\s+line|d[-\s]?line|defensive\s+line|linebacker|lb|cornerback|cb|safety|kicker|punter|coach|shanahan|coordinator|play[-\s]?calling|zone\s+run|gap\s+scheme|man\s+coverage|cover\s*[0-6]|blitz|stunt|red\s*zone|third\s*down|play[-\s]?action|rpo|pre[-\s]?snap\s+motion|pass\s*pro(?:tection)?)\b/i.test(
      qLower
    );

  const isRecencyOrBreaking =
    /\b(latest|today|tonight|yesterday|breaking|just\s+happened|rumors?|reported|reports?|press\s+conference|presser|interview|quote|signed|signing|waived|waiver|claimed|suspension|suspended|arrest|fine|hearing|weather|forecast|referee|officiating|announcer|tv\s+broadcast|recap|box\s*score|post-?game|final\s+score|last\s+game|last\s+week|sunday(?:'s)?\s+game|monday(?:'s)?\s+game|thursday(?:'s)?\s+game|what\s+happened|who\s+won|did\s+they\s+win)\b/i.test(
      qLower
    );

  const isPurePlayoffOrScheduleMath =
    (isPlayoffOrTiebreaker || isSchedule) &&
    !isRecencyOrBreaking &&
    !isCapOrContract &&
    !isTrade &&
    !isDraft &&
    !isHealth &&
    !isRosterOrFilm &&
    !/\b(matchup|game\s*plan|scouting|preview|compare|comparison|better\s+team|power\s+rank|keys\s+to)\b/i.test(qLower);

  return {
    activeTeam,
    mentionedTeams,
    externalTeams,
    nonUpcomingExternalTeams,
    isPlayoffOrTiebreaker,
    isSchedule,
    isCapOrContract,
    isTrade,
    isDraft,
    isHealth,
    isHistoricalOrTrivia,
    isHistoricalOrLeagueWide,
    isMatchup,
    isRosterOrFilm,
    isRecencyOrBreaking,
    isPurePlayoffOrScheduleMath
  };
}

/**
 * Checks whether `appData` has authoritative league-wide completed & remaining 2026 game schedules
 * covering the active team and all specified teams (so schedule/tiebreaker math is 100% deterministic locally).
 */
export function hasAuthoritativeLeagueScheduleData(appData = null, requiredTeamAbbrs = []) {
  const simInputs = appData?.seasonal?.playoffPicture?.simulatorInputs;
  if (!simInputs || typeof simInputs !== 'object') return false;
  const completed = Array.isArray(simInputs.completedGames) ? simInputs.completedGames : [];
  const remaining = Array.isArray(simInputs.remainingGames) ? simInputs.remainingGames : [];
  if (completed.length === 0 && remaining.length === 0) return false;

  const seenTeams = new Set();
  for (const g of [...completed, ...remaining]) {
    if (g?.home) seenTeams.add(normalizeTeamAbbr(g.home));
    if (g?.away) seenTeams.add(normalizeTeamAbbr(g.away));
  }
  const activeAbbr = normalizeTeamAbbr(appData?.meta?.teamAbbr || getActiveTeamConfig().abbr);
  const mustHave = [activeAbbr, ...(requiredTeamAbbrs || []).map(normalizeTeamAbbr)].filter(Boolean);
  return mustHave.every(ab => seenTeams.has(ab));
}

function fmtWlt(w, l, t = 0) {
  return t > 0 ? `${w}-${l}-${t}` : `${w}-${l}`;
}

function calcWinPct(w, l, t = 0) {
  const gp = w + l + t;
  if (gp <= 0) return 0;
  return (w + 0.5 * t) / gp;
}

function fmtPct(p) {
  if (!Number.isFinite(p)) return '.000';
  return p >= 1 ? '1.000' : p.toFixed(3).replace(/^0/, '');
}

function buildTeamStatsFromGames(games = []) {
  const byTeam = new Map();
  const ensure = ab => {
    const k = normalizeTeamAbbr(ab);
    if (!byTeam.has(k)) {
      byTeam.set(k, {
        abbr: k,
        conf: getConferenceForTeam(k),
        div: ALL_NFL_DIVISIONS[k] || '',
        w: 0,
        l: 0,
        t: 0,
        divW: 0,
        divL: 0,
        divT: 0,
        confW: 0,
        confL: 0,
        confT: 0,
        pf: 0,
        pa: 0,
        beaten: [],
        opps: [],
        vsOpp: new Map(),
        gameLog: []
      });
    }
    return byTeam.get(k);
  };

  const sorted = [...games].sort((a, b) => Number(a.week || 0) - Number(b.week || 0));
  for (const g of sorted) {
    if (!g || g.home == null || g.away == null) continue;
    const hs = Number(g.homeScore);
    const as = Number(g.awayScore);
    if (!Number.isFinite(hs) || !Number.isFinite(as)) continue;

    const h = ensure(g.home);
    const a = ensure(g.away);
    const sameConf = h.conf === a.conf;
    const sameDiv = h.div && h.div === a.div;

    h.opps.push(a.abbr);
    a.opps.push(h.abbr);
    h.pf += hs;
    h.pa += as;
    a.pf += as;
    a.pa += hs;

    const hRes = hs > as ? 'W' : hs < as ? 'L' : 'T';
    const aRes = as > hs ? 'W' : as < hs ? 'L' : 'T';

    if (hRes === 'W') {
      h.w++;
      a.l++;
      h.beaten.push(a.abbr);
      if (sameConf) { h.confW++; a.confL++; }
      if (sameDiv) { h.divW++; a.divL++; }
    } else if (aRes === 'W') {
      a.w++;
      h.l++;
      a.beaten.push(h.abbr);
      if (sameConf) { a.confW++; h.confL++; }
      if (sameDiv) { a.divW++; h.divL++; }
    } else {
      h.t++;
      a.t++;
      if (sameConf) { h.confT++; a.confT++; }
      if (sameDiv) { h.divT++; a.divT++; }
    }

    if (!h.vsOpp.has(a.abbr)) h.vsOpp.set(a.abbr, []);
    if (!a.vsOpp.has(h.abbr)) a.vsOpp.set(h.abbr, []);
    h.vsOpp.get(a.abbr).push({ week: g.week, res: hRes, myScore: hs, oppScore: as, isHome: true });
    a.vsOpp.get(h.abbr).push({ week: g.week, res: aRes, myScore: as, oppScore: hs, isHome: false });

    h.gameLog.push({ week: g.week, opp: a.abbr, isHome: true, res: hRes, myScore: hs, oppScore: as });
    a.gameLog.push({ week: g.week, opp: h.abbr, isHome: false, res: aRes, myScore: as, oppScore: hs });
  }

  return byTeam;
}

function buildExpectedFinalWinPctByTeam(games = [], remainingGames = [], eloMap = new Map()) {
  const stats = buildTeamStatsFromGames(games);
  const expWins = new Map();
  const expGames = new Map();
  for (const [ab, st] of stats.entries()) {
    expWins.set(ab, st.w + 0.5 * st.t);
    expGames.set(ab, st.w + st.l + st.t);
  }
  const playedKeys = new Set(
    games.map(g => `${g.week}:${[normalizeTeamAbbr(g.home), normalizeTeamAbbr(g.away)].sort().join('_')}`)
  );
  for (const g of remainingGames) {
    const home = normalizeTeamAbbr(g.home);
    const away = normalizeTeamAbbr(g.away);
    const key = `${g.week}:${[home, away].sort().join('_')}`;
    if (playedKeys.has(key)) continue;
    const hElo = Number(eloMap.get(home) ?? 1500) + (g.neutral ? 0 : HOME_FIELD_ELO_ADV);
    const aElo = Number(eloMap.get(away) ?? 1500);
    const pHome = 1 / (1 + Math.pow(10, -(hElo - aElo) / 400));
    expWins.set(home, (expWins.get(home) || 0) + pHome);
    expGames.set(home, (expGames.get(home) || 0) + 1);
    expWins.set(away, (expWins.get(away) || 0) + (1 - pHome));
    expGames.set(away, (expGames.get(away) || 0) + 1);
  }
  const out = new Map();
  for (const [ab, gp] of expGames.entries()) {
    out.set(ab, gp > 0 ? (expWins.get(ab) || 0) / gp : 0.5);
  }
  return out;
}

/**
 * Computes an exact NFL Section 16 two-team tiebreaker breakdown between `teamA` and `teamB`
 * over a given set of games (completed + any hypothetical scenario games).
 */
export function evaluateExactTwoTeamTiebreaker(
  teamA,
  teamB,
  games = [],
  { remainingGames = [], eloMap = null } = {}
) {
  const aAbbr = normalizeTeamAbbr(teamA);
  const bAbbr = normalizeTeamAbbr(teamB);
  const byTeam = buildTeamStatsFromGames(games);
  const stA = byTeam.get(aAbbr);
  const stB = byTeam.get(bAbbr);
  if (!stA || !stB) return null;

  const sameDiv = Boolean(stA.div && stA.div === stB.div);
  const sameConf = stA.conf === stB.conf;

  const aPct = calcWinPct(stA.w, stA.l, stA.t);
  const bPct = calcWinPct(stB.w, stB.l, stB.t);

  // 1. Head-to-Head
  const h2hA = stA.vsOpp.get(bAbbr) || [];
  let h2hW = 0, h2hL = 0, h2hT = 0;
  for (const x of h2hA) {
    if (x.res === 'W') h2hW++;
    else if (x.res === 'L') h2hL++;
    else h2hT++;
  }
  const h2hPlayed = h2hA.length;
  const h2hWinner = h2hPlayed > 0 && h2hW !== h2hL ? (h2hW > h2hL ? aAbbr : bAbbr) : null;

  // 2. Division Record (for same-division ties)
  const divPctA = calcWinPct(stA.divW, stA.divL, stA.divT);
  const divPctB = calcWinPct(stB.divW, stB.divL, stB.divT);
  const divWinner = sameDiv && Math.abs(divPctA - divPctB) > 1e-9 ? (divPctA > divPctB ? aAbbr : bAbbr) : null;

  // 3. Conference Record
  const confPctA = calcWinPct(stA.confW, stA.confL, stA.confT);
  const confPctB = calcWinPct(stB.confW, stB.confL, stB.confT);
  const confWinner = sameConf && Math.abs(confPctA - confPctB) > 1e-9 ? (confPctA > confPctB ? aAbbr : bAbbr) : null;

  // 4. Common Games (min 4 games required for non-division / conference / wild-card ties)
  const commonOpps = [...stA.vsOpp.keys()].filter(opp => stB.vsOpp.has(opp));
  let comAW = 0, comAL = 0, comAT = 0, comBW = 0, comBL = 0, comBT = 0;
  for (const opp of commonOpps) {
    for (const x of stA.vsOpp.get(opp) || []) {
      if (x.res === 'W') comAW++;
      else if (x.res === 'L') comAL++;
      else comAT++;
    }
    for (const x of stB.vsOpp.get(opp) || []) {
      if (x.res === 'W') comBW++;
      else if (x.res === 'L') comBL++;
      else comBT++;
    }
  }
  const comGamesA = comAW + comAL + comAT;
  const comGamesB = comBW + comBL + comBT;
  const commonEligible = sameDiv ? commonOpps.length > 0 : comGamesA >= 4 && comGamesB >= 4;
  const comPctA = calcWinPct(comAW, comAL, comAT);
  const comPctB = calcWinPct(comBW, comBL, comBT);
  const commonWinner =
    commonEligible && Math.abs(comPctA - comPctB) > 1e-9 ? (comPctA > comPctB ? aAbbr : bAbbr) : null;

  // 5. Strength of Victory (SOV) — sum of opponent wins / sum of opponent total games (official NFL formula)
  const calcAggregateOppPct = oppList => {
    let sumW = 0;
    let sumG = 0;
    for (const opp of oppList) {
      const o = byTeam.get(opp);
      if (!o) continue;
      sumW += o.w + 0.5 * o.t;
      sumG += o.w + o.l + o.t;
    }
    return { pct: sumG > 0 ? sumW / sumG : 0, sumW, sumG };
  };
  const sovA = calcAggregateOppPct(stA.beaten);
  const sovB = calcAggregateOppPct(stB.beaten);
  const sovWinner = Math.abs(sovA.pct - sovB.pct) > 1e-9 ? (sovA.pct > sovB.pct ? aAbbr : bAbbr) : null;

  // 6. Strength of Schedule (SOS)
  const sosA = calcAggregateOppPct(stA.opps);
  const sosB = calcAggregateOppPct(stB.opps);
  const sosWinner = Math.abs(sosA.pct - sosB.pct) > 1e-9 ? (sosA.pct > sosB.pct ? aAbbr : bAbbr) : null;

  // Optional Elo-projected full-17-game SOV/SOS (when remaining games still exist for other opponents)
  let projectedSov = null;
  if (eloMap && remainingGames.length > 0) {
    const expPctByTeam = buildExpectedFinalWinPctByTeam(games, remainingGames, eloMap);
    const avgExp = list => {
      if (!list.length) return 0;
      let s = 0;
      for (const opp of list) s += expPctByTeam.get(opp) ?? 0.5;
      return s / list.length;
    };
    projectedSov = {
      a: avgExp(stA.beaten),
      b: avgExp(stB.beaten),
      sosA: avgExp(stA.opps),
      sosB: avgExp(stB.opps)
    };
  }

  // Resolve official NFL Section 16 winner in exact rulebook order
  let tiebreakerWinner = null;
  let decidingStep = 'Tied through SOS (falls to Combined Points Rank / Net Points)';
  if (Math.abs(aPct - bPct) > 1e-9) {
    tiebreakerWinner = aPct > bPct ? aAbbr : bAbbr;
    decidingStep = 'Overall Record (No Tie)';
  } else if (sameDiv) {
    // Division order: 1. H2H -> 2. Division -> 3. Common Games -> 4. Conference -> 5. SOV -> 6. SOS
    if (h2hWinner) { tiebreakerWinner = h2hWinner; decidingStep = 'Step 1: Head-to-Head'; }
    else if (divWinner) { tiebreakerWinner = divWinner; decidingStep = 'Step 2: Division Record'; }
    else if (commonWinner) { tiebreakerWinner = commonWinner; decidingStep = 'Step 3: Common Games'; }
    else if (confWinner) { tiebreakerWinner = confWinner; decidingStep = 'Step 4: Conference Record'; }
    else if (sovWinner) { tiebreakerWinner = sovWinner; decidingStep = 'Step 5: Strength of Victory (SOV)'; }
    else if (sosWinner) { tiebreakerWinner = sosWinner; decidingStep = 'Step 6: Strength of Schedule (SOS)'; }
  } else {
    // Conference / #1 Seed / Wild Card order: 1. H2H -> 2. Conference -> 3. Common Games (min 4) -> 4. SOV -> 5. SOS
    if (h2hWinner) { tiebreakerWinner = h2hWinner; decidingStep = 'Step 1: Head-to-Head'; }
    else if (confWinner) { tiebreakerWinner = confWinner; decidingStep = 'Step 2: Conference Record'; }
    else if (commonWinner) { tiebreakerWinner = commonWinner; decidingStep = 'Step 3: Common Games (min 4)'; }
    else if (sovWinner) { tiebreakerWinner = sovWinner; decidingStep = 'Step 4: Strength of Victory (SOV)'; }
    else if (sosWinner) { tiebreakerWinner = sosWinner; decidingStep = 'Step 5: Strength of Schedule (SOS)'; }
  }

  return {
    teamA: aAbbr,
    teamB: bAbbr,
    sameDiv,
    sameConf,
    recordA: fmtWlt(stA.w, stA.l, stA.t),
    recordB: fmtWlt(stB.w, stB.l, stB.t),
    winPctA: aPct,
    winPctB: bPct,
    h2h: {
      played: h2hPlayed,
      summary:
        h2hPlayed === 0
          ? 'Did NOT play in 2026 (0 games; N/A)'
          : h2hA
              .map(x => `Wk${x.week} ${aAbbr} ${x.res} ${x.myScore}-${x.oppScore} ${x.isHome ? 'vs' : '@'} ${bAbbr}`)
              .join('; '),
      winner: h2hWinner
    },
    division: {
      a: `${fmtWlt(stA.divW, stA.divL, stA.divT)} (${fmtPct(divPctA)})`,
      b: `${fmtWlt(stB.divW, stB.divL, stB.divT)} (${fmtPct(divPctB)})`,
      winner: divWinner
    },
    conference: {
      a: `${fmtWlt(stA.confW, stA.confL, stA.confT)} (${fmtPct(confPctA)})`,
      b: `${fmtWlt(stB.confW, stB.confL, stB.confT)} (${fmtPct(confPctB)})`,
      winner: confWinner
    },
    commonGames: {
      opponents: commonOpps,
      eligible: commonEligible,
      a: `${fmtWlt(comAW, comAL, comAT)} (${fmtPct(comPctA)}, ${comGamesA}g)`,
      b: `${fmtWlt(comBW, comBL, comBT)} (${fmtPct(comPctB)}, ${comGamesB}g)`,
      winner: commonWinner
    },
    sov: {
      a: `${fmtPct(sovA.pct)} (${sovA.sumW}/${sovA.sumG})`,
      b: `${fmtPct(sovB.pct)} (${sovB.sumW}/${sovB.sumG})`,
      pctA: sovA.pct,
      pctB: sovB.pct,
      winner: sovWinner,
      projected: projectedSov
    },
    sos: {
      a: `${fmtPct(sosA.pct)} (${sosA.sumW}/${sosA.sumG})`,
      b: `${fmtPct(sosB.pct)} (${sosB.sumW}/${sosB.sumG})`,
      pctA: sosA.pct,
      pctB: sosB.pct,
      winner: sosWinner
    },
    winner: tiebreakerWinner,
    decidingStep
  };
}

function makeForcedResultGame(game, winnerAbbr) {
  const w = normalizeTeamAbbr(winnerAbbr);
  const home = normalizeTeamAbbr(game.home);
  const away = normalizeTeamAbbr(game.away);
  return {
    week: game.week,
    home,
    away,
    homeScore: home === w ? 24 : 20,
    awayScore: away === w ? 24 : 20
  };
}

function formatTeamScheduleBlock(abbr, completedGames, remainingGames, recByAbbr, teamMetaByAbbr) {
  const a = normalizeTeamAbbr(abbr);
  const comp = completedGames
    .filter(g => normalizeTeamAbbr(g.home) === a || normalizeTeamAbbr(g.away) === a)
    .sort((x, y) => Number(x.week || 0) - Number(y.week || 0));
  const rem = remainingGames
    .filter(g => normalizeTeamAbbr(g.home) === a || normalizeTeamAbbr(g.away) === a)
    .sort((x, y) => Number(x.week || 0) - Number(y.week || 0));

  const meta = teamMetaByAbbr.get(a);
  const headerBits = [
    recByAbbr.get(a) || (meta ? fmtWlt(meta.wins, meta.losses, meta.ties) : ''),
    meta?.confRec ? `Conf ${meta.confRec}` : '',
    meta?.divRec ? `Div ${meta.divRec}` : '',
    meta?.playoffSeed ? `Seed #${meta.playoffSeed}` : '',
    meta?.remainingSosRank ? `Rem SOS #${meta.remainingSosRank}/32` : ''
  ].filter(Boolean);

  const compStr = comp
    .map(g => {
      const isHome = normalizeTeamAbbr(g.home) === a;
      const opp = normalizeTeamAbbr(isHome ? g.away : g.home);
      const my = Number(isHome ? g.homeScore : g.awayScore);
      const op = Number(isHome ? g.awayScore : g.homeScore);
      const res = my > op ? 'W' : my < op ? 'L' : 'T';
      return `Wk${g.week} ${isHome ? 'vs' : '@'} ${opp} ${res} ${my}-${op}`;
    })
    .join(', ');

  const remStr = rem
    .map(g => {
      const isHome = normalizeTeamAbbr(g.home) === a;
      const opp = normalizeTeamAbbr(isHome ? g.away : g.home);
      const oppRec = recByAbbr.get(opp) || '';
      const oppConf = getConferenceForTeam(opp);
      return `Wk${g.week} ${isHome ? 'vs' : '@'} ${opp}${oppRec ? ` (${oppRec}, ${oppConf})` : ` (${oppConf})`}`;
    })
    .join(', ');

  return [
    `${a} 2026 SCHEDULE & RECORD (${headerBits.join(' | ')}):`,
    compStr ? `  Completed (${comp.length}g): ${compStr}` : '',
    remStr ? `  Remaining (${rem.length}g): ${remStr}` : '  Remaining: Regular season complete'
  ]
    .filter(Boolean)
    .join('\n');
}

function formatTiebreakerLine(tb, label, { includeProjectedSov = false } = {}) {
  if (!tb) return '';
  const a = tb.teamA;
  const b = tb.teamB;
  const parts = [
    `${label}: ${a} (${tb.recordA}) vs ${b} (${tb.recordB}) => ${tb.winner ? `${tb.winner} LEADS via ${tb.decidingStep}` : tb.decidingStep}`,
    `  1) H2H: ${tb.h2h.summary}`,
    tb.sameDiv ? `  2) Div: ${a} ${tb.division.a} vs ${b} ${tb.division.b}` : null,
    `  ${tb.sameDiv ? '4' : '2'}) Conf: ${a} ${tb.conference.a} vs ${b} ${tb.conference.b}`,
    `  ${tb.sameDiv ? '3' : '3'}) Common (${tb.commonGames.opponents.join('/') || 'none'}${!tb.sameDiv && !tb.commonGames.eligible ? '; <4g min N/A' : ''}): ${a} ${tb.commonGames.a} vs ${b} ${tb.commonGames.b}`,
    `  ${tb.sameDiv ? '5' : '4'}) SOV (current opp records): ${a} ${tb.sov.a} vs ${b} ${tb.sov.b}${
      includeProjectedSov && tb.sov.projected
        ? ` | Elo-Projected Final 17g SOV: ${a} ${fmtPct(tb.sov.projected.a)} vs ${b} ${fmtPct(tb.sov.projected.b)}`
        : ''
    }`,
    `  ${tb.sameDiv ? '6' : '5'}) SOS (current opp records): ${a} ${tb.sos.a} vs ${b} ${tb.sos.b}${
      includeProjectedSov && tb.sov.projected
        ? ` | Elo-Projected Final 17g SOS: ${a} ${fmtPct(tb.sov.projected.sosA)} vs ${b} ${fmtPct(tb.sov.projected.sosB)}`
        : ''
    }`
  ].filter(Boolean);
  return parts.join('\n');
}

/**
 * Builds the authoritative, 100%-deterministic 2026 Schedule, Conference Standings &
 * Official NFL Section 16 Tiebreaker Audit block for AI Analysis across all 32 NFL clubs.
 */
export function buildAuthoritativePlayoffAndScheduleContext(
  appData = {},
  question = '',
  { mentionedTeamAbbrs = null } = {}
) {
  const simInputs = appData?.seasonal?.playoffPicture?.simulatorInputs;
  if (!simInputs || typeof simInputs !== 'object') return '';

  const activeTeam = resolveTeamConfig(
    appData?.meta?.teamAbbr || appData?.meta?.teamSlug || getActiveTeamConfig()
  );
  const activeAbbr = activeTeam.abbr;
  const activeConf = getConferenceForTeam(activeAbbr);

  const { completedGames, remainingGames } = reconcileAndDedupePlayoffGames(
    simInputs.completedGames || [],
    simInputs.remainingGames || []
  );
  if (completedGames.length === 0 && remainingGames.length === 0) return '';

  const confTeams = [...(simInputs.conferenceTeams || simInputs.nfcTeams || [])];
  const teamMetaByAbbr = new Map();
  const eloMap = new Map();
  const recByAbbr = new Map();

  for (const t of confTeams) {
    const ab = normalizeTeamAbbr(t.abbr);
    teamMetaByAbbr.set(ab, t);
    if (Number.isFinite(Number(t.powerRating))) eloMap.set(ab, Number(t.powerRating));
    if (t.wins != null && t.losses != null) recByAbbr.set(ab, fmtWlt(t.wins, t.losses, t.ties || 0));
  }
  const otherStandings = simInputs.otherConferenceStandings || simInputs.afcStandings || {};
  const otherPower = simInputs.otherConferencePowerRatings || simInputs.afcPowerRatings || {};
  for (const [abRaw, st] of Object.entries(otherStandings)) {
    const ab = normalizeTeamAbbr(abRaw);
    if (st && st.wins != null && st.losses != null) {
      recByAbbr.set(ab, fmtWlt(st.wins, st.losses, st.ties || 0));
    }
  }
  for (const [abRaw, rating] of Object.entries(otherPower)) {
    const ab = normalizeTeamAbbr(abRaw);
    if (Number.isFinite(Number(rating))) eloMap.set(ab, Number(rating));
  }

  // Fallback records from completed games for any team not in standings maps
  const computedBase = buildTeamStatsFromGames(completedGames);
  for (const [ab, st] of computedBase.entries()) {
    if (!recByAbbr.has(ab)) recByAbbr.set(ab, fmtWlt(st.w, st.l, st.t));
  }

  const detected = Array.isArray(mentionedTeamAbbrs)
    ? mentionedTeamAbbrs.map(normalizeTeamAbbr)
    : extractMentionedTeamsFromQuestion(question, activeTeam);
  const rivalAbbrs = detected.filter(ab => ab && ab !== activeAbbr);

  // If no rival explicitly mentioned on a playoff/tiebreaker query, pick top conference competitor
  const mcOddsByAbbr = new Map(
    (appData?.seasonal?.playoffPicture?.baselineSimulation?.allTeamOdds || []).map(x => [
      normalizeTeamAbbr(x.abbr),
      x
    ])
  );
  if (rivalAbbrs.length === 0) {
    const topConfRival = confTeams
      .filter(t => normalizeTeamAbbr(t.abbr) !== activeAbbr)
      .sort((a, b) => Number(a.playoffSeed || 99) - Number(b.playoffSeed || 99))[0];
    if (topConfRival?.abbr) rivalAbbrs.push(normalizeTeamAbbr(topConfRival.abbr));
  }

  const sections = [];

  // 1. Conference Standings Snapshot (Top 8 contenders)
  const topConf = [...confTeams]
    .sort((a, b) => Number(a.playoffSeed || 99) - Number(b.playoffSeed || 99))
    .slice(0, 8);
  if (topConf.length > 0) {
    const standingsRows = topConf.map(t => {
      const ab = normalizeTeamAbbr(t.abbr);
      const odds = mcOddsByAbbr.get(ab);
      const oddsPart = odds
        ? ` | Bye ${odds.seed1ByePct}% / Div ${odds.winDivisionPct}% / Plyf ${odds.makePlayoffsPct}%`
        : '';
      return `  #${t.playoffSeed || '?'} ${ab} (${fmtWlt(t.wins, t.losses, t.ties || 0)}, Div ${t.divRec || '—'}, Conf ${t.confRec || '—'}, PtDiff ${t.pointDiff >= 0 ? '+' : ''}${t.pointDiff ?? 0}, RemSOS #${t.remainingSosRank || '?'}${oddsPart})`;
    });
    sections.push(`${activeConf} PLAYOFF STANDINGS SNAPSHOT (GROUND TRUTH):\n${standingsRows.join('\n')}`);
  }

  // 2. Full 2026 Schedule (Completed + Remaining) for Active Team & up to 2 Mentioned Rivals
  sections.push(
    formatTeamScheduleBlock(activeAbbr, completedGames, remainingGames, recByAbbr, teamMetaByAbbr)
  );
  for (const rAbbr of rivalAbbrs.slice(0, 2)) {
    sections.push(
      formatTeamScheduleBlock(rAbbr, completedGames, remainingGames, recByAbbr, teamMetaByAbbr)
    );
  }

  // 3. Exact NFL Section 16 Tiebreaker Audit + Current-Week & Win-Out Conditional Scenarios
  const currentWeek =
    Number(appData?.meta?.currentWeek) ||
    Math.min(...remainingGames.map(g => Number(g.week || 99)).filter(w => w > 0 && w < 99), 18);

  const sameConfRivals = rivalAbbrs.filter(ab => getConferenceForTeam(ab) === activeConf).slice(0, 2);
  for (const rAbbr of sameConfRivals) {
    const tbLines = [];
    const curTb = evaluateExactTwoTeamTiebreaker(activeAbbr, rAbbr, completedGames, {
      remainingGames,
      eloMap
    });
    if (curTb) {
      tbLines.push(formatTiebreakerLine(curTb, `CURRENT STATE (Through Week ${Math.max(1, currentWeek - 1)})`));
    }

    // Find current-week games for both teams
    const activeWkGame = remainingGames.find(
      g => Number(g.week) === currentWeek && (normalizeTeamAbbr(g.home) === activeAbbr || normalizeTeamAbbr(g.away) === activeAbbr)
    );
    const rivalWkGame = remainingGames.find(
      g => Number(g.week) === currentWeek && (normalizeTeamAbbr(g.home) === rAbbr || normalizeTeamAbbr(g.away) === rAbbr)
    );
    const sameCurrentWkGame =
      activeWkGame &&
      rivalWkGame &&
      (normalizeTeamAbbr(activeWkGame.home) === normalizeTeamAbbr(rivalWkGame.home) &&
        normalizeTeamAbbr(activeWkGame.away) === normalizeTeamAbbr(rivalWkGame.away));

    const curActiveWins = (computedBase.get(activeAbbr)?.w || 0) + 0.5 * (computedBase.get(activeAbbr)?.t || 0);
    const curRivalWins = (computedBase.get(rAbbr)?.w || 0) + 0.5 * (computedBase.get(rAbbr)?.t || 0);

    // Scenario 1: Leader loses Week W & Trailer wins Week W (or Active loses & Rival wins when tied/ahead)
    if (sameCurrentWkGame) {
      tbLines.push(
        `WEEK ${currentWeek} HEAD-TO-HEAD MATCHUP: ${activeAbbr} and ${rAbbr} play EACH OTHER in Week ${currentWeek}!`
      );
      for (const winnerAb of [activeAbbr, rAbbr]) {
        const afterH2hGames = [...completedGames, makeForcedResultGame(activeWkGame, winnerAb)];
        const tbH2h = evaluateExactTwoTeamTiebreaker(activeAbbr, rAbbr, afterH2hGames, {
          remainingGames: remainingGames.filter(g => Number(g.week) > currentWeek),
          eloMap
        });
        if (tbH2h) {
          tbLines.push(formatTiebreakerLine(tbH2h, `IF ${winnerAb} WINS WEEK ${currentWeek} H2H`));
        }
      }
    } else if (activeWkGame && rivalWkGame) {
      const activeOpp =
        normalizeTeamAbbr(activeWkGame.home) === activeAbbr
          ? normalizeTeamAbbr(activeWkGame.away)
          : normalizeTeamAbbr(activeWkGame.home);
      const rivalOpp =
        normalizeTeamAbbr(rivalWkGame.home) === rAbbr
          ? normalizeTeamAbbr(rivalWkGame.away)
          : normalizeTeamAbbr(rivalWkGame.home);

      const scenarios = [];
      // Always compute the flip that moves the two teams toward a tie (or both directions if tied)
      if (curActiveWins >= curRivalWins) {
        scenarios.push({
          tag: `SCENARIO A — WEEK ${currentWeek}: ${activeAbbr} LOSS (to ${activeOpp}) + ${rAbbr} WIN (over ${rivalOpp})`,
          wkGames: [
            makeForcedResultGame(activeWkGame, activeOpp),
            makeForcedResultGame(rivalWkGame, rAbbr)
          ],
          afterLabel: `SCENARIO B — AFTER WEEK ${currentWeek} (${activeAbbr} L + ${rAbbr} W), BOTH TEAMS WIN OUT WEEKS ${currentWeek + 1}–18`
        });
      }
      if (curRivalWins >= curActiveWins) {
        scenarios.push({
          tag: `SCENARIO A — WEEK ${currentWeek}: ${activeAbbr} WIN (over ${activeOpp}) + ${rAbbr} LOSS (to ${rivalOpp})`,
          wkGames: [
            makeForcedResultGame(activeWkGame, activeAbbr),
            makeForcedResultGame(rivalWkGame, rivalOpp)
          ],
          afterLabel: `SCENARIO B — AFTER WEEK ${currentWeek} (${activeAbbr} W + ${rAbbr} L), BOTH TEAMS WIN OUT WEEKS ${currentWeek + 1}–18`
        });
      }

      for (const sc of scenarios) {
        const afterWkGames = [...completedGames, ...sc.wkGames];
        const tbAfterWk = evaluateExactTwoTeamTiebreaker(activeAbbr, rAbbr, afterWkGames, {
          remainingGames: remainingGames.filter(g => Number(g.week) > currentWeek),
          eloMap
        });
        if (tbAfterWk) {
          tbLines.push(formatTiebreakerLine(tbAfterWk, sc.tag));
        }

        // Check if activeAbbr and rAbbr play each other in Weeks currentWeek+1..18
        const futureRem = remainingGames.filter(g => Number(g.week) > currentWeek);
        const directFutureH2H = futureRem.find(
          g =>
            (normalizeTeamAbbr(g.home) === activeAbbr && normalizeTeamAbbr(g.away) === rAbbr) ||
            (normalizeTeamAbbr(g.home) === rAbbr && normalizeTeamAbbr(g.away) === activeAbbr)
        );
        if (directFutureH2H) {
          tbLines.push(
            `${sc.afterLabel}: IMPOSSIBLE FOR BOTH TO WIN OUT — ${activeAbbr} and ${rAbbr} play HEAD-TO-HEAD in Week ${directFutureH2H.week}!`
          );
        } else if (futureRem.length > 0) {
          const winOutExtra = [];
          for (const g of futureRem) {
            const h = normalizeTeamAbbr(g.home);
            const aw = normalizeTeamAbbr(g.away);
            if (h === activeAbbr || aw === activeAbbr) {
              winOutExtra.push(makeForcedResultGame(g, activeAbbr));
            } else if (h === rAbbr || aw === rAbbr) {
              winOutExtra.push(makeForcedResultGame(g, rAbbr));
            }
          }
          const afterWinOutGames = [...afterWkGames, ...winOutExtra];
          const tbWinOut = evaluateExactTwoTeamTiebreaker(activeAbbr, rAbbr, afterWinOutGames, {
            remainingGames: futureRem.filter(g => {
              const h = normalizeTeamAbbr(g.home);
              const aw = normalizeTeamAbbr(g.away);
              return h !== activeAbbr && aw !== activeAbbr && h !== rAbbr && aw !== rAbbr;
            }),
            eloMap
          });
          if (tbWinOut) {
            tbLines.push(
              formatTiebreakerLine(tbWinOut, sc.afterLabel, { includeProjectedSov: true })
            );
            tbLines.push(
              `  Note on SOV/SOS: Exact final Week 18 SOV/SOS depends on how both teams' defeated/scheduled opponents finish Weeks ${currentWeek}–18.`
            );
          }
        }
      }

      // Also show "Both win ALL remaining games including Week W" so the model never confuses "after this week" with "starting this week"
      const directAnyRemH2H = remainingGames.find(
        g =>
          (normalizeTeamAbbr(g.home) === activeAbbr && normalizeTeamAbbr(g.away) === rAbbr) ||
          (normalizeTeamAbbr(g.home) === rAbbr && normalizeTeamAbbr(g.away) === activeAbbr)
      );
      if (!directAnyRemH2H) {
        const activeRemCount = remainingGames.filter(
          g => normalizeTeamAbbr(g.home) === activeAbbr || normalizeTeamAbbr(g.away) === activeAbbr
        ).length;
        const rivalRemCount = remainingGames.filter(
          g => normalizeTeamAbbr(g.home) === rAbbr || normalizeTeamAbbr(g.away) === rAbbr
        ).length;
        const aBase = computedBase.get(activeAbbr);
        const rBase = computedBase.get(rAbbr);
        if (aBase && rBase) {
          tbLines.push(
            `REFERENCE (If both win ALL remaining games INCLUDING Week ${currentWeek}): ${activeAbbr} finishes ${fmtWlt(aBase.w + activeRemCount, aBase.l, aBase.t)} vs ${rAbbr} ${fmtWlt(rBase.w + rivalRemCount, rBase.l, rBase.t)}.`
          );
        }
      }
    }

    if (tbLines.length > 0) {
      sections.push(
        `OFFICIAL NFL SECTION 16 TIEBREAKER AUDIT (${activeAbbr} vs ${rAbbr} — ${curTb?.sameDiv ? 'SAME DIVISION' : `${activeConf} #1 SEED / WILD CARD`}):\n${tbLines.join('\n')}`
      );
    }
  }

  return sections.join('\n\n');
}
