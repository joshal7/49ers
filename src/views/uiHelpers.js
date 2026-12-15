/**
 * Shared UI Formatting & Safe HTML/Markdown Helpers
 */

import { annotateJargonPlainText, jargonTerm, jargonInfoIcon } from '../engine/jargonGlossary.js';
import { resolveReporterFromNameOrHandle } from '../engine/beatAttributionEngine.js';
import {
  buildMockDraftTeamUrl,
  decodeHtmlEntities,
  MARKDOWN_HTTPS_INLINE_LINK_SOURCE,
  normalizeMarkdownInlineLinksInText,
  sanitizeExternalUrl,
  sanitizeTweetInlineLinkUrl,
  toEspnTeamSlug
} from '../engine/linkIntegrity.js';
import {
  getItemInlineSocialPhotoUrls,
  optimizeImageUrlForSlot,
  resolveLightboxFullImageUrl
} from '../engine/salientMediaEngine.js';
import {
  splitSummaryForExpandableDisplay,
  splitTweetTextForExpandableDisplay
} from '../engine/breakingClassifier.js';
import { iconSvg } from './icons.js';
import { getActiveTeamConfig } from '../config/teamRegistry.js';

export { jargonTerm, jargonInfoIcon };

let cachedRosterArrayRef = null;
let cachedRosterTeamAbbr = null;
let cachedActiveTeamAbbr = null;
let inlinePlayerRegex = null;
let inlinePlayerByLowerPhrase = new Map();
let rosterByCanonKey = new Map();
let opponentInlineTeamAbbr = null;
let opponentInlineByLowerPhrase = new Map();
let opponentInlineRegex = null;

function buildPlayerPhraseEntries(players = []) {
  const phraseMap = new Map();
  const canonMap = new Map();
  for (const p of players) {
    if (!p?.name) continue;
    const full = String(p.name).trim();
    if (!full.includes(' ') || full.length < 6) continue;
    const rawId = p.id != null ? String(p.id).trim() : '';
    const entry = {
      id: rawId,
      name: full,
      position: String(p.position || '').trim(),
      espnUrl: String(p.espnUrl || '').trim()
    };

    const ck = normalizePlayerCanon(full);
    if (ck && !canonMap.has(ck)) canonMap.set(ck, entry);

    const variants = new Set([
      full,
      full.replace(/'/g, '’'),
      full.replace(/’/g, "'")
    ]);
    const collapsedFull = full.replace(/\b([A-Za-z])\.\s*([A-Za-z])\.(?=\s|$)/g, '$1$2');
    if (collapsedFull.includes(' ') && collapsedFull.length >= 6) {
      variants.add(collapsedFull);
    }
    const withoutSuffix = full.replace(/,?\s+\b(?:Jr\.?|Sr\.?|II|III|IV|V)\b\.?$/i, '').trim();
    if (withoutSuffix.includes(' ') && withoutSuffix.length >= 6) {
      variants.add(withoutSuffix);
      variants.add(withoutSuffix.replace(/'/g, '’'));
      const collapsedNoSuffix = withoutSuffix.replace(/\b([A-Za-z])\.\s*([A-Za-z])\.(?=\s|$)/g, '$1$2');
      if (collapsedNoSuffix.includes(' ') && collapsedNoSuffix.length >= 6) {
        variants.add(collapsedNoSuffix);
      }
    }

    for (const v of variants) {
      const lower = v.toLowerCase();
      if (!phraseMap.has(lower)) {
        phraseMap.set(lower, { phrase: v, ...entry });
      }
    }
  }
  return { phraseMap, canonMap };
}

function buildInlinePhraseRegex(phraseMap) {
  const sortedPhrases = [...phraseMap.values()]
    .map(x => x.phrase)
    .sort((a, b) => b.length - a.length);
  return sortedPhrases.length > 0
    ? new RegExp(
        `(?<![A-Za-z0-9_/'’-])(${sortedPhrases.map(escapeRegexChars).join('|')})(?![A-Za-z0-9_-])`,
        'gi'
      )
    : null;
}

export function registerOpponentPlayersForInlineLinks(players = null, teamAbbr = null) {
  const cleanTeam = String(teamAbbr || '').trim().toUpperCase();
  if (!cleanTeam || !Array.isArray(players) || players.length === 0) {
    opponentInlineTeamAbbr = null;
    opponentInlineByLowerPhrase = new Map();
    opponentInlineRegex = null;
    return;
  }
  const { phraseMap } = buildPlayerPhraseEntries(players);
  // Active team players always take precedence on name collisions
  for (const k of inlinePlayerByLowerPhrase.keys()) {
    phraseMap.delete(k);
  }
  opponentInlineTeamAbbr = cleanTeam;
  opponentInlineByLowerPhrase = phraseMap;
  opponentInlineRegex = buildInlinePhraseRegex(phraseMap);
}

export function clearOpponentPlayersForInlineLinks() {
  opponentInlineTeamAbbr = null;
  opponentInlineByLowerPhrase = new Map();
  opponentInlineRegex = null;
}

function normalizePlayerCanon(name = '') {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(?:jr\.?|sr\.?|ii|iii|iv|v)\b\.?/gi, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

function escapeRegexChars(str = '') {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function registerRosterPlayersForInlineLinks(players = null, { teamAbbr = null, activeTeamAbbr = null } = {}) {
  const resolvedActive = String(activeTeamAbbr || getActiveTeamConfig()?.abbr || 'SF').trim().toUpperCase();
  const nextTeam = String(teamAbbr || resolvedActive).trim().toUpperCase();
  if (!Array.isArray(players) || players.length === 0) {
    if (nextTeam !== resolvedActive) {
      cachedRosterArrayRef = null;
      cachedRosterTeamAbbr = nextTeam;
      cachedActiveTeamAbbr = resolvedActive;
      inlinePlayerRegex = null;
      inlinePlayerByLowerPhrase = new Map();
      rosterByCanonKey = new Map();
    }
    return;
  }
  if (
    players === cachedRosterArrayRef &&
    nextTeam === cachedRosterTeamAbbr &&
    resolvedActive === cachedActiveTeamAbbr &&
    inlinePlayerRegex
  ) {
    return;
  }
  cachedRosterArrayRef = players;
  cachedRosterTeamAbbr = nextTeam;
  cachedActiveTeamAbbr = resolvedActive;

  const phraseMap = new Map();
  const canonMap = new Map();

  for (const p of players) {
    if (!p?.id || !p?.name) continue;
    const full = String(p.name).trim();
    if (!full.includes(' ') || full.length < 6) continue;
    const entry = { id: String(p.id), name: full };

    const ck = normalizePlayerCanon(full);
    if (ck && !canonMap.has(ck)) canonMap.set(ck, entry);

    const variants = new Set([
      full,
      full.replace(/'/g, '’'),
      full.replace(/’/g, "'")
    ]);
    const collapsedFull = full.replace(/\b([A-Za-z])\.\s*([A-Za-z])\.(?=\s|$)/g, '$1$2');
    if (collapsedFull.includes(' ') && collapsedFull.length >= 6) {
      variants.add(collapsedFull);
    }
    const withoutSuffix = full.replace(/,?\s+\b(?:Jr\.?|Sr\.?|II|III|IV|V)\b\.?$/i, '').trim();
    if (withoutSuffix.includes(' ') && withoutSuffix.length >= 6) {
      variants.add(withoutSuffix);
      variants.add(withoutSuffix.replace(/'/g, '’'));
      const collapsedNoSuffix = withoutSuffix.replace(/\b([A-Za-z])\.\s*([A-Za-z])\.(?=\s|$)/g, '$1$2');
      if (collapsedNoSuffix.includes(' ') && collapsedNoSuffix.length >= 6) {
        variants.add(collapsedNoSuffix);
      }
    }

    for (const v of variants) {
      const lower = v.toLowerCase();
      if (!phraseMap.has(lower)) {
        phraseMap.set(lower, { phrase: v, ...entry });
      }
    }
  }

  const sortedPhrases = [...phraseMap.values()]
    .map(x => x.phrase)
    .sort((a, b) => b.length - a.length);

  inlinePlayerByLowerPhrase = phraseMap;
  rosterByCanonKey = canonMap;
  inlinePlayerRegex =
    sortedPhrases.length > 0
      ? new RegExp(
          `(?<![A-Za-z0-9_/'’-])(${sortedPhrases.map(escapeRegexChars).join('|')})(?![A-Za-z0-9_-])`,
          'gi'
        )
      : null;
}

export function lookupRosterPlayerByName(name = '') {
  const ck = normalizePlayerCanon(name);
  return ck ? rosterByCanonKey.get(ck) || null : null;
}

export function annotateRosterAndJargonPlainText(
  rawText,
  { maxTerms = 16, maxPlayers = 10, seenKeys = null, seenPlayerIds = null, excludePlayerId = null } = {}
) {
  if (rawText === null || rawText === undefined) return '';
  const text = String(rawText);
  if (!text) return '';

  const usedJargon = seenKeys instanceof Set ? seenKeys : new Set();
  const usedPlayers = seenPlayerIds instanceof Set ? seenPlayerIds : new Set();
  const excl = excludePlayerId != null ? String(excludePlayerId) : null;
  let playerCount = 0;

  const annotateGapWithOpponentAndJargon = segment => {
    if (!segment) return '';
    if (!opponentInlineRegex || !opponentInlineTeamAbbr || playerCount >= maxPlayers) {
      return annotateJargonPlainText(segment, { maxTerms, seenKeys: usedJargon });
    }
    let segOut = '';
    let segLastIdx = 0;
    opponentInlineRegex.lastIndex = 0;
    let om;
    while ((om = opponentInlineRegex.exec(segment)) !== null) {
      const mText = om[1];
      const oStart = om.index;
      const oEnd = oStart + mText.length;
      if (oStart > segLastIdx) {
        segOut += annotateJargonPlainText(segment.slice(segLastIdx, oStart), {
          maxTerms,
          seenKeys: usedJargon
        });
      }
      const oEntry = opponentInlineByLowerPhrase.get(mText.toLowerCase());
      const oKey = oEntry ? `opp:${opponentInlineTeamAbbr}:${oEntry.id || normalizePlayerCanon(oEntry.name)}` : '';
      if (oEntry && oKey && !usedPlayers.has(oKey) && playerCount < maxPlayers) {
        usedPlayers.add(oKey);
        playerCount += 1;
        const pidAttr = oEntry.id && /^\d{4,10}$/.test(oEntry.id) ? ` data-opp-player-id="${esc(oEntry.id)}"` : '';
        const posAttr = oEntry.position ? ` data-opp-player-pos="${esc(oEntry.position)}"` : '';
        segOut += `<span class="inline-player-link" role="button" tabindex="0" data-action="open-opponent-player-sheet" data-opp-team="${esc(opponentInlineTeamAbbr)}"${pidAttr} data-opp-player-name="${esc(oEntry.name)}"${posAttr} aria-label="Open ${esc(oEntry.name)} dossier">${esc(mText)}</span>`;
      } else {
        segOut += annotateJargonPlainText(mText, { maxTerms, seenKeys: usedJargon });
      }
      segLastIdx = oEnd;
    }
    if (segLastIdx < segment.length) {
      segOut += annotateJargonPlainText(segment.slice(segLastIdx), {
        maxTerms,
        seenKeys: usedJargon
      });
    }
    return segOut;
  };

  if (!inlinePlayerRegex) {
    return annotateGapWithOpponentAndJargon(text);
  }

  let lastIdx = 0;
  let out = '';

  inlinePlayerRegex.lastIndex = 0;
  let match;
  while ((match = inlinePlayerRegex.exec(text)) !== null) {
    const matchedText = match[1];
    const mStart = match.index;
    const mEnd = mStart + matchedText.length;

    if (mStart > lastIdx) {
      out += annotateGapWithOpponentAndJargon(text.slice(lastIdx, mStart));
    }

    const pEntry = inlinePlayerByLowerPhrase.get(matchedText.toLowerCase());
    if (
      pEntry &&
      pEntry.id !== excl &&
      !usedPlayers.has(pEntry.id) &&
      playerCount < maxPlayers
    ) {
      usedPlayers.add(pEntry.id);
      playerCount += 1;
      if (cachedRosterTeamAbbr && cachedActiveTeamAbbr && cachedRosterTeamAbbr !== cachedActiveTeamAbbr) {
        out += `<span class="inline-player-link" role="button" tabindex="0" data-action="open-opponent-player-sheet" data-opp-team="${esc(cachedRosterTeamAbbr)}" data-opp-player-id="${esc(pEntry.id)}" data-opp-player-name="${esc(pEntry.name)}" aria-label="Open ${esc(pEntry.name)} dossier">${esc(matchedText)}</span>`;
      } else {
        out += `<span class="inline-player-link" role="button" tabindex="0" data-action="open-player-sheet" data-player-id="${esc(pEntry.id)}" aria-label="Open ${esc(pEntry.name)} dossier">${esc(matchedText)}</span>`;
      }
    } else {
      out += annotateGapWithOpponentAndJargon(matchedText);
    }

    lastIdx = mEnd;
  }

  if (lastIdx < text.length) {
    out += annotateGapWithOpponentAndJargon(text.slice(lastIdx));
  }

  return out;
}

export const escJargon = annotateRosterAndJargonPlainText;

function getKnownSourceOutletUrl(label = '') {
  const key = String(label || '').trim().toLowerCase();
  const team = getActiveTeamConfig();
  if (key === 'nfl mock draft db' || key === 'nfl mock draft database') {
    const now = new Date();
    const draftYr = now.getUTCMonth() >= 4 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
    return buildMockDraftTeamUrl(draftYr, team.otcSlug);
  }
  if (key === 'cbs sports') return 'https://www.cbssports.com/nfl/draft/';
  if (key === 'espn') return `https://www.espn.com/nfl/team/_/name/${team.espnAbbr}/${team.otcSlug}`;
  if (key === 'overthecap') return `https://overthecap.com/salary-cap/${team.otcSlug}`;
  if (key === 'tankathon') return `https://www.tankathon.com/nfl/${team.slug}`;
  return null;
}

export function renderReporterSourceLinksHtml(sourcesInput, fallbackUrl = null) {
  const safeFallback = sanitizeExternalUrl(fallbackUrl, null);
  if (Array.isArray(sourcesInput)) {
    const names = sourcesInput.map(s => String(s || '').trim()).filter(Boolean);
    if (names.length === 0) return '';
    return names
      .map(label => {
        const rep = resolveReporterFromNameOrHandle(label);
        const outletUrl = getKnownSourceOutletUrl(label);
        const href = sanitizeExternalUrl(rep?.xUrl || outletUrl || safeFallback, null);
        return href
          ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" class="ext-link" style="font-size:inherit">${esc(label)} ${iconSvg('externalLink', 9)}</a>`
          : esc(label);
      })
      .join(', ');
  }

  const raw = String(sourcesInput || '').trim();
  if (!raw) return '';
  const tokens = raw.split(/(\s*(?:,|&)\s*)/);
  return tokens
    .map((tok, idx) => {
      if (idx % 2 === 1) return esc(tok);
      const label = tok.trim();
      if (!label) return '';
      const rep = resolveReporterFromNameOrHandle(label);
      const outletUrl = getKnownSourceOutletUrl(label);
      const href = sanitizeExternalUrl(rep?.xUrl || outletUrl || safeFallback, null);
      return href
        ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" class="ext-link" style="font-size:inherit">${esc(label)} ${iconSvg('externalLink', 9)}</a>`
        : esc(label);
    })
    .join('');
}

export function buildEspnNflTeamUrl(abbr = 'SF') {
  const clean = String(abbr || 'SF').toUpperCase().trim();
  const slugMap = {
    ARI: 'ari/arizona-cardinals',
    ATL: 'atl/atlanta-falcons',
    BAL: 'bal/baltimore-ravens',
    BUF: 'buf/buffalo-bills',
    CAR: 'car/carolina-panthers',
    CHI: 'chi/chicago-bears',
    CIN: 'cin/cincinnati-bengals',
    CLE: 'cle/cleveland-browns',
    DAL: 'dal/dallas-cowboys',
    DEN: 'den/denver-broncos',
    DET: 'det/detroit-lions',
    GB: 'gb/green-bay-packers',
    HOU: 'hou/houston-texans',
    IND: 'ind/indianapolis-colts',
    JAX: 'jax/jacksonville-jaguars',
    KC: 'kc/kansas-city-chiefs',
    LAC: 'lac/los-angeles-chargers',
    LAR: 'lar/los-angeles-rams',
    LV: 'lv/las-vegas-raiders',
    MIA: 'mia/miami-dolphins',
    MIN: 'min/minnesota-vikings',
    NE: 'ne/new-england-patriots',
    NO: 'no/new-orleans-saints',
    NYG: 'nyg/new-york-giants',
    NYJ: 'nyj/new-york-jets',
    PHI: 'phi/philadelphia-eagles',
    PIT: 'pit/pittsburgh-steelers',
    SEA: 'sea/seattle-seahawks',
    SF: 'sf/san-francisco-49ers',
    TB: 'tb/tampa-bay-buccaneers',
    TEN: 'ten/tennessee-titans',
    WAS: 'wsh/washington-commanders',
    WSH: 'wsh/washington-commanders'
  };
  const path = slugMap[clean] || `${toEspnTeamSlug(clean)}/${toEspnTeamSlug(clean)}`;
  return `https://www.espn.com/nfl/team/_/name/${path}`;
}

export function esc(str = '') {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Escapes tweet / Bluesky body text while preserving author carriage returns (`\n` / `\n\n`)
 * inside a dedicated inline `<span class="tweet-preserved-text">` (`white-space: pre-line`)
 * so outer HTML template indentation never introduces unwanted blank lines and trailing icons stay inline.
 */
export function renderPreservedTweetTextHtml(text = '') {
  const str = String(text ?? '');
  if (!str) return '';
  if (!str.includes('\n')) return esc(str);
  return `<span class="tweet-preserved-text">${esc(str)}</span>`;
}

const TWEET_INLINE_URL_TOKEN_RE =
  /(?:https?:\/\/[^\s<>"'()]+|(?:www\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9-]{2,})+\/[^\s<>"'()]*)/gi;

function stripProtocolAndWww(u = '') {
  return String(u || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .toLowerCase();
}

function canonicalTweetUrlCompare(u = '') {
  return stripProtocolAndWww(u).replace(/\/+$/, '');
}

/**
 * Finds all directly clickable inline URL spans `[{ start, end, displayText, url }]` inside
 * a tweet's display text using (1) saved Bluesky facet / X `entities.urls` metadata (`item.inlineLinks`),
 * (2) `item.externalUrl` prefix-matching for truncated Bluesky/X display strings (`www.nytimes.com/athletic/781...`),
 * and (3) complete non-truncated URLs written directly in the tweet text.
 */
export function resolveTweetInlineLinks(displayText = '', { item = null, tweetUrl = '' } = {}) {
  const str = String(displayText ?? '');
  if (!str) return [];

  const normTweetUrl = canonicalTweetUrlCompare(tweetUrl || item?.url || '');
  const candidateUrls = [];
  const rawInlineLinks = Array.isArray(item?.inlineLinks) ? item.inlineLinks : [];
  for (const entry of rawInlineLinks) {
    if (!entry || !entry.url) continue;
    const safe = sanitizeTweetInlineLinkUrl(entry.url, null);
    if (!safe) continue;
    if (normTweetUrl && canonicalTweetUrlCompare(safe) === normTweetUrl) continue;
    candidateUrls.push({ text: String(entry.text || '').trim(), url: safe });
  }
  if (item?.externalUrl) {
    const safeExt = sanitizeTweetInlineLinkUrl(item.externalUrl, null);
    if (
      safeExt &&
      (!normTweetUrl || canonicalTweetUrlCompare(safeExt) !== normTweetUrl) &&
      !candidateUrls.some(c => c.url === safeExt)
    ) {
      candidateUrls.push({ text: '', url: safeExt });
    }
  }

  const matches = [];
  const usedRanges = [];
  const overlapsExisting = (s, e) => usedRanges.some(([rs, re]) => s < re && e > rs);

  // 1. Exact text matches from `item.inlineLinks` (e.g. Bluesky facet byte slices & X display_url)
  for (const cand of candidateUrls) {
    if (!cand.text || cand.text.length < 4) continue;
    let searchFrom = 0;
    while (searchFrom < str.length) {
      const idx = str.indexOf(cand.text, searchFrom);
      if (idx === -1) break;
      const end = idx + cand.text.length;
      if (!overlapsExisting(idx, end)) {
        usedRanges.push([idx, end]);
        matches.push({ start: idx, end, displayText: cand.text, url: cand.url });
        break;
      }
      searchFrom = idx + 1;
    }
  }

  // 2. Regex scan for URLs / truncated domain-path tokens directly in display text
  TWEET_INLINE_URL_TOKEN_RE.lastIndex = 0;
  let m;
  while ((m = TWEET_INLINE_URL_TOKEN_RE.exec(str)) !== null) {
    let token = m[0];
    const start = m.index;
    // Strip trailing sentence punctuation UNLESS it's a Bluesky/X truncation ellipsis (`...` or `…`)
    while (token.length > 0 && !/(?:\.{3}|…)$/.test(token) && /[.,;:!?\])"'”’]$/.test(token)) {
      token = token.slice(0, -1);
    }
    const end = start + token.length;
    if (!token || end <= start || overlapsExisting(start, end)) continue;

    // Ignore social self-handles or bare TLD noise
    if (/^@[a-z0-9_.-]+$/i.test(token)) continue;
    const isTruncated = /(?:\.{3}|…)$/.test(token);
    const strippedPrefix = stripProtocolAndWww(token.replace(/(?:\.{3}|…)+$/, ''));

    let resolvedUrl = null;
    if (strippedPrefix.length >= 6) {
      const matchedCand = candidateUrls.find(c => {
        const candNorm = stripProtocolAndWww(c.url);
        return candNorm === strippedPrefix || candNorm.startsWith(strippedPrefix);
      });
      if (matchedCand) {
        resolvedUrl = matchedCand.url;
      }
    }

    if (!resolvedUrl && !isTruncated) {
      const withScheme = /^https?:\/\//i.test(token) ? token : `https://${token}`;
      const safe = sanitizeTweetInlineLinkUrl(withScheme, null);
      if (safe && (!normTweetUrl || canonicalTweetUrlCompare(safe) !== normTweetUrl)) {
        // Require a realistic public TLD for schemeless domain/path matches
        if (/^https?:\/\//i.test(token) || /\.(?:com|org|net|co|io|tv|gov|edu|app|news|fm|football|us|uk|ca|media|sports)\//i.test(token)) {
          resolvedUrl = safe;
        }
      }
    }

    if (resolvedUrl) {
      usedRanges.push([start, end]);
      matches.push({ start, end, displayText: token, url: resolvedUrl });
    }
  }

  matches.sort((a, b) => a.start - b.start);
  return matches;
}

/**
 * Renders a tweet's body so that:
 * - Any inline link inside the tweet (e.g. `www.nytimes.com/athletic/781...`, `open.spotify.com/...`,
 *   `espn.com/...`) is its own direct `<a>` navigating straight to the linked article/destination.
 * - Any non-linked part of the tweet text navigates to the parent tweet (`tweetUrl`).
 * - Guarantees ZERO nested `<a>` tags while preserving original carriage returns (`\n`).
 */
export function renderTweetBodyWithInlineLinksHtml(
  displayText = '',
  {
    tweetUrl = '',
    item = null,
    linkClass = 'ext-link wire-headline-link',
    markReadKey = '',
    showExternalIcon = true,
    iconSize = 11
  } = {}
) {
  const str = String(displayText ?? '');
  if (!str) return '';
  const hasValidTweetUrl = Boolean(tweetUrl && tweetUrl !== '#');
  const readAttr = markReadKey ? ` data-mark-read-key="${esc(markReadKey)}"` : '';
  const inlineMatches = resolveTweetInlineLinks(str, { item, tweetUrl: hasValidTweetUrl ? tweetUrl : '' });

  // Fast path: no inline links -> render identical single anchor or plain text
  if (inlineMatches.length === 0) {
    const extIconHtml = showExternalIcon && hasValidTweetUrl ? ` <span class="wire-inline-ext">${iconSvg('externalLink', iconSize)}</span>` : '';
    return hasValidTweetUrl
      ? `<a href="${esc(tweetUrl)}" target="_blank" rel="noopener noreferrer" class="${esc(linkClass)}"${readAttr}>${renderPreservedTweetTextHtml(str)}${extIconHtml}</a>`
      : renderPreservedTweetTextHtml(str);
  }

  const parts = [];
  let cursor = 0;
  let lastTextSegmentIdx = -1;

  for (const m of inlineMatches) {
    if (m.start > cursor) {
      parts.push({ kind: 'text', value: str.slice(cursor, m.start) });
      if (str.slice(cursor, m.start).trim()) lastTextSegmentIdx = parts.length - 1;
    }
    parts.push({ kind: 'link', value: m.displayText, url: m.url });
    cursor = m.end;
  }
  if (cursor < str.length) {
    parts.push({ kind: 'text', value: str.slice(cursor) });
    if (str.slice(cursor).trim()) lastTextSegmentIdx = parts.length - 1;
  }

function formatCleanInlineLinkDisplay(displayText = '', resolvedUrl = '') {
  const raw = String(displayText || '').trim();
  const isRawUrlText = /^(?:https?:\/\/|www\.)/i.test(raw) || /^[a-z0-9.-]+\.[a-z]{2,}\/\S+$/i.test(raw);
  if (!isRawUrlText) return raw;
  const clean = raw
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/+$/, '');
  if (clean.length <= 42) return clean;
  return `${clean.slice(0, 39)}…`;
}

  const innerHtml = parts
    .map((part, idx) => {
      if (part.kind === 'link') {
        const cleanLabel = formatCleanInlineLinkDisplay(part.value, part.url);
        const inlineIcon = `<span class="wire-inline-ext is-link-icon">${iconSvg('externalLink', Math.min(10, iconSize))}</span>`;
        return `<a href="${esc(part.url)}" target="_blank" rel="noopener noreferrer" class="tweet-inline-url-link" data-tweet-inline-link="true"${readAttr} title="${esc(part.url)}">${esc(cleanLabel)}${inlineIcon}</a>`;
      }
      if (!part.value.trim()) {
        return esc(part.value);
      }
      if (!hasValidTweetUrl) {
        return esc(part.value);
      }
      const trailingIcon =
        showExternalIcon && idx === lastTextSegmentIdx && lastTextSegmentIdx === parts.length - 1
          ? ` <span class="wire-inline-ext">${iconSvg('externalLink', iconSize)}</span>`
          : '';
      return `<a href="${esc(tweetUrl)}" target="_blank" rel="noopener noreferrer" class="${esc(linkClass)} tweet-text-segment-link" data-tweet-text-segment="true"${readAttr}>${esc(part.value)}${trailingIcon}</a>`;
    })
    .join('');

  return `<span class="tweet-rich-body${str.includes('\n') ? ' tweet-preserved-text' : ''}" data-tweet-has-inline-links="true">${innerHtml}</span>`;
}

/**
 * Renders a tweet body with inline clickable URLs AND progressive "Show more" / "Show less"
 * expansion for long tweets (>295 chars) — matching X/Twitter's clean reading cadence.
 */
export function renderExpandableTweetBodyHtml(
  rawFullText = '',
  {
    tweetUrl = '',
    item = null,
    linkClass = 'ext-link wire-headline-link',
    markReadKey = '',
    showExternalIcon = true,
    iconSize = 11,
    allowExpand = true
  } = {}
) {
  const split = allowExpand
    ? splitTweetTextForExpandableDisplay(rawFullText)
    : { isTruncated: false, previewText: String(rawFullText || ''), fullText: String(rawFullText || '') };
  if (!split.fullText) return '';
  if (!split.isTruncated) {
    return renderTweetBodyWithInlineLinksHtml(split.fullText, {
      tweetUrl,
      item,
      linkClass,
      markReadKey,
      showExternalIcon,
      iconSize
    });
  }
  const previewHtml = renderTweetBodyWithInlineLinksHtml(split.previewText, {
    tweetUrl,
    item,
    linkClass,
    markReadKey,
    showExternalIcon: false,
    iconSize
  });
  const fullHtml = renderTweetBodyWithInlineLinksHtml(split.fullText, {
    tweetUrl,
    item,
    linkClass,
    markReadKey,
    showExternalIcon,
    iconSize
  });
  return `<span class="is-expandable-summary is-expandable-tweet" data-expandable-summary="collapsed"><span class="wire-summary-preview" data-summary-preview>${previewHtml} <button type="button" class="wire-summary-toggle-btn" data-action="toggle-wire-summary" aria-expanded="false">Show more</button></span><span class="wire-summary-full" data-summary-full hidden>${fullHtml} <button type="button" class="wire-summary-toggle-btn" data-action="toggle-wire-summary" aria-expanded="true">Show less</button></span></span>`;
}

/**
 * Extracts a crisp display domain (`espn.com`, `ninersnation.com`) from any HTTPS URL.
 */
export function extractCleanLinkDomain(rawUrl = '') {
  try {
    return new URL(String(rawUrl || '').trim()).hostname.toLowerCase().replace(/^(?:www|m|amp)\./, '');
  } catch {
    return '';
  }
}

/**
 * Renders a full-width X/Twitter-style ~16:9 media card directly below card text in Rich mode:
 * - For articles (`kind === 'article'`): direct clickable `<a>` straight to the article with a
 *   clean frosted domain pill (`espn.com ↗`) at bottom-left.
 * - For single-photo tweets (`kind === 'tweet-photo'`): tap-to-maximize lightbox `<button>`.
 */
export function renderRichFeedMediaCardHtml(
  visual = null,
  {
    kind = 'article', // 'article' | 'tweet-photo'
    href = '',
    domainLabel = '',
    eager = false,
    markReadKey = '',
    multiPhotoCount = 0,
    galleryUrls = null
  } = {}
) {
  if (!visual || visual.kind !== 'editorial' || !visual.src) return '';
  const loadAttr = eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy" fetchpriority="low"';
  const readAttr = markReadKey ? ` data-mark-read-key="${esc(markReadKey)}"` : '';
  const altText = visual.alt || `${getActiveTeamConfig().nickname} editorial photo`;

  if (kind === 'article') {
    const safeHref = sanitizeExternalUrl(href, null);
    const domainPill = domainLabel
      ? `<span class="rich-feed-domain-pill"><span>${esc(domainLabel)}</span>${iconSvg('externalLink', 10)}</span>`
      : '';
    const stageHtml = `
      <span class="rich-feed-media-stage">
        <img src="${esc(visual.src)}" ${visual.fallbackSrc ? `data-fallback-src="${esc(visual.fallbackSrc)}"` : ''} alt="${esc(altText)}" class="rich-feed-media-img" width="640" height="360" ${loadAttr} decoding="async" />
        ${domainPill}
      </span>
    `;
    if (safeHref) {
      return `<a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer" class="rich-feed-media-card is-article-media" data-rich-feed-media="article"${readAttr}>${stageHtml}</a>`;
    }
    return `<div class="rich-feed-media-card is-article-media" data-rich-feed-media="article">${stageHtml}</div>`;
  }

  const lb = resolveLightboxFullImageUrl(visual.src, visual.rawUrl || visual.fallbackSrc || '');
  const galleryAttr = Array.isArray(galleryUrls) && galleryUrls.length > 1 ? buildLightboxGalleryAttr(galleryUrls) : '';
  const countBadge =
    multiPhotoCount > 1
      ? `<span class="salient-thumb-photo-count mono" aria-label="${esc(`${multiPhotoCount} images`)}">${multiPhotoCount}</span>`
      : '';
  return `
    <button type="button" class="rich-feed-media-card is-tweet-photo is-lightbox-trigger" data-rich-feed-media="tweet-photo" data-action="open-image-lightbox" data-lightbox-src="${esc(lb.fullSrc || visual.src)}" data-lightbox-fallback="${esc(lb.fallbackSrc || visual.src)}" data-lightbox-alt="${esc(altText)}" data-lightbox-kind="editorial"${galleryAttr} aria-label="${esc(`Maximize image: ${altText}`)}"${readAttr}>
      <span class="rich-feed-media-stage">
        <img src="${esc(visual.src)}" ${visual.fallbackSrc ? `data-fallback-src="${esc(visual.fallbackSrc)}"` : ''} alt="${esc(altText)}" class="rich-feed-media-img" width="640" height="360" ${loadAttr} decoding="async" />
        ${countBadge}
      </span>
    </button>
  `;
}

/**
 * Renders a sleek X/Twitter-style nested Quote-Post card for retweets & quote-posts,
 * ensuring any embedded article URL or inline link inside the quoted post is directly clickable
 * in a single tap without ever bouncing through Bluesky or X first.
 */
export function renderQuotedPostCardHtml(
  quotedPost = null,
  { markReadKey = '', parentShownExtUrl = '', eager = false, showMedia = true } = {}
) {
  if (!quotedPost || typeof quotedPost !== 'object') return '';
  const qText = String(quotedPost.text || '').trim();
  const qAuthor = String(quotedPost.author || quotedPost.authorHandle || '').trim();
  const qHandle = String(quotedPost.authorHandle || '').trim();
  const qPostUrl = sanitizeExternalUrl(quotedPost.url, null);
  const qExtUrl = sanitizeExternalUrl(quotedPost.externalUrl, null);
  const norm = u => String(u || '').replace(/^https?:\/\/(?:www\.|m\.)/i, 'https://').replace(/\/+$/, '').toLowerCase();
  const hasDistinctExt = Boolean(qExtUrl && (!parentShownExtUrl || norm(qExtUrl) !== norm(parentShownExtUrl)));

  if (!qText && !hasDistinctExt) return '';

  const readAttr = markReadKey ? ` data-mark-read-key="${esc(markReadKey)}"` : '';
  const qDomain = hasDistinctExt ? extractCleanLinkDomain(qExtUrl) : '';
  const qImg = showMedia && quotedPost.imageUrl && /^https:\/\//i.test(quotedPost.imageUrl) ? quotedPost.imageUrl : '';
  const optImg = qImg ? optimizeImageUrlForSlot(qImg, 'hero') : { src: '', fallbackSrc: '' };
  const loadAttr = eager ? 'loading="eager"' : 'loading="lazy"';

  const mediaHtml = optImg.src
    ? hasDistinctExt
      ? `<a href="${esc(qExtUrl)}" target="_blank" rel="noopener noreferrer" class="quoted-post-media-link"${readAttr}>
           <img src="${esc(optImg.src)}" ${optImg.fallbackSrc ? `data-fallback-src="${esc(optImg.fallbackSrc)}"` : ''} alt="${esc(quotedPost.externalTitle || qAuthor || 'Quoted media')}" class="quoted-post-media-img" width="560" height="315" ${loadAttr} decoding="async" />
         </a>`
      : `<button type="button" class="quoted-post-media-link is-lightbox-trigger" data-action="open-image-lightbox" data-lightbox-src="${esc(resolveLightboxFullImageUrl(optImg.src, optImg.fallbackSrc || qImg).fullSrc || optImg.src)}" data-lightbox-fallback="${esc(optImg.fallbackSrc || optImg.src)}" data-lightbox-alt="${esc(qText.slice(0, 120) || 'Quoted photo')}" aria-label="Maximize quoted photo"${readAttr}>
           <img src="${esc(optImg.src)}" ${optImg.fallbackSrc ? `data-fallback-src="${esc(optImg.fallbackSrc)}"` : ''} alt="${esc(qAuthor || 'Quoted photo')}" class="quoted-post-media-img" width="560" height="315" ${loadAttr} decoding="async" />
         </button>`
    : '';

  const directExtBarHtml = hasDistinctExt
    ? `<a href="${esc(qExtUrl)}" target="_blank" rel="noopener noreferrer" class="quoted-post-direct-link" data-quoted-direct-article="true"${readAttr}>
         <span class="quoted-post-direct-title">${esc(quotedPost.externalTitle || `Open article on ${qDomain || 'source'}`)}</span>
         <span class="quoted-post-direct-meta">${iconSvg('globe', 10)}<span>${esc(qDomain || 'Article')}</span><span class="quoted-post-direct-cta">Read ${iconSvg('externalLink', 10)}</span></span>
       </a>`
    : '';

  const headerAuthorHtml = qAuthor
    ? qPostUrl
      ? `<a href="${esc(qPostUrl)}" target="_blank" rel="noopener noreferrer" class="quoted-post-author-link"${readAttr}><strong>${esc(qAuthor)}</strong>${qHandle && qHandle.toLowerCase() !== qAuthor.toLowerCase() ? ` <span class="quoted-post-handle">${esc(qHandle)}</span>` : ''}</a>`
      : `<span class="quoted-post-author-link"><strong>${esc(qAuthor)}</strong>${qHandle && qHandle.toLowerCase() !== qAuthor.toLowerCase() ? ` <span class="quoted-post-handle">${esc(qHandle)}</span>` : ''}</span>`
    : '';

  return `
    <div class="quoted-post-card" data-quoted-post-card="true">
      ${headerAuthorHtml ? `<div class="quoted-post-header">${headerAuthorHtml}</div>` : ''}
      ${
        qText
          ? `<div class="quoted-post-body">${renderTweetBodyWithInlineLinksHtml(qText, {
              tweetUrl: hasDistinctExt ? qExtUrl : qPostUrl || '',
              item: quotedPost,
              linkClass: 'quoted-post-text-link',
              markReadKey,
              showExternalIcon: false,
              iconSize: 10
            })}</div>`
          : ''
      }
      ${mediaHtml}
      ${directExtBarHtml}
    </div>
  `;
}

function buildLightboxGalleryAttr(photoUrls = []) {
  const resolved = (Array.isArray(photoUrls) ? photoUrls : [])
    .map(u => resolveLightboxFullImageUrl(u).fullSrc)
    .filter(Boolean)
    .slice(0, 6);
  if (resolved.length <= 1) return '';
  return ` data-lightbox-gallery="${esc(JSON.stringify(resolved))}"`;
}

/**
 * Renders 1 to 4 inline social photos (All-22 film stills, comparison frames, scatter charts,
 * or multi-image beat posts from Bluesky / X) in a crisp, responsive layout:
 * - 1 image: full-width `object-fit: contain` box (never crops chart axes or diagrams)
 * - 2 images: side-by-side 2-column grid (matching Bluesky/X side-by-side comparisons)
 * - 3 images: 2-column mosaic (left hero spanning 2 rows + 2 stacked right tiles)
 * - 4+ images: 2x2 grid (with `+N` overflow badge if >4)
 * Each tile opens directly in the full-screen image lightbox with a close `✕` button.
 */
export function renderInlineSocialPhotoGalleryHtml(
  item = {},
  { fallbackHref = '', altText = '', eager = false, markReadKey = '', compact = false } = {}
) {
  const photos = getItemInlineSocialPhotoUrls(item);
  if (photos.length === 0) return '';

  const teamNick = getActiveTeamConfig()?.nickname || 'NFL';
  const safeAlt = String(altText || item?.title || `${teamNick} film photo`)
    .replace(/\s+/g, ' ')
    .trim();
  const loadAttr = eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy" decoding="async"';
  const readAttr = markReadKey ? ` data-mark-read-key="${esc(markReadKey)}"` : '';
  const galleryAttr = buildLightboxGalleryAttr(photos);

  if (photos.length === 1) {
    const rawUrl = photos[0];
    const opt = optimizeImageUrlForSlot(rawUrl, 'chart');
    if (!opt.src) return '';
    const lb = resolveLightboxFullImageUrl(opt.src, opt.fallbackSrc || rawUrl);
    const imgEl = `<img src="${esc(opt.src)}" ${opt.fallbackSrc ? `data-fallback-src="${esc(opt.fallbackSrc)}"` : ''} alt="${esc(safeAlt)}" class="wire-inline-photo-img" ${loadAttr} decoding="async" />`;
    return `<button type="button" class="wire-inline-photo-box is-lightbox-trigger${compact ? ' is-compact' : ''}" data-inline-chart-media="true" data-inline-media-count="1" data-action="open-image-lightbox" data-lightbox-src="${esc(lb.fullSrc || opt.src)}" data-lightbox-fallback="${esc(lb.fallbackSrc || opt.src)}" data-lightbox-alt="${esc(safeAlt)}" aria-label="${esc(`Maximize image: ${safeAlt}`)}"${readAttr}>${imgEl}</button>`;
  }

  const visiblePhotos = photos.slice(0, 4);
  const countClass = `photo-count-${visiblePhotos.length}`;
  const tilesHtml = visiblePhotos
    .map((rawUrl, idx) => {
      const opt = optimizeImageUrlForSlot(rawUrl, 'chart');
      if (!opt.src) return '';
      const lb = resolveLightboxFullImageUrl(opt.src, opt.fallbackSrc || rawUrl);
      const tileAlt = `${safeAlt} (${idx + 1}/${photos.length})`;
      const extraBadge =
        idx === 3 && photos.length > 4
          ? `<span class="wire-inline-photo-more mono" aria-hidden="true">+${photos.length - 4}</span>`
          : '';
      const imgEl = `<img src="${esc(opt.src)}" ${opt.fallbackSrc ? `data-fallback-src="${esc(opt.fallbackSrc)}"` : ''} alt="${esc(tileAlt)}" class="wire-inline-photo-tile-img" ${loadAttr} decoding="async" />${extraBadge}`;
      return `<button type="button" class="wire-inline-photo-tile is-lightbox-trigger" data-inline-photo-tile="${idx}" data-action="open-image-lightbox" data-lightbox-src="${esc(lb.fullSrc || opt.src)}" data-lightbox-fallback="${esc(lb.fallbackSrc || opt.src)}" data-lightbox-alt="${esc(tileAlt)}" data-lightbox-index="${idx}"${galleryAttr} aria-label="${esc(`Maximize image ${idx + 1} of ${photos.length}`)}"${readAttr}>${imgEl}</button>`;
    })
    .filter(Boolean)
    .join('');

  if (!tilesHtml) return '';
  return `<div class="wire-inline-photo-grid ${countClass}${compact ? ' is-compact' : ''}" data-inline-chart-media="true" data-inline-media-count="${photos.length}">${tilesHtml}</div>`;
}

export function formatRelativeAge(isoStr) {
  if (!isoStr) return 'Recently updated';
  const diffMs = Date.now() - new Date(isoStr).getTime();
  if (Number.isNaN(diffMs)) return 'Live';
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
export const relTime = formatRelativeAge;

export function resolvePlayerPlayBadgeLabel(player = null) {
  const h = player?.health || {};
  const explicit = String(h.playBadgeLabel || '').trim();
  if (explicit) return explicit;
  const bucket = String(player?.rosterBucket || 'active').toLowerCase();
  const statusLower = String(h.status || '').toLowerCase();
  if (bucket === 'practice_squad') {
    return statusLower.includes('injured') ? '0% • PS (Injured)' : '0% • Prac. Squad';
  }
  if (bucket === 'suspended' || statusLower.includes('suspended')) return '0% • Suspended';
  if (bucket === 'ir') {
    if (h.isSeasonEnding || statusLower.includes('season')) return '0% • Out for Season';
    if (statusLower.includes('pup')) return '0% • Reserve/PUP';
    if (statusLower.includes('roster exemption')) return '0% • Roster Exemption';
    if (statusLower.includes('left squad')) return '0% • Reinstatement';
    return '0% • IR';
  }
  if (h.isHealthyScratch || statusLower.includes('healthy scratch')) {
    return statusLower.includes('3rd qb') ? 'Inactive • 3rd QB' : 'Healthy Scratch';
  }
  const pct = Number.isFinite(Number(h.playProbabilityPct)) ? Math.round(Number(h.playProbabilityPct)) : 99;
  if (pct >= 85) return `${pct}% • Full Go`;
  if (pct >= 50) return `${pct}% • GTD`;
  if (pct >= 20) return `${pct}% • Long Shot`;
  if (pct > 0) return `${pct}% • Doubtful`;
  return '0% • Out';
}

export function playProbBadgeClass(pct, meta = null) {
  const tier = String(meta?.playTier || meta?.tier || '').toUpperCase();
  const bucket = String(meta?.rosterBucket || '').toLowerCase();
  const label = String(meta?.playBadgeLabel || meta?.badgeLabel || '').toLowerCase();
  if (
    Boolean(meta?.isHealthyScratch) ||
    tier === 'HEALTHY_SCRATCH' ||
    /\bhealthy\s+scratch\b|\bcoach'?s?\s+decision\b|\binactive\s*•\s*3rd\s*qb\b/i.test(label)
  ) {
    return 'badge-scratch';
  }
  if (
    (tier === 'PRACTICE_SQUAD' ||
      bucket === 'practice_squad' ||
      /\bprac\.?\s*squad\b|\bpractice\s+squad\b/i.test(label)) &&
    !/injur|\bout\b|suspend/i.test(label)
  ) {
    return 'badge-neutral';
  }
  const n = Number(pct ?? 0);
  if (n >= 85) return 'badge-positive';
  if (n >= 50) return 'badge-warning';
  if (n >= 20) return 'badge-orange';
  return 'badge-danger';
}

export function rankBadgeClass(rank) {
  const r = Number(rank || 16);
  if (r <= 8) return 'badge-positive';
  if (r <= 18) return 'badge-gold';
  return 'badge-danger';
}

export function renderMarkdownSafe(md = '') {
  const normalizedMd = normalizeMarkdownInlineLinksInText(decodeHtmlEntities(String(md || '')));
  const lines = normalizedMd.split(/\r?\n/);
  const html = [];
  let inList = false;
  const seenJargon = new Set();
  const seenPlayers = new Set();
  const mdLinkSplitRe = new RegExp(`(${MARKDOWN_HTTPS_INLINE_LINK_SOURCE})`, 'g');
  const mdLinkExactRe = new RegExp(`^${MARKDOWN_HTTPS_INLINE_LINK_SOURCE}$`);

  const formatSegmentWithBoldAndJargon = seg => {
    // Parse Markdown inline `[Label](https://...)` links first so AI-cited links never render raw `%20` URLs!
    const linkParts = String(seg || '').split(mdLinkSplitRe);
    // Note: split with nested capturing groups emits extra capture items; iterate via matchAll instead for precision
    if (/\[[^\]]{1,80}\]\(https:\/\//.test(seg || '')) {
      const linkRe = new RegExp(MARKDOWN_HTTPS_INLINE_LINK_SOURCE, 'g');
      let out = '';
      let lastIdx = 0;
      let m;
      while ((m = linkRe.exec(seg)) !== null) {
        if (m.index > lastIdx) {
          out += formatPlainBoldAndJargon(seg.slice(lastIdx, m.index));
        }
        const safeHref = sanitizeExternalUrl(m[2], null);
        const label = decodeHtmlEntities(m[1] || '');
        if (safeHref) {
          out += `<a class="inline-ext-link" href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
        } else {
          out += esc(label);
        }
        lastIdx = m.index + m[0].length;
      }
      if (lastIdx < seg.length) {
        out += formatPlainBoldAndJargon(seg.slice(lastIdx));
      }
      return out;
    }
    return formatPlainBoldAndJargon(seg);
  };

  const formatPlainBoldAndJargon = seg => {
    // Split on **bold** and *italic* markers safely without breaking roster/jargon links or mid-word asterisks
    const parts = String(seg || '').split(/(\*\*[^*]+\*\*|\*(?!\s)[^*\n]+?(?<!\s)\*)/g);
    return parts
      .map(part => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return `<strong>${annotateRosterAndJargonPlainText(part.slice(2, -2), {
            maxTerms: 4,
            maxPlayers: 4,
            seenKeys: seenJargon,
            seenPlayerIds: seenPlayers
          })}</strong>`;
        }
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2 && !part.startsWith('**')) {
          return `<em>${annotateRosterAndJargonPlainText(part.slice(1, -1), {
            maxTerms: 4,
            maxPlayers: 4,
            seenKeys: seenJargon,
            seenPlayerIds: seenPlayers
          })}</em>`;
        }
        return annotateRosterAndJargonPlainText(part, {
          maxTerms: 6,
          maxPlayers: 6,
          seenKeys: seenJargon,
          seenPlayerIds: seenPlayers
        });
      })
      .join('');
  };

  const formatInline = text => {
    const codeSplit = String(text || '').split(/(`[^`]+`)/g);
    return codeSplit
      .map(chunk => {
        if (chunk.startsWith('`') && chunk.endsWith('`') && chunk.length > 2) {
          return `<code>${esc(chunk.slice(1, -1))}</code>`;
        }
        return formatSegmentWithBoldAndJargon(chunk);
      })
      .join('');
  };

  const isTableSeparatorLine = l => /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(l);
  const splitTableRowCells = l => {
    const trimmed = String(l || '').trim().replace(/^\|/, '').replace(/\|$/, '');
    return trimmed.split('|').map(c => c.trim());
  };
  const parseTableAlignments = sepLine =>
    splitTableRowCells(sepLine).map(cell => {
      const c = cell.trim();
      if (c.startsWith(':') && c.endsWith(':')) return 'center';
      if (c.endsWith(':')) return 'right';
      return 'left';
    });

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      continue;
    }

    // Markdown pipe table (`| Col A | Col B |` followed by `| :--- | :--- |`)
    if (
      line.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparatorLine(lines[i + 1].trim())
    ) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      const headers = splitTableRowCells(line);
      const alignments = parseTableAlignments(lines[i + 1].trim());
      i += 1; // consume separator row
      const bodyRows = [];
      while (i + 1 < lines.length) {
        const nextLine = lines[i + 1].trim();
        if (!nextLine || !nextLine.includes('|') || isTableSeparatorLine(nextLine)) break;
        bodyRows.push(splitTableRowCells(nextLine));
        i += 1;
      }
      const thHtml = headers
        .map((cell, idx) => {
          const align = alignments[idx] || 'left';
          return `<th style="text-align:${align}">${formatInline(cell)}</th>`;
        })
        .join('');
      const tbHtml = bodyRows
        .map(row => {
          const tds = headers
            .map((_, idx) => {
              const align = alignments[idx] || 'left';
              return `<td style="text-align:${align}">${formatInline(row[idx] ?? '')}</td>`;
            })
            .join('');
          return `<tr>${tds}</tr>`;
        })
        .join('');
      html.push(
        `<div class="md-table-wrap"><table class="md-table"><thead><tr>${thHtml}</tr></thead><tbody>${tbHtml}</tbody></table></div>`
      );
      continue;
    }

    if (line.startsWith('#### ')) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push(`<h4>${formatInline(line.slice(5))}</h4>`);
    } else if (line.startsWith('### ')) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push(`<h3>${formatInline(line.slice(4))}</h3>`);
    } else if (line.startsWith('## ')) {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push(`<h3>${formatInline(line.slice(3))}</h3>`);
    } else if (line.startsWith('* ') || line.startsWith('- ')) {
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${formatInline(line.slice(2))}</li>`);
    } else if (/^\d+\.\s+/.test(line)) {
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${formatInline(line.replace(/^\d+\.\s+/, ''))}</li>`);
    } else {
      if (inList) {
        html.push('</ul>');
        inList = false;
      }
      html.push(`<p style="margin:6px 0">${formatInline(line)}</p>`);
    }
  }
  if (inList) html.push('</ul>');
  return `<div class="md-report">${html.join('')}</div>`;
}

const TEAM_LOGO_SLUGS = {
  WAS: 'wsh',
  WSH: 'wsh',
  LAR: 'lar',
  LA: 'lar',
  LV: 'lv',
  OAK: 'lv',
  SF: 'sf',
  SFO: 'sf',
  GB: 'gb',
  NO: 'no',
  NE: 'ne',
  TB: 'tb',
  KC: 'kc',
  JAX: 'jax',
  JAC: 'jax'
};

export function espnTeamLogoUrl(abbr = '', explicitUrl = '') {
  if (explicitUrl && /^https:\/\//i.test(explicitUrl)) return explicitUrl;
  const clean = String(abbr || getActiveTeamConfig()?.abbr || 'NFL').toUpperCase().trim();
  const slug = TEAM_LOGO_SLUGS[clean] || clean.toLowerCase();
  return `https://a.espncdn.com/i/teamlogos/nfl/500/${encodeURIComponent(slug)}.png`;
}

export function playerInitials(name = '') {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return getActiveTeamConfig()?.abbr || 'NFL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function renderPlayerAvatarHtml(player = {}, size = 40, opts = {}) {
  const { showJerseyBadge = false, hero = false, eager = hero, extraClass = '' } = opts;
  const rawUrl = String(player?.headshotUrl || '').trim();
  const optImg = /^https:\/\//i.test(rawUrl)
    ? optimizeImageUrlForSlot(rawUrl, hero ? 'hero' : 'avatar')
    : { src: '', fallbackSrc: '' };
  const hasValidUrl = Boolean(optImg.src);
  const fallbackLabel =
    !showJerseyBadge && player?.jersey != null
      ? `#${player.jersey}`
      : playerInitials(player?.name || '');
  const loadAttr = eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';

  return `
    <span class="player-avatar ${hero ? 'hero-avatar' : ''} ${hasValidUrl ? '' : 'no-photo'} ${extraClass}" style="--av-size:${Number(size)}px">
      <span class="player-avatar-fallback mono" aria-hidden="true">${esc(fallbackLabel)}</span>
      ${
        hasValidUrl
          ? `<img class="player-avatar-img" src="${esc(optImg.src)}" ${optImg.fallbackSrc ? `data-fallback-src="${esc(optImg.fallbackSrc)}"` : ''} alt="${esc(player?.name || 'Player')}" width="${Number(size)}" height="${Number(size)}" ${loadAttr} decoding="async" />`
          : ''
      }
      ${
        showJerseyBadge && player?.jersey != null
          ? `<span class="player-avatar-num mono">#${player.jersey}</span>`
          : ''
      }
    </span>
  `;
}

export function renderTeamLogoHtml(abbr = '', logoUrl = '', size = 24, extraClass = '', { eager = false } = {}) {
  const activeAbbr = getActiveTeamConfig()?.abbr || 'NFL';
  const cleanAbbr = String(abbr || 'NFL').toUpperCase().trim();
  const isPlaceholderAbbr = /^(?:TBD|NFL|OPP|BYE|NFC|AFC)$/.test(cleanAbbr);
  const hasExplicitHttpLogo = Boolean(logoUrl && /^https:\/\//i.test(String(logoUrl).trim()));
  if (isPlaceholderAbbr && !hasExplicitHttpLogo) {
    return `
      <span class="team-logo-wrap img-error no-logo-img ${extraClass}" style="--logo-size:${Number(size)}px">
        <span class="team-logo-fallback mono" aria-hidden="true">${esc(cleanAbbr === 'BYE' ? activeAbbr : cleanAbbr)}</span>
      </span>
    `;
  }
  const resolved = espnTeamLogoUrl(cleanAbbr, logoUrl);
  const optLogo = optimizeImageUrlForSlot(resolved, 'logo');
  const imgSrc = optLogo.src || resolved;
  const loadAttr = eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
  return `
    <span class="team-logo-wrap ${extraClass}" style="--logo-size:${Number(size)}px">
      <span class="team-logo-fallback mono" aria-hidden="true">${esc(cleanAbbr)}</span>
      <img class="team-logo-img" src="${esc(imgSrc)}" ${optLogo.fallbackSrc ? `data-fallback-src="${esc(optLogo.fallbackSrc)}"` : ''} alt="${esc(cleanAbbr)}" width="${Number(size)}" height="${Number(size)}" ${loadAttr} decoding="async" />
    </span>
  `;
}

/**
 * Renders a crisp, latency-optimized right-rail thumbnail across News, Home, Sources,
 * Player Dossiers & Health feeds. Handles all 4 visual tiers:
 * - `editorial`: full-bleed sports photography (`object-fit: cover`, top-weighted focal crop)
 * - `player`: stadium-spotlight transparent headshot with subtle jersey number pill
 * - `matchup`: dual-crest SF × OPP visual badge
 * - `team`: compact 49ers editorial/podium crest badge
 *
 * Uses `asStatic: true` whenever embedded inside an outer `<a>` card to guarantee zero nested `<a>` tags.
 */
export function renderSalientThumbHtml(
  visual,
  {
    href = '',
    size = 'lg', // 'lg' (84px) | 'md' (64px) | 'sm' (48px)
    eager = false,
    asStatic = false,
    extraClass = '',
    markReadKey = '',
    multiPhotoCount = 0,
    galleryUrls = null
  } = {}
) {
  if (!visual || !visual.kind) return '';

  const dim = size === 'sm' ? 48 : size === 'md' ? 64 : 84;
  const sizeCls = size === 'sm' ? 'thumb-sm' : size === 'md' ? 'thumb-md' : 'thumb-lg';
  const loadAttr = eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy" fetchpriority="low"';
  const safeHref = !asStatic && href ? sanitizeExternalUrl(href, null) : null;
  const isZoomablePhoto = visual.kind === 'editorial' || visual.kind === 'player';
  const cls = `raw-item-thumb salient-thumb ${sizeCls} thumb-kind-${esc(visual.kind)}${isZoomablePhoto ? ' is-lightbox-trigger' : ''} ${extraClass}`.trim();

  let innerHtml = '';

  if (visual.kind === 'editorial') {
    const countBadge =
      multiPhotoCount > 1
        ? `<span class="salient-thumb-photo-count mono" aria-label="${esc(`${multiPhotoCount} images`)}">${multiPhotoCount}</span>`
        : '';
    innerHtml = `<img src="${esc(visual.src)}" ${visual.fallbackSrc ? `data-fallback-src="${esc(visual.fallbackSrc)}"` : ''} alt="${esc(visual.alt || `${getActiveTeamConfig().nickname} photo`)}" width="${dim}" height="${dim}" ${loadAttr} decoding="async" />${countBadge}`;
  } else if (visual.kind === 'player') {
    const showJersey = size !== 'sm' && visual.jersey != null && visual.jersey !== '';
    innerHtml = `
      <img class="salient-player-cutout" src="${esc(visual.src)}" ${visual.fallbackSrc ? `data-fallback-src="${esc(visual.fallbackSrc)}"` : ''} alt="${esc(visual.alt || visual.playerName || `${getActiveTeamConfig().nickname} player`)}" width="${dim}" height="${dim}" ${loadAttr} decoding="async" />
      ${showJersey ? `<span class="salient-thumb-chip mono">#${esc(String(visual.jersey))}</span>` : ''}
    `;
  } else if (visual.kind === 'matchup') {
    const crestDim = size === 'sm' ? 20 : size === 'md' ? 26 : 32;
    const activeAbbr = getActiveTeamConfig()?.abbr || 'NFL';
    innerHtml = `
      <span class="salient-matchup-crests" aria-hidden="true">
        <img class="salient-crest sf" src="${esc(visual.sfLogoSrc)}" ${visual.sfLogoFallback ? `data-fallback-src="${esc(visual.sfLogoFallback)}"` : ''} alt="${esc(activeAbbr)}" width="${crestDim}" height="${crestDim}" loading="lazy" decoding="async" />
        <span class="salient-crest-sep"></span>
        <img class="salient-crest opp" src="${esc(visual.oppLogoSrc)}" ${visual.oppLogoFallback ? `data-fallback-src="${esc(visual.oppLogoFallback)}"` : ''} alt="${esc(visual.oppAbbr || 'OPP')}" width="${crestDim}" height="${crestDim}" loading="lazy" decoding="async" />
      </span>
      ${size !== 'sm' ? `<span class="salient-thumb-chip mono">vs ${esc(visual.oppAbbr || 'NFL')}</span>` : ''}
    `;
  } else if (visual.kind === 'team') {
    const crestDim = size === 'sm' ? 24 : size === 'md' ? 30 : 38;
    innerHtml = `
      <img class="salient-team-emblem" src="${esc(visual.sfLogoSrc)}" ${visual.sfLogoFallback ? `data-fallback-src="${esc(visual.sfLogoFallback)}"` : ''} alt="${esc(getActiveTeamConfig().fullName)}" width="${crestDim}" height="${crestDim}" loading="lazy" decoding="async" />
      ${size !== 'sm' && visual.tagLabel ? `<span class="salient-thumb-chip mono">${esc(visual.tagLabel)}</span>` : ''}
    `;
  } else {
    return '';
  }

  if (isZoomablePhoto) {
    const lb = resolveLightboxFullImageUrl(visual.src, visual.rawUrl || visual.fallbackSrc || '');
    const lbAlt = visual.alt || visual.playerName || `${getActiveTeamConfig().nickname} photo`;
    const galleryAttr = visual.kind === 'editorial' && Array.isArray(galleryUrls) && galleryUrls.length > 1
      ? buildLightboxGalleryAttr(galleryUrls)
      : '';
    const lbAttrs = `data-salient-thumb="${esc(visual.kind)}" data-action="open-image-lightbox" data-lightbox-src="${esc(lb.fullSrc || visual.src)}" data-lightbox-fallback="${esc(lb.fallbackSrc || visual.src)}" data-lightbox-alt="${esc(lbAlt)}" data-lightbox-kind="${esc(visual.kind)}"${galleryAttr} aria-label="${esc(`Maximize image: ${lbAlt}`)}"`;
    if (asStatic) {
      return `<span class="${cls}" ${lbAttrs} role="button" tabindex="0">${innerHtml}</span>`;
    }
    return `<button type="button" class="${cls}" ${lbAttrs}>${innerHtml}</button>`;
  }

  if (safeHref) {
    const readAttr = markReadKey ? ` data-mark-read-key="${esc(markReadKey)}"` : '';
    return `<a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer" class="${cls}" data-salient-thumb="${esc(visual.kind)}"${readAttr} aria-hidden="true" tabindex="-1">${innerHtml}</a>`;
  }
  return `<span class="${cls}" data-salient-thumb="${esc(visual.kind)}" aria-hidden="true">${innerHtml}</span>`;
}

/**
 * Renders a sleek, restrained 16:9 / 2.2:1 editorial lead hero photograph for the
 * Daily Top News Brief or #1 Lead Editorial Story in News & Film.
 * Clicking maximizes the photo in the full-screen lightbox.
 */
export function renderSalientHeroBannerHtml(
  hero,
  {
    href = '',
    compact = false,
    creditLabel = '',
    badgeText = '',
    eager = true,
    extraClass = '',
    markReadKey = ''
  } = {}
) {
  if (!hero?.src) return '';
  const loadAttr = eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy" fetchpriority="low"';
  const credit = creditLabel || hero.creditLabel || '';
  const wrapCls = `salient-hero-banner is-lightbox-trigger ${compact ? 'compact' : ''} ${extraClass}`.trim();
  const lb = resolveLightboxFullImageUrl(hero.src, hero.rawUrl || hero.fallbackSrc || '');
  const heroAlt = hero.alt || `${getActiveTeamConfig().nickname} editorial photo`;

  const imgHtml = `
    <img src="${esc(hero.src)}" ${hero.fallbackSrc ? `data-fallback-src="${esc(hero.fallbackSrc)}"` : ''} alt="${esc(heroAlt)}" class="salient-hero-img" width="640" height="${compact ? 290 : 360}" ${loadAttr} decoding="async" />
    <span class="salient-hero-scrim" aria-hidden="true"></span>
    ${
      badgeText || credit
        ? `<span class="salient-hero-meta">
             ${badgeText ? `<span class="salient-hero-badge mono">${esc(badgeText)}</span>` : '<span></span>'}
             ${credit ? `<span class="salient-hero-credit">${esc(credit)}</span>` : ''}
           </span>`
        : ''
    }
  `;

  return `<button type="button" class="raw-item-thumb ${wrapCls}" data-salient-hero="true" data-action="open-image-lightbox" data-lightbox-src="${esc(lb.fullSrc || hero.src)}" data-lightbox-fallback="${esc(lb.fallbackSrc || hero.src)}" data-lightbox-alt="${esc(heroAlt)}" data-lightbox-kind="editorial" aria-label="${esc(`Maximize image: ${heroAlt}`)}">${imgHtml}</button>`;
}

export function renderPlayerChipsStripHtml(players = [], max = 5) {
  const list = (players || []).filter(Boolean).slice(0, max);
  if (list.length === 0) return '';
  return `
    <div class="featured-players-strip" aria-label="Featured Players">
      ${list
        .map(p => {
          const inner = `
            ${renderPlayerAvatarHtml(p, 22, { showJerseyBadge: false, extraClass: 'chip-avatar' })}
            <span class="fp-chip-name">${esc(p.shortName || p.name)}</span>
            <span class="fp-chip-meta mono">${p.jersey != null ? `#${p.jersey}` : esc(p.position || '')}</span>
          `;
          if (p.id) {
            return `<button type="button" class="featured-player-chip" data-action="open-player-sheet" data-player-id="${esc(p.id)}">${inner}</button>`;
          }
          return `<span class="featured-player-chip">${inner}</span>`;
        })
        .join('')}
    </div>
  `;
}

export function renderAvatarStackHtml(players = [], size = 30, max = 6) {
  const list = (players || []).filter(Boolean).slice(0, max);
  if (list.length === 0) return '';
  return `
    <div class="avatar-stack" aria-label="Featured Roster Stars">
      ${list
        .map(p => {
          const av = renderPlayerAvatarHtml(p, size, { showJerseyBadge: false, extraClass: 'stack-item' });
          if (p.id) {
            return `<button type="button" class="avatar-stack-btn" title="${esc(p.name)} (${esc(p.position || '')})" data-action="open-player-sheet" data-player-id="${esc(p.id)}">${av}</button>`;
          }
          return `<span class="avatar-stack-btn" title="${esc(p.name)}">${av}</span>`;
        })
        .join('')}
    </div>
  `;
}

export function renderMiniMeterHtml(pct = 0, tone = 'gold') {
  const clamped = Math.max(2, Math.min(100, Number(pct || 0)));
  return `
    <div class="mini-meter-track" aria-hidden="true">
      <div class="mini-meter-fill tone-${esc(tone)}" style="width:${clamped.toFixed(1)}%"></div>
    </div>
  `;
}

/**
 * Renders a wire/article summary with progressive disclosure when it exceeds the rare
 * long-summary threshold (>450 chars, <2% of feed items), hiding the tail behind an inline
 * "Show more" / "Show less" button while leaving normal summaries untouched.
 */
export function renderExpandableSummaryHtml(
  summaryText = '',
  { className = 'wire-card-summary', jargonOptions = undefined, expandThreshold, previewMax } = {}
) {
  const split = splitSummaryForExpandableDisplay(summaryText, {
    ...(expandThreshold != null ? { expandThreshold } : {}),
    ...(previewMax != null ? { previewMax } : {})
  });
  if (!split.fullText) return '';
  if (!split.isTruncated) {
    return `<div class="${esc(className)}">${escJargon(split.fullText, jargonOptions)}</div>`;
  }
  return `<div class="${esc(className)} is-expandable-summary" data-expandable-summary="collapsed"><span class="wire-summary-preview" data-summary-preview>${escJargon(split.previewText, jargonOptions)} <button type="button" class="wire-summary-toggle-btn" data-action="toggle-wire-summary" aria-expanded="false">Show more</button></span><span class="wire-summary-full" data-summary-full hidden>${escJargon(split.fullText, jargonOptions)} <button type="button" class="wire-summary-toggle-btn" data-action="toggle-wire-summary" aria-expanded="true">Show less</button></span></div>`;
}

/**
 * Renders a tasteful, uncluttered direct-click linked article preview card embedded directly
 * below a tweet — eliminating the extra hop through X or Bluesky.
 *
 * Variants:
 * - `'card'` (Bluesky/X media-top link card): Used on standalone Tweet cards when a real
 *   editorial photograph is available (`aspect-ratio` banner on top, crisp 2-line title + domain below).
 * - `'compact'` (Horizontal link preview card): Used inside `Similar stories`, `Daily Brief Sources`,
 *   `Home` compact tweet rows, `Compact` scan mode, or whenever no editorial photo is attached.
 */
export function renderTweetLinkedArticleCardHtml(
  preview = null,
  { variant = 'card', markReadKey = '', eager = false, extraClass = '' } = {}
) {
  if (!preview || !preview.url) return '';
  const safeHref = sanitizeExternalUrl(preview.url, null);
  if (!safeHref) return '';

  const hasPhoto = Boolean(preview.imageUrl);
  const effectiveVariant = variant === 'card' && hasPhoto ? 'card' : 'compact';
  const loadAttr = eager ? 'loading="eager" fetchpriority="high"' : 'loading="lazy" fetchpriority="low"';
  const readAttr = markReadKey ? ` data-mark-read-key="${esc(markReadKey)}"` : '';

  let mediaHtml = '';
  if (hasPhoto) {
    const opt = optimizeImageUrlForSlot(preview.imageUrl, effectiveVariant === 'card' ? 'hero' : 'thumb');
    if (opt.src) {
      const dims = effectiveVariant === 'card' ? 'width="560" height="280"' : 'width="84" height="56"';
      mediaHtml = `<span class="tweet-linked-article-media"><img src="${esc(opt.src)}" ${opt.fallbackSrc ? `data-fallback-src="${esc(opt.fallbackSrc)}"` : ''} alt="${esc(preview.title || preview.publisherName || 'Linked article photo')}" ${dims} ${loadAttr} decoding="async" /></span>`;
    }
  }

  const domainText = preview.domain || preview.publisherName || 'Article';
  const bylineSuffix = preview.byline ? ` · ${preview.byline}` : '';
  const ctaLabel = preview.isPodcast ? 'Listen' : 'Read';
  const cls = [
    'tweet-linked-article-card',
    effectiveVariant === 'card' ? 'is-media-top' : 'is-compact',
    mediaHtml ? 'has-media' : 'no-media',
    extraClass
  ]
    .filter(Boolean)
    .join(' ');

  return `
    <a href="${esc(safeHref)}" target="_blank" rel="noopener noreferrer" class="${cls}" data-linked-article-card="true" data-linked-article-variant="${esc(effectiveVariant)}" data-linked-article-domain="${esc(domainText)}"${readAttr}>
      ${mediaHtml}
      <span class="tweet-linked-article-body">
        <span class="tweet-linked-article-title">${esc(preview.title || `Read full story on ${preview.publisherName || domainText}`)}</span>
        <span class="tweet-linked-article-meta">
          <span class="tweet-linked-article-domain">
            ${iconSvg('globe', 11)}
            <span class="tweet-linked-article-domain-text">${esc(domainText)}${esc(bylineSuffix)}</span>
          </span>
          <span class="tweet-linked-article-cta">${esc(ctaLabel)} ${iconSvg('externalLink', 10)}</span>
        </span>
      </span>
    </a>
  `;
}
