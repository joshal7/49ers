/**
 * Player-Specific NFL Injury Play-Likelihood (%) & IR Return Window Engine
 *
 * Incorporates:
 * 1. Official NFL game designations (Out / IR / Doubtful / Questionable / Unspecified)
 * 2. Wed -> Thu -> Fri practice participation trajectories (including mid-week downgrade detection)
 * 3. Player-specific historical priors (49ers + League/Opponent Starters + Experience/Snap-Share priors):
 *    - Habitual Veteran Rest profiles (e.g., Trent Williams, DeForest Buckner, Christian McCaffrey, Kolton Miller)
 *    - Career "Plays Through Questionable" toughness conversion rate (Fred Warner, Maxx Crosby, George Kittle, etc.)
 *    - Chronic soft-tissue / body-part recurrence history
 * 4. Injury-type sports medicine ramp-up priors (high-ankle vs low-ankle, hamstring/calf vs finger/rib)
 * 5. Beat-report podium & side-field observation signals
 * 6. NFL CBA 4-Game IR Minimum Calculator (explicitly excluding Bye Weeks from the 4-game count!)
 */

import {
  AMBIGUOUS_PLAYER_SURNAMES,
  stripHtmlAndDecodeEntities,
  isPaywalledPublisher,
  sanitizeExternalUrl,
  buildEspnPlayerNewsAnchorUrl
} from './linkIntegrity.js';
import { TEAM_REGISTRY, getActiveTeamConfig, resolveTeamConfig } from '../config/teamRegistry.js';
import {
  extractBeatAttributionFromText,
  isBlueskyPostUrl,
  isDirectSocialPostUrl,
  isDirectXStatusUrl,
  resolveItemAuthorProfileUrl,
  resolveOriginalTweetUrl,
  resolveReporterFromNameOrHandle
} from './beatAttributionEngine.js';
import {
  classifyBreakingItem,
  computeWireStoryRank,
  enforceSingleBreakingInjuryPerPlayer,
  isEditorialFeatureOrAnalysisArticle,
  isStaleCompletedGameAvailabilityItem,
  isUrgentBreakingBadge,
  resolveGameNewsContext
} from './breakingClassifier.js';
import { isItemAllowedByUserPrefs } from './antiFluffFilter.js';
import {
  SEMANTIC_TRIAGE_SCHEMA_VERSION,
  getAiTriageInjuryEventsForPlayer,
  getAiTriageRosterMovesForPlayer
} from './semanticTriageEngine.js';
import { rankIrTrackerEntries } from './irReturnRankingEngine.js';
import {
  compareLatestNewsItems,
  computeTopSignalScore,
  normalizeNewsSortMode
} from './digestExperienceEngine.js';

export const CURATED_49ERS_PLAYER_PRIORS = {
  'Trent Williams': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed', 'Thu'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.86,
    acuteAnklePlayRate: 0.56,
    chronicParts: ['ankle'],
    archetypeNote: 'Habitual Wed/Thu veteran rest; suits up at ~98% when NIR-Rest, but historically cautious with acute high/low ankle sprains.'
  },
  'George Kittle': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.89,
    chronicParts: ['ribs', 'hamstring', 'groin'],
    archetypeNote: 'Elite "plays through Questionable" toughness prior (89% career active rate when tagged Questionable/LP).'
  },
  'Fred Warner': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.96,
    chronicParts: [],
    archetypeNote: 'Ironman prior — has played through fractured ankle/foot tags; missed almost zero games due to Questionable tags.'
  },
  'Nick Bosa': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed'],
    questionablePlayRate: 0.85,
    chronicParts: ['hip', 'oblique', 'groin'],
    archetypeNote: 'Regularly takes lighter Wednesday load; high active conversion once cleared for Thursday/Friday pass-rush reps.'
  },
  'Christian McCaffrey': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed'],
    questionablePlayRate: 0.82,
    chronicParts: ['calf', 'achilles', 'oblique'],
    archetypeNote: 'Scheduled Wednesday maintenance workload; high vigilance on calf/Achilles tightness.'
  },
  'DeForest Buckner': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.91,
    chronicParts: ['back', 'ankle'],
    archetypeNote: 'Veteran interior ironman; routinely logs Wednesday veteran rest and plays heavy snap shares on Sunday.'
  },
  'Brock Purdy': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.88,
    chronicParts: ['shoulder', 'elbow'],
    archetypeNote: 'High availability prior; rarely misses starts if throwing full velocity by Thursday.'
  },
  'Kyle Juszczyk': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.95,
    chronicParts: [],
    archetypeNote: 'Extreme durability prior; routinely plays through hand/finger/shoulder tags.'
  },
  'Deommodore Lenoir': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.92,
    chronicParts: [],
    archetypeNote: 'High snap durability across boundary and slot corner alignments.'
  },
  'Brandon Aiyuk': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.72,
    chronicParts: ['knee'],
    archetypeNote: 'Multi-ligament knee recovery + roster/contract reinstatement holdout status.'
  },
  'Ricky Pearsall': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.76,
    chronicParts: ['hamstring', 'shoulder'],
    archetypeNote: 'Speed receiver profile; requires Friday high-speed GPS clearance on soft-tissue tags.'
  },
  'Jauan Jennings': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.81,
    chronicParts: ['hip', 'ankle'],
    archetypeNote: 'Physical blocker/slot receiver who frequently plays through mid-week Limited tags.'
  },
  'Mike Evans': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed', 'Thu'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.89,
    chronicParts: ['hamstring', 'calf', 'achilles'],
    archetypeNote: 'Veteran practice-skipper & X-receiver outlier; routinely misses Wed/Thu (DNP/DNP/LP) and suits up at an elite clip once back on the field Friday.'
  },
  'Deebo Samuel Sr.': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed'],
    questionablePlayRate: 0.79,
    chronicParts: ['hamstring', 'shoulder', 'calf', 'rib'],
    archetypeNote: 'High-contact YAC style; plays through upper-body pain tags (~86%) with extra caution on lower-body soft tissue.'
  },
  'Osa Odighizuwa': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.91,
    chronicParts: [],
    archetypeNote: 'Durable interior 3-technique with high consecutive-start track record.'
  },
  'Mykel Williams': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.83,
    chronicParts: ['ankle'],
    archetypeNote: 'Power edge defender; steady active conversion when logging Thursday/Friday individual pass-rush periods.'
  }
};

export const CURATED_OPPONENT_PLAYER_PRIORS = {
  'Maxx Crosby': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed', 'Thu'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.95,
    chronicParts: ['knee', 'ankle'],
    archetypeNote: 'Legendary NFL ironman prior (~95% active on Questionable tags); routinely plays 95%+ defensive snaps through knee/ankle maintenance.'
  },
  'Kolton Miller': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed'],
    questionablePlayRate: 0.85,
    chronicParts: ['shoulder', 'ankle'],
    archetypeNote: 'Veteran blindside tackle; frequently utilizes Wednesday maintenance reps and converts Friday LP sessions.'
  },
  'Brock Bowers': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.90,
    chronicParts: [],
    archetypeNote: 'High-snap focal-point tight end with high active conversion on minor mid-week tags.'
  },
  'Kirk Cousins': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed'],
    questionablePlayRate: 0.90,
    chronicParts: ['achilles', 'rib'],
    archetypeNote: 'High career pocket durability prior; rarely misses starts outside major structural injury.'
  },
  'Christian Wilkins': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.84,
    chronicParts: ['foot'],
    archetypeNote: 'High-motor interior defender; foot/Jones-fracture history warrants careful late-week load monitoring.'
  },
  'Tyler Linderbaum': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.89,
    chronicParts: ['neck', 'ankle'],
    archetypeNote: 'Durable zone-scheme center with strong active conversion when practicing Friday.'
  },
  'Dak Prescott': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed'],
    questionablePlayRate: 0.87,
    chronicParts: ['hamstring', 'ankle', 'calf'],
    archetypeNote: 'Veteran franchise QB; plays through upper-extremity soreness while lower-body soft-tissue tags carry elevated caution.'
  },
  'CeeDee Lamb': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.90,
    chronicParts: ['shoulder', 'ankle'],
    archetypeNote: 'High-volume alpha WR with strong track record of suiting up through Questionable/LP tags.'
  },
  'Micah Parsons': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed'],
    questionablePlayRate: 0.91,
    chronicParts: ['ankle'],
    archetypeNote: 'Explosive pass rusher who regularly manages mid-week reps and plays high-leverage third-down snaps.'
  },
  'Matthew Stafford': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed', 'Thu'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.93,
    chronicParts: ['back', 'thumb', 'rib'],
    archetypeNote: 'Elite QB pain-tolerance prior; historically plays through rib, thumb, and back Questionable tags.'
  },
  'Puka Nacua': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.85,
    chronicParts: ['knee'],
    archetypeNote: 'Physical contested-catch WR; plays through minor knee/shoulder tags once cleared for Friday reps.'
  },
  'Devon Witherspoon': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.88,
    chronicParts: ['hip'],
    archetypeNote: 'High-energy nickel/boundary DB with strong Questionable-to-Active conversion.'
  },
  'Jaxon Smith-Njigba': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.88,
    chronicParts: ['wrist'],
    archetypeNote: 'Durable slot/Z separator with reliable weekly availability.'
  },
  'Trey McBride': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.91,
    chronicParts: ['rib'],
    archetypeNote: 'Tough inline/move TE who consistently converts Limited weeks into heavy Sunday snap shares.'
  },
  'Kyler Murray': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.83,
    chronicParts: ['knee', 'hamstring', 'ankle'],
    archetypeNote: 'Dual-threat QB; rushing workload can be scaled when managing lower-extremity tags.'
  },
  'Jared Goff': {
    isVeteranRestHabitual: false,
    questionablePlayRate: 0.94,
    chronicParts: [],
    archetypeNote: 'Pocket ironman QB with elite consecutive-start availability.'
  },
  'Amon-Ra St. Brown': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.93,
    chronicParts: ['ankle', 'oblique'],
    archetypeNote: 'Elite slot toughness prior; frequently rests Wednesday and plays full snap count Sunday.'
  },
  'Davante Adams': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed', 'Thu'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.90,
    chronicParts: ['hamstring', 'ankle', 'toe'],
    archetypeNote: 'Veteran route-running outlier; routinely skips Wed/Thu practice reps and suits up Sunday.'
  },
  'Travis Kelce': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed', 'Thu'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.93,
    chronicParts: ['knee', 'ankle'],
    archetypeNote: 'Elite veteran durability prior; frequently manages mid-week load and rarely misses starts.'
  },
  'Derrick Henry': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.92,
    chronicParts: ['foot', 'ankle'],
    archetypeNote: 'Workhorse veteran RB who regularly takes scheduled maintenance days and plays full game workloads.'
  },
  'Tyreek Hill': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed', 'Thu'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.90,
    chronicParts: ['wrist', 'ankle', 'foot'],
    archetypeNote: 'Veteran speed outlier; frequently sits Wed/Thu practice sessions and plays through Questionable tags.'
  },
  'A.J. Brown': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.87,
    chronicParts: ['knee', 'hamstring'],
    archetypeNote: 'Physical alpha WR who manages mid-week load and converts late-week LP sessions at a high clip.'
  },
  'DeAndre Hopkins': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed', 'Thu'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.91,
    chronicParts: ['knee', 'ankle'],
    archetypeNote: 'Notorious veteran practice-skipper; routinely misses Wed/Thu and plays Sunday.'
  },
  'Lane Johnson': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed', 'Thu'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.90,
    chronicParts: ['ankle', 'groin'],
    archetypeNote: 'All-Pro veteran RT with habitual Wed/Thu load management and elite Sunday conversion.'
  },
  'Cameron Heyward': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed', 'Thu'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.92,
    chronicParts: ['groin', 'ankle'],
    archetypeNote: 'Veteran interior ironman with routine mid-week rest schedule.'
  },
  'Bobby Wagner': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed', 'Thu'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.95,
    chronicParts: ['knee', 'ankle'],
    archetypeNote: 'Hall-of-Fame durability prior; manages mid-week reps and plays nearly every defensive snap.'
  },
  'Khalil Mack': {
    isVeteranRestHabitual: true,
    usualRestDays: ['Wed', 'Thu'],
    dnpToPlayOutlier: true,
    questionablePlayRate: 0.91,
    chronicParts: ['groin', 'ankle'],
    archetypeNote: 'Veteran edge defender with scheduled mid-week rest and high Sunday active rate.'
  }
};

export const CURATED_NFL_PLAYER_PRIORS = {
  ...CURATED_OPPONENT_PLAYER_PRIORS,
  ...CURATED_49ERS_PLAYER_PRIORS
};

const SOFT_TISSUE_KEYWORDS = ['hamstring', 'calf', 'groin', 'quad', 'achilles', 'oblique', 'adductor', 'hip flexor'];
const HIGH_CAUTION_STRUCTURAL_KEYWORDS = [
  'high ankle',
  'high-ankle',
  'syndesmosis',
  'turf toe',
  'lisfranc',
  'mcl',
  'pcl',
  'meniscus',
  'pectoral'
];
const MINOR_PAIN_TOLERANCE_KEYWORDS = ['finger', 'thumb', 'hand', 'wrist', 'rib', 'shoulder', 'nose', 'illness'];

function escapeRegexLiteral(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Collapses dotted two-letter initials (`C.J.` / `C. J.` / `T.J.` / `A.J.`) into dotless initials (`CJ` / `TJ` / `AJ`)
 * while leaving all other words untouched so `"C.J. West"` and `"CJ West"` match identically.
 */
export function collapseInitialDots(raw = '') {
  return String(raw || '')
    .replace(/\b([A-Za-z])\.\s*([A-Za-z])\.(?=\s|$|[^A-Za-z])/g, '$1$2')
    .replace(/\b([A-Za-z])\.(?=\s+[A-Za-z]\b)/g, '$1');
}

/**
 * Detects bare status tokens (`"out"`, `"inactive"`, `"questionable"`, `"n/a"`) that ESPN `/injuries`
 * occasionally emits during early-week rollover in place of real medical/beat prose.
 */
export function isBareStatusPlaceholderComment(raw = '') {
  const s = String(raw || '').trim();
  if (!s) return true;
  if (/^(?:out|inactive|questionable|doubtful|active|healthy|injured reserve|ir|pup|n\/a|-|none)\.?$/i.test(s)) {
    return true;
  }
  return s.length < 10 && !s.includes(' ');
}

export function pickMeaningfulInjuryComment(...candidates) {
  for (const c of candidates) {
    const trimmed = String(c || '').trim();
    if (trimmed && !isBareStatusPlaceholderComment(trimmed)) return trimmed;
  }
  for (const c of candidates) {
    const trimmed = String(c || '').trim();
    if (trimmed) return trimmed;
  }
  return '';
}

function stripGenerationalSuffix(name = '') {
  return String(name || '')
    .replace(/,?\s+\b(?:jr\.?|sr\.?|ii|iii|iv|v)\b\.?$/i, '')
    .trim();
}

const AMBIGUOUS_CLAUSE_SURNAMES = AMBIGUOUS_PLAYER_SURNAMES;

const POS_GROUP_BY_TOKEN = {
  qb: 'QB',
  rb: 'RB',
  fb: 'RB',
  wr: 'WR',
  te: 'TE',
  lt: 'OL',
  lg: 'OL',
  c: 'OL',
  rg: 'OL',
  rt: 'OL',
  ot: 'OL',
  og: 'OL',
  ol: 'OL',
  t: 'OL',
  g: 'OL',
  dt: 'DL',
  de: 'DL',
  dl: 'DL',
  nt: 'DL',
  edge: 'DL',
  lb: 'LB',
  ilb: 'LB',
  olb: 'LB',
  mlb: 'LB',
  cb: 'DB',
  nb: 'DB',
  db: 'DB',
  s: 'DB',
  fs: 'DB',
  ss: 'DB',
  saf: 'DB',
  k: 'ST',
  pk: 'ST',
  p: 'ST',
  ls: 'ST'
};

function arePositionTokensCompatible(clausePosToken = '', playerPosition = '') {
  const g1 = POS_GROUP_BY_TOKEN[String(clausePosToken || '').toLowerCase().replace(/s$/, '')];
  const g2 = POS_GROUP_BY_TOKEN[String(playerPosition || '').toLowerCase()];
  if (!g1 || !g2) return true;
  if (g1 === g2) return true;
  // OLB/EDGE hybrid compatibility
  if ((g1 === 'LB' && String(playerPosition).toUpperCase() === 'DE') || (g1 === 'DL' && String(playerPosition).toUpperCase() === 'OLB')) {
    return true;
  }
  return false;
}

const NON_FIRST_NAME_STOPWORDS = new Set([
  'qb', 'qbs', 'rb', 'rbs', 'fb', 'fbs', 'wr', 'wrs', 'te', 'tes',
  'lt', 'lg', 'c', 'rg', 'rt', 'ot', 'ots', 'og', 'ogs', 'ol',
  'dt', 'dts', 'de', 'des', 'dl', 'dls', 'nt', 'nts', 'edge',
  'lb', 'lbs', 'ilb', 'olb', 'mlb', 'cb', 'cbs', 'nb', 'db', 'dbs', 's', 'fs', 'ss', 'saf', 'safs',
  'k', 'pk', 'p', 'ls',
  'coach', 'per', 'for', 'from', 'with', 'without', 'that', 'while', 'whereas', 'although', 'though',
  'and', 'or', 'but', 'neither', 'either', 'nor', 'both', 'get', 'got', 'have', 'had', 'has',
  'expecting', 'expect', 'expects', 'expected', 'said', 'says', 'veteran', 'veterans',
  'rookie', 'rookies', 'starter', 'starters', 'backup', 'fellow', 'wideout', 'wideouts',
  'receiver', 'receivers', 'corner', 'corners', 'cornerback', 'cornerbacks', 'tackle', 'tackles',
  'guard', 'guards', 'center', 'linebacker', 'linebackers', 'safety', 'safeties',
  'defender', 'defenders', 'lineman', 'linemen', 'rusher', 'back', 'backs', 'end', 'ends',
  'missing', 'limited', 'full', 'not', 'no', 'after', 'before', 'since', 'until', 'when', 'if', 'as',
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday',
  'today', 'yesterday', 'tomorrow', 'practice', 'status', 'update', 'report', 'niners', 'francisco'
]);

const PLAYER_CLAUSE_MATCHER_CACHE = new Map();

const COMPOUND_SURNAME_PREFIXES = new Set(['st', 'st.', 'van', 'von', 'de', 'del', 'della', 'di', 'la', 'le', 'du', 'el', 'al']);

function getCompiledPlayerClauseMatcher(rawPlayer) {
  let cached = PLAYER_CLAUSE_MATCHER_CACHE.get(rawPlayer);
  if (cached) return cached;
  if (PLAYER_CLAUSE_MATCHER_CACHE.size >= 512) {
    PLAYER_CLAUSE_MATCHER_CACHE.clear();
  }
  const fullStripped = stripGenerationalSuffix(rawPlayer);
  const fullCollapsed = collapseInitialDots(fullStripped).toLowerCase();
  const fullRawLower = fullStripped.toLowerCase();
  const isDeebo = /^deebo samuel\b/i.test(fullStripped);
  const isCmc = /^christian mccaffrey$/i.test(fullStripped);
  const parts = fullCollapsed.split(/\s+/).filter(Boolean);
  const rawParts = fullStripped.split(/\s+/).filter(Boolean);
  const surname = parts[parts.length - 1] || '';
  const rawSurname = rawParts[rawParts.length - 1] || surname;
  const targetFirst = (parts[0] || '').replace(/\./g, '');
  const compoundSurnameRaw =
    rawParts.length >= 3 && COMPOUND_SURNAME_PREFIXES.has(rawParts[rawParts.length - 2].toLowerCase())
      ? `${rawParts[rawParts.length - 2]} ${rawParts[rawParts.length - 1]}`
      : '';
  const compoundSurnameRe = compoundSurnameRaw
    ? new RegExp(
        `(?<![a-z0-9])${escapeRegexLiteral(compoundSurnameRaw).replace(/\\\. /g, '\\.?\\s+')}(?![a-z0-9])`,
        'i'
      )
    : null;
  const compoundSurnamePrefixLower = compoundSurnameRaw
    ? rawParts[rawParts.length - 2].toLowerCase().replace(/\./g, '')
    : '';

  const fullRawRe =
    fullRawLower.length >= 4
      ? new RegExp(`(?<![a-z0-9])${escapeRegexLiteral(fullRawLower)}(?![a-z0-9])`, 'i')
      : null;
  const fullCollapsedRe =
    fullCollapsed.length >= 4
      ? new RegExp(`(?<![a-z0-9])${escapeRegexLiteral(fullCollapsed)}(?![a-z0-9])`, 'i')
      : null;
  const capBeforePattern =
    surname.length >= 4
      ? `\\b((?:[A-Z]\\.){1,3}|[A-Z][A-Za-z'-]*[A-Za-z])\\s+${escapeRegexLiteral(rawSurname)}\\b`
      : '';
  const posPrefixRe =
    surname.length >= 4
      ? new RegExp(
          `\\b(qb|rb|fb|wr|te|lt|lg|c|rg|rt|ot|og|ol|dt|de|dl|edge|nt|lb|ilb|olb|mlb|cb|nb|db|s|fs|ss|saf)s?\\s+${escapeRegexLiteral(surname)}\\b`,
          'i'
        )
      : null;
  const injParenRe =
    surname.length >= 4
      ? new RegExp(`\\b${escapeRegexLiteral(surname)}\\s*\\([a-z /,-]{3,28}\\)`, 'i')
      : null;
  const surnameStandaloneRe =
    surname.length >= 4 && !AMBIGUOUS_CLAUSE_SURNAMES.has(surname)
      ? new RegExp(`\\b${escapeRegexLiteral(surname)}\\b`, 'i')
      : null;
  const anySurnameRe =
    surname.length >= 4 ? new RegExp(`\\b${escapeRegexLiteral(surname)}\\b`, 'i') : null;

  cached = {
    fullStripped,
    fullCollapsed,
    fullRawLower,
    isDeebo,
    isCmc,
    surname,
    rawSurname,
    targetFirst,
    compoundSurnameRaw,
    compoundSurnameRe,
    compoundSurnamePrefixLower,
    fullRawRe,
    fullCollapsedRe,
    capBeforePattern,
    posPrefixRe,
    injParenRe,
    surnameStandaloneRe,
    anySurnameRe
  };
  PLAYER_CLAUSE_MATCHER_CACHE.set(rawPlayer, cached);
  return cached;
}

/**
 * Checks whether a single clause/sentence mentions `playerName` (handling dotted/dotless initials like
 * `C.J. West` <-> `CJ West`, suffixes like `Deebo Samuel Sr.` <-> `Deebo Samuel`, nicknames like `Deebo` / `CMC`,
 * position-disambiguated shared surnames like `LT Williams` vs `DE Williams`, and unambiguous surnames when `allowSurname` is enabled).
 */
export function doesClauseMentionPlayer(
  clauseText = '',
  playerName = '',
  { allowSurname = true, playerPosition = '', sharedSurnames = null, isPrimaryOwner = false } = {}
) {
  const rawClause = String(clauseText || '').replace(/[’‘]/g, "'");
  const rawPlayer = String(playerName || '').replace(/[’‘]/g, "'").trim();
  if (!rawClause || !rawPlayer) return false;

  const matcher = getCompiledPlayerClauseMatcher(rawPlayer);
  const rawClauseLower = rawClause.toLowerCase();

  // Fast substring bailout: if neither the surname nor nickname token appears anywhere in the clause, skip regexes
  if (
    matcher.surname.length >= 3 &&
    !rawClauseLower.includes(matcher.surname) &&
    !(matcher.isDeebo && rawClauseLower.includes('deebo')) &&
    !(matcher.isCmc && rawClauseLower.includes('cmc'))
  ) {
    return false;
  }

  const clauseNorm = collapseInitialDots(rawClause).toLowerCase();

  if (matcher.fullRawRe && matcher.fullRawRe.test(rawClauseLower)) {
    return true;
  }
  if (matcher.fullCollapsedRe && matcher.fullCollapsedRe.test(clauseNorm)) {
    return true;
  }
  if (matcher.isDeebo && /\bdeebo\b/i.test(clauseNorm)) {
    return true;
  }
  if (matcher.isCmc && /\bcmc\b/i.test(clauseNorm)) {
    return true;
  }
  if (allowSurname && matcher.compoundSurnameRe && matcher.compoundSurnameRe.test(rawClause)) {
    // Reject only if a conflicting capitalized first name directly precedes the compound surname (e.g. "Equanimeous St. Brown" != "Amon-Ra St. Brown")
    const compBeforeRe = new RegExp(
      `\\b([A-Z][A-Za-z'-]*[A-Za-z])\\s+${escapeRegexLiteral(matcher.compoundSurnameRaw).replace(/\\\. /g, '\\.?\\s+')}\\b`,
      'g'
    );
    const compMatches = [...rawClause.matchAll(compBeforeRe)];
    if (compMatches.length === 0) return true;
    const anyCompatible = compMatches.some(cm => {
      const foundFirst = collapseInitialDots(cm[1]).toLowerCase().replace(/\./g, '');
      return NON_FIRST_NAME_STOPWORDS.has(foundFirst) || foundFirst === matcher.targetFirst;
    });
    if (anyCompatible) return true;
    return false;
  }

  if (allowSurname && matcher.surname.length >= 4) {
    const { surname, targetFirst } = matcher;
    const isSharedRosterSurname = Boolean(sharedSurnames instanceof Set && sharedSurnames.has(surname));

    // Guard 1: Reject immediately if every occurrence of `<CapitalizedWord> <Surname>` in `rawClause`
    // is a DIFFERENT person's first name (e.g., "LT Trent Williams (shoulder)" must NEVER match "Mykel Williams"!)
    const capBeforeMatches = [...rawClause.matchAll(new RegExp(matcher.capBeforePattern, 'g'))];
    if (capBeforeMatches.length > 0) {
      let sawConflictingFirstName = false;
      let sawMatchingOrNeutral = false;
      for (const cm of capBeforeMatches) {
        const foundFirst = collapseInitialDots(cm[1]).toLowerCase().replace(/\./g, '');
        const isUniqueShortFirstPrefix =
          !isSharedRosterSurname &&
          foundFirst.length >= 3 &&
          targetFirst.length > foundFirst.length &&
          targetFirst.startsWith(foundFirst);
        if (
          NON_FIRST_NAME_STOPWORDS.has(foundFirst) ||
          foundFirst === targetFirst ||
          isUniqueShortFirstPrefix ||
          (matcher.compoundSurnamePrefixLower && foundFirst === matcher.compoundSurnamePrefixLower)
        ) {
          sawMatchingOrNeutral = true;
        } else {
          sawConflictingFirstName = true;
        }
      }
      if (sawConflictingFirstName && !sawMatchingOrNeutral) {
        return false;
      }
    }

    // Check explicit position-prefixed mention (e.g., "LT Williams", "CBs Green", "DT West")
    const posPrefixMatch = matcher.posPrefixRe ? clauseNorm.match(matcher.posPrefixRe) : null;
    if (posPrefixMatch) {
      if (!playerPosition || arePositionTokensCompatible(posPrefixMatch[1], playerPosition)) {
        return true;
      }
      return false;
    }

    // Check injury-parenthetical mention (e.g., "Green (back)", "West (knee)", or owner-scoped "Williams (shoulder)")
    if (matcher.injParenRe && matcher.injParenRe.test(clauseNorm)) {
      if (!isSharedRosterSurname || isPrimaryOwner) {
        return true;
      }
      return false;
    }

    // For single-player owner-scoped wire blurbs (e.g., `espn_pwire_16737_*` for Mike Evans),
    // allow unambiguous surname matching even for common surnames like Evans/Jones/Samuel/Williams
    // once Guard 1 has verified no conflicting capitalized first name precedes the surname.
    if (isPrimaryOwner && matcher.anySurnameRe) {
      if (matcher.anySurnameRe.test(clauseNorm)) {
        return true;
      }
    } else if (matcher.surnameStandaloneRe && !isSharedRosterSurname) {
      if (matcher.surnameStandaloneRe.test(clauseNorm)) {
        return true;
      }
    }
  }
  return false;
}

const CURATED_PRIOR_PLAYER_NAMES = Object.keys(CURATED_NFL_PLAYER_PRIORS);
const CANDIDATE_ROSTER_ENTRIES_CACHE = new WeakMap();
let EMPTY_ROSTER_CANDIDATE_ENTRIES = null;

function buildCandidatePlayerEntries(rosterPlayerNames) {
  const seen = new Set();
  const entries = [];
  const pushName = raw => {
    if (!raw) return;
    const stripped = stripGenerationalSuffix(raw);
    const strippedLower = stripped.toLowerCase();
    if (!strippedLower || seen.has(strippedLower)) return;
    seen.add(strippedLower);
    const surname =
      collapseInitialDots(stripped)
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
        .pop() || '';
    entries.push({ name: raw, strippedLower, surname });
  };
  for (const n of CURATED_PRIOR_PLAYER_NAMES) pushName(n);
  if (Array.isArray(rosterPlayerNames)) {
    for (const n of rosterPlayerNames) pushName(n);
  }
  return entries;
}

function getCachedCandidatePlayerEntries(rosterPlayerNames) {
  if (!Array.isArray(rosterPlayerNames) || rosterPlayerNames.length === 0) {
    if (!EMPTY_ROSTER_CANDIDATE_ENTRIES) {
      EMPTY_ROSTER_CANDIDATE_ENTRIES = buildCandidatePlayerEntries([]);
    }
    return EMPTY_ROSTER_CANDIDATE_ENTRIES;
  }
  let cached = CANDIDATE_ROSTER_ENTRIES_CACHE.get(rosterPlayerNames);
  if (!cached) {
    cached = buildCandidatePlayerEntries(rosterPlayerNames);
    CANDIDATE_ROSTER_ENTRIES_CACHE.set(rosterPlayerNames, cached);
  }
  return cached;
}

const SCOPE_NON_PLAYER_PAIRS = new Set([
  'san francisco', 'las vegas', 'vegas raiders', 'dallas cowboys', 'los angeles', 'angeles rams', 'angeles chargers',
  'green bay', 'bay packers', 'tampa bay', 'bay buccaneers', 'new orleans', 'orleans saints', 'new england',
  'england patriots', 'new york', 'york giants', 'york jets', 'kansas city', 'city chiefs', 'minnesota vikings',
  'seattle seahawks', 'arizona cardinals', 'atlanta falcons', 'detroit lions', 'chicago bears', 'philadelphia eagles',
  'washington commanders', 'carolina panthers', 'buffalo bills', 'miami dolphins', 'baltimore ravens',
  'cincinnati bengals', 'cleveland browns', 'pittsburgh steelers', 'houston texans', 'indianapolis colts',
  'jacksonville jaguars', 'tennessee titans', 'denver broncos', 'mexico city', 'super bowl', 'pro bowl', 'all pro',
  'kyle shanahan', 'john lynch', 'raheem morris', 'klay kubiak', 'chris foerster', 'kris kocurek',
  'robert saleh', 'kevin oconnell', "kevin o'connell", 'sean mcvay', 'mike macdonald',
  'dan campbell', 'matt lafleur', 'matt barrows', 'matt maiocco', 'nick wagoner', 'david lombardi', 'cam inman',
  'eric branch', 'vic tafur', 'sam warren', 'noah furtado', 'jennifer lee', 'lee chan', 'adam schefter',
  'ian rapoport', 'tom pelissero', 'mike garafolo', 'jeremy fowler', 'david bonilla', 'kyle posey', 'patrick holloway',
  'injured reserve', 'practice squad', 'head coach', 'medical staff', 'athletic trainers', 'blue tent', 'medical tent',
  'bay area', 'nfl network', 'the athletic', 'niners nation', 'niners wire', 'sports illustrated'
]);

/**
 * Scopes multi-sentence / multi-player beat notes or tweets to ONLY the clauses pertaining to `targetPlayerName`,
 * preventing cross-player signal bleed (e.g., `"Shanahan said he's hopeful to get Deebo Samuel and CJ West back
 * to practice on Wednesday. The team is not expecting Mike Evans this week."`).
 */
export function scopeBeatTextToPlayer(rawText = '', targetPlayerName = '', rosterPlayerNames = []) {
  const text = String(rawText || '')
    .replace(/\[([A-Za-z]{1,4})\]\s+(?=[A-Z])/g, '$1 ')
    .trim();
  const target = String(targetPlayerName || '').trim();
  if (!text || !target) return text;

  // Protect dotted initials ("C.J.", "C. J.", "A.J.", "T.J."), suffixes/honorifics ("Jr.", "Sr.", "St.", "vs."),
  // time/calendar/stat abbreviations ("a.m.", "p.m.", "approx.", "qtr.", "Wed.", "Thurs.", "Nov."), and decimals
  // BEFORE splitting sentences so names like "C.J. West" or "Amon-Ra St. Brown" are NEVER cleaved!
  const dotSafeText = text
    .replace(/\b([A-Z])\.\s*([A-Z])\./g, '$1__IDOT__$2__IDOT__')
    .replace(/\b(a|p)\.m\./gi, '$1__IDOT__m__IDOT__')
    .replace(/\b(Jr|Sr|St|Dr|Mr|Mrs|Ms|vs|approx|qtr|min|sec|Mon|Tue|Tues|Wed|Thu|Thurs|Fri|Sat|Sun|Jan|Feb|Mar|Apr|Aug|Sept|Sep|Oct|Nov|Dec)\./gi, '$1__IDOT__')
    .replace(/(\d)\.(\d)/g, '$1__IDOT__$2');

  const sentences = dotSafeText
    .split(
      /(?<=[.!?])\s+|\s*[;\n]+\s*|\s+[—–]\s+|\b(?=[Ww]hile\s+[A-Z]|[Ww]hereas\s+[A-Z]|[Mm]eanwhile,?\s+|[Oo]n the plus side\b|[Ii]n any case,?\s+)/
    )
    .map(s => s.replace(/__IDOT__/g, '.').trim())
    .filter(Boolean);

  const targetStripped = stripGenerationalSuffix(target);
  const targetStrippedLower = targetStripped.toLowerCase();
  const targetCollapsed = collapseInitialDots(targetStripped).toLowerCase();
  const targetParts = targetCollapsed.split(/\s+/).filter(Boolean);
  const targetSurname = targetParts[targetParts.length - 1] || '';
  const targetRawSurname = (targetStripped.split(/\s+/).filter(Boolean).pop() || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const capSurnameRe =
    targetRawSurname && targetSurname.length >= 4
      ? new RegExp(`(?<![A-Za-z0-9])${targetRawSurname}(?:['’]s)?(?![A-Za-z0-9])`)
      : null;
  const diffFirstSurnameRe =
    targetRawSurname && targetSurname.length >= 4
      ? new RegExp(`\\b((?:[A-Z]\\.){1,3}|[A-Z][A-Za-z'-]*[A-Za-z])\\s+${targetRawSurname}\\b`, 'g')
      : null;

  const candidateOthers = getCachedCandidatePlayerEntries(rosterPlayerNames);

  const doesClauseMentionContextualTargetSurname = clause => {
    if (!capSurnameRe) return false;
    // Match capitalized surname ("Green left...", "Green's back...") once target full name has already been introduced,
    // while strictly rejecting team/place/idiom phrases ("Green Bay", "Green Wave", "Green Room", "NFC West", "AFC West")
    if (!capSurnameRe.test(clause)) return false;
    if (
      /\b(?:Green\s+(?:Bay|Wave|Room|Light|Zone|Berets?)|(?:NFC|AFC)\s+(?:West|North|South|East)|West\s+(?:Coast|Virginia)|White\s+House|New\s+York|Long\s+(?:Island|Beach|Snapper))\b/.test(
        clause
      )
    ) {
      const strippedPlaces = clause.replace(
        /\b(?:Green\s+(?:Bay|Wave|Room|Light|Zone|Berets?)|(?:NFC|AFC)\s+(?:West|North|South|East)|West\s+(?:Coast|Virginia)|White\s+House|New\s+York|Long\s+(?:Island|Beach|Snapper))\b/g,
        ' '
      );
      if (!capSurnameRe.test(strippedPlaces)) return false;
    }
    // Reject if preceded by a different capitalized first name (e.g. "A.J. Green" or "Quinnen Williams")
    const diffFirstMatch = [...clause.matchAll(diffFirstSurnameRe)];
    if (diffFirstMatch.length > 0) {
      const targetFirst = (targetParts[0] || '').replace(/\./g, '');
      const hasValidOrNeutral = diffFirstMatch.some(m => {
        const f = collapseInitialDots(m[1]).toLowerCase().replace(/\./g, '');
        return f === targetFirst || NON_FIRST_NAME_STOPWORDS.has(f);
      });
      if (!hasValidOrNeutral) return false;
    }
    return true;
  };

  const mentionsOtherNamedPlayer = clause => {
    // Fast check for explicit teammate transition phrases or other roster names
    if (/\bfellow\s+(?:wr|rb|te|cb|dt|de|dl|lb|ol|ot|s|qb)s?\b/i.test(clause) && !doesClauseMentionPlayer(clause, target)) {
      return true;
    }
    for (const other of candidateOthers) {
      if (other.strippedLower === targetStrippedLower) continue;
      const allowOtherSurname = Boolean(other.surname && other.surname !== targetSurname);
      if (doesClauseMentionPlayer(clause, other.name, { allowSurname: allowOtherSurname })) return true;
    }
    // Also detect capitalized "First Last (injury)", "C.J. West", or "WR First Last" for non-target players
    const explicitOtherMatches = [
      ...clause.matchAll(/\b((?:(?:[A-Z]\.){2,3}|[A-Z]{2}|[A-Z][a-z'.-]+)\s+[A-Z][a-z'.-]+)\s*(?:\([a-zA-Z /,-]{3,24}\))?/g)
    ];
    for (const m of explicitOtherMatches) {
      const pair = collapseInitialDots(m[1]).toLowerCase();
      if (SCOPE_NON_PLAYER_PAIRS.has(pair)) continue;
      if (pair !== targetCollapsed && !targetCollapsed.includes(pair) && !pair.includes(targetCollapsed)) {
        if (
          /\([a-z /,-]{3,24}\)|\b(?:wr|rb|te|cb|dt|de|dl|lb|qb|ot|og|ol|saf|db|k|p)\b/i.test(m[0]) ||
          /\b(?:expecting|ruled out|is inactive|was inactive|sidelined|placed|place\b[^.;]{0,40}\bon\s+(?:injured\s+reserve|ir\b)|need surgery|requires surgery|miss|injured\s+reserve|promoted|signed|waived|released|activated)\b/i.test(
            clause
          )
        ) {
          return true;
        }
      }
    }
    return false;
  };

  const FINITE_CLAUSE_PREDICATE_RE =
    /\b(?:is|was|are|were|has|had|left|exited|departed|suffered|sustained|missed|practiced|returned|played|ruled|rule|rules|remains|can['’]?t|cannot|won['’]?t|will|would|could|should|didn['’]?t|did\s+not|battled|dealing|sat\s+out|logged|upgraded|downgraded|aggravated|out|doubtful|questionable|inactive|active|dnp|limited|full\s+participant|cleared|sidelined|named|gets?|making|starting|expected|set\s+to|slated\s+to|likely\s+to|unlikely\s+to|to\s+(?:start|play|miss|sit|return|open|fill\s+in|step\s+in|replace)|clearing\s+the\s+way|paving\s+the\s+way|opening\s+the\s+door|meaning|means?|leaves?|leaving|opens?|puts?|putting|result(?:s|ed|ing)?|taking\s+(?:over|first[- ]team|starting))\b/i;

  const splitIndependentPlayerCommaClauses = segment => {
    // Only split comma-separated independent clauses when BOTH sides have their own finite verb or wire status/role predicate
    // and the right side starts with a capitalized player/position subject (preserving shared-predicate lists
    // like "hopeful to get Deebo Samuel, Trent Williams, and CJ West back to practice on Wednesday").
    if (!segment.includes(',')) return [segment];
    const commaBoundaryRe =
      /,\s+(?=(?:and\s+)?(?:(?:fellow|WR|RB|FB|CB|DT|DE|DL|LB|TE|QB|OT|OG|OL|S|DB|K|P)\s+)?[A-Z][a-zA-Z'.-]+)/g;
    const cuts = [0];
    let m;
    while ((m = commaBoundaryRe.exec(segment)) !== null) {
      const prevStart = cuts[cuts.length - 1];
      const leftPart = segment.slice(prevStart, m.index).trim();
      const rightStart = m.index + m[0].length;
      const rightFull = segment.slice(rightStart).trim();
      const rightNextComma = rightFull.indexOf(',');
      const rightHead = rightNextComma >= 0 ? rightFull.slice(0, rightNextComma) : rightFull;
      if (FINITE_CLAUSE_PREDICATE_RE.test(leftPart) && FINITE_CLAUSE_PREDICATE_RE.test(rightHead)) {
        cuts.push(rightStart);
      }
    }
    if (cuts.length === 1) return [segment];
    const out = [];
    for (let i = 0; i < cuts.length; i++) {
      const start = cuts[i];
      const end = i + 1 < cuts.length ? cuts[i + 1] : segment.length;
      const piece = segment.slice(start, end).replace(/,\s*$/, '').trim();
      if (piece) out.push(piece);
    }
    return out.length > 0 ? out : [segment];
  };

  // Split mid-sentence subordinate causal/temporal/replacement clauses ("Mac Jones making his first start
  // after Brock Purdy was ruled out with an ankle injury", "Mac Jones to start for Brock Purdy, who...",
  // "Mac Jones waiting in the wings in the event Purdy isn't able to play") ONLY when the left and right sides
  // separate the target player from a DIFFERENT named player (never splitting single-player clauses or shared lists).
  const SUBORDINATE_MULTI_PLAYER_BOUNDARY_RE =
    /\s+(?=(?:after|because|since|as|following|with|when|if|unless|once|in\s+the\s+event|in\s+place\s+of|replacing|filling\s+in\s+for|stepping\s+in\s+for|behind|instead\s+of|for)\s+(?:(?:the\s+(?:[a-z0-9]+)(?:['’]s)?\s+)?(?:(?:QB|RB|FB|WR|TE|OL|OT|OG|C|DL|DE|DT|NT|EDGE|LB|CB|DB|S|K|P|quarterback|running\s+back|receiver|wideout|tight\s+end|tackle|guard|center|cornerback|linebacker|safety|starter|veteran|rookie)\s+)?[A-Z][a-zA-Z'.-]+))/gi;

  const splitSubordinateMultiPlayerClauses = segment => {
    const segStr = String(segment || '');
    if (!segStr) return [];
    const segHasTarget =
      doesClauseMentionPlayer(segStr, target) ||
      (anyTargetMentioned && doesClauseMentionContextualTargetSurname(segStr));
    if (!segHasTarget || !mentionsOtherNamedPlayer(segStr)) {
      return [segStr];
    }
    const cuts = [0];
    let m;
    SUBORDINATE_MULTI_PLAYER_BOUNDARY_RE.lastIndex = 0;
    while ((m = SUBORDINATE_MULTI_PLAYER_BOUNDARY_RE.exec(segStr)) !== null) {
      const prevStart = cuts[cuts.length - 1];
      const leftPart = segStr.slice(prevStart, m.index).trim();
      const rightStart = m.index + m[0].length;
      const rightPart = segStr.slice(rightStart).trim();
      if (!leftPart || !rightPart) continue;
      const leftHasTarget =
        doesClauseMentionPlayer(leftPart, target) ||
        (anyTargetMentioned && doesClauseMentionContextualTargetSurname(leftPart));
      const rightHasTarget =
        doesClauseMentionPlayer(rightPart, target) ||
        (anyTargetMentioned && doesClauseMentionContextualTargetSurname(rightPart));
      if (
        (leftHasTarget && !rightHasTarget && mentionsOtherNamedPlayer(rightPart)) ||
        (!leftHasTarget && rightHasTarget && mentionsOtherNamedPlayer(leftPart))
      ) {
        cuts.push(rightStart);
      }
    }
    if (cuts.length === 1) return [segStr];
    const out = [];
    for (let i = 0; i < cuts.length; i++) {
      const start = cuts[i];
      const end = i + 1 < cuts.length ? cuts[i + 1] : segStr.length;
      const piece = segStr.slice(start, end).trim();
      if (piece) out.push(piece);
    }
    return out.length > 0 ? out : [segStr];
  };

  // Split dual-player transaction headlines/sentences joined by comma or "and" + a distinct roster verb:
  // e.g. "49ers promote WR Brandin Cooks from the practice squad, place DL C.J. West on IR"
  // or   "The 49ers placed DL CJ West on injured reserve and promoted WR Brandin Cooks to the active roster"
  const DUAL_TX_VERB_BOUNDARY_RE =
    /(?:,\s+(?:and\s+)?|\s+and\s+)(?=(?:(?:also|then)\s+)?(?:place[ds]?|puts?|mov(?:e|es|ed)|sen(?:d|ds|t)|transfer(?:s|red)?|promot(?:e|es|ed)|sign(?:s|ed)?|re-?sign(?:s|ed)?|elevat(?:e|es|ed)|activat(?:e|es|ed)|reinstat(?:e|es|ed)|designat(?:e|es|ed)|waiv(?:e|es|ed)|releas(?:e|es|ed)|cuts?|claim(?:s|ed)?|acquir(?:e|es|ed)|trad(?:e|es|ed)|add(?:s|ed)?)\b)/gi;

  const splitDualPlayerTransactionClauses = segment => {
    const segStr = String(segment || '');
    if (!segStr) return [];
    const segHasTarget =
      doesClauseMentionPlayer(segStr, target) ||
      (anyTargetMentioned && doesClauseMentionContextualTargetSurname(segStr));
    if (!segHasTarget || !mentionsOtherNamedPlayer(segStr)) {
      return [segStr];
    }
    const cuts = [0];
    let m;
    DUAL_TX_VERB_BOUNDARY_RE.lastIndex = 0;
    while ((m = DUAL_TX_VERB_BOUNDARY_RE.exec(segStr)) !== null) {
      const prevStart = cuts[cuts.length - 1];
      const leftPart = segStr.slice(prevStart, m.index).trim();
      const rightStart = m.index + m[0].length;
      const rightPart = segStr.slice(rightStart).trim();
      if (!leftPart || !rightPart) continue;
      const leftHasTarget =
        doesClauseMentionPlayer(leftPart, target) ||
        (anyTargetMentioned && doesClauseMentionContextualTargetSurname(leftPart));
      const rightHasTarget =
        doesClauseMentionPlayer(rightPart, target) ||
        (anyTargetMentioned && doesClauseMentionContextualTargetSurname(rightPart));
      if (
        (leftHasTarget && !rightHasTarget && mentionsOtherNamedPlayer(rightPart)) ||
        (!leftHasTarget && rightHasTarget && mentionsOtherNamedPlayer(leftPart))
      ) {
        cuts.push(rightStart);
      }
    }
    if (cuts.length === 1) return [segStr];
    const out = [];
    for (let i = 0; i < cuts.length; i++) {
      const start = cuts[i];
      const end = i + 1 < cuts.length ? cuts[i + 1] : segStr.length;
      const piece = segStr.slice(start, end).replace(/,\s*$/, '').trim();
      if (piece) out.push(piece);
    }
    return out.length > 0 ? out : [segStr];
  };

  // Split comma-coordinated / result / replacement clauses with lowercase subjects or pronouns
  // (e.g. "However, it now looks like Wallace will not play in Sunday's NFC West tilt, and his likely absence
  // would result in Emmanuel Forbes starting opposite Trent McDuffie at outside cornerback.")
  // ONLY when the left half already has a finite predicate (never splitting shared-subject lists like
  // "Deebo Samuel, Trent Williams, and C.J. West will not play") AND left/right cleanly separate the target
  // from a different named player.
  const COORDINATED_MULTI_PLAYER_BOUNDARY_RE =
    /(?:,\s+(?=(?:and|but|so|yet|while|whereas|though|although|which|leaving|meaning|forcing|allowing|giving|putting|thrusting|clearing|paving|opening|prompting|resulting)\b)|\s+and\s+(?=(?:(?:his|her|their)\s+(?:likely\s+|expected\s+|possible\s+|potential\s+)?(?:absence|injury|status|sidelining)|in\s+(?:his|her|their)\s+(?:place|absence|stead)|that\s+(?:leaves|means|opens|puts|would|could|should))\b))/gi;

  const splitCoordinatedMultiPlayerClauses = segment => {
    const segStr = String(segment || '');
    if (!segStr) return [];
    const segHasTarget =
      doesClauseMentionPlayer(segStr, target) ||
      (anyTargetMentioned && doesClauseMentionContextualTargetSurname(segStr));
    if (!segHasTarget || !mentionsOtherNamedPlayer(segStr)) {
      return [segStr];
    }
    const cuts = [0];
    let m;
    COORDINATED_MULTI_PLAYER_BOUNDARY_RE.lastIndex = 0;
    while ((m = COORDINATED_MULTI_PLAYER_BOUNDARY_RE.exec(segStr)) !== null) {
      const prevStart = cuts[cuts.length - 1];
      const leftPart = segStr.slice(prevStart, m.index).trim();
      const rightStart = m.index + m[0].length;
      const rightPart = segStr.slice(rightStart).trim();
      if (!leftPart || !rightPart) continue;
      if (!FINITE_CLAUSE_PREDICATE_RE.test(leftPart) || !FINITE_CLAUSE_PREDICATE_RE.test(rightPart)) continue;
      const leftHasTarget =
        doesClauseMentionPlayer(leftPart, target) ||
        (anyTargetMentioned && doesClauseMentionContextualTargetSurname(leftPart));
      const rightHasTarget =
        doesClauseMentionPlayer(rightPart, target) ||
        (anyTargetMentioned && doesClauseMentionContextualTargetSurname(rightPart));
      if (
        (leftHasTarget && !rightHasTarget && mentionsOtherNamedPlayer(rightPart)) ||
        (!leftHasTarget && rightHasTarget && mentionsOtherNamedPlayer(leftPart))
      ) {
        cuts.push(rightStart);
      }
    }
    if (cuts.length === 1) return [segStr];
    const out = [];
    for (let i = 0; i < cuts.length; i++) {
      const start = cuts[i];
      const end = i + 1 < cuts.length ? cuts[i + 1] : segStr.length;
      const piece = segStr.slice(start, end).replace(/,\s*$/, '').trim();
      if (piece) out.push(piece);
    }
    return out.length > 0 ? out : [segStr];
  };

  const CORRESPONDING_MOVE_PIVOT_RE =
    /^\s*(?:in\s+(?:a\s+)?corresponding\s+moves?|in\s+(?:other|related|separate)\s+(?:roster\s+)?moves?|correspondingly|to\s+(?:make|clear|create)\s+(?:room|a\s+roster\s+spot)|meanwhile)\b/i;

  const kept = [];
  let activeSubjectIsTarget = false;
  let anyTargetMentioned = false;

  for (const sent of sentences) {
    // Also split compound contrast clauses, trailing participial impact/replacement clauses
    // ("..., boosting hopes for Brock Purdy's offense", "..., clearing the way for Mac Jones to start"),
    // teammate-reaction clauses ("Brock Purdy, Trent Williams, and George Kittle react to Mike Evans' return to practice"),
    // dual-player transaction clauses, independent multi-player comma clauses, subordinate & coordinated multi-player clauses
    const contrastParts = sent
      .split(
        /,\s*(?=(?:(?:[Ww]hile|[Ww]hereas|[Bb]ut|[Tt]hough|[Aa]lthough|[Ss]o)\s+(?:(?:fellow|WR|RB|CB|DT|DE|LB|TE|QB|OT|OL|DL|S)\s+)?[A-Z]|(?:boosting|helping|giving|opening|leaving|affecting|impacting|forcing|allowing|benefiting|hurting|creating|putting|keeping|clearing|paving|meaning|setting\s+up|prompting|leading)\b))/
      )
      .flatMap(seg =>
        seg.split(
          /\s+(?=(?:react(?:s|ed|ing)?\s+to|weigh(?:s|ed|ing)?\s+in\s+on|share(?:s|d|ing)?\s+(?:their\s+|his\s+)?thoughts\s+on|comment(?:s|ed|ing)?\s+on|speak(?:s|ing)?\s+(?:on|about)|talk(?:s|ed|ing)?\s+about|discuss(?:es|ed|ing)?\s+(?:the\s+)?(?:impact|return|recovery|injury|status|absence|comeback)\s+of)\b)/i
        )
      )
      .map(p => p.trim())
      .filter(Boolean);
    const parts = contrastParts
      .flatMap(splitDualPlayerTransactionClauses)
      .flatMap(splitIndependentPlayerCommaClauses)
      .flatMap(splitCoordinatedMultiPlayerClauses)
      .flatMap(splitSubordinateMultiPlayerClauses);

    for (const clause of parts) {
      const hasTarget =
        doesClauseMentionPlayer(clause, target) ||
        (anyTargetMentioned && doesClauseMentionContextualTargetSurname(clause));

      if (hasTarget) {
        kept.push(clause);
        activeSubjectIsTarget = true;
        anyTargetMentioned = true;
      } else if (activeSubjectIsTarget) {
        if (CORRESPONDING_MOVE_PIVOT_RE.test(clause)) {
          // "In a corresponding move, ..." / "To make room, ..." pivots to a DIFFERENT player's roster move!
          activeSubjectIsTarget = false;
          continue;
        }
        const isTeammateConsolationBackRef =
          /\b(?:hug(?:s|ged|ging)?|consol(?:e|es|ed|ing)|embrac(?:e|es|ed|ing)|check(?:s|ed|ing)?\s+on|encourag(?:e|es|ed|ing)|pray(?:s|ed|ing)?\s+for|gathered\s+around|walked\s+over\s+to|came\s+over\s+to)\b[\s\S]{0,36}\b(?:him|his)\b/i.test(
            clause
          );
        if (isTeammateConsolationBackRef) {
          // Teammate consolation referring back to our injured target ("Trent Williams walked over to hug him"):
          // keep `activeSubjectIsTarget = true` so subsequent injury-detail sentences stay scoped to target!
        } else if (mentionsOtherNamedPlayer(clause)) {
          activeSubjectIsTarget = false;
        } else {
          kept.push(clause);
        }
      }
    }
  }

  if (anyTargetMentioned) {
    const seenClauses = new Set();
    const dedupedKept = [];
    for (const c of kept) {
      const normKey = c.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64);
      if (!normKey || seenClauses.has(normKey)) continue;
      seenClauses.add(normKey);
      dedupedKept.push(c.replace(/\s*\.\.(?!\.)\s*/g, '. '));
    }
    return dedupedKept.join(' ').replace(/\s+/g, ' ').trim();
  }
  // If no competing player was named anywhere in `text`, preserve `text` (standalone single-player note)
  const anyOtherAnywhere = sentences.some(s => mentionsOtherNamedPlayer(s));
  return anyOtherAnywhere ? '' : text.replace(/\s*\.\.(?!\.)\s*/g, '. ').replace(/\s+/g, ' ').trim();
}

const NEG_CONTRACTION_SRC = `(?:isn|aren|wasn|weren|didn|doesn|don|won|hasn|haven|wouldn|couldn|shouldn|can)['’]?t`;

const PLACED_ON_IR_NEGATION_OR_SPECULATION_RE = new RegExp(
  `\\b(?:not\\s+(?:yet\\s+)?(?:clear|sure|certain|decided|placed|going|headed|heading|moving|expected|likely|planning)|${NEG_CONTRACTION_SRC}\\s+(?:yet\\s+)?(?:been\\s+|be\\s+)?(?:placed|put|moved|sent|going|headed|heading|moving|expected\\s+to\\s+(?:be\\s+placed|go|head|land))|never\\s+(?:placed|put|moved|sent)|avoid(?:s|ed|ing)?\\s+(?:being\\s+)?(?:placed|put|moved|sent|going|headed|landing|a\\s+stint|injured\\s+reserve|ir\\b)|without\\s+(?:being\\s+)?(?:placed|going|heading|landing)\\s+(?:on|to)\\s+(?:the\\s+)?(?:injured\\s+reserve|ir\\b)|no\\s+plans\\s+to\\s+(?:place|put|move|send)|unlikely\\s+to\\s+(?:be\\s+placed|go|head|land)|(?:if|whether|unless)\\b[^.;]{0,55}\\b(?:place[ds]?|put|move[ds]?|send[s]?|go(?:es|ing)?|head(?:s|ed|ing)?|land(?:s|ed|ing)?)\\b[^.;]{0,45}\\b(?:injured\\s+reserve|ir\\b)|(?:could|might|may|would|should|will)\\s+(?:the\\s+)?[a-z0-9'’.-]+(?:\\s+[a-z0-9'’.-]+){0,2}\\s+(?:place|put|move|send)\\b[^.;]{0,45}\\b(?:injured\\s+reserve|ir\\b)|(?:could|might|may|would|should)\\s+(?:still\\s+|soon\\s+|potentially\\s+|eventually\\s+)?(?:be\\s+)?(?:placed|put|moved|sent|go|head|land|face|facing|wind\\s+up|end\\s+up)\\b[^.;]{0,45}\\b(?:injured\\s+reserve|ir\\b)|candidate\\s+(?:for|to\\s+(?:be\\s+placed\\s+on|go\\s+on|land\\s+on))\\s+(?:the\\s+)?(?:injured\\s+reserve|ir\\b)|facing\\s+a\\s+(?:possible\\s+|potential\\s+)?stint\\s+on\\s+(?:the\\s+)?(?:injured\\s+reserve|ir\\b)|since\\s+(?:being\\s+)?(?:placed|put|going|landing)\\s+on\\s+(?:the\\s+)?(?:injured\\s+reserve|ir\\b)|(?:activated|designated\\s+to\\s+return|designated\\s+for\\s+return|return(?:s|ed|ing)?|coming|opened\\b[^.;]{0,48}\\bwindow|removed|reinstated)\\b[^.;]{0,55}\\b(?:from|off)\\s+(?:the\\s+)?(?:injured\\s+reserve|ir\\b))\\b`,
  'i'
);

const PLACED_ON_IR_AFFIRMATIVE_RE =
  /\b(?:(?:plac(?:e[sd]?|ing)|put(?:s|ting)?|mov(?:e[sd]?|ing)|sen(?:t|ds?|ding)|transfer(?:s|red|ring)?)\s+(?:[a-z0-9'.()-]+\s+){0,7}(?:on|onto|to)\s+(?:the\s+)?(?:season[- ]ending\s+)?(?:injured\s+reserve|ir\b)|(?:is|was|has\s+been|were|are|being)\s+(?:placed|put|moved|sent|transferred)\s+(?:on|onto|to)\s+(?:the\s+)?(?:season[- ]ending\s+)?(?:injured\s+reserve|ir\b)|(?:heads?|headed|heading|goes|going|lands?|landed|landing)\s+(?:to|on|onto)\s+(?:the\s+)?(?:season[- ]ending\s+)?(?:injured\s+reserve|ir\b))\b/i;

const PLACED_ON_IR_HISTORICAL_RE =
  /\b(?:placed|put|moved|sent|went|headed|landed)\b[^.;]{0,55}\b(?:injured\s+reserve|ir\b)[^.;]{0,45}\b(?:earlier\s+this\s+(?:season|year)|back\s+in\s+(?:august|september|october|november|week\s*\d+)|in\s+(?:preseason|training\s+camp|august|september)|ahead\s+of\s+week\s*1\b)\b/i;

const PLACED_ON_IR_ACTIVE_OBJECT_RE =
  /\b(?:plac(?:e[sd]?|ing)|put(?:s|ting)?|mov(?:e[sd]?|ing)|sen(?:t|ds?|ding)|transfer(?:s|red|ring)?)\s+([^.;!?]{2,80}?)\s+(?:on|onto|to)\s+(?:the\s+)?(?:season[- ]ending\s+)?(?:injured\s+reserve|ir\b)/gi;

const PLACED_ON_IR_PASSIVE_OR_INTRANSITIVE_RE =
  /\b(?:(?:is|was|has\s+been|were|are|being)\s+(?:placed|put|moved|sent|transferred)|(?:heads?|headed|heading|goes|going|lands?|landed|landing))\s+(?:to|on|onto)\s+(?:the\s+)?(?:season[- ]ending\s+)?(?:injured\s+reserve|ir\b)/gi;

const PLACED_ON_IR_PRESENT_MODAL_GUARD_RE = new RegExp(
  `\\b(?:will|would|could|might|may|should|to|not|without|before|avoid(?:s|ed|ing)?|consider(?:s|ed|ing)?|weigh(?:s|ed|ing)?|mull(?:s|ed|ing)?|contemplat(?:e[sd]?|ing)|${NEG_CONTRACTION_SRC}|whether|if|unless|expected\\s+to|likely\\s+to|plans?\\s+to|planning\\s+to)\\s+(?:yet\\s+)?(?:be\\s+|been\\s+)?(?:plac(?:e[sd]?|ing)|put(?:s|ting)?|mov(?:e[sd]?|ing)|sen(?:t|ds?|ding)|transfer(?:s|red|ring)?)\\b`,
  'i'
);

/**
 * Detects an unambiguous, non-speculative, non-historical statement that a player has been
 * placed on Injured Reserve (active voice like "The 49ers placed DL CJ West on injured reserve",
 * "placed safety Malik Mustapha on injured reserve", or passive/headline "Malik Mustapha heads to IR").
 *
 * When `playerName` is supplied, enforces syntactic target-player binding so corresponding-move
 * articles ("49ers promote WR Brandin Cooks from the practice squad, place DL C.J. West on IR")
 * can NEVER falsely trigger IR placement for the non-IR player.
 */
export function hasPlacedOnIrSignal(
  beatNote = '',
  { currentWeek = null, lastCompletedWeek = null, playerName = '', rosterPlayerNames = [] } = {}
) {
  if (!beatNote) return false;
  const curWk = Number.isFinite(Number(currentWeek)) && Number(currentWeek) >= 1 ? Number(currentWeek) : null;
  const prevWk =
    Number.isFinite(Number(lastCompletedWeek)) && Number(lastCompletedWeek) >= 1
      ? Number(lastCompletedWeek)
      : curWk && curWk > 1
        ? curWk - 1
        : null;
  const target = String(playerName || '').trim();
  const textToInspect =
    target && Array.isArray(rosterPlayerNames) && rosterPlayerNames.length > 0
      ? scopeBeatTextToPlayer(beatNote, target, rosterPlayerNames)
      : beatNote;
  if (!textToInspect) return false;

  const norm = stripInitialAndHonorificDots(textToInspect);
  // Split keeping `?` attached to interrogative sentences so questions ("Could the 49ers place X on IR?") are rejected!
  const sentences = norm
    .split(/(?:(?<![0-9])[.!]+(?=\s|$)|(?<=\?)(?=\s|$)|\n+|\s+[—–|]\s+)/)
    .map(s => s.trim())
    .filter(Boolean);

  for (const sent of sentences) {
    if (/\?\s*$/.test(sent)) continue;
    if (PLACED_ON_IR_NEGATION_OR_SPECULATION_RE.test(sent)) continue;
    if (PLACED_ON_IR_HISTORICAL_RE.test(sent)) continue;
    // Reject historical week recaps (e.g. "was placed on IR in Week 4" when current week is 14)
    if (prevWk) {
      const wkMatches = [...sent.matchAll(/\b(?:in|before|ahead\s+of|after)\s+week\s*(\d{1,2})\b/gi)];
      const isHistoricalWeekPlacement = wkMatches.some(m => {
        const refWk = Number(m[1]);
        return Number.isFinite(refWk) && refWk >= 1 && refWk < prevWk;
      });
      if (isHistoricalWeekPlacement) continue;
    }

    if (!target) {
      if (!PLACED_ON_IR_AFFIRMATIVE_RE.test(sent)) continue;
      return true;
    }

    // Player-bound mode: verify syntactically that `target` IS the grammatical object/subject of the IR verb!
    // 1. Active voice: "placed/place/put/moved/sent <OBJECT> on/to IR"
    PLACED_ON_IR_ACTIVE_OBJECT_RE.lastIndex = 0;
    let activeMatch;
    while ((activeMatch = PLACED_ON_IR_ACTIVE_OBJECT_RE.exec(sent)) !== null) {
      const prefixWindow = sent.slice(Math.max(0, activeMatch.index - 28), activeMatch.index + 12);
      if (PLACED_ON_IR_PRESENT_MODAL_GUARD_RE.test(prefixWindow)) continue;
      const obj = String(activeMatch[1] || '').trim();
      if (doesClauseMentionPlayer(obj, target, { allowSurname: true })) {
        return true;
      }
      // Bare pronoun object ("placed him on IR") is valid ONLY when no competing player is named in this sentence
      // and target is established in this sentence or sole subject of the note.
      if (/^(?:him|himself)$/i.test(obj)) {
        const beforeVerb = sent.slice(0, activeMatch.index);
        const targetInSent = doesClauseMentionPlayer(beforeVerb, target, { allowSurname: true });
        const hasOtherNamed = /\b(?:(?:[A-Z]\.){2,3}|[A-Z]{2}|[A-Z][a-z'.-]+)\s+[A-Z][a-z'.-]+\b/.test(
          beforeVerb.replace(new RegExp(target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '')
        );
        if (targetInSent || !hasOtherNamed) {
          return true;
        }
      }
    }

    // 2. Passive / intransitive voice: "<SUBJECT> is/was placed on IR" or "<SUBJECT> heads/headed/goes/lands on IR"
    PLACED_ON_IR_PASSIVE_OR_INTRANSITIVE_RE.lastIndex = 0;
    let passiveMatch;
    while ((passiveMatch = PLACED_ON_IR_PASSIVE_OR_INTRANSITIVE_RE.exec(sent)) !== null) {
      const beforeVerb = sent.slice(0, passiveMatch.index).trim();
      // Take the immediate subject clause after the last comma/conjunction unless comma is a short position/injury appositive
      const clauses = beforeVerb.split(/,\s+(?!(?:who|which)\b)|(?:\s+and\s+|\s+while\s+|\s+but\s+)/i);
      const immediateSubj = String(clauses[clauses.length - 1] || beforeVerb).trim();
      if (doesClauseMentionPlayer(immediateSubj, target, { allowSurname: true })) {
        return true;
      }
      if (/^(?:he|who)$/i.test(immediateSubj) && doesClauseMentionPlayer(beforeVerb, target, { allowSurname: true })) {
        return true;
      }
    }
  }
  return false;
}

export const DIAGNOSTIC_RULED_OUT_OBJECT_RE =
  /\bruled\s+out\s+(?:a\s+|an\s+|any\s+|the\s+(?:possibility|risk|fear|chance)\s+of\s+(?:a\s+|an\s+)?|all\s+)?(?:major\s+|serious\s+|significant\s+|severe\s+|structural\s+|season[- ]ending\s+|long[- ]term\s+)?(?:torn\s+|ruptured\s+|broken\s+|fractured\s+|dislocated\s+|sprained\s+|strained\s+)?(?:acl|mcl|pcl|lcl|achilles|meniscus|labrum|patellar|pectoral|pec|ligament|tendon|bone|collarbone|clavicle|fibula|tibia|foot|ankle|knee|wrist|hand|rib|ribs|shoulder|concussion|head\s+injury|tear|rupture|fracture|break|dislocation|structural\s+damage|damage|surgery|major\s+injury|serious\s+injury|significant\s+injury|season[- ]ending\s+injury|setback|anything\s+(?:major|serious|structural))\b/gi;

const FUTURE_TEMPORAL_HORIZON_BASE_RE =
  /\b(?:next\s+week|the\s+following\s+week|in\s+the\s+coming\s+weeks?|in\s+(?:a\s+couple\s+(?:of\s+)?|two|2|three|3|several)\s+weeks?|later\s+this\s+month|next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday)|in\s+(?:the\s+)?(?:playoffs?|postseason)|for\s+(?:the\s+)?(?:playoffs?|postseason))\b/i;

const BYE_NEXT_WEEK_EXEMPTION_RE =
  /\b(?:following|coming\s+off|after)\s+(?:the\s+|their\s+|his\s+|[a-z']+['’]s\s+)?bye\b/i;

function hasFutureTemporalHorizon(text = '', currentWeek = null, { allowByeNextWeek = false } = {}) {
  const s = String(text || '');
  if (!s) return false;
  if (FUTURE_TEMPORAL_HORIZON_BASE_RE.test(s)) {
    if (allowByeNextWeek && /\bnext\s+week\b/i.test(s) && BYE_NEXT_WEEK_EXEMPTION_RE.test(s)) {
      // e.g. "on track to play next week following their bye" refers to the upcoming game
    } else {
      return true;
    }
  }
  const curWk = Number.isFinite(Number(currentWeek)) && Number(currentWeek) > 0 ? Number(currentWeek) : null;
  if (curWk !== null) {
    const wkMatches = [
      ...s.matchAll(
        /\b(?:in|for|until|by|ahead\s+of|starting|beginning|targeting|eyeing|aiming\s+for)\s+week\s*(\d{1,2})\b/gi
      )
    ];
    if (wkMatches.some(m => Number(m[1]) > curWk)) {
      return true;
    }
  }
  return false;
}

const NEGATED_OR_PREVENTIVE_SETBACK_SCRUB_RE = new RegExp(
  `\\b(?:no|without\\s+(?:a|an|any)|avoid(?:s|ed|ing)?\\s+(?:a|an|any)|free\\s+of|barring\\s+(?:a|an|any)|prevent(?:s|ed|ing)?\\s+(?:a|an|any)|risk\\s+of\\s+(?:a|an|any)|fear\\s+of\\s+(?:a|an|any)|(?:if|should)\\s+(?:he|she|they)\\s+(?:suffer|have|experience)s?\\s+(?:a|an|any)|(?:didn['’]?t|did\\s+not|doesn['’]?t|does\\s+not|hasn['’]?t|has\\s+not|haven['’]?t|have\\s+not|won['’]?t|will\\s+not)\\s+(?:suffer|have|experience)\\s+(?:a|an|any)|not\\s+(?:a|an|any))\\s+(?:late[- ]week\\s+|new\\s+|further\\s+|major\\s+|significant\\s+)?setbacks?\\b`,
  'gi'
);

const NEGATED_OR_PREVENTIVE_REAGGRAVATION_SCRUB_RE = new RegExp(
  `\\b(?:without|avoid(?:s|ed|ing)?|prevent(?:s|ed|ing)?|no\\s+sign\\s+of|no\\s+risk\\s+of|risk\\s+of|fear\\s+of|hoping\\s+not\\s+to|trying\\s+not\\s+to|not\\s+to|(?:not|${NEG_CONTRACTION_SRC}|did\\s+not|does\\s+not|has\\s+not|have\\s+not|will\\s+not|never)\\s+(?:yet\\s+)?)\\s*(?:re-?aggravat(?:e|ed|es|ing|ion)|aggravat(?:e|ed|es|ing|ion))\\b`,
  'gi'
);

function scrubNegatedSetbackAndReaggravation(text = '') {
  return String(text || '')
    .replace(NEGATED_OR_PREVENTIVE_SETBACK_SCRUB_RE, 'clear')
    .replace(NEGATED_OR_PREVENTIVE_REAGGRAVATION_SCRUB_RE, 'clear');
}

export function hasAffirmativeRuledOutSignal(
  beatNote = '',
  { currentWeek = null, lastCompletedWeek = null, playerName = '', rosterPlayerNames = [] } = {}
) {
  if (!beatNote) return false;
  if (hasPlacedOnIrSignal(beatNote, { currentWeek, lastCompletedWeek, playerName, rosterPlayerNames })) return true;
  const curWk = Number.isFinite(Number(currentWeek)) && Number(currentWeek) >= 1 ? Number(currentWeek) : null;
  const prevWk =
    Number.isFinite(Number(lastCompletedWeek)) && Number(lastCompletedWeek) >= 1
      ? Number(lastCompletedWeek)
      : curWk && curWk > 1
        ? curWk - 1
        : null;

  // Evaluate sentence-by-sentence so a retrospective prior-game recap sentence
  // (e.g. "with Purdy getting ruled out two days in advance of the contest ... in Week 12"
  // or "after being ruled out for Sunday's win") never fires a current-week RULED_OUT_WEEK clamp!
  const norm = stripInitialAndHonorificDots(beatNote);
  const sentences = norm
    .split(/(?:(?<![0-9])[.!]+(?=\s|$)|(?<=\?)(?=\s|$)|\n+)/)
    .map(s => s.trim())
    .filter(Boolean);

  for (const sent of sentences) {
    if (/\?\s*$/.test(sent)) continue;
    // Skip in-game remainder rulings ("ruled out for the rest/remainder of the game")
    // AND medical diagnostic exclusions ("MRI ruled out a torn ACL", "X-rays ruled out a fracture")!
    const scrubbedRemainder = sent
      .replace(DIAGNOSTIC_RULED_OUT_OBJECT_RE, 'cleared medical test')
      .replace(/\bruled\s+out\s+for\s+the\s+(?:rest|remainder)\s+of\b[^.;,]*/gi, 'exited prior game');

    // Check whether this sentence is explicitly about a completed past game / prior week
    const explicitlyTargetsCurrentWeek = Boolean(
      curWk &&
        new RegExp(
          `\\b(?:ruled\\s+out|will\\s+not\\s+play|won['’]?t\\s+play|will\\s+miss)\\b[^.;]{0,42}\\bweek\\s*${curWk}\\b`,
          'i'
        ).test(scrubbedRemainder)
    );
    const referencesCompletedWeek = (() => {
      if (!prevWk) return false;
      const wkMatches = [...scrubbedRemainder.matchAll(/\bweek\s*(\d{1,2})\b/gi)];
      return wkMatches.some(m => {
        const refWk = Number(m[1]);
        return Number.isFinite(refWk) && refWk >= 1 && refWk <= prevWk;
      });
    })();
    const isRetrospectivePriorGameSentence =
      !explicitlyTargetsCurrentWeek &&
      (referencesCompletedWeek ||
        /\b(?:getting\s+ruled\s+out|after\s+(?:being|getting)\s+ruled\s+out|having\s+been\s+ruled\s+out|after\s+(?:he|she|they)\s+(?:was|were)\s+ruled\s+out|ruled\s+out\s+(?:two|three|a\s+few|\d+)\s+days\s+in\s+advance\s+of\s+(?:the|that)\s+(?:contest|game|matchup)|this\s+past\s+(?:sunday|monday|thursday|saturday)|yesterday['’]?s\s+(?:win|loss|victory|defeat|game|contest)|(?:sunday|monday|thursday|saturday)['’]?s\s+(?:\d+\s*[-–]\s*\d+\s+)?(?:win|loss|victory|defeat|tie)|missing\s+(?:his|a)\s+(?:first|second|third|fourth|fifth|\d+(?:st|nd|rd|th))\s+(?:game|contest)|missed\s+(?:sunday|monday|thursday|saturday|last\s+week|the\s+(?:last|past)\s+(?:game|contest|matchup|week))|sat\s+out\s+(?:sunday|monday|thursday|saturday|last\s+week))\b/i.test(
          scrubbedRemainder
        ));
    if (isRetrospectivePriorGameSentence) continue;

    if (
      (/\bruled out\b/i.test(scrubbedRemainder) ||
        /\brule(?:s|d)?\s+(?:out\s+)?(?:(?:qb|rb|fb|wr|te|ol|ot|og|c|dl|de|dt|nt|edge|lb|ilb|olb|cb|db|s|fs|ss|k|p|ls|quarterback|running\s+back|receiver|wideout|tight\s+end|tackle|guard|center|cornerback|linebacker|safety|starter|veteran|rookie)\s+)?[a-z][a-z'.-]+(?:\s+[a-z][a-z'.-]+){0,3}(?:\s*\([^)]{1,32}\))?\s+out\b/i.test(
          scrubbedRemainder
        )) &&
      !new RegExp(
        `\\b(?:not|${NEG_CONTRACTION_SRC}|hasn['’]?t\\s+been|has\\s+not\\s+been|haven['’]?t|never|neither\\b[^.;]{0,45}|won['’]?t|will\\s+not|yet\\s+to|could|might|may|would|should|avoid(?:s|ed|ing)?\\s+being|escap(?:e|es|ed|ing)\\s+being|in\\s+danger\\s+of\\s+being)\\s*(?:yet\\s+)?(?:been\\s+|be\\s+)?rule(?:d|s)?(?:\\s+[^.;,!?]{1,40})?\\s+out\\b|\\b(?:if|whether|unless)\\b[^.;]{0,36}\\brule(?:d|s)?\\b[^.;]{0,24}\\bout\\b`,
        'i'
      ).test(scrubbedRemainder)
    ) {
      return true;
    }
    const HEDGED_DOUBTFUL_WILL_NOT_PLAY_RE =
      /\b(?:(?:it\s+(?:now\s+)?)?looks?\s+like|appears?(?:\s+that|\s+like)?|seems?\s+(?:like|that)|sounds?\s+like|likely\s+that|probably|trending\s+toward|in\s+danger\s+of|may|might|could)\b[^.;]{0,48}\b(?:will\s+not|won['’]?t)\s+play\b/i;
    if (
      /\b(?:will not|won['’]?t)\s+play\b/i.test(scrubbedRemainder) &&
      !/\b(?:if|whether|unless)\s+(?:he|she|they|[a-z'.-]+)\s+(?:will not|won['’]?t)\s+play\b/i.test(scrubbedRemainder) &&
      !/\b(?:will not|won['’]?t)\s+play\s+(?:a\s+full|every|all|100%|special\s+teams)\b/i.test(scrubbedRemainder) &&
      !HEDGED_DOUBTFUL_WILL_NOT_PLAY_RE.test(scrubbedRemainder)
    ) {
      return true;
    }
    const HEDGED_WILL_MISS_RE =
      /\b(?:(?:it\s+(?:now\s+)?)?looks?\s+like|appears?(?:\s+that|\s+like)?|seems?\s+(?:like|that)|sounds?\s+like|likely\s+that|probably)\b[^.;]{0,48}\bwill\s+miss\b/i;
    const WILL_MISS_PRACTICE_ONLY_RE =
      /\bwill\s+miss\s+(?:(?:monday|tuesday|wednesday|thursday|friday|saturday|today|tomorrow)(?:['’]?s)?\s+|(?:a|an|another|his|their|the|some|a\s+few|a\s+couple(?:\s+of)?|at\s+least\s+one|start\s+of|portion\s+of|time\s+(?:at|in))\s+){0,3}(?:practices?|walk[- ]?throughs?|sessions?|drills?|meetings?|reps|snaps|plays|warm[- ]?ups?|training\s+camp)\b/i;
    if (
      /\bwill miss\s+/i.test(scrubbedRemainder) &&
      !WILL_MISS_PRACTICE_ONLY_RE.test(scrubbedRemainder) &&
      !/\b(?:neither\b[^.;]{0,50}\bwill miss|(?:unlikely|doubtful|not|never|if|whether|unless)\b[^.;]{0,36}\bwill miss|won['’]?t miss|will not miss)\b/i.test(
        scrubbedRemainder
      ) &&
      !HEDGED_WILL_MISS_RE.test(scrubbedRemainder)
    ) {
      return true;
    }
  }
  return false;
}

function stripInitialAndHonorificDots(str = '') {
  return collapseInitialDots(String(str || '').replace(/[’‘]/g, "'"))
    .replace(/\b(a|p)\.m\./gi, '$1m')
    .replace(/\b(jr|sr|st|dr|mr|mrs|ms|vs|approx|qtr|min|sec|mon|tue|tues|wed|thu|thurs|fri|sat|sun|jan|feb|mar|apr|aug|sept|sep|oct|nov|dec)\./gi, '$1');
}

const WINDOW_DEFINITELY_NOT_OPENING_RE = new RegExp(
  `\\b(?:(?:will not|won['’]?t|is not going to|isn['’]?t going to|are not going to|aren['’]?t going to|not going to|aren['’]?t|isn['’]?t|do not plan to|don['’]?t plan to|does not plan to|doesn['’]?t plan to|not expected to|isn['’]?t expected to|unlikely to|no plans to|decided against|opted against|not)\\s+(?:open(?:ing)?|(?:have|see|se|get)\\s+(?:his|her|the|their)\\s+(?:21-day\\s+|ir\\s+|injured\\s+reserve\\s+|pup\\s+)?(?:practice\\s+|return\\s+)?window\\s+opened)\\b[^.;]{0,58}\\b(?:21-day|practice|return|ir|injured reserve)?\\s*window|(?:21-day|practice|return)\\s+window\\s+(?:(?:will not|won['’]?t|is not going to|isn['’]?t going to|is not expected to|isn['’]?t expected to|unlikely to)\\s+(?:be\\s+)?open(?:ed)?|remains?\\s+closed|is\\s+still\\s+closed)|not\\s+(?:yet\\s+)?ready\\s+to\\s+(?:open\\b[^.;]{0,36}\\bwindow|return\\s+to\\s+practice))\\b`,
  'i'
);

export function hasWindowDefinitelyNotOpeningSignal(beatNote = '') {
  if (!beatNote) return false;
  const norm = stripInitialAndHonorificDots(beatNote);
  const sentences = norm
    .split(/(?:(?<![0-9])[.!]+(?=\s|$)|(?<=\?)(?=\s|$)|\n+|;)/)
    .map(s => s.trim())
    .filter(Boolean);
  for (const sent of sentences) {
    if (/\?\s*$/.test(sent)) continue;
    if (/\b(?:if|whether|unless)\b[^.;]{0,42}\b(?:open(?:s|ed|ing)?|window)\b/i.test(sent)) continue;
    if (WINDOW_DEFINITELY_NOT_OPENING_RE.test(sent)) return true;
  }
  return false;
}

const CONFIRMED_OPEN_21D_WINDOW_AFFIRM_RE =
  /\b(?:designated\b[^.;]{0,80}\b(?:to|for)\s+return\b|(?:officially\s+|has\s+|have\s+)?opened\s+(?:the\s+|his\s+|her\s+)?(?:[a-z0-9' -]{0,36}\s+)?(?:21-day\s+|injured\s+reserve\s+|ir\s+|pup\s+)?(?:practice|return)\s+window\b|(?:21-day\s+|injured\s+reserve\s+|ir\s+|pup\s+)?(?:practice|return)\s+window\s+(?:(?:has\s+been\s+|was\s+|is\s+(?:now\s+|officially\s+)?)?opened|is\s+(?:now\s+|officially\s+)?open)\b|21-day\s+window\s+(?:(?:has\s+been\s+|was\s+|is\s+(?:now\s+|officially\s+)?)?opened|is\s+(?:now\s+|officially\s+)?open)\b|had\s+(?:his|her|their)\s+(?:21-day\s+|ir\s+|pup\s+)?(?:practice\s+|return\s+)?window\s+opened\b)/i;

const PROSPECTIVE_OR_NEGATED_21D_WINDOW_RE = new RegExp(
  [
    // Passive-future / infinitive / gerund ("to be designated", "being designated", "to be opened", "being opened")
    `\\b(?:be|being)\\s+(?:designated|opened)\\b`,
    // ANY infinitive or gerund verb before "... window opened" (catches "to see/se/get/have/watch his practice window opened", "seeing/getting/having his practice window opened")
    `\\b(?:to\\s+(?:[a-z']{1,16}\\s+){1,3}|(?:see(?:ing)?|get(?:ting)?|hav(?:e|ing)|watch(?:ing)?)\\s+)(?:his|her|the|their|[a-z'.-]+'s)\\s+(?:[a-z0-9' -]{0,36}\\s+)?window\\s+opened\\b`,
    // Negated open/opened/designated ("not yet open", "isn't open", "has not opened", "haven't designated", "remains closed")
    `\\b(?:not|${NEG_CONTRACTION_SRC}|never|no\\s+longer|yet\\s+to|has\\s+not|have\\s+not|had\\s+not|still\\s+not)\\s+(?:yet\\s+)?(?:been\\s+|be\\s+)?(?:designated|opened|open\\b|had\\s+(?:his|her|the)\\s+(?:[a-z0-9' -]{0,28}\\s+)?window\\s+opened)\\b`,
    `\\b(?:21-day|practice|return)\\s+window\\s+(?:is\\s+|remains?\\s+)?(?:not\\s+(?:yet\\s+)?open|closed|still\\s+closed)\\b`,
    // Prospective, modal, conditional, or uncertainty leads before designate/open/window within the same clause
    `\\b(?:could|might|may|will|would|should|hopeful|hoping|hopes?|plan(?:s|ning)?|expect(?:s|ed|ing)?|likely|unlikely|slated|projected|scheduled|set|poised|aiming|looking|trying|targeting|eyeing|eligible|candidate|on\\s+track|in\\s+line|close\\s+to|nearing|approaching|trending\\s+toward|optimistic|wait(?:ing)?|decid(?:e|ing)|needs?|must)\\b[^.;!?]{0,65}\\b(?:designat(?:e|ed|ing)|open(?:s|ed|ing)?\\b[^.;!?]{0,42}\\bwindow|window\\b[^.;!?]{0,28}\\bopen(?:s|ed|ing)?)\\b`,
    // Conditional / temporal-prerequisite clauses ("if/whether/when/once/until/before/prior to ... designates/opens/window")
    `\\b(?:if|whether|unless|assuming|when|once|until)\\b[^.;!?]{0,48}\\b(?:designat(?:e|ed|es|ing)|open(?:s|ed|ing)?\\b[^.;!?]{0,36}\\bwindow|window\\b[^.;!?]{0,24}\\b(?:is\\s+)?open(?:s|ed|ing)?)\\b`,
    `\\b(?:without\\s+(?:a\\s+designation\\s+(?:to|for)\\s+return|being\\s+designated|opening)|(?:before|prior\\s+to)\\s+(?:being\\s+designated|opening))\\b`,
    // Explicit "not (yet) ready to return to practice"
    `\\bnot\\s+(?:yet\\s+)?ready\\s+to\\s+(?:return\\s+to\\s+practice|open\\b[^.;]{0,36}\\bwindow)\\b`
  ].join('|'),
  'i'
);

/**
 * Strictly determines whether a beat report, ESPN blurb, or transaction line confirms that an IR/PUP player's
 * 21-day practice window HAS ACTUALLY BEEN OPENED (past/present completed action) — NEVER returning true for
 * prospective/future-week projections like "expected to be designated for return from injured reserve in Week 16",
 * "remains on track to se[e] his practice window opened next week ahead of the KC game", or
 * "could open his practice window next week".
 */
export function hasConfirmedOpen21DayIrWindowSignal(rawText = '', { currentWeek = null } = {}) {
  const norm = stripInitialAndHonorificDots(String(rawText || '').trim());
  if (!norm) return false;
  const sentences = norm
    .split(/(?:(?<![0-9])[.!]+(?=\s|$)|(?<=\?)(?=\s|$)|\n+|\s*;\s*)/)
    .map(s => s.trim())
    .filter(Boolean);

  for (const sent of sentences) {
    if (/\?\s*$/.test(sent)) continue;
    // Split on explicit contrast clauses so a negated/prospective half doesn't mask a factual half or vice versa
    const clauses = sent
      .split(/,\s+(?=(?:but|though|although|however|while|whereas)\b)/i)
      .map(c => c.trim())
      .filter(Boolean);
    for (const clause of clauses) {
      if (!CONFIRMED_OPEN_21D_WINDOW_AFFIRM_RE.test(clause)) continue;
      if (hasWindowDefinitelyNotOpeningSignal(clause)) continue;
      if (PROSPECTIVE_OR_NEGATED_21D_WINDOW_RE.test(clause)) continue;

      // Strip trailing game-return target phrases (", targeting a Week 15 return", ", with an eye toward Week 16")
      // ONLY AFTER confirming the opening verb itself is non-prospective, so a genuine Wednesday window opening
      // targeting next week's game return still passes while "designated for return in Week 16" or
      // "window opened next week" is strictly rejected!
      const openingClauseOnly = clause
        .replace(
          /,\s*(?:(?:and\s+)?(?:is\s+)?(?:targeting|aiming|hoping|eyeing)|with\s+an\s+eye\s+toward|giving\s+him|potentially\s+returning)\b[\s\S]*$/i,
          ''
        )
        .trim();
      if (hasFutureTemporalHorizon(openingClauseOnly, currentWeek, { allowByeNextWeek: false })) {
        continue;
      }
      return true;
    }
  }
  return false;
}

const CONFIRMED_ACTIVATED_FROM_IR_AFFIRM_RE =
  /\b(?:activated|reinstated)\b[^.;!?]{0,75}\b(?:from|off)\s+(?:the\s+)?(?:injured\s+reserve|ir\b|pup\b|nfi\b|physically\s+unable\s+to\s+perform|non-football\s+(?:injury|illness))\b/i;

const PROSPECTIVE_OR_NEGATED_ACTIVATION_RE = new RegExp(
  [
    // Passive-future / infinitive / gerund ("to be activated", "being activated", "to be reinstated")
    `\\b(?:be|being)\\s+(?:activated|reinstated)\\b`,
    // Negated ("not activated", "wasn't activated", "hasn't been activated", "has not been activated", "yet to be activated")
    `\\b(?:not|${NEG_CONTRACTION_SRC}|never|no\\s+longer|yet\\s+to|has\\s+not|have\\s+not|had\\s+not|did\\s+not|was\\s+not|were\\s+not|will\\s+not)\\s+(?:yet\\s+)?(?:been\\s+|be\\s+)?(?:activated|reinstated)\\b`,
    // Prospective / modal / conditional / obligation / retrospective-since leads
    `\\b(?:could|might|may|will|would|should|if|whether|unless|assuming|when|once|until|before|prior\\s+to|without|since\\s+(?:being\\s+)?|expected|likely|unlikely|on\\s+track|slated|projected|scheduled|set|poised|hoping|hopeful|hopes?|plan(?:s|ning)?|eligible|candidate|in\\s+line|needs?|has\\s+to|have\\s+to|must|targeting|aiming|eyeing|close\\s+to|nearing|approaching)\\b[^.;!?]{0,55}\\b(?:activat(?:e|ed|es|ing)|reinstat(?:e|ed|es|ing))\\b`
  ].join('|'),
  'i'
);

/**
 * Strictly determines whether a beat report, ESPN blurb, or transaction line confirms that an IR/PUP/NFI player
 * HAS ACTUALLY BEEN ACTIVATED onto the 53-man active roster — NEVER firing on prospective/future projections
 * like "on track to be activated from injured reserve in Week 16" or "slated to be activated Saturday".
 */
export function hasConfirmedActivatedFromIrSignal(rawText = '', { currentWeek = null } = {}) {
  const norm = stripInitialAndHonorificDots(String(rawText || '').trim());
  if (!norm) return false;
  const sentences = norm
    .split(/(?:(?<![0-9])[.!]+(?=\s|$)|(?<=\?)(?=\s|$)|\n+|\s*;\s*)/)
    .map(s => s.trim())
    .filter(Boolean);

  for (const sent of sentences) {
    if (/\?\s*$/.test(sent)) continue;
    const clauses = sent
      .split(/,\s+(?=(?:but|though|although|however|while|whereas)\b)/i)
      .map(c => c.trim())
      .filter(Boolean);
    for (const clause of clauses) {
      if (!CONFIRMED_ACTIVATED_FROM_IR_AFFIRM_RE.test(clause)) continue;
      if (PROSPECTIVE_OR_NEGATED_ACTIVATION_RE.test(clause)) continue;
      if (hasFutureTemporalHorizon(clause, currentWeek, { allowByeNextWeek: false })) continue;
      return true;
    }
  }
  return false;
}

export function hasDefiniteIrNonActivationOrWindowClosedSignal(beatNote = '') {
  if (!beatNote) return false;
  const norm = stripInitialAndHonorificDots(beatNote);
  if (hasWindowDefinitelyNotOpeningSignal(norm)) return true;
  if (hasAffirmativeRuledOutSignal(norm)) return true;
  // Guard against conditional "if he isn't activated" / "would need to be activated"
  if (
    new RegExp(
      `\\b(?:(?:will not|won['’]?t|is not going to|isn['’]?t going to|are not going to|aren['’]?t going to|not going to|aren['’]?t|isn['’]?t|do not plan to|don['’]?t plan to|does not plan to|doesn['’]?t plan to|no plans to|decided not to|opted not to)\\s+(?:be\\s+)?activat(?:e|ed|ing)\\b|(?:was not|wasn['’]?t|were not|weren['’]?t|did not|didn['’]?t|has not been|hasn['’]?t been)\\s+activat(?:e|ed)\\b|(?:aren['’]?t|isn['’]?t|not)\\s+yet\\s+ready\\s+to\\s+activate\\b|not\\s+(?:yet\\s+)?ready\\s+to\\s+return\\s+to\\s+(?:game\\s+action|practice)|(?:remains?|remaining|staying|will stay|will remain)\\s+on\\s+(?:the\\s+)?(?:injured\\s+reserve|ir\\b|pup\\b)|(?:will\\s+have\\s+to\\s+wait|needs?|giving\\s+him)\\s+(?:at\\s+least\\s+)?another\\s+week\\b|holding\\s+him\\s+out\\s+(?:this\\s+week|for\\s+week|on\\s+(?:sunday|monday|thursday|saturday))|(?:not|${NEG_CONTRACTION_SRC}|no\\s+longer)\\s+(?:expected\\s+to\\s+(?:be\\s+activated|play|suit\\s+up)\\s*(?:this\\s+week|in\\s+week\\s*\\d+|sunday|monday|thursday|saturday|against|versus|vs)?|expecting\\b[^.;]{0,40}\\bthis\\s+week))\\b`,
      'i'
    ).test(norm) &&
    !/\b(?:if|unless|whether)\s+(?:he|they|the\s+team|the\s+[a-z0-9]+)\s+(?:is\s+not|isn['’]?t|wasn['’]?t|aren['’]?t|don['’]?t|won['’]?t)\s+(?:be\\s+)?activat/i.test(
      norm
    )
  ) {
    return true;
  }
  if (
    /\bnot\s+activated\b/i.test(norm) &&
    !/\b(?:if|unless|whether)\b[^.;]{0,28}\bnot\s+activated\b/i.test(norm)
  ) {
    return true;
  }
  return false;
}

const ET_CALENDAR_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

function extractEtDayMeta(epochMs) {
  const parts = ET_CALENDAR_FORMATTER.formatToParts(new Date(epochMs));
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
    year,
    month,
    day,
    weekday,
    hour,
    minute,
    dayIndex: Math.floor(Date.UTC(year, month - 1, day) / 86_400_000),
    minutesOfDay: hour * 60 + minute
  };
}

function etWallClockToEpochMs(year, month, day, hour = 16, minute = 0) {
  const targetDayIndex = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
  const targetMinutes = hour * 60 + minute;
  const guessUtc = Date.UTC(year, month - 1, day, hour + 5, minute, 0);
  const obs = extractEtDayMeta(guessUtc);
  const deltaMinutes = (targetDayIndex - obs.dayIndex) * 1440 + (targetMinutes - obs.minutesOfDay);
  return guessUtc + deltaMinutes * 60_000;
}

/**
 * Resolves the canonical NFL schedule day metadata for a kickoff timestamp.
 * Uses Eastern Time for the game weekday (NFL's official scheduling timezone) so ESPN's
 * midnight-ET TBD placeholders (`05:00Z` EST / `04:00Z` EDT -> `Sun 00:00 ET`, which falls on
 * `Sat 21:00 PT`) never get misclassified as Saturday games, while keeping PT `minutesOfDay`
 * for real scheduled kickoffs.
 */
export function resolveGameKickoffDayMeta(epochMs) {
  const koPt = extractPtDayMeta(epochMs);
  const koEt = extractEtDayMeta(epochMs);
  const isTbdMidnightEt = koEt.hour === 0 && koEt.minute === 0;
  return {
    weekday: koEt.weekday,
    dayIndex: isTbdMidnightEt ? koEt.dayIndex : koPt.dayIndex,
    minutesOfDay: isTbdMidnightEt ? 13 * 60 : koPt.minutesOfDay,
    isTbdMidnightEt
  };
}

/**
 * Returns the number of calendar days before kickoff when Practice Day 1 opens in the NFL:
 *  - Tuesday/Wednesday/Thursday/Friday games -> 3 days prior (Sat/Sun/Mon/Tue Day 1; G-3, G-2, G-1)
 *  - Saturday, Sunday & Monday Night games -> 4 days prior (Tue/Wed/Thu Day 1; G-4, G-3, G-2)
 */
export function getPracticeReportLeadDays(kickoffWeekday = 'Sun') {
  if (kickoffWeekday === 'Tue' || kickoffWeekday === 'Wed' || kickoffWeekday === 'Thu' || kickoffWeekday === 'Fri') {
    return 3;
  }
  return 4;
}

/**
 * Returns the 3 practice-day column labels & weekday metadata corresponding to canonical
 * `(wed, thu, fri)` slots (Day 1, Day 2, Day 3 / Final Report) for ANY NFL game day:
 *  - Sunday game    -> `W / T / F` (`Wed / Thu / Fri`, `Wednesday / Thursday / Friday`)
 *  - Monday game    -> `T / F / S` (`Thu / Fri / Sat`, `Thursday / Friday / Saturday`)
 *  - Saturday game  -> `T / W / T` (`Tue / Wed / Thu`, `Tuesday / Wednesday / Thursday`)
 *  - Friday game    -> `T / W / T` (`Tue / Wed / Thu`, `Tuesday / Wednesday / Thursday`)
 *  - Thursday game  -> `M / T / W` (`Mon / Tue / Wed`, `Monday / Tuesday / Wednesday`)
 *  - Wednesday game -> `S / M / T` (`Sun / Mon / Tue`, `Sunday / Monday / Tuesday`)
 *  - Tuesday game   -> `S / S / M` (`Sat / Sun / Mon`, `Saturday / Sunday / Monday`)
 */
export function resolvePracticeDayColumnLabels(kickoffIso = '') {
  const koMs = kickoffIso ? Date.parse(kickoffIso) : NaN;
  const wd = Number.isFinite(koMs) ? resolveGameKickoffDayMeta(koMs).weekday : 'Sun';
  if (wd === 'Wed') {
    return {
      short: ['S', 'M', 'T'],
      full: ['Sun', 'Mon', 'Tue'],
      long: ['Sunday', 'Monday', 'Tuesday'],
      dow: [0, 1, 2],
      headerText: 'S / M / T',
      gameWeekdayShort: 'Wed',
      gameWeekdayLong: 'Wednesday',
      dayAfterFinalLong: 'Wednesday',
      leadDays: 3
    };
  }
  if (wd === 'Tue') {
    return {
      short: ['S', 'S', 'M'],
      full: ['Sat', 'Sun', 'Mon'],
      long: ['Saturday', 'Sunday', 'Monday'],
      dow: [6, 0, 1],
      headerText: 'S / S / M',
      gameWeekdayShort: 'Tue',
      gameWeekdayLong: 'Tuesday',
      dayAfterFinalLong: 'Tuesday',
      leadDays: 3
    };
  }
  if (wd === 'Thu') {
    return {
      short: ['M', 'T', 'W'],
      full: ['Mon', 'Tue', 'Wed'],
      long: ['Monday', 'Tuesday', 'Wednesday'],
      dow: [1, 2, 3],
      headerText: 'M / T / W',
      gameWeekdayShort: 'Thu',
      gameWeekdayLong: 'Thursday',
      dayAfterFinalLong: 'Thursday',
      leadDays: 3
    };
  }
  if (wd === 'Fri') {
    return {
      short: ['T', 'W', 'T'],
      full: ['Tue', 'Wed', 'Thu'],
      long: ['Tuesday', 'Wednesday', 'Thursday'],
      dow: [2, 3, 4],
      headerText: 'T / W / T',
      gameWeekdayShort: 'Fri',
      gameWeekdayLong: 'Friday',
      dayAfterFinalLong: 'Friday',
      leadDays: 3
    };
  }
  if (wd === 'Sat') {
    return {
      short: ['T', 'W', 'T'],
      full: ['Tue', 'Wed', 'Thu'],
      long: ['Tuesday', 'Wednesday', 'Thursday'],
      dow: [2, 3, 4],
      headerText: 'T / W / T',
      gameWeekdayShort: 'Sat',
      gameWeekdayLong: 'Saturday',
      dayAfterFinalLong: 'Friday',
      leadDays: 4
    };
  }
  if (wd === 'Mon') {
    return {
      short: ['T', 'F', 'S'],
      full: ['Thu', 'Fri', 'Sat'],
      long: ['Thursday', 'Friday', 'Saturday'],
      dow: [4, 5, 6],
      headerText: 'T / F / S',
      gameWeekdayShort: 'Mon',
      gameWeekdayLong: 'Monday',
      dayAfterFinalLong: 'Sunday',
      leadDays: 4
    };
  }
  return {
    short: ['W', 'T', 'F'],
    full: ['Wed', 'Thu', 'Fri'],
    long: ['Wednesday', 'Thursday', 'Friday'],
    dow: [3, 4, 5],
    headerText: 'W / T / F',
    gameWeekdayShort: 'Sun',
    gameWeekdayLong: 'Sunday',
    dayAfterFinalLong: 'Saturday',
    leadDays: 4
  };
}

/**
 * Front-page Health Summary inclusion threshold: every player on the active injury report whose
 * play likelihood is strictly below `85%` (i.e. everyone not Cleared / Full Go — `Out`, `Doubtful`,
 * `Long Shot`, `GTD`, `IR 21d`, and Game-Day `Out (Inactive)`) is surfaced without an arbitrary top-N cap.
 */
export const HOME_HEALTH_CONCERN_THRESHOLD_PCT = 85;

export function selectHomeHealthConcernRows(
  rows = [],
  { thresholdPct = HOME_HEALTH_CONCERN_THRESHOLD_PCT } = {}
) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const limit = Number.isFinite(Number(thresholdPct)) ? Number(thresholdPct) : HOME_HEALTH_CONCERN_THRESHOLD_PCT;
  return rows
    .filter(r => {
      if (!r) return false;
      const pct = Number(r.playProbabilityPct ?? 99);
      return Number.isFinite(pct) && pct < limit;
    })
    .sort((a, b) => Number(a.playProbabilityPct ?? 99) - Number(b.playProbabilityPct ?? 99));
}

/**
 * Evaluates whether a club's weekly NFL CBA 53-man IR/PUP activation deadline (4:00 PM ET on
 * Saturday for Sunday games, Friday for Saturday games, game-day 4:00 PM ET for prime-time
 * Thursday/Monday/Friday games, or day-before 4:00 PM ET for daytime weekday games, always
 * capped at `kickoff - 90m`) has passed for the active upcoming game, as well as the 21-day
 * window stage (`1..3`) and expiration.
 */
export function evaluateWeeklyIrActivationWindow({
  kickoffIso = '',
  designatedDateIso = '',
  nowMs = Date.now(),
  schedule = [],
  seasonConcluded = false
} = {}) {
  const ts = Number.isFinite(nowMs) ? nowMs : Date.now();
  const desigMs = parseFlexibleIsoMs(designatedDateIso);
  const windowDaysElapsed =
    desigMs !== null && ts >= desigMs ? (ts - desigMs) / 86_400_000 : null;
  const is21DayWindowExpired = windowDaysElapsed !== null && windowDaysElapsed >= 21.5;

  let koMs = kickoffIso ? Date.parse(kickoffIso) : NaN;
  const maxPostKickoffGameMs = 5.25 * 3_600_000;
  const matchedKoGame =
    Number.isFinite(koMs) && Array.isArray(schedule) && schedule.length > 0
      ? schedule.find(g => {
          if (!g) return false;
          const gMs = Date.parse(g.dateIso || g.kickoffIso || '');
          return Number.isFinite(gMs) && Math.abs(gMs - koMs) < 18 * 3_600_000;
        }) || null
      : null;
  const koGameStatusStr = String(matchedKoGame?.statusDetail || '');
  const koGameStateLower = String(matchedKoGame?.statusState || '').toLowerCase();
  const koGameAlreadyCompleted = Boolean(
    matchedKoGame?.completed || koGameStateLower === 'post' || /\bfinal\b/i.test(koGameStatusStr)
  );
  const koGameIsLiveOrDelayed =
    !koGameAlreadyCompleted &&
    (koGameStateLower === 'in' ||
      Boolean(matchedKoGame?.isLive) ||
      /\b(1st|2nd|3rd|4th|q[1-4]|halftime|in progress|ot|overtime|delayed|weather delay|lightning delay|suspended)\b/i.test(
        koGameStatusStr
      ));
  const effectiveMaxPostKickoffMs = koGameIsLiveOrDelayed ? 10 * 3_600_000 : maxPostKickoffGameMs;

  // If the supplied `kickoffIso` has already concluded (`completed === true` at 0m post-whistle or >5.25h post-kickoff
  // when NOT explicitly live/OT/delayed), immediately advance to the next unplayed non-bye game in `schedule`.
  if (
    (!Number.isFinite(koMs) || koGameAlreadyCompleted || ts > koMs + effectiveMaxPostKickoffMs) &&
    Array.isArray(schedule) &&
    schedule.length > 0
  ) {
    const nextGame = schedule
      .filter(g => g && !g.completed && !g.isByeWeek && !g.opponent?.isTbd)
      .map(g => ({ g, ms: Date.parse(g.dateIso || g.kickoffIso || '') }))
      .filter(x => Number.isFinite(x.ms) && ts <= x.ms + maxPostKickoffGameMs)
      .sort((a, b) => a.ms - b.ms)[0];
    if (nextGame) {
      koMs = nextGame.ms;
    } else if (koGameAlreadyCompleted || (Number.isFinite(koMs) && ts > koMs + effectiveMaxPostKickoffMs)) {
      koMs = NaN;
    }
  }

  const stageRefMs = Number.isFinite(koMs) && koMs > ts ? koMs : ts;
  const stageDays =
    desigMs !== null && stageRefMs >= desigMs ? (stageRefMs - desigMs) / 86_400_000 : null;
  const stageThreshold2 = Number.isFinite(koMs) ? 7.5 : 6.5;
  const stageThreshold3 = Number.isFinite(koMs) ? 14.5 : 13.5;
  const windowWeekStage =
    stageDays === null
      ? null
      : stageDays >= stageThreshold3
        ? 3
        : stageDays >= stageThreshold2
          ? 2
          : 1;

  if (!Number.isFinite(koMs)) {
    return {
      hasMissedWeeklyDeadline: false,
      isSeasonConcluded: Boolean(seasonConcluded),
      deadlineMs: null,
      deadlineIso: null,
      kickoffMs: null,
      windowDaysElapsed,
      windowWeekStage,
      is21DayWindowExpired
    };
  }

  const koEt = extractEtDayMeta(koMs);
  // Sunday & Saturday games lock the day before at 4:00 PM ET; prime-time weekday games (kickoff >= 6:00 PM ET)
  // lock on game day at 4:00 PM ET; daytime weekday games (e.g. Thanksgiving / Black Friday afternoon) lock day before at 4:00 PM ET.
  const offsetDaysEt =
    koEt.weekday === 'Sun' || koEt.weekday === 'Sat' || koEt.hour < 18 ? -1 : 0;
  const targetDayUtc = new Date(Date.UTC(koEt.year, koEt.month - 1, koEt.day + offsetDaysEt));
  const rawDeadlineMs = etWallClockToEpochMs(
    targetDayUtc.getUTCFullYear(),
    targetDayUtc.getUTCMonth() + 1,
    targetDayUtc.getUTCDate(),
    16,
    0
  );
  const deadlineMs = Math.min(rawDeadlineMs, koMs - 90 * 60_000);

  // Missed weekly activation window holds from 4:00 PM ET deadline through final whistle (`completed`, `koMs + 5.25h`, or up to `10h` when explicitly live/OT/delayed).
  const hasMissedWeeklyDeadline = ts >= deadlineMs && ts <= koMs + effectiveMaxPostKickoffMs;

  return {
    hasMissedWeeklyDeadline,
    isSeasonConcluded: Boolean(seasonConcluded),
    deadlineMs,
    deadlineIso: new Date(deadlineMs).toISOString(),
    kickoffMs: koMs,
    windowDaysElapsed,
    windowWeekStage,
    is21DayWindowExpired
  };
}

const NFL_MASCOT_OR_CITY_TOKENS_RE =
  /\b(cardinals|arizona|falcons|atlanta|ravens|baltimore|bills|buffalo|panthers|carolina|bears|chicago|bengals|cincinnati|browns|cleveland|cowboys|dallas|broncos|denver|lions|detroit|packers|green bay|texans|houston|colts|indianapolis|jaguars|jacksonville|chiefs|kansas city|raiders|las vegas|chargers|rams|dolphins|miami|vikings|minnesota|patriots|new england|saints|new orleans|giants|jets|eagles|philadelphia|steelers|pittsburgh|49ers|niners|san francisco|seahawks|seattle|buccaneers|tampa bay|titans|tennessee|commanders|washington)\b/i;

/**
 * Strips prior-week Saturday non-activation carryover clauses (e.g., Week 10 `"won't be activated ahead of Sunday's
 * Week 10 clash against the Cowboys"` once Week 10 is completed and Week 11 vs. Vikings has begun, or `"Since he wasn't
 * activated Saturday... next chance to do so is Sunday against Dallas"` during Dallas week) while preserving prior-week
 * practice ramp-up facts (`"upgraded to a full practice session Friday"`, `"trio of full practices"`).
 */
export function sanitizeIrBeatNoteForCurrentWeek(
  rawNote = '',
  {
    currentWeek = null,
    upcomingOppName = '',
    upcomingOppAbbr = '',
    blurbDateIso = null,
    lastCompletedGameKickoffMs = null,
    hasCurrentWeekPractice = false
  } = {}
) {
  const text = String(rawNote || '').trim();
  if (!text) return '';

  const curWk = Number.isFinite(Number(currentWeek)) && Number(currentWeek) > 0 ? Number(currentWeek) : null;
  const oppLower = `${upcomingOppName || ''} ${upcomingOppAbbr || ''}`.toLowerCase().trim();
  const oppTokens = oppLower
    .split(/[^a-z0-9]+/)
    .filter(tok => tok.length >= 4 && tok !== 'football' && tok !== 'team');

  const blurbMs = parseFlexibleIsoMs(blurbDateIso);
  const allWkMentions = [...text.toLowerCase().matchAll(/\bweek\s*(\d{1,2})\b/gi)].map(m => Number(m[1]));
  const leadOpponentMatch = text
    .toLowerCase()
    .match(/\b(?:against|versus|vs\.?|to\s+face|tilt\s+against|clash\s+against|at)\s+(?:the\s+)?([a-z]+(?:\s+[a-z]+)?)\b/i);
  const leadOpponentChunk = leadOpponentMatch ? leadOpponentMatch[1] : '';
  const wholeNoteNamesPriorWeek =
    curWk !== null && allWkMentions.length > 0 && allWkMentions.every(w => w < curWk);
  const wholeNoteNamesDifferentTeam =
    Boolean(leadOpponentChunk && NFL_MASCOT_OR_CITY_TOKENS_RE.test(leadOpponentChunk)) &&
    oppTokens.length > 0 &&
    !oppTokens.some(tok => leadOpponentChunk.includes(tok) || text.toLowerCase().includes(tok));

  const blurbPredatesCurrentWeek =
    wholeNoteNamesPriorWeek ||
    wholeNoteNamesDifferentTeam ||
    (blurbMs !== null &&
      Number.isFinite(lastCompletedGameKickoffMs) &&
      lastCompletedGameKickoffMs > 0 &&
      blurbMs < lastCompletedGameKickoffMs);

  // Check if the full note explicitly points to the CURRENT week/opponent as the "next chance"
  const nextChanceMatch = text.match(/\bnext\s+(?:chance|opportunity)\s+[^.!?]{0,80}/i);
  const nextChanceLower = nextChanceMatch ? nextChanceMatch[0].toLowerCase() : '';
  const nextChanceTargetsCurrentOpp =
    Boolean(nextChanceLower) &&
    (oppTokens.some(tok => nextChanceLower.includes(tok)) ||
      (curWk !== null && new RegExp(`\\bweek\\s*${curWk}\\b`, 'i').test(nextChanceLower)));

  const dotSafeText = text
    .replace(/\b([A-Z])\.\s*([A-Z])\./g, '$1__IDOT__$2__IDOT__')
    .replace(/\b(Jr|Sr|St|Dr|Mr|Mrs|Ms|vs|approx|qtr|Mon|Tue|Tues|Wed|Thu|Thurs|Fri|Sat|Sun|Jan|Feb|Mar|Apr|Aug|Sept|Sep|Oct|Nov|Dec)\./gi, '$1__IDOT__')
    .replace(/(\d)\.(\d)/g, '$1__IDOT__$2');
  const sentences = dotSafeText
    .split(/(?<=[.!?])\s+/)
    .map(s => s.replace(/__IDOT__/g, '.').trim())
    .filter(Boolean);

  const kept = [];
  for (const sent of sentences) {
    if (!hasDefiniteIrNonActivationOrWindowClosedSignal(sent)) {
      kept.push(sent);
      continue;
    }

    const sentLower = sent.toLowerCase();
    const wkMentions = [...sentLower.matchAll(/\bweek\s*(\d{1,2})\b/gi)].map(m => Number(m[1]));
    const citesStrictlyPriorWeek =
      curWk !== null && wkMentions.length > 0 && wkMentions.every(w => w < curWk);
    const citesCurrentOrFutureWeek =
      curWk !== null && wkMentions.some(w => w >= curWk);

    // Check if the sentence names a specific opponent that does NOT match the current upcoming opponent
    const oppPhraseMatch = sentLower.match(
      /\b(?:against|versus|vs\.?|to\s+face|tilt\s+against|clash\s+against|matchup\s+with)\s+(?:the\s+)?([a-z]+(?:\s+[a-z]+)?)\b/i
    );
    const namedTeamChunk = oppPhraseMatch ? oppPhraseMatch[1] : '';
    const namesSpecificTeam = Boolean(namedTeamChunk && NFL_MASCOT_OR_CITY_TOKENS_RE.test(namedTeamChunk));
    const namesDifferentTeam =
      namesSpecificTeam &&
      oppTokens.length > 0 &&
      !oppTokens.some(tok => namedTeamChunk.includes(tok) || sentLower.includes(tok));

    const isPastSaturdayNonActivation =
      /\b(?:wasn['’]?t|was\s+not|weren['’]?t|were\s+not|didn['’]?t|did\s+not)\s+activat(?:e|ed)\b/i.test(sentLower);
    const citesPriorFridayOrSaturdayWhileUnpracticed =
      !hasCurrentWeekPractice &&
      /\b(?:upgraded\s+to\s+a\s+full\s+practice\s+session\s+(?:monday|tuesday|wednesday|thursday|friday|saturday)|full\s+practices\s+this\s+week|wasn['’]?t\s+activated\s+(?:monday|tuesday|wednesday|thursday|friday|saturday))\b/i.test(
        sentLower
      );

    const isStalePriorWeekNonActivation =
      citesStrictlyPriorWeek ||
      namesDifferentTeam ||
      nextChanceTargetsCurrentOpp ||
      citesPriorFridayOrSaturdayWhileUnpracticed ||
      (blurbPredatesCurrentWeek && !citesCurrentOrFutureWeek && !/\b(?:next\s+several\s+weeks|multiple\s+weeks|december)\b/i.test(sentLower)) ||
      (hasCurrentWeekPractice && isPastSaturdayNonActivation && !citesCurrentOrFutureWeek);

    if (isStalePriorWeekNonActivation) {
      // Preserve any practice progression half of a compound sentence (e.g., "He upgraded to a full practice session Friday after being limited Wednesday and Thursday, but the 49ers aren't yet ready to activate him.")
      const strippedRuling = sent
        .replace(/,?\s*\b(?:but|though|although|however)\s+[^.!?]*\b(?:activat\w*|return\s+to\s+game\s+action|wait\s+[^.!?]*week)[^.!?]*/gi, '.')
        .trim();
      if (
        strippedRuling &&
        strippedRuling !== sent &&
        !hasDefiniteIrNonActivationOrWindowClosedSignal(strippedRuling) &&
        /\b(?:full\s+practice|limited|practice\s+window)\b/i.test(strippedRuling)
      ) {
        kept.push(strippedRuling);
      }
      continue;
    }

    kept.push(sent);
  }

  return kept.join(' ').trim();
}

/**
 * Deterministically detects whether an Injured Reserve / Reserve-PUP player remains inside an active
 * 21-day practice window across multi-week rollovers (even when ESPN's team transactions endpoint
 * resets to `[]` at the start of a new league week), anchored strictly to:
 *   1) Official / Tier-1 beat reports within the trailing 21 days announcing the 21-day practice window opening, OR
 *   2) `IR-R` / `PUP-R` status combined with post-4-game-minimum `weeklyHistory` practice (`LP`/`FP` at
 *      `week >= earliestEligibleWeek` within trailing 3 weeks) or explicit multi-session 21-day window practice prose.
 * Never opens a window from `IR-R` alone (which NFL clubs also assign to preseason cutdown IR-DTR players).
 */
const SEASON_ENDING_PHRASE_RE =
  /\b(out for (?:the )?(?:\d{4} )?season|miss the entire|done for the (?:year|season)|for the rest of the (?:year|season)|season-ending|without a designation to return|spend the entire (?:\d{4} )?season|stay on (?:the (?:team's )?)?(?:ir|injured reserve) (?:list )?for the (?:year|season))\b/i;

const NEGATED_SEASON_ENDING_RE = new RegExp(
  `\\b(?:(?:not|${NEG_CONTRACTION_SRC}|no\\s+longer|never)\\s+(?:thought\\s+to\\s+be\\s+|believed\\s+to\\s+be\\s+|considered\\s+|expected\\s+to\\s+be\\s+|deemed\\s+|a\\s+)?(?:season[- ]ending|out\\s+for\\s+(?:the\\s+)?(?:\\d{4}\\s+)?season|done\\s+for\\s+the\\s+(?:year|season))|(?:avoid(?:s|ed|ing)?|escap(?:e|es|ed|ing)|dodg(?:e|es|ed|ing)|ruled\\s+out|no\\s+(?:sign\\s+of\\s+)?)\\s+(?:a\\s+|an\\s+|any\\s+)?(?:season[- ]ending|year[- ]ending)|(?:if|whether)\\b[^.;]{0,36}\\bseason[- ]ending)\\b`,
  'i'
);

export function hasAffirmativeSeasonEndingPhrase(text = '', extraPattern = null) {
  const norm = stripInitialAndHonorificDots(String(text || '').trim());
  if (!norm) return false;
  const re = extraPattern || SEASON_ENDING_PHRASE_RE;
  if (!re.test(norm)) return false;
  const sentences = norm.split(/(?:(?<![0-9])[.!?]+(?=\s|$)|\n+|;)/).map(s => s.trim()).filter(Boolean);
  return sentences.some(sent => re.test(sent) && !NEGATED_SEASON_ENDING_RE.test(sent));
}

/**
 * Strips subordinate context clauses describing a DIFFERENT teammate's season-ending injury
 * (e.g. "With Colton McKivitz (ankle) out for the rest of the season, Pleasants would be a candidate to start...")
 * so an IR-returner's blurb referencing the injured starter they're replacing never falsely marks them Out for Season.
 */
export function stripForeignTeammateSeasonEndingClauses(noteText = '', playerName = '') {
  const raw = String(noteText || '');
  if (!raw || !SEASON_ENDING_PHRASE_RE.test(raw)) return raw;
  const selfTokens = String(playerName || '')
    .toLowerCase()
    .replace(/\b(?:jr\.?|sr\.?|ii|iii|iv|v)\b/g, '')
    .split(/[^a-z]+/)
    .filter(t => t.length >= 3);
  if (selfTokens.length === 0) return raw;
  const clauseRe =
    /\b(?:[Ww]ith|[Bb]ecause|[Ss]ince|[Aa]fter|[Ff]ollowing|[Ww]hile|[Rr]eplacing)\s+([A-Z][a-zA-Z'.-]+(?:\s+[A-Z][a-zA-Z'.-]+){0,2})(?:\s*\([^)]{1,40}\))?[^,.;!?]{0,95}\b(?:out for (?:the )?(?:rest of (?:the )?)?(?:\d{4} )?(?:year|season)|for the rest of the (?:year|season)|done for the (?:year|season)|season-ending[^,.;!?]{0,35})[,;]?\s*/g;
  return raw.replace(clauseRe, (match, namedPlayer) => {
    const namedLower = String(namedPlayer || '').toLowerCase();
    if (selfTokens.some(tok => namedLower.includes(tok))) return match;
    return '';
  });
}

export function detectOpen21DayIrWindowFromHistory({
  playerName = '',
  rosterBucket = 'ir',
  isSeasonEnding = false,
  fantasyStatusAbbr = '',
  earliestEligibleWeek = null,
  weeklyHistory = [],
  beatNote = '',
  newsItems = [],
  rosterPlayerNames = [],
  currentWeek = 1,
  nowMs = Date.now()
} = {}) {
  const bucket = String(rosterBucket || '').toLowerCase();
  if ((bucket !== 'ir' && bucket !== 'pup') || isSeasonEnding) {
    return { isOpen: false, designatedDateIso: null, leadNote: '' };
  }

  const noteStr = stripForeignTeammateSeasonEndingClauses(String(beatNote || '').trim(), playerName);
  if (
    hasAffirmativeSeasonEndingPhrase(
      noteStr,
      /\b(out for (?:the )?(?:\d{4} )?season|miss the entire|done for the (?:year|season)|for the rest of the (?:year|season)|season-ending|without a designation to return|21-day (?:practice )?window expired|reverted to season-ending)\b/i
    )
  ) {
    return { isOpen: false, designatedDateIso: null, leadNote: '' };
  }

  const ts = Number.isFinite(nowMs) ? nowMs : Date.now();
  const minWindowMs = ts - 21 * 86_400_000;
  let openedAtMs = null;
  let leadNote = '';

  if (playerName && Array.isArray(newsItems) && newsItems.length > 0) {
    const sharedSet = computeSharedRosterSurnames(rosterPlayerNames.map(nm => ({ name: nm })));
    const chronItems = [];
    for (const item of newsItems) {
      if (!item || item.isClickbait || item.type === 'video') continue;
      const pubMs = parseFlexibleIsoMs(item.publishedAt);
      if (pubMs === null || pubMs < minWindowMs || pubMs > ts + 3_600_000) continue;
      const fullBody = [item.fullText || item.title || item.headline || '', item.summary || '']
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!fullBody) continue;
      const trustTier = Number(item.trustTier || 2);
      const hasInlineTier1 = VERIFIED_TIER1_REPORTER_NAMES_RE.test(
        `${item.author || ''} ${item.reporterName || ''} ${fullBody}`
      );
      const isOfficial =
        (typeof item.outletId === 'string' && /_official$/i.test(item.outletId)) ||
        item.wireSource === 'official_transactions' ||
        item.wireSource === 'espn_player_wire' ||
        item.wireSource === 'rotowire_rss';
      if (trustTier > 1 && !hasInlineTier1 && !isOfficial) continue;
      if (!doesClauseMentionPlayer(fullBody, playerName, { allowSurname: true, sharedSurnames: sharedSet })) {
        continue;
      }
      chronItems.push({ pubMs, fullBody });
    }
    chronItems.sort((a, b) => a.pubMs - b.pubMs);

    for (const { pubMs, fullBody } of chronItems) {
      const scoped = scopeBeatTextToPlayer(fullBody, playerName, rosterPlayerNames);
      if (!scoped) continue;
      const normScoped = stripInitialAndHonorificDots(scoped);
      if (
        (hasPlacedOnIrSignal(normScoped, { currentWeek, playerName, rosterPlayerNames }) ||
          hasConfirmedActivatedFromIrSignal(normScoped, { currentWeek }) ||
          hasAffirmativeSeasonEndingPhrase(normScoped)) &&
        !/\bhas\s+been\s+on\s+(?:ir|injured\s+reserve)\s+since\b/i.test(normScoped)
      ) {
        openedAtMs = null;
        leadNote = '';
        continue;
      }
      if (hasConfirmedOpen21DayIrWindowSignal(normScoped, { currentWeek })) {
        if (openedAtMs === null) {
          openedAtMs = pubMs;
          leadNote = scoped;
        }
      }
    }
  }

  if (openedAtMs !== null) {
    return {
      isOpen: true,
      designatedDateIso: new Date(openedAtMs).toISOString(),
      leadNote
    };
  }

  const abbrUpper = String(fantasyStatusAbbr || '').toUpperCase();
  const curWk = Number(currentWeek || 1);
  const minEligWk = Number.isFinite(Number(earliestEligibleWeek)) && Number(earliestEligibleWeek) > 0
    ? Number(earliestEligibleWeek)
    : 1;

  const hasRecentPostMinimumPractice =
    (abbrUpper === 'IR-R' || abbrUpper === 'PUP-R') &&
    curWk >= minEligWk &&
    Array.isArray(weeklyHistory) &&
    weeklyHistory.some(h => {
      const wk = Number(h?.week || 0);
      return (
        wk >= minEligWk &&
        curWk - wk >= 0 &&
        curWk - wk <= 3 &&
        /\b(?:limited|full|^lp$|^fp$)\b/i.test(String(h?.practiceStatus || '').trim())
      );
    });

  const hasExplicitOpenWindowProse =
    curWk >= minEligWk &&
    !hasWindowDefinitelyNotOpeningSignal(noteStr) &&
    !/\bnot\s+(?:yet\s+)?ready\s+to\s+return\s+to\s+practice\b/i.test(noteStr) &&
    (hasConfirmedOpen21DayIrWindowSignal(noteStr, { currentWeek: curWk }) ||
      ((abbrUpper === 'IR-R' || abbrUpper === 'PUP-R') &&
        /\b(?:upgraded\s+to\s+a\s+full\s+practice\s+session\s+friday|trio\s+of\s+(?:full|limited)\s+practices|three\s+(?:full|limited)\s+practices)\b/i.test(
          noteStr
        )));

  if (hasRecentPostMinimumPractice || hasExplicitOpenWindowProse) {
    return {
      isOpen: true,
      designatedDateIso: null,
      leadNote: ''
    };
  }

  return { isOpen: false, designatedDateIso: null, leadNote: '' };
}

function hasNegativePlayConsensusSignal(beatNote = '') {
  if (!beatNote) return false;
  const norm = stripInitialAndHonorificDots(beatNote);
  const sentences = norm
    .split(/(?:(?<![0-9])[.!]+(?=\s|$)|(?<=\?)(?=\s|$)|\n+|;)/)
    .map(s => s.trim())
    .filter(Boolean);
  const NEG_CONSENSUS_RE = new RegExp(
    `\\b(?:long shot|unlikely to (?:play(?!\\s+(?:a\\s+full|every|all|100%))|suit up|be activated|be ready|go)|(?:not|${NEG_CONTRACTION_SRC}|no longer|hardly)\\s+(?:expected to (?:play|suit up|be ready|be activated|return)|expecting\\b[^.;]{0,42}\\b(?:this week|to play|to be ready|to suit up)|on track to (?:play|suit up|be activated|return)|likely to (?:play|be activated|return)|(?:good|ready) to go|set to (?:return|play)|cleared to play)|(?:listed\\s+(?:as\\s+)?|designated\\s+(?:as\\s+)?|ruled\\s+|deemed\\s+|officially\\s+|is\\s+|remains?\\s+)doubtful\\b|(?<!\\bnot\\s+)(?<!\\bno\\s+longer\\s+)(?<!\\bfrom\\s+)\\bdoubtful\\s+(?:to\\s+(?:play|suit\\s+up|go|return)|for\\s+(?:sunday|monday|thursday|saturday|today|tonight|week\\s*\\d+))|(?:(?:it\\s+(?:now\\s+)?)?looks?\\s+like|appears?(?:\\s+that|\\s+like)?|seems?\\s+(?:like|that)|sounds?\\s+like|likely\\s+that|probably)\\b[^.;]{0,48}\\b(?:(?:will\\s+not|won't)\\s+play|will\\s+miss(?!\\s+(?:[\\w' -]{0,24}\\s+)?(?:practice|walk[- ]?through|session|drill|reps|snaps)))\\b|(?:not\\s+traveling|won't\\s+travel|will\\s+not\\s+travel|not\\s+making\\s+the\\s+trip|hospitalized|admitted\\s+to\\s+(?:a|the)\\s+hospital))\\b`,
    'i'
  );
  for (const sent of sentences) {
    if (/\?\s*$/.test(sent)) continue;
    if (
      /\b(?:if|whether|unless)\b[^.;]{0,32}\b(?:unlikely|doubtful|not\s+expected|long\s+shot)\b/i.test(sent)
    ) {
      continue;
    }
    if (/\b(?:no\s+longer|not|isn't|wasn't|upgraded\s+from)\s+doubtful\b/i.test(sent)) continue;
    if (NEG_CONSENSUS_RE.test(sent)) return true;
  }
  return false;
}

export function hasTrendingDownwardSignal(beatNote = '') {
  if (!beatNote) return false;
  const norm = stripInitialAndHonorificDots(beatNote);
  const setbackScrubbed = scrubNegatedSetbackAndReaggravation(norm).replace(
    new RegExp(`\\b(?:not|${NEG_CONTRACTION_SRC}|never|if|whether|unless)\\s+(?:been\\s+|be\\s+)?downgraded\\b`, 'gi'),
    'clear'
  );
  return /\b(?:trending\s+(?:down(?:ward)?|in\s+the\s+wrong\s+direction|toward\s+(?:missing|sitting\s+out|being\s+out|not\s+playing|being\s+inactive))|(?:moving|heading|pointing)\s+in\s+the\s+wrong\s+direction|(?:not|less|no\s+longer)\s+(?:optimistic|encouraged|confident|promising)|pessimistic|not\s+looking\s+(?:good|promising|great)|(?:doesn['’]?t|does\s+not|didn['’]?t|did\s+not)\s+(?:look|seem)\s+(?:good|promising|likely|great|right)|(?:facing|faces?)\s+an?\s+uphill\s+battle|uphill\s+battle\s+to\s+(?:play|suit\s+up|go|be\s+ready)|leaning\s+toward\s+(?:missing|sitting\s+out|not\s+playing|holding\s+him\s+out|sitting)|(?:suffered|had|experienced|dealt\s+with)\s+a\s+setback|setback\s+(?:at|in|during)\s+practice|re-?aggravat(?:ed|ing)|tweaked\s+(?:his|the)\b[^.;]{0,30}\b(?:again|at\s+practice|in\s+practice)|feeling\s+worse|hard\s+to\s+see\s+him\s+(?:playing|suiting\s+up)|(?:will|going\s+to)\s+be\s+tough\s+for\s+him\s+to\s+play|slim\s+chance|added\s+to\s+(?:the\s+)?injury\s+report\s+(?:friday|saturday|late)|downgraded\s+to\s+(?:questionable|doubtful)|not\s+trending\s+(?:up(?:ward)?|in\s+the\s+right\s+direction))\b/i.test(
    setbackScrubbed
  );
}

const TRENDING_UPWARD_AFFIRM_RE =
  /\b(?:trending\s+(?:up(?:ward)?|in\s+the\s+right\s+direction|toward\s+(?:playing|suiting\s+up|returning|being\s+active|being\s+available|making\s+(?:his\s+)?return))|(?:moving|heading|pointing)\s+in\s+the\s+right\s+direction|pointing\s+toward\s+(?:playing|suiting\s+up|returning)|optimistic\s+(?:about|that|he(?:['’]?ll|\s+will|\s+can)|to\s+(?:play|suit\s+up|go|return))|encouraged\s+(?:by|about)|encouraging\s+signs?|leaning\s+toward\s+(?:playing|suiting\s+up|being\s+active|going)|(?:has|have|looking\s+like)\s+a\s+(?:good|strong|solid|realistic|decent)\s+chance\s+(?:(?:to|of|at)\s+(?:play|playing|suit|suiting|return|returning|be(?:ing)?\s+(?:available|active))|(?:that\s+)?he(?:\s+will|['’]?ll|\s+can)?\s+(?:play|suit\s+up|return|be\s+(?:available|active)))|(?:good|decent)\s+chance\s+(?:he\s+)?(?:plays|suits\s+up|returns|will\s+(?:play|suit\s+up|return|be\s+available))|making\s+(?:good|solid|steady|encouraging|significant)\s+progress|expect(?:s|ed|ing)?\b[^.;]{0,36}\bto\s+make\s+progress|progressing\s+well|feeling\s+(?:much\s+|a\s+lot\s+)?better|looks?\s+(?:good|promising|like\s+he(?:['’]?ll|\s+will)\s+(?:play|suit\s+up|go))|confident\b[^.;]{0,36}\b(?:play|suit\s+up|good\s+to\s+go|ready|available))\b/i;

const TRENDING_UPWARD_NEGATION_RE = new RegExp(
  `\\b(?:not|${NEG_CONTRACTION_SRC}|never|no\\s+longer|hardly|less)\\s+(?:yet\\s+)?(?:making\\s+(?:good|solid|steady|encouraging|significant)\\s+progress|progressing\\s+well|feeling\\s+(?:much\\s+|a\\s+lot\\s+)?better|leaning\\s+toward|optimistic|encouraged|confident|trending\\s+up)\\b`,
  'i'
);

export function hasTrendingUpwardSignal(beatNote = '', currentWeek = null) {
  if (
    !beatNote ||
    hasNegativePlayConsensusSignal(beatNote) ||
    hasTrendingDownwardSignal(beatNote) ||
    hasDefiniteIrNonActivationOrWindowClosedSignal(beatNote)
  ) {
    return false;
  }
  const norm = stripInitialAndHonorificDots(beatNote);
  const sentences = norm
    .split(/(?:(?<![0-9])[.!]+(?=\s|$)|(?<=\?)(?=\s|$)|\n+|;)/)
    .map(s => s.trim())
    .filter(Boolean);
  for (const sent of sentences) {
    if (/\?\s*$/.test(sent)) continue;
    if (
      /\b(?:if|whether|unless)\s+(?:he|they)\s+(?:is|are|were)\s+(?:trending|optimistic|feeling\s+better|making\s+progress)\b/i.test(
        sent
      )
    ) {
      continue;
    }
    if (TRENDING_UPWARD_NEGATION_RE.test(sent)) continue;
    if (hasFutureTemporalHorizon(sent, currentWeek, { allowByeNextWeek: true })) continue;
    if (TRENDING_UPWARD_AFFIRM_RE.test(sent)) return true;
  }
  return false;
}

const OBSERVED_PRACTICE_RETURN_NEGATION_RE = new RegExp(
  `\\b(?:not\\s+practicing|isn['’]?t\\s+practicing|wasn['’]?t\\s+practicing|did\\s+not\\s+practice|didn['’]?t\\s+practice|did\\s+not\\s+participate|didn['’]?t\\s+participate|non-participant|not\\s+participating|no\\s+practice\\s+for|won['’]?t\\s+practice|will\\s+not\\s+practice|missed\\s+(?:(?:wednesday|thursday|friday|today)['’]?s\\s+)?practice|held\\s+out\\s+of\\s+(?:(?:wednesday|thursday|friday|today)['’]?s\\s+)?practice|was\\s+an\\s+observer|observer\\s+(?:for|at)|watching\\s+from\\s+the\\s+sideline|(?:not|${NEG_CONTRACTION_SRC}|never|no\\s+longer|yet\\s+to\\s+be|unlikely\\s+to\\s+be)\\s+(?:yet\\s+)?(?:(?:a\\s+)?(?:full|limited)(?:\\s+practice)?\\s+participant|upgraded\\s+to\\s+(?:a\\s+)?(?:limited|full)|suited\\s+up|in\\s+uniform|back\\s+(?:at|on|in)\\s+(?:the\\s+)?practice|return(?:ed|ing)?\\s+to\\s+(?:the\\s+)?practice)|(?:hasn['’]?t|has\\s+not|yet\\s+to)\\s+return(?:ed)?\\s+to\\s+(?:the\\s+)?practice)\\b`,
  'i'
);

const OBSERVED_PRACTICE_RETURN_SPECULATIVE_RE =
  /\b(?:assuming\b|if\s+(?:he|they|[a-z'.-]{2,20})\s+(?:is|are|can|could|manages?|logs?|practices?|participates?|returns?|suits?\s+up)|whether\s+(?:he|they|[a-z'.-]{2,20})|unless\s+(?:he|they)|there['’]?s\s+a\s+chance|chance\s+(?:to|of|at|he|they)\b|hoping\b[^.;]{0,55}\bpractice|hopes?\b[^.;]{0,55}\bpractice|hopeful\b[^.;]{0,55}\bpractice|expect(?:s|ed|ing)?\b[^.;]{0,65}\b(?:back\s+(?:at|to|in)\s+practice|to\s+practice|return\s+to\s+practice)|on\s+track\s+to\s+(?:return\s+to\s+practice|practice|be\s+back\s+(?:at|to)\s+practice)|plan(?:s|ning)?\s+to\b[^.;]{0,45}\bpractice|scheduled\s+to|slated\s+to|projected\s+to|trying\s+to|looking\s+to|aiming\s+to|needs?\s+to|(?:could|might|may|would|should)\s+(?:be\s+(?:a\s+)?(?:limited|full)|log|practice|participate|return\s+to\s+practice|suit\s+up)|will\s+(?:likely\s+|probably\s+)?(?:practice|participate|return\s+to\s+practice|be\s+(?:a\s+)?(?:limited|full)|log))\b/i;

const OBSERVED_PRACTICE_RETURN_FACTUAL_RE =
  /\b(?:limited\s+(?:today\s+)?(?:at|in)\s+[a-z'’]*\s*practice|limited\s+practice\s+participant|limited\s+participant|practiced\s+(?:on\s+a\s+limited\s+basis|in\s+a\s+limited\s+(?:capacity|role))|upgraded\s+to\s+(?:a\s+)?(?:limited|full)|back\s+(?:on\s+the\s+practice\s+field|at\s+practice|in\s+practice|on\s+the\s+field\s+for\s+(?:[\w'’ -]{0,20}\s+)?practice)|returned\s+to\s+(?:the\s+)?(?:[\w'’ -]{0,18}\s+)?practice(?:\s+field)?|practiced\s+(?:on\s+)?(?:in\s+full|fully|today|wednesday|thursday|friday|monday|tuesday|saturday)|full\s+participant|(?:is|was|are|were|spotted)\s+(?:suited\s+up\s+for|in\s+uniform\s+(?:at|for)|participating\s+in|taking\s+part\s+in|on\s+hand\s+for|out\s+(?:at|for|on\s+the\s+field\s+for)|on\s+the\s+field\s+for|back\s+on\s+the\s+(?:practice\s+)?field\s+for)\s+(?:[a-z0-9'’ -]{0,32}\s+)?practice|\b(?:on\s+hand|in\s+uniform|suited\s+up)\s+for\s+(?:the\s+start\s+of\s+|the\s+open\s+portion\s+of\s+)?(?:[a-z0-9'’ -]{0,20}\s+)?practice|\b(?:is|was|are|were|spotted)\s+practicing\s+(?:on\s+)?(?:today|wednesday|thursday|friday|monday|tuesday|saturday|at\s+practice|in\s+practice|on\s+the\s+side\s*lines?|on\s+the\s+side\s+field|with\s+(?:the\s+team|teammates))|\bpracticing\s+(?:on\s+)?(?:today|wednesday|thursday|friday|monday|tuesday|saturday|on\s+the\s+side\s*lines?)\b)\b/i;

/**
 * Detects factual, non-speculative, present/past-tense beat observations of a player actively
 * returning to on-field or sideline practice (e.g., "is suited up for Thursday's practice",
 * "Mike Evans returned to practice", "practicing today / on the sideline") evaluated sentence-by-sentence
 * so a conditional follow-up sentence ("Assuming he logs a limited practice...") never erases a factual lead.
 */
export function hasObservedPracticeReturnSignal(beatNote = '') {
  if (!beatNote || hasNegativePlayConsensusSignal(beatNote) || hasDefiniteIrNonActivationOrWindowClosedSignal(beatNote)) {
    return false;
  }
  const norm = stripInitialAndHonorificDots(beatNote);
  const sentences = norm
    .split(/(?:(?<![0-9])[.!]+(?=\s|$)|(?<=\?)(?=\s|$)|\n+)/)
    .map(s => s.trim())
    .filter(Boolean);
  for (const sent of sentences) {
    if (/\?\s*$/.test(sent)) continue;
    if (OBSERVED_PRACTICE_RETURN_NEGATION_RE.test(sent)) continue;
    if (OBSERVED_PRACTICE_RETURN_SPECULATIVE_RE.test(sent)) continue;
    if (OBSERVED_PRACTICE_RETURN_FACTUAL_RE.test(sent)) {
      return true;
    }
  }
  return false;
}

function hasNegativePracticeExpectationSignal(beatNote = '') {
  if (!beatNote) return false;
  const norm = String(beatNote).replace(/[’‘]/g, "'");
  return new RegExp(
    `\\b(?:unlikely to (?:participate in |take part in |return to )?practice|(?:not|${NEG_CONTRACTION_SRC}|no\\s+longer)\\s+(?:expected to (?:participate in |take part in |return to )?practice|on\\s+track\\s+to\\s+return\\s+to\\s+practice|hopeful\\s+to\\s+(?:get|have)\\b[^.;]{0,36}\\bpractice|planning\\s+to\\s+(?:practice|open\\b[^.;]{0,36}\\bpractice\\s+window))|no\\s+plans\\s+to\\s+(?:practice|open\\b[^.;]{0,36}\\bpractice\\s+window)|won't (?:take part in |participate in )?practice|will not (?:participate in |take part in )?practice|questionable at best|still on hold)\\b`,
    'i'
  ).test(norm);
}

const EXPECTED_PRACTICE_RETURN_AFFIRM_RE =
  /\b(?:hopeful to (?:get|have)\b[^.;]{0,55}\bback (?:to|at) practice|expect(?:s|ed|ing)?\b[^.;]{0,55}\b(?:to be )?back (?:to|at) practice|expect(?:s|ed|ing)?\s+to\s+practice|on track to return to practice|hopes? to have\b[^.;]{0,45}\b(?:back )?at practice|expected back\b[^.;]{0,25}(?:at practice|wednesday|this week)|(?:plan|plans|planning|expect|expects|expecting|set|slated|on\s+track)\s+to\s+(?:open\b[^.;]{0,55}\bpractice window|(?:have|see|se|get)\s+(?:his|her|the)\s+(?:21-day\s+)?(?:practice\s+)?window\s+opened))\b/i;

export function hasExpectedPracticeReturnSignal(beatNote = '', currentWeek = null) {
  if (!beatNote || hasNegativePlayConsensusSignal(beatNote) || hasNegativePracticeExpectationSignal(beatNote) || hasWindowDefinitelyNotOpeningSignal(beatNote)) {
    return false;
  }
  const norm = stripInitialAndHonorificDots(beatNote);
  const sentences = norm
    .split(/(?:(?<![0-9])[.!]+(?=\s|$)|(?<=\?)(?=\s|$)|\n+|;)/)
    .map(s => s.trim())
    .filter(Boolean);

  for (const sent of sentences) {
    if (/\?\s*$/.test(sent)) continue;
    if (
      /\b(?:could|might|may|possibly|perhaps|wonder if|getting close)\b[^.;]{0,28}\b(?:return|back|practice|open)\b/i.test(sent) ||
      /\b(?:not sure yet|would only go so far|see if he can|if [a-z'. -]{1,28} (?:is able|can|manages) to practice)\b/i.test(sent)
    ) {
      continue;
    }
    if (hasFutureTemporalHorizon(sent, currentWeek, { allowByeNextWeek: false })) {
      continue;
    }
    if (EXPECTED_PRACTICE_RETURN_AFFIRM_RE.test(sent)) return true;
  }
  return false;
}

function hasAffirmativeStarterSignal(beatNote = '') {
  if (!beatNote) return false;
  const norm = String(beatNote).replace(/[’‘]/g, "'");
  if (
    new RegExp(
      `\\b(?:not|${NEG_CONTRACTION_SRC}|will\\s+not|unlikely\\s+to|doubtful\\s+to|unable\\s+to|cannot|if\\s+(?:he|they)|whether\\s+(?:he|they)|could|might|may|candidate\\s+to|in\\s+line\\s+to|potentially|questionable\\s+to)\\s+(?:be\\s+)?(?:starting|start|get\\s+the\\s+(?:start|nod)|make\\s+(?:his\\s+)?(?:first\\s+)?start)\\b`,
      'i'
    ).test(norm)
  ) {
    return false;
  }
  return /\b(?:(?:will|set\s+to|slated\s+to|expected\s+to|scheduled\s+to|going\s+to|poised\s+to)\s+start\b|\bto\s+start\s+(?:sunday|monday|thursday|saturday|tonight|today|this\s+week|in\s+week\s*\d+|week\s*\d+|vs\.?|versus|against|at\b|for\b)|\bto\s+make\s+(?:his\s+)?(?:first|second|third|\d+(?:st|nd|rd|th))?\s*(?:nfl\s+|career\s+|season\s+|49ers\s+|[a-z]+\s+)?start\b|\bmaking\s+(?:his\s+)?(?:first|second|third|\d+(?:st|nd|rd|th))?\s*(?:nfl\s+|career\s+|season\s+|49ers\s+|[a-z]+\s+)?start\b|\bnamed\s+(?:the\s+)?(?:starting\s+(?:qb|quarterback|rb|wr|te|lt|rt|cb|lb|s|de|dt)|starter)\b|\bget(?:s|ting)?\s+the\s+(?:start|nod)\b)/i.test(
    beatNote
  );
}

const AFFIRMATIVE_PLAY_OR_ACTIVATION_RE =
  /\b(?:expected to play|on track to play|expected to suit up|plan(?:s|ning)? to play|set to play|will play\s+(?:sunday|monday|thursday|saturday|today|in\s+week|against|versus|vs\.?)|(?:good|ready)\s+to\s+go(?:\s+(?:for|on|sunday|monday|thursday|saturday|today|against|vs\.?))?|likely will be activated|expected to be activated|on track to be activated|good chance to be activated|plan(?:s|ning)? to activate)\b/i;

export function hasAffirmativePlayOrActivationSignal(beatNote = '', currentWeek = null) {
  if (!beatNote || hasNegativePlayConsensusSignal(beatNote) || hasTrendingDownwardSignal(beatNote) || hasDefiniteIrNonActivationOrWindowClosedSignal(beatNote)) return false;
  const norm = stripInitialAndHonorificDots(beatNote);
  const sentences = norm
    .split(/(?:(?<![0-9])[.!]+(?=\s|$)|(?<=\?)(?=\s|$)|\n+|;)/)
    .map(s => s.trim())
    .filter(Boolean);

  for (const sent of sentences) {
    if (/\?\s*$/.test(sent)) continue;
    if (
      /\b(?:if|whether|unless|assuming)\b[^.;]{0,36}\b(?:good to go|ready to go|able to play|expected to play|plans? to play|will play|be activated|activate)\b/i.test(
        sent
      )
    ) {
      continue;
    }
    if (
      new RegExp(
        `\\b(?:not|${NEG_CONTRACTION_SRC}|never|no\\s+longer|unlikely\\s+to\\s+be|doubtful\\s+to\\s+be|could\\s+be|might\\s+be|may\\s+be)\\s+(?:yet\\s+)?(?:good\\s+to\\s+go|ready\\s+to\\s+go|expected\\s+to\\s+(?:play|suit\\s+up|be\\s+activated)|on\\s+track\\s+to\\s+(?:play|be\\s+activated)|set\\s+to\\s+play)\\b`,
        'i'
      ).test(sent)
    ) {
      continue;
    }
    if (hasFutureTemporalHorizon(sent, currentWeek, { allowByeNextWeek: true })) {
      continue;
    }
    if (
      /\bif\s+(?:the\s+)?[\w'. -]{1,28}\s+(?:don['’]?t|do\s+not|doesn['’]?t|does\s+not)\s+(?:feel|think|believe)\s+he['’]?s\s+ready\s+to\s+play\b/i.test(
        sent
      )
    ) {
      continue;
    }
    if (hasAffirmativeStarterSignal(sent)) return true;
    if (AFFIRMATIVE_PLAY_OR_ACTIVATION_RE.test(sent)) return true;
  }
  return false;
}

const VERIFIED_TIER1_REPORTER_NAMES_RE =
  /\b(matt barrows|matt maiocco|nick wagoner|david lombardi|cam inman|eric branch|vic tafur|jennifer lee chan|sam warren|noah furtado|harrison rich|adam schefter|ian rapoport|tom pelissero|mike garafolo|jeremy fowler|dianna russini|jay glazer|albert breer|briana jeannel)\b/i;

const SPECULATIVE_CLAUSE_GUARD_RE =
  /\b(could activate|might activate|could return|might return|wonder if|speculat(?:e|ed|es|ing|ion)|rumor|my guess|would make sense|should consider|shouldn['’]?t rush|why the (?:team|[a-z0-9]+)|if he (?:can['’]?t|cannot|is forced|misses)|candidates? to (?:see|draw|replace)|in line for more|fantasy|waiver wire|start\/sit|lineup)\b/i;

function canonicalReporterDedupeKey(item = {}, clauseText = '') {
  const inlineMatch = String(clauseText || item?.fullText || item?.title || '').match(VERIFIED_TIER1_REPORTER_NAMES_RE);
  if (inlineMatch) {
    return inlineMatch[1].toLowerCase().replace(/\s+/g, '_');
  }
  const linkedUrl = String(item?.externalUrl || item?.url || '')
    .toLowerCase()
    .replace(/^https?:\/\/(?:www\.)?/, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');
  if (linkedUrl && !linkedUrl.startsWith('bsky.app/') && !linkedUrl.startsWith('x.com/') && !linkedUrl.startsWith('twitter.com/')) {
    return `url_${linkedUrl}`;
  }
  if (item?.reporterId && !/^(?:kyle_shanahan|john_lynch|49ers_beat)$/i.test(item.reporterId)) {
    return String(item.reporterId).toLowerCase();
  }
  const authorClean = String(item?.author || item?.reporterName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  if (authorClean && !/^(?:kyle_shanahan|john_lynch|espn|49ers_beat_wire|rotowire_nfl_beat)$/.test(authorClean)) {
    return authorClean;
  }
  return String(item?.outletId || item?.wireSource || item?.id || 'wire').toLowerCase();
}

/**
 * Assembles the complete deduplicated text body for `item` pertaining to `playerName` / `playerId`,
 * including `externalTitle` / `externalDescription` (social link cards), `playerSnippet`,
 * `playerSnippets[playerId]`, and any cross-referenced `playerSnippets` entry that explicitly names
 * `playerName` in full (e.g., `"Prysock went in for Renardo Green after Green left with a back injury"`).
 */
export function assemblePlayerNewsItemText(item = {}, playerName = '', playerId = '') {
  if (!item || typeof item !== 'object') {
    return { primaryLead: '', secondaryText: '', fullBody: '' };
  }
  const pidStr = playerId != null ? String(playerId) : '';
  const primaryLead = String(item.fullText || item.title || item.headline || '').trim();
  const extraParts = [
    item.summary,
    item.externalTitle,
    item.externalDescription,
    item.playerSnippet,
    pidStr && item.playerSnippets ? item.playerSnippets[pidStr] : ''
  ];
  if (playerName && item.playerSnippets && typeof item.playerSnippets === 'object') {
    for (const [k, v] of Object.entries(item.playerSnippets)) {
      if (k === pidStr || !v) continue;
      if (doesClauseMentionPlayer(String(v), playerName, { allowSurname: false })) {
        extraParts.push(v);
      }
    }
  }
  const seenPrefixes = new Set();
  if (primaryLead) {
    seenPrefixes.add(primaryLead.toLowerCase().replace(/\s+/g, ' ').slice(0, 36));
  }
  const dedupedSecondary = [];
  for (const rawPart of extraParts) {
    const cleanPart = String(rawPart || '').trim();
    if (!cleanPart) continue;
    const prefix = cleanPart.toLowerCase().replace(/\s+/g, ' ').slice(0, 36);
    if (prefix && seenPrefixes.has(prefix)) continue;
    if (primaryLead && primaryLead.toLowerCase().includes(prefix) && prefix.length >= 24) continue;
    if (prefix) seenPrefixes.add(prefix);
    dedupedSecondary.push(cleanPart);
  }
  const ensureSentenceTerminal = seg => {
    const cleaned = String(seg || '')
      .replace(/\s*\.\.(?!\.)\s*/g, '. ')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/[ \t]*\n[ \t]*/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!cleaned) return '';
    return /[.!?:"”’)]$/.test(cleaned) ? cleaned : `${cleaned}.`;
  };
  const secondaryText = dedupedSecondary.map(ensureSentenceTerminal).filter(Boolean).join(' ').trim();
  const fullBody = [ensureSentenceTerminal(primaryLead), secondaryText]
    .filter(Boolean)
    .join(' ')
    .trim();
  return { primaryLead, secondaryText, fullBody };
}

/**
 * Extracts a clean canonical NFL injury body-part/diagnosis label from player-scoped medical prose,
 * guarding homonyms (`back`, `hand`, `foot`, `hip`, `neck`) against non-medical football idioms.
 */
export function extractInjuryBodyPartFromProse(rawText = '', fallbackInjury = '', playerName = '') {
  const fullText = String(rawText || '').trim();
  if (!fullText) return String(fallbackInjury || '').trim();

  const normalizeParenBodyPart = rawCand => {
    const cand = String(rawCand || '').trim();
    if (
      !cand ||
      /\b(?:solo|tackle|yard|target|catch|carry|touchdown|sack|int|fumble|paywall)\b/i.test(cand)
    ) {
      return '';
    }
    if (
      !/\b(?:back|lower back|upper back|lower[- ]leg|upper[- ]leg|right\s+leg|left\s+leg|leg|fibula|tibia|hamstring|achilles|high[- ]ankle|ankle|meniscus|mcl|acl|pcl|lcl|knee|shoulder|pectoral|pec|groin|adductor|calf|quad|quadriceps|hip|oblique|rib|ribs|wrist|thumb|hand|finger|elbow|neck|stinger|concussion|head|arm|forearm|biceps?|triceps?|jaw|chest|abdomen|abdominal|foot|turf toe|toe|collarbone|clavicle|shin|illness)\b/i.test(
        cand
      )
    ) {
      return '';
    }
    if (/^achilles$/i.test(cand)) return 'Achilles';
    if (/^mcl$/i.test(cand)) return 'Knee - MCL';
    if (/^pcl$/i.test(cand)) return 'Knee - PCL';
    if (/^acl$/i.test(cand)) return 'Knee - ACL';
    if (/^lcl$/i.test(cand)) return 'Knee - LCL';
    if (/^lower[- ]leg$/i.test(cand)) return 'Lower Leg';
    // Strip trailing diagnosis words from parentheticals like "knee bone bruise" or "knee swelling"
    const coreMatch = cand.match(
      /\b(lower back|upper back|lower[- ]leg|upper[- ]leg|high[- ]ankle|turf toe|hamstring|achilles|meniscus|quadriceps|pectoral|collarbone|clavicle|concussion|abdominal|abdomen|shoulder|forearm|adductor|oblique|biceps|triceps|stinger|fibula|tibia|ankle|groin|wrist|thumb|elbow|finger|chest|ribs|knee|calf|quad|back|neck|foot|hand|head|shin|hip|pec|leg|rib|toe|arm|jaw|illness)\b/i
    );
    const chosen = coreMatch ? coreMatch[1] : cand;
    return chosen.charAt(0).toUpperCase() + chosen.slice(1);
  };

  // 0. If `playerName` is provided, prefer the parenthetical directly attached to that player
  // (e.g. "Renardo Green (knee), Dominick Puni (knee), Deebo Samuel (shoulder)" -> "Shoulder", NOT "Knee"!)
  // and scope bulleted multi-player lists (`\n- ...`) strictly to the player's own bullet line.
  let text = fullText;
  if (playerName) {
    const cleanPName = String(playerName)
      .replace(/[’‘]/g, "'")
      .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
    const parts = cleanPName.split(/\s+/).filter(Boolean);
    const firstTok = (parts[0] || '').toLowerCase().replace(/\./g, '');
    const lastTok = parts[parts.length - 1] || '';
    const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (cleanPName) {
      const fullParenRe = new RegExp(`\\b${esc(cleanPName)}\\s*\\(\\s*([a-zA-Z][a-zA-Z /,-]{2,28})\\s*\\)`, 'i');
      const fullM = fullText.match(fullParenRe);
      const normFull = fullM ? normalizeParenBodyPart(fullM[1]) : '';
      if (normFull) return normFull;
    }
    if (lastTok && lastTok.length >= 3) {
      // Iterate all `<lastTok> (bodyPart)` occurrences and skip any preceded by a DIFFERENT capitalized first name
      // (e.g., "Joey Bosa (knee) and Nick Bosa both practiced" must NOT assign "Knee" to Nick Bosa!)
      const lastParenRe = new RegExp(`\\b${esc(lastTok)}\\s*\\(\\s*([a-zA-Z][a-zA-Z /,-]{2,28})\\s*\\)`, 'gi');
      for (const lastM of fullText.matchAll(lastParenRe)) {
        const beforeMatch = fullText.slice(Math.max(0, (lastM.index || 0) - 24), lastM.index || 0).trimEnd();
        const prevWordMatch = beforeMatch.match(/\b([A-Z][A-Za-z'.-]+)$/);
        if (prevWordMatch) {
          const prevNorm = collapseInitialDots(prevWordMatch[1]).toLowerCase().replace(/\./g, '');
          if (
            prevNorm !== firstTok &&
            !NON_FIRST_NAME_STOPWORDS.has(prevNorm) &&
            !COMPOUND_SURNAME_PREFIXES.has(prevNorm)
          ) {
            continue;
          }
        }
        const normLast = normalizeParenBodyPart(lastM[1]);
        if (normLast) return normLast;
      }
    }
    // Narrow newline/bulleted multi-player roundups to lines mentioning this player
    if (/\n/.test(fullText) && lastTok) {
      const matchingLines = fullText
        .split(/\n+/)
        .map(l => l.trim())
        .filter(l => l && new RegExp(`\\b${esc(lastTok)}\\b`, 'i').test(l));
      if (matchingLines.length > 0) {
        text = matchingLines.join(' ');
      }
    }
  }

  // 1. Explicit parenthetical body-part tag: e.g. "Green (back)", "Evans (Achilles)", "West (knee)"
  //    Never steal a parenthetical directly attached to a DIFFERENT named player (e.g. "Renardo Green (knee) and Deebo Samuel both missed practice").
  const selfNameTokensForParen = playerName
    ? String(playerName)
        .toLowerCase()
        .replace(/\b(?:jr\.?|sr\.?|ii|iii|iv|v)\b/g, '')
        .split(/[^a-z]+/)
        .filter(t => t.length >= 2)
    : [];
  const NON_PLAYER_PAREN_PREFIX_RE =
    /^(?:qb|rb|fb|wr|te|ol|ot|og|c|g|t|dl|de|dt|nt|edge|lb|ilb|olb|cb|db|s|fs|ss|k|p|ls|the|a|an|with|from|for|and|or|after|out|dnp|lp|fp|ir|pup|nfi|status|injury|report|update|questionable|doubtful|limited|full|game|week|day|season|practice)$/i;
  const parenMatches = [...text.matchAll(/\(\s*([a-zA-Z][a-zA-Z /,-]{2,26})\s*\)/g)];
  const foreignParenSpans = [];
  for (const pm of parenMatches) {
    if (selfNameTokensForParen.length > 0 && typeof pm.index === 'number') {
      const beforeParen = text.slice(Math.max(0, pm.index - 28), pm.index).trimEnd();
      const prevCapMatch = beforeParen.match(/\b([A-Z][a-z'.-]+)$/);
      if (prevCapMatch) {
        const prevWord = prevCapMatch[1];
        const prevLower = prevWord.toLowerCase();
        if (
          !NON_PLAYER_PAREN_PREFIX_RE.test(prevWord) &&
          !selfNameTokensForParen.some(tok => prevLower === tok || (tok.length >= 4 && prevLower.includes(tok)))
        ) {
          foreignParenSpans.push([pm.index, pm.index + pm[0].length]);
          continue;
        }
      }
    }
    const normParen = normalizeParenBodyPart(pm[1]);
    if (normParen) return normParen;
  }
  // Remove foreign-player parentheticals (e.g. "Renardo Green (knee)") before Step 2 keyword scans
  // so another player's parenthetical body part never leaks into `Deebo Samuel`!
  if (foreignParenSpans.length > 0) {
    let strippedText = '';
    let cursor = 0;
    for (const [sIdx, eIdx] of foreignParenSpans) {
      strippedText += text.slice(cursor, sIdx) + ' ';
      cursor = eIdx;
    }
    strippedText += text.slice(cursor);
    text = strippedText.replace(/\s+/g, ' ').trim();
  }

  // Scrub negated diagnoses ("no concussion", "avoided an ACL tear", "ruled out a fracture") and football idioms
  // ("chip on his shoulder", "took a knee", "rule of thumb", "Achilles heel", "shoulder the load") before Step 2 scans!
  const scanText = text
    .replace(
      /\b(?:no|not\s+(?:a|an|diagnosed\s+with\s+(?:a|an)?)|without\s+(?:a|an|any)|avoid(?:ed|s|ing)?\s+(?:a|an|any)|ruled\s+out\s+(?:a|an|any)|negative\s+for\s+(?:a|an|any)|cleared\s+of\s+(?:a|an|any)|never\s+(?:had|suffered)\s+(?:a|an))\s+(?:possible\s+|suspected\s+|major\s+|significant\s+)?(?:concussion|acl\s+tear|mcl\s+tear|achilles\s+(?:tear|rupture)|torn\s+\w+|fracture|sprain|strain|high[- ]ankle\s+sprain)\b/gi,
      ' '
    )
    .replace(
      /\b(?:chip\s+on\s+(?:his|their)\s+shoulder|shoulder(?:s|ed|ing)?\s+(?:the\s+|a\s+)?(?:load|burden|blame|responsibility)|(?:take|took|taking)\s+a\s+knee|rule\s+of\s+thumb|achilles['’]?\s+heel|green\s+thumb|cold\s+shoulder|head[- ]to[- ]head|head\s+coach|arm\s+talent|arm\s+strength|strong\s+arm|big\s+arm|short\s+arm|elbow\s+room|jaw[- ]dropping|chest\s+bump)\b/gi,
      ' '
    );

  // 2. Specific compound & high-precision medical diagnoses
  if (/\bconcussion\b/i.test(scanText)) return 'Concussion';
  if (/\bachilles\b/i.test(scanText)) return 'Achilles';
  if (/\bhigh[- ]ankle\b/i.test(scanText)) return 'High Ankle';
  if (/\bmeniscus\b/i.test(scanText)) return 'Knee - Meniscus';
  if (/\bmcl\b/i.test(scanText)) return 'Knee - MCL';
  if (/\bpcl\b/i.test(scanText)) return 'Knee - PCL';
  if (/\bacl\b/i.test(scanText)) return 'Knee - ACL';
  if (/\blcl\b/i.test(scanText)) return 'Knee - LCL';
  if (/\bturf\s+toe\b/i.test(scanText)) return 'Toe';
  if (/\bpectoral\b|\bpec\s+(?:injury|tear|strain)\b/i.test(scanText)) return 'Pectoral';
  if (/\bhamstring\b/i.test(scanText)) return 'Hamstring';
  if (/\bquadriceps\b|\bquad\s+(?:injury|strain|contusion|issue|tightness)\b/i.test(scanText)) return 'Quadriceps';
  if (/\bgroin\b|\badductor\b/i.test(scanText)) return 'Groin';
  if (/\bcalf\b/i.test(scanText)) return 'Calf';
  if (/\boblique\b/i.test(scanText)) return 'Oblique';
  if (/\bcollarbone\b|\bclavicle\b/i.test(scanText)) return 'Collarbone';
  if (/\bfibula\b|\btibia\b|\blower[- ]leg\b/i.test(scanText)) return 'Lower Leg';
  if (
    /\b(?:right\s+|left\s+|upper\s+)?leg\s+(?:injur\w*|fracture|break|cast|splint|brace|wrap|issue|pain|soreness|strain|rolled|trapped|deformed)\b|\b(?:air\s*cast|cast|splint)\s+(?:(?:placed|put|going|fitted|applied)\s+)?(?:on|around|over)\s+(?:his\s+)?(?:right\s+|left\s+|lower\s+|upper\s+)?leg\b|\b(?:injured|hurt|broke|fractured|grabbing|clutching|rolled\s+up\s+on)\s+(?:at\s+)?(?:his\s+)?(?:right\s+|left\s+|lower\s+|upper\s+)?leg\b|\b(?:left|exited|carted\s+off|out)\s+(?:[\w' -]{0,24}\s+)?(?:with|w\/)\s*(?:a|an|his)\s+(?:right\s+|left\s+|lower\s+|upper\s+)?leg\b/i.test(
      scanText
    )
  ) {
    return 'Leg';
  }
  if (/\bshin\b/i.test(scanText)) return 'Shin';
  if (/\bankle\b/i.test(scanText)) return 'Ankle';
  if (/\bknee\b|\bpatellar\b/i.test(scanText)) return 'Knee';
  if (/\bshoulder\b/i.test(scanText)) return 'Shoulder';
  if (/\bwrist\b/i.test(scanText)) return 'Wrist';
  if (/\bthumb\b/i.test(scanText)) return 'Thumb';
  if (/\belbow\b/i.test(scanText)) return 'Elbow';
  if (/\bforearm\b/i.test(scanText)) return 'Forearm';
  if (/\bbiceps?\b/i.test(scanText)) return 'Biceps';
  if (/\btriceps?\b/i.test(scanText)) return 'Triceps';
  if (/\bribs?\s+(?:injury|fracture|cartilage|issue|soreness|bruise)\b|\b(?:injured|hurt|bruised|fractured)\s+(?:his\s+)?ribs?\b/i.test(scanText)) {
    return 'Ribs';
  }
  if (
    /\b(?:lower\s+|upper\s+)?back\s+(?:injur\w*|spasms?|tightness|stiffness|pain|soreness|issue|problem|strain|flare[- ]?up|aggravation)\b|\b(?:left|exited|departed|dealing|playing|finish(?:\s+[\w' -]{0,20})?)\s+(?:[\w' -]{0,28}\s+)?(?:with|w\/)\s*(?:a|an|his|the(?:\s+same)?)\s+(?:lower\s+|upper\s+)?back\b|\b(?:injured|hurt|aggravated|re-aggravated|tweaked)\s+(?:his\s+)?(?:lower\s+|upper\s+)?back\b/i.test(
      scanText
    )
  ) {
    return 'Back';
  }
  if (
    /\bfoot\s+(?:injur\w*|sprain|fracture|strain|soreness|issue|surgery)\b|\b(?:left|exited|finish(?:\s+[\w' -]{0,20})?)\s+(?:with|w\/)\s*(?:a|an|his|the(?:\s+same)?)\s+foot\b|\b(?:injured|hurt|aggravated)\s+(?:his\s+)?foot\b/i.test(
      scanText
    )
  ) {
    return 'Foot';
  }
  if (
    /\bhip\s+(?:injur\w*|flexor|pointer|strain|soreness|issue|tightness)\b|\b(?:left|exited|finish(?:\s+[\w' -]{0,20})?)\s+(?:with|w\/)\s*(?:a|an|his|the(?:\s+same)?)\s+hip\b|\b(?:injured|hurt|aggravated)\s+(?:his\s+)?hip\b/i.test(
      scanText
    )
  ) {
    return 'Hip';
  }
  if (
    /\bhand\s+(?:injur\w*|fracture|surgery|issue|sprain)\b|\b(?:left|exited|finish(?:\s+[\w' -]{0,20})?)\s+(?:with|w\/)\s*(?:a|an|his)\s+hand\b|\b(?:injured|hurt|broke|fractured)\s+(?:his\s+)?hand\b/i.test(
      scanText
    )
  ) {
    return 'Hand';
  }
  if (/\bfinger\s+(?:injur\w*|fracture|dislocation|issue)\b|\b(?:injured|hurt|dislocated|broke)\s+(?:his\s+|a\s+)?finger\b/i.test(scanText)) {
    return 'Finger';
  }
  if (/\bneck\s+(?:injur\w*|stinger|spasms?|strain|soreness|issue)\b|\b(?:injured|hurt)\s+(?:his\s+)?neck\b|\bstinger\b/i.test(scanText)) {
    return 'Neck';
  }
  if (/\bhead\s+(?:injur\w*|trauma|hit|evaluation)\b|\b(?:evaluated|checked)\s+for\s+a\s+head\b/i.test(scanText)) {
    return 'Head';
  }
  if (/\barm\s+(?:injur\w*|fracture|break|strain|soreness|issue|surgery)\b|\b(?:injured|hurt|broke|fractured)\s+(?:his\s+)?arm\b/i.test(scanText)) {
    return 'Arm';
  }
  if (/\bchest\s+(?:injur\w*|strain|contusion|bruise|pain|issue)\b|\b(?:injured|hurt|bruised)\s+(?:his\s+)?chest\b/i.test(scanText)) {
    return 'Chest';
  }
  if (/\babdom(?:en|inal)\s*(?:injur\w*|strain|pain|issue|surgery)?\b/i.test(scanText)) {
    return 'Abdomen';
  }
  if (/\bjaw\s+(?:injur\w*|fracture|break|surgery|issue)\b|\b(?:broke|broken|fractured)\s+(?:his\s+)?jaw\b/i.test(scanText)) {
    return 'Jaw';
  }
  if (/\btoe\s+(?:injur\w*|fracture|sprain|issue)\b|\b(?:injured|hurt)\s+(?:his\s+)?toe\b/i.test(scanText)) {
    return 'Toe';
  }
  if (/\billness\b/i.test(scanText)) return 'Illness';

  return String(fallbackInjury || '').trim();
}

/**
 * Evaluates recent news/beat items for a specific player using:
 *  1. Strict post-prior-game recency window (`windowStartMs`, plus `lastCompletedGameKickoffMs` for in-game/post-game acute exits)
 *  2. Clause-level per-player scoping (`scopeBeatTextToPlayer`) so multi-player tweets never cross-contaminate
 *  3. Source reliability weighting + speculation rejection (`trustTier >= 3` or speculative modals = 0 weight)
 *  4. Reporter & canonical-article-URL deduplication (so promo link-tweets or echoes count once, not 2-3x)
 *  5. Return-to-game chronological cancellation (so brief Q1 blue-tent visits followed by returning to play never false-positive)
 *  6. Diminishing-returns Bayesian confidence `1 - Π(1 - w_i)` so one speculative note never overcorrects
 */
const NEWS_ITEM_SIGNAL_CACHE = new WeakMap();

function getNewsItemSignalFastMeta(item) {
  const pubKey = String(item.publishedAt || '');
  const leadStr = String(item.fullText || item.title || item.headline || '');
  const snipCount = item.playerSnippets && typeof item.playerSnippets === 'object' ? Object.keys(item.playerSnippets).length : 0;
  const mpCount = Array.isArray(item.mentionedPlayers) ? item.mentionedPlayers.length : 0;
  const cached = NEWS_ITEM_SIGNAL_CACHE.get(item);
  if (
    cached &&
    cached.pubKey === pubKey &&
    cached.leadLen === leadStr.length &&
    cached.snipCount === snipCount &&
    cached.mpCount === mpCount
  ) {
    return cached;
  }
  const pubMs = parseFlexibleIsoMs(pubKey);
  const snipVals =
    snipCount > 0 ? Object.values(item.playerSnippets).filter(Boolean).join(' ') : '';
  const rawHaystackLower = `${leadStr} ${item.summary || ''} ${item.externalTitle || ''} ${item.externalDescription || ''} ${item.playerSnippet || ''} ${snipVals}`
    .replace(/[’‘]/g, "'")
    .toLowerCase();
  const mentionedSet =
    mpCount > 0
      ? new Set(item.mentionedPlayers.map(mp => stripGenerationalSuffix(mp?.name || '').toLowerCase()).filter(Boolean))
      : null;
  const meta = { pubKey, leadLen: leadStr.length, snipCount, mpCount, pubMs, rawHaystackLower, mentionedSet };
  NEWS_ITEM_SIGNAL_CACHE.set(item, meta);
  return meta;
}

export function evaluateCorroboratedNewsInjurySignal({
  playerName = '',
  playerId = '',
  rosterBucket = 'active',
  newsItems = [],
  rosterPlayerNames = [],
  sharedSurnames = null,
  nowMs = Date.now(),
  windowStartMs = null,
  lastCompletedGameKickoffMs = null,
  lastCompletedWeek = null,
  priorWeekInjuryType = '',
  hasExistingInjury = false
} = {}) {
  const empty = {
    hasSignal: false,
    signalType: null,
    direction: 0,
    confidence: 0,
    corroboratingCount: 0,
    hasCoachOrGmQuote: false,
    hasOfficialTxDesignation: false,
    hasOfficialActivationFromIr: false,
    hasOfficialPlacedOnIr: false,
    hasAuthoritativePlacedOnIr: false,
    placedOnIrSourceCount: 0,
    placedOnIrPubMs: 0,
    placedOnIrIsSeasonEnding: false,
    placedOnIrClause: '',
    hasWindowNotOpeningSignal: false,
    hasObservedPracticeReturn: false,
    observedPracticeReturnPubMs: 0,
    observedPracticeReturnText: '',
    inferredInjuryType: '',
    exitedWithoutReturn: false,
    isAggravation: false,
    isMultiWeekOrSurgery: false,
    latestPubMs: 0,
    leadClause: '',
    reporters: []
  };
  if (!playerName || !Array.isArray(newsItems) || newsItems.length === 0) return empty;

  const fiveDaysAgoMs = nowMs - 5 * 86_400_000;
  const postGameMinMs =
    Number.isFinite(windowStartMs) && windowStartMs > 0 ? Math.max(fiveDaysAgoMs, windowStartMs) : fiveDaysAgoMs;
  const inGameKickoffMinMs =
    Number.isFinite(lastCompletedGameKickoffMs) && lastCompletedGameKickoffMs > 0
      ? Math.max(fiveDaysAgoMs, lastCompletedGameKickoffMs + 5 * 60_000)
      : postGameMinMs;
  const scanFloorMs = Math.min(postGameMinMs, inGameKickoffMinMs);
  const completedWkNum =
    Number.isFinite(Number(lastCompletedWeek)) && Number(lastCompletedWeek) >= 1 ? Number(lastCompletedWeek) : null;
  const effCurrentWeekNum = completedWkNum ? completedWkNum + 1 : null;

  const observationsByReporter = new Map();
  let hasOfficialTxDesignation = false;
  let hasOfficialActivationFromIr = false;
  let hasAuthoritativePlacedOnIr = false;
  const placedOnIrAllSources = new Set();
  const placedOnIrTier2Sources = new Set();
  let placedOnIrPubMs = 0;
  let placedOnIrIsSeasonEnding = false;
  let placedOnIrClause = '';
  let hasWindowNotOpeningSignal = false;
  let latestReturnToGameMs = 0;

  const sharedSet =
    sharedSurnames instanceof Set
      ? sharedSurnames
      : computeSharedRosterSurnames(rosterPlayerNames.map(nm => ({ name: nm })));
  const targetStrippedLower = stripGenerationalSuffix(playerName).toLowerCase();
  const targetMatcher = getCompiledPlayerClauseMatcher(String(playerName || '').replace(/[’‘]/g, "'").trim());

  for (const item of newsItems) {
    if (!item || item.isClickbait || item.type === 'video') continue;
    // Option A — Pre-Promotion Gate: hold unverified live candidates from injecting Est DNP / IR mutations
    if (item._triagePending === true) continue;
    const itemMeta = getNewsItemSignalFastMeta(item);
    const pubMs = itemMeta.pubMs;
    if (pubMs === null || pubMs < scanFloorMs || pubMs > nowMs + 3_600_000) continue;

    // Option A — Authoritative Semantic Triage Gate on Weekly Practice / IR / 21-Day Window signals:
    // Eliminates corresponding-move false IR placements, opponent leaks, prior-season flashbacks, and
    // common-noun surname collisions before regex evaluation ever runs!
    if (item.aiTriage && Number(item.aiTriage.schemaVersion || 0) >= SEMANTIC_TRIAGE_SCHEMA_VERSION) {
      if (item.aiTriage.isRetrospective || item.aiTriage.isPromoOrOffTopic) continue;
      const aiInjForPlayer = (getAiTriageInjuryEventsForPlayer(item, playerName, playerId) || []).filter(
        ev => ev.belongsToActiveTeam && ev.isNewCurrentGameOrWeekInjury && ev.status !== 'none' && ev.status !== 'unclear_context'
      );
      const aiMovesForPlayer = (getAiTriageRosterMovesForPlayer(item, playerName, playerId) || []).filter(
        mv => mv.isConfirmed && ['placed_ir', 'opened_21d_window', 'activated_ir'].includes(mv.moveType)
      );
      // If Flash-Lite verified this item and found ZERO active-team injury/IR signals for THIS player, skip!
      if (aiInjForPlayer.length === 0 && aiMovesForPlayer.length === 0) continue;
      // Apply confirmed roster moves directly when post-game window matches
      if (pubMs >= postGameMinMs) {
        for (const mv of aiMovesForPlayer) {
          if (mv.moveType === 'opened_21d_window') hasOfficialTxDesignation = true;
          else if (mv.moveType === 'activated_ir') hasOfficialActivationFromIr = true;
          else if (mv.moveType === 'placed_ir') {
            const irSrcKey = String(item.outletId || item.reporterId || item.author || item.id || 'ai_triage')
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .slice(0, 48);
            placedOnIrAllSources.add(irSrcKey);
            if (pubMs > placedOnIrPubMs) {
              placedOnIrPubMs = pubMs;
              placedOnIrClause = aiInjForPlayer[0]?.evidenceQuote || String(item.title || item.fullText || '').slice(0, 180);
            }
          }
        }
      }
      // If every AI injury event for this player is purely speculative, do NOT let regexes upgrade it to Est DNP/IR
      if (aiMovesForPlayer.length === 0 && aiInjForPlayer.every(ev => ev.status === 'speculative')) {
        continue;
      }
    }

    const inMentionedList = Boolean(itemMeta.mentionedSet && itemMeta.mentionedSet.has(targetStrippedLower));
    if (
      !inMentionedList &&
      targetMatcher.surname.length >= 3 &&
      !itemMeta.rawHaystackLower.includes(targetMatcher.surname) &&
      !(targetMatcher.isDeebo && itemMeta.rawHaystackLower.includes('deebo')) &&
      !(targetMatcher.isCmc && itemMeta.rawHaystackLower.includes('cmc'))
    ) {
      continue;
    }

    const { fullBody } = assemblePlayerNewsItemText(item, playerName, playerId);
    if (!fullBody) continue;

    // Must actually mention this player (via structured mentionedPlayers or text match),
    // while strictly isolating single-player ESPN/RotoWire blurbs (`espn_pwire_<ownerId>_*` /
    // `<team>_pwire_<ownerId>_*` / `wireSource === 'espn_player_wire'`) to their owning player so
    // replacement/depth-chart mentions of healthy teammates (e.g. "his likely absence would result in
    // Emmanuel Forbes starting opposite Trent McDuffie") NEVER leak injury signals onto non-owners!
    const itemIdStr = String(item.id || '');
    const pwireIdMatch = itemIdStr.match(/^(?:espn|[a-z]{2,4})_pwire_(\d+)_/i);
    const pwireOwnerId = pwireIdMatch
      ? pwireIdMatch[1]
      : item.wireSource === 'espn_player_wire' && item.primaryPlayer?.id && /^\d+$/.test(String(item.primaryPlayer.id))
        ? String(item.primaryPlayer.id)
        : '';
    const pwireOwnerNameKey =
      (item.wireSource === 'espn_player_wire' || Boolean(pwireIdMatch)) && item.primaryPlayer?.name
        ? canonicalInjuryPlayerKey(item.primaryPlayer.name)
        : '';
    const targetCanonKey = canonicalInjuryPlayerKey(playerName);
    const hasNumericPlayerId = Boolean(playerId && /^\d+$/.test(String(playerId)));
    const isPwireOwnerById = Boolean(pwireOwnerId && hasNumericPlayerId && pwireOwnerId === String(playerId));
    const isPwireOwnerByName = Boolean(pwireOwnerNameKey && targetCanonKey && pwireOwnerNameKey === targetCanonKey);
    const isForeignPwireOwner = Boolean(
      (pwireOwnerId && hasNumericPlayerId && !isPwireOwnerById) ||
        (pwireOwnerNameKey && targetCanonKey && !isPwireOwnerByName && !isPwireOwnerById)
    );
    if (isForeignPwireOwner) {
      continue;
    }
    const isPwireOwner = isPwireOwnerById || isPwireOwnerByName;
    const allowSurnameForSignal = !pwireOwnerId || isPwireOwner || inMentionedList;
    if (
      !inMentionedList &&
      !doesClauseMentionPlayer(fullBody, playerName, {
        allowSurname: allowSurnameForSignal,
        sharedSurnames: sharedSet,
        isPrimaryOwner: isPwireOwner
      })
    ) {
      continue;
    }

    const trustTierProbe = Number(item.trustTier || 2);
    const hasInlineTier1Probe = VERIFIED_TIER1_REPORTER_NAMES_RE.test(
      `${item.author || ''} ${item.reporterName || ''} ${fullBody}`
    );
    const isOfficialSourceProbe = /_official$/i.test(String(item.outletId || '')) || item.wireSource === 'official_transactions';
    const isTrustedWireProbe = item.wireSource === 'espn_player_wire' || item.wireSource === 'rotowire_rss';

    const scoped = scopeBeatTextToPlayer(fullBody, playerName, rosterPlayerNames);
    if (!scoped) continue;

    // Check official @49ers transaction wire or verified Tier-1 beat report for immediate 21-day return designation or 53-man IR activation
    if (
      pubMs >= postGameMinMs &&
      (isOfficialSourceProbe || trustTierProbe <= 1 || hasInlineTier1Probe) &&
      doesClauseMentionPlayer(fullBody, playerName)
    ) {
      const normScopedWin = stripInitialAndHonorificDots(scoped);
      if (hasConfirmedOpen21DayIrWindowSignal(normScopedWin, { currentWeek: effCurrentWeekNum })) {
        hasOfficialTxDesignation = true;
      }
      if (hasConfirmedActivatedFromIrSignal(normScopedWin, { currentWeek: effCurrentWeekNum })) {
        hasOfficialActivationFromIr = true;
      }
    }

    // Check official transactions, Tier-1 beat reporters, trusted wires (ESPN/RotoWire), and corroborated Tier-2 beat articles
    // for immediate active-to-IR placement with strict player-bound syntactic verification.
    if (
      pubMs >= postGameMinMs &&
      (isOfficialSourceProbe || isTrustedWireProbe || trustTierProbe <= 2 || hasInlineTier1Probe) &&
      hasPlacedOnIrSignal(scoped, {
        currentWeek: effCurrentWeekNum,
        lastCompletedWeek: completedWkNum,
        playerName,
        rosterPlayerNames
      })
    ) {
      const irSrcKey = String(
        item.outletId || item.reporterId || item.author || item.outletName || item.wireSource || item.id || 'src'
      )
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .slice(0, 48);
      placedOnIrAllSources.add(irSrcKey);
      const isAuthoritativeIrSrc = Boolean(
        isOfficialSourceProbe ||
          trustTierProbe <= 1 ||
          hasInlineTier1Probe ||
          isPwireOwner ||
          item.wireSource === 'rotowire_rss'
      );
      if (isAuthoritativeIrSrc) {
        hasAuthoritativePlacedOnIr = true;
      } else {
        placedOnIrTier2Sources.add(irSrcKey);
      }
      if (placedOnIrPubMs === 0 || pubMs < placedOnIrPubMs) {
        placedOnIrPubMs = pubMs;
      }
      if (!placedOnIrClause || isAuthoritativeIrSrc) {
        placedOnIrClause = scoped;
      }
      if (hasAffirmativeSeasonEndingPhrase(stripForeignTeammateSeasonEndingClauses(scoped, playerName))) {
        placedOnIrIsSeasonEnding = true;
      }
    }

    // Speculation & low-credibility guard: reject blogs/opinion/rumors unless directly citing a verified Tier-1 beat reporter
    const trustTier = trustTierProbe;
    const hasInlineTier1 = hasInlineTier1Probe;
    const isOfficialSource = isOfficialSourceProbe;
    if (trustTier >= 3 && !hasInlineTier1 && !isOfficialSource && !isTrustedWireProbe) {
      continue;
    }

    // Detect if the player briefly visited the medical tent / sideline and RETURNED to the game unscathed.
    // Guard conditional/future next-game phrases ("will determine if he's cleared to return to action Sunday")
    // so midweek practice-return reports are NEVER discarded as in-game tent visits!
    const returnedToGameUnscathed =
      /\b(?:returned\s+(?:to\s+(?:the\s+game|action|play|the\s+field)|after\s+(?:a\s+)?(?:brief\s+)?(?:stint|trip|visit)\s+in\s+the\s+(?:blue\s+)?(?:medical\s+)?tent)|came\s+back\s+in(?:to\s+the\s+game)?|back\s+in\s+the\s+(?:game|lineup|huddle)|(?:was|is|has\s+been)\s+cleared\s+to\s+return(?!\s+(?:to\s+practice|for\s+(?:sunday|monday|thursday|saturday|week\s*\d+|next\s+week)))|did(?:n['’]?t|\s+not)\s+miss\s+a\s+snap)\b/i.test(
        scoped
      ) &&
      !/\b(?:if|whether|unless|determine\s+(?:if|whether)|could\s+be|might\s+be|may\s+be|expected\s+to\s+be|likely\s+to\s+be|hoping\s+to\s+be)\s+(?:he(?:'s|\s+is|\s+will\s+be)?\s+)?cleared\s+to\s+return\b/i.test(
        scoped
      ) &&
      !/\bcleared\s+to\s+return\s+(?:to\s+action\s+)?(?:(?:for|on)\s+)?(?:sunday|monday|thursday|saturday|next\s+week|week\s*\d+|versus|vs\.?|against)\b/i.test(
        scoped
      ) &&
      !/\b(?:did(?:n['’]?t|\s+not)\s+return|will\s+not\s+return|won['’]?t\s+return|(?:left|exited)\s+again|(?:re-?)?aggravat(?:ed|ing)|ruled\s+out\s+for\s+the\s+(?:rest|remainder))\b/i.test(
        scoped
      );
    if (returnedToGameUnscathed) {
      if (pubMs > latestReturnToGameMs) latestReturnToGameMs = pubMs;
      continue;
    }

    const activeCoachTeam = getActiveTeamConfig();
    const activeHc = String(activeCoachTeam?.coachesSeed?.hc || '').trim();
    const activeGm = String(activeCoachTeam?.coachesSeed?.gm || '').trim();
    const activeCoachNames = [
      activeHc,
      activeHc.split(/\s+/).slice(-1)[0],
      activeGm,
      activeGm.split(/\s+/).slice(-1)[0]
    ]
      .filter(n => n && n.length >= 4)
      .map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const coachLeaderPat = [
      'kyle shanahan',
      'coach shanahan',
      'shanahan',
      'head coach',
      'john lynch',
      'gm john lynch',
      ...activeCoachNames,
      'coach\\s+[a-z][a-z\'.-]{1,18}(?:\\s+[a-z][a-z\'.-]{1,18})?'
    ].join('|');
    const hasCoachQuote =
      new RegExp(
        `\\b(?:${coachLeaderPat})\\b[^.]{0,80}\\b(?:said|says|relayed|explained|announced|indicated|noted|told|expects?|hopeful|optimistic|encouraged|provided|revealed|reveals|confirms?|confirmed|ruled|rules|stated|shared|added|called)\\b|\\b(?:according\\s+to|per)\\s+(?:[a-z'.-]+\\s+){0,3}(?:${coachLeaderPat})\\b|\\bper (?:head )?coach\\b`,
        'i'
      ).test(scoped) ||
      (new RegExp(
        `\\b(?:${coachLeaderPat})\\s+(?:said|confirms?|confirmed|ruled|provided\\s+an?\\s+injury\\s+update|reveals\\s+latest)\\b|\\b(?:according\\s+to|per)\\s+(?:[a-z'.-]+\\s+){0,3}(?:${coachLeaderPat})\\b`,
        'i'
      ).test(fullBody) &&
        !SPECULATIVE_CLAUSE_GUARD_RE.test(scoped));

    if (!hasCoachQuote && SPECULATIVE_CLAUSE_GUARD_RE.test(scoped)) {
      continue;
    }

    // Sanitize historical week references ("issue he suffered in Week 9" when completedWkNum === 10) before acute-injury matching
    const sanitizedScopedForAcute = scoped.replace(
      /\b(?:sustained|suffered|picked\s+up|injured[\s\S]{0,24}?)\s+(?:back\s+)?in\s+week\s*(\d{1,2})\b/gi,
      (m, wkStr) => {
        const refWk = Number(wkStr);
        if (completedWkNum && Number.isFinite(refWk) && refWk < completedWkNum) {
          return 'prior week history';
        }
        return m;
      }
    );

    const hasNonReturnPhrase =
      /\b(?:did(?:n['’]?t|\s+not)\s+return|will\s+not\s+return|won['’]?t\s+return|unable\s+to\s+finish\s+(?:(?:sunday|monday|thursday|saturday|today|tonight|the|week\s*\d+)(?:['’]s)?\s+)?(?:game|contest|win|loss|matchup)|did(?:n['’]?t|\s+not)\s+finish\s+(?:(?:sunday|monday|thursday|saturday|today|tonight|the|week\s*\d+)(?:['’]s)?\s+)?(?:game|contest)|ruled\s+out\s+for\s+the\s+(?:rest|remainder)\s+of|out\s+for\s+the\s+(?:rest|remainder|game|night|day|season|year)(?:\s+of\s+(?:the|sunday|monday|thursday|saturday))?|done\s+for\s+the\s+(?:game|night|day|season|year)|season-ending)\b/i.test(
        sanitizedScopedForAcute
      ) && !/\breturn\s+(?:any\s+)?(?:punts?|kicks?|kickoffs?)\b/i.test(sanitizedScopedForAcute);

    const hasGameExitWithInjuryPhrase =
      /\b(?:left|exited|departed|forced\s+out(?:\s+of)?|unable\s+to\s+finish)\s+(?:(?:sunday|monday|thursday|saturday|today|tonight|the|week\s*\d+)(?:['’]s)?\s+(?:game|win|loss|victory|defeat|contest|matchup|tilt)(?:\s+(?:over|against|vs\.?)\s+[a-z .'-]{2,28})?\s+)?(?:(?:early|in\s+the\s+(?:first|second|third|fourth|1st|2nd|3rd|4th)\s+(?:half|quarter))\s+)?(?:with|w\/)\s*(?:a|an|his|the(?:\s+same)?)\s+[a-z -]{3,28}/i.test(
        sanitizedScopedForAcute
      ) ||
      /\b(?:exited|left\s+(?:sunday|monday|thursday|saturday|the)(?:['’]s)?\s+(?:game|win|loss|victory|defeat|contest|matchup|tilt)|forced\s+out\s+of\s+(?:sunday|monday|thursday|saturday|the)(?:['’]s)?\s+(?:game|contest)|limped\s+(?:off|to\s+the\s+locker\s+room)|carted\s+(?:off|to|away|from|back|into|down)|(?:onto|on|into)\s+(?:a|the)\s+(?:medical\s+)?cart|loaded\s+onto\s+(?:a|the)\s+(?:medical\s+)?cart|cart\s+(?:is\s+)?(?:coming\s+)?out|air\s*cast|splint\b|(?:headed|went|walked|taken|limped|helped|escorted)\s+(?:off\s+)?(?:to\s+the\s+locker\s+room|(?:into|to|down)\s+the\s+tunnel))\b/i.test(
        sanitizedScopedForAcute
      );

    const hasAcuteDiagnosisOrPodiumUpdate =
      /\b(?:(?:suffered|sustained|aggravated|re-aggravated)\s+(?:a|an|his|the\s+same)\s+(?:apparent\s+|possible\s+|suspected\s+|severe\s+|gruesome\s+|high[- ]ankle\s+|low[- ]ankle\s+|lower[- ]leg\s+|upper[- ]leg\s+|[a-z-]+\s+){0,2}(?:injur\w*|sprain\w*|strain\w*|tear|fracture|concussion|spasms?|back|hamstring|ankle|knee|leg|fibula|tibia|shin|shoulder|foot|groin|calf|quad\w*|achilles|hip|rib\w*|wrist|thumb|hand|elbow|neck|pectoral|oblique)|apparent\s+aggravation|(?:underwent|undergoing|scheduled\s+for|set\s+for|slated\s+for|getting|having|needs?|await(?:s|ing)?|will\s+(?:have|get|undergo)|to\s+(?:have|get|undergo))\s+(?:an?\s+)?(?:mri|x-?rays?|ct\s+scan|surgery)|(?:late[- ]game|in[- ]game|first[- ]half|second[- ]half|(?:first|second|third|fourth|1st|2nd|3rd|4th)[- ]quarter)\s+(?:[a-z-]+\s+){0,2}(?:knee|ankle|hamstring|shoulder|foot|groin|calf|quad\w*|achilles|hip|rib\w*|wrist|thumb|hand|elbow|neck|pectoral|oblique|back|concussion|leg|fibula|tibia)\s+(?:injur\w*|sprain\w*|strain\w*|tear|fracture)|evaluated\s+for\s+a\s+concussion|entered\s+(?:the\s+)?concussion\s+protocol)\b/i.test(
        sanitizedScopedForAcute
      ) ||
      (pubMs >= postGameMinMs &&
        /\b(?:only\s+(?:one\s+on\s+the\s+report(?:\s+today)?|reported\s+injury|injury|thing)\s+(?:we\s+had\s+)?(?:out\s+of|from)\s+(?:(?:sunday|monday|thursday|saturday|the)(?:['’]s)?\s+)?game|was\s+the\s+only\s+reported\s+injury\s+from\s+(?:kyle\s+)?shanahan|(?:shanahan|head\s+coach)[\s\S]{0,42}\bprovided\s+an?\s+injury\s+update\s+on)\b/i.test(
          sanitizedScopedForAcute
        ));

    const hasMidGameTentOrReturnCheck =
      pubMs < postGameMinMs &&
      /\b(?:questionable\s+to\s+return|doubtful\s+to\s+return|air\s*cast|cart\s+(?:is\s+)?(?:coming\s+)?out|loaded\s+onto\s+(?:a|the)\s+(?:medical\s+)?cart|rolled\s+up\s+on|(?:down|staying\s+down|remained\s+down)\s+on\s+(?:the\s+)?(?:field|turf|grass))\b/i.test(
        sanitizedScopedForAcute
      );

    const isSustainedInGameInjury =
      rosterBucket === 'active' &&
      (hasGameExitWithInjuryPhrase || hasNonReturnPhrase || hasAcuteDiagnosisOrPodiumUpdate || hasMidGameTentOrReturnCheck);

    // Non-in-game signals strictly require `pubMs >= postGameMinMs` so pre-kickoff Week N status tweets never leak into Week N+1!
    if (!isSustainedInGameInjury && pubMs < postGameMinMs) {
      continue;
    }

    let signalType = null;
    let direction = 0;

    const hasObservedNonPractice =
      pubMs >= postGameMinMs &&
      /\b(?:not practicing(?:\s+today)?|did not practice|didn['’]?t practice|did not participate|didn['’]?t participate|non-participant|not participating|no practice for|missed\s+(?:(?:wednesday|thursday|friday|today)['’]?s\s+)?practice|held out of\s+(?:(?:wednesday|thursday|friday|today)['’]?s\s+)?practice|was an observer|observer for|watching from the sideline)\b/i.test(
        scoped
      );
    const hasObservedPracticeReturn =
      pubMs >= postGameMinMs &&
      !hasObservedNonPractice &&
      hasObservedPracticeReturnSignal(scoped);
    const scopedScrubbedSetback = scrubNegatedSetbackAndReaggravation(scoped);
    const hasLateSetbackPhrase =
      pubMs >= postGameMinMs &&
      /\b(?:(?:suffered|had|experienced|dealt\s+with|dealing\s+with|after|following)\s+(?:a|an)\s+(?:late[- ]week\s+|practice\s+|friday\s+|saturday\s+|minor\s+|new\s+)?setback|late[- ]week\s+setback|setback\s+(?:at|in|during)\s+practice|re-?aggravat(?:ed|ing)|tweaked\s+(?:his|the)\b[^.;]{0,30}\b(?:again|at\s+practice|in\s+practice)|added\s+to\s+(?:the\s+)?injury\s+report\s+(?:friday|saturday|late)|downgraded\s+to\s+(?:questionable|doubtful))\b/i.test(
        scopedScrubbedSetback
      );

    const hasNamedStarterSignal =
      pubMs >= postGameMinMs &&
      rosterBucket === 'active' &&
      !hasGameExitWithInjuryPhrase &&
      !hasNonReturnPhrase &&
      hasAffirmativeStarterSignal(scoped);

    if (rosterBucket === 'ir' && hasWindowDefinitelyNotOpeningSignal(scoped)) {
      signalType = 'WINDOW_NOT_OPENING_THIS_WEEK';
      direction = -1.0;
      hasWindowNotOpeningSignal = true;
    } else if (rosterBucket === 'ir' && hasDefiniteIrNonActivationOrWindowClosedSignal(scoped)) {
      signalType = 'IR_NOT_ACTIVATING_THIS_WEEK';
      direction = -1.0;
    } else if (hasNamedStarterSignal) {
      signalType = 'EXPECTED_TO_PLAY';
      direction = 0.85;
    } else if (
      pubMs >= postGameMinMs &&
      hasAffirmativeRuledOutSignal(scoped, {
        currentWeek: effCurrentWeekNum,
        lastCompletedWeek: completedWkNum,
        playerName,
        rosterPlayerNames
      })
    ) {
      signalType = 'RULED_OUT_WEEK';
      direction = -1.0;
    } else if (pubMs >= postGameMinMs && hasClearedConcussionProtocolSignal(scoped)) {
      signalType = 'CLEARED_CONCUSSION_PROTOCOL';
      direction = 0.92;
    } else if (pubMs >= postGameMinMs && hasNegativePlayConsensusSignal(scoped)) {
      signalType = 'UNLIKELY_THIS_WEEK';
      direction = -0.82;
    } else if (pubMs >= postGameMinMs && hasTrendingDownwardSignal(scoped)) {
      signalType = 'TRENDING_DOWNWARD';
      direction = hasLateSetbackPhrase ? -0.74 : -0.64;
    } else if (hasObservedNonPractice) {
      signalType = 'OBSERVED_DNP_PRACTICE';
      direction = -0.62;
    } else if (pubMs >= postGameMinMs && hasNegativePracticeExpectationSignal(scoped)) {
      signalType = 'UNLIKELY_WEDNESDAY_PRACTICE';
      direction = -0.58;
    } else if (pubMs >= postGameMinMs && hasAffirmativePlayOrActivationSignal(scoped, effCurrentWeekNum)) {
      signalType = 'EXPECTED_TO_PLAY';
      direction = 0.80;
    } else if (pubMs >= postGameMinMs && hasTrendingUpwardSignal(scoped, effCurrentWeekNum)) {
      signalType = 'TRENDING_UPWARD';
      direction = 0.56;
    } else if (hasObservedPracticeReturn) {
      signalType = 'OBSERVED_PRACTICE_RETURN';
      direction = 0.66;
    } else if (pubMs >= postGameMinMs && hasExpectedPracticeReturnSignal(scoped, effCurrentWeekNum)) {
      signalType = 'EXPECTED_PRACTICE_RETURN';
      direction = 0.58;
    } else if (isSustainedInGameInjury) {
      signalType = 'SUSTAINED_IN_GAME_INJURY';
      direction = -0.45;
    } else if (
      rosterBucket === 'active' &&
      /\b(?:considered\s+day[-\s]+to[-\s]+day|is\s+(?:again\s+|still\s+)?day[-\s]+to[-\s]+day|neither has been ruled out|hasn['’]?t been ruled out|has not been ruled out)\b/i.test(
        scoped
      )
    ) {
      signalType = 'DAY_TO_DAY';
      direction = 0.25;
    }

    if (!signalType) continue;

    const extractedInj = extractInjuryBodyPartFromProse(scoped, priorWeekInjuryType, playerName);
    const obsExitedNoReturn = Boolean(hasGameExitWithInjuryPhrase || hasNonReturnPhrase);
    const obsIsAggravation =
      /\b(?:aggravat\w*|re-aggravat\w*|same\s+[a-z-]+\s+injury|already\s+playing\s+hurt)\b/i.test(scopedScrubbedSetback) ||
      Boolean(
        priorWeekInjuryType &&
          extractedInj &&
          extractedInj.toLowerCase().split(/[ -]/)[0] === priorWeekInjuryType.toLowerCase().split(/[ -]/)[0]
      );
    const scrubbedAcuteForMultiWeek = sanitizedScopedForAcute
      .replace(DIAGNOSTIC_RULED_OUT_OBJECT_RE, 'cleared medical test')
      .replace(
        new RegExp(
          `\\b(?:negative\\s+for|no\\s+sign\\s+of|no|not|without|avoid(?:s|ed|ing)?|ruled\\s+out|rule\\s+out|check(?:ed|ing)?\\s+for|test(?:ed|ing)?\\s+for|${NEG_CONTRACTION_SRC}|could|might|may|unlikely\\s+to|if|whether|unless|returning\\s+from|recovering\\s+from)\\s+(?:a\\s+|an\\s+|any\\s+|be\\s+)?(?:torn|broken|fractured?|fracture|require(?:s|d)?\\s+surgery|need(?:s|ed)?\\s+surgery|undergo(?:ing)?\\s+surgery|surgery|candidate\\s+for\\s+(?:injured\\s+reserve|ir\\b))\\b`,
          'gi'
        ),
        'cleared'
      );
    const obsIsMultiWeekOrSurgery =
      /\b(?:requires?\s+surgery|undergo(?:ing)?\s+surgery|scheduled\s+for\s+surgery|candidate\s+for\s+(?:injured\s+reserve|ir\b)|out\s+(?:multiple|several|[2-9]|two|three|four)\s+weeks|miss\s+(?:multiple|several|[2-9]|two|three|four)\s+weeks|high[- ]ankle\s+sprain|fracture[d]?|torn|broken)\b/i.test(
        scrubbedAcuteForMultiWeek
      ) && !/\b(?:doesn['’]?t|does\s+not|will\s+not|won['’]?t|avoided|not\s+expected\s+to|unlikely\s+to)\s+(?:require\s+|need\s+)?surgery\b/i.test(sanitizedScopedForAcute);

    let baseWeight = 0.18;
    if (isOfficialSource || isTrustedWireProbe) {
      baseWeight = signalType === 'SUSTAINED_IN_GAME_INJURY' ? 0.85 : 0.90;
    } else if (trustTier <= 1 || hasInlineTier1) {
      baseWeight =
        signalType === 'SUSTAINED_IN_GAME_INJURY'
          ? hasCoachQuote
            ? 0.72
            : 0.62
          : hasCoachQuote
            ? 0.60
            : 0.40;
    } else if (trustTier === 2) {
      baseWeight =
        signalType === 'SUSTAINED_IN_GAME_INJURY'
          ? hasCoachQuote
            ? 0.48
            : obsExitedNoReturn && Boolean(extractedInj)
              ? 0.44
              : obsExitedNoReturn
                ? 0.34
                : 0.22
          : hasCoachQuote
            ? 0.36
            : 0.18;
    }

    const repKey = canonicalReporterDedupeKey(item, fullBody);
    const prev = observationsByReporter.get(repKey);
    if (!prev || pubMs > prev.pubMs || (pubMs === prev.pubMs && baseWeight > prev.weight)) {
      const samePolarityAsPrev = prev && Math.sign(prev.direction) === Math.sign(direction);
      const preferNewClause =
        !samePolarityAsPrev ||
        (hasCoachQuote && !prev.hasCoachQuote) ||
        (Boolean(extractedInj) && !prev.inferredInjuryType) ||
        (!prev.hasCoachQuote && scoped.length > (prev.scopedClause || '').length);
      observationsByReporter.set(repKey, {
        repKey,
        reporterLabel: item.author || item.reporterName || item.outletName || `${getActiveTeamConfig().nickname} Beat`,
        signalType: samePolarityAsPrev && prev.weight > baseWeight ? prev.signalType : signalType,
        direction: samePolarityAsPrev && Math.abs(prev.direction) > Math.abs(direction) ? prev.direction : direction,
        weight: samePolarityAsPrev ? Math.max(baseWeight, prev.weight) : baseWeight,
        hasCoachQuote: samePolarityAsPrev ? Boolean(hasCoachQuote || prev.hasCoachQuote) : hasCoachQuote,
        inferredInjuryType: extractedInj || (samePolarityAsPrev ? prev.inferredInjuryType : '') || '',
        exitedWithoutReturn: samePolarityAsPrev ? Boolean(obsExitedNoReturn || prev.exitedWithoutReturn) : obsExitedNoReturn,
        isAggravation: samePolarityAsPrev ? Boolean(obsIsAggravation || prev.isAggravation) : obsIsAggravation,
        hasLateSetback: samePolarityAsPrev ? Boolean(hasLateSetbackPhrase || prev.hasLateSetback) : hasLateSetbackPhrase,
        hasObservedPracticeReturn: samePolarityAsPrev
          ? Boolean(hasObservedPracticeReturn || prev.hasObservedPracticeReturn)
          : Boolean(hasObservedPracticeReturn),
        isMultiWeekOrSurgery: samePolarityAsPrev
          ? Boolean(obsIsMultiWeekOrSurgery || prev.isMultiWeekOrSurgery)
          : obsIsMultiWeekOrSurgery,
        isMidGameTentOnly: Boolean(hasMidGameTentOrReturnCheck && !hasGameExitWithInjuryPhrase && !hasNonReturnPhrase),
        pubMs,
        scopedClause: preferNewClause ? scoped : prev.scopedClause
      });
    }
  }

  // Prune any mid-game "questionable to return" observation that was superseded by a later return-to-game report!
  if (latestReturnToGameMs > 0) {
    for (const [rk, obs] of observationsByReporter.entries()) {
      if (obs.signalType === 'SUSTAINED_IN_GAME_INJURY' && obs.pubMs <= latestReturnToGameMs + 10 * 60_000) {
        observationsByReporter.delete(rk);
      }
    }
  }

  // Corroboration gate for news-driven active->IR placement:
  // - 1 official transaction / club wire / Tier-1 beat reporter / owned ESPN or RotoWire injury wire suffices; OR
  // - >=2 distinct corroborating Tier-2 outlets suffice; OR
  // - 1 Tier-2 outlet ONLY when the player ALREADY has a verified active injury (never flip a healthy player from 1 aggregator!).
  const placedOnIrSourceCount = placedOnIrAllSources.size;
  const hasCorroboratedPlacedOnIr = Boolean(
    hasAuthoritativePlacedOnIr ||
      placedOnIrTier2Sources.size >= 2 ||
      (placedOnIrTier2Sources.size === 1 && (Boolean(hasExistingInjury) || Boolean(priorWeekInjuryType)))
  );
  const hasOfficialPlacedOnIr = hasCorroboratedPlacedOnIr;

  const obsList = [...observationsByReporter.values()].sort((a, b) => b.pubMs - a.pubMs);
  if (obsList.length === 0) {
    if (hasOfficialActivationFromIr) {
      return {
        ...empty,
        hasSignal: true,
        signalType: 'OFFICIAL_IR_ACTIVATED',
        direction: 0.95,
        confidence: 0.96,
        hasOfficialActivationFromIr: true
      };
    }
    if (hasOfficialPlacedOnIr) {
      return {
        ...empty,
        hasSignal: true,
        signalType: 'PLACED_ON_IR',
        direction: -1.0,
        confidence: hasAuthoritativePlacedOnIr || placedOnIrSourceCount >= 2 ? 0.96 : 0.9,
        hasOfficialPlacedOnIr: true,
        hasAuthoritativePlacedOnIr: Boolean(hasAuthoritativePlacedOnIr || placedOnIrSourceCount >= 2),
        placedOnIrSourceCount,
        placedOnIrPubMs,
        placedOnIrIsSeasonEnding,
        placedOnIrClause,
        latestPubMs: placedOnIrPubMs,
        leadClause: placedOnIrClause
      };
    }
    return hasOfficialTxDesignation
      ? { ...empty, hasSignal: true, signalType: 'OFFICIAL_IR_WINDOW_OPEN', direction: 0.65, confidence: 0.95, hasOfficialTxDesignation: true }
      : empty;
  }

  const newestPubMs = obsList[0].pubMs;
  const newestSign = Math.sign(obsList[0].direction);
  const newestObsType = obsList[0].signalType;
  const hasNewerPositivePracticeProgression =
    newestSign > 0 &&
    (obsList[0].hasObservedPracticeReturn ||
      newestObsType === 'OBSERVED_PRACTICE_RETURN' ||
      newestObsType === 'TRENDING_UPWARD' ||
      newestObsType === 'EXPECTED_TO_PLAY' ||
      newestObsType === 'CLEARED_CONCUSSION_PROTOCOL');
  const hasNewerNegativePracticeShift =
    newestSign < 0 &&
    (newestObsType === 'OBSERVED_DNP_PRACTICE' ||
      newestObsType === 'TRENDING_DOWNWARD' ||
      newestObsType === 'UNLIKELY_THIS_WEEK' ||
      newestObsType === 'RULED_OUT_WEEK');

  // Decay older opposing reports agilely so newer factual updates supersede stale pre-practice or prior-day reports:
  // - Simultaneous/near-simultaneous conflicting reports (<=2h) retain full weight so single noisy tweets don't overreact.
  // - Same-day state reversals (>2h apart) when the newest report is a direct factual progression (observed practice return,
  //   official ruling, cleared concussion protocol, or coach/insider expected-to-play / unlikely shift) decay older opposing
  //   observations aggressively (0.14x), while prior-day (>12h) superseded practice states decay to 0.03x.
  let posRemaining = 1.0;
  let negRemaining = 1.0;
  let weightedDirSum = 0;
  let totalWeight = 0;

  for (const obs of obsList) {
    let effW = obs.weight;
    const ageBehindNewestMs = newestPubMs - obs.pubMs;
    if (Math.sign(obs.direction) !== newestSign) {
      const isPriorDaySupersededPracticeState =
        ageBehindNewestMs > 12 * 3_600_000 &&
        ((hasNewerPositivePracticeProgression &&
          (obs.signalType === 'OBSERVED_DNP_PRACTICE' ||
            obs.signalType === 'UNLIKELY_WEDNESDAY_PRACTICE' ||
            obs.signalType === 'TRENDING_DOWNWARD')) ||
          (hasNewerNegativePracticeShift &&
            (obs.signalType === 'OBSERVED_PRACTICE_RETURN' ||
              obs.signalType === 'EXPECTED_PRACTICE_RETURN' ||
              obs.signalType === 'TRENDING_UPWARD')));
      const isSameDaySupersededState =
        ageBehindNewestMs > 2 * 3_600_000 &&
        ((hasNewerPositivePracticeProgression &&
          (obs.signalType === 'OBSERVED_DNP_PRACTICE' ||
            obs.signalType === 'UNLIKELY_WEDNESDAY_PRACTICE' ||
            obs.signalType === 'TRENDING_DOWNWARD' ||
            obs.signalType === 'SUSTAINED_IN_GAME_INJURY')) ||
          (hasNewerNegativePracticeShift &&
            (obs.signalType === 'OBSERVED_PRACTICE_RETURN' ||
              obs.signalType === 'EXPECTED_PRACTICE_RETURN' ||
              obs.signalType === 'TRENDING_UPWARD' ||
              obs.signalType === 'DAY_TO_DAY')));
      if (isPriorDaySupersededPracticeState) {
        effW *= 0.03;
      } else if (isSameDaySupersededState) {
        effW *= 0.14;
      } else if (ageBehindNewestMs > 6 * 3_600_000) {
        effW *= 0.25;
      }
    }
    weightedDirSum += obs.direction * effW;
    totalWeight += effW;
    if (obs.direction > 0) {
      posRemaining *= 1 - Math.min(0.65, effW);
    } else if (obs.direction < 0) {
      negRemaining *= 1 - Math.min(0.65, effW);
    }
  }

  const netDirection = totalWeight > 0 ? weightedDirSum / totalWeight : 0;
  const dominantSign = Math.sign(netDirection);
  const rawConf = dominantSign >= 0 ? 1 - posRemaining : 1 - negRemaining;
  const opposingConf = dominantSign >= 0 ? 1 - negRemaining : 1 - posRemaining;
  const confidence = Math.max(0, Math.min(0.94, rawConf - opposingConf * 0.65));

  // Pick dominant signalType matching net polarity (decaying stale >24h same-polarity notes so fresh Sat trend/ruling leads!)
  const matchingObs = obsList.filter(o => Math.sign(o.direction) === dominantSign);
  const obsLeadRank = o => {
    const recencyMult = Math.pow(0.5, Math.max(0, newestPubMs - o.pubMs) / (24 * 3_600_000));
    const trendOrRulingBoost =
      o.signalType === 'RULED_OUT_WEEK' ||
      o.signalType === 'CLEARED_CONCUSSION_PROTOCOL' ||
      o.signalType === 'UNLIKELY_THIS_WEEK' ||
      o.signalType === 'EXPECTED_TO_PLAY' ||
      o.signalType === 'TRENDING_DOWNWARD' ||
      o.signalType === 'TRENDING_UPWARD'
        ? 0.12
        : 0;
    return (
      (Math.abs(o.direction) * o.weight +
        trendOrRulingBoost +
        (o.inferredInjuryType ? 0.06 : 0) +
        (o.hasCoachQuote ? 0.05 : 0)) *
      recencyMult
    );
  };
  const primaryObs =
    matchingObs.sort((a, b) => obsLeadRank(b) - obsLeadRank(a) || b.pubMs - a.pubMs)[0] || obsList[0];

  const bestInferredInj =
    primaryObs.inferredInjuryType ||
    matchingObs.find(o => o.inferredInjuryType)?.inferredInjuryType ||
    priorWeekInjuryType ||
    '';

  const latestObservedPracticeReturnObs =
    matchingObs
      .filter(o => o.hasObservedPracticeReturn || o.signalType === 'OBSERVED_PRACTICE_RETURN')
      .sort((a, b) => b.pubMs - a.pubMs)[0] || null;

  return {
    hasSignal: confidence >= 0.12 || hasOfficialTxDesignation || hasOfficialActivationFromIr || hasOfficialPlacedOnIr,
    signalType: hasOfficialPlacedOnIr && !hasOfficialActivationFromIr ? 'PLACED_ON_IR' : primaryObs.signalType,
    direction: hasOfficialPlacedOnIr && !hasOfficialActivationFromIr ? -1.0 : Number(netDirection.toFixed(3)),
    confidence: hasOfficialPlacedOnIr && !hasOfficialActivationFromIr ? Math.max(0.95, Number(confidence.toFixed(3))) : Number(confidence.toFixed(3)),
    corroboratingCount: matchingObs.length,
    hasCoachOrGmQuote: matchingObs.some(o => o.hasCoachQuote),
    hasOfficialTxDesignation,
    hasOfficialActivationFromIr,
    hasOfficialPlacedOnIr: Boolean(hasOfficialPlacedOnIr && !hasOfficialActivationFromIr),
    hasAuthoritativePlacedOnIr: Boolean(
      (hasAuthoritativePlacedOnIr || placedOnIrSourceCount >= 2) && !hasOfficialActivationFromIr
    ),
    placedOnIrSourceCount: hasOfficialPlacedOnIr && !hasOfficialActivationFromIr ? placedOnIrSourceCount : 0,
    placedOnIrPubMs: hasOfficialPlacedOnIr && !hasOfficialActivationFromIr ? placedOnIrPubMs : 0,
    placedOnIrIsSeasonEnding: Boolean(hasOfficialPlacedOnIr && !hasOfficialActivationFromIr && placedOnIrIsSeasonEnding),
    placedOnIrClause: hasOfficialPlacedOnIr && !hasOfficialActivationFromIr ? placedOnIrClause : '',
    hasWindowNotOpeningSignal:
      hasWindowNotOpeningSignal &&
      (primaryObs.signalType === 'WINDOW_NOT_OPENING_THIS_WEEK' || dominantSign < 0),
    hasObservedPracticeReturn: Boolean(latestObservedPracticeReturnObs && dominantSign > 0),
    observedPracticeReturnPubMs: latestObservedPracticeReturnObs ? latestObservedPracticeReturnObs.pubMs : 0,
    observedPracticeReturnText: latestObservedPracticeReturnObs ? latestObservedPracticeReturnObs.scopedClause || '' : '',
    inferredInjuryType: bestInferredInj,
    exitedWithoutReturn: matchingObs.some(o => o.exitedWithoutReturn),
    isAggravation: matchingObs.some(o => o.isAggravation),
    hasLateSetback: matchingObs.some(o => o.hasLateSetback),
    isMultiWeekOrSurgery: matchingObs.some(o => o.isMultiWeekOrSurgery),
    latestPubMs: newestPubMs,
    leadClause: primaryObs.scopedClause,
    reporters: matchingObs.map(o => o.reporterLabel)
  };
}

/**
 * Empirical-Bayes in-season per-player availability history extractor (works across ALL 32 NFL teams
 * using `weeklyHistory2026` + `weeklyLog2026`, strictly prior to `currentWeek` to prevent leakage).
 * Captures:
 *  - Player's actual Questionable-to-Active conversion record this season (e.g., Mike Evans 6/6, Upton Stout 6/7)
 *  - Whether player is a proven DNP-Questionable outlier who plays without Friday practice
 *  - Consecutive recent games ALREADY played through the exact same injury tag (managed chronic load vs acute injury!)
 */
export function derivePlayerInSeasonAvailabilityPrior({
  weeklyHistory = [],
  weeklyLog = [],
  injuryType = '',
  currentWeek = null,
  byeWeek = 8
} = {}) {
  const empty = {
    questionablePlayed: 0,
    questionableTotal: 0,
    dnpQuestionablePlayed: 0,
    dnpQuestionableTotal: 0,
    sameInjuryConsecutivePlayed: 0,
    hasData: false
  };
  if (!Array.isArray(weeklyHistory) || weeklyHistory.length === 0 || !Array.isArray(weeklyLog) || weeklyLog.length === 0) {
    return empty;
  }

  const curWk = Number(currentWeek || 0);
  const bw = Number(byeWeek || 8);
  const playedWeeks = new Set();
  for (const l of weeklyLog) {
    const wk = Number(l?.wk ?? l?.week ?? 0);
    if (!Number.isFinite(wk) || wk <= 0) continue;
    if (curWk > 0 && wk >= curWk) continue;
    const snaps = Number(l?.oSn || 0) + Number(l?.dSn || 0) + Number(l?.stSn || 0) + Number(l?.snaps || 0);
    const hasStats =
      Number(l?.tgt || 0) > 0 ||
      Number(l?.rec || 0) > 0 ||
      Number(l?.att || 0) > 0 ||
      Number(l?.car || 0) > 0 ||
      Number(l?.tkl || 0) > 0 ||
      l?.played === true;
    if (snaps > 0 || hasStats) playedWeeks.add(wk);
  }
  if (playedWeeks.size === 0) return empty;

  let questionablePlayed = 0;
  let questionableTotal = 0;
  let dnpQuestionablePlayed = 0;
  let dnpQuestionableTotal = 0;
  const histByWeek = new Map();

  for (const h of weeklyHistory) {
    const wk = Number(h?.week || 0);
    if (!Number.isFinite(wk) || wk <= 0) continue;
    if (curWk > 0 && wk >= curWk) continue;
    histByWeek.set(wk, h);
    const gs = String(h?.gameStatus || '').trim().toLowerCase();
    const ps = String(h?.practiceStatus || '').trim().toLowerCase();
    const played = playedWeeks.has(wk);
    if (gs === 'questionable') {
      questionableTotal += 1;
      if (played) questionablePlayed += 1;
      if (ps.includes('did not') || ps === 'dnp') {
        dnpQuestionableTotal += 1;
        if (played) dnpQuestionablePlayed += 1;
      }
    }
  }

  // Count consecutive completed games immediately prior to currentWeek where player suited up with this exact injury body part
  let sameInjuryConsecutivePlayed = 0;
  const injClean = String(injuryType || '').toLowerCase().trim();
  const primaryBodyToken =
    injClean && !isRestOrPersonalInjuryLabel(injClean) && !isPureIllnessLabel(injClean)
      ? injClean
          .replace(/\b(?:high|low|left|right|sprain|strain|soreness|injury|bruise)\b/gi, ' ')
          .split(/[ ,/-]+/)
          .map(s => s.trim())
          .find(t => t.length >= 3) || ''
      : '';
  if (primaryBodyToken && curWk > 1) {
    let checkWk = curWk - 1;
    let steps = 0;
    while (checkWk >= 1 && steps < 6) {
      if (checkWk === bw) {
        checkWk -= 1;
        continue;
      }
      steps += 1;
      const h = histByWeek.get(checkWk);
      const histInj = String(h?.injury || '').toLowerCase();
      if (playedWeeks.has(checkWk) && histInj.includes(primaryBodyToken)) {
        sameInjuryConsecutivePlayed += 1;
        checkWk -= 1;
      } else {
        break;
      }
    }
  }

  return {
    questionablePlayed,
    questionableTotal,
    dnpQuestionablePlayed,
    dnpQuestionableTotal,
    sameInjuryConsecutivePlayed,
    hasData: questionableTotal > 0 || sameInjuryConsecutivePlayed > 0
  };
}

/**
 * Computes prior-week missed-game streak and whether the player logged practice participation
 * (`LP` or `FP`) vs `DNP` during the prior week, anchored to 2024–2026 NFL empirical rollover rates
 * (Missed game + Prior LP/FP = 51.8%–67% vs Missed game + Prior DNP = 30.4%–38%).
 */
export function derivePriorWeekAbsenceProfile({
  weeklyHistory = [],
  currentWeek = null,
  byeWeek = 8,
  rawStatus = '',
  beatNote = ''
} = {}) {
  const stLower = String(rawStatus || '').toLowerCase().trim();
  const noteLower = String(beatNote || '').toLowerCase();
  let missedPriorGame = false;
  let consecutiveMissedGames = 0;
  let priorWeekPracticed = null;

  if (Array.isArray(weeklyHistory) && weeklyHistory.length > 0 && Number.isFinite(Number(currentWeek))) {
    const curWk = Number(currentWeek);
    const byWk = new Map();
    for (const h of weeklyHistory) {
      const w = Number(h?.week);
      if (w >= 1 && w < curWk) byWk.set(w, h);
    }
    let probeWk = curWk - 1;
    if (probeWk === Number(byeWeek)) probeWk -= 1;

    while (probeWk >= 1) {
      if (probeWk === Number(byeWeek)) {
        probeWk -= 1;
        continue;
      }
      const entry = byWk.get(probeWk);
      const gs = String(entry?.gameStatus || '').toLowerCase();
      if (entry && (gs === 'out' || gs === 'inactive' || gs === 'doubtful')) {
        consecutiveMissedGames += 1;
        if (missedPriorGame === false) {
          missedPriorGame = true;
          const ps = String(entry.practiceStatus || '').toLowerCase();
          if (ps.includes('limited') || ps.includes('full') || ps === 'lp' || ps === 'fp') {
            priorWeekPracticed = true;
          } else if (ps.includes('did not') || ps === 'dnp') {
            priorWeekPracticed = false;
          }
        }
        probeWk -= 1;
      } else {
        break;
      }
    }
  }

  if (
    !missedPriorGame &&
    (stLower === 'out' ||
      stLower === 'inactive' ||
      /\b(?:sidelined previously|missed (?:sunday|monday|thursday|saturday|last week|week \d+)|missed (?:the (?:[a-z0-9'.-]+ )?)?(?:last|past) (?:two|three|four|five|six|\d+) (?:games|contests|matchups)|has missed (?:the )?(?:last|past )?(?:two|three|four|five|six|\d+) (?:consecutive |straight )?(?:games|contests|matchups)|missing (?:a |his )?(?:second|third|fourth|fifth) (?:straight|consecutive)|miss his (?:second|third|fourth|fifth) (?:straight|consecutive)|staying behind|stayed behind|hasn['’]?t played since|has not played since|for the first time since week \d+)\b/i.test(
        noteLower
      ))
  ) {
    missedPriorGame = true;
    consecutiveMissedGames = Math.max(1, consecutiveMissedGames);
  }

  const streakWordMap = {
    two: 2, second: 2,
    three: 3, third: 3,
    four: 4, fourth: 4,
    five: 5, fifth: 5,
    six: 6, sixth: 6
  };
  const streakMatch = noteLower.match(
    /\b(?:(second|third|fourth|fifth|sixth)\s+(?:straight|consecutive)|(?:last|past)\s+(two|three|four|five|six|\d+)\s+(?:games|contests|matchups)|(two|three|four|five|six|\d+)\s+(?:consecutive|straight)\s+(?:games|contests|matchups))\b/i
  );
  if (streakMatch) {
    const tok = (streakMatch[1] || streakMatch[2] || streakMatch[3] || '').toLowerCase();
    const parsedCnt = streakWordMap[tok] || Number(tok) || 2;
    consecutiveMissedGames = Math.max(parsedCnt, consecutiveMissedGames);
  } else if (/\bconsecutive\s+(?:games|contests)\b/i.test(noteLower)) {
    consecutiveMissedGames = Math.max(2, consecutiveMissedGames);
  }

  if (priorWeekPracticed === null && missedPriorGame) {
    if (/\b(?:trio of limited practices|limited practices during the week|limited all week|practiced on a limited basis)\b/i.test(noteLower)) {
      priorWeekPracticed = true;
    } else if (
      /\b(?:hasn['’]?t been able to practice|has not been able to practice|wasn['’]?t able to practice|was not able to practice|trio of ['’]?dnps?['’]?|logging ['’]?dnps?['’]? last week|did not practice all week|not practicing in any capacity|hasn['’]?t practiced|has not practiced|without practicing)\b/i.test(
        noteLower
      )
    ) {
      priorWeekPracticed = false;
    }
  }

  return {
    missedPriorGame,
    consecutiveMissedGames,
    priorWeekPracticed
  };
}

const CLEARED_CONCUSSION_AFFIRM_RE =
  /\b(?:cleared(?:\s+from)?|exited|passed|out\s+of)\s+(?:the\s+)?(?:(?:nfl|league)'?s?\s+)?concussion\s+protocol\b/i;

const PROSPECTIVE_OR_NEGATED_CONCUSSION_CLEAR_RE = new RegExp(
  [
    `\\b(?:be|being)\\s+cleared\\b`,
    `\\b(?:not|${NEG_CONTRACTION_SRC}|never|no\\s+longer|yet\\s+to(?:\\s+be)?|has\\s+not|have\\s+not|had\\s+not|still\\s+in|remains?\\s+in)\\s+(?:yet\\s+)?(?:been\\s+|be\\s+)?(?:cleared(?:\\s+from)?|exited|passed|out\\s+of|(?:the\\s+)?(?:(?:nfl|league)'?s?\\s+)?concussion\\s+protocol)\\b`,
    `\\b(?:could|might|may|will|would|should|if|whether|unless|assuming|before|until|needs?\\s+to|has\\s+to|have\\s+to|must|expected\\s+to|likely\\s+to|unlikely\\s+to|hoping\\s+to|hopeful\\s+to|hopes?\\s+to|on\\s+track\\s+to|close\\s+to|trying\\s+to|looking\\s+to|aiming\\s+to|scheduled\\s+to|slated\\s+to|projected\\s+to|set\\s+to)\\b[^.;!?]{0,42}\\b(?:clear(?:ed|s|ing)?|exit(?:ed|s|ing)?|pass(?:ed|es|ing)?|out\\s+of)\\b`
  ].join('|'),
  'i'
);

export function hasClearedConcussionProtocolSignal(beatNote = '') {
  if (!beatNote) return false;
  const norm = stripInitialAndHonorificDots(beatNote);
  const sentences = norm
    .split(/(?:(?<![0-9])[.!]+(?=\s|$)|(?<=\?)(?=\s|$)|\n+|;)/)
    .map(s => s.trim())
    .filter(Boolean);
  for (const sent of sentences) {
    if (/\?\s*$/.test(sent)) continue;
    const clauses = sent
      .split(/,\s+(?=(?:but|though|although|however|while|whereas)\b)/i)
      .map(c => c.trim())
      .filter(Boolean);
    for (const clause of clauses) {
      if (!CLEARED_CONCUSSION_AFFIRM_RE.test(clause)) continue;
      if (PROSPECTIVE_OR_NEGATED_CONCUSSION_CLEAR_RE.test(clause)) continue;
      return true;
    }
  }
  return false;
}

/**
 * Normalizes a single day's practice string into a canonical code:
 * 'FP' | 'LP' | 'DNP_REST' | 'DNP' | 'NONE'
 */
export function normalizePracticeCode(rawText = '', injuryType = '') {
  const s = String(rawText || '').toLowerCase().trim();
  if (!s || s === '-' || s === 'n/a') return 'NONE';
  if (s === 'fp' || s.includes('full')) return 'FP';
  if (s === 'lp' || s.includes('limited')) return 'LP';
  if (
    s === 'vet rest' ||
    s === 'rest' ||
    s === 'dnp_rest' ||
    s.includes('rest') ||
    isRestOrPersonalInjuryLabel(injuryType)
  ) {
    return 'DNP_REST';
  }
  if (s === 'dnp' || s.includes('did not') || s.includes('out')) return 'DNP';
  return 'NONE';
}

const PT_WEEKDAY_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23'
});

function extractPtDayMeta(epochMs) {
  const parts = PT_WEEKDAY_FORMATTER.formatToParts(new Date(epochMs));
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
    year,
    month,
    day,
    weekday,
    dayIndex: Math.floor(Date.UTC(year, month - 1, day) / 86_400_000),
    minutesOfDay: hour * 60 + minute
  };
}

/**
 * Returns true if the given canonical practice day slot (`'wed' | 'thu' | 'fri'`) could causally
 * have occurred by `refMs` relative to `kickoffIso`.
 * - For domestic NFL games (`koPt.hour >= 9` PT, non-Wed), blocks any prior calendar day AND pre-7:00 AM PT
 *   (pre-10:00 AM ET) morning blurbs before any club practice starts.
 * - For international games (London/Europe morning PT or Melbourne Wed), preserves timezone-tolerant hour offsets.
 */
export function isPracticeSlotCausallyOpen(slot = '', kickoffIso = '', refMs = Date.now()) {
  if (!slot) return false;
  const koMs = kickoffIso ? Date.parse(kickoffIso) : NaN;
  const ts = Number.isFinite(refMs) ? refMs : Date.now();
  if (!Number.isFinite(koMs) || ts >= koMs) return true;

  const koPt = resolveGameKickoffDayMeta(koMs);
  const refPt = extractPtDayMeta(ts);
  const leadDays = getPracticeReportLeadDays(koPt.weekday);
  const isDomesticKo = koPt.minutesOfDay >= 9 * 60;
  if (isDomesticKo) {
    const daysUntilGame = koPt.dayIndex - refPt.dayIndex;
    const slotMaxDays = slot === 'wed' ? leadDays : slot === 'thu' ? leadDays - 1 : leadDays - 2;
    if (daysUntilGame > slotMaxDays) return false;
    if (daysUntilGame === slotMaxDays && refPt.minutesOfDay < 7 * 60) return false;
    return true;
  }
  const hoursBeforeKo = (koMs - ts) / 3_600_000;
  if (slot === 'wed' && hoursBeforeKo > leadDays * 24 + 18) return false;
  if (slot === 'thu' && hoursBeforeKo > (leadDays - 1) * 24 + 16) return false;
  if (slot === 'fri' && hoursBeforeKo > (leadDays - 2) * 24 + 16) return false;
  return true;
}

const PRACTICE_DAY_WORD_SRC = 'sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?';

const GAME_DAY_REF_MASK_RE = new RegExp(
  `\\b(?:${PRACTICE_DAY_WORD_SRC})(?:['’]s)?\\s+(?:win|loss|tie|game|contest|matchup|showdown|bout|opener|finale|clash|meeting|victory|defeat|tilt)\\b`,
  'gi'
);

/**
 * Shared guard rejecting hypothetical, conditional, obligation, future-tense, and expectation prose
 * (e.g., "He'll probably have to log a full practice Friday", "will likely need to upgrade to full participation",
 * "A full practice Friday would likely be enough", "would assuage concern by turning in a full practice Friday",
 * "If he's able to upgrade", "has one more chance Friday to upgrade", "contingent on him turning in a full practice")
 * without rejecting confirmed past-tense practice reports ("was limited Thursday and could play Sunday").
 */
const SPECULATIVE_OR_FUTURE_PRACTICE_GUARD_RE = new RegExp(
  [
    `\\bassuming\\b`,
    `\\bideally\\b`,
    `\\bif\\s+(?:he|she|they|[a-z'.-]{2,20})(?:['’](?:s|re|d|ll))?\\s+(?:is|are|can|cannot|can['’]?t|could|couldn['’]?t|does|doesn['’]?t|do|don['’]?t|isn['’]?t|aren['’]?t|won['’]?t|manages?|logs?|practices?|participates?|gets?|remains?|upgrades?|returns?|turns?|fails?|able|unable)\\b`,
    `\\bif\\s+(?:he['’]s|she['’]s|they['’]re)\\b`,
    `\\bwhether\\s+(?:he|she|they|[a-z'.-]{2,20})\\b`,
    `\\bunless\\s+(?:he|she|they|[a-z'.-]{2,20})\\b`,
    `\\bprovided\\s+(?:that\\s+)?(?:he|she|they)\\b`,
    `\\bbarring\\s+a\\s+setback\\b`,
    `\\b(?:contingent|dependent|depends?|hinges?|hinging|reliant|relies?)\\s+(?:up)?on\\b`,
    `\\bat\\s+least\\s+a\\s+(?:limited|full)\\b`,
    `(?:\\b(?:is|are|be|being)|['’](?:s|re))\\s+able\\s+to\\s+(?:log|practice|participate|upgrade|return|get|turn\\s+in)\\b`,
    `\\bthere['’]?s\\s+a\\s+chance\\b`,
    `\\b(?:one\\s+more|final|last|another|a)\\s+chance\\s+(?:(?:${PRACTICE_DAY_WORD_SRC}|today)\\s+)?to\\s+(?:log|practice|participate|upgrade|be\\s+(?:a\\s+)?(?:limited|full)|turn\\s+in|return)\\b`,
    `\\bchance\\s+(?:to|of|at|he|she|they)\\b`,
    `\\bopportunit(?:y|ies)\\s+to\\b`,
    `\\b(?:unlikely|likely)\\s+to\\s+(?:be\\s+listed\\b|(?:participate\\s+in\\s+|be\\b[^.;]{0,40}\\b)?(?:practice|participant|limited|full|dnp|non-participant))\\b`,
    `\\b(?:appears?|seems?)\\s+(?:unlikely|likely|poised|set|headed)\\s+to\\s+be\\b`,
    `\\b(?:anything|nothing)\\s+more\\s+than\\s+a\\s+(?:limited|full)\\b`,
    `\\bmore\\s+than\\s+a\\s+(?:limited|full)\\b`,
    `\\bhoping\\s+to\\s+(?:be|log|practice|participate|upgrade|get|return)\\b`,
    `\\bhope(?:s|ful)?\\s+to\\b`,
    `\\bhope(?:s|ful)?\\b[^.;]{0,55}\\bpractice\\b`,
    `\\bexpect(?:s|ed|ing)?\\s+to\\s+(?:be|log|practice|participate|upgrade|return|miss|sit\\s+out)\\b`,
    `\\bexpect(?:s|ed|ing)?\\b[^.;]{0,55}\\b(?:back|at|to)\\s+practice\\b`,
    `\\b(?:projected|slated|scheduled|in\\s+line|poised|looking|aiming|trying|on\\s+track|set|targeting|eyeing|close)\\s+to\\b`,
    `\\bplan(?:s|ning)?\\s+to\\s+(?:practice|open|participate|log|upgrade)\\b`,
    `\\b(?:needs?|has|have|must|required)\\s+to\\s+(?:log|practice|participate|upgrade|be\\s+(?:a\\s+)?(?:limited|full)|turn\\s+in|get\\s+(?:a\\s+)?(?:limited|full)|return\\s+to\\s+(?:limited|full|practice))\\b`,
    `(?:\\bwill|\\bwon['’]?t|[a-z]['’]ll)\\s+(?:(?:still|likely|probably|presumably|also|potentially|almost\\s+certainly)\\s+){0,3}(?:(?:need|have)\\s+to\\s+)?(?:practice|participate|be\\s+listed\\b|be\\s+(?:a\\s+)?(?:dnp|non-participant|limited|full|able)|log\\b|upgrade\\b|return\\b|turn\\s+in\\b|get\\s+(?:a|in|on|back)\\b|not\\s+practice|miss\\b|sit\\s+out\\b)`,
    `\\b(?:could|might|may|would|should)\\s+(?:(?:still|likely|probably|potentially|need\\s+to|have\\s+to|be\\s+able\\s+to)\\s+){0,3}(?:be\\s+listed\\b|be\\s+(?:a\\s+)?(?:dnp|non-participant|limited|full|able|contingent)|log\\b|practice\\b|participate\\b|upgrade\\b|return\\s+to\\b|turn\\s+in\\b|miss\\b|sit\\s+out\\b)`,
    `\\b(?:should|could|might|may|will|['’]ll)\\s+(?:(?:still|likely|probably|presumably|potentially)\\s+){0,2}(?:appear|show\\s+up)\\s+on\\s+(?:the\\s+)?(?:injury|practice)\\s+report\\b`,
    `\\b(?:full|limited)\\s+(?:practice|session|participation|participant)(?:\\s+(?:on\\s+|in\\s+)?(?:${PRACTICE_DAY_WORD_SRC}))?\\s+(?:would|could|should|might|may)\\b`,
    `\\b(?:would|could|should|might|may)\\b[^.;]{0,75}\\bby\\s+(?:logging|turning\\s+in|practicing|participating|upgrading|being)\\b`,
    `\\bby\\s+(?:logging|turning\\s+in|practicing|participating|upgrading)\\s+(?:a\\s+|an\\s+|to\\s+)?(?:full|limited)\\b`,
    `\\bshould\\s+(?:give|provide|shed)\\b[^.;]{0,55}\\b(?:report|context|insight)\\b`,
    `\\bworth\\s+(?:keeping\\s+an\\s+eye|monitoring)\\b[^.;]{0,65}\\bpractice\\b`
  ].join('|'),
  'i'
);

/**
 * Recognizes factual NFL short-week estimated walkthrough reports (past-tense counterfactuals such as
 * "would not have participated if there was a practice Monday", "would've all been considered limited",
 * "estimated as a non-participant Monday") so the future-tense speculative guard never rejects them!
 */
const SHORT_WEEK_ESTIMATED_WALKTHROUGH_RE = new RegExp(
  [
    `\\bwould(?:\\s+not|n['’]?t)\\s+have\\s+(?:participated|practiced|been\\s+(?:able\\s+to\\s+practice|limited|a\\s+full\\s+participant))\\b`,
    `\\bwould(?:['’]?ve|\\s+have)\\s+(?:all\\s+)?been\\s+(?:considered\\s+|listed\\s+(?:as\\s+)?)?(?:a\\s+)?(?:dnp|non[- ]?participant|limited(?:\\s+(?:practice\\s+)?participant)?|full(?:\\s+(?:practice\\s+)?participant)?)\\b`,
    `\\bwould(?:['’]?ve|\\s+have)\\s+(?:practiced\\s+in\\s+full|been\\s+held\\s+out|sat\\s+out|missed\\s+practice)\\b`,
    `\\b(?:was|were|is|are)\\s+estimated\\s+(?:as\\s+(?:a\\s+)?)?(?:dnp|non[- ]?participant|limited(?:\\s+(?:practice\\s+)?participant)?|full(?:\\s+(?:practice\\s+)?participant)?)\\b[^.;]{0,42}\\b(?:${PRACTICE_DAY_WORD_SRC}|today|initial|first|estimated|walk[- ]?through)\\b`
  ].join('|'),
  'i'
);

/**
 * Recognizes unhedged same-day head-coach / club pre-practice declarations
 * (e.g., "Kyle Shanahan said that Evans (Achilles) will practice on a limited basis Tuesday",
 * "Shanahan said Samuel will be listed as a limited participant in Tuesday's practice")
 * while strictly excluding hedged/speculative futures ("likely", "probably", "need to", "expected", "if", "tomorrow").
 */
const COACH_CONFIRMED_PRACTICE_DECL_RE =
  /\b(?:head\s+coach|coach\s+[a-z'.-]{2,20}|team|club|shanahan|mcvay|macdonald|reid|campbell|harbaugh|lafleur|o['’]?connell|sirianni|payton|ryans|vrabel|mcdaniel|mcdermott|tomlin|bowles|taylor|steichen|quinn|morris|canales|coen|johnson|glenn|moore|carroll|schottenheimer|gannon|stefanski|daboll)\b[^.;]{0,65}\b(?:said|announced|confirmed|told\s+reporters|noted|revealed)\b[^.;]{0,115}\b(?:will\s+(?:not\s+practice|not\s+participate|sit\s+out|be\s+held\s+out|miss\s+practice|practice\s+(?:on\s+a\s+limited\s+basis|in\s+a\s+limited\s+(?:capacity|role)|in\s+full|fully)|be\s+(?:listed\s+(?:as\s+)?)?(?:a\s+)?(?:dnp|non[- ]?participant|limited(?:\s+(?:practice\s+)?participant)?|full(?:\s+(?:practice\s+)?participant)?)|go\s+down\s+as\s+(?:a\s+)?(?:dnp|non[- ]?participant|limited(?:\s+(?:practice\s+)?participant)?|full(?:\s+(?:practice\s+)?participant)?))|won['’]?t\s+(?:practice|participate))\b/i;

const PRACTICE_HEDGE_WORDS_RE =
  /\b(?:likely|unlikely|probably|potentially|possibly|presumably|hopefully|hoping|hope(?:s|ful)?|expect(?:s|ed|ing)?|need(?:s)?\s+to|ha(?:s|ve)\s+to|must|could|might|may|tomorrow|next\s+week|if\s+(?:he|she|they)|unless|whether|chance\s+to|opportunit(?:y|ies)\s+to)\b/i;

function isSpeculativeOrFuturePracticeClause(text = '') {
  const s = String(text || '');
  if (!s) return false;
  if (SHORT_WEEK_ESTIMATED_WALKTHROUGH_RE.test(s) && !PRACTICE_HEDGE_WORDS_RE.test(s)) {
    return false;
  }
  if (COACH_CONFIRMED_PRACTICE_DECL_RE.test(s) && !PRACTICE_HEDGE_WORDS_RE.test(s)) {
    return false;
  }
  return SPECULATIVE_OR_FUTURE_PRACTICE_GUARD_RE.test(s);
}

const NEGATED_FP_SEG_RE = new RegExp(
  `\\b(?:not|${NEG_CONTRACTION_SRC}|never|no\\s+longer|yet\\s+to\\s+be|unlikely\\s+to\\s+be)\\s+(?:a\\s+)?(?:full\\s+(?:practice\\s+)?participant|full\\s+go|practicing\\s+in\\s+full|practiced\\s+in\\s+full|upgraded\\s+to\\s+(?:a\\s+)?full)\\b`,
  'i'
);
const NEGATED_LP_SEG_RE = new RegExp(
  `\\b(?:not|${NEG_CONTRACTION_SRC}|never|no\\s+longer|without\\s+being|yet\\s+to\\s+be)\\s+(?:a\\s+)?(?:limited(?:\\s+(?:practice\\s+)?participant|\\s+in|\\s+at|\\s+during)?|upgraded\\s+to\\s+(?:a\\s+)?limited)\\b`,
  'i'
);
const NEGATED_DNP_SEG_RE = new RegExp(
  `\\b(?:not|${NEG_CONTRACTION_SRC}|never|no\\s+longer)\\s+(?:held\\s+out|sidelined|an\\s+observer|absent\\s+from|missing\\s+(?:[\\w' -]{0,20}\\s+)?practice|missed\\s+(?:[\\w' -]{0,20}\\s+)?practice|sat\\s+out|sitting\\s+out|downgraded\\s+to\\s+(?:a\\s+)?dnp)\\b`,
  'i'
);

/**
 * Parses Wednesday / Thursday / Friday practice participation codes from official nflverse status,
 * slash notation (`DNP/LP/FP`), and prose beat/injury wire comments (used identically for 49ers & Opponents).
 * When `kickoffIso` is provided, enforces causal timestamp bounds using `min(blurbDateIso/publishedAtMs, nowMs)`
 * so earlier-week or pre-practice blurbs can NEVER fabricate future practice days (`thu`/`fri`) that have not yet occurred,
 * and never invents `LP` from bare `"questionable"` placeholder strings!
 */
export function extractPracticeDaysFromText({
  statusRaw = '',
  injuryType = '',
  shortComment = '',
  longComment = '',
  nflversePracticeStatus = '',
  kickoffIso = '',
  blurbDateIso = '',
  publishedAtMs = null,
  nowMs = Date.now(),
  allowHeuristicFill = true
} = {}) {
  const combined = `${shortComment || ''} ${longComment || ''}`.replace(/[’‘]/g, "'").replace(/[–—]/g, '-').trim();
  const lower = combined.toLowerCase();
  const stLower = String(statusRaw || '').toLowerCase().trim();
  const isRest =
    isRestOrPersonalInjuryLabel(injuryType) ||
    (!injuryType && /\b(?:vet(?:eran)?\s+rest|resting\s+player|not\s+injury\s+related)\b/.test(lower));

  const koMs = kickoffIso ? Date.parse(kickoffIso) : NaN;
  const koWeekday = Number.isFinite(koMs) ? resolveGameKickoffDayMeta(koMs).weekday : 'Sun';
  const mapDayWordToCanonicalSlot = dayWord => {
    const wd = String(dayWord || '').slice(0, 3).toLowerCase();
    if (koWeekday === 'Wed') {
      if (wd === 'sun') return 'wed';
      if (wd === 'mon') return 'thu';
      if (wd === 'tue') return 'fri';
      return null;
    }
    if (koWeekday === 'Tue') {
      if (wd === 'sat') return 'wed';
      if (wd === 'sun') return 'thu';
      if (wd === 'mon') return 'fri';
      return null;
    }
    if (koWeekday === 'Thu') {
      if (wd === 'mon') return 'wed';
      if (wd === 'tue') return 'thu';
      if (wd === 'wed') return 'fri';
      return null;
    }
    if (koWeekday === 'Fri' || koWeekday === 'Sat') {
      if (wd === 'tue') return 'wed';
      if (wd === 'wed') return 'thu';
      if (wd === 'thu') return 'fri';
      return null;
    }
    if (koWeekday === 'Mon') {
      if (wd === 'thu') return 'wed';
      if (wd === 'fri') return 'thu';
      if (wd === 'sat') return 'fri';
      return null;
    }
    if (wd === 'wed') return 'wed';
    if (wd === 'thu') return 'thu';
    if (wd === 'fri') return 'fri';
    return null;
  };

  const DAY_WORD_SRC = PRACTICE_DAY_WORD_SRC;

  const DNP_SEG_RE = new RegExp(
    `\\b(?:did not practice|didn't practice|did not participate|didn't participate|isn't practic(?:ing|e)|aren't practic(?:ing|e)|wasn't practic(?:ing|e)|weren't practic(?:ing|e)|isn't participating|aren't participating|wasn't participating|weren't participating|not practicing|not participating|not (?:seen|spotted) (?:at|during|in) (?:(?:${DAY_WORD_SRC}|today)(?:'s)?\\s+)?practice|not on the practice field|non-participants?|dnps?\\s+(?:on|in|for)\\s+(?:${DAY_WORD_SRC}|today)|listed\\s+as\\s+(?:a\\s+)?dnps?|estimated\\s+as\\s+(?:a\\s+)?(?:dnp|non-participant)|would(?:\\s+not|n't)\\s+have\\s+(?:participated|practiced)|would(?:'ve|\\s+have)\\s+(?:all\\s+)?been\\s+(?:considered\\s+|listed\\s+(?:as\\s+)?)?(?:a\\s+)?(?:dnp|non-participant)|will\\s+(?:not\\s+practice|not\\s+participate|sit\\s+out\\s+(?:[\\w' -]{0,20})?practice|be\\s+held\\s+out\\s+of\\s+(?:[\\w' -]{0,20})?practice|miss\\s+(?:[\\w' -]{0,20})?practice)|won't\\s+(?:practice|participate)|no practice|was an observer|observer (?:for|at)|sidelined\\s+(?:at|for|in|from|on|${DAY_WORD_SRC})|(?:sat|sitting)\\s+out|held out(?:\\s+of)?|absent\\s+from|downgraded\\s+(?:from\\s+(?:full|limited|lp|fp)\\s+)?to\\s+(?:a\\s+)?(?:dnp|non-participant|did\\s+not\\s+practice)|missed\\s+(?:(?:${DAY_WORD_SRC}|all\\s+three|consecutive|another|[\\w' -]{0,28})\\s+)?practices?|missed\\s+(?:(?:${DAY_WORD_SRC})(?:'s)?\\s+)?(?:sessions?|walk[- ]?throughs?)|missing\\s+(?:(?:${DAY_WORD_SRC}|[\\w' -]{0,24})\\s+)?practices?)\\b`,
    'i'
  );

  const LP_SEG_RE = new RegExp(
    `\\b(?:limited\\s+(?:practice\\s+)?participant|limited\\s+participation|limited\\s+practice|limited\\s+session|limited\\s+(?:in|at|on|during)\\s+(?:[\\w' -]{0,24})?(?:practice|session|walk[- ]?through|${DAY_WORD_SRC})|(?:was|were|remained|being|stayed|estimated\\s+as(?:\\s+a)?)\\s+limited(?!\\s+(?:in\\s+(?:the\\s+)?(?:pass\\s+rush|run\\s+game|passing\\s+game|offense|defense|red\\s+zone|snap\\s+count|touches|targets|role\\s+against)))|would(?:'ve|\\s+have)\\s+(?:all\\s+)?been\\s+(?:considered\\s+|listed\\s+(?:as\\s+)?)?(?:a\\s+)?limited|will\\s+(?:practice\\s+(?:on\\s+a\\s+limited\\s+basis|in\\s+a\\s+limited\\s+(?:capacity|role))|be\\s+(?:listed\\s+(?:as\\s+)?)?(?:a\\s+)?limited(?:\\s+(?:practice\\s+)?participant)?|go\\s+down\\s+as\\s+(?:a\\s+)?limited(?:\\s+(?:practice\\s+)?participant)?)|(?:upgraded|downgraded)\\s+(?:from\\s+(?:dnp|full|fp|non-participant)\\s+)?to\\s+(?:a\\s+)?limited|returned\\s+to\\s+limited|logged\\s+a\\s+(?:limited|capped)\\s+(?:session|practice|walk[- ]?through)|practiced\\s+(?:in\\s+a\\s+limited\\s+(?:capacity|role)|on\\s+a\\s+limited\\s+basis)|(?:(?:back\\s+at|returned\\s+to|at|in|during|working\\s+at)\\s+(?:[\\w' -]{0,20})?practice|practic(?:ing|ed))\\b[^.;]{0,48}\\b(?:non[- ]contact|no[- ]contact)\\s+jersey|(?:wearing|in)\\s+(?:a\\s+)?(?:[a-z]+,?\\s+){0,2}(?:non[- ]contact|no[- ]contact)\\s+jersey\\b[^.;]{0,48}\\b(?:(?:back\\s+at|returned\\s+to|at|in|during)\\s+(?:[\\w' -]{0,20})?practice|practic(?:ing|ed))|(?:^|[\\s,(;])limited(?=\\s+(?:${DAY_WORD_SRC})\\b))\\b`,
    'i'
  );

  const FP_SEG_RE = new RegExp(
    `\\b(?:full\\s+(?:practice\\s+)?participant|full\\s+participation|full\\s+practice|full\\s+session|full\\s+go\\s+(?:at|in|on|${DAY_WORD_SRC})|practiced\\s+in\\s+full|practiced\\s+fully|practiced\\s+without\\s+(?:limitations|restrictions)|estimated\\s+as\\s+(?:a\\s+)?full(?:\\s+(?:practice\\s+)?participant)?|would(?:'ve|\\s+have)\\s+(?:all\\s+)?been\\s+(?:considered\\s+|listed\\s+(?:as\\s+)?)?(?:a\\s+)?full(?:\\s+(?:practice\\s+)?participant)?|would(?:'ve|\\s+have)\\s+practiced\\s+in\\s+full|will\\s+(?:practice\\s+in\\s+full|practice\\s+fully|be\\s+(?:listed\\s+(?:as\\s+)?)?(?:a\\s+)?full(?:\\s+(?:practice\\s+)?participant)?)|upgraded\\s+(?:from\\s+(?:dnp|limited|lp|non-participant)\\s+)?to\\s+(?:a\\s+)?full|logged\\s+a\\s+full\\s+(?:session|practice|walk[- ]?through)|(?:^|[\\s,(;])full(?=\\s+(?:${DAY_WORD_SRC})\\b))\\b`,
    'i'
  );

  // Protect day/honorific abbreviations before splitting so "missed Wed.'s practice" is never cleaved on "."
  const dotSafeLower = lower
    .replace(/\b(mon|tue|tues|wed|thu|thurs|fri|sat|sun|jr|sr|st|vs)\./gi, '$1')
    .replace(/(\d)\.(\d)/g, '$1__DOT__$2');

  // Split multi-day practice prose into isolated clauses so "did not practice Wednesday, limited Thursday, full Friday"
  // or "upgraded to full Friday after being limited Wednesday and Thursday" never bleeds codes across days!
  const segments = dotSafeLower
    .split(
      /(?:[.!;\n]+(?=\s|$)|,\s*|\b(?:but|while|whereas|before|after|then|following|prior\s+to)\b|\band\s+(?=(?:was\s+|were\s+|is\s+|has\s+been\s+|remained\s+|being\s+)?(?:did\s+not|didn't|not\s+practic|not\s+participat|missed|missing|held\s+out|sat\s+out|sidelined|limited|full|practiced|logged|upgraded|downgraded|returned)))/i
    )
    .map(s => s.replace(/__DOT__/g, '.').trim())
    .filter(Boolean);

  const dayMatchRe = new RegExp(`\\b(${DAY_WORD_SRC})\\b`, 'gi');
  const slots = { wed: null, thu: null, fri: null };

  // Handle explicit triple-slash report (e.g. "DNP/LP/FP") UNLESS describing last week's log;
  // still passes through the causal calendar-aware future-day guard below!
  const slashMatch = combined.match(/\b(DNP|LP|FP)\s*\/\s*(DNP|LP|FP)\s*\/\s*(DNP|LP|FP)\b/i);
  const slashIsPriorWeek =
    slashMatch &&
    /\b(?:last\s+week|prior\s+week|previous\s+week|a\s+week\s+ago|week\s+\d+)\b/i.test(
      combined.slice(Math.max(0, (slashMatch.index || 0) - 40), (slashMatch.index || 0) + slashMatch[0].length + 28)
    );
  if (slashMatch && !slashIsPriorWeek) {
    slots.wed = slashMatch[1].toUpperCase();
    slots.thu = slashMatch[2].toUpperCase();
    slots.fri = slashMatch[3].toUpperCase();
  }

  let lastExplicitDaySlots = [];
  for (const seg of segments) {
    if (isSpeculativeOrFuturePracticeClause(seg)) {
      lastExplicitDaySlots = [];
      continue;
    }

    // Mask game-day references ("Friday's win", "Thursday's game") so prior-game absences never map onto practice slots!
    const segWithoutGameRefs = seg.replace(GAME_DAY_REF_MASK_RE, ' ');
    const segDayMatches = [...segWithoutGameRefs.matchAll(dayMatchRe)];
    const segExplicitSlots = segDayMatches.map(dm => mapDayWordToCanonicalSlot(dm[1])).filter(Boolean);

    let segCode = null;
    if (DNP_SEG_RE.test(segWithoutGameRefs) && !NEGATED_DNP_SEG_RE.test(segWithoutGameRefs)) {
      segCode = isRest ? 'Vet Rest' : 'DNP';
    } else if (FP_SEG_RE.test(segWithoutGameRefs) && !NEGATED_FP_SEG_RE.test(segWithoutGameRefs)) {
      segCode = 'FP';
    } else if (LP_SEG_RE.test(segWithoutGameRefs) && !NEGATED_LP_SEG_RE.test(segWithoutGameRefs)) {
      segCode = 'LP';
    }
    if (!segCode) {
      // Remember explicit day from negated segment ("was not limited in Friday's practice") so a coordinated
      // positive clause ("and practiced in full") inherits Friday instead of falling back to generic LP/LP/LP!
      if (segExplicitSlots.length > 0 && (NEGATED_LP_SEG_RE.test(segWithoutGameRefs) || NEGATED_FP_SEG_RE.test(segWithoutGameRefs))) {
        lastExplicitDaySlots = segExplicitSlots;
      } else if (segExplicitSlots.length > 0) {
        lastExplicitDaySlots = [];
      }
      continue;
    }

    if (
      /\bwed(?:nesday)?\s+(?:through|thru|-)\s+fri(?:day)?\b|\bmon(?:day)?\s+(?:through|thru|-)\s+wed(?:nesday)?\b|\btue(?:s(?:day)?)?\s+(?:through|thru|-)\s+thu(?:rs?(?:day)?)?\b|\bthu(?:rs?(?:day)?)?\s+(?:through|thru|-)\s+sat(?:urday)?\b|\bsun(?:day)?\s+(?:through|thru|-)\s+tue(?:s(?:day)?)?\b|\bsat(?:urday)?\s+(?:through|thru|-)\s+mon(?:day)?\b/i.test(
        segWithoutGameRefs
      )
    ) {
      slots.wed = slots.wed || segCode;
      slots.thu = slots.thu || segCode;
      slots.fri = slots.fri || segCode;
      lastExplicitDaySlots = [];
      continue;
    }

    const targetSlots = segExplicitSlots.length > 0 ? segExplicitSlots : lastExplicitDaySlots;
    for (const targetSlot of targetSlots) {
      if (targetSlot && !slots[targetSlot]) {
        slots[targetSlot] = segCode;
      }
    }
    lastExplicitDaySlots = [];
  }

  let { wed, thu, fri } = slots;

  // Apply "all week" / "trio of ..." / "second straight day" patterns ONLY on non-speculative, non-prior-week segments
  const nonSpeculativeAllWeekSegs = segments.filter(
    seg => !isSpeculativeOrFuturePracticeClause(seg) && !/\b(?:last\s+week|prior\s+week|previous\s+week)\b/i.test(seg)
  );
  const nonSpecText = nonSpeculativeAllWeekSegs.join(' ; ');
  if (/did not practice all week|missed all three practices|missing practice all week|trio of '?dnps?'?/i.test(nonSpecText)) {
    wed = wed || 'DNP';
    thu = thu || 'DNP';
    fri = fri || 'DNP';
  } else if (/limited (?:participant )?(?:in practice )?all week|limited wednesday through friday|three limited (?:sessions|practices)|trio of limited practices/i.test(nonSpecText)) {
    wed = wed || 'LP';
    thu = thu || 'LP';
    fri = fri || 'LP';
  } else if (/full participant all week|practiced in full all week|trio of full practices|three full practices/i.test(nonSpecText)) {
    wed = wed || 'FP';
    thu = thu || 'FP';
    fri = fri || 'FP';
  }
  // Consecutive-day continuity within the same current-week blurb
  // (e.g., "Jones remained limited for a second straight day" on Tue -> implies Mon was also LP if blank)
  if (!wed && thu && /\b(?:second|2nd)\s+(?:straight|consecutive)\s+(?:day|practice|session|injury\s+report|participation\s+report)\b/i.test(nonSpecText)) {
    wed = thu;
  }
  if (fri && /\b(?:third|3rd)\s+(?:straight|consecutive)\s+(?:day|practice|session|injury\s+report|participation\s+report)\b/i.test(nonSpecText)) {
    if (!thu) thu = fri;
    if (!wed) wed = fri;
  }

  // Causal calendar-aware future-day guard when upcoming `kickoffIso` is supplied:
  // Use `min(blurbDateMs, nowMs)` so a Wednesday/Thursday/prior-week blurb can NEVER fabricate a later day's practice
  // even when evaluated on Friday/Saturday, and domestic pre-7am PT (pre-10am ET) morning blurbs never populate that day!
  const ts = Number.isFinite(nowMs) ? nowMs : Date.now();
  const blurbMs = Number.isFinite(publishedAtMs)
    ? publishedAtMs
    : blurbDateIso
      ? parseFlexibleIsoMs(blurbDateIso)
      : null;
  const effectiveRefMs = blurbMs !== null && Number.isFinite(blurbMs) ? Math.min(blurbMs, ts) : ts;
  if (Number.isFinite(koMs) && effectiveRefMs < koMs) {
    const koPt = resolveGameKickoffDayMeta(koMs);
    const refPt = extractPtDayMeta(effectiveRefMs);
    const leadDays = getPracticeReportLeadDays(koPt.weekday); // Practice Day 1 = leadDays before game
    const daysUntilGame = koPt.dayIndex - refPt.dayIndex;
    const isDomesticKo = koPt.minutesOfDay >= 9 * 60;
    const isBeforeDomesticPracticeStart = isDomesticKo && refPt.minutesOfDay < 7 * 60;

    // Prior-week or pre-practice-week blurb (e.g. Tue or earlier for Sun game, or Wed before 7am PT): no practices have occurred yet!
    if (daysUntilGame > leadDays || (daysUntilGame === leadDays && isBeforeDomesticPracticeStart)) {
      return { wed: '-', thu: '-', fri: '-' };
    }
    // Practice Day 1 (e.g. Wednesday for Sun game) or Thursday before 7am PT: Thu & Fri have not happened yet!
    if (daysUntilGame === leadDays || (daysUntilGame === leadDays - 1 && isBeforeDomesticPracticeStart)) {
      return {
        wed: wed || '-',
        thu: '-',
        fri: '-'
      };
    }
    // Practice Day 2 (e.g. Thursday for Sun game) or Friday before 7am PT: Fri has not happened yet!
    if (daysUntilGame === leadDays - 1 || (daysUntilGame === leadDays - 2 && isBeforeDomesticPracticeStart)) {
      return {
        wed: wed || '-',
        thu: thu || '-',
        fri: '-'
      };
    }
    // Practice Day 3+ (Friday/Saturday/Sunday) with bare status token ("questionable") and zero prose: do not invent LP/LP/LP
    if (!wed && !thu && !fri && isBareStatusPlaceholderComment(combined) && !nflversePracticeStatus) {
      if (stLower === 'out' || stLower === 'injured reserve' || stLower === 'ir') {
        return { wed: 'DNP', thu: 'DNP', fri: 'DNP' };
      }
      if (stLower === 'doubtful') {
        return { wed: 'DNP', thu: 'DNP', fri: 'DNP' };
      }
      return { wed: '-', thu: '-', fri: '-' };
    }
  }

  const nflPrac = normalizePracticeCode(nflversePracticeStatus, injuryType);
  if (nflPrac !== 'NONE' && !fri) {
    fri = nflPrac === 'DNP_REST' ? 'Vet Rest' : nflPrac;
  }

  if (!allowHeuristicFill) {
    return {
      wed: wed || '-',
      thu: thu || '-',
      fri: fri || '-'
    };
  }

  if (!wed && !thu && !fri) {
    if (stLower === 'out' || stLower === 'injured reserve' || stLower === 'ir' || hasAffirmativeRuledOutSignal(combined)) {
      return { wed: 'DNP', thu: 'DNP', fri: 'DNP' };
    }
    if (stLower === 'doubtful') {
      return { wed: 'DNP', thu: 'DNP', fri: /limited/i.test(lower) ? 'LP' : 'DNP' };
    }
    if (
      stLower === 'active' ||
      /does not have a designation|doesn't have a designation|no injury designation|cleared to play/i.test(lower)
    ) {
      return { wed: isRest ? 'Vet Rest' : 'LP', thu: 'FP', fri: 'FP' };
    }
    if (isBareStatusPlaceholderComment(combined) && !nflversePracticeStatus) {
      return { wed: '-', thu: '-', fri: '-' };
    }
    return { wed: isRest ? 'Vet Rest' : 'LP', thu: 'LP', fri: 'LP' };
  }

  // Fill remaining slots sensibly from observed trajectory once final report window has arrived
  if (!wed) wed = thu || fri || 'LP';
  if (!thu) thu = fri || wed || 'LP';
  if (!fri) {
    if (stLower === 'out' || hasAffirmativeRuledOutSignal(combined)) fri = 'DNP';
    else if (
      stLower === 'active' ||
      /does not have a designation|doesn't have a designation|no injury designation/i.test(lower)
    ) {
      fri = 'FP';
    } else {
      fri = thu;
    }
  }

  return { wed, thu, fri };
}

const FUTURE_PRACTICE_EXPECTATION_GUARD_RE = SPECULATIVE_OR_FUTURE_PRACTICE_GUARD_RE;

const SIDE_FIELD_REHAB_OBSERVATION_RE =
  /\b(?:spotted\s+(?:running|sprinting|jogging|working|cutting|throwing|catching)|working\s+(?:on\s+(?:a|the)\s+(?:side|rehab)\s+field|with\s+trainers)|on\s+the\s+(?:side\s*lines?|side\s+field|rehab\s+field)|running\s+(?:on\s+the\s+side|routes\s+on\s+the\s+side|sprints))s?\b/i;

/**
 * Resolves which weekly practice column (`'wed' | 'thu' | 'fri'`) a beat report or official update
 * pertains to, regardless of which timezone (PT, ET, CT, London, Melbourne, Mexico City) the team is practicing in.
 */
export function resolvePracticeSlotFromReportTiming({
  text = '',
  publishedAtMs = null,
  kickoffIso = '',
  seasonYear = 2026
} = {}) {
  const lower = String(text || '').toLowerCase();
  const koMs = kickoffIso ? Date.parse(kickoffIso) : NaN;
  const koWeekday = Number.isFinite(koMs) ? resolveGameKickoffDayMeta(koMs).weekday : 'Sun';

  // Map explicit weekday mention in text to canonical slot (wed / thu / fri)
  const mapWeekdayNameToSlot = wd => {
    if (koWeekday === 'Wed') {
      if (wd === 'sun') return 'wed';
      if (wd === 'mon') return 'thu';
      if (wd === 'tue') return 'fri';
    } else if (koWeekday === 'Tue') {
      if (wd === 'sat') return 'wed';
      if (wd === 'sun') return 'thu';
      if (wd === 'mon') return 'fri';
    } else if (koWeekday === 'Thu') {
      if (wd === 'mon') return 'wed';
      if (wd === 'tue') return 'thu';
      if (wd === 'wed') return 'fri';
    } else if (koWeekday === 'Fri' || koWeekday === 'Sat') {
      if (wd === 'tue') return 'wed';
      if (wd === 'wed') return 'thu';
      if (wd === 'thu') return 'fri';
    } else if (koWeekday === 'Mon') {
      if (wd === 'thu') return 'wed';
      if (wd === 'fri') return 'thu';
      if (wd === 'sat') return 'fri';
    } else {
      if (wd === 'wed') return 'wed';
      if (wd === 'thu') return 'thu';
      if (wd === 'fri') return 'fri';
    }
    return null;
  };

  // Normalize curly apostrophes and strip speculative/future-tense clauses (e.g. "He'll have one more chance to practice Friday"
  // or "putting his status for Friday's practice in doubt") BEFORE scanning for active weekday names so Thursday DNPs
  // never hijack Friday's practice slot!
  const normLower = lower.replace(/[’‘]/g, "'");
  const factualSentences = normLower
    .split(/(?<=[.!?])\s+|\s*[;\n]+\s*/)
    .map(s => s.trim())
    .filter(s => s && !isSpeculativeOrFuturePracticeClause(s));
  const factualLower = (factualSentences.length > 0 ? factualSentences.join(' ') : normLower)
    .replace(
      /\b(?:putting\s+(?:his|their)\s+status\s+for|ahead\s+of|prior\s+to|heading\s+into|in\s+advance\s+of)\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?:'s)?\s+(?:(?:estimated|official|initial|final|first|second|third|updated|projected)\s+){0,2}(?:practice|session|walk[- ]?through|report)\b[^.;]{0,28}/gi,
      ' '
    );

  // Ignore game-day references like "Sunday's game" / "Monday's presser" when looking for practice weekday,
  // and ignore retrospective transition clauses like "After missing Wednesday's practice, Purdy returned Thursday"
  // or "Following Wednesday's report, here is Thursday's participation report" by taking the active (latest) practice weekday.
  const activeTimingLower = factualLower.replace(
    /\b(?:after|following|since)\s+(?:missing|sitting\s+out|logging|being\s+(?:limited|held\s+out)|not\s+practicing(?:\s+on)?|an?\s+)?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)(?:'s)?\s+(?:(?:estimated|official|initial|final|first|second|third|updated|projected)\s+){0,2}(?:practice|session|walk[- ]?through|injury\s+report|participation\s+report|report)\b[,;:]?\s*/gi,
    ' '
  );
  const practiceDayRe =
    /\b(?:practice[d]?|particip(?:at(?:e|ed|ing|ion)|ants?)|limited|session|report|dnp|dnps|non-participants?|observer|sidelined|sat out|returned)\b[^.;]{0,42}?\b(wednesday|thursday|friday|monday|tuesday|saturday|sunday)\b|\b(wednesday|thursday|friday|monday|tuesday|saturday|sunday)(?:'s)?\s+(?:(?:estimated|official|initial|final|first|second|third|updated|projected)\s+){0,2}(?:practice|session|walk[- ]?through|injury report|participation report|pre[- ]practice)/gi;
  const allPracticeDayMatches = [...activeTimingLower.matchAll(practiceDayRe)];
  const chosenDayMatch = allPracticeDayMatches.length > 0 ? allPracticeDayMatches[allPracticeDayMatches.length - 1] : null;
  const matchedDayWord = (chosenDayMatch?.[1] || chosenDayMatch?.[2] || '').slice(0, 3).toLowerCase();
  if (matchedDayWord) {
    const slot = mapWeekdayNameToSlot(matchedDayWord);
    if (slot) return slot;
  }

  // Check explicit MM/DD date stamp in beat report (e.g. "#49ers pre practice report 11/11")
  const mmddMatch = normLower.match(/\b(0?[1-9]|1[0-2])\/(0?[1-9]|[12]\d|3[01])\b/);
  if (mmddMatch && Number.isFinite(koMs)) {
    const mNum = Number(mmddMatch[1]);
    const dNum = Number(mmddMatch[2]);
    const koPt = extractPtDayMeta(koMs);
    const koSched = resolveGameKickoffDayMeta(koMs);
    const yr = mNum >= 8 ? Number(seasonYear) || koPt.year : (Number(seasonYear) || koPt.year) + (koPt.month <= 2 ? 0 : 1);
    const stampDayIdx = Math.floor(Date.UTC(yr, mNum - 1, dNum) / 86_400_000);
    const leadDays = getPracticeReportLeadDays(koSched.weekday);
    const diff = koSched.dayIndex - stampDayIdx;
    if (diff === leadDays) return 'wed';
    if (diff === leadDays - 1) return 'thu';
    if (diff === leadDays - 2) return 'fri';
  }

  // Fallback to UTC timestamp offset before kickoff (timezone-agnostic: covers Melbourne, London, ET, CT, PT!)
  // Guard against morning past-tense recaps of YESTERDAY's injury report (e.g. Friday 8:30 AM PT blurb saying
  // "Evans missed a second straight practice" with no weekday word and no live present-tense cue) stamping today's slot!
  if (Number.isFinite(publishedAtMs) && Number.isFinite(koMs) && publishedAtMs < koMs) {
    const koPt = resolveGameKickoffDayMeta(koMs);
    const pubPt = extractPtDayMeta(publishedAtMs);
    const isDomesticKo = koPt.minutesOfDay >= 9 * 60;
    const isUndatedMorningPastRecap =
      isDomesticKo &&
      pubPt.minutesOfDay < 10 * 60 + 30 &&
      /\b(?:did not practice|didn't practice|did not participate|didn't participate|missed\s+(?:a\s+|his\s+)?(?:second|third|consecutive|another|straight)?[\w -]{0,16}practice|was\s+(?:a\s+)?(?:non-participant|limited|held out|absent))\b/i.test(
        normLower
      ) &&
      !/\b(?:today|pre[- ]practice|start\s+of\s+practice|on\s+hand\s+for|is\s+not\s+practicing|isn't\s+practicing|are\s+not\s+practicing|aren't\s+practicing|is\s+back\s+at\s+practice|back\s+at\s+practice|spotted\s+at\s+practice)\b/i.test(
        normLower
      );
    if (isUndatedMorningPastRecap) return null;

    const leadDays = getPracticeReportLeadDays(koPt.weekday);
    const dayDiffPt = koPt.dayIndex - pubPt.dayIndex;
    if (dayDiffPt === leadDays) return 'wed';
    if (dayDiffPt === leadDays - 1) return 'thu';
    if (dayDiffPt === leadDays - 2) return 'fri';
    // International date-line tolerance (e.g., Melbourne Wednesday afternoon = Tuesday evening PT)
    const hoursBeforeKo = (koMs - publishedAtMs) / 3_600_000;
    if (leadDays === 4 && hoursBeforeKo >= 88 && hoursBeforeKo <= 116) return 'wed';
  }

  return null;
}

function computeSharedRosterSurnames(players = []) {
  const counts = new Map();
  for (const p of players || []) {
    const nm = typeof p === 'string' ? p : p?.name || '';
    const stripped = collapseInitialDots(stripGenerationalSuffix(nm)).toLowerCase();
    const parts = stripped.split(/\s+/).filter(Boolean);
    const surname = parts[parts.length - 1] || '';
    if (surname.length >= 3) {
      counts.set(surname, (counts.get(surname) || 0) + 1);
    }
  }
  const shared = new Set();
  for (const [s, cnt] of counts.entries()) {
    if (cnt >= 2) shared.add(s);
  }
  return shared;
}

export function isRestOrPersonalInjuryLabel(label = '') {
  const s = String(label || '').trim();
  if (!s) return false;
  if (!/not injury related|\bnir\b|resting player|\brest\b|personal|coach'?s decision/i.test(s)) {
    return false;
  }
  // Compound labels like "Neck, Not injury related - resting player" or "Knee / NIR - Rest" contain a real medical injury!
  const medicalRemainder = s
    .replace(/\bnot\s+injury\s+related(?:\s*[-–—:,]\s*(?:resting\s+player|veteran\s+rest|vet\s+rest|rest|personal|other))?/gi, '')
    .replace(/\bnir\s*[-–—:]?\s*(?:veteran\s+rest|vet\s+rest|resting\s+player|rest|personal|other)?/gi, '')
    .replace(/\b(?:veteran\s+rest|vet\s+rest|resting\s+player|rest|personal|coach'?s\s+decision|other)\b/gi, '')
    .replace(/[\s,/|()–—-]+/g, '')
    .trim();
  return medicalRemainder.length === 0;
}

/**
 * Returns true ONLY when the injury listing is strictly an illness (optionally paired with NIR/Rest),
 * and false for compound orthopedic/neurological listings like "Ankle, Illness" or "Concussion, Illness".
 */
export function isPureIllnessLabel(label = '') {
  const s = String(label || '').trim();
  if (!s) return false;
  if (!/\b(?:illness|flu|influenza|stomach\s+bug|viral|virus|migraine|respiratory|non-covid)\b/i.test(s)) {
    return false;
  }
  const remainder = s
    .replace(/\bnon[-\s]?covid(?:\s+illness)?\b/gi, '')
    .replace(/\b(?:illness|flu|influenza|stomach\s+bug|stomach|viral|virus|migraine|respiratory)\b/gi, '')
    .replace(/\bnot\s+injury\s+related(?:\s*[-–—:,]\s*(?:resting\s+player|veteran\s+rest|vet\s+rest|rest|personal|other))?/gi, '')
    .replace(/\bnir\s*[-–—:]?\s*(?:veteran\s+rest|vet\s+rest|resting\s+player|rest|personal|other)?/gi, '')
    .replace(/\b(?:veteran\s+rest|vet\s+rest|resting\s+player|rest|personal|other)\b/gi, '')
    .replace(/[\s,/|–—-]+/g, '')
    .trim();
  return remainder.length === 0;
}

function stripHtmlTagsBasic(html = '') {
  return stripHtmlAndDecodeEntities(html);
}

export function canonicalInjuryPlayerKey(rawName = '') {
  const raw = String(rawName || '');
  const clean =
    raw.includes('<') || raw.includes('&')
      ? stripHtmlAndDecodeEntities(raw)
      : raw;
  const k = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
  if (k === 'ogbonniaokoronkwo') return 'ogbookoronkwo';
  return k;
}

function normalizeOfficialPracticeCellShared(
  rawCell = '',
  injuryText = '',
  { allowVetRest = true, laterDayHasActivity = false } = {}
) {
  const c = String(rawCell || '').trim().toUpperCase();
  if (!c || c === '-' || c === '—') return '-';
  // In NFL GSIS injury tables, `(-)` on an earlier practice day when a later day has DNP/LP/FP means
  // the player was NOT on the injury report that day (practiced in full prior to a midweek injury/illness).
  if (c === '(-)') {
    return laterDayHasActivity ? 'FP' : '-';
  }
  const norm =
    c === 'FP' || c.startsWith('FULL')
      ? 'FP'
      : c === 'LP' || c.startsWith('LIMITED')
        ? 'LP'
        : c === 'DNP' || c.startsWith('DID NOT PARTICIPATE') || c.startsWith('DID NOT PRACTICE')
          ? 'DNP'
          : '';
  if (norm === 'DNP' && allowVetRest && isRestOrPersonalInjuryLabel(injuryText)) {
    return 'Vet Rest';
  }
  if (norm) return norm;
  return rawCell.trim();
}

function formatCleanOfficialInjuryLabel(rawInjury = '') {
  const trimmed = String(rawInjury || '').trim();
  if (!trimmed) return '';
  // Replace verbose NFL GSIS NIR phrases in-place so compound labels like "Neck, Not injury related - resting player"
  // preserve the real medical body part ("Neck, NIR - Rest") instead of discarding it!
  return trimmed
    .replace(/\bnot\s+injury\s+related\s*[-–—:]\s*personal\b/gi, 'NIR - Personal')
    .replace(/\bnot\s+injury\s+related\s*[-–—:]\s*(?:resting\s+player|veteran\s+rest|vet\s+rest|rest)\b/gi, 'NIR - Rest')
    .replace(/\bnir\s*[-–—:]\s*personal\b/gi, 'NIR - Personal')
    .replace(/\bnir\s*[-–—:]\s*(?:resting\s+player|veteran\s+rest|vet\s+rest|rest)\b/gi, 'NIR - Rest')
    .replace(/\bnir\s*\(\s*personal\s*\)/gi, 'NIR - Personal')
    .replace(/\bnir\s*\(\s*(?:resting\s+player|veteran\s+rest|vet\s+rest|rest)\s*\)/gi, 'NIR - Rest')
    .replace(/\s*,\s*/g, ', ')
    .replace(/([A-Za-z])\s*\/\s*([A-Za-z])/g, '$1 / $2')
    .trim();
}

function normalizeOfficialGameStatusShared(rawStatus = '') {
  const s = String(rawStatus || '').trim().toUpperCase();
  if (!s || s === 'UNSPECIFIED' || s === '(-)' || s === '-' || s === '—') return '';
  if (s.includes('QUESTIONABLE')) return 'Questionable';
  if (s.includes('DOUBTFUL')) return 'Doubtful';
  if (s.includes('OUT')) return 'Out';
  return '';
}

/**
 * Builds ordered official NFL club injury-report URLs, prioritizing the week-specific
 * GSIS endpoint (`/week/REG-<N>`, `/week/POST-<N>`, `/week/PRE-<N>`) BEFORE the bare
 * `/team/injury-report/` landing page (which lags on last week's table during Mon–Tue
 * of Thursday Night Football short weeks across all 32 NFL club sites).
 */
export function buildOfficialClubInjuryReportUrls(clubInjuryUrl = '', { week = null, seasonType = 'REG' } = {}) {
  const raw = String(clubInjuryUrl || '').trim();
  if (!raw) return [];
  const baseNoSlash = raw.replace(/\/+$/, '');
  const baseWithSlash = `${baseNoSlash}/`;
  const urls = [];
  const wkNum = Number(week);
  const st = String(seasonType || 'REG').trim().toUpperCase();
  if (Number.isFinite(wkNum) && wkNum > 0 && /\/team\/injury-report$/i.test(baseNoSlash)) {
    if (st === 'POST') {
      const postIdx = wkNum > 18 ? wkNum - 18 : wkNum;
      if (postIdx >= 1 && postIdx <= 5) {
        urls.push(`${baseNoSlash}/week/POST-${postIdx}`);
      }
      if (wkNum > 18) {
        urls.push(`${baseNoSlash}/week/POST-${wkNum}`);
      }
    } else if (st === 'PRE') {
      if (wkNum >= 1 && wkNum <= 4) {
        urls.push(`${baseNoSlash}/week/PRE-${wkNum}`);
      }
    } else if (wkNum >= 1 && wkNum <= 18) {
      urls.push(`${baseNoSlash}/week/REG-${wkNum}`);
    }
  }
  urls.push(baseWithSlash);
  return [...new Set(urls)];
}

/**
 * Shared Node + Browser parser for `https://www.49ers.com/team/injury-report/`
 * (CORS-enabled `access-control-allow-origin: *` on NFL CDN), returning authoritative
 * Wed / Thu / Fri participation & game statuses for BOTH the San Francisco 49ers and the weekly Opponent.
 */
export function parseOfficialClubInjuryReportHtml(html = '', oppTeamName = '', teamInput = null) {
  const activeTeam = resolveTeamConfig(teamInput || getActiveTeamConfig());
  const teamFullLower = activeTeam.fullName.toLowerCase();
  const teamNickLower = activeTeam.nickname.toLowerCase();
  const sfByKey = new Map();
  const oppByKey = new Map();
  if (!html || typeof html !== 'string') {
    return {
      hasSfReport: false,
      hasOppReport: false,
      hasSfGameDesignations: false,
      hasOppGameDesignations: false,
      reportMatchesCurrentOpponent: false,
      sfByKey,
      oppByKey
    };
  }

  const oppLower = String(oppTeamName || '').toLowerCase();
  const oppMascot = oppLower.split(/\s+/).filter(Boolean).pop() || '';
  const tableRegex = /<table[\s\S]*?<\/table>/gi;
  const candidateTables = [];
  let match;

  const PRACTICE_DAY_HDR_RE =
    /^(?:sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs(?:day)?)?|fri(?:day)?|sat(?:urday)?)$/;
  const LEADING_POS_RE =
    /^(?:QB|RB|HB|FB|WR|TE|OL|OT|OG|OC|C|G|T|LT|LG|RG|RT|DL|DT|DE|NT|EDGE|LB|ILB|OLB|MLB|CB|DB|S|FS|SS|SAF|K|PK|P|LS)\s+/;

  while ((match = tableRegex.exec(html)) !== null) {
    const tableHtml = match[0];
    const rawBefore = html
      .slice(Math.max(0, match.index - 2500), match.index)
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ');
    const precedingContext = stripHtmlTagsBasic(rawBefore).toLowerCase();
    const headers = [
      ...(tableHtml.match(/<thead[\s\S]*?<\/thead>/i)?.[0] || '').matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)
    ].map(m => stripHtmlTagsBasic(m[1]).replace(/^[*†‡•.\s]+|[*†‡•.\s]+$/g, '').toLowerCase());

    const dayColIndices = headers.reduce((acc, h, idx) => {
      if (PRACTICE_DAY_HDR_RE.test(h)) acc.push(idx);
      return acc;
    }, []);
    if (!headers.includes('player') || dayColIndices.length === 0) {
      continue;
    }
    candidateTables.push({ tableHtml, precedingContext, headers, dayColIndices });
  }

  if (candidateTables.length === 0) {
    return {
      hasSfReport: false,
      hasOppReport: false,
      hasSfGameDesignations: false,
      hasOppGameDesignations: false,
      reportMatchesCurrentOpponent: false,
      sfByKey,
      oppByKey
    };
  }

  const reportMatchesCurrentOpponent =
    !oppMascot || candidateTables.some(t => t.precedingContext.includes(oppMascot));
  if (!reportMatchesCurrentOpponent) {
    return {
      hasSfReport: false,
      hasOppReport: false,
      hasSfGameDesignations: false,
      hasOppGameDesignations: false,
      reportMatchesCurrentOpponent: false,
      sfByKey,
      oppByKey
    };
  }

  let tableIdx = 0;
  for (const { tableHtml, precedingContext, headers, dayColIndices } of candidateTables) {
    const isSf =
      (precedingContext.includes(teamFullLower) || precedingContext.includes(teamNickLower)) &&
      (!oppMascot || precedingContext.lastIndexOf(teamNickLower) > precedingContext.lastIndexOf(oppMascot));
    const targetMap = isSf || (tableIdx === 0 && !oppMascot) ? sfByKey : oppByKey;
    tableIdx += 1;

    const pIdx = headers.indexOf('player');
    const posIdx = headers.findIndex(h => h === 'position' || h === 'pos');
    const injIdx = headers.findIndex(h => h === 'injury' || h === 'injuries');
    // Map practice day columns positionally in table order (handles Sun Wed/Thu/Fri, MNF Thu/Fri/Sat, TNF Mon/Tue/Wed, Sat Tue/Wed/Thu!)
    const slot1Idx = dayColIndices[0] ?? -1;
    const slot2Idx = dayColIndices[1] ?? -1;
    const slot3Idx = dayColIndices[2] ?? -1;
    const gsIdx = headers.findIndex(h => h.includes('status'));

    const tbody = tableHtml.match(/<tbody[\s\S]*?<\/tbody>/i)?.[0] || '';
    for (const rowMatch of tbody.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...rowMatch[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(c =>
        stripHtmlTagsBasic(String(c[1] || '').replace(/<picture\b[\s\S]*?<\/picture>/gi, ' '))
      );
      let playerName = (cells[pIdx] || '')
        .replace(/^[^A-Za-z0-9]+/, '')
        .replace(/[*†‡]+$/g, '')
        .trim();
      let extractedPos = '';
      const trailPosMatch = playerName.match(/,\s*([A-Z]{1,4})$/);
      if (trailPosMatch) {
        extractedPos = trailPosMatch[1];
        playerName = playerName.slice(0, trailPosMatch.index).trim();
      }
      const leadPosMatch = playerName.match(LEADING_POS_RE);
      if (leadPosMatch) {
        if (!extractedPos) extractedPos = leadPosMatch[0].trim();
        playerName = playerName.slice(leadPosMatch[0].length).trim();
      }
      const key = canonicalInjuryPlayerKey(playerName);
      if (!key || !playerName) continue;

      const rawInjury = injIdx >= 0 ? cells[injIdx] || '' : '';
      const cleanInjury = formatCleanOfficialInjuryLabel(rawInjury);
      const normGameStatus = gsIdx >= 0 ? normalizeOfficialGameStatusShared(cells[gsIdx]) : '';

      const c1 = slot1Idx >= 0 ? cells[slot1Idx] : '-';
      const c2 = slot2Idx >= 0 ? cells[slot2Idx] : '-';
      const c3 = slot3Idx >= 0 ? cells[slot3Idx] : '-';

      const isActiveCell = v => {
        const up = String(v || '').trim().toUpperCase();
        return up === 'DNP' || up === 'LP' || up === 'LIMITED' || up === 'FP' || up === 'FULL';
      };
      const hasMidweekLp = /^(?:LP|LIMITED)$/i.test(String(c2 || '').trim()) || /^(?:LP|LIMITED)$/i.test(String(c3 || '').trim());
      const hasRestrictiveStatus = Boolean(normGameStatus && ['Questionable', 'Doubtful', 'Out'].includes(normGameStatus));
      // NFL CMS only displays `injury[0]` ("Not injury related - resting player") even when a player develops a
      // Thursday/Friday injury ("Shoulder") and is designated Questionable: never label a post-LP Friday DNP as Vet Rest!
      const allowThuRest = !hasRestrictiveStatus && !/^(?:LP|LIMITED)$/i.test(String(c1 || '').trim());
      const allowFriRest = !hasRestrictiveStatus && !hasMidweekLp;

      targetMap.set(key, {
        name: playerName,
        position: (posIdx >= 0 ? cells[posIdx] || '' : '') || extractedPos,
        injuryType: cleanInjury,
        wed: normalizeOfficialPracticeCellShared(c1, rawInjury, {
          allowVetRest: normGameStatus !== 'Out' && normGameStatus !== 'Doubtful',
          laterDayHasActivity: isActiveCell(c2) || isActiveCell(c3)
        }),
        thu: normalizeOfficialPracticeCellShared(c2, rawInjury, {
          allowVetRest: allowThuRest,
          laterDayHasActivity: isActiveCell(c3)
        }),
        fri: normalizeOfficialPracticeCellShared(c3, rawInjury, {
          allowVetRest: allowFriRest,
          laterDayHasActivity: false
        }),
        gameStatus: normGameStatus
      });
    }
  }

  const hasSfGameDesignations = [...sfByKey.values()].some(r => Boolean(r.gameStatus));
  const hasOppGameDesignations = [...oppByKey.values()].some(r => Boolean(r.gameStatus));

  return {
    hasSfReport: sfByKey.size > 0,
    hasOppReport: oppByKey.size > 0,
    hasSfGameDesignations,
    hasOppGameDesignations,
    reportMatchesCurrentOpponent: true,
    sfByKey,
    oppByKey
  };
}

/**
 * Resolves the latest canonical practice-day slot (`'wed' | 'thu' | 'fri'`) whose official NFL
 * injury report has been published for a game kickoff (using the 12:15 PM PT publication cutoff
 * matching `isBeforeWeeklyPracticeWindow`, or `'fri'` whenever game-status designations are posted).
 */
export function resolveLatestPublishedOfficialPracticeSlot(
  kickoffIso = '',
  { hasGameDesignations = false, nowMs = Date.now() } = {}
) {
  if (hasGameDesignations) return 'fri';
  const koMs = kickoffIso ? Date.parse(kickoffIso) : NaN;
  const ts = Number.isFinite(nowMs) ? nowMs : Date.now();
  if (!Number.isFinite(koMs)) return 'wed';
  if (ts >= koMs) return 'fri';

  const koPt = resolveGameKickoffDayMeta(koMs);
  const nowPt = extractPtDayMeta(ts);
  const leadDays = getPracticeReportLeadDays(koPt.weekday);
  const publishMinutesPt = 12 * 60 + 15; // 12:15 PM PT
  const daysUntilGame = koPt.dayIndex - nowPt.dayIndex;

  if (daysUntilGame > leadDays) return null;
  const slots = [
    { slot: 'fri', targetDays: leadDays - 2 },
    { slot: 'thu', targetDays: leadDays - 1 },
    { slot: 'wed', targetDays: leadDays }
  ];
  for (const { slot, targetDays } of slots) {
    if (daysUntilGame < targetDays || (daysUntilGame === targetDays && nowPt.minutesOfDay >= publishMinutesPt)) {
      return slot;
    }
  }
  return null;
}

/**
 * Parses the official NFL.com league-wide weekly injury report HTML
 * (`https://www.nfl.com/injuries/league/<season>/<REG|POST|PRE><week>`) for all 32 clubs.
 * Splits strictly per team heading so a club with no listed injuries never borrows the next table.
 */
export function parseNflComLeagueInjuryReportHtml(html = '') {
  const teamsByAbbr = {};
  if (!html || typeof html !== 'string') {
    return { teamsByAbbr, teamCount: 0 };
  }

  const normalizePracticeStatus = raw => {
    const lower = String(raw || '').trim().toLowerCase();
    if (!lower || lower === '-' || lower === '--') return '-';
    if (lower.includes('did not participate') || lower === 'dnp' || lower.includes('did not practice')) return 'DNP';
    if (lower.includes('limited') || lower === 'lp') return 'LP';
    if (lower.includes('full') || lower === 'fp') return 'FP';
    return '-';
  };

  const resolveTeamAbbrFromHeading = rawHeading => {
    const cleaned = stripHtmlTagsBasic(rawHeading).trim().toLowerCase();
    if (!cleaned) return '';
    for (const t of Object.values(TEAM_REGISTRY)) {
      if (
        t.nickname.toLowerCase() === cleaned ||
        t.fullName.toLowerCase() === cleaned ||
        t.abbr.toLowerCase() === cleaned
      ) {
        return t.abbr;
      }
    }
    return '';
  };

  const headingRe = /<div[^>]*class="[^"]*d3-o-section-sub-title[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  const headings = [...html.matchAll(headingRe)].map(m => ({
    index: m.index,
    end: m.index + m[0].length,
    title: m[1]
  }));

  for (let i = 0; i < headings.length; i++) {
    const abbr = resolveTeamAbbrFromHeading(headings[i].title);
    if (!abbr) continue;
    const chunkStart = headings[i].end;
    const chunkEnd = i + 1 < headings.length ? headings[i + 1].index : html.length;
    const chunk = html.slice(chunkStart, chunkEnd);
    const tableMatch = chunk.match(/<table[\s\S]*?<\/table>/i);
    if (!tableMatch) {
      teamsByAbbr[abbr] = [];
      continue;
    }
    const tbody = tableMatch[0].match(/<tbody[\s\S]*?<\/tbody>/i)?.[0] || '';
    const rows = [];
    for (const rowMatch of tbody.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...rowMatch[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c =>
        stripHtmlTagsBasic(c[1]).replace(/\s+/g, ' ').trim()
      );
      if (cells.length < 4) continue;
      const name = (cells[0] || '').replace(/^[^A-Za-z0-9]+/, '').trim();
      if (!name) continue;
      const position = cells[1] || '';
      const rawInjury = cells[2] || '';
      const injuryType = rawInjury ? formatCleanOfficialInjuryLabel(rawInjury) : '';
      const practiceStatus = normalizePracticeStatus(cells[3]);
      const gameStatus = cells.length >= 5 ? normalizeOfficialGameStatusShared(cells[4]) : '';
      rows.push({
        name,
        position,
        injuryType,
        practiceStatus,
        gameStatus
      });
    }
    teamsByAbbr[abbr] = rows;
  }

  return {
    teamsByAbbr,
    teamCount: Object.keys(teamsByAbbr).length
  };
}

/**
 * Converts a parsed NFL.com league injury report payload (`{ teamsByAbbr }` or `/api/injury-report` JSON)
 * into the canonical `{ hasSfReport, hasOppReport, sfByKey, oppByKey, ... }` shape consumed by `dataService.js`.
 */
export function buildOfficialInjuryReportFromLeaguePayload(
  payload = null,
  { teamInput = null, oppAbbr = '', oppName = '', kickoffIso = '', oppKickoffIso = '', nowMs = Date.now() } = {}
) {
  const sfByKey = new Map();
  const oppByKey = new Map();
  const teamsMap = payload?.teamsByAbbr || payload?.teams || null;
  if (!teamsMap || typeof teamsMap !== 'object') {
    return {
      hasSfReport: false,
      hasOppReport: false,
      hasSfGameDesignations: false,
      hasOppGameDesignations: false,
      reportMatchesCurrentOpponent: false,
      sfByKey,
      oppByKey
    };
  }

  const activeTeam = resolveTeamConfig(teamInput || getActiveTeamConfig());
  const teamAbbr = activeTeam.abbr;
  let resolvedOppAbbr = String(oppAbbr || '').trim().toUpperCase();
  if (!resolvedOppAbbr && oppName) {
    const oppL = String(oppName).trim().toLowerCase();
    const oppTeam = Object.values(TEAM_REGISTRY).find(
      t => t.fullName.toLowerCase() === oppL || t.nickname.toLowerCase() === oppL || oppL.endsWith(t.nickname.toLowerCase())
    );
    if (oppTeam) resolvedOppAbbr = oppTeam.abbr;
  }

  const populateMap = (rows, targetMap, gameKoIso) => {
    if (!Array.isArray(rows) || rows.length === 0) return false;
    const hasDesig = rows.some(r => Boolean(r?.gameStatus));
    const slot = resolveLatestPublishedOfficialPracticeSlot(gameKoIso, { hasGameDesignations: hasDesig, nowMs });
    if (!slot) return false;
    for (const r of rows) {
      const name = String(r?.name || '').trim();
      const key = canonicalInjuryPlayerKey(name);
      if (!key || !name) continue;
      const rawInj = r?.injuryType ? String(r.injuryType).trim() : '';
      const injuryType = rawInj ? formatCleanOfficialInjuryLabel(rawInj) : '';
      const gameStatus = r?.gameStatus ? normalizeOfficialGameStatusShared(r.gameStatus) : '';
      const isRest = Boolean(injuryType) && isRestOrPersonalInjuryLabel(injuryType);
      const hasExplicitDays =
        (r?.wed && r.wed !== '-') || (r?.thu && r.thu !== '-') || (r?.fri && r.fri !== '-');
      const normDayCell = raw => {
        const up = String(raw || '-').trim().toUpperCase();
        if (up === 'VET REST' || up === 'DNP_REST') return 'Vet Rest';
        if (up === 'DNP' && isRest && gameStatus !== 'Out' && gameStatus !== 'Doubtful') return 'Vet Rest';
        if (up === 'DNP' || up === 'LP' || up === 'FP') return up;
        return '-';
      };
      if (hasExplicitDays) {
        targetMap.set(key, {
          name,
          position: r?.position || '',
          injuryType,
          wed: normDayCell(r.wed),
          thu: normDayCell(r.thu),
          fri: normDayCell(r.fri),
          gameStatus,
          source: r?.source || 'club_article'
        });
      } else {
        const cellVal = normDayCell(r?.practiceStatus);
        targetMap.set(key, {
          name,
          position: r?.position || '',
          injuryType,
          wed: slot === 'wed' ? cellVal : '-',
          thu: slot === 'thu' ? cellVal : '-',
          fri: slot === 'fri' ? cellVal : '-',
          gameStatus,
          source: r?.source || 'nfl_league'
        });
      }
    }
    return hasDesig;
  };

  const sfRows = Array.isArray(teamsMap[teamAbbr]) ? teamsMap[teamAbbr] : [];
  const oppRows = resolvedOppAbbr && Array.isArray(teamsMap[resolvedOppAbbr]) ? teamsMap[resolvedOppAbbr] : [];
  const hasSfGameDesignations = populateMap(sfRows, sfByKey, kickoffIso);
  const hasOppGameDesignations = populateMap(oppRows, oppByKey, oppKickoffIso || kickoffIso);

  return {
    hasSfReport: sfByKey.size > 0,
    hasOppReport: oppByKey.size > 0,
    hasSfGameDesignations,
    hasOppGameDesignations,
    reportMatchesCurrentOpponent: true,
    sfByKey,
    oppByKey
  };
}

/**
 * Reconciles an official 49ers.com weekly injury report row's `gameStatus` against live ESPN status
 * and practice participation without ever auto-clearing a non-Rest Friday DNP or clobbering a live
 * Saturday ESPN downgrade (`Out` / `Doubtful`) back to Friday's `Questionable` / `Active`.
 */
export function resolveOfficialReportGameStatus({
  offRec = null,
  teamHasGameDesignations = false,
  existingStatus = '',
  effectiveInjuryType = '',
  hasSecondaryMedical = false,
  isPureRest = false,
  espnHasDowngradeProse = false
} = {}) {
  if (!offRec) return existingStatus || 'Questionable';
  const prevL = String(existingStatus || '').trim().toLowerCase();
  const offSt = String(offRec.gameStatus || '').trim();
  const offL = offSt.toLowerCase();

  const severity = s => (s === 'out' ? 4 : s === 'doubtful' ? 3 : s === 'questionable' ? 2 : 1);
  const practicedEarlierInWeek =
    offRec.wed === 'LP' || offRec.wed === 'FP' || offRec.thu === 'LP' || offRec.thu === 'FP';
  const practicedFinalDay = Boolean(offRec.fri && offRec.fri !== '-');
  const finalDayIsDnp = offRec.fri === 'DNP';

  if (offSt) {
    if (
      (prevL === 'out' || prevL === 'doubtful') &&
      severity(prevL) > severity(offL) &&
      (practicedFinalDay || teamHasGameDesignations || espnHasDowngradeProse)
    ) {
      return prevL === 'out' ? 'Out' : 'Doubtful';
    }
    return offSt;
  }

  if (
    !hasSecondaryMedical &&
    (isPureRest ||
      offRec.wed === 'Vet Rest' ||
      offRec.thu === 'Vet Rest' ||
      offRec.fri === 'Vet Rest' ||
      isRestOrPersonalInjuryLabel(effectiveInjuryType || offRec.injuryType || ''))
  ) {
    if (espnHasDowngradeProse && ['out', 'doubtful', 'questionable'].includes(prevL)) {
      return prevL === 'out' ? 'Out' : prevL === 'doubtful' ? 'Doubtful' : 'Questionable';
    }
    return 'Active';
  }

  if (practicedFinalDay && teamHasGameDesignations) {
    if (finalDayIsDnp) {
      if (prevL === 'out') return 'Out';
      if (prevL === 'doubtful') return 'Doubtful';
      return 'Questionable';
    }
    if (prevL === 'out') return 'Out';
    if (prevL === 'doubtful') return 'Doubtful';
    if (espnHasDowngradeProse && prevL === 'questionable') return 'Questionable';
    return 'Active';
  }

  if (offRec.fri === 'FP' && !espnHasDowngradeProse && prevL !== 'out' && prevL !== 'doubtful') {
    return 'Active';
  }

  if (prevL === 'out' && !practicedEarlierInWeek && offRec.fri !== 'LP' && offRec.fri !== 'FP') {
    return 'Out';
  }
  if (prevL === 'doubtful') return 'Doubtful';
  return 'Questionable';
}

function extractParentheticalInjuryForPlayer(text = '', playerName = '', sharedSurnames = null) {
  if (!text || !playerName) return '';
  const stripped = stripGenerationalSuffix(playerName);
  const surname = stripped.split(/\s+/).filter(Boolean).pop() || '';
  const surnameNorm = collapseInitialDots(surname).toLowerCase();
  const canUseSurname = !(sharedSurnames instanceof Set && sharedSurnames.has(surnameNorm));
  const candidates = [stripped, collapseInitialDots(stripped), canUseSurname ? surname : ''].filter(
    s => s && s.length >= 3
  );
  for (const token of candidates) {
    const m = String(text).match(
      new RegExp(`\\b${escapeRegexLiteral(token)}\\s*\\(([a-zA-Z /,-]{3,28})\\)`, 'i')
    );
    if (m?.[1]) {
      const raw = m[1].trim();
      if (!/\b(?:solo|tackle|yard|target|catch|carry|touchdown|sack|int|fumble|ir|out|q|questionable)\b/i.test(raw)) {
        return raw.charAt(0).toUpperCase() + raw.slice(1);
      }
    }
  }
  return '';
}

/**
 * Deterministically extracts live current-week practice participation (`DNP` / `LP` / `FP` / `Vet Rest`),
 * newly surfaced active-roster injuries, side-field rehab observations, and 21-day IR window openings
 * directly from live beat tweets, ESPN Player Wire, RotoWire, and official transactions.
 *
 * Processes items chronologically (oldest -> newest) so afternoon official practice reports seamlessly
 * refine or supersede noon open-media warmup observations.
 */
export function extractLivePracticeParticipationFromWire({
  newsItems = [],
  rosterPlayers = [],
  kickoffIso = '',
  lastCompletedGameEndMs = 0,
  nowMs = Date.now(),
  seasonYear = 2026,
  currentWeek = null
} = {}) {
  const updatesByPlayerId = new Map();
  const fullReportObservedSlots = new Set();
  updatesByPlayerId._fullReportObservedSlots = fullReportObservedSlots;
  if (!Array.isArray(newsItems) || newsItems.length === 0 || !Array.isArray(rosterPlayers) || rosterPlayers.length === 0) {
    return updatesByPlayerId;
  }

  const sharedRosterSurnames = computeSharedRosterSurnames(rosterPlayers);
  const rosterPlayerNames = rosterPlayers.map(p => p?.name).filter(Boolean);
  const minMs = Math.max(nowMs - 6 * 86_400_000, Number(lastCompletedGameEndMs) || 0);
  const eligibleItems = [];

  for (const item of newsItems) {
    if (!item || item.isClickbait || item.type === 'video') continue;
    const pubMs = parseFlexibleIsoMs(item.publishedAt);
    if (pubMs === null || pubMs < minMs || pubMs > nowMs + 3_600_000) continue;

    const fullBody = [item.fullText || item.title || item.headline || '', item.summary || '']
      .filter(Boolean)
      .join('\n')
      .replace(/\r\n?/g, '\n')
      .replace(/\)(?=[A-Z])/g, ') ')
      .replace(/[ \t\f\v]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!fullBody) continue;

    const trustTier = Number(item.trustTier || 2);
    const hasInlineTier1 = VERIFIED_TIER1_REPORTER_NAMES_RE.test(
      `${item.author || ''} ${item.reporterName || ''} ${fullBody}`
    );
    const isOfficial = /_official$/i.test(String(item.outletId || '')) || item.wireSource === 'official_transactions';
    const isPlayerWire = item.wireSource === 'espn_player_wire' || item.wireSource === 'rotowire_rss' || item.wireSource === 'bsky_mirror';
    if (trustTier >= 3 && !hasInlineTier1 && !isOfficial && !isPlayerWire) continue;

    const itemIdStr = String(item.id || '');
    const pwireIdMatch = itemIdStr.match(/^(?:espn|[a-z]{2,4})_pwire_(\d+)_/i);
    const primaryOwnerId = pwireIdMatch
      ? pwireIdMatch[1]
      : item.wireSource === 'espn_player_wire' && item.primaryPlayer?.id && /^\d+$/.test(String(item.primaryPlayer.id))
        ? String(item.primaryPlayer.id)
        : '';
    const primaryOwnerNameKey =
      (item.wireSource === 'espn_player_wire' || Boolean(pwireIdMatch)) && item.primaryPlayer?.name
        ? canonicalInjuryPlayerKey(item.primaryPlayer.name)
        : '';

    const sourceKey = String(
      item.outletId ||
        item.outletName ||
        item.authorHandle ||
        item.author ||
        item.wireSource ||
        item.id ||
        'wire'
    )
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 32);
    const isSinglePwireSource = item.wireSource === 'espn_player_wire' || item.wireSource === 'rotowire_rss' || Boolean(pwireIdMatch);

    eligibleItems.push({
      item,
      pubMs,
      fullBody,
      isOfficial,
      primaryOwnerId,
      primaryOwnerNameKey,
      sourceKey,
      isSinglePwireSource,
      priorityRank: isOfficial ? 2 : 1
    });
  }

  // Chronological order (oldest -> newest) so official ~3-4pm report overwrites ~1pm pre-practice media viewing if changed
  eligibleItems.sort((a, b) => a.pubMs - b.pubMs || a.priorityRank - b.priorityRank);

  const ensureEntry = p => {
    if (!updatesByPlayerId.has(p.id)) {
      updatesByPlayerId.set(p.id, {
        playerId: p.id,
        wed: null,
        thu: null,
        fri: null,
        slotPubMs: { wed: 0, thu: 0, fri: 0 },
        slotEstimated: { wed: false, thu: false, fri: false },
        slotAuthority: { wed: 0, thu: 0, fri: 0 },
        slotVotes: { wed: [], thu: [], fri: [] },
        practicedObservedSlots: { wed: 0, thu: 0, fri: 0 },
        injuryType: '',
        openedPracticeWindow: false,
        hasSideFieldRehab: false,
        latestNote: '',
        latestPubMs: 0
      });
    }
    return updatesByPlayerId.get(p.id);
  };

  const isSlotCausallyValid = (slot, pubMs) => {
    if (!slot) return false;
    const refMs = Number.isFinite(pubMs) && pubMs > 0 ? Math.min(pubMs, nowMs) : nowMs;
    return isPracticeSlotCausallyOpen(slot, kickoffIso, refMs);
  };

  const OPEN_MEDIA_EARLY_SIGHTING_RE =
    /\b(?:pre[- ]practice|start\s+of\s+practice|open[- ]media|not\s+(?:seen|spotted)\s+(?:at|during|in)|no\s+sign\s+of|absent\s+from\s+the\s+start|was\s+an\s+observer)\b/i;

  const recordSlotCode = (
    p,
    slot,
    code,
    injHint,
    noteText,
    pubMs,
    sideField = false,
    { isEstimated = true, sourceKey = '', authority = 1.2, isOpenMediaSighting = false } = {}
  ) => {
    if (!p || !slot || !code) return;
    if (!isSlotCausallyValid(slot, pubMs)) return;
    const rec = ensureEntry(p);
    const effPub = Number.isFinite(pubMs) ? pubMs : 0;
    const prevSlotPub = rec.slotPubMs?.[slot] || 0;
    const prevWasOfficial = Boolean(rec[slot] && !rec.slotEstimated?.[slot]);
    if (prevWasOfficial && isEstimated) {
      return;
    }
    const hasNonRestMedicalHint = Boolean(injHint && !isRestOrPersonalInjuryLabel(injHint));
    const isRest =
      !hasNonRestMedicalHint &&
      (isRestOrPersonalInjuryLabel(injHint) || isRestOrPersonalInjuryLabel(p.health?.injuryType));
    const finalCode = code === 'DNP' && isRest ? 'Vet Rest' : code;

    if (!isEstimated) {
      rec[slot] = finalCode;
      if (rec.slotEstimated) rec.slotEstimated[slot] = false;
      if (rec.slotAuthority) rec.slotAuthority[slot] = 10;
      if (rec.slotPubMs && effPub >= prevSlotPub) rec.slotPubMs[slot] = effPub;
    } else {
      const votes = rec.slotVotes[slot];
      const normSrc = sourceKey || `src_${votes.length}`;
      const existingSameSrcIdx = votes.findIndex(v => v.sourceKey === normSrc);
      const voteObj = {
        code: finalCode,
        sourceKey: normSrc,
        authority: Number(authority) || 1.0,
        pubMs: effPub,
        isOpenMediaSighting: Boolean(isOpenMediaSighting)
      };
      if (existingSameSrcIdx >= 0) {
        if (effPub >= votes[existingSameSrcIdx].pubMs) {
          votes[existingSameSrcIdx] = voteObj;
        }
      } else {
        votes.push(voteObj);
      }

      // Resolve consensus across distinct estimated sources for this (player, slot):
      // - If an afternoon post-practice report (>=45m later) supersedes earlier noon open-media sightings, drop superseded noon sightings.
      // - Otherwise, sum authority per code so corroborated beat reports / structured lists outvote a single erroneous RotoWire blurb!
      const nonOpenVotes = votes.filter(v => !v.isOpenMediaSighting);
      const latestNonOpenMs = nonOpenVotes.reduce((m, v) => Math.max(m, v.pubMs || 0), 0);
      const activeVotes = votes.filter(
        v => !(v.isOpenMediaSighting && latestNonOpenMs > 0 && latestNonOpenMs - (v.pubMs || 0) >= 45 * 60_000)
      );
      const totalsByCode = new Map();
      for (const v of activeVotes) {
        const cur = totalsByCode.get(v.code) || { weight: 0, maxPub: 0 };
        cur.weight += v.authority;
        cur.maxPub = Math.max(cur.maxPub, v.pubMs || 0);
        totalsByCode.set(v.code, cur);
      }
      let winnerCode = finalCode;
      let winnerWeight = -1;
      let winnerPub = -1;
      for (const [c, stat] of totalsByCode.entries()) {
        if (stat.weight > winnerWeight + 0.35 || (Math.abs(stat.weight - winnerWeight) <= 0.35 && stat.maxPub >= winnerPub)) {
          winnerCode = c;
          winnerWeight = stat.weight;
          winnerPub = stat.maxPub;
        }
      }
      rec[slot] = winnerCode;
      if (rec.slotEstimated) rec.slotEstimated[slot] = true;
      if (rec.slotAuthority) rec.slotAuthority[slot] = winnerWeight;
      if (rec.slotPubMs && winnerPub >= prevSlotPub) rec.slotPubMs[slot] = winnerPub;
    }

    if (injHint && (!rec.injuryType || (isRestOrPersonalInjuryLabel(rec.injuryType) && hasNonRestMedicalHint))) {
      rec.injuryType = injHint;
    }
    if (sideField) rec.hasSideFieldRehab = true;
    if (pubMs >= rec.latestPubMs && noteText) {
      rec.latestPubMs = pubMs;
      rec.latestNote = noteText;
    }
  };

  const matchPlayersInSegment = (segmentText, { allowSurname = true, primaryOwnerId = '', primaryOwnerNameKey = '' } = {}) => {
    const matched = [];
    for (const p of rosterPlayers) {
      const pidStr = String(p.id || '');
      const hasNumericPid = /^\d+$/.test(pidStr);
      const isPrimaryOwnerById = Boolean(primaryOwnerId && hasNumericPid && pidStr === primaryOwnerId);
      const isPrimaryOwnerByName = Boolean(
        primaryOwnerNameKey && canonicalInjuryPlayerKey(p.name) === primaryOwnerNameKey
      );
      // Strictly isolate single-player ESPN/RotoWire blurbs (`espn_pwire_<ownerId>_*`) to their owning player
      if (
        (primaryOwnerId && hasNumericPid && !isPrimaryOwnerById) ||
        (primaryOwnerNameKey && !isPrimaryOwnerByName && !isPrimaryOwnerById)
      ) {
        continue;
      }
      const isPrimaryOwner = isPrimaryOwnerById || isPrimaryOwnerByName;
      const effectiveAllowSurname = primaryOwnerId ? isPrimaryOwner && allowSurname : allowSurname;
      if (
        doesClauseMentionPlayer(segmentText, p.name, {
          allowSurname: effectiveAllowSurname,
          playerPosition: p.position || '',
          sharedSurnames: sharedRosterSurnames,
          isPrimaryOwner
        })
      ) {
        matched.push(p);
      }
    }
    return matched;
  };

  const POS_LIST_LOOKAHEAD =
    '(?:qb|rb|fb|wr|te|ol|ot|og|lt|lg|c|rg|rt|dl|dt|de|edge|nt|lb|ilb|olb|mlb|cb|nb|db|s|fs|ss|saf|k|pk|p|ls)s?\\s+[A-Z]';
  const NEWLINE_LIST_ENTRY_LOOKAHEAD = `\\n+(?=[ \\t]*(?:[-•*]\\s*)?[A-Z])`;
  const STRUCTURED_HEADER_SUFFIX = `[ \\t]*(?::|${NEWLINE_LIST_ENTRY_LOOKAHEAD}|(?=${POS_LIST_LOOKAHEAD}))`;
  const STRUCTURED_HEADER_TOKEN_RE = new RegExp(
    `(?:(?:^|\\n)[ \\t]*((?:dnp|lp|fp)[ \\t]*(?::|${NEWLINE_LIST_ENTRY_LOOKAHEAD}))|\\b((?:not partic?ipating|not practicing|did not participate|did not practice|won['’]?t practice|will not practice|non-participants?)${STRUCTURED_HEADER_SUFFIX}|dnp[ \\t]*(?::|(?=${POS_LIST_LOOKAHEAD}))|no practice(?:[ \\t]+for)?${STRUCTURED_HEADER_SUFFIX}|limited(?:[ \\t]+participants?|[ \\t]+participation)?${STRUCTURED_HEADER_SUFFIX}|lp[ \\t]*(?::|(?=${POS_LIST_LOOKAHEAD}))|full(?:[ \\t]+participants?|[ \\t]+participation)?${STRUCTURED_HEADER_SUFFIX}|fp[ \\t]*(?::|(?=${POS_LIST_LOOKAHEAD}))))`,
    'gi'
  );
  const splitDotSafeWireSentences = raw =>
    String(raw || '')
      .replace(/\b([A-Z])\.\s*([A-Z])\./g, '$1__IDOT__$2__IDOT__')
      .replace(/\b(Jr|Sr|St|Dr|Mr|Mrs|Ms|vs|approx|qtr|Mon|Tue|Tues|Wed|Thu|Thurs|Fri|Sat|Sun|Jan|Feb|Mar|Apr|Aug|Sept|Sep|Oct|Nov|Dec)\./gi, '$1__IDOT__')
      .replace(/(\d)\.(\d)/g, '$1__IDOT__$2')
      .split(/(?<=[.!?])\s+|\s*[;\n]+\s*/)
      .map(s => s.replace(/__IDOT__/g, '.').trim())
      .filter(Boolean);

  for (const { fullBody, pubMs, primaryOwnerId, primaryOwnerNameKey, sourceKey, isSinglePwireSource } of eligibleItems) {
    const slot = resolvePracticeSlotFromReportTiming({
      text: fullBody,
      publishedAtMs: pubMs,
      kickoffIso,
      seasonYear
    });

    // 1. Check 21-day IR practice window openings regardless of slot (strictly confirmed, never prospective/future-week!)
    if (hasConfirmedOpen21DayIrWindowSignal(fullBody, { currentWeek })) {
      const winSentences = splitDotSafeWireSentences(fullBody);
      for (const ws of winSentences) {
        if (hasConfirmedOpen21DayIrWindowSignal(ws, { currentWeek })) {
          for (const p of matchPlayersInSegment(ws, { primaryOwnerId, primaryOwnerNameKey })) {
            const rec = ensureEntry(p);
            rec.openedPracticeWindow = true;
            const inj = extractParentheticalInjuryForPlayer(ws, p.name, sharedRosterSurnames);
            if (inj && !rec.injuryType) rec.injuryType = inj;
          }
        }
      }
    }

    if (!slot) continue;

    // 2. Check structured beat practice-report list format (e.g., "49ers/Vikings participation report No practice WR ...")
    const activeTeamPr = getActiveTeamConfig();
    const prTeamPat = [activeTeamPr?.nickname, activeTeamPr?.city, ...(activeTeamPr?.abbr === 'SF' ? ['niners'] : [])]
      .filter(Boolean)
      .map(s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|');
    const isOfficialParticipationSummary =
      new RegExp(`(?:(?<![a-z0-9])#|\\b)(?:${prTeamPat || '49ers'})\\b[\\s\\S]{0,42}\\b(?:participation|injury|practice)\\s+report\\b`, 'i').test(
        fullBody
      ) && !/\bpre[- ]practice\b/i.test(fullBody);
    const headerMatches = [...fullBody.matchAll(STRUCTURED_HEADER_TOKEN_RE)];
    if (headerMatches.length >= 2 || (headerMatches.length === 1 && isOfficialParticipationSummary)) {
      const pendingStructuredRecords = [];
      const STRUCTURED_TRAIL_NARRATIVE_RE =
        /\b(?:will\s+start|to\s+start|making\s+(?:his\s+)?(?:first|second|third)?\s*start|gets?\s+the\s+(?:start|nod)|named\s+(?:the\s+)?starter|in\s+place\s+of|steps?\s+in\s+for|takes?\s+over\s+for|filling\s+in\s+for|with\s+[A-Z][a-z'.-]+\s+[A-Z][a-z'.-]+\s+(?:ruled\s+out|out|sidelined)|said\s+(?:friday|thursday|wednesday|today)|told\s+reporters|head\s+coach\s+[A-Z])\b/i;
      const STRUCTURED_POS_LIST_ENTRY_RE = new RegExp(`^\\s*(?:[-•*]\\s*)?${POS_LIST_LOOKAHEAD}`);
      for (let idx = 0; idx < headerMatches.length; idx++) {
        const hdrRaw = (headerMatches[idx][1] || headerMatches[idx][2] || headerMatches[idx][0]).trim().toLowerCase();
        const segStart = headerMatches[idx].index + headerMatches[idx][0].length;
        const segEnd = idx + 1 < headerMatches.length ? headerMatches[idx + 1].index : fullBody.length;
        let segBody = fullBody.slice(segStart, segEnd).trim();
        // On the trailing header segment, stop before any narrative commentary / replacement-starter sentence
        // (e.g. "No practice: QB Brock Purdy (ankle), WR Jordan Watkins (groin). With Purdy out, Mac Jones will start Sunday.")
        if (idx === headerMatches.length - 1 && segBody.length > 0) {
          const segSentences = splitDotSafeWireSentences(segBody);
          if (segSentences.length > 1) {
            const keptListParts = [];
            for (let si = 0; si < segSentences.length; si++) {
              const part = segSentences[si].trim();
              if (!part) continue;
              if (
                si > 0 &&
                !STRUCTURED_POS_LIST_ENTRY_RE.test(part) &&
                STRUCTURED_TRAIL_NARRATIVE_RE.test(part)
              ) {
                break;
              }
              keptListParts.push(part);
            }
            segBody = keptListParts.join(' ').trim();
          }
        }
        let segCode = null;
        if (/^(?:full|fp)/.test(hdrRaw)) segCode = 'FP';
        else if (/^(?:limited|lp)/.test(hdrRaw)) segCode = 'LP';
        else segCode = 'DNP';

        for (const p of matchPlayersInSegment(segBody, { primaryOwnerId, primaryOwnerNameKey })) {
          const inj = extractParentheticalInjuryForPlayer(segBody, p.name, sharedRosterSurnames);
          pendingStructuredRecords.push({ p, slot, segCode, inj });
        }
      }
      const matchedStructuredCount = pendingStructuredRecords.length;
      const explicitCompleteSummaryCue =
        /\b(?:everyone\s+else\s+(?:practiced\s+in\s+full|was\s+a\s+full\s+participant)|no\s+limited\s+participants?|only\s+(?:non-participants?|dnp|players?\s+not\s+practicing))\b/i.test(
          fullBody
        );
      // Require >=2 distinct participation buckets (e.g. DNP + Limited, or Limited + Full) or explicit
      // completeness phrasing before treating a beat tweet as a complete report that auto-fills omitted
      // prior-day players with locked `FP` (prevents Tweet 1 of a 2-tweet thread from fabricating FP on LP players).
      const isAuthoritativeFullSummary =
        isOfficialParticipationSummary &&
        matchedStructuredCount >= 2 &&
        (headerMatches.length >= 2 || explicitCompleteSummaryCue) &&
        isSlotCausallyValid(slot, pubMs);
      for (const recItem of pendingStructuredRecords) {
        recordSlotCode(recItem.p, recItem.slot, recItem.segCode, recItem.inj, fullBody, pubMs, false, {
          isEstimated: !isAuthoritativeFullSummary,
          sourceKey,
          authority: isAuthoritativeFullSummary ? 10 : 2.2,
          isOpenMediaSighting: false
        });
      }
      if (isAuthoritativeFullSummary) {
        fullReportObservedSlots.add(slot);
        updatesByPlayerId._latestFullReportPubMs = Math.max(
          updatesByPlayerId._latestFullReportPubMs || 0,
          Number.isFinite(pubMs) ? pubMs : 0
        );
      }
      continue;
    }

    // 3. Clause-by-clause prose parsing (with pronoun carryover from immediately preceding single-player sentence
    //    AND per-player clause scoping so multi-player replacement/causal sentences like
    //    "Brock Purdy (ankle) did not practice Friday, clearing the way for Mac Jones to start" NEVER bleed DNP onto healthy starters!)
    const sentences = splitDotSafeWireSentences(fullBody);

    let prevSolePlayer = null;
    const DNP_CLAUSE_RE =
      /\b(?:not practicing(?:\s+today)?|are not practicing|is not practicing|isn['’]?t practic(?:ing|e)|aren['’]?t practic(?:ing|e)|wasn['’]?t practic(?:ing|e)|weren['’]?t practic(?:ing|e)|did not practice|didn['’]?t practice|did not participate|didn['’]?t participate|isn['’]?t participating|aren['’]?t participating|wasn['’]?t participating|weren['’]?t participating|not partic?ipating|not (?:seen|spotted) (?:at|during|in) (?:(?:monday|tuesday|wednesday|thursday|friday|saturday|today)(?:['’]?s)?\s+)?(?:practice|walk[- ]?through)|not on the practice field|non-participants?|dnps?\s+(?:on|in|for)\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|today)|listed\s+as\s+(?:a\s+)?dnps?|estimated\s+as\s+(?:a\s+)?(?:dnp|non[- ]?participant)|would(?:\s+not|n['’]?t)\s+have\s+(?:participated|practiced)|would(?:['’]?ve|\s+have)\s+(?:all\s+)?been\s+(?:considered\s+|listed\s+(?:as\s+)?)?(?:a\s+)?(?:dnp|non[- ]?participant)|will\s+(?:not\s+practice|not\s+participate|sit\s+out\s+(?:[\w' -]{0,20})?practice|be\s+held\s+out\s+of\s+(?:[\w' -]{0,20})?practice|miss\s+(?:[\w' -]{0,20})?practice)|won['’]?t\s+(?:practice|participate)|no practice for|missed\s+(?:(?:monday|tuesday|wednesday|thursday|friday|saturday|today)(?:['’]?s)?\s+)?(?:practice|walk[- ]?through)|held out of\s+(?:(?:monday|tuesday|wednesday|thursday|friday|saturday|today)(?:['’]?s)?\s+)?(?:practice|walk[- ]?through)|absent from\s+(?:(?:monday|tuesday|wednesday|thursday|friday|saturday|today)(?:['’]?s)?\s+)?(?:practice|walk[- ]?through)|was an observer|observer for|sat out\s+(?:practice|walk[- ]?through|monday|tuesday|wednesday|thursday|friday|saturday|today)|sidelined\s+(?:at|for|in)\s+(?:practice|walk[- ]?through)|(?:downgraded|dropped|moved)\s+(?:from\s+(?:full|limited)\s+)?to\s+(?:a\s+)?(?:dnp|non[- ]?participant|did\s+not\s+practice))\b/i;
    const LP_CLAUSE_RE =
      /(?:(?<!\bnot\s+)(?<!\bno\s+longer\s+)(?<!\bfrom\s+)\b(?:is limited(?:\s+today)?(?:\s+at|\s+in|\s+during)?\s*(?:practice|walk[- ]?through)|was (?:a )?limited(?:\s+practice)?\s*participant|was limited\s+(?:(?:at|in|during)\s+(?:[\w'’ -]{0,20})?(?:practice|session|walk[- ]?through)|(?:on\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|today)(?:['’]?s)?(?:\s+(?:practice|session|walk[- ]?through))?)|limited\s+(?:in|at|during)\s+(?:(?:monday|tuesday|wednesday|thursday|friday|saturday|today|the)(?:['’]?s)?\s+)?(?:practice|session|walk[- ]?through)|limited\s+(?:practice\s+)?participant|limited\s+participation|limited\s+today\s+at\s+(?:practice|walk[- ]?through)|estimated\s+as\s+(?:a\s+)?limited|would(?:['’]?ve|\s+have)\s+(?:all\s+)?been\s+(?:considered\s+|listed\s+(?:as\s+)?)?(?:a\s+)?limited|will\s+(?:practice\s+(?:on\s+a\s+limited\s+basis|in\s+a\s+limited\s+(?:capacity|role))|be\s+(?:listed\s+(?:as\s+)?)?(?:a\s+)?limited(?:\s+(?:practice\s+)?participant)?|go\s+down\s+as\s+(?:a\s+)?limited(?:\s+(?:practice\s+)?participant)?))|\b(?:practiced\s+(?:on\s+a\s+limited\s+basis|in\s+a\s+limited\s+(?:capacity|role))|(?:upgraded|downgraded|moved)\s+(?:from\s+(?:dnp|full|non[- ]?participant)\s+)?to\s+(?:a\s+)?limited|returned\s+to\s+limited\s+(?:practice|session)|logged\s+a\s+(?:limited|capped)\s+(?:session|practice|walk[- ]?through)|(?:(?:back\s+at|returned\s+to|at|in|during|working\s+at)\s+(?:[\w' -]{0,20})?practice|practic(?:ing|ed))\b[^.;]{0,48}\b(?:non[- ]contact|no[- ]contact)\s+jersey|(?:wearing|in)\s+(?:a\s+)?(?:[a-z]+,?\s+){0,2}(?:non[- ]contact|no[- ]contact)\s+jersey\b[^.;]{0,48}\b(?:(?:back\s+at|returned\s+to|at|in|during)\s+(?:[\w' -]{0,20})?practice|practic(?:ing|ed))))\b/i;
    const FP_CLAUSE_RE =
      /\b(?:full\s+(?:practice\s+)?participant|practiced\s+in\s+full|practiced\s+fully|practiced\s+without\s+(?:limitations|restrictions)|estimated\s+as\s+(?:a\s+)?full(?:\s+(?:practice\s+)?participant)?|would(?:['’]?ve|\s+have)\s+(?:all\s+)?been\s+(?:considered\s+|listed\s+(?:as\s+)?)?(?:a\s+)?full(?:\s+(?:practice\s+)?participant)?|would(?:['’]?ve|\s+have)\s+practiced\s+in\s+full|will\s+(?:practice\s+in\s+full|practice\s+fully|be\s+(?:listed\s+(?:as\s+)?)?(?:a\s+)?full(?:\s+(?:practice\s+)?participant)?)|(?:upgraded|elevated|moved|bumped)\s+(?:from\s+(?:dnp|limited|non[- ]?participant)\s+)?to\s+(?:a\s+)?full(?:\s+(?:practice|session|participant|walk[- ]?through|participation))?|logged\s+a\s+full\s+(?:session|practice|walk[- ]?through)|full\s+participation\s+(?:in|at|on)|was\s+a\s+full\s+participant|full\s+go\s+at\s+(?:practice|walk[- ]?through))\b/i;
    const fullBodyMentionsPractice = /\bpractice\b/i.test(fullBody);
    const NO_PLAYER_PRACTICE_GUARD_RE =
      /^\s*(?:also\s+)?no\s+(?:(?:update|word|news|report|injury|injuries|concern|concerns|setback|setbacks|damage|structural|surgery|tear|fracture|indication|change|changes|designation|designations|surprise|surprises|issue|issues|doubt|timeline|timetable|practice\s+report|sign\s+of\s+(?:a|an|any|structural|major|lingering))\b)/i;
    const NO_PLAYER_ROLLCALL_RE = /^\s*(?:[Aa]lso\s+)?[Nn]o\s+(?:[Ss]ign\s+[Oo]f\s+)?[A-Z]/;

    for (const sent of sentences) {
      const sentPlayers = matchPlayersInSegment(sent, { primaryOwnerId, primaryOwnerNameKey });
      const subClauses = sent
        .split(/,\s*(?=(?:while|whereas|but|though|although)\s+)|\s+(?=\b(?:limited|full|dnp|no\s+practice|not\s+practicing|not\s+participating)\s*:)/i)
        .map(c => c.trim())
        .filter(Boolean);

      const hasSideFieldInSent = SIDE_FIELD_REHAB_OBSERVATION_RE.test(sent);

      for (const clause of subClauses) {
        if (isSpeculativeOrFuturePracticeClause(clause)) continue;

        let clausePlayers = matchPlayersInSegment(clause, { primaryOwnerId, primaryOwnerNameKey });
        if (
          prevSolePlayer &&
          /^(?:he|the (?:rookie|veteran|wideout|receiver|cornerback|defender|lineman|linebacker|tight end|running back))\b/i.test(
            clause
          ) &&
          !clausePlayers.some(cp => cp.id === prevSolePlayer.id)
        ) {
          clausePlayers = [prevSolePlayer, ...clausePlayers];
        }
        if (clausePlayers.length === 0) continue;

        const baseClauseSlotOverride =
          resolvePracticeSlotFromReportTiming({
            text: clause,
            publishedAtMs: null,
            kickoffIso,
            seasonYear
          }) || slot;

        const isOpenMediaNoPlayerRollCall =
          fullBodyMentionsPractice &&
          NO_PLAYER_ROLLCALL_RE.test(clause) &&
          !NO_PLAYER_PRACTICE_GUARD_RE.test(clause) &&
          !/\b(?:injury\s+report|game\s+status|inactives?|active\s+roster|snap\s+count|starting)\b/i.test(clause) &&
          clause.length <= 140;

        for (const cp of clausePlayers) {
          const playerClause =
            clausePlayers.length > 1
              ? scopeBeatTextToPlayer(clause, cp.name, rosterPlayerNames)
              : clause;
          if (!playerClause) continue;
          if (isSpeculativeOrFuturePracticeClause(playerClause)) continue;

          const isNamedHealthyStarter = hasAffirmativeStarterSignal(playerClause);
          const isDnpClause =
            !isNamedHealthyStarter &&
            !NEGATED_DNP_SEG_RE.test(playerClause) &&
            (DNP_CLAUSE_RE.test(playerClause) ||
              (isOpenMediaNoPlayerRollCall &&
                !LP_CLAUSE_RE.test(playerClause) &&
                !FP_CLAUSE_RE.test(playerClause) &&
                !/\b(?:practiced|practicing|back\s+at\s+practice|returned\s+to\s+practice|participated|participating)\b/i.test(
                  playerClause
                )));
          const isLpClause = !isDnpClause && LP_CLAUSE_RE.test(playerClause) && !NEGATED_LP_SEG_RE.test(playerClause);
          const isFpClause = !isDnpClause && !isLpClause && FP_CLAUSE_RE.test(playerClause) && !NEGATED_FP_SEG_RE.test(playerClause);

          const code = isDnpClause ? 'DNP' : isLpClause ? 'LP' : isFpClause ? 'FP' : null;
          if (code) {
            const playerSlotOverride =
              resolvePracticeSlotFromReportTiming({
                text: playerClause,
                publishedAtMs: null,
                kickoffIso,
                seasonYear
              }) || baseClauseSlotOverride;
            const ownerAllowed = Boolean(primaryOwnerId && String(cp.id || '') === primaryOwnerId);
            const inj =
              extractParentheticalInjuryForPlayer(
                playerClause,
                cp.name,
                ownerAllowed ? null : sharedRosterSurnames
              ) ||
              extractParentheticalInjuryForPlayer(
                sent,
                cp.name,
                ownerAllowed ? null : sharedRosterSurnames
              );
            recordSlotCode(
              cp,
              playerSlotOverride,
              code,
              inj,
              sent,
              pubMs,
              code === 'DNP' && hasSideFieldInSent && SIDE_FIELD_REHAB_OBSERVATION_RE.test(playerClause),
              {
                isEstimated: true,
                sourceKey,
                authority: isSinglePwireSource ? 1.0 : 1.5,
                isOpenMediaSighting:
                  code === 'DNP' &&
                  (isOpenMediaNoPlayerRollCall || OPEN_MEDIA_EARLY_SIGHTING_RE.test(playerClause))
              }
            );
          } else if (hasObservedPracticeReturnSignal(playerClause)) {
            const obsSlot =
              resolvePracticeSlotFromReportTiming({
                text: playerClause,
                publishedAtMs: null,
                kickoffIso,
                seasonYear
              }) || baseClauseSlotOverride;
            if (isSlotCausallyValid(obsSlot, pubMs)) {
              const rec = ensureEntry(cp);
              const effPub = Number.isFinite(pubMs) ? pubMs : 0;
              if (rec.practicedObservedSlots && effPub >= (rec.practicedObservedSlots[obsSlot] || 0)) {
                rec.practicedObservedSlots[obsSlot] = effPub;
              }
              // Immediately supersede an earlier provisional Est DNP on the same day when reporters confirm
              // the player is actually back on the practice field ("Evans is back at practice Friday", "on hand for start of practice")!
              if (rec[obsSlot] === 'DNP' && rec.slotEstimated?.[obsSlot] && effPub >= (rec.slotPubMs?.[obsSlot] || 0)) {
                rec[obsSlot] = null;
                rec.slotEstimated[obsSlot] = false;
              }
              if (effPub >= rec.latestPubMs && sent) {
                rec.latestPubMs = effPub;
                rec.latestNote = sent;
              }
            }
          } else if (hasSideFieldInSent && clausePlayers.length === 1) {
            const rec = ensureEntry(cp);
            rec.hasSideFieldRehab = true;
          }
        }
      }

      if (sentPlayers.length === 1) {
        prevSolePlayer = sentPlayers[0];
      } else if (sentPlayers.length > 1) {
        prevSolePlayer = null;
      }
    }
  }

  return updatesByPlayerId;
}

function buildRoleInformedDefaultPrior({ position = '', experienceYears = null, snapPct = null } = {}) {
  const posUpper = String(position || '').toUpperCase();
  const exp = Number(experienceYears);
  const snaps = Number(snapPct);
  const isHighSnapStarter = Number.isFinite(snaps) && snaps >= 70;
  const isExperiencedVet = Number.isFinite(exp) && exp >= 7;

  if (isExperiencedVet && isHighSnapStarter) {
    return {
      isVeteranRestHabitual: true,
      usualRestDays: ['Wed'],
      questionablePlayRate: 0.84,
      chronicParts: [],
      archetypeNote: `Veteran starter profile (${exp}th NFL season, ${Math.round(snaps)}% snap share) — elevated Questionable active conversion (84%) & Wednesday maintenance tolerance.`
    };
  }
  if (isHighSnapStarter) {
    return {
      isVeteranRestHabitual: false,
      usualRestDays: [],
      questionablePlayRate: 0.82,
      chronicParts: [],
      archetypeNote: `Every-down starter workload (${Math.round(snaps)}% snaps) — 82% active conversion baseline when logging Limited Friday reps.`
    };
  }
  if (['WR', 'CB', 'RB'].includes(posUpper)) {
    return {
      isVeteranRestHabitual: false,
      usualRestDays: [],
      questionablePlayRate: 0.76,
      chronicParts: [],
      archetypeNote: `Perimeter speed/cut position (${posUpper}) — requires full deceleration/burst clearance on lower-body tags (76% Questionable baseline).`
    };
  }
  if (['OL', 'OT', 'OG', 'G', 'C', 'T', 'DT', 'DL', 'NT', 'LB', 'ILB', 'MLB'].includes(posUpper)) {
    return {
      isVeteranRestHabitual: isExperiencedVet,
      usualRestDays: isExperiencedVet ? ['Wed'] : [],
      questionablePlayRate: 0.81,
      chronicParts: [],
      archetypeNote: `Trench/box position (${posUpper}) — historically higher active rate through braced upper-body & ankle soreness (81% baseline).`
    };
  }
  return {
    isVeteranRestHabitual: false,
    usualRestDays: [],
    questionablePlayRate: 0.78,
    chronicParts: [],
    archetypeNote: 'Standard NFL positional availability baseline (78% Questionable conversion).'
  };
}

/**
 * Computes projected next-game Play Likelihood (%) and explanatory factors for a player.
 */
export function computePlayerPlayProbability(input = {}) {
  const name = String(input.name || '').trim();
  const statusRaw = String(input.gameStatus || input.status || '').toLowerCase().trim();
  const rosterBucket = String(input.rosterBucket || 'active').toLowerCase();
  const injuryType = String(input.injuryType || '').trim();
  const injuryLower = injuryType.toLowerCase();
  const rawBeatInput = String(input.beatNote || input.comment || '');
  const scopedBeat = name ? scopeBeatTextToPlayer(rawBeatInput, name, input.rosterPlayerNames || []) : rawBeatInput;
  const beatNote = scopedBeat.toLowerCase();
  const fullBeatLower = rawBeatInput.toLowerCase();
  const newsSig = input.corroboratedNewsSignal?.hasSignal ? input.corroboratedNewsSignal : null;

  const roleDefaultPrior = buildRoleInformedDefaultPrior({
    position: input.position,
    experienceYears: input.experienceYears,
    snapPct: input.snapPct
  });

  const prior = {
    ...roleDefaultPrior,
    ...(CURATED_NFL_PLAYER_PRIORS[name] || {}),
    ...(input.customPrior || {})
  };

  const factors = [];

  // 1. Hard Roster / Official Ruling Flags & IR Return Window Activation
  const scopedSeasonEndNote = stripForeignTeammateSeasonEndingClauses(
    String(input.beatNote || input.shortComment || input.longComment || ''),
    name
  );
  const isSeasonEndingFlag =
    Boolean(input.isSeasonEnding) ||
    statusRaw.includes('season-ending') ||
    statusRaw.includes('out for season') ||
    hasAffirmativeSeasonEndingPhrase(scopedSeasonEndNote);
  const isRosterExemptionFlag =
    String(input.fantasyStatusAbbr || '').toUpperCase() === 'RESERVE-EX' ||
    statusRaw.includes('roster exemption') ||
    /\b(?:granted a [a-z0-9 -]*roster exemption|two-week (?:unpaid )?roster exemption)\b/i.test(beatNote || fullBeatLower);
  const isReinstatementFlag =
    !isRosterExemptionFlag &&
    (beatNote.includes('looking to get reinstated') ||
      statusRaw.includes('left squad') ||
      statusRaw.includes('reinstatement'));

  const isIrBucketOrStatus =
    rosterBucket === 'ir' ||
    rosterBucket === 'injuredreserveorout' ||
    rosterBucket === 'pup' ||
    statusRaw === 'ir' ||
    statusRaw === 'injured reserve' ||
    statusRaw.includes('injured reserve') ||
    statusRaw.includes('21-day window') ||
    statusRaw.includes('ir return window') ||
    statusRaw.includes('reserve / pup') ||
    statusRaw === 'pup';

  const wed = normalizePracticeCode(input.wed, injuryType);
  const thu = normalizePracticeCode(input.thu, injuryType);
  const fri = normalizePracticeCode(input.fri, injuryType);
  const hasObservedPracticeThisWeek = wed !== 'NONE' || thu !== 'NONE' || fri !== 'NONE';
  const hasMidWeekActivePractice =
    fri === 'NONE' && (wed === 'LP' || wed === 'FP' || thu === 'LP' || thu === 'FP');
  const hasAnyActiveIrPracticeThisWeek =
    wed === 'LP' || wed === 'FP' || thu === 'LP' || thu === 'FP' || fri === 'LP' || fri === 'FP';

  // Sanitize prior-week Saturday non-activation carryover clauses for IR returners before checking current-week rulings
  const currentWeekIrNote = isIrBucketOrStatus
    ? sanitizeIrBeatNoteForCurrentWeek(scopedBeat, {
        currentWeek: input.currentWeek,
        upcomingOppName: input.upcomingOppName || '',
        upcomingOppAbbr: input.upcomingOppAbbr || '',
        blurbDateIso: input.blurbDateIso || null,
        lastCompletedGameKickoffMs: input.lastCompletedGameKickoffMs ?? null,
        hasCurrentWeekPractice: hasAnyActiveIrPracticeThisWeek
      }).toLowerCase()
    : beatNote;

  const beatNoteSignalsQuestionableActivation =
    !hasNegativePlayConsensusSignal(currentWeekIrNote) &&
    (currentWeekIrNote.includes('listed as questionable') ||
      currentWeekIrNote.includes('questionable for sunday') ||
      currentWeekIrNote.includes('questionable ahead of') ||
      hasAffirmativePlayOrActivationSignal(currentWeekIrNote, input.currentWeek));

  const affirmativeRuledOut =
    Boolean(newsSig && newsSig.signalType === 'RULED_OUT_WEEK' && newsSig.confidence >= 0.6) ||
    (!hasMidWeekActivePractice &&
      hasAffirmativeRuledOutSignal(isIrBucketOrStatus ? currentWeekIrNote : beatNote, {
        currentWeek: input.currentWeek ?? null
      }));

  const irWindowEval = isIrBucketOrStatus
    ? evaluateWeeklyIrActivationWindow({
        kickoffIso: input.kickoffIso || '',
        designatedDateIso: input.designatedDateIso || '',
        nowMs: input.nowMs ?? Date.now(),
        schedule: input.schedule || [],
        seasonConcluded: Boolean(input.seasonConcluded)
      })
    : {
        hasMissedWeeklyDeadline: false,
        isSeasonConcluded: false,
        windowWeekStage: null,
        is21DayWindowExpired: false
      };

  const hasOpenIr21DayWindow =
    Boolean(input.isPracticeWindowOpen) ||
    Boolean(input.isIrReturnQuestionable) ||
    statusRaw.includes('21-day window open') ||
    statusRaw.includes('ir return window') ||
    (isIrBucketOrStatus &&
      !hasWindowDefinitelyNotOpeningSignal(currentWeekIrNote) &&
      (statusRaw === 'questionable' ||
        beatNoteSignalsQuestionableActivation ||
        hasAnyActiveIrPracticeThisWeek ||
        hasConfirmedOpen21DayIrWindowSignal(currentWeekIrNote, { currentWeek: input.currentWeek })));

  const newsRulesOutIrThisWeek =
    isIrBucketOrStatus &&
    (hasDefiniteIrNonActivationOrWindowClosedSignal(currentWeekIrNote) ||
      Boolean(
        newsSig &&
          (newsSig.signalType === 'IR_NOT_ACTIVATING_THIS_WEEK' ||
            newsSig.signalType === 'WINDOW_NOT_OPENING_THIS_WEEK' ||
            newsSig.signalType === 'RULED_OUT_WEEK') &&
          newsSig.confidence >= 0.35
      ));

  const missedWeeklyIrWindow =
    isIrBucketOrStatus &&
    !input.activatedToActiveRoster &&
    (Boolean(input.missedActivationWindow) ||
      irWindowEval.isSeasonConcluded ||
      irWindowEval.hasMissedWeeklyDeadline ||
      irWindowEval.is21DayWindowExpired);

  // Active 21-day IR/PUP return candidate who MAY get activated and play this week (`% GTD > 0`)
  const isIrReturnQuestionable =
    !isSeasonEndingFlag &&
    !isRosterExemptionFlag &&
    !isReinstatementFlag &&
    rosterBucket !== 'suspended' &&
    statusRaw !== 'suspended' &&
    statusRaw !== 'out' &&
    !affirmativeRuledOut &&
    !newsRulesOutIrThisWeek &&
    !missedWeeklyIrWindow &&
    (Boolean(input.isIrReturnQuestionable) || (isIrBucketOrStatus && hasOpenIr21DayWindow));

  // Practice Squad players are NOT on the 53-man active game-day roster unless elevated/signed
  if (rosterBucket === 'practice_squad' && !input.activatedToActiveRoster) {
    const isPsInjured =
      statusRaw.includes('injured') ||
      statusRaw.includes('ps/ir') ||
      statusRaw === 'practice squad / injured';
    return {
      probabilityPct: 0,
      tier: 'PRACTICE_SQUAD',
      badgeLabel: isPsInjured ? '0% • PS (Injured)' : '0% • Prac. Squad',
      priorUsed: prior,
      factors: [
        isPsInjured
          ? 'On Practice Squad / Injured list — ineligible for game day'
          : 'On Practice Squad — ineligible for game day unless elevated to the 53-man active roster'
      ]
    };
  }

  if (
    !isIrReturnQuestionable &&
    (isSeasonEndingFlag ||
      isRosterExemptionFlag ||
      isReinstatementFlag ||
      isIrBucketOrStatus ||
      rosterBucket === 'suspended' ||
      statusRaw === 'out' ||
      statusRaw === 'suspended' ||
      affirmativeRuledOut)
  ) {
    let badgeLabel = '0% • Out';
    if (isSeasonEndingFlag) {
      badgeLabel = '0% • Out for Season';
      factors.push('Season-ending Injured Reserve — ineligible to return this season');
    } else if (isRosterExemptionFlag) {
      badgeLabel = '0% • Roster Exemption';
      factors.push('Two-week NFL roster exemption — not on 53-man active game-day roster');
    } else if (isReinstatementFlag) {
      badgeLabel = '0% • Reinstatement';
      factors.push('Reserve / Left Squad — requires formal NFL & club reinstatement');
    } else if (rosterBucket === 'suspended' || statusRaw === 'suspended') {
      badgeLabel = '0% • Suspended';
      factors.push('Reserve / Suspended — ineligible until suspension concludes');
    } else if (isIrBucketOrStatus) {
      const isPupReserve =
        rosterBucket === 'pup' || statusRaw === 'pup' || statusRaw.includes('physically unable') || statusRaw.includes('reserve / pup');
      badgeLabel = isPupReserve ? '0% • Reserve/PUP' : '0% • IR';
      if (irWindowEval.isSeasonConcluded) {
        factors.push(`${getActiveTeamConfig().nickname} season concluded — remains on Injured Reserve entering offseason`);
      } else if (irWindowEval.is21DayWindowExpired) {
        factors.push('21-day IR practice window expired without 53-man roster activation');
      } else if (missedWeeklyIrWindow) {
        factors.push('Missed weekly NFL 53-man IR activation deadline — remains on Injured Reserve for this game');
      } else if (
        hasWindowDefinitelyNotOpeningSignal(currentWeekIrNote) ||
        newsSig?.signalType === 'WINDOW_NOT_OPENING_THIS_WEEK' ||
        newsSig?.hasWindowNotOpeningSignal
      ) {
        factors.push('Coaching/beat report indicates 21-day practice window will not be opened this week');
      } else if (newsRulesOutIrThisWeek || statusRaw === 'out' || affirmativeRuledOut) {
        factors.push('Coaching/beat report confirms player will not be activated from IR this week');
      } else if (isPupReserve) {
        factors.push('Reserve / Physically Unable to Perform — 21-day window required before activation');
      } else {
        factors.push('On Injured Reserve — 21-day practice window not yet opened');
      }
    } else {
      factors.push('Officially ruled Out on weekly game status report');
    }

    return {
      probabilityPct: 0,
      tier: 'OUT',
      badgeLabel,
      priorUsed: prior,
      factors
    };
  }

  // Dedicated Joint Probability Model for Open 21-Day IR/PUP Window Candidates: P(Activated to 53-Man Roster ∩ Plays)
  if (isIrBucketOrStatus && isIrReturnQuestionable) {
    const curWkNum = Number.isFinite(Number(input.currentWeek)) ? Number(input.currentWeek) : null;
    const minEligWkNum =
      Number.isFinite(Number(input.earliestEligibleWeek)) && Number(input.earliestEligibleWeek) > 0
        ? Number(input.earliestEligibleWeek)
        : 1;
    const priorWindowPracticeEntries =
      curWkNum !== null && Array.isArray(input.weeklyHistory)
        ? input.weeklyHistory.filter(h => {
            const wk = Number(h?.week || 0);
            return (
              wk >= minEligWkNum &&
              wk < curWkNum &&
              curWkNum - wk <= 3 &&
              /\b(?:limited|full|^lp$|^fp$)\b/i.test(String(h?.practiceStatus || '').trim())
            );
          })
        : [];
    const distinctPriorWindowWeeks = new Set(priorWindowPracticeEntries.map(h => Number(h.week))).size;
    const historyStage =
      distinctPriorWindowWeeks >= 2 ? 3 : distinctPriorWindowWeeks === 1 ? 2 : null;
    const lastWindowHistEntry =
      priorWindowPracticeEntries.sort((a, b) => Number(b.week) - Number(a.week))[0] || null;

    const inferredStage =
      irWindowEval.windowWeekStage ||
      historyStage ||
      (/\b(?:third\s+week|final\s+week|ample\s+time\s+to\s+activate)\b/i.test(fullBeatLower)
        ? 3
        : /\b(?:second\s+week|trio\s+of\s+(?:full|limited)\s+practices|three\s+(?:full|limited)\s+practices|wasn't\s+activated\s+saturday|upgraded\s+to\s+a\s+full\s+practice\s+session\s+friday)\b/i.test(
              fullBeatLower
            )
          ? 2
          : 1);

    const hasOfficialQTag =
      statusRaw === 'questionable' ||
      Boolean(input.isIrReturnQuestionable && statusRaw === 'questionable') ||
      /\b(?:listed\s+as\s+questionable|questionable\s+for\s+(?:sunday|monday|thursday|saturday)|questionable\s+ahead\s+of)\b/i.test(
        currentWeekIrNote
      );

    let irProb = 0.52;
    if (statusRaw === 'doubtful') {
      irProb = 0.14;
      factors.push('21-day IR window open, but tagged Doubtful on weekly status report (~14% activation odds)');
    } else if (fri === 'FP') {
      irProb = (inferredStage >= 3 ? 0.80 : inferredStage === 2 ? 0.76 : 0.68) + (hasOfficialQTag ? 0.04 : 0);
      factors.push(`21-day IR window open (Week ${inferredStage} ramp); logged Full Participation (FP) on Friday`);
    } else if (fri === 'LP') {
      if (wed === 'DNP' && thu === 'DNP') {
        irProb = 0.36;
        factors.push('21-day IR window open; first Limited session on Friday after Wed/Thu DNP');
      } else {
        irProb =
          (inferredStage >= 3 ? 0.68 : inferredStage === 2 ? 0.62 : 0.56) +
          (hasOfficialQTag ? 0.08 : 0) +
          (prior.questionablePlayRate - 0.78) * 0.35;
        factors.push(
          `21-day IR window open (Week ${inferredStage} ramp); Friday Limited (LP)${hasOfficialQTag ? ' + official Questionable tag' : ''}`
        );
      }
    } else if (fri === 'DNP') {
      irProb = 0.12;
      factors.push('21-day IR window open, but Friday DNP sharply lowers weekly 53-man activation likelihood');
    } else if (thu === 'FP') {
      irProb = inferredStage >= 3 ? 0.80 : inferredStage === 2 ? 0.76 : 0.68;
      factors.push(`21-day IR window open (Week ${inferredStage} ramp); logged Full Participation (FP) on Thursday`);
    } else if (thu === 'DNP' && (wed === 'LP' || wed === 'FP')) {
      irProb = 0.26;
      factors.push('21-day IR window setback alert: downgraded to Thursday DNP after practicing Wednesday');
    } else if (thu === 'LP') {
      irProb =
        wed === 'DNP'
          ? inferredStage >= 2
            ? 0.56
            : 0.48
          : inferredStage >= 3
            ? 0.68
            : inferredStage === 2
              ? 0.62
              : 0.54;
      factors.push(`21-day IR window open (Week ${inferredStage} ramp); logging Limited Participation (LP)`);
    } else if (wed === 'DNP' && thu === 'DNP') {
      irProb = 0.18;
      factors.push('21-day IR window open, but consecutive Wed/Thu DNPs');
    } else if (wed === 'FP') {
      irProb = inferredStage >= 3 ? 0.78 : inferredStage === 2 ? 0.74 : 0.65;
      factors.push(`21-day IR window open (Week ${inferredStage} ramp); Full Participation (FP) on Wednesday`);
    } else if (wed === 'LP') {
      irProb = inferredStage >= 3 ? 0.66 : inferredStage === 2 ? 0.60 : 0.52;
      factors.push(`21-day IR window open (Week ${inferredStage} ramp); returned to Limited Participation (LP) Wednesday`);
    } else if (wed === 'DNP') {
      irProb = 0.24;
      factors.push('21-day IR window open; Did Not Participate (DNP) on Wednesday');
    } else {
      // Early-week pre-practice rollover (Mon/Tue/Wed AM) with open 21-day practice window
      irProb = inferredStage >= 3 ? 0.62 : inferredStage === 2 ? 0.54 : 0.44;
      if (/\b(?:trio\s+of\s+full\s+practices|three\s+full\s+practices)\b/i.test(fullBeatLower)) {
        irProb += 0.12;
        factors.push(`21-day IR window open (Week ${inferredStage}); completed three Full Practices last week`);
      } else if (/\bupgraded\s+to\s+a\s+full\s+practice\s+session\s+friday\b/i.test(fullBeatLower)) {
        irProb += 0.08;
        factors.push(`21-day IR window open (Week ${inferredStage}); upgraded to Friday Full Practice last week`);
      } else if (/\b(?:three\s+limited\s+practices|trio\s+of\s+limited\s+practices)\b/i.test(fullBeatLower)) {
        irProb += 0.05;
        factors.push(`21-day IR window open (Week ${inferredStage}); logged three Limited sessions last week`);
      } else if (lastWindowHistEntry && /\bfull|^fp$/i.test(String(lastWindowHistEntry.practiceStatus || '').trim())) {
        irProb += 0.08;
        factors.push(`21-day IR window open (Week ${inferredStage}); logged Full Participation in prior week's ramp`);
      } else if (lastWindowHistEntry && /\blimited|^lp$/i.test(String(lastWindowHistEntry.practiceStatus || '').trim())) {
        irProb += 0.04;
        factors.push(`21-day IR window open (Week ${inferredStage}); logged Limited Participation in prior week's ramp`);
      } else {
        factors.push(`21-day IR practice window open (Week ${inferredStage}); awaiting current-week practice ramp`);
      }
    }

    if ((Number(input.snapPct) >= 55 || Boolean(input.isStarter)) && irProb >= 0.30) {
      irProb += 0.03;
      factors.push('Starter / core rotational role increases 53-man roster activation priority (+3%)');
    }

    const matchesIrChronic = prior.chronicParts.some(part => injuryLower.includes(part.toLowerCase()));
    if (HIGH_CAUTION_STRUCTURAL_KEYWORDS.some(k => injuryLower.includes(k)) && fri !== 'FP' && thu !== 'FP') {
      irProb -= 0.05;
      factors.push(`Structural joint/surgery ramp-up caution (${injuryType})`);
    } else if ((SOFT_TISSUE_KEYWORDS.some(k => injuryLower.includes(k)) || matchesIrChronic) && fri !== 'FP') {
      irProb -= 0.04;
      factors.push(`Soft-tissue / recurrence ramp-up caution (${injuryType})`);
    } else if (MINOR_PAIN_TOLERANCE_KEYWORDS.some(k => injuryLower.includes(k)) && irProb >= 0.45) {
      irProb += 0.03;
    }

    if (newsSig) {
      const conf = newsSig.confidence;
      const srcLabel =
        newsSig.corroboratingCount >= 2
          ? `${newsSig.corroboratingCount} corroborated reports`
          : newsSig.hasCoachOrGmQuote
            ? 'coaching staff report'
            : 'beat report';
      if (newsSig.signalType === 'UNLIKELY_THIS_WEEK') {
        const blend = Math.min(0.86, conf * 0.94);
        irProb = Math.min(irProb, irProb * (1 - blend) + 0.20 * blend);
        factors.push(`Coaching/beat consensus (${srcLabel}): unlikely to be activated this week`);
      } else if (newsSig.signalType === 'TRENDING_DOWNWARD') {
        const target = newsSig.hasLateSetback ? 0.24 : 0.34;
        const blend = Math.min(0.80, conf * 0.86);
        irProb = Math.min(irProb, irProb * (1 - blend) + target * blend);
        factors.push(`Coaching/beat trend (${srcLabel}): trending downward for activation this week`);
      } else if (newsSig.signalType === 'EXPECTED_TO_PLAY') {
        const blend = Math.min(0.88, conf * 0.92);
        irProb = Math.max(irProb, irProb * (1 - blend) + 0.82 * blend);
        factors.push(`Coaching/beat consensus (${srcLabel}): expected to be activated from IR`);
      } else if (newsSig.signalType === 'TRENDING_UPWARD') {
        const target = Math.min(0.80, Math.max(irProb + 0.08, 0.72));
        const blend = Math.min(0.76, conf * 0.82);
        irProb = Math.max(irProb, irProb * (1 - blend) + target * blend);
        factors.push(`Coaching/beat trend (${srcLabel}): trending upward toward IR activation`);
      } else if (newsSig.signalType === 'OBSERVED_DNP_PRACTICE' && !hasObservedPracticeThisWeek) {
        irProb = Math.min(irProb, 0.24);
        factors.push(`Beat practice observation (${srcLabel}): did not practice today`);
      } else if (newsSig.signalType === 'OBSERVED_PRACTICE_RETURN' && !hasObservedPracticeThisWeek) {
        irProb = Math.max(irProb, 0.54);
        factors.push(`Beat practice observation (${srcLabel}): practicing in 21-day window`);
      }
    } else if (hasNegativePlayConsensusSignal(currentWeekIrNote)) {
      irProb = Math.min(irProb, 0.22);
      factors.push('Beat consensus: long shot to be activated this week');
    } else if (hasTrendingDownwardSignal(currentWeekIrNote)) {
      irProb = Math.min(irProb, Math.max(0.24, irProb - 0.16));
      factors.push('Beat trend: trending downward / setback caution for activation');
    } else if (hasAffirmativePlayOrActivationSignal(currentWeekIrNote, input.currentWeek)) {
      irProb = Math.max(irProb, 0.80);
      factors.push('Coaching/beat consensus: expected to be activated ahead of game');
    } else if (hasTrendingUpwardSignal(currentWeekIrNote, input.currentWeek)) {
      irProb = Math.max(irProb, Math.min(0.78, irProb + 0.08));
      factors.push('Beat trend: trending upward toward IR activation');
    }

    factors.push('Requires formal 53-man roster activation prior to weekly NFL transaction deadline');

    // Cap unactivated IR candidates at 84% (`GTD`) until formally activated onto the 53-man active roster
    const irPct = Math.max(1, Math.min(84, Math.round(irProb * 100)));
    const irTier = irPct >= 50 ? 'FIFTY_FIFTY' : irPct >= 20 ? 'UNLIKELY' : 'DOUBTFUL';
    return {
      probabilityPct: irPct,
      tier: irTier,
      badgeLabel: `${irPct}% • ${formatPlayTierLabel(irTier)}`,
      priorUsed: prior,
      factors
    };
  }

  if (isIrReturnQuestionable) {
    factors.push('21-day IR practice window active; officially listed Questionable for activation');
    if (
      !hasNegativePlayConsensusSignal(beatNote) &&
      (beatNote.includes('likely will be activated') || beatNote.includes('expected to be activated'))
    ) {
      factors.push('Coaching staff signaled likely roster activation ahead of kickoff');
    }
  }

  // Healthy / Unlisted Active Player
  if (
    !injuryType &&
    !statusRaw &&
    !hasObservedPracticeThisWeek &&
    !beatNote.includes('questionable') &&
    !beatNote.includes('doubtful') &&
    !hasNegativePlayConsensusSignal(beatNote) &&
    !(newsSig && newsSig.direction < 0)
  ) {
    return {
      probabilityPct: 99,
      tier: 'ACTIVE',
      badgeLabel: '99% • Full Go',
      priorUsed: prior,
      factors: ['Off injury report; full active status']
    };
  }

  // 3. Veteran Rest Pattern Check (e.g., Trent Williams / Nick Bosa / CMC / Buckner / Crosby / Kolton Miller)
  // Strictly requires NO restrictive game designation (Questionable/Doubtful/Out), NO real body-part injury,
  // and NO Limited/DNP medical injury progression later in the week (e.g. Trent Williams Shoulder Thu LP -> Fri DNP = NOT Vet Rest!).
  const hasRealMedicalInjury =
    Boolean(injuryLower) &&
    !isRestOrPersonalInjuryLabel(injuryLower) &&
    !/^(?:cleared|none|healthy|active)\b/i.test(injuryLower);
  const hasMidOrLateWeekMedicalLimit =
    thu === 'LP' ||
    fri === 'LP' ||
    (thu === 'DNP' && (wed === 'LP' || wed === 'FP' || hasRealMedicalInjury)) ||
    (fri === 'DNP' && (wed === 'LP' || wed === 'FP' || thu === 'LP' || thu === 'FP' || hasRealMedicalInjury || statusRaw === 'questionable'));
  const hasRestrictiveDesignation =
    statusRaw === 'questionable' || statusRaw === 'doubtful' || statusRaw === 'out';

  const isPureVetRest =
    !hasRestrictiveDesignation &&
    !hasRealMedicalInjury &&
    !hasMidOrLateWeekMedicalLimit &&
    (injuryLower.includes('rest') ||
      injuryLower.includes('not injury related') ||
      (prior.isVeteranRestHabitual &&
        (wed === 'DNP_REST' || (wed === 'DNP' && (thu === 'FP' || fri === 'FP') && !injuryType))));

  if (isPureVetRest && !hasNegativePlayConsensusSignal(beatNote)) {
    factors.push(`Habitual Veteran Rest prior (${name || 'Veteran'} maintenance schedule)`);
    return {
      probabilityPct: 98,
      tier: 'ACTIVE',
      badgeLabel: '98% • Vet Rest (Full Go)',
      priorUsed: prior,
      factors
    };
  }

  const isConcussion =
    injuryLower.includes('concussion') || /\bconcussion protocol\b/i.test(beatNote);
  const clearedConcussion =
    hasClearedConcussionProtocolSignal(beatNote) ||
    Boolean(newsSig && newsSig.signalType === 'CLEARED_CONCUSSION_PROTOCOL' && newsSig.confidence >= 0.4) ||
    hasClearedConcussionProtocolSignal(newsSig?.leadClause || '');

  const priorAbsence = derivePriorWeekAbsenceProfile({
    weeklyHistory: input.weeklyHistory,
    currentWeek: input.currentWeek,
    byeWeek: input.byeWeek,
    rawStatus: input.priorWeekStatus || '',
    beatNote
  });
  const missedPriorGame =
    input.missedPriorGame != null ? Boolean(input.missedPriorGame) : priorAbsence.missedPriorGame;
  const consecutiveMissedGames =
    input.consecutiveMissedGames != null
      ? Number(input.consecutiveMissedGames) || 0
      : priorAbsence.consecutiveMissedGames;
  const priorWeekPracticed =
    input.priorWeekPracticed != null ? input.priorWeekPracticed : priorAbsence.priorWeekPracticed;
  const exitedPriorGameWithoutReturn =
    !missedPriorGame &&
    (Boolean(input.exitedPriorGameWithoutReturn) ||
      Boolean(newsSig?.exitedWithoutReturn) ||
      (/\b(?:exited\s+previous\s+game|unable\s+to\s+finish\s+(?:[\w' -]{0,20}\s+)?(?:game|contest)|did(?:n['’]?t|\s+not)\s+return|will\s+not\s+return|won['’]?t\s+return|(?:left|exited)\s+(?:[\w' -]{0,36}\s+)?(?:with|w\/)\s*(?:a|an|his|the(?:\s+same)?)\s+[a-z-]+)/i.test(
        beatNote
      ) &&
        !/\breturn\s+(?:any\s+)?(?:punts?|kicks?|kickoffs?)\b/i.test(beatNote)));
  const sustainedInLastGameProse =
    !missedPriorGame &&
    /\b(?:sustained|suffered|hurt|injured|tweaked|sprained|strained)\s+(?:a|an|his|their)\s+[a-z -]{2,32}\b[^.;]{0,36}\b(?:in|during)\s+(?:the\s+(?:first|second|third|fourth|1st|2nd|3rd|4th)\s+quarter\s+of\s+)?(?:sunday|monday|thursday|saturday|last\s+week|yesterday)['’]?s?\s+(?:game|win|loss|victory|defeat|matchup|contest|tie)\b/i.test(
      beatNote
    );
  const sustainedInLastGame =
    Boolean(input.sustainedInLastGame) ||
    exitedPriorGameWithoutReturn ||
    sustainedInLastGameProse ||
    Boolean(newsSig && newsSig.signalType === 'SUSTAINED_IN_GAME_INJURY') ||
    (!missedPriorGame &&
      /\b(?:considered\s+day[-\s]+to[-\s]+day|is\s+(?:again\s+|still\s+)?day[-\s]+to[-\s]+day|has not been ruled out|hasn't been ruled out)\b/i.test(
        beatNote
      ));
  const hasResolvedNegativeMriProse =
    /\b(?:mri\s+(?:came\s+back|was|is|results?\s+(?:were|are|came\s+back))\s+(?:clean|negative|encouraging|good)|no\s+structural\s+damage|avoided\s+(?:a\s+|an\s+)?(?:major|serious|significant)\s+injury|cleared\s+after\s+(?:an?\s+)?mri)\b/i.test(
      beatNote
    );
  const postGameDiagLower = String(input.postGameDiagnosticLabel || '').toLowerCase();
  const hasPendingSeverityOrMriUncertainty =
    !hasResolvedNegativeMriProse &&
    (postGameDiagLower.includes('awaiting mri') ||
      postGameDiagLower.includes('mri pending') ||
      postGameDiagLower.includes('feared torn') ||
      /\b(?:remains?\s+unclear\s+how\s+serious|unclear\s+how\s+serious|severity\s+(?:is\s+|remains\s+)?(?:unclear|unknown|to\s+be\s+determined|pending)|awaiting\s+(?:an?\s+)?mri|undergo(?:ing)?\s+(?:an?\s+)?mri|scheduled\s+for\s+(?:an?\s+)?mri|pending\s+(?:an?\s+)?mri|mri\s+(?:results?\s+)?(?:pending|scheduled)|further\s+testing\s+(?:is\s+)?(?:needed|required|pending|scheduled)|tests?\s+to\s+determine\s+(?:the\s+)?(?:extent|severity))\b/i.test(
        beatNote
      ));

  const priorCompletedWeekNum = (() => {
    const cw = Number(input.currentWeek || 0);
    if (!Number.isFinite(cw) || cw <= 1) return null;
    const bw = Number(input.byeWeek || 8);
    return cw - 1 === bw ? cw - 2 : cw - 1;
  })();
  const priorSameInjuryRecurrence = (() => {
    if (isConcussion || !injuryLower || isRestOrPersonalInjuryLabel(injuryLower)) return false;
    const primaryBodyToken = injuryLower.split(/[ ,/-]+/).filter(Boolean)[0] || '';
    if (!primaryBodyToken || primaryBodyToken.length < 3) return false;
    if (Boolean(newsSig?.isAggravation) || /\b(?:aggravat\w*|re-aggravat\w*|same\s+[a-z-]+\s+injury|already\s+playing\s+hurt)\b/i.test(scrubNegatedSetbackAndReaggravation(beatNote))) {
      return true;
    }
    if (Array.isArray(input.weeklyHistory) && priorCompletedWeekNum && priorCompletedWeekNum >= 1) {
      return input.weeklyHistory.some(h => {
        const w = Number(h?.week || 0);
        if (w < Math.max(1, priorCompletedWeekNum - 1) || w > priorCompletedWeekNum) return false;
        const histInj = String(h?.injury || '').toLowerCase();
        return histInj.includes(primaryBodyToken);
      });
    }
    return false;
  })();

  // Empirical-Bayes in-season per-player history (all 32 NFL teams via weeklyHistory2026 + weeklyLog2026)
  const inSeasonPrior = derivePlayerInSeasonAvailabilityPrior({
    weeklyHistory: input.weeklyHistory || [],
    weeklyLog: input.weeklyLog || [],
    injuryType,
    currentWeek: input.currentWeek ?? null,
    byeWeek: input.byeWeek ?? 8
  });
  const baseQPlayRate = Number(prior.questionablePlayRate ?? 0.78);
  const effQPlayRate =
    inSeasonPrior.questionableTotal > 0
      ? Math.max(
          0.45,
          Math.min(
            0.96,
            (baseQPlayRate * 5 + inSeasonPrior.questionablePlayed) / (5 + inSeasonPrior.questionableTotal)
          )
        )
      : baseQPlayRate;
  const isInSeasonDnpOutlier =
    inSeasonPrior.dnpQuestionablePlayed >= 1 &&
    inSeasonPrior.dnpQuestionablePlayed / Math.max(1, inSeasonPrior.dnpQuestionableTotal) >= 0.5;
  const isPracticeSkipperOutlier = Boolean(
    prior.dnpToPlayOutlier ||
      (Array.isArray(prior.usualRestDays) && prior.usualRestDays.includes('Thu')) ||
      isInSeasonDnpOutlier
  );
  const managedChronicPlayThroughStreak = inSeasonPrior.sameInjuryConsecutivePlayed || 0;
  const snapPctNum = input.snapPct != null && Number.isFinite(Number(input.snapPct)) ? Number(input.snapPct) : null;
  const isLowSnapDepth = Boolean(
    snapPctNum !== null &&
      snapPctNum < 30 &&
      !Boolean(input.isStarter) &&
      !CURATED_NFL_PLAYER_PRIORS[name]
  );
  const estSlots = input.estimatedSlots || null;
  const proseIndicatesEstimatedWalkthrough =
    /\b(?:estimated\s+(?:practice|participation|report)|practice\s+estimate|walkthrough\s+estimate|did\s+not\s+practice[^.;]{0,45}estimated)\b/i.test(
      beatNote
    );
  const wedIsEstimated = Boolean(
    wed !== 'NONE' && (estSlots?.wed || (thu === 'NONE' && fri === 'NONE' && proseIndicatesEstimatedWalkthrough))
  );
  const thuIsEstimated = Boolean(estSlots?.thu && thu !== 'NONE');
  const friIsEstimated = Boolean(estSlots?.fri && fri !== 'NONE');
  const koMsForShortWeek = input.kickoffIso ? Date.parse(input.kickoffIso) : NaN;
  const lastCompKoMsForShortWeek = Number.isFinite(Number(input.lastCompletedGameKickoffMs))
    ? Number(input.lastCompletedGameKickoffMs)
    : NaN;
  const pracDayCols = resolvePracticeDayColumnLabels(input.kickoffIso || '');
  const [d1Short, d2Short, d3Short] = pracDayCols.full;
  const [d1Long, d2Long, d3Long] = pracDayCols.long;
  const dayAfterD3Long = pracDayCols.dayAfterFinalLong || 'Saturday';
  const d1LeadDays = pracDayCols.leadDays || 4;
  const d2HoursToKo = (d1LeadDays - 1) * 24;
  const isShortWeek = (() => {
    if (!Number.isFinite(koMsForShortWeek)) return false;
    if (Number.isFinite(lastCompKoMsForShortWeek) && lastCompKoMsForShortWeek > 0 && koMsForShortWeek > lastCompKoMsForShortWeek) {
      return koMsForShortWeek - lastCompKoMsForShortWeek <= 5.5 * 86_400_000;
    }
    const koWd = resolveGameKickoffDayMeta(koMsForShortWeek).weekday;
    return koWd === 'Thu' || koWd === 'Wed' || koWd === 'Fri';
  })();

  // 4. Base Probability from Game Designation, NFL 5-Step Concussion Protocol, Illness Recovery Curve, or Practice Progression
  let prob = 0.78;
  const isPureIllness = !isConcussion && isPureIllnessLabel(injuryType);
  let hasMidweekSetbackToFriDnp = false;
  let isClearedWithoutDesignation = false;

  if (statusRaw === 'doubtful') {
    prob = 0.08 + (effQPlayRate - 0.78) * 0.18;
    factors.push('Official Doubtful tag (NFL empirical active rate ~2–10%)');
  } else if (
    statusRaw !== 'questionable' &&
    !hasNegativePlayConsensusSignal(beatNote) &&
    !(newsSig && newsSig.direction < 0) &&
    (statusRaw === 'active' ||
      statusRaw === 'healthy' ||
      statusRaw.includes('no designation') ||
      statusRaw.includes('cleared') ||
      (Boolean(input.hasOfficialGameDesignations) && statusRaw === '') ||
      beatNote.includes('does not have a designation') ||
      beatNote.includes("doesn't have a designation") ||
      beatNote.includes('does not carry an official injury designation') ||
      beatNote.includes('no injury designation') ||
      ((/\bgood\s+to\s+go\b/i.test(beatNote) || /\b(?:set|prepared)\s+to\s+return\b/i.test(beatNote)) &&
        !new RegExp(
          `\\b(?:not|${NEG_CONTRACTION_SRC}|never|unlikely\\s+to\\s+be|if\\s+(?:he|they)\\s+(?:is|are))\\s+(?:yet\\s+)?(?:good\\s+to\\s+go|(?:set|prepared)\\s+to\\s+return)\\b`,
          'i'
        ).test(beatNote) &&
        !(
          Number.isFinite(Number(input.currentWeek)) &&
          Number(input.currentWeek) > 0 &&
          /\b(?:good\s+to\s+go|(?:set|prepared)\s+to\s+return)\b[^.;]{0,32}\b(?:in|for|by)\s+week\s*(\d{1,2})\b/i.test(beatNote) &&
          Number(
            (beatNote.match(/\b(?:good\s+to\s+go|(?:set|prepared)\s+to\s+return)\b[^.;]{0,32}\b(?:in|for|by)\s+week\s*(\d{1,2})\b/i) || [])[1]
          ) > Number(input.currentWeek)
        )))
  ) {
    isClearedWithoutDesignation = true;
    if (isLowSnapDepth && (fri === 'DNP' || fri === 'LP')) {
      prob = fri === 'DNP' ? 0.66 : 0.78;
      factors.push('Cleared without injury designation (rotational/depth snap share)');
    } else if (fri === 'DNP' && !isPureVetRest && !isRestOrPersonalInjuryLabel(injuryLower)) {
      prob = 0.90;
      factors.push(`Cleared without restrictive game-day designation despite ${d3Long} DNP`);
    } else {
      prob = 0.95;
      factors.push('Cleared without restrictive game-day designation');
    }
  } else if (isConcussion) {
    // Official NFL/NFLPA 5-Step Return-to-Participation Protocol:
    // Step 4 = non-contact football drills (LP); Step 5 = Full Football Activity (FP) + Independent Neurological Consultant (INC) clearance.
    if (clearedConcussion || fri === 'FP') {
      prob = 0.93;
      factors.push('Cleared Step-5 full-contact practice / NFL Concussion Protocol gate');
    } else if (fri === 'DNP') {
      prob = 0.06;
      factors.push(`NFL Concussion Protocol: ${d3Long} DNP rarely clears Step-5 Independent Neurological exam (<7%)`);
    } else if (fri === 'LP') {
      if (wed === 'DNP' && thu === 'DNP') {
        prob = 0.24;
        factors.push(`NFL Concussion Protocol: first Limited non-contact session on ${d3Long} leaves narrow INC clearance window`);
      } else {
        prob = 0.36;
        factors.push(`NFL Concussion Protocol: ${d3Long} Limited (Step-4 non-contact); requires ${dayAfterD3Long}/pre-game Independent Neurological Consultant clearance`);
      }
    } else if (thu === 'FP' || wed === 'FP') {
      prob = 0.86;
      factors.push('Logged mid-week Full Participation in NFL Concussion Protocol progression');
    } else if (thu === 'LP' || wed === 'LP') {
      prob = 0.44;
      factors.push('Mid-week Step-4 Limited non-contact participation in NFL Concussion Protocol');
    } else {
      prob = 0.18;
      factors.push('Remains in early stages of NFL 5-Step Concussion Protocol');
    }
  } else if (isPureIllness) {
    // Empirical NFL Illness Recovery Model:
    // Unlike orthopedic soft-tissue/structural setbacks, NFL teams routinely isolate sick players mid-week (Day 2/3 DNP)
    // to prevent locker-room contagion; historical active rates remain ~70–85% for Day-2 illness DNP and ~60–70% for Day-3 illness DNP
    // (dropping toward ~50% only for 3-day DNPs or multi-week systemic absences).
    if (fri === 'FP') {
      prob = 0.95;
      factors.push(`Logged Full Participation (FP) on ${d3Long} following illness`);
    } else if (fri === 'LP') {
      if (wed === 'DNP' && thu === 'DNP') {
        prob = 0.82;
        factors.push(`Returned to ${d3Long} Limited (LP) after ${d1Short}/${d2Short} illness DNPs; strong game-day recovery trend`);
      } else if (wed === 'FP' || thu === 'FP') {
        prob = 0.82;
        factors.push(`Late-week mild illness (${d3Long} Limited); high historical NFL play rate`);
      } else {
        prob = 0.88;
        factors.push(`${d3Long} Limited (LP) with illness; NFL players overwhelmingly suit up`);
      }
    } else if (fri === 'DNP') {
      if (wed === 'DNP' && thu === 'DNP') {
        prob = 0.50;
        factors.push(`Missed ${d1Short}–${d3Short} practices with persistent illness; true game-time decision (~50% NFL active rate)`);
      } else {
        prob = 0.62;
        factors.push(`Missed ${d3Long} practice with illness (team isolation/recovery protocol; ~60–70% NFL active rate pending pre-game hydration)`);
      }
    } else {
      if (thu === 'FP') {
        prob = 0.94;
        factors.push(`Logged Full Participation (FP) on ${d2Long} following illness`);
      } else if (thu === 'DNP' && (wed === 'LP' || wed === 'FP' || wed === 'NONE')) {
        prob = 0.74;
        factors.push(
          wed === 'NONE'
            ? `Added ${d2Long} DNP with illness (team isolation/recovery protocol with ${d2HoursToKo}h to kickoff; ~70–78% NFL play rate)`
            : `Missed ${d2Long} practice with illness (team isolation/recovery protocol with ${d2HoursToKo}h to kickoff; ~70–78% NFL play rate)`
        );
      } else if (thu === 'LP' && wed === 'FP') {
        prob = 0.80;
        factors.push(`Mid-week illness downgrade (${d1Short} FP -> ${d2Short} LP); high historical NFL play rate`);
      } else if (thu === 'LP' && wed === 'DNP') {
        prob = 0.88;
        factors.push(`Positive illness recovery ramp (${d1Short} DNP -> ${d2Short} LP)`);
      } else if (thu === 'LP') {
        prob = 0.86;
        factors.push(`${d2Long} Limited Participation (LP) with illness`);
      } else if (wed === 'DNP' && thu === 'DNP') {
        prob = 0.68;
        factors.push(`Consecutive ${d1Short}/${d2Short} illness DNPs; awaiting ${d3Long} clearance with ${d2HoursToKo}h recovery window`);
      } else if (wed === 'FP' && thu === 'NONE') {
        prob = 0.94;
        factors.push(`Full Participation (FP) logged on ${d1Long} despite illness`);
      } else if (wed === 'LP' && thu === 'NONE') {
        prob = 0.86;
        factors.push(`${d1Long} Limited Participation (LP) with illness`);
      } else if (wed === 'DNP' && thu === 'NONE') {
        prob = 0.80;
        factors.push(`${d1Long} illness DNP (rest/isolation); high historical NFL play rate with ${d1LeadDays} days until kickoff`);
      } else {
        prob = 0.84;
        factors.push('Listed with illness ahead of practice week; strong historical NFL active rate');
      }
    }
    if (missedPriorGame && fri !== 'FP' && thu !== 'FP') {
      prob = Math.max(0.26, prob - 0.18);
      factors.push('Multi-week illness absence (missed prior game); elevated systemic recovery caution');
    }
  } else {
    // Derive base from Day-1/Day-2/Day-3 practice progression (including trajectory directionality & multi-game absence ramps)
    const missedCntLabel = consecutiveMissedGames > 1 ? `${consecutiveMissedGames}-game` : 'prior-game';
    const priorAdj = (effQPlayRate - 0.78) * 0.35;
    const hasCombinedRestTag =
      hasRealMedicalInjury &&
      /\b(?:not\s+injury\s+related|nir\s*[-–—]\s*rest|nir\s*\(\s*rest\s*\)|resting\s+player|vet(?:eran)?\s+(?:rest|day))\b/i.test(injuryLower);

  const isActiveHealthyBaselineAddition =
    rosterBucket === 'active' &&
    !Boolean(input.isPracticeWindowOpen) &&
    !Boolean(input.isIrReturnQuestionable) &&
    !missedPriorGame;

  if (fri === 'FP') {
    if (statusRaw === 'questionable') {
      if (isLowSnapDepth) {
        prob = missedPriorGame ? 0.60 : 0.68;
        factors.push(`${d3Long} Full Participation (FP) with Questionable tag (depth/rotational active risk)`);
      } else {
        prob = Math.min(0.90, (missedPriorGame ? 0.82 : 0.87) + priorAdj * 0.4);
        factors.push(`Logged Full Participation (FP) on ${d3Long} while carrying official Questionable tag`);
      }
    } else {
      prob = 0.93;
      factors.push(`Logged Full Participation (FP) on ${d3Long}`);
    }
  } else if (fri === 'LP') {
    if (wed === 'DNP' && thu === 'DNP') {
      if (missedPriorGame) {
        prob =
          (priorWeekPracticed === true ? 0.50 : consecutiveMissedGames >= 2 ? 0.42 : 0.48) +
          priorAdj * 0.5;
        factors.push(
          `Late-week salvage (DNP/DNP/LP) following ${missedCntLabel} absence; requires pre-game warmup clearance`
        );
      } else if (isPracticeSkipperOutlier || managedChronicPlayThroughStreak >= 2) {
        prob = Math.min(0.84, 0.66 + priorAdj + (managedChronicPlayThroughStreak >= 2 ? 0.05 : 0));
        factors.push(
          `Veteran/outlier DNP/DNP/LP ramp (${name || 'Veteran'} routinely skips ${d1Short}–${d2Short} and suits up after ${d3Long} LP)`
        );
      } else {
        prob = 0.56 + priorAdj * 0.5;
        factors.push('Late-week salvage (DNP/DNP/LP); requires pre-game warmup clearance');
      }
    } else if (wed === 'FP' || thu === 'FP') {
      prob = Math.max(0.35, effQPlayRate - 0.14);
      factors.push(`Late-week practice downgrade (FP earlier in week -> ${d3Long} LP); elevated flare-up caution`);
    } else if (wed === 'NONE' && thu === 'NONE' && isActiveHealthyBaselineAddition) {
      prob = Math.max(0.50, effQPlayRate - 0.12);
      factors.push(
        `Late-week injury addition (added ${d3Long} Limited after clean ${d1Short}–${d2Short}; base prior ${Math.round(effQPlayRate * 100)}%)`
      );
    } else if (wed === 'NONE' && thu === 'LP' && isActiveHealthyBaselineAddition) {
      prob = Math.max(0.56, effQPlayRate - 0.04);
      factors.push(`Consecutive ${d2Short}/${d3Short} Limited (LP -> LP) following mid-week ${d2Long} injury addition`);
    } else if (wed === 'DNP' && thu === 'LP') {
      if (missedPriorGame) {
        const baseTwoLp =
          priorWeekPracticed === true
            ? consecutiveMissedGames >= 2
              ? 0.74
              : 0.78
            : consecutiveMissedGames >= 2
              ? 0.66
              : 0.72;
        prob = baseTwoLp + priorAdj;
        factors.push(
          `Consecutive ${d2Short}/${d3Short} Limited (${d1Short} DNP -> ${d2Short} LP -> ${d3Short} LP) following ${missedCntLabel} absence${
            priorWeekPracticed === false ? ' without prior practice' : ''
          }`
        );
      } else {
        prob = Math.min(0.89, effQPlayRate + 0.03);
        factors.push(
          `Positive upward rehab ramp (${d1Short} DNP -> ${d2Short} LP -> ${d3Short} LP; base prior ${Math.round(effQPlayRate * 100)}%)`
        );
      }
    } else {
      if (missedPriorGame) {
        prob =
          priorWeekPracticed === true
            ? Math.max(0.64, effQPlayRate - (consecutiveMissedGames >= 2 ? 0.07 : 0.04))
            : Math.max(0.58, (consecutiveMissedGames >= 2 ? 0.68 : 0.72) + priorAdj);
        factors.push(
          `${d3Long} Limited (LP) following ${missedCntLabel} absence${
            priorWeekPracticed === false ? ' without prior practice' : ''
          } (base prior ${Math.round(effQPlayRate * 100)}%)`
        );
      } else {
        prob = effQPlayRate;
        factors.push(
          `${d3Long} Limited (LP) — anchored to player Questionable play prior (${Math.round(effQPlayRate * 100)}%)`
        );
      }
    }
    if (statusRaw === 'questionable' && isLowSnapDepth && !missedPriorGame) {
      prob = Math.max(0.38, prob - 0.14);
      factors.push('Low-snap depth role carries elevated Questionable inactive/scratch risk');
    } else if (statusRaw === 'questionable' && isLowSnapDepth && missedPriorGame) {
      prob = Math.max(0.34, prob - 0.10);
      factors.push('Low-snap depth role carries elevated Questionable inactive/scratch risk');
    }
  } else if (fri === 'DNP') {
    if (wed === 'DNP_REST' && thu === 'LP') {
      prob = 0.32;
      factors.push(`Held out of ${d3Long} practice (DNP) with injury after ${d2Long} Limited session`);
    } else if (wed === 'LP' || thu === 'LP' || wed === 'FP' || thu === 'FP') {
      hasMidweekSetbackToFriDnp = true;
      prob = 0.16;
      factors.push(`Mid-week setback alert: downgraded to ${d3Long} DNP after practicing earlier in week`);
    } else if (
      wed === 'NONE' &&
      thu === 'NONE' &&
      isActiveHealthyBaselineAddition &&
      !Boolean(input.fridayOnlyReport)
    ) {
      prob = 0.22;
      factors.push(`Late-week injury addition (added ${d3Long} DNP after clean ${d1Short}–${d2Short}; ~75–80% NFL inactive rate)`);
    } else if (friIsEstimated && statusRaw === 'questionable') {
      prob = missedPriorGame
        ? 0.28 + priorAdj * 0.35
        : isPracticeSkipperOutlier || managedChronicPlayThroughStreak >= 2
          ? 0.50 + priorAdj * 0.35
          : 0.36 + priorAdj * 0.35;
      factors.push(`Provisional ${d3Long} estimate (Est DNP) with Questionable tag — official club report pending`);
    } else if (statusRaw === 'questionable') {
      const isSoftTissueInj = SOFT_TISSUE_KEYWORDS.some(k => injuryLower.includes(k));
      const isFullWeekZeroPractice = wed === 'DNP' && thu === 'DNP';
      if (missedPriorGame) {
        prob = (isSoftTissueInj ? 0.22 : 0.30) + priorAdj * 0.35;
        factors.push(`Official Questionable tag despite ${d3Long} DNP following prior-game absence (~22–36% NFL active rate)`);
      } else if (isPracticeSkipperOutlier || managedChronicPlayThroughStreak >= 2) {
        prob = Math.min(0.56, 0.46 + priorAdj * 0.4 + (managedChronicPlayThroughStreak >= 2 ? 0.04 : 0));
        factors.push(
          `Official Questionable tag despite ${d3Long} DNP (veteran practice-skipper / 46.7% NFL Questionable+Day-3 DNP active rate)`
        );
      } else if (isSoftTissueInj && isFullWeekZeroPractice) {
        prob = 0.19 + priorAdj * 0.25;
        factors.push('Full-week DNP (DNP/DNP/DNP) with acute soft-tissue injury — elevated game-day caution (~14–22% NFL active rate)');
      } else if (isSoftTissueInj) {
        prob = 0.28 + priorAdj * 0.3;
        factors.push(`Official Questionable tag despite ${d3Long} DNP with soft-tissue injury (2026 NFL empirical active rate ~26.3%)`);
      } else {
        prob = (isLowSnapDepth ? 0.38 : 0.46) + priorAdj * 0.4;
        factors.push(`Official Questionable tag despite ${d3Long} DNP (2026 NFL empirical active rate ~51–58% for non-soft-tissue)`);
      }
    } else {
      prob = 0.10;
      factors.push('DNP across entire practice week without Questionable clearance');
    }
  } else {
    // Mid-week or Early-week pre-practice (before Day 3 final report is finalized)
    if (thu === 'FP') {
      prob = 0.92;
      factors.push(`Logged Full Participation (FP) on ${d2Long}`);
    } else if (thu === 'DNP' && (wed === 'LP' || wed === 'FP')) {
      if (wedIsEstimated && (sustainedInLastGame || exitedPriorGameWithoutReturn)) {
        prob = 0.30;
        factors.push(
          `Did not practice on ${d2Long} following prior-game injury (earlier ${d1Long} participation was unconfirmed/estimated)`
        );
      } else {
        prob = 0.34;
        factors.push(`Mid-week setback alert: downgraded to ${d2Long} DNP after practicing ${d1Long}`);
      }
    } else if (thu === 'DNP' && wed === 'NONE' && isActiveHealthyBaselineAddition) {
      prob = 0.34;
      factors.push(`Mid-week injury addition (added ${d2Long} DNP after clean ${d1Long}); elevated game-day risk`);
    } else if (thu === 'LP' && wed === 'FP') {
      prob = Math.max(0.46, effQPlayRate - 0.14);
      factors.push(`Mid-week downgrade (${d1Short} FP -> ${d2Short} LP); monitoring ${d3Long} clearance`);
    } else if (thu === 'LP' && wed === 'DNP') {
      if (prior.isVeteranRestHabitual && !missedPriorGame) {
        prob = 0.85;
        factors.push(`Expected veteran ramp-up (${d1Short} maintenance -> ${d2Short} LP)`);
      } else if (missedPriorGame) {
        // Returning from multi-game absence with a single Day-2 LP after Day-1 DNP still requires 24h Day-3 load response check!
        const firstLpBase =
          priorWeekPracticed === true
            ? consecutiveMissedGames >= 2
              ? 0.64
              : 0.68
            : consecutiveMissedGames >= 3
              ? 0.54
              : consecutiveMissedGames === 2
                ? 0.57
                : 0.62;
        prob = firstLpBase + priorAdj;
        factors.push(
          `First Limited session (${d1Short} DNP -> ${d2Short} LP) following ${missedCntLabel} absence${
            priorWeekPracticed === false ? ' without prior practice' : ''
          } — awaiting ${d3Long} load response`
        );
      } else {
        prob = Math.min(0.84, effQPlayRate - 0.02);
        factors.push(
          `Positive upward rehab ramp (${d1Short} DNP -> ${d2Short} LP; player prior ${Math.round(effQPlayRate * 100)}%)`
        );
      }
    } else if (thu === 'LP' && wed === 'NONE' && isActiveHealthyBaselineAddition) {
      prob = Math.max(0.56, effQPlayRate - 0.08);
      factors.push(
        `Mid-week injury addition (added ${d2Long} Limited after clean ${d1Long}; awaiting ${d3Long} response)`
      );
    } else if (thu === 'LP') {
        if (missedPriorGame) {
          const thuLpBase =
            wed === 'LP'
              ? priorWeekPracticed === true
                ? consecutiveMissedGames >= 2
                  ? 0.72
                  : 0.76
                : consecutiveMissedGames >= 2
                  ? 0.68
                  : 0.72
              : priorWeekPracticed === true
                ? consecutiveMissedGames >= 2
                  ? 0.66
                  : 0.70
                : consecutiveMissedGames >= 2
                  ? 0.60
                  : 0.65;
          prob = thuLpBase + priorAdj;
          factors.push(
            wed === 'LP'
              ? `Consecutive ${d1Short}/${d2Short} Limited (LP -> LP) following ${missedCntLabel} absence`
              : `${d2Long} Limited Participation (LP) following ${missedCntLabel} absence — awaiting ${d3Long} response`
          );
        } else {
          prob = effQPlayRate;
          factors.push(
            `${d2Long} Limited Participation (LP); player toughness prior = ${Math.round(effQPlayRate * 100)}%`
          );
        }
      } else if (wed === 'DNP' && thu === 'DNP') {
        prob = missedPriorGame
          ? 0.24
          : (prior.isVeteranRestHabitual || isPracticeSkipperOutlier || managedChronicPlayThroughStreak >= 2) &&
              !sustainedInLastGame
            ? Math.min(0.62, 0.54 + (isPracticeSkipperOutlier ? 0.04 : 0) + (managedChronicPlayThroughStreak >= 2 ? 0.04 : 0))
            : 0.30;
        factors.push(
          isPracticeSkipperOutlier && !missedPriorGame
            ? `Consecutive ${d1Short}/${d2Short} DNPs (habitual veteran ${d1Short}/${d2Short} rest profile — awaiting ${d3Long} practice)`
            : `Consecutive ${d1Short}/${d2Short} DNPs`
        );
      } else if (wed === 'FP' && thu === 'NONE') {
        prob = 0.91;
        factors.push(`Full Participation (FP) logged on ${d1Long}`);
      } else if (wed === 'LP' && thu === 'NONE') {
        if (missedPriorGame) {
          prob =
            priorWeekPracticed === true
              ? Math.max(0.68, effQPlayRate - (consecutiveMissedGames >= 2 ? 0.05 : 0.03))
              : (consecutiveMissedGames >= 2 ? 0.66 : 0.70) + priorAdj;
          factors.push(
            `Returned to Limited Participation (LP) on ${d1Long} following ${missedCntLabel} absence`
          );
        } else if (exitedPriorGameWithoutReturn) {
          prob = wedIsEstimated
            ? Math.min(0.68, effQPlayRate - 0.14)
            : Math.min(0.76, effQPlayRate - 0.08);
          factors.push(
            wedIsEstimated
              ? 'Exited prior game without returning; estimated walkthrough Limited (LP) — awaiting on-field practice'
              : 'Exited prior game without returning; opened week with Limited Participation (LP)'
          );
        } else if (sustainedInLastGame) {
          prob = wedIsEstimated
            ? Math.min(0.74, effQPlayRate - 0.10)
            : Math.min(0.82, effQPlayRate - 0.04);
          factors.push(
            wedIsEstimated
              ? 'Sustained injury in prior game; estimated walkthrough Limited (LP) — awaiting on-field practice'
              : 'Sustained injury in prior game; opened week with Limited Participation (LP)'
          );
        } else if (wedIsEstimated && statusRaw === 'questionable') {
          prob = Math.min(0.84, effQPlayRate);
          factors.push(
            `Estimated ${d1Long} Limited Participation (LP); player toughness prior = ${Math.round(effQPlayRate * 100)}%`
          );
        } else {
          prob = effQPlayRate;
          factors.push(
            `${d1Long} Limited Participation (LP); player toughness prior = ${Math.round(effQPlayRate * 100)}%`
          );
        }
      } else if (wed === 'DNP' && thu === 'NONE') {
        if (missedPriorGame) {
          prob = 0.28 + (effQPlayRate - 0.78) * 0.25;
          factors.push(`Did Not Participate (DNP) on ${d1Long}; remains sidelined from practice`);
        } else if (hasCombinedRestTag) {
          prob = prior.isVeteranRestHabitual && !sustainedInLastGame ? 0.64 : 0.56;
          factors.push(
            `Did Not Participate (DNP) on ${d1Long} with combined medical + veteran rest tag (${injuryType}); awaiting ${d2Long} participation`
          );
        } else if (prior.isVeteranRestHabitual && !sustainedInLastGame) {
          prob = 0.56;
          factors.push(`Did Not Participate (DNP) on ${d1Long} (veteran maintenance profile, awaiting ${d2Long} workload)`);
        } else {
          prob = 0.36 + (effQPlayRate - 0.78) * 0.35;
          factors.push(`Did Not Participate (DNP) on ${d1Long}`);
        }
        if (Boolean(input.hasSideFieldRehab) || SIDE_FIELD_REHAB_OBSERVATION_RE.test(beatNote)) {
          prob += 0.03;
          factors.push('Spotted working/running on side rehab field during practice (+3%)');
        }
      } else if (wed === 'DNP_REST' && thu === 'NONE') {
        prob = prior.isVeteranRestHabitual && !missedPriorGame ? 0.68 : 0.58;
        factors.push(
          `${d1Long} rest/non-participation alongside active medical tag (${injuryType || statusRaw || 'reported'}); awaiting ${d2Long} participation`
        );
      } else if ((statusRaw === 'questionable' || isIrReturnQuestionable) && !hasObservedPracticeThisWeek) {
        // Early-week pre-practice rollover (before Day 1 practice report):
        // Calibrated to 2024–2026 NFL empirical next-game rates (Missed + Prior DNP = 33.7%; Missed + Prior LP/FP = 51.8%–67%; Active Day-to-Day = 74%–82%)
        if (!isIrReturnQuestionable && missedPriorGame) {
          if (priorWeekPracticed === true) {
            prob = 0.72 + (effQPlayRate - 0.78) * 0.45;
            factors.push('Missed prior game after logging Limited/Full practices — positive recovery ramp');
          } else {
            const missedCnt = Math.max(1, consecutiveMissedGames || 1);
            prob = (missedCnt >= 2 ? 0.48 : 0.44) + (effQPlayRate - 0.78) * 0.35;
            factors.push(
              `Missed ${missedCnt > 1 ? `${missedCnt} consecutive games` : 'prior game'} without practice participation — awaiting ${d1Long} report`
            );
          }
        } else if (!isIrReturnQuestionable && exitedPriorGameWithoutReturn) {
          prob = Math.min(0.74, effQPlayRate - 0.08);
          factors.push(
            `Exited prior game with injury and did not return — awaiting ${d1Long} practice evaluation`
          );
        } else if (!isIrReturnQuestionable && sustainedInLastGame) {
          prob = Math.min(0.82, effQPlayRate - 0.04);
          factors.push(
            `Active in prior game; day-to-day evaluation ahead of ${d1Long} practice (base prior ${Math.round(effQPlayRate * 100)}%)`
          );
        } else {
          prob = effQPlayRate;
          factors.push(
            `Questionable tag adjusted by player career prior (${Math.round(effQPlayRate * 100)}%)`
          );
        }
      }
    }
  }

  // 5. Player-Specific Toughness vs. Chronic Body-Part Adjustment (never overrides neurological protocol)
  // Proportional scaling prevents additive deductions from crushing low-base probabilities down to 1%.
  const loggedActivePracticeReps =
    wed === 'LP' || wed === 'FP' || thu === 'LP' || thu === 'FP' || fri === 'LP' || fri === 'FP';
  const loggedVerifiedOnFieldPracticeReps =
    (wed === 'LP' && !wedIsEstimated) ||
    (wed === 'FP' && !wedIsEstimated) ||
    (thu === 'LP' && !thuIsEstimated) ||
    (thu === 'FP' && !thuIsEstimated) ||
    (fri === 'LP' && !friIsEstimated) ||
    (fri === 'FP' && !friIsEstimated);
  const isHighCautionStructuralInjury = HIGH_CAUTION_STRUCTURAL_KEYWORDS.some(k => injuryLower.includes(k));
  const matchesChronicPart = prior.chronicParts.some(part => injuryLower.includes(part.toLowerCase()));
  const managedChronicFactor = managedChronicPlayThroughStreak >= 2 ? 0.4 : 1.0;
  const dedScale = Math.min(1, Math.max(0.30, prob / 0.35)) * managedChronicFactor;
  let appliedChronicDeduction = false;
  let totalMedicalDeduction = 0;

  if (inSeasonPrior.questionableTotal >= 3 && !isConcussion && !isPureIllness) {
    factors.push(
      `2026 availability track record: ${inSeasonPrior.questionablePlayed}/${inSeasonPrior.questionableTotal} active when Questionable${
        inSeasonPrior.dnpQuestionablePlayed > 0
          ? ` (${inSeasonPrior.dnpQuestionablePlayed}/${inSeasonPrior.dnpQuestionableTotal} after Fri DNP)`
          : ''
      }`
    );
  }
  if (managedChronicPlayThroughStreak >= 2 && !isConcussion && !isPureIllness && injuryType) {
    factors.push(
      `Played through this ${injuryType} tag in ${managedChronicPlayThroughStreak} consecutive games (managed chronic load)`
    );
  }

  if (!isConcussion && matchesChronicPart && prob < 0.93) {
    if (name === 'Trent Williams' && injuryLower.includes('ankle') && fri !== 'FP') {
      const beforeTw = prob;
      prob = Math.min(prob, prior.acuteAnklePlayRate || 0.56);
      totalMedicalDeduction += Math.max(0, beforeTw - prob);
      factors.push('Trent Williams acute ankle adjustment (historically lower active rate than NIR-Rest)');
      appliedChronicDeduction = true;
    } else {
      const ded = Number((0.06 * dedScale).toFixed(3));
      prob -= ded;
      totalMedicalDeduction += ded;
      appliedChronicDeduction = true;
      factors.push(`Matches player's documented chronic history (${injuryType})`);
    }
  } else if (
    !isConcussion &&
    priorSameInjuryRecurrence &&
    sustainedInLastGame &&
    prob < 0.92 &&
    fri !== 'FP'
  ) {
    const ded = Number((0.06 * Math.min(1, Math.max(0.35, prob / 0.55))).toFixed(3));
    prob -= ded;
    totalMedicalDeduction += ded;
    appliedChronicDeduction = true;
    factors.push(`In-game aggravation / recurrence of prior-week ${injuryType} injury (-${Math.round(ded * 100)}% caution)`);
  } else if (
    !isConcussion &&
    !isPureIllness &&
    loggedVerifiedOnFieldPracticeReps &&
    !isHighCautionStructuralInjury &&
    !exitedPriorGameWithoutReturn &&
    !hasPendingSeverityOrMriUncertainty &&
    effQPlayRate >= 0.88 &&
    prob >= 0.45 &&
    prob < 0.93
  ) {
    prob += 0.04;
    factors.push('High pain-tolerance / toughness prior (+4% boost)');
  }

  // 6. Injury Biomechanics Modifier (High-caution structural joint vs soft-tissue speed risk vs pain management)
  // Proportional scaling prevents double-penalizing low-base or managed-chronic play-through rows down to 1%.
  if (
    !isConcussion &&
    !isPureIllness &&
    !isClearedWithoutDesignation &&
    isHighCautionStructuralInjury &&
    fri !== 'FP' &&
    thu !== 'FP'
  ) {
    const rawDed = appliedChronicDeduction ? 0.04 : 0.08;
    const ded = Number((rawDed * dedScale).toFixed(3));
    prob -= ded;
    totalMedicalDeduction += ded;
    factors.push(`High-caution structural joint/ligament stability profile (${injuryType})`);
  } else if (
    !isConcussion &&
    !isPureIllness &&
    !isClearedWithoutDesignation &&
    SOFT_TISSUE_KEYWORDS.some(k => injuryLower.includes(k)) &&
    fri !== 'FP' &&
    thu !== 'FP'
  ) {
    const rawDed = appliedChronicDeduction ? 0.02 : 0.05;
    const ded = Number((rawDed * dedScale).toFixed(3));
    prob -= ded;
    totalMedicalDeduction += ded;
    factors.push(`Soft-tissue re-aggravation caution (${injuryType})`);
  } else if (!isConcussion && !isPureIllness && MINOR_PAIN_TOLERANCE_KEYWORDS.some(k => injuryLower.includes(k)) && prob >= 0.50 && prob < 0.95) {
    prob += 0.04;
    factors.push(`Manageable pain-tolerance injury profile (${injuryType})`);
  }

  // Short-week turnaround & pending MRI / unclear severity caution for acute injuries
  if (
    !isConcussion &&
    !isPureIllness &&
    !isClearedWithoutDesignation &&
    isShortWeek &&
    (sustainedInLastGame || exitedPriorGameWithoutReturn) &&
    fri !== 'FP' &&
    thu !== 'FP'
  ) {
    const swDed = isHighCautionStructuralInjury ? 0.07 : 0.05;
    prob = Math.max(0.18, prob - swDed);
    totalMedicalDeduction += swDed;
    factors.push(`Short-week turnaround compresses acute ${injuryType || 'injury'} recovery window (-${Math.round(swDed * 100)}%)`);
  }
  if (
    !isClearedWithoutDesignation &&
    hasPendingSeverityOrMriUncertainty &&
    fri !== 'FP' &&
    thu !== 'FP'
  ) {
    const mriDed = 0.06;
    prob = Math.min(0.74, Math.max(0.18, prob - mriDed));
    totalMedicalDeduction += mriDed;
    factors.push('Severity unclear / awaiting MRI or further testing (-6% caution)');
  }

  // Unpracticed or estimated-walkthrough-only Questionable players must NEVER be stamped `Cleared` (>=85%)!
  const isOnlyEstimatedDay1Questionable =
    wed !== 'NONE' &&
    wedIsEstimated &&
    thu === 'NONE' &&
    fri === 'NONE' &&
    statusRaw === 'questionable' &&
    !isIrReturnQuestionable;
  if (
    ((!hasObservedPracticeThisWeek && statusRaw === 'questionable' && !isIrReturnQuestionable) ||
      isOnlyEstimatedDay1Questionable) &&
    prob > 0.84
  ) {
    prob = 0.84;
  }

  // Helper for verified next-day pre-report practice return (e.g., Wed official DNP, official Thu report pending,
  // OR Wed/Thu DNP + Friday beat sighting that player IS back at practice — never blocked by a stale provisional Est DNP!).
  const hasOnlyDnpSoFar = hasObservedPracticeThisWeek && !loggedActivePracticeReps && (wed === 'DNP' || thu === 'DNP');
  const canApplyNextDayPreReportPracticeReturn = ({ obsMs = 0, obsText = '' } = {}) => {
    const friBlocksReturn = fri !== 'NONE' && !(fri === 'DNP' && friIsEstimated);
    if (!hasOnlyDnpSoFar || friBlocksReturn || statusRaw === 'out' || statusRaw === 'doubtful') {
      return false;
    }
    const textStr = String(obsText || '');
    const koMsCheck = input.kickoffIso ? Date.parse(input.kickoffIso) : NaN;
    const d1WordRe = new RegExp(`\\b${d1Long}\\b`, 'i');
    const d2WordRe = new RegExp(`\\b${d2Long}\\b`, 'i');
    const d3WordRe = new RegExp(`\\b${d3Long}\\b`, 'i');
    const d2OrD3OrTodayRe = new RegExp(`\\b(?:${d2Long}|${d3Long}|today)\\b`, 'i');
    const d1OrD2Re = new RegExp(`\\b(?:${d1Long}|${d2Long})\\b`, 'i');
    const d3OrTodayRe = new RegExp(`\\b(?:${d3Long}|today)\\b`, 'i');
    if (wed === 'DNP' && thu === 'NONE') {
      if (d1WordRe.test(textStr) && !d2OrD3OrTodayRe.test(textStr)) {
        return false;
      }
      if (Number.isFinite(koMsCheck) && Number.isFinite(obsMs) && obsMs > 0) {
        const koSched = resolveGameKickoffDayMeta(koMsCheck);
        const obsPt = extractPtDayMeta(obsMs);
        const leadDays = getPracticeReportLeadDays(koSched.weekday);
        const day1Index = koSched.dayIndex - leadDays;
        return obsPt.dayIndex > day1Index || d2WordRe.test(textStr);
      }
      return true;
    }
    if (thu === 'DNP' && (fri === 'NONE' || (fri === 'DNP' && friIsEstimated))) {
      if (d1OrD2Re.test(textStr) && !d3OrTodayRe.test(textStr)) {
        return false;
      }
      if (Number.isFinite(koMsCheck) && Number.isFinite(obsMs) && obsMs > 0) {
        const koSched = resolveGameKickoffDayMeta(koMsCheck);
        const obsPt = extractPtDayMeta(obsMs);
        const leadDays = getPracticeReportLeadDays(koSched.weekday);
        const day2Index = koSched.dayIndex - (leadDays - 1);
        return obsPt.dayIndex > day2Index || d3WordRe.test(textStr);
      }
      return d3WordRe.test(textStr);
    }
    return false;
  };

  const computePreReportPracticeReturnTarget = () => {
    const priorAdjLocal = (effQPlayRate - 0.78) * 0.35;
    let nextOfficialLpEquiv;
    if (wed === 'DNP' && thu === 'NONE') {
      if (missedPriorGame) {
        const baseLp =
          priorWeekPracticed === true
            ? consecutiveMissedGames >= 2
              ? 0.64
              : 0.68
            : consecutiveMissedGames >= 3
              ? 0.54
              : consecutiveMissedGames === 2
                ? 0.57
                : 0.62;
        nextOfficialLpEquiv = baseLp + priorAdjLocal - totalMedicalDeduction;
      } else {
        nextOfficialLpEquiv = Math.min(0.84, effQPlayRate - 0.02) - totalMedicalDeduction;
      }
    } else {
      // Wed DNP + Thu DNP -> Friday pre-report practice return stays strictly below official DNP/DNP/LP
      if (missedPriorGame) {
        const baseFriLp =
          (priorWeekPracticed === true ? 0.50 : consecutiveMissedGames >= 2 ? 0.42 : 0.48) +
          priorAdjLocal * 0.5;
        nextOfficialLpEquiv = baseFriLp - totalMedicalDeduction;
      } else if (isPracticeSkipperOutlier || managedChronicPlayThroughStreak >= 2) {
        const baseFriLp = Math.min(
          0.84,
          0.66 + priorAdjLocal + (managedChronicPlayThroughStreak >= 2 ? 0.05 : 0)
        );
        nextOfficialLpEquiv = baseFriLp - totalMedicalDeduction;
      } else {
        nextOfficialLpEquiv = 0.56 + priorAdjLocal * 0.5 - totalMedicalDeduction;
      }
    }
    const maxPreReportCap = Math.max(prob, nextOfficialLpEquiv - 0.05);
    return Math.min(maxPreReportCap, prob + 0.24);
  };

  let appliedPreReportPracticeReturn = false;

  // 7. Trust-Weighted Corroborated News & Beat Context Refinements (Negation-Aware, Bounded Against Overreaction)
  if (newsSig) {
    const conf = newsSig.confidence;
    const srcLabel =
      newsSig.corroboratingCount >= 2
        ? `${newsSig.corroboratingCount} corroborated reports`
        : newsSig.hasCoachOrGmQuote
          ? 'coaching staff report'
          : 'beat report';

    if (newsSig.signalType === 'CLEARED_CONCUSSION_PROTOCOL') {
      prob = Math.max(prob, 0.93);
      factors.push(`Medical clearance (${srcLabel}): cleared NFL Concussion Protocol`);
    } else if (newsSig.signalType === 'UNLIKELY_THIS_WEEK' && ((fri !== 'FP' && thu !== 'FP') || newsSig.hasLateSetback)) {
      const blend = Math.min(0.86, conf * 0.94);
      prob = Math.min(prob, prob * (1 - blend) + 0.18 * blend);
      factors.push(`Coaching/beat consensus (${srcLabel}): not expected to play this week`);
    } else if (newsSig.signalType === 'TRENDING_DOWNWARD' && (fri !== 'FP' || newsSig.hasLateSetback || statusRaw === 'questionable')) {
      const downTarget = newsSig.hasLateSetback
        ? Math.min(prob, 0.22)
        : Math.max(0.26, Math.min(0.46, prob - 0.24));
      const blend = newsSig.hasLateSetback
        ? Math.min(0.90, Math.max(conf * 1.30, 0.78))
        : Math.min(0.82, Math.max(conf * 1.0, 0.44));
      prob = Math.min(prob, prob * (1 - blend) + downTarget * blend);
      factors.push(
        `Coaching/beat trend (${srcLabel}): ${newsSig.hasLateSetback ? 'late setback / downgraded outlook' : 'trending downward for game day'}`
      );
    } else if (newsSig.signalType === 'OBSERVED_DNP_PRACTICE' && !hasObservedPracticeThisWeek) {
      const dnpTarget = missedPriorGame ? 0.28 : 0.38;
      const blend = Math.min(0.88, conf * 0.92);
      prob = Math.min(prob, prob * (1 - blend) + dnpTarget * blend);
      factors.push(`Beat practice observation (${srcLabel}): did not practice today`);
    } else if (newsSig.signalType === 'UNLIKELY_WEDNESDAY_PRACTICE' && !hasObservedPracticeThisWeek) {
      const blend = Math.min(0.78, conf * 0.85);
      prob = Math.min(prob, prob * (1 - blend) + 0.24 * blend);
      factors.push(`Early-week update (${srcLabel}): unlikely to practice ${d1Long} / questionable at best`);
    } else if (newsSig.signalType === 'OBSERVED_PRACTICE_RETURN' && !hasObservedPracticeThisWeek) {
      const lpTarget = Math.max(0.64, prior.questionablePlayRate - (missedPriorGame ? 0.08 : 0.02));
      const blend = Math.min(0.88, conf * 0.92);
      prob = Math.max(prob, prob * (1 - blend) + lpTarget * blend);
      factors.push(`Beat practice observation (${srcLabel}): returned to on-field practice`);
    } else if (
      !newsSig.hasLateSetback &&
      (newsSig.signalType === 'OBSERVED_PRACTICE_RETURN' ||
        (newsSig.signalType === 'TRENDING_UPWARD' && newsSig.hasObservedPracticeReturn)) &&
      canApplyNextDayPreReportPracticeReturn({
        obsMs: newsSig.observedPracticeReturnPubMs || newsSig.latestPubMs || 0,
        obsText: newsSig.observedPracticeReturnText || newsSig.leadClause || ''
      })
    ) {
      const preTarget = computePreReportPracticeReturnTarget();
      const blend = Math.min(0.88, Math.max(0.55, conf * 0.92));
      if (preTarget > prob) {
        prob = prob * (1 - blend) + preTarget * blend;
        appliedPreReportPracticeReturn = true;
      }
      factors.push(`Beat practice observation (${srcLabel}): returned to on-field practice ahead of official report`);
    } else if (newsSig.signalType === 'EXPECTED_PRACTICE_RETURN' && !hasObservedPracticeThisWeek) {
      const returnTarget = Math.min(0.66, 0.64 + (prior.questionablePlayRate - 0.78) * 0.35);
      const blend = Math.min(0.84, conf * 0.90);
      if (returnTarget > prob) {
        prob = prob * (1 - blend) + returnTarget * blend;
      }
      factors.push(`Coaching/beat update (${srcLabel}): expected back at practice ${d1Long} (pending ${d1Short}–${d3Short} workload)`);
    } else if (newsSig.signalType === 'EXPECTED_TO_PLAY') {
      const corroboratedHighConf = conf >= 0.65 && fri !== 'DNP' && statusRaw !== 'doubtful';
      const targetCap = statusRaw === 'questionable' ? (corroboratedHighConf ? 0.88 : 0.84) : 0.88;
      const blend = Math.min(0.88, conf * 0.92);
      prob = Math.max(prob, prob * (1 - blend) + targetCap * blend);
      if (statusRaw === 'questionable' && hasAffirmativePlayOrActivationSignal(beatNote, input.currentWeek)) {
        prob = Math.max(prob, 0.78);
      }
      if (statusRaw === 'questionable') prob = Math.min(prob, corroboratedHighConf ? 0.88 : 0.84);
      factors.push(`Beat/podium consensus (${srcLabel}): on track to suit up`);
    } else if (newsSig.signalType === 'TRENDING_UPWARD' && statusRaw !== 'doubtful' && fri !== 'DNP') {
      let upTarget;
      if (hasOnlyDnpSoFar) {
        upTarget =
          wed === 'DNP' && thu === 'DNP'
            ? Math.min(0.36, prob + 0.10)
            : Math.min(missedPriorGame ? 0.44 : 0.56, prob + 0.18);
      } else if (!hasObservedPracticeThisWeek) {
        upTarget =
          missedPriorGame && priorWeekPracticed !== true
            ? Math.min(0.62, prob + 0.14)
            : Math.min(0.76, Math.max(prob + 0.14, 0.64));
      } else if (missedPriorGame && priorWeekPracticed !== true && thu !== 'FP' && fri !== 'FP') {
        upTarget = Math.min(0.76, prob + 0.10);
      } else {
        upTarget = Math.min(0.86, Math.max(prob + 0.10, prior.questionablePlayRate + 0.04));
      }
      const blend = Math.min(0.78, conf * 0.84);
      if (upTarget > prob) {
        prob = prob * (1 - blend) + upTarget * blend;
      }
      factors.push(`Coaching/beat trend (${srcLabel}): trending upward / optimistic to suit up`);
    } else if (newsSig.signalType === 'SUSTAINED_IN_GAME_INJURY' && !hasObservedPracticeThisWeek) {
      if (newsSig.isMultiWeekOrSurgery) {
        const blend = Math.min(0.88, conf * 0.94);
        prob = Math.min(prob, prob * (1 - blend) + 0.14 * blend);
        factors.push(`Post-game diagnosis (${srcLabel}): multi-week / surgical timeline`);
      } else {
        const exitCap = priorSameInjuryRecurrence ? 0.68 : newsSig.exitedWithoutReturn ? 0.74 : 0.80;
        prob = Math.min(prob, exitCap);
        if (!factors.some(f => /Exited prior game|Active in prior game/i.test(f))) {
          factors.push(`Post-game update (${srcLabel}): exited prior game with ${injuryType || 'injury'}`);
        }
      }
    } else if (newsSig.signalType === 'DAY_TO_DAY' && !hasObservedPracticeThisWeek) {
      prob = Math.min(0.82, Math.max(prob, 0.70 + (prior.questionablePlayRate - 0.78) * 0.55));
      factors.push(`Coaching update (${srcLabel}): considered day-to-day ahead of ${d1Long} practice`);
    }
  } else if (hasNegativePlayConsensusSignal(beatNote)) {
    prob = Math.min(prob, 0.20);
    factors.push('Beat consensus: unlikely / not expected to suit up');
  } else if (hasTrendingDownwardSignal(beatNote) && (fri !== 'FP' || /\b(?:setback|re-?aggravat|downgraded|added to)\b/i.test(beatNote))) {
    prob = Math.min(prob, Math.max(0.28, prob - 0.18));
    factors.push('Beat trend: trending downward / setback caution ahead of game');
  } else if (!hasObservedPracticeThisWeek && hasNegativePracticeExpectationSignal(beatNote)) {
    prob = Math.min(prob, 0.30);
    factors.push(`Early-week beat note: unlikely to practice ${d1Long} / questionable at best`);
  } else if (
    beatNote.includes('questionable at best') ||
    (!hasObservedPracticeThisWeek &&
      /\b(hasn't been able to practice|has not been able to practice|yet to return to practice)\b/i.test(beatNote))
  ) {
    prob = Math.min(prob, 0.48);
    factors.push('Has not yet returned to practice following multi-week injury absence');
  } else if (!hasObservedPracticeThisWeek && hasExpectedPracticeReturnSignal(beatNote, input.currentWeek)) {
    prob = Math.max(prob, Math.min(0.62, prob + 0.16));
    factors.push(`Coaching/beat note: expected back at practice ${d1Long} (pending ${d1Short}–${d3Short} workload)`);
  } else if (beatNote.includes('game-time decision') || beatNote.includes('50-50')) {
    prob = Math.max(0.42, Math.min(0.64, prob));
    factors.push('Coaching/beat note: true pre-game warmup decision');
  } else if (hasAffirmativePlayOrActivationSignal(beatNote, input.currentWeek)) {
    prob = statusRaw === 'questionable' ? Math.min(0.84, Math.max(prob, 0.78)) : Math.max(prob, 0.84);
    factors.push('Beat/podium consensus: on track to suit up');
  } else if (
    hasObservedPracticeReturnSignal(beatNote) &&
    canApplyNextDayPreReportPracticeReturn({
      obsMs: parseFlexibleIsoMs(input.blurbDateIso) || 0,
      obsText: beatNote
    })
  ) {
    const preTarget = computePreReportPracticeReturnTarget();
    const blend = 0.74;
    if (preTarget > prob) {
      prob = prob * (1 - blend) + preTarget * blend;
      appliedPreReportPracticeReturn = true;
    }
    factors.push('Beat practice observation: returned to on-field practice ahead of official report');
  } else if (hasTrendingUpwardSignal(beatNote, input.currentWeek) && statusRaw !== 'doubtful' && fri !== 'DNP') {
    const cap = hasOnlyDnpSoFar
      ? missedPriorGame
        ? 0.42
        : 0.54
      : !hasObservedPracticeThisWeek
        ? missedPriorGame && priorWeekPracticed !== true
          ? 0.60
          : 0.72
        : missedPriorGame && priorWeekPracticed !== true && thu !== 'FP' && fri !== 'FP'
          ? 0.74
          : 0.85;
    prob = Math.max(prob, Math.min(cap, prob + 0.08));
    factors.push('Coaching/beat trend: trending upward / making progress ahead of game');
  }

  // Status-vs-Badge Coherence Guard:
  // An officially Questionable active player WITHOUT a concussion Fri DNP, mid-week downgrade setback,
  // acute full-week soft-tissue zero-practice (DNP/DNP/DNP for non-outlier), or corroborated negative beat ruling
  // must NEVER underflow into the <20% "Doubtful" band — and even acute full-week soft-tissue Q never crushes to 1%!
  const hasNegativeBeatConsensusForCoherence = Boolean(
    hasNegativePlayConsensusSignal(beatNote) ||
      (newsSig &&
        (newsSig.signalType === 'UNLIKELY_THIS_WEEK' ||
          newsSig.signalType === 'RULED_OUT_WEEK' ||
          (newsSig.signalType === 'TRENDING_DOWNWARD' && newsSig.hasLateSetback) ||
          (newsSig.signalType === 'SUSTAINED_IN_GAME_INJURY' && newsSig.isMultiWeekOrSurgery)))
  );
  const isAcuteFullWeekSoftTissueDnp =
    wed === 'DNP' &&
    thu === 'DNP' &&
    fri === 'DNP' &&
    !friIsEstimated &&
    !isPracticeSkipperOutlier &&
    managedChronicPlayThroughStreak < 2 &&
    SOFT_TISSUE_KEYWORDS.some(k => injuryLower.includes(k));
  if (
    statusRaw === 'questionable' &&
    !isConcussion &&
    !hasMidweekSetbackToFriDnp &&
    !hasNegativeBeatConsensusForCoherence &&
    !isAcuteFullWeekSoftTissueDnp &&
    prob < 0.20
  ) {
    prob = 0.20;
  } else if (statusRaw === 'questionable' && isAcuteFullWeekSoftTissueDnp && prob < 0.12) {
    prob = 0.12;
  }

  const pct = Math.max(1, Math.min(99, Math.round(prob * 100)));
  let tier = 'QUESTIONABLE';
  if (pct >= 85) tier = 'LIKELY';
  else if (pct >= 50) tier = 'FIFTY_FIFTY';
  else if (pct >= 20) tier = 'UNLIKELY';
  else tier = 'DOUBTFUL';

  return {
    probabilityPct: pct,
    tier,
    badgeLabel: `${pct}% • ${formatPlayTierLabel(tier)}`,
    priorUsed: prior,
    factors,
    appliedPreReportPracticeReturn
  };
}

export function formatPlayTierLabel(tier) {
  switch (tier) {
    case 'ACTIVE':
      return 'Full Go';
    case 'LIKELY':
      return 'Cleared';
    case 'FIFTY_FIFTY':
      return 'GTD';
    case 'UNLIKELY':
      return 'Long Shot';
    case 'DOUBTFUL':
      return 'Doubtful';
    case 'OUT':
      return 'Out';
    default:
      return 'GTD';
  }
}

/**
 * Stable week/opponent-scoped snapshot key for an opposing team injury-report row.
 * Namespacing by `oppAbbr` ensures prior-week opponent snapshots never collide with the current opponent.
 */
export function canonicalOpponentHealthSnapshotKey(row = {}, oppAbbr = '') {
  const abbr = String(oppAbbr || 'OPP')
    .trim()
    .toUpperCase();
  const rawId = String(
    row?.id ||
      row?.playerId ||
      (String(row?.espnUrl || '').match(/\/id\/(\d+)/)?.[1] || '')
  ).trim();
  if (rawId) return `${abbr}:${rawId}`;
  const nameKey = canonicalInjuryPlayerKey(row?.name || '');
  return nameKey ? `${abbr}:${nameKey}` : '';
}

/**
 * Returns true when an active player was NOT on Wednesday's injury report (healthy 99% baseline)
 * and was newly added on Thursday (`-/LP/-`, `-/DNP/-`) or Friday (`-/-/LP`, `-/-/DNP`).
 * Strictly excludes IR 21-day window openings, players who missed the prior game, and NIR/Vet Rest.
 */
export function isMidWeekHealthyAdditionRow(row = {}) {
  if (!row || !row.name) return false;
  if (/in \(active\)|out \(inactive\)/i.test(String(row.playBadgeLabel || ''))) return false;
  if (
    row.rosterBucket === 'ir' ||
    row.rosterBucket === 'suspended' ||
    Boolean(row.isIrReturnWindow) ||
    Boolean(row.isPracticeWindowOpen) ||
    Boolean(row.isIrReturnQuestionable) ||
    Boolean(row.missedPriorGame)
  ) {
    return false;
  }
  if (isRestOrPersonalInjuryLabel(row.injuryType || '')) return false;
  const w = String(row.wed ?? '').trim();
  const t = String(row.thu ?? '').trim();
  const f = String(row.fri ?? '').trim();
  const hasWed = Boolean(w) && w !== '-' && w !== '—';
  const hasThu = Boolean(t) && t !== '-' && t !== '—';
  const hasFri = Boolean(f) && f !== '-' && f !== '—';
  if (hasWed) return false;
  if (hasThu && !hasFri && !/^vet\s*rest$|^rest$/i.test(t)) return true;
  if (!hasThu && hasFri && !/^vet\s*rest$|^rest$/i.test(f)) return true;
  return false;
}

/**
 * Deterministically computes the prior practice day's play probability for an opposing team injury-report row
 * so multi-day upgrades/downgrades (e.g. FP->LP, LP->FP, DNP->LP), mid-week healthy additions (-/LP/- vs 99%),
 * and pre-report return lifts display exact trajectory + % delta chips immediately on first load (parity with 49ers Health).
 */
export function computeOpponentPriorDayPlayProbability(
  oppRow = {},
  { currentWeek = null, kickoffIso = '', nowMs = Date.now(), rosterPlayerNames = [] } = {}
) {
  if (!oppRow || !oppRow.name) return null;
  if (/in \(active\)|out \(inactive\)/i.test(String(oppRow.playBadgeLabel || ''))) return null;
  const w = oppRow.wed && oppRow.wed !== '-' && oppRow.wed !== '—' ? oppRow.wed : '-';
  const t = oppRow.thu && oppRow.thu !== '-' && oppRow.thu !== '—' ? oppRow.thu : '-';
  const f = oppRow.fri && oppRow.fri !== '-' && oppRow.fri !== '—' ? oppRow.fri : '-';
  const filledCount = [w, t, f].filter(v => v !== '-').length;
  if (filledCount === 1 && isMidWeekHealthyAdditionRow(oppRow)) {
    return 99;
  }
  const isSingleDayPreReportReturn = filledCount === 1 && Boolean(oppRow.hasPreReportPracticeReturn);
  if (filledCount < 2 && !isSingleDayPreReportReturn) return null;

  const prevW = w;
  const prevT = isSingleDayPreReportReturn ? t : f !== '-' ? t : '-';
  const prevF = '-';
  const hadPriorRestriction =
    /^(?:dnp|lp|limited|did not)/i.test(prevW) || /^(?:dnp|lp|limited|did not)/i.test(prevT);
  const rawSt = String(oppRow.gameStatus || '');
  const cleanSt =
    rawSt === 'No Designation (Cleared)'
      ? 'Active'
      : rawSt === 'IR Return Window (Q)'
        ? 'Questionable'
        : rawSt || 'Questionable';
  const priorStatus = oppRow.isIrReturnQuestionable
    ? 'Questionable'
    : hadPriorRestriction && /^(?:active|no designation|cleared|out|doubtful)/i.test(cleanSt)
      ? 'Questionable'
      : cleanSt;

  const priorCalc = computePlayerPlayProbability({
    name: oppRow.name,
    position: oppRow.position || 'ATH',
    snapPct: oppRow.snapPct ?? null,
    gameStatus: priorStatus,
    rosterBucket: oppRow.isIrReturnQuestionable ? 'ir' : 'active',
    isIrReturnQuestionable: Boolean(oppRow.isIrReturnQuestionable),
    injuryType: oppRow.injuryType || '',
    wed: prevW,
    thu: prevT,
    fri: prevF,
    beatNote: '',
    kickoffIso,
    nowMs,
    currentWeek,
    rosterPlayerNames
  });
  return Number.isFinite(priorCalc?.probabilityPct) ? priorCalc.probabilityPct : null;
}

/**
 * Computes the earliest eligible NFL return week from Injured Reserve (IR) / PUP.
 * Crucial NFL Rule: A player placed on IR with a designation to return must miss a minimum
 * of FOUR (4) GAMES — Bye weeks do NOT count toward the 4-game requirement!
 *
 * @param {number} placedBeforeWeek - First NFL week missed on IR (e.g., placed ahead of Week 5 -> 5)
 * @param {number} teamByeWeek - Team's Bye Week (e.g., 8 for 2026 49ers)
 * @param {number} [estimatedRecoveryGames=4] - Sports-medicine estimated games needed
 */
export function calculateIrReturnTimeline(placedBeforeWeek, teamByeWeek = 8, estimatedRecoveryGames = 4) {
  const startWeek = Math.max(1, Number(placedBeforeWeek || 1));
  let gamesMissed = 0;
  let wk = startWeek;
  const missedWeeks = [];

  while (gamesMissed < 4 && wk <= 22) {
    if (wk !== teamByeWeek) {
      gamesMissed += 1;
      missedWeeks.push(wk);
    }
    wk += 1;
  }
  if (wk === teamByeWeek) wk += 1;
  const earliestEligibleWeek = wk;

  let recGames = 0;
  let projWk = startWeek;
  const needed = Math.max(4, Number(estimatedRecoveryGames || 4));
  while (recGames < needed && projWk <= 22) {
    if (projWk !== teamByeWeek) {
      recGames += 1;
    }
    projWk += 1;
  }
  if (projWk === teamByeWeek) projWk += 1;

  return {
    placedBeforeWeek: startWeek,
    missedGameWeeks: missedWeeks,
    earliestEligibleWeek,
    projectedReturnWeek: projWk,
    byeWeekExcluded: startWeek <= teamByeWeek && projWk > teamByeWeek
  };
}

/**
 * Safely parses YYYY-MM-DD or full ISO-8601 timestamps (including +00:00 offsets) into epoch ms.
 * Prevents the `NaN` bug caused by blindly appending `T12:00:00Z` to full ISO timestamps.
 */
export function parseFlexibleIsoMs(rawIso) {
  if (!rawIso) return null;
  const s = String(rawIso).trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const ms = Date.parse(`${s}T12:00:00Z`);
    return Number.isNaN(ms) ? null : ms;
  }
  const ms = Date.parse(s);
  return Number.isNaN(ms) ? null : ms;
}

/**
 * Builds an 18-week NFL calendar lookup (interpolating any missing Bye week Sunday) from schedule events.
 */
function buildNormalizedNflWeekTimeline(scheduleEvents = []) {
  const byWeek = new Map();
  for (const ev of scheduleEvents || []) {
    const wk = Number(ev?.week?.number ?? ev?.week ?? 0);
    const ms = parseFlexibleIsoMs(ev?.date || ev?.dateIso);
    if (wk >= 1 && wk <= 18 && ms !== null && !byWeek.has(wk)) {
      byWeek.set(wk, ms);
    }
  }
  if (byWeek.size === 0) return [];

  // Propagate forward and backward at +7d/-7d cadence so single Bye weeks and multi-week gaps are both filled
  for (let w = 2; w <= 18; w++) {
    if (!byWeek.has(w) && byWeek.has(w - 1)) {
      byWeek.set(w, byWeek.get(w - 1) + 7 * 86_400_000);
    }
  }
  for (let w = 17; w >= 1; w--) {
    if (!byWeek.has(w) && byWeek.has(w + 1)) {
      byWeek.set(w, byWeek.get(w + 1) - 7 * 86_400_000);
    }
  }

  return [...byWeek.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([week, ms]) => ({ week, ms }));
}

/**
 * Resolves the first NFL regular-season week missed (`placedBeforeWeek`, 1..18)
 * from an official transaction or injury placement date.
 */
export function resolvePlacedBeforeWeekFromDate(placedDateIso, scheduleEvents = [], fallbackWeek = 1) {
  const placedMs = parseFlexibleIsoMs(placedDateIso);
  const timeline = buildNormalizedNflWeekTimeline(scheduleEvents);
  if (placedMs === null || timeline.length === 0) {
    return Math.max(1, Math.min(18, Number(fallbackWeek) || 1));
  }

  // Allow up to 12h grace so game-day/Saturday placements resolve to that week's game
  for (const item of timeline) {
    if (placedMs <= item.ms + 12 * 3_600_000) {
      return item.week;
    }
  }
  return timeline[timeline.length - 1].week;
}

const SEASON_ENDING_PROSE_REGEX =
  /\b(out for (?:the )?(?:\d{4} )?season|miss the entire|done for the (?:year|season)|for the rest of the (?:year|season)|season-ending|without a designation to return|spend the entire (?:\d{4} )?season|stay on (?:the (?:team's )?)?(?:ir|injured reserve) (?:list )?for the (?:year|season)|placed on season-ending|ending (?:his|their) (?:\d{4} )?(?:rookie )?season)\b/i;

const STRUCTURAL_SEASON_ENDER_INJURY_RE =
  /\b(?:suffer(?:ed|s|ing)?|sustain(?:ed|s|ing)?|diagnosed\s+with|confirmed|has\s+a|with\s+a|from\s+a)?\s*(?:torn\s+(?:acl|achilles|patellar\s+tendon|pectoral(?:\s+muscle)?)|ruptured\s+(?:achilles|patellar\s+tendon)|acl\s+tear|achilles\s+(?:tear|rupture))\b/i;
const NEGATED_OR_RECOVERED_STRUCTURAL_RE =
  /\b(?:not\s+(?:a\s+|an\s+)?(?:torn|ruptured)|avoid(?:ed|s|ing)?\s+(?:a\s+|an\s+|any\s+)?(?:torn|ruptured|acl|achilles|patellar|pectoral)|ruled\s+out\s+(?:a\s+|an\s+|any\s+)?(?:torn|ruptured|acl|achilles|patellar|pectoral)|negative\s+for\s+(?:a\s+|an\s+|any\s+)?(?:torn|ruptured|acl|achilles|patellar|pectoral)|no\s+(?:acl|achilles|ligament|structural)\s+(?:tear|rupture|damage)|intact|return(?:ed|ing)?\s+from|recover(?:ed|ing|y)?\s+from|rehab(?:bing|bed)?\s+from|back\s+from|last\s+(?:year|season)|202[0-5])\b/i;

/**
 * Determines whether an IR/Reserve record is season-ending using 3 deterministic NFL/CBA signals:
 *  1. Verified medical/beat/transaction prose ("out for the season", "season-ending", "without a designation to return", etc.)
 *  2. ESPN post-Super-Bowl returnDate sentinel (`>= Feb 1` of `seasonYear + 1`, e.g. `2027-02-15`)
 *  3. NFL CBA Preseason IR rule: placed/reverted to IR between May 1 and Aug 24 (prior to final 53-man cutdowns)
 *     without an active return designation (`IR-R` / `PUP-R` / 21-day window) or CBS expected return week.
 */
export function isSeasonEndingIrRecord({
  playerName = '',
  statusRaw = '',
  fantasyStatusAbbr = '',
  returnDateIso = null,
  placedDateIso = null,
  beatNote = '',
  txNote = '',
  cbsStatusText = '',
  isDesignatedToReturnOpen = false,
  seasonYear = 2026
} = {}) {
  if (isDesignatedToReturnOpen) return false;
  const stLower = String(statusRaw || '').toLowerCase();
  const combinedProse = stripForeignTeammateSeasonEndingClauses(`${beatNote || ''} ${txNote || ''}`, playerName);
  if (
    stLower.includes('left squad') ||
    stLower.includes('roster exemption') ||
    stLower.includes('suspended') ||
    String(fantasyStatusAbbr || '').toUpperCase() === 'RESERVE-EX' ||
    /looking to get reinstated|two-week (?:unpaid )?roster exemption|granted a [a-z0-9 -]*roster exemption/i.test(combinedProse)
  ) {
    return false;
  }

  if (hasAffirmativeSeasonEndingPhrase(combinedProse, SEASON_ENDING_PROSE_REGEX)) {
    return true;
  }

  // Evaluate structural season-enders sentence-by-sentence so a historical recovery sentence
  // ("After returning from a 2025 MCL sprain, he suffered a torn ACL Sunday") does NOT suppress a new tear,
  // while a negated sentence ("MRI confirmed he avoided an ACL tear") IS properly suppressed.
  const proseSentences = stripInitialAndHonorificDots(combinedProse)
    .split(/(?:(?<![0-9])[.!?]+(?=\s|$)|\n+|;)/)
    .map(s => s.trim())
    .filter(Boolean);
  const hasAffirmativeStructuralTear = proseSentences.some(
    sent =>
      STRUCTURAL_SEASON_ENDER_INJURY_RE.test(sent) &&
      !NEGATED_OR_RECOVERED_STRUCTURAL_RE.test(sent)
  );
  if (
    hasAffirmativeStructuralTear &&
    !/expected\s+return/i.test(cbsStatusText || '') &&
    String(fantasyStatusAbbr || '').toUpperCase() !== 'IR-R'
  ) {
    return true;
  }

  const returnMs = parseFlexibleIsoMs(returnDateIso);
  const postSeasonSentinelMs = Date.UTC(Number(seasonYear) + 1, 1, 1); // Feb 1 of next calendar year
  if (returnMs !== null && returnMs >= postSeasonSentinelMs) {
    return true;
  }

  const placedMs = parseFlexibleIsoMs(placedDateIso);
  const preseasonStartMs = Date.UTC(Number(seasonYear), 4, 1); // May 1
  const preCutdownCutoffMs = Date.UTC(Number(seasonYear), 7, 24, 23, 59, 59); // Aug 24 (pre-cutdown)
  const abbrUpper = String(fantasyStatusAbbr || '').toUpperCase();
  const hasReturnTag = abbrUpper === 'IR-R' || abbrUpper === 'PUP-R' || /expected return/i.test(cbsStatusText || '');

  if (
    placedMs !== null &&
    placedMs >= preseasonStartMs &&
    placedMs <= preCutdownCutoffMs &&
    !hasReturnTag &&
    !stLower.includes('physically unable') &&
    abbrUpper !== 'PUP'
  ) {
    return true;
  }

  return false;
}

/**
 * Classifies an IR / PUP / Reserve player's return eligibility, 4-game CBA minimum timeline,
 * projected return label, and grounded factual note — with ZERO synthetic modulo math or fake rehab notes.
 */
export function classifyIrAndReserveTimeline({
  playerName = '',
  rosterPlayerNames = [],
  nowMs = null,
  statusRaw = 'Injured Reserve',
  fantasyStatusAbbr = '',
  injuryType = 'Undisclosed',
  injuryDetail = '',
  returnDateIso = null,
  placedDateIso = null,
  txPlacedDateIso = null,
  designatedDateIso = null,
  beatNote = '',
  txNote = '',
  cbsStatusText = '',
  isDesignatedToReturnOpen = false,
  isActivated = false,
  currentWeek = 1,
  byeWeek = 8,
  seasonYear = 2026,
  scheduleEvents = [],
  corroboratedNewsSignal = null
} = {}) {
  const cleanInj = String(injuryType || 'Undisclosed').trim() || 'Undisclosed';
  const cleanDetail = String(injuryDetail || '').trim();
  const fullInjuryType =
    cleanDetail &&
    !cleanInj.toLowerCase().includes(cleanDetail.toLowerCase()) &&
    !/^(unspecified|undisclosed|not\s*specified|none)$/i.test(cleanDetail)
      ? `${cleanInj} (${cleanDetail})`
      : cleanInj;

  const stLower = String(statusRaw || '').toLowerCase();
  const combinedNote = String(beatNote || '').trim();
  const abbrUpper = String(fantasyStatusAbbr || '').toUpperCase();

  // 1. Reserve / Roster Exemption, Reserve / Left Squad, or Reserve / Suspended
  const isRosterExemption =
    abbrUpper === 'RESERVE-EX' ||
    stLower.includes('roster exemption') ||
    /\b(?:granted a [a-z0-9 -]*roster exemption|two-week (?:unpaid )?roster exemption)\b/i.test(combinedNote);
  const isLeftSquad =
    !isRosterExemption &&
    (stLower.includes('left squad') || /looking to get reinstated/i.test(combinedNote));
  const isSuspended = stLower.includes('suspended') || abbrUpper === 'SUSP';

  if (isRosterExemption || isLeftSquad || isSuspended) {
    const expMatch = isRosterExemption
      ? combinedNote.match(
          /\b(?:until|expires?\s+(?:monday,?\s*|tuesday,?\s*)?)((?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z.]*\s+\d{1,2})\b/i
        )
      : null;
    const expShort = expMatch ? expMatch[1].replace(/\./g, '') : '';

    return {
      status: isRosterExemption
        ? 'Reserve / Roster Exemption'
        : isLeftSquad
          ? 'Reserve / Left Squad'
          : 'Reserve / Suspended',
      injuryType: isRosterExemption
        ? 'Roster Exemption'
        : isLeftSquad
          ? 'Reserve / Left Squad'
          : 'Suspension',
      isSeasonEnding: false,
      isPracticeWindowOpen: false,
      isPracticeWindowExpected: false,
      placedBeforeWeek: 1,
      earliestEligibleWeek: null,
      missedGameWeeks: [],
      projectedReturnWeek: isRosterExemption
        ? expShort
          ? `Exemption Thru ${expShort}`
          : '2-Wk Roster Exemption'
        : isLeftSquad
          ? 'Reinstatement Pending'
          : 'Suspension Window',
      byeWeekNote: isRosterExemption
        ? 'Two-week NFL roster exemption following reinstatement'
        : isLeftSquad
          ? 'Reserve/Left Squad — requires formal NFL & club reinstatement'
          : 'Reserve/Suspended — ineligible until league reinstatement',
      beatNote:
        combinedNote ||
        (isRosterExemption
          ? 'Reinstated under a two-week NFL roster exemption; does not count against the 53-man active roster.'
          : isLeftSquad
            ? 'On Reserve/Left Squad list; requires formal club and league reinstatement before returning to active roster.'
            : 'On Reserve/Suspended list.')
    };
  }

  // 2. Season-Ending IR Check (including expired 21-day CBA activation window >= 21.5 days without activation)
  const effectivePlacedIso = txPlacedDateIso || placedDateIso;
  const designatedMs = parseFlexibleIsoMs(designatedDateIso);
  const timelineForRef = buildNormalizedNflWeekTimeline(scheduleEvents);
  const currentWeekRefEv = timelineForRef.find(item => item.week === Number(currentWeek)) || null;
  const effectiveExpiryRefMs =
    nowMs != null && Number.isFinite(Number(nowMs))
      ? Number(nowMs)
      : currentWeekRefEv?.ms != null
        ? currentWeekRefEv.ms
        : Date.now();
  const is21DayWindowExpired = Boolean(
    isDesignatedToReturnOpen &&
      !isActivated &&
      designatedMs !== null &&
      Number.isFinite(effectiveExpiryRefMs) &&
      (effectiveExpiryRefMs - designatedMs) / 86_400_000 >= 21.5
  );
  const seasonEnding =
    is21DayWindowExpired ||
    isSeasonEndingIrRecord({
      playerName,
      statusRaw,
      fantasyStatusAbbr,
      returnDateIso,
      placedDateIso: effectivePlacedIso,
      beatNote: combinedNote,
      txNote,
      cbsStatusText,
      isDesignatedToReturnOpen: Boolean(isDesignatedToReturnOpen && !is21DayWindowExpired),
      seasonYear
    });

  const timeline = buildNormalizedNflWeekTimeline(scheduleEvents);
  const cbsWkMatch = String(cbsStatusText || '').match(/Expected Return\s*-\s*Week\s*(\d{1,2})/i);
  const cbsWeek = cbsWkMatch ? Number(cbsWkMatch[1]) : null;

  // Resolve `placedBeforeWeek` without letting a late-season blurb timestamp masquerade as IR placement date
  let placedBeforeWeek = 1;
  if (txPlacedDateIso) {
    placedBeforeWeek = resolvePlacedBeforeWeekFromDate(txPlacedDateIso, scheduleEvents, currentWeek);
  } else if (/opened the (?:regular )?season on (?:injured reserve|ir\b|pup\b|the pup list)/i.test(combinedNote)) {
    placedBeforeWeek = 1;
  } else if (placedDateIso) {
    placedBeforeWeek = resolvePlacedBeforeWeekFromDate(placedDateIso, scheduleEvents, currentWeek);
    // CBA invariant: if 21-day return window was opened ahead of `desigWk`, player MUST have missed >=4 games prior to `desigWk`
    if (isDesignatedToReturnOpen) {
      const desigWk = designatedDateIso
        ? resolvePlacedBeforeWeekFromDate(designatedDateIso, scheduleEvents, currentWeek)
        : Number(currentWeek) || 1;
      while (
        placedBeforeWeek > 1 &&
        calculateIrReturnTimeline(placedBeforeWeek, byeWeek, 4).earliestEligibleWeek > desigWk
      ) {
        placedBeforeWeek -= 1;
      }
    } else if (
      (cbsWeek !== null &&
        (!/placed .* on (?:injured reserve|ir\b)/i.test(combinedNote) ||
          /\b(?:placed on (?:injured reserve|ir\b) in (?:early |mid-|late )?(?:august|september|october)|nearing his return|practice window)\b/i.test(
            combinedNote
          ))) ||
      /\b(?:placed on (?:injured reserve|ir\b) in (?:early |mid-|late )?(?:august|september|october)|nearing his return|plan(?:s|ning)? to open\b[^.]{0,45}\bpractice window)\b/i.test(
        combinedNote
      )
    ) {
      const anchorWk = cbsWeek !== null ? cbsWeek : Number(currentWeek) || 1;
      // Blurb date is a mid-rehab status update rather than original IR placement date
      while (
        placedBeforeWeek > 1 &&
        calculateIrReturnTimeline(placedBeforeWeek, byeWeek, 4).earliestEligibleWeek > anchorWk
      ) {
        placedBeforeWeek -= 1;
      }
    }
  }

  // Resolve authentic `irPlacedDateIso` (never letting a later rehab/practice-window blurb masquerade as IR placement date!)
  const resolvedAuthenticIrPlacedDateIso = (() => {
    if (txPlacedDateIso) return txPlacedDateIso;
    if (!placedDateIso || placedBeforeWeek <= 1) return null;
    if (isDesignatedToReturnOpen) return null;
    if (
      /\b(?:placed on (?:injured reserve|ir\b) in (?:early |mid-|late )?(?:august|september|october)|nearing his return|practice window|making progress|rehabbing)\b/i.test(
        combinedNote
      )
    ) {
      return null;
    }
    const rawDateWk = resolvePlacedBeforeWeekFromDate(placedDateIso, scheduleEvents, currentWeek);
    if (rawDateWk !== placedBeforeWeek) return null;
    if (
      hasPlacedOnIrSignal(combinedNote, { currentWeek, playerName, rosterPlayerNames }) ||
      placedBeforeWeek >= Math.max(2, Number(currentWeek || 1) - 1)
    ) {
      return placedDateIso;
    }
    return null;
  })();

  if (seasonEnding) {
    let factualNote = combinedNote;
    if (!factualNote) {
      const placedMs = parseFlexibleIsoMs(effectivePlacedIso);
      const placedFmt = placedMs
        ? new Date(placedMs).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            timeZone: 'America/Los_Angeles'
          })
        : `${seasonYear} preseason`;
      factualNote = `Placed on Injured Reserve (${fullInjuryType}) on ${placedFmt}; ineligible to return in ${seasonYear} under NFL CBA rules.`;
    }
    return {
      status: 'Season-Ending IR',
      injuryType: fullInjuryType,
      isSeasonEnding: true,
      isPracticeWindowOpen: false,
      isPracticeWindowExpected: false,
      placedBeforeWeek,
      irPlacedDateIso: resolvedAuthenticIrPlacedDateIso,
      earliestEligibleWeek: null,
      missedGameWeeks: [],
      projectedReturnWeek: is21DayWindowExpired ? 'Out for Season (21d Expired)' : 'Out for Season',
      byeWeekNote: is21DayWindowExpired
        ? `21-day IR activation window expired without 53-man activation — season-ending under NFL CBA`
        : `Season-ending IR — ineligible to return in ${seasonYear}`,
      beatNote: factualNote
    };
  }

  // 3. Return-Eligible IR / Reserve-PUP Calculation
  const isPup =
    abbrUpper === 'PUP-R' ||
    abbrUpper === 'PUP' ||
    stLower.includes('physically unable') ||
    stLower === 'reserve / pup';

  const statusLabel = isPup
    ? 'Reserve / PUP'
    : isDesignatedToReturnOpen && !isActivated
      ? 'IR — 21-Day Window Open'
      : abbrUpper === 'IR-R'
        ? 'Injured Reserve (Designated)'
        : 'Injured Reserve';

  const irCalc = calculateIrReturnTimeline(placedBeforeWeek, byeWeek, 4);
  const earliestWk = irCalc.earliestEligibleWeek;

  let espnWeek = null;
  let espnDateShort = '';
  const returnMs = parseFlexibleIsoMs(returnDateIso);
  if (returnMs !== null && timeline.length > 0) {
    const matchedEv =
      timeline.find(item => item.ms >= returnMs - 36 * 3_600_000) || null;
    if (matchedEv) {
      espnWeek = matchedEv.week;
      espnDateShort = new Date(matchedEv.ms).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'America/Los_Angeles'
      });
    }
  }

  const formatTargetWeek = wkNum => {
    const ev = timeline.find(item => item.week === wkNum);
    const dtLabel = ev
      ? new Date(ev.ms).toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          timeZone: 'America/Los_Angeles'
        })
      : '';
    return dtLabel ? `Est. Week ${wkNum} (${dtLabel})` : `Est. Week ${wkNum}`;
  };

  let projectedReturnWeek = '';
  let isPracticeWindowExpected = false;
  const curWk = Number(currentWeek) || 1;
  const rawEstWeek = Math.max(cbsWeek || 0, espnWeek || 0);
  const explicitWindowNotOpening =
    hasWindowDefinitelyNotOpeningSignal(combinedNote) ||
    Boolean(corroboratedNewsSignal?.hasWindowNotOpeningSignal) ||
    corroboratedNewsSignal?.signalType === 'WINDOW_NOT_OPENING_THIS_WEEK';
  const effectiveOpenWindow = Boolean(isDesignatedToReturnOpen) && !/\bnot\s+(?:yet\s+)?ready\s+to\s+return\s+to\s+practice\b/i.test(combinedNote);
  const hasCrediblePracticeReturnNews =
    !explicitWindowNotOpening &&
    Boolean(corroboratedNewsSignal?.hasSignal) &&
    (corroboratedNewsSignal.signalType === 'EXPECTED_PRACTICE_RETURN' ||
      corroboratedNewsSignal.signalType === 'EXPECTED_TO_PLAY') &&
    corroboratedNewsSignal.confidence >= 0.55 &&
    earliestWk <= curWk + 1;

  const finalStatusLabel =
    isPup
      ? 'Reserve / PUP'
      : effectiveOpenWindow && !isActivated
        ? 'IR — 21-Day Window Open'
        : abbrUpper === 'IR-R'
          ? 'Injured Reserve (Designated)'
          : 'Injured Reserve';

  if (effectiveOpenWindow) {
    // 21-day practice window IS open; ignore "wasn't activated Saturday" notes written before the completed prior week's game
    const lastPlayedEv = [...timeline].reverse().find(item => item.week < curWk);
    const blurbMs = parseFlexibleIsoMs(placedDateIso);
    const blurbPredatesCurrentWeek = Boolean(lastPlayedEv && blurbMs !== null && blurbMs < lastPlayedEv.ms);
    const ruledOutCurrentWeek =
      (!blurbPredatesCurrentWeek && hasDefiniteIrNonActivationOrWindowClosedSignal(combinedNote)) ||
      (cbsWeek !== null && cbsWeek > curWk);
    const minOpenWk = ruledOutCurrentWeek ? Math.max(curWk + 1, earliestWk) : Math.max(curWk, earliestWk);
    const targetWk = Math.max(minOpenWk, rawEstWeek);
    if (targetWk === byeWeek) {
      projectedReturnWeek = formatTargetWeek(targetWk + 1);
    } else if (targetWk === curWk && !ruledOutCurrentWeek) {
      projectedReturnWeek = espnDateShort
        ? `Week ${curWk} Activation Window (${espnDateShort})`
        : `Week ${curWk} Activation Window`;
    } else {
      projectedReturnWeek = formatTargetWeek(targetWk);
    }
  } else if (hasCrediblePracticeReturnNews) {
    // Corroborated coaching/Tier-1 beat report expects player's 21-day practice window to open this week:
    // Empirical NFL/49ers IR ramp-up spans 1–2 weeks from window opening (Week N–N+1), never overpromising instant activation.
    isPracticeWindowExpected = true;
    let winWk1 = Math.max(curWk, earliestWk);
    if (winWk1 === byeWeek) winWk1 += 1;
    let winWk2 = winWk1 + 1;
    if (winWk2 === byeWeek) winWk2 += 1;
    projectedReturnWeek =
      winWk1 < 18 && winWk2 <= 18
        ? `Est. Week ${winWk1}–${winWk2} (Window Expected)`
        : `Est. Week ${Math.min(18, winWk1)} (Window Expected)`;
  } else if (rawEstWeek > curWk) {
    // Concrete future week beyond currentWeek (e.g., Stribling Wk 13, Kirk Wk 13, Okuayinonu Wk 15)
    let targetWk = Math.max(rawEstWeek, earliestWk);
    if (targetWk === byeWeek) targetWk += 1;
    projectedReturnWeek = formatTargetWeek(targetWk);
  } else if (earliestWk > curWk) {
    // Recently placed on IR; 4-game minimum extends past currentWeek
    projectedReturnWeek = formatTargetWeek(earliestWk);
  } else {
    // ESPN rolling current-week trap: 4-game minimum has elapsed, but 21-day practice window has NOT been opened
    projectedReturnWeek = 'TBD (21d Window Not Open)';
  }

  const byeWeekNote = irCalc.byeWeekExcluded
    ? `Week ${byeWeek} Bye excluded from NFL 4-game minimum count`
    : '4-game NFL minimum requirement';

  const factualFallback = effectiveOpenWindow
    ? `21-day practice window opened; eligible for 53-man roster activation (${fullInjuryType}).`
    : isPracticeWindowExpected
      ? `4-game minimum satisfied on ${finalStatusLabel} (${fullInjuryType}); coaching staff expects 21-day practice window to open in Week ${curWk}.`
      : earliestWk <= curWk
        ? `4-game minimum satisfied on ${finalStatusLabel} (${fullInjuryType}); awaiting 21-day practice window designation.`
        : `Placed on ${finalStatusLabel} (${fullInjuryType}) ahead of Week ${placedBeforeWeek}; must miss at least 4 games (earliest eligible Week ${earliestWk}).`;

  let resolvedBeatNote = combinedNote || factualFallback;
  if (isPracticeWindowExpected && corroboratedNewsSignal?.leadClause) {
    const lead = String(corroboratedNewsSignal.leadClause).trim();
    if (lead && !resolvedBeatNote.toLowerCase().includes(lead.toLowerCase().slice(0, 28))) {
      resolvedBeatNote = combinedNote ? `${lead} ${combinedNote}` : lead;
    }
  }

  return {
    status: finalStatusLabel,
    injuryType: fullInjuryType,
    isSeasonEnding: false,
    isPracticeWindowOpen: effectiveOpenWindow,
    isPracticeWindowExpected,
    placedBeforeWeek,
    irPlacedDateIso: resolvedAuthenticIrPlacedDateIso,
    earliestEligibleWeek: earliestWk,
    missedGameWeeks: irCalc.missedGameWeeks,
    projectedReturnWeek,
    byeWeekNote,
    beatNote: resolvedBeatNote
  };
}

/**
 * Determines whether a player who moved onto Injured Reserve during the season should remain
 * visible on the Weekly Injury Report (with `0% • IR` and an `IR` tag next to their name):
 *  - Preseason / offseason IR placements (`placedBeforeWeek <= 1` or placed before Week 1 kickoff)
 *    never appear on the weekly injury report (only in the Injured Reserve section).
 *  - In-season IR placements stay on the Injury Report until the END of the next game after
 *    placement (1 game), OR for 2 games if placed 0–2 calendar days before that next game
 *    (e.g., Fri/Sat/Sun morning before a Sunday game) so users don't miss the move.
 *  - Once that cutoff game finishes, the player is pulled off the Injury Report and lives solely
 *    in the Injured Reserve section until their 21-day practice window opens.
 */
export function evaluateRecentIrInjuryReportWindow({
  rosterBucket = 'active',
  status = '',
  fantasyStatusAbbr = '',
  isPracticeWindowOpen = false,
  irPlacedDateIso = null,
  placedBeforeWeek = null,
  schedule = [],
  currentWeek = null,
  nowMs = Date.now(),
  seasonConcluded = false
} = {}) {
  const empty = { shouldStayOnReport: false, gamesToStay: 0, cutoffWeek: null, daysBeforeNextGame: null };
  if (rosterBucket !== 'ir' || isPracticeWindowOpen || seasonConcluded) return empty;
  const stLower = String(status || '').toLowerCase();
  const abbrUpper = String(fantasyStatusAbbr || '').toUpperCase();
  if (
    abbrUpper === 'RESERVE-EX' ||
    abbrUpper === 'SUSP' ||
    abbrUpper === 'PUP' ||
    abbrUpper === 'PUP-R' ||
    stLower.includes('roster exemption') ||
    stLower.includes('left squad') ||
    stLower.includes('suspended') ||
    stLower.includes('physically unable') ||
    stLower === 'reserve / pup'
  ) {
    return empty;
  }

  // Normalize team schedule (handles both app `scheduleMatchup.schedule` and raw ESPN `events`)
  const games = [];
  for (const ev of Array.isArray(schedule) ? schedule : []) {
    if (!ev || ev.isByeWeek || ev.isPreseason) continue;
    const seasonType = Number(ev.seasonType ?? ev.season?.type ?? 2);
    if (seasonType === 1) continue;
    const oppAbbr = String(ev.opponent?.abbr || ev.oppAbbr || '').toUpperCase();
    if (oppAbbr === 'BYE') continue;
    const rawWk = Number(ev.week?.number ?? ev.week ?? 0);
    if (!Number.isFinite(rawWk) || rawWk < 1) continue;
    const kickoffMs = parseFlexibleIsoMs(ev.dateIso || ev.kickoffIso || ev.date);
    if (kickoffMs === null) continue;
    const comp = ev.competitions?.[0] || null;
    const statusState = String(ev.statusState || comp?.status?.type?.state || '').toLowerCase();
    const statusDetail = String(ev.statusDetail || comp?.status?.type?.shortDetail || '');
    const explicitCompleted = Boolean(
      ev.completed ||
        comp?.status?.type?.completed ||
        statusState === 'post' ||
        /\bfinal\b/i.test(statusDetail)
    );
    const isLive =
      !explicitCompleted &&
      (Boolean(ev.isLive) ||
        statusState === 'in' ||
        /\b(1st|2nd|3rd|4th|q[1-4]|halftime|in progress|ot|overtime|delayed|weather delay|lightning delay|suspended)\b/i.test(
          statusDetail
        ));
    // Postseason games follow regular season chronologically (assign effective sort week 19+ if seasonType === 3)
    const effWeek = seasonType === 3 && rawWk <= 5 ? 18 + rawWk : rawWk;
    games.push({ week: effWeek, kickoffMs, explicitCompleted, isLive });
  }
  games.sort((a, b) => a.kickoffMs - b.kickoffMs || a.week - b.week);

  const isGameEnded = g => {
    if (!g) return true;
    if (g.explicitCompleted) return true;
    if (g.isLive) return false;
    return nowMs > g.kickoffMs + 5.25 * 3_600_000;
  };

  const placedMs = parseFlexibleIsoMs(irPlacedDateIso);
  const placedWkNum = Number.isFinite(Number(placedBeforeWeek)) && Number(placedBeforeWeek) > 0 ? Number(placedBeforeWeek) : null;
  const curWkNum = Number.isFinite(Number(currentWeek)) && Number(currentWeek) > 0 ? Number(currentWeek) : null;

  // Preseason / offseason IR guard: must have been placed AFTER Week 1 kickoff (or placedBeforeWeek >= 2)
  const week1Game = games.find(g => g.week === 1) || (games.length > 0 && games[0].week === 1 ? games[0] : null);
  if (placedMs !== null) {
    if (week1Game && placedMs < week1Game.kickoffMs) {
      return empty;
    }
    if (placedWkNum !== null && placedWkNum <= 1 && !week1Game) {
      return empty;
    }
  } else if (placedWkNum === null || placedWkNum <= 1) {
    return empty;
  }

  if (placedMs !== null && games.length > 0) {
    // Allow 30-min pre-kickoff grace so game-day pre-kickoff IR moves count that day's game as Game #1,
    // while post-game IR moves start counting with the next scheduled game.
    const upcomingAfterPlacement = games.filter(g => g.kickoffMs >= placedMs - 30 * 60_000);
    if (upcomingAfterPlacement.length === 0) return empty;
    const firstGame = upcomingAfterPlacement[0];
    const placedEt = extractEtDayMeta(placedMs);
    const firstGameEt = extractEtDayMeta(firstGame.kickoffMs);
    const daysBeforeNextGame = firstGameEt.dayIndex - placedEt.dayIndex;
    // Stay for 2 games if placed only a day or two before the next game (0..2 ET calendar days); else 1 game
    const gamesToStay = daysBeforeNextGame >= 0 && daysBeforeNextGame <= 2 ? 2 : 1;
    const cutoffGame = upcomingAfterPlacement[Math.min(gamesToStay - 1, upcomingAfterPlacement.length - 1)];
    const cutoffEnded = isGameEnded(cutoffGame) || (curWkNum !== null && curWkNum > cutoffGame.week);
    return {
      shouldStayOnReport: !cutoffEnded,
      gamesToStay,
      cutoffWeek: cutoffGame.week,
      daysBeforeNextGame
    };
  }

  // Fallback when only `placedBeforeWeek >= 2` is known (no exact timestamp): default to 1 game (`placedBeforeWeek`)
  if (placedWkNum !== null && placedWkNum >= 2) {
    const upcomingFromWk = games.filter(g => g.week >= placedWkNum);
    if (upcomingFromWk.length > 0) {
      const cutoffGame = upcomingFromWk[0];
      const cutoffEnded = isGameEnded(cutoffGame) || (curWkNum !== null && curWkNum > cutoffGame.week);
      return {
        shouldStayOnReport: !cutoffEnded,
        gamesToStay: 1,
        cutoffWeek: cutoffGame.week,
        daysBeforeNextGame: null
      };
    }
    const shouldStay = curWkNum !== null && curWkNum === placedWkNum;
    return {
      shouldStayOnReport: shouldStay,
      gamesToStay: 1,
      cutoffWeek: placedWkNum,
      daysBeforeNextGame: null
    };
  }

  return empty;
}

export function sortIrTrackerPriority(entry = {}) {
  if (entry?.irRanking && Number.isFinite(Number(entry.irRanking.sortKey))) {
    return Number(entry.irRanking.sortKey);
  }
  if (entry.isPracticeWindowOpen) return 1;
  const wkMatch = String(entry.projectedReturnWeek || '').match(/Week\s*(\d{1,2})/i);
  if (!entry.isSeasonEnding && entry.isPracticeWindowExpected && wkMatch) {
    return 5 + Number(wkMatch[1]);
  }
  if (!entry.isSeasonEnding && wkMatch) return 10 + Number(wkMatch[1]);
  if (!entry.isSeasonEnding && /TBD/i.test(entry.projectedReturnWeek || '')) return 40;
  if (!entry.isSeasonEnding) return 50;
  return 100;
}

/**
 * Ranks `appData.health.irAndReserveTracker` using the full hybrid IR Return Ranking Engine
 * (CBA eligibility, remaining IR return slots, player snap/cap/draft value, staleness decay,
 * and optional cached Flash-Lite IR outlook).
 */
export function rankAppDataIrTrackerEntries(entries = [], appData = {}, { currentWeek = null } = {}) {
  const h = appData?.health || {};
  const effWeek = Number(
    currentWeek ||
      h.week ||
      appData?.scheduleMatchup?.upcomingMatchup?.week ||
      appData?.meta?.currentWeek ||
      1
  );
  const seasonYear = Number(appData?.meta?.seasonYear || 2026);
  const remReg =
    h.remainingRegularSeasonIrDesignations != null
      ? Number(h.remainingRegularSeasonIrDesignations)
      : h.remainingIrDesignations != null
        ? Number(h.remainingIrDesignations)
        : 8;
  const remCombined =
    h.remainingCombinedIrDesignations != null
      ? Number(h.remainingCombinedIrDesignations)
      : remReg + Number(h.maxPostseasonIrDesignations ?? 2);
  const psState = String(appData?.seasonal?.playoffPicture?.postseasonStatus?.state || appData?.meta?.postseasonState || '').toUpperCase();
  const playoffOdds = appData?.seasonal?.playoffPicture?.baselineSimulation?.teamOdds?.makePlayoffsPct;
  const isEliminated = psState === 'ELIMINATED' || psState === 'POSTSEASON_ELIMINATED' || (playoffOdds != null && Number(playoffOdds) <= 0);
  const isInPostseason = psState === 'PLAYOFFS' || effWeek > 18;

  return rankIrTrackerEntries(entries, {
    currentWeek: effWeek,
    seasonYear,
    remainingRegularSlots: remReg,
    remainingCombinedSlots: remCombined,
    isEliminated,
    isInPostseason,
    rosterPlayers: Array.isArray(appData?.roster?.players) ? appData.roster.players : [],
    irReturnHistory: Array.isArray(h.irReturnHistory) ? h.irReturnHistory : [],
    aiOutlook: h.irReturnOutlook || null
  });
}

/**
 * Shared deterministic reconciler aligning `roster.players[*].health`, `health.practiceReport`,
 * `health.irAndReserveTracker`, and `depthChart.units` with corroborated, trust-weighted post-game
 * coaching/beat news & live official transactions — without overreacting to single/speculative tweets.
 */
export function reconcileRosterAndHealthWithNews(appData = {}, { nowMs = Date.now() } = {}) {
  const rosterPlayers = appData?.roster?.players;
  if (!Array.isArray(rosterPlayers) || rosterPlayers.length === 0) return false;

  // 0. Back-correct IR placement dates, 4-game minimum timelines, and recent-IR Injury Report windows
  //    from authoritative official team transactions before evaluating live news signals.
  const txIrBackCorrected = reconcileIrTimelinesFromTransactions(appData, { nowMs });

  const baseCurrentWeek = Number(
    appData?.health?.week ||
      appData?.scheduleMatchup?.upcomingMatchup?.week ||
      appData?.meta?.currentWeek ||
      1
  );
  const byeWeek = Number(appData?.health?.byeWeek || 8);
  const schedule = appData?.scheduleMatchup?.schedule || [];

  const rawUpcomingKickoffIso =
    appData?.scheduleMatchup?.upcomingMatchup?.kickoffIso ||
    appData?.scheduleMatchup?.upcomingMatchup?.dateIso ||
    schedule.find(g => g && !g.completed && !g.isByeWeek)?.dateIso ||
    '';
  const rawUpcomingMs = parseFlexibleIsoMs(rawUpcomingKickoffIso);
  const matchedUpcomingGame =
    rawUpcomingMs !== null
      ? schedule.find(g => {
          if (!g) return false;
          const gMs = parseFlexibleIsoMs(g.dateIso || g.kickoffIso);
          return gMs !== null && Math.abs(gMs - rawUpcomingMs) < 18 * 3_600_000;
        }) || null
      : null;
  const umObj = appData?.scheduleMatchup?.upcomingMatchup || {};
  const umStDetail = `${matchedUpcomingGame?.statusDetail || ''} ${umObj.statusDetail || ''}`;
  const umExplicitCompleted = Boolean(
    umObj.completed ||
      matchedUpcomingGame?.completed ||
      String(umObj.liveState || '').toLowerCase() === 'post' ||
      String(matchedUpcomingGame?.statusState || '').toLowerCase() === 'post' ||
      /\bfinal\b/i.test(umStDetail)
  );
  const umLiveOrDelayed =
    !umExplicitCompleted &&
    (String(umObj.liveState || '').toLowerCase() === 'in' ||
      Boolean(umObj.isGameInProgress) ||
      String(matchedUpcomingGame?.statusState || '').toLowerCase() === 'in' ||
      Boolean(matchedUpcomingGame?.isLive) ||
      /\b(1st|2nd|3rd|4th|q[1-4]|halftime|in progress|ot|overtime|delayed|weather delay|lightning delay|suspended)\b/i.test(
        umStDetail
      ));
  const upcomingMaxClockMs = umLiveOrDelayed ? 10 * 3_600_000 : 5.25 * 3_600_000;
  const upcomingHasConcludedByClock =
    umExplicitCompleted || (rawUpcomingMs !== null && nowMs > rawUpcomingMs + upcomingMaxClockMs);
  const seasonConcluded = Boolean(appData?.scheduleMatchup?.upcomingMatchup?.seasonConcluded);

  // If the static upcomingMatchup has already concluded by wall-clock time (e.g. Monday morning before static refresh),
  // resolve the next unplayed schedule game for weekly IR activation deadlines and opponent scoping!
  const nextScheduleGame = upcomingHasConcludedByClock
    ? schedule
        .filter(g => g && !g.completed && !g.isByeWeek && !g.opponent?.isTbd)
        .map(g => ({ g, ms: parseFlexibleIsoMs(g.dateIso || g.kickoffIso) }))
        .filter(x => x.ms !== null && nowMs <= x.ms + 5.25 * 3_600_000)
        .sort((a, b) => a.ms - b.ms)[0]?.g || null
    : null;

  const currentWeek = nextScheduleGame?.week ? Number(nextScheduleGame.week) : baseCurrentWeek;
  const upcomingKickoffIso = nextScheduleGame
    ? nextScheduleGame.dateIso || nextScheduleGame.kickoffIso || rawUpcomingKickoffIso
    : rawUpcomingKickoffIso;
  const upcomingOppName = nextScheduleGame
    ? nextScheduleGame.opponent?.name || nextScheduleGame.oppName || ''
    : appData?.scheduleMatchup?.upcomingMatchup?.oppName || '';
  const upcomingOppAbbr = nextScheduleGame
    ? nextScheduleGame.opponent?.abbr || nextScheduleGame.oppAbbr || ''
    : appData?.scheduleMatchup?.upcomingMatchup?.oppAbbr || '';

  // Post-prior-game cutoff: only news published AFTER the most recently completed game can adjust upcoming-week health
  const completedGames = schedule
    .filter(g => (g?.completed || (upcomingHasConcludedByClock && Number(g?.week) === baseCurrentWeek)) && (g.dateIso || g.kickoffIso))
    .map(g => parseFlexibleIsoMs(g.dateIso || g.kickoffIso))
    .filter(ms => ms !== null)
    .sort((a, b) => b - a);
  const lastCompletedGameKickoffMs = completedGames.length > 0 ? completedGames[0] : null;
  const lastCompletedGameEndMs =
    lastCompletedGameKickoffMs !== null ? lastCompletedGameKickoffMs + 3 * 3_600_000 : nowMs - 4.5 * 86_400_000;

  const seasonYear = Number(appData?.meta?.seasonYear || 2026);
  const rawStream = Array.isArray(appData?.news?.rawStream) ? appData.news.rawStream : [];
  const rosterPlayerNames = rosterPlayers.map(p => p?.name).filter(Boolean);
  const sharedRosterSurnames = computeSharedRosterSurnames(rosterPlayers);

  // Pre-filter `rawStream` once for the 5-day / post-prior-game injury signal window instead of re-scanning all 350+ items 87 times
  const preScanFiveDaysAgoMs = nowMs - 5 * 86_400_000;
  const preScanPostGameMinMs =
    Number.isFinite(lastCompletedGameEndMs) && lastCompletedGameEndMs > 0
      ? Math.max(preScanFiveDaysAgoMs, lastCompletedGameEndMs)
      : preScanFiveDaysAgoMs;
  const preScanInGameMinMs =
    Number.isFinite(lastCompletedGameKickoffMs) && lastCompletedGameKickoffMs > 0
      ? Math.max(preScanFiveDaysAgoMs, lastCompletedGameKickoffMs + 5 * 60_000)
      : preScanPostGameMinMs;
  const preScanFloorMs = Math.min(preScanPostGameMinMs, preScanInGameMinMs);
  const eligibleSignalEntries = [];
  for (const srcItem of rawStream) {
    if (!srcItem || srcItem.isClickbait || srcItem.type === 'video') continue;
    const pubMs = parseFlexibleIsoMs(srcItem.publishedAt);
    if (pubMs === null || pubMs < preScanFloorMs || pubMs > nowMs + 3_600_000) continue;
    const key = String(srcItem.url || srcItem.id || srcItem.fullText || srcItem.title || srcItem.headline || '')
      .toLowerCase()
      .slice(0, 96);
    if (!key) continue;
    const hayLower = `${srcItem.title || ''} ${srcItem.headline || ''} ${srcItem.fullText || ''} ${srcItem.summary || ''} ${srcItem.externalTitle || ''} ${srcItem.externalDescription || ''} ${srcItem.quotedPost?.text || ''}`.toLowerCase();
    const mentionedIds = new Set([
      ...(Array.isArray(srcItem.mentionedPlayers) ? srcItem.mentionedPlayers : [])
        .map(mp => (mp?.id != null ? String(mp.id) : ''))
        .filter(Boolean),
      ...(srcItem.playerSnippets && typeof srcItem.playerSnippets === 'object' ? Object.keys(srcItem.playerSnippets) : [])
    ]);
    eligibleSignalEntries.push({ item: srcItem, key, hayLower, mentionedIds });
  }
  const eligibleSignalRawStream = eligibleSignalEntries.map(e => e.item);

  // Gather deduplicated current-week wire + player-mention pool once for live practice report extraction
  const globalWirePool = [];
  const globalSeenKeys = new Set();
  for (const srcItem of [
    ...rawStream,
    ...rosterPlayers.flatMap(rp => (Array.isArray(rp?.recentNews) ? rp.recentNews : []))
  ]) {
    if (!srcItem) continue;
    const gk = String(srcItem.id || srcItem.url || srcItem.fullText || srcItem.title || srcItem.headline || '')
      .toLowerCase()
      .slice(0, 110);
    if (!gk || globalSeenKeys.has(gk)) continue;
    globalSeenKeys.add(gk);
    globalWirePool.push(srcItem);
  }

  const liveWirePracticeMap = extractLivePracticeParticipationFromWire({
    newsItems: globalWirePool,
    rosterPlayers,
    kickoffIso: upcomingKickoffIso,
    lastCompletedGameEndMs,
    nowMs,
    seasonYear,
    currentWeek
  });
  const fullReportObservedSlots = liveWirePracticeMap._fullReportObservedSlots || new Set();
  const txPlacementMapForNews = extractIrPlacementMapFromLedger(appData?.roster?.transactions || [], {
    rosterPlayers,
    seasonYear
  });

  let mutated = Boolean(txIrBackCorrected);

  for (const p of rosterPlayers) {
    if (!p?.health || !p.name) continue;

    // Combine pre-filtered player-relevant recent rawStream + player's own recentNews, deduplicated by URL/headline prefix
    const pIdStr = p.id != null ? String(p.id) : '';
    const pNameNoSuffix = String(p.name || '')
      .replace(/,?\s+\b(?:jr\.?|sr\.?|ii|iii|iv|v)\b\.?$/i, '')
      .trim()
      .toLowerCase();
    const pNameParts = pNameNoSuffix.split(/\s+/).filter(Boolean);
    const pSurnameLower = pNameParts.length >= 2 ? pNameParts[pNameParts.length - 1] : pNameNoSuffix;
    const pIsCmc = pSurnameLower === 'mccaffrey';

    const combinedNews = [];
    const seenKeys = new Set();
    for (const entry of eligibleSignalEntries) {
      const relevantToPlayer =
        (pIdStr && entry.mentionedIds.has(pIdStr)) ||
        (pSurnameLower && entry.hayLower.includes(pSurnameLower)) ||
        (pIsCmc && entry.hayLower.includes('cmc'));
      if (!relevantToPlayer) continue;
      if (seenKeys.has(entry.key)) continue;
      seenKeys.add(entry.key);
      combinedNews.push(entry.item);
    }
    for (const srcItem of Array.isArray(p.recentNews) ? p.recentNews : []) {
      if (!srcItem) continue;
      const k = String(srcItem.url || srcItem.id || srcItem.fullText || srcItem.title || srcItem.headline || '')
        .toLowerCase()
        .slice(0, 96);
      if (!k || seenKeys.has(k)) continue;
      seenKeys.add(k);
      combinedNews.push(srcItem);
    }

    const wirePrac = liveWirePracticeMap.get(p.id) || null;
    const officialCoveredSlots = appData.health?._officialCoveredSlots || {};
    let practiceChanged = Boolean(p.health._practiceRestoredFromCache);
    if (p.health._practiceRestoredFromCache) {
      delete p.health._practiceRestoredFromCache;
    }
    if (wirePrac) {
      if (!p.health._slotPubMs || typeof p.health._slotPubMs !== 'object') {
        p.health._slotPubMs = { wed: 0, thu: 0, fri: 0 };
      }
      if (!p.health._estimatedSlots || typeof p.health._estimatedSlots !== 'object') {
        p.health._estimatedSlots = { wed: false, thu: false, fri: false };
      } else {
        p.health._estimatedSlots = { wed: false, thu: false, fri: false, ...p.health._estimatedSlots };
      }
      if (!p.health._officialSlots || typeof p.health._officialSlots !== 'object') {
        p.health._officialSlots = {};
      }
      let hasUncoveredRestrictedWireSlot = false;
      for (const slot of ['wed', 'thu', 'fri']) {
        const candSlotVal = wirePrac[slot];
        const candSlotMs = wirePrac.slotPubMs?.[slot] || 0;
        const candIsEstimated = wirePrac.slotEstimated?.[slot] !== false;
        const prevSlotMs = p.health._slotPubMs[slot] || 0;
        // Never let an earlier open-media beat tweet overwrite an authoritative club official practice cell,
        // AND never re-add a healthy active player who was omitted from an already-published official report for that day!
        const isOfficialProtected = Boolean(p.health._officialSlots?.[slot]) && p.health[slot] && p.health[slot] !== '-';
        const isOmittedFromPublishedOfficialDay =
          p.rosterBucket === 'active' &&
          !p.health.isOnPracticeReport &&
          Boolean(officialCoveredSlots[slot]);
        const upgradesEstimatedToOfficial =
          !candIsEstimated && Boolean(p.health._estimatedSlots?.[slot]);
        const upgradesEstimatedByConsensus =
          Boolean(p.health._estimatedSlots?.[slot]) &&
          p.health[slot] !== candSlotVal &&
          (wirePrac.slotAuthority?.[slot] || 0) >= 1.5;
        const upgradesCacheRestoredEstimate =
          Boolean(p.health._estimatedSlots?.[slot]) &&
          Boolean(p.health._estimatedFromCache?.[slot]) &&
          p.health[slot] !== candSlotVal;
        if (
          candSlotVal &&
          !isOfficialProtected &&
          !isOmittedFromPublishedOfficialDay &&
          (!p.health[slot] ||
            p.health[slot] === '-' ||
            upgradesEstimatedToOfficial ||
            upgradesEstimatedByConsensus ||
            upgradesCacheRestoredEstimate ||
            (candSlotMs > 0 && candSlotMs > prevSlotMs && p.health[slot] !== candSlotVal))
        ) {
          p.health[slot] = candSlotVal;
          p.health._estimatedSlots[slot] = candIsEstimated;
          if (p.health._estimatedFromCache) {
            p.health._estimatedFromCache[slot] = false;
          }
          if (!candIsEstimated) {
            p.health._officialSlots[slot] = true;
          }
          if (candSlotMs > 0) p.health._slotPubMs[slot] = candSlotMs;
          if (candSlotVal === 'DNP' || candSlotVal === 'LP') {
            hasUncoveredRestrictedWireSlot = true;
          }
          practiceChanged = true;
          mutated = true;
        } else if (
          (candSlotVal === 'DNP' || candSlotVal === 'LP') &&
          !isOmittedFromPublishedOfficialDay &&
          p.health[slot] === candSlotVal
        ) {
          // Self-heal `isOnPracticeReport` if a warm-boot snapshot restored `wed`/`thu`/`fri` as DNP/LP
          // without flipping `isOnPracticeReport` back to `true`!
          hasUncoveredRestrictedWireSlot = true;
        }
        // Clear contradicted provisional Est DNP when a newer factual beat sighting confirms player IS practicing that day
        const obsPracMs = wirePrac.practicedObservedSlots?.[slot] || 0;
        if (
          obsPracMs > 0 &&
          !isOfficialProtected &&
          p.health[slot] === 'DNP' &&
          Boolean(p.health._estimatedSlots?.[slot]) &&
          obsPracMs >= prevSlotMs
        ) {
          p.health[slot] = '-';
          p.health._estimatedSlots[slot] = false;
          if (!p.health._supersededEstSlots || typeof p.health._supersededEstSlots !== 'object') {
            p.health._supersededEstSlots = {};
          }
          p.health._supersededEstSlots[slot] = true;
          p.health._slotPubMs[slot] = obsPracMs;
          practiceChanged = true;
          mutated = true;
        }
      }
      if (wirePrac.hasSideFieldRehab && !p.health.hasSideFieldRehab) {
        p.health.hasSideFieldRehab = true;
        practiceChanged = true;
        mutated = true;
      }
      if (
        wirePrac.injuryType &&
        (!p.health.injuryType ||
          p.health.injuryType === 'Undisclosed' ||
          (!isRestOrPersonalInjuryLabel(wirePrac.injuryType) && isRestOrPersonalInjuryLabel(p.health.injuryType)))
      ) {
        p.health.injuryType = wirePrac.injuryType;
        practiceChanged = true;
        mutated = true;
      }
      // Newly surfaced active-roster injury on Wednesday/Thursday/Friday beat practice report
      // (strictly guarded against promoting healthy players omitted from an already-published official club report!)
      if (
        p.rosterBucket === 'active' &&
        !p.health.isOnPracticeReport &&
        hasUncoveredRestrictedWireSlot
      ) {
        p.health.isOnPracticeReport = true;
        if (!p.health.status || p.health.status === 'Active') {
          p.health.status = 'Questionable';
        }
        practiceChanged = true;
        mutated = true;
      }
      // If a Wednesday Vet Rest player develops a Thursday LP/DNP medical injury (e.g. Trent Williams shoulder, Dre Greenlaw knee),
      // transition mid-week status from Active to Questionable until Friday clearance!
      if (
        p.rosterBucket === 'active' &&
        p.health.isOnPracticeReport &&
        !isRestOrPersonalInjuryLabel(p.health.injuryType) &&
        (p.health.thu === 'LP' || p.health.thu === 'DNP') &&
        (!p.health.fri || p.health.fri === '-') &&
        (!p.health.status || p.health.status === 'Active')
      ) {
        p.health.status = 'Questionable';
        practiceChanged = true;
        mutated = true;
      }
    }

    // NFL Personnel Report Continuity Rule: once a full-team official participation report ("49ers participation report")
    // has posted for Thu or Fri listing all DNP and Limited players, any remaining prior-day reportee (e.g. Wed Vet Rest or Wed FP)
    // who was not listed as DNP or Limited and is not ruled Out practiced in Full (FP)!
    const isTrackedWeeklyReportee =
      Boolean(p.health.isOnPracticeReport) || (p.rosterBucket === 'ir' && Boolean(p.health.isPracticeWindowOpen));
    const isRuledOutStatus = /^(?:out|inactive)\b/i.test(String(p.health.status || '').trim());
    if (isTrackedWeeklyReportee && !isRuledOutStatus) {
      if (
        fullReportObservedSlots.has('thu') &&
        p.health.wed &&
        p.health.wed !== '-' &&
        (!p.health.thu || p.health.thu === '-')
      ) {
        p.health.thu = 'FP';
        if (p.health._estimatedSlots) p.health._estimatedSlots.thu = false;
        if (!p.health._officialSlots || typeof p.health._officialSlots !== 'object') p.health._officialSlots = {};
        p.health._officialSlots.thu = true;
        practiceChanged = true;
        mutated = true;
      }
      if (
        fullReportObservedSlots.has('fri') &&
        ((p.health.wed && p.health.wed !== '-') || (p.health.thu && p.health.thu !== '-')) &&
        (!p.health.fri || p.health.fri === '-')
      ) {
        p.health.fri = 'FP';
        if (p.health._estimatedSlots) p.health._estimatedSlots.fri = false;
        if (!p.health._officialSlots || typeof p.health._officialSlots !== 'object') p.health._officialSlots = {};
        p.health._officialSlots.fri = true;
        practiceChanged = true;
        mutated = true;
      }
    }

    const priorCompletedWeek = currentWeek > 1 ? (currentWeek - 1 === byeWeek ? currentWeek - 2 : currentWeek - 1) : null;
    const priorWeekHistEntry = priorCompletedWeek
      ? (p.health.weeklyHistory2026 || []).find(h => Number(h?.week) === priorCompletedWeek) || null
      : null;
    const priorWeekInjuryType = String(priorWeekHistEntry?.injury || '').trim();

    const existingInjStr = String(p.health.injuryType || '').trim();
    const playerHasExistingVerifiedInjury = Boolean(
      p.health.isOnPracticeReport ||
        p.health.sustainedInLastGame ||
        ['out', 'doubtful', 'questionable'].includes(String(p.health.status || '').trim().toLowerCase()) ||
        (existingInjStr && !isRestOrPersonalInjuryLabel(existingInjStr) && !/^undisclosed$/i.test(existingInjStr))
    );

    const newsSig = evaluateCorroboratedNewsInjurySignal({
      playerName: p.name,
      playerId: p.id,
      rosterBucket: p.rosterBucket,
      newsItems: combinedNews,
      rosterPlayerNames,
      sharedSurnames: sharedRosterSurnames,
      nowMs,
      windowStartMs: lastCompletedGameEndMs,
      lastCompletedGameKickoffMs,
      lastCompletedWeek: priorCompletedWeek,
      priorWeekInjuryType,
      hasExistingInjury: playerHasExistingVerifiedInjury
    });

    // Official Roster & Transaction Cross-Reference Veto for news-driven active->IR transitions:
    // If official ESPN transactions explicitly show a recent active-roster move (Signed 53 / Activated / Reinstated)
    // for this player with NO official Placed IR move, or if live ESPN Roster still lists the player on active 53
    // >=2h after an uncorroborated Tier-2 article, block the prose-driven IR override!
    let vetoNewsPlacedOnIr = false;
    if (p.rosterBucket === 'active' && newsSig.hasOfficialPlacedOnIr) {
      const pKey = canonicalInjuryPlayerKey(p.name);
      const pIdStr = String(p.id || '');
      const irEventFloorMs = (newsSig.placedOnIrPubMs || nowMs) - 36 * 3_600_000;
      const officialTxList = Array.isArray(appData?.roster?.transactions) ? appData.roster.transactions : [];
      let latestOfficialPlacedIrMs = 0;
      let latestOfficialActiveMoveMs = 0;
      for (const tx of officialTxList) {
        const txMs = Date.parse(`${String(tx?.date || '').slice(0, 10)}T12:00:00Z`);
        if (Number.isNaN(txMs) || txMs < irEventFloorMs) continue;
        const txMatch =
          (pIdStr && tx?.playerId && String(tx.playerId) === pIdStr) ||
          (pKey && canonicalInjuryPlayerKey(tx?.player || '') === pKey);
        if (!txMatch) continue;
        const tagStr = String(tx?.tag || '');
        if (/^Placed\s*IR$/i.test(tagStr)) {
          if (txMs > latestOfficialPlacedIrMs) latestOfficialPlacedIrMs = txMs;
        } else if (/^(?:Signed\s*53|Activated|Reinstated|Claimed|Trade)$/i.test(tagStr)) {
          if (txMs > latestOfficialActiveMoveMs) latestOfficialActiveMoveMs = txMs;
        }
      }
      if (latestOfficialActiveMoveMs > 0 && latestOfficialPlacedIrMs < latestOfficialActiveMoveMs) {
        vetoNewsPlacedOnIr = true;
      } else if (
        latestOfficialPlacedIrMs === 0 &&
        p._liveEspnRosterBucket === 'active' &&
        Number(p._liveEspnRosterSyncedAtMs || 0) >= (newsSig.placedOnIrPubMs || 0) + 2 * 3_600_000 &&
        !newsSig.hasAuthoritativePlacedOnIr
      ) {
        vetoNewsPlacedOnIr = true;
      }
    }

    // Live active-to-IR placement transition detected from corroborated transaction/beat wire
    // (e.g., "The 49ers placed DL CJ West on injured reserve", "placed safety Malik Mustapha on injured reserve").
    if (p.rosterBucket === 'active' && newsSig.hasOfficialPlacedOnIr && !vetoNewsPlacedOnIr) {
      const txPlacement = lookupAuthoritativeIrPlacement(p.name, p.id, txPlacementMapForNews);
      const txPlacedIso = txPlacement?.placedOnIrDate || null;
      const newsPubIso =
        newsSig.placedOnIrPubMs > 0 ? new Date(newsSig.placedOnIrPubMs).toISOString() : null;
      const placedIso = txPlacedIso || p.health.irPlacedDateIso || newsPubIso || null;
      const irNote = pickMeaningfulInjuryComment(
        newsSig.placedOnIrClause,
        p.health.longComment,
        p.health.shortComment
      );
      const irClass = classifyIrAndReserveTimeline({
        playerName: p.name,
        rosterPlayerNames,
        nowMs,
        statusRaw: newsSig.placedOnIrIsSeasonEnding ? 'Season-Ending IR' : 'Injured Reserve',
        fantasyStatusAbbr: 'IR',
        injuryType: p.health.injuryType || newsSig.inferredInjuryType || 'Undisclosed',
        placedDateIso: placedIso,
        txPlacedDateIso: txPlacedIso,
        beatNote: irNote,
        isDesignatedToReturnOpen: false,
        isActivated: false,
        currentWeek,
        byeWeek,
        seasonYear,
        scheduleEvents: schedule
      });
      p.rosterBucket = 'ir';
      p.health.status = irClass.status;
      p.health.injuryType = irClass.injuryType || p.health.injuryType || 'Undisclosed';
      p.health.isSeasonEnding = Boolean(irClass.isSeasonEnding || newsSig.placedOnIrIsSeasonEnding);
      p.health.isPracticeWindowOpen = false;
      p.health.isPracticeWindowExpected = false;
      p.health.isIrReturnQuestionable = false;
      p.health.irPlacedDateIso = irClass.irPlacedDateIso || txPlacedIso || newsPubIso || null;
      p.health._irDateSource = txPlacedIso ? 'tx' : newsPubIso ? 'news' : 'unknown';
      p.health.placedBeforeWeek =
        irClass.placedBeforeWeek ??
        (placedIso ? resolvePlacedBeforeWeekFromDate(placedIso, schedule, currentWeek) : null);
      p.health.earliestEligibleWeek = irClass.earliestEligibleWeek ?? null;
      p.health.projectedReturnWeek = irClass.projectedReturnWeek;
      p.health.byeWeekNote = irClass.byeWeekNote;
      p.health.irBeatNote = irClass.beatNote || irNote;
      if (irNote) {
        p.health.longComment = irNote;
        p.health.shortComment = irNote;
      }
      p.health.wed = '-';
      p.health.thu = '-';
      p.health.fri = '-';
      p.health.playProbabilityPct = 0;
      p.health.playTier = 'OUT';
      p.health.playBadgeLabel = p.health.isSeasonEnding ? '0% • Out for Season' : '0% • IR';
      p.health.factors = [
        p.health.isSeasonEnding
          ? 'Season-ending Injured Reserve — ineligible to return this season'
          : 'Placed on Injured Reserve — must miss at least 4 games before 21-day practice window can open'
      ];
      const recentIrEval = evaluateRecentIrInjuryReportWindow({
        rosterBucket: 'ir',
        status: p.health.status,
        fantasyStatusAbbr: p.health.fantasyStatusAbbr || 'IR',
        isPracticeWindowOpen: false,
        irPlacedDateIso: p.health.irPlacedDateIso,
        placedBeforeWeek: p.health.placedBeforeWeek,
        schedule,
        currentWeek,
        nowMs,
        seasonConcluded
      });
      p.health.isRecentIrPlacement = recentIrEval.shouldStayOnReport;
      p.health.isOnPracticeReport = recentIrEval.shouldStayOnReport;
      mutated = true;
      continue;
    }

    if (p.rosterBucket === 'ir' || p.rosterBucket === 'suspended') {
      if (p.health.isSeasonEnding) {
        if (p.rosterBucket === 'ir') {
          const seRecentEval = evaluateRecentIrInjuryReportWindow({
            rosterBucket: 'ir',
            status: p.health.status,
            fantasyStatusAbbr: p.health.fantasyStatusAbbr || '',
            isPracticeWindowOpen: false,
            irPlacedDateIso: p.health.irPlacedDateIso || null,
            placedBeforeWeek: p.health.placedBeforeWeek ?? null,
            schedule,
            currentWeek,
            nowMs,
            seasonConcluded
          });
          if (
            Boolean(p.health.isRecentIrPlacement) !== seRecentEval.shouldStayOnReport ||
            Boolean(p.health.isOnPracticeReport) !== seRecentEval.shouldStayOnReport
          ) {
            p.health.isRecentIrPlacement = seRecentEval.shouldStayOnReport;
            p.health.isOnPracticeReport = seRecentEval.shouldStayOnReport;
            mutated = true;
          }
        }
        continue;
      }

      // Live 53-man IR activation on transaction wire ("activated <Player> from injured reserve")
      if (newsSig.hasOfficialActivationFromIr && p.rosterBucket === 'ir') {
        p.rosterBucket = 'active';
        p.health.isPracticeWindowOpen = false;
        p.health.isPracticeWindowExpected = false;
        p.health.isIrReturnQuestionable = false;
        p.health.isRecentIrPlacement = false;
        p.health.isOnPracticeReport = false;
        p.health.status = 'Active';
        p.health.playProbabilityPct = 95;
        p.health.playTier = 'ACTIVE';
        p.health.playBadgeLabel = '95% • Full Go';
        p.health.factors = ['Officially activated from Injured Reserve onto 53-man active roster'];
        mutated = true;
        continue;
      }

      const persisted21dWindow =
        !p.health.isPracticeWindowOpen && p.rosterBucket === 'ir'
          ? detectOpen21DayIrWindowFromHistory({
              playerName: p.name,
              rosterBucket: p.rosterBucket,
              isSeasonEnding: Boolean(p.health.isSeasonEnding),
              fantasyStatusAbbr: p.health.fantasyStatusAbbr || '',
              earliestEligibleWeek: p.health.earliestEligibleWeek ?? null,
              weeklyHistory: p.health.weeklyHistory2026 || [],
              beatNote: pickMeaningfulInjuryComment(
                p.health.irBeatNote,
                p.health.longComment,
                p.health.shortComment
              ),
              newsItems: combinedNews,
              rosterPlayerNames,
              currentWeek,
              nowMs
            })
          : { isOpen: false, designatedDateIso: null, leadNote: '' };

      if (
        (newsSig.hasOfficialTxDesignation || wirePrac?.openedPracticeWindow || persisted21dWindow.isOpen) &&
        !p.health.isPracticeWindowOpen
      ) {
        p.health.isPracticeWindowOpen = true;
        p.health.isPracticeWindowExpected = false;
        p.health.status = 'IR — 21-Day Window Open';
        p.health.projectedReturnWeek = `Week ${currentWeek} Activation Window`;
        if (!p.health.designatedDateIso && persisted21dWindow.designatedDateIso) {
          p.health.designatedDateIso = persisted21dWindow.designatedDateIso;
        }
        const leadNoteToPrepend = wirePrac?.latestNote || persisted21dWindow.leadNote || '';
        if (leadNoteToPrepend) {
          const lead = String(leadNoteToPrepend).trim();
          const existingIrNote = String(p.health.irBeatNote || p.health.longComment || '').trim();
          if (lead && !existingIrNote.toLowerCase().includes(lead.toLowerCase().slice(0, 28))) {
            p.health.irBeatNote = existingIrNote ? `${lead} ${existingIrNote}` : lead;
          }
        }
        mutated = true;
      } else if (
        p.health.isPracticeWindowOpen &&
        /^Week\s+(\d+)\s+Activation Window/i.test(String(p.health.projectedReturnWeek || '')) &&
        Number(String(p.health.projectedReturnWeek).match(/^Week\s+(\d+)/i)?.[1] || 0) < currentWeek
      ) {
        p.health.projectedReturnWeek = `Week ${currentWeek} Activation Window`;
        mutated = true;
      } else if (
        !p.health.isPracticeWindowOpen &&
        (newsSig.hasWindowNotOpeningSignal ||
          newsSig.signalType === 'WINDOW_NOT_OPENING_THIS_WEEK' ||
          hasWindowDefinitelyNotOpeningSignal(p.health.irBeatNote || p.health.longComment || ''))
      ) {
        if (p.health.isPracticeWindowExpected || /Window Expected/i.test(String(p.health.projectedReturnWeek || ''))) {
          p.health.isPracticeWindowExpected = false;
          const earliestWk = Number(p.health.earliestEligibleWeek || 1);
          p.health.projectedReturnWeek =
            earliestWk > currentWeek ? `Est. Week ${earliestWk}` : 'TBD (21d Window Not Open)';
          mutated = true;
        }
      } else if (
        !p.health.isPracticeWindowOpen &&
        newsSig.hasSignal &&
        (newsSig.signalType === 'EXPECTED_PRACTICE_RETURN' || newsSig.signalType === 'EXPECTED_TO_PLAY') &&
        newsSig.confidence >= 0.55
      ) {
        const earliestWk = Number(p.health.earliestEligibleWeek || 1);
        const curProj = String(p.health.projectedReturnWeek || '');
        const hasLaterConcreteTarget =
          /^Est\.\s+Week\s+(\d+)/i.test(curProj) &&
          !/Window Expected/i.test(curProj) &&
          Number(curProj.match(/Week\s+(\d+)/i)?.[1] || 0) > baseCurrentWeek + 1;

        if (earliestWk <= baseCurrentWeek + 1 && !hasLaterConcreteTarget) {
          let winWk1 = Math.max(baseCurrentWeek, earliestWk);
          if (winWk1 === byeWeek) winWk1 += 1;
          let winWk2 = winWk1 + 1;
          if (winWk2 === byeWeek) winWk2 += 1;
          const nextProj =
            winWk1 < 18 && winWk2 <= 18
              ? `Est. Week ${winWk1}–${winWk2} (Window Expected)`
              : `Est. Week ${Math.min(18, winWk1)} (Window Expected)`;

          if (p.health.projectedReturnWeek !== nextProj || !p.health.isPracticeWindowExpected) {
            p.health.projectedReturnWeek = nextProj;
            p.health.isPracticeWindowExpected = true;
            mutated = true;
          }
          if (newsSig.leadClause) {
            const lead = String(newsSig.leadClause).trim();
            const existingIrNote = String(p.health.irBeatNote || p.health.longComment || p.health.shortComment || '').trim();
            if (lead && !existingIrNote.toLowerCase().includes(lead.toLowerCase().slice(0, 28))) {
              p.health.irBeatNote = existingIrNote ? `${lead} ${existingIrNote}` : lead;
              mutated = true;
            }
          }
        }
      }

      // Evaluate 1-or-2-game in-season recent-IR visibility window on the Weekly Injury Report
      const recentIrWindowEval =
        p.rosterBucket === 'ir'
          ? evaluateRecentIrInjuryReportWindow({
              rosterBucket: p.rosterBucket,
              status: p.health.status,
              fantasyStatusAbbr: p.health.fantasyStatusAbbr || '',
              isPracticeWindowOpen: Boolean(p.health.isPracticeWindowOpen),
              irPlacedDateIso: p.health.irPlacedDateIso || null,
              placedBeforeWeek: p.health.placedBeforeWeek ?? null,
              schedule,
              currentWeek,
              nowMs,
              seasonConcluded
            })
          : { shouldStayOnReport: false };
      if (Boolean(p.health.isRecentIrPlacement) !== recentIrWindowEval.shouldStayOnReport) {
        p.health.isRecentIrPlacement = recentIrWindowEval.shouldStayOnReport;
        mutated = true;
      }

      // Compute activation + play probability for return-eligible IR/PUP players (especially open 21-day windows!)
      if (
        p.rosterBucket === 'ir' &&
        (p.health.isPracticeWindowOpen ||
          p.health.isIrReturnQuestionable ||
          (p.health.playProbabilityPct || 0) > 0 ||
          practiceChanged ||
          newsSig.hasSignal)
      ) {
        const irCombinedBeat = pickMeaningfulInjuryComment(
          wirePrac?.latestNote,
          newsSig.leadClause,
          p.health.irBeatNote,
          p.health.longComment,
          p.health.shortComment
        );
        const irPlayProb = computePlayerPlayProbability({
          name: p.name,
          position: p.position,
          experienceYears: p.experienceYears ?? null,
          snapPct: p.primarySnapPct ?? null,
          gameStatus: p.health.status,
          rosterBucket: p.rosterBucket,
          isPracticeWindowOpen: Boolean(p.health.isPracticeWindowOpen),
          isIrReturnQuestionable: Boolean(p.health.isIrReturnQuestionable),
          isSeasonEnding: false,
          fantasyStatusAbbr: p.health.fantasyStatusAbbr || '',
          injuryType: p.health.injuryType || '',
          wed: p.health.wed,
          thu: p.health.thu,
          fri: p.health.fri,
          hasSideFieldRehab: Boolean(p.health.hasSideFieldRehab),
          beatNote: irCombinedBeat,
          designatedDateIso: p.health.designatedDateIso || '',
          kickoffIso: upcomingKickoffIso,
          nowMs,
          schedule,
          seasonConcluded,
          weeklyHistory: p.health.weeklyHistory2026 || [],
          earliestEligibleWeek: p.health.earliestEligibleWeek ?? null,
          currentWeek,
          byeWeek,
          upcomingOppName,
          upcomingOppAbbr,
          blurbDateIso: p.health.blurbDateIso || null,
          lastCompletedGameKickoffMs,
          rosterPlayerNames,
          corroboratedNewsSignal: newsSig
        });

        const nextOnPracticeReport = Boolean(
          (p.health.isPracticeWindowOpen && irPlayProb.probabilityPct > 0) || recentIrWindowEval.shouldStayOnReport
        );
        if (
          p.health.playProbabilityPct !== irPlayProb.probabilityPct ||
          p.health.playBadgeLabel !== irPlayProb.badgeLabel ||
          Boolean(p.health.isOnPracticeReport) !== nextOnPracticeReport
        ) {
          mutated = true;
        }
        p.health.playProbabilityPct = irPlayProb.probabilityPct;
        p.health.playTier = irPlayProb.tier;
        p.health.playBadgeLabel = irPlayProb.badgeLabel;
        p.health.factors = irPlayProb.factors;
        p.health.isOnPracticeReport = nextOnPracticeReport;
        if (!nextOnPracticeReport && p.health.isIrReturnQuestionable) {
          p.health.isIrReturnQuestionable = false;
          if (/Questionable/i.test(String(p.health.status || '')) && p.health.isPracticeWindowOpen) {
            p.health.status = 'IR — 21-Day Window Open';
          }
        }
      } else if (p.rosterBucket === 'ir') {
        const nextOnPracticeReport = Boolean(recentIrWindowEval.shouldStayOnReport);
        if (Boolean(p.health.isOnPracticeReport) !== nextOnPracticeReport) {
          p.health.isOnPracticeReport = nextOnPracticeReport;
          mutated = true;
        }
      }
      continue;
    }

    if (p.rosterBucket === 'practice_squad') {
      const psProb = computePlayerPlayProbability({
        name: p.name,
        position: p.position,
        experienceYears: p.experienceYears ?? null,
        snapPct: p.primarySnapPct ?? 0,
        gameStatus: p.health.status,
        rosterBucket: 'practice_squad'
      });
      if (
        p.health.playProbabilityPct !== psProb.probabilityPct ||
        p.health.playBadgeLabel !== psProb.badgeLabel ||
        p.health.playTier !== psProb.tier ||
        p.health.isOnPracticeReport ||
        !p.health.status ||
        /^(?:active|practice_squad|out)$/i.test(String(p.health.status).trim())
      ) {
        p.health.status = 'Practice Squad';
        p.health.isOnPracticeReport = false;
        p.health.playProbabilityPct = psProb.probabilityPct;
        p.health.playTier = psProb.tier;
        p.health.playBadgeLabel = psProb.badgeLabel;
        p.health.factors = psProb.factors;
        if (!p.health.archetypeNote && psProb.priorUsed?.archetypeNote) {
          p.health.archetypeNote = psProb.priorUsed.archetypeNote;
        }
        mutated = true;
      }
      continue;
    }

    // Promote active-roster players who sustained a corroborated in-game / post-game / mid-week injury in beat/podium news
    // (or are already confirmed on the just-completed game's Post-Game Injury snapshot as Did Not Return / Post-Game Report)
    // before ESPN `/injuries` or club official page posts their weekly designation (unless a newer current-week official team
    // participation report has already published and omitted them as a healthy full participant!).
    const latestFullReportMs = Number(liveWirePracticeMap._latestFullReportPubMs || 0);
    const isPostGameOrPrePracticeSignal =
      newsSig.signalType === 'SUSTAINED_IN_GAME_INJURY' ||
      newsSig.signalType === 'UNLIKELY_WEDNESDAY_PRACTICE' ||
      newsSig.signalType === 'DAY_TO_DAY';
    const supersededByNewerOfficialReport =
      (Boolean(appData.health?._hasLiveOfficialCurrentWeekSfReport) &&
        (isPostGameOrPrePracticeSignal ||
          (latestFullReportMs > 0 && (newsSig.latestPubMs || 0) <= latestFullReportMs))) ||
      (fullReportObservedSlots.size > 0 && latestFullReportMs > 0 && (newsSig.latestPubMs || 0) <= latestFullReportMs);
    const pgSnap = appData.health?._postGameInjurySnapshot || null;
    const pgSnapMatchesPriorWeek =
      Boolean(pgSnap && Array.isArray(pgSnap.entries) && pgSnap.entries.length > 0) &&
      (!priorCompletedWeek || !pgSnap.week || Number(pgSnap.week) === Number(priorCompletedWeek));
    const pgSnapEntry = pgSnapMatchesPriorWeek
      ? pgSnap.entries.find(
          e =>
            e &&
            e.returnOutcome !== 'returned' &&
            ((e.playerId && p.id && String(e.playerId) === String(p.id)) ||
              (e.key && canonicalInjuryPlayerKey(p.name) === e.key) ||
              (e.name && canonicalInjuryPlayerKey(e.name) === canonicalInjuryPlayerKey(p.name)))
        ) || null
      : null;
    const shouldPromoteFromPostGameSnap =
      p.rosterBucket === 'active' &&
      !p.health.isOnPracticeReport &&
      !appData.health?.gameDayRoster?.isActive &&
      !Boolean(appData.health?._hasLiveOfficialCurrentWeekSfReport) &&
      fullReportObservedSlots.size === 0 &&
      Boolean(pgSnapEntry && pgSnapEntry.injuryType && !isRestOrPersonalInjuryLabel(pgSnapEntry.injuryType));
    const shouldPromoteActivePlayerFromNews =
      p.rosterBucket === 'active' &&
      !p.health.isOnPracticeReport &&
      !appData.health?.gameDayRoster?.isActive &&
      !supersededByNewerOfficialReport &&
      !hasAffirmativeStarterSignal(newsSig.leadClause || '') &&
      newsSig.hasSignal &&
      newsSig.confidence >= 0.42 &&
      (newsSig.signalType === 'SUSTAINED_IN_GAME_INJURY' ||
        newsSig.signalType === 'RULED_OUT_WEEK' ||
        newsSig.signalType === 'UNLIKELY_THIS_WEEK' ||
        newsSig.signalType === 'UNLIKELY_WEDNESDAY_PRACTICE' ||
        (newsSig.signalType === 'TRENDING_DOWNWARD' && (newsSig.hasLateSetback || Boolean(newsSig.inferredInjuryType))) ||
        (newsSig.signalType === 'DAY_TO_DAY' && Boolean(newsSig.inferredInjuryType)));

    if (shouldPromoteActivePlayerFromNews || shouldPromoteFromPostGameSnap) {
      p.health.isOnPracticeReport = true;
      p.health.sustainedInLastGame = shouldPromoteActivePlayerFromNews
        ? newsSig.signalType === 'SUSTAINED_IN_GAME_INJURY'
        : true;
      if (p.health.sustainedInLastGame && priorCompletedWeek) {
        p.health.sustainedInWeek = priorCompletedWeek;
      }
      p.health.exitedPriorGameWithoutReturn = Boolean(
        (shouldPromoteActivePlayerFromNews && newsSig.exitedWithoutReturn) ||
          pgSnapEntry?.returnOutcome === 'did_not_return'
      );
      const resolvedInj =
        p.health.injuryType ||
        (shouldPromoteActivePlayerFromNews ? newsSig.inferredInjuryType : '') ||
        pgSnapEntry?.injuryType ||
        priorWeekInjuryType ||
        'Undisclosed';
      p.health.injuryType = resolvedInj;
      p.health.status =
        shouldPromoteActivePlayerFromNews && newsSig.signalType === 'RULED_OUT_WEEK' && newsSig.confidence >= 0.6
          ? 'Out'
          : shouldPromoteActivePlayerFromNews && newsSig.isMultiWeekOrSurgery
            ? 'Doubtful'
            : 'Questionable';
      const promoNote =
        (shouldPromoteActivePlayerFromNews && newsSig.leadClause) || pgSnapEntry?.latestSummary || '';
      if (promoNote) {
        p.health.shortComment = promoNote;
        p.health.longComment = promoNote;
      }
      mutated = true;
    }

    if (p.rosterBucket === 'active' && p.health.isOnPracticeReport) {
      let postGameContextUpdated = false;
      if (pgSnapEntry && !p.health.missedPriorGame) {
        if (!p.health.sustainedInLastGame) {
          p.health.sustainedInLastGame = true;
          postGameContextUpdated = true;
        }
        if (priorCompletedWeek && !p.health.sustainedInWeek) {
          p.health.sustainedInWeek = priorCompletedWeek;
        }
        if (pgSnapEntry.returnOutcome === 'did_not_return' && !p.health.exitedPriorGameWithoutReturn) {
          p.health.exitedPriorGameWithoutReturn = true;
          postGameContextUpdated = true;
        }
        if (pgSnapEntry.diagnosticLabel && p.health.postGameDiagnosticLabel !== pgSnapEntry.diagnosticLabel) {
          p.health.postGameDiagnosticLabel = pgSnapEntry.diagnosticLabel;
          postGameContextUpdated = true;
        }
        if (
          pgSnapEntry.injuryType &&
          !isRestOrPersonalInjuryLabel(pgSnapEntry.injuryType) &&
          (!p.health.injuryType || p.health.injuryType === 'Undisclosed')
        ) {
          p.health.injuryType = pgSnapEntry.injuryType;
          postGameContextUpdated = true;
        }
      }
      if (newsSig.signalType === 'SUSTAINED_IN_GAME_INJURY' && newsSig.confidence >= 0.42) {
        if (!p.health.sustainedInLastGame) postGameContextUpdated = true;
        p.health.sustainedInLastGame = true;
        if (newsSig.exitedWithoutReturn) {
          if (!p.health.exitedPriorGameWithoutReturn) postGameContextUpdated = true;
          p.health.exitedPriorGameWithoutReturn = true;
        }
        if ((!p.health.injuryType || p.health.injuryType === 'Undisclosed') && (newsSig.inferredInjuryType || priorWeekInjuryType)) {
          p.health.injuryType = newsSig.inferredInjuryType || priorWeekInjuryType;
          mutated = true;
        }
      }
      // Upgrade bare status placeholder comments ("inactive", "out", "questionable") or stale pregame clearance notes with verified injury/beat context
      const bestLeadNote = wirePrac?.latestNote || newsSig.leadClause || '';
      const hasStalePregameClearanceComment =
        Boolean(p.health.sustainedInLastGame) &&
        /\b(?:is active for (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|given the green light to play|cleared by medical staff to play)\b/i.test(
          `${p.health.shortComment || ''} ${p.health.longComment || ''}`
        );
      if ((isBareStatusPlaceholderComment(p.health.longComment) || hasStalePregameClearanceComment) && bestLeadNote) {
        p.health.longComment = bestLeadNote;
        if (isBareStatusPlaceholderComment(p.health.shortComment) || hasStalePregameClearanceComment) {
          p.health.shortComment = bestLeadNote;
        }
        mutated = true;
      }

      const rawStatusLower = String(p.health.status || '').toLowerCase();
      // Also clear a stale provisional Est DNP if corroborated news confirms player returned to practice on that same day
      if (
        newsSig.hasObservedPracticeReturn &&
        newsSig.observedPracticeReturnPubMs > 0 &&
        p.health._estimatedSlots
      ) {
        const obsReturnSlot = resolvePracticeSlotFromReportTiming({
          text: newsSig.observedPracticeReturnText || newsSig.leadClause || '',
          publishedAtMs: newsSig.observedPracticeReturnPubMs,
          kickoffIso: upcomingKickoffIso,
          seasonYear
        });
        if (
          obsReturnSlot &&
          !p.health._officialSlots?.[obsReturnSlot] &&
          p.health[obsReturnSlot] === 'DNP' &&
          Boolean(p.health._estimatedSlots?.[obsReturnSlot]) &&
          newsSig.observedPracticeReturnPubMs >= (p.health._slotPubMs?.[obsReturnSlot] || 0)
        ) {
          p.health[obsReturnSlot] = '-';
          p.health._estimatedSlots[obsReturnSlot] = false;
          if (!p.health._supersededEstSlots || typeof p.health._supersededEstSlots !== 'object') {
            p.health._supersededEstSlots = {};
          }
          p.health._supersededEstSlots[obsReturnSlot] = true;
          practiceChanged = true;
          mutated = true;
        }
      }
      const isEarlyPrePractice =
        (p.health.wed === '-' || !p.health.wed) &&
        (p.health.thu === '-' || !p.health.thu) &&
        (p.health.fri === '-' || !p.health.fri);

      const hasPreReportPracticeNote =
        hasObservedPracticeReturnSignal(p.health.shortComment || '') ||
        hasObservedPracticeReturnSignal(p.health.longComment || '');

      if (
        practiceChanged ||
        postGameContextUpdated ||
        newsSig.hasSignal ||
        hasPreReportPracticeNote ||
        (isEarlyPrePractice && rawStatusLower === 'questionable')
      ) {
        const combinedComment = pickMeaningfulInjuryComment(p.health.longComment, p.health.shortComment);
        // Strip prior-game availability rulings if we are in early-week pre-practice rollover
        const noteForModel =
          isEarlyPrePractice && rawStatusLower !== 'out'
            ? combinedComment.replace(
                /\b(is inactive|was inactive|officially inactive|ruled out|will not play|won't play|is out for|will miss (?:his |a )?[a-z0-9 -]*(?:game|contest|matchup|tilt|clash)|missing (?:a |his )?[a-z0-9 -]*(?:game|contest|matchup|tilt|clash)|miss(?:ing)? (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)'?s?|inactive (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|inactive for (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/gi,
                'sidelined previously'
              )
            : combinedComment;

        const playProb = computePlayerPlayProbability({
          name: p.name,
          position: p.position,
          experienceYears: p.experienceYears ?? null,
          snapPct: p.primarySnapPct ?? null,
          gameStatus: p.health.status,
          rosterBucket: p.rosterBucket,
          isIrReturnQuestionable: Boolean(p.health.isIrReturnQuestionable),
          isSeasonEnding: Boolean(p.health.isSeasonEnding),
          sustainedInLastGame: Boolean(p.health.sustainedInLastGame),
          exitedPriorGameWithoutReturn: Boolean(p.health.exitedPriorGameWithoutReturn),
          postGameDiagnosticLabel: p.health.postGameDiagnosticLabel || pgSnapEntry?.diagnosticLabel || '',
          missedPriorGame: p.health.missedPriorGame != null ? Boolean(p.health.missedPriorGame) : undefined,
          priorWeekPracticed: p.health.priorWeekPracticed != null ? p.health.priorWeekPracticed : undefined,
          fantasyStatusAbbr: p.health.fantasyStatusAbbr || '',
          injuryType: p.health.injuryType || '',
          wed: p.health.wed,
          thu: p.health.thu,
          fri: p.health.fri,
          estimatedSlots: p.health._estimatedSlots || null,
          hasSideFieldRehab: Boolean(p.health.hasSideFieldRehab),
          beatNote: noteForModel,
          kickoffIso: upcomingKickoffIso,
          lastCompletedGameKickoffMs,
          nowMs,
          blurbDateIso: p.health.blurbDateIso || null,
          weeklyHistory: p.health.weeklyHistory2026 || [],
          weeklyLog: p.weeklyLog2026 || [],
          currentWeek,
          byeWeek,
          rosterPlayerNames,
          corroboratedNewsSignal: newsSig
        });

        if (!appData.health?.gameDayRoster?.isActive) {
          if (
            newsSig.signalType === 'RULED_OUT_WEEK' &&
            newsSig.confidence >= 0.6 &&
            playProb.probabilityPct === 0 &&
            p.health.status !== 'Out'
          ) {
            p.health.status = 'Out';
            mutated = true;
          }
          const nextBadgeLabel =
            p.health.isMultiWeekCarryover && isEarlyPrePractice
              ? String(playProb.badgeLabel || `${playProb.probabilityPct}% • GTD`).replace(/•\s*Cleared\b/i, '• Likely')
              : playProb.badgeLabel;
          if (
            p.health.playProbabilityPct !== playProb.probabilityPct ||
            p.health.playBadgeLabel !== nextBadgeLabel
          ) {
            mutated = true;
          }
          p.health.playProbabilityPct = playProb.probabilityPct;
          p.health.playTier = playProb.tier;
          p.health.playBadgeLabel = nextBadgeLabel;
          p.health.factors = playProb.factors;
          p.health.hasPreReportPracticeReturn = Boolean(playProb.appliedPreReportPracticeReturn);
        } else if (Array.isArray(appData.health?._preGamePracticeReport)) {
          const preRow = appData.health._preGamePracticeReport.find(
            r => String(r.playerId || '') === String(p.id) || canonicalInjuryPlayerKey(r.name) === canonicalInjuryPlayerKey(p.name)
          );
          if (preRow) {
            if (p.health.wed && p.health.wed !== '-' && preRow.wed !== p.health.wed) {
              preRow.wed = p.health.wed;
              mutated = true;
            }
            if (p.health.thu && p.health.thu !== '-' && preRow.thu !== p.health.thu) {
              preRow.thu = p.health.thu;
              mutated = true;
            }
            if (p.health.fri && p.health.fri !== '-' && preRow.fri !== p.health.fri) {
              preRow.fri = p.health.fri;
              mutated = true;
            }
            if (p.health.injuryType && !isRestOrPersonalInjuryLabel(p.health.injuryType)) {
              preRow.injuryType = p.health.injuryType;
            }
            preRow.playProbabilityPct = playProb.probabilityPct;
            preRow.playTier = playProb.tier;
            preRow.playBadgeLabel = playProb.badgeLabel;
            preRow.factors = playProb.factors;
          }
        }
      }
    }
  }

  // Synchronize `appData.health` tables unless inside an active [T-90m, Final) game-day roster lock
  if (appData.health && !appData.health.gameDayRoster?.isActive) {
    // Only blank W/T/F when strictly prior to Practice Day 1 AND zero current-week practice reports have arrived!
    const koMs = upcomingKickoffIso ? Date.parse(upcomingKickoffIso) : NaN;
    const isCalendarBeforePractice = (() => {
      if (!Number.isFinite(koMs) || nowMs >= koMs) return false;
      const koSched = resolveGameKickoffDayMeta(koMs);
      const nowPt = extractPtDayMeta(nowMs);
      const leadDays = getPracticeReportLeadDays(koSched.weekday);
      const diff = koSched.dayIndex - nowPt.dayIndex;
      if (diff > leadDays) return true;
      if (diff === leadDays) return nowPt.minutesOfDay < 12 * 60 + 15;
      return false;
    })();
    // Only consider W/T/F observed for the CURRENT week when liveWirePracticeMap has current-week entries
    // OR the team's health.week matches currentWeek AND practiceReport wasn't carried over unrolled from a prior week.
    const healthWeekAligned = Number(appData.health?.week || 0) === Number(currentWeek || 0);
    const hasObservedCurrentWeekPractice =
      liveWirePracticeMap.size > 0 ||
      (!isCalendarBeforePractice &&
        healthWeekAligned &&
        rosterPlayers.some(
          rp =>
            rp.health?.isOnPracticeReport &&
            ((rp.health.wed && rp.health.wed !== '-') ||
              (rp.health.thu && rp.health.thu !== '-') ||
              (rp.health.fri && rp.health.fri !== '-'))
        ));
    const shouldBlankEarlyWeek = isCalendarBeforePractice && !hasObservedCurrentWeekPractice;

    const prevReportSig = Array.isArray(appData.health.practiceReport)
      ? appData.health.practiceReport
          .map(
            r =>
              `${r.playerId || r.name}:${r.rosterBucket || 'active'}:${r.isRecentIrPlacement ? 1 : 0}:${r.playProbabilityPct}:${r.playBadgeLabel || ''}:${r.wed}${r.estimatedSlots?.wed ? '~' : ''}:${r.thu}${r.estimatedSlots?.thu ? '~' : ''}:${r.fri}${r.estimatedSlots?.fri ? '~' : ''}:${r.injuryType}`
          )
          .join('|')
      : '';

    const isSfMidWeekHealthyAdd = p => {
      if (shouldBlankEarlyWeek) return false;
      const refNote = pickMeaningfulInjuryComment(p.health.longComment, p.health.shortComment, p.health.irBeatNote);
      const priorAbs = derivePriorWeekAbsenceProfile({
        weeklyHistory: p.health.weeklyHistory2026 || [],
        currentWeek,
        byeWeek,
        beatNote: refNote
      });
      return isMidWeekHealthyAdditionRow({
        name: p.name,
        rosterBucket: p.rosterBucket || 'active',
        isIrReturnWindow: p.rosterBucket === 'ir' && Boolean(p.health.isPracticeWindowOpen),
        isPracticeWindowOpen: Boolean(p.health.isPracticeWindowOpen),
        isIrReturnQuestionable: Boolean(p.health.isIrReturnQuestionable),
        missedPriorGame: priorAbs.missedPriorGame,
        injuryType: p.health.injuryType || '',
        wed: p.health.wed || '-',
        thu: p.health.thu || '-',
        fri: p.health.fri || '-',
        playBadgeLabel: p.health.playBadgeLabel || ''
      });
    };

    const computePriorDayProb = p => {
      if (shouldBlankEarlyWeek) return null;
      const w = p.health.wed && p.health.wed !== '-' ? p.health.wed : '-';
      const t = p.health.thu && p.health.thu !== '-' ? p.health.thu : '-';
      const f = p.health.fri && p.health.fri !== '-' ? p.health.fri : '-';
      const filledCount = [w, t, f].filter(v => v !== '-').length;
      if (filledCount === 1 && isSfMidWeekHealthyAdd(p)) {
        return 99;
      }
      const isSingleDayPreReportReturn = filledCount === 1 && Boolean(p.health.hasPreReportPracticeReturn);
      if (filledCount < 2 && !isSingleDayPreReportReturn) return null;
      const prevW = w;
      const prevT = isSingleDayPreReportReturn ? t : f !== '-' ? t : '-';
      const prevF = '-';
      const hadPriorRestriction =
        /^(?:dnp|lp|limited|did not)/i.test(prevW) || /^(?:dnp|lp|limited|did not)/i.test(prevT);
      const rawSt = String(p.health.status || '');
      const priorStatus =
        p.rosterBucket === 'ir'
          ? rawSt || 'IR — 21-Day Window Open'
          : hadPriorRestriction && /^(?:active|no designation|cleared|out|doubtful)/i.test(rawSt)
            ? 'Questionable'
            : rawSt || 'Questionable';
      const refNote = pickMeaningfulInjuryComment(p.health.longComment, p.health.shortComment, p.health.irBeatNote);
      const priorAbs = derivePriorWeekAbsenceProfile({
        weeklyHistory: p.health.weeklyHistory2026 || [],
        currentWeek,
        byeWeek,
        beatNote: refNote
      });
      const priorCalc = computePlayerPlayProbability({
        name: p.name,
        position: p.position,
        experienceYears: p.experienceYears ?? null,
        snapPct: p.primarySnapPct ?? null,
        gameStatus: priorStatus,
        rosterBucket: p.rosterBucket || 'active',
        isPracticeWindowOpen: Boolean(p.health.isPracticeWindowOpen),
        isIrReturnQuestionable: Boolean(p.health.isIrReturnQuestionable),
        isSeasonEnding: Boolean(p.health.isSeasonEnding),
        sustainedInLastGame: Boolean(p.health.sustainedInLastGame),
        exitedPriorGameWithoutReturn: Boolean(p.health.exitedPriorGameWithoutReturn),
        missedPriorGame: priorAbs.missedPriorGame,
        consecutiveMissedGames: priorAbs.consecutiveMissedGames,
        priorWeekPracticed: priorAbs.priorWeekPracticed,
        fantasyStatusAbbr: p.health.fantasyStatusAbbr || '',
        injuryType: p.health.injuryType || '',
        wed: prevW,
        thu: prevT,
        fri: prevF,
        hasSideFieldRehab: Boolean(p.health.hasSideFieldRehab),
        beatNote: '',
        designatedDateIso: p.health.designatedDateIso || '',
        kickoffIso: upcomingKickoffIso,
        nowMs,
        schedule,
        seasonConcluded,
        weeklyHistory: p.health.weeklyHistory2026 || [],
        weeklyLog: p.weeklyLog2026 || [],
        earliestEligibleWeek: p.health.earliestEligibleWeek ?? null,
        currentWeek,
        byeWeek,
        upcomingOppName,
        upcomingOppAbbr,
        blurbDateIso: p.health.blurbDateIso || null,
        lastCompletedGameKickoffMs,
        rosterPlayerNames
      });
      return Number.isFinite(priorCalc?.probabilityPct) ? priorCalc.probabilityPct : null;
    };

    appData.health.practiceReport = rosterPlayers
      .filter(p => p.health?.isOnPracticeReport)
      .sort(
        (a, b) =>
          (a.health.playProbabilityPct ?? 99) - (b.health.playProbabilityPct ?? 99) ||
          (b.capHit2026 || 0) - (a.capHit2026 || 0)
      )
      .map(p => {
        const wedVal = shouldBlankEarlyWeek ? '-' : p.health.wed || '-';
        const thuVal = shouldBlankEarlyWeek ? '-' : p.health.thu || '-';
        const friVal = shouldBlankEarlyWeek ? '-' : p.health.fri || '-';
        const filledSlots = [wedVal, thuVal, friVal].filter(v => v !== '-').length;
        return {
          playerId: p.id,
          name: p.name,
          position: p.position,
          jersey: p.jersey,
          headshotUrl: p.headshotUrl || '',
          rosterBucket: p.rosterBucket || 'active',
          isIrReturnWindow: p.rosterBucket === 'ir' && Boolean(p.health.isPracticeWindowOpen),
          isRecentIrPlacement: p.rosterBucket === 'ir' && Boolean(p.health.isRecentIrPlacement),
          ...(p.health.irPlacedDateIso ? { irPlacedDateIso: p.health.irPlacedDateIso } : {}),
          ...(p.health.placedBeforeWeek != null ? { placedBeforeWeek: p.health.placedBeforeWeek } : {}),
          sustainedInLastGame: Boolean(p.health.sustainedInLastGame),
          wed: wedVal,
          thu: thuVal,
          fri: friVal,
          estimatedSlots: {
            wed: Boolean(!shouldBlankEarlyWeek && p.health._estimatedSlots?.wed && wedVal !== '-'),
            thu: Boolean(!shouldBlankEarlyWeek && p.health._estimatedSlots?.thu && thuVal !== '-'),
            fri: Boolean(!shouldBlankEarlyWeek && p.health._estimatedSlots?.fri && friVal !== '-')
          },
          ...(p.health._supersededEstSlots ? { _supersededEstSlots: { ...p.health._supersededEstSlots } } : {}),
          injuryType:
            p.health.injuryType ||
            (p.health.wed === 'Vet Rest'
              ? 'NIR - Veteran Rest'
              : /^(?:active|no designation)/i.test(String(p.health.status || '').trim())
                ? 'Cleared — No Designation'
                : 'Undisclosed'),
          gameStatus: p.health.status,
          playProbabilityPct: p.health.playProbabilityPct,
          priorDayPlayProbabilityPct: computePriorDayProb(p),
          hasPreReportPracticeReturnDelta: Boolean(!shouldBlankEarlyWeek && filledSlots === 1 && p.health.hasPreReportPracticeReturn),
          isMidWeekAdditionDelta: Boolean(filledSlots === 1 && isSfMidWeekHealthyAdd(p)),
          playBadgeLabel: p.health.playBadgeLabel,
          archetypeNote: p.health.archetypeNote || '',
          factors: p.health.factors || [],
          beatComment: pickMeaningfulInjuryComment(p.health.longComment, p.health.shortComment, p.health.irBeatNote)
        };
      });

    const nextReportSig = appData.health.practiceReport
      .map(
        r =>
          `${r.playerId || r.name}:${r.rosterBucket || 'active'}:${r.isRecentIrPlacement ? 1 : 0}:${r.playProbabilityPct}:${r.playBadgeLabel || ''}:${r.wed}${r.estimatedSlots?.wed ? '~' : ''}:${r.thu}${r.estimatedSlots?.thu ? '~' : ''}:${r.fri}${r.estimatedSlots?.fri ? '~' : ''}:${r.injuryType}`
      )
      .join('|');
    if (nextReportSig !== prevReportSig) {
      mutated = true;
    }

    if (Array.isArray(appData.health.irAndReserveTracker)) {
      appData.health.irAndReserveTracker = rankAppDataIrTrackerEntries(
        rosterPlayers
          .filter(p => p.rosterBucket === 'ir' || p.rosterBucket === 'suspended')
          .map(p => ({
            playerId: p.id,
            name: p.name,
            position: p.position,
            jersey: p.jersey,
            headshotUrl: p.headshotUrl || '',
            injuryType: p.health.injuryType || 'Undisclosed',
            status: p.health.isIrReturnQuestionable
              ? 'IR — 21-Day Window Open (Questionable)'
              : p.health.status || 'Injured Reserve',
            isSeasonEnding: Boolean(p.health.isSeasonEnding),
            isPracticeWindowOpen: Boolean(p.health.isPracticeWindowOpen),
            isPracticeWindowExpected: Boolean(p.health.isPracticeWindowExpected),
            isRecentIrPlacement: Boolean(p.health.isRecentIrPlacement),
            ...(p.health.irPlacedDateIso ? { irPlacedDateIso: p.health.irPlacedDateIso } : {}),
            wed: shouldBlankEarlyWeek ? '-' : p.health.wed || '-',
            thu: shouldBlankEarlyWeek ? '-' : p.health.thu || '-',
            fri: shouldBlankEarlyWeek ? '-' : p.health.fri || '-',
            estimatedSlots: {
              wed: Boolean(!shouldBlankEarlyWeek && p.health._estimatedSlots?.wed && p.health.wed && p.health.wed !== '-'),
              thu: Boolean(!shouldBlankEarlyWeek && p.health._estimatedSlots?.thu && p.health.thu && p.health.thu !== '-'),
              fri: Boolean(!shouldBlankEarlyWeek && p.health._estimatedSlots?.fri && p.health.fri && p.health.fri !== '-')
            },
            placedBeforeWeek: p.health.placedBeforeWeek ?? 1,
            earliestEligibleWeek: p.health.earliestEligibleWeek ?? null,
            projectedReturnWeek: p.health.projectedReturnWeek || 'TBD',
            byeWeekNote: p.health.byeWeekNote || '4-game NFL minimum requirement',
            playProbabilityPct: p.health.playProbabilityPct ?? 0,
            playBadgeLabel:
              p.health.playBadgeLabel ||
              (p.health.isSeasonEnding
                ? '0% • Out for Season'
                : p.rosterBucket === 'suspended'
                  ? '0% • Suspended'
                  : '0% • IR'),
            beatNote: pickMeaningfulInjuryComment(p.health.irBeatNote, p.health.longComment, p.health.shortComment)
          })),
        appData,
        { currentWeek }
      );
    }
  }

  // Synchronize Upcoming Opponent Injury Report, Practice Participation, Trending News & IR 21-Day Windows
  const umOppAbbrNorm = String(appData?.scheduleMatchup?.upcomingMatchup?.oppAbbr || '').toUpperCase();
  const oppHealth = appData?.scheduleMatchup?.upcomingMatchup?.opponentHealth;
  const oppHealthTeamNorm = String(oppHealth?.teamAbbr || '').toUpperCase();
  const oppHealthMatchesUpcoming = !oppHealthTeamNorm || !umOppAbbrNorm || oppHealthTeamNorm === umOppAbbrNorm;
  if (oppHealth && oppHealthMatchesUpcoming && !oppHealth.gameDayRoster?.isActive) {
    const oppWirePool = [];
    const seenOppWireKeys = new Set();
    const oppWireSources = [
      ...(Array.isArray(appData._oppNewsWire) ? appData._oppNewsWire : []),
      ...(Array.isArray(appData.liveGameDay?.oppWireItems) ? appData.liveGameDay.oppWireItems : []),
      ...eligibleSignalRawStream
    ];
    for (const srcItem of oppWireSources) {
      if (!srcItem || srcItem.isClickbait || srcItem.type === 'video') continue;
      const pubMs = parseFlexibleIsoMs(srcItem.publishedAt);
      if (pubMs === null || pubMs < preScanFloorMs || pubMs > nowMs + 3_600_000) continue;
      const gk = String(srcItem.id || srcItem.url || srcItem.fullText || srcItem.title || srcItem.headline || '')
        .toLowerCase()
        .slice(0, 110);
      if (!gk || seenOppWireKeys.has(gk)) continue;
      seenOppWireKeys.add(gk);
      oppWirePool.push(srcItem);
    }

    const oppRosterPool = [];
    const seenOppPoolKeys = new Set();
    for (const candidate of [
      ...(Array.isArray(oppHealth.injuryReport) ? oppHealth.injuryReport : []),
      ...(Array.isArray(oppHealth.activeRoster) ? oppHealth.activeRoster : []),
      ...(Array.isArray(oppHealth.keyStartersHealthy) ? oppHealth.keyStartersHealthy : [])
    ]) {
      const k = canonicalInjuryPlayerKey(candidate?.name || '');
      if (!k || seenOppPoolKeys.has(k)) continue;
      seenOppPoolKeys.add(k);
      const rawId = String(
        candidate.id ||
          candidate.playerId ||
          (String(candidate.espnUrl || '').match(/\/id\/(\d+)/)?.[1] || '') ||
          k
      );
      oppRosterPool.push({
        id: rawId,
        name: candidate.name,
        position: candidate.position || 'ATH',
        health: { injuryType: candidate.injuryType || '' }
      });
    }
    const oppPlayerNames = oppRosterPool.map(p => p.name).filter(Boolean);
    const oppSharedSurnames = computeSharedRosterSurnames(oppRosterPool);

    const oppLivePracMap =
      oppWirePool.length > 0 && oppRosterPool.length > 0
        ? extractLivePracticeParticipationFromWire({
            newsItems: oppWirePool,
            rosterPlayers: oppRosterPool,
            kickoffIso: upcomingKickoffIso,
            lastCompletedGameEndMs,
            nowMs,
            seasonYear,
            currentWeek
          })
        : new Map();
    const oppPracByKey = new Map();
    for (const oppP of oppRosterPool) {
      const pr = oppLivePracMap.get(oppP.id);
      if (pr) oppPracByKey.set(canonicalInjuryPlayerKey(oppP.name), pr);
    }

    if (Array.isArray(oppHealth.injuryReport) && oppWirePool.length > 0) {
      const priorOppCompletedWk = currentWeek > 1 ? currentWeek - 1 : null;
      for (const oppRow of oppHealth.injuryReport) {
        if (!oppRow?.name || oppRow.rosterBucket === 'ir' || oppRow.isIrReturnWindow) continue;
        const rowKey = canonicalInjuryPlayerKey(oppRow.name);
        const oppPid = String(
          oppRow.id ||
            oppRow.playerId ||
            (String(oppRow.espnUrl || '').match(/\/id\/(\d+)/)?.[1] || '')
        );
        const wirePrac = oppPracByKey.get(rowKey) || null;
        let oppPracChanged = false;
        if (wirePrac) {
          if (!oppRow._slotPubMs || typeof oppRow._slotPubMs !== 'object') {
            oppRow._slotPubMs = { wed: 0, thu: 0, fri: 0 };
          }
          if (!oppRow.estimatedSlots || typeof oppRow.estimatedSlots !== 'object') {
            oppRow.estimatedSlots = { wed: false, thu: false, fri: false };
          } else {
            oppRow.estimatedSlots = { wed: false, thu: false, fri: false, ...oppRow.estimatedSlots };
          }
          if (!oppRow._officialSlots || typeof oppRow._officialSlots !== 'object') {
            oppRow._officialSlots = {};
          }
          for (const slot of ['wed', 'thu', 'fri']) {
            const candVal = wirePrac[slot];
            const candMs = wirePrac.slotPubMs?.[slot] || 0;
            const candIsEst = wirePrac.slotEstimated?.[slot] !== false;
            const prevMs = oppRow._slotPubMs[slot] || 0;
            const isOffProt = Boolean(oppRow._officialSlots?.[slot]) && oppRow[slot] && oppRow[slot] !== '-';
            const upgradesEst = !candIsEst && Boolean(oppRow.estimatedSlots?.[slot]);
            const upgradesEstByConsensus =
              Boolean(oppRow.estimatedSlots?.[slot]) &&
              oppRow[slot] !== candVal &&
              (wirePrac.slotAuthority?.[slot] || 0) >= 1.5;
            const upgradesCacheRestoredOppEst =
              Boolean(oppRow.estimatedSlots?.[slot]) &&
              Boolean(oppRow._estimatedFromCache?.[slot]) &&
              oppRow[slot] !== candVal;
            if (
              candVal &&
              !isOffProt &&
              (!oppRow[slot] ||
                oppRow[slot] === '-' ||
                upgradesEst ||
                upgradesEstByConsensus ||
                upgradesCacheRestoredOppEst ||
                (candMs > 0 && candMs > prevMs && oppRow[slot] !== candVal))
            ) {
              oppRow[slot] = candVal;
              oppRow.estimatedSlots[slot] = candIsEst;
              if (oppRow._estimatedFromCache) {
                oppRow._estimatedFromCache[slot] = false;
              }
              if (!candIsEst) oppRow._officialSlots[slot] = true;
              if (candMs > 0) oppRow._slotPubMs[slot] = candMs;
              oppPracChanged = true;
              mutated = true;
            }
            const oppObsPracMs = wirePrac.practicedObservedSlots?.[slot] || 0;
            if (
              oppObsPracMs > 0 &&
              !isOffProt &&
              oppRow[slot] === 'DNP' &&
              Boolean(oppRow.estimatedSlots?.[slot]) &&
              oppObsPracMs >= prevMs
            ) {
              oppRow[slot] = '-';
              oppRow.estimatedSlots[slot] = false;
              if (!oppRow._supersededEstSlots || typeof oppRow._supersededEstSlots !== 'object') {
                oppRow._supersededEstSlots = {};
              }
              oppRow._supersededEstSlots[slot] = true;
              oppRow._slotPubMs[slot] = oppObsPracMs;
              oppPracChanged = true;
              mutated = true;
            }
          }
          if (
            wirePrac.injuryType &&
            (!oppRow.injuryType ||
              oppRow.injuryType === 'Undisclosed' ||
              (!isRestOrPersonalInjuryLabel(wirePrac.injuryType) && isRestOrPersonalInjuryLabel(oppRow.injuryType)))
          ) {
            oppRow.injuryType = wirePrac.injuryType;
            oppPracChanged = true;
            mutated = true;
          }
        }

        const oppExistingInj = String(oppRow.injuryType || '').trim();
        const oppHasExistingVerifiedInjury = Boolean(
          ['out', 'doubtful', 'questionable'].includes(String(oppRow.gameStatus || '').trim().toLowerCase()) ||
            (oppExistingInj && !isRestOrPersonalInjuryLabel(oppExistingInj) && !/^undisclosed$/i.test(oppExistingInj))
        );
        const oppNewsSig = evaluateCorroboratedNewsInjurySignal({
          playerName: oppRow.name,
          playerId: oppPid,
          rosterBucket: oppRow.isIrReturnQuestionable ? 'ir' : 'active',
          newsItems: oppWirePool,
          rosterPlayerNames: oppPlayerNames,
          sharedSurnames: oppSharedSurnames,
          nowMs,
          windowStartMs: lastCompletedGameEndMs,
          lastCompletedGameKickoffMs,
          lastCompletedWeek: priorOppCompletedWk,
          priorWeekInjuryType: oppRow.injuryType || '',
          hasExistingInjury: oppHasExistingVerifiedInjury
        });

        const bestOppNote = wirePrac?.latestNote || oppNewsSig.leadClause || '';
        if (bestOppNote && isBareStatusPlaceholderComment(oppRow.longComment)) {
          oppRow.longComment = bestOppNote;
          if (isBareStatusPlaceholderComment(oppRow.shortComment)) {
            oppRow.shortComment = bestOppNote;
          }
          mutated = true;
        }

        if (oppNewsSig.hasOfficialPlacedOnIr) {
          const placedIso =
            oppRow.irPlacedDateIso ||
            (oppNewsSig.placedOnIrPubMs > 0 ? new Date(oppNewsSig.placedOnIrPubMs).toISOString() : null);
          const oppPlacedBeforeWk =
            oppRow.placedBeforeWeek ??
            (placedIso ? resolvePlacedBeforeWeekFromDate(placedIso, schedule, currentWeek) : null);
          const oppRecentEval = evaluateRecentIrInjuryReportWindow({
            rosterBucket: 'ir',
            status: oppNewsSig.placedOnIrIsSeasonEnding ? 'Season-Ending IR' : 'Injured Reserve',
            fantasyStatusAbbr: 'IR',
            isPracticeWindowOpen: false,
            irPlacedDateIso: placedIso,
            placedBeforeWeek: oppPlacedBeforeWk,
            schedule,
            currentWeek,
            nowMs,
            seasonConcluded
          });
          const isSe = Boolean(oppNewsSig.placedOnIrIsSeasonEnding);
          oppRow.rosterBucket = 'ir';
          oppRow.isRecentIrPlacement = oppRecentEval.shouldStayOnReport;
          if (placedIso) oppRow.irPlacedDateIso = placedIso;
          if (oppPlacedBeforeWk != null) oppRow.placedBeforeWeek = oppPlacedBeforeWk;
          oppRow.isSeasonEnding = isSe;
          oppRow.isPracticeWindowOpen = false;
          oppRow.isIrReturnWindow = false;
          oppRow.isIrReturnQuestionable = false;
          oppRow.wed = '-';
          oppRow.thu = '-';
          oppRow.fri = '-';
          oppRow.gameStatus = isSe ? 'Season-Ending IR' : 'Injured Reserve';
          oppRow.playProbabilityPct = 0;
          oppRow.playTier = 'OUT';
          oppRow.playBadgeLabel = isSe ? '0% • Out for Season' : '0% • IR';
          oppRow.factors = [
            isSe
              ? 'Season-ending Injured Reserve — ineligible to return this season'
              : 'Placed on Injured Reserve — must miss at least 4 games before 21-day practice window can open'
          ];
          if (oppNewsSig.placedOnIrClause) {
            oppRow.longComment = oppNewsSig.placedOnIrClause;
            oppRow.shortComment = oppNewsSig.placedOnIrClause;
          }
          if (Array.isArray(oppHealth.irReserve)) {
            const existsInOppIr = oppHealth.irReserve.some(ir => canonicalInjuryPlayerKey(ir?.name) === rowKey);
            if (!existsInOppIr) {
              oppHealth.irReserve.push({
                playerId: oppPid || undefined,
                name: oppRow.name,
                position: oppRow.position || 'ATH',
                jersey: oppRow.jersey ?? null,
                headshotUrl: oppRow.headshotUrl || '',
                espnUrl: oppRow.espnUrl || '',
                snapPct: oppRow.snapPct ?? null,
                status: oppRow.gameStatus,
                injuryType: oppRow.injuryType || 'Injured Reserve',
                isSeasonEnding: isSe,
                isPracticeWindowOpen: false,
                isRecentIrPlacement: oppRecentEval.shouldStayOnReport,
                ...(placedIso ? { irPlacedDateIso: placedIso } : {}),
                ...(oppPlacedBeforeWk != null ? { placedBeforeWeek: oppPlacedBeforeWk } : {}),
                projectedReturnWeek: isSe ? 'Out for Season' : 'TBD (4-game min)',
                beatNote: oppRow.longComment || oppRow.shortComment || '',
                playProbabilityPct: 0,
                playBadgeLabel: oppRow.playBadgeLabel
              });
            }
          }
          mutated = true;
          continue;
        }

        if (oppPracChanged || oppNewsSig.hasSignal) {
          const stClean =
            oppRow.gameStatus === 'No Designation (Cleared)'
              ? 'Active'
              : oppRow.gameStatus === 'IR Return Window (Q)'
                ? 'Questionable'
                : oppRow.gameStatus || 'Questionable';
          const isOppEarlyPre =
            (oppRow.wed === '-' || !oppRow.wed) &&
            (oppRow.thu === '-' || !oppRow.thu) &&
            (oppRow.fri === '-' || !oppRow.fri);
          const oppCombinedNote = pickMeaningfulInjuryComment(oppRow.longComment, oppRow.shortComment);
          const oppNoteForModel =
            isOppEarlyPre && stClean.toLowerCase() !== 'out'
              ? oppCombinedNote.replace(
                  /\b(is inactive|was inactive|officially inactive|ruled out|will not play|won't play|is out for|will miss (?:his |a )?[a-z0-9 -]*(?:game|contest|matchup|tilt|clash)|missing (?:a |his )?[a-z0-9 -]*(?:game|contest|matchup|tilt|clash)|miss(?:ing)? (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)'?s?|inactive (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|inactive for (?:sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/gi,
                  'sidelined previously'
                )
              : oppCombinedNote;

          const oppProb = computePlayerPlayProbability({
            name: oppRow.name,
            position: oppRow.position || 'ATH',
            snapPct: oppRow.snapPct ?? null,
            isStarter: Boolean(oppRow.isStarter),
            gameStatus: stClean,
            rosterBucket: oppRow.isIrReturnQuestionable ? 'ir' : 'active',
            isIrReturnQuestionable: Boolean(oppRow.isIrReturnQuestionable),
            injuryType: oppRow.injuryType || '',
            wed: oppRow.wed || '-',
            thu: oppRow.thu || '-',
            fri: oppRow.fri || '-',
            estimatedSlots: oppRow.estimatedSlots || null,
            beatNote: oppNoteForModel,
            kickoffIso: upcomingKickoffIso,
            nowMs,
            blurbDateIso: oppRow.blurbDateIso || null,
            currentWeek,
            rosterPlayerNames: oppPlayerNames,
            corroboratedNewsSignal: oppNewsSig
          });

          if (
            oppNewsSig.signalType === 'RULED_OUT_WEEK' &&
            oppNewsSig.confidence >= 0.6 &&
            oppProb.probabilityPct === 0 &&
            oppRow.gameStatus !== 'Out'
          ) {
            oppRow.gameStatus = 'Out';
            mutated = true;
          }
          if (
            oppRow.playProbabilityPct !== oppProb.probabilityPct ||
            oppRow.playBadgeLabel !== oppProb.badgeLabel
          ) {
            mutated = true;
          }
          oppRow.playProbabilityPct = oppProb.probabilityPct;
          oppRow.playTier = oppProb.tier;
          oppRow.playBadgeLabel = oppProb.badgeLabel;
          oppRow.factors = oppProb.factors || [];
          oppRow.hasPreReportPracticeReturn = Boolean(oppProb.appliedPreReportPracticeReturn);
        }
      }

      // Promote newly injured/downgraded active opponent starters surfaced by corroborated insider/RotoWire news
      const existingOppReportKeys = new Set(oppHealth.injuryReport.map(r => canonicalInjuryPlayerKey(r?.name || '')));
      const oppActiveCandidates = [
        ...(Array.isArray(oppHealth.keyStartersHealthy) ? oppHealth.keyStartersHealthy : []),
        ...(Array.isArray(oppHealth.activeRoster) ? oppHealth.activeRoster : [])
      ];
      const promotedOppKeys = new Set();
      for (const cand of oppActiveCandidates) {
        const ck = canonicalInjuryPlayerKey(cand?.name || '');
        if (!ck || existingOppReportKeys.has(ck) || promotedOppKeys.has(ck)) continue;
        const candPid = String(cand.id || cand.playerId || (String(cand.espnUrl || '').match(/\/id\/(\d+)/)?.[1] || ''));
        const candSig = evaluateCorroboratedNewsInjurySignal({
          playerName: cand.name,
          playerId: candPid,
          rosterBucket: 'active',
          newsItems: oppWirePool,
          rosterPlayerNames: oppPlayerNames,
          sharedSurnames: oppSharedSurnames,
          nowMs,
          windowStartMs: lastCompletedGameEndMs,
          lastCompletedGameKickoffMs,
          lastCompletedWeek: priorOppCompletedWk
        });
        const shouldPromoteOpp =
          candSig.hasSignal &&
          !hasAffirmativeStarterSignal(candSig.leadClause || '') &&
          candSig.confidence >= 0.48 &&
          (candSig.signalType === 'RULED_OUT_WEEK' ||
            candSig.signalType === 'UNLIKELY_THIS_WEEK' ||
            (candSig.signalType === 'TRENDING_DOWNWARD' && (candSig.hasLateSetback || Boolean(candSig.inferredInjuryType))) ||
            (candSig.signalType === 'SUSTAINED_IN_GAME_INJURY' && Boolean(candSig.inferredInjuryType)));
        if (!shouldPromoteOpp) continue;

        const oppOfficialCovered = oppHealth._officialCoveredSlots || {};
        const wirePrac = oppPracByKey.get(ck) || null;
        const newSt =
          candSig.signalType === 'RULED_OUT_WEEK' && candSig.confidence >= 0.6
            ? 'Out'
            : candSig.isMultiWeekOrSurgery
              ? 'Doubtful'
              : 'Questionable';
        const newInj = wirePrac?.injuryType || candSig.inferredInjuryType || 'Undisclosed';
        const newWed = !oppOfficialCovered.wed && wirePrac?.wed ? wirePrac.wed : '-';
        const newThu = !oppOfficialCovered.thu && wirePrac?.thu ? wirePrac.thu : '-';
        const newFri = !oppOfficialCovered.fri && wirePrac?.fri ? wirePrac.fri : '-';
        const newProb = computePlayerPlayProbability({
          name: cand.name,
          position: cand.position || 'ATH',
          snapPct: cand.snapPct ?? null,
          gameStatus: newSt,
          rosterBucket: 'active',
          injuryType: newInj,
          wed: newWed,
          thu: newThu,
          fri: newFri,
          beatNote: candSig.leadClause || '',
          kickoffIso: upcomingKickoffIso,
          nowMs,
          currentWeek,
          rosterPlayerNames: oppPlayerNames,
          corroboratedNewsSignal: candSig
        });
        oppHealth.injuryReport.push({
          id: candPid || undefined,
          name: cand.name,
          position: cand.position || 'ATH',
          unit: cand.unit || 'Active',
          jersey: cand.jersey ?? null,
          headshotUrl: cand.headshotUrl || '',
          espnUrl: cand.espnUrl || '',
          snapPct: cand.snapPct ?? null,
          wed: newWed,
          thu: newThu,
          fri: newFri,
          estimatedSlots: {
            wed: Boolean(newWed !== '-' && wirePrac?.slotEstimated?.wed !== false),
            thu: Boolean(newThu !== '-' && wirePrac?.slotEstimated?.thu !== false),
            fri: Boolean(newFri !== '-' && wirePrac?.slotEstimated?.fri !== false)
          },
          injuryType: newInj,
          gameStatus: newSt,
          shortComment: candSig.leadClause || '',
          longComment: candSig.leadClause || '',
          isStarter: cand.isStarter !== false,
          isIrReturnQuestionable: false,
          playProbabilityPct: newProb.probabilityPct,
          playTier: newProb.tier,
          playBadgeLabel: newProb.badgeLabel,
          factors: newProb.factors || [],
          archetypeNote: newProb.priorUsed?.archetypeNote || ''
        });
        promotedOppKeys.add(ck);
        existingOppReportKeys.add(ck);
        mutated = true;
      }
      if (promotedOppKeys.size > 0 && Array.isArray(oppHealth.keyStartersHealthy)) {
        oppHealth.keyStartersHealthy = oppHealth.keyStartersHealthy.filter(
          st => !promotedOppKeys.has(canonicalInjuryPlayerKey(st?.name || ''))
        );
      }
    }

    // Populate deterministic prior-day play probabilities on ALL opponent injury report rows
    // (even when oppWirePool is empty / offline) for parity with 49ers Health +/- % delta chips.
    if (Array.isArray(oppHealth.injuryReport)) {
      for (const oppRow of oppHealth.injuryReport) {
        if (!oppRow || !oppRow.name) continue;
        const filledOppSlots = [oppRow.wed, oppRow.thu, oppRow.fri].filter(
          v => v && v !== '-' && v !== '—'
        ).length;
        oppRow.priorDayPlayProbabilityPct = computeOpponentPriorDayPlayProbability(oppRow, {
          currentWeek,
          kickoffIso: upcomingKickoffIso,
          nowMs,
          rosterPlayerNames: oppPlayerNames
        });
        oppRow.hasPreReportPracticeReturnDelta = Boolean(
          filledOppSlots === 1 && oppRow.hasPreReportPracticeReturn
        );
        oppRow.isMidWeekAdditionDelta = Boolean(
          filledOppSlots === 1 && isMidWeekHealthyAdditionRow(oppRow)
        );
      }
    }

    if (Array.isArray(oppHealth.irReserve)) {
      for (const oppIr of oppHealth.irReserve) {
        if (!oppIr) continue;
        const oppRecentEval = evaluateRecentIrInjuryReportWindow({
          rosterBucket: 'ir',
          status: oppIr.status || 'Injured Reserve',
          fantasyStatusAbbr: oppIr.fantasyStatusAbbr || '',
          isPracticeWindowOpen: Boolean(oppIr.isPracticeWindowOpen),
          irPlacedDateIso: oppIr.irPlacedDateIso || null,
          placedBeforeWeek: oppIr.placedBeforeWeek ?? null,
          schedule,
          currentWeek,
          nowMs,
          seasonConcluded
        });
        oppIr.isRecentIrPlacement = oppRecentEval.shouldStayOnReport;
        if (Array.isArray(oppHealth.injuryReport) && !oppIr.isPracticeWindowOpen) {
          const oppIrKey = canonicalInjuryPlayerKey(oppIr.name);
          const existingIdx = oppHealth.injuryReport.findIndex(
            r => canonicalInjuryPlayerKey(r?.name) === oppIrKey
          );
          if (oppRecentEval.shouldStayOnReport && existingIdx < 0) {
            oppHealth.injuryReport.push({
              name: oppIr.name,
              position: oppIr.position || 'ATH',
              jersey: oppIr.jersey ?? null,
              headshotUrl: oppIr.headshotUrl || '',
              espnUrl: oppIr.espnUrl || '',
              snapPct: oppIr.snapPct ?? null,
              rosterBucket: 'ir',
              isSeasonEnding: Boolean(oppIr.isSeasonEnding),
              isPracticeWindowOpen: false,
              isIrReturnWindow: false,
              isIrReturnQuestionable: false,
              isRecentIrPlacement: true,
              ...(oppIr.irPlacedDateIso ? { irPlacedDateIso: oppIr.irPlacedDateIso } : {}),
              ...(oppIr.placedBeforeWeek != null ? { placedBeforeWeek: oppIr.placedBeforeWeek } : {}),
              wed: '-',
              thu: '-',
              fri: '-',
              injuryType: oppIr.injuryType || 'Injured Reserve',
              gameStatus: oppIr.status || (oppIr.isSeasonEnding ? 'Season-Ending IR' : 'Injured Reserve'),
              shortComment: oppIr.beatNote || '',
              longComment: oppIr.beatNote || '',
              playProbabilityPct: 0,
              playTier: 'OUT',
              playBadgeLabel: oppIr.isSeasonEnding ? '0% • Out for Season' : '0% • IR',
              factors: [
                oppIr.isSeasonEnding
                  ? 'Season-ending Injured Reserve — ineligible to return this season'
                  : 'Placed on Injured Reserve — must miss at least 4 games before 21-day practice window can open'
              ]
            });
            mutated = true;
          } else if (
            !oppRecentEval.shouldStayOnReport &&
            existingIdx >= 0 &&
            oppHealth.injuryReport[existingIdx]?.isRecentIrPlacement &&
            !oppHealth.injuryReport[existingIdx]?.isIrReturnWindow
          ) {
            oppHealth.injuryReport.splice(existingIdx, 1);
            mutated = true;
          }
        }
        if (oppIr.isSeasonEnding) continue;
        if (/\bnot\s+(?:yet\s+)?ready\s+to\s+return\s+to\s+practice\b/i.test(String(oppIr.beatNote || ''))) {
          if (oppIr.isPracticeWindowOpen) {
            oppIr.isPracticeWindowOpen = false;
            oppIr.status = 'Injured Reserve';
            if (/Activation Window/i.test(String(oppIr.projectedReturnWeek || ''))) {
              oppIr.projectedReturnWeek = 'TBD (21d Window Not Open)';
            }
            mutated = true;
          }
        }
        const oppIrSig =
          oppWirePool.length > 0
            ? evaluateCorroboratedNewsInjurySignal({
                playerName: oppIr.name,
                rosterBucket: 'ir',
                newsItems: oppWirePool,
                rosterPlayerNames: oppPlayerNames,
                sharedSurnames: oppSharedSurnames,
                nowMs,
                windowStartMs: lastCompletedGameEndMs,
                lastCompletedGameKickoffMs
              })
            : null;
        if (oppIrSig?.hasOfficialTxDesignation && !oppIr.isPracticeWindowOpen) {
          oppIr.isPracticeWindowOpen = true;
          oppIr.status = 'IR — 21-Day Window Open';
          oppIr.projectedReturnWeek = `Week ${currentWeek} Activation Window`;
          mutated = true;
        }
        if (oppIr.isPracticeWindowOpen || (oppIr.playProbabilityPct || 0) > 0) {
          const oppIrProb = computePlayerPlayProbability({
            name: oppIr.name,
            position: oppIr.position || 'ATH',
            snapPct: oppIr.snapPct ?? null,
            gameStatus: oppIr.status || 'Injured Reserve',
            rosterBucket: 'ir',
            isPracticeWindowOpen: Boolean(oppIr.isPracticeWindowOpen),
            isSeasonEnding: false,
            injuryType: oppIr.injuryType || '',
            wed: oppIr.wed || '-',
            thu: oppIr.thu || '-',
            fri: oppIr.fri || '-',
            beatNote: oppIr.beatNote || '',
            designatedDateIso: oppIr.designatedDateIso || '',
            kickoffIso: upcomingKickoffIso,
            nowMs,
            schedule,
            currentWeek,
            upcomingOppName: resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig()).fullName,
            upcomingOppAbbr: resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig()).abbr,
            lastCompletedGameKickoffMs,
            corroboratedNewsSignal: oppIrSig
          });
          if (
            oppIr.playProbabilityPct !== oppIrProb.probabilityPct ||
            oppIr.playBadgeLabel !== oppIrProb.badgeLabel
          ) {
            oppIr.playProbabilityPct = oppIrProb.probabilityPct;
            oppIr.playBadgeLabel = oppIrProb.badgeLabel;
            mutated = true;
          }
          if (Array.isArray(oppHealth.injuryReport)) {
            const oppIrKey = canonicalInjuryPlayerKey(oppIr.name);
            const existingIdx = oppHealth.injuryReport.findIndex(
              r => canonicalInjuryPlayerKey(r?.name) === oppIrKey
            );
            if (oppIr.isPracticeWindowOpen && oppIrProb.probabilityPct > 0) {
              const irInjRow = {
                ...(existingIdx >= 0 ? oppHealth.injuryReport[existingIdx] : {}),
                name: oppIr.name,
                position: oppIr.position || 'ATH',
                jersey: oppIr.jersey ?? null,
                headshotUrl: oppIr.headshotUrl || '',
                espnUrl: oppIr.espnUrl || '',
                snapPct: oppIr.snapPct ?? null,
                rosterBucket: 'ir',
                isPracticeWindowOpen: true,
                isIrReturnWindow: true,
                isIrReturnQuestionable: true,
                wed: oppIr.wed || '-',
                thu: oppIr.thu || '-',
                fri: oppIr.fri || '-',
                injuryType: oppIr.injuryType || 'Injured Reserve',
                gameStatus: oppIr.status || 'IR — 21-Day Window Open',
                shortComment: oppIr.beatNote || '',
                longComment: oppIr.beatNote || '',
                playProbabilityPct: oppIrProb.probabilityPct,
                playTier: oppIrProb.tier,
                playBadgeLabel: oppIrProb.badgeLabel,
                factors: oppIrProb.factors || []
              };
              if (existingIdx >= 0) {
                oppHealth.injuryReport[existingIdx] = irInjRow;
              } else {
                oppHealth.injuryReport.push(irInjRow);
                mutated = true;
              }
            } else if (
              existingIdx >= 0 &&
              !oppRecentEval.shouldStayOnReport &&
              (oppHealth.injuryReport[existingIdx]?.rosterBucket === 'ir' ||
                oppHealth.injuryReport[existingIdx]?.isIrReturnWindow ||
                oppHealth.injuryReport[existingIdx]?.isPracticeWindowOpen)
            ) {
              oppHealth.injuryReport.splice(existingIdx, 1);
              mutated = true;
            }
          }
        }
      }
    }
    if (Array.isArray(oppHealth.injuryReport)) {
      oppHealth.injuryReport.sort((a, b) => (a.playProbabilityPct ?? 99) - (b.playProbabilityPct ?? 99));
    }
    if (oppHealth.summary) {
      oppHealth.summary = computeTeamHealthSummary({
        injuryReport: oppHealth.injuryReport || [],
        irReserve: oppHealth.irReserve || [],
        totalStarters: oppHealth.summary.totalStarters || 22
      });
    }
  }

  // Keep Projected Active Depth Chart synchronized with updated play probabilities (with canonical-name fallback)
  if (Array.isArray(appData?.depthChart?.units)) {
    const byId = new Map(rosterPlayers.map(p => [String(p.id), p]));
    const byNormName = new Map();
    for (const p of rosterPlayers) {
      const nk = canonicalInjuryPlayerKey(p?.name || '');
      if (nk && !byNormName.has(nk)) byNormName.set(nk, p);
    }
    for (const unit of appData.depthChart.units) {
      for (const row of unit.rows || []) {
        if (!Array.isArray(row.baselineChain)) continue;
        row.baselineChain = row.baselineChain.map(entry => {
          const rp = byId.get(String(entry.playerId)) || byNormName.get(canonicalInjuryPlayerKey(entry.name || ''));
          if (!rp?.health) return entry;
          const prob = rp.health.playProbabilityPct ?? entry.playProbabilityPct ?? 95;
          const isAvailable =
            prob >= 40 &&
            (rp.rosterBucket === 'active' ||
              Boolean(rp.health.isIrReturnQuestionable) ||
              Boolean(rp.health.isPracticeWindowOpen));
          return {
            ...entry,
            playProbabilityPct: prob,
            statusBadge: rp.health.playBadgeLabel || entry.statusBadge,
            isAvailable
          };
        });
        row.projectedActiveChain = [
          ...row.baselineChain.filter(x => x.isAvailable).map(({ demotedDueToInjury: _d, ...rest }) => rest),
          ...row.baselineChain.filter(x => !x.isAvailable).map(x => ({ ...x, demotedDueToInjury: true }))
        ];
        row.starterPromoted =
          row.baselineChain.length > 1 &&
          row.projectedActiveChain[0]?.playerId !== row.baselineChain[0]?.playerId;
      }
    }
  }

  return mutated;
}

const SPECIAL_TEAMS_ONLY_POSITIONS = new Set(['PK', 'K', 'P', 'LS', 'H', 'KR', 'PR']);

/**
 * Canonical predicate determining whether an active/injured player counts among a club's
 * 22 offensive & defensive starters (shared between scorecard summary math and table row tags).
 */
export function isEffectiveOffDefStarter(player = {}) {
  if (!player || typeof player !== 'object') return false;
  const pos = String(player.position || '').trim().toUpperCase();
  const unit = String(player.unit || '').trim().toLowerCase();
  if (SPECIAL_TEAMS_ONLY_POSITIONS.has(pos) || unit === 'special teams') {
    return false;
  }

  const snap = Number.isFinite(Number(player.snapPct)) && player.snapPct !== null ? Number(player.snapPct) : null;
  if (player.isStarter === true) {
    // Guard against return specialists (e.g. KR1/PR1 WR4 with <35% offensive snaps) being tagged starter via ST depth chart
    if (snap !== null && snap > 0 && snap < 35 && ['WR', 'RB', 'CB', 'DB', 'S'].includes(pos)) {
      return false;
    }
    return true;
  }

  if (snap !== null && snap >= 58) return true;
  if (/\b(?:starter|pro bowl|all-pro|wr1|wr2|qb1|rb1|te1|cb1|lt|rt)\b/i.test(String(player.archetypeNote || ''))) {
    return true;
  }
  return false;
}

/**
 * Extracts a normalized player-name -> primarySnapPct map from a site `depth-chart.json`
 * (`{ units: [{ unitName, rows: [{ slotKey, baselineChain, projectedActiveChain }] }] }`).
 * Excludes Special Teams rows so ST snap percentages never bleed into Off/Def starter checks.
 */
export function extractDepthChartSnapPctMap(depthChartJson = null, normFn = null) {
  const norm =
    typeof normFn === 'function'
      ? normFn
      : s =>
          String(s || '')
            .toLowerCase()
            .replace(/\b(?:jr\.?|sr\.?|ii|iii|iv|v)\b/g, '')
            .replace(/[^a-z0-9]/g, '')
            .trim();
  const snapByKey = new Map();
  const units = Array.isArray(depthChartJson?.units) ? depthChartJson.units : [];
  for (const u of units) {
    if (String(u?.unitName || '').toLowerCase().includes('special')) continue;
    for (const row of u?.rows || []) {
      const slotKey = String(row?.slotKey || '').toLowerCase().trim();
      if (/^(?:pk|k|p|ls|h|pr|kr)\b/.test(slotKey)) continue;
      for (const chain of [row?.baselineChain, row?.projectedActiveChain]) {
        for (const p of Array.isArray(chain) ? chain : []) {
          const nk = norm(p?.name || '');
          const snap = Number(p?.primarySnapPct ?? p?.snapPct);
          if (!nk || !Number.isFinite(snap) || snap <= 0) continue;
          const prev = snapByKey.get(nk);
          if (prev == null || snap > prev) {
            snapByKey.set(nk, Math.round(snap));
          }
        }
      }
    }
  }
  return snapByKey;
}

/**
 * Selects up to 11 Offensive + 11 Defensive = 22 canonical starters (`allStarterNames`) AND
 * the complete set of all #1 listed Offensive/Defensive depth-chart starters (`listedStarterNames`,
 * including 12th base/sub-package starters such as NT, SLB, NB, WR3, or FB) from either:
 *   1. An ESPN `depthcharts` array (`[{ name, positions: { slot: { athletes: [...] } } }]`), OR
 *   2. A site `depth-chart.json` object (`{ units: [{ unitName, rows: [{ slotKey, baselineChain, projectedActiveChain }] }] }`).
 * Always excludes Special Teams units and specialist slots (`pk`, `k`, `p`, `ls`, `h`, `pr`, `kr`).
 */
export function select22OffDefStartersFromDepthChart(depthChartInput = [], getSnapPctByNormKey = null, normFn = null) {
  const norm =
    typeof normFn === 'function'
      ? normFn
      : s =>
          String(s || '')
            .toLowerCase()
            .replace(/\b(?:jr\.?|sr\.?|ii|iii|iv|v)\b/g, '')
            .replace(/[^a-z0-9]/g, '')
            .trim();

  const offSlotPriority = ['qb', 'rb', 'wr1', 'wr2', 'te', 'lt', 'lg', 'c', 'rg', 'rt', 'wr3', 'fb', 'dh'];
  const defSlotPriority = ['lde', 'rde', 'ldt', 'rdt', 'wlb', 'mlb', 'lilb', 'rilb', 'lcb', 'rcb', 'ss', 'fs', 'nb', 'slb', 'nt', 'lolb', 'rolb', 'db'];

  const offCandidates = new Map();
  const defCandidates = new Map();
  const slotByNormKey = new Map();

  const registerStarterCandidate = (starterName, slotKeyRaw, unitLabelLower, inlineSnap = null) => {
    const slotKey = String(slotKeyRaw || '').toLowerCase().trim();
    if (!slotKey || /^(?:pk|k|p|ls|h|pr|kr)\b/.test(slotKey)) return;
    const nk = norm(starterName);
    if (!nk) return;

    const lookedUpSnap = typeof getSnapPctByNormKey === 'function' ? getSnapPctByNormKey(nk) : null;
    const snapPct =
      lookedUpSnap !== null && lookedUpSnap !== undefined && Number.isFinite(Number(lookedUpSnap))
        ? Number(lookedUpSnap)
        : inlineSnap !== null && inlineSnap !== undefined && Number.isFinite(Number(inlineSnap))
          ? Number(inlineSnap)
          : null;

    const isDef =
      unitLabelLower.includes('def') ||
      /\b(?:3-4|4-3|nickel|base\s+d)\b/.test(unitLabelLower) ||
      /^(?:l|r)?(?:de|dt|nt|lb|ilb|olb|wlb|mlb|slb|cb|ss|fs|nb|db|edge|jack|leo|sam|mike|will)$/i.test(slotKey);

    const slotUpper = slotKey.toUpperCase();
    if (!slotByNormKey.has(nk)) {
      slotByNormKey.set(nk, /^(?:QB|RB|WR|TE)$/.test(slotUpper) ? `${slotUpper}1` : slotUpper);
    }

    if (isDef) {
      const prio = defSlotPriority.indexOf(slotKey);
      const prev = defCandidates.get(nk);
      const rankOrder = prio === -1 ? 99 : prio;
      if (!prev || rankOrder < prev.rankOrder) {
        defCandidates.set(nk, { nk, slotKey, snapPct, rankOrder });
      }
    } else {
      const prio = offSlotPriority.indexOf(slotKey);
      const prev = offCandidates.get(nk);
      const rankOrder = prio === -1 ? 99 : prio;
      if (!prev || rankOrder < prev.rankOrder) {
        offCandidates.set(nk, { nk, slotKey, snapPct, rankOrder });
      }
    }
  };

  if (Array.isArray(depthChartInput)) {
    for (const dc of depthChartInput) {
      const dcNameLower = String(dc?.name || '').toLowerCase();
      if (dcNameLower.includes('special')) continue;
      const positions = dc?.positions || {};

      for (const [slotKeyRaw, posObj] of Object.entries(positions)) {
        const starterName = posObj?.athletes?.[0]?.displayName || posObj?.athletes?.[0]?.fullName || '';
        registerStarterCandidate(starterName, slotKeyRaw, dcNameLower, null);
      }
    }
  } else if (depthChartInput && typeof depthChartInput === 'object') {
    if (Array.isArray(depthChartInput.depthchart)) {
      for (const dc of depthChartInput.depthchart) {
        const dcNameLower = String(dc?.name || '').toLowerCase();
        if (dcNameLower.includes('special')) continue;
        for (const [slotKeyRaw, posObj] of Object.entries(dc?.positions || {})) {
          const starterName = posObj?.athletes?.[0]?.displayName || posObj?.athletes?.[0]?.fullName || '';
          registerStarterCandidate(starterName, slotKeyRaw, dcNameLower, null);
        }
      }
    } else if (Array.isArray(depthChartInput.units)) {
      for (const u of depthChartInput.units) {
        const unitNameLower = String(u?.unitName || '').toLowerCase();
        if (unitNameLower.includes('special')) continue;
        for (const row of u?.rows || []) {
          const first =
            (Array.isArray(row?.baselineChain) && row.baselineChain[0]) ||
            (Array.isArray(row?.projectedActiveChain) && row.projectedActiveChain[0]) ||
            null;
          if (!first?.name) continue;
          registerStarterCandidate(
            first.name,
            row.slotKey || '',
            unitNameLower,
            first.primarySnapPct ?? first.snapPct ?? null
          );
        }
      }
    }
  }

  const pickTop11 = (candMap, coreLimit = 10) => {
    const all = [...candMap.values()].sort((a, b) => a.rankOrder - b.rankOrder);
    if (all.length <= 11) return new Set(all.map(x => x.nk));
    const locked = all.slice(0, coreLimit);
    const flex = all
      .slice(coreLimit)
      .sort((a, b) => (b.snapPct ?? -1) - (a.snapPct ?? -1) || a.rankOrder - b.rankOrder)
      .slice(0, 11 - locked.length);
    return new Set([...locked, ...flex].map(x => x.nk));
  };

  const offStarterNames = pickTop11(offCandidates, 10);
  const defStarterNames = pickTop11(defCandidates, 9);
  const allStarterNames = new Set([...offStarterNames, ...defStarterNames]);
  const listedOffStarterNames = new Set(offCandidates.keys());
  const listedDefStarterNames = new Set(defCandidates.keys());
  const listedStarterNames = new Set([...listedOffStarterNames, ...listedDefStarterNames]);
  return {
    allStarterNames,
    offStarterNames,
    defStarterNames,
    listedStarterNames,
    listedOffStarterNames,
    listedDefStarterNames,
    slotByNormKey
  };
}

/**
 * Deterministically computes the 4-card Team Health Scorecard summary from live injury & IR lists
 * so Availability Index, Starters Cleared (X/22), Questionable/Doubtful, and Ruled Out/IR are 100% consistent
 * across build-time data generation, live client ESPN overlays, and Game-Day [T-90m, Final) windows.
 */
export function computeTeamHealthSummary({
  injuryReport = [],
  irReserve = [],
  totalStarters = 22
} = {}) {
  const safeTotalStarters = Math.max(22, Number(totalStarters) || 22);
  const reportList = Array.isArray(injuryReport) ? injuryReport : [];
  const irList = Array.isArray(irReserve) ? irReserve : [];

  let ruledOutCount = 0;
  let doubtfulCount = 0;
  let longShotCount = 0;
  let doubtfulOrLongShotCount = 0;
  let gtdCount = 0;
  let clearedCount = 0;

  let startersOutCount = 0;
  let startersDoubtfulOnlyCount = 0;
  let startersLongShotCount = 0;
  let startersDoubtfulCount = 0;
  let startersQuestionableCount = 0;

  let starterAbsencePenalty = 0;
  let rotationAbsencePenalty = 0;

  const seenNames = new Set();
  for (const row of reportList) {
    const key = String(row?.name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    if (key && seenNames.has(key)) continue;
    if (key) seenNames.add(key);

    const prob = Number.isFinite(Number(row?.playProbabilityPct)) ? Number(row.playProbabilityPct) : 50;
    const statusStr = String(row?.gameStatus || '').trim();
    const tierStr = String(row?.playTier || row?.tier || '').toUpperCase();
    const isHealthyScratchRow =
      Boolean(row?.isHealthyScratch) ||
      tierStr === 'HEALTHY_SCRATCH' ||
      /\b(?:healthy\s+scratch|coach'?s?\s+decision)\b/i.test(statusStr);
    if (isHealthyScratchRow) {
      continue;
    }
    const isIrWindowRow =
      row?.rosterBucket === 'ir' ||
      Boolean(row?.isIrReturnWindow) ||
      Boolean(row?.isIrReturnQuestionable) ||
      Boolean(row?.isRecentIrPlacement) ||
      /\b(?:ir\b|injured\s+reserve|21-day\s+window|ir\s+return\s+window)\b/i.test(statusStr);
    const isStarter = !isIrWindowRow && isEffectiveOffDefStarter(row);

    const isCleared =
      /^(?:active|in\b|no designation|cleared)/i.test(statusStr) ||
      (prob >= 85 && !/^(?:out|inactive|doubtful|ir)/i.test(statusStr));
    const isOut = !isCleared && (prob === 0 || /^(?:out|inactive)\b/i.test(statusStr));
    // Avoid double-counting `0% • IR` players shown on the Weekly Injury Report during the 1-or-2-game
    // recent-IR grace window — they are already counted in `irCount` and priced in `irPenalty`!
    if (isIrWindowRow && isOut) {
      if (key) seenNames.delete(key);
      continue;
    }
    const isDoubtfulOnly = !isCleared && !isOut && prob < 20;
    const isLongShot = !isCleared && !isOut && !isDoubtfulOnly && prob < 50;
    const isGtd = !isCleared && !isOut && !isDoubtfulOnly && !isLongShot;

    if (isCleared) {
      clearedCount += 1;
    } else if (isOut) {
      ruledOutCount += 1;
      if (isStarter) startersOutCount += 1;
    } else if (isDoubtfulOnly) {
      doubtfulCount += 1;
      doubtfulOrLongShotCount += 1;
      if (isStarter) {
        startersDoubtfulOnlyCount += 1;
        startersDoubtfulCount += 1;
      }
    } else if (isLongShot) {
      longShotCount += 1;
      doubtfulOrLongShotCount += 1;
      if (isStarter) {
        startersLongShotCount += 1;
        startersDoubtfulCount += 1;
      }
    } else if (isGtd) {
      gtdCount += 1;
      if (isStarter) startersQuestionableCount += 1;
    }

    if (!isCleared) {
      const missProb = Math.max(0, Math.min(1, (100 - prob) / 100));
      if (isStarter) {
        starterAbsencePenalty += missProb * 4.4;
      } else {
        const snapWeight = Number(row?.snapPct || 0) >= 30 ? 1.35 : 0.85;
        rotationAbsencePenalty += missProb * snapWeight;
      }
    }
  }

  const startersUnresolvedCount = startersOutCount + startersDoubtfulCount + startersQuestionableCount;
  const activeStartersHealthy = Math.max(
    0,
    safeTotalStarters - Math.min(safeTotalStarters, startersUnresolvedCount)
  );
  const questionableOrDoubtfulCount = doubtfulOrLongShotCount + gtdCount;

  const irCount = irList.length;
  const irOpenWindowCount = irList.filter(ir => Boolean(ir?.isPracticeWindowOpen)).length;
  const irSeasonEndingCount = irList.filter(ir => Boolean(ir?.isSeasonEnding)).length;

  let rawIrPenalty = 0;
  for (const ir of irList) {
    const irKey = String(ir?.name || '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    if (irKey && seenNames.has(irKey)) continue;
    const snap = Number(ir?.snapPct || 0);
    if (snap >= 50) rawIrPenalty += 3.2;
    else if (snap >= 25) rawIrPenalty += 1.7;
    else rawIrPenalty += 0.65;
  }
  const irPenalty = Math.min(14, rawIrPenalty);

  const totalAttrition = starterAbsencePenalty + rotationAbsencePenalty + irPenalty;
  const overallAvailabilityScore =
    totalAttrition <= 0.2
      ? 100
      : Math.max(50, Math.min(99, Math.round(100 - totalAttrition)));

  return {
    overallAvailabilityScore,
    activeStartersHealthy,
    totalStarters: safeTotalStarters,
    startersOutCount,
    startersDoubtfulOnlyCount,
    startersLongShotCount,
    startersDoubtfulCount,
    startersQuestionableCount,
    startersGtdCount: startersQuestionableCount,
    startersUnresolvedCount,
    ruledOutCount,
    doubtfulCount,
    longShotCount,
    doubtfulOrLongShotCount,
    gtdCount,
    questionableOrDoubtfulCount,
    clearedCount,
    irCount,
    irOpenWindowCount,
    irSeasonEndingCount
  };
}

/**
 * Returns true if a health object or practice-report row represents a non-injury Veteran Rest / NIR day
 * rather than an actual medical injury.
 */
export function isPureVeteranRestEntry(healthOrRow = {}) {
  if (!healthOrRow || typeof healthOrRow !== 'object') return false;
  const inj = String(healthOrRow.injuryType || '').trim().toLowerCase();
  const st = String(healthOrRow.gameStatus || healthOrRow.status || '').trim().toLowerCase();
  if (/coach'?s decision|personal/i.test(inj)) {
    return true;
  }
  const hasRestrictiveStatus = st === 'questionable' || st === 'doubtful' || st === 'out';
  const hasMidOrLateWeekLp =
    healthOrRow.thu === 'LP' || healthOrRow.fri === 'LP' || (healthOrRow.thu === 'LP' && healthOrRow.fri === 'DNP');
  if (hasRestrictiveStatus || hasMidOrLateWeekLp) {
    return false;
  }
  if (/not injury related|nir\s*-?\s*(?:veteran\s*)?rest|^rest$|^veteran rest$/i.test(inj)) {
    return true;
  }
  if (!inj && healthOrRow.wed === 'Vet Rest') {
    return true;
  }
  return false;
}

/**
 * Determines whether a player qualifies for the "Injury News" card under `Health`:
 *  1. Any active-roster (or IR-return Questionable) player who is genuinely injured / on the weekly Injury Report
 *     (excluding healthy `NIR - Rest` maintenance days), OR
 *  2. Any player on IR / PUP predicted to return within the next 2–3 weeks (`isPracticeWindowOpen`,
 *     `isPracticeWindowExpected`, or `projectedReturnWeek` within `currentWeek .. currentWeek + 3`).
 */
export function isPlayerEligibleForInjuryNews(player = null, { currentWeek = 1, byeWeek = 8 } = {}) {
  if (!player || typeof player !== 'object') return false;
  const h = player.health || {};
  if (isPureVeteranRestEntry(h)) return false;

  const bucket = String(player.rosterBucket || 'active').toLowerCase();
  const stLower = String(h.status || h.gameStatus || '').trim().toLowerCase();
  const injClean = String(h.injuryType || '').trim();
  const curWk = Math.max(1, Number(currentWeek) || 1);
  const byeWk = Number(byeWeek) || 8;

  // Exclude non-injury reserve lists (Suspended, Left Squad, pure Roster Exemption)
  if (
    bucket === 'suspended' ||
    stLower.includes('suspended') ||
    stLower.includes('left squad') ||
    stLower.includes('roster exemption')
  ) {
    return false;
  }

  // IR / Reserve-PUP return horizon check (must NOT be season-ending, must project within next 2–3 weeks)
  if (bucket === 'ir' || stLower.includes('injured reserve') || stLower === 'ir' || stLower.includes('reserve / pup')) {
    if (h.isSeasonEnding || /out for (?:the )?season|season-ending/i.test(stLower)) {
      return false;
    }
    if (h.isPracticeWindowOpen || h.isPracticeWindowExpected || h.isIrReturnQuestionable) {
      return true;
    }
    const projStr = String(h.projectedReturnWeek || '').trim();
    const wkMatch = projStr.match(/Week\s*(\d{1,2})/i);
    if (wkMatch) {
      const targetWk = Number(wkMatch[1]);
      if (Number.isFinite(targetWk) && targetWk >= curWk) {
        const byeBetween = byeWk > curWk && byeWk < targetWk ? 1 : 0;
        const gameWeeksAway = targetWk - curWk - byeBetween;
        if (targetWk - curWk <= 3 || gameWeeksAway <= 3) {
          return true;
        }
      }
    }
    return false;
  }

  if (/healthy scratch|coach'?s decision/i.test(injClean)) {
    return false;
  }

  if (Boolean(h.isInGameInjury || h.isInGameReturned)) {
    return true;
  }

  // Active / Practice Squad player: eligible when genuinely injured or listed on weekly injury report
  if (Boolean(h.isOnPracticeReport)) {
    return (
      Boolean(injClean && !/^cleared\s*[—-]\s*no designation$/i.test(injClean)) ||
      stLower.startsWith('out') ||
      stLower.startsWith('doubtful') ||
      stLower.startsWith('questionable')
    );
  }
  if (
    stLower.startsWith('out') ||
    stLower.startsWith('doubtful') ||
    stLower.startsWith('questionable') ||
    stLower === 'inactive'
  ) {
    return true;
  }
  if (injClean && !/^(?:none|healthy|active|cleared\s*[—-]\s*no designation)$/i.test(injClean)) {
    return true;
  }
  return false;
}

const NON_MEDICAL_FOOTBALL_IDIOM_STRIP_RE =
  /\b(?:injury[- ](?:plagued|riddled|depleted|decimated|ravaged|hit|marred)|massive\s+injury\s+wave|injury\s+(?:wave|bug|front|luck|crisis|woes)|despite\s+(?:a\s+(?:carousel|rash|string|wave)\s+of\s+[^.!?]{0,45})?\binjur(?:y|ies)\b|(?:carousel|group|corps|room)\s+of\s+(?:receivers|wideouts|linemen|corners|backs)[^.!?]{0,45}\binjur\w*|without\s+(?:any\s+|another\s+)?(?:massive\s+)?injur\w*|keep\s+(?:them|him|her|players|veterans|starters|everyone)\s+healthy|(?:get|stay|remain|getting|staying|keeping)\s+healthy|emerged\s+relatively\s+healthy|seemed\s+like\s+he\s+was\s+hurt[\s\S]{0,75}assuming\s+not|discuss\s+[^.!?]{0,45}\binjuries\b|had\s+the\s+same\s+injury\s+last\s+(?:season|year)|leaned\s+his\s+(?:left\s+|right\s+)?shoulder\s+into|over\s+his\s+(?:left\s+|right\s+)?shoulder|chip\s+on\s+his\s+shoulder|took\s+a\s+knee|taking\s+a\s+knee|on\s+one\s+knee|fumble\s+recover\w*|recover\s+an\s+onside\s+kick|clear(?:ed|s|ing)?\s+the\s+(?:path|pocket|lane|way)|elevat(?:e|ed|ing)\s+his\s+(?:game|play)|(?:era|regime|front\s+office|dynasty|partnership|window)\s+looks?\s+good\s+to\s+go|good\s+to\s+go\s+into\s+(?:the\s+)?20\d\ds|(?:heartfelt\s+)?messages?\s+for\s+injured\b|(?:thoughts|prayers|support|wishes)\s+(?:for|with)\s+injured\b)\b/gi;

const INJURY_NEWS_TOPIC_RELEVANCE_RE =
  /(?:\(\s*(?:back|lower\s+back|upper\s+back|lower[- ]leg|upper[- ]leg|right\s+leg|left\s+leg|leg|fibula|tibia|shin|foot|hip|neck|hand|knee|ankle|shoulder|rib|ribs|calf|quad|quadriceps|groin|adductor|wrist|thumb|elbow|toe|pectoral|pec|oblique|collarbone|clavicle|concussion|illness)\s*\)|\b(?:injur(?:y|ed|ies)|(?:limited|full|non-?|did\s+not|didn['’]?t|no|missed|missing|return(?:ed|ing)?\s+to|back\s+(?:at|in|to|on\s+the)|at\s+today['’]?s|in\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|today)['’]?s)\s*(?:practice[d]?|practicing|participant|participation|session|walk-?through)|participat(?:e|ed|ing|ion)\s+in\s+(?:[\w' -]{0,18}\s+)?practice|walk-?through\s+but\s+not\s+practice|practice\s+(?:report|window|status|participation)|not\s+participating|full\s+go|(?:good|ready)\s+to\s+(?:go|play)|expected\s+to\s+(?:play|suit\s+up|miss|be\s+activated)|on\s+track\s+to\s+(?:play|suit\s+up|be\s+activated)|plan(?:s|ning)?\s+to\s+play|set\s+to\s+play|game-time\s+decision|no\s+(?:official\s+)?injury\s+designation|without\s+an?\s+(?:official\s+)?(?:injury\s+)?designation|side\s*lines?\s+with\s+trainers|spotted\s+(?:running|sprinting|working|jogging|cutting|throwing)|side\s+field|rehab\s+field|rehab(?:bing)?|working\s+with\s+trainers|walked\s+off\s+with\s+trainers|examined\s+by\s+trainers|(?:trainers|medical\s+staff)\s+(?:are\s+)?(?:out|rushing|attending|tending|checking|looking\s+at|examining|surrounding|working\s+on)|being\s+tended\s+to|tended\s+to\s+by\s+trainers|medical\s+attention|non-contact|walking\s+boot|air\s*cast|in\s+a\s+cast|cast\s+on\s+his|crutches|splint\b|immobiliz\w*|towel\s+over\s+his\s+head|brace|observer|(?:headed|going|went|walked|limped|helped|carted|taken|escorted)\s+(?:off\s+)?(?:to\s+the\s+locker\s+room|(?:into|to|down)\s+the\s+tunnel)|carted(?:\s+(?:off|away|to|from|into|down|back))?|(?:onto|on|into)\s+(?:a|the)\s+(?:medical\s+)?cart|loaded\s+onto\s+(?:a|the)\s+(?:medical\s+)?cart|cart\s+(?:is\s+)?(?:coming|comes|came|rolling|rolled|heading|headed)?\s*out|(?:bringing|brought|bring|calling|called|motion(?:ed|ing)?|wav(?:ed|ing)?)\s+(?:out\s+the\s+|for\s+the\s+)cart|medical\s+cart|medical\s+tent|blue\s+tent|being\s+evaluated|evaluated\s+for|being\s+checked|(?:down|staying\s+down|remained\s+down|still\s+down)\s+on\s+(?:the\s+)?(?:field|turf|grass)|went\s+down\s+(?:hard|clutching|grabbing|holding|with|on\s+the\s+play|after\s+getting\s+rolled)|rolled\s+up\s+on|(?:grabbing|clutching)\s+(?:at\s+)?his\s+(?:right\s+|left\s+|lower\s+|upper\s+)?(?:leg|ankle|knee|foot|shoulder|arm|wrist|hand|hip|back|rib|ribs)|in\s+(?:a\s+lot\s+of\s+|visible\s+|significant\s+)?pain|gruesome\s+(?:[a-z-]+\s+)?injur\w*|season-ending|\bmri\b|x-rays?|ct\s+scan|surgery|surgical|(?:passed|failed)\s+(?:his|a|the)\s+physical|concussion|protocol|hamstring|achilles|tendinitis|ankle|high-ankle|meniscus|\bmcl\b|\bpcl\b|\bacl\b|turf\s+toe|lower[- ]leg\b|upper[- ]leg\b|(?:right\s+|left\s+)?leg\s+(?:injur\w*|fracture|break|cast|splint|brace|wrap|issue|pain|soreness|strain|rolled|trapped|deformed)|fibula|tibia|shin\b|collarbone|clavicle|broken\s+(?:leg|ankle|foot|arm|collarbone|rib|ribs|wrist|hand|thumb|finger|bone|fibula|tibia)|(?:lower\s+|upper\s+)?back\s+(?:injur\w*|spasms?|tightness|issue|pain|strain)|left\s+with\s+(?:his|a|an|the(?:\s+same)?)\s+(?:lower\s+|upper\s+)?back|foot\s+(?:injur\w*|sprain|fracture|issue|pain)|battled\s+a\s+bad\s+(?:foot|ankle|knee|leg|back|shoulder|hamstring|hip|hand|wrist)|fresh\s+off\s+a\s+(?:hamstring|ankle|knee|leg|groin|calf|shoulder|back|foot|concussion)|(?:were|was|is|been|still|playing|already|got)\s+hurt\b|hurt\s+(?:his|your)\s+(?:shoulder|back|ankle|knee|leg|foot|hamstring|groin|calf|hand|wrist|neck|hip|elbow|rib|ribs)|shoulder\s+(?:injur\w*|sprain|strain|harness|brace|surgery|issue|soreness)|knee\s+(?:injur\w*|sprain|brace|surgery|swelling|soreness|issue)|groin|adductor|calf|quadriceps|quad\s+(?:injur\w*|strain|contusion|issue)|hip\s+(?:injur\w*|pointer|flexor|issue|strain)|oblique|pectoral|ribs?\s+(?:injur\w*|fracture|cartilage|issue)|wrist\s+(?:injur\w*|sprain|fracture|cast|brace|issue)|hand\s+(?:injur\w*|fracture|surgery|cast)|thumb\s+(?:injur\w*|sprain|fracture|surgery)|neck\s+(?:injur\w*|stinger|spasms?|issue)|elbow\s+(?:injur\w*|sprain|brace|issue)|illness|sprain\w*|strain\w*|tear|torn|fracture[d]?|dislocated|day[-\s]+to[-\s]+day|week[-\s]+to[-\s]+week|questionable|doubtful|ruled\s+out|downgraded\s+to\s+out|out\s+for\s+(?:the\s+(?:rest|remainder|game|night|day|season|year)|tonight|today)|done\s+for\s+(?:the\s+)?(?:game|night|day|season|year)|(?:left|exited)\s+(?:the|tonight['’]?s|sunday['’]?s|monday['’]?s|tuesday['’]?s|wednesday['’]?s|thursday['’]?s|friday['’]?s|saturday['’]?s|today['’]?s)\s+(?:game|contest|matchup)|inactives?|injured\s+reserve|\bir\b|\bpup\b|21-day|designated\s+(?:for|to)\s+return|activated\s+from|setback|aggravat\w*|fully\s+heals?\b|heal(?:ing|ed)\b|act(?:ing)?\s+up\s+again|recovery\s+(?:is\s+progressing|from|timeline|process)|['’]s\s+recovery\b|recuperat\w*|return(?:ed|ing)?\s+(?:from\s+(?:an?\s+|his\s+)?(?:injur\w*|ir\b|achilles|hamstring|ankle|knee|leg)|to\s+(?:action|the\s+field|(?:the\s+|sunday['’]?s\s+|monday['’]?s\s+|tuesday['’]?s\s+|wednesday['’]?s\s+|thursday['’]?s\s+|friday['’]?s\s+|saturday['’]?s\s+)?game))|unable\s+to\s+finish\s+(?:[\w' -]{0,16}\s+)?game|did(?:n['’]?t|\s+not)\s+return|will\s+not\s+return|won['’]?t\s+return|shaken\s+up|limped\s+off|limping\s+off|helped\s+off|sidelined|capped\s+session)\b)/i;

function sanitizeTextForPlayerHealthCheck(text = '') {
  return String(text || '')
    .replace(/\|\s*(?:practice|injury)\s+report\b[^.!?\n]*/gi, ' ')
    .replace(
      /\b(?:released|announced|issued|shared|published|posted)\s+(?:their|the)\s+(?:latest\s+|official\s+|final\s+|weekly\s+|sunday['’]?s?\s+|monday['’]?s?\s+|tuesday['’]?s?\s+|wednesday['’]?s?\s+|thursday['’]?s?\s+|friday['’]?s?\s+|saturday['’]?s?\s+)?(?:injury|practice)\s+(?:updates?|reports?)\b/gi,
      ' '
    )
    .replace(NON_MEDICAL_FOOTBALL_IDIOM_STRIP_RE, ' ');
}

const INJURY_REHAB_COLOR_DETAIL_RE =
  /\b(spotted\s+(?:running|sprinting|jogging|working|cutting|throwing|catching)|on\s+the\s+(?:side\s*lines?|side\s+field|rehab\s+field)|working\s+(?:on\s+(?:a|the)\s+(?:side|rehab)\s+field|with\s+trainers)|running\s+(?:on\s+the\s+side|routes|sprints)|cutting|individual\s+drills|indy\s+drills|team\s+drills|7-on-7|11-on-11|in\s+cleats|in\s+pads|with\s+a\s+helmet|without\s+a\s+(?:brace|boot|limp)|walking\s+boot|blue\s+non-contact|non-contact\s+jersey|was\s+an\s+observer|moving\s+well|full\s+speed|capped\s+session|for\s+the\s+first\s+time\s+since|making\s+solid\s+progress)\b/i;

const INJURY_CONTRASTIVE_COLOR_RE =
  /\b(?:(?:didn't|did\s+not|not)\s+practic(?:e|ing)[^.;]{0,35}\b(?:but|though|although|however)\b|\b(?:but|though|although)\s+(?:was\s+)?(?:spotted|seen|working|running|sprinting)|that\s+explains\s+why|considering\s+he\s+logged)\b/i;

const INJURY_MEDICAL_DIAGNOSTIC_OR_QUOTE_RE =
  /\b(\bmri\b|x-rays?|ct\s+scan|surgery|meniscus|high-ankle|concussion\s+protocol|(?:head\s+coach|coach\s+[a-z'.-]+|[a-z'.-]{4,})\s+(?:said|noted|revealed|relayed|confirmed|indicated|announced|provided)|(?:left|unable\s+to\s+finish[\s\S]{0,18})\s+(?:with|w\/)\s*(?:a|an|his|the\s+same)\s+[a-z-]+\s+injury|said\s+(?:monday|wednesday|thursday|friday|after)|day[-\s]+to[-\s]+day|week[-\s]+to[-\s]+week|21-day\s+practice\s+window|opened\s+(?:the\s+|his\s+|[a-z']+s?\s+)?(?:21-day\s+|injured\s+reserve\s+|ir\s+)?practice\s+window|designated\b[^.;]{0,55}\bto\s+return|not\s+expecting\b[^.;]{0,45}\bthis\s+week)\b/i;

const INJURY_STATUS_MILESTONE_RE =
  /\b(opened\s+(?:the\s+|his\s+|[a-z']+s?\s+)?(?:21-day\s+|injured\s+reserve\s+|ir\s+)?practice\s+window|designated\b[^.;]{0,55}\bto\s+return|activated\s+from|placed\s+on\s+(?:injured\s+reserve|ir\b)|back\s+on\s+the\s+practice\s+field|returned\s+to\s+(?:on-field\s+)?practice|cleared\s+(?:the\s+)?concussion\s+protocol|suffered\s+a\s+setback|aggravated|ruled\s+out|downgraded\s+to\s+out|out\s+for\s+(?:the\s+(?:rest|remainder|game|night|day|season|year)|tonight|today)|done\s+for\s+(?:the\s+)?(?:game|night|day|season|year)|questionable\s+to\s+return|doubtful\s+to\s+return|will\s+not\s+return|won['’]?t\s+return|air\s*cast|carted(?:\s+(?:off|away|to|from|into|down|back))?|(?:onto|on|into)\s+(?:a|the)\s+(?:medical\s+)?cart|cart\s+(?:is\s+)?(?:coming\s+)?out|locker\s+room|tunnel|blue\s+(?:medical\s+)?tent|medical\s+tent|returned\s+to\s+(?:the\s+|tonight['’]?s\s+)?(?:game|action)|cleared\s+to\s+return)\b/i;

const PLAYER_LONG_TERM_OR_IR_TIMELINE_RE =
  /\b(injured\s+reserve|\bir\b|21-day|practice\s+window|designate[sd]?\s+[\s\S]{0,28}return|season-ending|out\s+for\s+(?:the\s+)?(?:rest\s+of\s+(?:the\s+)?)?(?:\d{4}\s+)?season|done\s+for\s+the\s+(?:season|year)|air\s*cast|fibula|tibia|surgery|surgical|torn\s+(?:acl|achilles|pectoral|meniscus|patellar)|fracture|broken|out\s+(?:multiple|several|[2-9]|two|three|four)\s+weeks|miss\s+(?:multiple|several|[2-9]|two|three|four)\s+weeks|high-ankle\s+sprain)\b/i;

const COMPLETED_GAME_AVAILABILITY_BLURB_RE =
  /\b(won['’]?t\s+play|will\s+not\s+play|ruled\s+out|expected\s+to\s+play|game-time\s+decision|inactives?\b|officially\s+(?:active|inactive)|declared\s+inactive|among\s+.*inactives|before\s+[a-z]+\s+game|game\s+status\s+vs\.?\s+[a-z]{2,12}|still\s+missing\s+starters|did\s+not\s+practice|didn['’]?t\s+practice|doesn['’]?t\s+practice|not\s+practicing|not\s+seen\s+at\s+(?:#?[a-z0-9]+\s+)?practice|seen\s+but\s+not\s+part(?:i)?cipating|pre\s+practice\s+report|participation\s+report|no\s+practice|did\s+not\s+participate\s+in\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|today)['’]?s?\s+practice|limited\s+(?:in|at)\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|today)['’]?s?\s+practice|observer\s+for\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)['’]?s?\s+session|ahead\s+of\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|week\s+\d+)['’]?s?\s*(?:game|tilt|matchup|contest|clash)?|ahead\s+of\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)['’]?s?\s+game\s+(?:at|against|vs\.?)|ahead\s+of\s+(?:sunday['’]?s\s+)?[a-z]+\s+game|available\s+for\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)['’]?s?\s+(?:game|tilt|matchup|contest)|questionable\s+for\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|doubtful\s+for\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|ruled\s+out\s+for\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|suit\s+up\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|versus|vs\.?|against)|(?:good|ready|confident[\s\S]{0,45}good)\s+to\s+(?:go|play)|in\s+order\s+to\s+play|hinting\s+at\s+some\s+good\s+news|continue\s+to\s+miss\s+practice|miss\s+second\s+consecutive\s+practice)\b/i;

const PRIOR_WEEK_SIDELINE_TENT_RE =
  /\b(questionable\s+to\s+return|doubtful\s+to\s+return|will\s+not\s+return|no\s+announced\s+injury\s+yet|into\s+the\s+blue\s+tent|blue\s+medical\s+tent|medical\s+tent|limping\s+towards\s+the\s+bench|sitting\s+on\s+the\s+bench)\b/i;

const FANTASY_OR_BETTING_FLUFF_RE =
  /\b(fantasy\s+managers|waiver\s+wire|start\/sit|draftkings|fanduel|parlay|over\/under\s+prop)\b/i;

const OVERVIEW_ON_FIELD_SUBSTANCE_RE =
  /\b(all-22|all 22|film|tape|epa|cpoe|qbr|pff|pass[- ]block|run[- ]block|pressure|sack|touchdown|passing tds|rushing tds|receiving|interception|pick-six|milestone|nfl record|franchise record|hall of fame|\bhof\b|snap count|snap share|extension|restructure|activated|21-day|practice window|designated to return|wide-9|two-high|red-zone|third-down)\b/i;

const OVERVIEW_TRIVIA_OR_BEEF_RE =
  /\b(beef|squashed|feud|all good now|temporary jersey|jersey no\.|gifts him no\.|freely gave[\s\S]{0,30}no\.\s*\d+|off the field)\b/i;

const OVERVIEW_MOCK_DRAFT_RE =
  /\b(mock draft|3-round|7-round|way-too-early|draft simulator)\b/i;

/**
 * Shared candidate validation & general-news enrichment helper used by BOTH
 * `computeOverviewMentionRankScore` (`Overview -> Recent Mentions`) and
 * `computeInjuryNewsRankScore` (`Health -> Injury News`).
 *
 * Ensures owner isolation, age bounds, player mention & clause scoping, completed-game pruning,
 * and shared `breakingClassifier` (`classifyBreakingItem` + `computeWireStoryRank`) +
 * `digestExperienceEngine` (`computeTopSignalScore`) enrichment stay 100% unified with `News & Film`.
 */
function evaluatePlayerNewsCandidateGuard(
  item = {},
  {
    player = null,
    rosterPlayerNames = [],
    nowMs = Date.now(),
    maxAgeDays = 7,
    lastCompletedKickoffMs = null,
    appData = null,
    gameContext = null,
    requireScopedClause = false
  } = {}
) {
  if (!item || !player?.name || item.isClickbait) return null;

  // Enforce strict primary-owner isolation on ESPN/RotoWire player bio blurbs (`espn_pwire_<ownerId>_*`)
  const itemIdStr = String(item.id || '');
  const playerIdStr = String(player.id || '');
  const pwireOwnerMatch = itemIdStr.match(/^(?:espn|[a-z0-9]{2,4})_pwire_(\d+)_/i);
  if (pwireOwnerMatch) {
    const ownerId = pwireOwnerMatch[1] || '';
    if (ownerId && /^\d+$/.test(playerIdStr) && ownerId !== playerIdStr) {
      return null;
    }
  }
  if (
    item.primaryPlayer?.id &&
    /^\d+$/.test(String(item.primaryPlayer.id)) &&
    /^\d+$/.test(playerIdStr) &&
    String(item.primaryPlayer.id) !== playerIdStr &&
    item.wireSource === 'espn_player_wire'
  ) {
    return null;
  }

  const pubMs = parseFlexibleIsoMs(item.publishedAt);
  if (pubMs === null) return null;
  const ageHours = Math.max(0, (nowMs - pubMs) / 3_600_000);
  if (ageHours > maxAgeDays * 24 || pubMs > nowMs + 3_600_000) return null;

  const playerSpecificSnippet = String(
    item.playerSnippet || item.playerSnippets?.[playerIdStr] || ''
  ).trim();
  const { primaryLead, secondaryText, fullBody } = assemblePlayerNewsItemText(
    item,
    player.name,
    player.id
  );
  if (!fullBody || fullBody.length < 14) return null;

  // Strict text mention verification (eliminates false-positive general NFL articles & homonyms)
  if (!doesClauseMentionPlayer(fullBody, player.name, { allowSurname: true })) {
    return null;
  }

  const scoped = scopeBeatTextToPlayer(fullBody, player.name, rosterPlayerNames);
  if (requireScopedClause && !scoped) return null;
  const checkScope = scoped || playerSpecificSnippet || fullBody;

  // Scope long-term/IR exemption strictly to THIS player's clause so another player's IR window
  // never leaks stale pre-game DNP blurbs onto this player's card
  const hasLongTermOrIrTimeline = PLAYER_LONG_TERM_OR_IR_TIMELINE_RE.test(checkScope);
  if (!hasLongTermOrIrTimeline && appData && isStaleCompletedGameAvailabilityItem(item, appData, nowMs)) {
    return null;
  }

  const ctx = gameContext || (appData ? resolveGameNewsContext(appData, nowMs) : null);
  const effectiveCompletedKoMs = Number.isFinite(lastCompletedKickoffMs)
    ? lastCompletedKickoffMs
    : ctx?.latestCompletedKickoffMs ?? null;

  // Prune pre-completed-game practice/status blurbs and prior-week sideline blue-tent/return tweets
  if (
    Number.isFinite(effectiveCompletedKoMs) &&
    pubMs < effectiveCompletedKoMs + 20 * 60_000 &&
    !hasLongTermOrIrTimeline
  ) {
    const isCompletedGameAvail = COMPLETED_GAME_AVAILABILITY_BLURB_RE.test(fullBody);
    const isPriorWeekTent =
      pubMs < effectiveCompletedKoMs - 2 * 3_600_000 && PRIOR_WEEK_SIDELINE_TENT_RE.test(fullBody);
    if (isCompletedGameAvail || isPriorWeekTent) {
      return null;
    }
  }

  if (FANTASY_OR_BETTING_FLUFF_RE.test(checkScope) || FANTASY_OR_BETTING_FLUFF_RE.test(fullBody)) {
    return null;
  }

  const cls = classifyBreakingItem(
    {
      ...item,
      title: item.title || item.headline || primaryLead,
      summary: secondaryText
    },
    nowMs,
    ctx
  );
  if (cls.isStalePreGameAvailability || (cls.breakingPriority || 0) < 0) {
    return null;
  }

  return {
    primaryLead,
    secondaryText,
    fullBody,
    scoped,
    checkScope,
    pubMs,
    ageHours,
    ctx,
    effectiveCompletedKoMs,
    hasLongTermOrIrTimeline,
    cls
  };
}

function buildUnifiedWireEnrichedItem(
  item = {},
  cls = {},
  fullBody = '',
  nowMs = Date.now(),
  ctx = null,
  { suppressBreaking = false } = {}
) {
  const repEntry = resolveReporterFromNameOrHandle(
    item.reporterId || item.author || item.reporterName || item.authorHandle
  );
  const resolvedTier =
    Number(item.trustTier) ||
    repEntry?.trustTier ||
    (VERIFIED_TIER1_REPORTER_NAMES_RE.test(fullBody) ? 1 : 2);
  const isOfficial =
    item.outletId === '49ers_official' ||
    /_official$/i.test(String(item.outletId || '')) ||
    item.wireSource === 'official_transactions';
  const trustTier = isOfficial ? 1 : resolvedTier;

  const enriched = suppressBreaking
    ? {
        ...item,
        trustTier,
        storyTier: 'standard',
        isBreaking: false,
        isUrgentBreaking: false,
        isInGameInjury: false,
        breakingPriority: 0,
        breakingBadge: null
      }
    : {
        ...item,
        trustTier,
        storyTier: item.storyTier || cls.storyTier || 'standard',
        isBreaking: item.isBreaking ?? cls.isBreaking,
        isUrgentBreaking: item.isUrgentBreaking ?? cls.isUrgentBreaking,
        isInGameInjury: item.isInGameInjury ?? cls.isInGameInjury,
        breakingPriority: item.breakingPriority ?? cls.breakingPriority,
        breakingBadge: item.breakingBadge ?? cls.breakingBadge
      };

  const wireRankRaw = computeWireStoryRank(enriched, nowMs, ctx);
  const safeWireRank = Math.max(0, Number.isFinite(wireRankRaw) ? wireRankRaw : 0);
  enriched.storyRank = safeWireRank;
  const topSignalScore = computeTopSignalScore(enriched, nowMs);
  return { enriched, storyRank: safeWireRank, topSignalScore };
}

function resolveLastCompletedKickoffMs(appData = null, gameCtx = null) {
  const schedule = appData?.scheduleMatchup?.schedule || [];
  const completedKickoffs = schedule
    .filter(g => g?.completed && (g.dateIso || g.kickoffIso))
    .map(g => parseFlexibleIsoMs(g.dateIso || g.kickoffIso))
    .filter(ms => ms !== null)
    .sort((a, b) => b - a);
  return completedKickoffs.length > 0 ? completedKickoffs[0] : gameCtx?.latestCompletedKickoffMs ?? null;
}

/**
 * Shared candidate collection, unified `isItemAllowedByUserPrefs` source filtering, direct X-link
 * resolution, paywall blocking, canonical URL/lead deduplication, and player-scoped snippet
 * extraction used by BOTH `rankPlayerInjuryNews` and `rankPlayerOverviewMentions`.
 */
const CANDIDATE_LOWER_BLOB_CACHE = new WeakMap();
const DIRECT_POSTS_BY_STREAM_CACHE = new WeakMap();

function getCandidateLowerSearchBlob(cand) {
  if (!cand || typeof cand !== 'object') return '';
  const t = cand.title || '';
  const f = cand.fullText || '';
  const s = cand.summary || '';
  const h = cand.headline || '';
  const cached = CANDIDATE_LOWER_BLOB_CACHE.get(cand);
  if (cached && cached.t === t && cached.f === f && cached.s === s && cached.h === h) {
    return cached.blob;
  }
  const blob = `${f} ${t} ${h} ${s} ${cand.externalTitle || ''} ${cand.externalDescription || ''} ${cand.playerSnippet || ''}`
    .replace(/[’‘]/g, "'")
    .toLowerCase();
  CANDIDATE_LOWER_BLOB_CACHE.set(cand, { t, f, s, h, blob });
  return blob;
}

function getDirectPostsForStream(stream) {
  if (!Array.isArray(stream) || stream.length === 0) return [];
  const firstRef = stream[0];
  const lastRef = stream[stream.length - 1];
  const cached = DIRECT_POSTS_BY_STREAM_CACHE.get(stream);
  if (cached && cached.len === stream.length && cached.firstRef === firstRef && cached.lastRef === lastRef) {
    return cached.posts;
  }
  const posts = stream.filter(
    it =>
      (it?.type === 'tweet' || it?.type === 'social') &&
      isDirectSocialPostUrl(String(it?.url || ''))
  );
  DIRECT_POSTS_BY_STREAM_CACHE.set(stream, { len: stream.length, firstRef, lastRef, posts });
  return posts;
}

function doesCandidatePotentiallyMatchPlayer(cand, playerMatcher, pidStr) {
  if (!cand || typeof cand !== 'object') return false;
  if (pidStr) {
    if (cand.playerSnippets && typeof cand.playerSnippets === 'object' && cand.playerSnippets[pidStr]) {
      return true;
    }
    if (Array.isArray(cand.mentionedPlayers)) {
      for (const mp of cand.mentionedPlayers) {
        if (String(mp?.id || '') === pidStr) return true;
      }
    }
    const idStr = String(cand.id || '');
    if (idStr.includes(`_${pidStr}_`)) return true;
  }
  const surname = playerMatcher.surname;
  if (!surname || surname.length < 3) return true;
  const blob = getCandidateLowerSearchBlob(cand);
  if (blob.includes(surname)) return true;
  if (playerMatcher.isDeebo && blob.includes('deebo')) return true;
  if (playerMatcher.isCmc && blob.includes('cmc')) return true;
  if (playerMatcher.compoundSurnameRaw && blob.includes(playerMatcher.compoundSurnameRaw.toLowerCase())) return true;
  if (Array.isArray(cand.mentionedPlayers)) {
    for (const mp of cand.mentionedPlayers) {
      if (String(mp?.name || '').toLowerCase().includes(surname)) return true;
    }
  }
  return false;
}

function collectScoredPlayerCandidates(
  player,
  { rawStream = [], appData = null, userPrefs = null, reportersById = null, nowMs = Date.now() },
  scoreCandidateFn,
  { requireSanitizedInjurySnippet = false } = {}
) {
  const candidateTypePriority = it => {
    // Prefer direct reporter X posts & rich standalone articles/videos over Bluesky mirrors or bare promo link-tweets
    const isPromoLinkTweet =
      (it?.type === 'tweet' || it?.type === 'social') &&
      Boolean(it?.externalUrl) &&
      /\bread:\s*$/i.test(String(it?.fullText || it?.title || '').trim());
    if (isPromoLinkTweet) return 3;
    if (isDirectXStatusUrl(it?.url)) return 0;
    if (isBlueskyPostUrl(it?.url)) return 2;
    return 1;
  };

  const pidStr = String(player.id || '');
  const playerMatcher = getCompiledPlayerClauseMatcher(String(player.name || '').replace(/[’‘]/g, "'").trim());
  const appRawStream = Array.isArray(appData?.news?.rawStream) ? appData.news.rawStream : [];
  const passedRawStream = Array.isArray(rawStream) ? rawStream : [];
  const playerRecent = Array.isArray(player.recentNews) ? player.recentNews : [];

  // Pre-filter candidates by fast O(1) surname/id match BEFORE sorting, ad-filtering, or X-link resolution!
  // Also skip duplicating `rawStream` when it is the exact same array reference as `appData.news.rawStream`.
  const seenRefs = new Set();
  const filteredCandidates = [];
  const collectStream = (arr, isPlayerOwned = false) => {
    for (let i = 0; i < arr.length; i += 1) {
      const cand = arr[i];
      if (!cand || typeof cand !== 'object' || seenRefs.has(cand)) continue;
      seenRefs.add(cand);
      if (isPlayerOwned || doesCandidatePotentiallyMatchPlayer(cand, playerMatcher, pidStr)) {
        filteredCandidates.push(cand);
      }
    }
  };
  collectStream(passedRawStream, false);
  if (appRawStream !== passedRawStream) {
    collectStream(appRawStream, false);
  }
  collectStream(playerRecent, true);

  if (filteredCandidates.length === 0) return [];

  const combinedCandidates =
    filteredCandidates.length > 1
      ? filteredCandidates.sort((a, b) => candidateTypePriority(a) - candidateTypePriority(b))
      : filteredCandidates;

  // Lazily build `directPosts` only if a matching tweet/Bluesky candidate actually needs X-link resolution
  let directPosts = null;
  const getDirectPosts = () => {
    if (directPosts) return directPosts;
    const baseDirect =
      appRawStream.length > 0
        ? getDirectPostsForStream(appRawStream)
        : passedRawStream.length > 0
          ? getDirectPostsForStream(passedRawStream)
          : [];
    const extraDirect = [];
    for (const it of combinedCandidates) {
      if ((it?.type === 'tweet' || it?.type === 'social') && isDirectSocialPostUrl(String(it?.url || ''))) {
        extraDirect.push(it);
      }
    }
    directPosts = extraDirect.length > 0 ? [...baseDirect, ...extraDirect] : baseDirect;
    return directPosts;
  };

  const precomputedPrefSets =
    userPrefs && typeof userPrefs === 'object'
      ? {
          disabledReporters: new Set(userPrefs.disabledReporterIds || []),
          disabledOutlets: new Set(userPrefs.disabledOutlets || [])
        }
      : null;

  const normCanonUrl = u =>
    String(u || '')
      .toLowerCase()
      .replace(/^https?:\/\/(?:www\.)?/, '')
      .replace(/[?#].*$/, '')
      .replace(/\/+$/, '');

  const seenLeadKeys = new Set();
  const seenCanonUrls = new Set();
  const scored = [];

  for (const cand of combinedCandidates) {
    if (!cand || !isItemAllowedByUserPrefs(cand, reportersById, userPrefs, precomputedPrefSets)) {
      continue;
    }

    const isVid = cand.type === 'video';
    const isTw =
      !isVid &&
      (cand.type === 'tweet' || cand.type === 'social' || isBlueskyPostUrl(String(cand.url || '')));
    const rawUrl = isTw
      ? resolveOriginalTweetUrl(
          {
            ...cand,
            type: 'tweet',
            primaryPlayer: { name: player.name },
            title: cand.title || cand.headline || ''
          },
          getDirectPosts()
        )
      : cand.url;
    const safeUrl = sanitizeExternalUrl(rawUrl, null);
    if (!safeUrl || isPaywalledPublisher(cand.outletName, safeUrl)) continue;

    const leadKey = String(cand.fullText || cand.title || cand.headline || '')
      .toLowerCase()
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[^a-z0-9]/g, '')
      .slice(0, 72);
    if (!leadKey || seenLeadKeys.has(leadKey)) continue;

    const urlCanon = !safeUrl.includes('#:~:text=') ? normCanonUrl(safeUrl) : '';
    const extCanon = cand.externalUrl ? normCanonUrl(cand.externalUrl) : '';
    if (urlCanon && seenCanonUrls.has(urlCanon)) continue;
    if (extCanon && seenCanonUrls.has(extCanon)) continue;

    const candWithResolvedUrl = safeUrl !== cand.url ? { ...cand, url: safeUrl } : cand;
    const rankMeta = scoreCandidateFn(candWithResolvedUrl);
    if (!rankMeta) continue;

    seenLeadKeys.add(leadKey);
    if (urlCanon) seenCanonUrls.add(urlCanon);
    if (extCanon) seenCanonUrls.add(extCanon);

    const rawAuthor = cand.author || cand.reporterName || cand.outletName || `${getActiveTeamConfig().nickname} Beat`;
    const authorName = String(rawAuthor).trim().toUpperCase() === 'NFL' ? 'NFL Official' : rawAuthor;
    const authorProfileUrl = sanitizeExternalUrl(
      resolveItemAuthorProfileUrl(cand, safeUrl),
      safeUrl
    );

    const testSnippetHealth = txt =>
      INJURY_NEWS_TOPIC_RELEVANCE_RE.test(
        requireSanitizedInjurySnippet ? sanitizeTextForPlayerHealthCheck(txt) : txt
      );

    const crossSnippetText =
      cand.playerSnippets && typeof cand.playerSnippets === 'object'
        ? Object.entries(cand.playerSnippets)
            .filter(
              ([k, v]) =>
                k !== pidStr &&
                v &&
                doesClauseMentionPlayer(String(v), player.name, { allowSurname: false })
            )
            .map(([, v]) => String(v).trim())
            .find(s => testSnippetHealth(s)) || ''
        : '';
    const directSnippetText = String(cand.playerSnippet || cand.playerSnippets?.[pidStr] || '').trim();
    const playerSnippetText =
      directSnippetText && testSnippetHealth(directSnippetText)
        ? directSnippetText
        : crossSnippetText || directSnippetText;
    const resolvedSummaryRaw =
      !isTw &&
      !isVid &&
      playerSnippetText &&
      (!cand.summary ||
        !doesClauseMentionPlayer(cand.summary, player.name, { allowSurname: true }) ||
        (testSnippetHealth(playerSnippetText) && !testSnippetHealth(cand.summary)))
        ? playerSnippetText
        : cand.summary || cand.externalDescription || '';
    const resolvedSummary = String(resolvedSummaryRaw || '')
      .replace(/^\s*\(Photo by [^)]+\)\s*(?:\|\s*(?:Getty\s+Images|USA\s+TODAY\s+Sports|AP\s+Photo|Imagn\s+Images)\s*)?/i, '')
      .trim();

    const clsMeta = rankMeta.classifiedMeta || {};
    scored.push({
      ...cand,
      type: isVid ? 'video' : isTw ? 'tweet' : 'article',
      headline: cand.headline || cand.title || '',
      title: cand.title || cand.headline || '',
      summary: resolvedSummary,
      fullText: isTw ? cand.fullText || cand.title || cand.headline || '' : cand.fullText || null,
      author: authorName,
      authorProfileUrl,
      url: safeUrl,
      isBreaking: Boolean(clsMeta.isBreaking ?? cand.isBreaking),
      isUrgentBreaking: Boolean(clsMeta.isUrgentBreaking ?? cand.isUrgentBreaking),
      isInGameInjury: Boolean(clsMeta.isInGameInjury ?? cand.isInGameInjury),
      breakingBadge: clsMeta.breakingBadge ?? cand.breakingBadge ?? null,
      storyTier: clsMeta.storyTier || cand.storyTier || 'standard',
      storyRank: clsMeta.storyRank ?? cand.storyRank ?? 0,
      _rankMeta: rankMeta
    });
  }

  return scored;
}

/**
 * Computes a deterministic Joint Recency + Medical Salience score for a candidate injury tweet,
 * video, or article pertaining to `player`. Anchors to the shared general-news `StoryRank` /
 * `computeTopSignalScore` foundation (authority, corroboration, X-first, Kickoff Epoch Wall,
 * live in-game boosts) and layers injury-specific rehab/medical/superseded-practice logic on top.
 */
export function computeInjuryNewsRankScore(
  item = {},
  {
    player = null,
    rosterPlayerNames = [],
    nowMs = Date.now(),
    maxAgeDays = 8,
    lastCompletedKickoffMs = null,
    hasObservedPracticeThisWeek = false,
    appData = null,
    gameContext = null
  } = {}
) {
  let guard = evaluatePlayerNewsCandidateGuard(item, {
    player,
    rosterPlayerNames,
    nowMs,
    maxAgeDays,
    lastCompletedKickoffMs,
    appData,
    gameContext,
    requireScopedClause: true
  });
  if (!guard) {
    // Prevent Overview-vs-Health divergence when an injury tweet/article mentions ONLY this player
    // (no other roster player) so sentence/pronoun splitting doesn't silently drop valid injury news.
    const unScopedGuard = evaluatePlayerNewsCandidateGuard(item, {
      player,
      rosterPlayerNames,
      nowMs,
      maxAgeDays,
      lastCompletedKickoffMs,
      appData,
      gameContext,
      requireScopedClause: false
    });
    if (unScopedGuard) {
      const targetKey = canonicalInjuryPlayerKey(player?.name || '');
      const mentionsOtherRosterPlayer = (rosterPlayerNames || []).some(otherName => {
        if (!otherName || canonicalInjuryPlayerKey(otherName) === targetKey) return false;
        return doesClauseMentionPlayer(unScopedGuard.fullBody, otherName);
      });
      if (!mentionsOtherRosterPlayer) {
        guard = unScopedGuard;
      }
    }
  }
  if (!guard) return null;

  const { fullBody, scoped, checkScope, pubMs, ageHours, ctx, effectiveCompletedKoMs, hasLongTermOrIrTimeline, cls } =
    guard;
  if (fullBody.length < 15) return null;

  const sanitizedHealthScope = sanitizeTextForPlayerHealthCheck(checkScope);
  if (!INJURY_NEWS_TOPIC_RELEVANCE_RE.test(sanitizedHealthScope)) {
    return null;
  }
  // Reject editorial analysis/opinion/memoir columns (e.g. "The Counterpuncher: Brock Purdy, the Giants' blitz
  // and a broken hand in New Jersey" on `/san-francisco-49ers-analysis/`) from a player's Health -> Injury News
  // drawer unless the scoped clause carries explicit practice/rehab/medical/status reporting.
  if (
    isEditorialFeatureOrAnalysisArticle(item) &&
    !INJURY_REHAB_COLOR_DETAIL_RE.test(sanitizedHealthScope) &&
    !INJURY_MEDICAL_DIAGNOSTIC_OR_QUOTE_RE.test(sanitizedHealthScope) &&
    !INJURY_STATUS_MILESTONE_RE.test(sanitizedHealthScope) &&
    !/\b(?:practice\s+report|did\s+not\s+practice|limited\s+(?:at|in)\s+practice|full\s+participant|injury\s+report|game-time\s+decision|questionable|doubtful)\b/i.test(
      sanitizedHealthScope
    )
  ) {
    return null;
  }
  // Reject generic press-conference / transcript topic lists ("discusses key injuries, Brock Purdy, Keenan Allen...")
  // when there is zero player-specific medical, body-part, practice, or status substance in the scoped clause.
  const isGenericPresserTopicList =
    /\b(?:transcripts?:|press\s+conference|presser|shares\s+(?:49ers\s+)?injury\s+updates|discusses\s+(?:key\s+)?injuries\s*,)/i.test(
      fullBody
    ) &&
    !/\b(?:ankle|knee|leg|lower[- ]leg|fibula|tibia|shin|hamstring|groin|calf|achilles|foot|toe|back|shoulder|elbow|wrist|hand|thumb|rib|chest|neck|hip|quad|concussion|adductor|oblique|pectoral|collarbone|illness|air\s*cast|carted|cart|dnp|limited|did not practice|practiced|sidelined|ruled out|questionable|doubtful|injured reserve|\bir\b|21-day|mri|surgery|sprain|strain|tear|fracture|setback|rehab|trending\s+(?:up|down))\b/i.test(
      sanitizedHealthScope
    );
  if (isGenericPresserTopicList) {
    return null;
  }

  // 1. Shared General-News Foundation (`computeWireStoryRank` + `computeTopSignalScore`):
  //    Inherits authority tiers, corroboration velocity, rewrite-aggregator demotion, X-first priority,
  //    Kickoff Epoch Wall, and live in-game injury overrides from the app-wide News engine!
  const { enriched, topSignalScore } = buildUnifiedWireEnrichedItem(item, cls, fullBody, nowMs, ctx);
  const sharedNewsAnchor = Math.min(90, Math.max(0, topSignalScore)) * 0.42;

  // 2. Steep Medical Recency Curve (0..54 pts, 5.5-hour half-life) + pre-kickoff demotion
  const injPreKickoffDemote =
    Number.isFinite(effectiveCompletedKoMs) &&
    nowMs - effectiveCompletedKoMs <= 72 * 3_600_000 &&
    pubMs < effectiveCompletedKoMs - 10 * 60_000 &&
    !hasLongTermOrIrTimeline;
  const recencyScore = 54 * Math.pow(0.5, ageHours / 5.5) * (injPreKickoffDemote ? 0.35 : 1);

  // 3. Observational Side-Field & Rehab Progression Color (0..28 pts, 30h half-life)
  const salienceAgeDecay = Math.pow(0.5, ageHours / 30);
  let colorScore = 0;
  if (INJURY_REHAB_COLOR_DETAIL_RE.test(checkScope)) {
    colorScore += 24;
  }
  if (INJURY_CONTRASTIVE_COLOR_RE.test(checkScope) || INJURY_CONTRASTIVE_COLOR_RE.test(fullBody)) {
    colorScore += 6;
  }
  colorScore = Math.min(28, colorScore) * salienceAgeDecay * (injPreKickoffDemote ? 0.35 : 1);

  // 4. Medical Diagnostic / Coaching Quote / Timeline Detail (0..20 pts, age-decayed)
  let medicalScore = 0;
  if (INJURY_MEDICAL_DIAGNOSTIC_OR_QUOTE_RE.test(checkScope)) {
    medicalScore += 18;
  }
  if (
    player.health?.injuryType &&
    checkScope.toLowerCase().includes(String(player.health.injuryType).split(/[ ,/-]/)[0].toLowerCase())
  ) {
    medicalScore += 3;
  }
  medicalScore = Math.min(20, medicalScore) * salienceAgeDecay;

  // 5. Status Milestone / Late-Week Game-Availability Scoop vs Routine Participation (0..22 pts)
  const isLateWeekAvailabilityScoop =
    /\b(?:(?:confident|optimistic)[\s\S]{0,65}\b(?:good to go|will play|ready to go|able to play)|(?:good|ready)\s+to\s+go\s+for\s+(?:sunday|monday|thursday|saturday|week\s+\d+)|expected\s+to\s+(?:play|suit\s+up|be\s+activated|miss)|on\s+track\s+to\s+(?:play|suit\s+up)|did\s+not\s+elevate\s+any[\s\S]{0,30}practice[- ]squad|no\s+(?:official\s+)?injury\s+designation|does\s+not\s+(?:have|carry)\s+an?\s+(?:official\s+)?(?:injury\s+)?designation|officially\s+(?:active|inactive)|unlikely\s+to\s+(?:play|suit\s+up)|game-time\s+decision)\b/i.test(
      `${checkScope} ${fullBody}`
    );
  let milestoneScore = 0;
  if (enriched.isInGameInjury && ageHours <= 8) {
    milestoneScore = 24 * Math.pow(0.5, ageHours / 12);
  } else if (isLateWeekAvailabilityScoop) {
    milestoneScore = 22 * Math.pow(0.5, ageHours / 36);
  } else if (INJURY_STATUS_MILESTONE_RE.test(checkScope)) {
    milestoneScore = 16 * salienceAgeDecay;
  } else if (
    /\b(limited\s+(?:practice\s+)?participant|limited\s+today|did\s+not\s+practice|didn't\s+practice|not\s+practicing|no\s+practice\s+for|not\s+participating|full\s+participant|practiced\s+in\s+full)\b/i.test(
      fullBody
    )
  ) {
    milestoneScore = 10 * salienceAgeDecay;
  }

  // 6. Single-Player Focus Specificity (-8..+6 pts)
  // Demote articles/videos whose headline explicitly spotlights a DIFFERENT player (by full name) without naming `player`
  // (e.g., a Mike Evans-headlined article briefly mentioning Renardo Green in the body), so direct player reports rank #1
  // while keeping the roundup available when no direct items exist.
  const rawHeadline = String(item.title || item.headline || '').trim();
  const isNonTweetWithHeadline = item.type !== 'tweet' && rawHeadline.length > 0;
  const headlineMentionsTarget =
    isNonTweetWithHeadline && doesClauseMentionPlayer(rawHeadline, player.name, { allowSurname: true });
  const targetCanonKey = canonicalInjuryPlayerKey(player.name);
  const headlineNamesOtherPlayer =
    isNonTweetWithHeadline &&
    !headlineMentionsTarget &&
    (Array.isArray(item.mentionedPlayers) ? item.mentionedPlayers : [])
      .map(mp => (typeof mp === 'string' ? mp : mp?.name || ''))
      .concat(rosterPlayerNames)
      .some(
        otherName =>
          otherName &&
          canonicalInjuryPlayerKey(otherName) !== targetCanonKey &&
          doesClauseMentionPlayer(rawHeadline, otherName, { allowSurname: false })
      );
  const focusRatio = scoped ? scoped.length / Math.max(1, fullBody.length) : 0.4;
  const mentionedCnt = Array.isArray(item.mentionedPlayers) ? item.mentionedPlayers.length : 1;
  const focusScore = headlineNamesOtherPlayer
    ? -8
    : focusRatio >= 0.5 && mentionedCnt <= 3
      ? 6
      : mentionedCnt >= 5
        ? -4
        : 2;

  // 7. Superseded Earlier-Practice-Day & Pre-Practice Expectation Penalties (kickoff-day-aware: Sun W/T/F, Thu M/T/W, Mon T/F/S, Fri/Sat T/W/T, Wed S/M/T)
  const friLogged = Boolean(player.health?.fri && player.health.fri !== '-');
  const thuLogged = Boolean(player.health?.thu && player.health.thu !== '-');
  const upcomingKoForRank =
    ctx?.appData?.scheduleMatchup?.upcomingMatchup?.kickoffIso ||
    ctx?.appData?.scheduleMatchup?.upcomingMatchup?.dateIso ||
    '';
  const rankDayCols = resolvePracticeDayColumnLabels(upcomingKoForRank);
  const [rDay1, rDay2, rDay3] = rankDayCols.long.map(w => w.toLowerCase());
  const citesOnlyDay1OrDay2Practice =
    new RegExp(
      `\\b(?:${rDay1}|${rDay2})(?:['’]s)?\\s+(?:practice|session|injury\\s+report)|(?:in|at|for|missed|during)\\s+(?:${rDay1}|${rDay2})(?:['’]s)?\\s+(?:practice|session)|two\\s+more\\s+opportunities\\s+to\\s+practice\\b`,
      'i'
    ).test(fullBody) && !new RegExp(`\\b${rDay3}\\b`, 'i').test(fullBody);
  const citesOnlyDay1Practice =
    new RegExp(
      `\\b${rDay1}(?:['’]s)?\\s+(?:practice|session|injury\\s+report)|(?:in|at|for|missed|during)\\s+${rDay1}(?:['’]s)?\\s+(?:practice|session)|two\\s+more\\s+opportunities\\s+to\\s+practice\\b`,
      'i'
    ).test(fullBody) && !new RegExp(`\\b(?:${rDay2}|${rDay3})\\b`, 'i').test(fullBody);

  let supersededPenalty = 0;
  if (friLogged && ageHours > 18 && citesOnlyDay1OrDay2Practice) {
    supersededPenalty = -30;
  } else if (thuLogged && ageHours > 16 && citesOnlyDay1Practice) {
    supersededPenalty = -26;
  } else if (
    hasObservedPracticeThisWeek &&
    ageHours > 10 &&
    FUTURE_PRACTICE_EXPECTATION_GUARD_RE.test(checkScope) &&
    !INJURY_REHAB_COLOR_DETAIL_RE.test(checkScope) &&
    milestoneScore < 6
  ) {
    supersededPenalty = -18;
  }

  const totalScore = Number(
    (
      sharedNewsAnchor +
      recencyScore +
      colorScore +
      medicalScore +
      milestoneScore +
      focusScore +
      supersededPenalty
    ).toFixed(2)
  );

  return {
    totalScore,
    sharedNewsAnchor: Number(sharedNewsAnchor.toFixed(2)),
    recencyScore: Number(recencyScore.toFixed(2)),
    salienceScore: Number((sharedNewsAnchor + colorScore + medicalScore + milestoneScore + focusScore).toFixed(2)),
    hasRehabColor: colorScore >= 20,
    ageHours: Number(ageHours.toFixed(2)),
    scopedText: checkScope,
    classifiedMeta: enriched
  };
}

/**
 * Returns the deduplicated list of injury & recovery tweets, videos, and articles for `player`.
 * Defaults to `sortMode = 'top'` (Joint Recency + Medical Salience, used by the Team Health table's
 * single-blurb picker). Pass `sortMode = 'latest'` for a strictly chronological recovery timeline
 * (newest first, with live in-game urgent injury updates still pinned #1), used by the Player Sheet.
 */
export function rankPlayerInjuryNews(
  player = null,
  {
    rawStream = [],
    appData = null,
    userPrefs = null,
    reportersById = null,
    nowMs = Date.now(),
    maxAgeDays = 8,
    maxItems = 25,
    includeFallbackCard = true,
    sortMode = 'top'
  } = {}
) {
  if (!player?.name) return [];
  const activeSort = normalizeNewsSortMode(sortMode);
  const h = player.health || {};
  const rosterPlayers = appData?.roster?.players || [];
  const rosterPlayerNames = rosterPlayers.map(rp => rp?.name).filter(Boolean);
  const gameCtx = appData ? resolveGameNewsContext(appData, nowMs) : null;
  const lastCompletedKickoffMs = resolveLastCompletedKickoffMs(appData, gameCtx);
  const hasObservedPracticeThisWeek =
    (h.wed && h.wed !== '-') || (h.thu && h.thu !== '-') || (h.fri && h.fri !== '-');

  const scored = collectScoredPlayerCandidates(
    player,
    { rawStream, appData, userPrefs, reportersById, nowMs },
    cand =>
      computeInjuryNewsRankScore(cand, {
        player,
        rosterPlayerNames,
        nowMs,
        maxAgeDays,
        lastCompletedKickoffMs,
        hasObservedPracticeThisWeek,
        appData,
        gameContext: gameCtx
      }),
    { requireSanitizedInjurySnippet: true }
  ).map(item => {
    const meta = item._rankMeta;
    const { _rankMeta, ...cleanItem } = item;
    return {
      ...cleanItem,
      injuryRankScore: meta.totalScore,
      injurySalienceScore: meta.salienceScore,
      hasRehabColor: meta.hasRehabColor
    };
  });

  // Ensure at most ONE breaking injury update for this player keeps urgent breaking status & top-pinning
  const enforcedScored = enforceSingleBreakingInjuryPerPlayer(scored, {
    nowMs,
    rosterPlayers: Array.isArray(appData?.roster?.players) ? appData.roster.players : player ? [player] : []
  });

  if (activeSort === 'latest') {
    // Chronological timeline: live in-game urgent pin -> newest timestamp -> injuryRankScore tiebreak
    enforcedScored.sort(
      (a, b) =>
        compareLatestNewsItems(a, b) ||
        (parseFlexibleIsoMs(b.publishedAt) || 0) - (parseFlexibleIsoMs(a.publishedAt) || 0) ||
        (b.injuryRankScore || 0) - (a.injuryRankScore || 0)
    );
  } else {
    // Default ('top'): live in-game urgent pin -> Joint Recency + Medical Salience score desc -> newest timestamp
    enforcedScored.sort((a, b) => {
      const aLive = a?.isInGameInjury && isUrgentBreakingBadge(a?.breakingBadge) ? 1 : 0;
      const bLive = b?.isInGameInjury && isUrgentBreakingBadge(b?.breakingBadge) ? 1 : 0;
      if (aLive !== bLive) return bLive - aLive;
      return (
        b.injuryRankScore - a.injuryRankScore ||
        (parseFlexibleIsoMs(b.publishedAt) || 0) - (parseFlexibleIsoMs(a.publishedAt) || 0)
      );
    });
  }

  // Consolidate only bare multi-player dry practice-report list tweets into `confirmingReports`
  // while keeping every distinct tweet, video, and article visible in the player's Health list!
  const deduped = [];
  for (const item of enforcedScored) {
    const itemMs = parseFlexibleIsoMs(item.publishedAt) || 0;
    const itemText = `${item.fullText || ''} ${item.title || ''} ${item.summary || ''}`.toLowerCase();
    const bucketTag =
      item.type === 'tweet' &&
      !item.videoStreamUrl &&
      !item.videoId &&
      !INJURY_REHAB_COLOR_DETAIL_RE.test(itemText) &&
      item.wireSource !== 'espn_player_wire' &&
      /\b(pre\s+practice\s+report|practice\s+report\s*:\s*not\s+participating|not\s+participating\s+(?:wr|rb|cb|dl|dt|de|lb|ol|ot|te|qb|s)|no\s+practice\s+for\s+.*or)\b/.test(
        itemText
      )
        ? 'multi_player_practice_list'
        : null;

    if (bucketTag) {
      const existingLead = deduped.find(d => {
        if (d._injuryDedupTag !== bucketTag) return false;
        const dMs = parseFlexibleIsoMs(d.publishedAt) || 0;
        return Math.abs(dMs - itemMs) <= 14 * 3_600_000;
      });
      if (existingLead) {
        if (!Array.isArray(existingLead.confirmingReports)) existingLead.confirmingReports = [];
        if (
          !existingLead.confirmingReports.some(
            cr => (cr.author || '').toLowerCase() === (item.author || '').toLowerCase()
          ) &&
          (existingLead.author || '').toLowerCase() !== (item.author || '').toLowerCase()
        ) {
          existingLead.confirmingReports.push(item);
        }
        continue;
      }
    }

    deduped.push({
      ...item,
      _injuryDedupTag: bucketTag,
      confirmingReports: Array.isArray(item.confirmingReports) ? [...item.confirmingReports] : []
    });
    if (deduped.length >= maxItems) break;
  }

  // Clean fallback: if an injured player has no matched stream card in the feed yet,
  // synthesize a grounded beat/medical update card from their verified ESPN/RotoWire/49ers.com injury note
  if (deduped.length === 0 && includeFallbackCard) {
    const activeTeamInj = resolveTeamConfig(appData?.meta?.teamAbbr || getActiveTeamConfig());
    const teamNickInj = activeTeamInj?.nickname || 'NFL';
    const clubInjUrl = activeTeamInj?.clubInjuryUrl || `https://www.${activeTeamInj?.clubDomain || 'nfl.com'}/team/injury-report/`;
    const fallbackProse = pickMeaningfulInjuryComment(h.irBeatNote, h.longComment, h.shortComment, player.beatComment);
    if (fallbackProse && !isBareStatusPlaceholderComment(fallbackProse)) {
      const parsedAttr = extractBeatAttributionFromText(fallbackProse, {
        reporterId: null,
        reporterName: `${teamNickInj} Beat & Medical Desk`,
        outletId: 'espn',
        outletName: `ESPN / ${teamNickInj} Beat`
      });
      const hasEspnId = /^\d+$/.test(String(player.id || ''));
      const fallbackUrl = sanitizeExternalUrl(
        hasEspnId
          ? buildEspnPlayerNewsAnchorUrl(player.id, player.name, fallbackProse)
          : player.espnUrl || clubInjUrl,
        clubInjUrl
      );
      const authorProfile = sanitizeExternalUrl(
        parsedAttr.xUrl || parsedAttr.authorProfileUrl || fallbackUrl,
        fallbackUrl
      );
      deduped.push({
        id: `inj_fallback_${player.id || player.name}`,
        type: 'article',
        wireSource: 'espn_player_wire',
        title: fallbackProse,
        headline: fallbackProse,
        fullText: null,
        isFullTweet: false,
        summary: '',
        author: parsedAttr.author || `${teamNickInj} Beat & Medical Desk`,
        authorHandle: parsedAttr.authorHandle || '',
        authorProfileUrl: authorProfile,
        outletName: parsedAttr.outletName || 'ESPN Injury Wire',
        publishedAt: appData?.health?.updatedAt || appData?.meta?.updatedAt || new Date(nowMs).toISOString(),
        url: fallbackUrl,
        injuryRankScore: 50,
        injurySalienceScore: 25,
        hasRehabColor: INJURY_REHAB_COLOR_DETAIL_RE.test(fallbackProse),
        confirmingReports: []
      });
    }
  }

  return deduped;
}

/**
 * Computes a unified player-centric `Top` score for `Overview -> Recent Mentions (7d)` by directly
 * building on the app-wide `News & Film` `Top` algorithm (`computeWireStoryRank` + `computeTopSignalScore`)
 * and layering ONLY player-focus relevance & noise modifiers on top—so general news improvements
 * automatically lift both `News & Film` and Player Card `Recent Mentions`.
 */
export function computeOverviewMentionRankScore(
  item = {},
  {
    player = null,
    rosterPlayerNames = [],
    nowMs = Date.now(),
    maxAgeDays = 7,
    lastCompletedKickoffMs = null,
    appData = null,
    gameContext = null
  } = {}
) {
  const guard = evaluatePlayerNewsCandidateGuard(item, {
    player,
    rosterPlayerNames,
    nowMs,
    maxAgeDays,
    lastCompletedKickoffMs,
    appData,
    gameContext,
    requireScopedClause: false
  });
  if (!guard) return null;

  const { primaryLead: primaryText, secondaryText, fullBody, scoped, checkScope, ageHours, ctx, cls } = guard;

  // 1. Primary Subject vs. Secondary Ripple Mention Multiplier
  const leadClause = (primaryText.split(/[.;!?\n]/)[0] || primaryText).trim();
  const inLeadClause = doesClauseMentionPlayer(leadClause, player.name, { allowSurname: true });
  const mentionedCnt = Array.isArray(item.mentionedPlayers) ? item.mentionedPlayers.length : 1;
  const isSoleSubjectInSummary =
    !inLeadClause &&
    mentionedCnt === 1 &&
    Boolean(secondaryText) &&
    doesClauseMentionPlayer(secondaryText, player.name, { allowSurname: true });
  const isPrimaryPlayerFocus = inLeadClause || isSoleSubjectInSummary;
  const isOtherPlayerTransactionLead =
    !isPrimaryPlayerFocus &&
    /\b(trade[sd]?\s+for|completing\s+a\s+trade|acquir(?:e|ed|ing)|designate[sd]?|opened\s+the\s+practice\s+window\s+for|signed|waived)\b/i.test(
      leadClause
    );
  const focusRatio = scoped ? scoped.length / Math.max(1, fullBody.length) : 0.45;

  // 2. Shared App-Wide `News & Film` `Top` Foundation (`computeWireStoryRank` + `computeTopSignalScore`)
  //    Suppress breaking/tier boosts when the headline is actually another player's transaction.
  const { enriched, topSignalScore } = buildUnifiedWireEnrichedItem(item, cls, fullBody, nowMs, ctx, {
    suppressBreaking: isOtherPlayerTransactionLead
  });

  let focusMult = 0.68;
  if (isPrimaryPlayerFocus || enriched.isInGameInjury) {
    focusMult = (focusRatio >= 0.55 || isSoleSubjectInSummary) && mentionedCnt <= 2 ? 1.35 : 1.18;
  } else if (isOtherPlayerTransactionLead) {
    focusMult = 0.32;
  } else if (mentionedCnt >= 5) {
    focusMult = 0.55;
  }

  // 3. Player-Card Substance & Noise Modifiers (mock drafts / trivia demoted; film/milestone/rehab lifted)
  const hasFootballOrMedicalSubstance =
    INJURY_REHAB_COLOR_DETAIL_RE.test(checkScope) ||
    INJURY_MEDICAL_DIAGNOSTIC_OR_QUOTE_RE.test(checkScope) ||
    INJURY_STATUS_MILESTONE_RE.test(checkScope) ||
    OVERVIEW_ON_FIELD_SUBSTANCE_RE.test(checkScope) ||
    /\b(\d+\s+snaps|starting\s+(?:defense|offense)|matched\s+up\s+against|targets|tackles|yards|pass\s+breakups?|left\s+with\s+a|exited\s+with|suffered\s+a|sustained\s+a|injury\s+update)\b/i.test(
      checkScope
    );

  let substanceMult = 1.0;
  if (OVERVIEW_MOCK_DRAFT_RE.test(fullBody)) {
    substanceMult = 0.25;
  } else if (OVERVIEW_TRIVIA_OR_BEEF_RE.test(fullBody)) {
    substanceMult = 0.55;
  } else if (hasFootballOrMedicalSubstance) {
    substanceMult = isPrimaryPlayerFocus ? 1.24 : 1.08;
  }

  // Keep live in-game injuries strictly pinned above standard chatter on this player's card
  const urgentInGameFloor = enriched.isInGameInjury && ageHours <= 6 ? 120 : 0;
  const totalScore = Number((urgentInGameFloor + topSignalScore * focusMult * substanceMult).toFixed(4));

  return {
    totalScore,
    topSignalScore: Number(topSignalScore.toFixed(4)),
    focusMult,
    substanceMult,
    ageHours: Number(ageHours.toFixed(2)),
    isOtherPlayerTransactionLead,
    classifiedMeta: enriched
  };
}

/**
 * Stack-ranks (or chronologically sorts via `sortMode: 'top' | 'latest'`), link-verifies, and
 * deduplicates `Overview -> Recent Mentions (7d)` for `player`, sharing the unified `News & Film`
 * user-prefs, `StoryRank` / `computeTopSignalScore`, and `compareLatestNewsItems` primitives.
 */
export function rankPlayerOverviewMentions(
  player = null,
  {
    rawStream = [],
    appData = null,
    userPrefs = null,
    reportersById = null,
    nowMs = Date.now(),
    maxAgeDays = 7,
    maxItems = 10,
    sortMode = 'top'
  } = {}
) {
  if (!player?.name) return [];
  const activeSort = normalizeNewsSortMode(sortMode);
  const rosterPlayers = appData?.roster?.players || [];
  const rosterPlayerNames = rosterPlayers.map(rp => rp?.name).filter(Boolean);
  const gameCtx = appData ? resolveGameNewsContext(appData, nowMs) : null;
  const lastCompletedKickoffMs = resolveLastCompletedKickoffMs(appData, gameCtx);

  const scored = collectScoredPlayerCandidates(
    player,
    { rawStream, appData, userPrefs, reportersById, nowMs },
    cand =>
      computeOverviewMentionRankScore(cand, {
        player,
        rosterPlayerNames,
        nowMs,
        maxAgeDays,
        lastCompletedKickoffMs,
        appData,
        gameContext: gameCtx
      }),
    { requireSanitizedInjurySnippet: false }
  ).map(item => {
    const meta = item._rankMeta;
    const { _rankMeta, ...cleanItem } = item;
    return {
      ...cleanItem,
      overviewRankScore: meta.totalScore
    };
  });

  // Always pick the highest-ranked lead card first when collapsing duplicate echoes
  scored.sort(
    (a, b) =>
      b.overviewRankScore - a.overviewRankScore ||
      (parseFlexibleIsoMs(b.publishedAt) || 0) - (parseFlexibleIsoMs(a.publishedAt) || 0)
  );

  // Consolidate same-day duplicate quote/status echoes across the full 7d pool BEFORE sorting/slicing
  // so toggling `Top` <-> `Latest` operates on the exact same deduplicated pool and never drops fresh items!
  const deduped = [];
  for (const item of scored) {
    const itemMs = parseFlexibleIsoMs(item.publishedAt) || 0;
    const itemText = `${item.fullText || ''} ${item.title || ''} ${item.summary || ''}`.toLowerCase();
    const echoTag = OVERVIEW_TRIVIA_OR_BEEF_RE.test(itemText)
      ? /\bbeef|squashed|feud|all good now\b/.test(itemText)
        ? 'quote_beef'
        : /\bjersey|no\.\s*\d+\b/.test(itemText)
          ? 'quote_jersey'
          : null
      : !INJURY_REHAB_COLOR_DETAIL_RE.test(itemText) &&
          item.wireSource !== 'espn_player_wire' &&
          /\b(pre\s+practice\s+report|not\s+participating\s+wr|no\s+practice\s+for\s+.*or)\b/.test(itemText)
        ? 'multi_player_practice_list'
        : null;

    if (echoTag) {
      const existingLead = deduped.find(d => {
        if (d._overviewEchoTag !== echoTag) return false;
        const dMs = parseFlexibleIsoMs(d.publishedAt) || 0;
        return Math.abs(dMs - itemMs) <= 24 * 3_600_000;
      });
      if (existingLead) {
        if (!Array.isArray(existingLead.confirmingReports)) existingLead.confirmingReports = [];
        if (
          !existingLead.confirmingReports.some(cr => cr.url === item.url) &&
          existingLead.url !== item.url
        ) {
          existingLead.confirmingReports.push(item);
        }
        continue;
      }
    }

    deduped.push({
      ...item,
      _overviewEchoTag: echoTag,
      confirmingReports: Array.isArray(item.confirmingReports) ? [...item.confirmingReports] : []
    });
  }

  const enforcedDeduped = enforceSingleBreakingInjuryPerPlayer(deduped, {
    nowMs,
    rosterPlayers: Array.isArray(appData?.roster?.players) ? appData.roster.players : player ? [player] : []
  });

  if (activeSort === 'latest') {
    enforcedDeduped.sort(compareLatestNewsItems);
  } else {
    enforcedDeduped.sort((a, b) => {
      const aLive = a?.isInGameInjury && isUrgentBreakingBadge(a?.breakingBadge) ? 1 : 0;
      const bLive = b?.isInGameInjury && isUrgentBreakingBadge(b?.breakingBadge) ? 1 : 0;
      if (aLive !== bLive) return bLive - aLive;
      const diff = (b.overviewRankScore || 0) - (a.overviewRankScore || 0);
      if (diff !== 0) return diff;
      return (parseFlexibleIsoMs(b.publishedAt) || 0) - (parseFlexibleIsoMs(a.publishedAt) || 0);
    });
  }

  const sliced = enforcedDeduped.slice(0, maxItems);
  // Format balance on default `Top` view: when breaking article syndication fills all `maxItems` slots,
  // guarantee at least 1-2 highest-ranked beat tweets remain visible if present in the 7d pool (all 32 teams).
  if (activeSort === 'top' && maxItems >= 4 && sliced.length >= maxItems) {
    const hasTweetInSlice = sliced.some(it => it?.type === 'tweet');
    if (!hasTweetInSlice) {
      const topPoolTweets = enforcedDeduped.slice(maxItems).filter(it => it?.type === 'tweet').slice(0, 2);
      if (topPoolTweets.length > 0) {
        let replaceIdx = sliced.length - 1;
        for (const tw of topPoolTweets) {
          while (replaceIdx >= 2 && sliced[replaceIdx]?.isInGameInjury && isUrgentBreakingBadge(sliced[replaceIdx]?.breakingBadge)) {
            replaceIdx--;
          }
          if (replaceIdx >= 2) {
            sliced[replaceIdx] = tw;
            replaceIdx--;
          }
        }
      }
    }
  }
  return sliced;
}

/**
 * Builds the sorted list of entries for the `Game & Season -> Health -> Injury News` card:
 *  - Includes every genuinely injured player on the weekly Injury Report (excluding healthy `NIR - Rest` maintenance entries)
 *  - Sorted strictly from LOWEST to HIGHEST Play Likelihood (`playProbabilityPct` asc)
 *  - Attaches the single top-ranked (`#1` Recency + Salience) tweet or article per injured player
 */
export function buildTeamInjuryNewsFeed(
  appData = {},
  { userPrefs = null, reportersById = null, nowMs = Date.now(), injuryRowsOverride = null } = {}
) {
  const rosterPlayers = Array.isArray(appData?.roster?.players) ? appData.roster.players : [];
  const byId = new Map(rosterPlayers.map(p => [String(p.id), p]));
  const byNorm = new Map(
    rosterPlayers.map(p => [
      String(p.name || '')
        .toLowerCase()
        .replace(/\b(?:jr\.?|sr\.?|ii|iii|iv|v)\b/g, '')
        .replace(/[^a-z0-9]/g, ''),
      p
    ])
  );

  const reportRows = Array.isArray(injuryRowsOverride)
    ? injuryRowsOverride
    : Array.isArray(appData?.health?.practiceReport)
      ? appData.health.practiceReport
      : [];

  const rawStream = Array.isArray(appData?.news?.rawStream) ? appData.news.rawStream : [];
  const entries = [];
  const seenPlayerIds = new Set();

  for (const row of reportRows) {
    if (!row || isPureVeteranRestEntry(row)) continue;
    const injClean = String(row.injuryType || '').trim();
    if (/healthy scratch|coach'?s decision/i.test(injClean)) continue;
    if (/^cleared\s*[—-]\s*no designation$/i.test(injClean) && Number(row.playProbabilityPct ?? 99) >= 90) {
      continue;
    }

    const normKey = String(row.name || '')
      .toLowerCase()
      .replace(/\b(?:jr\.?|sr\.?|ii|iii|iv|v)\b/g, '')
      .replace(/[^a-z0-9]/g, '');
    const rp = (row.playerId && byId.get(String(row.playerId))) || byNorm.get(normKey) || null;
    const pid = String(row.playerId || rp?.id || normKey);
    if (!pid || seenPlayerIds.has(pid)) continue;
    seenPlayerIds.add(pid);

    const effectivePlayer = rp
      ? {
          ...rp,
          beatComment: row.beatComment || '',
          health: {
            ...(rp.health || {}),
            isInGameInjury: Boolean(row.isInGameInjury),
            isInGameReturned: Boolean(row.isInGameReturned),
            wed: row.wed ?? rp.health?.wed ?? '-',
            thu: row.thu ?? rp.health?.thu ?? '-',
            fri: row.fri ?? rp.health?.fri ?? '-',
            injuryType: row.injuryType || rp.health?.injuryType || '',
            status: row.gameStatus || rp.health?.status || '',
            playProbabilityPct: row.playProbabilityPct ?? rp.health?.playProbabilityPct ?? 50,
            playBadgeLabel: row.playBadgeLabel || rp.health?.playBadgeLabel || ''
          }
        }
      : {
          id: row.playerId || '',
          name: row.name,
          position: row.position || 'ATH',
          jersey: row.jersey ?? null,
          headshotUrl: row.headshotUrl || '',
          rosterBucket: 'active',
          beatComment: row.beatComment || '',
          health: {
            isInGameInjury: Boolean(row.isInGameInjury),
            isInGameReturned: Boolean(row.isInGameReturned),
            injuryType: row.injuryType || '',
            status: row.gameStatus || 'Questionable',
            wed: row.wed || '-',
            thu: row.thu || '-',
            fri: row.fri || '-',
            longComment: row.beatComment || '',
            shortComment: row.beatComment || '',
            playProbabilityPct: row.playProbabilityPct ?? 50,
            playBadgeLabel: row.playBadgeLabel || ''
          }
        };

    const rankedNews = rankPlayerInjuryNews(effectivePlayer, {
      rawStream,
      appData,
      userPrefs,
      reportersById,
      nowMs,
      maxAgeDays: 8,
      maxItems: 1
    });

    let topItem = rankedNews[0] || null;
    if (
      (row.isInGameInjury || row.isInGameReturned) &&
      row.inGameLatestItem &&
      isItemAllowedByUserPrefs(row.inGameLatestItem, userPrefs, reportersById)
    ) {
      const inGamePubMs = Date.parse(row.inGameLatestItem.publishedAt || '') || 0;
      const topPubMs = topItem ? Date.parse(topItem.publishedAt || '') || 0 : 0;
      if (!topItem || inGamePubMs >= topPubMs) {
        topItem = row.inGameLatestItem;
      }
    }

    if (topItem) {
      entries.push({
        playerId: rp?.id || row.playerId || '',
        name: effectivePlayer.name,
        position: effectivePlayer.position,
        jersey: effectivePlayer.jersey,
        headshotUrl: effectivePlayer.headshotUrl || '',
        rosterBucket: effectivePlayer.rosterBucket || row.rosterBucket || 'active',
        isIrReturnWindow: Boolean(row.isIrReturnWindow || (effectivePlayer.rosterBucket === 'ir' && effectivePlayer.health?.isPracticeWindowOpen)),
        isRecentIrPlacement: Boolean(row.isRecentIrPlacement || effectivePlayer.health?.isRecentIrPlacement),
        injuryType: row.injuryType || effectivePlayer.health?.injuryType || '',
        playProbabilityPct: Number(row.playProbabilityPct ?? effectivePlayer.health?.playProbabilityPct ?? 50),
        playBadgeLabel: row.playBadgeLabel || effectivePlayer.health?.playBadgeLabel || '',
        capHit2026: Number(rp?.capHit2026 || 0),
        isInGameInjury: Boolean(row.isInGameInjury),
        isInGameReturned: Boolean(row.isInGameReturned),
        topItem
      });
    }
  }

  // Also surface active/IR roster players NOT yet on `practiceReport` who have fresh (<=48h)
  // breaking/in-game injury tweets in `rawStream` (e.g., Mon/Tue/in-game injuries before Wed report posts).
  const FRESH_WIRE_INJURY_WINDOW_MS = 48 * 3_600_000;
  const recentBreakingInjItems = rawStream.filter(it => {
    if (!it || !isItemAllowedByUserPrefs(it, userPrefs, reportersById)) return false;
    const pubMs = Date.parse(it.publishedAt || '') || 0;
    if (!pubMs || nowMs - pubMs > FRESH_WIRE_INJURY_WINDOW_MS) return false;
    return Boolean(
      it.isInGameInjury ||
        it.isPostGameInjuryUpdate ||
        it.category === 'injury' ||
        /^(?:LIVE )?INJURY\b/i.test(String(it.breakingBadge || ''))
    );
  });
  if (recentBreakingInjItems.length > 0 && rosterPlayers.length > 0) {
    for (const rp of rosterPlayers) {
      if (!rp?.name || rp.rosterBucket === 'ps') continue;
      const pid = String(rp.id || canonicalInjuryPlayerKey(rp.name));
      if (!pid || seenPlayerIds.has(pid)) continue;
      const hasFreshMention = recentBreakingInjItems.some(it => {
        const blob = `${it.title || ''} ${it.fullText || it.summary || ''}`;
        return doesClauseMentionPlayer(blob, rp.name);
      });
      if (!hasFreshMention) continue;
      const rankedExtra = rankPlayerInjuryNews(rp, {
        rawStream: recentBreakingInjItems,
        appData,
        userPrefs,
        reportersById,
        nowMs,
        maxAgeDays: 2,
        maxItems: 1
      });
      if (!rankedExtra[0]) continue;
      seenPlayerIds.add(pid);
      entries.push({
        playerId: rp.id || '',
        name: rp.name,
        position: rp.position || 'ATH',
        jersey: rp.jersey ?? null,
        headshotUrl: rp.headshotUrl || '',
        rosterBucket: rp.rosterBucket || 'active',
        isIrReturnWindow: Boolean(rp.rosterBucket === 'ir' && rp.health?.isPracticeWindowOpen),
        isRecentIrPlacement: Boolean(rp.health?.isRecentIrPlacement),
        injuryType: rp.health?.injuryType || 'Injury Update',
        playProbabilityPct: Number(rp.health?.playProbabilityPct ?? (rp.rosterBucket === 'ir' ? 0 : 65)),
        playBadgeLabel: rp.health?.playBadgeLabel || (rp.rosterBucket === 'ir' ? 'IR' : 'Monitoring'),
        capHit2026: Number(rp.capHit2026 || 0),
        isInGameInjury: Boolean(rankedExtra[0].isInGameInjury),
        isInGameReturned: false,
        topItem: rankedExtra[0]
      });
    }
  }

  // Strictly sort from lowest to highest play likelihood (tie-break by cap/starter weight)
  entries.sort(
    (a, b) =>
      a.playProbabilityPct - b.playProbabilityPct ||
      b.capHit2026 - a.capHit2026 ||
      a.name.localeCompare(b.name)
  );

  return entries;
}

// ============================================================================
// NFL IR / Reserve-NFI Return Designation Tracker & Postseason Allotment Model
// ============================================================================
// Per 2024–2026 NFL Roster Rules:
// - Each club receives 8 regular-season return designations shared across Injured Reserve (IR)
//   and Reserve/Non-Football Injury or Illness (NFI), including up to 2 cutdown-day DFR slots.
// - Reserve/PUP and Practice Squad Injured List returns do NOT consume IR return designations.
// - Opening a 21-day practice window (or placing on IR-DFR at cutdown) consumes a slot immediately,
//   even if the player is never activated and reverts to season-ending IR.
// - An individual player can be designated to return at most twice in a single season (each stint counts).
// - Playoff clubs receive 2 bonus postseason-only return designations, with unused regular-season
//   slots carrying over into the playoffs (maximum 10 total across regular season + postseason).

export const NFL_MAX_REGULAR_SEASON_IR_RETURNS = 8;
export const NFL_POSTSEASON_BONUS_IR_RETURNS = 2;
export const NFL_MAX_TOTAL_IR_RETURNS =
  NFL_MAX_REGULAR_SEASON_IR_RETURNS + NFL_POSTSEASON_BONUS_IR_RETURNS;
export const NFL_MAX_IR_RETURNS_PER_PLAYER = 2;

const IR_TX_POS_TOKEN =
  '(?:QBs?|RBs?|FBs?|WRs?|TEs?|OLs?|OTs?|OGs?|LTs?|RTs?|LGs?|RGs?|Gs?|Cs?|Ts?|DLs?|DEs?|DTs?|NTs?|EDGEs?|EDs?|LBs?|ILBs?|OLBs?|MLBs?|DBs?|CBs?|Ss?|SAFs?|FSs?|SSs?|Ks?|PKs?|Ps?|LSs?|KRs?|PRs?)';
const IR_TX_POS_PREFIX_RE = new RegExp(`^(?:${IR_TX_POS_TOKEN}(?:\\/${IR_TX_POS_TOKEN})?)\\s+`, 'i');

function irBasePlayerKey(name = '') {
  return collapseInitialDots(
    String(name || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’‘]/g, "'")
  )
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv|v)\.?$/i, '')
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isEditDistanceAtMostOne(a = '', b = '') {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let diffs = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      diffs += 1;
      if (diffs > 1) return false;
      if (a.length > b.length) i += 1;
      else if (b.length > a.length) j += 1;
      else {
        i += 1;
        j += 1;
      }
    }
  }
  return diffs + (a.length - i) + (b.length - j) <= 1;
}

function resolveIrFuzzyPlayerKey(rawName = '', stateMap = new Map()) {
  const k = irBasePlayerKey(rawName);
  if (!k) return '';
  if (stateMap.has(k)) return k;
  const parts = k.split(' ');
  if (parts.length >= 2) {
    const first = parts[0];
    const last = parts.slice(1).join(' ');
    for (const existing of stateMap.keys()) {
      const ep = existing.split(' ');
      if (ep.length < 2) continue;
      const ef = ep[0];
      const el = ep.slice(1).join(' ');
      // Same last name + nickname/prefix first name (Irvin/Irv, Christopher/Chris, Cameron/Cam)
      if (el === last && first.length >= 3 && ef.length >= 3 && (first.startsWith(ef) || ef.startsWith(first))) {
        return existing;
      }
      // Same last name + 1-char typo in 5+ letter first name (Jordon/Jordan)
      if (el === last && first.length >= 5 && ef.length >= 5 && isEditDistanceAtMostOne(first, ef)) {
        return existing;
      }
      // Same first name + 1-char typo in 4+ letter last name (Iosivs/Iosivas, Woods/Wood, Gililam/Gilliam)
      if (ef === first && last.length >= 4 && el.length >= 4 && isEditDistanceAtMostOne(last, el)) {
        return existing;
      }
    }
  }
  return k;
}

const IR_TX_WORD_POS_PREFIX_RE =
  /^(?:rookie|veteran|all[- ]pro|pro[- ]bowl|quarterback|running\s+back|fullback|wide\s+receiver|wideout|tight\s+end|offensive\s+(?:tackle|guard|lineman)|left\s+(?:tackle|guard)|right\s+(?:tackle|guard)|center|defensive\s+(?:tackle|end|lineman|back)|nose\s+tackle|edge\s+rusher|linebacker|inside\s+linebacker|outside\s+linebacker|middle\s+linebacker|cornerback|safety|free\s+safety|strong\s+safety|nickelback|kicker|placekicker|punter|long\s+snapper)\s+/i;

export function extractPlayerNamesFromTxClause(rawClause = '') {
  const cleaned = String(rawClause || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'")
    .replace(/\bfrom\s+[A-Z][a-zA-Z.'\s]+practice squad\b/gi, '')
    .trim();
  return cleaned
    .split(/\s*,\s*|\s+and\s+/i)
    .map(part => {
      let s = part.trim();
      while (IR_TX_POS_PREFIX_RE.test(s) || IR_TX_WORD_POS_PREFIX_RE.test(s)) {
        s = s.replace(IR_TX_POS_PREFIX_RE, '').replace(IR_TX_WORD_POS_PREFIX_RE, '').trim();
      }
      return s;
    })
    .filter(p => /^[A-Za-z][a-zA-Z'. -]{2,}$/.test(p) && p.includes(' '));
}

function splitTxDescriptionSentences(description = '') {
  return String(description || '')
    .replace(/[’‘]/g, "'")
    .replace(/\b(Jr|Sr)\.(?=\s+(?:Re-?signed|Signed|Waived|Released|Placed|Activated|Elevated|Designated|Reinstated|Acquired|Traded|Claimed|Restored|Restructured|Terminated|Promoted|Reverted|Agreed|Exercised|Tendered|Announced|Assigned|Opened|Suspended)\b)/gi, '$1__SENT_BREAK__')
    .replace(/\b([A-Za-z])\.\s*([A-Za-z])\./g, '$1$2')
    .replace(/\b(Jr|Sr|St)\./gi, '$1')
    .split(/__SENT_BREAK__\s*|(?<![\s.][A-Za-z])\.\s+|\.$/)
    .map(s => s.replace(/__SENT_BREAK__/g, '').trim())
    .filter(Boolean);
}

/**
 * Replays ESPN team transactions chronologically to compute exact regular-season & postseason
 * IR/Reserve-NFI return designations with stint-aware deduplication, missing-designation
 * backfill, PUP/PS-IR exclusion, and cutdown-day DFR support across all 32 NFL clubs.
 */
export function analyzeIrReturnTransactions(
  transactions = [],
  { seasonYear = 2026, postseasonStartIso = null, teamRoster = [] } = {}
) {
  const yr = Number(seasonYear) || 2026;
  const seasonFloorMs = Date.UTC(yr, 1, 15); // Feb 15 (post prior Super Bowl)
  const cutdownFloorMs = Date.UTC(yr, 7, 25); // Aug 25 (53-man cutdown DFR & regular season window)
  const parsedPostStart = postseasonStartIso ? Date.parse(postseasonStartIso) : NaN;
  const postseasonStartMs = !Number.isNaN(parsedPostStart)
    ? parsedPostStart
    : Date.UTC(yr + 1, 0, 10); // Default Jan 10 (Monday after Week 18)

  const rosterByKey = new Map();
  for (const p of teamRoster || []) {
    const rk = irBasePlayerKey(p?.name);
    if (rk && !rosterByKey.has(rk)) rosterByKey.set(rk, p);
  }

  const stateMap = new Map();
  const events = [];

  const sortedAsc = [...(transactions || [])]
    .filter(tx => {
      const ms = Date.parse(tx?.date || tx?.dateIso || '');
      return !Number.isNaN(ms) && ms >= seasonFloorMs;
    })
    .sort((a, b) => Date.parse(a.date || a.dateIso) - Date.parse(b.date || b.dateIso));

  const ensurePlayer = rawName => {
    const key = resolveIrFuzzyPlayerKey(rawName, stateMap);
    if (!stateMap.has(key)) {
      const rosterMatch = rosterByKey.get(key) || null;
      stateMap.set(key, {
        key,
        name: rosterMatch?.name || rawName,
        playerId: rosterMatch?.id || null,
        pos: rosterMatch?.position || '',
        onPup: false,
        onNfi: false,
        onIr: false,
        placedOnIrDate: null,
        designatedToReturnOpen: false,
        designatedToReturnDate: null,
        currentStintCounted: false,
        stintCount: 0,
        lastEventIdx: -1,
        lastReturnMs: 0
      });
    }
    return stateMap.get(key);
  };

  const recordReturn = (st, dateIso, dateMs, listType, actionKind) => {
    if (dateMs < cutdownFloorMs) return;
    const shortDate = String(dateIso || '').slice(0, 10);
    if (st.currentStintCounted) {
      if (st.lastEventIdx >= 0 && events[st.lastEventIdx]) {
        const prevEv = events[st.lastEventIdx];
        if (actionKind === 'activated') {
          prevEv.status = 'activated';
          prevEv.activatedDate = shortDate;
        } else if (actionKind === 'window_open' && prevEv.status === 'cutdown_dfr') {
          prevEv.status = 'window_open';
          prevEv.windowOpenedDate = shortDate;
        }
      }
      st.lastReturnMs = Math.max(st.lastReturnMs, dateMs);
      return;
    }
    if (st.stintCount >= NFL_MAX_IR_RETURNS_PER_PLAYER) return;

    const phase = dateMs >= postseasonStartMs ? 'postseason' : 'regular';
    const ev = {
      key: st.key,
      player: st.name,
      playerId: st.playerId || null,
      pos: st.pos || '',
      date: shortDate,
      dateMs,
      phase,
      list: listType === 'NFI' ? 'NFI' : 'IR',
      status:
        actionKind === 'activated'
          ? 'activated'
          : actionKind === 'cutdown_dfr'
            ? 'cutdown_dfr'
            : 'window_open',
      activatedDate: actionKind === 'activated' ? shortDate : null,
      reclassifiedPup: false
    };
    st.lastEventIdx = events.length;
    events.push(ev);
    st.currentStintCounted = true;
    st.stintCount += 1;
    st.lastReturnMs = dateMs;
  };

  for (const tx of sortedAsc) {
    const dateIso = String(tx.date || tx.dateIso || '');
    const dateMs = Date.parse(dateIso);
    const sentences = splitTxDescriptionSentences(tx.description || '');

    for (const sent of sentences) {
      // Never count Practice Squad Injured List transactions against active-53 IR return designations
      if (
        /practice\s+squad[\s/]+injured|to\s+the\s+practice\s+squad\s+from\s+the\s+injured\s+list/i.test(
          sent
        )
      ) {
        continue;
      }

      let m;

      // 1. Compound placement ("Placed QB X on injured reserve and TE Y on the reserve/non-football illness list, designated for return")
      if (
        (m = sent.match(
          /^Placed\s+(.+?)\s+on\s+(?:reserve\/)?injured(?:\s+reserve)?\s+and\s+(.+?)\s+on\s+(?:the\s+)?(?:reserve\/)?(?:NFI|non-football\s+(?:injury|illness))(?:\s+list)?(.*)$/i
        ))
      ) {
        const isDfr = /designated\s+(?:for|to)\s+return/i.test(m[3] || '');
        for (const nm of extractPlayerNamesFromTxClause(m[1])) {
          const st = ensurePlayer(nm);
          st.onIr = true;
          st.onPup = false;
          st.placedOnIrDate = dateIso;
          st.designatedToReturnOpen = Boolean(isDfr);
          st.designatedToReturnDate = isDfr ? dateIso : null;
          if (dateMs > st.lastReturnMs) st.currentStintCounted = false;
          if (isDfr) recordReturn(st, dateIso, dateMs, 'IR', 'cutdown_dfr');
        }
        for (const nm of extractPlayerNamesFromTxClause(m[2])) {
          const st = ensurePlayer(nm);
          st.onNfi = true;
          if (dateMs > st.lastReturnMs) st.currentStintCounted = false;
          if (isDfr) recordReturn(st, dateIso, dateMs, 'NFI', 'cutdown_dfr');
        }
        continue;
      }

      // 2. Active/Reserve PUP placement (tracks PUP cohort so ambiguous "injured lists" won't false-count PUP players)
      if (
        (m = sent.match(
          /^Placed\s+(.+?)\s+on\s+(?:the\s+)?(?:active\/|reserve\/)?(?:PUP|physically\s+unable\s+to\s+perform)(?:\s+list)?/i
        ))
      ) {
        for (const nm of extractPlayerNamesFromTxClause(m[1])) {
          const st = ensurePlayer(nm);
          st.onPup = true;
        }
        continue;
      }

      // 3. Active/Reserve NFI placement (counts if placed with designated-for-return at cutdown / in-season)
      if (
        (m = sent.match(
          /^Placed\s+(.+?)\s+on\s+(?:the\s+)?(active\/|reserve\/)?(?:NFI|non-football\s+(?:injury|illness))(?:\s+list)?(.*)$/i
        ))
      ) {
        const isDfr = /designated\s+(?:for|to)\s+return/i.test(m[3] || '');
        for (const nm of extractPlayerNamesFromTxClause(m[1])) {
          const st = ensurePlayer(nm);
          st.onNfi = true;
          if (dateMs > st.lastReturnMs) st.currentStintCounted = false;
          if (isDfr) recordReturn(st, dateIso, dateMs, 'NFI', 'cutdown_dfr');
        }
        continue;
      }

      // 4. Placed / Placing / Reverted on Injured Reserve (with or without cutdown/in-season designated-for-return)
      if (
        (m = sent.match(
          /^(?:Placed|Placing|Reverted)\s+(.+?)\s+(?:on|in|to)\s+(?:the\s+)?(?:season-ending\s+)?(?:reserve\/injured(?:\s+reserve)?|injured\s+reserve)(.*)$/i
        ))
      ) {
        const isDfr = /designated\s+(?:for|to)\s+return/i.test(m[2] || '');
        for (const nm of extractPlayerNamesFromTxClause(m[1])) {
          const st = ensurePlayer(nm);
          st.onIr = true;
          st.onPup = false;
          st.placedOnIrDate = dateIso;
          st.designatedToReturnOpen = Boolean(isDfr);
          st.designatedToReturnDate = isDfr ? dateIso : null;
          if (dateMs > st.lastReturnMs) st.currentStintCounted = false;
          if (isDfr) recordReturn(st, dateIso, dateMs, 'IR', 'cutdown_dfr');
        }
        continue;
      }

      // 5. Announced player remains on IR with a designation to return (e.g. cutdown DFR confirmed on wire)
      if (
        (m = sent.match(
          /^Announced\s+(.+?)\s+remains\s+on\s+injured\s+reserve\s+with\s+a\s+designation\s+to\s+return/i
        ))
      ) {
        for (const nm of extractPlayerNamesFromTxClause(m[1])) {
          const st = ensurePlayer(nm);
          st.onIr = true;
          recordReturn(st, dateIso, dateMs, 'IR', 'window_open');
        }
        continue;
      }

      // 6. Designated to/for return / Opened 21-day practice window
      if (
        (m = sent.match(
          /^Designated\s+(.+?)\s+(?:to|for)\s+return\s+(?:from|off|form|to)\s+(?:the\s+)?(?:(?:their\s+)?respective\s+)?(reserve\/injured(?:\s+reservel?)?|injured\s+reservel?|injured\s+lists?|(?:reserve\/)?PUP(?:\s+list)?|physically\s+unable\s+to\s+perform(?:\s+list)?|(?:reserve\/)?(?:NFI|non-football\s+(?:injury|illness))(?:\s+list)?)/i
        )) ||
        (m = sent.match(/^Designated\s+(.+?)\s+(?:to|for)\s+return\s+to\s+practice$/i)) ||
        (m = sent.match(
          /^Opened\s+the\s+(injured\s+reserve|IR|PUP|NFI|non-football\s+(?:injury|illness))\s+practice\s+window\s+for\s+(.+?)$/i
        ))
      ) {
        const isOpenedAlt = /^Opened\s+the/i.test(sent);
        const isPracticeOnly = /to\s+return\s+to\s+practice$/i.test(sent);
        const namesClause = isOpenedAlt ? m[2] : m[1];
        const listLabel = isPracticeOnly ? 'ambiguous' : isOpenedAlt ? m[1] : m[2];
        const isPupExplicit = /PUP|physically\s+unable/i.test(listLabel);
        const isNfiExplicit = /NFI|non-football/i.test(listLabel);
        const isAmbiguous = isPracticeOnly || /injured\s+lists?/i.test(listLabel);

        for (const nm of extractPlayerNamesFromTxClause(namesClause)) {
          const st = ensurePlayer(nm);
          if (isPupExplicit) {
            st.onPup = true;
            continue;
          }
          // For ambiguous plural "injured lists" / "return to practice", skip players known to be on PUP
          if (isAmbiguous && st.onPup && !st.onIr) {
            continue;
          }
          const listType = isNfiExplicit || (!st.onIr && st.onNfi) ? 'NFI' : 'IR';
          st.designatedToReturnOpen = true;
          st.designatedToReturnDate = dateIso;
          recordReturn(st, dateIso, dateMs, listType, 'window_open');
        }
        continue;
      }

      // 7. Activated / Reinstated / Activating from explicit list (handles "from", "off", ESPN typo "form", "Reserve/Injured", "the injured reserve list", NFI, PUP)
      if (
        (m = sent.match(
          /^(?:Activated|Reinstated|Activating)\s+(.+?)\s+(?:from|off|form)\s+(?:the\s+)?(reserve\/injured(?:\s+reserve(?:\s+list)?)?|injured\s+reserve(?:\s+list)?|(?:active\/|reserve\/)?(?:PUP|physically\s+unable\s+to\s+perform)(?:\s+list)?|(?:active\/|reserve\/)?(?:NFI|non-football\s+(?:injury|illness))(?:\s+list)?|practice\s+squad|suspended\s+list|exempt\s+status|reserve\/left\s+squad\s+list)/i
        ))
      ) {
        const listLabel = m[2];
        const isActivePreseason = /active\//i.test(listLabel);
        const isPup = /PUP|physically\s+unable/i.test(listLabel);
        const isNfi = /NFI|non-football/i.test(listLabel);
        const isIr = /reserve\/injured|injured\s+reserve/i.test(listLabel);

        for (const nm of extractPlayerNamesFromTxClause(m[1])) {
          const st = ensurePlayer(nm);
          if (isPup) {
            // Reconcile ESPN mislabel (e.g., player designated as "injured reserve" then activated "off reserve/PUP" within 28d)
            if (
              st.currentStintCounted &&
              st.lastEventIdx >= 0 &&
              events[st.lastEventIdx] &&
              dateMs - events[st.lastEventIdx].dateMs <= 28 * 86_400_000
            ) {
              events[st.lastEventIdx].reclassifiedPup = true;
              st.currentStintCounted = false;
              st.stintCount = Math.max(0, st.stintCount - 1);
            }
            st.onPup = false;
            continue;
          }
          if (isActivePreseason) {
            st.onNfi = false;
            continue;
          }
          if (isIr || isNfi) {
            recordReturn(st, dateIso, dateMs, isNfi ? 'NFI' : 'IR', 'activated');
            st.onIr = false;
            st.onNfi = false;
            st.designatedToReturnOpen = false;
            st.designatedToReturnDate = null;
          }
        }
        continue;
      }

      // 8. Bare "Activated <Player(s)>" without list suffix (ESPN shorthand for IR activation when player was on IR/post-Week-3)
      if (
        (m = sent.match(/^(?:Activated|Reinstated)\s+(.+?)$/i)) &&
        !/\b(?:from|off|form|to)\b/i.test(m[1])
      ) {
        for (const nm of extractPlayerNamesFromTxClause(m[1])) {
          const st = ensurePlayer(nm);
          if (st.onPup && !st.onIr) {
            st.onPup = false;
            continue;
          }
          if (st.onIr || st.onNfi || st.currentStintCounted || dateMs >= Date.UTC(yr, 8, 25)) {
            recordReturn(st, dateIso, dateMs, st.onNfi && !st.onIr ? 'NFI' : 'IR', 'activated');
            st.onIr = false;
            st.onNfi = false;
            st.designatedToReturnOpen = false;
            st.designatedToReturnDate = null;
          }
        }
        continue;
      }
    }
  }

  const validEvents = events
    .filter(ev => !ev.reclassifiedPup)
    .map(ev => ({
      player: ev.player,
      playerId: ev.playerId || null,
      pos: ev.pos || '',
      date: ev.date,
      activatedDate: ev.activatedDate || null,
      phase: ev.phase,
      list: ev.list,
      status: ev.status
    }));

  const usedRegularSeasonIrDesignations = validEvents.filter(e => e.phase === 'regular').length;
  const usedPostseasonIrDesignations = validEvents.filter(e => e.phase === 'postseason').length;
  const usedTotalIrDesignations = validEvents.length;
  const remainingRegularSeasonIrDesignations = Math.max(
    0,
    NFL_MAX_REGULAR_SEASON_IR_RETURNS - usedRegularSeasonIrDesignations
  );
  const remainingCombinedIrDesignations = Math.max(
    0,
    NFL_MAX_TOTAL_IR_RETURNS - usedTotalIrDesignations
  );

  const irPlacementByKey = {};
  for (const [k, st] of stateMap.entries()) {
    if (!st.placedOnIrDate && !st.designatedToReturnDate) continue;
    const rec = {
      key: k,
      player: st.name,
      playerId: st.playerId || null,
      onIr: Boolean(st.onIr),
      onPup: Boolean(st.onPup),
      onNfi: Boolean(st.onNfi),
      placedOnIrDate: st.placedOnIrDate || null,
      designatedToReturnOpen: Boolean(st.designatedToReturnOpen),
      designatedToReturnDate: st.designatedToReturnDate || null
    };
    irPlacementByKey[k] = rec;
    if (st.playerId) irPlacementByKey[`id:${String(st.playerId)}`] = rec;
  }

  return {
    usedRegularSeasonIrDesignations,
    usedPostseasonIrDesignations,
    usedTotalIrDesignations,
    remainingRegularSeasonIrDesignations,
    remainingCombinedIrDesignations,
    maxRegularSeasonIrDesignations: NFL_MAX_REGULAR_SEASON_IR_RETURNS,
    maxPostseasonIrDesignations: NFL_POSTSEASON_BONUS_IR_RETURNS,
    maxTotalIrDesignations: NFL_MAX_TOTAL_IR_RETURNS,
    irReturnHistory: validEvents,
    irPlacementByKey,
    designatedIrKeys: new Set(validEvents.map(e => irBasePlayerKey(e.player)).filter(Boolean)),
    oldestTransactionMs: sortedAsc.length > 0 ? Date.parse(sortedAsc[0].date || sortedAsc[0].dateIso || '') : null,
    coversFullSeason:
      sortedAsc.length > 0 &&
      Date.parse(sortedAsc[0].date || sortedAsc[0].dateIso || '') <= cutdownFloorMs
  };
}

/**
 * Extracts authoritative current-stint IR placement dates and 21-day return-window status per player
 * from EITHER raw ESPN team transactions (`{ date, description }`) OR the parsed `appData.roster.transactions`
 * atomic ledger (`{ date, cat: 'ir', tag: 'Placed IR' | '21d Window' | 'Activated' | 'Reinstated', player, playerId }`).
 */
export function extractIrPlacementMapFromLedger(
  transactions = [],
  { rosterPlayers = [], seasonYear = 2026 } = {}
) {
  const list = Array.isArray(transactions) ? transactions : [];
  if (list.length === 0) return {};

  const hasRawDescriptions = list.some(tx => tx && typeof tx.description === 'string' && tx.description.trim().length > 0);
  if (hasRawDescriptions) {
    const analyzed = analyzeIrReturnTransactions(list, {
      seasonYear,
      teamRoster: rosterPlayers
    });
    return analyzed?.irPlacementByKey || {};
  }

  const yr = Number(seasonYear) || 2026;
  const seasonFloor = `${yr}-02-15`;
  const rosterById = new Map();
  const rosterByKey = new Map();
  for (const p of rosterPlayers || []) {
    if (p?.id) rosterById.set(String(p.id), p);
    const rk = irBasePlayerKey(p?.name);
    if (rk && !rosterByKey.has(rk)) rosterByKey.set(rk, p);
  }

  const sortedAsc = list
    .filter(m => m && typeof m.date === 'string' && m.date.slice(0, 10) >= seasonFloor)
    .slice()
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

  const stateByKey = new Map();
  const ensureState = (rawName, pid) => {
    const matched = (pid ? rosterById.get(String(pid)) : null) || rosterByKey.get(irBasePlayerKey(rawName)) || null;
    const key = irBasePlayerKey(matched?.name || rawName);
    if (!key) return null;
    if (!stateByKey.has(key)) {
      stateByKey.set(key, {
        key,
        player: matched?.name || rawName,
        playerId: matched?.id || (pid ? String(pid) : null),
        onIr: false,
        onPup: false,
        onNfi: false,
        placedOnIrDate: null,
        designatedToReturnOpen: false,
        designatedToReturnDate: null
      });
    }
    return stateByKey.get(key);
  };

  for (const m of sortedAsc) {
    if (m.cat !== 'ir') continue;
    const tag = String(m.tag || '').trim();
    const st = ensureState(m.player || '', m.playerId || null);
    if (!st) continue;
    const dt = String(m.date || '').slice(0, 10);
    if (!dt) continue;
    if (tag === 'Placed IR' || tag === 'On IR') {
      st.onIr = true;
      st.placedOnIrDate = dt;
      st.designatedToReturnOpen = false;
      st.designatedToReturnDate = null;
    } else if (tag === '21d Window') {
      st.designatedToReturnOpen = true;
      st.designatedToReturnDate = dt;
    } else if (tag === 'Activated' || tag === 'Reinstated') {
      st.onIr = false;
      st.designatedToReturnOpen = false;
      st.designatedToReturnDate = null;
    }
  }

  const out = {};
  for (const [k, st] of stateByKey.entries()) {
    if (!st.placedOnIrDate && !st.designatedToReturnDate) continue;
    out[k] = st;
    if (st.playerId) out[`id:${String(st.playerId)}`] = st;
  }
  return out;
}

/**
 * Looks up a player's authoritative transaction-backed IR placement record by playerId or canonical name.
 */
export function lookupAuthoritativeIrPlacement(playerName = '', playerId = null, placementMap = null) {
  if (!placementMap || typeof placementMap !== 'object') return null;
  if (playerId != null && String(playerId).trim()) {
    const byId = placementMap[`id:${String(playerId).trim()}`];
    if (byId) return byId;
  }
  const key = irBasePlayerKey(playerName);
  if (!key) return null;
  if (placementMap[key]) return placementMap[key];
  const fuzzyMap = new Map(
    Object.keys(placementMap)
      .filter(k => !k.startsWith('id:'))
      .map(k => [k, true])
  );
  const fuzzyKey = resolveIrFuzzyPlayerKey(playerName, fuzzyMap);
  return fuzzyKey && placementMap[fuzzyKey] ? placementMap[fuzzyKey] : null;
}

/**
 * Reconciles every IR player's `irPlacedDateIso`, `placedBeforeWeek`, `earliestEligibleWeek`,
 * `projectedReturnWeek`, `isRecentIrPlacement`, and `isOnPracticeReport` against authoritative
 * official team transactions (and repairs any synthetic/stale fallback dates).
 * Enforces the 2-condition NFL Injury Report visibility rule across all 32 teams:
 *   (1) 21-day practice window is open AND player has a chance to play this week (`playProbabilityPct > 0`), OR
 *   (2) Placed on IR in-season and cutoff game (next game if >2d before kickoff, or 2nd game if <=2d before) has not ended.
 */
export function reconcileIrTimelinesFromTransactions(
  appData = {},
  { rawTransactions = null, nowMs = Date.now() } = {}
) {
  const rosterPlayers = appData?.roster?.players;
  if (!Array.isArray(rosterPlayers) || rosterPlayers.length === 0) return false;

  const seasonYear = Number(appData?.meta?.seasonYear || 2026);
  const schedule = appData?.scheduleMatchup?.schedule || [];
  const currentWeek = Number(
    appData?.health?.week ||
      appData?.scheduleMatchup?.upcomingMatchup?.week ||
      appData?.meta?.currentWeek ||
      1
  );
  const byeWeek = Number(appData?.health?.byeWeek || 8);
  const seasonConcluded = Boolean(appData?.scheduleMatchup?.upcomingMatchup?.seasonConcluded);
  const rosterPlayerNames = rosterPlayers.map(p => p?.name).filter(Boolean);

  const ledgerMap = extractIrPlacementMapFromLedger(appData?.roster?.transactions || [], {
    rosterPlayers,
    seasonYear
  });
  const rawMap =
    Array.isArray(rawTransactions) && rawTransactions.length > 0
      ? extractIrPlacementMapFromLedger(rawTransactions, { rosterPlayers, seasonYear })
      : {};
  // Prefer raw ESPN transaction timestamps when present (exact ISO vs YYYY-MM-DD), merged over parsed ledger
  const placementMap = { ...ledgerMap, ...rawMap };

  let mutated = false;

  for (const p of rosterPlayers) {
    if (!p || p.rosterBucket !== 'ir' || !p.health) continue;
    const h = p.health;
    const txInfo = lookupAuthoritativeIrPlacement(p.name, p.id, placementMap);

    // Repair / hydrate `irPlacedDateIso`, `placedBeforeWeek`, and `earliestEligibleWeek` from authoritative transactions
    if (txInfo?.placedOnIrDate && txInfo.onIr !== false) {
      const txPlacedIso = txInfo.placedOnIrDate;
      const txPlacedDay = String(txPlacedIso).slice(0, 10);
      const curPlacedDay = String(h.irPlacedDateIso || '').slice(0, 10);
      const txPlacedBeforeWk = resolvePlacedBeforeWeekFromDate(txPlacedIso, schedule, currentWeek);
      const expectedIrCalc = h.isSeasonEnding
        ? null
        : calculateIrReturnTimeline(txPlacedBeforeWk, byeWeek, 4);

      const needsDateUpdate = curPlacedDay !== txPlacedDay || h._irDateSource !== 'tx';
      const needsTimelineRecalc =
        Number(h.placedBeforeWeek || 0) !== txPlacedBeforeWk ||
        (!h.isSeasonEnding && Number(h.earliestEligibleWeek || 0) !== Number(expectedIrCalc?.earliestEligibleWeek || 0));

      if (needsDateUpdate || needsTimelineRecalc) {
        h.irPlacedDateIso = txPlacedIso;
        h._irDateSource = 'tx';
        if (needsTimelineRecalc) {
          const irNote = pickMeaningfulInjuryComment(h.irBeatNote, h.longComment, h.shortComment);
          const isOpenWin = Boolean(h.isPracticeWindowOpen || txInfo.designatedToReturnOpen);
          const desigIso = h.designatedDateIso || txInfo.designatedToReturnDate || null;
          const irClass = classifyIrAndReserveTimeline({
            playerName: p.name,
            rosterPlayerNames,
            nowMs,
            statusRaw: h.isSeasonEnding ? 'Season-Ending IR' : h.status || 'Injured Reserve',
            fantasyStatusAbbr: h.fantasyStatusAbbr || 'IR',
            injuryType: h.injuryType || 'Undisclosed',
            placedDateIso: txPlacedIso,
            txPlacedDateIso: txPlacedIso,
            designatedDateIso: desigIso,
            beatNote: irNote,
            isDesignatedToReturnOpen: isOpenWin,
            isActivated: false,
            currentWeek,
            byeWeek,
            seasonYear,
            scheduleEvents: schedule
          });
          h.placedBeforeWeek = irClass.placedBeforeWeek ?? txPlacedBeforeWk;
          h.earliestEligibleWeek = irClass.earliestEligibleWeek ?? null;
          h.isSeasonEnding = Boolean(h.isSeasonEnding || irClass.isSeasonEnding);
          h.isPracticeWindowOpen = Boolean(irClass.isPracticeWindowOpen);
          if (!h.designatedDateIso && desigIso) h.designatedDateIso = desigIso;
          h.projectedReturnWeek = irClass.projectedReturnWeek;
          h.byeWeekNote = irClass.byeWeekNote;
          if (!h.irBeatNote && irClass.beatNote) h.irBeatNote = irClass.beatNote;
        }
        mutated = true;
      }
    } else if (h._irDateSource === 'fallback_now' || h._irDateSource === 'unknown') {
      // Never retain a fabricated current-time placement date that would falsely keep an IR player on the Injury Report
      if (h.irPlacedDateIso) {
        h.irPlacedDateIso = null;
        mutated = true;
      }
    }

    // Also hydrate official 21-day practice window opening from transactions if not yet marked open
    if (
      !h.isSeasonEnding &&
      !h.isPracticeWindowOpen &&
      txInfo?.designatedToReturnOpen &&
      txInfo.designatedToReturnDate
    ) {
      const desigMs = parseFlexibleIsoMs(txInfo.designatedToReturnDate);
      const expired = desigMs !== null && (nowMs - desigMs) / 86_400_000 >= 21.5;
      if (!expired) {
        h.isPracticeWindowOpen = true;
        h.isPracticeWindowExpected = false;
        h.designatedDateIso = h.designatedDateIso || txInfo.designatedToReturnDate;
        h.status = 'IR — 21-Day Window Open';
        h.projectedReturnWeek = `Week ${currentWeek} Activation Window`;
        mutated = true;
      }
    }

    // Enforce the strict 2-condition Injury Report visibility rule for EVERY IR player
    const recentEval = evaluateRecentIrInjuryReportWindow({
      rosterBucket: 'ir',
      status: h.status || 'Injured Reserve',
      fantasyStatusAbbr: h.fantasyStatusAbbr || '',
      isPracticeWindowOpen: Boolean(h.isPracticeWindowOpen),
      irPlacedDateIso: h.irPlacedDateIso || null,
      placedBeforeWeek: h.placedBeforeWeek ?? null,
      schedule,
      currentWeek,
      nowMs,
      seasonConcluded
    });
    const nextIsRecent = Boolean(recentEval.shouldStayOnReport);
    const nextOnReport = Boolean(
      (h.isPracticeWindowOpen && Number(h.playProbabilityPct || 0) > 0) || nextIsRecent
    );
    if (Boolean(h.isRecentIrPlacement) !== nextIsRecent || Boolean(h.isOnPracticeReport) !== nextOnReport) {
      h.isRecentIrPlacement = nextIsRecent;
      h.isOnPracticeReport = nextOnReport;
      mutated = true;
    }
  }

  if (mutated && appData.health) {
    if (!appData.health.gameDayRoster?.isActive) {
      appData.health.practiceReport = rosterPlayers
        .filter(p => p.health?.isOnPracticeReport)
        .sort(
          (a, b) =>
            (a.health.playProbabilityPct ?? 99) - (b.health.playProbabilityPct ?? 99) ||
            (b.capHit2026 || 0) - (a.capHit2026 || 0)
        )
        .map(p => ({
          playerId: p.id,
          name: p.name,
          position: p.position,
          jersey: p.jersey,
          headshotUrl: p.headshotUrl || '',
          rosterBucket: p.rosterBucket || 'active',
          isIrReturnWindow: p.rosterBucket === 'ir' && Boolean(p.health.isPracticeWindowOpen),
          isRecentIrPlacement: p.rosterBucket === 'ir' && Boolean(p.health.isRecentIrPlacement),
          ...(p.health.irPlacedDateIso ? { irPlacedDateIso: p.health.irPlacedDateIso } : {}),
          ...(p.health.placedBeforeWeek != null ? { placedBeforeWeek: p.health.placedBeforeWeek } : {}),
          sustainedInLastGame: Boolean(p.health.sustainedInLastGame),
          wed: p.health.wed || '-',
          thu: p.health.thu || '-',
          fri: p.health.fri || '-',
          estimatedSlots: {
            wed: Boolean(p.health._estimatedSlots?.wed && p.health.wed && p.health.wed !== '-'),
            thu: Boolean(p.health._estimatedSlots?.thu && p.health.thu && p.health.thu !== '-'),
            fri: Boolean(p.health._estimatedSlots?.fri && p.health.fri && p.health.fri !== '-')
          },
          injuryType: p.health.injuryType || 'Undisclosed',
          gameStatus: p.health.status,
          playProbabilityPct: p.health.playProbabilityPct,
          playBadgeLabel: p.health.playBadgeLabel,
          archetypeNote: p.health.archetypeNote || '',
          factors: p.health.factors || [],
          beatComment: pickMeaningfulInjuryComment(p.health.longComment, p.health.shortComment, p.health.irBeatNote)
        }));
    }
    if (Array.isArray(appData.health.irAndReserveTracker)) {
      appData.health.irAndReserveTracker = rankAppDataIrTrackerEntries(
        rosterPlayers
          .filter(p => p.rosterBucket === 'ir' || p.rosterBucket === 'suspended')
          .map(p => ({
            playerId: p.id,
            name: p.name,
            position: p.position,
            jersey: p.jersey,
            headshotUrl: p.headshotUrl || '',
            injuryType: p.health.injuryType || 'Undisclosed',
            status: p.health.isIrReturnQuestionable
              ? 'IR — 21-Day Window Open (Questionable)'
              : p.health.status || 'Injured Reserve',
            isSeasonEnding: Boolean(p.health.isSeasonEnding),
            isPracticeWindowOpen: Boolean(p.health.isPracticeWindowOpen),
            isPracticeWindowExpected: Boolean(p.health.isPracticeWindowExpected),
            isRecentIrPlacement: Boolean(p.health.isRecentIrPlacement),
            ...(p.health.irPlacedDateIso ? { irPlacedDateIso: p.health.irPlacedDateIso } : {}),
            wed: p.health.wed || '-',
            thu: p.health.thu || '-',
            fri: p.health.fri || '-',
            placedBeforeWeek: p.health.placedBeforeWeek ?? 1,
            earliestEligibleWeek: p.health.earliestEligibleWeek ?? null,
            projectedReturnWeek: p.health.projectedReturnWeek || 'TBD',
            byeWeekNote: p.health.byeWeekNote || '4-game NFL minimum requirement',
            playProbabilityPct: p.health.playProbabilityPct ?? 0,
            playBadgeLabel:
              p.health.playBadgeLabel ||
              (p.health.isSeasonEnding
                ? '0% • Out for Season'
                : p.rosterBucket === 'suspended'
                  ? '0% • Suspended'
                  : '0% • IR'),
            beatNote: pickMeaningfulInjuryComment(p.health.irBeatNote, p.health.longComment, p.health.shortComment)
          })),
        appData,
        { currentWeek }
      );
    }
  }

  return mutated;
}

/**
 * Merges a live (potentially partial-window) ESPN IR return analysis into existing static
 * `appData.health` IR return counts without ever dropping earlier-season designations.
 */
export function mergeLiveIrReturnAnalysis(existingHealth = {}, liveAnalysis = null) {
  if (!liveAnalysis || !Array.isArray(liveAnalysis.irReturnHistory)) return null;
  const existingHistory = Array.isArray(existingHealth?.irReturnHistory)
    ? existingHealth.irReturnHistory
    : [];

  // When the live payload spans back to cutdown (<= Aug 25), it is authoritative for the full season.
  let mergedHistory;
  if (liveAnalysis.coversFullSeason || existingHistory.length === 0) {
    mergedHistory = liveAnalysis.irReturnHistory;
  } else {
    mergedHistory = [...existingHistory];
    for (const incoming of liveAnalysis.irReturnHistory) {
      const incKey = irBasePlayerKey(incoming.player);
      const incMs = Date.parse(incoming.date || '') || 0;
      const existingIdx = mergedHistory.findIndex(prev => {
        const prevKey = irBasePlayerKey(prev.player);
        const samePlayer =
          prevKey === incKey ||
          resolveIrFuzzyPlayerKey(incoming.player, new Map([[prevKey, true]])) === prevKey;
        if (!samePlayer) return false;
        const prevMs = Date.parse(prev.date || '') || 0;
        return Math.abs(incMs - prevMs) <= 28 * 86_400_000;
      });
      if (existingIdx >= 0) {
        if (incoming.status === 'activated') {
          mergedHistory[existingIdx] = {
            ...mergedHistory[existingIdx],
            status: 'activated',
            activatedDate: incoming.activatedDate || mergedHistory[existingIdx].activatedDate || incoming.date
          };
        }
      } else {
        mergedHistory.push(incoming);
      }
    }
    mergedHistory.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  }

  const usedReg = mergedHistory.filter(e => e.phase !== 'postseason').length;
  const usedPost = mergedHistory.filter(e => e.phase === 'postseason').length;
  const usedTotal = mergedHistory.length;
  const maxReg = Number(existingHealth?.maxRegularSeasonIrDesignations) || NFL_MAX_REGULAR_SEASON_IR_RETURNS;
  const maxPost = Number(existingHealth?.maxPostseasonIrDesignations ?? NFL_POSTSEASON_BONUS_IR_RETURNS);
  const maxTotal = maxReg + maxPost;

  return {
    usedIrDesignations: usedReg,
    usedRegularSeasonIrDesignations: usedReg,
    usedPostseasonIrDesignations: usedPost,
    usedTotalIrDesignations: usedTotal,
    remainingIrDesignations: Math.max(0, maxReg - usedReg),
    remainingRegularSeasonIrDesignations: Math.max(0, maxReg - usedReg),
    remainingCombinedIrDesignations: Math.max(0, maxTotal - usedTotal),
    maxRegularSeasonIrDesignations: maxReg,
    maxPostseasonIrDesignations: maxPost,
    maxTotalIrDesignations: maxTotal,
    irReturnHistory: mergedHistory
  };
}

/**
 * Computes the complete NFL regular-season + postseason IR/NFI return allotment display model
 * (including +2 playoff-only slots, regular-season carryover into the postseason, and playoff
 * elimination handling) for UI headers and expandable disclosures across all 32 teams.
 */
export function computeIrReturnAllotmentSummary(health = {}, scheduleModel = null) {
  const maxRegularSeason =
    Number(health?.maxRegularSeasonIrDesignations) || NFL_MAX_REGULAR_SEASON_IR_RETURNS;
  const maxPostseasonBonus =
    health?.maxPostseasonIrDesignations != null
      ? Number(health.maxPostseasonIrDesignations)
      : NFL_POSTSEASON_BONUS_IR_RETURNS;
  const maxCombined =
    Number(health?.maxTotalIrDesignations) || maxRegularSeason + maxPostseasonBonus;

  const history = Array.isArray(health?.irReturnHistory) ? health.irReturnHistory : [];
  const rawUsedReg =
    health?.usedRegularSeasonIrDesignations != null
      ? Number(health.usedRegularSeasonIrDesignations)
      : health?.usedIrDesignations != null
        ? Number(health.usedIrDesignations)
        : health?.remainingIrDesignations != null
          ? Math.max(0, maxRegularSeason - Number(health.remainingIrDesignations))
          : history.filter(e => e.phase !== 'postseason').length;
  const usedRegularSeason = Math.max(0, rawUsedReg);
  const usedPostseason = Math.max(
    0,
    health?.usedPostseasonIrDesignations != null
      ? Number(health.usedPostseasonIrDesignations)
      : history.filter(e => e.phase === 'postseason').length
  );
  const totalUsed = usedRegularSeason + usedPostseason;
  const remainingRegularSeason = Math.max(0, maxRegularSeason - usedRegularSeason);

  const ps = scheduleModel?.postseasonStatus || null;
  const regGames = Array.isArray(scheduleModel?.regularSeasonGames)
    ? scheduleModel.regularSeasonGames
    : [];
  const postGames = Array.isArray(scheduleModel?.postseasonGames)
    ? scheduleModel.postseasonGames
    : [];
  const allRegCompleted =
    regGames.length > 0 && regGames.every(g => Boolean(g.completed || g.isByeWeek));
  const isEliminatedRegularSeason = Boolean(ps?.state === 'ELIMINATED');
  const isPostseasonEliminated = Boolean(ps?.state === 'POSTSEASON_ELIMINATED');
  const hasClinchedPlayoffs = Boolean(ps?.hasClinchedPlayoffs);

  const isInPostseason = Boolean(
    (!isEliminatedRegularSeason &&
      allRegCompleted &&
      (hasClinchedPlayoffs || postGames.length > 0)) ||
      usedPostseason > 0 ||
      isPostseasonEliminated
  );

  const postseasonBonusEligible = !isEliminatedRegularSeason;
  const remainingCombined = Math.max(0, maxCombined - totalUsed);
  const maxPossibleWithPostseason = postseasonBonusEligible
    ? remainingRegularSeason + maxPostseasonBonus - usedPostseason
    : remainingRegularSeason;

  let badgeLabel = '';
  let summaryLabel = '';
  let ruleCaption = '';
  let remainingDisplay = remainingRegularSeason;
  let maxDisplay = maxRegularSeason;

  if (isInPostseason) {
    remainingDisplay = remainingCombined;
    maxDisplay = maxCombined;
    badgeLabel = isPostseasonEliminated
      ? `${remainingCombined}/${maxCombined} (Final)`
      : `${remainingCombined}/${maxCombined} (Playoffs)`;
    summaryLabel = `${totalUsed}/${maxCombined} Used • ${remainingCombined} Left (${remainingRegularSeason} Reg Carryover + ${maxPostseasonBonus} Postseason)`;
    ruleCaption = `Playoff teams receive ${maxPostseasonBonus} bonus postseason IR/NFI return designations plus any unused regular-season slots (${maxCombined} combined cap). Reserve/PUP returns do not count.`;
  } else if (isEliminatedRegularSeason) {
    remainingDisplay = remainingRegularSeason;
    maxDisplay = maxRegularSeason;
    badgeLabel = `${remainingRegularSeason}/${maxRegularSeason}`;
    summaryLabel = `${usedRegularSeason}/${maxRegularSeason} Used • Eliminated (No +${maxPostseasonBonus} Playoff Bonus)`;
    ruleCaption = `Teams receive ${maxRegularSeason} regular-season IR/NFI return designations. Playoff teams earn +${maxPostseasonBonus} additional postseason slots (not unlocked when eliminated). Reserve/PUP returns do not count.`;
  } else {
    remainingDisplay = remainingRegularSeason;
    maxDisplay = maxRegularSeason;
    badgeLabel = `${remainingRegularSeason}/${maxRegularSeason} (+${maxPostseasonBonus} Playoffs)`;
    summaryLabel = `${usedRegularSeason}/${maxRegularSeason} Reg Used • +${maxPostseasonBonus} Playoffs (${Math.max(0, maxPossibleWithPostseason)} Max w/ Carryover)`;
    ruleCaption = `Teams get ${maxRegularSeason} regular-season IR/NFI return designations (incl. cutdown-day DFR), plus ${maxPostseasonBonus} additional postseason-only slots if they reach the playoffs (unused regular-season slots carry over, ${maxCombined} max). Reserve/PUP returns do not count.`;
  }

  return {
    usedRegularSeason,
    usedPostseason,
    totalUsed,
    remainingRegularSeason,
    remainingCombined,
    remainingDisplay,
    maxDisplay,
    maxRegularSeason,
    maxPostseasonBonus,
    maxCombined,
    isInPostseason,
    isPostseasonEliminated,
    isEliminatedRegularSeason,
    hasClinchedPlayoffs,
    postseasonBonusEligible,
    postseasonSlotsUnlocked: isInPostseason,
    badgeLabel,
    summaryLabel,
    ruleCaption,
    history
  };
}
