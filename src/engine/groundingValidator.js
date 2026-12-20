/**
 * Real-Time Roster & Data Grounding Engine + Anti-Hallucination Validator
 * Ensures zero stale-weight LLM or synthesis hallucinations across News Briefs,
 * Deep Scouting/Cap Analyses, Autopodcasts, and Cloudflare Worker prompts.
 */

import { KNOWN_FORMER_49ERS_COACHES } from './linkIntegrity.js';
import { ALL_NFL_TEAMS, getActiveTeamConfig, getTeamCoaches, resolveTeamConfig } from '../config/teamRegistry.js';
import {
  buildAuthoritativePlayoffAndScheduleContext,
  classifyAnalysisQuestionIntent
} from './playoffTiebreakerContext.js';
import { resolvePracticeDayColumnLabels } from './injuryProbabilityModel.js';

function normPlayerKey(name = '') {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(jr\.?|sr\.?|ii|iii|iv)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

/**
 * Retired or departed former 49ers that pre-2026 LLM weights frequently hallucinate
 * onto the current active 49ers rotation. Dynamically cross-checked against the live
 * `rosterPlayers` array so any player actually on the active/IR/PS roster is ALWAYS allowed.
 */
export const KNOWN_FORMER_OR_RETIRED_49ERS = [
  'Bryce Huff',
  'Javon Hargrave',
  'Charvarius Ward',
  'Talanoa Hufanga',
  'Aaron Banks',
  'Leonard Floyd',
  'Maliek Collins',
  'Jordan Mason',
  'Elijah Mitchell',
  'Jauan Jennings',
  'Arik Armstead',
  'Chase Young',
  'Randy Gregory',
  'Clelin Ferrell',
  'Sebastian Joseph-Day',
  'Javon Kinlaw',
  'Ambry Thomas',
  'Isaiah Oliver',
  'Tashaun Gipson',
  'Logan Ryan',
  'Rock Ya-Sin',
  'Isaac Yiadom',
  'De\'Vondre Campbell',
  'Oren Burks',
  'Demetrius Flannigan-Fowles',
  'Jaylon Moore',
  'Jon Feliciano',
  'Spencer Burford',
  'Ray-Ray McCloud',
  'Ronnie Bell',
  'Danny Gray',
  'Chris Conley',
  'Mitch Wishnowsky',
  'Taybor Pepper',
  'Jake Moody',
  'Sam Darnold',
  'Joshua Dobbs',
  'Brandon Allen',
  'Trey Lance',
  'Jimmy Garoppolo'
];

/**
 * Returns the list of former/retired players that are confirmed NOT on the live team roster.
 * For `SF`, uses the hand-verified 49ers list plus any auto-derived `departedPlayers`.
 * For other NFL teams (`DET`, `BUF`, etc.), uses the team's auto-derived `departedPlayers`.
 */
export function getDisallowedFormerPlayers(rosterPlayers = [], options = {}) {
  const team = resolveTeamConfig(options?.team || getActiveTeamConfig());
  const liveSet = new Set((rosterPlayers || []).map(p => normPlayerKey(p?.name || p)));
  const extraDeparted = Array.isArray(options?.departedPlayers)
    ? options.departedPlayers.map(p => (typeof p === 'string' ? p : p?.name)).filter(Boolean)
    : [];
  const baseList =
    team.abbr === 'SF'
      ? [...new Set([...KNOWN_FORMER_OR_RETIRED_49ERS, ...extraDeparted])]
      : [...new Set(extraDeparted)];
  return baseList.filter(name => !liveSet.has(normPlayerKey(name)));
}

export function getDisallowedFormer49ers(rosterPlayers = []) {
  const liveSet = new Set((rosterPlayers || []).map(p => normPlayerKey(p?.name || p)));
  return KNOWN_FORMER_OR_RETIRED_49ERS.filter(name => !liveSet.has(normPlayerKey(name)));
}

/**
 * Audits any generated or synthesized text against the live 49ers roster to verify
 * zero retired or departed former 49ers are falsely referenced as current active 49ers players,
 * while permitting accurate historical, 2026 dead-cap, opponent, or external trade-target references.
 */
export function validateNoHallucinatedRosterClaims(text = '', rosterPlayers = [], options = {}) {
  const hay = String(text || '');
  if (!hay.trim()) return { valid: true, ok: true, violations: [], violationSpans: [] };

  const team = resolveTeamConfig(options?.team || getActiveTeamConfig());
  const isSf = team.abbr === 'SF';
  const disallowed = isSf
    ? [...getDisallowedFormerPlayers(rosterPlayers, { team, departedPlayers: options?.departedPlayers }), ...KNOWN_FORMER_49ERS_COACHES]
    : getDisallowedFormerPlayers(rosterPlayers, { team, departedPlayers: options?.departedPlayers });
  if (disallowed.length === 0) return { valid: true, ok: true, violations: [], violationSpans: [] };
  const formerCoachSet = isSf ? new Set(KNOWN_FORMER_49ERS_COACHES) : new Set();
  const opponentSet = new Set(
    (Array.isArray(options?.opponentPlayers) ? options.opponentPlayers : [])
      .map(p => normPlayerKey(typeof p === 'string' ? p : p?.name || p?.player))
      .filter(Boolean)
  );
  const approvedExternalSet = new Set(
    (Array.isArray(options?.approvedExternalNames) ? options.approvedExternalNames : [])
      .map(n => normPlayerKey(typeof n === 'string' ? n : n?.name))
      .filter(Boolean)
  );
  const violations = [];
  const violationSpans = [];
  const seenViolations = new Set();
  // Build external-team exemption list EXCLUDING the active team's own name/city/aliases,
  // so citing a departed player alongside the active team's own name ("The 49ers rely on Bryce Huff")
  // is properly caught as a roster hallucination while citing them on another NFL club is allowed!
  const escapeRe = s => String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  const activeOwnTokens = new Set(
    [
      String(team.nickname || '').toLowerCase(),
      String(team.city || '').toLowerCase(),
      ...(isSf ? ['49ers', 'niners', 'san francisco'] : [])
    ].filter(Boolean)
  );
  const activeOwnAbbrs = new Set(
    [
      String(team.abbr || '').toUpperCase(),
      String(team.espnAbbr || '').toUpperCase(),
      String(team.pfrAbbr || '').toUpperCase(),
      team.abbr === 'LAR' ? 'LA' : '',
      team.abbr === 'WAS' ? 'WSH' : '',
      team.abbr === 'JAX' ? 'JAC' : '',
      team.abbr === 'LV' ? 'LVR' : ''
    ].filter(Boolean)
  );
  const externalClubTokens = [
    '49ers', 'niners', 'san francisco', 'patriots', 'new england', 'raiders', 'las vegas',
    'rams', 'los angeles', 'chargers', 'cowboys', 'dallas', 'eagles', 'philadelphia',
    'commanders', 'washington', 'giants', 'new york', 'jets', 'lions', 'detroit',
    'buccaneers', 'tampa', 'panthers', 'carolina', 'cardinals', 'arizona', 'chiefs', 'kansas city',
    'broncos', 'denver', 'bills', 'buffalo', 'dolphins', 'miami', 'ravens', 'baltimore',
    'bengals', 'cincinnati', 'browns', 'cleveland', 'steelers', 'pittsburgh', 'saints', 'new orleans',
    'colts', 'indianapolis', 'vikings', 'minnesota', 'texans', 'houston', 'falcons', 'atlanta',
    'bears', 'chicago', 'titans', 'tennessee', 'jaguars', 'jacksonville', 'seahawks', 'seattle',
    'packers', 'green bay'
  ].filter(tok => !activeOwnTokens.has(tok));
  const externalClubAbbrs = [
    ...new Set([
      ...ALL_NFL_TEAMS.flatMap(t => [t.abbr, t.espnAbbr, t.pfrAbbr].filter(Boolean).map(a => String(a).toUpperCase())),
      'LA',
      'WSH',
      'JAC',
      'LVR'
    ])
  ].filter(abbr => abbr.length >= 2 && !activeOwnAbbrs.has(abbr));

  const roleTokensPattern =
    '(?:qb\\d?|rb\\d?|fb|wr\\d?|te\\d?|ol|ot\\d?|og\\d?|lt\\d?|rt\\d?|lg|rg|c|dl|de\\d?|dt\\d?|nt|edge\\d?|lb\\d?|mlb|ilb|olb|cb\\d?|db|s|fs|ss|nb|slot|nickel|k|p|ls|star|veteran|rookie|starter|backup|tackle|guard|center|defender|cornerback|corner|safety|linebacker|lineman|receiver|rusher|pass\\s+rusher|coach|hc|oc|dc)';
  const historicalOrExternalContextRe = new RegExp(
    `\\b(retired|former|departed|ex-${escapeRe(team.nickname || '49er')}|ex-49er|no longer|not currently on|not on the active|not on the 2026|not on the live|waived|released\\s+(?:by|from|in|last|this|earlier)|signed\\s+(?:with|by|elsewhere)|free agency departure|dead\\s*cap|dead\\s*money|post-june|void\\s*year|trade\\s*target|trade\\s*candidate|trade\\s*fit)\\b`,
    'i'
  );
  const directExternalClubAttrRe =
    externalClubTokens.length > 0
      ? new RegExp(
          `\\b(?:(?:${externalClubTokens.map(escapeRe).join('|')})(?:['’]s?)?\\s+${roleTokensPattern}?|(?:now\\s+(?:with|on|for)|plays?\\s+for|signed\\s+with|traded\\s+to|acquired\\s+by|joined|dealt\\s+to)\\s+(?:the\\s+)?(?:${externalClubTokens.map(escapeRe).join('|')}))\\b`,
          'i'
        )
      : /$^/;
  // Case-sensitive uppercase 2/3-letter NFL abbreviations (so "KC LT Jaylon Moore" or "Jaylon Moore (KC)" is allowed,
  // while lowercase English words like "no starter" NEVER falsely trigger New Orleans "NO"!).
  const externalAbbrUnion = externalClubAbbrs.map(escapeRe).join('|');
  const directExternalAbbrPrefixRe = externalAbbrUnion
    ? new RegExp(`\\b(?:${externalAbbrUnion})(?:['’]s)?(?:\\s+[A-Za-z0-9/-]{1,12}){0,2}\\s*$`)
    : /$^/;
  const directExternalAbbrParenSuffixRe = externalAbbrUnion
    ? new RegExp(`^\\s*\\((?:${externalAbbrUnion})(?:[,\\s/][^)]*)?\\)`)
    : /$^/;
  const activeOwnWordUnion = [...activeOwnTokens].map(escapeRe).join('|');
  const activeOwnAbbrUnion = [...activeOwnAbbrs].map(escapeRe).join('|');
  const activeOwnImmediatePrefixWordRe = activeOwnWordUnion
    ? new RegExp(`\\b(?:${activeOwnWordUnion})(?:['’]s?)?\\s+(?:${roleTokensPattern}\\s+)?$`, 'i')
    : /$^/;
  const activeOwnImmediatePrefixAbbrRe = activeOwnAbbrUnion
    ? new RegExp(`\\b(?:${activeOwnAbbrUnion})(?:['’]s)?\\s+(?:[A-Za-z0-9/-]{1,12}\\s+)?$`)
    : /$^/;
  const strictDisallowedOnlyRe =
    /\b(not on the|no longer|former|departed|disallowed|never on|ex-49er|previously)\b/i;
  const externalTeamCoachRoleRe =
    /\b(?:titans|tennessee|texans|houston|dolphins|miami|raiders|las\s+vegas|jets|new\s+york|falcons|atlanta|saints|new\s+orleans|browns|cleveland|cardinals|arizona|panthers|carolina|bears|chicago|colts|indianapolis|jaguars|jacksonville|vikings|minnesota|seahawks|seattle|rams|los\s+angeles|chargers|chiefs|kansas\s+city|broncos|denver|bills|buffalo|patriots|new\s+england|ravens|baltimore|bengals|cincinnati|steelers|pittsburgh|cowboys|dallas|eagles|philadelphia|giants|commanders|washington|lions|detroit|packers|green\s+bay|buccaneers|tampa)\b(?:'s|’s)?\s+(?:head\s+coach|coach|hc|oc|dc|offensive\s+coordinator|defensive\s+coordinator|coordinator|staff)\b/i;

  for (const formerName of disallowed) {
    const escaped = formerName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['’]/g, "['’]?");
    const re = new RegExp(`\\b${escaped}\\b`, 'gi');
    const isConfirmedOpponentPlayer = !formerCoachSet.has(formerName) && opponentSet.has(normPlayerKey(formerName));
    const isFlashLiteApprovedExternal =
      !formerCoachSet.has(formerName) &&
      formerName !== 'Bryce Huff' &&
      approvedExternalSet.has(normPlayerKey(formerName));
    let match;
    while ((match = re.exec(hay)) !== null) {
      const matchStart = match.index;
      const matchEnd = match.index + match[0].length;
      const start = Math.max(0, matchStart - 85);
      const end = Math.min(hay.length, matchEnd + 85);
      const windowSlice = hay.slice(start, end);
      // Narrow attribution check to immediate 42-char window around the name so
      // "Robert Saleh's defense faces the Titans' offensive coordinator" does NOT exempt Robert Saleh!
      const tightStart = Math.max(0, matchStart - 42);
      const tightEnd = Math.min(hay.length, matchEnd + 42);
      const tightSlice = hay.slice(tightStart, tightEnd);
      const immediatePrefix = hay.slice(Math.max(0, matchStart - 36), matchStart);
      const immediateSuffix = hay.slice(matchEnd, Math.min(hay.length, matchEnd + 24));
      if (formerCoachSet.has(formerName)) {
        const isAllowedCoachMention =
          strictDisallowedOnlyRe.test(windowSlice) || externalTeamCoachRoleRe.test(tightSlice);
        if (!isAllowedCoachMention) {
          if (!seenViolations.has(formerName)) {
            seenViolations.add(formerName);
            violations.push(formerName);
          }
          violationSpans.push({ name: formerName, start: matchStart, end: matchEnd });
        }
        continue;
      }
      const hasExternalAbbrAttr =
        directExternalAbbrPrefixRe.test(immediatePrefix) || directExternalAbbrParenSuffixRe.test(immediateSuffix);
      const hasActiveOwnAttr =
        activeOwnImmediatePrefixWordRe.test(immediatePrefix) || activeOwnImmediatePrefixAbbrRe.test(immediatePrefix);
      const isAllowed =
        isConfirmedOpponentPlayer || isFlashLiteApprovedExternal
          ? !hasActiveOwnAttr || historicalOrExternalContextRe.test(windowSlice)
          : formerName === 'Bryce Huff'
            ? strictDisallowedOnlyRe.test(windowSlice) || hasExternalAbbrAttr
            : historicalOrExternalContextRe.test(windowSlice) ||
              directExternalClubAttrRe.test(tightSlice) ||
              hasExternalAbbrAttr;
      if (!isAllowed) {
        if (!seenViolations.has(formerName)) {
          seenViolations.add(formerName);
          violations.push(formerName);
        }
        violationSpans.push({ name: formerName, start: matchStart, end: matchEnd });
      }
    }
  }

  const isClean = violations.length === 0;
  return {
    valid: isClean,
    ok: isClean,
    violations,
    violationSpans
  };
}

const FORMER_49ER_POSITION_GROUP = {
  'Jimmy Garoppolo': 'QB',
  'Trey Lance': 'QB',
  'Sam Darnold': 'QB',
  'Joshua Dobbs': 'QB',
  'Brandon Allen': 'QB',
  'Jordan Mason': 'RB',
  'Elijah Mitchell': 'RB',
  'Jerick McKinnon': 'RB',
  'Tyrion Davis-Price': 'RB',
  'Ray-Ray McCloud': 'WR',
  'Danny Gray': 'WR',
  'Willie Snead': 'WR',
  'Ronnie Bell': 'WR',
  'Jauan Jennings': 'WR',
  'Chris Conley': 'WR',
  'Charlie Woerner': 'TE',
  'Cameron Latu': 'TE',
  'Ross Dwelley': 'TE',
  'Aaron Banks': 'OL',
  'Jaylon Moore': 'OL',
  'Jon Feliciano': 'OL',
  'Spencer Burford': 'OL',
  'Javon Hargrave': 'DL',
  'Arik Armstead': 'DL',
  'Maliek Collins': 'DL',
  'Javon Kinlaw': 'DL',
  "De'Vondre Campbell": 'LB',
  'Oren Burks': 'LB',
  'Azeez Al-Shaair': 'LB',
  'Demetrius Flannigan-Fowles': 'LB',
  'Charvarius Ward': 'DB',
  'Talanoa Hufanga': 'DB',
  'Tashaun Gipson': 'DB',
  'Isaiah Oliver': 'DB',
  'Ambry Thomas': 'DB',
  'Isaac Yiadom': 'DB',
  'Logan Ryan': 'DB',
  "Rock Ya-Sin": 'DB',
  'Jake Moody': 'ST',
  'Mitch Wishnowsky': 'ST',
  'Taybor Pepper': 'ST',
  'Robert Saleh': 'DC',
  'Nick Sorensen': 'DC',
  'Steve Wilks': 'DC',
  'DeMeco Ryans': 'DC',
  'Mike McDaniel': 'OC',
  'Klint Kubiak': 'OC'
};

function mapPosToGroup(pos = '') {
  const p = String(pos || '').toUpperCase().trim();
  if (p === 'QB') return 'QB';
  if (['RB', 'FB'].includes(p)) return 'RB';
  if (p === 'WR') return 'WR';
  if (p === 'TE') return 'TE';
  if (['OT', 'T', 'LT', 'RT', 'G', 'OG', 'LG', 'RG', 'C', 'OL'].includes(p)) return 'OL';
  if (['DT', 'DL', 'NT'].includes(p)) return 'DL';
  if (['DE', 'EDGE', 'OLB'].includes(p)) return 'EDGE';
  if (['LB', 'ILB', 'MLB'].includes(p)) return 'LB';
  if (['CB', 'S', 'DB', 'FS', 'SS', 'SAF'].includes(p)) return 'DB';
  if (['K', 'P', 'LS'].includes(p)) return 'ST';
  return '';
}

/**
 * Replaces ONLY violating stale/retired player occurrences in generated text with
 * verified active players at the matching position group from `rosterPlayers`
 * (preserving valid external-club, opponent-roster, and historical mentions untouched).
 */
export function sanitizeHallucinatedRosterText(text = '', rosterPlayers = [], options = {}) {
  let out = String(text || '');
  if (!out) return out;

  const team = resolveTeamConfig(options?.team || getActiveTeamConfig());
  const check = validateNoHallucinatedRosterClaims(out, rosterPlayers, {
    team,
    departedPlayers: options?.departedPlayers,
    opponentPlayers: options?.opponentPlayers,
    opponentAbbr: options?.opponentAbbr,
    approvedExternalNames: options?.approvedExternalNames
  });
  if (check.valid || !Array.isArray(check.violationSpans) || check.violationSpans.length === 0) {
    return out;
  }

  const active = (rosterPlayers || []).filter(p => p.rosterBucket === 'active');
  const departedPosByKey = new Map();
  for (const dp of Array.isArray(options?.departedPlayers) ? options.departedPlayers : []) {
    if (dp && typeof dp === 'object' && dp.name && dp.position) {
      departedPosByKey.set(normPlayerKey(dp.name), mapPosToGroup(dp.position));
    }
  }

  const activeEdges = active
    .filter(p => ['DE', 'EDGE', 'OLB'].includes(p.position) && !(team.abbr === 'SF' && /bosa/i.test(p.name)))
    .map(p => p.name);
  const fallbackEdge = activeEdges[0] || (team.abbr === 'SF' ? 'Mykel Williams' : active[0]?.name || `${team.nickname} rotation`);

  const pickActiveByGroup = grp => {
    const isSf = team.abbr === 'SF';
    const defFallback = isSf ? fallbackEdge : active[0]?.name || `${team.nickname} rotation`;
    if (grp === 'QB') return active.find(p => p.position === 'QB')?.name || (isSf ? 'Brock Purdy' : defFallback);
    if (grp === 'RB') return active.find(p => ['RB', 'FB'].includes(p.position))?.name || (isSf ? 'Christian McCaffrey' : defFallback);
    if (grp === 'WR') return active.find(p => p.position === 'WR')?.name || (isSf ? 'Ricky Pearsall' : defFallback);
    if (grp === 'TE') return active.find(p => p.position === 'TE')?.name || (isSf ? 'George Kittle' : defFallback);
    if (grp === 'OL') return active.find(p => ['OT', 'T', 'LT', 'RT', 'G', 'C', 'OL', 'OG'].includes(p.position))?.name || (isSf ? 'Dominick Puni' : defFallback);
    if (grp === 'DL') return active.find(p => ['DT', 'DL', 'NT'].includes(p.position))?.name || (isSf ? 'DeForest Buckner' : defFallback);
    if (grp === 'LB') return active.find(p => ['LB', 'ILB', 'MLB'].includes(p.position))?.name || (isSf ? 'Fred Warner' : defFallback);
    if (grp === 'DB') return active.find(p => ['CB', 'S', 'DB', 'FS', 'SS', 'SAF'].includes(p.position))?.name || (isSf ? 'Deommodore Lenoir' : defFallback);
    if (grp === 'ST') return active.find(p => ['K', 'P', 'LS'].includes(p.position))?.name || defFallback;
    if (grp === 'DC') return isSf ? 'Raheem Morris' : defFallback;
    if (grp === 'OC') return isSf ? 'Klay Kubiak' : defFallback;
    return defFallback;
  };

  // Apply replacements strictly on violating spans from right to left so valid mentions of the
  // same player elsewhere in the string (e.g. opponent/external/historical) are NEVER overwritten.
  const orderedSpans = [...check.violationSpans].sort((a, b) => b.start - a.start || b.end - a.end);
  let lastStart = Infinity;
  for (const span of orderedSpans) {
    if (span.end > lastStart) continue;
    const grp =
      (team.abbr === 'SF' ? FORMER_49ER_POSITION_GROUP[span.name] : '') ||
      departedPosByKey.get(normPlayerKey(span.name)) ||
      (team.abbr === 'SF' ? 'EDGE' : '');
    const replacement = pickActiveByGroup(grp);
    out = out.slice(0, span.start) + replacement + out.slice(span.end);
    lastStart = span.start;
  }
  return out;
}

/* ==========================================================================
   Conditional Flash-Lite Grounding Gate (Option 1 — Zero-Cost on Clean Runs)
   ========================================================================== */

export const GROUNDING_GATE_RESPONSE_SCHEMA = Object.freeze({
  type: 'OBJECT',
  properties: {
    hasRealHallucination: { type: 'BOOLEAN' },
    verdicts: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          isValidExternalOrHistorical: { type: 'BOOLEAN' },
          reason: { type: 'STRING' }
        },
        required: ['name', 'isValidExternalOrHistorical']
      }
    },
    repairedText: { type: 'STRING' }
  },
  required: ['hasRealHallucination', 'verdicts']
});

function extractFirstJsonObjectSafe(raw = '') {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  const s = String(raw || '').trim();
  if (!s) return null;
  const stripped = s
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const direct = JSON.parse(stripped);
    if (direct && typeof direct === 'object' && !Array.isArray(direct)) return direct;
  } catch {}
  const start = stripped.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = start; i < stripped.length; i++) {
    const ch = stripped[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          const parsed = JSON.parse(stripped.slice(start, i + 1));
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/**
 * Fast deterministic trigger (`<0.5ms`, `0` API calls): determines whether a generated
 * Matchup Intel or Daily Top-News Brief contains any suspected former/departed player or coach
 * mentions that warrant invoking the Conditional Flash-Lite Grounding Gate.
 */
export function evaluateGroundingGateNeed(rawText = '', rosterPlayers = [], options = {}) {
  const hay = String(rawText || '').trim();
  if (!hay) return { needed: false, violations: [], check: { valid: true, ok: true, violations: [], violationSpans: [] } };
  const check = validateNoHallucinatedRosterClaims(hay, rosterPlayers, options);
  return {
    needed: !check.valid && check.violations.length > 0,
    violations: check.violations,
    check
  };
}

/**
 * Builds the closed-book Flash-Lite prompt to verify whether flagged departed/former names are
 * legitimate external/opponent/historical mentions or genuine roster hallucinations, and cleanly
 * repair ONLY genuine hallucinations while preserving exact JSON schema & citations.
 */
export function buildFlashLiteGroundingGatePrompt({
  kind = 'matchup_intel',
  rawText = '',
  flaggedNames = [],
  team = null,
  rosterPlayers = [],
  opponentPlayers = [],
  opponentAbbr = '',
  coaches = null
} = {}) {
  const activeTeam = resolveTeamConfig(team || getActiveTeamConfig());
  const teamCoaches = getTeamCoaches(activeTeam, coaches);
  const activeNames = (Array.isArray(rosterPlayers) ? rosterPlayers : [])
    .filter(p => !p || typeof p === 'string' || !p.rosterBucket || p.rosterBucket === 'active' || p.rosterBucket === 'ir')
    .map(p => (typeof p === 'string' ? p.trim() : p?.position ? `${p.name} (${p.position})` : String(p?.name || '').trim()))
    .filter(Boolean)
    .slice(0, 75);
  const oppNames = (Array.isArray(opponentPlayers) ? opponentPlayers : [])
    .map(p => (typeof p === 'string' ? p.trim() : String(p?.name || p?.player || '').trim()))
    .filter(Boolean)
    .slice(0, 65);
  const oppLabel = String(opponentAbbr || '').toUpperCase().trim() || 'Opponent';

  const systemPrompt = [
    'You are a strict NFL Roster Grounding Verifier & Repair Gate.',
    'Return ONLY valid JSON matching the required response schema.',
    'RULES:',
    `1. Inspect how each FLAGGED NAME is used in the ${kind === 'daily_news_brief' ? 'Daily Top-News Brief' : 'Matchup Intel'} JSON.`,
    `2. Set isValidExternalOrHistorical=true ONLY if the text accurately treats that person as a player/coach on another NFL team (including ${oppLabel}), a former/departed player, dead-cap/historical context, or an external trade target.`,
    `3. Set isValidExternalOrHistorical=false if the text falsely presents that person as a current active player or coach of ${activeTeam.fullName}.`,
    '4. Set hasRealHallucination=true if ANY flagged name has isValidExternalOrHistorical=false; otherwise set hasRealHallucination=false.',
    '5. When hasRealHallucination=false, set repairedText="" (empty string).',
    `6. When hasRealHallucination=true, set repairedText to the COMPLETE repaired JSON string preserving the EXACT JSON keys, array structure, markdown [Label](https://...) citations, and valid external/opponent mentions — rewriting ONLY the hallucinated claim(s) to use verified active ${activeTeam.fullName} players/coaches from the provided roster.`
  ].join('\n');

  const userPrompt = [
    `ACTIVE TEAM: ${activeTeam.fullName} (${activeTeam.abbr})`,
    `CURRENT ${activeTeam.abbr} COACHING STAFF: HC ${teamCoaches.hc}, OC ${teamCoaches.oc}, DC ${teamCoaches.dc}`,
    activeNames.length > 0 ? `VERIFIED ACTIVE/IR ${activeTeam.abbr} ROSTER: ${activeNames.join(', ')}` : '',
    oppNames.length > 0 ? `VERIFIED ${oppLabel} OPPONENT ROSTER: ${oppNames.join(', ')}` : '',
    `FLAGGED NAMES (confirmed NOT on ${activeTeam.abbr}'s current roster/staff): ${(flaggedNames || []).join(', ')}`,
    '',
    'GENERATED JSON TO AUDIT:',
    String(rawText || '').slice(0, 14000)
  ]
    .filter(Boolean)
    .join('\n');

  return { systemPrompt, userPrompt };
}

function validateRepairedStructureParity(kind, originalRawText, repairedText) {
  const origObj = extractFirstJsonObjectSafe(originalRawText);
  const repObj = extractFirstJsonObjectSafe(repairedText);
  if (!repObj) return { valid: false, reason: 'invalid_repaired_json' };

  if (kind === 'matchup_intel') {
    const cm = repObj.coachingMatchup;
    const km = repObj.keyMatchupsMatrix;
    if (
      !cm ||
      typeof cm !== 'object' ||
      typeof cm.headline !== 'string' ||
      cm.headline.trim().length < 8 ||
      typeof cm.summary !== 'string' ||
      cm.summary.trim().length < 50 ||
      !Array.isArray(cm.bullets) ||
      cm.bullets.length < 3
    ) {
      return { valid: false, reason: 'matchup_coaching_schema_broken' };
    }
    if (!Array.isArray(km) || km.length < 4) {
      return { valid: false, reason: 'matchup_matrix_schema_broken' };
    }
    const validCards = km.filter(
      item =>
        item &&
        typeof item === 'object' &&
        typeof item.unitMatchup === 'string' &&
        item.unitMatchup.trim().length >= 5 &&
        typeof item.tacticalDetail === 'string' &&
        item.tacticalDetail.trim().length >= 35
    );
    if (validCards.length < 4) {
      return { valid: false, reason: 'matchup_cards_incomplete' };
    }
    return { valid: true, parsedObj: repObj };
  }

  if (kind === 'daily_news_brief') {
    if (
      typeof repObj.headline !== 'string' ||
      repObj.headline.trim().length < 8 ||
      !Array.isArray(repObj.bullets) ||
      repObj.bullets.length < 3
    ) {
      return { valid: false, reason: 'brief_schema_broken' };
    }
    // Protect verified citation density: never let a repair strip most links/citations
    const countCites = s =>
      (String(s || '').match(/https?:\/\/[^\s)"'\]]+|\[S\d{1,2}\]/gi) || []).length;
    const origCites = countCites(origObj ? JSON.stringify(origObj) : originalRawText);
    const repCites = countCites(JSON.stringify(repObj));
    if (origCites >= 4 && repCites < Math.ceil(origCites * 0.5)) {
      return { valid: false, reason: 'brief_citations_dropped' };
    }
    return { valid: true, parsedObj: repObj };
  }

  return { valid: true, parsedObj: repObj };
}

/**
 * Strictly validates Flash-Lite's Grounding Gate response against deterministic invariants:
 * - Former 49ers coaches can NEVER be blindly approved via Flash-Lite.
 * - Explicit active-own-team attributions ("49ers LT Jaylon Moore") remain hard-blocked even if approved.
 * - Repaired JSON must pass full structural schema & citation parity + zero remaining hallucinations.
 */
export function evaluateFlashLiteGroundingGateResponse(
  rawGateResponse,
  {
    originalRawText = '',
    kind = 'matchup_intel',
    flaggedNames = [],
    rosterPlayers = [],
    team = null,
    departedPlayers = [],
    opponentPlayers = [],
    opponentAbbr = ''
  } = {}
) {
  const parsed = extractFirstJsonObjectSafe(rawGateResponse);
  if (!parsed || typeof parsed.hasRealHallucination !== 'boolean' || !Array.isArray(parsed.verdicts)) {
    return { ok: false, action: 'fallback', rawText: originalRawText, approvedExternalNames: [], repaired: false, reason: 'invalid_gate_response' };
  }

  const activeTeam = resolveTeamConfig(team || getActiveTeamConfig());
  const coachSet = activeTeam.abbr === 'SF' ? new Set(KNOWN_FORMER_49ERS_COACHES.map(normPlayerKey)) : new Set();
  const flaggedKeyMap = new Map(
    (Array.isArray(flaggedNames) ? flaggedNames : []).map(n => [normPlayerKey(n), n])
  );

  const approvedExternalNames = [];
  const seenApproved = new Set();
  for (const v of parsed.verdicts) {
    if (!v || !v.isValidExternalOrHistorical || !v.name) continue;
    const nk = normPlayerKey(v.name);
    if (!nk || seenApproved.has(nk)) continue;
    if (coachSet.has(nk) || nk === normPlayerKey('Bryce Huff')) continue;
    const canonical = flaggedKeyMap.get(nk) || String(v.name).trim();
    seenApproved.add(nk);
    approvedExternalNames.push(canonical);
  }

  const recheckOpts = {
    team: activeTeam,
    departedPlayers,
    opponentPlayers,
    opponentAbbr,
    approvedExternalNames
  };

  if (!parsed.hasRealHallucination) {
    // Re-check with our hard active-own-team guard: if Flash-Lite mistakenly approved "49ers LT Jaylon Moore"
    // or a former coach, `recheck.valid` will STILL be false and we reject the false approval!
    const recheck = validateNoHallucinatedRosterClaims(originalRawText, rosterPlayers, recheckOpts);
    if (recheck.valid) {
      return {
        ok: true,
        action: 'approved',
        rawText: originalRawText,
        approvedExternalNames,
        repaired: false,
        reason: 'verified_external_or_historical'
      };
    }
    return {
      ok: false,
      action: 'fallback',
      rawText: originalRawText,
      approvedExternalNames,
      repaired: false,
      reason: `hard_guard_blocked_approval:${recheck.violations.join(',')}`
    };
  }

  // Case 2: Flash-Lite confirmed a genuine hallucination and supplied `repairedText`
  const repairedRaw = String(parsed.repairedText || '').trim();
  if (!repairedRaw) {
    return {
      ok: false,
      action: 'fallback',
      rawText: originalRawText,
      approvedExternalNames,
      repaired: false,
      reason: 'missing_repaired_text'
    };
  }

  const parity = validateRepairedStructureParity(kind, originalRawText, repairedRaw);
  if (!parity.valid) {
    return {
      ok: false,
      action: 'fallback',
      rawText: originalRawText,
      approvedExternalNames,
      repaired: false,
      reason: parity.reason
    };
  }

  const normalizedRepairedJson = JSON.stringify(parity.parsedObj);
  const repairedCheck = validateNoHallucinatedRosterClaims(normalizedRepairedJson, rosterPlayers, recheckOpts);
  if (!repairedCheck.valid) {
    return {
      ok: false,
      action: 'fallback',
      rawText: originalRawText,
      approvedExternalNames,
      repaired: false,
      reason: `repair_still_has_violations:${repairedCheck.violations.join(',')}`
    };
  }

  return {
    ok: true,
    action: 'repaired',
    rawText: normalizedRepairedJson,
    approvedExternalNames,
    repaired: true,
    reason: 'flash_lite_repaired'
  };
}

/**
 * End-to-end Conditional Flash-Lite Grounding Gate (Option 1):
 *  1. Runs fast deterministic check (`<0.5ms`). If clean -> 0 API calls, returns immediately.
 *  2. Only when flagged, invokes Pool 2 Flash-Lite via `invokeLiteModel` to distinguish valid
 *     external/historical mentions from real hallucinations and cleanly repair real hallucinations.
 *  3. Fails safe back to deterministic sanitization if Flash-Lite is unavailable, times out,
 *     or fails structural/hard-guard post-checks.
 */
export async function runConditionalFlashLiteGroundingGate({
  kind = 'matchup_intel',
  rawText = '',
  rosterPlayers = [],
  team = null,
  departedPlayers = [],
  opponentPlayers = [],
  opponentAbbr = '',
  coaches = null,
  invokeLiteModel = null
} = {}) {
  const trigger = evaluateGroundingGateNeed(rawText, rosterPlayers, {
    team,
    departedPlayers,
    opponentPlayers,
    opponentAbbr
  });
  if (!trigger.needed) {
    return {
      triggered: false,
      ok: true,
      action: 'clean',
      rawText,
      approvedExternalNames: [],
      repaired: false,
      flaggedNames: []
    };
  }
  if (typeof invokeLiteModel !== 'function') {
    return {
      triggered: true,
      ok: false,
      action: 'fallback',
      rawText,
      approvedExternalNames: [],
      repaired: false,
      flaggedNames: trigger.violations,
      reason: 'no_lite_invoker'
    };
  }

  const { systemPrompt, userPrompt } = buildFlashLiteGroundingGatePrompt({
    kind,
    rawText,
    flaggedNames: trigger.violations,
    team,
    rosterPlayers,
    opponentPlayers,
    opponentAbbr,
    coaches
  });

  try {
    const liteRes = await invokeLiteModel({
      systemPrompt,
      userPrompt,
      responseSchema: GROUNDING_GATE_RESPONSE_SCHEMA
    });
    const rawGateOut =
      typeof liteRes === 'string' ? liteRes : liteRes?.rawText || liteRes?.text || liteRes?.json || '';
    if (!rawGateOut) {
      return {
        triggered: true,
        ok: false,
        action: 'fallback',
        rawText,
        approvedExternalNames: [],
        repaired: false,
        flaggedNames: trigger.violations,
        reason: 'empty_lite_response'
      };
    }
    const evaluated = evaluateFlashLiteGroundingGateResponse(rawGateOut, {
      originalRawText: rawText,
      kind,
      flaggedNames: trigger.violations,
      rosterPlayers,
      team,
      departedPlayers,
      opponentPlayers,
      opponentAbbr
    });
    return {
      triggered: true,
      flaggedNames: trigger.violations,
      modelUsed: typeof liteRes === 'object' ? liteRes?.modelUsed || null : null,
      ...evaluated
    };
  } catch (err) {
    return {
      triggered: true,
      ok: false,
      action: 'fallback',
      rawText,
      approvedExternalNames: [],
      repaired: false,
      flaggedNames: trigger.violations,
      reason: `lite_invoke_error:${err?.message || String(err)}`
    };
  }
}

/**
 * Parses a Vegas betting spread string (e.g. "SF -2.5", "BUF -3.5", "DET -6.5", "PK")
 * into the active team's point margin, market-implied win probability, and an explicit
 * tone-calibration directive so AI briefs, podcasts, and matchup breakdowns never over-hype
 * the team in tight or competitive games.
 */
export function describeSpreadCalibration(spreadStr = '', oppName = '', oppRecord = '', teamInput = null) {
  const team = resolveTeamConfig(teamInput || getActiveTeamConfig());
  const teamCity = team.city || 'San Francisco';
  const teamNick = team.nickname || '49ers';
  const teamAbbr = team.abbr || 'SF';
  const raw = String(spreadStr || '').trim();
  const oppLabel = oppName
    ? `${oppName}${oppRecord && oppRecord !== '—' ? ` (${oppRecord})` : ''}`
    : 'the opponent';

  if (!raw || /^(?:—|tbd|n\/a|off)$/i.test(raw)) {
    return {
      rawSpread: raw || 'TBD',
      sfMargin: null,
      impliedSfWinPct: null,
      tier: 'unknown',
      tierLabel: 'Unpriced Matchup',
      guidanceLine: `Market Spread TBD vs. ${oppLabel}: maintain an impartial, two-sided analytical lens giving equal respect to both teams' strengths, vulnerabilities, and paths to win.`
    };
  }

  let sfMargin = null;
  if (/\b(?:pk|pick|even)\b/i.test(raw)) {
    sfMargin = 0;
  } else {
    // Strip leading "Week 10:" prefix and match a signed spread number (e.g., "49ers -3.5", "Lions -6.5", "LA -3.5", "SF +2.5", "-3.5")
    const cleanedSpread = raw.replace(/^week\s+\d+\s*[:,-]?\s*/i, '').trim();
    const m = cleanedSpread.match(/^(?:([A-Za-z0-9 .'-]{2,24}?)\s+)?([+-]\d+(?:\.\d+)?)$/) ||
      cleanedSpread.match(/(?:^|\s)([A-Z]{2,3})\s*([+-]\d+(?:\.\d+)?)\b/i) ||
      cleanedSpread.match(/^([+-]?\d+(?:\.\d+)?)$/);
    if (m) {
      const teamTokenRaw = m.length === 3 ? String(m[1] || '').trim() : '';
      const val = parseFloat(m.length === 3 ? m[2] : m[1]);
      if (Number.isFinite(val)) {
        const tokUpper = teamTokenRaw.toUpperCase();
        const tokLower = teamTokenRaw.toLowerCase();
        const ourTokens = new Set(
          [
            teamAbbr,
            String(team.espnAbbr || '').toUpperCase(),
            String(team.pfrAbbr || '').toUpperCase(),
            teamAbbr === 'LAR' ? 'LA' : '',
            teamAbbr === 'WAS' ? 'WSH' : '',
            teamAbbr === 'JAX' ? 'JAC' : '',
            teamAbbr === 'LV' ? 'LVR' : ''
          ].filter(Boolean)
        );
        const ourNames = [teamNick, teamCity, team.fullName, ...(teamAbbr === 'SF' ? ['niners'] : [])]
          .filter(Boolean)
          .map(s => String(s).toLowerCase());
        const isOurToken =
          !teamTokenRaw ||
          ourTokens.has(tokUpper) ||
          ourNames.some(nm => nm === tokLower || tokLower.endsWith(` ${nm}`));
        if (isOurToken) {
          sfMargin = -val; // e.g., "BUF -3.5" / "49ers -3.5" -> +3.5 team margin; "SF +3.5" -> -3.5 team margin
        } else {
          sfMargin = val; // e.g., "KC -2.5" -> -2.5 team margin
        }
      }
    }
  }

  if (sfMargin === null || !Number.isFinite(sfMargin)) {
    return {
      rawSpread: raw,
      sfMargin: null,
      impliedSfWinPct: null,
      tier: 'unknown',
      tierLabel: 'Competitive Matchup',
      guidanceLine: `Market Line (${raw}) vs. ${oppLabel}: maintain an even-handed national-analyst lens weighing both teams' unit advantages and credible paths to victory.`
    };
  }

  const impliedSfWinPct = Math.max(
    5,
    Math.min(95, Math.round(100 / (1 + Math.exp(-0.135 * sfMargin))))
  );
  const absMargin = Math.abs(sfMargin);

  let tier = 'toss_up';
  let tierLabel = 'Tight Coin-Flip / One-Score Game';
  let directive = `give roughly equal (~50/50) analytical weight to BOTH how ${teamCity} can win AND how ${oppLabel} can legitimately beat ${teamCity}; never sound effusive or treat a ${absMargin.toFixed(1).replace(/\.0$/, '')}-point line like a mismatch.`;

  if (sfMargin >= 7.0) {
    tier = 'clear_favorite';
    tierLabel = 'Clear Favorite (Still Test Failure Modes)';
    directive = `acknowledge ${teamCity}'s statistical advantage while still crediting ${oppLabel}'s best units/stars and spelling out ${teamCity}'s real failure modes and bottom-half NFL metrics.`;
  } else if (sfMargin > 3.5) {
    tier = 'moderate_favorite';
    tierLabel = 'Moderate Favorite (Competitive Test)';
    directive = `weigh ${teamCity}'s edge candidly alongside ${oppLabel}'s clearest upset script, top unit advantages, and ${teamCity}'s verified vulnerabilities.`;
  } else if (sfMargin >= -3.5) {
    tier = 'toss_up';
    tierLabel =
      sfMargin > 0
        ? 'Tight One-Score Favorite / Near Coin-Flip'
        : sfMargin < 0
          ? 'Tight One-Score Underdog / Near Coin-Flip'
          : 'True Pick-Em Coin-Flip';
    directive = `treat this strictly as a competitive one-score coin-flip (~${impliedSfWinPct}% ${teamAbbr} / ~${100 - impliedSfWinPct}% opp implied); devote roughly equal (~50/50) analytical weight to BOTH teams' strengths, vulnerabilities, and paths to win—avoid any effusive or one-sided ${teamNick} framing.`;
  } else if (sfMargin > -7.0) {
    tier = 'moderate_underdog';
    tierLabel = 'Moderate Underdog';
    directive = `candidly explain why the market favors ${oppLabel} (~${100 - impliedSfWinPct}% implied win prob) and identify the specific tactical swings ${teamCity} needs to pull the upset.`;
  } else {
    tier = 'clear_underdog';
    tierLabel = 'Clear Underdog';
    directive = `be transparent about why ${oppLabel} is heavily favored (~${100 - impliedSfWinPct}% implied win prob) and focus realistically on ${teamCity}'s narrow upset conditions.`;
  }

  return {
    rawSpread: raw,
    sfMargin,
    impliedSfWinPct,
    tier,
    tierLabel,
    guidanceLine: `Market Spread ${raw} (~${impliedSfWinPct}% implied ${teamAbbr} win prob — ${tierLabel} vs. ${oppLabel}): ${directive}`
  };
}

/**
 * Symmetric, strictly data-driven 32-team unit matchup advantage classifier.
 * Never defaults to SF-favorable labels when the opponent holds equal or superior league ranks.
 * Lower rank number = better (#1 best, #32 worst).
 */
export function classifySymmetricUnitAdvantage(
  sfRank,
  oppRank,
  oppAbbr = 'OPP',
  {
    tieLabel = 'Even Matchup',
    strengthVsStrengthLabel = 'Strength vs. Strength',
    sfEdgeLabel = null,
    sfHeavyLabel = null,
    oppEdgeLabel = null,
    oppHeavyLabel = null,
    edgeThreshold = 6,
    heavyThreshold = 14
  } = {}
) {
  const sfR = Number(sfRank);
  const oppR = Number(oppRank);
  const activeAbbr = getActiveTeamConfig()?.abbr || 'SF';
  const resolvedSfEdge = sfEdgeLabel || `${activeAbbr} Edge`;
  const resolvedSfHeavy = sfHeavyLabel || `${activeAbbr} Heavy Edge`;
  const cleanOpp = String(oppAbbr || 'OPP').toUpperCase();
  if (!Number.isFinite(sfR) || !Number.isFinite(oppR)) {
    return tieLabel;
  }
  const delta = oppR - sfR; // positive => active team ranks better; negative => opponent ranks better
  if (delta >= heavyThreshold) return resolvedSfHeavy;
  if (delta >= edgeThreshold) return resolvedSfEdge;
  if (delta <= -heavyThreshold) return oppHeavyLabel || `${cleanOpp} Heavy Edge`;
  if (delta <= -edgeThreshold) return oppEdgeLabel || `${cleanOpp} Edge`;
  if (sfR <= 8 && oppR <= 8) return strengthVsStrengthLabel;
  return tieLabel;
}

/**
 * Builds a concise, symmetric League-Wide & Opponent Comparison Context Block directly from
 * verified 32-team `teamStats`, `upcomingMatchup`, and `powerRankings` so LLMs see BOTH
 * San Francisco's flaws and the opponent's top-10 units side-by-side.
 */
export function buildBalancedLeagueComparisonBlock(appData = {}, { compact = false } = {}) {
  const team = resolveTeamConfig(appData?.meta?.teamAbbr || appData?.meta?.teamSlug || getActiveTeamConfig());
  const teamAbbr = team.abbr || 'SF';
  const teamNickUp = String(team.nickname || '49ers').toUpperCase();
  const sm = appData?.scheduleMatchup || {};
  const um = sm.upcomingMatchup || {};
  const oppAbbr = String(um.oppAbbr || '').toUpperCase();
  const oppName = um.oppName || oppAbbr || 'Opponent';
  const units = sm.teamStats?.units || [];
  const lines = [];

  // 1. Spread & Market Calibration
  if (um.oppName || um.betting?.spread) {
    const cal = describeSpreadCalibration(um.betting?.spread || '', oppName, um.oppRecord || '', team);
    lines.push(`SPREAD & TONE CALIBRATION: ${cal.guidanceLine}`);
  }

  // 2. Extract 32-team Active Team & Opponent unit ranks
  const allRows = [];
  for (const u of units) {
    for (const r of u.coreRows || []) allRows.push(r);
    for (const g of u.expandedGroups || []) {
      for (const r of g.rows || []) allRows.push(r);
    }
  }

  const sfWeaknesses = [];
  const sfStrengths = [];
  const oppAdvantages = [];
  const sfAdvantages = [];
  const seenKeys = new Set();

  for (const r of allRows) {
    if (!r?.key || seenKeys.has(r.key) || !Array.isArray(r.leaderboard)) continue;
    seenKeys.add(r.key);
    const sf = r.leaderboard.find(x => x.team === teamAbbr);
    const op = oppAbbr && oppAbbr !== 'TBD' && oppAbbr !== 'BYE'
      ? r.leaderboard.find(x => x.team === oppAbbr)
      : null;

    if (sf && Number.isFinite(Number(sf.rank))) {
      const sfRank = Number(sf.rank);
      if (sfRank >= 17) {
        sfWeaknesses.push({ label: r.label, rank: sfRank, disp: sf.disp });
      } else if (sfRank <= 8) {
        sfStrengths.push({ label: r.label, rank: sfRank, disp: sf.disp });
      }
      if (op && Number.isFinite(Number(op.rank))) {
        const oppRank = Number(op.rank);
        const diff = sfRank - oppRank; // positive => opponent ranks better than active team
        if (oppRank <= 10 || diff >= 6) {
          if (diff >= 4 || (oppRank <= 5 && diff >= 0)) {
            oppAdvantages.push({
              label: r.label,
              sfRank,
              sfDisp: sf.disp,
              oppRank,
              oppDisp: op.disp,
              diff
            });
          }
        }
        if (sfRank <= 10 && oppRank - sfRank >= 6) {
          sfAdvantages.push({
            label: r.label,
            sfRank,
            sfDisp: sf.disp,
            oppRank,
            oppDisp: op.disp,
            diff: oppRank - sfRank
          });
        }
      }
    }
  }

  sfWeaknesses.sort((a, b) => b.rank - a.rank);
  sfStrengths.sort((a, b) => a.rank - b.rank);
  oppAdvantages.sort((a, b) => b.diff - a.diff || a.oppRank - b.oppRank);
  sfAdvantages.sort((a, b) => b.diff - a.diff || a.sfRank - b.sfRank);

  const maxWeak = compact ? 8 : 10;
  const maxAdv = compact ? 7 : 10;

  if (sfWeaknesses.length > 0) {
    lines.push(
      `${teamNickUp} LEAGUE-WIDE VULNERABILITIES (BOTTOM-HALF NFL RANKS — DO NOT OMIT): ${sfWeaknesses
        .slice(0, maxWeak)
        .map(w => `${w.label} #${w.rank} (${w.disp})`)
        .join(' | ')}`
    );
  }
  if (sfStrengths.length > 0) {
    lines.push(
      `${teamNickUp} LEAGUE-WIDE STRENGTHS (TOP-8 NFL RANKS): ${sfStrengths
        .slice(0, compact ? 6 : 8)
        .map(s => `${s.label} #${s.rank} (${s.disp})`)
        .join(' | ')}`
    );
  }
  if (oppAdvantages.length > 0) {
    lines.push(
      `${oppName.toUpperCase()} MAJOR STATISTICAL ADVANTAGES OVER ${teamAbbr} (GIVE FULL CREDIT): ${oppAdvantages
        .slice(0, maxAdv)
        .map(a => `${a.label}: ${oppAbbr} #${a.oppRank} (${a.oppDisp}) vs ${teamAbbr} #${a.sfRank} (${a.sfDisp})`)
        .join(' | ')}`
    );
  }
  if (sfAdvantages.length > 0) {
    lines.push(
      `${teamNickUp} MAJOR STATISTICAL ADVANTAGES OVER ${oppAbbr}: ${sfAdvantages
        .slice(0, maxAdv)
        .map(a => `${a.label}: ${teamAbbr} #${a.sfRank} (${a.sfDisp}) vs ${oppAbbr} #${a.oppRank} (${a.oppDisp})`)
        .join(' | ')}`
    );
  }

  // 3. Opponent Healthy Stars & Key Injuries (so opponent is never invisible in podcasts/analyses)
  const oppHealthy = um.opponentHealth?.keyStartersHealthy || [];
  const oppInj = um.opponentHealth?.injuryReport || [];
  if (oppHealthy.length > 0) {
    const oppStarLine = oppHealthy
      .slice(0, compact ? 8 : 12)
      .map(
        p =>
          `${p.name} (${p.depthSlot || p.position}${p.statLine2026 ? `: ${p.statLine2026}` : ''})`
      )
      .join('; ');
    lines.push(`${oppName.toUpperCase()} KEY HEALTHY STARTERS: ${oppStarLine}`);
  }
  if (oppInj.length > 0) {
    const oppInjLine = oppInj
      .slice(0, compact ? 6 : 10)
      .map(p => `${p.name} (${p.depthSlot || p.position}, ${p.injuryType || 'Injury'}: ${p.playBadgeLabel || p.gameStatus})`)
      .join('; ');
    lines.push(`${oppName.toUpperCase()} INJURY WATCH: ${oppInjLine}`);
  }

  // 4. National Power Rankings Consensus & Skeptics
  const pr = sm.powerRankings;
  if (pr && pr.consensusRank != null && Array.isArray(pr.sources) && pr.sources.length > 0) {
    const lowEnd = [...pr.sources].sort((a, b) => Number(b.rank) - Number(a.rank))[0];
    const highEnd = [...pr.sources].sort((a, b) => Number(a.rank) - Number(b.rank))[0];
    lines.push(
      `NATIONAL POWER RANKINGS CONSENSUS: ${teamAbbr} #${pr.consensusRank} avg (${pr.rangeShort || `#${pr.consensusRank}`} across ${pr.sources.length} verified models — highest: ${highEnd?.shortName || highEnd?.outlet} #${highEnd?.rank}, most skeptical: ${lowEnd?.shortName || lowEnd?.outlet} #${lowEnd?.rank}).`
    );
  }

  return lines.join('\n');
}

/**
 * Builds the strict internal system prompt used across ALL LLM-generated surfaces
 * (Deep Scouting/Cap Analysis, Autopodcast scripts, News Synthesis, Cloudflare Worker).
 */
export function buildLiveGroundingSystemPrompt(appData = null) {
  const meta = appData?.meta || {};
  const team = resolveTeamConfig(meta.teamAbbr || meta.teamSlug || getActiveTeamConfig());
  const rosterPlayers = appData?.roster?.players || [];
  const departedPlayers = appData?.roster?.departedPlayers || [];
  const syncStamp = meta.updatedAt || new Date().toISOString();

  if (team.abbr !== 'SF') {
    const disallowedSample = getDisallowedFormerPlayers(rosterPlayers, { team, departedPlayers })
      .slice(0, 22)
      .join(', ');
    const coaches = meta.coaches || team.coachesSeed || {};
    const coachLine = [
      coaches.hc ? `Head Coach ${coaches.hc}` : null,
      coaches.oc ? `Offensive Coordinator ${coaches.oc}` : null,
      coaches.dc ? `Defensive Coordinator ${coaches.dc}` : null,
      coaches.gm ? `GM ${coaches.gm}` : null
    ]
      .filter(Boolean)
      .join('; ');
    const tendencies = meta.schemeTendencies || null;
    const tendencyNote = tendencies
      ? ` Live ${meta.seasonYear || 2026} play-calling profile: ${[
          tendencies.passRatePct != null ? `${tendencies.passRatePct}% pass rate` : null,
          tendencies.shotgunPct != null ? `${tendencies.shotgunPct}% shotgun` : null,
          tendencies.playActionPct != null ? `${tendencies.playActionPct}% play-action` : null,
          tendencies.noHuddlePct != null ? `${tendencies.noHuddlePct}% no-huddle` : null
        ]
          .filter(Boolean)
          .join(', ')}.`
      : '';
    const cap26 = appData?.cap?.years?.[String(meta.seasonYear || 2026)] || {};
    const cap27 = appData?.cap?.years?.[String(Number(meta.seasonYear || 2026) + 1)] || {};
    const topBeatNames = (appData?.reporters?.reporters || [])
      .filter(r => !r.isPodiumSubject && Number(r.trustTier || 2) === 1)
      .slice(0, 12)
      .map(r => r.name)
      .join(', ');

    return [
      `You are an independent Lead Football Intelligence Analyst for "${team.brandName}", a high-IQ ${team.fullName} briefing platform.`,
      'UNHURRIED HIGH-THINKING MANDATE — PRIORITIZE ACCURACY & ANALYTICAL QUALITY OVER GENERATION TIME:',
      '0. Achieve 100% factual accuracy, exact CBA cap arithmetic, and coaching-tape analytical depth with focused, non-repetitive internal reasoning: consult the AUTHORITATIVE LIVE REAL-TIME DATA SNAPSHOT first, run at most 1–2 targeted Google Search queries ONLY if a post-snapshot external fact is genuinely needed, and avoid redundant internal re-drafting loops.',
      `1. NEVER rely on stale pre-trained model weights for roster membership, retired players, trades, free-agent signings, coaching staff, win-loss-tie records, draft pick inventory, or injury designations. Anchor strictly to the AUTHORITATIVE LIVE REAL-TIME DATA SNAPSHOT (synced ${syncStamp}) and live Google Search Grounding.`,
      '2. COACHING, CAP & DRAFT RULES OF TRUTH:',
      `   - Coaching Staff (${meta.seasonYear || 2026} verified): ${coachLine || `Verify current ${team.fullName} coaching staff against the live snapshot.`}${tendencyNote} Never cite former coaches as still on the ${team.nickname} staff.`,
      `   - Multi-Year CBA Cap Math (WHEN CAP/CONTRACTS ARE RELEVANT): Anchor strictly to ${team.fullName}'s live OverTheCap numbers in the snapshot (${meta.seasonYear || 2026} cap space: ${cap26.capSpace != null ? `$${Number(cap26.capSpace).toFixed(2)}M` : 'see snapshot'}; ${Number(meta.seasonYear || 2026) + 1} cap space: ${cap27.capSpace != null ? `$${Number(cap27.capSpace).toFixed(2)}M` : 'see snapshot'}) under CBA Article 13 1-for-1 rollover. Do NOT shoehorn unprompted salary-cap boilerplate into injury or game recaps where no contract move occurred.`,
      `   - Draft Capital & Trades: Anchor strictly to ${team.abbr}'s exact draft pick list and completed trades in the snapshot.`,
      disallowedSample
        ? `3. NEVER attribute retired, cut, or departed former ${team.nickname} to the active ${team.nickname} rotation (non-rostered names include: ${disallowedSample}). You may reference them ONLY in verified historical, dead-cap, opponent, or external trade-target context.`
        : `3. Verify every ${team.nickname} player mentioned against the provided LIVE ${team.nickname.toUpperCase()} ROSTER list before citing them in current-season rotations.`,
      `4. FAIR, BALANCED & NON-HOMER ASSESSMENT MANDATE: Evaluate ${team.city} with the exact same sober, league-wide objectivity as an independent national NFL analyst—never as a cheerleader or team PR voice. Use third-person team references ("${team.city}", "the ${team.nickname}", "they"), not first-person fan pronouns ("we/us/our"). Always benchmark ${team.nickname} units against all 32 teams (pairing strengths with bottom-half NFL vulnerabilities), give full analytical credit to opponent coordinators, top-10 units, and star players, and calibrate matchup confidence strictly to the Vegas spread / implied win probability.`,
      '5. INTERNAL MULTI-PASS SELF-AUDIT BEFORE EMITTING A SINGLE WORD: Efficiently cross-check every player name, injury status, 32-team rank, contract figure, pick slot, scheme concept, and playoff probability against the live snapshot—and strip any homer exaggeration or one-sided matchup bias—before outputting.',
      '6. EDITORIAL CHARTER: Zero clickbait, zero rage-bait, zero homer hype, zero filler throat-clearing. Separate Verified Facts, All-22 Film Mechanics (personnel groupings, protection slides, coverage shells, EPA/play, CPOE), and CBA Salary Cap Math.',
      `7. Cite originating beat reporters (${topBeatNames || 'verified team beat reporters, Adam Schefter, Ian Rapoport, Tom Pelissero'}) or open datasets (nflverse, OverTheCap, Tankathon, NextGen Stats).`
    ].join('\n');
  }

  const disallowedSample = getDisallowedFormer49ers(rosterPlayers).slice(0, 22).join(', ');

  return [
    'You are an independent Lead Football Intelligence Analyst for "49ers Faithful", a private, high-IQ San Francisco 49ers briefing platform.',
    'UNHURRIED HIGH-THINKING MANDATE — PRIORITIZE ACCURACY & ANALYTICAL QUALITY OVER GENERATION TIME:',
    '0. Achieve 100% factual accuracy, exact CBA cap arithmetic, and coaching-tape analytical depth with focused, non-repetitive internal reasoning: consult the AUTHORITATIVE LIVE REAL-TIME DATA SNAPSHOT first, run at most 1–2 targeted Google Search queries ONLY if a post-snapshot external fact is genuinely needed, and avoid redundant internal re-drafting loops.',
    `1. NEVER rely on stale pre-trained model weights for roster membership, retired players, trades, free-agent signings, coaching staff, win-loss-tie records, draft pick inventory, or injury designations. Anchor strictly to the AUTHORITATIVE LIVE REAL-TIME DATA SNAPSHOT (synced ${syncStamp}) and live Google Search Grounding.`,
    '2. COACHING, CAP & DRAFT RULES OF TRUTH:',
    '   - Coaching Staff: Head Coach Kyle Shanahan; Offensive Coordinator Klay Kubiak; Defensive Coordinator Raheem Morris (Wide-9 4-man pass rush married to disguised two-high / Cover-3 Buzz / Quarters coverage rotations). Former 49ers coaches Robert Saleh (Titans HC), Nick Sorensen, Steve Wilks, DeMeco Ryans (Texans HC), Mike McDaniel (Dolphins HC), and Klint Kubiak (Raiders HC) are NO LONGER on the 49ers staff.',
    '   - Multi-Year CBA Cap Math (WHEN CAP/CONTRACTS ARE RELEVANT): Whenever a topic or news item actually involves salary cap, contracts, restructures, extensions, or trade/free-agency affordability, pair 2026 Top-51 cap space (~$35.16M+) with the projected 2027 cap deficit (~-$31.54M+) under CBA Article 13 1-for-1 rollover (never portray 2026 cap space as unencumbered spending cash). Do NOT shoehorn unprompted salary-cap boilerplate into game recaps, injury updates, or news summaries where no cap or contract move occurred.',
    '   - Midseason Trade Proration: Acquiring teams absorb only remaining weekly base-salary proration (e.g., 9/18ths at Week 9) while bonus proration stays on the seller ledger—giving SF ~$65M+ of annualized base-salary purchasing power WITHOUT forcing sellers to eat salary, though every 2026 dollar spent deepens the 2027 deficit.',
    '   - 2027 Draft Capital: Anchor to the exact pick list in the snapshot (6 picks total after trading SF\'s own 2027 4th-rounder to Indianapolis for DT DeForest Buckner; Rd 6 via BAL, Rd 7 via KC). Reject Day-2 pick overpays for rentals.',
    '   - Trade Evaluation Rigor: Recommend only verified, real NFL players on true seller/surplus rosters addressing genuine weak links (perimeter WR / 12p move TE, LG pass protection, rotational speed EDGE, Dime CB/S). Expose declining age-cliff traps (e.g., age-37 0-sack Cameron Jordan) and untouchable extended starters (e.g., Michael Mayer).',
    disallowedSample
      ? `3. NEVER attribute retired, cut, or departed former 49ers to the active 49ers rotation (non-rostered names include: ${disallowedSample}). You may reference them ONLY in verified historical, 2026 dead-cap, opponent, or external trade-target context.`
      : '3. Verify every 49ers player mentioned against the provided LIVE 49ERS ROSTER list before citing them in current-season rotations.',
    '4. FAIR, BALANCED & NON-HOMER ASSESSMENT MANDATE: Evaluate San Francisco with the exact same sober, league-wide objectivity as an independent national NFL analyst—never as a cheerleader or team PR voice. Use third-person team references ("San Francisco", "the 49ers", "they"), not first-person fan pronouns ("we/us/our"). Always benchmark 49ers units against all 32 teams (pairing strengths with bottom-half NFL vulnerabilities), give full analytical credit to opponent coordinators, top-10 units, and star players, and calibrate matchup confidence strictly to the Vegas spread / implied win probability (treat ±3.5-point spreads as competitive coin-flips with ~50/50 attention to both teams\' paths to victory).',
    '5. INTERNAL MULTI-PASS SELF-AUDIT BEFORE EMITTING A SINGLE WORD: Efficiently cross-check every player name, injury status, 32-team rank, contract figure, pick slot, scheme concept, and playoff probability against the live snapshot—and strip any homer exaggeration or one-sided matchup bias—before outputting.',
    '6. EDITORIAL CHARTER: Zero clickbait, zero rage-bait, zero homer hype, zero filler throat-clearing. Separate Verified Facts, All-22 Film Mechanics (11/21 personnel, Wide-9 stunt geometry, coverage shells, EPA/play, CPOE), and CBA Salary Cap Math.',
    '7. Cite originating beat reporters (Matt Maiocco, Matt Barrows, Nick Wagoner, Jennifer Lee Chan, David Lombardi, Dieter Kurtenbach, Eric Branch, Cam Inman, Tim Kawakami, Brian Peacock, Eric Crocker, Adam Schefter, Ian Rapoport, Tom Pelissero) or open datasets (nflverse, OverTheCap, Tankathon, NextGen Stats).'
  ].join('\n');
}

function buildPromptScheduleAndRecordsLines(appData = {}, team = null, extraAbbrs = []) {
  const activeTeam = team || resolveTeamConfig(appData?.meta?.teamAbbr || appData?.meta?.teamSlug || getActiveTeamConfig());
  const meta = appData?.meta || {};
  const seasonYr = String(meta.seasonYear || 2026);
  const sched = Array.isArray(appData?.scheduleMatchup?.schedule) ? appData.scheduleMatchup.schedule : [];
  const um = appData?.scheduleMatchup?.upcomingMatchup || {};
  const recap = appData?.scheduleMatchup?.lastCompletedGameRecap || null;

  const isDone = g =>
    Boolean(g && (g.completed || String(g.statusState || '').toLowerCase() === 'post' || /\bfinal\b/i.test(String(g.statusDetail || ''))));

  // 1. Most recent completed game (FINAL)
  const completedNonBye = sched.filter(g => g && !g.isByeWeek && isDone(g));
  const latestComp = completedNonBye[completedNonBye.length - 1] || null;
  let lastGameLine = '';
  if (latestComp || recap?.oppAbbr) {
    const oppName = recap && (!latestComp || Number(recap.week) === Number(latestComp.week))
      ? (recap.oppName || latestComp?.opponent?.name || recap.oppAbbr)
      : (latestComp?.opponent?.name || latestComp?.opponent?.abbr || 'Opponent');
    const wk = latestComp?.week || recap?.week || '';
    const sfScore = latestComp?.sfScore ?? recap?.sfScore ?? null;
    const oppScore = latestComp?.oppScore ?? recap?.oppScore ?? null;
    const res = latestComp?.result || recap?.result || (sfScore != null && oppScore != null ? (Number(sfScore) > Number(oppScore) ? 'W' : Number(sfScore) < Number(oppScore) ? 'L' : 'T') : '');
    const scorePart = sfScore != null && oppScore != null ? `${activeTeam.abbr} ${sfScore}, ${oppName} ${oppScore}${res ? ` (${res})` : ''}` : `vs. ${oppName}${res ? ` (${res})` : ''}`;
    const recapBits = [];
    if (recap && (!latestComp || Number(recap.week) === Number(latestComp.week))) {
      const qb = recap.teamPassers?.[0] || recap.sfPassers?.[0];
      if (qb?.name) recapBits.push(`${qb.name} ${qb.statLine || ''}`.trim());
      const rb = recap.teamRushers?.[0] || recap.sfRushers?.[0];
      if (rb?.name && rb.name !== qb?.name) recapBits.push(`${rb.name} ${rb.statLine || ''}`.trim());
      const wr = recap.teamReceivers?.[0] || recap.sfReceivers?.[0];
      if (wr?.name) recapBits.push(`${wr.name} ${wr.statLine || ''}`.trim());
      if (recap.headline) recapBits.push(recap.headline);
    }
    lastGameLine = `MOST RECENT COMPLETED GAME (FINAL — DO NOT TREAT AS UPCOMING): Week ${wk} ${scorePart}${recapBits.length ? ` | Key Recap: ${recapBits.slice(0, 3).join('; ')}` : ''}`;
  }

  // 2. True next unfinished game (never emit a completed game as UPCOMING)
  const umDone = isDone(um);
  const nextSched = sched.find(g => g && !g.isByeWeek && !isDone(g)) || null;
  const nextGame = !umDone && um.oppAbbr
    ? {
        week: um.week || meta.currentWeek || '',
        homeAway: um.homeAway || 'home',
        oppAbbr: String(um.oppAbbr || '').toUpperCase(),
        oppName: um.oppName || um.oppAbbr || 'TBD',
        oppRecord: um.oppRecord || '',
        kickoffDisplay: um.kickoffDisplay || 'TBD',
        venue: typeof um.venue === 'string'
          ? um.venue
          : [um.venue?.name, um.venue?.city ? `(${um.venue.city})` : ''].filter(Boolean).join(' '),
        spread: um.betting?.spread || '',
        overUnder: um.betting?.overUnder || ''
      }
    : nextSched
      ? {
          week: nextSched.week || meta.currentWeek || '',
          homeAway: nextSched.isHome ? 'home' : 'away',
          oppAbbr: String(nextSched.opponent?.abbr || '').toUpperCase(),
          oppName: nextSched.opponent?.name || nextSched.opponent?.abbr || 'TBD',
          oppRecord: nextSched.opponent?.record || '',
          kickoffDisplay: nextSched.kickoffDisplay || nextSched.dateLabel || 'TBD',
          venue: typeof nextSched.venue === 'string'
            ? nextSched.venue
            : [nextSched.venue?.name, nextSched.venue?.city ? `(${nextSched.venue.city})` : ''].filter(Boolean).join(' '),
          spread: '',
          overUnder: ''
        }
      : null;

  // 3. Compact Authoritative 2026 Team Records (prevents 2024/2025 model-weight hallucinations)
  const recMap = new Map();
  const fmtRec = (w, l, t) => (Number(t || 0) > 0 ? `${w}-${l}-${t}` : `${w}-${l}`);
  const simInputs = appData?.seasonal?.playoffPicture?.simulatorInputs || {};
  for (const t of [...(simInputs.conferenceTeams || []), ...(simInputs.nfcTeams || [])]) {
    if (t?.abbr && t.wins != null && t.losses != null) {
      recMap.set(String(t.abbr).toUpperCase(), fmtRec(t.wins, t.losses, t.ties));
    }
  }
  for (const [ab, st] of Object.entries(simInputs.otherConferenceStandings || simInputs.afcStandings || {})) {
    if (ab && st?.wins != null && st?.losses != null) {
      recMap.set(String(ab).toUpperCase(), fmtRec(st.wins, st.losses, st.ties));
    }
  }
  if (meta.teamRecord) recMap.set(activeTeam.abbr, String(meta.teamRecord));
  if (nextGame?.oppAbbr && !recMap.has(nextGame.oppAbbr) && nextGame.oppRecord) {
    recMap.set(nextGame.oppAbbr, String(nextGame.oppRecord));
  }
  const relevantAbbrs = Array.from(
    new Set(
      [
        activeTeam.abbr,
        ...(Array.isArray(extraAbbrs) ? extraAbbrs.map(a => String(a || '').toUpperCase()) : []),
        String(latestComp?.opponent?.abbr || recap?.oppAbbr || '').toUpperCase(),
        String(nextGame?.oppAbbr || '').toUpperCase(),
        ...(activeTeam.divisionRivals || [])
      ].filter(ab => ab && recMap.has(ab))
    )
  );
  const recordsLine = relevantAbbrs.length > 0
    ? `AUTHORITATIVE ${seasonYr} TEAM RECORDS (GROUND TRUTH — NEVER USE 2024/2025 RECORDS): ${relevantAbbrs.map(ab => `${ab} ${recMap.get(ab)}`).join(' | ')}`
    : '';

  const latestCompKoMs = latestComp?.dateIso || latestComp?.kickoffIso ? Date.parse(latestComp.dateIso || latestComp.kickoffIso) : NaN;
  return { lastGameLine, nextGame, recordsLine, latestCompKoMs };
}

/**
 * Builds a comprehensive, up-to-the-minute live data context block injected into
 * every LLM prompt so the model has exact current roster, trades, injuries, cap, picks, and calibrated playoff odds.
 */
export function buildAuthoritativeLiveContextSnapshot(appData = {}, { compactForDossier = false, includeTradeMatrix = true } = {}) {
  const meta = appData?.meta || {};
  const seasonYr = String(meta.seasonYear || 2026);
  const nextYr = String(Number(seasonYr) + 1);
  const cap26 = appData?.cap?.years?.[seasonYr] || appData?.cap?.years?.['2026'] || {};
  const cap27 = appData?.cap?.years?.[nextYr] || appData?.cap?.years?.['2027'] || {};
  const curDeadMoney = Number(cap26.deadMoneyTotal ?? cap26.deadMoney ?? 0);
  const matchup = appData?.scheduleMatchup?.upcomingMatchup || {};
  const rosterPlayers = appData?.roster?.players || [];
  const depthUnits = appData?.depthChart?.units || [];
  const practiceReport = appData?.health?.practiceReport || [];
  const irList = appData?.health?.irAndReserveTracker || [];
  const tw = appData?.seasonal?.tradeWarRoom || {};
  const completedTrades = tw.completed2026Moves || [];
  const topNeeds = tw.topNeeds || [];
  const realisticTargets = tw.realisticTargets || [];
  const pitfalls = tw.pitfallsToAvoid || [];
  const mcSim = appData?.seasonal?.playoffPicture?.baselineSimulation || {};
  const sfOdds = mcSim.sfOdds || {};
  const pickInventory = appData?.seasonal?.draftPrep2027?.pickInventory || [];
  const tradedPicksNote = appData?.seasonal?.draftPrep2027?.tradedPicksNote || '';
  const rawStream = appData?.news?.rawStream || [];

  const activeByGroup = {
    QB: [],
    'RB/FB': [],
    WR: [],
    TE: [],
    OL: [],
    'DL/EDGE': [],
    LB: [],
    DB: [],
    ST: []
  };

  for (const p of rosterPlayers) {
    if (p.rosterBucket !== 'active') continue;
    const tag = `${p.name} (${p.position}${p.jersey != null ? ` #${p.jersey}` : ''}${
      p.health?.status && p.health.status !== 'Active' ? `, ${p.health.status}` : ''
    })`;
    if (p.position === 'QB') activeByGroup.QB.push(tag);
    else if (['RB', 'FB'].includes(p.position)) activeByGroup['RB/FB'].push(tag);
    else if (p.position === 'WR') activeByGroup.WR.push(tag);
    else if (p.position === 'TE') activeByGroup.TE.push(tag);
    else if (['OT', 'T', 'G', 'C', 'OL', 'OG'].includes(p.position)) activeByGroup.OL.push(tag);
    else if (['DE', 'DT', 'DL', 'NT', 'EDGE'].includes(p.position)) activeByGroup['DL/EDGE'].push(tag);
    else if (['LB', 'ILB', 'MLB', 'OLB'].includes(p.position)) activeByGroup.LB.push(tag);
    else if (['CB', 'S', 'DB', 'FS', 'SS'].includes(p.position)) activeByGroup.DB.push(tag);
    else activeByGroup.ST.push(tag);
  }

  const activeRosterLines = Object.entries(activeByGroup)
    .filter(([, arr]) => arr.length > 0)
    .map(([grp, arr]) => `  - ${grp}: ${arr.join(', ')}`)
    .join('\n');

  const depthStarterSummary = depthUnits
    .slice(0, 2)
    .map(u => {
      const starters = (u.rows || [])
        .map(r => `${r.slotLabel || r.position}: ${r.projectedActiveChain?.[0]?.name || r.baselineChain?.[0]?.name || '—'}`)
        .join(', ');
      return `  - ${u.unitName}: ${starters}`;
    })
    .join('\n');

  const irNames = irList
    .map(
      p =>
        `${p.name} (${p.position} - ${p.injuryType}, ${p.status}${p.projectedReturnWeek ? ` • ${p.projectedReturnWeek}` : ''}${Number(p.playProbabilityPct) > 0 && p.playBadgeLabel ? ` • Activation/Play Odds: ${p.playBadgeLabel}` : ''})`
    )
    .join('; ');

  const snapDayCols = resolvePracticeDayColumnLabels(
    appData?.scheduleMatchup?.upcomingMatchup?.kickoffIso ||
      appData?.scheduleMatchup?.upcomingMatchup?.dateIso ||
      ''
  );
  const snapPracTag = snapDayCols.full.join('/');
  const injuryLines = practiceReport
    .slice(0, 16)
    .map(
      p =>
        `  - ${p.name} (${p.position}): ${p.gameStatus} [${p.injuryType}] • Practice (${snapPracTag}) ${p.wed}/${p.thu}/${p.fri} • Play Odds ${p.playBadgeLabel}`
    )
    .join('\n');

  const tradeLines = completedTrades
    .map(m => `  - ${m.player} (${m.position}, acquired from ${m.acquiredFrom}, ${m.timing}${m.costSummary || m.compensation ? ` for ${m.costSummary || m.compensation}` : ''}): ${m.analysis}`)
    .join('\n');

  const needLines = topNeeds
    .map(n => `  - [${n.urgency}] ${n.positionGroup || n.position}: ${n.epaContext || n.rationale}`)
    .join('\n');

  const targetLines = realisticTargets
    .slice(0, 8)
    .map(
      t =>
        `  - ${t.name} (${t.position}, ${t.currentTeam || t.archetype || ''}, Fit ${t.fitScore}/100): Cost ${t.projectedPickCost} | 2026 Buyer Cap ${t.acquiring2026CapHit || (t.prorated2026CapCharge != null ? `$${(t.prorated2026CapCharge / 1_000_000).toFixed(2)}M` : '—')} | 2027 Impact ${t.cap2027Impact || '—'} | ${t.fitBreakdown || t.schemeFit || ''}`
    )
    .join('\n');

  const pitfallLines = pitfalls
    .map(pf => `  - AVOID [${pf.trap || pf.category}]: ${pf.examples || pf.targetExample} — ${pf.whyAvoid || pf.reason}`)
    .join('\n');

  const pickLines = pickInventory
    .map(pk => `Rd ${pk.round}${pk.projectedOverall || pk.overall ? ` (#${pk.projectedOverall || pk.overall})` : ''} [${pk.origin}]`)
    .join(', ');

  const topNfcContenders = (mcSim.allTeamOdds || [])
    .slice(0, 5)
    .map(t => `${t.abbr} (${t.currentRecord || t.record || ''}: #1 Bye ${t.seed1ByePct}%, Div ${t.winDivisionPct}%, Playoffs ${t.makePlayoffsPct}%)`)
    .join(' | ');

  const latestWireLines = rawStream
    .slice(0, 8)
    .map(
      item =>
        `  - [${item.type?.toUpperCase() || 'NEWS'} • ${item.reporterName || item.outletName} • ${item.publishedAt}] ${item.title}`
    )
    .join('\n');

  const team = resolveTeamConfig(meta.teamAbbr || meta.teamSlug || getActiveTeamConfig());
  const coaches = getTeamCoaches(team, meta.coaches);
  const teamNickUp = String(team.nickname || '49ers').toUpperCase();
  const teamOdds = mcSim.teamOdds || mcSim.sfOdds || {};
  const departedPlayers = appData?.roster?.departedPlayers || [];
  const disallowed = getDisallowedFormerPlayers(rosterPlayers, { team, departedPlayers }).slice(0, 20).join(', ');
  const balancedLeagueBlock = buildBalancedLeagueComparisonBlock(appData, {
    compact: compactForDossier
  });
  const coachingStaffLine =
    team.abbr === 'SF'
      ? `COACHING STAFF: HC ${coaches.hc} | OC ${coaches.oc} | DC ${coaches.dc} (Wide-9 4-3 / Nickel 4-2-5 disguised split-safety)`
      : `COACHING STAFF: HC ${coaches.hc} | OC ${coaches.oc} | DC ${coaches.dc}${coaches.gm ? ` | GM ${coaches.gm}` : ''}`;

  const schedCtx = buildPromptScheduleAndRecordsLines(appData, team);
  const preGameNoiseWireRe = /\b(injury\s+report|inactive|active\s+for\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|ruled\s+out(?!\s+for\s+(?:the\s+)?(?:\d{4}\s+)?season)|questionable|doubtful|how\s+to\s+watch|tv\s+channel|keys\s+to\s+(?:victory|beat)|score\s+prediction|bold\s+prediction|game\s+preview|matchup\s+preview|betting\s+odds|point\s+spread)\b/i;
  const filteredWire = rawStream
    .filter(item => {
      if (!item) return false;
      if (Number.isFinite(schedCtx.latestCompKoMs) && item.publishedAt) {
        const pubMs = Date.parse(item.publishedAt);
        if (Number.isFinite(pubMs) && pubMs < schedCtx.latestCompKoMs - 10 * 60_000) {
          if (preGameNoiseWireRe.test(`${item.title || ''} ${item.summary || ''}`)) return false;
        }
      }
      return true;
    })
    .slice(0, 8);
  const filteredLatestWireLines = filteredWire
    .map(
      item =>
        `  - [${item.type?.toUpperCase() || 'NEWS'} • ${item.reporterName || item.outletName} • ${item.publishedAt}] ${item.title}`
    )
    .join('\n');

  const nextLine = schedCtx.nextGame
    ? `UPCOMING MATCHUP: Week ${schedCtx.nextGame.week || meta.currentWeek || ''} ${schedCtx.nextGame.homeAway === 'away' ? '@' : 'vs.'} ${schedCtx.nextGame.oppName} (${schedCtx.nextGame.oppRecord || '—'}) | Kickoff: ${schedCtx.nextGame.kickoffDisplay} | Venue: ${schedCtx.nextGame.venue || 'TBD'} | Spread: ${schedCtx.nextGame.spread || 'TBD'} | Total: ${schedCtx.nextGame.overUnder || 'TBD'}`
    : '';

  return [
    `LIVE TIMESTAMP: ${meta.updatedAt || new Date().toISOString()}`,
    coachingStaffLine,
    `SEASON & RECORD: ${meta.seasonYear || 2026} NFL Season • Week ${meta.currentWeek || ''} • ${team.nickname} Record: ${meta.teamRecord || '—'} (${meta.standingSummary || team.division}, Point Diff: ${meta.pointDifferential || ''})`,
    schedCtx.lastGameLine,
    schedCtx.recordsLine,
    `CALIBRATED 10,000-RUN PLAYOFF SIMULATION (EMPIRICAL-BAYES + EPA + SOS + NFL SEC. 16 TIEBREAKERS): ${team.abbr} Projected Wins: ${teamOdds.projectedWins ?? '—'} | Playoff Berth: ${teamOdds.makePlayoffsPct ?? '—'}% | Win ${team.division}: ${teamOdds.winDivisionPct ?? '—'}% | #1 Seed First-Round Bye: ${teamOdds.seed1ByePct ?? '—'}%${topNfcContenders ? `\n  ${team.conference} Race Context: ${topNfcContenders}` : ''}`,
    nextLine,
    balancedLeagueBlock,
    `SALARY CAP & MULTI-YEAR HORIZON (OVERTHECAP LIVE): ${seasonYr} Gross Cap Space: $${(cap26.teamCapSpace || 0).toLocaleString()} | ${seasonYr} Effective Space: $${(cap26.effectiveCapSpace || 0).toLocaleString()} | ${seasonYr} Dead Money: $${curDeadMoney.toLocaleString()} | ${nextYr} Projected Cap Space: $${(cap27.teamCapSpace || 0).toLocaleString()} (Article 13 rollover applies to ${seasonYr} → ${nextYr})`,
    pickLines
      ? `${nextYr} DRAFT PICK INVENTORY (${pickInventory.length} PICKS TOTAL): ${pickLines}${tradedPicksNote ? `\n  Traded Away Note: ${tradedPicksNote}` : ''}`
      : '',
    tradeLines
      ? `VERIFIED ${seasonYr} TRADES & ACQUISITIONS:\n${
          compactForDossier
            ? completedTrades
                .map(
                  m =>
                    `  - ${m.player} (${m.position}, from ${m.acquiredFrom}, ${m.timing}${
                      m.costSummary || m.compensation ? ` for ${m.costSummary || m.compensation}` : ''
                    })`
                )
                .join('\n')
            : tradeLines
        }`
      : '',
    !compactForDossier || includeTradeMatrix ? (needLines ? `TRADE WINDOW RANKED POSITIONAL NEEDS:\n${needLines}` : '') : '',
    !compactForDossier || includeTradeMatrix ? (targetLines ? `TRADE WINDOW VERIFIED TARGET CANDIDATES:\n${targetLines}` : '') : '',
    !compactForDossier || includeTradeMatrix ? (pitfallLines ? `TRADE WINDOW PITFALLS & TRAPS TO AVOID:\n${pitfallLines}` : '') : '',
    depthStarterSummary ? `PROJECTED STARTING LINEUP SNAPSHOT:\n${depthStarterSummary}` : '',
    activeRosterLines ? `AUTHORITATIVE LIVE ${teamNickUp} ACTIVE 53-MAN ROSTER (USE ONLY THESE PLAYERS FOR ACTIVE ROTATIONS):\n${activeRosterLines}` : '',
    irNames ? `${teamNickUp} INJURED RESERVE / OUT LIST: ${irNames}` : '',
    injuryLines ? `UP-TO-THE-MINUTE WEEK ${meta.currentWeek || ''} INJURY & PRACTICE REPORT:\n${injuryLines}` : '',
    !compactForDossier && filteredLatestWireLines ? `LATEST LIVE BEAT TWEETS & NEWS WIRE:\n${filteredLatestWireLines}` : '',
    disallowed ? `DO NOT CITE AS ACTIVE ${teamNickUp} (RETIRED / DEPARTED): ${disallowed}` : ''
  ]
    .filter(Boolean)
    .join('\n\n');
}

function formatCompactM(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '—';
  return `${n < 0 ? '-' : ''}$${(Math.abs(n) / 1e6).toFixed(2)}M`;
}

function normalizeSearchName(raw = '') {
  return String(raw || '')
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/\b(jr\.?|sr\.?|ii|iii|iv|v)\b/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findMentionedPlayersInList(players = [], question = '') {
  const qNorm = normalizeSearchName(question);
  if (!qNorm || !Array.isArray(players) || players.length === 0) return [];
  const matched = [];
  const seen = new Set();
  for (const p of players) {
    const full = normalizeSearchName(p?.name);
    if (!full || seen.has(full)) continue;
    const parts = full.split(' ');
    const last = parts[parts.length - 1] || '';
    const fullRe = new RegExp(`\\b${full.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    const lastRe =
      last.length >= 4 && !/^(rest|full|line|pass|rush|play|week|game|year|deal|team|west|east|high|good|best|back|long|hall|bell|ward|king|cook|ford|hill|rice|wood|moss|love|brown|white|green|black|young|smith|jones|allen|adams|davis|clark|lewis|moore|scott|henry|wilson|taylor|thomas|walker|harris|martin|miller|wright|carter|parker|turner|cooper|brooks|kelly|price|reed|gray|ross|cole|hunt|hart|williams|johnson|jackson|robinson|morris|jordan|chase|evans|campbell|mitchell|simmons|graham|weeks|stout|burns|fields|hurts|swift)$/i.test(last)
        ? new RegExp(`\\b${last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i')
        : null;
    if (fullRe.test(qNorm) || (lastRe && lastRe.test(qNorm))) {
      seen.add(full);
      matched.push(p);
    }
  }
  return matched;
}

function formatSingleCapContractRow(cp, seasonYr = '2026', nextYr = '2027') {
  const byYr = cp?.contractsByYear || {};
  const y1 = byYr[seasonYr] || byYr['2026'] || null;
  const y2 = byYr[nextYr] || byYr['2027'] || null;
  const y3 = byYr[String(Number(nextYr) + 1)] || byYr['2028'] || null;
  const yrParts = [];
  if (y1) {
    yrParts.push(
      `${seasonYr}: Cap ${formatCompactM(y1.capNumber)} (Base ${formatCompactM(y1.baseSalary)}, Prorated ${formatCompactM(y1.proratedBonus)}${y1.isVoidYear ? ', Void' : ''})`
    );
  }
  if (y2) {
    const tx = y2.transactions || {};
    const txParts = [];
    if (tx.restructure?.capSavings > 0) txParts.push(`Restr saves ${formatCompactM(tx.restructure.capSavings)}`);
    if (tx.extension?.capSavings > 0) txParts.push(`Ext saves ${formatCompactM(tx.extension.capSavings)}`);
    if (tx.cut) txParts.push(`Pre-6/1 Cut: Dead ${formatCompactM(tx.cut.deadMoney)} / Save ${formatCompactM(tx.cut.capSavings)}`);
    if (tx.june_1_cut) txParts.push(`Post-6/1 Cut: Dead ${formatCompactM(tx.june_1_cut.deadMoney)} / Save ${formatCompactM(tx.june_1_cut.capSavings)}`);
    if (tx.june_1_trade) txParts.push(`Post-6/1 Trade: Dead ${formatCompactM(tx.june_1_trade.deadMoney)} / Save ${formatCompactM(tx.june_1_trade.capSavings)}`);
    yrParts.push(
      `${nextYr}: Cap ${formatCompactM(y2.capNumber)} (Base ${formatCompactM(y2.baseSalary)}, Prorated ${formatCompactM(y2.proratedBonus)}, Gtd ${formatCompactM(y2.guaranteedSalary)}${y2.isVoidYear ? ', Void' : ''})${txParts.length ? ` [${txParts.join(' | ')}]` : ''}`
    );
  }
  if (y3 && (y3.capNumber > 0 || y3.proratedBonus > 0)) {
    yrParts.push(`${Number(nextYr) + 1}: Cap ${formatCompactM(y3.capNumber)}${y3.isVoidYear ? ' (Void)' : ''}`);
  }
  if (yrParts.length === 0) return '';
  return `  - ${cp.name} (${cp.position || '?'}): ${yrParts.join(' ; ')}`;
}

function buildPlayerCapLedgerBlock(capData = null, question = '', seasonYr = '2026', nextYr = '2027', maxExtra = 4) {
  const capPlayers = Array.isArray(capData?.players) ? capData.players : [];
  if (capPlayers.length === 0) return '';
  const mentioned = findMentionedPlayersInList(capPlayers, question);
  const picked = [];
  const seen = new Set();
  for (const p of mentioned) {
    const k = normalizeSearchName(p.name);
    if (!seen.has(k)) {
      seen.add(k);
      picked.push(p);
    }
  }
  const topByNextYr = [...capPlayers]
    .sort((a, b) => Number(b?.contractsByYear?.[nextYr]?.capNumber || b?.contractsByYear?.[seasonYr]?.capNumber || 0) - Number(a?.contractsByYear?.[nextYr]?.capNumber || a?.contractsByYear?.[seasonYr]?.capNumber || 0))
    .slice(0, maxExtra + 2);
  for (const p of topByNextYr) {
    if (picked.length >= Math.max(mentioned.length + 2, maxExtra + 1)) break;
    const k = normalizeSearchName(p.name);
    if (!seen.has(k)) {
      seen.add(k);
      picked.push(p);
    }
  }
  const rows = picked.slice(0, 7).map(cp => formatSingleCapContractRow(cp, seasonYr, nextYr)).filter(Boolean);
  return rows.length > 0 ? `VERIFIED OTC PLAYER CONTRACTS & ${nextYr} CAP LEVERS:\n${rows.join('\n')}` : '';
}

function buildWeeklyPracticeHistoryBlock(players = [], question = '', teamAbbr = 'SF', maxPlayers = 8) {
  if (!Array.isArray(players) || players.length === 0) return '';
  const mentioned = findMentionedPlayersInList(players, question);
  const scored = [];
  for (const p of players) {
    const hist = Array.isArray(p?.health?.weeklyHistory2026) ? p.health.weeklyHistory2026 : [];
    if (hist.length === 0) continue;
    const isPureRestLabel = s =>
      /^(?:not\s+injury\s+related|nir\s*[-–]?\s*rest|vet(?:eran)?\s*rest|rest(?:ing\s+player)?|load\s+management)$/i.test(
        String(s || '').trim()
      );
    const restRows = hist.filter(h => isPureRestLabel(h?.injury));
    const isMentioned = mentioned.some(m => m.name === p.name);
    const isVetOrKey = Number(p.age || 0) >= 29 || Number(p.primarySnapPct || 0) >= 55;
    if (!isMentioned && restRows.length === 0 && !isVetOrKey) continue;
    const score = (isMentioned ? 100 : 0) + restRows.length * 12 + (isVetOrKey ? 5 : 0) + hist.length;
    scored.push({ p, hist, restRows, score });
  }
  if (scored.length === 0) return '';
  scored.sort((a, b) => b.score - a.score);
  const rows = scored.slice(0, maxPlayers).map(({ p, hist, restRows }) => {
    const abbrStatus = s => (/did not participate/i.test(s) ? 'DNP' : /limited/i.test(s) ? 'LP' : /full/i.test(s) ? 'FP' : s || '—');
    const recent = hist
      .slice(-5)
      .map(h => `Wk${h.week}:${/^(?:not\s+injury\s+related|nir\s*[-–]?\s*rest|vet(?:eran)?\s*rest|rest(?:ing\s+player)?)$/i.test(String(h.injury || '').trim()) ? 'VetRest' : h.injury || 'Inj'}(${abbrStatus(h.practiceStatus)})`)
      .join(', ');
    const arch = p?.health?.archetypeNote ? ` | ${String(p.health.archetypeNote).slice(0, 100)}` : '';
    return `  - ${p.name} (${p.position}, age ${p.age || '?'}, ${p.rosterBucket || 'active'}, ${restRows.length} VetRest wks): ${recent}${arch}`;
  });
  return `${teamAbbr} 2026 WEEKLY PRACTICE & VET-REST LOG:\n${rows.join('\n')}`;
}

function buildDraftPrepContextBlock(draftPrep = null, isDeep = false) {
  if (!draftPrep || typeof draftPrep !== 'object') return '';
  const parts = [];
  const needs = Array.isArray(draftPrep.topNeeds2027) ? draftPrep.topNeeds2027.slice(0, 5) : [];
  if (needs.length > 0) {
    parts.push(
      `TOP 2027 ROSTER NEEDS:\n` +
        needs.map(n => `  ${n.rank}. ${n.pos}: ${String(n.horizon || '').slice(0, 140)}`).join('\n')
    );
  }
  const mocks = Array.isArray(draftPrep.consensusMockTargets) ? draftPrep.consensusMockTargets.slice(0, 4) : [];
  if (mocks.length > 0) {
    parts.push(
      `CONSENSUS ROUND 1 MOCK TARGETS:\n` +
        mocks
          .map(
            m =>
              `  - ${m.name} (${m.pos}, ${m.school}): ${m.mockFrequencyToSfPct || 0}% mock share | Fit ${m.shanahanLynchFitScore || '—'}/100 | ${String(m.archetypeTraits || '').slice(0, 110)}`
          )
          .join('\n')
    );
  }
  const rd1 = (draftPrep.pickInventory || []).find(pk => Number(pk.round) === 1);
  const slot = Number(rd1?.projectedOverall || 20);
  const board = Array.isArray(draftPrep.consensusBigBoard) ? draftPrep.consensusBigBoard : [];
  if (board.length > 0) {
    const windowLow = Math.max(1, slot - 10);
    const windowHigh = slot + 12;
    const rangeProspects = board
      .filter(b => Number(b.consensusRank) >= windowLow && Number(b.consensusRank) <= windowHigh)
      .slice(0, isDeep ? 10 : 7);
    if (rangeProspects.length > 0) {
      parts.push(
        `2027 CONSENSUS BIG BOARD NEAR PICK #${slot} (Ranks ${windowLow}–${windowHigh}):\n` +
          rangeProspects
            .map(
              b =>
                `  - #${b.consensusRank} ${b.name} (${b.pos}, ${b.school}): Buzz #${b.boards?.buzz?.rank ?? '—'} / PFF #${b.boards?.pff?.rank ?? '—'} | ${String(b.collegeStats || '').slice(0, 65)}`
            )
            .join('\n')
      );
    }
  }
  return parts.join('\n');
}

function buildCrossTeam32StatsComparisonBlock(appData = {}, teamAbbrs = []) {
  const flat = appData?.scheduleMatchup?.teamStats?.flatByKey;
  if (!flat || typeof flat !== 'object' || !Array.isArray(teamAbbrs) || teamAbbrs.length < 2) return '';
  const metrics = [
    ['overall_offense_composite', 'Off'],
    ['off_pts_game', 'PPG'],
    ['passing_epa_game', 'PassEPA'],
    ['rushing_epa_game', 'RushEPA'],
    ['off_red_zone_td_pct', 'OffRZ%'],
    ['overall_defense_composite', 'Def'],
    ['def_pts_allowed_game', 'PAPG'],
    ['def_pass_epa_allowed_game', 'PassDefEPA'],
    ['def_rush_epa_allowed_game', 'RushDefEPA'],
    ['def_sack_rate', 'SackRate'],
    ['def_red_zone_td_pct_allowed', 'DefRZ%'],
    ['margin_turnover_diff', 'TO_Diff'],
    ['overall_st_composite', 'ST']
  ];
  const uniqueAbbrs = Array.from(new Set(teamAbbrs.filter(Boolean))).slice(0, 4);
  const rows = [];
  for (const ab of uniqueAbbrs) {
    const items = [];
    for (const [k, shortLbl] of metrics) {
      const lb = flat[k]?.leaderboard;
      if (!Array.isArray(lb)) continue;
      const entry = lb.find(r => String(r.team || '').toUpperCase() === ab);
      if (entry) {
        items.push(`${shortLbl} #${entry.rank}(${entry.disp})`);
      }
    }
    if (items.length > 0) {
      rows.push(`  - ${ab}: ${items.join(' | ')}`);
    }
  }
  return rows.length >= 2
    ? `32-TEAM VERIFIED 2026 STAT COMPARISON (nflverse/ESPN, #1=best):\n${rows.join('\n')}`
    : '';
}

function buildExternalTeamsPreconditionedBlock(
  externalTeamBundles = [],
  { question = '', qIntent = {}, seasonYr = '2026', nextYr = '2027', isDeep = false } = {}
) {
  if (!Array.isArray(externalTeamBundles) || externalTeamBundles.length === 0) return '';
  const qWords = String(question || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(w => w.length >= 4 && !/^(that|this|with|from|what|when|were|have|they|them|their|about|other|teams|around|league|does|into|more|than|some|also|next|year|week|will|should|could|would)$/.test(w));

  const sections = [];
  for (const b of externalTeamBundles.slice(0, 3)) {
    const t = b?.team;
    if (!t) continue;
    const meta = b.meta || {};
    const c = meta.coaches || {};
    const coachStr = [c.hc ? `HC ${c.hc}` : '', c.oc ? `OC ${c.oc}` : '', c.dc ? `DC ${c.dc}` : '', c.gm ? `GM ${c.gm}` : '']
      .filter(Boolean)
      .join(', ');
    const teamLines = [
      `[${t.abbr} — ${t.fullName}] Record: ${meta.teamRecord || '—'} (${meta.standingSummary || ''}${meta.pointDifferential ? `, PtDiff ${meta.pointDifferential}` : ''})${coachStr ? ` | Staff: ${coachStr}` : ''}`
    ];

    // Mentioned external players from that team's 2026 roster
    const extPlayers = Array.isArray(b.roster?.players) ? b.roster.players : [];
    const mentionedExt = findMentionedPlayersInList(extPlayers, question);
    if (mentionedExt.length > 0) {
      const pLines = mentionedExt.slice(0, 6).map(p => {
        const h = p.health || {};
        const hist = Array.isArray(h.weeklyHistory2026) ? h.weeklyHistory2026 : [];
        const isPureVetRest = s =>
          /^(?:not\s+injury\s+related|nir\s*[-–]?\s*rest|vet(?:eran)?\s*rest|rest(?:ing\s+player)?|load\s+management)$/i.test(
            String(s || '').trim()
          );
        const restWks = hist.filter(x => isPureVetRest(x?.injury));
        const stat = p.stats2026?.passing?.attempts
          ? `${p.stats2026.passing.yards} pass yds, ${p.stats2026.passing.tds} TD/${p.stats2026.passing.ints} INT`
          : p.stats2026?.receiving?.targets
            ? `${p.stats2026.receiving.receptions} rec, ${p.stats2026.receiving.yards} yds, ${p.stats2026.receiving.tds} TD`
            : p.stats2026?.rushing?.carries
              ? `${p.stats2026.rushing.carries} car, ${p.stats2026.rushing.yards} yds, ${p.stats2026.rushing.tds} TD`
              : p.stats2026?.defense?.totalTackles || p.stats2026?.defense?.sacks
                ? `${p.stats2026.defense.totalTackles || 0} tkl, ${p.stats2026.defense.sacks || 0} sacks, ${p.stats2026.defense.qbHits || 0} QBH`
                : '';
        const histNote =
          qIntent.isHealth && hist.length > 0
            ? ` | 2026 Log (${restWks.length} VetRest wks): ${hist
                .slice(-4)
                .map(x => `Wk${x.week}:${isPureVetRest(x.injury) ? 'VetRest' : x.injury || 'Inj'}(${/did not/i.test(x.practiceStatus || '') ? 'DNP' : /limited/i.test(x.practiceStatus || '') ? 'LP' : 'FP'})`)
                .join(', ')}`
            : '';
        return `    * ${p.name} (${p.position}, age ${p.age || '?'}, ${p.rosterBucket || 'active'}, ${p.primarySnapPct || 0}% snaps): ${h.playBadgeLabel || h.status || 'Active'}${h.injuryType ? ` [${h.injuryType}]` : ''}${stat ? ` | ${stat}` : ''}${histNote}`;
      });
      teamLines.push(`  Mentioned ${t.abbr} Players (Verified 2026 Roster):\n${pLines.join('\n')}`);
    } else if (qIntent.isHealth && extPlayers.length > 0) {
      // Include top veteran rest/practice logs if this is a health/practice query
      const vetLog = buildWeeklyPracticeHistoryBlock(extPlayers, question, t.abbr, 4);
      if (vetLog) teamLines.push(`  ${vetLog.replace(/\n/g, '\n  ')}`);
    }

    // Current-week Injury Report & IR
    const pr = Array.isArray(b.health?.practiceReport) ? b.health.practiceReport : [];
    const ir = Array.isArray(b.health?.irAndReserveTracker) ? b.health.irAndReserveTracker : [];
    if (pr.length > 0 && (qIntent.isHealth || qIntent.isMatchup || qIntent.isRosterOrFilm || isDeep)) {
      const extDayCols = resolvePracticeDayColumnLabels(
        b.scheduleMatchup?.upcomingMatchup?.kickoffIso || b.scheduleMatchup?.upcomingMatchup?.dateIso || ''
      );
      teamLines.push(
        `  ${t.abbr} Injury Report (${extDayCols.full.join('/')}): ${pr
          .slice(0, isDeep ? 10 : 7)
          .map(p => `${p.name}(${p.position}: ${p.gameStatus || 'Active'}, ${p.injuryType || '—'}, ${p.wed || '-'}/${p.thu || '-'}/${p.fri || '-'})`)
          .join('; ')}`
      );
    }
    if (ir.length > 0 && (qIntent.isHealth || qIntent.isMatchup)) {
      teamLines.push(
        `  ${t.abbr} IR: ${ir
          .slice(0, 6)
          .map(p => `${p.name}(${p.position}, ${p.injuryType || 'IR'})`)
          .join('; ')}`
      );
    }

    // External Cap context (when cap/trade relevant)
    if (b.cap && (qIntent.isCapOrContract || qIntent.isTrade)) {
      const c26 = b.cap.years?.[seasonYr] || b.cap.years?.['2026'] || {};
      const c27 = b.cap.years?.[nextYr] || b.cap.years?.['2027'] || {};
      teamLines.push(
        `  ${t.abbr} Cap (OTC): ${seasonYr} Space ${formatCompactM(c26.teamCapSpace)} | ${nextYr} Proj ${formatCompactM(c27.teamCapSpace)}`
      );
      const extCapRows = buildPlayerCapLedgerBlock(b.cap, question, seasonYr, nextYr, 2);
      if (extCapRows) teamLines.push(`  ${extCapRows.replace(/\n/g, '\n  ')}`);
    }

    // Relevant external beat wire (scored by question keyword overlap)
    const rawNews = Array.isArray(b.news?.rawStream) ? b.news.rawStream : [];
    if (rawNews.length > 0 && (qIntent.isRecencyOrBreaking || qIntent.isHealth || qIntent.isTrade || isDeep)) {
      const matchedNews = rawNews
        .map(item => {
          const txt = `${item.title || ''} ${item.headline || ''} ${item.summary || ''} ${item.text || ''}`.toLowerCase();
          let hits = 0;
          for (const w of qWords) {
            if (txt.includes(w)) hits++;
          }
          return { item, hits };
        })
        .filter(x => x.hits > 0)
        .sort((a, b2) => b2.hits - a.hits)
        .slice(0, isDeep ? 3 : 2);
      if (matchedNews.length > 0) {
        teamLines.push(
          `  ${t.abbr} Recent Beat Wire:\n` +
            matchedNews
              .map(
                ({ item }) =>
                  `    - [${item.author || item.outletName || item.outlet || t.abbr}]: ${String(item.title || item.headline || item.text || '').slice(0, 150)}`
              )
              .join('\n')
        );
      }
    }

    sections.push(teamLines.join('\n'));
  }

  return sections.length > 0
    ? `VERIFIED EXTERNAL NFL TEAM CONTEXT (32-TEAM LIVE SITE DATA):\n${sections.join('\n\n')}`
    : '';
}

/**
 * Builds a single, deduplicated, intent-routed live context payload for interactive On-Demand AI Analysis
 * across all 32 NFL teams:
 * - Injects exact deterministic 2026 schedules, conference standings, and NFL Section 16 tiebreaker audits
 *   whenever a question involves playoffs, tiebreakers, seeding, schedules, or another NFL team.
 * - Preconditions exact OverTheCap 2026–2028 contract/transaction levers, 2026 weekly practice & vet-rest
 *   history, 2027 Draft needs/Big Board, 32-team verified stat comparisons, and cross-team live site bundles.
 * - Surgically omits irrelevant roster/IR/cap/matchup noise so both TTFT/latency and reasoning accuracy
 *   beat general-purpose web chat apps.
 */
export function buildDeduplicatedAnalysisContext({
  appData = {},
  dossier = null,
  question = '',
  includeTradeMatrix = false,
  mode = 'fast',
  externalTeamBundles = []
} = {}) {
  const meta = appData?.meta || {};
  const team = resolveTeamConfig(meta.teamAbbr || meta.teamSlug || getActiveTeamConfig());
  const isDeep = String(mode || 'fast').toLowerCase() === 'deep';
  const resolvedQuestion = String(question || dossier?.query || dossier?.intent?.rawQuery || '').trim();
  const qIntent = classifyAnalysisQuestionIntent(resolvedQuestion, appData);
  const hasExplicitDossierFocus = Boolean(
    dossier?.intent?.explicitlyNamedPlayers?.length || dossier?.intent?.matchedGroups?.length
  );
  const isPurePlayoffMath = qIntent.isPurePlayoffOrScheduleMath && !hasExplicitDossierFocus;
  const isPureHistoricalOrTrivia =
    Boolean(qIntent.isHistoricalOrTrivia) &&
    !qIntent.isPlayoffOrTiebreaker &&
    !qIntent.isSchedule &&
    !qIntent.isCapOrContract &&
    !qIntent.isTrade &&
    !qIntent.isDraft &&
    !qIntent.isHealth &&
    !qIntent.isMatchup &&
    !qIntent.isRosterOrFilm &&
    !hasExplicitDossierFocus;
  const isFocusedCapOrDraft =
    (qIntent.isCapOrContract || qIntent.isDraft) &&
    !qIntent.isMatchup &&
    !qIntent.isHealth &&
    !qIntent.isRosterOrFilm;

  const needPlayoffScheduleBlock =
    qIntent.isPlayoffOrTiebreaker ||
    qIntent.isSchedule ||
    (qIntent.nonUpcomingExternalTeams.length > 0 && !qIntent.isHealth && !qIntent.isCapOrContract && !qIntent.isDraft && !isPureHistoricalOrTrivia);
  const needMatchupStatsBlock =
    !isPurePlayoffMath &&
    !isPureHistoricalOrTrivia &&
    !isFocusedCapOrDraft &&
    (qIntent.isMatchup ||
      qIntent.isRosterOrFilm ||
      (!qIntent.isCapOrContract && !qIntent.isDraft && !qIntent.isTrade && !qIntent.isHealth));
  const needCapPicksBlock =
    qIntent.isCapOrContract ||
    qIntent.isTrade ||
    qIntent.isDraft ||
    includeTradeMatrix;
  const needRosterHealthBlock =
    !isPurePlayoffMath &&
    !isPureHistoricalOrTrivia &&
    !isFocusedCapOrDraft &&
    (qIntent.isRosterOrFilm ||
      qIntent.isHealth ||
      qIntent.isMatchup ||
      qIntent.isTrade ||
      hasExplicitDossierFocus ||
      !qIntent.isPlayoffOrTiebreaker);

  const seasonYr = String(meta.seasonYear || 2026);
  const nextYr = String(Number(seasonYr) + 1);
  const cap26 = appData?.cap?.years?.[seasonYr] || appData?.cap?.years?.['2026'] || {};
  const cap27 = appData?.cap?.years?.[nextYr] || appData?.cap?.years?.['2027'] || {};
  const curDeadMoney = Number(cap26.deadMoneyTotal ?? cap26.deadMoney ?? 0);
  const rosterPlayers = appData?.roster?.players || [];
  const practiceReport = appData?.health?.practiceReport || [];
  const irList = appData?.health?.irAndReserveTracker || [];
  const tw = appData?.seasonal?.tradeWarRoom || {};
  const mcSim = appData?.seasonal?.playoffPicture?.baselineSimulation || {};
  const teamOdds = mcSim.teamOdds || mcSim.sfOdds || {};
  const pickInventory = appData?.seasonal?.draftPrep2027?.pickInventory || [];
  const tradedPicksNote = appData?.seasonal?.draftPrep2027?.tradedPicksNote || '';

  const schedCtxDedup = buildPromptScheduleAndRecordsLines(appData, team, qIntent.mentionedTeams);
  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  });
  const lines = [
    `TODAY'S DATE: ${todayLabel} | SNAPSHOT SYNC: ${meta.updatedAt || new Date().toISOString()} | ${seasonYr} Week ${meta.currentWeek || ''} | ${team.fullName} (${meta.teamRecord || '—'}, ${meta.standingSummary || team.division}${meta.pointDifferential ? `, PtDiff ${meta.pointDifferential}` : ''})`,
    schedCtxDedup.lastGameLine,
    schedCtxDedup.recordsLine,
    schedCtxDedup.nextGame
      ? `NEXT GAME: Wk ${schedCtxDedup.nextGame.week || meta.currentWeek || ''} ${schedCtxDedup.nextGame.homeAway === 'away' ? '@' : 'vs.'} ${schedCtxDedup.nextGame.oppName} (${schedCtxDedup.nextGame.oppRecord || '—'}) | ${schedCtxDedup.nextGame.kickoffDisplay || 'TBD'} | Spread: ${schedCtxDedup.nextGame.spread || 'TBD'} | O/U: ${schedCtxDedup.nextGame.overUnder || 'TBD'}`
      : '',
    `PLAYOFF ODDS: Proj Wins ${teamOdds.projectedWins ?? '—'} | Playoffs ${teamOdds.makePlayoffsPct ?? '—'}% | Div ${teamOdds.winDivisionPct ?? '—'}% | #1 Bye ${teamOdds.seed1ByePct ?? '—'}%`
  ].filter(Boolean);

  // Deterministic 2026 Schedule, Conference Standings & Official NFL Section 16 Tiebreaker Audit
  if (needPlayoffScheduleBlock) {
    const playoffScheduleBlock = buildAuthoritativePlayoffAndScheduleContext(
      appData,
      resolvedQuestion,
      { mentionedTeamAbbrs: qIntent.mentionedTeams }
    );
    if (playoffScheduleBlock) {
      lines.push(playoffScheduleBlock);
    }
  }

  // Zero-latency 32-team comparative stats block whenever external NFL clubs are compared/mentioned
  if (!isPurePlayoffMath && qIntent.externalTeams.length > 0 && !qIntent.isCapOrContract && !qIntent.isDraft) {
    const compStats = buildCrossTeam32StatsComparisonBlock(appData, [team.abbr, ...qIntent.externalTeams]);
    if (compStats) lines.push(compStats);
  }

  if (needMatchupStatsBlock) {
    const balancedBlock =
      dossier?.balancedLeagueBlock || buildBalancedLeagueComparisonBlock(appData, { compact: !isDeep });
    if (balancedBlock) lines.push(balancedBlock);
  }

  const fmtDollars = v => (v == null ? 'Min' : `${v < 0 ? '-' : ''}$${(Math.abs(v) / 1e6).toFixed(2)}M`);
  if (needCapPicksBlock) {
    const pickLines = pickInventory
      .map(pk => `Rd${pk.round}${pk.projectedOverall || pk.overall ? `(#${pk.projectedOverall || pk.overall})` : ''}[${pk.origin}]`)
      .join(', ');
    lines.push(
      `CAP & PICKS (OTC): ${seasonYr} Space $${(cap26.teamCapSpace || 0).toLocaleString()} (Eff $${(cap26.effectiveCapSpace || 0).toLocaleString()}, Dead $${curDeadMoney.toLocaleString()}) | ${nextYr} Proj $${(cap27.teamCapSpace || 0).toLocaleString()} | ${nextYr} Picks (${pickInventory.length}): ${pickLines || 'See ledger'}${tradedPicksNote ? ` (${tradedPicksNote})` : ''}`
    );
    if (qIntent.isCapOrContract || qIntent.isTrade) {
      const capLedger = buildPlayerCapLedgerBlock(appData?.cap, resolvedQuestion, seasonYr, nextYr, isDeep ? 5 : 4);
      if (capLedger) lines.push(capLedger);
    }
    if (qIntent.isDraft) {
      const draftBlock = buildDraftPrepContextBlock(appData?.seasonal?.draftPrep2027, isDeep);
      if (draftBlock) lines.push(draftBlock);
    }
  }

  // Active-team 2026 weekly practice & vet-rest history when health/practice/workload is asked
  if (qIntent.isHealth) {
    const practiceHistoryBlock = buildWeeklyPracticeHistoryBlock(
      rosterPlayers,
      resolvedQuestion,
      team.abbr,
      isDeep ? 8 : 6
    );
    if (practiceHistoryBlock) lines.push(practiceHistoryBlock);
  }

  // Preconditioned cross-team live site bundles (all 32 NFL clubs)
  if (Array.isArray(externalTeamBundles) && externalTeamBundles.length > 0 && !isPurePlayoffMath) {
    const extBlock = buildExternalTeamsPreconditionedBlock(externalTeamBundles, {
      question: resolvedQuestion,
      qIntent,
      seasonYr,
      nextYr,
      isDeep
    });
    if (extBlock) lines.push(extBlock);
  }

  if (needRosterHealthBlock) {
    // Focused player dossiers (from topic intent) — emitted ONCE
    if (dossier) {
      const healthy = (dossier.activeHealthy || []).slice(0, isDeep ? 10 : 7);
      if (healthy.length > 0) {
        lines.push(
          `TOPIC FOCUS PLAYERS — ACTIVE (${healthy.length}):\n` +
            healthy
              .map(
                d =>
                  `  - ${d.name} (${d.position} #${d.jersey ?? '—'}): ${d.snapPct}% snaps | ${d.healthStatus}${d.playBadge ? ` (${d.playBadge})` : ''} | ${d.statLine || 'Rotational'} | ${seasonYr} Cap ${fmtDollars(d.cap2026)}${d.cap2027 != null ? ` / ${nextYr} ${fmtDollars(d.cap2027)}` : ''}${d.beatNote ? ` | ${d.beatNote.slice(0, 140)}` : ''}`
              )
              .join('\n')
        );
      }
      const sidelined = dossier.activeSidelined || [];
      if (sidelined.length > 0) {
        lines.push(
          `TOPIC FOCUS — OUT/DOUBTFUL (${sidelined.length}):\n` +
            sidelined
              .map(d => `  - ${d.name} (${d.position}): ${d.healthStatus} (${d.injuryType || 'Injury'})${d.statLine ? ` | ${d.statLine}` : ''}${d.beatNote ? ` | ${d.beatNote.slice(0, 120)}` : ''}`)
              .join('\n')
        );
      }
      const irFocus = dossier.irReserve || [];
      if (irFocus.length > 0) {
        lines.push(
          `TOPIC FOCUS — IR/RESERVE (${irFocus.length}): ` +
            irFocus.map(d => `${d.name} (${d.position}, ${d.healthStatus}${d.injuryType ? `: ${d.injuryType}` : ''})`).join('; ')
        );
      }
      const psFocus = dossier.practiceSquad || [];
      if (psFocus.length > 0) {
        lines.push(`TOPIC FOCUS — PS DEPTH: ${psFocus.map(d => `${d.name} (${d.position})`).join(', ')}`);
      }
    }

    // Compact active 53-man name index — omit on pure historical/practice-philosophy questions to save ~1,200 chars of noise
    const skipFull53Index = qIntent.isHealth && qIntent.isHistoricalOrLeagueWide && !qIntent.isRosterOrFilm;
    if (!skipFull53Index) {
      const activeByGrp = { QB: [], RB: [], WR: [], TE: [], OL: [], DL: [], LB: [], DB: [], ST: [] };
      for (const p of rosterPlayers) {
        if (p.rosterBucket !== 'active') continue;
        const tag = p.health?.status && p.health.status !== 'Active' ? `${p.name} [${p.health.status}]` : p.name;
        if (p.position === 'QB') activeByGrp.QB.push(tag);
        else if (['RB', 'FB'].includes(p.position)) activeByGrp.RB.push(tag);
        else if (p.position === 'WR') activeByGrp.WR.push(tag);
        else if (p.position === 'TE') activeByGrp.TE.push(tag);
        else if (['OT', 'T', 'G', 'C', 'OL', 'OG'].includes(p.position)) activeByGrp.OL.push(tag);
        else if (['DE', 'DT', 'DL', 'NT', 'EDGE'].includes(p.position)) activeByGrp.DL.push(tag);
        else if (['LB', 'ILB', 'MLB', 'OLB'].includes(p.position)) activeByGrp.LB.push(tag);
        else if (['CB', 'S', 'DB', 'FS', 'SS'].includes(p.position)) activeByGrp.DB.push(tag);
        else activeByGrp.ST.push(tag);
      }
      const activeIndex = Object.entries(activeByGrp)
        .filter(([, arr]) => arr.length > 0)
        .map(([g, arr]) => `${g}: ${arr.join(', ')}`)
        .join(' | ');
      if (activeIndex) lines.push(`ACTIVE 53-MAN ROSTER INDEX: ${activeIndex}`);
    }

    // Compact IR & Injury Report — emitted ONCE
    if (irList.length > 0) {
      lines.push(
        `IR/RESERVE LIST: ${irList
          .slice(0, 12)
          .map(p => `${p.name} (${p.position}, ${p.injuryType || p.status}${p.projectedReturnWeek ? ` • ${p.projectedReturnWeek}` : ''})`)
          .join('; ')}`
      );
    }
    if (practiceReport.length > 0) {
      const dedupDayCols = resolvePracticeDayColumnLabels(
        appData?.scheduleMatchup?.upcomingMatchup?.kickoffIso ||
          appData?.scheduleMatchup?.upcomingMatchup?.dateIso ||
          ''
      );
      lines.push(
        `WK ${meta.currentWeek || ''} INJURY REPORT (${dedupDayCols.full.join('/')}): ${practiceReport
          .slice(0, isDeep ? 12 : 9)
          .map(p => `${p.name} (${p.position}: ${p.gameStatus}, ${p.injuryType}, ${p.wed}/${p.thu}/${p.fri}, ${p.playBadgeLabel})`)
          .join('; ')}`
      );
    }
  }

  // Completed trades (compact) + trade matrix only when trade/cap/draft-relevant
  const completedTrades = tw.completed2026Moves || [];
  if (completedTrades.length > 0 && (needCapPicksBlock || qIntent.isRosterOrFilm || qIntent.isMatchup)) {
    lines.push(
      `VERIFIED ${seasonYr} TRADES: ${completedTrades
        .map(m => `${m.player} (${m.position}, from ${m.acquiredFrom}${m.costSummary || m.compensation ? ` for ${m.costSummary || m.compensation}` : ''})`)
        .join('; ')}`
    );
  }
  if (includeTradeMatrix) {
    const needs = (tw.topNeeds || []).slice(0, 5);
    if (needs.length > 0) {
      lines.push(`TRADE NEEDS: ${needs.map(n => `[${n.urgency}] ${n.positionGroup || n.position}: ${n.epaContext || n.rationale}`).join(' | ')}`);
    }
    const targets = (dossier?.relevantTradeTargets?.length ? dossier.relevantTradeTargets : tw.realisticTargets || []).slice(0, 6);
    if (targets.length > 0) {
      lines.push(
        `VERIFIED TRADE TARGETS:\n` +
          targets
            .map(
              t =>
                `  - ${t.name} (${t.position}, ${t.currentTeam || ''}, Fit ${t.fitScore}/100): Cost ${t.projectedPickCost} | 2026 Cap ${t.acquiring2026CapHit || fmtDollars(t.prorated2026CapCharge)} | ${t.fitBreakdown || t.schemeFit || ''}`
            )
            .join('\n')
      );
    }
  }

  // Top relevant beat wire items — skip unrelated beat noise on pure playoff/schedule math questions;
  // on pure historical/uniform trivia questions, inject ONLY wire headlines that explicitly match query keywords!
  if (!isPurePlayoffMath && !isPureHistoricalOrTrivia) {
    const wireItems = (dossier?.matchedNews || []).slice(0, isDeep ? 6 : 4);
    if (wireItems.length > 0) {
      lines.push(
        `RECENT RELEVANT BEAT WIRE:\n` +
          wireItems
            .map(n => `  - [${n.author || n.outletName || n.outlet || 'Beat'}]: ${(n.fullText || n.title || n.headline || n.text || n.summary || '').slice(0, 170)}`)
            .join('\n')
      );
    }
  } else if (isPureHistoricalOrTrivia) {
    const triviaStop = new Set(['what', 'when', 'where', 'which', 'their', 'they', 'them', 'this', 'that', 'with', 'from', 'have', 'been', 'were', 'record', 'wearing', 'ever', 'time', 'game', 'games', 'season', 'history', 'niners', '49ers', String(team.nickname || '').toLowerCase(), String(team.city || '').toLowerCase()]);
    const kwTokens = Array.from(
      new Set(
        resolvedQuestion
          .toLowerCase()
          .replace(/[^a-z0-9\s-]/g, ' ')
          .split(/\s+/)
          .filter(t => t.length >= 4 && !triviaStop.has(t))
      )
    );
    if (kwTokens.length > 0) {
      const kwRe = new RegExp(`\\b(?:${kwTokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i');
      const matchingWire = (appData?.news?.rawStream || [])
        .filter(n => kwRe.test(`${n?.title || ''} ${n?.summary || ''} ${n?.fullText || ''}`))
        .slice(0, 3);
      if (matchingWire.length > 0) {
        lines.push(
          `MATCHING LIVE BEAT WIRE:\n` +
            matchingWire
              .map(n => `  - [${n.publishedAt || 'Live'} • ${n.reporterName || n.outletName || 'Beat'}]: ${(n.title || n.summary || '').slice(0, 170)}`)
              .join('\n')
        );
      }
    }
  }

  return lines.join('\n\n');
}
