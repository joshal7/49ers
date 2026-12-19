/**
 * Game-Day Inactives (T-90m -> Final), Active Roster Unit Grouping,
 * Game-Time Questionable -> In/Out Resolver & Post-Game Next-Week Rollover Engine
 */

import {
  DIAGNOSTIC_RULED_OUT_OBJECT_RE,
  collapseInitialDots,
  computePlayerPlayProbability,
  evaluateRecentIrInjuryReportWindow,
  getPracticeReportLeadDays,
  hasAffirmativeSeasonEndingPhrase,
  hasClearedConcussionProtocolSignal,
  isRestOrPersonalInjuryLabel,
  resolveGameKickoffDayMeta,
  scopeBeatTextToPlayer
} from './injuryProbabilityModel.js';
import { decodeHtmlEntities, sanitizePlayerDisplayName, stripHtmlAndDecodeEntities } from './linkIntegrity.js';
import { ALL_NFL_TEAMS, getActiveTeamConfig, resolveTeamConfig } from '../config/teamRegistry.js';
import {
  SEMANTIC_TRIAGE_SCHEMA_VERSION,
  normalizeRosterNameKey
} from './semanticTriageEngine.js';

export { getPracticeReportLeadDays };

export const GAME_DAY_INACTIVES_LEAD_MS = 90 * 60_000; // 90 minutes before kickoff
const MAX_LIVE_GAME_DURATION_MS = 5.25 * 3600_000;
const MAX_EXTENDED_LIVE_GAME_DURATION_MS = 10 * 3600_000; // Covers multi-hour weather delays + OT when ESPN confirms live/delayed

const LIVE_STATUS_DETAIL_RE =
  /(?:(?<!\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)\.?\s+)\b(?:1st|2nd|3rd|4th)\b(?!\s+(?:at\b|@|\d{4}))|\b(?:q[1-4]|halftime|\bot\b|overtime|end of (?:1st|2nd|3rd|4th)|in progress)\b)/i;
const DELAYED_STATUS_DETAIL_RE = /\b(?:delayed|weather\s+delay|lightning\s+delay|suspended)\b/i;
const POSTPONED_STATUS_DETAIL_RE = /\b(?:postponed|canceled|cancelled)\b/i;
const FINAL_STATUS_DETAIL_RE = /\bfinal\b/i;
const OVERTIME_STATUS_DETAIL_RE = /\b(?:ot|overtime)\b/i;

const OFFENSE_POS_ORDER = {
  QB: 1,
  RB: 2,
  FB: 3,
  WR: 4,
  TE: 5,
  LT: 6,
  LG: 7,
  C: 8,
  RG: 9,
  RT: 10,
  OT: 11,
  T: 11,
  OG: 12,
  G: 12,
  OL: 13
};

const DEFENSE_POS_ORDER = {
  DE: 1,
  EDGE: 1,
  DT: 2,
  NT: 3,
  DL: 4,
  LB: 5,
  MLB: 5,
  ILB: 5,
  OLB: 6,
  CB: 7,
  NB: 8,
  DB: 9,
  FS: 10,
  SS: 10,
  S: 10
};

const ST_POS_ORDER = {
  K: 1,
  PK: 1,
  P: 2,
  LS: 3
};

export function normalizeLookupName(name = '') {
  const clean = sanitizePlayerDisplayName(name);
  return clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function classifyRosterUnit(position = '', rawUnit = '') {
  const pos = String(position || '').trim().toUpperCase();
  const u = String(rawUnit || '').trim().toLowerCase();
  if (pos in ST_POS_ORDER || u.includes('special')) return 'Special Teams';
  if (pos in DEFENSE_POS_ORDER || u.includes('def')) return 'Defense';
  if (pos in OFFENSE_POS_ORDER || u.includes('off')) return 'Offense';
  return 'Offense';
}

function positionOrderRank(unit, position) {
  const pos = String(position || '').trim().toUpperCase();
  if (unit === 'Offense') return OFFENSE_POS_ORDER[pos] ?? 50;
  if (unit === 'Defense') return DEFENSE_POS_ORDER[pos] ?? 50;
  return ST_POS_ORDER[pos] ?? 50;
}

/**
 * Evaluates whether a 49ers game is currently in the `[kickoff - 90m, Final)` game-day roster window.
 * Immediately returns `isActive: false` once `game.completed === true`.
 */
export function evaluateGameDayWindow(scheduleOrGame = [], upcomingMatchupOrNow = null, maybeNowMs = Date.now()) {
  let schedule = [];
  let upcomingMatchup = upcomingMatchupOrNow;
  let nowMs = maybeNowMs;

  if (Array.isArray(scheduleOrGame)) {
    schedule = scheduleOrGame;
    if (typeof upcomingMatchupOrNow === 'number') {
      nowMs = upcomingMatchupOrNow;
      upcomingMatchup = null;
    }
  } else if (scheduleOrGame && typeof scheduleOrGame === 'object') {
    schedule = [scheduleOrGame];
    if (typeof upcomingMatchupOrNow === 'number') {
      nowMs = upcomingMatchupOrNow;
      upcomingMatchup = scheduleOrGame;
    }
  }

  const ts = Number.isFinite(nowMs) ? nowMs : Date.now();
  const umWeek = Number(upcomingMatchup?.week || 0) || null;
  const umSeasonType = String(upcomingMatchup?.seasonType || '').toUpperCase();
  const umGameId = upcomingMatchup?.gameId || upcomingMatchup?.id ? String(upcomingMatchup.gameId || upcomingMatchup.id) : null;
  const umDateIso = upcomingMatchup?.dateIso || upcomingMatchup?.kickoffIso || '';
  const umStatusDetail = String(upcomingMatchup?.statusDetail || '').trim();
  const umLiveState = String(upcomingMatchup?.liveState || '').toLowerCase();

  const candidates = schedule.map(rawG => {
    if (!rawG || typeof rawG !== 'object') return rawG;
    const gWeek = Number(rawG.week || 0) || null;
    const gSeasonType = String(rawG.seasonType || 'REG').toUpperCase();
    const gId = rawG.id || rawG.gameId ? String(rawG.id || rawG.gameId) : null;
    const seasonTypeCompatible = !umSeasonType || umSeasonType === gSeasonType;
    const matchesUm =
      Boolean(upcomingMatchup) &&
      ((umGameId && gId && umGameId === gId) || (seasonTypeCompatible && umWeek && gWeek && umWeek === gWeek));
    if (!matchesUm) return rawG;

    const gStatusState = String(rawG.statusState || '').toLowerCase();
    const gStatusDetail = String(rawG.statusDetail || '').trim();
    const mergedCompleted = Boolean(
      rawG.completed ||
        gStatusState === 'post' ||
        FINAL_STATUS_DETAIL_RE.test(gStatusDetail) ||
        upcomingMatchup.completed ||
        umLiveState === 'post' ||
        FINAL_STATUS_DETAIL_RE.test(umStatusDetail)
    );
    const mergedStatusState = mergedCompleted
      ? 'post'
      : gStatusState === 'in' || rawG.isLive || umLiveState === 'in' || upcomingMatchup.isGameInProgress
        ? 'in'
        : gStatusState || umLiveState || '';
    const mergedStatusDetail =
      (LIVE_STATUS_DETAIL_RE.test(umStatusDetail) ||
        DELAYED_STATUS_DETAIL_RE.test(umStatusDetail) ||
        POSTPONED_STATUS_DETAIL_RE.test(umStatusDetail) ||
        FINAL_STATUS_DETAIL_RE.test(umStatusDetail)) &&
      !(
        LIVE_STATUS_DETAIL_RE.test(gStatusDetail) ||
        DELAYED_STATUS_DETAIL_RE.test(gStatusDetail) ||
        POSTPONED_STATUS_DETAIL_RE.test(gStatusDetail) ||
        FINAL_STATUS_DETAIL_RE.test(gStatusDetail)
      )
        ? umStatusDetail
        : gStatusDetail || umStatusDetail;

    return {
      ...rawG,
      dateIso: rawG.dateIso || rawG.kickoffIso || umDateIso,
      completed: mergedCompleted,
      statusState: mergedStatusState,
      isLive: Boolean(rawG.isLive || upcomingMatchup.isGameInProgress || mergedStatusState === 'in'),
      statusDetail: mergedStatusDetail
    };
  });

  if (umDateIso && !candidates.some(g => (umGameId && String(g?.id || g?.gameId || '') === umGameId) || (umWeek && Number(g?.week) === umWeek))) {
    candidates.push({
      id: umGameId || `wk_${upcomingMatchup.week}`,
      week: upcomingMatchup.week,
      dateIso: umDateIso,
      completed: Boolean(
        upcomingMatchup.completed || umLiveState === 'post' || FINAL_STATUS_DETAIL_RE.test(umStatusDetail)
      ),
      statusState: umLiveState || (upcomingMatchup.isGameInProgress ? 'in' : ''),
      isLive: Boolean(upcomingMatchup.isGameInProgress || umLiveState === 'in'),
      statusDetail: umStatusDetail,
      opponent: {
        abbr: upcomingMatchup.oppAbbr || upcomingMatchup.opponent?.abbr,
        name: upcomingMatchup.oppName || upcomingMatchup.opponent?.name
      }
    });
  }

  for (const g of candidates) {
    if (!g || g.isByeWeek || g.opponent?.isTbd) continue;
    const statusState = String(g.statusState || '').toLowerCase();
    const statusDetail = String(g.statusDetail || '').trim();
    const isCompleted = Boolean(g.completed || statusState === 'post' || FINAL_STATUS_DETAIL_RE.test(statusDetail));
    if (isCompleted) continue;
    if (POSTPONED_STATUS_DETAIL_RE.test(statusDetail)) continue;

    const kickoffMs = Date.parse(g.dateIso || g.kickoffIso || '');
    if (!Number.isFinite(kickoffMs)) continue;

    const isDelayed = DELAYED_STATUS_DETAIL_RE.test(statusDetail);
    const isExplicitLive = Boolean(
      statusState === 'in' || g.isLive || LIVE_STATUS_DETAIL_RE.test(statusDetail)
    );
    const isOvertime = OVERTIME_STATUS_DETAIL_RE.test(statusDetail);

    const windowStartMs = kickoffMs - GAME_DAY_INACTIVES_LEAD_MS;
    const safetyEndMs =
      kickoffMs + (isExplicitLive || isDelayed ? MAX_EXTENDED_LIVE_GAME_DURATION_MS : MAX_LIVE_GAME_DURATION_MS);

    if ((ts >= windowStartMs && ts <= safetyEndMs) || (isExplicitLive && ts <= kickoffMs + MAX_EXTENDED_LIVE_GAME_DURATION_MS)) {
      const minutesUntilKickoff = Math.round((kickoffMs - ts) / 60_000);
      // If ESPN explicitly reports live play, kickoff has started (even if clock is 1-2m early).
      // If ESPN explicitly reports a pre-kickoff weather delay (not live yet), hold in pregame phase!
      const hasKickoffStarted = isExplicitLive ? true : isDelayed ? false : ts >= kickoffMs;
      return {
        isActive: true,
        phase: hasKickoffStarted ? 'in_game' : 'pregame',
        gameId: (g.id || g.gameId) ? String(g.id || g.gameId) : null,
        week: Number(g.week || upcomingMatchup?.week || 0) || null,
        kickoffIso: g.dateIso || g.kickoffIso,
        kickoffMs,
        safetyEndMs,
        minutesUntilKickoff,
        minutesToKickoff: minutesUntilKickoff,
        hasKickoffStarted,
        isExplicitLive,
        isDelayed,
        isOvertime,
        statusDetail,
        oppAbbr: g.opponent?.abbr || g.oppAbbr || upcomingMatchup?.oppAbbr || null,
        oppName: g.opponent?.name || g.oppName || upcomingMatchup?.oppName || null
      };
    }
  }

  return {
    isActive: false,
    phase: 'inactive',
    gameId: null,
    week: null,
    kickoffIso: null,
    kickoffMs: null,
    safetyEndMs: null,
    minutesUntilKickoff: null,
    minutesToKickoff: null,
    hasKickoffStarted: false,
    isExplicitLive: false,
    isDelayed: false,
    isOvertime: false,
    statusDetail: '',
    oppAbbr: null,
    oppName: null
  };
}

const PT_PARTS_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

function extractPacificParts(epochMs) {
  const parts = PT_PARTS_FORMATTER.formatToParts(new Date(epochMs));
  let year = 1970;
  let month = 1;
  let day = 1;
  let weekday = 'Sun';
  let hour = 0;
  let minute = 0;
  for (const p of parts) {
    if (p.type === 'year') year = Number(p.value);
    else if (p.type === 'month') month = Number(p.value);
    else if (p.type === 'day') day = Number(p.value);
    else if (p.type === 'weekday') weekday = p.value;
    else if (p.type === 'hour') hour = Number(p.value) % 24;
    else if (p.type === 'minute') minute = Number(p.value);
  }
  return {
    weekday,
    dayIndex: Math.floor(Date.UTC(year, month - 1, day) / 86_400_000),
    minutesOfDay: hour * 60 + minute
  };
}

const PLAYER_MATCH_REGEX_CACHE = new Map();

function getCachedPlayerRegex(cleanEscapedName) {
  let rx = PLAYER_MATCH_REGEX_CACHE.get(cleanEscapedName);
  if (!rx) {
    if (PLAYER_MATCH_REGEX_CACHE.size >= 512) {
      PLAYER_MATCH_REGEX_CACHE.clear();
    }
    rx = new RegExp(`\\b${cleanEscapedName}\\b`, 'i');
    PLAYER_MATCH_REGEX_CACHE.set(cleanEscapedName, rx);
  }
  return rx;
}

/**
 * Determines whether the upcoming game's weekly practice report window has started yet.
 * NFL teams release their first weekly practice report on Wednesday afternoon (~12:30-1:30 PM PT)
 * for Sunday games (Monday for Thursday/Wednesday games, Tuesday for Friday/Saturday games, Thursday for Monday games).
 * Before that window, W / T / F columns must remain blank (`'-'`).
 */
export function isBeforeWeeklyPracticeWindow(upcomingGameDateIso = '', nowMs = Date.now()) {
  const kickoffMs = Date.parse(upcomingGameDateIso || '');
  const ts = Number.isFinite(nowMs) ? nowMs : Date.now();
  if (!Number.isFinite(kickoffMs)) return false;
  if (ts >= kickoffMs) return false;

  // DST-accurate calendar day & time-of-day check (handling ESPN TBD midnight-ET timestamps safely):
  // First weekly practice report drops ~12:15 PM PT on Practice Day 1 (`getPracticeReportLeadDays`).
  const koSched = resolveGameKickoffDayMeta(kickoffMs);
  const nowPt = extractPacificParts(ts);
  const leadDays = getPracticeReportLeadDays(koSched.weekday);
  const firstReportOpenMinutesPt = 12 * 60 + 15; // 12:15 PM PT
  const daysUntilGamePt = koSched.dayIndex - nowPt.dayIndex;

  if (daysUntilGamePt > leadDays) return true;
  if (daysUntilGamePt === leadDays) return nowPt.minutesOfDay < firstReportOpenMinutesPt;
  return false;
}

/**
 * Verified 32-club official NFL CMS RSS endpoints (`200 OK` + `Access-Control-Allow-Origin: *`).
 */
export const NFL_TEAM_OFFICIAL_RSS_URLS = {
  ARI: 'https://www.azcardinals.com/rss/news',
  ATL: 'https://www.atlantafalcons.com/rss/news',
  BAL: 'https://www.baltimoreravens.com/rss/news',
  BUF: 'https://www.buffalobills.com/rss/news',
  CAR: 'https://www.panthers.com/rss/news',
  CHI: 'https://www.chicagobears.com/rss/news',
  CIN: 'https://www.bengals.com/rss/news',
  CLE: 'https://www.clevelandbrowns.com/rss/news',
  DAL: 'https://www.dallascowboys.com/rss/news',
  DEN: 'https://www.denverbroncos.com/rss/news',
  DET: 'https://www.detroitlions.com/rss/news',
  GB: 'https://www.packers.com/rss/news',
  HOU: 'https://www.houstontexans.com/rss/news',
  IND: 'https://www.colts.com/rss/news',
  JAX: 'https://www.jaguars.com/rss/news',
  JAC: 'https://www.jaguars.com/rss/news',
  KC: 'https://www.chiefs.com/rss/news',
  LAC: 'https://www.chargers.com/rss/news',
  LAR: 'https://www.therams.com/rss/news',
  LA: 'https://www.therams.com/rss/news',
  LV: 'https://www.raiders.com/rss/news',
  MIA: 'https://www.miamidolphins.com/rss/news',
  MIN: 'https://www.vikings.com/rss/news',
  NE: 'https://www.patriots.com/rss/news',
  NO: 'https://www.neworleanssaints.com/rss/news',
  NYG: 'https://www.giants.com/rss/news',
  NYJ: 'https://www.newyorkjets.com/rss/news',
  PHI: 'https://www.philadelphiaeagles.com/rss/news',
  PIT: 'https://www.steelers.com/rss/news',
  SEA: 'https://www.seahawks.com/rss/news',
  SF: 'https://www.49ers.com/rss/news',
  TB: 'https://www.buccaneers.com/rss/news',
  TEN: 'https://www.tennesseetitans.com/rss/news',
  WAS: 'https://www.commanders.com/rss/news',
  WSH: 'https://www.commanders.com/rss/news'
};

export const ESPN_NFL_TEAM_IDS = {
  ARI: 22, ATL: 1, BAL: 33, BUF: 2, CAR: 29, CHI: 3, CIN: 4, CLE: 5,
  DAL: 6, DEN: 7, DET: 8, GB: 9, HOU: 34, IND: 11, JAX: 30, JAC: 30,
  KC: 12, LAC: 24, LAR: 14, LA: 14, LV: 13, MIA: 15, MIN: 16, NE: 17,
  NO: 18, NYG: 19, NYJ: 20, PHI: 21, PIT: 23, SEA: 26, SF: 25, TB: 27,
  TEN: 10, WAS: 28, WSH: 28
};

export function normalizeCanonicalTeamAbbr(abbr = '') {
  const up = String(abbr || '').trim().toUpperCase();
  if (up === 'WSH') return 'WAS';
  if (up === 'LA') return 'LAR';
  if (up === 'JAC') return 'JAX';
  return up;
}

function decodeHtmlEntitiesBasic(str = '') {
  return decodeHtmlEntities(String(str || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1'));
}

const AMBIGUOUS_COMMON_SURNAMES = new Set([
  'backs', 'baker', 'ball', 'banks', 'bates', 'bell', 'best', 'black', 'breaks', 'brooks', 'brown', 'burns', 'bush',
  'calls', 'chase', 'checks', 'cook', 'cross', 'cuts', 'day', 'days', 'downs', 'drives', 'drops', 'ends',
  'falls', 'feet', 'fields', 'ford', 'games', 'grant', 'gray', 'green', 'hall', 'hands', 'hardy', 'hayes',
  'henry', 'hill', 'hits', 'holds', 'hooks', 'house', 'hunt', 'jones', 'kelly', 'king', 'lewis', 'lines', 'long', 'looks', 'losses', 'love',
  'lowe', 'marks', 'mason', 'miles', 'months', 'moore', 'moss', 'moves', 'nash', 'neal', 'pace', 'page', 'parks', 'parts', 'passes', 'payne',
  'perry', 'picks', 'pierce', 'plays', 'points', 'price', 'pulls', 'quick', 'ray', 'reed', 'returns', 'rice', 'rivers', 'ross', 'rush', 'sacks', 'scores', 'scott',
  'sharp', 'short', 'shows', 'sides', 'sims', 'slips', 'small', 'smart', 'smith', 'snaps', 'snow', 'sparks', 'speed', 'spots', 'starts', 'steel', 'steps', 'stone', 'stops',
  'strong', 'sweet', 'swift', 'taylor', 'tears', 'thomas', 'times', 'turns', 'walker', 'ward', 'watts', 'ways', 'webb', 'weeks', 'wells',
  'west', 'white', 'wills', 'wilson', 'wins', 'winters', 'wise', 'wolf', 'wood', 'woods', 'wright', 'yards', 'young'
]);

const NON_FIRST_NAME_LEAD_WORDS = new Set([
  'qb', 'rb', 'fb', 'wr', 'te', 'ol', 'ot', 'og', 'dl', 'de', 'dt', 'nt', 'edge', 'lb', 'ilb', 'olb',
  'cb', 'db', 'fs', 'ss', 'pk', 'ls', 't', 'g', 'c', 's', 'k', 'p',
  'coach', '49ers', 'niners', 'sf', 'san', 'francisco', 'vikings', 'minnesota', 'min', 'cowboys', 'seahawks',
  'rams', 'cardinals', 'eagles', 'lions', 'packers', 'bears', 'chiefs', 'bills', 'ravens', 'bengals',
  'update', 'injury', 'status', 'report', 'breaking', 'news', 'source', 'sources', 'watch',
  'on', 'for', 'with', 'without', 'says', 'said', 'per', 'from', 'the', 'and', 'while', 'but',
  'still', 'now', 'after', 'before', 'both', 'also', 'expect', 'expected', 'ruled', 'active', 'inactive',
  'star', 'starter', 'veteran', 'rookie', 'pro', 'bowl', 'all-pro', 'safety', 'tackle', 'guard', 'center',
  'quarterback', 'receiver', 'linebacker', 'cornerback', 'defensive', 'offensive', 'running', 'tight'
]);

const NFL_TEAM_NICKNAME_MAP = {
  ARI: ['cardinals', 'arizona'],
  ATL: ['falcons', 'atlanta'],
  BAL: ['ravens', 'baltimore'],
  BUF: ['bills', 'buffalo'],
  CAR: ['panthers', 'carolina'],
  CHI: ['bears', 'chicago'],
  CIN: ['bengals', 'cincinnati'],
  CLE: ['browns', 'cleveland'],
  DAL: ['cowboys', 'dallas'],
  DEN: ['broncos', 'denver'],
  DET: ['lions', 'detroit'],
  GB: ['packers', 'green bay'],
  HOU: ['texans', 'houston'],
  IND: ['colts', 'indianapolis'],
  JAX: ['jaguars', 'jags', 'jacksonville'],
  KC: ['chiefs', 'kansas city'],
  LAC: ['chargers', 'la chargers', 'los angeles chargers'],
  LAR: ['rams', 'la rams', 'los angeles rams'],
  LV: ['raiders', 'las vegas'],
  MIA: ['dolphins', 'miami'],
  MIN: ['vikings', 'minnesota'],
  NE: ['patriots', 'pats', 'new england'],
  NO: ['saints', 'new orleans'],
  NYG: ['giants', 'ny giants', 'new york giants'],
  NYJ: ['jets', 'ny jets', 'new york jets'],
  PHI: ['eagles', 'philadelphia'],
  PIT: ['steelers', 'pittsburgh'],
  SEA: ['seahawks', 'seattle'],
  SF: ['49ers', 'niners', 'san francisco'],
  TB: ['buccaneers', 'bucs', 'tampa bay'],
  TEN: ['titans', 'tennessee'],
  WAS: ['commanders', 'washington']
};

const FULL_POS_TO_ABBR = {
  quarterback: 'QB',
  'running back': 'RB',
  fullback: 'FB',
  'wide receiver': 'WR',
  'tight end': 'TE',
  'offensive lineman': 'OL',
  'offensive tackle': 'OT',
  tackle: 'OT',
  'offensive guard': 'OG',
  guard: 'OG',
  center: 'C',
  'defensive lineman': 'DL',
  'defensive end': 'DE',
  'defensive tackle': 'DT',
  'nose tackle': 'NT',
  'edge rusher': 'EDGE',
  edge: 'EDGE',
  linebacker: 'LB',
  'inside linebacker': 'ILB',
  'outside linebacker': 'OLB',
  cornerback: 'CB',
  'defensive back': 'DB',
  safety: 'S',
  'free safety': 'FS',
  'strong safety': 'SS',
  kicker: 'K',
  punter: 'P',
  'long snapper': 'LS'
};

const GD_NEG_CONTRACTION_SRC = `(?:isn|aren|wasn|weren|didn|doesn|don|won|hasn|haven|wouldn|couldn|shouldn|can)['’]?t`;
const GD_COMPOUND_SURNAME_PREFIXES = new Set(['st', 'st.', 'van', 'von', 'de', 'del', 'della', 'di', 'la', 'le', 'du', 'el', 'al']);

function maskAbbreviationsForClauseSplit(text = '') {
  return String(text || '')
    .replace(/[’‘]/g, "'")
    .replace(/\b(a|p)\.m\./gi, '$1\u0001m\u0001')
    .replace(/\b(vs|jr|sr|st|dr|mr|mrs|ms|no|approx|qtr|min|sec|mon|tue|tues|wed|thu|thurs|fri|sat|sun|jan|feb|mar|apr|aug|sept|sep|oct|nov|dec)\./gi, '$1\u0001')
    .replace(/\b([A-Z])\.\s*([A-Z])\./g, '$1\u0001$2\u0001')
    .replace(/(\d)\.(\d)/g, '$1\u0001$2');
}

function splitTextIntoGameDayClauses(text = '') {
  const masked = maskAbbreviationsForClauseSplit(text);
  const rawChunks = masked
    .split(/(?:(?<![0-9])[.!]+(?=\s|$)|[;\n]+|\b(?:while|whereas|but|however|meanwhile)\b)/i)
    .map(c => c.trim())
    .filter(Boolean);

  // Split comma-joined dual-player sentences ("Mike Evans is active, Deommodore Lenoir is inactive")
  // WITHOUT breaking comma-separated multi-player compound subjects ("Mike Evans, Deebo Samuel officially in vs. Chargers"
  // or "Deebo Samuel, Mike Evans, Dre Greenlaw, Dominick Puni all active vs. Chargers")!
  const PREDICATE_BEFORE_COMMA_RE =
    /\b(?:is|are|was|were|will|won'?t|officially\s+(?:in|out|active|inactive)|ruled\s+(?:out|active|inactive)|active|inactive|available|unavailable|cleared|suiting\s+up|good\s+to\s+go|playing|scratched|downgraded|upgraded|playing\s+today|playing\s+tonight)\b/i;
  const SUB_CLAUSE_START_RE =
    /^(?:(?:[A-Z]\.){1,2}\s*|[A-Z][A-Za-z'.\u0001-]+\s+){1,4}(?:is|are|was|were|will|won'?t|officially|ruled|active|inactive|out|cleared|suiting)\b/i;

  const out = [];
  for (const chunk of rawChunks) {
    const parts = chunk.split(/,\s+/);
    if (parts.length <= 1) {
      out.push(chunk.replace(/\u0001/g, '.').trim());
      continue;
    }
    let acc = parts[0];
    for (let i = 1; i < parts.length; i += 1) {
      const nextPart = parts[i];
      if (PREDICATE_BEFORE_COMMA_RE.test(acc) && SUB_CLAUSE_START_RE.test(nextPart)) {
        out.push(acc.replace(/\u0001/g, '.').trim());
        acc = nextPart;
      } else {
        acc = `${acc}, ${nextPart}`;
      }
    }
    if (acc.trim()) {
      out.push(acc.replace(/\u0001/g, '.').trim());
    }
  }
  return out.filter(Boolean);
}

function buildCandidateMatchers(candidatePlayers = []) {
  const seenKeys = new Set();
  const surnameCounts = new Map();
  const rawEntries = [];

  for (const p of candidatePlayers || []) {
    const name = String(p?.name || p?.fullName || p?.displayName || '').trim();
    const key = normalizeLookupName(name);
    if (!key || name.length < 4 || seenKeys.has(key)) continue;
    seenKeys.add(key);
    const stripped = name.replace(/\b(Jr\.?|Sr\.?|II|III|IV|V)\b\.?/gi, '').trim();
    const parts = stripped.split(/\s+/).filter(Boolean);
    const firstName = parts[0] || '';
    const lastName = parts.length >= 2 ? parts[parts.length - 1] : '';
    const lastLower = lastName.toLowerCase();
    if (lastLower) {
      surnameCounts.set(lastLower, (surnameCounts.get(lastLower) || 0) + 1);
    }
    rawEntries.push({ p, name, key, stripped, parts, firstName, lastName, lastLower });
  }

  const matchers = [];
  for (const { p, name, key, stripped, parts, firstName, lastName, lastLower } of rawEntries) {
    const collapsed = collapseInitialDots(stripped);
    const dottedInitials = stripped.replace(/\b([A-Z])([A-Z])\b/g, '$1.$2.');
    const variants = [...new Set([name, stripped, collapsed, dottedInitials].filter(s => s && s.length >= 4))].map(
      s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
    );
    if (variants.length > 0) {
      const canUseUniqueSurname =
        Boolean(lastName) &&
        lastName.length >= 5 &&
        (surnameCounts.get(lastLower) || 0) === 1 &&
        !AMBIGUOUS_COMMON_SURNAMES.has(lastLower);
      const surnameEsc = canUseUniqueSurname
        ? lastName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        : '';
      const anySurnameEsc =
        Boolean(lastName) && lastName.length >= 4 && (surnameCounts.get(lastLower) || 0) === 1
          ? lastName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          : '';
      const compoundSurnameRaw =
        parts.length >= 3 && GD_COMPOUND_SURNAME_PREFIXES.has(parts[parts.length - 2].toLowerCase())
          ? `${parts[parts.length - 2]} ${parts[parts.length - 1]}`
          : '';
      const compoundSurnameRegex = compoundSurnameRaw
        ? getCachedPlayerRegex(compoundSurnameRaw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\\\. /g, '\\.?\\s+'))
        : null;
      const compoundSurnamePrefixLower = compoundSurnameRaw
        ? parts[parts.length - 2].toLowerCase().replace(/\./g, '')
        : '';
      const nicknameRegex =
        key === 'christianmccaffrey'
          ? /\bCMC\b/
          : key === 'deebosamuel'
            ? /\bDeebo\b/i
            : null;
      matchers.push({
        key,
        name,
        firstNameLower: firstName.toLowerCase(),
        lastNameLower: lastLower,
        compoundSurnamePrefixLower,
        position: p?.position || 'ATH',
        jersey: p?.jersey ?? null,
        regex: getCachedPlayerRegex(`(?:${variants.join('|')})`),
        compoundSurnameRegex,
        surnameRegex: surnameEsc ? getCachedPlayerRegex(surnameEsc) : null,
        anySurnameRegex: anySurnameEsc ? getCachedPlayerRegex(anySurnameEsc) : null,
        nicknameRegex
      });
    }
  }
  return matchers;
}

function doesClauseMentionPlayer(pm, clause = '', { allowUniqueSurname = false } = {}) {
  if (!pm || !clause) return false;
  const cleanClause = String(clause).replace(/[’‘]/g, "'");
  if (pm.regex.test(cleanClause)) return true;
  if (allowUniqueSurname && pm.nicknameRegex && pm.nicknameRegex.test(cleanClause)) return true;
  if (allowUniqueSurname && pm.compoundSurnameRegex && pm.compoundSurnameRegex.test(cleanClause)) return true;
  if (!allowUniqueSurname || !pm.surnameRegex) return false;

  const m = pm.surnameRegex.exec(cleanClause);
  if (!m) return false;
  // Bare surname fallback MUST be capitalized (prevents lowercase common English nouns like
  // "weeks with another Achilles injury" from ever matching LS Jon Weeks!)
  if (!/[A-Z]/.test(m[0])) return false;
  // Guard against brother/homonym collisions (e.g. "Joey Bosa" must NOT match "Nick Bosa")
  const before = cleanClause.slice(0, m.index).trimEnd();
  const prevWordMatch = before.match(/(?:^|[\s,(/:;'-])([A-Z][A-Za-z'.-]{1,16})$/);
  if (prevWordMatch) {
    const prevWord = prevWordMatch[1];
    const prevLower = prevWord.toLowerCase().replace(/\.$/, '');
    if (
      prevLower !== pm.firstNameLower &&
      !NON_FIRST_NAME_LEAD_WORDS.has(prevLower) &&
      (!pm.compoundSurnamePrefixLower || prevLower !== pm.compoundSurnamePrefixLower)
    ) {
      return false;
    }
  }
  return true;
}

function getTeamHeaderHints(teamAbbr = null, teamName = null) {
  const canon = normalizeCanonicalTeamAbbr(teamAbbr || '');
  const hints = [];
  if (canon && NFL_TEAM_NICKNAME_MAP[canon]) {
    hints.push(...NFL_TEAM_NICKNAME_MAP[canon]);
  }
  if (teamName) {
    const clean = String(teamName).trim().toLowerCase();
    if (clean) {
      hints.push(clean);
      const lastTok = clean.split(/\s+/).pop();
      if (lastTok && lastTok.length >= 4) hints.push(lastTok);
    }
  }
  return [...new Set(hints.filter(Boolean))];
}

function detectTeamAbbrInHeading(headingText = '') {
  const lower = String(headingText || '').toLowerCase();
  if (!lower) return null;
  for (const [abbr, aliases] of Object.entries(NFL_TEAM_NICKNAME_MAP)) {
    for (const alias of aliases) {
      if (new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower)) {
        return abbr;
      }
    }
  }
  return null;
}

/**
 * Finds the current game's official "Inactives" article from a club's `/rss/news` XML feed,
 * rejecting prior-week inactive articles by checking both `Week N` tags and publish window `[kickoff - 12h, kickoff + 6h]`.
 */
export function discoverOfficialClubInactivesRssItem(rssXml = '', { kickoffMs = 0, week = null } = {}) {
  if (!rssXml || typeof rssXml !== 'string') return null;
  const blocks = rssXml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const minPub = Number.isFinite(kickoffMs) && kickoffMs > 0 ? kickoffMs - 12 * 3_600_000 : 0;
  const maxPub = Number.isFinite(kickoffMs) && kickoffMs > 0 ? kickoffMs + 6 * 3_600_000 : Infinity;

  for (const block of blocks) {
    const title = decodeHtmlEntitiesBasic((block.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const link = decodeHtmlEntitiesBasic((block.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '')
      .replace(/<[^>]+>/g, '')
      .trim();
    const rawDescription = decodeHtmlEntitiesBasic((block.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || '');
    const rawContentEncoded = decodeHtmlEntitiesBasic(
      (block.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/i) || [])[1] || ''
    );
    const description = rawDescription
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const pubRaw = decodeHtmlEntitiesBasic((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '').trim();

    const combined = `${title} ${link} ${description}`;
    if (!/\binactives?\b/i.test(combined)) continue;
    if (!/^https?:\/\//i.test(link)) continue;

    // Guard against matching a prior week's inactives article
    if (Number.isFinite(Number(week)) && Number(week) > 0) {
      const wkMatches = [...`${title} ${link}`.matchAll(/\bweek[\s-]*(\d{1,2})\b/gi)].map(m => Number(m[1]));
      if (wkMatches.length > 0 && !wkMatches.includes(Number(week))) {
        continue;
      }
    }

    const pubMs = pubRaw ? Date.parse(pubRaw) : NaN;
    if (Number.isFinite(pubMs) && kickoffMs > 0 && (pubMs < minPub || pubMs > maxPub)) {
      continue;
    }

    return {
      title,
      url: link.startsWith('http://') ? `https://${link.slice(7)}` : link,
      description,
      inlineHtml: rawContentEncoded || rawDescription || '',
      publishedAt: Number.isFinite(pubMs) ? new Date(pubMs).toISOString() : new Date().toISOString(),
      pubMs: Number.isFinite(pubMs) ? pubMs : null
    };
  }
  return null;
}

/**
 * Deterministically parses an official NFL club's unstructured "Inactives" article HTML or text
 * (e.g. `49ers.com/news/...` or `vikings.com/news/...`) for ANY NFL team (49ers or Opponent):
 *  - Truncates cleanly before `"Related Content"` / `"More News"` footer links so prior-week headlines
 *    never contaminate the current week's roster!
 *  - Supports colon-less headings (`<h3>Vikings Inactives</h3>`), dual-team articles (scoping strictly to
 *    `teamAbbr`/`teamName` and stopping at the opposing team's header), `(3rd QB)` notation, and standalone
 *    structured `POS First Last` list items (catching newly elevated PS players & server-side Worker parsing).
 */
export function parseOfficialClubInactivesArticle(
  htmlOrText = '',
  candidatePlayers = [],
  { week = null, teamAbbr = null, teamName = null } = {}
) {
  if (!htmlOrText || typeof htmlOrText !== 'string') {
    return { inactives: [], activeKeys: new Set(), emergencyQbKeys: new Set(), officialPosted: false };
  }

  let cleaned = String(htmlOrText)
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<!--?\[(?:if\b[^\]]*|endif)\](?:--)?>/gi, ' ')
    .replace(/<(?:nav|header|footer|aside)\b[\s\S]*?<\/(?:nav|header|footer|aside)>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(?:p|li|div|h1|h2|h3|h4|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  cleaned = decodeHtmlEntitiesBasic(cleaned).replace(/\u00a0/g, ' ');

  // Strip navigation chrome before the article headline/date if full HTML page
  let bodyStartIdx = 0;
  const copiedMarker = cleaned.indexOf('Copied!');
  if (copiedMarker > 0 && copiedMarker < cleaned.length - 80) {
    const preWindow = cleaned.slice(Math.max(0, copiedMarker - 260), copiedMarker);
    bodyStartIdx = preWindow.length + 1;
    cleaned = `${preWindow}\n${cleaned.slice(copiedMarker + 7)}`;
  }

  // CRITICAL: Cut off before footer "Related Content" / "More News" cards referencing prior weeks!
  // Note: Some clubs (e.g. atlantafalcons.com) embed an inline "Related Links" card *above* their inactives list,
  // so only cut at "Related Links" if no inactives list header appears after it.
  const hardFooterRe = /\b(?:Related Content|Related Stories|More News|Recommended For You|Up Next|Latest Videos)\b/i;
  const hardFooterMatch = hardFooterRe.exec(cleaned);
  if (hardFooterMatch && hardFooterMatch.index > 120) {
    cleaned = cleaned.slice(0, hardFooterMatch.index);
  }
  const relLinksMatch = /\bRelated Links\b/i.exec(cleaned);
  if (relLinksMatch && relLinksMatch.index > 120) {
    const tailAfterRelLinks = cleaned.slice(relLinksMatch.index);
    const hasInactivesListAfterRelLinks =
      /\b(?:view\s+all|here\s+(?:are|is|'s|’s)|below\s+(?:are|is)|inactives?\s*(?:below|list)?\s*:)/i.test(
        tailAfterRelLinks
      );
    if (!hasInactivesListAfterRelLinks) {
      cleaned = cleaned.slice(0, relLinksMatch.index);
    }
  }

  if (Number.isFinite(Number(week)) && Number(week) > 0) {
    const leadHeader = cleaned.slice(0, 320);
    const headerWks = [...leadHeader.matchAll(/\bweek[\s-]*(\d{1,2})\b/gi)].map(m => Number(m[1]));
    if (headerWks.length > 0 && !headerWks.includes(Number(week))) {
      return { inactives: [], activeKeys: new Set(), activeNames: [], emergencyQbKeys: new Set(), officialPosted: false };
    }
  }

  const matchers = buildCandidateMatchers(candidatePlayers);
  const inactiveMap = new Map();
  const activeKeys = new Set();
  const activeNameByKey = new Map();
  const emergencyQbKeys = new Set();
  const targetCanon = teamAbbr ? normalizeCanonicalTeamAbbr(teamAbbr) : null;
  const targetHints = getTeamHeaderHints(targetCanon, teamName);

  // Locate explicit "Here are / Here's / Below is / Below are / View all / announced ... inactive(s)" OR colon-less "Vikings Inactives\n" headings
  const listHeaderGlobalRe =
    /(?:^|\n)[ \t]*(?:[^\w\n]{0,6}[ \t]*)?(?:(?:(?:before\s+kickoff,?\s+)?(?:here\s+(?:are|is)|here['’]s|below\s+(?:are|is)|view\s+all|check\s+out|full\s+list\s+of)[^.\n]{0,105}?\binactive(?:s|\s+players?)?(?:\s+players?|\s+list|\s+below)?[^:\n]{0,65}:?)|(?:(?:today'?s|game[\s-]?day|week\s*\d+|official|[a-z0-9 .'-]{2,38})\s+inactive(?:s|\s+players?)(?:\s+players?|\s+list|\s+for\s+[^\n:]{2,45}|\s+below)?\s*:?)|(?:inactives?\s*:?)|(?:[^\n]{0,95}\b(?:announced|declared|released)\s+(?:their\s+|the\s+)?(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+)?(?:following\s+)?inactive\s+players?\b[^:\n]{0,85}:)|(?:[^\n]{0,75}\bdeclared\s+the\s+following\s+players?\s+inactive\b[^:\n]*:?)|(?:[^\n]{0,40}\b(?:the\s+)?following\s+(?:[a-z0-9 .'-]{0,28}\s+)?players?\s+(?:are|will\s+be|won['’]?t\s+suit\s+up|are\s+inactive)\b[^:\n]*:?))[ \t]*(?=\n|:|$)/gim;

  const headerMatches = [];
  let hm;
  while ((hm = listHeaderGlobalRe.exec(cleaned)) !== null) {
    const rawHeader = hm[0].replace(/^[^\w]+/, '').trim();
    // Skip headline-like long sentences (>110 chars) that don't end with ":" and aren't explicit list introducers
    if (
      rawHeader.length > 110 &&
      !rawHeader.endsWith(':') &&
      !/\b(?:here\s+(?:are|is)|here['’]s|below\s+(?:are|is)|view\s+all|declared\s+the\s+following|following\s+(?:[a-z0-9 .'-]{0,28}\s+)?players?|announced\s+(?:their\s+|the\s+)?(?:\w+\s+)?inactive\s+players?)\b/i.test(
        rawHeader
      )
    ) {
      continue;
    }
    const preVsHeader = rawHeader.split(/\b(?:vs\.?|versus|against|at)\b/i)[0] || rawHeader;
    headerMatches.push({
      text: rawHeader,
      index: hm.index,
      endIndex: hm.index + hm[0].length,
      inBody: hm.index >= bodyStartIdx,
      detectedTeam: detectTeamAbbrInHeading(preVsHeader),
      mentionsBothTeams: /\b(?:vs\.?|versus|against|at)\b/i.test(rawHeader) && Boolean(detectTeamAbbrInHeading(rawHeader.split(/\b(?:vs\.?|versus|against|at)\b/i)[1] || ''))
    });
  }

  // Prefer in-body list headers over the page title above "Copied!" when body headers exist
  const bodyHeaders = headerMatches.filter(h => h.inBody);
  const candidateHeaders = bodyHeaders.length > 0 ? bodyHeaders : headerMatches;

  // Pick the best matching list header (preferring target team's heading on dual-team articles and
  // NEVER falling back to an explicit opposing team's header like "Chargers Inactives" when parsing Raiders!)
  let chosenHeader = null;
  if (candidateHeaders.length > 0) {
    if (targetCanon && targetHints.length > 0) {
      const strictTeamMatch = candidateHeaders.find(
        h =>
          h.detectedTeam === targetCanon &&
          !h.mentionsBothTeams
      );
      if (strictTeamMatch) {
        chosenHeader = strictTeamMatch;
      } else {
        chosenHeader =
          candidateHeaders.find(h => !h.detectedTeam || h.detectedTeam === targetCanon) ||
          null;
      }
    } else {
      chosenHeader = candidateHeaders[0];
    }
  }

  // Fallback to inline mid-paragraph "Here are / Here's / Below is / View all ... inactives:" matcher if line-anchored didn't hit
  if (!chosenHeader) {
    const inlineListHeaderRe =
      /(?:(?:before\s+kickoff,?\s+)?(?:here\s+(?:are|is)|here['’]s|below\s+(?:are|is)|view\s+all|check\s+out|full\s+list\s+of)[^.\n]{0,105}?\binactive(?:s|\s+players?)?(?:\s+players?|\s+list|\s+below)?[^:\n]{0,65}?:|\b(?:today'?s|game[\s-]?day|week\s*\d+|official|[a-z0-9 .'-]{2,32})\s+inactive(?:s|\s+players?)(?:\s+list|\s+for\s+[^\n:]{2,45}|\s+below)?\s*:|\b(?:announced|declared)\s+(?:their\s+|the\s+)?(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|\d+)\s+)?inactive\s+players?\b[^:\n]{0,85}:|\bdeclared\s+the\s+following\s+players?\s+inactive\b[^:\n]*:?|\b(?:the\s+)?following\s+(?:[a-z0-9 .'-]{0,28}\s+)?players?\s+(?:are|will\s+be)\s+inactive\b[^:\n]*:?)/gi;
    let im;
    while ((im = inlineListHeaderRe.exec(cleaned)) !== null) {
      const preVs = im[0].split(/\b(?:vs\.?|versus|against|at)\b/i)[0] || im[0];
      const detTeam = detectTeamAbbrInHeading(preVs);
      if (targetCanon && detTeam && detTeam !== targetCanon) continue;
      chosenHeader = {
        text: im[0],
        index: im.index,
        endIndex: im.index + im[0].length,
        inBody: im.index >= bodyStartIdx,
        detectedTeam: detTeam
      };
      if (chosenHeader.inBody) break;
    }
  }

  // Fallback for headline-only dual-team articles (e.g. chiefs.com: "Week 14 Inactive Players | Chiefs vs. Bengals\n...\nCopied!\nKansas City Chiefs\n7 K Harrison Butker...")
  if (!chosenHeader && /\binactives?\b|\binactive\s+players?\b/i.test(cleaned.slice(0, Math.max(320, bodyStartIdx + 40)))) {
    const bodyText = cleaned.slice(bodyStartIdx);
    const bodyLines = bodyText.split('\n');
    let offset = bodyStartIdx;
    for (const rawLine of bodyLines) {
      const trimmed = rawLine.replace(/:$/, '').trim();
      const subTeam =
        trimmed && trimmed.length <= 42 && trimmed.split(/\s+/).length <= 4 && !/\b(?:vs\.?|at|against|\d{1,2})\b/i.test(trimmed)
          ? detectTeamAbbrInHeading(trimmed)
          : null;
      if (subTeam && (!targetCanon || subTeam === targetCanon)) {
        chosenHeader = {
          text: trimmed,
          index: offset,
          endIndex: offset + rawLine.length,
          inBody: true,
          detectedTeam: subTeam
        };
        break;
      }
      offset += rawLine.length + 1;
    }
  }

  // Determine end boundary of chosen list block (stop at any subsequent opposing team's inactives heading!)
  let listBlockEnd = chosenHeader ? chosenHeader.endIndex + 2200 : 0;
  if (chosenHeader) {
    for (const h of headerMatches) {
      if (h.index > chosenHeader.endIndex) {
        if (targetCanon && h.detectedTeam && h.detectedTeam !== targetCanon) {
          listBlockEnd = Math.min(listBlockEnd, h.index);
          break;
        }
        if (!targetCanon && h.detectedTeam && chosenHeader.detectedTeam && h.detectedTeam !== chosenHeader.detectedTeam) {
          listBlockEnd = Math.min(listBlockEnd, h.index);
          break;
        }
      }
    }
  }

  const prosePart = chosenHeader ? cleaned.slice(0, chosenHeader.index) : cleaned;
  const listPart = chosenHeader ? cleaned.slice(chosenHeader.endIndex, listBlockEnd) : '';

  const POS_TOKEN =
    '(?:QB|RB|FB|WR|TE|OL|OT|OG|C|T|G|DL|DE|DT|NT|EDGE|LB|ILB|OLB|CB|DB|S|FS|SS|K|PK|P|LS|Quarterback|Running Back|Fullback|Wide Receiver|Tight End|Offensive Lineman|Offensive Tackle|Tackle|Offensive Guard|Guard|Center|Defensive Lineman|Defensive End|Defensive Tackle|Nose Tackle|Edge Rusher|Edge|Linebacker|Inside Linebacker|Outside Linebacker|Cornerback|Defensive Back|Safety|Free Safety|Strong Safety|Kicker|Punter|Long Snapper)';
  const JERSEY_PREFIX = '(?:(?:No\\.?|#)\\s*)?(\\d{1,2})\\s+';
  const PLAYER_NAME_PATTERN =
    "([A-Z][A-Za-z'’.-]+(?:\\s+[A-Z][A-Za-z'’.-]+){1,2}(?:,?\\s+(?:Jr\\.?|Sr\\.?|II|III|IV|V))?)";
  const POS_LINE_RE = new RegExp(
    `^(?:[-•*]\\s*)?(?:${JERSEY_PREFIX})?(${POS_TOKEN})(?:\\s*\\/\\s*${POS_TOKEN})?\\s+(?:${JERSEY_PREFIX})?${PLAYER_NAME_PATTERN}\\b(.*)$`
  );
  const NAME_POS_LINE_RE = new RegExp(
    `^(?:[-•*]\\s*)?(?:${JERSEY_PREFIX})?${PLAYER_NAME_PATTERN}\\s*(?:,\\s*|\\(\\s*|\\s+[-–—]\\s+)(${POS_TOKEN})(?:\\s*\\/\\s*${POS_TOKEN})?\\)?(.*)$`
  );
  const INLINE_POS_SPLIT_RE = new RegExp(
    `\\s+[-•*]\\s+(?=(?:(?:No\\.?|#)\\s*)?(?:\\d{1,2}\\s+)?(?:${POS_TOKEN})(?:\\s*\\/\\s*${POS_TOKEN})?\\s+[A-Z])`,
    'g'
  );
  const EMERGENCY_QB_TAG_RE =
    /\bemergency\s+(?:third|3rd)?\s*(?:quarterback|qb)\b|\(\s*(?:emergency\s+)?(?:3rd|third)\s*(?:quarterback|qb)\s*\)|\(\s*3qb\s*\)/i;

  const NON_PLAYER_PROSE_WORDS_RE = /\b(?:will\s+(?:not|be|play|miss|start|serve)|was|were|have|has|had|are|been|being|against|versus|sunday|monday|tuesday|wednesday|thursday|friday|saturday|quarterback|inactives?|active|game|week|season|roster|injury|report|photos?|gallery|download|view)\b/i;

  const extractListBlockForHeader = hdr => {
    if (!hdr) return { listPart: '', listBlockText: '', collectedListLines: [] };
    let blockEnd = hdr.endIndex + 2200;
    for (const h of headerMatches) {
      if (h.index > hdr.endIndex) {
        if (targetCanon && h.detectedTeam && h.detectedTeam !== targetCanon) {
          blockEnd = Math.min(blockEnd, h.index);
          break;
        }
        if (!targetCanon && h.detectedTeam && hdr.detectedTeam && h.detectedTeam !== hdr.detectedTeam) {
          blockEnd = Math.min(blockEnd, h.index);
          break;
        }
      }
    }
    const rawListPart = cleaned.slice(hdr.endIndex, blockEnd);
    const detectStandaloneTeamSubheading = ln => {
      const trimmed = String(ln || '').replace(/:$/, '').trim();
      if (!trimmed || trimmed.length > 48) return null;
      if (/\b(?:vs\.?|at|against|\d{1,2})\b/i.test(trimmed)) return null;
      if (trimmed.split(/\s+/).length > 5) return null;
      const abbr = detectTeamAbbrInHeading(trimmed);
      if (!abbr) return null;
      const stripped = trimmed
        .replace(/\binactives?\b|\binactive\s+players?\b|\blist\b|\bplayers?\b/gi, '')
        .trim()
        .toLowerCase();
      const aliases = [...(NFL_TEAM_NICKNAME_MAP[abbr] || []), ...getTeamHeaderHints(abbr)];
      return aliases.some(al => stripped === al || stripped.endsWith(` ${al}`) || stripped.startsWith(`${al} `))
        ? abbr
        : null;
    };

    let listLines = rawListPart
      .split(/\n+/)
      .flatMap(rawLn => rawLn.replace(INLINE_POS_SPLIT_RE, '\n').split('\n'))
      .map(l => l.trim())
      .filter(Boolean);

    if (targetCanon) {
      const firstPlayerLineIdx = listLines.findIndex(ln => POS_LINE_RE.test(ln) || NAME_POS_LINE_RE.test(ln));
      const targetSubIdx = listLines.findIndex(ln => detectStandaloneTeamSubheading(ln) === targetCanon);
      const firstOppSubIdx = listLines.findIndex(ln => {
        const st = detectStandaloneTeamSubheading(ln);
        return Boolean(st && st !== targetCanon);
      });
      // Only jump to a standalone team subheading if it actually precedes the player list (dual-team list like
      // "Here are the Week 14 Inactives for both teams:\nTENNESSEE TITANS\n...") — never jump past an already-started
      // target-team list to a photo-gallery caption below!
      const headerAlreadyScopedToTarget = hdr.detectedTeam === targetCanon && !hdr.mentionsBothTeams;
      if (
        targetSubIdx >= 0 &&
        (!headerAlreadyScopedToTarget || firstPlayerLineIdx < 0 || targetSubIdx < firstPlayerLineIdx)
      ) {
        listLines = listLines.slice(targetSubIdx + 1);
      } else if (firstOppSubIdx === 0) {
        listLines = [];
      }
    }

    const collected = [];
    for (const ln of listLines) {
      if (
        /^(?:Photos?:|View\s+the\s+.+\binactives?\b|Download\s+the\s+|Throwback\s+Thursday|Related\s+Links|\d+\s*\/\s*\d+$)/i.test(
          ln
        )
      ) {
        break;
      }
      const subHeadingTeam = detectStandaloneTeamSubheading(ln);
      if (
        collected.length >= 2 &&
        subHeadingTeam &&
        (!targetCanon || subHeadingTeam !== targetCanon)
      ) {
        break;
      }
      if (
        collected.length >= 2 &&
        /\binactives?\b/i.test(ln) &&
        ln.length <= 65 &&
        detectTeamAbbrInHeading(ln) &&
        (!targetCanon || detectTeamAbbrInHeading(ln) !== targetCanon)
      ) {
        break;
      }
      if (
        collected.length >= 3 &&
        ln.length > 140 &&
        !/\b(QB|RB|FB|WR|TE|OL|OT|OG|C|T|G|DL|DE|DT|NT|EDGE|LB|ILB|OLB|CB|DB|S|FS|SS|K|PK|P|LS)\b/.test(ln)
      ) {
        break;
      }
      collected.push(ln);
    }
    return { listPart: rawListPart, listBlockText: collected.join('\n'), collectedListLines: collected };
  };

  const populateInactivesFromList = ({ listBlockText, collectedListLines }) => {
    if (!listBlockText) return;
    for (const pm of matchers) {
      if (pm.regex.test(listBlockText)) {
        inactiveMap.set(pm.key, {
          name: pm.name,
          position: pm.position,
          jersey: pm.jersey,
          reason: ''
        });
        const emRe = new RegExp(
          `${pm.regex.source}[^\\n.;]{0,65}(?:\\bemergency\\s+(?:third|3rd)?\\s*(?:quarterback|qb)\\b|\\(\\s*(?:emergency\\s+)?(?:3rd|third)\\s*(?:quarterback|qb)\\s*\\)|\\(\\s*3qb\\s*\\))`,
          'i'
        );
        if (emRe.test(listBlockText)) {
          emergencyQbKeys.add(pm.key);
        }
      }
    }

    // Also parse structured `[No. NN] POS First Last` and `[#NN] First Last, POS` lines directly
    // (captures Saturday PS elevations & supports Worker calls without candidate list)
    for (const ln of collectedListLines) {
      if (ln.length > 130) continue;
      let rawPos = '';
      let rawName = '';
      let rawJersey = null;
      let tail = '';
      const mPosFirst = ln.match(POS_LINE_RE);
      if (mPosFirst) {
        rawJersey = mPosFirst[1] ?? mPosFirst[3] ?? null;
        rawPos = mPosFirst[2].trim();
        rawName = mPosFirst[4].replace(/,\s*(Jr\.?|Sr\.?|II|III|IV|V)$/i, ' $1').trim();
        tail = mPosFirst[5] || '';
      } else {
        const mNameFirst = ln.match(NAME_POS_LINE_RE);
        if (!mNameFirst) continue;
        rawJersey = mNameFirst[1] ?? null;
        rawName = mNameFirst[2].replace(/,\s*(Jr\.?|Sr\.?|II|III|IV|V)$/i, ' $1').trim();
        rawPos = mNameFirst[3].trim();
        tail = mNameFirst[4] || '';
      }
      if (NON_PLAYER_PROSE_WORDS_RE.test(rawName)) continue;
      const key = normalizeLookupName(rawName);
      if (!key) continue;
      const normPos = FULL_POS_TO_ABBR[rawPos.toLowerCase()] || rawPos.toUpperCase();
      const parsedJersey = rawJersey != null && /^\d{1,2}$/.test(String(rawJersey)) ? Number(rawJersey) : null;
      const parenReasonMatch = tail.match(/\(([^)]{2,40})\)/);
      const extractedTailReason = parenReasonMatch ? parenReasonMatch[1].trim() : '';
      if (!inactiveMap.has(key)) {
        inactiveMap.set(key, {
          name: rawName,
          position: normPos,
          jersey: parsedJersey,
          reason: extractedTailReason
        });
      } else {
        const existingInact = inactiveMap.get(key);
        if (extractedTailReason && !existingInact.reason) existingInact.reason = extractedTailReason;
        if (existingInact.jersey == null && parsedJersey != null) existingInact.jersey = parsedJersey;
      }
      if (EMERGENCY_QB_TAG_RE.test(tail)) {
        emergencyQbKeys.add(key);
      }
    }
  };

  // Try chosenHeader first; if it was an intro sentence above an inline Related Links box (e.g. atlantafalcons.com)
  // that yielded < 3 players, try any subsequent valid target-compatible header!
  let effectiveHeader = chosenHeader;
  if (chosenHeader) {
    populateInactivesFromList(extractListBlockForHeader(chosenHeader));
  }
  if (inactiveMap.size < 3 && candidateHeaders.length > 1) {
    for (const altHdr of candidateHeaders) {
      if (altHdr === chosenHeader) continue;
      if (targetCanon && altHdr.detectedTeam && altHdr.detectedTeam !== targetCanon) continue;
      inactiveMap.clear();
      emergencyQbKeys.clear();
      populateInactivesFromList(extractListBlockForHeader(altHdr));
      if (inactiveMap.size >= 3) {
        effectiveHeader = altHdr;
        break;
      }
    }
  }

  const effectiveProsePart = effectiveHeader && inactiveMap.size >= 3 ? cleaned.slice(0, effectiveHeader.index) : cleaned;

  // Also scan prose clauses for explicit active confirmations & individual ruled-out notes (excluding IR remainders)
  const clauses = splitTextIntoGameDayClauses(effectiveProsePart);
  const PROSE_POS_TOKEN =
    '(?:QB|RB|FB|WR|TE|OL|OT|OG|C|T|G|DL|DE|DT|NT|EDGE|LB|ILB|OLB|CB|DB|S|FS|SS|K|PK|P|LS|[Qq]uarterback|[Rr]unning\\s+[Bb]ack|[Ff]ullback|[Ww]ide\\s+[Rr]eceiver|[Tt]ight\\s+[Ee]nd|[Oo]ffensive\\s+[Ll]ineman|[Oo]ffensive\\s+[Tt]ackle|[Tt]ackle|[Oo]ffensive\\s+[Gg]uard|[Gg]uard|[Cc]enter|[Dd]efensive\\s+[Ll]ineman|[Dd]efensive\\s+[Ee]nd|[Dd]efensive\\s+[Tt]ackle|[Nn]ose\\s+[Tt]ackle|[Ee]dge\\s+[Rr]usher|[Ee]dge|[Ll]inebacker|[Ii]nside\\s+[Ll]inebacker|[Oo]utside\\s+[Ll]inebacker|[Cc]ornerback|[Dd]efensive\\s+[Bb]ack|[Ss]afety|[Ff]ree\\s+[Ss]afety|[Ss]trong\\s+[Ss]afety|[Kk]icker|[Pp]unter|[Ll]ong\\s+[Ss]napper)';
  const posNameGlobalRe = new RegExp(
    `\\b(${PROSE_POS_TOKEN})\\s+${PLAYER_NAME_PATTERN}\\b`,
    'g'
  );

  for (const idxStr of Object.keys(clauses)) {
    const idxNum = Number(idxStr);
    const clause = clauses[idxNum];
    const nextClause = clauses[idxNum + 1] || '';
    const nextNextClause = clauses[idxNum + 2] || '';
    if (/\bremain(?:s)?\s+on\s+injured\s+reserve\b|\bplaced\s+(?:on|in)\s+(?:injured\s+reserve|ir)\b/i.test(`${clause}. ${nextClause}`)) {
      continue;
    }

    const isActiveConfirm =
      /\b(are\s+(?:all\s+|both\s+)?(?:also\s+)?(?:active|available|playing|good\s+to\s+go)|is\s+(?:also\s+)?(?:officially\s+)?(?:active|available)|also\s+active|active\s+vs\.?|active\s+against|will\s+be\s+active|officially\s+active|also\s+have\s+[a-z0-9 .'-]{2,36}\s+available|welcome\s+back|set\s+to\s+make\s+his\s+[a-z0-9 ]*debut|returns?\s*,?\s+[a-z .'-]+active|will\s+(?:all\s+|both\s+)?play(?:\s+(?:today|tonight|sunday|monday|thursday|saturday))?|will\s+return(?:\s+to\s+(?:the\s+)?(?:lineup|action|field))?(?!\s+(?:to\s+practice|next\s+week|in\s+week\s*\d+|from\s+(?:ir|injured\s+reserve)\s+(?:in|next))))\b/i.test(
        clause
      ) && !/\b(?:inactive|not available|unavailable|ruled out|not active|not suiting up|won['’]?t\s+play|will\s+not\s+play)\b/i.test(clause.replace(/\binactives?\s+week\b/gi, '').replace(/\bweek\s*\d+\s+inactives?\b/gi, ''));

    const isExplicitOutSafe =
      !isActiveConfirm &&
      /\b(ruled out|is inactive|are inactive|officially inactive|among\s+(?:the\s+|today['’]?s\s+)?(?:team['’]?s\s+)?inactives|join(?:s|ing)?\s+[^.;]{0,40}\b(?:as\s+inactives|on\s+(?:today['’]?s\s+)?(?:the\s+)?inactive\s+list)|downgraded[^.;]*to out|will not play|won['’]?t play)\b/i.test(clause) &&
      !/\bentered week\s*\d+\s+with\b/i.test(clause) &&
      !new RegExp(`\\b(?:not|${GD_NEG_CONTRACTION_SRC}|never)\\s+(?:yet\\s+)?(?:been\\s+)?(?:among\\s+[^.;]{0,25})?(?:ruled\\s+out|inactive)\\b`, 'i').test(clause);

    // Handle multi-sentence pattern: "The 49ers will have several key players available on Sunday, including T Trent Williams, LB Dre Greenlaw ... All five entered the matchup listed as questionable, [but] are active"
    const nextConfirmsAllActive =
      /\bavailable on (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|gameday)\b/i.test(clause) &&
      /\b(?:are|is)\s+(?:all\s+|both\s+)?active\b/i.test(`${nextClause} ${nextNextClause}`);

    for (const pm of matchers) {
      if (!pm.regex.test(clause)) continue;
      if (inactiveMap.has(pm.key)) continue;
      if (isActiveConfirm || nextConfirmsAllActive) {
        activeKeys.add(pm.key);
        activeNameByKey.set(pm.key, pm.name);
      } else if (isExplicitOutSafe && !activeKeys.has(pm.key)) {
        inactiveMap.set(pm.key, {
          name: pm.name,
          position: pm.position,
          jersey: pm.jersey,
          reason: ''
        });
      }
    }

    // Also extract `POS First Last` active & prose-only inactive names directly (works in Worker mode when `candidatePlayers` is empty!)
    if (isActiveConfirm || nextConfirmsAllActive) {
      posNameGlobalRe.lastIndex = 0;
      let am;
      while ((am = posNameGlobalRe.exec(clause)) !== null) {
        const rawPosTok = String(am[1] || '').trim();
        const rawActName = String(am[2] || '').replace(/,\s*(Jr\.?|Sr\.?|II|III|IV|V)$/i, ' $1').trim();
        if (!rawActName || NON_PLAYER_PROSE_WORDS_RE.test(rawActName)) continue;
        // Require uppercase position abbr (QB/WR/OL) or full lowercase position word (quarterback/wide receiver)
        if (rawPosTok.length <= 4 && rawPosTok !== rawPosTok.toUpperCase()) continue;
        const ak = normalizeLookupName(rawActName);
        if (!ak || inactiveMap.has(ak)) continue;
        activeKeys.add(ak);
        if (!activeNameByKey.has(ak)) activeNameByKey.set(ak, rawActName);
      }
    } else if (isExplicitOutSafe && inactiveMap.size < 3) {
      // Prose-only official club articles (e.g. denverbroncos.com: "Quarterback Sam Ehlinger, safety Taylor Rapp, ... are inactive for the game.")
      posNameGlobalRe.lastIndex = 0;
      let om;
      while ((om = posNameGlobalRe.exec(clause)) !== null) {
        const rawPosTok = String(om[1] || '').trim();
        const rawOutName = String(om[2] || '').replace(/,\s*(Jr\.?|Sr\.?|II|III|IV|V)$/i, ' $1').trim();
        if (!rawOutName || NON_PLAYER_PROSE_WORDS_RE.test(rawOutName)) continue;
        if (rawPosTok.length <= 4 && rawPosTok !== rawPosTok.toUpperCase()) continue;
        if (!/^[A-Z]/.test(rawOutName)) continue;
        const okKey = normalizeLookupName(rawOutName);
        if (!okKey || activeKeys.has(okKey) || inactiveMap.has(okKey)) continue;
        const normPos = FULL_POS_TO_ABBR[rawPosTok.toLowerCase()] || rawPosTok.toUpperCase();
        inactiveMap.set(okKey, {
          name: rawOutName,
          position: normPos,
          jersey: null,
          reason: ''
        });
      }
    }

    // Check prose emergency 3rd QB declarations ("Ehlinger will serve as the Broncos' emergency third quarterback")
    if (EMERGENCY_QB_TAG_RE.test(clause)) {
      for (const [ik, entry] of inactiveMap.entries()) {
        const sur = String(entry.name || '').replace(/\b(Jr\.?|Sr\.?|II|III|IV|V)\b\.?/gi, '').trim().split(/\s+/).pop();
        if (sur && sur.length >= 4 && new RegExp(`\\b${sur.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(clause)) {
          emergencyQbKeys.add(ik);
        }
      }
    }
  }

  // Enrich injury reason from prose parentheticals (e.g. "DB Deommodore Lenoir (knee) is inactive") when list line omitted it
  for (const [ik, entry] of inactiveMap.entries()) {
    if (entry.reason && !isNonMedicalScratchReason(entry.reason)) continue;
    const escapedNm = String(entry.name || '')
      .replace(/\b(Jr\.?|Sr\.?|II|III|IV|V)\b\.?/gi, '')
      .trim()
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      .replace(/\s+/g, '\\s+');
    if (!escapedNm || escapedNm.length < 4) continue;
    const parenInj = effectiveProsePart.match(new RegExp(`\\b${escapedNm}(?:\\s+(?:Jr\\.?|Sr\\.?|II|III|IV|V))?\\s*\\(([^)]{2,32})\\)`, 'i'));
    if (parenInj && parenInj[1]) {
      const bodyPart = extractMedicalBodyPartFromClause(`(${parenInj[1]})`);
      if (bodyPart) entry.reason = bodyPart;
    }
  }

  // Ensure list-confirmed inactives always take precedence over ambiguous headline/prose mentions
  for (const k of inactiveMap.keys()) {
    activeKeys.delete(k);
    activeNameByKey.delete(k);
  }

  const inactives = [...inactiveMap.values()];
  return {
    inactives,
    activeKeys,
    activeNames: [...activeNameByKey.values()],
    emergencyQbKeys,
    officialPosted: inactives.length >= 3
  };
}

/**
 * Parses RotoWire's structured league-wide NFL Inactives HTML (`rotowire.com/football/inactives.php`)
 * into per-team `{ [teamAbbr]: [{ name, position, reason }] }` arrays for both 49ers and Opponent.
 */
export function parseRotoWireInactivesHtml(html = '', targetTeams = null, { expectedWeek = null } = {}) {
  const byTeam = {};
  if (!html || typeof html !== 'string') return byTeam;
  // Guard against stale prior-week RotoWire pages before T-90m (e.g., Week 12 still displayed on Week 13 morning):
  // if the page title/H1 explicitly states a different NFL Week number than `expectedWeek`, reject the stale scrape!
  const expWkNum = Number(expectedWeek);
  if (Number.isFinite(expWkNum) && expWkNum > 0) {
    const pageHead = html.slice(0, 8000);
    const titleH1Matches = [...pageHead.matchAll(/<(?:title|h1)\b[^>]*>([\s\S]{0,240}?)<\/(?:title|h1)>/gi)];
    const headText = titleH1Matches.length > 0 ? titleH1Matches.map(m => m[1]).join(' ') : pageHead.slice(0, 1200);
    const wkMatches = [...headText.matchAll(/\bweek\s+(\d{1,2})\b/gi)].map(m => Number(m[1]));
    if (wkMatches.length > 0 && !wkMatches.includes(expWkNum)) {
      return byTeam;
    }
  }
  const filterSet = Array.isArray(targetTeams) && targetTeams.length > 0
    ? new Set(targetTeams.map(t => normalizeCanonicalTeamAbbr(t)))
    : null;

  // Bounded lookahead prevents crossing into the next team's logo block while tolerating wider markup up to 1200 chars
  const blockRe =
    /images\/teamlogo\/football\/([A-Z]{2,3})\.svg(?:(?!images\/teamlogo\/football\/)[\s\S]){0,1200}?<ul\s+class="list[^"]*"[^>]*>([\s\S]*?)<\/ul>/gi;
  let match;
  while ((match = blockRe.exec(html)) !== null) {
    const abbr = normalizeCanonicalTeamAbbr(match[1]);
    if (filterSet && !filterSet.has(abbr)) continue;
    const ulBody = match[2] || '';
    const liMatches = [...ulBody.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)];
    const players = [];
    for (const li of liMatches) {
      const inner = li[1] || '';
      const posRaw = decodeHtmlEntitiesBasic((inner.match(/<span[^>]*>([\s\S]*?)<\/span>/i) || [])[1] || '')
        .replace(/<[^>]+>/g, '')
        .trim();
      const linkNameRaw = decodeHtmlEntitiesBasic((inner.match(/<a[^>]*>([\s\S]*?)<\/a>/i) || [])[1] || '')
        .replace(/<[^>]+>/g, '')
        .trim();
      const plainFallback = !linkNameRaw
        ? decodeHtmlEntitiesBasic(inner.replace(/<span[^>]*>[\s\S]*?<\/span>/gi, '').replace(/<[^>]+>/g, ' '))
            .replace(/\s+/g, ' ')
            .trim()
        : '';
      const nameRaw = linkNameRaw || plainFallback;
      if (!nameRaw || nameRaw.length < 3 || /^none$/i.test(nameRaw)) continue;
      players.push({
        name: nameRaw,
        position: posRaw || 'ATH',
        reason: ''
      });
    }
    if (players.length > 0) {
      byTeam[abbr] = players;
    }
  }
  return byTeam;
}

/**
 * Parses ESPN's Core Event Competitor Roster JSON
 * (`sports.core.api.espn.com/v2/sports/football/leagues/nfl/events/{gameId}/competitions/{gameId}/competitors/{teamId}/roster`)
 * Strictly guards against pre-T-90m empty/all-active/all-inactive states (requires >=40 total entries & 3..12 inactives).
 */
export function parseEspnCoreEventRosterInactives(rosterJson = null, candidatePlayers = []) {
  const empty = { inactives: [], activeKeys: new Set(), activeNames: [], activePlayerIds: [], officialPosted: false };
  const entries = Array.isArray(rosterJson?.entries)
    ? rosterJson.entries
    : Array.isArray(rosterJson?.roster)
      ? rosterJson.roster
      : [];
  if (entries.length < 40) return empty;

  const candByKey = new Map();
  const candById = new Map();
  for (const p of candidatePlayers || []) {
    const k = normalizeLookupName(p?.name || p?.fullName || p?.displayName || '');
    if (k) candByKey.set(k, p);
    const pid = p?.id ?? p?.playerId;
    if (pid != null && pid !== '') candById.set(String(pid), p);
  }

  let activeTrueCount = 0;
  let dnpFalseCount = 0;
  let dnpTrueCount = 0;
  for (const entry of entries) {
    if (entry?.active === true) activeTrueCount += 1;
    if (entry?.didNotPlay === false) dnpFalseCount += 1;
    if (entry?.didNotPlay === true) dnpTrueCount += 1;
  }
  // During/after a game ESPN Core Event Roster sets `active: false` on ALL 56 entries while
  // accurately tracking `didNotPlay: true` (inactive/DNP) vs `didNotPlay: false` (played).
  const useDidNotPlayMode = activeTrueCount < 35 && dnpFalseCount >= 35;

  const inactives = [];
  const activeKeys = new Set();
  const activeNames = [];
  const activePlayerIdSet = new Set();

  for (const entry of entries) {
    const athlete = entry?.athlete && typeof entry.athlete === 'object' ? entry.athlete : entry;
    const pid = entry?.playerId != null ? String(entry.playerId) : athlete?.id != null ? String(athlete.id) : '';
    const rawName = String(entry?.displayName || entry?.fullName || athlete?.displayName || athlete?.fullName || '').trim();
    const matchCand = (pid && candById.get(pid)) || candByKey.get(normalizeLookupName(rawName)) || null;
    const resolvedName = matchCand?.name || rawName;
    const k = normalizeLookupName(resolvedName);
    if (!k && !pid) continue;
    const statusText = String(
      entry?.status?.name || entry?.status?.type || athlete?.status?.name || athlete?.status?.type || ''
    ).toLowerCase();
    if (/injured[\s_-]?reserve|reserve|pup|nfi|suspended|practice|waived|free[\s_-]?agent/i.test(statusText)) continue;

    const isEntryInactive = useDidNotPlayMode ? entry.didNotPlay === true : entry.active === false;
    const isEntryActive = useDidNotPlayMode ? entry.didNotPlay === false : entry.active === true;

    if (isEntryInactive) {
      inactives.push({
        playerId: pid || (matchCand?.id != null ? String(matchCand.id) : null),
        name: resolvedName,
        position: matchCand?.position || entry?.position?.abbreviation || athlete?.position?.abbreviation || 'ATH',
        jersey: entry?.jersey != null && entry.jersey !== '' ? Number(entry.jersey) : (matchCand?.jersey ?? null),
        reason: ''
      });
    } else if (isEntryActive) {
      if (pid) activePlayerIdSet.add(pid);
      if (k && !activeKeys.has(k)) {
        activeKeys.add(k);
        activeNames.push(resolvedName);
      }
    }
  }

  // NFL game-day inactives are 4–8 (up to 12 with elevations/emergency QB); reject 0..2 or >12 bogus states
  const officialPosted = inactives.length >= 3 && inactives.length <= 12;
  return {
    inactives: officialPosted ? inactives : [],
    activeKeys: officialPosted ? activeKeys : new Set(),
    activeNames: officialPosted ? activeNames : [],
    activePlayerIds: officialPosted ? [...activePlayerIdSet] : [],
    officialPosted,
    usedDidNotPlayMode: useDidNotPlayMode
  };
}

/**
 * Reconciles Sleeper's CORS-enabled NFL player status feed (`api.sleeper.app/v1/players/nfl`)
 * strictly against the team's known active 53-man roster during the pre-kickoff 90-minute window.
 * Catches healthy scratches (Coach's Decision) while guarding against Friday-Out false positives
 * before official T-90m inactives have actually dropped!
 */
export function extractSleeperGameDaySignals(
  sleeperPlayersObj = null,
  teamAbbr = 'SF',
  activeRosterPlayers = [],
  injuryReportRows = []
) {
  if (!sleeperPlayersObj || typeof sleeperPlayersObj !== 'object') {
    return { inactives: [], activeKeys: new Set(), officialPosted: false };
  }
  const canonTeam = normalizeCanonicalTeamAbbr(teamAbbr);
  const sleeperTeamVariants = new Set([canonTeam]);
  if (canonTeam === 'WAS') sleeperTeamVariants.add('WSH');
  if (canonTeam === 'LAR') sleeperTeamVariants.add('LA');
  if (canonTeam === 'JAX') sleeperTeamVariants.add('JAC');

  const active53ByKey = new Map();
  for (const p of activeRosterPlayers || []) {
    if (p?.rosterBucket && p.rosterBucket !== 'active') continue;
    const k = normalizeLookupName(p?.name || p?.fullName || '');
    if (k) active53ByKey.set(k, p);
  }
  const injByKey = new Map();
  const preDeclaredOutKeys = new Set();
  const preDeclaredQuestionableKeys = new Set();
  for (const r of injuryReportRows || []) {
    const st = String(r?.preGameStatus || r?.gameStatus || r?.status || '').trim();
    if (/injured reserve|\bir\b|suspended|pup/i.test(st)) continue;
    const k = normalizeLookupName(r?.name || '');
    if (!k) continue;
    injByKey.set(k, r);
    const stLower = st.toLowerCase();
    if (stLower === 'out' || stLower === 'inactive') preDeclaredOutKeys.add(k);
    else if (stLower === 'questionable' || stLower === 'doubtful') preDeclaredQuestionableKeys.add(k);
  }

  const inactives = [];
  const activeCandidateKeys = new Set();
  const seenKeys = new Set();
  let newGameDayScratchCount = 0;
  let stillQuestionableInSleeperCount = 0;

  for (const sp of Object.values(sleeperPlayersObj)) {
    if (!sp || !sleeperTeamVariants.has(normalizeCanonicalTeamAbbr(sp.team || ''))) continue;
    if (sp.status !== 'Active') continue;
    const fullName = String(sp.full_name || `${sp.first_name || ''} ${sp.last_name || ''}`).trim();
    const k = normalizeLookupName(fullName);
    if (!k || seenKeys.has(k)) continue;
    // Strictly require match against active 53-man roster or active-roster injury report (excludes Practice Squad)
    const rosterMatch = active53ByKey.get(k) || injByKey.get(k);
    if (!rosterMatch) continue;
    seenKeys.add(k);

    const injSt = String(sp.injury_status || '').trim().toLowerCase();
    if (injSt === 'out' || injSt === 'na' || injSt === 'inactive') {
      if (!preDeclaredOutKeys.has(k)) newGameDayScratchCount += 1;
      inactives.push({
        name: rosterMatch.name || fullName,
        position: rosterMatch.position || sp.position || 'ATH',
        jersey: rosterMatch.jersey ?? (sp.number != null ? Number(sp.number) : null),
        reason: sp.injury_body_part || sp.injury_notes || ''
      });
    } else if (injSt === 'questionable' || injSt === 'doubtful') {
      if (preDeclaredQuestionableKeys.has(k)) stillQuestionableInSleeperCount += 1;
    } else if (!injSt) {
      activeCandidateKeys.add(k);
    }
  }

  // Prevent Friday-Out false positives: if a team already ruled 3+ players Out on Friday, Sleeper still
  // reflects those Friday Outs at T-90m BEFORE game-day inactives post. Require at least 1 new game-day
  // scratch (or no Friday Outs on the ledger) and do not finalize while Questionables remain unresolved without >=2 new scratches.
  const allOnlyPreDeclaredOuts = preDeclaredOutKeys.size > 0 && newGameDayScratchCount === 0;
  const officialPosted =
    inactives.length >= 3 &&
    !allOnlyPreDeclaredOuts &&
    !(stillQuestionableInSleeperCount > 0 && newGameDayScratchCount < 2);

  return {
    inactives,
    activeKeys: officialPosted ? activeCandidateKeys : new Set(),
    officialPosted
  };
}

const UNAMBIGUOUS_BODY_PART_RE =
  /\b(right\s+lower[\s-]leg|left\s+lower[\s-]leg|lower[\s-]leg|upper[\s-]leg|right\s+leg|left\s+leg|fibula|tibia|right\s+shoulder|left\s+shoulder|shoulder|right\s+forearm|left\s+forearm|forearm|right\s+ankle|left\s+ankle|high[\s-]ankle|ankle|right\s+knee|left\s+knee|knee|acl|mcl|pcl|lcl|meniscus|hamstring|concussion|stinger|elbow|wrist|thumb|finger|rib|ribs|pectoral|collarbone|clavicle|lower\s+back|upper\s+back|groin|quad|quadriceps|calf|shin|turf\s+toe|toe|achilles|illness|cramps|jaw|abdomen|oblique|biceps|triceps)\b/i;

const AMBIGUOUS_BODY_PART_PAREN_RE =
  /\(\s*(?:right\s+|left\s+|lower\s+|upper\s+)?(back|head|hand|foot|leg|eye|neck|chest|hip|arm)(?:\s+(?:injury|sprain|strain|spasm|spasms|contusion|issue|soreness|pain|stiffness))?\s*\)/i;

const AMBIGUOUS_BODY_PART_QUALIFIED_RE =
  /\b(?:(?:suffered|sustained|dealing\s+with|battling|nursing|exited\s+with|left\s+with|out\s+with|questionable\s+with|doubtful\s+with|evaluated\s+for|checked\s+for|hurt|injured|tweaked|aggravated|re-?aggravated|clutching|grabbing|holding)\s+(?:a\s+|an\s+|his\s+|her\s+)?(?:right\s+|left\s+|lower\s+|upper\s+)?(back|head|hand|foot|leg|eye|neck|chest|hip|arm)\b|(?:right\s+|left\s+|lower\s+|upper\s+)?(back|head|hand|foot|leg|eye|neck|chest|hip|arm)\s+(?:injury|injuries|spasm|spasms|strain|sprain|tightness|soreness|pain|stiffness|contusion|bruise|fracture|issue|ailment|problem|trauma|evaluation|mri|x-?ray|scan)\b)/i;

const NON_MEDICAL_BODY_IDIOM_RE =
  /\b(?:head\s+coach(?:es|ing)?|(?:got|get|gets|getting|inside|in)\s+(?:into\s+)?(?:[\w'.-]+\s+){0,3}head|head[\s-]to[\s-]head|head\s+start|head(?:ed|ing)?\s+(?:to|into|for|back|off)|heads?\s+up|shook\s+(?:his|her)\s+head|(?:running|quarter|corner|line|defensive|full|half|tail|nickel|dime|slot|bring|brought|come|came|coming|get|got|getting|go|went|going|look|looks|looked|looking|step|stepped|bounce|bounced|fight|fought|hold|held|push|pushed|pull|pulled|walk|walked|run|ran|jog|jogged|helmet|way|right|straight|immediately|went|is|was|are|be|been)\s+back|back\s+(?:in|on|to|at|up|out|into|onto|from|for|with|after|during|sharply|around|away|down|home|again|soon|today|tonight|now|together|field|action|game|huddle|lineup|practice|bench|sideline|tent|locker)|(?:on|in|out\s+of|upper|lending\s+a|by|at)\s+hand|hand[\s-]off|keep(?:s|ing)?\s+an\s+eye|eye[\s-](?:test|popping|opening|catching)|eyes?\s+on|(?:take|took|taking|takes)\s+a\s+knee|knee[\s-]jerk|hip[\s-]drop|neck\s+and\s+neck|(?:right|wrong|back|front)\s+foot|footwork|(?:big|strong|booming|live)\s+leg)\b/gi;

function formatBodyPartTitle(raw = '') {
  const clean = String(raw || '')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  if (/^(acl|mcl|pcl|lcl)$/i.test(clean)) return clean.toUpperCase();
  return clean
    .split(/\s+/)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Precision medical body-part extractor that filters out everyday football/English idioms
 * ("head coach", "got into Mac Jones' head", "looks back", "heading back on the field",
 * "take a knee", "hip-drop tackle", "on hand", "strong leg") and requires explicit medical
 * context for ambiguous nouns (back/head/hand/foot/leg/eye/neck/chest/hip/arm).
 */
export function extractMedicalBodyPartFromClause(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return '';
  // Mask non-medical idioms before scanning so "head coach", "looks back", "heading back" never false-match
  const masked = raw.replace(NON_MEDICAL_BODY_IDIOM_RE, ' ');
  // 1. Check explicit parenthetical injury tag first (e.g. "Deebo Samuel (shoulder)", "Kittle (back)")
  const parenUnambig = masked.match(
    /\(\s*(right\s+lower[\s-]leg|left\s+lower[\s-]leg|lower[\s-]leg|upper[\s-]leg|right\s+leg|left\s+leg|fibula|tibia|right\s+shoulder|left\s+shoulder|shoulder|right\s+forearm|left\s+forearm|forearm|right\s+ankle|left\s+ankle|high[\s-]ankle|ankle|right\s+knee|left\s+knee|knee|acl|mcl|pcl|lcl|meniscus|hamstring|concussion|stinger|elbow|wrist|thumb|finger|rib|ribs|pectoral|collarbone|clavicle|lower\s+back|upper\s+back|groin|quad|quadriceps|calf|shin|turf\s+toe|toe|achilles|illness|jaw|abdomen|oblique|biceps|triceps)\s*\)/i
  );
  if (parenUnambig && parenUnambig[1]) return formatBodyPartTitle(parenUnambig[1]);
  const parenAmbig = raw.match(AMBIGUOUS_BODY_PART_PAREN_RE);
  if (parenAmbig && parenAmbig[1]) return formatBodyPartTitle(parenAmbig[1]);

  // 2. Unambiguous medical body parts
  const unambig = masked.match(UNAMBIGUOUS_BODY_PART_RE);
  if (unambig && unambig[1]) return formatBodyPartTitle(unambig[1]);

  // 3. Ambiguous nouns ONLY with explicit medical/injury qualifiers
  const qual = masked.match(AMBIGUOUS_BODY_PART_QUALIFIED_RE);
  if (qual && (qual[1] || qual[2])) return formatBodyPartTitle(qual[1] || qual[2]);

  return '';
}

function splitTextIntoInjuryClauses(text = '') {
  const masked = maskAbbreviationsForClauseSplit(text);
  return masked
    .split(
      /(?:(?<![0-9])[.!]+(?=\s|$)|[;\n]+|\s+[-•*]\s+(?=(?:QB|RB|FB|WR|TE|OL|OT|OG|C|G|T|DL|DE|DT|NT|EDGE|LB|ILB|OLB|CB|DB|S|FS|SS|K|P|LS)\s+[A-Z]|[A-Z][A-Za-z'.\u0001-]+\s+[A-Z])|\b(?:while|whereas|however|meanwhile)\b|,?\s*\bbut\b(?=\s+(?:(?:QB|RB|FB|WR|TE|OL|OT|OG|C|G|T|DL|DE|DT|NT|EDGE|LB|ILB|OLB|CB|DB|S|FS|SS|K|P|LS)\s+[A-Z]|[A-Z][A-Za-z'.\u0001-]+\s+[A-Za-z]|[a-z]+['’]s\s+(?:in|out|back)|(?:he|she|they)\s+(?:did(?:n['’]?t|\s+not)\s+return|will\s+not\s+return|won['’]?t\s+return|is\s+(?:out|doubtful|questionable|cleared|fine|ok|okay)|was\s+(?:ruled|cleared))))|,\s+(?:so|as)\s+|,\s*(?=[A-Z][A-Za-z'.\u0001-]+\s+[A-Z][A-Za-z'.\u0001-]+\s+(?:is|was|now)\s+(?:in\s+(?:at|for)|replacing|stepping\s+in|filling\s+in|playing|taking\s+over)))/i
    )
    .map(c => c.replace(/\u0001/g, '.').replace(/[,;:\-–—]+\s*$/, '').trim())
    .filter(Boolean);
}

const IN_GAME_REPLACEMENT_OR_CONSOLATION_VERB_RE =
  /\b(?:(?:is|was|now)\s+in\s+(?:at\s+[a-z0-9/-]+\s+)?for|(?:is|was|now)\s+(?:playing|in\s+at|starting\s+at|lining\s+up\s+at|manning|taking\s+snaps\s+at|subbing\s+in\s+at)\b|step(?:s|ped|ping)?\s+in\s+(?:at\s+[a-z0-9/-]+\s+)?for|fill(?:s|ed|ing)?\s+in\s+(?:at\s+[a-z0-9/-]+\s+)?for|cam(?:e|es)\s+in\s+(?:at\s+[a-z0-9/-]+\s+)?for|enter(?:s|ed|ing)?\s+(?:at\s+[a-z0-9/-]+\s+)?for|replac(?:e|es|ed|ing)\b|warming\s+up\s+for|(?:takes|took|taking)\s+over\s+(?:at\s+[a-z0-9/-]+\s+)?(?:for|at)\b|walked\s+over\s+to\s+(?:hug|console|check\s+on|encourage|embrace)|came\s+over\s+to\s+(?:hug|console|check\s+on|encourage|embrace)|gave\s+[\w\s'-]{0,20}\bhugs?\s+to|hugged|hugging|hugs\b|consoled|consoling|embraced|embracing|praying\s+for|prayers?\s+for)\b/i;

const PASSER_PREPOSITIONAL_PLAY_NOUN_RE =
  /^\s*(?:incompletion|incomplete\s+pass|pass|throw|completion|target|checkdown|screen|handoff|pitch|punt|kickoff|interception|scramble|fumble)\b/i;

const PRIOR_SEASON_OR_PRAISE_RETROSPECTIVE_RE =
  /\b(?:last\s+season|last\s+year|previous\s+season|prior\s+season|in\s+the\s+(?:\d{4}\s+)?(?:nfl\s+)?playoffs|didn['’]?t\s+(?:even\s+)?know\s+that\b|had\s+suffered\b[^.;]{0,70}\b(?:last\s+season|last\s+year|playoffs|in\s+20\d\d))\b/i;

function isPasserPlayContextReference(clause = '', pm = null) {
  if (!clause || !pm) return false;
  const idx = findPlayerMentionOffsetInClause(pm, clause, { allowAnySurname: true });
  if (idx < 0) return false;
  const matchedFull = pm.regex.exec(clause);
  const matchedLen = matchedFull && matchedFull.index === idx ? matchedFull[0].length : pm.lastNameLower.length;
  const after = clause.slice(idx + matchedLen, idx + matchedLen + 36);
  if (PASSER_PREPOSITIONAL_PLAY_NOUN_RE.test(after)) {
    // e.g. "[WR] hurt on a Brock Purdy incompletion in the third quarter and went to the locker room"
    return true;
  }
  return false;
}

function isHealthyReplacementOrLineupClause(clause = '', pm = null) {
  const clean = String(clause || '').trim();
  if (!clean) return false;
  if (pm && isPasserPlayContextReference(clean, pm)) return true;
  // Standalone lineup bullet line (e.g. "LT Trent Williams", "RG Carver Willis")
  if (/^(?:LT|LG|C|RG|RT|QB|RB|WR|TE|DE|DT|NT|LB|CB|FS|SS|S|NB)\s+[A-Z][A-Za-z'.-]+\s+[A-Z][A-Za-z'.-]+$/i.test(clean)) {
    return true;
  }
  const hasExplicitInjuryOnClause =
    Boolean(extractMedicalBodyPartFromClause(clean)) ||
    /\b(?:questionable\s+to\s+return|doubtful\s+to\s+return|ruled\s+out|did(?:n['’]?t|\s+not)\s+return|will\s+not\s+return|medical\s+tent|locker\s+room|carted|concussion|injur(?:y|ies|ed)|sprain|strain|mri|x-?ray|further\s+evaluation|day[\s-]to[\s-]day|week[\s-]to[\s-]week|bone\s+bruise)\b/i.test(
      clean
    );
  if (hasExplicitInjuryOnClause) return false;
  if (/\boffensive\s+line\s+is\s*:|\bdefensive\s+line\s+is\s*:|\bsecondary\s+is\s*:/i.test(clean)) {
    return true;
  }
  // Replacement phrasing ("Nate Hobbs is playing left cornerback for the 49ers right now", "Carver Willis in at RG")
  if (
    /\b(?:(?:is|was|now)\s+(?:playing|in\s+at|starting\s+at|lining\s+up\s+at|manning|taking\s+snaps\s+at|subbing\s+in)|step(?:s|ped|ping)?\s+in|fill(?:s|ed|ing)?\s+in|entered\s+(?:the\s+game\s+)?at|takes?\s+over|took\s+over|in\s+at\s+(?:lt|lg|rg|rt|cb|rcb|lcb|wr|rb|te|lb|de|dt|s|fs|ss|qb|cornerback|safety|guard|tackle|center|linebacker|receiver))\b/i.test(
      clean
    )
  ) {
    return true;
  }
  if (pm && IN_GAME_REPLACEMENT_OR_CONSOLATION_VERB_RE.test(clean)) {
    const m = IN_GAME_REPLACEMENT_OR_CONSOLATION_VERB_RE.exec(clean);
    const pIdx = findPlayerMentionOffsetInClause(pm, clean);
    if (m && pIdx >= 0 && pIdx < m.index) return true;
  }
  return false;
}

function findPlayerMentionOffsetInClause(pm, clause = '', { allowAnySurname = false } = {}) {
  if (!pm || !clause) return -1;
  const fullM = pm.regex.exec(clause);
  if (fullM) return fullM.index;
  if (pm.nicknameRegex) {
    const nickM = pm.nicknameRegex.exec(clause);
    if (nickM) return nickM.index;
  }
  if (pm.surnameRegex) {
    const surM = pm.surnameRegex.exec(clause);
    if (surM) return surM.index;
  }
  if (allowAnySurname && pm.anySurnameRegex) {
    const anyM = pm.anySurnameRegex.exec(clause);
    if (anyM) return anyM.index;
  }
  return -1;
}

/**
 * When a single clause mentions 2+ players (e.g. "G Dominick Puni (knee) has bone bruise ... and same with WR Deebo Samuel (shoulder)"
 * or "Also, CJ West (knee) & DeForest Buckner (stinger) returned to action"), extracts the local substring belonging
 * specifically to `pm` so one player's body part or diagnosis NEVER bleeds onto another player in the same clause.
 */
function scopeClauseSpanForPlayer(clause = '', pm = null, allMentioned = [], { allowAnySurname = false } = {}) {
  if (!clause || !pm || !Array.isArray(allMentioned) || allMentioned.length <= 1) {
    return clause;
  }
  const positioned = allMentioned
    .map(m => ({ pm: m, idx: findPlayerMentionOffsetInClause(m, clause, { allowAnySurname }) }))
    .filter(x => x.idx >= 0)
    .sort((a, b) => a.idx - b.idx);
  if (positioned.length <= 1) return clause;
  const myPosIdx = positioned.findIndex(x => x.pm.key === pm.key);
  if (myPosIdx < 0) return clause;

  const myStart = positioned[myPosIdx].idx;
  const nextStart = myPosIdx + 1 < positioned.length ? positioned[myPosIdx + 1].idx : clause.length;
  // Optionally include an immediately preceding position token (e.g. "WR ", "CB ", "G ", "DT ") without EVER slicing mid-word
  const prevEnd = myPosIdx > 0 ? positioned[myPosIdx - 1].idx + 2 : 0;
  const beforeMe = clause.slice(prevEnd, myStart);
  const posPrefixMatch = beforeMe.match(
    /(?:^|[\s,;(&])((?:QB|RB|FB|WR|TE|OL|OT|OG|C|G|T|DL|DE|DT|NT|EDGE|LB|ILB|OLB|CB|DB|S|FS|SS|K|P|LS)\s+)$/i
  );
  const spanStart = posPrefixMatch ? myStart - posPrefixMatch[1].length : myStart;
  let localSpan = clause.slice(spanStart, nextStart).trim();
  localSpan = localSpan.replace(/[,;&\s]+(?:and\s+same\s+with|and|with|also|&)?\s*(?:QB|RB|FB|WR|TE|OL|OT|OG|C|G|T|DL|DE|DT|NT|LB|ILB|OLB|CB|DB|S|FS|SS|K|P|LS)?\s*$/i, '').trim();
  return localSpan || clause;
}

function clauseStartsWithDifferentPlayerSurname(clause = '', activeSubjects = [], allMatchers = []) {
  const trimmed = String(clause || '').trim();
  if (!trimmed || !Array.isArray(activeSubjects) || activeSubjects.length === 0) return false;
  const leadWordMatch = trimmed.match(/^([A-Z][a-z'.-]{3,18})\b/);
  if (!leadWordMatch) return false;
  const leadLower = leadWordMatch[1].toLowerCase();
  // Safe medical/pronoun/conjunction sentence starters can inherit activeSubjects
  if (
    /^(?:he|his|him|they|their|this|that|it|its|the|mri|x-?rays?|ct|tests?|testing|imaging|initial|further|update|updates|injury|good|bad|more|also|still|now|after|before|following|per|via|source|sources|coach|shanahan|sounds|looks|appears|expected|scheduled|likely|unlikely|ruled|downgraded|upgraded|cart|air|trainers|medical|official|questionable|doubtful|out|returned|back|cleared|avoided|negative|positive|day|week)$/i.test(
      leadLower
    )
  ) {
    return false;
  }
  const activeSurnames = new Set(activeSubjects.map(s => s.lastNameLower).filter(Boolean));
  if (activeSurnames.has(leadLower)) return false;
  return allMatchers.some(m => m.lastNameLower === leadLower && !activeSurnames.has(leadLower));
}

const PREGAME_ACTIVE_OR_CLEARED_BLURB_RE =
  /\b(?:(?:is\s+)?set\s+to\s+play(?:\s+through)?|will\s+play\s+through|expected\s+to\s+play\s+through|cleared\s+to\s+(?:participate\s+in\s+full|play|suit\s+up)|was\s+cleared\s+to\s+participate|limited\s+(?:his|her)\s+practice\s+reps|logging\s+limited\s+practices?\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|participat(?:ed|ing)\s+in\s+(?:full\s+)?practice|practiced\s+in\s+full|avoided\s+an?\s+injury\s+designation|off\s+the\s+injury\s+report|carries\s+no\s+injury\s+designation|(?:is\s+)?(?:listed\s+as\s+|officially\s+)?active\s+(?:for\s+)?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|today|tonight)(?:['’]s|\s+against|\s+vs\.?)?|looked\s+well\s+enough\s+to\s+be\s+active|subject\s+to\s+a\s+pregame\s+workout|tagged\s+with\s+a\s+questionable\s+designation\s+entering\s+the\s+weekend|will\s+suit\s+up|good\s+to\s+go\s+for\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/i;

const RETROSPECTIVE_PRIOR_ABSENCE_RE =
  /\b(?:after\s+(?:a\s+week|weeks|\d+\s+(?:straight\s+|consecutive\s+)?(?:weeks?|games?)|a\s+game|last\s+week)\s+off\s+(?:due\s+to|with|from|because\s+of)|after\s+(?:missing|sitting\s+out|being\s+sidelined(?:\s+for)?)\s+(?:last\s+week(?:['’]?s\s+game)?|a\s+week|a\s+game|the\s+(?:last|past|previous)\s+(?:\d+\s+)?(?:games?|weeks?)|\d+\s+(?:straight\s+|consecutive\s+)?(?:games?|weeks?))\s+(?:due\s+to|with|because\s+of|from)|(?:returning|returned|coming\s+back|back\s+in\s+the\s+lineup|first\s+game\s+back|in\s+(?:his|her)\s+return)\s+(?:from|after)\s+(?:a\s+|an\s+|his\s+|her\s+)?(?:[a-z0-9 -]{0,24}\s+)?(?:injur\w*|sprain|strain|absence|week\s+off|ir\b|injured\s+reserve|concussion|surgery)|(?:missed|sat\s+out)\s+(?:last\s+week(?:['’]?s\s+game)?|the\s+(?:last|previous)\s+game)\s+(?:with|due\s+to|because\s+of)|(?:suffered|sustained)\s+(?:one|two|three|\d+)\s+weeks?\s+(?:prior|ago|earlier)|returned\s+to\s+(?:the\s+)?(?:lineup|action|field|starting\s+lineup)\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|today|tonight)\s+after\s+(?:missing|sitting\s+out|a\s+week\s+off|dealing\s+with|nursing))\b/i;

const FRESH_CURRENT_GAME_EXIT_CUE_RE =
  /\b(?:re-?aggravat|aggravated\s+(?:his|her|the)\b|re-?injur|ruled\s+out\s+for\s+the\s+(?:rest|remainder)|did(?:n['’]?t|\s+not)\s+return|will\s+not\s+return|won['’]?t\s+return|blue\s+medical\s+tent|medical\s+tent|went\s+to\s+the\s+locker\s+room|headed\s+to\s+the\s+locker\s+room|carted\s+off|exited\s+(?:today|tonight)['’]?s?\s+(?:game|contest|win|loss)|exited\s+early)\b/i;

/**
 * Returns `true` when an injury wire blurb/clause is clearly a retrospective prior-week recap
 * (e.g. "suffered a knee injury against the Seahawks in Week 12, which limited his practice reps
 * both Wednesday and Thursday. He was cleared to participate in full Friday...") or a pre-game
 * active/cleared / return-from-prior-absence note ("After a week off due to an ankle injury,
 * Brock Purdy threw 4 TD passes") rather than a new injury sustained in the current/just-completed
 * game (`currentWeek`, `oppAbbr`/`oppName`). Works across ALL 32 NFL clubs.
 */
export function isRetrospectivePriorWeekOrPregameClearedBlurb(
  text = '',
  { currentWeek = null, teamAbbr = '', oppAbbr = '', oppName = '' } = {}
) {
  const s = String(text || '').trim();
  if (!s) return false;
  const curWk = Number(currentWeek || 0);

  // 1. Pre-game active / cleared / weekly practice-rep summary without a fresh in-game exit
  if (PREGAME_ACTIVE_OR_CLEARED_BLURB_RE.test(s) && !FRESH_CURRENT_GAME_EXIT_CUE_RE.test(s)) {
    return true;
  }

  // 1b. Post-game recap referencing a player's return from a prior-week/prior-game absence
  //     (e.g. "After a week off due to an ankle injury, Brock Purdy threw 4 TD passes")
  if (RETROSPECTIVE_PRIOR_ABSENCE_RE.test(s) && !FRESH_CURRENT_GAME_EXIT_CUE_RE.test(s)) {
    return true;
  }

  // 2. Explicit reference to an EARLIER NFL week (e.g. "in Week 12" when current/completed game is Week 13)
  //    unless the blurb also explicitly reports a fresh re-aggravation/exit in the current week
  if (curWk >= 2) {
    const wkMatches = [...s.matchAll(/\bweek\s*(\d{1,2})\b/gi)].map(m => Number(m[1])).filter(Number.isFinite);
    if (wkMatches.length > 0 && wkMatches.every(w => w > 0 && w < curWk)) {
      if (!/\b(?:re-?aggravat|aggravated|re-?injur|exited\s+(?:today|tonight|sunday|monday|tuesday|wednesday|thursday|friday|saturday)['’]?s?\s+game\s+early|did\s+not\s+return\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|today|tonight)|ruled\s+out\s+for\s+the\s+(?:rest|remainder))\b/i.test(s)) {
        return true;
      }
    }
  }

  // 3. Explicit attribution of the injury to a DIFFERENT NFL opponent (e.g. "against the Seahawks"
  //    or "win over the Seahawks" when the current/completed game was against the Giants)
  const normSelf = normalizeCanonicalTeamAbbr(teamAbbr || '');
  const normOpp = normalizeCanonicalTeamAbbr(oppAbbr || '');
  if (normOpp && normOpp !== 'TBD' && normOpp !== 'BYE') {
    const oppLower = String(oppName || '').toLowerCase();
    for (const t of ALL_NFL_TEAMS || []) {
      const ab = normalizeCanonicalTeamAbbr(t.abbr || '');
      if (!ab || ab === normSelf || ab === normOpp) continue;
      const nick = String(t.nickname || '').trim();
      if (!nick || nick.length < 4) continue;
      if (oppLower && oppLower.includes(nick.toLowerCase())) continue;
      const otherOppRe = new RegExp(
        `\\b(?:against|vs\\.?|versus|over|to)\\s+(?:the\\s+)?(?:${nick.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\b`,
        'i'
      );
      if (otherOppRe.test(s)) {
        if (!FRESH_CURRENT_GAME_EXIT_CUE_RE.test(s)) {
          return true;
        }
      }
    }
  }

  return false;
}

export const LIVE_PBP_RETURN_MIN_BUFFER_MS = 90_000;

const LIVE_PBP_ADMIN_STOPPAGE_RE =
  /^(?:timeout\b|official\s+timeout\b|two-minute\s+warning\b|end\s+(?:quarter|of\s+\d|of\s+half|of\s+game|game)\b|coin\s+toss\b|kickoff\s+delayed\b)/i;

const LIVE_PBP_INJURY_NOTE_RE =
  /\b(?:was\s+injured\s+(?:during|on)\s+the\s+play|injured\s+(?:during|on)\s+the\s+play|injury\s+timeout|helped\s+off|carted\s+off|limped\s+off)\b/i;

function summarizeLiveParticipationPlay(playText = '') {
  const s = String(playText || '').trim();
  if (!s) return 'back on field';
  const ydM = s.match(/\bfor\s+(-?\d+)\s+yards?\b/i);
  const yds = ydM ? `${ydM[1]}-yd ` : '';
  if (/\bpass\s+incomplete\b/i.test(s)) return 'targeted on pass';
  if (/\bpass\b[\s\S]{0,40}\bto\b/i.test(s)) return `${yds}catch`.trim();
  if (/\bsacked\b/i.test(s)) return 'sack';
  if (/\bintercepted\b/i.test(s)) return 'interception';
  if (/\bkick(?:off)?\s+return|\bpunt\s+return|\breturns?\s+kick|\breturns?\s+punt|\bpunts?\b[\s\S]{0,60}\bfor\s+-?\d+\s+yards/i.test(s)) {
    return `${yds}return`.trim();
  }
  if (/\b(?:left|right)\s+(?:end|tackle|guard)|up\s+the\s+middle|scrambles?|rush(?:ed|es)?\b/i.test(s)) {
    return `${yds}run`.trim();
  }
  if (/\bpass\s+(?:short|deep)\b/i.test(s)) return `${yds}pass`.trim();
  if (/\bpenalty\s+on\b/i.test(s)) return 'on-field snap';
  if (/\([A-Z]\.[A-Za-z'’.-]+/.test(s)) return 'tackle / defensive snap';
  return 'back on field';
}

function escapeLivePbpRegex(str = '') {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildLivePbpCandidateMatchers(candidatePlayers = []) {
  const entries = [];
  const byId = new Map();
  const initialLastCounts = new Map();

  for (const p of candidatePlayers || []) {
    if (!p?.name) continue;
    const cleanName = sanitizePlayerDisplayName(p.name);
    const key = normalizeLookupName(cleanName);
    if (!key) continue;
    const stripped = cleanName
      .replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '')
      .trim();
    const parts = stripped.split(/\s+/).filter(Boolean);
    if (parts.length < 2) continue;
    const first = parts[0];
    const last = parts.slice(1).join(' ');
    const firstInit = first.replace(/[^A-Za-z]/g, '').charAt(0).toUpperCase();
    const firstTwo = first.replace(/[^A-Za-z]/g, '').slice(0, 2);
    if (!firstInit || last.length < 2) continue;
    const initLastKey = `${firstInit.toLowerCase()}.${last.toLowerCase()}`;
    initialLastCounts.set(initLastKey, (initialLastCounts.get(initLastKey) || 0) + 1);
    const idStr = p.id != null ? String(p.id).trim() : p.playerId != null ? String(p.playerId).trim() : '';
    const entry = {
      key,
      id: idStr,
      name: cleanName,
      position: p.position || '',
      first,
      last,
      firstInit,
      firstTwo,
      initLastKey,
      fullNameRe: new RegExp(`(?<![A-Za-z])${escapeLivePbpRegex(stripped)}(?![A-Za-z])`, 'i'),
      twoLetterRe:
        firstTwo.length >= 2
          ? new RegExp(`(?<![A-Za-z])${escapeLivePbpRegex(firstTwo)}\\.\\s*${escapeLivePbpRegex(last)}(?![A-Za-z])`, 'i')
          : null,
      initLastRe: new RegExp(
        `(?<![A-Za-z])(?:${escapeLivePbpRegex(firstInit)}\\.(?:[A-Z]\\.)?)\\s*${escapeLivePbpRegex(last)}(?![A-Za-z])`,
        'i'
      )
    };
    entries.push(entry);
    if (idStr) byId.set(idStr, entry);
  }

  for (const e of entries) {
    e.hasInitialCollision = (initialLastCounts.get(e.initLastKey) || 0) > 1;
  }
  return { entries, byId };
}

function isPlayerInjuredInPlayText(playText = '', entry = null) {
  if (!playText || !entry || !LIVE_PBP_INJURY_NOTE_RE.test(playText)) return false;
  const sentences = String(playText).split(/(?<=[.!?])\s+/);
  for (const sent of sentences) {
    if (!LIVE_PBP_INJURY_NOTE_RE.test(sent)) continue;
    if (
      entry.fullNameRe.test(sent) ||
      (entry.twoLetterRe && entry.twoLetterRe.test(sent)) ||
      entry.initLastRe.test(sent)
    ) {
      return true;
    }
  }
  return false;
}

function hasOpponentTeamPrefixBeforeMatch(playText = '', matchIndex = -1, teamCanonAbbr = '') {
  if (matchIndex <= 0 || !teamCanonAbbr) return false;
  const before = String(playText).slice(Math.max(0, matchIndex - 7), matchIndex);
  const m = before.match(/(?:^|[^A-Za-z])([A-Z]{2,4})-$/i);
  if (!m) return false;
  const prefAbbr = normalizeCanonicalTeamAbbr(m[1]);
  return Boolean(prefAbbr && prefAbbr !== teamCanonAbbr);
}

/**
 * Extracts live timestamped on-field play participation & box-score stat deltas from an ESPN
 * `summary?event=<gameId>` payload for any of the 32 NFL clubs (or their opponent).
 * Used to detect when an in-game injured player returns to action — even before any beat writer
 * tweets the return — while protecting against same-play injury notes, opponent homonyms, and
 * cross-game leaks.
 */
export function extractLiveGameParticipationFromSummary(
  summaryRaw,
  candidatePlayers = [],
  { teamAbbr = '', gameId = '', prevState = null, nowMs = Date.now() } = {}
) {
  const hdrComp = summaryRaw?.header?.competitions?.[0] || {};
  const resolvedGameId = String(gameId || hdrComp.id || summaryRaw?.header?.id || '').trim();
  const teamCanon = normalizeCanonicalTeamAbbr(teamAbbr || '');
  const stState = String(hdrComp?.status?.type?.state || '').toLowerCase();
  const basePrev =
    prevState && typeof prevState === 'object' && (!resolvedGameId || prevState.gameId === resolvedGameId)
      ? prevState
      : null;

  const byKey = {};
  if (basePrev?.byKey && typeof basePrev.byKey === 'object') {
    for (const [k, v] of Object.entries(basePrev.byKey)) {
      byKey[k] = {
        ...v,
        events: Array.isArray(v?.events) ? v.events.map(ev => ({ ...ev })) : []
      };
    }
  }
  const boxscoreSigs = { ...(basePrev?.boxscoreSigs || {}) };
  const playFirstSeenMs = { ...(basePrev?.playFirstSeenMs || {}) };
  const hadPriorPlayScan = Boolean(basePrev && Object.keys(basePrev.playFirstSeenMs || {}).length > 0);
  const gameUrl = resolvedGameId
    ? `https://www.espn.com/nfl/game/_/gameId/${encodeURIComponent(resolvedGameId)}`
    : basePrev?.gameUrl || '';

  if (!summaryRaw || typeof summaryRaw !== 'object' || !Array.isArray(candidatePlayers) || candidatePlayers.length === 0) {
    return {
      gameId: resolvedGameId,
      teamAbbr: teamCanon,
      updatedAtMs: nowMs,
      gameUrl,
      byKey,
      boxscoreSigs,
      playFirstSeenMs,
      changed: false
    };
  }

  const { entries, byId } = buildLivePbpCandidateMatchers(candidatePlayers);
  if (entries.length === 0) {
    return {
      gameId: resolvedGameId,
      teamAbbr: teamCanon,
      updatedAtMs: nowMs,
      gameUrl,
      byKey,
      boxscoreSigs,
      playFirstSeenMs,
      changed: false
    };
  }

  let changed = false;
  const recordEvent = (entry, ev) => {
    if (!entry?.key || !ev || !Number.isFinite(ev.ms) || ev.ms <= 0) return;
    if (!byKey[entry.key]) {
      byKey[entry.key] = {
        key: entry.key,
        playerId: entry.id || '',
        playerName: entry.name,
        latestPlayMs: 0,
        latestQuarter: '',
        latestClock: '',
        latestShortLabel: '',
        latestPlayText: '',
        events: []
      };
    }
    const bucket = byKey[entry.key];
    const already = bucket.events.some(
      existing =>
        (ev.id && existing.id === ev.id) ||
        (Math.abs(existing.ms - ev.ms) < 5_000 && existing.source === ev.source)
    );
    if (already) return;
    bucket.events.push(ev);
    bucket.events.sort((a, b) => a.ms - b.ms);
    if (bucket.events.length > 20) {
      bucket.events = bucket.events.slice(-20);
    }
    const latest = bucket.events[bucket.events.length - 1];
    bucket.latestPlayMs = latest.ms;
    bucket.latestQuarter = latest.quarterLabel || '';
    bucket.latestClock = latest.clock || '';
    bucket.latestShortLabel = latest.shortLabel || 'back on field';
    bucket.latestPlayText = latest.playText || '';
    changed = true;
  };

  // 1. Parse Play-by-Play drives (`drives.previous` + `drives.current`)
  const rawPrevDrives = Array.isArray(summaryRaw.drives?.previous) ? summaryRaw.drives.previous : [];
  const rawCurrDrive =
    summaryRaw.drives?.current && typeof summaryRaw.drives.current === 'object'
      ? summaryRaw.drives.current
      : null;
  const allDrives = [...rawPrevDrives];
  if (rawCurrDrive && Array.isArray(rawCurrDrive.plays) && rawCurrDrive.plays.length > 0) {
    const currId = String(rawCurrDrive.id || '');
    if (!currId || !rawPrevDrives.some(d => String(d?.id || '') === currId)) {
      allDrives.push(rawCurrDrive);
    }
  }

  const hdrPeriod = Number(hdrComp?.status?.period || 0);
  const hdrQuarterLabel = hdrPeriod >= 5 ? 'OT' : hdrPeriod >= 1 ? `Q${hdrPeriod}` : '';
  const hdrClock = String(hdrComp?.status?.displayClock || '').trim();

  for (let dIdx = 0; dIdx < allDrives.length; dIdx += 1) {
    const drive = allDrives[dIdx];
    const plays = Array.isArray(drive?.plays) ? drive.plays : [];
    for (let pIdx = 0; pIdx < plays.length; pIdx += 1) {
      const pl = plays[pIdx];
      const text = String(pl?.text || '').trim();
      if (!text || LIVE_PBP_ADMIN_STOPPAGE_RE.test(text)) continue;

      const playId = String(pl?.id || `${drive?.id || dIdx}_${pIdx}`);
      const rawWall = pl?.wallclock || pl?.modified || '';
      const parsedWallMs = rawWall ? Date.parse(rawWall) : NaN;
      let playMs = Number.isFinite(parsedWallMs) ? parsedWallMs : NaN;
      if (!Number.isFinite(playMs)) {
        if (Number.isFinite(playFirstSeenMs[playId])) {
          playMs = playFirstSeenMs[playId];
        } else if (hadPriorPlayScan && stState === 'in') {
          playMs = nowMs;
          playFirstSeenMs[playId] = nowMs;
        } else {
          // Record presence on initial scan without fabricating a wallclock for pre-existing plays
          playFirstSeenMs[playId] = 0;
          continue;
        }
      } else if (!(playId in playFirstSeenMs)) {
        playFirstSeenMs[playId] = playMs;
      }

      if (!Number.isFinite(playMs) || playMs <= 0) continue;

      const qNum = Number(pl?.period?.number || drive?.start?.period?.number || hdrPeriod || 0);
      const quarterLabel = qNum >= 5 ? 'OT' : qNum >= 1 ? `Q${qNum}` : hdrQuarterLabel;
      const clock = String(pl?.clock?.displayValue || '').trim();
      const shortLabel = summarizeLiveParticipationPlay(text);

      // 1a. Authoritative athlete ID match via `play.participants`
      const matchedKeys = new Set();
      if (Array.isArray(pl?.participants)) {
        for (const part of pl.participants) {
          const aid = String(part?.athlete?.id || part?.id || '').trim();
          if (!aid) continue;
          const entry = byId.get(aid);
          if (!entry || isPlayerInjuredInPlayText(text, entry)) continue;
          matchedKeys.add(entry.key);
          recordEvent(entry, {
            id: `pbp_${playId}_${entry.key}`,
            ms: playMs,
            quarterLabel,
            clock,
            shortLabel,
            playText: text.slice(0, 180),
            source: 'espn_pbp',
            confirmedById: true
          });
        }
      }

      // 1b. Strict play-text name matching (`D.Samuel`, `SF-D.Samuel`, `Deebo Samuel`),
      //     rejecting opponent prefixes (`SEA-D.Samuel`), same-team initial collisions, and injury-note plays
      for (const entry of entries) {
        if (matchedKeys.has(entry.key)) continue;
        if (isPlayerInjuredInPlayText(text, entry)) continue;
        // Strip injury-note tail sentences before checking play participation so "SF-D.Samuel was injured" never matches
        const nonInjuryText = LIVE_PBP_INJURY_NOTE_RE.test(text)
          ? text
              .split(/(?<=[.!?])\s+/)
              .filter(sent => !LIVE_PBP_INJURY_NOTE_RE.test(sent))
              .join(' ')
          : text;
        if (!nonInjuryText) continue;

        let m = entry.fullNameRe.exec(nonInjuryText);
        if (!m && entry.twoLetterRe) m = entry.twoLetterRe.exec(nonInjuryText);
        if (!m && !entry.hasInitialCollision) m = entry.initLastRe.exec(nonInjuryText);
        if (!m) continue;
        if (hasOpponentTeamPrefixBeforeMatch(nonInjuryText, m.index, teamCanon)) continue;

        matchedKeys.add(entry.key);
        recordEvent(entry, {
          id: `pbp_${playId}_${entry.key}`,
          ms: playMs,
          quarterLabel,
          clock,
          shortLabel,
          playText: nonInjuryText.slice(0, 180),
          source: 'espn_pbp',
          confirmedById: false
        });
      }
    }
  }

  // 2. Box Score Stat-Vector Delta Tracking (`boxscore.players`) during live games
  if (stState === 'in' && Array.isArray(summaryRaw.boxscore?.players)) {
    const teamBox = summaryRaw.boxscore.players.find(
      b => normalizeCanonicalTeamAbbr(b?.team?.abbreviation || '') === teamCanon
    );
    if (teamBox) {
      const currStatsById = new Map();
      for (const sg of teamBox.statistics || []) {
        const gName = String(sg?.name || '').trim().toLowerCase();
        for (const ae of sg?.athletes || []) {
          const aid = ae?.athlete?.id != null ? String(ae.athlete.id).trim() : '';
          if (!aid) continue;
          const statStr = Array.isArray(ae?.stats) ? ae.stats.join(',') : '';
          if (!statStr) continue;
          const prevParts = currStatsById.get(aid) || [];
          prevParts.push(`${gName}:${statStr}`);
          currStatsById.set(aid, prevParts);
        }
      }
      for (const [aid, parts] of currStatsById.entries()) {
        const sig = parts.sort().join('|');
        const prevSig = boxscoreSigs[aid];
        boxscoreSigs[aid] = sig;
        if (prevSig && prevSig !== sig) {
          const entry = byId.get(aid);
          if (entry) {
            recordEvent(entry, {
              id: `box_${aid}_${nowMs}`,
              ms: nowMs,
              quarterLabel: hdrQuarterLabel,
              clock: hdrClock,
              shortLabel: 'new live stat',
              playText: `Recorded live stat in ${[hdrQuarterLabel, hdrClock].filter(Boolean).join(' ') || 'game'}`,
              source: 'espn_boxscore',
              confirmedById: true
            });
          }
        }
      }
    }
  }

  return {
    gameId: resolvedGameId,
    teamAbbr: teamCanon,
    updatedAtMs: nowMs,
    gameUrl,
    byKey,
    boxscoreSigs,
    playFirstSeenMs,
    changed
  };
}

/**
 * Evaluates live post-kickoff beat tweets & wire blurbs (`[Kickoff, Final)`) to track real-time
 * in-game injuries and return probabilities for ANY active 49ers or Opponent player:
 *  - Evaluates chronologically so sequential transitions (QTR -> Returned OR QTR -> Ruled Out -> Re-Exit) resolve cleanly
 *  - Reconciles live ESPN Play-by-Play & Box Score participation so an injured player who comes back in is
 *    automatically updated to Active/Returned (and re-marked Injured if a later exit report arrives)
 *  - Carries active injured-player subject across multi-sentence pronoun follow-ups ("Colton McKivitz is down on the field. Air cast going on his lower leg and the cart is out.")
 *  - Excludes healthy replacement/consolation teammates ("Vederian Lowe in at RT for McKivitz", "Trent Williams came over to hug McKivitz")
 *  - Protects against lagging blurb regressions (e.g. a delayed QTR blurb cannot revert `0% • Out (In-Game)`!)
 */
export function extractLiveInGameInjurySignals(
  newsItems = [],
  candidatePlayers = [],
  windowState = null,
  pregameInactiveKeys = new Set(),
  options = {}
) {
  const byKey = new Map();
  if (!windowState?.isActive || !windowState?.hasKickoffStarted) {
    return { byKey, list: [] };
  }
  const inactiveSet =
    pregameInactiveKeys instanceof Set
      ? pregameInactiveKeys
      : new Set(Array.isArray(pregameInactiveKeys) ? pregameInactiveKeys : []);

  const kickoffMs = Number(windowState.kickoffMs);
  if (!Number.isFinite(kickoffMs) || kickoffMs <= 0) {
    return { byKey, list: [] };
  }

  const minInGameMs = kickoffMs - 2 * 60_000;
  const maxInGameMs = Number.isFinite(windowState.safetyEndMs)
    ? windowState.safetyEndMs
    : kickoffMs + (windowState.isExplicitLive || windowState.isDelayed ? MAX_EXTENDED_LIVE_GAME_DURATION_MS : MAX_LIVE_GAME_DURATION_MS);
  const matchers = buildCandidateMatchers(candidatePlayers);
  if (matchers.length === 0) return { byKey, list: [] };

  const relevantItems = [];
  for (const item of newsItems || []) {
    const pubMs = Date.parse(item?.publishedAt || '');
    if (!Number.isFinite(pubMs) || pubMs < minInGameMs || pubMs > maxInGameMs) continue;
    const leadPart = String(item?.fullText || item?.title || item?.headline || '').trim();
    const sumPart = String(item?.summary || '').trim();
    const text =
      sumPart && (!leadPart || !leadPart.toLowerCase().includes(sumPart.toLowerCase().slice(0, 32)))
        ? leadPart
          ? `${leadPart}. ${sumPart}`
          : sumPart
        : leadPart;
    if (!text) continue;
    relevantItems.push({ item, pubMs, text });
  }

  // Sort oldest -> newest so sequential transitions (QTR -> Returned OR QTR -> Ruled Out) resolve to the freshest truth!
  relevantItems.sort((a, b) => a.pubMs - b.pubMs);

  const RE_INJURY_RE =
    /\b(?:re-?injur(?:y|ed|ing)|aggravat(?:e|ed|es|ing|ion)|again|second\s+time|(?:head(?:ed|ing)|going|went|walk(?:ed|ing)|limp(?:ed|ing))\s+back\s+to\s+the\s+(?:blue\s+)?(?:medical\s+)?tent|back\s+to\s+the\s+(?:blue\s+)?(?:medical\s+)?tent|back\s+in\s+the\s+(?:blue\s+)?(?:medical\s+)?tent|(?:head(?:ed|ing)|going|went|walk(?:ed|ing)|limp(?:ed|ing))\s+back\s+to\s+the\s+locker\s+room|exited\s+again|left\s+(?:the\s+game\s+)?again|down\s+again|limped\s+off\s+again|sidelined\s+again)\b/i;

  const matcherByKey = new Map(matchers.map(pm => [pm.key, pm]));

  for (const { item, pubMs, text } of relevantItems) {
    // Pre-promotion Gate (Option A): while a brand-new live candidate is awaiting Flash-Lite triage (~1-1.5s),
    // do NOT populate unverified in-game injury cards from brittle regex guesses.
    if (item._triagePending === true) continue;

    // Semantic Triage Authoritative Path (Option A): when Flash-Lite has verified this item against the
    // club's closed 53-man roster, consume its structured injuryEvents directly instead of clause regexes!
    if (item.aiTriage && Number(item.aiTriage.schemaVersion || 0) >= SEMANTIC_TRIAGE_SCHEMA_VERSION) {
      if (item.aiTriage.isRetrospective || item.aiTriage.isPromoOrOffTopic) continue;
      for (const ev of Array.isArray(item.aiTriage.injuryEvents) ? item.aiTriage.injuryEvents : []) {
        if (!ev || !ev.belongsToActiveTeam || !ev.isNewCurrentGameOrWeekInjury) continue;
        if (ev.status === 'none' || ev.status === 'unclear_context' || ev.status === 'speculative') continue;
        const pKey = ev.playerKey || normalizeRosterNameKey(ev.playerName || '');
        const pm = matcherByKey.get(pKey);
        if (!pm || inactiveSet.has(pm.key)) continue;

        let state = null;
        let probabilityPct = 50;
        let status = 'Questionable to Return';
        let badgeLabel = '50% • QTR (In-Game)';
        if (ev.status === 'did_not_return' || ev.status === 'placed_ir') {
          state = 'out';
          probabilityPct = 0;
          status = 'Out (In-Game)';
          badgeLabel = '0% • Out (In-Game)';
        } else if (ev.status === 'questionable') {
          const isConc = /concussion|head/i.test(String(ev.bodyPart || ''));
          state = 'questionable';
          probabilityPct = isConc ? 35 : 50;
          status = 'Questionable to Return';
          badgeLabel = `${probabilityPct}% • QTR (In-Game)`;
        } else if (ev.status === 'returned') {
          state = 'returned';
          probabilityPct = 99;
          status = 'Active';
          badgeLabel = '99% • In (Active)';
        } else {
          continue;
        }
        const prev = byKey.get(pm.key) || null;
        if (prev?.state === 'out' && state === 'questionable') {
          if (prev.injuryType === 'In-Game Injury' && ev.bodyPart) {
            byKey.set(pm.key, { ...prev, injuryType: ev.bodyPart });
          }
          continue;
        }
        const injType = ev.bodyPart || prev?.injuryType || 'In-Game Injury';
        const snippet = ev.evidenceQuote || text.slice(0, 180);
        byKey.set(pm.key, {
          key: pm.key,
          name: pm.name,
          position: pm.position,
          jersey: pm.jersey,
          state,
          status,
          probabilityPct,
          badgeLabel,
          injuryType: injType,
          summary: snippet,
          pubMs,
          latestItem: item,
          source: 'ai_triage'
        });
      }
      continue;
    }

    // Skip pre-game inactive list recaps posted right around kickoff
    if (/\b(?:today'?s|official|week\s*\d+|game[\s-]?day)\s+inactives\b/i.test(text)) continue;
    // Skip prior-season / teammate-praise retrospective blurbs
    if (PRIOR_SEASON_OR_PRAISE_RETROSPECTIVE_RE.test(text) && !FRESH_CURRENT_GAME_EXIT_CUE_RE.test(text)) continue;
    // Skip retrospective prior-week or pre-game active/cleared blurbs (e.g. Week 12 Seahawks blurbs published around Week 13 kickoff!)
    if (
      isRetrospectivePriorWeekOrPregameClearedBlurb(text, {
        currentWeek: windowState.week,
        teamAbbr: windowState.teamAbbr || '',
        oppAbbr: windowState.oppAbbr || '',
        oppName: windowState.oppName || ''
      })
    ) {
      continue;
    }

    const clauses = splitTextIntoInjuryClauses(text);
    let activeSubjectMatchers = [];
    const seenInTweetByKey = new Map();

    for (const clause of clauses) {
      const mentionedInClause = matchers.filter(pm => {
        if (inactiveSet.has(pm.key)) return false;
        if (doesClauseMentionPlayer(pm, clause, { allowUniqueSurname: true })) return true;
        // Intra-tweet surname resolution: if "Renardo Green" was already named earlier in this tweet,
        // "Green undergoes further evaluation" resolves directly to Renardo Green!
        if (seenInTweetByKey.has(pm.key) && pm.anySurnameRegex && pm.anySurnameRegex.test(clause)) {
          return true;
        }
        return false;
      });
      for (const pm of mentionedInClause) {
        if (pm.regex.test(clause)) seenInTweetByKey.set(pm.key, pm);
      }

      // Guard healthy replacement/consolation subjects ("Vederian Lowe in at RT for Colton McKivitz",
      // "Nate Hobbs is playing left cornerback", "Trent Williams came over to hug McKivitz/him")
      const repConsolMatch = IN_GAME_REPLACEMENT_OR_CONSOLATION_VERB_RE.exec(clause);
      let targetMatchersForClause = mentionedInClause.filter(pm => !isHealthyReplacementOrLineupClause(clause, pm));
      let isConsolationOnlyReferencingPrior = false;
      if (repConsolMatch && mentionedInClause.length > 0) {
        const verbIdx = repConsolMatch.index;
        const afterVerb = mentionedInClause.filter(pm => {
          const idx = findPlayerMentionOffsetInClause(pm, clause, { allowAnySurname: true });
          return idx >= verbIdx && !isHealthyReplacementOrLineupClause(clause, pm);
        });
        if (afterVerb.length > 0) {
          targetMatchersForClause = afterVerb;
        } else if (
          activeSubjectMatchers.length > 0 &&
          /\b(?:him|his)\b/i.test(clause.slice(verbIdx))
        ) {
          targetMatchersForClause = activeSubjectMatchers;
          isConsolationOnlyReferencingPrior = true;
        } else {
          targetMatchersForClause = [];
        }
      }

      if (targetMatchersForClause.length > 0) {
        if (!isConsolationOnlyReferencingPrior) {
          activeSubjectMatchers = targetMatchersForClause;
        }
      } else if (mentionedInClause.length > 0 && !repConsolMatch) {
        activeSubjectMatchers = [];
      }

      const hasMinorKnockOnly =
        /\b(?:shook it off and stayed in|stayed in the game|no injury|wind knocked out(?: of him)?|knocked the wind out|(?:missed|out for|sat out|exited for)\s+(?:a|one|two|1|2|a couple(?: of)?|a few)\s+(?:play|plays|snap|snaps)|for a play or two|for a couple(?: of)? (?:plays|snaps)|catching his breath|just a breather|back in on the next (?:play|snap|series|drive)|cramps?|cramping)\b/i.test(
          clause
        ) &&
        !/\b(?:ruled out|downgraded to out|doubtful to return|carted|cart\s+(?:is\s+)?(?:coming\s+)?out|(?:onto|on|into)\s+(?:a|the)\s+(?:medical\s+)?cart|air\s*cast|splint\b|immobiliz|locker room|tunnel|concussion|torn|fracture|broken|won['’]?t return|will not return|rolled\s+up\s+on|(?:exited|left)\s+(?:[\w'’ -]{0,24}\s+)?with\s+(?:a|an|his)\s+[a-z -]{2,24}\s+(?:injur\w*|sprain|strain|tear|spasm))\b/i.test(
          clause
        );
      if (hasMinorKnockOnly) continue;

      // Skip clause-level retrospective prior-week return / pre-game cleared blurbs
      // (e.g. "After missing last week with an ankle injury, Brock Purdy returned to action Sunday")
      // even inside a multi-player game recap that also reports another player's fresh in-game exit!
      if (
        (RETROSPECTIVE_PRIOR_ABSENCE_RE.test(clause) || PREGAME_ACTIVE_OR_CLEARED_BLURB_RE.test(clause)) &&
        !FRESH_CURRENT_GAME_EXIT_CUE_RE.test(clause)
      ) {
        continue;
      }

      const normClause = String(clause).replace(/[’‘]/g, "'");
      const normClauseDiagScrubbed = normClause.replace(DIAGNOSTIC_RULED_OUT_OBJECT_RE, 'cleared medical test');
      const isReturned =
        /\b(returned to (?:the|tonight'?s|sunday'?s|monday'?s|tuesday'?s|wednesday'?s|thursday'?s|friday'?s|saturday'?s|today'?s)?\s*(?:game|action|contest|matchup|field)|has returned|is back in the (?:game|huddle|lineup)|came back (?:in(?:to the game)?|out of the locker room|from the locker room)|back (?:in|into) the (?:game|huddle|lineup)|back on the field|back out (?:there|on the field)|(?:back|returned) from the locker room|on the field (?:for|to start)|cleared to return|cleared(?:\s+from)?\s+(?:the\s+)?concussion protocol|helmet back on(?: and (?:in|back|heading))?|exited (?:the )?(?:blue )?medical tent and (?:is )?back)\b/i.test(
          normClause
        ) &&
        !new RegExp(
          `\\b(?:(?:not|${GD_NEG_CONTRACTION_SRC}|never|yet\\s+to|unlikely\\s+to|questionable\\s+to|doubtful\\s+to|could|might|may|hoping\\s+to|trying\\s+to|looking\\s+to|expected\\s+to|if\\s+(?:he|they)|whether\\s+(?:he|they)|unless\\s+(?:he|they))\\s+(?:yet\\s+)?(?:been\\s+|be\\s+)?(?:return(?:ed|ing)?|back\\s+(?:in|on|out|from)|came\\s+back|cleared(?:\\s+to|\\s+from)?))\\b`,
          'i'
        ).test(normClause);

      const isRuledOutInGame =
        ((/\b(ruled out(?:\s+for\s+(?:the\s+(?:rest|remainder)|tonight|today|the\s+game))?|downgraded\s+to\s+out|out for the (?:rest|remainder|game|night|day|season|year)|out for (?:tonight|today)|will not return|won'?t return|did not return|didn'?t return|done for the (?:day|night|game|season|year)|(?:officially\s+)?out\s+with\s+(?:a|an)\s+[a-z -]{2,24}\s+injur\w*)\b/i.test(
          normClauseDiagScrubbed
        ) &&
          !/\breturn\s+(?:any\s+)?(?:punts?|kicks?|kickoffs?)\b/i.test(normClauseDiagScrubbed)) ||
          hasAffirmativeSeasonEndingPhrase(normClause)) &&
        !new RegExp(
          `\\b(?:not|${GD_NEG_CONTRACTION_SRC}|never|yet\\s+to\\s+be|could|might|may|if|whether|unless)\\b[^.;]{0,24}\\b(?:been\\s+|be\\s+)?ruled\\s+out\\b`,
          'i'
        ).test(normClauseDiagScrubbed);

      const isDoubtfulInGame =
        !isRuledOutInGame &&
        /\b(doubtful to return|carted (?:off|to|away|from|back|into|down)|(?:onto|on|into)\s+(?:a|the)\s+(?:medical\s+)?cart|loaded\s+onto\s+(?:a|the)\s+(?:medical\s+)?cart|cart\s+(?:is\s+)?(?:coming|comes|came|rolling|rolled|heading|headed)?\s*out|(?:bringing|brought|bring|calling|called|motion(?:ed|ing)?|wav(?:ed|ing)?)\s+(?:out\s+the\s+|for\s+the\s+)cart|medical\s+cart|in an air\s*cast|air\s*cast|splint\b|immobiliz\w*|on crutches|walking boot|gruesome\s+(?:[a-z-]+\s+)?injur\w*|deformed|unlikely to return)\b/i.test(
          normClause
        );

      const isQuestionableInGame =
        !isRuledOutInGame &&
        !isDoubtfulInGame &&
        !isReturned &&
        !/\b(?:bypassed|skipped|declined|did\s+not\s+enter|didn'?t\s+enter|avoided)\s+(?:the\s+)?(?:blue\s+)?(?:medical\s+)?tent\b/i.test(normClause) &&
        !/\bnon-contact\s+(?:jersey|penalt|foul|drill|warm[- ]?up)/i.test(normClause) &&
        !/\bleft\s+the\s+game\s+(?:with\s+a\s+\d+[- ]point\s+lead|in\s+garbage\s+time|early\s+in\s+(?:a|the)\s+(?:blowout|rout))\b/i.test(normClause) &&
        /\b(questionable to return|evaluated for (?:a|an)\b|being evaluated(?:\s+(?:for|in|by)\s+(?:a|an|the|trainers|medical))?|being checked (?:in|out in) the (?:blue )?(?:medical )?tent|blue medical tent|medical tent|(?:head(?:ed|ing)|going|went|walk(?:ed|ing)|taken|limp(?:ed|ing)|helped|escorted)\s+(?:off\s+)?(?:back\s+)?(?:to\s+the\s+locker\s+room|(?:into|to|down)\s+the\s+tunnel)|limped off|limping off|helped off|walked off with trainers|examined by trainers|(?:trainers|medical\s+staff)\s+(?:are\s+)?(?:out|rushing|attending|tending|checking|looking\s+at|examining|surrounding|working\s+on)|being\s+tended\s+to|tended\s+to\s+by\s+trainers|receiving\s+medical\s+attention|shaken up on the play|non-contact\s+(?:injur\w*|knee|ankle|achilles|leg|fall|collapse)|(?:down|staying\s+down|remained\s+down|still\s+down)\s+on\s+(?:the\s+)?(?:field|turf|grass)|(?:went|is|was)\s+down\s+(?:hard|clutching|grabbing|holding|after\s+getting\s+rolled|in\s+(?:a\s+lot\s+of\s+|visible\s+)?pain)|rolled\s+up\s+on|concussion (?:protocol|evaluation)|(?:exited|left) (?:tonight'?s|sunday'?s|monday'?s|tuesday'?s|wednesday'?s|thursday'?s|friday'?s|saturday'?s|today'?s|the)\s+(?:game|contest|matchup)(?!\s+with\s+a\s+\d+[- ]point\s+lead)|(?:exited|left)\s+(?:with|w\/)\s*(?:a|an|his)\s+[a-z -]{2,24}\s+(?:injur\w*|issue|pain|spasm|sprain|strain))\b/i.test(
          normClause
        );

      if (!isReturned && !isRuledOutInGame && !isDoubtfulInGame && !isQuestionableInGame) continue;

      const canCarrySubjects =
        mentionedInClause.length === 0 &&
        activeSubjectMatchers.length > 0 &&
        !clauseStartsWithDifferentPlayerSurname(clause, activeSubjectMatchers, matchers);
      const effectivePlayers =
        targetMatchersForClause.length > 0
          ? targetMatchersForClause
          : canCarrySubjects
            ? activeSubjectMatchers
            : [];
      if (effectivePlayers.length === 0) continue;

      const fallbackClauseBody =
        effectivePlayers.length === 1
          ? extractMedicalBodyPartFromClause(clause) ||
            (seenInTweetByKey.size <= 1 ? extractMedicalBodyPartFromClause(text) : '')
          : '';

      for (const pm of effectivePlayers) {
        if (inactiveSet.has(pm.key)) continue;

        const playerSpan = scopeClauseSpanForPlayer(clause, pm, effectivePlayers, { allowAnySurname: true });
        const extractedBodyPart =
          extractMedicalBodyPartFromClause(playerSpan) ||
          (effectivePlayers.length === 1 ? fallbackClauseBody : '');

        const prev = byKey.get(pm.key) || null;
        // Only recognize a "returned to the game" signal if the player had an in-game injury or explicit return report
        if (
          isReturned &&
          !prev &&
          !extractedBodyPart &&
          !/\breturn(?:ed)?\s+to\s+(?:the\s+|tonight'?s\s+|sunday'?s\s+|monday'?s\s+|thursday'?s\s+|saturday'?s\s+)?(?:game|action)\b/i.test(clause)
        ) {
          continue;
        }

        const injuryType = extractedBodyPart || prev?.injuryType || 'In-Game Injury';
        const isConcussionEval = /concussion|head/i.test(injuryType);

        let state = 'questionable';
        let probabilityPct = isConcussionEval ? 35 : 50;
        let status = 'Questionable to Return';
        let badgeLabel = `${probabilityPct}% • QTR (In-Game)`;

        if (isRuledOutInGame) {
          state = 'out';
          probabilityPct = 0;
          status = 'Out (In-Game)';
          badgeLabel = '0% • Out (In-Game)';
        } else if (isDoubtfulInGame) {
          state = 'doubtful';
          probabilityPct = 20;
          status = 'Doubtful to Return';
          badgeLabel = '20% • Doubtful (In-Game)';
        } else if (isReturned) {
          state = 'returned';
          probabilityPct = 99;
          status = 'Active';
          badgeLabel = '99% • In (Active)';
        }

        // Monotonic state-transition guards against lagging wire/RotoWire blurbs:
        // 1. Once ruled OUT, a delayed QTR/Doubtful blurb cannot downgrade OUT back to QTR (though we may enrich body part).
        if (prev?.state === 'out' && (state === 'questionable' || state === 'doubtful')) {
          if (prev.injuryType === 'In-Game Injury' && extractedBodyPart) {
            byKey.set(pm.key, { ...prev, injuryType: extractedBodyPart });
          }
          continue;
        }
        // 2. Once explicitly RETURNED to action, ignore lagging QTR blurbs within 12m unless explicit non-negated re-injury language appears.
        const clauseWithoutNegReinjury = String(clause).replace(
          /\b(?:without|avoid(?:s|ed|ing)?|no\s+sign\s+of|didn['’]?t|did\s+not|not)\s+(?:re-?injur\w*|re-?aggravat\w*|aggravat\w*)\b/gi,
          'clear'
        );
        if (
          prev?.state === 'returned' &&
          state === 'questionable' &&
          pubMs - prev.pubMs <= 12 * 60_000 &&
          !RE_INJURY_RE.test(clauseWithoutNegReinjury)
        ) {
          continue;
        }
        // 3. Once DOUBTFUL/carted, ignore lagging generic QTR blurbs within 20m unless explicitly "upgraded to questionable".
        if (
          prev?.state === 'doubtful' &&
          state === 'questionable' &&
          pubMs - prev.pubMs <= 20 * 60_000 &&
          !/\bupgraded\s+to\s+questionable\b/i.test(clause)
        ) {
          if (prev.injuryType === 'In-Game Injury' && extractedBodyPart) {
            byKey.set(pm.key, { ...prev, injuryType: extractedBodyPart });
          }
          continue;
        }

        const cleanHeadline = String(item?.fullText || item?.title || item?.headline || clause).trim();
        byKey.set(pm.key, {
          key: pm.key,
          name: pm.name,
          position: pm.position,
          jersey: pm.jersey,
          state,
          probabilityPct,
          status,
          badgeLabel,
          injuryType,
          publishedAt: new Date(pubMs).toISOString(),
          pubMs,
          latestSummary: cleanHeadline,
          latestItem: item
        });
      }
    }
  }

  // Reconcile against live ESPN Play-by-Play & Box Score participation events (if available):
  // If an actively injured player records a verified on-field play / live stat strictly AFTER their
  // latest exit report (>= 90s buffer), transition them to `returned` (`99% • In (Active)`) cleanly!
  // If a newer beat exit report arrives AFTER that play (`sig.pubMs > ev.ms - 90s`), the exit stands!
  const liveParticipation = options?.liveParticipation || windowState?.liveParticipation || null;
  if (liveParticipation?.byKey && typeof liveParticipation.byKey === 'object') {
    for (const [k, sig] of byKey.entries()) {
      if (!sig || sig.state === 'returned') continue;
      const pEntry = liveParticipation.byKey[k];
      const events = Array.isArray(pEntry?.events) ? pEntry.events : [];
      if (events.length === 0) continue;
      const minReturnMs = (Number(sig.pubMs) || 0) + LIVE_PBP_RETURN_MIN_BUFFER_MS;
      const qualifying = events.filter(ev => {
        if (!ev || !Number.isFinite(ev.ms) || ev.ms < minReturnMs) return false;
        // If explicitly ruled OUT on the wire, require an authoritative ESPN athlete-ID match (PBP participant or boxscore delta)
        if (sig.state === 'out' && !ev.confirmedById) return false;
        return true;
      });
      if (qualifying.length === 0) continue;
      const latestEv = qualifying[qualifying.length - 1];
      const qClock = [latestEv.quarterLabel, latestEv.clock].filter(Boolean).join(' ').trim();
      const shortAct = latestEv.shortLabel || 'back on field';
      const detailStr = qClock ? `Returned to game (${qClock} — ${shortAct})` : `Returned to game (${shortAct})`;
      const sourceLabel = latestEv.source === 'espn_boxscore' ? 'ESPN Live Box Score' : 'ESPN Live Play-by-Play';
      byKey.set(k, {
        ...sig,
        state: 'returned',
        probabilityPct: 99,
        status: 'Active',
        badgeLabel: '99% • In (Active)',
        returnedAtMs: latestEv.ms,
        returnedAt: new Date(latestEv.ms).toISOString(),
        returnEvidence: {
          returnedAtMs: latestEv.ms,
          returnedAt: new Date(latestEv.ms).toISOString(),
          quarterLabel: latestEv.quarterLabel || '',
          clock: latestEv.clock || '',
          shortLabel: shortAct,
          detail: detailStr,
          playText: latestEv.playText || '',
          source: latestEv.source || 'espn_pbp',
          sourceLabel,
          sourceUrl: liveParticipation.gameUrl || ''
        },
        latestSummary: sig.latestSummary ? `${detailStr} • Earlier: ${sig.latestSummary}` : detailStr
      });
    }
  }

  const list = [...byKey.values()].sort(
    (a, b) => a.probabilityPct - b.probabilityPct || b.pubMs - a.pubMs
  );
  return { byKey, list };
}

/**
 * Parses recent wire items (tweets/blurbs near kickoff) to detect official inactive lists,
 * individual inactive scratches, active confirmations, late warmup scratches, and rare emergency/GTD active tags.
 * Evaluates chronologically & per-clause (with multi-line bulleted list support and abbreviation masking)
 * so mixed tweets never cross-contaminate and T-20m warmup scratches override earlier active notes.
 */
export function extractWireGameDaySignals(newsItems = [], candidatePlayers = [], kickoffMs = 0, options = {}) {
  const inactiveKeys = new Set();
  const activeKeys = new Set();
  const gtdActiveKeys = new Set();
  const emergencyQbKeys = new Set();
  const lateOverrideInactiveKeys = new Set();
  let hasOfficialListSignal = false;

  const targetCanon = options?.teamAbbr ? normalizeCanonicalTeamAbbr(options.teamAbbr) : null;
  const isDelayed = Boolean(options?.isDelayed);
  const minPubMs = Number.isFinite(kickoffMs) && kickoffMs > 0 ? kickoffMs - 4.5 * 3600_000 : 0;
  const maxPubMs = Number.isFinite(options?.safetyEndMs)
    ? options.safetyEndMs
    : Number.isFinite(kickoffMs) && kickoffMs > 0
      ? kickoffMs + (isDelayed ? MAX_EXTENDED_LIVE_GAME_DURATION_MS : 4.5 * 3600_000)
      : Infinity;
  // Widen pregame scratch discovery to ko+35m (or full delay window) for late-posting inactive lists,
  // while still filtering out post-kickoff in-game injury exits.
  const pregameCutoffMs = isDelayed
    ? maxPubMs
    : Number.isFinite(kickoffMs) && kickoffMs > 0
      ? kickoffMs + 35 * 60_000
      : Infinity;
  const liveExitGuardMs = Number.isFinite(kickoffMs) && kickoffMs > 0 ? kickoffMs - 2 * 60_000 : Infinity;

  const playerMatchers = buildCandidateMatchers(candidatePlayers);
  const chronological = [];
  for (const item of newsItems || []) {
    const pubMs = Date.parse(item?.publishedAt || '');
    if (Number.isFinite(pubMs) && (pubMs < minPubMs || pubMs > maxPubMs)) continue;
    // Separate title/fullText/headline/summary with newlines so a headline like
    // "Mike Evans, Deebo Samuel, and Dominick Puni will all play" NEVER merges into
    // a summary listing "The 49ers inactive list is out: QB Kurtis Rourke..."!
    const text = [item?.title, item?.fullText, item?.headline, item?.summary]
      .map(s => String(s || '').trim())
      .filter((s, idx, arr) => s && (idx === 0 || s !== arr[idx - 1]))
      .join('\n');
    if (!text) continue;
    chronological.push({ item, pubMs: Number.isFinite(pubMs) ? pubMs : 0, text });
  }
  chronological.sort((a, b) => a.pubMs - b.pubMs);

  const latestStatusByKey = new Map(); // key -> { status: 'inactive' | 'active' | 'gtd', pubMs }

  for (const { item, pubMs, text } of chronological) {
    // Ignore mid-game injury exit blurbs after kickoff so they don't mutate the pregame Declared Inactives card
    if (
      pubMs > liveExitGuardMs &&
      /\b(to return|remainder of|rest of the|medical tent|locker room|exited (?:tonight'?s|sunday'?s|monday'?s|thursday'?s|saturday'?s|today'?s|the)\s+game|left the game)\b/i.test(
        text
      )
    ) {
      continue;
    }
    if (pubMs > pregameCutoffMs && !/\binactives?\b/i.test(text)) {
      continue;
    }

    const listHeaderHit =
      /(?:today'?s|game[\s-]?day|week\s*\d+|official|[a-z0-9 .'-]{2,28})?\s*\binactives?(?:\s+(?:players?|list))?(?:\s+(?:vs\.?|against|at|for)\s+[^\n:]{2,35})?\s*[:\-]/i.exec(
        text
      );
    const hasGenericListMarker =
      Boolean(listHeaderHit) || /game[\s-]?day inactives|today'?s inactives|inactive players for week/i.test(text);

    // Handle multi-line bulleted inactives tweets (e.g. "49ers inactives vs. Vikings:\nQB Kurtis Rourke (3rd QB)\nWR Mike Evans...")
    const multilineSource = String(item?.fullText || item?.title || item?.headline || text);
    const mlMatch =
      /(?:^|\n)([^\n]{0,85}?\binactives?(?:\s+(?:players?|list))?(?:\s+(?:vs\.?|against|at|for)\s+[^\n:]{2,35})?\s*[:\-])[ \t]*\n([\s\S]+)/i.exec(
        multilineSource
      );
    let clauseScanText = text;
    if (mlMatch) {
      const headerLine = mlMatch[1] || '';
      const beforeVs = headerLine.split(/\b(?:vs\.?|against|at)\b/i)[0] || headerLine;
      const headerTeam = detectTeamAbbrInHeading(beforeVs);
      const teamMatches = !targetCanon || !headerTeam || headerTeam === targetCanon;
      if (teamMatches) {
        hasOfficialListSignal = true;
        // Preserve blank lines so a trailing prose paragraph (e.g. "\n\nNate Hobbs is active...") NEVER gets misread as inactive!
        const rawBodyLines = (mlMatch[2] || '').split(/\r?\n/);
        let matchedInBlock = 0;
        let stopLineIdx = rawBodyLines.length;
        for (let lineIdx = 0; lineIdx < rawBodyLines.length; lineIdx += 1) {
          const ln = rawBodyLines[lineIdx].trim();
          if (!ln) {
            if (matchedInBlock >= 2) {
              stopLineIdx = lineIdx;
              break;
            }
            continue;
          }
          if (
            /^(?:active\b|questionable\s+players|key\s+actives|note:|also\s+active|ruled\s+active|available\b|will\s+play\b)/i.test(
              ln
            )
          ) {
            stopLineIdx = lineIdx;
            break;
          }
          // Stop if prose resumes after the inactive list (active confirmation, debut, starter note, or long sentence)
          if (
            matchedInBlock >= 2 &&
            (/\b(?:is\s+active|are\s+active|also\s+active|will\s+play|is\s+available|are\s+available|activated\s+from|makes?\s+his\s+.*debut|is\s+qb[12]\b|will\s+start|serves?\s+as\s+(?:his\s+)?backup)\b/i.test(
              ln
            ) ||
              ln.length > 90)
          ) {
            stopLineIdx = lineIdx;
            break;
          }
          const lineHeaderTeam = /\binactives?\b/i.test(ln) ? detectTeamAbbrInHeading(ln.split(/\b(?:vs\.?|against|at)\b/i)[0]) : null;
          if (lineHeaderTeam && targetCanon && lineHeaderTeam !== targetCanon) {
            stopLineIdx = lineIdx;
            break;
          }
          const isEmergLine =
            /\bemergency\s+(?:third|3rd)?\s*(?:quarterback|qb)\b|\(\s*(?:emergency\s+)?(?:3rd|third)\s+qb\s*\)/i.test(ln);
          let lineMatchedPlayer = false;
          for (const pm of playerMatchers) {
            if (pm.regex.test(ln)) {
              lineMatchedPlayer = true;
              matchedInBlock += 1;
              latestStatusByKey.set(pm.key, { status: 'inactive', pubMs });
              if (isEmergLine) emergencyQbKeys.add(pm.key);
            }
          }
          if (!lineMatchedPlayer && matchedInBlock >= 2 && /[.!?]$/.test(ln)) {
            stopLineIdx = lineIdx;
            break;
          }
        }
        if (matchedInBlock >= 2) {
          // Keep BOTH pre-list prose AND post-list prose (e.g. "Nate Hobbs is active") for clause evaluation,
          // excluding only the already-parsed multiline inactive list block itself!
          const preList = multilineSource.slice(0, mlMatch.index).trim();
          const postList = rawBodyLines.slice(stopLineIdx).join('\n').trim();
          clauseScanText = [preList, postList].filter(Boolean).join('\n');
          if (!clauseScanText) continue;
        }
      }
    }

    if (hasGenericListMarker) {
      const preVs = listHeaderHit ? listHeaderHit[0].split(/\b(?:vs\.?|against|at)\b/i)[0] : text.slice(0, 70);
      const detected = detectTeamAbbrInHeading(preVs);
      if (!targetCanon || !detected || detected === targetCanon) {
        hasOfficialListSignal = true;
      }
    }

    const clauses = splitTextIntoGameDayClauses(clauseScanText);

    for (const rawClause of clauses) {
      if (/\b(?:to return|remainder of|rest of the game)\b/i.test(rawClause)) continue;

      let clause = rawClause;
      const normRawClause = String(rawClause).replace(/[’‘]/g, "'");

      // CRITICAL: Journalistic headlines like
      //   "49ers inactives: Mike Evans, Deebo Samuel officially in vs. Chargers"
      //   "49ers Week 15 inactives: Deebo Samuel, Mike Evans active vs. Chargers"
      //   "Inactives: Running backs Cam Skattebo, Tyrone Tracy Jr. return"
      // use "<Team> inactives:" as a TOPIC LABEL before announcing ACTIVE / RETURNING players!
      // Strip the topic prefix whenever the post-colon text announces active/playing/returning players
      // (and is NOT an actual position-prefixed inactive roll call).
      const topicInactivesPrefixMatch = normRawClause.match(
        /^((?:today'?s |game[\s-]?day |official |week\s*\d+\s+|(?:thursday|sunday|monday|saturday)(?:\s+night)?\s+|[a-z0-9 .'-]{2,34}\s+)?inactives?(?:\s+(?:players?|list|report|news|updates?))?(?:\s+(?:vs\.?|against|at|for)\s+[^:\n]{2,35})?\s*:\s*)(.+)$/i
      );
      let strippedActiveTopicHeadline = false;
      if (topicInactivesPrefixMatch) {
        const afterColon = topicInactivesPrefixMatch[2] || '';
        const hasActiveHeadlinePredicate =
          /\b(?:officially\s+(?:in|active|available|playing|good\s+to\s+go)|(?:is|are|both|all)\s+(?:officially\s+)?(?:in\b(?:\s+(?:vs\.?|against|at|for|tonight|today|sunday|monday|thursday|saturday))?|active|available|up\b|playing|good\s+to\s+go|suiting\s+up|cleared)|active\s+(?:vs\.?|against|at|for|tonight|today|sunday|monday|thursday|saturday)|will\s+(?:all\s+|both\s+)?play|expected\s+to\s+play|set\s+to\s+play|good\s+to\s+go|suiting\s+up|in\s+the\s+lineup|return(?:s|ing)?(?:\s+(?:vs\.?|against|at|for|tonight|today))?)\b/i.test(
            afterColon
          );
        const looksLikePosRollCall =
          /(?:\b(?:QB|RB|FB|WR|TE|OL|OT|OG|C|T|G|DL|DE|DT|NT|EDGE|LB|ILB|OLB|CB|DB|S|FS|SS|K|PK|P|LS)\s+[A-Z][A-Za-z'.-]+\s+[A-Z][A-Za-z'.-]+[\s,;/-]+){2,}/.test(
            afterColon
          );
        if (hasActiveHeadlinePredicate && !looksLikePosRollCall) {
          clause = afterColon.trim();
          strippedActiveTopicHeadline = true;
        }
      }

      const isNegatedInactive =
        /\b(?:not|isn['’]?t|aren['’]?t|wasn['’]?t|won['’]?t\s+be|no\s+longer)\s+(?:be\s+)?(?:among\s+(?:today['’]?s\s+|the\s+)?|on\s+(?:the\s+)?|declared\s+|officially\s+)?inactives?\b|\boff\s+the\s+inactive\s+list\b/i.test(
          clause
        );

      const normWireClause = String(clause).replace(/[’‘]/g, "'");
      const normWireClauseDiagScrubbed = normWireClause.replace(DIAGNOSTIC_RULED_OUT_OBJECT_RE, 'cleared medical test');

      const isNegatedActiveProse = new RegExp(
        `\\b(?:not|${GD_NEG_CONTRACTION_SRC}|never|no\\s+longer|if|whether|unless|could|might|may|unlikely\\s+to)\\b[^.;]{0,28}\\b(?:officially\\s+)?(?:active|in\\s+(?:vs\\.?|against|for|tonight|today)|suiting\\s+up|cleared\\s+to\\s+play|good\\s+to\\s+go|in\\s+the\\s+lineup|will\\s+play|available)\\b`,
        'i'
      ).test(normWireClause);

      const hasExplicitActiveSignal =
        !isNegatedActiveProse &&
        (/\b(officially\s+(?:active|in(?:\s+(?:vs\.?|against|at|for|tonight|today|sunday|monday|thursday|saturday)|$))|is\s+(?:officially\s+)?active(?:\s+(?:today|tonight|for|against|vs\.?|at))?|are\s+(?:all\s+|both\s+)?(?:also\s+|officially\s+)?(?:active|available|up(?:\s+(?:today|tonight|for|vs\.?|against)|$))(?:\s+(?:today|tonight|for|against|vs\.?|at))?|both\s+(?:are\s+)?(?:officially\s+)?(?:active|in(?:\s+(?:vs\.?|against|at|for|tonight|today))?|available|playing)|all\s+(?:(?:two|three|four|five|\d+)\s+)?(?:are\s+)?(?:officially\s+)?(?:active|available|playing)|active\s+(?:today|tonight|for|vs\.?|against|at)\s+(?:today|tonight|sunday|monday|thursday|saturday|[a-z0-9]{2,})|will\s+(?:all\s+|both\s+)?play(?:\s+(?:today|tonight|sunday|monday|thursday|saturday|vs\.?|against|at))?|suiting\s+up|cleared\s+to\s+play|good\s+to\s+go(?:\s+(?:today|tonight|for\s+(?:today|tonight|sunday|monday|thursday|saturday)))?|will\s+officially\s+have\b)\b/i.test(
          normWireClause
        ) ||
          /:\s*(?:active|will\s+play|playing|good\s+to\s+go|cleared\s+to\s+play|in\s+the\s+lineup)\b/i.test(normWireClause));

      const isInactiveListClause =
        !strippedActiveTopicHeadline &&
        !isNegatedInactive &&
        !hasExplicitActiveSignal &&
        /\b(?:today'?s |game[\s-]?day |49ers |official |week \d+ |[a-z]+ )?inactives?(?:\s+players?|\s+list)?(?:\s+(?:vs\.?|against|at|for)\s+[^:\n]{2,35})?\s*:/i.test(
          clause
        );
      if (isInactiveListClause && targetCanon) {
        const beforeColon = clause.split(':')[0] || '';
        const listOwner = detectTeamAbbrInHeading(beforeColon.split(/\b(?:vs\.?|against|at)\b/i)[0]);
        if (listOwner && listOwner !== targetCanon) continue;
      }

      const isEmergencyQbClause =
        /\bemergency\s+(?:third|3rd)?\s*(?:quarterback|qb)\b|\(\s*(?:emergency\s+)?(?:3rd|third)\s*(?:quarterback|qb)\s*\)|\(\s*3qb\s*\)/i.test(clause);
      const isWarmupScratchClause =
        /\b(?:(?:scratched|injured|tweaked|aggravat\w*|pulled|ruled\s+out|inactive)[^.;]{0,45}\b(?:in|during|after|following)\s+(?:pre-?game\s+)?warmups?|(?:in|during|after|following)\s+(?:pre-?game\s+)?warmups?[^.;]{0,45}\b(?:scratched|ruled\s+out|inactive|downgraded|will\s+not\s+play|won'?t\s+play)|pre-?game\s+warmups?\s+injur\w*|pregame\s+injur\w*|downgraded[^.;]{0,45}to\s+(?:out|inactive)|late\s+(?:scratch|inactive|addition\s+to\s+(?:the\s+)?inactive\s+list)|added\s+to\s+(?:the\s+)?inactive\s+list|surprise\s+inactive|unexpectedly\s+inactive)\b/i.test(
          normWireClause
        );

      const isNegatedRuledOut = new RegExp(
        `\\b(?:not|${GD_NEG_CONTRACTION_SRC}|never|yet\\s+to\\s+be|could|might|may|if|whether|unless)\\b[^.;]{0,28}\\b(?:been\\s+|be\\s+)?(?:ruled\\s+out|a\\s+healthy\\s+scratch|inactive|will\\s+not\\s+play|won't\\s+play)\\b`,
        'i'
      ).test(normWireClauseDiagScrubbed);

      const isInactiveProse =
        !isNegatedInactive &&
        !isNegatedRuledOut &&
        !hasExplicitActiveSignal &&
        (isInactiveListClause ||
          /\b(is inactive|are inactive|officially inactive|among .*inactives|ruled out(?:\s+for\s+(?:today|tonight|sunday|monday|thursday|saturday|week\s*\d+|the\s+game))?|downgraded[^.;]{0,45}to\s+(?:out|inactive)|will not play(?:\s+(?:today|tonight|sunday|monday|thursday|saturday|in\s+sunday|in\s+monday|in\s+thursday|in\s+saturday))?|won'?t play(?:\s+(?:today|tonight|sunday|monday|thursday|saturday|in\s+(?:sunday|monday|thursday|saturday)'?s\s+game))?|healthy scratch|scratched\s+(?:for|from|in\s+warmups)|inactive\s+(?:today|tonight|for|vs\.?|against)|added\s+to\s+(?:the\s+)?inactive\s+list)\b/i.test(
            normWireClauseDiagScrubbed
          ) ||
          /:\s*(?:inactive|ruled out|out\s+(?:for|vs\.?|against|today|tonight|sunday|monday|thursday|saturday)|won'?t play|will not play|not active)\b/i.test(
            normWireClauseDiagScrubbed
          ));
      const isEmergencyGtdProse =
        !isInactiveProse &&
        /\b(available only in an emergency|active as (?:an? )?emergency|active.*game-time decision on snaps|snap[\s-]count limit)\b/i.test(
          normWireClause
        );
      const isActiveProse = !isInactiveProse && hasExplicitActiveSignal;

      if (!isInactiveProse && !isEmergencyGtdProse && !isActiveProse) continue;

      for (const pm of playerMatchers) {
        if (!doesClauseMentionPlayer(pm, clause, { allowUniqueSurname: isWarmupScratchClause })) continue;
        const prev = latestStatusByKey.get(pm.key);
        if (isInactiveProse && !isActiveProse) {
          // CRITICAL: Only mark `lateOverrideInactiveKeys` on an EXPLICIT warmup-scratch / late-downgrade clause
          // — NEVER merely because `prev?.status === 'active'` (which allowed ambiguous wire headlines like
          // "49ers inactives: Mike Evans, Deebo Samuel officially in" to override official club inactive lists!).
          if (isWarmupScratchClause) {
            lateOverrideInactiveKeys.add(pm.key);
          }
          latestStatusByKey.set(pm.key, { status: 'inactive', pubMs });
          if (isEmergencyQbClause) emergencyQbKeys.add(pm.key);
        } else if (isEmergencyGtdProse) {
          latestStatusByKey.set(pm.key, { status: 'gtd', pubMs });
          gtdActiveKeys.add(pm.key);
        } else if (isActiveProse && !isInactiveProse) {
          // Do not let an older/same-timestamp active mention overwrite a genuine late warmup scratch
          if (!lateOverrideInactiveKeys.has(pm.key) || pubMs > (prev?.pubMs || 0) + 5 * 60_000) {
            latestStatusByKey.set(pm.key, { status: 'active', pubMs });
            lateOverrideInactiveKeys.delete(pm.key);
          }
        }
      }
    }
  }

  for (const [k, rec] of latestStatusByKey.entries()) {
    if (rec.status === 'inactive') {
      inactiveKeys.add(k);
    } else if (rec.status === 'active' || rec.status === 'gtd') {
      activeKeys.add(k);
    }
  }

  if (inactiveKeys.size >= 4) {
    hasOfficialListSignal = true;
  }

  return {
    inactiveKeys,
    activeKeys,
    gtdActiveKeys,
    emergencyQbKeys,
    lateOverrideInactiveKeys,
    hasOfficialListSignal
  };
}

const OFFENSIVE_LINE_POSITIONS = new Set(['OL', 'OT', 'OG', 'T', 'G', 'C', 'LT', 'LG', 'RG', 'RT']);
const SPECIALIST_POSITIONS = new Set(['K', 'PK', 'P', 'LS']);
const NON_ACTIVE_ROSTER_STATUS_RE =
  /\b(?:injured\s+reserve|reserve\s*\/\s*(?:injured|pup|nfi|suspended|non-football|covid|exempt)|(?:\bir\b)|pup\b|nfi\b|suspended|practice\s+squad|waived|released|free\s+agent)\b/i;

export function isNonMedicalScratchReason(raw = '') {
  const clean = String(raw || '')
    .trim()
    .replace(/^[\(\[\s]+|[\)\]\s]+$/g, '')
    .trim();
  if (!clean) return true;
  return /^(?:healthy\s*scratch.*|coach'?s?\s*decision.*|not\s+injury\s+related.*|nir\b.*|inactive(?:\s*\(.*\))?|rest|vet(?:eran)?\s*rest|personal|undisclosed|cleared(?:\s*[—–-]\s*no\s+designation)?|no\s+(?:official\s+)?(?:injury\s+)?designation|injury\s*\(out\)|out|none|n\/a|healthy|emergency\s*(?:3rd|third)?\s*(?:quarterback|qb).*|(?:3rd|third)\s*(?:quarterback|qb).*)$/i.test(
    clean
  );
}

export function extractMedicalInjuryFromNotes(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return '';
  if (
    /\b(?:no\s+injury|not\s+injury\s+related|healthy\s+scratch|coach'?s?\s+decision|reverted\s+to\s+(?:the\s+)?(?:[\w\s'-]+\s+)?practice\s+squad)\b/i.test(
      raw
    ) &&
    !/\b(?:warmups?\s+injur(?:y|ies|ed)|pre-?game\s+injur(?:y|ies|ed)|suffered\s+an?|tweaked|aggravat(?:e|ed|es|ing)|illness)\b/i.test(raw)
  ) {
    return '';
  }
  const bodyPart = extractMedicalBodyPartFromClause(raw);
  if (bodyPart) {
    return bodyPart;
  }
  if (/\b(?:illness|sick|flu|migraine|warmup\s+injury|pre-?game\s+injury|tweaked|suffered\s+an?\s+injury)\b/i.test(raw)) {
    return /\b(?:illness|sick|flu|migraine)\b/i.test(raw) ? 'Illness' : 'Pregame Injury';
  }
  return '';
}

/**
 * NFL Game-Day Active Roster Limit:
 * - Maximum **48** active dressed players ONLY when at least **8 offensive linemen** are active.
 * - Maximum **47** active dressed players otherwise.
 * (Emergency 3rd QB is designated from the inactives list and does NOT count against the 47/48 active cap.)
 */
export function computeNflGameDayActiveLimit(activePlayers = []) {
  let olCount = 0;
  for (const p of activePlayers || []) {
    const pos = String(p?.position || '').trim().toUpperCase();
    if (OFFENSIVE_LINE_POSITIONS.has(pos)) olCount += 1;
  }
  return olCount >= 8 ? 48 : 47;
}

function scoreGameDayActiveCertainty(p = {}) {
  let score = 0;
  if (p.isConfirmedActiveWire) score += 1000;
  const pos = String(p.position || '').trim().toUpperCase();
  if (SPECIALIST_POSITIONS.has(pos)) score += 800;
  if (p.isStarter) score += 600;
  if (p._fromActiveRoster !== false) score += 300;
  if (p.depthSlot) score += 200;
  if (pos === 'QB') {
    const ds = String(p.depthSlot || '').toUpperCase();
    if (ds === 'QB1' || ds === 'QB2') score += 180;
    else if (!ds) score -= 120;
  }
  const snap = Number(p.snapPct);
  if (Number.isFinite(snap) && snap > 0) {
    score += Math.min(100, snap);
  }
  return score;
}

/**
 * Reconciles the candidate active list to the strict NFL 47/48 game-day active limit:
 *  1. Filters out IR/Reserve/Suspended players (unless explicitly confirmed active on game day).
 *  2. Prefers an authoritative per-game active set (e.g. ESPN Core Event Roster `active: true` list with >=44 matches).
 *  3. Enforces the hard NFL active cap (`48` with >=8 active OL, `47` otherwise) so stale 55-man ESPN team rosters
 *     or un-reverted PS elevations can NEVER display 49–52 active players on game day.
 */
function reconcileActiveRosterToNflLimit(
  actives = [],
  { authoritativeActiveKeySet = null, authoritativeActiveIdSet = null, irKeySet = null } = {}
) {
  let working = (actives || []).filter(p => {
    const k = normalizeLookupName(p?.name || '');
    if (irKeySet && k && irKeySet.has(k) && !p.isConfirmedActiveWire) return false;
    return true;
  });

  const hasAuthIds = authoritativeActiveIdSet instanceof Set && authoritativeActiveIdSet.size >= 44;
  const hasAuthKeys = authoritativeActiveKeySet instanceof Set && authoritativeActiveKeySet.size >= 44;
  if (hasAuthIds || hasAuthKeys) {
    const matchedAuth = working.filter(p => {
      const pid = p?.id ?? p?.playerId;
      if (hasAuthIds && pid != null && pid !== '' && authoritativeActiveIdSet.has(String(pid))) return true;
      if (hasAuthKeys && authoritativeActiveKeySet.has(normalizeLookupName(p?.name || ''))) return true;
      return false;
    });
    if (matchedAuth.length >= 44) {
      working = matchedAuth;
    }
  }

  const nflMaxActives = computeNflGameDayActiveLimit(working);
  if (working.length <= nflMaxActives) {
    return {
      actives: working,
      nflMaxActives,
      trimmedCount: (actives || []).length - working.length
    };
  }

  // Sort by dress certainty descending so starters, specialists, depth-charted players & high-snap rotation stay intact
  const ranked = [...working].sort((a, b) => {
    const sDiff = scoreGameDayActiveCertainty(b) - scoreGameDayActiveCertainty(a);
    if (sDiff !== 0) return sDiff;
    return (a.jersey ?? 99) - (b.jersey ?? 99) || String(a.name || '').localeCompare(String(b.name || ''));
  });

  let kept = [];
  if (nflMaxActives === 48) {
    // Preserve top 8 OL so the 48-man rule (>=8 OL active) remains internally consistent, then fill remaining 40 slots
    const olPlayers = ranked.filter(p => OFFENSIVE_LINE_POSITIONS.has(String(p?.position || '').trim().toUpperCase()));
    const lockedOl = olPlayers.slice(0, 8);
    const lockedOlKeys = new Set(lockedOl.map(p => normalizeLookupName(p?.name || '')));
    const remaining = ranked.filter(p => !lockedOlKeys.has(normalizeLookupName(p?.name || '')));
    kept = [...lockedOl, ...remaining.slice(0, Math.max(0, 48 - lockedOl.length))];
  } else {
    kept = ranked.slice(0, nflMaxActives);
  }

  return {
    actives: kept,
    nflMaxActives: computeNflGameDayActiveLimit(kept),
    trimmedCount: (actives || []).length - kept.length
  };
}

/**
 * Builds the Game-Day Inactives + Collapsible Active Roster model (Offense, Defense, Special Teams)
 * for either the 49ers or the Opposing Team.
 *
 * Robust to posting delays right around T-90m:
 *  - Shows immediately at T-90m with `isOfficialListPosted: false` ("Official Inactives Pending") + pre-declared Out players
 *  - Flips to `isOfficialListPosted: true` the moment official inactives post on team RSS/RotoWire/Sleeper/wire or kickoff starts
 */
export function buildTeamGameDayRosterModel({
  teamAbbr = 'SF',
  teamName = 'San Francisco 49ers',
  activeRosterPlayers = null,
  allRosterPlayers = null,
  rosterPlayers = null,
  injuryReport = null,
  injuryReportRows = null,
  irReserve = null,
  competitorEntries = [],
  newsItems = null,
  rawNewsItems = null,
  liveFeedData = null,
  livePlayedPlayerIds = null,
  windowState = null,
  windowInfo = null
} = {}) {
  const effectiveWindow = windowState || windowInfo;
  if (!effectiveWindow?.isActive) {
    return { isActive: false };
  }
  const livePlayedIdSet = new Set((Array.isArray(livePlayedPlayerIds) ? livePlayedPlayerIds : []).map(String));

  const effectiveRoster = activeRosterPlayers || rosterPlayers || [];
  const effectiveInjuryReport = injuryReport || injuryReportRows || [];
  const effectiveNews = newsItems || rawNewsItems || [];
  // Build full-roster metadata index (including practice_squad elevations like Brandin Cooks!)
  // strictly for enriching declared inactive/active entries with headshots, playerIds, jerseys & Player Sheet links.
  const fullRosterMetaByKey = new Map();
  const fullRosterMetaById = new Map();
  for (const rp of [...(allRosterPlayers || []), ...effectiveRoster]) {
    if (!rp || typeof rp !== 'object') continue;
    const rn = sanitizePlayerDisplayName(rp.name || '');
    const rk = normalizeLookupName(rn);
    const rpid = rp.id || rp.playerId ? String(rp.id || rp.playerId) : '';
    if (rk && !fullRosterMetaByKey.has(rk)) fullRosterMetaByKey.set(rk, rp);
    if (rpid && !fullRosterMetaById.has(rpid)) fullRosterMetaById.set(rpid, rp);
  }

  const irKeySet = new Set(
    (Array.isArray(irReserve) ? irReserve : [])
      .map(p => normalizeLookupName(p?.name || ''))
      .filter(Boolean)
  );
  const effectiveCompEntries = [
    ...(competitorEntries || []),
    ...((liveFeedData?.inactives || []).map(item => ({
      ...item,
      name: item.name,
      position: item.position || 'ATH',
      jersey: item.jersey ?? null,
      reason: item.reason || item.injuryType || '',
      active: false,
      isInactive: true
    })))
  ];

  const feedActiveKeySet = new Set(
    (liveFeedData?.activeNames || []).map(nm => normalizeLookupName(nm)).filter(Boolean)
  );
  const feedActiveIdSet = new Set(
    (liveFeedData?.activePlayerIds || []).map(id => String(id)).filter(Boolean)
  );
  const feedEmergencyQbSet = new Set(
    (liveFeedData?.emergencyQbNames || []).map(nm => normalizeLookupName(nm)).filter(Boolean)
  );

  const injByKey = new Map();
  for (const row of effectiveInjuryReport) {
    const cleanRowName = sanitizePlayerDisplayName(row?.name || '');
    const k = normalizeLookupName(cleanRowName);
    if (!k) continue;
    const prev = injByKey.get(k);
    if (!prev || (!prev.headshotUrl && row?.headshotUrl) || (isNonMedicalScratchReason(prev.injuryType) && !isNonMedicalScratchReason(row?.injuryType))) {
      injByKey.set(k, { ...row, name: cleanRowName });
    }
  }

  // Merge activeRosterPlayers + any injuryReport players not yet in activeRosterPlayers
  const mergedRosterMap = new Map();
  for (const p of effectiveRoster) {
    if (p?.rosterBucket && p.rosterBucket !== 'active') continue;
    const rawPoolStatus = String(p?.health?.status || p?.gameStatus || p?.status || '').trim();
    if (NON_ACTIVE_ROSTER_STATUS_RE.test(rawPoolStatus)) continue;
    const cleanName = sanitizePlayerDisplayName(p?.name || '');
    const k = normalizeLookupName(cleanName);
    if (!k || !cleanName) continue;
    if (irKeySet.has(k) && !feedActiveKeySet.has(k)) continue;
    const pid = p.id || p.playerId || null;
    if (mergedRosterMap.has(k)) {
      // Preserve primary activeRoster metadata if duplicate entry comes later from injuryReport/keyStarters
      const existing = mergedRosterMap.get(k);
      if (!existing.depthSlot && p.depthSlot) existing.depthSlot = p.depthSlot;
      if (!existing.isStarter && p.isStarter) existing.isStarter = true;
      if (existing.jersey == null && p.jersey != null) existing.jersey = p.jersey;
      if (!existing.headshotUrl && p.headshotUrl) existing.headshotUrl = p.headshotUrl;
      if (existing.snapPct == null && (p.primarySnapPct ?? p.snapPct) != null) {
        existing.snapPct = p.primarySnapPct ?? p.snapPct;
      }
      continue;
    }
    mergedRosterMap.set(k, {
      id: pid,
      playerId: pid,
      name: cleanName,
      position: p.position || 'ATH',
      unit: classifyRosterUnit(p.position, p.unit),
      jersey: p.jersey ?? null,
      depthSlot: p.depthSlot || null,
      headshotUrl: p.headshotUrl || '',
      espnUrl: p.espnUrl || '',
      snapPct: p.primarySnapPct ?? p.snapPct ?? null,
      isStarter: Boolean(p.isStarter || (p.primarySnapPct ?? p.snapPct ?? 0) >= 55),
      injuryType: p.health?.injuryType || p.injuryType || '',
      gameStatus: p.health?.gameStatus || p.health?.status || p.gameStatus || '',
      beatNote: p.health?.shortComment || p.beatComment || p.beatNote || '',
      _fromActiveRoster: p.rosterBucket === 'active' || !injByKey.has(k)
    });
  }

  for (const inj of effectiveInjuryReport) {
    const cleanInjName = sanitizePlayerDisplayName(inj?.name || '');
    const k = normalizeLookupName(cleanInjName);
    if (!k || !cleanInjName || mergedRosterMap.has(k)) continue;
    if (NON_ACTIVE_ROSTER_STATUS_RE.test(String(inj.gameStatus || inj.status || ''))) continue;
    if (irKeySet.has(k) && !feedActiveKeySet.has(k)) continue;
    if (inj.isInGameInjury || inj.isInGameReturned) continue;
    const pid = inj.id || inj.playerId || null;
    mergedRosterMap.set(k, {
      id: pid,
      playerId: pid,
      name: cleanInjName,
      position: inj.position || 'ATH',
      unit: classifyRosterUnit(inj.position, inj.unit),
      jersey: inj.jersey ?? null,
      depthSlot: inj.depthSlot || null,
      headshotUrl: inj.headshotUrl || '',
      espnUrl: inj.espnUrl || '',
      snapPct: inj.snapPct ?? null,
      isStarter: Boolean(inj.isStarter || (inj.snapPct ?? 0) >= 55),
      injuryType: inj.injuryType || '',
      gameStatus: inj.gameStatus || '',
      beatNote: inj.beatComment || inj.beatNote || '',
      _fromActiveRoster: false
    });
  }

  // Reconcile structured inactive entries (Official RSS article, RotoWire, ESPN Core Roster, Sleeper, or liveFeedData)
  // Resolve by `playerId` first (handles ESPN Core Roster surname-only entries like `{ playerId: "16731", name: "Cooks" }`)
  // and enrich PS elevations (e.g. Brandin Cooks promoted on game week) from `fullRosterMetaById`/`fullRosterMetaByKey`!
  const rosterKeyById = new Map();
  for (const [rk, rp] of mergedRosterMap.entries()) {
    if (rp?.id != null && rp.id !== '') rosterKeyById.set(String(rp.id), rk);
  }
  const compByKey = new Map();
  let compExplicitInactiveCount = 0;
  for (const entry of effectiveCompEntries) {
    const rawPid = entry?.playerId != null && entry.playerId !== '' ? String(entry.playerId) : '';
    const metaById = rawPid ? fullRosterMetaById.get(rawPid) : null;
    const rawNm = sanitizePlayerDisplayName(entry?.displayName || entry?.fullName || entry?.name || '');
    const metaByName = rawNm ? fullRosterMetaByKey.get(normalizeLookupName(rawNm)) : null;
    const resolvedMeta = metaById || metaByName || null;
    const nm = sanitizePlayerDisplayName(resolvedMeta?.name || rawNm);
    const k = (rawPid && rosterKeyById.get(rawPid)) || normalizeLookupName(nm);
    if (!k || !nm) continue;
    const isExplicitlyInactive = entry.active === false || entry.isInactive === true;
    if (isExplicitlyInactive) compExplicitInactiveCount += 1;
    compByKey.set(k, {
      ...entry,
      name: nm,
      playerId: rawPid || (resolvedMeta?.id != null ? String(resolvedMeta.id) : null),
      isExplicitlyInactive
    });

    if (!mergedRosterMap.has(k) && nm) {
      const pid = rawPid || (resolvedMeta?.id != null ? String(resolvedMeta.id) : null);
      const pos =
        (entry.position && entry.position !== 'ATH' ? entry.position : null) ||
        resolvedMeta?.position ||
        entry.position ||
        'ATH';
      const jersey =
        entry.jersey != null && entry.jersey !== ''
          ? Number(entry.jersey)
          : resolvedMeta?.jersey != null
            ? Number(resolvedMeta.jersey)
            : null;
      mergedRosterMap.set(k, {
        id: pid,
        playerId: pid,
        name: nm,
        position: pos,
        unit: classifyRosterUnit(pos, resolvedMeta?.unit || ''),
        jersey,
        depthSlot: resolvedMeta?.depthSlot || null,
        headshotUrl: entry.headshotUrl || resolvedMeta?.headshotUrl || '',
        espnUrl: entry.espnUrl || resolvedMeta?.espnUrl || '',
        snapPct: resolvedMeta?.primarySnapPct ?? resolvedMeta?.snapPct ?? null,
        isStarter: Boolean(entry.starter || resolvedMeta?.isStarter),
        injuryType: entry.reason || resolvedMeta?.health?.injuryType || '',
        gameStatus: resolvedMeta?.health?.gameStatus || '',
        beatNote: resolvedMeta?.health?.shortComment || '',
        _fromActiveRoster: false
      });
      if (pid) rosterKeyById.set(pid, k);
    }
  }

  const allCandidates = Array.from(mergedRosterMap.values());
  const wireSignals = extractWireGameDaySignals(effectiveNews, allCandidates, effectiveWindow.kickoffMs, {
    teamAbbr,
    teamName,
    isDelayed: Boolean(effectiveWindow.isDelayed),
    safetyEndMs: effectiveWindow.safetyEndMs
  });

  // Only assert `isOfficialListPosted = true` when we actually have a verified official scratch list
  // (never fabricate a 52-player active game-day dress list just because the kickoff clock started while offline!).
  const hasAuthoritativeOfficialList = Boolean(
    (liveFeedData?.officialPosted && Number(liveFeedData?.sourceRank || 0) >= 3) ||
      compExplicitInactiveCount >= 3
  );
  const isOfficialListPosted =
    Boolean(liveFeedData?.officialPosted) ||
    compExplicitInactiveCount >= 3 ||
    wireSignals.hasOfficialListSignal ||
    wireSignals.inactiveKeys.size >= 3;

  const inactives = [];
  let actives = [];
  const pendingQuestionables = [];

  for (const [k, player] of mergedRosterMap.entries()) {
    const injRow = injByKey.get(k) || null;
    const compRow = compByKey.get(k) || null;
    const rawStatus = String(injRow?.preGameStatus || injRow?.gameStatus || player.gameStatus || '').trim();
    const statusLower = rawStatus.toLowerCase();
    const combinedNote = `${injRow?.beatComment || injRow?.beatNote || injRow?.shortComment || injRow?.longComment || ''} ${player.beatNote || ''}`.trim();
    const rawMedicalCandidates = [injRow?.injuryType, player.injuryType, compRow?.reason]
      .map(s => String(s || '').trim())
      .filter(s => s && !isNonMedicalScratchReason(s));
    const medicalInjuryType =
      rawMedicalCandidates[0] ||
      extractMedicalInjuryFromNotes(compRow?.reason || '') ||
      extractMedicalInjuryFromNotes(combinedNote);

    const noteHasNonRetrospectiveRuledOut =
      /\b(?:ruled\s+out|will\s+not\s+play)\b/i.test(combinedNote) &&
      !/\b(?:not|never|wasn['’]?t|isn['’]?t|won['’]?t\s+be)\s+ruled\s+out\b/i.test(combinedNote) &&
      !isRetrospectivePriorWeekOrPregameClearedBlurb(combinedNote, {
        currentWeek: effectiveWindow.week,
        teamAbbr,
        oppAbbr: effectiveWindow.oppAbbr || '',
        oppName: effectiveWindow.oppName || ''
      });
    const isPreDeclaredOut =
      !injRow?.isInGameInjury &&
      (statusLower === 'out' || statusLower === 'inactive' || noteHasNonRetrospectiveRuledOut);

    const isWireInactive = wireSignals.inactiveKeys.has(k);
    const isLateWarmupScratch = Boolean(wireSignals.lateOverrideInactiveKeys?.has(k));
    const isCompInactive = Boolean(compRow?.isExplicitlyInactive);
    const isLivePlayedOnField = Boolean(
      player.id && livePlayedIdSet.has(String(player.id))
    );
    const isUndatedRotoWireFeed = Boolean(
      liveFeedData?.officialPosted &&
        Number(liveFeedData?.sourceRank || 0) <= 3 &&
        /rotowire/i.test(String(liveFeedData?.sourceLabel || ''))
    );
    const isFeedActive =
      feedActiveKeySet.has(k) || Boolean(player.id && feedActiveIdSet.has(String(player.id)));
    const hasOfficialActiveOverride =
      isFeedActive || (isUndatedRotoWireFeed && wireSignals.activeKeys.has(k));
    const isWireActive =
      isLivePlayedOnField ||
      (!isLateWarmupScratch &&
        ((wireSignals.activeKeys.has(k) || isFeedActive) &&
          (!isCompInactive || hasOfficialActiveOverride)));

    const isEmergencyQb =
      wireSignals.emergencyQbKeys.has(k) ||
      feedEmergencyQbSet.has(k) ||
      /\bemergency\s+(?:third|3rd)\s+(?:quarterback|qb)\b|\(\s*(?:emergency\s+)?(?:3rd|third)\s+qb\s*\)/i.test(
        `${compRow?.reason || ''} ${injRow?.injuryType || ''} ${combinedNote}`
      );

    const isEmergencyGtd =
      wireSignals.gtdActiveKeys.has(k) ||
      /\b(available only in an emergency|active as (?:an? )?emergency|emergency backup|game-time decision on snaps|snap[\s-]count limit)\b/i.test(
        combinedNote
      );

    // When an authoritative official T-90m inactive list (Club Official / RotoWire / ESPN Official) is posted,
    // it is COMPLETE & EXHAUSTIVE for all 53 active-roster players (both injured Outs and healthy scratches).
    // NEVER allow stale prior-week ESPN `INACTIVE` tags, stale Friday Out notes, or ambiguous non-warmup wire prose
    // (e.g. Jordan Watkins active for Week 13 after missing Week 12!) to tack extra inactives onto the official list.
    // Only explicit post-T-90m warmup scratches may supplement an official list — and players active on-field are ALWAYS Active.
    const effectiveWireInactive = hasAuthoritativeOfficialList
      ? isLateWarmupScratch
      : isWireInactive;
    const effectivePreDeclaredOut = hasAuthoritativeOfficialList
      ? false
      : isPreDeclaredOut;

    if (!isLivePlayedOnField && (isCompInactive || effectiveWireInactive || effectivePreDeclaredOut) && !isWireActive) {
      const explicitHealthyScratchProse =
        /\b(?:healthy\s+scratch|coach'?s?\s+decision|not\s+injury\s+related|nir\b|emergency\s+(?:3rd|third)\s*(?:quarterback|qb)|\(3rd\s+qb\))\b/i.test(
          `${compRow?.reason || ''} ${injRow?.injuryType || ''} ${player.injuryType || ''} ${combinedNote}`
        );
      const rawInjLabelForPractice = String(injRow?.injuryType || player.injuryType || '').trim();
      const hadMedicalPracticeMiss =
        !explicitHealthyScratchProse &&
        [injRow?.wed, injRow?.thu, injRow?.fri].some(c => c === 'DNP' || c === 'LP') &&
        !/vet\s*rest|not\s+injury\s+related|\bnir\b|\brest\b|personal|coach'?s?\s+decision|healthy\s+scratch/i.test(
          rawInjLabelForPractice
        );
      // ESPN `/injuries` marks ALL T-90m inactives (including healthy scratches like Demarcus Robinson / 3rd QBs)
      // as `status: "Out"` with no medical body part. Only classify as an injury scratch when there is actual
      // medical injury evidence (body part, illness, warmup injury prose, or non-rest W/T/F practice absence)!
      const hasVerifiedMedicalInjury =
        Boolean(medicalInjuryType) || (hadMedicalPracticeMiss && isPreDeclaredOut);
      const isHealthyScratch = !hasVerifiedMedicalInjury;
      const scratchLabel = isHealthyScratch
        ? isEmergencyQb
          ? 'Healthy Scratch (Emergency 3rd QB)'
          : "Healthy Scratch (Coach's Decision)"
        : medicalInjuryType || 'Injury (Out)';

      inactives.push({
        ...player,
        isActive: false,
        injuryType: scratchLabel,
        reason: scratchLabel,
        reasonLabel: medicalInjuryType ? `${medicalInjuryType} (Out)` : scratchLabel,
        isHealthyScratch,
        isEmergencyQb,
        isInjuryScratch: !isHealthyScratch
      });
    } else {
      if (!isOfficialListPosted && !isWireActive && (statusLower === 'questionable' || statusLower === 'doubtful')) {
        pendingQuestionables.push({
          ...player,
          injuryType: medicalInjuryType,
          gameStatus: rawStatus
        });
      }
      actives.push({
        ...player,
        isActive: true,
        injuryType: medicalInjuryType,
        isConfirmedActiveWire: isWireActive,
        isEmergencyGtd,
        isExplicitActiveGtd: isEmergencyGtd
      });
    }
  }

  let nflMaxActives = computeNflGameDayActiveLimit(actives);
  let activeRosterTrimmedCount = 0;
  if (isOfficialListPosted) {
    const reconciled = reconcileActiveRosterToNflLimit(actives, {
      authoritativeActiveKeySet: feedActiveKeySet.size >= 44 ? feedActiveKeySet : null,
      authoritativeActiveIdSet: feedActiveIdSet.size >= 44 ? feedActiveIdSet : null,
      irKeySet
    });
    actives = reconciled.actives;
    nflMaxActives = reconciled.nflMaxActives;
    activeRosterTrimmedCount = reconciled.trimmedCount;
  }

  // Sort inactives: starters/injured scratches first, then healthy scratches by jersey/name
  inactives.sort((a, b) => {
    if (a.isInjuryScratch !== b.isInjuryScratch) return a.isInjuryScratch ? -1 : 1;
    if ((b.snapPct || 0) !== (a.snapPct || 0)) return (b.snapPct || 0) - (a.snapPct || 0);
    return (a.jersey ?? 99) - (b.jersey ?? 99) || a.name.localeCompare(b.name);
  });

  const sortUnitPlayers = unitName =>
    actives
      .filter(p => p.unit === unitName)
      .sort((a, b) => {
        const rDiff = positionOrderRank(unitName, a.position) - positionOrderRank(unitName, b.position);
        if (rDiff !== 0) return rDiff;
        if (a.isStarter !== b.isStarter) return a.isStarter ? -1 : 1;
        if ((b.snapPct || 0) !== (a.snapPct || 0)) return (b.snapPct || 0) - (a.snapPct || 0);
        return (a.jersey ?? 99) - (b.jersey ?? 99) || a.name.localeCompare(b.name);
      });

  const activeByUnit = {
    Offense: sortUnitPlayers('Offense'),
    Defense: sortUnitPlayers('Defense'),
    'Special Teams': sortUnitPlayers('Special Teams')
  };

  const inactiveKeySet = new Set(inactives.map(p => normalizeLookupName(p.name)));
  const explicitActiveKeySet = new Set([
    ...wireSignals.activeKeys,
    ...feedActiveKeySet
  ]);
  for (const ik of inactiveKeySet) explicitActiveKeySet.delete(ik);

  const gtdKeySet = new Set(actives.filter(p => p.isEmergencyGtd).map(p => normalizeLookupName(p.name)));
  const statusBadgeLabel = effectiveWindow.hasKickoffStarted
    ? effectiveWindow.isOvertime
      ? 'Overtime • Live Roster'
      : 'Live Game-Day Roster'
    : effectiveWindow.isDelayed
      ? isOfficialListPosted
        ? 'Delayed Kickoff • Inactives Declared'
        : 'Delayed Kickoff • Inactives Pending'
      : isOfficialListPosted
        ? 'Official Inactives Declared'
        : 'Official Inactives Pending';

  const injuryInactiveCount = inactives.filter(p => !p.isHealthyScratch).length;
  const healthyScratchCount = inactives.filter(p => p.isHealthyScratch).length;

  return {
    isActive: true,
    teamAbbr,
    teamName,
    week: effectiveWindow.week,
    windowState: effectiveWindow,
    windowInfo: effectiveWindow,
    hasKickoffStarted: Boolean(effectiveWindow.hasKickoffStarted),
    minutesUntilKickoff: effectiveWindow.minutesUntilKickoff,
    isOfficialListPosted,
    officialPosted: isOfficialListPosted,
    sourceUrl: liveFeedData?.sourceUrl || null,
    sourceLabel: liveFeedData?.sourceLabel || null,
    statusBadgeLabel,
    statusLabel: statusBadgeLabel,
    inactives,
    injuryInactiveCount,
    healthyScratchCount,
    activeCount: actives.length,
    totalActives: actives.length,
    nflMaxActives,
    activeRosterTrimmedCount,
    activeByUnit,
    activesByUnit: activeByUnit,
    pendingQuestionables,
    inactiveKeySet,
    explicitActiveKeySet,
    gtdKeySet
  };
}

/**
 * Resolves Questionable / Doubtful statuses to deterministic In (Active) or Out (Inactive)
 * once game-day inactives are declared (T-90m) through the conclusion of the game, AND
 * dynamically layers live post-kickoff in-game injuries (`50% • QTR (In-Game)`, `0% • Out (In-Game)`,
 * or `99% • In (Active)` upon return) plus surprise starter scratches.
 */
export function resolveGameDayInjuryRows(rows = [], gameDayModel = null, options = {}) {
  if (!Array.isArray(rows) || !gameDayModel?.isActive) {
    return rows;
  }

  const inGameSignals = options?.inGameSignals || gameDayModel.inGameSignals || null;
  const activeRosterPlayers = options?.activeRosterPlayers || [];

  const inactiveByKey = new Map(
    (gameDayModel.inactives || [])
      .map(p => [normalizeLookupName(p?.name || ''), p])
      .filter(([k]) => Boolean(k))
  );
  const inactiveSet =
    gameDayModel.inactiveKeySet instanceof Set
      ? gameDayModel.inactiveKeySet
      : new Set(inactiveByKey.keys());
  const explicitActiveSet =
    gameDayModel.explicitActiveKeySet instanceof Set
      ? gameDayModel.explicitActiveKeySet
      : new Set();
  const gtdSet =
    gameDayModel.gtdKeySet instanceof Set
      ? gameDayModel.gtdKeySet
      : new Set(
          Object.values(gameDayModel.activeByUnit || {})
            .flat()
            .filter(p => p?.isEmergencyGtd)
            .map(p => normalizeLookupName(p?.name || ''))
        );

  const lockAllQuestionables = Boolean(gameDayModel.isOfficialListPosted || gameDayModel.hasKickoffStarted);
  // Pre-sanitize & deduplicate rows so stale cached HTML-comment names (`<!--[if IE 9]> ...`)
  // self-heal and merge cleanly into the canonical player row without duplicating the Health table.
  const dedupedInputRows = [];
  const dedupedInputByKey = new Map();
  for (const rawRow of rows) {
    if (!rawRow || typeof rawRow !== 'object') continue;
    const cleanRowName = sanitizePlayerDisplayName(rawRow.name || '');
    const k = normalizeLookupName(cleanRowName);
    if (!k || !cleanRowName) continue;
    const cleanRow = rawRow.name === cleanRowName ? rawRow : { ...rawRow, name: cleanRowName };
    const existingIdx = dedupedInputByKey.get(k);
    if (existingIdx == null) {
      dedupedInputByKey.set(k, dedupedInputRows.length);
      dedupedInputRows.push(cleanRow);
      continue;
    }
    const prev = dedupedInputRows[existingIdx];
    const prevGenericInj = !prev.injuryType || /^(?:injury|injury report)$/i.test(String(prev.injuryType).trim()) || isNonMedicalScratchReason(prev.injuryType);
    const nextGenericInj = !cleanRow.injuryType || /^(?:injury|injury report)$/i.test(String(cleanRow.injuryType).trim()) || isNonMedicalScratchReason(cleanRow.injuryType);
    const preferNext =
      (!prev.headshotUrl && Boolean(cleanRow.headshotUrl)) ||
      (prevGenericInj && !nextGenericInj) ||
      (prev.jersey == null && cleanRow.jersey != null);
    const primary = preferNext ? { ...cleanRow } : { ...prev };
    const secondary = preferNext ? prev : cleanRow;
    for (const slot of ['wed', 'thu', 'fri']) {
      if ((!primary[slot] || primary[slot] === '-' || primary[slot] === '—') && secondary[slot] && secondary[slot] !== '-' && secondary[slot] !== '—') {
        primary[slot] = secondary[slot];
      }
    }
    if (!primary.headshotUrl && secondary.headshotUrl) primary.headshotUrl = secondary.headshotUrl;
    if (primary.jersey == null && secondary.jersey != null) primary.jersey = secondary.jersey;
    if (!primary.beatComment && secondary.beatComment) primary.beatComment = secondary.beatComment;
    if (!primary.shortComment && secondary.shortComment) primary.shortComment = secondary.shortComment;
    if (!primary.longComment && secondary.longComment) primary.longComment = secondary.longComment;
    if (!primary.isStarter && secondary.isStarter) primary.isStarter = true;
    dedupedInputRows[existingIdx] = primary;
  }

  const seenKeys = new Set();
  const resolved = [];

  for (const row of dedupedInputRows) {
    const k = normalizeLookupName(row?.name || '');
    if (k) seenKeys.add(k);
    const isInactive = inactiveSet.has(k);
    const inactObj = inactiveByKey.get(k) || null;
    const origStatus = row?.preGameStatus || row?.gameStatus || '';
    const statusLower = String(origStatus).toLowerCase();
    const isUnactivatedIrRow =
      !explicitActiveSet.has(k) &&
      (row?.rosterBucket === 'ir' ||
        Boolean(row?.isIrReturnWindow) ||
        Boolean(row?.isIrReturnQuestionable) ||
        /\b(?:injured\s+reserve|21-day\s+window|ir\s+return\s+window)\b/i.test(statusLower));

    if (isUnactivatedIrRow && !row?.isInGameInjury && !row?.isInGameReturned) {
      const isSeIr =
        Boolean(row?.isSeasonEnding) ||
        /season[- ]ending|out for (?:the )?(?:\d{4} )?season/i.test(`${origStatus} ${row?.playBadgeLabel || ''}`);
      resolved.push({
        ...row,
        preGameStatus: origStatus,
        gameStatus: isSeIr ? 'Season-Ending IR' : 'Injured Reserve',
        playProbabilityPct: 0,
        tier: 'OUT',
        playTier: 'OUT',
        badgeLabel: isSeIr ? '0% • Out for Season' : '0% • IR',
        playBadgeLabel: isSeIr ? '0% • Out for Season' : '0% • IR'
      });
      continue;
    }

    if ((isInactive || statusLower === 'out' || statusLower === 'inactive') && !row?.isInGameInjury && !row?.isInGameReturned) {
      const rowHasMedicalPracticeMiss =
        [row?.wed, row?.thu, row?.fri].some(c => c === 'DNP' || c === 'LP') &&
        !isRestOrPersonalInjuryLabel(String(row?.injuryType || '')) &&
        !/coach['’]?s?\s+decision|healthy\s+scratch/i.test(String(row?.injuryType || ''));
      const rowMedicalText = extractMedicalInjuryFromNotes(
        `${row?.beatComment || row?.beatNote || row?.shortComment || row?.longComment || ''}`
      );
      const isHealthyScratchRow = Boolean(
        inactObj
          ? inactObj.isHealthyScratch
          : isNonMedicalScratchReason(row?.injuryType) && !rowHasMedicalPracticeMiss && !rowMedicalText
      );
      if (isHealthyScratchRow) {
        // Depth healthy scratches belong in the Declared Inactives card (in non-injury slate color),
        // NOT polluting the medical Practice Participation / Injury Report table!
        if (!row?.isStarter && !inactObj?.isStarter) {
          continue;
        }
        const isEmQb = Boolean(inactObj?.isEmergencyQb);
        const hsBadge = isEmQb ? 'Inactive • 3rd QB' : 'Healthy Scratch';
        resolved.push({
          ...row,
          preGameStatus: origStatus,
          injuryType: isEmQb ? 'Emergency 3rd QB' : "Coach's Decision",
          gameStatus: isEmQb ? 'Healthy Scratch (3rd QB)' : 'Healthy Scratch',
          playProbabilityPct: 0,
          tier: 'HEALTHY_SCRATCH',
          playTier: 'HEALTHY_SCRATCH',
          badgeLabel: hsBadge,
          playBadgeLabel: hsBadge,
          isHealthyScratch: true,
          isEmergencyQb: isEmQb
        });
        continue;
      }
      resolved.push({
        ...row,
        preGameStatus: origStatus,
        gameStatus: 'Inactive',
        playProbabilityPct: 0,
        tier: 'OUT',
        playTier: 'OUT',
        badgeLabel: '0% • Out (Inactive)',
        playBadgeLabel: '0% • Out (Inactive)',
        isHealthyScratch: false
      });
      continue;
    }

    // Live post-kickoff in-game injury override (QTR -> 50%, Doubtful -> 20%, Out -> 0%, Returned -> 99%)
    const liveInGame = k && inGameSignals?.byKey ? inGameSignals.byKey.get(k) : null;
    if (liveInGame) {
      const tier =
        liveInGame.state === 'out'
          ? 'OUT'
          : liveInGame.state === 'doubtful'
            ? 'DOUBTFUL'
            : liveInGame.state === 'returned'
              ? 'ACTIVE'
              : 'QUESTIONABLE';
      resolved.push({
        ...row,
        preGameStatus: origStatus || 'Active',
        injuryType: liveInGame.injuryType || row.injuryType || 'In-Game Injury',
        gameStatus: liveInGame.status,
        playProbabilityPct: liveInGame.probabilityPct,
        tier,
        playTier: tier,
        badgeLabel: liveInGame.badgeLabel,
        playBadgeLabel: liveInGame.badgeLabel,
        sustainedInLastGame: true,
        isInGameInjury: liveInGame.state !== 'returned',
        isInGameReturned: liveInGame.state === 'returned',
        beatComment: liveInGame.latestSummary || row.beatComment || '',
        shortComment: liveInGame.latestSummary || row.shortComment || '',
        longComment: liveInGame.latestSummary || row.longComment || '',
        inGameLatestItem: liveInGame.latestItem || null
      });
      continue;
    }

    if (!lockAllQuestionables && !explicitActiveSet.has(k)) {
      resolved.push(row);
      continue;
    }

    // Active on game day! Check ONLY genuine active emergency/snap-limit GTD (never stale Friday "remains a game-time decision")
    const isRareActiveGtd =
      gtdSet.has(k) ||
      /\b(available only in an emergency|active as (?:an? )?emergency|emergency backup|game-time decision on snaps|snap[\s-]count limit)\b/i.test(
        String(row?.beatComment || row?.beatNote || row?.longComment || row?.shortComment || '')
      );

    if (isRareActiveGtd) {
      resolved.push({
        ...row,
        preGameStatus: origStatus,
        gameStatus: 'Active (GTD)',
        playProbabilityPct: 65,
        tier: 'QUESTIONABLE',
        playTier: 'QUESTIONABLE',
        badgeLabel: 'Active • GTD',
        playBadgeLabel: 'Active • GTD'
      });
      continue;
    }

    resolved.push({
      ...row,
      preGameStatus: origStatus,
      gameStatus: 'Active',
      playProbabilityPct: 99,
      tier: 'ACTIVE',
      playTier: 'ACTIVE',
      badgeLabel: '99% • In (Active)',
      playBadgeLabel: '99% • In (Active)'
    });
  }

  // Inject surprise starter scratches (or unlisted late medical scratches) while keeping depth Coach's Decision healthy scratches in Declared Inactives only
  for (const inact of gameDayModel.inactives || []) {
    const k = normalizeLookupName(inact?.name || '');
    if (!k || seenKeys.has(k)) continue;
    if (!inact.isStarter && inact.isHealthyScratch) continue;
    seenKeys.add(k);
    const isHs = Boolean(inact.isHealthyScratch);
    const isEmQb = Boolean(inact.isEmergencyQb);
    const hsBadge = isEmQb ? 'Inactive • 3rd QB' : 'Healthy Scratch';
    resolved.push({
      playerId: inact.playerId || inact.id || '',
      name: inact.name,
      position: inact.position || 'ATH',
      unit: inact.unit || classifyRosterUnit(inact.position || '', ''),
      jersey: inact.jersey ?? null,
      headshotUrl: inact.headshotUrl || '',
      espnUrl: inact.espnUrl || '',
      snapPct: inact.snapPct ?? null,
      isStarter: Boolean(inact.isStarter),
      wed: '-',
      thu: '-',
      fri: '-',
      preGameStatus: 'Inactive',
      injuryType: isHs
        ? isEmQb
          ? 'Emergency 3rd QB'
          : "Coach's Decision"
        : inact.injuryType || 'Injury (Out)',
      gameStatus: isHs
        ? isEmQb
          ? 'Healthy Scratch (3rd QB)'
          : 'Healthy Scratch'
        : 'Inactive',
      playProbabilityPct: 0,
      tier: isHs ? 'HEALTHY_SCRATCH' : 'OUT',
      playTier: isHs ? 'HEALTHY_SCRATCH' : 'OUT',
      badgeLabel: isHs ? hsBadge : '0% • Out (Inactive)',
      playBadgeLabel: isHs ? hsBadge : '0% • Out (Inactive)',
      isHealthyScratch: isHs,
      isEmergencyQb: isEmQb,
      beatComment: isHs
        ? `${inact.name} is a game-day healthy scratch (${isEmQb ? 'Emergency 3rd QB' : "Coach's Decision"}).`
        : `${inact.name} (${inact.injuryType}) is officially inactive.`
    });
  }

  // Inject newly injured mid-game active players (e.g. Purdy hurt in Q2) who were NOT on the pregame Injury Report
  if (inGameSignals?.byKey && inGameSignals.byKey.size > 0) {
    const activePool = [
      ...activeRosterPlayers,
      ...Object.values(gameDayModel.activeByUnit || {}).flat()
    ];
    const metaByKey = new Map();
    for (const p of activePool) {
      const pk = normalizeLookupName(p?.name || '');
      if (pk && !metaByKey.has(pk)) metaByKey.set(pk, p);
    }

    for (const [k, sig] of inGameSignals.byKey.entries()) {
      if (seenKeys.has(k) || inactiveSet.has(k)) continue;
      seenKeys.add(k);
      const meta = metaByKey.get(k) || {};
      const tier =
        sig.state === 'out'
          ? 'OUT'
          : sig.state === 'doubtful'
            ? 'DOUBTFUL'
            : sig.state === 'returned'
              ? 'ACTIVE'
              : 'QUESTIONABLE';
      resolved.push({
        playerId: meta.playerId || meta.id || '',
        name: meta.name || sig.name,
        position: meta.position || sig.position || 'ATH',
        unit: meta.unit || classifyRosterUnit(meta.position || sig.position || '', ''),
        jersey: meta.jersey ?? sig.jersey ?? null,
        headshotUrl: meta.headshotUrl || '',
        espnUrl: meta.espnUrl || '',
        snapPct: meta.primarySnapPct ?? meta.snapPct ?? null,
        isStarter: Boolean(meta.isStarter || (meta.primarySnapPct ?? meta.snapPct ?? 0) >= 55),
        wed: '-',
        thu: '-',
        fri: '-',
        preGameStatus: 'Active',
        injuryType: sig.injuryType || 'In-Game Injury',
        gameStatus: sig.status,
        playProbabilityPct: sig.probabilityPct,
        tier,
        playTier: tier,
        badgeLabel: sig.badgeLabel,
        playBadgeLabel: sig.badgeLabel,
        sustainedInLastGame: true,
        isInGameInjury: sig.state !== 'returned',
        isInGameReturned: sig.state === 'returned',
        beatComment: sig.latestSummary || '',
        shortComment: sig.latestSummary || '',
        longComment: sig.latestSummary || '',
        inGameLatestItem: sig.latestItem || null,
        factors: [`Live In-Game Update: ${sig.status}`]
      });
    }
  }

  // Sort deterministically from lowest -> highest Play Likelihood (0% Out -> 50% QTR -> 65% GTD -> 99% Active)
  return resolved.sort((a, b) => {
    const pDiff = (a.playProbabilityPct ?? 99) - (b.playProbabilityPct ?? 99);
    if (pDiff !== 0) return pDiff;
    if (Boolean(a.isInGameInjury) !== Boolean(b.isInGameInjury)) return a.isInGameInjury ? -1 : 1;
    if (Boolean(a.isStarter) !== Boolean(b.isStarter)) return a.isStarter ? -1 : 1;
    return (b.snapPct || 0) - (a.snapPct || 0);
  });
}

/**
 * Shared synchronous game-day model resolver for UI views (`Home` and `Game & Season`).
 * Evaluates `[T-90m, Final)` live against `nowMs` so the block activates immediately at T-90m
 * (even offline before network hydration) and retires the instant the game completes.
 */
export function resolveTeamGameDayModel(appData, { is49ers = false, windowState = null, nowMs = Date.now() } = {}) {
  const um = appData?.scheduleMatchup?.upcomingMatchup || {};
  const sched = appData?.scheduleMatchup?.schedule || [];
  const win = windowState || evaluateGameDayWindow(sched, um, nowMs);
  if (!win?.isActive) return null;

  const liveFeedOverride = is49ers ? appData?.liveGameDay?.sf || null : appData?.liveGameDay?.opp || null;
  const preHydrated = is49ers
    ? appData?.health?.gameDayRoster
    : um?.opponentHealth?.gameDayRoster;

  const sfActive53 = is49ers
    ? (appData?.roster?.players || []).filter(p => !p.rosterBucket || p.rosterBucket === 'active')
    : [];
  const oppHealth = um?.opponentHealth || {};
  const oppPool = !is49ers
    ? Array.isArray(oppHealth.activeRoster) && oppHealth.activeRoster.length > 0
      ? oppHealth.activeRoster
      : [...(oppHealth.keyStartersHealthy || []), ...(oppHealth.injuryReport || [])]
    : [];

  const combinedNews = is49ers
    ? appData?.news?.rawStream || []
    : [
        ...(appData?.liveGameDay?.oppWireItems || []),
        ...(appData?._oppNewsWire || []),
        ...(appData?.news?.rawStream || [])
      ];

  const preHydratedExceedsNflLimit = Boolean(
    preHydrated?.officialPosted &&
      Number(preHydrated.activeCount ?? preHydrated.totalActives ?? 0) > 48
  );
  const preHydratedHasCorruptedNames = Boolean(
    preHydrated?.isActive &&
      [
        ...(preHydrated.inactives || []),
        ...Object.values(preHydrated.activeByUnit || preHydrated.activesByUnit || {}).flat()
      ].some(p => {
        const nm = String(p?.name || '');
        return nm.includes('<') || nm.includes('if IE');
      })
  );

  const livePlayedIds = is49ers
    ? appData?._liveInGamePlayedPlayerIds || []
    : appData?._liveInGameOppPlayedPlayerIds || [];
  const livePlayedIdSet = new Set(livePlayedIds.map(String));
  const preHydratedHasOnFieldInactive = Boolean(
    preHydrated?.isActive &&
      livePlayedIdSet.size > 0 &&
      (preHydrated.inactives || []).some(p => p?.playerId && livePlayedIdSet.has(String(p.playerId)))
  );

  let model = null;
  if (
    preHydrated?.isActive &&
    !preHydratedExceedsNflLimit &&
    !preHydratedHasCorruptedNames &&
    !preHydratedHasOnFieldInactive &&
    (!liveFeedOverride?.officialPosted || preHydrated.officialPosted) &&
    Number(preHydrated.week || win.week) === Number(win.week)
  ) {
    const syncedStatusBadgeLabel = win.hasKickoffStarted
      ? win.isOvertime
        ? 'Overtime • Live Roster'
        : 'Live Game-Day Roster'
      : win.isDelayed
        ? preHydrated.isOfficialListPosted
          ? 'Delayed Kickoff • Inactives Declared'
          : 'Delayed Kickoff • Inactives Pending'
        : preHydrated.isOfficialListPosted
          ? 'Official Inactives Declared'
          : 'Official Inactives Pending';
    model = {
      ...preHydrated,
      hasKickoffStarted: Boolean(win.hasKickoffStarted),
      minutesUntilKickoff: win.minutesUntilKickoff,
      statusBadgeLabel: syncedStatusBadgeLabel,
      statusLabel: syncedStatusBadgeLabel,
      windowState: win,
      windowInfo: win
    };
  } else if (is49ers) {
    const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
    model = buildTeamGameDayRosterModel({
      teamAbbr: activeTeam.abbr,
      teamName: activeTeam.fullName,
      activeRosterPlayers: sfActive53,
      allRosterPlayers: appData?.roster?.players || [],
      injuryReport: appData?.health?._preGamePracticeReport || appData?.health?.practiceReport || [],
      irReserve: appData?.health?.irAndReserveTracker || [],
      newsItems: combinedNews,
      liveFeedData: liveFeedOverride,
      livePlayedPlayerIds: livePlayedIds,
      windowState: win
    });
  } else {
    model = buildTeamGameDayRosterModel({
      teamAbbr: um?.oppAbbr || 'OPP',
      teamName: um?.oppName || um?.oppAbbr || 'Opponent',
      activeRosterPlayers: oppPool,
      injuryReport: oppHealth._preGameInjuryReport || oppHealth.injuryReport || [],
      irReserve: oppHealth.irReserve || [],
      newsItems: combinedNews,
      liveFeedData: liveFeedOverride,
      livePlayedPlayerIds: livePlayedIds,
      windowState: win
    });
  }

  if (model?.isActive && win.hasKickoffStarted) {
    const candidatePool = is49ers ? sfActive53 : oppPool;
    model.inGameSignals = extractLiveInGameInjurySignals(
      combinedNews,
      candidatePool,
      win,
      model.inactiveKeySet
    );
  }

  return model;
}

/**
 * Normalizes a player's injury status and beat note during the early-week rollover window
 * (post-game through Wednesday morning before the upcoming week's first practice report).
 *  - Filters out non-injury healthy scratches (`Coach's Decision`, `NIR - Rest`, `Personal`)
 *  - Converts prior-game `Out` / `Inactive` tags into upcoming-week `Questionable` (or `Doubtful`
 *    for multi-week injuries, or `Out` only if explicitly ruled out for `upcomingWeek`)
 *  - Scrubs prior-game "inactive" / "ruled out for Sunday" phrases from `beatNoteForModel` so
 *    `computePlayerPlayProbability` computes genuine upcoming-week play likelihood instead of `0% • Out`
 */
export function resolveEarlyWeekRolloverInput({
  playerName = '',
  rawStatus = '',
  injuryType = '',
  shortComment = '',
  longComment = '',
  upcomingWeek = null,
  lastCompletedWeek = null,
  blurbDateIso = null,
  lastCompletedGameKickoffMs = null,
  playedInCompletedGame = null,
  hasPostKickoffInjurySignal = false,
  postKickoffInjuryNote = ''
} = {}) {
  const injClean = String(injuryType || '').trim();
  const injLower = injClean.toLowerCase();
  const statusClean = String(rawStatus || '').trim();
  const statusLower = statusClean.toLowerCase();
  const shortTrim = String(shortComment || '').trim();
  const rawCombined = `${shortTrim} ${String(longComment || '').trim()}`.trim();

  // Scope multi-player ESPN/RotoWire blurbs to the target player so teammate clauses
  // (e.g., "Van Ginkel sustained his injury in the fourth quarter. Blake Cashman (concussion) is inactive...")
  // never bleed another teammate's `is inactive` / `surgery` tag onto this player!
  const inferredTargetName =
    String(playerName || '').trim() ||
    (shortTrim.match(/^([A-Z][A-Za-z'. -]{1,26})\s+\([a-zA-Z /,-]{3,24}\)/)?.[1] || '').trim();
  const combined = inferredTargetName
    ? scopeBeatTextToPlayer(rawCombined, inferredTargetName) || rawCombined
    : rawCombined;

  const isNonInjuryScratch =
    isRestOrPersonalInjuryLabel(injClean) ||
    /coach['’]?s?\s+decision|healthy\s+scratch/i.test(injLower) ||
    (!injClean && /^inactive\.?$/i.test(shortTrim));
  if (isNonInjuryScratch) {
    return {
      skip: true,
      effectiveStatus: 'Active',
      beatNoteForModel: ''
    };
  }

  const blurbMs = blurbDateIso ? Date.parse(String(blurbDateIso)) : NaN;
  // A blurb published BEFORE kickoff of the just-completed game can NEVER prove a new injury
  // was sustained *during* that game or that the player exited without returning!
  const isPreKickoffBlurb =
    Number.isFinite(blurbMs) &&
    Number.isFinite(lastCompletedGameKickoffMs) &&
    lastCompletedGameKickoffMs > 0 &&
    blurbMs < lastCompletedGameKickoffMs - 5 * 60_000;
  const isFreshPostGameBlurb =
    Number.isFinite(blurbMs) &&
    Number.isFinite(lastCompletedGameKickoffMs) &&
    lastCompletedGameKickoffMs > 0 &&
    blurbMs >= lastCompletedGameKickoffMs + 2.5 * 3_600_000;

  const completedWkNum =
    Number.isFinite(Number(lastCompletedWeek)) && Number(lastCompletedWeek) >= 1
      ? Number(lastCompletedWeek)
      : upcomingWeek && Number(upcomingWeek) > 1
        ? Number(upcomingWeek) - 1
        : null;

  // Strip explicitly earlier-week absence references ("sat out Week 13", "missed Week 12") before checking
  // whether the player missed the just-completed game (`completedWkNum`), so returning players aren't misflagged!
  const combinedForMissedGameCheck = combined.replace(
    /\b(?:missed|sat\s+out)\s+week\s*(\d{1,2})\b/gi,
    (m, wkStr) => {
      const refWk = Number(wkStr);
      if (completedWkNum && Number.isFinite(refWk) && refWk < completedWkNum) {
        return 'earlier week absence';
      }
      return m;
    }
  );

  const hasMissedPriorGameProse =
    /\b(is inactive|was inactive|remained inactive|officially inactive|ruled out for (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|today)|will not play|won't play|missing (?:a |his )?(?:second|third|fourth|fifth) (?:straight|consecutive)|will miss (?:his )?(?:second|third|fourth|fifth) (?:straight|consecutive)|missed (?:the (?:[a-z0-9'.-]+ )?)?(?:last|past) (?:two|three|four|five|six|\d+) (?:games|contests|matchups)|has missed (?:the )?(?:last|past )?(?:two|three|four|five|six|\d+) (?:consecutive |straight )?(?:games|contests|matchups)|missed (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|last week|week \d+)|sat out (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|last week|week \d+)|staying behind|stayed behind|didn'?t travel|did not travel|hasn'?t played since|has not played since|for the first time since week \d+)\b/i.test(
      combinedForMissedGameCheck
    );

  const hasUpcomingWeekUncertaintyProse =
    /\b(hoping to (?:have|get)|hopes? to (?:have|get)|hopeful (?:to|he can)|just not sure yet|has a chance (?:at|to|of) return|chance (?:at|to|of) returning|chance to return|could return|might return|may return|if [a-z'. -]{1,28} (?:is able|can|manages) to practice|practice participation will (?:determine|be impacted)|will be evaluated|be evaluated (?:as|throughout|during)|undergo(?:ing)? (?:further )?evaluation|worth monitoring|up in the air|questionable at best|day-to-day|make progress ahead of|back at practice this week|return to practice)\b/i.test(
      combined
    );

  // Strip historical week injury origins (e.g. "injured his back in Week 9", "suffering a knee injury back in Week 6")
  // when rolling into a later week so prior-week background context never triggers a false post-game acute injury flag!
  const sanitizedCombinedForAcuteCheck = combined
    // Strip teammate background injury sub-clauses in the same sentence
    // (e.g. "With Cole Kmet (knee) out for the rest of the year...", "after Deshaun Watson (knee) sustained a season-ending injury",
    // "after losing Anton Harrison (knee) to a season-ending ACL tear in Week 5") when the named player is NOT this player.
    .replace(
      /\b(?:[Ww]ith|[Aa]fter(?:\s+losing)?|[Ss]ince\s+losing|[Ff]ollowing)\s+([A-Z][A-Za-z'.-]+\s+[A-Z][A-Za-z'.-]+)(?:\s*\([^)]{1,32}\))?[^.;,]{0,110}/g,
      (match, otherPlayerName) => {
        if (
          inferredTargetName &&
          normalizeLookupName(otherPlayerName) === normalizeLookupName(inferredTargetName)
        ) {
          return match;
        }
        if (
          /\b(season-ending|out for the (?:rest of the )?(?:season|year)|miss the rest of the|acl|achilles|torn|broken|fracture|surgery|injured reserve|ir\b|sustain(?:ed|ing)|suffer(?:ed|ing))\b/i.test(
            match
          )
        ) {
          return 'teammate injury context';
        }
        return match;
      }
    )
    .replace(
      /\b(?:sustain(?:ed|ing)|suffer(?:ed|ing)|picked\s+up|hurt(?:ing)?|injured)(?:\s+[a-z0-9' -]{1,28})?\s+(?:back\s+)?in\s+week\s*(\d{1,2})\b/gi,
      (m, wkStr) => {
        const refWk = Number(wkStr);
        if (completedWkNum && Number.isFinite(refWk) && refWk < completedWkNum) {
          return 'prior week injury';
        }
        return m;
      }
    )
    .replace(
      /\b(?:sustain(?:ed|ing)|suffer(?:ed|ing)|picked\s+up|hurt(?:ing)?|injured)(?:\s+[a-z0-9' -]{1,28})?\s+(?:(?:one|two|three|\d+)\s+weeks?\s+(?:prior|ago|earlier)|last\s+week)\b/gi,
      'prior week injury'
    )
    .replace(
      /\b(?:sat\s+out|missed)\s+week\s*(\d{1,2})\b[^.;]{0,90}\b(?:sustain(?:ed|ing)|suffer(?:ed|ing)|picked\s+up|hurt(?:ing)?|injured)\b[^.;]{0,50}/gi,
      (m, wkStr) => {
        const refWk = Number(wkStr);
        if (completedWkNum && Number.isFinite(refWk) && refWk < completedWkNum) {
          return 'prior week absence';
        }
        return m;
      }
    )
    .replace(/\bin\s+the\s+(?:first|second)\s+half\s+of[\s\S]{0,45}\bweek\s*(\d{1,2})\b/gi, (m, wkStr) => {
      const refWk = Number(wkStr);
      if (completedWkNum && Number.isFinite(refWk) && refWk < completedWkNum) {
        return 'in prior week';
      }
      return m;
    });

  const hasAcuteCompletedGameInjuryInProse =
    !isPreKickoffBlurb &&
    /\b(sustain(?:ed|ing)|suffer(?:ed|ing)|hurt(?:ing)?\s+(?:his|her)\s+[a-z -]{3,24}|picked\s+up\s+(?:a|an)\s+[a-z -]{3,24}\s+injur\w*|injured (?:in|during|his|her)|aggravat(?:ed|ion)|re-aggravat(?:ed|ion)|concussion protocol|evaluated for a concussion|left (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|the)[a-z ']* (?:game|win|loss|contest)|(?:left|exited)\s+(?:[\w' -]{0,32}\s+)?with\s+(?:a|an|the(?:\s+same)?)\s+[a-z -]{3,28}|exited (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|the)|questionable to return|doubtful to return|ruled out for the (?:rest|remainder)|did(?:n['’]?t|\s+not)\s+return|will not return|won['’]?t return|didn'?t leave unscathed|after the game|following the (?:game|win|loss)|underwent an mri|scheduled for an mri|x-rays?|ct scan|surgery|high-ankle|sprained|strained|week-to-week|out (?:multiple|several) weeks|broken|fracture|torn|placed on injured reserve|ruled out for week)\b/i.test(
      sanitizedCombinedForAcuteCheck
    );

  // Authoritative Completed-Game Participation Check:
  // If the player suited up and played in the just-completed game (`playedInCompletedGame === true`)
  // and has ZERO post-kickoff injury report/tweet, new post-game acute diagnosis, or fresh post-game
  // Questionable evaluation blurb, clear stale pre-game Questionable/Active tags!
  // Note: Only causally impossible mid-week practice markers ("did not practice Wednesday/Thursday/Friday")
  // or pre-kickoff active/cleared blurbs can override `hasAcuteCompletedGameInjuryInProse` during early-week rollover —
  // forward-looking phrases ("questionable for Sunday's game") NEVER wipe a genuine Sunday injury reported in ESPN's Monday blurb!
  if (
    playedInCompletedGame === true &&
    !hasPostKickoffInjurySignal &&
    statusLower !== 'out' &&
    statusLower !== 'injured reserve' &&
    statusLower !== 'ir'
  ) {
    const strictPriorMidweekPracticeMarker =
      /\b(did not practice (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|did not participate in (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|observer for (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)'?s? (?:session|practice)|limited in (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)'?s? practice|logging limited practices? (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|(?:during|in) (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)'?s? practice|(?:is|was|officially|listed as) active (?:for )?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|today|week\s*\d+)|looked well enough to be active|subject to a pregame workout|cleared (?:by medical staff )?to play in (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)'?s? (?:game|contest|matchup|tilt))\b/i.test(
        combined
      );
    const isFreshPostGameQuestionableEval =
      isFreshPostGameBlurb &&
      statusLower === 'questionable' &&
      Boolean(injClean) &&
      hasUpcomingWeekUncertaintyProse;
    if (
      isPreKickoffBlurb ||
      (!hasAcuteCompletedGameInjuryInProse && !isFreshPostGameQuestionableEval) ||
      strictPriorMidweekPracticeMarker
    ) {
      return {
        skip: true,
        effectiveStatus: 'Active',
        beatNoteForModel: ''
      };
    }
  }

  // Drop players who were already cleared ahead of the completed game with zero newly sustained in-game or post-game injury.
  // NEVER drop players who missed the completed game (`playedInCompletedGame === false` or missed-game prose) or whose
  // fresh post-game / Questionable blurb expresses upcoming-week practice/return uncertainty (e.g. "has a chance at returning to action in Week 11").
  const canCheckPriorPreGameClearance =
    playedInCompletedGame !== false &&
    !hasMissedPriorGameProse &&
    !(statusLower === 'questionable' && (hasUpcomingWeekUncertaintyProse || isFreshPostGameBlurb));

  if (
    canCheckPriorPreGameClearance &&
    (statusLower === 'active' ||
      statusLower === 'healthy' ||
      statusLower === '' ||
      statusLower === 'questionable') &&
    !/^inactive\b/i.test(shortTrim)
  ) {
    const wasExplicitlyClearedInHeadline =
      /\b(does not (?:have|carry) (?:an?y? )?(?:official )?(?:injury )?designation|doesn'?t (?:have|carry) (?:an?y? )?(?:official )?(?:injury )?designation|has no (?:official )?(?:injury )?designation|no official injury designation|off the injury report|(?:is\s+)?(?:listed\s+as\s+|officially\s+)?active\s+(?:for\s+)?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|today|tonight))\b/i.test(
        shortTrim
      );
    if (wasExplicitlyClearedInHeadline && !hasPostKickoffInjurySignal) {
      return {
        skip: true,
        effectiveStatus: 'Active',
        beatNoteForModel: ''
      };
    }

    const referencesUpcomingWeekReturn = Boolean(
      upcomingWeek &&
        new RegExp(
          `\\b(?:returning to action|return to action|get back on the field|cleared to play)[^.;]{0,36}\\bweek\\s*${Number(upcomingWeek)}\\b`,
          'i'
        ).test(combined)
    );
    const wasClearedPreGame =
      !referencesUpcomingWeekReturn &&
      !hasUpcomingWeekUncertaintyProse &&
      /\b(does not (?:have|carry) (?:an?y? )?(?:official )?(?:injury )?designation|doesn'?t (?:have|carry) (?:an?y? )?(?:official )?(?:injury )?designation|has no (?:official )?(?:injury )?designation|no official injury designation|off the injury report|designation now a thing of the past|(?:he'?ll|will|is|set to|slated to)\s+return to action|set to get back on the field|all set to suit up|now set to go|appears to have done him well|gave him some extra recovery time|cleared (?:the league'?s )?concussion protocol)\b/i.test(
        combined
      );
    if (!hasAcuteCompletedGameInjuryInProse && !hasPostKickoffInjurySignal && wasClearedPreGame) {
      return {
        skip: true,
        effectiveStatus: 'Active',
        beatNoteForModel: ''
      };
    }
  }

  const combinedNorm = String(combined || '').replace(/[’‘]/g, "'");
  const negatedUpcomingWeekOut =
    upcomingWeek &&
    new RegExp(
      `\\b(?:not|${GD_NEG_CONTRACTION_SRC}|hasn't been|has not been|haven't been|have not been|never)\\s+(?:yet\\s+)?(?:been\\s+)?(?:ruled\\s+)?out\\s+for\\s+week\\s*${Number(upcomingWeek)}\\b`,
      'i'
    ).test(combinedNorm);

  const isSeasonEndingAcute = hasAffirmativeSeasonEndingPhrase(
    sanitizedCombinedForAcuteCheck,
    /\b(miss the rest of the [a-z0-9 ]*(?:season|campaign)|out for the (?:rest of the )?(?:season|year)|season-ending)\b/i
  );

  const explicitUpcomingWeekOut =
    isSeasonEndingAcute ||
    (!negatedUpcomingWeekOut &&
      Boolean(
        upcomingWeek &&
          new RegExp(
            `\\b(ruled out for week\\s*${Number(upcomingWeek)}|is out for week\\s*${Number(upcomingWeek)}|will miss week\\s*${Number(upcomingWeek)}|already ruled out for week\\s*${Number(upcomingWeek)})\\b`,
            'i'
          ).test(sanitizedCombinedForAcuteCheck)
      ));

  const acuteScrubbedForSeverity = sanitizedCombinedForAcuteCheck
    .replace(DIAGNOSTIC_RULED_OUT_OBJECT_RE, 'cleared medical test')
    .replace(
      new RegExp(
        `\\b(?:negative\\s+for|no\\s+sign\\s+of|no|not|without|avoid(?:s|ed|ing)?|ruled\\s+out|rule\\s+out|check(?:ed|ing)?\\s+for|test(?:ed|ing)?\\s+for|returning\\s+from|recovering\\s+from|rehab(?:bing|bed)?\\s+from|last\\s+(?:year|season)|202[0-5]|prior|previous|history\\s+of)\\s+(?:a\\s+|an\\s+|any\\s+|his\\s+|her\\s+)?(?:torn|broken|fractured?|fracture|dislocated|dislocation)\\b`,
        'gi'
      ),
      'cleared'
    );

  const isSevereInGameMechanism =
    /\b(broken|fracture[d]?|torn|dislocated|carted (?:off|to the locker room)|in an air cast)\b/i.test(
      acuteScrubbedForSeverity
    );

  const requiresSurgeryOrIrCandidate =
    /\b(requires?\s+surgery|undergo(?:ing)?\s+surgery|scheduled\s+for\s+surgery|candidate\s+for\s+(?:injured\s+reserve|ir\b)|likely\s+headed\s+to\s+(?:injured\s+reserve|ir\b)|expected\s+to\s+land\s+on\s+(?:injured\s+reserve|ir\b))\b/i.test(
      acuteScrubbedForSeverity
    ) &&
    !new RegExp(
      `\\b(?:doesn['’]?t|does\\s+not|will\\s+not|won['’]?t|avoid(?:s|ed|ing)?|not\\s+expected\\s+to|unlikely\\s+to|could|might|may|if|whether|unless|not\\s+a\\s+candidate)\\b[^.;]{0,36}\\b(?:surgery|injured\\s+reserve|ir\\b)`,
      'i'
    ).test(acuteScrubbedForSeverity);

  const isMultiWeekAbsence =
    isSevereInGameMechanism ||
    requiresSurgeryOrIrCandidate ||
    (/\b(out (?:multiple|several|[2-9]|two|three|four) weeks|miss (?:multiple|several|[2-9]|two|three|four) weeks|expected to miss (?:at least )?(?:[2-9]|two|three|four|several|multiple) weeks|high-ankle sprain.*miss)\b/i.test(
      acuteScrubbedForSeverity
    ) &&
      !new RegExp(
        `\\b(?:not|${GD_NEG_CONTRACTION_SRC}|will\\s+not|avoid(?:s|ed|ing)?|unlikely\\s+to|if|whether|unless)\\b[^.;]{0,32}\\b(?:out|miss)\\s+(?:multiple|several|[2-9]|two|three|four)\\s+weeks\\b`,
        'i'
      ).test(acuteScrubbedForSeverity));

  let effectiveStatus = 'Questionable';
  if (explicitUpcomingWeekOut) {
    effectiveStatus = 'Out';
  } else if (isMultiWeekAbsence) {
    effectiveStatus = 'Doubtful';
  } else if (statusLower.startsWith('doubtful')) {
    effectiveStatus = 'Questionable';
  } else if (
    statusLower.startsWith('out') ||
    statusLower === 'inactive' ||
    statusLower.startsWith('questionable') ||
    statusLower === 'day-to-day' ||
    Boolean(injClean)
  ) {
    effectiveStatus = 'Questionable';
  }

  const playedAndHurtInGameProse =
    !isPreKickoffBlurb &&
    /\b(questionable to return|doubtful to return|ruled out for the (?:rest|remainder)|out for the (?:rest|remainder) of (?:the |sunday'?s |monday'?s |tuesday'?s |wednesday'?s |thursday'?s |friday'?s |saturday'?s )?(?:game|contest|matchup)|sustained his injury during|injured his [a-z -]+ in the (?:first|second|third|fourth|1st|2nd|3rd|4th) (?:quarter|half))\b/i.test(
      sanitizedCombinedForAcuteCheck
    );

  const missedPriorGame =
    playedInCompletedGame === true || playedAndHurtInGameProse
      ? false
      : playedInCompletedGame === false ||
        statusLower === 'out' ||
        statusLower === 'inactive' ||
        hasMissedPriorGameProse;

  const missedPriorGameKnown =
    playedInCompletedGame === true ||
    playedInCompletedGame === false ||
    playedAndHurtInGameProse ||
    statusLower === 'out' ||
    statusLower === 'inactive' ||
    hasMissedPriorGameProse;

  const sustainedInLastGame =
    !missedPriorGame &&
    (Boolean(hasPostKickoffInjurySignal) || playedAndHurtInGameProse || hasAcuteCompletedGameInjuryInProse);

  const exitedWithoutReturn =
    !missedPriorGame &&
    (Boolean(hasPostKickoffInjurySignal) || !isPreKickoffBlurb) &&
    /\b(ruled out for the (?:rest|remainder)|out for the (?:rest|remainder) of|did(?:n['’]?t|\s+not)\s+return|will not return|won['’]?t return|(?:left|exited)\s+(?:[\w' -]{0,32}\s+)?with\s+(?:a|an|the(?:\s+same)?)\s+[a-z -]{3,28})\b/i.test(
      `${isPreKickoffBlurb ? '' : sanitizedCombinedForAcuteCheck} ${postKickoffInjuryNote || ''}`
    );

  let priorWeekPracticed = null;
  if (missedPriorGame) {
    if (/\b(trio of limited practices|limited practices during the week|limited all week|practiced on a limited basis)\b/i.test(combinedNorm)) {
      priorWeekPracticed = true;
    } else if (
      /\b(hasn't been able to practice|has not been able to practice|wasn't able to practice|was not able to practice|trio of '?dnps?'?|logging '?dnps?'? last week|did not practice all week|not practicing in any capacity|hasn't practiced|has not practiced|without practicing)\b/i.test(
        combinedNorm
      )
    ) {
      priorWeekPracticed = false;
    }
  }

  const hasStalePregameClearance =
    /\b(is active for (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|given the green light to play|cleared by medical staff to play)\b/i.test(
      combined
    );
  let beatNoteForModel =
    hasPostKickoffInjurySignal && postKickoffInjuryNote && (hasStalePregameClearance || !combined)
      ? String(postKickoffInjuryNote).trim()
      : sanitizedCombinedForAcuteCheck;
  if (effectiveStatus !== 'Out') {
    // Strip prior-game availability & in-game remainder rulings so computePlayerPlayProbability models Week N+1 severity rather than clamping to 0%
    beatNoteForModel = beatNoteForModel
      .replace(
        /\b(ruled out for the (?:rest|remainder) of [^.;,]*|out for the (?:rest|remainder) of (?:the |sunday'?s |monday'?s |tuesday'?s |wednesday'?s |thursday'?s |friday'?s |saturday'?s )?(?:game|contest|matchup)|will not return[^.;,]*|won'?t return[^.;,]*|done for the (?:day|night|game)|is inactive|was inactive|officially inactive|ruled out|will not play|won't play|is out for|will miss (?:his |a )?[a-z0-9 -]*(?:game|contest|matchup|tilt|clash)|missing (?:a |his )?[a-z0-9 -]*(?:game|contest|matchup|tilt|clash)|miss(?:ing)? (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)'?s?|inactive (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|inactive for (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/gi,
        missedPriorGame ? 'sidelined previously' : 'exited previous game'
      )
      .replace(/^inactive\.?$/i, '');
  }

  return {
    skip: false,
    effectiveStatus,
    beatNoteForModel,
    missedPriorGame,
    missedPriorGameKnown,
    priorWeekPracticed,
    sustainedInLastGame,
    exitedWithoutReturn
  };
}

const CHRONIC_BODY_PART_TOKENS_RE =
  /\b(achilles|knee|mcl|acl|meniscus|shoulder|ankle|hamstring|groin|calf|foot|toe|hip|quad(?:riceps)?|back|neck|stinger|rib|hand|wrist|thumb|finger|elbow|forearm|pec(?:toral)?|oblique|abdomen|abdominal|concussion|head|chest|shin|fibula|tibia|thigh|bicep|tricep|collarbone|clavicle|pelvis|glute|heel)\b/gi;

const EXPLICIT_PREGAME_CLEARED_CARRYOVER_RE =
  /\b(does not (?:have|carry) (?:an?y? )?(?:official )?(?:injury )?designation|doesn['’]?t (?:have|carry) (?:an?y? )?(?:official )?(?:injury )?designation|has no (?:official )?(?:injury )?designation|no official injury designation|off the injury report|designation now a thing of the past|cleared (?:the league['’]?s )?concussion protocol)\b/i;

function extractChronicBodyTokens(label = '') {
  const clean = String(label || '').trim().toLowerCase();
  if (!clean || isRestOrPersonalInjuryLabel(clean) || /\b(?:illness|sick|coach['’]?s?\s+decision|healthy\s+scratch|undisclosed)\b/i.test(clean)) {
    return new Set();
  }
  const tokens = new Set();
  for (const m of clean.matchAll(CHRONIC_BODY_PART_TOKENS_RE)) {
    let tok = m[1].toLowerCase();
    if (tok === 'mcl' || tok === 'acl' || tok === 'meniscus') tok = 'knee';
    else if (tok === 'stinger') tok = 'neck';
    else if (tok.startsWith('quad')) tok = 'quad';
    else if (tok.startsWith('pec')) tok = 'pectoral';
    else if (tok.startsWith('abdom')) tok = 'abdomen';
    tokens.add(tok);
  }
  return tokens;
}

function shareChronicBodyPart(labelA = '', labelB = '') {
  const setA = extractChronicBodyTokens(labelA);
  const setB = extractChronicBodyTokens(labelB);
  if (setA.size === 0 || setB.size === 0) return false;
  for (const t of setA) {
    if (setB.has(t)) return true;
  }
  return false;
}

function isRestrictedHistoryEntry(entry = null) {
  if (!entry || typeof entry !== 'object') return false;
  const prac = String(entry.practiceStatus || '').toLowerCase();
  const st = String(entry.gameStatus || '').toLowerCase();
  const isRestrictedPrac =
    /\b(?:did not|dnp|limited|lp)\b/i.test(prac) && !/\bfull\b/i.test(prac);
  const hasGameDesig = ['out', 'doubtful', 'questionable'].includes(st);
  if (/\bfull\b/i.test(prac) && !hasGameDesig) return false;
  return isRestrictedPrac || hasGameDesig;
}

/**
 * Determines whether an active-roster player who played through an ongoing multi-week injury
 * in `lastCompletedWeek` should carry over onto the upcoming week's early-week Injury Report
 * (`W/T/F = —`, `isMultiWeekCarryover: true`, `sustainedInLastGame: false`) BEFORE the upcoming
 * week's first official practice report drops.
 *
 * Strictly requires:
 *  - Active roster player, NOT explicitly cleared ("no injury designation" / "off the injury report")
 *  - Restricted (`DNP`/`LP`) or game-designated (`Q`/`D`/`Out`) non-rest medical injury in `lastCompletedWeek`
 *  - Same canonical body-part group also restricted/designated in the immediately preceding team game week
 *    (skipping `byeWeek`) — i.e., >= 2 consecutive team game weeks on the injury report.
 * Never carries over 1-week tweaks, Vet Rest / NIR, illnesses, or Coach's Decision scratches.
 */
export function resolveChronicMultiWeekCarryover({
  player = null,
  priorWeekHealthRow = null,
  espnItem = null,
  lastCompletedWeek = null,
  upcomingWeek = null,
  byeWeek = null
} = {}) {
  const noCarry = { shouldCarryOver: false, injuryType: '', consecutiveWeeks: 0, summaryNote: '' };
  if (!player || (player.rosterBucket && player.rosterBucket !== 'active')) return noCarry;
  const compWk = Number(lastCompletedWeek || 0);
  if (!Number.isFinite(compWk) || compWk < 2) return noCarry;

  const byeWk = Number(byeWeek || 0);
  const prevGameWeek = wk => {
    let prev = wk - 1;
    if (byeWk > 0 && prev === byeWk) prev -= 1;
    return prev >= 1 ? prev : 0;
  };

  // Explicit pre-game clearance guard ("does not carry an injury designation", "off the injury report")
  const espnShort = String(espnItem?.shortComment || '').trim();
  const espnLong = String(espnItem?.longComment || '').trim();
  const priorNote = String(priorWeekHealthRow?.beatComment || priorWeekHealthRow?.shortComment || '').trim();
  const clearanceCheckText = `${espnShort} ${espnLong} ${priorNote}`.trim();
  if (clearanceCheckText && EXPLICIT_PREGAME_CLEARED_CARRYOVER_RE.test(clearanceCheckText)) {
    return noCarry;
  }

  const hist = Array.isArray(player?.health?.weeklyHistory2026) ? player.health.weeklyHistory2026 : [];
  const histByWeek = new Map();
  for (const h of hist) {
    const wk = Number(h?.week || 0);
    if (wk >= 1) histByWeek.set(wk, h);
  }

  // Step 1: Confirm active non-rest medical injury in `lastCompletedWeek`
  let curWkInjury = '';
  const curHist = histByWeek.get(compWk) || null;
  if (curHist) {
    if (!isRestrictedHistoryEntry(curHist)) return noCarry;
    curWkInjury = String(curHist.injury || '').trim();
  } else if (priorWeekHealthRow) {
    const prStatus = String(priorWeekHealthRow.gameStatus || priorWeekHealthRow.status || '').toLowerCase();
    const prFri = String(priorWeekHealthRow.fri || '').trim().toUpperCase();
    const prWed = String(priorWeekHealthRow.wed || '').trim().toUpperCase();
    const prThu = String(priorWeekHealthRow.thu || '').trim().toUpperCase();
    const prInj = String(priorWeekHealthRow.injuryType || '').trim();
    const prHasDesig = ['out', 'doubtful', 'questionable'].includes(prStatus);
    const prWasClearedFp = prFri === 'FP' && !prHasDesig;
    const prHasActualPracticeSlots =
      (prWed && prWed !== '-') || (prThu && prThu !== '-') || (prFri && prFri !== '-');
    const prRestricted =
      ['DNP', 'LP'].includes(prFri) ||
      ['DNP', 'LP'].includes(prThu) ||
      ['DNP', 'LP'].includes(prWed) ||
      (prHasDesig && (prHasActualPracticeSlots || Boolean(espnItem)));
    if (!prWasClearedFp && prRestricted && extractChronicBodyTokens(prInj).size > 0) {
      curWkInjury = prInj;
    }
  }

  if (!curWkInjury && espnItem) {
    const espnParentheticalInj =
      String(espnItem?.details?.type || '').trim() ||
      (espnShort.match(/\(([a-zA-Z /,-]{3,24})\)/)?.[1] || '').trim();
    if (
      espnParentheticalInj &&
      extractChronicBodyTokens(espnParentheticalInj).size > 0 &&
      !/\b(?:coach['’]?s?\s+decision|healthy\s+scratch)\b/i.test(espnShort)
    ) {
      curWkInjury = espnParentheticalInj.replace(/\b\w/g, ch => ch.toUpperCase());
    }
  }

  if (!curWkInjury || extractChronicBodyTokens(curWkInjury).size === 0) {
    return noCarry;
  }

  // Step 2: Confirm the immediately preceding team game week ALSO had a restricted/designated
  // entry for the SAME canonical medical body-part group (>= 2 consecutive team game weeks!)
  let checkWk = prevGameWeek(compWk);
  if (!checkWk) return noCarry;
  const prevEntry = histByWeek.get(checkWk) || null;
  if (!prevEntry || !isRestrictedHistoryEntry(prevEntry) || !shareChronicBodyPart(curWkInjury, prevEntry.injury)) {
    return noCarry;
  }

  let consecutiveWeeks = 2;
  let walkWk = prevGameWeek(checkWk);
  while (walkWk >= 1) {
    const h = histByWeek.get(walkWk);
    if (h && isRestrictedHistoryEntry(h) && shareChronicBodyPart(curWkInjury, h.injury)) {
      consecutiveWeeks += 1;
      walkWk = prevGameWeek(walkWk);
    } else {
      break;
    }
  }

  const cleanInj = curWkInjury.trim();
  const nextWkLabel = Number(upcomingWeek || 0) > 0 ? `Week ${Number(upcomingWeek)}` : 'upcoming';
  return {
    shouldCarryOver: true,
    injuryType: cleanInj,
    consecutiveWeeks,
    summaryNote: `Ongoing multi-week ${cleanInj.toLowerCase()} management (listed ${consecutiveWeeks} straight weeks; played Week ${compWk}) — awaiting ${nextWkLabel} official practice report.`
  };
}

/**
 * Rolls a completed week's practice/injury report forward to the upcoming week (`Week X+1`):
 *  - Sets `wed / thu / fri` to blank (`'-'`) before Wednesday practice
 *  - Drops cleared (`Full Go` / `Active` with no injury designation), `Coach's Decision`, and `NIR - Rest` rows
 *  - Keeps ongoing + newly sustained in-game injuries and recalculates play likelihood for the upcoming week
 */
export function rolloverPracticeReportForUpcomingWeek(
  rows = [],
  { clearPracticeDays = true, upcomingWeek = null, kickoffIso = '', schedule = [], nowMs = Date.now(), seasonConcluded = false } = {}
) {
  if (!Array.isArray(rows)) return [];
  const nextRows = [];
  const resolvedRolloverKoIso =
    kickoffIso ||
    (Array.isArray(schedule)
      ? schedule.find(
          g =>
            g &&
            !g.completed &&
            !g.isByeWeek &&
            (!upcomingWeek || Number(g.week) === Number(upcomingWeek))
        )?.dateIso || ''
      : '');

  for (const r of rows) {
    const statusLower = String(r?.gameStatus || '').toLowerCase();
    if (r?.wed === 'Vet Rest' && isRestOrPersonalInjuryLabel(r?.injuryType || '')) continue;

    // Handle recent in-season IR rows on rollover: keep ONLY if their 1-or-2-game grace window
    // extends into `upcomingWeek` (e.g., placed 0-2 days before the just-completed game -> stays for Game 2),
    // otherwise pull them off the Injury Report so they remain solely in the Injured Reserve section.
    if (r?.rosterBucket === 'ir' && !r?.isIrReturnWindow && !r?.isIrReturnQuestionable) {
      const recentEval = evaluateRecentIrInjuryReportWindow({
        rosterBucket: 'ir',
        status: r?.gameStatus || 'Injured Reserve',
        fantasyStatusAbbr: r?.fantasyStatusAbbr || '',
        isPracticeWindowOpen: false,
        irPlacedDateIso: r?.irPlacedDateIso || null,
        placedBeforeWeek: r?.placedBeforeWeek ?? null,
        schedule,
        currentWeek: upcomingWeek,
        nowMs,
        seasonConcluded
      });
      if (!recentEval.shouldStayOnReport) continue;
      const isSeIr =
        Boolean(r?.isSeasonEnding) ||
        /season[- ]ending|out for (?:the )?(?:\d{4} )?season/i.test(`${r?.gameStatus || ''} ${r?.playBadgeLabel || ''}`);
      nextRows.push({
        ...r,
        rosterBucket: 'ir',
        isRecentIrPlacement: true,
        isIrReturnWindow: false,
        wed: '-',
        thu: '-',
        fri: '-',
        gameStatus: isSeIr ? 'Season-Ending IR' : 'Injured Reserve',
        playProbabilityPct: 0,
        playTier: 'OUT',
        playBadgeLabel: isSeIr ? '0% • Out for Season' : '0% • IR'
      });
      continue;
    }

    const sustainedInGame = Boolean(r?.sustainedInLastGame || r?.isInGameInjury || r?.isInGameReturned);
    const earlyRoll = resolveEarlyWeekRolloverInput({
      playerName: r?.name || '',
      rawStatus: r?.gameStatus || '',
      injuryType: r?.injuryType || '',
      shortComment: r?.shortComment || '',
      longComment: r?.beatNote || r?.beatComment || r?.longComment || '',
      upcomingWeek,
      hasPostKickoffInjurySignal: sustainedInGame
    });
    if (earlyRoll.skip) continue;

    // Drop players who were completely cleared with no active injury status from the completed week
    const hasOngoingDesignation =
      statusLower.startsWith('out') ||
      statusLower === 'inactive' ||
      statusLower.startsWith('doubtful') ||
      statusLower.startsWith('questionable') ||
      statusLower === 'day-to-day' ||
      Boolean(r?.isIrReturnQuestionable) ||
      sustainedInGame;

    if (!hasOngoingDesignation) continue;

    const priorCodes = [r?.wed, r?.thu, r?.fri].filter(Boolean);
    const rowHadPriorPractice = priorCodes.some(c => c === 'LP' || c === 'FP');
    const rowWasAllDnp = priorCodes.length === 3 && priorCodes.every(c => c === 'DNP');
    const resolvedPriorPracticed = rowHadPriorPractice
      ? true
      : rowWasAllDnp && earlyRoll.priorWeekPracticed === null
        ? false
        : earlyRoll.priorWeekPracticed;

    const wed = clearPracticeDays ? '-' : r.wed || '-';
    const thu = clearPracticeDays ? '-' : r.thu || '-';
    const fri = clearPracticeDays ? '-' : r.fri || '-';
    const cleanStatus = clearPracticeDays
      ? earlyRoll.effectiveStatus
      : statusLower === 'inactive' || statusLower.includes('in-game') || statusLower.includes('to return')
        ? 'Questionable'
        : r.gameStatus || 'Questionable';

    const prob = computePlayerPlayProbability({
      name: r.name,
      position: r.position,
      experienceYears: r.experienceYears ?? null,
      snapPct: r.snapPct ?? null,
      gameStatus: cleanStatus,
      priorWeekStatus: r.gameStatus || '',
      missedPriorGame: clearPracticeDays
        ? earlyRoll.missedPriorGameKnown
          ? earlyRoll.missedPriorGame
          : undefined
        : false,
      priorWeekPracticed: clearPracticeDays ? resolvedPriorPracticed : null,
      sustainedInLastGame: earlyRoll.missedPriorGame ? false : sustainedInGame || Boolean(earlyRoll.sustainedInLastGame),
      exitedPriorGameWithoutReturn: earlyRoll.missedPriorGame
        ? false
        : Boolean(earlyRoll.exitedWithoutReturn || r?.exitedPriorGameWithoutReturn),
      rosterBucket: r.isIrReturnQuestionable ? 'ir' : 'active',
      isIrReturnQuestionable: Boolean(r.isIrReturnQuestionable),
      injuryType: r.injuryType || '',
      wed,
      thu,
      fri,
      kickoffIso: resolvedRolloverKoIso,
      nowMs,
      currentWeek: upcomingWeek,
      beatNote: clearPracticeDays ? earlyRoll.beatNoteForModel : r.beatNote || r.beatComment || ''
    });

    const {
      isInGameInjury: _dropInGame,
      isInGameReturned: _dropReturned,
      inGameLatestItem: _dropLatestItem,
      preGameStatus: _dropPreGame,
      ...cleanRest
    } = r;

    const effectiveSustained = earlyRoll.missedPriorGame
      ? false
      : Boolean(sustainedInGame || earlyRoll.sustainedInLastGame);
    const cleanedComment = clearPracticeDays
      ? earlyRoll.beatNoteForModel || ''
      : r.shortComment || r.beatNote || r.beatComment || '';

    nextRows.push({
      ...cleanRest,
      sustainedInLastGame: effectiveSustained,
      wed,
      thu,
      fri,
      gameStatus: cleanStatus,
      ...(clearPracticeDays
        ? {
            shortComment: cleanedComment,
            longComment: cleanedComment,
            beatComment: cleanedComment,
            beatNote: cleanedComment
          }
        : {}),
      playProbabilityPct: prob.probabilityPct,
      tier: prob.tier,
      playTier: prob.tier,
      badgeLabel: prob.badgeLabel,
      playBadgeLabel: prob.badgeLabel,
      factors: prob.factors
    });
  }

  return nextRows.sort((a, b) => a.playProbabilityPct - b.playProbabilityPct || (b.snapPct || 0) - (a.snapPct || 0));
}

function stripBasicHtml(html = '') {
  return stripHtmlAndDecodeEntities(html);
}

/**
 * Extracts a structured, high-signal Completed Game Box Score & Recap Dossier directly from
 * ESPN's `site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=<id>` payload.
 * Ensures post-game AI & deterministic Top News Briefs always have macro team yardage,
 * scrimmage leaders (combining rushing + receiving), QB passing precision/sacks, defensive
 * takeaways vs. yards/4th-downs/4Q points allowed, penalties, and in-game injury exits.
 */
export function extractCompletedGameRecapSummary(summaryJson, gameMeta = {}) {
  if (!summaryJson || typeof summaryJson !== 'object') return null;

  const activeTeam = resolveTeamConfig(gameMeta?.teamAbbr || getActiveTeamConfig());
  const targetAbbr = activeTeam.abbr;
  const comp = summaryJson.header?.competitions?.[0] || {};
  const competitors = Array.isArray(comp.competitors) ? comp.competitors : [];
  const sfComp = competitors.find(
    c => normalizeCanonicalTeamAbbr(c?.team?.abbreviation || '') === targetAbbr
  );
  const oppComp = competitors.find(
    c => normalizeCanonicalTeamAbbr(c?.team?.abbreviation || '') !== targetAbbr
  );

  const gameId = String(gameMeta?.id || comp?.id || summaryJson.header?.id || '').trim();
  const week = Number(gameMeta?.week || summaryJson.header?.week || 0) || null;
  const dateIso = gameMeta?.dateIso || comp?.date || null;
  const homeAway = sfComp?.homeAway || gameMeta?.homeAway || 'away';
  const sfScore =
    sfComp?.score != null
      ? Number(sfComp.score)
      : gameMeta?.sfScore != null
        ? Number(gameMeta.sfScore)
        : null;
  const oppScore =
    oppComp?.score != null
      ? Number(oppComp.score)
      : gameMeta?.oppScore != null
        ? Number(gameMeta.oppScore)
        : null;
  const result =
    gameMeta?.result ||
    (sfScore != null && oppScore != null
      ? sfScore > oppScore
        ? 'W'
        : sfScore < oppScore
          ? 'L'
          : 'T'
      : '');
  const oppAbbr = normalizeCanonicalTeamAbbr(
    oppComp?.team?.abbreviation || gameMeta?.opponent?.abbr || ''
  );
  const oppName =
    oppComp?.team?.displayName ||
    gameMeta?.opponent?.name ||
    oppComp?.team?.name ||
    oppAbbr ||
    'Opponent';

  const sfLinescores = (sfComp?.linescores || []).map(l => Number(l?.displayValue ?? l?.value ?? 0));
  const oppLinescores = (oppComp?.linescores || []).map(l => Number(l?.displayValue ?? l?.value ?? 0));
  const sfFourthQuarterPts = sfLinescores.length >= 4 ? sfLinescores[3] : null;
  const oppFourthQuarterPts = oppLinescores.length >= 4 ? oppLinescores[3] : null;

  const parseTeamBoxStats = teamAbbrTarget => {
    const teamEntry = (summaryJson.boxscore?.teams || []).find(t => {
      const ab = normalizeCanonicalTeamAbbr(t?.team?.abbreviation || '');
      return teamAbbrTarget === targetAbbr ? ab === targetAbbr : ab !== targetAbbr;
    });
    if (!teamEntry || !Array.isArray(teamEntry.statistics)) return null;
    const map = {};
    for (const s of teamEntry.statistics) {
      if (s?.name) map[s.name] = String(s.displayValue ?? '');
    }
    const sacksParts = String(map.sacksYardsLost || '').split('-');
    const penParts = String(map.totalPenaltiesYards || '').split('-');
    return {
      totalYards: Number(map.totalYards) || 0,
      yardsPerPlay: map.yardsPerPlay || '',
      netPassingYards: Number(map.netPassingYards) || 0,
      completionAttempts: map.completionAttempts || '',
      rushingYards: Number(map.rushingYards) || 0,
      rushingAttempts: Number(map.rushingAttempts) || 0,
      yardsPerRush: map.yardsPerRushAttempt || '',
      firstDowns: Number(map.firstDowns) || 0,
      thirdDownEff: map.thirdDownEff || '',
      fourthDownEff: map.fourthDownEff || '',
      redZoneAttempts: map.redZoneAttempts || '',
      sacksYardsLost: map.sacksYardsLost || '0-0',
      sacksTakenCount: Number(sacksParts[0]) || 0,
      penaltiesYards: map.totalPenaltiesYards || '0-0',
      penaltyCount: Number(penParts[0]) || 0,
      penaltyYards: Number(penParts[1]) || 0,
      turnovers: Number(map.turnovers) || 0,
      interceptions: Number(map.interceptions) || 0,
      fumblesLost: Number(map.fumblesLost) || 0,
      possessionTime: map.possessionTime || ''
    };
  };

  const sfTeamStats = parseTeamBoxStats(targetAbbr);
  const oppTeamStats = parseTeamBoxStats('OPP');

  const getPlayerGroup = (isSf, groupName) => {
    const teamBox = (summaryJson.boxscore?.players || []).find(p => {
      const ab = normalizeCanonicalTeamAbbr(p?.team?.abbreviation || '');
      return isSf ? ab === targetAbbr : ab !== targetAbbr;
    });
    return (teamBox?.statistics || []).find(g => g?.name === groupName) || null;
  };

  // 1. SF Passing Leaders
  const sfPassGrp = getPlayerGroup(true, 'passing');
  const sfPassing = (sfPassGrp?.athletes || []).slice(0, 2).map(a => {
    const st = a?.stats || [];
    const sacksRaw = String(st[5] || '0-0');
    return {
      id: String(a?.athlete?.id || ''),
      name: a?.athlete?.displayName || '',
      compAtt: st[0] || '',
      yards: Number(st[1]) || 0,
      avg: st[2] || '',
      tds: Number(st[3]) || 0,
      ints: Number(st[4]) || 0,
      sacksRaw,
      sacksTaken: Number(sacksRaw.split('-')[0]) || 0,
      qbr: st[6] || '',
      rating: st[7] || ''
    };
  });

  // 2. SF Scrimmage Leaders (merging Rushing + Receiving so dual-threat games like CMC 62 rush + 161 rec = 223 yds, 3 TDs shine)
  const scrimMap = new Map();
  const ensureScrim = ath => {
    const key = String(ath?.id || ath?.displayName || '').trim();
    if (!key) return null;
    if (!scrimMap.has(key)) {
      scrimMap.set(key, {
        id: String(ath?.id || ''),
        name: ath?.displayName || '',
        rushCarries: 0,
        rushYards: 0,
        rushTds: 0,
        rushLong: 0,
        receptions: 0,
        recYards: 0,
        recTds: 0,
        recLong: 0,
        targets: 0
      });
    }
    return scrimMap.get(key);
  };

  for (const a of getPlayerGroup(true, 'rushing')?.athletes || []) {
    const rec = ensureScrim(a?.athlete);
    if (!rec) continue;
    const st = a?.stats || [];
    rec.rushCarries = Number(st[0]) || 0;
    rec.rushYards = Number(st[1]) || 0;
    rec.rushTds = Number(st[3]) || 0;
    rec.rushLong = Number(st[4]) || 0;
  }
  for (const a of getPlayerGroup(true, 'receiving')?.athletes || []) {
    const rec = ensureScrim(a?.athlete);
    if (!rec) continue;
    const st = a?.stats || [];
    rec.receptions = Number(st[0]) || 0;
    rec.recYards = Number(st[1]) || 0;
    rec.recTds = Number(st[3]) || 0;
    rec.recLong = Number(st[4]) || 0;
    rec.targets = Number(st[5]) || 0;
  }

  const sfPasserIds = new Set(sfPassing.map(p => p.id).filter(Boolean));
  const sfScrimmageLeaders = [...scrimMap.values()]
    .filter(p => !sfPasserIds.has(p.id) && (p.rushYards + p.recYards >= 20 || p.rushTds + p.recTds > 0))
    .map(p => ({
      ...p,
      scrimmageYards: p.rushYards + p.recYards,
      totalTds: p.rushTds + p.recTds
    }))
    .sort((a, b) => b.totalTds * 45 + b.scrimmageYards - (a.totalTds * 45 + a.scrimmageYards))
    .slice(0, 7);

  // 3. SF Defense & Takeaway Highlights
  const sfDefAthletes = (getPlayerGroup(true, 'defensive')?.athletes || []).map(a => {
    const st = a?.stats || [];
    return {
      id: String(a?.athlete?.id || ''),
      name: a?.athlete?.displayName || '',
      tackles: Number(st[0]) || 0,
      solo: Number(st[1]) || 0,
      sacks: Number(st[2]) || 0,
      tfl: Number(st[3]) || 0,
      passDefended: Number(st[4]) || 0,
      qbHits: Number(st[5]) || 0,
      tds: Number(st[6]) || 0
    };
  });
  const sfInterceptions = (getPlayerGroup(true, 'interceptions')?.athletes || [])
    .map(a => {
      const st = a?.stats || [];
      return {
        name: a?.athlete?.displayName || '',
        ints: Number(st[0]) || 0,
        yards: Number(st[1]) || 0,
        tds: Number(st[2]) || 0
      };
    })
    .filter(x => x.ints > 0);
  const sfDefensiveFumbleRecoveries = (getPlayerGroup(true, 'fumbles')?.athletes || [])
    .map(a => {
      const st = a?.stats || [];
      return {
        name: a?.athlete?.displayName || '',
        fumbles: Number(st[0]) || 0,
        lost: Number(st[1]) || 0,
        recovered: Number(st[2]) || 0
      };
    })
    .filter(x => x.recovered > 0 && x.fumbles === 0);

  // 4. Opponent Key Stats (to verify rush TDs, pass TDs, top WR/QB)
  const oppPassTop = (getPlayerGroup(false, 'passing')?.athletes || [])[0];
  const oppRushAthletes = getPlayerGroup(false, 'rushing')?.athletes || [];
  const oppRushTdsAllowed = oppRushAthletes.reduce((sum, a) => sum + (Number(a?.stats?.[3]) || 0), 0);
  const oppPassAthletes = getPlayerGroup(false, 'passing')?.athletes || [];
  const oppPassTdsAllowed = oppPassAthletes.reduce((sum, a) => sum + (Number(a?.stats?.[3]) || 0), 0);
  const oppTopReceivers = (getPlayerGroup(false, 'receiving')?.athletes || []).slice(0, 2).map(a => {
    const st = a?.stats || [];
    return {
      name: a?.athlete?.displayName || '',
      receptions: Number(st[0]) || 0,
      yards: Number(st[1]) || 0,
      tds: Number(st[3]) || 0
    };
  });

  // 5. Key Team Touchdown / Scoring Plays (for exact distances)
  const activeRecapTeam = resolveTeamConfig(gameMeta?.teamAbbr || getActiveTeamConfig());
  const sfScoringPlays = (summaryJson.scoringPlays || [])
    .filter(sp => normalizeCanonicalTeamAbbr(sp?.team?.abbreviation || '') === activeRecapTeam.abbr)
    .map(sp => ({
      quarter: Number(sp?.period?.number) || null,
      clock: sp?.clock?.displayValue || '',
      text: String(sp?.text || '').trim(),
      awayScore: sp?.awayScore ?? null,
      homeScore: sp?.homeScore ?? null
    }));

  // 6. Official AP/ESPN Recap Story, Milestones & In-Game Injury Notes
  const recapHeadline = String(summaryJson.article?.headline || '').trim();
  const rawStoryClean = stripBasicHtml(summaryJson.article?.story || '');
  const recapUrl =
    summaryJson.article?.links?.web?.href ||
    (gameId ? `https://www.espn.com/nfl/recap/_/gameId/${encodeURIComponent(gameId)}` : gameMeta?.gameUrl || '');

  const activeRecapNickEsc = String(activeRecapTeam?.nickname || '49ers').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const oppShortEsc = String(oppName || '')
    .trim()
    .split(/\s+/)
    .pop()
    ?.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let inGameInjuryNotes = '';
  const injSectionIdx = rawStoryClean.search(/\bInjuries\b/i);
  if (injSectionIdx >= 0) {
    const injSectionTail = rawStoryClean.slice(injSectionIdx, injSectionIdx + 1800);
    const sectionEndIdx = injSectionTail.search(/\bUp next\b/i);
    const injBlock = sectionEndIdx > 0 ? injSectionTail.slice(0, sectionEndIdx) : injSectionTail;
    // AP style lists the visiting team first and the home team second inside the "Injuries" section:
    // e.g. "Injuries Seahawks: ... 49ers: QB Brock Purdy left in the 3rd quarter with an ankle injury."
    const teamInjRe = new RegExp(`(?:\\bInjuries\\s+)?\\b${activeRecapNickEsc}\\s*:`, 'i');
    const teamInjIdx = injBlock.search(teamInjRe);
    if (teamInjIdx >= 0) {
      const tail = injBlock.slice(teamInjIdx, teamInjIdx + 900);
      const oppInjIdx =
        oppShortEsc && oppShortEsc.toLowerCase() !== String(activeRecapTeam?.nickname || '').toLowerCase()
          ? tail.search(new RegExp(`(?:\\bInjuries\\s+)?\\b${oppShortEsc}\\s*:`, 'i'))
          : -1;
      const cutIdx = oppInjIdx > 12 ? Math.min(tail.length, oppInjIdx) : tail.length;
      inGameInjuryNotes = tail.slice(0, cutIdx).trim();
    }
  }

  let upNextNotes = '';
  const upSectionIdx = rawStoryClean.search(/\bUp next\b/i);
  if (upSectionIdx >= 0) {
    const upSectionTail = rawStoryClean.slice(upSectionIdx, upSectionIdx + 700).replace(/\s*-{3,}[\s\S]*$/, '');
    const teamUpIdx = upSectionTail.search(new RegExp(`(?:\\bUp next\\s+)?\\b${activeRecapNickEsc}\\s*:`, 'i'));
    if (teamUpIdx >= 0) {
      const tail = upSectionTail.slice(teamUpIdx, teamUpIdx + 260);
      const oppUpIdx =
        oppShortEsc && oppShortEsc.toLowerCase() !== String(activeRecapTeam?.nickname || '').toLowerCase()
          ? tail.search(new RegExp(`\\b${oppShortEsc}\\s*:`, 'i'))
          : -1;
      upNextNotes = (oppUpIdx > 12 ? tail.slice(0, oppUpIdx) : tail).trim();
    }
  }

  const storySentences = rawStoryClean.match(/[^.!?]+[.!?]+(?:\s+|$)/g) || [];
  const leadExcerpt = storySentences.slice(0, 4).join(' ').trim();
  const milestoneSentences = storySentences
    .slice(4)
    .filter(s =>
      /\b(franchise history|ever allowed|career[- ](?:high|best)|returned after missing|deadline|debut|traded)\b/i.test(
        s
      )
    )
    .slice(0, 4)
    .join(' ')
    .trim();

  return {
    gameId,
    week,
    dateIso,
    homeAway,
    teamAbbr: activeRecapTeam?.abbr || targetAbbr || 'SF',
    teamFullName: activeRecapTeam?.fullName || 'San Francisco 49ers',
    teamNickname: activeRecapTeam?.nickname || '49ers',
    sfScore,
    oppScore,
    result,
    oppAbbr,
    oppName,
    recapUrl,
    recapHeadline,
    recapLeadExcerpt: [leadExcerpt, milestoneSentences].filter(Boolean).join(' ').slice(0, 1200),
    inGameInjuryNotes,
    upNextNotes,
    sfLinescores,
    oppLinescores,
    sfFourthQuarterPts,
    oppFourthQuarterPts,
    sfTeamStats,
    oppTeamStats: oppTeamStats
      ? {
          ...oppTeamStats,
          rushingTds: oppRushTdsAllowed,
          passingTds: oppPassTdsAllowed
        }
      : null,
    sfPassing,
    sfScrimmageLeaders,
    sfDefense: {
      sacksRecorded: oppTeamStats?.sacksTakenCount ?? sfDefAthletes.reduce((s, d) => s + d.sacks, 0),
      takeawaysForced: oppTeamStats?.turnovers ?? sfInterceptions.length + sfDefensiveFumbleRecoveries.length,
      interceptions: sfInterceptions,
      fumbleRecoveries: sfDefensiveFumbleRecoveries,
      passBreakupLeaders: sfDefAthletes.filter(d => d.passDefended >= 2).slice(0, 3),
      tackleLeaders: sfDefAthletes.slice(0, 4)
    },
    oppLeaders: {
      passer: oppPassTop
        ? {
            name: oppPassTop.athlete?.displayName || '',
            compAtt: oppPassTop.stats?.[0] || '',
            yards: Number(oppPassTop.stats?.[1]) || 0,
            tds: Number(oppPassTop.stats?.[3]) || 0,
            ints: Number(oppPassTop.stats?.[4]) || 0
          }
        : null,
      receivers: oppTopReceivers
    },
    sfScoringPlays
  };
}

/**
 * Formats `lastCompletedGameRecap` into a concise, LLM-ready ground-truth block so Gemini
 * sees the complete macro team & player picture alongside beat tweets/articles.
 */
export function formatCompletedGameRecapForPrompt(recap, teamInput = null) {
  if (!recap || typeof recap !== 'object') return '';
  const team = resolveTeamConfig(teamInput || recap.teamAbbr || getActiveTeamConfig());
  const teamFull = team?.fullName || 'San Francisco 49ers';
  const teamAbbr = team?.abbr || 'SF';
  const teamNick = team?.nickname || '49ers';
  const teamNickUp = teamNick.toUpperCase();
  const lines = [];
  const loc = recap.homeAway === 'away' ? 'at' : 'vs.';
  lines.push(
    `FINAL SCORE: Week ${recap.week || ''} — ${teamFull} ${recap.sfScore}, ${recap.oppName} ${recap.oppScore} (${recap.result || 'Final'}, ${loc} ${recap.oppName})`
  );
  if (recap.sfLinescores?.length && recap.oppLinescores?.length) {
    lines.push(
      `QUARTER SCORING: ${teamAbbr} [${recap.sfLinescores.join('-')}] vs. ${recap.oppAbbr || 'OPP'} [${recap.oppLinescores.join('-')}]${
        recap.oppFourthQuarterPts != null ? ` (${recap.oppAbbr || 'OPP'} scored ${recap.oppFourthQuarterPts} pts in 4Q)` : ''
      }`
    );
  }
  if (recap.sfTeamStats) {
    const s = recap.sfTeamStats;
    lines.push(
      `${teamNickUp} TEAM OFFENSE & DISCIPLINE: ${s.totalYards} total yards (${s.yardsPerPlay} yds/play) | ${s.netPassingYards} net pass yds (${s.completionAttempts}) | ${s.rushingYards} rush yds on ${s.rushingAttempts} carries (${s.yardsPerRush} YPC) | 3rd Down ${s.thirdDownEff} | Sacks Allowed: ${s.sacksTakenCount} (${s.sacksYardsLost}) | Turnovers Committed: ${s.turnovers} | Penalties: ${s.penaltyCount} for ${s.penaltyYards} yds | TOP: ${s.possessionTime}`
    );
  }
  if (recap.oppTeamStats) {
    const o = recap.oppTeamStats;
    lines.push(
      `${teamNickUp} DEFENSE (ALLOWED TO ${recap.oppAbbr || 'OPP'}): ${o.totalYards} total yds (${o.yardsPerPlay} yds/play) | Pass Defense Yielded: ${o.netPassingYards} net pass yds (${o.completionAttempts}) & ${o.passingTds ?? '?'} pass TDs | Run Defense Allowed: ${o.rushingYards} rush yds on ${o.rushingAttempts} carries (${o.yardsPerRush} YPC) & ${o.rushingTds ?? 0} rush TDs | 3rd Down ${o.thirdDownEff} | 4th Down Conversions Allowed: ${o.fourthDownEff} | ${teamNick} Sacks Recorded: ${recap.sfDefense?.sacksRecorded ?? o.sacksTakenCount} | Takeaways Forced: ${o.turnovers} (${o.interceptions} INT, ${o.fumblesLost} FR)`
    );
  }
  if (recap.sfPassing?.length) {
    const p = recap.sfPassing[0];
    lines.push(
      `${teamNickUp} PASSING: ${p.name} — ${p.compAtt}, ${p.yards} pass yds, ${p.tds} TD, ${p.ints} INT, ${p.rating} passer rating (${p.qbr} QBR), sacked ${p.sacksTaken} times`
    );
  }
  if (recap.sfScrimmageLeaders?.length) {
    const scrimTxt = recap.sfScrimmageLeaders
      .map(p => {
        const parts = [];
        if (p.rushCarries > 0) {
          parts.push(
            `${p.rushCarries} car, ${p.rushYards} rush yds${p.rushTds ? `, ${p.rushTds} rush TD` : ''}${p.rushLong >= 20 ? ` (long ${p.rushLong})` : ''}`
          );
        }
        if (p.receptions > 0 || p.targets > 0) {
          parts.push(
            `${p.receptions} rec, ${p.recYards} rec yds${p.recTds ? `, ${p.recTds} rec TD` : ''}${p.recLong >= 20 ? ` (long ${p.recLong})` : ''} on ${p.targets} tgts`
          );
        }
        return `${p.name}: ${p.scrimmageYards} scrimmage yds, ${p.totalTds} total TD (${parts.join('; ')})`;
      })
      .join(' | ');
    lines.push(`${teamNickUp} SCRIMMAGE & RECEIVING LEADERS: ${scrimTxt}`);
  }
  if (recap.sfDefense) {
    const d = recap.sfDefense;
    const defBits = [];
    if (d.interceptions?.length) {
      defBits.push(`INTs: ${d.interceptions.map(i => `${i.name} (${i.ints})`).join(', ')}`);
    }
    if (d.fumbleRecoveries?.length) {
      defBits.push(`Fumble Recoveries: ${d.fumbleRecoveries.map(f => `${f.name} (${f.recovered})`).join(', ')}`);
    }
    if (d.passBreakupLeaders?.length) {
      defBits.push(`Pass Breakups: ${d.passBreakupLeaders.map(b => `${b.name} (${b.passDefended} PD, ${b.tackles} tkl)`).join(', ')}`);
    }
    if (d.tackleLeaders?.length) {
      defBits.push(
        `Top Tacklers: ${d.tackleLeaders.map(t => `${t.name} (${t.tackles} tkl${t.sacks ? `, ${t.sacks} sk` : ''}${t.qbHits ? `, ${t.qbHits} QBH` : ''})`).join(', ')}`
      );
    }
    if (defBits.length) lines.push(`${teamNickUp} DEFENSIVE STANDOUTS: ${defBits.join(' | ')}`);
  }
  if (recap.sfScoringPlays?.length) {
    lines.push(
      `${teamNickUp} SCORING PLAYS: ${recap.sfScoringPlays.map(sp => `Q${sp.quarter} ${sp.text}`).join(' | ')}`
    );
  }
  if (recap.inGameInjuryNotes) {
    lines.push(`IN-GAME INJURY LOG: ${recap.inGameInjuryNotes}`);
  }
  if (recap.recapLeadExcerpt) {
    lines.push(`AP/ESPN GAME RECAP CONTEXT: ${recap.recapLeadExcerpt}`);
  }
  return lines.join('\n');
}

/* ============================================================================
 * POST-GAME INJURY REPORT ENGINE (48-HOUR POST-FINAL LIVE TRACKER)
 * Activates immediately after Final whistle for 48 hours across all 32 teams:
 *  - Tracks every in-game injury, including whether the player returned or did not return
 *  - Continuously enriches players with key post-game & next-day medical/diagnostic
 *    updates (e.g. "MRI Negative • No ACL Tear", "Awaiting MRI", "Concussion Protocol")
 *  - Auto-retires cleanly at 48h post-Final so players revert to normal Health tracking
 * ============================================================================ */

export const POST_GAME_INJURY_WINDOW_MS = 48 * 3_600_000; // 48 hours after game ends
const STANDARD_GAME_DURATION_FALLBACK_MS = 3.25 * 3_600_000;

function formatPostGameRemainingLabel(remainingMs = 0) {
  const safe = Math.max(0, Number(remainingMs) || 0);
  if (safe >= 3_600_000) {
    const hrs = Math.max(1, Math.ceil(safe / 3_600_000));
    return `${hrs}h left`;
  }
  const mins = Math.max(1, Math.ceil(safe / 60_000));
  return `${mins}m left`;
}

/**
 * Evaluates whether the team is currently inside the 24-hour Post-Game Injury Report window
 * (`[Final, Final + 24h]`), strictly mutually exclusive with `[T-90m, Final)` game-day window.
 */
export function evaluatePostGameInjuryWindow(scheduleOrGame = [], upcomingMatchupOrNow = null, maybeNowMs = Date.now()) {
  let schedule = [];
  let upcomingMatchup = upcomingMatchupOrNow;
  let nowMs = maybeNowMs;

  if (Array.isArray(scheduleOrGame)) {
    schedule = scheduleOrGame;
    if (typeof upcomingMatchupOrNow === 'number') {
      nowMs = upcomingMatchupOrNow;
      upcomingMatchup = null;
    }
  } else if (scheduleOrGame && typeof scheduleOrGame === 'object') {
    schedule = [scheduleOrGame];
    if (typeof upcomingMatchupOrNow === 'number') {
      nowMs = upcomingMatchupOrNow;
      upcomingMatchup = scheduleOrGame;
    }
  }

  const ts = Number.isFinite(nowMs) ? nowMs : Date.now();
  const inactiveResult = {
    isActive: false,
    gameId: null,
    week: null,
    weekLabel: '',
    seasonType: 'REG',
    kickoffIso: null,
    kickoffMs: null,
    completedAtIso: null,
    completedAtMs: null,
    expiresAtMs: null,
    elapsedMs: null,
    remainingMs: null,
    remainingLabel: '',
    oppAbbr: null,
    oppName: null,
    oppShortName: null,
    homeAway: 'home',
    sfScore: null,
    oppScore: null,
    result: '',
    scoreDisplay: '',
    statusDetail: ''
  };

  // Mutually exclusive with active [T-90m, Final) Game-Day Inactives window
  const activeGdWin = evaluateGameDayWindow(schedule, upcomingMatchup, ts);
  if (activeGdWin?.isActive) {
    return inactiveResult;
  }

  const umWeek = Number(upcomingMatchup?.week || 0) || null;
  const umSeasonType = String(upcomingMatchup?.seasonType || '').toUpperCase();
  const umGameId =
    upcomingMatchup?.gameId || upcomingMatchup?.id ? String(upcomingMatchup.gameId || upcomingMatchup.id) : null;
  const umStatusDetail = String(upcomingMatchup?.statusDetail || '').trim();
  const umLiveState = String(upcomingMatchup?.liveState || '').toLowerCase();

  const mergedCandidates = schedule.map(rawG => {
    if (!rawG || typeof rawG !== 'object') return rawG;
    const gWeek = Number(rawG.week || 0) || null;
    const gSeasonType = String(rawG.seasonType || 'REG').toUpperCase();
    const gId = rawG.id || rawG.gameId ? String(rawG.id || rawG.gameId) : null;
    const seasonTypeCompatible = !umSeasonType || umSeasonType === gSeasonType;
    const matchesUm =
      Boolean(upcomingMatchup) &&
      ((umGameId && gId && umGameId === gId) || (seasonTypeCompatible && umWeek && gWeek && umWeek === gWeek));
    if (!matchesUm) return rawG;
    const gStatusState = String(rawG.statusState || '').toLowerCase();
    const gStatusDetail = String(rawG.statusDetail || '').trim();
    const mergedCompleted = Boolean(
      rawG.completed ||
        gStatusState === 'post' ||
        FINAL_STATUS_DETAIL_RE.test(gStatusDetail) ||
        upcomingMatchup.completed ||
        umLiveState === 'post' ||
        FINAL_STATUS_DETAIL_RE.test(umStatusDetail)
    );
    return {
      ...rawG,
      dateIso: rawG.dateIso || rawG.kickoffIso || upcomingMatchup.dateIso || upcomingMatchup.kickoffIso || '',
      completed: mergedCompleted,
      completedAt: rawG.completedAt || upcomingMatchup.completedAt || null,
      statusState: mergedCompleted ? 'post' : gStatusState || umLiveState || '',
      statusDetail: gStatusDetail || umStatusDetail,
      sfScore: rawG.sfScore ?? upcomingMatchup.sfScore ?? null,
      oppScore: rawG.oppScore ?? upcomingMatchup.oppScore ?? null,
      result: rawG.result || upcomingMatchup.result || ''
    };
  });

  if (
    upcomingMatchup &&
    (upcomingMatchup.completed || umLiveState === 'post' || FINAL_STATUS_DETAIL_RE.test(umStatusDetail)) &&
    !mergedCandidates.some(
      g => (umGameId && String(g?.id || g?.gameId || '') === umGameId) || (umWeek && Number(g?.week) === umWeek)
    )
  ) {
    mergedCandidates.push({
      id: umGameId || `wk_${upcomingMatchup.week || ''}`,
      week: upcomingMatchup.week,
      weekLabel: upcomingMatchup.weekLabel || (upcomingMatchup.week ? `Wk ${upcomingMatchup.week}` : ''),
      seasonType: upcomingMatchup.seasonType || 'REG',
      dateIso: upcomingMatchup.dateIso || upcomingMatchup.kickoffIso || '',
      completed: true,
      completedAt: upcomingMatchup.completedAt || null,
      statusState: 'post',
      statusDetail: umStatusDetail || 'Final',
      homeAway: upcomingMatchup.homeAway || 'home',
      sfScore: upcomingMatchup.sfScore ?? null,
      oppScore: upcomingMatchup.oppScore ?? null,
      result: upcomingMatchup.result || '',
      opponent: {
        abbr: upcomingMatchup.oppAbbr || upcomingMatchup.opponent?.abbr || '',
        name: upcomingMatchup.oppName || upcomingMatchup.opponent?.name || ''
      }
    });
  }

  let latestCompleted = null;
  let latestKoMs = -Infinity;
  for (const g of mergedCandidates) {
    if (!g || g.isByeWeek || g.opponent?.isTbd) continue;
    const stState = String(g.statusState || '').toLowerCase();
    const stDetail = String(g.statusDetail || '').trim();
    const isCompleted = Boolean(g.completed || stState === 'post' || FINAL_STATUS_DETAIL_RE.test(stDetail));
    if (!isCompleted) continue;
    const koMs = Date.parse(g.dateIso || g.kickoffIso || '');
    if (!Number.isFinite(koMs)) continue;
    // Ignore future games erroneously flagged or beyond current time
    if (koMs > ts + 15 * 60_000) continue;
    if (koMs > latestKoMs) {
      latestKoMs = koMs;
      latestCompleted = g;
    }
  }

  if (!latestCompleted || !Number.isFinite(latestKoMs)) {
    return inactiveResult;
  }

  const parsedCompletedAt = latestCompleted.completedAt ? Date.parse(latestCompleted.completedAt) : NaN;
  const hasValidCompletedAt =
    Number.isFinite(parsedCompletedAt) &&
    parsedCompletedAt >= latestKoMs + 1.25 * 3_600_000 &&
    parsedCompletedAt <= latestKoMs + 11 * 3_600_000;
  const completedAtMs = hasValidCompletedAt ? parsedCompletedAt : latestKoMs + STANDARD_GAME_DURATION_FALLBACK_MS;
  const expiresAtMs = completedAtMs + POST_GAME_INJURY_WINDOW_MS;

  if (ts > expiresAtMs) {
    return inactiveResult;
  }

  const elapsedMs = Math.max(0, ts - completedAtMs);
  const remainingMs = Math.max(0, expiresAtMs - ts);
  const oppAbbr = normalizeCanonicalTeamAbbr(latestCompleted.opponent?.abbr || latestCompleted.oppAbbr || '');
  const oppName = latestCompleted.opponent?.name || latestCompleted.oppName || oppAbbr || 'Opponent';
  const oppShortName =
    latestCompleted.opponent?.shortName ||
    String(oppName).trim().split(/\s+/).pop() ||
    oppAbbr ||
    'Opponent';
  const sfScore = latestCompleted.sfScore != null && Number.isFinite(Number(latestCompleted.sfScore)) ? Number(latestCompleted.sfScore) : null;
  const oppScore = latestCompleted.oppScore != null && Number.isFinite(Number(latestCompleted.oppScore)) ? Number(latestCompleted.oppScore) : null;
  const result =
    latestCompleted.result ||
    (sfScore != null && oppScore != null ? (sfScore > oppScore ? 'W' : sfScore < oppScore ? 'L' : 'T') : '');
  const scoreDisplay =
    sfScore != null && oppScore != null ? `${result ? `${result} ` : ''}${sfScore}–${oppScore}` : result || 'Final';

  return {
    isActive: true,
    gameId: latestCompleted.id || latestCompleted.gameId ? String(latestCompleted.id || latestCompleted.gameId) : null,
    week: Number(latestCompleted.week || 0) || null,
    weekLabel: latestCompleted.weekLabel || (latestCompleted.week ? `Wk ${latestCompleted.week}` : ''),
    seasonType: latestCompleted.seasonType || 'REG',
    kickoffIso: latestCompleted.dateIso || latestCompleted.kickoffIso || null,
    kickoffMs: latestKoMs,
    completedAtIso: new Date(completedAtMs).toISOString(),
    completedAtMs,
    expiresAtMs,
    elapsedMs,
    remainingMs,
    remainingLabel: formatPostGameRemainingLabel(remainingMs),
    oppAbbr: oppAbbr || null,
    oppName,
    oppShortName,
    homeAway: latestCompleted.homeAway || 'home',
    sfScore,
    oppScore,
    result,
    scoreDisplay,
    statusDetail: latestCompleted.statusDetail || 'Final'
  };
}

function formatDiagnosticStructureToken(raw = '') {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s === 'acl' || s === 'mcl' || s === 'pcl' || s === 'lcl') return s.toUpperCase();
  if (s === 'pec' || s === 'pectoral') return 'Pectoral';
  return s
    .split(/\s+/)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

const ANATOMICAL_REGION_GROUPS = [
  ['head', /\b(?:concussion|head)\b/i],
  ['neck', /\b(?:neck|stinger)\b/i],
  ['upper_arm', /\b(?:shoulder|collarbone|clavicle|pec|pectoral|biceps|triceps|forearm|arm|elbow|wrist|hand|thumb|finger)\b/i],
  ['torso', /\b(?:ribs?|chest|oblique|abdomen|core|back)\b/i],
  ['upper_leg', /\b(?:hip|groin|adductor|quad|quadriceps|hamstring|thigh|glute)\b/i],
  ['knee', /\b(?:knee|acl|mcl|pcl|lcl|meniscus|patellar)\b/i],
  ['lower_leg', /\b(?:leg|shin|calf|fibula|tibia)\b/i],
  ['foot_ankle', /\b(?:ankle|high[\s-]ankle|achilles|foot|toe|turf\s+toe|heel)\b/i]
];

function resolveAnatomicalRegionGroup(label = '') {
  const s = String(label || '').trim();
  if (!s) return '';
  for (const [group, re] of ANATOMICAL_REGION_GROUPS) {
    if (re.test(s)) return group;
  }
  return '';
}

function areAnatomicalLabelsCompatible(existingInjuryType = '', candidatePart = '') {
  const existingGroup = resolveAnatomicalRegionGroup(existingInjuryType);
  const candidateGroup = resolveAnatomicalRegionGroup(candidatePart);
  if (!existingGroup || !candidateGroup) return true;
  if (existingGroup === candidateGroup) return true;
  // Generic "Leg" / "Lower Leg" may refine cleanly to knee, calf, ankle, or foot
  if (existingGroup === 'lower_leg' && (candidateGroup === 'knee' || candidateGroup === 'foot_ankle')) {
    return true;
  }
  return false;
}

/**
 * Extracts a factual specific diagnosis qualifier (e.g. "Bone Bruise", "High-Ankle Sprain",
 * "MCL Sprain", "Sprain", "Strain", "Swelling", "Contusion", "Hyperextension") from player-scoped
 * prose to enrich the player's injury subtitle (e.g. "Knee · Bone Bruise") WITHOUT ever
 * contradicting `existingInjuryType`'s anatomical region or duplicating it (e.g. "Stinger").
 */
export function extractPostGameInjuryDetail(text = '', existingInjuryType = '') {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';

  const isNegatedBefore = idx => {
    const prefix = raw.slice(Math.max(0, idx - 44), idx).replace(/[’‘]/g, "'");
    return /\b(?:no|not\s+(?:a|an)?|negative\s+for|ruled\s+out|avoid(?:s|ed|ing)?|without|didn't\s+(?:suffer|have)|did\s+not\s+(?:suffer|have)|no\s+sign\s+of)(?:\s+(?:a|an|any|major|significant|serious|severe|noticeable|new))*\s*$/i.test(
      prefix
    );
  };

  const highAnkleM = raw.match(/\bhigh[\s-]ankle\s+sprain\b/i);
  if (highAnkleM && !isNegatedBefore(highAnkleM.index) && areAnatomicalLabelsCompatible(existingInjuryType, 'ankle')) {
    return 'High-Ankle Sprain';
  }

  const boneBruiseM = raw.match(
    /\b(?:(knee|ankle|foot|shin|rib|shoulder|hip|wrist|hand|elbow|leg|thigh|heel)\s+)?bone\s+bruise\b|\bbone\s+bruise\s+in\s+(?:his|her|the)\s+(knee|ankle|foot|shin|rib|shoulder|hip|wrist|hand|elbow|leg|thigh|heel)\b/i
  );
  if (boneBruiseM && !isNegatedBefore(boneBruiseM.index)) {
    const part = boneBruiseM[1] || boneBruiseM[2] || '';
    if (areAnatomicalLabelsCompatible(existingInjuryType, part)) {
      return 'Bone Bruise';
    }
  }

  const ligSprainM = raw.match(/\b(mcl|lcl|pcl)\s+sprain\b/i);
  if (ligSprainM && !isNegatedBefore(ligSprainM.index) && areAnatomicalLabelsCompatible(existingInjuryType, 'knee')) {
    return `${ligSprainM[1].toUpperCase()} Sprain`;
  }

  const detailM = raw.match(
    /\b(?:(mild|minor|low[\s-]grade|grade\s*1|grade\s*2)\s+)?(?:(ankle|knee|hamstring|calf|groin|quad|oblique|shoulder|foot|turf\s+toe|back|hip|wrist|thumb|elbow|rib|neck|pec|pectoral|leg)\s+)?(sprain|strain|contusion|hyperextension|swelling)\b/i
  );
  if (detailM && !isNegatedBefore(detailM.index)) {
    const part = detailM[2] || '';
    const kind = formatDiagnosticStructureToken(detailM[3] || '');
    if (kind && areAnatomicalLabelsCompatible(existingInjuryType, part)) {
      return kind;
    }
  }

  return '';
}

const INJURY_DETAIL_SPECIFICITY = {
  'High-Ankle Sprain': 5,
  'MCL Sprain': 5,
  'LCL Sprain': 5,
  'PCL Sprain': 5,
  'Bone Bruise': 4,
  Hyperextension: 4,
  Sprain: 3,
  Strain: 3,
  Contusion: 3,
  Swelling: 1
};

export function mergePostGameInjuryDetail(existingInjuryType = '', detail = '') {
  const base = String(existingInjuryType || '').trim();
  const det = String(detail || '').trim();
  if (!det) return base || 'In-Game Injury';
  if (!base || /^In-Game Injury$/i.test(base)) return det;

  const baseLower = base.toLowerCase();
  const detLower = det.toLowerCase();
  if (baseLower === detLower || baseLower.includes(detLower)) return base;

  // "Ankle" + "High-Ankle Sprain" -> "High-Ankle Sprain" (avoid "Ankle · High-Ankle Sprain")
  if (/^high[\s-]ankle\s+sprain$/i.test(det) && /^(?:high[\s-])?ankle\b/i.test(base)) {
    return 'High-Ankle Sprain';
  }

  // Upgrade existing "BodyPart · Detail" only when new detail is strictly more specific
  // (e.g. "Knee · Swelling" -> "Knee · Bone Bruise", never regressing "Bone Bruise" -> "Swelling")
  const sepIdx = base.indexOf(' · ');
  if (sepIdx > 0) {
    const bodyPart = base.slice(0, sepIdx).trim();
    const curDetail = base.slice(sepIdx + 3).trim();
    const curRank = INJURY_DETAIL_SPECIFICITY[curDetail] || 2;
    const nextRank = INJURY_DETAIL_SPECIFICITY[det] || 2;
    if (nextRank > curRank) {
      return `${bodyPart} · ${det}`;
    }
    return base;
  }

  return `${base} · ${det}`;
}

/**
 * Extracts a concise, strictly consistent post-game MEDICAL OUTLOOK, IMAGING RESULT, or TIMELINE
 * from player-scoped beat prose (e.g., "MRI Negative • No ACL Tear", "X-Rays Negative • MRI Pending",
 * "Torn ACL • Season-Ending", "Out Multiple Weeks", "Week-to-Week", "Concussion Protocol",
 * "Awaiting MRI", "Further Evaluation", "Day-to-Day").
 *
 * Design contract:
 *  - NEVER repeats the injury name or body part alone (e.g. no redundant "Stinger", "Bone Bruise",
 *    "Sprain", or "Knee Sprain" pills — those factual diagnosis details enrich the injury subtitle
 *    via `extractPostGameInjuryDetail` + `mergePostGameInjuryDetail`).
 *  - Evaluates negations BEFORE positive tear/fracture patterns so "negative for an ACL tear"
 *    never misclassifies as a torn ACL.
 *  - Checks `Week-to-Week` as an amber warning (never overshadowed by a misleading green bone-bruise tag).
 */
export function extractPostGameDiagnosticUpdate(text = '', existingInjuryType = '') {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return null;

  const hasMriContext = /\bmri\b/i.test(raw);
  const hasXrayContext = /\bx-?rays?\b/i.test(raw);
  const hasExplicitMriPending =
    /\b(?:undergo(?:ing)?|scheduled\s+for|set\s+for|getting|will\s+(?:have|get|undergo)|await(?:s|ing)?|needs?|pending|slated\s+for)\s+(?:an?\s+)?mri\b|\bmri\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today|scheduled|pending)\b/i.test(
      raw
    ) &&
    !/\bmri\s+(?:was|came\s+back|results?\s+(?:were|are|showed)|showed|revealed|confirmed)\b/i.test(raw);
  const hasFurtherEvalPending =
    !hasExplicitMriPending &&
    /\b(?:further\s+(?:testing|evaluation|imaging|tests?)|undergo(?:es|ing)?\s+(?:further\s+)?evaluation|will\s+be\s+evaluated\s+(?:as\s+(?:the\s+)?week\s+goes|throughout\s+the\s+week|during\s+the\s+week|this\s+week|monday|tomorrow)|be\s+evaluated\s+(?:throughout|during)\s+the\s+week|evaluated\s+as\s+(?:the\s+)?week\s+goes)\b/i.test(
      raw
    );
  const hasMriPending = hasExplicitMriPending;

  // 1. NEGATED / RULED-OUT STRUCTURAL DAMAGE (CHECKED FIRST!)
  const negStructureMatch =
    raw.match(
      /\b(?:negative\s+for|no\s+sign\s+of|no|ruled\s+out|avoided|dodged|escaped|did\s+not\s+(?:suffer|tear)|didn['’]?t\s+(?:suffer|tear)|not\s+(?:a|an))\s+(?:an?\s+)?(?:torn\s+)?(acl|mcl|pcl|lcl|achilles|meniscus|labrum|pec|pectoral|patellar|ligament)\s*(?:tear|rupture|damage|injury)?\b/i
    ) ||
    raw.match(
      /\b(acl|mcl|pcl|lcl|achilles|meniscus|ligament)\s+(?:is|was|appears?|came\s+back|looked|remains?)\s+(?:intact|clean|negative|fine|structurally\s+sound)\b/i
    ) ||
    raw.match(
      /\b(?:did\s+not|didn['’]?t|does\s+not|doesn['’]?t)\s+(?:tear|rupture)\s+(?:his|her|the)?\s*(acl|mcl|pcl|lcl|achilles|meniscus|labrum|pec|pectoral)\b/i
    );

  if (negStructureMatch) {
    const struct = formatDiagnosticStructureToken(negStructureMatch[1]);
    const isBoneBruise = /\bbone\s+bruise\b/i.test(raw);
    const isDayToDay = /\bday[\s-]to[\s-]day\b/i.test(raw);
    const isMildSprain = /\b(?:mild|minor|low[\s-]grade|grade\s*1)\s+(?:sprain|strain)\b/i.test(raw);
    const prefix = hasMriContext ? 'MRI Negative' : 'Negative';
    const tail = isBoneBruise
      ? `No ${struct} Tear • Bone Bruise`
      : isMildSprain
        ? `No ${struct} Tear • Mild Sprain`
        : isDayToDay
          ? `No ${struct} Tear • Day-to-Day`
          : `No ${struct} Tear`;
    return {
      label: `${prefix} • ${tail}`,
      tone: 'positive',
      severityRank: 18,
      isDiagnostic: true,
      isNegativeResult: true
    };
  }

  const negFractureMatch =
    /\b(?:x-?rays?\s+(?:were|are|came\s+back)\s+(?:negative|clean|normal)|(?:negative\s+for|ruled\s+out|avoid(?:ed|s|ing)?|no\s+sign\s+of)\s+(?:a\s+|an\s+|any\s+)?(?:fracture|break|broken\s+bone)|no\s+(?:fracture|broken\s+bone|break)|not\s+(?:broken|fractured))\b/i.test(
      raw
    );
  if (negFractureMatch) {
    if (hasMriPending) {
      return {
        label: 'X-Rays Negative • MRI Pending',
        tone: 'warning',
        severityRank: 44,
        isDiagnostic: true,
        isNegativeResult: true
      };
    }
    return {
      label: hasXrayContext ? 'X-Rays Negative (No Fracture)' : 'Negative for Fracture',
      tone: 'positive',
      severityRank: 20,
      isDiagnostic: true,
      isNegativeResult: true
    };
  }

  const negStructuralGeneric =
    /\b(?:mri\s+(?:was|came\s+back|results?\s+(?:were|are))\s+(?:negative|clean|normal|good\s+news|encouraging)|negative\s+for\s+structural\s+damage|no\s+structural\s+damage|structurally\s+sound|no\s+(?:significant|major|serious)\s+(?:damage|tear|injury))\b/i.test(
      raw
    );
  if (negStructuralGeneric) {
    const extra = /\bday[\s-]to[\s-]day\b/i.test(raw) ? ' • Day-to-Day' : '';
    return {
      label: `${hasMriContext ? 'MRI Negative' : 'No Structural Damage'}${hasMriContext ? ' • No Structural Damage' : ''}${extra}`,
      tone: 'positive',
      severityRank: 19,
      isDiagnostic: true,
      isNegativeResult: true
    };
  }

  const clearedConcussion =
    hasClearedConcussionProtocolSignal(raw) ||
    (/\b(?:not\s+in\s+(?:the\s+)?(?:(?:nfl|league)(?:['’]?s)?\s+)?concussion\s+protocol|negative\s+for\s+(?:a\s+)?concussion|passed\s+(?:the\s+)?concussion\s+(?:test|evaluation))\b/i.test(
      raw
    ) &&
      !new RegExp(
        `\\b(?:not|${GD_NEG_CONTRACTION_SRC}|never|yet\\s+to|has\\s+not|have\\s+not|if|whether|unless|needs?\\s+to)\\b[^.;]{0,24}\\bpass(?:ed)?\\b`,
        'i'
      ).test(raw.replace(/[’‘]/g, "'")));
  if (clearedConcussion) {
    return {
      label: 'Cleared Concussion Protocol',
      tone: 'positive',
      severityRank: 15,
      isDiagnostic: true,
      isNegativeResult: true
    };
  }

  const avoidedMajor =
    /\b(?:avoided\s+(?:a\s+|an\s+)?(?:major|serious|significant|severe|season-ending|long-term)\s+injury|avoided\s+(?:a\s+)?tear|avoided\s+(?:injured\s+reserve|\bir\b)|avoided\s+surgery|(?:does|will|is)(?:n['’]?t|\s+not)\s+(?:expected\s+to\s+)?(?:need|require)\s+surgery|won['’]?t\s+(?:need|require)\s+surgery|dodged\s+a\s+bullet)\b/i.test(
      raw
    );
  if (avoidedMajor) {
    const tail = /\bday[\s-]to[\s-]day\b/i.test(raw)
      ? ' • Day-to-Day'
      : /\bweek[\s-]to[\s-]week\b/i.test(raw)
        ? ' • Week-to-Week'
        : '';
    return {
      label: `Avoided Major Injury${tail}`,
      tone: 'positive',
      severityRank: 22,
      isDiagnostic: true,
      isNegativeResult: true
    };
  }

  // 2. FEARED / SUSPECTED MAJOR TEAR (before confirmed tear so "feared torn ACL" stays accurate)
  const rawNorm = raw.replace(/[’‘]/g, "'");
  const fearedTearMatch =
    !/\b(?:no|without|not|alleviated|eased|eliminated|ruled\s+out|dispelled)\s+(?:any\s+|initial\s+)?fear(?:s|ing)?\b/i.test(
      rawNorm
    )
      ? rawNorm.match(
          /\b(?:fear(?:s|ed|ing)?|believed|suspected|initial\s+(?:fear|concern|diagnosis)\s+is)\s+(?:to\s+(?:have\s+)?|of\s+)?(?:a\s+|an\s+)?(?:torn|ruptured)?\s*(acl|achilles|mcl|pcl|meniscus|labrum|pec|pectoral|patellar)(?:\s+(?:tear|rupture|injury))?\b/i
        )
      : null;
  if (fearedTearMatch) {
    const struct = formatDiagnosticStructureToken(fearedTearMatch[1]);
    return {
      label: `Feared Torn ${struct}${hasMriPending ? ' • MRI Pending' : ''}`,
      tone: 'danger',
      severityRank: 86,
      isDiagnostic: true
    };
  }

  // 3. CONFIRMED SEVERE / SEASON-ENDING / SURGERY / IR / FRACTURE (sentence-scoped with historical/diagnostic guards)
  const diagSentences = rawNorm
    .split(/(?:(?<![0-9])[.!]+(?=\s|$)|(?<=\?)(?=\s|$)|\n+|;)/)
    .map(s => s.trim())
    .filter(Boolean);
  const NEG_OR_HIST_STRUCT_RE =
    /\b(?:negative\s+for|no\s+sign\s+of|no|not|without|avoid(?:s|ed|ing)?|ruled\s+out|rule\s+out|check(?:ed|ing)?\s+for|test(?:ed|ing)?\s+for|could\s+have|if|whether|unless|returning\s+from|recovering\s+from|rehab(?:bing|bed)?\s+from|back\s+from|last\s+(?:year|season)|202[0-5]|prior|previous|history\s+of)\b/i;

  let confirmedTearMatch = null;
  for (const ds of diagSentences) {
    if (/\?\s*$/.test(ds) || NEG_OR_HIST_STRUCT_RE.test(ds)) continue;
    const m =
      ds.match(
        /\b(?:torn|ruptured)\s+(acl|achilles|mcl|pcl|lcl|meniscus|labrum|pec|pectoral|biceps|triceps|patellar\s+tendon|quad\s+tendon)\b/i
      ) || ds.match(/\b(acl|achilles|mcl|pcl|meniscus|labrum|pec|pectoral)\s+(?:tear|rupture)\b/i);
    if (m) {
      confirmedTearMatch = m;
      break;
    }
  }
  const seasonEndingMatch = hasAffirmativeSeasonEndingPhrase(
    raw,
    /\b(?:season[\s-]ending|out\s+for\s+the\s+(?:rest\s+of\s+the\s+)?(?:season|year)|miss\s+the\s+(?:rest|remainder)\s+of\s+the\s+(?:season|year)|done\s+for\s+the\s+(?:season|year))\b/i
  );
  if (confirmedTearMatch) {
    const struct = formatDiagnosticStructureToken(confirmedTearMatch[1]);
    return {
      label: seasonEndingMatch || /^(?:ACL|Achilles)$/i.test(struct) ? `Torn ${struct} • Season-Ending` : `Torn ${struct}`,
      tone: 'danger',
      severityRank: 96,
      isDiagnostic: true
    };
  }
  if (seasonEndingMatch) {
    return {
      label: 'Season-Ending Injury',
      tone: 'danger',
      severityRank: 95,
      isDiagnostic: true
    };
  }

  const placedOnIr =
    /\b(?:placed\s+on|heading\s+to|headed\s+to|expected\s+to\s+(?:go\s+on|land\s+on)|candidate\s+for)\s+(?:injured\s+reserve|\bir\b)\b/i.test(
      rawNorm
    ) &&
    !new RegExp(
      `\\b(?:not|${GD_NEG_CONTRACTION_SRC}|never|unlikely\\s+to\\s+be|no\\s+plans\\s+to|not\\s+expected\\s+to|not\\s+a\\s+candidate|avoid(?:s|ed|ing)?|could|might|may|if|whether|unless)\\b[^.;]{0,38}\\b(?:be\\s+placed\\s+on|go\\s+on|land\\s+on|heading\\s+to|headed\\s+to|candidate\\s+for)\\s+(?:injured\\s+reserve|\\bir\\b)`,
      'i'
    ).test(rawNorm);
  const requiresSurgery =
    /\b(?:requires?|needs?|undergo(?:ing)?|scheduled\s+for|will\s+(?:have|need|undergo))\s+surgery\b/i.test(rawNorm) &&
    !new RegExp(
      `\\b(?:not|${GD_NEG_CONTRACTION_SRC}|never|could|might|may|would|unlikely\\s+to|not\\s+expected\\s+to|doubtful\\s+to|if\\s+(?:he|they)|whether\\s+(?:he|they)|unless\\s+(?:he|they)|avoid(?:ed|s|ing)?|no\\s+need\\s+for)\\b[^.;]{0,40}\\bsurgery\\b`,
      'i'
    ).test(rawNorm);
  if (placedOnIr || requiresSurgery) {
    return {
      label: placedOnIr && requiresSurgery ? 'Surgery • Headed to IR' : placedOnIr ? 'Headed to IR' : 'Surgery Required',
      tone: 'danger',
      severityRank: 90,
      isDiagnostic: true
    };
  }

  const confirmedFracture = diagSentences.some(
    ds =>
      !/\?\s*$/.test(ds) &&
      !NEG_OR_HIST_STRUCT_RE.test(ds) &&
      /\b(?:fractured?|broken\s+(?:leg|ankle|foot|fibula|tibia|collarbone|clavicle|forearm|wrist|hand|thumb|finger|rib|ribs|jaw|arm)|dislocated\s+(?:shoulder|elbow|ankle|hip|finger|thumb|wrist)|suffered\s+(?:a\s+|an\s+)?(?:fracture|break|dislocation))\b/i.test(
        ds
      )
  );
  if (confirmedFracture) {
    const isDisloc = /\bdislocat/i.test(raw);
    return {
      label: isDisloc ? 'Dislocation Confirmed' : 'Fracture Confirmed',
      tone: 'danger',
      severityRank: 88,
      isDiagnostic: true
    };
  }

  const multiWeekMatch = rawNorm.match(
    /\b(?:out|miss|sidelined)(?:\s+for)?\s+(?:at\s+least\s+)?(multiple|several|[2-9]|two|three|four|five|six)(?:[\s-]to[\s-](?:[3-9]|three|four|five|six|eight))?\s+weeks\b/i
  );
  const multiWeekNegated =
    multiWeekMatch &&
    new RegExp(
      `\\b(?:not|${GD_NEG_CONTRACTION_SRC}|unlikely\\s+to|avoid(?:ed|s|ing)?|if\\s+(?:he|they)|whether\\s+(?:he|they))\\s+(?:expected\\s+to\\s+)?(?:be\\s+)?(?:out|miss|sidelined)\\b`,
      'i'
    ).test(rawNorm.slice(Math.max(0, (multiWeekMatch.index || 0) - 42), (multiWeekMatch.index || 0) + multiWeekMatch[0].length));
  if (multiWeekMatch && !multiWeekNegated) {
    return {
      label: 'Out Multiple Weeks',
      tone: 'danger',
      severityRank: 80,
      isDiagnostic: true
    };
  }

  // 4. PROTOCOL, TIMELINE & PENDING IMAGING / EVALUATION
  //    (Factual injury specifics like Bone Bruise / Sprain / Strain / Swelling / Stinger live on
  //     the player's injury subtitle via `extractPostGameInjuryDetail`, NEVER duplicated in this pill!)
  if (
    /\b(?:in|entered|placed\s+in|remains\s+in)\s+(?:the\s+)?(?:(?:nfl|league)(?:'s)?\s+)?concussion\s+protocol\b|\bdiagnosed\s+with\s+(?:a\s+)?concussion\b|\bsuffered\s+(?:a\s+)?concussion\b/i.test(
      rawNorm
    ) &&
    !new RegExp(
      `\\b(?:not|${GD_NEG_CONTRACTION_SRC}|never|no\\s+longer)\\s+(?:in\\s+(?:the\\s+)?(?:(?:nfl|league)(?:'s)?\\s+)?concussion\\s+protocol|diagnosed\\s+with\\s+(?:a\\s+)?concussion|suffered\\s+(?:a\\s+)?concussion)\\b`,
      'i'
    ).test(rawNorm)
  ) {
    return {
      label: 'Concussion Protocol',
      tone: 'warning',
      severityRank: 66,
      isDiagnostic: true
    };
  }

  if (
    /\bweek[\s-]to[\s-]week\b/i.test(rawNorm) &&
    !new RegExp(`\\b(?:not|${GD_NEG_CONTRACTION_SRC}|no\\s+longer|never)\\s+(?:considered\\s+)?week[\\s-]to[\\s-]week\\b`, 'i').test(
      rawNorm
    )
  ) {
    return {
      label: 'Week-to-Week',
      tone: 'warning',
      severityRank: 60,
      isDiagnostic: true
    };
  }

  if (hasExplicitMriPending) {
    return {
      label: 'Awaiting MRI',
      tone: 'warning',
      severityRank: 52,
      isDiagnostic: true
    };
  }

  if (hasFurtherEvalPending) {
    return {
      label: 'Further Evaluation',
      tone: 'warning',
      severityRank: 46,
      isDiagnostic: true
    };
  }

  if (
    /\b(?:day[\s-]to[\s-]day|expected\s+to\s+be\s+fine|should\s+be\s+fine|optimistic\s+(?:he['’]?ll|he\s+will|about)|expected\s+to\s+play\s+(?:next\s+week|week\s*\d+)|good\s+chance\s+to\s+play\s+(?:next\s+week|week\s*\d+))\b/i.test(
      rawNorm
    ) &&
    !new RegExp(
      `\\b(?:not|${GD_NEG_CONTRACTION_SRC}|no\\s+longer|less|hardly|unlikely|if|whether)\\s+(?:considered\\s+)?(?:day[\\s-]to[\\s-]day|optimistic|expected\\s+to\\s+(?:be\\s+fine|play)|should\\s+be\\s+fine|a\\s+good\\s+chance)\\b`,
      'i'
    ).test(rawNorm)
  ) {
    return {
      label: /\bday[\s-]to[\s-]day\b/i.test(rawNorm) ? 'Day-to-Day' : 'Optimistic Outlook',
      tone: 'positive',
      severityRank: 26,
      isDiagnostic: true
    };
  }

  return null;
}

function cleanPostGameSummaryText(raw = '', maxLen = 175) {
  let clean = String(raw || '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/^\s*[-•*]\s+/, '')
    .replace(/\s+/g, ' ')
    .replace(/[,;:\-–—]+\s*$/, '')
    .trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\-–—]+\s*$/, '').trim()}…`;
}

function extractPostGameSourceMeta(item = {}, fallbackLabel = 'Beat Wire') {
  const sourceName =
    String(item?.reporterName || item?.author || item?.outletName || fallbackLabel || 'Beat Wire').trim();
  const sourceHandle = String(item?.authorHandle || '').trim();
  const sourceUrl = String(item?.url || item?.sourceUrl || '').trim();
  return { sourceName, sourceHandle, sourceUrl };
}

export const POST_GAME_SNAPSHOT_VERSION = 8;

// Mask football game-clock ("with :08 left in the first half", "2:15 left in the 3rd quarter",
// "two timeouts left in the first half") and directional play-by-play ("rolled left in the 1st quarter",
// "wide left in the 4th quarter", "to the left in the first half") idioms so "left in the <period>"
// NEVER false-matches as a player exiting with an injury.
const GAME_CLOCK_OR_NON_EXIT_LEFT_RE =
  /(?:(?:\d{0,2}:\d{2})|\b(?:time|seconds?|secs?|minutes?|mins?|ticks?|timeouts?|challenges?|plays?|snaps?|downs?|drives?|possessions?|yards?|games?|weeks?|nothing|little|much|anything|anyone|nobody|no\s+one)|(?:\b(?:with|only|just|under|over|still|about|nearly|less\s+than|more\s+than)\s+(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten))|\b(?:to\s+the|on\s+the|at\s+the|from\s+the|down\s+the|up\s+the|ran|runs|running|went|goes|going|rolled|rolls|rolling|scrambled|scrambling|cut|cuts|cutting|wide|far|shifted|shifting|lined\s+up|threw|throws|throwing|passed|passes|passing|targeted|targeting|bootleg(?:ged|ging)?|swept|sweeping|pitched|pitching|rushed|rushing|blocked|blocking))\s+left\s+in\s+(?:the\s+)?(?:(?:1st|2nd|3rd|4th|first|second|third|fourth|final|opening|closing)\s+)?(?:quarter|half|game|period|ot|overtime|regulation|q[1-4])\b/gi;

const BARE_LEFT_IN_PERIOD_RE =
  /\bleft\s+in\s+the\s+(?:1st|2nd|3rd|4th|first|second|third|fourth)\s+(?:quarter|half)\b/i;

const POSTGAME_ORIGIN_RE =
  /\b(?:suffered\s+(?:a|an|his|her)\s+(?:[a-z0-9 -]{0,24}\s+)?(?:injur\w*|sprain|strain|tear|fracture|concussion|stinger|bruise|spasm|contusion|dislocation|issue)|sustained\s+(?:a|an|his|her)\s+(?:[a-z0-9 -]{0,24}\s+)?(?:injur\w*|sprain|strain|tear|fracture|concussion|stinger|bruise|spasm|contusion|dislocation)|(?:injured|hurt|tweaked|aggravated|re-?aggravated)\s+(?:his|her)\s+[a-z0-9 -]{2,24}|(?:exited|left)\s+(?:sunday|monday|thursday|saturday|tonight|yesterday|the)['’]?s?\s*(?:game|win|loss|contest|matchup)\s+(?:early\s+)?(?:with|due\s+to)|exited\s+in\s+the\s+(?:1st|2nd|3rd|4th|first|second|third|fourth)\s+(?:quarter|half)|(?:exited|left)\s+(?:the\s+|sunday['’]?s\s+|monday['’]?s\s+|thursday['’]?s\s+|saturday['’]?s\s+|today['’]?s\s+|tonight['’]?s\s+)?(?:game|contest|matchup|field)\s+in\s+the\s+(?:1st|2nd|3rd|4th|first|second|third|fourth)\s+(?:quarter|half)|left\s+in\s+the\s+(?:1st|2nd|3rd|4th|first|second|third|fourth)\s+(?:quarter|half)\s+(?:with|due\s+to|after\s+(?:sustaining|suffering|injuring|hurting|tweaking|getting\s+(?:hurt|injured|rolled))|and\s+(?:did(?:n['’]?t|\s+not)\s+return|will\s+not\s+return|won['’]?t\s+return|was\s+ruled\s+out|headed|went))|questionable\s+to\s+return|doubtful\s+to\s+return|did(?:n['’]?t|\s+not)\s+return|will\s+not\s+return|won['’]?t\s+return|ruled\s+out\s+for\s+the\s+(?:rest|remainder)|carted\s+off|blue\s+medical\s+tent|medical\s+tent|concussion\s+protocol|evaluated\s+for\s+(?:a|an)\s+(?:concussion|head\s+injury)|underwent\s+(?:an?\s+)?(?:mri|x-?ray)|scheduled\s+for\s+(?:an?\s+)?(?:mri|x-?ray)|mri\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|today|results?|was|came\s+back|showed|revealed|confirmed)|x-?rays?\s+(?:were|came\s+back|showed|negative|positive)|post-?game\s+injury|undergo(?:es|ing)?\s+further\s+evaluation|slow\s+to\s+get\s+up)\b/i;

export function matchesPostGameOriginCue(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return false;
  const masked = raw.replace(GAME_CLOCK_OR_NON_EXIT_LEFT_RE, ' ');
  if (POSTGAME_ORIGIN_RE.test(masked)) return true;
  if (BARE_LEFT_IN_PERIOD_RE.test(masked) && Boolean(extractMedicalBodyPartFromClause(masked))) {
    return true;
  }
  return false;
}

const GENERIC_ROUNDUP_OR_NON_INJURY_HEADLINE_RE =
  /\b(?:updates?\s+[A-Z][\w'. -]{3,40}\band\s+others|addresses\s+[A-Z][\w'. -]{3,40}\bothers|notebook\s*:|morning\s+report\s*:|best\s+plays\s+from|grades\s+for\b|react\s+to\b|film\s+study\s*:|postgame\s+scuffle|trash\s+talk|vulgar\s+comments|chirping|started\s+this\s+past\s+(?:sunday|monday|thursday|saturday)|greatest\s+gadget\s+player|sparks\s+the\s+offense|comeback\s+win|victory\s+monday)\b/i;

function isGenericRoundupWithoutMedicalDetail(text = '', extractedBody = '', diag = null) {
  if (extractedBody || diag?.isDiagnostic) return false;
  return GENERIC_ROUNDUP_OR_NON_INJURY_HEADLINE_RE.test(String(text || ''));
}

const POSTGAME_RETURNED_RE =
  /\b(?:returned\s+to\s+(?:the|sunday['’]?s|monday['’]?s|thursday['’]?s|saturday['’]?s|tonight['’]?s|yesterday['’]?s)?\s*(?:game|action|contest|matchup|field)|came\s+back\s+in(?:to)?\s+the\s+game|re-?entered\s+the\s+game|was\s+able\s+to\s+return|able\s+to\s+return|returned\s+in\s+the\s+(?:1st|2nd|3rd|4th|first|second|third|fourth)|but\s+returned\b|and\s+returned\b|finished\s+the\s+game|played\s+through\s+(?:the|it|an?)\b|stayed\s+in\s+the\s+game)\b/i;

const POSTGAME_DID_NOT_RETURN_RE =
  /\b(?:did(?:n['’]?t|\s+not)\s+return|never\s+returned|unable\s+to\s+return|could(?:n['’]?t|\s+not)\s+return|will\s+not\s+return|won['’]?t\s+return|ruled\s+out\s+for\s+the\s+(?:rest|remainder|game)|out\s+for\s+the\s+(?:rest|remainder)\s+of\s+the\s+game|done\s+for\s+the\s+(?:day|night|game|season|year)|carted\s+off|out\s+for\s+the\s+(?:season|year)|season[\s-]ending|exited\s+early|forced\s+out\s+of\s+(?:sunday|monday|thursday|saturday|yesterday|tonight|the))\b/i;

/**
 * Builds the 24-hour Post-Game Injury Report model for ANY of the 32 NFL clubs.
 * Combines:
 *   1. Persisted live in-game injury snapshot captured during Q1–Q4 (survives tweet aging)
 *   2. Chronological live & post-game wire items (`[kickoff - 2m, min(nowMs, Final + 24h)]`)
 *   3. Official ESPN/AP completed-game recap `inGameInjuryNotes`
 *   4. Practice-report rows explicitly flagged `sustainedInLastGame`
 * Continuously applies newest post-game / next-morning diagnostic & prognosis findings.
 */
export function buildPostGameInjuryReportModel({
  windowState = null,
  teamAbbr = 'SF',
  teamName = 'San Francisco 49ers',
  rosterPlayers = [],
  newsItems = [],
  recap = null,
  practiceReport = [],
  persistedSnapshot = null,
  pregameInactiveKeys = null,
  dnpPlayerIds = null,
  playedPlayerIds = null,
  nowMs = Date.now()
} = {}) {
  if (!windowState?.isActive) {
    return {
      isActive: false,
      entries: [],
      totalCount: 0,
      didNotReturnCount: 0,
      returnedCount: 0,
      postGameReportedCount: 0,
      updatedPostGameCount: 0,
      lastUpdatedAt: null
    };
  }

  const ts = Number.isFinite(nowMs) ? nowMs : Date.now();
  const kickoffMs = Number(windowState.kickoffMs);
  const completedAtMs = Number(windowState.completedAtMs);
  const expiresAtMs = Number(windowState.expiresAtMs);

  const rosterByKey = new Map();
  const rosterById = new Map();
  const preExistingIrKeys = new Set();
  for (const p of rosterPlayers || []) {
    const cleanName = sanitizePlayerDisplayName(p?.name || p?.fullName || p?.displayName || '');
    const k = normalizeLookupName(cleanName);
    if (!k || !cleanName) continue;
    const pid = p.id || p.playerId ? String(p.id || p.playerId) : '';
    const entry = {
      key: k,
      playerId: pid,
      name: cleanName,
      position: p.position || 'ATH',
      jersey: p.jersey ?? null,
      unit: classifyRosterUnit(p.position, p.unit),
      headshotUrl: p.headshotUrl || '',
      espnUrl: p.espnUrl || '',
      isStarter: Boolean(p.isStarter || (p.primarySnapPct ?? p.snapPct ?? 0) >= 55),
      snapPct: p.primarySnapPct ?? p.snapPct ?? null,
      rosterBucket: p.rosterBucket || 'active'
    };
    if (!rosterByKey.has(k)) rosterByKey.set(k, entry);
    if (pid && !rosterById.has(pid)) rosterById.set(pid, entry);
    if (p.rosterBucket === 'ir' || p.rosterBucket === 'pup' || p.rosterBucket === 'nfi') {
      preExistingIrKeys.add(k);
    }
  }

  const playedIdSet = new Set(Array.isArray(playedPlayerIds) ? playedPlayerIds.map(String) : []);
  const dnpIdSet = new Set(Array.isArray(dnpPlayerIds) ? dnpPlayerIds.map(String) : []);
  const inactiveKeySet = new Set(
    pregameInactiveKeys instanceof Set
      ? [...pregameInactiveKeys]
      : Array.isArray(pregameInactiveKeys)
        ? pregameInactiveKeys.map(k => normalizeLookupName(k))
        : []
  );
  if (
    persistedSnapshot &&
    Array.isArray(persistedSnapshot.pregameInactiveKeys) &&
    ((windowState.gameId && String(persistedSnapshot.gameId || '') === String(windowState.gameId)) ||
      (windowState.week && Number(persistedSnapshot.week) === Number(windowState.week)))
  ) {
    for (const k of persistedSnapshot.pregameInactiveKeys) {
      if (k) inactiveKeySet.add(String(k));
    }
  }
  for (const dnpId of dnpIdSet) {
    const rp = rosterById.get(dnpId);
    if (rp && !playedIdSet.has(dnpId)) {
      inactiveKeySet.add(rp.key);
    }
  }
  // Also exclude players who missed the just-completed game (pre-game Out / Inactive, NOT injured in-game)
  // even on cold boots where `persistedSnapshot.pregameInactiveKeys` was not captured before kickoff.
  const missedPriorGameProseRe =
    /\b(?:missed\s+(?:prior|the\s+(?:last|past))\s+game|missed\s+\d+\s+consecutive\s+games|ruled\s+out\s+(?:two|three|a\s+few|\d+)\s+days\s+in\s+advance|missing\s+(?:his|a)\s+(?:first|second|third|fourth|fifth|\d+(?:st|nd|rd|th))\s+(?:game|contest)|was\s+ruled\s+out\s+for\s+(?:sunday|monday|thursday|saturday)|did\s+not\s+play\s+(?:sunday|monday|thursday|saturday)|sat\s+out\s+(?:sunday|monday|thursday|saturday))\b/i;
  for (const row of practiceReport || []) {
    if (!row || row.sustainedInLastGame) continue;
    const k = normalizeLookupName(row.name || '');
    if (!k) continue;
    const rp = rosterByKey.get(k);
    if (rp?.playerId && playedIdSet.has(rp.playerId)) continue;
    const factStr = Array.isArray(row.factors) ? row.factors.join(' ') : '';
    const noteStr = `${factStr} ${row.beatComment || ''}`;
    if (missedPriorGameProseRe.test(noteStr)) {
      inactiveKeySet.add(k);
    }
  }

  const isExcludedPregameNonParticipant = k => {
    const rp = rosterByKey.get(k);
    if (rp?.playerId && playedIdSet.has(rp.playerId)) return false;
    if (inactiveKeySet.has(k)) return true;
    return false;
  };

  const entriesByKey = new Map();
  const ensureEntry = (k, fallbackMeta = {}) => {
    let rec = entriesByKey.get(k);
    if (rec) return rec;
    const rp = rosterByKey.get(k) || {};
    rec = {
      key: k,
      playerId: rp.playerId || fallbackMeta.playerId || '',
      name: rp.name || sanitizePlayerDisplayName(fallbackMeta.name || ''),
      position: rp.position || fallbackMeta.position || 'ATH',
      jersey: rp.jersey ?? fallbackMeta.jersey ?? null,
      unit: rp.unit || classifyRosterUnit(rp.position || fallbackMeta.position || '', ''),
      headshotUrl: rp.headshotUrl || fallbackMeta.headshotUrl || '',
      espnUrl: rp.espnUrl || fallbackMeta.espnUrl || '',
      isStarter: Boolean(rp.isStarter || fallbackMeta.isStarter),
      snapPct: rp.snapPct ?? fallbackMeta.snapPct ?? null,
      injuryType: fallbackMeta.injuryType && !isNonMedicalScratchReason(fallbackMeta.injuryType) ? fallbackMeta.injuryType : '',
      returnOutcome: fallbackMeta.returnOutcome || 'postgame_reported',
      _returnOutcomeConfidence: fallbackMeta._returnOutcomeConfidence || 0,
      diagnosticLabel: fallbackMeta.diagnosticLabel || '',
      diagnosticTone: fallbackMeta.diagnosticTone || 'neutral',
      _diagnosticPubMs: fallbackMeta._diagnosticPubMs || 0,
      _diagnosticRank: fallbackMeta._diagnosticRank || 0,
      hasPostGameUpdate: Boolean(fallbackMeta.hasPostGameUpdate),
      latestSummary: fallbackMeta.latestSummary || '',
      latestUpdatedAt: fallbackMeta.latestUpdatedAt || null,
      latestUpdatedMs: Number(fallbackMeta.latestUpdatedMs || 0),
      latestSourceName: fallbackMeta.latestSourceName || '',
      latestSourceHandle: fallbackMeta.latestSourceHandle || '',
      latestSourceUrl: fallbackMeta.latestSourceUrl || '',
      updates: Array.isArray(fallbackMeta.updates) ? [...fallbackMeta.updates] : []
    };
    entriesByKey.set(k, rec);
    return rec;
  };

  const applyReturnOutcome = (rec, nextOutcome, confidence = 1) => {
    if (!rec || !nextOutcome) return;
    // Allow higher confidence or explicit post-game clarification; confirmed 'returned' vs 'did_not_return'
    if (confidence >= (rec._returnOutcomeConfidence || 0)) {
      rec.returnOutcome = nextOutcome;
      rec._returnOutcomeConfidence = confidence;
    }
  };

  const appendPlayerUpdate = (rec, updateObj) => {
    if (!rec || !updateObj?.text) return;
    const cleanTxt = cleanPostGameSummaryText(updateObj.text, 200);
    if (!cleanTxt) return;
    const pubMs = Number(updateObj.pubMs || 0);
    const normLead = cleanTxt.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 72);
    const dupIdx = rec.updates.findIndex(u => {
      if (updateObj.sourceUrl && u.sourceUrl && u.sourceUrl === updateObj.sourceUrl) return true;
      const uNorm = String(u.text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 72);
      if (uNorm === normLead) return true;
      if (
        updateObj.diagnosticLabel &&
        u.diagnosticLabel === updateObj.diagnosticLabel &&
        Math.abs((u.pubMs || 0) - pubMs) <= 10 * 60_000 &&
        u.sourceName === updateObj.sourceName
      ) {
        return true;
      }
      return false;
    });
    const entry = {
      text: cleanTxt,
      diagnosticLabel: updateObj.diagnosticLabel || '',
      diagnosticTone: updateObj.diagnosticTone || 'neutral',
      publishedAt: pubMs > 0 ? new Date(pubMs).toISOString() : updateObj.publishedAt || null,
      pubMs,
      sourceName: updateObj.sourceName || '',
      sourceHandle: updateObj.sourceHandle || '',
      sourceUrl: updateObj.sourceUrl || '',
      isPostGame: Boolean(updateObj.isPostGame || (pubMs > 0 && pubMs >= completedAtMs - 10 * 60_000))
    };
    if (dupIdx >= 0) {
      // Keep the richer version (with diagnostic label or direct URL)
      const prev = rec.updates[dupIdx];
      const isTighterScopedSameItem =
        Math.abs(entry.pubMs - prev.pubMs) <= 60_000 &&
        entry.text.length >= 20 &&
        prev.text.length > entry.text.length + 25 &&
        prev.text.toLowerCase().includes(entry.text.toLowerCase().slice(0, 24));
      if (
        (!prev.diagnosticLabel && entry.diagnosticLabel) ||
        (!prev.sourceUrl && entry.sourceUrl) ||
        isTighterScopedSameItem ||
        entry.pubMs > prev.pubMs
      ) {
        rec.updates[dupIdx] = { ...prev, ...entry };
      }
    } else {
      rec.updates.push(entry);
    }

    if (entry.isPostGame && (entry.diagnosticLabel || pubMs >= completedAtMs)) {
      rec.hasPostGameUpdate = true;
    }

    if (entry.diagnosticLabel) {
      // Prefer chronologically newest diagnostic update (e.g. next-morning "MRI Negative • No ACL Tear"
      // MUST supersede Sunday night "Awaiting MRI" or "Feared Torn ACL"!).
      // Within the same tweet/minute, never let a vague "Further Evaluation" overwrite a specific diagnosis (e.g. "Bone Bruise").
      const isVagueEval = /^Further Evaluation$/i.test(entry.diagnosticLabel);
      const prevIsSpecific = Boolean(rec.diagnosticLabel && !/^(?:Further Evaluation|Awaiting MRI)$/i.test(rec.diagnosticLabel));
      const sameTweetWindow = Math.abs(pubMs - (rec._diagnosticPubMs || 0)) <= 60_000;
      const newerDiagnostic =
        !rec.diagnosticLabel ||
        (sameTweetWindow
          ? !(isVagueEval && prevIsSpecific)
          : pubMs > (rec._diagnosticPubMs || 0) + 60_000);
      if (newerDiagnostic) {
        rec.diagnosticLabel = entry.diagnosticLabel;
        rec.diagnosticTone = entry.diagnosticTone;
        rec._diagnosticPubMs = Math.max(pubMs, rec._diagnosticPubMs || 0);
        rec._diagnosticRank = updateObj.severityRank || 0;
      }
    }

    if (pubMs >= (rec.latestUpdatedMs || 0) || !rec.latestSummary) {
      rec.latestUpdatedMs = Math.max(pubMs, rec.latestUpdatedMs || 0);
      rec.latestUpdatedAt = entry.publishedAt || rec.latestUpdatedAt;
      rec.latestSummary = cleanTxt;
      if (entry.sourceName) rec.latestSourceName = entry.sourceName;
      if (entry.sourceHandle) rec.latestSourceHandle = entry.sourceHandle;
      if (entry.sourceUrl) rec.latestSourceUrl = entry.sourceUrl;
    }
  };

  // 1. Seed from persisted same-game v2 snapshot (reject legacy v1 snapshots so self-healing rebuilds cleanly)
  const snapshotMatchesGame =
    persistedSnapshot &&
    Number(persistedSnapshot.snapshotVersion || 0) >= POST_GAME_SNAPSHOT_VERSION &&
    Array.isArray(persistedSnapshot.entries) &&
    ((windowState.gameId && String(persistedSnapshot.gameId || '') === String(windowState.gameId)) ||
      (windowState.week && Number(persistedSnapshot.week) === Number(windowState.week)));
  if (snapshotMatchesGame) {
    for (const se of persistedSnapshot.entries) {
      const k = normalizeLookupName(se?.name || se?.key || '');
      if (!k || isExcludedPregameNonParticipant(k)) continue;
      if (
        se?.latestSummary &&
        isRetrospectivePriorWeekOrPregameClearedBlurb(se.latestSummary, {
          currentWeek: windowState.week,
          teamAbbr,
          oppAbbr: windowState.oppAbbr || '',
          oppName: windowState.oppName || ''
        })
      ) {
        continue;
      }
      const rec = ensureEntry(k, {
        ...se,
        _returnOutcomeConfidence: se.returnOutcome === 'returned' || se.returnOutcome === 'did_not_return' ? 2 : 1
      });
      if (se.injuryType && !isNonMedicalScratchReason(se.injuryType)) {
        rec.injuryType = se.injuryType;
      }
      if (se.latestSummary) {
        const diag = extractPostGameDiagnosticUpdate(se.latestSummary, rec.injuryType);
        appendPlayerUpdate(rec, {
          text: se.latestSummary,
          diagnosticLabel: se.diagnosticLabel || diag?.label || '',
          diagnosticTone: se.diagnosticTone || diag?.tone || 'neutral',
          severityRank: diag?.severityRank || 0,
          pubMs: Number(se.latestUpdatedMs || (se.latestUpdatedAt ? Date.parse(se.latestUpdatedAt) : 0)) || completedAtMs,
          sourceName: se.latestSourceName || '',
          sourceHandle: se.latestSourceHandle || '',
          sourceUrl: se.latestSourceUrl || '',
          isPostGame: Boolean(se.hasPostGameUpdate)
        });
      }
    }
  }

  // 2. Run chronological in-game signal extractor across [kickoff - 2m, Final + 90m]
  const activePool = [...rosterByKey.values()];
  const matchers = buildCandidateMatchers(activePool);
  const inGameSignals = extractLiveInGameInjurySignals(
    newsItems,
    activePool,
    {
      isActive: true,
      hasKickoffStarted: true,
      week: windowState.week || null,
      teamAbbr,
      oppAbbr: windowState.oppAbbr || '',
      oppName: windowState.oppName || '',
      kickoffMs,
      safetyEndMs: Math.min(ts, completedAtMs + 90 * 60_000),
      isExplicitLive: true
    },
    inactiveKeySet
  );

  const allRosterPlayerNames = matchers.map(m => m.name).filter(Boolean);
  for (const sig of inGameSignals.list || []) {
    if (!sig?.key || isExcludedPregameNonParticipant(sig.key)) continue;
    const outcome = sig.state === 'returned' ? 'returned' : 'did_not_return';
    const rec = ensureEntry(sig.key, {
      name: sig.name,
      position: sig.position,
      jersey: sig.jersey,
      injuryType: sig.injuryType
    });
    if (sig.injuryType && sig.injuryType !== 'In-Game Injury') {
      rec.injuryType = sig.injuryType;
    } else if (!rec.injuryType) {
      rec.injuryType = sig.injuryType || 'In-Game Injury';
    }
    applyReturnOutcome(rec, outcome, sig.state === 'out' || sig.state === 'returned' ? 3 : 2);
    const src = extractPostGameSourceMeta(sig.latestItem || {}, `${teamName} Beat`);
    const scopedSigSummary = sig.latestSummary
      ? scopeBeatTextToPlayer(sig.latestSummary, rec.name, allRosterPlayerNames) || sig.latestSummary
      : '';
    const sigDetail = extractPostGameInjuryDetail(scopedSigSummary, rec.injuryType);
    if (sigDetail) {
      rec.injuryType = mergePostGameInjuryDetail(rec.injuryType, sigDetail);
    }
    const diag = extractPostGameDiagnosticUpdate(scopedSigSummary, rec.injuryType);
    appendPlayerUpdate(rec, {
      text: scopedSigSummary || `${rec.name} (${rec.injuryType}) — ${sig.status}`,
      diagnosticLabel: diag?.label || '',
      diagnosticTone: diag?.tone || 'neutral',
      severityRank: diag?.severityRank || 0,
      pubMs: sig.pubMs || completedAtMs,
      sourceName: src.sourceName,
      sourceHandle: src.sourceHandle,
      sourceUrl: src.sourceUrl,
      isPostGame: (sig.pubMs || 0) >= completedAtMs - 5 * 60_000
    });
  }

  // 3. Parse Official ESPN/AP Completed-Game Recap `inGameInjuryNotes` (catches injuries even on cold boot!)
  const recapMatches =
    recap &&
    recap.inGameInjuryNotes &&
    ((windowState.gameId && String(recap.gameId || '') === String(windowState.gameId)) ||
      (windowState.week && Number(recap.week) === Number(windowState.week)));
  if (recapMatches && matchers.length > 0) {
    const recapClauses = splitTextIntoInjuryClauses(recap.inGameInjuryNotes);
    let activeRecapSubjects = [];
    const seenInRecapByKey = new Map();
    for (const clause of recapClauses) {
      const mentioned = matchers.filter(pm => {
        if (isExcludedPregameNonParticipant(pm.key)) return false;
        if (doesClauseMentionPlayer(pm, clause, { allowUniqueSurname: true })) return true;
        if (seenInRecapByKey.has(pm.key) && pm.anySurnameRegex && pm.anySurnameRegex.test(clause)) return true;
        return false;
      });
      for (const pm of mentioned) {
        if (pm.regex.test(clause)) seenInRecapByKey.set(pm.key, pm);
      }
      if (mentioned.length > 0) activeRecapSubjects = mentioned;
      const targets =
        mentioned.length > 0
          ? mentioned
          : !clauseStartsWithDifferentPlayerSurname(clause, activeRecapSubjects, matchers)
            ? activeRecapSubjects
            : [];
      if (targets.length === 0) continue;

      const clauseDidReturn = POSTGAME_RETURNED_RE.test(clause) && !POSTGAME_DID_NOT_RETURN_RE.test(clause);
      const clauseDidNotReturn = POSTGAME_DID_NOT_RETURN_RE.test(clause);

      for (const pm of targets) {
        if (preExistingIrKeys.has(pm.key) && !playedIdSet.has(rosterByKey.get(pm.key)?.playerId || '')) continue;
        const playerSpan = scopeClauseSpanForPlayer(clause, pm, targets, { allowAnySurname: true });
        const didReturn =
          (POSTGAME_RETURNED_RE.test(playerSpan) && !POSTGAME_DID_NOT_RETURN_RE.test(playerSpan)) ||
          (targets.length === 1 && clauseDidReturn);
        const didNotReturn =
          POSTGAME_DID_NOT_RETURN_RE.test(playerSpan) || (targets.length === 1 && clauseDidNotReturn);
        const injPart = extractMedicalBodyPartFromClause(playerSpan) || (targets.length === 1 ? extractMedicalBodyPartFromClause(clause) : '');
        const hasInjContext = Boolean(injPart) || matchesPostGameOriginCue(playerSpan) || didReturn || didNotReturn;
        if (!hasInjContext) continue;

        const diag = extractPostGameDiagnosticUpdate(playerSpan, injPart);
        const rec = ensureEntry(pm.key, { name: pm.name, position: pm.position, jersey: pm.jersey });
        if (injPart && (!rec.injuryType || rec.injuryType === 'In-Game Injury')) {
          rec.injuryType = injPart;
        }
        if (didNotReturn) applyReturnOutcome(rec, 'did_not_return', 3);
        else if (didReturn) applyReturnOutcome(rec, 'returned', 3);
        appendPlayerUpdate(rec, {
          text: targets.length > 1 ? playerSpan : clause,
          diagnosticLabel: diag?.label || '',
          diagnosticTone: diag?.tone || 'neutral',
          severityRank: diag?.severityRank || 0,
          pubMs: completedAtMs + 20 * 60_000,
          sourceName: 'ESPN / AP Recap',
          sourceHandle: '',
          sourceUrl: recap.recapUrl || '',
          isPostGame: true
        });
      }
    }
  }

  // 4. Scan ALL chronological wire items from `[kickoffMs - 2m, min(ts, expiresAtMs)]` to:
  //    (a) Discover any injuries first revealed in post-game pressers or next-morning reports
  //    (b) Continuously update ALL tracked players with fresh MRI / X-ray / prognosis / return news!
  const chronologicalItems = [];
  for (const item of newsItems || []) {
    if (!item || typeof item !== 'object') continue;
    const pubMs = Date.parse(item.publishedAt || '');
    if (!Number.isFinite(pubMs) || pubMs < kickoffMs - 2 * 60_000 || pubMs > Math.min(ts + 5 * 60_000, expiresAtMs)) {
      continue;
    }
    const lead = String(item.fullText || item.title || item.headline || '').trim();
    const sum = String(item.summary || '').trim();
    const combined =
      sum && (!lead || !lead.toLowerCase().includes(sum.toLowerCase().slice(0, 32)))
        ? lead
          ? `${lead}. ${sum}`
          : sum
        : lead;
    if (!combined) continue;
    if (/\b(?:today'?s|official|week\s*\d+|game[\s-]?day)\s+inactives\b/i.test(combined)) continue;
    if (
      isRetrospectivePriorWeekOrPregameClearedBlurb(combined, {
        currentWeek: windowState.week,
        teamAbbr,
        oppAbbr: windowState.oppAbbr || '',
        oppName: windowState.oppName || ''
      })
    ) {
      continue;
    }
    chronologicalItems.push({ item, pubMs, text: combined });
  }
  chronologicalItems.sort((a, b) => a.pubMs - b.pubMs);

  const postMatcherByKey = new Map(matchers.map(pm => [pm.key, pm]));

  for (const { item, pubMs, text } of chronologicalItems) {
    // Pre-promotion Gate (Option A): hold unverified live candidates until Flash-Lite triage completes
    if (item._triagePending === true) continue;

    // Semantic Triage Authoritative Path (Option A): consume Flash-Lite verified roster-bound injuryEvents directly!
    if (item.aiTriage && Number(item.aiTriage.schemaVersion || 0) >= SEMANTIC_TRIAGE_SCHEMA_VERSION) {
      if (item.aiTriage.isRetrospective || item.aiTriage.isPromoOrOffTopic) continue;
      for (const ev of Array.isArray(item.aiTriage.injuryEvents) ? item.aiTriage.injuryEvents : []) {
        if (!ev || !ev.belongsToActiveTeam || !ev.isNewCurrentGameOrWeekInjury) continue;
        if (ev.status === 'none' || ev.status === 'unclear_context' || ev.status === 'speculative') continue;
        const pKey = ev.playerKey || normalizeRosterNameKey(ev.playerName || '');
        const pm = postMatcherByKey.get(pKey);
        if (!pm || isExcludedPregameNonParticipant(pm.key)) continue;
        const rp = rosterByKey.get(pm.key);
        const alreadyTracked = entriesByKey.has(pm.key);
        const isUnplayedIr = preExistingIrKeys.has(pm.key) && !(rp?.playerId && playedIdSet.has(rp.playerId));
        if (isUnplayedIr && !alreadyTracked) continue;
        if (
          !['did_not_return', 'questionable', 'returned', 'post_game_report', 'placed_ir'].includes(ev.status)
        ) {
          continue;
        }
        const rec = ensureEntry(pm.key, { name: pm.name, position: pm.position, jersey: pm.jersey });
        if (ev.bodyPart && (!rec.injuryType || rec.injuryType === 'In-Game Injury')) {
          rec.injuryType = ev.bodyPart;
        }
        if (ev.status === 'did_not_return' || ev.status === 'placed_ir') {
          applyReturnOutcome(rec, 'did_not_return', 4);
        } else if (ev.status === 'returned') {
          applyReturnOutcome(rec, 'returned', 4);
        }
        const src = extractPostGameSourceMeta(item, `${teamName} Beat`);
        const diagTone =
          ev.outlook === 'optimistic'
            ? 'positive'
            : ev.outlook === 'severe'
              ? 'danger'
              : ev.outlook === 'concerning'
                ? 'warning'
                : 'neutral';
        const diagLabel =
          ev.outlook === 'optimistic'
            ? 'Optimistic Outlook'
            : ev.outlook === 'severe'
              ? 'Multi-Week / Severe'
              : ev.outlook === 'concerning'
                ? 'Further Evaluation'
                : '';
        appendPlayerUpdate(rec, {
          text: ev.evidenceQuote || text.slice(0, 220),
          diagnosticLabel: diagLabel,
          diagnosticTone: diagTone,
          severityRank: ev.outlook === 'severe' ? 4 : ev.outlook === 'concerning' ? 2 : 1,
          pubMs,
          sourceName: src.sourceName,
          sourceHandle: src.sourceHandle,
          sourceUrl: src.sourceUrl,
          isPostGame: pubMs >= completedAtMs - 10 * 60_000
        });
      }
      continue;
    }

    if (PRIOR_SEASON_OR_PRAISE_RETROSPECTIVE_RE.test(text) && !FRESH_CURRENT_GAME_EXIT_CUE_RE.test(text)) continue;

    const clauses = splitTextIntoInjuryClauses(text);
    let activeSubjects = [];
    const seenInTweetByKey = new Map();
    for (const clause of clauses) {
      const mentioned = matchers.filter(pm => {
        if (isExcludedPregameNonParticipant(pm.key)) return false;
        if (doesClauseMentionPlayer(pm, clause, { allowUniqueSurname: true })) return true;
        // Intra-tweet surname resolution (e.g. "Renardo Green is QTR... Green undergoes further evaluation")
        if (seenInTweetByKey.has(pm.key) && pm.anySurnameRegex && pm.anySurnameRegex.test(clause)) {
          return true;
        }
        return false;
      });
      for (const pm of mentioned) {
        if (pm.regex.test(clause)) seenInTweetByKey.set(pm.key, pm);
      }

      // Guard replacement/consolation/lineup players ("Vederian Lowe stepped in for McKivitz",
      // "Nate Hobbs is playing left cornerback", "LT Trent Williams")
      const repConsol = IN_GAME_REPLACEMENT_OR_CONSOLATION_VERB_RE.exec(clause);
      let targets = mentioned.filter(pm => !isHealthyReplacementOrLineupClause(clause, pm));
      if (repConsol && mentioned.length > 0) {
        const afterVerb = mentioned.filter(
          pm =>
            findPlayerMentionOffsetInClause(pm, clause, { allowAnySurname: true }) >= repConsol.index &&
            !isHealthyReplacementOrLineupClause(clause, pm)
        );
        targets = afterVerb.length > 0 ? afterVerb : [];
      }

      const clauseBody = extractMedicalBodyPartFromClause(clause);
      const clauseDiag = extractPostGameDiagnosticUpdate(clause, clauseBody);
      const clauseReturned = POSTGAME_RETURNED_RE.test(clause) && !POSTGAME_DID_NOT_RETURN_RE.test(clause);
      const clauseDidNotReturn = POSTGAME_DID_NOT_RETURN_RE.test(clause);
      const clauseOrigin = matchesPostGameOriginCue(clause);
      const isMedicalFollowupClause =
        Boolean(clauseDiag) ||
        Boolean(clauseBody) ||
        clauseReturned ||
        clauseDidNotReturn ||
        clauseOrigin ||
        /\b(?:he|his|him|mri|x-?rays?|ct\s+scan|imaging|protocol|concussion|surgery|day[\s-]to[\s-]day|week[\s-]to[\s-]week|structural|sprain|strain|tear|fracture|carted|tent|locker\s+room|further\s+evaluation|evaluated)\b/i.test(
          clause
        );

      if (targets.length > 1) {
        targets.sort(
          (a, b) =>
            findPlayerMentionOffsetInClause(a, clause, { allowAnySurname: true }) -
            findPlayerMentionOffsetInClause(b, clause, { allowAnySurname: true })
        );
      }
      if (targets.length > 0) {
        activeSubjects = targets;
      } else if (
        mentioned.length === 0 &&
        activeSubjects.length > 0 &&
        isMedicalFollowupClause &&
        !clauseStartsWithDifferentPlayerSurname(clause, activeSubjects, matchers)
      ) {
        const isSingularPronoun = /^\s*(?:he|he['’](?:ll|s|d)|his|him)\b/i.test(clause);
        targets = isSingularPronoun && activeSubjects.length > 1 ? [activeSubjects[activeSubjects.length - 1]] : activeSubjects;
      } else if (mentioned.length > 0) {
        // Replacement/lineup clause mentioning another player clears carryover instead of leaking
        activeSubjects = [];
      }
      if (targets.length === 0) continue;

      for (const pm of targets) {
        const alreadyTracked = entriesByKey.has(pm.key);
        const rp = rosterByKey.get(pm.key);
        const isUnplayedIr = preExistingIrKeys.has(pm.key) && !(rp?.playerId && playedIdSet.has(rp.playerId));
        if (isUnplayedIr && !alreadyTracked) continue;

        // Scope multi-player clauses (e.g. "Dominick Puni (knee) has bone bruise ... and same with WR Deebo Samuel (shoulder)")
        // strictly to `pm`'s local span so one player's body part or diagnosis never bleeds onto another!
        const playerSpan = scopeClauseSpanForPlayer(clause, pm, targets, { allowAnySurname: true });
        const extractedBody =
          extractMedicalBodyPartFromClause(playerSpan) ||
          (targets.length === 1 ? clauseBody : '');
        const diag =
          extractPostGameDiagnosticUpdate(playerSpan, extractedBody) ||
          (targets.length === 1 ? clauseDiag : null);

        if (isGenericRoundupWithoutMedicalDetail(clause, extractedBody, diag)) {
          continue;
        }
        // Skip clause-level retrospective recaps of a player's return from a prior-week injury
        // (e.g. "After a week off due to an ankle injury, Brock Purdy threw 4 TD passes...")
        // even inside a multi-player game recap that also reports another player's fresh exit!
        if (
          (RETROSPECTIVE_PRIOR_ABSENCE_RE.test(playerSpan) ||
            (targets.length === 1 && RETROSPECTIVE_PRIOR_ABSENCE_RE.test(clause))) &&
          !FRESH_CURRENT_GAME_EXIT_CUE_RE.test(playerSpan)
        ) {
          continue;
        }

        const explicitReturned =
          (POSTGAME_RETURNED_RE.test(playerSpan) && !POSTGAME_DID_NOT_RETURN_RE.test(playerSpan)) ||
          (clauseReturned && targets.length <= 3 && /(?:&|\band\b)/i.test(clause));
        const explicitDidNotReturn =
          POSTGAME_DID_NOT_RETURN_RE.test(playerSpan) ||
          (clauseDidNotReturn && targets.length === 1);
        const hasOriginCue =
          matchesPostGameOriginCue(playerSpan) || (clauseOrigin && targets.length === 1);
        // Explicit parenthetical injury notation in a post-game report (e.g. "WR Deebo Samuel (shoulder)" in a beat update)
        // Strictly scope diagnostic/medical verification to `clause` (never unscoped multi-sentence `text`!),
        // and reject healthy/cleared references like "With Deebo Samuel (knee) back at full strength".
        const isHealthyFullStrengthParen =
          /\b(?:back\s+at\s+full\s+strength|fully\s+healthy|cleared\s+to\s+play|played\s+through|no\s+issues|looked\s+great)\b/i.test(
            playerSpan
          );
        const hasExplicitParentheticalInjury =
          !isHealthyFullStrengthParen &&
          Boolean(extractedBody) &&
          /\(\s*[a-zA-Z /-]{3,24}\s*\)/.test(playerSpan) &&
          pubMs >= completedAtMs - 15 * 60_000 &&
          (Boolean(diag?.isDiagnostic) ||
            Boolean(clauseDiag?.isDiagnostic) ||
            /\b(?:evaluat(?:e|ed|es|ing|ion)|day[\s-]to[\s-]day|week[\s-]to[\s-]week|mri|x-?ray|injur(?:y|ies|ed)|return(?:ed|ing)?|out|status|update)\b/i.test(
              clause
            ));

        // For newly-discovered players post-game, require verified medical/exit evidence
        // (body part, diagnostic, parenthetical injury tag, or explicit medical-exit clause — never bare "during Sunday's win"!)
        const qualifiesNewDiscovery =
          !alreadyTracked &&
          (hasOriginCue ||
            explicitDidNotReturn ||
            (explicitReturned && Boolean(extractedBody)) ||
            hasExplicitParentheticalInjury ||
            (Boolean(diag?.isDiagnostic) && Boolean(extractedBody) && pubMs >= completedAtMs - 15 * 60_000));

        if (!alreadyTracked && !qualifiesNewDiscovery) continue;

        // For already-tracked players, skip non-medical recap/trash-talk/generic roundup mentions
        const hasMedicalOrStatusSignal =
          Boolean(diag) ||
          Boolean(extractedBody) ||
          explicitReturned ||
          explicitDidNotReturn ||
          hasOriginCue ||
          /\b(?:injur\w*|mri|x-?ray|scan|further\s+evaluation|evaluated|trainer|medical\s+tent|locker\s+room|soreness|sprain|strain|protocol|recovery|outlook|day[\s-]to[\s-]day|week[\s-]to[\s-]week|surgery|bone\s+bruise|contusion|stinger)\b/i.test(
            playerSpan
          );
        if (!hasMedicalOrStatusSignal) continue;

        const rec = ensureEntry(pm.key, { name: pm.name, position: pm.position, jersey: pm.jersey });
        if (
          extractedBody &&
          (!rec.injuryType ||
            rec.injuryType === 'In-Game Injury' ||
            /^(?:leg|lower leg|upper leg|arm)$/i.test(rec.injuryType))
        ) {
          rec.injuryType = extractedBody;
        }
        const extractedDetail = extractPostGameInjuryDetail(playerSpan, rec.injuryType);
        if (extractedDetail) {
          rec.injuryType = mergePostGameInjuryDetail(rec.injuryType, extractedDetail);
        }
        if (explicitDidNotReturn) {
          applyReturnOutcome(rec, 'did_not_return', 3);
        } else if (explicitReturned) {
          applyReturnOutcome(rec, 'returned', 3);
        }

        const src = extractPostGameSourceMeta(item, `${teamName} Beat`);
        // Keep compact compound-subject clauses (e.g. "Also, CJ West (knee) & DeForest Buckner (stinger) returned to action")
        // intact for readability; scope longer multi-player clauses cleanly to `playerSpan`!
        const isCompactCompoundClause =
          targets.length > 1 && clause.length <= 110 && /(?:&|\band\b)/i.test(clause) && (explicitReturned || explicitDidNotReturn);
        const isMultiLineBulletRoundup =
          /\n\s*[-•*]\s+/.test(text) ||
          /\n/.test(text) ||
          /(?:^|\s)[-•*]\s+(?:QB|RB|FB|WR|TE|OL|OT|OG|C|G|T|DL|DE|DT|NT|EDGE|LB|ILB|OLB|CB|DB|S|FS|SS|K|P|LS)\s+[A-Z]/.test(
            text
          );
        const scopedText =
          targets.length > 1
            ? isCompactCompoundClause
              ? clause
              : playerSpan
            : !isMultiLineBulletRoundup && clauses.length > 1 && mentioned.length === 1
              ? scopeBeatTextToPlayer(text, pm.name, allRosterPlayerNames) || clause
              : clause;
        const itemDiag = diag || (targets.length === 1 ? extractPostGameDiagnosticUpdate(scopedText, rec.injuryType) : null);

        appendPlayerUpdate(rec, {
          text: scopedText,
          diagnosticLabel: itemDiag?.label || '',
          diagnosticTone: itemDiag?.tone || 'neutral',
          severityRank: itemDiag?.severityRank || 0,
          pubMs,
          sourceName: src.sourceName,
          sourceHandle: src.sourceHandle,
          sourceUrl: src.sourceUrl,
          isPostGame: pubMs >= completedAtMs - 10 * 60_000
        });
      }
    }
  }

  // 5. Merge any `practiceReport` rows explicitly confirmed as sustained in THIS completed game
  //    (NEVER pull stale prior-week `sustainedInLastGame` flags from an earlier week like Week 12 Seahawks into Week 13 Giants!)
  const targetCompWeek = Number(windowState.week || 0);
  for (const row of practiceReport || []) {
    if (!row || !row.sustainedInLastGame) continue;
    const k = normalizeLookupName(row.name || '');
    if (!k || isExcludedPregameNonParticipant(k)) continue;
    const rowSustWeek = Number(row.sustainedInWeek || 0);
    if (rowSustWeek > 0 && targetCompWeek > 0 && rowSustWeek !== targetCompWeek) {
      continue;
    }
    const note = String(row.shortComment || row.beatComment || row.longComment || '').trim();
    const blurbMs = row.blurbDateIso ? Date.parse(row.blurbDateIso) : NaN;
    const hasPostKickoffBlurb = Number.isFinite(blurbMs) && blurbMs >= kickoffMs - 5 * 60_000;
    // Reject rows with a pre-kickoff blurb timestamp (e.g. 7 days prior) or retrospective prior-week/pre-game-cleared prose!
    if (Number.isFinite(blurbMs) && blurbMs < kickoffMs - 5 * 60_000) {
      continue;
    }
    if (
      note &&
      isRetrospectivePriorWeekOrPregameClearedBlurb(note, {
        currentWeek: targetCompWeek,
        teamAbbr,
        oppAbbr: windowState.oppAbbr || '',
        oppName: windowState.oppName || ''
      })
    ) {
      continue;
    }
    // Require explicit current-game provenance: either stamped `sustainedInWeek === targetCompWeek`,
    // an explicit `isInGameInjury`/`isInGameReturned` live flag, or a post-kickoff `blurbDateIso`!
    if (
      !(
        (rowSustWeek > 0 && rowSustWeek === targetCompWeek) ||
        row.isInGameInjury ||
        row.isInGameReturned ||
        hasPostKickoffBlurb
      )
    ) {
      continue;
    }
    const rec = ensureEntry(k, {
      playerId: row.playerId || row.id || '',
      name: row.name,
      position: row.position,
      jersey: row.jersey,
      headshotUrl: row.headshotUrl,
      espnUrl: row.espnUrl,
      isStarter: row.isStarter,
      snapPct: row.snapPct,
      injuryType: row.injuryType
    });
    if (row.injuryType && (!rec.injuryType || rec.injuryType === 'In-Game Injury')) {
      rec.injuryType = row.injuryType;
    }
    if (note) {
      const scoped = scopeBeatTextToPlayer(note, rec.name, allRosterPlayerNames) || note;
      const noteDetail = extractPostGameInjuryDetail(scoped, rec.injuryType);
      if (noteDetail) {
        rec.injuryType = mergePostGameInjuryDetail(rec.injuryType, noteDetail);
      }
      if (POSTGAME_DID_NOT_RETURN_RE.test(scoped) || row.exitedPriorGameWithoutReturn) {
        applyReturnOutcome(rec, 'did_not_return', 2);
      } else if (POSTGAME_RETURNED_RE.test(scoped)) {
        applyReturnOutcome(rec, 'returned', 2);
      }
      const diag = extractPostGameDiagnosticUpdate(scoped, rec.injuryType);
      appendPlayerUpdate(rec, {
        text: scoped,
        diagnosticLabel: diag?.label || '',
        diagnosticTone: diag?.tone || 'neutral',
        severityRank: diag?.severityRank || 0,
        pubMs: hasPostKickoffBlurb ? blurbMs : completedAtMs + 15 * 60_000,
        sourceName: 'ESPN Injury Wire',
        sourceHandle: '',
        sourceUrl: row.espnUrl || '',
        isPostGame: true
      });
    }
  }

  // 6. Finalize, sort updates newest-first, and sort entries by severity & return outcome
  const outcomeOrder = { did_not_return: 0, postgame_reported: 1, returned: 2 };
  const toneSeverity = { danger: 0, warning: 1, neutral: 2, positive: 3 };

  const entries = [...entriesByKey.values()]
    .filter(e => Boolean(e.name))
    .map(e => {
      const sortedUpdates = [...(e.updates || [])]
        .sort((a, b) => (b.pubMs || 0) - (a.pubMs || 0))
        .slice(0, 5);
      const newest = sortedUpdates[0] || null;
      const returnLabel =
        e.returnOutcome === 'did_not_return'
          ? 'Did Not Return'
          : e.returnOutcome === 'returned'
            ? 'Returned'
            : 'Post-Game Report';
      return {
        key: e.key,
        playerId: e.playerId,
        name: e.name,
        position: e.position,
        jersey: e.jersey,
        unit: e.unit,
        headshotUrl: e.headshotUrl,
        espnUrl: e.espnUrl,
        isStarter: e.isStarter,
        snapPct: e.snapPct,
        injuryType: e.injuryType || 'In-Game Injury',
        returnOutcome: e.returnOutcome,
        returnLabel,
        diagnosticLabel: e.diagnosticLabel || '',
        diagnosticTone: e.diagnosticLabel ? e.diagnosticTone : 'neutral',
        hasPostGameUpdate: Boolean(e.hasPostGameUpdate),
        latestSummary: newest?.text || e.latestSummary || '',
        latestUpdatedAt: newest?.publishedAt || e.latestUpdatedAt || windowState.completedAtIso,
        latestUpdatedMs: newest?.pubMs || e.latestUpdatedMs || completedAtMs,
        latestSourceName: newest?.sourceName || e.latestSourceName || '',
        latestSourceHandle: newest?.sourceHandle || e.latestSourceHandle || '',
        latestSourceUrl: newest?.sourceUrl || e.latestSourceUrl || '',
        updates: sortedUpdates
      };
    })
    .sort((a, b) => {
      const oDiff = (outcomeOrder[a.returnOutcome] ?? 1) - (outcomeOrder[b.returnOutcome] ?? 1);
      if (oDiff !== 0) return oDiff;
      const tDiff = (toneSeverity[a.diagnosticTone] ?? 2) - (toneSeverity[b.diagnosticTone] ?? 2);
      if (tDiff !== 0) return tDiff;
      if (Boolean(a.isStarter) !== Boolean(b.isStarter)) return a.isStarter ? -1 : 1;
      if ((b.snapPct || 0) !== (a.snapPct || 0)) return (b.snapPct || 0) - (a.snapPct || 0);
      return (b.latestUpdatedMs || 0) - (a.latestUpdatedMs || 0);
    });

  const didNotReturnCount = entries.filter(e => e.returnOutcome === 'did_not_return').length;
  const returnedCount = entries.filter(e => e.returnOutcome === 'returned').length;
  const postGameReportedCount = entries.filter(e => e.returnOutcome === 'postgame_reported').length;
  const updatedPostGameCount = entries.filter(e => e.hasPostGameUpdate).length;
  const maxUpdateMs = entries.reduce((mx, e) => Math.max(mx, Number(e.latestUpdatedMs || 0)), 0);

  return {
    isActive: true,
    teamAbbr,
    teamName,
    gameId: windowState.gameId,
    week: windowState.week,
    weekLabel: windowState.weekLabel,
    oppAbbr: windowState.oppAbbr,
    oppName: windowState.oppName,
    oppShortName: windowState.oppShortName,
    homeAway: windowState.homeAway,
    scoreDisplay: windowState.scoreDisplay,
    completedAtIso: windowState.completedAtIso,
    completedAtMs: windowState.completedAtMs,
    expiresAtMs: windowState.expiresAtMs,
    remainingMs: windowState.remainingMs,
    remainingLabel: windowState.remainingLabel,
    windowState,
    entries,
    totalCount: entries.length,
    didNotReturnCount,
    returnedCount,
    postGameReportedCount,
    updatedPostGameCount,
    lastUpdatedAt: maxUpdateMs > 0 ? new Date(maxUpdateMs).toISOString() : null,
    pregameInactiveKeys: [...inactiveKeySet]
  };
}

/**
 * Deterministic fingerprint for O(N) live-poll change detection on Post-Game Injury Report updates.
 */
export function computePostGameInjuryFingerprint(model = null) {
  if (!model?.isActive) return 'inactive';
  return [
    model.gameId || model.week || '',
    (model.entries || [])
      .map(
        e =>
          `${e.key}:${e.injuryType}:${e.returnOutcome}:${e.diagnosticLabel}:${e.diagnosticTone}:${e.latestUpdatedMs || 0}:${(e.updates || []).length}`
      )
      .join('|')
  ].join('::');
}

/**
 * Shared synchronous Post-Game Injury Report resolver for Health view & live polling across all 32 teams.
 */
export function resolveTeamPostGameInjuryModel(appData, { windowState = null, nowMs = Date.now() } = {}) {
  if (!appData || typeof appData !== 'object') return null;
  const um = appData?.scheduleMatchup?.upcomingMatchup || null;
  const sched = appData?.scheduleMatchup?.schedule || [];
  const win = windowState || evaluatePostGameInjuryWindow(sched, um, nowMs);
  if (!win?.isActive) return null;

  const activeTeam = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
  const rosterPlayers = Array.isArray(appData?.roster?.players) ? appData.roster.players : [];

  // Combine rawStream + player.recentNews (deduped) so player-specific ESPN wire / next-morning MRI blurbs always flow in
  const combinedNews = [];
  const seenNewsKeys = new Set();
  const minMs = win.kickoffMs - 5 * 60_000;
  const maxMs = Math.min(nowMs + 5 * 60_000, win.expiresAtMs);
  const pushNews = item => {
    if (!item || typeof item !== 'object') return;
    const pubMs = Date.parse(item.publishedAt || '');
    if (!Number.isFinite(pubMs) || pubMs < minMs || pubMs > maxMs) return;
    const dedupeKey =
      (item.id && `id:${item.id}`) ||
      (item.url && `u:${String(item.url).trim().toLowerCase()}`) ||
      `t:${pubMs}:${String(item.fullText || item.title || item.headline || '').slice(0, 64).toLowerCase()}`;
    if (seenNewsKeys.has(dedupeKey)) return;
    seenNewsKeys.add(dedupeKey);
    combinedNews.push(item);
  };

  for (const it of appData?.news?.rawStream || []) pushNews(it);
  for (const p of rosterPlayers) {
    for (const rn of p?.recentNews || []) pushNews(rn);
  }

  return buildPostGameInjuryReportModel({
    windowState: win,
    teamAbbr: activeTeam.abbr,
    teamName: activeTeam.fullName,
    rosterPlayers,
    newsItems: combinedNews,
    recap: appData?.scheduleMatchup?.lastCompletedGameRecap || null,
    practiceReport: appData?.health?.practiceReport || [],
    persistedSnapshot: appData?.health?._postGameInjurySnapshot || null,
    pregameInactiveKeys: appData?.health?._postGameInjurySnapshot?.pregameInactiveKeys || null,
    dnpPlayerIds: appData?._liveDnpPlayerIds || null,
    playedPlayerIds: appData?._livePlayedPlayerIds || null,
    nowMs
  });
}
