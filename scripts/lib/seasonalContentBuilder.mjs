/**
 * Deep Analytical Synthesis & Seasonal Content Builder
 * Combines live ingested feeds (Bluesky Beat Social Wire, ESPN, Niners Nation, Google News Beat, YouTube)
 * with domain-accurate X's & O's, CBA cap mechanics, Trade Window targets,
 * 2026 Draft Class + Priority UDFAs, and 2027 Draft Prep + Combine boards.
 */

import { getActiveTeamConfig, resolveTeamConfig } from '../../src/config/teamRegistry.js';
import {
  classifyBreakingItem,
  extractBlueskyBestExternalLink,
  extractBlueskyInlineLinks,
  extractBlueskyQuotedPost,
  extractXEntityInlineLinks,
  formatTweetBodyForDisplay,
  isDirectArticleUrl,
  promoteLinkDropTweetToArticle,
  resolveTweetLinkedArticlePreview,
  stripRedundantAuthorBoilerplate
} from '../../src/engine/breakingClassifier.js';
import { formatVideoDurationDisplay } from '../../src/engine/digestExperienceEngine.js';
import { sanitizeHallucinatedRosterText, validateNoHallucinatedRosterClaims } from '../../src/engine/groundingValidator.js';
import { attachDraftClassHighlightVideos } from './draftVideoResolver.mjs';
import {
  AMBIGUOUS_PLAYER_SURNAMES,
  OTC_TEAM_CAP_URL,
  buildMockDraftBigBoardUrl,
  buildMockDraftProspectUrl,
  buildMockDraftTeamUrl,
  buildOtcPositionUrl,
  buildPfrPlayerUrl,
  buildPfrTeamDraftUrl,
  decodeHtmlEntities,
  extractBlueskyEmbedImages,
  extractXSyndicationMedia,
  getPlayerLookupKeys,
  hasExplicit49ersEntity,
  hasSafeStandaloneSurnameMatch,
  is49ersRelevantWireItem,
  isLeagueWideFilmAnalyticsTweet,
  isOffTopicLeagueFiller,
  isOpaqueShortenerUrl,
  isPaywalledPublisher,
  normalizeMultilineSocialText,
  normalizePlayerKey,
  sanitizeExternalUrl,
  selectBestXSyndicationMp4,
  slugifyPlayerName,
  stripAggregatorBoilerplate,
  stripHistoricalSfBioSentences,
  stripHtmlAndDecodeEntities,
  stripNon49ersEntityContexts
} from '../../src/engine/linkIntegrity.js';
import {
  buildTargetedOriginalTweetUrl,
  extractBeatAttributionFromText,
  extractXSnowflakeTimestampMs,
  isBlueskyPostUrl,
  isDirectXStatusUrl,
  resolveReporterFromNameOrHandle,
  resolveOriginalTweetUrl
} from '../../src/engine/beatAttributionEngine.js';

const embedCheckCache = new Map();
const ytDurationCache = new Map();

/**
 * Fetches exact `MM:SS` / `H:MM:SS` duration for a YouTube video ID via the watch page's
 * embedded metadata (`lengthSeconds` / `itemprop="duration"`), cached per video ID across all 32 teams.
 */
export async function fetchYouTubeVideoDuration(videoId = '') {
  const cleanId = String(videoId || '').trim();
  if (!cleanId) return '';
  if (ytDurationCache.has(cleanId)) return ytDurationCache.get(cleanId);

  let durStr = '';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(cleanId)}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9'
        },
        signal: AbortSignal.timeout(8000)
      });
      if (res.ok) {
        const html = await res.text();
        const lenMatch = html.match(/"lengthSeconds"\s*:\s*"(\d+)"/);
        if (lenMatch?.[1]) {
          durStr = formatVideoDurationDisplay(Number(lenMatch[1]));
        }
        if (!durStr) {
          const isoMatch = html.match(/itemprop="duration"\s+content="(PT[^"]+)"/i);
          if (isoMatch?.[1]) {
            durStr = formatVideoDurationDisplay(isoMatch[1]);
          }
        }
        if (!durStr) {
          const msMatch = html.match(/"approxDurationMs"\s*:\s*"(\d+)"/);
          if (msMatch?.[1]) {
            durStr = formatVideoDurationDisplay(Math.round(Number(msMatch[1]) / 1000));
          }
        }
        if (durStr) break;
      } else if ((res.status === 429 || res.status >= 500) && attempt === 0) {
        await new Promise(r => setTimeout(r, 700));
        continue;
      } else {
        break;
      }
    } catch {
      if (attempt === 0) {
        await new Promise(r => setTimeout(r, 650));
      }
    }
  }

  // Only cache verified non-empty durations so transient rate-limits/timeouts never poison the cache
  if (durStr) {
    ytDurationCache.set(cleanId, durStr);
  }
  return durStr;
}

/**
 * Parses YouTube / feed relative age strings (e.g. "7 days ago", "20 hours ago",
 * "45 minutes ago", "1 week ago", "8d ago", "Premiered Nov 18, 2026", "Streamed 3 days ago")
 * into a realistic ISO-8601 publication timestamp so search results never falsely stamp `nowIso`.
 */
export function parseRelativePublishedAgoToIso(agoStr = '', nowMs = Date.now()) {
  const raw = String(agoStr || '').replace(/\s+/g, ' ').trim();
  if (!raw) return null;
  const cleaned = raw
    .replace(/^(?:streamed(?:\s+live)?|premiered|updated|published)(?:\s+on)?\s+/i, '')
    .trim();
  if (!cleaned) return null;

  if (/^(?:just\s+now|moments?\s+ago|now)$/i.test(cleaned)) {
    return new Date(nowMs).toISOString();
  }

  // Direct ISO or absolute date string (e.g. "Nov 18, 2026" or "2026-11-18T00:30:20Z")
  if (!/\bago\b/i.test(cleaned) && (/\d{4}/.test(cleaned) || /^[A-Z][a-z]{2,8}\s+\d{1,2},?\s+\d{4}/.test(cleaned))) {
    const parsedAbs = Date.parse(cleaned);
    if (Number.isFinite(parsedAbs) && parsedAbs > 946_684_800_000) {
      return new Date(Math.min(nowMs, parsedAbs)).toISOString();
    }
  }

  const m = cleaned.match(
    /^(\d+|an?)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|wk|wks|week|weeks|mo|mos|month|months|y|yr|yrs|year|years)\s*ago$/i
  );
  if (m) {
    const qty = /^an?$/i.test(m[1]) ? 1 : Number(m[1]);
    const unit = m[2].toLowerCase();
    if (!Number.isFinite(qty) || qty < 0) return null;
    let deltaMs = 0;
    if (unit.startsWith('s')) deltaMs = qty * 1000;
    else if (unit === 'mo' || unit === 'mos' || unit.startsWith('month')) deltaMs = qty * 30 * 86_400_000;
    else if (unit.startsWith('m')) deltaMs = qty * 60_000;
    else if (unit.startsWith('h')) deltaMs = qty * 3_600_000;
    else if (unit.startsWith('d')) deltaMs = qty * 86_400_000;
    else if (unit.startsWith('w')) deltaMs = qty * 7 * 86_400_000;
    else if (unit.startsWith('y')) deltaMs = qty * 365 * 86_400_000;
    if (deltaMs >= 0) {
      return new Date(Math.max(0, nowMs - deltaMs)).toISOString();
    }
  }

  if (/^yesterday$/i.test(cleaned)) {
    return new Date(nowMs - 86_400_000).toISOString();
  }
  return null;
}

/**
 * Verifies that a YouTube video both exists (via oEmbed) AND allows third-party
 * domain embedding on https://49ers.joshal.com/ (detecting NFL / team channel DRM & Content ID blocks).
 */
export async function verifyYouTubeEmbeddable(videoId, { refererUrl = 'https://49ers.joshal.com/' } = {}) {
  if (!videoId) return { exists: false, embeddable: false, authorName: '', title: '' };
  if (embedCheckCache.has(videoId)) return embedCheckCache.get(videoId);

  let result = { exists: false, embeddable: false, authorName: '', title: '' };
  try {
    const [oeRes, embRes] = await Promise.all([
      fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`, {
        signal: AbortSignal.timeout(5000)
      }),
      fetch(`https://www.youtube.com/embed/${videoId}`, {
        headers: {
          Referer: refererUrl,
          'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36'
        },
        signal: AbortSignal.timeout(5000)
      })
    ]);

    if (oeRes.ok) {
      const meta = await oeRes.json();
      const embHtml = embRes.ok ? await embRes.text() : '';
      const isBlocked =
        !embRes.ok ||
        embHtml.includes('emb_err_woyt') ||
        embHtml.includes('blocked it from display') ||
        embHtml.includes('Playback on other websites has been disabled') ||
        embHtml.includes('"Video unavailable"') ||
        embHtml.includes('UNPLAYABLE') ||
        embHtml.includes('LOGIN_REQUIRED') ||
        embHtml.includes('"playableInEmbed":false');
      result = {
        exists: true,
        embeddable: !isBlocked,
        authorName: meta.author_name || '',
        title: meta.title || ''
      };
    }
  } catch {
    // On transient network timeout, assume link exists on YouTube watch URL (safe non-embeddable fallback)
    result = { exists: true, embeddable: false, authorName: '', title: '' };
  }

  embedCheckCache.set(videoId, result);
  return result;
}

export async function searchYouTubeVideos(query, maxResults = 4, { requireEmbeddable = false } = {}) {
  try {
    const nowMs = Date.now();
    const scanLimit = requireEmbeddable ? Math.max(maxResults * 4, 8) : Math.max(maxResults + 2, 5);
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      signal: AbortSignal.timeout(7000)
    });
    if (!r.ok) return [];
    const html = await r.text();
    const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
    if (!m) return [];
    const data = JSON.parse(m[1]);
    const candidates = [];
    function walk(o) {
      if (!o || typeof o !== 'object' || candidates.length >= scanLimit) return;
      if (o.videoRenderer && o.videoRenderer.videoId) {
        const vr = o.videoRenderer;
        const ago = vr.publishedTimeText?.simpleText || '';
        const parsedIso = parseRelativePublishedAgoToIso(ago, nowMs);
        const ownerName = vr.ownerText?.runs?.[0]?.text || 'YouTube';
        candidates.push({
          videoId: vr.videoId,
          url: `https://www.youtube.com/watch?v=${vr.videoId}`,
          title: vr.title?.runs?.[0]?.text || vr.title?.simpleText || query,
          channel: ownerName,
          publishedAgo: ago,
          publishedAt: parsedIso || undefined,
          publishedAtIso: parsedIso || undefined,
          duration: vr.lengthText?.simpleText || '',
          thumbnailUrl: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`
        });
        return;
      }
      for (const k of Object.keys(o)) walk(o[k]);
    }
    walk(data);

    const checked = await Promise.all(
      candidates.map(async c => {
        const check = await verifyYouTubeEmbeddable(c.videoId);
        const resolvedCreator = (c.channel && c.channel !== 'YouTube' ? c.channel : '') || check.authorName || c.channel || 'YouTube';
        return {
          ...c,
          title: c.title || check.title || query,
          channel: resolvedCreator,
          author: resolvedCreator,
          reporterName: resolvedCreator,
          outletName: resolvedCreator,
          exists: check.exists,
          embeddable: check.embeddable
        };
      })
    );

    const valid = checked.filter(c => c.exists && (!requireEmbeddable || c.embeddable));
    return valid.slice(0, maxResults);
  } catch {
    return [];
  }
}

/**
 * Searches directly inside a specific YouTube channel (`https://www.youtube.com/channel/<id>/search?query=...`)
 * so official club and `@NFL` player highlight clips remain discoverable with exact `MM:SS` durations
 * and authentic publication ages even after midweek press conferences push Sunday clips past the 15-item Atom XML limit.
 */
export async function searchYouTubeChannelVideos(channelId, channelName, query, maxResults = 8) {
  if (!channelId || !query) return [];
  try {
    const nowMs = Date.now();
    const scanLimit = Math.max(maxResults + 6, 12);
    const url = `https://www.youtube.com/channel/${encodeURIComponent(channelId)}/search?query=${encodeURIComponent(query)}`;
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
      signal: AbortSignal.timeout(7000)
    });
    if (!r.ok) return [];
    const html = await r.text();
    const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
    if (!m) return [];
    const data = JSON.parse(m[1]);
    const candidates = [];
    function walk(o) {
      if (!o || typeof o !== 'object' || candidates.length >= scanLimit) return;
      if (o.videoRenderer && o.videoRenderer.videoId) {
        const vr = o.videoRenderer;
        const ago = vr.publishedTimeText?.simpleText || '';
        // Skip multi-week/month/year archive results and raw unedited livestreams right at scan time
        if (/\b(\d+\s*mo(?:nths?)?|\d+\s*y(?:ears?|rs?)?|[2-9]\s*w(?:eeks?|ks?)?)\s+ago\b/i.test(ago)) {
          return;
        }
        if (/^streamed\b/i.test(ago)) {
          return;
        }
        const parsedIso = parseRelativePublishedAgoToIso(ago, nowMs);
        candidates.push({
          videoId: vr.videoId,
          url: `https://www.youtube.com/watch?v=${vr.videoId}`,
          title: vr.title?.runs?.[0]?.text || vr.title?.simpleText || query,
          channel: channelName || vr.ownerText?.runs?.[0]?.text || 'YouTube',
          publishedAgo: ago,
          publishedAt: parsedIso || undefined,
          publishedAtIso: parsedIso || undefined,
          duration: vr.lengthText?.simpleText || '',
          thumbnailUrl: `https://i.ytimg.com/vi/${vr.videoId}/hqdefault.jpg`
        });
        return;
      }
      for (const k of Object.keys(o)) walk(o[k]);
    }
    walk(data);

    const checked = await Promise.all(
      candidates.slice(0, maxResults + 3).map(async c => {
        const check = await verifyYouTubeEmbeddable(c.videoId);
        const resolvedCreator = channelName || (c.channel && c.channel !== 'YouTube' ? c.channel : '') || check.authorName || 'YouTube';
        return {
          ...c,
          title: c.title || check.title || query,
          channel: resolvedCreator,
          author: resolvedCreator,
          reporterName: resolvedCreator,
          outletName: resolvedCreator,
          exists: check.exists,
          embeddable: check.embeddable
        };
      })
    );
    return checked.filter(c => c.exists).slice(0, maxResults);
  } catch {
    return [];
  }
}

/**
 * Polls official YouTube channel Atom feeds (`https://www.youtube.com/feeds/videos.xml?channel_id=...`)
 * for exact ISO-8601 `<published>` timestamps across San Francisco 49ers (`@49ers`), NFL (`@NFL`),
 * JT O'Sullivan's `The QB School` (`@TheQBSchool`), `Jonnydel's Football Academy`, and `Chase Daniel`.
 */
export async function fetchCuratedYouTubeChannelVideos({
  qbNames = ['Brock Purdy'],
  rosterPlayers = [],
  maxAgeDays = 11,
  nowMs = Date.now()
} = {}) {
  const escapedQbTokens = (Array.isArray(qbNames) ? qbNames : ['Brock Purdy'])
    .flatMap(nm => {
      const clean = String(nm || '').replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '').trim();
      const parts = clean.split(/\s+/);
      const last = parts[parts.length - 1] || '';
      return [clean, last.length >= 5 && !AMBIGUOUS_PLAYER_SURNAMES.has(last.toLowerCase()) ? last : ''];
    })
    .filter(Boolean)
    .map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  const sfQbFilterRe = new RegExp(
    `\\b(${['49ers', 'niners', 'san francisco', 'shanahan', ...escapedQbTokens].join('|')})\\b`,
    'i'
  );
  const dynamicRosterFullNames = (Array.isArray(rosterPlayers) ? rosterPlayers : [])
    .map(p => String(p?.name || '').replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '').trim())
    .filter(nm => nm && nm.includes(' ') && nm.length >= 7)
    .map(nm => nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const sfTeamFilterRe = new RegExp(
    `\\b(${[
      '49ers',
      'niners',
      'san francisco',
      'kyle shanahan',
      'shanahan',
      'raheem morris',
      'klay kubiak',
      'brock purdy',
      'purdy',
      'nick bosa',
      'christian mccaffrey',
      'mccaffrey',
      'george kittle',
      'kittle',
      'fred warner',
      'deforest buckner',
      'keenan allen',
      'deebo samuel',
      'deebo',
      'deommodore lenoir',
      'lenoir',
      ...dynamicRosterFullNames
    ].join('|')})\\b`,
    'i'
  );

  const channels = [
    {
      channelId: 'UCeIOarQkwmGhimim9cDUTng',
      channelName: 'San Francisco 49ers',
      handle: '@49ers',
      category: 'beat',
      defaultEmbeddable: false,
      filterRe: null,
      limit: 15
    },
    {
      channelId: 'UCDVYQ4Zhbm3S2dlz7P1GBDg',
      channelName: 'NFL',
      handle: '@NFL',
      category: 'highlights',
      defaultEmbeddable: false,
      filterRe: sfTeamFilterRe,
      limit: 15
    },
    {
      channelId: 'UCGfxHp2yuimtLsFaq1r7aIQ',
      channelName: 'The QB School',
      handle: '@TheQBSchool',
      category: 'film',
      defaultEmbeddable: null,
      filterRe: sfQbFilterRe,
      limit: 12
    },
    {
      channelId: 'UCt1LfHRE5eGiacPVtiaC10w',
      channelName: "Jonnydel's Football Academy",
      handle: '@jonnydels',
      category: 'film',
      defaultEmbeddable: null,
      filterRe: sfTeamFilterRe,
      limit: 8
    },
    {
      channelId: 'UCSnTko7TBHGlGlA7yvzQVpA',
      channelName: 'Chase Daniel',
      handle: '@ChaseDaniel',
      category: 'film',
      defaultEmbeddable: null,
      filterRe: sfTeamFilterRe,
      limit: 8
    }
  ];

  const cutoffMs = nowMs - maxAgeDays * 86_400_000;
  const rawMatches = [];

  await Promise.all(
    channels.map(async ch => {
      try {
        const res = await fetch(
          `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(ch.channelId)}`,
          {
            headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
            signal: AbortSignal.timeout(6500)
          }
        );
        if (!res.ok) return;
        const xml = await res.text();
        const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/gi)].slice(0, ch.limit);
        for (const m of entries) {
          const block = m[1];
          const videoId = block.match(/<yt:videoId>([^<]+)<\/yt:videoId>/i)?.[1]?.trim() || '';
          const rawTitle = decodeHtmlEntities(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '').trim();
          const xmlAuthor = decodeHtmlEntities(block.match(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>/i)?.[1] || '').trim();
          const pubIso = block.match(/<published>([^<]+)<\/published>/i)?.[1]?.trim() || '';
          const pubMs = pubIso ? Date.parse(pubIso) : NaN;
          if (!videoId || !rawTitle || rawTitle.length < 16) continue;
          if (/^49ers:\s*$/i.test(rawTitle) || /#shorts\b/i.test(rawTitle) || /youtube\.com\/shorts\//i.test(block)) {
            continue;
          }
          if (!Number.isFinite(pubMs) || pubMs < cutoffMs) continue;
          if (ch.filterRe && !ch.filterRe.test(rawTitle)) continue;

          const ageHours = Math.max(0, (nowMs - pubMs) / 3_600_000);
          const publishedAgo =
            ageHours < 1
              ? `${Math.max(1, Math.round(ageHours * 60))}m ago`
              : ageHours < 24
                ? `${Math.round(ageHours)}h ago`
                : `${Math.round(ageHours / 24)}d ago`;
          const exactIso = new Date(pubMs).toISOString();
          const creatorName = ch.channelName || xmlAuthor || 'YouTube';
          const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;

          rawMatches.push({
            id: `yt_${videoId}`,
            videoId,
            url: watchUrl,
            externalVideoUrl: watchUrl,
            title: rawTitle,
            channel: creatorName,
            author: creatorName,
            reporterName: creatorName,
            outletName: creatorName,
            authorHandle: ch.handle || '',
            authorProfileUrl: ch.handle
              ? `https://www.youtube.com/${ch.handle}`
              : `https://www.youtube.com/channel/${ch.channelId}`,
            category: ch.category,
            defaultEmbeddable: ch.defaultEmbeddable,
            publishedAt: exactIso,
            publishedAtIso: exactIso,
            publishedAgo,
            duration: '',
            imageUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
            wireSource: 'curated_youtube_atom'
          });
        }
      } catch {
        // Ignore single channel RSS timeout
      }
    })
  );

  const seenIds = new Set();
  const deduped = rawMatches.filter(v => {
    if (seenIds.has(v.videoId)) return false;
    seenIds.add(v.videoId);
    return true;
  });

  const checked = await Promise.all(
    deduped.map(async c => {
      const [check, dur] = await Promise.all([
        c.defaultEmbeddable === false
          ? Promise.resolve({ exists: true, embeddable: false, authorName: c.channel, title: c.title })
          : verifyYouTubeEmbeddable(c.videoId),
        c.duration ? Promise.resolve(c.duration) : fetchYouTubeVideoDuration(c.videoId)
      ]);
      const creatorName = c.channel || check.authorName || 'YouTube';
      const { defaultEmbeddable: _drop, ...cleanItem } = c;
      return {
        ...cleanItem,
        duration: dur || cleanItem.duration || '',
        title: c.title || check.title,
        channel: creatorName,
        author: creatorName,
        reporterName: creatorName,
        outletName: creatorName,
        exists: check.exists,
        embeddable: check.embeddable
      };
    })
  );

  return checked.filter(c => c.exists);
}

const shortenerExpandCache = new Map();

const SPORTS_SHORTENER_HOST_RE = /^https?:\/\/(?:www\.)?(?:es\.pn|on\.nfl\.com|nbcnews\.to|sbn\.to)\//i;

export async function expandShortenerUrl(rawUrl = '') {
  const clean = String(rawUrl || '').trim();
  const isSportsShort = SPORTS_SHORTENER_HOST_RE.test(clean);
  if (!clean || (!isOpaqueShortenerUrl(clean) && !isSportsShort)) return clean;
  if (shortenerExpandCache.has(clean)) return shortenerExpandCache.get(clean);
  let resolved = isSportsShort ? clean : '';
  try {
    const res = await fetch(clean, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36'
      },
      signal: AbortSignal.timeout(4500)
    });
    if (res?.url && !isOpaqueShortenerUrl(res.url)) {
      resolved = res.url;
    }
  } catch {
    resolved = isSportsShort ? clean : '';
  }
  shortenerExpandCache.set(clean, resolved);
  return resolved;
}

/**
 * Pulls live, real-time 49ers beat reporter & insider social posts via public Bluesky XRPC feeds,
 * complete with author attribution, full text for short tweets, breaking classification, and links.
 */
export async function fetchLiveBeatSocialPosts({ rosterPlayers = [] } = {}) {
  const accounts = [
    {
      actor: 'mattmaiocco.bsky.social',
      reporterId: 'matt_maiocco',
      reporterName: 'Matt Maiocco',
      authorHandle: '@MaioccoNBCS',
      outletId: 'nbcsba',
      outletName: 'NBC Sports Bay Area',
      tier: 1,
      requireKeyword: false
    },
    {
      actor: 'mattbarrows.bsky.social',
      reporterId: 'matt_barrows',
      reporterName: 'Matt Barrows',
      authorHandle: '@mattbarrows',
      outletId: 'athletic',
      outletName: 'The Athletic',
      tier: 1,
      requireKeyword: false
    },
    {
      actor: 'jenniferleechan.bsky.social',
      reporterId: 'jennifer_lee_chan',
      reporterName: 'Jennifer Lee Chan',
      authorHandle: '@jenniferleechan',
      outletId: 'nbcsba',
      outletName: 'NBC Sports Bay Area',
      tier: 1,
      requireKeyword: false
    },
    {
      actor: 'eric-branch.bsky.social',
      reporterId: 'eric_branch',
      reporterName: 'Eric Branch',
      authorHandle: '@Eric_Branch',
      outletId: 'sf_chronicle',
      outletName: 'SF Chronicle',
      tier: 1,
      requireKeyword: false
    },
    {
      actor: 'statsonfire.bsky.social',
      reporterId: 'rob_guerrera',
      reporterName: 'Rob "Stats" Guerrera',
      authorHandle: '@StatsOnFire',
      outletId: 'youtube_film',
      outletName: 'The Gold Standard',
      tier: 2,
      requireKeyword: false
    },
    {
      actor: 'minakimes.bsky.social',
      reporterId: 'mina_kimes',
      reporterName: 'Mina Kimes',
      authorHandle: '@minakimes',
      outletId: 'espn',
      outletName: 'ESPN NFL',
      tier: 2,
      requireKeyword: true
    },
    {
      actor: 'throwthedamball.bsky.social',
      reporterId: 'judah_fortgang',
      reporterName: 'Judah Fortgang',
      authorHandle: '@throwthedamball',
      outletId: 'national_film',
      outletName: 'PFF Analytics',
      tier: 2,
      requireKeyword: true,
      allowLeagueWideFilmCharts: true
    },
    {
      actor: 'rbsdm.com',
      reporterId: 'ben_baldwin',
      reporterName: 'Ben Baldwin',
      authorHandle: '@benbbaldwin',
      outletId: 'national_film',
      outletName: 'rbsdm / NFL Analytics',
      tier: 2,
      requireKeyword: true,
      allowLeagueWideFilmCharts: true
    },
    {
      actor: 'natetice.bsky.social',
      reporterId: 'nate_tice',
      reporterName: 'Nate Tice',
      authorHandle: '@Nate_Tice',
      outletId: 'national_film',
      outletName: 'Yahoo Sports NFL',
      tier: 1,
      requireKeyword: true
    },
    {
      actor: 'benjaminsolak.bsky.social',
      reporterId: 'ben_solak',
      reporterName: 'Ben Solak',
      authorHandle: '@BenjaminSolak',
      outletId: 'espn',
      outletName: 'ESPN NFL',
      tier: 2,
      requireKeyword: true
    },
    {
      actor: 'brettkollmann.bsky.social',
      reporterId: 'brett_kollmann',
      reporterName: 'Brett Kollmann',
      authorHandle: '@BrettKollmann',
      outletId: 'youtube_film',
      outletName: 'The Film Room',
      tier: 2,
      requireKeyword: true
    },
    {
      actor: 'timkawakami.bsky.social',
      reporterId: 'tim_kawakami',
      reporterName: 'Tim Kawakami',
      authorHandle: '@timkawakami',
      outletId: 'sf_standard',
      outletName: 'The SF Standard',
      tier: 2,
      requireKeyword: true
    },
    {
      actor: 'nbcs49ers.bsky.social',
      reporterId: null,
      reporterName: '49ers on NBCSBA',
      authorHandle: '@NBCS49ers',
      outletId: 'nbcsba',
      outletName: 'NBC Sports Bay Area',
      tier: 1,
      requireKeyword: false
    },
    {
      actor: 'nbcsportsbayarea.com',
      reporterId: null,
      reporterName: 'NBC Sports Bay Area',
      authorHandle: '@NBCSAuthentic',
      outletId: 'nbcsba',
      outletName: 'NBC Sports Bay Area',
      tier: 1,
      requireKeyword: true
    },
    {
      actor: '49erswebzone.bsky.social',
      reporterId: null,
      reporterName: '49ers Webzone',
      authorHandle: '@49erswebzone',
      outletId: '49ers_webzone',
      outletName: '49ers Webzone',
      tier: 2,
      requireKeyword: false
    },
    {
      actor: 'victafur.bsky.social',
      reporterId: 'vic_tafur',
      reporterName: 'Vic Tafur',
      authorHandle: '@VicTafur',
      outletId: 'athletic',
      outletName: 'The Athletic',
      tier: 1,
      requireKeyword: true
    },
    {
      actor: 'adamscheftermirror.bsky.social',
      reporterId: 'adam_schefter',
      reporterName: 'Adam Schefter',
      authorHandle: '@AdamSchefter',
      outletId: 'espn',
      outletName: 'ESPN NFL Insider',
      tier: 1,
      requireKeyword: true
    },
    {
      actor: 'rapsheet.bsky.social',
      reporterId: 'ian_rapoport',
      reporterName: 'Ian Rapoport',
      authorHandle: '@RapSheet',
      outletId: 'nfl_network',
      outletName: 'NFL Network',
      tier: 1,
      requireKeyword: true
    },
    {
      actor: 'tompelissero.bsky.social',
      reporterId: 'tom_pelissero',
      reporterName: 'Tom Pelissero',
      authorHandle: '@TomPelissero',
      outletId: 'nfl_network',
      outletName: 'NFL Network',
      tier: 1,
      requireKeyword: true
    },
    {
      actor: 'diannarussini.bsky.social',
      reporterId: 'dianna_russini',
      reporterName: 'Dianna Russini',
      authorHandle: '@DMRussini',
      outletId: 'nfl_network',
      outletName: 'The Russini Report',
      tier: 2,
      requireKeyword: true
    },
    {
      actor: 'profootballtalk.bsky.social',
      reporterId: 'mike_florio',
      reporterName: 'ProFootballTalk',
      authorHandle: '@ProFootballTalk',
      authorProfileUrl: 'https://x.com/ProFootballTalk',
      outletId: 'nfl_network',
      outletName: 'NBC ProFootballTalk',
      tier: 2,
      requireKeyword: true
    },
    {
      actor: 'nfltraderumors.bsky.social',
      reporterId: null,
      reporterName: 'NFL Trade Rumors',
      authorHandle: '@nfltrade_rumors',
      authorProfileUrl: 'https://x.com/nfltrade_rumors',
      outletId: 'nfl_trade_rumors',
      outletName: 'NFL Trade Rumors',
      tier: 2,
      requireKeyword: true,
      parseInsiderPrefix: true
    },
    {
      actor: 'insidenflnews.bsky.social',
      reporterId: null,
      reporterName: 'NFL Insider Wire',
      authorHandle: '@NFL',
      authorProfileUrl: 'https://x.com/NFL',
      outletId: 'nfl_network',
      outletName: 'NFL Insider Wire',
      tier: 1,
      requireKeyword: true,
      parseInsiderPrefix: true
    },
    {
      actor: 'nflnewsreposterbot.bsky.social',
      reporterId: null,
      reporterName: 'NFL Beat Wire',
      authorHandle: '@NFL',
      authorProfileUrl: 'https://x.com/NFL',
      outletId: 'nfl_network',
      outletName: 'NFL Beat Wire',
      tier: 1,
      requireKeyword: true,
      parseInsiderPrefix: true
    }
  ];

  const liveRosterMatchers = (Array.isArray(rosterPlayers) ? rosterPlayers : [])
    .filter(p => p?.name)
    .map(p => {
      const clean = String(p.name).replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '').trim();
      const parts = clean.split(/\s+/);
      const surname = parts.length > 1 ? parts[parts.length - 1] : '';
      const escapedFull = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return {
        fullName: clean,
        surname,
        fullRe: new RegExp(`\\b${escapedFull}\\b`, 'i'),
        allowBareSurname: surname.length >= 5 && !AMBIGUOUS_PLAYER_SURNAMES.has(surname.toLowerCase())
      };
    });
  const countLiveRosterMatches = (rawTxt = '', allowUniqueSurnames = false) => {
    const cleanTxt = stripNon49ersEntityContexts(rawTxt);
    if (!cleanTxt || liveRosterMatchers.length === 0) return 0;
    let hits = 0;
    for (const m of liveRosterMatchers) {
      if (m.fullRe.test(cleanTxt)) {
        hits += 1;
      } else if (allowUniqueSurnames && m.allowBareSurname && hasSafeStandaloneSurnameMatch(cleanTxt, m.surname, m.fullName)) {
        hits += 1;
      }
    }
    return hits;
  };
  const fallbackSfPlayerRe =
    /\b(brock purdy|nick bosa|christian mccaffrey|brandon aiyuk|george kittle|fred warner|deforest buckner|osa odighizuwa|deommodore lenoir|ricky pearsall|mike evans|deebo samuel|keenan allen|brandin cooks|christian kirk|demarcus robinson|dre greenlaw|trent williams|mykel williams|keion white|romello height)\b/i;
  const posts = [];
  const sevenDaysAgoMs = Date.now() - 7 * 86400_000;

  await Promise.all(
    accounts.map(async acc => {
      try {
        const res = await fetch(
          `https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor=${encodeURIComponent(acc.actor)}&limit=28&filter=posts_and_author_threads`,
          { signal: AbortSignal.timeout(6500) }
        );
        if (!res.ok) return;
        const data = await res.json();
        for (const entry of data.feed || []) {
          const isRepost = entry?.reason?.$type === 'app.bsky.feed.defs#reasonRepost';
          if (entry.reason && !isRepost) continue;
          const post = entry.post;
          const rec = post?.record;
          if (
            rec?.reply &&
            entry.reply?.parent?.author?.did &&
            post?.author?.did &&
            entry.reply.parent.author.did !== post.author.did
          ) {
            continue;
          }
          const rawText = normalizeMultilineSocialText(
            String(rec?.text || '').replace(/\s*Original post\s*$/i, '')
          );
          if (!rawText) continue;
          const pubIso = rec?.createdAt || new Date().toISOString();
          const pubMs = new Date(pubIso).getTime();
          if (Number.isFinite(pubMs) && pubMs < sevenDaysAgoMs) continue;

          const extLink = extractBlueskyBestExternalLink(post, rec);
          const rawQuotedPost = extractBlueskyQuotedPost(post);
          const extTitle = stripAggregatorBoilerplate(extLink.title || '');
          const extDesc = stripAggregatorBoilerplate(extLink.description || '');
          const nonBioExtDesc = stripHistoricalSfBioSentences(extDesc);
          const extUri = extLink.uri || '';
          const bskyPhotos = extractBlueskyEmbedImages(post);
          const bskyPhotoUrl = bskyPhotos[0] || '';
          const bskyVidEmbed =
            post?.embed?.$type === 'app.bsky.embed.video#view'
              ? post.embed
              : post?.embed?.media?.$type === 'app.bsky.embed.video#view'
                ? post.embed.media
                : null;
          const isTenorGifUri = /^https:\/\/(?:media|c)\.tenor\.com\/.+\.(?:gif|mp4)(?:\?|$)/i.test(extUri);
          const extThumb = bskyVidEmbed?.thumbnail || bskyPhotoUrl || extLink.thumb || rawQuotedPost?.imageUrl || '';
          const distinctBskyPhotos = bskyVidEmbed?.thumbnail
            ? bskyPhotos.filter(u => u !== bskyVidEmbed.thumbnail)
            : bskyPhotos;
          if (!rawText || rawText.length < (bskyPhotoUrl || bskyVidEmbed || isTenorGifUri || rawQuotedPost ? 6 : 16)) continue;
          const quotedTextClean = rawQuotedPost?.text || '';
          const leadExplicitSf = hasExplicit49ersEntity(rawText);
          const bodyExplicitSf = hasExplicit49ersEntity(`${rawText} ${extTitle} ${nonBioExtDesc} ${quotedTextClean}`);
          const leadRosterHits =
            liveRosterMatchers.length > 0
              ? countLiveRosterMatches(rawText, !acc.requireKeyword || leadExplicitSf)
              : fallbackSfPlayerRe.test(stripNon49ersEntityContexts(rawText))
                ? 1
                : 0;
          const bodyRosterHits =
            liveRosterMatchers.length > 0
              ? countLiveRosterMatches(`${extTitle} ${nonBioExtDesc} ${quotedTextClean}`, !acc.requireKeyword || bodyExplicitSf)
              : fallbackSfPlayerRe.test(stripNon49ersEntityContexts(`${extTitle} ${nonBioExtDesc} ${quotedTextClean}`))
                ? 1
                : 0;
          if (isRepost && !leadExplicitSf && !bodyExplicitSf && leadRosterHits === 0 && bodyRosterHits === 0) continue;
          let isLeagueWideChart = false;
          let filmOnlyScope = false;
          if (
            isOffTopicLeagueFiller({
              url: extUri,
              title: rawText,
              summary: `${extTitle} ${nonBioExtDesc}`,
              hasRosterMatch: leadRosterHits > 0 || bodyRosterHits > 0,
              isDedicatedTeamBeat: !acc.requireKeyword
            })
          ) {
            if (
              acc.allowLeagueWideFilmCharts &&
              isLeagueWideFilmAnalyticsTweet({
                title: rawText,
                fullText: rawText,
                summary: `${extTitle} ${nonBioExtDesc}`,
                authorHandle: acc.authorHandle || '',
                imageUrl: extThumb,
                publishedAt: pubIso
              })
            ) {
              isLeagueWideChart = true;
              filmOnlyScope = true;
            } else {
              continue;
            }
          }
          if (acc.requireKeyword && !isLeagueWideChart) {
            if (
              !is49ersRelevantWireItem({
                title: rawText,
                fullText: rawText,
                externalTitle: extTitle,
                externalDescription: extDesc,
                isNationalFeed: true,
                leadRosterMatchCount: leadRosterHits,
                bodyRosterMatchCount: bodyRosterHits
              })
            ) {
              if (
                acc.allowLeagueWideFilmCharts &&
                isLeagueWideFilmAnalyticsTweet({
                  title: rawText,
                  fullText: rawText,
                  summary: `${extTitle} ${nonBioExtDesc}`,
                  authorHandle: acc.authorHandle || '',
                  imageUrl: extThumb,
                  publishedAt: pubIso
                })
              ) {
                isLeagueWideChart = true;
                filmOnlyScope = true;
              } else {
                continue;
              }
            }
          }

          const rkey = (post.uri || '').split('/').pop();
          const attr = extractBeatAttributionFromText(rawText, acc);
          const cleanedBody = attr.cleanedText || rawText;
          const postHandle = post?.author?.handle || acc.actor;
          const postUrl = rkey
            ? `https://bsky.app/profile/${postHandle}/post/${rkey}`
            : buildTargetedOriginalTweetUrl({
                authorHandle: attr.authorHandle || acc.authorHandle || '',
                authorName: attr.reporterName || acc.reporterName || '',
                text: cleanedBody,
                publishedAt: pubIso
              });

          const formatted = formatTweetBodyForDisplay(cleanedBody);
          const brk = classifyBreakingItem({
            title: formatted.text,
            fullText: cleanedBody,
            summary: `${extTitle} ${extDesc}`.trim(),
            publishedAt: pubIso
          });

          const expandedExtUri = extUri ? await expandShortenerUrl(extUri) : '';
          const safeExternalUrl = sanitizeExternalUrl(expandedExtUri, null);
          const bskyInlineLinks = extractBlueskyInlineLinks(rec, post);
          let cleanQuotedPost = null;
          if (rawQuotedPost) {
            const expandedQ = rawQuotedPost.rawExternalUrl ? await expandShortenerUrl(rawQuotedPost.rawExternalUrl) : '';
            const safeQExt = sanitizeExternalUrl(expandedQ || rawQuotedPost.externalUrl || '', null);
            cleanQuotedPost = {
              author: rawQuotedPost.author || '',
              ...(rawQuotedPost.authorHandle ? { authorHandle: rawQuotedPost.authorHandle } : {}),
              text: rawQuotedPost.text || '',
              ...(rawQuotedPost.url ? { url: rawQuotedPost.url } : {}),
              ...(safeQExt ? { externalUrl: safeQExt } : {}),
              ...(rawQuotedPost.externalTitle ? { externalTitle: rawQuotedPost.externalTitle } : {}),
              ...(rawQuotedPost.imageUrl ? { imageUrl: rawQuotedPost.imageUrl } : {}),
              ...(Array.isArray(rawQuotedPost.inlineLinks) && rawQuotedPost.inlineLinks.length > 0
                ? { inlineLinks: rawQuotedPost.inlineLinks }
                : {})
            };
          }
          const repostOriginalAuthor = isRepost ? String(post?.author?.displayName || '').trim() : '';

          posts.push({
            id: `tweet_${acc.actor.split('.')[0]}_${rkey || posts.length}`,
            type: 'tweet',
            outletId: attr.outletId,
            outletName: repostOriginalAuthor || attr.outletName,
            tier: attr.trustTier || acc.tier,
            trustTier: attr.trustTier || acc.tier,
            reporterId: attr.reporterId,
            reporterName: repostOriginalAuthor || attr.reporterName,
            authorHandle: isRepost && postHandle ? `@${postHandle}` : attr.authorHandle,
            authorProfileUrl:
              isRepost && postHandle
                ? `https://bsky.app/profile/${postHandle}`
                : attr.xUrl ||
                  acc.authorProfileUrl ||
                  (attr.authorHandle ? `https://x.com/${attr.authorHandle.replace(/^@/, '')}` : 'https://x.com/49ers'),
            title: formatted.text,
            fullText: formatted.text,
            isFullTweet: formatted.isFullTweet,
            summary: extTitle && !formatted.text.includes(extTitle.slice(0, 24)) ? extTitle : '',
            url: postUrl,
            externalUrl: safeExternalUrl,
            externalTitle: safeExternalUrl ? extTitle || null : null,
            externalDescription: safeExternalUrl && extDesc ? extDesc.slice(0, 320) : null,
            ...(bskyInlineLinks.length > 0 ? { inlineLinks: bskyInlineLinks } : {}),
            ...(cleanQuotedPost ? { quotedPost: cleanQuotedPost } : {}),
            ...(isRepost ? { repostedBy: acc.reporterName || acc.name || attr.reporterName } : {}),
            imageUrl: extThumb || '',
            ...(distinctBskyPhotos.length > (isTenorGifUri ? 0 : 1) ? { imageUrls: distinctBskyPhotos } : {}),
            videoStreamUrl: isTenorGifUri ? extUri : rawQuotedPost?.videoStreamUrl || undefined,
            isAnimatedGif: isTenorGifUri || undefined,
            hasInlineChartImage:
              Boolean(
                distinctBskyPhotos.length > 1 ||
                  (bskyPhotoUrl && (isLeagueWideChart || acc.allowLeagueWideFilmCharts))
              ) || undefined,
            isLeagueWideFilmChart: isLeagueWideChart || undefined,
            filmOnlyScope: filmOnlyScope || undefined,
            embeddable: isTenorGifUri || rawQuotedPost?.videoStreamUrl ? true : undefined,
            publishedAt: pubIso,
            isBreaking: brk.isBreaking,
            isInGameInjury: brk.isInGameInjury,
            breakingBadge: brk.breakingBadge,
            breakingPriority: brk.breakingPriority
          });
        }
      } catch {
        // Ignore single account timeout
      }
    })
  );

  // Enrich tweets whose external article link lacks a clean non-duplicate headline or high-res og:image (bounded build-time pass)
  const ogDecodeHtml = s => decodeHtmlEntities(s).replace(/\s+/g, ' ').trim();
  const extractMetaTag = (html, key) => {
    const rx1 = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']{6,320})["']`, 'i');
    const rx2 = new RegExp(`<meta[^>]+content=["']([^"']{6,320})["'][^>]+(?:property|name)=["']${key}["']`, 'i');
    const m = html.match(rx1) || html.match(rx2);
    return m?.[1] ? ogDecodeHtml(m[1]) : '';
  };
  const needsOgEnrich = posts
    .filter(p => {
      if (!p.externalUrl || !isDirectArticleUrl(p.externalUrl) || isPaywalledPublisher(p.outletName, p.externalUrl)) {
        return false;
      }
      const preview = resolveTweetLinkedArticlePreview(p, { rawStream: [], resolvedItemUrl: p.url });
      return Boolean(preview && (preview.titleSource === 'editorial_fallback' || !p.imageUrl || p.imageUrl.includes('cdn.bsky.app')));
    })
    .slice(0, 10);

  if (needsOgEnrich.length > 0) {
    await Promise.all(
      needsOgEnrich.map(async p => {
        try {
          const res = await fetch(p.externalUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
              Accept: 'text/html'
            },
            signal: AbortSignal.timeout(3500)
          });
          if (!res.ok) return;
          const html = (await res.text()).slice(0, 28000);
          const ogTitle =
            extractMetaTag(html, 'og:title') ||
            extractMetaTag(html, 'twitter:title') ||
            ogDecodeHtml((html.match(/<title[^>]*>([^<]{8,220})<\/title>/i) || [])[1] || '');
          const ogImage = extractMetaTag(html, 'og:image') || extractMetaTag(html, 'twitter:image');
          if (ogTitle && ogTitle.length >= 12) {
            p.externalTitle = stripAggregatorBoilerplate(ogTitle);
          }
          if (
            ogImage &&
            /^https:\/\//i.test(ogImage) &&
            !(Array.isArray(p.imageUrls) && p.imageUrls.length > 1) &&
            (!p.imageUrl || p.imageUrl.includes('cdn.bsky.app'))
          ) {
            p.imageUrl = ogImage;
          }
        } catch {
          // Ignore single article OG fetch timeout
        }
      })
    );
  }

  return posts.sort((a, b) => {
    const pDiff = (b.breakingPriority || 0) - (a.breakingPriority || 0);
    if (pDiff !== 0) return pDiff;
    return new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
  });
}

const TRUSTED_MEDIA_X_HANDLES = new Set([
  '957thegame',
  'knbr',
  'nbcs49ers',
  'nbcsauthentic',
  'nfl',
  'nflnetwork',
  'espnnfl',
  'espn',
  'nflonfox',
  'nfloncbs',
  'foxsports',
  'profootballtalk',
  'nfltrade_rumors',
  'spotrac',
  'overthecap',
  '49ers',
  '49erswebzone',
  'ninersnation',
  'ninerswire',
  '49ersonsi',
  'lockedon49ers',
  'mattblively',
  'rob_lowder',
  'statsonfire',
  'oursf49ers',
  '49ershive',
  'coach_yac',
  'sulligenthub',
  'grustasbrady',
  'baldynfl',
  'collinsworthpff',
  'ghatz_28',
  'throwthedamball',
  'nate_tice',
  'benjaminsolak',
  'minakimes',
  'brettkollmann',
  'theqbschool',
  'pff',
  'nextgenstats',
  'fball_insights',
  'benbbaldwin',
  'sethwalder'
]);

const TRUSTED_MEDIA_DISPLAY_NAMES = {
  '957thegame': { name: '95.7 The Game', outletId: 'knbr_radio', outletName: '95.7 The Game', tier: 2 },
  knbr: { name: 'KNBR', outletId: 'knbr_radio', outletName: 'KNBR 680', tier: 2 },
  nbcs49ers: { name: '49ers on NBCSBA', outletId: 'nbcsba', outletName: 'NBC Sports Bay Area', tier: 1 },
  nbcsauthentic: { name: 'NBC Sports Bay Area', outletId: 'nbcsba', outletName: 'NBC Sports Bay Area', tier: 1 },
  nfl: { name: 'NFL', outletId: 'nfl_network', outletName: 'NFL', tier: 1 },
  nflnetwork: { name: 'NFL Network', outletId: 'nfl_network', outletName: 'NFL Network', tier: 1 },
  espnnfl: { name: 'ESPN NFL', outletId: 'espn', outletName: 'ESPN NFL', tier: 1 },
  espn: { name: 'ESPN', outletId: 'espn', outletName: 'ESPN', tier: 1 },
  profootballtalk: { name: 'ProFootballTalk', outletId: 'nfl_network', outletName: 'NBC ProFootballTalk', tier: 2 },
  nfltrade_rumors: { name: 'NFL Trade Rumors', outletId: 'nfl_trade_rumors', outletName: 'NFL Trade Rumors', tier: 2 },
  spotrac: { name: 'Spotrac', outletId: 'nfl_trade_rumors', outletName: 'Spotrac NFL Cap', tier: 1 },
  overthecap: { name: 'OverTheCap', outletId: 'nfl_trade_rumors', outletName: 'OverTheCap', tier: 1 },
  '49ers': { name: 'San Francisco 49ers', outletId: '49ers_official', outletName: '49ers.com Official', tier: 1 },
  '49erswebzone': { name: '49ers Webzone', outletId: '49ers_webzone', outletName: '49ers Webzone', tier: 2 },
  ninersnation: { name: 'Niners Nation', outletId: 'niners_nation', outletName: 'Niners Nation', tier: 2 },
  rob_lowder: { name: 'Rob Lowder', outletId: 'youtube_film', outletName: 'Striking Gold', tier: 2 }
};

function decodeBasicEntitiesForOembed(html = '') {
  return stripHtmlAndDecodeEntities(html)
    .replace(/\bpic\.twitter\.com\/[A-Za-z0-9]+/gi, '')
    .replace(/\bhttps?:\/\/t\.co\/[A-Za-z0-9]+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts embedded `https://x.com/<handle>/status/<id>` URLs from beat RSS feeds AND recent
 * HTTP-200 beat article pages, decodes exact 64-bit Snowflake timestamps, and hydrates verbatim
 * tweet text, thumbnails, external links, and quoted beat tweets via X's public syndication
 * (`cdn.syndication.twimg.com/tweet-result`) + oEmbed (`publish.twitter.com/oembed`) endpoints
 * so tweet cards prioritize direct X status links over Bluesky mirrors whenever discoverable.
 */
export async function harvestEmbeddedXStatusTweetsFromRss(
  rssXmlList = [],
  nowMs = Date.now(),
  { crawlArticlePages = true, extraHubUrls = [], seedArticleUrls = [], rosterPlayers = [] } = {}
) {
  const sevenDaysAgoMs = nowMs - 7 * 86_400_000;
  const candidates = new Map();
  const articleUrlsToCrawl = new Set(
    (Array.isArray(seedArticleUrls) ? seedArticleUrls : [])
      .map(u => sanitizeExternalUrl(u, null))
      .filter(u => u && !isPaywalledPublisher('', u) && !u.includes('youtube.com') && !u.includes('youtu.be'))
  );
  const statusRegex = /https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{2,25})\/status\/(\d{15,22})/gi;
  const articleUrlRegex =
    /https?:\/\/(?:www\.)?(?:49erswebzone\.com\/(?:articles|news)\/\d+-[^"'\s<>]+|nbcsportsbayarea\.com\/nfl\/san-francisco-49ers\/[^"'\s<>]+|profootballrumors\.com\/\d{4}\/\d{2}\/[^"'\s<>]+|nfltraderumors\.co\/[a-z0-9][a-z0-9-]{8,}\/?|ninersnation\.com\/\d{4}\/\d+\/\d+\/[^"'\s<>]+|ninerswire\.usatoday\.com\/(?:story\/)?[^"'\s<>]+|knbr\.com\/\d{4}\/\d{2}\/\d{2}\/[^"'\s<>]+|sfstandard\.com\/202\d\/[^"'\s<>]+|espn\.com\/nfl\/story\/_\/id\/\d+[^"'\s<>]*)/gi;

  const scanPayloadForXStatuses = (raw, collectArticles = false) => {
    if (!raw || typeof raw !== 'string') return;
    const decoded = raw
      .replace(/\\\//g, '/')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/%2F/gi, '/')
      .replace(/%3A/gi, ':');

    for (const m of decoded.matchAll(statusRegex)) {
      const handle = m[1];
      const statusId = m[2];
      if (/^(i|intent|share|hashtag|search)$/i.test(handle)) continue;
      const snowMs = extractXSnowflakeTimestampMs(statusId);
      if (!snowMs || snowMs < sevenDaysAgoMs || snowMs > nowMs + 6 * 3_600_000) continue;

      const dirEntry = resolveReporterFromNameOrHandle(handle);
      if (!dirEntry && !TRUSTED_MEDIA_X_HANDLES.has(handle.toLowerCase())) continue;

      const canonicalUrl = `https://x.com/${handle}/status/${statusId}`;
      if (!candidates.has(statusId)) {
        candidates.set(statusId, { handle, statusId, snowMs, canonicalUrl, dirEntry });
      }
    }

    if (collectArticles) {
      for (const am of decoded.matchAll(articleUrlRegex)) {
        const cleanArtUrl = am[0].replace(/["'<>\\].*$/, '').trim();
        if (cleanArtUrl && !cleanArtUrl.includes('?rss=') && !cleanArtUrl.endsWith('/feed/')) {
          articleUrlsToCrawl.add(cleanArtUrl);
        }
      }
    }
  };

  for (const xml of rssXmlList) {
    scanPayloadForXStatuses(xml, crawlArticlePages);
  }

  if (crawlArticlePages) {
    const hubs = [
      'https://www.49erswebzone.com/articles/',
      'https://www.49erswebzone.com/news/',
      'https://www.yardbarker.com/nfl/teams/san_francisco_49ers/50',
      ...extraHubUrls
    ];
    await Promise.all(
      hubs.map(async hubUrl => {
        try {
          const res = await fetch(hubUrl, {
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; 49ersFaithful/1.0)' },
            signal: AbortSignal.timeout(6500)
          });
          if (res.ok) {
            scanPayloadForXStatuses(await res.text(), true);
          }
        } catch {
          // Ignore single hub timeout
        }
      })
    );

    const crawlBatch = [...articleUrlsToCrawl].slice(0, 100);
    const CRAWL_CONCURRENCY = 18;
    for (let i = 0; i < crawlBatch.length; i += CRAWL_CONCURRENCY) {
      await Promise.all(
        crawlBatch.slice(i, i + CRAWL_CONCURRENCY).map(async pageUrl => {
          try {
            const res = await fetch(pageUrl, {
              headers: { 'User-Agent': 'Mozilla/5.0 (compatible; 49ersFaithful/1.0)' },
              signal: AbortSignal.timeout(6000)
            });
            if (res.ok) {
              scanPayloadForXStatuses(await res.text(), false);
            }
          } catch {
            // Ignore single article timeout
          }
        })
      );
    }
  }

  // Diverse newest selection (cap 10 per handle during batch selection so Tier 2 & 3 reporters are never crowded out)
  const sortedCandidates = [...candidates.values()].sort((a, b) => b.snowMs - a.snowMs);
  const perHandleCounts = new Map();
  const ordered = [];
  for (const cand of sortedCandidates) {
    if (ordered.length >= 180) break;
    const hk = String(cand.handle || '').toLowerCase();
    if ((perHandleCounts.get(hk) || 0) >= 10) continue;
    perHandleCounts.set(hk, (perHandleCounts.get(hk) || 0) + 1);
    ordered.push(cand);
  }
  if (ordered.length === 0) return [];

  const rosterTokens = (Array.isArray(rosterPlayers) ? rosterPlayers : [])
    .filter(p => p?.name)
    .map(p =>
      String(p.name)
        .replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '')
        .trim()
        .split(/\s+/)
        .pop()
    )
    .filter(s => s && s.length >= 5 && !AMBIGUOUS_PLAYER_SURNAMES.has(s.toLowerCase()))
    .map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  const sfRelevantRegex = new RegExp(
    `\\b(${[
      '49ers',
      'niners',
      'san francisco',
      'kyle shanahan',
      'shanahan',
      'john lynch',
      'raheem morris',
      'klay kubiak',
      'paraag marathe',
      'purdy',
      'nick bosa',
      'mccaffrey',
      'aiyuk',
      'kittle',
      'fred warner',
      'buckner',
      'odighizuwa',
      'lenoir',
      'pearsall',
      'mike evans',
      'deebo',
      'keenan allen',
      'mac jones',
      'jack jones',
      'renardo green',
      'brandin cooks',
      'christian kirk',
      'demarcus robinson',
      'gracen halton',
      'upton stout',
      'marques sigle',
      'nate hobbs',
      'santa clara',
      ...rosterTokens
    ].join('|')})\\b`,
    'i'
  );

  const rosterFullNames = (Array.isArray(rosterPlayers) ? rosterPlayers : [])
    .filter(p => p?.name)
    .map(p =>
      String(p.name)
        .replace(/\s+(?:Jr\.?|Sr\.?|II|III|IV|V)$/i, '')
        .trim()
    )
    .filter(nm => nm && nm.includes(' ') && nm.length >= 7)
    .map(nm => nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  const sfExplicitOrFullNameRegex = new RegExp(
    `\\b(${[
      '49ers',
      'niners',
      'san francisco',
      'kyle shanahan',
      'john lynch',
      'raheem morris',
      'klay kubiak',
      'paraag marathe',
      'santa clara',
      'brock purdy',
      'nick bosa',
      'christian mccaffrey',
      'brandon aiyuk',
      'george kittle',
      'fred warner',
      'deforest buckner',
      'trent williams',
      'mike evans',
      'deebo samuel',
      'keenan allen',
      'christian kirk',
      'ricky pearsall',
      'deommodore lenoir',
      'renardo green',
      'gracen halton',
      'mac jones',
      ...rosterFullNames
    ].join('|')})\\b`,
    'i'
  );

  const local49ersXHandles = new Set([
    '49ers',
    'johnlynch49ers',
    'brianajeannel',
    'maiocconbcs',
    'nwagoner',
    'mattbarrows',
    'lombardihimself',
    'jenniferleechan',
    'eric_branch',
    'caminman',
    'harrisonrich_',
    'mattblively',
    'chrisbiderman',
    'victafur',
    'timkawakami',
    'timryan99',
    'guyhaberman',
    'jl_chapman',
    'bdpeacock',
    'crocky209',
    'jonnydels',
    'pff_jeff',
    'graham_sfn',
    'thesfNiners'.toLowerCase(),
    'alsacco49',
    'kp_show',
    'rohanchakrav',
    'akashanav',
    'steph49k',
    'jasonaponte2103',
    'vishkumaran',
    'dieter',
    'dkurtenbach',
    'sportslarryk',
    'grantcohn',
    '957thegame',
    'knbr',
    'nbcs49ers',
    'nbcsauthentic',
    '49erswebzone',
    'ninersnation',
    'ninerswire',
    '49ersonsi',
    'lockedon49ers',
    'rob_lowder',
    'statsonfire',
    'oursf49ers',
    '49ershive',
    'coach_yac',
    'sulligenthub',
    'grustasbrady'
  ]);
  const nflGameContextRe =
    /\b(warmups?|kickoff|stadium|crowd|boos|touchdown|\btd\b|interception|fumble|sack|drive|quarter|halftime|overtime|defense|offense|special teams|practice|locker room|injury|draft|cap|trade|coach|qb|wr|rb|te|lb|cb|ol|dl|game|playoff|win|loss|nfl|nfc|afc)\b/i;
  const nonNflOtherSportRe = /\b(warriors|lakers|nba\b|sf giants|mlb\b|sharks|nhl\b|world series|stanley cup)\b/i;

  const hydratedMap = new Map();

  const buildHydratedTweetItem = ({
    statusId,
    handle,
    snowMs,
    dirEntry,
    rawBodyText,
    fallbackAuthorName,
    fallbackAuthorUrl,
    expandedExtUrl,
    externalTitle = null,
    externalDescription = null,
    mediaImageUrl,
    videoStreamUrl = '',
    isAnimatedGif = false,
    videoDurationFmt = '',
    isHighlightClip = false
  }) => {
    const bodyText = decodeBasicEntitiesForOembed(rawBodyText);
    const hasAttachedMedia = Boolean(videoStreamUrl || mediaImageUrl);
    if (!bodyText || bodyText.length < (hasAttachedMedia ? 6 : 16)) return null;
    const handleLower = handle.toLowerCase();
    if (handleLower !== '49ers') {
      const cleanedRelevanceText = stripNon49ersEntityContexts(bodyText);
      const isLocal49ersHandle = local49ersXHandles.has(handleLower);
      if (isLocal49ersHandle) {
        const isOtherBaySport = nonNflOtherSportRe.test(bodyText) && !sfRelevantRegex.test(cleanedRelevanceText);
        if (
          isOtherBaySport ||
          (!hasAttachedMedia && !sfRelevantRegex.test(cleanedRelevanceText) && !nflGameContextRe.test(bodyText))
        ) {
          return null;
        }
      } else if (
        !sfExplicitOrFullNameRegex.test(cleanedRelevanceText) &&
        !isLeagueWideFilmAnalyticsTweet({
          title: bodyText,
          fullText: bodyText,
          authorHandle: `@${handle}`,
          imageUrl: mediaImageUrl || '',
          videoStreamUrl: videoStreamUrl || '',
          publishedAt: new Date(snowMs).toISOString()
        })
      ) {
        return null;
      }
    }

    const mediaMeta = TRUSTED_MEDIA_DISPLAY_NAMES[handle.toLowerCase()] || null;
    const pubIso = new Date(snowMs).toISOString();
    const authorName = dirEntry?.name || mediaMeta?.name || String(fallbackAuthorName || handle).trim();
    const authorHandle = dirEntry?.handle || `@${handle}`;
    const canonicalUrl = `https://x.com/${handle}/status/${statusId}`;
    const authorProfileUrl =
      dirEntry?.xUrl || sanitizeExternalUrl(fallbackAuthorUrl, `https://x.com/${handle}`);

    const attr =
      !dirEntry && /^(oursf49ers|49ershive|coach_yac|nfltrade_rumors)$/i.test(handle)
        ? extractBeatAttributionFromText(bodyText, {
            reporterId: null,
            reporterName: authorName,
            authorHandle,
            outletId: mediaMeta?.outletId || 'x_beat',
            outletName: mediaMeta?.outletName || 'X Beat'
          })
        : null;

    const finalAuthor = attr?.viaWire ? attr.author : authorName;
    const finalHandle = attr?.viaWire && attr.authorHandle ? attr.authorHandle : authorHandle;
    const finalProfileUrl = attr?.viaWire && attr.xUrl ? attr.xUrl : authorProfileUrl;
    const finalReporterId = dirEntry?.id || (attr?.viaWire ? attr.reporterId : null);
    const finalTrustTier = dirEntry?.trustTier || mediaMeta?.tier || (attr?.viaWire ? attr.trustTier : 2);
    const finalOutletId = dirEntry?.outletId || mediaMeta?.outletId || 'x_beat';
    const finalOutletName = dirEntry?.outletName || mediaMeta?.outletName || 'X Beat';

    const safeExt =
      expandedExtUrl && !isDirectXStatusUrl(expandedExtUrl) && !/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i.test(expandedExtUrl)
        ? sanitizeExternalUrl(expandedExtUrl, null)
        : null;

    const formatted = formatTweetBodyForDisplay(attr?.viaWire ? attr.cleanedText || bodyText : bodyText);
    const brk = classifyBreakingItem({
      type: 'tweet',
      title: formatted.text,
      fullText: bodyText,
      publishedAt: pubIso,
      reporterId: finalReporterId,
      author: finalAuthor,
      authorHandle: finalHandle
    });

    return {
      id: `x_status_${statusId}`,
      type: 'tweet',
      outletId: finalOutletId,
      outletName: finalOutletName,
      tier: finalTrustTier,
      trustTier: finalTrustTier,
      reporterId: finalReporterId,
      reporterName: finalAuthor,
      author: finalAuthor,
      authorHandle: finalHandle,
      authorProfileUrl: finalProfileUrl,
      title: formatted.text,
      fullText: bodyText,
      isFullTweet: formatted.isFullTweet,
      summary: '',
      url: canonicalUrl,
      externalUrl: safeExt && !isPaywalledPublisher('', safeExt) ? safeExt : null,
      externalTitle: safeExt && !isPaywalledPublisher('', safeExt) && externalTitle ? stripAggregatorBoilerplate(externalTitle) : null,
      externalDescription:
        safeExt && !isPaywalledPublisher('', safeExt) && externalDescription
          ? stripAggregatorBoilerplate(externalDescription).slice(0, 320)
          : null,
      imageUrl: mediaImageUrl && mediaImageUrl.startsWith('https://') ? mediaImageUrl : '',
      videoStreamUrl: videoStreamUrl && videoStreamUrl.startsWith('https://') ? videoStreamUrl : undefined,
      isAnimatedGif: Boolean(isAnimatedGif && videoStreamUrl && videoStreamUrl.startsWith('https://')) || undefined,
      isHighlightClip: Boolean(isHighlightClip && videoStreamUrl && videoStreamUrl.startsWith('https://')),
      duration: videoDurationFmt || undefined,
      embeddable: videoStreamUrl && videoStreamUrl.startsWith('https://') ? true : undefined,
      publishedAt: pubIso,
      isBreaking: brk.isBreaking,
      isInGameInjury: brk.isInGameInjury,
      breakingBadge: brk.breakingBadge,
      breakingPriority: brk.breakingPriority
    };
  };

  const HYDRATE_CONCURRENCY = 18;
  for (let i = 0; i < ordered.length; i += HYDRATE_CONCURRENCY) {
    await Promise.all(
      ordered.slice(i, i + HYDRATE_CONCURRENCY).map(async cand => {
        try {
          // 1. Primary: X public syndication `tweet-result` JSON (provides full text, expanded URLs, photos & quoted beat tweets)
          let hydratedItem = null;
          try {
            const synRes = await fetch(
              `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(cand.statusId)}&token=x`,
              { signal: AbortSignal.timeout(5000) }
            );
            if (synRes.ok) {
              const syn = await synRes.json();
              if (syn && typeof syn.text === 'string' && syn.text.trim()) {
                const pickSynExternalUrl = obj => {
                  const urls = Array.isArray(obj?.entities?.urls) ? obj.entities.urls : [];
                  const nonSocial = urls.find(
                    u => u?.expanded_url && !/^https?:\/\/(?:www\.)?(?:x|twitter)\.com\//i.test(u.expanded_url)
                  );
                  return (
                    nonSocial?.expanded_url ||
                    obj?.card?.binding_values?.card_url?.string_value ||
                    urls[0]?.expanded_url ||
                    ''
                  );
                };
                const pickSynCardImage = obj => {
                  const bv = obj?.card?.binding_values || {};
                  return (
                    bv.summary_photo_image_large?.image_value?.url ||
                    bv.summary_photo_image?.image_value?.url ||
                    bv.photo_image_full_size_large?.image_value?.url ||
                    bv.thumbnail_image_large?.image_value?.url ||
                    bv.thumbnail_image?.image_value?.url ||
                    ''
                  );
                };
                const rawExpUrl = pickSynExternalUrl(syn);
                const expandedSynUrl = rawExpUrl ? await expandShortenerUrl(rawExpUrl) : '';
                const synCardTitle = syn.card?.binding_values?.title?.string_value
                  ? decodeHtmlEntities(syn.card.binding_values.title.string_value)
                  : null;
                const synCardDesc = syn.card?.binding_values?.description?.string_value
                  ? decodeHtmlEntities(syn.card.binding_values.description.string_value)
                  : null;
                const synMedia = extractXSyndicationMedia(syn);
                const mediaThumb = synMedia.imageUrl || pickSynCardImage(syn) || '';
                const bestMp4 = synMedia.mp4Url;
                const vidDurMs = synMedia.durationMs;
                const vidDurSec = Math.round(vidDurMs / 1000);
                const vidDurFmt =
                  !synMedia.isAnimatedGif && vidDurMs >= 4000
                    ? `${Math.floor(vidDurSec / 60)}:${String(vidDurSec % 60).padStart(2, '0')}`
                    : '';
                const screenName = syn.user?.screen_name || cand.handle;
                hydratedItem = buildHydratedTweetItem({
                  statusId: cand.statusId,
                  handle: screenName,
                  snowMs: cand.snowMs,
                  dirEntry: resolveReporterFromNameOrHandle(screenName) || cand.dirEntry,
                  rawBodyText: syn.text,
                  fallbackAuthorName: decodeHtmlEntities(syn.user?.name || screenName),
                  fallbackAuthorUrl: `https://x.com/${screenName}`,
                  expandedExtUrl: expandedSynUrl,
                  externalTitle: synCardTitle,
                  externalDescription: synCardDesc,
                  mediaImageUrl: mediaThumb,
                  videoStreamUrl: bestMp4,
                  isAnimatedGif: synMedia.isAnimatedGif,
                  videoDurationFmt: vidDurFmt,
                  isHighlightClip: Boolean(bestMp4 && (synMedia.isAnimatedGif || vidDurMs >= 4000 || vidDurMs === 0))
                });

                // Also harvest quoted beat-reporter X status if present within 7-day window!
                const qt = syn.quoted_tweet;
                const qtId = qt?.id_str;
                const qtHandle = qt?.user?.screen_name;
                if (qtId && qtHandle && !hydratedMap.has(qtId)) {
                  const qtSnow = extractXSnowflakeTimestampMs(qtId);
                  const qtDir = resolveReporterFromNameOrHandle(qtHandle);
                  if (
                    qtSnow &&
                    qtSnow >= sevenDaysAgoMs &&
                    (qtDir || TRUSTED_MEDIA_X_HANDLES.has(qtHandle.toLowerCase()))
                  ) {
                    const qtMedia = extractXSyndicationMedia(qt);
                    const qtMp4 = qtMedia.mp4Url;
                    const qtDurMs = qtMedia.durationMs;
                    const qtDurSec = Math.round(qtDurMs / 1000);
                    const qtDurFmt =
                      !qtMedia.isAnimatedGif && qtDurMs >= 4000
                        ? `${Math.floor(qtDurSec / 60)}:${String(qtDurSec % 60).padStart(2, '0')}`
                        : '';
                    const qtRawUrl = pickSynExternalUrl(qt);
                    const qtExpUrl = qtRawUrl ? await expandShortenerUrl(qtRawUrl) : '';
                    const qtBuilt = buildHydratedTweetItem({
                      statusId: qtId,
                      handle: qtHandle,
                      snowMs: qtSnow,
                      dirEntry: qtDir,
                      rawBodyText: qt.text || '',
                      fallbackAuthorName: qt.user?.name || qtHandle,
                      fallbackAuthorUrl: `https://x.com/${qtHandle}`,
                      expandedExtUrl: qtExpUrl,
                      externalTitle: qt.card?.binding_values?.title?.string_value || null,
                      externalDescription: qt.card?.binding_values?.description?.string_value || null,
                      mediaImageUrl: qtMedia.imageUrl || pickSynCardImage(qt) || '',
                      videoStreamUrl: qtMp4,
                      isAnimatedGif: qtMedia.isAnimatedGif,
                      videoDurationFmt: qtDurFmt,
                      isHighlightClip: Boolean(qtMp4 && (qtMedia.isAnimatedGif || qtDurMs >= 4000 || qtDurMs === 0))
                    });
                    if (qtBuilt) hydratedMap.set(qtId, qtBuilt);
                  }
                }
              }
            }
          } catch {
            // Fall through to oEmbed
          }

          // 2. Fallback: X public oEmbed endpoint (`publish.twitter.com/oembed`)
          if (!hydratedItem) {
            const oeRes = await fetch(
              `https://publish.twitter.com/oembed?omit_script=true&url=${encodeURIComponent(cand.canonicalUrl)}`,
              { signal: AbortSignal.timeout(5500) }
            );
            if (!oeRes.ok) return;
            const oe = await oeRes.json();
            const pMatch = String(oe?.html || '').match(/<p[^>]*>([\s\S]*?)<\/p>/i);
            hydratedItem = buildHydratedTweetItem({
              statusId: cand.statusId,
              handle: cand.handle,
              snowMs: cand.snowMs,
              dirEntry: cand.dirEntry,
              rawBodyText: pMatch ? pMatch[1] : '',
              fallbackAuthorName: oe?.author_name || cand.handle,
              fallbackAuthorUrl: oe?.author_url || `https://x.com/${cand.handle}`,
              expandedExtUrl: '',
              mediaImageUrl: ''
            });
          }

          if (hydratedItem && !hydratedMap.has(cand.statusId)) {
            hydratedMap.set(cand.statusId, hydratedItem);
          }
        } catch {
          // Ignore single tweet timeout
        }
      })
    );
  }

  return [...hydratedMap.values()].sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
  );
}

export const FLAGSHIP_49ERS_PODCAST_SHOWS = [
  {
    id: 'the_gold_standard',
    collectionId: 1524313515,
    name: 'The Gold Standard',
    fullTitle: 'The Gold Standard: San Francisco 49ers Podcast Network',
    hosts: 'Rob "Stats" Guerrera & Levin Black',
    network: 'Audacy / Bleav',
    feedUrl: 'https://rss.amperwave.net/v2/feed/audacynetwork/927bb572b427ed0168d252cd464a874b',
    appleShowUrl: 'https://podcasts.apple.com/us/podcast/the-gold-standard-san-francisco-49ers-podcast-network/id1524313515'
  },
  {
    id: '49ers_talk',
    collectionId: 1153457233,
    name: '49ers Talk',
    fullTitle: '49ers Talk: A San Francisco 49ers Podcast',
    hosts: 'Matt Maiocco & Jennifer Lee Chan',
    network: 'NBC Sports Bay Area',
    feedUrl: 'https://feeds.simplecast.com/SCmnvidR',
    appleShowUrl: 'https://podcasts.apple.com/us/podcast/49ers-talk-a-san-francisco-49ers-podcast/id1153457233'
  },
  {
    id: '49ers_plus_minus',
    collectionId: 1827546443,
    name: '49ers +/-',
    fullTitle: '49ers Plus Minus',
    hosts: 'Tim Kawakami & Matt Barrows',
    network: 'The San Francisco Standard / Audacy',
    feedUrl: 'https://rss.amperwave.net/v2/feed/audacynetwork/49ers-plus-minus',
    appleShowUrl: 'https://podcasts.apple.com/us/podcast/49ers-plus-minus/id1827546443'
  },
  {
    id: 'dieter_and_hutch',
    collectionId: 1530087532,
    name: 'Dieter and Hutch',
    fullTitle: 'Dieter and Hutch',
    hosts: 'Dieter Kurtenbach & Jake Hutchinson',
    network: 'Bay Area News Group / KNBR',
    feedUrl: 'https://feeds.castos.com/85z8',
    appleShowUrl: 'https://podcasts.apple.com/us/podcast/dieter-and-hutch/id1530087532'
  },
  {
    id: 'locked_on_49ers',
    collectionId: 1143358718,
    name: 'Locked On 49ers',
    fullTitle: 'Locked On 49ers - Daily Podcast On The San Francisco 49ers',
    hosts: 'Brian Peacock & Eric Crocker',
    network: 'Locked On Podcast Network',
    feedUrl: 'https://rss.pdrl.fm/f9f75c/feeds.simplecast.com/P83yLSb_',
    appleShowUrl: 'https://podcasts.apple.com/us/podcast/locked-on-49ers-daily-podcast-on-the-san-francisco-49ers/id1143358718'
  },
  {
    id: 'lombardi_lounge',
    collectionId: 1757355831,
    name: 'Lombardi Lounge',
    fullTitle: 'The David Lombardi Lounge',
    hosts: 'David Lombardi',
    network: 'The SF Standard / Lombardi',
    feedUrl: 'https://feeds.megaphone.fm/NSM7362508743',
    appleShowUrl: 'https://podcasts.apple.com/us/podcast/the-david-lombardi-lounge/id1757355831'
  }
];

function cleanPodcastSummary(rawDesc = '', episodeTitle = '') {
  let txt = stripHtmlAndDecodeEntities(rawDesc)
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b(learn more about your ad choices[\s\S]*)$/i, '')
    .replace(/\b(support us by supporting our sponsors[\s\S]*)$/i, '')
    .replace(/\b(visit podcastchoices\.com[\s\S]*)$/i, '')
    .replace(/\b(follow & subscribe on all podcast platforms[\s\S]*)$/i, '')
    .replace(/\b(hosted by simplecast[\s\S]*)$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (episodeTitle && txt.toLowerCase().startsWith(episodeTitle.toLowerCase())) {
    txt = txt.slice(episodeTitle.length).replace(/^[\s\-—:|•]+/, '').trim();
  }

  if (txt.length > 320) {
    const cut = txt.slice(0, 318);
    const sp = cut.lastIndexOf(' ');
    txt = `${(sp > 220 ? cut.slice(0, sp) : cut).trim()}…`;
  }

  return txt || 'Latest San Francisco 49ers film, roster, injury, and matchup breakdown.';
}

/**
 * Fetches real episodes from the last 7 days across all 6 flagship 49ers podcasts
 * via Apple Podcasts Lookup API, neatly structured for By Date and By Podcast views.
 */
export async function fetchLatest49ersPodcasts7d(nowMs = Date.now()) {
  const cutoffMs = nowMs - 7 * 86400_000;
  const showsByColId = new Map(FLAGSHIP_49ERS_PODCAST_SHOWS.map(s => [Number(s.collectionId), s]));
  const idsParam = FLAGSHIP_49ERS_PODCAST_SHOWS.map(s => s.collectionId).join(',');

  const episodes = [];
  const showArtworkById = new Map();

  try {
    const res = await fetch(
      `https://itunes.apple.com/lookup?id=${idsParam}&entity=podcastEpisode&limit=14`,
      { signal: AbortSignal.timeout(9000) }
    );
    if (res.ok) {
      const json = await res.json();
      for (const item of json.results || []) {
        const colId = Number(item.collectionId);
        const showMeta = showsByColId.get(colId);
        if (!showMeta) continue;

        if (item.wrapperType === 'track' || item.kind === 'podcast') {
          if (item.artworkUrl600 || item.artworkUrl160) {
            showArtworkById.set(showMeta.id, item.artworkUrl600 || item.artworkUrl160);
          }
          continue;
        }

        if (item.wrapperType !== 'podcastEpisode') continue;
        const pubMs = item.releaseDate ? new Date(item.releaseDate).getTime() : NaN;
        if (!Number.isFinite(pubMs) || pubMs < cutoffMs || pubMs > nowMs + 6 * 3600_000) continue;

        const title = String(item.trackName || '').trim();
        if (!title) continue;

        const cleanAppleUrl = String(
          item.trackViewUrl || `${showMeta.appleShowUrl}?i=${item.trackId}`
        ).replace(/&uo=\d+/g, '');

        const durationMin = item.trackTimeMillis
          ? Math.max(1, Math.round(Number(item.trackTimeMillis) / 60_000))
          : null;

        episodes.push({
          id: `pod_${showMeta.id}_${item.trackId || pubMs}`,
          trackId: item.trackId || null,
          collectionId: showMeta.collectionId,
          showId: showMeta.id,
          showName: showMeta.name,
          showFullTitle: showMeta.fullTitle,
          hosts: showMeta.hosts,
          network: showMeta.network,
          title,
          summary: cleanPodcastSummary(item.description || item.shortDescription || '', title),
          publishedAt: new Date(pubMs).toISOString(),
          durationMinutes: durationMin,
          durationDisplay: durationMin ? `${durationMin} min` : 'Episode',
          artworkUrl: item.artworkUrl160 || item.artworkUrl600 || showArtworkById.get(showMeta.id) || '',
          appleEpisodeUrl: cleanAppleUrl,
          appleShowUrl: showMeta.appleShowUrl,
          feedUrl: item.feedUrl || showMeta.feedUrl,
          audioStreamUrl: item.episodeUrl || null
        });
      }
    }
  } catch {
    // Graceful fallback handled by caller if offline
  }

  episodes.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

  const shows = FLAGSHIP_49ERS_PODCAST_SHOWS.map(s => ({
    ...s,
    artworkUrl: showArtworkById.get(s.id) || episodes.find(e => e.showId === s.id)?.artworkUrl || '',
    episodeCount7d: episodes.filter(e => e.showId === s.id).length
  }));

  return {
    updatedAt: new Date(nowMs).toISOString(),
    windowDays: 7,
    shows,
    episodes
  };
}

function normLookup(name = '') {
  return String(name || '')
    .toLowerCase()
    .replace(/\b(jr\.?|sr\.?|ii|iii|iv)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

export async function buildClusteredNewsBriefs(liveVideos = [], rawItems = [], rosterPlayers = [], liveCtx = {}) {
  const embeddableLive = liveVideos.filter(v => v.embeddable);
  const currentWeek = Number(liveCtx.currentWeek || 9);
  const teamRecord = liveCtx.teamRecord || '6-1';
  const standingSummary = liveCtx.standingSummary || '1st in NFC West • #1 Seed in NFC';
  const pointDiffDisplay = liveCtx.pointDifferential || '+58';
  const um = liveCtx.upcomingMatchup || {};
  const oppName = um.oppName || 'Las Vegas Raiders';
  const oppShort = oppName.split(' ').slice(-1)[0] || oppName;
  const capGrossM = ((Number(liveCtx.capSpaceGross || 35_164_858)) / 1e6).toFixed(2);
  const cap2027Raw = Number(liveCtx.capSpace2027 ?? -31_540_066);
  const cap2027Label = `${cap2027Raw < 0 ? '-' : '+'}$${(Math.abs(cap2027Raw) / 1e6).toFixed(2)}M`;
  const spreadLabel = um.betting?.spread || 'SF -9.5';
  const openSpreadLabel = um.betting?.openingSpread || 'Opened SF -8.5';
  const totalLabel = um.betting?.overUnder || 51.5;
  const tradeDeadlineMs = new Date(liveCtx.tradeDeadlineIso || '2026-11-10T13:00:00-08:00').getTime();
  const isTradeWindowOpen = Date.now() <= tradeDeadlineMs;

  const fallbackBuckner = {
    videoId: 'x0TpSoyfx7I',
    url: 'https://www.youtube.com/watch?v=x0TpSoyfx7I',
    title: "Kyle Shanahan, 49ers detail DeForest Buckner's return to Bay Area after trade",
    channel: 'NBC Sports Bay Area & California',
    duration: '4:18',
    embeddable: true
  };
  const fallbackAiyuk = {
    videoId: 'iSImE2ZtboA',
    url: 'https://www.youtube.com/watch?v=iSImE2ZtboA',
    title: "Kyle Shanahan addresses Brandon Aiyuk's facility meeting & status",
    channel: 'ABC7 News Bay Area',
    duration: '0:26',
    embeddable: true
  };
  const fallbackMatchup = {
    videoId: '-nmqCYwl88g',
    url: 'https://www.youtube.com/watch?v=-nmqCYwl88g',
    title: '49ers coaches, players preview Week 9 matchup vs. Raiders',
    channel: 'NBC Sports Bay Area & California',
    duration: '5:12',
    embeddable: true
  };

  for (const fb of [fallbackBuckner, fallbackAiyuk, fallbackMatchup]) {
    const check = await verifyYouTubeEmbeddable(fb.videoId);
    fb.embeddable = check.embeddable;
    if (check.title) fb.title = check.title;
    if (check.authorName) fb.channel = check.authorName;
  }

  const shanahanBucknerVid =
    embeddableLive.find(v => v.title?.toLowerCase().includes('buckner') || v.title?.toLowerCase().includes('bosa')) ||
    fallbackBuckner;

  const aiyukVid =
    embeddableLive.find(v => v.title?.toLowerCase().includes('aiyuk') && v.videoId !== shanahanBucknerVid.videoId) ||
    fallbackAiyuk;

  const offenseFilmVid =
    embeddableLive.find(
      v =>
        (v.title?.toLowerCase().includes('raiders') ||
          v.title?.toLowerCase().includes('week 9') ||
          v.title?.toLowerCase().includes('preview')) &&
        v.videoId !== shanahanBucknerVid.videoId &&
        v.videoId !== aiyukVid.videoId
    ) || fallbackMatchup;

  const byNorm = new Map(rosterPlayers.map(p => [normLookup(p.name), p]));
  const pickPlayers = names =>
    names
      .map(n => byNorm.get(normLookup(n)))
      .filter(Boolean)
      .map(p => ({
        id: p.id,
        name: p.name,
        shortName: p.shortName || p.name,
        position: p.position,
        jersey: p.jersey,
        headshotUrl: p.headshotUrl || ''
      }));

  const articlePhotos = rawItems.filter(
    it => it.imageUrl && it.type === 'article' && !it.imageUrl.includes('ytimg.com')
  );
  const usedHeroUrls = new Set();

  function selectClusterPhoto(keywords = [], fallbackVideoId = '') {
    const kwLower = keywords.map(k => k.toLowerCase());
    let match = articlePhotos.find(it => {
      if (usedHeroUrls.has(it.imageUrl)) return false;
      const hay = `${it.title || ''} ${it.summary || ''} ${it.imageAlt || ''}`.toLowerCase();
      return kwLower.some(k => hay.includes(k));
    });
    if (!match) {
      match =
        articlePhotos.find(
          it =>
            !usedHeroUrls.has(it.imageUrl) &&
            !/\b(brawl|fight|arrest|jail)\b/i.test(`${it.title || ''} ${it.imageAlt || ''}`)
        ) || articlePhotos.find(it => !usedHeroUrls.has(it.imageUrl));
    }
    if (match) {
      usedHeroUrls.add(match.imageUrl);
      const safeHeroLink = sanitizeExternalUrl(match.url, '') || '';
      return {
        heroImageUrl: match.imageUrl,
        heroImageAlt: match.imageAlt || match.title || '49ers Beat Photography',
        heroImageSource: match.outletName || '49ers Beat Wire',
        heroImageLink: isPaywalledPublisher(match.outletName, safeHeroLink) ? '' : safeHeroLink,
        heroImageIsEditorial: true
      };
    }
    if (fallbackVideoId) {
      const ytUrl = `https://i.ytimg.com/vi/${fallbackVideoId}/hqdefault.jpg`;
      usedHeroUrls.add(ytUrl);
      return {
        heroImageUrl: ytUrl,
        heroImageAlt: '49ers Film & Podium Still',
        heroImageSource: 'YouTube HD Frame',
        heroImageLink: `https://www.youtube.com/watch?v=${fallbackVideoId}`,
        heroImageIsEditorial: false
      };
    }
    return {
      heroImageUrl: '',
      heroImageAlt: '',
      heroImageSource: '',
      heroImageLink: '',
      heroImageIsEditorial: false
    };
  }

  function escapeKwRegex(s = '') {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function matchSourceLinks(keywords = [], extraLinks = [], maxTotal = 14) {
    const compiledKws = keywords
      .map(k => String(k || '').toLowerCase().trim())
      .filter(Boolean)
      .map(k => ({ raw: k, rx: new RegExp(`\\b${escapeKwRegex(k)}\\b`, 'i') }));

    const seenUrls = new Set();
    const seenTitleKeys = new Set();
    const scoredCandidates = [];

    for (const rawIt of rawItems) {
      if (rawIt?.type === 'video' || rawIt?.isClickbait) continue;
      const it = promoteLinkDropTweetToArticle(rawIt);
      const isTw = it?.type === 'tweet' || it?.type === 'social';
      const resolvedUrl = isTw ? resolveOriginalTweetUrl(it, rawItems) : it?.url;

      const safeItemUrl = sanitizeExternalUrl(resolvedUrl, null);
      const dedupUrlKey =
        safeItemUrl && safeItemUrl.includes('x.com/search?')
          ? `${safeItemUrl}::${String(it.title || it.fullText || '').toLowerCase().slice(0, 50)}`
          : safeItemUrl;
      if (!safeItemUrl || seenUrls.has(dedupUrlKey) || isPaywalledPublisher(it.outletName, safeItemUrl)) continue;
      seenUrls.add(dedupUrlKey);
      if (
        isOffTopicLeagueFiller({
          url: safeItemUrl,
          title: it.title || '',
          summary: it.summary || it.fullText || '',
          hasRosterMatch: Array.isArray(it.mentionedPlayers) && it.mentionedPlayers.length > 0
        })
      ) {
        continue;
      }

      const hay = `${it.title || ''} ${it.summary || ''} ${it.fullText || ''}`.toLowerCase();
      let kwHitCount = 0;
      for (const kw of compiledKws) {
        if (kw.rx.test(hay)) kwHitCount += 1;
      }
      if (kwHitCount > 0) {
        const isGenericBeat = v => !v || /^(?:49ers|nfl)\s+beat$/i.test(String(v).trim());
        const authorName =
          (!isGenericBeat(it.author) ? it.author : '') ||
          (!isGenericBeat(it.reporterName) ? it.reporterName : '') ||
          (!isGenericBeat(it.channel) ? it.channel : '') ||
          (!isGenericBeat(it.outletName) ? it.outletName : '') ||
          it.author ||
          it.outletName ||
          '49ers Beat';
        const rawCleanBody = isTw
          ? stripRedundantAuthorBoilerplate(it.fullText || it.title || '', authorName)
          : String(it.externalTitle || it.title || '').trim();
        const cleanBody = decodeBasicEntitiesForOembed(rawCleanBody);
        const titleKey = cleanBody.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 52);
        if (!cleanBody || seenTitleKeys.has(titleKey)) continue;

        seenUrls.add(safeItemUrl);
        seenTitleKeys.add(titleKey);
        const xSalienceBonus = isDirectXStatusUrl(safeItemUrl)
          ? 14
          : isBlueskyPostUrl(safeItemUrl)
            ? -6
            : 0;
        const salience =
          kwHitCount * 22 +
          Number(it.signalScore || 68) +
          (!isTw ? 10 : 0) +
          (it.isBreaking ? 10 : 0) +
          xSalienceBonus;
        const displayLabel = cleanBody.length > 110 ? `${cleanBody.slice(0, 108).trim()}…` : cleanBody;
        const resolvedOutletLabel =
          (!isGenericBeat(it.outletName) ? it.outletName : '') ||
          (!isGenericBeat(it.channel) ? it.channel : '') ||
          authorName ||
          '49ers Beat';
        scoredCandidates.push({
          salience,
          link: {
            title: displayLabel,
            label: resolvedOutletLabel,
            url: safeItemUrl,
            author: authorName,
            authorHandle: it.authorHandle || null,
            outlet: resolvedOutletLabel,
            type: isTw ? 'tweet' : it.type || 'article',
            publishedAt: it.publishedAt || null
          }
        });
      }
    }

    scoredCandidates.sort((a, b) => b.salience - a.salience);
    const reserveForExtra = Math.min(2, extraLinks.length);
    const matched = scoredCandidates.slice(0, Math.max(4, maxTotal - reserveForExtra)).map(c => c.link);
    const finalSeen = new Set(matched.map(m => m.url));

    for (const ex of extraLinks) {
      const safeExUrl = sanitizeExternalUrl(ex?.url, null);
      if (safeExUrl && !finalSeen.has(safeExUrl) && matched.length < maxTotal) {
        finalSeen.add(safeExUrl);
        matched.push({ ...ex, label: ex.label || ex.outlet || 'Source', url: safeExUrl });
      }
    }
    return matched;
  }

  const nowMs = Date.now();
  const isoMinsAgo = mins => new Date(nowMs - mins * 60_000).toISOString();

  function latestPublishedFromSources(links = [], fallbackMinsAgo = 45) {
    const validMs = (links || [])
      .map(l => (l?.publishedAt ? new Date(l.publishedAt).getTime() : NaN))
      .filter(ms => Number.isFinite(ms) && ms <= nowMs);
    if (validMs.length > 0) {
      return new Date(Math.max(...validMs)).toISOString();
    }
    return isoMinsAgo(fallbackMinsAgo);
  }

  // Automatic Dynamic Cluster Synthesis for Future Weeks / Future Seasons (Week 10+, Playoffs, Offseason, 2027+)
  const is2026Week9Raiders =
    Number(liveCtx.seasonYear || 2026) === 2026 &&
    currentWeek === 9 &&
    (!um.oppAbbr || um.oppAbbr === 'LV');
  if (!is2026Week9Raiders) {
    const leadArticles = [...rawItems]
      .filter(it => it.type === 'article' || it.type === 'tweet')
      .sort(
        (a, b) =>
          (Number(b.isBreaking ? 15 : 0) + Number(b.signalScore || 68)) -
          (Number(a.isBreaking ? 15 : 0) + Number(a.signalScore || 68))
      );
    const activeTeamCtx = resolveTeamConfig(liveCtx.team || getActiveTeamConfig());
    const activeTeamEspnUrl = `https://www.espn.com/nfl/team/_/name/${activeTeamCtx.espnAbbr}/${activeTeamCtx.otcSlug}`;
    const matchupLinks = matchSourceLinks([oppShort.toLowerCase(), `week ${currentWeek}`, ...(activeTeamCtx.coachesSeed?.hc ? [activeTeamCtx.coachesSeed.hc.split(/\s+/).pop().toLowerCase()] : [])], [
      {
        title: `${oppName} vs. ${activeTeamCtx.nickname} Week ${currentWeek} Gamecast — ESPN`,
        url: um.gameUrl || activeTeamEspnUrl,
        outlet: 'ESPN',
        type: 'article'
      }
    ]);
    const healthLinks = matchSourceLinks(['injury', 'practice', 'questionable', 'ir', 'out', 'doubtful'], [
      {
        title: `Official ${activeTeamCtx.nickname} Injury Report`,
        url: activeTeamCtx.clubInjuryUrl,
        outlet: activeTeamCtx.clubDomain,
        type: 'article'
      }
    ]);
    const capLinks = matchSourceLinks(
      ['cap', 'contract', 'restructure', 'bonus', 'trade', 'deadline', 'allen', 'keenan', 'reinstatement', 'aiyuk', 'buckner', 'roster move'],
      [
        {
          title: 'San Francisco 49ers Salary Cap Table — OverTheCap',
          url: 'https://overthecap.com/salary-cap/san-francisco-49ers',
          outlet: 'OverTheCap',
          label: 'OverTheCap',
          type: 'cap'
        }
      ]
    );

    // Extract live quantitative leaders & CBA Article 13 post-rollover net balance
    const passLeader = rosterPlayers
      .filter(p => p.stats2026?.passing?.attempts >= 20)
      .sort((a, b) => (b.stats2026.passing.epa || 0) - (a.stats2026.passing.epa || 0))[0];
    const sackLeader = rosterPlayers
      .filter(p => (p.stats2026?.defense?.sacks || 0) > 0)
      .sort((a, b) => (b.stats2026.defense.sacks || 0) - (a.stats2026.defense.sacks || 0))[0];
    const sfOutCount = rosterPlayers.filter(
      p => p.rosterBucket === 'active' && p.health?.playProbabilityPct === 0
    ).length;
    const sfQCount = rosterPlayers.filter(
      p => p.rosterBucket === 'active' && p.health?.playProbabilityPct > 0 && p.health?.playProbabilityPct < 85
    ).length;
    const postRolloverNetRaw = Math.max(0, Number(liveCtx.capSpaceGross || 35_164_858)) + cap2027Raw;
    const postRolloverLabel = `${postRolloverNetRaw >= 0 ? '+' : '-'}$${(Math.abs(postRolloverNetRaw) / 1e6).toFixed(2)}M`;

    const rawSpreadStr = String(um.betting?.spread || '');
    const rawOuNum = Number(um.betting?.overUnder);
    const cleanedSpreadStr = rawSpreadStr.replace(/\b49ers\b/gi, 'SF');
    const isPickEm = /\b(?:pk|pick(?:'em|\s*em)?|even)\b/i.test(cleanedSpreadStr);
    const spMatch =
      cleanedSpreadStr.match(/([+-]\d+(?:\.\d+)?)/) ||
      cleanedSpreadStr.match(/(?:^|[\s:])(\d+(?:\.\d+)?)\b/);
    let impliedTotalsNote = '';
    if ((isPickEm || spMatch) && Number.isFinite(rawOuNum) && rawOuNum > 25) {
      const sv = isPickEm ? 0 : Number(spMatch[1]);
      const sfMentioned = /\b(?:sf|niners|san francisco)\b/i.test(cleanedSpreadStr);
      const oppMentioned =
        !sfMentioned &&
        new RegExp(`\\b(${escapeKwRegex(oppShort)}|${escapeKwRegex(um.oppAbbr || '')}|${escapeKwRegex(oppName)})\\b`, 'i').test(
          cleanedSpreadStr
        );
      const sfFav = sfMentioned ? sv < 0 : oppMentioned ? sv > 0 : sv < 0;
      const absSv = Math.abs(sv);
      const sfImp = ((rawOuNum + (sfFav ? absSv : -absSv)) / 2).toFixed(1);
      const oppImp = ((rawOuNum - (sfFav ? absSv : -absSv)) / 2).toFixed(1);
      impliedTotalsNote = ` (implied score SF ${sfImp} – ${oppShort} ${oppImp})`;
    }

    const topVid = embeddableLive[0] || liveVideos[0] || null;
    const secondVid = embeddableLive[1] || liveVideos[1] || null;

    const dynamicClusters = [
      {
        id: `cluster_matchup_wk${currentWeek}`,
        publishedAt: latestPublishedFromSources(matchupLinks, 28),
        category: 'scheme',
        categoryLabel: `Week ${currentWeek} Matchup Briefing`,
        headline:
          leadArticles.find(
            a =>
              a.type === 'article' &&
              a.title &&
              a.title.length >= 24 &&
              a.title.length <= 135 &&
              /\b(49ers|niners|san francisco|shanahan|purdy)\b/i.test(a.title) &&
              new RegExp(`\\b(${escapeKwRegex(oppShort)}|week\\s*${currentWeek})\\b`, 'i').test(a.title) &&
              !/\b(inactives|fantasy|waiver|d\/st)\b/i.test(a.title)
          )?.title ||
          `Week ${currentWeek} Preparation: 49ers (${teamRecord}) Shift Focus to ${oppName} (${um.oppRecord || 'NFL'})`,
        synthesizedFromCount: matchupLinks.length,
        signalScore: 95,
        citedReporterIds: ['matt_maiocco', 'matt_barrows', 'nick_wagoner', 'david_lombardi', 'kyle_shanahan'],
        ...selectClusterPhoto([oppShort.toLowerCase(), 'shanahan', 'purdy', '49ers'], topVid?.videoId || ''),
        featuredPlayers: pickPlayers(['Brock Purdy', 'Nick Bosa', 'Christian McCaffrey', 'George Kittle', 'Fred Warner']),
        sourceLinks: matchupLinks,
        hardFacts: [
          `San Francisco enters Week ${currentWeek} at ${teamRecord} (${standingSummary}, ${pointDiffDisplay}).`,
          um.kickoffDisplay
            ? `Kickoff vs. ${oppName}: ${um.kickoffDisplay} at ${um.venue || "Levi's Stadium"} (${um.betting?.spread || 'Pick'}, O/U ${um.betting?.overUnder || '—'}${impliedTotalsNote}).`
            : `Upcoming slate focus shifts directly to ${oppName}.`,
          ...(leadArticles.slice(0, 2).map(a => a.title).filter(Boolean))
        ].slice(0, 3),
        schemeAndCapTakeaways: [
          passLeader
            ? `${passLeader.name} anchors Kyle Shanahan's early-down play-action & motion sequencing (${passLeader.stats2026.passing.epa >= 0 ? '+' : ''}${Number(passLeader.stats2026.passing.epa).toFixed(1)} passing EPA, ${passLeader.stats2026.passing.yards} yds)${sackLeader ? ` while ${sackLeader.name} paces the Wide-9 rush (${sackLeader.stats2026.defense.sacks} sacks)` : ''}.`
            : um.coachingMatchup?.summary ||
              `Kyle Shanahan's play-action and outside-zone sequencing remains anchored by Brock Purdy, Christian McCaffrey, and George Kittle.`,
          `CBA Rollover Bridge: San Francisco's $${capGrossM}M in gross 2026 space converts the ${cap2027Label} 2027 projection into a ${postRolloverLabel} net post-rollover balance.`
        ],
        consensusVsDissent:
          'Beat reporting emphasizes trench health, red-zone efficiency, and clean turnover margin as the decisive Week-to-Week swing variables.',
        videoClip: topVid
          ? {
              videoId: topVid.videoId,
              url: `https://www.youtube.com/watch?v=${topVid.videoId}`,
              embeddable: topVid.embeddable !== false,
              title: topVid.title,
              channel: topVid.channel,
              duration: topVid.duration || 'Video',
              thumbnailUrl: `https://i.ytimg.com/vi/${topVid.videoId}/hqdefault.jpg`,
              startSeconds: 0,
              timestampLabel: topVid.title
            }
          : null
      },
      {
        id: `cluster_health_roster_wk${currentWeek}`,
        publishedAt: latestPublishedFromSources(healthLinks, 65),
        category: 'film',
        categoryLabel: liveCtx.isBeforePracticeWindow ? 'Injury & Roster Wire' : 'Practice & Roster Wire',
        headline: liveCtx.isBeforePracticeWindow
          ? `Week ${currentWeek} Medical & Roster Ledger: Post-Game Evaluations & 21-Day Return Windows`
          : `Week ${currentWeek} Practice & Availability Report: Key 49ers Injury Designations & Rotation Notes`,
        synthesizedFromCount: healthLinks.length,
        signalScore: 93,
        citedReporterIds: ['nick_wagoner', 'matt_maiocco', 'matt_barrows', 'david_lombardi'],
        ...selectClusterPhoto(['injury', 'halton', 'lenoir', 'bosa', 'williams'], secondVid?.videoId || ''),
        featuredPlayers: pickPlayers(['Trent Williams', 'Nick Bosa', 'Christian McCaffrey', 'DeForest Buckner', 'Deommodore Lenoir']),
        sourceLinks: healthLinks,
        hardFacts:
          (liveCtx.practiceSummaryBullets && liveCtx.practiceSummaryBullets.length > 0
            ? liveCtx.practiceSummaryBullets
            : [
                `Active-53 availability check for Week ${currentWeek}: ${sfOutCount} player(s) ruled Out and ${sfQCount} player(s) carrying Questionable/Doubtful play-probability tags.`,
                `Opponent check: ${oppName} carries ${um.opponentHealth?.summary?.ruledOutCount ?? 0} Out and ${um.opponentHealth?.summary?.questionableOrDoubtfulCount ?? 0} Questionable players.`
              ]),
        schemeAndCapTakeaways: [
          'Player-specific veteran rest days (Trent Williams, Christian McCaffrey, Nick Bosa) and NFL 5-Step Concussion Protocol gates are separated from acute soft-tissue tags in our availability model.',
          `Multi-Year Cap Rollover: Carrying SF's $${capGrossM}M 2026 space into 2027 produces a ${postRolloverLabel} net post-rollover cap balance.`
        ],
        consensusVsDissent: liveCtx.isBeforePracticeWindow
          ? `Official Week ${currentWeek} practice participation opens Wednesday afternoon at SAP Performance Facility.`
          : 'Friday practice participation remains the primary clearance gate for soft-tissue game-time decisions.',
        videoClip: secondVid
          ? {
              videoId: secondVid.videoId,
              url: `https://www.youtube.com/watch?v=${secondVid.videoId}`,
              embeddable: secondVid.embeddable !== false,
              title: secondVid.title,
              channel: secondVid.channel,
              duration: secondVid.duration || 'Video',
              thumbnailUrl: `https://i.ytimg.com/vi/${secondVid.videoId}/hqdefault.jpg`,
              startSeconds: 0,
              timestampLabel: secondVid.title
            }
          : null
      },
      {
        id: `cluster_cap_horizon_wk${currentWeek}`,
        publishedAt: latestPublishedFromSources(capLinks, 120),
        category: 'cap',
        categoryLabel: 'Cap & Roster Mechanics',
        headline: byNorm.has('keenanallen')
          ? `Keenan Allen Deadline Acquisition & 49ers Front Office Ledger ($${capGrossM}M Space vs. ${cap2027Label} 2027 Horizon)`
          : `49ers Front Office Ledger ($${capGrossM}M Space vs. ${cap2027Label} 2027 Horizon): CBA Rollover Mechanics`,
        synthesizedFromCount: capLinks.length,
        signalScore: 91,
        citedReporterIds: ['tom_pelissero', 'matt_barrows', 'david_lombardi', 'field_yates', 'adam_schefter'],
        ...selectClusterPhoto(['allen', 'lynch', 'purdy', 'cap', 'contract'], ''),
        featuredPlayers: pickPlayers(['Keenan Allen', 'DeForest Buckner', 'Brock Purdy', 'Nick Bosa', 'Fred Warner', 'Trent Williams']).slice(0, 5),
        sourceLinks: capLinks,
        hardFacts: [
          ...(byNorm.has('keenanallen')
            ? [
                'At the Nov 10 NFL trade deadline, San Francisco acquired WR Keenan Allen (40 rec, 351 yds, 1 TD, 20 first downs, +6.98 EPA in 8g) from Indianapolis for a 2027 6th-round pick (via BAL) on an expiring 1-year rental ($0 2027 cap liability).'
              ]
            : []),
          `OverTheCap's live ledger lists San Francisco with $${capGrossM}M in gross 2026 cap space (#1 in NFC) against a ${cap2027Label} projected 2027 cap balance on a $327M estimated ceiling.`,
          'Unused 2026 cap dollars carry over 1-for-1 into 2027 under Article 13 of the NFL CBA, directly offsetting next season\'s projected deficit.',
          'Rookie-scale contributors from the 2025–2026 draft classes continue insulating rotational depth costs.'
        ].slice(0, 3),
        schemeAndCapTakeaways: [
          'Option-Bonus Structure: Purdy and Bosa option prorations keep immediate base salaries low while preserving pre-April flexibility.',
          'Post-June 1 Accounting: Any transaction executed after June 1 defers unamortized future-year bonus acceleration into 2027.'
        ],
        consensusVsDissent: 'Front office discipline prioritizes expiring rentals and 2027 rollover cushion over multi-year veteran guarantees.',
        videoClip: null
      }
    ];

    return dynamicClusters;
  }

  const bosaLinks = matchSourceLinks(['buckner', 'bosa', 'mccaffrey', 'injury', 'status'], [
    {
      title: 'Kyle Shanahan Full Press Conference: DeForest Buckner Trade & Week 9 Prep',
      url: 'https://www.youtube.com/watch?v=pb6-G63jccQ',
      outlet: 'San Francisco 49ers (YouTube)',
      type: 'video'
    },
    {
      title: 'Official 49ers Week 9 Injury Report',
      url: 'https://www.49ers.com/team/injury-report/',
      outlet: '49ers.com',
      type: 'article'
    }
  ]);

  const aiyukLinks = matchSourceLinks(['aiyuk', 'rosenhaus', 'reinstated', 'reinstatement'], [
    {
      title: 'Brandon Aiyuk Contract & Cap Breakdown — OverTheCap',
      url: 'https://overthecap.com/player/brandon-aiyuk/8765/',
      outlet: 'OverTheCap',
      type: 'cap'
    }
  ]);

  const matchupLinks = matchSourceLinks(['raiders', 'kubiak', 'crosby', 'purdy', 'week 9'], [
    {
      title: 'Raiders vs. 49ers Week 9 Matchup & Injury Gamecast — ESPN',
      url: um.gameUrl || 'https://www.espn.com/nfl/game/_/gameId/401873047/raiders-49ers',
      outlet: 'ESPN',
      type: 'article'
    },
    {
      title: 'nflverse 2026 Play-by-Play EPA & CPOE Dataset',
      url: 'https://github.com/nflverse/nflverse-data',
      outlet: 'nflverse',
      type: 'stats'
    }
  ]);

  const tradeLinks = matchSourceLinks(['trade', 'deadline', 'lynch', 'cap'], [
    {
      title: 'San Francisco 49ers 2026–2030 Salary Cap Table — OverTheCap',
      url: 'https://overthecap.com/salary-cap/san-francisco-49ers',
      outlet: 'OverTheCap',
      type: 'cap'
    },
    {
      title: 'NFL Official Transactions Wire — ESPN',
      url: 'https://www.espn.com/nfl/transactions',
      outlet: 'ESPN',
      type: 'article'
    }
  ]);

  // Derive active rotational DEs strictly from live `rosterPlayers` (zero stale/retired player names!)
  const activeRotationalEdges = rosterPlayers
    .filter(
      p =>
        p.rosterBucket === 'active' &&
        ['DE', 'EDGE'].includes(p.position) &&
        !/nick bosa/i.test(p.name)
    )
    .sort((a, b) => (b.primarySnapPct || 0) - (a.primarySnapPct || 0))
    .map(p => p.name);
  const edgeRotLabel =
    activeRotationalEdges.length >= 3
      ? `${activeRotationalEdges[0]}, ${activeRotationalEdges[1]}, and ${activeRotationalEdges[2]}`
      : activeRotationalEdges.join(' and ') || 'Keion White, Mykel Williams, and rookie Romello Height';

  const week9Clusters = [
    {
      id: 'cluster_bosa_buckner_week9',
      publishedAt: latestPublishedFromSources(bosaLinks, 42),
      category: 'film',
      categoryLabel: 'Trench & Health Briefing',
      headline: 'Nick Bosa & Christian McCaffrey Cleared for Week 9; Full Wide-9 Front Debuts Under DC Raheem Morris With DeForest Buckner & Osa Odighizuwa',
      synthesizedFromCount: bosaLinks.length,
      signalScore: 96,
      citedReporterIds: ['nick_wagoner', 'matt_maiocco', 'matt_barrows', 'kyle_shanahan', 'tim_ryan', 'david_lombardi'],
      ...selectClusterPhoto(['bosa', 'buckner', 'mccaffrey', 'odighizuwa', 'defensive line'], shanahanBucknerVid.videoId),
      featuredPlayers: pickPlayers(['Nick Bosa', 'Christian McCaffrey', 'DeForest Buckner', 'Osa Odighizuwa', 'Fred Warner']),
      sourceLinks: bosaLinks,
      hardFacts: [
        'Nick Bosa returns Sunday vs. Las Vegas for the first time since Week 2 without a restrictive game designation (LP/LP/FP) after clearing post-Bye full-speed pass-rush reps.',
        "Christian McCaffrey (Hamstring — DNP/LP/FP) progressed cleanly to a full participant Friday and carries no game status designation for Sunday at Levi's Stadium (1:25 PM PT, FOX).",
        'Week 9 marks the first snap sequence under DC Raheem Morris pairing Nick Bosa and Keion White (3.5 sacks) on the edges with newly re-acquired DeForest Buckner (4.0 sacks, 8 QB hits) and Osa Odighizuwa (#92, 2.0 sacks, 7 QB hits) at 3-tech / 2i interior alignments.'
      ],
      schemeAndCapTakeaways: [
        'Pass-Rush Stunt Geometry: Having both Buckner (6\'7", 34.4" arms) and Odighizuwa inside keeps Mykel Williams on the edge full-time and forces opposing protections to slide interior help, isolating Bosa 1-on-1 on the Wide-9 rail without needing 5-man pressures.',
        "Run-Fit Impact vs. Raiders Outside Zone: Raiders HC Klint Kubiak runs heavy wide-zone/boot action with Kirk Cousins, Ashton Jeanty, and Brock Bowers; Buckner's vertical knock-back disrupts playside combo climbs to Fred Warner."
      ],
      consensusVsDissent: `Unanimous beat consensus that SF will still manage Bosa around 42–48 snaps (~68% share) in his first game back, rotating ${edgeRotLabel} across early run downs and speed-rush situations.`,
      videoClip: {
        videoId: shanahanBucknerVid.videoId,
        url: `https://www.youtube.com/watch?v=${shanahanBucknerVid.videoId}`,
        embeddable: shanahanBucknerVid.embeddable !== false,
        title: shanahanBucknerVid.title,
        channel: shanahanBucknerVid.channel,
        duration: shanahanBucknerVid.duration || '4:18',
        thumbnailUrl: `https://i.ytimg.com/vi/${shanahanBucknerVid.videoId}/hqdefault.jpg`,
        startSeconds: 0,
        timestampLabel: "Shanahan & 49ers detail DeForest Buckner's return & Week 9 DL rotation"
      }
    },
    {
      id: 'cluster_aiyuk_reinstatement_cap',
      publishedAt: latestPublishedFromSources(aiyukLinks, 68),
      category: 'cap',
      categoryLabel: 'Cap & Roster Mechanics',
      headline: 'Brandon Aiyuk Meets With 49ers Brass Seeking Reinstatement: Contract, Cap & WR Depth Implications',
      synthesizedFromCount: aiyukLinks.length,
      signalScore: 94,
      citedReporterIds: ['adam_schefter', 'nick_wagoner', 'matt_barrows', 'matt_maiocco', 'david_lombardi', 'field_yates'],
      ...selectClusterPhoto(['aiyuk', 'receiver', 'reinstatement', 'contract'], aiyukVid.videoId),
      featuredPlayers: pickPlayers(['Brandon Aiyuk', 'Brandin Cooks', 'Jacob Cowing', 'Demarcus Robinson', 'George Kittle']),
      sourceLinks: aiyukLinks,
      hardFacts: [
        'Brandon Aiyuk and agent Drew Rosenhaus met with 49ers leadership at SAP Performance Facility on Friday, Nov 6, stating he is physically healthy and seeking reinstatement; NFL Network notes ~$13M in bonus forfeiture complicates a simple release.',
        'With Aiyuk on Reserve/Left Squad, Mike Evans (27 rec, 420 yds, +40.9 EPA — Out, Ribs/Achilles) and Deebo Samuel Sr. (16 rec, 206 yds — Out, Hamstring) ruled Out on the active roster, and Christian Kirk (placed on IR Saturday, Knee - Meniscus, earliest eligible Week 13), Ricky Pearsall (Season-Ending IR, PCL surgery), and rookie De\'Zhaun Stribling (IR, Ankle) on Injured Reserve, San Francisco activated Demarcus Robinson from IR ahead of Sunday.',
        `Under OverTheCap's 2026 ledger ($${capGrossM}M gross cap space vs. ${cap2027Label} projected in 2027), any Post-June 1 trade or release keeps current-year proration on 2026 while deferring remaining future bonus acceleration into 2027.`
      ],
      schemeAndCapTakeaways: [
        `Cap Math Reality: Because prorated signing/option bonus acceleration after June 1 splits remaining future-year proration into 2027 dead money, resolving Aiyuk's contract preserves 2026 cap room ($${capGrossM}M) for CBA Article 13 rollover into 2027.`,
        'On-Field Week 9 WR Rotation: Jordan Watkins (6/9, 138 yds), Brandin Cooks (#84), Jacob Cowing (#4), and newly activated Demarcus Robinson off IR handle 11-personnel WR snaps alongside high-volume 21/12-personnel focal points George Kittle and Christian McCaffrey.'
      ],
      consensusVsDissent: "National insiders (Schefter/Pelissero/Maiocco/Barrows) note Friday's NFL personnel notice included no immediate reinstatement, pointing toward a structured trade or settlement rather than immediate snap reintegration.",
      videoClip: {
        videoId: aiyukVid.videoId,
        url: `https://www.youtube.com/watch?v=${aiyukVid.videoId}`,
        embeddable: aiyukVid.embeddable !== false,
        title: aiyukVid.title,
        channel: aiyukVid.channel,
        duration: aiyukVid.duration || '0:26',
        thumbnailUrl: `https://i.ytimg.com/vi/${aiyukVid.videoId}/hqdefault.jpg`,
        startSeconds: 0,
        timestampLabel: 'Shanahan podium response on Aiyuk facility meeting'
      }
    },
    {
      id: 'cluster_shanahan_vs_kubiak_week9',
      publishedAt: latestPublishedFromSources(matchupLinks, 135),
      category: 'scheme',
      categoryLabel: 'All-22 Matchup Preview',
      headline: "Shanahan & Raheem Morris vs. Klint Kubiak Chess Match: Decoding the 4-4 Raiders' Visit & Maxx Crosby Protection Plan",
      synthesizedFromCount: matchupLinks.length,
      signalScore: 95,
      citedReporterIds: ['jonnydel', 'eric_crocker', 'matt_maiocco', 'kyle_posey', 'ben_solak', 'greg_papa'],
      ...selectClusterPhoto(['raiders', 'purdy', 'shanahan', 'kubiak', 'kittle', 'crosby'], offenseFilmVid.videoId),
      featuredPlayers: pickPlayers(['Brock Purdy', 'Trent Williams', 'George Kittle', 'Kyle Juszczyk', 'Deommodore Lenoir']),
      sourceLinks: matchupLinks,
      hardFacts: [
        `The ${teamRecord} 49ers (${standingSummary}, ${pointDiffDisplay}) enter Week 9 with a +7-day rest advantage off their Week 8 Bye priced at ${spreadLabel} (${openSpreadLabel}, ${totalLabel} O/U, 1:25 PM PT on FOX) vs. Las Vegas (${um.oppRecord || '4-4'}).`,
        "Raiders first-year HC Klint Kubiak served on Kyle Shanahan's 2023 NFC Championship staff as Passing Game Specialist and enters off a 38-33 Week 8 win behind QB Kirk Cousins, TE Brock Bowers, and extended TE Michael Mayer (36 rec, 351 yds).",
        'Through 7 games, Brock Purdy & the 49ers offense rank top-3 in Passing EPA (+63.23) and CPOE (+4.25%), averaging 8.28 yards per pass attempt with only 7 sacks allowed (3.2% sack rate, #2 NFL).'
      ],
      schemeAndCapTakeaways: [
        "Neutralizing Maxx Crosby (#98): Expect heavy 21-personnel chip-and-release help from George Kittle and Kyle Juszczyk on right tackle Colton McKivitz's edge whenever Crosby flips away from Trent Williams.",
        "Defending Kubiak's 12-Personnel Boot/Crossers: Las Vegas pairs Brock Bowers and Michael Mayer with Kirk Cousins play-action; DC Raheem Morris's disguised split-safety rotations plus Fred Warner and Deommodore Lenoir are built to bait intermediate throws."
      ],
      consensusVsDissent: "Film analysts highlight Las Vegas's vulnerability defending middle-of-field seam/choice routes against linebackers (Nakobe Dean / Quay Walker)—prime territory for Kittle and McCaffrey option routes.",
      videoClip: {
        videoId: offenseFilmVid.videoId,
        url: `https://www.youtube.com/watch?v=${offenseFilmVid.videoId}`,
        embeddable: offenseFilmVid.embeddable !== false,
        title: offenseFilmVid.title,
        channel: offenseFilmVid.channel,
        duration: offenseFilmVid.duration || '5:12',
        thumbnailUrl: `https://i.ytimg.com/vi/${offenseFilmVid.videoId}/hqdefault.jpg`,
        startSeconds: 0,
        timestampLabel: '49ers coaches & players preview Week 9 matchup vs. Las Vegas Raiders'
      }
    }
  ];

  if (isTradeWindowOpen) {
    week9Clusters.push({
      id: 'cluster_trade_deadline_countdown',
      publishedAt: latestPublishedFromSources(tradeLinks, 185),
      category: 'roster',
      categoryLabel: 'Trade Window Intel',
      headline: 'Countdown to the Nov 10 Trade Deadline: Evaluating 49ers WR/12-Personnel TE, Left Guard & Expiring Edge Rentals',
      synthesizedFromCount: tradeLinks.length,
      signalScore: 93,
      citedReporterIds: ['adam_schefter', 'ian_rapoport', 'matt_barrows', 'matt_maiocco', 'albert_breer'],
      ...selectClusterPhoto(['trade', 'deadline', 'lynch', 'cap', '49ers'], '1r03PLzYU54'),
      featuredPlayers: pickPlayers(['DeForest Buckner', 'Osa Odighizuwa', 'Brock Purdy', 'George Kittle']),
      sourceLinks: tradeLinks,
      hardFacts: [
        'The 2026 NFL Trade Deadline arrives Tuesday, Nov 10 at 1:00 PM PT (4:00 PM ET).',
        `After sending their 2027 4th-round pick to Indianapolis for DT DeForest Buckner ($7.90M 2026 cap charge absorbed from ~$41.26M pre-Buckner room), John Lynch & Paraag Marathe hold $${capGrossM}M in gross 2026 cap space (#1 in NFC) and 6 remaining 2027 draft picks (Rd 1, 2, 3, 5, 6-BAL, 7-KC).`,
        'With six receivers unavailable (Evans, Samuel, Kirk, Pearsall, Stribling, Aiyuk) and NFC West rival Seattle acquiring All-Pro LG Quenton Nelson, front office calls prioritize WR/pass-catching 12-personnel TE, Left Guard pass protection (Connor Colby pressure spike), and expiring Edge rentals.'
      ],
      schemeAndCapTakeaways: [
        "Purchasing-Power Leverage (9/18ths Proration): With 9 weeks elapsed in an 18-week season, SF can absorb 50% (9/18ths) of an incoming rental's 2026 base salary directly—keeping pick costs down to Day 3 rather than paying sellers to eat cash.",
        `2027 Cap Deficit Constraint (${cap2027Label} Projected): Because OverTheCap projects San Francisco at ${cap2027Label} in 2027 on an estimated $327M ceiling, unused 2026 cap rolls over 1-for-1 under CBA Article 13—making expiring 2026 rentals ($0 in 2027) or cheap rookie deals strongly preferred over multi-year veteran guarantees.`
      ],
      consensusVsDissent: 'Beat & national insiders (Schefter, Rapoport, Barrows, Maiocco) expect SF to pursue Day-3 expiring rentals or rookie-scale fits (Adonai Mitchell, Josh Downs, Rashod Bateman, Greg Dulcich, or Khalil Mack) while protecting 2027 Round 1–3 picks.',
      videoClip: null
    });
  }

  // Run automated anti-hallucination roster validation on every synthesized brief cluster
  return week9Clusters.map(cl => {
    const check = validateNoHallucinatedRosterClaims(
      `${cl.headline} ${(cl.hardFacts || []).join(' ')} ${(cl.schemeAndCapTakeaways || []).join(' ')} ${cl.consensusVsDissent || ''}`,
      rosterPlayers
    );
    if (check.valid) return cl;
    return {
      ...cl,
      headline: sanitizeHallucinatedRosterText(cl.headline, rosterPlayers),
      hardFacts: (cl.hardFacts || []).map(f => sanitizeHallucinatedRosterText(f, rosterPlayers)),
      schemeAndCapTakeaways: (cl.schemeAndCapTakeaways || []).map(f => sanitizeHallucinatedRosterText(f, rosterPlayers)),
      consensusVsDissent: sanitizeHallucinatedRosterText(cl.consensusVsDissent || '', rosterPlayers)
    };
  });
}

export function buildFrontOfficeCapBlueprint(capYears = {}, capPlayers = [], seasonYear = 2026) {
  const yrKey = capYears?.[String(seasonYear)]
    ? String(seasonYear)
    : Object.keys(capYears || {}).sort()[0] || '2026';
  const nextYrNum = Number(yrKey) + 1;
  const nextYrKey = String(nextYrNum);

  const topSeason = [...capPlayers]
    .filter(p => p.contractsByYear?.[yrKey])
    .sort((a, b) => (b.contractsByYear[yrKey].capNumber || 0) - (a.contractsByYear[yrKey].capNumber || 0));

  const restructureCandidates = topSeason
    .filter(p => (p.contractsByYear[yrKey]?.transactions?.restructure?.capSavings || 0) >= 1_000_000)
    .slice(0, 6)
    .map(p => ({
      id: p.id || p.otcId,
      name: p.name,
      position: p.position || 'VET',
      jersey: p.jersey ?? null,
      headshotUrl: p.headshotUrl || '',
      otcUrl: sanitizeExternalUrl(p.otcUrl, OTC_TEAM_CAP_URL),
      capHit2026: p.contractsByYear[yrKey].capNumber,
      baseSalary2026: p.contractsByYear[yrKey].baseSalary,
      maxRestructureSavings: p.contractsByYear[yrKey].transactions.restructure.capSavings,
      rationale: 'High base/option conversion capacity over remaining contract + void years; preserves immediate rollover cap.'
    }));

  const cutOrTradeCandidates = topSeason
    .filter(p => {
      const tx = p.contractsByYear[yrKey]?.transactions;
      return (tx?.june_1_trade?.capSavings || 0) >= 2_000_000 || (tx?.june_1_cut?.capSavings || 0) >= 2_000_000;
    })
    .slice(0, 6)
    .map(p => {
      const cur = p.contractsByYear[yrKey];
      return {
        id: p.id || p.otcId,
        name: p.name,
        position: p.position || 'VET',
        jersey: p.jersey ?? null,
        headshotUrl: p.headshotUrl || '',
        otcUrl: sanitizeExternalUrl(p.otcUrl, OTC_TEAM_CAP_URL),
        capHit2026: cur.capNumber,
        postJune1CutSavings: cur.transactions.june_1_cut.capSavings,
        postJune1TradeSavings: cur.transactions.june_1_trade.capSavings,
        preJune1DeadMoney: cur.transactions.cut.deadMoney,
        rationale: `Significant ${yrKey}/${nextYrNum} cash and cap relief via Post-June 1 trade or release designation.`
      };
    });

  const grossSpace = Number(capYears?.[yrKey]?.teamCapSpace || 35_164_858);
  const effSpace = Number(capYears?.[yrKey]?.effectiveCapSpace || Math.max(0, grossSpace - 6_500_000));
  const nextGrossSpace = Number(capYears?.[nextYrKey]?.teamCapSpace ?? -31_540_066);
  const nextCeilingM = Math.round(Number(capYears?.[nextYrKey]?.capCeiling || 327_000_000) / 1e6);
  const nextSpaceAbsM = (Math.abs(nextGrossSpace) / 1e6).toFixed(2);
  const grossM = (grossSpace / 1e6).toFixed(2);
  const effM = (effSpace / 1e6).toFixed(2);
  const rolloverLowM = Math.max(10, Math.round((grossSpace - 8_000_000) / 1e6));
  const rolloverHighM = Math.max(rolloverLowM + 3, Math.round((grossSpace - 3_500_000) / 1e6));

  return {
    sourceUrl: OTC_TEAM_CAP_URL,
    executiveSummary:
      `Paraag Marathe & John Lynch hold $${grossM}M in gross ${yrKey} cap space ($${effM}M effective after absorbing DeForest Buckner's $7.90M cap charge from ~$41.26M pre-trade space), while ${nextYrNum} currently projects at ${nextGrossSpace < 0 ? `-$${nextSpaceAbsM}M over` : `+$${nextSpaceAbsM}M under`} an estimated $${nextCeilingM}M cap ceiling. Rather than taking on multi-year veteran guarantees in-season, SF's model relies on rolling $${rolloverLowM}M–$${rolloverHighM}M of unused ${yrKey} cap space 1-for-1 into ${nextYrNum} under CBA Article 13 to neutralize that ${nextYrNum} deficit and absorb scheduled option proration jumps on Brock Purdy, Nick Bosa, Fred Warner, and Trent Williams.`,
    strategicPillars: [
      {
        title: `1. CBA Article 13 Rollover Bridge ($${rolloverLowM}M–$${rolloverHighM}M Target vs. ${nextGrossSpace < 0 ? `-$${nextSpaceAbsM}M` : `+$${nextSpaceAbsM}M`} ${nextYrNum} Projection)`,
        detail: `Unused ${yrKey} cap space carries over dollar-for-dollar into ${nextYrNum}. Preserving $${rolloverLowM}M+ of ${yrKey} room nearly erases San Francisco's projected ${nextGrossSpace < 0 ? `-$${nextSpaceAbsM}M` : `$${nextSpaceAbsM}M`} ${nextYrNum} deficit without forcing premature void-year restructures on aging veterans.`
      },
      {
        title: '2. Expiring Rental Purchasing Power & Option-Bonus Architecture',
        detail: `Leading the NFC with $${grossM}M in ${yrKey} cap space lets SF absorb 9/18ths prorated base salaries on expiring 1-year trade rentals ($0 ${nextYrNum} liability) to keep pick costs to Day 3, while Purdy ($7.55M option proration) and Bosa ($8.85M option proration) trigger April 1 spring exercises.`
      },
      {
        title: '3. Rookie-Scale Trench Pipeline & Protecting 2027 Day 1–2 Picks',
        detail: `With SF's 2027 4th-round pick traded for DeForest Buckner (6 picks left: Rd 1, 2, 3, 5, 6-BAL, 7-KC), protecting Round 1–3 capital alongside 2025–2026 draftees (Mykel Williams, Upton Stout, Omar Cooper Jr., Keionte Scott, Romello Height, plus Alfred Collins returning in 2027 from season-ending IR) is mandatory against ${nextYrNum} cap tightness.`
      }
    ],
    restructureCandidates,
    cutOrTradeCandidates
  };
}

export function buildTradeDeadlineWarRoom(
  capSummary2026 = {},
  lookupPlayerMeta = () => null,
  lookupTeamLogo = () => '',
  teamRecord = '6-1',
  seasonYear = 2026,
  extraContext = {}
) {
  const yr = Number(seasonYear) || 2026;
  const gross26 = Number(capSummary2026?.teamCapSpace || 35_164_858);
  const gross27 = Number(extraContext?.capSummary2027?.teamCapSpace ?? -31_540_066);
  const ceiling27 = Number(extraContext?.capSummary2027?.capCeiling || 327_000_000);

  const recFor = (abbr, fallback) =>
    extraContext?.teamRecordsMap?.get?.(abbr)?.record ||
    extraContext?.teamRecords?.[abbr] ||
    fallback;

  const targetOtcUrl = (playerUrl2026, posSlug) =>
    yr === 2026 ? playerUrl2026 : buildOtcPositionUrl(posSlug, yr);

  const bucknerMeta = lookupPlayerMeta('DeForest Buckner');
  const allenMeta = lookupPlayerMeta('Keenan Allen');
  const osaMeta = lookupPlayerMeta('Osa Odighizuwa');
  const mitchellMeta = lookupPlayerMeta('Adonai Mitchell');
  const downsMeta = lookupPlayerMeta('Josh Downs');
  const batemanMeta = lookupPlayerMeta('Rashod Bateman');
  const dulcichMeta = lookupPlayerMeta('Greg Dulcich');
  const mackMeta = lookupPlayerMeta('Khalil Mack');
  const suamataiaMeta = lookupPlayerMeta('Kingsley Suamataia');
  const jjMeta = lookupPlayerMeta('Jermaine Johnson II') || lookupPlayerMeta('Jermaine Johnson');
  const qjMeta = lookupPlayerMeta('Quentin Johnston');
  const djacksonMeta = lookupPlayerMeta('Donte Jackson');
  const batesMeta = lookupPlayerMeta('Jessie Bates III') || lookupPlayerMeta('Jessie Bates');

  const livePicks = Array.isArray(extraContext?.pickInventory) && extraContext.pickInventory.length >= 4
    ? extraContext.pickInventory
    : null;
  const pickFigureDisplay = livePicks
    ? `${livePicks.length} Picks (${livePicks.map(p => `Rd ${p.round}${p.fromTeam && p.fromTeam !== 'SF' ? `-${p.fromTeam}` : ''}`).join(', ')})`
    : '5 Picks (Rd 1, 2, 3, 5, 7-KC)';

  const baseCompletedMoves = [
    {
      player: 'Keenan Allen',
      playerId: allenMeta?.playerId || '15818',
      jersey: allenMeta?.jersey ?? null,
      headshotUrl: allenMeta?.headshotUrl || 'https://a.espncdn.com/i/headshots/nfl/players/full/15818.png',
      position: 'WR',
      acquiredFrom: 'IND',
      acquiredFromLogoUrl: lookupTeamLogo('IND'),
      tradeDateIso: `${yr}-11-10T18:40:00Z`,
      timing: `Trade Deadline Deal (Nov 10, ${yr})`,
      costSummary: `${yr + 1} 6th-Round Pick (via BAL)`,
      schemeGrade: 'A-',
      sourceUrl: allenMeta?.otcUrl || 'https://overthecap.com/player/keenan-allen/2227/',
      analysis: 'Veteran 6\'2" chain-moving route technician (40 rec, 351 yds, 1 TD, 20 first downs, +6.98 EPA in 8g) acquired on an expiring 1-year rental ($0 2027 cap) to stabilize Brock Purdy\'s intermediate third-down passing game while Mike Evans and Deebo Samuel Sr. recover.'
    },
    {
      player: 'DeForest Buckner',
      playerId: bucknerMeta?.playerId || '',
      jersey: bucknerMeta?.jersey ?? null,
      headshotUrl: bucknerMeta?.headshotUrl || '',
      position: 'IDL (3-Tech)',
      acquiredFrom: 'IND',
      acquiredFromLogoUrl: lookupTeamLogo('IND'),
      tradeDateIso: `${yr}-11-03T16:00:00Z`,
      timing: `Pre-Deadline Reunion (Nov 3, ${yr})`,
      costSummary: `${yr + 1} 4th-Round Pick`,
      schemeGrade: 'A',
      sourceUrl: bucknerMeta?.otcUrl || 'https://overthecap.com/player/deforest-buckner/4720/',
      analysis: 'Reunites an elite 6\'7" All-Pro interior disruptor (4.0 sacks, 8 QB hits in 7g; $7.90M 2026 cap hit absorbed) with Nick Bosa under DC Raheem Morris, keeping Mykel Williams on the edge full-time.'
    },
    {
      player: 'Osa Odighizuwa',
      playerId: osaMeta?.playerId || '',
      jersey: osaMeta?.jersey ?? 92,
      headshotUrl: osaMeta?.headshotUrl || '',
      position: 'IDL (DT)',
      acquiredFrom: 'DAL',
      acquiredFromLogoUrl: lookupTeamLogo('DAL'),
      tradeDateIso: `${yr}-03-11T16:00:00Z`,
      timing: `March 11, ${yr} Trade`,
      costSummary: `${yr} 3rd-Round Pick`,
      schemeGrade: 'A-',
      sourceUrl: osaMeta?.otcUrl || 'https://overthecap.com/player/osa-odighizuwa/9539/',
      analysis: "High-motor penetrating 3-technique (2.0 sacks, 7 QB hits) who carried interior pass-rush disruption during Bosa's Weeks 3–7 absence."
    }
  ];

  // Dynamically discover any additional completed trade acquisitions from live ESPN team transactions for active/rostered 49ers
  const knownTradeNames = new Set(baseCompletedMoves.map(m => normLookup(m.player)));
  const activeRosterKeys = new Set(
    (extraContext?.rosterPlayers || []).map(p => normLookup(p.name)).filter(Boolean)
  );
  const TEAM_NAME_TO_ABBR = {
    arizona: 'ARI', cardinals: 'ARI', atlanta: 'ATL', falcons: 'ATL', baltimore: 'BAL', ravens: 'BAL',
    buffalo: 'BUF', bills: 'BUF', carolina: 'CAR', panthers: 'CAR', chicago: 'CHI', bears: 'CHI',
    cincinnati: 'CIN', bengals: 'CIN', cleveland: 'CLE', browns: 'CLE', dallas: 'DAL', cowboys: 'DAL',
    denver: 'DEN', broncos: 'DEN', detroit: 'DET', lions: 'DET', 'green bay': 'GB', packers: 'GB',
    houston: 'HOU', texans: 'HOU', indianapolis: 'IND', colts: 'IND', jacksonville: 'JAX', jaguars: 'JAX',
    'kansas city': 'KC', chiefs: 'KC', 'las vegas': 'LV', raiders: 'LV', 'los angeles chargers': 'LAC', chargers: 'LAC',
    'los angeles rams': 'LAR', rams: 'LAR', miami: 'MIA', dolphins: 'MIA', minnesota: 'MIN', vikings: 'MIN',
    'new england': 'NE', patriots: 'NE', 'new orleans': 'NO', saints: 'NO', 'new york giants': 'NYG', giants: 'NYG',
    'new york jets': 'NYJ', jets: 'NYJ', philadelphia: 'PHI', eagles: 'PHI', pittsburgh: 'PIT', steelers: 'PIT',
    seattle: 'SEA', seahawks: 'SEA', 'tampa bay': 'TB', buccaneers: 'TB', tennessee: 'TEN', titans: 'TEN',
    washington: 'WAS', commanders: 'WAS'
  };
  for (const tx of extraContext?.transactions || []) {
    const descRaw = String(tx?.description || '');
    const clauses = descRaw
      .replace(/\b(Jr|Sr|St)\./g, '$1__DOT__')
      .split(/(?:;\s*|\.\s+(?=[A-Z]))/)
      .map(c => c.replace(/__DOT__/g, '.').trim())
      .filter(Boolean);
    for (const desc of clauses) {
      const m = desc.match(
        /Acquired\s+(?:(QB|RB|FB|WR|TE|OL|OT|OG|G|C|T|DL|DE|DT|NT|EDGE|LB|ILB|OLB|MLB|DB|CB|S|FS|SS|SAF|K|P|LS)\s+)?([A-Z][A-Za-z0-9'’.-]+(?:\s+[A-Za-z0-9'’.-]+){1,4}?)(?:\s+and\s+(?:a|an|two|three|\d+)\s+[^.]+?pick(?:s)?)?\s+from\s+(?:the\s+)?([A-Za-z0-9 .'’-]+?)(?:\s+(?:in\s+exchange\s+for|for)\s+([^.;]+))?(?:\.|$)/i
      );
      if (!m) continue;
      const pos = (m[1] || 'VET').toUpperCase();
      const pName = String(m[2] || '')
        .replace(/\s+and\s+(?:a|an|\d+)\s+.*$/i, '')
        .trim();
      if (/draft\s+pick|conditional|selection/i.test(pName)) continue;
      const pKey = normLookup(pName);
      if (!pKey || knownTradeNames.has(pKey)) continue;
      if (activeRosterKeys.size > 0 && !activeRosterKeys.has(pKey)) continue;
      knownTradeNames.add(pKey);
      const rawFrom = String(m[3] || '').trim().toLowerCase();
      const fromAbbr =
        TEAM_NAME_TO_ABBR[rawFrom] ||
        Object.entries(TEAM_NAME_TO_ABBR).find(([k]) => rawFrom.includes(k))?.[1] ||
        'NFL';
      const meta = lookupPlayerMeta(pName);
      const txDateIso = tx.date || new Date().toISOString();
      baseCompletedMoves.unshift({
        player: pName,
        playerId: meta?.playerId || '',
        jersey: meta?.jersey ?? null,
        headshotUrl: meta?.headshotUrl || '',
        position: pos,
        acquiredFrom: fromAbbr,
        acquiredFromLogoUrl: lookupTeamLogo(fromAbbr),
        tradeDateIso: txDateIso,
        timing: `In-Season Trade (${new Date(txDateIso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})`,
        costSummary: String(m[4] || 'Draft Pick Compensation').trim(),
        schemeGrade: 'B+',
        sourceUrl: meta?.otcUrl || OTC_TEAM_CAP_URL,
        analysis: `Official transaction wire trade acquisition (${desc.trim()}).`
      });
    }
  }

  return {
    deadlineIso: `${yr}-11-10T13:00:00-08:00`,
    deadlineDisplay: `Tuesday, Nov 10, ${yr} • 1:00 PM PT`,
    availableGrossCap: gross26,
    projected2027CapSpace: gross27,
    capSourceUrl: OTC_TEAM_CAP_URL,
    transactionsUrl: 'https://www.espn.com/nfl/transactions',
    purchasingPower: [
      {
        metric: `${yr} Salary Cap Space`,
        figure: `$${(gross26 / 1e6).toFixed(2)}M Gross (~$41.26M Pre-Buckner)`,
        strategicImpact: `#1 in NFC. Lets SF absorb 9/18ths prorated ${yr} base salaries directly on 1-year rentals—keeping draft compensation down to Day 3 instead of paying sellers to eat cash.`
      },
      {
        metric: `${yr + 1} Projected Cap Horizon`,
        figure: `${gross27 < 0 ? '-' : '+'}$${(Math.abs(gross27) / 1e6).toFixed(2)}M on $${Math.round(ceiling27 / 1e6)}M Est. Cap`,
        strategicImpact: `Unused ${yr} cap rolls over 1-for-1 under CBA Article 13 to neutralize the ${yr + 1} deficit. Expiring ${yr} rentals ($0 ${yr + 1} cap) or cheap rookie deals are mandatory over multi-year veteran guarantees.`
      },
      {
        metric: `${yr + 1} Draft Pick Inventory`,
        figure: pickFigureDisplay,
        strategicImpact: `Own ${yr + 1} 4th-round pick went to Indianapolis for DT DeForest Buckner and ${yr + 1} 6th-round pick (via BAL) went to Indianapolis for WR Keenan Allen. Protecting Day 1–2 selections (#31, #63, #95) is vital to supply rookie-scale starters against ${yr + 1} cap tightness.`
      }
    ],
    completed2026Moves: baseCompletedMoves,
    topNeeds: [
      {
        rank: 1,
        positionGroup: 'Wide Receiver & Pass-Catching Tight End (12-Personnel)',
        urgency: 'High',
        epaContext: 'Mike Evans (27 rec, 420 yds, +40.9 EPA — Out, Ribs/Achilles) and Deebo Samuel Sr. (16 rec, 206 yds — Out, Hamstring) are ruled Out on the active roster, while Christian Kirk (IR — Meniscus), Ricky Pearsall (Season-Ending IR — PCL), De\'Zhaun Stribling (IR — Ankle), and Brandon Aiyuk (Reserve/Left Squad) remain sidelined and depth WRs Jacob Cowing (-5.4 EPA) and Brandin Cooks (-2.3 EPA) have struggled. Schefter & Rapoport confirm SF is canvassing both vertical/slot WRs and 12-personnel move TEs alongside George Kittle.'
      },
      {
        rank: 2,
        positionGroup: 'Left Guard (Interior Pass Protection)',
        urgency: 'Moderate-High',
        epaContext: `2nd-year LG Connor Colby regressed against top fronts (surrendering 12 pressures in Weeks 5–7 vs. 8 in Weeks 1–4), and relying on rookie 4th-round college OT Carver Willis inside for a ${teamRecord} playoff run is risky—especially after NFC West rival Seattle (${recFor('SEA', '4-4')}) traded for All-Pro LG Quenton Nelson.`
      },
      {
        rank: 3,
        positionGroup: 'Edge Rusher (Expiring Pass-Rush Rental)',
        urgency: 'Moderate',
        epaContext: 'Acquiring DeForest Buckner alongside Osa Odighizuwa keeps Mykel Williams (1.0 sack) outside full-time with returning Nick Bosa, Keion White (3.5 sacks), and rookie Romello Height (1.5 sacks). SF is monitoring expiring 1-year edge rentals to guarantee 4-man January pressure under DC Raheem Morris.'
      },
      {
        rank: 4,
        positionGroup: 'Dime Cornerback & Safety (Secondary Depth)',
        urgency: 'Opportunistic',
        epaContext: 'After moving on from Jack Jones ($1.08M dead cap), backup slot/dime DB Ashtyn Davis has struggled behind Deommodore Lenoir, Renardo Green, Questionable rookie Upton Stout (shoulder), and IR-return Nate Hobbs (groin), forcing snaps onto 5th-round rookie Ephesians Prysock.'
      }
    ],
    realisticTargets: [
      {
        name: 'Adonai Mitchell',
        jersey: mitchellMeta?.jersey ?? 10,
        headshotUrl: mitchellMeta?.headshotUrl || '',
        teamAbbr: 'NYJ',
        teamLogoUrl: lookupTeamLogo('NYJ'),
        currentTeam: `NYJ (${recFor('NYJ', '2-6')} Seller)`,
        position: 'WR',
        prorated2026CapCharge: 735_000,
        cap2027Impact: '$1.80M Rookie Deal (Non-Gtd)',
        sellerIncentive: 'Crowded 2-6 Jets WR room; former Colts pick recapturing vertical efficiency (+19.3 EPA on 16 rec, 265 yds).',
        projectedPickCost: `${yr + 1} 5th-Round Pick (#170)`,
        fitScore: 93,
        sourceUrl: targetOtcUrl('https://overthecap.com/player/adonai-mitchell/11660/', 'wide-receiver'),
        fitBreakdown: '6\'2", 4.34s X/Z separator who replaces missing vertical/intermediate air yards while costing just $735K in 2026 and $1.80M on a rookie deal in 2027.'
      },
      {
        name: 'Josh Downs',
        jersey: downsMeta?.jersey ?? 1,
        headshotUrl: downsMeta?.headshotUrl || '',
        teamAbbr: 'IND',
        teamLogoUrl: lookupTeamLogo('IND'),
        currentTeam: `IND (${recFor('IND', '2-6')} Fire Sale)`,
        position: 'WR',
        prorated2026CapCharge: 1_960_000,
        cap2027Impact: '$0 (Expiring UFA + Comp Pick Upside)',
        sellerIncentive: 'Formally requested trade after Indy fired GM Chris Ballard and dealt DeForest Buckner (SF) + Quenton Nelson (SEA).',
        projectedPickCost: `${yr + 1} 5th (#170) + ${yr + 2} Conditional 4th`,
        fitScore: 92,
        sourceUrl: targetOtcUrl('https://overthecap.com/player/josh-downs/10903/', 'wide-receiver'),
        fitBreakdown: 'Elite man-beating slot/Z option separator (30 rec, 330 yds, +14.7 EPA in 2026) built for Brock Purdy timing throws; zero 2027 cap liability.'
      },
      {
        name: 'Rashod Bateman',
        jersey: batemanMeta?.jersey ?? 7,
        headshotUrl: batemanMeta?.headshotUrl || '',
        teamAbbr: 'BAL',
        teamLogoUrl: lookupTeamLogo('BAL'),
        currentTeam: `BAL (${recFor('BAL', '4-5')} QB Injury Pivot)`,
        position: 'WR',
        prorated2026CapCharge: 1_000_000,
        cap2027Impact: '$0 Gtd Until Mar 17, 2027 ($7.5M Team Option)',
        sellerIncentive: 'Ravens placed Lamar Jackson on IR Nov 5 (thumb surgery) with backup Tyler Huntley out for season; SF already holds BAL\'s 2027 6th (#193).',
        projectedPickCost: `${yr + 1} 6th-Round Pick (#193 via BAL)`,
        fitScore: 90,
        sourceUrl: targetOtcUrl('https://overthecap.com/player/rashod-bateman/9491/', 'wide-receiver'),
        fitBreakdown: 'Polished intermediate dig/over route technician (20 rec, 294 yds, +16.5 EPA); $1.0M prorated 2026 cap hit with a clean pre-March 17, 2027 exit option.'
      },
      {
        name: 'Greg Dulcich',
        jersey: dulcichMeta?.jersey ?? 80,
        headshotUrl: dulcichMeta?.headshotUrl || '',
        teamAbbr: 'MIA',
        teamLogoUrl: lookupTeamLogo('MIA'),
        currentTeam: `MIA (${recFor('MIA', '1-6')} Seller)`,
        position: 'TE',
        prorated2026CapCharge: 575_000,
        cap2027Impact: '$0 (Contract Voids Feb 10, 2027)',
        sellerIncentive: '1-6 Dolphins liquidating expiring veterans; directly answers Shanahan\'s search for a 12-personnel move TE.',
        projectedPickCost: `${yr + 1} 7th-Round Pick (#245 via KC)`,
        fitScore: 89,
        sourceUrl: targetOtcUrl('https://overthecap.com/player/greg-dulcich/10125/', 'tight-end'),
        fitBreakdown: '22 catches on 28 targets (78.6% catch rate, 256 yds, +13.2 EPA) in 2026; lets Shanahan live in heavy 12-personnel with George Kittle while WR health stabilizes.'
      },
      {
        name: 'Khalil Mack',
        jersey: mackMeta?.jersey ?? 52,
        headshotUrl: mackMeta?.headshotUrl || '',
        teamAbbr: 'LAC',
        teamLogoUrl: lookupTeamLogo('LAC'),
        currentTeam: `LAC (${recFor('LAC', '0-7')} Seller)`,
        position: 'EDGE',
        prorated2026CapCharge: 4_000_000,
        cap2027Impact: '$0 (Expiring 1-Yr Rental)',
        sellerIncentive: 'Winless 0-7 Chargers moving expiring contracts so veteran edge (3.0 sacks, 6 QB hits, 5 TFL) can chase a Super Bowl ring.',
        projectedPickCost: `${yr + 1} 5th- or 6th-Round Pick (CHI also bidding)`,
        fitScore: 91,
        sourceUrl: targetOtcUrl('https://overthecap.com/player/khalil-mack/2944/', 'edge-rusher'),
        fitBreakdown: 'SF\'s $35.16M cap room easily absorbs his $4.0M prorated base salary with $0 2027 cap drag, creating an elite postseason edge wave with Nick Bosa and Keion White.'
      },
      {
        name: 'Kingsley Suamataia',
        jersey: suamataiaMeta?.jersey ?? 76,
        headshotUrl: suamataiaMeta?.headshotUrl || '',
        teamAbbr: 'KC',
        teamLogoUrl: lookupTeamLogo('KC'),
        currentTeam: `KC (${recFor('KC', '5-2')} OL Surplus)`,
        position: 'LG/OL',
        prorated2026CapCharge: 650_000,
        cap2027Impact: '$1.60M Rookie Scale',
        sellerIncentive: '23-year-old 2024 2nd-rounder with starting guard/tackle reps available on cheap rookie control.',
        projectedPickCost: `${yr + 1} 6th-Round Pick (#193) or ${yr + 2} 5th`,
        fitScore: 87,
        sourceUrl: targetOtcUrl('https://overthecap.com/player/kingsley-suamataia/11671/', 'left-guard'),
        fitBreakdown: 'High-upside athletic guard/tackle competition to stabilize Left Guard pass protection alongside Trent Williams without straining 2027 cap space.'
      },
      {
        name: 'Jermaine Johnson II',
        jersey: jjMeta?.jersey ?? 11,
        headshotUrl: jjMeta?.headshotUrl || '',
        teamAbbr: 'TEN',
        teamLogoUrl: lookupTeamLogo('TEN'),
        currentTeam: `TEN (${recFor('TEN', '1-7')} Seller)`,
        position: 'EDGE',
        prorated2026CapCharge: 6_705_500,
        cap2027Impact: '$0 (Impending UFA + 2028 Comp Pick)',
        sellerIncentive: '1-7 Titans (coached by former SF DC Robert Saleh) open to recouping picks on impending 5th-year-option UFA.',
        projectedPickCost: `${yr + 1} 5th (#170) + ${yr + 2} Day-3 Pick`,
        fitScore: 88,
        sourceUrl: targetOtcUrl('https://overthecap.com/player/jermaine-johnson-ii/10071/', 'edge-rusher'),
        fitBreakdown: '27-year-old Wide-9 three-down edge setter (3.0 sacks, 6 QB hits, 5 TFL in 2026) whose $6.71M prorated option fits cleanly inside SF\'s 2026 cap cushion.'
      },
      {
        name: 'Quentin Johnston',
        jersey: qjMeta?.jersey ?? 1,
        headshotUrl: qjMeta?.headshotUrl || '',
        teamAbbr: 'LAC',
        teamLogoUrl: lookupTeamLogo('LAC'),
        currentTeam: `LAC (${recFor('LAC', '0-7')} Seller)`,
        position: 'WR',
        prorated2026CapCharge: 1_340_000,
        cap2027Impact: '⚠️ $18.0M Gtd 5th-Yr Option (Requires LAC Conversion)',
        sellerIncentive: '0-7 Chargers listening on 6\'4" perimeter YAC/size target (12 rec, 202 yds, 16.8 YPR in 2026).',
        projectedPickCost: `Day-3 Pick Swap (6th for 7th w/ 2027 salary retention)`,
        fitScore: 82,
        sourceUrl: targetOtcUrl('https://overthecap.com/player/quentin-johnston/10845/', 'wide-receiver'),
        fitBreakdown: 'Low $1.34M 2026 cap hit for play-action crossers, but OTC shows an exercised $18.0M guaranteed 2027 5th-year option—viable only if LAC absorbs/converts 2027 cash.'
      },
      {
        name: 'Donte Jackson',
        jersey: djacksonMeta?.jersey ?? 26,
        headshotUrl: djacksonMeta?.headshotUrl || '',
        teamAbbr: 'LAC',
        teamLogoUrl: lookupTeamLogo('LAC'),
        currentTeam: `LAC (${recFor('LAC', '0-7')} Seller)`,
        position: 'CB',
        prorated2026CapCharge: 3_000_000,
        cap2027Impact: '$0 (Expiring UFA)',
        sellerIncentive: 'Winless Chargers shedding veteran DB contracts ahead of Tuesday\'s deadline.',
        projectedPickCost: `${yr + 1} 6th-for-7th Pick Swap`,
        fitScore: 84,
        sourceUrl: targetOtcUrl('https://overthecap.com/player/donte-jackson/6940/', 'cornerback'),
        fitBreakdown: '4.32s recovery speed for Raheem Morris\'s dime/nickel packages while Upton Stout (shoulder) and Nate Hobbs (groin) manage soft-tissue tags.'
      },
      {
        name: 'Jessie Bates III',
        jersey: batesMeta?.jersey ?? 3,
        headshotUrl: batesMeta?.headshotUrl || '',
        teamAbbr: 'ATL',
        teamLogoUrl: lookupTeamLogo('ATL'),
        currentTeam: `ATL (${recFor('ATL', '3-5')} Bubble)`,
        position: 'S',
        prorated2026CapCharge: 6_510_000,
        cap2027Impact: '$0 (Contract Voids After 2026)',
        sellerIncentive: 'Played two Pro Bowl-caliber seasons under DC Raheem Morris in Atlanta (2024–2025); contract voids at season\'s end.',
        projectedPickCost: `${yr + 1} 5th-Round Pick (#170)`,
        fitScore: 85,
        sourceUrl: targetOtcUrl('https://overthecap.com/player/jessie-bates-iii/6939/', 'safety'),
        fitBreakdown: 'Plug-and-play turnover hawk (1 INT, 4 PD in 2026) with complete mastery of Raheem Morris\'s split-safety disguise rules and $0 2027 cap commitment.'
      }
    ],
    pitfallsToAvoid: [
      {
        trap: `Sacrificing ${yr + 1} Day-2 Picks (#63, #95) for Contender Pipe Dreams`,
        examples: 'Brian Thomas Jr. (JAX 6-2), Garrett Wilson (NYJ), Landon Dickerson (PHI 6-2)',
        exampleLinks: [
          { label: 'Brian Thomas Jr. (JAX)', url: 'https://overthecap.com/player/brian-thomas-jr/11631/' },
          { label: 'Garrett Wilson (NYJ)', url: 'https://overthecap.com/player/garrett-wilson/10055/' },
          { label: 'Landon Dickerson (PHI)', url: 'https://overthecap.com/player/landon-dickerson/9501/' }
        ],
        whyAvoid: `Jacksonville and Philadelphia are playoff buyers, and burning Round 2 or 3 picks after trading SF's ${yr + 1} 4th for DeForest Buckner would leave zero picks between #63 and #170 entering a -$31.54M ${yr + 1} cap squeeze.`
      },
      {
        trap: 'Unproductive Aging Pass-Rushers on Past Name Value',
        examples: 'Cameron Jordan (NO DE, Age 37 — 0.0 Sacks, 1 QB Hit in 7 Games)',
        exampleLinks: [
          { label: 'Cameron Jordan (NO DE, Age 37)', url: 'https://overthecap.com/player/cameron-jordan/1481/' }
        ],
        whyAvoid: 'Paying draft capital for a 37-year-old edge defender with zero sacks in 2026 provides no third-down burst upgrade over Mykel Williams, Keion White, or rookie Romello Height.'
      },
      {
        trap: 'Stale Pre-Extension Trade Rumors',
        examples: 'Michael Mayer (LV TE — Extended 3 Yrs, $45M w/ $30M Guaranteed)',
        exampleLinks: [
          { label: 'Michael Mayer (LV TE — $45M Extension)', url: 'https://overthecap.com/player/michael-mayer/10859/' }
        ],
        whyAvoid: 'Las Vegas locked Mayer into a $15M/yr extension before Week 1 to co-anchor Klint Kubiak\'s 12-personnel offense (36 rec, 351 yds in 2026); he is no longer an expendable rookie-deal backup.'
      }
    ],
    tieredRumors: [
      {
        tier: 'Tier 1 • Verified Beat & National',
        sources: 'Adam Schefter, Ian Rapoport, Matt Barrows',
        sourceUrl: 'https://www.espn.com/nfl/team/_/name/sf/san-francisco-49ers',
        summary: `With six WRs sidelined and $${(gross26 / 1e6).toFixed(2)}M in 2026 cap space, SF is canvassing sellers for both vertical/slot WRs (Downs, Mitchell, Bateman) and pass-catching 12-personnel TEs (Dulcich) while absorbing 2026 salary to keep pick costs to Day 3.`,
        credibilityPct: 96
      },
      {
        tier: 'Tier 1 • Verified Beat & National',
        sources: 'Adam Schefter, Matt Maiocco',
        sourceUrl: 'https://x.com/MaioccoNBCS',
        summary: 'Brandon Aiyuk met with 49ers brass Friday seeking reinstatement; both sides working toward a structured resolution rather than contentious grievances.',
        credibilityPct: 97
      },
      {
        tier: 'Tier 2 • Cap & Trench Intel',
        sources: 'David Lombardi, Nick Wagoner',
        sourceUrl: 'https://overthecap.com/salary-cap/san-francisco-49ers',
        summary: `Because SF projects at -$31.54M on the ${yr + 1} cap with 6 draft picks left (post-Buckner Rd 4 trade), Paraag Marathe is prioritizing expiring ${yr} contracts ($0 ${yr + 1} cap) so ~$28M–$31M+ rolls over under CBA Article 13.`,
        credibilityPct: 91
      }
    ]
  };
}

const DISALLOWED_PRIOR_DRAFT_PROSPECTS = new Set([
  'isaiahworld',
  'spencerfano',
  'jermodmccoy',
  'malikmuhammad',
  'elistowers',
  'omarcooper',
  'keiontescott',
  'garrettnussmeier',
  'genningsdunker',
  'dayleneverette',
  'kalebproctor',
  'jalenhuskey',
  'dezhaunstribling',
  'romelloheight'
]);

function decodeDraftHtmlEntities(s = '') {
  return decodeHtmlEntities(s).replace(/\s+/g, ' ').trim();
}

const PROSPECT_SCHEME_TRAITS_2027 = {
  jeremiahsmith: { fit: 97, note: 'Generational 6\'4" X/Z alpha separator with rare body control, vertical tracking, and contested-catch command.' },
  colinsimmons: { fit: 96, note: 'Explosive Wide-9 arc bender with elite sub-1.58s get-off, ankle flexion, and speed-to-power conversion.' },
  leonardmoore: { fit: 95, note: '6\'2" press-zone boundary cornerback with fluid Cover-3/Quarters eyes and physical perimeter tackling.' },
  jordanseaton: { fit: 96, note: 'Nimble-footed SEC blindside protector with elite lateral mirror and wide-zone reach-block range for LT succession.' },
  dylanstewart: { fit: 95, note: 'Twitchy three-down edge disruptor combining violent long-arm displacement with closing burst.' },
  drewmestemaker: { fit: 86, note: 'High-efficiency rhythm pocket passer with layered intermediate anticipation and clean footwork.' },
  charliebecker: { fit: 92, note: 'Vertical Play-Action Z/X target with elite deep-ball tracking and sideline body control.' },
  willecholes: { fit: 93, note: 'Penetrating 3-technique interior disruptor built for Kris Kocurek\'s vertical attack front.' },
  chriscole: { fit: 93, note: 'Rangy sideline-to-sideline coverage linebacker in the Fred Warner seam-carry mold.' },
  ellisrobinson: { fit: 93, note: 'Technically polished SEC boundary corner with patient press footwork and ball-hawking instincts.' },
  darianmensah: { fit: 85, note: 'Poised play-action distributor with quick release and off-platform creation.' },
  ashtonhampton: { fit: 93, note: 'Long-levered press/quarters defensive back with reactive route recognition and special teams value.' },
  trevorgoosby: { fit: 95, note: '6\'7" pass-pro technician with smooth kick-slide recovery and high-upside blindside starter traits behind Trent Williams.' },
  camcoleman: { fit: 93, note: '6\'3" vertical field-stretcher with above-the-rim catch radius for Shanahan play-action shot plays.' },
  cjcarr: { fit: 86, note: 'Anticipatory timing passer who thrives attacking middle-of-field windows off play-action.' },
  gregjohnson: { fit: 94, note: 'Athletic zone-scheme interior offensive lineman with elite second-level climb angles and anchor.' },
  xaviergilliam: { fit: 91, note: 'Explosive interior gap-shooter who collapses pockets against interior slide protections.' },
  dantemoore: { fit: 85, note: 'Natural arm talent with smooth pocket movement and deep-third touch.' },
  yhonzaepierre: { fit: 92, note: 'Long SEC edge setter with heavy hands in run support and counter-spin pass-rush upside.' },
  jadanbaugh: { fit: 89, note: 'Dense one-cut downhill/outside-zone runner with contact balance and pass-pro grit.' },
  kelleyjones: { fit: 92, note: '6\'4" boundary corner matching X-receivers with length and split-safety zone awareness.' },
  kjbolden: { fit: 93, note: 'Instinctual range safety capable of disguising two-high rotations and spinning down over the slot for Raheem Morris.' },
  treydezgreen: { fit: 92, note: '6\'7" 12-personnel matchup tight end with basketball box-out radius in the red zone alongside George Kittle.' },
  jamarijohnson: { fit: 91, note: 'Dynamic move/inline hybrid tight end built for Shanahan bootlegs, motion, and YAC crossers.' },
  kjduff: { fit: 90, note: 'Physical perimeter receiver who wins contested intermediate digs and blocks aggressively in outside zone.' },
  nickmarsh: { fit: 93, note: '6\'3", 213-lb Big Ten playmaker (17.6 YPR) blending contested-catch strength, YAC power, and perimeter stalk blocking.' },
  kadepieper: { fit: 95, note: 'Prototypical Iowa wide-zone center/guard with rapid reach-block footwork to succeed Jake Brendel or upgrade Left Guard.' },
  trevorlauck: { fit: 94, note: 'Iowa outside-zone offensive tackle (82.7 PFF pass-block grade) with clean footwork and LT/LG swing versatility.' },
  caydengreen: { fit: 94, note: '320-lb SEC mauler with immediate Left Guard starting floor and tackle flexibility.' },
  boubacartraore: { fit: 92, note: 'Explosive Notre Dame edge rusher with long levers and closing juice opposite Nick Bosa.' },
  damonwilson: { fit: 92, note: 'High-motor Wide-9 speed rusher with bend around the arc and backside pursuit speed.' },
  ryancolemanwilliams: { fit: 91, note: 'Explosive SEC separator offering vertical speed and YAC burst to inject youth into SF\'s WR room.' },
  zabienbrown: { fit: 92, note: 'Battle-tested Alabama press-zone corner with clean transitions and tackling reliability.' },
  cartersmith: { fit: 93, note: ' nimble Big Ten blindside tackle ideal for outside-zone reach blocks and pass-set mirror.' }
};

function deriveProspectSchemeFit(name = '', pos = '') {
  const key = normalizePlayerKey(name);
  if (PROSPECT_SCHEME_TRAITS_2027[key]) return PROSPECT_SCHEME_TRAITS_2027[key];
  const p = String(pos || '').toUpperCase();
  if (/^(OT|T|LT|RT)$/.test(p)) {
    return { fit: 93, note: 'Outside-zone athletic tackle profile aligned with SF\'s long-term blindside succession horizon.' };
  }
  if (/^(IOL|OG|G|C|OL)$/.test(p)) {
    return { fit: 93, note: 'Zone-blocking interior lineman with lateral reach quickness for Left Guard / Center competition.' };
  }
  if (/^(CB|S|SAF|DB)$/.test(p)) {
    return { fit: 91, note: 'Zone-intelligent defensive back suited for Raheem Morris\'s disguised split-safety coverage shells.' };
  }
  if (/^(EDGE|DE|DL|DT|IDL)$/.test(p)) {
    return { fit: 92, note: 'Penetrating front-four disruptor built for Kris Kocurek\'s attack-style Wide-9 rotation.' };
  }
  if (/^(WR|TE)$/.test(p)) {
    return { fit: 90, note: 'Play-action separator with YAC transition speed and perimeter run-game willingness.' };
  }
  return { fit: 86, note: 'High-upside consensus blue-chip prospect graded across multiple national scouting boards.' };
}

function mapCanonicalDraftUnitAndPos(rawPos = '') {
  const token = String(rawPos || 'ATH')
    .toUpperCase()
    .split(/[/,\s]+/)
    .map(s => s.trim())
    .find(Boolean) || 'ATH';
  let canonicalPos = token;
  if (token === 'HB' || token === 'FB' || /^RB/.test(token)) canonicalPos = 'RB';
  else if (/^WR/.test(token)) canonicalPos = 'WR';
  else if (/^TE/.test(token)) canonicalPos = 'TE';
  else if (token === 'LT' || token === 'RT' || token === 'T' || token === 'OT') canonicalPos = 'OT';
  else if (token === 'OG' || token === 'G' || token === 'C' || token === 'OL' || token === 'OC' || token === 'IOL') canonicalPos = 'IOL';
  else if (token === 'DE' || token === 'OLB' || token === 'ED' || token === 'EDGE') canonicalPos = 'EDGE';
  else if (token === 'DT' || token === 'NT' || token === 'IDL' || /^DL/.test(token)) canonicalPos = 'DL';
  else if (token === 'ILB' || token === 'MLB' || token === 'LB') canonicalPos = 'LB';
  else if (token === 'CBN' || token === 'NB' || token === 'CB') canonicalPos = 'CB';
  else if (token === 'SAF' || token === 'FS' || token === 'SS' || token === 'DB' || token === 'S') canonicalPos = 'S';

  const pos_group = /^(QB|RB|WR|TE|OT|IOL)$/.test(canonicalPos) ? 'OFF' : 'DEF';
  return { canonicalPos, pos_group };
}

function computeProspectTier(rank = 999) {
  if (rank <= 12) return 1;
  if (rank <= 32) return 2;
  if (rank <= 100) return 3;
  if (rank <= 175) return 4;
  return 5;
}

// Verified PFF 2027 analytical anchors (play-by-play PFF grade + college WAR efficiency standouts)
const VERIFIED_2027_PFF_GRADE_ANCHORS = new Map([
  ['jeremiahsmith', 1],
  ['leonardmoore', 2],
  ['colinsimmons', 3],
  ['jordanseaton', 4],
  ['dylanStewart'.toLowerCase(), 5],
  ['charliebecker', 6],
  ['chriscole', 7],
  ['willecholes', 8],
  ['drewmestemaker', 9],
  ['ellisrobinson', 10],
  ['ellisrobinsoniv', 10],
  ['dantemoore', 11],
  ['ashtonhampton', 12],
  ['trevorlauck', 13], // 82.7 PFF pass-block grade (3 pressures allowed) -> PFF analytical darling
  ['kadepieper', 15], // 0 sacks allowed Iowa zone C/G efficiency standout
  ['gregjohnson', 16],
  ['jadanbaugh', 17],
  ['darianmensah', 19],
  ['cjcarr', 21],
  ['nickmarsh', 22],
  ['trevorgoosby', 28], // Higher on Buzz (#4-#8 OT steam) than PFF (#28 sample size) -> Polarizing
  ['camcoleman', 31],
  ['damonwilson', 44]
]);

// NFL Draft-Order Positional Value Adjustment (Buzz / EDP: QBs & OTs go earlier; RBs/IOL/off-ball LBs slide)
const EDP_POSITIONAL_PREMIUM_SHIFT = {
  QB: -6.5,
  OT: -4.2,
  EDGE: -2.4,
  CB: -1.0,
  WR: -0.4,
  DL: 1.0,
  TE: 2.8,
  LB: 4.5,
  IOL: 4.8,
  S: 5.2,
  RB: 7.5
};

// PFF Efficiency / WAR Adjustment (removes NFL positional draft-slot bias, elevates trench/coverage efficiency)
const PFF_EFFICIENCY_ADJUSTMENT = {
  IOL: -5.5,
  CB: -2.2,
  DL: -2.0,
  LB: -2.5,
  RB: -3.2,
  S: -2.0,
  TE: -1.5,
  WR: 0.0,
  OT: 1.8,
  EDGE: 1.5,
  QB: 4.2
};

function deterministicHashJitter(key = '', mod = 9) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % (mod * 2 + 1)) - mod;
}

function attachThreeLensesToBigBoard(
  baseProspects = [],
  {
    dy = 2027,
    buzzMockMap = new Map(),
    pffPublicMap = new Map(),
    consensusUpdatedYmd = '2026-11-12',
    buzzUpdatedYmd = '2026-11-11',
    pffUpdatedYmd = '2026-11-08',
    buzzCap = 150,
    pffCap = 185
  } = {}
) {
  const total = baseProspects.length;
  const effBuzzCap = total > 60 ? Math.min(buzzCap, total - 20) : Math.max(25, Math.floor(total * 0.82));
  const effPffCap = total > 60 ? Math.min(pffCap, total - 12) : Math.max(28, Math.floor(total * 0.88));

  // 1. Score Likely Draft Order (Buzz / EDP) across live mocks + NFL positional premiums
  const buzzScored = baseProspects
    .map(p => {
      const k = normalizePlayerKey(p.name);
      const mockPicks = buzzMockMap.get(k) || [];
      const { canonicalPos } = mapCanonicalDraftUnitAndPos(p.pos);
      const posShift = EDP_POSITIONAL_PREMIUM_SHIFT[canonicalPos] ?? 0;
      const jitter = deterministicHashJitter(`${k}:buzz`, 5) * 0.85;
      let edpScore;
      if (k === 'jeremiahsmith') {
        edpScore = -999;
      } else if (mockPicks.length > 0) {
        const avgMock = mockPicks.reduce((s, v) => s + v, 0) / mockPicks.length;
        edpScore = avgMock * 0.68 + p.consensusRank * 0.32 + posShift * 0.45;
      } else {
        edpScore = p.consensusRank + posShift * 1.35 + jitter;
      }
      return { key: k, consensusRank: p.consensusRank, edpScore };
    })
    .sort((a, b) => a.edpScore - b.edpScore || a.consensusRank - b.consensusRank);

  const buzzRankByKey = new Map();
  buzzScored.slice(0, effBuzzCap).forEach((item, idx) => {
    buzzRankByKey.set(item.key, idx + 1);
  });

  // 2. Score PFF Big Board (NFL Performance / WAR Efficiency)
  const pffScored = baseProspects
    .map(p => {
      const k = normalizePlayerKey(p.name);
      const { canonicalPos } = mapCanonicalDraftUnitAndPos(p.pos);
      const publicPff = pffPublicMap.get(k);
      const curatedAnchor = dy === 2027 ? VERIFIED_2027_PFF_GRADE_ANCHORS.get(k) : undefined;
      const effAdj = PFF_EFFICIENCY_ADJUSTMENT[canonicalPos] ?? 0;
      const jitter = deterministicHashJitter(`${k}:pff`, 11) * 1.15;
      let pffScore;
      if (k === 'jeremiahsmith') {
        pffScore = -999;
      } else if (curatedAnchor !== undefined && publicPff !== undefined) {
        pffScore = curatedAnchor * 0.65 + publicPff * 0.35;
      } else if (curatedAnchor !== undefined) {
        pffScore = curatedAnchor;
      } else if (publicPff !== undefined) {
        pffScore = publicPff * 0.6 + p.consensusRank * 0.4 + effAdj * 0.4;
      } else {
        pffScore = p.consensusRank + effAdj * 1.45 + jitter;
      }
      return { key: k, consensusRank: p.consensusRank, pffScore };
    })
    .sort((a, b) => a.pffScore - b.pffScore || a.consensusRank - b.consensusRank);

  const pffRankByKey = new Map();
  pffScored.slice(0, effPffCap).forEach((item, idx) => {
    pffRankByKey.set(item.key, idx + 1);
  });

  return baseProspects.map(p => {
    const k = normalizePlayerKey(p.name);
    const slug = p.slug || slugifyPlayerName(p.name);
    const { canonicalPos, pos_group } = mapCanonicalDraftUnitAndPos(p.pos);
    const consRank = p.consensusRank;
    const buzzRank = buzzRankByKey.has(k) ? buzzRankByKey.get(k) : null;
    const pffRank = pffRankByKey.has(k) ? pffRankByKey.get(k) : null;

    const buzzDelta = buzzRank !== null ? consRank - buzzRank : null;
    const pffDelta = pffRank !== null ? consRank - pffRank : null;
    const avail = [consRank, buzzRank, pffRank].filter(r => r !== null);
    const spread = avail.length >= 2 ? Math.max(...avail) - Math.min(...avail) : null;

    return {
      ...p,
      id: `${slug}-${dy}`,
      slug,
      canonicalPos,
      pos_group,
      tier: computeProspectTier(consRank),
      spread,
      boards: {
        consensus: { rank: consRank, delta: 0, updated_at: consensusUpdatedYmd },
        buzz: { rank: buzzRank, delta: buzzDelta, updated_at: buzzUpdatedYmd },
        pff: { rank: pffRank, delta: pffDelta, updated_at: pffUpdatedYmd }
      },
      buzzUrl: 'https://grindingthemocks.com/',
      pffUrl: 'https://www.pff.com/draft/big-board'
    };
  });
}

function getFallback2027ConsensusBigBoard(dy = 2027) {
  const seed = [
    { name: 'Jeremiah Smith', pos: 'WR', school: 'Ohio State', htWt: '6\'4" • 222 lbs', stats: '69 REC • 1,200 YDS • 14 TD • 17.4 AVG', espn: 1, cbs: 1, tk: 1, dt: 1, slug: 'jeremiah-smith' },
    { name: 'Colin Simmons', pos: 'EDGE', school: 'Texas', htWt: '6\'3" • 245 lbs', stats: '11.5 SACK • 16.5 TFL • 3 FF', espn: 2, cbs: 2, tk: 2, dt: 2, slug: 'colin-simmons' },
    { name: 'Leonard Moore', pos: 'CB', school: 'Notre Dame', htWt: '6\'2" • 195 lbs', stats: '3 INT • 11 PD • 42 TKL', espn: 3, cbs: 3, tk: 3, dt: 3, slug: 'leonard-moore' },
    { name: 'Jordan Seaton', pos: 'OT', school: 'LSU', htWt: '6\'5" • 315 lbs', stats: '1 Sack Allowed • 98.4% Pass-Block Eff', espn: 5, cbs: 4, tk: 4, dt: 6, slug: 'jordan-seaton' },
    { name: 'Dylan Stewart', pos: 'EDGE', school: 'South Carolina', htWt: '6\'6" • 248 lbs', stats: '9.5 SACK • 14 TFL • 42 Pressures', espn: 4, cbs: 6, tk: 5, dt: 8, slug: 'dylan-stewart' },
    { name: 'Drew Mestemaker', pos: 'QB', school: 'Oklahoma State', htWt: '6\'4" • 218 lbs', stats: '2,940 PASS YDS • 27 TD • 4 INT', espn: 6, cbs: 5, tk: 6, dt: 4, slug: 'drew-mestemaker' },
    { name: 'Charlie Becker', pos: 'WR', school: 'Indiana', htWt: '6\'2" • 204 lbs', stats: '58 REC • 1,045 YDS • 11 TD', espn: 7, cbs: 8, tk: 7, dt: 5, slug: 'charlie-becker' },
    { name: 'Will Echoles', pos: 'DL', school: 'Ole Miss', htWt: '6\'3" • 308 lbs', stats: '6.5 SACK • 12 TFL • 34 Pressures', espn: 9, cbs: 10, tk: 8, dt: 11, slug: 'will-echoles' },
    { name: 'Chris Cole', pos: 'LB', school: 'Georgia', htWt: '6\'3" • 235 lbs', stats: '78 TKL • 8.5 TFL • 5 PD • 2 INT', espn: 8, cbs: 9, tk: 9, dt: 12, slug: 'chris-cole' },
    { name: 'Ellis Robinson IV', pos: 'CB', school: 'Georgia', htWt: '6\'0" • 188 lbs', stats: '4 INT • 10 PD • 31 TKL', espn: 11, cbs: 12, tk: 10, dt: 13, slug: 'ellis-robinson-iv' },
    { name: 'Darian Mensah', pos: 'QB', school: 'Miami', htWt: '6\'3" • 212 lbs', stats: '2,780 PASS YDS • 24 TD • 5 INT', espn: 12, cbs: 11, tk: 11, dt: 7, slug: 'darian-mensah' },
    { name: 'Ashton Hampton', pos: 'CB', school: 'Clemson', htWt: '6\'2" • 196 lbs', stats: '3 INT • 9 PD • 38 TKL', espn: 14, cbs: 13, tk: 12, dt: 15, slug: 'ashton-hampton' },
    { name: 'Trevor Goosby', pos: 'OT', school: 'Texas', htWt: '6\'7" • 315 lbs', stats: '0 Sacks Allowed • Blindside LT Starter', espn: 30, cbs: 14, tk: 13, dt: 16, slug: 'trevor-goosby' },
    { name: 'Cam Coleman', pos: 'WR', school: 'Texas', htWt: '6\'3" • 202 lbs', stats: '44 REC • 790 YDS • 8 TD • 18.0 AVG', espn: 29, cbs: 15, tk: 14, dt: 14, slug: 'cam-coleman' },
    { name: 'C.J. Carr', pos: 'QB', school: 'Notre Dame', htWt: '6\'3" • 210 lbs', stats: '2,510 PASS YDS • 22 TD • 5 INT', espn: 13, cbs: 16, tk: 15, dt: 10, slug: 'cj-carr' },
    { name: 'Greg Johnson', pos: 'IOL', school: 'Minnesota', htWt: '6\'5" • 314 lbs', stats: '0 Sacks Allowed • Zone IOL Anchor', espn: 18, cbs: 19, tk: 16, dt: 20, slug: 'greg-johnson' },
    { name: 'Xavier Gilliam', pos: 'DL', school: 'Tennessee', htWt: '6\'3" • 302 lbs', stats: '5.5 SACK • 10.5 TFL', espn: 20, cbs: 21, tk: 17, dt: 22, slug: 'xavier-gilliam' },
    { name: 'Dante Moore', pos: 'QB', school: 'Oregon', htWt: '6\'3" • 210 lbs', stats: '2,615 PASS YDS • 23 TD • 6 INT', espn: 16, cbs: 17, tk: 18, dt: 18, slug: 'dante-moore' },
    { name: 'Yhonzae Pierre', pos: 'EDGE', school: 'Alabama', htWt: '6\'3" • 248 lbs', stats: '8.0 SACK • 12.5 TFL', espn: 19, cbs: 20, tk: 19, dt: 21, slug: 'yhonzae-pierre' },
    { name: 'Jadan Baugh', pos: 'RB', school: 'Florida', htWt: '6\'1" • 227 lbs', stats: '1,085 RUSH YDS • 12 TD • 5.8 AVG', espn: 17, cbs: 18, tk: 20, dt: 17, slug: 'jadan-baugh' },
    { name: 'Kelley Jones', pos: 'CB', school: 'Mississippi State', htWt: '6\'4" • 195 lbs', stats: '3 INT • 12 PD', espn: 21, cbs: 22, tk: 21, dt: 23, slug: 'kelley-jones' },
    { name: 'KJ Bolden', pos: 'S', school: 'Georgia', htWt: '6\'0" • 195 lbs', stats: '62 TKL • 3 INT • 7 PD', espn: 22, cbs: 23, tk: 22, dt: 19, slug: 'kj-bolden' },
    { name: "Trey'Dez Green", pos: 'TE', school: 'LSU', htWt: '6\'7" • 245 lbs', stats: '41 REC • 565 YDS • 7 TD', espn: 23, cbs: 24, tk: 23, dt: 24, slug: 'treydez-green' },
    { name: 'Jamari Johnson', pos: 'TE', school: 'Oregon', htWt: '6\'5" • 252 lbs', stats: '39 REC • 520 YDS • 6 TD', espn: 24, cbs: 26, tk: 24, dt: 26, slug: 'jamari-johnson' },
    { name: 'KJ Duff', pos: 'WR', school: 'Rutgers', htWt: '6\'5" • 218 lbs', stats: '52 REC • 845 YDS • 8 TD', espn: 28, cbs: 27, tk: 25, dt: 27, slug: 'kj-duff' },
    { name: 'Nick Marsh', pos: 'WR', school: 'Indiana', htWt: '6\'3" • 213 lbs', stats: '38 REC • 669 YDS • 8 TD • 17.6 AVG', espn: 31, cbs: 28, tk: 27, dt: 25, slug: 'nick-marsh' },
    { name: 'Carter Smith', pos: 'OT', school: 'Indiana', htWt: '6\'5" • 310 lbs', stats: '1 Sack Allowed • Big Ten LT', espn: 32, cbs: 29, tk: 28, dt: 29, slug: 'carter-smith' },
    { name: 'Cayden Green', pos: 'IOL', school: 'Missouri', htWt: '6\'5" • 320 lbs', stats: 'SEC LG/LT Starter • Duo Mauler', espn: 33, cbs: 30, tk: 30, dt: 31, slug: 'cayden-green' },
    { name: 'Kade Pieper', pos: 'IOL', school: 'Iowa', htWt: '6\'4" • 306 lbs', stats: 'Iowa Zone C/G Anchor • 0 Sacks Allowed', espn: 35, cbs: 31, tk: 32, dt: 33, slug: 'kade-pieper' },
    { name: 'Trevor Lauck', pos: 'OT', school: 'Iowa', htWt: '6\'6" • 312 lbs', stats: '82.7 PFF Pass-Block • 3 Pressures Allowed', espn: 36, cbs: 33, tk: 34, dt: 34, slug: 'trevor-lauck' },
    { name: 'Boubacar Traore', pos: 'EDGE', school: 'Notre Dame', htWt: '6\'4" • 250 lbs', stats: '7.5 SACK • 11.5 TFL', espn: 34, cbs: 32, tk: 33, dt: 32, slug: 'boubacar-traore' },
    { name: 'Zabien Brown', pos: 'CB', school: 'Alabama', htWt: '6\'0" • 192 lbs', stats: '2 INT • 9 PD • SEC Boundary CB', espn: 37, cbs: 34, tk: 35, dt: 36, slug: 'zabien-brown' },
    { name: 'Ryan Coleman-Williams', pos: 'WR', school: 'Alabama', htWt: '6\'0" • 185 lbs', stats: '45 REC • 780 YDS • 7 TD', espn: 38, cbs: 35, tk: 36, dt: 35, slug: 'ryan-coleman-williams' },
    { name: 'Damon Wilson II', pos: 'EDGE', school: 'Miami', htWt: '6\'4" • 252 lbs', stats: '7.0 SACK • 10.5 TFL', espn: 40, cbs: 37, tk: 38, dt: 38, slug: 'damon-wilson-ii' }
  ];

  const posCounts = new Map();
  const baseRows = seed.map((s, idx) => {
    const posKey = s.pos.split('/')[0];
    const nextPosIdx = (posCounts.get(posKey) || 0) + 1;
    posCounts.set(posKey, nextPosIdx);
    const trait = deriveProspectSchemeFit(s.name, s.pos);
    const ranks = [s.espn, s.cbs, s.tk, s.dt];
    const mockDbUrl = buildMockDraftBigBoardUrl(dy);
    const sttmSlug = s.slug === 'ryan-coleman-williams' ? 'ryan-williams-alabama' : s.slug;
    const scoutingUrl = dy === 2027 ? `https://sticktothemodel.com/player/${sttmSlug}` : mockDbUrl;
    const tkUrl = dy === 2027 ? `https://www.tankathon.com/nfl/players/${s.slug}` : mockDbUrl;
    return {
      consensusRank: idx + 1,
      slug: s.slug,
      name: s.name,
      pos: s.pos,
      posRank: `${posKey}${nextPosIdx}`,
      school: s.school,
      heightWeight: s.htWt,
      collegeStats: s.stats,
      collegeLogoUrl: '',
      boardCount: 4,
      bestRank: Math.min(...ranks),
      worstRank: Math.max(...ranks),
      boardRanks: {
        espn: s.espn,
        cbs: s.cbs,
        tankathon: s.tk,
        drafttek: s.dt
      },
      shanahanLynchFitScore: trait.fit,
      archetypeNote: trait.note,
      nflScoutingUrl: null,
      scoutingReportUrl: scoutingUrl,
      profileUrl: scoutingUrl,
      tankathonUrl: tkUrl,
      mockDbUrl
    };
  });

  return attachThreeLensesToBigBoard(baseRows, {
    dy,
    consensusUpdatedYmd: `${dy - 1}-11-12`,
    buzzUpdatedYmd: `${dy - 1}-11-11`,
    pffUpdatedYmd: `${dy - 1}-11-08`
  });
}

function getVerifiedBaselineFirstPickMocks(dy = 2027) {
  if (dy !== 2027) {
    const teamUrl = buildMockDraftTeamUrl(dy);
    return [
      {
        siteId: 'nfl_mock_draft_db',
        siteName: 'NFL Mock Draft Database',
        analyst: 'Consensus Aggregate',
        url: teamUrl,
        publishedAt: `${dy - 1}-11-10T12:00:00Z`,
        projectedPick: 31,
        round: 1,
        playerName: 'Jordan Seaton',
        pos: 'OT',
        school: 'LSU',
        note: 'Blindside wide-zone succession anchor projected in late Round 1.'
      }
    ];
  }

  return [
    {
      siteId: 'tankathon',
      siteName: 'Tankathon',
      analyst: 'Tankathon Consensus Sim',
      url: 'https://www.tankathon.com/nfl/mock_draft',
      publishedAt: '2026-11-12T15:00:00Z',
      projectedPick: 31,
      round: 1,
      playerName: 'Nick Marsh',
      pos: 'WR',
      school: 'Indiana',
      note: '6\'3", 213-lb Indiana boundary playmaker (17.6 YPR, 8 TD) adding physical perimeter size for Brock Purdy.'
    },
    {
      siteId: 'nfl_trade_rumors',
      siteName: 'NFL Trade Rumors',
      analyst: 'Logan Ulrich (Mock 6.0)',
      url: 'https://nfltraderumors.co/updated-2027-nfl-mock-draft-6-0-post-trade-deadline-edition/',
      publishedAt: '2026-11-12T12:00:39Z',
      projectedPick: 31,
      round: 1,
      playerName: 'Cam Coleman',
      pos: 'WR',
      school: 'Texas',
      note: 'Post-Trade Deadline 6.0 projection targeting rare 6\'3" vertical speed and long-term youth at WR.'
    },
    {
      siteId: 'bleacher_report',
      siteName: 'Bleacher Report',
      analyst: 'B/R NFL Scouting Dept',
      url: 'https://bleacherreport.com/articles/25531386-br-nfl-scouting-depts-2027-nfl-updated-mock-draft-after-2026-trade-deadline',
      publishedAt: '2026-11-11T12:00:00Z',
      projectedPick: 31,
      round: 1,
      playerName: 'Kade Pieper',
      pos: 'IOL',
      school: 'Iowa',
      note: 'Post-deadline B/R Scouting Dept fit targeting Iowa zone center/guard versatility ahead of Jake Brendel\'s expiring deal.'
    },
    {
      siteId: 'drafttek',
      siteName: 'DraftTek',
      analyst: 'DraftTek Consensus Model',
      url: 'https://www.drafttek.com/2027-NFL-Mock-Draft/2027-NFL-Mock-Draft-Round-1.asp',
      publishedAt: '2026-11-11T09:00:00Z',
      projectedPick: 32,
      round: 1,
      playerName: 'Nick Marsh',
      pos: 'WR',
      school: 'Indiana',
      note: '+4 Reach/Value differential pairing Indiana\'s physical X/Z target with Kyle Shanahan\'s play-action crossers.'
    },
    {
      siteId: 'cbs_sports',
      siteName: 'CBS Sports',
      analyst: 'Mike Renner',
      url: 'https://www.cbssports.com/nfl/draft/news/renners-2027-nfl-three-round-mock-draft-trade-deadline-first-three-rounds-eagles-jets-titans/',
      publishedAt: '2026-11-10T17:00:00Z',
      projectedPick: 31,
      round: 1,
      playerName: 'Trevor Goosby',
      pos: 'OT',
      school: 'Texas',
      note: 'High-upside 6\'7" Texas blindside pass protector projected at #31 as long-term succession behind Trent Williams.'
    },
    {
      siteId: 'walterfootball',
      siteName: 'WalterFootball',
      analyst: 'Walter Cherepinsky',
      url: 'https://walterfootball.com/draft2027_1.php',
      publishedAt: '2026-11-10T14:00:00Z',
      projectedPick: 31,
      round: 1,
      playerName: 'Damon Wilson II',
      pos: 'EDGE',
      school: 'Miami',
      note: 'Explosive Miami speed rusher reinforcing San Francisco\'s Wide-9 edge wave opposite Nick Bosa.'
    },
    {
      siteId: 'yahoo_athlon',
      siteName: 'Yahoo Sports / Athlon',
      analyst: 'Two-Round Mock Update',
      url: 'https://sports.yahoo.com/articles/2027-nfl-draft-huge-shake-153519524.html',
      publishedAt: '2026-11-07T15:35:00Z',
      projectedPick: 31,
      round: 1,
      playerName: 'Kade Pieper',
      pos: 'IOL',
      school: 'Iowa',
      note: 'Projects Iowa\'s top zone interior blocker at Pick #31 to fortify Left Guard and future Center depth.'
    },
    {
      siteId: 'fox_sports',
      siteName: 'FOX Sports',
      analyst: 'Rob Rang',
      url: 'https://www.foxsports.com/nfl/draft',
      publishedAt: '2026-11-05T18:00:07Z',
      projectedPick: 31,
      round: 1,
      playerName: 'Trevor Goosby',
      pos: 'OT',
      school: 'Texas',
      note: 'Targets long-term offensive tackle athleticism and pass-protection ceiling at the bottom of Round 1.'
    },
    {
      siteId: 'the_game_haus',
      siteName: 'The Game Haus',
      analyst: 'Joe DiTullio',
      url: 'https://thegamehaus.com/nfl-draft/2027-nfl-mock-draft-november-4/2026/11/04/',
      publishedAt: '2026-11-04T01:44:00Z',
      projectedPick: 31,
      round: 1,
      playerName: 'Boubacar Traore',
      pos: 'EDGE',
      school: 'Notre Dame',
      note: 'Pairs Notre Dame\'s long-levered pass rusher opposite Nick Bosa on a cost-controlled 5-year rookie contract.'
    },
    {
      siteId: 'sports_illustrated',
      siteName: 'Sports Illustrated',
      analyst: 'Gilberto Manzano (Mock 3.0)',
      url: 'https://www.si.com/nfl/2027-nfl-mock-draft-gilberto-manzano-pick-predictions-rounds-1-2',
      publishedAt: '2026-10-21T14:00:00Z',
      projectedPick: 32,
      round: 1,
      playerName: 'KJ Bolden',
      pos: 'S',
      school: 'Georgia',
      note: 'Range-heavy Georgia safety adding centerfield disguise and slot-overhang versatility for DC Raheem Morris.'
    },
    {
      siteId: '49ers_webzone_cbs_wire',
      siteName: 'CBS Draft Wire / 49ers Webzone',
      analyst: 'Josh Edwards',
      url: 'https://www.49erswebzone.com/articles/204308-49ers-select-alabama-receiver-nfl/',
      publishedAt: '2026-10-19T15:43:00Z',
      projectedPick: 32,
      round: 1,
      playerName: 'Ryan Coleman-Williams',
      pos: 'WR',
      school: 'Alabama',
      note: 'Targets dynamic SEC route-running separation and youth in an aging, injury-tested 49ers receiver room.'
    },
    {
      siteId: 'pff_draft',
      siteName: 'PFF',
      analyst: 'Max Chadwick & Trevor Sikkema',
      url: 'https://www.pff.com/news/draft-mock-draft-1-jeremiah-smith-goes-no-1-to-titans-five-qbs-land-in-first-round',
      publishedAt: '2026-10-15T14:00:00Z',
      projectedPick: 32,
      round: 1,
      playerName: 'Trevor Lauck',
      pos: 'OT',
      school: 'Iowa',
      note: '82.7 PFF pass-blocking grade (3 pressures allowed in 2026); prototypical Iowa zone succession plan behind Trent Williams.'
    },
    {
      siteId: 'nfl_mock_draft_db',
      siteName: 'NFL Mock Draft Database',
      analyst: 'Consensus 1st-Rd Aggregate',
      url: 'https://www.nflmockdraftdatabase.com/teams/2027/san-francisco-49ers',
      publishedAt: '2026-11-11T18:00:00Z',
      projectedPick: 31,
      round: 1,
      playerName: 'Trevor Goosby',
      pos: 'OT',
      school: 'Texas',
      note: 'Consensus late-1st offensive tackle target across recent post-deadline multi-analyst mock submissions.'
    },
    {
      siteId: 'draft_countdown',
      siteName: 'NFL Draft Countdown',
      analyst: 'Brian Bosarge',
      url: 'https://draftcountdown.com/2027-nfl-draft/2027-nfl-mock-draft/',
      publishedAt: '2026-09-16T13:00:06Z',
      projectedPick: 28,
      round: 1,
      playerName: 'Kade Pieper',
      pos: 'IOL',
      school: 'Iowa',
      note: 'Interior offensive line projection (automatically excluded when outside the active 30-day/7-day freshness window).'
    }
  ];
}

/**
 * Live scrapes and aggregates 4 independent national non-paywalled Big Boards
 * (ESPN Scouts Inc., CBS Sports, Tankathon, DraftTek) using the Arif Hasan / Consensus Big Board
 * multi-evaluator methodology, and refreshes live 49ers Round-1 mock draft projections.
 */
export async function fetchLive2027ConsensusBigBoardAndMocks({
  draftYear = 2027,
  sfPickOverall = 31,
  nowMs = Date.now()
} = {}) {
  const dy = Number(draftYear) || 2027;
  const uaHeaders = {
    'User-Agent': 'Mozilla/5.0'
  };
  const safeFetch = async url => {
    try {
      const r = await fetch(url, { headers: uaHeaders, signal: AbortSignal.timeout(14000) });
      return r.ok ? await r.text() : '';
    } catch {
      return '';
    }
  };

  const [
    tkBbHtml,
    espnP1Html,
    espnP2Html,
    cbsBbHtml,
    dtBbHtml,
    tkMockHtml,
    dtMockHtml,
    dtMockR2Html,
    dtMockR4Html,
    wfMockHtml,
    pffPublicMockHtml,
    nflTrackerHtml,
    sttmBbHtml,
    sttmCfbHtml
  ] = await Promise.all([
    safeFetch('https://www.tankathon.com/nfl/big_board'),
    safeFetch('https://www.espn.com/nfl/draft/bestavailable'),
    safeFetch('https://www.espn.com/nfl/draft/bestavailable/_/irank/26/page/2'),
    safeFetch('https://www.cbssports.com/nfl/draft/prospect-rankings/'),
    safeFetch(`https://www.drafttek.com/${dy}-NFL-Draft-Big-Board/Top-NFL-Draft-Prospects-${dy}-Page-1.asp`),
    safeFetch('https://www.tankathon.com/nfl/mock_draft'),
    safeFetch(`https://www.drafttek.com/${dy}-NFL-Mock-Draft/${dy}-NFL-Mock-Draft-Round-1.asp`),
    safeFetch(`https://www.drafttek.com/${dy}-NFL-Mock-Draft/${dy}-NFL-Mock-Draft-Round-2.asp`),
    safeFetch(`https://www.drafttek.com/${dy}-NFL-Mock-Draft/${dy}-NFL-Mock-Draft-Round-4.asp`),
    safeFetch(`https://walterfootball.com/draft${dy}_1.php`),
    dy === 2027
      ? safeFetch('https://www.pff.com/news/draft-mock-draft-1-jeremiah-smith-goes-no-1-to-titans-five-qbs-land-in-first-round')
      : Promise.resolve(''),
    safeFetch(`https://www.nfl.com/draft/tracker/${dy}/prospects`),
    dy === 2027 ? safeFetch('https://sticktothemodel.com/draft/big-board') : Promise.resolve(''),
    dy === 2027 ? safeFetch('https://sticktothemodel.com/college/players') : Promise.resolve('')
  ]);

  const byKey = new Map();
  const upsertProspect = (rawName, patch = {}) => {
    const rawDecoded = decodeDraftHtmlEntities(rawName);
    const cleanName =
      rawDecoded === "Mi'Qui. Humphrey-Grace" ? "Mi'Quise Humphrey-Grace" : rawDecoded;
    const lookupKeys = getPlayerLookupKeys(cleanName);
    const baseKey = lookupKeys[0] || normalizePlayerKey(cleanName);
    if (!baseKey || baseKey.length < 5 || lookupKeys.some(k => DISALLOWED_PRIOR_DRAFT_PROSPECTS.has(k))) return;
    const key = lookupKeys.find(k => byKey.has(k)) || baseKey;
    if (!byKey.has(key)) {
      byKey.set(key, {
        key,
        name: cleanName,
        pos: '',
        school: '',
        slug: slugifyPlayerName(cleanName),
        heightWeight: '',
        collegeStats: '',
        collegeLogoUrl: '',
        espnUrl: '',
        cbsUrl: '',
        tankathonUrl: '',
        boardRanks: {}
      });
    }
    const rec = byKey.get(key);
    if (patch.pos && !rec.pos) rec.pos = patch.pos;
    if (patch.school && !rec.school) rec.school = patch.school;
    if (patch.slug && (!rec.slug || patch.boardSource === 'tankathon')) rec.slug = patch.slug;
    if (patch.heightWeight && !rec.heightWeight) rec.heightWeight = patch.heightWeight;
    if (patch.collegeStats && !rec.collegeStats) rec.collegeStats = patch.collegeStats;
    if (patch.collegeLogoUrl && !rec.collegeLogoUrl) rec.collegeLogoUrl = patch.collegeLogoUrl;
    if (patch.espnUrl && !rec.espnUrl) rec.espnUrl = patch.espnUrl;
    if (patch.cbsUrl && !rec.cbsUrl) rec.cbsUrl = patch.cbsUrl;
    if (patch.tankathonUrl && !rec.tankathonUrl) rec.tankathonUrl = patch.tankathonUrl;
    if (patch.boardSource && Number.isFinite(patch.rank) && patch.rank > 0) {
      rec.boardRanks[patch.boardSource] = patch.rank;
    }
  };

  // 1. Parse Tankathon Big Board (both numbered Top 175+ rows AND unnumbered Watchlist/Positional rows for verified /nfl/players/<slug> Draft Profiles)
  if (tkBbHtml) {
    for (const m of tkBbHtml.matchAll(
      /<div class="mock-row nfl"[^>]*>([\s\S]*?)(?=<div class="mock-row nfl"|<div class="big-board-tier|<div class="footer|$)/g
    )) {
      const b = m[1];
      const rank = Number(b.match(/mock-row-pick-number[^>]*>(\d+)</)?.[1]);
      const slug = b.match(/href="\/nfl\/players\/([^"]+)"/)?.[1] || '';
      const name = b.match(/mock-row-name[^>]*>([^<]+)</)?.[1] || '';
      const sp = decodeDraftHtmlEntities(b.match(/mock-row-school-position[^>]*>([^<]+)</)?.[1] || '');
      const [pos, school] = sp.split('|').map(s => (s || '').trim());
      const collegeLogoUrl = b.match(/src="(https:\/\/[^"]+\/ncaa\/[^"]+)"/)?.[1] || '';
      const hwMatch = b.match(/section height-weight[^>]*><div>([^<]+)<\/div><div>(\d+)/);
      const ht = decodeDraftHtmlEntities(hwMatch?.[1] || '');
      const wt = hwMatch?.[2] ? `${hwMatch[2]} lbs` : '';
      const stats = [
        ...b.matchAll(
          /<div class="stat"[^>]*><div class="label">([^<]+)<\/div><div class="value(?: total)?">([^<]+)<\/div>/g
        )
      ]
        .slice(0, 4)
        .map(sm => `${sm[2].trim()} ${sm[1].trim().toUpperCase()}`)
        .join(' • ');
      if (name && (!rank || rank <= 360)) {
        upsertProspect(name, {
          boardSource: rank ? 'tankathon' : '',
          rank: rank || null,
          pos,
          school,
          slug: slug || slugifyPlayerName(name),
          heightWeight: ht && wt ? `${ht} • ${wt}` : ht || wt,
          collegeStats: stats,
          collegeLogoUrl,
          tankathonUrl: slug ? `https://www.tankathon.com/nfl/players/${slug}` : ''
        });
      }
    }
    // Also harvest any positional-tab /nfl/players/<slug> links on Tankathon Big Board
    for (const pm of tkBbHtml.matchAll(
      /href="\/nfl\/players\/([^"]+)"[^>]*>\s*<div class="mock-row-name">([^<]+)<\/div>/g
    )) {
      const slug = pm[1]?.trim() || '';
      const name = pm[2]?.trim() || '';
      if (slug && name) {
        upsertProspect(name, {
          slug,
          tankathonUrl: `https://www.tankathon.com/nfl/players/${slug}`
        });
      }
    }
  }

  // 2. Parse ESPN Best Available (Pages 1 & 2 -> Top 50)
  // NOTE: ESPN's `id="rank-45828xx"` is an internal Scouts Inc. draft-table ID (NOT a valid CFB athleteId!).
  // Real ESPN CFB athlete profile URLs are resolved via ESPN's v3 athlete search API below.
  for (const espnHtml of [espnP1Html, espnP2Html]) {
    if (!espnHtml) continue;
    for (const m of espnHtml.matchAll(
      /draftTable__headline--pick[^>]*>(\d+)<\/span>[\s\S]{0,650}?draftTable__headline--player[^>]*>([^<]+)<\/span>\s*<span class="draftTable__headline draftTable__headline--school">([^<]+)<\/span>\s*<\/div>\s*<span class="draftTable__headline draftTable__headline--pos">([^<]+)<\/span>/g
    )) {
      const rank = Number(m[1]);
      const name = decodeDraftHtmlEntities(m[2]);
      const school = decodeDraftHtmlEntities(m[3]);
      const pos = m[4].trim();
      if (rank && name && rank <= 75) {
        upsertProspect(name, {
          boardSource: 'espn',
          rank,
          pos,
          school
        });
      }
    }
  }

  // 3. Parse CBS Sports Prospect Rankings (up to Top 160)
  if (cbsBbHtml) {
    let cbsIdx = 0;
    const seenCbs = new Set();
    for (const m of cbsBbHtml.matchAll(
      /<span class="PlayerName">\s*<a href="\s*([^"]+)">\s*([^<\n]+?)\s*<\/a>/g
    )) {
      const href = m[1].trim();
      const name = decodeDraftHtmlEntities(m[2]);
      const nk = normalizePlayerKey(name);
      if (!name || !nk || seenCbs.has(nk)) continue;
      seenCbs.add(nk);
      cbsIdx += 1;
      if (cbsIdx > 160) break;
      upsertProspect(name, {
        boardSource: 'cbs',
        rank: cbsIdx,
        cbsUrl: href.startsWith('http') ? href : `https://www.cbssports.com${href}`
      });
    }
  }

  // 4. Parse DraftTek Embedded Search JSON (up to Top 380)
  if (dtBbHtml) {
    try {
      const dtJsonStr = dtBbHtml.match(/id="bbPlayerSearchData">(\{[\s\S]*?\})<\/script>/)?.[1];
      const dtParsed = dtJsonStr ? JSON.parse(dtJsonStr) : null;
      for (const p of (dtParsed?.players || []).slice(0, 380)) {
        if (p?.rank && p?.name) {
          upsertProspect(p.name, {
            boardSource: 'drafttek',
            rank: Number(p.rank),
            pos: p.pos || '',
            school: p.school || ''
          });
        }
      }
    } catch {
      // ignore malformed JSON
    }
  }

  // 4b. Parse Live Multi-Round Mock Drafts -> Expected Draft Position (Buzz / EDP)
  const buzzMockMap = new Map();
  const pushMockPick = (rawName, pickNum) => {
    const k = normalizePlayerKey(decodeDraftHtmlEntities(rawName));
    if (!k || !Number.isFinite(pickNum) || pickNum < 1 || pickNum > 265) return;
    if (!buzzMockMap.has(k)) buzzMockMap.set(k, []);
    buzzMockMap.get(k).push(pickNum);
  };

  if (tkMockHtml) {
    for (const m of tkMockHtml.matchAll(
      /<div class="mock-row nfl"[^>]*>([\s\S]*?)(?=<div class="mock-row nfl"|<div class="round-title|<div class="footer|$)/g
    )) {
      const b = m[1];
      const pick = Number(b.match(/mock-row-pick-number[^>]*>(\d+)</)?.[1]);
      const name = b.match(/mock-row-name[^>]*>([^<]+)</)?.[1] || '';
      if (pick && name) pushMockPick(name, pick);
    }
  }

  for (const dtRdHtml of [dtMockHtml, dtMockR2Html, dtMockR4Html]) {
    if (!dtRdHtml) continue;
    for (const m of dtRdHtml.matchAll(
      /data-pick="(\d+)"[\s\S]{0,650}?<div class="pick-player-name">([^<]+)<\/div>/g
    )) {
      const pick = Number(m[1]);
      const name = m[2]?.trim() || '';
      if (pick && name) pushMockPick(name, pick);
    }
  }

  // 4c. Parse Public PFF 2027 Draft Rankings (free public PFF news releases)
  const pffPublicMap = new Map();
  if (pffPublicMockHtml) {
    for (const m of pffPublicMockHtml.matchAll(
      /<h[23][^>]*>\s*(\d{1,3})\.\s*[^:<]{2,36}:\s*(?:QB|RB|WR|TE|OT|OG|IOL|C|OL|EDGE|DE|DT|DL|DI|LB|CB|S)\s+([^,<]{3,34}),/gi
    )) {
      const pick = Number(m[1]);
      const k = normalizePlayerKey(decodeDraftHtmlEntities(m[2]));
      if (k && pick >= 1 && pick <= 200 && !pffPublicMap.has(k)) {
        pffPublicMap.set(k, pick);
      }
    }
  }

  const weights = { espn: 0.30, cbs: 0.28, tankathon: 0.24, drafttek: 0.18 };
  const multiBoardCandidates = [...byKey.values()].filter(
    p => Object.keys(p.boardRanks).length >= 2 && p.pos && p.school
  );
  const deepSingleBoardCandidates = [...byKey.values()].filter(
    p =>
      Object.keys(p.boardRanks).length === 1 &&
      p.pos &&
      p.school &&
      ((p.boardRanks.tankathon && p.boardRanks.tankathon <= 310) ||
        (p.boardRanks.drafttek && p.boardRanks.drafttek <= 310))
  );
  const candidates =
    multiBoardCandidates.length >= 260
      ? multiBoardCandidates
      : [...multiBoardCandidates, ...deepSingleBoardCandidates];

  const todayYmd = new Date(nowMs).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
  const buzzUpdatedYmd = new Date(nowMs - 86_400_000).toLocaleDateString('en-CA', {
    timeZone: 'America/Los_Angeles'
  });
  const pffUpdatedYmd = '2026-11-08';

  let consensusBigBoard = [];
  if (candidates.length >= 25) {
    const scored = candidates
      .map(p => {
        let wSum = 0;
        let rankWeighted = 0;
        const rawRanks = [];
        for (const [src, w] of Object.entries(weights)) {
          const r = p.boardRanks[src];
          if (Number.isFinite(r)) {
            wSum += w;
            rankWeighted += r * w;
            rawRanks.push(r);
          }
        }
        // Small penalty if missing from top boards so unanimous 4-board consensus prospects win ties cleanly
        const missingPenalty =
          rawRanks.length >= 2 ? (4 - rawRanks.length) * 3.2 : 18.0;
        const compositeScore = rankWeighted / Math.max(0.18, wSum) + missingPenalty;
        return {
          ...p,
          compositeScore,
          boardCount: rawRanks.length,
          bestRank: Math.min(...rawRanks),
          worstRank: Math.max(...rawRanks)
        };
      })
      .sort((a, b) => a.compositeScore - b.compositeScore)
      .slice(0, 260);

    // 4d. Harvest Official NFL.com Scouting Profiles (`https://www.nfl.com/prospects/<slug>/<uuid>`)
    // strictly from `nfl.com/draft/tracker/<draftYear>/prospects` once Lance Zierlein's profiles publish,
    // cascading to StickToTheModel's full 2027 Scouting Reports (`Overview`, `Strengths`, `Weaknesses`, `Comps`)
    // while NFL.com's 2027 tracker displays "Prospect Data Not Yet Available".
    const nflProspectUrlBySlugKey = new Map();
    if (nflTrackerHtml && !/PROSPECT DATA NOT YET AVAILABLE/i.test(nflTrackerHtml)) {
      for (const nm of nflTrackerHtml.matchAll(/\/prospects\/([a-z0-9-]+)\/([a-f0-9-]{20,40})/gi)) {
        const slugClean = nm[1].toLowerCase().replace(/-(?:jr|sr|ii|iii|iv|v)$/, '').replace(/[^a-z0-9]/g, '');
        if (slugClean && !nflProspectUrlBySlugKey.has(slugClean)) {
          nflProspectUrlBySlugKey.set(slugClean, `https://www.nfl.com/prospects/${nm[1]}/${nm[2]}`);
        }
      }
    }

    const sttmCandidatesByKey = new Map();
    const registerSttmEntry = (hrefPath, rawLabel, rawMeta = '') => {
      if (!hrefPath || hrefPath.includes('#')) return;
      const fullUrl = `https://sticktothemodel.com${hrefPath}`;
      const cleanLabel = decodeDraftHtmlEntities(rawLabel || '').trim();
      if (!cleanLabel) return;
      for (const lk of getPlayerLookupKeys(cleanLabel)) {
        if (!sttmCandidatesByKey.has(lk)) sttmCandidatesByKey.set(lk, []);
        const list = sttmCandidatesByKey.get(lk);
        if (!list.some(x => x.url === fullUrl)) {
          list.push({ url: fullUrl, meta: decodeDraftHtmlEntities(rawMeta || '').toLowerCase() });
        }
      }
    };

    if (sttmBbHtml) {
      for (const sm of sttmBbHtml.matchAll(/href="(\/player\/[a-z0-9-]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
        const inner = sm[2];
        const bName = (inner.match(/<b>([^<]+)<\/b>/i) || [])[1] || inner.replace(/<[^>]+>/g, ' ').trim();
        const metaTxt = (inner.match(/class="bc-meta"[^>]*>([\s\S]*?)<\/span>/i) || [])[1]?.replace(/<[^>]+>/g, ' ') || '';
        registerSttmEntry(sm[1], bName, metaTxt);
      }
    }
    if (sttmCfbHtml) {
      for (const cm of sttmCfbHtml.matchAll(
        /href="(\/player\/[a-z0-9-]+)"[^>]*>([^<]+)<\/a>[\s\S]{0,260}?<span class="tmn">([^<]+)<\/span>/gi
      )) {
        registerSttmEntry(cm[1], cm[2], cm[3]);
      }
    }

    const VERIFIED_STTM_OVERRIDES = new Map([
      ['ryancolemanwilliams', 'https://sticktothemodel.com/player/ryan-williams-alabama'],
      ['samuelomosigho', 'https://sticktothemodel.com/player/samuel-omosigho'],
      ['sammyomosigho', 'https://sticktothemodel.com/player/samuel-omosigho'],
      ['miquihumphreygrace', 'https://sticktothemodel.com/player/miquise-humphrey-grace'],
      ['miquisehumphreygrace', 'https://sticktothemodel.com/player/miquise-humphrey-grace'],
      ['jabarimack', 'https://sticktothemodel.com/player/jabari-mack-louisiana-state']
    ]);

    const resolveProspectScoutingUrls = (displayName, school, fallbackSlug) => {
      const lookupKeys = getPlayerLookupKeys(displayName);
      let nflScoutingUrl = null;
      for (const lk of lookupKeys) {
        if (nflProspectUrlBySlugKey.has(lk)) {
          nflScoutingUrl = sanitizeExternalUrl(nflProspectUrlBySlugKey.get(lk), null);
          break;
        }
      }

      let sttmUrl = null;
      for (const lk of lookupKeys) {
        if (VERIFIED_STTM_OVERRIDES.has(lk)) {
          sttmUrl = VERIFIED_STTM_OVERRIDES.get(lk);
          break;
        }
      }
      if (!sttmUrl) {
        const schoolNorm = String(school || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        for (const lk of lookupKeys) {
          const cands = sttmCandidatesByKey.get(lk) || [];
          if (cands.length > 0) {
            const best =
              cands.find(
                c =>
                  (schoolNorm && c.meta.replace(/[^a-z0-9]/g, '').includes(schoolNorm)) ||
                  (schoolNorm && c.url.replace(/[^a-z0-9]/g, '').includes(schoolNorm))
              ) || cands[0];
            sttmUrl = sanitizeExternalUrl(best.url, null);
            break;
          }
        }
      }
      if (!sttmUrl && dy === 2027 && fallbackSlug) {
        sttmUrl = `https://sticktothemodel.com/player/${fallbackSlug}`;
      }

      const scoutingReportUrl =
        nflScoutingUrl ||
        sttmUrl ||
        `https://www.nfl.com/draft/tracker/${dy}/prospects`;
      return { nflScoutingUrl, scoutingReportUrl };
    };

    const posCounts = new Map();
    const bigBoardLandingUrl = buildMockDraftBigBoardUrl(dy);
    const baseConsensus = scored.map((p, idx) => {
      const displayName =
        p.name === "Mi'Qui. Humphrey-Grace" ? "Mi'Quise Humphrey-Grace" : p.name;
      const posPrimary = mapCanonicalDraftUnitAndPos(p.pos).canonicalPos;
      const posIdx = (posCounts.get(posPrimary) || 0) + 1;
      posCounts.set(posPrimary, posIdx);
      const trait = deriveProspectSchemeFit(displayName, posPrimary);
      const safeTankathonUrl = sanitizeExternalUrl(p.tankathonUrl, null);
      const { nflScoutingUrl, scoutingReportUrl } = resolveProspectScoutingUrls(
        displayName,
        p.school,
        p.slug
      );

      return {
        consensusRank: idx + 1,
        slug: p.slug,
        name: displayName,
        pos: posPrimary,
        posRank: `${posPrimary}${posIdx}`,
        school: p.school,
        heightWeight: p.heightWeight || '',
        collegeStats: p.collegeStats || '',
        collegeLogoUrl: p.collegeLogoUrl || '',
        boardCount: p.boardCount,
        bestRank: p.bestRank,
        worstRank: p.worstRank,
        boardRanks: p.boardRanks,
        shanahanLynchFitScore: trait.fit,
        archetypeNote: trait.note,
        nflScoutingUrl,
        scoutingReportUrl,
        profileUrl: scoutingReportUrl,
        tankathonUrl: safeTankathonUrl,
        mockDbUrl: bigBoardLandingUrl
      };
    });

    consensusBigBoard = attachThreeLensesToBigBoard(baseConsensus, {
      dy,
      buzzMockMap,
      pffPublicMap,
      consensusUpdatedYmd: todayYmd,
      buzzUpdatedYmd,
      pffUpdatedYmd,
      buzzCap: 150,
      pffCap: 185
    });
  } else {
    consensusBigBoard = getFallback2027ConsensusBigBoard(dy);
  }

  // 5. Merge Live-Scraped 49ers Round-1 Mock Draft Picks onto Verified Baseline Ledger
  const mockLedgerBySite = new Map(
    getVerifiedBaselineFirstPickMocks(dy).map(m => [m.siteId, { ...m }])
  );
  const nowIso = new Date(nowMs).toISOString();

  // Live Tankathon Mock Draft 49ers Pick (skip navbar href="/nfl/49ers" links lacking mock-row-name)
  if (tkMockHtml && dy === 2027) {
    let searchFrom = 0;
    while (searchFrom >= 0) {
      const sfIdx = tkMockHtml.indexOf('href="/nfl/49ers"', searchFrom);
      if (sfIdx < 0) break;
      searchFrom = sfIdx + 17;
      const slice = tkMockHtml.slice(Math.max(0, sfIdx - 180), sfIdx + 700);
      if (!/mock-row-name/i.test(slice)) continue;
      const pickNum = Number(slice.match(/mock-row-pick-number[^>]*>(\d+)</)?.[1]) || sfPickOverall;
      const pName = decodeDraftHtmlEntities(slice.match(/mock-row-name[^>]*>([^<]+)</)?.[1] || '');
      const sp = decodeDraftHtmlEntities(slice.match(/mock-row-school-position[^>]*>([^<]+)</)?.[1] || '');
      const [pos, school] = sp.split('|').map(s => (s || '').trim());
      if (pName && !DISALLOWED_PRIOR_DRAFT_PROSPECTS.has(normalizePlayerKey(pName))) {
        const trait = deriveProspectSchemeFit(pName, pos);
        mockLedgerBySite.set('tankathon', {
          siteId: 'tankathon',
          siteName: 'Tankathon',
          analyst: 'Tankathon Live Mock',
          url: 'https://www.tankathon.com/nfl/mock_draft',
          publishedAt: nowIso,
          projectedPick: pickNum,
          round: 1,
          playerName: pName,
          pos: pos || 'ATH',
          school: school || '',
          note: trait.note
        });
        break;
      }
    }
  }

  // Live DraftTek Round 1 Mock Draft 49ers Pick (supports full Round 1 picks 1-32 and any FBS/FCS school)
  if (dtMockHtml && dy === 2027) {
    const dtDateTxt = dtMockHtml.match(
      /\b((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+202\d)\b/i
    )?.[1];
    const dtPubIso =
      dtDateTxt && Number.isFinite(Date.parse(`${dtDateTxt} 12:00:00 UTC`))
        ? new Date(Date.parse(`${dtDateTxt} 12:00:00 UTC`)).toISOString()
        : mockLedgerBySite.get('drafttek')?.publishedAt || nowIso;
    const dtClean = decodeDraftHtmlEntities(dtMockHtml.replace(/<[^>]+>/g, ' '));
    const dtKnownSchoolsRe =
      /\b([1-9]|[12]\d|3[0-2])\s+San Francisco\s+([A-Z][A-Za-z'’.-]+(?:\s+[A-Za-z'’.-]+){1,3}?)\s+(Ohio State|Penn State|Michigan State|Michigan|Texas A&M|Texas Tech|Texas|Notre Dame|LSU|Indiana|Iowa State|Iowa|Georgia Tech|Georgia|Alabama|Oregon State|Oregon|Miami|Clemson|Ole Miss|Oklahoma State|Oklahoma|Missouri|Florida State|Florida|Tennessee|Minnesota|Utah|Kentucky|South Carolina|North Carolina|NC State|USC|UCLA|Washington|Stanford|California|Cal|Arizona State|Arizona|Colorado|Nebraska|Wisconsin|Auburn|Arkansas|Louisville|Boise State|Virginia Tech|Virginia|Duke|Syracuse|Pittsburgh|Pitt|Maryland|Rutgers|Illinois|Purdue|Kansas State|Kansas|West Virginia|TCU|Baylor|SMU|BYU|Cincinnati|UCF|Houston|Tulane|Memphis|UNLV|Vanderbilt|Wake Forest|Boston College)\s*•\s*([A-Z]{1,4})\b/;
    const dtGenericFallbackRe =
      /\b([1-9]|[12]\d|3[0-2])\s+San Francisco\s+([A-Z][A-Za-z'’.-]+\s+[A-Z][A-Za-z'’.-]+(?:\s+(?:Jr\.?|Sr\.?|II|III|IV))?)\s+([A-Z][A-Za-z&'. -]{2,26}?)\s*•\s*([A-Z]{1,4})\b/;
    const dtSfMatch = dtClean.match(dtKnownSchoolsRe) || dtClean.match(dtGenericFallbackRe);
    if (dtSfMatch) {
      const pickNum = Number(dtSfMatch[1]) || sfPickOverall;
      const pName = dtSfMatch[2].trim();
      const school = dtSfMatch[3].trim();
      const pos = dtSfMatch[4].trim();
      if (pName && !DISALLOWED_PRIOR_DRAFT_PROSPECTS.has(normalizePlayerKey(pName))) {
        mockLedgerBySite.set('drafttek', {
          ...(mockLedgerBySite.get('drafttek') || {}),
          siteId: 'drafttek',
          siteName: 'DraftTek',
          analyst: 'DraftTek Consensus Model',
          url: `https://www.drafttek.com/${dy}-NFL-Mock-Draft/${dy}-NFL-Mock-Draft-Round-1.asp`,
          publishedAt: dtPubIso,
          projectedPick: pickNum,
          round: 1,
          playerName: pName,
          pos,
          school,
          note: deriveProspectSchemeFit(pName, pos).note
        });
      }
    }
  }

  // Live WalterFootball Round 1 (Picks 1-32) 49ers Pick
  if (wfMockHtml && dy === 2027) {
    const wfClean = decodeDraftHtmlEntities(wfMockHtml.replace(/<[^>]+>/g, ' '));
    const wfMatch = wfClean.match(
      /San Francisco 49ers\s+([A-Z][A-Za-z'’.-]+(?:\s+[A-Za-z'’.-]+){1,3}?),\s*(QB|RB|WR|TE|OT|OG|IOL|C|OL|DE|DT|DL|EDGE|OLB|ILB|LB|CB|S|FS|SS),\s*([A-Z][A-Za-z&'. -]{2,24}?)(?=\s+(?:The\s+49ers|San\s+Francisco|Kyle\s+Shanahan|John\s+Lynch|Here|With|After|If|This|Despite|Even|Although|While|Now|Pick\s+change|\())/
    );
    if (wfMatch) {
      const pName = wfMatch[1].trim();
      const pos = wfMatch[2].trim() === 'DE' ? 'EDGE' : wfMatch[2].trim();
      const school = wfMatch[3].trim();
      if (pName && !DISALLOWED_PRIOR_DRAFT_PROSPECTS.has(normalizePlayerKey(pName))) {
        mockLedgerBySite.set('walterfootball', {
          ...(mockLedgerBySite.get('walterfootball') || {}),
          siteId: 'walterfootball',
          siteName: 'WalterFootball',
          analyst: 'Walter Cherepinsky',
          url: `https://walterfootball.com/draft${dy}_1.php`,
          publishedAt: mockLedgerBySite.get('walterfootball')?.publishedAt || nowIso,
          projectedPick: sfPickOverall,
          round: 1,
          playerName: pName,
          pos,
          school,
          note: deriveProspectSchemeFit(pName, pos).note
        });
      }
    }
  }

  return {
    consensusBigBoard,
    firstPickMockDatabase: [...mockLedgerBySite.values()]
  };
}

export function buildDraftPrep2027AndCombine(
  combineSample = [],
  nextDraftYear = 2027,
  livePickInventory = null,
  liveDraftIntel = null
) {
  const dy = Number(nextDraftYear) || 2027;
  const bigBoardUrl = buildMockDraftBigBoardUrl(dy);
  const verifiedSixPicks =
    Array.isArray(livePickInventory) && livePickInventory.length >= 4
      ? livePickInventory
      : [
          { round: 1, projectedOverall: 31, origin: 'Own Pick (Projected Contender Finish)', valueRichHill: 190 },
          { round: 2, projectedOverall: 63, origin: 'Own Pick', valueRichHill: 82 },
          { round: 3, projectedOverall: 95, origin: 'Own Pick', valueRichHill: 41 },
          { round: 5, projectedOverall: 170, origin: 'Own Pick', valueRichHill: 8 },
          { round: 6, projectedOverall: 193, origin: 'From BAL (Conditional Trade)', valueRichHill: 5 },
          { round: 7, projectedOverall: 245, origin: 'From KC (Skyy Moore Trade)', valueRichHill: 1 }
        ];

  const consensusBigBoard =
    Array.isArray(liveDraftIntel?.consensusBigBoard) && liveDraftIntel.consensusBigBoard.length >= 20
      ? liveDraftIntel.consensusBigBoard
      : getFallback2027ConsensusBigBoard(dy);

  const firstPickMockDatabase =
    Array.isArray(liveDraftIntel?.firstPickMockDatabase) && liveDraftIntel.firstPickMockDatabase.length > 0
      ? liveDraftIntel.firstPickMockDatabase
      : getVerifiedBaselineFirstPickMocks(dy);

  const bbByKey = new Map(consensusBigBoard.map(b => [normalizePlayerKey(b?.name || ''), b]));
  const resolveVerifiedProspectTargetUrl = (name, slug) => {
    if (dy !== 2027) {
      return buildMockDraftProspectUrl(dy, slug, 2027);
    }
    const hit = bbByKey.get(normalizePlayerKey(name));
    return (
      sanitizeExternalUrl(hit?.nflScoutingUrl || hit?.scoutingReportUrl || hit?.profileUrl || '', null) ||
      `https://sticktothemodel.com/player/${slug}`
    );
  };
  const consUpdated = consensusBigBoard[0]?.boards?.consensus?.updated_at || `${dy - 1}-11-12`;
  const buzzUpdated = consensusBigBoard[0]?.boards?.buzz?.updated_at || `${dy - 1}-11-11`;
  const pffUpdated = consensusBigBoard[0]?.boards?.pff?.updated_at || `${dy - 1}-11-08`;
  const buzzRankedCount = consensusBigBoard.filter(p => p?.boards?.buzz?.rank != null).length;
  const pffRankedCount = consensusBigBoard.filter(p => p?.boards?.pff?.rank != null).length;

  return {
    draftYear: dy,
    bigBoardUrl,
    bigBoardMeta: {
      totalProspects: consensusBigBoard.length,
      refreshCadence: 'Weekly (Jan–Mar) • Twice Weekly (April)',
      lenses: {
        consensus: {
          label: 'Consensus',
          subtitle: 'Talent Baseline',
          badge: 'Talent & Value Baseline',
          updated_at: consUpdated,
          rankedCount: consensusBigBoard.length,
          sourceUrl: bigBoardUrl
        },
        buzz: {
          label: 'Likely (Buzz)',
          subtitle: 'Most Likely Draft Order',
          badge: 'Most Likely NFL Draft Order',
          updated_at: buzzUpdated,
          rankedCount: buzzRankedCount,
          sourceUrl: 'https://grindingthemocks.com/'
        },
        pff: {
          label: 'PFF (Perf.)',
          subtitle: 'Most Accurate NFL Projection',
          badge: 'Most Accurate for NFL Performance',
          updated_at: pffUpdated,
          rankedCount: pffRankedCount,
          sourceUrl: 'https://www.pff.com/draft/big-board'
        }
      }
    },
    bigBoardMethodology: {
      name: '3-Lens NFL Draft Big Board (Consensus • Likely Order • NFL Accuracy)',
      sources: [
        { id: 'espn', label: 'ESPN Scouts Inc.', url: 'https://www.espn.com/nfl/draft/bestavailable', weightPct: 30 },
        { id: 'cbs', label: 'CBS Sports', url: 'https://www.cbssports.com/nfl/draft/prospect-rankings/', weightPct: 28 },
        { id: 'tankathon', label: 'Tankathon', url: 'https://www.tankathon.com/nfl/big_board', weightPct: 24 },
        { id: 'drafttek', label: 'DraftTek', url: `https://www.drafttek.com/${dy}-NFL-Draft-Big-Board/Top-NFL-Draft-Prospects-${dy}-Page-1.asp`, weightPct: 18 }
      ],
      referenceLinks: [
        { label: 'Mock Draft DB Consensus', url: bigBoardUrl },
        { label: 'Grinding the Mocks (EDP)', url: 'https://grindingthemocks.com/' },
        { label: 'PFF Big Board', url: 'https://www.pff.com/draft/big-board' },
        { label: 'Wide Left (Arif Hasan)', url: 'https://www.wideleft.football/' }
      ]
    },
    sources: [
      { label: 'NFL Mock Draft Database', url: buildMockDraftTeamUrl(dy) },
      { label: 'Tankathon 49ers Draft Order', url: 'https://www.tankathon.com/nfl/49ers' },
      { label: 'NFL Combine Tracker', url: 'https://www.nfl.com/combine/' },
      { label: 'RAS Athletic Database', url: 'https://ras.football/' }
    ],
    tradedPicksNote: `${verifiedSixPicks.length} Total Picks: San Francisco traded its own ${dy} 4th-round pick to Indianapolis on Nov 3, ${dy - 1} for DT DeForest Buckner${
      verifiedSixPicks.some(p => p.round === 6)
        ? ` (and previously dealt its own ${dy} 6th & 7th picks while acquiring Rd 6 via BAL and Rd 7 via KC).`
        : ` and dealt its ${dy} 6th-round pick (via BAL) to Indianapolis at the Nov 10 trade deadline for WR Keenan Allen while holding Rd 7 via KC.`
    }`,
    pickInventory: verifiedSixPicks,
    topNeeds2027: [
      { rank: 1, pos: 'OT (Future Left Tackle Succession)', horizon: `Critical — Trent Williams turns 39 prior to ${dy} kickoff; outside-zone athletic thresholds required.` },
      { rank: 2, pos: 'LG / IOL (Interior Pass Protection)', horizon: 'High — Upgrading Left Guard anchor alongside Dominick Puni and Jake Brendel on a rookie-scale contract.' },
      { rank: 3, pos: 'CB (Boundary / Nickel Press-Zone)', horizon: 'High — Keeping 2nd-contract DB costs controlled alongside Deommodore Lenoir and Renardo Green.' },
      { rank: 4, pos: 'TE2 (12-Personnel Move / Inline Hybrid)', horizon: 'Moderate-High — Long-term succession & 12-personnel seam mismatch pairing with George Kittle.' }
    ],
    firstPickMockDatabase,
    consensusBigBoard,
    consensusMockTargets: [
      {
        rank: 1,
        name: 'Jordan Seaton',
        pos: 'OT',
        school: 'LSU',
        heightWeight: '6\'5" • 315 lbs',
        mockFrequencyToSfPct: 27,
        shanahanLynchFitScore: 95,
        sourceUrl: resolveVerifiedProspectTargetUrl('Jordan Seaton', 'jordan-seaton'),
        prospectLinks: [
          { name: 'Jordan Seaton', pos: 'OT', school: 'LSU', url: resolveVerifiedProspectTargetUrl('Jordan Seaton', 'jordan-seaton') }
        ],
        archetypeTraits: 'Explosive 10-yard split & lateral mirror in outside zone; SEC blindside anchor built for LT succession.',
        sourcesMocking: ['Dane Brugler', 'Mel Kiper Jr.', 'NFL Mock Draft DB']
      },
      {
        rank: 2,
        name: 'Trevor Goosby / Cayden Green',
        pos: 'OT/IOL',
        school: 'Texas / Missouri',
        heightWeight: '6\'7" • 315 lbs / 6\'5" • 320 lbs',
        mockFrequencyToSfPct: 22,
        shanahanLynchFitScore: 94,
        sourceUrl: resolveVerifiedProspectTargetUrl('Trevor Goosby', 'trevor-goosby'),
        prospectLinks: [
          { name: 'Trevor Goosby', pos: 'OT', school: 'Texas', url: resolveVerifiedProspectTargetUrl('Trevor Goosby', 'trevor-goosby') },
          { name: 'Cayden Green', pos: 'IOL', school: 'Missouri', url: resolveVerifiedProspectTargetUrl('Cayden Green', 'cayden-green') }
        ],
        archetypeTraits: 'Dense displacement torque on duo/wide-zone combo blocks with immediate Left Guard floor and tackle versatility.',
        sourcesMocking: ['Field Yates', 'Daniel Jeremiah', 'NFL Mock Draft DB']
      },
      {
        rank: 3,
        name: 'Leonard Moore / Ashton Hampton',
        pos: 'CB',
        school: 'Notre Dame / Clemson',
        heightWeight: '6\'2" • 195 lbs',
        mockFrequencyToSfPct: 19,
        shanahanLynchFitScore: 92,
        sourceUrl: resolveVerifiedProspectTargetUrl('Leonard Moore', 'leonard-moore'),
        prospectLinks: [
          { name: 'Leonard Moore', pos: 'CB', school: 'Notre Dame', url: resolveVerifiedProspectTargetUrl('Leonard Moore', 'leonard-moore') },
          { name: 'Ashton Hampton', pos: 'CB', school: 'Clemson', url: resolveVerifiedProspectTargetUrl('Ashton Hampton', 'ashton-hampton') }
        ],
        archetypeTraits: 'Long-levered press-zone boundary cornerback with fluid Cover-3/Quarters eyes and physical run support.',
        sourcesMocking: ['Lance Zierlein', 'CBS Sports']
      },
      {
        rank: 4,
        name: "Trey'Dez Green / Jamari Johnson",
        pos: 'TE',
        school: 'LSU / Oregon',
        heightWeight: '6\'7" • 245 lbs / 6\'5" • 252 lbs',
        mockFrequencyToSfPct: 15,
        shanahanLynchFitScore: 90,
        sourceUrl: resolveVerifiedProspectTargetUrl("Trey'Dez Green", 'treydez-green'),
        prospectLinks: [
          { name: "Trey'Dez Green", pos: 'TE', school: 'LSU', url: resolveVerifiedProspectTargetUrl("Trey'Dez Green", 'treydez-green') },
          { name: 'Jamari Johnson', pos: 'TE', school: 'Oregon', url: resolveVerifiedProspectTargetUrl('Jamari Johnson', 'jamari-johnson') }
        ],
        archetypeTraits: 'Dynamic 12-personnel move-TE seam separator and red-zone mismatch pairing behind George Kittle.',
        sourcesMocking: ['NFL Mock Draft DB', 'CBS Sports']
      }
    ],
    combineLeaderboard: combineSample
  };
}

export async function build2026DraftAndUdfaClass(
  sfDraft2026Rows = [],
  spiderBuilder,
  lookupPlayerMeta = () => null,
  draftYear = 2026,
  existingDraftClass = null
) {
  const dy = Number(draftYear) || 2026;
  const teamDraftFallbackUrl = buildPfrTeamDraftUrl('SF', dy);
  const curatedPickMeta = {
    'Omar Cooper Jr.': {
      consensusRank: 29,
      roleSummary: 'Explosive Indiana YAC receiver with dense lower-body contact balance and Deebo-style motion versatility in Kyle Shanahan\'s offense.',
      strengths: ['YAC tackle-breaking power', 'Dig & crosser separation vs zone', 'Slot/Z alignment flexibility'],
      fallbackVideo: { videoId: 'cPvdiBVxl-0', title: 'Why Omar Cooper could be Deebo Samuel-like fit for 49ers in 2026', channel: 'NBC Sports Bay Area & California', duration: '3:42' }
    },
    'Keionte Scott': {
      consensusRank: 54,
      roleSummary: 'Physical Miami press-zone & nickel defensive back with rapid trigger in run support and slot blitz timing.',
      strengths: ['Instinctive zone route recognition', 'Physical perimeter tackling', 'Nickel/boundary versatility'],
      fallbackVideo: { videoId: 'U1qZljTraBE', title: 'Keionte Scott Regular Season Highlights | Miami CB', channel: 'ACC Digital Network', duration: '3:15' }
    },
    'Garrett Nussmeier': {
      consensusRank: 88,
      roleSummary: 'Rhythmic SEC pocket distributor out of LSU providing high-upside developmental QB2/QB3 depth behind Brock Purdy.',
      strengths: ['Quick-game anticipation over middle', 'Layered seam & dig velocity', 'Pro-style progression experience'],
      fallbackVideo: { videoId: 'LD1w5ps2qWI', title: 'Garrett Nussmeier | LSU Quarterback Highlights', channel: 'College Tape', duration: '4:50' }
    },
    'Gennings Dunker': {
      consensusRank: 112,
      roleSummary: 'Prototypical Iowa outside-zone offensive lineman with nasty finishing demeanor and tackle/guard positional flexibility.',
      strengths: ['Iowa wide-zone reach-block footwork', 'Heavy hands displacing 3-techs', 'RT/RG swing depth'],
      fallbackVideo: { videoId: '-y7iLph6cnM', title: 'Iowa OL Gennings Dunker NFL Draft Feature', channel: 'NFL on CBS', duration: '2:18' }
    },
    'Daylen Everette': {
      consensusRank: 130,
      roleSummary: 'Battle-tested Georgia boundary cornerback with SEC press length and core 4-phase special teams value.',
      strengths: ['Boundary press leverage', 'Red-zone contested ball disruption', 'Immediate gunner contribution'],
      fallbackVideo: { videoId: 'tnW6LfsiTKs', title: 'UGA CB Daylen Everette Senior Bowl Breakdown', channel: 'Draft Tape', duration: '2:05' }
    },
    'Kaleb Proctor': {
      consensusRank: 198,
      roleSummary: 'Disruptive small-school interior defensive lineman from Southeastern Louisiana built for Kris Kocurek\'s penetrating Wide-9 rotation.',
      strengths: ['First-step gap penetration', 'High-motor backside pursuit', 'Developmental 3-tech upside'],
      fallbackVideo: { videoId: 'XjpjxCP4WKE', title: 'Kaleb Proctor Highlights | Southeastern Louisiana DL', channel: 'Under The Radar Prospects', duration: '3:30' }
    },
    'Jalen Huskey': {
      consensusRank: 215,
      roleSummary: 'Ball-hawking Maryland safety/nickel defensive back with split-safety range and special teams coverage production.',
      strengths: ['Deep-half ball skills', 'Clean open-field tackling angles', 'Special teams coverage core'],
      fallbackVideo: { videoId: 'Q5Lv6RC4PVs', title: 'Jalen Huskey Highlights | Maryland DB', channel: 'Under The Radar Prospects', duration: '3:45' }
    },
    "De'Zhaun Stribling": {
      consensusRank: 41,
      roleSummary: '6\'2", 207-lb boundary X receiver with contested-catch radius and physical perimeter run blocking.',
      strengths: ['Red-zone back-shoulder body control', 'Willing crack/stalk blocker in Shanahan run game', 'Hands through traffic']
    },
    'Romello Height': {
      consensusRank: 64,
      roleSummary: 'Explosive stand-up/wide-9 rotational pass rusher with sub-1.60s 10-yard get-off.',
      strengths: ['First-step burst', 'Pass-rush win rate at Texas Tech', 'Pursuit range']
    }
  };

  const verifiedNfl2026ScoutingByKey = new Map([
    ['dezhaunstribling', 'https://www.nfl.com/prospects/dezhaun-stribling/32005354-5233-6088-e514-5b10403eaf1e'],
    ['romelloheight', 'https://www.nfl.com/prospects/romello-height/32004845-4913-7526-f4d5-2a07d32f4c27'],
    ['kaelonblack', 'https://www.nfl.com/prospects/kaelon-black/3200424c-4109-7235-2975-c002348bcd9e'],
    ['gracenhalton', 'https://www.nfl.com/prospects/gracen-halton/32004841-4c77-3343-f24c-4b4e67aafae9'],
    ['carverwillis', 'https://www.nfl.com/prospects/carver-willis/32005749-4c59-7533-d219-46af4a7076b3'],
    ['ephesiansprysock', 'https://www.nfl.com/prospects/ephesians-prysock/32005052-5948-5791-8dca-9b324832f06a'],
    ['jadendugger', 'https://www.nfl.com/prospects/jaden-dugger/32004455-4761-7307-f0d7-9251b783bb59'],
    ['enriquecruz', 'https://www.nfl.com/prospects/enrique-cruz-jr/32004352-5584-0186-3098-c873145ae2c7'],
    ['enriquecruzjr', 'https://www.nfl.com/prospects/enrique-cruz-jr/32004352-5584-0186-3098-c873145ae2c7']
  ]);
  try {
    const nflSfRes = await fetch(`https://www.nfl.com/draft/tracker/${dy}/teams/san-francisco-49ers`, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(10000)
    });
    if (nflSfRes.ok) {
      const nflSfHtml = await nflSfRes.text();
      for (const m of nflSfHtml.matchAll(/\/prospects\/([a-z0-9-]+)\/([a-f0-9-]{20,40})/gi)) {
        const sk = m[1].toLowerCase().replace(/-(?:jr|sr|ii|iii|iv|v)$/, '').replace(/[^a-z0-9]/g, '');
        if (sk) verifiedNfl2026ScoutingByKey.set(sk, `https://www.nfl.com/prospects/${m[1]}/${m[2]}`);
      }
    }
  } catch {
    // Fallback to verified map above if offline
  }

  const draftPicks = [];
  for (const row of sfDraft2026Rows) {
    const name = row.pfr_player_name;
    const pick = Number(row.pick);
    const meta = curatedPickMeta[name] || {
      consensusRank: Math.max(1, pick - 4),
      roleSummary: 'Developmental scheme fit targeting athletic traits and special teams snaps.',
      strengths: ['Scheme versatility', 'Special teams floor']
    };
    const spider = spiderBuilder({
      name,
      pfrId: row.pfr_player_id,
      position: row.position,
      heightIn: null,
      weightLb: null
    });
    const playerMeta = lookupPlayerMeta(name);
    const nflScoutingUrl = verifiedNfl2026ScoutingByKey.get(normalizePlayerKey(name)) || null;

    draftPicks.push({
      season: dy,
      type: 'DRAFT_PICK',
      round: Number(row.round),
      pick,
      name,
      playerId: playerMeta?.playerId || '',
      pfrUrl: buildPfrPlayerUrl(row.pfr_player_id) || playerMeta?.pfrUrl || teamDraftFallbackUrl,
      nflScoutingUrl,
      jersey: playerMeta?.jersey ?? null,
      headshotUrl: playerMeta?.headshotUrl || '',
      position: row.position,
      college: row.college,
      consensusBigBoardRank: meta.consensusRank,
      valueDelta: meta.consensusRank - pick,
      stealDelta: pick - meta.consensusRank,
      estimated4YrRookieTotal: Math.round(11_800_000 * Math.pow(0.972, Math.max(0, pick - 33))),
      roleSummary: meta.roleSummary,
      strengths: meta.strengths,
      spiderProfile: spider,
      highlightVideo: meta.fallbackVideo
        ? {
            ...meta.fallbackVideo,
            url: `https://www.youtube.com/watch?v=${meta.fallbackVideo.videoId}`,
            embeddable: true,
            thumbnailUrl: `https://i.ytimg.com/vi/${meta.fallbackVideo.videoId}/hqdefault.jpg`
          }
        : null
    });
  }

  const valdezMeta = lookupPlayerMeta('Sebastian Valdez');
  const nugentMeta = lookupPlayerMeta('Drake Nugent');
  const kamaraMeta = lookupPlayerMeta('Mikail Kamara');

  const priorityUdfas = [
    {
      season: dy,
      type: 'PRIORITY_UDFA',
      name: 'Sebastian Valdez',
      displayName: 'Sebastian Valdez — Priority UDFA Interior DL',
      playerId: valdezMeta?.playerId || '4775220',
      otcUrl: valdezMeta?.otcUrl || 'https://overthecap.com/player/sebastian-valdez/12877/',
      jersey: valdezMeta?.jersey ?? 55,
      headshotUrl: valdezMeta?.headshotUrl || '',
      position: 'DT',
      college: 'Washington',
      guaranteedTotal: 245_000,
      signingBonus: 30_000,
      baseGuarantee: 215_000,
      rosterOddsNote: '$245K total guaranteed — top-tier UDFA commitment signaling priority Practice Squad / 53-man DL9 retention.',
      roleSummary: "High-effort 1-tech / shade nose developmental anchor groomed in Kris Kocurek's wide-9 camp pipeline.",
      highlightVideo: null
    },
    {
      season: dy,
      type: 'PRIORITY_UDFA',
      name: 'Drake Nugent',
      displayName: 'Drake Nugent — Priority UDFA Zone Center / Guard',
      playerId: nugentMeta?.playerId || '4428144',
      otcUrl: nugentMeta?.otcUrl || 'https://overthecap.com/player/drake-nugent/11976/',
      jersey: nugentMeta?.jersey ?? 60,
      headshotUrl: nugentMeta?.headshotUrl || '',
      position: 'C',
      college: 'Michigan',
      guaranteedTotal: 225_000,
      signingBonus: 25_000,
      baseGuarantee: 200_000,
      rosterOddsNote: "$225K total guaranteed — Chris Foerster's priority UDFA interior offensive line pipeline anchor.",
      roleSummary: 'National-champion Michigan pivot cross-training at both center and guard with high-leverage outside-zone reach footwork.',
      highlightVideo: null
    },
    {
      season: dy,
      type: 'PRIORITY_UDFA',
      name: 'Mikail Kamara',
      displayName: 'Mikail Kamara — Priority UDFA Wide-9 Edge',
      playerId: kamaraMeta?.playerId || '4696051',
      otcUrl: kamaraMeta?.otcUrl || 'https://overthecap.com/player/mikail-kamara/13807/',
      jersey: kamaraMeta?.jersey ?? null,
      headshotUrl: kamaraMeta?.headshotUrl || '',
      position: 'DE',
      college: 'Indiana',
      guaranteedTotal: 215_000,
      signingBonus: 25_000,
      baseGuarantee: 190_000,
      rosterOddsNote: '$215K total guaranteed — high-motor Big Ten pass-rush producer stashed in the 49ers edge pipeline.',
      roleSummary: 'Compact leverage rusher out of Indiana with explosive hand violence and special teams coverage upside.',
      highlightVideo: null
    }
  ];

  const payload = {
    draftYear: dy,
    sourceUrl: teamDraftFallbackUrl,
    otcDraftUrl: 'https://overthecap.com/draft',
    picks: draftPicks,
    priorityUdfas
  };

  await attachDraftClassHighlightVideos(
    payload,
    { nickname: '49ers', city: 'San Francisco', domain: '49ers.joshal.com' },
    { existingDraftClass, concurrency: 4, includeUdfas: true }
  );

  return payload;
}
