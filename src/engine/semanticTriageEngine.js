/**
 * Unified Semantic Triage Engine (Option A: Hybrid Two-Lane Semantic Gatekeeper)
 *
 * Pure ES module shared identically by:
 *   - Browser client (`src/services/dataService.js`, `src/engine/breakingClassifier.js`,
 *     `src/engine/gameDayRosterEngine.js`, `src/engine/injuryProbabilityModel.js`)
 *   - Cloudflare Edge Worker (`worker/nfl-teams-worker.js` — `/api/triage-wire`, `/api/gameday-inactives`,
 *     `/api/live-power-rankings` self-healing fallback)
 *   - Node.js 32-Team Data Pipeline (`scripts/fetch-live-data.mjs`, `scripts/lib/teamTradeIntelligence.mjs`)
 *
 * Design Principles:
 * 1. Deterministic Pre-Filter (High Recall, 0ms, 0 API Cost):
 *    Drops ~80% of routine highlights, videos, mailbags, and podcasts immediately before Gemini ever sees them.
 * 2. Content-Hash Global Deduplication:
 *    Hashes `(teamAbbr, normalizedLeadText, publishedDayBucket)` so identical items across all users,
 *    Edge PoPs, and pipeline runs are classified ONCE and reused from cache (`<50ms`, `0` extra RPD).
 * 3. Closed-Book Roster-Bound Structured JSON (`pool: 'lite'`, `responseSchema`):
 *    Hands Gemini Flash-Lite the exact 53-man active+IR roster and game context so it solves English
 *    NLU (subject vs. object, common-noun surname homonyms like "weeks" vs. Jon Weeks, past-season
 *    retrospectives, negated IR blurbs, midseason trade recaps, promo ads, and story clustering) in
 *    one ~1s call — while code strictly validates every returned `playerId` against the closed roster.
 * 4. Zero Pool 1 Impact:
 *    Strictly routes to Pool 2 (`lite`: `gemini-3.5-flash-lite` + `gemini-3.1-flash-lite`, ~980 free RPD).
 *    Worker prefers `3.5-flash-lite` first; GitHub Actions pipeline prefers `3.1-flash-lite` first to
 *    eliminate CI-vs-Edge RPM collisions across all 32 NFL clubs.
 */

export const SEMANTIC_TRIAGE_SCHEMA_VERSION = 2;
export const MAX_TRIAGE_BATCH_SIZE = 15;
export const MAX_TRIAGE_TEXT_CHARS = 1200;

export const ALLOWED_TRIAGE_EVENT_TYPES = Object.freeze([
  'new_trade',
  'new_signing_or_cut',
  'ir_or_window_move',
  'in_game_injury',
  'major_diagnosis',
  'practice_status',
  'game_day_inactives',
  'retrospective_recap',
  'opinion_or_trivia',
  'promo_or_offtopic',
  'routine'
]);

export const BREAKING_ELIGIBLE_EVENT_TYPES = new Set([
  'new_trade',
  'new_signing_or_cut',
  'ir_or_window_move',
  'in_game_injury',
  'major_diagnosis'
]);

export const ALLOWED_FEED_CATEGORIES = Object.freeze([
  'film',
  'roster_trade',
  'injury',
  'game_recap',
  'news'
]);

export const ALLOWED_INJURY_STATUSES = Object.freeze([
  'did_not_return',
  'questionable',
  'returned',
  'post_game_report',
  'placed_ir',
  'opened_21d_window',
  'activated_ir',
  'practice_dnp',
  'practice_lp',
  'practice_fp',
  'speculative',
  'unclear_context',
  'none'
]);

export const ALLOWED_INJURY_OUTLOOKS = Object.freeze([
  'optimistic',
  'concerning',
  'severe',
  'neutral'
]);

export const ALLOWED_ROSTER_MOVE_TYPES = Object.freeze([
  'placed_ir',
  'opened_21d_window',
  'activated_ir',
  'signed',
  'waived',
  'traded',
  'extended',
  'none'
]);

/**
 * Coarse high-recall keyword pre-filter (`0ms`, `0` API calls).
 * Catches all potential breaking news, injuries, practice updates, IR/window moves,
 * game-day inactives, trades/signings/cuts, and promo/spam suspects while dropping
 * ~80% of routine highlights, podcasts, and game previews.
 */
const TRIAGE_CANDIDATE_RE =
  /\b(?:injur\w*|achilles|acl|mcl|pcl|lcl|ankle|knee|shoulder|hamstring|quad\w*|calf|groin|oblique|rib|ribs|concussion|protocol|neck|back|hip|foot|toe|wrist|hand|thumb|finger|elbow|biceps?|triceps?|pectoral|pec\b|abdomen|core|collarbone|clavicle|fibula|tibia|turf\s+toe|sprain|strain|tear|torn|fractur\w*|broken|dislocat\w*|bruise|contusion|stinger|soreness|tent|locker\s+room|tunnel|cart(?:ed)?|air\s*cast|boot|crutches|mri|x-?ray|scan|surgery|ruled\s+out|out\s+for|questionable|doubtful|did\s+not\s+return|won['’]?t\s+return|will\s+not\s+return|returned\s+to|back\s+(?:in|on)\s+the\s+(?:game|field)|injured\s+reserve|\bir\b|practice\s+window|21-day|designated\s+to\s+return|activated\s+(?:from|off)|dnp|did\s+not\s+practice|limited\s+(?:in\s+)?practice|full\s+participant|inactive|inactives|scratch(?:ed)?|active\s+for|emergency\s+(?:3rd|third)\s+qb|trade[sd]?|trading|acquir\w*|sign(?:s|ed|ing)?|waiv\w*|releas\w*|cut\b|extension|restructur\w*|contract|suspend\w*|arrest\w*|indict\w*|fir(?:ed|ing)|hir(?:ed|ing)|retir\w*|breaking|promo\s+code|use\s+code|sponsored|giveaway|bet\s+\$\d+|odds\s+boost)\b/i;

const OBVIOUS_ROUTINE_MEDIA_RE =
  /^(?:watch:|highlights?:|full\s+game\s+highlights|postgame\s+press\s+conference\s+live|live\s+stream|mic['’]?d\s+up|sounds\s+of\s+the\s+game|photo\s+gallery|top\s+\d+\s+plays)\b/i;

export function normalizeTriageText(raw = '') {
  return String(raw || '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractTriageItemText(item = {}) {
  const lead = normalizeTriageText(item?.fullText || item?.title || item?.headline || '');
  const summary = normalizeTriageText(item?.summary || '');
  if (!summary) return lead.slice(0, MAX_TRIAGE_TEXT_CHARS);
  if (!lead) return summary.slice(0, MAX_TRIAGE_TEXT_CHARS);
  const leadLow = lead.toLowerCase();
  const sumPrefix = summary.toLowerCase().slice(0, 36);
  if (sumPrefix && leadLow.includes(sumPrefix)) return lead.slice(0, MAX_TRIAGE_TEXT_CHARS);
  return `${lead} — ${summary}`.slice(0, MAX_TRIAGE_TEXT_CHARS);
}

/**
 * Fast, collision-resistant deterministic 64-bit hex hash (dual FNV-1a) for caching verdicts
 * across browser localStorage, Cloudflare Edge Cache, KV, and static `news.json`.
 */
export function computeTriageItemHash(teamAbbr = 'NFL', item = {}) {
  const abbr = String(teamAbbr || item?._teamAbbr || 'NFL').trim().toUpperCase() || 'NFL';
  const text = extractTriageItemText(item)
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 420);
  const pubMs = Date.parse(item?.publishedAt || '');
  // 24h UTC bucket so exact same wire text posted on a different week gets fresh context
  const dayBucket = Number.isFinite(pubMs) ? Math.floor(pubMs / 86_400_000) : 0;
  const seed = `v${SEMANTIC_TRIAGE_SCHEMA_VERSION}|${abbr}|${dayBucket}|${text}`;

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i += 1) {
    const c = seed.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (c + i) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${abbr.toLowerCase()}_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/**
 * Coarse deterministic pre-filter: returns true ONLY when an item could plausibly affect
 * breaking news, injuries, practice/IR status, game-day inactives, roster moves, or promos.
 */
export function needsSemanticTriage(item = {}, { nowMs = Date.now(), maxAgeHours = 72 } = {}) {
  if (!item || typeof item !== 'object') return false;
  if (item.aiTriage && Number(item.aiTriage.schemaVersion || 0) >= SEMANTIC_TRIAGE_SCHEMA_VERSION) {
    return false;
  }
  if (item.type === 'video' && !item.fullText && OBVIOUS_ROUTINE_MEDIA_RE.test(String(item.title || '').trim())) {
    return false;
  }
  const pubMs = Date.parse(item.publishedAt || '');
  if (Number.isFinite(pubMs) && nowMs - pubMs > maxAgeHours * 3_600_000) {
    return false;
  }
  const text = extractTriageItemText(item);
  if (text.length < 12) return false;
  if (OBVIOUS_ROUTINE_MEDIA_RE.test(text) && !/\b(?:injur|ruled\s+out|torn|surgery|trade|ir\b|inactive)\b/i.test(text)) {
    return false;
  }
  return TRIAGE_CANDIDATE_RE.test(text);
}

/**
 * Compact 53-man active + IR roster representation (~450 tokens) for closed-book Flash-Lite grounding.
 */
export function buildCompactRosterContext(rosterPlayers = []) {
  const seen = new Set();
  const lines = [];
  for (const p of rosterPlayers || []) {
    const name = String(p?.name || p?.fullName || p?.displayName || '').trim();
    if (!name) continue;
    const norm = normalizeRosterNameKey(name);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    const id = String(p?.playerId || p?.id || norm).trim();
    const pos = String(p?.position || 'ATH').trim().toUpperCase();
    const jersey = p?.jersey != null && p.jersey !== '' ? `#${p.jersey}` : '';
    const status = p?.isIr || /\bir\b|injured\s+reserve|pup|nfi/i.test(String(p?.rosterStatus || p?.status || ''))
      ? ' [IR]'
      : '';
    lines.push(`${id}|${name}|${pos}${jersey ? ` ${jersey}` : ''}${status}`);
    if (lines.length >= 90) break;
  }
  return lines.join('\n');
}

export function normalizeRosterNameKey(name = '') {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Strict Gemini `responseSchema` (OpenAPI 3.0 subset supported by Gemini v1beta `generateContent`).
 */
export const TRIAGE_RESPONSE_SCHEMA = Object.freeze({
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          hash: { type: 'STRING' },
          eventType: { type: 'STRING', enum: [...ALLOWED_TRIAGE_EVENT_TYPES] },
          isBreaking: { type: 'BOOLEAN' },
          isRetrospective: { type: 'BOOLEAN' },
          isPromoOrOffTopic: { type: 'BOOLEAN' },
          feedCategory: { type: 'STRING', enum: [...ALLOWED_FEED_CATEGORIES] },
          storyKey: { type: 'STRING' },
          primaryPlayerId: { type: 'STRING' },
          primaryPlayerName: { type: 'STRING' },
          confidence: { type: 'NUMBER' },
          reason: { type: 'STRING' },
          injuryEvents: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                playerId: { type: 'STRING' },
                playerName: { type: 'STRING' },
                belongsToActiveTeam: { type: 'BOOLEAN' },
                isNewCurrentGameOrWeekInjury: { type: 'BOOLEAN' },
                bodyPart: { type: 'STRING' },
                status: { type: 'STRING', enum: [...ALLOWED_INJURY_STATUSES] },
                outlook: { type: 'STRING', enum: [...ALLOWED_INJURY_OUTLOOKS] },
                practiceDay: { type: 'STRING' },
                evidenceQuote: { type: 'STRING' }
              },
              required: [
                'playerName',
                'belongsToActiveTeam',
                'isNewCurrentGameOrWeekInjury',
                'status',
                'outlook'
              ]
            }
          },
          rosterMoves: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                playerId: { type: 'STRING' },
                playerName: { type: 'STRING' },
                moveType: { type: 'STRING', enum: [...ALLOWED_ROSTER_MOVE_TYPES] },
                isConfirmed: { type: 'BOOLEAN' }
              },
              required: ['playerName', 'moveType', 'isConfirmed']
            }
          }
        },
        required: [
          'hash',
          'eventType',
          'isBreaking',
          'isRetrospective',
          'isPromoOrOffTopic',
          'feedCategory',
          'storyKey',
          'confidence',
          'injuryEvents',
          'rosterMoves'
        ]
      }
    }
  },
  required: ['items']
});

export function buildSemanticTriageSystemPrompt() {
  return `You are a precision NFL news & injury triage classifier. Return ONLY valid JSON matching the response schema.

STRICT CLASSIFICATION RULES:
1. GRAMMATICAL SUBJECT & HOMONYMS:
   - Never confuse English nouns with player surnames (e.g., "out for weeks with another Achilles injury" is the plural noun "weeks", NOT long snapper Jon Weeks; "left in the 3rd quarter" is game clock/direction, NOT a player exiting).
   - Never confuse a passer/teammate mentioned in a prepositional phrase with the injured player (e.g., "[WR] got hurt on a Brock Purdy incompletion and went to the locker room" -> the WR is injured, NOT Brock Purdy).
   - Never assign Player A's injury to Player B when Player B is merely quoted or praising Player A (e.g., "Keenan Allen didn't even know George Kittle suffered an Achilles injury last season" -> ZERO new injury for Keenan Allen or George Kittle).
   - Never assign an IR placement to a healthy player who was signed/elevated as the "corresponding move" in the same article.

2. RETROSPECTIVE vs. LIVE BREAKING NEWS:
   - Set isRetrospective=true and isBreaking=false for:
     * Midseason or past trade recaps — IMPORTANT: The NFL Trade Deadline is early November (Week 9). Any tweet saying "The <Team> acquired <Player> from <OtherTeam> for a draft pick" that ALSO cites stats the player has ALREADY accumulated for the team ("leads the team with a career-best 7.5 sacks", "has 3.5 sacks in seven games", "with three games remaining", "under contract through 2028", "midseason") is ALWAYS a past trade recap (eventType="retrospective_recap", isRetrospective=true, isBreaking=false), NEVER eventType="new_trade"!
     * Prior-season or prior-week injury flashbacks ("suffered an Achilles injury last season in the playoffs")
     * Season stat milestones, rankings, podcasts, opinion pieces, mailbags, or game previews.
   - Set isBreaking=true ONLY for genuinely NEW, confirmed, high-salience events happening now/today:
     * New completed trade, major signing/extension/cut, coaching hire/firing, suspension
     * Official IR placement, 21-day practice window opening, IR activation
     * Live in-game injury exit/ruled-out/carted/questionable-to-return, or major post-game MRI/surgery/season-ending diagnosis
   - Routine workouts ("will work out this weekend to see if window opens"), coach speculation ("hopeful he can practice"), or minor depth commentary are NOT breaking (isBreaking=false, status="speculative").

3. INJURY STATUS PRECISION:
   - Only emit an injuryEvent when the text actually describes a medical/availability update for a specific player.
   - Set isNewCurrentGameOrWeekInjury=true ONLY if the injury occurred in the current/most recent game or is an active current-week availability/practice/MRI update (false for last-season/prior-month flashbacks).
   - If the snippet is a context-poor fragment without a clear verb (e.g., "Mike Evans' Achilles"), use status="unclear_context" — NEVER guess "returned" or "did_not_return".
   - Set belongsToActiveTeam=true ONLY if the player is on the ACTIVE TEAM ROSTER provided below (use their exact playerId & playerName from the roster list). If the injured player belongs to an opponent or another NFL team, set belongsToActiveTeam=false.

4. PROMOS, ROUTING & STORY CLUSTERING:
   - Set isPromoOrOffTopic=true for betting promos, sponsor ads, promo codes, fantasy-only clickbait, or unrelated league filler.
   - storyKey must be a short lowercase snake_case canonical key combining team + player/topic (e.g. "sf_mike_evans_achilles", "sf_deebo_samuel_shoulder", "sf_buckner_midseason_recap") so multiple reporters covering the same event share the exact same storyKey.`;
}

export function buildSemanticTriageUserPrompt({
  teamAbbr = 'SF',
  teamName = 'San Francisco 49ers',
  currentDateIso = new Date().toISOString().slice(0, 10),
  week = null,
  gameState = 'off_day',
  opponentName = '',
  rosterPlayers = [],
  candidates = []
} = {}) {
  const rosterBlock = buildCompactRosterContext(rosterPlayers);
  const candidateLines = (candidates || []).slice(0, MAX_TRIAGE_BATCH_SIZE).map((c, idx) => {
    const text = extractTriageItemText(c);
    const src = normalizeTriageText(c.source || c.author || '');
    const pub = String(c.publishedAt || '').slice(0, 19);
    const hash = c.triageHash || computeTriageItemHash(teamAbbr, c);
    return `[${idx + 1}] hash=${hash} | pub=${pub} | src=${src}\nTEXT: ${text}`;
  });

  return `ACTIVE TEAM: ${teamName} (${teamAbbr})
CURRENT DATE: ${currentDateIso} | WEEK: ${week || 'unknown'} | GAME STATE: ${gameState}${opponentName ? ` | OPPONENT: ${opponentName}` : ''}

ACTIVE TEAM ROSTER (format: playerId|Full Name|POS #num):
${rosterBlock || '(none provided)'}

CLASSIFY THESE ${candidateLines.length} ITEMS:
${candidateLines.join('\n\n')}`;
}

const RETROSPECTIVE_TRADE_POSTCHECK_RE =
  /\b(?:acquir(?:ed|ing)|traded\s+for)\b[\s\S]{0,180}\b(?:midseason|earlier\s+this\s+season|at\s+the\s+(?:nfl\s+)?trade\s+deadline|in\s+(?:\d+|two|three|four|five|six|seven|eight|nine|ten)\s+games|giving\s+(?:him|them)\s+\d|leads?\s+the\s+team\s+with|with\s+(?:\d+|one|two|three|four|five)\s+games?\s+remaining|has\s+\d+(?:\.\d+)?\s+(?:sacks?|tds?|touchdowns?|catches|receptions|yards|interceptions|tackles)\s+in\b|have\s+been\s+huge|under\s+contract\s+through\s+(?:the\s+)?20\d\d)\b/i;

/**
 * Deterministically validates & sanitizes Flash-Lite's JSON response against the closed 53-man
 * roster and hard editorial badge rules (eliminating hallucinated player IDs or retrospective BREAKING).
 */
export function validateAndNormalizeTriageBatch(
  rawJson,
  { teamAbbr = 'NFL', rosterPlayers = [], expectedHashes = [], candidateTextByHash = null, modelUsed = '' } = {}
) {
  const verdictsByHash = {};
  const parsed = typeof rawJson === 'string' ? safeParseFirstJson(rawJson) : rawJson;
  const rows = Array.isArray(parsed?.items) ? parsed.items : Array.isArray(parsed) ? parsed : [];
  if (rows.length === 0) return verdictsByHash;

  const rosterById = new Map();
  const rosterByKey = new Map();
  for (const p of rosterPlayers || []) {
    const name = String(p?.name || p?.fullName || p?.displayName || '').trim();
    const key = normalizeRosterNameKey(name);
    if (!key) continue;
    const id = String(p?.playerId || p?.id || key).trim();
    const rec = {
      playerId: id,
      playerName: name,
      key,
      position: String(p?.position || 'ATH').trim(),
      jersey: p?.jersey ?? null
    };
    rosterById.set(id, rec);
    rosterByKey.set(key, rec);
  }

  const expectedSet = expectedHashes.length > 0 ? new Set(expectedHashes) : null;
  const resolveRosterPlayer = (pid, pname) => {
    const cleanId = String(pid || '').trim();
    if (cleanId && rosterById.has(cleanId)) return rosterById.get(cleanId);
    const key = normalizeRosterNameKey(pname || '');
    if (key && rosterByKey.has(key)) return rosterByKey.get(key);
    return null;
  };

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const hash = String(row.hash || '').trim();
    if (!hash) continue;
    if (expectedSet && !expectedSet.has(hash)) continue;

    let eventType = ALLOWED_TRIAGE_EVENT_TYPES.includes(row.eventType) ? row.eventType : 'routine';
    const rawCandText = candidateTextByHash && typeof candidateTextByHash === 'object' ? String(candidateTextByHash[hash] || '') : '';
    const isRetroTradePostcheck = eventType === 'new_trade' && Boolean(rawCandText) && RETROSPECTIVE_TRADE_POSTCHECK_RE.test(rawCandText);
    if (isRetroTradePostcheck) {
      eventType = 'retrospective_recap';
    }
    const isRetrospective = Boolean(row.isRetrospective) || eventType === 'retrospective_recap' || isRetroTradePostcheck;
    const isPromoOrOffTopic = Boolean(row.isPromoOrOffTopic) || eventType === 'promo_or_offtopic';
    const feedCategory = ALLOWED_FEED_CATEGORIES.includes(row.feedCategory) ? row.feedCategory : 'news';
    const confidence = Math.max(0, Math.min(1, Number(row.confidence ?? 0.8) || 0));

    // Hard deterministic badge policy: retrospective, promo, low-confidence, or non-breaking event types
    // can NEVER receive a red BREAKING badge even if the LLM slipped!
    const isBreaking =
      Boolean(row.isBreaking) &&
      !isRetrospective &&
      !isPromoOrOffTopic &&
      confidence >= 0.72 &&
      BREAKING_ELIGIBLE_EVENT_TYPES.has(eventType);

    const primMatch = resolveRosterPlayer(row.primaryPlayerId, row.primaryPlayerName);

    const injuryEvents = [];
    for (const ev of Array.isArray(row.injuryEvents) ? row.injuryEvents : []) {
      if (!ev || typeof ev !== 'object') continue;
      const status = ALLOWED_INJURY_STATUSES.includes(ev.status) ? ev.status : 'none';
      if (status === 'none') continue;
      const matched = resolveRosterPlayer(ev.playerId, ev.playerName);
      const belongsToActiveTeam = Boolean(ev.belongsToActiveTeam) && Boolean(matched);
      // Reject unverified ghost names claiming to be on the active team
      if (ev.belongsToActiveTeam && !matched && rosterByKey.size > 0) continue;
      const outlook = ALLOWED_INJURY_OUTLOOKS.includes(ev.outlook) ? ev.outlook : 'neutral';
      const bodyPart = String(ev.bodyPart || '').trim().slice(0, 48);
      const practiceDay = String(ev.practiceDay || '').trim().slice(0, 12);
      const evidenceQuote = String(ev.evidenceQuote || '').trim().slice(0, 180);
      injuryEvents.push({
        playerId: matched?.playerId || String(ev.playerId || '').trim(),
        playerName: matched?.playerName || String(ev.playerName || '').trim(),
        playerKey: matched?.key || normalizeRosterNameKey(ev.playerName || ''),
        belongsToActiveTeam,
        isNewCurrentGameOrWeekInjury: Boolean(ev.isNewCurrentGameOrWeekInjury) && !isRetrospective,
        bodyPart,
        status,
        outlook,
        practiceDay,
        evidenceQuote
      });
    }

    const rosterMoves = [];
    for (const mv of Array.isArray(row.rosterMoves) ? row.rosterMoves : []) {
      if (!mv || typeof mv !== 'object') continue;
      const moveType = ALLOWED_ROSTER_MOVE_TYPES.includes(mv.moveType) ? mv.moveType : 'none';
      if (moveType === 'none') continue;
      const matched = resolveRosterPlayer(mv.playerId, mv.playerName);
      if (rosterByKey.size > 0 && !matched && !['signed', 'traded'].includes(moveType)) continue;
      rosterMoves.push({
        playerId: matched?.playerId || String(mv.playerId || '').trim(),
        playerName: matched?.playerName || String(mv.playerName || '').trim(),
        playerKey: matched?.key || normalizeRosterNameKey(mv.playerName || ''),
        moveType,
        isConfirmed: Boolean(mv.isConfirmed) && !isRetrospective
      });
    }

    const storyKey = String(row.storyKey || '')
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64);

    verdictsByHash[hash] = {
      schemaVersion: SEMANTIC_TRIAGE_SCHEMA_VERSION,
      teamAbbr: String(teamAbbr || 'NFL').toUpperCase(),
      hash,
      eventType,
      isBreaking,
      isRetrospective,
      isPromoOrOffTopic,
      feedCategory,
      storyKey,
      primaryPlayerId: primMatch?.playerId || '',
      primaryPlayerName: primMatch?.playerName || '',
      confidence: Number(confidence.toFixed(2)),
      reason: String(row.reason || '').trim().slice(0, 160),
      injuryEvents,
      rosterMoves,
      modelUsed: String(modelUsed || '').trim().slice(0, 48),
      classifiedAt: new Date().toISOString()
    };
  }

  return verdictsByHash;
}

/**
 * Game-Day Inactives Structured Extractor (Tier 2 — ≤16–32 calls/week across all 32 teams).
 */
export const INACTIVES_RESPONSE_SCHEMA = Object.freeze({
  type: 'OBJECT',
  properties: {
    teamInactives: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          playerName: { type: 'STRING' },
          position: { type: 'STRING' },
          isEmergencyQb: { type: 'BOOLEAN' },
          reason: { type: 'STRING' }
        },
        required: ['playerName', 'isEmergencyQb']
      }
    },
    oppInactives: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          playerName: { type: 'STRING' },
          position: { type: 'STRING' },
          isEmergencyQb: { type: 'BOOLEAN' },
          reason: { type: 'STRING' }
        },
        required: ['playerName', 'isEmergencyQb']
      }
    },
    teamExplicitlyActive: { type: 'ARRAY', items: { type: 'STRING' } },
    oppExplicitlyActive: { type: 'ARRAY', items: { type: 'STRING' } },
    isOfficialGameDayList: { type: 'BOOLEAN' }
  },
  required: ['teamInactives', 'oppInactives', 'teamExplicitlyActive', 'oppExplicitlyActive', 'isOfficialGameDayList']
});

export function stripHtmlForInactivesPrompt(rawHtml = '') {
  return String(rawHtml || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/?(?:li|p|div|h1|h2|h3|h4|h5|tr|br)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim()
    .slice(0, 7500);
}

export function buildInactivesExtractionPrompt({
  teamAbbr = 'SF',
  teamName = 'San Francisco 49ers',
  oppAbbr = '',
  oppName = '',
  week = null,
  rawArticleText = '',
  teamRoster = [],
  oppRoster = []
} = {}) {
  const cleanText = stripHtmlForInactivesPrompt(rawArticleText);
  return `Extract the OFFICIAL Week ${week || ''} NFL Game-Day Inactives from the club article below.
PRIMARY TEAM: ${teamName} (${teamAbbr})
OPPONENT TEAM: ${oppName || oppAbbr || 'Unknown'} (${oppAbbr || 'OPP'})

RULES:
1. Strictly separate ${teamName} inactives from ${oppName || 'Opponent'} inactives (dual-team articles often list both under separate headings).
2. Mark isEmergencyQb=true ONLY if explicitly noted as emergency 3rd quarterback.
3. Put players explicitly announced as ACTIVE / playing / cleared into teamExplicitlyActive or oppExplicitlyActive (NEVER inside inactives!).
4. Match player names cleanly to the rosters below when possible; set isOfficialGameDayList=false if this article is only a Friday injury preview rather than official game-day inactives.

PRIMARY ROSTER (${teamAbbr}):
${buildCompactRosterContext(teamRoster) || '(not provided)'}

OPPONENT ROSTER (${oppAbbr || 'OPP'}):
${buildCompactRosterContext(oppRoster) || '(not provided)'}

ARTICLE TEXT:
${cleanText}`;
}

export function normalizeInactivesExtraction(
  rawJson,
  { teamRoster = [], oppRoster = [] } = {}
) {
  const parsed = typeof rawJson === 'string' ? safeParseFirstJson(rawJson) : rawJson;
  if (!parsed || typeof parsed !== 'object' || !parsed.isOfficialGameDayList) return null;

  const buildLookup = roster => {
    const map = new Map();
    for (const p of roster || []) {
      const name = String(p?.name || p?.fullName || p?.displayName || '').trim();
      const key = normalizeRosterNameKey(name);
      if (key) map.set(key, { name, position: String(p?.position || '').trim(), jersey: p?.jersey ?? null });
    }
    return map;
  };
  const primMap = buildLookup(teamRoster);
  const oppMap = buildLookup(oppRoster);

  const cleanList = (arr, rosterMap, otherMap) => {
    const out = [];
    const seen = new Set();
    const emQbs = [];
    for (const row of Array.isArray(arr) ? arr : []) {
      const rawName = String(row?.playerName || row?.name || '').trim();
      const key = normalizeRosterNameKey(rawName);
      if (!key || seen.has(key)) continue;
      // Prevent cross-team leak if the model misplaced an opponent player
      if (rosterMap.size > 0 && !rosterMap.has(key) && otherMap.has(key)) continue;
      seen.add(key);
      const matched = rosterMap.get(key);
      const canonicalName = matched?.name || rawName;
      out.push({
        name: canonicalName,
        position: matched?.position || String(row?.position || '').trim(),
        jersey: matched?.jersey ?? null,
        reason: String(row?.reason || '').trim().slice(0, 60)
      });
      if (row?.isEmergencyQb) emQbs.push(canonicalName);
    }
    return { list: out, emQbs };
  };

  const prim = cleanList(parsed.teamInactives, primMap, oppMap);
  const opp = cleanList(parsed.oppInactives, oppMap, primMap);
  return {
    teamInactives: prim.list,
    teamEmergencyQbs: prim.emQbs,
    teamActiveNames: Array.isArray(parsed.teamExplicitlyActive)
      ? parsed.teamExplicitlyActive.map(s => String(s || '').trim()).filter(Boolean)
      : [],
    oppInactives: opp.list,
    oppEmergencyQbs: opp.emQbs,
    oppActiveNames: Array.isArray(parsed.oppExplicitlyActive)
      ? parsed.oppExplicitlyActive.map(s => String(s || '').trim()).filter(Boolean)
      : []
  };
}

/**
 * Weekly Power Rankings Self-Healing HTML Fallback Schema (Tier 2 — ~2–4 calls/week total across all 32 teams).
 */
export const POWER_RANKINGS_FALLBACK_SCHEMA = Object.freeze({
  type: 'OBJECT',
  properties: {
    weekLabel: { type: 'STRING' },
    rankings: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          teamAbbr: { type: 'STRING' },
          rank: { type: 'INTEGER' },
          blurb: { type: 'STRING' }
        },
        required: ['teamAbbr', 'rank']
      }
    }
  },
  required: ['rankings']
});

export function buildPowerRankingsFallbackPrompt({ sourceName = 'NFL Power Rankings', rawHtml = '' } = {}) {
  const cleanText = stripHtmlForInactivesPrompt(rawHtml).slice(0, 14000);
  return `Extract ALL 32 NFL team power rankings (1 through 32) from this ${sourceName} article.
Use standard NFL team abbreviations: ARI, ATL, BAL, BUF, CAR, CHI, CIN, CLE, DAL, DEN, DET, GB, HOU, IND, JAX, KC, LAC, LAR, LV, MIA, MIN, NE, NO, NYG, NYJ, PHI, PIT, SEA, SF, TB, TEN, WAS.
Include a concise <=120-char summary blurb if present.

ARTICLE TEXT:
${cleanText}`;
}

/**
 * Trade Intelligence Extraction Schema (Tier 2 — pipeline-only, ~2–10 RPD).
 */
export const TRADE_INTEL_EXTRACTION_SCHEMA = Object.freeze({
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          hash: { type: 'STRING' },
          tradeStatus: {
            type: 'STRING',
            enum: ['completed_new', 'completed_retrospective', 'active_rumor', 'not_trade']
          },
          acquiringTeamAbbr: { type: 'STRING' },
          sendingTeamAbbr: { type: 'STRING' },
          playerNames: { type: 'ARRAY', items: { type: 'STRING' } },
          compensationSummary: { type: 'STRING' }
        },
        required: ['hash', 'tradeStatus']
      }
    }
  },
  required: ['items']
});

export function buildTradeIntelExtractionPrompt({ teamAbbr = 'SF', teamName = 'San Francisco 49ers', currentDateIso = '', candidates = [] } = {}) {
  const lines = (candidates || []).slice(0, MAX_TRIAGE_BATCH_SIZE).map((c, idx) => {
    const hash = c.triageHash || computeTriageItemHash(teamAbbr, c);
    return `[${idx + 1}] hash=${hash} | pub=${String(c.publishedAt || '').slice(0, 19)}\nTEXT: ${extractTriageItemText(c)}`;
  });
  return `Classify each NFL trade item for ${teamName} (${teamAbbr}) as of ${currentDateIso || new Date().toISOString().slice(0, 10)}.
Distinguish:
- completed_new: a newly agreed/completed NFL trade happening now
- completed_retrospective: recap/commentary about a trade that happened weeks/months/seasons ago
- active_rumor: credible current trade talks, shopping, or interest
- not_trade: mock trade, fan proposal, or unrelated roster note

ITEMS:
${lines.join('\n\n')}`;
}

export function safeParseFirstJson(rawText = '') {
  const s = String(rawText || '').trim();
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {}
  const start = s.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < s.length; i += 1) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(s.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/**
 * Helper to look up a specific player's AI-triaged injury events inside an item.
 */
export function getAiTriageInjuryEventsForPlayer(item = {}, playerName = '', playerId = '') {
  const triage = item?.aiTriage;
  if (!triage || !Array.isArray(triage.injuryEvents)) return null;
  const targetKey = normalizeRosterNameKey(playerName);
  const targetId = String(playerId || '').trim();
  return triage.injuryEvents.filter(ev => {
    if (!ev) return false;
    if (targetId && ev.playerId && String(ev.playerId) === targetId) return true;
    if (targetKey && (ev.playerKey || normalizeRosterNameKey(ev.playerName)) === targetKey) return true;
    return false;
  });
}

/**
 * Helper to look up a specific player's AI-triaged confirmed roster moves inside an item.
 */
export function getAiTriageRosterMovesForPlayer(item = {}, playerName = '', playerId = '') {
  const triage = item?.aiTriage;
  if (!triage || !Array.isArray(triage.rosterMoves)) return null;
  const targetKey = normalizeRosterNameKey(playerName);
  const targetId = String(playerId || '').trim();
  return triage.rosterMoves.filter(mv => {
    if (!mv) return false;
    if (targetId && mv.playerId && String(mv.playerId) === targetId) return true;
    if (targetKey && (mv.playerKey || normalizeRosterNameKey(mv.playerName)) === targetKey) return true;
    return false;
  });
}
